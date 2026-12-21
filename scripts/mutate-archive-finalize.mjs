// Rule 90 for src/archive-finalize.js and its wiring: break one claim at a time in a copy, run scripts/check-archive-finalize.mjs against it, require it to go red.
// A mutant whose anchor is not in the file exactly once is NOT APPLIED and fails the run. Usage: node scripts/mutate-archive-finalize.mjs
import { readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const M = 'src/archive-finalize.js', X = 'src/index.js';
const MUTANTS = [
  ['no unfinalized-first gate (ESPN asked every tick)', M, "if (result.unfinalized === 0) { result.skipped = 'nothing unfinalized'; return result; }", ""],
  ['the gate reads only the regular table', M, "const TABLES = ['regular_season_games', 'postseason_games'];", "const TABLES = ['regular_season_games'];"],
  ['the gate counts finalized rows too', M, "WHERE date = ? AND finalized_at IS NULL`", "WHERE date = ?`"],
  ['a broken count read as nothing outstanding', M, "console.error('[ARCHIVE-FINALIZE] the unfinalized count failed:', e.message); result.errors++; return result;", "result.skipped = 'nothing unfinalized'; return result;"],
  ['the day is today, not yesterday', M, "return new Date(now - 86400000).toISOString().slice(0, 10);", "return new Date(now).toISOString().slice(0, 10);"],
  ['an unfinished game posted', M, "comp.status.type.completed !== true) continue;", "comp.status.type.completed === undefined) continue;"],
  ['an event of another day kept', M, "for (const ev of deps.eventsOnFieldDay(events, day, label)) {", "for (const ev of events) {"],
  ['the already-scored read not bounded by the date (SQL and binds changed together)', M, "WHERE date = ? AND espn_event_id = ?\n                     UNION ALL\n                     SELECT home_score FROM postseason_games WHERE date = ? AND espn_event_id = ?\n                     LIMIT 1`\n                ).bind(day, gm.eventId, day, gm.eventId).first();", "WHERE espn_event_id = ?\n                     UNION ALL\n                     SELECT home_score FROM postseason_games WHERE espn_event_id = ?\n                     LIMIT 1`\n                ).bind(gm.eventId, gm.eventId).first();"],
  ['an already scored game posted again', M, "if (existing && existing.home_score !== null) continue;", ""],
  ['a refused post counted as posted', M, "if (w.ok) result.posted++; else result.errors++;", "result.posted++;"],
  ['the body keys reordered', M, "export const BODY_KEYS = ['sport', 'league', 'date',", "export const BODY_KEYS = ['league', 'sport', 'date',"],
  ['the body drops went_to_ot', M, "        went_to_ot: computeWentToOT(gm.league, gm.periodNum),\n", ""],
  ['the label not used as the sport', M, "        sport: gm.league,\n        league: gm.league,", "        sport: 'x',\n        league: gm.league,"],
  ['a league missing from the list', M, "    { sport: 'hockey', league: 'nhl', label: 'NHL' },\n", ""],
  ['a label changed in the list', M, "label: 'EFL Cup' }", "label: 'Carabao Cup' }"],
  ['a failed ESPN read ends the pass', M, "if (!r.ok) { result.errors++; continue; }", "if (!r.ok) { result.errors++; return result; }"],
  ['the step not wired', X, "finalizeResult = await finalizeYesterday(env, {", "finalizeResult = await Promise.resolve({ posted: 0, errors: 0 }, {"],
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
