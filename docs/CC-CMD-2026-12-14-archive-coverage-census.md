# CC-CMD 2026-12-14: Read-only `ARCHIVE_DB` Coverage Census

**Status:** BUILT (local; ready to push and dispatch `archive-coverage-census.yml` on GitHub Actions where `RELAY_SHARED_SECRET` is configured).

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
