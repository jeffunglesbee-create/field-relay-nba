#!/usr/bin/env node
// A game that has not started is written again only when the writer would be given other facts (src/stored-pre-game.js;
// docs/CC-CMD-2026-12-19-journalism-cost-levers.md; owner 2026-12-29).
//
// THE DEFECT. The card's copy of a game brief, KV `brief:game:<id>`, lives 3600 s, and the cron asked for a game that had
// not started again each time the copy expired. Measured on field-archive, 12-20 to 12-28: of 2,144 such writes, 1,289
// sent the writer the same prompt as the write before (327 of them apart only in "Draft Kings" against "DraftKings").
//
// WHAT THIS RUNS. The REAL worker (src/index.js): the cron's journalism cycle (POST /journalism/run?force=true), the real
// queue consumer and GET /journalism/game/{id}, against a stubbed ESPN (two scoreboards and one standings table), a stubbed
// writer proxy, an in-memory KV and node:sqlite behind a D1 shape. "The copy expired" is the test deleting the KV entry.
// The second half runs src/stored-pre-game.js alone against its refusal cases.
//
// NOT covered (Rule 91): the live deploy, real ESPN payloads, KV's own expiry clock, the slate-unchanged early return that
// stands before the per-game step (force=true passes it), MLB and college football fact lines, the KV to D1 sweep over a
// restored card (the same mark as a recap's, which scripts/check-stored-recap.mjs runs) and finished games (that check too).
//
//   node scripts/check-pre-game-once.mjs             the cases
//   node scripts/check-pre-game-once.mjs --mutate    Rule 90: each broken copy of src/ must turn the cases red
// --src <dir> runs the cases against another copy of src/ (--mutate uses it).
import { register } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(flag('--src') || path.join(HERE, '..', 'src'));

// ── the mutation run ────────────────────────────────────────────────────────
const SP = 'stored-pre-game.js', IX = 'index.js';
const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const MUTANTS = [
  M(SP, 'the prompt is left out of the fingerprint', 'await sha256Hex(oneSpelling)', "await sha256Hex('')"),
  M(SP, 'the provider spelling counts as a fact', 'const oneSpelling = provider\n', 'const oneSpelling = false\n'),
  M(SP, 'the whole line segment is left out of the fingerprint', '${(await sha256Hex(oneSpelling)).slice(0, 16)}', "${(await sha256Hex(oneSpelling.replace(/Line [^\\n]*?\\u00b7 /, ''))).slice(0, 16)}"),
  M(SP, 'a text written from other facts is put back', 'AND context_hash = ?', 'AND ? IS NOT NULL'),
  M(SP, 'a row that is not a card text is put back', " AND brief_type = 'game_live'", ''),
  M(SP, 'an empty text is put back', 'if (!row?.brief_text) return false;', 'if (!row) return false;'),
  M(SP, 'the rewrite is skipped and nothing is put back on the card', 'await env.FIELD_JOURNALISM.put(kvKey, ', 'void (kvKey, '),
  M(SP, 'the copy says the game is over', 'isFinal: false,', 'isFinal: true,'),
  M(SP, 'the copy claims the text was written now', 'generatedAt: Number.isFinite(written) ? written : null,', 'generatedAt: Date.now(),'),
  M(SP, 'the copy carries no hash', 'contextHash: gameHash,', 'contextHash: null,'),
  M(SP, 'the copy never expires', 'expirationTtl: RECAP_COPY_TTL_SECS, ', ''),
  M(SP, 'the copy is not marked, so the sweep takes it', ', metadata: { restored: true }', ''),
  M(SP, 'a row that cannot be read is taken as put back', "briefId, e.message);\n    return false;", "briefId, e.message);\n    return true;"),
  M(SP, 'a card that cannot be written makes the text be asked for again', "card not written, the stored text is kept:', briefId, e.message);", "card not written, the stored text is kept:', briefId, e.message);\n    return false;"),
  M(IX, 'the cron never asks the stored row', 'if (await restoreStoredPreGame(env, {', 'if (false && await restoreStoredPreGame(env, {'),
  M(IX, 'games in play take the same rule', "if (comp.status?.type?.state === 'pre') {\n              jobHash", 'if (true) {\n              jobHash'),
  M(IX, 'the job carries the state hash only, so the row never holds the facts', 'gameHash:   jobHash,', 'gameHash,'),
  M(IX, 'every job carries another hash than the state hash', 'let jobHash = gameHash;', "let jobHash = gameHash + 'x';"),
  M(IX, 'the copy on the card is compared with the facts hash too', 'if (stateHashOf(eg.contextHash) === gameHash)', 'if (eg.contextHash === gameHash)'),
  M(IX, 'the state hash is left out of the pre-game hash', 'await preGameHash(gameHash, gamePrompt', "await preGameHash('', gamePrompt"),
  M(IX, 'the provider name is not handed over', 'gamePrompt, comp.odds?.[0]?.provider?.name)', 'gamePrompt, null)'),
  M(IX, 'the stored row is looked for under another id', 'briefId: `game_live_${String(label).toLowerCase()}_${eventId}`,', 'briefId: `game_live_${label}_${eventId}`,'),
  M(IX, 'the copy goes under another key', 'kvKey: `brief:game:${eventId}`,\n                gameHash: jobHash', 'kvKey: `brief:game:${label}:${eventId}`,\n                gameHash: jobHash'),
];

function mutate() {
  const self = fileURLToPath(import.meta.url);
  const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'mutate-pre-game-once-')));
  process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
  writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}\n');
  const copy = path.join(tmp, 'src');
  cpSync(path.join(HERE, '..', 'src'), copy, { recursive: true });
  const run = () => spawnSync(process.execPath, ['--no-warnings', self, '--src', copy], { encoding: 'utf8', timeout: 120000 });
  const clean = run();
  if (clean.status !== 0) { console.log(`positive control: the unmutated copy FAILED\n${clean.stdout}${clean.stderr}`.slice(0, 900)); return 1; }
  console.log('positive control: the unmutated copy passes');
  let caught = 0, bad = 0;
  for (const mu of MUTANTS) {
    const file = path.join(copy, mu.file);
    const original = readFileSync(file, 'utf8');
    const found = original.split(mu.anchor).length - 1;
    const broken = original.replace(mu.anchor, () => mu.replacement);
    if (found !== 1 || broken === original) { bad++; console.log(`NOT APPLIED ${mu.name}: the anchor occurs ${found} times`); continue; }
    writeFileSync(file, broken);
    if (readFileSync(file, 'utf8') !== broken) { bad++; console.log(`NOT APPLIED ${mu.name}: the file does not hold the break`); writeFileSync(file, original); continue; }
    const r = run();
    writeFileSync(file, original);
    // Red means the cases ran to their end and one of them failed; a crash of the broken copy is not a catch.
    if (r.status === 1 && /PRE-GAME-ONCE FAILED/.test(r.stdout)) caught++;
    else { bad++; console.log(`NOT CAUGHT ${mu.name} (exit ${r.status})`); }
  }
  console.log(`check-pre-game-once --mutate: ${caught} of ${MUTANTS.length} breaks caught, each applied to a copy of src/${bad ? `; ${bad} problem(s)` : ''}`);
  return bad ? 1 : 0;
}
if (argv.includes('--mutate')) process.exit(mutate());

let total = 0, failed = 0;
const out = process.stdout.write.bind(process.stdout);
const eq = (name, got, want) => {
  total++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; out(`FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}\n`); }
};

// ── stand-ins ───────────────────────────────────────────────────────────────
// The production tables, as scripts/check-stored-recap.mjs holds them (read from field-archive 2026-12-27).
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
  h.batch = async stmts => { db.exec('BEGIN'); try { const res = stmts.map(s => s.runNow()); db.exec('COMMIT'); return res; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  h.exec = async sql => { db.exec(sql); };
  for (const sql of SCHEMA) db.exec(sql);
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
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };   // the standings read goes through it

// The facts of the two games that have not started. Each case below changes one of them.
const BASE = () => ({
  nhl: {
    state: 'pre', description: 'Scheduled', provider: 'DraftKings', line: 'BOS -1.5', total: 6.5,
    goalie: 'J. Swayman', record: '10-5-2', leader: 'D. Pastrnak', leaderValue: '14', venue: 'TD Garden', broadcast: 'NESN',
    series: null, note: null, odds: true, hs: 0, as: 0,
  },
  epl: { state: 'pre', description: 'Scheduled', provider: 'DraftKings', line: 'ARS -150', rank: 4, hs: 0, as: 0 },
});
let board = BASE();

const team = (side, id, name, score, extra = {}) => ({ homeAway: side, score: String(score), team: { id, displayName: name, shortDisplayName: name, abbreviation: name.slice(0, 3).toUpperCase() }, ...extra });
const status = g => ({ period: g.state === 'in' ? 1 : 0, displayClock: '0:00', type: { completed: false, state: g.state, description: g.description } });
function nhlEvent() {
  const g = board.nhl;
  const home = team('home', 'h500', 'Bruins', g.hs, {
    records: [{ type: 'total', summary: g.record }, { type: 'home', summary: '6-2-1' }, { type: 'road', summary: '4-3-1' }],
    leaders: [{ shortDisplayName: 'G', leaders: [{ displayValue: g.leaderValue, athlete: { displayName: g.leader } }] }],
    probables: [{ athlete: { displayName: g.goalie } }],
  });
  const away = team('away', 'a500', 'Rangers', g.as, { records: [{ type: 'total', summary: '8-7-1' }], probables: [{ athlete: { displayName: 'I. Shesterkin' } }] });
  return { id: '500001', name: 'Rangers at Bruins', date: `${DAY}T23:00Z`, competitions: [{
    date: `${DAY}T23:00Z`, status: status(g), competitors: [home, away],
    odds: g.odds ? [{ details: g.line, overUnder: g.total, provider: { name: g.provider } }] : [],
    venue: { fullName: g.venue, indoor: true }, broadcasts: [{ names: [g.broadcast] }],
    ...(g.series ? { series: { summary: g.series } } : {}), ...(g.note ? { notes: [{ headline: g.note }] } : {}),
  }] };
}
function eplEvent() {
  const g = board.epl;
  return { id: '900101', name: 'Leeds at Arsenal', date: `${DAY}T23:00Z`, competitions: [{
    date: `${DAY}T23:00Z`, status: status(g),
    competitors: [team('home', 'h900', 'Arsenal', g.hs), team('away', 'a900', 'Leeds', g.as)],
    odds: [{ details: g.line, overUnder: 2.5, provider: { name: g.provider } }],
  }] };
}
const table = () => ({ children: [{ name: 'Premier League', standings: { entries: [['h900', board.epl.rank], ['a900', 12]].map(([id, rank]) => ({ team: { id }, stats: [{ name: 'rank', value: rank }, { name: 'gamesPlayed', value: 11 }, { name: 'points', value: 30 - rank }, { name: 'pointDifferential', value: 3 }] })) } }] });

let asked = 0;
function stubFetch() {
  globalThis.fetch = async input => {
    const url = String(input?.url ?? input);
    if (url.includes('/sports/hockey/nhl/scoreboard?dates=')) return Response.json({ events: [nhlEvent()] });
    if (url.includes('/sports/soccer/eng.1/scoreboard?dates=')) return Response.json({ events: [eplEvent()] });
    if (url.includes('/sports/soccer/eng.1/standings')) return Response.json(table());
    if (url.includes('field-claude-proxy')) {
      asked++;
      return Response.json({ content: [{ type: 'text', text: `Draft ${asked}: the visitors arrive on Saturday evening with both sides looking to build on a steady start to the campaign.` }] });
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
    console.log = console.error = console.warn = (...a) => { if (process.env.DEBUG_STUB) out('   | ' + a.join(' ').slice(0, 200) + '\n'); };
    return await fn();
  } finally { console.log = log; console.error = err; console.warn = warn; globalThis.Date = RealDate; globalThis.fetch = RealFetch; }
}

const load = f => import(pathToFileURL(path.join(SRC, f)).href);
const worker = (await load('index.js')).default;
const { computeLiveGameHash } = await load('game-line.js');

function world() {
  board = BASE();
  const sent = [];
  const env = {
    FIELD_JOURNALISM: kvStore(), ARCHIVE_DB: d1(), RELAY_SHARED_SECRET: 'stub',
    JOURNALISM_QUEUE: { send: async b => { sent.push(JSON.parse(JSON.stringify(b))); }, sendBatch: async ms => { for (const m of ms) sent.push(m.body); } },
  };
  const waits = [];
  const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
  const settle = async () => { while (waits.length) await Promise.allSettled(waits.splice(0)); };
  const w = {
    env,
    cycle: () => inWorld(async () => { await worker.fetch(new Request('https://relay.test/journalism/run?force=true', { method: 'POST' }), env, ctx); await settle(); return sent.splice(0).filter(j => j.type === 'game-brief'); }),
    consume: jobs => inWorld(async () => { for (const body of jobs) await worker.queue({ queue: 'journalism', messages: [{ body, ack() {}, retry() {} }] }, env, ctx); await settle(); }),
    card: id => inWorld(async () => (await worker.fetch(new Request(`https://relay.test/journalism/game/${id}`), env, ctx)).json()),
    expire: () => { for (const k of [...env.FIELD_JOURNALISM.m.keys()]) if (k.startsWith('brief:game:')) env.FIELD_JOURNALISM.m.delete(k); },
    copy: id => { const v = env.FIELD_JOURNALISM.m.get(`brief:game:${id}`); return v ? JSON.parse(v) : null; },
    row: id => { const r = env.ARCHIVE_DB.db.prepare('SELECT * FROM briefs WHERE id = ?').get(id); return r ? { ...r } : null; },
    /** A world whose two games are written and whose copies have then expired. */
    written: async () => { await w.consume(await w.cycle()); w.expire(); return w; },
  };
  return w;
}
const ids = jobs => jobs.map(j => String(j.eventId)).sort();
const NHL = 'game_live_nhl_500001', EPL = 'game_live_epl_900101';
const BOTH = ['500001', '900101'];

// ── 1. unchanged facts: nothing asked, and the stored text is back on the card ──
{
  const w = world();
  const first = await w.cycle();
  eq('first cycle: both games are asked for', ids(first), BOTH);
  eq('first cycle: the prompt holds the facts this check changes', ['BOS -1.5', 'O/U 6.5', 'J. Swayman', '10-5-2', 'D. Pastrnak 14', 'TD Garden', 'NESN'].filter(f => !String(first.find(j => j.eventId === '500001')?.prompt).includes(f)), []);
  eq('first cycle: and the table position', String(first.find(j => j.eventId === '900101')?.prompt).includes('Arsenal 4th'), true);
  await w.consume(first);
  const stored = w.row(NHL), storedEpl = w.row(EPL);
  eq('the consumer stored each row with the job\'s hash', [stored?.context_hash, storedEpl?.context_hash], ['500001', '900101'].map(id => first.find(j => j.eventId === id)?.gameHash));
  eq('the hash is the state hash, the mark and a fingerprint of the prompt', /^-?[0-9a-f]+\|f:[0-9a-f]{16}$/.test(stored?.context_hash), true);
  eq('soccer keeps its table part in the state hash', /^-?[0-9a-f]+:t-?[0-9a-f]+\|f:[0-9a-f]{16}$/.test(storedEpl?.context_hash), true);
  eq('with the copy on the card nothing is asked, as before', ids(await w.cycle()), []);

  w.env.ARCHIVE_DB.db.prepare("UPDATE briefs SET created_at = '2026-11-07 11:00:00', updated_at = NULL WHERE id = ?").run(NHL);
  w.expire();
  eq('copy expired, same facts: nothing is asked', ids(await w.cycle()), []);
  const copy = w.copy('500001');
  eq('the stored text is back on the card', copy?.brief, stored?.brief_text);
  eq('soccer too', w.copy('900101')?.brief, storedEpl?.brief_text);
  eq('the copy says the game is not over, and when its text was written', [copy?.isFinal, copy?.generatedAt], [false, RealDate.parse('2026-11-07T11:00:00Z')]);
  eq('the copy carries the hash, the sport and the sides', [copy?.contextHash, copy?.sport, copy?.home, copy?.away], [stored?.context_hash, 'NHL', 'Bruins', 'Rangers']);
  eq('the copy expires like any other', w.env.FIELD_JOURNALISM.ttl.get('brief:game:500001'), 3600);
  // the Worker's KV stamp adds its own keys to the metadata, so only the mark is compared
  eq('and is marked as taken from the store', w.env.FIELD_JOURNALISM.meta.get('brief:game:500001')?.restored, true);
  eq('the card route serves it', (await w.card('500001')).brief, stored?.brief_text);
  eq('the row is untouched', w.row(NHL)?.brief_text, stored?.brief_text);
  eq('and the next cycle is quiet', ids(await w.cycle()), []);
  w.expire();
  eq('a second expiry, still nothing asked', ids(await w.cycle()), []);
}

// ── 2. the provider's spelling alone is not a fact ──────────────────────────
for (const [from, to] of [['DraftKings', 'Draft Kings'], ['Draft Kings', 'DraftKings']]) {
  const w = world(); board.nhl.provider = board.epl.provider = from;
  const first = await w.cycle(); await w.consume(first); w.expire();
  board.nhl.provider = board.epl.provider = to;
  eq(`"${from}" then "${to}": nothing is asked`, ids(await w.cycle()), []);
  eq(`"${from}" then "${to}": the stored text is on the card`, w.copy('500001')?.brief, w.row(NHL)?.brief_text);
}

// ── 3. every other change is a rewrite ──────────────────────────────────────
const CHANGES = [
  ['the betting line moved', '500001', () => { board.nhl.line = 'BOS -2.5'; }],
  ['the total moved', '500001', () => { board.nhl.total = 7; }],
  ['another odds provider', '500001', () => { board.nhl.provider = 'ESPN BET'; }],
  ['the line is gone', '500001', () => { board.nhl.odds = false; }],
  ['another probable starter', '500001', () => { board.nhl.goalie = 'J. Korpisalo'; }],
  ['a record changed', '500001', () => { board.nhl.record = '11-5-2'; }],
  ['another leader', '500001', () => { board.nhl.leader = 'M. Geekie'; }],
  ['the leader\'s number changed', '500001', () => { board.nhl.leaderValue = '15'; }],
  ['the venue changed', '500001', () => { board.nhl.venue = 'Fenway Park'; }],
  ['the broadcast changed', '500001', () => { board.nhl.broadcast = 'ESPN'; }],
  ['a series line appeared', '500001', () => { board.nhl.series = 'Series tied 1-1'; }],
  ['an event note appeared', '500001', () => { board.nhl.note = 'Hall of Fame Night'; }],
  ['the status changed', '500001', () => { board.nhl.description = 'Delayed'; }],
  ['the soccer line moved', '900101', () => { board.epl.line = 'ARS -180'; }],
  ['a table position changed', '900101', () => { board.epl.rank = 3; }],
];
for (const [what, id, change] of CHANGES) {
  const w = await world().written();
  change();
  const jobs = await w.cycle();
  eq(`${what}: that game is asked for again, the other is not`, ids(jobs), [id]);
  eq(`${what}: the old text is not put back`, w.copy(id), null);
  await w.consume(jobs); w.expire();
  eq(`${what}: after the rewrite, the new facts are the same facts`, ids(await w.cycle()), []);
}
{
  const w = world(); await w.consume(await w.cycle());
  const before = w.copy('500001');
  board.nhl.line = 'BOS -2.5';
  eq('a moved line while the copy is on the card: nothing asked until it expires, as before', ids(await w.cycle()), []);
  eq('and the copy stays', w.copy('500001'), before);
  w.expire();
  eq('at expiry it is asked for', ids(await w.cycle()), ['500001']);
}

// ── 4. rows and failures that are not a skip ────────────────────────────────
{
  const w = await world().written();
  w.env.ARCHIVE_DB.db.prepare("UPDATE briefs SET context_hash = substr(context_hash, 1, instr(context_hash, '|') - 1)").run();
  const jobs = await w.cycle();
  eq('a row written before this change holds no facts: asked for once more', ids(jobs), BOTH);
  await w.consume(jobs); w.expire();
  eq('and not again', ids(await w.cycle()), []);
  w.expire(); w.env.ARCHIVE_DB.broken = true;
  eq('when the stored row cannot be read, it is asked for as before', ids(await w.cycle()), BOTH);
}

// ── 5. games in play: as before ─────────────────────────────────────────────
{
  const w = await world().written();
  Object.assign(board.nhl, { state: 'in', description: 'In Progress', hs: 1, as: 0 });
  const jobs = await w.cycle();
  const live = jobs.find(j => j.eventId === '500001');
  eq('the game starts: it is asked for', ids(jobs), ['500001']);
  eq('in play, the job\'s hash is the state hash and nothing else', live?.gameHash, computeLiveGameHash(nhlEvent(), 'NHL'));
  await w.consume(jobs);
  eq('in play, copy on the card, same state: nothing asked', ids(await w.cycle()), []);
  board.nhl.line = 'BOS -3.5';
  eq('in play, only the line moved: nothing asked', ids(await w.cycle()), []);
  board.nhl.line = 'BOS -1.5'; w.expire();
  const again = await w.cycle();
  eq('in play, copy expired, same state and same facts: asked again, as before', ids(again), ['500001']);
  eq('in play, the pre-game rule puts nothing back', w.copy('500001'), null);
}
{
  const w = world(); await w.consume(await w.cycle());
  Object.assign(board.nhl, { state: 'in', description: 'In Progress' });
  eq('the game starts while the pre-game copy is on the card: it is asked for at once', ids(await w.cycle()), ['500001']);
}

// ── 6. src/stored-pre-game.js alone ─────────────────────────────────────────
{
  const mod = await load('stored-pre-game.js');
  eq('module: a plain hash is its own state part', mod.stateHashOf('-1a2b'), '-1a2b');
  eq('module: no hash is no state hash', mod.stateHashOf(undefined), 'undefined');
  const base = await mod.preGameHash('s', 'Line (DraftKings): BOS -1.5\nRules: 40 words.', 'DraftKings');
  eq('module: the writer\'s instructions are part of the facts', base === await mod.preGameHash('s', 'Line (DraftKings): BOS -1.5\nRules: 60 words.', 'DraftKings'), false);
  eq('module: a provider name with brackets is one spelling too', await mod.preGameHash('s', 'Line (Caesars (NJ)): BOS -1.5', 'Caesars (NJ)'), await mod.preGameHash('s', 'Line (CaesarsNJ): BOS -1.5', 'CaesarsNJ'));
  const db = d1();
  const put = (...r) => db.db.prepare("INSERT INTO briefs (id, brief_type, brief_text, context_hash, created_at, updated_at, date) VALUES (?, ?, ?, ?, '2026-11-07 10:00:00', ?, '2026-11-07')").run(...r);
  put('game_live_nhl_1', 'game_live', 'Stored text.', 's|f:aa', '2026-11-07 19:00:00');
  put('game_live_nhl_2', 'game_recap', 'A recap.', 's|f:aa', null);
  put('game_live_nhl_3', 'game_live', '', 's|f:aa', null);
  const kv = kvStore();
  const env = { ARCHIVE_DB: db, FIELD_JOURNALISM: kv };
  const ask = (over, e = env) => mod.restoreStoredPreGame(e, { briefId: 'game_live_nhl_1', kvKey: 'k', gameHash: 's|f:aa', sport: 'NHL', home: 'H', away: 'A', ...over });
  const quiet = console.error; console.error = () => {};
  eq('module: other facts are refused', await ask({ gameHash: 's|f:bb' }), false);
  eq('module: no row is refused', await ask({ briefId: 'game_live_nhl_9' }), false);
  eq('module: a row of another type is refused', await ask({ briefId: 'game_live_nhl_2' }), false);
  eq('module: an empty text is refused', await ask({ briefId: 'game_live_nhl_3' }), false);
  eq('module: no archive binding is refused', await ask({}, { FIELD_JOURNALISM: kv }), false);
  eq('module: none of those refusals wrote a copy', kv.m.size, 0);
  eq('module: a stored text is kept when its card cannot be written', await ask({}, { ARCHIVE_DB: db, FIELD_JOURNALISM: { put: async () => { throw new Error('kv down'); } } }), true);
  eq('module: the matching row is copied back', await ask({}), true);
  eq('module: with the time its text last changed', JSON.parse(kv.m.get('k') || '{}').generatedAt, RealDate.parse('2026-11-07T19:00:00Z'));
  console.error = quiet;
}

console.log(failed
  ? `PRE-GAME-ONCE FAILED: ${failed} of ${total}`
  : `PRE-GAME-ONCE OK: ${total} of ${total}. ${CHANGES.length} kinds of changed fact over two games (NHL, EPL), the provider's two spellings, rows from before, games in play; through the real worker with stubbed feeds, not the live deploy.`);
process.exit(failed ? 1 : 0);
