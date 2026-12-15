# CC-CMD 2026-12-14: `GET /v2/gio` Pull-Only `field.gio.v1` Route (`field-relay-nba`)

**Status:** BUILT — pushed 2026-12-14 as `c58810e1`, and not deployed until the gates it tripped were cleared (section 3); it is done when the artifact in section 4 reads `"ok": true`.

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

## 3. Why it was not deployed, and what cleared it (2026-12-15)
`deploy.yml` stops before the deploy step on two ratchets: "No new bare empty catch" and "No absence-collapse site appears beyond the baseline" (`||` followed by an empty string, per op, per repo). `c58810e1` added three `url.searchParams.get(...) || ''` lines in `handleV2GioRoute`, which are three of the four new `|| ''` sites that put the second ratchet at 60 against a baseline of 56 (the fourth was `scripts/probe-basketball-shots.mjs`). The deploys of `c58810e1` and `c2d119e2` both ended red at that gate with 136 of 196 steps skipped.

`b76c2b12` reads the three parameters as they come (`null` when absent), checks them once, and lowercases `sport` after the check. Measured before it was committed: 36 requests (sport absent/empty/`nba`/`NBA`, by date absent/empty/a date, by event absent/empty/an id) answer identically before and after, in status, body and the upstream URL built (34 are 400s, 2 reach the upstream step); `node scripts/check-gio-v1.mjs` prints PASS; `scripts/absence-collapse-ratchet.sh` exits 0 with `docs/absence-collapse-baseline.json` untouched.

## 4. Live verification (Rule 87, Rule 89)
The sandbox cannot reach the relay, `probe_relay_route` does not list `/v2/gio`, and `relay-read.yml`'s five-route list is closed on purpose: with parameters this route calls `handleV2Games`, which can charge the Odds API and enqueue briefs. So the check is `.github/workflows/v2-gio-live-verify.yml` (dispatch-only, no inputs):
- Request: `GET /v2/gio` with no query string. `handleV2GioRoute` answers 400 before any fetch, so it spends nothing and writes nothing.
- Artifact: `outbox/v2-gio-live-verify-latest.json`. The run is red unless every entry of `checks` is true: status 400, a JSON content type, `Access-Control-Allow-Origin: *`, and the body `{"ok":false,"error":"missing required params: sport, date, event"}`.
- Self-test: `node scripts/v2-gio-live-verify.mjs --self-test` plays ten relay answers and one dead relay; each of the five checks has a case only it catches, and seven mutations (each check forced true, the verdict `some()` for `every()`, the redirect followed) turn it red.
- Dispatch: `gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/v2-gio-live-verify.yml/dispatches -f ref=main`

**Done condition:** the artifact reads `"ok": false` (status 403 or 404) before the deploy that carries `b76c2b12` and `"ok": true` after it. Both readings are recorded in `outbox/cc-session-2026-12-04-window-fingerprint.md`, section 25.
