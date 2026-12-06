# CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** OPEN 2026-12-06. Found at the first re-buy of any pair (the owner's `go 300`, run 47592362067). Searched first (BUILD-ON-A): no existing CC-CMD covers the spend column. `docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md` and `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md` found `INSERT OR REPLACE` costing the ledger its `window_fp` and its fingerprint, and never traced `credits_spent`. Deadline set by the next reading it threatens: the daily-vs-vendor dispatch armed for 2026-12-06T07:35Z.
**Scope:** `scripts/targeted-odds-fill.mjs` (the writer), `scripts/lib/ci-spend.mjs` (the reader both odds watches share), a new `scripts/lib/fill-spend.mjs`, the new table's entry on the relay's `/d1/execute` allow-list in `src/index.js`, a one-time backfill, and their checks and harnesses. **Do not touch:** the dead-pair ledger's columns, classes and fingerprints; the watches' verdict rules, tolerances and windows; any cron; the request shape; the matcher.

## Why

The fill records each pair it buys with `INSERT OR REPLACE INTO odds_fill_dead_pairs` (key `sport, date`): `credits_spent` is 20 and `measured_at` is now. Both odds watches subtract that table's `measured_at` and `credits_spent` from the vendor's bill as "known CI spend" (`scripts/lib/ci-spend.mjs`, whose own comment says the row is "replaced if the pair is bought again"). A pair bought twice therefore keeps one row, and the first purchase leaves the record.

Measured 2026-12-06 on D1 `field-archive`, around run 47592362067 (15 Bundesliga pairs re-bought, 300 credits): 213 ledger rows and `SUM(credits_spent)` 4,260 before, 213 and 4,260 after. 300 credits were spent and 0 were added. The 15 rows now read `measured_at` 2026-12-06T01:18Z; the purchases of 2026-12-05 at about 23:25Z to 23:28Z are no longer anywhere in the table.

What it does to the watches: any window holding both purchases under-counts known CI spend by 300 (and by 10 more for the unmetered probe of 00:12Z). The daily-vs-vendor rule is `residual = vendor − ours − known CI`, a breach when the residual is positive and above `max(50, 5% of the vendor's window)`. Its last reading was 2026-12-05T07:34:27Z at vendor 1,735. At 07:35Z the vendor counter should be near 6,800, so the tolerance is about 254 and the error about 310: that reads `counter-under-counts`, the breach the family exists to catch, and it would be false. (An estimate: the 07:35Z operands are not known yet.) The pairing-rate watch, last read 2026-12-05T19:01Z with tolerance 50, reads about 310 UNEXPLAINED at its next reading.

## Premises, each with the one command that tests it (Rule 100)

| premise | status | the command |
|---|---|---|
| A re-bought pair loses its earlier spend from the ledger | **HOLDS 2026-12-06** | `SELECT COUNT(*), SUM(credits_spent) FROM odds_fill_dead_pairs` before and after the run: 213 / 4,260 both times |
| The watches read that table by `measured_at` | HOLDS | `CI_SPEND_SOURCES` in `scripts/lib/ci-spend.mjs`: `SELECT measured_at AS completed_at, credits_spent AS credits_used FROM odds_fill_dead_pairs` |
| Nothing else holds the earlier purchases | UNTESTED | the eleven apply logs in `outbox/` list every pair attempted and the run's credits; their pairs and credits must balance (234 pairs, 4,680 credits), and the ledger's rows must each appear in them |
| Before today no pair had been overwritten, so only today's 300 are missing from the live windows | UNTESTED | the backfill's dry run: pairs that appear in more than one log |
| The 07:35Z reading would read a breach | UNTESTED, an estimate | read the reading itself; do not dispatch the watch early (it stores a baseline) |

## Options

- **A. An append-only spend log, read by the watches.** One row per billed call, never replaced; the ledger stays the state table. The right shape: the watches need spend by time, the ledger is keyed by pair.
- **B. Accumulate `credits_spent` in the ledger row.** Rejected: it moves both purchases to the later timestamp, which is wrong in the other direction for any window that splits them.
- **C. Suppress or re-baseline the 07:35Z reading.** Rejected: that explains a failure instead of fixing it (Rule 77), and the next re-buy repeats it.
- **D. A compensating ledger row for the lost 300.** Rejected: a data patch for a code defect, in a table the planner reads.

## Tasks

1. **Red first.** A check that runs the fill's own ledger write twice for one pair and the reader's own SQL in SQLite (`node:sqlite`, as `scripts/check-monthly-atomic.mjs` does) and reads 20 where 40 was spent. Artifact: its failing output on the unfixed code.
2. **The table and the writer.** `scripts/lib/fill-spend.mjs` (DDL, INSERT, row builder), the fill records one row per billed call right after the response, prints a reconciliation line, and exits 1 when a spend row could not be written. The table goes on the relay's allow-list.
3. **The reader.** `CI_SPEND_SOURCES`' second source reads `odds_fill_spend`; both watches' pins and the run check's stub follow.
4. **Mutate first, then trust.** `scripts/mutate-fill-spend.mjs`, and the two existing harnesses whose anchors name the old columns (`scripts/mutate-odds-daily-vs-vendor.mjs` F14, F15), each anchor asserted unique and applied.
5. **The backfill.** `scripts/backfill-fill-spend.mjs` and its workflow, dry run first: rebuild the spend history from the eleven apply logs, balance each log, and insert what is missing. Artifact: D1 `COUNT(*)` and `SUM(credits)` equal to the logs' totals, and the window `[2026-12-05T07:34Z, 2026-12-06T07:35Z)` summing 4,220, which the old reader gives as 3,920.
6. **Deploy, then run the backfill, then read it back.** The relay deploy must be `success` before the DDL can run: an unlisted table answers 403.
7. **Outbox manifest last (Rule 87.5).**

## Done condition (artifacts)

1. Task 1's red output and the same check green.
2. `Repo guards` and `Deploy RELAY Worker` `success` on the commit that carries the fix.
3. D1: `odds_fill_spend` holds 234 rows and 4,680 credits (the apply logs' own totals), and the 2026-12-05T07:34Z to 2026-12-06T07:35Z window sums 4,220.
4. A re-buy keeps both spends: shown by the check on the real SQL, and by the next real purchase's two rows for one pair.
5. The 07:35Z reading, or the pairing-rate reading, read with the new source (`known CI spend` including the 300).
