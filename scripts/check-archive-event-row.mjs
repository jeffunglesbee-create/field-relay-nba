#!/usr/bin/env node
// check-archive-event-row.mjs: POST /archive/game writes one row per event.
//
//   node scripts/check-archive-event-row.mjs            the cases, through the whole Worker, on a real SQLite table
//   node scripts/check-archive-event-row.mjs --mutate   Rule 90: each broken copy of the route must turn the cases red
//
// WHY. The route builds a row's id from the sport string as the caller sends it. GameDO sends `nba`, the schedule seed
// sends `NBA`, so a game GameDO saw finish got a second row: 10 NBA and 23 WNBA games, read from D1 on 2026-12-26
// (docs/CC-CMD-2026-09-13-archive-duplicate-rows.md). ARCHIVE_DB here is node:sqlite behind the D1 calls the route makes.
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

// The two games tables as `sqlite_master` of field-archive printed them on 2026-12-26.
const COLUMNS = 'venue TEXT, streams TEXT, note TEXT, crew TEXT, created_at TEXT DEFAULT (datetime(\'now\')), opening_odds TEXT, closing_odds TEXT, drama_peak REAL, drama_arc TEXT, espn_event_id TEXT, went_to_ot INTEGER DEFAULT NULL, finalized_at TEXT DEFAULT NULL, start_time TEXT, importance TEXT DEFAULT NULL, inplay_odds TEXT DEFAULT NULL, bsd_event_id TEXT DEFAULT NULL, home_team_id TEXT DEFAULT NULL, away_team_id TEXT DEFAULT NULL, phase TEXT DEFAULT NULL, league TEXT, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER';
const SCHEMA = [
  `CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, tags TEXT, local_note TEXT, ${COLUMNS})`,
  `CREATE TABLE postseason_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, series_key TEXT NOT NULL, round TEXT, game_number INTEGER, series_record TEXT, series_margins TEXT, ${COLUMNS})`,
];

async function cases() {
  const { DatabaseSync } = await import('node:sqlite');
  const worker = (await import(pathToFileURL(INDEX).href)).default;
  globalThis.fetch = async (u) => { throw new Error(`no network in this check: ${String(u?.url ?? u)}`); };
  console.error = () => {}; console.warn = () => {};

  const fresh = () => {
    const db = new DatabaseSync(':memory:');
    for (const s of SCHEMA) db.exec(s);
    const stmt = (sql, args) => ({
      bind: (...a) => stmt(sql, a),
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    });
    const env = { ARCHIVE_DB: { prepare: (sql) => stmt(sql, []) }, RELAY_SHARED_SECRET: 'stub' };
    const post = async (body) => {
      const r = await worker.fetch(new Request('https://relay.test/archive/game', { method: 'POST', headers: { 'X-FIELD-Relay': 'stub' }, body: JSON.stringify(body) }), env, { waitUntil() {} });
      const j = await r.json();
      if (r.status !== 200) throw new Error(`the route answered ${r.status}: ${JSON.stringify(j).slice(0, 100)}`);
      return j;
    };
    const rows = (table = 'regular_season_games') => db.prepare(`SELECT * FROM ${table} ORDER BY created_at, id`).all();
    const day = async (date) => {
      const r = await worker.fetch(new Request(`https://relay.test/context/date/${date}`), env, { waitUntil() {} });
      const j = await r.json();
      if (r.status !== 200) throw new Error(`the day list answered ${r.status}`);
      return j.games.regular.map((g) => g.id);
    };
    const put = (id, sport, date, home, away, eventId, extra = {}) => db.prepare(
      'INSERT INTO regular_season_games (id, sport, date, home, away, espn_event_id, created_at, opening_odds, start_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, sport, date, home, away, eventId, extra.created ?? '2026-12-25 10:00:00', extra.odds ?? null, extra.start ?? null);
    return { db, post, rows, day, put };
  };

  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const results = [];
  const row = async (name, fn) => {
    try { await fn(fresh()); results.push([true, name]); } catch (e) { results.push([false, `${name} :: ${String(e?.message ?? e).slice(0, 160)}`]); }
  };

  const EVENT = '401909097';
  const seed = { sport: 'NBA', league: 'NBA', date: '2026-12-25', home: 'Knicks', away: 'Spurs', venue: 'Madison Square Garden', start_time: '2026-12-25T17:00Z', source_id: EVENT };
  const done = { sport: 'nba', league: 'NBA', date: '2026-12-25', home: 'New York Knicks', away: 'San Antonio Spurs', home_score: 91, away_score: 93, source_id: EVENT };

  await row('GameDO after the seed: one row, the seeded id and names, with the score', async ({ post, rows }) => {
    await post(seed);
    const answer = await post(done);
    const all = rows();
    expect('rows', all.length, 1);
    expect('answered id', answer.id, `NBA_2026-12-25_e${EVENT}`);
    expect('row', [all[0].id, all[0].home, all[0].away, all[0].home_score, all[0].away_score, all[0].start_time, all[0].finalized_at !== null],
      [`NBA_2026-12-25_e${EVENT}`, 'Knicks', 'Spurs', 91, 93, '2026-12-25T17:00Z', true]);
  });
  await row('GameDO first, then the seed: one row, and the seed fills the start time', async ({ post, rows }) => {
    await post(done);
    await post(seed);
    const all = rows();
    expect('rows', all.length, 1);
    expect('row', [all[0].home, all[0].home_score, all[0].start_time], ['New York Knicks', 91, '2026-12-25T17:00Z']);
  });
  await row('WNBA, stored as `WNBA` by the seed and `wnba` by GameDO: one row', async ({ post, rows }) => {
    await post({ ...seed, sport: 'WNBA', league: 'WNBA' });
    await post({ ...done, sport: 'wnba', league: 'WNBA' });
    expect('rows', rows().map((r) => [r.sport, r.home_score]), [['WNBA', 91]]);
  });
  await row('the same event id on the next day keeps its own row (an event that spans days)', async ({ post, rows }) => {
    await post(seed);
    await post({ ...done, date: '2026-12-26' });
    expect('rows', rows().map((r) => [r.date, r.home_score]), [['2026-12-25', null], ['2026-12-26', 91]]);
  });
  await row('two rows already stored for one event: the write goes to the one holding odds', async ({ db, post, rows }) => {
    const put = (id, created, odds) => db.prepare('INSERT INTO regular_season_games (id, sport, date, home, away, espn_event_id, created_at, opening_odds) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, 'NBA', '2026-12-25', 'Knicks', 'Spurs', EVENT, created, odds);
    put(`nba_2026-12-25_e${EVENT}`, '2026-12-25 09:00:00', null);
    put(`NBA_2026-12-25_e${EVENT}`, '2026-12-25 10:00:00', '{"source":"x"}');
    await post(done);
    expect('scores', rows().map((r) => [r.id, r.home_score]), [[`nba_2026-12-25_e${EVENT}`, null], [`NBA_2026-12-25_e${EVENT}`, 91]]);
  });
  await row('the same event id sixty days later (a moved match) keeps its own row', async ({ post, rows }) => {
    await post(seed);
    await post({ ...seed, date: '2027-02-23' });
    expect('rows', rows().length, 2);
  });
  await row('the same number in another sport keeps its own row', async ({ post, rows }) => {
    await post(seed);
    await post({ ...done, sport: 'nhl', league: 'NHL' });
    expect('rows', rows().length, 2);
  });
  // NHL: GameDO knows a game by the league's 10-digit id and the full team names; the seed by the ESPN id and nicknames.
  const nhlSeed = { sport: 'NHL', league: 'NHL', date: '2026-11-21', home: 'Hurricanes', away: 'Oilers', start_time: '2026-11-21T18:00Z', source_id: '401892754' };
  const nhlDone = { sport: 'nhl', league: 'NHL', date: '2026-11-21', home: 'Carolina Hurricanes', away: 'Edmonton Oilers', home_score: 7, away_score: 4, source_id: '2026020359' };
  await row('NHL, GameDO after the seed: one row, the ESPN id and the seeded names kept', async ({ post, rows }) => {
    await post(nhlSeed);
    await post(nhlDone);
    expect('rows', rows().map((r) => [r.id, r.espn_event_id, r.home, r.home_score]), [['NHL_2026-11-21_e401892754', '401892754', 'Hurricanes', 7]]);
  });
  await row('NHL, GameDO first then the seed: one row, and it takes the ESPN id', async ({ post, rows }) => {
    await post(nhlDone);
    await post(nhlSeed);
    expect('rows', rows().map((r) => [r.espn_event_id, r.home_score, r.start_time]), [['401892754', 7, '2026-11-21T18:00Z']]);
  });
  await row('NHL, one club in common is not the same game', async ({ post, rows }) => {
    await post({ ...nhlSeed, home: 'Islanders', away: 'Devils' });
    await post({ ...nhlDone, home: 'New York Rangers', away: 'New Jersey Devils' });
    expect('rows', rows().length, 2);
  });
  await row('NHL, the same clubs on the next day keep their own row', async ({ post, rows }) => {
    await post(nhlSeed);
    await post({ ...nhlDone, date: '2026-11-22' });
    expect('rows', rows().length, 2);
  });
  await row('another sport with the same team names on the same day is not written to the NHL row', async ({ post, rows }) => {
    await post({ ...nhlSeed, home: 'Rangers', away: 'Kings' });
    await post({ ...nhlDone, sport: 'MLB', league: 'MLB', home: 'Texas Rangers', away: 'Los Angeles Kings', source_id: '401000009' });
    expect('rows', rows().map((r) => r.home_score).sort(), [7, null]);
  });
  await row('two events, same teams, same day (a doubleheader) stay two rows', async ({ post, rows }) => {
    const game = { sport: 'MLB', date: '2026-09-04', home: 'Guardians', away: 'Tigers' };
    await post({ ...game, source_id: '401000001' });
    await post({ ...game, source_id: '401000002' });
    expect('rows', rows().length, 2);
  });
  await row('the same caller writing again still refreshes its names', async ({ post, rows }) => {
    await post({ ...seed, sport: 'WNBA', home: 'Dream', away: 'Lynx' });
    await post({ ...seed, sport: 'WNBA', home: 'Atlanta Dream', away: 'Minnesota Lynx' });
    expect('rows', rows().map((r) => [r.home, r.away]), [['Atlanta Dream', 'Minnesota Lynx']]);
  });
  await row('a golf source id is not a bare event id: two rounds stay two rows', async ({ post, rows }) => {
    const round = { sport: 'golf', home: 'Hero World Challenge R1', away: 'Field', source_id: 'golf_401850982' };
    await post({ ...round, date: '2026-12-03' });
    await post({ ...round, date: '2026-12-04' });
    expect('rows', rows().length, 2);
  });
  await row('a series write goes to the postseason table as before, and the other row is not touched', async ({ post, rows }) => {
    await post(seed);
    await post({ ...done, series_key: 'nba-finals-2027', round: 'F' });
    expect('postseason row ids', rows('postseason_games').map((r) => r.id), ['nba_nba-finals-2027_f_2026-12-25']);
    expect('regular rows', rows().map((r) => r.home_score), [null]);
  });
  // The day list: second copies stored before the writer was fixed are kept and not served.
  await row('day list: two stored copies of an NBA and a WNBA game are served once, the seeded row, and nothing is deleted', async ({ day, put, rows }) => {
    put(`nba_2026-12-25_e${EVENT}`, 'nba', '2026-12-25', 'New York Knicks', 'San Antonio Spurs', EVENT, { created: '2026-12-25 09:00:00' });
    put(`NBA_2026-12-25_e${EVENT}`, 'NBA', '2026-12-25', 'Knicks', 'Spurs', EVENT, { start: '2026-12-25T17:00Z' });
    put('wnba_2026-12-25_e401700001', 'wnba', '2026-12-25', 'Atlanta Dream', 'Minnesota Lynx', '401700001', { odds: '{"a":1}' });
    put('WNBA_2026-12-25_e401700001', 'WNBA', '2026-12-25', 'Dream', 'Lynx', '401700001', { odds: '{"a":2}', start: '2026-12-25T19:00Z' });
    expect('served', (await day('2026-12-25')).sort(), [`NBA_2026-12-25_e${EVENT}`, 'WNBA_2026-12-25_e401700001']);
    expect('stored', rows().length, 4);
  });
  await row('day list: two stored copies of an NHL game, under two ids, are served once', async ({ day, put }) => {
    put('nhl_2026-11-21_e2026020359', 'nhl', '2026-11-21', 'Carolina Hurricanes', 'Edmonton Oilers', '2026020359', { created: '2026-11-21 20:00:00' });
    put('NHL_2026-11-21_e401892754', 'NHL', '2026-11-21', 'Hurricanes', 'Oilers', '401892754', { start: '2026-11-21T18:00Z' });
    put('NHL_2026-11-21_e401892755', 'NHL', '2026-11-21', 'Devils', 'Rangers', '401892755');
    expect('served', (await day('2026-11-21')).sort(), ['NHL_2026-11-21_e401892754', 'NHL_2026-11-21_e401892755']);
  });
  await row('day list: a baseball doubleheader and two golf rows under one event id are all served', async ({ day, put }) => {
    put('MLB_2026-09-04_e401000001', 'MLB', '2026-09-04', 'Guardians', 'Tigers', '401000001');
    put('MLB_2026-09-04_e401000002', 'MLB', '2026-09-04', 'Guardians', 'Tigers', '401000002');
    put('golf_R4', 'golf', '2026-09-04', 'Hero World Challenge', 'R4', 'golf_401850982');
    put('golf_PO', 'golf', '2026-09-04', 'Hero World Challenge', 'PO', 'golf_401850982');
    expect('served', (await day('2026-09-04')).length, 4);
  });
  await row('day list: rows with no event id, and rows of one event on different dates, are all served', async ({ day, put }) => {
    put('NBA_a', 'NBA', '2026-12-26', 'Knicks', 'Spurs', null);
    put('NBA_b', 'NBA', '2026-12-26', 'Knicks', 'Spurs', null);
    put('NBA_c', 'NBA', '2026-12-26', 'Lakers', 'Suns', '401000010');
    put('NBA_d', 'NBA', '2026-12-27', 'Lakers', 'Suns', '401000010');
    expect('served', [(await day('2026-12-26')).length, (await day('2026-12-27')).length], [3, 1]);
  });
  return results;
}

// Each break is one change to the route or the lookup; the anchor must be found exactly once or the mutation proves nothing.
const BREAKS = [
  ['the route stops asking', 'src/index.js', '? await heldRow(env.ARCHIVE_DB,', '? null && await heldRow(env.ARCHIVE_DB,'],
  ['sports are compared with their case', 'src/archive-event-row.js', 'upper(sport) = upper(?)', 'sport = ?'],
  ['any date matches', 'src/archive-event-row.js', 'AND date = ?', 'AND (date = ? OR 1)'],
  ['any sport matches', 'src/archive-event-row.js', 'AND upper(sport) = upper(?)', 'AND (upper(sport) = upper(?) OR 1)'],
  ['odds no longer decide between two rows', 'src/archive-event-row.js', '(opening_odds IS NOT NULL OR closing_odds IS NOT NULL) DESC,', ''],
  ['NHL is not matched by its teams', 'src/archive-event-row.js', "String(sport).toUpperCase() !== 'NHL'", 'true'],
  ['another sport is matched against NHL rows', 'src/archive-event-row.js', "if (byEvent || String(sport).toUpperCase() !== 'NHL') return byEvent;", 'if (byEvent) return byEvent;'],
  ['the league id overwrites the ESPN id', 'src/index.js', 'moved && keepsEventId(held, source_id) ? null :', ''],
  ['one club in common is enough', 'src/archive-event-row.js', 'sameClub(r.home, home) && sameClub(r.away, away)', 'sameClub(r.home, home) || sameClub(r.away, away)'],
  ['the found row takes the caller\'s names', 'src/index.js', 'moved && held.home != null ? null : home || null', 'home || null'],
  ['a caller can no longer refresh its own names', 'src/index.js', 'const moved = held != null && held.id !== id;', 'const moved = held != null;'],
  ['the day list serves every stored copy', 'src/index.js', 'regular:    reg.status === \'fulfilled\' ? oneRowPerEvent(reg.value.results || []) : [],', 'regular:    reg.status === \'fulfilled\' ? (reg.value.results || []) : [],'],
  ['the day list folds every sport', 'src/archive-event-row.js', "if (!ONE_ROW_SPORTS.has(sport)) return false;", ''],
  ['the day list keeps the newer copy', 'src/archive-event-row.js', 'const ordered = [...rows].sort(byRowOrder);', 'const ordered = [...rows].sort(byRowOrder).reverse();'],
  ['the day list folds NHL games with one club in common', 'src/archive-event-row.js', 'sameClub(k.home, r.home) && sameClub(k.away, r.away)', 'sameClub(k.home, r.home) || sameClub(k.away, r.away)'],
  ['a series write is redirected too', 'src/index.js', 'const held = !series_key && isEspnEventId(source_id)', 'const held = isEspnEventId(source_id)'],
];

function mutate() {
  const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
  let caught = 0;
  for (const [name, path, from, to] of BREAKS) {
    const dir = mkdtempSync(join(tmpdir(), 'event-row-'));
    try {
      cpSync(join(root, 'src'), join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const file = join(dir, path);
      const text = readFileSync(file, 'latin1');
      const count = text.split(from).length - 1;
      if (count !== 1) { console.log(`  NOT APPLIED ${name}: anchor found ${count} times`); continue; }
      writeFileSync(file, text.replace(from, () => to), 'latin1');
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, INDEX_MODULE: join(dir, 'src/index.js') }, encoding: 'utf8', timeout: 120000 });
      const red = run.status === 1 && /^\s*FAIL /m.test(run.stdout);
      console.log(`  ${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
      if (red) caught++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`check-archive-event-row --mutate: ${caught} of ${BREAKS.length} breaks caught`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-archive-event-row ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases on POST /archive/game (node:sqlite, no network)`);
process.exit(passed === results.length ? 0 : 1);
