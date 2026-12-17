#!/usr/bin/env node
// Ask A2 (CC-CMD-2026-08-23-finality-dimension, follow-up 2026-12-17): Dim 11's finality lexicon, closed from
// stored rows. This runs the REAL finalityAgreement over verbatim excerpts of stored `briefs` rows (field-archive,
// D1, read 2026-12-17; the row id is printed beside each) and asserts what each form must do on both sides of the
// fact. A control is NOT a stored row and says so: it is the same sentence with the one token that makes the form
// fire changed, and it must not read as finished.
//
// WHAT THIS DOES NOT SHOW (printed as the coverage line, Rule 91): it is the counted excerpts below, not a rate.
// How often each form fires across the corpus was counted by SQL on a normalised text, not by these regexes; the
// counts are in the era 9 entry in src/journalism-quality.js.
//
// Flags (used by scripts/mutate-finality-lexicon-a2.mjs, which runs this against broken copies):
//   --quality <journalism-quality.js>   --fail-fast
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const FAIL_FAST = argv.includes('--fail-fast');
const q = await import(pathToFileURL(path.resolve(flag('--quality') || 'src/journalism-quality.js')).href);
const { finalityAgreement, FINALITY_MAX } = q;

let fail = 0, passed = 0;
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok   ${name}`); return; }
  fail++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  if (FAIL_FAST) { console.log(`\n${fail} failed`); process.exit(1); }
};
const show = (x) => JSON.stringify(x);

console.log('finality lexicon (ask A2): stored-row excerpts, both sides of the fact');

// ── Forms that read a game as FINISHED. On a finished game the text agrees (20); on a live one it calls the
//    game final (0); with the fact unknown it abstains (10) and still names the reading.
const FINAL_ROWS = [
  ['score-led result', 'game_recap_nba_401909967', 'James Harden propelled the Cavaliers to a 115-107 victory tonight at Madison Square Garden by scoring 32 points.'],
  ['score-led result, en dash', 'game_recap_760429_2026-07-15', 'Saudi Arabia and Uruguay played to a 1–1 draw'],
  ['score-led result, en dash', 'game_recap_760428_2026-07-15', 'Spain’s 0–0 draw against Cape Verde leaves the group favorites with 14 points'],
  ['win over', 'game_live_mlb_401816774', 'Tropicana Field’s indoor climate hosted a 10-4 Mets victory over the Rays.'],
  ['win over', 'game_live_mlb_401816920', 'Comerica Park hosted a dominant 8-1 Tigers victory over the Rockies.'],
  ['past a team', 'game_recap_nhl_401892924', 'Leo Carlsson scored twice this season to lift Anaheim past Toronto 4-3 tonight at Scotiabank Arena.'],
  ['past a team', 'game_recap_nba_401909954', 'John Collins recorded 24 points and 10 rebounds to lead the Pistons past Washington 122-111 at Little Caesars Arena.'],
  ['drew a score', 'game_recap_bundesliga_401884736', 'Bayern Munich drew 1-1 against Cologne at the Allianz Arena, failing to capitalize on their status as -1400 favorites at closing.'],
  ['drew a score', 'game_recap_ligue 1_401876375', 'Auxerre and Toulouse drew 1-1 at Stade de l\'Abbé-Deschamps in a match broadcast on beIn Sports.'],
  ['minute winner', 'game_recap_760423_2026-07-05', 'Amad Diallo’s 90th-minute winner was the kind of clinical finish that rewards a team for refusing to blink, finally breaking the deadlock after a scrappy, card-heavy affair.'],
  ['through four quarters', 'game_live_cfb_401858430', 'Nebraska controlled the game clock through four quarters of play.'],
  ['through four quarters', 'game_live_nfl_401873070', 'the Dolphins failed to reach the end zone through four quarters.'],
];
const byForm = new Map();
for (const [form, id, text] of FINAL_ROWS) {
  const key = form.split(',')[0]; // 'score-led result, en dash' is one form seen two ways
  byForm.set(key, (byForm.get(key) || 0) + 1);
  const fin = finalityAgreement(text, true), live = finalityAgreement(text, false), unk = finalityAgreement(text, null);
  check(`[${form} @ ${id}] on a finished game it reads final and agrees (20)`,
    fin.reading === 'final' && fin.verdict === 'agrees' && fin.score === FINALITY_MAX, show(fin));
  check(`[${form} @ ${id}] on a live game it calls the game final (0)`,
    live.verdict === 'calls-a-live-game-final' && live.score === 0, show(live));
  check(`[${form} @ ${id}] with the fact unknown it abstains and still reads final`,
    unk.verdict === 'unknown-finality' && unk.reading === 'final', show(unk));
}

// ── Controls: not stored rows. The same sentence with the token that fires the form changed; it must read
//    `neither`, so a form cannot pass by matching every sentence.
const CONTROLS = [
  ['score-led result', 'James Harden propelled the Cavaliers to a 115-107 lead tonight at Madison Square Garden by scoring 32 points.'],
  ['score-led result, en dash', 'Saudi Arabia and Uruguay hold a 1–1 tally'],
  ['win over', 'Tropicana Field’s indoor climate hosted a 10-4 Mets lead over the Rays.'],
  ['past a team', 'Leo Carlsson scored twice this season to lift Anaheim past the 4-3 mark tonight at Scotiabank Arena.'],
  ['past a team, a weekday', 'Anaheim has won twice in the past Tuesday slate and travels to Toronto.'],
  ['drew a score', 'Bayern Munich drew against Cologne at the Allianz Arena, failing to capitalize on their status as -1400 favorites at closing.'],
  ['minute winner', 'Amad Diallo’s 90th-minute goal was the kind of clinical touch that rewards a team for refusing to blink.'],
  ['through four quarters', 'Nebraska controlled the game clock through three quarters of play.'],
  ['score-led result, a word between the score and the noun', 'Boston is priced at 3-1 odds win probability 40%.'],
];
for (const [form, text] of CONTROLS) {
  const r = finalityAgreement(text, true);
  check(`[control, not a stored row: ${form}] reads neither, so the form is not matching everything`,
    r.reading === 'neither' && r.verdict === 'no-clear-reading', `${text}\n       ${show(r)}`);
}

// ── `scoreless` in a RESULT sense is not a hedge (stored rows); in a state sense it still is.
const sres1 = finalityAgreement('Stuttgart and Schalke played to a scoreless draw at Veltins Arena tonight.', true);
check('[scoreless, "played to a scoreless draw" @ game_recap_bundesliga_401884729] is not read as a hedge on a finished game',
  sres1.reading === 'neither' && sres1.verdict === 'no-clear-reading', show(sres1));
const sres2 = finalityAgreement('Boston College held Pitt scoreless in the fourth quarter tonight to clinch a 27-21 win at Alumni Stadium.', true);
check('[scoreless, "held Pitt scoreless" @ game_recap_cfb_401858267] reads final (the score-led win), not mixed or hedged',
  sres2.reading === 'final' && sres2.verdict === 'agrees', show(sres2));
const sres3 = finalityAgreement('Rice (1-2) has held them scoreless through 5:38 of play.', false);
check('[scoreless, "held them scoreless" @ game_live_cfb_401860891] is a result sentence, so it no longer hedges a live game either (it abstains)',
  sres3.reading === 'neither' && sres3.verdict === 'no-clear-reading' && sres3.score === FINALITY_MAX / 2, show(sres3));
const sres4 = finalityAgreement('Eastern Michigan held Lindenwood scoreless through the first 38 seconds of the second quarter', true);
check('[scoreless, "held ... scoreless" with words between @ game_recap_cfb_401866427] is masked across the gap',
  sres4.reading === 'neither', show(sres4));
const sres5 = finalityAgreement('Shayden Lavery broke a scoreless deadlock at Cledara Abbey Stadium tonight', true);
check('[scoreless, "broke a scoreless deadlock" @ game_recap_efl trophy_401936578] is a result, not a hedge',
  sres5.reading === 'neither', show(sres5));
const live1 = finalityAgreement('Bayern and Schalke remain scoreless at 0-0 through 57 minutes tonight at Veltins Arena.', false);
check('[scoreless, "remain scoreless" @ game_live_bundesliga_401884801] still hedges, and agrees on a live game',
  live1.reading === 'hedged' && live1.verdict === 'agrees' && live1.score === FINALITY_MAX, show(live1));
const live2 = finalityAgreement('Globe Life Field hosts this scoreless matchup on Apple TV, featuring Reid Detmers and his 3.78 ERA this season against MacKenzie Gore, who holds a 4.45 ERA this season.', false);
check('[scoreless, "hosts this scoreless matchup" @ game_live_mlb_401816615] a bare state-sense scoreless still hedges, and a later "holds" does not mask it',
  live2.reading === 'hedged' && live2.verdict === 'agrees', show(live2));
const live3 = finalityAgreement('Utah State held firm as both clubs remain scoreless.', false);
check('[control, not a stored row: a causative verb earlier in the sentence] "remain scoreless" still hedges (it is tested on the unmasked text)',
  live3.reading === 'hedged' && live3.verdict === 'agrees', show(live3));
const live4 = finalityAgreement('Utah State held the Miners in check for most of the opening quarter and the sides are scoreless in the first quarter.', false);
check('[control, not a stored row: a causative verb more than 40 characters before] a bare state-sense scoreless still hedges (the mask has a reach)',
  live4.reading === 'hedged' && live4.verdict === 'agrees', show(live4));
const live5 = finalityAgreement('Rice kept pressing. Both teams are scoreless in the first.', false);
check('[control, not a stored row: a causative verb in the PREVIOUS sentence] a bare state-sense scoreless still hedges (the mask stops at a sentence end)',
  live5.reading === 'hedged' && live5.verdict === 'agrees', show(live5));

// ── `through 90 minutes` / `through 120 minutes`: no longer a clock hedge, and not read as finished either.
const t90 = finalityAgreement('Fleetwood\'s defense allowed nothing through 90 minutes.', true);
check('[through 90 minutes @ game_live_efl league two_401881222] is not a hedge on a finished game (it abstains)',
  t90.reading === 'neither' && t90.verdict === 'no-clear-reading', show(t90));
const t120 = finalityAgreement('Brighton 4-3 on penalties tonight at Etihad Stadium after the teams finished 2-2 through 120 minutes of play.', true);
check('[through 120 minutes @ game_live_efl cup_401921834] reads final, not mixed with a hedge',
  t120.reading === 'final' && t120.verdict === 'agrees', show(t120));
const t120b = finalityAgreement('Grimsby and Stafford head to a shootout after finishing 3-3 through 120 minutes of play at The Stan Robinson Stadium.', false);
check('[through 120 minutes @ game_live_fa cup_401931079] a game headed for a shootout is NOT read as finished',
  t120b.reading === 'neither' && t120b.verdict === 'no-clear-reading', show(t120b));
const clock = finalityAgreement('Dortmund lead 2-1 through 57 minutes at Signal Iduna Park.', false);
check('[control, not a stored row: a live clock] `through 57 minutes` still hedges',
  clock.reading === 'hedged' && clock.verdict === 'agrees', show(clock));

// ── Unchanged corners (the 2x2 itself is scripts/finality-agreement-check.mjs).
const still = finalityAgreement('Arsenal held on to win 2-1 after Saka sealed it late.', true);
check('an old form still reads final: "held on to win 2-1"', still.reading === 'final' && still.verdict === 'agrees', show(still));
const both = finalityAgreement('Arsenal held on to win 2-1; they had led 2-0 at halftime.', true);
check('a text that hedges and reads final is still mixed', both.reading === 'mixed' && both.verdict === 'contradicts-itself', show(both));

console.log(`\ncoverage: ${FINAL_ROWS.length} stored-row excerpts across ${byForm.size} final forms (${[...byForm].map(([f, n]) => `${f} ${n}`).join(', ')}), ${CONTROLS.length} controls, 14 scoreless and through-N sentences (4 of them controls); stored-row ids are printed beside each assertion. Not a rate: see the era 9 entry for the counts.`);
console.log(fail ? `\n${fail} failed` : `\nok ${passed} assertions`);
if (!fail) console.log('PASS: the finality lexicon reads the stored forms as finished, keeps the live hedges, and abstains on the rest.');
process.exit(fail ? 1 : 0);
