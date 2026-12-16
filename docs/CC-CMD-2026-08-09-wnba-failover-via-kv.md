# CC-CMD-2026-08-09-wnba-failover-via-kv

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR

One-liner:
```
git remote get-url origin | grep -q field-relay-nba || { echo "WRONG REPO"; exit 1; }
git pull. Read docs/CC-CMD-2026-08-09-wnba-failover-via-kv.md. Execute all tasks.
Do not commit unless confidence >= 95. If score < 95, report verbatim and stop.
```

---

## The constraint that forces a different architecture

`CC-CMD-2026-08-09-wnba-secondary-source` found a real WNBA source and
then hit a wall. Measured through `/web-fetch` on the deployed relay, so
this is this relay's own egress, not an inference from another worker
(`outbox/web-fetch-verify-20260808T234440Z.log`):

```
cdn.wnba.com scoreboard  upstream=200 bytes=3839 parsedGames=null <- HTML error page
cdn.wnba.com schedule    upstream=200 bytes=3839 parsedGames=null <- HTML error page
stats.wnba.com sbv2      HTTP 502 (timeout from the Worker)
```
The same URLs served a GitHub runner real JSON **bare, with no headers**.
So it is not headers and not the request shape. It is egress: wnba.com
blocks Cloudflare Worker IPs.

**Therefore the MLB pattern cannot be copied.** `adaptMlbStatsApi` works
because the Worker can reach `statsapi.mlb.com`. No amount of adapter
code makes the Worker reach a host that refuses it. Attempting it anyway
would produce dead code — Rule 63 — and the WNBA CC-CMD's Task 1 gate
exists precisely to stop that.

## The proposal: move the transport, not the adapter

This repo already relies on GitHub Actions as an escape hatch for
*verification* whenever Worker or sandbox egress is blocked — the
CI-as-proxy pattern, used by `espn-reachability-monitor.yml`,
`archive-gap-probe.yml`, and `live-deploy-verify-probe.yml`. The novel
step is applying the same pattern to **data transport**: a runner can
reach wnba.com, so let the runner do the fetching and hand the result to
the Worker through KV.

```
  GitHub Actions (can reach wnba.com)
        |  fetch + adapt to the V2 shape
        v
  KV  wnba:slate:<YYYY-MM-DD>
        |
        v
  Relay /v2/games?sport=wnba
        ESPN primary  ->  KV secondary on ESPN failure
```

**RUWT check, because this changes where data comes from:** the relay
still computes nothing and still serves on pull only. Nothing is pushed.
This is transport, like the existing proxies — Rule 47 and Rule A are
both unaffected.

**The honest costs, stated up front so the choice is informed:**
- **Staleness is bounded by the cron interval, not seconds.** A 5-minute
  cron means WNBA scores can be up to ~5 minutes old *while the failover
  is active*. During a total ESPN outage the alternative is nothing at
  all, so this is a real improvement — but it is NOT parity with the MLB
  failover, and it must not be described as such.
- It only helps if the workflow itself is healthy. A silent workflow
  failure means a silently stale KV, so Task 3's freshness stamp is not
  optional.
- GitHub Actions minutes and KV writes, both small at this cadence.

## Task 1 — probe from HEAD first

- Re-run `/web-fetch` against both `cdn.wnba.com` URLs. **If the Worker
  can now reach them, STOP and close this CC-CMD** — the in-Worker
  failover in `CC-CMD-2026-08-09-wnba-secondary-source` becomes correct
  again and is strictly better than this. Do not build the KV path on a
  stale reading of a block that may have lifted.
- Read `adaptESPNBasketball` and record its exact emitted key set. That
  is the target shape — **not** `adaptNbaCDN`'s, which differs in two
  ways that will silently break consumers: it emits `state: 'final'`
  where the ESPN adapters emit `'post'`, and it has **no `streams`
  field** at all.

## Task 2 — the workflow (producer)

`.github/workflows/wnba-slate-to-kv.yml`, cron every 5 minutes during
the WNBA season, plus `workflow_dispatch`.

- Fetch `cdn.wnba.com/static/json/liveData/scoreboard/todaysScoreboard_10.json`.
- Adapt to the shape recorded in Task 1, in a script under `scripts/`
  that **exports the adapter** so the verifier can import the real one
  rather than a copy.
- Write to KV `wnba:slate:<YYYY-MM-DD>` with a stamped `fetchedAt` and a
  TTL of ~30 min, via `POST /d1/execute`'s sibling pattern or a new
  authenticated KV-write route — check which exists before inventing one.
- Do NOT write if the fetch returned zero games AND the KV already holds
  a non-empty slate for that date: an upstream blip must not erase good
  data.

## Task 3 — the consumer

In `handleV2Games`, extend the SAME `_secondaryFetch` binding the MLB
failover already introduced. Do not create a second mechanism.

- `source: 'wnba-kv'` when the KV path served, so it is observable.
- **Serve a stale slate rather than nothing, but say so:** include
  `fetchedAt` and a computed `staleSeconds` in the response. A consumer
  showing a 20-minute-old score as live is worse than the outage.
- If KV holds nothing for the date, fall through to the existing error.
  Two levels total (Rule 76) — ESPN, then KV. No third.

## Task 4 — verification artifacts (Rule 89)

1. `_forcePrimaryFail=1` with the auth header on
   `/v2/games?sport=wnba` → HTTP 200, real games, `source: 'wnba-kv'`,
   and a `staleSeconds` under the cron interval.
2. Normal path in the same run still `source: 'espn-wc'`.
3. Key-path parity against `adaptESPNBasketball`, importing both real
   functions — nothing missing.
4. **STRUCTURAL 7.** The WNBA CDN scoreboard carries no broadcast data,
   so unlike MLB this failover WILL produce games with empty `streams[]`,
   and STRUCTURAL 7 treats real-games-with-zero-streams as a hard
   failure. This is where the carve-out MLB did not need becomes real:
   make it `source`-aware so a KV-sourced slate with no streams is a
   known-degraded PASS, while an ESPN-sourced slate with no streams stays
   a hard FAILURE. **Do not weaken the ESPN path**, and state explicitly
   in the outbox whether it was weakened. The answer must be no.
5. A run where the producer writes and the consumer reads the same slate,
   quoting the KV key and both timestamps.

## Explicitly NOT in scope

- Do not touch the MLB failover.
- Do not change `adaptESPNBasketball`.
- Do not add secondaries for other sports.

## Outbox

`outbox/cc-session-2026-08-09-wnba-failover-via-kv.md`: the Task 1
re-probe, the five Task 4 artifacts, and an explicit statement of the
real staleness bound observed — not the configured one.

## Addendum 2026-12-16 — the schedule runs May through October only (the owner's order)

**Found** by the 2026-12-16 20:02Z daily read: the dead-cron watch (run 49730116399) reported this workflow as new decay, "FAILING 3 CONSECUTIVE RUNS". Four scheduled runs in a row failed: 12-14 10:51Z (49269329261), 12-15 08:03Z (49493615783), 12-16 03:39Z (49711797650) and 12-16 14:51Z (49824841504), each with `source: HTTP 200 text/html` and `FATAL: source did not return JSON`. The last success, 12-13 23:18Z (49177914174), got `text/plain` and stored an empty slate. Neither the workflow nor the script has changed since 2026-10-13 (`17b966d9`): the source, `cdn.wnba.com/static/json/liveData/scoreboard/todaysScoreboard_10.json`, now answers HTTP 200 with the WNBA site's own page. Task 2 above says "cron every 5 minutes during the WNBA season"; the file ran `*/5 * * * *` all year.

**Decision (owner, 2026-12-16, "yes, gate it May through October"):** `- cron: '*/5 * * 5-10 *'`, commit `db1c2ce2`. `workflow_dispatch` is not gated and nothing else changed. The months rest on a read of the archive: 263 WNBA rows dated 2026-05-19 to 2026-10-31 and none outside that range since 2025-01-01 (the archive was created on 2026-06-15, so April is not measured). Evidence: `outbox/wnba-cron-gate-eval-2026-12-16.log` (the previous schedule passes 9 of 14 rows, this one 14 of 14, nine mutants each red). Record: `outbox/cc-session-2026-12-16-wnba-slate-cron-season-gate.md`.

**Not verified:** that the source serves JSON again when the 2027 season opens. The dead-cron watch is the check: a failure in May shows as the same decay.

**Was open (Rule 74), the owner's word; answered below:** the watch judges a workflow on its last 3 completed scheduled runs with no age window, so with no scheduled run before May the four failures stay the last three. The decay stays in its report as new, and its run stays red, until the first 2027 runs, unless it is admitted in `docs/dead-cron-baseline.json`. Proposed entry: key `jeffunglesbee-create/field-relay-nba:.github/workflows/wnba-slate-to-kv.yml`, kind `dead`, first_seen 2026-12-16, red_since 2026-12-14, review_by 2027-05-31, unblocked_by "the 2027 season's first scheduled runs succeed, or the source serves JSON again". Verify when built: the next `silently-dead-crons` run prints `carried, already admitted : 1` and `NEW, not in the baseline  : 0` and exits 0.

**Baseline entry (owner, 2026-12-16, "yes, add the baseline entry"):** commit `1d4cc032` adds the key to `docs/dead-cron-baseline.json` as proposed: kind `dead`, first_seen 2026-12-16, red_since 2026-12-14, review_by 2027-05-31. Judged by the watch's own `ratchetVerdict` and `overdueReviews` on the keys of its run of 2026-12-16 21:03Z (which named this key under NEW): the previous baseline passes 5 of 11 rows, this one 11 of 11, eight mutants are each red; the watch's self-test (160/160) and mutation harness (109/109) pass. Log: `outbox/dead-cron-baseline-wnba-eval-2026-12-16.log`.

**Live reads (2026-12-16).** The gate's push `d8780ee3`: Workflow YAML Gate 49914929782 success (10 of 10); FIELD Outbox to Drive 49914929846 success, the session doc as Drive doc `1oy1tu8KIm1lyJpG5zwHf26GQsHIpvIVV`, 6,318 bytes, equal to the repo file; the workflow's state is `active`. The baseline entry: a dispatch of `silently-dead-crons.yml` (run 49918079310, head `1d4cc032`) waited in the queue behind other runs from 22:13Z; done when its log prints `carried, already admitted : 1`, `NEW, not in the baseline  : 0` and `reviews overdue           : 0` and the run exits 0. The result, and the `Repo guards` runs of both pushes, were read on 2026-12-16 at 23:41Z and are below.

**Baseline read (2026-12-16 23:41Z), done condition met.** The dispatched `silently-dead-crons.yml` run 49918079310 (head `1d4cc032`; queued from 22:13Z, finished 22:45Z) succeeded, 8 of 8 steps. Its committed log, `outbox/silently-dead-crons-2026-12-16T22-40-54-123Z.log`, prints `carried, already admitted : 1` (this key: kind dead, red since 2026-12-14, review by 2027-05-31), `NEW, not in the baseline  : 0`, `UNREAD today, admitted keys not judged : 0`, `baseline entries resolved : 0` and `reviews overdue           : 0`. The records push `e7b2dffd`: FIELD Outbox to Drive 49921378940 succeeded; the session doc's revision is Drive doc `1nHzAGpDDirinbX9TzLcIABwLuB2tjjCY`, 8,419 bytes (equal to the repo file at that commit), titled `… — rev e7b2dff`, beside the first copy (`1oy1tu8KIm1lyJpG5zwHf26GQsHIpvIVV`, 6,318 bytes); a Drive search by the title returns exactly those two.

**A red of mine, found by that read and fixed.** `Repo guards` on `d8780ee3`, `1d4cc032` and `e7b2dffd` (49914929813, 49918052220, 49921378938) each failed on one step, 8, `every anchored citation still resolves` (87 of 88 green, 0 skipped); the run before them, on `5b8611bb`, was green. `scripts/check-doc-citations.mjs` reproduces it in clean worktrees: exit 0 at `5b8611bb`, exit 1 at `d8780ee3` and at HEAD, on one row, `bare citations do not grow (budget 9)`: 10 against 9. The one new bare citation was the line number 4343 cited for `src/index.js` in the session doc (section 5); the quote beside it, `*/5`, is under the check's six-character minimum. Fixed in `a2f9f06c` by quoting `60 runs, measured 2026-11-19` beside it, a fragment the file contains: the check exits 0 and the count is back to 9. The first red head was my own records commit. I had run five of the doc-reading steps of `guards.yml` before pushing and not this one; there are seven (steps 8, 9, 51, 77, 78, 81 and 82), and all seven now run before a push.
