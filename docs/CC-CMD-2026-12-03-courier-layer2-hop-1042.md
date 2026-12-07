# Claude Code Command — Layer 2's screenshot review never reaches the Claude proxy: the Courier's fetch ends `error code: 1042`

**Date:** 2026-12-03
**Repo:** field-relay-nba (`workers/field-deploy`); consumer: jubilant-bassoon `layer2_review.js`
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** A (a check that reports nothing, masked by a job that cannot fail the run)
**Confidence gate:** >= 95 before any commit
**Status (2026-12-07): DONE.** Layer 2 runs: 4 of 4 reviews answered PASS or FAIL on a deployed Courier (jubilant run 47733952054, job 146350921716; manifest `outbox/courier-layer2-verify-20261207.json`). Open items the addendum names: the movers brief (Task 4) and one real-or-misread FAIL at 820px.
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

No change to `field-claude-proxy`. No model change (LIFTED 2026-12-06, see the addendum below: the owner chose Haiku). No `continue-on-error`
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

- **Where, probed 2026-12-06 with `grep -rn claude-sonnet-4-20250514 workers/ src/`:** `workers/field-deploy/src/index.js:187` (the request; `model:'claude-sonnet-4-20250514', max_tokens:512,` when probed, and since `79a5f913` `model:'claude-haiku-4-5-20251001', max_tokens:512,`) and `workers/field-deploy/src/index.js:203` (echoed in the
  response; `return jr({ ok:true, results, model:'claude-sonnet-4-20250514'` when probed, since `79a5f913` `return jr({ ok:true, results, model:'claude-haiku-4-5-20251001'`); jubilant-bassoon `layer2_review.js:25` (`MODEL`, used by the local path and printed in the step summary). **Also** `src/index.js:5863` (`model: 'claude-sonnet-4-20250514',` above `max_tokens: 350,`) in the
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

---

## Status addendum 2026-12-07 — the owner chose Haiku; what was built and measured (BUILD-ON-A: added here)

**Owner ruling, 2026-12-06:** "use haiku ... everything else go with claude's best recommendations and state what they are." That lifts the "No model change" line above and
decides Task 3's spend question in favour of the cheaper model. The recommendations adopted for the rest (stated to the owner in the report that followed this commit):

1. **Model id: keep `claude-haiku-4-5-20251001`**, the id `79a5f913` (relay Courier, both lines) and jubilant-bassoon `81a7eb1` (`layer2_review.js:25`) already carry. Reasons: it is
   already committed in both repos (ATOMIC-A holds); it is the id every relay J-layer call site already sends; the runner probe below measured it answering an image request through
   `field-claude-proxy`; changing it again would cost another full relay deploy (`workers/**` runs all of `deploy.yml`) for no measured gain. Not known: when `claude-haiku-4-5-20251001`
   retires. The probe (below) is the tool that finds out again, and costs one dispatch.
2. **Gating: Layer 2 runs on `workflow_dispatch` and on pushes that touch a deploy path, not on every push** (jubilant-bassoon `af21c92`, `layer2_gate.js`, 28 checks and 27 of 27 mutants).

**Premises of Task 3, measured.** `scripts/courier-layer2-model-probe.mjs`, workflow `courier-layer2-model-probe.yml` (dispatch only), run **47724642936** on `9fc9f276`, artifact
`outbox/courier-layer2-model-probe-latest.txt`. The probe sends the 1x1 PNG with `Origin` set as the Courier sets it, to `field-claude-proxy`, with a positive control (text only) and a
negative control (the retired id, which must be `not_found_error`); a result counts only when both controls fired.

| premise | now | evidence |
|---|---|---|
| the replacement id exists and takes an image | **HELD for both ids** | `claude-haiku-5-5` + image: 200, reply "OK"; `claude-haiku-4-5-20251001` + image: 200, reply "OK"; control text-only 200; the retired id 404 `not_found_error` ("It was retired on 2026-06-15") |
| the proxy sends an image-bearing body down the Claude path whatever the id | **HELD** | the same two answers: a body with an image and either id was answered by a Claude model |
| `layer2_review.js` parses the new model's reply (`VERDICT: PASS` / `FAIL`) | **UNTESTED** | needs the first real Layer 2 run; the probe's reply is "OK", not a verdict |

Coverage: 4 of 4 requests answered (3 answered, 1 `model-not-found` as the negative control requires). The probe has 28 mutants, 28 caught.

**The done condition is NOT yet met.** It needs the Courier redeployed with the new id (relay `deploy.yml` run **47724475610** on `79a5f913` was in progress at the CBB gate step when
this was written; it is a ~180-step job) and then one `smoke-and-verify.yml` dispatch in jubilant-bassoon whose four Layer 2 reviews each print `PASS` or `FAIL`.
That dispatch and its log are the next numbered step, not a carry-forward; if they print anything else, that is the third finding and is recorded here with the body it printed.

### TASK 4 — the movers brief's retired model id (`src/index.js`, third site; DOCUMENTED 2026-12-07, BUILT 2026-12-07 later the same day: see "Task 4 built" at the end of this section)

Probed 2026-12-07 through `probe_relay_route` (a self-fetch of two KV-only routes; no ESPN read): `GET /wc/brief/tournament` answered `{"ok":true,"brief":null}`, and `GET /wc/movers` answered
`{"significant":false,"maxChampShift":0,"shifts":[],"narrativeSeeds":[],"triggerGame":null,"computedAt":"2026-12-06T22:48:39.653Z"}`. Read with care: `wc:movers:current` has TWO writers, and the body above is BracketDO's (`src/bracket-do.js` writes `significant` and `maxChampShift`); the writer the brief hangs off,
`runWCTournamentProjections` in `src/index.js`, writes `gainers` and `losers`. So the movers read shows BracketDO wrote inside the last 24 hours (a TTL of 86400 s) and that nothing moved; it does NOT show
that `runWCTournamentProjections` ran. The brief is null, which is what a branch that did not fire gives, and also what a branch that fired and failed gives.
The site `model: 'claude-sonnet-4-20250514',` above `max_tokens: 350,` is therefore a retired id on a branch whose liveness is UNPROVEN: if it fires it sends the retired id, `briefRes.ok` is false,
and the `if (briefRes.ok)` has no else, so it fails without a log line.

NOT measured: whether `ANTHROPIC_API_KEY` is bound on the relay (a Worker secret cannot be listed from here), and whether the branch ever fired after 2026-06-15 (its KV value expires in a day, so an
old failure leaves nothing to read). So this is not claimed broken, and not claimed working.

**Why not changed in this session.** (1) It is not the Courier: the owner's "use haiku" settled Layer 2, and a model change to a published-prose path (`wc:brief:movers` is served by `/wc/brief/tournament`)
changes what readers are shown, which is the owner's line under the relay's "do not change the journalism prompt structure" rule. (2) A `src/**` edit runs the whole relay deploy. (3) The prompt was written
for another model, and no Haiku output has been read for it.
**Unblocked by:** the owner naming the model for this path. **Execution then (Rule 87.3):** (1) this path calls `api.anthropic.com` directly with `env.ANTHROPIC_API_KEY`, not the proxy, so
`scripts/courier-layer2-model-probe.mjs` cannot test it as it stands; send it through `field-claude-proxy` as the J-layer sites do (one edit), then run that probe's pattern with the chosen id;
(2) add a check that fails when `src/` or `workers/` holds a model id the probe reports `model-not-found` (the guard that would have caught all three sites); (3) read `/wc/brief/tournament`
after a significant mover. **Done condition (Rule 90):** `grep -rn "claude-sonnet-4-20250514" src workers` prints nothing, and the check in (2) goes red on a copy that restores the string.

**Task 4 built (2026-12-07, relay `main`).** The unblock criterion ("the owner naming the model for this path") is met in the owner's words: "the default for briefs, is Gemini flash-lite 3.1 (re-read j-layer/brief architecture docs if necessary)". That is not a model id for this path to carry; it is the proxy's default, and the J-layer convention (`CLAUDE.md`, "Journalism Model") is that a call site sends `model: 'claude-haiku-4-5-20251001'` and lets `field-claude-proxy` choose, with the answering model readable only in the `X-FIELD-Model` response header. So the site now follows the convention, and no id for Gemini is written anywhere:

1. **`949141cf`** sends the brief through `JOURNALISM_CLAUDE_PROXY` with `X-FIELD-Relay: env.RELAY_SHARED_SECRET`, as every other journalism call does. The request body comes from `moversBriefProxyBody(prompt)` in `src/wc-tournament-projections.js`, so the relay and the probe in task 3 build one body. The gate on the branch changed from `env.ANTHROPIC_API_KEY` to `env.RELAY_SHARED_SECRET`, because the proxy, not this Worker, holds the upstream keys; the response parse (`content[].text`) is unchanged because the proxy answers in that shape. The retired string is gone: `grep -rn "claude-sonnet-4-20250514" src workers` prints nothing (run 2026-12-07 on the committed tree).
2. **`51580f1c`** adds `scripts/check-retired-model-ids.mjs` (the guard of the original task (2): it fails on a literal retired id in `src/` or `workers/`; its self-test restores the string into a copy of `src/index.js` and requires red; `scripts/mutate-check-retired-model-ids.mjs`, 10 mutants, 10 caught) and wires it into `guards.yml` and `deploy.yml`.
3. **`51580f1c` also adds `scripts/movers-brief-proxy-probe.mjs`** and `.github/workflows/movers-brief-proxy-probe.yml` (dispatch only): one POST of the real body to the proxy from a runner, committed as `outbox/movers-brief-proxy-probe-latest.txt` with the `X-FIELD-Model` it answered under. Verdicts: `ANSWERED-BY-DEFAULT` (the model starts `gemini-3.1-flash-lite`, text of at least 50 characters), `ANSWERED-OTHER-MODEL`, `TOO-SHORT`, `NOT-ANSWERED`. 17 self-test cases and 11 mutants, 11 caught.

**What is NOT yet shown, and the numbered step that shows it.** No Gemini output has been read for this prompt, and the prompt was written for another model. Task 5 below is that read; its result is appended under "Result" when the runner has answered, and until then nothing here says the default model answered. Whether the branch fires on a given day still depends on `hasSignificantMovers`, which is unchanged; the brief stays null on a day with no significant mover, and that is not a failure.

### TASK 5 — read what the default model writes for the movers prompt (Rule 87.3)

Dispatch `movers-brief-proxy-probe.yml`; read `outbox/movers-brief-proxy-probe-latest.txt`. **Done condition (Rule 90):** the artifact's `X-FIELD-Model` line matches `^gemini-3\.1-flash-lite` and its text line is at least 50 characters. Any other verdict is the finding and is recorded here with the body it printed, not explained.

**Task 5 result, 2026-12-07 04:50 UTC:** `movers-brief-proxy-probe.yml`, run `47752080776` (conclusion success), artifact `outbox/movers-brief-proxy-probe-latest.txt`, after the relay deploy `47747072454` (head `2454b511`). One request, the call site's own body (`model=claude-haiku-4-5-20251001 max_tokens=350`, prompt of 2569 characters). Answer: **HTTP 200, `X-FIELD-Model: gemini-3.1-flash-lite`**, `X-FIELD-Gemini-Error` empty, text of 777 characters and 115 words (the prompt asks for at most 120), verdict `ANSWERED-BY-DEFAULT`. Done condition met: the model matches `^gemini-3\.1-flash-lite` and the text is at least 50 characters.

**What that does not show (Rule 91).** One request, over a SYNTHETIC four-team fixture with invented probabilities, built by the call site's own body builder; the production call site (`runWCTournamentProjections`) was not executed, `wc:brief:movers` was not written, and nothing here shows that the branch fires on a day with a real significant mover. The 777 characters were read and they answer the prompt in three paragraphs without error; whether the prose is good enough to publish was not judged, and the relay's journalism quality chain is not applied on this path (it never was). The first real movers brief after a significant move is the next observation: read `GET /wc/brief/tournament` after one.

## Result 2026-12-07 (after the deploy): Layer 2 runs. The done condition is met.

Deploys, in order: 47724475610 (`79a5f913`) failed at "doc citations are anchored, not just numbered" (bare 11, budget 9; my re-quoted fragment of the old id vanished with the edit; fixed in `ee55d9c3`); 47725587103 (`07711090`, a commit with `79a5f913` as ancestor but without the fix) failed at the same step, which I measured on its tree before it got there (`check-doc-citations.mjs`: `FAIL  bare citations do not grow`); **47729641433 (workflow_dispatch, `c2fbe613`, contains the fix) succeeded**, so the Courier carrying `claude-haiku-4-5-20251001` is deployed. A request to cancel 47725587103 was refused by the permission classifier; I waited for it to end by itself.

Then `smoke-and-verify.yml` on jubilant-bassoon by workflow_dispatch: **run 47733952054, job 146350921716**, step "AI Screenshot Review (Layer 2)": `360px: PASS`, `393px: PASS`, `820px: FAIL`, `1200px: PASS`, "Layer 2 complete: 3 pass, 1 fail (Courier OIDC)". Four of four answered, against four of four errors on 2026-12-06 (run 47713752784). Artifact: `outbox/courier-layer2-verify-20261207.json` (verbatim lines and the job id).

**Not known:** whether the 820px FAIL (the model says the right panel LIVE INTELLIGENCE is nearly empty and the left pane's navigation is cramped and its section headers cut off) is a defect in the page or a misreading of one screenshot. The screenshot is in that run's "Layer 2 raw material" artifact and was not opened here. **Task 6 (new, numbered, Rule 87):** open that artifact's `vp-820.png`, compare it with what the page renders at 820px by the layer-1 tests (`docs/VIEWPORT-V4-SPEC.md` is the design contract for the breakpoint, in jubilant-bassoon), and say which it is. Done condition: a sentence in this document naming the screenshot's run and artifact and what the 820px right panel actually contained. The step is non-blocking by design (exit 0), so nothing is red because of it.
