#!/usr/bin/env node
// A finished game's recap is written once (docs/CC-CMD-2026-12-19-journalism-cost-levers.md task 4; owner 2026-12-27:
// "fix the excess recap writing").
//
// THE DEFECT. The card's copy of a game brief, KV `brief:game:<id>`, lives 3600 s, and the two writers that repeat (the
// cron's per-game loop and the NHL finals path of GET /v2/games) looked only there before asking for a brief. A finished
// game was written again from the same input about once an hour. Measured on field-archive, 2026-12-26 to 12-27: 430 recap
// writes for 64 cron-game briefs, 100 for 36 nhl-final briefs; the input hash matched the stored row on 100 of 100.
//
// WHAT THIS RUNS. The REAL worker (src/index.js): the cron's journalism cycle (POST /journalism/run), the real queue
// consumer, GET /v2/games?sport=nhl and GET /journalism/game/{id}, against a stubbed ESPN, NHL and writer proxy, an
// in-memory KV and node:sqlite behind a D1 shape. "The copy expired" is the test deleting the KV entry. Nothing here is read
// off the source text. The second half runs src/stored-recap.js alone against its refusal cases.
//
// Also the World Cup result path of GET /v2/games, added 2026-12-28: a request for a finished group-stage date asked for the
// recap again and the queue wrote the stored row over.
//
// And what that first World Cup change left open (2026-12-28): two finals of one group in one request, the nine matches whose
// recap is stored under an older row id, a card that cannot be written, and the KV to D1 sweep over a restored card.
// The standings tables there are wc2026's own (node:sqlite, a batch run as one transaction, as D1 does).
//
// NOT covered (Rule 91): the live deploy, real ESPN/NHL payloads, KV's own expiry clock, the golf-round and
// game-complete writers (no repeat was measured there), live briefs, which are rewritten as before, and games not yet
// started (scripts/check-pre-game-once.mjs).
//
// Flags (scripts/mutate-stored-recap.mjs runs this against broken copies): --src <dir>
import { register } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(flag('--src') || path.join(HERE, '..', 'src'));

let total = 0, failed = 0;
const out = process.stdout.write.bind(process.stdout);
const eq = (name, got, want) => {
  total++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; out(`FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}\n`); }
};

// ── stand-ins ───────────────────────────────────────────────────────────────
// The production tables, as sqlite_master holds them on field-archive (read 2026-12-27). Without them the consumer's
// briefs write fails on a column the running database got from an earlier migration.
const GAME_COLS = 'opening_odds TEXT, closing_odds TEXT, drama_peak REAL, drama_arc TEXT, espn_event_id TEXT, went_to_ot INTEGER DEFAULT NULL, finalized_at TEXT DEFAULT NULL, start_time TEXT, inplay_odds TEXT DEFAULT NULL, bsd_event_id TEXT DEFAULT NULL, home_team_id TEXT DEFAULT NULL, away_team_id TEXT DEFAULT NULL, phase TEXT DEFAULT NULL';
const SCHEMA = [
  `CREATE TABLE postseason_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, series_key TEXT NOT NULL, round TEXT, game_number INTEGER, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, venue TEXT, streams TEXT, note TEXT, series_record TEXT, series_margins TEXT, importance TEXT, league TEXT, crew TEXT, created_at TEXT DEFAULT (datetime('now')), ${GAME_COLS})`,
  `CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, league TEXT, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, venue TEXT, streams TEXT, note TEXT, tags TEXT, crew TEXT, local_note TEXT, created_at TEXT DEFAULT (datetime('now')), importance TEXT DEFAULT NULL, ${GAME_COLS})`,
  `CREATE TABLE briefs (id TEXT PRIMARY KEY, date TEXT NOT NULL, brief_type TEXT NOT NULL, sport TEXT, game_id TEXT, brief_text TEXT NOT NULL, model TEXT, quality_score REAL, context_hash TEXT, word_count INTEGER, created_at TEXT DEFAULT (datetime('now')), source TEXT DEFAULT 'live', scoring_version INTEGER DEFAULT NULL, updated_at TEXT DEFAULT NULL)`,
  `CREATE TRIGGER briefs_set_updated_at AFTER UPDATE ON briefs FOR EACH ROW WHEN NEW.brief_text IS NOT OLD.brief_text BEGIN UPDATE briefs SET updated_at = datetime('now') WHERE id = NEW.id; END`,
];
const WC_SCHEMA = [
  `CREATE TABLE wc_group (group_id TEXT NOT NULL, team TEXT NOT NULL, played INTEGER NOT NULL DEFAULT 0, won INTEGER NOT NULL DEFAULT 0, drawn INTEGER NOT NULL DEFAULT 0, lost INTEGER NOT NULL DEFAULT 0, gf INTEGER NOT NULL DEFAULT 0, ga INTEGER NOT NULL DEFAULT 0, gd INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (group_id, team))`,
  `CREATE TABLE wc_results (game_id TEXT NOT NULL PRIMARY KEY, group_id TEXT NOT NULL, home TEXT NOT NULL, away TEXT NOT NULL, home_score INTEGER NOT NULL, away_score INTEGER NOT NULL, phase TEXT NOT NULL DEFAULT 'group', match_date TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), bsd_event_id TEXT)`,
];
function d1(schema = SCHEMA) {
  const db = new DatabaseSync(':memory:');
  const val = v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
  const h = { db, broken: false };
  const stmt = (sql, args) => {
    const go = fn => { if (h.broken && /FROM briefs WHERE (?:id = \?|brief_type = 'game_recap' AND COALESCE)/.test(sql)) throw new Error('stub: D1 read failed'); return fn(db.prepare(sql)); };
    const runNow = () => go(s => { const r = s.run(...args); return { success: true, meta: { changes: Number(r.changes) } }; });
    return {
      bind: (...a) => stmt(sql, a.map(val)),
      runNow,
      run: async () => runNow(),
      all: async () => go(s => ({ results: s.all(...args).map(r => ({ ...r })) })),
      first: async () => go(s => { const r = s.get(...args); return r ? { ...r } : null; }),
    };
  };
  h.prepare = sql => stmt(sql, []);
  // One transaction, as D1 runs a batch: nothing else gets between the statements, and a failure undoes them all.
  h.batch = async stmts => { db.exec('BEGIN'); try { const res = stmts.map(s => s.runNow()); db.exec('COMMIT'); return res; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  h.exec = async sql => { db.exec(sql); };
  for (const sql of schema) db.exec(sql);
  return h;
}

function kvStore() {
  const m = new Map(), ttl = new Map(), meta = new Map();
  return {
    m, ttl, meta,
    get: async (k, type) => (m.has(k) ? (type === 'json' || type?.type === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null),
    getWithMetadata: async k => ({ value: m.has(k) ? m.get(k) : null, metadata: meta.get(k) ?? null }),
    put: async (k, v, o) => { m.set(k, v); ttl.set(k, o?.expirationTtl ?? null); meta.set(k, o?.metadata ?? null); },
    delete: async k => { m.delete(k); meta.delete(k); },
    list: async ({ prefix = '' } = {}) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name, ...(meta.get(name) ? { metadata: meta.get(name) } : {}) })), list_complete: true }),
  };
}

const RealDate = Date;
const RealFetch = globalThis.fetch;
const NOW = RealDate.parse('2026-11-07T20:00:00Z');   // 3pm Eastern, inside the cron's live hours
const DAY = '2026-11-07';

const espnEvent = (id, home, away, hs, as, state) => ({
  id, name: `${away} at ${home}`, date: `${DAY}T17:00Z`,
  competitions: [{ date: `${DAY}T17:00Z`,
    status: { type: state === 'post' ? { completed: true, state: 'post', name: 'STATUS_FULL_TIME', description: 'Full Time' }
      : { completed: false, state: 'in', name: 'STATUS_SECOND_HALF', description: 'Second Half' }, period: 2 },
    competitors: [
      { homeAway: 'home', score: String(hs), team: { id: `h${id}`, displayName: home, shortDisplayName: home } },
      { homeAway: 'away', score: String(as), team: { id: `a${id}`, displayName: away, shortDisplayName: away } },
    ] }],
});
const WRITER_TEXT = 'The home side took the points on Saturday, scoring twice and holding the visitors to a single goal across ninety minutes of play.';
const LANDING = { summary: { threeStars: [{ name: { default: 'A. Skater' }, teamAbbrev: 'BOS', goals: 2, assists: 1 }] } };
const board = { espn: [], nhl: [], landing: null, wc: [], espnNhl: [], score: null, scoreReads: 0, text: null, proxyCalls: 0, onProxy: null };
function stubFetch() {
  globalThis.fetch = async input => {
    const url = String(input?.url ?? input);
    if (url.includes('/sports/soccer/eng.1/scoreboard')) return Response.json({ events: board.espn });
    if (url.includes('/soccer/fifa.world/scoreboard?dates=')) return Response.json({ events: board.wc });
    if (url.includes('api-web.nhle.com/v1/scoreboard/now')) return Response.json({ gamesByDate: [{ date: DAY, games: board.nhl }] });
    if (url.includes('/sports/hockey/nhl/scoreboard')) return Response.json({ events: board.espnNhl });
    if (/api-web\.nhle\.com\/v1\/score\/\d{4}-\d{2}-\d{2}$/.test(url)) { board.scoreReads++; return board.score === 'down' ? new Response('', { status: 503 }) : Response.json(board.score ?? { games: [] }); }
    if (url.includes('api-web.nhle.com/v1/gamecenter/') && url.includes('/landing')) return board.landing === 'down' ? new Response('', { status: 503 }) : Response.json(board.landing ?? LANDING);
    if (url.includes('field-claude-proxy')) {
      board.proxyCalls++;
      if (board.onProxy) board.onProxy();
      return Response.json({ content: [{ type: 'text', text: board.text ?? WRITER_TEXT }] });
    }
    return new Response('{}', { status: 404 });
  };
}

/** Run `fn` with the clock pinned (at NOW unless `at` is given), the upstreams stubbed and the worker's own logging held back. */
async function inWorld(fn, at = NOW) {
  const log = console.log, err = console.error, warn = console.warn;
  try {
    globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } };
    stubFetch();
    console.log = console.error = console.warn = (...a) => { if (process.env.DEBUG_STUB) out('   | ' + a.join(' ').slice(0, 170) + '\n'); };
    return await fn();
  } finally { console.log = log; console.error = err; console.warn = warn; globalThis.Date = RealDate; globalThis.fetch = RealFetch; }
}

const worker = (await import(pathToFileURL(path.join(SRC, 'index.js')).href)).default;

function world() {
  const sent = [];
  const env = {
    FIELD_JOURNALISM: kvStore(), ARCHIVE_DB: d1(), RELAY_SHARED_SECRET: 'stub',
    JOURNALISM_QUEUE: { send: async b => { sent.push(JSON.parse(JSON.stringify(b))); }, sendBatch: async ms => { for (const m of ms) sent.push(m.body); } },
  };
  const waits = [];
  const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
  const settle = async () => { while (waits.length) await Promise.allSettled(waits.splice(0)); };
  const take = () => sent.splice(0).filter(j => j.type === 'game-brief');
  return {
    env, take,
    cycle: () => inWorld(async () => { await worker.fetch(new Request('https://relay.test/journalism/run?force=true', { method: 'POST' }), env, ctx); await settle(); return take(); }),
    nhlPull: () => inWorld(async () => { const r = await worker.fetch(new Request(`https://relay.test/v2/games?sport=nhl&date=${DAY}`), env, ctx); await r.text(); await settle(); return take(); }),
    consume: jobs => inWorld(async () => { for (const body of jobs) await worker.queue({ queue: 'journalism', messages: [{ body, ack() {}, retry() {} }] }, env, ctx); await settle(); }),
    read: id => inWorld(async () => { const r = await worker.fetch(new Request(`https://relay.test/journalism/game/${id}`), env, ctx); return { body: await r.json(), cache: r.headers.get('Cache-Control') }; }),
    expire: () => { for (const k of [...env.FIELD_JOURNALISM.m.keys()]) if (k.startsWith('brief:game:')) env.FIELD_JOURNALISM.m.delete(k); },
    copy: id => { const v = env.FIELD_JOURNALISM.m.get(`brief:game:${id}`); return v ? JSON.parse(v) : null; },
    row: id => { const r = env.ARCHIVE_DB.db.prepare('SELECT * FROM briefs WHERE id = ?').get(id); return r ? { ...r } : null; },
  };
}
const ids = jobs => jobs.map(j => String(j.eventId)).sort();

// ── 1. the cron's per-game loop, end to end ─────────────────────────────────
{
  const w = world();
  board.espn = [espnEvent('900001', 'Arsenal', 'Leeds', 2, 1, 'post'), espnEvent('900002', 'Fulham', 'Everton', 1, 0, 'in')];
  const first = await w.cycle();
  eq('cron, first pass: the finished and the live game are both asked for', ids(first), ['900001', '900002']);
  await w.consume(first.filter(j => j.eventId === '900001'));
  const stored = w.row('game_recap_epl_900001');
  eq('cron: the consumer stored the recap row under this id, with the job\'s hash', stored && stored.context_hash === first.find(j => j.eventId === '900001').gameHash, true);

  w.expire();
  const second = await w.cycle();
  eq('cron, copy expired, same input: the finished game is not asked for again (the live one still is)', ids(second), ['900002']);
  const back = w.copy('900001');
  eq('cron: the card copy is back with the stored text', back && back.brief, stored && stored.brief_text);
  eq('cron: the copy says finished, carries the same hash and lives an hour', back && [back.isFinal, back.contextHash, w.env.FIELD_JOURNALISM.ttl.get('brief:game:900001')], [true, stored?.context_hash, 3600]);
  eq('cron: the copy\'s time is when the text was written, not when it was copied', back && back.generatedAt, RealDate.parse(`${String(stored?.updated_at || stored?.created_at).replace(' ', 'T')}Z`));
  eq('cron: the stored row was not touched by the copy', w.row('game_recap_epl_900001'), stored);
  const served = await w.read('900001');
  eq('the card route serves it', served.body.brief, stored?.brief_text);
  eq('the card route lets a finished recap be cached an hour, however old the text is', served.cache, 'public,max-age=3600');

  w.expire();
  board.espn[0] = espnEvent('900001', 'Arsenal', 'Leeds', 3, 1, 'post');
  eq('cron: a corrected final score is a different input, so it is asked for again', ids(await w.cycle()), ['900001', '900002']);

  w.expire();
  board.espn[0] = espnEvent('900001', 'Arsenal', 'Leeds', 2, 1, 'post');
  w.env.ARCHIVE_DB.broken = true;
  eq('cron: when the stored row cannot be read, it is asked for as before', ids(await w.cycle()), ['900001', '900002']);
}

// ── 2. the NHL finals path, end to end ──────────────────────────────────────
{
  const w = world();
  board.espn = [];
  const side = (abbrev, name, score) => ({ abbrev, name: { default: name }, score });
  board.nhl = [{ id: 2026020999, gameState: 'FINAL', startTimeUTC: `${DAY}T17:00:00Z`, homeTeam: side('BOS', 'Boston Bruins', 4), awayTeam: side('NYR', 'New York Rangers', 2) }];
  const first = await w.nhlPull();
  eq('nhl, first pull: the final is asked for', ids(first), ['nhl:2026020999']);
  await w.consume(first);
  const stored = w.row('game_recap_nhl_nhl:2026020999');
  eq('nhl: the consumer stored the recap row under this id, with the job\'s hash', stored && stored.context_hash === first[0].gameHash, true);
  w.expire();
  eq('nhl, copy expired, same input: the final is not asked for again', ids(await w.nhlPull()), []);
  eq('nhl: the card copy is back with the stored text', w.copy('2026020999')?.brief, stored && stored.brief_text);
  w.expire();
  board.nhl[0].homeTeam.score = 5;
  eq('nhl: a corrected final score is asked for again', ids(await w.nhlPull()), ['nhl:2026020999']);
}

// ── 2b. the NHL hash is of the game's facts, not of the writer's instructions (owner, 2026-12-28: "push without rewriting") ──
{
  const side = (abbrev, name, score) => ({ abbrev, name: { default: name }, score });
  const final = () => [{ id: 2026020999, gameState: 'FINAL', startTimeUTC: `${DAY}T17:00:00Z`, homeTeam: side('BOS', 'Boston Bruins', 4), awayTeam: side('NYR', 'New York Rangers', 2) }];
  const ROW = 'game_recap_nhl_nhl:2026020999';
  const pullOnce = async landing => { const w = world(); board.espn = []; board.nhl = final(); board.landing = landing; const jobs = await w.nhlPull(); return { w, jobs }; };

  const plain = await pullOnce(null);
  const counted = await pullOnce({ ...LANDING, homeTeam: { sog: 12 }, awayTeam: { sog: 40 } });
  eq('nhl facts: the hash is marked as one of the facts', /^f1:/.test(plain.jobs[0].gameHash), true);
  eq('nhl facts: shot totals that add a count line change the writer\'s prompt', counted.jobs[0].prompt !== plain.jobs[0].prompt, true);
  eq('nhl facts: and leave the hash alone', counted.jobs[0].gameHash, plain.jobs[0].gameHash);

  // A row written before this change holds a hash of the whole prompt.
  const w = plain.w; board.landing = null; board.nhl = final();
  await w.consume(plain.jobs);
  w.env.ARCHIVE_DB.db.prepare("UPDATE briefs SET context_hash = '1a2b3c' WHERE id = ?").run(ROW);
  const old = w.row(ROW);
  w.expire();
  eq('nhl old row: a recap stored before facts hashes is not written again', ids(await w.nhlPull()), []);
  eq('nhl old row: its text is back on the card', w.copy('2026020999')?.brief, old?.brief_text);
  eq('nhl old row: the copy carries the row\'s own hash', w.copy('2026020999')?.contextHash, '1a2b3c');
  eq('nhl old row: the row is untouched', w.row(ROW), old);

  const early = await pullOnce({ summary: { threeStars: [] } });
  await early.w.consume(early.jobs); early.w.expire();
  eq('nhl stars: with none posted yet, a second pull does not ask again', ids(await early.w.nhlPull()), []);
  early.w.expire(); board.landing = null;
  eq('nhl stars: three stars posted later are a new fact, so it is asked for again', ids(await early.w.nhlPull()), ['nhl:2026020999']);

  const full = await pullOnce(null);
  await full.w.consume(full.jobs); full.w.expire(); board.landing = 'down';
  eq('nhl stars: a pull that cannot read them keeps the stored recap', ids(await full.w.nhlPull()), []);
  board.landing = null;
}

// ── 2c. the World Cup result path (owner, 2026-12-28: "Yes to both") ─────────
// Every request for a finished group-stage date asked for the recap again, months after the match, and the queue wrote the
// stored row over. The WC tables are a stub that answers nothing: the recap path is what is under test here.
{
  const wcDb = () => { const s = { bind: () => s, run: async () => ({ success: true, meta: { changes: 1 } }), all: async () => ({ results: [] }), first: async () => null }; return { prepare: () => s, batch: async () => [] }; };
  const match = (hs, as, state = 'post') => {
    const e = espnEvent('760999', 'Japan', 'Sweden', hs, as, state);
    e.competitions[0].altGameNote = 'FIFA World Cup, Group F';
    return e;
  };
  const ROW = 'game_recap_wc26_espn:760999';
  const make = () => {
    const w = world(); w.env.WC2026_DB = wcDb(); board.espn = []; board.nhl = [];
    w.pull = () => inWorld(async () => {
      const waits = []; const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
      const sent = []; const q = w.env.JOURNALISM_QUEUE; w.env.JOURNALISM_QUEUE = { send: async b => { sent.push(JSON.parse(JSON.stringify(b))); } };
      const r = await worker.fetch(new Request(`https://relay.test/v2/games?sport=wc26&date=${DAY}`), w.env, ctx); await r.text();
      while (waits.length) await Promise.allSettled(waits.splice(0));
      w.env.JOURNALISM_QUEUE = q;
      return sent.filter(j => j.type === 'game-brief');
    });
    return w;
  };

  const w = make(); board.wc = [match(2, 1)];
  const first = await w.pull();
  eq('wc, no stored recap: the finished match is asked for', ids(first), ['espn:760999']);
  eq('wc: the hash is marked as one of the facts', /^f1:/.test(first[0]?.gameHash), true);
  await w.consume(first);
  const stored = w.row(ROW);
  eq('wc: the consumer stored the recap row under this id, with the job\'s hash', stored && stored.context_hash === first[0]?.gameHash, true);

  w.expire();
  eq('wc, copy expired, same facts: the match is not asked for again', ids(await w.pull()), []);
  eq('wc: the card copy is back with the stored text', w.copy('760999')?.brief, stored && stored.brief_text);
  eq('wc: the stored row was not touched', w.row(ROW), stored);

  // Every row written before this change holds a hash of a whole prompt, or none.
  w.env.ARCHIVE_DB.db.prepare("UPDATE briefs SET context_hash = '1a2b3c' WHERE id = ?").run(ROW);
  w.expire();
  eq('wc old row: a recap stored before facts hashes is not written again', ids(await w.pull()), []);
  w.env.ARCHIVE_DB.db.prepare('UPDATE briefs SET context_hash = NULL WHERE id = ?').run(ROW);
  w.expire();
  eq('wc old row: nor is one stored with no hash', ids(await w.pull()), []);
  eq('wc old row: its text is on the card', w.copy('760999')?.brief, stored && stored.brief_text);

  // A live write-up still on the card must not stand in for the recap once the match is over.
  w.env.FIELD_JOURNALISM.m.set('brief:game:760999', JSON.stringify({ brief: 'In play.', isFinal: false, contextHash: 'zz' }));
  eq('wc: with a live write-up on the card, the stored recap is not asked for', ids(await w.pull()), []);
  eq('wc: and replaces it on the card', w.copy('760999')?.brief, stored && stored.brief_text);

  w.env.ARCHIVE_DB.db.prepare('UPDATE briefs SET context_hash = ? WHERE id = ?').run(first[0]?.gameHash, ROW);
  w.expire(); board.wc = [match(3, 1)];
  eq('wc: a corrected final score is asked for again', ids(await w.pull()), ['espn:760999']);

  w.expire(); board.wc = [match(2, 1)];
  w.env.ARCHIVE_DB.broken = true;
  eq('wc: when the stored row cannot be read, it is asked for as before', ids(await w.pull()), ['espn:760999']);
  w.env.ARCHIVE_DB.broken = false;
  board.wc = [];
}

// ── 2d. what the first World Cup change left open (owner, 2026-12-28: "Yes to both") ──
{
  const event = (id, home, away, hs, as, group) => {
    const e = espnEvent(id, home, away, hs, as, 'post');
    e.competitions[0].altGameNote = `FIFA World Cup, Group ${group}`;
    return e;
  };
  const make = () => {
    const w = world(); w.env.WC2026_DB = d1(WC_SCHEMA); board.espn = []; board.nhl = [];
    w.sent = [];
    w.env.JOURNALISM_QUEUE = { send: async b => { w.sent.push(JSON.parse(JSON.stringify(b))); }, sendBatch: async () => {} };
    const call = fn => inWorld(async () => {
      const waits = []; const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
      await fn(ctx);
      while (waits.length) await Promise.allSettled(waits.splice(0));
    });
    w.pull = async () => {
      w.sent.length = 0;
      await call(async ctx => { const r = await worker.fetch(new Request(`https://relay.test/v2/games?sport=wc26&date=${DAY}`), w.env, ctx); await r.text(); });
      return w.sent.filter(j => j.type === 'game-brief').map(j => String(j.eventId)).sort();
    };
    w.sweep = () => call(async ctx => { await worker.scheduled({ cron: '*/5 * * * *', scheduledTime: NOW }, w.env, ctx); });
    w.put = (id, gameId, text, type = 'game_recap', created = '2026-11-07 19:00:00', sport = 'FIFA World Cup', hash = null) =>
      w.env.ARCHIVE_DB.db.prepare('INSERT INTO briefs (id, date, brief_type, sport, game_id, brief_text, context_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, DAY, type, sport, gameId, text, hash, created);
    return w;
  };
  const text = n => `The stored recap of match ${n}: the home side scored twice and held the visitors to one goal across the ninety minutes.`;
  const table = w => w.env.WC2026_DB.db.prepare('SELECT team, played, points FROM wc_group ORDER BY team').all().map(r => ({ ...r }));

  // Two finished matches of one group, in one request. As two statements the standings step collided and the second
  // match stopped there: no card, no recap request.
  {
    const w = make(); board.wc = [event('760901', 'Japan', 'Sweden', 2, 1, 'F'), event('760902', 'Ghana', 'Panama', 0, 0, 'F')];
    eq('wc pair, nothing stored: both matches of the group are asked for', await w.pull(), ['espn:760901', 'espn:760902']);
    eq('wc pair: the group table holds all four teams once', table(w), [{ team: 'Ghana', played: 1, points: 1 }, { team: 'Japan', played: 1, points: 3 }, { team: 'Panama', played: 1, points: 1 }, { team: 'Sweden', played: 1, points: 0 }]);
  }
  {
    const w = make(); board.wc = [event('760901', 'Japan', 'Sweden', 2, 1, 'F'), event('760902', 'Ghana', 'Panama', 0, 0, 'F')];
    w.put('game_recap_wc26_espn:760901', 'espn:760901', text(1)); w.put('game_recap_wc26_espn:760902', 'espn:760902', text(2));
    eq('wc pair, both stored: neither is asked for', await w.pull(), []);
    eq('wc pair: both cards hold the stored text', [w.copy('760901')?.brief, w.copy('760902')?.brief], [text(1), text(2)]);
  }

  // Nine matches have their finished recap under an older row id only: the cron's, or the api-sports id the card carried
  // on 06-24 and 06-25. It is kept like any other. The ids below are the ones field-archive holds.
  for (const [n, rowId, gameId] of [
    ['760439', 'game_recap_FIFA World Cup_760439', '760439'],
    ['760448', 'game_recap_FIFA World Cup_760448', '760448'],
    ['760453', 'game_recap_FIFA World Cup_760453', '760453'],
    ['760463', 'game_recap_FIFA World Cup_760463', '760463'],
    ['760454', 'game_recap_wc26_football:1489401', 'football:1489401'],
    ['760455', 'game_recap_wc26_football:1489400', 'football:1489400'],
    ['760459', 'game_recap_wc26_football:1539008', 'football:1539008'],
    ['760465', 'game_recap_wc26_football:1489406', 'football:1489406'],
    ['760466', 'game_recap_wc26_football:1489407', 'football:1489407'],
  ]) {
    const w = make(); board.wc = [event(n, 'Switzerland', 'Canada', 2, 1, 'B')];
    w.put(rowId, gameId, text(n));
    eq(`wc older id ${n}: the match is not asked for`, await w.pull(), []);
    eq(`wc older id ${n}: its recap is on the card`, w.copy(n)?.brief, text(n));
  }
  {
    // Any other match with only such a row: what the cron stored there was written before or during play.
    const w = make(); board.wc = [event('760443', 'Turkey', 'Paraguay', 0, 1, 'D')];
    w.put('game_recap_FIFA World Cup_760443', '760443', 'Paraguay and Turkey enter this match seeking their first points of the tournament.');
    eq('wc older id, not a recap: the match is asked for', await w.pull(), ['espn:760443']);
    eq('wc older id, not a recap: it is not put on the card', w.copy('760443'), null);
  }

  // A card that cannot be written is no reason to write the recap again.
  {
    const w = make(); board.wc = [event('760901', 'Japan', 'Sweden', 2, 1, 'F')];
    w.put('game_recap_wc26_espn:760901', 'espn:760901', text(1));
    const real = w.env.FIELD_JOURNALISM.put;
    w.env.FIELD_JOURNALISM.put = async (k, v, o) => { if (k.startsWith('brief:game:')) throw new Error('KV PUT failed: 429 Too Many Requests'); return real(k, v, o); };
    eq('wc card refused: the stored match is not asked for', await w.pull(), []);
    eq('wc card refused: no card', w.copy('760901'), null);
  }

  // The sweep copies a card into another row of the same match. A restored card is already in the store.
  {
    const w = make(); board.wc = [event('760901', 'Japan', 'Sweden', 2, 1, 'F')];
    w.put('game_recap_wc26_espn:760901', 'espn:760901', text(1));
    w.put('game_recap_760901_2026-11-08', '760901', 'A different corrected write-up of the same match, kept beside the recap in the store.', 'game_recap', '2026-11-08 19:00:00');
    const before = w.env.ARCHIVE_DB.db.prepare('SELECT id, brief_text FROM briefs ORDER BY id').all().map(r => ({ ...r }));
    await w.pull(); await w.sweep();
    eq('wc sweep: after a restore, no stored row changes and none is added', w.env.ARCHIVE_DB.db.prepare('SELECT id, brief_text FROM briefs ORDER BY id').all().map(r => ({ ...r })), before);

    // The sweep still repairs: a card the writer put there, whose text the store does not have, reaches the row.
    await w.env.FIELD_JOURNALISM.put('brief:game:760901', JSON.stringify({ brief: 'A newly written recap of the match, long enough for the sweep to take it.', sport: 'wc26', isFinal: true }), { expirationTtl: 3600 });
    await w.sweep();
    eq('wc sweep: a card that was not restored is still copied into the store', w.env.ARCHIVE_DB.db.prepare("SELECT brief_text FROM briefs WHERE id = 'game_recap_760901_2026-11-08'").get()?.brief_text, 'A newly written recap of the match, long enough for the sweep to take it.');
  }
  board.wc = [];
}

// ── 2e. the dead-hours World Cup pass lists what the writer would write (2027-01-02) ──
// The pass asked only "does a recap row carry this match's ESPN id". Five matches have their recap under the api-sports id the
// card carried in June, so it listed them as unwritten on every tick; the writer knows those rows and returned without writing.
// Three of them took the three places of every tick, and two matches with no recap under any id (760469, 760477) were never
// reached. OPEN is wc2026's own seven rows for those matches, read 2027-01-02. A match already tried is passed over before the
// three places are counted, as the date backfill beside it has always done.
{
  const DEAD = RealDate.parse('2027-01-02T05:00:00Z');   // 05:00 UTC, inside the cron's dead hours
  const OPEN = [
    ['760454', 'I', 'Norway', 'Senegal', 3, 2, '2026-06-23'],
    ['760455', 'J', 'Jordan', 'Algeria', 1, 2, '2026-06-23'],
    ['760459', 'K', 'Colombia', 'Congo DR', 1, 0, '2026-06-24'],
    ['760465', 'C', 'Scotland', 'Brazil', 0, 3, '2026-06-24'],
    ['760466', 'A', 'South Africa', 'South Korea', 1, 0, '2026-06-25'],
    ['760469', 'D', 'Paraguay', 'Australia', 0, 0, '2026-06-26'],
    ['760477', 'G', 'New Zealand', 'Belgium', 1, 5, '2026-06-27'],
  ];
  // [ESPN id, the older row's id, that row's game_id]: the nine the writer keeps (section 2d reads the same nine through a request).
  const OLDER = [
    ['760439', 'game_recap_FIFA World Cup_760439', '760439'],
    ['760448', 'game_recap_FIFA World Cup_760448', '760448'],
    ['760453', 'game_recap_FIFA World Cup_760453', '760453'],
    ['760463', 'game_recap_FIFA World Cup_760463', '760463'],
    ['760454', 'game_recap_wc26_football:1489401', 'football:1489401'],
    ['760455', 'game_recap_wc26_football:1489400', 'football:1489400'],
    ['760459', 'game_recap_wc26_football:1539008', 'football:1539008'],
    ['760465', 'game_recap_wc26_football:1489406', 'football:1489406'],
    ['760466', 'game_recap_wc26_football:1489407', 'football:1489407'],
  ];
  const make = () => {
    const w = world(); w.env.WC2026_DB = d1(WC_SCHEMA); board.espn = []; board.nhl = []; board.wc = [];
    w.sent = [];
    w.env.JOURNALISM_QUEUE = { send: async b => { w.sent.push(JSON.parse(JSON.stringify(b))); }, sendBatch: async () => {} };
    w.result = ([id, group, home, away, hs, as, day]) =>
      w.env.WC2026_DB.db.prepare("INSERT INTO wc_results (game_id, group_id, home, away, home_score, away_score, phase, match_date) VALUES (?, ?, ?, ?, ?, ?, 'group', ?)").run(`espn:${id}`, group, home, away, hs, as, day);
    w.put = (id, gameId, type = 'game_recap', source = 'cron') =>
      w.env.ARCHIVE_DB.db.prepare("INSERT INTO briefs (id, date, brief_type, sport, game_id, brief_text, source, created_at) VALUES (?, '2026-06-24', ?, 'FIFA World Cup', ?, ?, ?, '2026-06-24 23:00:00')")
        .run(id, type, gameId, `The recap stored under ${id}: the winners scored and held on across the ninety minutes.`, source);
    w.mark = id => { w.env.FIELD_JOURNALISM.m.set(`wc26_sweep:tried:espn:${id}`, '1'); };
    w.marks = () => [...w.env.FIELD_JOURNALISM.m.keys()].filter(k => k.startsWith('wc26_sweep:tried:espn:')).map(k => k.slice('wc26_sweep:tried:espn:'.length)).sort();
    // One dead-hours tick of the real cron. What it asks the writer for is what reaches the queue from the World Cup writer.
    w.tick = async () => {
      w.sent.length = 0;
      await inWorld(async () => {
        const waits = []; const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
        await worker.scheduled({ cron: '*/15 * * * *', scheduledTime: DEAD }, w.env, ctx);
        while (waits.length) await Promise.allSettled(waits.splice(0));
      }, DEAD);
      return w.sent.filter(j => j.type === 'game-brief' && j.promptSite === 'wc-result');
    };
    return w;
  };
  const asked = jobs => jobs.map(j => String(j.eventId)).sort();
  const FIVE = [['760901', '2026-06-12', 'Japan', 'Sweden'], ['760902', '2026-06-13', 'Ghana', 'Panama'], ['760903', '2026-06-14', 'Japan', 'Ghana'], ['760904', '2026-06-15', 'Sweden', 'Panama'], ['760905', '2026-06-16', 'Japan', 'Panama']]
    .map(([id, day, home, away]) => [id, 'F', home, away, 1, 0, day]);

  // The store as it stood on 2027-01-02: seven matches listed, five of them written under the older id, three already tried.
  {
    const w = make(); OPEN.forEach(w.result);
    for (const [, rowId, gameId] of OLDER.slice(4)) w.put(rowId, gameId);
    ['760454', '760455', '760459'].forEach(w.mark);
    const jobs = await w.tick();
    eq('wc pass, the store of 2027-01-02: the two matches with no recap under any id are asked for', asked(jobs), ['espn:760469', 'espn:760477']);
    eq('wc pass: those two are now marked as tried, beside the three that were', w.marks(), ['760454', '760455', '760459', '760469', '760477']);
    // The writer's own instruction. "2-3 sentence" was the only 2-3 in the prompt, and three of the four recaps this pass wrote
    // on 2027-01-01 carry a 2-3 record, scoreline or goal difference that no match data holds.
    const lines = String(jobs[0]?.prompt || '').split('\n');
    const from = lines.findIndex(l => l.includes('post-match brief')), to = lines.findIndex(l => l.startsWith('RESULT:'));
    const own = from >= 0 && to > from ? lines.slice(from, to).join('\n') : null;
    eq('wc writer: its instruction lines are found in the job (from the brief line to RESULT)', own !== null, true);
    eq('wc writer: they hold no figure of the form N-N', /\d\s*[-\u2013]\s*\d/.test(own ?? '2-3'), false);
    eq('wc writer: and still say how long the brief is', /two or three sentences/.test(own ?? ''), true);
  }
  // Each of the nine alone: it is not listed, so it is neither asked for nor marked.
  for (const [n, rowId, gameId] of OLDER) {
    const w = make(); w.result([n, 'B', 'Switzerland', 'Canada', 2, 1, '2026-06-24']);
    w.put(rowId, gameId);
    eq(`wc pass, older id ${n}: the match is not asked for`, asked(await w.tick()), []);
    eq(`wc pass, older id ${n}: nor marked as tried, because it was never unwritten`, w.marks(), []);
  }
  // The older row counts only where the writer would keep it: a finished recap that is not the app's.
  {
    const w = make(); w.result(OPEN[0]); w.result(OPEN[1]);
    w.put('game_recap_wc26_football:1489401', 'football:1489401', 'game_live');
    w.put('game_recap_wc26_football:1489400', 'football:1489400', 'game_recap', 'client');
    eq('wc pass: an older row written during play, or by the app, does not count as the recap', asked(await w.tick()), ['espn:760454', 'espn:760455']);
  }
  // A match that was tried and still has no recap does not take one of the three places.
  {
    const w = make(); FIVE.forEach(w.result);
    ['760901', '760902', '760903'].forEach(w.mark);
    eq('wc pass: three matches already tried do not take the three places', asked(await w.tick()), ['espn:760904', 'espn:760905']);
  }
  // Still three at a tick, oldest first.
  {
    const w = make(); FIVE.forEach(w.result);
    eq('wc pass: three at a tick, the three oldest', asked(await w.tick()), ['espn:760901', 'espn:760902', 'espn:760903']);
    eq('wc pass: the next tick takes the two left', asked(await w.tick()), ['espn:760904', 'espn:760905']);
    eq('wc pass: a third tick has nothing to ask for', asked(await w.tick()), []);
  }
  // A marker that cannot be read is not a reason to stop: the match is asked for (the writer keeps a stored recap anyway).
  {
    const w = make(); w.result(FIVE[0]);
    // The worker reads KV through src/kv-provenance.js, which serves .get() with getWithMetadata() and, when that throws, with
    // the plain .get(). Both must fail for the pass to see a failed read. Written first against one of them only, this row passed
    // with the answer to a failed read turned round: the other read answered and nothing reached the pass.
    const down = (real) => async (k, t) => { if (String(k).startsWith('wc26_sweep:tried:')) throw new Error('KV GET failed: 500'); return real(k, t); };
    w.env.FIELD_JOURNALISM.getWithMetadata = down(w.env.FIELD_JOURNALISM.getWithMetadata);
    w.env.FIELD_JOURNALISM.get = down(w.env.FIELD_JOURNALISM.get);
    eq('wc pass: when the tried mark cannot be read, the match is asked for', asked(await w.tick()), ['espn:760901']);
  }
}

// ── 2f. one hockey game, one recap ──────────────────────────────────────────
// An NHL game's final recap is filed under one of three row ids: `nhl:<NHL number>` by the slate's writer (GET /v2/games), the
// bare NHL number by GameDO's completion write (POST /journalism/game-complete) and ESPN's event id by the cron's per-game loop.
// Measured 2027-01-02 on the 96 games of 13 days: 50 had two or three recaps. The rule (open decision B5; owner, 2027-01-01:
// "B1-B5, picks approved"): the writer that comes second does not write, the stored recap goes on its card, and no row is deleted.
{
  const N = '2026020999', E = '401999001';
  const A = `game_recap_nhl_nhl:${N}`, B = `game_recap_nhl_${N}`, C = `game_recap_nhl_${E}`;
  const T_A = WRITER_TEXT, T_B = WRITER_TEXT.replace('Saturday', 'Saturday night'), T_C = WRITER_TEXT.replace('holding', 'keeping');
  const side = (abbrev, name, score) => ({ abbrev, name: { default: name }, score });
  const slate = (hs = 4, as = 2) => [{ id: Number(N), gameState: 'FINAL', startTimeUTC: `${DAY}T17:00:00Z`, homeTeam: side('BOS', 'Boston Bruins', hs), awayTeam: side('NYR', 'New York Rangers', as) }];
  // The NHL's score board of a date, as api-web serves it (read 2027-01-02): the club's short name, the state and the score.
  const scoreBoard = (hs = 4, as = 2, state = 'OFF') => ({ games: [{ id: Number(N), gameDate: DAY, gameState: state,
    homeTeam: { id: 6, name: { default: 'Bruins' }, abbrev: 'BOS', score: hs }, awayTeam: { id: 3, name: { default: 'Rangers' }, abbrev: 'NYR', score: as } }] });
  const espnFinal = (hs = 4, as = 2) => [espnEvent(E, 'Bruins', 'Rangers', hs, as, 'post')];
  const kvMeta = (w, id) => w.env.FIELD_JOURNALISM.meta.get(`brief:game:${id}`)?.restored ?? null;
  const make = () => {
    const w = world();
    Object.assign(board, { espn: [], nhl: slate(), espnNhl: espnFinal(), score: scoreBoard(), landing: null, scoreReads: 0, text: null, proxyCalls: 0, onProxy: null });
    // The archive's row for ESPN's event (the 10:00 cron writes it): the slate reads ESPN's id for its game from it.
    w.env.ARCHIVE_DB.db.prepare("INSERT INTO regular_season_games (id, sport, date, home, away, espn_event_id, start_time) VALUES (?, 'NHL', ?, 'Bruins', 'Rangers', ?, ?)").run(`NHL_${DAY}_e${E}`, DAY, E, `${DAY}T17:00Z`);
    return w;
  };
  const call = (w, method, pathAndQuery, body) => inWorld(async () => {
    const waits = [];
    const r = await worker.fetch(new Request(`https://relay.test${pathAndQuery}`, { method, headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': 'stub' }, ...(body ? { body: JSON.stringify(body) } : {}) }),
      w.env, { waitUntil: p => waits.push(p), passThroughOnException() {} });
    const text = await r.text();
    while (waits.length) await Promise.allSettled(waits.splice(0));
    let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, json, jobs: w.take() };
  });
  const complete = w => call(w, 'POST', '/journalism/game-complete', { sport: 'nhl', gameId: N, home: 'Boston Bruins', away: 'New York Rangers', homeScore: 4, awayScore: 2, date: DAY });
  const forLoop = jobs => jobs.filter(j => String(j.eventId) === E);
  const store = (w, id, gameId, text, hash = 'h-old') => w.env.ARCHIVE_DB.db.prepare(
    "INSERT INTO briefs (id, date, brief_type, sport, game_id, brief_text, context_hash, source) VALUES (?, ?, 'game_recap', 'NHL', ?, ?, ?, 'cron')").run(id, DAY, gameId, text, hash);

  // The slate's writer is first. The cron's loop, GameDO's completion write, the repair route and an archive write come after it.
  {
    const w = make();
    board.text = T_A; await w.consume(await w.nhlPull());
    const a = w.row(A);
    eq('hockey, slate first: its recap is stored under the slate\'s id', a?.brief_text, T_A);
    board.text = T_C; board.proxyCalls = 0;
    eq('hockey, slate first: the cron loop does not ask for the same game', forLoop(await w.cycle()).length, 0);
    eq('hockey, slate first: no row is written under ESPN\'s id', w.row(C), null);
    eq('hockey, slate first: the loop\'s card carries the stored recap as a finished copy that lives an hour', [w.copy(E)?.brief, w.copy(E)?.isFinal, kvMeta(w, E), w.env.FIELD_JOURNALISM.ttl.get(`brief:game:${E}`)], [T_A, true, true, 3600]);
    eq('hockey, slate first: the copy\'s time is when the text was written', w.copy(E)?.generatedAt, RealDate.parse(`${String(a?.updated_at || a?.created_at).replace(' ', 'T')}Z`));
    eq('hockey, slate first: the NHL\'s score board was read once', board.scoreReads, 1);
    eq('hockey, slate first: while the copy is on the card the next tick asks for nothing and reads nothing more', [forLoop(await w.cycle()).length, board.scoreReads], [0, 1]);
    const served = await w.read(E);
    eq('hockey, slate first: the card route serves the stored recap under ESPN\'s id', served.body.brief, T_A);

    const repair = await call(w, 'GET', `/integrity/game-briefs?date=${DAY}&repair=true`);
    eq('hockey, slate first: the repair route makes no row from the copy', [repair.status, repair.json?.repairedCount, w.row(C)], [200, 0, null]);
    const espnWrite = await call(w, 'POST', '/archive/game', { sport: 'NHL', league: 'NHL', date: DAY, home: 'Bruins', away: 'Rangers', home_score: 4, away_score: 2, source_id: E });
    eq('hockey, slate first: an archive write under ESPN\'s id files no copy of the card', [espnWrite.status, w.row(C)], [200, null]);
    const doWrite = await call(w, 'POST', '/archive/game', { sport: 'nhl', league: 'NHL', date: DAY, home: 'Boston Bruins', away: 'New York Rangers', home_score: 4, away_score: 2, source_id: N });
    eq('hockey, slate first: GameDO\'s archive write files no second recap under the bare number', [doWrite.status, w.row(B)], [200, null]);

    board.text = T_B; board.proxyCalls = 0;
    const done = await complete(w);
    eq('hockey, slate first: the completion trigger queues its job, naming the slate\'s row', [done.status, done.jobs.map(j => j.twinRecapIds)], [202, [[A]]]);
    await w.consume(done.jobs);
    eq('hockey, slate first: that job calls no writer, stores no row and leaves the stored recap on the card', [board.proxyCalls, w.row(B), w.copy(N)?.brief], [0, null, T_A]);
    eq('hockey, slate first: the stored row was not touched by any of it', w.row(A), a);
    eq('hockey, slate first: one recap row for the game', w.env.ARCHIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM briefs WHERE brief_type = 'game_recap'").get().n, 1);
  }

  // The cron's loop is first.
  {
    const w = make();
    board.text = T_C;
    const first = forLoop(await w.cycle());
    eq('hockey, cron loop first: it asks, and its job names the game\'s two other row ids', first.map(j => j.twinRecapIds), [[A, B]]);
    await w.consume(first);
    const c = w.row(C);
    eq('hockey, cron loop first: its recap is stored under ESPN\'s id', c?.brief_text, T_C);
    board.text = T_A; board.proxyCalls = 0;
    eq('hockey, cron loop first: the slate does not ask for the same game', ids(await w.nhlPull()), []);
    eq('hockey, cron loop first: no row under the slate\'s id, and the slate\'s card carries the stored recap as a finished copy', [w.row(A), w.copy(N)?.brief, w.copy(N)?.isFinal, kvMeta(w, N)], [null, T_C, true, true]);
    w.expire();
    eq('hockey, cron loop first: with both copies gone neither writer asks', [ids(await w.nhlPull()), forLoop(await w.cycle()).length], [[], 0]);
    eq('hockey, cron loop first: the stored row is untouched and is the only recap', [w.row(C), w.row(A), w.row(B)], [c, null, null]);
  }

  // Both jobs are queued before either is stored: the one read second stores nothing.
  {
    const w = make();
    const fromSlate = await w.nhlPull(), fromLoop = forLoop(await w.cycle());
    eq('hockey, both queued: each job names the game\'s other row ids', [fromSlate.map(j => j.twinRecapIds), fromLoop.map(j => j.twinRecapIds)], [[[B, C]], [[A, B]]]);
    board.text = T_C; await w.consume(fromLoop);
    board.text = T_A; board.proxyCalls = 0; await w.consume(fromSlate);
    eq('hockey, both queued: the job read second calls no writer and stores no row', [board.proxyCalls, w.row(A), w.row(C)?.brief_text], [0, null, T_C]);
    eq('hockey, both queued: its card carries the stored recap', [w.copy(N)?.brief, kvMeta(w, N)], [T_C, true]);
  }

  {
    const w = make();
    const fromSlate = await w.nhlPull(), fromLoop = forLoop(await w.cycle());
    board.text = T_A; await w.consume(fromSlate);
    board.text = T_C; board.proxyCalls = 0; await w.consume(fromLoop);
    eq('hockey, both queued, the slate\'s job read first: the loop\'s job calls no writer and stores no row', [board.proxyCalls, w.row(C), w.copy(E)?.brief], [0, null, T_A]);
    board.scoreReads = 0;
    eq('hockey, both queued, the slate\'s job read first: the copy carries the job\'s hash, so the next tick asks nothing and reads nothing', [forLoop(await w.cycle()).length, board.scoreReads], [0, 0]);
  }

  // A recap of the same game is stored while this job's text is being written (two consumers at once).
  {
    const w = make();
    const fromSlate = await w.nhlPull();
    board.text = T_A;
    board.onProxy = () => { board.onProxy = null; store(w, C, E, T_C); };
    await w.consume(fromSlate);
    eq('hockey, stored meanwhile: the text written second is not stored, and the card carries the stored recap', [w.row(A), w.row(C)?.brief_text, w.copy(N)?.brief], [null, T_C, T_C]);
  }

  // GameDO's completion write is first.
  {
    const w = make();
    board.text = T_B; await w.consume((await complete(w)).jobs);
    const b = w.row(B);
    eq('hockey, completion first: its recap is stored under the bare number', b?.brief_text, T_B);
    w.expire(); board.text = T_A; board.proxyCalls = 0;
    eq('hockey, completion first: the slate does not ask, and its card carries the stored recap', [ids(await w.nhlPull()), w.row(A), w.copy(N)?.brief], [[], null, T_B]);
    eq('hockey, completion first: the cron loop does not ask, and its card carries the stored recap', [forLoop(await w.cycle()).length, w.row(C), w.copy(E)?.brief], [0, null, T_B]);
    eq('hockey, completion first: the stored row is untouched', w.row(B), b);
  }

  // A writer whose own recap is stored is not a second writer: its own rule decides, as before, and rows written before this rule stay.
  {
    const w = make();
    board.landing = { summary: { threeStars: [] } };
    board.text = T_A; await w.consume(await w.nhlPull());
    store(w, C, E, T_C);
    w.expire(); board.landing = null;
    eq('hockey, own recap: the slate still asks again when the three stars are posted', ids(await w.nhlPull()), [`nhl:${N}`]);
    const again = forLoop(await w.cycle());
    eq('hockey, own recap: the cron loop still asks again when its stored input differs', again.length, 1);
    eq('hockey, own recap: both rows are still there', [w.row(A)?.brief_text, w.row(C)?.brief_text], [T_A, T_C]);
    board.text = T_B; await w.consume(again);
    eq('hockey, own recap: and the consumer stores that rewrite over the loop\'s own row, the other row untouched', [w.row(C)?.brief_text, w.row(A)?.brief_text], [T_B, T_A]);
  }

  // When the loop cannot say which NHL game ESPN's event is, it asks as before and names no other row.
  {
    const w = make();
    board.text = T_A; await w.consume(await w.nhlPull());
    const asks = async () => { w.expire(); const jobs = forLoop(await w.cycle()); return [jobs.length, jobs[0]?.twinRecapIds ?? null]; };
    board.score = 'down';
    eq('hockey, no pairing: the NHL\'s board cannot be read', await asks(), [1, null]);
    board.score = { games: [] };
    eq('hockey, no pairing: the NHL\'s board lists no such game', await asks(), [1, null]);
    board.score = { games: scoreBoard().games.map(g => ({ ...g, gameDate: '2026-11-06' })) };
    eq('hockey, no pairing: the NHL\'s game is another day\'s', await asks(), [1, null]);
    // A copy of the NHL's board from before the final still names the game: the stored recap is found.
    board.score = scoreBoard(3, 2, 'LIVE');
    eq('hockey, an old copy of the NHL\'s board (in play, another score): the loop still does not ask', await asks(), [0, null]);
    eq('hockey, an old copy of the NHL\'s board: and the loop\'s card carries the stored recap', w.copy(E)?.brief, T_A);
    board.score = { games: [...scoreBoard().games, { ...scoreBoard().games[0], id: 2026020998 }] };
    eq('hockey, no pairing: two NHL games fit ESPN\'s event', await asks(), [1, null]);
    board.score = {};
    eq('hockey, no pairing: the NHL\'s board has no list of games', await asks(), [1, null]);
    board.score = scoreBoard(); board.espnNhl = [espnEvent(E, 'Rangers', 'Bruins', 2, 4, 'post')];
    eq('hockey, no pairing: home and away are the other way round', await asks(), [1, null]);
  }

  // Two finished hockey games in one tick: the NHL's board is read once for both.
  {
    const w = make();
    const N2 = '2026020997', E2 = '401999002';
    board.nhl = [...slate(), { id: Number(N2), gameState: 'FINAL', startTimeUTC: `${DAY}T18:00:00Z`, homeTeam: side('TOR', 'Toronto Maple Leafs', 3), awayTeam: side('MTL', 'Montreal Canadiens', 1) }];
    w.env.ARCHIVE_DB.db.prepare("INSERT INTO regular_season_games (id, sport, date, home, away, espn_event_id, start_time) VALUES (?, 'NHL', ?, 'Maple Leafs', 'Canadiens', ?, ?)").run(`NHL_${DAY}_e${E2}`, DAY, E2, `${DAY}T18:00Z`);
    board.score = { games: [...scoreBoard().games, { id: Number(N2), gameDate: DAY, gameState: 'OFF', homeTeam: { name: { default: 'Maple Leafs' }, score: 3 }, awayTeam: { name: { default: 'Canadiens' }, score: 1 } }] };
    board.espnNhl = [...espnFinal(), espnEvent(E2, 'Maple Leafs', 'Canadiens', 3, 1, 'post')];
    await w.consume(await w.nhlPull());
    board.scoreReads = 0;
    const both = async () => (await w.cycle()).filter(j => [E, E2].includes(String(j.eventId))).length;
    eq('hockey, two finished games: neither is asked for, each card carries its stored recap, and the NHL\'s board is read once', [await both(), w.copy(E)?.brief != null, w.copy(E2)?.brief != null, board.scoreReads], [0, true, true, 1]);
    w.expire(); board.score = 'down'; board.scoreReads = 0;
    eq('hockey, two finished games, the NHL\'s board down: both are asked for as before, after one read', [await both(), board.scoreReads], [2, 1]);
  }

  // A hockey game in play is not this rule's business.
  {
    const w = make();
    board.nhl = []; board.espnNhl = [espnEvent(E, 'Bruins', 'Rangers', 2, 1, 'in')];
    const jobs = forLoop(await w.cycle());
    eq('hockey, a game in play: it is asked for as before, names no other row, and the NHL\'s board is not read', [jobs.length, jobs[0]?.twinRecapIds ?? null, board.scoreReads], [1, null, 0]);
    store(w, A, `nhl:${N}`, T_A);
    board.text = 'The home side lead by a goal in the second period after scoring twice.';
    await w.consume([{ ...jobs[0], twinRecapIds: [A] }]);
    eq('hockey, a game in play: its job is written whatever it names', w.copy(E)?.brief, board.text);
  }

  // The completion trigger names another row only for an NHL game under the NHL's number.
  {
    const w = make();
    const post = body => call(w, 'POST', '/journalism/game-complete', body);
    const other = await post({ sport: 'nba', gameId: N, home: 'Knicks', away: 'Spurs', homeScore: 101, awayScore: 99, date: DAY });
    const espnId = await post({ sport: 'nhl', gameId: E, home: 'Bruins', away: 'Rangers', homeScore: 4, awayScore: 2, date: DAY });
    eq('hockey rule, completion trigger: another sport, or an id that is not an NHL number, names no other row', [other.jobs.map(j => j.twinRecapIds ?? null), espnId.jobs.map(j => j.twinRecapIds ?? null)], [[null], [null]]);
  }

  // Other sports: no job names another row, and the NHL's board is not read.
  {
    const w = make();
    board.espnNhl = []; board.nhl = [];
    board.espn = [espnEvent('900001', 'Arsenal', 'Leeds', 2, 1, 'post')];
    const jobs = await w.cycle();
    eq('hockey rule, another sport: the job names no other row and the NHL\'s board is not read', [jobs.map(j => j.twinRecapIds ?? null), board.scoreReads], [[null], 0]);
  }
  Object.assign(board, { espn: [], nhl: [], espnNhl: [], score: null, landing: null, text: null, onProxy: null });
}

// ── the cron, when the card cannot be written ──
{
  const w = world();
  board.espn = [espnEvent('900001', 'Arsenal', 'Leeds', 2, 1, 'post')];
  await w.consume(await w.cycle());
  w.expire();
  const real = w.env.FIELD_JOURNALISM.put;
  w.env.FIELD_JOURNALISM.put = async (k, v, o) => { if (k === 'brief:game:900001') throw new Error('KV PUT failed: 429 Too Many Requests'); return real(k, v, o); };
  eq('cron, card refused: the stored match is not asked for', ids(await w.cycle()), []);
  board.espn = [];
}

// ── 3. the module's refusals ────────────────────────────────────────────────
{
  const mod = await import(pathToFileURL(path.join(SRC, 'stored-recap.js')).href).catch(e => ({ missing: e.code || e.message }));
  const restoreStoredRecap = mod.restoreStoredRecap || (async () => `no module (${mod.missing})`);
  const db = d1();
  const put = (...r) => db.db.prepare("INSERT INTO briefs (id, brief_type, brief_text, context_hash, created_at, updated_at, date) VALUES (?, ?, ?, ?, ?, ?, '2026-11-07')").run(...r);
  put('game_recap_epl_1', 'game_recap', 'Stored text.', 'abc', '2026-11-07 19:00:00', null);
  put('game_recap_epl_2', 'game_live', 'In play text.', 'abc', '2026-11-07 19:00:00', null);
  put('game_recap_epl_3', 'game_recap', '', 'abc', '2026-11-07 19:00:00', null);
  put('game_recap_epl_4', 'game_recap', 'Stored text with no hash.', null, '2026-11-07 19:00:00', null);
  const kv = kvStore();
  const env = { ARCHIVE_DB: db, FIELD_JOURNALISM: kv };
  const ask = (over, e = env) => restoreStoredRecap(e, { briefId: 'game_recap_epl_1', kvKey: 'k', gameHash: 'abc', sport: 'EPL', home: 'H', away: 'A', ...over });
  const quiet = console.error; console.error = () => {};
  eq('module: another hash is refused', await ask({ gameHash: 'abd' }), false);
  eq('module: no hash is refused', await ask({ gameHash: undefined }), false);
  eq('module: a job with no hash never matches a row with no hash', await ask({ briefId: 'game_recap_epl_4', gameHash: null }), false);
  eq('module: no row is refused', await ask({ briefId: 'game_recap_epl_9' }), false);
  eq('module: a row that is not a recap is refused', await ask({ briefId: 'game_recap_epl_2' }), false);
  eq('module: an empty text is refused', await ask({ briefId: 'game_recap_epl_3' }), false);
  eq('module: no archive binding is refused', await ask({}, { FIELD_JOURNALISM: kv }), false);
  eq('module: none of those refusals wrote a copy', kv.m.size, 0);
  eq('module: a stored recap is kept when its card cannot be written', await ask({}, { ARCHIVE_DB: db, FIELD_JOURNALISM: { put: async () => { throw new Error('kv down'); } } }), true);
  eq('module: the matching row is copied back', await ask({}), true);
  eq('module: the copy is marked as one taken from the store', kv.meta.get('k'), { restored: true });
  eq('module: with created_at as its time when the row was never rewritten', JSON.parse(kv.m.get('k') || '{}').generatedAt, RealDate.parse('2026-11-07T19:00:00Z'));
  put('game_recap_epl_5', 'game_recap', 'Facts-hashed text.', 'f1:aa', '2026-11-07 19:00:00', null);
  eq('module: a facts hash does not judge a row written before facts hashes', await ask({ kvKey: 'k2', gameHash: 'f1:zz' }), true);
  eq('module: two different facts hashes are refused', await ask({ briefId: 'game_recap_epl_5', kvKey: 'k3', gameHash: 'f1:bb' }), false);
  eq('module: equal facts hashes are copied', await ask({ briefId: 'game_recap_epl_5', kvKey: 'k4', gameHash: 'f1:aa' }), true);
  eq('module: a request that knows nothing new keeps the stored recap', await ask({ briefId: 'game_recap_epl_5', kvKey: 'k5', gameHash: 'f1:bb', keepAny: true }), true);
  eq('module: and still needs a row', await ask({ briefId: 'game_recap_epl_9', kvKey: 'k6', gameHash: 'f1:bb', keepAny: true }), false);
  console.error = quiet;
}

// ── 3b. one game, one recap: the module's refusals, and the two hockey helpers ──
{
  const mod = await import(pathToFileURL(path.join(SRC, 'stored-recap.js')).href).catch(e => ({ missing: e.code || e.message }));
  const none = name => async () => `no ${name} (${mod.missing || 'not exported'})`;
  const restoreTwinRecap = mod.restoreTwinRecap || none('restoreTwinRecap');
  const storedRecapExists = mod.storedRecapExists || none('storedRecapExists');
  const db = d1();
  const put = (id, type, text, hash, created, updated, source = 'cron') => db.db.prepare(
    "INSERT INTO briefs (id, brief_type, brief_text, context_hash, created_at, updated_at, source, date) VALUES (?, ?, ?, ?, ?, ?, ?, '2026-11-07')").run(id, type, text, hash, created, updated, source);
  put('own', 'game_recap', 'Own text.', 'h-own', '2026-11-07 19:00:00', null);
  put('t-late', 'game_recap', 'Late twin.', 'h-late', '2026-11-07 19:30:00', null);
  put('t-early', 'game_recap', 'Early twin.', 'h-early', '2026-11-07 19:10:00', '2026-11-07 19:20:00');
  put('t-live', 'game_live', 'In play text.', 'h', '2026-11-07 19:00:00', null);
  put('t-client', 'game_recap', 'The app wrote this.', 'h', '2026-11-07 19:00:00', null, 'client');
  put('t-empty', 'game_recap', '', 'h', '2026-11-07 19:00:00', null);
  put('t-same-a', 'game_recap', 'Same second, a.', 'h', '2026-11-07 19:40:00', null);
  put('t-same-z', 'game_recap', 'Same second, z.', 'h', '2026-11-07 19:40:00', null);
  const kv = kvStore();
  const env = { ARCHIVE_DB: db, FIELD_JOURNALISM: kv };
  const ask = (over, e = env) => restoreTwinRecap(e, { ownId: 'none', twinIds: ['t-late', 't-early'], kvKey: 'k', sport: 'NHL', home: 'H', away: 'A', ...over });
  const quiet = console.error; console.error = () => {};
  eq('twin: this writer\'s own recap is stored', await ask({ ownId: 'own' }), false);
  eq('twin: no other id holds a recap', await ask({ twinIds: ['t-none'] }), false);
  eq('twin: a row that is not a recap is not one', await ask({ twinIds: ['t-live'] }), false);
  eq('twin: the app\'s own row is not one', await ask({ twinIds: ['t-client'] }), false);
  eq('twin: an empty text is not one', await ask({ twinIds: ['t-empty'] }), false);
  eq('twin: no ids to ask about, or only its own', [await ask({ twinIds: [] }), await ask({ twinIds: undefined }), await ask({ twinIds: ['none'] })], [false, false, false]);
  eq('twin: a writer that does not name its own row', await ask({ ownId: undefined }), false);
  eq('twin: no archive binding, no card store', [await ask({}, { FIELD_JOURNALISM: kv }), await ask({}, { ARCHIVE_DB: db })], [false, false]);
  db.broken = true;
  eq('twin: rows that cannot be read', await ask({}), false);
  eq('exists: rows that cannot be read', await storedRecapExists(env, ['t-late']), false);
  db.broken = false;
  eq('twin: none of those refusals wrote a copy', kv.m.size, 0);
  eq('twin: the stored recap is kept when the card cannot be written', await ask({}, { ARCHIVE_DB: db, FIELD_JOURNALISM: { put: async () => { throw new Error('kv down'); } } }), true);
  eq('twin: a recap under another id is copied', await ask({}), true);
  const card = JSON.parse(kv.m.get('k') || '{}');
  eq('twin: the oldest one, whatever order the ids come in', card.brief, 'Early twin.');
  eq('twin: the copy is a finished card, marked as taken from the store, for an hour', [card.isFinal, card.cycleId, kv.meta.get('k'), kv.ttl.get('k')], [true, null, { restored: true }, 3600]);
  eq('twin: the copy\'s time is when the text was last written', card.generatedAt, RealDate.parse('2026-11-07T19:20:00Z'));
  eq('twin: the copy names the game as the writer does', [card.sport, card.home, card.away], ['NHL', 'H', 'A']);
  eq('twin: the copy carries the row\'s own hash when the writer gives none', card.contextHash, 'h-early');
  await ask({ kvKey: 'k2', cardHash: 'h-writer' });
  eq('twin: and the writer\'s hash when it gives one', JSON.parse(kv.m.get('k2') || '{}').contextHash, 'h-writer');
  await ask({ kvKey: 'k3', twinIds: ['t-same-z', 't-same-a'] });
  eq('twin: of two written in the same second, the first id asked about', JSON.parse(kv.m.get('k3') || '{}').brief, 'Same second, z.');
  eq('exists: a recap under one of the ids', await storedRecapExists(env, ['t-none', 't-late']), true);
  eq('exists: none under any, nothing asked, no binding', [await storedRecapExists(env, ['t-none']), await storedRecapExists(env, ['t-live', 't-client', 't-empty']), await storedRecapExists(env, []), await storedRecapExists({}, ['t-late'])], [false, false, false, false]);
  console.error = quiet;

  const nf = await import(pathToFileURL(path.join(SRC, 'nhl-final-recap.js')).href).catch(e => ({ missing: e.code || e.message }));
  const rowIds = a => (nf.nhlRecapRowIds ? nf.nhlRecapRowIds(a) : `no nhlRecapRowIds (${nf.missing || 'not exported'})`);
  const numbers = (...a) => { try { return [...nf.nhlNumbersByEspnEvent(...a)]; } catch (e) { return `threw: ${e.message}`.slice(0, 60); } };
  const N = '2026020999', E = '401999001';
  eq('ids: the three forms, in the order slate, completion, cron loop', rowIds({ nhlNumber: N, espnEventId: E }), [`game_recap_nhl_nhl:${N}`, `game_recap_nhl_${N}`, `game_recap_nhl_${E}`]);
  eq('ids: a number that is not known leaves its forms out', [rowIds({ nhlNumber: N }), rowIds({ espnEventId: E }), rowIds({})], [[`game_recap_nhl_nhl:${N}`, `game_recap_nhl_${N}`], [`game_recap_nhl_${E}`], []]);
  eq('ids: what an NHL game number looks like', [N, Number(N), `nhl:${N}`, E, '', null].map(v => nf.isNhlNumber?.(v) ?? 'not exported'), [true, true, false, false, false, false]);
  const game = (id, home, away, hs, as, state = 'OFF', date = DAY) => ({ id, gameDate: date, gameState: state, homeTeam: { name: { default: home }, score: hs }, awayTeam: { name: { default: away }, score: as } });
  const one = { games: [game(Number(N), 'Bruins', 'Rangers', 4, 2)] };
  const ev = (over = {}) => {
    const e = espnEvent(over.id ?? E, over.home ?? 'Bruins', over.away ?? 'Rangers', over.hs ?? 4, over.as ?? 2, over.state ?? 'post');
    if (over.edit) over.edit(e.competitions[0].competitors);
    return e;
  };
  eq('pairing: a finished game on both boards', numbers(one, DAY, [ev()]), [[E, N]]);
  eq('pairing: ESPN does not call it finished', numbers(one, DAY, [ev({ state: 'in' })]), []);
  eq('pairing: an old copy of the NHL\'s board, in play at another score, names the same game', numbers({ games: [game(Number(N), 'Bruins', 'Rangers', 3, 2, 'LIVE')] }, DAY, [ev()]), [[E, N]]);
  eq('pairing: the NHL game of another day', numbers({ games: [game(Number(N), 'Bruins', 'Rangers', 4, 2, 'OFF', '2026-11-06')] }, DAY, [ev()]), []);
  eq('pairing: home and away the other way round', numbers(one, DAY, [ev({ home: 'Rangers', away: 'Bruins', hs: 2, as: 4 })]), []);
  eq('pairing: ESPN gives no short club name', numbers(one, DAY, [ev({ edit: c => c.forEach(x => { x.team.shortDisplayName = ''; }) })]), []);
  eq('pairing: ESPN does not say which side is at home', numbers(one, DAY, [ev({ edit: c => c.forEach(x => { delete x.homeAway; }) })]), []);
  eq('pairing: two ESPN events fit one NHL game', numbers(one, DAY, [ev(), ev({ id: '401999002' })]), []);
  eq('pairing: two NHL games fit one ESPN event', numbers({ games: [game(Number(N), 'Bruins', 'Rangers', 4, 2), game(2026020998, 'Bruins', 'Rangers', 4, 2)] }, DAY, [ev()]), []);
  eq('pairing: two games, each its own', numbers({ games: [game(Number(N), 'Bruins', 'Rangers', 4, 2), game(2026020997, 'Maple Leafs', 'Canadiens', 3, 1)] }, DAY, [ev({ id: '401999002', home: 'Maple Leafs', away: 'Canadiens', hs: 3, as: 1 }), ev()]), [[E, N], ['401999002', '2026020997']]);
  eq('pairing: other clubs', numbers(one, DAY, [ev({ home: 'Oilers', away: 'Flames' })]), []);
  eq('pairing: no events; a board with no list of games', [numbers(one, DAY, []), numbers(one, DAY, null), String(numbers({}, DAY, [ev()])).slice(0, 6), String(numbers({}, DAY, [])).slice(0, 6)], [[], [], 'threw:', 'threw:']);
}

console.log(failed ? `STORED-RECAP FAILED: ${failed} of ${total}` : `STORED-RECAP OK: ${total} of ${total}. Covers the cron per-game loop, the NHL finals path, the World Cup result path, the KV to D1 sweep over a restored card and the one-recap rule for a hockey game's three writers (slate, completion trigger, cron loop; the queue consumer, the archive write's card capture and the repair route), through the real worker with stubbed feeds; not the live deploy.`);
process.exit(failed ? 1 : 0);
