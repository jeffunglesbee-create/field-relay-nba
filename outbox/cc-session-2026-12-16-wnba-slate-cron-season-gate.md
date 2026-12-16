# CC session 2026-12-16 — the WNBA slate workflow runs May through October only (owner's order)

**Date:** 2026-12-16 · **Repo:** field-relay-nba · **Branch:** main · **CC-CMD:** `docs/CC-CMD-2026-08-09-wnba-failover-via-kv.md` (Addendum 2026-12-16)
**HEAD progression:** `494efff1` (start) → `db1c2ce2` (the schedule) → the commit that carries this file (the records) → one later docs commit with the live read.
**Scope:** `.github/workflows/wnba-slate-to-kv.yml`, its schedule only. No `src/`, no script change, no secrets, no credits.

## 1. What the daily read found

The 20:02Z daily read of 2026-12-16 found the dead-cron watch red: its newest run (49730116399, 05:53Z) reported one decay that is not in the baseline, `wnba-slate-to-kv.yml`, "FAILING 3 CONSECUTIVE RUNS". Four scheduled runs in a row had failed: 12-14 10:51Z (49269329261), 12-15 08:03Z (49493615783), 12-16 03:39Z (49711797650) and 12-16 14:51Z (49824841504). Each prints `source: HTTP 200 text/html` and `FATAL: source did not return JSON (Unexpected token '<', "<!DOCTYPE "...)`. The body that came back starts with the WNBA site's own page (a `wnba-css` stylesheet link under `ak-static.cms.nba.com`). The last success, 12-13 23:18Z (49177914174), got `HTTP 200 text/plain`, adapted 0 games and stored an empty slate.

The workflow and the script have not changed since 2026-10-13 (`17b966d9`), so the cause is the source, not a commit. The CC-CMD for the workflow says "cron every 5 minutes during the WNBA season"; the file ran `*/5 * * * *` all year.

## 2. The decision

The daily read proposed gating the schedule to the season, with admitting the decay in the dead-cron baseline as the alternative. The owner answered: "yes, gate it May through October." That covered the schedule, a record in the CC-CMD, and a push to main. It did not cover the baseline.

Premise checked before building (Rule 100): the season is May through October. The archive (`regular_season_games`, D1 `field-archive`, read-only) holds 263 WNBA rows dated 2026-05-19 to 2026-10-31 (19, 33, 73, 85, 38 and 15 a month) and none outside that range since 2025-01-01. The archive was created on 2026-06-15, so the lack of rows before May says nothing about April.

## 3. What changed

One line and its comment, in commit `db1c2ce2`: `- cron: '*/5 * * * *'` became `- cron: '*/5 * * 5-10 *'` (the month field, UTC: 2026-05-01 00:00Z to 2026-10-31 23:55Z, then from 2027-05-01). Unchanged: `workflow_dispatch` (a manual run is not gated), the job, its steps, the concurrency group, the permissions, the script.

## 4. Evidence (log with the harness source: `outbox/wnba-cron-gate-eval-2026-12-16.log`)

The harness reads the cron out of the workflow file, evaluates it with a small cron evaluator at named UTC instants, and compares the parsed workflow with the one before the change.

| subject | rows passed |
|---|---|
| the workflow before (`494efff1`) | 9 of 14; the five that say it must not fire off season fail |
| the workflow after (`db1c2ce2`) | 14 of 14 |
| nine mutants (gate removed, window opening in April or June, closing in September or running into November, a 10-minute cadence, the range in the day-of-month field, `workflow_dispatch` removed, a job renamed) | 9 of 9 red; each anchor occurred once and was applied |
| nine workflow lints and the watch's own self-test | all exit 0; the self-test prints `160/160` |

The rows cover: it fires on the 5-minute grid at the first and last minute of the window (2026-05-01 00:00Z, 2026-10-31 23:55Z), mid-season, and again at 2027-05-01 00:00Z; it does not fire at 2026-04-30 23:55Z, 2026-11-01 00:00Z, the minutes of the failed runs, 2027-01-15 or 2027-04-30; the months it fires in are exactly May to October; day and hour are not narrowed.

The watch's own two definitions (`uncommented` and `cronFromSource`, read out of `scripts/watch-silently-dead-crons.mjs` and evaluated) still read `*/5 * * 5-10 *` from the edited file, comment lines included.

## 5. Callers (Rule 13)

No script in the repo parses a cron's fields (`git grep` for `parseCron`, `cronFields`, `nextFire` and a `split` on a cron finds none). The dead-cron watch extracts the cron text and, for a workflow with no scheduled run, applies an age grace on `created_at`; this workflow has runs. `src/index.js:4343` says the workflow runs at `*/5` (`60 runs, measured 2026-11-19`): true in season, unchanged by the gate. `docs/CC-CMD-2026-10-14-espn-host-flip.md:154` records that measurement. `scripts/wnba-failover-verify.mjs` and `scripts/check-v2-games-final-word.mjs` use the producer script, not its schedule.

## 6. Coverage (Rule 91) and what is not shown

Evaluated: the cron text, by this harness's own evaluator. Not run: GitHub's scheduler (the first scheduled run is 2027-05-01 at the earliest); the push that carries this is the evidence GitHub accepts the text (an invalid cron would show as a failed run with no jobs), read in the CC-CMD addendum. **Not verified:** that the source serves JSON when the 2027 season opens. The dead-cron watch is the check: a failure in May shows as the same decay.

## 7. What the gate does not fix: the watch keeps the decay in its report until May (Rule 74)

The watch judges a workflow on its last 3 completed scheduled runs, with no age window (`runs?event=schedule&per_page=3&status=completed`, `scripts/watch-silently-dead-crons.mjs:1205`). With no scheduled run from November to April, the four failures stay the last three, so the watch keeps reporting `wnba-slate-to-kv.yml` as new decay, and its run stays red, until the first runs of the 2027 season, unless it is admitted in `docs/dead-cron-baseline.json`.

**Proposed entry, not made (the owner's order covered the schedule, not the baseline):** key `jeffunglesbee-create/field-relay-nba:.github/workflows/wnba-slate-to-kv.yml`; `kind` `dead`; `first_seen` 2026-12-16; `red_since` 2026-12-14; a `note` giving the cause above; `unblocked_by` "the 2027 season's first scheduled runs succeed, or the source serves JSON again"; `review_by` 2027-05-31, so that if the source is still HTML in May the entry fails the run by name.

**Unblock:** the owner says to admit it. **Verify when built:** the next `silently-dead-crons` run prints `carried, already admitted : 1` and `NEW, not in the baseline  : 0` and exits 0.

## 8. Later the same day: the baseline entry (the owner's "yes, add the baseline entry")

The owner answered the question in section 7. Commit `1d4cc032` adds the key `jeffunglesbee-create/field-relay-nba:.github/workflows/wnba-slate-to-kv.yml` to `docs/dead-cron-baseline.json`: kind `dead`, first_seen 2026-12-16, red_since 2026-12-14, a note giving the cause, unblocked_by "the first scheduled runs of the 2027 season succeed (this key then reads stale, remove it), or the source serves JSON again", review_by 2027-05-31, after which the entry fails the run by name.

**Evidence** (log with the harness source: `outbox/dead-cron-baseline-wnba-eval-2026-12-16.log`). The watch's own `ratchetVerdict` and `overdueReviews`, read out of its source, judged the baseline text on the keys of a real run, the watch's own run of 2026-12-16 21:03Z, whose committed log names one key under NEW. The baseline as it was leaves that key unexpected (5 of 11 rows pass); the new one passes 11 of 11. Eight mutants (the repo or the path of the key misspelt, review_by removed, already past, or before the season, unblocked_by removed, the entry removed, a second entry added) are each red. The watch's self-test (160/160) and its mutation harness (109/109) pass.

**Live read of the gate's push (`d8780ee3`):** Workflow YAML Gate 49914929782 succeeded (10 of 10 steps); FIELD Outbox to Drive 49914929846 succeeded and this doc went up as Drive doc `1oy1tu8KIm1lyJpG5zwHf26GQsHIpvIVV`, 6,318 bytes, equal to the repo file; the workflow's state is `active`.

**Live read of the baseline:** a dispatch of `silently-dead-crons.yml` (run 49918079310, head `1d4cc032`) waited in the queue behind other runs from 22:13Z. Its result, and the `Repo guards` runs of both pushes, are recorded in the addendum of `docs/CC-CMD-2026-08-09-wnba-failover-via-kv.md` and in `HANDOFF.md`, not here: editing this file again would upload a further copy. Done condition (Rule 89): the run's committed log prints `carried, already admitted : 1`, `NEW, not in the baseline  : 0` and `reviews overdue           : 0`, and the run exits 0.
