# Claude Code Command — the targeted fill asks the vendor for AFL at noon UTC, after most of an AFL date's games have started

**Date:** 2026-12-10
**Repo:** field-relay-nba
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (fill correctness; spends credits only on the owner's number)
**Confidence gate:** >= 95 before any commit
**Status:** DONE 2026-12-10. **Built** (commit `a287b24c`), **dry-run proven on the real ledger**, and **bought on the owner's `go 500`**: all 25 AFL pairs asked at 00:00Z for 500 credits, 49 of 50 games priced, the vendor's counter +500 exactly (Results, below). **One residual, with its unblock (Rule 74):** `opening_odds` for the 49 games is stamped by `syncOddsToGameTables` inside the next scheduled `odds-backfill`, which spends if dispatched, so it is read and not forced (verify command in Results). Filed from the AFL probe in `docs/CC-CMD-2026-12-05-matcher-leaves-48-games-unpriced.md` (Results, continued, 2026-12-10), under BUILD-ON-A: that CC-CMD's scope is the matcher and says not to touch the request shape, so the request hour is this document's.

## What was measured (2026-12-10, 20 credits, a number the owner delegated)

`scripts/targeted-odds-fill.mjs:332` asks the vendor's historical endpoint for `${p.date}T12:00:00Z` for every sport, and `REQUEST_SHAPE = 'us|h2h,totals|12'` (line 58) is the ledger's `params_fp`. AFL games start between 03:15Z and about 11:30Z, so at noon the vendor's list holds only the games still running and the next day's. One date was fetched twice and reproduced offline with `matchSlate`:

| snapshot asked | events listed | of the date's 3 games | `matchSlate` | h2h |
|---|---|---|---|---|
| `2026-05-16T12:00Z` (the fill's own) | 4 | 1, in play (`Western Bulldogs @ Carlton Blues`, 09:35Z) | stage 1: 1 of 3, 2 unmatched | the one game has none |
| `2026-05-16T00:00Z` | 6 | 3 | stage 1: 3 of 3, none ambiguous or refused | 2 bookmakers each |

The names were never the problem: `North Melbourne Kangaroos`, `Melbourne Demons` and `Hawthorn Hawks` read against `North Melbourne`, `Melbourne` and `Hawthorn` with no alias, in one slate. Every AFL archive row has `start_time` NULL (138 of 138 through 2026-07-03), so the kickoff gate has never judged an AFL pair.

The ledger by weekday (free, `outbox/` logs and D1) fits a query hour: of the 33 AFL pairs, the 8 `complete` ones are Thursdays and Fridays and none is a Saturday, Sunday or Monday; 7 of the 8 `none-in-window` are Sundays and the eighth is the 06-08 holiday Monday. The AFL classes are `complete` 8 (9 games), `no-market` 3 (4 games, 1 priced), `none-in-window` 8 (16), `partial` 3 (9, 3 priced), `priced-zero` 8 (14) and `vendor-exhausted` 3 (11): **25 pairs, 50 unpriced games, 500 credits to retry at 20 a pair** (two markets, one region, `PER_CALL_COST`).

## Probe block (run these first, at current HEAD; Rule 87.1 and 68)

```
git log --oneline -5
grep -n "REQUEST_SHAPE\|T12:00:00Z" scripts/targeted-odds-fill.mjs           # lines 58 and 332
node --input-type=module -e '
import fs from "node:fs";
import { matchSlate } from "./src/odds-name-match.js";
for (const file of ["outbox/fixture-afl-2026-05-16.json", "outbox/fixture-afl-2026-05-16-at0000.json"]) {
  const f = JSON.parse(fs.readFileSync(file, "utf8"));
  const r = matchSlate(f.archive, f.vendor, f.date);
  console.log(file, "stage1", r.stage1, "unmatched", r.unmatched, "pool", r.poolSize);
}'                                                                           # expect: stage1 1 / unmatched 2, then stage1 3 / unmatched 0
```

## Premises, each with the one command that tests it (Rule 100)

| premise | status | the command |
|---|---|---|
| The noon snapshot lists only some of an AFL date's games | HOLDS 2026-12-10 for 2026-05-16 (1 of 3) | the probe block above; the vendor's own list is in `outbox/fixture-afl-2026-05-16.json` |
| A pre-kickoff snapshot lists all of them, each with an h2h line | HOLDS for 2026-05-16 (3 of 3, 2 bookmakers each) | `outbox/fixture-afl-2026-05-16-at0000.json`, field `h2h_books` |
| The matcher reads AFL names without an alias | HOLDS for the clubs on that payload; `Gold Coast Suns` is UNSEEN | `matchSlate` over the fixture |
| The other 24 non-complete AFL pairs have the same cause | **UNMEASURED**; consistent by weekday | the free dry run after the build, then one pair bought at the new hour with the owner's number |
| A different hour for AFL leaves every other sport's ledger rows alone | UNTESTED, and the design depends on it | the dry run before and after the build prints the same non-AFL plan |
| Other sports whose games start before noon UTC are affected (IPL has a 10:00Z start; its one `priced-zero` pair is 20 credits) | **UNMEASURED** | not bought by this CC-CMD |

## The design

A per-sport query hour, and only AFL changes. `REQUEST_SHAPE` is the ledger's `params_fp`, so a pair measured under another shape expires by itself and re-enters the plan: giving AFL its own shape (`us|h2h,totals|00`) re-opens exactly the AFL rows, and the rows of every other sport keep `us|h2h,totals|12` and stay as they are.

- `QUERY_HOUR` is a small frozen table keyed by the archive's lower-case sport label, with `'12'` as the default; the one entry is `afl: '00'`. `00:00Z` is 10:00 in Melbourne, before the first AFL bounce of any day.
- The request URL and the ledger's `params_fp` both read the same function of the sport, so the hour that is asked and the hour that is recorded cannot differ.
- The plan, the dry-run log and the ledger row carry the hour per pair.

## Constraints that bind

- Scope: `scripts/targeted-odds-fill.mjs` and its checks and harnesses (`scripts/check-dead-pairs.mjs`, `scripts/mutate-dead-pairs.mjs`, `scripts/check-fill-spend.mjs`, `scripts/mutate-fill-spend.mjs`), and nothing in `src/`. The matcher, the kickoff refusal (owner ruling 2026-10-19), the credit cost and every cron stay as they are.
- A call at another hour is still one call: `PER_CALL_COST` and the spend log are unchanged. The fill's spend log (`odds_fill_spend`) is what the two odds watches subtract; a fill that records its own calls keeps both watches honest.
- Rule 13, the callers of the request shape: the fill's own plan, `FP_NOW`, the ledger SELECT and INSERT, `scripts/seed-dead-pairs.mjs` (the restamp), and the two checks above.
- The existing route `GET /archive/odds-backfill?snapshot=HH:MM` already takes a time of day for a match that kicked off before noon (`docs/CC-CMD-2026-11-22-epl-rows-left-unpriced-by-c-palace.md`); the fill is the one caller without it.

## Tasks

1. Probe block, as above. Rule 87.1.
2. Red first (Rule 90): in the check for the ledger fingerprint, an AFL pair asked at noon reads as the old shape and one asked at `00` as the new; the plan for a sport with no entry is byte-identical to today's. Watch them fail on the current file.
3. Build the table and the function; thread the hour through the URL, `FP_NOW` and the ledger row.
4. Mutants, each anchor asserted unique and applied: the table is ignored (always noon); the URL reads the table and the fingerprint does not; the fingerprint reads it and the URL does not; the key is case-sensitive; another sport gets the AFL hour.
5. The free dry run with `sport=afl` (`apply=false`): the 25 non-complete pairs and nothing else re-enter the plan, at `00`, and a dry run with no sport filter lists the same non-AFL pairs as before the build.
6. Report the plan to the owner with the recommended number. A first purchase of **one** Saturday pair (20 credits) is the cheapest test of the 24 unmeasured pairs; the whole set is 500.
7. Outbox manifest last (Rule 87.5): the commit, the dry-run log, the before and after plan diff, and, after any purchase, the D1 read of the priced games and the vendor's counter.

## Done condition (artifacts, Rule 89)

1. The check and the harness pass with the new cases, and each new case failed on the old file first (the failing output is committed).
2. The dry run lists the 25 AFL pairs at `00` and prints the same non-AFL plan as before (a diff, not a sentence).
3. After the owner's credits: the games the vendor lists read priced in `odds_history`, the ledger rows carry the new `params_fp`, and the vendor's counter moves by exactly the plan.

## Results, 2026-12-10 (built; no credit spent)

**What was built** (commit `a287b24c`; the lib is `scripts/lib/dead-pairs.cjs`, a dependency of the fill, and `src/` is untouched). `QUERY_HOUR` is a frozen table, `afl: '00'`, default `'12'`, read through `queryHourFor` (case-insensitive, own properties only) and `requestShapeFor`. The vendor URL, the ledger row's `params_fp` and the plan's known-dead test (`stillDead`, `weigh`, through `paramsOf` and the run's `params_for`) all read the same function of the sport, so the hour asked and the hour recorded cannot differ. A `params_for` that answers with anything but a non-empty string is refused, because read as "a different shape" it would re-buy every dead pair. A pair asked at another hour says so in the plan and in its result line; the log says which hours the run asks for. The mutation harness's three anchors that this rewrote (D5, N7, WF2) were re-anchored.

**Red first, then green** (`outbox/afl-fill-query-hour-evidence-2026-12-10.log`, sections 1 to 3). The check's new assertions on the unchanged lib and fill: 173 ok and 29 FAIL of 202, none of the 29 labels in the check at `83e7d1ea`. A new `scripts/check-fill-run.mjs` runs the REAL fill with `--apply` in a child process whose `fetch` is a stub (an in-memory SQLite for D1, the two AFL payloads of the probe for the vendor), because nothing could execute the loop body without spending credits. On the unchanged fill it reproduces the defect, 13 of 22 red: the AFL pair is asked for `2026-05-16T12:00:00Z`, prices `[0, 3, "priced-zero"]` and no AFL row reaches `odds_history`. Green: check 201 of 201, run check 22 of 22, `node scripts/mutate-dead-pairs.mjs` 141 of 141 (Q1 to Q18 pin the table, the lib and the lines of the fill; FR1 to FR7 are caught only by running the script, among them the two half-built shapes: a table that moves the URL and the row but not the plan, and one that moves the plan but not the row).

**Done condition, item by item.**

1. The check and the harness pass with the new cases, each of which failed on the old file first, and the failing output is committed: MET.
2. The dry run lists the 25 AFL pairs at 00:00Z and prints the same non-AFL plan as before: MET, as a diff (evidence log, section 5; free runs 48648879865 before, 48655302716 and 48655492153 after, on the real D1). Pairs skipped as known-dead 33 to 19: the 14 that left are all AFL and the 19 that stayed are identical entry for entry. Pairs still lacking a row 25 to 39 (+14), projected cost 500 to 780 credits (+280 = 14 x 20), games the plan could still pay 49 to 82 (the 32 outside AFL are the same before and after). `--sport=afl`: **25 pair(s), plan 25 pair(s) = 500 credits, 50 games**, every printed AFL line marked `(asked at 00:00Z)` and the `ipl` line unmarked. The yield curve for AFL: 1 pair 4 games, 5 pairs 17, 10 pairs 28, 20 pairs 45, 25 pairs 50.
3. After the owner's credits, the vendor's list reads priced in `odds_history`, the ledger rows carry the new `params_fp`, and the vendor's counter moves by exactly the plan: MET 2026-12-10 (the purchase, below): 49 priced rows, 25 rows stamped `us|h2h,totals|00`, the counter 8,620 to 9,120.

**A defect found by the local sweep, not by the change's own checks.** `scripts/check-fill-run.mjs` names `api.the-odds-api.com` (the prefix its stub answers to), so `scripts/check-odds-calls-guarded.mjs`'s declared scope found a vendor-host script in neither list and the scope-claims step went red. It is now named in that script's `SCOPE-EXCLUDES` with the reason (the check replaces `fetch` and makes no call); the step, its self-test and `scripts/mutate-scope-claims.mjs` (6 of 6) pass.

**The recommendation, and why it is the first one and not the last.** The owner decides the number. I recommend **20 credits first**: `apply=true`, `sport=afl`, `max_pairs=1`, `budget=20` buys the heaviest AFL pair, `2026-05-09` (a Saturday, 4 games). The 24 other pairs rest on one measured date and a weekday pattern. The 8 complete pairs are Thursdays and Fridays. Of the 25 non-complete pairs (the dates are all in the dry-run logs: 14 on the skip list, 11 in the plan), 17 are Saturdays (8), Sundays (8) or the 06-08 holiday Monday, and 8 are Thursdays or Fridays: 3 `no-market`, which a different hour may not change, and 5 `priced-zero` or `partial`. The pattern is a majority and not a rule, so one pair at 20 credits measures the fix on a second date at the price of one call. If it prices most of its 4 games, the remaining 24 pairs are 480 credits (500 in all) for the 50 games, 10 credits a game, against 17 for the Bundesliga re-buy and 20 for the EFL Cup one. If it prices none, the cause is not only the hour, and the 480 is not spent.

**The purchase (the owner's `go 500`, 2026-12-10; `outbox/afl-fill-query-hour-evidence-2026-12-10.log`, section 6).** The owner named 500, the whole plan. I ran it in two steps under a stop rule set before the first call: stop and report if the first pair priced no game or its run did not balance, otherwise continue. Step 1, run 48658820416 (`apply=true`, `sport=afl`, `date=2026-05-09`, `max_pairs=1`, `budget=20`): the pair that was `vendor-exhausted` at noon priced **4 of 4** at 00:00Z (6 events listed, 6 in window, all 4 matched by name), 20 credits, the spend row balanced. Checked before step 2: the D1 ledger row read `us|h2h,totals|00`, `complete`; AFL targeted rows 13 to 17; the provider's counter 8,620 to 8,640 with the relay's own total unmoved. Step 2, run 48659005712 (`budget=480`, the other 24 pairs): 23 `complete` and 1 `no-market` (2026-05-30: 1 of 2 priced, one game the vendor lists with no h2h market), 45 rows inserted, 46 matched = 45 priced + 0 unpriced + 1 no-market (balances), 24 spend rows = 480 credits (balances). **Totals: 25 pairs, 500 credits, 49 of 50 games priced (10.2 credits a game), all 50 matched by name, none by elimination, none refused, none ambiguous.** The matcher needed no alias for any AFL club.
**Read back after the last call (free, independent of the logs).** D1 ledger: 24 `complete` and 1 `no-market`, all `us|h2h,totals|00`, `credits_spent` 500; the 8 pairs that were complete at noon still read `us|h2h,totals|12`. `odds_history`: AFL targeted rows 13 to 62 (+49), none with a missing or non-positive price. Spend log: AFL 33 to 58 calls and 660 to 1,160 credits; all sports 238 to 263 calls and 4,760 to 5,260 credits, which is what both odds watches subtract. The provider's counter (via `/budget/odds`, checked 22:06:09Z and 22:08:55Z): 8,620 to 9,120, remaining 91,380 to 90,880, while the relay's own day total stayed 199: **+500 exactly**. One AFL game of the 63 since 2026-05-09 has no price row, the no-h2h game.
**What this leaves, each with its check (Rule 74).** (1) `opening_odds`: 49 AFL games have a price row and `opening_odds IS NULL` (D1, 22:09Z); all 50 games that lacked a row had a NULL there before, and the 50th is the no-h2h game, which has no row to stamp from. `syncOddsToGameTables` stamps them inside the scheduled `odds-backfill` (cron `0 10 * * *`; the last five runs landed at 00:39Z on 12-10, 21:48Z on 12-08, 23:39Z on 12-07, 18:35Z on 12-06 and 18:40Z on 12-05); dispatching it would spend. Verify after a scheduled run later than 2026-12-10T22:09Z: `SELECT COUNT(*) FROM regular_season_games g WHERE g.sport = 'AFL' AND g.date >= '2026-05-09' AND g.opening_odds IS NULL AND EXISTS (SELECT 1 FROM odds_history h WHERE h.game_id = g.id)` reads 0. A read is armed. (2) The next scheduled `odds-daily-vs-vendor` window, which has this purchase in it: expect `tracks-the-bill` with the fill's share 500 and a residual near 20, the probe's two unrecorded fetches of earlier today; a `counter-under-counts` here would be a finding and read first.
Verify after a purchase, each with its artifact: `f=$(ls outbox/targeted-odds-fill-*.log | tail -1); grep -E 'asked at|credits spent|spend rows recorded' "$f"` prints `N/4 priced ... (asked at 00:00Z)`, `credits spent   : 20` and `spend rows recorded : 1 (20 credits)   = credits spent (balances)`; D1 `SELECT params_fp, klass, priced, wanted FROM odds_fill_dead_pairs WHERE sport = 'afl' AND date = '2026-05-09'` reads `us|h2h,totals|00`; the vendor's counter moves by exactly 20.

**Read back 2026-12-11, the two checks armed above (both green; Rule 89 artifacts).** (1) `opening_odds`: the scheduled `odds-backfill` run 48703242666 (created 2026-12-11T03:05:59Z, `success`, the only odds-backfill run of any event after the 22:09Z baseline) stamped all 49. D1 `change_log`, `source = 'odds_backfill'`, `field = 'opening_odds'`, AFL games since 2026-05-09, `ts >= '2026-12-10 22:09:00'`: **49 rows, 49 distinct games, 2026-12-11 03:06:12 to 03:06:28**, inside the run's own timeline (its log: `done: dates=1/1 games=25 credits=80` at 03:06:12Z, the sync line at 03:06:29Z). The check above, read about 20:10Z on 2026-12-11, reads **0** (it read 49 at 22:09Z on 12-10). Of the 63 AFL games since 2026-05-09, 62 carry `opening_odds` and 1 has no price row and a NULL, the no-h2h game of 2026-05-30; across every sport, games with a price row and a NULL `opening_odds` read 0. (2) The vendor window: `outbox/odds-daily-vs-vendor-2026-12-11T1456.log`, scheduled run 48807721800, 24.6 h: the vendor billed 765, the ledger 169, known CI spend 580 (26 runs) of which the targeted fill **500** (25 calls), residual **16** within 50, verdict **`tracks-the-bill`**. The prediction made at the purchase (500, a residual near 20) held. The log's own coverage line applies: one window, and the residual is an upper bound on the ledger's shortfall, not a measurement of it; the UTC-day diagnostic printed beside it (residual -80) is not the verdict.

**Not shown (Rule 91).** All 25 AFL pairs were asked and read; what was measured is those 25 dates, in the 2026 season to 2026-07-03, and nothing about a later AFL date. The one game the vendor lists with no h2h market (2026-05-30) is a fact about that game's market, not something a different hour changes, and it was not re-asked. IPL (one pair), CFB and the one Champions League pair are not touched by this change and stay with the matcher CC-CMD. The apply path ran for real against the stub (the check) and then against the real vendor and D1 in the purchase above.

## Relationship to the other CC-CMDs

`docs/CC-CMD-2026-12-05-matcher-leaves-48-games-unpriced.md` owns the matcher and found this; its AFL lines point here. `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md` owns what a fingerprint covers: the query hour is part of `params_fp` already, so this adds a value, not a field. CFB, IPL and the one Champions League pair stay with the matcher CC-CMD, unmeasured.
