# CC-CMD-2026-12-05-matcher-leaves-48-games-unpriced

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** OPEN 2026-12-05. Filed at the close of the targeted fill (`outbox/cc-session-2026-12-04-window-fingerprint.md`, sections 7 and 8; Rule 87.4: out of that work's scope). Nothing built. The first task is a design decision that `src/odds-name-match.js` reserves, so this is not built on the filer's say-so.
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

- The matcher was built with **zero alias entries** (`src/odds-name-match.js:302`), and stage 2's side rule is the 2026-10-19 work in `docs/CC-CMD-2026-10-19-cfb-stage2-wrong-pair.md`: it refused 11 wrong pairs of 49 measured and one right one ("Boro"). A rule that admits "Gladbach" must not admit the 11.
- The kickoff instant "may refuse and never chooses" (owner ruling 2026-10-19, `docs/CC-CMD-2026-10-19-odds-stage1-wrong-game.md`). Nothing here may relax it.
- The matcher is **production code**: `src/index.js:116` (`matchSlate`, `slateWindow`), `src/ambient-do.js:57` and `src/odds-join.js:9` (`nameMatches`, `kickoffGapMinutes`) import it, and `src/**` is a deploy path. A change reaches the live odds join, not only the fill.
- A change to the file expires every matcher-class ledger row by itself (the matcher fingerprint) and leaves the window-class rows alone (option B of `docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md`), so the 39 pairs reappear in the next dry run for 780 credits.

## Premises, each with the one command that tests it (Rule 100)

| premise | status | the command |
|---|---|---|
| The eight Bundesliga leftovers are all Gladbach or Cologne games | HOLDS | `SELECT date, home, away FROM regular_season_games WHERE lower(sport)='bundesliga' AND opening_odds IS NULL AND date IN (...)` |
| The vendor lists those games under names the matcher cannot read | **UNTESTED**: no payload was kept | one 20-credit fetch of `2026-10-23 bundesliga` printing the in-window events' team names, **with the owner's approval** |
| A rule that admits Gladbach admits none of the 11 wrong pairs | UNTESTED | `node scripts/measure-stage2-side-rule.mjs` over the 49 stored one-sided pairs, with the candidate rule |
| The 39 pairs are worth their 780 credits | UNTESTED: at most 48 games, and only those the vendor lists | the dry run after the change, then `sport` and `date` to buy only the pairs the change touches (Bundesliga 8 pairs is 160 credits) |

## Options

- **A. Leave it.** 48 games stay unpriced; nothing changes in production; no credits.
- **B. A general rule, measured.** For example a suffix rule (an archive token that is the tail of a vendor token of 6 letters or more, tested against the 49 rows) and a nickname rule for AFL. Cologne would still need a language alias, which the zero-alias design excludes.
- **C. A short, explicit alias list** limited to documented cases (Gladbach, Cologne). Smallest and surest, and it ends the zero-alias property.

## Tasks (stop after task 1 unless the owner chooses B or C)

1. The owner's choice, written in the Status line.
2. The probe: one 20-credit fetch (approval) to read the vendor's names for one Bundesliga and one AFL pair.
3. Mutate first (Rule 90), then build: the candidate rule against the 49-row measurement, then `scripts/check-odds-matcher.mjs` and `scripts/mutate-odds-matcher.mjs`, each anchor asserted unique and applied. Rule 13: every caller above.
4. Deploy through `deploy.yml` and read the run; then the dry run (free) for the re-opened pairs.
5. Buy only the affected pairs, with the owner's number; read the ledger back; write the outbox manifest last (Rule 87.5).

## Done condition (artifacts)

1. The owner's choice in the Status line.
2. For B or C: the check and harness pass with the new cases, and the 49-row measurement still refuses all 11 wrong pairs (printed, not asserted in prose).
3. The deploy run is `success`, and the dry run lists the re-opened pairs under the new matcher fingerprint.
4. After the owner's credits: the games the vendor lists read priced in `odds_history`, and the ledger rows carry the new fingerprint.
