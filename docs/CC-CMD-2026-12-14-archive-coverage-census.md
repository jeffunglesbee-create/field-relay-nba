# CC-CMD 2026-12-14: Read-only `ARCHIVE_DB` Coverage Census

**Status:** BUILT — pushed as `53634b26` and run once (`outbox/archive-coverage-census-20261214T183445Z.json`: regular 7723, postseason 344, cbb 713, briefs 18176); on 2026-12-15 the swallowed cbb catch and the zero-coercing totals were removed (section 4).

## 1. BUILD-ON-A Check
- `scripts/archive-gap-probe.mjs` and `scripts/preflight-archive-backfills.mjs` inspect specific gap dates or backfill preflights. No workflow measures full per-sport row counts, date spans, `espn_event_id`, `drama_peak`, `drama_arc`, and `opening_odds`/`closing_odds` completeness across `regular_season_games`, `postseason_games`, `cbb_games`, and `briefs`.

## 2. Scope
- `scripts/archive-coverage-census.mjs`: read-only `SELECT`-only D1 census + `--self-test` (asserts no mutating SQL).
- `.github/workflows/archive-coverage-census.yml`: `workflow_dispatch` runner that runs `--self-test`, executes the census against `/d1/execute`, and commits `outbox/archive-coverage-census-*`.

## 3. Verification Commands
```bash
node scripts/archive-coverage-census.mjs --self-test
node scripts/check-no-bdl.mjs
```

## 4. A failing cbb query now fails the census (2026-12-15)
`runCensus` ran its four `d1Select` calls in one `Promise.all`, and the second-to-last carried `.catch(() => [])`. Any error of the `cbb_games` SELECT (HTTP failure, missing table, bad secret) became `cbb_games: 0` and `cbb_summary: null` in a committed measurement, indistinguishable from an empty table. The one real run shows the query succeeds (713 rows, 15 dates), so removing the catch changes nothing on the success path, and the other three queries already propagated their errors. The commit "the archive census fails when its cbb_games query fails, instead of reporting zero cbb games" removes it.

Measured against a fake relay that answers `/d1/execute` locally (no network, no D1): with the cbb query failing, the unfixed script exited 0, wrote both artifacts and printed `cbb=0`; the fixed script exits 1, writes nothing and prints the `D1 SELECT failed` error. With all four queries succeeding, both versions write both artifacts with `cbb_games` 713. The absence-collapse ratchet reads `catch-collapse` 45 against a baseline of 44 before and 44 after.

**The same file had a third red, behind the other two.** `buildCensusSummary` summed `total_rows` with `reduce((acc, r) => acc + Number(r.total_rows || 0), 0)` in three places, so a row without the field counted as zero. `scripts/check-aggregate-launders-unknowns.mjs` names the three lines; it is a gate step of `deploy.yml` ("no aggregate launders an unknown into a number") that the failed deploys of 2026-12-14 never reached, because the ratchet step before it was red and 136 of 196 steps were skipped. It surfaced only when every pre-deploy step of `deploy.yml` was run locally on a clean worktree. The commit "the archive census totals refuse a row with no numeric total_rows instead of counting it as zero" routes the sums through `scripts/lib/summary-invariants.mjs` `total()` and throws on a skipped row; the self-test gains three assertions (a row with no `total_rows` throws, a null throws, an empty table is a real zero), and the first two fail on the old code. The committed census of 2026-12-14 (32 + 4 + 149 rows, every `total_rows` a JSON number) rebuilds through the new totals to the same four numbers: 7723, 344, 713, 18176.
