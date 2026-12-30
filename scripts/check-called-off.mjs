// scripts/check-called-off.mjs
//
// A match ESPN lists as canceled or postponed is not written about. ESPN files such a match under state 'post', the state of a
// finished game, and marks it completed: false (measured 2026-12-02 on a real board; scripts/espn-core-mirror.mjs holds the same
// test). On 2026-12-02 the write-up loop treated five MLS third games ESPN listed as Canceled as matches to write about, and the
// writer gave each a 0-0 score (the five briefs rows deleted 2026-12-30).
//
// The cases run the real cycle (POST /journalism/run), against a stubbed MLS scoreboard holding a canceled, a postponed, a
// finished, a live, an upcoming match and one that says nothing about `completed`. No network, no worker runtime.
//
//   node scripts/check-called-off.mjs             run the cases against src/
//   node scripts/check-called-off.mjs --mutate    Rule 90: each broken copy of src/ must turn the cases red
// --src <dir> runs the cases against another copy of src/ (--mutate uses it).

import { register } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(flag('--src') || path.join(HERE, '..', 'src'));

// ── the mutation run ────────────────────────────────────────────────────────
const GF = 'game-facts.js', IX = 'index.js';
const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const RULE = "return t?.state === 'post' && t.completed === false;";
const MUTANTS = [
  M(GF, 'nothing counts as called off', RULE, 'return false;'),
  M(GF, 'a live match counts as called off', RULE, 'return t?.completed === false;'),
  M(GF, 'a match that says nothing about completed counts as called off', RULE, "return t?.state === 'post' && !t.completed;"),
  M(IX, 'the write-up loop does not ask', 'if (calledOff(ev)) {\n', 'if (false) {\n'),
  M(IX, 'the slate brief does not ask', 'if (calledOff(ev)) continue;', 'if (false) continue;'),
  M(IX, 'the old text stays on the card', 'await env.FIELD_JOURNALISM.delete(_offKey)', 'void _offKey'),
];

function mutate() {
  const self = fileURLToPath(import.meta.url);
  const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'mutate-called-off-')));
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
    if (r.status === 1 && /CALLED-OFF FAILED/.test(r.stdout)) caught++;
    else { bad++; console.log(`NOT CAUGHT ${mu.name} (exit ${r.status})`); }
  }
  console.log(`check-called-off --mutate: ${caught} of ${MUTANTS.length} breaks caught, each applied to a copy of src/${bad ? `; ${bad} problem(s)` : ''}`);
  return bad ? 1 : 0;
}
if (argv.includes('--mutate')) process.exit(mutate());

let total = 0, failed = 0;
const out = process.stdout.write.bind(process.stdout);
const eq = (name, got, want) => {
  total++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; out(`FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}\n`); }
};

// ── stand-ins (the tables and stores of scripts/check-pre-game-once.mjs) ─────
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
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };

const side = (homeAway, id, name, score) => ({ homeAway, score: String(score), team: { id, displayName: name, shortDisplayName: name, abbreviation: name.slice(0, 3).toUpperCase() } });
const match = (id, home, away, type, hs = 0, as = 0) => ({ id, name: `${away} at ${home}`, date: `${DAY}T23:00Z`, status: { type },
  competitions: [{ date: `${DAY}T23:00Z`, status: { type }, competitors: [side('home', `h${id}`, home, hs), side('away', `a${id}`, away, as)] }] });
const BOARD = [
  match('700001', 'Dallas', 'Portland', { name: 'STATUS_CANCELED', state: 'post', completed: false, description: 'Canceled' }),
  match('700002', 'Miami', 'Columbus', { name: 'STATUS_POSTPONED', state: 'post', completed: false, description: 'Postponed' }),
  match('700003', 'Philadelphia', 'New England', { name: 'STATUS_FULL_TIME', state: 'post', completed: true, description: 'Full Time' }, 2, 1),
  match('700004', 'San Jose', 'Houston', { name: 'STATUS_FIRST_HALF', state: 'in', completed: false, description: 'First Half' }, 1, 0),
  match('700005', 'Seattle', 'LA Galaxy', { name: 'STATUS_SCHEDULED', state: 'pre', completed: false, description: 'Scheduled' }),
  match('700006', 'Nashville', 'Cincinnati', { name: 'STATUS_FINAL', state: 'post', description: 'Final' }, 1, 3),
];

const prompts = [];
function stubFetch() {
  globalThis.fetch = async (input, init) => {
    const url = String(input?.url ?? input);
    if (url.includes('/sports/soccer/usa.1/scoreboard?dates=')) return Response.json({ events: BOARD });
    if (url.includes('field-claude-proxy')) {
      prompts.push(String(init.body));
      return Response.json({ content: [{ type: 'text', text: 'The evening brings a full card with both sides looking to build on a steady start to the campaign.' }] });
    }
    return new Response('{}', { status: 404 });
  };
}

async function inWorld(fn) {
  const log = console.log, err = console.error, warn = console.warn;
  try {
    globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
    stubFetch();
    console.log = console.error = console.warn = (...a) => { if (process.env.DEBUG_STUB) out('   | ' + a.join(' ').slice(0, 200) + '\n'); };
    return await fn();
  } finally { console.log = log; console.error = err; console.warn = warn; globalThis.Date = RealDate; globalThis.fetch = RealFetch; }
}

const worker = (await import(pathToFileURL(path.join(SRC, 'index.js')).href)).default;

const sent = [];
const env = {
  FIELD_JOURNALISM: kvStore(), ARCHIVE_DB: d1(), RELAY_SHARED_SECRET: 'stub',
  JOURNALISM_QUEUE: { send: async b => { sent.push(JSON.parse(JSON.stringify(b))); }, sendBatch: async ms => { for (const m of ms) sent.push(m.body); } },
};
// A card already holds a text for three of the matches, written before the day's status.
const oldCard = JSON.stringify({ brief: 'An older preview of this match.', contextHash: 'old', generatedAt: NOW - 3600e3 });
for (const id of ['700001', '700002', '700004']) await env.FIELD_JOURNALISM.put(`brief:game:${id}`, oldCard);
const waits = [];
const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
await inWorld(async () => {
  await worker.fetch(new Request('https://relay.test/journalism/run?force=true', { method: 'POST' }), env, ctx);
  while (waits.length) await Promise.allSettled(waits.splice(0));
});

const asked = sent.filter(j => j.type === 'game-brief').map(j => String(j.eventId)).sort();
eq('the write-up loop asks for the finished, live, upcoming and unmarked matches only', asked, ['700003', '700004', '700005', '700006']);
const slate = prompts.filter(p => p.includes("TONIGHT'S GAMES"));
eq('a slate brief prompt was built', slate.length > 0, true);
// The list only: the voice examples further up the prompt name clubs of their own.
// A prompt part with no text, or a slate prompt with no list, stops the run: neither is read as empty.
const textOf = part => {
  if (typeof part.text !== 'string') throw new Error('a prompt part has no text');
  return part.text;
};
const listed = slate.map(p => {
  const text = JSON.parse(p).messages.map(m => (typeof m.content === 'string' ? m.content : m.content.map(textOf).join('\n'))).join('\n');
  const after = text.split("TONIGHT'S GAMES:\n")[1];
  if (after === undefined) throw new Error('a slate prompt has no games list');
  const lines = after.split('\n');
  return lines.slice(0, lines.findIndex(l => !l.startsWith('- '))).join('\n');
}).join('\n');
const named = ['Dallas', 'Portland', 'Miami', 'Columbus', 'Seattle', 'San Jose'].filter(n => listed.includes(n));
eq('the slate brief lists the upcoming and live matches and neither called-off one', named, ['Seattle', 'San Jose']);
eq('no older text stays on a called-off match\'s card', ['700001', '700002'].map(id => env.FIELD_JOURNALISM.m.has(`brief:game:${id}`)), [false, false]);
eq('the live match keeps its card text', env.FIELD_JOURNALISM.m.get('brief:game:700004'), oldCard);

console.log(failed ? `CALLED-OFF FAILED: ${failed} of ${total} cases` : `check-called-off: ${total} of ${total} cases pass`);
process.exit(failed ? 1 : 0);
