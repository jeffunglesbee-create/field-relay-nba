# CC-CMD-2026-12-08-gamedo-http-routes-carry-no-cors

**Repo:** field-relay-nba (found by jubilant-bassoon's Layer 3, `field_browser.test.js` F02 and F03)
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** PARTIAL 2026-12-08. Tasks 1 and 2 built (`88aca2381`, check fixed for the runner in `0b60bc31b`), Task 3's baseline measured on the live relay (run 48146187870: 3 of 3 routes answer 400 with `access-control-allow-origin` absent). NOT deployed: run 48146419245 failed at the new gate's step 78 (fixed), and the deploy's step 145 (`staged-verifier-check`) is red on main for two untagged STAGED rows in another CC-CMD. The `after` read and Task 4 follow the deploy. Evidence: `outbox/cc-session-2026-12-08-gamedo-http-cors.md`.
**Scope:** the HTTP responses of three relay routes that forward to the GameDO: `POST /signal/crunch/:sport/:gameId`, `POST /pin/game/:sport/:gameId` and `POST /unpin/game/:sport/:gameId`. No GameDO change, no WebSocket route change.

## What was seen (2026-12-08, Rule 73: method and conditions stated)

Method: the job logs of jubilant-bassoon's `Smoke Test + Live Verify` (Layer 3, Playwright, Chromium against the deployed page). Two runs failed on the SAME request, a minute apart, and the runs on either side of them passed:

| run | head | started (UTC) | result |
|---|---|---|---|
| 48137787969 | `56768684d` | 19:04:49Z | success |
| 48139331563 | `d39eb4a9` | 19:12:38Z | success |
| 48140263652 | `1dc353c8` | 19:17:16Z | **failure**: F02 and F03 |
| 48140408611 | `be56a28d` | 19:18:01Z | **failure**: F02 and F03 |

The two failing heads are two unrelated docs commits (neither touches the page or the relay), so what changed between 19:12Z and 19:17Z is the live data, not the code. Both runs print the same two lines, once for F02 and once for F03 (first try and retry both):

- F02, `no critical network failures`: `Critical network failures: [{"url":"https://field-relay-nba.jeffunglesbee.workers.dev/signal/crunch/uefa%20champions%20league/401915372","err":"net::ERR_FAILED"}]`
- F03, `no unexpected console errors after load`: `Access to fetch at 'https://field-relay-nba.jeffunglesbee.workers.dev/signal/crunch/uefa%20champions%20league/401915372' from origin 'https://jubilant-bassoon.jeffunglesbee.workers.dev' has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.`

The message says the RESPONSE has no `Access-Control-Allow-Origin` header. A failed preflight reads "Response to preflight request doesn't pass access control check" instead, so the `OPTIONS` answer (which carries `Access-Control-Allow-Origin: *`) passed and the `POST`'s own response is the one without it.

## Why (read from source at `c8e9db857`, 2026-12-08)

The three routes end in `return stub.fetch('https://do.internal/...', { method: 'POST', ... })`: the GameDO's `Response` goes to the browser as it is. `grep -c "Access-Control" src/game-do.js` prints 0, so the DO sets none either. The response stamp (`stampProvenance` in `src/provenance-stamp.js`) only appends to `Access-Control-Expose-Headers` and sets no origin header. The relay's `CORS` constant and the `OPTIONS` handler at the top of `_fetch` cover everything else. The sibling DO routes differ: `src/user-do.js` and `src/ambient-do.js` write CORS themselves (1 and 4 matches).

**Who sends it.** The page, when it shows `CRUNCH TIME` for a live game and has no open WebSocket to that game: `GameSocket.signalCrunch` (the HTTP fallback) and the emitter beside the `CRUNCH TIME` badge, both in `src/legacy/field.js` of jubilant-bassoon (`grep -n "signal/crunch" src/legacy/field.js` prints 2 lines). That is why it is data-dependent: a run sees it only while some game satisfies the page's CRUNCH condition. The sport key in the URL says game `401915372` is a UEFA Champions League match; that it was live at 19:17Z to 19:27Z was not checked here, so "a game in CRUNCH state appeared between the two green and the two red runs" is the reading that fits, not a measurement.

## Not shown (Rule 100: each is one command away, none was run)

1. **The status the relay answered.** The browser hides it. `curl -s -i -X POST -H 'Origin: https://jubilant-bassoon.jeffunglesbee.workers.dev' -H 'Content-Type: application/json' -d '{}' https://field-relay-nba.jeffunglesbee.workers.dev/signal/crunch/probe/0` from a runner prints it. `{}` has no `period`, so the GameDO answers `400 Missing period` before it reads or writes any storage (`if (!period && period !== 0)` precedes the dedup `put`). The sandbox cannot reach `workers.dev`; use a runner.
2. **That the fan-out itself works.** A response the browser cannot read does not mean the request failed: the POST reaches the relay. Whether pinned subscribers got the push is a separate question this CC-CMD does not touch.
3. **That `pin/game` and `unpin/game` have a page consumer.** `grep -n "pin/game" src/legacy/field.js` in jubilant-bassoon prints nothing as of 2026-12-08. They share the defect (same code shape), so they are fixed together, but only `signal/crunch` is shown to fail.

## Fix design

Wrap the three `stub.fetch` results with the relay's own `CORS` constant, at the route and not in the DO (the DO is also reached over the WebSocket upgrade, whose `101` response must not be rebuilt): `new Response(r.body, { status: r.status, statusText: r.statusText, headers })` with the DO's headers first and `...CORS` over them. One small helper beside the routes, used by the three, not a copy in each. Do not touch the WebSocket route, the dedup, the fan-out or the CRUNCH condition (the relay never computes it: RUWT, `docs/ADR-002-CONTEXT.md` Rules A and F in jubilant-bassoon).

## Tasks

1. **Probe block.** Run the three commands under "Why" and "Not shown 1" on current HEAD and write what they print into the outbox manifest. If `grep -c "Access-Control" src/game-do.js` no longer prints 0, or a wrapper has appeared, stop and re-read.
2. **Build.** The helper and the three call sites. A test the sandbox can run: call the route handler with a stub `GAME_DO` whose stub returns a bare `Response`, and require `access-control-allow-origin: *` on the answer for each of the three routes. Rule 90: remove the wrapper from one route at a time and require the test red for exactly that route. Gates: `node --check src/index.js`, the relay's own pre-push checks.
3. **Deploy and read.** Push to main (the deploy workflow runs on `src/**`), then on a runner: the `curl` of "Not shown 1" for `/signal/crunch/probe/0`, `/pin/game/probe/0` and `/unpin/game/probe/0`, with `-d '{}'`. Done condition, as printed output: each answers a status line and `access-control-allow-origin: *`, and the committed runner artifact says so. Before the fix the same command prints no such header for the `/signal/crunch` row: record that first (the baseline), then the after.
4. **Outbox manifest.** The commit, the deploy run id, the baseline and after outputs, the session doc named in HANDOFF.

## Not to do

No `no-cors` mode or response-reading workaround on the page (Rule 60 and 64: the relay owns the contract, and a client change would hide the defect for the next client). No `EXPECTED_CONSOLE_PATTERNS` or `KNOWN_RESPONSES` entry in jubilant-bassoon for this request. No change to the CRUNCH dedup window or to who is pinned. No production write: the probe body is `{}`, which the GameDO rejects before storage.

## Unblock criteria

None needed: nothing blocks Task 1. The relay's deploy workflow has its own gates (a staged-claim orphan once failed it before this CC-CMD existed: `docs/CC-CMD-2026-11-27-field-tonight-secret-bootstrap.md`); read the deploy run's own steps if it stops early, and do not rationalize it.

**Update 2026-12-08 (Task 3's `after` read waits on the deploy; unblock criteria, Rule 74).** Blocked by: `node scripts/staged-verifier-check.mjs` exits 1 on main (two rows tagged only as staged, with no verifier, `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md` lines 314-315, from `0aa16d58c`), which the deploy job runs at step 145; and no deploy of `src/index.js` has landed. Unblocked when that script exits 0 and `deploy.yml` on main concludes `success`. Verify: dispatch `gamedo-cors-verify.yml` with `label=after`, then `git fetch origin main && git show origin/main:outbox/gamedo-cors-verify-after-latest.txt | tail -1` must read `coverage: 3 of 3 routes answered; 3 of 3 carry access-control-allow-origin: *; label after; GREEN`. The CONTRACTS.md observation (no entry for these three routes) is for whoever next edits that file; this CC-CMD does not change it.
