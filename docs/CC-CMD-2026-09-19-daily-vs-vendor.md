# CC-CMD-2026-09-19 — is the ENFORCING counter right?

## The question, and why nothing so far has asked it

Every odds measurement in this repo compares two of OUR counters to each other:

- `odds-attribution-gap` — `odds:daily:*` against the sum of `odds:site:*`
- `odds-site-drift` — the same pair, inside a running day
- `odds-pairing-rate` — `odds:credits:YYYY-MM` against the vendor, but MONTHLY
  and over irregular intervals, which answers a different question

None of them establishes which counter is RIGHT. Both can be wrong together,
and on 2026-09-19 the site-vs-daily gap was measured going in both directions
(+397, +324, then -16), so at least one of them is wrong some of the time.

**The vendor's bill is the only authority. It is the money.** The open claim:

> If `odds:daily:*` under-counts, real spend exceeded 3800 on every day that
> "closed at the cap", and the ceiling has been guarding a number below the
> truth. 2026-09-15 and 09-16 both read exactly 3800/3800.

That is unproven, it is the only finding in this family with money attached,
and `by_site` — the thing two watches already cover — has no code consumer in
either repo and cannot overspend anything.

## What this is NOT

Not the standing cumulative offset (~19,700 provider-vs-ledger). That is a
level difference across an unknown history and it explains nothing. This is a
DELTA over one closed UTC day, compared against that day's own counter. The
pairing watch already learned this distinction the hard way; do not re-merge
them.

## Task 0 — probe block (~15 min, no credits)

Everything below was read from HEAD on 2026-09-19. Re-read before building.

```bash
git log --oneline -5

# 0a. The three numbers are already on one free endpoint. Confirm the paths.
#     watch-odds-pairing-rate.mjs:476-479 reads exactly these:
#        budget.provider.requests_used      vendor MONTHLY cumulative
#        budget.monthly.used                odds:credits:YYYY-MM
#        budget.daily.used                  odds:daily:<today>
#     Confirm ?date=YYYY-MM-DD returns a CLOSED day's daily.used, and that
#     SITE_TTL_DAYS (budget-helpers.js:244) bounds how far back that works.
curl -s "$RELAY/budget/odds?date=$(date -u -d yesterday +%F)" | head -40

# 0b. Is the vendor figure free to read? budget-helpers.js caches the
#     x-requests-used RESPONSE header from real calls; /budget/odds must not
#     issue a vendor call of its own. Verify by reading it twice and checking
#     requests_used does not move on its own.

# 0c. Does the vendor counter reset monthly? Observed yes — the pairing watch
#     recorded "a counter went backwards" on 2026-09-17. Confirm the reset
#     DATE so Task 2's month-boundary refusal is anchored, not guessed.
```

## Task 1 — one reading per day, anchored to the boundary

The existing pairing series cannot answer this: its readings land whenever the
runner fires, and the measured scheduled-run delay here is 104-405 minutes, so
no two of them bound a UTC day.

New workflow `odds-daily-vs-vendor.yml`, `cron: '10 0 * * *'`, plus
`workflow_dispatch`. One run, one reading, appended to
`outbox/odds-daily-vs-vendor-series.json`:

```
{ at, vendor_month_used, ledger_month_used, day, day_used, ceiling }
```

where `day` is YESTERDAY and `day_used` is `/budget/odds?date=<day>` →
`daily.used`. Read by explicit date, never "today minus a bit" — the same
delay-immunity fix the attribution watch already carries.

## Task 2 — the comparison

```
vendorDay  = vendor_month_used(this run) - vendor_month_used(previous run)
ourDay     = day_used
knownCI    = CI credits with completed_at inside the two readings' window
residual   = vendorDay - ourDay - knownCI
```

Verdicts:

| residual | meaning |
|---|---|
| within tolerance | the enforcing counter tracks the bill |
| **strongly positive** | **the daily counter UNDER-counts. The ceiling guarded a number below real spend.** Escalate. |
| strongly negative | we charge ourselves for calls the vendor did not bill — wasted headroom, not a breach |

Tolerance: `max(50, 5% of vendorDay)`, matching the pairing watch rather than
inventing a second standard.

**Three refusals, each fatal rather than smoothed:**

1. **Month boundary.** The vendor counter resets monthly, so a window spanning
   the reset yields a negative `vendorDay` that is not spend. Refuse the pair
   and say so, exactly as the drift probe refuses cross-midnight pairs.
2. **Missing previous reading.** No baseline means no delta. Report `no-data`,
   never 0 (Rule 99).
3. **Unreadable vendor figure.** `null` is not zero. The pairing watch already
   makes this mistake impossible in its own code; copy the handling.

## Task 3 — knownCI is a LOWER bound, and the output says so

Only `odds-backfill` records its own credits. `targeted-odds-fill.mjs` calls
the vendor directly with no `consumeOddsCredit` and no site attribution —
confirmed by reading it, and it has spent 60 credits across 2026-09-16 and
09-18 that no counter saw. Any other direct-vendor script is the same.

So `residual` is an UPPER bound on the enforcing counter's shortfall, and the
printed line must say that where the number is read (Rule 91), not in a comment.

**Note 2026-12-03 — the targeted fill is now in the subtraction.** (Filed here, not as a new CC-CMD, by BUILD-ON-A: this task named the gap.) The owner approved a 180-credit fill that day (runs 47197392638 and 47197397747: nine pairs, vendor 1023 -> 1206 against a ledger 711 -> 714). With only `odds-backfill` subtracted that window reads a residual of +180 against a tolerance of 50, which is `counter-under-counts` and a red run: an approved spend read as a breach. The fill records each pair it buys in `odds_fill_dead_pairs` (`credits_spent`, `measured_at`), so both watches now sum that table too, from one shared list (`CI_SPEND_SOURCES` in `scripts/lib/ci-spend.mjs`). An unreadable source fails the run (`ci-unreadable`) and is never read as no fill. The printed coverage no longer says the fill is invisible; it still says the residual is an upper bound, because a runner script that records nothing is still not subtracted. Built red-first and mutated: commit `e6ea75af`, run check 15 of 15 cases, mutants 67 of 67 for this watch (45 of 45 without `--with-run`, as `odds-daily-vs-vendor.yml` runs it) and 50 of 50 for the pairing watch. **Live proof, 2026-12-04:** the pairing watch printed `known CI spend : 280` with `of which the fill : 180 (9 pair(s))` and no failure (`outbox/odds-pairing-rate-20261204T193338Z.log`), which also proves the route, the table and its columns. **This watch's own reading of that window was refused**: `odds-daily-vs-vendor-2026-12-04T0059.log` is `window-drift` (27.6 h between readings, allowance 22 to 26), so its CI rows were never read and its subtraction of the fill is proven offline only (the stub-relay run check, 15 cases). The next window starts after the fill. Session doc: `outbox/cc-session-2026-12-03-targeted-fill.md`.

**Note 2026-12-05 — the 22 to 26 h refusal is one that scheduled runs no longer meet, and the watch has not judged since 2026-11-30.** (Filed here, not as a new CC-CMD, by BUILD-ON-A: this document owns the rule. Read by the daily trigger at 20:02Z from the committed series and logs, not from a number in a prompt.) The readings are 2026-11-30T08:02Z, 12-01T15:56Z, 12-02T21:26Z, 12-04T00:59Z and 12-05T07:34Z. The gaps are 31.9, 29.5, 27.6 and 30.6 h, and `vendorDay` (`scripts/watch-odds-daily-vs-vendor.mjs`, `hours < 22 || hours > 26`) refuses every one. The verdicts are `month-boundary` on 12-01 (legitimate), then `window-drift` on 12-02, 12-04 and 12-05: four refusals in a row, so `scripts/check-refusal-streak.mjs` (3 and over) fails the run, which is its job. Before December, 68 of the 78 committed logs judged (33 `tracks-the-bill`, 33 `we-overcharge-ourselves`, 2 `counter-under-counts`). The days the December readings name closed at 312, 197 and 324 of 3800, so nothing in them points at a breach; they are simply not judged.

The cause is the runner, not a counter. The hourly `undeployed-src-watch` (cron `35 * * * *`) ran 12 times between 2026-11-29T12:29Z and 12-05T12:32Z, which is 144 slots, with a longest gap of 23.8 h (`gh api` on its runs, 2026-12-05). A daily watch cannot be asked to land 22 to 26 h after its last run on a schedule that does that. This is consistent with the platform delaying or dropping scheduled runs; it was not diagnosed here.

Two ways out, and they are different decisions.

1. **Free and immediate, a symptom fix.** One `workflow_dispatch` of this watch inside the window the last reading opens, 22 to 26 h after 2026-12-05T07:34Z (2026-12-06T05:34Z to 09:34Z), reads a verdict and clears the streak. It spends nothing and writes the watch's usual log. The next streak needs the same again.
2. **The cause, a decision the code reserves.** Since Task 1 of `docs/CC-CMD-2026-10-13-vendor-residual-window.md` the verdict's ledger side is read at the SAME two readings, so a long window no longer manufactures a shortfall; the refusal was kept "unchanged" and relaxing it was called "a separate decision". The schedule has made it the decision to take. Recommendation: judge any window between 20 and 40 h on the window-aligned residual and print the hours; keep the UTC-day diagnostic, labelled, only for windows near 24 h; the tolerance already scales with the window's own vendor delta. Not built: it changes the watch with money attached, it needs its own mutation run (Task 4's refusals, re-aimed), and the refusal's comment reserves the call.


**Note 2026-12-06 — the fill's spend is now read from a log, because a re-buy erased the ledger's record of the first purchase.** (Filed here, not as a new CC-CMD, by BUILD-ON-A: this watch's input changed; the build and its evidence are `docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md`.) The Note of 2026-12-03 subtracted `odds_fill_dead_pairs` (`credits_spent` by `measured_at`). That table is one row per pair, written with `INSERT OR REPLACE`, so a pair bought twice keeps one row: the owner's `go 300` re-buy of 15 Bundesliga pairs (run 47592362067) left `SUM(credits_spent)` at 4,260 before and after. The window the next reading differences opens at 2026-12-05T07:34:27Z and holds both purchases; read from the ledger it would have under-counted known CI spend by 300, which is an error near 310 against a tolerance near 254 at 07:35Z, and a false `counter-under-counts`. `CI_SPEND_SOURCES` now reads `odds_fill_spend`, one row per billed call, written by the fill and rebuilt for the history from the eleven apply logs. The verdict rule, the tolerance and the window are untouched, and the pairing-rate watch takes the same source.

**Note 2026-12-06 (second) — the first reading through the spend log: `tracks-the-bill`, residual 10, and the first judged reading since 2026-11-30.** (Filed here by BUILD-ON-A; the build is `docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md`, DONE on this reading.) The schedule landed the watch at 2026-12-06T07:21Z, 23.8 h after 12-05T07:34Z, so the first way out of Note 2026-12-05 happened without a dispatch: `outbox/odds-daily-vs-vendor-2026-12-06T0721.log`, day 2026-12-05, vendor billed 5,115, our ledger 645, known CI spend 4,460 of which the fill 4,300 (the spend log's own sum of that window: 4,300 over 215 calls), residual 10 against 256, `tracks-the-bill`. `node scripts/check-refusal-streak.mjs` reads 0 of 3 for this watch. Read from the old ledger the same window sums 3,920 over 196 rows, which makes the residual 390 against 256, a false breach (D1, `outbox/spend-log-closed-2026-12-06.json`). This does not settle the refusal: the window landed in bounds by the schedule's luck after gaps of 27.6 to 31.9 h, and the 20-to-40 h redesign of Note 2026-12-05 stays the owner's decision. **Held, with its unblock (Rule 74).** The log labels the fill's share `pair(s)` (`(215 pair(s))`) where the number counts billed calls, and 21 pairs were bought more than once; the pairing-rate watch already says `call(s), odds_fill_spend`. The sites are `scripts/watch-odds-daily-vs-vendor.mjs` line 271 (the print) and line 497 (its self-test pin), and `scripts/check-odds-daily-vs-vendor-run.mjs` lines 80 and 85 (two regexes). Not changed now: the follow-up that reads this watch was told not to touch its code while the redesign decision is open. It goes into the same commit as the redesign, or on its own when the owner approves touching this watch. Verify when it is made: `grep -n -F 'pair(s)' scripts/watch-odds-daily-vs-vendor.mjs` and `grep -n -F 'pair\(s\)' scripts/check-odds-daily-vs-vendor-run.mjs` print nothing for the fill's line, and the run check and `node scripts/mutate-odds-daily-vs-vendor.mjs` pass.

**Note 2026-12-08 — a dispatch is a stored reading, and it moves the baseline: what the first way out of Note 2026-12-05 costs.** (Filed here by BUILD-ON-A.) `scripts/watch-odds-daily-vs-vendor.mjs` line 536 takes `prev = series[series.length - 1]`, and every reading is appended to the series, refused ones included (the 10:51Z log says 81 on file, one more than the 09:01Z log's 80). On 2026-12-08 the daily check dispatched the watch once at 09:01Z, inside its window (25.1 h after 12-07T07:56Z): `tracks-the-bill`, residual 0 against 50 (vendor billed 242, our ledger 42, known CI spend 200; `outbox/odds-daily-vs-vendor-2026-12-08T0901.log`). The scheduled run then landed at 10:51Z, 1.8 h later, and was refused as `window-drift` (`outbox/odds-daily-vs-vendor-2026-12-08T1051.log`), streak 1 of 3. Without the dispatch it would have been refused too (26.9 h after 12-07T07:56Z, past the 26 h limit), so the dispatch bought a verdict at no extra refusal. The stored 10:51Z reading is tomorrow's baseline in both cases: the judged window for the next reading is 08:51Z to 12:51Z on 12-09. **Rule for the next dispatch, so it does not cost a refusal:** dispatch only if no reading newer than the baseline exists, and late in the window (an hour before it closes), because a scheduled run that lands after a dispatch is refused for being close to it. This remains a symptom fix whose every use shifts the baseline; the 20-to-40 h redesign of Note 2026-12-05 is the fix and stays the owner's decision. The daily check's stored prompt now carries this rule (armed for 2026-12-09T12:00Z).

**Note 2026-12-08 (second) — way 2 is built: the watch judges any window of 20 to 40 hours.** (Filed here by BUILD-ON-A. The owner said `Redesign` on 2026-12-08, after the pros and cons of the two ways in Note 2026-12-05.) Commits `83b3b810` (the window) and `d629bc4c` (the label). **The rule.** `vendorDay` in `scripts/watch-odds-daily-vs-vendor.mjs` refuses a window under `MIN_WINDOW_H` (20) or over `MAX_WINDOW_H` (40) and judges every window between them, both ends included. The verdict, the tolerance (`max(50, round(5% of vendorDay))`) and the ledger side, read at the same two readings by Task 1 of `docs/CC-CMD-2026-10-13-vendor-residual-window.md`, are untouched. The UTC-day diagnostic covers 24 hours, so it prints only for a window of 22 to 26 h (`DAY_BAND_H`, `nearADay`) and otherwise says it was left out; the no-header estimate's UTC-day residual follows it. A refused window prints its hours on the verdict line after two spaces (`verdict: window-drift  19.5 h`), which `scripts/check-refusal-streak.mjs` and `staged-verdicts.mjs` still read as `window-drift`, and the COVERAGE line names the window instead of "one closed day".

**The premise, tried against the series before it was built (Rule 100).** Of the 80 gaps between the 81 stored readings, 73 are 22 to 26 h and 79 are 20 to 40 h (`outbox/odds-daily-vs-vendor-series.json`, read 2026-12-08T14:48Z). The six outside 22 to 26 h that the new window admits are 26.4 h (2026-09-20), 26.3 h (11-24), 31.9 h (12-01), 29.5 h (12-02), 27.6 h (12-04) and 30.6 h (12-05); the 12-01 one still reads `month-boundary`, because its two readings are in different months. The one gap it refuses is the 1.8 h the 12-08 dispatch made. The pair the old rule refused on 12-08, 26.9 h from 12-07T07:56Z to 12-08T10:51Z, is a pin of the self-test and judges `tracks-the-bill`, residual 0 against 50.

**Red first, then green (Rule 90).** On the old code 5 pins of the re-aimed self-test and 7 of the 22 stub-relay run-check cases failed; the label change was red the same way (1 pin of 108 and 2 of the 22 cases). Now the self-test reads 108/108, the run check 22/22 and `node scripts/mutate-odds-daily-vs-vendor.mjs --with-run` 82 of 82 caught (67 before: V10 re-aimed to the new refusal line, V10a to V10g for the two bounds and their comparisons, D1 to D5 for the diagnostic gate, R1 and R2 for the hours on the verdict line and the refusal sentence, C1 for the coverage line). The workflow's gate step runs the harness without `--with-run`, as before.

**The held label is closed.** The fill's share prints `(N call(s), odds_fill_spend)` as the pairing-rate watch does; the four sites of Note 2026-12-06 (second) changed in `d629bc4c`. Verified 2026-12-08: `grep -n -F 'pair(s)' scripts/watch-odds-daily-vs-vendor.mjs` and `grep -n -F 'pair\(s\)' scripts/check-odds-daily-vs-vendor-run.mjs` print nothing (exit 1 each).

**What this does to dispatching.** The rule for the next dispatch in Note 2026-12-08 is withdrawn: a late scheduled run is judged now, so a dispatch buys nothing the schedule would not, except when the scheduler drops a slot and the next gap would pass 40 h (the amendment in `docs/CC-CMD-2026-10-13-vendor-residual-window.md`, corrected 2026-12-10, names that case and its unblock), and it still stores a reading and moves the baseline. The standing hold (`docs/CC-CMD-2026-10-13-vendor-residual-window.md`, "Do not") carries a dated amendment and a disclosure: the 09:01Z dispatch of 12-08 crossed that hold, and the daily check proposed it from Note 2026-12-05 without the hold having been read. Nothing armed dispatches the watch now; the check for 2026-12-09T12:00Z only reads.

**Live proof, staged (Rule 74).** *Staged:* the new bounds on the real relay, D1 and series, which the sandbox cannot reach and a dispatch would only disturb. *Blocked by:* the next scheduled reading. The baseline is the 2026-12-08T10:51:19.918Z reading and the cron is `10 0 * * *`, so a reading that lands at 06:51Z on 12-09 or later is 20 h or more after it and is judged; one before 06:51Z prints `window-drift` with hours under 20. Of the 15 scheduled landings from 2026-11-23 to 12-08, 14 came 424 to 1,276 min after their slot and one 49 min after it (a day a slot was dropped), so the likely landing is 07:13Z to 08:20Z, 20.4 to 21.5 h after the baseline: the band the old rule refused and this one judges. *Unblocked when:* that log is committed. *Verify:* `f=$(ls outbox/odds-daily-vs-vendor-2026-12-09T*.log | tail -1); grep -E 'h between the two readings|verdict:' "$f"` prints a window of 20.0 to 40.0 h and a verdict other than `window-drift`. A landing inside 22 to 26 h (08:51Z to 12:51Z) is judged by both rules and does not prove the widening; the proof then waits for the first reading outside that band. The refusal streak reads 1 of 3 and a judged reading ends it. The read-only check is armed for 2026-12-09T12:00Z (`trig_01SsVy6WhYcFLxijjPyfG8iy`).

**Manifest (Task 5).** `outbox/odds-vendor-watch-redesign-2026-12-08.json` (commits, the pushed head `9c88e559`, CI run ids, the offline sweep, the staged proof) and `outbox/odds-vendor-watch-redesign-evidence-2026-12-08.log` (the premise counts, the red pins and cases on the old code, the green totals). `Repo guards` run 48090719422 on `9c88e559`: `success`, step 73 `the vendor watch judges the window, not the UTC day` among its 75 step records read as success.

**Live proof, PROVEN 2026-12-10.** The scheduled run of 2026-12-10 (run 48566499980, `outbox/odds-daily-vs-vendor-2026-12-10T1420.log`) landed at 14:20:14.996Z, 27.2 h after its baseline 2026-12-09T11:08:22.397Z, a window the old 22-to-26 h rule refused. It was judged on the window-aligned residual: vendor billed 508, our ledger 348, known CI spend 160 (two runs), residual 0 within tolerance 50, `tracks-the-bill`. The UTC-day diagnostic was left out, with its reason on the log's own line (`diagnostic, NOT the verdict : not printed`), and the COVERAGE line names ONE window of 27.2 h. The refusal streak reads 0. **Not shown (Rule 91):** this proves the branch above 26 h live. The 20 to 22 h edge, the 20 h floor and the 40 h ceiling are proven only offline (the self-test's exact-boundary pins, the stub-relay run check's 20.5 h, 19.5 h and 41 h cases, the harness); the 2026-12-09 reading, 24.3 h, was inside the old band and proved nothing new. Recorded by the daily read of 2026-12-10, 20:03Z; the evening follow-up armed to record it was cancelled as redundant.

**Note 2026-12-13 — the first `counter-under-counts` since the redesign, read against the degrade-open witness: 174 witnessed credits sit in the window and the watch nets none.** (Filed here by BUILD-ON-A; read by the daily wake of 2026-12-13T20:02Z. Nothing was dispatched: the standing hold in `docs/CC-CMD-2026-10-13-vendor-residual-window.md` stands.) The scheduled run 49114165351 (`outbox/odds-daily-vs-vendor-2026-12-13T1315.log`, 13:15Z, 13.1 h after its 00:10Z slot) judged a 22.6 h window from the 2026-12-12T14:42:30.659Z reading: vendor billed 747, our ledger recorded 435, known CI spend 240 (one run, the scheduled `odds-backfill` run 49053365758 of 2026-12-13T01:52Z, 12 calls at 20), residual 72 against tolerance 50, verdict `counter-under-counts`, run `failure`. The labelled UTC-day diagnostic reads our day counter 493 and a residual of 14. **What else is in that window** (`GET /budget/odds`, read 2026-12-13T20:04Z): `degraded_open` for 2026-12-12 is 22 events and 126 credits, all `charge: D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.`, at 17Z (7), 18Z (2), 22Z (9) and 23Z (4); for 2026-12-13, 8 events and 48 credits, all before 07Z. The window therefore holds 174 witnessed degrade-open credits, against a residual of 72. The two sister watches read the same cluster: the attribution gap of 2026-12-12 is `gap-too-wide` (|-74| against 25, used 493 against by-site 567) and the pairing-rate watch counts 22 overloads (44 path events) against its budget of 13, with UNEXPLAINED 74 against 50 and its fell-open line explaining 132. **The vendor watch does not net degrade-open credits:** `grep -c -i -E 'degrad|fell open|degraded_open'` prints 0 for `scripts/watch-odds-daily-vs-vendor.mjs`, 86 for `scripts/watch-odds-pairing-rate.mjs` and 66 for `scripts/watch-odds-site-drift.mjs` (read 2026-12-13). **When the residual grew.** The same window read from the route at 20:04Z on 2026-12-12 stood at 18 (vendor +243 against ledger +225, no CI spend yet, 9 events and 52 credits witnessed by then); at 13:15Z it stood at 72, so it grew by 54 (vendor +504, ledger +210, CI +240) while 122 credits were witnessed (74 on 2026-12-12 after 20:04Z and 48 on 2026-12-13). **Not shown (Rule 91):** that the 72 IS the witnessed credits (the witness estimates what each call would have cost, a call the vendor served from its own cache costs nothing, and 174 against 72 leaves 102 unaccounted for in either direction); and a breach, because the day closed at 493 of 3,800 with 3,307 under the ceiling, so the ceiling is not what these credits got past. **A decision for the owner, not built:** whether the vendor watch should net witnessed degrade-open credits as the other two do (the pairing-rate watch's own overload budget would still fail on the count, so the signal would not be lost), or keep reading them as an under-count. Until that is decided, a `counter-under-counts` on a day whose `degraded_open.credits` exceeds the residual is read against it first, as here. The attribution of the overloads themselves is `docs/CC-CMD-2026-10-12-degrade-reasons-by-hour.md`, section "Task 2 read 2026-12-13".

## Task 4 — mutations (Rule 90, before any verdict is trusted)

Each must be shown red before the check is believed:

1. Month-boundary refusal removed — a reset reads as a huge negative residual.
2. `knownCI` dropped from the subtraction — every backfill day reports a breach.
3. Missing previous reading returns 0 instead of `no-data`.
4. `null` vendor figure coerced by `Number()` — an unreadable day reads as a
   perfect match.
5. Tolerance compared against `ourDay` instead of `vendorDay` — the denominator
   swap that makes a shortfall shrink as it gets worse.

## Done condition

Not "the workflow runs". Three CLOSED days in the committed series, each with
all four numbers present and a stated verdict, and one of:

- **all three within tolerance** → the enforcing counter is sound, the
  daily-vs-site work is cosmetic, and the atomic-counter CC-CMD drops to
  housekeeping priority; or
- **a consistent positive residual across all three** → the ceiling has been
  guarding a number below real spend. That is a budget breach with a measured
  size, and it gets its own fix CC-CMD before anything else in this family.

An inconclusive mixture is a third real outcome and is reported as such, never
rounded to the first.

### A FOURTH outcome, added 2026-10-18 because the series is it

**Ruled by the owner 2026-10-18 (delegated: "go with Claude's best
recommendations").**

- **a consistent NEGATIVE residual across the series** → the ceiling has been
  guarding a number **above** real spend. This is **not** a breach and cannot
  become one by this path: every unit of error is headroom thrown away, never
  money spent. It is a capacity loss with a measured size, and it does **not**
  get priority over the breach case.

This outcome was missing, and its absence is why a watch with 26 closed days of
verdicts could not close its own done condition. The series: 24
`we-overcharge-ourselves`, 2 `tracks-the-bill` (10-01, 10-06), **0
`counter-under-counts`** across 31 committed logs. One-directional error over 26
days is a systematic over-record, not noise — a bug that could go either way
would have shown both directions by now.

Size, for the record: cumulative ledger-minus-vendor is **+10,587** (30,651
against 20,064, series row 2026-10-17T04:17Z) against a 3,800/month ceiling.
Latest close, 2026-10-16: `2313 − 2868 − 120 = −675`, tolerance 116; prior
closes −616 (10-12) and −561 (10-13).

**The done condition is now MET**, on the fourth outcome.

### What the ruling does NOT authorise

**Do not fix the over-record yet.** Correcting it raises effective spend toward
the real ceiling — it moves the system from "cannot breach by this path" toward
the breach line, and buys no information about whether the breach path exists.
The safe-side error is currently doing protective work. It gets fixed when the
capacity is wanted, as a capacity change with its own CC-CMD, not as a
correctness emergency.

Two follow-ups are authorised instead, in this order, and both are in
`docs/CC-CMD-2026-10-18-odds-counter-internal-then-calendar.md`:

1. the daily-vs-monthly disagreement, which is entirely inside this project's
   own D1 and costs no credits;
2. a calendar-run natural experiment on the suspected cause, which costs
   nothing and requires no code.

## Task 5 — outbox manifest (last)

Commit hash, workflow run IDs for the three days, the series file verbatim, the
verdict, and — if the residual is positive — the implied real spend on
2026-09-15 and 09-16, the two days that read exactly 3800/3800.

## Relationship to the other open CC-CMD

`CC-CMD-2026-09-18-atomic-odds-counter.md` makes daily and per-site one
transaction so they cannot diverge. That is right regardless of this outcome
and does not depend on any diagnosis. But it does NOT answer this question, and
neither one blocks the other. Run this first: it needs no production change, and
its answer decides whether the other is urgent or tidy.
