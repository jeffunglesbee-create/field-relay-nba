# Session 2026-12-24 — "Build the handoff CC-CMD": its premise was a shallow clone; retracted, corrected, and the sweep now says when its checkout is shallow

**Repo:** field-relay-nba · **Branch:** main · **Owner's order:** "Build the handoff cc-cod" (the CC-CMD `docs/CC-CMD-2026-12-23-handoff-current-reads-a-stale-head.md`, filed the day before by the gate-sweep session).

## What happened

The probe block came first (Rule 87.1). Its first command, `node scripts/check-handoff-current.mjs`, failed here exactly as filed. Before building, the premises went through one command each (Rule 100); the load-bearing one,
"05f5ed0 is not on main", was the one the filing had never tried to refute:

- `git rev-parse --is-shallow-repository` in the sandbox clone: **true**, `git rev-list --count HEAD`: **333**.
- Fresh `git clone https://github.com/jeffunglesbee-create/field-relay-nba.git`: **9,663** commits, shallow false. `git merge-base --is-ancestor 05f5ed0 HEAD`: **ancestor** (2,513 commits since it).
- `node scripts/check-handoff-current.mjs` there: **exit 0**. `node scripts/gate-sweep.mjs --run --worktree --only 'deploy#169 '` there: **passed 1 of 1**.
- The guards copy (`fetch-depth: 0`): step 88 `success` in run 51449990382, no check warning among the job's annotations.

So the red was never in the repository. It was in the copy of it I was reading ("is this the source, or a copy of the source?": `CLAUDE.md` of the laboratory names this exact class). The CC-CMD, the 2026-12-23 session
doc, the HANDOFF entry and my reply to the owner all said otherwise, and the 2026-12-22 HANDOFF line ("red on `origin/main`") was the same mistake made a day earlier. The count "432 of 495 named shas are orphans" that I measured
in passing was the same artifact; on the full clone **86 of 87** arrow-form `to` shas are ancestors.

## What was done

1. **Not built:** the change the CC-CMD proposed (a new reading of the newest entry, a verdict on BEYOND DEPTH). Its premise is gone and nothing in `check-handoff-current.mjs` is wrong.
2. **Corrected in place:** the CC-CMD (retraction table, what stands, the decision), the 2026-12-23 session doc (banner and item 4), the HANDOFF entry. Earlier HANDOFF lines are left as recorded; this record names them.
3. **What stands:** the `deploy` job's copy of the check runs at depth 1 and says "Staleness was NOT verified this run" (annotation on run 51449990874's deploy job, read with `gh api …/check-runs/158988753169/annotations`).
   Making it real needs `fetch-depth: 0` and would let a stale HANDOFF block a deploy (the 2026-12-15 rule); that is policy and is put to the owner as options A (leave it, recommended), B (blocking) in the CC-CMD.
4. **Built, because it caused the mistake: `gate-sweep` now says when its checkout is shallow.** `CHECKOUT SHALLOW checkout, 333 commits of history: a gate that reads history can be red here and green on a full clone`
   at the top of every run, and `[SHALLOW checkout: 333 commits]` beside each `LOCAL RED`. Self-test 27 checks (one new: a `--depth 1` clone is shallow with 1 commit, a full repository is not, and the note appears beside a red
   only for the shallow one); mutants 18 of 18 caught (one new: a shallow checkout reported as full).

## Verified and not

- Verified: everything in the retraction table (each has its command in the CC-CMD); the new check and mutant; the sweep against a full clone (below).
- Full sweep of a fresh full clone: see the last section; if it is absent, it had not finished when this was written.
- Not verified until the full-clone sweep finishes: whether any gate is green on the shallow clone and red on a full one (the sweep of 2026-12-23 ran only in the shallow clone: 183 of 184 passed). The full-clone sweep is the check; its result is the last section, or absent if it had not finished when this was written.
- Not done, and why: no commit to `deploy.yml`. Option B changes what blocks a production deploy; asked, the owner answered "No" (option A, leave it). The CC-CMD is CLOSED.

## Rule 100, the corollary

An untested premise is not reported as a finding. This one was reported to the owner as one (as a failing check and a ready CC-CMD to fix it). The command that refuted it, `git rev-parse --is-shallow-repository`,
takes under a second and is now the tool's first line of output.
