# Session 2026-12-08: the three GameDO HTTP routes answer with CORS (built; deploy and the `after` read are STAGED)

Spec: `docs/CC-CMD-2026-12-08-gamedo-http-routes-carry-no-cors.md` (filed from jubilant-bassoon, Layer 3 F02 and F03).
Branch: main throughout.

## Result

| | state | evidence |
|---|---|---|
| Defect on the deployed relay | **shown** | runner run 48146187870, 2026-12-08T19:47Z: `/signal/crunch/probe/0`, `/pin/game/probe/0`, `/unpin/game/probe/0` answer 400 (`Missing period`, `Missing subscription`, `Missing endpoint`) with `access-control-allow-origin` absent on 3 of 3. Artifact: `outbox/gamedo-cors-verify-baseline-latest.txt` (commit `0e540cf99`). |
| Fix in source | **built** | `88aca2381`: `withCors()` rebuilds the DO's `Response` at the route; the early 503 and 400 returns carry `CORS` too. 25 insertions, 12 deletions in `src/index.js`. |
| Check on the fix | **proven** | `scripts/check-gamedo-http-cors.mjs` runs the real `worker.fetch` over a stub `GAME_DO`: 46 assertions, 0 failed. On the pre-fix source the same check failed 18 (`outbox/gamedo-http-cors-prefix-2026-12-08.txt`). |
| The check fails on purpose | **proven** | `scripts/mutate-gamedo-http-cors.mjs`: 19 of 19 runs as declared (17 mutants that must turn rows red, 1 declared equivalent survivor, 1 control); anchors unique and applied 18 of 18; `src/index.js` untouched. |
| The instrument that reads the deployed relay | **proven** | `scripts/gamedo-cors-verify.mjs --self-test` 8 cases; `scripts/mutate-gamedo-cors-verify.mjs` 9 of 9 (7 mutants, 1 declared equivalent, 1 control), anchors 8 of 8. |
| Deployed | **NO** | run 48146419245 (on `88aca2381`) failed at step 78, my own gate. See "The process incident". The `src/` change has not reached production. |
| `after` read on the deployed relay | **STAGED** | needs the deploy. Unblock criteria below. |

## HEAD progression

`4956a94c6` CC-CMD filed -> `62726a5da` instrument (workflow, script, harness, mutation result) -> `0e540cf99` runner commits the baseline artifact -> `88aca2381` fix, check, harness, deploy gate step -> `bece1c4cc` (another session's odds census, not mine) -> `0b60bc31b` the check stubs `@cloudflare/puppeteer` -> the docs commit that carries this file.

## The process incident (Rule 77: read, reproduced, fixed by code)

Deploy run 48146419245 failed at step 78, "The three GameDO HTTP routes answer with CORS, and the check can fail": `ERR_MODULE_NOT_FOUND: Cannot find package '@cloudflare/puppeteer' imported from src/browser-do.js`.

- **Cause.** The check imports the real `src/index.js`, which pulls in `browser-do.js`. This repo's CI does not install `@cloudflare/puppeteer`. Every sibling check that imports the worker registers a resolve hook that stubs that one package (16 scripts carry it, counted by `grep -l "'@cloudflare/puppeteer'" scripts/*.mjs`, `scripts/check-cbbd-proxy.mjs` among them). Mine did not, and it had only ever run in a checkout that has `node_modules`, which is a copy of the runner's environment.
- **Reproduced before fixing.** `mv node_modules/@cloudflare/puppeteer` aside, run the check: the same error, exit 1. The package was put back afterwards.
- **Fix** (`0b60bc31b`, one file, 7 lines): the repo's own hook. With the package moved aside again, all four commands of the step pass (46 assertions; 19 of 19; 8 cases; 9 of 9).
- **What this says about my earlier claim.** I had reported the relay's read-only gates as passing. They passed in a checkout with `node_modules`. That is a local statement, and the one command that would have tested the claim (hide the package) cost seconds. I did not run it before pushing.
- **A prediction I got wrong.** I predicted this deploy would fail at step 145. It failed at step 78. Step 145 is still red for a separate reason, below.

## The second blocker, not mine (measured)

`Repo guards` has been red on main since `0aa16d58c` (2026-12-08T16:06Z, a commit from session `session_01CggeNYeRY9ownjnFMvd6sS`, the NBA box-score CC-CMD); the last green was `553733279`. Failed step on every run since, including 48143166115, 48146168592 and 48146419306: "a staged claim names a verifier that exists and runs". Output: 2 staged claims name no verifier, `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md` lines 314 and 315 (the on-court players row and the stint plus-minus row).

The deploy job runs the same command at step 145 (`.github/workflows/deploy.yml:1400`). `node scripts/staged-verifier-check.mjs` exits 1 on current main (run locally 2026-12-08 at `0b60bc31b`). The deploy has not been dispatched since, because it would fail at that step with certainty. Tagging those rows needs a verdict from `scripts/staged-verdicts.mjs`, which is that session's design; I sent it the facts and did not touch its CC-CMD.

## STAGED: the `after` read (Rule 74)

- **Staged:** the deployed relay answering the three routes with `access-control-allow-origin: *`.
- **Blocked by:** (1) `staged-verifier-check` red on main (two untagged claims in another session's CC-CMD); (2) a deploy of `src/index.js` has not happened.
- **Unblocked when:** `node scripts/staged-verifier-check.mjs` exits 0 on main, then `deploy.yml` is dispatched on main and concludes `success`.
- **Verify:** `gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/gamedo-cors-verify.yml/dispatches -f ref=main -f 'inputs[label]=after'`, then `git fetch origin main && git show origin/main:outbox/gamedo-cors-verify-after-latest.txt | tail -1`. **Done condition:** that last line reads `coverage: 3 of 3 routes answered; 3 of 3 carry access-control-allow-origin: *; label after; GREEN`, with all three status lines 400.
- A check-in is armed for this (`trig_01Y2qg6hpQg4BeTw35qVLvpn`, 2026-12-08T21:17Z). The result goes in a NEW addendum file, because the Drive uploader sends only added files.

## Rule 100: the premises, and what refuted them

| premise | the one command | result |
|---|---|---|
| the check works on the runner because it works here | hide `node_modules/@cloudflare/puppeteer`, run it | **refuted** (it died with `ERR_MODULE_NOT_FOUND`); run 48146419245 had already shown it. Not run before the push. |
| the defect is on the deployed relay, not only in source | `gamedo-cors-verify.yml` label baseline from a runner | **held**: 3 of 3 routes, ACAO absent |
| `{}` writes nothing | `src/game-do.js` 117-222: `/pin` needs `subscription.endpoint`, `/unpin` needs `endpoint`, `/signal/crunch` needs `period`, each 400 before any storage `put` | **held** by source and by the live 400 bodies above |
| the Repo guards red is mine | `gh api` runs list for guards.yml: first red at `0aa16d58c`, before any commit of mine; the failing lines are in a file I never touched; that commit's session id differs from mine | **refuted** (it is the other session's) |
| the deploy will fail at step 145 | the deploy log | **wrong about where**: it failed at step 78 first. The step 145 claim rests on the local reproduction, not on a deploy that reached it. |

## Not shown

- A real browser reading the answer. The jubilant-bassoon Layer 3 F02 and F03 fire only while a game satisfies CRUNCH TIME and the page has no open WebSocket to it, so their green is data-dependent: one green run proves nothing, and a red does not mean this fix failed.
- The real GameDO. The check drives a stub that returns a bare `Response`. The DO's dedup and fan-out are untouched by this change and were not run.
- Whether a pinned subscriber receives a push. That is outside this change.

## Observed, not mine, not changed

- `CONTRACTS.md` has no entry for `POST /signal/crunch`, `/pin/game`, `/unpin/game`. The response shapes are unchanged (the DO's status and body) apart from the added CORS headers.
- `scripts/check-do-cors.mjs` budgets `game-do.js=19` responses without CORS; the deploy log counts 15. The budget is loose by 4. Lowering it is its own commit.

## Process note

A first gate sweep run in the working tree while uncommitted edits existed was contaminated by in-place `mutate-*` harnesses (stray `src/.mutant-*.js`, a ratchet failure naming them). I stopped it, confirmed `git diff` equalled the saved patch and that the stray files were gone, then ran only read-only checks one at a time. Do not run the full sweep with uncommitted edits.

## Integration state (Rule 65)

- **Relay contract:** `POST /signal/crunch/:sport/:gameId`, `POST /pin/game/:sport/:gameId`, `POST /unpin/game/:sport/:gameId`. Status and body are the GameDO's; headers are the DO's plus `Access-Control-Allow-Origin: *`, `Allow-Methods`, `Allow-Headers`, `Expose-Headers` (the relay's `CORS`). The early 503 (`GAME_DO binding not configured`) and 400 (`Missing sport or gameId`) carry `CORS` too. WebSocket route unchanged.
- **Client consumer:** jubilant-bassoon `src/legacy/field.js`: `GameSocket.signalCrunch` and the emitter beside the CRUNCH TIME badge (per the CC-CMD). `pin/game` and `unpin/game` have no page consumer as of 2026-12-08.
- **Integration status:** STAGED (source fixed, not deployed).
- **Known mismatches:** none in field names.
