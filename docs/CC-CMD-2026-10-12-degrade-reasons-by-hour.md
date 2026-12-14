# Claude Code Command — give the degrade counter an hour, so a cause can be attributed

**Date:** 2026-10-12
**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Type:** B (instrument) — one field added to a counter that already exists
**Status:** PARTIAL 2026-12-13. Task 1 built and deployed 2026-10-30 (`190eb14`, Deploy RELAY Worker run 41088801910: the counter carries `by_hour`; the pairing watch prints it).
Task 2 and done conditions 1 to 3 were READ on 2026-12-13, the first closed day after that deploy with a non-trivial overload count
(2026-12-12: 22 events, 126 credits; section "Task 2 read 2026-12-13"). All three conditions are met. The overlay with that day's workflow runs
does not attribute the overloads; it rules out CI volume and the ESPN core mirror as a common cause. What stays open is the attribution itself, which
needs hour-resolved numbers for the relay's own traffic that nothing records; the same section carries it with its unblock (Rule 74). Filed rather than
deferred, per Rule 87.4, by `docs/CC-CMD-2026-10-11-d1-overload-degrades.md`, which could not attribute
2026-10-11's 155 D1 overloads for want of exactly this.

## Why

`odds:degraded:<date>` holds `{ events, credits, reasons, last }` — a day's
totals and the time of the LAST event. Nothing says when the others happened.

The only timing on file comes from watches that sample the counter, and their
samples are 3 to 7 hours apart because GitHub's scheduled-run delay here is
104–405 minutes. On 2026-10-11 the count was 0 at 09:21Z and 111 at 16:29Z.
Inside that seven hours were four deploys and five archive-scanning probes, and
the counter cannot say whether the overloads clustered around them or spread
evenly through a busy afternoon. Those two readings have different fixes: one
is "stop deploying into the peak", the other is a capacity question.

## Task 1 — add `by_hour`

In `_countDegradeOpen`, beside `reasons`, keep `by_hour`: a map from the UTC
hour (`'00'`–`'23'`) to `{ events, overload }`, where `overload` counts reasons
containing `D1 DB is overloaded`. Twenty-four keys at most, so it cannot grow
past the existing reason cap's order of size, and it rides the same KV write
the counter already makes — **no new write per degrade**.

`/budget/odds` already returns the whole block, so the field reaches every
reader with no route change. `watch-odds-pairing-rate.mjs` prints it under the
closed-day section when present and treats its absence as `not-reported` for
that field only — never as zero (Rule 99).

## Task 2 — the attribution, once a day has it

For the first closed day with a non-trivial overload count, lay `by_hour`
against that day's workflow runs (`gh api .../actions/runs?created=<day>`,
with start and end times) and say which hours carried the overloads and what
ran in them. Record it in this document.

## Stop conditions

- Do not add a write. `by_hour` goes into the object the counter already writes.
- Do not change `DEGRADE_REASON_CAP` or the reason strings — the closed-day
  watch matches on them.
- Do not add a retry, a ceiling change or a cron change. The parent document's
  stop conditions stand.

## Re-verified 2026-10-30 — this document was 18 days old

Every claim above was re-read against `main` before building. Where the document and the code disagree, the code wins.

| the document says | on 2026-10-30 |
|---|---|
| `odds:degraded:<date>` holds `{ events, credits, reasons, last }` | True. Written by `_countDegradeOpen` in `src/budget-helpers.js`, one get and one put. |
| `/budget/odds` already returns the whole block, so no route change | True. The reader passes the parsed object through as `daily.degraded_open`; a new field reaches every reader. |
| the watch "treats its absence as `not-reported` for that field only" | **Stale.** The watch has since gained a block-level `d1OverloadVerdict` that FAILS the run on `not-reported`, `unreadable` and `unattributed`. `by_hour` is therefore a separate verdict (`byHourVerdict`) that prints and never fails: the field did not exist before this change, so every earlier record lacks it. |
| Task 2 uses `gh api .../actions/runs?created=<day>` | **Not available** in the sessions that read this. The run list comes from the Actions API through the GitHub tools. |
| "no new write per degrade" | True, and now asserted: `scripts/check-degrade-by-hour.mjs` requires exactly one put per degrade on the real `chargeOdds` path. |
| "do not change `DEGRADE_REASON_CAP` or the reason strings" | Respected. The parent's stop conditions (no retry, no degrade-closed, no ceiling or cron change) are respected too. |
| nothing else builds `by_hour` | True (grep of `src`, `scripts`, `docs`, `.github`: no hit before this change). |

Two things the document did not know: the VOID window of the CFL experiment (2026-11-08..11-23) names `chargeOdds`,
`reconcileOddsCredit` and the wrappers, not `_countDegradeOpen`, and this landed before it either way; and
`Object.keys` enumerates `'10'..'23'` before `'00'..'09'`, so the watch sorts the hours explicitly.

## Task 1 — built 2026-10-30 (`190eb14`)

- `src/budget-helpers.js`: `bumpHour` (pure, exported) and `D1_OVERLOAD_MARK`; `_countDegradeOpen` takes ONE instant for the day
  key, the hour and `last`, and writes `by_hour` in the object it already wrote. `chargeOdds` and its call site are untouched.
- `scripts/check-degrade-by-hour.mjs`: 27 assertions on the real `chargeOdds` (node:sqlite D1 whose charge batch throws, recording
  KV, pinned clock), including the day boundary, a record from before the field, a failing KV, and mark equality with the watch.
  `scripts/mutate-degrade-by-hour.mjs`: 12 mutations, all caught; the first run found a crash in the check itself (it dereferenced
  `by_hour` unguarded), which is why the harness requires a FAIL line and not just a non-zero exit.
- `scripts/watch-odds-pairing-rate.mjs`: `byHourVerdict` (`none`, `reported`, `partial`, `inconsistent`, `not-reported`,
  `unreadable`) and `byHourLines`; self-test 136/136. A map that covers fewer events than the counter says `partial` with both
  numbers (the day of the deploy), and an absent map prints "this is NOT zero". `scripts/mutate-odds-pairing-rate.mjs`: 46 of 46.

## Done conditions, as of 2026-10-30

1. **Not yet observable.** Needs a closed day that has at least one degrade-open event after the deploy. 2026-10-29 had 5 (all before
   16:05Z, none after) and carries no map: it predates the field. Verify when one exists:
   `GET /budget/odds?date=<day>` then `daily.degraded_open.by_hour` is an object whose per-hour `events` sum to `daily.degraded_open.events`.
2. **Met in the watch's tests, and half-seen live.** It prints the map, prints `not-reported` (not zero) on the real 2026-10-29 record, and
   mutations B1, B2 and B9 turn those red. The `not-reported` half was then observed on a live log: `outbox/odds-pairing-rate-20261030T165531Z.log` (16:55Z on 2026-10-30, after
   the deploy) printed `by hour (UTC) : not-reported — … this is NOT zero` for closed day 2026-10-29. The `reported` and `partial` prints are
   not yet seen live, for the reason in 1.
3. **Not met.** Needs 1, then the day's `by_hour` laid against that day's workflow runs. A wake reads the newest closed pairing-watch log
   daily until one has events after the deploy.

## Done conditions (as filed 2026-10-12)

1. A closed day's `/budget/odds?date=` carries `daily.degraded_open.by_hour`.
2. The pairing watch prints it, and a mutation that drops it reads as
   `not-reported`, not as zero.
3. One day's overloads laid against that day's runs, in this document, with the
   hours named.

## Data points

- **2026-10-29:** 5 degrade-opens, 30 credits, all `charge: D1_ERROR: D1 DB is overloaded. Requests queued for too long.`, last at
  16:04:03Z, none after (`GET /budget/odds?date=2026-10-29` read 2026-10-30T12:01Z; 18:34Z on the day read the same 5). Read as
  10 path events against the watch's budget of 13 (a one-batch overload counts 2): `within`. The hour of each is unknown; this is the figure `by_hour` would split. Recorded in
  `docs/CC-CMD-2026-09-16-odds-spend-attribution.md`, "Task 3 live day 1".
- **2026-10-30 (the first closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-10-30` read 2026-10-31T18:49Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 916, `source` d1, `refusals []`. The pairing watch agrees: `outbox/odds-pairing-rate-20261031T155616Z.log` (run on 2026-10-31 15:56Z, committed `a7a70d1`) prints `degraded_open : none` for closed day 2026-10-30. So done conditions 1 and 3 still have nothing to observe (there is no hour to attribute), and the `reported` and `partial` prints of condition 2 are still unseen live; its log printed no `by hour` block because there were no events to split. Status stays PARTIAL. The wake is re-armed for 2026-11-01T18:00Z to read closed day 2026-10-31, and re-arms daily until a closed day has events, stopping 2026-11-08 (the CFL VOID window, unrelated), when the owner is told.
- **2026-10-31 (the second closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-10-31` read 2026-11-01T18:00Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 1018, `source` d1, `refusals []`. The pairing watch agrees: `outbox/odds-pairing-rate-20261101T165831Z.log` (run on 2026-11-01 16:58Z) prints `degraded_open : none` and `D1 overloads : 0` for closed day 2026-10-31. Done conditions 1 to 3 still have nothing to observe; the wake re-arms for 2026-11-02 18:00Z (`trig_0161cHqx3qRLq7hs7T1bWx5P`).
- **2026-11-01 (the third closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-11-01` read 2026-11-02T18:02Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 760, `source` d1, `refusals []`. The pairing watch's log for this day does not exist yet: its run for 2026-11-02 had not fired at 18:03Z (the newest committed log, `outbox/odds-pairing-rate-20261101T165831Z.log`, names closed day 2026-10-31); it will be read with the next closed day. Done conditions 1 to 3 still have nothing to observe; the wake re-arms for 2026-11-03 18:00Z (`trig_0161cHqx3qRLq7hs7T1bWx5P`).
- **2026-11-02 (the fourth closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-11-02` read 2026-11-03T18:01Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 339, `source` d1, `refusals []`. The pairing watch's log for closed day 2026-11-01, missing at the last read, now exists: `outbox/odds-pairing-rate-20261102T203636Z.log` (run on 2026-11-02 at 20:36Z, late against the usual 16:00Z to 17:00Z) prints `degraded_open : none`, `all degrade events : 0` and no `by hour` block, as there were no events to split. Its run for closed day 2026-11-02 had not produced a log at 18:02Z (the newest committed log still names 2026-11-01); it will be read with the next closed day. Done conditions 1 to 3 still have nothing to observe; the wake re-arms for 2026-11-04 18:00Z (`trig_0161cHqx3qRLq7hs7T1bWx5P`).
- **2026-11-03 (the fifth closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-11-03` read 2026-11-04T18:01Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 192, `source` d1, `refusals []`. The pairing watch's log for closed day 2026-11-02, missing at the last read, now exists: `outbox/odds-pairing-rate-20261103T181215Z.log` (run on 2026-11-03 at 18:12Z, late against the usual 16:00Z to 17:00Z) prints `degraded_open : none`, `all degrade events : 0`, `refusals, closed day 2026-11-02 : none` and no `by hour` block, as there were no events to split. Its run for closed day 2026-11-03 had not produced a log at 18:02Z (the newest committed log still names 2026-11-02); it will be read with the next closed day. Done conditions 1 to 3 still have nothing to observe; the wake re-arms for 2026-11-05 18:00Z (`trig_0161cHqx3qRLq7hs7T1bWx5P`).
- **2026-11-04 (the sixth closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-11-04` read 2026-11-05T18:06Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 111, `source` d1, `refusals []`. The pairing watch's log for closed day 2026-11-03, missing at the last read, exists: `outbox/odds-pairing-rate-20261104T182320Z.log` (run on 2026-11-04 at 18:23Z, late against the usual 16:00Z to 17:00Z) prints `degraded_open : none`, `all degrade events : 0`, `refusals, closed day 2026-11-03 : none` and no `by hour` block, as there were no events to split. The log for closed day 2026-11-04 had not appeared at 18:06Z; it did at 18:27Z: `outbox/odds-pairing-rate-20261105T182746Z.log` (run 2026-11-05 at 18:27Z) prints `degraded_open : none`, `all degrade events : 0`, `refusals, closed day 2026-11-04 : none` and no `by hour` block, as there were no events to split. Done conditions 1 to 3 still have nothing to observe; the wake re-arms for 2026-11-06 18:00Z (`trig_0161cHqx3qRLq7hs7T1bWx5P`).
- **2026-11-05 (the seventh closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-11-05` read 2026-11-06T18:02Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 267, `source` d1, `refusals []`. The pairing watch's log for closed day 2026-11-05 exists and was on time: `outbox/odds-pairing-rate-20261106T174706Z.log` (run on 2026-11-06 at 17:47Z) prints `degraded_open : none`, `all degrade events : 0`, `refusals, closed day 2026-11-05 : none` and no `by hour` block, as there were no events to split. Done conditions 1 to 3 still have nothing to observe; the wake re-arms for 2026-11-07 18:00Z (`trig_0161cHqx3qRLq7hs7T1bWx5P`), after which it stops (2026-11-08 is the CFL VOID window, unrelated).
- **2026-11-06 (the eighth closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-11-06` read 2026-11-07T18:01Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 282, `source` d1, `refusals []`. The pairing watch's log for closed day 2026-11-06 exists and was on time: `outbox/odds-pairing-rate-20261107T164301Z.log` (run on 2026-11-07 at 16:43Z) prints `degraded_open : none`, `all degrade events : 0`, `refusals, closed day 2026-11-06 : none` and no `by hour` block, as there were no events to split. Done conditions 1 to 3 still have nothing to observe; the wake re-arms for 2026-11-08 18:00Z (`trig_0161cHqx3qRLq7hs7T1bWx5P`), where it stops re-arming: 2026-11-08 is the CFL VOID window, unrelated, and the user is told then.
- **2026-11-07 (the ninth closed day after the `by_hour` deploy):** no degrade events. `GET /budget/odds?date=2026-11-07` read 2026-11-08T18:02Z: `daily.degraded_open` is `{"events":0,"credits":0,"last":null}`, `used` 1056 (the CFL Saturday; `by_site` sums to 1056, `unaccounted` 0), `source` d1, `refusals []`. The pairing watch's log for closed day 2026-11-07 exists and was on time: `outbox/odds-pairing-rate-20261108T165338Z.log` (run on 2026-11-08 at 16:53Z) prints `degraded_open : none`, `D1 overloads : 0`, `all degrade events : 0`, `refusals, closed day 2026-11-07 : none` and no `by hour` block, as there were no events to split. Done conditions 1 to 3 still have nothing to observe. **This was the last wake:** `trig_0161cHqx3qRLq7hs7T1bWx5P` is not re-armed (2026-11-08 to 2026-11-23 is the CFL VOID window, and the nine closed days 2026-10-30 to 2026-11-07 all read 0). Reading the next closed day (2026-11-08) is the owner's to restart: `update_trigger` with a `run_once_at` on that trigger.

## Task 2 read 2026-12-13

**Which day, and why it is the first.** 2026-12-12 is the first closed day after the `by_hour` deploy with a non-trivial overload count. Scan of the committed pairing-watch logs (read 2026-12-13): of the 42 that name a closed day on or after 2026-10-30 (91 logs are on file; the rest predate the deploy or carry no closed-day line), the closed days with any D1 overload are 2026-12-07 (1), 2026-12-09 (3) and 2026-12-12 (22). It is also the first over the watch's budget of 13: 22 overloads count as 44 path events.

**Done conditions, read from artifacts (Rule 89).**

1. `GET /budget/odds?date=2026-12-12`, read 2026-12-13T20:04Z: `daily.degraded_open` is `{"events":22,"credits":126,"reasons":{"charge: D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.":22},"by_hour":{"17":{"events":7,"overload":7},"18":{"events":2,"overload":2},"22":{"events":9,"overload":9},"23":{"events":4,"overload":4}},"last":"2026-12-12T23:08:20.995Z"}`; 7 + 2 + 9 + 4 = 22 = `events`. **Met.**
2. `outbox/odds-pairing-rate-20261213T023128Z.log` prints `by hour (UTC) : reported — covers 22 of 22 events` and the four hour lines. The `reported` print is now seen live (the `not-reported` print was seen on 2026-10-30). **Met.**
3. The overlay below. **Met.**

**The overlay.** Workflow runs of this repository created in each UTC hour of 2026-12-12 (`gh api "repos/jeffunglesbee-create/field-relay-nba/actions/runs?created=<hour>&per_page=100"`). Coverage (Rule 91): `total_count` equals the runs returned in each of the nine hours read, 15Z to 23Z, so those hours are complete; the hours before 15Z were not read, because the first overload was at 17Z.

| hour (UTC) | overload events | runs created | ESPN core mirror, mean run time |
|---|---|---|---|
| 15 | 0 | 14 | 737 s |
| 16 | 0 | 11 | 736 s |
| 17 | 7 | 8 | 734 s |
| 18 | 2 | 5 | 734 s |
| 19 | 0 | 15 | 645 s |
| 20 | 0 | 21 | 734 s |
| 21 | 0 | 25 | 732 s |
| 22 | 9 | 14 | 14 s |
| 23 | 4 | 5 | 194 s (one run of 734 s) |

**What it shows.**

1. **CI volume does not explain it.** The three quiet hours 19Z to 21Z held the most runs (15, 21, 25); the overloaded hours held 8, 5, 14 and 5.
2. **The ESPN core mirror does not explain it.** It is the one workflow that ran in all nine hours: the relay's `*/15` cron dispatches it (four runs an hour), each run writes `espn_core_mirror` through `/d1/execute`, and a run passes every 2 minutes for up to 12 minutes while a soccer game is live (`.github/workflows/espn-core-mirror.yml`, header). Its runs lasted the full 12 minutes through 15Z to 21Z, which includes the five hours with no events (15, 16, 19, 20, 21), and it was idle in 22Z, the hour with the most events (9). On 2026-12-12 it ran 58 times against 96 on 2026-12-10 and 2026-12-11, none in 06Z to 14Z; the cause of that gap was not read.
3. **Runs in an overloaded hour and in none of the quiet hours 19Z to 21Z** (a set difference over the complete lists): `WNBA slate to KV` (18Z), `Provenance Census`, `Undeployed src watch (read-only)` and `Verify Tennis Draw` (22Z), `Score Fill (one-shot)` (23Z); 17Z has none. `CBB live verify`, `CFB live verify` and `Provenance Runtime Probe` also ran in 22Z but ran in 21Z too, so they are not on the list. Five single runs, a list and not a finding.
4. **2026-12-13, a partial day read at 20:04Z** (`GET /budget/odds?date=2026-12-13`): events 00Z 1, 02Z 3, 03Z 2, 06Z 2 (8 events, 48 credits, last 06:45:35.981Z). Scheduled runs created in those hours: `JQ health watch` and `odds coverage census` (00Z), `Odds pairing rate watch` (02Z), `League outranks sport watch`, `Odds site drift`, `Rule 90 Staleness Monitor` and `Run-clock closing stamps watch` (03Z), `Seed coverage` and `Staged verification` (06Z). The hours without events held `Odds Historical Backfill` and `Odds attribution gap` (01Z), `Silently dead crons` and `Verify Pending Follow-Up Checks` (04Z), `BSD frame census`, `NFL per-play EPA route matches the client` and `Undocumented API Health Check` (05Z), and `WNBA slate to KV` (07Z); the mirror ran four times in each of the eight hours. No separation.

**Not attributed, and what is open (Rule 74).**

- *Open:* the cause of the 22 overloads of 2026-12-12 and of the 8 so far on 2026-12-13.
- *Blocked by:* the relay's own request-time traffic and its crons write D1 without appearing in GitHub's run list, and the only per-hour record the repo keeps is the overload count itself; the guard's reconcile tally is per day.
- *One measured lead, not a finding:* the receipts the guard counts per day (`reconcile` `n` summed over every cell of `/budget/odds`) were 59 on 2026-12-11 (read 2026-12-12T20:04Z), 1,233 on 2026-12-12 and 630 on 2026-12-13 by 20:04Z; the CFL route went 23, 924, 436 and the WC route 17, 185, 65. The decision of `docs/CC-CMD-2026-10-11-d1-overload-degrades.md` rests on the guard's own load not having grown, and a receipt cost the guard 3 to 4 D1 round trips when that document measured it (2026-10-11). Hourly receipts are not recorded, so the lead cannot be placed in the four overloaded hours with data on file. `/budget/odds` refuses a date more than 2 days old (HTTP 400, `date outside the 2-day odds:site TTL`, read for 2026-12-08, 12-09 and 12-10), so 2026-12-09 (3 overloads) cannot be read to see whether volume was high without overloads.
- *Unblocked when:* there are hour-resolved numbers, either for the receipts or for D1's own query counts. The first adds a D1 write inside a guard that degrades open on D1 overload, which this document's stop condition ("Do not add a write", written for `by_hour`) exists to prevent, so it is the owner's call; the second needs a read of D1's analytics, which this session has no tool for. *Verify when one exists:* the day's hourly receipts sum to the day's `reconcile` total on `GET /budget/odds?date=<day>`.

**Update 2026-12-14 (daily read, 20:07Z): two more days against the lead.** Closed day 2026-12-13 (`GET /budget/odds?date=2026-12-13`): 8 events and 48 credits (00Z 1, 02Z 3, 03Z 2, 06Z 2), used 659, receipts 836 (CFL route 564, WC route 98). Today, 2026-12-14 to 20:07Z: 0 events, used 87, receipts 359 (CFL 308, WC 14). With the days above, the pairs (overload events, receipts) are 2026-12-11 (0, 59), 2026-12-12 (22, 1,233), 2026-12-13 (8, 836) and 2026-12-14 to 20:07Z (0, 359): in the order of the receipts the events are 0, 0, 8, 22. That is four numbers, one of them a partial day, and it does not separate the receipts from whatever drove both (the same weekend slates); `/budget/odds` still refuses dates more than 2 days old, so 2026-12-09 and 12-10 cannot be added. The Status stays PARTIAL and the unblock is unchanged.
