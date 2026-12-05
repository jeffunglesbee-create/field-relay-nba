# Session 2026-12-05: the three red deploys and the `BROKE E12` residual, read (plan item 3)

Spec: the owner's "Go" on the 2026-12-05 plan (item 3), and Rule 77 (a failure is investigated, not explained). BUILD-ON-A: the failures are recorded in `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md` (item 6's result) and `outbox/cc-session-2026-12-05-uefa-schedule-provenance-fix.md`; this document adds to those and files nothing new. No `src/` change, no deploy.

## The denominator (Rule 91)

The last 100 completed runs of `deploy.yml` on this repo, 2026-10-25T14:31Z to 2026-12-05T15:09Z: **78 success, 22 failure**. The failing step of each failed run, read from the jobs API:

| failing step | runs |
|---|---|
| a staged claim names a verifier that exists and runs | 4 |
| No absence-collapse site appears beyond the baseline | 4 |
| Courier secret syncs carry variables, not values | 4 |
| Route provenance manifest matches the code, and the stamp is safe | 2 |
| the unauthenticated odds routes spend under their own labels | 1 |
| the odds quota gate distinguishes null from zero | 1 |
| every archived game is dated on the ET day of its own kickoff | 1 |
| doc citations are anchored, not just numbered | 1 |
| The brace counter reads structure, not prose | 1 |
| STRUCTURAL 6 — WOW 6 /journalism/generate e2e | 1 |
| No new bare empty catch | 1 |
| /bsd/coverage is token-free, above the guard, and three-stated | 1 |

Commands: `gh api repos/jeffunglesbee-create/field-relay-nba/actions/workflows/deploy.yml/runs?per_page=100&status=completed`, then `.../actions/runs/{id}/jobs` for each failed run. One page of 100: older runs are not read. Of the 22, only the three below were read here; the other 19 are counted, not explained.

## 1. `d33d90c`, run 47406254681: a real defect, fixed

Failed at "No absence-collapse site appears beyond the baseline": `|| ''` 57 against a baseline of 56, with the new site `process.env.DATES || ''` in `scripts/cfbd-source-probe.mjs` (the real scan's output; the line above it, "mutation caught: RATCHET FAILED ... 200 > baseline 199", is the ratchet's own self-test). The earlier commit that added the script was script-only, so no deploy had scanned it. Fixed by `2c606b6` ("cfbd-source-probe reads an unset DATES as no dates, with no absence collapse"); the next deploy, run 47411989396, concluded success. **Cause named, fixed, green since.**

## 2. `0a8f497`, run 47488060002: a stale generated file, fixed

Failed at "Route provenance manifest matches the code, and the stamp is safe": the commit hand-added a route line to `src/route-provenance.js` without regenerating it. Cause and fix are in the 12-05 provenance session doc; `cad34bb` regenerated it and run 47524190471 passed. Read here: the failing step's log ends `FAIL — 1` and `Process completed with exit code 1`; I did not reproduce which of the two FAIL lines the earlier session read. **Cause named by the fixing session, fixed, green since.**

## 3. `a83179e`, run 47342490571: the WOW 6 timeout, cause not established

`STRUCTURAL 6 — WOW 6 /journalism/generate e2e` ended with exit code 28 (curl's `--max-time 20`) at 13:57:53Z, 20 seconds after it began. `Deploy to Cloudflare Workers` had succeeded (13:57:04Z). The steps after it were skipped, including "the routes this deploy touched still answer", so that run never verified its own deploy; the college routes were probed by hand instead (cross-sport plan, item 6).

Measured 2026-12-05, each by one command:

| premise | command | result |
|---|---|---|
| this is rare | WOW 6's conclusion in each of the last 100 deploy runs | 79 success, **1 failure**, 20 skipped (an earlier gate failed). 1 failure in 80 executions. |
| the step is slow, near its 20 s cap | the printed `ms=` in the 14 latest passing runs | 913 to 1863 ms, **10 times under the cap** (the earlier note said about 3 s; these are the printed values) |
| it started too soon after the deploy (a first-request-after-deploy delay) | the gap between "Deploy to Cloudflare Workers" ending and the WOW 6 step starting, in the failed run and the 14 passing | failed run 29 s; passing runs 27 to 36 s. **Refuted as a distinguishing cause**: the failed run's gap is typical. |

So the timeout was an outlier of more than 10 times the normal time, and the one candidate the record offered (a delay right after the deploy) does not separate the failed run from the passing ones. The remaining candidates (the journalism proxy, the Worker's egress, the runner's network) are not told apart by anything captured: the step prints a body diagnostic on a bad status but nothing on a curl timeout. **Cause: UNPROVEN, 1 in 80.** No retry was added: a retry would be a fallback and would hide the next one. If the owner wants the next occurrence to name itself, the change is to print curl's time breakdown (`%{time_namelookup}`, `%{time_connect}`, `%{time_starttransfer}`) when the step exits non-zero; it edits the sole deploy workflow (Rule 39 applies) and was not made.

## 4. `BROKE E12` in `scripts/mutate-staged-verdicts-cfb-seeder-note.mjs`

The 12-05 provenance session saw "23 of 24 mutations caught, BROKE E12" once, not reproduced on three reruns, and the harness does not say whether BROKE was a crash or its 60 s timeout.

Measured 2026-12-05 in a fresh local clone of `main` at `8556a6c`:

| premise | command | result |
|---|---|---|
| the harness is flaky on its own | 30 sequential runs | 30 of 30 read `24 of 24 mutations caught`, 0 BROKE |
| a 60 s timeout is plausible | `time` of one run | 1.5 s for the whole run (24 mutants), so a 60 s timeout needs a 40-fold stall on one mutant |
| something can break it from outside | 12 trials: the UEFA-history harness started in the background while this one ran, in the same working tree (both mutate `scripts/staged-verdicts.mjs` and `scripts/verify-staged-items.mjs` in place) | 12 of 12 trials broke it (the working tree was restored with `git checkout -- scripts` between trials): three read `23 of 24` (the BROKE lines were V11, V7 and V13), six read 12 to 18 of 24, three ended on a `FAIL` mutation line; `BROKE E12` appeared in 3 of the 12 among other mutants |

What this shows: the three sibling harnesses (`cfb-seeder-note`, `uefa-history`, `vendor-watch`) share two files and mutate them in place, so two running at once in one tree produce exactly this kind of `BROKE` line, at a random mutant. What it does not show: that the original run overlapped another harness (the earlier session doc does not say how its 76 steps were run), and the original's `E12` specifically. **Cause: UNPROVEN; one mechanism that produces the signature is reproduced.** CI cannot hit it: `deploy.yml` runs the three as consecutive `run:` steps of one job (`mutate-staged-verdicts-vendor-watch.mjs`, then `uefa-history`, then `cfb-seeder-note`). The exposure is a session running steps in parallel in one clone. Not changed: a lock in three harnesses would be a fix for a case this repo's CI never produces. The harness's start-up guard (refuse unstaged changes in its three files) only sees a collision that exists when it starts; the trials above show it does not stop a run that overlaps later.

## What this does not show

The 19 other failed runs are counted by step, not read. The WOW 6 cause is unproven. The `E12` original is unreproduced. Latency was read from the 14 latest passing runs, not all 79.
