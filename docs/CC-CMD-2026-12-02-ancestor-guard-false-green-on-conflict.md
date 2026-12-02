# Claude Code Command — the is-ancestor landing guard is green when a rebase conflicts

**Date:** 2026-12-02
**Repo:** field-relay-nba
**Branch:** main — commit directly, no feature branch, no PR
**Type:** B (correctness) — a success signal that can be false
**Status:** OPEN 2026-12-02. Found by the round-2 review of the college-basketball wiring; fixed in the two workflows that session wrote (`cbb-source-probe.yml`,
`cbb-live-verify.yml`); NOT fixed in the 14 other workflows that carry the same shape (census below). Extends `docs/CC-CMD-2026-10-10-push-lands-or-goes-red.md` (DONE), whose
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
