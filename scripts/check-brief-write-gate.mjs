#!/usr/bin/env node
// check-brief-write-gate.mjs: what POST /archive/brief takes without the relay secret, that POST /archive/score-by-id
// takes the secret, that the relay's writers do not quote an app row, and that every caller that needs the secret sends it.
//
//   node scripts/check-brief-write-gate.mjs            the cases
//   node scripts/check-brief-write-gate.mjs --mutate   Rule 90: each broken copy must turn the cases red
//
// THE RULES (2026-12-29; src/app-brief.js states the first):
//   1. Without the secret a post to /archive/brief adds one of the app's briefs and never changes a row. The relay sets
//      source 'client' and scores it itself; an id already held is answered before the scorer is called.
//   2. A writer's prompt never carries an app row, and an app row does not count as the relay's own recap or preview.
//   3. With the secret a post replaces, as before. /archive/score-by-id takes the secret.
//
// HOW. The whole Worker through worker.fetch, the analytics run and the bracket object, on a real SQLite database with
// the briefs table's own DDL. No network: fetch is a stand-in that records what a model was asked. CHECK_ROOT points at
// another copy of the repository; --mutate uses it on a temporary copy.

import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdtempSync, mkdirSync, cpSync, copyFileSync, readFileSync, writeFileSync, rmSync, symlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const ROOT = process.env.CHECK_ROOT || REPO;
const SECRET = 'check-secret-not-real';
const signedHeaders = { 'X-FIELD-Relay': SECRET };

// The kinds jubilant-bassoon src/legacy/field.js hands to each of its two helpers (read 2026-12-29).
const DATED = ['compound', 'series_preview', 'game_ondemand', 'slate', 'mlb_game', 'wnba_game', 'stakes', 'epl_match', 'wc_tab', 'night_owl'];
const STAMPED = ['series_preview', 'stakes_brief'];
const WHOLE_DAY = ['compound', 'slate', 'wc_tab'];

async function cases() {
  const { DatabaseSync } = await import('node:sqlite');
  const at = (f) => pathToFileURL(join(ROOT, f)).href;
  const worker = (await import(at('src/index.js'))).default;
  const { BracketDO } = await import(at('src/bracket-do.js'));
  const { analyticsEngine } = await import(at('src/analytics-engine.js'));
  const { restoreStoredRecap } = await import(at('src/stored-recap.js'));
  const recaps = await import(at('src/yesterday-recap.js'));
  const raw = readFileSync(join(ROOT, 'src/index.js'), 'utf8');
  console.log = () => {}; console.error = () => {}; console.warn = () => {};

  // ── the model and the network ───────────────────────────────────────────────
  let asked = [];   // every prompt a model was asked
  let posted = [];  // every POST that left for anything else
  const reply = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  let scoreMissing = [], board = { games: [] };
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input?.url ?? input);
    if (url.includes('field-claude-proxy')) {
      asked.push(JSON.parse(init.body).messages[0].content);
      return reply({ content: [{ type: 'text', text: 'Knicks beat Spurs 93-91 on Tuesday.' }] }, 200, { 'X-FIELD-Model': 'stand-in' });
    }
    if (url.includes('/archive/score-missing')) return reply({ ok: true, games: scoreMissing, count: scoreMissing.length });
    if (url.includes('/v2/games')) return reply(board);
    if (init.method === 'POST') { posted.push({ url, init }); return reply({ ok: true }); }
    if (url.includes('/wc/standings')) return reply({ groups: {} });
    if (url.includes('/wc/odds-probs')) return reply({ probs: [] });
    throw new Error(`no network in this check: ${url}`);
  };

  // ── the database ────────────────────────────────────────────────────────────
  const ddl = [
    /`(\s*CREATE TABLE IF NOT EXISTS briefs \([^`]*\))`/,
    /`(ALTER TABLE briefs ADD COLUMN updated_at[^`]*)`/,
    /`(ALTER TABLE briefs ADD COLUMN scoring_version[^`]*)`/,
    /`(CREATE TRIGGER IF NOT EXISTS briefs_set_updated_at[^`]*)`/,
  ].map((re) => { const m = re.exec(raw); if (!m) throw new Error(`briefs DDL not found: ${re}`); return m[1]; });
  const GAME = 'sport TEXT, league TEXT, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, venue TEXT, streams TEXT, note TEXT, crew TEXT, importance TEXT, espn_event_id TEXT, bsd_event_id TEXT, finalized_at TEXT, start_time TEXT, went_to_ot INTEGER, drama_peak REAL, drama_arc TEXT, opening_odds TEXT, closing_odds TEXT, created_at TEXT DEFAULT (datetime(\'now\'))';
  const fresh = () => {
    const db = new DatabaseSync(':memory:');
    for (const s of ddl) db.exec(s);
    db.exec(`CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, ${GAME})`);
    db.exec(`CREATE TABLE postseason_games (id TEXT PRIMARY KEY, series_key TEXT, round TEXT, game_number INTEGER, ${GAME})`);
    const h = { db, blind: false };
    const stmt = (sql, args) => ({
      bind: (...a) => stmt(sql, a),
      // `blind`: the read of the id finds nothing although the row is there, as when the row lands just after the read.
      first: async () => (h.blind && sql.startsWith('SELECT 1 AS held') ? null : db.prepare(sql).get(...args) ?? null),
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    });
    h.env = { ARCHIVE_DB: { prepare: (sql) => stmt(sql, []), batch: async (list) => Promise.all(list.map((s) => s.run())) }, RELAY_SHARED_SECRET: SECRET };
    h.rows = () => db.prepare('SELECT * FROM briefs ORDER BY id').all().map((r) => ({ ...r }));
    h.row = (id) => { const r = db.prepare('SELECT * FROM briefs WHERE id = ?').get(id); return r ? { ...r } : null; };
    h.brief = (o) => {
      const r = { date: '2026-12-19', brief_type: 'game_recap', sport: 'NBA', game_id: null, brief_text: 'A stored line about the game.', quality_score: null, source: 'cron', created_at: '2026-12-19 04:00:00', ...o };
      const k = Object.keys(r);
      db.prepare(`INSERT INTO briefs (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).run(...k.map((c) => r[c]));
    };
    h.game = (o, table = 'regular_season_games') => {
      const k = Object.keys(o);
      db.prepare(`INSERT INTO ${table} (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).run(...k.map((c) => o[c]));
    };
    return h;
  };
  const call = async (env, path, body, headers = {}, method = 'POST') => {
    const r = await worker.fetch(new Request(`https://relay.test${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {} });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* a 401 in plain text */ }
    return { status: r.status, json };
  };

  const results = [];
  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const ok = (name, cond) => { if (!cond) throw new Error(`${name} does not hold`); };
  const row = async (name, fn) => {
    asked = []; posted = [];
    try { await fn(); results.push([true, name]); } catch (e) { results.push([false, `${name} :: ${String(e?.message ?? e).slice(0, 260)}`]); }
  };

  // Two phrases the quality chain sends back to the model, so a scored post is seen as a model call.
  const PROSE = 'The Knicks stunned the Spurs in a thriller for the ages, an instant classic that nobody will forget.';
  const TODAY = '2026-12-19';
  const dated = (kind, gameId, over = {}) => ({ id: `${kind}_${TODAY}_${gameId || 'all'}`, brief_type: kind, date: TODAY, sport: 'NBA', game_id: gameId || null, brief_text: PROSE, ...over });
  const stamped = (kind, gameId, sport, over = {}) => ({ id: `${kind}_${gameId || sport || 'unknown'}_${TODAY}_1797700000000`, brief_type: kind, date: TODAY, sport: sport || null, game_id: gameId || null, brief_text: PROSE, ...over });

  // ── 1. a post without the secret ────────────────────────────────────────────
  await row('no secret, a new id: stored as the app\'s, scored by the relay, the caller\'s score and source not taken', async () => {
    const h = fresh();
    const r = await call(h.env, '/archive/brief', dated('night_owl', '401', { quality_score: 999, source: 'cron' }));
    expect('status', r.status, 200);
    const got = h.row('night_owl_2026-12-19_401');
    expect('source', got.source, 'client');
    ok('a score the relay computed', typeof got.quality_score === 'number' && got.quality_score !== 999);
    ok('the scorer\'s stamp', Number.isInteger(got.scoring_version));
    ok('the scorer asked the model (the probe the next case relies on)', asked.length > 0);
  });
  await row('no secret, an id already held: unchanged, no model call', async () => {
    const h = fresh();
    h.brief({ id: 'night_owl_2026-12-19_401', brief_type: 'night_owl', brief_text: 'The first version.', quality_score: 150, source: 'client' });
    const before = h.rows();
    const r = await call(h.env, '/archive/brief', dated('night_owl', '401', { quality_score: 200, source: 'cron' }));
    expect('answer', [r.status, r.json.stored], [200, false]);
    expect('rows', h.rows(), before);
    expect('model calls', asked.length, 0);
  });
  await row('no secret, a row landing between the read and the write: unchanged', async () => {
    const h = fresh();
    h.brief({ id: 'night_owl_2026-12-19_401', brief_type: 'night_owl', brief_text: 'The first version.', source: 'client' });
    const before = h.rows();
    h.blind = true;
    await call(h.env, '/archive/brief', dated('night_owl', '401'));
    expect('rows', h.rows(), before);
  });
  for (const [label, headers, envPatch] of [
    ['a wrong header', { 'X-FIELD-Relay': 'nope' }, {}],
    ['an empty header while the Worker holds no secret', { 'X-FIELD-Relay': '' }, { RELAY_SHARED_SECRET: '' }],
    ['the secret while the Worker holds none', signedHeaders, { RELAY_SHARED_SECRET: undefined }],
  ]) {
    await row(`${label} is no secret: a held row is unchanged`, async () => {
      const h = fresh();
      h.brief({ id: 'game_recap_nba_401', game_id: '401', source: 'completion-trigger' });
      h.brief({ id: 'night_owl_2026-12-19_401', brief_type: 'night_owl', source: 'client' });
      const before = h.rows();
      const env = { ...h.env, ...envPatch };
      await call(env, '/archive/brief', dated('night_owl', '401'), headers);
      await call(env, '/archive/brief', { ...dated('night_owl', '401'), id: 'game_recap_nba_401' }, headers);
      expect('rows', h.rows(), before);
    });
  }
  await row(`no secret, every kind the app writes is taken (${DATED.length} dated forms, ${STAMPED.length} stamped)`, async () => {
    const h = fresh();
    const bodies = [
      ...DATED.map((k) => dated(k, WHOLE_DAY.includes(k) ? null : '401')),
      ...STAMPED.map((k) => stamped(k, '402', 'NBA')),
      stamped('stakes_brief', null, 'FIFA World Cup 2026'), // the sport stands where there is no game id, as sent
      stamped('stakes_brief', null, null),
      dated('game_ondemand', 'espn:401879227'),
      dated('mlb_game', null),
      dated('series_preview', 403), // a number for a game id
    ];
    for (const b of bodies) expect(`${b.id}`, (await call(h.env, '/archive/brief', b)).status, 200);
    expect('rows', h.rows().length, bodies.length);
    expect('sources', [...new Set(h.rows().map((r) => r.source))], ['client']);
  });
  await row('no secret, any other kind or id form is refused: no row, no model call', async () => {
    const h = fresh();
    const bodies = [
      ...['pre_game', 'game_recap', 'game_live', 'game_brief', 'debrief', 'bracket_delta', 'mlb_series_result', 'narrative_context'].map((k) => dated(k, '401')),
      dated('night_owl', '401', { id: 'game_recap_nba_401' }),
      dated('night_owl', '401', { id: 'series_preview_nba_finals_2026' }),
      dated('night_owl', '401', { id: 'night_owl_2026-12-18_401' }),
      dated('night_owl', '401', { id: 'night_owl_2026-12-19_402' }),
      dated('night_owl', '401', { id: 'night_owl_2026-12-19_401_extra' }),
      dated('slate', 'cron'),      // the relay's own slate row for a day is slate_<date>_cron
      dated('slate', 'backfill'),
      dated('compound', '401'),
      dated('wc_tab', '401'),
      dated('night_owl', '401', { date: 'today', id: 'night_owl_today_401' }),
      { ...stamped('stakes_brief', '401', 'NBA'), id: 'stakes_brief_401_2026-12-19_soon' },
      stamped('night_owl', '401', 'NBA'), // night_owl has no stamped form
      dated('stakes_brief', '401'),       // and stakes_brief no dated one
      dated('night_owl', '401', { brief_text: { a: 1 } }),
    ];
    for (const b of bodies) expect(`${b.brief_type} ${b.id}`, (await call(h.env, '/archive/brief', b)).status, 401);
    expect('rows', h.rows(), []);
    expect('model calls', asked.length, 0);
  });

  // ── 3. with the secret ──────────────────────────────────────────────────────
  await row('the secret replaces a row, with the source and score sent', async () => {
    const h = fresh();
    h.brief({ id: 'night_owl_2026-12-19_401', brief_type: 'night_owl', brief_text: 'The first version.', quality_score: 100, source: 'client' });
    const r = await call(h.env, '/archive/brief', dated('night_owl', '401', { brief_text: 'A corrected version.', quality_score: 210, source: 'repair' }), signedHeaders);
    expect('status', r.status, 200);
    const got = h.row('night_owl_2026-12-19_401');
    expect('row', [got.brief_text, got.quality_score, got.source], ['A corrected version.', 210, 'repair']);
  });
  await row('the bracket object\'s post: it sends the secret, and the route takes it as sent', async () => {
    const h = fresh();
    const pending = [];
    const bracket = new BracketDO({ storage: { put: async () => {}, get: async () => null }, waitUntil: (p) => pending.push(p), getWebSockets: () => [] }, { RELAY_SHARED_SECRET: SECRET });
    bracket.currentSnapshot = { teams: [] };
    await bracket._recomputeAndBroadcast({ gameId: 'espn:760901', home: 'A', away: 'B', hs: 1, as: 0 });
    await Promise.all(pending);
    const sent = posted.filter((p) => p.url.endsWith('/archive/brief'));
    expect('posts', sent.length, 1);
    const r = await worker.fetch(new Request(sent[0].url, sent[0].init), h.env, { waitUntil() {} });
    expect('status', r.status, 200);
    expect('rows', h.rows().map((x) => [x.brief_type, x.source, x.game_id]), [['bracket_delta', 'bracket_do', '760901']]);
  });

  const score = { id: 'G1', home_score: 3, away_score: 2 };
  const scoreDb = () => { const h = fresh(); h.game({ id: 'G1', sport: 'NBA', date: TODAY, home: 'Knicks', away: 'Spurs', home_score: 1, away_score: 0 }); return h; };
  const scores = (h) => { const g = h.db.prepare("SELECT home_score, away_score FROM regular_season_games WHERE id = 'G1'").get(); return [g.home_score, g.away_score]; };
  for (const [label, headers, envPatch] of [
    ['no header', {}, {}],
    ['a wrong header', { 'X-FIELD-Relay': 'nope' }, {}],
    ['an empty header while the Worker holds no secret', { 'X-FIELD-Relay': '' }, { RELAY_SHARED_SECRET: '' }],
    ['the secret while the Worker holds none', signedHeaders, { RELAY_SHARED_SECRET: undefined }],
  ]) {
    await row(`archive/score-by-id with ${label}: 401, the score unchanged`, async () => {
      const h = scoreDb();
      const r = await call({ ...h.env, ...envPatch }, '/archive/score-by-id', score, headers);
      expect('status', r.status, 401);
      expect('score', scores(h), [1, 0]);
    });
  }
  await row('archive/score-by-id with the secret: 200 and the score is written', async () => {
    const h = scoreDb();
    const r = await call(h.env, '/archive/score-by-id', score, signedHeaders);
    expect('status', r.status, 200);
    expect('score', scores(h), [3, 2]);
  });
  await row('the score filler\'s write is taken by the route, and its workflow hands it the secret', async () => {
    const h = scoreDb();
    scoreMissing = [{ id: 'G1', sport: 'MLB', date: '2020-01-02', home: 'Knicks', away: 'Spurs' }];
    board = { games: [{ state: 'final', espnEventId: '9', home: { name: 'Knicks', score: 3 }, away: { name: 'Spurs', score: 2 } }] };
    process.env.RELAY_SHARED_SECRET = SECRET;
    const exit = process.exitCode;
    const filler = await import(at('scripts/score-fill.mjs'));
    await filler.main({ dryRun: false });
    process.exitCode = exit;
    const sent = posted.filter((p) => p.url.endsWith('/archive/score-by-id'));
    expect('writes', sent.length, 1);
    const r = await worker.fetch(new Request(sent[0].url, sent[0].init), h.env, { waitUntil() {} });
    expect('status', r.status, 200);
    expect('score', scores(h), [3, 2]);
    ok('score-fill.yml passes RELAY_SHARED_SECRET', /\n\s+RELAY_SHARED_SECRET: \$\{\{ secrets\.RELAY_SHARED_SECRET \}\}\n\s+run: node scripts\/score-fill\.mjs/.test(readFileSync(join(ROOT, '.github/workflows/score-fill.yml'), 'utf8')));
  });
  await row('the provenance check\'s write is taken by the route', async () => {
    const h = scoreDb();
    const text = readFileSync(join(ROOT, 'scripts/d1-write-provenance-verify.mjs'), 'utf8');
    const fn = /async function post\(path, body, extraHeaders = \{\}\) \{[\s\S]*?\n\}/.exec(text);
    ok('the script\'s post() is there', !!fn);
    const post = new Function('RELAY', 'CONTROL_HEADERS', 'need', 'RELAY_GATE', `${fn[0]}; return post;`)('https://relay.test', { 'Content-Type': 'application/json' }, (v) => v, SECRET);
    await post('/archive/score-by-id', score);
    expect('writes', posted.length, 1);
    const r = await worker.fetch(new Request(posted[0].url, posted[0].init), h.env, { waitUntil() {} });
    expect('status', r.status, 200);
    ok('its workflow passes RELAY_SHARED_SECRET', readFileSync(join(ROOT, '.github/workflows/d1-write-provenance-verify.yml'), 'utf8').includes('RELAY_SHARED_SECRET: ${{ secrets.RELAY_SHARED_SECRET }}'));
  });

  // ── 2. the writers, and what counts as written ──────────────────────────────
  const APP = 'APPTEXT stands here as a line the app wrote.';
  const OWN = 'OWNTEXT stands here as a line the relay wrote.';
  await row('a recap prompt (game-complete): the pre-game line and the earlier-brief callback are the relay\'s rows, not the app\'s newer ones', async () => {
    const h = fresh();
    h.game({ id: 'NBA_now', sport: 'NBA', date: '2026-12-18', start_time: '2026-12-19T00:30:00Z', home: 'Knicks', away: 'Spurs', home_score: 93, away_score: 91, espn_event_id: '401000001', finalized_at: '2026-12-19 03:00:00' });
    h.game({ id: 'NBA_before', sport: 'NBA', date: '2026-12-01', home: 'Spurs', away: 'Knicks', home_score: 99, away_score: 101, espn_event_id: '401000000', finalized_at: '2026-12-02 03:00:00' });
    h.brief({ id: 'pre_game_NBA_now', brief_type: 'pre_game', game_id: 'NBA_now', brief_text: `PRE ${OWN}`, source: 'cron', created_at: '2026-12-18 10:00:00' });
    h.brief({ id: 'pre_game_app', brief_type: 'pre_game', game_id: 'NBA_now', brief_text: `PRE ${APP}`, source: 'client', created_at: '2026-12-18 12:00:00' });
    h.brief({ id: 'game_recap_nba_401000000', game_id: '401000000', date: '2026-12-01', brief_text: `CALLBACK ${OWN}`, source: 'completion-trigger', created_at: '2026-12-02 03:00:00' });
    h.brief({ id: 'night_owl_2026-12-02_401000000', brief_type: 'night_owl', game_id: '401000000', date: '2026-12-02', brief_text: `CALLBACK ${APP}`, source: 'client', created_at: '2026-12-02 09:00:00' });
    const queued = [];
    const env = { ...h.env, JOURNALISM_QUEUE: { send: async (m) => queued.push(m) }, FIELD_JOURNALISM: { get: async () => null, put: async () => {} } };
    // The archive id finds the row for the pre-game line; the ESPN id finds it for the editorial block.
    for (const gameId of ['NBA_now', '401000001']) await call(env, '/journalism/game-complete', { sport: 'nba', gameId, home: 'Knicks', away: 'Spurs', homeScore: 93, awayScore: 91 }, signedHeaders);
    expect('queued', queued.length, 2);
    const prompts = queued.map((m) => m.prompt).join('\n');
    ok('the relay\'s pre-game line is in', prompts.includes(`Pre-game: PRE ${OWN}`));
    ok('the relay\'s earlier brief is quoted', prompts.includes(`CALLBACK ${OWN}`));
    ok('no app text is in', !prompts.includes('APPTEXT'));
  });
  await row('the public editorial read is as it was: it still shows the newest brief, the app\'s included', async () => {
    const h = fresh();
    h.game({ id: 'NBA_now', sport: 'NBA', date: '2026-12-18', home: 'Knicks', away: 'Spurs', home_score: 93, away_score: 91, espn_event_id: '401000001', finalized_at: '2026-12-19 03:00:00' });
    h.game({ id: 'NBA_before', sport: 'NBA', date: '2026-12-01', home: 'Spurs', away: 'Knicks', home_score: 99, away_score: 101, espn_event_id: '401000000', finalized_at: '2026-12-02 03:00:00' });
    h.brief({ id: 'night_owl_2026-12-02_401000000', brief_type: 'night_owl', game_id: '401000000', date: '2026-12-02', brief_text: `CALLBACK ${APP}`, source: 'client', created_at: '2026-12-02 09:00:00' });
    const r = await call(h.env, '/v2/gio/journalism?sport=nba&date=2026-12-18&event=401000001', null, {}, 'GET');
    expect('status', r.status, 200);
    ok('the app\'s brief is shown', JSON.stringify(r.json).includes('APPTEXT'));
  });
  await row('the debrief row the relay writes embeds the relay\'s brief, not the app\'s newer one', async () => {
    const h = fresh();
    h.game({ id: 'NBA_now', sport: 'NBA', date: '2026-12-18', home: 'Knicks', away: 'Spurs', home_score: 93, away_score: 91 });
    h.brief({ id: 'game_recap_nba_NBA_now', game_id: 'NBA_now', brief_text: OWN, source: 'completion-trigger', created_at: '2026-12-19 03:00:00' });
    h.brief({ id: 'night_owl_2026-12-19_NBA_now', brief_type: 'night_owl', game_id: 'NBA_now', brief_text: APP, source: 'client', created_at: '2026-12-19 09:00:00' });
    const r = await call(h.env, '/archive/debrief-backfill?date=2026-12-18', null, {}, 'GET');
    expect('status', r.status, 200);
    const debrief = h.row('debrief_NBA_now');
    ok('the debrief row is written', !!debrief);
    expect('its brief', JSON.parse(debrief.brief_text).brief.brief_text, OWN);
    h.game({ id: 'NBA_app', sport: 'NBA', date: '2026-12-17', home: 'Celtics', away: 'Heat', home_score: 90, away_score: 80 });
    h.brief({ id: 'night_owl_2026-12-18_NBA_app', brief_type: 'night_owl', game_id: 'NBA_app', brief_text: APP, source: 'client' });
    const later = await call(h.env, '/archive/debrief-backfill?date=2026-12-17', null, {}, 'GET');
    expect('with an app row only: the brief held, and what the answer says', [JSON.parse(h.row('debrief_NBA_app').brief_text).brief, later.json.results[0].has_brief], [null, false]);
  });
  await row('the weekly composite and contradiction prompts carry no app row', async () => {
    const h = fresh();
    const SUNDAY = '2026-12-20';
    h.game({ id: 'A', sport: 'NBA', date: SUNDAY, home: 'Knicks', away: 'Spurs', home_score: 93, away_score: 91 });
    h.game({ id: 'B', sport: 'NBA', date: SUNDAY, home: 'Celtics', away: 'Heat', home_score: 90, away_score: 80 }, 'postseason_games');
    const add = (id, sport, gameId, date, text, q, source) => h.brief({ id, sport, game_id: gameId, date, brief_text: text, quality_score: q, source });
    add('r1', 'NBA', 'A', '2026-12-15', 'OWNTEXT The Knicks looked dominant.', 150, 'cron');
    add('r2', 'NBA', 'A', '2026-12-18', 'OWNTEXT The Knicks looked shaky.', 140, 'cron');
    add('r3', 'NHL', null, '2026-12-18', 'OWNTEXT A quiet night on the ice.', 130, 'cron');
    add('a1', 'NBA', 'A', '2026-12-19', 'APPTEXT The Knicks looked rolling.', 240, 'client');
    add('a2', 'NBA', 'A', '2026-12-20', 'APPTEXT The Knicks looked sloppy.', 240, 'client');
    add('a3', 'NBA', 'B', '2026-12-19', 'APPTEXT The Celtics looked commanding.', 230, 'client');
    add('a4', 'NBA', 'B', '2026-12-20', 'APPTEXT The Celtics looked flat.', 230, 'client');
    add('a5', 'MLS', null, '2026-12-19', 'APPTEXT A third league the relay did not write about.', 245, 'client');
    await analyticsEngine(h.env, { date: SUNDAY });
    const composite = asked.filter((p) => p.includes('BEST LINES:'));
    const contradiction = asked.filter((p) => p.startsWith('FIELD said "'));
    expect('prompts', [composite.length, contradiction.length], [1, 1]);
    ok('each is built from the relay\'s rows', composite[0].includes('OWNTEXT') && contradiction[0].includes('OWNTEXT'));
    ok('neither carries app text', !composite[0].includes('APPTEXT') && !contradiction[0].includes('APPTEXT'));
  });
  await row('stored recap: an app row is not put back as the relay\'s recap', async () => {
    const h = fresh();
    h.brief({ id: 'game_recap_nba_1', source: 'client', context_hash: 'h' });
    h.brief({ id: 'game_recap_nba_2', source: 'completion-trigger', context_hash: 'h' });
    const env = { ...h.env, FIELD_JOURNALISM: { put: async () => {} } };
    const ask = (briefId) => restoreStoredRecap(env, { briefId, kvKey: 'k', gameHash: 'h', sport: 'nba', home: 'Knicks', away: 'Spurs' });
    expect('restored', [await ask('game_recap_nba_1'), await ask('game_recap_nba_2')], [false, true]);
  });
  await row('recap catch-up, both readings: an app row does not count as a recap', async () => {
    const h = fresh();
    for (const [n, source] of [['1', 'client'], ['2', 'completion-trigger']]) {
      h.game({ id: `NBA_${n}`, sport: 'NBA', date: '2026-12-18', home: 'Knicks', away: 'Spurs', home_score: 93, away_score: 91, espn_event_id: n, finalized_at: '2026-12-19 03:00:00' });
      h.brief({ id: `game_recap_nba_${n}`, game_id: n, source });
    }
    const env = { ...h.env, FIELD_JOURNALISM: { get: async () => null, put: async () => {} } };
    const finals = ['1', '2'].map((eventId) => ({ league: 'NBA', home: 'Knicks', away: 'Spurs', homeScore: 93, awayScore: 91, eventId }));
    const got = await recaps.enqueueYesterdayRecaps(env, finals, { relayBase: 'https://relay.test', fetchFn: async () => ({ ok: true }) });
    expect('asked and held', [got.enqueued, got.haveRecap], [1, 1]);
    const due = await recaps.recapCandidatesFromArchive(env.ARCHIVE_DB, '2026-12-18', Date.parse('2026-12-20T00:00:00Z'));
    expect('due', due.map((g) => g.eventId), ['1']);
  });
  await row('series preview and World Cup recap: an app row does not count as written', async () => {
    const h = fresh();
    h.brief({ id: 'series_preview_2026-12-19_app', brief_type: 'series_preview', game_id: 'app_only', source: 'client' });
    h.brief({ id: 'series_preview_relay', brief_type: 'series_preview', game_id: 'relay_one', source: 'backfill' });
    const sql = /`(SELECT id FROM briefs WHERE game_id = \? AND brief_type = 'series_preview'[^`]*)`/.exec(raw);
    ok('the series preview lookup is there', !!sql);
    expect('held', [!!h.db.prepare(sql[1]).get('app_only'), !!h.db.prepare(sql[1]).get('relay_one')], [false, true]);
    h.brief({ id: 'w1', game_id: 'espn:1', source: 'client' });
    h.brief({ id: 'w2', game_id: 'espn:2', source: 'completion-trigger' });
    const fn = /async function pickWC26BriefGaps\(env, limit\) \{[\s\S]*?\n\}/.exec(raw);
    ok('pickWC26BriefGaps is there', !!fn);
    // The picker also asks for the row ids the writer keeps a recap under (2027-01-02), so it runs beside the source's own list,
    // and its statements may carry binds.
    const older = /const WC_RECAP_UNDER_OLDER_ID = new Map\(\[[\s\S]*?\n\]\);/.exec(raw);
    ok('the writer\'s older-id list is there', !!older);
    const pick = new Function(`${older[0]}\n${fn[0]}; return pickWC26BriefGaps;`)();
    const wc = { prepare: () => ({ all: async () => ({ results: [{ game_id: 'espn:1', match_date: '2026-06-12' }, { game_id: 'espn:2', match_date: '2026-06-13' }] }) }) };
    const all = { prepare: (q) => { let args = []; const st = { bind: (...a) => { args = a; return st; }, all: async () => ({ results: h.db.prepare(q).all(...args) }) }; return st; } };
    expect('gaps', (await pick({ WC2026_DB: wc, ARCHIVE_DB: all }, 5)).map((g) => g.game_id), ['espn:1']);
  });
  return results;
}

// ── Rule 90 ───────────────────────────────────────────────────────────────────
// [name, file, the text as it is, the broken text]. Every anchor occurs exactly once, or the break reports NOTHING MUTATED.
const I = 'src/index.js', A = 'src/app-brief.js';
const BREAKS = [
  ['the brief route treats every post as signed', I, "const signed = relaySecretMatches(request.headers.get('X-FIELD-Relay'), env);", 'const signed = true;'],
  ['any X-FIELD-Relay header counts as the secret', I, "const signed = relaySecretMatches(request.headers.get('X-FIELD-Relay'), env);", "const signed = request.headers.get('X-FIELD-Relay') !== null;"],
  ['the secret is never honoured on the brief route', I, "const signed = relaySecretMatches(request.headers.get('X-FIELD-Relay'), env);", 'const signed = false;'],
  ['the shape is not checked', I, 'const refusal = appPostRefusal(body);', 'const refusal = null;'],
  ['a held id is scored before it is answered', I, 'if (held) {\n                        return', 'if (false) {\n                        return'],
  ['a row landing late is overwritten', I, "                     ON CONFLICT(id) DO NOTHING`\n                ).bind(\n                    id, date, brief_type,", "                     ON CONFLICT(id) DO UPDATE SET brief_text = excluded.brief_text`\n                ).bind(\n                    id, date, brief_type,"],
  ['a post without the secret may replace', I, '.prepare(signed\n                    ? `INSERT INTO briefs', '.prepare(true\n                    ? `INSERT INTO briefs'],
  ['the caller names the source', I, '                    source = APP_SOURCE;\n', ''],
  ['the caller\'s score is taken', I, '                    quality_score = undefined;\n', ''],
  ['a kind only the relay writes joins the app\'s', A, "const DATED_KINDS = ['compound', ", "const DATED_KINDS = ['pre_game', 'compound', "],
  ['every kind has both forms', A, "if (DATED_KINDS.includes(kind) && id ===", 'if (id ==='],
  ['any id is taken', A, "return 'id is not in a form the app builds';", 'return null;'],
  ['a whole-day kind takes a game id', A, "if (gameId && WHOLE_DAY_KINDS.includes(kind)) return 'this brief_type takes no game_id';", ''],
  ['the stamped tail is not checked', A, " && /^\\d+$/.test(id.slice(head.length))", ''],
  ['a kind the app writes is dropped', A, "'epl_match', ", ''],
  ['the date is not checked', A, "if (typeof date !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return 'date is not YYYY-MM-DD';", ''],
  ['score-by-id takes anyone', I, "return new Response('unauthorized', { status: 401, headers: CORS }); // score-by-id", '; // score-by-id'],
  ['the bracket object drops the header', 'src/bracket-do.js', "'X-FIELD-Relay': this.env.RELAY_SHARED_SECRET", "'X-Other': this.env.RELAY_SHARED_SECRET"],
  ['the score filler drops the header', 'scripts/score-fill.mjs', "'X-FIELD-Relay': process.env.RELAY_SHARED_SECRET", "'X-Other': process.env.RELAY_SHARED_SECRET"],
  ['the score filler\'s workflow drops the secret', '.github/workflows/score-fill.yml', '          RELAY_SHARED_SECRET: ${{ secrets.RELAY_SHARED_SECRET }}\n', ''],
  ['the provenance check drops the header', 'scripts/d1-write-provenance-verify.mjs', "path === '/archive/game' || path === '/archive/score-by-id'", "path === '/archive/game'"],
  ['the pre-game line may be the app\'s', I, "AND COALESCE(source, '') <> 'client' AND brief_type = 'pre_game'", "AND brief_type = 'pre_game'"],
  ['the editorial block reads app rows', 'src/context-assembler.js', 'env, forWriter: true });', 'env });'],
  ['the writer\'s flag does nothing', 'src/gio-journalism.js', "${forWriter ? \"AND COALESCE(source, '') <> 'client'\" : ''}", ''],
  ['the public read is filtered too', 'src/gio-journalism.js', "corsHeaders = {}, forWriter = false }) {", "corsHeaders = {}, forWriter = true }) {"],
  ['the debrief embeds the newest row', I, "briefs?.gameBriefs?.find(b => b.source !== 'client') || null,", 'briefs?.gameBriefs?.[0] || null,'],
  ['the debrief answer says it has a brief when only the app wrote one', I, "!!briefs?.gameBriefs?.some(b => b.source !== 'client'),", '!!(briefs?.gameBriefs?.length),'],
  ['the composite reads app rows', 'src/analytics-engine.js', "          AND COALESCE(source, '') <> 'client'\n        ORDER BY quality_score DESC", '        ORDER BY quality_score DESC'],
  ['the contradiction reads app rows (regular)', 'src/analytics-engine.js', "FROM briefs b JOIN regular_season_games g ON b.game_id = g.id\n            WHERE b.date >= ? AND b.date <= ? AND b.brief_text IS NOT NULL\n              AND COALESCE(b.source, '') <> 'client'", 'FROM briefs b JOIN regular_season_games g ON b.game_id = g.id\n            WHERE b.date >= ? AND b.date <= ? AND b.brief_text IS NOT NULL'],
  ['the contradiction reads app rows (postseason)', 'src/analytics-engine.js', "FROM briefs b JOIN postseason_games g ON b.game_id = g.id\n            WHERE b.date >= ? AND b.date <= ? AND b.brief_text IS NOT NULL\n              AND COALESCE(b.source, '') <> 'client'", 'FROM briefs b JOIN postseason_games g ON b.game_id = g.id\n            WHERE b.date >= ? AND b.date <= ? AND b.brief_text IS NOT NULL'],
  ['an app row is restored as the recap', 'src/stored-recap.js', "WHERE id = ? AND brief_type = 'game_recap' AND COALESCE(source, '') <> 'client'", "WHERE id = ? AND brief_type = 'game_recap'"],
  ['the catch-up counts an app row', 'src/yesterday-recap.js', "WHERE id = ? AND COALESCE(source, '') <> 'client'", 'WHERE id = ?'],
  ['the dead-hours pass counts an app row', 'src/yesterday-recap.js', " AND COALESCE(b.source, '') <> 'client')", ')'],
  ['the series preview counts an app row', I, "brief_type = 'series_preview' AND COALESCE(source, '') <> 'client' LIMIT 1", "brief_type = 'series_preview' LIMIT 1"],
  ['the World Cup pass counts an app row', I, "brief_type = 'game_recap' AND COALESCE(source, '') <> 'client'`", "brief_type = 'game_recap'`"],
];

function copyOfRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'check-brief-write-gate-'));
  cpSync(join(REPO, 'src'), join(dir, 'src'), { recursive: true });
  mkdirSync(join(dir, 'scripts'));
  mkdirSync(join(dir, '.github/workflows'), { recursive: true });
  for (const f of ['scripts/score-fill.mjs', 'scripts/d1-write-provenance-verify.mjs', '.github/workflows/score-fill.yml', '.github/workflows/d1-write-provenance-verify.yml']) copyFileSync(join(REPO, f), join(dir, f));
  copyFileSync(join(REPO, 'package.json'), join(dir, 'package.json'));
  if (existsSync(join(REPO, 'node_modules'))) symlinkSync(join(REPO, 'node_modules'), join(dir, 'node_modules'));
  return dir;
}
const run = (root) => spawnSync(process.execPath, ['--no-warnings', fileURLToPath(import.meta.url)], { encoding: 'utf8', timeout: 180000, env: { ...process.env, CHECK_ROOT: root } });

if (process.argv.includes('--mutate')) {
  let caught = 0;
  const clean = copyOfRepo();
  const control = run(clean);
  rmSync(clean, { recursive: true, force: true });
  if (control.status !== 0) { console.log(`CONTROL: the unbroken copy fails, so no break below would mean anything\n${control.stdout}${control.stderr}`); process.exit(1); }
  for (const [name, file, from, to] of BREAKS) {
    const dir = copyOfRepo();
    const path = join(dir, file);
    const text = readFileSync(path, 'latin1');
    const n = text.split(from).length - 1;
    if (n !== 1) console.log(`  NOTHING MUTATED  ${name}: the anchor occurs ${n} times`);
    else {
      writeFileSync(path, text.replace(from, () => to), 'latin1');
      const r = run(dir);
      const red = r.status === 1 && /^ {2}FAIL /m.test(r.stdout);
      console.log(`  ${red ? 'CAUGHT    ' : 'NOT CAUGHT'}  ${name}`);
      if (red) caught++;
    }
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`check-brief-write-gate --mutate: ${caught} of ${BREAKS.length} breaks caught`);
  process.exit(caught === BREAKS.length ? 0 : 1);
}

const say = console.log.bind(console);
const results = await cases();
for (const [passed, name] of results) say(`  ${passed ? 'ok  ' : 'FAIL'} ${name}`);
const failed = results.filter(([passed]) => !passed).length;
say(`check-brief-write-gate ${failed ? 'FAIL' : 'PASS'}: ${results.length - failed} of ${results.length} cases. Run on node:sqlite with a stand-in model and no network; not run: D1, the deployed Worker, the app in a browser. Only the two routes named in the file header are covered.`);
process.exit(failed ? 1 : 0);
