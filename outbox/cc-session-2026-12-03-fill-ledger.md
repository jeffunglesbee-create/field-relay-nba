# CC session 2026-12-03 — the ledger CC-CMD: the fill stops re-buying pairs whose remaining games cannot pay

**Date:** 2026-12-03 (about 21:50Z to 23:40Z)
**Spec:** `docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md`, started on the owner's `Start the ledger CC-CMD`, answering the decision put to them at the close of `outbox/cc-session-2026-12-03-targeted-fill.md`.
**HEAD progression:** `5a1396d0` → `86fd744e` (the code, the tests, the harness, two workflow edits) → `c056a4ce` (one harness anchor the first push stranded, section 3) → the commit that carries this entry. No `src/**` changed, so nothing deployed. **No Odds API credit was spent in this session**: the seed workflow writes D1 rows from committed logs, and the fill was run as a dry run.

## 1. Result

| | before | after |
|---|---|---|
| The next plan's first two pairs | `2026-09-19 cfb` (15 games lacking a row, 13 no-market) and `2026-09-12 cfb` (13, 12): 40 credits for at most 3 payable games | `2026-10-04 nfl` (11) and `2026-10-18 nfl` (11); neither of those two is in the plan's ten |
| Pairs the dry run skips as known-dead | 1 (`2026-05-24 la liga`) | 7 (140 credits not spent): la liga, `2026-09-03 cfb` (every remaining game no-market) and five partial CFB pairs |
| Pairs still lacking a row | 207 (4,140 credits) | 197 (3,940 credits): 9 bought, 4 of them complete, 6 newly excluded |
| Dry-run curve | 247 games, 34%, for 10 pairs / 200 credits | 96 payable games, 20% of 485, for 10 pairs / 200 credits (the 485 is what could pay; 743 games still lack `opening_odds`) |
| `odds_fill_dead_pairs` | no `no_market` column | the column exists; **19 of 19 rows measured, none NULL, sum 38** (15 + 23 + 0, the three logs' own counters) |

## 2. What was built (Tasks 1 to 6 of the CC-CMD; Task 7 is this document)

**Probe block, from HEAD, before any code.** `git log`, the classifier and its callers (Rule 13: `classifyPair` in the fill and the seed, `excludeDead` once in the fill), the check and the harness, the seed script, the seed workflow, the relay's `/d1/execute` allow-list (`odds_fill_dead_pairs` is on it; `sqlite_master` is not, so the migration cannot read the schema and uses the named error instead), and the live ledger through the Cloudflare D1 tool: the original DDL (no `no_market`) and all 19 rows, ten seeded with `matcher_fp: seeded-from-log-20260919` and nine written by the 2026-12-03 fill under `4753c1c96fec`.

**Premises (Rule 100), each tried before the build.**

| premise | status | the one command |
|---|---|---|
| `priced-zero` on 2026-09-12 cfb was "a bug in our reading" | REFUTED (in the CC-CMD as filed) | `git merge-base --is-ancestor 6249bf9a 634ff045` |
| A re-buy of the same pair under the same request, reader and matcher returns the same events | **HOLDS for the one pair measured twice**: `2026-09-12 cfb` came back as `95 event(s), 80 in window` on 2026-09-18T17:32Z and again on 2026-09-19T03:26Z. This was UNTESTED when the CC-CMD was filed; the two committed logs already held the answer | `grep "2026-09-12 cfb" outbox/targeted-odds-fill-20260918T173252Z.log outbox/targeted-odds-fill-20260919T032609Z.log` |
| matched minus priced is the per-pair no-market count | HOLDS, and only because each log says so: `events matched but unpriced : 0` in all three, and the per-pair counts sum to each run's own `matched but no h2h market` line (15, 23, 0) | `scripts/seed-dead-pairs.mjs --no-market` prints the balance for each log and refuses one that fails it |
| the weight needs a stored count | HOLDS: the count is not recoverable from the other four columns | the ledger's columns |

**Where the build differs from the CC-CMD as filed, and why.** Each is a decision, listed so the filing is not read as the spec of what ran.

- **`no-market` is a label, not a dead class.** The CC-CMD said a vendor kind. A kind excludes a pair whatever games it holds now; a game added to the date after the measurement was never among the games the count covers, and its event, if there is one, sits unmatched in the pool. Exclusion is by weight instead: the games lacking a row now, less the recorded count, only under the same request shape, never below 0, and a pair that reaches 0 is skipped under the label `no-market`. The count is still a vendor fact, so a matcher change does not expire it.
- **A partial row does not speak for games it did not measure** (not in the CC-CMD). `partial` is now a matcher class, and a `partial` row only excludes a pair while no more games lack a row than the measurement left behind (`wanted - priced`).
- **The seed updates, it does not insert.** The CC-CMD said to extend the seed; the rows already exist (ten sentinel, nine real), and `INSERT OR REPLACE` would have overwritten real fingerprints with the sentinel. `--no-market` runs a probe, an `UPDATE` that names every number the log measured and only touches a NULL column, and a read-back, and reports updated / already / no-row / conflict. The INSERT path writes the column too, because a re-run would otherwise reset it.
- **Done condition 2 as written is not what was met.** It asked for a row for `cfb` / `2026-09-12` with `no_market = 12` and a vendor-class `klass`. The row's `no_market` is 12, and its `klass` is still `priced-zero`: the backfill does not rewrite a row's class. What acts on the fact is the weight (13 lacking, 12 no-market, weight 1), which the dry run shows as one of the 100 one-game pairs and the check pins on the real figures. The CC-CMD's condition has been corrected to say this.

**Files:** `scripts/lib/dead-pairs.cjs` (`classifyPair` with a required `noMarket`, `partial` as a matcher class, `weigh`, `excludeDead`, `heaviestFirst`, `yieldCurve`, `migrateLedger`), `scripts/targeted-odds-fill.mjs` (a per-pair counter, the `no_market` column and its migration, the plan and the dry run's curve by weight, an explicit message when nothing is left, and the pair line now prints `, N no h2h`), `scripts/seed-dead-pairs.mjs`, `scripts/check-dead-pairs.mjs`, `scripts/mutate-dead-pairs.mjs`, and two workflows. `guards.yml` now runs the check, the harness and the seed self-test on every push; they ran only inside the fill and seed workflows, so a change to the classifier was first tested by a dispatch that was about to spend.

## 3. Tests, and what they were first unable to see (Rule 90)

- **Red first:** the new check against the unchanged lib and fill script printed 33 FAIL lines (no-market classes, the required count, `partial` as a kind) and then died on the first missing function. After the lib: 108 of 117, the nine failures exactly the pins on the fill's lines. After the fill's edit: 117 of 117; now **120 of 120**.
- **Mutants: 55 of 55.** The 13 older; 22 on the lib (N1 to N22); 10 on the fill script (W1 to W10), each a copy the check is pointed at through `DEAD_PAIRS_FILL`; 10 on the seed script (S1 to S10), each a copy whose own self-test is run. Nothing is mutated in place, each target has a positive control, and each anchor is asserted unique and applied.
- **The harness found the check's blind spot twice.** N15 and N16 (the curve using rows instead of weight) said NOT CAUGHT, because the curve test's pairs had weight equal to rows and so could not tell them apart; a case where they differ closed it. And N11 needed a test the CC-CMD did not list: a row that its own class would exclude is still validated.
- **Two other guards read my change wrongly, and were right to.** `check-script-created-tables` reported a table named `does`: a test comment contained the words `CREATE TABLE IF NOT EXISTS does nothing`, and the scanner takes the next word for a table name (three comments reworded). `check-empty-catches` rose from its baseline of 112 to 114, because a promise `.catch(() => null)` counts as a bare catch; the reader now throws with the HTTP status instead of turning an HTML error page into "no rows".
- **The first push went red, and the cause was mine (Rule 77).** The `guards.yml` run for `86fd744e` (47216533679) failed at `the vendor watch judges the window, not the UTC day`: 66 of 67 mutants caught, and F15 reported `anchor matched 0 times, expected 1 — NOTHING MUTATED`. F15 (`scripts/mutate-odds-daily-vs-vendor.mjs`, added earlier the same day with the watch fix) mutates the fill script's INSERT column list to prove the watch notices a producer that stops writing `measured_at`; this change added `no_market` after `measured_at` in that list, and the harness was not re-run locally after the edit. It refused to report a verdict over a mutant it could not apply, which is what it is for. Repair: `c056a4ce` re-anchors F15 and puts a comment beside the INSERT naming the harnesses that anchor on it (F14, F15, W2, W3). Every harness coupled to the fill script was then re-run as CI runs them: watch 1 self-test 91, its run check, its mutants 67 of 67 with the run check and 45 of 45 without it; pairing 145 asserts and 50 of 50 mutants; the ledger check 120 and its mutants 55 of 55; the matcher mutants 86 of 86.
- Local sweep, all ok: the check, the harness, the seed self-test, `check-script-created-tables`, `check-odds-sql-binds`, `check-empty-catches` (baseline held), `check-odds-matcher-wiring`, `check-odds-history-units`, `check-odds-calls-guarded`, `check-exposed-secrets`, `check-relay-secret-gates`, `check-no-literal-secret-writes`, `check-no-foreign-domain`, `check-ancestor-guard-census`, `check-workflow-timeouts`, `check-workflow-if-eval`.

## 4. Live proof (artifacts)

| step | run | result |
|---|---|---|
| seed, dry run (`no_market`, three logs) | 47216559716, `outbox/seed-dead-pairs-20261203T222215Z.log` | all three logs balance (15, 23, 0); all 19 rows read `column-missing` on the real ledger, the designed state before the migration |
| seed, apply | 47216702631, `outbox/seed-dead-pairs-20261203T222254Z.log` | `ledger column no_market: ADDED now`; `19 row(s): 19 updated, 0 already set, 0 with no matching ledger row, 0 in conflict`; `verdict: ok` |
| D1 `field-archive`, read back independently | Cloudflare D1 tool, SELECT only | the table's DDL now ends `measured_at TEXT NOT NULL, no_market INTEGER, PRIMARY KEY (sport, date)`; 19 rows, 0 NULL, `SUM(no_market)` 38; the seven non-zero rows are 09-03 cfb 3, 09-12 cfb 12, 09-19 13, 09-26 5, 10-03 2, 10-10 1, 10-17 2 |
| fill, dry run (`max_pairs=10 budget=200`) | 47216855025, `outbox/targeted-odds-fill-20261203T222359Z.log` | the real script ran on the migrated table: seven pairs skipped as known-dead (140 credits), `2026-09-12 cfb` and `2026-09-19 cfb` absent from the plan, a 197-pair plan (the `NOTHING LEFT WORTH BUYING` branch did not fire, correctly) |

The dry run also went through `migrateLedger` against a table that already had the column, so the `duplicate column` branch was taken on the real D1 and the run carried on: had D1's error text not matched, the run would have stopped there.

## 5. What this does not show (Rule 91)

- **The apply path of the new code has not run.** The per-pair counter, the `INSERT` that writes `no_market`, the printed `, N no h2h` and the first ledger row written by the new script are covered by the check's pins, the SQL-bind guard and the harness, not by a run, because running it spends credits. The seed's parse of the new line shape is tested on a synthetic line only. **The next apply must be read for the new line shape and for `outcomes written to odds_fill_dead_pairs : N`.**
- **The five partial CFB pairs are excluded by class, under one matcher fingerprint.** The first edit to `src/odds-name-match.js` revives them (at their real weights: 2 and 3 games for `09-19` and `09-26`, 0 for the other three), which is the design, and it also revives nothing that the recorded count rules out.
- **Two pairs near the top of the plan are probably dead and the ledger cannot say so yet.** `2026-08-22 nfl` and `2026-08-28 nfl` (10 games each, #3 and #4; ten real NFL games on each date in D1, no odds) were measured on 2026-09-19 as `272 events, 0 in window` and carry the seed's sentinel fingerprint, so the ledger re-measures them once (40 credits). One read before filing it: "in window" is `slateWindow`, a filter on each event's `commence_time` date, and `git log -L` on that function since the measurement prints no commit (the same form on `matchSlate`, which did change, prints three). The whole-file fingerprint changed four times, so it revives them for edits they do not depend on. Filed as `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md`, with three options and a recommendation; the owner chooses. Untested, and not needed for that choice: that the 272 events are the whole regular season (17 x 32 / 2).
- Every result above is for a ledger of 19 rows; the plan after a real apply is the first time the classifier meets a pair the 2026-12-03 data did not contain.
- **CI (read 2026-12-03T23:31Z):** `Repo guards` on `86fd744e` was red for the reason in section 3. On `c056a4ce` it is green, run 47222672713, 72 of 72 steps `success`, including the new `The dead-pair ledger can fail, and nothing re-buys a pair that cannot pay` (3 s) and `the vendor watch judges the window, not the UTC day` (135 s). Nothing deployed, because nothing under `src/**`, `wrangler.toml` or `workers/**` changed. A full guards run takes about 45 minutes here, so a push is not evidence of green until the job list is read.

## 6. Open items, each with its unblock

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| Read the first apply of the new code | the owner's approval of any credits | an apply run completes | its log has `, N no h2h` on every pair line and `outcomes written to odds_fill_dead_pairs : N` with N equal to the pairs attempted; `SELECT sport,date,no_market FROM odds_fill_dead_pairs WHERE measured_at > '2026-12-04'` has no NULL |
| `2026-08-22` and `2026-08-28` nfl | the owner's choice among the three options in `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md` | the owner answers | for option B, the dry run's skip list names them and `window_fp` is set on both rows in D1; for A, the apply's lines for them read `0/10 priced` under a real fingerprint |
| `opening_odds` for the nine pairs of the earlier fill | the next `odds-backfill` run | it completes | the SELECT in `outbox/cc-session-2026-12-03-targeted-fill.md`, section 7 |
