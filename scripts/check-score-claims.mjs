#!/usr/bin/env node
/**
 * check-score-claims.mjs — layer 2d-score reads a hyphenated pair as a claim about THIS game's final score only when it is one
 * (CC-CMD-2026-06-24-layer-2d-score.md, "DESIGN CHANGE 2026-12-29"; owner, 2026-12-29: "Build option 2. Design change approved").
 *
 *   S1  the original case still fires: Colombia 1-0 Congo DR, a draft saying "2-3 result"
 *   S2  a three-digit final can be seen (the old pattern was \d{1,2}): a wrong 105-95 fires against 113-92, the right one does not, both orders and both dashes
 *   S3  the game's own score never fires, in either order, with a hyphen or an en-dash, at one, two and three digits
 *   S4  every named non-final shape (SCORE_NON_FINAL) is kept out, by its own name, on a sentence of that shape; an exemption without an example is red
 *   S5  the lookalikes of those shapes stay claims: a result noun after "a 4-1 Brewers", "fell 132-129 to", "a 2-1 road victory", "lost 3-2 at home", "to lead a
 *       117-113 victory", "beat Arizona 36-30 this season", a wrong 105-95 beside a 34-19 quarter score
 *   S6  the reading of a sentence: the result word must be within SCORE_WINDOW words and in the SAME sentence ("St." is not a sentence end), "closed out" is a
 *       result and "closed as a favorite" is not, "final" counts only beside the pair, and no result word means no claim
 *   S7  a side of a pair is a score when it is a bare "0" or does not start with "0" (owner, 2026-12-29: "We want correct scores however it gets done"): a wrong
 *       "2-0" or "0-0" fires, the right one does not, and a date half ("06-24") or a season span (1998-99) is still not a score
 *   S8  the chain, driven by a stub proxy: a wrong final fires 2d-score once and the retry prompt carries the real result; records, quarter scores and series
 *       leads, each written BESIDE a result word so their exemption is what keeps them out, fire nothing
 *   S9  real sentences from stored briefs, with the final each was stored against: the four real contradictions are flagged and the non-final sentences are not;
 *       then real sentences whose final was changed on purpose, to show the vocabulary reads them (a shutout, a masterclass, a draw header)
 *   S10 the layer calls scoreContradictions and no longer holds the two-digit pattern
 *   S11 deploy.yml and guards.yml both hold ONE step that runs exactly this check and its mutants under `if: always()`
 *   S12 the cut (owner, 2026-12-29: "We want correct scores; however it gets done"): a sentence that still claims a wrong final after the retry is cut, nothing else
 *       is, what is left reads whole, cutting it again changes nothing, a brief that would be left with nothing is kept and says so, and it runs with no retry slot
 *   S13 which games switch the layer on: both scores whole numbers of at most three digits, as numbers or numeric strings; null, NaN, "" and "n/a" leave it off
 *   S14 cost: one pair costs the same however long its sentence is, and the pathological inputs the reviewers found finish inside a budget
 *   S15 the tables: every result word, every result noun, every abbreviation and every quote or closer the sentence splitter knows is pinned by a sentence that fails without it
 *
 * NOT claimed: that a WRONG final is written in the same sentence shapes as a right one (the recall proxy in outbox/score-claims-replay-2026-12-29.out is
 * built on that); that the layer fires in production at the rate the replay shows (no layers_fired column); or that the pairs the replay still flags are all
 * errors (see its output: some are real contradictions, some are earlier games' scores, some are shapes the rule does not name). Now that a flagged sentence
 * is CUT, a pair the rule misreads costs a true sentence; the replay prints how many briefs that is.
 *
 * Usage:
 *   node scripts/check-score-claims.mjs
 *   node scripts/check-score-claims.mjs --mutate     every row broken on purpose; each break must turn the row it targets red, by its own assertion (Rule 90)
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync, mkdtempSync, rmSync } from 'node:fs';
import { runChild, scoreClaimsVerdict, dumpProcess } from './child-verdict.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

const HERE = fileURLToPath(import.meta.url);
const SRC_DIR = fileURLToPath(new URL('../src/', import.meta.url));
const WF_DIR = fileURLToPath(new URL('../.github/workflows/', import.meta.url));
const MODULE_PATH = process.env.SCORE_CLAIMS_MODULE || path.join(SRC_DIR, 'journalism-quality.js');
const DEPLOY_YML = process.env.SCORE_CLAIMS_DEPLOY_YML || path.join(WF_DIR, 'deploy.yml');
const GUARDS_YML = process.env.SCORE_CLAIMS_GUARDS_YML || path.join(WF_DIR, 'guards.yml');
const EXPECTED_ROWS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S12', 'S13', 'S14', 'S15'];

const M = await import(pathToFileURL(MODULE_PATH).href);
const moduleSource = readFileSync(MODULE_PATH, 'utf8');

const rows = [];
// Every assertion in a row runs: `t` records a failure and goes on, so an assertion cannot be hidden behind one that failed first (a mutant
// must be shown to turn the assertion it was written for red, and a row that stops at its first failure cannot show that for the later ones).
let softFails = [];
const t = (fn) => { try { fn(); } catch (err) { softFails.push(err?.message || String(err)); } };
const check = async (id, desc, fn) => {
  softFails = [];
  try {
    await fn();
    if (softFails.length) throw new Error(softFails.join('\n  '));
    rows.push({ id, desc, ok: true });
  } catch (err) { rows.push({ id, desc, ok: false, error: err?.message || String(err) }); }
};
const flags = (text, hs, as_) => M.scoreContradictions(text, { homeScore: hs, awayScore: as_ });
const verdict = (sentence, pair, nth = 0) => {
  let i = -1; for (let k = 0; k <= nth; k++) i = sentence.indexOf(pair, i + 1);
  assert.ok(i >= 0, `fixture error: "${pair}" is not in "${sentence}"`);
  const [l, r] = pair.split(/[–-]/);
  return M.classifyScorePair(sentence, i, pair.length, { l: +l, r: +r });
};

// ── S1 ──
await check('S1', 'the original case: "2-3 result" against 1-0', () => {
  t(() => assert.deepEqual(flags('A tense match ended with a 2-3 result for Colombia.', 1, 0), ['2-3'], 'S1 original case: "2-3 result" against a 1-0 final must fire'));
  t(() => assert.deepEqual(flags('Colombia won 1-0 and the 2-3 result never happened.', 1, 0), ['2-3'], 'S1 original case: the right score beside a wrong one must still leave the wrong one'));
});

// ── S2 ──
await check('S2', 'a three-digit final is visible, in both orders and with either dash', () => {
  t(() => assert.deepEqual(flags('The Bucks closed out the Magic 105-95 at Fiserv Forum.', 113, 92), ['105-95'], 'S2 three-digit: a wrong 105-95 must fire against 113-92'));
  t(() => assert.deepEqual(flags('The Bucks closed out the Magic 105–95 at Fiserv Forum.', 113, 92), ['105-95'], 'S2 three-digit: the en-dash form of a wrong score must fire, normalised to a hyphen'));
  t(() => assert.deepEqual(flags('The Bucks closed out the Magic 113-92 at Fiserv Forum.', 113, 92), [], 'S2 three-digit: the right 113-92 must not fire'));
  t(() => assert.deepEqual(flags('The Bucks closed out the Magic 92-113 at Fiserv Forum.', 113, 92), [], 'S2 three-digit: the right score in the other order must not fire'));
  t(() => assert.deepEqual(flags('The Bucks closed out the Magic 113–92 at Fiserv Forum.', 113, 92), [], 'S2 three-digit: the right score with an en-dash must not fire'));
});

// ── S3 ──
await check('S3', 'the game\'s own score never fires', () => {
  for (const [hs, as_] of [[5, 2], [2, 1], [113, 92], [21, 17]]) {
    for (const text of [`The home side won ${hs}-${as_} tonight.`, `The home side won ${as_}-${hs} tonight.`, `The home side won ${hs}–${as_} tonight.`, `The home side won ${as_}–${hs} tonight.`]) {
      t(() => assert.deepEqual(flags(text, hs, as_), [], `S3 own score: "${text}" is the game's own result and must not fire`));
    }
  }
  t(() => assert.deepEqual(flags('The home side won 3-1 tonight.', 2, 1), ['3-1'], 'S3 own score: a wrong 3-1 against 2-1 must fire'));
  t(() => assert.deepEqual(flags('The home side won 1-2 tonight after 2-1.', 2, 1), [], 'S3 own score: the reversed own score must not fire'));
});

// ── S4: one example per named shape ──
const EXAMPLES = [
  ['three-part',          'The hosts improved to 4-1-0 this season, while Omonia fell to 2-0-3 this season.', '4-1'],
  ['three-part',          'Omonia fell to 22–10–4 this season.', '22–10'],
  ['parenthesised',       'Zack Wheeler (14-5, 3.00 ERA this season) outdueled Nick Martinez.', '14-5'],
  ['season-after',        'Natasha Cloud paced Chicago with 17 points tonight in the 12-20 season loss.', '12-20'],
  ['record-after',        'Getafe\'s 2-1 record this season held up against Ajax\'s 3-0 start.', '2-1'],
  ['record-after-weak',   'Golden State fell to 14-13 overall and 4-11 on the road, while Indiana improved to 12-15 at home with a 7-7 record there.', '4-11'],
  ['team-record',         'Garrett Wilson recorded 126 receiving yards and 1 touchdown this game to help the 7-9 Jets defeat the 8-8 Patriots.', '7-9'],
  ['record-before',       'Boston finished this season at 4-7.', '4-7'],
  ['record-to',           'Tropicana Field’s indoor conditions hosted an 8-2 Mariners win, moving Seattle to 48-49 and Tampa Bay to 56-38 this season.', '48-49'],
  ['penalties/aggregate', 'Connor Conn-Clarke scored 3 goals tonight at Home Park, but Peterborough United required a 4-2 penalty shootout victory to advance past Plymouth Argyle after a 3-3 draw tonight.', '4-2'],
  ['penalties/aggregate', 'Getafe secured a 4-3 aggregate victory after winning the first leg.', '4-3'],
  ['series',              'Atlanta evened the WNBA Finals at 1-1 with a 79-65 victory at Chase Center.', '1-1'],
  ['series',              'After a 105-95 Game 1 win, a 105-104 Game 2 nail-biter, and an 111-115 Game 3 loss, New York is one win from a title.', '105-95'],
  ['period',              'Orlando dominated the third quarter 34-19 to secure a 113-92 win over Milwaukee at the Kia Center.', '34-19'],
  ['period',              'Cleveland blanked Atlanta 7-0 through Q1 behind two early touchdowns.', '7-0'],
  ['period',              'Cleveland won Q1 32-20 behind two early touchdowns.', '32-20'],
  ['lead/run-after',      'Phoenix holds a narrow 40-39 lead over Los Angeles with 2:56 remaining in the second quarter at the Galen Center.', '40-39'],
  ['running',             'Morocco leads Haiti 4-2 in the 90th minute at Mercedes-Benz Stadium.', '4-2'],
  ['deficit',             'Spurs closed as -185 favorites, justifying the market confidence by overcoming a 0-1 scoreline.', '0-1'],
  ['deficit',             'Seattle rallied from a 3-0 hole to win at home.', '3-0'],
  ['comparison',          'Boston outrebounded Atlanta 56-42 tonight.', '56-42'],
  ['comparison',          'The second period proved decisive as San Antonio outscored Atlanta 37-22 in this game.', '37-22'],
  ['date',                'The Blue Jackets won on 12-27 at home.', '12-27'],
  ['statline',            'Taylor Walls contributed to the win with a 3-4 night, scoring 3 runs.', '3-4'],
  ['statline',            'Josh Lowe finished 1-2 tonight.', '1-2'],
  // the review of 2026-12-29: a team that starts with a digit, "to finish 12-10", a batting line after "finishing"
  ['team-record',         'Joel Embiid recorded 27 points and 8 rebounds tonight, while LeBron James added 7 assists for the 1-3 76ers in the loss.', '1-3'],
  ['record-before',       'The loss helped the club to finish 12-10 after a slow start to the year.', '12-10'],
  ['statline',            'Cal Raleigh paced Seattle in the loss, finishing 2-3 with a solo home run and one RBI.', '2-3'],
];
await check('S4', 'every named non-final shape is kept out by its own name', () => {
  const names = M.SCORE_NON_FINAL_NAMES;
  assert.ok(Array.isArray(names) && names.length > 0, 'S4 exemption: SCORE_NON_FINAL_NAMES must list the named shapes');
  const missing = names.filter((n) => !EXAMPLES.some(([ex]) => ex === n));
  t(() => assert.deepEqual(missing, [], `S4 exemption: these named shapes have no example in this check: ${missing.join(', ')}`));
  const unknown = [...new Set(EXAMPLES.map(([ex]) => ex))].filter((n) => !names.includes(n));
  t(() => assert.deepEqual(unknown, [], `S4 exemption: examples for shapes the layer no longer names: ${unknown.join(', ')}`));
  for (const [ex, sentence, pair] of EXAMPLES) {
    t(() => {
      const v = verdict(sentence, pair);
      assert.equal(v.ex, ex, `S4 exemption "${ex}": "${pair}" in "${sentence}" must be kept out as "${ex}", got ${JSON.stringify(v)}`);
    });
    // The same sentence through the real function: scoreContradictions hands the pair's two numbers to the reading (the "date" shape needs them) and must not flag it.
    t(() => assert.ok(!flags(sentence, 1, 0).includes(pair.replace(/[–-]/, '-')), `S4 hand-over "${ex}": scoreContradictions must not flag "${pair}" in "${sentence}"`));
  }
  console.log(`  S4 coverage: ${new Set(EXAMPLES.map(([ex]) => ex)).size} of ${names.length} named shapes have an example (${names.join(', ')}); ${EXAMPLES.length} examples`);
});

// ── S5 ──
const LOOKALIKES = [
  ['a result noun after a team name is a score, not a record', 'Citizens Bank Park hosted a 4-1 Brewers victory as Brice Turang hit a home run.', 5, 2, ['4-1']],
  ['"fell 132-129 to" is a loss, not "fell to 5-3"', 'Giannis scored 50 points tonight, but the Bucks fell 132-129 to the 76ers at Xfinity Mobile Arena.', 120, 110, ['132-129']],
  ['"a 2-1 road victory" is not a road record', 'Charlotte secured a 2-1 road victory against CF Montréal at Stade Saputo.', 3, 0, ['2-1']],
  ['"lost 3-2 at home" is not a home record', 'Chicago lost 3-2 at home on Saturday night.', 4, 1, ['3-2']],
  ['"to lead a 117-113 victory": lead is a verb here', 'Luka Doncic tallied 27 points and 8 assists tonight to lead a 117-113 road victory over the Thunder at Paycom Center.', 110, 100, ['117-113']],
  ['"beat Arizona 36-30 this season" is a result before "this season"', 'Dallas erased a 6-point deficit in 34 seconds to beat Arizona 36-30 this season, improving to 3-0.', 20, 10, ['36-30']],
  ['a wrong final beside a quarter score keeps only the wrong final', 'Orlando dominated the third quarter 34-19 to secure a 105-95 win over Milwaukee at the Kia Center.', 113, 92, ['105-95']],
  ['a wrong final beside a deficit keeps only the wrong final', 'The Bengals flipped a 20-17 deficit into a 30-20 win at Paycor Stadium.', 30, 21, ['30-20']],
  ['"overcame Miami to win 110-104" is a result, not a deficit: the pair is not right after the verb', 'Boston overcame Miami to win 110-104 at home.', 100, 90, ['110-104']],
  ['a deficit beside a wrong final keeps only the wrong final', 'Seattle rallied from a 3-0 hole to win 4-3 at home.', 5, 3, ['4-3']],
  ['"won Game 3, 105-99" is a claim; "Game 3," is not a series cue', 'The Knicks won Game 3, 105-99, at the Garden.', 108, 99, ['105-99']],
  ['"Game 3, 105-95 final": a comma after the game number ends the series cue, and "final" beside the pair is the claim', 'Milwaukee Game 3, 105-95 final at Fiserv Forum.', 113, 92, ['105-95']],
  ['"the 105-95 Bucks victory" is a score: a result noun after a team name is not a team record', 'Milwaukee celebrated the 105-95 Bucks victory over Orlando.', 113, 92, ['105-95']],
  ['"fell to a 105-95 defeat" is a score, not a record', 'Milwaukee fell to a 105-95 defeat at home.', 113, 92, ['105-95']],
  ['"cruised to 105-95 over Orlando" is a score: a result word right before "to" is not a record', 'Milwaukee cruised to 105-95 over Orlando.', 113, 92, ['105-95']],
  ['"beat the Los Angeles Lakers 105-99": a result word before a long team name', 'Milwaukee beat the Los Angeles Lakers 105-99 tonight.', 113, 92, ['105-99']],
  ['"took down Orlando 105-95" is a result, not a deficit: "down" after "took" is not a running score', 'Milwaukee won, took down Orlando 105-95 tonight.', 113, 92, ['105-95']],
  ['"outscoring Orlando 105-95" with no part of the game named is a result', 'Milwaukee won, outscoring Orlando 105-95 at Fiserv Forum.', 113, 92, ['105-95']],
  ['"advanced to the WNBA Finals with a 101-98 victory": the round name does not hide a result noun', 'Atlanta advanced to the WNBA Finals with a 101-98 victory tonight.', 113, 92, ['101-98']],
  ['"beat Dallas 3-2 in a shootout" is a result: only penalties and aggregates are the shootout shape', 'Chicago beat Dallas 3-2 in a shootout tonight.', 4, 1, ['3-2']],
  ['"with a late penalty" is not a penalty shootout', 'Chicago beat Dallas 3-2 with a late penalty tonight.', 4, 1, ['3-2']],
  ['"at Q2 Stadium" is a venue, not a quarter marker', 'Portland beat Austin 2-0 at Q2 Stadium tonight.', 3, 1, ['2-0']],
  ['"won Game 3 105-95" is a result: a game number before the pair does not make it a series score', 'Milwaukee won Game 3 105-95 at Fiserv Forum.', 113, 92, ['105-95']],
  ['"won 105-95 in the series opener" is a result: "series" after a result word does not hide it', 'Milwaukee won 105-95 in the series opener at Fiserv Forum.', 113, 92, ['105-95']],
  ['"won 105-95 across all four quarters" is a result, not a quarter score', 'Milwaukee won 105-95 across all four quarters at Fiserv Forum.', 113, 92, ['105-95']],
  ['"in the fourth quarter, beating Orlando 105-95" is a result: a result word right before the pair beats the quarter', 'Milwaukee pulled away in the fourth quarter, beating Orlando 105-95 at Fiserv Forum.', 113, 92, ['105-95']],
  ['"a 105-95 season-opening game" is a score: a hyphen after "season" makes it another word', 'Milwaukee won a 105-95 season-opening game at Fiserv Forum.', 113, 92, ['105-95']],
  ['"a 105-95 record-setting night" is a score: a hyphen after "record" makes it another word', 'Milwaukee won a 105-95 record-setting night at Fiserv Forum.', 113, 92, ['105-95']],
  // the review of 2026-12-29: the length of the game, a streak and a verb are not a part of the game or a lead
  ['"beat Atlanta 7-6 in 11 innings" is a result: a number before "innings" is the length of the game', 'Boston beat Atlanta 7-6 in 11 innings at Fenway Park.', 8, 5, ['7-6']],
  ['"beat Atlanta 7-6 in extra innings" is a result: "extra" before "innings" is the length of the game', 'Boston beat Atlanta 7-6 in extra innings at Fenway Park.', 8, 5, ['7-6']],
  ['"an extra-inning 7-6 victory" is a result: "extra-inning" before the pair is the length of the game', 'Boston took an extra-inning 7-6 victory over Atlanta at Fenway Park.', 8, 5, ['7-6']],
  ['"its third straight 105-99 win" is a result: "third" after "straight" is a streak, not a quarter', 'Milwaukee beat Orlando for its third straight 105-99 win at Fiserv Forum.', 110, 100, ['105-99']],
  ['"and lead the Premier League" is a verb, not a 2-1 lead', 'Arsenal won 2-1 and lead the Premier League by four points tonight.', 3, 0, ['2-1']],
  ['"a 12-4 lead in the first quarter" is still a lead, with the noun', 'Milwaukee took a 12-4 lead in the first quarter on Friday night.', 110, 100, []],
];
await check('S5', 'the lookalikes of the named shapes stay claims', () => {
  for (const [what, text, hs, as_, want] of LOOKALIKES) t(() => assert.deepEqual(flags(text, hs, as_), want, `S5 lookalike: ${what}: "${text}" against ${hs}-${as_}`));
});

// ── S6 ──
// Words added with the bare-zero change, each seen beside an own score in the stored briefs (outbox/score-claims-replay-2026-12-29.out); one example each, against a 2-1 final.
const ADDED_VOCAB = [
  ['shut out',     'Washington shut out Toronto 3-0 at Scotiabank Arena tonight.', '3-0'],
  ['shuts out',    'Ottawa shuts out Tampa Bay 4-0 tonight.', '4-0'],
  ['shutting out', 'Dallas is shutting out Miami 4-0 tonight.', '4-0'],
  ['blanking',     'Dallas blanking Miami 4-0 at home.', '4-0'],
  ['blanks',       'Dallas blanks Miami 4-0 at home.', '4-0'],
  ['dispatching',  'Spain dispatching Peru 4-0 at home.', '4-0'],
  ['dispatched',   'Spain dispatched Peru 4-0 at home.', '4-0'],
  ['dispatches',   'Spain dispatches Peru 4-0 at home.', '4-0'],
  ['masterclass',  'Spain delivered a clinical 4-0 masterclass at home.', '4-0'],
  ['romp',         'Spain enjoyed a 4-0 romp at home.', '4-0'],
  ['exit',         'Peru suffered a 0-4 exit at home.', '0-4'],
  ['full time',    'The score at Full Time was 4-0 in Madrid.', '4-0'],
  // the eight added after the review of 2026-12-29: each read own pairs in the stored briefs and flagged none of 6,359 others
  ['outlasting',   'Peru outlasting Chile 4-0 at home.', '4-0'],
  ['stunned',      'Peru stunned Chile 4-0 at home.', '4-0'],
  ['throttled',    'Peru throttled Chile 4-0 at home.', '4-0'],
  ['thrashing',    'Peru thrashing Chile 4-0 at home.', '4-0'],
  ['shocker',      'Peru pulled off a 4-0 shocker at home.', '4-0'],
  ['dominating',   'Peru dominating Chile 4-0 at home.', '4-0'],
  ['handed',       'Peru handed Chile a 4-0 reminder at home.', '4-0'],
  ['settled',      'Peru settled it 4-0 at home.', '4-0'],
];
await check('S6', 'how a sentence is read: window, sentence, abbreviation, "closed", "final", no result word', () => {
  t(() => assert.deepEqual(flags('Orlando won the game in a building that was loud and the crowd chanted 12-14 for a while.', 100, 90), [], 'S6 window: a result word beyond the window must not make a claim'));
  t(() => assert.deepEqual(flags('Orlando won 12-14 in a building that was loud and the crowd chanted for a while.', 100, 90), ['12-14'], 'S6 window: a result word within the window makes the claim'));
  t(() => assert.deepEqual(flags('Orlando won. The bench chanted 12-14 for a while.', 100, 90), [], 'S6 sentence: a result word in the previous sentence must not make a claim'));
  t(() => assert.deepEqual(flags('Seattle beat St. Louis 3-2 tonight.', 4, 1), ['3-2'], 'S6 abbreviation: "St." is not a sentence end'));
  t(() => assert.deepEqual(flags('George Springer finished 2-3 for Toronto, which closed as a -156 home favorite.', 1, 7), [], 'S6 closed: "closed as a favorite" is not a result'));
  t(() => assert.deepEqual(flags('The Nets closed out the Sixers 115-106 at Barclays.', 120, 110), ['115-106'], 'S6 closed: "closed out" is a result'));
  t(() => assert.deepEqual(flags('Dallas held off Miami 111-108 at home.', 100, 90), ['111-108'], 'S6 held: "held off" is a result'));
  t(() => assert.deepEqual(flags('Dallas held the 12-14 edge in shots on the night.', 100, 90), [], 'S6 held: "held the 12-14 edge" is not a result'));
  for (const [word, sentence, pair] of ADDED_VOCAB) t(() => assert.deepEqual(flags(sentence, 2, 1), [pair], `S6 vocabulary "${word}": "${sentence}" against 2-1 must read ${pair} as a final-score claim`));
  t(() => assert.deepEqual(flags('Ohio State shut it off at 12-14 in free throws.', 100, 90), [], 'S6 shut: "shut it off" is not "shut out"'));
  t(() => assert.deepEqual(flags('The Mets shut them out 4-0 tonight.', 2, 1), ['4-0'], 'S6 shut: "shut them out" is a result (a pronoun may sit between)'));
  t(() => assert.deepEqual(flags('The sides swapped 12-12 in the final minutes of the second half.', 100, 90), [], 'S6 final: "the final minutes" is not a result'));
  t(() => assert.deepEqual(flags('Rays @ Phillies · Final · 7-3 Zack Wheeler pitched well.', 4, 3), ['7-3'], 'S6 final: "Final · 7-3" beside the pair is a result'));
  t(() => assert.deepEqual(flags('He took 12-14 shots on the night.', 100, 90), [], 'S6 no result word: a pair with no result word near it is not a claim'));
  // the window, pinned from both sides: the fourth word before the pair counts, the fifth does not
  t(() => assert.deepEqual(flags('Orlando beat all of them 105-95.', 113, 92), ['105-95'], 'S6 window: a result word four words before the pair is in the window'));
  t(() => assert.deepEqual(flags('Orlando beat all of them again 105-95.', 113, 92), [], 'S6 window: a result word five words before the pair is out of it'));
  t(() => assert.deepEqual(flags('A 105-95 final at Fiserv Forum tonight.', 113, 92), ['105-95'], 'S6 final: "a 105-95 final" beside the pair after it is a result'));
  t(() => assert.deepEqual(flags('Milwaukee beat Orlando’s tall bench 105-95.', 113, 92), ['105-95'], 'S6 window: a curly apostrophe does not split a word, so "Orlando’s" is one of the four'));
  // the sentence: "!", "?", a closing quote and a digit each end one; an abbreviation with dots and an initial do not
  t(() => assert.deepEqual(flags('Orlando won! The bench chanted 12-14 for a while.', 100, 90), [], 'S6 sentence: "!" ends a sentence'));
  t(() => assert.deepEqual(flags('Did Orlando win? The bench chanted 12-14 for a while.', 100, 90), [], 'S6 sentence: "?" ends a sentence'));
  t(() => assert.deepEqual(flags('He said "Orlando won." The bench chanted 12-14 for a while.', 100, 90), [], 'S6 sentence: a closing quote after the stop still ends it'));
  t(() => assert.deepEqual(flags('Orlando won. 12-14 was the chant.', 100, 90), [], 'S6 sentence: a sentence may open with a digit'));
  t(() => assert.deepEqual(flags('Orlando won\nThe bench chanted 12-14 for a while.', 100, 90), [], 'S6 sentence: a line break ends a sentence'));
  // a headline score line is a claim without a result word, and only when it is a line of two teams around the pair
  t(() => assert.deepEqual(flags('Colchester 2–1 Port Vale | EFL League Two', 3, 0), ['2-1'], 'S6 headline: "Colchester 2–1 Port Vale | EFL League Two" is a score line'));
  t(() => assert.deepEqual(flags('Colchester 2–1 Port Vale | EFL League Two', 2, 1), [], 'S6 headline: the right score line is not flagged'));
  t(() => assert.deepEqual(flags('Seattle 4-1 Portland tonight at home.', 3, 0), [], 'S6 headline: a prose sentence that opens with two teams is not a score line'));
  t(() => assert.deepEqual(flags('Rockets @ Bulls · Final · 107-115\nGiannis scored 31 points.', 100, 90), ['107-115'], 'S6 headline: "Final · 107-115" on a line of its own is a claim'));
  t(() => assert.deepEqual(flags('Seattle beat D.C. United 3-2 tonight.', 4, 1), ['3-2'], 'S6 abbreviation: "D.C." is not a sentence end'));
  t(() => assert.deepEqual(flags('Smith beat J. Jones 3-2 tonight.', 4, 1), ['3-2'], 'S6 abbreviation: an initial is not a sentence end'));
  t(() => assert.deepEqual(flags('Seattle beat d.c. United 3-2 tonight.', 4, 1), ['3-2'], 'S6 abbreviation: "d.c." in lowercase is not a sentence end (the table, not the initials)'));
  t(() => assert.deepEqual(flags('Smith won in St. Louis 3-2 tonight.', 4, 1), ['3-2'], 'S6 abbreviation: "St." is not a sentence end, in the middle of a sentence either'));
  // the review of 2026-12-29: closing brackets and markdown stars after the stop, a star that opens the next sentence, initials with dots
  t(() => assert.deepEqual(flags('Orlando won (the Bucks lost.) The bench chanted 12-14 for a while.', 100, 90), [], 'S6 sentence: a closing bracket after the stop still ends it'));
  t(() => assert.deepEqual(flags('Orlando **won.** The bench chanted 12-14 for a while.', 100, 90), [], 'S6 sentence: markdown stars after the stop still end it'));
  t(() => assert.deepEqual(flags('Orlando won. **The bench chanted 12-14 for a while.**', 100, 90), [], 'S6 sentence: a sentence may open with a markdown star'));
  t(() => assert.deepEqual(flags('Orlando beat C.J. McCollum 105-95 tonight.', 113, 92), ['105-95'], 'S6 abbreviation: initials with dots ("C.J.") are not a sentence end'));
  t(() => assert.deepEqual(M.scoreSentenceSpans('Orlando won **105-95.** The bench chanted for a while.').map((x) => [x.s, x.e]), [[0, 23], [24, 54]], 'S6 sentence: the span of a sentence takes the stars that close it'));
  // a headline score line, loosened: an ampersand, a name that starts with a digit, a particle
  t(() => assert.deepEqual(flags('Brighton & Hove Albion 2-1 Crystal Palace | Premier League', 3, 0), ['2-1'], 'S6 headline: an ampersand in a team name'));
  t(() => assert.deepEqual(flags('76ers 105-95 Celtics | NBA', 113, 92), ['105-95'], 'S6 headline: a team that starts with a digit'));
  t(() => assert.deepEqual(flags('Real Madrid 2-1 Alavés de Vitoria | La Liga', 3, 0), ['2-1'], 'S6 headline: a particle in a team name'));
});

// ── S7 ──
await check('S7', 'a bare 0 side is a score; a date half or a season span is not', () => {
  t(() => assert.deepEqual(flags('Colombia won 2-0 on Sunday.', 1, 0), ['2-0'], 'S7 bare zero side: a wrong 2-0 against a 1-0 final must fire'));
  t(() => assert.deepEqual(flags('Colombia won 1-0 on Sunday.', 1, 0), [], 'S7 bare zero side: the right 1-0 must not fire'));
  t(() => assert.deepEqual(flags('Colombia won 0-1 on Sunday.', 1, 0), [], 'S7 bare zero side: the right score in the other order must not fire'));
  t(() => assert.deepEqual(flags('Colombia and Peru played to a 0-0 draw.', 1, 0), ['0-0'], 'S7 bare zero side: a wrong 0-0 against a 1-0 final must fire'));
  t(() => assert.deepEqual(flags('Colombia and Peru played to a 0-0 draw.', 0, 0), [], 'S7 bare zero side: the right 0-0 must not fire'));
  t(() => assert.deepEqual(flags('Peru lost 0-2 at home.', 1, 0), ['0-2'], 'S7 bare zero side: a wrong 0-2 against a 1-0 final must fire'));
  t(() => assert.deepEqual(flags('Colombia won 2–0 on Sunday.', 1, 0), ['2-0'], 'S7 bare zero side: the en-dash form fires, normalised to a hyphen'));
  t(() => assert.deepEqual(flags('The Reds won the 06-24 game at home.', 3, 2), [], 'S7 date-like: 06-24 is a date, not a score'));
  t(() => assert.deepEqual(flags('The Reds won the 12-05 game at home.', 3, 2), [], 'S7 date-like: 12-05 is a date, not a score'));
  t(() => assert.deepEqual(flags('The 1998-99 Bucks won the opener.', 100, 90), [], 'S7 season span: 1998-99 is not a pair (the pattern starts at a word boundary)'));
});

// ── S8: the chain ──
await check('S8', 'runQualityChain: a wrong final fires 2d-score once; records, quarters and series leads fire nothing; no scores, layer off', async () => {
  const game = { home: 'Bucks', away: 'Magic', homeScore: 113, awayScore: 92 };
  const REWRITE = 'Milwaukee controlled the pace from the opening minutes and finished the night with a 113-92 win over the Magic at Fiserv Forum, which was the real result.';
  const drive = async (draft, g) => {
    const calls = [];
    const res = await M.runQualityChain('BASE PROMPT', draft, async (p) => {
      calls.push(p);
      if (p.includes('SCORE CONTRADICTION')) return REWRITE;
      if (/respond with exactly this three-line format/i.test(p) || /\bPASS\b/.test(p)) return 'PASS';
      return REWRITE;
    }, { game: g });
    return { res, calls, sc: calls.filter((c) => c.includes('SCORE CONTRADICTION')) };
  };
  const wrong = await drive('Milwaukee closed out the Magic 105-95 at Fiserv Forum after a steady night where the Bucks controlled the pace from the opening minutes.', game);
  t(() => assert.ok(wrong.res.layers_fired.includes('2d-score'), `S8 chain: a wrong final must fire 2d-score, layers_fired ${JSON.stringify(wrong.res.layers_fired)}`));
  t(() => assert.equal(wrong.sc.length, 1, `S8 chain: exactly one SCORE CONTRADICTION call, got ${wrong.sc.length}`));
  t(() => assert.ok(wrong.sc[0]?.includes('Your draft contains "105-95"') && wrong.sc[0]?.includes('Bucks 113-92 Magic'), 'S8 chain: the retry prompt names the wrong score and the real result'));
  t(() => assert.equal(wrong.res.text, REWRITE, 'S8 chain: the retried text replaces the draft'));
  t(() => assert.equal(wrong.sc[0], 'BASE PROMPT\n\nSCORE CONTRADICTION: Your draft contains "105-95" but the actual result is Bucks 113-92 Magic. Remove all incorrect scores. Use only the real result in your rewrite.', 'S8 chain: the retry prompt is the base prompt, a blank line, then the correction in full'));
  const unnamed = await drive('Milwaukee closed out the Magic 105-95 at Fiserv Forum after a steady night where the Bucks controlled the pace from the opening minutes.', { homeScore: 113, awayScore: 92 });
  t(() => assert.ok(unnamed.sc[0]?.includes('the actual result is home team 113-92 away team.'), 'S8 chain: a game without team names says "home team" and "away team"'));
  // the retry is used only when it is longer than 30 characters, and it is trimmed
  const retryWith = async (retry) => M.runQualityChain('BASE PROMPT', 'Milwaukee closed out the Magic 105-95 at Fiserv Forum after a steady night where the Bucks controlled the pace from the opening minutes.',
    async (p) => (/respond with exactly this three-line format|\bPASS\b/i.test(p) && !p.includes('SCORE CONTRADICTION') ? 'PASS' : retry), { game });
  const r30 = await retryWith('Milwaukee won 113-92 tonight....'.slice(0, 30)), r31 = await retryWith('Milwaukee won 113-92 tonight....'.slice(0, 31));
  t(() => assert.equal(r31.layers_fired.includes('2d-score'), true, 'S8 retry: a 31-character retry is used'));
  t(() => assert.equal(r30.layers_fired.includes('2d-score'), false, 'S8 retry: a 30-character retry is not used'));
  const rShort = await retryWith('Sorry.');
  t(() => assert.equal(rShort.layers_fired.includes('2d-score'), false, 'S8 retry: a degenerate retry does not replace the draft'));
  const rPad = await retryWith('   ' + REWRITE + '   ');
  t(() => assert.equal(rPad.text, REWRITE, 'S8 retry: the retry is trimmed'));
  // each quiet draft holds a result word BESIDE the pair that is not a final, so it is the exemption, not the missing result word, that keeps the pair out
  for (const [what, draft] of [
    ['a record beside a result word', 'Milwaukee won 113-92 tonight, improving to 15-9 on the season after a night where the Bucks controlled the pace from the opening minutes.'],
    ['a quarter score beside a result word', 'Milwaukee won the third quarter 34-19 at Fiserv Forum and beat Orlando 113-92 after a night where the Bucks controlled the pace from the opening minutes.'],
    ['a series lead beside a result word', 'Milwaukee beat Orlando 113-92 tonight and now leads the series 3-1 after a night where the Bucks controlled the pace from the opening minutes.'],
  ]) {
    const quiet = await drive(draft, game);
    t(() => assert.ok(!quiet.res.layers_fired.includes('2d-score'), `S8 chain: ${what} must not fire 2d-score, layers_fired ${JSON.stringify(quiet.res.layers_fired)}`));
    t(() => assert.equal(quiet.sc.length, 0, `S8 chain: ${what} must make no SCORE CONTRADICTION call`));
  }
  // the retry spends one retry and is not asked for twice
  t(() => assert.equal(wrong.res.retries, 1, `S8 chain: one wrong final is one retry, got ${wrong.res.retries}`));
});

// ── S9: real sentences ──
const REAL = [
  // [stored brief id, sentence, home score, away score, pairs the layer must flag]
  ['game_recap_cfb_401866447', 'Ball State improved to 3-5 this season by defeating Sacramento State 17-17 at Scheumann Stadium.', 34, 17, ['17-17']],
  ['game_recap_nba_401909088', 'Ausar Thompson grabbed 11 rebounds tonight during this 116-110 finish, which featured 3 shots blocked tonight.', 121, 113, ['116-110']],
  ['game_recap_nfl_401873133', 'Green Bay improved to 8-6 this season by defeating the 1-13 Dolphins 28-7 at Lambeau Field.', 28, 7, []],
  ['game_recap_nfl_401873151', 'Garrett Wilson recorded 126 receiving yards and 1 touchdown this game to help the 7-9 Jets defeat the 8-8 Patriots.', 34, 0, []],
  ['game_recap_efl trophy_401936579', 'Connor Conn-Clarke scored 3 goals tonight at Home Park, but Peterborough United required a 4-2 penalty shootout victory to advance past Plymouth Argyle after a 3-3 draw tonight.', 3, 3, []],
  ['game_recap_uefa europa conference league qualifying_401909825', 'Getafe secured a 4-3 aggregate victory after winning the first leg.', 2, 1, []],
  ['game_recap_nba_401910199', 'Orlando dominated the third quarter 34-19 to secure a 113-92 win over Milwaukee at the Kia Center.', 113, 92, []],
  ['game_recap_wnba_401857136', 'Phoenix holds a narrow 40-39 lead over Los Angeles with 2:56 remaining in the second quarter at the Galen Center.', 87, 94, []],
  ['game_recap_mlb_401817034', 'Taylor Walls contributed to the win with a 3-4 night, scoring 3 runs.', 1, 6, []],
  ['game_recap_mlb_401816133', 'Tropicana Field’s indoor conditions hosted an 8-2 Mariners win, moving Seattle to 48-49 and Tampa Bay to 56-38 this season.', 2, 8, []],
  ['game_recap_wnba_401918306', 'Atlanta evened the WNBA Finals at 1-1 with a 79-65 victory at Chase Center.', 65, 79, []],
  ['game_recap_nba_401910120', 'Golden State fell to 14-13 overall and 4-11 on the road, while Indiana improved to 12-15 at home with a 7-7 record there.', 129, 106, []],
  ['game_recap_mlb_401816111', 'Citi Field hosted a shutout as the 45-48 Red Sox defeated the 40-56 Mets 4-0.', 0, 4, []],
  // The bare-zero change (owner, 2026-12-29): five stored Stanley Cup Final briefs say "Carolina's 3-0 shutout tonight" about games that finished 4-5, 4-3, 5-4, 4-2 and 4-3.
  ['game_brief_NHL_scf_2026_g2_2026-06-05', 'Carolina’s 16-3 record this postseason culminated in a 3-0 shutout tonight to secure their first Stanley Cup since 2006.', 4, 3, ['3-0']],
  ['game_brief_NHL_scf_2026_g5_2026-06-12', 'Carolina’s 3-0 shutout tonight ends a two-decade wait for the Stanley Cup.', 4, 2, ['3-0']],
  ['game_recap_nfl_401873110', 'The Browns blanked Atlanta 7-0 through Q1 and led 10-6 at halftime, controlling the entire game to win 27-13 at Huntington Bank Field.', 27, 13, []],
  ['game_recap_epl_401879257', 'Spurs closed as -185 favorites, justifying the market confidence by overcoming a 0-1 scoreline.', 3, 1, []],
  ['game_recap_nhl_401892978', 'Washington shut out Toronto 3-0 at Scotiabank Arena tonight.', 0, 3, []],
  ['game_brief_FIFA World Cup_FIFA World Cup 2026_2026-06-30_france_sweden_2026-06-30', 'France turned MetLife Stadium into their personal playground, dismantling Sweden with a clinical 3-0 masterclass.', 3, 0, []],
];
// Real stored sentences whose final is CHANGED ON PURPOSE (the stored final is in the comment), to show the vocabulary reads each one as a final-score claim.
const REAL_CHANGED = [
  // [stored brief id, sentence, stored final, final used here, home score, away score, pairs the layer must flag]
  ['game_recap_nhl_401892978', 'Washington shut out Toronto 3-0 at Scotiabank Arena tonight.', '0-3', 0, 2, ['3-0']],
  ['game_recap_mlb_401816210', 'American Family Field’s indoor environment failed to spark the Brewers\' offense, as the Mets shut them out 4-0 tonight.', '0-4', 0, 3, ['4-0']],
  ['game_brief_FIFA World Cup_FIFA World Cup 2026_2026-06-30_france_sweden_2026-06-30', 'France turned MetLife Stadium into their personal playground, dismantling Sweden with a clinical 3-0 masterclass.', '3-0', 2, 0, ['3-0']],
  ['game_recap_epl_401878743', 'FIELD GAME BRIEF\nLiverpool 0–0 Leeds | Full Time | Anfield | USA Net', '0-0', 1, 0, ['0-0']],
  ['game_recap_nfl_401873110', 'The Browns blanked Atlanta 7-0 through Q1 and led 10-6 at halftime, controlling the entire game to win 27-13 at Huntington Bank Field.', '27-13', 20, 13, ['27-13']],
];
await check('S9', 'real stored sentences: the real contradictions flagged, the non-final sentences not, and a changed final read', () => {
  for (const [id, sentence, hs, as_, want] of REAL) t(() => assert.deepEqual(flags(sentence, hs, as_), want, `S9 real sentence from ${id} against ${hs}-${as_}: "${sentence}"`));
  for (const [id, sentence, , hs, as_, want] of REAL_CHANGED) t(() => assert.deepEqual(flags(sentence, hs, as_), want, `S9 real sentence from ${id}, final changed to ${hs}-${as_}: "${sentence}"`));
  const flaggedCount = REAL.filter(([, , , , w]) => w.length).length;
  console.log(`  S9 coverage: ${REAL.length} real sentences from ${new Set(REAL.map(([id]) => id)).size} stored briefs against the stored final (${flaggedCount} must flag, ${REAL.length - flaggedCount} must not), then ${REAL_CHANGED.length} against a final changed on purpose (all must flag)`);
});

// ── S10 ──
const stripComments = (s) => s.replace(/(^|\n)[ \t]*\/\*[\s\S]*?\*\//g, '$1').replace(/(^|[ \t])\/\/.*$/gm, '$1');
await check('S10', 'the layer calls scoreContradictions and holds no two-digit pattern', () => {
  const code = stripComments(moduleSource);
  const from = code.indexOf('const ownScore = scoreOfGame(game);');
  const to = code.indexOf("layers_fired.push('2d-score')");
  assert.ok(from > 0 && to > from, 'S10 layer: the 2d-score block was not found');
  const block = code.slice(from, to);
  t(() => assert.ok(block.includes('scoreContradictions(text, game)'), 'S10 layer: the 2d-score block must call scoreContradictions(text, game)'));
  t(() => assert.ok(!/matchAll\(/.test(block) && !/\\d\{1,2\}/.test(block), 'S10 layer: the 2d-score block must not hold its own pair pattern'));
  t(() => assert.equal((code.match(/\\d\{1,2\}\)\[–-\]/g) || []).length, 0, 'S10 layer: no two-digit score pattern may be left in the module'));
});

// ── S11 ──
const STEP = 'node scripts/check-score-claims.mjs && node scripts/check-score-claims.mjs --mutate';
// A workflow step is a "- name:" line and the lines indented under it. The step is found by its name and read as a block: its own keys must be exactly `if` and `run`
// (a `continue-on-error`, a `shell` or a second `if` inside an `env` map turns the gate into something that does not gate), `if` must be `always()`, `run` must be
// STEP, the step must sit directly under `steps:` (not inside another step's `run: |` text), and the job must carry no `if` or `continue-on-error` of its own.
const indentOf = (l) => l.match(/^\s*/)[0].length;
const isBlank = (l) => l.trim() === '' || l.trim().startsWith('#');
const stepFacts = (yml) => {
  const lines = yml.split('\n');
  const at = lines.findIndex((l) => /^\s*- name:\s*Layer 2d-score flags a pair only when/.test(l));
  if (at < 0) return null;
  const dash = indentOf(lines[at]);
  let end = at + 1;
  while (end < lines.length && !(lines[end].trim() !== '' && indentOf(lines[end]) <= dash)) end++;
  const body = lines.slice(at + 1, end).filter((l) => !isBlank(l));
  const own = body.filter((l) => indentOf(l) === dash + 2).map((l) => l.trim());
  let up = at - 1;
  while (up >= 0 && (isBlank(lines[up]) || indentOf(lines[up]) >= dash)) up--;
  const parent = up >= 0 ? lines[up].trim() : '';
  // the job: the nearest line above `steps:` that is two columns further out and ends in a colon, and the keys the job holds at its own level
  let job = up - 1;
  const stepsIndent = up >= 0 ? indentOf(lines[up]) : 0;
  while (job >= 0 && (isBlank(lines[job]) || indentOf(lines[job]) >= stepsIndent)) job--;
  const jobKeys = [];
  if (job >= 0) {
    const jobIndent = indentOf(lines[job]);
    for (let k = job + 1; k < lines.length && (isBlank(lines[k]) || indentOf(lines[k]) > jobIndent); k++) if (!isBlank(lines[k]) && indentOf(lines[k]) === jobIndent + 2) jobKeys.push(lines[k].trim().split(':')[0]);
  }
  return { own, keys: own.map((l) => l.split(':')[0]), parent, jobKeys };
};
await check('S11', 'deploy.yml and guards.yml each hold one step that runs this check and its mutants under if: always()', () => {
  for (const [name, file] of [['deploy.yml', DEPLOY_YML], ['guards.yml', GUARDS_YML]]) {
    const yml = readFileSync(file, 'utf8');
    const facts = stepFacts(yml);
    t(() => assert.ok(facts, `S11 workflow: ${name} has no step named "Layer 2d-score flags a pair only when ..."`));
    if (!facts) continue;
    t(() => assert.equal((yml.match(/^\s*- name:\s*Layer 2d-score flags a pair only when/gm) || []).length, 1, `S11 workflow: ${name} must hold the step once`));
    t(() => assert.deepEqual(facts.own.filter((l) => l.startsWith('run:')), [`run: ${STEP}`], `S11 workflow: ${name} step must run exactly "${STEP}"`));
    t(() => assert.ok(facts.own.includes('if: always()'), `S11 workflow: ${name} step must carry "if: always()" at its own level (rule D1 of scripts/check-doc-checks-always-run.py)`));
    t(() => assert.deepEqual(facts.keys, ['if', 'run'], `S11 workflow: ${name} step must hold exactly the keys "if" and "run", got ${JSON.stringify(facts.keys)}`));
    t(() => assert.equal(facts.parent, 'steps:', `S11 workflow: ${name} step must sit directly under "steps:", got "${facts.parent}"`));
    t(() => assert.ok(!facts.jobKeys.includes('if') && !facts.jobKeys.includes('continue-on-error'), `S11 workflow: ${name} job must carry no "if" or "continue-on-error", got ${JSON.stringify(facts.jobKeys)}`));
  }
});

// ── S12: the cut ──
const GAME = { home: 'Bucks', away: 'Magic', homeScore: 113, awayScore: 92 };
await check('S12', 'a sentence still claiming a wrong final after the retry is cut, and nothing else', async () => {
  const wrong = 'Milwaukee won 105-95 at Fiserv Forum tonight. Giannis scored 31 points and the Bucks led by 21 at one point. The Magic shot 38 percent from the field.';
  const c = M.cutScoreContradictions(wrong, GAME);
  t(() => assert.equal(c.text, 'Giannis scored 31 points and the Bucks led by 21 at one point. The Magic shot 38 percent from the field.', 'S12 cut: the sentence with the wrong final goes and the other two stay, unchanged'));
  t(() => assert.deepEqual(c.cut.map((x) => x.pair), ['105-95'], 'S12 cut: the pair that was cut is reported'));
  t(() => assert.equal(c.refused, false, 'S12 cut: a brief with sentences left is not refused'));
  // the middle sentence, the last sentence, two sentences, a paragraph break kept
  t(() => assert.equal(M.cutScoreContradictions('Giannis scored 31 points. Milwaukee won 105-95 tonight. The Magic shot 38 percent.', GAME).text, 'Giannis scored 31 points. The Magic shot 38 percent.', 'S12 cut: a middle sentence goes with one separator'));
  t(() => assert.equal(M.cutScoreContradictions('Giannis scored 31 points. The Magic shot 38 percent. Milwaukee won 105-95 tonight.', GAME).text, 'Giannis scored 31 points. The Magic shot 38 percent.', 'S12 cut: the last sentence goes and leaves no trailing separator'));
  t(() => assert.equal(M.cutScoreContradictions('Milwaukee won 105-95 tonight. Giannis scored 31 points. Milwaukee closed out Orlando 100-90. The Magic shot 38 percent.', GAME).text, 'Giannis scored 31 points. The Magic shot 38 percent.', 'S12 cut: two wrong sentences go'));
  t(() => assert.equal(M.cutScoreContradictions('Giannis scored 31 points.\n\nMilwaukee won 105-95 tonight. The Magic shot 38 percent from the field.\n\nThe Bucks next play Friday.', GAME).text, 'Giannis scored 31 points.\n\nThe Magic shot 38 percent from the field.\n\nThe Bucks next play Friday.', 'S12 cut: a paragraph break is kept'));
  t(() => assert.equal(M.cutScoreContradictions('Giannis scored 31 points. Milwaukee won 105-95 tonight.\n\nThe Magic shot 38 percent from the field.', GAME).text, 'Giannis scored 31 points.\n\nThe Magic shot 38 percent from the field.', 'S12 cut: a paragraph break is kept after the cut sentence as well'));
  t(() => assert.equal(M.cutScoreContradictions('Rockets @ Bulls · Final · 107-115\nGiannis scored 31 points and the Bucks led by 21 at one point.', GAME).text, 'Giannis scored 31 points and the Bucks led by 21 at one point.', 'S12 cut: a wrong score on a header line cuts the header line and nothing else'));
  // the right score, a record and a quarter score are not cut, and nothing changes when nothing is wrong
  const fine = 'Milwaukee won 113-92 tonight, improving to 15-9. The Bucks took the third quarter 34-19.';
  t(() => assert.deepEqual(M.cutScoreContradictions(fine, GAME), { text: fine, cut: [], refused: false }, 'S12 cut: a text with no wrong final is returned unchanged'));
  // cutting what is left cuts nothing more
  t(() => assert.deepEqual(M.scoreContradictions(c.text, GAME), [], 'S12 cut: what is left holds no wrong final'));
  t(() => assert.equal(M.cutScoreContradictions(c.text, GAME).cut.length, 0, 'S12 cut: cutting twice changes nothing'));
  // a brief that would be left with nothing is kept and says so
  const only = M.cutScoreContradictions('Milwaukee won 105-95 tonight.', GAME);
  t(() => assert.deepEqual([only.text, only.refused, only.cut.length], ['Milwaukee won 105-95 tonight.', true, 1], 'S12 cut: a brief that would be left empty is kept, refused, and reports what it holds'));
  // the chain, with a proxy whose retry returns the same wrong score (the stub that showed the hole)
  const proxy = async (p) => (/respond with exactly this three-line format/i.test(p) || /\bPASS\b/.test(p) ? 'PASS' : wrong);
  const r = await M.runQualityChain('BASE PROMPT', wrong, proxy, { game: GAME });
  t(() => assert.ok(!/105-95/.test(r.text), `S12 chain: a retry that keeps the wrong final must not ship it, got "${r.text}"`));
  t(() => assert.deepEqual(r.layers_fired, ['2d-score', '2d-score-cut'], `S12 chain: the retry and then the cut, got ${JSON.stringify(r.layers_fired)}`));
  t(() => assert.deepEqual(r.score_cut?.cut?.map((x) => x.pair), ['105-95'], 'S12 chain: the result reports the cut'));
  // the cut needs no retry slot: with none left, the wrong final is still cut
  // (maxRetries: 0 means the default of 7, so the only slot is spent by an earlier layer: a draft that opens "The Bucks lead ..." costs layer 2c its retry)
  const spent = 'The Bucks lead the Magic and won 105-95 at Fiserv Forum tonight. Giannis scored 31 points and the Bucks led by 21 at one point. The Magic shot 38 percent from the field.';
  const noSlot = await M.runQualityChain('BASE PROMPT', spent, async (p) => (/respond with exactly this three-line format/i.test(p) || /\bPASS\b/.test(p) ? 'PASS' : spent), { game: GAME, maxRetries: 1 });
  t(() => assert.deepEqual(noSlot.layers_fired.filter((l) => l !== '2d-score-cut'), ['2c'], `S12 chain: the draft must spend its one retry on layer 2c, got ${JSON.stringify(noSlot.layers_fired)}`));
  t(() => assert.ok(!/105-95/.test(noSlot.text), `S12 chain: with no retry slot left the cut still runs, got "${noSlot.text}"`));
  // a clean text is not touched, and the cut is not reported
  const clean = await M.runQualityChain('BASE PROMPT', fine, proxy, { game: GAME });
  t(() => assert.ok(!clean.layers_fired.includes('2d-score-cut') && clean.score_cut === undefined, 'S12 chain: a clean text fires no cut and reports none'));
  // refused: the draft stays and the result says it
  const lone = await M.runQualityChain('BASE PROMPT', 'Milwaukee won 105-95 tonight.', async () => null, { game: GAME, maxRetries: 0 });
  t(() => assert.deepEqual([lone.text, lone.score_cut?.refused, lone.layers_fired.includes('2d-score-cut')], ['Milwaukee won 105-95 tonight.', true, false], 'S12 chain: a lone wrong sentence stays, and score_cut.refused says so'));
  t(() => assert.ok(lone.layers_fired.includes('2d-score-cut-refused'), `S12 chain: a refused cut is visible in layers_fired, got ${JSON.stringify(lone.layers_fired)}`));
  // the cut is the LAST change to the text: a voice-judge retry that brings a wrong final back is cut after it (the order is the point of the cut)
  const voice = 'Milwaukee controlled the pace and won 113-92 at Fiserv Forum tonight. Giannis scored 31 points and the Bucks led by 21 at one point. The Magic shot 38 percent from the field.';
  const voiceBack = 'Milwaukee controlled the pace and won 105-95 at Fiserv Forum tonight. Giannis scored 31 points and the Bucks led by 21 at one point. The Magic shot 38 percent from the field.';
  const afterVoice = await M.runQualityChain('BASE PROMPT', voice, async (p) => {
    if (/VOICE CORRECTION/.test(p)) return voiceBack;
    if (/respond with exactly this three-line format/i.test(p) || /\bPASS\b/.test(p)) return 'FAIL\nSENTENCE: Giannis scored 31 points\nFIX: say it plainly';
    return 'PASS';
  }, { game: GAME });
  t(() => assert.ok(afterVoice.layers_fired.includes('3b') && !/105-95/.test(afterVoice.text) && afterVoice.layers_fired.at(-1) === '2d-score-cut', `S12 chain: a wrong final brought back by the voice retry is cut last, got ${JSON.stringify(afterVoice.layers_fired)} "${afterVoice.text}"`));
  // the floor: a remainder of 30 characters is kept, one of 29 is not
  const rest30 = 'Giannis scored 31 points here.', rest29 = 'Giannis scored 31 points her.';
  assert.equal([rest30.length, rest29.length].join(), '30,29', 'fixture error: the remainders must be 30 and 29 characters');
  t(() => assert.deepEqual(M.cutScoreContradictions(`Milwaukee won 105-95 tonight. ${rest30}`, GAME), { text: rest30, cut: [{ pair: '105-95', sentence: 'Milwaukee won 105-95 tonight.' }], refused: false }, 'S12 cut floor: a remainder of 30 characters is kept'));
  t(() => assert.equal(M.cutScoreContradictions(`Milwaukee won 105-95 tonight. ${rest29}`, GAME).refused, true, 'S12 cut floor: a remainder of 29 characters is refused'));
  // an echoed header is kept as it is and does not count towards the floor
  const HEAD = 'FIELD GAME BRIEF\nBucks @ Magic · Final · 113-92\n\n';
  t(() => assert.equal(M.cutScoreContradictions(HEAD + 'Milwaukee won 105-95 tonight. Giannis scored 31 points and the Bucks led by 21 at one point.', GAME).text, HEAD + 'Giannis scored 31 points and the Bucks led by 21 at one point.', 'S12 cut header: the echoed header stays, blank line and all'));
  t(() => assert.equal(M.stripEchoedHeader(M.cutScoreContradictions(HEAD + 'Milwaukee won 105-95 tonight. Giannis scored 31 points and the Bucks led by 21 at one point.', GAME).text), 'Giannis scored 31 points and the Bucks led by 21 at one point.', 'S12 cut header: the cut text still has a header the strip recognises'));
  t(() => assert.equal(M.cutScoreContradictions(HEAD + 'Milwaukee won 105-95 tonight.', GAME).refused, true, 'S12 cut header: a header and one wrong sentence is a brief with nothing else, refused'));
  // the gap rule
  t(() => assert.equal(M.cutScoreContradictions('Giannis scored 31 points.\n\nMilwaukee won 105-95 tonight. The Magic shot 38 percent. The Bucks next play Friday.', GAME).text, 'Giannis scored 31 points.\n\nThe Magic shot 38 percent. The Bucks next play Friday.', 'S12 cut gap: a paragraph break is not repeated after the cut'));
  t(() => assert.equal(M.cutScoreContradictions('Giannis scored 31 points on the night.\nMilwaukee won 105-95 tonight.\n  The Magic shot 38 percent from the field.', GAME).text, 'Giannis scored 31 points on the night.\nThe Magic shot 38 percent from the field.', 'S12 cut gap: of two gaps with the same line count the earlier stays'));
  t(() => assert.equal(M.cutScoreContradictions('Giannis scored 31 points. **Milwaukee won 105-95.**\n\nThe Magic shot 38 percent from the field.', GAME).text, 'Giannis scored 31 points.\n\nThe Magic shot 38 percent from the field.', 'S12 cut closers: the stars that close a cut sentence go with it'));
  // what is not a string comes back as it was
  const tryCall = (fn) => { try { return fn(); } catch (e) { return `threw: ${e.message}`; } };
  t(() => assert.deepEqual(tryCall(() => M.cutScoreContradictions(null, GAME)), { text: null, cut: [], refused: false }, 'S12 cut: a text that is not a string comes back as it was'));
});

// ── S13: which games switch the layer on ──
await check('S13', 'both scores must be whole numbers of at most three digits; anything else leaves the layer off', async () => {
  const on = (g) => M.scoreOfGame(g);
  t(() => assert.deepEqual(on({ homeScore: 113, awayScore: 92 }), { hs: '113', as: '92' }, 'S13 gate: numbers are read'));
  t(() => assert.deepEqual(on({ homeScore: '113', awayScore: ' 92 ' }), { hs: '113', as: '92' }, 'S13 gate: numeric strings are read, spaces trimmed'));
  t(() => assert.deepEqual(on({ homeScore: 0, awayScore: 0 }), { hs: '0', as: '0' }, 'S13 gate: 0-0 is a score'));
  for (const bad of [null, undefined, NaN, '', ' ', 'n/a', -1, 1.5, 1000, '1000', Infinity]) {
    t(() => assert.equal(on({ homeScore: bad, awayScore: 3 }), null, `S13 gate: a home score of ${JSON.stringify(bad)} (${String(bad)}) must leave the layer off`));
    t(() => assert.equal(on({ homeScore: 3, awayScore: bad }), null, `S13 gate: an away score of ${JSON.stringify(bad)} (${String(bad)}) must leave the layer off`));
  }
  t(() => assert.equal(on(null), null, 'S13 gate: no game leaves the layer off'));
  t(() => assert.deepEqual(on({ homeScore: '0', awayScore: '0' }), { hs: '0', as: '0' }, 'S13 gate: "0" as a string is a score'));
  t(() => assert.deepEqual(on({ homeScore: 999, awayScore: 100 }), { hs: '999', as: '100' }, 'S13 gate: 999 is the largest score'));
  for (const bad of ['NaN', '1.5', '1e2', '-1', '0x10', '12a']) t(() => assert.equal(on({ homeScore: bad, awayScore: 3 }), null, `S13 gate: the string ${JSON.stringify(bad)} must leave the layer off`));
  // through the chain: no retry prompt may name "null", and a game without scores is left alone
  const calls = [];
  const res = await M.runQualityChain('BASE PROMPT', 'Milwaukee closed out the Magic 105-95 at Fiserv Forum after a steady night where the Bucks controlled the pace from the opening minutes.',
    async (p) => { calls.push(p); return /respond with exactly this three-line format|\bPASS\b/i.test(p) ? 'PASS' : 'x'.repeat(60); }, { game: { home: 'Bucks', away: 'Magic', homeScore: null, awayScore: null } });
  t(() => assert.ok(!calls.some((c) => c.includes('SCORE CONTRADICTION')) && !res.layers_fired.includes('2d-score') && !res.layers_fired.includes('2d-score-cut'), 'S13 gate: null scores must not fire the layer or the cut'));
  const none = await M.runQualityChain('BASE PROMPT', 'Milwaukee closed out the Magic 105-95 at Fiserv Forum after a steady night.', async () => 'PASS', { game: { home: 'Bucks', away: 'Magic' } });
  t(() => assert.ok(!none.layers_fired.includes('2d-score') && !none.layers_fired.includes('2d-score-cut'), 'S13 gate: a game without scores leaves the layer and the cut off'));
});

// ── S14: cost ──
await check('S14', 'one pair costs the same however long its sentence is; the inputs that took seconds finish inside a budget', () => {
  const g = { homeScore: 100, awayScore: 99 };
  const BUDGET_MS = 400;   // the best of three is ~20 ms for most of these; the shapes that were slow took 20 s and more
  // the best of three runs: a runner busy with something else makes one run slow, not three
  const timed = (what, text, want, budget = BUDGET_MS) => {
    let ms = Infinity, out;
    for (let k = 0; k < 3; k++) { const t0 = Date.now(); out = M.scoreContradictions(text, g); ms = Math.min(ms, Date.now() - t0); if (ms > budget * 10) break; }   // ten times over is a regression, not a busy runner
    t(() => assert.ok(ms < budget, `S14 cost: ${what} took ${ms} ms (budget ${budget})`));
    if (want !== undefined) t(() => assert.equal(out.length, want, `S14 cost: ${what} flagged ${out.length}, want ${want}`));
    return ms;
  };
  timed('a pair then 2000 spaces', 'The Bucks finished 105-95' + ' '.repeat(2000) + 'again', 0);
  timed('a pair then 100000 spaces', 'The Bucks won 105-95' + ' '.repeat(100000) + 'again', 1);
  const oneSentence = timed('80 KB of pairs in one sentence', '1-2 '.repeat(20000), 0);
  const ownSentences = timed('100 KB of the same pairs, each in a sentence of its own', '1-2. '.repeat(20000), 0);
  const sentences60k = timed('540 KB of "Won 3-1." sentences, 60000 of them', 'Won 3-1. '.repeat(60000), 60000, 1500);
  const sentences30k = timed('270 KB of "Won 3-1." sentences, 30000 of them', 'Won 3-1. '.repeat(30000), 30000, 1500);
  // How the cost GROWS, measured in this process on this machine, so a fast runner and a slow one agree. The absolute budgets above are one machine's speed: on 2026-12-29
  // the mutant that lets a pair read ten times its context ran 300 ms on a quiet machine (under the 400 ms budget) and was caught here only because the machine was busy;
  // a runner left it standing (deploy run 52505817854, "MUTANT SURVIVED: M-P1b"). Measured on a quiet machine: the same pairs in one sentence over each in its own,
  // clean 1.6 to 1.7, ten times the context 5.0, the whole sentence 90; double the sentences, clean 1.9 to 2.0, a span search restarted per pair 3.7 to 3.8.
  t(() => assert.ok(oneSentence <= 3 * ownSentences + 5, `S14 cost: 20000 pairs in ONE sentence took ${oneSentence} ms, the same pairs in sentences of their own ${ownSentences} ms: a pair reads more of its sentence than a fixed window`));
  t(() => assert.ok(sentences60k <= 2.8 * sentences30k + 8, `S14 cost: 60000 sentences took ${sentences60k} ms, 30000 took ${sentences30k} ms: doubling the sentences more than doubles the cost`));
  timed('99 KB of "A. " (single capitals)', 'A. '.repeat(33000), 0);
  timed('100 KB of "Ab. "', 'Ab. '.repeat(25000), 0);
  timed('a long unbroken run then two boundaries', 'a'.repeat(100000) + ' 1-2. A 1-2. A', 0);
  // the cost of one pair must not grow with its sentence: the same pair after 10 and after 100000 words of filler is classified alike and in about the same time
  const short = 'Milwaukee won 105-95.', long = 'filler '.repeat(100000) + 'Milwaukee won 105-95.';
  t(() => assert.deepEqual(M.scoreContradictions(short, g), M.scoreContradictions(long, g), 'S14 cost: the same pair in a short and in a very long text reads the same'));
});


// ── S15: the tables ──
// The review of 2026-12-29 deleted single entries from these tables (81 result words, 33 nouns, 19 abbreviations, six quote characters) and every row stayed green: the rows
// held one example per SHAPE, and a shape is an alternation of many branches. Each entry is now pinned by a sentence that is read differently without it, and the
// tables are compared with the pinned lists (an entry added or removed without a pin is red).
const PINNED_RESULT_WORDS = [
  'victory', 'victories', 'win', 'wins', 'won', 'winning', 'beat', 'beats',
  'beating', 'defeat', 'defeated', 'defeating', 'defeats', 'loss', 'losses', 'lost',
  'lose', 'loses', 'losing', 'draw', 'drew', 'drawn', 'drawing', 'upset',
  'rout', 'routs', 'routed', 'routing', 'blowout', 'shutout', 'edged', 'edging',
  'dominated', 'dismantled', 'dismantling', 'overwhelmed', 'overwhelming', 'outlasted', 'result', 'scoreline',
  'thriller', 'statement', 'drubbing', 'demolition', 'demolished', 'slugfest', 'affair', 'runaway',
  'clinic', 'display', 'laugher', 'thumping', 'massacre', 'finish', 'triumph', 'comeback',
  'past', 'fell', 'topped', 'downed', 'nipped', 'handled', 'blanked', 'escaped',
  'survived', 'cruised', 'rolled', 'toppled', 'toppling', 'hammered', 'thrashed', 'eliminated',
  'blanking', 'blanks', 'dispatching', 'dispatched', 'dispatches', 'masterclass', 'romp', 'exit',
  'outlasting', 'stunned', 'throttled', 'thrashing', 'shocker', 'dominating', 'handed', 'settled',
  'closed out', 'closing out', 'held off', 'holding off', 'shut out', 'shuts out', 'shutting out', 'full time',
];
const PINNED_RESULT_NOUNS = [
  'victory', 'win', 'loss', 'defeat', 'draw', 'tie', 'triumph', 'thriller',
  'statement', 'drubbing', 'demolition', 'slugfest', 'affair', 'runaway', 'clinic', 'display',
  'laugher', 'thumping', 'massacre', 'finish', 'result', 'comeback', 'rout', 'blowout',
  'shutout',
];
const PINNED_ABBREVIATIONS = ['St', 'Mt', 'Ft', 'Jr', 'Sr', 'Dr', 'No', 'Vs', 'V', 'U.S', 'U.K', 'A.M', 'P.M', 'D.C', 'L.A', 'N.Y', 'N.J', 'Inc', 'Co'];
await check('S15', 'every result word, result noun, abbreviation and sentence-boundary character the reading knows is pinned by a sentence that fails without it', () => {
  const sameSet = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  t(() => assert.ok(sameSet([...M.SCORE_RESULT_WORDS].map(([w, n]) => (n ? `${w} ${n}` : w)), PINNED_RESULT_WORDS), 'S15 result words: SCORE_RESULT_WORDS and the pinned list differ'));
  t(() => assert.ok(sameSet(M.SCORE_RESULT_NOUNS, PINNED_RESULT_NOUNS), 'S15 result nouns: SCORE_RESULT_NOUNS and the pinned list differ'));
  // a result word beside a wrong pair is a final-score claim: "Milwaukee <word> Orlando 105-95 tonight." against 113-92
  for (const w of PINNED_RESULT_WORDS) t(() => assert.deepEqual(flags(`Milwaukee ${w} Orlando 105-95 tonight.`, 113, 92), ['105-95'], `S15 result word "${w}": "Milwaukee ${w} Orlando 105-95 tonight." must read 105-95 as a final-score claim`));
  // a result noun cancels the shapes that would read the pair as a record: after a team name ("the 105-95 Bucks victory") and after "fell to a"
  for (const n of PINNED_RESULT_NOUNS) {
    t(() => assert.deepEqual(flags(`Milwaukee won the 105-95 Bucks ${n} over Orlando.`, 113, 92), ['105-95'], `S15 result noun "${n}": "the 105-95 Bucks ${n}" is a score, not a team record`));
    t(() => assert.deepEqual(flags(`Milwaukee fell to a 105-95 ${n} at home.`, 113, 92), ['105-95'], `S15 result noun "${n}": "fell to a 105-95 ${n}" is a score, not a record`));
  }
  // an abbreviation does not end a sentence: the result word before it still reaches the pair
  // in capitals the dotted ones are also initials (D.C. is capitals each followed by a dot), so each is pinned in lowercase too, where only the table reads it
  for (const a of PINNED_ABBREVIATIONS) {
    t(() => assert.deepEqual(flags(`Milwaukee beat ${a}. Rockets 105-95 tonight.`, 113, 92), ['105-95'], `S15 abbreviation "${a}": "${a}." is not a sentence end`));
    t(() => assert.deepEqual(flags(`Milwaukee beat ${a.toLowerCase()}. Rockets 105-95 tonight.`, 113, 92), ['105-95'], `S15 abbreviation "${a}" in lowercase: "${a.toLowerCase()}." is not a sentence end`));
  }
  // an opening quote starts the next sentence, and a closing quote, bracket or star after the stop does not hide the stop
  for (const q of ['“', '"', "'", '‘']) t(() => assert.deepEqual(flags(`Milwaukee beat Orlando. ${q}105-95 tonight.`, 113, 92), [], `S15 opening quote "${q}": a sentence may open with it`));
  for (const c of ['"', '”', '’', ')', ']', '*', '_']) t(() => assert.deepEqual(flags(`Milwaukee beat Orlando.${c} 105-95 tonight.`, 113, 92), [], `S15 closer "${c}": a stop followed by it still ends the sentence`));
  console.log(`  S15 coverage: ${PINNED_RESULT_WORDS.length} result words, ${PINNED_RESULT_NOUNS.length} result nouns (two sentences each), ${PINNED_ABBREVIATIONS.length} abbreviations, 4 opening quotes, 7 closers`);
});

assert.deepEqual(rows.map((r) => r.id), EXPECTED_ROWS, `rows run: ${rows.map((r) => r.id)} (expected ${EXPECTED_ROWS})`);
const failed = rows.filter((r) => !r.ok);
for (const r of failed) console.error(`FAIL ${r.id}: ${r.desc} — ${r.error}`);
if (failed.length) process.exit(1);

if (!process.argv.includes('--mutate')) {
  console.log(`check-score-claims: ${rows.length} of ${EXPECTED_ROWS.length} rows passed (${rows.map((r) => r.id).join(' ')})`);
  process.exit(0);
}

// ── Mutation checks (Rule 90): applied to a copy, each anchor must appear exactly once, and the row it targets must go red by its own assertion ──
const R = String.raw;
const exemptionMutants = M.SCORE_NON_FINAL_NAMES.map((n) => {
  const esc = n.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  // The entry's test becomes `c => false`; the original arrow function is left behind as an ignored third element, so a test written as an `||` chain is disabled whole.
  return [`M-${n}: the "${n}" shape is no longer kept out`, 'module', new RegExp(`\\['${esc}',\\s+c => `), `['${n}', c => false, c => `, 'S4', { message: `S4 exemption "${n}"` }];
});
const MUTATIONS = [
  // [name, target, anchor (string or RegExp), replacement, the row that must be red, opts]
  // ── the pair and the game's own score
  ['M1 the pair pattern is two digits again', 'module', R`text.matchAll(/\b(\d{1,3})[–-](\d{1,3})\b/g)`, R`text.matchAll(/\b(\d{1,2})[–-](\d{1,2})\b/g)`, 'S2', { message: 'S2 three-digit' }],
  ['M2 the en-dash is no longer a pair separator', 'module', R`text.matchAll(/\b(\d{1,3})[–-](\d{1,3})\b/g)`, R`text.matchAll(/\b(\d{1,3})[-](\d{1,3})\b/g)`, 'S2', { message: 'S2 three-digit: the en-dash' }],
  ['M3 the game\'s own score is treated as a contradiction', 'module', "    if ((l === hs && r === as_) || (l === as_ && r === hs)) continue;\n", '', 'S3', { message: 'S3 own score' }],
  ['M4 only the home-away order is the game\'s own score', 'module', '(l === hs && r === as_) || (l === as_ && r === hs)', '(l === hs && r === as_)', 'S3', { message: 'S3 own score' }],
  ['M5 a date half like 06 is read as a score', 'module', "    if (!scoreTokenOk(l) || !scoreTokenOk(r)) continue;\n", '', 'S7', { message: 'S7 date-like: 06-24' }],
  ['M5b a bare 0 side is not a score again (the filter as it was before 2026-12-29)', 'module', "export const scoreTokenOk = (t) => t === '0' || !t.startsWith('0');", "export const scoreTokenOk = (t) => !t.startsWith('0');", 'S7', { message: 'S7 bare zero side: a wrong 2-0' }],
  ['M5c "0-0" is not read as a score', 'module', "export const scoreTokenOk = (t) => t === '0' || !t.startsWith('0');", "export const scoreTokenOk = (t) => t === '0' ? false : !t.startsWith('0');", 'S7', { message: 'S7 bare zero side: a wrong 0-0' }],
  ['M14 the pair pattern loses its leading word boundary', 'module', R`text.matchAll(/\b(\d{1,3})[–-](\d{1,3})\b/g)`, R`text.matchAll(/(\d{1,3})[–-](\d{1,3})\b/g)`, 'S7', { message: 'S7 season span' }],
  ['M-H1 scoreContradictions stops handing the pair\'s numbers to the reading', 'module', 'm.index, m[0].length, { l: +l, r: +r })', 'm.index, m[0].length, {})', 'S4', { message: 'S4 hand-over "date"' }],
  // ── the window, the sentence, the result words
  ['M6 the window is the whole sentence', 'module', 'export const SCORE_WINDOW = 4;', 'export const SCORE_WINDOW = 400;', 'S6', { message: 'S6 window' }],
  ['M6b the window is five words', 'module', 'export const SCORE_WINDOW = 4;', 'export const SCORE_WINDOW = 5;', 'S6', { message: 'S6 window: a result word five words before' }],
  ['M6c the window is three words', 'module', 'export const SCORE_WINDOW = 4;', 'export const SCORE_WINDOW = 3;', 'S6', { message: 'S6 window: a result word four words before' }],
  ['M7 the window is zero', 'module', 'export const SCORE_WINDOW = 4;', 'export const SCORE_WINDOW = 0;', 'S1', { message: 'S1 original case' }],
  ['M8 a pair is a claim without a result word', 'module', 'return { claim: !!hit, hit };', 'return { claim: true, hit };', 'S6', { message: 'S6 no result word' }],
  ['M9 sentences are never split', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, 'const re = /(?!)/g;', 'S6', { message: 'S6 sentence' }],
  ['M9b "!" does not end a sentence', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, R`const re = /(?:([.?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, 'S6', { message: 'S6 sentence: "!"' }],
  ['M9c "?" does not end a sentence', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, R`const re = /(?:([.!])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, 'S6', { message: 'S6 sentence: "?"' }],
  ['M9d a closing quote hides the stop', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, R`const re = /(?:([.!?])()\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, 'S6', { message: 'S6 sentence: a closing quote' }],
  ['M9e a sentence cannot open with a digit', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z“"'‘*])|\n\s*)/g;`, 'S6', { message: 'S6 sentence: a sentence may open with a digit' }],
  ['M9f a line break does not end a sentence', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*]))/g;`, 'S6', { message: 'S6 sentence: a line break ends a sentence' }],
  ['M9g a closing bracket hides the stop', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, R`const re = /(?:([.!?])(["”’\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, 'S6', { message: 'S6 sentence: a closing bracket' }],
  ['M9h markdown stars hide the stop', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, R`const re = /(?:([.!?])(["”’)\]_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, 'S6', { message: 'S6 sentence: markdown stars after the stop' }],
  ['M9i a sentence cannot open with a markdown star', 'module', R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;`, R`const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘])|\n\s*)/g;`, 'S6', { message: 'S6 sentence: a sentence may open with a markdown star' }],
  ['M9j the span of a sentence leaves out the closers after the stop', 'module', 'e: m[1] ? m.index + 1 + m[2].length : m.index', 'e: m[1] ? m.index + 1 : m.index', 'S6', { message: 'S6 sentence: the span of a sentence takes the stars that close it' }],
  ['M10 "St." ends a sentence', 'module', R`if (m[1] === '.' && prev && (SCORE_ABBREV.has(prev.toLowerCase()) || /^[A-Z](?:\.[A-Z])*$/.test(prev))) continue;`, R`if (m[1] === '.' && prev && (false || /^[A-Z](?:\.[A-Z])*$/.test(prev))) continue;`, 'S6', { message: 'S6 abbreviation' }],
  ['M10b "D.C." ends a sentence', 'module', "'u.k', 'a.m', 'p.m', 'd.c', 'l.a',", "'u.k', 'a.m', 'p.m', 'l.a',", 'S6', { message: 'S6 abbreviation: "d.c." in lowercase' }],
  ['M10c an initial ends a sentence', 'module', R`|| /^[A-Z](?:\.[A-Z])*$/.test(prev))) continue;`, '|| false)) continue;', 'S6', { message: 'S6 abbreviation: an initial' }],
  ['M10d initials with dots end a sentence', 'module', R`/^[A-Z](?:\.[A-Z])*$/.test(prev)`, R`/^[A-Z]$/.test(prev)`, 'S6', { message: 'S6 abbreviation: initials with dots' }],
  ['M11 "closed" alone is a result', 'module', "m.set('closed', 'out');", "m.set('closed', null);", 'S6', { message: 'S6 closed' }],
  ['M11b "closed out" is no longer a result', 'module', "m.set('closed', 'out');", "m.set('closed', 'xx');", 'S6', { message: 'S6 closed: "closed out" is a result' }],
  ['M11c "held off" is no longer a result', 'module', "m.set('held', 'off');", "m.set('held', 'xx');", 'S6', { message: 'S6 held: "held off" is a result' }],
  ['M11d "held" alone is a result', 'module', "m.set('held', 'off');", "m.set('held', null);", 'S6', { message: 'S6 held: "held the 12-14 edge" is not a result' }],
  ['M12 "final" counts anywhere in the window', 'module', "|| (bw[bw.length - 1] === 'final' || aw[0] === 'final' ? 'final' : null)", "|| (bw.includes('final') || aw.includes('final') ? 'final' : null)", 'S6', { message: 'S6 final: "the final minutes"' }],
  ['M13 "final" never counts', 'module', "|| (bw[bw.length - 1] === 'final' || aw[0] === 'final' ? 'final' : null)", '|| null', 'S6', { message: 'S6 final: "Final · 7-3"' }],
  ['M13b "final" after the pair never counts', 'module', "|| (bw[bw.length - 1] === 'final' || aw[0] === 'final' ? 'final' : null)", "|| (bw[bw.length - 1] === 'final' ? 'final' : null)", 'S6', { message: 'S6 final: "a 105-95 final"' }],
  ['M15 the added vocabulary is gone (blanking ... exit)', 'module', ' blanking blanks dispatching dispatched dispatches masterclass romp exit \' +', ' \' +', 'S6', { message: 'S6 vocabulary' }],
  ['M15b the eight words added by the review are gone', 'module', "'outlasting stunned throttled thrashing shocker dominating handed settled'", "''", 'S6', { message: 'S6 vocabulary "outlasting"' }],
  ['M16 "shut" alone is a result', 'module', "m.set('shut', 'out');", "m.set('shut', null);", 'S6', { message: 'S6 shut: "shut it off"' }],
  ['M17 "shut out" is no longer a result', 'module', "m.set('shut', 'out'); m.set('shuts', 'out'); m.set('shutting', 'out');", '', 'S6', { message: 'S6 vocabulary "shut out"' }],
  ['M18 a pronoun may not sit inside "shut them out"', 'module', ' || (SCORE_OBJECT_PRONOUNS.has(side[k + 1]) && side[k + 2] === need)', '', 'S6', { message: 'S6 shut: "shut them out"' }],
  ['M19 "Full Time" is no longer a result', 'module', "m.set('full', 'time');", '', 'S6', { message: 'S6 vocabulary "full time"' }],
  ['M21 a curly apostrophe splits a word', 'module', R`const scoreWords = (s) => [...s.matchAll(/[A-Za-z][A-Za-z'’]*/g)]`, R`const scoreWords = (s) => [...s.matchAll(/[A-Za-z][A-Za-z']*/g)]`, 'S6', { message: 'S6 window: a curly apostrophe' }],
  ['M22 the team-name look-back is gone', 'module', "  return SCORE_RESULT_WORDS.has(w) && SCORE_RESULT_WORDS.get(w) === null ? w : null;", '  return null;', 'S5', { message: 'S5 lookalike: "beat the Los Angeles Lakers 105-99"' }],
  // ── the named shapes (one mutant each is generated below) and what keeps them from swallowing a final
  ['M20 "Q1" is not a quarter marker', 'module', R`const SCORE_Q_CUE = /\b(?:Q[1-4]|`, R`const SCORE_Q_CUE = /\b(?:Z[1-4]|`, 'S4', { message: 'S4 exemption "period"' }],
  ['M20b "Q2 Stadium" is a quarter marker', 'module', R`\b(?!\s+Stadium)/i;`, R`\b/i;`, 'S5', { message: 'S5 lookalike: "at Q2 Stadium"' }],
  ...exemptionMutants,
  ['M-L1b the result-noun guard is gone from "team-record"', 'module', "['team-record',     c => !c.noun && ", "['team-record',     c => ", 'S5', { message: 'S5 lookalike: "the 105-95 Bucks victory"' }],
  ['M-L1c the result-noun guard is gone from "record-before"', 'module', "['record-before',   c => !c.noun && (", "['record-before',   c => (", 'S5', { message: 'S5 lookalike: "fell to a 105-95 defeat"' }],
  ['M-L1d the result-word guard is gone from "record-to"', 'module', ' && !SCORE_RESULT_WORDS.has(c.nb(2)[0])],', '],', 'S5', { message: 'S5 lookalike: "cruised to 105-95 over Orlando"' }],
  ['M-L1e a verb after the team name counts as a result noun', 'module', R`
      && !/^\s+[A-Za-z’']+\s+[A-Za-z’']+\s+(?:the|a|an|their|its|his|her)\b/i.test(after)),`, '),', 'S4', { message: 'S4 exemption "team-record"' }],
  ['M-L2 "fell 132-129" reads as a record ("fell to 5-3" without the to)', 'module', R`advanc(?:ed|ing))\s+(?:their\s+record\s+)?to\s+(?:an?\s+)?$/i.test(c.before)`, R`advanc(?:ed|ing))\s+(?:their\s+record\s+)?(?:to\s+)?(?:an?\s+)?$/i.test(c.before)`, 'S5', { message: 'S5 lookalike: "fell 132-129 to" is a loss' }],
  ['M-L3 the result-noun guard is gone from "running"', 'module', "['running',         c => !c.noun && (", "['running',         c => (", 'S5', { message: 'S5 lookalike: "to lead a 117-113 victory"' }],
  ['M-L3b "down" after "took" is a running score', 'module', R` && !(/^(?:up|down)$/.test(w[i]) && SCORE_PHRASAL.test(w[i - 1] || ''))`, '', 'S5', { message: 'S5 lookalike: "took down Orlando 105-95"' }],
  ['M-L4 "this season" is a record marker before a result word', 'module', R`/^\s+(?:record|overall|mark|slate|start|starts|`, R`/^\s+(?:this season|record|overall|mark|slate|start|starts|`, 'S5', { message: 'S5 lookalike: "beat Arizona 36-30 this season"' }],
  ['M-L5 a weak record marker beats a result word before the pair', 'module', ' && !c.nb(3).some(w => SCORE_RESULT_WORDS.has(w))],', '],', 'S5', { message: 'S5 lookalike: "lost 3-2 at home"' }],
  ['M-L6 "Game 3," is a series cue', 'module', R`/Game\s+\d\s*\w*\s*$/i.test(c.before.slice(-14))`, R`/Game\s+\d\W*\w*\s*$/i.test(c.before.slice(-14))`, 'S5', { message: 'S5 lookalike: "Game 3, 105-95 final"' }],
  ['M-L6b "won Game 3 105-95" is a series score', 'module', R`(/Game\s+\d\s*\w*\s*$/i.test(c.before.slice(-14)) && !c.noun && !scoreResultWordNear(c.nb(3)))`, R`(/Game\s+\d\s*\w*\s*$/i.test(c.before.slice(-14)))`, 'S5', { message: 'S5 lookalike: "won Game 3 105-95"' }],
  ['M-L6c a round name hides a result noun', 'module', '(!c.noun && c.nb(3).some(w => SCORE_ROUND.test(w)))', '(c.nb(3).some(w => SCORE_ROUND.test(w)))', 'S5', { message: 'S5 lookalike: "advanced to the WNBA Finals with a 101-98 victory"' }],
  ['M-L6d "series opener" after a result word hides the final', 'module', "(c.na(3).includes('series') && !scoreResultWordNear(c.nb(3)))", "c.na(3).includes('series')", 'S5', { message: 'S5 lookalike: "won 105-95 in the series opener"' }],
  ['M-L7 "outscoring" with no part of the game named is a comparison', 'module', "|| (c.nb(2).some(w => /^outscor\\w+$/.test(w)) && SCORE_PART_CUE.test(c.before + ' ' + c.after))", "|| c.nb(2).some(w => /^outscor\\w+$/.test(w))", 'S5', { message: 'S5 lookalike: "outscoring Orlando 105-95"' }],
  ['M-L8 any "penalties" or "shootout" in the sentence is the penalty shape', 'module', "c.na(4).some(w => /^(?:aggregate|agg)$/.test(w)) || c.nb(3).some(w => /^(?:aggregate|agg)$/.test(w))", "c.na(4).some(w => /^(?:penalt\\w*|shoot-?out|aggregate|agg)$/.test(w)) || c.nb(3).some(w => /^(?:penalt\\w*|shoot-?out|aggregate|agg)$/.test(w))", 'S5', { message: 'S5 lookalike: "with a late penalty"' }],
  ['M-L8b "4-2 penalty shootout victory" is no longer the penalty shape', 'module', R`    || (!/^\s+(?:draw|tie|stalemate|deadlock)\b/i.test(c.after) && (`, R`    || (false && (`, 'S4', { message: 'S4 exemption "penalties/aggregate"' }],
  ['M-L9 "across all four quarters" is a period score', 'module', R`(?:extra|all|both|four|entire|full)\s|`, R`(?:extra)\s|`, 'S5', { message: 'S5 lookalike: "won 105-95 across all four quarters"' }],
  ['M-L9a "in extra innings" is a part of the game', 'module', R`(?:the\s+)?(?:extra|all|both|four|entire|full)\s|`, R`(?:the\s+)?(?:all|both|four|entire|full)\s|`, 'S5', { message: 'S5 lookalike: "beat Atlanta 7-6 in extra innings"' }],
  ['M-L9c "in 11 innings" is a part of the game', 'module', R`(?:\d+|ten|eleven|`, R`(?:ten|eleven|`, 'S5', { message: 'S5 lookalike: "beat Atlanta 7-6 in 11 innings"' }],
  ['M-L9d "an extra-inning 7-6 victory" is a part of the game', 'module', R` && !/\bextra[-\s]innings?\s+$/i.test(c.before)`, '', 'S5', { message: 'S5 lookalike: "an extra-inning 7-6 victory"' }],
  ['M-L9e "its third straight 105-99 win" is a quarter score', 'module', R` && !/\b(?:straight|consecutive)\s+$/i.test(c.before)`, '', 'S5', { message: 'S5 lookalike: "its third straight 105-99 win"' }],
  ['M-L9f the whole-game test is gone', 'module', '!SCORE_WHOLE_GAME.test(c.after) && ', '', 'S5', { message: 'S5 lookalike: "beat Atlanta 7-6 in 11 innings"' }],
  ['M-L9b a result word right before the pair does not stop "fourth quarter" hiding it', 'module', ' && !scoreResultWordNear(c.nb(2))))],', '))],', 'S5', { message: 'S5 lookalike: "in the fourth quarter, beating Orlando 105-95"' }],
  ['M-L10 "season-opening" is "season"', 'module', R`(?:season|campaign)(?![\w-])`, R`(?:season|campaign)\b`, 'S5', { message: 'S5 lookalike: "a 105-95 season-opening game"' }],
  ['M-L10b "record-setting" is "record"', 'module', R`|teams?|squad|side)(?![\w-])/i.test(c.after)]`, R`|teams?|squad|side)\b/i.test(c.after)]`, 'S5', { message: 'S5 lookalike: "a 105-95 record-setting night"' }],
  ['M-L11 a three-part record with an en-dash is a score', 'module', R`['three-part',      c => /^[-–]\d/.test(c.after) || /\d[-–]$/.test(c.before)],`, R`['three-part',      c => /^-\d/.test(c.after) || /\d-$/.test(c.before)],`, 'S4', { message: 'S4 exemption "three-part"' }],
  // ── the layer and the cut
  ['M-W1 the layer holds its own pair pattern again', 'module', 'const contradictions = scoreContradictions(text, game);', 'const contradictions = [...text.matchAll(/\\b(\\d{1,2})[–-](\\d{1,2})\\b/g)].map(m => `${m[1]}-${m[2]}`).filter(s => s !== `${hs}-${as_}`);', 'S10', { message: 'S10 layer' }],
  ['M-W2 the layer never fires', 'module', 'const contradictions = scoreContradictions(text, game);', 'const contradictions = [];', 'S8', { message: 'S8 chain: a wrong final must fire 2d-score' }],
  ['M-W3 the retry prompt loses the real result', 'module', '`the actual result is ${game.home ?? \'home team\'} ${correct} `', "`the actual result is `", 'S8', { message: 'S8 chain: the retry prompt names' }],
  ['M-W4 the retried text is not used', 'module', "text = retried.trim(); retries++; layers_fired.push('2d-score');", "retries++; layers_fired.push('2d-score');", 'S8', { message: 'S8 chain: the retried text replaces the draft' }],
  ['M-W5 the layer asks for a second retry', 'module', "text = retried.trim(); retries++; layers_fired.push('2d-score');", "text = retried.trim(); retries += 2; layers_fired.push('2d-score');", 'S8', { message: 'S8 chain: one wrong final is one retry' }],
  ['M-G1 a null score switches the layer on', 'module', 'return hs !== null && as_ !== null ? { hs, as: as_ } : null;', "return { hs: hs ?? 'null', as: as_ ?? 'null' };", 'S13', { message: 'S13 gate' }],
  ['M-G2 a numeric string is not a score', 'module', "  if (typeof v === 'string' && /^\\s*\\d{1,3}\\s*$/.test(v)) return String(Number(v));\n", '', 'S13', { message: 'S13 gate: numeric strings are read' }],
  ['M-G3 a four-digit number is a score', 'module', 'v >= 0 && v <= 999 ? String(v) : null;', 'v >= 0 && v <= 99999 ? String(v) : null;', 'S13', { message: 'S13 gate' }],
  ['M-G4 a fractional number is a score', 'module', 'Number.isInteger(v) && v >= 0', 'Number.isFinite(v) && v >= 0', 'S13', { message: 'S13 gate' }],
  ['M-C1 the cut never runs', 'module', '  if (scoreOfGame(game)) {\n    const cut = cutScoreContradictions(text, game);', '  if (false) {\n    const cut = cutScoreContradictions(text, game);', 'S12', { message: 'S12 chain: a retry that keeps the wrong final must not ship it' }],
  ['M-C2 the cut needs a retry slot', 'module', '  if (scoreOfGame(game)) {\n    const cut = cutScoreContradictions(text, game);', '  if (scoreOfGame(game) && retries < maxRetries) {\n    const cut = cutScoreContradictions(text, game);', 'S12', { message: 'S12 chain: with no retry slot left the cut still runs' }],
  ['M-C3 a refused cut is applied anyway', 'module', 'if (!cut.refused) { text = cut.text; layers_fired.push(\'2d-score-cut\'); }', 'if (true) { text = cut.text; layers_fired.push(\'2d-score-cut\'); }', 'S12', { message: 'S12 chain: a lone wrong sentence stays' }],
  ['M-C4 the cut text is not used', 'module', 'if (!cut.refused) { text = cut.text; layers_fired.push(\'2d-score-cut\'); }', 'if (!cut.refused) { layers_fired.push(\'2d-score-cut\'); }', 'S12', { message: 'S12 chain: a retry that keeps the wrong final must not ship it' }],
  ['M-C5 a brief that would be left empty is cut', 'module', '  if (out.trim().length < SCORE_CUT_FLOOR) return { text: full, cut, refused: true };\n', '', 'S12', { message: 'S12 cut: a brief that would be left empty is kept' }],
  ['M-C6 only the first wrong sentence is cut', 'module', 'const drop = new Set(hits.map(h => h.i));', 'const drop = new Set([hits[0].i]);', 'S12', { message: 'S12 cut: two wrong sentences go' }],
  ['M-C7 the earliest gap is always the one kept', 'module', 'if (gap === null || lines(g) > lines(gap)) gap = g;', 'if (gap === null) gap = g;', 'S12', { message: 'S12 cut: a paragraph break is kept' }],
  ['M-C8 the cut reports nothing', 'module', '      score_cut = { cut: cut.cut, refused: cut.refused };', '      score_cut = null;', 'S12', { message: 'S12 chain: the result reports the cut' }],
  ['M-C9 a clean text reports a cut', 'module', '    if (cut.cut.length) {\n      score_cut', '    if (true) {\n      score_cut', 'S12', { message: 'S12 chain: a clean text fires no cut' }],
  // ── the review of 2026-12-29
  ['M-T1 a team that starts with a digit is not a team record', 'module', R`(?:[A-Z][A-Za-z]|\d{2}ers\b)`, R`(?:[A-Z][A-Za-z])`, 'S4', { message: 'S4 exemption "team-record"' }],
  ['M-T2 "to finish 12-10" is not a record', 'module', R` || /\bto\s+(?:finish|end)\s+(?:the\s+(?:year|season)\s+)?(?:at\s+|with\s+(?:an?\s+)?)?$/i.test(c.before)`, '', 'S4', { message: 'S4 exemption "record-before"' }],
  ['M-T3 "and lead the Premier League" is a lead', 'module', R` && !(/^leads?$/.test(w) && /\bleads?\s+(?:the|their|his|its|a|an|them|us|him|her)\b/i.test(c.after.slice(0, 50)))`, '', 'S5', { message: 'S5 lookalike: "and lead the Premier League"' }],
  ['M-T4 "finishing 2-3 with a solo home run" is not a final', 'module', R`    || (/\b(?:finish(?:ed|ing)?|went|going)\s+$/i.test(c.before) && /^\s+with\s+(?:an?|\d+|two|three)\s+(?:(?:solo|two-run|three-run|grand\s+slam)\s+)?(?:home\s*runs?|homers?|RBIs?|hits?|doubles?|triples?|singles?|walks?|strikeouts?|steals?)\b/i.test(c.after))`, '', 'S4', { message: 'S4 exemption "statline"' }],
  ['M-T5 a particle in a team name ends a headline', 'module', R`|&|de|la|le|del|der|van|von|di|da|of|the|and)`, R`|&)`, 'S6', { message: 'S6 headline: a particle in a team name' }],
  ['M-T6 an ampersand in a team name ends a headline', 'module', R`|&|de|la|le|del|der|van|von|di|da|of|the|and)`, R`|de|la|le|del|der|van|von|di|da|of|the|and)`, 'S6', { message: 'S6 headline: an ampersand in a team name' }],
  ['M-T7 a team that starts with a digit is not a headline', 'module', R`^(?:(?:\p{Lu}|\d)[`, R`^(?:(?:\p{Lu})[`, 'S6', { message: 'S6 headline: a team that starts with a digit' }],
  ['M-C-refused the refused cut is not visible', 'module', "\n      else layers_fired.push('2d-score-cut-refused');   // the brief is the one wrong sentence: it ships, and this says so", '', 'S12', { message: 'S12 chain: a refused cut is visible in layers_fired' }],
  ['M-C-gap the gap is not reset after a sentence is kept', 'module', "out += (out ? gap : '') + text.slice(spans[i].s, spans[i].e);\n    gap = null;", "out += (out ? gap : '') + text.slice(spans[i].s, spans[i].e);", 'S12', { message: 'S12 cut gap: a paragraph break is not repeated after the cut' }],
  ['M-C-gapeq of two equal gaps the later is kept', 'module', 'lines(g) > lines(gap)', 'lines(g) >= lines(gap)', 'S12', { message: 'S12 cut gap: of two gaps with the same line count the earlier stays' }],
  ['M-C-floor29 the floor is 29', 'module', 'export const SCORE_CUT_FLOOR = 30;', 'export const SCORE_CUT_FLOOR = 29;', 'S12', { message: 'S12 cut floor: a remainder of 29 characters is refused' }],
  ['M-C-floor31 the floor is 31', 'module', 'export const SCORE_CUT_FLOOR = 30;', 'export const SCORE_CUT_FLOOR = 31;', 'S12', { message: 'S12 cut floor: a remainder of 30 characters is kept' }],
  ['M-C-floorle the floor is "at most 30"', 'module', 'if (out.trim().length < SCORE_CUT_FLOOR)', 'if (out.trim().length <= SCORE_CUT_FLOOR)', 'S12', { message: 'S12 cut floor: a remainder of 30 characters is kept' }],
  ['M-C-header an echoed header is cut like prose', 'module', 'const body = stripEchoedHeader(full), head = full.slice(0, full.length - body.length);', "const body = full, head = '';", 'S12', { message: 'S12 cut header' }],
  ['M-C-string a text that is not a string is read', 'module', "if (typeof full !== 'string') return { text: full, cut: [], refused: false };", '', 'S12', { message: 'S12 cut: a text that is not a string comes back as it was' }],
  ['M-C-order the cut runs before the voice judge', 'module', '  // 2d-score-cut (owner, 2026-12-29', '  if (scoreOfGame(game)) { const early = cutScoreContradictions(text, game); if (!early.refused) text = early.text; }\n  // 2d-score-cut (owner, 2026-12-29', 'S12', { message: 'S12 chain: a wrong final brought back by the voice retry is cut last' }],
  ['M-R1 a retry of any length is used', 'module', 'if (retried && retried.length > 30) {\n        text = retried.trim(); retries++; layers_fired.push(\'2d-score\');', 'if (retried && retried.length > 0) {\n        text = retried.trim(); retries++; layers_fired.push(\'2d-score\');', 'S8', { message: 'S8 retry: a degenerate retry does not replace the draft' }],
  ['M-R2 a 30-character retry is used', 'module', 'if (retried && retried.length > 30) {\n        text = retried.trim(); retries++; layers_fired.push(\'2d-score\');', 'if (retried && retried.length >= 30) {\n        text = retried.trim(); retries++; layers_fired.push(\'2d-score\');', 'S8', { message: 'S8 retry: a 30-character retry is not used' }],
  ['M-R3 the retry is not trimmed', 'module', 'text = retried.trim(); retries++; layers_fired.push(\'2d-score\');', 'text = retried; retries++; layers_fired.push(\'2d-score\');', 'S8', { message: 'S8 retry: the retry is trimmed' }],
  ['M-R4 the retry prompt loses the base prompt', 'module', '      const retryPrompt = prompt +\n        `\\n\\nSCORE CONTRADICTION', '      const retryPrompt = \'\' +\n        `\\n\\nSCORE CONTRADICTION', 'S8', { message: 'S8 chain: the retry prompt is the base prompt' }],
  ['M-R5 a game without names says nothing', 'module', "${game.home ?? 'home team'}", "${game.home ?? ''}", 'S8', { message: 'S8 chain: a game without team names says "home team" and "away team"' }],
  ['M-G1 a string that is not a number is a score', 'module', R`/^\s*\d{1,3}\s*$/.test(v)`, R`/^\s*\w{1,3}\s*$/.test(v)`, 'S13', { message: 'S13 gate: the string' }],
  ['M-G2 the string "0" is not a score', 'module', R`/^\s*\d{1,3}\s*$/.test(v)`, R`/^\s*[1-9]\d{0,2}\s*$/.test(v)`, 'S13', { message: 'S13 gate: "0" as a string is a score' }],
  ['M-G3 999 is not a score', 'module', 'v >= 0 && v <= 999', 'v >= 0 && v <= 998', 'S13', { message: 'S13 gate: 999 is the largest score' }],
  // ── the tables (S15): one representative break each; the row itself pins every entry
  ['M-V1 "edged" is not a result word', 'module', 'edged edging dominated', 'edging dominated', 'S15', { message: 'S15 result word "edged"' }],
  ['M-V2 "romp" is not a result word', 'module', ' masterclass romp exit ', ' masterclass exit ', 'S15', { message: 'S15 result word "romp"' }],
  ['M-V3 "settled" is not a result word', 'module', "handed settled'", "handed'", 'S15', { message: 'S15 result word "settled"' }],
  ['M-V4 "held off" is not a result', 'module', "m.set('held', 'off'); ", '', 'S15', { message: 'S15 result word "held off"' }],
  ['M-V5 "comeback" is not a result noun', 'module', ' result comeback rout blowout shutout', ' result rout blowout shutout', 'S15', { message: 'S15 result noun "comeback"' }],
  ['M-V6 "tie" is not a result noun', 'module', 'draw tie triumph', 'draw triumph', 'S15', { message: 'S15 result noun "tie"' }],
  ['M-V7 "Inc." ends a sentence', 'module', "'n.j', 'inc', 'co']", "'n.j', 'co']", 'S15', { message: 'S15 abbreviation "Inc"' }],
  ['M-V8 "Mt." ends a sentence', 'module', "'st', 'mt', 'ft'", "'st', 'ft'", 'S15', { message: 'S15 abbreviation "Mt"' }],
  ['M-V9 "V." ends a sentence', 'module', "'vs', 'v', 'u.s'", "'vs', 'u.s'", 'S15', { message: 'S15 abbreviation "V"' }],
  ...['“', '"', "'", '‘'].map((ch) => [`M-Q open ${ch}: a sentence cannot open with ${ch}`, 'module', R`(?=[A-Z0-9“"'‘*])`, `(?=[A-Z0-9“"'‘*])`.replace(ch, ''), 'S15', { message: `S15 opening quote "${ch}"` }]),
  ...[['"', '([”’)\\]*_]*)'], ['”', '(["’)\\]*_]*)'], ['’', '(["”)\\]*_]*)'], [')', '(["”’\\]*_]*)'], [']', '(["”’)*_]*)'], ['*', '(["”’)\\]_]*)'], ['_', '(["”’)\\]*]*)']].map(([ch, to]) => [`M-Q close ${ch}: ${ch} after a stop hides it`, 'module', '(["”’)\\]*_]*)', to, 'S15', { message: `S15 closer "${ch}"` }]),
  // ── the workflows, read as a step
  ['M-Y6 guards.yml step does not fail the job', 'guards', '        if: always()\n        run: ' + STEP, '        if: always()\n        continue-on-error: true\n        run: ' + STEP, 'S11', { message: 'S11 workflow: guards.yml step must hold exactly the keys' }],
  ['M-Y7 deploy.yml step is off, with a decoy if: always() in a map', 'deploy', '        if: always()\n        run: ' + STEP, '        if: false\n        env:\n          if: always()\n        run: ' + STEP, 'S11', { message: 'S11 workflow: deploy.yml step must carry "if: always()" at its own level' }],
  ['M-Y8 guards.yml step runs under a shell that does nothing', 'guards', '        if: always()\n        run: ' + STEP, '        if: always()\n        shell: bash -c "true" {0}\n        run: ' + STEP, 'S11', { message: 'S11 workflow: guards.yml step must hold exactly the keys' }],
  ['M-Y9 deploy.yml step is text inside another step', 'deploy', "      - name: Layer 2d-score flags a pair only when it claims this game's final score, and the check can fail\n        if: always()\n        run: " + STEP, "      - name: Wrapper\n        run: |\n          - name: Layer 2d-score flags a pair only when it claims this game's final score, and the check can fail\n            if: always()\n            run: " + STEP, 'S11', { message: 'S11 workflow: deploy.yml step must sit directly under "steps:"' }],
  ['M-Y10 guards.yml job is off', 'guards', '  guards:\n    runs-on: ubuntu-latest\n    steps:', '  guards:\n    if: false\n    runs-on: ubuntu-latest\n    steps:', 'S11', { message: 'S11 workflow: guards.yml job must carry no "if"' }],
  ['M-Y11 deploy.yml job does not fail on a red step', 'deploy', '  deploy:\n    runs-on: ubuntu-latest\n    steps:', '  deploy:\n    continue-on-error: true\n    runs-on: ubuntu-latest\n    steps:', 'S11', { message: 'S11 workflow: deploy.yml job must carry no "if" or "continue-on-error"' }],
  // ── cost
  ['M-P1 one pair reads its whole sentence again', 'module', 'const SCORE_LOOK = 160;', 'const SCORE_LOOK = 1e9;', 'S14', { message: 'S14 cost' }],
  ['M-P1b one pair reads ten times its context', 'module', 'const SCORE_LOOK = 160;', 'const SCORE_LOOK = 1600;', 'S14', { message: 'S14 cost' }],
  ['M-P2 the splitter copies and rescans the whole prefix for every boundary', 'module', 'let k = m.index; while (k > 0 && m.index - k < 12 && /[A-Za-z.]/.test(text[k - 1])) k--;\n    const prev = text.slice(k, m.index);', 'const pm = text.slice(0, m.index).match(/([A-Za-z.]+)$/); const prev = pm ? pm[1] : \'\';', 'S14', { message: 'S14 cost' }],
  ['M-P3 the span pointer restarts for every pair', 'module', 'while (si < spans.length - 1 && m.index >= spans[si].e) si++;', 'si = 0; while (si < spans.length - 1 && m.index >= spans[si].e) si++;', 'S14', { message: 'S14 cost' }],
  // ── the workflows
  ['M-Y1 deploy.yml stops running the check', 'deploy', STEP, 'true', 'S11', { message: 'S11 workflow: deploy.yml' }],
  ['M-Y2 guards.yml stops running the mutants', 'guards', STEP, 'node scripts/check-score-claims.mjs', 'S11', { message: 'S11 workflow: guards.yml' }],
  ['M-Y3 guards.yml runs the step without if: always()', 'guards', '        if: always()\n        run: ' + STEP, '        run: ' + STEP, 'S11', { message: 'S11 workflow: guards.yml step must carry "if: always()"' }],
  ['M-Y4 deploy.yml keeps the command only in a comment', 'deploy', '        run: ' + STEP, '        run: true # ' + STEP, 'S11', { message: 'S11 workflow: deploy.yml step must run exactly' }],
  ['M-Y5 guards.yml renames the step', 'guards', '- name: Layer 2d-score flags a pair only when', '- name: Layer 2d-score is checked when', 'S11', { message: 'S11 workflow: guards.yml has no step named' }],
];

// Each mutant runs the whole check against a copy in its own process. The processes run four at a time (each has its own temp file, so they cannot touch each other),
// a mutant whose child printed NO verdict and does not end is killed at the timeout and counts as a failure (a child that printed its verdict and does not end is read by that
// verdict, with a NOTE: scripts/child-verdict.mjs), and the temp files are removed whatever happens, a signal included.
const CONCURRENCY = 4, TIMEOUT_MS = Number(process.env.SCORE_CLAIMS_MUTATE_TIMEOUT_MS) || 180000;   // the override exists so the report of a hung child can be seen without waiting for one
const scratch = mkdtempSync(path.join(tmpdir(), 'score-claims-mutants-'));
const tmpFiles = [];
const cleanup = () => { for (const f of tmpFiles) { try { unlinkSync(f); } catch { /* already gone */ } } try { rmSync(scratch, { recursive: true, force: true }); } catch { /* already gone */ } };
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(130); });
process.on('exit', cleanup);   // an anchor that fails an assertion leaves no module copy beside the tracked one

const jobs = [];
for (const [idx, [name, target, from, to, expectRow, opts = {}]] of MUTATIONS.entries()) {
  const [file, envName] = target === 'module' ? [MODULE_PATH, 'SCORE_CLAIMS_MODULE'] : target === 'deploy' ? [DEPLOY_YML, 'SCORE_CLAIMS_DEPLOY_YML'] : [GUARDS_YML, 'SCORE_CLAIMS_GUARDS_YML'];
  const text = readFileSync(file, 'utf8');
  const occurrences = typeof from === 'string' ? text.split(from).length - 1 : (text.match(new RegExp(from.source, 'g')) || []).length;
  assert.equal(occurrences, 1, `mutation anchor must appear once (found ${occurrences}): ${name}`);
  const mutated = text.replace(from, () => to);
  assert.notEqual(mutated, text, `mutation was not applied: ${name}`);
  // A module mutant sits beside its source (its imports are relative); a workflow mutant goes to a scratch directory, never into .github/workflows.
  const tmp = target === 'module' ? path.join(path.dirname(file), `.mutant-score-claims-${idx}-${process.pid}${path.extname(file)}`) : path.join(scratch, `${target}-${idx}${path.extname(file)}`);
  writeFileSync(tmp, mutated, 'utf8');
  tmpFiles.push(tmp);
  jobs.push({ name, expectRow, opts, envName, tmp });
}
// A child that has printed its verdict and does not end is read by that verdict, with a NOTE (owner, 2026-12-29: "Yes" to "Should a hung check child count by the verdict it
// printed?"; scripts/child-verdict.mjs). A child that printed none is still a HUNG failure, never a catch. A clean verdict that does not end is SURVIVED, as it would have been.
// Before a child that does not end is killed, whatever its threads were doing is printed (the cause of such a child is not known: outbox/cc-session-2026-12-27-guard-hang-report.md).
const hangDump = (job) => ({ child, exited, afterVerdict, waitedMs }) => {
  console.error([`  HUNG  ${job.name} after ${waitedMs} ms, ${afterVerdict ? 'its verdict printed' : 'no verdict printed'}: ${exited ? 'the process had exited and a stream was still open' : 'the process had not exited'}`, ...dumpProcess(child).lines].join('\n'));
};
// The flag is FIRST on the child's argv: a flag after HERE is an argument of the script and not of node, and would do nothing. Owner, 2026-12-31: "Yes, add the flag to the score harness"
// (after "Yes to no concurrent sparkplug" for the retired-id harness, scripts/mutate-check-retired-model-ids.mjs). This harness lost children the same way on the runner: 36 HUNG lines in
// 27 of 58 guards and deploy logs read on 2026-12-31, every one printed by this step, each after its verdict (docs/CC-CMD-2026-12-31-retired-harness-child-flag.md, the score harness's section).
// The cause of those hangs is NOT established; a test of whether the flag removes them is scripts/harness-hang-count.mjs.
const runJob = (job) => runChild(process.execPath, ['--no-concurrent-sparkplug', HERE], { env: { ...process.env, [job.envName]: job.tmp }, timeoutMs: TIMEOUT_MS, verdictOf: scoreClaimsVerdict, onTimeout: hangDump(job) }).then((r) => ({ job, ...r }));
const results = [];
try {
  let next = 0;
  const worker = async () => { for (;;) { const i = next++; if (i >= jobs.length) return; results[i] = await runJob(jobs[i]); } };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
} finally { cleanup(); }

let caught = 0;
const readByVerdict = [];
const tail = (x) => String(x).trim().split('\n').pop().slice(0, 160);
for (const r of results) {
  const { job, status, stdout, stderr } = r;
  if (r.how === 'timeout') {
    console.error(`MUTANT HUNG (killed at ${TIMEOUT_MS} ms, no verdict printed): ${job.name}`);
    console.error(`    the process ${r.exited ? 'had exited and a stream was still open' : 'had not exited'}; it had written ${stdout.length} bytes to stdout and ${stderr.length} to stderr`);
    console.error(`    last stdout line: ${JSON.stringify(tail(stdout))}; last stderr line: ${JSON.stringify(tail(stderr))}`);
    process.exitCode = 1; continue;
  }
  if (r.how === 'error') { console.error(`MUTANT COULD NOT BE RUN: ${job.name} (${r.error && r.error.message})`); process.exitCode = 1; continue; }
  if (r.how === 'verdict') {
    readByVerdict.push(job.name);
    console.log(`  NOTE  ${job.name}: the child printed its verdict (${status === 0 ? 'clean' : 'red'}) and did not end; it was killed after ${r.ms} ms and read by that verdict (it had written ${stdout.length} bytes to stdout and ${stderr.length} to stderr)`);
  }
  if (status === 0) { console.error(`MUTANT SURVIVED: ${job.name}`); process.exitCode = 1; continue; }
  const redRows = [...String(stderr).matchAll(/^FAIL (S\d+):/gm)].map((m) => m[1]);
  if (!redRows.includes(job.expectRow)) { console.error(`MUTANT CAUGHT FOR THE WRONG REASON: ${job.name} (expected ${job.expectRow}, red rows: ${redRows.join(',') || 'none'}; stderr: ${String(stderr).slice(0, 300)})`); process.exitCode = 1; continue; }
  if (job.opts.message && !String(stderr).includes(job.opts.message)) { console.error(`MUTANT RED IN THE RIGHT ROW BUT NOT BY ITS ASSERTION: ${job.name} (wanted "${job.opts.message}"; stderr: ${String(stderr).slice(0, 400)})`); process.exitCode = 1; continue; }
  console.log(`  ${job.name}: red in ${redRows.join(', ')}`);
  caught++;
}
console.log(`  NOTE  ${readByVerdict.length} of ${MUTATIONS.length} children were read by their verdict and not by their exit${readByVerdict.length ? ` (${readByVerdict.slice(0, 8).join('; ')}${readByVerdict.length > 8 ? `; and ${readByVerdict.length - 8} more` : ''})` : ''}`);
if (readByVerdict.length) console.log(`::warning::check-score-claims --mutate: ${readByVerdict.length} of ${MUTATIONS.length} children printed their verdict and did not end; each was read by its verdict (scripts/child-verdict.mjs, owner 2026-12-29)`);
console.log(`check-score-claims --mutate: ${caught} of ${MUTATIONS.length} mutants caught`);
// Not process.exit(1): everything above went to a pipe, a pipe's writes are queued, and process.exit drops what is still queued. Measured 2026-12-30 (node v22.24.0): 20,000 lines
// to stderr and a slow reader, process.exit(1) delivered 621 and 802 of them in two runs and process.exitCode delivered all 20,000 in both. The full-size double E of
// scripts/child-verdict-doubles.mjs lost the last 'MUTANT HUNG' lines of 154 that way (150 in one run, 100 in another; 154 when run alone).
if (caught !== MUTATIONS.length) process.exitCode = 1;
