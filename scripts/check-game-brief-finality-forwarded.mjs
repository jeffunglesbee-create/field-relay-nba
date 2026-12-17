#!/usr/bin/env node
// The queue consumer must hand Dim 11 the fact it already holds.
// CC-CMD-2026-08-23-finality-dimension, follow-up 2026-12-17, ask A0.
//
// THE DEFECT. scoreProse reads the finality fact from `opts.game.finalizedAt` and
// nowhere else: truthy = the game is over, explicit null = it is not, key absent =
// the dimension abstains at 10 of 20. The queue consumer's game-brief route built
// `game` inline with no `finalizedAt`, so on the path that writes the desk's
// per-game briefs Dim 11 abstained on every row while `job.isFinal` -- ESPN's own
// completed flag, already used one screen below to classify the archive row --
// sat in the same scope. Nothing failed. The dimension "worked" in its own
// 2x2 (scripts/finality-agreement-check.mjs), which feeds it the fact by hand.
//
// WHAT THIS CHECKS, as input/output pairs (Rule 89):
//   1. the helper's mapping is three-valued: true -> final, false -> not final,
//      anything unsent -> the key OMITTED, so "not sent" is never read as "false";
//   2. through the REAL scorer the four corners move by exactly +10 / -10 against
//      the abstaining baseline, and prose with no reading does not move;
//   3. an unsent isFinal scores byte-for-byte the same as the old inline literal;
//   4. through the REAL chain, nothing but the score differs between the three
//      shapes -- same text, retries, layers fired and proxy calls. That is the
//      premise the era entry rests on ("what is served is unchanged"), executed
//      rather than read;
//   5. the game-brief route in src/index.js calls the helper, and imports it.
//
// Ask A0b added the enqueue sites: the WC26 result, NHL result and /journalism/game-complete
// literals must each send a literal `isFinal: true` and the 15-minute cycle must still send ESPN's
// completed flag. What it does NOT check, said here so a green run is not read as more: the golf
// enqueue (no two sides) sends no isFinal and still abstains (printed as a note, not asserted),
// whether a job's isFinal is TRUE of the game (the premises are in the session doc, read from the
// callers, not executed), and the jobId route's own runQualityChain call, which is untouched.
//
// Flags (used by scripts/mutate-game-brief-finality-forwarded.mjs, which runs this
// against broken copies): --source <index.js>  --quality <journalism-quality.js>
// --fail-fast. Defaults are the tracked files.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const FAIL_FAST = argv.includes('--fail-fast');
const SRC = flag('--source') || 'src/index.js';
const QUAL = flag('--quality') || 'src/journalism-quality.js';

const q = await import(pathToFileURL(path.resolve(QUAL)).href);
const { gameFromBriefJob, scoreProse, runQualityChain, SCORING_ERAS, CURRENT_SCORING_ERA } = q;

let total = 0, fail = 0;
const check = (name, cond, detail = '') => {
  total++;
  if (cond) { console.log(`  ok   ${name}`); return; }
  fail++;
  console.log(`  FAIL ${name}${detail ? '\n       ' + detail : ''}`);
  if (FAIL_FAST) { console.log(`FAIL ${name}`); process.exit(1); }
};

console.log('game-brief finality forwarded to Dim 11');

// ── 1. The helper's mapping ──────────────────────────────────────────────────
const base = { home: 'Detroit', away: 'Phoenix', homeScore: 114, awayScore: 117 };
const withFlag = (isFinal) => gameFromBriefJob({ ...base, isFinal });
const unsent = gameFromBriefJob({ ...base });

check('typeof gameFromBriefJob is function (the export exists)', typeof gameFromBriefJob === 'function');
const g1 = withFlag(true);
check('isFinal true -> finalizedAt is true', g1 && g1.finalizedAt === true, JSON.stringify(g1));
const g0 = withFlag(false);
check('isFinal false -> finalizedAt is null AND the key is present',
  g0 && g0.finalizedAt === null && 'finalizedAt' in g0, JSON.stringify(g0));
check('isFinal unsent -> the finalizedAt key is OMITTED, not false and not null',
  unsent && !('finalizedAt' in unsent), JSON.stringify(unsent));
for (const [label, v] of [['null', null], ['the string "true"', 'true'], ['the number 1', 1], ['the string "false"', 'false'], ['0', 0]]) {
  const g = withFlag(v);
  check(`isFinal ${label} -> the key is omitted (only a real boolean counts)`, g && !('finalizedAt' in g), JSON.stringify(g));
}
check('the teams and both scores pass through untouched',
  g1.home === 'Detroit' && g1.away === 'Phoenix' && g1.homeScore === 114 && g1.awayScore === 117, JSON.stringify(g1));
check('the away score passes through on its own (not copied from the home score)',
  gameFromBriefJob({ ...base, homeScore: 3, awayScore: 8, isFinal: true }).awayScore === 8);
check('a job with no teams gives null (a slate-style job has no single game)',
  gameFromBriefJob({ homeScore: 1, awayScore: 0, isFinal: true }) === null
  && gameFromBriefJob({ home: 'A', homeScore: 1, awayScore: 0, isFinal: true }) === null);
check('no job gives null', gameFromBriefJob(null) === null && gameFromBriefJob(undefined) === null);
check('finalizedAt is never a made-up instant (the job carries a flag, not a time)',
  typeof g1.finalizedAt === 'boolean');

// ── 2. The four corners through the REAL scorer ──────────────────────────────
// Prose that the lexicons really read (probed 2026-12-17): FIN matches "held on" and
// "beat", HED matches "at halftime", NEI matches neither.
const FIN = 'Phoenix held on to beat Detroit 117-114 in a game that stayed within one possession through the fourth quarter. The Suns shot 49 percent from the field and won the rebounding battle by six.';
const HED = 'Phoenix and Detroit are level at 45-45 at halftime, with the Suns shooting 49 percent from the field and ahead on the glass by six.';
const NEI = 'Phoenix and Detroit meet for the second time this season, with the Suns shooting 49 percent from the field in the first meeting and winning the rebounding battle by six.';
const score = (t, isFinal, scores = [114, 117]) => scoreProse(t, {
  sport: 'nba', game: gameFromBriefJob({ ...base, homeScore: scores[0], awayScore: scores[1], ...(isFinal === undefined ? {} : { isFinal }) }),
});

const [fU, fT, fF] = [await score(FIN, undefined), await score(FIN, true), await score(FIN, false)];
const [hU, hT, hF] = [await score(HED, undefined, [45, 45]), await score(HED, true, [45, 45]), await score(HED, false, [45, 45])];
const [nU, nT, nF] = [await score(NEI, undefined, [0, 0]), await score(NEI, true, [0, 0]), await score(NEI, false, [0, 0])];

check('prose that reads FINAL on a finished game gains 10 over the abstaining baseline', fT - fU === 10, `${fT} vs ${fU}`);
check('prose that reads FINAL on a live game loses 10 against the abstaining baseline', fF - fU === -10, `${fF} vs ${fU}`);
check('prose that HEDGES on a live game gains 10 over the abstaining baseline', hF - hU === 10, `${hF} vs ${hU}`);
check('prose that HEDGES on a finished game loses 10 against the abstaining baseline', hT - hU === -10, `${hT} vs ${hU}`);
check('prose with no finality reading does not move, either way', nT === nU && nF === nU, `${nT} / ${nF} vs ${nU}`);
check('the four corners differ from one another (a constant would pass every row above)',
  new Set([fT, fF, hT, hF]).size === 4, [fT, fF, hT, hF].join(' / '));

// ── 3. Unsent still abstains: identical to the old inline literal ────────────
const oldLiteral = await scoreProse(FIN, { sport: 'nba', game: { home: 'Detroit', away: 'Phoenix', homeScore: 114, awayScore: 117 } });
check('an unsent isFinal scores exactly what the old inline literal scored', fU === oldLiteral, `${fU} vs ${oldLiteral}`);

// ── 4. Through the REAL chain only the score differs ─────────────────────────
const runChain = async (isFinal) => {
  let calls = 0;
  const callProxy = async () => { calls++; return FIN; };
  const r = await runQualityChain('prompt', FIN, callProxy, { sport: 'nba', game: withFlag(isFinal), matchupNote: null });
  return { score: r.score, text: r.text, retries: r.retries, layers: JSON.stringify(r.layers_fired), calls };
};
const [cU, cT, cF] = [await runChain(undefined), await runChain(true), await runChain(false)];
check('the chain returns the same text under unsent, true and false', cU.text === cT.text && cU.text === cF.text);
check('the chain makes the same number of retries under all three', cU.retries === cT.retries && cU.retries === cF.retries,
  `${cU.retries} / ${cT.retries} / ${cF.retries}`);
check('the chain fires the same layers under all three', cU.layers === cT.layers && cU.layers === cF.layers,
  `${cU.layers} / ${cT.layers} / ${cF.layers}`);
check('the chain makes the same number of proxy calls under all three', cU.calls === cT.calls && cU.calls === cF.calls,
  `${cU.calls} / ${cT.calls} / ${cF.calls}`);
check('and the SCORE is what moves: final +10, not-final -10 against unsent', cT.score - cU.score === 10 && cF.score - cU.score === -10,
  `${cT.score} / ${cF.score} vs ${cU.score}`);

// ── 5. Wiring in src/index.js ────────────────────────────────────────────────
// Comments are stripped first: the call site carries a comment that names the helper,
// and a grep that matched its own documentation would pass for the wrong reason.
const raw = readFileSync(SRC, 'utf8');
const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

check('src/index.js imports gameFromBriefJob from the quality module',
  /import\s*\{[^}]*\bgameFromBriefJob\b[^}]*\}\s*from\s*['"]\.\/journalism-quality\.js['"]/.test(code));

const callAt = code.indexOf('runQualityChain(jobPrompt,');
check('the game-brief route has exactly one runQualityChain(jobPrompt, ...) call',
  callAt >= 0 && code.indexOf('runQualityChain(jobPrompt,', callAt + 1) < 0);
let call = '';
if (callAt >= 0) {
  let i = code.indexOf('(', callAt), depth = 0, j = i;
  for (; j < code.length; j++) { if (code[j] === '(') depth++; else if (code[j] === ')') { depth--; if (depth === 0) break; } }
  call = code.slice(callAt, j + 1);
}
check('that call passes `game: gameFromBriefJob(job)`', /\bgame:\s*gameFromBriefJob\(job\)\s*,/.test(call), call.slice(0, 200));
check('that call no longer builds the game inline from job.home/job.away',
  !/job\.home\s*&&\s*job\.away/.test(call), call.slice(0, 200));

// ── The enqueue sites (ask A0b) ──────────────────────────────────────────────
// Every `JOURNALISM_QUEUE.send({ type: 'game-brief', ... })` literal, taken out of the code whole,
// classified by what is in it, and held to what it must send. A site that sends no isFinal makes
// the dimension abstain on every row it writes, and nothing else shows it.
const sends = [];
for (const m of code.matchAll(/type:\s*'game-brief'/g)) {
  const open = code.lastIndexOf('JOURNALISM_QUEUE.send(', m.index);
  const start = open >= 0 ? code.indexOf('{', open) : -1;
  let depth = 0, end = -1;
  for (let i = start; start >= 0 && i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}' && --depth === 0) { end = i; break; }
  }
  sends.push(start >= 0 && end > start && m.index > start && m.index < end ? code.slice(start, end + 1) : '');
}
const kindOf = (lit) => /source:\s*'completion-trigger'/.test(lit) ? 'game-complete'
  : /sport:\s*'wc26'/.test(lit) ? 'wc26-result'
  : /sport:\s*'nhl'/.test(lit) ? 'nhl-result'
  : /isFinal:\s*!!comp\b/.test(lit) ? 'cycle' : 'other';
const kinds = sends.map(kindOf).sort();
check(`the code has 5 type 'game-brief' enqueue literals, each read whole (found ${sends.length})`,
  sends.length === 5 && sends.every((l) => l.length > 0));
check('they are the cycle, game-complete, wc26-result, nhl-result and one other (golf)',
  JSON.stringify(kinds) === JSON.stringify(['cycle', 'game-complete', 'nhl-result', 'other', 'wc26-result']),
  JSON.stringify(kinds));
const lit = (k) => sends.find((l) => kindOf(l) === k) || '';
for (const k of ['game-complete', 'wc26-result', 'nhl-result']) {
  check(`the ${k} enqueue sends isFinal: true (a literal true, not a string or a derived value)`,
    /\bisFinal:\s*true\b/.test(lit(k)), lit(k).slice(0, 160));
}
check('the 15-minute cycle still sends isFinal from ESPN\'s completed flag',
  /\bisFinal:\s*!!comp\.status\?\.type\?\.completed\b/.test(lit('cycle')), lit('cycle').slice(0, 160));

// ── The era records name the changes ─────────────────────────────────────────
const era7 = SCORING_ERAS.find((e) => e.era === 7);
check('era 7 exists and names gameFromBriefJob',
  CURRENT_SCORING_ERA >= 7 && /gameFromBriefJob/.test(String(era7?.change)),
  `era 7: ${String(era7?.change).slice(0, 120)}`);
const era8 = SCORING_ERAS.find((e) => e.era === 8);
check('era 8 exists and names gameFromBriefJob and the WC26, NHL and game-complete sites',
  CURRENT_SCORING_ERA >= 8 && /gameFromBriefJob/.test(String(era8?.change))
    && /WC26/.test(String(era8?.change)) && /NHL/.test(String(era8?.change)) && /game-complete/.test(String(era8?.change)),
  `era 8: ${String(era8?.change).slice(0, 160)}`);

console.log(`\nnote: ${kinds.filter((k) => k === 'other').length} of the ${sends.length} type 'game-brief' enqueue sites sends no isFinal and still abstains (golf, no two sides); the jobId route's runQualityChain call is untouched (not asserted here).`);
if (fail) { console.log(`\n${fail} of ${total} failed`); process.exit(1); }
console.log(`\nok ${total} assertions`);
console.log('PASS: the game-brief consumer forwards isFinal to Dim 11, three-valued, and changes only the score.');
