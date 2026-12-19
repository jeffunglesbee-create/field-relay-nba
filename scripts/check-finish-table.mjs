#!/usr/bin/env node
// Ask A1, option (b) (CC-CMD-2026-08-23-finality-dimension; ledger CC-CMD-2026-12-19-sport-vocabulary-ledger task 2):
// the per-sport finish table. This runs the REAL finalityAgreement, finalityEvidence, liveBriefHits, liveRetryPrompt,
// runQualityChain and scoreProse over VERBATIM stored sentences (D1 field-archive, read 2026-12-19; the id of each is
// printed with its assertion) and over labelled controls, and asserts what the table does and what it must not do.
//
// WHAT IS ASSERTED
//   1. The table's shape: every row has an id, a kind from the ledger's list and at least one ledger id; its keys are
//      classes detectSportClass really returns; a class with no row (and an unclassified or missing label) says
//      `no row` and returns the text untouched.
//   2. Each stored false-positive sentence, read three ways: with no sport (today's reading, so the sentence is a
//      hit), with its sport (the table's reading), and on a finished game (the same text under isFinal true).
//   3. What must NOT change: stored sentences from finished games that carry the same words in a result sense, a
//      row never hides a sentence (another final cue in the same sentence still reads), the hedge reading is taken
//      from the whole text, a row fires only in its own class, and a final-calling draft with no table phrase is
//      still a hit in a class that has rows.
//   4. The wiring: the sport reaches liveBriefHits, finalityEvidence and liveRetryPrompt through runQualityChain
//      (a scripted proxy, so a refusal that the table prevents is seen not to happen, and the same draft with no
//      sport is seen to be refused), and reaches Dim 11 through scoreProse.
//
// WHAT THIS DOES NOT SHOW (printed as the coverage line, Rule 91)
//   It is the counted sentences below, not a rate. How many STORED rows move under the shipped regexes was NOT
//   counted: the figures in the stock table below were read by SQL on the first occurrence of each phrase in each
//   row, are approximate, and are recorded here as constants, not recomputed. Whether a present-tense "hold X to a
//   1-1 draw" ever appears in a recap of a FINISHED game is not shown (none is stored). Classes with no row are not
//   shown to be right or wrong; they are shown to be left alone.
//
// Flags (used by scripts/mutate-finish-table.mjs, which runs this against broken copies of the module):
//   --quality <journalism-quality.js>   --served <live-brief-served-read.mjs>   --fail-fast
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const FAIL_FAST = argv.includes('--fail-fast');
const q = await import(pathToFileURL(path.resolve(flag('--quality') || 'src/journalism-quality.js')).href);
const rf = await import(pathToFileURL(path.resolve('src/live-refusal.js')).href);
const { judgeServed } = await import(pathToFileURL(path.resolve(flag('--served') || 'scripts/live-brief-served-read.mjs')).href);
const { finalityAgreement, finalityEvidence, liveBriefHits, liveRetryPrompt, finishReading, FINISH_TABLE, detectSportClass,
        runQualityChain, scoreProse, SCORING_ERAS, CURRENT_SCORING_ERA } = q;
const fx = JSON.parse(fs.readFileSync(path.resolve('scripts/fixtures/live-refusal-a1-rows.json'), 'utf8'));

let fail = 0, passed = 0;
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok   ${name}`); return; }
  fail++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  if (FAIL_FAST) { console.log(`\n${fail} failed`); process.exit(1); }
};
const show = (x) => JSON.stringify(x);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

console.log('finish table (ask A1 option (b)): stored sentences and controls through the real functions');

// ── 1. the table's shape ────────────────────────────────────────────────────────────────────────────────────
console.log('\n[1] shape');
const KINDS = ['result', 'live-score', 'record', 'earlier-game', 'recap-in-live-slot'];
const LABEL_FOR_CLASS = { soccer: 'EPL', football: 'CFB', hockey: 'NHL' };
const classes = Object.keys(FINISH_TABLE);
check('the table has exactly the three classes the ledger has evidence for: soccer, football, hockey', eq(classes.sort(), ['football', 'hockey', 'soccer']), show(classes));
check('every key is a class detectSportClass returns', classes.every(c => detectSportClass(LABEL_FOR_CLASS[c]) === c), show(classes.map(c => [c, detectSportClass(LABEL_FOR_CLASS[c])])));
const allRows = classes.flatMap(c => FINISH_TABLE[c].map(r => ({ cls: c, ...r })));
check('every row has an id, a kind from the ledger list, a ledger array and a global regex', allRows.every(r => typeof r.id === 'string' && KINDS.includes(r.kind) && Array.isArray(r.ledger) && r.ledger.length > 0 && r.ledger.every(l => /^L-\d{3}$/.test(l)) && r.re instanceof RegExp && r.re.flags.includes('g')), show(allRows.map(r => [r.id, r.kind, r.ledger])));
check('row ids are unique', new Set(allRows.map(r => r.id)).size === allRows.length);
check('no row is a live-score or record phrase named for a result kind (the table hides non-results only)', allRows.every(r => r.kind !== 'result'), show(allRows.map(r => r.kind)));
for (const [label, cls] of [['MLB', 'baseball'], ['NBA', 'basketball'], ['PGA', 'golf'], ['ATP', 'tennis']]) {
  const r = finishReading('Seattle held on to win 3-2 after a 1-1 draw 5-3 in the third period. Miami finished this season with a 7-0 home record.', label);
  check(`${label} (${cls}) has no row: status "no row", the text untouched, no row applied`, r.status === 'no row' && r.class === cls && r.applied.length === 0 && r.text.includes('1-1 draw'), show(r));
}
for (const label of ['Quidditch', '', null]) {
  const r = finishReading('Tranmere holds a 1-1 draw.', label);
  check(`an unclassified label (${show(label)}) says "no row" with a null class and returns the text untouched`, r.status === 'no row' && r.class === null && r.text === 'Tranmere holds a 1-1 draw.', show(r));
}
check('finishReading on missing text does not throw and says what it did', eq(finishReading(undefined, 'EPL'), { text: '', class: 'soccer', status: 'row', applied: [] }), show(finishReading(undefined, 'EPL')));

// ── 2. stored false-positive sentences, three readings each ─────────────────────────────────────────────────
// [ledger, row, sport, source, text, live today, live with the table, finished today, finished with the table]
const STORED = [
  ['L-001', 'soccer-holds-a-draw', 'EFL League Two', 'live_check_records 13, draft_text', 'Fourth-place Tranmere holds a 1-1 draw against 22nd-place Swindon at The County Ground in the 89th minute. A. Munda scored for Swindon in the 46th minute of this season, while S. Finley equalized for Tranmere in the 76th minute of this season. Swindon carries 19 points through 19 games this season.',
    'calls-a-live-game-final', 'no-clear-reading', 'agrees', 'no-clear-reading'],
  ['L-001', 'soccer-holds-a-draw', 'EFL League Two', 'live_check_records 13, candidate_text (the retry the refusal was made on)', 'Fourth-place Tranmere currently holds a 1-1 draw against 22nd-place Swindon in the 89th minute at The County Ground. A. Munda scored for Swindon in the 46th minute, while S. Finley equalized for Tranmere in the 76th minute. Tranmere holds 31 points through 19 games this season, while Swindon holds 19 points.',
    'contradicts-itself', 'agrees', 'contradicts-itself', 'hedges-a-finished-game'],
  ['L-009', 'soccer-holds-a-draw', 'UEFA Europa League', 'briefs game_live_uefa europa league_401915500', 'Ararat-Armenia holds a 2-2 draw with NEC at the Vazgen Sargsyan Republican Stadium in this 73rd minute of play. C. França scored 2 goals this match, while N. Lebreton and K. Sierhuis each added 1 goal this match. NEC entered this match as -205 favorites this season.',
    'calls-a-live-game-final', 'no-clear-reading', 'agrees', 'no-clear-reading'],
  ['L-010', 'soccer-holds-a-draw', 'MLS', 'briefs game_live_mls_401933724', 'San Jose leads this series 1-0 and currently holds a 2-2 draw at Shell Energy Stadium through 75 minutes of play tonight. Houston recorded 3 shots this match while San Jose tallied 3 shots this match. Apple TV broadcasts this second half as both clubs fight for the result.',
    'contradicts-itself', 'agrees', 'contradicts-itself', 'hedges-a-finished-game'],
  ['L-011', 'soccer-holds-a-draw', 'FA Cup', 'briefs game_live_fa cup_401931116', 'Hornchurch holds Blackpool to a 1-1 draw through 118 minutes of this FA Cup match at Hornchurch Stadium. Both clubs remain deadlocked as the game enters the final moments of overtime. Hornchurch successfully defended against Blackpool throughout this match to force this extended period of play.',
    'contradicts-itself', 'agrees', 'contradicts-itself', 'hedges-a-finished-game'],
  ['L-012', 'soccer-holds-a-draw', 'FIFA World Cup', 'briefs game_recap_FIFA World Cup_760500 (a recap-typed row whose text is live: "5 minutes remaining")', 'Cape Verde holds Argentina to a 1-1 draw at Hard Rock Stadium with 5 minutes remaining in this second half. Cape Verde limited Argentina to 3 shots tonight while recording 0 points through the group stage. Argentina maintains 37 goals through the season, 32 points through the season, and 26.0 PPG tonight.',
    'calls-a-live-game-final', 'no-clear-reading', 'agrees', 'no-clear-reading'],
  ['L-013', 'football-finished-a-split-record', 'CFB', 'live_check_records 82, draft_text (also the stored fixture row game_live_cfb_401874298)', 'Miami enters this College Football Playoff first-round game at Hard Rock Stadium as a 7.5-point favorite over Texas Tech. Miami finished this season with a 7-0 home record, while Texas Tech posted a 4-1 road record this season. Darian Mensah threw 36 touchdowns this season, compared to Will Hammond’s 6 touchdowns this season.',
    'calls-a-live-game-final', 'no-clear-reading', 'agrees', 'no-clear-reading'],
  ['L-003', 'football-finished-a-split-record', 'CFB', 'the quoted fragment in the finality CC-CMD (the served row was regenerated and no longer holds it): a FRAGMENT, not a whole brief', 'Both teams each finished 7-2 in conference play this season.',
    'calls-a-live-game-final', 'no-clear-reading', 'agrees', 'no-clear-reading'],
  ['L-014', 'hockey-past-a-team-with-the-clock', 'NHL', 'briefs game_live_nhl_401892946 (fixture scripts/fixtures/live-refusal-a1-rows.json)', "Mason McTavish scored 2 goals this season to lead St. Louis past Boston 5-3 in the third period at TD Garden. The Blues' road record sits at 5-8-2 this season, while the Bruins' home mark stands 12-8-0. Pius Suter added 2 assists for the visitors; Sean Kuraly scored once for the hosts.",
    'calls-a-live-game-final', 'no-clear-reading', 'agrees', 'no-clear-reading'],
  ['L-016', 'hockey-past-a-team-with-the-clock', 'NHL', 'briefs game_live_nhl_401892929', "Dmitri Simashev scored 1 goal this period to lift Utah past Colorado 1-0 through one, as the Mammoth's 9-10-1 road record this season held firm against the Avalanche's 10-2-2 home mark. MacKenzie Weegar recorded the assist on Simashev's tally.",
    'calls-a-live-game-final', 'no-clear-reading', 'agrees', 'no-clear-reading'],
];
console.log('\n[2] stored false-positive sentences: today, with the table, and on a finished game');
for (const [led, row, sport, src, text, liveToday, liveTable, finToday, finTable] of STORED) {
  const tag = `${led} ${row} @ ${src.split(' (')[0]}`;
  const today = finalityAgreement(text, false), tab = finalityAgreement(text, false, sport);
  const fToday = finalityAgreement(text, true), fTab = finalityAgreement(text, true, sport);
  check(`[${tag}] with no sport the reading is today's (${liveToday}) and there is no finish key`, today.verdict === liveToday && !('finish' in today), show(today));
  check(`[${tag}] with its sport the row is applied and a live game reads ${liveTable}`, tab.verdict === liveTable && tab.finish.status === 'row' && tab.finish.applied.includes(row), show(tab));
  check(`[${tag}] the same text on a FINISHED game: today ${finToday}, with the table ${finTable}`, fToday.verdict === finToday && fTab.verdict === finTable, `${show(fToday)} ${show(fTab)}`);
  const h = liveBriefHits(text, undefined, sport), h0 = liveBriefHits(text);
  check(`[${tag}] liveBriefHits: a hit today, none with the sport (and the finish key travels)`, h0.hits.length > 0 && eq(h.hits, []) && h.finish && h.finish.applied.includes(row) && !('finish' in h0), `${show(h0)} ${show(h)}`);
}
// A stored row the row fires on but whose verdict does not change: the row is not the cause of a pass here.
{
  const t = "FIELD GAME BRIEF\nSharks @ Golden Knights\n\nDmitry Orlov's first-period goal carries San Jose past unbeaten Vegas 1–0 through 20 minutes. The Sharks (1-1-1 this season) struck early against Golden Knights (3-0-0 this season) goaltender Carter Hart, with Alexander Wennberg registering the assist on Orlov's tally tonight.";
  const a = finalityAgreement(t, false), b = finalityAgreement(t, false, 'NHL');
  check('[L-015 hockey @ briefs game_live_nhl_401879414] a stored live row that reads live today (`past unbeaten Vegas`: lowercase, not a team) reads live with the row too, and the row does fire on it', a.verdict === 'agrees' && b.verdict === 'agrees' && b.finish.applied.includes('hockey-past-a-team-with-the-clock'), `${show(a)} ${show(b)}`);
}

// ── 3. what must not change ────────────────────────────────────────────────────────────────────────────────
console.log('\n[3] what must not change');
// 3a. stored sentences of FINISHED games with the same words in a result sense: the row does not apply, the reading stays final.
const FINISHED = [
  ['soccer', 'EFL League Two', 'briefs game_recap_efl league two_401881207', 'Swindon held 4th-place Tranmere to a 1-1 draw at The County Ground, moving to 20 points through 20 games this season.'],
  ['soccer', 'Bundesliga', 'briefs game_recap_bundesliga_401884736', 'Bayern Munich drew 1-1 against Cologne at the Allianz Arena, failing to capitalize on their status as -1400 favorites at closing.'],
  ['football', 'CFB', 'briefs game_recap_cfb_401856878', 'Iowa State finished its season with a 38-20 victory over Kansas State tonight at Jack Trice Stadium.'],
  ['football', 'CFB', 'briefs game_recap_cfb_401860926', 'Boise State finished its regular season at 10-2 after defeating Colorado State 49-28 tonight at Canvas Stadium.'],
  ['football', 'CFB', 'briefs game_recap_cfb_401864546', 'Air Force finished this season with a 9-3 record following the loss on the CW broadcast.'],
  ['hockey', 'NHL', 'briefs game_recap_nhl_401892924', 'Leo Carlsson scored twice this season to lift Anaheim past Toronto 4-3 tonight at Scotiabank Arena.'],
  ['hockey', 'NHL', 'briefs game_recap_nhl_401892909', "Timo Meier scored twice this season to lead New Jersey past Boston 5-3 at TD Garden, extending the Devils' road record to 11-5-0 on the season."],
  ['hockey', 'NHL', 'briefs game_recap_nhl_401879651', "Claude Giroux's 3 points this match lifted Ottawa past Montreal 4-3 in overtime at Canadian Tire Centre."],
];
for (const [cls, sport, src, text] of FINISHED) {
  const f = finalityAgreement(text, true, sport), l = finalityAgreement(text, false, sport);
  check(`[stored finished-game sentence, ${cls} @ ${src}] the table does not apply: a finished game still reads final and agrees, a live one still calls it final`, f.verdict === 'agrees' && l.verdict === 'calls-a-live-game-final' && f.finish.applied.length === 0 && f.finish.status === 'row', `${show(f)} ${show(l)}`);
}
// 3b. a row hides a phrase, not a sentence: another final cue in the same sentence still reads (a stored recap).
{
  const navy = 'Army erased a 10-point fourth-quarter deficit to beat Navy 27-24 tonight, securing a 6-3 conference record this season while Navy finished 4-5 in conference play. The Black Knights trailed through three quarters at MetLife Stadium before outscoring Navy 10-0 in the final 15 minutes to claim the rivalry win.';
  const f = finalityAgreement(navy, true, 'CFB');
  check('[L-019 stored recap @ briefs game_recap_cfb_401862844] `finished 4-5 in conference play` is hidden and `beat Navy 27-24` still reads: the finished game still agrees', f.verdict === 'agrees' && f.finish.applied.includes('football-finished-a-split-record'), show(f));
  const mixed = 'Tranmere holds a 1-1 draw at Swindon, and Swindon won 2-0 at Crewe.';
  const m = finalityAgreement(mixed, false, 'EFL League Two');
  check('control, not a stored row: a text with the live phrase AND a result word in another clause still reads final (the row hides the phrase only)', m.finish.applied.includes('soccer-holds-a-draw') && m.reading === 'final', show(m));
}
// 3c. the hedge reading is the whole text's, and a hedge beside a hidden phrase makes a live brief AGREE, not abstain.
{
  const t = STORED[1][4];
  const live = finalityAgreement(t, false, 'EFL League Two'), fin = finalityAgreement(t, true, 'EFL League Two');
  check('[L-001 retry] the hedge ("currently") is read from the whole text: a live game agrees, a finished game hedges', live.reading === 'hedged' && live.verdict === 'agrees' && fin.verdict === 'hedges-a-finished-game', `${show(live)} ${show(fin)}`);
}
// 3d. near misses of each row stay results (controls, NOT stored rows, each labelled).
const NEAR = [
  ['soccer', 'EPL', 'past tense: "held" is not "hold"', 'Chelsea held Arsenal to a 1-1 draw at Stamford Bridge.'],
  ['soccer', 'EPL', '"hold on for a 1-1 draw" is a result phrase', 'Arsenal hold on for a 1-1 draw at Anfield.'],
  ['soccer', 'EPL', 'the verb and the score are in different sentences', 'Chelsea hold the ball well. Arsenal settled for a 1-1 draw.'],
  ['football', 'CFB', 'a whole-season record is not a split record', 'Alabama finished this season 10-2 and beat Auburn 31-17.'],
  ['football', 'CFB', '`finished the game` is the game, even beside a conference record', 'Alabama finished the game at 7-5 in conference play after the 31-17 win.'],
  ['hockey', 'NHL', 'a result with no clock after the score', 'Anaheim lifted itself past Toronto 4-3 tonight at Scotiabank Arena.'],
  ['hockey', 'NHL', '"through three periods" is the end of regulation, not a clock the score stands at', 'Leo Carlsson scored twice this season to lift Anaheim past Toronto 4–3 through three periods at Scotiabank Arena.'],
  ['hockey', 'NHL', 'a period named after a sentence end is not the score\'s clock', 'Boston lifted itself past Detroit 6-3. The third period belonged to Geekie.'],
  ['soccer', 'EPL', '"hold on to a 1-1 draw": the word after "hold" is not a capitalised team', 'Arsenal hold on to a 1-1 draw at Anfield.'],
  ['football', 'CFB', 'a record more than 40 characters after `finished` belongs to another clause', 'Alabama finished the opening drive with a field goal and now owns a 5-0 road record.'],
  ['football', 'CFB', 'a sentence end between `finished` and the record', 'Alabama finished drive one. Auburn owns a 5-0 home record.'],
  ['hockey', 'NHL', 'a sentence end between `past <Team>` and the clock', 'Anaheim cruised past Toronto. Boston led 4-3 in the third period.'],
  ['hockey', 'NHL', 'the period belongs to a goal after the score, not to the score', 'Mason McTavish lifted St. Louis past Boston 5-3 on a goal in the third period at TD Garden.'],
];
for (const [cls, sport, why, text] of NEAR) {
  const r = finalityAgreement(text, true, sport);
  check(`control, not a stored row: ${cls}, ${why} -> still reads final, no row applied`, r.reading === 'final' && r.finish.applied.length === 0, show(r));
}
// 3e. a row fires only in its own class; a class with rows but no matching phrase leaves the reading alone.
{
  const draw = STORED[0][4], rec = STORED[6][4], past = STORED[8][4];
  const cases = [
    ['the soccer phrase under NBA (no row)', finalityAgreement(draw, false, 'NBA'), 'calls-a-live-game-final', 'no row'],
    ['the soccer phrase under CFB (football has a row, not this phrase)', finalityAgreement(draw, false, 'CFB'), 'calls-a-live-game-final', 'row'],
    ['the football phrase under EPL (soccer has a row, not this phrase)', finalityAgreement(rec, false, 'EPL'), 'calls-a-live-game-final', 'row'],
    ['the football phrase under MLB (no row)', finalityAgreement(rec, false, 'MLB'), 'calls-a-live-game-final', 'no row'],
    ['the hockey phrase under NBA (no row)', finalityAgreement(past, false, 'NBA'), 'calls-a-live-game-final', 'no row'],
    ['the hockey phrase under CFB', finalityAgreement(past, false, 'CFB'), 'calls-a-live-game-final', 'row'],
  ];
  for (const [name, r, verdict, status] of cases) check(`${name}: ${verdict}, status "${status}", nothing applied`, r.verdict === verdict && r.finish.status === status && r.finish.applied.length === 0, show(r));
}
// 3f. a sport that is not passed vs one that is null.
{
  const t = STORED[0][4];
  const absent = finalityAgreement(t, false), nul = finalityAgreement(t, false, null);
  check('no sport argument: no finish key and today\'s verdict; a null sport: today\'s verdict and the finish key says "no row" with a null class', !('finish' in absent) && absent.verdict === nul.verdict && eq(nul.finish, { class: null, status: 'no row', applied: [] }), `${show(absent)} ${show(nul)}`);
}
// 3h. the same phrases in the forms no stored sentence shows (inflections, a capital, an en dash): constructed, labelled,
//     and each must be hidden by its row AND read as a hit with no sport (so the row, not the text, made the difference).
const FORMS = [
  ['soccer', 'EPL', 'soccer-holds-a-draw', 'a plural "hold"', 'Chelsea and Arsenal hold a 1-1 draw in the 70th minute.'],
  ['soccer', 'EPL', 'soccer-holds-a-draw', '"holding"', 'Chelsea, holding a 1-1 draw, push for a winner.'],
  ['soccer', 'EPL', 'soccer-holds-a-draw', 'an en dash in the score', 'Tranmere holds a 1–1 draw at Swindon.'],
  ['soccer', 'EPL', 'soccer-holds-a-draw', 'a capital H at the start of the sentence', 'Holding a 1-1 draw, Tranmere push for a winner at The County Ground.'],
  ['football', 'CFB', 'football-finished-a-split-record', 'a capital F at the start of the sentence', 'Finished 7-2 in conference play, Miami hosts Texas Tech this week.'],
  ['football', 'CFB', 'football-finished-a-split-record', 'an away record', 'Texas Tech finished 3-2 with an away record that ranks fourth in the Big 12.'],
  ['hockey', 'NHL', 'hockey-past-a-team-with-the-clock', '"through two"', 'Geekie lifted the Bruins past Detroit 6-3 through two periods.'],
];
for (const [cls, sport, row, what, text] of FORMS) {
  const t = finalityAgreement(text, false, sport), n = finalityAgreement(text, false);
  check(`control, not a stored row: ${cls}, ${what} -> the row applies and the text no longer calls a live game final (it did with no sport)`, t.finish.applied.includes(row) && t.verdict !== 'calls-a-live-game-final' && n.verdict === 'calls-a-live-game-final', `${show(t)} ${show(n)}`);
}

// 3g. a final-calling draft with no table phrase is still a hit in every class that has rows (the table does not open the gate).
{
  const finalNhl = fx.rows.find(r => r.role === 'calls-final');
  const h = liveBriefHits(finalNhl.text, undefined, finalNhl.sport);
  check(`[stored ${finalNhl.id}] a draft that calls a live NHL game final with no table phrase is still a hit with the sport passed`, eq(h.hits, ['calls-a-live-game-final']) && h.finish.status === 'row' && h.finish.applied.length === 0, show(h));
  const serie = fx.rows.find(r => r.id === 'game_live_serie a_401874996');
  const hs = liveBriefHits(serie.text, undefined, serie.sport);
  check('[stored game_live_serie a_401874996] the earlier-game phrase ("a 5-1 rout at Lecce this season", L-017) is NOT in the table: still a hit (soccer has a row, this phrase is not in it), listed as a known false positive left in place', hs.hits.length > 0 && hs.finish.status === 'row' && hs.finish.applied.length === 0, show(hs));
}

// ── 4. the evidence and the retry prompt read the same text as the verdict ─────────────────────────────────
console.log('\n[4] evidence and retry prompt');
{
  const draw = STORED[0][4];
  const evNo = finalityEvidence(draw), evSp = finalityEvidence(draw, 'EFL League Two');
  check('evidence with no sport offers the live score as final evidence ("1-1 draw"); with the sport it does not', evNo.final.some(s => /1-1 draw/.test(s)) && evSp.final.length === 0, `${show(evNo)} ${show(evSp)}`);
  const hitsNo = liveBriefHits(draw);
  const pNo = liveRetryPrompt('BASE', draw, hitsNo), pSp = liveRetryPrompt('BASE', draw, hitsNo, 'EFL League Two');
  check('the retry prompt quotes the matched words ("1-1 draw") when no sport is passed and does not quote a hidden phrase when it is', /1-1 draw/.test(pNo) && !/1-1 draw/.test(pSp.replace(/Tranmere holds a 1-1 draw/g, '')), pSp.slice(0, 300));
  const agreeWithReading = (t, sport) => { const ev = finalityEvidence(t, sport), r = finalityAgreement(t, false, sport).reading; return (r === 'final' || r === 'mixed') === (ev.final.length > 0); };
  const all = STORED.map(r => [r[4], r[2]]).concat(FINISHED.map(r => [r[3], r[1]]));
  check(`evidence agrees with the reading on all ${all.length} stored sentences above, with their sport`, all.every(([t, s]) => agreeWithReading(t, s)), all.filter(([t, s]) => !agreeWithReading(t, s)).map(([t]) => t.slice(0, 60)).join(' | '));
}

// ── 5. the wiring: the chain and scoreProse ────────────────────────────────────────────────────────────────
console.log('\n[5] runQualityChain and scoreProse');
const PROMPT = 'Write a short live brief for this game.';
const LIVE = { home: 'Tranmere', away: 'Swindon', finalizedAt: null };
const scripted = (reply) => { const calls = [], prompts = []; const fn = async (p) => { const a1 = p.endsWith('Rewrite the whole brief with these corrections applied.'); calls.push(a1 ? 'a1' : 'other'); prompts.push(p); return a1 ? reply : 'PASS'; }; fn.calls = calls; fn.prompts = prompts; return fn; };
{
  const draw = STORED[0][4];
  const px = scripted('Tranmere and Swindon are level in the 89th minute at The County Ground, with both sides pushing for a winner.');
  const withSport = await runQualityChain(PROMPT, draw, px, { sport: 'EFL League Two', game: LIVE, refuseLive: true });
  check('[chain] the L-001 draft with its sport passed: no A1 hit, no retry, outcome clean, the draft is returned unchanged', eq(withSport.live_check.first, []) && withSport.live_check.retried === false && rf.liveCheckOutcome(withSport.live_check) === 'clean' && !px.calls.includes('a1') && withSport.text === draw.trim(), show(withSport.live_check));
  const px2 = scripted('Tranmere and Swindon are level in the 89th minute at The County Ground, with both sides pushing for a winner.');
  const noSport = await runQualityChain(PROMPT, draw, px2, { sport: null, game: LIVE, refuseLive: true });
  check('[chain] the same draft with sport null: the word-level reading hits it, A1 retries once (the table is what prevented the retry above)', eq(noSport.live_check.first, ['calls-a-live-game-final']) && noSport.live_check.retried === true && px2.calls.filter(c => c === 'a1').length === 1, show(noSport.live_check));
  const finalNhl = fx.rows.find(r => r.role === 'calls-final');
  const px3 = scripted('Pittsburgh currently leads Seattle 5-4 at PPG Paints Arena, with Erik Karlsson holding 2 goals and 3 points as the Kraken keep pushing.');
  const nhl = await runQualityChain(PROMPT, finalNhl.text, px3, { sport: 'NHL', game: { home: 'Pittsburgh', away: 'Seattle', finalizedAt: null }, refuseLive: true });
  check('[chain] a final-calling NHL draft with no table phrase is still hit and retried with the hockey row present (the table does not open the gate)', eq(nhl.live_check.first, ['calls-a-live-game-final']) && nhl.live_check.retried === true, show(nhl.live_check));
  // the retry is judged with the same sport: a retry that reads live only through the table is accepted, and is refused without it
  const finalDraft = 'Swindon won 2-0 at Crewe tonight.';
  const pxR = scripted(draw);
  const accepted = await runQualityChain(PROMPT, finalDraft, pxR, { sport: 'EFL League Two', game: LIVE, refuseLive: true });
  const pxR0 = scripted(draw);
  const refused = await runQualityChain(PROMPT, finalDraft, pxR0, { sport: null, game: LIVE, refuseLive: true });
  check('[chain] a retry that reads live only because of the table is accepted with the sport, and refused with sport null (the retry is judged with the same sport)', accepted.live_check.accepted_retry === true && rf.liveCheckOutcome(accepted.live_check) === 'retried-accepted' && refused.live_check.refused === true && rf.liveCheckOutcome(refused.live_check) === 'refused', `${show(accepted.live_check.final)} / ${show(refused.live_check.final)}`);
  // the retry prompt quotes what the reading used: the real final cue, not the phrase the table hides
  const mixedDraft = 'Tranmere holds a 1-1 draw at Swindon, and Swindon won 2-0 at Crewe.';
  const pxP = scripted('Tranmere and Swindon are level tonight at The County Ground, with the game still in progress.');
  await runQualityChain(PROMPT, mixedDraft, pxP, { sport: 'EFL League Two', game: LIVE, refuseLive: true });
  const promptSent = pxP.prompts.find(p => p.endsWith('Rewrite the whole brief with these corrections applied.')) || '';
  check('[chain] the A1 retry prompt quotes the real final cue ("won 2-0") and not the phrase the table hides ("1-1 draw")', promptSent.includes('"won 2-0"') && !promptSent.includes('"1-1 draw"'), promptSent.slice(PROMPT.length, PROMPT.length + 400));
  const finishedGame = await runQualityChain(PROMPT, draw, scripted('x'), { sport: 'EFL League Two', game: { ...LIVE, finalizedAt: true }, refuseLive: true });
  check('[chain] a FINISHED game is not judged by A1 at all, with or without the table', !('live_check' in finishedGame));
}
{
  const draw = STORED[0][4];
  const withSport = await scoreProse(draw, { sport: 'EFL League Two', game: { finalizedAt: null }, breakdown: true });
  const noSport = await scoreProse(draw, { game: { finalizedAt: null }, breakdown: true });
  const asFinal = await scoreProse(draw, { sport: 'EFL League Two', game: { finalizedAt: '2026-12-19T17:00:00Z' }, breakdown: true });
  const asFinalNo = await scoreProse(draw, { game: { finalizedAt: '2026-12-19T17:00:00Z' }, breakdown: true });
  check('[scoreProse] Dim 11 gets the sport: a live game reads no-clear-reading with it and calls-a-live-game-final without it', withSport.finality_verdict === 'no-clear-reading' && noSport.finality_verdict === 'calls-a-live-game-final', `${withSport.finality_verdict} / ${noSport.finality_verdict}`);
  check('[scoreProse] the stored total moves with the reading (the reason for era 10): live +10 with the table; a finished game -10 with it', withSport.total - noSport.total === 10 && asFinalNo.total - asFinal.total === 10, `${withSport.total} ${noSport.total} ${asFinal.total} ${asFinalNo.total}`);
}

// ── 5b. the verifier that audits the refusal reads the same table ──────────────────────────────────────────
console.log('\n[5b] scripts/live-brief-served-read.mjs');
{
  const draw = STORED[0][4];
  const game = (sport) => ({ eventId: '1', boardId: 'espn:1', sport, home: 'Tranmere', away: 'Swindon', homeScore: 1, awayScore: 1, clock: "89'", state: 'live' });
  const soccer = judgeServed([game('efl')], { 1: { brief: draw, generatedAt: Date.now() } });
  const nba = judgeServed([game('nba')], { 1: { brief: draw, generatedAt: Date.now() } });
  check('the served-brief verifier passes a soccer brief that the table lets through (board key "efl") and still fails the same text under a class with no row ("nba")', soccer.rows[0].verdict === 'no-clear-reading' && soccer.counts.calls_final === 0 && nba.rows[0].verdict === 'calls-a-live-game-final' && nba.result === 'FAIL', `${show(soccer.rows[0].verdict)} ${show(nba.rows[0].verdict)} ${nba.result}`);
}

// ── 6. the era ─────────────────────────────────────────────────────────────────────────────────────────────
console.log('\n[6] the scoring era');
{
  const last = SCORING_ERAS[SCORING_ERAS.length - 1];
  check('the latest era is 10, it names this table and its ask, and carries numbers', last.era === 10 && CURRENT_SCORING_ERA === 10 && /FINISH_TABLE/.test(last.change) && /ask A1/.test(last.deploy) && /\d/.test(last.measuredEffect), show({ era: last.era, deploy: last.deploy }));
  check('the era entry names every table row', allRows.every(r => last.change.includes(r.id)), allRows.filter(r => !last.change.includes(r.id)).map(r => r.id).join(', '));
}

// ── coverage, printed with the PASS (Rule 91) ──────────────────────────────────────────────────────────────
const perRow = Object.fromEntries(allRows.map(r => [r.id, STORED.filter(s => s[1] === r.id).length]));
console.log(`\ncoverage: ${STORED.length} stored false-positive sentences (rows: ${Object.entries(perRow).map(([k, n]) => `${k} ${n}`).join(', ')}), 1 stored row the row fires on without changing its verdict, ${FINISHED.length} stored finished-game sentences that must not change, 1 stored recap where another cue still reads, ${NEAR.length} labelled near-miss controls, ${FORMS.length} constructed form controls (inflections, a capital, an en dash), 6 class-crossing controls, 7 runQualityChain runs and 4 scoreProse runs; the ${classes.length} classes with a row are ${classes.join(', ')}, the classes with none are baseball, basketball, golf, tennis and every unclassified label (asserted "no row").`);
console.log('stock exposure, constants read by SQL on the first occurrence in each row, 2026-12-19, APPROXIMATE and not recomputed here:');
console.log('  soccer (17 labels named in the query, 1461 game_live + 1800 game_recap rows): `hold*` before `N-N draw`: 3 game_live + 1 game_recap, all four read as live-state sentences');
console.log('  football (CFB + NFL, 1192 game_live + 803 game_recap rows): `finished` + a home/road/conference record: 1 row (a game_recap, L-019, where `beat Navy 27-24` still reads)');
console.log('  hockey (NHL, 640 game_live + 1001 game_recap rows): `past` + score + a clock: 4 game_live (3 match the shipped pattern; the 4th is "through three periods"), 0 game_recap');
console.log('COUNTED SEPARATELY (not part of this check): the stock read of 2026-12-19, outbox/finish-table-stock-scan-2026-12-19.mjs, found the shipped regexes fire on 8 of 10246 stored rows, all 8 already in the ledger. NOT BUILT: the earlier-game marker (L-017, L-018).');
console.log(fail ? `\n${fail} failed` : `\nok ${passed} assertions`);
if (!fail) console.log('PASS: the table hides the three live-score and record phrases it has evidence for, only in their classes, and leaves every other sentence and class as it was.');
process.exit(fail ? 1 : 0);
