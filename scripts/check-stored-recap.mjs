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
// NOT covered (Rule 91): the live deploy, real ESPN/NHL payloads, KV's own expiry clock, the golf-round and
// game-complete writers (no repeat was measured there), the World Cup standings tables (stubbed empty), and live or
// pre-game briefs, which are rewritten as before.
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
function d1() {
  const db = new DatabaseSync(':memory:');
  const val = v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);
  const h = { db, broken: false };
  const stmt = (sql, args) => {
    const go = fn => { if (h.broken && /FROM briefs WHERE id = \?/.test(sql)) throw new Error('stub: D1 read failed'); return fn(db.prepare(sql)); };
    return {
      bind: (...a) => stmt(sql, a.map(val)),
      run: async () => go(s => { const r = s.run(...args); return { success: true, meta: { changes: Number(r.changes) } }; }),
      all: async () => go(s => ({ results: s.all(...args).map(r => ({ ...r })) })),
      first: async () => go(s => { const r = s.get(...args); return r ? { ...r } : null; }),
    };
  };
  h.prepare = sql => stmt(sql, []);
  h.batch = async stmts => { const res = []; for (const s of stmts) res.push(await s.run()); return res; };
  h.exec = async sql => { db.exec(sql); };
  for (const sql of SCHEMA) db.exec(sql);
  return h;
}

function kvStore() {
  const m = new Map(), ttl = new Map();
  return {
    m, ttl,
    get: async (k, type) => (m.has(k) ? (type === 'json' || type?.type === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null),
    getWithMetadata: async k => ({ value: m.has(k) ? m.get(k) : null, metadata: null }),
    put: async (k, v, o) => { m.set(k, v); ttl.set(k, o?.expirationTtl ?? null); },
    delete: async k => { m.delete(k); },
    list: async ({ prefix = '' } = {}) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }),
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

/** Run `fn` with the clock pinned, the upstreams stubbed and the worker's own logging held back. */
async function inWorld(fn) {
  const log = console.log, err = console.error, warn = console.warn;
  try {
    globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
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
  eq('module: a copy that cannot be written is refused', await ask({}, { ARCHIVE_DB: db, FIELD_JOURNALISM: { put: async () => { throw new Error('kv down'); } } }), false);
  eq('module: none of those refusals wrote a copy', kv.m.size, 0);
  eq('module: the matching row is copied back', await ask({}), true);
  eq('module: with created_at as its time when the row was never rewritten', JSON.parse(kv.m.get('k') || '{}').generatedAt, RealDate.parse('2026-11-07T19:00:00Z'));
  put('game_recap_epl_5', 'game_recap', 'Facts-hashed text.', 'f1:aa', '2026-11-07 19:00:00', null);
  eq('module: a facts hash does not judge a row written before facts hashes', await ask({ kvKey: 'k2', gameHash: 'f1:zz' }), true);
  eq('module: two different facts hashes are refused', await ask({ briefId: 'game_recap_epl_5', kvKey: 'k3', gameHash: 'f1:bb' }), false);
  eq('module: equal facts hashes are copied', await ask({ briefId: 'game_recap_epl_5', kvKey: 'k4', gameHash: 'f1:aa' }), true);
  eq('module: a request that knows nothing new keeps the stored recap', await ask({ briefId: 'game_recap_epl_5', kvKey: 'k5', gameHash: 'f1:bb', keepAny: true }), true);
  eq('module: and still needs a row', await ask({ briefId: 'game_recap_epl_9', kvKey: 'k6', gameHash: 'f1:bb', keepAny: true }), false);
  console.error = quiet;
}

console.log(failed ? `STORED-RECAP FAILED: ${failed} of ${total}` : `STORED-RECAP OK: ${total} of ${total}. Covers the cron per-game loop, the NHL finals path and the World Cup result path through the real worker with stubbed feeds; not the live deploy.`);
process.exit(failed ? 1 : 0);
