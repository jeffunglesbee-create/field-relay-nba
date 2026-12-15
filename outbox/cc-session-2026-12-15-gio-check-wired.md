# Session doc 2026-12-15: `scripts/check-gio-v1.mjs` runs in `guards.yml`, on the owner's "yes"

**State at close: the step is on `main` as `8d98e56` (pushed 06:02:42Z). The `Repo guards` run on it, 49475918528, concluded `success` at 06:48:21Z: 88 of 88 steps, the new step `success` in one second, printing `checked 27 of 27 request combinations`, `check-gio-v1 PASS` and `mutations: 6 of 6 caught`. The done condition the covering CC-CMD names (`COVERAGE: 84 of 84`, and the next `Repo guards` run lists the step `success`) is met. One limit stays open: a push that touches only `src/` does not run the step (open item 1).**

## The owner's words and what they named

- 2026-12-15 05:41Z, the last paragraph of my report on the owner's "Fix": "Want me to add one `if: always()` step running `node scripts/check-gio-v1.mjs && node scripts/check-gio-v1.mjs --mutate` to `.github/workflows/guards.yml` in field-relay-nba and push it to `main`?" The owner: "yes".
- That covers one step in one file. It does not cover a copy in `deploy.yml`, a change under `src/`, or an edit to `docs/CC-CMD-2026-12-14-v2-gio-route.md`. That CC-CMD is the other session's, its section 5 still reads Open, and this session promised not to edit it; the closure goes to them by message.

## HEAD progression (field-relay-nba, `main`)

| step | SHA | what |
|---|---|---|
| start | `05cf800` | the other session's docs commit; local `main` fast-forwarded to it, tree clean |
| 1 | `d1cb9c9`, rebased as `8d98e56` | `ci:` one step appended to `guards.yml` (9 lines, one file). The first push was refused because a bot commit (`1aceb67`, one outbox JSON) landed first; rebased with no conflict and pushed 06:02:42Z |
| between | up to `cf461c8` | six commits from the other session and bots landed after my push (the last at 06:46Z); the one that touched `guards.yml` (`491d303`) changed one comment line and not this step (`git diff 8d98e56..cf461c8 -- .github/workflows/guards.yml`: 1 insertion, 1 deletion, no line naming `check-gio-v1`) |
| 2 | the commit that carries this document | `docs:` this document, the HANDOFF entry, the addendum to `docs/CC-CMD-2026-10-19-guards-only-src-readers.md` |

## What was built

Nine lines, appended after the last step of `guards.yml`, so no line above them moved: a comment (what the check does, why it is only partly covering, which CC-CMD records the gap) and

```yaml
- name: GET /v2/gio asks for sport, date and event, in every combination, and the check can fail
  if: always()
  run: node scripts/check-gio-v1.mjs && node scripts/check-gio-v1.mjs --mutate
```

The command is the one the owner approved, character for character. The step carries `if: always()` because `scripts/check-doc-checks-always-run.py` requires it of every `run:` step of this workflow.

## BUILD-ON-A: what was read first, and what it says about this change

- `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 5 (the other session's, read, not edited): names this step, `if: always()`, and the verify, `COVERAGE: 84 of 84` and the next `Repo guards` run listing the step `success`. No hold on `guards.yml`.
- `docs/CC-CMD-2026-10-19-guards-only-src-readers.md` (`FILED, not dispatched`, no hold): the gap in the next section is its subject. An addendum is appended (this commit); its Status line is unchanged.
- `docs/CC-CMD-2026-12-15-deploy-gates-report-all-reds.md` (read at 05:57Z as `FILED`, Task 1 awaiting the owner's go): both tasks concern `deploy.yml` and the minutes `guards.yml` would add; nothing in it holds `guards.yml`. Task 1 was approved and landed as `491d303` at 06:19Z, after this push: every pre-deploy gate of `deploy.yml` now carries `if: always()` and `scripts/check-doc-checks-always-run.py` requires it (rule D1). This step adds about one second to a run of 45 minutes 37 seconds.

## Premises tried against refutation (Rule 100)

| premise | the command that could refute it | result |
|---|---|---|
| nothing runs the check yet | `git grep -q check-gio-v1 origin/main -- .github package.json` | rc 1, no match, at `05cf800` |
| a step in `guards.yml` makes CI run the check when `src/gio-v1.js` changes | the workflow's `on.push.paths-ignore`, then the runs of a src-only push (`c2d119e`, `src/index.js` only) | **refuted for a src-only push.** `paths-ignore` lists `src/**`, `wrangler.toml`, `workers/**`; the runs `c2d119e` started were `Deploy RELAY Worker` and `cbb archive on a real SQL engine`, no `Repo guards`. It holds for any push that touches another path, and for a dispatch |
| the class of src-reading guards that live only in `guards.yml` has six members | the census in the src-readers CC-CMD, run at HEAD | **refuted:** it prints twelve steps at `8d98e56`, the new one last (addendum). I had written "seventh" in a draft and "six other guards" in the comment above the step before running it |
| the step goes red when the route breaks | the step's own text run under `bash -e` on clones with the route broken | executed twice, below |
| the always-run checker notices a missing `if:` on this step | the same checker on a copy without the line | executed, below |
| the mutation mode leaves no file behind | `ls src/.mutant-*` and `git status --porcelain` on the clone after the run | nothing listed; status shows only `guards.yml` |

## Read before the push (Rule 91: the coverage beside each verdict)

- `python3 scripts/check-doc-checks-always-run.py --self-test`: 36 of 36 checks. The live run prints `COVERAGE: 84 of 84 run step(s) of .github/workflows/guards.yml carry always() (0 exempt)` and `OK` (83 of 83 before). On a copy of the file with the new step's `if:` removed, anchor asserted unique and applied: exit 1, `step 85: GET /v2/gio asks for sport, date and event, in every combination, and the check can fail`.
- `node scripts/workflow-yaml-check.mjs`: 273 workflow files, 0 failing.
- The step's `run` text read out of the YAML and run under `bash -e` on a fresh clone of `05cf800` with no `node_modules`: rc 0 in about 1.0 s; `checked 27 of 27 request combinations`, `check-gio-v1 PASS`, `mutations: 6 of 6 caught`.
- The same text on a clone whose guard drops `|| !event` (anchor unique, applied): rc 1, rows T25 and T26 FAIL, `SELF-TEST FAILED: 2`, and no `mutations:` line because `&&` does not start `--mutate`. On a clone with the error text changed to `missing params`: rc 1, 26 rows FAIL.
- The guards steps whose scripts name a workflow file, run through the harness on a clean no-remote clone of `d1cb9c9` with no credentials (Rule 66): 20 steps listed, **18 ran, PASS 18, FAIL 0, TIMEOUT 0**; not run 2 (step 50, an expression with `secrets`; step 59, an install step). Step 34 (23 scripts, about 25 minutes) was left out on a read: its scripts name `guards.yml` 0 times, and the workflow files they do name are `cbb-live-verify.yml`, `cbb-source-probe.yml`, `cfb-live-verify.yml` and `deploy.yml`. This is 18 of the 84 `run:` steps, chosen because they read workflow files, not a full pass of the job; the run below is the full pass.
- `node scripts/check-commit-skip-prose.mjs origin/main..HEAD`: no commit message suppresses CI by accident.

## Read after the push (Rule 87 task 3; the artifact for each, Rule 89)

- `Repo guards` run 49475918528, head `8d98e56`, created 06:02:44Z, updated 06:48:21Z (45 min 37 s): `completed/success`. Job `guards` (id 152307338688): 88 of 88 steps `success`, 0 skipped, 0 failed. The previous full run on `main` that I read (49466864836, head `7e7c75d`) had 87; the new step is the difference.
- The new step is job step 86 (the job's own numbering counts "Set up job"): `completed/success`, 06:48:16Z to 06:48:17Z. Its log, in order: `checked 27 of 27 request combinations (sport, date and event each absent, empty or present; 26 must answer 400 and ask the slate for nothing) and, for the one that passes the g…`, `check-gio-v1 PASS`, `CAUGHT` for M1 to M6, and `mutations: 6 of 6 caught (baseline green first; each anchor unique, applied and parsed)`.
- The coverage guard in the same run, 06:04:33Z: `COVERAGE: 84 of 84 run step(s) of .github/workflows/guards.yml carry always() (0 exempt)` and `OK: all 84 run step(s) carry always().`
- `Workflow YAML Gate` run 49475918578: `completed/success`, 10 of 10 steps, 06:02:44Z to 06:03:10Z.
- The runs started for `8d98e56` are those two and no others (listed by `head_sha`, 06:49Z): no `Deploy RELAY Worker` run, because the push touched no path `deploy.yml` listens to.
- Read after `491d303` extended the checker: on the tree at `cf461c8` `python3 scripts/check-doc-checks-always-run.py` prints `COVERAGE: 84 of 84 run step(s) of .github/workflows/guards.yml carry always()` and `COVERAGE: 157 of 157 pre-deploy run step(s) of .github/workflows/deploy.yml carry always()`, then `OK`.

## Errors in this session's own work

- The count in two comments: "six other src-reading guards" (guards.yml header, from 2026-10-19) was repeated in my comment above the step without running the census first. It is literally what the CC-CMD recorded; it is not the HEAD count (twelve). Fixing the comment alone would cost one run of about 42 minutes, so it waits for the next change to `guards.yml`.
- A draft addendum said "a seventh guard" before the census was run; the census was run before the draft was committed.
- The first timing command used `/usr/bin/time`, which this container lacks (rc 127, nothing ran); the second used the shell's own clock.

## Open, each with its unblock (Rule 74)

1. **A push that touches only `src/` does not run this step**, and `deploy.yml` does not carry it. Unblock: the owner says yes to one `deploy.yml` step before "Deploy to Cloudflare Workers" running the same two commands, carrying `if: always()` (rule D1 of `check-doc-checks-always-run.py`, since `491d303`); nothing is added to the deploy step or after it. Verify: `git grep -n check-gio-v1 -- .github` names both workflows, `python3 scripts/check-doc-checks-always-run.py` prints `COVERAGE: 158 of 158 pre-deploy run step(s)`, and the next `Deploy RELAY Worker` run on a push that touches `src/` lists the step `success`; that workflow does not run on a push that touches no `src/` path, so the proof waits for such a push (or a dispatch, which deploys).
2. **Section 5 of `docs/CC-CMD-2026-12-14-v2-gio-route.md` still says Open.** Theirs to close; the message to the other session carries the commit, the run and the log lines.
3. **The two "six" comments.** Unblock: any later change to `guards.yml`. Verify: `grep -n "six other" .github/workflows/guards.yml` prints nothing.

## Integration state (Rule 65)

Relay contract: none changed (no `src/`, no route). Client consumer: none. Integration status: the step is VERIFIED by the run in "Read after the push" for what it covers (a push the workflow runs on); a src-only push is not covered (open item 1).

## Outbox manifest (Rule 87.5)

Commits: `8d98e56` (`ci:`, pushed 06:02:42Z), the `docs:` commit that carries this file. Runs: `Repo guards` 49475918528, `Workflow YAML Gate` 49475918578. Done-condition output: the lines quoted in "Read after the push". Residual: open items 1 to 3.
