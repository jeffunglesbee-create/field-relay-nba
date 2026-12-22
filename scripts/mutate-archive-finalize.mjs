// Rule 90 for src/archive-finalize.js and its wiring: break one claim at a time in a copy, run scripts/check-archive-finalize.mjs against it, require it to go red.
// A mutant whose anchor is not in the file exactly once is NOT APPLIED and fails the run. Usage: node scripts/mutate-archive-finalize.mjs
import { readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const M = 'src/archive-finalize.js', X = 'src/index.js';
const MUTANTS = [
  // the gate (the dead-hours call) and its absence (the live-hours call)
  ['no unfinalized-first gate (ESPN asked every dead-hours tick)', M, "if (opts.gateOnUnfinalized === true) {", "if (false) {"],
  ['the gate on in every call (a game with no row is never inserted in the live hours)', M, "if (opts.gateOnUnfinalized === true) {", "if (true) {"],
  ['the gate reads only the regular table', M, "const TABLES = ['regular_season_games', 'postseason_games'];", "const TABLES = ['regular_season_games'];"],
  ['the gate counts finalized rows too', M, "WHERE date = ? AND finalized_at IS NULL`", "WHERE date = ?`"],
  ['a broken count read as nothing outstanding', M, "console.error('[ARCHIVE-FINALIZE] the unfinalized count failed:', e.message); result.errors++; return result;", "result.skipped = 'nothing unfinalized'; return result;"],
  ['the day is today, not yesterday', M, "return new Date(now - 86400000).toISOString().slice(0, 10);", "return new Date(now).toISOString().slice(0, 10);"],
  // what is read
  ['an individual-competitor event is asked of ESPN', M, "        if (individual) continue;\n        let found;", "        let found;"],
  ['an unfinished game posted', M, "comp.status.type.completed !== true) continue;", "comp.status.type.completed === undefined) continue;"],
  ['an event of another day kept', M, "for (const ev of deps.eventsOnFieldDay(events, day, label)) {", "for (const ev of events) {"],
  ['a finished game left out of the finals list the recap step reads', M, "            result.finals.push(gm);\n", ""],
  ['the finals list drops the ESPN sport', M, "        out.push({\n            sport,\n", "        out.push({\n"],
  // the already-scored read
  ['the same-day read ignores the score', M, "WHERE date = ? AND espn_event_id = ? AND home_score IS NOT NULL\n         UNION ALL", "WHERE date = ? AND espn_event_id = ?\n         UNION ALL"],
  ['a score held under another day no longer suppresses the write', M, "    return !!anywhere;", "    return false;"],
  ['the wide read looks at nothing but the postseason', M, "SELECT home_score FROM regular_season_games WHERE espn_event_id = ? AND home_score IS NOT NULL\n         UNION ALL\n         SELECT home_score FROM postseason_games WHERE espn_event_id = ? AND home_score IS NOT NULL", "SELECT home_score FROM postseason_games WHERE espn_event_id = ? AND home_score IS NOT NULL\n         UNION ALL\n         SELECT home_score FROM postseason_games WHERE espn_event_id = ? AND home_score IS NOT NULL"],
  ['an already scored game posted again', M, "if (scored) continue;", ""],
  ['a failing already-scored read posts anyway', M, "result.errors++;\n                continue;\n            }\n            if (scored) continue;", "result.errors++;\n            }\n            if (scored) continue;"],
  // the write
  ['a refused post counted as posted', M, "if (w.ok) result.posted++; else result.errors++;", "result.posted++;"],
  ['the body keys reordered', M, "export const BODY_KEYS = ['sport', 'league', 'date',", "export const BODY_KEYS = ['league', 'sport', 'date',"],
  ['the body drops went_to_ot', M, "        went_to_ot: computeWentToOT(gm.league, gm.periodNum),\n", ""],
  ['the label not used as the sport', M, "        sport: gm.league,\n        league: gm.league,", "        sport: 'x',\n        league: gm.league,"],
  ['a failed ESPN read ends the pass', M, "if (!r.ok) { result.errors++; continue; }", "if (!r.ok) { result.errors++; return result; }"],
  // the single source, read from src/index.js
  ['a league table of its own kept in the module', M, "export const BODY_KEYS", "export const FINALIZE_LEAGUES = [];\nexport const BODY_KEYS"],
  ['LEAGUES back inside the cycle (the dead-hours branch cannot read it)', X, "\nconst LEAGUES = [", "\nconst LEAGUES_MOVED = ["],
  ['the deps do not carry the table', X, "    leagues: LEAGUES,\n", ""],
  ['the dead-hours call not wired', X, "finalizeResult = await finalizeYesterday(env, finalizeDeps(env), Date.now(), { gateOnUnfinalized: true });", "finalizeResult = await Promise.resolve({ posted: 0, errors: 0 });"],
  ['the dead-hours call ungated', X, "finalizeDeps(env), Date.now(), { gateOnUnfinalized: true })", "finalizeDeps(env), Date.now(), { gateOnUnfinalized: false })"],
  ['the live-hours call gated', X, "const _yd = await finalizeYesterday(env, _fd, Date.now(), { gateOnUnfinalized: false });", "const _yd = await finalizeYesterday(env, _fd, Date.now(), { gateOnUnfinalized: true });"],
  ['the live-hours call replaced by an inline copy again', X, "const yesterdayFinals = _yd.finals;", "const yesterdayFinals = []; yesterdayFinals.push(1);"],
  ['the recap step is handed nothing', X, "const yesterdayFinals = _yd.finals;", "const yesterdayFinals = [];"],
  ['the early return ignores the finalize result', X, "\n            && !(finalizeResult && finalizeResult.posted > 0)) {", ") {"],
];
let caught = 0; const problems = [];
for (const [name, file, find, replace] of MUTANTS) {
  const path = join(ROOT, file), backup = path + '.mutbak';
  const text = readFileSync(path, 'utf8');
  const n = text.split(find).length - 1;
  if (n !== 1) { problems.push(`NOT APPLIED  ${name}: the anchor occurs ${n} times`); continue; }
  copyFileSync(path, backup);
  try {
    writeFileSync(path, text.replace(find, () => replace));
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/check-archive-finalize.mjs')], { encoding: 'utf8' });
    if (r.status === 0) problems.push(`SURVIVED     ${name}`); else { caught++; console.log(`CAUGHT       ${name}`); }
  } finally { copyFileSync(backup, path); rmSync(backup, { force: true }); }
}
console.log(`\n${MUTANTS.length} mutations: ${caught} caught, ${problems.length} not (survived or not applied)`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
