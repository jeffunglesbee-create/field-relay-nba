#!/usr/bin/env node
// Checks for src/yesterday-recap.js (finality-dimension ruling R1(a), 2026-12-21): the yesterday catch-up asks /journalism/game-complete for the recap of each NBA final that has
// none. A REAL SQLite (node:sqlite) answers the briefs read, a fake KV the dedup key, a fake fetch records what was POSTed. Also reads src/index.js and src/game-do.js: the call
// must sit in the live-hours yesterday catch-up; since 2026-12-23 (owner: "move the recap into the dead hours") the dead-hours branch makes its own call, fed from the archive and not from the live-hours
// finals; the live-hours gate must be unchanged, the id form must be the consumer's, and the body keys
// must be the ones GameDO sends.
// Usage: node scripts/check-yesterday-recap.mjs
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  RECAP_CATCHUP_LABELS, RECAP_CATCHUP_MAX_PER_TICK, RECAP_CATCHUP_KV_TTL_S, recapIdFor, recapCatchupKey, bodyForRecap, enqueueYesterdayRecaps,
  RECAP_DEAD_HOURS_MIN_AGE_MIN, recapCandidatesFromArchive,
} from '../src/yesterday-recap.js';

const bad = [];
const eq = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
const ok = (name, cond, detail = '') => { if (!cond) bad.push(`${name}${detail ? ': ' + detail : ''}`); };

const silence = async (fn) => { const e = console.error, l = console.log; console.error = () => {}; console.log = () => {}; try { return await fn(); } finally { console.error = e; console.log = l; } };

const makeDb = ({ failRead = false } = {}) => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE briefs (id TEXT PRIMARY KEY, brief_type TEXT, sport TEXT, game_id TEXT, source TEXT)');
  const d1 = { prepare: (sql) => ({ bind: (...p) => ({ first: async () => { if (failRead) throw new Error('d1 down'); return db.prepare(sql).get(...p) ?? null; } }) }) };
  return { db, d1 };
};
const makeKv = ({ failGet = false, failPut = false } = {}) => {
  const store = new Map(), puts = [];
  return {
    store, puts,
    get: async (k) => { if (failGet) throw new Error('kv down'); return store.has(k) ? store.get(k) : null; },
    put: async (k, v, opts) => { if (failPut) throw new Error('kv put down'); store.set(k, v); puts.push({ k, opts }); },
  };
};
const final = (id, { league = 'NBA', home = 'Hawks', away = 'Magic', hs = '99', as = '91' } = {}) => ({ league, home, away, homeScore: hs, awayScore: as, eventId: id });
const world = ({ routeOk = true, routeThrows = false } = {}) => {
  const posts = [];
  const fetchFn = async (url, init) => {
    if (routeThrows) throw new Error('network');
    posts.push({ url, method: init && init.method, body: init && JSON.parse(init.body) });
    return { ok: routeOk };
  };
  return { posts, deps: { relayBase: 'https://relay.test', fetchFn } };
};
const run = (env, finals, w) => silence(() => enqueueYesterdayRecaps(env, finals, w.deps));

// the constants this check pins, so a quiet widening of the scope goes red here
eq('only NBA is listed (the one league whose gap was measured)', RECAP_CATCHUP_LABELS, ['NBA']);
eq('four recaps a tick at most', RECAP_CATCHUP_MAX_PER_TICK, 4);
eq('one ask per game per two days', RECAP_CATCHUP_KV_TTL_S, 172800);
eq('the id form', recapIdFor('NBA', '401910155'), 'game_recap_nba_401910155');
eq('the dedup key', recapCatchupKey('401910155'), 'recap-catchup:401910155');

// the body: GameDO's, with the score as a number (ESPN's scoreboard gives strings)
eq('body of a final', bodyForRecap(final('401', { hs: '112', as: '104' })), { sport: 'nba', gameId: '401', home: 'Hawks', away: 'Magic', homeScore: 112, awayScore: 104 });
eq('no score, no body', bodyForRecap(final('401', { hs: null })), null);
eq('a score that is not a number, no body', bodyForRecap(final('401', { as: 'abc' })), null);
eq('no event id, no body', bodyForRecap(final('')), null);
eq('no team name, no body', bodyForRecap(final('401', { home: '' })), null);

// one NBA final, no recap, nothing asked: one POST, one KV write with the TTL
{
  const { d1 } = makeDb(); const kv = makeKv(); const w = world();
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401')], w);
  eq('one POST', w.posts.length, 1);
  eq('to the route, by POST', [w.posts[0] && w.posts[0].url, w.posts[0] && w.posts[0].method], ['https://relay.test/journalism/game-complete', 'POST']);
  eq('with the game body', w.posts[0] && w.posts[0].body, { sport: 'nba', gameId: '401', home: 'Hawks', away: 'Magic', homeScore: 99, awayScore: 91 });
  eq('one KV write, keyed by the game, with the TTL', kv.puts, [{ k: 'recap-catchup:401', opts: { expirationTtl: 172800 } }]);
  eq('the result', [r.finals, r.candidates, r.enqueued, r.haveRecap, r.deduped, r.capped, r.errors], [1, 1, 1, 0, 0, 0, 0]);
}
// a recap already stored, by any writer: nothing is asked
{
  const { db, d1 } = makeDb(); const kv = makeKv(); const w = world();
  db.exec(`INSERT INTO briefs VALUES ('game_recap_nba_401','game_recap','NBA','401','cron')`);
  db.exec(`INSERT INTO briefs VALUES ('game_recap_nba_402','game_recap','NBA','402','completion-trigger')`);
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401'), final('402')], w);
  eq('a stored recap (cron or completion-trigger) is not asked for again', [w.posts.length, kv.puts.length, r.haveRecap], [0, 0, 2]);
}
// a live brief of the same game is not a recap
{
  const { db, d1 } = makeDb(); const kv = makeKv(); const w = world();
  db.exec(`INSERT INTO briefs VALUES ('game_live_nba_401','game_live','NBA','401','cron')`);
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401')], w);
  eq('a game_live row does not stand in for a recap', [w.posts.length, r.enqueued], [1, 1]);
}
// asked already: not asked again
{
  const { d1 } = makeDb(); const kv = makeKv(); const w = world();
  kv.store.set('recap-catchup:401', '1');
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401')], w);
  eq('the dedup key stops a second ask', [w.posts.length, r.deduped, r.enqueued], [0, 1, 0]);
}
// other leagues are left alone
{
  const { d1 } = makeDb(); const kv = makeKv(); const w = world();
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('501', { league: 'NHL' }), final('502', { league: 'MLB' }), final('503', { league: 'EPL' })], w);
  eq('a league that was not measured is not touched', [w.posts.length, r.finals, r.candidates], [0, 0, 0]);
}
// the cap, and the order the games are taken in
{
  const { d1 } = makeDb(); const kv = makeKv(); const w = world();
  const finals = ['406', '401', '405', '403', '402', '404'].map(id => final(id));
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, finals, w);
  eq('four are asked for, in event-id order', w.posts.map(p => p.body.gameId), ['401', '402', '403', '404']);
  eq('two wait for the next tick', [r.enqueued, r.capped], [4, 2]);
  const r2 = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, finals, world());
  eq('the next tick takes the two that waited and not the four it already asked', [r2.enqueued, r2.deduped, r2.capped], [2, 4, 0]);
}
// the route refuses: not recorded as asked, so the next tick tries again
{
  const { d1 } = makeDb(); const kv = makeKv(); const w = world({ routeOk: false });
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401')], w);
  eq('a refused call is an error and leaves no dedup key', [r.enqueued, r.errors, kv.puts.length], [0, 1, 0]);
}
{
  const { d1 } = makeDb(); const kv = makeKv(); const w = world({ routeThrows: true });
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401')], w);
  eq('a call that throws is an error and leaves no dedup key', [r.enqueued, r.errors, kv.puts.length], [0, 1, 0]);
}
// a broken read never turns into a blind ask
{
  const { d1 } = makeDb({ failRead: true }); const kv = makeKv(); const w = world();
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401')], w);
  eq('a failed briefs read asks for nothing', [w.posts.length, r.errors, r.enqueued], [0, 1, 0]);
}
{
  const { d1 } = makeDb(); const kv = makeKv({ failGet: true }); const w = world();
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401')], w);
  eq('a failed dedup read asks for nothing', [w.posts.length, r.errors, r.enqueued], [0, 1, 0]);
}
// the dedup write failing is counted, and the ask stands
{
  const { d1 } = makeDb(); const kv = makeKv({ failPut: true }); const w = world();
  const r = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, [final('401')], w);
  eq('a failed dedup write is an error but the recap was asked for', [w.posts.length, r.enqueued, r.errors], [1, 1, 1]);
}
// missing bindings and bad input never throw
{
  const w = world();
  eq('no database: skipped, no throw', (await run({ FIELD_JOURNALISM: makeKv() }, [final('401')], w)).skipped, 'no archive database or journalism store');
  eq('no store: skipped, no throw', (await run({ ARCHIVE_DB: makeDb().d1 }, [final('401')], w)).skipped, 'no archive database or journalism store');
  eq('finals that is not an array', (await run({ ARCHIVE_DB: makeDb().d1, FIELD_JOURNALISM: makeKv() }, null, w)).finals, 0);
  eq('no POST on any of those', w.posts.length, 0);
}

// ---- the dead-hours candidates, from the archive (real SQLite: the filter is in the SQL) ----
{
  const db = new DatabaseSync(':memory:');
  for (const t of ['regular_season_games', 'postseason_games']) db.exec(`CREATE TABLE ${t} (id TEXT PRIMARY KEY, date TEXT, sport TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, espn_event_id TEXT, finalized_at TEXT)`);
  db.exec('CREATE TABLE briefs (id TEXT PRIMARY KEY, source TEXT)');
  const d1 = { prepare: (sql) => ({ bind: (...p) => ({ all: async () => ({ results: db.prepare(sql).all(...p) }), first: async () => db.prepare(sql).get(...p) ?? null }) }) };
  const NOW = Date.parse('2026-12-23T06:00:00Z'), OLD = '2026-12-23 03:45:25', DAYK = '2026-12-22';
  db.exec(`INSERT INTO regular_season_games VALUES
    ('a','${DAYK}','NBA','Thunder','Pistons',110,100,'701','${OLD}'),
    ('b','${DAYK}','NBA','Hawks','Magic',99,91,'702','${OLD}'),
    ('c','${DAYK}','NBA','Heat','Nets',80,70,'703','2026-12-23 05:55:00'),
    ('d','${DAYK}','NBA','Kings','Suns',NULL,NULL,'704','${OLD}'),
    ('e','${DAYK}','NBA','Bulls','Cavs',90,88,'705',NULL),
    ('f','${DAYK}','NHL','Bruins','Devils',3,2,'706','${OLD}'),
    ('g','2026-12-21','NBA','Lakers','Jazz',100,99,'707','${OLD}'),
    ('h','${DAYK}','NBA','Spurs','Rockets',101,95,NULL,'${OLD}'),
    ('i','${DAYK}','NBA','Knicks','Celtics',120,118,'709','${OLD}');
    INSERT INTO postseason_games VALUES ('p','${DAYK}','NBA','Bucks','Raptors',104,99,'710','${OLD}');
    INSERT INTO briefs VALUES ('game_recap_nba_702','cron'), ('game_live_nba_709','cron')`);
  const c = await recapCandidatesFromArchive(d1, DAYK, NOW);
  eq('the candidates: a final with a score, old enough, on the day, in a listed league, with no recap (701, the playoff 710, and 709 whose only brief is a live one)', c.map(x => x.eventId).sort(), ['701', '709', '710']);
  eq('a recap row, by any writer, removes it (702); a final of the last 10 minutes waits (703); no score (704), no finalized_at (705), another league (706), another day (707), no event id (708) are not asked', c.some(x => ['702', '703', '704', '705', '706', '707'].includes(x.eventId)), false);
  eq('the object is what enqueueYesterdayRecaps takes', c.find(x => x.eventId === '701'), { league: 'NBA', home: 'Thunder', away: 'Pistons', homeScore: 110, awayScore: 100, eventId: '701' });
  eq('and bodyForRecap turns it into the body GameDO sends', bodyForRecap(c.find(x => x.eventId === '701')), { sport: 'nba', gameId: '701', home: 'Thunder', away: 'Pistons', homeScore: 110, awayScore: 100 });
  eq('the minimum age is ten minutes', RECAP_DEAD_HOURS_MIN_AGE_MIN, 10);
  const later = await recapCandidatesFromArchive(d1, DAYK, Date.parse('2026-12-23T06:10:00Z'));
  eq('ten minutes after its stamp the final of 05:55 is a candidate', later.some(x => x.eventId === '703'), true);
  // end to end with the enqueue step: three asks, then none (the dedup key), and a game GameDO already recapped is never asked
  const kv = makeKv(); const w = world();
  const r1 = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, c, w);
  eq('three recaps are asked for', [w.posts.map(p => p.body.gameId).sort(), r1.enqueued], [['701', '709', '710'], 3]);
  const r2 = await run({ ARCHIVE_DB: d1, FIELD_JOURNALISM: kv }, c, world());
  eq('the next tick asks for none: the dedup key holds', [r2.enqueued, r2.deduped], [0, 3]);
  let thrown = false;
  try { await recapCandidatesFromArchive({ prepare: () => ({ bind: () => ({ all: async () => { throw new Error('d1 down'); } }) }) }, DAYK, NOW); } catch (e) { thrown = true; }
  eq('a failing read throws (the caller must not read "none" out of a broken database)', thrown, true);
}

// ---- the wiring, read from the source ----
const idx = readFileSync(new URL('../src/index.js', import.meta.url), 'latin1');
const gameDo = readFileSync(new URL('../src/game-do.js', import.meta.url), 'utf8');
const once = (name, sub) => { const n = idx.split(sub).length - 1; ok(`${name} occurs once in src/index.js`, n === 1, `${n} times`); return idx.indexOf(sub); };

ok('the module is imported', idx.includes("import { enqueueYesterdayRecaps } from './yesterday-recap.js';"));
const gate = once('the live-hours gate, unchanged', 'const isLiveHours = hour >= 10 || hour <= 2;');
const deadBranch = once('the dead-hours branch', 'if (!isLiveHours) {');
const ydayHead = once('the yesterday catch-up', 'Yesterday catch-up: archive gap-fill for UTC-boundary-crossing games');
const filled = once('the filled-count log', '[ARCHIVE-YDAY] ${_ydayFilled} yesterday finals gap-filled');
const call = once('the call', 'await enqueueYesterdayRecaps(env, yesterdayFinals,');
const cfl = once('the CFL archive collection that follows the catch-up', 'CC-CMD-2026-08-08-cfl-archive-collection.');
ok('the call is in the live-hours yesterday catch-up, after its writes and before the next block', ydayHead < filled && filled < call && call < cfl, `order ${[ydayHead, filled, call, cfl]}`);
ok('the live-hours call (handed the catch-up\'s own finals) is not in the dead-hours branch', !(deadBranch < call && call < ydayHead), 'it sits between the dead-hours branch and the catch-up');
const deadCall = idx.indexOf('await enqueueYesterdayRecaps(env, _cands,');
const deadSrc = idx.indexOf('await recapCandidatesFromArchive(env.ARCHIVE_DB, finalizeResult.day)');
const backfillAt = idx.indexOf('const nextDate = await pickNextBackfillDate(env);');
ok('the dead-hours branch asks for recaps from the archive candidates, after the finalize step and before the backfill', gate < deadBranch && deadBranch < deadSrc && deadSrc < deadCall && deadCall < backfillAt, `order ${[gate, deadBranch, deadSrc, deadCall, backfillAt]}`);
ok('the dead-hours ask is once, in its own try, and the early return and result know it', (idx.match(/enqueueYesterdayRecaps\(env, _cands,/g) || []).length === 1 && /&& !\(recapResult && recapResult\.enqueued > 0\)/.test(idx) && /recap: recapResult,/.test(idx));
ok('it is handed the same relay base and fetch as the finalize step', /enqueueYesterdayRecaps\(env, _cands, \{ relayBase: _rd\.relayBase, fetchFn: _rd\.fetchFn \}\)/.test(idx));
ok('it needs the finalize result (its day) and both stores', /if \(finalizeResult && env\.ARCHIVE_DB && env\.FIELD_JOURNALISM\) \{/.test(idx));
ok('the gate is before the dead-hours branch (the gate is not edited)', gate < deadBranch);
ok('the call hands over the catch-up\'s own finals and relay base', /enqueueYesterdayRecaps\(env, yesterdayFinals, \{ relayBase: ydayRelayBase,/.test(idx));
ok('the step cannot break the catch-up: its call is inside its own try', /try \{\n\s+const _rc = await enqueueYesterdayRecaps/.test(idx));

// the id form is the queue consumer's
ok("the consumer's id form, at the briefs INSERT's bind, is `${brief_type}_${sport lower-cased}_${eventId}`", idx.split("canonicalize only at this final persistence boundary.\n                  `${_jobBriefType}_${String(job.sport || '').toLowerCase()}_${job.eventId}`,").length === 2);
ok('a final job is a game_recap', /function gameBriefTypeForFinality\(isFinal\) \{\n\s+if \(isFinal === true\)\s+return 'game_recap';/.test(idx));

// the body is the one GameDO sends to the route, key for key (apart from `date`, which the route does not read)
const call_ = gameDo.slice(gameDo.indexOf("relayBase + '/journalism/game-complete'"));
const bodyKeys = [...call_.slice(call_.indexOf('JSON.stringify({'), call_.indexOf('}),')).matchAll(/^\s+(\w+)[:,]/gm)].map(m => m[1]);
eq('GameDO sends these keys to the route', bodyKeys, ['sport', 'gameId', 'home', 'away', 'homeScore', 'awayScore', 'date']);
eq('this step sends the same keys without `date`', Object.keys(bodyForRecap(final('401'))), bodyKeys.filter(k => k !== 'date'));
const route = idx.slice(idx.indexOf("pathname === '/journalism/game-complete' && request.method === 'POST') {"));
ok('the route reads exactly those fields from the body', route.includes('const { sport, gameId, home, away, homeScore, awayScore } = body || {};'));
ok('the route is open to a POST from the Worker itself', idx.includes("&& !(pathname === '/journalism/game-complete' && request.method === 'POST')"));

if (bad.length) { console.error('check-yesterday-recap FAILED:\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('check-yesterday-recap: ok (real SQLite for the briefs read, fake KV and route; scope, cap, dedup, refusals and broken reads; the call sits in the live-hours catch-up, the gate and the id form and the body keys equal the source)');
