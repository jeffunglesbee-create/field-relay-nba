#!/usr/bin/env node
// Checks for src/archive-finalize.js (docs/CC-CMD-2026-07-16-dead-hours-bypass.md "2026-12-21: the finalize step", and docs/CC-CMD-2026-12-21-finalize-single-source.md): the yesterday catch-up, against a REAL SQLite
// (node:sqlite) for the reads, with a fake ESPN and a fake /archive/game that records what was POSTed. Also reads src/index.js: LEAGUES is declared once at module scope and handed to the module, the dead-hours
// branch and the live-hours catch-up each call the module once, and no second copy of the sweep is left.
// Usage: node scripts/check-archive-finalize.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { BODY_KEYS, finalizeYesterday, yesterdayKeyOf, countUnfinalized, alreadyScored, bodyFor } from '../src/archive-finalize.js';

const bad = [];
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };

const DAY = '2026-12-20';
// a league table shaped like the cron's, with an individual-competitor row the sweep must not ask ESPN about
const LEAGUES_T = [{ sport: 'basketball', league: 'nba', label: 'NBA' }, { sport: 'hockey', league: 'nhl', label: 'NHL' }, { sport: 'golf', league: 'pga', label: 'PGA Tour', individual: true }];
const ASKED = LEAGUES_T.filter(l => !l.individual).length;
const GATED = { gateOnUnfinalized: true };
const NOW = Date.parse('2026-12-21T06:17:00Z');

const makeDb = () => {
  const db = new DatabaseSync(':memory:');
  for (const t of ['regular_season_games', 'postseason_games']) db.exec(`CREATE TABLE ${t} (id TEXT PRIMARY KEY, date TEXT, espn_event_id TEXT, home_score INTEGER, finalized_at TEXT)`);
  const run = (sql, p, mode) => { const st = db.prepare(sql); return mode === 'first' ? (st.get(...p) ?? null) : st.run(...p); };
  const d1 = { prepare: (sql) => ({ bind: (...p) => ({ first: async () => run(sql, p, 'first') }) }) };
  return { db, d1 };
};
// ESPN event shaped like the scoreboard: `day` is what the injected eventsOnFieldDay reads.
const ev = (id, { completed = true, day = DAY, home = 'Hawks', away = 'Magic', hs = '99', as = '91', period = 4 } = {}) => ({
  id, _day: day, season: { slug: 'regular-season' },
  competitions: [{ date: '2026-12-21T00:00Z', status: { period, type: { completed } }, venue: { fullName: 'Arena' }, notes: [],
    competitors: [{ homeAway: 'home', score: hs, team: { id: '1', shortDisplayName: home } }, { homeAway: 'away', score: as, team: { id: '2', shortDisplayName: away } }] }],
});
const world = ({ boards = {}, postOk = true, espnOk = true } = {}) => {
  const calls = [], posts = [];
  const fetchFn = async (url, init) => {
    calls.push(url);
    if (url.endsWith('/archive/game')) { const body = JSON.parse(init.body); posts.push(body); return { ok: postOk }; }
    const m = url.match(/\/sports\/[^/]+\/([^/]+)\/scoreboard\?dates=(\d{8})/);
    if (!m || !espnOk) return { ok: false };
    return { ok: true, json: async () => ({ events: boards[m[1]] ?? [] }) };
  };
  const deps = {
    espnApiBase: 'https://espn.test', relayBase: 'https://relay.test', fetchFn, leagues: LEAGUES_T,
    eventsOnFieldDay: (events, day) => events.filter(e => e._day === day),
    noteOf: () => null, computeWentToOT: (label, period) => (period > 4 ? 1 : 0),
  };
  return { calls, posts, deps, espnCalls: () => calls.filter(u => !u.endsWith('/archive/game')).length };
};

// the day key
eq('06:17 UTC on the 21st is the 20th', yesterdayKeyOf(NOW), DAY);
eq('03:00 UTC on the 21st is the 20th', yesterdayKeyOf(Date.parse('2026-12-21T03:00:00Z')), DAY);
eq('09:59 UTC on the 21st is the 20th', yesterdayKeyOf(Date.parse('2026-12-21T09:59:00Z')), DAY);

// nothing outstanding: with the gate, no ESPN call at all; without it (the live-hours call), a game with no row at all is still read and inserted
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('a','${DAY}','101',99,'2026-12-21 02:45:27')`);
  const w = world({ boards: { nba: [ev('101')] } });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW, GATED);
  eq('gated and nothing unfinalized: no ESPN call, no post', [w.calls.length, r.skipped, r.unfinalized], [0, 'nothing unfinalized', 0]);
}
{
  const { d1 } = makeDb();   // no row at all for the game
  const w = world({ boards: { nba: [ev('900')] } });
  const gated = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW, GATED);
  eq('gated: a game with no row is not seen (the dead-hours call leaves it to the 10:00 tick)', [gated.skipped, w.posts.length], ['nothing unfinalized', 0]);
  const live = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW, { gateOnUnfinalized: false });
  eq('ungated (the live-hours call): a finished game with no row is read and posted', [w.posts.map(p => p.source_id), live.posted, live.skipped], [['900'], 1, null]);
  const dflt = await finalizeYesterday({ ARCHIVE_DB: d1 }, world({ boards: { nba: [ev('901')] } }).deps, NOW);
  eq('no options means ungated', dflt.skipped, null);
}
// an unfinalized game ESPN lists as final is posted, with the inline body, key for key
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('NBA_${DAY}_e101','${DAY}','101',NULL,NULL),
                                                   ('NBA_${DAY}_e102','${DAY}','102',77,'2026-12-21 02:00:00'),
                                                   ('NBA_${DAY}_e103','${DAY}','103',NULL,NULL),
                                                   ('NBA_${DAY}_e104','${DAY}','104',NULL,NULL);
           INSERT INTO postseason_games VALUES ('NBA_${DAY}_e201','${DAY}','201',NULL,NULL);
           INSERT INTO regular_season_games VALUES ('NBA_2026-12-19_e105','2026-12-19','105',55,'2026-12-20 02:00:00')`);
  const w = world({ boards: {
    nba: [ev('101', { period: 5 }), ev('102'), ev('103', { completed: false }), ev('104', { day: '2026-12-19' }), ev('201')],
    nhl: [ev('105', { day: DAY })],     // same event id as a row of ANOTHER date that is scored: that must not suppress this day's write
  } });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW, GATED);
  eq('unfinalized rows counted over both tables (101, 103, 104, 201)', r.unfinalized, 4);
  eq('a finished unscored game is posted (101 and the postseason 201); an already scored (102), an unfinished (103), an off-day (104) are not; a score held under ANOTHER day (105) still suppresses the write, as the inline read did',
    w.posts.map(p => p.source_id).sort(), ['101', '201']);
  const p101 = w.posts.find(p => p.source_id === '101');
  eq('the body has the inline keys in the inline order', Object.keys(p101), BODY_KEYS);
  eq('the body values: label as sport and league, the day key, the scores as ESPN gave them, OT from the period', [p101.sport, p101.league, p101.date, p101.home, p101.away, p101.home_score, p101.away_score, p101.went_to_ot, p101.start_time, p101.venue],
    ['NBA', 'NBA', DAY, 'Hawks', 'Magic', '99', '91', 1, '2026-12-21T00:00Z', 'Arena']);
  eq('the counts say what happened', [r.posted, r.errors, r.finalsRead], [2, 0, 4]);
  eq('the finals list carries every finished game read, scored or not, with the ESPN sport (the recap catch-up reads it)', [r.finals.map(f => f.eventId).sort(), r.finals.every(f => typeof f.sport === 'string' && f.sport !== '' && typeof f.league === 'string')], [['101', '102', '105', '201'], true]);
  eq('every two-sided league of the list was asked, once, and the individual-competitor one not at all', [w.espnCalls(), r.leagues, w.calls.some(u => u.includes('/golf/'))], [ASKED, ASKED, false]);
  eq('the day is the Eastern day of the late games', r.day, DAY);
}
// the already-scored read: the day's rows first, every date's only when a write is about to happen
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('x','${DAY}','500',NULL,NULL), ('y','2026-11-01','500',10,'2026-11-02 00:00:00'), ('z','${DAY}','501',NULL,NULL), ('v','${DAY}','502',7,'2026-12-21 01:00:00')`);
  eq('a score on the same day suppresses', await alreadyScored(d1, DAY, '502'), true);
  eq('a score under another day suppresses (the inline read looked at every date)', await alreadyScored(d1, DAY, '500'), true);
  eq('an event with a row and no score anywhere does not', await alreadyScored(d1, DAY, '501'), false);
  eq('an event with no row does not', await alreadyScored(d1, DAY, '999'), false);
  const w = world({ boards: { nba: [ev('500'), ev('501')] } });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW, GATED);
  eq('only the event no row anywhere has scored is posted', w.posts.map(p => p.source_id), ['501']);
  void r;
}
// a refused write is an error, not a fill
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('a','${DAY}','101',NULL,NULL)`);
  const w = world({ boards: { nba: [ev('101')] }, postOk: false });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW);
  eq('a refused post counts as an error and not as posted', [r.posted, r.errors], [0, 1]);
}
// a failing already-scored read: counted, and the game is NOT posted (a write made blind could duplicate a row)
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('a','${DAY}','101',NULL,NULL)`);
  const flaky = { prepare: (sql) => (sql.includes('home_score IS NOT NULL') ? { bind: () => ({ first: async () => { throw new Error('d1 read failed'); } }) } : d1.prepare(sql)) };
  const w = world({ boards: { nba: [ev('101')] } });
  const r = await finalizeYesterday({ ARCHIVE_DB: flaky }, w.deps, NOW, GATED);
  eq('a failing already-scored read posts nothing and is counted', [w.posts.length, r.posted, r.errors], [0, 0, 1]);
}
// ESPN down: counted, the pass does not throw and does not post
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('a','${DAY}','101',NULL,NULL)`);
  const w = world({ boards: { nba: [ev('101')] }, espnOk: false });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW, GATED);
  eq('every league refused: errors counted, nothing posted, no throw', [r.errors, r.posted, r.leagues], [ASKED, 0, 0]);
}
// a broken database is an error and not "nothing outstanding"
{
  const broken = { ARCHIVE_DB: { prepare: () => ({ bind: () => ({ first: async () => { throw new Error('d1 down'); } }) }) } };
  const w = world({ boards: { nba: [ev('101')] } });
  const r = await finalizeYesterday(broken, w.deps, NOW, GATED);
  eq('a failing count is an error, with no ESPN call', [r.errors, w.calls.length, r.skipped], [1, 0, null]);
  const none = await finalizeYesterday({}, w.deps, NOW);
  eq('no database is a skip', none.skipped, 'no archive database');
}
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('a','${DAY}','1',NULL,NULL), ('b','${DAY}','2',NULL,NULL); INSERT INTO postseason_games VALUES ('c','${DAY}','3',NULL,NULL), ('d','2026-12-19','4',NULL,NULL)`);
  eq('countUnfinalized counts the day over both tables only', await countUnfinalized(d1, DAY), 3);
  const b = bodyFor({ league: 'NBA', home: 'a', away: 'b', homeTeamId: '', awayTeamId: undefined, note: '', phase: '', homeScore: 1, awayScore: 2, periodNum: 3, startTime: '', venue: '', eventId: '9' }, DAY, () => 0);
  eq('empty ids, note, phase and start become null', [b.home_team_id, b.away_team_id, b.note, b.phase, b.start_time], [null, null, null, null, null]);
}

// the wiring and the single source, read from src/index.js
{
  const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  const fn = src.indexOf('async function handleJournalismCycle(');
  const decl = src.indexOf('\nconst LEAGUES = [');
  eq('LEAGUES is declared once at module scope, above the journalism cycle (a debug route keeps its own indented, five-row table of the same name)', [src.split('\nconst LEAGUES = [').length - 1, decl > 0 && decl < fn], [1, true]);
  eq('the cron table is not parsed here: it has rows (a table that failed to hold anything would pass the rest)', src.slice(decl, src.indexOf('\n];', decl)).split('{sport:').length > 20, true);
  eq('the deps carry the table', /leagues: LEAGUES,/.test(src), true);
  eq('the module is imported', /import \{ finalizeYesterday \} from '\.\/archive-finalize\.js';/.test(src), true);
  eq('there are exactly two calls: the dead-hours one and the live-hours one', (src.match(/finalizeYesterday\(env,/g) ?? []).length, 2);
  const gate = src.indexOf('const isLiveHours = ');
  const dead = src.indexOf('finalizeYesterday(env, finalizeDeps(env), Date.now(), { gateOnUnfinalized: true })');
  const backfill = src.indexOf('const nextDate = await pickNextBackfillDate(env);');
  eq('the gated call sits in the dead-hours branch: after the live-hours gate and before the backfill', gate > 0 && gate < dead && dead < backfill, true);
  const yHead = src.indexOf('Yesterday catch-up: archive gap-fill');
  const live = src.indexOf('finalizeYesterday(env, _fd, Date.now(), { gateOnUnfinalized: false })');
  eq('the ungated call sits in the live-hours yesterday catch-up, which hands its finals to the recap step', yHead > 0 && yHead < live && live < src.indexOf('await enqueueYesterdayRecaps(env, yesterdayFinals,'), true);
  eq('the recap step is handed the finals the sweep read', (src.match(/const yesterdayFinals = _yd\.finals;/g) ?? []).length, 1);
  eq('no second copy of the sweep is left in src/index.js', [src.includes('yesterdayFinals.push('), src.includes('const yesterdayEspnDate'), src.includes('const yesterdayKey')], [false, false, false]);
  eq('its early return stays honest about the finalize result', /&& !\(finalizeResult && finalizeResult\.posted > 0\)/.test(src), true);
  const mod = readFileSync(new URL('../src/archive-finalize.js', import.meta.url), 'utf8');
  eq('the module holds no league table of its own', /FINALIZE_LEAGUES|league: 'eng\.1'/.test(mod), false);
}
if (bad.length) { console.error('check-archive-finalize FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('check-archive-finalize: ok (real SQLite reads, fake ESPN and /archive/game; one league table, one sweep, two calls in the right branches)');
