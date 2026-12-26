#!/usr/bin/env node
// check-drama-identity.mjs: POST /archive/drama writes only the row it names.
//
//   node scripts/check-drama-identity.mjs            the cases, through the whole Worker, on a real SQLite table
//   node scripts/check-drama-identity.mjs --mutate   Rule 90: each broken copy of the route must turn the cases red
//
// WHY. The route took the first row whose id CONTAINED the caller's id with its punctuation removed. The app sends a
// schedule position (`g1`, `g3`) for a game with no id of its own, and all seven postseason rows holding a drama_peak on
// 2026-12-26 had been named that way. ARCHIVE_DB here is node:sqlite behind the D1 calls the route makes.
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
    const env = { ARCHIVE_DB: { prepare: (sql) => stmt(sql, []) } };
    const regular = (id, sport, date, event, created = '2026-10-01 09:00:00', odds = null) => db
      .prepare('INSERT INTO regular_season_games (id, sport, date, espn_event_id, created_at, opening_odds) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, sport, date, event, created, odds);
    const post = async (source_id, drama_peak = 61, over = env) => {
      const r = await worker.fetch(new Request('https://relay.test/archive/drama', { method: 'POST', body: JSON.stringify({ source_id, drama_peak, drama_arc: '[44,61]' }) }), over, { waitUntil() {} });
      return { status: r.status, ...(await r.json()) };
    };
    const written = () => db.prepare('SELECT id, drama_peak FROM postseason_games WHERE drama_peak IS NOT NULL UNION ALL SELECT id, drama_peak FROM regular_season_games WHERE drama_peak IS NOT NULL ORDER BY id').all().map((r) => [r.id, r.drama_peak]);
    for (const [id, round] of [['nba-ecf-2026-g1', 'ecf'], ['nba_finals_2026_g2', 'finals']]) {
      db.prepare('INSERT INTO postseason_games (id, sport, series_key, round, date) VALUES (?, ?, ?, ?, ?)').run(id, 'NBA', `nba-${round}`, round, '2026-06-06');
    }
    regular('MLS_2026-10-01_e401999001', 'MLS', '2026-10-01', '401999001');
    return { db, env, post, written, regular };
  };

  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const results = [];
  const row = async (title, fn) => {
    try { await fn(fresh()); results.push([true, title]); }
    catch (e) { results.push([false, `${title}: ${e.message}`]); }
  };

  await row('a schedule position names no row', async ({ post, written }) => {
    for (const id of ['g1', 'g2', 'g19']) expect(id, (await post(id)).error, 'no_row');
    expect('written', written(), []);
  });
  await row('a row id is matched as it is, underscores and all', async ({ post, written }) => {
    expect('table', (await post('MLS_2026-10-01_e401999001')).table, 'regular_season_games');
    expect('written', written(), [['MLS_2026-10-01_e401999001', 61]]);
  });
  await row('a postseason row id is matched', async ({ post, written }) => {
    expect('table', (await post('nba-ecf-2026-g1')).table, 'postseason_games');
    expect('written', written(), [['nba-ecf-2026-g1', 61]]);
  });
  await row('an ESPN event id names its row, with or without `espn:`', async ({ post, written, regular }) => {
    regular('MLS_2026-10-02_e401999002', 'MLS', '2026-10-02', '401999002');
    expect('bare', (await post('401999001')).id, 'MLS_2026-10-01_e401999001');
    expect('prefixed', (await post('espn:401999002', 40)).id, 'MLS_2026-10-02_e401999002');
    expect('written', written(), [['MLS_2026-10-01_e401999001', 61], ['MLS_2026-10-02_e401999002', 40]]);
  });
  await row('part of an id, and a wildcard, name nothing', async ({ post, written }) => {
    for (const id of ['40199900', '1999001', 'MLS_2026', '%', 'nba%']) expect(id, (await post(id)).error, 'no_row');
    expect('written', written(), []);
  });
  await row('one game held in two rows: the one holding odds is written', async ({ post, written, regular }) => {
    regular('nba_2026-12-25_e401909097', 'nba', '2026-12-25', '401909097', '2026-12-25 09:00:00');
    regular('NBA_2026-12-25_e401909097', 'NBA', '2026-12-25', '401909097', '2026-12-25 10:00:00', '{"source":"x"}');
    expect('id', (await post('401909097')).id, 'NBA_2026-12-25_e401909097');
    expect('written', written(), [['NBA_2026-12-25_e401909097', 61]]);
  });
  await row('one event id on two sports is refused', async ({ post, written, regular }) => {
    regular('EPL_2026-10-01_e401999001', 'EPL', '2026-10-01', '401999001');
    const answer = await post('401999001');
    expect('answer', [answer.error, answer.rows.length], ['ambiguous', 2]);
    expect('written', written(), []);
  });
  await row('a scored row is not written again', async ({ post, written }) => {
    await post('nba-ecf-2026-g1', 44);
    expect('reason', (await post('nba-ecf-2026-g1', 90)).reason, 'already_scored');
    expect('written', written(), [['nba-ecf-2026-g1', 44]]);
  });
  // One stored shape (src/drama-arc.js). The app posts an object with `samples`; the runner posts the list.
  const APP_ARC = { peak: 61, trend: 'steady', samples: [{ s: 44, p: 1 }, { s: 61, p: 2 }] };
  const send = async (env, path, body) => {
    const r = await worker.fetch(new Request(`https://relay.test${path}`, { method: 'POST', body: JSON.stringify(body) }), env, { waitUntil() {} });
    return { status: r.status, ...(await r.json()) };
  };
  const arcOf = (db, id) => db.prepare('SELECT drama_arc AS a FROM postseason_games WHERE id = ? UNION ALL SELECT drama_arc FROM regular_season_games WHERE id = ?').get(id, id).a;
  for (const [route, key] of [['/archive/drama', 'source_id'], ['/archive/drama-by-id', 'id']]) {
    for (const [what, arc, stored] of [
      ["the app's object", APP_ARC, '[44,61]'],
      ["the app's object as a string", JSON.stringify(APP_ARC), '[44,61]'],
      ["the runner's list", [44, 61], '[44,61]'],
      ['no arc', null, 'null'],
    ]) {
      await row(`${route}: ${what} is stored as ${stored}`, async ({ db, env }) => {
        expect('ok', (await send(env, route, { [key]: 'nba-ecf-2026-g1', drama_peak: 61, drama_arc: arc })).ok, true);
        expect('stored', arcOf(db, 'nba-ecf-2026-g1'), stored);
      });
    }
    for (const [what, arc] of [['no samples', { peak: 61 }], ['samples without a score', { samples: [{ p: 1 }] }], ['a broken string', '{"samples":']]) {
      await row(`${route}: an object with ${what} is refused and the row stays empty`, async ({ env, written }) => {
        expect('status', (await send(env, route, { [key]: 'nba-ecf-2026-g1', drama_peak: 61, drama_arc: arc })).status, 400);
        expect('written', written(), []);
      });
    }
  }

  await row('a lookup that fails is an error, not a miss', async ({ post }) => {
    const broken = { ARCHIVE_DB: { prepare: () => ({ bind: () => ({ first: async () => { throw new Error('D1 overloaded'); } }) }) } };
    const answer = await post('401999001', 61, broken);
    expect('answer', [answer.status, answer.error], [500, 'D1 overloaded']);
  });
  return results;
}

// Each break is one change to the route or the lookup; the anchor must be found exactly once or the mutation proves nothing.
const BREAKS = [
  ["the app's object is stored as it came", 'src/drama-arc.js', 'return { text: JSON.stringify(scores) };', 'return { text: JSON.stringify(value) };'],
  ['a string object passes through', 'src/drama-arc.js', "if (!value.trimStart().startsWith('{')) return { text: value };", 'return { text: value };'],
  ['an object with no scores is stored', 'src/drama-arc.js', 'if (!scores.length || !scores.every(Number.isInteger))', 'if (false)'],
  ['the app route skips the shape', 'src/index.js', 'const appArc = storedArc(drama_arc);', 'const appArc = { text: typeof drama_arc === "string" ? drama_arc : JSON.stringify(drama_arc) };'],
  ['the runner route skips the shape', 'src/index.js', 'const runnerArc = storedArc(drama_arc);', 'const runnerArc = { text: typeof drama_arc === "string" ? drama_arc : JSON.stringify(drama_arc) };'],
  ['a row id matches in part', 'src/drama-row.js', 'WHERE id = ?`', "WHERE id LIKE '%' || ? || '%'`"],
  ['an event id matches in part', 'src/drama-row.js', 'WHERE espn_event_id = ? ORDER', "WHERE espn_event_id LIKE '%' || ? || '%' ORDER"],
  ['`espn:` is not read', 'src/drama-row.js', "named.replace(/^espn:/, '')", 'named'],
  ['postseason rows are not searched', 'src/drama-row.js', "const TABLES = ['postseason_games', 'regular_season_games'];", "const TABLES = ['regular_season_games'];"],
  ['two games under one id are not noticed', 'src/drama-row.js', '.size > 1)', '.size > 9)'],
  ['the oldest row wins over the one holding odds', 'src/drama-row.js', 'ORDER BY ${ROW_ORDER}', 'ORDER BY created_at'],
  ['the route writes through an ambiguity', 'src/index.js', 'if (row.ambiguous) {', "if (row.ambiguous) { row.table = 'regular_season_games'; row.id = row.ambiguous[0]; } if (false) {"],
  ['a scored row is written again', 'src/index.js', 'UPDATE ${table} SET drama_peak = ?, drama_arc = ? WHERE id = ? AND drama_peak IS NULL', 'UPDATE ${table} SET drama_peak = ?, drama_arc = ? WHERE id = ?'],
  ['a failed lookup reads as a miss', 'src/index.js', '{ status: 500, headers: { ...CORS, \'Content-Type\': \'application/json\' } });\n                }\n                if (!row) {', '{ status: 200, headers: { ...CORS, \'Content-Type\': \'application/json\' } });\n                }\n                if (!row) {'],
];

function mutate() {
  const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
  let caught = 0;
  for (const [name, path, from, to] of BREAKS) {
    const dir = mkdtempSync(join(tmpdir(), 'drama-id-'));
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
  console.log(`check-drama-identity --mutate: ${caught} of ${BREAKS.length} breaks caught`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-drama-identity ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases on POST /archive/drama (node:sqlite, no network)`);
process.exit(passed === results.length ? 0 : 1);
