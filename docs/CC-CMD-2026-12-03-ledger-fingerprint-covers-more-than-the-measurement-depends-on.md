# CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** OPEN 2026-12-03. Filed while closing `docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md` (Rule 87.4): the question below is outside that CC-CMD's scope and decides whether two pairs near the top of the next plan are bought for nothing. Nothing built. The owner's choice between the options below is the first task.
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
| A `none-in-window` result depends only on the snapshot, `slateWindow` and the request shape | HOLDS by reading: the two counts that classify it are `events.length` and `slateWindow(...).length` | `sed -n '279,291p;320,330p' src/odds-name-match.js` |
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
