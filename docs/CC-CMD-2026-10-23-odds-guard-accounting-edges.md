# Claude Code Command — four edges where the odds guard's books disagree with what happened

**Date:** 2026-10-23
**Repo:** field-relay-nba
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (accounting correctness; no user-visible failure today)
**Confidence gate:** >= 95 before any commit
**Status:** FILED, not dispatched, EXCEPT item 3: **BUILT 2026-11-08 as a PARKED patch** (`outbox/odds-reconcile-landed-refund-patch-2026-11-08.patch`, session doc `outbox/cc-session-2026-11-08-reconcile-landed-refund.md`). **LANDED 2026-11-24**, after the CFL judge's verdict commit (`0f35c96`) and on the owner's go (item 3, "LANDING"; session doc `outbox/cc-session-2026-11-24-item3-landing.md`). Items 1, 4 and 5 stay FILED. Item 2 is **BUILT on the watch side only, 2026-12-10** (commit `917cb18d`, the owner's "Net it"; see "Built 2026-12-10" under item 2), and its live proof was PROVEN 2026-12-13 ("Live proof, PROVEN 2026-12-13" under the same item); its guard-side fix and a two-defect wording follow-up stay FILED and held for the owner's go.
**Filed by:** the Task 3 premise test of `docs/CC-CMD-2026-09-16-odds-spend-attribution.md`
(workflow `wf_c984c219-a1f`, 2026-10-23), Rule 87.4.
**Do not land 2026-11-08..11-23:** commits touching `chargeOdds`,
`reconcileOddsCredit` or any of the three wrappers (`consumeOddsCredit` in
`src/index.js` and `src/wp-resolver.js`, `_consumeAmbientOddsCredit` in
`src/ambient-do.js`) VOID the CFL experiment
(`outbox/odds-cfl-season-end-prediction-2026-10-18.md`, "What voids the
experiment"; `docs/CC-CMD-2026-10-18-odds-counter-internal-then-calendar.md`).
The prediction names `checkAndIncrementDailyOdds` and `chargeMonthlyOdds`;
both survive only in comments, and their charge is now `chargeOdds`.
**Do not land before 2026-10-25 11:07Z either:** items 2 and 3 change
`chargeOdds` or `reconcileOddsCredit`, which the scheduled reads at 10-24 and
10-25 11:07Z and 10-25T06:30Z measure (the premise table of
`docs/CC-CMD-2026-09-16-odds-spend-attribution.md`).
**Narrowed 2026-10-23 (BUILD-ON-A).** A content audit against every existing
CC-CMD (workflow `wf_dd67792d-4ca`) moved item 1 into Task 3 of the 09-16
CC-CMD, which the owner released on 2026-10-28 and which is built (see item 1).
Items 2-5 have no other owner. Numbering is kept so
that references to "item N" stay valid.

---

## What was found (each with how it was seen)

1. **Moved.** "A month-limit veto keeps the day and site charge for a call
   it refuses" is now in the "When Task 3 does land" list of
   `docs/CC-CMD-2026-09-16-odds-spend-attribution.md`, with the harness
   result and the closing-capture retry that multiplies it. As a commit of its
   own it would work against four things: the 2026-10-18 ruling in
   `docs/CC-CMD-2026-09-19-daily-vs-vendor.md` ("Do not fix the over-record
   yet"), option 1 of `docs/CC-CMD-2026-10-18-odds-charge-survives-cancellation.md`
   (which kept the behaviour on purpose and whose STAGED read measures it),
   and two deploy-path gates that pin it (`check-monthly-atomic.mjs` case B,
   "today's behaviour, pinned"; `mutate-odds-budget-batch.mjs`, "the day
   keeps its charge").
   **Built 2026-10-28 by Task 3** (a month veto now charges neither the day nor
   the site, because the month's limit moved into the gate): `check-monthly-atomic`
   case B, `check-ambient-capture-write` W22 and the batch check changed in the same
   commit, as this item required.
2. **Degrade-open hangs on the KV binding, not the D1 store the guard
   charges.** Every wrapper and `chargeOdds` start with
   `if (!env.FIELD_JOURNALISM) return true;`. Harness:
   `chargeOdds({ARCHIVE_DB: {}}, 3, 'x')` returned `true` and counted nothing;
   the counted degrade path (`odds:degraded:<date>`) cannot record it.
   `docs/CC-CMD-2026-09-18-atomic-odds-counter.md` 3.1 already calls the
   unrecorded path "a floor"; the new part is that the binding checked is the
   wrong one. **Fix direction:** charge D1 whenever `ARCHIVE_DB` is bound and
   keep degrade-OPEN ("Do not make either guard degrade CLOSED",
   `docs/CC-CMD-2026-10-11-d1-overload-degrades.md`). Keep the existing degrade
   reason strings (`docs/CC-CMD-2026-10-12-degrade-reasons-by-hour.md`).
   **Same commit:** `scripts/mutate-deploy-odds-wrappers.mjs` anchors on the
   exact line `if (!env || !env.FIELD_JOURNALISM) return true;`, so it must
   move with the wrappers or its anchors match nothing. The state is reachable
   only by removing a binding (CLAUDE.md: no binding change without approval).
   **Added 2026-11-08 (found by the item 3 review, BUILD-ON-A: this is where it belongs).** The same family has a second face: a charge that
   degraded OPEN charges nothing, and a later reconcile whose D1 correction works still refunds it, so the DAY ledger drops by the estimate for a charge
   that was never added (day 100 to 94 for a 6-credit refund, executed: `scripts/check-reconcile-refund-landed.mjs` case K in the item 3 patch, identical
   at 67b3f19). `reconcileOddsCredit` cannot tell, because it is not told whether the charge landed. Not fixed; whoever builds this item decides whether
   the charge reports back to its reconcile.
   **Seen live 2026-12-07 (the first occurrence outside a harness; BUILD-ON-A, found by the 20:02Z daily read).** At 06:16:40Z one charge degraded open on a D1 overload (`charge: D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.`; `/budget/odds` `degraded_open` read 1 event and 6 credits, `by_hour` `06: {events 1, overload 1}`). Between the day's two samples the gap went from 0 (04:49Z: used 66, by-site 66) to 6 (17:40Z: used 78, by-site 84), and at 20:03Z it reads used 87, by-site 93, `unaccounted -6`: exactly the witnessed 6 credits, stable since (the 9 credits spent after were attributed). That equality and that timing are what the second face above predicts. The individual refund was not observed (no per-call record names it), so for this event the mechanism is the documented one and not a measured one. **Consequences seen:** (1) `odds-site-drift` went red at 17:40Z (run 47881603033, `gap-grows-while-spending`), the first red in its last 30 runs. Its FAIL text names the KV lost-update and an atomic counter, which cannot apply to a day whose store is D1 (its own log prints `store : d1`), so the red reads as a regression that is not one; the watch already stores `degraded_open` in every sample (`scripts/watch-odds-site-drift.mjs`, `sampleFrom`) and never reads it. (2) The day counter under-counts real vendor spend by the same 6, inside every watch's tolerance (50 or more). Evidence: `outbox/odds-site-drift-red-2026-12-07.json`. **Held, with its unblock (Rule 74).** The guard-side fix (the charge reports back to its reconcile) changes `chargeOdds`, the wrappers and `reconcileOddsCredit`, the path of every odds fetch, for a 6-credit effect on a rare overload: it needs the owner's go. The cheaper fix is watch-side and needs no guard change: `odds-site-drift` subtracts the interval's growth in witnessed degrade credits before it judges, and prints the witness beside the verdict (red first, mutants, Rule 90); it needs the owner's go to touch the watch. Verify when either is made: on a day with a witnessed degrade event of N credits and a gap of exactly -N the watch reads a named "explained by degrade-open" outcome and exits 0, and on a gap larger than the witness it still reads `gap-grows-while-spending` and exits 1.
   **Built 2026-12-10, watch side only (the owner's "Net it"; commit `917cb18d`).** `scripts/watch-odds-site-drift.mjs` sets each interval's growth in `degraded_open.credits` against its growth in the gap before it judges (`witnessGrowth`, `deltas`, `clampWitness`, `driftVerdict`), prints the witness beside the verdict (a `degrade-open   :` line, a note per interval, and a NETTED block that says the witness is a ceiling), and adds one outcome, `explained-by-degrade-open`, which exits 0. **Not built:** the guard-side fix (the charge reports back to its reconcile) is still held for its own go. **Premises, each tried with one command before the build (Rule 100):** the committed series reads gap 0 at 04:49Z and 6 at 17:40Z on 12-07 with the witness 0 and 6 credits, so the growth is equal; on 12-09 it reads the witness 0 to 26 credits (5 events) with the gap 0 at both ends, so the witness is a CEILING on what degrade-open can explain and the netting is taken only where the gap grew and never above either figure; `deltas`, `clampWitness` and `driftVerdict` have no caller outside the watch (`grep` over `scripts/` and `.github/`); `sampleFrom` already stored the field. **What it does not do:** it cannot see a drift no larger than the witness while it is being netted (the log says so), it nets nothing for an end that is absent, unreadable or went backwards, and it does not change the FAIL texts' story (follow-up below). **Evidence** (`outbox/odds-site-drift-netting-2026-12-10.json`, `outbox/odds-site-drift-netting-evidence-2026-12-10.log`): the new run check, 12 cases of the whole watch against a stub relay, on the UNCHANGED watch passes 4 and fails 8, each failing for the new behaviour (a first run failed all 12 on a log-name pattern of mine, found by reading that output); on the netted watch 12 of 12. The self-test went from 36 to 80 assertions. `mutate-odds-site-drift.mjs --with-run` went from 12 to 36 mutants, all caught (D5 re-anchored; N1 to N15 in the pure functions; R1 to R9 in the wiring, which only the run check sees). A new `guards.yml` step runs all three on every push. **Verify, as the held text asked:** on a gap of exactly N with N witnessed the run reads `explained-by-degrade-open` and exits 0 (run-check case 1, the 12-07 figures), and on a gap larger than the witness it reads `gap-grows-while-spending` and exits 1 (case 2). **Live proof: STAGED (Rule 74).** Staged: the first scheduled `odds-site-drift` reading after a real witnessed event whose gap grew. Blocked by: events do come (12-07 one, 12-09 five) but 12-09 shows the witness can rise with the gap flat, which reads `inconclusive` and proves only that the witness is not netted where nothing grew. Unblocked when: a committed `outbox/odds-site-drift-2*.log` carries a `degrade-open   :` line with events above 0 and an interval whose `gapD` is above 0. Verify: `grep -l NETTED outbox/odds-site-drift-2*.log` names that log, and `grep -h 'verdict:' <it>` reads `explained-by-degrade-open`, or `gap-grows-while-spending` with `Netted before judging` in the FAIL text if the gap exceeded the witness. The daily read (`trig_01Br5AvFmbTB5RbMVKGe4JWE`) looks for it.

   **Live proof, PROVEN 2026-12-13 (the unblock above is met).** The scheduled run 49159782488 (`outbox/odds-site-drift-2026-12-13T2028.log`, 20:28:30Z) is the first committed log with a `degrade-open   :` line above 0 events (8 events, 48 credits, last 06:45:35.981Z) AND an interval whose `gapD` is above 0: `03:23  20:28  usedD 455  gapD 6  explained-by-degrade-open  degrade-open +12 witnessed: covers 6 of the 6 gap growth`. The series verdict reads `explained-by-degrade-open  over 1 interval(s) of 2 same-day sample(s)`, the run concluded `success`, and the NETTED block names the 6 credits and says again that the witness is a ceiling. The two ends: 03:23Z used 21, by-site 21, gap 0, witness 6 events and 36 credits (`outbox/odds-site-drift-2026-12-13T0323.log`, one sample, no interval); 20:28Z used 476, by-site 482, gap 6, witness 8 events and 48 credits. **Why it is the first:** five committed site-drift logs carry a `degrade-open` line (2026-12-11 02:06Z to 2026-12-13 20:28Z); three read `none witnessed today`, the 03:23Z log had the witness above 0 with a single sample, and this one has both. `grep -l NETTED outbox/odds-site-drift-2*.log` names exactly this log; `grep -h 'verdict:'` on it reads `explained-by-degrade-open`. The daily read of 2026-12-13 20:02Z found `grep -l NETTED` empty; the run landed 26 minutes later and a follow-up read it at 21:01Z. **Not shown (Rule 91):** that the 6 credits ARE the degrade-open credits. The witness is a ceiling (12 credits witnessed in this interval against a gap of 6; on 2026-12-09, 26 against a gap of 0), so a drift of that size would hide here, as the log itself says. The red branch (`gap-grows-while-spending` with `Netted before judging` when the gap exceeds the witness), the `inconclusive` branch and the backwards or unknown witness stay proven offline only (run-check cases 1 to 12). The guard-side fix and the wording follow-up below are unchanged and still held for the owner's go.

   **Follow-up to this item, filed 2026-12-10 and not built (Rule 87.4; BUILD-ON-A: it is the same watch and this item's consequence (1) already names the first defect, so it is written here and not as a second document).** Two defects of the watch's WORDS, both measured on 2026-12-10, both left alone by the netting because they are not the netting (Rule 69). (a) Both FAIL texts tell the KV story: `odds:daily:* is get-then-put on KV` and `The fix is an atomic counter`, two lines under `store    : d1`. On a D1 day the two counters share one transaction (Task 2), so a gap the witness does not cover is what this watch now exists to catch: either `batch()` is not one transaction, or a charge reached one counter by a path the witness does not record. Telling a reader to build an atomic counter that already exists points the diagnosis the wrong way. (b) A same-day interval whose `source` differs (kv then d1) prints `undefined  undefined   gap-grew-while-spending` in the table while the series verdict refuses it (`verdict: no-data`, `refused  : 1 interval(s) straddling the KV -> D1 cutover, not merged`); measured on the unchanged watch and on the netted one, identical. **Probe block:** `grep -n 'get-then-put on KV' scripts/watch-odds-site-drift.mjs` (one hit, the gap-grows FAIL block) and `grep -n 'atomic counter' scripts/watch-odds-site-drift.mjs`; for (b) a run-check case with two same-day samples whose `source` differs. **Tasks:** (1) red first: run-check cases for a red on a D1 day (its text must not contain `get-then-put on KV` or `atomic counter`, and must name the batch premise and the uncovered credits) and on a KV day (today's text stays), and for a mixed-store interval (its table row must say it was refused and must not print `undefined` or a verdict); (2) make the text a function of the store the run read, and refuse the mixed row in words; (3) a mutant for each decision, run with `--with-run`; (4) the outbox manifest. **Done condition:** the new cases are red on `917cb18d` and green after, `grep -c 'atomic counter'` over a D1-day FAIL printed by the run check is 0, and the harness reports every mutant caught. **Held, with its unblock (Rule 74):** the hold above says touching the watch needs the owner's go; that go named the netting, so this needs its own. Unblocked when the owner says to build it.
3. **`kept` overstates on `error` tally rows when the refund has landed.** In
   `_reconcileOddsCredit` the KV mirror loop has no inner try, so a throw
   there reaches the outer catch and records state `error` after the D1
   refund batch committed; `creditsKeptBy('error')` then counts the full
   estimate. Rows seen: getWCPregameLambdas 10-18 (n 2, kept 8),
   handleCFLOddsProbs 10-14 and 10-22 (n 1, kept 6 each). Source-read;
   whether each refund landed is UNVERIFIED.
   **Measured 2026-11-07, the first measurement of whether the refund landed.**
   `handleCFLOddsProbs` rows in state `error`, cache `HIT`, kept 6 each: 1 call
   at the 09:20Z site-drift reading, 20 by 17:03Z, still 20 at 18:34Z
   (`GET /budget/odds`). The test: `used` against the sum of `credits_kept`
   over the cells that are NOT `error`. 09:20Z: used 36, kept 42, 42-6 = 36.
   17:03Z: used 468, kept 588, 588-120 = 468. 18:34Z: used 528, kept 648,
   648-120 = 528. 2026-11-06, which had no `error` rows: used 282, kept 282.
   In all four readings `used` equals the kept of the non-`error` cells
   exactly, so those estimates are not in `used`: the D1 refund landed and only
   the tally overstates (`credits_kept` 648 against `used` 528 today). Coverage:
   four readings of one site on two days. The cause of the throw is unread (the
   tally stores no `note`), and the KV mirror is the only step after the D1
   batch, so the source-read account stands but is not proven. For the CFL
   experiment: read an `error`/`HIT` row as a cache hit whose refund landed,
   not as a receipt. Not fixed: 11-08..11-23 is the VOID window above.
   **Same commit:** `scripts/check-odds-reconciled.mjs` (deploy.yml:428)
   pins "a KV failure is reported, not thrown" as state `error`. The fix has
   to tell a refund that landed from one that did not, and keep reporting the
   second as `error`. **Declare it:** moving CFL rows from `error` to
   `reconciled` changes the CFL experiment's "receipts" even before 11-08, so
   add a dated line to `outbox/odds-cfl-season-end-prediction-2026-10-18.md`,
   as option 1 did. It also moves a published figure (the 09-16 Task 2 row
   `getWCPregameLambdas | 0 | 108 | 8`). If item 5 moves the sentinel off KV,
   the mirror has no reader left and removing it may beat wrapping it.

   **Built 2026-11-08, PARKED (nothing landed: `reconcileOddsCredit` is in the VOID list above).** Evidence, all in `outbox/` with the prefix
   `odds-reconcile-landed-refund-` and the suffix `-2026-11-08`: `red-at-head` (the new check against 67b3f19: **26 of 42 pass, 16 fail**; its A1, a cache
   hit with the refund landed and the mirror throwing, reads state `error`, credits_kept 6 against used 0, the live 648-against-528 shape; its A3, receipt 10
   against estimate 6, shows the overstatement is also an UNDERstatement), `green-after` (**42 of 42**), `mutants` (**20 of 20 caught**, each by the case meant
   to), `sweep` (every `check-*`/`mutate-*` command of deploy.yml and guards.yml run on both trees: identical exit codes except the two new scripts), `patch`
   (6 files, 450 insertions, 7 deletions; `git apply --check` clean on main b9edf45). Two independent reviews, 74 agents, in the session doc.
   **The fix** is one flag in `_reconcileOddsCredit`: `landed`, true only once the D1 correction batch RESOLVES, and the KV mirror in its own try. With
   `landed` a mirror failure is a log line and a fixed `note` and the state stays what the receipt says; without it the throw reaches the outer catch exactly
   as before. A 1,120-cell factorial against HEAD found the patch changes behaviour ONLY where the batch resolved and the mirror threw (96 cells), and the D1
   ledgers and KV byte-identical in all 1,120. **Correction to this item's own text:** the mirror is not the only step after the D1 batch; `_bumpSite` also
   runs there and is safe only because it swallows its own errors (check case A5).
   **What changed on the way, because a review found it:** the first version also flipped a REJECTED correction to `error`. That regressed a case HEAD got
   right (D1 can reject a write whose commit it could not confirm, so the tally then read the estimate against a corrected ledger), changed the report of a
   degraded-open charge, and went beyond this item's words ("keep reporting the second as `error`" is about what is reported today). It was removed.
   **KNOWN, pinned in the check and NOT fixed:** C, the correction rejected before it committed with the mirror fine, reads `cache-hit` while `used` holds the
   estimate (the mirror image; HEAD identical); G2, a batch that commits and then rejects with the mirror throwing, reads `error` with the ledger corrected (HEAD
   identical); **H, moved by the fix:** across 00:00Z (charge on day D, reconcile on D+1) the tally reads `cache-hit` kept 0 against used 6 where HEAD read
   `error` kept 6 = used 6 by coincidence, the ledger identical in both; K, see item 2. `landed` means the batch RESOLVED, not that the correction reached the
   charged day. **UNMEASURED:** whether real D1 ever rejects a batch it committed.
   **LANDING, all in ONE commit, only after the verdict commit and on the owner's go:**
   1. Not in 2026-11-08..11-23. The judge's VOID check is `git log --since=2026-11-08` with no `--until`, so land only after the judge's verdict commit
      EXISTS, by artifact and not by time: `git fetch && git log origin/main --since=2026-11-24T14:00:00Z --format='%h %cI %s' -- outbox
      docs/CC-CMD-2026-10-18-odds-counter-internal-then-calendar.md docs/CC-CMD-2026-10-18-odds-charge-survives-cancellation.md` must list it, and the new
      outbox document must name H-whole, H-none and M. A re-judge after landing must pass `--until=2026-11-23T23:59:59Z`.
   2. A line below this list, `OWNER GO item 3 landing: <date>`, recorded from the owner's own words. Without it: report once and stop.
   3. A REAL `git apply` of the patch on a clean clone of current main (`--3way` if a context line moved; the likely one is the single `// SCOPE-EXCLUDES:`
      line in `scripts/check-odds-reconciled.mjs`: take the CURRENT line and append both new script names). Then run EVERY check and mutate command of
      deploy.yml and guards.yml, not a keyword subset (`check-scope-claims` was invisible to one), and compare with the same run on main: no exit-code
      differences.
   4. Declare in the same commit, anchoring every edit on text, not line numbers: a dated line in `outbox/odds-cfl-season-end-prediction-2026-10-18.md`;
      Notes in `docs/CC-CMD-2026-10-13-vendor-residual-window.md` (the done-condition 5 wording that an `error` call's kept is an intent with no standing
      charge, and the data-point sentence "the reconcile threw after its refund landed"), `docs/CC-CMD-2026-10-18-odds-charge-survives-cancellation.md`
      (the `stranded` figure) and `docs/CC-CMD-2026-09-16-odds-spend-attribution.md` (the published row `getWCPregameLambdas | 0 | 108 | 8`, which
      `scripts/measure-odds-consumer-demand.mjs` generates by summing every state including `error`); `scripts/analyze-cfl-reconcile-gap.mjs` (the comments
      above `stranded` and above the `recErr` fixture) and the mutant description in `scripts/mutate-analyze-cfl-reconcile-gap.mjs`, then
      `node scripts/analyze-cfl-reconcile-gap.mjs --self-test && node scripts/mutate-analyze-cfl-reconcile-gap.mjs` (editing the analyzer also triggers
      `runner-read-guards.yml`); the two old readings in `HANDOFF.md` superseded by the new entry; `docs/CC-CMD-2026-10-23-odds-spend-without-need.md`'s
      pointer into this item re-anchored by text. Put the deploy run's UTC creation time and **2026-11-25 as the first clean UTC day** in each: the tally key
      is `(day, site, state, cache)` with no version, so on the landing day one `error` cell mixes rows written under both readings. Before the deploy an
      `error` row could mean "the mirror threw after the refund landed" OR "the correction did not land" (the measured CFL rows were the first); after it
      an `error` row means the correction did NOT land. The analyzer's `stranded = by_site - (credits_kept - credits_kept of the error rows)` stays right
      for both.
   5. A Rule 67 session doc, a HANDOFF entry, and the item 5 decision (once the sentinel moves off KV the mirror has no reader: wrap it, or remove it).
   6. After the deploy, read `GET /budget/odds` on a day with `error`/HIT CFL rows: `used` against the sum of kept over ALL cells should now be equal. Record it.
   The follow-up that checks steps 1 and 2 and lands only if both hold is trigger `trig_01FFUveETSUTJeuudarUh5h7` (2026-11-24T16:30Z, this session).
   OWNER GO item 3 landing: 2026-11-24 (the owner's answer "Go: land item 3", chosen at about 16:40Z to the question put once by the run of `trig_01FFUveETSUTJeuudarUh5h7`: "Land item 3 of the odds accounting-edges CC-CMD (reconcile landed-refund patch) on field-relay-nba main now?", asked with the evidence below and the known gaps C, G2, H and K)
   **LANDED 2026-11-24.** Step 1: the verdict commits `0f35c96` and `1cdc521` (2026-11-24T14:41Z) exist and `outbox/odds-cfl-season-end-judgment-2026-11-24.md` names H-whole, H-none and M. Step 2: the line above.
   Step 3: a real `git apply` of the patch on a clean checkout of main (`05d78b9`), no `--3way` (no context line had moved; none of the four files the patch shares with others had changed since `de53ab7`). The new check against main's own `src/budget-helpers.js`: **26 of 42**, 16 fail; patched **42 of 42**; `scripts/mutate-reconcile-refund-landed.mjs` **20 of 20 mutants caught**. Every runnable step of `deploy.yml` (every step before "Deploy to Cloudflare Workers") and of `guards.yml` was run on both trees: deploy job **125 pass on main, 126 patched** (the one new step), guards job **58 pass on main, 59 patched** (the same step), 5 and 3 steps skipped on both because they read secrets, and ONE step red on both trees: "every BSD frame the contract declares matches the captures" (`HTTP 0`: it reads the live relay and this sandbox's proxy answers 403; it was green on the runner for main, `Repo guards` run 45439264942). One more difference appeared in the first, concurrent run and is explained, not dismissed: `check-deploy-commit-results.sh` was red on the patched tree only, passes 3 of 3 idle on each tree and 59 of 59 in the second (sequential) sweep on current main, and goes red on MAIN's tree too when eight copies run at once (12 of 16 red on main, 17 of 24 on the patched tree): a load sensitivity of that check, filed in `docs/CC-CMD-2026-11-24-commit-results-check-load-sensitive.md`, not a result of the patch (the patch adds nine lines to `deploy.yml` and `guards.yml` each, none near that step).
   Step 4: the declarations are in the prediction document (a dated line), in `docs/CC-CMD-2026-10-13-vendor-residual-window.md` (a Data points bullet), `docs/CC-CMD-2026-10-18-odds-charge-survives-cancellation.md` (beside "The figure"), `docs/CC-CMD-2026-09-16-odds-spend-attribution.md` (under the table with the `getWCPregameLambdas | 0 | 108 | 8` row), in the comments of `scripts/analyze-cfl-reconcile-gap.mjs` and the description of mutant B1 in `scripts/mutate-analyze-cfl-reconcile-gap.mjs` (self-test 41 of 41, mutation harness 35 of 35, run on the landed tree), in `HANDOFF.md` (the four old readings marked in place) and in `docs/CC-CMD-2026-10-23-odds-spend-without-need.md` (the pointer into this item, re-anchored by text). Each says that from the deploy of the landing commit an `error` row means the correction did NOT land, and that **2026-11-25 is the first clean UTC day**; the deploy run's id and exact UTC creation time are in HANDOFF.md, entry "item 3 landed" (a run cannot be named inside the commit that creates it).
   Step 5, the item 5 decision: **wrap, done by this patch** (the mirror has its own `try`; a mirror failure is a log line and a fixed `note`, never a state). **Removal is NOT decided here and is item 5's:** `src/stale-data-sentinel.js` still checks `odds:daily:<day>` (line 178) and `odds:credits:<month>` (line 183) in KV, which only this mirror writes, so the mirror still has its one reader until item 5 moves the sentinel; item 5 stays FILED in this CC-CMD and owns that decision.
   Step 6, read 2026-11-24T17:58Z after the deploy (run 45451778176, success 17:53:04Z): `used` 99 against 111 summed over all cells; the 12 is one `handleCFLOddsProbs`/`error`/`HIT` cell (n 2) with CFL `by_site` 0, and without it the sum is 99. NOT a pass and not a failure: 2026-11-24 mixes both readings and the table has no timestamp. **The first clean day was read 2026-11-26T18:00Z by `trig_01KC5tUhpNqFhCqF5mz84sUS`: PASS** (`used` 144 = 144 summed over all cells for 2026-11-25, no `error` cell, 25 cache-HIT CFL rows; the fixed case did not occur that day, so this is a consistency read, not proof it was exercised live; `outbox/odds-item3-first-clean-day-2026-11-25.md`). Detail: `HANDOFF.md`, the item 3 entry's Update bullet.
4. **A guard refusal in the dead-hour odds backfill marks the date tried for
   30 days.** `runOddsBackfillForDate` treats `guarded: true` like a miss
   (`if (!ok) { oddsSkipped += …; continue; }`) and returns
   `odds_populated 0`; the cron then writes the 30-day tried key.
   Source-read only. It may be inert: `change_log` source `odds_api` has no
   opening rows in the 03-09Z dead hours since 10-13.
   **Constraints:** read `guarded` in `runOddsBackfillForDate` and its cron;
   do not change `fetchSportOddsHistorical`'s refusal shape (09-16 What NOT to
   do). Join misses stay on the tried path (the cron's F2 rule); only
   refusals are exempt. Do not touch the row SELECT
   (`docs/CC-CMD-2026-08-25-misjoined-opening-odds.md`,
   `check-opening-odds-not-at-finalisation.mjs`). This function is also the
   third `findOddsForRow` caller in
   `docs/CC-CMD-2026-10-21-historical-closing-join-misses-four-sports.md`,
   which may cut its purchases; design the two together.
   **Designed together, 2026-10-23:** the 10-21 change adds `start_time` to
   both of this function's SELECTs and nothing else; the WHERE and the
   unguarded finality stay. It refuses a line captured after the row's
   kickoff as a skip, like a miss, so a date with only such rows is still
   marked tried (right: they never become pre-kickoff). It does not touch the
   guard refusal or the tried key, so this item is unchanged by it.
   **Added 2026-10-28 (review of Task 3):** the 1,800 per-site cap on
   `fetchSportOddsHistorical` is a second way for this function to be refused, with
   no spend, so a capped day stamps the date tried for 30 days exactly as a day
   veto does; `pickNextOddsBackfillDate` ignores the marker, so the cursor stalls on
   the oldest date and logs `skipped_tried`. Reproduced by a reviewer from the
   source; still UNVERIFIED on a live capped day.
5. **The stale-data sentinel watches KV counters the guard no longer
   charges.** `src/stale-data-sentinel.js` checks `odds:daily:<day>` and
   `odds:credits:<month>` in KV; since the D1 move those are written only by
   reconcile's mirror, clamped to "0". Live: `kv_used 0` while D1 `used` 462.
   Design it with item 3: the reconcile KV mirror is the only writer of these
   keys. `docs/CC-CMD-2026-10-23-odds-docs-stale.md` cannot absorb it (comments
   only; this needs a behaviour change).

## TASK 0

For each of items 2-5: one command that reproduces it at HEAD (the harness
for 2-3 imports `src/budget-helpers.js` against node:sqlite; 4 by reading the
KV cursor through a relay route if one exists; 5 by the sentinel's own
output). Record each. Drop any that does not reproduce.

## TASK 1

One commit per item that reproduces, each with a check that is red before,
green after, and a mutation that restores the defect, and with the pinning
gate named under its item changed in the same commit.

## Done condition (Rule 90 artifacts)

TASK 0's four outputs here; for each item built, its check red at the parent
and green after, mutations caught; nothing landed before 2026-10-25 11:07Z or
in 11-08..11-23.
