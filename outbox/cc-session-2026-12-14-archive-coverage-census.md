# CC-Session 2026-12-14: Read-Only `ARCHIVE_DB` Coverage Census (`field-relay-nba`)

## Before-Session State
- **HEAD:** `9eb0b91` (`docs: add field.gio.v1 contract to CONTRACTS.md`)
- **Gap:** Six-to-seven-month archive coverage across non-soccer sports was unmeasured at `HEAD` (`Rule 72 / CHALLENGE-A`).

## Changes Made
1. Created `scripts/archive-coverage-census.mjs` (read-only `SELECT`s across `regular_season_games`, `postseason_games`, `cbb_games`, `briefs`, plus `--self-test`).
2. Created `.github/workflows/archive-coverage-census.yml` (`workflow_dispatch`, runs `--self-test` then commits `outbox/archive-coverage-census-*`).
3. Filed `docs/CC-CMD-2026-12-14-archive-coverage-census.md`.

## After-Session Verification
- `node scripts/archive-coverage-census.mjs --self-test` → PASS
- `node scripts/check-no-bdl.mjs` → PASS: 0 hits

## Open Carry-Forwards
- Push to `main` and dispatch `archive-coverage-census.yml` via GitHub Actions to populate `outbox/archive-coverage-census-*.json`.
