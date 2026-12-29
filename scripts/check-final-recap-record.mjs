#!/usr/bin/env node
// Ask A9, option 1 (CC-CMD-2026-08-23-finality-dimension; owner 2026-12-21: "A9#1 no. A9#2 new table", then "Option 1"):
// a FINAL recap whose "improved/fell to W-L" claim names a record its prompt's game data does not hold takes ONE retry
// that names it; a retry that clears the claim replaces the draft, a retry that does not leaves the first draft served
// exactly as before. Nothing is ever refused (A9#1: a refused final recap may not leave the live brief served), and the
// decision is recorded in its OWN table, final_recap_check_records (A9#2), not in live_check_records.
//
// WHAT THIS RUNS, and how each part is run:
//   1. recordClaimHits and recordRetryPrompt over 20 VERBATIM stored final cron-game recaps
//      (scripts/fixtures/final-recap-record-rows.json: ids, read date and method inside): which recaps are hits, with
//      the per-recap counts of claims, claims that match the context and claims that do not.
//   2. The REAL runQualityChain with a scripted proxy that records every call: a clean recap, a hit one retry fixes, a
//      hit the retry repeats, a retry that returns nothing or too little, a retry that clears the claim and adds a
//      banned phrase, and the controls that must NOT change (opt-out, a live game, a game with no finality fact, no
//      game, a prompt with no game data, a soccer prompt with and without its sport).
//   3. The recorder (src/final-recap-check.js) against a recording D1 mock: the three outcomes, the impossible shapes,
//      texts kept only on a hit, the judged count, and no UPDATE / DELETE / REPLACE / upsert anywhere in the file.
//   4. The shipped consumer block in src/index.js, EXECUTED: the text between `const _fc = ...` and the prompt record
//      is cut out of the source and run with stubs, so a failing record write is seen not to touch the delivery. The
//      call to the chain, the import and the order of the block against the briefs write are asserted from the source
//      text, which proves the call is there and not that it runs.
//
// WHAT THIS DOES NOT SHOW (printed as the coverage line, Rule 91): 20 stored recaps over three days and three sports,
// not a rate; how the model answers the retry prompt (the proxy is scripted: that is read from the new table after
// the deploy); any recap whose prompt carries no `Game data:` line (nhl-final and game-complete read as no-context,
// which the table records as judged 0 so the denominator prints); the claims the rule's verb list does not read ("entered
// with a 2-1-0 record").
//
// Flags (used by scripts/mutate-final-recap-record.mjs, which runs this against broken copies):
//   --quality <journalism-quality.js>  --index <index.js>  --record <final-recap-check.js>  --fail-fast
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const FAIL_FAST = argv.includes('--fail-fast');
const RECORD_PATH = path.resolve(flag('--record') || 'src/final-recap-check.js');
const q = await import(pathToFileURL(path.resolve(flag('--quality') || 'src/journalism-quality.js')).href);
const rf = fs.existsSync(RECORD_PATH) ? await import(pathToFileURL(RECORD_PATH).href) : null;
const recordSrc = rf ? fs.readFileSync(RECORD_PATH, 'utf8') : '';
const indexSrc = fs.readFileSync(path.resolve(flag('--index') || 'src/index.js'), 'utf8');
const fx = JSON.parse(fs.readFileSync(path.resolve('scripts/fixtures/final-recap-record-rows.json'), 'utf8'));
const { parsePromptContext, proseStyleFor, recordClaimHits, runQualityChain, hasCliche } = q;
const retryPromptOf = (...a) => (typeof q.recordRetryPrompt === 'function' ? q.recordRetryPrompt(...a) : '');

let passed = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok   ${name}`); return; }
  fail++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  if (FAIL_FAST) { console.log(`\n${fail} failed`); process.exit(1); }
};
const show = (x) => JSON.stringify(x);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const throws = (f) => { try { f(); return false; } catch { return true; } };

const ROW = (id) => fx.rows.find(r => r.id === id);
const promptOf = (row, status = 'Final') =>
  `Write a FIELD Game Brief for this ${row.sport} game.\nHome @ Away.\nStatus: ${status}. Broadcast: Fox.\nGame data: ${row.line} · Fox\nWrite only from data above. No invented stats.`;

console.log('final recap record (ask A9, option 1): stored recaps and controls through the real functions');

// ── 1. the pure functions ────────────────────────────────────────────────────
console.log('\n[1] recordClaimHits on 20 verbatim stored final recaps (counts: claims / match the context / do not)');
const WANT = {
  '401910146': [2, 0, 2], '401910149': [2, 0, 1], '401910150': [2, 2, 0], '401910145': [0, 0, 0], '401910151': [0, 0, 0],
  '401892962': [2, 2, 0], '401892961': [2, 2, 0], '401892970': [1, 1, 0],
  '401873125': [1, 0, 1], '401873133': [1, 1, 0], '401873131': [2, 2, 0], '401873130': [1, 1, 0], '401873127': [1, 1, 0],
  '401873129': [2, 0, 2], '401873134': [2, 2, 0], '401873132': [1, 0, 1], '401873135': [1, 1, 0], '401873128': [1, 1, 0],
  '401873137': [0, 0, 0], '401873136': [1, 1, 0],
};
const readOf = (row) => recordClaimHits(row.text, parsePromptContext(promptOf(row)));
check('the fixture holds 20 distinct recaps: NBA 5, NHL 3, NFL 12', fx.rows.length === 20 && fx.rows.filter(r => r.sport === 'NBA').length === 5 && fx.rows.filter(r => r.sport === 'NHL').length === 3 && fx.rows.filter(r => r.sport === 'NFL').length === 12);
for (const r of fx.rows) {
  const c = readOf(r).counts;
  check(`${r.sport} ${r.id}: ${WANT[r.id].join('/')} claims / match / not in context`, eq([c.claims, c.ok, c['not-in-context']], WANT[r.id]), show(c));
}
const hitRows = fx.rows.filter(r => readOf(r).hits.length);
check('five recaps are hits: 146, 149, 125, 129 and 132', eq(hitRows.map(r => r.id).sort(), ['401873125', '401873129', '401873132', '401910146', '401910149']), show(hitRows.map(r => r.id)));
check('the hit set is exactly the rows the fixture marks `hit` or `hit-unchecked`', eq(hitRows.map(r => r.id).sort(), fx.rows.filter(r => r.role.startsWith('hit')).map(r => r.id).sort()));
check('17 of the 20 carry a record claim and 5 of those 17 are hits', fx.rows.filter(r => readOf(r).counts.claims > 0).length === 17 && hitRows.length === 5);
check('a hit names RECORD_HIT and a clean reading names nothing', hitRows.every(r => eq(readOf(r).hits, [q.RECORD_HIT])) && fx.rows.filter(r => !hitRows.includes(r)).every(r => eq(readOf(r).hits, [])));

console.log('\n[1c] the plain verbs: "to move to N-N" is the same claim as "moved to N-N"');
{
  const nfl = parsePromptContext('Status: Final. Broadcast: Fox.\nGame data: Chargers (3-12 season, 3-5 road) 22 @ Dolphins (1-14 season, 0-7 home) 20 · Final');
  const read = (t) => recordClaimHits(t, nfl).claims.map((c) => `${c.record} ${c.status}`);
  const stored = 'Los Angeles defeated Miami 22-20 at Hard Rock Stadium to move to 4-12 this season.';   // game_recap_nfl_401873150, served 2026-12-27
  check('move: the stored recap that counted the win twice', eq(read(stored), ['4-12 not-in-context']), show(read(stored)));
  check('improve', eq(read('A late stop let the Chargers improve to 4-12.'), ['4-12 not-in-context']), show(read('A late stop let the Chargers improve to 4-12.')));
  check('fall', eq(read('Miami will fall to 2-13.'), ['2-13 not-in-context']), show(read('Miami will fall to 2-13.')));
  check('drop', eq(read('The loss saw Miami drop to 2-13.'), ['2-13 not-in-context']), show(read('The loss saw Miami drop to 2-13.')));
  check('slip', eq(read('The Dolphins slip to 2-13.'), ['2-13 not-in-context']), show(read('The Dolphins slip to 2-13.')));
  check('the right record in the plain form is ok', eq(read('A win that let Los Angeles move to 3-12.'), ['3-12 ok']), show(read('A win that let Los Angeles move to 3-12.')));
  check('a series record is still another window', eq(read('A chance to move to 2-0 in the series.'), ['2-0 other-window']), show(read('A chance to move to 2-0 in the series.')));
  check('a plain verb with no record is not a claim', eq(read('The Chargers move to Los Angeles on Sunday.'), []));
}

console.log('\n[1d] soccer: the "v" line, the finished words by sport, and "a/an/the" before a record (2026-12-28)');
// VERBATIM: the Game data lines of two cron-game prompts (prompt records of 2026-12-27, /quality/prompt-records) and the recaps
// stored for them (D1 briefs). In a "v" line the HOME team comes first (src/game-line.js). Owner, 2026-12-28: "Full time/final
// score acceptable for soccer. Final score/game over for other sports"; plain "Final" is what the other sports' prompts say.
const MIL = { sport: 'EFL Championship', line: "Cardiff (7-7-9 season) 0 v Millwall (7-6-10 season) 1 · Full Time · Goals: M. Servais (Millwall) 18' · Cardiff City Stadium · EFL CHAMPIONSHIP · Table (Championship): Cardiff 16th, 28 pts from 23 games, GD -2 | Millwall 18th, 27 pts from 23 games, GD -5",
  text: "M. Servais scored the lone goal in the 18th minute to secure Millwall’s 1-0 win at Cardiff City Stadium. Millwall moves to an 8-6-10 record this season, while Cardiff falls to 7-7-10 this season. Millwall now holds 27 points through 23 games, trailing Cardiff’s 28 points through 23 games." };
const BOL = { sport: 'EFL Championship', line: "Bolton (10-3-10 season) 2 v Burnley (2-11-10 season) 1 · Full Time · Goals: S. Iling-Junior (Bolton) 47', J. Banel (Burnley) 67', R. Hardie (Bolton) 79' · Toughsheet Community Stadium · Paramount+",
  text: "Bolton defeated Burnley 2-1 at Toughsheet Community Stadium, moving to a 11-3-10 record this season. Samuel Iling-Junior scored in the 47th minute and Ryan Hardie netted the 79th-minute winner. Burnley, now 2-11-10 this season, managed only a 67th-minute goal from Jayden Banel as they remain 23rd in the Championship." };
const milCtx = parsePromptContext(promptOf(MIL, 'Full Time'), MIL.sport);
const claimsOf = (t, ctx) => recordClaimHits(t, ctx).claims.map((c) => `${c.record} ${c.status}`);
check('a real soccer line is read: final, home first', milCtx?.state === 'final' && eq(milCtx?.teams, { away: { name: 'Millwall', records: ['7-6-10'] }, home: { name: 'Cardiff', records: ['7-7-9'] } }), show(milCtx));
check('the stored Millwall recap that counted the match twice is a hit on both records', eq(claimsOf(MIL.text, milCtx), ['8-6-10 not-in-context', '7-7-10 not-in-context']), show(claimsOf(MIL.text, milCtx)));
const MIL_FIXED = MIL.text.replace('an 8-6-10', 'a 7-6-10').replace('7-7-10', '7-7-9');
check('the same recap with the records the line holds is clean', eq(claimsOf(MIL_FIXED, milCtx), ['7-6-10 ok', '7-7-9 ok']), show(claimsOf(MIL_FIXED, milCtx)));
check('the stored Bolton recap that added the win to the record again is a hit', eq(claimsOf(BOL.text, parsePromptContext(promptOf(BOL, 'Full Time'), BOL.sport)), ['11-3-10 not-in-context']), show(claimsOf(BOL.text, parsePromptContext(promptOf(BOL, 'Full Time'), BOL.sport))));
{
  const stateOf = (sport, status) => parsePromptContext(`Status: ${status}. Broadcast: x.\nGame data: A (1-0 season) 1 @ B (0-1 season) 0 · x`, sport)?.state;
  const bad = [];
  const want = (sport, status, state) => { const got = stateOf(sport, status); if (got !== state) bad.push(`${sport}: "${status}" read as ${got}, want ${state}`); };
  for (const sport of ['EPL', 'La Liga', 'MLS', 'UEFA Champions League']) {
    want(sport, 'Full Time', 'final'); want(sport, 'Final Score - After Penalties', 'final'); want(sport, 'Final Score - After Extra Time', 'final');
    want(sport, 'Final', 'live'); want(sport, 'Game Over', 'live'); want(sport, 'Halftime', 'halftime'); want(sport, 'Scheduled', 'pre');
  }
  for (const sport of ['NBA', 'NFL', 'NHL', 'MLB', 'CFB', null, undefined]) {
    want(sport, 'Final', 'final'); want(sport, 'Final/OT', 'final'); want(sport, 'Final Score', 'final'); want(sport, 'Game Over', 'final');
    want(sport, 'Full Time', 'live'); want(sport, 'Halftime', 'halftime');
  }
  check('finished words by sport: soccer counts Full Time and Final Score; every other sport Final, Final Score and Game Over', bad.length === 0, bad.join(' | '));
  const vLine = promptOf(MIL, 'Final');
  check('a "v" line is read for soccer only', ['NBA', 'NHL', null, undefined].every((sport) => parsePromptContext(vLine, sport)?.teams === null) && !!parsePromptContext(vLine, 'MLS')?.teams);
  const at = parsePromptContext('Status: Full Time. Broadcast: x.\nGame data: A (1-0-0 season) 1 @ B (0-0-1 season) 0 · x', 'EPL');
  check('an "@" line for soccer keeps the away team first', at?.teams?.away.name === 'A' && at?.teams?.home.name === 'B', show(at));
}
{
  const read = (t) => recordClaimHits(t, milCtx).claims.map((c) => c.record);
  const rows = [
    ['three-part after "a"', 'Benfica improved to a 6-0-1 record this season by routing OFI Crete 6-1 tonight at Estádio da Luz.', ['6-0-1']],
    ['three-part with no "record"', 'Paramount+ broadcast the contest as Celje improved their standing while Sturm Graz dropped to a 1-1-3 mark through five matches this season.', ['1-1-3']],
    ['"an"', 'Millwall moves to an 8-6-10 record this season.', ['8-6-10']],
    ['"the"', 'Benfica moved to the 6-0-1 mark.', ['6-0-1']],
    ['two-part followed by "record"', 'The Pistons dropped to an 8-2 record.', ['8-2']],
    ['two-part followed by "home record"', 'Boston improved to a 13-1 home record.', ['13-1']],
    ['two-part followed by "league record"', 'Lyon moved to a 5-1 league record.', ['5-1']],
    ['a score after "a" is not a record (stored recap)', 'Ipswich fell to a 2-0 defeat at Tottenham Hotspur Stadium, marking their sixth loss through 11 matches this season.', []],
    ['a lead after "a" is not a record', 'Arsenal moved to a 2-1 lead before the break.', []],
  ];
  for (const [name, t, want] of rows) check(`after an article: ${name}`, eq(read(t), want), show(read(t)));
}

console.log('\n[1c] a record a soccer side is said to hold');
{
  const read = (t, ctx = milCtx) => claimsOf(t, ctx);
  const rows = [
    ['a three-part record the line does not hold', 'Millwall holds a 8-6-10 record this season.', ['8-6-10 not-in-context']],
    ['one the line holds', 'Cardiff, who carry a 7-7-9 record, are at home.', ['7-7-9 ok']],
    ['"a ... mark"', 'Millwall now owns an 8-6-10 mark.', ['8-6-10 not-in-context']],
    ['two parts are not read', 'Millwall holds a 2-1 record in cup ties.', []],
    ['how a side came in is the earlier record', 'Millwall, who entered holding a 6-6-10 record, won late.', []],
    ['a score is not a record', 'Millwall holds a 1-0-0 advantage.', []],
  ];
  for (const [name, t, want] of rows) check(`held record: ${name}`, eq(read(t), want), show(read(t)));
  const goalie = 'Status: Final. Broadcast: x.\nGame data: A (20-10-3 season) 1 @ B (9-20-4 season) 2 · Final';
  check('held record: not read outside soccer (a goalie holds one too)', recordClaimHits('Shesterkin holds a 12-5-2 record.', parsePromptContext(goalie, 'NHL')).claims.length === 0);
  const soccerRule = (sport) => proseStyleFor(sport).includes('- SOCCER RECORDS:');
  check('the writer is told the order, for soccer only', soccerRule('MLS') && soccerRule('EPL') && !soccerRule('NHL') && !soccerRule('NBA') && !soccerRule('MLB'));
}

console.log('\n[1b] the retry prompt (recordRetryPrompt)');
const SEA = ROW('401873125');
const seaCtx = parsePromptContext(promptOf(SEA));
const seaHit = recordClaimHits(SEA.text, seaCtx);
const BASE = 'PROMPT-BODY';
const rp = retryPromptOf(BASE, SEA.text, seaHit, seaCtx);
check('it starts with the original prompt, unchanged', rp.startsWith(BASE + '\n\n'));
check('it names the claimed phrase and the claimed record', rp.includes('improved to 10-5') && rp.includes('10-5'), rp.slice(BASE.length));
check('it names each team and the records the game data holds', rp.includes('Seahawks') && rp.includes('9-5') && rp.includes('3-3') && rp.includes('Eagles') && rp.includes('4-10') && rp.includes('2-6'), rp.slice(BASE.length));
check('it says the game data records already count this game', /AFTER this game/.test(rp) && /already counted/.test(rp), rp.slice(BASE.length));
check('it asks for the whole brief again', rp.endsWith('Rewrite the whole brief with the record corrected.'));
check('a claim that matches the context is not named', rp !== '' && !retryPromptOf(BASE, ROW('401873131').text, recordClaimHits(ROW('401873131').text, parsePromptContext(promptOf(ROW('401873131')))), parsePromptContext(promptOf(ROW('401873131')))).includes('RECORD — CRITICAL'));
const two = ROW('401873129');
const twoCtx = parsePromptContext(promptOf(two));
const rp2 = retryPromptOf(BASE, two.text, recordClaimHits(two.text, twoCtx), twoCtx);
const dup = SEA.text + ' Seattle improved to 10-5 again.';
const rp3 = retryPromptOf(BASE, dup, recordClaimHits(dup, seaCtx), seaCtx);
check('the same claim written twice is named once', (rp3.match(/"improved to 10-5"/g) || []).length === 1, rp3.slice(BASE.length));
check('two wrong claims are named in ONE prompt', (rp2.match(/RECORD — CRITICAL/g) || []).length === 1 && (rp2.match(/improved to 9-6/g) || []).length === 1 && (rp2.match(/fell to 9-6/g) || []).length === 1, rp2.slice(BASE.length));

// ── 2. the real chain with a scripted proxy ──────────────────────────────────────────────────────────────
console.log('\n[2] runQualityChain, scripted proxy (one entry per call, in order)');
const SEA_PROMPT = promptOf(SEA);
const GAME = { home: 'Philadelphia', away: 'Seattle', finalizedAt: true };
const FIXED = 'Seattle improved to 9-5 this season after defeating Philadelphia 25-17 at Lincoln Financial Field. The Seahawks outscored the Eagles 10-0 in the fourth quarter this game to overcome a halftime deficit. Jaxon Smith-Njigba entered this game with 1,548 yards this season, while DeVonta Smith held 611 yards this season.';
const FIXED_BANNED = FIXED + ' It was a stunned crowd in the end.';
check('control: the scripted fixed text has no record hit and holds the SAME banned phrase as the stored draft ("to overcome"); the second scripted text adds a new one ("stunned")',
  recordClaimHits(FIXED, seaCtx).hits.length === 0 && recordClaimHits(FIXED_BANNED, seaCtx).hits.length === 0 && eq(hasCliche(FIXED), hasCliche(SEA.text)) && hasCliche(FIXED).includes('to overcome') && eq(hasCliche(FIXED_BANNED), ['to overcome', 'stunned']), show([hasCliche(SEA.text), hasCliche(FIXED), hasCliche(FIXED_BANNED)]));
check('control: the stored Seattle draft is a hit', recordClaimHits(SEA.text, seaCtx).hits.length === 1);

// An unscripted reply to the chain's EARLIER layers (a stored recap is itself the output of those layers, and a banned phrase
// such as "to overcome" can survive them) is the draft itself: the layers retry, accept it unchanged, and the text that reaches
// the record check is what the chain returns without the check (PLAIN below), never an error string.
function scripted({ rec = [], echo = SEA.text } = {}) {
  const calls = []; const queue = [...rec];
  const fn = async (p) => {
    const kind = /RECORD — CRITICAL/.test(p) ? 'rec' : p.startsWith('Write a FIELD') ? 'other' : 'judge';
    calls.push({ kind, p });
    if (kind === 'judge') return 'PASS';
    if (kind === 'rec') { const r = queue.shift(); return r === undefined ? 'UNSCRIPTED CALL — the script had no reply for this' : r; }
    return echo;
  };
  fn.calls = calls; fn.of = (k) => calls.filter(c => c.kind === k);
  return fn;
}
const plainRes = (draft, prompt = SEA_PROMPT) => runQualityChain(prompt, draft, scripted({ echo: draft }), { sport: null, game: GAME });
const plainOf = (draft, prompt = SEA_PROMPT) => plainRes(draft, prompt).then(r => r.text);
const PLAIN_RES = await plainRes(SEA.text);
const PLAIN = PLAIN_RES.text;
check('control: the chain WITHOUT the record check returns the draft (the text a kept-draft case must serve)', typeof PLAIN === 'string' && PLAIN.startsWith('Seattle improved to 10-5'), PLAIN.slice(0, 80));
const run = (draft, proxy, opts = {}, prompt = SEA_PROMPT) => runQualityChain(prompt, draft, proxy, { sport: null, game: GAME, checkFinalRecord: true, ...opts });
const outcome = (fc) => rf ? rf.finalRecapOutcome(fc) : null;

{ // R1 clean
  const t = ROW('401910150'); const px = scripted({ echo: t.text });
  const r = await run(t.text, px, {}, promptOf(t));
  check('R1 a final recap with no hit: no retry, text as the chain returns it, outcome clean, 2 claims judged', px.of('rec').length === 0 && r.text === await plainOf(t.text, promptOf(t)) && eq(r.final_check?.first, []) && r.final_check?.retried === false && outcome(r.final_check) === 'clean' && r.final_check?.counts.ok === 2, show(r.final_check));
  check('R1 it did not add A9r to layers_fired and made no live_check', !r.layers_fired.includes('A9r') && !('live_check' in r));
}
{ // R2 retry fixes
  const px = scripted({ rec: [FIXED] }); const r = await run(SEA.text, px);
  check('R2 a hit one retry fixes: the retry text is returned, A9r is in layers_fired, one retry call', px.of('rec').length === 1 && r.text === FIXED && r.layers_fired.includes('A9r'), show({ calls: px.calls.map(c => c.kind), lf: r.layers_fired }));
  check('R2 an accepted retry is counted in retries (one more than the chain without the check)', r.retries === PLAIN_RES.retries + 1, `${r.retries} vs ${PLAIN_RES.retries}`);
  check('R2 the first reading keeps each claim with its phrase, record and status', eq(r.final_check?.claims, [{ phrase: 'improved to 10-5', record: '10-5', status: 'not-in-context' }]), show(r.final_check?.claims));
  check('R2 the record says retried-accepted, keeps the draft it replaced and the retry', outcome(r.final_check) === 'retried-accepted' && r.final_check?.draft === PLAIN && r.final_check?.candidate === FIXED && eq(r.final_check?.first, [q.RECORD_HIT]) && eq(r.final_check?.final, []), show(r.final_check));
  const want = await q.scoreProse(FIXED, { sport: null, game: GAME, matchupNote: null });
  check('R2 the returned score is the score of the returned text', r.score === want, `${r.score} vs ${want}`);
  const pxT = scripted({ rec: [`  ${FIXED}\n  `] }); const rT = await run(SEA.text, pxT);
  check('R2 the retry text is trimmed before it is judged and returned', rT.text === FIXED && rT.final_check?.candidate === FIXED, show(rT.final_check?.candidate));
  check('R2 the retry prompt that was sent names the claim and the held records', !!px.of('rec')[0] && px.of('rec')[0].p.includes('improved to 10-5') && px.of('rec')[0].p.includes('9-5') && px.of('rec')[0].p.startsWith(SEA_PROMPT));
}
{ // R3 retry repeats
  const px = scripted({ rec: [SEA.text, SEA.text] }); const r = await run(SEA.text, px);
  check('R3 a retry that repeats the hit: the FIRST DRAFT is returned, exactly as the chain returns it without the check', r.text === PLAIN, show({ text: r.text }));
  check('R3 only ONE retry is made, however many replies the script holds', px.of('rec').length === 1, show(px.calls.map(c => c.kind)));
  check('R3 nothing is refused: no live_check, no refused flag, A9r not in layers_fired', !('live_check' in r) && !('refused' in (r.final_check || {})) && !r.layers_fired.includes('A9r'), show(r.final_check));
  check('R3 outcome kept-draft, with the draft, the failed candidate and the hit that remained', outcome(r.final_check) === 'kept-draft' && r.final_check?.draft === PLAIN && r.final_check?.candidate === SEA.text.trim() && eq(r.final_check?.final, [q.RECORD_HIT]) && r.final_check?.retried === true, show(r.final_check));
}
{ // R4/R5 unusable retry
  const px = scripted({ rec: [null] }); const r = await run(SEA.text, px);
  check('R4 a retry that returns nothing: the draft is returned, outcome kept-draft, no candidate', r.text === PLAIN && outcome(r.final_check) === 'kept-draft' && r.final_check?.candidate === null && r.final_check?.retried === false, show(r.final_check));
  const px2 = scripted({ rec: ['too short'] }); const r2 = await run(SEA.text, px2);
  check('R5 a retry shorter than 30 characters is not accepted: the draft is returned', r2.text === PLAIN && outcome(r2.final_check) === 'kept-draft', show(r2.final_check));
}
{ // R6 the retry clears the claim and brings a banned phrase
  const px = scripted({ rec: [FIXED_BANNED] }); const r = await run(SEA.text, px);
  check('R6 a retry that clears the record claim and holds a banned phrase is not accepted: the draft is returned', r.text === PLAIN && outcome(r.final_check) === 'kept-draft', show(r.final_check));
  check('R6 the phrase the retry introduced is in the record, so the reason can be read (the one the draft already held is not)', r.final_check?.final.includes('banned-phrase') && eq(r.final_check?.banned, ['stunned']), show(r.final_check));
  const px6b = scripted({ rec: [FIXED] }); const r6b = await run(SEA.text, px6b);
  check('R6b a retry that clears the claim and keeps a banned phrase the DRAFT already held is accepted (it is no worse)', r6b.text === FIXED && eq(r6b.final_check?.banned, []) && outcome(r6b.final_check) === 'retried-accepted', show(r6b.final_check));
}
{ // R7 the budget
  const px = scripted({ rec: [FIXED] }); const r = await run(SEA.text, px, { maxRetries: 1 });
  const spent = (await runQualityChain(SEA_PROMPT, SEA.text, scripted(), { sport: null, game: GAME, maxRetries: 1 })).retries;
  check('R7 the earlier layers have spent the whole budget (maxRetries 1) and the retry is still made: it does not draw on maxRetries', spent >= 1 && px.of('rec').length === 1 && r.text === FIXED, show({ spent, calls: px.calls.map(c => c.kind) }));
}
{ // R8 controls
  const calls = (opts, game, prompt = SEA_PROMPT) => { const px = scripted({ rec: [FIXED] }); return runQualityChain(prompt, SEA.text, px, { sport: null, game, ...opts }).then(r => ({ r, px })); };
  const a = await calls({}, GAME);
  check('R8a a final game without opts.checkFinalRecord: no final_check, no retry, the draft is returned as before', !('final_check' in a.r) && a.px.of('rec').length === 0 && a.r.text === PLAIN, show(Object.keys(a.r)));
  const b = await calls({ checkFinalRecord: true }, { ...GAME, finalizedAt: null });
  check('R8b a LIVE game (finalizedAt null): no final_check, no retry (the live gate is A1\'s)', !('final_check' in b.r) && b.px.of('rec').length === 0);
  const c = await calls({ checkFinalRecord: true }, { home: 'Philadelphia', away: 'Seattle' });
  check('R8c a game with no finality fact (key absent): no final_check, no retry', !('final_check' in c.r) && c.px.of('rec').length === 0);
  const d = await calls({ checkFinalRecord: true }, null);
  check('R8d no game at all: no final_check, no retry', !('final_check' in d.r) && d.px.of('rec').length === 0);
  const e = await calls({ checkFinalRecord: 'yes' }, GAME);
  check('R8e checkFinalRecord must be exactly true (a truthy string does not opt in)', !('final_check' in e.r) && e.px.of('rec').length === 0);
  const f = await calls({ checkFinalRecord: true }, { ...GAME, finalizedAt: false });
  check('R8f finalizedAt false is not final (only true is): no final_check', !('final_check' in f.r));
  const g = await calls({ checkFinalRecord: true, refuseLive: true }, GAME);
  check('R8g a final game with refuseLive too: A1 does not run (live_check absent), the record check does', !('live_check' in g.r) && 'final_check' in g.r && !!g.r.final_check);
}
{ // R9 no context
  const bare = 'Write a FIELD Game Brief for this NFL game.\nStatus: Final.';
  const px = scripted({ rec: [FIXED] }); const r = await run(SEA.text, px, {}, bare);
  check('R9 a final game whose prompt has no game data: recorded as clean with judged 0 (the denominator), no retry, draft returned', px.of('rec').length === 0 && r.text === PLAIN && outcome(r.final_check) === 'clean' && r.final_check?.counts['no-context'] === 1 && r.final_check?.counts.ok + r.final_check?.counts['not-in-context'] === 0, show(r.final_check));
}
{ // R10 soccer: judged when the chain is told the sport (the consumer passes the job's league label)
  const prompt = promptOf(MIL, 'Full Time'); const game = { home: 'Cardiff', away: 'Millwall', finalizedAt: true };
  const px = scripted({ rec: [MIL_FIXED], echo: MIL.text });
  const r = await run(MIL.text, px, { sport: MIL.sport, game }, prompt);
  const sent = px.of('rec')[0]?.p || '';
  check('R10 a soccer recap with a wrong record takes one retry and the corrected text is served', px.of('rec').length === 1 && r.text === MIL_FIXED && outcome(r.final_check) === 'retried-accepted', show({ calls: px.calls.map(c => c.kind), fc: r.final_check }));
  check('R10 the retry prompt names both claims and the records each team holds', sent.includes('moves to an 8-6-10') && sent.includes('falls to 7-7-10') && sent.includes('Millwall 7-6-10') && sent.includes('Cardiff 7-7-9'), sent.slice(prompt.length));
  const px2 = scripted({ rec: [MIL_FIXED], echo: MIL.text });
  const r2 = await run(MIL.text, px2, { sport: null, game }, prompt);
  check('R10 with no sport passed the soccer prompt is not judged (no retry)', px2.of('rec').length === 0 && r2.final_check?.counts.ok + r2.final_check?.counts['not-in-context'] === 0 && outcome(r2.final_check) === 'clean', show(r2.final_check));
}
{ // R11 clean is applied
  const px = scripted({ rec: [FIXED] });
  const r = await run(SEA.text, px, { liveClean: (s) => s.replace(/Seattle improved to 10-5[^.]*\./, '') });
  check('R11 liveClean: the text judged is the text that would be stored (a claim cleaned away is not a hit)', eq(r.final_check?.first, []) && px.of('rec').length === 0, show(r.final_check));
  const px2 = scripted({ rec: [FIXED] }); const r2 = await run(SEA.text, px2);
  check('R11 without liveClean the same draft is judged as it came (a hit)', eq(r2.final_check?.first, [q.RECORD_HIT]));
}

// ── 3. the recorder ────────────────────────────────────────────────────────────────────
console.log('\n[3] the record (src/final-recap-check.js) against a recording D1');
check('the module exists and exports the table, the insert, the outcome and the writer', !!rf && ['FINAL_RECAP_DDL', 'FINAL_RECAP_INSERT', 'finalRecapOutcome', 'writeFinalRecapCheckRecord', 'FINAL_RECAP_OUTCOMES'].every(k => k in rf));
const mockEnv = () => { const log = []; return { log, env: { ARCHIVE_DB: { prepare(sql) { return { bind: (...b) => ({ run: async () => { log.push({ sql, b }); return {}; } }), run: async () => { log.push({ sql, b: [] }); return {}; } }; } } } }; };
const cols = (sql) => /\(([^)]*)\)\s*VALUES/.exec(sql)[1].split(',').map(s => s.trim());
const rowOfInsert = (l) => Object.fromEntries(cols(l.sql).map((c, i) => [c, l.b[i]]));
const counts0 = { claims: 0, ok: 0, 'not-in-context': 0, 'other-window': 0, 'no-context': 0 };
const countsHit = { claims: 2, ok: 1, 'not-in-context': 1, 'other-window': 0, 'no-context': 0 };
const fcClean = { first: [], final: [], counts: { ...counts0, claims: 1, ok: 1 }, claims: [{ phrase: 'improved to 9-5', record: '9-5', status: 'ok' }], banned: [], retried: false, accepted_retry: false, kept_draft: false, candidate: null, draft: 'D' };
const fcAcc = { first: ['record-claim-not-in-context'], final: [], counts: countsHit, claims: [{ phrase: 'improved to 10-5', record: '10-5', status: 'not-in-context' }], banned: [], retried: true, accepted_retry: true, kept_draft: false, candidate: 'C', draft: 'D' };
const fcKept = { ...fcAcc, final: ['record-claim-not-in-context'], accepted_retry: false, kept_draft: true };
const fcNoRetry = { ...fcKept, retried: false, candidate: null };
const base = { date: '2026-12-21', briefId: 'game_recap_nfl_1', gameId: '1', sport: 'NFL', site: 'cron-game', jobId: 'j1', cycleId: 'c1', gameHash: 'h1' };
if (rf) {
  check('outcome: clean, retried-accepted, kept-draft (with a retry and without)', rf.finalRecapOutcome(fcClean) === 'clean' && rf.finalRecapOutcome(fcAcc) === 'retried-accepted' && rf.finalRecapOutcome(fcKept) === 'kept-draft' && rf.finalRecapOutcome(fcNoRetry) === 'kept-draft');
  check('outcome throws on shapes that cannot happen', throws(() => rf.finalRecapOutcome(null)) && throws(() => rf.finalRecapOutcome({ ...fcClean, kept_draft: true })) && throws(() => rf.finalRecapOutcome({ ...fcClean, accepted_retry: true })) && throws(() => rf.finalRecapOutcome({ ...fcClean, retried: true })) && throws(() => rf.finalRecapOutcome({ ...fcAcc, kept_draft: true })) && throws(() => rf.finalRecapOutcome({ ...fcAcc, accepted_retry: false, kept_draft: false })));
  check('the outcome list is the three outcomes', eq(rf.FINAL_RECAP_OUTCOMES, ['clean', 'retried-accepted', 'kept-draft']));
  { const m = mockEnv(); const o = await rf.writeFinalRecapCheckRecord(m.env, { ...base, finalCheck: fcClean });
    const ins = m.log.filter(l => /^\s*INSERT INTO final_recap_check_records/.test(l.sql)); const row = ins[0] && rowOfInsert(ins[0]);
    check('a clean check writes one row with NULL texts (it is the denominator) and judged 1', o === 'clean' && ins.length === 1 && row.outcome === 'clean' && row.draft_text === null && row.candidate_text === null && row.judged === 1, show(row)); }
  { const m = mockEnv(); const o = await rf.writeFinalRecapCheckRecord(m.env, { ...base, finalCheck: fcKept });
    const ins = m.log.filter(l => /^\s*INSERT INTO final_recap_check_records/.test(l.sql)); const row = ins[0] && rowOfInsert(ins[0]);
    check('a kept draft keeps the draft and the failed candidate, and judged counts match plus not-in-context', o === 'kept-draft' && row.draft_text === 'D' && row.candidate_text === 'C' && row.judged === 2, show(row)); }
  { const m = mockEnv(); const o = await rf.writeFinalRecapCheckRecord(m.env, { ...base, finalCheck: fcAcc });
    const ins = m.log.filter(l => /^\s*INSERT INTO final_recap_check_records/.test(l.sql)); const row = ins[0] && rowOfInsert(ins[0]);
    check('an accepted retry keeps the draft it replaced and the retry', o === 'retried-accepted' && row.draft_text === 'D' && row.candidate_text === 'C', show(row));
    check('the row names its brief, game, sport, site, job, cycle and hash', row.brief_id === 'game_recap_nfl_1' && row.game_id === '1' && row.sport === 'NFL' && row.site === 'cron-game' && row.job_id === 'j1' && row.cycle_id === 'c1' && row.game_hash === 'h1' && row.date === '2026-12-21', show(row));
    check('first_hits, final_hits and banned are JSON lists; claims_json holds the counts and each claim', eq(JSON.parse(row.first_hits), ['record-claim-not-in-context']) && eq(JSON.parse(row.final_hits), []) && eq(JSON.parse(row.banned), []) && JSON.parse(row.claims_json).counts.claims === 2 && JSON.parse(row.claims_json).claims[0].record === '10-5', show(row)); }
  { const m = mockEnv(); const o = await rf.writeFinalRecapCheckRecord(m.env, { ...base, site: null, finalCheck: { ...fcClean, counts: { ...counts0, 'no-context': 1, claims: 1 } } });
    const ins = m.log.filter(l => /^\s*INSERT INTO final_recap_check_records/.test(l.sql)); const row = ins[0] && rowOfInsert(ins[0]);
    check('an abstention (no context) is recorded with judged 0 and a NULL site', o === 'clean' && row.judged === 0 && row.site === null, show(row)); }
  { const m = mockEnv(); await rf.writeFinalRecapCheckRecord(m.env, { ...base, finalCheck: fcKept });
    const ddl = m.log.filter(l => /^\s*CREATE TABLE IF NOT EXISTS\s/.test(l.sql) && l.sql.includes('final_recap_check_records'));
    check('the table is created (IF NOT EXISTS) before the first insert', ddl.length === 1 && m.log.indexOf(ddl[0]) < m.log.findIndex(l => /^\s*INSERT/.test(l.sql))); }
  check('no ARCHIVE_DB: nothing is written and nothing throws', (await rf.writeFinalRecapCheckRecord({}, { ...base, finalCheck: fcKept })) === null);
  check('the record file is insert-only: no UPDATE, DELETE, REPLACE, ON CONFLICT or DROP', !/\b(UPDATE|DELETE|REPLACE|DROP|ON CONFLICT)\b/i.test(recordSrc.replace(/\/\/[^\n]*/g, '')));
  check('the table has the columns the outcome needs', ['outcome', 'judged', 'claims_json', 'first_hits', 'final_hits', 'banned', 'draft_text', 'candidate_text', 'brief_id', 'site', 'cycle_id', 'game_hash'].every(c => rf.FINAL_RECAP_DDL[0].includes(c)));
  check('the table is NOT live_check_records (A9#2: a table of its own)', rf.FINAL_RECAP_DDL[0].includes('final_recap_check_records') && !rf.FINAL_RECAP_DDL.join(' ').includes('live_check_records') && !/\blive_check_records\b/.test(recordSrc.replace(/\/\/[^\n]*/g, '')));
}

// ── 4. the shipped consumer block, executed ────────────────────────────────────────────────
console.log('\n[4] the consumer (src/index.js): the record block executed, the rest asserted from the source');
const B0 = indexSrc.indexOf('const _fc = qResult.final_check || null;');
const B1 = indexSrc.indexOf('// The prompt record (src/prompt-record.js;', B0);
const callAt = indexSrc.lastIndexOf('const qResult = await runQualityChain(jobPrompt, initial, callProxy, {', B0);
const upsertAt = indexSrc.lastIndexOf('INSERT INTO briefs', B0);
check('the record block is found in the game-brief consumer, after its runQualityChain call and its briefs upsert', B0 > 0 && B1 > B0 && callAt > 0 && callAt < upsertAt && upsertAt < B0, show({ B0, B1, callAt, upsertAt }));
const callText = indexSrc.slice(callAt, indexSrc.indexOf('const _a1 = qResult.live_check', callAt));
check('the consumer passes checkFinalRecord: true and still liveClean: stripMarkdown', /\bcheckFinalRecord:\s*true,/.test(callText) && /\bliveClean:\s*stripMarkdown,/.test(callText));
check('the module is imported', /import \{[^}]*\bwriteFinalRecapCheckRecord\b[^}]*\} from '\.\/final-recap-check\.js';/.test(indexSrc));
check('the stored text is still qResult.text (a replaced draft is what is stored): the consumer\'s own finalText line, between its chain call and the record block', indexSrc.slice(callAt, B0).includes('const finalText = stripMarkdown(qResult.text);'));
const block = indexSrc.slice(B0, B1);
check('the block never acks, continues or refuses (A9#1: nothing is refused)', B0 > 0 && !/\b(ack\(|continue\b|refused|throw\b)/.test(block), block.slice(0, 200));
const exec = async (ctx) => {
  const logs = [];
  const f = new Function('ctx', `return (async () => {
    const { env, job, qResult, briefDate, _jobBriefType, writeFinalRecapCheckRecord, canonicalizeBriefSport, console } = ctx;
    ${block}
    return true;
  })()`);
  const kv = []; const records = [];
  const env = { FIELD_JOURNALISM: { put: async (k, v, o) => { kv.push({ k, v, o }); } } };
  const done = await f({
    env, job: { eventId: 'e1', sport: 'nfl', enqueuedAt: Date.parse('2026-12-21T03:00:00Z'), jobId: 'j1', cycleId: 'c1', gameHash: 'h1', promptSite: 'cron-game' },
    qResult: ctx.qResult, briefDate: '2026-12-21', _jobBriefType: 'game_recap',
    writeFinalRecapCheckRecord: async (e, rec) => { if (ctx.recordThrows) throw new Error('d1 down'); records.push(rec); return 'x'; },
    canonicalizeBriefSport: (s) => String(s).toUpperCase(),
    console: { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(a.join(' ')) },
  });
  return { done, records, kv, logs };
};
if (B0 > 0 && B1 > B0) {
  { const r = await exec({ qResult: { text: 'x', final_check: fcKept } });
    check('a kept draft is recorded with the brief id, game, sport, site, cycle, job, hash and the UTC enqueue day', r.done === true && r.records.length === 1 && r.records[0].briefId === 'game_recap_nfl_e1' && r.records[0].gameId === 'e1' && r.records[0].sport === 'NFL' && r.records[0].site === 'cron-game' && r.records[0].cycleId === 'c1' && r.records[0].jobId === 'j1' && r.records[0].gameHash === 'h1' && r.records[0].date === '2026-12-21' && r.records[0].finalCheck === fcKept, show(r.records)); }
  { const r = await exec({ qResult: { text: 'x', final_check: fcClean } });
    check('a clean check is recorded too (the denominator)', r.records.length === 1); }
  { const r = await exec({ qResult: { text: 'x' } });
    check('no final_check (a live game, an opt-out, no finality fact): nothing recorded, the block does nothing', r.done === true && r.records.length === 0 && r.kv.length === 0); }
  { const r = await exec({ qResult: { text: 'x', final_check: fcKept }, recordThrows: true });
    check('a failing record write is swallowed: the block finishes, the delivery goes on', r.done === true && r.records.length === 0, show(r));
    check('a failing record write leaves a diagnostic key with a TTL', r.kv.length === 1 && r.kv[0].k === 'journalism:last-final-recap-check-error' && r.kv[0].o && r.kv[0].o.expirationTtl > 0, show(r.kv)); }
}

console.log(`\ncoverage: ${fx.rows.length} verbatim stored final recaps (NBA 5, NHL 3, NFL 12; 17 carry a record claim, 5 are hits) of the cron-game finals written 2026-12-19..21; ` +
  `2 verbatim soccer recaps with their prompt lines (2026-12-27); 11 chain scenarios with a scripted proxy; the recorder against a recording D1 mock; the consumer's record block executed with stubs. ` +
  `NOT shown: the model's reply to the retry prompt, any recap without a Game data line (judged 0 in the table), claims the verb list does not read.`);
if (fail) { console.log(`\n${fail} failed, ${passed} passed`); process.exit(1); }
console.log(`ok ${passed} assertions`);
