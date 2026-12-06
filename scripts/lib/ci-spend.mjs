// CI credits inside a time window, shared rather than copied.
//
// Extracted from watch-odds-pairing-rate.mjs on 2026-09-19 so the
// daily-vs-vendor watch can subtract the same number the same way. A second
// copy would drift, and the two watches would then disagree about how much of
// a discrepancy is already explained — which is the one thing they must agree
// on to be read side by side.
//
// Importing it from the pairing watch directly is not an option: that file's
// live half runs at module top level, so an import would fire its network
// calls. Extraction is the fix, not a wrapper.
import { asUtc } from './utc.mjs';
import { SPEND_TABLE } from './fill-spend.mjs';

// WHERE THE RUNNER SCRIPTS THAT BILL THE VENDOR WRITE DOWN WHAT THEY SPENT.
//
// Two scripts run in GitHub Actions and call the vendor directly, so neither
// goes through consumeOddsCredit and the ledger never sees their credits. Each
// records itself, in a different table, and a window's known CI spend is the sum
// over BOTH. Reading only the first (the state until 2026-12-03) turned every
// approved targeted fill into a breach: the owner approved 180 credits that day
// (runs 47197392638 and 47197397747), the vendor billed 183 against a ledger
// that grew by 3, and both watches would have called the 180 UNEXPLAINED — the
// pairing watch with a message that says a guard has stopped guarding.
//
//   odds-backfill       odds_backfill_progress   one row per processed date;
//                       completed_at is SQLite's `YYYY-MM-DD HH:MM:SS` (UTC, no zone)
//   targeted-odds-fill  odds_fill_spend          one row per billed call, appended and
//                       never replaced; spent_at is toISOString(), credits is
//                       PER_CALL_COST (20). NOT odds_fill_dead_pairs: that is the fill's STATE,
//                       one row per pair written with INSERT OR REPLACE, so a pair bought a
//                       second time lost its first purchase from this sum. Measured 2026-12-06:
//                       15 pairs re-bought for 300 credits left SUM(credits_spent) at 4,260 before
//                       and after (docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md)
//
// Each statement takes ONE parameter (a `YYYY-MM-DD` lower bound; the window is
// applied afterwards by ciSpendInInterval) and returns the columns under the same
// two names, so one function sums rows from either. The lower bound is compared as
// text, which orders both timestamp shapes correctly.
//
// STILL A LOWER BOUND. A runner script that records nothing is not in this list.
// The producer's side of the contract (the table and the two columns this reads)
// is pinned by scripts/check-fill-spend.mjs, which runs the real statements in SQLite,
// and the shared names live in scripts/lib/fill-spend.mjs, so a rename fails a check
// instead of quietly subtracting zero.
export const CI_SPEND_SOURCES = [
  { name: 'odds-backfill',
    sql: 'SELECT completed_at, credits_used FROM odds_backfill_progress WHERE completed_at >= ?' },
  { name: 'targeted-odds-fill',
    sql: `SELECT spent_at AS completed_at, credits AS credits_used FROM ${SPEND_TABLE} WHERE spent_at >= ?` },
];

export function ciSpendInInterval(rows, fromISO, toISO) {
  const from = Date.parse(fromISO), to = Date.parse(toISO);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return { credits: 0, runs: 0, undated: 0 };
  let credits = 0, runs = 0, undated = 0;
  for (const r of rows || []) {
    const at = asUtc(r.completed_at);
    // A row with no usable timestamp cannot be placed in or out of the window.
    // It is COUNTED SEPARATELY, never silently treated as outside it — that
    // would inflate the subtraction and shrink the residual on no evidence.
    if (!Number.isFinite(at)) { undated++; continue; }
    if (at < from || at > to) continue;
    const c = Number(r.credits_used);
    if (!Number.isFinite(c)) { undated++; continue; }
    credits += c; runs++;
  }
  return { credits, runs, undated };
}
