#!/usr/bin/env node
// Checks for src/archive-finalize.js (docs/CC-CMD-2026-07-16-dead-hours-bypass.md, "2026-12-21: the finalize step"): the dead-hours finalize pass, against a REAL SQLite (node:sqlite) for the reads, with a fake ESPN and a fake
// /archive/game that records what was POSTed. Also reads src/index.js: the league list and the POST body must equal the inline yesterday catch-up's, and the step must be called in the dead-hours branch only.
// Usage: node scripts/check-archive-finalize.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { FINALIZE_LEAGUES, BODY_KEYS, finalizeYesterday, yesterdayKeyOf, countUnfinalized, bodyFor } from '../src/archive-finalize.js';

const bad = [];
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };

const DAY = '2026-12-20';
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
    espnApiBase: 'https://espn.test', relayBase: 'https://relay.test', fetchFn,
    eventsOnFieldDay: (events, day) => events.filter(e => e._day === day),
    noteOf: () => null, computeWentToOT: (label, period) => (period > 4 ? 1 : 0),
  };
  return { calls, posts, deps, espnCalls: () => calls.filter(u => !u.endsWith('/archive/game')).length };
};

// the day key
eq('06:17 UTC on the 21st is the 20th', yesterdayKeyOf(NOW), DAY);
eq('03:00 UTC on the 21st is the 20th', yesterdayKeyOf(Date.parse('2026-12-21T03:00:00Z')), DAY);
eq('09:59 UTC on the 21st is the 20th', yesterdayKeyOf(Date.parse('2026-12-21T09:59:00Z')), DAY);

// nothing outstanding: no ESPN call at all
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('a','${DAY}','101',99,'2026-12-21 02:45:27')`);
  const w = world({ boards: { nba: [ev('101')] } });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW);
  eq('nothing unfinalized makes no ESPN call and no post', [w.calls.length, r.skipped, r.unfinalized], [0, 'nothing unfinalized', 0]);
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
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW);
  eq('unfinalized rows counted over both tables (101, 103, 104, 201)', r.unfinalized, 4);
  eq('a finished unscored game is posted (101 and the postseason 201); an already scored (102), an unfinished (103), an off-day (104) are not; a scored row of another date does not hide 105',
    w.posts.map(p => p.source_id).sort(), ['101', '105', '201']);
  const p101 = w.posts.find(p => p.source_id === '101');
  eq('the body has the inline keys in the inline order', Object.keys(p101), BODY_KEYS);
  eq('the body values: label as sport and league, the day key, the scores as ESPN gave them, OT from the period', [p101.sport, p101.league, p101.date, p101.home, p101.away, p101.home_score, p101.away_score, p101.went_to_ot, p101.start_time, p101.venue],
    ['NBA', 'NBA', DAY, 'Hawks', 'Magic', '99', '91', 1, '2026-12-21T00:00Z', 'Arena']);
  eq('the counts say what happened', [r.posted, r.errors, r.finals], [3, 0, 4]);
  eq('every league of the list was asked, once', [w.espnCalls(), r.leagues], [FINALIZE_LEAGUES.length, FINALIZE_LEAGUES.length]);
  eq('the day is the Eastern day of the late games', r.day, DAY);
}
// the already-scored read is bounded by the date (it is the point of departure 2)
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('x','${DAY}','500',NULL,NULL), ('y','2026-11-01','500',10,'2026-11-02 00:00:00')`);
  const w = world({ boards: { nba: [ev('500')] } });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW);
  eq('a score for the same event id on another date does not suppress the write', [w.posts.length, r.posted], [1, 1]);
}
// a refused write is an error, not a fill
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('a','${DAY}','101',NULL,NULL)`);
  const w = world({ boards: { nba: [ev('101')] }, postOk: false });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW);
  eq('a refused post counts as an error and not as posted', [r.posted, r.errors], [0, 1]);
}
// ESPN down: counted, the pass does not throw and does not post
{
  const { db, d1 } = makeDb();
  db.exec(`INSERT INTO regular_season_games VALUES ('a','${DAY}','101',NULL,NULL)`);
  const w = world({ boards: { nba: [ev('101')] }, espnOk: false });
  const r = await finalizeYesterday({ ARCHIVE_DB: d1 }, w.deps, NOW);
  eq('every league refused: errors counted, nothing posted, no throw', [r.errors, r.posted, r.leagues], [FINALIZE_LEAGUES.length, 0, 0]);
}
// a broken database is an error and not "nothing outstanding"
{
  const broken = { ARCHIVE_DB: { prepare: () => ({ bind: () => ({ first: async () => { throw new Error('d1 down'); } }) }) } };
  const w = world({ boards: { nba: [ev('101')] } });
  const r = await finalizeYesterday(broken, w.deps, NOW);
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

// parity with src/index.js
{
  const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  const from = src.indexOf('\n  const LEAGUES = [');
  const to = src.indexOf('\n  ];', from);
  const block = src.slice(from, to).split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
  const rows = [...block.matchAll(/\{\s*sport:\s*'([^']+)'\s*,\s*league:\s*'([^']+)'\s*,\s*label:\s*'([^']+)'(\s*,\s*individual:\s*true)?\s*\}/g)].map(m => ({ sport: m[1], league: m[2], label: m[3], individual: !!m[4] }));
  eq('every row of the cron LEAGUES was read (a row in another shape would be missed silently)', rows.length, (block.match(/\{\s*sport:/g) ?? []).length);
  eq('the cron LEAGUES table was found and is not empty', rows.length > 10, true);
  eq('FINALIZE_LEAGUES equals the two-sided rows of the cron LEAGUES, in order', FINALIZE_LEAGUES, rows.filter(r => !r.individual).map(({ sport, league, label }) => ({ sport, league, label })));

  const y = src.slice(src.indexOf('Yesterday catch-up: archive gap-fill'));
  const bodyStart = y.indexOf('body: JSON.stringify({');
  const bodyEnd = y.indexOf('\n          }),', bodyStart);
  const keys = y.slice(bodyStart, bodyEnd).split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => l.match(/^ {12}([a-z_]+):/)).filter(Boolean).map(m => m[1]);
  eq('BODY_KEYS equals the keys the inline yesterday catch-up posts, in order', BODY_KEYS, keys);
  eq('the inline block asks the scoreboard the way the module does', /\/sports\/\$\{sport\}\/\$\{league\}\/scoreboard\?dates=\$\{yesterdayEspnDate\}/.test(y), true);
  eq('the inline block computes the day the way yesterdayKeyOf does', /const yesterdayKey = new Date\(Date\.now\(\) - 86400000\)\.toISOString\(\)\.slice\(0, 10\);/.test(y), true);

  eq('the module is imported', /import \{ finalizeYesterday \} from '\.\/archive-finalize\.js';/.test(src), true);
  eq('the step is called exactly once', (src.match(/finalizeYesterday\(env,/g) ?? []).length, 1);
  const call = src.indexOf('finalizeYesterday(env,');
  const gate = src.indexOf('const isLiveHours = ');
  const backfill = src.indexOf('const nextDate = await pickNextBackfillDate(env);');
  eq('the call sits in the dead-hours branch: after the live-hours gate and before the backfill', gate > 0 && gate < call && call < backfill, true);
  eq('its result keeps the backfill-complete early return honest', /&& !\(finalizeResult && finalizeResult\.posted > 0\)/.test(src), true);
}
if (bad.length) { console.error('check-archive-finalize FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('check-archive-finalize: ok (real SQLite reads, fake ESPN and /archive/game; the list and body equal the inline catch-up; the call sits in the dead-hours branch)');
