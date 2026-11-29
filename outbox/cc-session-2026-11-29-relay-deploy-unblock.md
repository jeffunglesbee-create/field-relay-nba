# CC session 2026-11-29: the relay has not deployed since the Phase 3 commits, and why (Rule 67)

**Task.** A handoff from the field-tonight session (pasted by the owner, 2026-11-28) said the relay's Phase 3 journalism commits (`3c3654ad`, `a9f509a1`, `b0b0a806`, `3d80105c`) were "pushed to main ... unit-tested locally ... not yet observed against live D1/proxy cron execution" and asked the next session to confirm a live cron cycle. Premise first (Rule 100): were they deployed at all?
**Branch:** main, no PR.

## 1. What was read, before anything was changed

- The four commits are on main and the handoff's local claims hold: `node --check src/index.js`, `scripts/game-line-test.mjs` (6 assertions) and `scripts/pre-game-batch-test.mjs` pass on current main.
- **They were not deployed.** `Deploy RELAY Worker` runs 1135 (`3c3654ad`), 1136 (`a9f509a1`), 1137 (`b0b0a806`), 1138 (`3d80105c`) and 1139 (`7059f653`) all concluded failure, as did the dispatch run 1134 of 2026-11-27 19:23Z. The deploy job's step "Deploy to Cloudflare Workers" was skipped in each. The last green deploy is `2df6cd8`, 2026-11-27 09:02:59Z (from the undeployed-src watch's log). So there was nothing live to observe, and the handoff's "pushed to main" meant pushed, not deployed.
- The first red step of run 1138 is step 107, "Courier secret syncs carry variables, not values". A failing pre-deploy gate skips every gate after it (steps 108 to 137) and the deploy, so **everything after it was unexercised on these commits**.

## 2. Four gates, each hidden behind the one before it

Reproduced locally (not a sandbox artefact: each exits 1 on a clean tree and reads its own reason), then fixed one at a time, each with the gate shown failing and passing.

| gate | why it was red | fix | commit |
|---|---|---|---|
| Courier secret syncs carry variables, not values | `.github/workflows/set-field-tonight-secret.yml` (`82fa59b5`, 2026-11-27) calls the Courier and was never added to the gate's scanned list, so "every workflow calling the Courier is scanned" failed | added to `WFS`; new self-test case 1c, because cases 1 and 1b mutate the first match in the joined text, which is deploy.yml's | `ci: the Courier gate scans the field-tonight one-shot...` |
| The brace counter reads structure, not prose | `/archive/` reached 1501 lines against a 1500-line scan window; the gate's own margin line said `-1 line(s) of headroom` | window 2000 (486 lines of headroom, printed by the gate); the gate's two literals; the truncation harness's anchor; `src/route-provenance.js` rebuilt as `check-route-provenance.mjs` instructs (diff: timestamp, `t: 1` dropped from `/archive/` and `/mcp`, count comment 2 to 0; the source lists are byte-identical) | `fix: the route-body window is 2000 lines...` |
| A partial route parse says so in the manifest (the harness) | after the window change M2, M3 and M4 went NOT CAUGHT: they were written when two routes really were truncated and depended on the live manifest being partial | M2 to M4 now force truncation (window 200, manifest rebuilt from the unmutated builder, a PREMISE check that the manifest carries a flag); all four caught; the premise check shown to fire with the forcing window at 5000 | `fix: the partial-read mutations force truncation...` |
| no individual-competitor event reaches the archive catch-up or the slate prompt | its self-test case "dropping individual from the sweep's loop head is detected" failed: `3c3654ad` gave the journalism-queue loop the same loop head, and the check used the FIRST such head, so dropping `individual` from the sweep still read as destructured. The real check had become blind to the deletion it exists to catch | follow the loop head nearest before the sweep's own fetch; self-test 14 of 14 | `fix: the individual-sports sweep check follows the loop that makes the fetch...` |
| HANDOFF still describes this repository | no close-out since 2026-11-27 (6 work commits post-date it by more than a day) | the close-out that carries this session doc | this commit |

## 3. The Phase 3 diff, read before any deploy (Rule 59; read, not built here)

All four commits are authored `Antigravity <noreply@github.com>`, not the repo's `FIELD CI` identity (the CLAUDE.md convention). What I checked:
- **Rule 5 (archive failure never breaks the cycle):** the new pre_game writes, the single-call path and the batch, sit in try/catch (`[GAME-BRIEF-ENQUEUE] ... non-fatal`, `[PRE-GAME-BATCH] failed (non-fatal)`).
- **Rule 47 / ADR-002:** the briefs are factual ("No predictions" in the prompt, a prediction regex in the validator); `buildGameLine` adds records, AP rank, odds, linescores and notes from the ESPN event it already holds; no new external fetch.
- **Callers (Rule 13):** `buildGameLine` has two call sites in `src/index.js` (8880, 9855), both unchanged in arguments; `computeLiveGameHash` one.
- **A finding the handoff does not state:** a brief that fails `validatePreGameBrief` is "not written", and the handoff says "not retried". What the code does is retry it on the NEXT cycle: `_pgDeferred` is built from games that have no D1 `pre_game` row, so a game whose brief keeps being rejected is re-batched every 15 minutes. The cost is bounded (at most one call per sport per 12 games per cycle) but it is not zero, and it is unmeasured. It is the first thing to read in the live data (below). A negative cache (a KV key per game id and hash with a TTL) is the fix if the rejection rate is not small; not built here, not asked for.

## 4. Verification

**Verified here:** each gate above, shown red and then green; the harness mutants (brace 5 of 5, truncation 4 of 4); the full pre-deploy gate list run locally before and after (before: 127 passed, 3 failed besides the Courier one; the three failures are the rows above). **Not run here:** the five pre-deploy steps that need secrets or network (`SKIP-secret/expr` in the local runner); they run on the runner.

## 5. Open, with unblock criteria (Rule 74)

1. **The deploy.** These commits touch `scripts/**`, `src/route-provenance.js` (a deploy-trigger path, so the push of this change triggers `deploy.yml`) and docs. Unblocked when: the push's `Deploy RELAY Worker` run is green, including "Deploy to Cloudflare Workers" and "Deploy gate - confirm relay is live". Verify: `get_deploy_status` / the run's jobs; the undeployed-src watch's next log reads `commits unbuilt : 0`.
2. **The live observation the handoff asked for.** Blocked by: item 1. Unblocked when: a journalism cycle has run on the deployed code (every 15 minutes) and D1 has `briefs` rows with `brief_type = 'pre_game'` written after the deploy. Verify (read-only, ARCHIVE_DB): `SELECT model, COUNT(*) FROM briefs WHERE brief_type='pre_game' AND created_at > '<deploy time>' GROUP BY model` expects real `X-FIELD-Model` values and few or no `proxy-model-unreported`; and the worker log line `[PRE-GAME-BATCH] N written, M not written, of K deferred` gives the rejection rate (N and M).
