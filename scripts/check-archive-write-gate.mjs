#!/usr/bin/env node
// check-archive-write-gate.mjs: POST /archive/game and POST /journalism/game-complete take the relay secret, every
// caller in this Worker sends it, and golf rows (which the served app used to post from the browser) are written here.
//
//   node scripts/check-archive-write-gate.mjs            the cases
//   node scripts/check-archive-write-gate.mjs --mutate   Rule 90: each broken copy must turn the cases red
//
// WHY. Both routes write stored data and were open to anyone (docs/CC-CMD-2026-10-14-archive-game-unauthenticated-write.md,
// ruled 2026-10-18: gate it). The route cases run the whole Worker through worker.fetch with a real SQLite table and no
// network. INDEX_MODULE points at another copy of the Worker; --mutate uses it on a temporary copy of src/.

import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, join, dirname } from 'node:path';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const INDEX = process.env.INDEX_MODULE || join(ROOT, 'src/index.js');
const SRC = dirname(INDEX);
const SECRET = 'check-secret-not-real';

const COLUMNS = 'venue TEXT, streams TEXT, note TEXT, crew TEXT, created_at TEXT DEFAULT (datetime(\'now\')), opening_odds TEXT, closing_odds TEXT, drama_peak REAL, drama_arc TEXT, espn_event_id TEXT, league TEXT, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, importance TEXT, finalized_at TEXT, went_to_ot INTEGER, start_time TEXT, home_team_id TEXT, away_team_id TEXT, phase TEXT';
const SCHEMA = [
  `CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, tags TEXT, local_note TEXT, ${COLUMNS})`,
  `CREATE TABLE postseason_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, series_key TEXT NOT NULL, round TEXT, game_number INTEGER, series_record TEXT, series_margins TEXT, ${COLUMNS})`,
];

async function cases() {
  const { DatabaseSync } = await import('node:sqlite');
  const worker = (await import(pathToFileURL(INDEX).href)).default;
  const golf = await import(pathToFileURL(join(SRC, 'golf-archive.js')).href);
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
    const env = { ARCHIVE_DB: { prepare: (sql) => stmt(sql, []) }, RELAY_SHARED_SECRET: SECRET };
    return { db, env };
  };
  const call = async (path, body, env, headers) => {
    const r = await worker.fetch(new Request(`https://relay.test${path}`, { method: 'POST', headers, body: JSON.stringify(body) }), env, { waitUntil() {} });
    return r;
  };

  const results = [];
  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const row = async (name, fn) => {
    try { await fn(); results.push([true, name]); } catch (e) { results.push([false, `${name} :: ${String(e?.message ?? e).slice(0, 180)}`]); }
  };

  const game = { sport: 'NBA', league: 'NBA', date: '2099-01-02', home: 'Knicks', away: 'Spurs', home_score: 91, away_score: 93, source_id: '401000001' };
  const count = (db) => db.prepare('SELECT COUNT(*) AS n FROM regular_season_games').get().n;

  // ── the two routes ──────────────────────────────────────────────────────────
  for (const [label, headers, envPatch] of [
    ['no header', {}, {}],
    ['a wrong header', { 'X-FIELD-Relay': 'nope' }, {}],
    ['an empty header while the Worker holds no secret', { 'X-FIELD-Relay': '' }, { RELAY_SHARED_SECRET: '' }],
    ['the secret while the Worker holds none', { 'X-FIELD-Relay': SECRET }, { RELAY_SHARED_SECRET: undefined }],
  ]) {
    await row(`archive/game with ${label}: 401 and no row`, async () => {
      const { db, env } = fresh();
      const r = await call('/archive/game', game, { ...env, ...envPatch }, headers);
      expect('status', r.status, 401);
      expect('rows', count(db), 0);
    });
  }
  await row('archive/game with the secret: 200 and one row', async () => {
    const { db, env } = fresh();
    const r = await call('/archive/game', game, env, { 'X-FIELD-Relay': SECRET });
    expect('status', r.status, 200);
    expect('rows', count(db), 1);
  });

  const recap = { sport: 'nba', gameId: '401000001', home: 'Knicks', away: 'Spurs', homeScore: 91, awayScore: 93 };
  const recapEnv = () => {
    const sent = [];
    const { env } = fresh();
    return { sent, env: { ...env, JOURNALISM_QUEUE: { send: async (m) => sent.push(m) }, FIELD_JOURNALISM: { get: async () => null, put: async () => {} } } };
  };
  await row('journalism/game-complete with no header: 401 and nothing queued', async () => {
    const { env, sent } = recapEnv();
    const r = await call('/journalism/game-complete', recap, env, {});
    expect('status', r.status, 401);
    expect('queued', sent.length, 0);
  });
  await row('journalism/game-complete with the secret: not refused', async () => {
    const { env } = recapEnv();
    const r = await call('/journalism/game-complete', recap, env, { 'X-FIELD-Relay': SECRET });
    expect('refused', r.status === 401 || r.status === 403, false);
  });

  // ── every caller in the Worker sends the header ─────────────────────────────
  await row('every POST to the two routes in src/ carries X-FIELD-Relay (9 call sites)', async () => {
    const sites = [];
    for (const f of ['index.js', 'game-do.js', 'archive-finalize.js', 'yesterday-recap.js', 'golf-archive.js']) {
      const lines = readFileSync(join(SRC, f), 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (!/(fetch|fetchFn|post)\w*\(.*(\/archive\/game|\/journalism\/game-complete)[`'"]/.test(line)) return;
        const block = lines.slice(i, i + 6).join('\n');
        sites.push({ at: `${f}:${i + 1}`, sends: block.includes("'X-FIELD-Relay'") });
      });
    }
    expect('call sites', sites.length, 9);
    expect('without the header', sites.filter(s => !s.sends).map(s => s.at), []);
  });

  // ── golf: the rows the browser used to post ─────────────────────────────────
  const lb = (n, thru) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, toPar: i === 0 ? '-14' : '-9', thru }));
  const sb = (over = {}) => ({ active: true, eventId: '401909147', eventName: 'Q-School', round: 4, roundStatus: 'Final', leaderboard: lb(70, 18), ...over });
  const enriched = (over = {}) => ({ active: true, eventId: '401909147', name: 'Q-School', round: 4, status: 'Final', venue: 'TPC', roundStart: '2099-12-13T12:20:00.000Z', leaderboard: lb(3, 18), playoff: null, ...over });

  await row('completion: the status words, or the top 60 all through 18', async () => {
    const done = golf.isGolfRoundComplete;
    expect('final', done({ status: 'Final', leaderboard: [] }), true);
    expect('round complete', done({ status: 'Round 2 - Complete', leaderboard: [] }), true);
    expect('official', done({ status: 'OFFICIAL' }), true);
    expect('in progress, one of 60 short', done({ status: 'In Progress', leaderboard: [...lb(59, 18), { thru: 17 }] }), false);
    expect('all through', done({ status: 'In Progress', leaderboard: lb(60, 18) }), true);
    expect('small field', done({ status: 'In Progress', leaderboard: lb(59, 18) }), false);
    expect('nothing', done(null), false);
  });
  await row('the round row: the fields the browser sent, dated by the first tee in Eastern time', async () => {
    const { round } = golf.golfArchiveBodies(enriched({ roundStart: '2099-12-14T03:30:00.000Z' }));
    expect('body', round, { sport: 'golf', league: 'PGA Tour', date: '2099-12-13', home: 'Q-School', away: 'R4', home_score: '-14', start_time: '2099-12-14T03:30:00.000Z', venue: 'TPC', source_id: 'golf_401909147', note: 'P0 -14' });
  });
  await row('the playoff row', async () => {
    const po = { complete: true, start: '2099-11-23T19:09:00.000Z', players: [{ athleteId: '1', name: 'Marco' }, { athleteId: '2', name: 'Max' }], winner: { athleteId: '1', name: 'Marco', result: '-1' } };
    const { playoff } = golf.golfArchiveBodies(enriched({ playoff: po }));
    expect('body', playoff, { sport: 'golf', league: 'PGA Tour', date: '2099-11-23', home: 'Q-School', away: 'PO', home_score: -1, start_time: po.start, venue: 'TPC', source_id: 'golf_401909147', note: 'Marco won the playoff over Max' });
    expect('open playoff', golf.golfArchiveBodies(enriched({ playoff: { ...po, complete: false } })).playoff, null);
  });
  await row('no row without an event id, a name, a first tee, a numbered round or a leader', async () => {
    for (const over of [{ eventId: '' }, { name: null }, { roundStart: null }, { round: 'R' }, { leaderboard: [] }]) {
      expect(JSON.stringify(over), golf.golfArchiveBodies(enriched(over)).round, null);
    }
  });

  const deps = (over = {}) => {
    const { db, env } = fresh();
    const posts = []; let full = 0; const marks = new Map();
    const kv = { get: async (k) => marks.get(k) ?? null, put: async (k, v) => { marks.set(k, v); } };
    const d = {
      relayBase: 'https://relay.test',
      scoreboard: async () => sb(),
      enriched: async () => { full++; return enriched(); },
      fetchFn: async (url, init) => {
        posts.push({ url, header: init.headers['X-FIELD-Relay'], body: JSON.parse(init.body) });
        return worker.fetch(new Request(url, init), env, { waitUntil() {} });
      },
      ...over,
    };
    return { db, env: { ...env, FIELD_JOURNALISM: kv }, d, posts, full: () => full };
  };
  await row('the step writes one row through the gated route, then stays quiet', async () => {
    const { db, env, d, posts, full } = deps();
    const first = await golf.archiveGolfRound(env, d);
    expect('posted', first.posted, 1);
    expect('header', posts[0].header, SECRET);
    expect('row', db.prepare('SELECT date, away, home_score, note, espn_event_id FROM regular_season_games').all().map(r => ({ ...r })), [{ date: '2099-12-13', away: 'R4', home_score: -14, note: 'P0 -14', espn_event_id: 'golf_401909147' }]);
    const reads = full();
    await golf.archiveGolfRound(env, d);
    expect('second tick posts', posts.length, 1);
    expect('second tick full reads', full(), reads);
  });
  await row('with the marker gone, an unchanged row is not posted again (a number, and even par)', async () => {
    for (const toPar of ['-14', 'E']) {
      const leader = [{ name: 'P0', toPar, thru: 18 }, { name: 'P1', toPar: '+2', thru: 18 }];
      const { env, d, posts } = deps({ enriched: async () => enriched({ leaderboard: leader }) });
      const noStore = { ...env, FIELD_JOURNALISM: undefined };
      await golf.archiveGolfRound(noStore, d);
      await golf.archiveGolfRound(noStore, d);
      expect(`${toPar}: posts after two ticks`, posts.length, 1);
    }
  });
  await row('a row the app already wrote under another day is updated, not doubled', async () => {
    const { db, env, d } = deps();
    db.prepare("INSERT INTO regular_season_games (id, sport, date, home, away, home_score, note, espn_event_id) VALUES ('golf_2099-12-14_qschool_r4','golf','2099-12-14','Q-School','R4',-13,'P0 -13','golf_401909147')").run();
    await golf.archiveGolfRound(env, d);
    expect('rows', db.prepare('SELECT id, date, home_score FROM regular_season_games').all().map(r => ({ ...r })), [{ id: 'golf_2099-12-14_qschool_r4', date: '2099-12-14', home_score: -14 }]);
  });
  await row('a round still in play costs one scoreboard read and writes nothing', async () => {
    const { env, d, posts, full } = deps({ scoreboard: async () => sb({ roundStatus: 'In Progress', leaderboard: lb(70, 9) }) });
    await golf.archiveGolfRound(env, d);
    expect('posts', posts.length, 0);
    expect('full reads', full(), 0);
  });
  await row('a refused write is counted and asked again', async () => {
    const { env, d, full } = deps({ fetchFn: async () => new Response('unauthorized', { status: 401 }) });
    const r = await golf.archiveGolfRound(env, d);
    expect('errors', r.errors, 1);
    const reads = full();
    await golf.archiveGolfRound(env, d);
    expect('asked again', full(), reads + 1);
  });
  await row('a tie before the last round is written once; a tie after it is read again for a playoff', async () => {
    const tied = [{ name: 'P0', toPar: '-9', thru: 18 }, { name: 'P1', toPar: '-9', thru: 18 }];
    for (const [round, again] of [[2, 0], [4, 1]]) {
      const { env, d, full } = deps({ scoreboard: async () => sb({ round, regularRounds: 4, leaderboard: tied }) });
      d.enriched = (() => { let n = 0; const f = async () => { n++; return enriched({ round, leaderboard: tied }); }; f.reads = () => n; return f; })();
      await golf.archiveGolfRound(env, d);
      await golf.archiveGolfRound(env, d);
      expect(`round ${round}: extra full reads on the second tick`, d.enriched.reads() - 1, again);
    }
  });
  await row('between two waves nothing is complete, and a round someone has played past is not rewritten', async () => {
    const field = (ahead) => Array.from({ length: 70 }, (_, i) => ({ name: `P${i}`, toPar: '-9', thru: 18, round: i < ahead ? 2 : 1 }));
    expect('one wave in, one not started', golf.isGolfRoundComplete({ status: 'Play Suspended', leaderboard: field(30) }), false);
    expect('the other 60 behind a later starter', golf.isGolfRoundComplete({ status: 'In Progress', leaderboard: [...field(0), { thru: 3, round: 2 }] }), false);
    expect('all on one round', golf.isGolfRoundComplete({ status: 'In Progress', leaderboard: field(70) }), true);
    const behind = [{ name: 'P0', toPar: '-9', thru: 18, round: 1 }, { name: 'P1', toPar: '-8', thru: 18, round: 2 }];
    const { env, d, posts } = deps({ enriched: async () => enriched({ round: 1, leaderboard: behind }) });
    const r = await golf.archiveGolfRound(env, d);
    expect('posts', posts.length, 0);
    expect('why', r.skipped, 'a later round has begun');
  });
  await row('a playoff with no tee time is dated by the last round; an unwritable one is asked again', async () => {
    const po = { complete: true, players: [{ athleteId: '1', name: 'Marco' }, { athleteId: '2', name: 'Max' }], winner: { athleteId: '1', name: 'Marco', result: '-1' } };
    const { playoff } = golf.golfArchiveBodies(enriched({ playoff: po }));
    expect('date', playoff?.date, '2099-12-13');
    expect('start time', 'start_time' in JSON.parse(JSON.stringify(playoff)), false);
    const nameless = { complete: true, players: [], winner: {} };
    const { env, d, full } = deps({ enriched: (() => { let n = 0; const f = async () => { n++; return enriched({ playoff: nameless }); }; f.reads = () => n; return f; })() });
    await golf.archiveGolfRound(env, d);
    await golf.archiveGolfRound(env, d);
    expect('reads', d.enriched.reads(), 2);
  });
  await row('an older cached object is written but not marked done', async () => {
    const stale = [{ name: 'Alpha', toPar: '-8', thru: 18 }];
    let n = 0;
    const { env, d } = deps({ enriched: async () => { n++; return enriched({ leaderboard: stale }); } });
    await golf.archiveGolfRound(env, d);
    await golf.archiveGolfRound(env, d);
    expect('reads', n, 2);
  });
  await row('the cycle asks for the golf object without player stats, and that call leaves the served cache alone', async () => {
    const src = readFileSync(INDEX, 'utf8');
    expect('asks', src.includes('handleGolfEnriched(dateKey, env, {}, { playerStats: false })'), true);
    expect('skips the reads', src.includes('await Promise.all((playerStats ? top20 : []).map('), true);
    expect('skips the cache write', src.includes('if (playerStats && env.FIELD_JOURNALISM) {'), true);
  });
  await row('a real run of the journalism cycle writes the golf round (ESPN answers from the stored copies)', async () => {
    const RealDate = Date, realFetch = globalThis.fetch, realLog = console.log;
    const NOW = RealDate.parse('2099-12-13T20:00:00Z'); // 3pm Eastern, inside the cycle's live hours
    const kv = { get: async (k) => k.startsWith('v2:golf:scoreboard:r6:') ? JSON.stringify(sb()) : k.startsWith('golf:enriched:v10:') ? JSON.stringify(enriched()) : null, put: async () => {}, delete: async () => {}, list: async () => ({ keys: [] }) };
    const posted = [];
    globalThis.fetch = async (url, init) => {
      const u = String(url?.url ?? url);
      if (init?.method === 'POST' && u.endsWith('/archive/game')) {
        const body = JSON.parse(init.body);
        if (body.sport === 'golf') posted.push({ header: init.headers['X-FIELD-Relay'], away: body.away, date: body.date });
        return new Response('{"ok":true}');
      }
      return new Response('', { status: 404 });
    };
    globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
    console.log = () => {};
    try {
      const { env } = fresh();
      await call('/journalism/run?force=true', {}, { ...env, FIELD_JOURNALISM: kv }, {});
    } finally { globalThis.Date = RealDate; globalThis.fetch = realFetch; console.log = realLog; }
    expect('golf posts', posted, [{ header: SECRET, away: 'R4', date: '2099-12-13' }]);
  });
  await row('the journalism cycle calls the step', async () => {
    const src = readFileSync(INDEX, 'utf8');
    expect('calls', (src.match(/await archiveGolfRound\(env, \{/g) || []).length, 1);
  });

  return results;
}

const BREAKS = [
  ['the archive route takes anyone', 'src/index.js', "if (!relaySecretMatches(request.headers.get('X-FIELD-Relay'), env))\n                    return new Response('unauthorized', { status: 401, headers: CORS }); // archive/game", "if (false)\n                    return new Response('unauthorized', { status: 401, headers: CORS }); // archive/game"],
  ['the recap route takes anyone', 'src/index.js', "if (!relaySecretMatches(request.headers.get('X-FIELD-Relay'), env))\n                return new Response('unauthorized', { status: 401, headers: CORS }); // game-complete", "if (false)\n                return new Response('unauthorized', { status: 401, headers: CORS }); // game-complete"],
  ['the catch-up write drops the header', 'src/archive-finalize.js', "'X-FIELD-Relay': deps.relaySecret", "'X-Other': deps.relaySecret"],
  ['the recap catch-up drops the header', 'src/yesterday-recap.js', "'X-FIELD-Relay': env.RELAY_SHARED_SECRET", "'X-Other': env.RELAY_SHARED_SECRET"],
  ['golf: the thru fallback is gone', 'src/golf-archive.js', 'return Number.isFinite(thru) && thru >= 18 && (latest === 0 || Number(p.round) === latest);', 'return false;'],
  ['golf: two waves read as one complete round', 'src/golf-archive.js', ' && (latest === 0 || Number(p.round) === latest);', ';'],
  ['golf: a played-past round is rewritten', 'src/golf-archive.js', "if (latestRound(enriched.leaderboard) > Number(enriched.round)) {", 'if (false) {'],
  ['golf: a playoff without a tee time is dropped', 'src/golf-archive.js', 'easternDay(po.start) ?? easternDay(enriched.roundStart) : null;', 'easternDay(po.start) : null;'],
  ['golf: an unwritten playoff counts as done', 'src/golf-archive.js', ' && playoff !== null;', ';'],
  ['golf: a stale object marks the round done', 'src/golf-archive.js', 'result.errors === 0 && round && agrees &&', 'result.errors === 0 && round &&'],
  ['golf: dated by the tick, not the first tee', 'src/golf-archive.js', 'const date = easternDay(enriched.roundStart);', "const date = easternDay(new Date().toISOString());"],
  ['golf: every tick posts again', 'src/golf-archive.js', 'if (row && sameRow(row, body)) continue;', ''],
  ['golf: the app row keeps a second copy', 'src/golf-archive.js', 'const send = row ? { ...body, date: row.date } : body;', 'const send = body;'],
  ['golf: a refused write counts as done', 'src/golf-archive.js', 'if (!w.ok) { result.errors++; continue; }', ''],
  ['golf: a tie before the last round is read every tick', 'src/golf-archive.js', 'if (Number(enriched.round) < Number(regularRounds)) return true;', ''],
  ['golf: the thinner object is cached for the app', 'src/index.js', 'if (playerStats && env.FIELD_JOURNALISM) {', 'if (env.FIELD_JOURNALISM) {'],
  ['golf: the step names a date the cycle does not have', 'src/index.js', 'scoreboard: () => handleESPNGolfScoreboard(espnDate, env, {}),', 'scoreboard: () => handleESPNGolfScoreboard(espnDateGone, env, {}),'],
  ['golf: the step is not called', 'src/index.js', 'await archiveGolfRound(env, {', 'await (async () => ({}))({'],
];

function mutate() {
  let caught = 0;
  for (const [name, path, from, to] of BREAKS) {
    const dir = mkdtempSync(join(tmpdir(), 'write-gate-'));
    try {
      cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const file = join(dir, path);
      const text = readFileSync(file, 'latin1');
      const n = text.split(from).length - 1;
      if (n !== 1) { console.log(`  NOT APPLIED ${name}: anchor found ${n} times`); continue; }
      writeFileSync(file, text.replace(from, () => to), 'latin1');
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, INDEX_MODULE: join(dir, 'src/index.js') }, encoding: 'utf8', timeout: 120000 });
      const red = run.status === 1 && /^\s*FAIL /m.test(run.stdout);
      console.log(`  ${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
      if (red) caught++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`check-archive-write-gate --mutate: ${caught} of ${BREAKS.length} breaks caught`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-archive-write-gate ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases (2 write routes, 9 call sites, the golf step; node:sqlite, no network)`);
process.exit(passed === results.length ? 0 : 1);
