# Addendum 2026-12-08 (evening): the three GameDO HTTP routes answer with CORS on the deployed relay, read from a runner

Addendum to `outbox/cc-session-2026-12-08-gamedo-http-cors.md`, which was written while the deploy was blocked and is on Drive as it was written. That document says the fix was "NOT deployed" and the `after` read "STAGED"; this one supersedes both statements. Spec: `docs/CC-CMD-2026-12-08-gamedo-http-routes-carry-no-cors.md` (Status DONE).

## Result

Done condition (the CC-CMD's Task 3, Rule 89): the committed runner artifact reads `coverage: 3 of 3 routes answered; 3 of 3 carry access-control-allow-origin: *; label after; GREEN`, each route with a status line.

`outbox/gamedo-cors-verify-after-latest.txt` (runner run 48186897040, committed in `794c5ceec`, read 2026-12-08T23:27:57Z):

| route (POST, body `{}`, Origin `https://jubilant-bassoon.jeffunglesbee.workers.dev`) | baseline 19:47Z (run 48146187870) | after 23:27Z |
|---|---|---|
| `/signal/crunch/probe/0` | 400 `Missing period`, ACAO absent | 400 `Missing period`, ACAO `*` |
| `/pin/game/probe/0` | 400 `Missing subscription`, ACAO absent | 400 `Missing subscription`, ACAO `*` |
| `/unpin/game/probe/0` | 400 `Missing endpoint`, ACAO absent | 400 `Missing endpoint`, ACAO `*` |

Status, body and `x-field-source: do:GAME_DO` are identical before and after on all three; only the header changed. That is the claim: the answer is now readable by a browser on another origin, and the DO's own behaviour did not change. `{}` never reaches a storage write (it is refused first), so the probe wrote nothing.

## How it got there (HEAD progression, from the first document's `0b60bc31b`)

| step | commit or run | what |
|---|---|---|
| fix of my own check | `0b60bc31b` | the check stubs `@cloudflare/puppeteer` (deploy run 48146419245 had failed at its step 78 on `ERR_MODULE_NOT_FOUND`) |
| records | `9bbbefaec`, `5547bab76` | session doc, CC-CMD status, HANDOFF; then a one-line fix of mine (below) |
| the blocker cleared | `842e92c8b` (the NBA box-score session) | the two untagged staged rows gained a verifier, `nba_oncourt_thresholds`, check 19; `node scripts/staged-verifier-check.mjs` exits 0 on main (13 of 13 claims resolved); Staged verification 48177432002 and Workflow YAML Gate 48177321676 `success`; Repo guards 48177322012 `success` |
| deploy | run 48179421973, `workflow_dispatch` on `ee68d7c90` | `success` at 2026-12-08T23:27:23Z; step 78 (my gate) `success`; step 151, "Deploy to Cloudflare Workers", `success` |
| after read | run 48186897040 | `success`; the artifact above |

The owner told me to tag the two rows if they were still untagged. When I checked (about 22:30Z) `staged-verifier-check` still exited 1 with those two. A tag needs a real verdict behind it, and I had read the checker, the verdict registry and the neighbouring harnesses and written nothing when I pulled again and found `842e92c8b`, by the other session, doing exactly that (per its commit message: 69 mutations and a parser pinned to two logs the real probe wrote; I read the message, not the harness). I did not tag and built nothing. I cannot say whether my message to that session caused its commit; I only know I sent it before the pull.

## One defect of mine, found and fixed (Rule 77)

After `9bbbefaec` the staged-claim check counted three untagged claims, not two. The third was my CC-CMD's update paragraph, which quoted the other session's rows in bold; the matcher (`STAGED_CLAIM` in `scripts/staged-verifier-check.mjs`) reads any bold span that starts with that word as a claim of the document. I had run three doc gates before that commit and not this one, and Repo guards failed at the same step as before, so the extra claim hid behind the existing red. I then told the owner my commits had added nothing else without having counted. Fixed in `5547bab76` (the bold removed from the quoted phrase; the unblock criteria kept). Lesson for the next docs commit in this repo: run `node scripts/staged-verifier-check.mjs` before committing anything under `docs/`.

## Rule 100: premises

| premise | the one command | result |
|---|---|---|
| the deployed relay now sends the header | `gamedo-cors-verify.yml` label `after`, from a runner | **held**: 3 of 3 routes, ACAO `*` |
| the fix did not change what the DO answers | the same three statuses and bodies, before and after | **held** on these three inputs; the DO's other paths were not exercised |
| the deploy at step 145 would fail | run the check locally, then deploy | **was wrong about where** (step 78 failed first), and by the time the deploy ran the check passed, because the other session tagged the rows |
| dispatching the deploy was safe to do once | read the check's exit and Repo guards before dispatching | exit 0 and the guards run `success`; one dispatch |

## Not shown

- A real browser reading the answer, and jubilant-bassoon's Layer 3 F02 and F03 going green. They fire only while a game satisfies CRUNCH TIME and the page has no open WebSocket to it, so a green run proves nothing and a red run does not mean this fix failed. The next live crunch window decides it.
- The real GameDO. The committed check drives a stub; the runner read drove the deployed worker with `{}`, which the DO refuses before it touches storage. Pin and fan-out behaviour on a real subscriber was not run.
- Any other route: `X-FIELD-Source` and the CORS headers were read on these three only.

## Scope notes for the owner

- Extra instrument: `gamedo-cors-verify.yml`, its script and a mutation harness were written for Task 3 because `relay-read.yml` is GET-only; two runner dispatches (baseline, after), one deploy dispatch.
- The early 503 and 400 returns of the three routes carry CORS too (inside the CC-CMD's Scope).
- Observed, not changed: `CONTRACTS.md` has no entry for these routes; `scripts/check-do-cors.mjs` budgets `game-do.js=19` unwrapped responses where the deploy log counts 15.

## Integration state (Rule 65)

- **Relay contract:** `POST /signal/crunch|/pin/game|/unpin/game/:sport/:gameId`: the DO's status and body, plus the relay's `CORS` headers. Deployed 2026-12-08T23:27Z.
- **Client consumer:** jubilant-bassoon `src/legacy/field.js`, `GameSocket.signalCrunch` and the CRUNCH TIME emitter. No client change was needed or made.
- **Integration status:** relay half VERIFIED on the deployed worker from a runner; client half UNTESTED (waits on a live crunch window).
- **Known mismatches:** none in field names.
