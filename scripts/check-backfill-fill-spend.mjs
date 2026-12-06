#!/usr/bin/env node
// The spend-log backfill reads the apply logs right, refuses a log that does not balance, writes each row once, and checks what it wrote.
//
// scripts/backfill-fill-spend.mjs, docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md task 5. It is a one-off that
// writes production state, so what it must do is shown here on the REAL committed logs and, for the write, against SQLite through the
// same `d1(sql, params)` seam the live run uses. The live D1 is the dispatched run's proof, not this check's.
//
//   A. the eleven apply logs of 2026-09-16 to 2026-12-06, read: pairs, credits, balance, and the pairs bought twice
//   B. a log that does not add up is refused, a dry run is not a spend, a run after the writer is not rebuilt
//   C. the write: once, again (nothing), after a partial table (the rest), against a table that already holds too much (refused), and read back
//
// Needs `node:sqlite`; it FAILS where it is missing rather than skipping.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { parseApplyLog, readApplyLogs, rowsFromLogs, planAgainst, boughtMoreThanOnce, readExisting, applyPlan, WRITER_LIVE } from './backfill-fill-spend.mjs';
import { ciSpendInInterval } from './lib/ci-spend.mjs';

let failed = 0;
const ok  = (m) => console.log(`  PASS  ${m}`);
const bad = (m, got, want) => { failed++; console.log(`  FAIL  ${m}\n          got  ${got}\n          want ${want}`); };
const eq  = (m, got, want) => (JSON.stringify(got) === JSON.stringify(want) ? ok(`${m} = ${JSON.stringify(got)}`) : bad(m, JSON.stringify(got), JSON.stringify(want)));

// ── A. the real logs ─────────────────────────────────────────────────────────────────────────────
console.log('\nA. the eleven apply logs committed before the writer');
// The runs known when this was written. A later run is judged by the writer, so the list is pinned by name and not read as "all logs".
const KNOWN = [
  ['targeted-odds-fill-20260916T012441Z.log', 1, 20], ['targeted-odds-fill-20260916T012912Z.log', 1, 20], ['targeted-odds-fill-20260918T173252Z.log', 1, 20],
  ['targeted-odds-fill-20260919T025142Z.log', 1, 20], ['targeted-odds-fill-20260919T032609Z.log', 10, 200], ['targeted-odds-fill-20261203T204853Z.log', 6, 120],
  ['targeted-odds-fill-20261203T204943Z.log', 3, 60], ['targeted-odds-fill-20261205T225056Z.log', 10, 200], ['targeted-odds-fill-20261205T232537Z.log', 70, 1400],
  ['targeted-odds-fill-20261205T232814Z.log', 116, 2320], ['targeted-odds-fill-20261206T011814Z.log', 15, 300],
];
const all = readApplyLogs('outbox');
const known = KNOWN.map(([f]) => all.find((l) => l.file === f));
eq('all eleven are found, as apply runs', known.map((l) => !!l), Array(11).fill(true));
eq('each reads its pairs and credits as the log says', known.map((l) => (l ? [l.file, l.attempted, l.credits] : null)), KNOWN);
eq('each BALANCES: the pair lines counted equal the pairs attempted, and credits are whole multiples of them', known.map((l) => !!l && l.balanced), Array(11).fill(true));
eq('every call cost 20', known.map((l) => l && l.perCall), Array(11).fill(20));
const knownRows = rowsFromLogs(known.filter(Boolean));
eq('the rows: 234 calls, 4,680 credits', [knownRows.length, knownRows.reduce((a, r) => a + r.credits, 0)], [234, 4680]);
eq('every row carries its log as its source and its run start as its time', knownRows.every((r) => /^log:targeted-odds-fill-\d{8}T\d{6}Z\.log$/.test(r.source) && Number.isFinite(Date.parse(r.spent_at))), true);

const twice = boughtMoreThanOnce(known.filter(Boolean));
const bl = twice.filter((t) => t.pair.startsWith('bundesliga|'));
eq('pairs bought more than once across the logs: 17 (15 Bundesliga, cfb 2026-09-12 four times, cfb 2026-09-05 twice)', [twice.length, bl.length], [17, 15]);
eq('every one of the 15 Bundesliga pairs was bought on 2026-12-05 and again on 2026-12-06T01:18Z, which the ledger kept only the later of',
  bl.every((t) => t.at.length === 2 && t.at[0].startsWith('2026-12-05T23:2') && t.at[1] === '2026-12-06T01:18:14.034Z'), true);

// The window the 2026-12-06T07:35Z reading differences: the old reader (the ledger, the last purchase of each pair) against this.
const FROM = '2026-12-05T07:34:27.578Z', TO = '2026-12-06T07:35:00.000Z';
const spendWin = ciSpendInInterval(knownRows.map((r) => ({ completed_at: r.spent_at, credits_used: r.credits })), FROM, TO);
const lastOnly = new Map();
for (const r of knownRows) { const k = `${r.sport}|${r.date}`; if (!lastOnly.has(k) || r.spent_at > lastOnly.get(k).spent_at) lastOnly.set(k, r); }
const ledgerWin = ciSpendInInterval([...lastOnly.values()].map((r) => ({ completed_at: r.spent_at, credits_used: r.credits })), FROM, TO);
eq('THE WINDOW: the spend log sums 4,220 where the last-purchase-only view of the ledger sums 3,920: the 300 the ledger lost',
  [spendWin.credits, ledgerWin.credits, spendWin.credits - ledgerWin.credits], [4220, 3920, 300]);

// ── B. refusals and exclusions ───────────────────────────────────────────────────────────────────
console.log('\nB. a log that does not add up is refused; a dry run is not a spend; a run after the writer is not rebuilt');
const LINE = (d, s) => `  ${d} ${s.padEnd(22)} 17 event(s), 8 in window -> 1 by name + 0 by elimination, 1/1 priced`;
const log = (utc, mode, attempted, credits, lines) => `=== targeted odds fill  utc=${utc} ===\nmode: ${mode}\n\n  plan: ${attempted} pair(s)\n      2026-08-29  bundesliga             1 game(s)\n${lines.join('\n')}\n\n  pairs attempted : ${attempted}\n  credits spent   : ${credits}\n`;
const APPLY = '*** APPLY — WILL SPEND CREDITS ***';
const good = parseApplyLog('a.log', log('2026-12-05T10:00:00.000Z', APPLY, 2, 40, [LINE('2026-08-29', 'bundesliga'), LINE('2026-09-04', 'efl cup')]));
eq('a balanced two-pair log reads, with a sport that has a space in it', [good.balanced, good.pairs], [true, [{ date: '2026-08-29', sport: 'bundesliga' }, { date: '2026-09-04', sport: 'efl cup' }]]);
eq('three pair lines against two attempted is refused, with the reason',
  (({ balanced, why }) => [balanced, /3 pair line\(s\) read against 2 attempted/.test(why)])(parseApplyLog('b.log', log('2026-12-05T10:00:00.000Z', APPLY, 2, 40, [LINE('2026-08-29', 'a'), LINE('2026-09-04', 'b'), LINE('2026-09-05', 'c')]))), [false, true]);
eq('one pair line against two attempted is refused', parseApplyLog('c.log', log('2026-12-05T10:00:00.000Z', APPLY, 2, 40, [LINE('2026-08-29', 'a')])).balanced, false);
eq('credits that are not a whole multiple of the pairs are refused (45 over 2), and so is a cost that is not 20 a call (50 over 2)',
  [45, 50].map((c) => parseApplyLog('d.log', log('2026-12-05T10:00:00.000Z', APPLY, 2, c, [LINE('2026-08-29', 'a'), LINE('2026-09-04', 'b')])).balanced), [false, false]);
eq('a log with no readable start time is refused', parseApplyLog('e.log', log('not-a-time', APPLY, 1, 20, [LINE('2026-08-29', 'a')])).balanced, false);
eq('a dry run is not a spend: it reads as null', parseApplyLog('f.log', log('2026-12-05T10:00:00.000Z', 'DRY RUN (no fetch, no write)', 1, 0, [LINE('2026-08-29', 'a')])), null);
eq('all the committed DRY RUN logs read as null', readdirSync('outbox').filter((f) => /^targeted-odds-fill-.*\.log$/.test(f))
  .filter((f) => /^mode: DRY RUN/m.test(readFileSync(`outbox/${f}`, 'utf8'))).every((f) => parseApplyLog(f, readFileSync(`outbox/${f}`, 'utf8')) === null), true);
const after = parseApplyLog('g.log', log('2026-12-06T03:00:00.000Z', APPLY, 1, 20, [LINE('2026-08-29', 'bundesliga')]));
eq('a run that started after the writer is balanced and is NOT rebuilt (it records itself)', [after.balanced, rowsFromLogs([after]).length], [true, 0]);
eq('a run that started just before the writer is rebuilt', rowsFromLogs([parseApplyLog('h.log', log('2026-12-06T01:59:59.000Z', APPLY, 1, 20, [LINE('2026-08-29', 'bundesliga')]))]).length, 1);
eq('the writer\'s go-live is after the last log this was written against', WRITER_LIVE > '2026-12-06T01:18:14.034Z', true);

// ── C. the write, through the same seam the live run uses ────────────────────────────────────────
console.log('\nC. the write: once, again, after a partial table, against a table that holds too much, and read back');
function sqliteD1(db) {
  return async (sql, params = []) => {
    const st = db.prepare(sql);
    if (/^\s*SELECT/i.test(sql)) return st.all(...params);
    st.run(...params);
    return [];
  };
}
const rows = knownRows;
const db = new DatabaseSync(':memory:');
const d1 = sqliteD1(db);
eq('before the table exists the read is empty (that one error, and no other, reads as empty)', await readExisting(d1), []);
let otherError = 'read as empty';
try { await readExisting(async () => { throw new Error('d1 HTTP 403: table not allowed'); }); } catch (e) { otherError = `rethrown: ${String(e.message).slice(0, 30)}`; }
eq('...and any other error is rethrown, so an unreadable table cannot read as an empty one', otherError, 'rethrown: d1 HTTP 403: table not allowed');
const plan1 = planAgainst(rows, []);
eq('nothing present: all 234 are to insert', [plan1.toInsert.length, plan1.present, plan1.surplus], [234, 0, []]);
const done1 = await applyPlan(d1, rows, plan1.toInsert);
eq('applied: 234 inserted and the read-back agrees with the logs', [done1.inserted, done1.ok], [234, true]);
const back = db.prepare('SELECT COUNT(*) AS n, SUM(credits) AS c FROM odds_fill_spend').get();
eq('the table holds 234 rows and 4,680 credits', [back.n, back.c], [234, 4680]);
const win = db.prepare('SELECT SUM(credits) AS c FROM odds_fill_spend WHERE spent_at >= ? AND spent_at < ?').get(FROM, TO);
eq('and the window the 07:35Z reading differences sums 4,220 in the table itself', win.c, 4220);
const again = planAgainst(rows, await readExisting(d1));
eq('run again: nothing to insert, 234 present', [again.toInsert.length, again.present, again.surplus], [0, 234, []]);
eq('...and applying that empty plan changes nothing and still reads back', (await applyPlan(d1, rows, again.toInsert)).ok, true);

db.exec(`DELETE FROM odds_fill_spend WHERE id IN (SELECT id FROM odds_fill_spend ORDER BY id LIMIT 10)`);
const partial = planAgainst(rows, await readExisting(d1));
eq('ten rows missing: exactly ten to insert, 224 present', [partial.toInsert.length, partial.present], [10, 224]);
eq('...and applying them restores 234 rows', [(await applyPlan(d1, rows, partial.toInsert)).ok, db.prepare('SELECT COUNT(*) AS n FROM odds_fill_spend').get().n], [true, 234]);

db.exec(`INSERT INTO odds_fill_spend (sport, date, credits, spent_at, source) SELECT sport, date, credits, spent_at, source FROM odds_fill_spend WHERE id = (SELECT MAX(id) FROM odds_fill_spend)`);
const surplus = planAgainst(rows, await readExisting(d1));
eq('a table that holds one row too many is surplus, to be refused and not added to', [surplus.toInsert.length, surplus.surplus.length], [0, 1]);

// A write that does not land is caught by the read-back: a d1 that swallows inserts.
const db2 = new DatabaseSync(':memory:');
const lossy = async (sql, params = []) => {
  if (/^\s*INSERT/i.test(sql) && Math.random() < 2) return [];     // every insert is silently dropped
  return sqliteD1(db2)(sql, params);
};
const lost = await applyPlan(lossy, rows, rows);
eq('inserts that never landed fail the read-back, with the numbers', [lost.ok, /read back 0 rows \/ 0 credits/.test(lost.why)], [false, true]);
let refusedRow = 'built';
try { await applyPlan(sqliteD1(new DatabaseSync(':memory:')), [{ sport: 'x', date: '2026-12-06', credits: 0, spent_at: '2026-12-06T00:00:00.000Z', source: 'log:z' }], [{ sport: 'x', date: '2026-12-06', credits: 0, spent_at: '2026-12-06T00:00:00.000Z', source: 'log:z' }]); }
catch (e) { refusedRow = `refused ${e && e.constructor && e.constructor.name}`; }
eq('a row of zero credits is refused by the lib\'s row builder before it reaches the table', refusedRow, 'refused TypeError');

console.log(`\nCOVERAGE: the eleven committed apply logs (234 calls, 4,680 credits) read for real, and the write run against SQLite through the live run's own d1 seam.`);
console.log(`Not seen: the live D1, the relay's allow-list answering, the workflow, a log committed after ${WRITER_LIVE}.`);
console.log(failed ? `\n${failed} FAILED` : `\nall checks passed`);
process.exit(failed ? 1 : 0);
