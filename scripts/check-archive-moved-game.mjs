#!/usr/bin/env node
// check-archive-moved-game.mjs: a game ESPN moves to another day takes its archive row with it.
//
//   node scripts/check-archive-moved-game.mjs            the cases, through the real cron, on a real SQLite table
//   node scripts/check-archive-moved-game.mjs --mutate   Rule 90: each broken copy must turn the cases red
//
// WHY. The pre-game seed skipped an event it already held on any date, and POST /archive/game finds a held row on the same
// date only. The Rose Bowl (ESPN event 401874321) was seeded for 2027-01-01, ESPN moved it to 2027-01-02T21:00Z, and on
// 2027-01-02 the archive did not list it for that day; the first write carrying the new date would have made a second row
// (docs/CC-CMD-2026-10-16-cfl-archive-date-keying.md, "Observed 2027-01-02"). The fix is src/archive-moved-game.js, called
// from the seed.
//
// WHAT THIS RUNS. The REAL worker's `scheduled` handler (the every-15-minutes cron) with the clock fixed at
// 2027-01-02T15:00:00Z, ESPN's college-football scoreboard stubbed to the events a case names and every other upstream
// answering 404, ARCHIVE_DB as node:sqlite behind the D1 calls, and the seed's own POST to /archive/game handed to the
// same worker. The row values in the first case are the Rose Bowl row's, read from D1 on 2027-01-02.
//
// NOT checked (Rule 91): any league but CFB (one of the seed's leagues; the code path is the same for each, and that is
// read, not run); postseason_games rows, which the fix leaves where they are; the real D1. SIX cases do not go through
// the cron and call moveHeldGame itself: inputs the seed never hands it, and another writer re-dating the row between the
// fix's read and its write (a database that changes the row at that moment).
//
// INDEX_MODULE points at another copy of the Worker; --mutate uses it on a temporary copy of src/.

import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const INDEX = process.env.INDEX_MODULE || resolve(fileURLToPath(new URL('.', import.meta.url)), '../src/index.js');

// The two games tables as `sqlite_master` of field-archive printed them on 2026-12-26 (scripts/check-archive-event-row.mjs),
// change_log as src/sync-reconciler.js creates it, briefs as ensureBriefsTable creates it.
const COLUMNS = 'venue TEXT, streams TEXT, note TEXT, crew TEXT, created_at TEXT DEFAULT (datetime(\'now\')), opening_odds TEXT, closing_odds TEXT, drama_peak REAL, drama_arc TEXT, espn_event_id TEXT, went_to_ot INTEGER DEFAULT NULL, finalized_at TEXT DEFAULT NULL, start_time TEXT, importance TEXT DEFAULT NULL, inplay_odds TEXT DEFAULT NULL, bsd_event_id TEXT DEFAULT NULL, home_team_id TEXT DEFAULT NULL, away_team_id TEXT DEFAULT NULL, phase TEXT DEFAULT NULL, league TEXT, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER';
const SCHEMA = [
  `CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, tags TEXT, local_note TEXT, ${COLUMNS})`,
  `CREATE TABLE postseason_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, series_key TEXT NOT NULL, round TEXT, game_number INTEGER, series_record TEXT, series_margins TEXT, ${COLUMNS})`,
  `CREATE TABLE change_log (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT NOT NULL, source TEXT NOT NULL, field TEXT NOT NULL, old_value TEXT, new_value TEXT NOT NULL, ts TEXT NOT NULL DEFAULT (datetime('now')), consumed INTEGER DEFAULT 0)`,
  `CREATE TABLE briefs (id TEXT PRIMARY KEY, date TEXT NOT NULL, brief_type TEXT NOT NULL, sport TEXT, game_id TEXT, brief_text TEXT NOT NULL, model TEXT, quality_score REAL, context_hash TEXT, word_count INTEGER, created_at TEXT DEFAULT (datetime('now')), source TEXT DEFAULT 'live', updated_at TEXT)`,
];

const RealDate = Date;
const RealFetch = globalThis.fetch;
const NOW = RealDate.parse('2027-01-02T15:00:00Z');
const TODAY = '2027-01-02';
const EVENT = '401874321';
const ROW_ID = `CFB_2027-01-01_e${EVENT}`;
const OLD_START = '2027-01-02T01:00Z';   // 8:00 PM Eastern on 2027-01-01
const NEW_START = '2027-01-02T21:00Z';   // 4:00 PM Eastern on 2027-01-02

// An ESPN scoreboard event, with the fields the cycle reads.
const espnEvent = (id, start, home = 'Wake Forest Demon Deacons', away = 'Texas Longhorns', network = 'ABC') => ({
  id, date: start, name: `${away} at ${home}`, season: { slug: 'post-season' },
  competitions: [{ ...(start ? { date: start } : {}), venue: { fullName: 'Rose Bowl' }, broadcasts: network ? [{ market: 'national', names: [network] }] : [],
    status: { period: 0, type: { completed: false, state: 'pre', name: 'STATUS_SCHEDULED', description: 'Scheduled', detail: 'Sat, January 2nd at 4:00 PM EST' } },
    competitors: [
      { homeAway: 'home', score: '0', team: { id: '154', displayName: home, shortDisplayName: home.split(' ')[0], abbreviation: 'WAKE' } },
      { homeAway: 'away', score: '0', team: { id: '251', displayName: away, shortDisplayName: away.split(' ')[0], abbreviation: 'TEX' } },
    ] }],
});

async function cases() {
  const { DatabaseSync } = await import('node:sqlite');
  const worker = (await import(pathToFileURL(INDEX).href)).default;
  const { moveHeldGame } = await import(pathToFileURL(resolve(INDEX, '../archive-moved-game.js')).href);

  const fresh = () => {
    const db = new DatabaseSync(':memory:');
    for (const s of SCHEMA) db.exec(s);
    const stmt = (sql, args) => ({
      bind: (...a) => stmt(sql, a),
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    });
    const kv = new Map();
    const KV = { get: async (k) => (kv.has(k) ? kv.get(k) : null), getWithMetadata: async (k) => ({ value: kv.has(k) ? kv.get(k) : null, metadata: null }), put: async (k, v) => { kv.set(k, v); }, delete: async (k) => kv.delete(k), list: async () => ({ keys: [], list_complete: true }) };
    const env = { ARCHIVE_DB: { prepare: (sql) => stmt(sql, []), batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; }, exec: async (sql) => db.exec(sql) },
      FIELD_JOURNALISM: KV, RELAY_SHARED_SECRET: 'stub' };
    const ctx = () => { const waits = []; return { waits, waitUntil: (p) => waits.push(p), passThroughOnException() {} }; };
    const put = (id, date, start, extra = {}) => db.prepare(
      'INSERT INTO regular_season_games (id, sport, league, date, home, away, espn_event_id, created_at, opening_odds, start_time, streams, home_score, away_score, finalized_at, phase) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, extra.sport ?? 'CFB', extra.sport ?? 'CFB', date, 'Wake Forest', 'Texas', extra.event ?? EVENT, '2027-01-01 10:00:54', '{"source":"draftkings"}', start, 'ESPN',
        extra.home ?? null, extra.away ?? null, extra.finalized ?? null, 'post-season');
    const brief = (id, date) => db.prepare("INSERT INTO briefs (id, date, brief_type, sport, game_id, brief_text) VALUES (?, ?, 'pre_game', 'CFB', ?, 'Texas meets Wake Forest.')").run(id, date, EVENT);
    const rows = () => db.prepare('SELECT id, date, start_time, streams, home_score, away_score FROM regular_season_games ORDER BY id').all().map((r) => [r.id, r.date, r.start_time, r.streams, r.home_score, r.away_score]);
    const log = () => db.prepare("SELECT game_id, field, old_value, new_value FROM change_log WHERE source = 'archive_moved_game' ORDER BY id").all().map((r) => [r.game_id, r.field, r.old_value, r.new_value]);
    const briefs = () => db.prepare('SELECT id, date FROM briefs ORDER BY id').all().map((r) => [r.id, r.date]);
    // One tick of the cron with ESPN's college-football board answering `events`.
    const tick = async (events) => {
      const c = ctx();
      const out = console.log, err = console.error, warn = console.warn;
      const errors = [];
      try {
        globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
        globalThis.fetch = async (input, init) => {
          const url = String(input?.url ?? input);
          if (url.includes('/sports/football/college-football/scoreboard?dates=20270102')) return Response.json({ events });
          if (url.startsWith('https://field-relay-nba.') && url.endsWith('/archive/game')) return worker.fetch(new Request(url, init), env, c);
          return new Response('{}', { status: 404 });
        };
        console.log = () => {}; console.warn = () => {};
        console.error = (...a) => { const m = a.join(' '); if (/ARCHIVE-MOVE|ARCHIVE-SEED/.test(m)) errors.push(m.slice(0, 160)); };
        await worker.scheduled({ cron: '*/15 * * * *', scheduledTime: NOW }, env, c);
        await Promise.allSettled(c.waits);
      } finally { console.log = out; console.error = err; console.warn = warn; globalThis.Date = RealDate; globalThis.fetch = RealFetch; }
      if (errors.length) throw new Error(`the seed logged: ${errors[0]}`);
    };
    const post = async (body) => {
      const r = await worker.fetch(new Request('https://relay.test/archive/game', { method: 'POST', headers: { 'X-FIELD-Relay': 'stub' }, body: JSON.stringify(body) }), env, ctx());
      if (r.status !== 200) throw new Error(`the route answered ${r.status}`);
      return r.json();
    };
    return { db, env, put, brief, rows, log, briefs, tick, post };
  };

  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const results = [];
  const row = async (name, fn) => {
    try { await fn(fresh()); results.push([true, name]); } catch (e) { results.push([false, `${name} :: ${String(e?.message ?? e).slice(0, 220)}`]); }
  };
  const moved = espnEvent(EVENT, NEW_START);
  const HELD = [ROW_ID, '2027-01-01', OLD_START, 'ESPN', null, null];
  const MOVED = [ROW_ID, TODAY, NEW_START, 'ABC', null, null];

  await row('control: an event the archive does not hold is seeded under today (the cron reached the seed)', async ({ rows, log, tick }) => {
    await tick([moved]);
    expect('rows', rows(), [[`CFB_${TODAY}_e${EVENT}`, TODAY, NEW_START, 'ABC', null, null]]);
    expect('log', log(), []);
  });
  await row('the Rose Bowl: the unplayed row dated 2027-01-01 moves to 2027-01-02 with ESPN\'s start and network, its id kept', async ({ put, rows, log, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    await tick([moved]);
    expect('rows', rows(), [MOVED]);
    expect('log', log(), [[ROW_ID, 'date,start_time,streams',
      JSON.stringify({ date: '2027-01-01', start_time: OLD_START, streams: 'ESPN' }), JSON.stringify({ date: TODAY, start_time: NEW_START, streams: 'ABC' })]]);
  });
  await row('the row\'s pre-game brief goes to the new day; another brief dated the old day stays', async ({ put, brief, briefs, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    brief(`pre_game_${ROW_ID}`, '2027-01-01');
    brief('pre_game_CFB_2027-01-01_e401874999', '2027-01-01');
    await tick([moved]);
    expect('briefs', briefs(), [[`pre_game_${ROW_ID}`, TODAY], ['pre_game_CFB_2027-01-01_e401874999', '2027-01-01']]);
  });
  await row('a second tick moves nothing more and logs nothing more', async ({ put, rows, log, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    await tick([moved]);
    await tick([moved]);
    expect('rows', rows(), [MOVED]);
    expect('log rows', log().length, 1);
  });
  await row('after the move the final, posted for 2027-01-02, lands on the same row: one row, with the score', async ({ put, rows, tick, post }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    await tick([moved]);
    await post({ sport: 'CFB', league: 'CFB', date: TODAY, home: 'Wake Forest', away: 'Texas', home_score: 20, away_score: 27, source_id: EVENT });
    expect('rows', rows(), [[ROW_ID, TODAY, NEW_START, 'ABC', 20, 27]]);
  });
  await row('ESPN names no network: the row keeps the one it has', async ({ put, rows, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    await tick([espnEvent(EVENT, NEW_START, undefined, undefined, null)]);
    expect('rows', rows(), [[ROW_ID, TODAY, NEW_START, 'ESPN', null, null]]);
  });
  await row('a played row is never moved', async ({ put, rows, log, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START, { home: 20, away: 27, finalized: '2027-01-02 04:30:00' });
    await tick([moved]);
    expect('rows', rows(), [[ROW_ID, '2027-01-01', OLD_START, 'ESPN', 20, 27]]);
    expect('log', log(), []);
  });
  await row('a row with an away score only is not moved', async ({ put, rows, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START, { away: 7 });
    await tick([moved]);
    expect('rows', rows(), [[ROW_ID, '2027-01-01', OLD_START, 'ESPN', null, 7]]);
  });
  await row('a row with a home score only is not moved', async ({ put, rows, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START, { home: 3 });
    await tick([moved]);
    expect('rows', rows(), [[ROW_ID, '2027-01-01', OLD_START, 'ESPN', 3, null]]);
  });
  await row('a finalized row with no score is not moved', async ({ put, rows, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START, { finalized: '2027-01-02 04:30:00' });
    await tick([moved]);
    expect('rows', rows(), [HELD]);
  });
  await row('a row whose start ESPN has not changed is left alone, whatever day it is filed under', async ({ put, rows, log, tick }) => {
    put(ROW_ID, '2027-01-01', NEW_START);
    await tick([moved]);
    expect('rows', rows(), [[ROW_ID, '2027-01-01', NEW_START, 'ESPN', null, null]]);
    expect('log', log(), []);
  });
  await row('a row with no start time is left alone', async ({ put, rows, tick }) => {
    put(ROW_ID, '2027-01-01', null);
    await tick([moved]);
    expect('rows', rows(), [[ROW_ID, '2027-01-01', null, 'ESPN', null, null]]);
  });
  await row('two rows already stored for the event: neither is moved', async ({ put, rows, log, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    put(`CFB_2026-12-31_e${EVENT}`, '2026-12-31', '2026-12-31T20:00Z');
    await tick([moved]);
    expect('rows', rows(), [[`CFB_2026-12-31_e${EVENT}`, '2026-12-31', '2026-12-31T20:00Z', 'ESPN', null, null], HELD]);
    expect('log', log(), []);
  });
  await row('the event also has a postseason_games row: the regular row is not moved', async ({ db, put, rows, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    db.prepare("INSERT INTO postseason_games (id, sport, series_key, date, home, away, espn_event_id) VALUES ('CFB_s_1', 'CFB', 'cfp', '2027-01-01', 'Wake Forest', 'Texas', ?)").run(EVENT);
    await tick([moved]);
    expect('rows', rows(), [HELD]);
  });
  await row('the same number held by another sport is not moved, and nothing is seeded beside it (as before)', async ({ put, rows, tick }) => {
    put(`NBA_2027-01-01_e${EVENT}`, '2027-01-01', OLD_START, { sport: 'NBA' });
    await tick([moved]);
    expect('rows', rows(), [[`NBA_2027-01-01_e${EVENT}`, '2027-01-01', OLD_START, 'ESPN', null, null]]);
  });
  await row('a held row already dated today is untouched, a changed start included (the seed never re-timed a row)', async ({ put, rows, log, tick }) => {
    put(`CFB_${TODAY}_e${EVENT}`, TODAY, '2027-01-02T18:00Z');
    await tick([moved]);
    expect('rows', rows(), [[`CFB_${TODAY}_e${EVENT}`, TODAY, '2027-01-02T18:00Z', 'ESPN', null, null]]);
    expect('log', log(), []);
  });
  await row('two games on the board, one moved and one not held: one is moved, the other seeded', async ({ put, rows, tick }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    await tick([moved, espnEvent('401874999', '2027-01-02T17:00Z', 'Wisconsin Badgers', 'Oklahoma Sooners', 'ESPN')]);
    expect('rows', rows().map((r) => [r[0], r[1]]), [[ROW_ID, TODAY], [`CFB_${TODAY}_e401874999`, TODAY]]);
  });
  // The seed never hands moveHeldGame these three (it keeps only events that start today, and asks only about rows dated another
  // day), so they are put to it directly: it is its own guard, whoever calls it.
  const dayOf = (v) => new Date(Date.parse(v)).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const ask = (env, over = {}) => moveHeldGame(env.ARCHIVE_DB, { eventId: EVENT, sport: 'CFB', day: TODAY, startTime: NEW_START, streams: 'ABC', dayOf, ...over });
  await row('direct: a start that is not on the day asked for moves nothing', async ({ env, put, rows, log }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    expect('answer', await ask(env, { startTime: '2027-01-03T21:00Z' }), null);
    expect('rows', rows(), [HELD]);
    expect('log', log(), []);
  });
  await row('direct: no start from ESPN moves nothing', async ({ env, put, rows }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    expect('answer', await ask(env, { startTime: null }), null);
    expect('rows', rows(), [HELD]);
  });
  await row('direct: no event id moves nothing, a row with no event id included', async ({ db, env, rows }) => {
    db.prepare("INSERT INTO regular_season_games (id, sport, date, home, away, start_time, streams) VALUES ('CFB_x', 'CFB', '2027-01-01', 'Wake Forest', 'Texas', ?, 'ESPN')").run(OLD_START);
    expect('answer', await ask(env, { eventId: null }), null);
    expect('rows', rows(), [['CFB_x', '2027-01-01', OLD_START, 'ESPN', null, null]]);
  });
  await row('direct: a row already on the day asked for is not re-timed or logged', async ({ env, put, rows, log }) => {
    put(`CFB_${TODAY}_e${EVENT}`, TODAY, '2027-01-02T18:00Z');
    expect('answer', await ask(env), null);
    expect('rows', rows(), [[`CFB_${TODAY}_e${EVENT}`, TODAY, '2027-01-02T18:00Z', 'ESPN', null, null]]);
    expect('log', log(), []);
  });
  await row('direct: the moved row\'s id is the answer', async ({ env, put }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    expect('answer', await ask(env), ROW_ID);
  });
  await row('direct: another writer re-dates the row between the read and the write: nothing is written over it', async ({ db, env, put, rows, log }) => {
    put(ROW_ID, '2027-01-01', OLD_START);
    const racing = { prepare: (sql) => {
      const s = env.ARCHIVE_DB.prepare(sql);
      const wrap = (st) => ({ bind: (...a) => wrap(st.bind(...a)), all: () => st.all(), run: () => st.run(),
        first: async () => { const r = await st.first(); if (/FROM postseason_games/.test(sql)) db.prepare("UPDATE regular_season_games SET date = '2026-12-30' WHERE id = ?").run(ROW_ID); return r; } });
      return wrap(s);
    } };
    const answer = await moveHeldGame(racing, { eventId: EVENT, sport: 'CFB', day: TODAY, startTime: NEW_START, streams: 'ABC', dayOf });
    expect('answer', answer, null);
    expect('rows', rows(), [[ROW_ID, '2026-12-30', OLD_START, 'ESPN', null, null]]);
    expect('log', log(), []);
  });
  return results;
}

// Each break is one change; the anchor must be found exactly once or the mutation proves nothing.
const M = 'src/archive-moved-game.js';
const BREAKS = [
  ['the seed stops asking', 'src/index.js', 'const _movedId = await moveHeldGame(env.ARCHIVE_DB,', 'const _movedId = null && await moveHeldGame(env.ARCHIVE_DB,'],
  ['the seed asks only about rows dated today', 'src/index.js', 'if (existing.date === dateKey) continue;', 'if (existing.date !== dateKey) continue;'],
  ['the seed passes no network', 'src/index.js', "streams: (gm.broadcasts && gm.broadcasts.length) ? gm.broadcasts.join(', ') : null, dayOf: fieldDayOfInstant });", 'streams: null, dayOf: fieldDayOfInstant });'],
  ['the seed no longer skips a held event after asking', 'src/index.js', `catch (e) { console.error("[ARCHIVE-MOVE] move failed, the row keeps its day:", e.message); }\n          continue;`, `catch (e) { console.error("[ARCHIVE-MOVE] move failed, the row keeps its day:", e.message); }`],
  ['a start on another day is accepted', M, 'if (dayOf(startTime) !== day) return null;', ''],
  ['a row already on the day is re-timed', M, 'if (row.date === day || row.start_time === startTime) return null;', 'if (row.start_time === startTime) return null;'],
  ['the answer is not the row id', M, '    return row.id;', '    return true;'],
  ['a played row is moved', M, ' AND home_score IS NULL AND away_score IS NULL AND finalized_at IS NULL`;', '`;'],
  ['a home score alone does not stop a move', M, ' AND home_score IS NULL AND away_score IS NULL', ' AND away_score IS NULL'],
  ['an away score alone does not stop a move', M, ' AND home_score IS NULL AND away_score IS NULL', ' AND home_score IS NULL'],
  ['a final stamp alone does not stop a move', M, ' AND finalized_at IS NULL`;', '`;'],
  ['a row with no start is moved', M, 'WHERE id = ? AND date = ? AND start_time = ? AND', 'WHERE id = ? AND date = ? AND start_time IS ? AND'],
  ['the write is not held to the day it read', M, 'WHERE id = ? AND date = ? AND start_time = ? AND', 'WHERE id = ? AND (date = ? OR 1) AND start_time = ? AND'],
  ['an unchanged start is moved', M, ' || row.start_time === startTime) return null;', ') return null;'],
  ['one of two rows is moved', M, 'if (results.length !== 1) return null;', 'if (results.length < 1) return null;'],
  ['the postseason table is not asked', M, 'if (Number(post?.n ?? 0) !== 0) return null;', ''],
  ['any sport matches', M, 'AND upper(sport) = upper(?)`;', 'AND (upper(sport) = upper(?) OR 1)`;'],
  ['the date is not written', M, 'SET date = ?, start_time = ?,', 'SET date = date, start_time = ?2,'],
  ['the start is not written', M, 'SET date = ?, start_time = ?,', 'SET date = ?, start_time = start_time,'],
  ['the network is not written', M, 'streams = COALESCE(?, streams)', 'streams = COALESCE(NULL, streams, ?)'],
  ['a missing network blanks the row\'s', M, 'streams = COALESCE(?, streams)', 'streams = ?'],
  ['the move is not logged', M, 'await db.prepare(LOG).bind(', 'await db.prepare("SELECT ?, ?, ?, ?").bind('],
  ['the log carries the new values as the old', M, "JSON.stringify({ date: row.date, start_time: row.start_time, streams: row.streams ?? null }),", "JSON.stringify({ date: day, start_time: startTime, streams: streams || row.streams || null }),"],
  ['the brief stays on the old day', M, 'await db.prepare(BRIEF).bind(', 'await db.prepare("SELECT ?, ?, ?").bind('],
  ['every brief of the old day is moved', M, 'WHERE id = ? AND date = ? AND brief_type', 'WHERE (id = ? OR 1) AND date = ? AND brief_type'],
];

function mutate() {
  const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
  let caught = 0;
  for (const [name, path, from, to] of BREAKS) {
    const dir = mkdtempSync(join(tmpdir(), 'moved-game-'));
    try {
      cpSync(join(root, 'src'), join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const file = join(dir, path);
      const text = readFileSync(file, 'latin1');
      const count = text.split(from).length - 1;
      if (count !== 1) { console.log(`  NOT APPLIED ${name}: anchor found ${count} times`); continue; }
      const broken = text.replace(from, () => to);
      if (broken === text) { console.log(`  NOT APPLIED ${name}: the replacement changed nothing`); continue; }
      writeFileSync(file, broken, 'latin1');
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, INDEX_MODULE: join(dir, 'src/index.js') }, encoding: 'utf8', timeout: 300000 });
      const red = run.status === 1 && /^\s*FAIL /m.test(run.stdout);
      console.log(`  ${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
      if (red) caught++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`check-archive-moved-game --mutate: ${caught} of ${BREAKS.length} breaks caught`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-archive-moved-game ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases (${results.length - 6} through the cron's pre-game seed on the CFB board only, 6 on moveHeldGame directly; node:sqlite, no network)`);
process.exit(passed === results.length ? 0 : 1);
