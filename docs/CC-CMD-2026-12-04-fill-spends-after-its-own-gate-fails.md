# CC-CMD-2026-12-04-fill-spends-after-its-own-gate-fails

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** DONE 2026-12-04. Found while closing `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md` (Rule 87.4: out of that CC-CMD's scope, so filed, and built in the same session because nothing blocks it). The check goes red on the workflow as it was and green on the repair, its harness catches 21 of 21 mutants, and `Repo guards` on the landing push (`6ef08f5b`, run 47430408233) is 75 of 75 steps `success`, the new one included. No credit was spent.
**Scope:** the Fill step's condition in `.github/workflows/targeted-odds-fill.yml`; `scripts/lib/spend-after-gate.mjs`, `scripts/check-spend-after-gate.mjs`, `scripts/mutate-spend-after-gate.mjs`; one step in `.github/workflows/guards.yml`. **Do not touch:** the fill script, the ledger, the credit cost, any cron, `diagnose-cfb-name-join.yml`.

## Why

`.github/workflows/targeted-odds-fill.yml` has a gate in front of its Fill step, named `The dead-pair ledger can fail`: the check, the mutation harness and the seed script's self-test. Its comment says the ledger's logic "MUST BE ABLE TO FAIL BEFORE IT IS ALLOWED TO VETO A PURCHASE". The Fill step after it carries `if: always()`.

| fact | source |
|---|---|
| `if: always()` has been on the Fill step since the workflow's first commit, `59d1f38b` (2026-09-15), when nothing stood in front of it. The gate was added later (`560c9f41`) and the condition stayed | `git blame -L '/- name: Fill/,+4' .github/workflows/targeted-odds-fill.yml` |
| `always()` runs a step whether or not an earlier one failed. In this repository, run 47429033729 (2026-12-04): `The dead-pair ledger can fail` success, `Fill` **failure** (the budget guard, exit 1), `Commit the log` **success**, and that step carries `if: always()` | `gh api repos/{owner}/{repo}/actions/runs/47429033729/jobs` |
| So a red gate stops nothing: the job goes red and the Fill step runs anyway, and with `apply` it spends 20 credits a pair on logic that had just failed its own checks | the two rows above |
| The population is one workflow. Of 250 workflow files, 5 steps name `ODDS_API_KEY`; two of them have `always()`. The other, `diagnose-cfb-name-join.yml` `Diagnose`, has only checkout and setup-node before it, so there is no gate for it to bypass | `node scripts/check-spend-after-gate.mjs`, the COVERAGE line |

The cost never arrived: no gate has failed since the ledger was built. That is why it was not seen, and it is the reason to fix it before one does.

## Premises, each with the one command that tests it (Rule 100)

| premise | status | the command |
|---|---|---|
| `always()` bypasses an earlier failure in this repository, not only in GitHub's documentation | HOLDS: run 47429033729 above | the jobs API call above |
| Removing it does not lose the log of a failed fill | HOLDS: the `Commit the log` step carries its own `always()`, which is what ran in the same run | the same call |
| No other spend step is in this shape | HOLDS for steps that name `ODDS_API_KEY` in their own definition or their job's env. It does NOT follow the secret through a script a step calls or a reusable workflow, and says so in its COVERAGE line (Rule 91) | `node scripts/check-spend-after-gate.mjs` |

## Tasks

1. A judge and a check: a step that names `ODDS_API_KEY` must not run after a failed step. Condition spellings `always()`, `failure()`, `cancelled()` (any case, wrapped or compound), an earlier gate with `continue-on-error`, and the job level (`needs` with `always()`). A step with nothing but setup before it is not a finding. The scan fails on a workflow that does not parse and on a population of no spend step at all. **Red first** on the real workflow.
2. Mutate first (Rule 90): a harness that breaks each of those, anchors asserted unique and applied, and says which assertion caught each.
3. The repair: remove `if: always()` from the Fill step.
4. One step in `guards.yml`.
5. Outbox manifest, last.

## Done condition (artifacts)

1. `node scripts/check-spend-after-gate.mjs` exits 1 on the workflow as it was, naming `Fill` and the gate it bypassed, and 0 on the repair.
2. `node scripts/mutate-spend-after-gate.mjs` reports every mutant caught, each by the assertion written for it.
3. The job list of the `guards.yml` run for the landing push shows the new step `success`.

## Results (2026-12-04)

Session doc: `outbox/cc-session-2026-12-04-window-fingerprint.md`. No credit was spent.

1. **MET.** Before the repair, `spend-after-gate: 250 workflow(s) in .github/workflows, 5 spend step(s), 1 finding(s)` and `FAIL .github/workflows/targeted-odds-fill.yml: fill: step "Fill" spends credits and its condition (always()) lets it run after a failure; steps before it that can fail: "The dead-pair ledger can fail"`, exit 1. After it, `5 spend step(s), 0 finding(s)`.
2. **MET.** `21 of 21 mutations caught`: the three condition spellings and the case, what counts as a gate (every step, no step), `continue-on-error` (as `true` and as a string), the secret list, the job env, the job-level bypass (list and string `needs`), the order of gate and spend step, a spend step with nothing before it, the count, the finding's text, the floor, the parser, the `.yaml` extension, the findings and the exit code. The self-test is 33 cases, the live path included as a subprocess on a temp directory.
3. **MET.** `Repo guards` run 47430408233 on `6ef08f5b`: 75 of 75 steps `success`, including `A step that spends vendor credits cannot run after a failed gate` (step 48) and the dead-pair ledger step (47).

**Decisions.** A job-level `needs` with `always()` is judged too, because it is the same bypass one level up. A spend step with `always()` and no gate before it is allowed: nothing before it can fail except checkout and setup, and the diagnostic's log is the reason for the condition. The check lives in `guards.yml`, which runs on every push, not in the workflow YAML gate, which runs only when a workflow changes: a script that stops naming the secret in its own step changes nothing the YAML gate would see.
