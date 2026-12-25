# Session 2026-12-21: the dead-hours finalize step (relay)

Owner orders: "Check the page", "Build the finalize step", "All at once please". CC-CMD: `docs/CC-CMD-2026-07-16-dead-hours-bypass.md`, addendum 2026-12-21; follow-up `docs/CC-CMD-2026-12-21-finalize-single-source.md`.

**HEAD progression:** relay `652c182f` (origin/main at start) to the commit that carries this file. Client: nothing (no response shape moved). field-tonight: `1ae1df8` (the `--overnight` probe, which measured the gap).

## Measured before building
- ARCHIVE_DB: 12-18's 11 late games finalized at 2026-12-19 10:00:47-51 UTC; 12-19's 10 at 2026-12-20 10:00:40-47 UTC; the dead-hours gate (`isLiveHours = hour >= 10 || hour <= 2`) is in `handleJournalismCycle`.
- Deployed page at 06:17 UTC 2026-12-21: 6 finished games shown as "Start time passed, no score served", no debrief (field-tonight run 50741642984). Coverage: 70 cards, 49 matched to a relay row, 21 not checked.
- Budget: the Worker has `[limits] subrequests = 100000`; the step makes at most 23 scoreboard fetches per tick and none when no row of the day is unfinalized.

## Built
`src/archive-finalize.js`; one call in the dead-hours branch of `src/index.js`; `scripts/check-archive-finalize.mjs`; `scripts/mutate-archive-finalize.mjs` (18 of 18 caught); a `deploy.yml` step. The gate itself is untouched.

## Verified locally
- `check-archive-finalize` ok; mutator 18 of 18; the check first went red on its own parity assertion (two cron rows, CFB and FIFA World Cup, were missing from my first list), then ok.
- All 212 `scripts/check-*.mjs` run: 17 non-zero. Against a clean tree 14 of the 17 were non-zero too (network, live, or already red). The other 3 went green when run alone: `check-imports-resolve` was a real finding (the injected helper was named `competitionNote`, which the checker reads as an unimported call; renamed `noteOf`), the other two (`check-cfl-pipeline-registered`, `check-provenance-stamp-stability`) were interference from running 200 checks in parallel.
- Absence-collapse ratchet: exit 0. `check-no-bdl`: 0 hits.

## NOT verified (STAGED, Rule 74)
- **What is staged:** the finalize step on the deployed Worker.
- **Blocked by:** the deploy (hand-dispatched, about 40 minutes) and a night with a game ending after 03:00 UTC.
- **Verify:** field-tonight `live-card-probe` with `overnight: true` and the Eastern `day`, at about 06:00 UTC; `summary.staleUnfinalized` must be 0 for games that are over; and `SELECT COUNT(*) FROM regular_season_games WHERE date = '<day>' AND finalized_at IS NULL AND start_time < '<now minus 4h>'` returns 0 before 10:00 UTC.
- The `/archive/game` POST was never run against the real route here; the check uses a fake of it.

## Open
`CC-CMD-2026-12-21-finalize-single-source` (one league list, one catch-up body). European soccer kicking off 05:00-10:00 UTC still finalizes at the 10:00 UTC tick (named in the addendum).

## Verified (2026-12-22 06:30 UTC)

Deploy: run 50801389739 succeeded (13:16 UTC on 2026-12-21), including the new `check-archive-finalize` / `mutate-archive-finalize` step.

**Done-condition probe, first night after the deploy (Eastern day 2026-12-21), ARCHIVE_DB read at 06:30 UTC:** 21 games, 0 unfinalized, 0 started over 4 hours before the read and unfinalized, 0 finalized at or after 10:00 UTC, 11 finalized inside the dead hours. Latest `finalized_at` 2026-12-22 06:00:23. The 11, with kickoff and finalization:

| game id | start (UTC) | finalized_at (UTC) |
|---|---|---|
| NHL_2026-12-21_e401892979 | 00:00 | 03:00:25 |
| NBA_2026-12-21_e401910162 | 00:30 | 03:15:26 |
| NBA_2026-12-21_e401910163 | 00:30 | 03:15:28 |
| NBA_2026-12-21_e401910165 | 01:00 | 03:30:25 |
| NBA_2026-12-21_e401910166 | 01:00 | 03:30:26 |
| NBA_2026-12-21_e401910164 | 01:00 | 03:45:25 |
| NFL_2026-12-21_e401873139 | 01:15 | 04:30:23 |
| NHL_2026-12-21_e401892981 | 02:00 | 04:45:24 |
| NBA_2026-12-21_e401910167 | 03:00 | 05:30:24 |
| NHL_2026-12-21_e401892982 | 03:00 | 05:45:24 |
| NBA_2026-12-21_e401910168 | 03:30 | 06:00:23 |

Each is stamped on a 15-minute cron tick, 2 to 2.5 hours after kickoff. Control: on the nights of 2026-12-18 and 2026-12-19 every late game was stamped at 10:00:4x-5x UTC.

**The page, field-tonight run 50990920651 (`--overnight`, day 2026-12-21, 06:31 UTC):** verdict NOT JUDGED, because no game was stale. 51 cards on the page, 20 matched to a relay row by id (the other 31 not checked); of the 20, 20 finalized, 19 "Final" and 1 "Final / OT", all 20 carrying a debrief. The page probe cannot show an improvement by itself on a night with nothing stale; the ARCHIVE_DB read above is the evidence.

**What this does not show:** whether any of the 11 was stamped by something other than the new step (the live GameDO path can finalize a game a client is watching). The stamps all sit on cron ticks and none before a game could have ended, which is consistent with the cycle and not proof of it; the cycle's `[ARCHIVE-FINALIZE]` log line prints only when it posts or errs and was not read.


## Part 2 (2026-12-21, after the Verified section): single source

Owner: "Start single-source, yes to all, for all". Record: `docs/CC-CMD-2026-12-21-finalize-single-source.md`, section "Result". Built: `LEAGUES` hoisted to module scope; the inline yesterday sweep replaced by `finalizeYesterday` (ungated in the live hours, gated in the dead hours); eight scripts and three mutators re-pointed. One silent failure found by running the checks (two parsers would have read the debug route's five-row table instead of the cron's 26 rows). Verified locally; NOT verified on the deployed Worker (STAGED, unblock and commands in the CC-CMD). Behavior deltas in the live hours: refused POST counted as an error, the already-scored read widened only before a write, failure-path log label `[ARCHIVE-FINALIZE]`.

First deploy of Part 2 (run 50997540636) failed at `check-competition-note.mjs --mutate`, a flag mode I had not run; fixed (details in the CC-CMD, "First deploy failed, and why"); 73 of 73 flagged non-network check commands then passed locally.

## Part 3 (2026-12-23): the recap in the dead hours

Owner: "move the recap into the dead hours". Record: `docs/CC-CMD-2026-07-16-dead-hours-bypass.md`, addendum 2026-12-23. Built `recapCandidatesFromArchive` (archive-fed, 10-minute age so GameDO is never raced) and one dead-hours call of `enqueueYesterdayRecaps` with the shared KV dedup key. Verified locally (check-yesterday-recap with real SQLite, 44 of 44 mutants, full check sweep, 73 flagged commands, ratchet); STAGED on the deployed Worker with the exact query in the addendum.


## Part 4 (2026-12-25): the gate sweep on a runner

Owner: "build the runner", then "Yes" to a runner job. BUILD-ON-A: the runner (`scripts/gate-sweep.mjs`, outbox/cc-session-2026-12-23-gate-sweep.md) already existed; what was missing was somewhere it can run in full. A full local sweep in the cloud sandbox is over an hour (one mutation step, `mutate-cbbd-proxy`, took 1,448.7 s; the sweep reached 39 of 184 steps before a worker restart killed it, nothing red). So `.github/workflows/gate-sweep.yml` runs it on a runner: no deploy step, no secret, `contents: read`.

**Why:** the miss it answers is recorded in `docs/CC-CMD-2026-07-16-dead-hours-bypass.md` and Part 3 above: my STAGED claim without a verifier turned the "a staged claim names a verifier that exists and runs" gate red in deploy runs 51364360553 and 51369687709 (the second the /v2/gio push). The tool reproduces it: red at `bbc7d533`, green at current HEAD (run locally with `--only`).

**How it is used:** push the commit to `sweep/<topic>` (the workflow runs on it; the Auto-Merge workflow takes only `claude/**`, so nothing merges and nothing deploys), read the verdict, then push the same commit where it is going. Or dispatch with `commit` set to a SHA already on the remote, and `only` / `skip` as gate-sweep's own regexes. The run's summary prints "LOCAL ran X of Y" and lists the RUNNER-ONLY steps as not run, with reasons (Rule 91).

**Checks (local):** the file parses (workflow-yaml-check 307 files, 0 failing), gate-sweep's own `--self-test` reads it without error (27 of 27), check-push-lands, check-workflow-timeouts, check-no-literal-secret-writes, check-exposed-secrets, check-doc-checks-always-run all pass.

**Rule 90 on the workflow itself (it must fail on purpose):** see the runs recorded below.

**Owner authorization (2026-12-25, chat: "yes, use sweep branches"):** this session may push scratch branches named `sweep/<topic>` to `field-relay-nba` to run `gate-sweep.yml` before a push that a deploy would run. It is an explicit exception to "push to no other branch" and covers `sweep/**` only.

**Rule 90 on the workflow, both ways:** dispatch (control) run 51817814274 at main `fd1f9004`, `only` = the staged-claim gate: 1 of 184 local steps ran, passed, VERDICT PASS. Dispatch (known red) run 51817824301 at `bbc7d533` (my failing commit; the tool was copied in because that commit predates it): the same gate FAILED, VERDICT FAIL, conclusion `failure`. Push path: a push of HEAD to `sweep/trigger-check` started run 51818079765 with event `push` within seconds, and the Auto-Merge workflow did NOT react (its push trigger is `claude/**`; no run for that branch). I cancelled that run (a full sweep of a commit already being swept by 51817980764).

**Left behind, and why:** the throwaway branch `sweep/trigger-check` is still on the remote. Deleting it failed both ways this sandbox has: `git push --delete` ends with "the remote end hung up unexpectedly" (3 tries) and `DELETE /git/refs/heads/...` through the API answers 403 "Write access to this GitHub API path is not permitted through this proxy". I did not look for another route. It is harmless (a push trigger fires only on a new push, the Auto-Merge sweep reads only `claude/**`), and the owner can delete it in the GitHub branch list. Later scratch branches should carry a name that says what they are for; the proxy will keep refusing their deletion.

**First full sweep on a runner (run 51817980764, main `fd1f9004`, 16:56:06 to 17:42:41 UTC = 46 min 35 s):** LOCAL ran 184 of 184, passed 183, FAILED 1, advisory-failed 0, timed out 0, not reached 0; RUNNER-ONLY 54 not run (secrets 3, deploys 1, post-deploy 34, after-job 16); VERDICT FAIL. The one red, `deploy#67 No absence-collapse site appears beyond the baseline`, was a FALSE red caused by this workflow: `scripts/absence-collapse-ratchet.sh` refuses a checkout directory not named `field-relay-nba` ("checkout dir must be named field-relay-nba, got subject"), and the workflow checked the subject out as `subject`. Not a finding about the repository and not another session's. Fixed in the workflow (the subject is checked out as `field-relay-nba`); the other 183 steps are a clean baseline of main on a runner. Fix proof: below.
**Fix proof (after commit `f984bbf4`):** run 51824407282 (`only` = absence-collapse): `deploy#67` PASS in 40.0 s (it includes the ratchet's own mutation), LOCAL ran 1 of 184, VERDICT PASS. Run 51824415405 (known-red subject `bbc7d533`, staged-claim gate): FAIL, VERDICT FAIL, as before the rename. So main at `fd1f9004` is 183 of 184 in one full run plus the 184th in the re-run: 184 of 184 across two runs, and not one single green sweep, which has not yet been run end to end after the rename (46 minutes of runner time; the next push to `sweep/**` or a dispatch with nothing set will be that run).
**Unbroken full sweep after the rename (run 51841091194, main `f2787c9c`, full history 9,872 commits, 20:07:21 to 20:50:31 UTC = 43 min 10 s):** LOCAL ran 184 of 184, passed 184, FAILED 0, advisory-failed 0, timed out 0, not selected 0, not reached 0; RUNNER-ONLY 54 not run (secrets 3, deploys 1, post-deploy 34, after-job 16); VERDICT PASS. The workflow now has what it was built for: a green, whole, unbroken sweep of main's local gates on a runner, without a deploy, a secret or a write token. What it does not say: the 54 runner-only steps (everything that needs a secret, the deploy, and everything after it) were not run and are not part of the verdict.
