# Session 2026-12-28: lineups.json, the runner first

**Owner:** "Ideally, the runner first and the hourly finalize cron as an ongoing item. Calculate that before building."
**CC-CMD:** `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md` (BUILD-ON-A: the order, the numbers and the changed design were added to it, no new CC-CMD).
**Head at start:** `3e6f9454`. **Branch:** commits go to `main` and to the session branch.

## 1. What was asked and what was answered first

Before the order, the owner asked how long BSD serves a lineup and when it should be saved. The answer was probed, not recalled:

- `outbox/bsd-lineups-retention-probe-2026-12-28.mjs` (`.out`, RESULT PASS): the oldest and the middle finalized match of each of the 14 archive labels, 28 BSD calls through the relay. 28 of 28 were `confirmed` with 22 starters, down to 2026-05-05 (237 days). That is a lower bound: no archive match is older.
- `outbox/bsd-lineups-refresh-compare-2026-12-28.mjs` (`.out`, 3 of 3 pairs read): a confirmed sheet held on 2026-12-27 and one held on 2026-10-11 are both identical today apart from `updated_at`; the predicted sheet held on 2026-10-11 (event 220230) shares 8 of 11 away starters with the confirmed sheet BSD serves now. Two confirmed pairs are not a rate.
- Not known: how long BSD will keep serving past 237 days.

## 2. The calculation (before any build)

`outbox/bsd-lineups-runner-plan-calc-2026-12-28.mjs`, output `.out`, RESULT PASS, six checks (the seventh, "the three capped consumers plus a chunk use under half the day", is removed: it compared two constants and could not fail; the allowance is a floor, see section 3). Coverage line from the output: 7 list pages (every key under `bsd/`), 14 archive labels, 12 latency calls, 3 wc26 sheets. The numbers are in the CC-CMD's section "The owner's order of 2026-12-28". The three things it could not read, said in its own output: the relay's total daily BSD calls (BSD sends no rate-limit header), the runner's own latency to BSD, the R2 PUT time. This account's R2 usage was not read.

Premises tried against a command (Rule 100):

| Premise | The command | Result |
|---|---|---|
| the Cloudflare token can write the bucket | `gh api .../workflows/nfl-player-stats.yml/runs`: the job that PUTs to `field-relay-data` with `CLOUDFLARE_API_TOKEN` | success on 2026-12-10, 12-16, 12-23; `wrangler.toml` `FIELD_DATA` is `field-relay-data` |
| the REST object PUT can set custom metadata | Cloudflare docs search, 2026-12-28 | documents none: no metadata on the runner's objects, and the reader needs only `uploaded` (`src/gio-r2-depth.js:587`) |
| a runner can read the relay's `final` flag | `GET /bsd/r2/list` | it returns `key`, `size`, `uploaded` only; so the runner does not use `final` and goes by the same one-hour settle rule as `finalize` |
| the relay can tell a refusal from a failure | read `src/index.js` lineups route | a BSD error becomes HTTP 502 with `upstreamStatus`; the runner calls BSD directly and reads the status itself |
| the Worker can hold the cron lane | Cloudflare docs | 10,000 subrequests an invocation on Paid; the lane adds at most 10 |
| a BSD secret exists for runners | `bsd-lineups-probe.yml` uses `secrets.BSD_API_TOKEN` | the list of secrets is not readable from the sandbox (`gh api .../actions/secrets` is refused); the pilot run is the test |

## 3. The adversarial review, and what it changed

A workflow (`wf_a6fef775-08b`: three reviewers, a skeptic) was run on the first build before anything was committed. **18 findings of medium or higher; the skeptic refuted none.** Each is fixed in code, or the claim it hit is reworded:

| Finding | What it was | Resolution |
|---|---|---|
| B1, W2, W4, P2, P3 | the ledger was permanent; 13 of 16 answer kinds were ledgered for ever; a bad stretch of BSD answers could ledger all 1,774 and print COMPLETE with 0 captured | the ledger is a try count, `MAX_TRIES = 3`; a try counts only after the run has proved the pipe works; a streak of 5 failures asks a control, 50 refusals stop the run, a stopped run counts nothing it had not proved; the marker needs at least one lineup held |
| B2, W1 | head-of-line stall: five persistently failing oldest matches would stop every daily run for ever | the control (newest unasked, else a held match) and per-match tries |
| B3, W3, P6 | the marker was written with work remaining or after a failed verify, and it disabled later scheduled runs | `isComplete` in the lib; the marker is written once and does not stop the runner |
| B4 | a thin or malformed sheet was accepted and frozen | at least 11 objects a side, `thin:`/`side_malformed:` refusals |
| B8 | a BOM or invalid UTF-8 was not byte-faithful | bytes PUT verbatim; invalid UTF-8 refused as `not_utf8` |
| B6, B7, W6 | the report contradicted itself when the second listing failed; files written only at exit; a killed run lost its ledger; the commit job printed the previous run's coverage | partial flush every 25 asks and on SIGTERM/SIGINT, "NOT VERIFIED" wording, the commit job reads only this run's artifact |
| B9 | `DRY_RUN` failed open; a corrupt ledger was silently replaced | `DRY_RUN` must be `true` or `false`; a corrupt ledger stops the run |
| W5, P4 | scheduled runs start hours late, so "00:20 UTC, no match in play" and the 01:30 wake were false premises | no hour is promised; the settle rule is the protection; the wake is 2026-12-30 12:00 UTC |
| W7 | no test of the runner's control flow; the repo's workflow check caught 0 of 15 semantic breaks of the workflow | `scripts/check-backfill-bsd-lineups-run.mjs` (fake servers), 45 runner mutants, and `scripts/check-bsd-lineups-backfill-workflow.mjs` (40 of 40 breaks caught) |
| P1 | "26.4% of the day" was a floor: the code has uncapped BSD call sites, and the check's PASS compared two constants | the claim is removed and replaced by "no share is claimed"; the vacuous assertion is deleted |
| P5 | the "pilot of 100 first" was not wired | the gate job reads the committed report: 100 until a clean run on main has written, then 900 |
| P7 | the cron-lane plan misfit `src/bsd-finalize.js` | CC-CMD task 2 rewritten against what the file does |
| B5 | oldest-first order is by incidents.json write time, and 515 of 1,774 carry a finalize rewrite time | measured here (CC-CMD item 1): first 900 span 2026-06-25 to 2026-10-17; the 515 sit last |
| P9, P10 | "27 of 28 read 2026-12-28" | corrected to 26 of 28 (counted from the probe's rows) |
| P11 | `bsd-club-capture-read.mjs` would have counted a new `lineups.json` as a fresh capture | fixed with a self-test row and a mutant (13 of 13 caught) |
| (found by the sweep, not the review) | the absence-collapse ratchet (`guards#72`) failed on two new lines with a default-to-zero beside an external read (a count of arrivals in the calc script, a cursor in the harness's fake relay). Not baselined: both were rewritten as explicit handling of the missing case | `bash scripts/absence-collapse-ratchet.sh` now `ratchet OK` |
| (found by re-running the calc) | the calc's 3x-stress check failed on one of five runs (relay-path median 550 ms against 184 to 423 on the others) | kept as evidence, margin unchanged: `outbox/bsd-lineups-runner-plan-calc-2026-12-28-run2-FAIL.out`; the runner's path has no relay hop and the pilot measures it |
| P12 | the Cloudflare REST limit (1,200 requests per 5 minutes per account) was not in the calculation | the runner's loop is sequential, 2 to 3 requests a second at most; not a constraint, stated |

A claim I made from the review's numbers, not re-run: 126 of 1,858 archived matches since 2026-07-01 kicked off in the 2.5 hours before 00:20 UTC (the review's count). The late-start claim I did re-measure, on a different workflow: 57 of 57 scheduled runs of `drive-upload-outbox.yml` (slot 07:00 UTC) were created 85 to 1,019 minutes late, median 509.

## 4. Built (as it stands after the review)

- `scripts/bsd-lineups-backfill-lib.mjs`: the rules, pure. `scripts/check-backfill-bsd-lineups.mjs`: 110 assertions (94 after the review, 16 for the per-status tallies), bodies are real BSD documents from this repo's fixtures, listings hand-derived.
- `scripts/backfill-bsd-lineups.mjs`: the runner. `scripts/check-backfill-bsd-lineups-run.mjs`: 116 assertions in 47 scenarios (105 in 45 after the review) against fake relay, BSD and Cloudflare servers on 127.0.0.1 (about 6 seconds).
- `scripts/mutate-backfill-bsd-lineups.mjs`: **135 of 135 caught** (81 in the rules, 54 in the runner; 113 of 113 after the review), controls pass, anchors unique and applied. Two earlier runs exited 2 on harness defects (an unparseable mutant; wrong backslash escapes in a regex anchor), and one mutant (`isComplete: an empty listing is complete`) was NOT CAUGHT because its condition was redundant with another; the redundant condition was removed with its mutant.
- `scripts/check-bsd-lineups-backfill-workflow.mjs`: the workflow's wiring read as a parsed workflow, 40 of 40 breaks caught. Three rules the first breaks slipped past (the gate's read of the last report, the 1 MB bound, the JSON parse) were strengthened until each was caught.
- `.github/workflows/bsd-lineups-backfill.yml` (gate, verify, backfill, commit) and a step in `guards.yml` for the three checks.
- `scripts/bsd-club-capture-read.mjs`: ignores `lineups.json` uploads when it judges "captured since T" (P11).
- Local guards on all of it: `workflow-yaml-check`, `check-workflow-timeouts`, `check-workflow-if-eval`, `check-no-bdl`, `check-no-literal-secret-writes`, `cc-cmd-status-check`, `check-doc-citations`, `check-closeout-session-doc`, `check-handoff-current`, `gate-sweep --self-test` (see section 6 for the final run).

## 5. Not done, with the unblock criterion

- **Task 2, the cron lane** (`src/bsd-finalize.js`): waits for `outbox/bsd-lineups-backfill-complete.json` on `main`. Check: `git ls-tree origin/main outbox/bsd-lineups-backfill-complete.json`. A wake is scheduled for 2026-12-30 12:00 UTC.
- **Task 3, the reader** (`/v2/gio/player`, actor memory): after task 2 is deployed.
- **Task 4, retire the schedule**: after the lane has run 48 hours.
- `scripts/check-backfill-registry-coverage.mjs` answered "unauthorized" in this sandbox (it needs a runner secret); it is about the Odds API sport keys and does not read the new files.
- Unknown, and recorded as such: the relay's total daily BSD calls (and whether it already exceeds 7,500), the runner's own latency to BSD, the R2 write time, this account's R2 usage, how many finished matches BSD refuses as not confirmed, whether BSD ever sends a BOM or invalid UTF-8.

## 6. Run record

### Pilot, 2026-12-28, run 52378941353 (workflow_dispatch, `dry_run=false`, `max_calls=100`), conclusion success

All four jobs green (gate, verify including the mutation harness, backfill, commit), 9 minutes 33 seconds end to end. The report is committed as `outbox/bsd-lineups-backfill-latest.json`; its `coverageLine`:

`RUN: asked 100 of 1774 to ask (cap 100); wrote 100; refused 0; transient 0; verified 100 of 100 written keys present at the size sent; 1674 still to ask; given up 0`

| Measure | Value |
|---|---|
| `stoppedBecause`, `partial`, `controlAsked`, `givenUp` | null, false, null, {} |
| BSD latency from the runner (direct, no relay hop) | median 276 ms, max 1,020 ms |
| R2 PUT through the Cloudflare REST API | median 558 ms, max 1,295 ms |
| BSD rate-limit headers | none (`rateLimitHeaders` is `{}`): BSD sends none to this token |
| sheets with a starter count other than 22 | 0 of 100 |
| bytes written | 665,019 |
| per match, all in | about 0.98 s (276 + 558 + 150 spacing): 900 asks about 15 min, the 1,674 left about 27 min |

Read back through the relay after the run (`GET /bsd/r2/list?prefix=bsd/`, 5,404 keys in 7 pages): 100 `lineups.json` keys (wc26 49, mls 21, europa 15, ucl 15) and 1,784 `incidents.json`; three keys read through `/bsd/r2/read` (`bsd/europa/210785`, `bsd/ucl/216515`, `bsd/wc26/8390`) were each `confirmed`, 11 + 11 starters, accepted by `acceptLineups`, listed size equal to the bytes read. Checked 3 of 100 by content; all 100 by presence and size (the runner's own verification).

What this answers, and what it does not: the Cloudflare token can write the bucket, the secrets reach the job, BSD served 100 of 100 as `confirmed` (the question of how many finished matches BSD refuses is not yet answered beyond these 100), and no stop fired. It does not tell the day's total BSD use: the pilot spent 100 calls and BSD sent no header.

The gate now reads `mode run, not partial, no stop, written 100` and gives the scheduled runs 900. At 900 a day the 1,674 left are two scheduled runs; the scheduled runs start hours after 00:20 UTC, so the marker should land on 2026-12-30 and the wake is 12:00 UTC that day.

### Second run, 2026-12-28, run 52383926860 (workflow_dispatch, `dry_run=false`, `max_calls=900`, on the owner's "Dispatch 900 now"), conclusion success

Jobs: gate 7 s, verify 4 min 53 s (including the mutation harness), backfill 16 min 19 s, commit 14 s. The report is committed as `outbox/bsd-lineups-backfill-latest.json` (run start 21:02:07Z); its `coverageLine`:

`RUN: asked 900 of 1674 to ask (cap 900); wrote 899; refused 0; transient 1; verified 899 of 899 written keys present at the size sent; 775 still to ask; given up 0`

| Measure | Value |
|---|---|
| `stoppedBecause`, `partial`, `controlAsked`, `givenUp` | null, false, null, {} |
| BSD latency from the runner | median 196 ms, max 2,782 ms |
| R2 PUT | median 558 ms in the pilot; 613 ms here, max 1,669 ms |
| sheets with a starter count other than 22 | 0 of 899 |
| bytes written | 5,777,445 |
| transient | 1: `http_502` for `mls/5185` at 21:04:03Z; it holds one try in `outbox/bsd-lineups-backfill-ledger.json` (`{reason: http_502, tries: 1}`), is still in the 775, and is asked again next run |
| `rateLimitHeaders` | `{"retry-after": "60"}`: the first rate-limit-class header seen from BSD |

**The `retry-after: 60` header, unattributed.** The report merges headers across responses, so it does not say which answer carried it. The pilot's 100 responses, all 200, carried none, and the 2026-10-29 probe (`outbox/bsd-request-budget-latest.json`) found none, so the likely carrier is the one 502; that is an inference, not a read. What is known: the run did not stop (no 401, 402, 403 or 429), the 898 asks after the 502 were answered normally, and the runner does not wait on `retry-after` (a 429 would end the run). What settles it: a run whose report shows the header again, with the status that carried it. That is now built (next section): the runner was changed after the drain's second run, on the owner's "Record per status", and it cannot recover the 2026-12-28 header, which stays unattributed. If the header appears on a 200 the reading above is wrong and the pace needs its own look.

Read back after the run (`GET /bsd/r2/list?prefix=bsd/`, 6,303 keys): **999** `lineups.json` keys, which is 100 + 899, beside 1,784 `incidents.json`; by prefix bundesliga 55, eflchamp 132, epl 70, europa 126, laliga 89, ligue1 63, mls 228, seriea 70, ucl 117, wc26 49. The runner's own second listing found all 899 written keys at the size sent. Three keys read through `/bsd/r2/read` (`bsd/bundesliga/213668`, `bsd/ligue1/210465`, `bsd/wc26/8390`) were `confirmed`, 11 + 11 starters, accepted by the rules, listed size equal to the bytes read. Checked 999 of 999 by presence, 899 of 899 by size, 3 of 999 by content.

**Where the backlog stands:** 775 left to ask plus the matches that settle meanwhile (mean 7.1 a day). The next scheduled run asks up to 900, so it can drain the backlog if nothing stops it; that run starts hours after 00:20 UTC on 2026-12-29 (median 509 minutes on a neighbouring workflow). The marker is written only when nothing is left to ask, so a match that fails again (the 502) keeps it away until it succeeds or is given up at three tries. The wake of 2026-12-30 12:00 UTC stays.

### Change after the second run: rate-limit headers recorded per status (owner: "Record per status")

Why: the 900-call report merged header names across answers, so `retry-after: 60` could not be tied to the one 502. What changed, in `scripts/bsd-lineups-backfill-lib.mjs` (two pure functions) and the runner's one call site:

- `statusCounts`: every BSD answer counted by HTTP status, e.g. `{"200": 899, "502": 1}`. It is the denominator.
- `rateLimitHeaders`: now `{ "<status>": { "<header>": { count, first, last } } }`, so a header on a 502 is not credited to a 200, and a counting-down header shows its trend in `first` and `last`. Values are cut at 120 characters. (The earlier flat shape `{ "retry-after": "60" }` is gone; nothing reads it: the gate reads `mode`, `partial`, `stoppedBecause` and `written`.)
- `rateLimitAnswers`, and the coverage line now ends `; N of M BSD answers carried a rate-limit-class header`, so a header seen once reads as 1 of M and not as a finding about the whole run (Rule 91). A call that got no answer (timeout, network error) is asked but not an answer.

Rule 90 for it: 16 new lib assertions (identity when no header, input not changed, status isolation, first/last, the 120-character cut), two control-flow scenarios (`rate-attribution` reproduces the 2026-12-28 shape: a 502 with `retry-after: 60` among 200s, two 200s with `x-ratelimit-remaining`, and requires the header under 502 only and 3 of 6 answers; `rate-none` requires an empty record and 0 of 4) and one assertion in `timeout` (1 of 2 asks answered); 22 new mutants (13 in the rules, 9 in the runner) and the one whose anchor no longer exists was retired. Result: lib check 110 assertions, control-flow harness 116 in 47 scenarios, **135 of 135 mutants caught**, controls pass, exit 0. Not tested against real BSD: the sandbox cannot reach it, so the first live evidence is the next run's report.

