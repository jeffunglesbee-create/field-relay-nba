#!/usr/bin/env node
// Rule 90 for check 18 of verify-staged-items (the staged late_deficit claim, docs/CC-CMD-2026-10-14-push-cron-gambit-path.md Task 3): each mutation breaks one clause of lateDeficitServed /
// LATE_DEFICIT_SPORTS (scripts/staged-verdicts.mjs) or of the executor block (scripts/verify-staged-items.mjs), and scripts/staged-verdicts-check.mjs must go red on a line naming late_deficit_served_live.
// A check that has only ever passed has proven nothing. Each mutation asserts its anchor is unique and applied before reporting a result (NOT CAUGHT with nothing mutated is worse than no test).
// A crash or a timeout is BROKE, not CAUGHT: an assertion about this check must have fired. Mutates in place and restores; needs both files' changes staged or committed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const V = 'scripts/staged-verdicts.mjs', X = 'scripts/verify-staged-items.mjs', CHECK = 'scripts/staged-verdicts-check.mjs', ID = 'late_deficit_served_live';
for (const f of [V, X, CHECK]) if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) { console.log(`FAIL — ${f} has unstaged changes; restoring would lose them.`); process.exit(1); }
if (spawnSync('node', [CHECK], { stdio: 'ignore' }).status !== 0) { console.log(`FAIL — ${CHECK} is already red on clean source.`); process.exit(1); }
console.log(`baseline: ${CHECK} passes on clean source\n`);

const M = [
  // the verdict
  ['V1 a miss is not a failure', V, 'return ledNoStatsMissing > 0 ? `FAIL', 'return false ? `FAIL', 'a led game with no _crunch reads as fine'],
  ['V2 any led game passes, not only one carrying late_deficit', V, ': lateDeficit > 0 ? `PASS', ': led > 0 ? `PASS', 'a game with only man_advantage proves late_deficit is served'],
  ['V3 nothing live is PASS', V, ': led === 0 ? `PENDING', ': led === 0 ? `PASS', 'an empty board reads as verified'],
  ['V4 only another crunch condition is PASS', V, ': `PENDING — ${led} live game(s) lead after minute 60 and every one', ': `PASS — ${led} live game(s) lead after minute 60 and every one', 'late_deficit reads as served on a game that never carried it'],
  // V5 and V6 end in `ledNoStats > led` since check 19: its verdict (nbaOncourtThresholds) carries the same `counts.some(...)` text, so the shorter anchors matched twice.
  ['V5 a count that is NaN is accepted', V, 'counts.some((n) => !Number.isSafeInteger(n) || n < 0) || ledNoStats > led', 'ledNoStats > led', 'a read that is not a count is judged as one'],
  ['V6 a negative count is accepted', V, ' || n < 0) || ledNoStats > led', ') || ledNoStats > led', 'a count below zero is judged as one'],
  ['V7 ledNoStats above led is accepted', V, ' || ledNoStats > led || ', ' || ', 'a payload that contradicts itself is judged'],
  ['V8 ledNoStatsMissing above ledNoStats is accepted', V, ' || ledNoStatsMissing > ledNoStats || ', ' || ', 'a payload that contradicts itself is judged'],
  ['V9 lateDeficit above led is accepted', V, ' || lateDeficit > led)', ')', 'a payload that contradicts itself is judged'],
  ['V10 a malformed payload is PENDING, not FAIL', V, 'return `FAIL — the four late_deficit counts were not read as counts', 'return `PENDING — the four late_deficit counts were not read as counts', 'a broken contract between the executor and the verdict reads as waiting'],
  ['V11 the negative control no longer fails', V, 'lateDeficitServed.mustFailOn = { led: 2, ledNoStats: 2, ledNoStatsMissing: 2, lateDeficit: 0 }', 'lateDeficitServed.mustFailOn = { led: 2, ledNoStats: 2, ledNoStatsMissing: 0, lateDeficit: 2 }', 'a verdict that passes its own negative control'],
  ['V12 the verdict is not registered', V, '  late_deficit_served_live: lateDeficitServed,\n', '', 'a verdict nobody runs'],
  ['V13 a sport key drops out of the list', V, "export const LATE_DEFICIT_SPORTS = ['epl', 'mls', 'eflchamp', 'ucl']", "export const LATE_DEFICIT_SPORTS = ['epl', 'mls', 'eflchamp']", 'a league whose live games are never read'],
  // the executor
  ['E1 minute 60 counts as past minute 60', X, '(g.situation?.elapsed || 0) > 60 &&', '(g.situation?.elapsed || 0) >= 60 &&', 'the relay rule is elapsed > 60, and a game at exactly 60 would be judged'],
  ['E2 a level game counts as led', X, ' && g.home.score !== g.away.score);', ' && true);', 'a game nobody leads is asked for a late_deficit'],
  ['E3 a game that is not live counts', X, "g.state === 'live' && (g.situation?.elapsed", "(g.situation?.elapsed", 'a finished game, whose crunch is gone, is a miss'],
  ['E4 a score that is not a number counts', X, 'Number.isFinite(g.home?.score) && Number.isFinite(g.away?.score) && ', '', 'null against 0 reads as a lead'],
  ['E5 shots data no longer excuses a game', X, 'g.situation.hasStats === false', 'true', 'a game with shots data and no crunch is called a miss, outside the claim'],
  ['E6 a miss is never counted', X, '.filter(({ g }) => !g._crunch);', '.filter(({ g }) => false);', 'a led game with no _crunch reads as fine'],
  ['E7 any crunch counts as late_deficit', X, "g._crunch === 'late_deficit'", 'g._crunch', 'man_advantage is read as the value the claim is about'],
  ['E8 the verdict is bypassed', X, 'status: lateDeficitServed(counts),', "status: 'PASS',", 'the manifest says PASS whatever the board holds'],
  ['E9 the check count is not raised', X, 'const EXPECTED_CHECKS = 20;', 'const EXPECTED_CHECKS = 19;', 'all_passed can be true with check 20 unaccounted for'],
  ['E10 a failed read is PASS', X, "status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n\n// ── Check 19", "status: `PASS — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n\n// ── Check 19", 'a read that failed reads as verified'],
  ['E11 one sport key is never read', X, 'for (const key of LATE_DEFICIT_SPORTS) {', 'for (const key of LATE_DEFICIT_SPORTS.slice(0, 3)) {', 'ucl games are never looked at'],
  ['E12 an answer with no games array is an empty board', X, "if (!Array.isArray(j.games)) throw new Error(`/v2/games?sport=${key} carries no games array`);", '', 'a relay error body reads as nothing live'],
  ['E13 every key reads the same sport', X, 'await get(`/v2/games?sport=${key}`);', 'await get(`/v2/games?sport=epl`);', 'four reads of one league'],
  ['E14 the evidence drops the game id', X, 'id: g.id, elapsed: g.situation.elapsed', 'elapsed: g.situation.elapsed', 'a FAIL that cannot be traced to a game'],
];

let caught = 0, ran = 0;
for (const [name, file, anchor, replace, why] of M) {
  const src = fs.readFileSync(file, 'utf8');
  const hits = src.split(anchor).length - 1;
  if (hits !== 1) { console.log(`FAIL       ${name}\n            anchor matched ${hits} times in ${file}, expected 1 - NOTHING MUTATED.`); continue; }
  if (anchor === replace) { console.log(`FAIL       ${name}\n            replacement equals the anchor - NOTHING MUTATED.`); continue; }
  ran++;
  fs.writeFileSync(file, src.replace(anchor, () => replace));
  const run = spawnSync('node', [CHECK], { encoding: 'utf8', timeout: 60000 });
  fs.writeFileSync(file, src);
  const fails = String(run.stdout ?? '').split('\n').filter((l) => /^\s*FAIL\s/.test(l) && l.includes(ID));
  const red = run.status !== 0 && fails.length > 0;
  console.log(`${red ? 'CAUGHT    ' : run.status !== 0 ? 'BROKE     ' : 'NOT CAUGHT'} ${name}\n            (${why})${red ? `\n            <- ${fails[0].trim().slice(0, 140)}` : ''}`);
  if (red) caught++;
}
console.log(`\n${caught} of ${M.length} mutations caught (${ran} applied).`);
process.exit(caught === M.length ? 0 : 1);
