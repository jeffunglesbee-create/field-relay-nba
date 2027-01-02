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
    const go = fn => { if (h.broken && /FROM briefs WHERE id = \?/.test(sql)) throw new Error('stub: D1 read failed'); return fn(db.prepare(sql)); };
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
const LANDING = { summary: { threeStars: [{ name: { default: 'A. Skater' }, teamAbbrev: 'BOS', goals: 2, assists: 1 }] } };
const board = { espn: [], nhl: [], landing: null, wc: [] };
function stubFetch() {
  globalThis.fetch = async input => {
    const url = String(input?.url ?? input);
    if (url.includes('/sports/soccer/eng.1/scoreboard')) return Response.json({ events: board.espn });
    if (url.includes('/soccer/fifa.world/scoreboard?dates=')) return Response.json({ events: board.wc });
    if (url.includes('api-web.nhle.com/v1/scoreboard/now')) return Response.json({ gamesByDate: [{ date: DAY, games: board.nhl }] });
    if (url.includes('api-web.nhle.com/v1/gamecenter/') && url.includes('/landing')) return board.landing === 'down' ? new Response('', { status: 503 }) : Response.json(board.landing ?? LANDING);
    if (url.includes('field-claude-proxy')) {
      return Response.json({ content: [{ type: 'text', text: 'The home side took the points on Saturday, scoring twice and holding the visitors to a single goal across ninety minutes of play.' }] });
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

console.log(failed ? `STORED-RECAP FAILED: ${failed} of ${total}` : `STORED-RECAP OK: ${total} of ${total}. Covers the cron per-game loop, the NHL finals path, the World Cup result path and the KV to D1 sweep over a restored card, through the real worker with stubbed feeds; not the live deploy.`);
process.exit(failed ? 1 : 0);
