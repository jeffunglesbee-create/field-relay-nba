#!/usr/bin/env node
/**
 * The college-basketball archive on a REAL SQL engine (2026-12-02): src/cbb-archive.js (its table, its upsert, its delete, its held-rows read) and the seeder and the context route that use it, over
 * node:sqlite standing in for D1 (both are SQLite).
 *
 * WHY THIS IS ITS OWN SCRIPT. scripts/check-cbbd-proxy.mjs runs in the deploy gate on whatever Node the runner has and takes no engine: its D1 RECORDS the statements the seeder sends and answers canned rows,
 * so it proves what is sent, not what the statements DO. The semantics that matter are the engine's: the upsert keyed on the ESPN event id (a moved game follows its row, a value not sent never erases one
 * held, the finalized stamp is first-write-wins), the delete that refuses a scored row, the table's key and index, and the multi-tick behaviour that an adversarial review found broken in the first version
 * (a canceled game left in the archive, a rescheduled one held twice, a tip time frozen at ESPN's placeholder). node:sqlite needs Node 22: .github/workflows/cbb-archive-sql.yml runs this under Node 22,
 * the way repoint-oklahoma-odds-history.yml runs its own check.
 *
 * WHAT IS REAL: the engine; the SQL the module sends; the seeder and the route (src/index.js) end to end, over a Map-free path (the D1 below is a thin adapter, no statement is interpreted by this script);
 * the five ESPN events (outbox/fixture-cbb-espn-live-2026-12-01.json, captured on a runner). WHAT IS NOT: D1 itself (its limits, its latency, its batch atomicity is imitated with BEGIN/COMMIT), ESPN
 * answering, and workerd.
 *
 * ARCH_MODULE points the module under test elsewhere (scripts/mutate-cbb-archive-sql.mjs uses it, with a copy of src/ and one file changed); it is the index.js of that copy.
 */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const unhandled = [];
process.on('unhandledRejection', (e) => { unhandled.push(String(e && e.message ? e.message : e).slice(0, 80)); });
process.on('uncaughtException', (e) => { unhandled.push(String(e && e.message ? e.message : e).slice(0, 80)); });
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };

const INDEX = resolve(process.env.ARCH_MODULE || 'src/index.js');
const mod = await import(pathToFileURL(INDEX).href);
const arch = await import(pathToFileURL(resolve(dirname(INDEX), 'cbb-archive.js')).href);
const say = console.log.bind(console);
const FX = JSON.parse(readFileSync(new URL('../outbox/fixture-cbb-espn-live-2026-12-01.json', import.meta.url), 'utf8'));
const E = FX.events;

let total = 0, passed = 0, finished = false;
process.on('beforeExit', () => {
  if (finished) return;
  say(`FAIL  the check ended before its last assertion (${total} ran): a promise never settled`);
  say(`${passed} of ${total + 1} passed.`);
  process.exitCode = 1;
});
const eq = (label, got, want) => {
  total++;
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { passed++; return; }
  say(`FAIL  ${label}\n        got  ${g}\n        want ${w}`);
};

// ── D1 over SQLite: a thin adapter, no statement is interpreted here ─────────────────────────────────────────────────────────────────────────────
function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT, league TEXT, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, venue TEXT, streams TEXT, espn_event_id TEXT, finalized_at TEXT, start_time TEXT);
    CREATE TABLE postseason_games (id TEXT PRIMARY KEY, sport TEXT, series_key TEXT, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, espn_event_id TEXT);
    CREATE TABLE briefs (id INTEGER PRIMARY KEY, date TEXT, brief_type TEXT, brief_text TEXT, game_id TEXT);
    CREATE TABLE postseason_series (series_key TEXT PRIMARY KEY, name TEXT);
  `);
  const stmt = (sql, params = []) => ({ sql, params, bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...params).map((r) => ({ ...r })) }),
    run: async () => { const r = db.prepare(sql).run(...params); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async () => { const r = db.prepare(sql).get(...params); return r ? { ...r } : null; } });
  return { db, prepare: (sql) => stmt(sql),
    batch: async (stmts) => { db.exec('BEGIN'); try { const out = []; for (const s of stmts) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
const rows = (d, sql = 'SELECT * FROM cbb_games ORDER BY espn_event_id', ...p) => d.db.prepare(sql).all(...p).map((r) => ({ ...r }));

// ── ESPN, day by day ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
let boards = {};
globalThis.fetch = async (input) => {
  const url = String(typeof input === 'string' ? input : input.url);
  const m = /^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/basketball\/mens-college-basketball\/scoreboard\?dates=(\d{4})(\d{2})(\d{2})&groups=50&limit=400$/.exec(url);
  if (m) return Response.json({ events: boards[`${m[1]}-${m[2]}-${m[3]}`] ?? [] });
  throw new Error('check: an unexpected fetch to ' + url);
};
const tick = (d, dates) => mod.seedCbbArchive({ ARCHIVE_DB: d }, dates);
const ev = (id, { status = 'STATUS_SCHEDULED', completed = false, home = `Home${id}`, away = `Away${id}`, hs = '0', as = '0', start = '2026-12-04T01:00Z', venue = null, tv = null, note = null } = {}) => ({
  id: String(id), season: { slug: 'regular-season' },
  competitions: [{ date: start, ...(note === null ? {} : { notes: [{ type: 'event', headline: note }] }), status: { type: { name: status, completed } }, venue: venue === null ? undefined : { fullName: venue }, broadcasts: tv === null ? [] : [{ names: [tv] }],
    competitors: [{ homeAway: 'home', score: hs, team: { id: `h${id}`, shortDisplayName: home } }, { homeAway: 'away', score: as, team: { id: `a${id}`, shortDisplayName: away } }] }] });
const ctxRows = async (d, day, query = '?include=cbb') => {
  const r = await mod.default.fetch(new Request(`http://relay.test/context/date/${day}${query}`), { ARCHIVE_DB: d }, { waitUntil() {}, passThroughOnException() {} });
  return { status: r.status, body: JSON.parse(await r.text()) };
};

// S1. the table, as the engine sees it
{
  const d = makeD1();
  await arch.ensureCbbTable(d); await arch.ensureCbbTable(d);
  const cols = d.db.prepare('PRAGMA table_info(cbb_games)').all().map((c) => [c.name, Number(c.pk) > 0]);
  eq('S1 the table has the stored columns and is keyed by the ESPN event id (and by nothing else)', cols, [['id', false], ['sport', false], ['league', false], ['date', false], ['home', false], ['away', false], ['home_score', false], ['away_score', false], ['venue', false], ['streams', false], ['note', false], ['created_at', false], ['espn_event_id', true], ['finalized_at', false], ['start_time', false], ['home_team_id', false], ['away_team_id', false], ['phase', false]]);
  eq('S1b the date index exists, and making the table twice is harmless (IF NOT EXISTS: a second isolate does it too)', d.db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cbb_games' AND name NOT LIKE 'sqlite_autoindex%'").all().map((r) => r.name), ['idx_cbb_games_date']);
}
// S2. the five captured events, written and settled
{
  const d = makeD1();
  boards = { '2026-12-01': [E.halftime, E.inProgress, E.canceled, E.rankedFinal, E.overtimeFinal] };
  const out = await tick(d, ['2026-12-01']);
  const r1 = rows(d);
  eq('S2 the four games played are rows (the canceled one is not), each with its ESPN id as the key and CBB_<date>_e<id> as its id', [out.seeded, out.finalised, out.skipped, out.errors, r1.map((r) => [r.espn_event_id, r.id])], [2, 2, 1, 0, [['401906775', 'CBB_2026-12-01_e401906775'], ['401906785', 'CBB_2026-12-01_e401906785'], ['401909744', 'CBB_2026-12-01_e401909744'], ['401921875', 'CBB_2026-12-01_e401921875']]]);
  eq('S2b the skeletons have no score and no finalized stamp; the finals have both scores and a stamp in the engine datetime form; sport and league are CBB; went_to_ot is not a column', [r1.map((r) => [r.espn_event_id, r.home_score, r.away_score, typeof r.finalized_at === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(r.finalized_at)]), r1.every((r) => r.sport === 'CBB' && r.league === 'CBB'), 'went_to_ot' in r1[0]],
     [[['401906775', null, null, false], ['401906785', 68, 61, true], ['401909744', 97, 63, true], ['401921875', null, null, false]], true, false]);
  eq('S2d every row has a created_at the engine made (the column default), in the engine datetime form', r1.every((r) => typeof r.created_at === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(r.created_at)), true);
  const before = JSON.stringify(rows(d));
  const again = await tick(d, ['2026-12-01']);
  eq('S2c a second tick over the same board changes NOTHING: every game settled, the table byte for byte the same (created_at included)', [again.settled, again.seeded + again.finalised + again.updated + again.removed, JSON.stringify(rows(d)) === before], [4, 0, true]);
}
// S3. the review's scenario, in the engine: a canceled game, a rescheduled one, a final
{
  const d = makeD1();
  boards = { '2026-12-03': [ev(900001), ev(900002), ev(900003)] };
  await tick(d, ['2026-12-03']);
  eq('S3 first tick: three scheduled games, three rows', rows(d).map((r) => r.espn_event_id), ['900001', '900002', '900003']);
  boards = { '2026-12-03': [ev(900001, { status: 'STATUS_CANCELED' }), ev(900003, { status: 'STATUS_FINAL', completed: true, hs: '70', as: '65' })], '2026-12-05': [ev(900002, { start: '2026-12-06T00:00Z' })] };
  const out = await tick(d, ['2026-12-03', '2026-12-05']);
  const r = rows(d);
  eq('S3b second tick: the canceled game is GONE, the rescheduled one is ONE row on its new day with the new id and tip time, the final is scored with a stamp', [out.removed, out.moved, out.finalised, r.map((x) => [x.espn_event_id, x.date, x.id, x.home_score, x.start_time, typeof x.finalized_at])],
     [1, 1, 1, [['900002', '2026-12-05', 'CBB_2026-12-05_e900002', null, '2026-12-06T00:00Z', 'object'], ['900003', '2026-12-03', 'CBB_2026-12-03_e900003', 70, '2026-12-04T01:00Z', 'string']]]);
  const a = await ctxRows(d, '2026-12-03'), b = await ctxRows(d, '2026-12-05');
  eq('S3c ?include=cbb serves each day exactly its games (the day of the move is empty of the moved game, the new day has it, the canceled game is nowhere), each event once', [a.body.games.regular.map((x) => x.espn_event_id), b.body.games.regular.map((x) => x.espn_event_id)], [['900003'], ['900002']]);
  const dup = rows(d, 'SELECT espn_event_id, COUNT(*) AS n FROM cbb_games GROUP BY espn_event_id HAVING n > 1');
  eq('S3d no ESPN event is ever held twice', dup, []);
}
// S4. a placeholder tip time resolves; a value ESPN omits never erases one held
{
  const d = makeD1();
  boards = { '2026-12-03': [ev(910001, { start: '2026-12-03T05:00Z' })] };
  await tick(d, ['2026-12-03']);
  eq('S4 first sighting: the placeholder tip time, no venue, no broadcaster', rows(d).map((r) => [r.start_time, r.venue, r.streams]), [['2026-12-03T05:00Z', null, null]]);
  boards = { '2026-12-03': [ev(910001, { start: '2026-12-04T01:30Z', venue: 'Pauley Pavilion', tv: 'ESPN2' })] };
  const out = await tick(d, ['2026-12-03']);
  eq('S4b the next tick writes the resolved tip time, venue and broadcaster (it did not freeze at the first sighting)', [out.updated, rows(d).map((r) => [r.start_time, r.venue, r.streams])], [1, [['2026-12-04T01:30Z', 'Pauley Pavilion', 'ESPN2']]]);
  boards = { '2026-12-03': [ev(910001, { start: '2026-12-04T01:30Z' })] };
  const quiet = await tick(d, ['2026-12-03']);
  eq('S4c a tick where ESPN omits the venue and the broadcaster erases nothing and writes nothing', [quiet.settled, quiet.updated, rows(d).map((r) => [r.venue, r.streams])], [1, 0, [['Pauley Pavilion', 'ESPN2']]]);
}
// S5. the upsert and the delete themselves, on rows the planner never sees
{
  const d = makeD1();
  await arch.ensureCbbTable(d);
  const row = (over = {}) => ({ espn_event_id: '920001', id: 'CBB_2026-12-03_e920001', sport: 'CBB', league: 'CBB', date: '2026-12-03', home: 'A', away: 'B', home_team_id: '1', away_team_id: '2', home_score: null, away_score: null, venue: 'V', streams: 'S', phase: 'regular-season', start_time: '2026-12-04T01:00Z', note: 'Players Era 16', ...over });
  const up = (r) => d.prepare(arch.CBB_UPSERT_SQL).bind(...arch.cbbUpsertBinds(r)).run();
  await up(row());
  await up(row({ home_score: 70, away_score: 60 }));
  d.db.prepare("UPDATE cbb_games SET finalized_at = 'SENTINEL' WHERE espn_event_id = '920001'").run();
  await up(row({ home_score: 71, away_score: 61 }));
  eq('S5 the finalized stamp is made from a score and is FIRST-WRITE-WINS: a later write of a score does not move it', rows(d).map((r) => [r.home_score, r.away_score, r.finalized_at]), [[71, 61, 'SENTINEL']]);
  await up(row({ home_score: null, away_score: null, venue: null, streams: null, phase: null, start_time: null, note: null, home_team_id: null, away_team_id: null }));
  eq('S5b a write that sends no score, venue, broadcaster, season slug, tip time, note or team id erases NONE of them', rows(d).map((r) => [r.home_score, r.away_score, r.venue, r.streams, r.phase, r.start_time, r.note, r.home_team_id, r.away_team_id]), [[71, 61, 'V', 'S', 'regular-season', '2026-12-04T01:00Z', 'Players Era 16', '1', '2']]);
  await up(row({ date: '2026-12-09', id: 'CBB_2026-12-09_e920001', home: 'A2', away: 'B2' }));
  eq('S5c a write for the same ESPN id on another day moves the ONE row: its date, id and names follow the event', rows(d).map((r) => [r.date, r.id, r.home, r.away]), [['2026-12-09', 'CBB_2026-12-09_e920001', 'A2', 'B2']]);
  const del = (id) => d.prepare(arch.CBB_DELETE_SQL).bind(id).run();
  const scored = await del('920001');
  await up(row({ espn_event_id: '920002', id: 'CBB_2026-12-03_e920002' }));
  const skel = await del('920002');
  eq('S5d the delete refuses a row with a score (0 changes) and removes one without (1 change)', [scored.meta.changes, skel.meta.changes, rows(d).map((r) => r.espn_event_id)], [0, 1, ['920001']]);
  d.db.prepare('UPDATE cbb_games SET home_score = 0 WHERE espn_event_id = ?').run('920001');
  eq('S5e a row scored 0 is a scored row to the delete (0 is a score, not an absence)', (await del('920001')).meta.changes, 0);
}
// S6. the held-rows read: by event id, from any day, in statements of at most 90 ids
{
  const d = makeD1();
  await arch.ensureCbbTable(d);
  for (let i = 0; i < 100; i++) await d.prepare(arch.CBB_UPSERT_SQL).bind(...arch.cbbUpsertBinds({ espn_event_id: String(930000 + i), id: `CBB_2026-12-0${(i % 5) + 1}_e${930000 + i}`, sport: 'CBB', league: 'CBB', date: `2026-12-0${(i % 5) + 1}`, home: 'H', away: 'A', home_team_id: null, away_team_id: null, home_score: null, away_score: null, venue: null, streams: null, phase: null, start_time: null })).run();
  const ids = Array.from({ length: 100 }, (_, i) => String(930000 + i));
  const held = await arch.readHeldCbb(d, [...ids, '999']);
  eq('S6 100 ids (and one that is not held) are read in two statements and come back as a Map by id, from every one of the five days', [held.size, new Set([...held.values()].map((r) => r.date)).size, held.has('999')], [100, 5, false]);
}
// S6b. the `note` column (2026-12-03): the production table was made WITHOUT it, so the migration is tested on that table, with rows already in it
{
  const OLD_DDL = arch.CBB_DDL[0].replace('     note TEXT,\n', '');
  eq('S6b0 the old table definition used below really lacks the column (the replace changed the DDL, so this is the 2026-12-02 table and not today\'s)', [OLD_DDL !== arch.CBB_DDL[0], /note/.test(OLD_DDL)], [true, false]);
  const d = makeD1();
  d.db.exec(OLD_DDL);
  d.db.exec("INSERT INTO cbb_games (id, sport, league, date, home, away, home_score, away_score, espn_event_id) VALUES ('CBB_2026-12-02_e1', 'CBB', 'CBB', '2026-12-02', 'A', 'B', 70, 60, '1'), ('CBB_2026-12-03_e2', 'CBB', 'CBB', '2026-12-03', 'C', 'D', NULL, NULL, '2')");
  eq('S6b1 before: the old table has no note column and holds two rows', [d.db.prepare('PRAGMA table_info(cbb_games)').all().some((c) => c.name === 'note'), rows(d).length], [false, 2]);
  await arch.ensureCbbTable(d);
  eq('S6b2 ensureCbbTable adds the column to the table that exists (the rows already in it are kept, their note is null), and a second call is harmless', [d.db.prepare('PRAGMA table_info(cbb_games)').all().filter((c) => c.name === 'note').length, rows(d).map((r) => [r.espn_event_id, r.home_score, r.note])], [1, [['1', 70, null], ['2', null, null]]]);
  await arch.ensureCbbTable(d);
  eq('S6b3 ... and on a table the DDL made WITH the column the same ALTER finds it already there and is not an error (a fresh database, a second isolate)', [d.db.prepare('PRAGMA table_info(cbb_games)').all().filter((c) => c.name === 'note').length], [1]);
  const fresh = makeD1(); await arch.ensureCbbTable(fresh); await arch.ensureCbbTable(fresh);
  eq('S6b4 a fresh database has the column once', fresh.db.prepare('PRAGMA table_info(cbb_games)').all().filter((c) => c.name === 'note').length, 1);
  // A failure that is NOT "duplicate column" is thrown, and the table is not marked ready (the next call tries again).
  const bad = makeD1();
  const realPrepare = bad.prepare;
  let broken = true;
  let alters = 0;
  bad.prepare = (sql) => { const isAlter = /ALTER TABLE cbb_games ADD COLUMN note/.test(sql); if (isAlter) alters += 1; return broken && isAlter ? { run: async () => { throw new Error('D1_ERROR: disk I/O error'); } } : realPrepare(sql); };
  const first = await arch.ensureCbbTable(bad).then(() => 'resolved', (e) => String(e.message).slice(0, 40));
  broken = false;
  const second = await arch.ensureCbbTable(bad).then(() => 'resolved', (e) => String(e.message).slice(0, 40));
  const o = makeD1(); await arch.ensureCbbTable(o);
  const old = { espn_event_id: '960001', id: 'CBB_2026-12-03_e960001', sport: 'CBB', league: 'CBB', date: '2026-12-03', home: 'A', away: 'B', home_team_id: '1', away_team_id: '2', home_score: null, away_score: null, venue: null, streams: null, phase: null, start_time: null };
  await o.prepare(arch.CBB_UPSERT_SQL).bind(...arch.cbbUpsertBinds(old)).run();
  eq('S6b6 a row built without a `note` key (the shape before the column) writes a null note and does not throw', [Object.hasOwn(old, 'note'), rows(o).map((r) => r.note)], [false, [null]]);
  eq('S6b5 an ALTER that fails for any reason but "duplicate column" is NOT swallowed, and the table is not marked ready: the next call runs the ALTER again (2 attempts, not 1) and succeeds', [first, second, alters], ['D1_ERROR: disk I/O error', 'resolved', 2]);
}
// S6c. the note through the seeder, in the engine
{
  const d = makeD1();
  boards = { '2026-12-03': [ev(950001, { note: 'Players Era 16 - Bracket Final' }), ev(950002), ev(950003, { note: '  Acrisure Series  ' })] };
  await tick(d, ['2026-12-03']);
  eq('S6c a first sighting stores ESPN\'s competition note, trimmed, and null where there is none', rows(d).map((r) => [r.espn_event_id, r.note]), [['950001', 'Players Era 16 - Bracket Final'], ['950002', null], ['950003', 'Acrisure Series']]);
  boards = { '2026-12-03': [ev(950001, { note: 'Players Era 16 - Bracket Final - Third Place' }), ev(950002, { note: 'ACC/SEC Challenge' }), ev(950003)] };
  const out = await tick(d, ['2026-12-03']);
  eq('S6c2 a game not yet scored takes a changed note and a note that arrives late, and a note ESPN stops sending erases nothing', [out.updated, rows(d).map((r) => [r.espn_event_id, r.note])], [2, [['950001', 'Players Era 16 - Bracket Final - Third Place'], ['950002', 'ACC/SEC Challenge'], ['950003', 'Acrisure Series']]]);
  boards = { '2026-12-03': [ev(950001, { status: 'STATUS_FINAL', completed: true, hs: '80', as: '70', note: 'Players Era 16 - Bracket Final - Third Place' }), ev(950002), ev(950003)] };
  await tick(d, ['2026-12-03']);
  boards = { '2026-12-03': [ev(950001, { status: 'STATUS_FINAL', completed: true, hs: '80', as: '70', note: 'A different headline after the final' })] };
  const settled = await tick(d, ['2026-12-03']);
  eq('S6c3 a SCORED row is settled and never written again, so a note ESPN changes after the final is not taken (the backfill\'s reason: rows scored before the column existed have none)', [settled.settled, rows(d, "SELECT note FROM cbb_games WHERE espn_event_id = '950001'").map((r) => r.note)], [1, ['Players Era 16 - Bracket Final - Third Place']]);
  const served = await ctxRows(d, '2026-12-03');
  eq('S6c4 ?include=cbb serves the note on each row (the column was already in the response\'s key set, null until now)', served.body.games.regular.map((x) => [x.espn_event_id, x.note]).sort(), [['950001', 'Players Era 16 - Bracket Final - Third Place'], ['950002', 'ACC/SEC Challenge'], ['950003', 'Acrisure Series']]);
}
// S7. what /context/date serves
{
  const d = makeD1();
  boards = { '2026-12-03': [ev(940002, { start: '2026-12-04T02:00Z' }), ev(940001, { start: '2026-12-04T02:00Z' }), ev(940003, { start: '2026-12-04T01:00Z' })] };
  await tick(d, ['2026-12-03']);
  d.db.prepare("INSERT INTO regular_season_games (id, sport, league, date, home, away) VALUES ('2026-12-03-nba-a-b', 'NBA', 'NBA', '2026-12-03', 'A', 'B')").run();
  const a = await ctxRows(d, '2026-12-03');
  eq('S7 ?include=cbb: the other sports first, then the cbb rows in tip order and then event id (the 01:00 game, then the two 02:00 games by id), each with exactly the keys of a row in that response', [a.body.games.regular.map((x) => x.id), Object.keys(a.body.games.regular[1]).join() === arch.CBB_ROW_KEYS.join()], [['2026-12-03-nba-a-b', 'CBB_2026-12-03_e940003', 'CBB_2026-12-03_e940001', 'CBB_2026-12-03_e940002'], true]);
  const plain = await ctxRows(d, '2026-12-03', '');
  const fresh = makeD1(); fresh.db.prepare("INSERT INTO regular_season_games (id, sport, league, date, home, away) VALUES ('2026-12-03-nba-a-b', 'NBA', 'NBA', '2026-12-03', 'A', 'B')").run();
  const noTable = await ctxRows(fresh, '2026-12-03', '');
  eq('S7b the DEFAULT response is the same whether the day holds cbb rows or there is no cbb table at all (a caller that does not ask never sees, or depends on, the table)', JSON.stringify(plain.body) === JSON.stringify(noTable.body), true);
  eq('S7c ... and it has no cbb row', plain.body.games.regular.map((x) => x.sport), ['NBA']);
}
eq('U1 nothing raised an unhandled rejection or an uncaught exception', unhandled, []);
say(`COVERAGE: ${total} assertions on a REAL SQL engine (node:sqlite, Node 22; D1 is SQLite): the table's columns, key and index; the upsert (keyed on the ESPN event id: a moved game follows its row, a value not sent never erases one held, the finalized stamp first-write-wins and made from a score); the delete that refuses a scored row (0 is a score); the held-rows read from any day, chunked at 90; the seeder over the five REAL events and a synthetic multi-tick scenario (a canceled game removed, a rescheduled one moved not duplicated, a placeholder tip time resolved, an omitted value not erasing); /context/date?include=cbb (order, keys) and the DEFAULT response unchanged. NOT covered: D1 itself (limits, latency; batch atomicity is imitated with BEGIN/COMMIT), ESPN answering, workerd. The deploy gate's check (scripts/check-cbbd-proxy.mjs) takes no engine and covers what is SENT.`);
finished = true;
say(`${passed} of ${total} passed.`);
process.exit(passed === total ? 0 : 1);
