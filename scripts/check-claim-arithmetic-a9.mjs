#!/usr/bin/env node
// Ask A9 (CC-CMD-2026-08-23-finality-dimension): the arithmetic a brief's own claims must pass against the facts its
// prompt carried. WIRED: a "through N quarters" score against the quarter scores (live games, the A1 gate).
// WIRED (2026-12-21, owner: "Option 1"): a record a recap says a team moved to, against the final context's records (recordClaimHits),
// in runQualityChain's final-recap block with one retry and no refusal; its own checks are scripts/check-final-recap-record.mjs.
//
// WHAT THIS RUNS, and how each part is run:
//   1. parsePromptContext over the Status and Game data lines of FIVE REAL STORED PROMPTS (prompt records of
//      2026-12-20, scripts/fixtures/claim-arithmetic-a9-prompts.json): the quarter pairs, the state, the team records,
//      and a cross-check that the quarter pairs add up to the score the same line prints.
//   2. judgeQuarterClaims over ELEVEN VERBATIM STORED BRIEFS (scripts/fixtures/claim-arithmetic-a9-rows.json) against
//      an ORACLE that shares no code with the source: ESPN's own linescores for the same game, summed here by a
//      function written for this file, and compared with the score a person reading each text says belongs to each
//      claim (`hand`). The detector must agree with the oracle on every claim, so a row the detector gets right by
//      accident of binding is still a failure when it disagrees with ESPN.
//   3. Labelled CONTROLS (constructed texts, not stored rows) for the binding rules: what ties a score to a phrase,
//      what keeps a record out of the score slot, which forms are read and which are not.
//   4. recordClaimHits over the stored Pacers and Warriors recap (finding G4) with the post-game records ESPN holds,
//      and over constructed controls.
//   5. liveBriefHits and liveRetryPrompt with the context, and the REAL runQualityChain with a scripted proxy: one
//      retry on a hit, a refusal when the retry repeats the mistake, and the controls that must not change (a finished
//      game, a prompt with no quarter scores, a quarter still in progress, no opt-in).
//   6. The source: the hit name is documented in CONTRACTS.md, the staged function has no caller in the write path.
//
// WHAT THIS DOES NOT SHOW (printed as the coverage line, Rule 91): eleven stored rows are a sample of the corpus, not a
// rate; eight carry a score the detector can judge. The contexts of those rows are REBUILT from ESPN, not read from a
// stored prompt (none exists before 2026-12-19). What the model does with the retry prompt is not shown (the proxy
// is scripted). The record rule is proven on one stored recap and constructed controls, and is not in the write path.
//
// Flags (used by scripts/mutate-claim-arithmetic-a9.mjs, which runs this against broken copies):
//   --quality <journalism-quality.js>  --contracts <CONTRACTS.md>  --fail-fast
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const FAIL_FAST = argv.includes('--fail-fast');
const QUALITY_PATH = path.resolve(flag('--quality') || 'src/journalism-quality.js');
const qualitySrc = fs.readFileSync(QUALITY_PATH, 'utf8');
const contractsSrc = fs.readFileSync(path.resolve(flag('--contracts') || 'CONTRACTS.md'), 'utf8');
const indexSrc = fs.readFileSync(path.resolve('src/index.js'), 'utf8');
const q = await import(pathToFileURL(QUALITY_PATH).href);
const { parsePromptContext, quarterClaims, judgeQuarterClaims, recordClaimHits, liveBriefHits, liveRetryPrompt, runQualityChain,
        QUARTER_HIT, RECORD_HIT, finalityAgreement } = q;
const fxRows = JSON.parse(fs.readFileSync(path.resolve('scripts/fixtures/claim-arithmetic-a9-rows.json'), 'utf8'));
const fxPrompts = JSON.parse(fs.readFileSync(path.resolve('scripts/fixtures/claim-arithmetic-a9-prompts.json'), 'utf8'));

let passed = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok   ${name}`); return; }
  fail++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  if (FAIL_FAST) { console.log(`\n${fail} failed`); process.exit(1); }
};
const show = (x) => JSON.stringify(x);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── the oracle: nothing below shares code with src/journalism-quality.js ─────────────────────────────────────────
const through = (lines, n) => { let s = 0; for (let i = 0; i < n; i++) s += lines[i]; return s; };
const WORD_N = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
function oracleStatus(hand, espn) {
  const n = WORD_N[/(one|two|three|four|five|six)\s+quarters/i.exec(hand.phrase)[1].toLowerCase()];
  if (n > espn.away.linescores.length) return 'incomplete';
  if (hand.score === null) return 'no-score';
  const [x, y] = hand.score.split('-').map(Number);
  const a = through(espn.away.linescores, n), h = through(espn.home.linescores, n);
  return (x === a && y === h) || (x === h && y === a) ? 'ok' : 'mismatch';
}
// the prompt a stored row would have carried, rebuilt from ESPN: every quarter listed, state Final
const pairsLine = (away, home) => `Q1-Q${away.length}: ${away.map((a, i) => `${a}-${home[i]}`).join(', ')}`;
function promptFor(espn, { state = 'Final', away = espn.away.linescores, home = espn.home.linescores, scores = [espn.away.score, espn.home.score] } = {}) {
  return `Write a FIELD Game Brief for this NBA game.\nStatus: ${state}. Broadcast: NBA League Pass.\n` +
    `Game data: ${espn.away.name} (${espn.away.total} season, ${espn.away.split} road) ${scores[0]} @ ${espn.home.name} (${espn.home.total} season, ${espn.home.split} home) ${scores[1]} · ${state} · ${pairsLine(away, home)} · Arena`;
}
const ROW = Object.fromEntries(fxRows.rows.map((r) => [r.espn_event, r]));

console.log('claim arithmetic (ask A9): stored prompts, stored briefs against ESPN, controls, and the real chain');

// ── 1. the real stored prompts ───────────────────────────────────────────────────────────────────────────────
console.log('\n[1] parsePromptContext over five stored prompts');
const P = fxPrompts.rows.map((r) => ({ r, ctx: parsePromptContext(`${r.status_line}\n${r.game_data_line}`) }));
const [live2, half, live5, fin, pre] = P;
check('an in-progress prompt: two quarters listed, away first, state live, both teams with their records',
  eq(live2.ctx.periods, { unit: 'Q', away: [26, 17], home: [20, 31] }) && live2.ctx.state === 'live'
  && eq(live2.ctx.teams, { away: { name: 'Trail Blazers', records: ['16-11', '9-5'] }, home: { name: 'Hornets', records: ['9-17', '7-8'] } }), show(live2.ctx));
check('a halftime prompt is state halftime', half.ctx.state === 'halftime' && half.ctx.periods.away.length === 2, show(half.ctx));
check('an overtime prompt lists five periods', live5.ctx.periods.away.length === 5 && live5.ctx.periods.home.length === 5, show(live5.ctx.periods));
check('the final prompt: state final, five periods, the post-game records', fin.ctx.state === 'final' && eq(fin.ctx.teams.away.records, ['17-11', '10-5']) && eq(fin.ctx.teams.home.records, ['9-18', '7-9']), show(fin.ctx));
check('the final prompt\'s quarter pairs add up to the score the same line prints (119 @ 108)',
  through(fin.ctx.periods.away, 5) === 119 && through(fin.ctx.periods.home, 5) === 108 && /\) 119 @ .*\) 108 /.test(fin.r.game_data_line), show(fin.ctx.periods));
check('a scheduled prompt has teams and records and no quarter scores', pre.ctx.state === 'pre' && pre.ctx.periods === null && pre.ctx.teams.away.name === 'Bulls', show(pre.ctx));
check('every in-progress stored line adds up to its printed score in every completed quarter pair',
  [live2, half, live5].every(({ ctx, r }) => {
    const m = /\) (\d+) @ .*?\) (\d+) /.exec(r.game_data_line);
    return through(ctx.periods.away, ctx.periods.away.length) === Number(m[1]) && through(ctx.periods.home, ctx.periods.home.length) === Number(m[2]);
  }), 'the printed score and the pairs disagree on a stored line');
check('a prompt with no Game data line is null', parsePromptContext('Write a brief.\nStatus: Final.') === null && parsePromptContext('') === null && parsePromptContext(undefined) === null);
check('a Q line whose count does not match its pairs is not trusted', parsePromptContext('Game data: A (1-1 season) 5 @ B (1-1 season) 4 · Q1-Q3: 2-1, 3-3').periods === null);
check('a hockey period line is not read as quarters', parsePromptContext('Game data: A (1-1-0 season) 2 @ B (1-1-0 season) 1 · P1-P2: 1-0, 1-1').periods === null);
check('three-part records are read', eq(parsePromptContext('Game data: A (18-18-3 season, 9-9-1 road) 2 @ B (7-28-2 season, 3-14-1 home) 1 · Final').teams.away.records, ['18-18-3', '9-9-1']));

// ── 2. eleven stored briefs against ESPN ─────────────────────────────────────────────────────────────────────
console.log('\n[2] judgeQuarterClaims over verbatim stored briefs, with ESPN as the oracle');
let nClaims = 0, nJudged = 0, nHit = 0, nRows = 0, nRowsJudged = 0;
for (const r of fxRows.rows) {
  const ctx = parsePromptContext(promptFor(r.espn));
  const j = judgeQuarterClaims(r.text, ctx);
  const want = r.hand.map((h) => oracleStatus(h, r.espn));
  const got = j.claims.map((c) => c.status);
  check(`${r.id}: the same claims as read by hand (${r.hand.length}), phrase for phrase`,
    eq(j.claims.map((c) => c.phrase.toLowerCase()), r.hand.map((h) => h.phrase.toLowerCase())), show(j.claims.map((c) => c.phrase)));
  check(`${r.id}: each claim's status equals the oracle's (${want.join(',')})`, eq(got, want), `detector ${show(got)} oracle ${show(want)} :: ${show(j.claims)}`);
  check(`${r.id}: hits are ${show(want.includes('mismatch') ? [QUARTER_HIT] : [])}`, eq(j.hits, want.includes('mismatch') ? [QUARTER_HIT] : []), show(j));
  nRows++; nClaims += j.claims.length;
  const judged = j.claims.filter((c) => c.status === 'ok' || c.status === 'mismatch').length;
  nJudged += judged; nHit += j.claims.filter((c) => c.status === 'mismatch').length; if (judged) nRowsJudged++;
}
check('the three rows ESPN contradicts are the three the detector hits (Wizards, Grizzlies, Magic)',
  eq(fxRows.rows.filter((r) => judgeQuarterClaims(r.text, parsePromptContext(promptFor(r.espn))).hits.length).map((r) => r.espn_event), ['401910117', '401910125', '401910106']));
check('the Wizards row (finding G5) is a mismatch: the brief says 117-114, ESPN\'s running score is 90-91',
  (() => { const c = judgeQuarterClaims(ROW['401910117'].text, parsePromptContext(promptFor(ROW['401910117'].espn))).claims[0]; return c.status === 'mismatch' && c.away === 90 && c.home === 91 && eq(c.pairs, ['117-114']); })());
check('the five rows whose score IS the running score are not hits (including the overtime row and the reversed order)',
  ['401910048', '401937096', '401909330', '401909309', '401910102'].every((id) => judgeQuarterClaims(ROW[id].text, parsePromptContext(promptFor(ROW[id].espn))).hits.length === 0));
check('the rows where the only score is the current one, or sits in another sentence, are not judged (no-score)',
  ['401910126', '401910134', '401910120'].every((id) => judgeQuarterClaims(ROW[id].text, parsePromptContext(promptFor(ROW[id].espn))).claims.every((c) => c.status === 'no-score')));

console.log('\n[2b] the same Wizards sentence in the context the prompt had when it was written (fourth quarter in progress)');
const W = ROW['401910117'];
const wizLive = promptFor(W.espn, { state: 'In Progress', away: [32, 30, 28, 24], home: [35, 33, 23, 26], scores: [114, 117] });
const wl = parsePromptContext(wizLive);
check('a live context lists four quarters and the game is live', wl.state === 'live' && wl.periods.away.length === 4, show(wl));
check('"through three quarters" is judged against the three FINISHED quarters, and is a mismatch', (() => { const j = judgeQuarterClaims(W.text, wl); return j.hits.length === 1 && j.claims[0].away === 90 && j.claims[0].home === 91; })());
check('"through four quarters" in that live context is NOT judged (the fourth is still being played)',
  judgeQuarterClaims('Boston led 117-114 through four quarters at TD Garden.', wl).claims[0].status === 'incomplete');
check('the same sentence in a Final context IS judged and matches the final score only', (() => {
  const f = parsePromptContext(promptFor(W.espn));
  return judgeQuarterClaims('Boston won 119-114 through four quarters at TD Garden.', f).claims[0].status === 'ok'
      && judgeQuarterClaims('Boston led 117-114 through four quarters at TD Garden.', f).claims[0].status === 'mismatch';
})());
check('a halftime context judges two quarters (both are finished)', (() => {
  const h = parsePromptContext(`Status: Halftime. Broadcast: x.\nGame data: A (1-1 season, 1-0 road) 49 @ B (1-1 season, 1-0 home) 56 · Halftime · Q1-Q2: 26-20, 23-36`);
  return judgeQuarterClaims('A trailed 56-49 through two quarters.', h).claims[0].status === 'ok';
})());

// ── 3. binding controls (constructed, labelled) ──────────────────────────────────────────────────────────────
console.log('\n[3] CONTROLS, constructed sentences, not stored rows: what ties a score to the phrase');
const C = parsePromptContext(promptFor({ away: { name: 'Away', total: '10-10', split: '5-5', score: 100, linescores: [25, 25, 25, 25] }, home: { name: 'Home', total: '10-10', split: '5-5', score: 90, linescores: [20, 20, 20, 30] } }));
const statusOf = (t) => judgeQuarterClaims(t, C).claims.map((c) => c.status);
// running totals: through 1 = 25-20, through 2 = 50-40, through 3 = 75-60, through 4 = 100-90
check('a score before the phrase, the right one, either order', eq(statusOf('Away led 75-60 through three quarters.'), ['ok']) && eq(statusOf('Home trailed 60-75 through three quarters.'), ['ok']));
check('a score before the phrase, a wrong one', eq(statusOf('Away led 77-60 through three quarters.'), ['mismatch']));
check('a score after a sentence-opening phrase, the right one and a wrong one', eq(statusOf('Through two quarters, the visitors lead 50-40 behind a hot start.'), ['ok']) && eq(statusOf('Through two quarters, the visitors lead 55-40 behind a hot start.'), ['mismatch']));
check('"after" is read as "through"', eq(statusOf('Away led 75-60 after three quarters.'), ['ok']) && eq(statusOf('Away led 76-60 after three quarters.'), ['mismatch']));
check('the digit form is read', eq(statusOf('Away led 75-60 through 3 quarters.'), ['ok']));
check('"the first two quarters" is read as two', eq(statusOf('Away outscored Home 50-40 through the first two quarters.'), ['ok']));
check('the singular "quarter" is not a claim of this rule (it can mean through, at the end of, or during)', statusOf('Away led 25-20 through the first quarter.').length === 0 && statusOf('Away led 99-98 after one quarter.').length === 0);
check('a player figure with no score is not judged', eq(statusOf('Smith has 18 points through three quarters tonight.'), ['no-score']));
check('a score after "as" belongs to another clause and is not bound', eq(statusOf('Smith has 18 points through three quarters as Away hold a 99-98 edge.'), ['no-score']));
check('a score after ", with" belongs to another clause and is not bound', eq(statusOf('Away leads through three quarters, with the lead at 99-98 now.'), ['no-score']));
{ const far = 'Away held a lead of 99-98 for most of the long evening, a margin that quietly stayed put through three quarters.';
  const gap = far.slice(far.indexOf('99-98') + 5, far.indexOf('through three quarters'));
  const clauseWord = /[;—–]|(?:,|\s)\s*(?:as|while|but|though|although|despite|whereas|before|which|who|with|and)\b/i.test(gap);
  check('a score further than the near limit, with no clause word in the gap, is not bound', gap.length > 48 && !clauseWord && eq(statusOf(far), ['no-score']), `gap ${gap.length} chars, clause word ${clauseWord}`);
  const nearOk = 'Away held a lead of 99-98 through three quarters.';
  check('the same score inside the near limit IS bound (the control for the one above)', eq(statusOf(nearOk), ['mismatch']), nearOk); }
check('a score in another sentence is not bound', eq(statusOf('Away hold a 99-98 lead. Smith has 18 points through three quarters.'), ['no-score']));
check('a record next to the phrase is not a score (a "5-22 season record" is a record)', eq(statusOf('Home, with a 5-22 season record, sat level through three quarters.'), ['no-score']) && eq(statusOf('Away improved to 12-15 overall, up 75-60 through three quarters.'), ['ok']));
check('a clock and a hyphenated word are not scores', eq(statusOf('Away led through three quarters with 4:28 left in a 3-point game.'), ['no-score']));
check('two scores bound to one phrase: one of them being the running score is enough', eq(statusOf('Away led 75-60 through three quarters before the 100-90 final.'), ['ok']));
check('a claim for more quarters than are listed is incomplete, never a hit', eq(statusOf('Away led 130-120 through six quarters.'), ['incomplete']));
check('two claims in one text are judged separately', eq(statusOf('Away led 50-40 through two quarters. Away held 99-98 through three quarters.'), ['ok', 'mismatch']));
// What ends the clause a phrase and its score share, one control per boundary (each is also a mutant of the harness).
check('a record that "fell to" precedes is not a score (only a record sits here: no score)', eq(statusOf('Phoenix fell to 4-6 after three quarters of poor shooting.'), ['no-score']) && eq(statusOf('Phoenix improved to 4-6 through three quarters of poor shooting.'), ['no-score']));
check('a dash ends the clause: a score past it is not bound', eq(statusOf('Away led through three quarters — a 99-98 margin the visitors never held.'), ['no-score']));
check('a semicolon ends the clause: a score past it is not bound', eq(statusOf('Smith has 18 points through three quarters; Away hold a 99-98 edge.'), ['no-score']));
check('"but" ends the clause: a score past it is not bound', eq(statusOf('Smith has 18 points through three quarters but Away hold a 99-98 edge.'), ['no-score']));
// The sentence-opening form reaches further than the general one. Each sentence is measured, so a control cannot pass by accident of its length.
const gapAfterPhrase = (t, score) => t.slice(t.indexOf('quarters') + 8, t.indexOf(score)).length;
{ const far = 'Through three quarters, the visitors kept pressing on both ends of the floor in front of a loud, restless home crowd all night long, holding a 99-98 edge.';
  check('an opening phrase binds a score only within NEAR_LEAD (80 characters), not any distance', gapAfterPhrase(far, '99-98') > 80 && eq(statusOf(far), ['no-score']), `gap ${gapAfterPhrase(far, '99-98')}`);
  const lead = 'Through two quarters, Away and Home traded the lead, with Away up 50-40 at the break.';
  const g = gapAfterPhrase(lead, '50-40');
  check('an opening phrase reaches past a clause word (and, with) that would stop the general form', g > 20 && g <= 80 && /\b(?:and|with)\b/.test(lead.slice(lead.indexOf('quarters'), lead.indexOf('50-40'))) && eq(statusOf(lead), ['ok']), `gap ${g}`);
  const dash = 'Through three quarters — a stretch Away controlled — the visitors held a 99-98 edge.';
  check('an opening phrase is still stopped by a dash', gapAfterPhrase(dash, '99-98') <= 80 && eq(statusOf(dash), ['no-score']), `gap ${gapAfterPhrase(dash, '99-98')}`); }
check('a date is not a score (the guard before the pair)', eq(statusOf('In the 2026-12-15 meeting, Away led through three quarters.'), ['no-score']));
check('a three-part record is not a score (the guard after the pair)', eq(statusOf('The 10-3-1 Wild led through three quarters.'), ['no-score']));
check('no context: every claim is no-context and nothing is a hit', (() => { const j = judgeQuarterClaims('Away led 99-98 through three quarters.', null); return eq(j.hits, []) && eq(j.claims.map((c) => c.status), ['no-context']); })());
check('empty and missing text have no claim', judgeQuarterClaims('', C).claims.length === 0 && judgeQuarterClaims(undefined, C).claims.length === 0 && quarterClaims(null).length === 0);

// ── 4. the record claim (staged) ─────────────────────────────────────────────────────────────────────────────
console.log('\n[4] recordClaimHits: the stored Pacers and Warriors recap (finding G4) against ESPN\'s post-game records');
const IND = ROW['401910120'];
const indCtx = parsePromptContext(promptFor(IND.espn));
check('the context for that game holds ESPN\'s records: Golden State 14-12 and 4-10, Indiana 11-15 and 6-7', eq(indCtx.teams.away.records, ['14-12', '4-10']) && eq(indCtx.teams.home.records, ['11-15', '6-7']), show(indCtx.teams));
const ir = recordClaimHits(IND.text, indCtx);
check('the recap\'s two records are two claims, both not in the context, so one hit', ir.claims.length === 2 && eq(ir.claims.map((c) => c.record), ['14-13', '12-15']) && ir.claims.every((c) => c.status === 'not-in-context') && eq(ir.hits, [RECORD_HIT]), show(ir));
check('the arithmetic the CC-CMD did (each record one game past ESPN\'s) is what the check reads: 14-13 against 14-12, 12-15 against 11-15', ir.claims[0].record !== indCtx.teams.away.records[0] && ir.claims[1].record !== indCtx.teams.home.records[0]);
const hou = ROW['401937096'];
const houCtx = parsePromptContext('Status: Final. Broadcast: x.\nGame data: Suns (4-6 season, 4-6 road) 110 @ Rockets (13-1 season, 13-1 home) 121 · Final');
const hr = recordClaimHits(hou.text, houCtx);
check('CONTROL (constructed context holding 13-1 and 4-6): the Houston and Phoenix records are claims and both are in the context', hr.claims.length === 2 && hr.claims.every((c) => c.status === 'ok') && eq(hr.hits, []), show(hr));
check('"improved its home record to 13-1" and "fell to 4-6 on the road" are both read as claims', eq(hr.claims.map((c) => c.record), ['13-1', '4-6']));
const realFinal = fin.ctx;   // the stored recap prompt of 401910145: Trail Blazers 17-11 and 10-5, Hornets 9-18 and 7-9
check('CONTROL (the stored final prompt): claiming the post-game record is fine, claiming the pre-game record moved again is not',
  eq(recordClaimHits('Portland improved to 17-11 overall.', realFinal).hits, []) && eq(recordClaimHits('Portland improved to 18-11 overall.', realFinal).hits, [RECORD_HIT]) && eq(recordClaimHits('Charlotte fell to 9-18 at the end.', realFinal).hits, []));
check('a series record is another window and is not read ("falls to 0-1 in the series")', eq(recordClaimHits('Boston falls to 0-1 in the series.', realFinal).claims.map((c) => c.status), ['other-window']) && recordClaimHits('Boston falls to 0-1 in the series.', realFinal).hits.length === 0);
check('a streak or last-N record is not read', recordClaimHits('Boston improved to 7-3 over the last ten games.', realFinal).hits.length === 0 && recordClaimHits('Denver fell to 2-8 in their last 10.', realFinal).hits.length === 0);
{ // each window word, alone, against a record the context does not hold (12-15); the same sentence with no window word is a hit
  const sent = (tail) => `Portland improved to 12-15 ${tail}`;
  const only = (tail) => { const r = recordClaimHits(sent(tail), realFinal); return r.hits.length === 0 && r.claims.length === 1 && r.claims[0].status === 'other-window'; };
  check('CONTROL the same record with no window word IS a hit (the context does not hold 12-15)', recordClaimHits(sent('on the night.'), realFinal).hits.includes(RECORD_HIT));
  check('"streak" marks another window', only('on a two-game winning streak.'));
  check('"straight" marks another window', only('with three straight wins.'));
  check('"in a row" marks another window', only('after four wins in a row.'));
  check('"head-to-head" marks another window', only('in head-to-head play.'));
  check('"meetings" marks another window', only('in their meetings this season.'));
  check('"the last ten" (number word) marks another window', only('over the last ten games.'));
  check('"the last 10" marks another window', only('in the last 10 games.')); }
check('a game that is not final is not judged (the context holds the PRE-game record)', recordClaimHits('Portland improved to 18-11 overall.', live5.ctx).claims.every((c) => c.status === 'no-context') && recordClaimHits('Portland improved to 18-11 overall.', live5.ctx).hits.length === 0);
check('no context and a context with no records are not judged', recordClaimHits('Portland improved to 18-11.', null).hits.length === 0 && recordClaimHits('Portland improved to 18-11.', { state: 'final', teams: { away: { name: 'A', records: [] }, home: { name: 'B', records: [] } }, periods: null }).hits.length === 0);
check('a record with no verb of motion is not a claim ("sits 1-7 at home", "the Celtics\' 8-2 home record")', recordClaimHits(ROW['401910106'].text, realFinal).claims.length === 0 && recordClaimHits(ROW['401910117'].text, realFinal).claims.length === 0);
check('empty and missing text have no claim', recordClaimHits('', realFinal).claims.length === 0 && recordClaimHits(undefined, realFinal).claims.length === 0);

// ── 5. the wired path: liveBriefHits and the retry prompt ────────────────────────────────────────────────────
console.log('\n[5] liveBriefHits and liveRetryPrompt with the context');
const lh = liveBriefHits(W.text, (s) => s, null, wl);
check('with the context, the Wizards text carries the quarter hit and the claim detail', eq(lh.hits.includes(QUARTER_HIT), true) && lh.claims.counts.mismatch === 1 && lh.claims.teams.away === 'Wizards', show(lh));
check('without the context there is no quarter reading and no `claims` key (the A1 callers are unchanged)', !liveBriefHits(W.text).hits.includes(QUARTER_HIT) && !('claims' in liveBriefHits(W.text)) && !('claims' in liveBriefHits(W.text, (s) => s, null, null)));
check('the quarter hit comes after the finality and banned hits, and does not replace them', (() => {
  const t = 'Boston held on for a 5-4 victory, a stunned crowd, ahead 117-114 through three quarters.';
  const h = liveBriefHits(t, (s) => s, null, wl);
  return eq(h.hits, ['calls-a-live-game-final', 'banned-phrase', QUARTER_HIT]);
})());
check('a live text with a CORRECT running score has no hit', liveBriefHits('Boston kept the lead, 91-90 through three quarters at TD Garden.', (s) => s, null, wl).hits.length === 0 && eq(liveBriefHits('Boston kept the lead, 91-90 through three quarters at TD Garden.', (s) => s, null, wl).claims.counts.ok, 1));
check('the verdict is still finalityAgreement(text, false), unchanged by the context', liveBriefHits(W.text, (s) => s, null, wl).verdict === finalityAgreement(W.text, false, null).verdict);
check('clean is applied before the claim is read: a claim in text the cleaner removes is not judged, and is judged without it', (() => {
  const strip = (s) => s.replace(/^Echoed: [^\n]*\n/, '');
  const t = 'Echoed: Boston led 117-114 through three quarters.\nBoston protects a three-point lead in the fourth quarter.';
  return liveBriefHits(t, strip, null, wl).hits.length === 0 && liveBriefHits(t, (x) => x, null, wl).hits.includes(QUARTER_HIT);
})());
check('clean is applied before the claim is read: an echoed header still does not hide a claim in the brief', liveBriefHits('FIELD GAME BRIEF\nA @ B | NBA\n\n' + W.text, (s) => s.replace(/^FIELD GAME BRIEF\n[^\n]*\n\n/, ''), null, wl).hits.includes(QUARTER_HIT));
const BASE = 'PROMPT-BODY-ONE-LINE';
const rp = liveRetryPrompt(BASE, W.text, lh);
check('the retry prompt starts with the original prompt and ends with the A1 closing line', rp.startsWith(BASE + '\n\n') && rp.endsWith('Rewrite the whole brief with these corrections applied.'));
check('it names the phrase, the score the draft gave and the running score by team', /SCORE WINDOW — CRITICAL/.test(rp) && rp.includes('"through three quarters"') && rp.includes('"117-114"') && rp.includes('Wizards 90, Celtics 91') && rp.includes('after 3 quarters'), rp.slice(BASE.length));
check('it carries no finality paragraph when the finality reading is clean', !/still in progress|BANNED PHRASE/.test(rp));
check('a draft with a finality hit AND a quarter hit gets both paragraphs in one prompt', (() => {
  const t = 'Boston held on for a 5-4 victory, ahead 117-114 through three quarters.';
  const h = liveBriefHits(t, (s) => s, null, wl);
  const p = liveRetryPrompt(BASE, t, h);
  return h.hits.length === 2 && /still in progress/.test(p) && /SCORE WINDOW/.test(p);
})());
check('without team names the prompt still gives the running score (away-home)', (() => {
  const h = { hits: [QUARTER_HIT], claims: { teams: null, claims: [{ status: 'mismatch', phrase: 'through one quarter', n: 1, pairs: ['9-9'], away: 25, home: 20 }] } };
  const p = liveRetryPrompt(BASE, 'x', h);
  return p.includes('25-20 (away-home)') && p.includes('after 1 quarter.');
})());
check('at most two claims are named in one prompt', (() => {
  const claims = [1, 2, 3].map((n) => ({ status: 'mismatch', phrase: `through ${n} quarters`, n, pairs: ['9-9'], away: 1, home: 2 }));
  const p = liveRetryPrompt(BASE, 'x', { hits: [QUARTER_HIT], claims: { teams: null, claims } });
  return (p.match(/SCORE WINDOW/g) || []).length === 2;
})());
check('the retry prompt names the claim that is wrong and not the one that is right', (() => {
  const t = 'Away led 50-40 through two quarters. Away held 99-98 through three quarters.';
  const h = liveBriefHits(t, (x) => x, null, C);
  const p = liveRetryPrompt(BASE, t, h);
  return h.claims.claims.map((c) => c.status).join() === 'ok,mismatch' && (p.match(/SCORE WINDOW/g) || []).length === 1 && p.includes('"99-98"') && !p.includes('"50-40"');
})());

// ── 6. the real chain, scripted proxy ────────────────────────────────────────────────────────────────────────
console.log('\n[6] runQualityChain, scripted proxy (the A1 retry path, now with the quarter reading)');
const CHAIN_PROMPT = wizLive;                       // a live Wizards-at-Celtics prompt: fourth quarter in progress
const A1_END = 'Rewrite the whole brief with these corrections applied.';
const LIVE = { home: 'Celtics', away: 'Wizards', finalizedAt: null };
const BAD = W.text;                                  // the stored row: "ahead 117-114 through three quarters"
const GOOD = "Anthony Davis dropped 31 points this season to lead Washington, but Jayson Tatum's 36 points this season kept Boston ahead 91-90 through three quarters at TD Garden. Boston protects a three-point lead in the fourth quarter on ESPN.";
const STILL_BAD = BAD.replace('117-114', '116-113');
check('control: the scripted GOOD text has no hit in the live context and BAD does', liveBriefHits(GOOD, (s) => s, null, wl).hits.length === 0 && liveBriefHits(BAD, (s) => s, null, wl).hits.includes(QUARTER_HIT) && liveBriefHits(STILL_BAD, (s) => s, null, wl).hits.includes(QUARTER_HIT));
// Earlier layers of the real chain (the stat-figure check, the tone judge) call the proxy before the A1 gate does. Their
// calls are scripted to leave the draft as it is: 'other' returns the draft under test, 'judge' passes, and only the
// A1 retry has a scripted reply. A call kind the script does not know answers a sentinel that would show in the text.
function scripted({ judge = 'PASS', a1 = [] } = {}) {
  const calls = []; const queue = [...a1];
  const fn = async (p) => {
    const kind = p.endsWith(A1_END) ? 'a1' : p.startsWith('Write a FIELD Game Brief') ? 'other' : 'judge';
    calls.push({ kind, p });
    if (kind === 'judge') return judge;
    if (kind === 'other') return fn.draft;
    const r = queue.shift(); return r === undefined ? 'UNSCRIPTED CALL — the script had no reply for this' : r;
  };
  fn.calls = calls; fn.of = (k) => calls.filter((c) => c.kind === k);
  return fn;
}
const run = (prompt, draft, proxy, opts = {}) => { proxy.draft = draft; return runQualityChain(prompt, draft, proxy, { sport: null, game: LIVE, refuseLive: true, ...opts }); };
{ // Q1: the retry names the window and fixes it
  const px = scripted({ a1: [GOOD] }); const r = await run(CHAIN_PROMPT, BAD, px);
  check('Q1 a quarter mismatch in a live game gets exactly one A1 retry', px.of('a1').length === 1, `a1 calls ${px.of('a1').length}; other ${px.of('other').length}`);
  check('Q1 the first hit is the quarter hit and nothing else', eq(r.live_check.first, [QUARTER_HIT]), show(r.live_check));
  check('Q1 the retry prompt starts with the original prompt and names the running score', px.of('a1')[0].p.startsWith(CHAIN_PROMPT) && px.of('a1')[0].p.includes('Wizards 90, Celtics 91') && px.of('a1')[0].p.includes('"117-114"'));
  check('Q1 the retry passes: its text is returned, A1 is in layers_fired, outcome retried-accepted', r.text === GOOD && r.layers_fired.includes('A1') && r.live_check.accepted_retry === true && r.live_check.refused === false && eq(r.live_check.final, []), show(r.live_check));
  check('Q1 the draft and the candidate are kept for the record', r.live_check.draft === BAD && r.live_check.candidate === GOOD);
}
{ // Q2: the retry repeats the mistake
  const px = scripted({ a1: [STILL_BAD] }); const r = await run(CHAIN_PROMPT, BAD, px);
  check('Q2 a retry that repeats the mistake is REFUSED, with the quarter hit as the remaining reason', r.live_check.refused === true && eq(r.live_check.final, [QUARTER_HIT]) && eq(r.live_check.first, [QUARTER_HIT]), show(r.live_check));
  check('Q2 only one A1 retry is made and the text returned is the draft', px.of('a1').length === 1 && r.text === BAD.trim() && !r.layers_fired.includes('A1'));
}
{ // Q3: the draft is right
  const px = scripted(); const r = await run(CHAIN_PROMPT, GOOD, px);
  check('Q3 a draft whose score is the running score has no retry and is outcome clean', px.of('a1').length === 0 && eq(r.live_check.first, []) && r.live_check.refused === false && r.text === GOOD.trim(), show(r.live_check));
}
{ // Q4: a finished game
  const px = scripted(); const r = await run(CHAIN_PROMPT, BAD, px, { game: { ...LIVE, finalizedAt: true } });
  check('Q4 CONTROL a finished game is not read by the live layer (A9 is live-only today)', px.of('a1').length === 0 && r.live_check === undefined, show(r.live_check));
}
{ // Q5: the prompt carries no quarter scores
  const px = scripted(); const r = await run('Write a FIELD Game Brief for this NBA game.\nStatus: In Progress.', BAD, px);
  check('Q5 CONTROL a prompt with no Game data line: no quarter reading, no A9 hit, no retry', px.of('a1').length === 0 && eq(r.live_check.first, []), show(r.live_check));
  const px2 = scripted(); const r2 = await run(promptFor(W.espn, { state: 'Scheduled', away: [], home: [] }).replace(/ · Q1-Q0: /, ' · '), BAD, px2);
  check('Q5b CONTROL a prompt with a Game data line and no quarter scores: no retry', px2.of('a1').length === 0 && eq(r2.live_check.first, []), show(r2.live_check));
}
{ // Q6: the claim is about the quarter in progress
  const q3 = promptFor(W.espn, { state: 'In Progress', away: [32, 30, 28], home: [35, 33, 23], scores: [90, 91] }); // Q3 is being played: two quarters are finished
  const px = scripted(); const r = await run(q3, 'Boston led 91-90 through three quarters at TD Garden tonight.', px);
  check('Q6 CONTROL a claim about the quarter in progress (three quarters, Q3 being played) is not judged: no hit, no retry', px.of('a1').length === 0 && eq(r.live_check.first, []), show(r.live_check));
  const px2 = scripted(); const r2 = await run(CHAIN_PROMPT, "Boston's lead stood at 117-114 through four quarters at TD Garden tonight.", px2);
  check('Q6b "through four quarters" in a live Q4 is the finality lexicon\'s hit, not this rule\'s (the quarter hit is absent)', eq(r2.live_check.first, ['calls-a-live-game-final']) && !r2.live_check.first.includes(QUARTER_HIT), show(r2.live_check));
}
{ // Q7: no opt-in
  const px = scripted(); px.draft = BAD; const r = await runQualityChain(CHAIN_PROMPT, BAD, px, { sport: null, game: LIVE });
  check('Q7 CONTROL without opts.refuseLive the layer does not run', px.of('a1').length === 0 && r.live_check === undefined);
}
{ // Q8: a finality hit and a quarter hit together, one retry names both
  const t = 'Boston held on for a 5-4 victory over Washington, ahead 117-114 through three quarters at TD Garden.';
  const px = scripted({ a1: [GOOD] }); const r = await run(CHAIN_PROMPT, t, px);
  check('Q8 both hits are named in the first check and ONE retry carries both paragraphs', eq(r.live_check.first, ['calls-a-live-game-final', QUARTER_HIT]) && px.of('a1').length === 1 && /still in progress/.test(px.of('a1')[0].p) && /SCORE WINDOW/.test(px.of('a1')[0].p), show(r.live_check));
}

// ── 7. the source ────────────────────────────────────────────────────────────────────────────────────────────
console.log('\n[7] the source');
check('the two hit names are the strings the record stores (first_hits and final_hits carry them verbatim)', QUARTER_HIT === 'quarter-claim-mismatch' && RECORD_HIT === 'record-claim-not-in-context', `${QUARTER_HIT} / ${RECORD_HIT}`);
check('the quarter hit name is documented in CONTRACTS.md beside the other detector names', contractsSrc.includes(QUARTER_HIT) && /`calls-a-live-game-final`, `contradicts-itself`, `banned-phrase`, `quarter-claim-mismatch`/.test(contractsSrc), 'CONTRACTS.md first_hits line');
const callersOfRecord = (qualitySrc.match(/\brecordClaimHits\(/g) || []).length;
const finalBlock = qualitySrc.slice(qualitySrc.indexOf('opts.checkFinalRecord === true'), qualitySrc.indexOf('scoreProse(', qualitySrc.indexOf('opts.checkFinalRecord === true')));
const liveBlock = qualitySrc.slice(qualitySrc.indexOf('opts.refuseLive === true'), qualitySrc.indexOf('opts.checkFinalRecord === true'));
const liveFn = (/export function liveBriefHits[\s\S]*?\n}\n/.exec(qualitySrc) || [''])[0];
check('recordClaimHits is WIRED for final recaps only: defined once, called twice in the checkFinalRecord block, not in the live (A1) block, not in liveBriefHits, not in src/index.js', callersOfRecord === 3 && (finalBlock.match(/\brecordClaimHits\(/g) || []).length === 2 && finalBlock.length > 200 && liveBlock.length > 200 && !/recordClaimHits/.test(liveBlock) && liveFn.length > 100 && !/recordClaimHits/.test(liveFn) && !/recordClaimHits/.test(indexSrc), `occurrences in journalism-quality.js: ${callersOfRecord}; final block ${finalBlock.length} chars, live block ${liveBlock.length} chars`);
check('recordClaimHits carries its WIRED note (the owner ruling, one retry, no refusal) and no STAGED tag', /WIRED 2026-12-21: runQualityChain calls it for a FINAL game[\s\S]{0,700}never refused/.test(qualitySrc) && !/the record claim \(STAGED\)/.test(qualitySrc) && !/STAGED \(Rule 63\/74\)[\s\S]{0,600}ruling on what a refused/.test(qualitySrc));
check('the chain passes the prompt context to BOTH judgements (the first and the retried text)', /liveBriefHits\(text, clean, sport, claimCtx\)/.test(qualitySrc) && /liveBriefHits\(candidate, clean, sport, claimCtx\)/.test(qualitySrc));
check('the scoring is unchanged: scoreProse does not call the claim functions', !/judgeQuarterClaims|parsePromptContext/.test((/export async function scoreProse[\s\S]*?\n}\n/.exec(qualitySrc) || [''])[0]));

console.log(`\ncoverage: ${nRows} verbatim stored briefs (${nRowsJudged} with a score the detector judged), ${nClaims} "through N quarters" claims of which ${nJudged} judged and ${nHit} hit, against ESPN linescores; ${fxPrompts.rows.length} stored prompts parsed; 1 stored recap for the record rule (wired; its own 20-recap check is scripts/check-final-recap-record.mjs); the chain with a scripted proxy. A sample of the corpus, not a rate.`);
if (fail) { console.log(`\n${fail} failed, ${passed} passed`); process.exit(1); }
console.log(`ok ${passed} assertions`);
