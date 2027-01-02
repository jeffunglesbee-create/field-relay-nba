#!/usr/bin/env node
// check-player-intel.mjs: GET /v2/gio/player gives the laboratory's answers (player plan step 6). The route runs the laboratory's built file
// (src/player-intel.bundle.js) on the player tables; this check puts saved matches into those tables and requires the route's answer for each
// player asked about to be the expected one, which the laboratory made from the same matches with its own build.
//
//   node scripts/check-player-intel.mjs            the cases: the relay's own table definitions in node:sqlite, an in-memory R2, no network
//   node scripts/check-player-intel.mjs --mutate   Rule 90: each broken copy of src/ must turn the cases red
//
// The three shared files (src/player-intel.bundle.js, scripts/fixtures/player-intel-fixture.json, scripts/fixtures/player-intel-expected.json) are
// the laboratory's, byte for byte; field-laboratory scripts/check-player-intel.mjs --relay-src compares them with its pin. They are changed there
// and copied here, never edited here. SRC_DIR points at another copy of src/; --mutate uses it.
// No real club, player, match or number is in the saved matches: every one is made up.

import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const SRC = process.env.SRC_DIR || join(ROOT, 'src');
const AT = '2027-01-02T12:00:00.000Z';
const BUNDLE = 'player-intel.bundle.js';
const V2 = 'field.gio.player.v2';   // the contract's name for this answer (CONTRACTS.md), written here and not read from the module under test
const read = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const load = (name) => import(pathToFileURL(join(SRC, name)).href);

// The archive's game table is not one of src/player-rows.js TABLES; these are its columns the route reads, typed as the archive types them.
const GAMES = `CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, league TEXT, date TEXT, home TEXT, away TEXT,
  home_score INTEGER, away_score INTEGER, finalized_at TEXT, bsd_event_id TEXT)`;

/** D1 over node:sqlite, holding the saved matches in the relay's own tables. `log` counts what was asked of it. */
function d1(fixture, tables, { extra = [], down = false } = {}) {
  const db = new DatabaseSync(':memory:');
  for (const sql of tables) db.exec(sql);
  db.exec(GAMES);
  let put = 0;
  for (const [name, table] of Object.entries(fixture.tables)) {
    const insert = db.prepare(`INSERT INTO ${name} (${table.columns.join(', ')}) VALUES (${table.columns.map(() => '?').join(', ')})`);
    for (const row of table.rows) { insert.run(...row); put++; }
  }
  for (const [sql, args] of extra) db.prepare(sql).run(...args);
  const log = { batches: 0, statements: [], put };
  const wrap = (sql, args = []) => ({ sql, args, bind: (...a) => wrap(sql, a) });
  return {
    log,
    prepare: (sql) => wrap(sql),
    batch: async (stmts) => {
      log.batches++;
      if (down) throw new Error('D1 down');
      return stmts.map((s) => {
        log.statements.push(s.sql);
        return { success: true, meta: {}, results: db.prepare(s.sql).all(...s.args).map((r) => ({ ...r })) };
      });
    },
  };
}

/** R2 holding the saved stored files. `asked` lists every key read. `final: false` holds them without the full-time mark; `raw` holds that text instead. */
function r2(fixture, { final = true, raw = null } = {}) {
  const asked = [];
  return {
    asked,
    async get(key) {
      asked.push(key);
      if (!Object.hasOwn(fixture.files, key)) return null;
      const text = raw ?? JSON.stringify(fixture.files[key]);
      return { customMetadata: final ? { final: 'true', type: 'stats' } : { type: 'stats' }, uploaded: new Date(AT), async text() { return text; } };
    },
  };
}

async function cases() {
  const out = [];
  const row = async (text, fn) => {
    try { const detail = await fn(); out.push([true, detail ? `${text} (${detail})` : text]); }
    catch (e) { out.push([false, `${text}: ${String(e?.message || e).slice(0, 400)}`]); }
  };
  const must = (ok, why) => { if (!ok) throw new Error(why); };

  const fixture = read('scripts/fixtures/player-intel-fixture.json');
  const expected = read('scripts/fixtures/player-intel-expected.json');
  const mod = await load('player-intel.js');
  const { TABLES } = await load('player-rows.js');
  const rules = await load('shot-figures.js');
  const worker = (await load('index.js')).default;
  const { handleV2GioPlayerRoute, ANALYSIS_MARK, SCHEMA, NAME_MAX } = mod;
  const urlOf = (q) => new URL(`https://relay.test/v2/gio/player?${new URLSearchParams(q)}`);
  const ask = async (q, env, extra = {}) => handleV2GioPlayerRoute({ url: urlOf(q), env, now: () => AT, ...extra });
  const envOf = (dbOpts, r2Opts) => ({ ARCHIVE_DB: d1(fixture, TABLES, dbOpts), FIELD_DATA: r2(fixture, r2Opts) });
  const queryOf = (a) => ({ playerId: String(a.playerId), name: a.name });

  await row('the built file is the one the route says it runs', async () => {
    const mark = createHash('sha256').update(readFileSync(join(SRC, BUNDLE))).digest('hex').slice(0, 12);
    must(mark === ANALYSIS_MARK, `the file's mark is ${mark}, the route says ${ANALYSIS_MARK}`);
    return `mark ${mark}`;
  });

  await row("the relay's own tables take every saved row", async () => {
    const want = Object.values(fixture.tables).reduce((n, t) => n + t.rows.length, 0);
    const { log } = d1(fixture, TABLES);
    must(log.put === want && want > 0, `${log.put} of ${want} rows`);
    return `${want} rows, ${Object.keys(fixture.files).length} stored file`;
  });

  // The laboratory made the expected answers with marks on each saved shot line (`counts`, `on`); the route uses the relay's shot rules.
  await row("the relay's shot rules agree with the marks on every saved shot line", async () => {
    const lines = Object.values(fixture.files).flatMap((f) => f.shotmap);
    const off = lines.filter((s) => rules.countsAsShot(s) !== s.counts || rules.isOnTarget(s) !== s.on);
    must(lines.length > 0 && off.length === 0, `${off.length} of ${lines.length} lines differ: ${JSON.stringify(off[0])}`);
    must(lines.some((s) => !s.counts) && lines.some((s) => s.on) && lines.some((s) => s.counts && !s.on), 'the saved lines do not try each rule both ways');
    return `${lines.length} lines`;
  });

  must(expected.answers.length === fixture.asks.length && fixture.asks.length >= 2, 'the expected answers are not one for each player asked about');
  for (const [i, want] of expected.answers.entries()) {
    const who = fixture.asks[i];
    await row(`player ${who.playerId}: the route's answer is the laboratory's`, async () => {
      must(isDeepStrictEqual(want.ask, who), 'the expected answer is for another ask');
      const env = envOf();
      const res = await ask(queryOf(who), env);
      must(res.status === 200, `status ${res.status}: ${await res.clone().text()}`);
      const body = await res.json();
      must(SCHEMA === V2 && body.schema === V2 && body.ok === true && body.status === 'ok', `schema ${body.schema}, ok ${body.ok}, status ${body.status}`);
      must(isDeepStrictEqual(body.reads, want.reads), `the count of what was read differs: ${JSON.stringify(body.reads)}`);
      must(isDeepStrictEqual(body.record, want.record), 'the record differs from the expected one');
      must(isDeepStrictEqual(body.player, { id: who.playerId, name: who.name, nameFrom: 'caller' }), `player ${JSON.stringify(body.player)}`);
      must(isDeepStrictEqual(body.analysis, { mark: ANALYSIS_MARK, reads: want.reads.version }), `analysis ${JSON.stringify(body.analysis)}`);
      must(body.assembledAt === AT, `assembledAt ${body.assembledAt}`);
      must(res.headers.get('Cache-Control') === 'public, max-age=300', `Cache-Control ${res.headers.get('Cache-Control')}`);
      must(res.headers.get('Content-Type') === 'application/json', `Content-Type ${res.headers.get('Content-Type')}`);
      // It reads and writes nothing: two lists of SELECTs, each list one batch, and the one stored file of his last match.
      const { log } = env.ARCHIVE_DB;
      must(log.batches === 2 && log.statements.length === 6 && log.statements.every((s) => /^SELECT /.test(s)), `${log.batches} batches, statements ${log.statements.map((s) => s.slice(0, 12)).join(' | ')}`);
      const key = `bsd/${want.reads.league}/${want.reads.shots.event_id}/stats.json`;
      must(isDeepStrictEqual(env.FIELD_DATA.asked, [key]), `stored files asked for: ${env.FIELD_DATA.asked.join(', ')}`);
      const found = body.record.entries.filter((e) => e.outcome === 'found').length;
      return `${body.record.entries.length} entries, ${found} found, ${log.statements.length} reads, 1 stored file`;
    });
  }

  const first = fixture.asks[0];
  const wantFirst = expected.answers[0];
  must(wantFirst.reads.shots.listed > 0, 'the first player asked about has no stored shot list, so the cases below try nothing');

  await row('the Worker routes it, with the source stamp the route map gives it', async () => {
    const env = envOf();
    const res = await worker.fetch(new Request(urlOf(queryOf(first))), env, { waitUntil() {}, passThroughOnException() {} });
    must(res.status === 200, `status ${res.status}`);
    const body = await res.json();
    must(body.schema === V2 && isDeepStrictEqual(body.record, wantFirst.record), `schema ${body.schema}, or another record`);
    must(res.headers.get('X-FIELD-Source') === 'd1:ARCHIVE_DB + r2:FIELD_DATA', `X-FIELD-Source ${res.headers.get('X-FIELD-Source')}`);
    must(res.headers.get('Access-Control-Allow-Origin') === '*', 'no CORS header');
  });

  await row('a league asked for is the league used, and one that is no league is refused', async () => {
    const same = await (await ask({ ...queryOf(first), league: wantFirst.reads.league }, envOf())).json();
    must(isDeepStrictEqual(same.record, wantFirst.record) && isDeepStrictEqual(same.reads, wantFirst.reads), 'his own league, asked for by name, gives another answer');
    const env = envOf();
    const other = await ask({ ...queryOf(first), league: 'laliga' }, env);
    const body = await other.json();
    must(other.status === 200 && body.reads.league === 'laliga' && body.reads.league_season === null, `status ${other.status}, league ${body.reads?.league}, season ${body.reads?.league_season}`);
    must(body.reads.others.players === 0 && env.ARCHIVE_DB.log.batches === 1, 'a league with no season in the table was read');
    for (const league of ['eflcup', 'EPL', '']) {
      const res = await ask({ ...queryOf(first), league }, envOf());
      must(res.status === 400 && /league must be one of/.test((await res.json()).error), `league "${league}": status ${res.status}`);
    }
  });

  await row('what cannot be asked is refused before anything is read', async () => {
    const bad = [
      [{ name: 'Made Up' }, /playerId/], [{ playerId: '', name: 'Made Up' }, /playerId/], [{ playerId: '0', name: 'Made Up' }, /playerId/],
      [{ playerId: '-3', name: 'Made Up' }, /playerId/], [{ playerId: '1.5', name: 'Made Up' }, /playerId/], [{ playerId: '12a', name: 'Made Up' }, /playerId/],
      [{ playerId: '7001 OR 1=1', name: 'Made Up' }, /playerId/], [{ playerId: '1'.repeat(16), name: 'Made Up' }, /playerId/],
      [{ playerId: '7001' }, /name is required/], [{ playerId: '7001', name: '   ' }, /name is required/],
      [{ playerId: '7001', name: 'x'.repeat(NAME_MAX + 1) }, /characters or fewer/],
      [{ playerId: '7001', name: 'Made\nUp' }, /control character/], [{ playerId: '7001', name: 'Made\u0000Up' }, /control character/], [{ playerId: '7001', name: 'Made\u0085Up' }, /control character/],
    ];
    for (const [q, why] of bad) {
      const env = envOf();
      const res = await ask(q, env);
      const body = await res.json();
      must(res.status === 400 && body.ok === false && why.test(body.error), `${JSON.stringify(q)}: status ${res.status}, ${body.error}`);
      must(env.ARCHIVE_DB.log.batches === 0 && env.FIELD_DATA.asked.length === 0, `${JSON.stringify(q)}: something was read`);
      must(res.headers.get('Cache-Control') === null, 'a refusal is marked to be kept');
    }
    const long = await ask({ playerId: '7001', name: 'x'.repeat(NAME_MAX) }, envOf());
    must(long.status === 200, `a name of ${NAME_MAX} characters: status ${long.status}`);
    const spaced = await (await ask({ playerId: '7001', name: '  Made Up Subject ' }, envOf())).json();
    must(spaced.player.name === 'Made Up Subject' && isDeepStrictEqual(spaced.record, wantFirst.record), 'spaces around the name reach the record');
    return `${bad.length} asks`;
  });

  await row('without the archive or the store it answers 503', async () => {
    for (const env of [{}, { ARCHIVE_DB: d1(fixture, TABLES) }, { FIELD_DATA: r2(fixture) }, undefined]) {
      const res = await ask(queryOf(first), env);
      must(res.status === 503, `status ${res.status}`);
    }
  });

  await row('a player with no row in the table is a 404 that names no record', async () => {
    const env = envOf();
    const res = await ask({ playerId: '999999', name: 'Nobody Stored' }, env);
    const body = await res.json();
    must(res.status === 404 && body.ok === false && body.status === 'no_rows' && body.schema === V2, `status ${res.status}, ${JSON.stringify(body).slice(0, 200)}`);
    must(!('record' in body) && !('reads' in body), 'a record or a count was given');
    must(env.ARCHIVE_DB.log.batches === 1 && env.FIELD_DATA.asked.length === 0, 'more than the first list was read');
    must(res.headers.get('Cache-Control') === null, 'a 404 is marked to be kept');
  });

  await row('a stored shot list without the full-time mark is not read as the shot list', async () => {
    const env = envOf({}, { final: false });
    const res = await ask(queryOf(first), env);
    const body = await res.json();
    must(res.status === 200 && env.FIELD_DATA.asked.length === 1, `status ${res.status}, ${env.FIELD_DATA.asked.length} stored files asked for`);
    must(body.reads.shots.listed === null && body.reads.shots.his === null && typeof body.reads.shots.why === 'string', `shots ${JSON.stringify(body.reads.shots)}`);
    must(isDeepStrictEqual({ ...body.reads, shots: null }, { ...wantFirst.reads, shots: null }), 'more than the shots changed in what was read');
    must(!isDeepStrictEqual(body.record, wantFirst.record), 'the record is the one made with the shot list');
  });

  await row('a failed read is a failed answer, never a thinner one', async () => {
    const unreadable = await ask(queryOf(first), envOf({}, { raw: '{"shotmap": [' }));
    const a = await unreadable.json();
    must(unreadable.status === 500 && a.ok === false && a.error === 'player read failed' && !('record' in a), `a stored file that is not JSON: status ${unreadable.status}, ${a.error}`);
    const down = await ask(queryOf(first), envOf({ down: true }));
    const b = await down.json();
    must(down.status === 500 && b.error === 'player read failed' && /D1 down/.test(b.detail) && !('record' in b), `the archive down: status ${down.status}, ${b.error}`);
    must(down.headers.get('Cache-Control') === null && unreadable.headers.get('Cache-Control') === null, 'a failure is marked to be kept');
    const noList = { ...envOf(), ARCHIVE_DB: { prepare: (sql) => ({ sql, bind: () => ({ sql }) }), batch: async (s) => s.map(() => ({ success: true })) } };
    const c = await ask(queryOf(first), noList);
    must(c.status === 500 && /gave no list of rows/.test((await c.json()).detail), `an answer with no rows list: status ${c.status}`);
  });

  await row('a row the analyses refuse is a failed answer that says so', async () => {
    const cols = fixture.tables.bsd_player_match.columns;
    const model = fixture.tables.bsd_player_match.rows.find((r) => r[cols.indexOf('player_id')] === first.playerId && r[cols.indexOf('season_id')] === wantFirst.reads.league_season);
    const bad = cols.map((c, i) => (c === 'player_id' ? 7999 : c === 'position' ? 7 : model[i]));
    const env = envOf({ extra: [[`INSERT INTO bsd_player_match (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, bad]] });
    const res = await ask({ playerId: '7999', name: 'Badly Stored' }, env);
    const body = await res.json();
    must(res.status === 500 && body.ok === false && body.error === 'player record refused' && typeof body.detail === 'string' && body.detail.length > 0 && !('record' in body), `status ${res.status}, ${JSON.stringify(body).slice(0, 300)}`);
    return body.detail.slice(0, 80).replace(/\s+/g, ' ');
  });

  return out;
}

// ── Rule 90: each of these, made in a copy of src/, must turn a case red ────────────────────────────────────────────────────────
const I_ = 'player-intel.js';
const BREAKS = [
  ['the route says it runs another build', I_, "export const ANALYSIS_MARK = '65571c66b18d';", "export const ANALYSIS_MARK = '65571c66b18e';"],
  ['the built file is not the laboratory\'s', BUNDLE, 'no full-time shot list on file for this match', 'no full-time shot list on file for that match'],
  ['the route is not wired', 'index.js', "if (pathname === '/v2/gio/player') return handleV2GioPlayerRoute({ url, env, corsHeaders: CORS });", ''],
  ['the schema is the first reader\'s', I_, "export const SCHEMA = 'field.gio.player.v2';", "export const SCHEMA = 'field.gio.player.v1';"],
  ['any text is taken for a player id', I_, "if (id === null || !/^[1-9][0-9]{0,14}$/.test(id)) return", 'if (id === null) return'],
  ['a player id of any length is taken', I_, '/^[1-9][0-9]{0,14}$/', '/^[1-9][0-9]*$/'],
  ['a missing player id is taken', I_, "if (id === null || !/^[1-9][0-9]{0,14}$/.test(id)) return", "if (id !== null && !/^[1-9][0-9]{0,14}$/.test(id)) return"],
  ['no name is needed', I_, "if (name === '') return", 'if (false) return'],
  ['a name of any length is taken', I_, 'if (name.length > NAME_MAX) return', 'if (false) return'],
  ['a name one character too long is taken', I_, 'if (name.length > NAME_MAX) return', 'if (name.length > NAME_MAX + 1) return'],
  ['a control character is taken in a name', I_, "if (/[\\u0000-\\u001f\\u007f-\\u009f]/.test(name)) return", 'if (false) return'],
  ['only the first control characters are refused', I_, '/[\\u0000-\\u001f\\u007f-\\u009f]/', '/[\\u0000-\\u001f]/'],
  ['spaces around the name are kept', I_, "const name = given.trim();", "const name = given;"],
  ['a request with no name at all is not refused', I_, "if (given === null) return", "if (given === undefined) return"],
  ['any league name is passed on', I_, 'if (league !== null && !LEAGUES.includes(league)) return', 'if (false) return'],
  ['the league asked for is dropped', I_, "...(league !== null ? { league } : {})", '...{}'],
  ['it reads without its stores', I_, 'if (!env?.ARCHIVE_DB || !env?.FIELD_DATA) return', 'if (false) return'],
  ['it answers without the store of files', I_, 'if (!env?.ARCHIVE_DB || !env?.FIELD_DATA) return', 'if (!env?.ARCHIVE_DB) return'],
  ['a player with no row is a failed read', I_, "if (got.status === 'no_rows') {", 'if (false) {'],
  ['a player with no row is a 200', I_, "error: 'no stored row for this player' }, 404, corsHeaders);", "error: 'no stored row for this player' }, 200, corsHeaders);"],
  ['a refused record is served', I_, "if (got.status !== 'ok') return", 'if (false) return'],
  ['a refusal does not say why', I_, "detail: String(got.why) }, 500, corsHeaders);", "detail: '' }, 500, corsHeaders);"],
  ['a failed read is a 200', I_, "error: 'player read failed', detail: String(err?.message || err) }, 500, corsHeaders);", "error: 'player read failed', detail: String(err?.message || err) }, 200, corsHeaders);"],
  ['an answer with no rows list is read as no rows', I_, "if (!Array.isArray(rows)) throw new Error(`the ${r.name} read gave no list of rows`);", 'if (!Array.isArray(rows)) return [r.name, []];'],
  ['the lists are answered out of order', I_, 'const rows = answers?.[i]?.results;', 'const rows = answers?.[reads.length - 1 - i]?.results;'],
  ['each statement is sent alone', I_, 'const answers = await db.batch(reads.map((r) => db.prepare(r.sql).bind(...r.params)));', 'const answers = []; for (const r of reads) answers.push((await db.batch([db.prepare(r.sql).bind(...r.params)]))[0]);'],
  ['the in-play copy is read as the shot list', I_, "if (!held || held.customMetadata?.final !== 'true') return undefined;", 'if (!held) return undefined;'],
  ['a match with no stored list is read as one with no shots', I_, "if (!held || held.customMetadata?.final !== 'true') return undefined;", "if (!held || held.customMetadata?.final !== 'true') return [];"],
  ['a stored file that cannot be read is read as none', I_, "return JSON.parse(await held.text())?.shotmap;", "try { return JSON.parse(await held.text())?.shotmap; } catch { return undefined; }"],
  ['the shot list is another file of the match', I_, "matchFileKey(competition, eventId, 'stats')", "matchFileKey(competition, eventId, 'lineups')"],
  ['a shot on target is what counts as a shot', I_, 'rules: { countsAsShot, isOnTarget },', 'rules: { countsAsShot: isOnTarget, isOnTarget },'],
  ['the answer is not marked to be kept five minutes', I_, "200, corsHeaders, { 'Cache-Control': 'public, max-age=300' },", '200, corsHeaders, {},'],
  ['the count of what was read is left out', I_, 'assembledAt, reads: got.reads, record: got.record }', 'assembledAt, record: got.record }'],
  ['the name is not said to be the caller\'s', I_, "name: asked.ask.name, nameFrom: 'caller' };", 'name: asked.ask.name };'],
  ['the answer does not say which build made it', I_, "{ schema: SCHEMA, ok: true, status: 'ok', player, analysis, assembledAt,", "{ schema: SCHEMA, ok: true, status: 'ok', player, assembledAt,"],
  ['the time is the machine\'s, whatever the caller brings', I_, 'const assembledAt = now();', 'const assembledAt = new Date().toISOString();'],
  ['a shootout kick counts as a shot', 'shot-figures.js', " && String(s.sit ?? '').toLowerCase() !== 'shootout';", ';'],
  ['a blocked shot is on target', 'shot-figures.js', "['goal', 'save', 'blocked-off-line'].includes(", "['goal', 'save', 'block', 'blocked-off-line'].includes("],
  ['the stored files are kept under another name', 'player-rows.js', 'export const matchFileKey = (prefix, id, name) => `bsd/${prefix}/${id}/${name}.json`;', 'export const matchFileKey = (prefix, id, name) => `bsd/${prefix}/${id}-${name}.json`;'],
  ['the match table has no season', 'player-rows.js', 'event_id INTEGER NOT NULL, player_id INTEGER NOT NULL, competition TEXT NOT NULL, season_id INTEGER NOT NULL, event_date TEXT NOT NULL,', 'event_id INTEGER NOT NULL, player_id INTEGER NOT NULL, competition TEXT NOT NULL, event_date TEXT NOT NULL,'],
];

function mutate() {
  let caught = 0, applied = 0;
  for (const [name, path, from, to] of BREAKS) {
    const dir = mkdtempSync(join(tmpdir(), 'player-intel-'));
    try {
      cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const file = join(dir, 'src', path);
      const text = readFileSync(file, 'latin1');
      const n = text.split(from).length - 1;
      if (n !== 1) { console.log(`  NOT APPLIED ${name}: anchor found ${n} times`); continue; }
      writeFileSync(file, text.replace(from, () => to), 'latin1');
      applied++;
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, SRC_DIR: join(dir, 'src') }, encoding: 'utf8', timeout: 180000 });
      const red = run.status === 1 && /^\s*FAIL /m.test(run.stdout);
      console.log(`  ${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
      if (red) caught++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`check-player-intel --mutate: ${caught} of ${BREAKS.length} breaks caught (${applied} applied)`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-player-intel ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases (saved made-up matches in the relay's own tables, node:sqlite for D1, an in-memory R2, no network; the answers are compared on these matches, not on every input)`);
process.exit(passed === results.length ? 0 : 1);
