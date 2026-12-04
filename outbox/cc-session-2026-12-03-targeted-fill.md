# CC session 2026-12-03 — the owner-approved targeted odds fill, and the watch defect it exposed

**Date:** 2026-12-03 (20:20Z to about 21:30Z)
**Approval, verbatim:** the owner's `spend approved`, answering "the targeted-fill spend (10 pairs, 200 credits) still needs your approval".
**HEAD progression:** `99d1d29b` (the dry run's log) → `e6ea75af` (the watch fix) → the commit that carries this entry. The watch fix and this entry are on `main`; no `src/**` changed, so no deploy.
**What was spent:** 180 Odds API credits, nine pairs, in two runs. 20 credits of the approval were deliberately not spent (section 3).

## 1. Result

| | |
|---|---|
| Credits billed | **180** (vendor `requests_used` 1023 → 1206 is +183; our ledger 711 → 714 is +3, one `fetchSportOddsLive` call; the difference is the fill) |
| `odds_history` rows written | **206** (CFB 170, NFL 36), every one priced on both sides, snapshot 11:55:36Z of its date (before kickoff) |
| Games the nine pairs held | 234 (CFB 198, NFL 36) |
| Not priced | 28: 23 matched events with no h2h market in any bookmaker, 5 games with no matching event |
| Vendor credits left this month | 98,794 of 100,000 (the Worker's own ceiling is 85,000 a month, 3,800 a day; the fill does not pass through it) |
| Cost per row | CFB 0.71 credits, NFL 1.67 |

Per pair, from the run logs and the ledger rows D1 holds (`odds_fill_dead_pairs`, measured 20:48:59Z to 20:49:48Z, `credits_spent` 20 each):

| pair | games | matched | priced | no h2h | rows in D1 | class |
|---|---|---|---|---|---|---|
| 2026-09-26 cfb | 40 | 37 | 32 | 5 | 32 | partial |
| 2026-09-19 cfb | 38 | 36 | 23 | 13 | 23 | partial |
| 2026-10-03 cfb | 33 | 33 | 31 | 2 | 31 | partial |
| 2026-10-10 cfb | 31 | 31 | 30 | 1 | 30 | partial |
| 2026-10-17 cfb | 30 | 30 | 28 | 2 | 28 | partial |
| 2026-10-24 cfb | 26 | 26 | 26 | 0 | 26 | complete |
| 2026-09-20 nfl | 13 | 13 | 13 | 0 | 13 | complete |
| 2026-10-11 nfl | 12 | 12 | 12 | 0 | 12 | complete |
| 2026-09-27 nfl | 11 | 11 | 11 | 0 | 11 | complete |

The CFB log's own balance reads `games matched 193 = priced 170 + unpriced 0 + no-market 23 (balances)`; the NFL log's `36 = 36 + 0 + 0`.

## 2. Probe block (what was read, from HEAD, before any spend)

1. `git log --oneline -5` at `a2ba77f3`, then fast-forward to the dry run's log commit.
2. The workflow and script read in full (`.github/workflows/targeted-odds-fill.yml`, `scripts/targeted-odds-fill.mjs`): `PER_CALL_COST = 20`, one vendor call per sport-date pair, a 12:00Z snapshot, `apply` false by default, `budget` refuses a plan over it, no `concurrency` group.
3. Every odds CC-CMD that touches the fill had its Status and holds read (BUILD-ON-A): `2026-10-19-cfb-saturday-coverage-and-join-probe` (DONE 2026-11-01), `2026-10-19-cfb-stage2-wrong-pair`, `2026-10-19-odds-history-american-converted-twice`, `2026-10-23-odds-spend-without-need` (DONE), `2026-10-23-odds-ceiling-prerequisites` (DONE), `2026-10-13-vendor-residual-window` (DONE), `2026-10-18-odds-charge-survives-cancellation` (DONE), `2026-10-23-odds-guard-accounting-edges`, `2026-09-11-odds-identity-join-cfb` (status corrected 2026-10-19), `2026-09-19-daily-vs-vendor`. The only VOID window found (the calendar experiment, 2026-11-08 to 11-23) ended before today. **No hold or ruling forbids the fill.** The standing rule that no Odds API call is made without the owner's approval is the one that applied, and it was met.
4. The dry run, run 47195392530 (`outbox/targeted-odds-fill-20261203T202901Z.log`): `max_pairs=10 budget=200` → plan of 10 pairs = 200 credits, 247 games of 734 (34%); seven CFB Saturdays and three NFL Sundays; 207 pairs still lacking any row, 4,140 credits for all of them; one pair skipped as known-dead (`2026-05-24 la liga`, `vendor-exhausted`).
5. The earlier applies' logs (2026-09-18 and 09-19) read for per-pair yield. The 09-19 run's CFB pairs priced 99-100% (`09-05` 67 of 68, `08-29` 8 of 8) and its NFL pair `09-13` 13 of 13; the CFB CC-CMD records the 12:00Z snapshot pricing 35 of the 42 pre-22:00Z kickoffs of `09-12`.
6. Vendor and ledger figures read before and after through `GET /budget/odds` (section 4). Rows and ledger read from D1 `field-archive` with SELECTs.

## 3. A premise refuted before it cost 20 credits (Rule 100)

The plan's seventh pair was `2026-09-12 cfb`, 13 games. **Premise: 20 credits will price them. Refuting command:** the 09-19 apply's log, and whether its reader already iterated every bookmaker.

- `outbox/targeted-odds-fill-20260919T032609Z.log`: `2026-09-12 cfb 95 event(s), 80 in window -> 12 by name + 0 by elimination, 0/13 priced`; the run's balance: `matched but no h2h market: 15`, `events matched but unpriced: 0`. That pair was bought there and priced nothing.
- `git merge-base --is-ancestor 6249bf9a 634ff045` exits 0: the all-bookmakers reader (committed 2026-09-19T02:41:40Z) is an ancestor of that apply run's head. So 12 matched events carried no h2h market in any bookmaker.
- The ledger's own header calls that pair "a bug in our reading, not an absence in their data". The log refutes it.

**Decision:** the nine other pairs were dispatched as two capped runs, `sport=cfb max_pairs=6 budget=120` (run 47197392638) and `sport=nfl max_pairs=3 budget=60` (run 47197397747), 180 credits, inside the approved 200. The tenth slot was the known-dead pair and is unspent. A replacement pair is the owner's to approve; the marginal pair is about 10 games for 20 credits.

## 4. Measured spend

| | vendor `requests_used` | vendor remaining | ledger `monthly.used` | ledger `daily.used` |
|---|---|---|---|---|
| before, `provider.checked_at` 2026-12-03T20:43:18.845Z | 1023 | 98,977 | 711 | 164 |
| after, `provider.checked_at` 2026-12-03T20:50:44.765Z | 1206 | 98,794 | 714 | 167 |
| difference | +183 | −183 | +3 | +3 |

183 − 3 = 180 = nine pairs × 20. The runs: dispatched 20:34:31Z and 20:34:33Z, both queued about 14 minutes for a runner, ran 20:48:48Z to 20:49:55Z.

## 5. The defect the spend exposed, and its fix

**Defect.** Both odds watches subtracted only `odds_backfill_progress` as known CI spend. The fill bills the vendor from a runner too and, by design, writes no progress row; it records each pair in `odds_fill_dead_pairs`. So the fill above would have read:

- in `watch-odds-daily-vs-vendor.mjs`: vendor +183 against a ledger +3 is a residual of 180 against a tolerance of `max(50, 5% of 183)` = 50, so `counter-under-counts`, exit 1 (this is the breach verdict);
- in `watch-odds-pairing-rate.mjs`: 180 UNEXPLAINED credits, `failed = true`, with the text "the signature of a guard that stopped guarding".

The CC-CMD for the first watch (`docs/CC-CMD-2026-09-19-daily-vs-vendor.md`, Task 3) had named the gap and chosen to print it as a lower bound rather than close it. The next reading of each watch takes its window from the reading before it, so the fill falls inside that window: the schedules are `10 0 * * *` and `0 11 * * *`, and the latest readings on file before the fill were 2026-12-02T21:26Z and 2026-12-03T13:04Z.

**Red first (Rule 90).** The stub relay in `scripts/check-odds-daily-vs-vendor-run.mjs` was made to answer each CI table on its own, and four cases were added using the real figures. On the unfixed watch: the real-figures case exited 1 with `counter-under-counts` where it wanted `tracks-the-bill`, the backfill-plus-fill case and the unreadable-fill-table case failed, and the control (a fill of 180 outside the window still breaches) passed. The 11 older cases passed with the new stub.

**The live path, checked in source (a cross-boundary fact, not assumed).** Both watches read the fill's table through the relay's `POST /d1/execute`, which refuses a table that is not in its `ALLOWED_TABLES` (`src/index.js`, the 403 `table not allowed`). `odds_fill_dead_pairs` is on that list, and the route checks the first table name in the statement, which is the one the fill's SQL names. The fill's own dry run read the same table through the same route (`pairs skipped as known-dead : 1`).

**Fix, commit `e6ea75af`** (one change, six files):

- `scripts/lib/ci-spend.mjs`: `CI_SPEND_SOURCES`, the two statements, shared by both watches. The fill's is `SELECT measured_at AS completed_at, credits_spent AS credits_used FROM odds_fill_dead_pairs WHERE measured_at >= ?`.
- `watch-odds-daily-vs-vendor.mjs`: reads every source; a source that cannot be read fails the run (`ci-unreadable`), never "no fill"; the log prints `of which targeted-odds-fill : N (M pair(s))` beside the total; the printed COVERAGE no longer says the fill is invisible.
- `watch-odds-pairing-rate.mjs`: `knownCiSpend` sums both tables and throws on a source that was not read; the live half reads the fill's table (`d1()` throws on failure) and passes it.
- Pins in the self-tests: the two sources' names and shape; the producer's side of the contract, read from the real `scripts/targeted-odds-fill.mjs` (the table and both columns in its `CREATE TABLE` and in the `INSERT` that records a pair); both timestamp shapes (SQLite's and `toISOString()`) placed in one window; the real 2026-12-03 readings (vendor 1023 → 1206, ledger 711 → 714) explained by 180 and a breach without it.

**Results.** Run check 15 of 15; watch 1 self-test 91 of 91; pairing self-test passes. Mutation: watch 1 with its lib and the fill script **67 of 67** with the run check (**45 of 45 as `odds-daily-vs-vendor.yml` runs it, without `--with-run`**, 22 run-only mutants skipped by design); pairing **50 of 50**. The harness now mutates the lib and the producer as well as the watch.

**Two harness findings worth keeping.**
- Three older mutants (W14, X8, X9) came back `anchor matched 0 times ... NOTHING MUTATED` because the lines they named had moved. The harness refused them instead of reporting a pass; they were re-anchored.
- The two pairing wiring pins first quoted the text they searched for, so they matched themselves and stayed true with the line deleted. Mutants K3 and K4 said NOT CAUGHT. The pins became regexes (a regex literal's source is the escaped form, which it does not match) and both are caught.

**Guards run locally** (all `ok`): `check-script-created-tables` (self-test and real), `check-odds-sql-binds` (self-test, mutate, real), `check-empty-catches` (self-test and the real census, holding at its baseline of 112), `check-odds-matcher`, `check-odds-matcher-wiring`, `check-odds-history-units`. `mutate-odds-matcher.mjs` mutates `scripts/lib/ci-spend.mjs` (M39, M40, anchors still unique in the edited lib) and ran in full: **86 of 86 mutations caught**, exit 0.

## 6. Found while here: the next fill is a trap

The same evidence as section 3 applies to the leftovers of today's fill. `partial` is not a dead class in `scripts/lib/dead-pairs.cjs`, so the five partial pairs are not excluded, and the next heaviest-first plan opens with `2026-09-19 cfb` (15 games lacking a row, 13 of them no-market) and `2026-09-12 cfb` (13, 12 no-market): 40 credits for at most 3 recoverable games. Of the 28 games still lacking a row across today's five partial pairs, 23 are no-market. **Filed, not built:** `docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md` (Rule 87.4), with the premise table, the probe block, seven tasks and four artifact done conditions. Until it lands, a fill should not be run as plain heaviest-first: read the dry run and drop `2026-09-12 cfb` and `2026-09-19 cfb`.

## 7. What this does not show (Rule 91)

- **The coverage of the fill is 9 of 207 pairs and 206 of 734 games.** The rest of the gap (198 pairs, about 528 games, 3,960 credits at 20 a pair, 99 pairs of them one game each) is unpurchased and needs its own approval.
- **`opening_odds` is not yet stamped for these games.** The rows are in `odds_history`; the sync that copies them into `regular_season_games.opening_odds` runs inside `odds-backfill` (cron `0 10 * * *`, `syncOddsToGameTables`). Unblocked when the next backfill run completes. Verify: `SELECT COUNT(*) FROM regular_season_games WHERE opening_odds IS NULL AND ((sport='cfb' AND date IN ('2026-09-19','2026-09-26','2026-10-03','2026-10-10','2026-10-17','2026-10-24')) OR (sport='nfl' AND date IN ('2026-09-20','2026-09-27','2026-10-11')))`, expected to fall from 234 to about 28 (the no-market and unmatched games). The column and sport spellings there are from the CC-CMD tables, not probed this session; probe the table first.
- **The live proof of the watch fix is the next scheduled reading of each watch**, not this session: the sandbox cannot reach the relay's `/d1/execute`, and dispatching the daily-vs-vendor workflow would split the next vendor window (its CC-CMD's "Do not"). Expected artifact: `known CI spend` of at least 180 and `of which targeted-odds-fill : 180   (9 pair(s))` in the next `outbox/odds-daily-vs-vendor-*.log` whose window contains 2026-12-03T20:49Z, and `of which the fill : 180` in the next `outbox/odds-pairing-rate-*.log`, with neither a `counter-under-counts` verdict nor a `spend_escaped_the_ledger` failure for that window.
- **The fill's `credits_spent` is a constant, 20 a recorded pair**, not the vendor's own figure; today it equalled the vendor's (180 recorded, 180 measured). A pair the script failed to record would be missing from the subtraction (it warns, and the run's `outcomes written to odds_fill_dead_pairs` line shows the count: 6 and 3 today).
- **CI (read 2026-12-03T21:43Z):** `Repo guards` succeeded on both commits, 71 of 71 steps each: run 47203059819 on `e6ea75af` and run 47204497941 on this entry's docs commit `b1e9b35d`. The watch step (self-test, stub-relay run check, 67-mutant harness with `--with-run`) took 143 s. `FIELD Outbox to Drive` delivered this document (run 47204497856). Nothing deployed, because nothing under `src/**`, `wrangler.toml` or `workers/**` changed. A full guards run takes 28 to 48 minutes here (the college-basketball step alone is about 19), so a push is not evidence of green until the job list is read.

## 8. Open items, each with its unblock

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| `opening_odds` stamped for the nine pairs | the next `odds-backfill` run | it completes (cron 10:00Z, lands late) | the SELECT in section 7 |
| Live proof of the watch fix | the watches' next scheduled readings | `odds-daily-vs-vendor` and `odds-pairing-rate` write their next logs | the two log lines in section 7 |
| The ledger trap | nothing | the owner or the next session starts it | `docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md`, done conditions 1-4 |
| The other 198 pairs | the owner's approval of any further credits | the owner approves a number | a dry run first, read, then the capped apply |

A one-shot self check-in is scheduled for 2026-12-04 to read the first two rows (see the HANDOFF entry).

## 9. Update 2026-12-04 (read at 20:03Z by the daily watch read; the open items of section 8)

| item | result | artifact |
|---|---|---|
| `opening_odds` stamped for the nine pairs | **DONE, and the number is the predicted one.** The 18:49Z `odds-backfill` ran its sync. Of the 234 games the nine pairs held, 28 are still NULL: cfb 09-19 15, 09-26 8, 10-03 2, 10-10 1, 10-17 2; the three NFL dates and cfb 10-24 are 0. Those are the leftovers the ledger counts (23 no-market + 5 unmatched) | D1 `field-archive`, SELECT of `regular_season_games` grouped by sport and date, 2026-12-04T20:05Z |
| Live proof of the watch fix, pairing watch | **PROVEN.** `outbox/odds-pairing-rate-20261204T193338Z.log`: provider billed 586, our ledger 314, escaped 272, `known CI spend : 280 (10 CI row(s) in window: backfill runs and targeted-fill pairs)`, `of which the fill : 180 (9 pair(s), odds_fill_dead_pairs)`, `UNEXPLAINED : -8 (tolerance 50)`; the run is green. Without the fix this window reads 172 unexplained against a tolerance of 50. It also proves, live, the route, the table and both columns the watches read | the log |
| Live proof of the watch fix, daily-vs-vendor | **NOT PROVEN, and not obtainable for this fill.** The reading whose window held the fill (`odds-daily-vs-vendor-2026-12-04T0059.log`) was refused as `window-drift`: 27.6 h after the previous reading, against an allowance of 22 to 26. A refused window reads no CI rows, so the fill's subtraction was never exercised there. Its logic is proven offline only (the stub-relay run check, 15 cases, and the mutants). The next reading's window starts after the fill | the log |
| `Repo guards` for the docs commit `8fe43191` | success (run 47228259311) | `gh api .../actions/runs/47228259311` |

The `odds-daily-vs-vendor` run is red on `Has any watch stopped judging?`: three refusals in a row (month-boundary 12-01, window-drift 12-02 and 12-04). The cause is the schedule, not the fill: the 12-03 tick never ran, the 12-02 tick landed 21 h late, and `odds-site-drift` has no run between 12-03T01:10Z and 12-04T03:38Z. The streak clears if the next reading lands 22 to 26 h after 12-04T00:59Z; if it does not, the series needs a rule for choosing which two readings to difference, which is a CC-CMD and not a patch.

The one-shot check-in `trig_01LECYVpxnuhzz1biaS2qdtF` (2026-12-04T21:30Z) is deleted: every item it was to read has been read.
