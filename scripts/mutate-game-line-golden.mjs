#!/usr/bin/env node
// Each part of the line, broken on purpose, must turn check-game-line-golden.mjs red (Rule 90).
//
// A break is applied to a COPY of src/game-line.js and src/game-facts.js in a temporary directory; the check reads
// them through GAME_LINE_SRC. Every anchor must occur exactly once across the two, or nothing was broken and the
// harness fails.
// A break whose variant no real event in the fixture shows cannot be caught: it is listed as not
// exercised, never counted as caught.
//
// SCOPE: function (scoreboardFacts|buildGameLineParts)\(
// (The two files that read an event for the line and word it. Both are broken here.)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const check = path.join(here, 'check-game-line-golden.mjs');
const FILES = ['src/game-line.js', 'src/game-facts.js'];
const source = Object.fromEntries(FILES.map(f => [path.basename(f), readFileSync(path.join(here, '..', f), 'utf8')]));
const NAMES = Object.keys(source);
const golden = JSON.parse(readFileSync(path.join(here, 'fixtures', 'game-line-variants-golden.json'), 'utf8'));
const covered = new Set(golden.covered);

// [name, the variant that must be in the fixture for this break to show, text to find, text to put]
const BREAKS = [
  ['season record word', 'record:season', '`${total} season`', '`${total} total`'],
  ['home and road words swapped', 'record:home', "`${split} ${isHome ? 'home' : 'road'}`", "`${split} ${isHome ? 'road' : 'home'}`"],
  ['NBA second split dropped', 'record:both-splits', "const bothSplits = league === 'NBA';", 'const bothSplits = false;'],
  ['conference word', 'record:conference', '`${conf} conf`', '`${conf} conference`'],
  ['rank mark', 'rank', '? `#${r} ` :', '? `(${r}) ` :'],
  ['home score dropped', 'soccer:post', "const homeScore = home.score ?? '';", "const homeScore = '';"],
  ['status word', 'soccer:pre', 'const parts = [matchup, status];', 'const parts = [matchup, status.toUpperCase()];'],
  ['live prefix', 'live', '`Live: ${situation}`', '`Now: ${situation}`'],
  ['live clock dropped', 'live', 'clock: comp.status?.displayClock || null,', 'clock: null,'],
  ['down and distance dropped', 'live:down-and-distance', 'if (!halfTime && sit.downDistanceText) {', 'if (false) {'],
  ['red zone mark', 'live:red-zone', "sit.downDistanceText + (sit.isRedZone ? ' [red zone]' : '')", 'sit.downDistanceText'],
  ['outs word', 'live:count-and-outs', '`${sit.outs} out`', '`${sit.outs} outs`'],
  ['runners word', 'live:runners', "`on ${bases.join('/')}`", "`at ${bases.join('/')}`"],
  ['last play words', 'live:last-play', '`Last play: ${lastText.slice(0, 110)}`', '`Last: ${lastText.slice(0, 110)}`'],
  ['last play not cut', 'live:last-play-cut', 'lastText.slice(0, 110)', 'lastText'],
  ['period unit', 'linescores:periods', "league === 'NHL' ? 'P' :", "league === 'NHL' ? 'Q' :"],
  ['quarter unit', 'linescores:quarters', "league === 'MLB' ? 'Inn' : 'Q';", "league === 'MLB' ? 'Inn' : 'Qtr';"],
  ['inning unit', 'linescores:innings', "league === 'MLB' ? 'Inn' :", "league === 'MLB' ? 'I' :"],
  ['innings not shortened', 'linescores:innings-shortened', 'pairs.length > 9', 'pairs.length > 99'],
  ['period scores swapped', 'linescores:quarters', 'pairs.push(`${v1}-${v2}`)', 'pairs.push(`${v2}-${v1}`)'],
  ['goals word', 'soccer:goal', '`Goals: ${goals', '`Scorers: ${goals'],
  ['penalty mark', 'soccer:penalty', "' (pen)'", "' (p)'"],
  ['own goal mark', 'soccer:own-goal', '(OG, for ${team})', '(og, for ${team})'],
  ['red cards word', 'soccer:red-card', '`Red cards: ${reds', '`Sent off: ${reds'],
  ['team not named after the player', 'soccer:goal', '`${e.player} (${team})`', 'e.player'],
  ['the two team names swapped', 'soccer:goal', "(e.side === 'home' ? home.shortName", "(e.side === 'home' ? away.shortName"],
  ['own goal worded as the scorer team', 'soccer:own-goal', 'if (e.ownGoal && team)', 'if (false)'],
  ['reader: side of the home team not read', 'soccer:goal', "is(home) ? ['home', home]", "false ? ['home', home]"],
  ['reader: red card side not read', 'soccer:red-card', 'redCards.push({ player, clock, ...sideOf(d) });', 'redCards.push({ player, clock });'],
  ['the game\u2019s leader list not read', 'leaders:game', '(comp.leaders || []).slice(0, 3)', '[].slice(0, 3)'],
  ['the game\u2019s leaders given to both sides', 'leaders:game', 'lg.leaders?.find(l => teamId && l.team?.id === teamId)', 'lg.leaders?.[0]'],
  ['only the first of the game\u2019s categories read', 'leaders:game', '(comp.leaders || []).slice(0, 3)', '(comp.leaders || []).slice(0, 1)'],
  ['reader: shootout kicks counted as goals', 'soccer:goal', 'if (!d?.shootout) goals.push', 'goals.push'],
  ['odds provider dropped', 'odds:provider', '` (${o.provider})`', "''"],
  ['over under word', 'odds:over-under', '`O/U ${o.overUnder}`', '`OU ${o.overUnder}`'],
  ['venue dropped', 'venue', 'if (venueName) parts.push(`${venueName}${indoorFlag}`);', ''],
  ['indoor mark dropped', 'venue:indoor', 'parts.push(`${venueName}${indoorFlag}`)', 'parts.push(venueName)'],
  ['no broadcast fallback', 'broadcast:none-listed', "|| String(league || '').toUpperCase();", "|| '';"],
  ['series joiner', 'series:summary', "[roundName, seriesSummary].filter(Boolean).join(' — ')", "[roundName, seriesSummary].filter(Boolean).join(' - ')"],
  ['note headline dropped', 'note:in-place-of-round', 'note: comp.notes?.[0]?.headline || null,', 'note: null,'],
  ['leader window always Season', 'leaders:game', "window: state === 'pre' ? 'Season' : 'Game'", "window: 'Season'"],
  ['leader item punctuation', 'leaders:season', '`${it.player} ${it.value}', '`${it.player}: ${it.value}'],
  ['two leader categories only', 'leaders:season', 'own.slice(0, 3)', 'own.slice(0, 2)'],
  ['pitcher record punctuation', 'probables:record-and-era', '`${wins}-${losses}, ${era} ERA`', '`${wins}/${losses}, ${era} ERA`'],
  ['starter team dropped', 'probables:name-only', ': `${player} (${teamAbbr})`', ': `${player}`'],
  ['soccer printed away first', 'label:EPL', '`${firstLabel} v ${secondLabel}`', '`${secondLabel} v ${firstLabel}`'],
  ['reader: road record not read', 'record:road', "record('road', 'awayrecord')", "record('road-none')"],
  ['reader: venue not read', 'venue', 'name: comp.venue?.fullName || null', 'name: null'],
  ['reader: series not read', 'series:summary', 'series: comp.series?.summary || comp.series?.type?.text || null,', 'series: null,'],
  ['reader: goals not recognised', 'soccer:goal', 'if (d?.scoringPlay || /goal/i.test(typeText)) {', 'if (false) {'],
  ['reader: situation not read', 'live', 'situation: situationFacts(comp.situation),', 'situation: null,'],
  ['reader: odds not read', 'odds:provider', 'const odds = Array.isArray(comp.odds) ? comp.odds[0] : null;', 'const odds = null;'],
  ['the line builder reads the event itself', 'label:NBA', 'const { home, away } = facts;', 'const { home, away } = facts; const own = ev.competitions;',
    /^FAIL the line builder reads the event only through scoreboardFacts$/m],
  ['individual sports not refused', 'refused:individual-sport', 'if (teams.length !== 2 || !teams[0]?.team || !teams[1]?.team) return null;', 'if (teams.length < 2) return null;'],
];

const run = dir => spawnSync(process.execPath, [check], { env: { ...process.env, ...(dir ? { GAME_LINE_SRC: dir } : {}) }, encoding: 'utf8' });

const control = run(null);
if (control.status !== 0) { console.log(control.stdout); console.log('FAIL: the unbroken source does not pass'); process.exit(1); }

let caught = 0, wrong = 0;
const skipped = [];
for (const [name, variant, find, put, expected = /^FAIL case \d+ .*line is byte-identical$/m] of BREAKS) {
  const counts = NAMES.map(f => source[f].split(find).length - 1);
  const times = counts.reduce((a, b) => a + b, 0);
  if (times !== 1) { wrong++; console.log(`FAIL ${name}: anchor occurs ${times} times, nothing was broken`); continue; }
  const target = NAMES[counts.indexOf(1)];
  if (!covered.has(variant)) { skipped.push(`${name} (${variant})`); continue; }
  const dir = mkdtempSync(path.join(tmpdir(), 'game-line-'));
  try {
    for (const f of NAMES) writeFileSync(path.join(dir, f), f === target ? source[f].replace(find, () => put) : source[f]);
    writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}\n');
    const r = run(dir);
    // caught means the check reached its own verdict and it was red; a crash is not a catch
    if (r.status !== 0 && expected.test(r.stdout)) caught++;
    else { wrong++; console.log(`FAIL ${name}: not caught (exit ${r.status})\n${(r.stderr || '').slice(0, 300)}`); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
console.log(`${wrong ? 'FAIL' : 'PASS'}: ${caught} of ${BREAKS.length - skipped.length} breaks caught, on a clean control`);
console.log(`not exercised (no real event shows it): ${skipped.join('; ') || 'none'}`);
process.exit(wrong ? 1 : 0);
