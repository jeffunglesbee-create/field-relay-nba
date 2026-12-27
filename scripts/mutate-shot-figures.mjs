#!/usr/bin/env node
// Mutation harness for scripts/check-shot-figures.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy of src/ written to a
// temp directory (the tracked files are never written) and run through the check with --src; it must turn the check red.
// Every anchor must occur exactly once in its file and every mutant must differ from it; the unmodified copy must pass.
//
// SCOPE: shotFiguresLine|scoreboardSides|summarySides
// SCOPE-EXCLUDES: scripts/check-shot-figures.mjs
//
// NOT MUTATED, with the reason (equivalent mutants, not coverage):
//   - the FAMILIES guard: another family falls through to the basketball branch, which needs field goals and finds none.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-shot-figures.mjs');
const SF = 'shot-figures.js', IX = 'index.js', CA = 'context-assembler.js';
const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });

const MUTANTS = [
  M(IX, 'the cron prompt leaves the figures out', '              _shotLine,\n', ''),
  M(IX, 'the cron gives a figure to a match still in play', "let _shotLine = '';\n            if (comp.status?.type?.completed) {", "let _shotLine = '';\n            if (true) {"),
  M(IX, 'the cron never reads the hockey summary', "if (sport === 'hockey') {\n                  const _sr", "if (false) {\n                  const _sr"),
  M(IX, 'the cron reads a summary for every sport', "if (sport === 'hockey') {\n                  const _sr", "if (true) {\n                  const _sr"),
  M(IX, 'football is given the soccer line', 'shotFiguresLine(sport, _sides)', "shotFiguresLine(sport === 'football' ? 'soccer' : sport, _sides)"),
  M(IX, 'the NHL finals prompt leaves the figures out', '                                shotLine,\n                                starsContext,', '                                starsContext,'),
  M(IX, 'the NHL finals sides are swapped', "value: ld.homeTeam?.sog", "value: ld.awayTeam?.sog"),
  M(CA, 'the summary source leaves the figures out', "const shotBlock = shotLine ? `\\n${shotLine}\\n` : '';", "const shotBlock = '';"),
  M(CA, 'the figures are dropped when the summary names no leaders', 'if (!leaders.length) return shotBlock;', "if (!leaders.length) return '';"),
  M(SF, 'soccer states 0 and 0 as figures', ' || h.shots + a.shots === 0) return', ') return'),
  M(SF, 'shots on target of 0 and 0 are stated', ' && h.onTarget + a.onTarget > 0;', ';'),
  M(SF, 'soccer lists the away side first', "family === 'soccer' ? [[home.name, h], [away.name, a]]", "family === 'soccer' ? [[away.name, a], [home.name, h]]"),
  M(SF, 'hockey figures are called shots', 'Shots on goal this match:', 'Shots this match:'),
  M(SF, 'the shooting line drops the rule against calling them shots', ', not shots.`;', '.`;'),
  M(SF, 'more made than attempted is accepted', ' && f.fgm <= f.fga;', ';'),
  M(SF, 'missing three-pointers are stated anyway', 'const withThrees = threes(h) && threes(a);', 'const withThrees = true;'),
  M(SF, 'a match not started is given the list the summary holds', 'return t && sides[which] ? { name: t.team?.shortDisplayName || t.team?.displayName || \'\', stats: sides[which] } : null;', 'return t ? { name: t.team?.shortDisplayName || t.team?.displayName || \'\', stats: (t.statistics || []).map(x => ({ name: x.name, value: x.displayValue })) } : null;'),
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
