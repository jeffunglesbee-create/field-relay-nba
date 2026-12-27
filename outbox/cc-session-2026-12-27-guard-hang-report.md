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
