#!/usr/bin/env node
// Ask A8 part (i) (CC-CMD-2026-08-23-finality-dimension; owner, 2026-12-21: "Yes, start A8"). The owner's case of 2026-12-17: a brief said a team fell
// "despite their 6-7 home record" -- a record under .500 and worse than that team's own road record. The prompt could not have supported the
// concession: for the NBA the away team's line carried only its road record and the home team's only its home record, so the other half of the
// comparison was nowhere in the prompt. Two changes, both here:
//   (a) src/game-line.js: the NBA game line gives each team the split its line did not carry ("Pistons (15-11 season, 6-7 home, 9-4 road)"); every
//       other sport's line is byte for byte what it was;
//   (b) src/journalism-quality.js: one universal style rule, "- RECORDS:", that says to state a record plainly and not to attach a concession to it
//       unless the Game data line gives both halves of the comparison.
//
// WHAT THIS RUNS, and how each part is run:
//   1. the REAL buildGameLine over three scoreboard events copied whole and verbatim from ESPN (scripts/fixtures/nba-scoreboard-records-a8.json;
//      ids, source and read date inside): the owner's game (Phoenix at Detroit, 2026-12-16, final), a scheduled game and a game in play. The G3 line is
//      asserted against a LITERAL written by hand from the records ESPN served (Suns 12-14, home 7-8, road 5-6; Pistons 15-11, home 6-7, road 9-4);
//      the other two against each event's own `records` read by type.
//   2. the same events given any other league label (NHL, MLB, NFL, CFB, WNBA, EPL): only the own split, exactly as before; and a team with only its
//      own split, a team with no records, and CFB-style record names ('homerecord', 'awayrecord') on an NBA label.
//   3. the line read by what reads it (parsePromptContext, recordClaimHits of A9): the new splits are read as records, and the owner's sentence "fell to
//      15-12 overall" is NOT in the context of the very game it was written about (ESPN: 15-11).
//   4. the style rule: present, universal (every sport label, the unnamed slate, a golf and an unrecognised label), in the variants the leakage layer
//      subtracts, carries no numeral, names the three concession phrases and the two-halves condition.
//   5. the wiring, by source text (proves the call is there, not that it runs; the runs are 1 and 2).
//
// WHAT THIS DOES NOT SHOW (Rule 91): how a real model answers the rule (the rule is an instruction; whether it holds is read by the lab's
// scripts/record-concession-census.mjs over briefs written AFTER the deploy); any NBA event other than these three; the WNBA, NHL, NFL and MLB, which do
// not carry the other split (the census's by-sport table says whether they need it); a 2026-12-21 scoreboard is the only read of the other-split types
// for the live slate (20 of 20 competitors carried total, home and road).
//
// Flags (used by scripts/mutate-record-sentence-a8.mjs, which runs this against broken copies):
//   --line <game-line.js>  --quality <journalism-quality.js>  --fail-fast
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const FAIL_FAST = argv.includes('--fail-fast');
const LINE_PATH = path.resolve(flag('--line') || 'src/game-line.js');
const QUALITY_PATH = path.resolve(flag('--quality') || 'src/journalism-quality.js');
const GL = await import(pathToFileURL(LINE_PATH).href);
const Q = await import(pathToFileURL(QUALITY_PATH).href);
const lineSrc = fs.readFileSync(LINE_PATH, 'utf8');
const fx = JSON.parse(fs.readFileSync(path.resolve('scripts/fixtures/nba-scoreboard-records-a8.json'), 'utf8'));

let passed = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { passed++; console.log(`  ok   ${name}`); return; }
  fail++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  if (FAIL_FAST) { console.log(`\n${fail} failed`); process.exit(1); }
};
const show = (x) => JSON.stringify(x);
const clone = (x) => JSON.parse(JSON.stringify(x));

const [G3, PRE, LIVE] = fx.events;
const comps = (ev) => ev.competitions[0].competitors;
const side = (ev, ha) => comps(ev).find(c => c.homeAway === ha);
const rec = (c, type) => (c.records || []).find(r => r.type === type)?.summary;
const matchup = (line) => line.split(' · ')[0];

console.log('1. the NBA line: each team carries the split its line did not');
check('fixture: three events, one of each state, the owner\'s game first', fx.events.length === 3 && G3.id === '401910119' && ['post', 'pre', 'in'].join() === fx.events.map(e => e.competitions[0].status.type.state).join(), show(fx.events.map(e => [e.id, e.competitions[0].status.type.state])));
check('fixture: every competitor carries total, home and road', fx.events.every(e => comps(e).every(c => ['total', 'home', 'road'].every(t => typeof rec(c, t) === 'string'))));
const g3line = GL.buildGameLine(G3, 'NBA');
check('G3 (Phoenix at Detroit, final): the line names the owner\'s record AND the road record it was never set against', g3line.startsWith('Suns (12-14 season, 5-6 road, 7-8 home) 120 @ Pistons (15-11 season, 6-7 home, 9-4 road) 108 · Final'), g3line.slice(0, 160));
for (const [name, ev] of [['G3', G3], ['scheduled', PRE], ['in play', LIVE]]) {
  const away = side(ev, 'away'), home = side(ev, 'home');
  const m = matchup(GL.buildGameLine(ev, 'NBA'));
  const want = (c, own, other) => `${c.team.shortDisplayName} (${rec(c, 'total')} season, ${rec(c, own)} ${own}, ${rec(c, other)} ${other})`;
  check(`${name}: away label is total, its road split, then its home split (read from the event's own records)`, m.startsWith(want(away, 'road', 'home')), m);
  check(`${name}: home label is total, its home split, then its road split`, m.includes(` @ ${want(home, 'home', 'road')}`), m);
}
check('in play: the score follows the label as before', /\) 87 @ Celtics \(.*\) 88$/.test(matchup(GL.buildGameLine(LIVE, 'NBA'))), matchup(GL.buildGameLine(LIVE, 'NBA')));
check('scheduled: no score in the label, as before', !/\) \d+ @ /.test(matchup(GL.buildGameLine(PRE, 'NBA'))) && !/\) \d+$/.test(matchup(GL.buildGameLine(PRE, 'NBA'))), matchup(GL.buildGameLine(PRE, 'NBA')));
check('the matchup is the only part of the line that moved: G3 minus the matchup is the same line the NHL label gives, up to the period unit', g3line.split(' · ').slice(2).join(' · ').replace(/Q1-Q4/, 'P1-P4') === GL.buildGameLine(G3, 'NHL').split(' · ').slice(2).join(' · '));

console.log('2. no other sport moved');
for (const league of ['NHL', 'MLB', 'NFL', 'CFB', 'WNBA']) {
  const m = matchup(GL.buildGameLine(G3, league));
  check(`${league}: only the own split (away road, home home), exactly as before`, m === 'Suns (12-14 season, 5-6 road) 120 @ Pistons (15-11 season, 6-7 home) 108', m);
}
{
  const m = matchup(GL.buildGameLine(G3, 'EPL'));
  check('EPL (soccer: the home side is first): only the own split, exactly as before', m === 'Pistons (15-11 season, 6-7 home) 108 v Suns (12-14 season, 5-6 road) 120', m);
}
{
  const ev = clone(G3);
  side(ev, 'away').records = side(ev, 'away').records.filter(r => r.type !== 'home');
  side(ev, 'home').records = [];
  const m = matchup(GL.buildGameLine(ev, 'NBA'));
  check('a team without the other split keeps its own only; a team with no records has none', m === 'Suns (12-14 season, 5-6 road) 120 @ Pistons 108', m);
}
{
  const ev = clone(G3);
  for (const c of comps(ev)) c.records = c.records.map(r => ({ ...r, type: r.type === 'home' ? 'homerecord' : r.type === 'road' ? 'awayrecord' : r.type }));
  const m = matchup(GL.buildGameLine(ev, 'NBA'));
  check('CFB-style record names (homerecord, awayrecord) on an NBA label are read for both splits', m === 'Suns (12-14 season, 5-6 road, 7-8 home) 120 @ Pistons (15-11 season, 6-7 home, 9-4 road) 108', m);
}

console.log('3. what reads the line');
{
  const prompt = `Write a FIELD Game Brief for this NBA game.\nStatus: Final. Broadcast: ESPN.\nGame data: ${g3line}\nWrite only from data above. No invented stats.`;
  const ctx = Q.parsePromptContext(prompt);
  check('parsePromptContext reads all three records of each team', show(ctx.teams) === show({ away: { name: 'Suns', records: ['12-14', '5-6', '7-8'] }, home: { name: 'Pistons', records: ['15-11', '6-7', '9-4'] } }), show(ctx.teams));
  const owner = Q.recordClaimHits('The Pistons fell to 15-12 overall despite their 6-7 home record.', ctx);
  check('A9 reads the owner\'s sentence against this game: "15-12" is not in its context (ESPN holds 15-11)', owner.hits.includes('record-claim-not-in-context') && owner.counts['not-in-context'] === 1, show(owner));
  const right = Q.recordClaimHits('The Pistons fell to 15-11 overall.', ctx);
  check('...and the record ESPN holds is accepted', right.hits.length === 0 && right.counts.ok === 1, show(right));
}

console.log('4. the style rule');
const RULE = Q.PROSE_STYLE_RULES.find(r => r.startsWith('- RECORDS:'));
check('the rule exists, once', typeof RULE === 'string' && Q.PROSE_STYLE_RULES.filter(r => r.startsWith('- RECORDS:')).length === 1);
for (const label of ['NBA', 'NHL', 'MLB', 'NFL', 'CFB', 'EPL', 'MLS', 'Golf', 'Tennis', 'Some League Nobody Declared', undefined])
  check(`it reaches ${label === undefined ? 'the unnamed slate' : label}`, Q.proseStyleFor(label).split('\n').includes(RULE));
check('it is among the variants the leakage layer subtracts', Q.styleRuleVariants().includes(RULE));
check('it carries no numeral (an exemplar with a figure is one the model has been measured mining)', !/\d/.test(RULE), RULE);
check('it carries no quoted sentence, only the three concession phrases', (RULE.match(/"[^"]*"/g) || []).join('|') === '"despite"|"even with"|"in spite of"|"despite"', (RULE.match(/"[^"]*"/g) || []).join('|'));
check('it says to state a record plainly, as a fact', /state a team's record plainly, as a fact/.test(RULE));
check('it names the condition: both halves, in the Game data line', /unless the Game data line gives both halves of the comparison/.test(RULE));
check('it names the two comparisons (home against the same team\'s road; a team against its opponent)', /home record set against the same team's road record/.test(RULE) && /a team's record against its opponent's/.test(RULE));
check('it says a record with more losses than wins is never what a loss happened "despite"', /A record with more losses than wins is never what a loss happened "despite"/.test(RULE));
check('it says what to do with one half: state the record and stop', /When only one half is given, state the record and stop\./.test(RULE));

console.log('5. the wiring, by source text');
check('the gate is the NBA label, exactly', lineSrc.split("const bothSplits = league === 'NBA';").length === 2);
check('both labels pass it on', lineSrc.includes('recordSummary(first, soccer, bothSplits)') && lineSrc.includes('recordSummary(second, !soccer, bothSplits)'));
check('recordSummary is called twice and defined once', (lineSrc.match(/recordSummary\(/g) || []).length === 3);

if (fail) { console.log(`\n${fail} failed, ${passed} passed`); process.exit(1); }
console.log(`ok ${passed} assertions`);
