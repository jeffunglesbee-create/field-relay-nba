#!/usr/bin/env node
// Rebuild the fill's SPEND LOG from the apply logs, once.
//
// docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md, task 5. The watches subtract the spend
// log (scripts/lib/fill-spend.mjs), which did not exist before 2026-12-06. Until then the fill recorded itself
// in odds_fill_dead_pairs, which a re-buy replaces, so the spend of the first purchase of every re-bought pair
// is missing from the record (300 credits on 2026-12-06 alone). The eleven apply logs the fill committed to
// outbox/ list every pair a run attempted and the credits it spent, so they are the history: this reads them,
// BALANCES each one (pairs attempted x cost == credits spent, and the pair lines counted == pairs attempted),
// and inserts the rows the table does not hold.
//
// SPENDS NO CREDITS in either mode. It reads committed logs and D1 and writes only odds_fill_spend; it never
// calls the odds vendor. `--apply` gates the D1 write; the dry run prints exactly what it would write.
//
// WHICH LOGS. Only runs that started BEFORE WRITER_LIVE. A later run is recorded by the fill itself, call by
// call, and rebuilding it from its log as well would count it twice.
//
// WHAT A ROW SAYS. `spent_at` is the run's start (the log carries no per-call time), `source` is `log:<file>`.
// The watches place spend in windows hours wide, and no window boundary falls inside a run, so the run's start
// places each call in the same window its own time would.
//
// IDEMPOTENT. A row already present (same sport, date, spent_at and source) is not inserted again, and a table
// that holds MORE rows for a log than the log has pairs is refused rather than added to.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPEND_DDL, SPEND_INSERT, SPEND_TABLE, spendParams } from './lib/fill-spend.mjs';
import { ciSpendInInterval } from './lib/ci-spend.mjs';

export const WRITER_LIVE = '2026-12-06T02:00:00.000Z';
// What one vendor call costs the fill (PER_CALL_COST in scripts/targeted-odds-fill.mjs). A log that implies another cost is misread or misreported, so it is refused.
export const CALL_COST = 20;
const APPLY = process.argv.includes('--apply');
const DIR = ((process.argv.find((a) => a.startsWith('--dir=')) || '').slice('--dir='.length)) || 'outbox';
const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const GATE = process.env.RELAY_SHARED_SECRET;

// The three shapes of a per-pair line in an apply log, all billed (the fill counts spent before it judges the answer).
//   `  2026-08-29 bundesliga             17 event(s), 8 in window -> ...`
//   `  2026-05-09 ipl                    4 event(s) -> 1/1 matched`          (the two runs of 2026-09-16, before the line grew)
//   `  2026-05-01 nfl: vendor returned 0 events (billed 20) -> no-events`
//   `  2026-05-01 nfl: HTTP 500 — skipped`
const PAIR_LINES = [
  /^ {2}(\d{4}-\d{2}-\d{2}) +(\S.*?) {2,}\d+ event\(s\)(?:,| ->)/,
  /^ {2}(\d{4}-\d{2}-\d{2}) +(\S.*?): vendor returned 0 events/,
  /^ {2}(\d{4}-\d{2}-\d{2}) +(\S.*?): HTTP \d+ — skipped/,
];

/**
 * One fill log, read. Returns null for a log that is not an apply run (a dry run spent nothing).
 * `balanced` is false, with `why`, when the log does not add up: that log is REFUSED, never guessed at.
 */
export function parseApplyLog(file, text) {
  const t = String(text);
  if (!/^mode: \*\*\* APPLY/m.test(t)) return null;
  const start = (/^=== targeted odds fill\s+utc=(\S+) ===/m.exec(t) || [])[1];
  const attempted = Number((/^\s*pairs attempted\s*:\s*(\d+)/m.exec(t) || [])[1]);
  const credits = Number((/^\s*credits spent\s*:\s*(\d+)/m.exec(t) || [])[1]);
  const pairs = [];
  for (const line of t.split('\n')) {
    for (const re of PAIR_LINES) {
      const m = re.exec(line);
      if (m) { pairs.push({ date: m[1], sport: m[2].trim().toLowerCase() }); break; }
    }
  }
  const out = { file, start, attempted, credits, pairs, perCall: null, balanced: false, why: '' };
  if (!start || !Number.isFinite(Date.parse(start))) out.why = 'no readable `utc=` start time in the header';
  else if (!Number.isInteger(attempted) || !Number.isInteger(credits)) out.why = 'no `pairs attempted` or `credits spent` line';
  else if (attempted <= 0 || credits % attempted !== 0) out.why = `${credits} credits over ${attempted} pairs is not a whole cost per call`;
  else if (credits / attempted !== CALL_COST) out.why = `${credits / attempted} credits a call is not the ${CALL_COST} a call costs`;
  else if (pairs.length !== attempted) out.why = `${pairs.length} pair line(s) read against ${attempted} attempted`;
  else { out.perCall = credits / attempted; out.balanced = true; }
  return out;
}

/** Every apply log in `dir`, oldest first, each balanced or marked with why not. */
export function readApplyLogs(dir) {
  return readdirSync(dir).filter((f) => /^targeted-odds-fill-.*\.log$/.test(f)).sort()
    .map((f) => parseApplyLog(f, readFileSync(`${dir}/${f}`, 'utf8'))).filter(Boolean);
}

/** The rows the logs say were spent, for runs that started before `cutoff`. */
export function rowsFromLogs(logs, cutoff = WRITER_LIVE) {
  const rows = [];
  for (const l of logs) {
    if (!l.balanced || Date.parse(l.start) >= Date.parse(cutoff)) continue;
    for (const p of l.pairs) rows.push({ sport: p.sport, date: p.date, credits: l.perCall, spent_at: l.start, source: `log:${l.file}` });
  }
  return rows;
}

const keyOf = (r) => `${r.sport}|${r.date}|${r.spent_at}|${r.source}`;

/**
 * What to insert, given the rows the table already holds from logs. A key present is not inserted again. A log the table
 * holds MORE of than the log lists is `surplus`: the caller refuses, because adding to a table that is already wrong
 * would bury the fault.
 */
export function planAgainst(rows, existing) {
  const have = new Map();
  for (const r of existing) have.set(keyOf(r), (have.get(keyOf(r)) || 0) + 1);
  const want = new Map();
  for (const r of rows) want.set(keyOf(r), (want.get(keyOf(r)) || 0) + 1);
  const toInsert = [], surplus = [];
  const seen = new Map();
  for (const r of rows) {
    const k = keyOf(r), n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    if (n > (have.get(k) || 0)) toInsert.push(r);
  }
  for (const [k, n] of have) if (n > (want.get(k) || 0)) surplus.push(`${k} x${n - (want.get(k) || 0)}`);
  return { toInsert, present: rows.length - toInsert.length, surplus };
}

/** Pairs a run bought more than once across the logs: what the ledger's INSERT OR REPLACE overwrote. */
export function boughtMoreThanOnce(logs) {
  const by = new Map();
  for (const l of logs) if (l.balanced) for (const p of l.pairs) {
    const k = `${p.sport}|${p.date}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(l.start);
  }
  return [...by.entries()].filter(([, at]) => at.length > 1).map(([k, at]) => ({ pair: k, at }));
}

/** The table's rows from logs, or [] when the table does not exist yet. Only that one error is read as empty. */
export async function readExisting(d1) {
  try {
    return await d1(`SELECT sport, date, credits, spent_at, source FROM ${SPEND_TABLE} WHERE source LIKE 'log:%'`);
  } catch (e) {
    if (/no such table/i.test(String(e && e.message))) return [];
    throw e;
  }
}

/**
 * Create the table, insert `toInsert` one row at a time with the lib's own INSERT, then read back and compare.
 * Returns { inserted, ok, why }. A read-back that disagrees with the plan is a failure, not a note.
 */
export async function applyPlan(d1, rows, toInsert) {
  await d1(SPEND_DDL, []);
  for (const r of toInsert) await d1(SPEND_INSERT, spendParams(r.sport, r.date, r.credits, r.spent_at, r.source));
  const back = await d1(`SELECT COUNT(*) AS n, SUM(credits) AS c FROM ${SPEND_TABLE} WHERE source LIKE 'log:%'`);
  const n = Number(back[0] && back[0].n), c = Number(back[0] && back[0].c);
  const wantN = rows.length, wantC = rows.reduce((a, r) => a + r.credits, 0);
  const ok = n === wantN && c === wantC;
  return { inserted: toInsert.length, ok, why: ok ? '' : `read back ${n} rows / ${c} credits, the logs say ${wantN} / ${wantC}` };
}

const fmt = (n) => Number(n).toLocaleString('en-US');

async function liveD1(sql, params = []) {
  const res = await fetch(`${RELAY}/d1/execute`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': GATE }, body: JSON.stringify({ sql, params }),
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch (e) { throw new Error(`d1 HTTP ${res.status}: the answer is not JSON (${text.slice(0, 120)})`); }
  if (!res.ok || !body || body.success !== true || !Array.isArray(body.results)) throw new Error(`d1 HTTP ${res.status}: ${JSON.stringify(body).slice(0, 240)}`);
  return body.results;
}

async function main() {
  if (!GATE) { console.error('missing RELAY_SHARED_SECRET'); process.exit(1); }
  const logs = readApplyLogs(DIR);
  console.log(`=== backfill ${SPEND_TABLE} from ${logs.length} apply log(s) in ${DIR}/ ===`);
  console.log(`mode: ${APPLY ? '*** APPLY — writes odds_fill_spend ***' : 'DRY RUN (reads only)'}   spends no credits either way`);
  console.log(`writer live from ${WRITER_LIVE}: a run that started later records itself and is not rebuilt\n`);
  let refused = 0;
  for (const l of logs) {
    const before = Date.parse(l.start) < Date.parse(WRITER_LIVE);
    console.log(`  ${l.file}  start ${l.start}  ${String(l.attempted).padStart(3)} pair(s)  ${String(l.credits).padStart(5)} credits  `
      + (l.balanced ? (before ? 'balances' : 'balances, after the writer: not rebuilt') : `REFUSED: ${l.why}`));
    if (!l.balanced) refused++;
  }
  if (refused) { console.log(`\nREFUSING: ${refused} log(s) do not balance. Nothing was written.`); process.exit(1); }

  const rows = rowsFromLogs(logs);
  const total = rows.reduce((a, r) => a + r.credits, 0);
  console.log(`\n  rows the logs say: ${rows.length}   credits: ${fmt(total)}`);

  const existing = await readExisting(liveD1);
  const plan = planAgainst(rows, existing);
  console.log(`  already in the table: ${plan.present}   to insert: ${plan.toInsert.length}`);
  if (plan.surplus.length) {
    console.log(`\nREFUSING: the table holds rows the logs do not list (${plan.surplus.slice(0, 3).join('; ')}). Nothing was written.`);
    process.exit(1);
  }

  const twice = boughtMoreThanOnce(logs);
  console.log(`\n  pairs bought more than once across the logs: ${twice.length}  (the ledger kept the last of each; the earlier purchase left its record)`);
  for (const t of twice.slice(0, 20)) console.log(`      ${t.pair}  at ${t.at.join('  and  ')}`);
  if (twice.length > 20) console.log(`      … ${twice.length - 20} more`);

  // The window the 2026-12-06 07:35Z reading will difference, summed from the rebuilt rows and from the ledger the watches used to read.
  const FROM = '2026-12-05T07:34:27.578Z', TO = '2026-12-06T07:35:00.000Z';
  const rebuilt = ciSpendInInterval(rows.map((r) => ({ completed_at: r.spent_at, credits_used: r.credits })), FROM, TO);
  let ledgerSum = null;
  try {
    const led = await liveD1(`SELECT measured_at AS completed_at, credits_spent AS credits_used FROM odds_fill_dead_pairs WHERE measured_at >= ?`, ['2026-12-05']);
    ledgerSum = ciSpendInInterval(led, FROM, TO);
  } catch (e) { console.log(`  (the ledger could not be read for the comparison: ${String(e.message).slice(0, 100)})`); }
  console.log(`\n  window [${FROM}, ${TO}):`);
  console.log(`      rebuilt spend log : ${rebuilt.credits}   (${rebuilt.runs} call(s))`);
  if (ledgerSum) console.log(`      the ledger, as the watches read it until now : ${ledgerSum.credits}   (${ledgerSum.runs} row(s))   difference ${rebuilt.credits - ledgerSum.credits}`);

  if (!APPLY) {
    console.log(`\nDRY RUN — nothing written. Re-run with --apply to write ${plan.toInsert.length} row(s).`);
    process.exit(0);
  }
  const done = await applyPlan(liveD1, rows, plan.toInsert);
  console.log(`\n  inserted ${done.inserted} row(s). ${done.ok ? `Read back: ${rows.length} rows, ${fmt(total)} credits, as the logs say.` : `READ-BACK FAILED: ${done.why}`}`);
  console.log(`\nCOVERAGE: ${logs.length} apply log(s) in ${DIR}/, runs before ${WRITER_LIVE}. A spend by a script that wrote no log is not here, and the 2026-12-06T00:12Z probe (10 credits) is not.`);
  process.exit(done.ok ? 0 : 1);
}

// Run only as the script itself. A suffix test (`endsWith('backfill-fill-spend.mjs')`) was true of scripts/check-backfill-fill-spend.mjs too,
// so importing this module from its own check ran main() and died on the missing secret.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
