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

// [name, anchor, replacement]
const mutations = [
  // 1. every read check forced true at the point checkRead returns, and every control check at the point checkControl returns
  ...READ_CHECKS.map((k) => [`checkRead: ${k} always true`, "  return c;\n}\n\n// A game of a league BSD does not cover", `  c.${k} = true;\n  return c;\n}\n\n// A game of a league BSD does not cover`]),
  ...CONTROL_CHECKS.map((k) => [`checkControl: ${k} always true`, "  return c;\n}\n\nconst finals", `  c.${k} = true;\n  return c;\n}\n\nconst finals`]),
  // 2. the three run checks
  ['run: gio_was_read always true', 'gio_was_read: out.coverage.gioReads > 0,', 'gio_was_read: true,'],
  ['run: stored_id_read_exists always true', 'stored_id_read_exists: out.reads.some((r) => r.storedId && r.ok),', 'stored_id_read_exists: true,'],
  ['run: a stored-id read counts even when it failed its checks', 'out.reads.some((r) => r.storedId && r.ok)', 'out.reads.some((r) => r.storedId)'],
  ['run: every_control_read_ok always true', 'every_control_read_ok: out.controls.every((r) => r.ok),', 'every_control_read_ok: true,'],
  // 3. clauses inside the checks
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
