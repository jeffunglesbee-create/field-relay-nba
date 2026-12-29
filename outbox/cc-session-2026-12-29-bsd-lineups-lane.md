# Session 2026-12-29: lineups.json, the hourly cron lane (task 2)

**Owner:** "When does the next batch of 900 run? Please get this done within the next 3 hours." (2026-12-29, after the order of 2026-12-28: "Ideally, the runner first and the hourly finalize cron as an ongoing item".)
**CC-CMD:** `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`, task 2 (BUILD-ON-A: added to it, no new CC-CMD).
**Head at start:** `fb86b8f4` (origin/main at `da3e0c45`). **Branch:** commits go to `main` and to the session branch.

## 1. The answer to the question

There is no next batch of 900. The runner finished: the scheduled run `52470950014` (cron `20 0 * * *`, created 2026-12-29T07:13:49Z, 6 h 54 min after its slot) asked **775 of 775** matches to ask, wrote 775, verified **775 of 775** written keys present at the size sent, refused 0, transient 0, no stop. All 775 answers were HTTP 200, BSD sent no rate-limit header (0 of 775), BSD median 195 ms (max 4,966), R2 PUT median 578 ms (max 1,641), 5,053,293 bytes. It committed `outbox/bsd-lineups-backfill-complete.json` at 07:28:34Z: incidents 1,784, `lineups.json` held 1,774, given up 0, too fresh 10, to ask 0. Read from `git show origin/main:outbox/bsd-lineups-backfill-latest.json`, then re-read from the relay's own listing (section 2, P2). The 2026-12-30 wake of this session (trigger `trig_01CS8QYnxC8gnY8NLfLt66F1`) had nothing left to wait for and was deleted.

What still runs on the schedule: the runner keeps its daily trigger and takes whatever settles after it, at no more than 900 asks (it asked 0 left over). Its start time is not promised: this run started about 7 hours after the slot.

## 2. Rule 100: premises, each with the one command that tried to refute it

`node outbox/bsd-lineups-lane-premises-2026-12-29.mjs` (output `.out`, RESULT PASS; reads the relay's `GET /bsd/r2/list`, 1,000 keys a page, and prints every denominator, Rule 91).

| premise | what would refute it | result |
|---|---|---|
| P1. Writing `lineups.json` does not move another key's `uploaded` (the settle rule and the runner's order read `incidents.json`'s) | an `incidents.json`, `stats.json` or other key with an `uploaded` time inside the runner's 07:13 to 07:29 UTC write window | 775 of 1,774 `lineups.json` keys were written in the window; **0 of 5,659** other keys have a time in it. Held. |
| P2. After the runner every prefix holds `lineups.json` for at least 95% of its `incidents.json` keys (the CC-CMD's done condition 1, read before the lane exists) | any prefix below 95% | **12 of 12** prefixes with incidents; the lowest is ligue1 at 97.6% (123 of 126). Held. |
| P3. The listing is complete | a page whose `truncated` was not followed | 7,433 keys in 10 pages, every page followed to `truncated=false`. Held. |
| P4. `bucket.list` with `include: ['customMetadata']` returns pages as large as the plain list, so the lane's listing costs the same pages | Cloudflare's reference for `R2ListOptions` (searched 2026-12-29) | REFUTED as stated: with `include` a page "may return fewer than `limit`". The lane (and the existing `pendingMatches`) follow `truncated` and never compare a page's length with the limit; row "the store is read to its last page" pins it (three keys a page), mutant "only the first page of the store is read by the lane". |
| P5. No object under `bsd/` already holds a try count the lane could use | `grep -n tries src/bsd-finalize.js` | `tries` is custom metadata of a NOT-final `incidents.json` only (`delete meta.tries` when it is finalized), and it counts the full-time pass's asks. Held: the lane needs its own. |

## 3. What was built

- `src/bsd-lineups.js` (new): the rules the Worker's lane and the runner share, moved verbatim out of `scripts/bsd-lineups-backfill-lib.mjs`: `SETTLE_MS`, `MAX_TRIES` (3), `MIN_STARTERS`, `idOfKey`, `lineupsKey`, `todoFrom`, `acceptLineups`, `classifyStatus`, `addTry`. It lives under `src/` because a change there redeploys the Worker; in `scripts/` it would reach the runner and leave the Worker on the old rule (CC-CMD item 10). The lib re-exports them, so the runner and its 110-assertion check import what they imported.
- `captureLineups` in `src/bsd-finalize.js` (a separate pass with its own listing and its own `try`/`catch`; the full-time pass is untouched): at most `LANE_PER_RUN = 10` matches whose `incidents.json` carries `final: 'true'`, that have no `lineups.json`, whose `incidents.json` was written at least an hour ago, oldest first; one `GET /api/v2/events/<id>/lineups/` each; accepted only by `acceptLineups` (`confirmed`, the asked event, at least 11 starters a side); BSD's body stored byte for byte with custom metadata `{type: 'lineups', captured, lineup_status, bsd_updated_at, source: 'finalize'}` (the runner's objects carry none, so `source` tells them apart); a 401, 402, 403 or 429 ends the pass.
- **Tries.** A refusal (not confirmed, thin, wrong event, a 4xx about the match) is a try, three and the match is left alone; they live in ONE object, `ledgers/bsd-lineups-lane.json`, outside `bsd/` so no match's keys change, and `incidents.json` is never rewritten (a rewrite resets the `uploaded` time the settle rule reads). An answer that is not an answer (a 5xx, a timeout, a thrown request) is NOT a try: it holds the match back six hours (`last`), so one broken match cannot sit at the head of the queue, and three in a row end the pass and record nothing about them (a BSD outage must not spend the tries of matches it never answered). A ledger that exists and does not parse stops the pass and is left as it was.
- The cron: `src/index.js`, the `30 * * * *` handler, a second `ctx.waitUntil` beside the full-time pass. No cron frequency, binding or route changed.
- `scripts/mutate-backfill-bsd-lineups.mjs` follows the move: an anchor is found in the lib or in the module and must occur exactly once across both; the copies keep the `scripts/` and `src/` layout; a comment-only change to the module is a control.

## 4. Checked

| what | result |
|---|---|
| `node scripts/check-bsd-finalize.mjs` | 33 of 33 cases: the original 14 plus 19 for the lane (bytes verbatim with CRLF and a non-ASCII name; the capture facts; not final / has lineups / inside its settle hour not asked; oldest first and the cap; predicted, wrong event, thin and 404 refused and counted; the six-hour gate; three tries and given up; an accepted sheet clears earlier refusals; 401/402/403/429 end the pass; a 502 is not a try; a thrown request; a streak of three records nothing; an answer between ends the streak; a corrupt ledger; paging; a failed write; the Worker's half-hour cron runs the lane and the five-minute one does not) |
| `node scripts/check-bsd-finalize.mjs --mutate` | **36 of 36** breaks caught (12 existing, 24 new). The first run caught 35: "a corrupt ledger is replaced" survived, because the broken copy threw inside `todoFrom` and the row asserted only fields that the exception left the same; the row now also asserts `error === null`, and the break turns it red |
| `node scripts/check-backfill-bsd-lineups.mjs` / `-run.mjs` | 110 assertions; 116 assertions in 47 scenarios |
| `node scripts/mutate-backfill-bsd-lineups.mjs` | **135 of 135** caught after the move, controls ok (8 min 21 s with other work running) |
| `node scripts/check-bsd-lineups-backfill-workflow.mjs` | wired as designed |

## 5. Verified, and what is not

- NOT verified here: a lane pass against the real BSD and the real R2. That is the first `30 * * * *` tick after the deploy; section 6 is filled from it.
- Not modelled: BSD's behaviour for a match whose `final` flag is set while it is in extra time (BSD writes FT at 90 minutes before extra time too, so a `final` copy can still be in play; the settle hour is the same rule the full-time pass uses). A sheet is `confirmed` before kickoff and does not change in play, so the risk is a late substitution list, not a wrong starter.
- Known limit, by design (CC-CMD task 2): a match whose `incidents.json` never becomes `final` (the full-time pass gave up at 8 tries) is not asked by the lane. The runner, kept as the repair tool, asks every settled match whether or not it is final.

## 6. Live probe

**Deploy.** Commit `e44e59c3` (the lane `2cd5cf9b` merged with origin/main), pushed to `main` at 10:29Z after a local gate sweep of the same tree (`node scripts/gate-sweep.mjs --run --workflow deploy.yml --no-runner`: LOCAL ran 194 of 194, passed 194, FAILED 0; 54 runner-only steps not run there). Deploy run `52501234776` completed success at 11:04:57Z; Repo guards run `52501234785` completed success. `GET /deploy/verify` at 11:06:27Z answered `"deployed":"e44e59c"`, `"runId":52501234776` (its `match:false` is only that `main`'s head, `c14685e`, is a workflow-written outbox commit ahead of the deployed one).

**Before.** `node outbox/bsd-lineups-lane-live-probe-2026-12-29.mjs 2026-12-29T09:00:00Z` at 10:07Z (pre-deploy, a baseline for the check itself): 12 of 12 prefixes at or above 97.6%, **10 of 1,784 matches held `incidents.json` and no `lineups.json`**, all 10 older than 2 hours (their `incidents.json` was written 06:30Z, inside the runner's settle hour), 0 written since 09:00Z, `RESULT FAIL`. The ten, from the listing at 11:07Z: bundesliga/213731, bundesliga/213734, epl/209621, laliga/213622, laliga/213628, ligue1/210513, ligue1/210515, ligue1/210516, seriea/210153, seriea/210154.

**After, the first `30 * * * *` pass on the new code (11:30Z).** `node outbox/bsd-lineups-lane-live-probe-2026-12-29.mjs 2026-12-29T11:04:57Z` at 11:31:31Z, committed with its output as `outbox/bsd-lineups-lane-live-probe-2026-12-29.out`:

```
checked 12 of 12 prefixes holding incidents.json; 0 below 95%
matches with incidents.json and no lineups.json: 0 of 1784 (0 older than 2 hours)
lineups.json written after 2026-12-29T11:04:57Z: 10 of 1784  e.g. bundesliga/213731@11:30:12 bundesliga/213734@11:30:10 epl/209621@11:30:11 laliga/213622@11:30:09 laliga/213628@11:30:12
RESULT PASS: coverage held on 12 prefixes; written-since-deploy 10; missing-and-old 0
```

The ten keys written between 11:30:09 and 11:30:12 are exactly the ten that were missing, and the lane's per-run cap is 10 (`LANE_PER_RUN`). Read back through `GET /bsd/r2/read` (`outbox/bsd-lineups-lane-readback-2026-12-29.out`): **10 of 10 answered HTTP 200 with a 5,827 to 7,490 byte body holding `event_id, lineup_status, beta, lineups`**. The fleet now holds a `lineups.json` for 1,784 of 1,784 matches that hold an `incidents.json`.

**What this proves, and what it does not.** The lane ran on the hourly cron without a dispatch, found the matches the runner had left inside the settle hour, fetched their lineups from BSD and stored them. It does not prove the 48-hour condition (done condition 1 is the same listing at 2026-12-31 ~11:30Z; the check script and its output are the artifact), the ledger's retry path for a match BSD never serves (covered by `check-bsd-finalize.mjs` rows and mutants, no live case yet) or the `[BSD-LINEUPS]` log lines (a Worker log is not readable from here). The listing shows no `customMetadata`, so `source: 'finalize'` on these ten objects is inferred from the write window, not read.
