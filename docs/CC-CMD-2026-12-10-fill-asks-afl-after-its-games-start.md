# Claude Code Command — the targeted fill asks the vendor for AFL at noon UTC, after most of an AFL date's games have started

**Date:** 2026-12-10
**Repo:** field-relay-nba
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (fill correctness; spends credits only on the owner's number)
**Confidence gate:** >= 95 before any commit
**Status:** FILED 2026-12-10, not built. Filed from the AFL probe in `docs/CC-CMD-2026-12-05-matcher-leaves-48-games-unpriced.md` (Results, continued, 2026-12-10), under BUILD-ON-A: that CC-CMD's scope is the matcher and says not to touch the request shape, so the request hour is this document's. **Held, with its unblock (Rule 74):** the code is unblocked; any purchase needs the owner's number, and none is proposed before the free dry run after the build lists the pairs.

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

## Relationship to the other CC-CMDs

`docs/CC-CMD-2026-12-05-matcher-leaves-48-games-unpriced.md` owns the matcher and found this; its AFL lines point here. `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md` owns what a fingerprint covers: the query hour is part of `params_fp` already, so this adds a value, not a field. CFB, IPL and the one Champions League pair stay with the matcher CC-CMD, unmeasured.
