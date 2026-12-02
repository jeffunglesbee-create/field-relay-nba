# Claude Code Command — the is-ancestor landing guard is green when a rebase conflicts

**Date:** 2026-12-02
**Repo:** field-relay-nba
**Branch:** main — commit directly, no feature branch, no PR
**Type:** B (correctness) — a success signal that can be false
**Status:** BUILT 2026-12-02 (same day; see "Addendum" at the end for what was done, what the execution census found, and the four residuals with their unblock criteria). Found by the round-2 review of the college-basketball wiring; fixed in the two workflows that session wrote (`cbb-source-probe.yml`,
`cbb-live-verify.yml`). The text below is the filing as written, kept; it counted 14 other workflows, and running them found 23. Extends `docs/CC-CMD-2026-10-10-push-lands-or-goes-red.md` (DONE), whose
remedy ("`git merge-base --is-ancestor HEAD origin/main` afterwards — which is the whole remedy") is wrong for a step that writes a fixed-name file.
Session doc: `outbox/cc-session-2026-12-02-cbb-wiring.md`.

**Rule 47:** untouched. CI hygiene, no relay code.

## BUILD-ON-A

Searched the existing CC-CMDs by content (`is-ancestor`, `latest.txt`): `CC-CMD-2026-10-10-push-lands-or-goes-red` (DONE, the origin of the guard),
`CC-CMD-2026-10-28-bsd-ws-fanout-field-names` and `CC-CMD-2026-11-27-field-tonight-secret-bootstrap` (they use the guard; neither is about it). Nothing open covers this. This
document is not a duplicate: it undoes one sentence of the 10-10 remedy and does not touch its ruling that a lost push must go red.

## The defect, reproduced (2026-12-02)

When `git pull --rebase` stops on a conflict, HEAD is left detached at origin/main's own tip, and `git merge-base --is-ancestor HEAD origin/main` is TRUE for HEAD == tip. The
retry loop ends, the guard passes, the step exits 0, and the artifact never reached origin. Any step that writes a FIXED name (`outbox/<x>-latest.txt`, via `tee`) conflicts with
itself whenever two runs overlap.

Method: the real "Commit the artifact" step text, extracted from the workflow and run under `bash -e -o pipefail` against a local bare origin, with a second clone landing a change to
the same `-latest.txt` first. Result for the first version of the two cbb workflows: `{"scenario":"conflict","stepExit":0,"originHasOurJson":false,"originLatest":"run A output"}`.
That method is now `scripts/check-cbb-commit-step.mjs` (18 assertions, five scenarios, 24 mutants in `scripts/mutate-cbb-commit-step.mjs`, both run in Deploy and Guards). The fix for the two cbb workflows was NOT to patch the inline loop (a first
patch was refused by three repo ratchets: `check-git-state-swallow`, `check-abort-form-loop`, `check-push-lands.py`) but to call the repo's one commit-with-retry loop, `scripts/probe-commit-retry.sh`, which 74 workflows use and which
keeps this run's copy of a regenerated `-latest.txt` on a conflict, aborts every other conflict to a clean branch, skips a pathspec that matches nothing, and treats the push itself as the proof.
`scripts/check-push-lands.mjs` still classifies the is-ancestor form `safe-ancestor` and passes: it reads the step as text, which is why it did not see this.

## Census (2026-12-02, by text, from this checkout)

60 workflows contain `is-ancestor`; 16 of them also write a fixed-name outbox file. Two are fixed. The other 14 are the work:

`bsd-by-date-paging-check`, `bsd-contract-verify`, `bsd-coverage-probe`, `bsd-game-join-aliases-verify`, `bsd-game-join-verify`, `bsd-param-probe`, `bsd-ws-capture`,
`cfb-brief-contamination`, `cfb-first-slate`, `cfb-volume-probe`, `nhl-shiftcharts-probe`, `seed-coverage`, `set-field-tonight-secret`, `undocumented-api-health-check`.

UNKNOWN until probed: which of them can actually overlap (a `concurrency:` group, a schedule that cannot overlap itself) and so how many are exposed in fact rather than in shape.

## Tasks

1. **Probe first (Rule 68/87.1).** Generalize `scripts/check-cbb-commit-step.mjs`'s `scenario()` to take any workflow's "Commit the artifact"-shaped step, run the `conflict` scenario
   against each of the 14, and print `workflow  stepExit  originHasOurArtifact`. The done condition for this task is that table, with a denominator (`checked 14 of 14`, Rule 91).
2. **Fix each that prints `stepExit 0, originHasOurArtifact false`** the way the two cbb workflows were fixed: replace the inline loop with `bash scripts/probe-commit-retry.sh "<message>"` and the step's own `PROBE_PATHS`,
   `PROBE_AUTHOR_NAME`, and a `concurrency:` group named for the workflow that queues. One commit per workflow. (Not a patched inline loop: the ratchets above refuse one.)
3. **Make `check-push-lands.mjs` unable to call it safe.** A step that writes a fixed-name file and ends in the is-ancestor form must classify as a DEFECT, with the self-test
   case that proves it and a mutant that restores the old classification (Rule 90). Run it on all 60.
4. **Outbox manifest** with the table from task 1 before and after, and the commit hashes.

## Done condition (Rule 89, an artifact)

`node scripts/<the generalized check>.mjs` prints `checked 14 of 14` and every row `stepExit 1` (a loss is red) or `originHasOurArtifact true` (a conflict lands) for the `conflict` scenario,
and `node scripts/check-push-lands.mjs` exits 0 with the new class counted as zero defects.

## Blocked by / unblocked when

Blocked by: nothing. Task 1 needs only a checkout and git; no runner and no secret.

## Addendum 2026-12-02 (later the same day): built

**Task 1 (the census, by execution).** `scripts/check-ancestor-guard-census.mjs`. Run on the repository before any fix: 56 guarded commit steps in 56 workflows (the is-ancestor form with `git push`); 23 judged FALSE-GREEN (exit 0, this run's artifact NOT on origin/main after another run changed the same file first); 28 not applicable (they stage no fixed-name file); 5 not judged. The filing's text census said 14: reading counted a third fewer than running, which is the point of the check. The 23: bsd-by-date-paging-check, bsd-contract-verify, bsd-coordinate-capture, bsd-coverage-probe, bsd-game-join-aliases-verify, bsd-game-join-fixture, bsd-game-join-verify, bsd-param-probe, bsd-uefa-probe, cfb-brief-contamination, cfb-first-slate, cfb-volume-probe, debug-log-probe, espn-core-runner-probe, probe-bundesliga-default-matchday-view, probe-bundesliga-matchday-date-text, scoreboard-probe, seed-coverage, set-field-tonight-secret, undocumented-api-health-check, verify-bundesliga-broadcasts-route, verify-bundesliga-broadcasts-shape, verify-resolve-dayid-date-mode.

**Task 2 (the fix, one commit per workflow).** All 23, plus `bsd-game-join-fixture-dates` (a 24th: its path comes from a step output, so the census could not judge it; run by hand, a race lands and a conflict ends red). Each now calls `scripts/probe-commit-retry.sh` with its own identity, commit message and staged paths, its condition and name unchanged, and a concurrency group named for the workflow where it had none. After: 14 land over a conflict (their fixed name is an `outbox/*-latest.*` file, which the shared script resolves by keeping this run's copy) and 12 end RED with nothing on origin (their fixed name is not one the shared script resolves, so a true conflict is refused rather than guessed: the 10-10 ruling that a lost push goes red). 0 FALSE-GREEN.

**Task 3 (the ratchet), re-scoped with its reason.** The filing asked that `check-push-lands.mjs` classify the is-ancestor-plus-fixed-name shape as a defect. A text rule for it would have to guess which `git add` argument is a fixed name and would stay silent on the 75 steps whose staging is a variable; the execution check does not guess, and it covers the shared-script steps too (their `PROBE_PATHS` wiring is now run). So `check-push-lands.*` is unchanged and still classifies the form `safe-ancestor`; the census is in `guards.yml` (self-test and the real run, about 15 s) and its 26 mutants are in `deploy.yml`'s pre-deploy gates. A regression (a new inline is-ancestor step on a fixed name) is a FALSE-GREEN and fails guards on the push that adds it.

**Done condition (Rule 89).** `node scripts/check-ancestor-guard-census.mjs` prints `COVERAGE: 129 commit step(s) found in 127 workflow(s); judged by RUNNING them against a conflict: 26 (14 landed, 12 red, 0 FALSE-GREEN); not applicable: 28; NOT JUDGED: 75` and `PASS`. Self-test 23 of 23; `node scripts/mutate-ancestor-guard-census.mjs` 26 of 26 caught.

**Residuals, each with what unblocks it (Rule 74).**
1. `hockey-wp-train.yml` still has the inline form: it stages `src/hockey-wp-model.js` (a fixed name, regenerated by the run) and globs, and whether the model file is staged depends on an input (`no_model_write`), so its `PROBE_PATHS` would be an expression. Blocked by: nothing but the choice of how to express the conditional write (two steps is the plain way). Verify when done: the census row, or a by-hand run as for `bsd-game-join-fixture-dates`.
2. 75 steps are NOT JUDGED because their staged paths are a variable or an expression (`$OUT`, `${{ ... }}`). Three of them were read by hand and are not exposed (their `OUT` carries a timestamp: field-playground-verify, mcp-oauth-probe, playground-write-allowlist-verify). The rest are unread. Unblocked when: the census evaluates a step's own `env` (a bounded change: substitute the literal `env:` values into `$VAR` references), which would judge most of them.
3. 12 steps end red on a true conflict where landing would be better: their fixed name is a `*-result.json`, a dated fixture or a directory. Widening `is_regenerated` in `scripts/probe-commit-retry.sh` to `outbox/*-result.json` would land the probe results; it changes a script 74 workflows end in, so it is its own decision and its own check, not a side effect of this one.
4. `scripts/check-push-lands.*` and the census disagree about nothing today, but they are two views of one question; if the census ever replaces the text check it should say so here first.
