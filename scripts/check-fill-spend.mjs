#!/usr/bin/env node
// A pair bought twice keeps BOTH purchases in what the odds watches subtract.
//
// docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md. The fill's dead-pair ledger is
// one row per sport-date written with INSERT OR REPLACE, and both watches read it as the fill's spend.
// The first re-buy of any pair (run 47592362067, 15 Bundesliga pairs, 300 credits) replaced 15 rows:
// SUM(credits_spent) read 4,260 before and 4,260 after. This runs the REAL statements in SQLite, the
// engine D1 is, so the answer is the engine's and not a restatement of the design.
//
//   A. a re-buy through the fill's own ledger write and its own spend write, read by the watches' own SQL
//   B. the reader and the writer agree on one table and its two columns, with nothing that replaces
//   C. the fill script is wired to write one spend row per billed call, and says when it could not
//   D. the relay will accept the table (an unlisted table answers 403, and the DDL dies on a runner)
//
// Needs Node's `node:sqlite`, as scripts/check-monthly-atomic.mjs does. It FAILS where it is missing
// rather than skipping: a check that cannot run is not a check that passed.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { CI_SPEND_SOURCES, ciSpendInInterval } from './lib/ci-spend.mjs';
import { SPEND_TABLE, SPEND_DDL, SPEND_INSERT, spendParams } from './lib/fill-spend.mjs';
const { allowedTables } = createRequire(import.meta.url)('./lib/allowed-tables.cjs');

let failed = 0;
const ok  = (m) => console.log(`  PASS  ${m}`);
const bad = (m, got, want) => { failed++; console.log(`  FAIL  ${m}\n          got  ${got}\n          want ${want}`); };
const eq  = (m, got, want) => (JSON.stringify(got) === JSON.stringify(want) ? ok(`${m} = ${JSON.stringify(got)}`) : bad(m, JSON.stringify(got), JSON.stringify(want)));

const FILL = readFileSync(new URL('./targeted-odds-fill.mjs', import.meta.url), 'utf8');
const INDEX = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
// The wiring pins read CODE, not comments: `// await d1(SPEND_DDL, ...)` still matches a pattern for the line, which is how a pin goes vacuous (mutant S11).
const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
const CODE = stripComments(FILL);

// ── A. the re-buy, through the real statements ────────────────────────────────────────────────────
console.log('\nA. a pair bought twice, written by the fill\'s own statements and read by the watches\' own SQL');
// The fill's ledger DDL and INSERT, taken from the REAL file (source, not a copy of it).
const ledgerDdl = (/`(CREATE TABLE IF NOT EXISTS odds_fill_dead_pairs \([\s\S]*?\))`/.exec(FILL) || [])[1];
const ledgerIns = (/`(INSERT OR REPLACE INTO odds_fill_dead_pairs[\s\S]*?VALUES \([?,]*\))`/.exec(FILL) || [])[1];
eq('the fill\'s ledger DDL and INSERT were found in the script', [typeof ledgerDdl, typeof ledgerIns], ['string', 'string']);

const db = new DatabaseSync(':memory:');
db.exec(ledgerDdl);
db.exec(SPEND_DDL);
const FP = { params: 'us|h2h,totals|12', matcher: 'd02e6bac8c7c', window: '67de3b0dc758' };
// One purchase of one pair, exactly as the fill makes it: the ledger row (state) and the spend row (event). It answers 'bought', or
// what stopped it, so a table that refuses a second purchase of a pair FAILS an assertion here and does not crash the check.
function buy(at, pair = ['bundesliga', '2026-10-23']) {
  try {
    db.prepare(ledgerIns).run(pair[0], pair[1], 'complete', 18, 7, 1, 1, FP.params, FP.matcher, 20, at, 0, FP.window);
    db.prepare(SPEND_INSERT).run(...spendParams(pair[0], pair[1], 20, at, 'targeted-odds-fill'));
    return 'bought';
  } catch (e) { return `refused: ${String(e && e.message).slice(0, 80)}`; }
}
const FIRST = '2026-12-05T23:27:11.000Z', SECOND = '2026-12-06T01:18:19.000Z';
eq('the pair is bought on 2026-12-05 and again on 2026-12-06, and both purchases are written', [buy(FIRST), buy(SECOND)], ['bought', 'bought']);

// The control: what the LEDGER holds after two purchases. One row, the later time, 20 credits. This is why it cannot be the record.
const led = db.prepare('SELECT COUNT(*) AS n, SUM(credits_spent) AS c, MAX(measured_at) AS at FROM odds_fill_dead_pairs').get();
eq('the ledger after two purchases of one pair: one row, 20 credits, the later time (the state, replaced)', [led.n, led.c, led.at], [1, 20, SECOND]);

// The watches' own statement for the fill, with the one lower-bound parameter they bind.
const fillSql = (CI_SPEND_SOURCES.find((x) => x.name === 'targeted-odds-fill') || {}).sql || '';
const rows = fillSql ? db.prepare(fillSql).all('2026-12-05') : [];
const win = (from, to) => ciSpendInInterval(rows, from, to);
eq('THE WINDOW HOLDING BOTH PURCHASES (the daily-vs-vendor window) counts both: 40 credits, 2 calls',
  win('2026-12-05T07:34:27.578Z', '2026-12-06T07:35:00.000Z'), { credits: 40, runs: 2, undated: 0 });
eq('a window holding only the later purchase counts it once', win('2026-12-06T00:00:00.000Z', '2026-12-06T07:35:00.000Z'), { credits: 20, runs: 1, undated: 0 });
eq('a window holding only the earlier purchase still counts it (the ledger lost it)', win('2026-12-05T20:00:00.000Z', '2026-12-06T00:30:00.000Z'), { credits: 20, runs: 1, undated: 0 });
eq('a window between them and after them counts nothing', win('2026-12-05T23:40:00.000Z', '2026-12-06T01:00:00.000Z'), { credits: 0, runs: 0, undated: 0 });

// Three pairs, the first re-bought: the window sum is the sum of every call.
[buy('2026-12-05T23:27:40.000Z', ['bundesliga', '2026-10-24']), buy('2026-12-06T01:18:21.000Z', ['bundesliga', '2026-10-24']),
 buy('2026-12-05T23:28:50.000Z', ['nfl', '2026-08-22'])];
const rows3 = db.prepare(fillSql).all('2026-12-05');
eq('five calls over three pairs, two of them bought twice, sum to 100 in the window',
  ciSpendInInterval(rows3, '2026-12-05T07:34:27.578Z', '2026-12-06T07:35:00.000Z'), { credits: 100, runs: 5, undated: 0 });

// ── B. the reader and the writer agree, and nothing replaces ──────────────────────────────────────
console.log('\nB. one table, two columns, appended and never replaced');
eq('the reader\'s SQL names the spend table and not the ledger', [fillSql.includes(`FROM ${SPEND_TABLE}`), fillSql.includes('odds_fill_dead_pairs')], [true, false]);
eq('the reader returns its columns as completed_at and credits_used, which one function sums',
  [/\bspent_at AS completed_at\b/.test(fillSql), /\bcredits AS credits_used\b/.test(fillSql)], [true, true]);
eq('...and both columns it reads are created and written by the lib',
  ['spent_at', 'credits'].map((n) => SPEND_DDL.includes(n) && SPEND_INSERT.includes(n)), [true, true]);
eq('the table has no key on (sport, date) and no UNIQUE: a second purchase of a pair is a second row',
  [/PRIMARY KEY\s*\(/i.test(SPEND_DDL), /\bUNIQUE\b/i.test(SPEND_DDL)], [false, false]);
eq('the INSERT replaces nothing: no OR REPLACE, no OR IGNORE, no ON CONFLICT',
  [/\bOR\s+(REPLACE|IGNORE)\b/i.test(SPEND_INSERT), /ON\s+CONFLICT/i.test(SPEND_INSERT)], [false, false]);
eq('the relay\'s guard reads the table name out of all three statements as the spend table',
  [SPEND_DDL, SPEND_INSERT, fillSql].map((s) => (s.match(/(?:INTO|FROM|UPDATE|TABLE(?:\s+IF\s+NOT\s+EXISTS)?)\s+(\w+)/i) || [])[1]), [SPEND_TABLE, SPEND_TABLE, SPEND_TABLE]);
const attempt = (fn) => { try { return fn(); } catch (e) { return `threw ${e && e.constructor && e.constructor.name}`; } };
eq('a row that is not a spend is refused, not coerced: a zero, a fraction, a date that is not one, an empty sport',
  [() => spendParams('x', '2026-12-06', 0, SECOND, 's'), () => spendParams('x', '2026-12-06', 20.5, SECOND, 's'),
   () => spendParams('x', '12/06/2026', 20, SECOND, 's'), () => spendParams('', '2026-12-06', 20, SECOND, 's')].map(attempt),
  Array(4).fill('threw TypeError'));
eq('...and a good row is built with the sport lower-cased', spendParams('Bundesliga', '2026-12-06', 20, SECOND, 'targeted-odds-fill'),
  ['bundesliga', '2026-12-06', 20, SECOND, 'targeted-odds-fill']);

// ── C. the fill is wired to write one spend row per billed call ───────────────────────────────────
console.log('\nC. scripts/targeted-odds-fill.mjs writes a spend row for every call it bills, and says when it could not');
const imp = (/import\s*\{([^}]*)\}\s*from\s*'\.\/lib\/fill-spend\.mjs'/.exec(CODE) || [])[1] || '';
eq('it imports the DDL, the INSERT and the row builder from the lib', ['SPEND_DDL', 'SPEND_INSERT', 'spendParams'].map((n) => new RegExp(`\\b${n}\\b`).test(imp)), [true, true, true]);
eq('it creates the table before it plans, in a write', /await d1\(SPEND_DDL,\s*\[\],\s*\{\s*write:\s*true\s*\}\)/.test(CODE), true);
eq('the spend is recorded in apply mode right after the billed answer and before the response is judged',
  /const res = await fetch\(url\);\s*spent \+= PER_CALL_COST;\s*if \(APPLY\) await recordSpend\(p\);\s*if \(!res\.ok\)/.test(CODE), true);
eq('recordSpend writes the lib\'s INSERT with the pair, the per-call cost and the time',
  /async function recordSpend\(p\)\s*\{[\s\S]*?await d1\(SPEND_INSERT,\s*spendParams\(p\.sport,\s*p\.date,\s*PER_CALL_COST,\s*new Date\(\)\.toISOString\(\),\s*'targeted-odds-fill'\),\s*\{\s*write:\s*true\s*\}\)/.test(CODE), true);
eq('a spend that could not be written is counted and printed, not swallowed',
  [/spendFailed\+\+/.test(CODE), /SPEND NOT RECORDED/.test(CODE)], [true, true]);
eq('a spend is counted as recorded only after its write returned, and in no other place',
  [(CODE.match(/spendRecorded\+\+/g) || []).length, /await d1\(SPEND_INSERT,[\s\S]*?\{\s*write:\s*true\s*\}\);\s*spendRecorded\+\+;\s*\}\s*catch/.test(CODE)], [1, true]);
eq('the run ends red when any spend row is missing, after the log is complete',
  /if \(APPLY && spendRecorded \* PER_CALL_COST !== spent\)\s*\{[\s\S]*?process\.exitCode = 1/.test(CODE), true);
eq('the log prints the reconciliation line a reader checks by hand', /spend rows recorded/.test(CODE), true);

// ── D. the relay accepts the table ───────────────────────────────────────────────────────────────
console.log('\nD. the relay\'s /d1/execute allow-list');
eq(`${SPEND_TABLE} is on ALLOWED_TABLES in src/index.js (an unlisted table answers 403 and the DDL dies on a runner)`, allowedTables(INDEX).includes(SPEND_TABLE), true);
eq('...beside the ledger it complements', allowedTables(INDEX).includes('odds_fill_dead_pairs'), true);

console.log(`\nCOVERAGE: the fill's real ledger statements and the lib's spend statements, run in SQLite (D1's engine) for 3 pairs and 5 calls, two pairs`);
console.log(`bought twice, read by the watches' real SQL and summed by their real function. Not seen: the live D1, the live relay, a vendor call, or a`);
console.log(`scheduled watch reading; the backfill has its own check.`);
console.log(failed ? `\n${failed} FAILED` : `\nall checks passed`);
process.exit(failed ? 1 : 0);
