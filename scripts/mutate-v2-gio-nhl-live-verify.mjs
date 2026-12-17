#!/usr/bin/env node
/**
 * mutate-v2-gio-nhl-live-verify.mjs — the self-test of scripts/v2-gio-nhl-live-verify.mjs has to be able to fail (Rule 90).
 *
 * Each mutation breaks one thing the verifier asserts, in a copy of the script, and runs that copy's `--self-test`. The mutation counts as
 * CAUGHT only if the self-test exits non-zero. Every anchor must occur exactly once in the source and the mutation must change it: a
 * mutation that did not apply would report the clean script's pass as a miss, and this script stops on it instead (Rule 90's corollary).
 *
 *   node scripts/mutate-v2-gio-nhl-live-verify.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'v2-gio-nhl-live-verify.mjs');
const source = fs.readFileSync(SRC, 'utf8');
const READ_CHECKS = [
  'status_is_200', 'schema_is_gio_v1', 'id_is_the_slate_id', 'nhle_id_matches', 'identity_outcome_is_named', 'espn_id_agrees_with_identity',
  'groups_complete', 'native_source_reported', 'summary_claim_follows_identity', 'scoreboard_claim_follows_identity', 'absent_is_null_not_zero', 'venue_has_a_named_source',
];

// [name, anchor, replacement]
const mutations = [
  // 1. every read check forced true at the point checkRead returns
  ...READ_CHECKS.map((k) => [`checkRead: ${k} always true`, "  return c;\n}\n\nexport const isNativeOnly", `  c.${k} = true;\n  return c;\n}\n\nexport const isNativeOnly`]),
  // 2. the two run checks
  ['run: gio_was_read always true', 'gio_was_read: out.coverage.gioReads > 0,', 'gio_was_read: true,'],
  ['run: native_only_read_exists always true', 'native_only_read_exists: out.reads.some((r) => r.nativeOnly && r.ok),', 'native_only_read_exists: true,'],
  ['run: a native-only read counts even when it failed its checks', 'out.reads.some((r) => r.nativeOnly && r.ok)', 'out.reads.some((r) => r.nativeOnly)'],
  // 3. clauses inside the checks
  ['clause: the pre-game score and linescores clause removed', "(game.state === 'pre' ? g.competitors?.away?.score === null && g.competitors?.home?.score === null && stateOf('linescores') === 'not_applicable' : true) &&", ''],
  ['clause: the indoor-null clause removed', "(scoreboard === 'ok' ? typeof g.venue?.indoor === 'boolean' : g.venue?.indoor === null);", 'true;'],
  ['clause: indoor need not be a boolean when the scoreboard is ok', "(scoreboard === 'ok' ? typeof g.venue?.indoor === 'boolean' : g.venue?.indoor === null);", "(scoreboard === 'ok' ? true : g.venue?.indoor === null);"],
  ['clause: indoor may be a boolean when the scoreboard was not read', "(scoreboard === 'ok' ? typeof g.venue?.indoor === 'boolean' : g.venue?.indoor === null);", "(scoreboard === 'ok' ? typeof g.venue?.indoor === 'boolean' : true);"],
  ['clause: the scoreboard may be reported for a game with no ESPN id', "obtained ? ['ok', 'unavailable'].includes(scoreboard) : isObj(g.provenance?.sources) && scoreboard === undefined;", "obtained ? ['ok', 'unavailable'].includes(scoreboard) : isObj(g.provenance?.sources);"],
  ['clause: a body with no sources passes for no scoreboard key', "isObj(g.provenance?.sources) && scoreboard === undefined;", "scoreboard === undefined;"],
  ['clause: the scoreboard may be unreported for a game with an ESPN id', "obtained ? ['ok', 'unavailable'].includes(scoreboard) : isObj(g.provenance?.sources)", "obtained ? true : isObj(g.provenance?.sources)"],
  ['clause: the scoreboard state may be any string', "['ok', 'unavailable'].includes(scoreboard)", "typeof scoreboard === 'string'"],
  ['clause: the injuries-count-null clause removed', "(stateOf('injuries') === 'ok' ? isCounts(g.context?.injuriesCount) : g.context?.injuriesCount === null) &&", ''],
  ['clause: an ok injuries group may carry any value', "isCounts(g.context?.injuriesCount) : g.context?.injuriesCount === null", "true : g.context?.injuriesCount === null"],
  ['clause: injuries counts need not be both teams', "isObj(v) && Number.isInteger(v.away) && v.away >= 0 && Number.isInteger(v.home) && v.home >= 0", "isObj(v) && Number.isInteger(v.away) && v.away >= 0"],
  ['clause: injuries counts may be negative (away)', "Number.isInteger(v.away) && v.away >= 0 &&", "Number.isInteger(v.away) &&"],
  ['clause: injuries counts may be negative', "Number.isInteger(v.home) && v.home >= 0", "Number.isInteger(v.home)"],
  ['clause: ESPN as a venue source needs no summary', " && (vsrc !== 'espn_summary' || summaryOk)", ''],
  ['clause: an ESPN id may be any value, not a numeric string', "typeof g.espnEventId === 'string' && /^\\d+$/.test(g.espnEventId) && ", ''],
  ['clause: the market not_attempted requirement removed', " && stateOf('market') === 'not_attempted'", ''],
  // 4. the loop and the run
  ['loop: the future reads never stop at a native-only game', 'if (read.nativeOnly) break;', ''],
  ['loop: today is never read', 'if (todays.length > 0) await readGio(today, \'today\', todays[0]);', ''],
  ['loop: the future loop does not stop at the first date with games', "    break;\n  }\n  const todays", "  }\n  const todays"],
  ['loop: the GIO reads are not capped', 'games.slice(0, MAX_FUTURE_GIO_READS)', 'games'],
  ['run: ok ignores the checks', 'out.ok = Object.values(out.checks).every(Boolean);', 'out.ok = true;'],
  ['crash: a thrown script reports ok', 'error: `${e.name}: ${e.message}`, slates: [], reads: [], checks: {}, ok: false', 'error: `${e.name}: ${e.message}`, slates: [], reads: [], checks: {}, ok: true'],
];
mutations.push(['date: the ET day is the UTC day', "export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York',", "export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC',"]);
mutations.push(['date: addDays adds one fewer day', 'new Date(Date.UTC(y, m - 1, d + n))', 'new Date(Date.UTC(y, m - 1, d + n - 1))']);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-gio-nhl-'));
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
