# Repo guards, two red steps on 2026-12-18: found while reading the A3 stage 2 deploy, fixed on the owner's "yes to all, for all"

**Scope.** `.github/workflows/archive-streams-probe.yml`, `.github/workflows/archive-streams-backfill.yml`, and the `**Status:**` line of four CC-CMDs. No `src/**`, so no Worker deploy.
**Source of the ask.** The owner, 2026-12-18, answering "should I also fix the two red guard steps (...) in a separate commit?": "yes to all, for all". Found by `outbox/cc-session-2026-12-18-a3-stage2-relay-done-condition.md`, which reported them and did not fix them.

## What was red, and since when

`Repo guards` run 50384807846 (head `72058c3`) concluded failure on two steps, and so did run 50376745113 (head `8d3a7ba`, 19:57Z), a push that carried none of the A3 work. The run on `cbaa4f7` (12:02Z) was green.

| step | failure at the time | cause |
|---|---|---|
| 10 `every push-retry loop verifies the push landed` | 1 loop unguarded (`archive-streams-probe.yml`, "Commit the counts"); a second one (`archive-streams-backfill.yml`, "Commit the accounting") appeared on `main` while this was being read (re-run on `d5e50c1`: 2 loops) | both workflows end with `for i in 1 2 3; do git pull --rebase ... && git push ... && break; ...; done` and nothing after it, so three failed pushes leave the step green |
| 83 `CC-CMD status lines are greppable and consistent` | `333 without, budget 331`, then `334 without, budget 331` on `d5e50c1`; and one status outside the vocabulary | 3 CC-CMDs filed 2026-12-18 (`mls-unscored-slate-rows`, `archive-streams-gap`, `archive-streams-alternate-sources`) carry their status inline, after `**Repo:**` or `**Type:**` on the same line, and the check reads only lines that begin `**Status:**`; and `CC-CMD-2026-12-17-picks-persistence-priority-backfill.md` opened its status `PART 3 SUPERSEDED`, and `PART` is not a vocabulary word |

Neither is a regression from the A3 work: the first file was added by `547d46e` (18:54Z) and the second by `bbf6869` (19:44Z); the A3 commits edited `deploy.yml` and `guards.yml` (one gate step each; neither file is named by the check) and filed no CC-CMD.

## What was changed

| file | change |
|---|---|
| the two workflows | after the loop: `git fetch -q origin main`, then `git merge-base --is-ancestor HEAD origin/main \|\| { echo "FAIL: push did not land after retries"; exit 1; }`, the exact lines the check prints and the form `bsd-club-capture-read.yml` and `bsd-momentum-probe.yml` already use |
| the three 2026-12-18 CC-CMDs | the `**Status:** ...` text moved onto a line of its own, unchanged word for word; the `**Repo:**` and `**Type:**` text stays on the line above |
| `CC-CMD-2026-12-17-picks-persistence-priority-backfill.md` | `OPEN.` added at the head of the status: the document is open (Parts 1 and 2 unblocked and not started, Part 4 held, per its own text). The owner's ruling text, "PART 3 SUPERSEDED (owner ruling 2026-12-18 ...", is untouched and follows it. |

**What this does not do.** It states no new status for any CC-CMD: the three kept the status they declared (`FILED`) and the fourth kept its ruling. The back catalogue's 331 CC-CMDs with no status are untouched, and the budget stays at 331.

## Verified (commands run on this tree, `d5e50c1` plus the edits)

| what | command | result |
|---|---|---|
| the landing check | `python3 scripts/check-push-lands.py` | before: `FAIL: 2 push-retry loop(s) with nothing after them` naming both files; after: `verdict: all-guarded`, 285 workflows, 36 loops |
| it can fail | `python3 scripts/mutate-push-lands.py` | `6 of 6 mutations caught`; it covers the three pure predicates only, not the live scan. The live control is the before-state above: the check is red on exactly these two files without the lines |
| its JS twin | `node scripts/check-push-lands.mjs` | `PASS: 0 defect(s)` |
| the status check | `node scripts/cc-cmd-status-check.mjs` | before: `334 without, budget 331` and the `PART 3 SUPERSEDED` line named; after: 5 of 5 PASS, `331 without, budget 331` |
| its self-test | `node scripts/cc-cmd-status-check.mjs --self-test` | all passed |
| the YAML | `python3 -c "import yaml; yaml.safe_load(...)"` on both, and `node scripts/workflow-yaml-check.mjs` | both parse; the gate exits 0 |
| neighbours | `check-workflow-timeouts`, `check-workflow-if-eval`, `check-doc-citations` | exit 0 |

**Coverage (Rule 91):** the status check read the 496 files matching `docs/CC-CMD-*.md`; the landing check read 285 workflows and 36 loops. **Not verified:** the guards run on the pushed commit (the done condition below), and that the two archive-streams workflows still push after the edit (they run on their own triggers; the edit adds a check after the loop and changes no loop).

## Done condition

1. The `Repo guards` run on the pushed commit concludes success, or fails only on a step this file does not name: `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/<id>/jobs --jq '.jobs[].steps[] | select(.conclusion=="failure") | .name'`. Artifact: that list, recorded in the HANDOFF entry.
2. A second CC-CMD filed without a `**Status:**` line fails step 83 at the door (the commit-time check already does this: `stagedProblems`). Nothing to build.

## One thing to know

Another session was active in this repository while this was done (`eaf9165`, `cbacf4e`, `bbf6869` landed during it). The edits above touch only the lines named and were rebased over its commits. If that session edits the same status lines or the same workflow steps, its change wins on conflict and the check will say so.

## Read, 2026-12-18 22:35Z: the guards run on the pushed commit

`Repo guards` run 50395957965, head `f310ee1`, started 21:50Z and concluded **failure** at 22:35Z. `gh api .../actions/runs/50395957965/jobs`:

| step | result |
|---|---|
| 10 `every push-retry loop verifies the push landed` | success |
| 83 `CC-CMD status lines are greppable and consistent` | success |
| 93 `the figure-window record is insert-only and wired, and the prompt's leaders line did not move` | success |
| **74 `No absence-collapse site appears beyond the baseline`** | **failure** |

Step 74 is a third red step, and it is not one of the two this file names. The done condition above ("success, or fails only on a step this file does not name") is met, and the step is reported here rather than set aside.

- `bash scripts/absence-collapse-ratchet.sh` on `f310ee1`: `RATCHET FAILED: field-relay-nba flagged [|| []] 199 > baseline 198`, naming `scripts/backfill-archive-streams.mjs` and `scripts/mutate-bsd-history-context.mjs`.
- The same script on `72058c3` (a scratch worktree): `ratchet OK`. Step 74 also passed in run 50384807846 on that head.
- `git diff 72058c3..f310ee1`, added lines containing `|| []`: 3 in `scripts/backfill-archive-streams.mjs` and 1 in `scripts/mutate-backfill-archive-streams.mjs`; none in any file the A3 or guards commits touch. Both files were added by another session's commits (`bbf6869`, 2026-12-18 19:44Z, and `dd7f7bb`).
- **Not established:** why the ratchet also names `scripts/mutate-bsd-history-context.mjs`, which has been unchanged since 2026-12-14 and was green at `72058c3`. The count rose by one while the output names two sites, so one name may be an identity mismatch in the ratchet's site key. Not investigated further here.
- **Not done:** the repair. It is a change to that session's scripts (the chain `r.body?.results || r.body?.data || r.body?.broadcasts || []` is three levels, which Rule 76 treats as a contract problem) or an accepted baseline bump, which the ratchet's own header calls a reviewable commit. Both belong to the owner and to that session.
