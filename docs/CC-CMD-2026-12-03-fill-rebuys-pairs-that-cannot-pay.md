# CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** OPEN 2026-12-03. Filed while recording the owner-approved targeted fill of the same day (`outbox/cc-session-2026-12-03-targeted-fill.md`), because that fill left the next one a trap: its top two pairs are known to buy almost nothing. Nothing built yet; the build is unblocked and spends no credits until its last task asks for one.
**Scope:** `scripts/lib/dead-pairs.cjs` (the classifier), `scripts/targeted-odds-fill.mjs` (the plan ranking and the per-pair count it records), `scripts/seed-dead-pairs.mjs`, and their tests and mutation harness (`scripts/check-dead-pairs.mjs`, `scripts/mutate-dead-pairs.mjs`). **Do not touch:** `src/odds-name-match.js`, `.github/scripts/odds-backfill.js`, the Worker, any cron, `wrangler.toml`, the `PER_CALL_COST` constant, the request shape (`us|h2h,totals|12`).

## Why

The fill ranks pairs by how many games still lack an `odds_history` row, and buys the heaviest first at 20 credits a pair. For a pair that has already been bought, most of those games are ones the vendor has **no h2h market for**. They stay "lacking a row" for ever and keep the pair near the top of every plan.

Measured 2026-12-03:

| fact | source |
|---|---|
| The dry run's 7th pair was `2026-09-12 cfb`, 13 games | `outbox/targeted-odds-fill-20261203T202901Z.log` (run 47195392530) |
| That pair was bought on 2026-09-19 and priced 0 of 13: `95 event(s), 80 in window -> 12 by name + 0 by elimination, 0/13 priced`; the run's balance reads `matched but no h2h market: 15` and `events matched but unpriced: 0` | `outbox/targeted-odds-fill-20260919T032609Z.log` |
| That run read EVERY bookmaker for an h2h market: the all-bookmakers reader `6249bf9a` (2026-09-19T02:41:40Z) is an ancestor of the apply run's head `634ff045` (`git merge-base --is-ancestor`, exit 0) | git, workflow run 35418498902 |
| So 12 matched events carried no h2h market in any book at that snapshot: a fact about the vendor's data | the two rows above |
| The ledger's header calls the same pair "a bug in our reading, not an absence in their data" | `scripts/lib/dead-pairs.cjs`, lines 33-34 |
| The 2026-12-03 fill produced five more partial pairs, each with leftovers that are mostly no-market: `2026-09-19 cfb` priced 23 of 38 (36 matched, so 13 no-market, 2 unmatched), `09-26` 32 of 40 (5, 3), `10-03` 31 of 33 (2, 0), `10-10` 30 of 31 (1, 0), `10-17` 28 of 30 (2, 0) | D1 `odds_fill_dead_pairs` rows measured 2026-12-03T20:48:59Z to 20:49:19Z, and the run 47197392638 log |
| `partial` is not a dead class, so those five are not excluded and the next heaviest-first plan opens with `2026-09-19 cfb` (15 games) and `2026-09-12 cfb` (13): 40 credits for at most 3 recoverable games | `CLASS_KIND` in `scripts/lib/dead-pairs.cjs` has no `partial` |
| `noH2hMarket` is one counter for the whole run, so the fill cannot record which pair the no-market games belong to | `scripts/targeted-odds-fill.mjs:244`, `:327` |

The seed (`scripts/seed-dead-pairs.mjs`) wrote the 09-12 row with `matcher_fp: seeded-from-log-20260919`, which can never equal a real hash, so the row was history and never excluded. The matcher has also changed since (`src/odds-name-match.js`: `87e9235d`, `2824eb5d`, `6c8f4e7f`, `95a94ec8`, 2026-10-19 and 10-20), so a real matcher-class row from then would have expired anyway.

## Premises, each with the one command that tests it (Rule 100)

| premise | status | the command |
|---|---|---|
| `priced-zero` on 2026-09-12 cfb was "a bug in our reading", recoverable by a matcher fix | **REFUTED 2026-12-03**: the reader that run used already iterated every book, and 12 matched events still had no h2h market | `git merge-base --is-ancestor 6249bf9a 634ff045 && echo ancestor`, then the two log lines above |
| A re-buy of the same pair under the same request, reader and matcher returns the same events | UNTESTED. It follows from the endpoint serving a stored snapshot, and it is the reason `partial` pairs would be dead until `src/odds-name-match.js` changes. The one test costs 20 credits and the owner's approval: re-buy `2026-09-19 cfb` once and compare `priced` | the targeted-fill workflow, `sport=cfb`, `date=2026-09-19`, `apply=true`, only after the owner approves |
| Ranking by games-still-lacking-a-row is the right order | **REFUTED by the table above**: 28 games lack a row across the five partial pairs and 23 of them are no-market | `SELECT sport,date,klass,events,in_window,priced,wanted FROM odds_fill_dead_pairs WHERE measured_at >= '2026-12-03'` on D1 `field-archive` |
| The per-pair no-market count can be derived for the 09-12 seed from its log | HOLDS by arithmetic, and is an inference: the run's `events matched but unpriced` is 0, so every matched-and-unpriced game was no-market; 12 matched, 0 priced gives 12. The total 15 = 12 + 3 (the `09-03` pair: 11 matched, 8 priced) | the 09-19 log |

## PROBE FIRST (Rule 87, read from HEAD)

```
git log --oneline -5
sed -n '1,70p' scripts/lib/dead-pairs.cjs                     # CLASS_KIND, classifyPair
grep -n "noH2hMarket\|recordOutcome\|excludeDead\|sort((a" scripts/targeted-odds-fill.mjs
node scripts/check-dead-pairs.mjs && node scripts/mutate-dead-pairs.mjs
sed -n '1,60p' scripts/seed-dead-pairs.mjs                    # the seed's claim about what it does not assert
```

Rule 13, callers: `classifyPair` is called from `recordOutcome` and from the dry-run branch of the same file, and from the seed and its check. `excludeDead` is called once, at plan time.

## Tasks

1. **Count the no-market games per pair.** In the apply loop keep a per-pair counter beside the global one and pass it to `recordOutcome` and to the dry-run branch as `noMarket`. Store it: a `no_market INTEGER` column on `odds_fill_dead_pairs`, added by an explicit `PRAGMA table_info` check and `ALTER TABLE ... ADD COLUMN` (a missing column is a migration, never a silent default), written by the same `INSERT OR REPLACE`.
2. **Classify what the count shows.** `classifyPair` takes `noMarket` as a required number like its other four. When `priced + noMarket >= wanted` and `priced < wanted` the class is `no-market`, a **vendor** class (the vendor's data, so it survives any matcher change). `partial` becomes a **matcher** class: the same snapshot read by the same matcher returns the same events, so a re-buy is dead until `src/odds-name-match.js` changes, and the existing `matcher_fp` expiry handles that. Keep the ledger header's argument about `priced-zero` honest: say that a matched event with no h2h market is not a reading failure.
3. **Rank by what could still pay.** In the plan, a pair's weight is its games lacking a row minus the `no_market` recorded for it, counted only while the row's `params_fp` still matches (a vendor fact depends on the request, not on our code). A pair whose weight is 0 is excluded and printed under `pairs skipped as known-dead` with its class. The YIELD CURVE and `games reachable` use the same weight, so the dry run stops promising games the vendor cannot price.
4. **Seed what the logs already prove.** Extend `scripts/seed-dead-pairs.mjs` to write the per-pair `no_market` from a log, deriving it as `matched - priced` only when that log's `events matched but unpriced` is 0 and refusing otherwise (printing why). Run it for `outbox/targeted-odds-fill-20260919T032609Z.log`. The row stays marked as seeded (`matcher_fp: seeded-from-log-20260919`) and the claim it makes is the vendor-class one only. Run it through its workflow (`.github/workflows/seed-dead-pairs.yml`); a ledger write spends no credits.
5. **Mutate first (Rule 90).** Before enabling each rule write its mutant and watch the check go red: `no-market` demoted to a matcher class; `partial` left as not dead; the count read from the global counter instead of the pair's; the weight not subtracting `no_market`; the weight subtracting it across a `params_fp` change; `noMarket` defaulted to 0 when absent. Each anchor asserted unique and applied before it reports; NOT CAUGHT with nothing mutated is a failure of the harness. Add input and output pairs to `scripts/check-dead-pairs.mjs` (Rule 89): `{events:95,inWindow:80,priced:0,wanted:13,noMarket:12}` is not `no-market` (one game is unmatched) and its weight is 1; `{events:87,inWindow:71,priced:23,wanted:38,noMarket:13}` is `partial` with weight 2; `{events:63,inWindow:44,priced:26,wanted:26,noMarket:0}` is `complete`; a pair with `priced + noMarket = wanted` is `no-market`.
6. **Measure (execution inside the session, no credits).** Dispatch the fill as a dry run (`apply=false`, `max_pairs=10`, `budget=200`) after the push and the seed, read its log, and check the plan. Do not apply it: spending needs the owner's approval, and this CC-CMD does not ask for any.
7. **Outbox manifest, last (Rule 87.5, Rule 67).** `outbox/cc-session-<date>-fill-ledger.md`: commit hash, the seed run id, the dry-run log, the mutant table (`caught N of N`), and a HANDOFF close-out naming it.

## Done condition (artifacts)

1. `node scripts/check-dead-pairs.mjs` prints all assertions passed, with the four pairs in Task 5 among them, and `node scripts/mutate-dead-pairs.mjs` prints `caught N of N` with N at least 6.
2. A D1 read after the seed returns a row for `cfb` / `2026-09-12` with `no_market = 12` and a vendor-class `klass` (the SELECT in the premise table, plus `no_market`).
3. The dry-run log of Task 6 lists neither `2026-09-12 cfb` nor `2026-09-19 cfb` among its plan's pairs, prints `pairs skipped as known-dead` with at least those two (or a weight for them below the plan's cut), and its YIELD CURVE's first line reads `games reachable` no higher than the sum of the plan's weights.
4. The job list of the `guards.yml` run for the push shows every gate `success`.
