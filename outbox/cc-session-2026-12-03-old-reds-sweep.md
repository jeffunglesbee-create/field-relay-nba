# Session 2026-12-03 (late): the latest-run reds in four repos, read one by one

**Ask:** the owner's standing order, "Fix all reds: decisions: Go with Claudes best recommendations and state what they are". After the limiter red was cleared (`outbox/cc-session-2026-12-03-limiter-verify-unbound.md`), I looked for any other red and read the cause of each before classing it (Rule 77).
**Task:** list the latest run of every workflow in five repositories, read each non-success one, clear what is a defect and can be cleared without changing production data, and state the rest. No `src/`, `wrangler.toml`, workflow or script change in any repository.
**Commits:** field-tonight `3ae2e5ca` ("gate: the full confidence gate, recorded"), made by the workflow I dispatched; this doc and its HANDOFF entry. Nothing else was pushed anywhere.

## Result

- **One red cleared, with an artifact:** field-tonight `gate-run`. Run **47121204600**, dispatched on `main` at 13:57Z: `success`. `outbox/confidence-latest.json` on field-tonight `main` (generated 14:00:25Z, sha `72597c2e`): 14 of 14 rows, `pass: true`, `mutation-record: pass`.
- **One red reproduced and already fixed in `main`:** jubilant-bassoon `Update Drama Profiles` (its 2026-09-01 run). The cause is the smoke assertion A515, which compared SW_VERSION with the date the job ran. A515 was rewritten on 2026-09-06 02:21Z UTC (`fcd965fa`). I did not re-run the job, because a successful run commits new values to the production client (below).
- **Fifteen reds are old one-off probes, experiments or cancelled runs.** Three I classed from their logs, two from their own headers, one from its run durations and a committed checkpoint file, and one was cancelled with no cause in its log. **Eight have no readable log** (GitHub returns HTTP 410 for them). I re-ran none of them.
- **Sweep coverage (Rule 91), taken 2026-12-03 13:52 to 13:54Z by listing each repository's workflows and the latest run of each:** relay 238 of 240 workflows have a run (2 have none on record), jubilant-bassoon 139 of 139, field-laboratory 71 of 73, field-playground 82 of 83, field-tonight 12 of 12; 547 workflows listed in all. Non-success outside the relay: **17** (lab 6, playground 3, jubilant-bassoon 7, field-tonight 1). The relay's one non-success is the owner-decision stop `Symmetric collision merge (fill both directions)` (run 46880338140, 73 MLS odds conflicts, "These need a human"), carried from earlier windows and not touched.

## The 17

| # | repository / workflow | latest run | class | evidence |
|---|---|---|---|---|
| 1 | field-tonight `gate-run` | push 2026-12-01, failure | **cleared** | Log, step "The gate": `mutation-record` failed, "checked 525 recorded ids against 545 in the table", 20 `tonight-lens-*` ids missing from the record. The record is now 685 of 685 (`outbox/mutation-latest.json`, generated 2026-12-03T00:15:03Z, 685 CAUGHT). `node scripts/mutation-record-check.mjs` at `72597c2`: 0 problems. The runner's own gate then passed 14 of 14 (run above). |
| 2 | jubilant-bassoon `Update Drama Profiles` | schedule 2026-09-01, failure | **cause reproduced; fixed in `main`** | Step 7 "Run smoke test" failed; the log is expired. Reproduction below. |
| 3 | field-laboratory `ppubs-query-probe` | dispatch 2026-11-03, failure | answer | Log: "no working query form was found, or the PPUBS session could not be opened; the report is in outbox/". The probe fails its own job on a negative verdict. |
| 4 | field-laboratory `probe-url` | dispatch 2026-11-22, failure | answer | Log: `GET https://aflapi.afl.com.au/robots.txt` returned HTTP 404, "non-2xx", exit 1. |
| 5 | field-laboratory `mutation-ids-probe` | dispatch 2026-11-15, failure | deliberate | The run's branch is `proof-mutation-shard`. Log of the failing shard job: the failing step is `echo 'sabotaged for the proof run' && exit 1`. The failure was the point of the run. |
| 6 | field-playground `Live Reconciliation Check (SUPERSEDED)` | dispatch 2026-07-25, failure | superseded | Its own header: superseded 2026-07-25 by `reconciliation-check-v3.yml`, push trigger dropped, job replaced with a no-op. |
| 7 | field-playground `Reconciliation Check V2 (SUPERSEDED)` | dispatch 2026-07-25, cancelled | superseded | Its own header: superseded 2026-07-25 by `reconciliation-check-v3.yml`, and neutered. |
| 8 | field-playground `Reconciliation Check V3` | dispatch 2026-07-25, cancelled | cancelled, cause not shown | The two latest runs each ran 8 min 15 s (02:24:58 to 02:33:13Z; 02:14:00 to 02:22:17Z) against `timeout-minutes: 8`, which is what a timeout looks like. The 02:14 run's committed checkpoint file shows the script itself ended at 53 s (`CAUGHT_ERROR`, then `script_ending`), so the eight minutes were not the script; the 02:24 run left no output file in `outbox/`. The logs are expired, so what held the job open is not shown. The experiment's own doc records its final answer from earlier runs. |
| 9 | field-laboratory `mutation-equivalence` | push 2026-11-03, cancelled | cancelled, cause not readable | The jobs I listed (`await-check` and three shards) are `cancelled`; the log of the one I read shows no cause. |
| 10 | field-laboratory `dash-scheme writer probe` | dispatch 2026-09-01, failure | log expired (410) | none readable |
| 11 | field-laboratory `fixture-identity duplicates` | dispatch 2026-09-01, failure | log expired (410) | none readable |
| 12 | jubilant-bassoon `Android Chrome Viewport Audit` | dispatch 2026-06-15, cancelled | log expired (410) | none readable |
| 13 | jubilant-bassoon `iOS Safari Viewport Audit` | dispatch 2026-06-15, failure | log expired (410) | none readable |
| 14 | jubilant-bassoon `OPTIONS Probe` | push 2026-06-19, failure | log expired (410) | none readable |
| 15 | jubilant-bassoon `Probe FPL API` | dispatch 2026-07-20, failure | log expired (410) | none readable |
| 16 | jubilant-bassoon `Token Resolution Probe` | dispatch 2026-08-09, failure | log expired (410) | none readable |
| 17 | jubilant-bassoon `Viewport Tests (Playwright)` | push 2026-06-14, cancelled | log expired (410) | none readable |

## Decisions, stated

1. **Cleared the one defect that a runner could clear for about three minutes** (row 1). It was red because its record lagged its table; the record had since been refreshed by the 685-of-685 mutation run, and the gate says so itself now.
2. **Did not re-run `Update Drama Profiles`.** A successful run commits regenerated profile values to the production client with the skip directive in the commit message. Measured against the committed file (`b764215f`, 2026-08-02): 29 of 32 team values differ, the largest by 2.9 (HOU 67.0 to 64.1). Clearing a status is not a reason to move production numbers nobody asked to move.
3. **Did not re-run the dead probes (rows 10 to 17).** Each asked a one-off question whose answer was recorded at the time; a re-run spends runner minutes to repaint a status. They stay as the record.
4. **Did not delete the playground's superseded workflows (rows 6 and 7).** Their headers say they were neutered because the earlier session could not delete files, and left real cleanup for later. Deletion is a repository change outside this task; recommended, not done.

## Premises, and the attempt to refute each (Rule 100)

- **Premise: the drama job's red is a stale smoke assertion, not the data.** One command per side, the job's own three steps (builder, injector, smoke) run in a scratch worktree of the client repository, with the injector fed today's regenerated profiles:
  - at the failing run's commit `5db61798` (SW_VERSION `2026-08-27a`; the run was 2026-09-01): `985 passed, 1 failed`, and the one failure is `A515 — SW_VERSION date matches today (ET)`;
  - at `main` (`0899790b`, where A515 reads "SW_VERSION is a YYYY-MM-DD date with an optional revision letter"): `1131 passed, 0 failed`.
  The premise survived. What it does not exclude: the data on 09-01 could not be re-fetched, so another failure that day cannot be ruled out; A515 alone is enough to fail the step. The commit `fcd965fa` touches `smoke.js` and `.github/workflows/deploy-gate.yml`, and the deploy-gate comment ("THE DEPLOY-DAY RULE, moved here from smoke.js A515 on 2026-09-05") says where the rule went.
- **Premise: a re-run would change production data.** Refutation attempt: compare the regenerated JSON with the committed one. It survived (29 of 32 differ).
- **Premise: the mutation record covers the table.** Refutation attempt: run the checker on the current tree. It survived (685 against 685, 0 problems), and the runner then said the same in its own gate.

To reproduce row 2 (Rule 68), from a checkout of the client repository, with Python 3.11 (3.13 cannot install `nfl_data_py`: it pins pandas 1.5.3, which has no 3.13 wheel and fails to build on `pkg_resources`):

```
python3.11 -m venv v && v/bin/pip install nfl_data_py pandas numpy      # nfl_data_py 0.3.3, pandas 1.5.3, numpy 1.26.4
git checkout --detach 5db61798                                          # or main
DRAMA_SEASONS=2022,2023,2024 v/bin/python scripts/drama_profile_builder.py
v/bin/python scripts/inject_drama_profiles.py
node smoke.js index.html                                                # 5db61798: 985 passed, 1 failed (A515); main: 1131 passed, 0 failed
```

## What this does not show (Rule 91)

- Rows 10 to 17: the cause is unknown. Their latest runs are 93 to 172 days old and their logs are gone. Nothing here says they pass.
- Row 8: a timeout fits the durations, and the checkpoint file says the script was not what ran long; what did is not shown.
- Rows 3 to 5 were read from the log of one job each (row 5: the failing shard job; the other jobs of that run, of the same workflow, I did not read).
- Row 2 was reproduced on my machine with today's nflverse data and the dependency versions above, not on a runner. The job has had no run since 2026-09-01; its next scheduled run is 2027-09-01 (`0 10 1 9 *`).
- The sweep reads the LATEST run of each workflow. A red hidden behind a later green, and a workflow whose latest run is months old only because its path filter has not matched since, are both outside it. It covers five repositories and no others.

## Adjacent, not changed (Rule 69)

- **The drama job's season window is fixed.** `DRAMA_SEASONS` falls back to `'2022,2023,2024'` in the workflow, and the builder's own default is the same list. A scheduled run carries no inputs, so every yearly run re-reads the same three seasons: it can never advance to 2023 to 2025 unless someone dispatches it with `seasons`. The recency weights (0.20, 0.35, 0.45) apply to whatever three seasons are given. Moving the window moves every NFL baseline, so it is a product decision (the spec is Drive doc `1aPuvlvLNmv1libMqkUIRrQWXBpUSzLRC`, named in the builder's header).
- **The drama job's commit carries the skip directive.** Its sibling `mlb-weekly-update.yml` dropped it on 2026-09-04, with the comment that the directive "would skip that workflow entirely, silently leaving a regenerated ... committed on main but never shipped to production". The drama job still has it; the next deploy of any kind would ship the change, so the effect is a delay.
- **The client repository's local clone is shallow** (`git rev-parse --is-shallow-repository` true; boundary `5b58f3f7`, 85 commits). `git log -S` and path histories older than that commit return nothing in it. Use `gh api repos/.../commits?path=...` for earlier history; the A515 commit above was found that way.

## Integration state (Rule 65)

- **Relay contract:** none changed. **Client consumer:** none.
- **Integration status:** VERIFIED for row 1 (run 47121204600 and the committed record). Rows 2 to 17 are classifications, with the evidence column saying how each was read.
- **Known mismatches:** none new.

## Delivery

New file, so the Drive upload workflow's push path delivers it; no manual dispatch is needed unless this file is edited after it is pushed.
