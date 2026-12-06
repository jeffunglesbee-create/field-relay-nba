# Claude Code Command — Layer 2's screenshot review never reaches the Claude proxy: the Courier's fetch ends `error code: 1042`

**Date:** 2026-12-03
**Repo:** field-relay-nba (`workers/field-deploy`); consumer: jubilant-bassoon `layer2_review.js`
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** A (a check that reports nothing, masked by a job that cannot fail the run)
**Confidence gate:** >= 95 before any commit
**Status (2026-12-06):** the 1042 is GONE and Layer 2 STILL DOES NOT RUN: a second finding, the Courier's model id
is retired (TASK 3 below, held for the owner). **Original status:** FILED, not dispatched. The change is one compatibility flag in
`workers/field-deploy/wrangler.toml`; this repo's CLAUDE.md says no wrangler
change without explicit approval, and the deploy it triggers is the full relay
deploy. Nothing below has been run with the flag; the owner decides.
**Filed by:** the jubilant-bassoon Desktop Safari and Chrome audit session
(`outbox/cc-session-2026-12-03-safari-audit.md` there; the Layer 1, 2 and 3
findings are in its `docs/CC-CMD-2026-12-03-layer1-layer3-masked-reds.md`, item 4).

---

## What was measured

1. **The first run after the print fix read four errors.** Since jubilant-bassoon `7658cc2e`
   `layer2_review.js` prints why a review ended ERROR, UNKNOWN or SKIP. Run 47207128368
   (head `7658cc2e`, workflow `Smoke Test + Live Verify`), job 144616299466, step 7
   `AI Screenshot Review (Layer 2)`: all four screenshots read
   `Proxy 404: error code: 1042`. The layer is non-blocking (`process.exit(0)`), so
   the step and the job concluded `success`. How long it has answered like this is
   not known: logs from before `7658cc2e` did not print the reason.
2. **The hop.** In CI `layer2_review.js` posts the screenshots to
   `https://field-deploy.jeffunglesbee.workers.dev/layer2` (GitHub OIDC). The
   Courier handler (`workers/field-deploy/src/index.js`, `/layer2`) then does
   `fetch('https://field-claude-proxy.jeffunglesbee.workers.dev', ...)` with
   model `claude-sonnet-4-20250514`, `max_tokens` 512, and on a non-OK answer
   returns `Proxy ${r.status}: ${body.slice(0,200)}`. The status was 404 and the
   body `error code: 1042`.
3. **What 1042 is.** Cloudflare's error table
   (`developers.cloudflare.com/workers/observability/errors/`, read 2026-12-03):
   "Worker tried to fetch from another Worker on the same zone, which is only
   supported when the `global_fetch_strictly_public` compatibility flag is used.
   Also returned for a workers.dev URL with no Worker serving it, such as a
   Worker with its workers.dev route disabled." Two readings, so one probe
   separates them.
4. **The probe** (field-laboratory `probe-url`, run 47211346660, job 144629281766,
   a runner's GET, 2026-12-03): `field-claude-proxy.jeffunglesbee.workers.dev`
   answered 405 "Method not allowed" (the Worker exists and serves its
   workers.dev route from the public internet); this relay's root answered 403
   "Path not allowed"; a workers.dev name that does not exist answered 404
   `error code: 1042`. So the second reading (the proxy's route disabled) is
   refuted, and what is left is the first: the Courier's fetch to a sibling
   Worker on the same account.
5. **The configuration difference.** `workers/field-deploy/wrangler.toml` has
   `name`, `main` and `compatibility_date = "2026-05-18"` and no flags. The relay's own
   `wrangler.toml` has `compatibility_flags = ["global_fetch_strictly_public",
   "nodejs_compat_v2"]`, and the relay calls the same proxy
   (`JOURNALISM_CLAUDE_PROXY`, `src/index.js`) for journalism.

## Premises, one command each

| premise | refuting command | status |
|---|---|---|
| the flag removes 1042 for the Courier's call | a `/layer2` call after the flag deploys; the result's `review` is not `Proxy 404` | **untested** |
| the proxy accepts what the Courier sends | the same call: a verdict `PASS` or `FAIL`; the hop never reached the proxy, so the model id, the vision payload and `max_tokens` have never been exercised from here | **untested** |
| the flag is safe for the Courier's other fetches | its other outbound calls (read from `workers/field-deploy/src/index.js`) are to GitHub's OIDC issuer and `api.github.com`, both public hosts; the flag changes routing only for requests to the Worker's own zone (Cloudflare's compatibility-flags page) | read, not run |

## TASK 1 — the owner's decision

- **(a) The flag** (recommended): add `compatibility_flags = ["global_fetch_strictly_public"]`
  to `workers/field-deploy/wrangler.toml`. Cloudflare documents the flag as the
  way a Worker may `fetch` another on the same zone; the relay already runs with
  it. A change under `workers/**` runs the full relay `deploy.yml`, which also
  deploys the Claude proxy Worker.
- **(b) A service binding** from the Courier to `field-claude-proxy` and
  `env.PROXY.fetch(...)` in the handler. No public routing, but it is a binding
  (this repo's rule: explicit approval) and a code change.
- **Either way, bound the spend.** Layer 2 runs in `smoke-and-verify.yml`, which
  runs on every push to jubilant-bassoon `main`, and each run sends four
  screenshots to a vision model. The cost per run is not measured. Recommended
  with (a): Layer 2 on `workflow_dispatch` and on deploy-triggering pushes only,
  as a separate change in jubilant-bassoon.
- Rule 45: nothing here is a legal or terms question.

## TASK 2 — execution, once the owner has chosen (Rule 87.3)

1. Apply the choice and push to main; watch the relay deploy to green.
2. Dispatch `smoke-and-verify.yml` in jubilant-bassoon and read the Layer 2 step.
3. If the first line of any review is still `Proxy 404`, stop: the cause was
   not the flag, and this document is reopened with the new measurement.
4. If it is another error (for example a 400 from the model id), that is a
   second finding: record it here with the status and body it printed.

## Done condition (Rule 90 artifact)

A Layer 2 job log, by job id, in which each of the four screenshot reviews prints
a first line beginning `PASS` or `FAIL` (not ERROR, UNKNOWN or SKIP), committed
as an `outbox/` manifest with the run id.

## Not to do

No change to `field-claude-proxy`. No model change. No `continue-on-error`
change here (jubilant-bassoon, owner: Task 8 of its Layer 1/3 CC-CMD). No claim
that Layer 2 is working until the done condition's log exists.

---

## Status addendum 2026-12-06 — measured after the flag shipped (BUILD-ON-A: added here, not filed as a duplicate)

**Measured.** jubilant-bassoon `smoke-and-verify.yml`, run **47713752784** (`workflow_dispatch`, head `cc1aab8b72a695a1c03bf6e20af8a7ae4807a281`),
job **146293227310** ("Viewport geometric invariant tests (Layer 1)"), step "AI Screenshot Review (Layer 2)", `conclusion: success` (the layer is non-blocking):

```
  CI mode → calling Courier Worker /layer2 via OIDC...
  ⚠️ 360px: ERROR     Proxy 404: {"type":"error","error":{"type":"not_found_error","message":"model: claude-sonnet-4-20250514 was not found. It was retired on 2026-06-15. ...
  ⚠️ 393px: ERROR     (same body)      ⚠️ 820px: ERROR     (same body)      ⚠️ 1200px: ERROR     (same body)
── Layer 2 did not run: 4 of 4 reviews errored (Courier OIDC) ──
```

Coverage: 4 of 4 screenshots errored with the same body; 0 of 4 reached a verdict. `error code: 1042` appears nowhere in the Layer 2 output (the one `1042`
in the job log is the tail of an apt timestamp, line 331, not an error).

| premise (table above) | now | evidence |
|---|---|---|
| the flag removes 1042 for the Courier's call | **HELD, for the call**: the answer changed from Cloudflare's `error code: 1042` to an Anthropic `not_found_error` body, which only a request that reached Anthropic can produce | the job log above. `compatibility_flags = ["global_fetch_strictly_public"]` is in `workers/field-deploy/wrangler.toml` at HEAD (shipped in `2303ed6f`). That the Courier was redeployed with it was not read from a deploy log; the changed answer is the evidence |
| the proxy accepts what the Courier sends | **REFUTED** | the model id in the body is retired. `callClaude` in `workers/field-claude-proxy/src/index.js` sends `raw` (the caller's body) to Anthropic unchanged, so the id comes from the Courier, not the proxy |

**The done condition is NOT met.** No review printed `PASS` or `FAIL`. Task 2 step 4 applies: this is the second finding, recorded with the status and body it printed.

### TASK 3 — the Courier's model id is retired (second finding; HELD for the owner, not built)

- **Where, probed 2026-12-06 with `grep -rn claude-sonnet-4-20250514 workers/ src/`:** `workers/field-deploy/src/index.js:187` (`model:'claude-sonnet-4-20250514', max_tokens:512,`, the request) and `workers/field-deploy/src/index.js:203` (`return jr({ ok:true, results, model:'claude-sonnet-4-20250514'`, echoed in the
  response); jubilant-bassoon `layer2_review.js:25` (`MODEL`, used by the local path and printed in the step summary). **Also** `src/index.js:5863` (`model: 'claude-sonnet-4-20250514',` above `max_tokens: 350,`) in the
  relay's World Cup movers brief (`wc:brief:movers`): the same string, a direct call to `api.anthropic.com`, and a non-OK answer is swallowed (`if (briefRes.ok)` has no else).
  Whether that path runs today (is `ANTHROPIC_API_KEY` bound, is the projections cron still scheduled, is there a significant mover) was NOT probed; it is listed, not claimed broken.
- **Why held.** (1) "Not to do" above says "No model change"; it was written to bound the flag change, and it is the owner's line to lift. (2) The choice is a spend choice:
  four vision requests per run on every push to jubilant-bassoon `main`, cost per run unmeasured because no call has ever succeeded. The handoff asked for the gating
  decision to be reported, not changed: **recommendation unchanged, Layer 2 on `workflow_dispatch` and deploy-triggering pushes only, as a separate jubilant-bassoon change.**
  (3) A change under `workers/**` runs the full relay `deploy.yml` (about 117 local checks before the deploy step).
- **Premises, one command each, to run before any edit:**

| premise | refuting command | status |
|---|---|---|
| the replacement id exists and takes an image | a runner POST to `field-claude-proxy` with the candidate id, one 1x1 PNG and `max_tokens` 8 (the pattern of `scripts/jlayer-model-probe.mjs`); expect 200 and a `content[0].text` | **untested** (candidate named in this session's own model list: `claude-sonnet-5-5`; Haiku 5.5 `claude-haiku-5-5` is the cheaper alternative; neither has been sent) |
| the proxy sends an image-bearing body down the Claude path whatever the id | read the proxy's vision detection, then the same POST | **untested** |
| `layer2_review.js` parses the new model's reply (`VERDICT: PASS` / `FAIL`) | the first real reply, by job id | **untested** |

- **Execution once the owner names the model (Rule 87.3):** (1) run the first probe on a runner; (2) edit the two lines of `workers/field-deploy/src/index.js` named above and
  `layer2_review.js:25` to the same id (one id, two repos, in the same session: ATOMIC-A); (3) push the relay edit to `main`, watch `deploy.yml` to green;
  (4) dispatch `smoke-and-verify.yml` and read the Layer 2 step.
- **Done condition (Rule 90 artifact):** a Layer 2 job log, by job id, in which each of the four reviews prints a first line beginning `PASS` or `FAIL`, committed as
  an `outbox/` manifest with the run id.

