#!/usr/bin/env node
// THE WHOLE FILL, RUN. scripts/targeted-odds-fill.mjs is module-top-level code that talks to D1 and the vendor, so nothing could execute it without spending
// credits: scripts/check-dead-pairs.mjs tests the functions it calls and PINS the lines that call them as text, and the only run of the loop body was
// `--apply` itself. A line there that throws (a name that is not defined, a function that is not there) would first show after the vendor had answered and
// the credits were gone. This runs the REAL script, with `--apply`, in a child process whose `fetch` is replaced before the script loads:
//
//   - the relay's `/d1/execute` is answered from an in-memory SQLite, which runs the script's own statements (CREATE, ALTER, SELECT, INSERT OR REPLACE);
//   - the vendor's historical endpoint is answered from the committed AFL fixtures, which are the two payloads the 2026-12-10 probe measured: asked for noon
//     it lists one in-play game with no h2h market, asked for 00:00Z it lists all three games with h2h from two books (outbox/afl-probe-2026-12-10.json);
//   - every other URL is refused, so the run cannot reach anything real, and no credit can be spent.
//
// The script itself is not changed to make this possible: the seam is `--import`, not an environment variable that a real run could set by accident.
//
// WHAT IT PINS (the dead-pairs check cannot see any of it): the hour that is ASKED (the vendor URL), the hour that is RECORDED (the ledger row's params_fp), the
// games that are PRICED at that hour, and the words of the plan, the result lines and the closing line, for an AFL pair and a pair of a sport the table does not
// name, in the same run. A dry run of a ledger holding noon rows re-opens the AFL pair and keeps the other sport's dead pair out.
//
// Usage: node scripts/check-fill-run.mjs [path-to-fill]   (scripts/mutate-dead-pairs.mjs runs it on the copy it has mutated)
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const FILL = path.resolve(process.argv[2] || path.join(HERE, 'targeted-odds-fill.mjs'));

const MIDNIGHT = JSON.parse(readFileSync(path.join(ROOT, 'outbox/fixture-afl-2026-05-16-at0000.json'), 'utf8'));
const NOON = JSON.parse(readFileSync(path.join(ROOT, 'outbox/fixture-afl-2026-05-16.json'), 'utf8'));

// The fixtures keep each vendor event as a summary (names, kickoff, and how many bookmakers carried h2h). The stub gives each of those bookmakers a price, which is
// a test input and not a claim about a price: the check is about which games are listed and priced, not about their value.
const events = (f) => f.vendor.map((v) => ({
  id: v.id, home_team: v.home_team, away_team: v.away_team, commence_time: v.commence_time,
  bookmakers: Array.from({ length: v.h2h_books || 0 }, (_, i) => ({
    key: `book${i + 1}`, markets: [{ key: 'h2h', outcomes: [{ name: v.home_team, price: 1.8 }, { name: v.away_team, price: 2.05 }] }] })),
}));
const NFL_EVENTS = [
  { id: 'n1', home_team: 'Kansas City Chiefs', away_team: 'Baltimore Ravens', commence_time: '2026-09-13T17:00:00Z',
    bookmakers: [{ key: 'book1', markets: [{ key: 'h2h', outcomes: [{ name: 'Kansas City Chiefs', price: 1.7 }, { name: 'Baltimore Ravens', price: 2.2 }] }] }] },
  { id: 'n2', home_team: 'Buffalo Bills', away_team: 'New York Jets', commence_time: '2026-09-13T20:25:00Z',
    bookmakers: [{ key: 'book1', markets: [{ key: 'h2h', outcomes: [{ name: 'Buffalo Bills', price: 1.5 }, { name: 'New York Jets', price: 2.6 }] }] }] },
];
// The vendor, as it answered: the request that names the sport key and the exact `date` parameter gets that payload, and any other request gets an empty snapshot,
// so a call at the wrong hour reads as the thing it is. AFL at noon is the measured defect: one in-play game, no h2h.
const VENDOR = [
  { key: 'aussierules_afl', date: '2026-05-16T00:00:00Z', body: { timestamp: MIDNIGHT.snapshot_timestamp, data: events(MIDNIGHT) } },
  { key: 'aussierules_afl', date: '2026-05-16T12:00:00Z', body: { timestamp: NOON.snapshot_timestamp, data: events(NOON) } },
  { key: 'americanfootball_nfl', date: '2026-09-13T12:00:00Z', body: { timestamp: '2026-09-13T11:55:00Z', data: NFL_EVENTS } },
];

const DDL = [
  `CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT, date TEXT, home TEXT, away TEXT, start_time TEXT, opening_odds REAL)`,
  `CREATE TABLE odds_history (id TEXT PRIMARY KEY, game_id TEXT, sport TEXT, date TEXT, home_team TEXT, away_team TEXT, commence_time TEXT,
     home_ml REAL, away_ml REAL, draw_ml REAL, bookmaker TEXT, snapshot_time TEXT, snapshot_type TEXT)`,
];
const game = (id, sport, date, home, away) => ({ id, sport, date, home, away });
const AFL_GAMES = MIDNIGHT.archive.map((g) => game(g.id, 'AFL', '2026-05-16', g.home, g.away));
const NFL_GAMES = [game('NFL_2026-09-13_chiefs_ravens', 'NFL', '2026-09-13', 'Kansas City Chiefs', 'Baltimore Ravens'),
                   game('NFL_2026-09-13_bills_jets', 'NFL', '2026-09-13', 'Buffalo Bills', 'New York Jets')];

// The stub, written to a temp directory and loaded into the child by --import. It is plain text here so the child needs nothing from this file.
const PRELOAD = String.raw`
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync } from 'node:fs';
const cfg = JSON.parse(readFileSync(process.env.STUB_CONFIG, 'utf8'));
const db = new DatabaseSync(':memory:');
for (const sql of cfg.ddl) db.exec(sql);
const ins = db.prepare('INSERT INTO regular_season_games (id, sport, date, home, away, start_time, opening_odds) VALUES (?,?,?,?,?,NULL,NULL)');
for (const g of cfg.games) ins.run(g.id, g.sport, g.date, g.home, g.away);
const asked = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.endsWith('/d1/execute')) {
    const { sql, params = [] } = JSON.parse(init.body);
    try {
      const stmt = db.prepare(sql);
      const rows = /^\s*SELECT\b/i.test(sql) ? stmt.all(...params) : (stmt.run(...params), []);
      return new Response(JSON.stringify({ success: true, results: rows }), { status: 200 });
    } catch (e) {
      return new Response(JSON.stringify({ success: false, error: 'D1_ERROR: ' + e.message + ': SQLITE_ERROR' }), { status: 500 });
    }
  }
  if (u.startsWith('https://api.the-odds-api.com/v4/historical/sports/')) {
    asked.push(u);
    const key = /sports\/([^/]+)\/odds/.exec(u)[1];
    const date = (/[?&]date=([^&]+)/.exec(u) || [])[1];
    const hit = cfg.vendor.find((v) => v.key === key && v.date === date);
    return new Response(JSON.stringify(hit ? hit.body : { timestamp: date, data: [] }), { status: 200 });
  }
  throw new Error('the stub refuses ' + u);
};
process.on('exit', () => {
  const dump = {};
  for (const t of ['odds_history', 'odds_fill_dead_pairs', 'odds_fill_spend']) {
    try { dump[t] = db.prepare('SELECT * FROM ' + t).all(); } catch (e) { dump[t] = null; }
  }
  writeFileSync(process.env.STUB_DUMP, JSON.stringify({ asked, dump }));
});
`;

// One run of the real fill. `ledger` rows are inserted after the script creates the table itself, which is how a ledger that already holds rows looks to it:
// the stub applies them from the preload's own SQL, so they are written as plain INSERTs before the run by creating the table with the script's own columns.
function run({ args, games, ledger = [] }) {
  const dir = mkdtempSync(path.join(tmpdir(), 'fill-run-'));
  const cfg = {
    ddl: [...DDL, ...(ledger.length ? [LEDGER_DDL, ...ledger.map(ledgerInsert)] : [])],
    games, vendor: VENDOR,
  };
  writeFileSync(path.join(dir, 'stub.mjs'), PRELOAD);
  writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(path.join(dir, 'stub.mjs')).href, FILL, ...args], {
    cwd: ROOT, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, RELAY_BASE: 'http://stub.invalid', RELAY_SHARED_SECRET: 'stub', ODDS_API_KEY: 'stub-key',
           STUB_CONFIG: path.join(dir, 'config.json'), STUB_DUMP: path.join(dir, 'dump.json') },
  });
  let dump = null;
  try { dump = JSON.parse(readFileSync(path.join(dir, 'dump.json'), 'utf8')); } catch (_) { /* reported by the assertions */ }
  rmSync(dir, { recursive: true, force: true });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}`, asked: dump ? dump.asked : null, dump: dump ? dump.dump : null };
}

// The ledger table as the script's own CREATE makes it, so rows seeded here carry every column the script reads.
const LEDGER_DDL = `CREATE TABLE odds_fill_dead_pairs (
  sport TEXT NOT NULL, date TEXT NOT NULL, klass TEXT NOT NULL,
  events INTEGER, in_window INTEGER, priced INTEGER, wanted INTEGER,
  params_fp TEXT NOT NULL, matcher_fp TEXT NOT NULL,
  credits_spent INTEGER, measured_at TEXT NOT NULL,
  no_market INTEGER, window_fp TEXT,
  PRIMARY KEY (sport, date))`;
const ledgerInsert = (r) => `INSERT INTO odds_fill_dead_pairs (sport, date, klass, events, in_window, priced, wanted, params_fp, matcher_fp, credits_spent, measured_at, no_market, window_fp)
  VALUES ('${r.sport}', '${r.date}', '${r.klass}', 1, 1, 0, ${r.wanted}, '${r.params_fp}', 'oldmatcher', 20, '2026-12-05T00:00:00Z', 0, NULL)`;

let bad = 0, n = 0;
const eq = (label, got, want) => { n++;
  if (JSON.stringify(got) === JSON.stringify(want)) console.log(`ok    ${label}`);
  else { bad++; console.log(`FAIL  ${label}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`); } };
const has = (label, text, re) => eq(label, re.test(text), true);
const lacks = (label, text, re) => eq(label, re.test(text), false);
const NOON_SHAPE = 'us|h2h,totals|12', MIDNIGHT_SHAPE = 'us|h2h,totals|00';

// ── 1. THE BUY: an AFL pair and an NFL pair in one --apply run ───────────────
const A = run({ args: ['--apply', '--max-pairs=0'], games: [...AFL_GAMES, ...NFL_GAMES] });
eq('1. the run ends normally, and wrote its dump (so the script ran to its end)', [A.code, A.dump !== null], [0, true]);
eq('the vendor was asked twice, and asked for AFL at 00:00Z and for NFL at noon',
  (A.asked || []).map((u) => `${/sports\/([^/]+)\/odds/.exec(u)[1]} ${/[?&]date=([^&]+)/.exec(u)[1]}`),
  ['aussierules_afl 2026-05-16T00:00:00Z', 'americanfootball_nfl 2026-09-13T12:00:00Z']);
const ledgerA = Object.fromEntries(((A.dump || {}).odds_fill_dead_pairs || []).map((r) => [r.sport, r]));
eq('the AFL row records the shape that was ASKED (00:00Z), the other sport the default', [ledgerA.afl?.params_fp, ledgerA.nfl?.params_fp], [MIDNIGHT_SHAPE, NOON_SHAPE]);
eq('the AFL pair priced all three games at 00:00Z, and its row says so', [ledgerA.afl?.priced, ledgerA.afl?.wanted, ledgerA.afl?.klass], [3, 3, 'complete']);
eq('the NFL pair priced both of its games', [ledgerA.nfl?.priced, ledgerA.nfl?.wanted, ledgerA.nfl?.klass], [2, 2, 'complete']);
eq('five games were written to odds_history, three of them AFL',
  [((A.dump || {}).odds_history || []).length, ((A.dump || {}).odds_history || []).filter((r) => /^AFL_/.test(r.game_id)).length], [5, 3]);
eq('two billed calls were recorded in the spend log, 20 credits each',
  (((A.dump || {}).odds_fill_spend || [])).map((r) => `${r.sport} ${r.credits}`).sort(), ['afl 20', 'nfl 20']);
has('the log says which hours the run asked for, once, at the top', A.out, /^query hour \(UTC\): afl 00:00; every other sport 12:00$/m);
has('the plan names the AFL pair\'s hour', A.out, /2026-05-16  afl\s+3 game\(s\)  \(asked at 00:00Z\)/);
has('...and says nothing of the NFL pair\'s, which is asked at the default', A.out, /2026-09-13  nfl\s+2 game\(s\)\n/);
has('the AFL result line names its hour', A.out, /3\/3 priced, 0 no h2h -> complete  \(asked at 00:00Z\)/);
has('...and the NFL result line does not', A.out, /2\/2 priced, 0 no h2h -> complete\n/);
has('the closing line names both shapes this run wrote', A.out, /\(params us\|h2h,totals\|00 and us\|h2h,totals\|12, matcher /);
has('the spend balances, as before', A.out, /spend rows recorded : 2 \(40 credits\)   = credits spent \(balances\)/);

// ── 2. THE DEFECT, AS MEASURED: the same pair asked at noon ──────────────────
// Not a run of the fill: the stub's own answer for AFL at noon, so the number the check protects is on the page. One in-play game, listed with no h2h market.
const noonEvents = NOON.vendor.filter((v) => v.commence_time.startsWith('2026-05-16'));
eq('at noon the vendor lists one game of the date, and it has no h2h (the 1 of 3 the probe measured, which is why the hour moved)',
  [noonEvents.length, events(NOON).filter((e) => e.commence_time.startsWith('2026-05-16'))[0].bookmakers.length], [1, 0]);

// ── 3. THE RE-OPENING, from a ledger that holds the noon rows of today ───────
// An AFL pair and an NFL pair, both vendor-exhausted at noon, plus an AFL pair with no row at all. Dry run: nothing is bought.
const OLD_AFL = game('AFL_2026-05-09_x_y', 'AFL', '2026-05-09', 'Geelong', 'Sydney');
const OLD_NFL = game('NFL_2026-08-13_x_y', 'NFL', '2026-08-13', 'Green Bay Packers', 'Chicago Bears');
const D = run({ args: [], games: [OLD_AFL, OLD_NFL, ...AFL_GAMES],
  ledger: [{ sport: 'afl', date: '2026-05-09', klass: 'vendor-exhausted', wanted: 1, params_fp: NOON_SHAPE },
           { sport: 'nfl', date: '2026-08-13', klass: 'vendor-exhausted', wanted: 1, params_fp: NOON_SHAPE }] });
eq('3. the dry run ends normally, asks the vendor for nothing and writes no billed call', [D.code, (D.asked || []).length, ((D.dump || {}).odds_fill_spend || []).length], [0, 0, 0]);
has('the AFL pair whose row was measured at noon is back in the plan, asked at 00:00Z', D.out, /2026-05-09  afl\s+1 game\(s\)  \(asked at 00:00Z\)/);
has('...and so is the AFL pair that never had a row', D.out, /2026-05-16  afl\s+3 game\(s\)  \(asked at 00:00Z\)/);
has('the NFL pair whose row was measured at noon is still skipped as known-dead', D.out, /pairs skipped as known-dead\s+: 1 \(20 credits not spent\)\n\s+2026-08-13  nfl\s+vendor-exhausted/);
has('...and the plan is the two AFL pairs and nothing else', D.out, /plan: 2 pair\(s\) = 40 credits/);
lacks('...with no AFL pair among the skipped', D.out, /\n\s+\d{4}-\d{2}-\d{2}  afl\s+(?:vendor-exhausted|none-in-window|no-market)/);
eq('the ledger the run left is the ledger it was given: a dry run records no outcome', (((D.dump || {}).odds_fill_dead_pairs) || []).map((r) => `${r.sport} ${r.date} ${r.params_fp}`).sort(),
  [`afl 2026-05-09 ${NOON_SHAPE}`, `nfl 2026-08-13 ${NOON_SHAPE}`]);

console.log(`\n${n - bad} of ${n} passed.`);
console.log('COVERAGE: the real scripts/targeted-odds-fill.mjs, run with --apply in a child process, against an in-memory SQLite that answers its D1 statements and the two AFL');
console.log('fixtures that answer its vendor call: 2 pairs bought (AFL at 00:00Z, NFL at noon) and 1 dry run over a ledger of noon rows. It does NOT reach the real relay, the real vendor,');
console.log('the real D1 (a dispatched dry run reads that), or any AFL date but 2026-05-16; no credit is spent and the script cannot reach a real host.');
process.exit(bad ? 1 : 0);
