# CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** DONE 2026-12-04, on the owner's `Go with option B` (Task 1). Built, live-proven and green in CI: code `a6aab7b7`, no credit spent. Both NFL rows carry `window_fp = 67de3b0dc758` (restamp apply, run 47428894591, read back through the Cloudflare D1 tool), and the fill's dry run (run 47429186588) lists both under `pairs skipped as known-dead` with a plan that opens at `2026-10-04 nfl`. Where the build differs from the tasks as filed: the fingerprint covers `nextDay` as well as `slateWindow` (the filing named `slateWindow` alone), and the restamp's evidence is the fingerprint of every matcher version in effect since the measurement rather than a `git log -L` result. See Results.
**Scope:** `scripts/lib/dead-pairs.cjs`, `scripts/targeted-odds-fill.mjs` (the fingerprint), `scripts/seed-dead-pairs.mjs`, and their check and harness. **Do not touch:** `src/odds-name-match.js`, the request shape, the credit cost, any cron.

## Why

The dry run of 2026-12-03T22:23Z (`outbox/targeted-odds-fill-20261203T222359Z.log`) puts `2026-08-22 nfl` and `2026-08-28 nfl` third and fourth in its plan, 10 games each: 40 credits.

| fact | source |
|---|---|
| Both dates hold ten real NFL games with start times and scores (Aug 22: 16:00Z to 02:00Z the next day; Aug 28: 22:00Z to 01:00Z) and no odds | D1 `regular_season_games`, read 2026-12-03 |
| Both were bought on 2026-09-19 and returned `272 event(s), 0 in window -> 0/10 priced` | `outbox/targeted-odds-fill-20260919T032609Z.log` |
| "In window" is `pool.length`, and the pool is `slateWindow(all, isoDate)`: a filter on whether an event's `commence_time` date is the slate's date or the next. It does not read a team name, so `0 in window` says no event in the snapshot commences on those two days | `src/odds-name-match.js:279` and `:327`, `:427` |
| `slateWindow` has **not changed** since the 09-19 apply. `git log -L '/^export function slateWindow/,/^}/:src/odds-name-match.js' --since=2026-09-19T03:26:00Z` prints no commit. The same form on `matchSlate`, which did change, prints three (positive control) | git, run 2026-12-03 |
| The file as a whole changed four times in that window (`87e9235d`, `2824eb5d`, `6c8f4e7f`, `95a94ec8`), none of them in `slateWindow` | `git log --since=2026-09-19T03:26:00Z -- src/odds-name-match.js` |
| The ledger's matcher fingerprint is a hash of the whole file (`MATCHER_FP`, `scripts/targeted-odds-fill.mjs`). The two rows carry the seed's sentinel `seeded-from-log-20260919`, which can never equal a hash, so they never exclude anything | D1 `odds_fill_dead_pairs`, read 2026-12-03 |

So the two pairs are bought again because the ledger cannot tell that the one function their result depends on is the same as when it was measured. **And any edit to the matcher file, even one that leaves `slateWindow` alone, revives every `none-in-window` pair again.** The expected return of the re-buy is 0 rows, by the premise below.

## Premises, each with the one command that tests it (Rule 100)

| premise | status | the command |
|---|---|---|
| A `none-in-window` result depends only on the snapshot, `slateWindow` and the request shape | **CORRECTED 2026-12-04.** True of the wrong set: `slateWindow` calls `nextDay` (`src/odds-name-match.js:281`), so the dependency set is `nextDay` and `slateWindow`. The two counts that classify it are `events.length` and `slateWindow(...).length`; both are now pinned as text against the real matcher and the fill (see Results) | `sed -n '261,290p;320,330p' src/odds-name-match.js` |
| `slateWindow` is unchanged since the measurement | HOLDS (git, with a positive control) | the two `git log -L` commands above |
| The 272 events are exactly the regular season (32 teams x 17 games / 2) | **UNTESTED.** Probed fact: 17 x 32 / 2 = 272. It is not needed for the decision, which rests on "no event commences on those days" | one 20-credit fetch of `2026-08-22 nfl` printing the count of events by `commence_time` date, and only with the owner's approval |
| A re-buy returns the same events | HOLDS for the one pair measured twice (`2026-09-12 cfb`: `95 event(s), 80 in window` on 2026-09-18 and again on 2026-09-19) | the two logs |

## Options

- **A. Re-measure once.** 40 credits, the owner's approval. The ledger then holds a real fingerprint for both. **Any later edit to the matcher file revives them and every other matcher-class pair**, so the cost recurs.
- **B. Fingerprint what the measurement depends on (recommended).** A class records the hash of the code it depends on: `none-in-window` the hash of `slateWindow` alone; the classes that depend on name matching keep the whole-file hash. The two rows are then re-stamped with `slateWindow`'s current hash, on the evidence above, at no credit cost, and a matcher edit that does not touch the window rule stops reviving window misses. Cost: the fingerprint becomes per class, in the fill, the lib, the seed and their tests.
- **C. Leave them.** 40 credits at the next approved fill, and the same again after every matcher edit.

## Tasks (option B; stop after task 1 if the owner chooses A or C)

1. **The owner's choice**, recorded here.
2. **A per-class fingerprint.** `MATCHER_FP` stays the whole-file hash; add `WINDOW_FP`, the hash of `slateWindow`'s source extracted by name (a refusal if the function cannot be found, never an empty hash). `classifyPair`'s classes declare which fingerprint they depend on; `stillDead` compares that one. The ledger row stores both (a `window_fp` column, migrated the way `no_market` was: `ALTER TABLE ... ADD COLUMN`, accepting only `duplicate column name`).
3. **Re-stamp, with the evidence in the row's provenance.** Extend `scripts/seed-dead-pairs.mjs` with a mode that sets `window_fp` on the rows whose class depends on it, only after printing the `git log -L` result for `slateWindow` since each row's `measured_at` (it must be empty) and refusing otherwise.
4. **Mutate first (Rule 90).** A `none-in-window` row excluded by the whole-file hash; a window edit that does not revive; a non-window edit that does; the extraction anchored on the wrong function; an empty hash accepted. Each anchor asserted unique and applied.
5. **Measure (no credits).** A dry run of the fill after the re-stamp lists neither `2026-08-22 nfl` nor `2026-08-28 nfl` in its plan and names them under `pairs skipped as known-dead`.
6. **Outbox manifest, last (Rule 87.5, Rule 67).**

## Done condition (artifacts)

1. The owner's choice, written in the Status line.
2. For B: `node scripts/check-dead-pairs.mjs` and `node scripts/mutate-dead-pairs.mjs` pass with the cases of Task 4 in them, and D1 shows `window_fp` set on the two rows.
3. For B: the dry-run log of Task 5 shows the two pairs skipped and a plan whose first pair is not one of them.
4. The job list of the `guards.yml` run for the push shows every gate `success`.

## Results (2026-12-04), and where the build differs from this filing

Session doc: `outbox/cc-session-2026-12-04-window-fingerprint.md` (the Task 6 manifest). Code: `a6aab7b7`. No credit was spent.

**Done conditions, with the artifact for each.**

1. **MET.** The Status line above records the owner's `Go with option B`.
2. **MET.** `node scripts/check-dead-pairs.mjs` prints 167 passes with the cases of Task 4 among them (a `none-in-window` row excluded by the whole-file hash, a window edit that does not revive, a non-window edit that does, the extraction on the wrong function, an empty hash). `node scripts/mutate-dead-pairs.mjs` reports `116 of 116 mutations caught`, 63 of them new, each caught by the assertion written for it (the harness now prints the first red of every mutant, and none is caught by a crash). `node scripts/seed-dead-pairs.mjs --self-test` passes 77. D1, read back through the Cloudflare D1 tool after the restamp: `nfl 2026-08-22` and `nfl 2026-08-28`, class `none-in-window`, `window_fp = 67de3b0dc758`, `matcher_fp` still `seeded-from-log-20260919`; 2 of 19 rows stamped, the other 17 are not window class.
3. **MET.** The fill's dry run (run 47429186588, `outbox/targeted-odds-fill-20261204T213017Z.log`, the 12-03 dry run's inputs: `max_pairs=10`, `budget=200`) lists both pairs under `pairs skipped as known-dead` (9 skipped, 180 credits not spent; the 12-03 dry run skipped 7) and its plan opens `2026-10-04 nfl`, `2026-10-18 nfl`, then Champions League. Before, `2026-08-22 nfl` and `2026-08-28 nfl` were third and fourth in it.
4. **MET.** `Repo guards` run 47428653554 on `a6aab7b7`: 74 of 74 steps `success`, including `The dead-pair ledger can fail, and nothing re-buys a pair that cannot pay` (step 47) and `the vendor watch judges the window, not the UTC day` (step 67). The Workflow YAML Gate run on the same commit (47428653594) is `success`.

**Where the build differs from the tasks as filed.**

- **Task 2, the dependency set.** The filing named `slateWindow` alone. Reading the function showed a call to `nextDay`, so a fingerprint of `slateWindow` alone would have let an edit to the helper change what the class says while every stamp kept matching. The fingerprint covers both, and `windowFingerprint` REFUSES instead of trusting that: a covered function that mentions another top-level binding of the file (a function or a constant) is an error, so the premise "depends only on X" is a claim about a call graph that is checked every time the fingerprint is computed. `windowFingerprint(src)` for the file at the measurement commit and now are equal (`67de3b0dc758`, six versions: `729eae69`, `87e9235d`, `2824eb5d`, `6c8f4e7f`, `95a94ec8`, HEAD).
- **Task 2, the premise as text.** `in_window` is `slate.poolSize` is `pool.length` is `slateWindow(all, isoDate).length`, and the fill hands the classifier `events.length` and `slate.poolSize` and nothing else. `check-dead-pairs.mjs` now fails the day any of that stops being true (the pool declared once from `slateWindow`, the size reported once, nothing resizing the pool, the fill's `inWindow` and `events` expressions), against the real matcher. If `matchSlate` ever filtered the pool further, a `none-in-window` row would depend on code the fingerprint does not cover.
- **Task 2, a fallback removed.** The matcher fingerprint was computed inside a `try` that returned the string `'unreadable'`: two runs that could not read the matcher would have agreed that nothing had changed. Both fingerprints now come from ONE read with no fallback, so a run that cannot say which code it measures under stops before its first call. The pins refuse the sentinel coming back.
- **Task 2, the migration.** `migrateLedger` now adds two columns, each accepting only a duplicate-column error that names THAT column, and returns `{ added: [names] }` instead of a boolean. Two consumers in the seed script read `.added` as a boolean and would have printed `ADDED now` on every run for ever, since an array is truthy; both are fixed, and no other consumer reads it.
- **Task 3, the evidence.** The filing asked for the `git log -L` result for `slateWindow` since each row's `measured_at`. The restamp computes the window fingerprint of every version of the matcher file in effect from two hours before `measured_at` until HEAD, plus HEAD itself, with the same function the fill uses to stamp a row, and stamps only if all equal the working tree's. The same fact, from the same code that makes the stamp, and it covers `nextDay`. The two hours are a bound on a fill job, not a measurement; they can only add versions that must agree. It refuses a shallow clone (the workflow now checks out full history; this repository's local clone is shallow) and a row older than the history it can see. It only touches a row with no stamp and names the measurement it is evidence for (sport, date, class, `measured_at`), and every write is read back.
- **Task 3, a re-seed un-stamps.** The seed's `INSERT OR REPLACE` does not write `window_fp`, so a re-seeded row is unstamped and excludes nothing until the restamp proves it again: a stamp is evidence about code at a time, and re-seeding replaces the measurement it was evidence for.
- **Task 4, the mutants.** Beyond the five listed: the closing brace, the declaration line, a duplicate declaration, the callee guard (never refusing, reading comments, reading properties, missing constants), the stamp compared against an absent or empty value, both migration statements, the premise pins on a copy of the real matcher, every fill line that carries the stamp, and the restamp's evidence, statements, verdict and per-row flow with its I/O replaced. A `none-in-window` row that was never stamped excludes nothing, and a test of that exposed a harness defect of my own: `row()` defaulted its stamp argument, so passing `undefined` handed back a stamped row.
- **Task 5.** The first dispatch of the dry run, with the workflow's default `budget=3200`, exited 1: `REFUSING: plan costs 3920 > budget 3200`, the budget guard working, before the plan was printed. The skip list was already in that log (both pairs listed). The dry run above was dispatched with the 12-03 run's inputs.

**Counts, from the two dry runs.** Pairs with a game lacking a row (kept plus skipped) went 204 to 205 between the 12-03 and 12-04 dry runs, which this change did not cause (it moves pairs from kept to skipped without changing the sum); kept went 197 to 196. Credits no longer in the full plan because of this change: 40 (two pairs at 20).

**Found on the way, filed and built (Rule 87.4):** `docs/CC-CMD-2026-12-04-fill-spends-after-its-own-gate-fails.md` (DONE). The fill workflow's spend step carried `if: always()` from its first commit, so the ledger gate in front of it stopped nothing.
