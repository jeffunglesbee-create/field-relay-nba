# 2026-12-29 — the first press of the rotation failed; what it would have done, and the fix

**Work order:** docs/CC-CMD-2026-08-25-rotate-relay-secret.md, step 3. **State:** fixed and tested locally; not yet run.

## What happened

Run 52442546525 (dispatched by the owner) stopped at its second step, the self-test, 0 of 6. Nothing was written: the
rotate step was skipped and no rotation log was committed.

On a runner the script printed `::add-mask::<new value>`. The self-test's "value never printed" row saw it. No local
run had ever set `GITHUB_ACTIONS`, so no local run had printed it.

The same line was worse than a failed test. The workflow copied the script's output into
`outbox/relay-secret-rotation-*.log` and committed that file to this public repo. A rotation that had succeeded would
have published the new value. The masking command hides a value in the run's log, not in a file.

The session that asked the owner to press it had not read the script.

## Changed

| change | where |
|---|---|
| the mask command goes to stdout only; the log never holds the value; a log that does is deleted | `scripts/rotate-relay-secret.sh --rotate-logged` |
| no rotation while a `deploy.yml` run is unfinished | the rotate workflow |
| the deploy copies the secret to the sibling repos only while the relay accepts it | `deploy.yml` |
| the Courier is proven before a Worker is touched; fresh token per repo write; restores retried; recovery printed | the script |
| request time limits; job limit 30 minutes | script, probe, workflow |
| a kept tail event is written without header values or query strings | `scripts/tail-scrub.mjs`, the ambient capture probe |
| both self-tests run in `guards.yml` | `guards.yml` |

A deploy queued before a rotation keeps the old value and would have written it back into the two sibling repos about
half an hour later.

## Checked

- Rotation self-test 30 of 30, with and without the runner's variables; each new row was red on the code before it.
- 15 of 15 deliberate breaks caught, after 6 of 6 on the first fix.
- The workflow's own rotate step text, run with stand-in services, success and rollback: the value appears once, in the
  mask command, and in no log or summary.
- Three independent reviewers were asked to refute the first two commits. Each said it holds, with gaps; the third
  commit closes the gaps listed above. Two more read the later commits: safe to press, with wording notes, fixed.
- The self-test takes no Python library. One reviewer ran it with the tool versions of the runner image the first
  press used (Ubuntu 26.04): 30 of 30.
- All 109 everyday check steps that run locally, on the second commit: 108 passed. "No new bare empty catch" read 113
  against 112, the same as published main then. Commit `aa633f00a`, from another session, fixed it; after merging, 112.

Not checked: nothing here has run on a runner. `guards.yml` runs both self-tests on the push. The Courier writes, the
Cloudflare writes and the live probe run for the first time at the next press. If the deploy's copy step cannot check the
secret it fails as a step and leaves the deploy job green, as that step did before.

## Known limit

A run that is cancelled between the first write and the end does not roll back. Do not cancel it. If it happens, make
everything match this repo's `RELAY_SHARED_SECRET`: run "Sync secret to Worker" with that secret name for
`field-relay-nba` and for `field-claude-proxy`, then "Distribute RELAY_SHARED_SECRET to the sibling repos".

## Next

The owner presses Run workflow on "Rotate RELAY_SHARED_SECRET" with `ROTATE`, when no deploy is running. Steps 4 and 5
of the work order follow its log.
