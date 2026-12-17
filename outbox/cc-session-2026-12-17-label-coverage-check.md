# Session 2026-12-17: the label-coverage check, the relay's part

Rule 67 entry for the section "Built 2026-12-17 (the label-coverage check)" at the end of `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`. The laboratory's part, with the full proof and the premises table, is `outbox/cc-session-2026-12-17-label-coverage-lab.md` in field-laboratory, and its run logs are `outbox/label-coverage-check-runs-2026-12-17.txt` there (section letters A1 to A14 below name its records).

Code and workflow change (two scripts, two workflow steps), then docs. No route, binding, cron, Durable Object, client field or contract changed (Rule 65: nothing crosses a system boundary). Every statement about D1 in this work is "none": D1 was not read and nothing was written or reset. No workflow was dispatched.

## Manifest

| what | value |
|---|---|
| commits | `02ec3da` (code: two scripts and two workflow steps) and the docs commit on top of it that carries this entry, the CC-CMD section and the HANDOFF entry; pushed together to `main` |
| owner's words | "Yes", the reply to "Want me to build the label-coverage check in field-laboratory, then copy it into field-relay-nba and add it as a step in that repo's `guards.yml` and `deploy.yml`?" (2026-12-17). The proposal is the paragraph "Proposed, not built, and the owner's word comes first (Rule 74)" in the CC-CMD's "Read 2026-12-17" |
| HEAD progression | local main `fff339f`, fast-forwarded to origin/main `51356a8` (bot and docs commits only), then `02ec3da`, then the docs commit |
| relay source read | `src/index.js` and `scripts/drama-backfill.mjs` identical at `fff339f` and `51356a8` (`git diff --quiet` exit 0); the workflow files' diff stat between them is empty |
| laboratory source | field-laboratory `83cc7aa5`: `scripts/check-backfill-soccer-labels.mjs` 382 lines, sha256 `c1f80711c118e4a77e068652f85f36f400f403ab6ddbc43b2b25546eead290b6`; `scripts/mutate-backfill-soccer-labels.mjs` 542 lines, sha256 `ed4aebb66b74c8ec86eb0e60816782654342e5bd0f7cfe31113249be7fe2ba9b` |
| copy | `cmp` of each relay file against the committed laboratory blob (`git show 83cc7aa5:scripts/...`) exits 0; sha256 of the relay files equal the two values above |
| runner reading | field-laboratory `verify` run 50144648728 (push of `83cc7aa5`), job `drama-backfill` |

## 1. Premises tested before they were written down (Rule 100)

| premise | the one command | result |
|---|---|---|
| the proposal's "beside `check-seeded-labels-classify.mjs` in both workflows" can be done | `grep -n -a 'check-seeded-labels-classify\|check-leagues-label-contract' .github/workflows/deploy.yml .github/workflows/guards.yml` | **Refuted for `guards.yml`.** Both siblings are steps of `deploy.yml` only (two lines, none in `guards.yml`). The `guards.yml` step went after the keyEvents coverage probe, which reads the same backfill |
| a check that reads `src/` must also be in `deploy.yml` | the `on:` blocks of both files | **Holds.** `deploy.yml` fires on `src/**`, `wrangler.toml`, `workers/**`; `guards.yml` has `paths-ignore` of the same three. A src-only push never starts `guards.yml`; a push that changes only `scripts/drama-backfill.mjs` never starts `deploy.yml` |
| a new step with `if: always()` meets rules D1 and D2 | `python3 scripts/check-doc-checks-always-run.py` | **Holds.** `COVERAGE: 86 of 86 run step(s) of .github/workflows/guards.yml carry always()` and `163 of 163 pre-deploy run step(s) of .github/workflows/deploy.yml` |
| putting the step in both workflows keeps the census of guards-only src-readers at eleven | the Python snippet of `docs/CC-CMD-2026-10-19-guards-only-src-readers.md`, on `git archive HEAD` and on the edited tree | **Holds.** 11 and 11. Control: the step in `guards.yml` only, 12 |
| two new scripts do not raise a repo-wide ratchet | `scripts/absence-collapse-ratchet.sh`; `check-empty-catches.mjs src scripts` with the `--baseline=112` and `--require` arguments that `guards.yml` gives it | **Holds.** `ratchet OK`; `bare holds at the baseline of 112`; both exit 0 |
| the relay's tables and backfill are the ones the laboratory's probes read | `git diff --quiet fff339f origin/main -- src/index.js scripts/drama-backfill.mjs` | **Holds.** exit 0 |

## 2. What was done

1. Copied the check and the harness from field-laboratory `83cc7aa5` into `scripts/`, byte for byte, and proved it with `cmp` against the committed blobs.
2. Ran them here before any workflow edit: `--self-test` 35 of 35; the check PASS, `checked 19 of 19 soccer labels: 19 called soccer by classifySport, 0 not (LEAGUES 19, SOCCER_LEAGUE_LABELS 19, in both 19)`; the harness `75 of 75 mutations caught`, `13 of 13 declared-green mutants ... stayed green`, `88 of 88 mutants applied`, exit 0 in 16.8 seconds.
3. Added the step "Every soccer label this relay writes is one its backfill calls soccer" to `deploy.yml` (after "Every seeded label classifies to a sport class") and to `guards.yml` (after "The keyEvents coverage probe reads the real backfill, and fails when broken"), both `if: always()`, command `node scripts/check-backfill-soccer-labels.mjs --self-test && node scripts/mutate-backfill-soccer-labels.mjs && node scripts/check-backfill-soccer-labels.mjs`. Each carries a comment block that says why, cites the CC-CMD section, and states the reason for two workflows.
4. Ran the relay's workflow gates and the repo-wide scanners on the edited tree (all exit 0): `check-doc-checks-always-run.py` (self-test and run), `check-no-literal-secret-writes.mjs` (self-test and run), `check-deploy-commit-results.sh`, `check-workflow-if-eval.mjs`, `workflow-yaml-check.mjs`, `check-workflow-timeouts.mjs`, `check-no-bdl.mjs` (self-test and run), `check-exposed-secrets.mjs` (self-test, mutation, run), `check-no-fabricated-values.mjs`, `absence-collapse-ratchet.sh`, `check-empty-catches.mjs`.
5. Committed `02ec3da` and checked its message with `check-commit-skip-prose.mjs origin/main..HEAD` ("no commit message suppresses CI by accident"). The CC-CMD section, this entry and the HANDOFF entry are the docs commit on top of it. The document gates are run on a clean clone of that commit before the push; their result is recorded in the entry that follows the push, not in this commit.

## 3. What the check says and what it does not

It fails (exit 1) when a soccer label the relay can write, from `LEAGUES` (the cron table) or `SOCCER_LEAGUE_LABELS`, is one `classifySport` in `scripts/drama-backfill.mjs` does not call `soccer`. Such a label goes down the `other` branch and is stored NotScored (`drama_peak` 0, `drama_arc` `'null'`), write-once, before any ESPN request. Five competitions were stored that way (628 finals, 2026-08-07 to 2026-12-09) until five exact names were added to `classifySport`, and those 628 rows stay as they are (D4, the owner's and counsel's).

It exits 2 (VOID) when it cannot say: an anchor occurs other than once, a source cannot be read, a control fails (the empty name and `NBA` must not be `soccer`), or its second, independent reading of a table disagrees with the evaluation. Its own `not covered:` line, printed on every run: a label another writer stores that neither table lists (the client's own sport strings, any label D1 holds); a soccer competition added to neither table; a name outside both tables, which no clause of the classifier was asked about. The classifier's names are not widened by this work.

## 4. Maintenance, so the next session does not re-derive it

- **Red (exit 1).** The output names each label and the repair: add that exact name to `classifySport` as one exact-name clause, as the five were, and never a substring such as `cup`. That changes how future rows of the competition are scored and stored; it does not touch stored rows.
- **VOID (exit 2).** Read the printed reason. An anchor moved (the shape of `LEAGUES`, `SOCCER_LEAGUE_LABELS` or the banner comment after `classifySport` changed) or a table now holds a form the second reading cannot see. The repair is in the laboratory's copy (LAB-FIRST-A): change its `PIECES` or its readings, re-run its harness, and copy both files here with `cmp` as proof. The relay's copy is never edited alone.
- **Harness abort (exit 3).** An anchor inside the harness, or a declared case, no longer matches. The harness's input mutants run on frozen copies of the relay's text (199 lines of `src/index.js`, 30 of the backfill, taken at `fff339f`), so a label added to a table never aborts it. Refresh the copies only when the shape of the text changes, in the laboratory, and copy the file here.

## 5. Proof (Rule 90, Rule 91), by reference

The laboratory's session doc and runs file hold the detail. In summary: the check's self-test 35 of 35 (A4); the two mutations the CC-CMD asked for, on copies of the real relay text, both exit 1 and name the label, `Copa del Rey` (`checked 20 of 20`) and `Serie A` (`checked 19 of 19`, 18 called soccer) (A6); the harness 75 of 75 caught, 13 of 13 declared-green stayed green, 88 of 88 applied, every one of the 35 cases the declared red set of at least one guard mutant (A7); the harness's own 17 failure paths, 17 of 17 as declared (A8); the laboratory's `mutate-copy-check` 9 of 9 with no exemption (A9); three mechanical sweeps and a measurement of each survivor, 16 measured, 0 not as claimed (A10 to A13).

## 6. Observed, and not observed

**Observed on a runner (field-laboratory `verify` run 50144648728, 2026-12-17T19:59Z to 20:04Z, job `drama-backfill`).** Step 8, "The label-coverage check can be made to fail (88 mutants, about 20 seconds)", `success`; step 9, "Every soccer label the relay writes is one its backfill calls soccer (relay main)", `success`. The runner checked out this repository's main at `51356a8` (full sha `51356a881d5c61a667f41914342057f2e7363e94`); the log shows the harness line `75 of 75 mutations caught` and the check's `checked 19 of 19 soccer labels` and `verdict: PASS`. The laboratory's `guards` run 50144648770 on `83cc7aa5` concluded `success`.

**Not observed: either new step in a run of this repository.**

1. `guards.yml` step. Blocked by: the run on the pushed head, about 40 minutes. Unblocked when: Repo guards completes. Verify (RUN_ID from `gh api -X GET repos/jeffunglesbee-create/field-relay-nba/actions/runs -f head_sha=<head>`):

```
gh api -X GET repos/jeffunglesbee-create/field-relay-nba/actions/runs/RUN_ID/jobs --jq '.jobs[].steps[] | select(.name=="Every soccer label this relay writes is one its backfill calls soccer") | [.number,.status,.conclusion] | @tsv'
```

   Expected: one line ending `completed	success`.
2. `deploy.yml` step. Blocked by: no deploy has run since this commit, and none was dispatched for this. Unblocked when: a push that touches `src/**`, `wrangler.toml` or `workers/**` starts `Deploy RELAY Worker` and the run reaches the step (it carries `if: always()`, so it runs after an earlier red). Verify: the command above with that run's id. The same wait applied to the `check-gio-v1` step (`9fafd90`).

## 7. Open

Nothing is open from this work except the two reads above, each with its unblock criterion. D4 and the other holds of the CC-CMD are unchanged and are the owner's: D4 (rows already stored; Rule 45 and '326), a span cap, D-1 and D-2 of the 2026-12-04 addendum, the client's role as a soccer writer (not triggered), Task 4 (held; trigger unchanged). Nothing was deferred without a CC-CMD (Rule 87.4): the work is the section "Built 2026-12-17" of the existing one.
