# CC-CMD 2026-12-14: `GET /v2/gio` Pull-Only `field.gio.v1` Route (`field-relay-nba`)

**Status:** BUILT — pushed 2026-12-14 as `c58810e1`; deployed 2026-12-15 03:50Z by `deploy.yml` run 49453016399 after the gates it tripped were cleared (section 3). The live check of section 4 read `"ok": false` (404) before the deploy and `"ok": true` (400, the three-parameter error) after it. Not read live: a request with `sport`, `date` and `event` (it calls `handleV2Games`, which can charge the Odds API and enqueue briefs), so the assembled `field.gio.v1` object rests on the unit test.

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

The commit "GET /v2/gio reads its three query parameters without turning an absent one into an empty string" reads the three parameters as they come (`null` when absent), checks them once, and lowercases `sport` after the check. Measured before it was committed: 36 requests (sport absent/empty/`nba`/`NBA`, by date absent/empty/a date, by event absent/empty/an id) answer identically before and after, in status, body and the upstream URL built (34 are 400s, 2 reach the upstream step); `node scripts/check-gio-v1.mjs` prints PASS; `scripts/absence-collapse-ratchet.sh` exits 0 with `docs/absence-collapse-baseline.json` untouched.

**A third gate, behind those two, and the third one the route owed.** `deploy.yml` also runs "Route provenance manifest matches the code, and the stamp is safe", which requires every non-protocol route in `outbox/provenance-census-latest.json` to have an entry in `src/route-provenance.js`. It passed in the first local sweep and failed in the second, because the automated census re-measure (`0a37af69`) landed between them and for the first time listed `/v2/gio` as `unread`: `bodyOf()` in `scripts/lib/route-scan.mjs` looked a delegated handler up in `src/index.js` only, and `handleV2GioRoute` lives in `src/gio-v1.js`, so the generator skipped the route (the only one of 231 whose dispatch calls an imported handler). Two commits: the scanner reads such a handler where it is (with a fourth fixture route and a third mutation in `scripts/mutate-provenance-shadowing.mjs`, red on the old scanner), and the route calls the injected slate reader by its own name, `handleV2Games` (it was `fetchV2Games`, which is also the browser client's function), so the generated manifest derives `/v2/gio`'s sources from the code instead of naming two of them. Behaviour is identical: the 36-request differential against the original code answers the same.

## 4. Live verification (Rule 87, Rule 89)
The sandbox cannot reach the relay, `probe_relay_route` does not list `/v2/gio`, and `relay-read.yml`'s five-route list is closed on purpose: with parameters this route calls `handleV2Games`, which can charge the Odds API and enqueue briefs. So the check is `.github/workflows/v2-gio-live-verify.yml` (dispatch-only, no inputs):
- Request: `GET /v2/gio` with no query string. `handleV2GioRoute` answers 400 before any fetch, so it spends nothing and writes nothing.
- Artifact: `outbox/v2-gio-live-verify-latest.json`. The run is red unless every entry of `checks` is true: status 400, a JSON content type, `Access-Control-Allow-Origin: *`, and the body `{"ok":false,"error":"missing required params: sport, date, event"}`.
- Self-test: `node scripts/v2-gio-live-verify.mjs --self-test` plays ten relay answers and one dead relay; each of the five checks has a case only it catches, and seven mutations (each check forced true, the verdict `some()` for `every()`, the redirect followed) turn it red.
- Dispatch: `gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/v2-gio-live-verify.yml/dispatches -f ref=main`

**Done condition:** the artifact reads `"ok": false` (status 403 or 404) before the deploy of the push that carries these fixes and `"ok": true` after it. Both readings are recorded in `outbox/cc-session-2026-12-04-window-fingerprint.md`, section 25.

## 5. Open (Rule 74): nothing runs `scripts/check-gio-v1.mjs`
- **Measured 2026-12-15 (Rule 73), after a message from another session said so:** `git grep -n check-gio-v1 origin/main -- .github package.json` prints nothing. The route's unit test is in no workflow and no `package.json`, so a change to `src/gio-v1.js` is not exercised by CI. The parameter changes of 2026-12-15 were checked only by the 36-request differential, run locally.
- **The expanded table landed and was run here (2026-12-15, head `67110bc9`):** `2d5a9e5e`, from the other session and scripts-only, rewrote `scripts/check-gio-v1.mjs`. `node scripts/check-gio-v1.mjs` exits 0 with 29 rows ok and none FAIL (27 of 27 request combinations, sport, date and event each absent, empty or present), and `--mutate` reports 6 of 6 mutants caught, with the tree clean afterwards and no stray mutant file.
- **Unblocked now except for the owner's yes** to one `guards.yml` step: `node scripts/check-gio-v1.mjs && node scripts/check-gio-v1.mjs --mutate`, carrying `if: always()` (`scripts/check-doc-checks-always-run.py` requires it). **Verify (Rule 89):** that guard prints `COVERAGE: 84 of 84` and the next `Repo guards` run lists the step as `success`.
- **Also open, the owner's:** a request with `sport`, `date` and `event` is the only way to read the assembled object live. Its cost on the NFL path of `handleV2Games` is unmeasured here; the Odds API and brief paths are the two named in section 4. Any read that can spend needs the owner's explicit number.
