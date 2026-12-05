# Session 2026-12-04 — Add `/uefa/schedule/:slug` R2 Route

- Added `GET /uefa/schedule/:slug` (`uefa.champions`, `uefa.europa`, `uefa.europa.conf`) in `src/index.js` reading `uefa/2026-27/schedule-{slug}.json` from `env.FIELD_DATA` (R2-only, pull-only, no fallback; 403 for unknown slugs, 404 when unpopulated).
- Registered `"/uefa/schedule/"` in `src/route-provenance.js`.
- Syntax-checked `src/index.js` and `src/route-provenance.js` with `node --check`.
