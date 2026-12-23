# Claude Code Command — check-handoff-current reads a 29-day-old HEAD line, and is blind on the runner

**Date:** 2026-12-23
**Repo:** field-relay-nba
**Branch:** main — commit directly, no feature branch, no PR
**Type:** B (correctness) — a gate that cannot see the thing it guards
**Status:** NOT STARTED — filed by the session that found it (`outbox/cc-session-2026-12-23-gate-sweep.md`), not dispatched.

**Rule 47:** untouched. No relay code; this is HANDOFF and CI hygiene.

## What was measured (Rule 73: 2026-12-23, `scripts/gate-sweep.mjs --run --worktree`, a full clone, HEAD `de4d7b86`)

1. `deploy.yml` step 169, "HANDOFF still describes this repository" (`node scripts/check-handoff-current.mjs --self-test && node scripts/check-handoff-current.mjs`),
   **fails on a full clone**: `05f5ed0 is a known commit but not in this history — it was rebased away.`
2. The same step is `success` on the runner in run 51412434805 (at `8efb339d`) and run 51449990874 (at `a6a849c4`).
3. Why: `newestHead()` returns the FIRST `**HEAD:** \`a\` → \`b\`` line in HANDOFF.md, and that is the 2026-11-24 close-out (HANDOFF.md line 1605, `eee533b → 05f5ed0`).
   Every entry since writes no such line, so the check has been reading a 29-day-old pair. The `deploy` job's checkout (`deploy.yml` line 28) has no `with:`, so its depth is the default 1
   (the `verify` job's checkout, line 2822, carries `fetch-depth: 200`, and the check's own header comment still says 25); `05f5ed0` is outside a one-commit checkout, so the check takes its
   BEYOND DEPTH branch. Reproduced with `git clone --depth 1 file://<this repo>` (and with `--depth 25`): `node scripts/check-handoff-current.mjs` printed
   `Staleness was NOT verified this run` and **exited 0**. The runner's checkout depth was read from the workflow file, not from a log (logs are not readable from the sandbox).
4. `git merge-base --is-ancestor 05f5ed0 origin/main` — not an ancestor (exit 1). The commit exists nowhere on main.

So the gate has been a warning that passes, on a line nobody has maintained for a month. HANDOFF.md itself records it (the 2026-12-22 entry: "`check-handoff-current` is red on `origin/main`").

## Probe block (run first; the spec is whatever these print at HEAD)

```
git log --oneline -3
grep -n '^\*\*HEAD:\*\*' HANDOFF.md | head -3
node scripts/check-handoff-current.mjs; echo "exit $?"
git clone -q --depth 1 file://$PWD /tmp/shallow && (cd /tmp/shallow && node scripts/check-handoff-current.mjs; echo "exit $?")
```

## Tasks

1. Make the check read the entry that is actually newest, not the first line that happens to match: the newest `## SESSION` entry must carry a `**HEAD:**` line, or the check fails and says which
   entry has none. Mutate it first (Rule 90): a HANDOFF whose top entry has no HEAD line must turn it red.
2. Decide what a BEYOND DEPTH result is: a pass with a warning is what let this sit for a month. Either raise `fetch-depth` far enough that a fresh HEAD line is always inside it, or make
   BEYOND DEPTH fail when the named sha is older than the grace period (the check has the date).
3. Re-point HANDOFF at a real commit (add the `**HEAD:**` line to the current top entry), in the same commit as the check.

## Done condition (Rule 89: an artifact)

- `node scripts/gate-sweep.mjs --run --worktree --only 'deploy#169 '` prints `passed 1` and `LOCAL RED` for nothing, and
- the same command against a copy whose top HANDOFF entry has its HEAD line removed prints `FAILED 1`, and
- the next `deploy.yml` run's step "HANDOFF still describes this repository" is `success` with no `::warning::` line (read the job's step conclusions with `gh api repos/{owner}/{repo}/actions/runs/{id}/jobs`).
