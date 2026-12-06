# CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** PARTIAL 2026-12-06. Built, deployed and backfilled the same day it was found, and read back from D1: the table held 234 rows and 4,680 credits, and the window the 07:35Z reading differences summed 4,220 where the old reader gave 3,920. **Shown live since:** the writer. The owner's `go 80` EFL Cup purchase (run 47603100275, 03:33Z) re-bought four pairs and the fill wrote their four rows itself (ids 235 to 238): each pair holds two spend rows and 40 credits where the ledger holds one row and 20, so a re-buy keeps both spends (Done condition 4). The table reads 238 rows, 4,760 credits and 4,300 in the 07:35Z window. **Not yet shown live** (Rule 91): the first watch reading through the new source, armed for the 07:35Z dispatch and the 20:15Z check (their prompts carry the new numbers) and named in Done condition 5. Searched first (BUILD-ON-A): no existing CC-CMD covers the spend column. `docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md` and `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md` found `INSERT OR REPLACE` costing the ledger its `window_fp` and its fingerprint, and never traced `credits_spent`.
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

## Results (2026-12-06)

**Task 1, red first.** `scripts/check-fill-spend.mjs` on the unfixed reader and the unwired fill: 10 pass, 14 fail. The window holding both purchases read `{"credits":20,"runs":1}` where 40 was spent; the earlier purchase alone read 0 where 20 (the ledger had lost it); five calls over three pairs, two of them bought twice, read 60 where 100; the reader named `odds_fill_dead_pairs`; the fill had no spend call. After the fix: 26 pass.

**Tasks 2 to 4, commits `8737a1c5` and `d963d2bf`.** `scripts/lib/fill-spend.mjs` (DDL, INSERT, row builder; one row per billed call, no key on the pair, no `OR REPLACE`); the fill records a row right after each billed answer and before it is judged, prints `spend rows recorded N (N x 20 credits) = credits spent`, and ends the run red when a row is missing, after the log is complete; `CI_SPEND_SOURCES` reads `odds_fill_spend`, which both watches share; `odds_fill_spend` is on the relay's `/d1/execute` allow-list; the fill workflow's gate runs the spend check and its harness before the Fill step. Mutants: `scripts/mutate-fill-spend.mjs` 25 of 25 (15 for the spend log, 10 for the backfill), S1 being the old reader and caught on the sum, not by a crash. **The harness caught two vacuous pins of mine**: `includes('credits')` is also true of `credits_billed` and of `id AS credits_used`, so F4 and F14 in `scripts/mutate-odds-daily-vs-vendor.mjs` said NOT CAUGHT until the pins became word-boundary and alias-exact; it is 67 of 67 now, and the pairing-rate harness 50 of 50. Every `guards.yml` step that can run offline was run on the staged tree before the push: 72 steps, 68 passed, 0 failed, 4 skipped (a secret, the network, the 20-minute college-basketball step).

**Task 6, deploy.** Run 47596514602 (`Deploy RELAY Worker`) on `8737a1c5`: `success`, the `deploy` job 182 of 182 and `verify` 19 of 19; `Repo guards` run 47596514682: `success`. `d963d2bf` (workflow only) needs no deploy.

**Task 5, the backfill.** `backfill-fill-spend.yml`, dry run 47600104276 (`outbox/backfill-fill-spend-20261206T024849Z.log`), then apply 47600145806 (`outbox/backfill-fill-spend-20261206T024917Z.log`). All eleven apply logs balance (234 pairs, 4,680 credits, 20 a call); 17 pairs were bought more than once, 15 of them the Bundesliga pairs of 2026-12-05 and 2026-12-06 and two CFB pairs from September and 2026-12-05. The dry run read the window both ways on live D1: **4,220 from the rebuilt rows (211 calls), 3,920 from the ledger the watches had been reading, a difference of 300**, exactly the prediction. Verified in D1 by a separate query (Rule 89): `odds_fill_spend` 234 rows, 4,680 credits, 2026-09-16T01:24:41Z to 2026-12-06T01:18:14Z, 11 sources, 17 pairs with more than one row; the window sums 4,220 in 211 calls; the ledger is unchanged (213 rows, 4,260 credits). No watch ran between the reader's push (02:07Z) and the backfill (02:49Z), so none read the missing table.

**What the premises came to.** HOLDS: the ledger loses a re-bought pair's earlier spend (213 rows and 4,260 before and after). HOLDS: nothing else held it (the apply logs balance, and in D1 all 213 ledger rows have a spend row; the one spend pair with no ledger row is `ipl 2026-05-09`, the first probe of 2026-09-16, before the ledger existed). CORRECTED: before today two pairs had already been overwritten in September (`cfb 2026-09-12` and `cfb 2026-09-05`, 120 credits), which no open window sees and which the log now holds. UNTESTED, still: the 07:35Z reading itself.

**Done condition 4, the writer's first real purchase (2026-12-06, 03:33Z).** The owner's `efl cup buy approved, go 80` bought four pairs that had been bought before (run 47582344435, the 12-05 tranche of 70 pairs): run 47603100275, `outbox/targeted-odds-fill-20261206T033305Z.log`, `spend rows recorded : 4 (80 credits) = credits spent (balances)`, the run `success`. D1, read after the run (`outbox/efl-cup-rebuy-2026-12-06.json`): the writer's rows are ids 235 to 238, 20 credits each, `source = targeted-odds-fill`, `spent_at` 03:33:06.720Z to 03:33:08.232Z, one per billed call, written before the answer was judged. **A re-buy keeps both spends, on live data:** each of the four pairs holds two spend rows and 40 credits (the 12-05 row, backfilled from `outbox/targeted-odds-fill-20261205T232537Z.log` as ids 68, 54, 43 and 45, and the new one) while `odds_fill_dead_pairs` holds one row and 20 credits for it. The ledger's `SUM(credits_spent)` is 4,260 over 213 rows after the purchase exactly as it was before it, so the reader both watches used until 2026-12-06 would have seen +0 for these 80 credits. The table reads 238 rows and 4,760 credits (21 pairs bought more than once), and the window the 07:35Z reading differences sums 4,300. The vendor's counter moved by exactly 80 (6,758 at 03:24:15Z, 6,838 at 03:33:33Z) while the relay's own counter did not move.

**Not shown (Rule 91).** The writer's live proof is the paragraph above. No watch has read the new source: the daily-vs-vendor dispatch armed for 07:35Z and the pairing-rate reading are the live proof of the reader. The probe of 2026-12-06T00:12Z (10 credits) is in no record and sits inside the pairing watch's tolerance.

**Adjacent, not touched (Rule 69).** The daily watch's log line still says `pair(s)` for the fill's share and the run check pins it; each row is a call now, so a pair bought twice counts twice. `scripts/diagnose-cfb-name-join.mjs` prints `20 credits spent` for a request that bills 10 (`docs/CC-CMD-2026-12-05-matcher-leaves-48-games-unpriced.md`, Results).

