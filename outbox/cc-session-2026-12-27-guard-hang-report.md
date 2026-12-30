# CC session 2026-12-27: a hung guard mutant now says where it hung

**Owner:** "Yes" to re-running the failed repo-guards check and pushing a change so the test prints what it was doing when it hangs.

## What happened

`Repo guards` step "No file under src or workers names a retired model id" failed twice on 2026-12-27: run 52117990904 (13:48 UTC, commit `624884457`) and run 52154669704 (19:16 UTC, commit `56dd5b371`). Both times the mutant `a prefix match counts` in `scripts/mutate-check-retired-model-ids.mjs` ran into its 120 s limit (timestamps 14:16:05 to 14:18:05 and 19:14:11 to 19:16:11) and the harness printed only `ERROR`. The same step passed in the deploy run on `56dd5b371`. 600 runs of the same mutant in a session container (6 at a time) did not hang. **The cause is not known.**

## Changed

`scripts/mutate-check-retired-model-ids.mjs` only. The verdicts are unchanged (`pass`, `red`, `error`), and so is the 120 s limit. Before it kills a hung child it now prints: whether the process had exited, how much it wrote and whether a FAIL line was among it, each thread's state and wait point, its child processes, and whether it still answers a signal (a Node report written from the event loop; no report means the main thread was busy or blocked). A crash without a FAIL line prints its exit code and the start of stderr.

## Checked

- Clean run: 10 of 10 mutants caught.
- The full local run caught one mistake in this change before it was pushed: a new empty catch (113 against a baseline of 112). It now carries its reason, and the check holds at 112.
- Forced hangs, in a temporary copy with a 5 s limit: a busy loop, a wait on a child, a printed failure followed by no exit, an exit with a grandchild holding the pipe. Each printed a different report. A crash without a FAIL line printed its error. The copy was deleted.
- Not checked: the hang itself has not been seen with this reporting. The next occurrence on a runner is the read.

## STAGED: the cause

Unblocked by the next failure of that step. Read its log for `HUNG`.

## Deploy

Nothing under `src/`, `workers/` or `wrangler.toml` changed, so this push starts no deploy. The owner's hold on the deploy of `49972f25` (GIO pass 2, `outbox/cc-session-2026-12-27-gio-journalism-pass2-landing.md`) stays.

## Another occurrence, 2026-12-29 (read from the log, as this report asked)

Deploy run `52505817854` (commit `b3338e51`), step "No file under src or workers names a retired model id", 11:08:44Z to 11:10:44Z: mutant `a hit is never recorded` (`m3.mjs`) ran into the 120 s limit. The new report says: the process had not exited; it wrote 0 bytes to stdout and 582 to stderr and **a FAIL line was among them** (so the self-test had finished its work and printed its verdict); all three threads (`MainThread`, `V8Worker`, `SignalInspector`) were in `futex_do_wait`; no report on signal ("the main thread was busy or blocked"). The harness's own counts: 10 mutations, 9 caught, 1 errored. The same step passed in the deploy run of the commit before it (`52501234776`, `e44e59c3`) and in two local sweeps of this tree (`deploy#42`, 4.7 s). The hang is after the verdict, in the exit of a process that runs a child (the copy runs itself as its own command): not a wrong answer, a process that does not end. Not diagnosed further here; the cause is still not known. Open, with the unblock criterion this report already gives: the next occurrence's `HUNG` block, and a decision on whether the harness should read a printed FAIL line plus a silent child as a catch with a note (the owner's, because it changes what a catch is).

**Count after the 2026-12-29 fix push.** The step has now hung `a hit is never recorded` in 4 of 7 runs since 10:30Z (guards and deploy runs of `b3338e51`: both hung; guards run of `3ddd1507`: hung; deploy run of `3ddd1507`: passed; both runs of `e44e59c3`: passed), against 2 failures in an unrecorded number of runs on 2026-12-27. The same day, a different harness (`scripts/check-score-claims.mjs --mutate`, which spawns 165 node children four at a time) lost two children to its 180 s limit in one guards run. 12 of 12 local runs of the retired-id harness on the pushed tree ended normally, so the tree is not the cause. Both harnesses spawn `node` children and wait for them to end; the common factor is the runner, not the code. Owner decision (changes what a catch is): whether a child that has printed its verdict and does not exit is read by its verdict. **Decided 2026-12-29: "Yes"** (see the section at the end).

## Decision, 2026-12-29: a child that printed its verdict and does not end is read by that verdict

The owner answered "Yes" to "Should a hung check child count by the verdict it printed?". Built in `scripts/child-verdict.mjs` and used by the two harnesses that lost a child on the runner: `scripts/mutate-check-retired-model-ids.mjs` and `scripts/check-score-claims.mjs --mutate`. Record: `outbox/cc-session-2026-12-29-child-verdict.md`.

- A process that ended is read by its real exit status. A process that printed its verdict and is still running when a 10 s grace runs out is killed and read by that verdict, with a `NOTE` naming it, a count `X of N` and a `::warning::` annotation. A process that printed no verdict and does not end is still a failure, never a catch. A hung child that printed a clean verdict is never a catch (a mutation that changes nothing stays NOT CAUGHT or SURVIVED).
- **How a verdict-path hang now shows in a log:** a `HUNG  <name> … its verdict printed` block (written and still-running process, thread states and wait points, descendants, and for the retired-id harness a Node report on signal), followed by `NOTE  <name> … read by that verdict`. The block used to appear only for a child with no verdict. A log with `HUNG … no verdict printed` is a hang the decision does not cover.
- **STAGED, still:** the cause of the hang. Unblocked by the next `HUNG` block on a runner; the block now says whether the child had printed its verdict, which settles the open question about the score check's children.
- **First read of the new reporting, 2026-12-29 20:54Z** (Repo guards run `52604977589`): the score check's child for mutant `M17` printed its red verdict and did not end; three threads waiting in a futex, no descendants, read by its verdict after 13 s. So the score harness's children do print before they hang, and the shape matches the retired-id child's. The cause is still not known and still STAGED. Details: `outbox/cc-session-2026-12-29-child-verdict.md` section 10.
- **Second read, 2026-12-29 21:31Z** (Repo guards run `52615245413`): the retired-id mutant `a hit is never recorded` hung again; 582 bytes of FAIL lines on stderr, three threads waiting in a futex, no children, no report on signal (the main thread is not running), read by its verdict after 13 s. Same shape as 11:08Z and as the score check's child above. Cause still unknown. Details: session doc section 10b.
