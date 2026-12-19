#!/usr/bin/env node
// GET /quality/live-checks (CC-CMD-2026-12-19-sport-vocabulary-ledger, field-laboratory, task 3) does what it says and only that.
//
// WHAT IT IS. A read-only route over `live_check_records` (ask A1's insert-only record, src/live-refusal.js): the rows,
// and under the SAME filter the counts by sport, by outcome and by the verdict that fired first, so a rate is always
// printed beside its denominator (CLAUDE.md Rule 91). Until this route existed the table could be read only with SQL on
// ARCHIVE_DB. Its consumer is field-laboratory's daily per-label record, which needs the counts per sport label.
//
// WHAT THIS CHECKS, by running the code and not by reading it (Rule 89):
//  1. THE READ, on a real SQL engine (node:sqlite) behind a D1-shaped adapter, over rows written by the SHIPPED writer
//     (writeLiveCheckRecord): the counts, by_sport and the first-verdict split, each recomputed here from the raw rows by
//     an independent pass and compared; the filters (date, sport, outcome, all three), the denominator moving with each,
//     paging (limit, offset, hasMore, the cap of 200 on a table of 205 rows), the 400s, a database never written, a row's
//     parsed arrays and its texts (kept on a hit, NULL on a clean row), and that a read changes no row.
//  2. UNCLASSIFIED IS "ALL OF THEM", NOT "NONE" (the 2026-08-29 lesson). A row with no sport label is counted: it is a
//     by_sport entry with `sport: null` and it is inside every total. Dropping it would make the per-label counts sum
//     to less than the day's checks.
//  3. THE ROUTE, EXECUTED: the `if (pathname === '/quality/live-checks' ...)` block is cut out of src/index.js and run
//     with stubs: 200 with the module's body and CORS, 400 passed through, ARCHIVE_DB unbound 503, a failed D1 read 503
//     `query_failed` (Rule 99, never an empty success), POST and other paths fall through.
//  4. INSERT-ONLY AND THE ONE OWNER: the module writes with one INSERT and nothing else writes, no other src file names
//     the table, and index.js does not name it (the module owns the SQL).
//
// COVERAGE, printed with the result (Rule 91): the rows of the check's own databases and the route cases. NOT covered,
// said here: the production table's contents (this runs on a copy of its schema in node:sqlite, whose COLLATE and NULL
// ordering match D1's SQLite but which is not D1), the deployed route (nothing here calls the Worker), and the cost of
// a read with no date on a large table (the daily consumer always sends one).
//
// Flags (used by scripts/mutate-live-checks-feed.mjs, which runs this against broken copies):
//   --src <dir>  directory holding live-refusal.js and index.js (default src)   --fail-fast
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const FAIL_FAST = argv.includes('--fail-fast');
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(flag('--src') || path.join(here, '..', 'src'));
const REAL_SRC = path.join(here, '..', 'src');

let total = 0, failed = 0;
const ok = (name, cond, detail = '') => {
  total++;
  if (cond) { console.log(`  ok   ${name}`); return; }
  failed++; console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`);
  if (FAIL_FAST) { console.log(`\n${failed} of ${total} assertions FAILED`); process.exit(1); }
};
const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
const canon = v => JSON.stringify(sortKeys(v));
const eq = (name, got, want) => ok(name, canon(got) === canon(want), `got  ${canon(got)}\n       want ${canon(want)}`);

const LC = await import(pathToFileURL(path.join(SRC, 'live-refusal.js')).href);
const indexText = readFileSync(path.join(SRC, 'index.js'), 'utf8');
const lcText = readFileSync(path.join(SRC, 'live-refusal.js'), 'utf8');

// ── the database: a D1-shaped adapter over node:sqlite ───────────────────────────────────────────────
const d1 = () => {
  const db = new DatabaseSync(':memory:');
  const wrap = (sql, args = []) => ({
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    all: async () => ({ results: db.prepare(sql).all(...args).map(r => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
  });
  return { db, prepare: sql => ({ ...wrap(sql), bind: (...args) => wrap(sql, args) }) };
};

// ── 1. the read, over rows the shipped writer wrote ──────────────────────────────────────────────────
console.log('live-checks feed: the read, the route and the table, run');
console.log('\n[1] the read on a real SQL engine');
const CLEAN_A = { first: [], final: [], verdict: 'agrees', banned: [], retried: false, refused: false, accepted_retry: false, candidate: null, draft: 'D0' };
const CLEAN_N = { ...CLEAN_A, verdict: 'no-clear-reading' };
const ACC_CALLS = { first: ['calls-a-live-game-final'], final: [], verdict: 'calls-a-live-game-final', banned: [], retried: true, refused: false, accepted_retry: true, candidate: 'C1', draft: 'D1' };
const ACC_CONTRA = { first: ['contradicts-itself'], final: [], verdict: 'contradicts-itself', banned: ['thriller'], retried: true, refused: false, accepted_retry: true, candidate: 'C3', draft: 'D3' };
const REF_CALLS = { first: ['calls-a-live-game-final'], final: ['calls-a-live-game-final'], verdict: 'calls-a-live-game-final', banned: [], retried: true, refused: true, accepted_retry: false, candidate: 'C2', draft: 'D2' };
const REF_CONTRA = { first: ['contradicts-itself'], final: ['contradicts-itself'], verdict: 'contradicts-itself', banned: [], retried: true, refused: true, accepted_retry: false, candidate: 'C4', draft: 'D4' };
const base = { date: '2026-12-19', briefId: 'x', gameId: '1', sport: 'NHL', jobId: 'job', cycleId: 'cyc', gameHash: 'hash' };
const env = { ARCHIVE_DB: d1() };
const put = (e, over, liveCheck) => LC.writeLiveCheckRecord(e, { ...base, ...over, liveCheck });
await put(env, { briefId: 'game_live_nhl_1' }, CLEAN_A);                                                                // 1
await put(env, { briefId: 'game_live_nhl_1', cycleId: 'cyc2' }, CLEAN_N);                                               // 2 the same game, a later cycle
await put(env, { briefId: 'game_live_nhl_2', gameId: '2' }, CLEAN_N);                                                   // 3
await put(env, { briefId: 'game_live_nhl_3', gameId: '3' }, ACC_CONTRA);                                                // 4
await put(env, { briefId: 'game_live_cfb_9', gameId: '9', sport: 'CFB' }, CLEAN_N);                                     // 5
await put(env, { briefId: 'game_live_cfb_9', gameId: '9', sport: 'CFB', cycleId: 'cyc2' }, ACC_CALLS);                  // 6
await put(env, { briefId: 'game_live_efl league two_7', gameId: '7', sport: 'EFL League Two' }, REF_CALLS);             // 7 a label with spaces
await put(env, { briefId: 'game_live_efl league two_7', gameId: '7', sport: 'EFL League Two', cycleId: 'cyc2' }, CLEAN_A); // 8
await put(env, { briefId: 'game_live__8', gameId: '8', sport: null }, CLEAN_A);                                         // 9 no sport label
await put(env, { briefId: 'game_live_nba_5', gameId: '5', sport: 'NBA', date: '2026-12-20' }, CLEAN_N);                 // 10
await put(env, { briefId: 'game_live_nba_6', gameId: '6', sport: 'NBA', date: '2026-12-20' }, REF_CONTRA);              // 11
await put(env, { briefId: 'game_live_nba_7', gameId: '7', sport: 'NBA', date: '2026-12-20' }, REF_CALLS);               // 12 a third refusal, so refused and retried-accepted differ in every total
const raw = () => env.ARCHIVE_DB.db.prepare('SELECT * FROM live_check_records ORDER BY id').all().map(r => ({ ...r }));
eq('twelve writes, twelve rows, ids 1 to 12', raw().map(r => r.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

// the same aggregation, done a different way: from the raw rows, in JS, with no SQL grouping
const expectFrom = (rows) => {
  const by = new Map(); const t = { rows: 0, clean: 0, 'retried-accepted': 0, refused: 0 }; const briefs = new Set();
  for (const r of rows) {
    if (!by.has(r.sport)) by.set(r.sport, { sport: r.sport, rows: 0, briefs: new Set(), outcomes: { clean: 0, 'retried-accepted': 0, refused: 0 }, first_verdicts: {} });
    const e = by.get(r.sport); e.rows++; e.briefs.add(r.brief_id); e.outcomes[r.outcome]++; e.first_verdicts[r.first_verdict] = (e.first_verdicts[r.first_verdict] ?? 0) + 1;
    t.rows++; t[r.outcome]++; briefs.add(`${r.sport}|${r.brief_id}`);
  }
  const list = [...by.values()].sort((a, b) => a.sport === b.sport ? 0 : a.sport === null ? -1 : b.sport === null ? 1 : a.sport < b.sport ? -1 : 1).map(e => ({ ...e, briefs: e.briefs.size }));
  return { coverage: { rows: t.rows, briefs: [...list].reduce((a, e) => a + e.briefs, 0), clean: t.clean, retried_accepted: t['retried-accepted'], refused: t.refused }, by_sport: list };
};

const all = (await LC.readLiveCheckRecords(env, {})).body;
eq('read: the denominator, by hand', all.coverage, { rows: 12, briefs: 9, clean: 7, retried_accepted: 2, refused: 3 });
eq('read: by_sport, by hand (null first, then by label)', all.by_sport, [
  { sport: null, rows: 1, briefs: 1, outcomes: { clean: 1, 'retried-accepted': 0, refused: 0 }, first_verdicts: { agrees: 1 } },
  { sport: 'CFB', rows: 2, briefs: 1, outcomes: { clean: 1, 'retried-accepted': 1, refused: 0 }, first_verdicts: { 'no-clear-reading': 1, 'calls-a-live-game-final': 1 } },
  { sport: 'EFL League Two', rows: 2, briefs: 1, outcomes: { clean: 1, 'retried-accepted': 0, refused: 1 }, first_verdicts: { 'calls-a-live-game-final': 1, agrees: 1 } },
  { sport: 'NBA', rows: 3, briefs: 3, outcomes: { clean: 1, 'retried-accepted': 0, refused: 2 }, first_verdicts: { 'no-clear-reading': 1, 'contradicts-itself': 1, 'calls-a-live-game-final': 1 } },
  { sport: 'NHL', rows: 4, briefs: 3, outcomes: { clean: 3, 'retried-accepted': 1, refused: 0 }, first_verdicts: { agrees: 1, 'no-clear-reading': 2, 'contradicts-itself': 1 } },
]);
const indep = expectFrom(raw());
eq('read: the same counts recomputed from the raw rows by a separate pass (coverage)', all.coverage, indep.coverage);
eq('read: the same counts recomputed from the raw rows by a separate pass (by_sport)', all.by_sport, indep.by_sport);
const rawCount = env.ARCHIVE_DB.db.prepare('SELECT COUNT(*) AS n FROM live_check_records').get().n;
ok('read: the per-sport counts sum to the table\'s own COUNT(*), and so do the outcomes and total', all.by_sport.reduce((a, e) => a + e.rows, 0) === rawCount && all.coverage.rows === rawCount && all.total === rawCount && all.coverage.clean + all.coverage.retried_accepted + all.coverage.refused === rawCount, `${rawCount}`);
ok('read: for every sport its outcomes sum to its rows and its first verdicts sum to its rows', all.by_sport.every(e => Object.values(e.outcomes).reduce((a, b) => a + b, 0) === e.rows && Object.values(e.first_verdicts).reduce((a, b) => a + b, 0) === e.rows));
ok('read: a row with no sport label is counted: a null entry, inside every total (unclassified is all of them, not none)', all.by_sport[0].sport === null && all.by_sport[0].rows === 1 && all.total === 12);
eq('read: the answer has exactly these keys', Object.keys(all).sort(), ['by_sport', 'count', 'coverage', 'covers', 'filter', 'hasMore', 'offset', 'ok', 'results', 'total']);
eq('read: rows in write order, ids 1 to 12', all.results.map(r => r.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
eq('read: a row has exactly these keys', Object.keys(all.results[0]).sort(), ['banned', 'brief_id', 'candidate_text', 'cycle_id', 'date', 'draft_text', 'final_hits', 'first_hits', 'first_verdict', 'game_hash', 'game_id', 'id', 'job_id', 'outcome', 'recorded_at', 'sport']);
eq('read: a clean row keeps no texts (it is the denominator) and carries empty hit lists', [all.results[0].draft_text, all.results[0].candidate_text, all.results[0].first_hits, all.results[0].final_hits, all.results[0].banned], [null, null, [], [], []]);
eq('read: an accepted retry keeps the draft it replaced, the retry, and the parsed lists', [all.results[3].outcome, all.results[3].first_verdict, all.results[3].draft_text, all.results[3].candidate_text, all.results[3].first_hits, all.results[3].final_hits, all.results[3].banned], ['retried-accepted', 'contradicts-itself', 'D3', 'C3', ['contradicts-itself'], [], ['thriller']]);
eq('read: a refusal keeps both texts and says the hit survived the retry', [all.results[6].outcome, all.results[6].draft_text, all.results[6].candidate_text, all.results[6].final_hits], ['refused', 'D2', 'C2', ['calls-a-live-game-final']]);
eq('read: the identity columns land where they are named', [all.results[2].date, all.results[2].brief_id, all.results[2].game_id, all.results[2].sport, all.results[2].job_id, all.results[2].cycle_id, all.results[2].game_hash], ['2026-12-19', 'game_live_nhl_2', '2', 'NHL', 'job', 'cyc', 'hash']);
ok('read: says what it covers (the check is skipped for a finished game, and what each outcome means, and where texts are kept)', /isFinal false/.test(all.covers) && /retried-accepted/.test(all.covers) && /refused/.test(all.covers) && /kept only on a hit/.test(all.covers), all.covers);
eq('read: the filter echoes what was asked, nulls for what was not', all.filter, { date: null, sport: null, outcome: null });

// filters: each moves the denominator, and the counts follow the rows
const day2 = (await LC.readLiveCheckRecords(env, { date: '2026-12-20' })).body;
eq('read: the date filter moves the denominator', [day2.coverage, day2.results.map(r => r.id), day2.by_sport.map(e => e.sport)], [{ rows: 3, briefs: 3, clean: 1, retried_accepted: 0, refused: 2 }, [10, 11, 12], ['NBA']]);
eq('read: the date filter agrees with the independent pass', { coverage: day2.coverage, by_sport: day2.by_sport }, expectFrom(raw().filter(r => r.date === '2026-12-20')));
const efl = (await LC.readLiveCheckRecords(env, { sport: 'EFL League Two' })).body;
eq('read: the sport filter takes a label with spaces, exactly', [efl.results.map(r => r.id), efl.coverage, efl.by_sport.map(e => e.sport)], [[7, 8], { rows: 2, briefs: 1, clean: 1, retried_accepted: 0, refused: 1 }, ['EFL League Two']]);
eq('read: a label that is not stored is an empty answer with a denominator of zero, not an error', (await LC.readLiveCheckRecords(env, { sport: 'Curling' })).body.coverage, { rows: 0, briefs: 0, clean: 0, retried_accepted: 0, refused: 0 });
{ // a label that is the beginning of another label (a constructed pair: no two stored labels are known to nest, so the break below needs one)
  const e2 = { ARCHIVE_DB: d1() };
  await put(e2, { briefId: 'game_live_nba_1', gameId: '1', sport: 'NBA' }, CLEAN_A);
  await put(e2, { briefId: 'game_live_nba summer_2', gameId: '2', sport: 'NBA Summer' }, CLEAN_A);
  const one = (await LC.readLiveCheckRecords(e2, { sport: 'NBA' })).body;
  eq('read: a sport filter is the whole label, not the beginning of one (a constructed pair, NBA and NBA Summer)', [one.results.map(r => r.id), one.coverage.rows, one.by_sport.map(e => e.sport)], [[1], 1, ['NBA']]);
  eq('read: unfiltered, the pair is two entries', (await LC.readLiveCheckRecords(e2, {})).body.by_sport.map(e => e.sport), ['NBA', 'NBA Summer']);
}
const refusedOnly = (await LC.readLiveCheckRecords(env, { outcome: 'refused' })).body;
eq('read: the outcome filter, and the counts follow it', [refusedOnly.results.map(r => r.id), refusedOnly.coverage, refusedOnly.by_sport.map(e => [e.sport, e.rows])], [[7, 11, 12], { rows: 3, briefs: 3, clean: 0, retried_accepted: 0, refused: 3 }, [['EFL League Two', 1], ['NBA', 2]]]);
const accDay = (await LC.readLiveCheckRecords(env, { date: '2026-12-19', outcome: 'retried-accepted' })).body;
eq('read: date and outcome together', [accDay.results?.map(r => r.id), accDay.coverage?.rows, accDay.by_sport?.map(e => e.sport)], [[4, 6], 2, ['CFB', 'NHL']]);
eq('read: all three filters together', (await LC.readLiveCheckRecords(env, { date: '2026-12-19', sport: 'CFB', outcome: 'clean' })).body.results.map(r => r.id), [5]);
eq('read: the filter echoes what was asked', (await LC.readLiveCheckRecords(env, { date: '2026-12-19', sport: 'CFB', outcome: 'clean' })).body.filter, { date: '2026-12-19', sport: 'CFB', outcome: 'clean' });

// paging
const pg = (await LC.readLiveCheckRecords(env, { limit: 4, offset: 0 })).body;
eq('read: a page of 4 says there is more, and the total is the whole', [pg.count, pg.total, pg.hasMore, pg.results.map(r => r.id), pg.coverage.rows], [4, 12, true, [1, 2, 3, 4], 12]);
const pgLast = (await LC.readLiveCheckRecords(env, { limit: 5, offset: 8 })).body;
eq('read: the last, short page says there is no more', [pgLast.count, pgLast.hasMore, pgLast.results.map(r => r.id), pgLast.offset], [4, false, [9, 10, 11, 12], 8]);
eq('read: a page that ends exactly at the total says there is no more', (await LC.readLiveCheckRecords(env, { limit: 4, offset: 8 })).body.hasMore, false);
eq('read: a page one short of the total says there is more', (await LC.readLiveCheckRecords(env, { limit: 3, offset: 8 })).body.hasMore, true);
eq('read: a negative offset is 0', (await LC.readLiveCheckRecords(env, { limit: 2, offset: -5 })).body.offset, 0);
eq('read: a limit that is not a number is the default (50)', (await LC.readLiveCheckRecords(env, { limit: 'many' })).body.count, 12);
eq('read: a limit of 0 is 1 row, not an empty page', (await LC.readLiveCheckRecords(env, { limit: 0 })).body.count, 1);
{ // the cap: a table of 205 rows
  const big = { ARCHIVE_DB: d1() };
  for (let i = 0; i < 205; i++) await put(big, { briefId: `game_live_nhl_${i % 7}`, gameId: String(i % 7), date: '2026-12-21' }, i % 5 === 0 ? CLEAN_A : CLEAN_N);
  const b = (await LC.readLiveCheckRecords(big, { limit: 9999 })).body;
  eq('read: a limit above 200 is 200, the total is 205 and there is more', [b.count, b.total, b.hasMore, b.coverage.rows, b.by_sport[0].rows], [200, 205, true, 205, 205]);
  eq('read: the default page is 50 of 205', (await LC.readLiveCheckRecords(big, {})).body.count, 50);
  eq('read: paging by 200 reaches every row once, in id order', [...(await LC.readLiveCheckRecords(big, { limit: 200 })).body.results, ...(await LC.readLiveCheckRecords(big, { limit: 200, offset: 200 })).body.results].map(r => r.id), Array.from({ length: 205 }, (_, i) => i + 1));
}

// the errors, and the empty cases
eq('read: a bad date is a 400', (await LC.readLiveCheckRecords(env, { date: '12/19/2026' })).status, 400);
eq('read: a bad outcome is a 400', (await LC.readLiveCheckRecords(env, { outcome: 'everything' })).status, 400);
eq('read: a bad outcome names the three it accepts', /clean, retried-accepted, refused/.test((await LC.readLiveCheckRecords(env, { outcome: 'x' })).body.error), true);
eq('read: an empty day has a denominator of zero and no entries', (await LC.readLiveCheckRecords(env, { date: '2026-01-01' })).body.by_sport, []);
const fresh = await LC.readLiveCheckRecords({ ARCHIVE_DB: d1() }, {});
eq('read: a database that was never written answers rows 0, not an error', [fresh.status, fresh.body.coverage.rows, fresh.body.results, fresh.body.by_sport], [200, 0, [], []]);
const before = canon(raw());
await LC.readLiveCheckRecords(env, {}); await LC.readLiveCheckRecords(env, { date: '2026-12-19', outcome: 'refused' });
eq('read: a read changes no row', canon(raw()), before);
let threw = null;
try { await LC.readLiveCheckRecords({ ARCHIVE_DB: { prepare: () => { throw new Error('D1_ERROR: boom'); } } }, {}); } catch (e) { threw = e.message; }
ok('read: a failing database makes the read REJECT (the route turns that into a 503); it is never an empty success', threw === 'D1_ERROR: boom', String(threw));
let threw2 = null;
try { await LC.readLiveCheckRecords({ ARCHIVE_DB: { prepare: sql => /SELECT/.test(sql) ? { bind: () => ({ all: async () => { throw new Error('D1_ERROR: select failed'); } }) } : env.ARCHIVE_DB.prepare(sql) } }, {}); } catch (e) { threw2 = e.message; }
ok('read: a failing SELECT after the table exists also rejects', threw2 === 'D1_ERROR: select failed', String(threw2));

// ── 2. the route, executed ───────────────────────────────────────────────────────────────────────
console.log('\n[2] the route (src/index.js): the block cut out of the source and run with stubs');
const once = (name, needle) => { const n = indexText.split(needle).length - 1; ok(`${name} (occurs ${n} times, want 1)`, n === 1, needle.slice(0, 90)); return indexText.indexOf(needle); };
ok('index.js imports the reader (and still the writer) from live-refusal.js', /import \{[^}]*\breadLiveCheckRecords\b[^}]*\} from '\.\/live-refusal\.js';/.test(indexText) && /import \{[^}]*\bwriteLiveCheckRecord\b[^}]*\} from '\.\/live-refusal\.js';/.test(indexText));
const aRoute = once('the read route is GET /quality/live-checks', "if (pathname === '/quality/live-checks' && request.method === 'GET') {");
const routeEnd = indexText.indexOf('        // GET /quality/report', aRoute);
ok('the route block ends before the /quality/report comment', routeEnd > aRoute && routeEnd - aRoute < 2500, `${aRoute} ${routeEnd}`);
const routeBlock = indexText.slice(aRoute, routeEnd);
ok('the route reads through the module, passes every filter, and returns its status and body', /await readLiveCheckRecords\(env, \{/.test(routeBlock) && ['date:', 'sport:', 'outcome:', 'limit:', 'offset:'].every(k => routeBlock.includes(k)) && /status: lc\.status/.test(routeBlock) && /JSON\.stringify\(lc\.body\)/.test(routeBlock), routeBlock);
ok('the route is read-only', !/\.run\(\)|INSERT|UPDATE|DELETE|DROP/.test(routeBlock));
ok('the read is inside the try, and the catch builds the 503', routeBlock.indexOf('try {') > 0 && routeBlock.indexOf('try {') < routeBlock.indexOf('await readLiveCheckRecords(env, {') && routeBlock.indexOf('await readLiveCheckRecords(env, {') < routeBlock.indexOf('} catch (e) {'), routeBlock);
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const CORS = { 'Access-Control-Allow-Origin': '*' };
let routeRuns = 0;
const runRoute = async ({ method = 'GET', pathname = '/quality/live-checks', query = '', e }) => {
  routeRuns++;
  const f = new AsyncFunction('pathname', 'request', 'env', 'url', 'CORS', 'readLiveCheckRecords', `${routeBlock}\n return 'fell-through';`);
  const r = await f(pathname, { method }, e, new URL(`https://relay.test${pathname}${query}`), CORS, LC.readLiveCheckRecords);
  if (r === 'fell-through') return { fell: true };
  return { status: r.status, headers: Object.fromEntries(r.headers), body: await r.json() };
};
const ok200 = await runRoute({ query: '?date=2026-12-19&sport=CFB&outcome=retried-accepted', e: env });
eq('route: a read answers 200 with the module\'s body under the filters it was sent', [ok200.status, ok200.body.results.map(r => r.id), ok200.body.filter, ok200.body.coverage.rows], [200, [6], { date: '2026-12-19', sport: 'CFB', outcome: 'retried-accepted' }, 1]);
eq('route: the answer is JSON with CORS', [ok200.headers['content-type'], ok200.headers['access-control-allow-origin']], ['application/json', '*']);
eq('route: limit and offset reach the module', (await runRoute({ query: '?limit=3&offset=9', e: env })).body.results.map(r => r.id), [10, 11, 12]);
eq('route: a bad date is the module\'s 400', [(await runRoute({ query: '?date=yesterday', e: env })).status], [400]);
eq('route: a bad outcome is the module\'s 400', (await runRoute({ query: '?outcome=nope', e: env })).status, 400);
eq('route: no ARCHIVE_DB is a 503 that says so', await runRoute({ e: {} }).then(r => [r.status, r.body]), [503, { ok: false, error: 'ARCHIVE_DB not bound' }]);
const failing = await runRoute({ e: { ARCHIVE_DB: { prepare: () => { throw new Error('D1_ERROR: no such table'); } } } });
eq('route: a failed D1 read is HTTP 503 query_failed with its cause (Rule 99), never an empty success', [failing.status, failing.body.ok, failing.body.error, failing.body.detail, failing.body.coverage], [503, false, 'query_failed', 'live-checks: D1_ERROR: no such table', undefined]);
ok('route: a failed read still carries CORS (the browser can read the 503)', failing.headers['access-control-allow-origin'] === '*');
ok('route: a POST falls through (the route answers GET only)', (await runRoute({ method: 'POST', e: env })).fell === true);
ok('route: another path falls through (no prefix match)', (await runRoute({ pathname: '/quality/live-checks-extra', e: env })).fell === true && (await runRoute({ pathname: '/quality/live', e: env })).fell === true);

// ── 3. insert-only, and the module owns the SQL ────────────────────────────────────────────────
console.log('\n[3] insert-only and one owner');
const code = lcText.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
for (const bad of ['ON CONFLICT', 'OR REPLACE', 'OR IGNORE', 'UPDATE ', 'DELETE ', 'DROP ', 'REPLACE INTO', 'TRUNCATE', 'ALTER ']) {
  ok(`the module's code has no ${bad.trim()}`, !code.includes(bad), bad);
}
ok('the module writes with exactly one statement: the INSERT', (code.match(/INSERT INTO/g) || []).length === 1, String((code.match(/INSERT INTO/g) || []).length));
ok('every other statement over the table is a SELECT or DDL', (code.match(/(?:SELECT|FROM|INTO)\s+live_check_records|TABLE IF NOT EXISTS live_check_records|ON live_check_records/g) || []).length >= 5);
const otherFiles = readdirSync(REAL_SRC).filter(f => f.endsWith('.js') && !['live-refusal.js', 'index.js'].includes(f));
const namesTable = otherFiles.filter(f => readFileSync(path.join(REAL_SRC, f), 'latin1').includes('live_check_records'));
ok(`no other src file names the table (${otherFiles.length} scanned)`, namesTable.length === 0, namesTable.join(', '));
ok('index.js does not name the table (the module owns the SQL)', !indexText.includes('live_check_records'));

if (failed) { console.log(`\n${failed} of ${total} assertions FAILED`); process.exit(1); }
console.log(`ok ${total} assertions`);
console.log(`coverage: 3 SQL databases (12 rows over 5 sport labels, one of them null; 2 rows for the label-prefix pair; 205 rows for the cap), ${routeRuns} runs of the route block cut out of src/index.js, ${otherFiles.length} other src files scanned for the table's name.`);
console.log('NOT covered: the production table\'s contents (this runs on the table\'s schema in node:sqlite, not D1), the deployed route (nothing here calls the Worker), and the cost of a read with no date on a large table (the daily consumer always sends one).');
