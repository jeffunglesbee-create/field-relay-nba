#!/usr/bin/env node
/**
 * mutate-v2-gio-soccer-live-verify.mjs — the self-test of scripts/v2-gio-soccer-live-verify.mjs has to be able to fail (Rule 90).
 *
 * Each mutation breaks one thing the verifier asserts, in a copy of the script, and runs that copy's `--self-test`. The mutation counts as
 * CAUGHT only if the self-test exits non-zero. Every anchor must occur exactly once in the source and the mutation must change it: a
 * mutation that did not apply would report the clean script's pass as a miss, and this script stops on it instead (Rule 90's corollary).
 *
 *   node scripts/mutate-v2-gio-soccer-live-verify.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'v2-gio-soccer-live-verify.mjs');
const source = fs.readFileSync(SRC, 'utf8');
const READ_CHECKS = [
  'status_is_200', 'schema_is_gio_v1', 'id_is_the_slate_id', 'espn_id_matches_slate', 'bsd_origin_named', 'bsd_id_agrees_with_origin',
  'bsd_source_follows_need', 'bsd_not_asked_when_espn_answered', 'groups_complete', 'absent_is_null_not_zero', 'venue_has_a_named_source',
];
const CONTROL_CHECKS = ['status_is_200', 'schema_is_gio_v1', 'id_is_the_slate_id', 'bsd_not_applicable'];
const SWITCH_ONLY_CHECKS = ['switch_header_says_off', 'not_stored', 'summary_left_out', 'no_group_from_espn_summary', 'bsd_asked_and_answered', 'city_is_bsds', 'same_game_as_the_ordinary_read'];
const REFUSAL_CHECKS = ['status_as_designed', 'is_an_error_not_a_gio', 'not_stored', 'no_switch_header'];

// [name, anchor, replacement]
const mutations = [
  // 1. every read check forced true at the point checkRead returns, and every control check at the point checkControl returns
  ...READ_CHECKS.map((k) => [`checkRead: ${k} always true`, "  return c;\n}\n\n// A game of a league BSD does not cover", `  c.${k} = true;\n  return c;\n}\n\n// A game of a league BSD does not cover`]),
  ...CONTROL_CHECKS.map((k) => [`checkControl: ${k} always true`, "  return c;\n}\n\n// The switched read of a game", `  c.${k} = true;\n  return c;\n}\n\n// The switched read of a game`]),
  // 1b. the switched read's own checks, and the refusals' checks, each forced true where the function returns
  ...SWITCH_ONLY_CHECKS.map((k) => [`checkSwitch: ${k} always true`, "  return c;\n}\n\n// A refused switch request", `  c.${k} = true;\n  return c;\n}\n\n// A refused switch request`]),
  ...REFUSAL_CHECKS.map((k) => [`checkRefusal: ${k} always true`, "  return c;\n}\n\n// The admin bearer, from the environment", `  c.${k} = true;\n  return c;\n}\n\n// The admin bearer, from the environment`]),
  // 2. the three run checks
  ['run: gio_was_read always true', 'gio_was_read: out.coverage.gioReads > 0,', 'gio_was_read: true,'],
  ['run: stored_id_read_exists always true', 'stored_id_read_exists: out.reads.some((r) => r.storedId && r.ok),', 'stored_id_read_exists: true,'],
  ['run: a stored-id read counts even when it failed its checks', 'out.reads.some((r) => r.storedId && r.ok)', 'out.reads.some((r) => r.storedId)'],
  ['run: every_control_read_ok always true', 'every_control_read_ok: out.controls.every((r) => r.ok),', 'every_control_read_ok: true,'],
  // 2b. the switch's run checks
  ['run: switch_secret_present always true', 'switch_secret_present: out.switch.secretPresent,', 'switch_secret_present: true,'],
  ['run: switched_read_exists always true', 'switched_read_exists: out.switch.read !== null && out.switch.read.ok,', 'switched_read_exists: true,'],
  ['run: a switched read counts even when it failed its checks', 'switched_read_exists: out.switch.read !== null && out.switch.read.ok,', 'switched_read_exists: out.switch.read !== null,'],
  ['run: a switch check is true without a switched read', '`switched_${k}`, out.switch.read !== null && out.switch.read.checks[k] === true]', '`switched_${k}`, out.switch.read === null || out.switch.read.checks[k] === true]'],
  ['run: the refusals need not all have been read', 'out.switch.refusals.length === REFUSALS.length && out.switch.refusals.every((x) => x.checks[k] === true)', 'out.switch.refusals.every((x) => x.checks[k] === true)'],
  // 3. clauses inside the checks
  ['clause: a switched read of another game passes (competitors)', ' && JSON.stringify(g.competitors) === JSON.stringify(ordinary.competitors);', ';'],
  ['clause: a switched read with another identity passes', 'JSON.stringify(g.identity) === JSON.stringify(ordinary.identity) && ', ''],
  ['clause: a city credited to ESPN passes as a group without ESPN', " && x.source !== 'espn_summary' && x.citySource !== 'espn_summary')", " && x.source !== 'espn_summary')"],
  ['clause: a city that is not BSD\'s passes', " && groups?.venue?.citySource === 'bsd';\n  c.same_game", ';\n  c.same_game'],
  ['clause: a missing city passes as BSD\'s', "typeof g.venue?.city === 'string' && g.venue.city.length > 0 && groups?.venue?.citySource === 'bsd'", "groups?.venue?.citySource === 'bsd'"],
  ['clause: BSD asked but unanswered passes', "c.bsd_asked_and_answered = sources?.bsd === 'ok';", "c.bsd_asked_and_answered = sources !== null && 'bsd' in sources;"],
  ['clause: a cacheable switched read passes', "c.switch_header_says_off = res.switchHeader === 'off';\n  c.not_stored = res.cacheControl === 'no-store';", "c.switch_header_says_off = res.switchHeader === 'off';\n  c.not_stored = typeof res.cacheControl === 'string';"],
  ['switch: the section is off unless asked for', 'withSwitch = true, switchSecret = \'\' }', 'withSwitch = false, switchSecret = \'\' }'],
  ['switch: a request is sent with no bearer in the environment', 'if (secretPresent && pick >= 0) {', 'if (pick >= 0) {'],
  ['switch: the bearer is written to the artifact', 'const sw = { secretPresent, asked: null, read: null, refusals: [] };', 'const sw = { secretPresent, secret: switchSecret, asked: null, read: null, refusals: [] };'],
  ['switch: the refusal with no bearer sends the bearer', "f.auth === null ? {} : { Authorization: f.auth === 'secret' ? `Bearer ${switchSecret}` : f.auth }", '{ Authorization: `Bearer ${switchSecret}` }'],
  ['switch: the wrong-bearer refusal sends the right one', "f.auth === 'secret' ? `Bearer ${switchSecret}` : f.auth", '`Bearer ${switchSecret}`'],
  ['switch: the third refusal sends off', "value: 'on', auth: 'secret'", "value: 'off', auth: 'secret'"],
  ['switch: the third refusal is expected to be a 200', "want: 400, value: 'on'", "want: 200, value: 'on'"],
  ['switch: no-bearer is expected to be a 200', "want: 401, value: 'off', auth: null", "want: 200, value: 'off', auth: null"],
  ['switch: the switched read is taken from a game whose ordinary read failed', 'out.reads.findIndex((r) => r.storedId && r.ok)', 'out.reads.findIndex((r) => r.storedId)'],
  ['switch: the bearer is not read from the environment', "typeof env?.FIELD_MCP_SECRET === 'string' ? env.FIELD_MCP_SECRET : ''", "''"],
  ['clause: a stored id may be any string', "typeof idn?.providerIds?.bsd === 'string' && /^\\d+$/.test(idn.providerIds.bsd)", "typeof idn?.providerIds?.bsd === 'string'"],
  ['clause: an origin other than stored may carry an id', ': idn?.providerIds?.bsd === null;', ': true;'],
  ['clause: BSD may be asked for a game with no stored id', "? idn?.bsd === 'archive_stored' && (", '? true && ('],
  ['clause: any reason satisfies an unavailable BSD', 'BSD_REASONS.includes(groups?.venue?.bsd)', 'true'],
  ['clause: BSD ok may carry a reason on the venue group', "(sources.bsd === 'ok' && !('bsd' in (groups?.venue ?? {}))) ||", "(sources.bsd === 'ok') ||"],
  ['clause: a BSD venue source needs no BSD source (name)', "!('bsd' in (groups.venue ?? {})) && groups.venue?.source !== 'bsd' && groups.venue?.citySource !== 'bsd'", "!('bsd' in (groups.venue ?? {})) && groups.venue?.citySource !== 'bsd'"],
  ['clause: a BSD venue source needs no BSD source (city)', " && groups.venue?.source !== 'bsd' && groups.venue?.citySource !== 'bsd';", " && groups.venue?.source !== 'bsd';"],
  ['clause: a BSD reason needs no BSD source', "groups !== null && !('bsd' in (groups.venue ?? {})) && groups.venue?.source !== 'bsd'", "groups !== null && groups.venue?.source !== 'bsd'"],
  ['clause: BSD is not asked only when ESPN gave the city too', "groups?.venue?.source === 'espn_summary' && groups?.venue?.citySource === 'espn_summary' && bsdAsked", "groups?.venue?.source === 'espn_summary' && bsdAsked"],
  ['clause: the injuries-count-null clause removed', "(stateOf('injuries') === 'ok' ? isCounts(g.context?.injuriesCount) : g.context?.injuriesCount === null) &&", ''],
  ['clause: the market-null clause removed', "(stateOf('market') === 'ok' ? isObj(g.market) : g.market === null) &&", ''],
  ['clause: the linescores-null clause removed', "(stateOf('linescores') === 'ok' ? ls.some((x) => x !== null && x !== undefined) : ls.every((x) => x === null)) &&", ''],
  ['clause: the leaders-empty clause removed', "(stateOf('leaders') === 'ok' ? Array.isArray(g.leaders) && g.leaders.length > 0 : Array.isArray(g.leaders) && g.leaders.length === 0) &&", ''],
  ['clause: the indoor-null clause removed', '(summaryOk ? true : g.venue?.indoor === null);', 'true;'],
  ['clause: injuries counts need not be both teams', "isObj(v) && Number.isInteger(v.away) && v.away >= 0 && Number.isInteger(v.home) && v.home >= 0", "isObj(v) && Number.isInteger(v.away) && v.away >= 0"],
  ['clause: ESPN as a venue source needs no summary', " && (vsrc !== 'espn_summary' || summaryOk)", ''],
  ['clause: BSD as a venue source needs no BSD source', " && (vsrc !== 'bsd' || bsdAsked)", ''],
  ['clause: a named venue with the group unavailable', "? stateOf('venue') === 'ok' && ['espn_summary'", "? ['espn_summary'"],
  ['clause: a venue group ok with no name', ": (vn === null || vn === undefined) && stateOf('venue') === 'unavailable';", ": (vn === null || vn === undefined);"],
  ['clause: the control may carry a BSD id', "g.identity?.bsd === 'not_applicable' && g.identity?.providerIds?.bsd === null &&", "g.identity?.bsd === 'not_applicable' &&"],
  ['clause: the control may carry a BSD reason', " && isObj(g.provenance?.groups?.venue) && !('bsd' in g.provenance.groups.venue);", ';'],
  ['clause: the control may carry a BSD source', "isObj(g.provenance?.sources) && !('bsd' in g.provenance.sources) &&", ''],
  // 4. the loops and the run
  ['loop: a game that is not final is a candidate', "x.state === 'final'", 'true'],
  ['loop: a game with no ESPN event id is a candidate', "typeof x.espnEventId === 'string' && ", ''],
  ['loop: the scan does not stop at three games', 'if (candidates.length >= MAX_GIO || out.coverage.coveredSlateReads >= MAX_COVERED_SLATES) break scan;', 'if (out.coverage.coveredSlateReads >= MAX_COVERED_SLATES) break scan;'],
  ['loop: the scan does not stop at eight slate reads', 'if (candidates.length >= MAX_GIO || out.coverage.coveredSlateReads >= MAX_COVERED_SLATES) break scan;', 'if (candidates.length >= MAX_GIO) break scan;'],
  ['loop: the control reads every control sport', '        break control;\n      }\n    }\n  }', '      }\n    }\n  }'],
  ['loop: the control slate reads are not capped', 'if (out.coverage.controlSlateReads >= MAX_CONTROL_SLATES) break control;', ''],
  ['loop: the days read include today', 'const DAYS_BACK = [1, 2, 3];', 'const DAYS_BACK = [0, 1, 2];'],
  ['run: ok ignores the checks', 'out.ok = Object.values(out.checks).every(Boolean);', 'out.ok = true;'],
  ['crash: a thrown script reports ok', 'error: `${e.name}: ${e.message}`, slates: [], reads: [], controls: [], checks: {}, ok: false', 'error: `${e.name}: ${e.message}`, slates: [], reads: [], controls: [], checks: {}, ok: true'],
  ['date: the ET day is the UTC day', "export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York',", "export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC',"],
  ['date: addDays adds one fewer day', 'new Date(Date.UTC(y, m - 1, d + n))', 'new Date(Date.UTC(y, m - 1, d + n - 1))'],
];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-gio-soccer-'));
let caught = 0;
const missed = [];
try {
  for (const [name, anchor, replacement] of mutations) {
    const hits = source.split(anchor).length - 1;
    if (hits !== 1) {
      console.error(`ANCHOR NOT UNIQUE (${hits} matches): ${name}`);
      process.exit(2);
    }
    const mutated = source.replace(anchor, () => replacement);
    if (mutated === source) {
      console.error(`MUTATION DID NOT APPLY: ${name}`);
      process.exit(2);
    }
    const file = path.join(dir, 'm.mjs');
    fs.writeFileSync(file, mutated);
    const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 120000 });
    const isCaught = r.status !== 0;
    if (isCaught) caught++;
    else missed.push(name);
    console.log(`${isCaught ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`${caught} of ${mutations.length} mutations caught`);
if (missed.length) {
  console.error(`NOT CAUGHT: ${missed.join('; ')}`);
  process.exit(1);
}
