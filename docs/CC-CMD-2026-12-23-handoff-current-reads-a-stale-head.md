# Claude Code Command — check-handoff-current verifies nothing in the deploy job (the first version of this document was wrong)

**Date:** 2026-12-23, corrected 2026-12-24
**Repo:** field-relay-nba
**Branch:** main — commit directly, no feature branch, no PR
**Type:** B (correctness) — a gate that cannot see what it guards, in one of its two copies
**Status:** CLOSED 2026-12-24, option A (leave it). Premise refuted; the owner answered "No" to making the deploy job's copy blocking. Nothing in `scripts/check-handoff-current.mjs` or `deploy.yml` was changed, and none is owed.
Session docs: `outbox/cc-session-2026-12-23-gate-sweep.md` (filed it), `outbox/cc-session-2026-12-24-handoff-current-retraction.md` (refuted it).

**Rule 47:** untouched. No relay code; this is HANDOFF and CI hygiene.

## Retraction (Rule 100: a premise was published before one command had tried to refute it)

As filed on 2026-12-23 this document said `check-handoff-current` "fails on a full clone": `05f5ed0` "is a known commit but not in this history — it was rebased away", "the commit exists
nowhere on main". **That was a reading of a shallow sandbox clone**: `git rev-parse --is-shallow-repository` is `true` there and `git rev-list --count HEAD` is 333, of 9,663 in the real history. A shallow
clone cannot tell a rebased-away commit from one that is simply further back, and `git merge-base --is-ancestor` answers "no" for both. The same wrong reading is in the HANDOFF line of 2026-12-22
("`check-handoff-current` is red on `origin/main`"), in the session doc named above, and in the 2026-12-23 HANDOFF entry. Measured 2026-12-24, with the command beside each:

| claim as filed | one command | result |
|---|---|---|
| `05f5ed0` is not on main | fresh `git clone https://github.com/jeffunglesbee-create/field-relay-nba.git`, then `git merge-base --is-ancestor 05f5ed0 HEAD` | **ancestor** (full clone: 9,663 commits, shallow=false; 2,513 commits since it) |
| the check is red on a full clone | `node scripts/check-handoff-current.mjs` in that clone | **exit 0**, both assertions PASS |
| the sweep's `deploy#169` is a real red | `node scripts/gate-sweep.mjs --run --worktree --only 'deploy#169 '` in that clone | **passed 1 of 1** |
| the guards copy (full clone, `fetch-depth: 0`) is red | step 88 of run 51449990382 | `success`; the job's annotations hold no check warning |
| most shas HANDOFF names are orphans (432 of 495, measured in the shallow clone) | the same count on the full clone, arrow-form lines | **86 of 87 `to` shas are ancestors**, 1 unknown |

## What stands (measured, 2026-12-24)

1. **The `deploy` job's copy verifies nothing.** Its checkout (`deploy.yml` line 28) has no `with:`, so its depth is 1. The runner said so itself: run 51449990874's deploy job
   (`gh api repos/jeffunglesbee-create/field-relay-nba/check-runs/158988753169/annotations`) carries `HANDOFF's HEAD 05f5ed0 is outside this checkout (1 commits) … Staleness was NOT verified this run.`
   The step is green and tests nothing. (The `verify` job's checkout, line 2822, has `fetch-depth: 200` and no HANDOFF step; the check's header still says the deploy checkout is 25 deep.)
2. **The guards copy is the real one**: `guards.yml` checks out with `fetch-depth: 0` and runs the check on every push that does not touch `src/**`, `wrangler.toml` or `workers/**`. Every session ends with a docs
   or outbox push, so the staleness test still runs about as often as work lands; a day of `src/`-only pushes is the only gap.
3. **The arrow form is dead.** The check reads the first `**HEAD:** \`a\` → \`b\`` line; the newest is the 2026-11-24 entry (87 arrow lines in 307 entries). Of the newest 12 entries, 11 carry no HEAD line and 1 carries
   a prose one ("see the commit that carries this entry"). It does not change a verdict (staleness is measured by dates, against the newest close-out), but "HANDOFF names a HEAD" is satisfied by a line no entry maintains.

## The decision (the owner's, and the reason it is not made here)

Making the deploy copy real means `fetch-depth: 0` on the deploy checkout (a fresh full clone took 5.8 s here, so the cost is seconds). Then a HANDOFF whose newest close-out is more than one day older than a work
commit turns that step red, and since 2026-12-15 (`docs/CC-CMD-2026-12-15-deploy-gates-report-all-reds.md`) the deploy step carries no `if` and is skipped once any gate above it is red: **a stale HANDOFF would block a
production deploy.** Whether a document may block a deploy is policy, so this is not built on the session's say-so.

- **A. Leave it (recommended; CHOSEN by the owner 2026-12-24, "No" to B).** The guards copy already covers it on a full clone; the deploy copy stays a warning. Cost: none. Close this CC-CMD.
- **B. Make it real and blocking.** `fetch-depth: 0` on the `deploy` job's checkout; mutate first (Rule 90): a HANDOFF whose newest close-out is two days before a work commit must turn the deploy copy red.
  Done condition: the next deploy run's step "HANDOFF still describes this repository" is `success` with no `::warning::` annotation in `check-runs/<job id>/annotations`.
- **C. Make it real and not blocking.** A step that cannot block is the warning that already exists; not offered.

## Probe block (run first; the spec is whatever these print at HEAD)

```
git rev-parse --is-shallow-repository; git rev-list --count HEAD      # a shallow answer here makes every history gate unreliable
git clone -q https://github.com/jeffunglesbee-create/field-relay-nba.git /tmp/full && cd /tmp/full && node scripts/check-handoff-current.mjs; echo "exit $?"
gh api repos/jeffunglesbee-create/field-relay-nba/check-runs/<deploy job id>/annotations --jq '.[].message'   # the deploy copy's own words
```
