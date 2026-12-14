# CC-CMD 2026-12-14: `GET /v2/gio` Pull-Only `field.gio.v1` Route (`field-relay-nba`)

**Status:** BUILT (local, ready for commit/push).

## 1. Scope
- `src/gio-v1.js`: pull-only `field.gio.v1` assembler (`assembleGioV1`, `handleV2GioRoute`), combining `handleV2Games`, `ARCHIVE_DB` (`regular_season_games` + `briefs` wrapped in `try/catch`), and ESPN summary (`cf: { cacheEverything: true, cacheTtl: 30|300 }`). Compliant with `ADR-002 / Rule F` (factual & statistical only) and `NO-BDL-A`.
- `src/index.js`: route `/v2/gio` -> `handleV2GioRoute`.
- `scripts/check-gio-v1.mjs`: unit test covering `assembleGioV1` and `400` validation on missing params.

## 2. Verification Commands
```bash
node --check src/index.js && node --check src/gio-v1.js
node scripts/check-gio-v1.mjs
node scripts/check-no-bdl.mjs
```
