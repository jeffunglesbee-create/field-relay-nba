# CC-CMD-2026-12-05-matcher-leaves-48-games-unpriced

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** PARTIAL 2026-12-06. Filed 2026-12-05 at the close of the targeted fill (`outbox/cc-session-2026-12-04-window-fingerprint.md`, sections 7 and 8; Rule 87.4: out of that work's scope). The owner chose option C (`c, probe`) and then `go 300, add Boro and Spurs`. Done, each with its artifact under Results: the probe, the build and deploy (`145d2354`), the Bundesliga purchase (run 47592362067: 300 credits, 18 games priced, read back from D1 and from the vendor's counter), and the second alias round (`07cfeaab`, deployed). **Open: the EFL Cup purchase**, 4 pairs and 80 credits (free dry run 47600212606), which waits for the owner's explicit number; and the causes of AFL, CFB, IPL and the one Champions League pair, which neither alias round reaches.
**Scope:** `src/odds-name-match.js` and its check and harness (`scripts/check-odds-matcher.mjs`, `scripts/mutate-odds-matcher.mjs`), and nothing else. **Do not touch:** the request shape, the credit cost, the ledger's classes, any cron, the kickoff refusal (owner ruling 2026-10-19).

## Why

The whole targeted-fill plan is bought (196 pairs, 3,920 credits, run ids in the session doc), and the final dry run reads `pairs still lacking any odds_history row: 0`. What the ledger recorded as **our** reading failing, rather than the vendor's data, is 48 games in 39 pairs (the `priced-zero` and `partial` rows written 2026-12-05, from `odds_fill_dead_pairs`, read through the Cloudflare D1 tool).

| sport | `priced-zero` pairs / games | `partial` pairs / games left | games a better reading could price |
|---|---|---|---|
| bundesliga | 8 / 8 | 7 / 10 | 18 |
| afl | 8 / 11 | 3 / 6 | 17 |
| cfb | 5 / 5 | 2 / 2 | 7 |
| efl cup | 0 / 0 | 4 / 4 | 4 |
| ipl | 1 / 1 | 0 / 0 | 1 |
| uefa champions league | 0 / 0 | 1 / 1 | 1 |

The other unpriced games are the vendor's, and not this CC-CMD's: NFL `none-in-window` 8 pairs / 28 games (preseason dates), AFL `none-in-window` 8 / 16, AFL `vendor-exhausted` 3 / 10, and 7 games with no h2h market at any bookmaker.

**One measured cause.** All eight Bundesliga `priced-zero` pairs hold a single game, and every one of those games has Gladbach (six: `2026-10-23`, `10-31`, `11-06`, `11-21`, `11-27`, `12-05`) or Cologne (two: `2026-09-04`, `10-16`) as a side (`regular_season_games`, read 2026-12-05). The fill's own line for each says `0 by name + 0 by elimination (1 refused: unread side cannot be that team ...)`. The rule that refuses it is `couldAbbreviate` (`src/odds-name-match.js:119`, `couldAbbreviate(archiveName, vendorName)`): an abbreviation keeps the first letter of the name it shortens, or one archive token contains the vendor's whole first token. "Gladbach" is the tail of "Borussia Monchengladbach", whose first token is `borussia`; "Cologne" is the English name of a club the vendor may list as `Köln`. Neither passes. That reading of the vendor's names is a **hypothesis**: no payload was kept.

**AFL** is a different shape (nicknames and prefixes that name two clubs: Melbourne and North Melbourne, Sydney and Greater Western Sydney, Adelaide and Port Adelaide) and is not diagnosed here. **CFB** (five singles with 51 to 71 events in window and nothing read) may be games the vendor does not list at all. Both are untested.

## Constraints that bind (read before the options)

- The matcher was built with **zero alias entries** (`src/odds-name-match.js:302`; since 2026-12-06 it has two, `ARCHIVE_ALIASES`, see Results), and stage 2's side rule is the 2026-10-19 work in `docs/CC-CMD-2026-10-19-cfb-stage2-wrong-pair.md`: it refused 11 wrong pairs of 49 measured and one right one ("Boro"). A rule that admits "Gladbach" must not admit the 11.
- The kickoff instant "may refuse and never chooses" (owner ruling 2026-10-19, `docs/CC-CMD-2026-10-19-odds-stage1-wrong-game.md`). Nothing here may relax it.
- The matcher is **production code**: `src/index.js:116` (`matchSlate`, `slateWindow`), `src/ambient-do.js:57` and `src/odds-join.js:9` (`nameMatches`, `kickoffGapMinutes`) import it, and `src/**` is a deploy path. A change reaches the live odds join, not only the fill.
- A change to the file expires every matcher-class ledger row by itself (the matcher fingerprint) and leaves the window-class rows alone (option B of `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md`), so the 39 pairs reappear in the next dry run for 780 credits.

## Premises, each with the one command that tests it (Rule 100)

| premise | status | the command |
|---|---|---|
| The eight Bundesliga leftovers are all Gladbach or Cologne games | HOLDS, and so are the other ten (all 18 games, 2026-12-06) | `SELECT date, home, away FROM regular_season_games WHERE lower(sport)='bundesliga' AND opening_odds IS NULL AND date IN (...)` |
| The vendor lists those games under names the matcher cannot read | **HOLDS 2026-12-06**: "Borussia Monchengladbach" and "1. FC Köln" (Results) | one fetch of `2026-10-23 bundesliga` printing the in-window events' team names (it cost 10 credits, not 20), with the owner's approval |
| A rule that admits Gladbach admits none of the 11 wrong pairs | **HOLDS 2026-12-06**: the alias is in `nameMatches`, stage 2's rule is untouched, and the measurement still prints `accepted 37, refused 12` | `node scripts/measure-stage2-side-rule.mjs` over the 49 stored one-sided pairs |
| The 39 pairs are worth their 780 credits | **REFUTED 2026-12-06 in both directions**: the dry run re-opens 41 pairs / 53 games / 820 credits, and this change reaches only the 15 Bundesliga pairs (18 games, 300 credits); the other 26 pairs have no measured cause | the dry run after the change (run 47587819582), then `sport=bundesliga` to buy only the pairs the change touches |

## Options

- **A. Leave it.** 48 games stay unpriced; nothing changes in production; no credits.
- **B. A general rule, measured.** For example a suffix rule (an archive token that is the tail of a vendor token of 6 letters or more, tested against the 49 rows) and a nickname rule for AFL. Cologne would still need a language alias, which the zero-alias design excludes.
- **C. A short, explicit alias list** limited to documented cases (Gladbach, Cologne). Smallest and surest, and it ends the zero-alias property.

## Tasks (stop after task 1 unless the owner chooses B or C)

1. The owner's choice, written in the Status line.
2. The probe: one 20-credit fetch (approval) to read the vendor's names for one Bundesliga and one AFL pair. *(2026-12-06: the owner approved the Bundesliga fetch only. It cost 10 credits. The AFL half was not approved and was not run; option C does not need it.)*
3. Mutate first (Rule 90), then build: the candidate rule against the 49-row measurement, then `scripts/check-odds-matcher.mjs` and `scripts/mutate-odds-matcher.mjs`, each anchor asserted unique and applied. Rule 13: every caller above.
4. Deploy through `deploy.yml` and read the run; then the dry run (free) for the re-opened pairs.
5. Buy only the affected pairs, with the owner's number; read the ledger back; write the outbox manifest last (Rule 87.5).

## Done condition (artifacts)

1. The owner's choice in the Status line.
2. For B or C: the check and harness pass with the new cases, and the 49-row measurement still refuses all 11 wrong pairs (printed, not asserted in prose).
3. The deploy run is `success`, and the dry run lists the re-opened pairs under the new matcher fingerprint.
4. After the owner's credits: the games the vendor lists read priced in `odds_history`, and the ledger rows carry the new fingerprint.

## Results (2026-12-06)

**The choice (Task 1).** Option C, in the owner's words `c, probe` (2026-12-06), which also approved one probe fetch for Bundesliga only. The AFL half of Task 2 was not approved and was not run.

**The probe (Task 2).** Run 47586473536, one vendor call for `bundesliga` at `2026-10-23T12:00Z`: HTTP 200, 18 events, snapshot `2026-10-23T11:55:36Z`. Artifacts: `outbox/fixture-bundesliga-2026-10-23.json` and `outbox/cfb-name-join-20261206T001210Z.log`. It cost **10** credits, not the 20 the log prints: the script requests one market and prints a fixed `(20 credits spent)`, and the vendor's own counter moved by 10 when it was read again a minute later, past its cached header. The names, from the payload: the archive's `Gladbach @ Stuttgart` is the vendor's `Borussia Monchengladbach @ VfB Stuttgart` at the same instant, `2026-10-23T18:30Z`, and the vendor lists Cologne as `1. FC Köln`.

**The build (Task 3), commit `145d2354`; the check widened in `a4dcf54b`.** `ARCHIVE_ALIASES` in `src/odds-name-match.js`: `gladbach` to `monchengladbach`, `cologne` to `koln`. Frozen, archive side only, and only for a name that is exactly one key. `nameMatches` reads the name as written first and tries the alias only after that refuses, so an alias adds a reading and removes none. Red first: section J of `scripts/check-odds-matcher.mjs` failed 8 assertions before the implementation. After: 146 checks pass, among them a comparison of `nameMatches` itself with the plain reading over 202,938 (archive name, vendor name) pairs drawn from all four committed corpora, where exactly two pairs read differently and none reads less. `scripts/mutate-odds-matcher.mjs`: 97 of 97 mutants caught, 11 of them new (A1 to A11), each by the assertion written for it and none by a crash. The vendor-side mutant (A4) is caught by one assertion only, a control the first draft lacked: `Borussia Monchengladbach` against `Gladbach` reads false with no alias at all, so it could not see one. Stage 2's rule is untouched, and `node scripts/measure-stage2-side-rule.mjs` still prints `accepted 37, refused 12` over the 49 stored pairs: the 11 wrong pairs and "Boro".

Rule 13, callers of `nameMatches`: `matchSlate` and `findVendorEvent` in the module, `src/index.js` (`matchSlate`, `slateWindow`), `src/ambient-do.js` (two call sites), `src/odds-join.js`, the fill script and the cron. Only the archive names `Gladbach` and `Cologne` read differently.

**A finding the filing missed (BUILD-ON-A).** `src/identity-resolver.js` already maps the BSD spellings of both clubs (`1. FC Köln` to `Cologne`, `Borussia M'gladbach` to `Gladbach`) for the BSD join (`docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md`), and the live odds join reads that table beside `nameMatches` (`src/odds-join.js`, `src/ambient-do.js`). Probed 2026-12-06 with `resolveTeamKey`: `Cologne` and `1. FC Köln` both give `cologne`; the vendor's `Borussia Monchengladbach` gives `borussiamonchengladbach`, not `gladbach`. So the Cologne entry repeats a fact the live join already had, for the consumers that never see the resolver (the fill and the cron), and the Gladbach entry is new to the live join too. Nothing in the resolver was touched.

**The games the change reaches.** All 18 Bundesliga games with no `odds_history` row have Gladbach or Cologne on a side (`regular_season_games` joined to `odds_history`, read 2026-12-06): the eight single-game pairs the filing named, and the ten games left over in the seven `partial` pairs, which the filing did not examine. Offline, each of the 15 archive names in those games reads to exactly one of the fixture's 18 vendor team names, and all 18 games pair in stage 1 on 15 per-date slates (section J).

**The deploy (Task 4).** Run 47587530548 (`Deploy RELAY Worker`) on `145d2354`: `success`, 00:23:55Z to 01:05:17Z. The `deploy` job passed 182 of 182 steps, among them `Deploy to Cloudflare Workers` and `Wait for propagation`, and the `verify` job 19 of 19. `Repo guards`, run 47587530435 on the same commit: `success`, 75 of 75 steps, 00:23:54Z to 00:59:10Z. Not shown: the deployed bundle was not read back, and nothing has yet seen the live odds join read Gladbach.

**The dry run (Task 4), run 47587819582, free** (`apply=false`, `outbox/targeted-odds-fill-20261206T002725Z.log`). Matcher fingerprint `d02e6bac8c7c` (was `4753c1c96fec`); window fingerprint `67de3b0dc758`, unchanged. 33 pairs are still skipped (vendor-class, window-class and no-market by weight), and **41 pairs, 53 games, 820 credits** re-open: Bundesliga 15 pairs / 18 games, AFL 11 / 17, CFB 9 / 12, EFL Cup 4 / 4, IPL 1 / 1, Champions League 1 / 1. The weights come from the ledger's `no_market` counts, reproduced read-only in D1 (the log prints only the first 12 pairs).

**Corrections to this document's own filing.** (1) It said 39 pairs, 48 games, 780 credits. The ledger reads CFB `partial` as 4 pairs / 7 games (`2026-09-04`, `09-19`, `09-26`, `11-14`), not 2 / 2, so CFB is 9 pairs / 12 games and the total is 41 / 53 / 820. The other sports' rows were right. (2) "Bundesliga 8 pairs is 160 credits" was short: every unpriced game in all 15 Bundesliga pairs has Gladbach or Cologne on a side, so the affected set is 15 pairs, 300 credits. (3) The probe cost 10 credits, not 20.

**What is still ours and not addressed.** AFL (11 pairs / 17 games), CFB (9 / 12), EFL Cup (4 / 4), IPL (1 / 1) and Champions League (1 / 1): 26 pairs, 520 credits that this change does not touch. A free read of the ledger and `odds_history` on 2026-12-06 gives two of them a cause.

1. **EFL Cup, 4 pairs / 4 games.** Each game has `Boro` (`2026-08-07`, `09-08`) or `Spurs` (`08-26`, `09-15`) on a side, and no other side in them fails: `Wrexham`, `Charlton`, `C Palace` and `Liverpool` all read (checked with `nameMatches` against the stored spellings). The vendor's spellings are in `odds_history`: `Middlesbrough` (EFL Cup, 2026-08-25) and `Tottenham Hotspur` (EPL, 2026-05-24). Neither starts with the archive's nickname, so it is the same class as Gladbach and Cologne. The owner's choice was "limited to documented cases (Gladbach, Cologne)", so two more entries wait for the owner's go: it is a production matcher change and 80 credits for 4 games.
2. **Champions League, 1 pair / 1 game** (`Bodo/Glimt` v `LASK Linz`, `2026-11-24`). Two causes at once, and no alias fixes both: the vendor spells `Bodø/Glimt` and the tokenizer reads the `ø` as a separator (`bod`, `glimt`), and the vendor lists `LASK` where the archive says `LASK Linz`, which the one-directional prefix rule cannot read (the archive name is the longer). Both spellings are in `odds_history` (UEFA Champions League, 2026-09-08 to 2026-11-03).
3. **AFL, CFB and IPL have no measured cause.** The AFL probe is the filing's next step and needs its own approval.

Buying any of these again without a fix would repeat the 2026-12-04 result.

**Task 5, with its unblock (Rule 74).** Blocked by: the owner's credit number. Recommended: **300 credits**, the 15 Bundesliga pairs, dispatched as `targeted-odds-fill.yml` with `apply=true`, `sport=bundesliga`, `max_pairs=0`, `budget=300`. The same inputs with `apply=false` were run free as 47591352247 (`outbox/targeted-odds-fill-20261206T010658Z.log`): `--sport=bundesliga: 15 pair(s)`, `plan: 15 pair(s) = 300 credits`, 18 games reachable. Its yield curve gives the cheaper cut: the heaviest 10 pairs are 200 credits and reach 13 of the 18 games (72%); the last 5 pairs carry one game each. Verify afterwards (D1, `field-archive`): `SELECT g.date, g.home, g.away FROM regular_season_games g WHERE lower(g.sport)='bundesliga' AND g.opening_odds IS NULL AND NOT EXISTS (SELECT 1 FROM odds_history h WHERE h.game_id = g.id)` returns only games the vendor does not list; the 15 ledger rows carry `matcher_fp = d02e6bac8c7c`; the vendor's `requests_used` moves by 300 while the relay's counters do not. A pair the vendor no longer lists bills and fills nothing, so 300 credits is the most this can cost. Then the CC-CMD is DONE.

## Results, continued (2026-12-06, after the owner's `go 300, add Boro and Spurs`)

**Task 5, the Bundesliga purchase.** Run 47592362067, `targeted-odds-fill.yml` with `apply=true`, `sport=bundesliga`, `max_pairs=0`, `budget=300`, dispatched from `f2305b1b` after the free dry run 47591352247 had printed the same plan (`outbox/targeted-odds-fill-20261206T011814Z.log`). 15 pairs, 300 credits, 18 `odds_history` rows; `games matched 18 = priced 18 + unpriced 0 + no-market 0 (balances)`; every pair read by name and none by elimination; 0 refused, 0 pairs the vendor had nothing for. Verified three ways (Rule 89). D1: Bundesliga games with no row 18 to 0, Bundesliga `odds_history` rows 45 to 63 (all rows 2,461 to 2,479), the 15 ledger rows `complete` under matcher fingerprint `d02e6bac8c7c`, `measured_at` 2026-12-06T01:18:15Z to 01:18:22Z. The vendor's counter: 6,434 at 01:17:49Z, 6,737 at 01:40:47Z, which is +303, the fill's 300 and the relay's own 3 (its daily `used` 54 to 57). The log's own balance line. **Done condition 4 is met for Bundesliga.** `opening_odds` for the 18 is stamped only inside `odds-backfill`: 370 targeted games are NULL now (352 and these 18), and the read-only check armed for 20:15Z carries that baseline.

**The defect the purchase exposed.** A re-buy overwrote the fill's ledger rows, and the two odds watches subtract that table as the fill's spend, so 300 credits of the first purchase left the record the day before a watch reading. Found by reading D1 after the run (ledger `SUM(credits_spent)` 4,260 before and after), filed as `docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md`, and built, deployed and backfilled the same day.

**The second round (the owner's `add Boro and Spurs`), commit `07cfeaab`.** `ARCHIVE_ALIASES` gains `boro` to `middlesbrough` and `spurs` to `tottenham`, on the evidence in `outbox/fixture-alias-evidence-2026-12-06.json`: the vendor's `Middlesbrough` at the same kickoff instant as the archive's Doncaster @ Boro (a stored EFL Cup row), and `Tottenham Hotspur` (an EPL row). The evidence for Spurs is weaker than the first round's, and the module's comment says so: no EFL Cup payload holding Tottenham was read, so the purchase is the live test. Red first (11 failures), then 159 checks; the comparison with the plain reading now runs over 207,474 name pairs, where exactly the four aliases read differently and none reads less; 101 of 101 mutants, the 15 for aliases each caught by an assertion. **Section F moved honestly:** the one right pair stage 2's side rule cost on 2026-10-19 (Doncaster @ Boro) is now read by name, so the one-sided class is 48 pairs and not 49, `node scripts/measure-stage2-side-rule.mjs` prints `one-sided 48` and `accepted 37, refused 11` (the 11 wrong pairs, still refused), and stage 2's rule itself is untouched. Deploy run 47593124989 `success` (182 of 182) and `Repo guards` run 47593124981 `success`. The identity resolver already joined both pairs for the live join (probed: `boro` for both spellings, `tottenhamhotspur` for both), so the fill and the cron are the consumers that gain the reading. The reach is wider than four games: wherever the archive says Boro (EFL Championship 19 games, EFL Cup) or Spurs (EPL 13, Champions League 10, EFL Cup); the NBA's 29 Spurs games read as `San Antonio Spurs` before an alias is consulted.

**Task 5b, the EFL Cup purchase, held for an explicit number.** `add Boro and Spurs` approved the entries; the 80 credits were quoted in the same message but no number was given for the spend, so none was spent. The free dry run, 47600212606 (`outbox/targeted-odds-fill-20261206T025019Z.log`), under matcher fingerprint `09f1d92303fe`: `--sport=efl cup: 4 pair(s)`, `plan: 4 pair(s) = 80 credits`, one game each on 2026-08-07, 08-26, 09-08 and 09-15; 26 pairs in all still lack a row (520 credits), the other 22 being the AFL, CFB, IPL and Champions League pairs. Dispatch: `apply=true`, `sport=efl cup`, `max_pairs=0`, `budget=80`. Verify afterwards: the four games read priced in `odds_history` (the live test of `spurs`), four ledger rows carry `09f1d92303fe`, the vendor's counter moves by 80 against the relay's own, and `odds_fill_spend` gains four rows by itself (the writer's first real purchase).

**Done condition.** 1: met (the owner's choice, in the Status). 2: met (check and harness pass with the new cases, and the stage-2 measurement still refuses all 11 wrong pairs, printed above). 3: met (the deploy runs are `success`, and the dry runs list the re-opened pairs under the new fingerprints). 4: met for Bundesliga, open for the EFL Cup.

