# Session 2026-11-26 — the Carabao Cup is on the BSD club-league endgame capture (owner: "Capture the carabao cup")

**Owner order:** "Capture the carabao cup", the option left open at the end of the EFL Cup join (`outbox/cc-session-2026-11-26-efl-cup-join.md`). Spec: `docs/CC-CMD-2026-08-08-efl-carabao-cup-coverage.md`, "Addendum 2026-11-26" (what the id switches on, cost, STAGED criteria). Branch main, no PR; worked solo.

## Probe before the change (Rule 100)

The one reader of `bsdLeagueId` is `BSD_LEAGUE_ID_TO_SLUG` in `src/index.js`, used by `runBSDClubLeagueEndgameCapture` on the `*/5` cron. It reads `/api/v2/events/live/` (one request, made every tick already) and, for a tracked league's match at minute 80+ (or the not-started fallback 80 to 120 minutes after kickoff), writes momentum, incidents and stats to R2 under `bsd/<slug>/<id>/`: 3 BSD requests per match per tick, at most 27 per match. No CC-CMD held a ruling against adding a league (`docs/CC-CMD-2026-08-02-gate-bsd-club-league-capture.md` gates cadence only). The census reads R2 directory names and counts a call as gradeable only with an `incidents.json` for its event, so no census change is needed; its probe's league-id set gains 40 (informational counts only).

## What was built

| commit | what |
|---|---|
| `12c1785` | `V2_LEAGUES.eflcup.bsdLeagueId` 40 (comment rewritten); `scripts/check-bsd-club-capture-leagues.mjs` cuts the real functions out of `src/index.js` and runs them against a scripted live feed and a recording R2 (12 assertions; failed 8 of 12 against the old registry, passes with the id); `scripts/mutate-bsd-club-capture-leagues.mjs` 17 of 17 caught (the harness takes the nth of a duplicated anchor, because the WC capture function above carries near-identical lines); a deploy gate step |
| docs | Addendum 2026-11-26 in `docs/CC-CMD-2026-08-08-efl-carabao-cup-coverage.md`; pointer in the join CC-CMD's decision 3; this doc; HANDOFF |

Checks run on the change: five census and probe checks (241 + 102 + 96 + 66 assertions, grade-run 126 with `--lab`), the label contract, the reach probe (27), the task0 lib (85), brace balance, doc citations, KV and route provenance, seed coverage, empty-catch baseline (112), the five in-place identity harnesses on a clean tree.

## Verified end to end (Rule 61), and what is not

- **Deploy:** run `45830221347` on `12c1785`, success (including the new gate step); Repo guards runs `45830221393` (`12c1785`) and `45830447374` (`92a9af8`), success.
- **Verified offline on the real code:** the ten-league map with `40: eflcup`; a Cup match at 85' and one on the fallback written under `bsd/eflcup/`; finished, early, untracked and out-of-window matches not; MLS unchanged; 3 requests per captured match, 13 for four plus the live read.
- **STAGED:** a real Cup match captured to R2. Blocked: no Cup match has been live since the id was set; the next round (quarter-finals) is not in this repo's data. Also unverified until then: that BSD's `/events/live/` lists Cup matches at all. Unblocked when a Cup match reaches minute 80; verify with the census dispatch and `a.analysis.r2.eventsPerSlug.eflcup >= 1` (exact commands in the addendum). Follow-up scheduled for 2026-12-19.

## Errors found and fixed, matter-of-fact

- The first mutation run stopped at an anchor that occurs twice (the WC capture function has the same lines); the harness now declares how many times an anchor occurs and which one it mutates.
- An earlier draft of the addendum named a workflow (`probe-bsd-live.yml`) that does not exist; replaced by the command to run, before anything was committed.

## Part 2 — the live proof (2026-12-19)

**Date:** 2026-12-19, from 12:07Z. **Trigger:** the one-shot follow-up armed on 2026-11-26 (`trig_01Qgz5aJmtEydtL2uBSCesCc`), which fired at 12:07:27Z and ended itself. **HEAD at start:** `0f5a0c8b`. **Branch:** main. Docs and outbox only, no `src/**`, so no Worker deploy.

**Result: the staged item is verified.** Four Carabao Cup matches, dated 2026-12-15, 2026-12-16 (two) and 2026-12-17, are captured in R2 under `bsd/eflcup/`, each with `incidents.json` and `stats.json`. The census reads `analysis.r2.eventsPerSlug.eflcup` = 4 and the CC-CMD's own assert (`n>=1`) passes.

### Premises and the one command each (Rule 100)

| premise | command | read |
|---|---|---|
| The archive holds a Cup date after 2026-10-29, so there is something to capture. | `read-archive-label-dates.yml`, `like` = `EFL Cup`, run `50485555694` | 85 rows, last date 2026-12-17, against 81 rows ending 2026-10-29 on 2026-11-27 (`outbox/archive-label-dates-2026-11-27T22-54-51-161Z.json`); the four new rows are 12-15 (1), 12-16 (2), 12-17 (1), all with a `bsd_event_id` |
| The census file read is from this dispatch, not an earlier day's. | compare the dated artifact with `-latest.json`, and its `ts` with the dispatch time | same content; `ts` 12:11:04Z, after the 12:10:33Z dispatch; the step that fails a partial census passed |
| `eventsPerSlug.eflcup` counts Cup events. | list `bsd/eflcup/` in R2 through the relay's public `/bsd/r2/list`, with `bsd/epl/` as the control | 4 events, 8 keys (an `incidents.json` and a `stats.json` each), not truncated; the control lists 149 events, the census's `epl` figure |
| The four archive rows are the four captured events, not four unrelated rows. | compare the rows' `bsd_event_id` values (a read-only D1 `SELECT`) with the R2 directory names, printing counts only | 4 of 4 present, 0 directories without a row |
| BSD's live feed lists Carabao Cup matches (the premise the 2026-11-26 bullet left open). | read where the `bsd/<slug>/<id>` prefix is built | built in `runBSDClubLeagueEndgameCapture` from the `/api/v2/events/live/` read, filtered to the league ids in `BSD_LEAGUE_ID_TO_SLUG`; `eflcup` is 40 at HEAD; four events were written, so the feed listed them |

The label `EFL Cup` is the archive's own label, so a newer date under it is not by itself proof of a league-40 match. The id comparison answers that for these four rows: each id is a directory that the league-40 filter wrote.

### What was run

- 12:09:18Z: dispatched `read-archive-label-dates.yml` on main with `like` = `EFL Cup` (run `50485555694`, success; its artifact is commit `3acc1d2b`).
- 12:10:33Z: dispatched `bsd-next-goal-census.yml` on main (run `50485676607`, success, all eight steps; artifact `outbox/bsd-next-goal-census-2026-12-19T12-11-04-604Z.json` in commit `3eb6a99b`). BSD requests 14 of its cap of 16; 347 of 347 R2 reads parsed; `calls.gradeableBySlug.eflcup` = 2 of 501 gradeable calls.
- Two listings through the relay's public R2 route (`bsd/eflcup/`, `bsd/epl/`), and one read-only D1 `SELECT` of four dates and ids.
- Nothing was written to D1, R2 or KV, there is no `src/**` change, and no BSD request was made outside the census's 14.

### Verified end to end (Rule 61), and what is not

- **Verified:** the capture, from BSD's live feed to R2 to the census to a graded call, on four real Cup matches.
- **Not shown:** the minute each capture ran (the `[BSD-CLUB-ENDGAME]` log lines were not read; the live-status path and the not-started fallback write the same keys); the content of the two files beyond their sizes (3,223 to 5,165 bytes and 12,727 to 18,984 bytes) and the two graded calls; whether four is every Cup match played on those days (it is every archived one: the archive and R2 agree 4 to 4, and no other source was read); the semi-finals and the final, which are not in the archive yet.
- **Waiting:** nothing is waiting on this item. The follow-up was one-shot and has ended; the branch that reschedules it (a last date still at 2026-10-29) did not apply.

### Errors found and fixed, matter-of-fact

- The first identity comparison failed with `ENOENT … undefined/r2list-…`: the scratch path was passed as an argument instead of as an environment variable. The re-run with the variable set printed the counts above; nothing recorded here came from the failed run.
- A `grep` for R2 put sites with `bsd` on the same line printed nothing, because `grep` treats `src/index.js` as binary and the put uses a `prefix` variable. Reading the function (`grep -a`, then the lines) showed the writer. A zero from that grep was the instrument's miss, not the code's.
