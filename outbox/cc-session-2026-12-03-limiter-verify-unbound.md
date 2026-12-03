# Session 2026-12-03 (after the owner's "No"): the limiter verifier passes a burst served whole as `unbound`

**Ask:** the owner's standing order, "Fix all reds: decisions: Go with Claudes best recommendations and state what they are", and their word "No" (2026-12-03, after the 12:09Z "Yes" recorded in `outbox/cbbd-terms-read-20261202.md`) to my yes/no question on a Durable Object cap for `/cbbd`. The cap is declined. It left one red: the dispatch-only `CBBD limiter verify` workflow (last red: run 46926321664, state `never-limited`, artifact `outbox/cbbd-limiter-verify-20261202T163623Z.json`).
**Task:** change the instrument, not the deployment. `src/`, `wrangler.toml`, the routes and CONTRACTS.md are untouched.
**Commits:** `fd8d74e1` (the instrument); the runner's own artifact commit `309319ad`; this doc and the HANDOFF entry.

## Result

- `CBBD limiter verify` run **47114780352**, on `fd8d74e1`: `success`, 2 m 29 s (the self-test and the 65 mutants took 2 m 13 s of it, the burst 2 s). State `unbound`, one attempt, 30 of 30 reads reached the vendor, 0 refused, 0 other, Cloudflare locations EWR and IAD. Artifact `outbox/cbbd-limiter-verify-20261203T132330Z.json`; log `outbox/cbbd-limiter-verify-latest.txt`.
- Done condition (Rule 87), met: the workflow's latest run is green, with the artifact above, and its own output says it did NOT show a refusal.
- **The deployed limiter was not shown to be finite today.** Over the five bursts that have reached it (2026-12-02 13:30Z, 16:36Z three times, and today) it refused in one (SEA, 7 of 30) and let 30 of 30 reads through in the other four (ATL and DFW three times, EWR and IAD once). The old verifier read that as a defect in the deployment; the platform documents it as expected (below), so the defect was the verifier's premise.

## Decision, stated

**A burst in which every read was served (a vendor read or a cache hit) and none was refused is now `unbound`: green after one burst, printed `PASS  limiter-present  unbound`, with a warning annotation and a coverage line that says it did NOT show a refusal. Every defect state stays red.**

Why the instrument and not the deployment: the verifier's premise was that one 30-read burst must contain a refusal. The platform does not promise that, so the verifier was red for a reason that is not a defect. The design that gives a strict limit is a Durable Object cap, which the owner declined, so the deployment stays as it is.

Considered and not chosen:

| option | why not |
|---|---|
| leave it red | a red that cannot clear hides the next real red |
| delete the workflow | it is the only check that Cloudflare accepted the binding and that `/cbbd` does not fail closed on every cold read (the 503 states `limiter-missing` and `limiter-unreadable`); `scripts/check-cbbd-proxy.mjs` proves the route over a stub limiter, not over Cloudflare's binding |
| a serial or single-connection burst | the first read writes the KV entry and the other 29 are cache hits, so the limiter is asked once |
| a larger burst | more vendor reads per dispatch, and a vendor 429 is remembered by the relay (the 15:32Z run: all 90 reads, in three bursts, were 429s and none reached the limiter) |
| a coalescer inside the isolate | a new feature in the route, outside this task |
| retry an `unbound` burst for a refusal | measured futile on the one run that tried it (ATL and DFW, three bursts, 0 of 90 refused): 60 more vendor reads and two minutes for no new answer |

## The premise, and the attempt to refute it (Rule 100)

Premise: the platform promises no refusal in one burst, so demanding one is a defect in the instrument.

- **The vendor of the binding says so.** Cloudflare, Workers Rate Limiting (the page reads "Last updated Nov 12, 2026"; read 2026-12-03 through the Cloudflare docs search): "Rate limits are approximate and apply separately in each Cloudflare location. Requests can exceed your configured limit while counts update in the background." Under Accuracy: "if you configure 30 requests per 10 seconds, a burst of requests can result in more than 30 calls to `limit()` returning `success: true`" (30 is the page's example; this binding is 5 per 10 s). Under Strict limits: "If you need one strict limit across all locations, implement a rate limiter with Durable Objects."
- **The three committed artifacts agree** (re-read for this session by printing each one's attempts, statuses, locations and counts). `outbox/cbbd-limiter-verify-20261202T133051Z.json` (run 46892032469): SEA, 23 reached the vendor, 7 refused, `live`. `outbox/cbbd-limiter-verify-20261202T153244Z.json` (run 46915101415): STL and PIT, 90 reads all 429 "other", none reached the limiter (`not-observable`; a remembered vendor 429, fixed the same day). `outbox/cbbd-limiter-verify-20261202T163623Z.json` (run 46926321664): ATL and DFW, three bursts, 30 of 30 reached the vendor in each, 0 refused (`never-limited`).
- **The refutation attempt, one command: today's dispatch.** If the limiter refused reliably, it would have printed `live`. It printed `unbound`.

## What changed (commit `fd8d74e1`: three files, 73 insertions, 30 deletions)

| burst | before | after |
|---|---|---|
| every read served (vendor reads, cache hits), none refused, none an error | `never-limited`, red, three bursts and two 65 s waits | **`unbound`, green, one burst**, `PASS  limiter-present  unbound`, warning annotation |
| none refused by the limiter, and some reads an error or the vendor's own 429 | `never-limited`, red | `never-limited`, red (now only this case) |
| a refusal of the documented shape, and a read through | `live` | `live` |
| a 401, a 503 naming the limiter, a malformed refusal, a burst that never reached the limiter, a burst where everything was refused | red | red |

`RETRYABLE` is unchanged and `unbound` is conclusive (the loop stops at it). `unbound` is judged after the defect states, so a down limiter or a refused bearer among otherwise-served reads is still that defect. Files: `scripts/cbbd-limiter-verify.mjs`, `scripts/mutate-cbbd-limiter-verify.mjs`, and the header comment of `.github/workflows/cbbd-limiter-verify.yml`, which also stops saying the vendor is asked by "at most the limiter's own allowance" (23 and 30 of 30 reads reached it). The script's header cites the Cloudflare page with its date and says the 30 in the quoted sentence is the page's example.

## Verified (artifacts, Rule 89)

- **Self-test 61 of 61** (was 53) and **mutation harness 65 of 65 caught** (was 50; 1 m 45 s before, 2 m 04 s now), both local, every anchor unique and applied. The runner ran the same two commands in the step "The instrument proves itself first" and it ended `success`; I did not read the printed counts from the runner's log. Five existing anchors changed with the source; fifteen mutants are new. For seven of the new ones I printed the FAIL rows and each fails on the row written for it, not on something incidental: an error among served reads tolerated (the single-ERR row), `unbound` judged before the defect states (the down-limiter and refused-bearer row), `unbound` not conclusive (the `finalVerdict` row), `unbound` retried (the retry-set row and the three-attempt row), the `limiter-live` label on `unbound` (the label row), the warning printed for every verdict (the live-run and vendor-429 rows), and the count of reads reaching the vendor taken from the refusals (the warning and coverage rows).
- **An `unbound` run's real output**, read from the committed log `outbox/cbbd-limiter-verify-latest.txt` (run 47114780352): `PASS  limiter-present  unbound`; `COVERAGE: 30 parallel reads of ONE url (/cbbd/scoreboard) from ONE runner, 1 attempt(s); Cloudflare locations seen: EWR,IAD. This shows the binding is present and lets reads through. It did NOT show a refusal, so it does NOT show the limit is finite ...`; and the `::warning title=cbbd-limiter-verify::no read was refused (30 of 30 reads reached the vendor ...` line. The artifact and the log carry no bearer (the only match for "bearer" is the prose "0 were refused for the bearer").
- **Local guards on the final tree, all exit 0:** `scripts/workflow-yaml-check.mjs` (240 workflow files, 0 failing), `scripts/check-push-lands.mjs` (0 defects), `scripts/check-workflow-timeouts.mjs` (0 findings), `scripts/check-workflow-if-eval.mjs` (74 of 74), `scripts/check-cbb-commit-step.mjs` (30 of 30, which runs this workflow's commit step against a bare origin), `scripts/check-no-literal-secret-writes.mjs` (240 scanned), `scripts/check-commit-skip-prose.mjs` (the commit message is clean).
- **Runner guards on `fd8d74e1`:** Workflow YAML Gate run 47114761627 `success`. Repo guards run 47114761637 `success` (71 of 71 steps, 30 m 13 s).
- **No deploy:** `deploy.yml` triggers only on `src/**`, `wrangler.toml` and `workers/**`; the push to `fd8d74e1` started two runs (Repo guards and Workflow YAML Gate) and no deploy; the third run on that SHA is my dispatch of this verifier. The next deploy runs the new self-test and harness in its pre-deploy gate (they are deterministic: the stub has no wall-clock window).

## What this does not show (Rule 91)

- It does not show the limit is finite at EWR or IAD, or anywhere else. The one refusal on record is SEA, 2026-12-02 13:30Z. The route's behaviour on a refusal is covered offline by `scripts/check-cbbd-proxy.mjs` and the limiter mutants in `scripts/mutate-cbbd-proxy.mjs`.
- A storm is NOT reliably bounded by this binding: 30 of 30 reads reached the vendor in four of five bursts. This is the partial mitigation `wrangler.toml` already calls "a partial mitigation, not a cap". The owner declined the cap, so that is the standing state. The comment in `src/cbbd.js` that says "this bounds a storm; it does not make a hard cap" is stronger than these five bursts support (see Adjacent).
- An `unbound` run in which only a few reads reach the limiter (a burst that serialised: one vendor read and 29 cache hits) is also `unbound`; the counts in the verdict line show it. None of the five bursts so far did (23 to 30 of 30 reached the vendor). That is a measurement of five bursts, not a property.
- It reads from one runner, at the locations it prints, and measures no tightness.
- Cost: one dispatch is up to 30 vendor reads (today 30). `live` and `unbound` stop after one burst; a burst that is never refused used to cost up to 90.

## Adjacent, not changed here (Rule 69)

- The COVERAGE line of a FAIL run still says "This shows the binding is present, lets reads through and refuses at least once with the documented shape", which a red run did not show. It predates this change and prints for every state except `unbound`; left as it was.
- `src/cbbd.js` (the comment "so this bounds a storm; it does not make a hard cap") and `CONTRACTS.md` (the line "A flood is bounded by the limiter only when the limiter binds, and it was measured NOT to bind in one of two runs") count two runs; there are now three that reached the limiter, and it bound in one. Those two files, and the CBBD Rule 45 wording they still carry from 2026-12-02 ("NOT DECIDED"), are corrected together when they next change: a `src/` change deploys, and CONTRACTS.md needs the jubilant-bassoon copy synced. HANDOFF carries the pointer.
- The 2026-12-02 session docs still list the Durable Object cap as an owner-only residual. They are not edited: the push path uploads only files added in a push, so an edited doc already on Drive would need a manual re-delivery and would leave a same-titled duplicate. This doc and the HANDOFF entry supersede them.

## Integration state (Rule 65)

- **Relay contract:** none changed. The verifier reads `/cbbd/scoreboard` with the admin bearer exactly as before.
- **Client consumer:** none; the verifier is a dispatch-only runner workflow.
- **Integration status:** VERIFIED, run 47114780352 (above).
- **Known mismatches:** the two wording items under Adjacent.

## Delivery

New file, so the Drive upload workflow's push path delivers it; no manual dispatch is needed unless this file is edited after it is pushed.
