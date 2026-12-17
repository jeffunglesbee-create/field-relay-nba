#!/usr/bin/env node
/**
 * GET /archive/drama-missing?limit=N&sport=A,B lists only the NULL-final rows whose sport label is one of the labels named.
 * docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md, "Rulings of 2026-12-17" (the owner's 2b), item 1; the need is
 * D-1 and D-2 of jubilant-bassoon docs/CC-CMD-2026-07-02-drama-backfill-client.md (addendum of 2026-12-04).
 *
 * WHY. The route lists the newest 20 rows with drama_peak NULL and a final score, of EVERY sport. The client's backfill can rebuild two kinds
 * of game (MLB and soccer) and asks for 20 rows: it sends the rest (NBA, NHL, golf) to the soccer summary path, which answers 404 or 400
 * (Layer 3 F03/F10 name those URLs), and the 20-row cap is spent on rows nothing there can clear. `?sport=` narrows the rows in SQL, before
 * the cap, so the cap is spent on rows the caller can use. A filter in the client over the unfiltered list would leave the cap spent.
 *
 * THE CONTRACT THIS PINS (CONTRACTS.md, "GET /archive/drama-missing"):
 *   - no `sport`: the request, its SQL (up to whitespace), its binding and its answer are what they were. The runner, the live probe and the
 *     client's present text send none, and none of them may notice this change.
 *   - `sport` is one comma-separated list of EXACT `regular_season_games.sport` labels: case-sensitive, no trimming, at most 40 labels of at
 *     most 64 characters each, bound as parameters (never written into the SQL).
 *   - an empty parameter, an empty element, an element with leading or trailing whitespace, too many labels, too long a label, or `sport`
 *     given twice answers 400 `{ok:false,error}` BEFORE any D1 call: there is no fallback to "all", and no silent use of the first of two.
 *   - a well-formed label that matches no row is not an error: 200 with `games: []`.
 *   - the `limit` handling, the 20-row cap, the order (`date DESC`), the row shape, the one `'drama-missing'` D1 call site and the 503 of
 *     a failed read (CONTRACTS.md, "A failed D1 read is a 503") are unchanged.
 *
 * THIS RUNS THE ROUTE: the real src/index.js default export over a node:sqlite D1 holding NULL-final rows of eleven sports, rows that must
 * NOT be listed (a row with a score, a row with no score, a row not scored), decoys whose `league` is the other row's `sport` (a filter that
 * read the wrong column lists the wrong rows), 'WNBA' and 'wnba' (the archive holds both), and 25 filler rows of one old sport (the cap).
 * Every listed row has its own date, so the order is fully determined. Expected sets are computed from the fixture rows in JavaScript,
 * not from the route's SQL.
 *
 * INDEX_SRC points the worker elsewhere; scripts/mutate-drama-missing-sport-filter.mjs uses it.
 */
import { register } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const RealDate = Date;
const CLOCK = RealDate.parse('2026-12-18T00:00:00Z');
class PinnedDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(CLOCK); }
  static now() { return CLOCK; }
}
globalThis.Date = PinnedDate;

const INDEX = resolve(process.env.INDEX_SRC || 'src/index.js');
const worker = (await import(pathToFileURL(INDEX).href)).default;

const results = [];
const check = (name, ok, detail = '') => { results.push([name, !!ok, detail]); };

const SCHEMA = `CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT, league TEXT, date TEXT, home TEXT, away TEXT,
  home_score INTEGER, away_score INTEGER, espn_event_id TEXT, drama_peak INTEGER, drama_arc TEXT);`;

// [id, sport, league, date, home, away, home_score, away_score, espn_event_id, drama_peak]. A row is LISTED when drama_peak is NULL and
// home_score is not NULL, which is what the route's WHERE says; the expected sets below re-derive that in JavaScript.
const ROWS = [
  ['EPL_1217_a_b', 'EPL', 'Premier League', '2026-12-17', 'A', 'B', 2, 1, '700001', null],
  ['LL_1216_k_l', 'La Liga', 'LaLiga', '2026-12-16', 'K', 'L', 1, 0, '700006', null],
  ['MLB_1215_o_p', 'MLB', 'MLB', '2026-12-15', 'O', 'P', 5, 3, '401815989', null],
  ['golf_1214_event', 'golf', 'PGA Tour', '2026-12-14', 'golf', 'golf', 1, 0, 'golf_401850982', null],
  ['LL_1213_LEAGUE_EPL', 'La Liga', 'EPL', '2026-12-13', 'M', 'N', 2, 2, '700007', null],            // sport La Liga, league EPL
  ['EPL_1212_e_f_SCORED', 'EPL', 'Premier League', '2026-12-12', 'E', 'F', 3, 3, '700003', 55],       // has a drama_peak: never listed
  ['EPL_1211_LEAGUE_LL', 'EPL', 'La Liga', '2026-12-11', 'I', 'J', 1, 0, '700005', null],             // sport EPL, league La Liga
  ['EPL_1210_c_d', 'EPL', 'Premier League', '2026-12-10', 'C', 'D', 0, 0, '700002', null],            // 0-0 is a final: listed
  ['EPL_1209_g_h_NOSCORE', 'EPL', 'Premier League', '2026-12-09', 'G', 'H', null, null, '700004', null], // no final yet: never listed
  ['NBA_1208_q_r', 'NBA', 'NBA', '2026-12-08', 'Q', 'R', 110, 99, '401800001', null],
  ['UECL_1207_s_t', 'UEFA Europa Conference League', 'UEFA Conference League', '2026-12-07', 'S', 'T', 1, 0, '700008', null],
  ['UECL_1206_u_v', 'UEFA Europa Conference League', 'UEFA Conference League', '2026-12-06', 'U', 'V', 0, 2, '700009', null],
  ['EFLC_1205_w_x', 'EFL Cup', 'Carabao Cup', '2026-12-05', 'W', 'X', 3, 1, '700010', null],
  ['WNBA_1204_y_z', 'WNBA', 'WNBA', '2026-12-04', 'Y', 'Z', 80, 70, '401800002', null],
  ['wnba_1203_y_z', 'wnba', 'WNBA', '2026-12-03', 'Y', 'Z', 81, 71, '401800003', null],
  ['NBA_1202_NOTSCORED', 'NBA', 'NBA', '2026-12-02', 'S', 'U', 100, 90, '401800004', 0],             // drama_peak 0 is not NULL: never listed
];
for (let i = 1; i <= 25; i++) {
  const d = `2026-01-${String(i).padStart(2, '0')}`;
  ROWS.push([`FILL_${d}`, 'FILL', 'Filler', d, `H${i}`, `A${i}`, 1, 0, `9000${i}`, null]);
}
const R = ROWS.map(([id, sport, league, date, home, away, hs, as, ev, peak]) => ({ id, sport, league, date, home, away, hs, as, ev, peak }));
const listed = R.filter(r => r.peak === null && r.hs !== null);
const NEVER = ['EPL_1212_e_f_SCORED', 'EPL_1209_g_h_NOSCORE', 'NBA_1202_NOTSCORED'];
const newestFirst = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
/** What the route should list for these labels (null = no filter) at this limit, derived from the fixture, not from the SQL. */
const expectIds = (labels, limit) => listed.filter(r => labels === null || labels.includes(r.sport)).sort(newestFirst).slice(0, limit).map(r => r.id);

const LEGACY_SQL = 'SELECT id, sport, date, home, away, home_score, away_score, espn_event_id FROM regular_season_games WHERE drama_peak IS NULL AND home_score IS NOT NULL ORDER BY date DESC LIMIT ?';
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();

/** One request against a fresh world. `prepares` counts D1 prepare() calls; `calls` is every statement that was executed with .all(). */
async function call(path, { failAll = false, noDb = false } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(SCHEMA);
  const ins = sqlite.prepare('INSERT INTO regular_season_games (id, sport, league, date, home, away, home_score, away_score, espn_event_id, drama_peak) VALUES (?,?,?,?,?,?,?,?,?,?)');
  for (const r of R) ins.run(r.id, r.sport, r.league, r.date, r.home, r.away, r.hs, r.as, r.ev, r.peak);
  const calls = []; let prepares = 0;
  const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a),
    all: async () => {
      calls.push({ sql, args });
      if (failAll) throw new Error('D1_ERROR: boom');
      return { results: sqlite.prepare(sql).all(...args), success: true, meta: {} };
    },
    first: async () => null, run: async () => ({ success: true, results: [], meta: { changes: 0 } }) });
  const D1 = { prepare: (s) => { prepares++; return mk(s); }, batch: async () => [] };
  const kv = new Map();
  const KV = { get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [] }) };
  globalThis.fetch = async () => new Response('{}', { status: 200 });
  const env = noDb ? { FIELD_JOURNALISM: KV } : { FIELD_JOURNALISM: KV, ARCHIVE_DB: D1 };
  const w = console.warn, l = console.log, e = console.error;
  console.warn = console.log = console.error = () => {};
  try {
    const res = await worker.fetch(new Request(`https://x.test${path}`), env, { waitUntil() {} });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (parseError) { body = { unparseable: String(parseError.message) }; }
    return { status: res.status, cors: res.headers.get('access-control-allow-origin'), type: res.headers.get('content-type'), body, text, calls, prepares };
  } finally { console.warn = w; console.log = l; console.error = e; }
}
const ids = (r) => (Array.isArray(r.body?.games) ? r.body.games.map(g => g.id) : null);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const enc = (labels) => labels.map(encodeURIComponent).join(',');
const ROW_KEYS = ['id', 'sport', 'date', 'home', 'away', 'home_score', 'away_score', 'espn_event_id'];
const sqlOf = (r) => (r.calls[0] ? `${norm(r.calls[0].sql)} ${JSON.stringify(r.calls[0].args)}` : 'no call');

// ── fixture sanity: every expected set below is a strict part of a larger set, or the assertions would prove nothing ──
check('fixture: 38 of the 41 rows are listed (NULL drama_peak and a final score), the three named NEVER rows are not',
  R.length === 41 && listed.length === 38 && NEVER.every(id => !listed.some(r => r.id === id)), `${listed.length} listed of ${R.length}`);
check('fixture: every listed row has its own date, so the order the route must return is fully determined',
  new Set(listed.map(r => r.date)).size === listed.length);
// Every [labels, limit] the B scenarios send. A scenario whose expected rows equal what the route lists with no filter would pass on a
// route that ignores `sport`; it was found (B8, first draft) by running this check against the route before the filter existed.
const FILTERED = [
  [['EPL'], 20], [['EPL', 'La Liga'], 20], [['UEFA Europa Conference League'], 20], [['La Liga', 'MLB', 'UEFA Europa Conference League', 'EFL Cup'], 4],
  [['EFL Cup'], 1], [['FILL'], 20], [['FILL'], 3], [['FILL'], 5], [['WNBA'], 20], [['epl'], 20], [['Rugby League'], 20], [['EPL', 'EPL'], 20],
  [['NBA', 'MLB', 'golf', 'EFL Cup', 'WNBA', 'wnba', 'UEFA Europa Conference League', 'La Liga'], 20],
];
check('fixture: for every filtered scenario the expected rows differ from what the route lists with no filter at the same limit (so a route that ignores `sport` cannot pass it)',
  FILTERED.every(([labels, limit]) => !same(expectIds(labels, limit), expectIds(null, limit))),
  FILTERED.filter(([labels, limit]) => same(expectIds(labels, limit), expectIds(null, limit))).map(x => JSON.stringify(x)).join(' '));

// ── A. No `sport`: the request is what it was ──
{
  const r = await call('/archive/drama-missing?limit=5');
  check('A1 no sport, limit=5: 200 {ok:true, games:[the 5 newest listed rows]}', r.status === 200 && r.body?.ok === true && same(ids(r), expectIds(null, 5)), `${r.status} ${JSON.stringify(ids(r))}`);
  check('A2 ...each game has exactly the eight fields the route has always sent', (r.body?.games || []).length === 5 && r.body.games.every(g => same(Object.keys(g), ROW_KEYS)));
  check('A3 ...the answer has exactly the keys ok and games', same(Object.keys(r.body || {}), ['ok', 'games']));
  check('A4 ...one D1 statement, and its SQL is the old statement up to whitespace, bound with the limit alone',
    r.calls.length === 1 && r.prepares === 1 && norm(r.calls[0].sql) === LEGACY_SQL && same(r.calls[0].args, [5]), sqlOf(r));
  check('A5 ...CORS and JSON headers as before', r.cors === '*' && /application\/json/.test(r.type || ''));
  const d = await call('/archive/drama-missing');
  check('A6 no limit: the default of 5, the same 5', same(ids(d), expectIds(null, 5)), JSON.stringify(ids(d)));
  const z = await call('/archive/drama-missing?limit=0');
  check('A7 limit=0 is the default, as before (parseInt gives 0, and 0 falls to 5)', same(ids(z), expectIds(null, 5)), JSON.stringify(ids(z)));
  const c = await call('/archive/drama-missing?limit=50');
  check('A8 limit=50: the cap of 20 holds (the fixture lists 38 rows)', (ids(c) || []).length === 20 && same(ids(c), expectIds(null, 20)), String((ids(c) || []).length));
  const wide = ids(await call('/archive/drama-missing?limit=20')) || [];
  const dates = wide.map(id => R.find(x => x.id === id).date);
  check('A9 the order is date DESC (20 rows, strictly descending)', dates.length === 20 && dates.every((x, i) => i === 0 || dates[i - 1] > x), dates.join(' '));
  check('A10 none of the three NEVER rows is listed, though each is newer than the 20th row listed', NEVER.every(id => !wide.includes(id)) && NEVER.every(id => R.find(x => x.id === id).date > dates[19]));
}

// ── B. `sport` names the rows ──
{
  const r = await call('/archive/drama-missing?limit=20&sport=EPL');
  check('B1 sport=EPL: exactly the 3 EPL rows that are listed (the EPL rows with a drama_peak and with no score stay out)',
    r.status === 200 && same(ids(r), expectIds(['EPL'], 20)) && expectIds(['EPL'], 20).length === 3, `${r.status} ${JSON.stringify(ids(r))}`);
  check('B2 ...the column read is `sport`: the La Liga row whose league says EPL is out, the EPL row whose league says La Liga is in',
    !(ids(r) || []).includes('LL_1213_LEAGUE_EPL') && (ids(r) || []).includes('EPL_1211_LEAGUE_LL'));
  check('B3 ...the answer keeps its keys and its row shape', same(Object.keys(r.body || {}), ['ok', 'games']) && (r.body?.games || []).length === 3 && r.body.games.every(g => same(Object.keys(g), ROW_KEYS)));
  check('B4 ...the SQL is the old statement plus ONE clause `AND sport IN (?)`, and the label is a bound parameter, not text in the statement',
    r.calls.length === 1 && norm(r.calls[0].sql).replace(/ AND sport IN \(\?\)/, '') === LEGACY_SQL && same(r.calls[0].args, ['EPL', 20]) && !/EPL/.test(r.calls[0].sql), sqlOf(r));

  const two = ['EPL', 'La Liga'];
  const t = await call(`/archive/drama-missing?limit=20&sport=${enc(two)}`);
  check('B5 sport=EPL,La Liga (a label with a space, percent-encoded): the union of both sports, newest first',
    t.status === 200 && same(ids(t), expectIds(two, 20)) && (ids(t) || []).length === 5, `${t.status} ${JSON.stringify(ids(t))}`);
  check('B6 ...two placeholders, in the order the labels were written, then the limit',
    t.calls.length === 1 && norm(t.calls[0].sql).replace(/ AND sport IN \(\?, ?\?\)/, '') === LEGACY_SQL && same(t.calls[0].args, ['EPL', 'La Liga', 20]), sqlOf(t));
  const plus = await call('/archive/drama-missing?limit=20&sport=UEFA+Europa+Conference+League');
  check('B7 a "+" in the query is a space, so the long label reads as itself: both Conference League rows and nothing else',
    plus.status === 200 && same(ids(plus), ['UECL_1207_s_t', 'UECL_1206_u_v']), JSON.stringify(ids(plus)));

  const four = ['La Liga', 'MLB', 'UEFA Europa Conference League', 'EFL Cup'];
  const f = await call(`/archive/drama-missing?limit=4&sport=${enc(four)}`);
  check('B8 four sports with limit=4: the four newest of the union (the unfiltered four are other rows)',
    f.status === 200 && same(ids(f), expectIds(four, 4)) && (ids(f) || []).length === 4, JSON.stringify(ids(f)));
  const oldest = await call('/archive/drama-missing?limit=1&sport=EFL%20Cup');
  check('B9 sport=EFL Cup&limit=1 lists the EFL Cup row, though 8 newer rows of other sports exist: the cap is applied AFTER the filter, which is the point of it',
    same(ids(oldest), ['EFLC_1205_w_x']) && same(ids(await call('/archive/drama-missing?limit=1')), ['EPL_1217_a_b']), JSON.stringify(ids(oldest)));
  const fl = await call('/archive/drama-missing?limit=50&sport=FILL');
  check('B10 sport=FILL&limit=50: 20 rows, the cap of 20 still holds with a filter (25 FILL rows are listed)', (ids(fl) || []).length === 20 && same(ids(fl), expectIds(['FILL'], 20)), String((ids(fl) || []).length));
  const f3 = await call('/archive/drama-missing?limit=3&sport=FILL');
  check('B11 sport=FILL&limit=3: the three newest FILL rows', same(ids(f3), expectIds(['FILL'], 3)) && (ids(f3) || []).length === 3, JSON.stringify(ids(f3)));
  const fd = await call('/archive/drama-missing?sport=FILL');
  check('B12 sport=FILL with no limit: the default of 5', same(ids(fd), expectIds(['FILL'], 5)) && (ids(fd) || []).length === 5, JSON.stringify(ids(fd)));

  const wn = await call('/archive/drama-missing?limit=20&sport=WNBA');
  check('B13 sport=WNBA is exact: the row labelled wnba (the archive holds both) is not listed', same(ids(wn), ['WNBA_1204_y_z']), JSON.stringify(ids(wn)));
  const lc = await call('/archive/drama-missing?limit=20&sport=epl');
  check('B14 sport=epl matches nothing (case-sensitive: the label is EPL): 200 and games []', lc.status === 200 && lc.body?.ok === true && same(lc.body?.games, []), `${lc.status} ${lc.text.slice(0, 80)}`);
  const un = await call('/archive/drama-missing?limit=20&sport=Rugby%20League');
  check('B15 a well-formed label no row carries is not an error: 200, ok:true and games []', un.status === 200 && un.body?.ok === true && same(un.body?.games, []));
  const inj = await call(`/archive/drama-missing?limit=20&sport=${encodeURIComponent("x' OR 1=1 --")}`);
  check('B16 a label with SQL in it is only a label: 200, no rows, the statement carries no quote',
    inj.status === 200 && same(inj.body?.games, []) && inj.calls.length === 1 && !/'/.test(inj.calls[0].sql) && same(inj.calls[0].args, ["x' OR 1=1 --", 20]), `${inj.status} ${JSON.stringify(inj.body)}`);
  const dup = await call('/archive/drama-missing?limit=20&sport=EPL,EPL');
  check('B17 a label named twice lists each row once', same(ids(dup), expectIds(['EPL'], 20)), JSON.stringify(ids(dup)));
  const eight = ['NBA', 'MLB', 'golf', 'EFL Cup', 'WNBA', 'wnba', 'UEFA Europa Conference League', 'La Liga'];
  const e8 = await call(`/archive/drama-missing?limit=20&sport=${enc(eight)}`);
  check('B18 eight labels at once: exactly the 10 listed rows of those sports', same(ids(e8), expectIds(eight, 20)) && (ids(e8) || []).length === 10, JSON.stringify(ids(e8)));
}

// ── C. A `sport` that is not one list of exact labels is refused, and nothing is read ──
{
  const refused = async (label, qs) => {
    const r = await call(`/archive/drama-missing?limit=20${qs}`);
    check(`C ${label}: 400 {ok:false, error naming ?sport=}, CORS and JSON headers, and no D1 call at all`,
      r.status === 400 && r.body?.ok === false && /\?sport=/.test(r.body?.error || '') && !('games' in (r.body || {})) && r.cors === '*' && /application\/json/.test(r.type || '') && r.prepares === 0 && r.calls.length === 0,
      `${r.status} ${r.text.slice(0, 100)} prepares=${r.prepares}`);
  };
  await refused('an empty ?sport=', '&sport=');
  await refused('a lone comma', '&sport=,');
  await refused('a trailing comma', '&sport=EPL,');
  await refused('a leading comma', '&sport=,EPL');
  await refused('an empty element in the middle', '&sport=EPL,,MLB');
  await refused('a leading space', '&sport=%20EPL');
  await refused('a trailing space', '&sport=EPL%20');
  await refused('a space after the comma', '&sport=EPL,%20MLB');
  await refused('a tab', '&sport=%09EPL');
  await refused('a no-break space', '&sport=%C2%A0EPL');
  await refused('41 labels', `&sport=${Array.from({ length: 41 }, (_, i) => 'L' + i).join(',')}`);
  await refused('a label of 65 characters', `&sport=${'x'.repeat(65)}`);
  await refused('sport given twice (no silent use of the first)', '&sport=EPL&sport=MLB');
  await refused('sport given twice, the second empty', '&sport=EPL&sport=');
  const forty = await call(`/archive/drama-missing?limit=20&sport=${Array.from({ length: 40 }, (_, i) => 'L' + i).join(',')}`);
  check('C 40 labels is the largest list: 200, no rows, one D1 call with 41 bound values', forty.status === 200 && same(forty.body?.games, []) && forty.calls.length === 1 && forty.calls[0].args.length === 41, `${forty.status} ${forty.calls[0] ? forty.calls[0].args.length : 'no call'}`);
  const long = await call(`/archive/drama-missing?limit=20&sport=${'x'.repeat(64)}`);
  check('C a label of 64 characters is the longest: 200, no rows, one D1 call', long.status === 200 && same(long.body?.games, []) && long.calls.length === 1, `${long.status}`);
}

// ── D. A failed read is still a 503, with and without a filter; an unbound database is still a 503 ──
{
  for (const qs of ['', '&sport=EPL']) {
    const r = await call(`/archive/drama-missing?limit=5${qs}`, { failAll: true });
    check(`D1 a D1 failure${qs ? ' with a filter' : ''}: 503 {ok:false, error:'query_failed', detail naming drama-missing}, never a 200 with no rows`,
      r.status === 503 && r.body?.ok === false && r.body?.error === 'query_failed' && /^drama-missing: /.test(r.body?.detail || '') && !('games' in (r.body || {})), `${r.status} ${r.text.slice(0, 120)}`);
  }
  const nb = await call('/archive/drama-missing?limit=5&sport=EPL', { noDb: true });
  check('D2 no ARCHIVE_DB binding: 503 {ok:false, error:"ARCHIVE_DB not bound"} (unchanged)', nb.status === 503 && nb.body?.ok === false && nb.body?.error === 'ARCHIVE_DB not bound', `${nb.status} ${nb.text.slice(0, 80)}`);
}

// ── E. The text the other checks read: one handler, one labelled D1 call site, `limit` read as it was ──
{
  const src = readFileSync(INDEX, 'utf8');
  const sites = (src.match(/d1AllOrError\([A-Za-z_$][\w$]*, 'drama-missing'\)/g) || []).length;
  check('E1 exactly one D1 call is labelled drama-missing (scripts/check-d1-failure-distinguishable.mjs reads that call; a second site would be a second read of the queue)', sites === 1, String(sites));
  const head = "pathname === '/archive/drama-missing' && request.method === 'GET'";
  const from = src.indexOf(head);
  const to = src.indexOf('// GET /archive/score-missing', from);
  check('E2 one GET handler for /archive/drama-missing, and `limit` is still read inside it by the old line (the route after it is where the handler ends)',
    src.split(head).length === 2 && from > -1 && to > from && src.slice(from, to).includes("const limit = Math.min(20, parseInt(url.searchParams.get('limit')) || 5);"),
    `handler at ${from}, next route at ${to}`);
}

let failed = 0;
for (const [name, ok, detail] of results) {
  if (!ok) { failed++; console.log(`FAIL  ${name}${detail ? '  [' + detail + ']' : ''}`); }
}
console.log(`${results.length - failed} of ${results.length} passed.`);
process.exit(failed ? 1 : 0);
