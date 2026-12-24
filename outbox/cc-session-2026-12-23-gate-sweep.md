# Session 2026-12-23 — `scripts/gate-sweep.mjs`: sort a workflow's steps into local and runner-only, run the local ones, read the rest from the runner

**Repo:** field-relay-nba · **Branch:** main · **Base:** `3a203213` (origin/main when this was rebased) · **Owner's order:** "build the sweep classifier", after a screenshot of another session
whose local sweep stopped at "211 of 236 scripts", the rest being post-deploy checks that needed a secret its container did not have, and whose deploys failed on a gate its sweep never ran
because it had skipped the chained steps.
**Commits:** two above the base, neither touching `src/`, `wrangler.toml` or `workers/`, so neither deploys: the tool and its `guards.yml` wiring; this record with the CC-CMD it files and the HANDOFF entry.


> **Correction 2026-12-24 (items 4 and the last sweep line below were wrong).** `deploy#169` was red because the sandbox clone is **shallow** (333 commits of 9,663), not because HANDOFF is broken: on a fresh full
> clone the check passes (`gate-sweep --run --worktree --only 'deploy#169 '`: 1 of 1) and `05f5ed0` is an ancestor of main. The CC-CMD this session filed is corrected in place. What stands is smaller: the `deploy` job's
> copy of the check runs at depth 1 and verifies nothing (the runner's own annotation says so). The tool now says when its checkout is shallow. Record: `outbox/cc-session-2026-12-24-handoff-current-retraction.md`.

## What it is

`node scripts/gate-sweep.mjs --list | --run [--worktree] | --self-test | --mutate`. It reads a workflow with a strict reader (it refuses an anchor, a folded scalar, a matrix, a reusable-workflow job and any
key it does not know, with a line number, instead of guessing) and sorts every step:

| class | rule | runs here |
|---|---|---|
| `local` | none of the below | yes, serially, the whole `run:` block under `bash -e` |
| `runner-only` / `secret` | the step, its job or the workflow reads `${{ secrets.X }}` (named) | never |
| `runner-only` / `deploys` | the `wrangler-action` / `wrangler deploy` step | never |
| `runner-only` / `post-deploy`, `after-job` | after the deploy step; a job that `needs:` another | never |
| `runner-only` / `expression`, `condition`, `shell`, `working-directory`, `job-condition` | a `${{ }}` other than secrets; an `if:` that is not always; a shell other than bash/sh; a working directory | never |
| `action` | a `uses:` step before the deploy | nothing to run |

A runner-only step is never reported red or green here. With `--runner` (on by default for `--run`) its conclusion is read from the deploy run: the run for HEAD, else the newest run **behind HEAD** when
no deployable path changed since it, else "no run applies" with the reason. A step is matched by the name GitHub gives it (an unnamed `uses` step is `Run <uses>`, measured on run 51412434805).
A local failure is printed beside the runner's answer for the same step.

## The numbers (Rule 91: each with its denominator)

- `deploy.yml`: **239 steps** by the parser = **239** by an independent regex (`deploy` 223, `verify` 16): **184 local**, **54 runner-only** (secret 3, deploys 1, post-deploy 34, after-job 16), **1 action**.
  `guards.yml`: 99 steps: 96 local, 2 runner-only (secret), 1 action.
- **128 of the 184 local steps are a chain or more than one line.** A runner that takes the first command of a step misses the other half of 128 steps; this tool runs all of them.
- `--self-test`: **26 checks** (parser on a fixture, six refusals, classifier on 12 fixture steps, the real workflows, the executor with real processes, the worktree, the runner lookup against a fake API).
- `--mutate`: **17 of 17 mutants caught**, each for the reason it was written. Three were wrong the first time and are fixed: the timeout check passed on a mutant that spared the children (they held the
  pipes for their whole sleep, so the step took 37 s and the process list was empty by then; the check now bounds the time); a mutant that made the self-test throw was counted as a catch (now
  `CRASHED`, not a catch); and a mutant anchor that also appeared in the table of mutants (anchors are now counted above the table, and must occur exactly once).
- **First serial sweep in a clean worktree (`--run --worktree`, tool at an earlier state): 184 of 184 ran, 182 passed, 2 failed, 0 timed out, 43.2 minutes** (the `/cbbd` mutation step alone: 1,398.6 s). The two are items 2 and 4 below (item 4 turned out to be the shallow clone).
- **Last serial sweep, of the tree pushed as `ca5f915c` (swept one rebase earlier; `git diff --stat` between the two trees is one file, the chore log `outbox/undeployed-src-2026-12-23T2328.log`), after the fixes: 184 of 184 ran, 183 passed, 1 failed (`deploy#169`: the shallow-clone artifact of item 4; `[runner: success in run 51449990874]`), 0 timed out, 42.3 minutes.**
  The 54 runner-only steps: **54 of 54 `success`** in run 51449990874 (at `a6a849c4`, behind HEAD; nothing under `src/**`, `wrangler.toml`, `workers/**` changed between it and HEAD). **16 of those 54 are
  `continue-on-error`: GitHub reports them success over a failure, so their success proves nothing**; the tool says so beside the count.

## What the tool found (the sweep paid for itself three times)

1. **Its own first run, in the working tree, hit the 900 s step limit on the `/cbbd` mutation step (it takes 1,398.6 s).** The kill left **406 copies of `src/` (32,886 entries)** behind, which the tool named and
   stopped on. Fixed: the default limit is 2,400 s, a leftover is reported by place and count, and `--worktree` keeps all of it out of the working tree. I removed the 406 directories by hand (none was older than 40 minutes, and the run had been going for 15).
   `scripts/mutate-cbbd-proxy.mjs` was the process running when it was killed and does not clean up when killed (`.mutant-tree` appears in 4 other `mutate-*.mjs` scripts too, not read); not touched (Rule 69), recorded here.
2. **`--worktree` named its directory `tree`, and `deploy#67` (`scripts/absence-collapse-ratchet.sh`) refuses a checkout not called `field-relay-nba`.** A false red from the tool. Fixed: the worktree carries
   the working tree's own name; a self-test check and a mutant cover it.
3. **With that fixed, `deploy#67` went red for a real reason: the tool's own self-test line `w.results[0]?.status === 'pass' && … (w.stoppedBecause || '')` was a new absence-collapse site (57 > baseline 56).**
   It would have turned the next src push's deploy red. Fixed by not collapsing; `bash scripts/absence-collapse-ratchet.sh` prints `ratchet OK`.
4. **`deploy#169` "HANDOFF still describes this repository" was red here, and that was wrong to call a defect (corrected 2026-12-24).** The sandbox clone is shallow (333 of 9,663 commits), so
   `git merge-base --is-ancestor 05f5ed0 HEAD` answered "no" for a commit that is an ancestor of main. In a fresh full clone the check passes and the sweep passes the step. What is true: the `deploy` job's copy
   of the check runs at depth 1 and prints "Staleness was NOT verified this run" (runner annotation, run 51449990874), so it verifies nothing; `docs/CC-CMD-2026-12-23-handoff-current-reads-a-stale-head.md` is
   corrected to say that and to put the one decision (it could block a deploy) to the owner.

## The screenshot's second problem

"A recap marked staged without naming anything that would verify it, and the gate refuses that." In this repo that is `scripts/staged-verifier-check.mjs`, which `deploy.yml` runs as `deploy#183` ("a staged claim names a
verifier that exists and runs"); HANDOFF's 2026-12-23 step-2b entry records two deploys that failed on it. The sweep classifies it local, and it passed at HEAD. I did not see the other session's repository or its gate, so
that it is the same gate is the inference from the shared words, not a measurement.

## Premises tried before publishing (Rule 100)

| premise | the command that could have refuted it | result |
|---|---|---|
| a runner-only step's "success" on the runner means it passed | count `continue-on-error` among them | 16 of 54: it proves nothing for those; printed |
| the parser reads every step | independent regex count of step starts | 239 = 239, 98 = 98 |
| a step after the deploy must be runner-only | read what the post-deploy steps run | many embed base64 Python (verify#3, #4, #6–#11); the tool cannot see what they touch, so the class is by position and says so |
| a timeout kills what a step started | a step that starts two `sleep 37` and a 1 s limit; process list afterwards | ended in 1,003 ms, none left; the mutant that spares the children takes 37 s |
| the newest deploy run applies to HEAD | `git merge-base --is-ancestor` of the run's commit and HEAD | a run at `a6a849c4` was ahead of the checkout and had been taken; now skipped (self-test + mutant) |

## Not verified

- The new `guards.yml` step has not yet run on a runner (it runs on this push, which touches no deploy path). Read it with `gh api repos/jeffunglesbee-create/field-relay-nba/actions/workflows/guards.yml/runs?per_page=1`
  and its job's step conclusions.
- `--run` was swept on `deploy.yml` only; `guards.yml` was classified (`--list`) and parsed, not run.
- The 34 post-deploy and 16 after-job steps were not run; they are read from run 51412434805, not at the HEAD of this session.
- The tool cannot read a runner's log (the sandbox refuses the log redirect), so a failing runner step is named, not explained.

## Use

```
node scripts/gate-sweep.mjs --list --runner                  # the classification, and what the runner said about every runner-only step
node scripts/gate-sweep.mjs --run --worktree                 # a clean checkout of HEAD, serial, ~43 min; leaves nothing behind
node scripts/gate-sweep.mjs --run --worktree --only 'deploy#(67|169) '
node scripts/gate-sweep.mjs --self-test && node scripts/gate-sweep.mjs --mutate
```
Exit 0 every local step passed (runner-only steps are not part of the verdict), 1 a local step failed, 2 harness error (parse error, dirty tree, files left behind), 3 inconclusive (a timeout).
