# CC session 2026-12-04 — option B: a `none-in-window` ledger row expires with the window code, not the whole matcher file

**Date:** 2026-12-04 (about 20:30Z to 22:30Z)
**Spec:** `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md`, started on the owner's `Go with option B`, answering the decision put to them at the close of `outbox/cc-session-2026-12-03-fill-ledger.md`. A second CC-CMD was found and built on the way: `docs/CC-CMD-2026-12-04-fill-spends-after-its-own-gate-fails.md`.
**HEAD progression:** `d5dd8298` → `a6aab7b7` (the window class: lib, fill, seed, workflow, tests, harness) → `6ef08f5b` (the fill's spend step no longer runs after a failed gate) → the commit that carries this entry. Runner commits between them (`da2ef8f0`, `0acc2e4d`, `ef1f9091`, `f2c8f607`, `f7ac59bc`) are the health check's result and the logs of the dispatches below. No `src/**` changed, so nothing deployed. **No Odds API credit was spent.**

## 1. Result

| | before | after |
|---|---|---|
| `2026-08-22 nfl` and `2026-08-28 nfl` (10 games each) in the next plan | 3rd and 4th: 40 credits for a result already measured (0 events in window) | skipped as known-dead under `none-in-window`; the plan opens `2026-10-04 nfl` |
| What revives a `none-in-window` row | any edit to `src/odds-name-match.js`; and these two rows carried the seed's sentinel, so they never excluded anything | an edit to `nextDay` or `slateWindow`, and nothing else |
| Pairs the dry run skips as known-dead | 7 (140 credits not spent) | 9 (180) |
| The ledger in D1 | 19 rows, no `window_fp` | the column exists; 2 rows stamped `67de3b0dc758` (both NFL rows, class `none-in-window`); the other 17 rows are not window class |
| The matcher fingerprint's failure mode | an unreadable matcher file returned the string `'unreadable'`, which two broken runs would agree on | one read, no fallback: a run that cannot say which code it measures under stops before its first call |

## 2. What was built

**Probe block, from HEAD, before any code (Rule 87).** `git log` for the matcher (four commits since the measurement), `sed` of `nextDay` and `slateWindow`, the fill's `inWindow` and `events` expressions, every consumer of `migrateLedger` and every anchor on the fill's INSERT (`grep`: one outside the files edited, `mutate-odds-daily-vs-vendor.mjs` F15), the ledger's `none-in-window` rows in D1 (exactly two), and the window fingerprint at every matcher version since the measurement.

**Premises (Rule 100), each tried before the build.**

| premise | status | the one command |
|---|---|---|
| A `none-in-window` result depends only on `slateWindow` | **REFUTED as filed, and corrected**: `slateWindow` calls `nextDay`, so the set is `nextDay` and `slateWindow` | `sed -n '261,290p' src/odds-name-match.js` |
| `in_window` in the ledger is `slateWindow(...).length` and nothing else | HOLDS, and is now pinned as text: `matchSlate` declares the pool once from `slateWindow`, reports `pool.length`, nothing resizes it, and the fill passes `slate.poolSize` and `events.length` | `grep -nE 'poolSize\|slateWindow\(' src/odds-name-match.js scripts/targeted-odds-fill.mjs` |
| The window code is unchanged since the 2026-09-19 measurement | HOLDS: six versions of the file in effect since two hours before it, all `67de3b0dc758` | `node` over `git log` and `git show`, run locally on this repository's real history and in CI |
| The ledger's `none-in-window` rows are exactly the two NFL ones | HOLDS | `SELECT … WHERE klass = 'none-in-window'` through the Cloudflare D1 tool |

**Commit `a6aab7b7`** (`scripts/lib/dead-pairs.cjs`, `scripts/targeted-odds-fill.mjs`, `scripts/seed-dead-pairs.mjs`, `.github/workflows/seed-dead-pairs.yml`, `scripts/check-dead-pairs.mjs`, `scripts/mutate-dead-pairs.mjs`, `scripts/mutate-odds-daily-vs-vendor.mjs`):

- `none-in-window` is kind `window`. `stillDead` compares the row's `window_fp` with the run's, and a row that was never stamped excludes nothing (absent, null and empty are not a fingerprint that matches, and two missing ones are not a match).
- `windowFingerprint(src)`: twelve hex characters of a sha256 over `nextDay` and `slateWindow`, each from its declaration to the closing brace at the left margin. It refuses, with a named reason, when the source is not text, a function is absent, doubled, does not open its block on its declaration line or has no closing brace at the left margin, and when either function mentions another top-level binding of the file (a function or a constant). The last refusal is how `nextDay` was found, kept as a guard so the claim "depends only on these two" is checked every time the fingerprint is computed.
- The fill reads the matcher once and derives both fingerprints from it, with no fallback; `window_fp` is a column of the table, of the ledger read and of the INSERT, and every recorded pair is stamped.
- `migrateLedger` adds two columns, each excused only by a duplicate-column error naming that column, and returns `{ added: [names] }`. Two consumers in the seed script read `.added` as a boolean and would have printed `ADDED now` for ever (an array is truthy); both fixed.
- `seed-dead-pairs.mjs --restamp-window` (and the workflow input `restamp_window`, with a full-history checkout): for each window row with no stamp, the window fingerprint of every version of the matcher in effect from two hours before its `measured_at` until HEAD, and of HEAD, must equal the working tree's; then a guarded UPDATE (names sport, date, class and `measured_at`, lands only while unstamped) and a read-back. A shallow clone, a row older than the visible history and any unreadable version refuse. The per-row flow is an exported function with its I/O injected, so every branch is run by the self-test. A re-seed does not write `window_fp`: a stamp is evidence about code at a time, and a re-seed replaces the measurement it was evidence for.

**Commit `6ef08f5b`** (the second CC-CMD): the fill workflow's Fill step carried `if: always()` from its first commit (`59d1f38b`, 2026-09-15), so the ledger gate added in front of it later stopped nothing. Run 47429033729 shows the semantics here: gate success, Fill failure (the budget guard), log step success. The condition is removed (the log step keeps its own), `scripts/check-spend-after-gate.mjs` holds every step that names `ODDS_API_KEY` to the steps before it (33 cases; red first on the real workflow: 250 workflows, 5 spend steps, 1 finding; 0 after), its harness catches 21 of 21 mutants, and one step in `guards.yml` runs all three.

## 3. Tests, and what they were first unable to see (Rule 90)

Tests first, against the unchanged lib (red: `windowFingerprint is not a function`), then the code. Counts at the push: `check-dead-pairs` 167, the dead-pairs harness **116 of 116** (63 new, four targets: the lib, the fill, the seed and a copy of the real matcher), the seed self-test 77, the watch-1 harness 67 of 67.

- **My own test defect, found by the test.** `row()` in the check defaulted its stamp argument, so a test that passed `undefined` for "never stamped" was handed a stamped row and passed. Rewritten to build the absent case without the key, with a control that the same row, stamped, is dead.
- **A mutant the tests could not see.** Two empty fingerprints are equal; `sameStamp` without the empty-string guard passed every test until one was written for it (L5).
- **Six mutants were "caught" by a crash, not by their assertion** (L8, L9, L17, L18, P4, and an older one from the previous session, S4). A throw inside a test expression kills the script before any assertion names itself. The window tests now go through `fpOf`, `isFp`, `moves` and `stays`, which turn a refusal into a failure that says which assertion and why, and the harness prints the first red of every mutant; none is crash-caught now.
- **An anchor that matched twice.** The ledger INSERT now has 13 placeholders, the same as the `odds_history` INSERT further down the fill script, so W3's anchor (the VALUES line alone) matched twice and the harness refused to mutate. Re-anchored on the column list before it.
- **The coupled anchor I was warned about.** `mutate-odds-daily-vs-vendor.mjs` F15 anchors on the fill's INSERT column list; the 12-03 push went red because I had not run it after editing that list. This time it was re-anchored and the harness run (67 of 67, `--with-run`) before the push.
- **The ratchet on bare catches caught my new harness** (113 against 112): its exit cleanup was a swallowing `try`. Now `existsSync`.

## 4. Live proof (artifacts)

- **The evidence on real history, locally and in CI.** Local, with only the shallow question stubbed (this clone is shallow; the graft is 2026-06-10): `2026-09-19T03:26:09Z` OK over six versions (`729eae69`, `87e9235d`, `2824eb5d`, `6c8f4e7f`, `95a94ec8`, HEAD), all `67de3b0dc758`; a date before the graft refuses with `no version of src/odds-name-match.js is visible at or before …`.
- **Restamp dry run, run 47428751044** (`outbox/seed-dead-pairs-20261204T212727Z.log`): full-history checkout, real D1, real git. `ledger column window_fp: ABSENT` (a dry run does not add it), 2 window rows, both with the same six versions, `would stamp 67de3b0dc758`, exit 0.
- **Restamp apply, run 47428894591** (`outbox/seed-dead-pairs-20261204T212819Z.log`): `ledger columns added now: window_fp`, both rows `STAMPED 67de3b0dc758, read back`, `verdict: ok`. Read back independently through the Cloudflare D1 tool: both `none-in-window` rows have `window_fp = 67de3b0dc758` and `matcher_fp = seeded-from-log-20260919`; 19 rows, 17 unstamped (not window class), `no_market` NULL in none.
- **The fill's dry run, run 47429186588** (`outbox/targeted-odds-fill-20261204T213017Z.log`, the 12-03 inputs: `max_pairs=10`, `budget=200`): `pairs skipped as known-dead: 9 (180 credits not spent)` including `2026-08-22 nfl none-in-window` and `2026-08-28 nfl none-in-window`; the plan opens `2026-10-04 nfl`, `2026-10-18 nfl`, then Champions League. The line `window fingerprint 67de3b0dc758 — a none-in-window skip expires only when nextDay or slateWindow changes` is printed.
- **A dry run that failed, and why (Rule 77).** Run 47429033729, dispatched with the workflow's default `budget=3200`, exited 1: `REFUSING: plan costs 3920 > budget 3200`. The budget guard, before the plan was printed; its skip list already showed both pairs. Not a defect of this change. It is also the evidence for the second CC-CMD: the gate step succeeded, Fill failed, and `Commit the log` (an `always()` step) still ran.
- **The delta between the two dry runs, from their printed lines.** Pairs with a game lacking a row (kept plus skipped): 204 then 205, not caused by this change (it moves pairs from kept to skipped without changing the sum); kept 197 then 196. Games lacking `opening_odds` went 743 to 539 between them (the sync), unrelated.
- **CI (Rule 89 artifact).** `Repo guards` on `a6aab7b7`, run 47428653554: **74 of 74 steps `success`**, including `The dead-pair ledger can fail, and nothing re-buys a pair that cannot pay` (step 47) and `the vendor watch judges the window, not the UTC day` (step 67, the harness whose F15 anchor the INSERT edit would have stranded). `Workflow YAML Gate` on the same commit, run 47428653594: `success`. `Repo guards` on `6ef08f5b`, run 47430408233: **75 of 75 steps `success`**, including the new `A step that spends vendor credits cannot run after a failed gate` (step 48) and the dead-pair ledger step (47).

## 5. What this does not show (Rule 91)

- **(RETIRED 2026-12-05, section 7.)** The apply path of the fill with the new INSERT had not run when this was written. It has: 10 rows written, all stamped, the query below reads 0. The original text: `window_fp` is written on the first apply; the INSERT, its 13 placeholders and the value written were covered by pinned text, the SQL-bind guard and the harness, because running it spends credits.
- **That the vendor would answer `0 in window` again for those two dates is not tested.** The class says a measurement made under the same window code is still true of the same snapshot; the one pair measured twice (`2026-09-12 cfb`) returned the same events. Whether the 272 events are exactly the regular season is untested and not needed for the decision (it needs a 20-credit fetch and the owner's approval).
- **The window fingerprint ignores comments above a function and includes comments inside one.** Rewording a comment inside `nextDay` or `slateWindow` revives the rows: the safe direction (a pair offered again, never one hidden), pinned by a test.
- **The two hours before `measured_at` are a bound, not a measurement.** They can only add versions that must agree.
- **The restamp rests on a linear history.** It follows the first-parent chain and trusts commit dates for "in effect at"; this repository commits directly to `main`.
- **The new spend check follows `ODDS_API_KEY` in a step's own definition or its job's env only.** Not through a script a step calls, nor a reusable workflow. Its COVERAGE line says so.
- **This clone is shallow**, so the restamp refuses locally by design; the evidence above is CI's and a local run with the one question stubbed.

## 6. Open items, each with its unblock

1. **Any credits beyond the 200 spent on 2026-12-05 are the owner's approval** (section 7 has the recommendation and the numbers). The dry run costs nothing: read it first.
2. **DONE 2026-12-05 (section 7):** the stamp was verified after the first apply; 0 unstamped of 10.

Nothing from this CC-CMD is deferred; the second CC-CMD is built.

## 7. Addendum 2026-12-05 — the first apply, on the owner's `go 200` (200 credits)

The owner's `go 200` answered the cap I had proposed (10 pairs, 200 credits). An earlier `Go with Claude's best recommendations`, which named no number, was not treated as that approval, and the permission system refused the dispatch then.

- **Run.** Dispatched 2026-12-05T22:50:44Z, run 47579153101 (success, about 40 s), `max_pairs=10`, `budget=200`; log `outbox/targeted-odds-fill-20261205T225056Z.log`. The plan was the dry run's: `2026-10-04 nfl`, `2026-10-18 nfl`, seven Champions League dates and `2026-09-04 cfb`. The window fingerprint line printed, and the two NFL pairs stayed in the 9 skipped.
- **Result.** 10 pairs attempted, 200 credits, **90 `odds_history` rows** (NFL 22, CFB 6, Champions League 62, all 62 with the draw price), 0 pairs the vendor had nothing for, 0 ambiguous, 0 ledger write failures; `games matched 91 = priced 90 + unpriced 0 + no-market 1 (balances)`. Classes: 8 `complete`; Champions League `2026-11-24` 8 of 9 `partial`; `2026-09-04` cfb 6 of 8 `partial` (one game with no h2h market, one unmatched).
- **The apply path with the new INSERT, shown (Rule 89 artifact).** D1, read through the Cloudflare D1 tool: 10 new rows since the start, all `window_fp = 67de3b0dc758`, **0 unstamped**, `no_market` set on all 10, 200 credits recorded; 29 rows in the ledger. The query of section 5 reads 0.
- **The credits, reconciled.** Vendor `requests_used` 2438 at 22:50:29Z to 2638 at 22:51:50Z (+200); the relay's daily counter 618 to 618 and its monthly counter 1686 to 1686 (+0). The fill is exactly 200, and the relay did not meter it, by design: the watches subtract it through the 10 ledger rows (`credits_spent` 20 each).
- **Champions League was the unknown, and it prices.** 7 dates bought for 140 credits: 62 rows, every one with a draw price, six dates complete and one at 8 of 9. `odds_history` `_targeted` rows went 417 to 507.
- **One price reads 1.0:** Oklahoma v UTEP, mybookieag, decimal. `decimalToAmerican` returns null for `dec <= 1` (`.github/scripts/odds-backfill.js:435`), so the sync writes no price for that side. Not a defect; recorded so it is not rediscovered.
- **Not done, and why.** `opening_odds` for these 90 games is stamped by `syncOddsToGameTables`, which is called only inside `odds-backfill` (`.github/scripts/odds-backfill.js`, lines 405 and 430). That workflow spends credits when it walks dates, so dispatching it would be a spend the owner did not approve. It waits for the next scheduled run (the last was 2026-12-05T18:40Z). **Baseline (D1):** all 90 games are in `regular_season_games` and all 90 have `opening_odds` NULL. **Expected after the sync:** at most 3 NULL across the 10 pairs, the three games not priced.
- **The live proof of the watch subtraction (`e6ea75af`) is still to read.** The next `odds-pairing-rate-watch` window contains this fill, so its `known CI spend` must include the 200 on top of the backfill's, with UNEXPLAINED within tolerance. A follow-up is scheduled for 2026-12-06T20:15Z to read both.
- **The recommendation for the remainder (the owner's decision).** The dry run's curve (the plan at 2026-12-04T21:30Z, 467 reachable games): 20 pairs reach 33%, 40 pairs 51%, 80 pairs 72%, all 196 pairs 100%, and 100 of the 196 pairs hold one game at 20 credits per game. The vendor has 97,362 of 100,000 credits left this month, so the constraint is value per credit, not scarcity. Recommendation: pairs 11 to 80 (about 1,400 credits) once the `opening_odds` sync has stamped these 90 rows, and stop there; the one-game tail is for the owner to call. Not spent: this needs its own approval.
