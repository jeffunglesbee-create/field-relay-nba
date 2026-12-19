#!/usr/bin/env node
// Ask A1 (CC-CMD-2026-08-23-finality-dimension): a LIVE game's brief that still fails the two deterministic
// detectors after one retry is not stored, and the previous brief stays served.
//
// WHAT THIS RUNS, and how each part is run:
//   1. The pure functions (liveBriefHits, finalityEvidence, liveRetryPrompt) over VERBATIM stored `game_live` rows
//      (scripts/fixtures/live-refusal-a1-rows.json: ids and read date inside) and over labelled controls.
//   2. The REAL runQualityChain with a scripted proxy that records every call: a clean draft, a hit that one retry
//      fixes, a hit the retry does not fix, a contradiction, a banned phrase that layer 2h's own retry leaves in
//      (finding F3), an unusable retry, and the controls that must NOT change (opt-out, a finished game, a game with
//      no finality fact, no game).
//   3. The recorder (src/live-refusal.js) against a recording D1 mock: the three outcomes, the impossible shapes,
//      NULL texts on a clean row, and no UPDATE / DELETE / REPLACE / upsert anywhere in the file (insert-only).
//   4. The shipped consumer block in src/index.js, EXECUTED: the text between `const _a1 = ...` and
//      `const finalText = ...` is cut out of the source and run with stubs, so a refusal is seen to ack the message,
//      skip the code below it and write nothing, and a failing record write is seen not to change that decision.
//      The rest of the consumer is not run here (it needs the queue, KV and the proxy), so its call to the chain,
//      its import, and the order of the block against the two writes are asserted from the source text, which
//      proves the call is there and not that it runs.
//
// WHAT THIS DOES NOT SHOW (printed as the coverage line, Rule 91): eight stored rows, not a rate. The rate over all
// 4672 stored game_live rows (1386 call a live game final, 18 contradict themselves, 223 hold a banned phrase; 6 of
// 110 written since the A0 deploy) was measured by the same functions and is in the fixture's `_sizing`. Whether the
// detectors are RIGHT on live prose is not shown: three of the rows below are read as false positives and are
// listed, not asserted. What the model does with the retry prompt is not shown either (the proxy is scripted).
//
// Flags (used by scripts/mutate-live-refusal-a1.mjs, which runs this against broken copies):
//   --quality <journalism-quality.js>  --index <index.js>  --refusal <live-refusal.js>  --served <live-brief-served-read.mjs>  --fail-fast
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const FAIL_FAST = argv.includes('--fail-fast');
const REFUSAL_PATH = path.resolve(flag('--refusal') || 'src/live-refusal.js');
const SERVED_PATH = path.resolve(flag('--served') || 'scripts/live-brief-served-read.mjs');
const q = await import(pathToFileURL(path.resolve(flag('--quality') || 'src/journalism-quality.js')).href);
const rf = await import(pathToFileURL(REFUSAL_PATH).href);
const { judgeServed, eventIdOf } = await import(pathToFileURL(SERVED_PATH).href);
const indexSrc = fs.readFileSync(path.resolve(flag('--index') || 'src/index.js'), 'utf8');
const refusalSrc = fs.readFileSync(REFUSAL_PATH, 'utf8');
const fx = JSON.parse(fs.readFileSync(path.resolve('scripts/fixtures/live-refusal-a1-rows.json'), 'utf8'));
const { liveBriefHits, finalityEvidence, liveRetryPrompt, finalityAgreement, hasCliche, runQualityChain, stripEchoedHeader } = q;

let passed = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok   ${name}`); return; }
  fail++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  if (FAIL_FAST) { console.log(`\n${fail} failed`); process.exit(1); }
};
const show = (x) => JSON.stringify(x);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const rowOf = (role) => fx.rows.find(r => r.role === role);
const ROW = { final: rowOf('calls-final'), contra: rowOf('contradicts'), banned: rowOf('banned'), agrees: rowOf('clean-agrees'), neither: rowOf('clean-neither') };
const DOUBTFUL = fx.rows.filter(r => r.role === 'doubtful');

console.log('live brief refusal (ask A1): stored rows and controls through the real functions');

// ── 1. the pure functions ───────────────────────────────────────────────────────────────────────────────
console.log('\n[1] hits on verbatim stored game_live rows');
const hitsOf = (t) => liveBriefHits(t);
check(`${ROW.final.id}: calls a live game final`, eq(hitsOf(ROW.final.text).hits, ['calls-a-live-game-final']), show(hitsOf(ROW.final.text)));
check(`${ROW.contra.id}: contradicts itself`, eq(hitsOf(ROW.contra.text).hits, ['contradicts-itself']), show(hitsOf(ROW.contra.text)));
check(`${ROW.banned.id}: banned phrase only`, eq(hitsOf(ROW.banned.text).hits, ['banned-phrase']) && eq(hitsOf(ROW.banned.text).banned, ['to overcome']), show(hitsOf(ROW.banned.text)));
check(`${ROW.agrees.id}: a live game read as live has no hit`, eq(hitsOf(ROW.agrees.text).hits, []) && hitsOf(ROW.agrees.text).verdict === 'agrees', show(hitsOf(ROW.agrees.text)));
check(`${ROW.neither.id}: no finality wording has no hit (abstention is not a hit)`, eq(hitsOf(ROW.neither.text).hits, []) && hitsOf(ROW.neither.text).verdict === 'no-clear-reading', show(hitsOf(ROW.neither.text)));
check('the verdict named is finalityAgreement(text, false), not a second reading', fx.rows.every(r => liveBriefHits(r.text).verdict === finalityAgreement(r.text, false).verdict));
check('the banned list named is hasCliche(text), not a second list', fx.rows.every(r => eq(liveBriefHits(r.text).banned, hasCliche(r.text))));
check('empty and missing text have no hit', eq(liveBriefHits('').hits, []) && eq(liveBriefHits(undefined).hits, []) && eq(liveBriefHits(null).hits, []));

console.log('\n[1b] stored rows the detector flags and that read as FALSE POSITIVES (listed, not asserted as right)');
for (const r of DOUBTFUL) {
  const h = liveBriefHits(r.text);
  console.log(`  note ${r.id}: hits ${show(h.hits)}  evidence ${show(finalityEvidence(r.text).final)}\n       ${r.note}`);
}
check('the three doubtful rows are hits today (the mechanics below treat them like any hit)', DOUBTFUL.length === 3 && DOUBTFUL.every(r => liveBriefHits(r.text).hits.length > 0));

console.log('\n[1c] the text judged is the text that would be stored (clean is applied first)');
const HEADER = 'FIELD GAME BRIEF\nBayern 2-1 win over Köln | Full Time\n\n';
const withHeader = HEADER + ROW.agrees.text;
// The stored body is hedged ("remain scoreless ... minutes into"), so a final-reading header over it is a
// self-contradiction, not a plain final reading. Asserted as that, exactly.
check('control, not a stored row: a header line holding "2-1 win over" over a hedged body is a hit when judged as it came', eq(liveBriefHits(withHeader).hits, ['contradicts-itself']), show(liveBriefHits(withHeader)));
check('the same text judged after the header strip has no hit', eq(liveBriefHits(withHeader, stripEchoedHeader).hits, []), show(liveBriefHits(withHeader, stripEchoedHeader)));

console.log('\n[1d] the evidence the retry prompt quotes');
const evF = finalityEvidence(ROW.final.text);
check('the stored 5-4 victory row quotes its own words', evF.final.includes('5-4 victory') && evF.final.includes('victory over'), show(evF));
check('evidence is empty for a live game read as live', finalityEvidence(ROW.agrees.text).final.length === 0, show(finalityEvidence(ROW.agrees.text)));
const evC = finalityEvidence(ROW.contra.text);
check('the contradiction quotes both sides (hedged and final)', evC.hedged.length > 0 && evC.final.length > 0, show(evC));
check('evidence is capped (4 final, 3 hedged)', finalityEvidence('won 1-0 beat lost to defeated edged 2-1 win 3-2 victory').final.length <= 4);
const readingOf = (t) => finalityAgreement(t, false).reading;
const agreeWithReading = (t) => { const ev = finalityEvidence(t), rd = readingOf(t);
  return (ev.final.length > 0) === (rd === 'final' || rd === 'mixed') && (ev.hedged.length > 0) === (rd === 'hedged' || rd === 'mixed'); };
check('evidence agrees with finalityAgreement\'s reading on every stored row held here', fx.rows.every(r => agreeWithReading(r.text)), fx.rows.filter(r => !agreeWithReading(r.text)).map(r => r.id).join(', '));
// The fifth sentence is the case the second hedge pattern exists for: "held ... scoreless" is read as a result and
// masks the word, so only the unmasked "remains scoreless" still hedges it.
const CONTROLS = ['The Blues held Boston scoreless through two periods.', 'Both teams remain scoreless at halftime.', 'Seattle held on to beat Boston 3-2.', 'A quiet night with nothing to read.', 'Seattle held the lead while Boston remains scoreless.'];
check('control, not stored rows: evidence agrees with the reading on five labelled sentences', CONTROLS.every(agreeWithReading), CONTROLS.filter(t => !agreeWithReading(t)).join(' | '));
check('"held ... scoreless" is a result, not a hedge: the evidence does not offer "scoreless" as one', !finalityEvidence('The Blues held Boston scoreless for two periods.').hedged.includes('scoreless'), show(finalityEvidence('The Blues held Boston scoreless for two periods.')));
check('evidence lists a repeated word once', eq(finalityEvidence('They beat A, then beat B and beat C.').final, ['beat']), show(finalityEvidence('They beat A, then beat B and beat C.')));
check('evidence on empty text is empty and does not throw', eq(finalityEvidence(''), { final: [], hedged: [] }) && eq(finalityEvidence(undefined), { final: [], hedged: [] }));

console.log('\n[1e] the retry prompt');
const BASE = 'PROMPT-BODY-ONE-LINE';
const pF = liveRetryPrompt(BASE, ROW.final.text, hitsOf(ROW.final.text));
check('it starts with the original prompt, unchanged', pF.startsWith(BASE + '\n\n'));
check('a final-calling draft: names the game as in progress and quotes the matched words', /still in progress/.test(pF) && pF.includes('"5-4 victory"'), pF.slice(BASE.length));
check('a final-calling draft: no banned-phrase paragraph', !/BANNED PHRASE/.test(pF));
const pC = liveRetryPrompt(BASE, ROW.contra.text, hitsOf(ROW.contra.text));
check('a contradiction: names both readings', /says the game is in progress/.test(pC) && /also reads as finished/.test(pC) && pC.includes(`"${evC.hedged[0]}"`) && pC.includes(`"${evC.final[0]}"`), pC.slice(BASE.length));
const pB = liveRetryPrompt(BASE, ROW.banned.text, hitsOf(ROW.banned.text));
check('a banned phrase: names the phrase and says it is banned outright', pB.includes('"to overcome"') && /banned outright/.test(pB) && !/still in progress/.test(pB), pB.slice(BASE.length));
check('every retry prompt asks for the whole brief again', [pF, pC, pB].every(p => p.endsWith('Rewrite the whole brief with these corrections applied.')));
const both = liveBriefHits(ROW.final.text + ' It was a stunned crowd.');
check('control: a draft with a final reading AND a banned phrase gets both paragraphs in ONE prompt', (() => {
  const p = liveRetryPrompt(BASE, ROW.final.text + ' It was a stunned crowd.', both);
  return both.hits.length === 2 && /still in progress/.test(p) && /BANNED PHRASE/.test(p) && p.includes('"stunned"');
})(), show(both));

// ── 2. the real chain with a scripted proxy ──────────────────────────────────────────────────────────────
console.log('\n[2] runQualityChain, scripted proxy (one entry per call, in order)');
const PROMPT = 'Write a short live brief for this game.';
const LIVE = { home: 'Pittsburgh', away: 'Seattle', finalizedAt: null };
const A1_END = 'Rewrite the whole brief with these corrections applied.';
const FIXED_LIVE = 'Pittsburgh currently leads Seattle 5-4 at PPG Paints Arena, with Erik Karlsson holding 2 goals and 3 points as the Kraken keep pushing.';
const STILL_FINAL = 'Pittsburgh held on for a 5-4 victory over Seattle at PPG Paints Arena, with Erik Karlsson holding 2 goals and 3 points.';
check('control: the scripted "fixed" text is read as live and the "still final" text is not', hitsOf(FIXED_LIVE).hits.length === 0 && hitsOf(STILL_FINAL).hits.includes('calls-a-live-game-final'), `${show(hitsOf(FIXED_LIVE))} ${show(hitsOf(STILL_FINAL))}`);

function scripted({ judge = 'PASS', h2 = [], a1 = [] } = {}) {
  const calls = []; const queues = { h2: [...h2], a1: [...a1] };
  const fn = async (p) => {
    const kind = p.endsWith(A1_END) ? 'a1' : (p.startsWith(PROMPT) && /BANNED PHRASE — CRITICAL/.test(p)) ? 'h2' : p.startsWith(PROMPT) ? 'other' : 'judge';
    calls.push({ kind, p });
    if (kind === 'judge') return judge;
    if (kind === 'a1' || kind === 'h2') { const r = queues[kind].shift(); return r === undefined ? 'UNSCRIPTED CALL — the script had no reply for this' : r; }
    return 'UNSCRIPTED CALL — the script had no reply for this';
  };
  fn.calls = calls; fn.of = (k) => calls.filter(c => c.kind === k);
  return fn;
}
const run = (draft, proxy, opts = {}) => runQualityChain(PROMPT, draft, proxy, { sport: null, game: LIVE, refuseLive: true, ...opts });

{ // S1 clean
  const px = scripted(); const r = await run(ROW.agrees.text, px);
  check('S1 a live draft with no hit: no A1 retry, text unchanged, outcome clean', px.of('a1').length === 0 && r.text === ROW.agrees.text.trim() && eq(r.live_check.first, []) && r.live_check.refused === false && rf.liveCheckOutcome(r.live_check) === 'clean', show(r.live_check));
  check('S1 it did not add A1 to layers_fired', !r.layers_fired.includes('A1'));
}
{ // S2 retry fixes it
  const px = scripted({ a1: [FIXED_LIVE] }); const r = await run(ROW.final.text, px);
  check('S2 a final-calling draft gets exactly one A1 retry', px.of('a1').length === 1, `a1 calls ${px.of('a1').length}`);
  check('S2 the retry passes: its text is returned and A1 is in layers_fired', r.text === FIXED_LIVE && r.layers_fired.includes('A1') && r.live_check.accepted_retry === true && r.live_check.refused === false && rf.liveCheckOutcome(r.live_check) === 'retried-accepted', show(r.live_check));
  check('S2 the retry prompt carries the original prompt and the matched words', px.of('a1')[0].p.startsWith(PROMPT) && px.of('a1')[0].p.includes('"5-4 victory"'));
  check('S2 the draft is kept in live_check (for the record), the candidate is the retry', r.live_check.draft === ROW.final.text && r.live_check.candidate === FIXED_LIVE);
  check('S2 retries counts the accepted retry', r.retries >= 1);
}
{ // S3 retry still fails
  const px = scripted({ a1: [STILL_FINAL] }); const r = await run(ROW.final.text, px);
  check('S3 a retry that still calls the game final is REFUSED', r.live_check.refused === true && rf.liveCheckOutcome(r.live_check) === 'refused', show(r.live_check));
  check('S3 only one A1 retry is ever made', px.of('a1').length === 1, `a1 calls ${px.of('a1').length}`);
  check('S3 the text returned is the draft, not the failed retry (the retry is in live_check.candidate)', r.text === ROW.final.text.trim() && r.live_check.candidate === STILL_FINAL);
  check('S3 A1 is not in layers_fired for a refusal', !r.layers_fired.includes('A1'));
  check('S3 the final hits name the verdict that remained', eq(r.live_check.final, ['calls-a-live-game-final']), show(r.live_check.final));
}
{ // S4 contradiction
  const px = scripted({ a1: [ROW.contra.text] }); const r = await run(ROW.contra.text, px);
  check('S4 a self-contradicting draft whose retry contradicts itself again is refused with that verdict', r.live_check.refused === true && eq(r.live_check.first, ['contradicts-itself']) && eq(r.live_check.final, ['contradicts-itself']), show(r.live_check));
}
{ // S5 banned phrase survives 2h's own retry (F3)
  const px = scripted({ h2: [ROW.banned.text], a1: [FIXED_LIVE] });
  const r = await run(ROW.banned.text, px);
  check('S5 layer 2h retried once and accepted text that still holds the phrase (finding F3, executed)', px.of('h2').length === 1 && r.layers_fired.includes('2h'));
  check('S5 A1 catches what 2h let through and fixes it with its own single retry', px.of('a1').length === 1 && r.live_check.accepted_retry === true && r.text === FIXED_LIVE && eq(r.live_check.first, ['banned-phrase']), show(r.live_check));
}
{ // S6 unusable retry
  const px = scripted({ a1: ['Too short.'] }); const r = await run(ROW.final.text, px);
  check('S6 a retry shorter than 30 characters is not accepted and the draft is refused', r.live_check.refused === true && r.live_check.retried === false && r.text === ROW.final.text.trim(), show(r.live_check));
  const px2 = scripted({ a1: [null] }); const r2 = await run(ROW.final.text, px2);
  check('S6 a retry that returns nothing refuses the draft', r2.live_check.refused === true && r2.live_check.candidate === null, show(r2.live_check));
}
{ // S7 controls: nothing changes
  const calls = (opts, game) => { const px = scripted({ a1: [FIXED_LIVE] }); return runQualityChain(PROMPT, ROW.final.text, px, { sport: null, game, ...opts }).then(r => ({ r, px })); };
  const a = await calls({}, LIVE);
  check('S7a a live game without opts.refuseLive: no live_check, no A1 call, the final-calling draft is returned as before', !('live_check' in a.r) && a.px.of('a1').length === 0 && a.r.text === ROW.final.text.trim(), show(Object.keys(a.r)));
  const b = await calls({ refuseLive: true }, { ...LIVE, finalizedAt: true });
  check('S7b a FINISHED game (finalizedAt true): no live_check, no A1 call', !('live_check' in b.r) && b.px.of('a1').length === 0);
  const noFact = { home: 'Pittsburgh', away: 'Seattle' };
  const c = await calls({ refuseLive: true }, noFact);
  check('S7c a game with no finality fact (key absent): no live_check, no A1 call', !('live_check' in c.r) && c.px.of('a1').length === 0);
  const d = await calls({ refuseLive: true }, null);
  check('S7d no game at all: no live_check, no A1 call', !('live_check' in d.r) && d.px.of('a1').length === 0);
  const e = await calls({ refuseLive: 'yes' }, LIVE);
  check('S7e refuseLive must be exactly true (a truthy string does not opt in)', !('live_check' in e.r) && e.px.of('a1').length === 0);
  const f = await calls({ refuseLive: true }, { ...LIVE, finalizedAt: false });
  check('S7f finalizedAt false is not "live" (only null is): no live_check', !('live_check' in f.r));
}
{ // S8 the budget
  const px = scripted({ h2: [ROW.banned.text], a1: [FIXED_LIVE] }); const r = await run(ROW.banned.text, px, { maxRetries: 1 });
  check('S8 with maxRetries 1 spent on layer 2h, A1 still makes its own retry', px.of('a1').length === 1 && r.live_check.accepted_retry === true, show({ calls: px.calls.map(c => c.kind), lc: r.live_check }));
}
{ // S9 clean applied inside the chain
  const px = scripted({ a1: [FIXED_LIVE] });
  const r = await runQualityChain(PROMPT, withHeader, px, { sport: null, game: LIVE, refuseLive: true, liveClean: stripEchoedHeader });
  check('S9 liveClean: a header-only hit is not a hit once the header is stripped', eq(r.live_check.first, []) && px.of('a1').length === 0, show(r.live_check));
  const px2 = scripted({ a1: [FIXED_LIVE] });
  const r2 = await runQualityChain(PROMPT, withHeader, px2, { sport: null, game: LIVE, refuseLive: true });
  check('S9 without liveClean the same text is judged as it came (a hit)', eq(r2.live_check.first, ['contradicts-itself']), show(r2.live_check));
}
{ // S10 score
  const px = scripted({ a1: [FIXED_LIVE] }); const r = await run(ROW.final.text, px);
  const want = await q.scoreProse(FIXED_LIVE, { sport: null, game: LIVE, matchupNote: null });
  check('S10 the returned score is the score of the returned text', r.score === want, `${r.score} vs ${want}`);
}

// ── 3. the recorder ───────────────────────────────────────────────────────────────────────────────────
console.log('\n[3] the record (src/live-refusal.js) against a recording D1');
const mockEnv = () => { const log = []; return { log, env: { ARCHIVE_DB: { prepare(sql) { return { bind: (...b) => ({ run: async () => { log.push({ sql, b }); return {}; } }), run: async () => { log.push({ sql, b: [] }); return {}; } }; } } } }; };
const base = { date: '2026-12-19', briefId: 'game_live_nhl_1', gameId: '1', sport: 'NHL', jobId: null, cycleId: 'c1', gameHash: 'h1' };
const lcClean = { first: [], final: [], verdict: 'agrees', banned: [], retried: false, refused: false, accepted_retry: false, candidate: null, draft: 'D' };
const lcAcc = { first: ['calls-a-live-game-final'], final: [], verdict: 'calls-a-live-game-final', banned: [], retried: true, refused: false, accepted_retry: true, candidate: 'C', draft: 'D' };
const lcRef = { first: ['calls-a-live-game-final'], final: ['calls-a-live-game-final'], verdict: 'calls-a-live-game-final', banned: [], retried: true, refused: true, accepted_retry: false, candidate: 'C', draft: 'D' };
check('outcome: clean, retried-accepted, refused', rf.liveCheckOutcome(lcClean) === 'clean' && rf.liveCheckOutcome(lcAcc) === 'retried-accepted' && rf.liveCheckOutcome(lcRef) === 'refused');
const throws = (f) => { try { f(); return false; } catch { return true; } };
check('outcome throws on shapes that cannot happen', throws(() => rf.liveCheckOutcome(null)) && throws(() => rf.liveCheckOutcome({ ...lcClean, refused: true })) && throws(() => rf.liveCheckOutcome({ ...lcClean, retried: true })) && throws(() => rf.liveCheckOutcome({ ...lcRef, accepted_retry: true })) && throws(() => rf.liveCheckOutcome({ ...lcRef, refused: false })));
{ const m = mockEnv(); const o = await rf.writeLiveCheckRecord(m.env, { ...base, liveCheck: lcClean });
  const ins = m.log.filter(l => /^\s*INSERT INTO live_check_records/.test(l.sql));
  check('a clean check writes one row with NULL texts (it is the denominator)', o === 'clean' && ins.length === 1 && ins[0].b[7] === 'clean' && ins[0].b[12] === null && ins[0].b[13] === null, show(ins[0]?.b)); }
{ const m = mockEnv(); const o = await rf.writeLiveCheckRecord(m.env, { ...base, liveCheck: lcRef });
  const ins = m.log.filter(l => /^\s*INSERT INTO live_check_records/.test(l.sql));
  check('a refusal keeps the draft and the retried text', o === 'refused' && ins[0].b[12] === 'D' && ins[0].b[13] === 'C' && ins[0].b[7] === 'refused', show(ins[0]?.b)); }
{ const m = mockEnv(); const o = await rf.writeLiveCheckRecord(m.env, { ...base, liveCheck: lcAcc });
  const ins = m.log.filter(l => /^\s*INSERT INTO live_check_records/.test(l.sql));
  check('an accepted retry keeps the draft it replaced and the retry', o === 'retried-accepted' && ins[0].b[12] === 'D' && ins[0].b[13] === 'C', show(ins[0]?.b)); }
{ const m = mockEnv(); const o = await rf.writeLiveCheckRecord(m.env, { ...base, liveCheck: lcRef });
  const tableDdl = m.log.filter(l => /^\s*CREATE TABLE IF NOT EXISTS\s/.test(l.sql) && l.sql.includes('live_check_records'));
  check('the table is created (IF NOT EXISTS) before the first insert', tableDdl.length === 1 && m.log.indexOf(tableDdl[0]) < m.log.findIndex(l => /^\s*INSERT/.test(l.sql))); }
check('no ARCHIVE_DB: nothing is written and nothing throws', (await rf.writeLiveCheckRecord({}, { ...base, liveCheck: lcRef })) === null);
check('the record file is insert-only: no UPDATE, DELETE, REPLACE, ON CONFLICT or DROP', !/\b(UPDATE|DELETE|REPLACE|DROP|ON CONFLICT)\b/i.test(refusalSrc.replace(/\/\/[^\n]*/g, '')));
check('the table has the columns the outcome needs', ['outcome', 'first_verdict', 'first_hits', 'final_hits', 'banned', 'draft_text', 'candidate_text', 'brief_id', 'cycle_id', 'game_hash'].every(c => rf.LIVE_CHECK_DDL[0].includes(c)));

// ── 4. the shipped consumer block, executed ─────────────────────────────────────────────────────────────
console.log('\n[4] the consumer (src/index.js): the A1 block executed, the rest asserted from the source');
const B0 = indexSrc.indexOf('const _a1 = qResult.live_check || null;');
const B1 = indexSrc.indexOf('const finalText = stripMarkdown(qResult.text);', B0);
const callAt = indexSrc.lastIndexOf('const qResult = await runQualityChain(jobPrompt, initial, callProxy, {', B0);
check('the A1 block is found in the game-brief consumer, after its runQualityChain call', B0 > 0 && B1 > B0 && callAt > 0 && callAt < B0, show({ B0, B1, callAt }));
const callText = indexSrc.slice(callAt, B0);
check('the consumer passes refuseLive: true and liveClean: stripMarkdown', /\brefuseLive:\s*true,/.test(callText) && /\bliveClean:\s*stripMarkdown,/.test(callText));
check('the consumer still builds game with gameFromBriefJob(job) (the live fact comes from the job)', /game:\s*gameFromBriefJob\(job\),/.test(callText));
check('the module is imported', /import \{[^}]*\bwriteLiveCheckRecord\b[^}]*\} from '\.\/live-refusal\.js';/.test(indexSrc));
const firstKvPut = indexSrc.indexOf('`brief:game:${stripKVIdPrefix(job.eventId)}`', B1);
const firstUpsert = indexSrc.indexOf('INSERT INTO briefs', B1);
check('the block sits BEFORE the KV put and the briefs upsert of the same consumer (a refusal never reaches either)', B0 < B1 && B1 < firstKvPut && firstKvPut < firstUpsert && B1 - B0 < 4000);
const block = indexSrc.slice(B0, B1);
const exec = async (ctx) => {
  const logs = []; const acks = [];
  const f = new Function('ctx', `return (async () => {
    const { env, job, msg, qResult, writeLiveCheckRecord, canonicalizeBriefSport, console } = ctx;
    let reached = false;
    for (const _once of [1]) {
      ${block}
      reached = true;
    }
    return reached;
  })()`);
  const kv = []; const records = [];
  const env = { FIELD_JOURNALISM: { put: async (k, v, o) => { kv.push({ k, v, o }); } } };
  const out = await f({
    env, job: { eventId: 'e1', sport: 'nhl', enqueuedAt: Date.parse('2026-12-19T03:00:00Z'), jobId: 'j1', cycleId: 'c1', gameHash: 'h1' },
    msg: { ack: () => acks.push(1) },
    qResult: ctx.qResult,
    writeLiveCheckRecord: async (e, rec) => { if (ctx.recordThrows) throw new Error('d1 down'); records.push(rec); return 'x'; },
    canonicalizeBriefSport: (s) => String(s).toUpperCase(),
    console: { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(a.join(' ')) },
  });
  return { reached: out, acks: acks.length, records, kv, logs };
};
{ const r = await exec({ qResult: { text: 'x', live_check: lcRef } });
  check('a refusal acks the message once and does NOT reach the code below the block', r.reached === false && r.acks === 1, show(r));
  check('a refusal is recorded first, with the brief id, game, sport, cycle, job and hash', r.records.length === 1 && r.records[0].briefId === 'game_live_nhl_e1' && r.records[0].gameId === 'e1' && r.records[0].sport === 'NHL' && r.records[0].cycleId === 'c1' && r.records[0].jobId === 'j1' && r.records[0].gameHash === 'h1' && r.records[0].date === '2026-12-19' && r.records[0].liveCheck === lcRef, show(r.records)); }
{ const r = await exec({ qResult: { text: 'x', live_check: lcAcc } });
  check('an accepted retry is recorded and the consumer goes on to store it (no ack, reaches the code below)', r.reached === true && r.acks === 0 && r.records.length === 1, show(r)); }
{ const r = await exec({ qResult: { text: 'x', live_check: lcClean } });
  check('a clean check is recorded (the denominator) and goes on', r.reached === true && r.acks === 0 && r.records.length === 1); }
{ const r = await exec({ qResult: { text: 'x' } });
  check('no live_check (finished game, unknown finality): nothing recorded, goes on exactly as before', r.reached === true && r.acks === 0 && r.records.length === 0); }
{ const r = await exec({ qResult: { text: 'x', live_check: lcRef }, recordThrows: true });
  check('a failing record write does not change the decision: still refused, acked, not stored', r.reached === false && r.acks === 1, show(r));
  check('a failing record write leaves a diagnostic key with a TTL', r.kv.length === 1 && r.kv[0].k === 'journalism:last-live-check-error' && r.kv[0].o && r.kv[0].o.expirationTtl > 0, show(r.kv)); }
{ const r = await exec({ qResult: { text: 'x', live_check: lcAcc }, recordThrows: true });
  check('a failing record write on an accepted retry still stores the brief', r.reached === true && r.acks === 0, show(r)); }

// ── 5. the served-brief read (done condition iii) ───────────────────────────────────────────────────────
console.log('\n[5] scripts/live-brief-served-read.mjs: the judge, on stub boards and stored rows');
{
  const G = (eventId, state = 'live') => ({ eventId, sport: 'nhl', home: 'Pittsburgh', away: 'Seattle', homeScore: 4, awayScore: 3, clock: '12:00', state });
  const served = (text) => ({ brief: text, generatedAt: 1_000_000 });
  const now = 1_000_000 + 90_000;
  const ok = judgeServed([G('1'), G('2')], { 1: served(ROW.agrees.text), 2: served(ROW.neither.text) }, now);
  check('two live games with briefs that read live: PASS, both served, none call the game final', ok.result === 'PASS' && ok.counts.live === 2 && ok.counts.served === 2 && ok.counts.calls_final === 0, show(ok.counts));
  check('the brief age is the read time minus generatedAt', ok.rows[0].brief_age_s === 90, show(ok.rows[0]));
  const bad = judgeServed([G('1'), G('2')], { 1: served(ROW.final.text), 2: served(ROW.agrees.text) }, now);
  check(`a served brief that calls its game final: FAIL, listed by id (${ROW.final.id})`, bad.result === 'FAIL' && bad.counts.calls_final === 1 && bad.rows.find(r => r.verdict === 'calls-a-live-game-final').id === '1', show(bad.counts));
  const none = judgeServed([G('1'), G('2')], { 1: served(ROW.agrees.text), 2: null }, now);
  check('a live game with no served brief: FAIL (the condition asks for a served brief on every live game)', none.result === 'FAIL' && none.counts.no_brief === 1 && none.rows[1].served === false && none.rows[1].verdict === null, show(none.counts));
  const empty = judgeServed([], {}, now);
  check('no live game at all: NOT JUDGED, never PASS', empty.result === 'NOT JUDGED' && empty.counts.live === 0, show(empty.counts));
  const notLive = judgeServed([G('1', 'pre'), G('2', 'final')], { 1: served(ROW.final.text), 2: served(ROW.final.text) }, now);
  check('a game that is not live is not judged, whatever its brief says', notLive.result === 'NOT JUDGED' && notLive.rows.length === 0, show(notLive.counts));
  const mixed = judgeServed([G('1'), G('2'), G('3')], { 1: served(ROW.contra.text), 2: served(ROW.banned.text), 3: served(ROW.agrees.text) }, now);
  check('a self-contradiction and a banned phrase are counted and listed and do not fail this condition (it names calls-a-live-game-final)', mixed.result === 'PASS' && mixed.counts.contradicts === 1 && mixed.counts.banned === 1, show(mixed.counts));
  const judgedAsLive = judgeServed([G('1')], { 1: served(ROW.final.text) }, now);
  check('the verdict is finalityAgreement(text, false), the live reading', judgedAsLive.rows[0].verdict === finalityAgreement(ROW.final.text, false).verdict);
  check('a brief object with no text is a game with no served brief', judgeServed([G('1')], { 1: { brief: null } }, now).counts.no_brief === 1);
  // An NHL slate game is `nhl:<NHL game id>` with no ESPN event id (read live 2026-12-19: 9 of 9 NHL games, 0 with one): its brief
  // key is unknown, so it is not mappable, which is neither "has a brief" nor "has none".
  const NHLG = { eventId: null, boardId: 'nhl:2026020567', sport: 'nhl', home: 'New Jersey Devils', away: 'Boston Bruins', homeScore: 0, awayScore: 1, clock: '13:29', state: 'live' };
  const unm = judgeServed([G('1'), NHLG], { 1: served(ROW.agrees.text) }, now);
  check('a live game with no ESPN event id is not mappable: NOT JUDGED beside a clean game, listed by its board id, not counted as without a brief',
    unm.result === 'NOT JUDGED' && unm.counts.unmapped === 1 && unm.counts.no_brief === 0 && unm.rows[1].id === 'nhl:2026020567' && unm.rows[1].unmapped === true, show(unm.counts));
  const unmBad = judgeServed([G('1'), NHLG], { 1: served(ROW.final.text) }, now);
  check('a brief that calls its game final is still a FAIL beside an unmappable game', unmBad.result === 'FAIL' && unmBad.counts.calls_final === 1 && unmBad.counts.unmapped === 1, show(unmBad.counts));
  const unmAll = judgeServed([NHLG], {}, now);
  check('only unmappable live games: NOT JUDGED, never PASS and never FAIL', unmAll.result === 'NOT JUDGED' && unmAll.counts.live === 1 && unmAll.counts.unmapped === 1, show(unmAll.counts));
  check('the brief key is the entry\'s espnEventId, else the digits of an espn:<digits> id',
    eventIdOf({ id: 'nhl:2026020567', espnEventId: '401892957' }) === '401892957' && eventIdOf({ id: 'espn:401874296' }) === '401874296' && eventIdOf({ id: 'espn:401874296', espnEventId: 401874296 }) === '401874296');
  check('an NHL slate id, a non-numeric espn id and an entry with neither have no brief key (null, not a guess)',
    eventIdOf({ id: 'nhl:2026020567', nhleGameId: 2026020567 }) === null && eventIdOf({ id: 'espn:abc' }) === null && eventIdOf({}) === null);
}

console.log(`\ncoverage: ${fx.rows.length} verbatim stored rows (${DOUBTFUL.length} of them read-not-asserted) of ${fx._sizing.rows} game_live rows; ` +
  `11 chain scenarios with a scripted proxy; recorder against a recording D1 mock; the consumer's A1 block executed with stubs; the served-brief read's judge on 11 stub boards and its brief-key mapping on 6 board entries.`);
if (fail) { console.log(`\n${fail} failed, ${passed} passed`); process.exit(1); }
console.log(`ok ${passed} assertions`);
