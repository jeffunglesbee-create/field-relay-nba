// Rule 90 for src/game-brief-rules.js and its wiring: break one claim at a time in the file itself, run scripts/check-game-brief-rules.mjs against it, restore, and require the
// check to go red. A mutant whose anchor is not in the file exactly once is NOT APPLIED and fails the run (a mutation that was never applied proves nothing). Files are read and
// written as latin1 so a restore, and a mutant, never changes a byte outside its anchor (src/index.js is not clean UTF-8). Usage: node scripts/mutate-game-brief-rules.mjs
import { readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const M = 'src/game-brief-rules.js', X = 'src/index.js';
const MUTANTS = [
  // the gate
  ['another league takes the lines', M, "if (label !== 'NBA') return null;", ""],
  ['the women\'s league takes the lines (label compared loosely)', M, "if (label !== 'NBA') return null;", "if (!/NBA/.test(String(label))) return null;"],
  ['a playoff game takes the lines', M, "if (isPlayoff) return null;", ""],
  ['a game that has not started takes the lines', M, "if (state !== 'in' && state !== 'post') return null;", "if (state !== 'in' && state !== 'post' && state !== 'pre') return null;"],
  ['a game with no state takes the lines', M, "if (state !== 'in' && state !== 'post') return null;", "if (state != null && state !== 'in' && state !== 'post') return null;"],
  ['a game in play no longer takes the lines', M, "if (state !== 'in' && state !== 'post') return null;", "if (state !== 'post') return null;"],
  ['a finished game no longer takes the lines', M, "if (state !== 'in' && state !== 'post') return null;", "if (state !== 'in') return null;"],
  ['the function always answers (no gate at all)', M, "export function nbaGameBriefRules({ label, isPlayoff, state } = {}) {\n  if (label !== 'NBA') return null;\n  if (isPlayoff) return null;\n  if (state !== 'in' && state !== 'post') return null;\n", "export function nbaGameBriefRules({ label, isPlayoff, state } = {}) {\n"],
  // the length line
  ['the target is another number', M, "'Rules: about 75 words.", "'Rules: about 57 words."],
  ['the old 40-60 target is back', M, "'Rules: about 75 words.", "'Rules: 40-60 words."],
  ['the lead instruction dropped', M, " Lead with the most interesting fact about the matchup.'", "'"],
  ['the old one-complete-thought line comes back', M, "about the matchup.';", "about the matchup. One complete thought.';"],
  // the structure line
  ['the structure says use only what the line carries: dropped', M, "Structure, using only what the Game data line carries and leaving out any part it does not: ", "Structure: "],
  ["the scorer's line dropped", M, "  + \"the best scorer's line from Game leaders, labelled as tonight's, with the score and the margin; \"\n", ""],
  ['the "tonight" label dropped', M, "from Game leaders, labelled as tonight's, with", "from Game leaders, with"],
  ['the deciding period dropped', M, "  + 'the period that decided the game (or has so far), from the period scores; '\n", ""],
  ['the supporting line dropped', M, "  + 'one supporting line from the same leaders; '\n", ""],
  ["the other side's performer dropped", M, "  + \"the other side's top performer; \"\n", ""],
  ['the season figure no longer labelled', M, "at most one season figure, labelled as a season figure; ", "at most one season figure; "],
  ['the season figure no longer capped', M, "at most one season figure, labelled as a season figure; ", "season figures, labelled as a season figure; "],
  ['the record element dropped', M, "  + 'one record per team, stated plainly.';", "  + 'and nothing else.';"],
  ['a digit in the structure (a figure lifted from an instruction)', M, "one record per team, stated plainly.", "one record per team, stated plainly, such as 9-5."],
  ['a name in the structure (an example with a name)', M, "the other side's top performer; ", "the other side's top performer, such as Wembanyama; "],
  ['an example literal in the structure', M, "from the same leaders; ", "from the same leaders, such as 32 points; "],
  ['the structure turns into an enforcement', M, "stated plainly.';", "stated plainly, and retry if the count is not met.';"],
  // the wiring in src/index.js
  ['the import removed', X, "import { nbaGameBriefRules } from './game-brief-rules.js';\n", ""],
  ['the call handed a constant state', X, "state: comp.status?.type?.state });\n            const gamePrompt = [", "state: 'in' });\n            const gamePrompt = ["],
  ['the call hides the playoff flag', X, "nbaGameBriefRules({ label, isPlayoff, state:", "nbaGameBriefRules({ label, isPlayoff: false, state:"],
  ['the call hides the label', X, "nbaGameBriefRules({ label, isPlayoff, state:", "nbaGameBriefRules({ label: 'NBA', isPlayoff, state:"],
  ['the rules ternary ignores the lines', X, "                : _nbaBrief ? _nbaBrief.rules : `Rules: 40-60 words.", "                : `Rules: 40-60 words."],
  ['the structure entry removed', X, "              _nbaBrief ? _nbaBrief.structure : null,\n", ""],
  ['the structure entry always printed (an empty line for other leagues)', X, "_nbaBrief ? _nbaBrief.structure : null,", "_nbaBrief ? _nbaBrief.structure : '',"],
  ['the playoff rule edited', X, "? 'Rules: 50-70 words. Lead with the series stakes.", "? 'Rules: 40-60 words. Lead with the series stakes."],
  ["every other league's line edited", X, "`Rules: 40-60 words. Lead with the most interesting fact about ${label === 'MLB'", "`Rules: 40-70 words. Lead with the most interesting fact about ${label === 'MLB'"],
  ['a backfill prompt takes a different length', X, "`Write a 50-70 word game brief for this ${sport}${isPostseason", "`Write a 75 word game brief for this ${sport}${isPostseason"],
  ['the lines reach a pre-game prompt', X, "`Write a FIELD pre-game brief (2-3 sentences) for this ${label} game.`,\n                      `${awayName} @ ${homeName}.`,", "`Write a FIELD pre-game brief (2-3 sentences) for this ${label} game.`,\n                      _nbaBrief ? _nbaBrief.structure : '',\n                      `${awayName} @ ${homeName}.`,"],
];
let caught = 0; const problems = [];
for (const [name, file, find, replace] of MUTANTS) {
  const path = join(ROOT, file), backup = path + '.mutbak';
  const text = readFileSync(path, 'latin1');
  const n = text.split(find).length - 1;
  if (n !== 1) { problems.push(`NOT APPLIED  ${name}: the anchor occurs ${n} times in ${file}`); continue; }
  copyFileSync(path, backup);
  try {
    writeFileSync(path, text.replace(find, () => replace), 'latin1');
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/check-game-brief-rules.mjs')], { encoding: 'utf8' });
    if (r.status === 0) problems.push(`SURVIVED     ${name}`); else { caught++; console.log(`CAUGHT       ${name}`); }
  } finally { copyFileSync(backup, path); rmSync(backup, { force: true }); }
}
console.log(`\n${MUTANTS.length} mutations: ${caught} caught, ${problems.length} not (survived or not applied)`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
