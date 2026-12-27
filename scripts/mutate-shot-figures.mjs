#!/usr/bin/env node
// Mutation harness for scripts/check-shot-figures.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy of src/ written to a
// temp directory (the tracked files are never written) and run through the check with --src; it must turn the check red.
// Every anchor must occur exactly once in its file and every mutant must differ from it; the unmodified copy must pass.
//
// SCOPE: shotFiguresLine|scoreboardSides|summarySides|nhlSides|xgRouteSides|countShotmap|countsAsShot|isOnTarget|disagreesWithScore|pastMatchShots|statesShooting|withoutShootingStatement|shotsOnGoal
// SCOPE-EXCLUDES: scripts/check-shot-figures.mjs
//
// NOT MUTATED, with the reason (equivalent mutants, not coverage):
//   - the FAMILIES guard: another family reaches the hockey/soccer branch, which has no floor for it and states no count.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-shot-figures.mjs');
const SF = 'shot-figures.js', IX = 'index.js', CA = 'context-assembler.js', NH = 'nhl-series-r2.js';
const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });

const MUTANTS = [
  // the definition
  M(SF, 'an own goal is counted as a shot', "String(s.gtype ?? '').toLowerCase() !== 'own' && ", ''),
  M(SF, 'a shootout kick is counted as a shot', " && String(s.sit ?? '').toLowerCase() !== 'shootout'", ''),
  M(SF, 'a ball cleared off the line is not on target', "['goal', 'save', 'blocked-off-line']", "['goal', 'save']"),
  M(SF, 'a shot with no side is not reported', "unsided: shots.filter(s => typeof s.home !== 'boolean').length", 'unsided: 0'),
  M(SF, 'figures are stated whether or not they disagree with the score', 'return NO_SHOT_COUNT;', 'void 0;'),
  M(SF, 'as many shots is enough to mention', 'ratio: 2,', 'ratio: 1,'),
  M(SF, 'soccer has no floor', 'soccer: 10, hockey: 20', 'soccer: 1, hockey: 20'),
  M(SF, 'hockey has no floor', 'soccer: 10, hockey: 20', 'soccer: 10, hockey: 1'),
  M(SF, 'the side with the shots being ahead still counts as disagreeing', ' && more.score <= less.score', ''),
  M(SF, 'a missing score is not a reason to stay quiet', 'home?.shots, away?.shots, home?.score, away?.score', 'home?.shots, away?.shots'),
  M(SF, 'a match in play is not marked as read now', 'const asRead = final === false', 'const asRead = false'),
  M(SF, 'shots on target of 0 and 0 are stated', ' && h.onTarget + a.onTarget > 0;', ';'),
  M(SF, 'soccer lists the away side first', "family === 'soccer' ? [[home.name, h], [away.name, a]]", "family === 'soccer' ? [[away.name, a], [home.name, h]]"),
  M(SF, 'hockey figures are called shots', 'return `Shots on goal this match: ', 'return `Shots this match: '),
  M(SF, 'the shooting line drops the rule against calling them shots', ', not shots.`;', '.`;'),
  M(SF, 'more made than attempted is accepted', ' && f.fgm <= f.fga;', ';'),
  M(SF, 'missing three-pointers are stated anyway', 'const withThrees = threes(h) && threes(a);', 'const withThrees = true;'),
  M(SF, 'a match not started is given sides', 'if (!t || notStarted || !competition?.status?.type) return null;', 'if (!t) return null;'),
  M(SF, 'the NHL sides are swapped', 'home: side(feed?.homeTeam, home), away: side(feed?.awayTeam, away)', 'home: side(feed?.awayTeam, home), away: side(feed?.homeTeam, away)'),
  M(SF, 'an earlier match states counts that agreed with its score', "if (!disagreesWithScore('soccer', { shots: home.shots", "if (false && !disagreesWithScore('soccer', { shots: home.shots"),
  // the writers, the route and the assembler
  M(IX, 'the cron prompt leaves the figures out', '              _shotLine,\n', ''),
  M(IX, 'the cron says nothing about a match in play', "const _inPlay = comp.status?.type?.state === 'in' && (sport === 'soccer' || sport === 'hockey');", 'const _inPlay = false;'),
  M(IX, 'the cron speaks of a match not started', 'if (comp.status?.type?.completed || _inPlay) {', 'if (true) {'),
  M(IX, 'the cron never reads the hockey summary', "if (sport === 'hockey') {\n                  try {\n                    const _sr", "if (false) {\n                  try {\n                    const _sr"),
  M(IX, 'the cron reads a summary for every sport', "if (sport === 'hockey') {\n                  try {\n                    const _sr", "if (true) {\n                  try {\n                    const _sr"),
  M(IX, 'football is given the soccer line', 'shotFiguresLine(sport, _sides)', "shotFiguresLine(sport === 'football' ? 'soccer' : sport, _sides)"),
  M(IX, 'the NHL finals prompt leaves the figures out', '                                shotLine,\n                                starsContext,', '                                starsContext,'),
  M(IX, 'the route sends no score', 'score: homeScore, ...homeXG', '...homeXG'),
  M(IX, 'the route does not say whether the match is over', '                _final: final,\n', ''),
  M(CA, 'the summary source leaves the figures out', "const shotBlock = shotLine ? `\\n${shotLine}\\n` : '';", "const shotBlock = '';"),
  M(CA, 'the figures are dropped when the summary names no leaders', 'if (!leaders.length) return shotBlock;', "if (!leaders.length) return '';"),
  M(CA, 'the soccer context says nothing about shots', 'if (shotLine) lines.push(shotLine);', ''),
  M(CA, 'a writer gets two statements about one match', 'if (block && blocks.some(statesShooting))', 'if (false)'),
  // a second reader of a provider's shot field
  M(NH, 'the series aggregate reads the NHL field itself', 'shotsOnGoal(isHome ? bs.homeTeam : bs.awayTeam) ?? 0', '(isHome ? bs.homeTeam?.sog : bs.awayTeam?.sog) ?? 0'),
];

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-shot-figures-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
fs.writeFileSync(path.join(TMP, 'package.json'), '{"type":"module"}\n');
const SRC = path.join(TMP, 'src');
fs.cpSync(path.join(root, 'src'), SRC, { recursive: true });
const run = () => spawnSync(process.execPath, ['--no-warnings', CHECK, '--src', SRC], { cwd: root, encoding: 'utf8', timeout: 120000 });

let bad = 0, caught = 0;
const clean = run();
if (clean.status !== 0) { console.log(`positive control: the unmutated copy FAILED\n${clean.stdout}${clean.stderr}`.slice(0, 600)); process.exit(1); }
console.log(`positive control: the unmutated copy passes (${clean.stdout.trim().split('\n').pop()})`);
for (const mu of MUTANTS) {
  const file = path.join(SRC, mu.file);
  const original = fs.readFileSync(file, 'latin1');
  const anchor = Buffer.from(mu.anchor, 'utf8').toString('latin1');
  const n = original.split(anchor).length - 1;
  if (n !== 1) { bad++; console.log(`ANCHOR ${mu.name}: occurs ${n} times`); continue; }
  fs.writeFileSync(file, original.replace(anchor, () => Buffer.from(mu.replacement, 'utf8').toString('latin1')), 'latin1');
  const r = run();
  fs.writeFileSync(file, original, 'latin1');
  if (r.status === 0) { bad++; console.log(`NOT CAUGHT ${mu.name}`); }
  else if (r.error?.code === 'ETIMEDOUT') { bad++; console.log(`TIMED OUT ${mu.name}`); }
  else caught++;
}
console.log(`${caught} of ${MUTANTS.length} mutants caught${bad ? `; ${bad} problem(s)` : ''}`);
process.exit(bad ? 1 : 0);
