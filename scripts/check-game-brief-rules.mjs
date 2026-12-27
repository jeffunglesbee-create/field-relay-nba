#!/usr/bin/env node
// Checks for src/game-brief-rules.js (finality-dimension ask A7, ruled R3 2026-12-21): an NBA game in play or over takes an about-75-word target and G2's structure in place of the
// "40-60 words" line, and nothing else changes. Pure checks on the two lines and the gate, and source reads of src/index.js: the wiring sits in the per-game ('cron-game') prompt
// only, every other league, a playoff game and a game that has not started keep their line byte for byte, and no word count triggers anything.
// Usage: node scripts/check-game-brief-rules.mjs
import { readFileSync } from 'node:fs';
import { nbaGameBriefRules, NBA_BRIEF_RULES_LINE, NBA_BRIEF_STRUCTURE_LINE } from '../src/game-brief-rules.js';
import { PROMPT_EXAMPLE_LITERALS, hasCliche } from '../src/journalism-quality.js';
import { PROMPT_SITES } from '../src/prompt-record.js';

const bad = [];
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
const ok = (name, cond, detail = '') => { if (!cond) bad.push(`${name}${detail ? ': ' + detail : ''}`); };

// ---- the gate: which prompts take the lines -------------------------------------------------------------------------------------------------------------------------------
const take = { rules: NBA_BRIEF_RULES_LINE, structure: NBA_BRIEF_STRUCTURE_LINE };
eq('NBA in play takes the lines', nbaGameBriefRules({ label: 'NBA', isPlayoff: false, state: 'in' }), take);
eq('NBA over takes the lines', nbaGameBriefRules({ label: 'NBA', isPlayoff: false, state: 'post' }), take);
eq('NBA not started keeps its line', nbaGameBriefRules({ label: 'NBA', isPlayoff: false, state: 'pre' }), null);
eq('NBA with no state keeps its line', nbaGameBriefRules({ label: 'NBA', isPlayoff: false, state: undefined }), null);
eq('NBA with a null state keeps its line', nbaGameBriefRules({ label: 'NBA', isPlayoff: false, state: null }), null);
eq('NBA with a state it does not know keeps its line', nbaGameBriefRules({ label: 'NBA', isPlayoff: false, state: 'STATUS_FINAL' }), null);
eq('an NBA playoff game in play keeps its rule', nbaGameBriefRules({ label: 'NBA', isPlayoff: true, state: 'in' }), null);
eq('an NBA playoff game over keeps its rule', nbaGameBriefRules({ label: 'NBA', isPlayoff: true, state: 'post' }), null);
const OTHER_LABELS = ['WNBA', 'NHL', 'MLB', 'NFL', 'CFB', 'CBB', 'EPL', 'La Liga', 'Bundesliga', 'nba', 'NBA G League', 'NBA ', '', null, undefined];
for (const label of OTHER_LABELS) {
  eq(`${JSON.stringify(label)} in play keeps its line`, nbaGameBriefRules({ label, isPlayoff: false, state: 'in' }), null);
  eq(`${JSON.stringify(label)} over keeps its line`, nbaGameBriefRules({ label, isPlayoff: false, state: 'post' }), null);
}
eq('no argument at all', nbaGameBriefRules(), null);

// ---- the length line (ruling: "A7 about 75 words"; the old line said 40-60) --------------------------------------------------------------------------------------------------
ok('the rules line names the ruled target', /\babout 75 words\b/.test(NBA_BRIEF_RULES_LINE), NBA_BRIEF_RULES_LINE);
ok('the rules line no longer says 40-60', !/40-60/.test(NBA_BRIEF_RULES_LINE));
ok('the rules line starts the way the line it replaces starts', NBA_BRIEF_RULES_LINE.startsWith('Rules: '));
ok('the rules line keeps the lead instruction', /Lead with the most interesting fact about the matchup\./.test(NBA_BRIEF_RULES_LINE));
ok('the rules line does not ask for one complete thought (it asks for several elements)', !/One complete thought/.test(NBA_BRIEF_RULES_LINE));
ok('the rules line is one line', !/\n/.test(NBA_BRIEF_RULES_LINE) && !/\n/.test(NBA_BRIEF_STRUCTURE_LINE));

// ---- the structure line: G2's six elements, as a structure and not an example -------------------------------------------------------------------------------------------------
const ELEMENTS = [
  ["the scorer's game line", /best scorer's line from Game leaders/],
  ["labelled as tonight's", /labelled as tonight's/],
  ['the result and margin', /the score and the margin/],
  ['the period that decided it', /the period that decided the game/],
  ['from the period scores', /from the period scores/],
  ['a supporting line', /one supporting line from the same leaders/],
  ["the other side's top performer", /the other side's top performer/],
  ['a season figure, labelled and at most one', /at most one season figure, labelled as a season figure/],
  ['one record per team, plainly', /one record per team, stated plainly/],
  ['only what the Game data line carries', /using only what the Game data line carries and leaving out any part it does not/],
];
for (const [name, re] of ELEMENTS) ok(`the structure line holds: ${name}`, re.test(NBA_BRIEF_STRUCTURE_LINE), NBA_BRIEF_STRUCTURE_LINE);
ok('the structure line carries no digit (numbers lifted from instructions turn up in briefs)', !/\d/.test(NBA_BRIEF_STRUCTURE_LINE), NBA_BRIEF_STRUCTURE_LINE);
ok('the structure line carries no placeholder', !/#/.test(NBA_BRIEF_STRUCTURE_LINE));
for (const lit of PROMPT_EXAMPLE_LITERALS) ok(`the structure line does not hold the example literal ${JSON.stringify(lit)}`, !NBA_BRIEF_STRUCTURE_LINE.includes(lit));
const caps = [...NBA_BRIEF_STRUCTURE_LINE.matchAll(/\b[A-Z][A-Za-z']*/g)].map((m) => m[0]);
ok('the structure line names no team or player (its only capitals are Structure and Game)', caps.every((c) => c === 'Structure' || c === 'Game'), `capitalised words: ${caps.join(', ')}`);
ok('the rules line names no team or player', [...NBA_BRIEF_RULES_LINE.matchAll(/\b[A-Z][A-Za-z']*/g)].every((m) => ['Rules', 'Lead'].includes(m[0])));
ok('the structure line holds no banned phrase', hasCliche(NBA_BRIEF_STRUCTURE_LINE).length === 0 && hasCliche(NBA_BRIEF_RULES_LINE).length === 0);
ok('the structure line is a structure, not enforcement: it does not tell the model to retry or count', !/\bretry\b|\bcount\b|\bexactly\b|\bmust be\b/i.test(NBA_BRIEF_STRUCTURE_LINE));
const words = NBA_BRIEF_STRUCTURE_LINE.split(/\s+/).length;
ok('the structure line stays short (under 100 words: it is read on every NBA game cycle)', words < 100, `${words} words`);

// ---- the wiring: src/index.js read as latin1 (the file is not clean UTF-8) --------------------------------------------------------------------------------------------------
const src = readFileSync(new URL('../src/index.js', import.meta.url), 'latin1');
const count = (sub) => src.split(sub).length - 1;
ok('the import is present once', count("import { nbaGameBriefRules } from './game-brief-rules.js';") === 1, `${count("import { nbaGameBriefRules } from './game-brief-rules.js';")} occurrences`);
const DECL = "const _nbaBrief = nbaGameBriefRules({ label, isPlayoff, state: comp.status?.type?.state });";
ok('the call passes the loop label, the loop isPlayoff and ESPN state, once', count(DECL) === 1, `${count(DECL)} occurrences`);
const cronHead = src.indexOf("const gamePrompt = [\n              `Write a FIELD Game Brief for this ${label} game.`,");
const cronEnd = cronHead < 0 ? -1 : src.indexOf("const jobId = crypto.randomUUID();", cronHead);
ok('the per-game prompt is found once', cronHead > 0 && count("`Write a FIELD Game Brief for this ${label} game.`,") === 1);
if (cronHead > 0 && cronEnd > cronHead) {
  const block = src.slice(cronHead, cronEnd);
  const declAt = src.indexOf(DECL);
  ok('the call comes before the per-game prompt is built', declAt > 0 && declAt < cronHead);
  ok('the call is in the same block, directly above the prompt (no other statement between)', declAt > 0 && src.slice(declAt + DECL.length, cronHead).trim() === '');
  ok('the rules ternary prefers the lines, then the old line', /: _nbaBrief \? _nbaBrief\.rules : `Rules: 40-60 words\. Lead with the most interesting fact about \$\{label === 'MLB'/.test(block));
  ok('the structure entry follows the rules entry and is null when absent', /One complete thought\.`,\n\s+_nbaBrief \? _nbaBrief\.structure : null,\n(\s+\/\/[^\n]*\n)*\s+proseStyleFor\(label, \{ started: [^\n]*\}\),/.test(block));
  ok('the playoff rule is unchanged', /isPlayoff\n\s+\? 'Rules: 50-70 words\. Lead with the series stakes\./.test(block));
  ok('the old rules line for every other league is unchanged, byte for byte', block.includes("`Rules: 40-60 words. Lead with the most interesting fact about ${label === 'MLB' ? 'the pitching matchup or park conditions' : label === 'WNBA' ? 'the standings context' : 'the matchup'}. One complete thought.`"));
  ok('the prompt still ends with the style block and the no-invention line', /proseStyleFor\(label, \{ started: [^\n]*, playoff: isPlayoff \}\),  \/\/ sport-gated: no NBA rules in a soccer brief\n\s+'Write only from data above\. No invented stats\.',\n\s+\]\.filter\(Boolean\)\.join\('\\n'\);/.test(block));
} else bad.push('the per-game prompt block (from `Write a FIELD Game Brief` to the job id) was not found');
// every use of _nbaBrief is inside that block or is its declaration: it is not in a pre-game, recap or backfill prompt
{
  let i = -1, outside = 0;
  const lo = cronHead, hi = cronEnd;
  while ((i = src.indexOf('_nbaBrief', i + 1)) !== -1) {
    const declAt = src.indexOf(DECL);
    if (i === declAt + 'const '.length) continue;
    if (!(i > lo && i < hi)) outside++;
  }
  ok('_nbaBrief is used nowhere but the per-game prompt', outside === 0, `${outside} uses outside it`);
}
ok('the pre-game prompts are untouched (they carry no NBA structure)', !/Write a FIELD pre-game brief[\s\S]{0,900}_nbaBrief/.test(src));
ok('the two backfill prompts keep their own 50-70 word line', count('Write a 50-70 word game brief for this ${sport}') === 1 && count('Write a 50-70 word game brief for this ${sportLabel}') === 1);
ok('the per-game site is still one of the prompt-record sites (the comparison reads its records)', PROMPT_SITES.includes('cron-game'));
ok('no word count is read anywhere near the structure (enforcement is not built: it is ruled after the comparison)', !/nbaGameBriefRules[\s\S]{0,400}(wordCount|\.split\(\/\\s\+\/\)\.length)/.test(src));

if (bad.length) { console.error('check-game-brief-rules FAILED:'); for (const b of bad) console.error('  ' + b); process.exit(1); }
console.log(`check-game-brief-rules: ok (the gate over ${OTHER_LABELS.length} other labels in 2 live states and 6 states for NBA, the six elements of G2 as a structure with no digit, name or example literal, and the wiring in the per-game prompt only; the playoff rule and every other league's line unchanged)`);
