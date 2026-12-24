// Unit & contract tests for src/game-line.js across all sport families.
// Usage: node scripts/game-line-test.mjs
import assert from 'node:assert/strict';
import { buildGameLine, computeLiveGameHash } from '../src/game-line.js';

const team = (abbr, name, homeAway, score, records = [], extra = {}) => ({
  homeAway,
  score: score == null ? undefined : String(score),
  team: { abbreviation: abbr, shortDisplayName: name },
  records,
  ...extra,
});

// 1. NBA scheduled with odds + home/road splits
const nbaPre = {
  id: '401800001',
  competitions: [{
    status: { type: { state: 'pre', description: 'Scheduled' } },
    venue: { fullName: 'Rocket Mortgage FieldHouse', indoor: true },
    broadcasts: [{ names: ['ESPN'] }],
    odds: [{ details: 'CLE -1.5', overUnder: 239.5, provider: { name: 'DraftKings' } }],
    competitors: [
      team('CLE', 'Cavaliers', 'home', null, [{ type: 'total', summary: '15-3' }, { type: 'home', summary: '9-1' }]),
      team('BOS', 'Celtics', 'away', null, [{ type: 'total', summary: '14-4' }, { type: 'road', summary: '6-2' }]),
    ],
  }],
};
const nbaLine = buildGameLine(nbaPre, 'NBA');
assert.match(nbaLine, /Celtics \(14-4 season, 6-2 road\) @ Cavaliers \(15-3 season, 9-1 home\)/);
assert.match(nbaLine, /Line \(DraftKings\): CLE -1\.5, O\/U 239\.5/);
assert.match(nbaLine, /\[indoor\]/);

// 2. CFB live with homerecord/awayrecord/vsconf, Top-25 rank, unranked 99 suppressed, linescores, red zone situation
const cfbLive = {
  id: '401800002',
  competitions: [{
    status: { displayClock: '4:12', period: 3, type: { state: 'in', description: 'In Progress' } },
    venue: { fullName: 'Ohio Stadium', indoor: false },
    broadcasts: [{ names: ['FOX'] }],
    situation: { downDistanceText: '3rd & 4 at MICH 14', isRedZone: true, lastPlay: { text: 'Howard pass complete for 11 yds' } },
    competitors: [
      team('OSU', 'Ohio State', 'home', 28,
        [{ type: 'total', summary: '10-1' }, { type: 'homerecord', summary: '6-0' }, { type: 'vsconf', summary: '7-1' }],
        { curatedRank: { current: 2 }, linescores: [{ displayValue: '7' }, { displayValue: '14' }, { displayValue: '7' }] }),
      team('MICH', 'Michigan', 'away', 10,
        [{ type: 'total', summary: '6-5' }, { type: 'awayrecord', summary: '2-3' }, { type: 'vsconf', summary: '4-4' }],
        { curatedRank: { current: 99 }, linescores: [{ displayValue: '3' }, { displayValue: '7' }, { displayValue: '0' }] }),
    ],
  }],
};
const cfbLine = buildGameLine(cfbLive, 'CFB');
assert.match(cfbLine, /Michigan \(6-5 season, 2-3 road, 4-4 conf\) 10 @ #2 Ohio State \(10-1 season, 6-0 home, 7-1 conf\) 28/);
assert.doesNotMatch(cfbLine, /#99/);
assert.match(cfbLine, /3rd & 4 at MICH 14 \[red zone\]/);
assert.match(cfbLine, /Q1-Q3: 3-7, 7-14, 0-7/);

// 3. Soccer final (EPL) — Home v Away order + goal scorers + red card (yellow card ignored)
const eplPost = {
  id: '401800003',
  competitions: [{
    status: { type: { state: 'post', description: 'Final' } },
    venue: { fullName: 'Emirates Stadium', indoor: false },
    broadcasts: [{ names: ['NBC'] }],
    details: [
      { scoringPlay: true, type: { text: 'Goal - Header' }, clock: { displayValue: "40'" }, athletesInvolved: [{ shortName: 'B. Saka' }] },
      { scoringPlay: false, type: { text: 'Yellow Card' }, clock: { displayValue: "43'" }, athletesInvolved: [{ shortName: 'D. Rice' }] },
      { scoringPlay: true, type: { text: 'Penalty - Scored' }, clock: { displayValue: "67'" }, athletesInvolved: [{ shortName: 'C. Palmer' }] },
      { scoringPlay: false, type: { text: 'Red Card' }, clock: { displayValue: "78'" }, athletesInvolved: [{ shortName: 'M. Caicedo' }] },
    ],
    competitors: [
      team('ARS', 'Arsenal', 'home', 1, [{ type: 'total', summary: '8-3-1' }]),
      team('CHE', 'Chelsea', 'away', 1, [{ type: 'total', summary: '6-4-2' }]),
    ],
  }],
};
const eplLine = buildGameLine(eplPost, 'EPL');
assert.match(eplLine, /^Arsenal \(8-3-1 season\) 1 v Chelsea \(6-4-2 season\) 1/);
assert.match(eplLine, /Goals: B\. Saka 40', C\. Palmer 67' \(pen\)/);
assert.match(eplLine, /Red cards: M\. Caicedo 78'/);
assert.doesNotMatch(eplLine, /D\. Rice/);
// An entry that names neither side keeps the plain wording: nobody's team is guessed (the events above carry no team ids).
const eplOwn = structuredClone(eplPost);
eplOwn.competitions[0].details.push({ scoringPlay: true, type: { text: 'Own Goal' }, clock: { displayValue: "80'" }, athletesInvolved: [{ shortName: 'W. Saliba' }] });
assert.match(buildGameLine(eplOwn, 'EPL'), /W\. Saliba 80' \(OG\)/);

// 4. MLB live with probables + bases/outs/count
const mlbLive = {
  id: '401800004',
  competitions: [{
    status: { period: 7, type: { state: 'in', description: 'Top 7th' } },
    venue: { fullName: 'Fenway Park', indoor: false },
    broadcasts: [{ names: ['NESN'] }],
    situation: { outs: 2, balls: 3, strikes: 2, onFirst: true, onThird: true, lastPlay: { text: 'Foul ball' } },
    competitors: [
      team('BOS', 'Red Sox', 'home', 3, [{ type: 'total', summary: '82-70' }], {
        probables: [{ athlete: { displayName: 'Brayan Bello' }, statistics: [{ abbreviation: 'W', displayValue: '14' }, { abbreviation: 'L', displayValue: '8' }, { abbreviation: 'ERA', displayValue: '3.45' }] }],
        linescores: [{ displayValue: '1' }, { displayValue: '0' }, { displayValue: '2' }],
      }),
      team('NYY', 'Yankees', 'away', 2, [{ type: 'total', summary: '88-64' }], {
        probables: [{ athlete: { displayName: 'Gerrit Cole' }, statistics: [{ abbreviation: 'W', displayValue: '15' }, { abbreviation: 'L', displayValue: '5' }, { abbreviation: 'ERA', displayValue: '2.91' }] }],
        linescores: [{ displayValue: '0' }, { displayValue: '2' }, { displayValue: '0' }],
      }),
    ],
  }],
};
const mlbLine = buildGameLine(mlbLive, 'MLB');
assert.match(mlbLine, /2 out, 3-2 count, on 1st\/3rd/);
assert.match(mlbLine, /Probables: Gerrit Cole \(NYY, 15-5, 2\.91 ERA\), Brayan Bello \(BOS, 14-8, 3\.45 ERA\)/);

// 5. Individual sport (Golf) MUST be refused (returns null)
const golfEv = {
  id: '401800005',
  competitions: [{
    status: { type: { state: 'in', description: 'In Progress' } },
    competitors: [
      { athlete: { displayName: 'Scottie Scheffler' }, score: '-15' },
      { athlete: { displayName: 'Rory McIlroy' }, score: '-14' },
      { athlete: { displayName: 'Xander Schauffele' }, score: '-13' },
    ],
  }],
};
assert.equal(buildGameLine(golfEv, 'PGA Tour'), null);

// 6. computeLiveGameHash inflection-point stability (NBA: 1 basket in same quarter/bucket stays identical; lead change or quarter change updates)
const mkNba = (period, h, a) => ({
  id: '401800009',
  competitions: [{
    status: { period, type: { state: 'in', description: 'In Progress' } },
    competitors: [{ score: String(h) }, { score: String(a) }],
  }],
});
assert.equal(computeLiveGameHash(mkNba(2, 42, 38), 'NBA'), computeLiveGameHash(mkNba(2, 44, 38), 'NBA'), 'single basket inside same bucket should not re-enqueue');
assert.notEqual(computeLiveGameHash(mkNba(2, 42, 38), 'NBA'), computeLiveGameHash(mkNba(3, 42, 38), 'NBA'), 'period transition must re-enqueue');
assert.notEqual(computeLiveGameHash(mkNba(2, 42, 38), 'NBA'), computeLiveGameHash(mkNba(2, 42, 45), 'NBA'), 'lead change must re-enqueue');

// 7. At half time ESPN still sends the last down and distance (401874413, 2026-12-24: down 2, distance 10, no text, last play "End of Half."). Neither form is printed; at any other break the down
// carries over and is printed.
const cfbBreak = (description, situation) => ({
  id: '401874413',
  competitions: [{
    status: { period: 2, displayClock: '0:00', type: { state: 'in', description } },
    competitors: [team('AFA', 'Air Force', 'home', 21), team('UTSA', 'UTSA', 'away', 0)],
    situation,
  }],
});
const leftover = { down: 2, distance: 10, isRedZone: false, lastPlay: { text: 'End of Half.' } };
for (const situation of [leftover, { ...leftover, downDistanceText: '2nd & 10 at AF 31' }]) {
  const half = buildGameLine(cfbBreak('Halftime', situation), 'CFB');
  assert.doesNotMatch(half, /2 & 10|2nd & 10/, 'half time prints no down and distance');
  assert.match(half, /Halftime .* Last play: End of Half\./);
}
assert.match(buildGameLine(cfbBreak('End of Period', { ...leftover, downDistanceText: '2nd & 10 at AF 31' }), 'CFB'), /2nd & 10 at AF 31/);
assert.match(buildGameLine(cfbBreak('In Progress', leftover), 'CFB'), /2 & 10/);

console.log('game-line-test: ALL 6 SPORT-FAMILY & HASH ASSERTIONS PASSED');
