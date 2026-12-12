# Claude Code Command — every field of CBBD `/ratings/adjusted` and of the CFBD rating files, on the boards the relay already serves

**Date:** 2026-12-12
**Branch:** main — commit directly, no feature branch, no PR
**Repos:** field-relay-nba (this file; the producer), field-tonight (the consumer; Task 6), field-laboratory (LAB-FIRST-A: nothing here is new computation, so nothing is built there)
**Type:** B (data) — every value is one a data vendor publishes, forwarded as sent, on pull only (Rule 47, ADR-002 Rules A and F)
**Status:** IN PROGRESS 2026-12-12. Task 1 DONE (runner run 49020591508; P6 run 49020891162). Tasks 2 and 3 are built and pass their local gates; they are NOT pushed or deployed as of this line. Tasks 4 to 7 follow the deploy; this line is replaced with the run IDs when they are done.
**Origin:** the owner, 2026-12-12, answering the question whether "the original issue of cbbd privatization, in order to unlock all cbbd/cfbd metrics" was complete (it was not: the route is private, the metrics were never all served). The relay offered to read the real response shapes first and asked the owner to name the metric set. The owner's words, verbatim: **"every field in /ratings/adjusted and the CFBD ratings files. we want it all."**

## BUILD-ON-A: searched by content, nothing undone

Searched `docs/`, `HANDOFF.md`, `CONTRACTS.md`, `outbox/` for `ratings/adjusted`, `rankings`, `offensiveRating`, `SP+`, `FPI`, `SRS`, `CORE`, `WEPA`, `reasonable portions`, `cbbd`, `cfbd`. Owned already, so this file adds to them and does not replace them:

- `docs/CC-CMD-2026-12-02-cbb-client-step-2.md` (the CBBD board: five values per side, built 2026-12-02/03). Its "Vendor terms" section is binding here: no `/cbbd` route (the owner deleted it, 2026-12-12), the key stays server-side, the board is the only public form.
- `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md`, items 3 and 4. Item 3 says of the CBBD ranks: "offense and defense ratings and ranks add to that number and are not covered by it". Item 4 says of CFBD: "NOT SERVED: SRS, CORE and WEPA ... one field and one read each when wanted". **This file is the "when wanted"**: the owner has now said it.
- `outbox/cbbd-terms-read-20261202.md`, `outbox/cfbd-terms-read-20261203.md` (the vendor's Terms, quoted, dated).

**Rulings and holds read:** nothing here is on hold. No VOID window applies. The rulings that bind are the ones above plus NO-BDL-A (irrelevant: neither vendor is BDL).

## Rule 45: what the owner's words settle, and what they do not

The owner accepted, on 2026-12-03, three numbers per CBBD team and (for CFB) the sources A, B and C, with attribution. **This order widens that**: every field of the ratings rows. The vendor's Terms (read 2026-12-03, `outbox/cfbd-terms-read-20261203.md`; the CBBD copy 2026-12-02) say, in section 4, that you may "display reasonable portions of factual API Data as part of a larger product", and in section 5 that you may not "operate a raw feed, public database mirror, proxy, substitute API, or substantially equivalent data service". Whether every field of a rating row, for the teams that play on a given board, is a "reasonable portion" is a human reading. **This repository makes no legal assessment.** The owner has made the decision about what to build; the structural lines the Terms draw regardless of that reading stay exactly as they are, and Task 5 proves each by a command:

1. No `/cbbd/*` or `/cfbd/*` route (both answer 403 `path-not-whitelisted`).
2. The key never leaves the Worker (the existing `key-in-no-response` verifier check, run again).
3. Values appear only on a game's side, for a team that plays on that board's day. There is no list-all-teams answer.
4. Cached by the existing keyed path (`cbbdServe`), one pool, no uncached fallback, fail closed.
5. Attribution stays in each block's `credit`.

The vendor's own "Not read" list (`outbox/cfbd-terms-read-20261203.md`: the tiers page, the per-operation pages for `/ratings/elo`, `/srs`, `/core` and WEPA) stays unread here; a human can read it before this deploys. **If the owner or counsel judges "all fields" wider than the Terms allow, the revert is one commit: the new keys are additive.**

## What is served today (read from `src/` at `0fa652b02`, 2026-12-12)

| board | `side.<block>` today | where the fields come from |
|---|---|---|
| `GET /v2/games?sport=cbb` | `cbbd { conference, netRating, netRank, offensiveRating, defensiveRating }` | `/teams` row (`conference`); `/ratings/adjusted` row (`netRating`, `rankings.net` as `netRank`, `offensiveRating`, `defensiveRating`). `src/cbbd.js` `cbbdBoardMap`, `cbbdAttach` |
| `GET /v2/games?sport=cfb` | `cfbd { elo, spRating, spRank, fpi }` | `/ratings/elo`, `/ratings/sp`, `/ratings/fpi`, joined `ESPN id -> /teams/fbs id -> school -> rating row's team`. `src/cfbd.js` |

**Not served:** CBBD `rankings.offense`, `rankings.defense` (the header of `cbbdBoardMap`'s block says so), and any other key the row carries; from CFBD, the `year`-keyed rows' SP+ `secondOrderWins`, `sos`, `offense{}`, `defense{}`, `specialTeams{}`; FPI `resumeRanks{}`, `efficiencies{}`; and the whole of `/ratings/srs`, `/ratings/core` and `/wepa/team/season`.

## Premises, each with the one command that would refute it (Rule 100)

| # | premise the design rests on | one command that refutes it | state |
|---|---|---|---|
| P1 | `/ratings/adjusted` rows carry exactly `season, teamId, team, conference, offensiveRating, defensiveRating, netRating, rankings` and `rankings` holds `offense, defense, net` | Task 1's census of key paths over the live rows (12-02 artifacts recorded first-row keys only; `rankings`' children were never listed) | HELD (run 49020591508, `outbox/ratings-fields-probe-20261212T201037Z.json`, 365 rows: the key paths are `conference`, `defensiveRating`, `netRating`, `offensiveRating`, `rankings` and `rankings.{defense,net,offense}`, plus `season`, `team`, `teamId`; no `tempo`) |
| P2 | the deep keys of the CFBD rows (`sp.defense.havoc.*`, `fpi.resumeRanks.*`, `fpi.efficiencies.*`, `wepa.epa.*`, `wepa.rushing.*`) are numbers, nulls or objects of numbers, and nothing is an unbounded array | the same census, one level past what the 12-04 artifact recorded (`outbox/cfbd-source-probe-20261204T181458Z.json` stops at one level of child keys) | HELD (same artifact: deepest path 3 levels, in `sp`; the widest row is 29 leaves, `sp`; no arrays anywhere; every value is a number, null, string or object) |
| P3 | every one of the 138 FBS schools has exactly one row in each of the six files by `team` name (the 12-04 artifact says "teams with a row 138/138" for each, but counts a team with a row, not a team with exactly one; SRS has 2 repeated names) | the census prints, per file, FBS schools with exactly one / no / more than one row | PARTLY REFUTED (same artifact: exactly one row for 138 of 138 schools in elo, sp, fpi, core and wepa; in SRS 136 of 138, `Charlotte` and `Troy` each have two rows, so the board's ambiguity rule gives them `ratings.srs` null and says so in `why`) |
| P4 | the ratings rows' `conference` equals the team table's for each team (so `conference` can come from the team row, as CBBD's does) | the census prints the count equal and different | REFUTED for WEPA only (same artifact: the team table's conference equals the row's for 365 of 365 CBBD rows and for 138 of 138 elo, 136 of 136 srs, 138 of 138 sp, fpi and core; WEPA spells it as an abbreviation, `MWC`, `B12`, `MAC`, `SBC`: 33 of 138 agree). `side.cfbd.conference` comes from the team table, so the design stands; `ratings.wepa.conference` is the vendor's abbreviation as sent |
| P5 | adding the three CFBD reads and the full rows stays under one KV value (25 MiB), a sane response size, and the pool: 8 calls a window | the census prints bytes per team (the compact JSON of the row, summed); the arithmetic of `cfbdWorstCaseMonthlyCalls()` is run before and after | HELD (same artifact: bytes per team, no identity, adjusted 137, elo 37, srs 69, sp 487, fpi 276, core 183, wepa 839; the pool after the change is `cfbdWorstCaseMonthlyCalls()` = 1,550 and, with the CBB table, about 14,100 of 75,000) |
| P6 | in a season with no ratings yet the vendor answers 200 with an empty list, not an error (so an empty season builds a board with null ratings and does not trip the all-or-nothing rule) | the same probe at the next season (CFBD 2027, CBBD 2028) | HELD (run 49020891162, `outbox/ratings-fields-probe-20261212T201331Z.json`: all nine reads answered 200; all seven rating reads answered 2 bytes, `[]`; the two team tables still answered 365 and 138 rows) |

## Design (Rule 60: the relay owns the contract; additive only, no key renamed or removed)

Each side's block keeps today's flat keys exactly as they are (field-tonight decodes them, `src/Cbb.fs`, `src/Cfb.fs`; ATOMIC-A: the relay ships a superset, the client matches afterwards) and gains **one new key holding the vendor's own row for that team, as sent, with the identity fields removed**:

- `side.cbbd.adjusted` = the `/ratings/adjusted` row minus `season`, `teamId`, `team` (the board's block already says the season; the side already carries ESPN's `teamId` and name). `null` when the team has no row or two rows claim it.
- `side.cfbd.ratings` = `{ elo, srs, sp, fpi, core, wepa }`, each the file's row minus `year`, `team` and `teamId`, or `null` for a team with no row or an ambiguous one in that file. `side.cfbd.conference` from the team table (P4).

"As sent" means: nothing computed, rounded, ranked, renamed or compared (Rule 47). A value that is not a finite number where the vendor sends a number is `null`, never coerced (the repo's existing rule); strings, booleans and nested objects pass through; a row nested deeper than 6 levels or holding more than 200 leaves is refused for that team (`null`, counted in the block's envelope) rather than truncated. Flat keys stay duplicated (`spRating` is `ratings.sp.rating`); removing them is a later atomic change with the client, not this one.

## Tasks (each self-completing; Rule 87)

1. **Probe, on a runner, before any code.** `scripts/ratings-fields-probe.mjs` + `scripts/mutate-ratings-fields-probe.mjs` + `.github/workflows/ratings-fields-probe.yml`: one read of `/ratings/adjusted` (the relay's season) and the six CFBD rating files plus `/teams/fbs` (8 metered calls of the shared 75,000 pool), printing the census of key paths with types and presence counts, numeric ranges, exactly-one/none/many counts per file and bytes per team. It writes SHAPES, never the vendor's rows (Terms section 5), and never the key. Self-test and a mutation harness run first in the workflow and in `guards.yml`/`deploy.yml`. **Done:** the artifact is committed, `checked N of M` is printed, P1 to P5 are each marked REFUTED or HELD with the printed number.
2. **Build** `src/cbbd.js` (`adjusted`) and `src/cfbd.js` (`ratings`, three new reads in `CFBD_READS`, `conference`), with the shapes Task 1 printed and no other.
3. **Gates:** `scripts/check-cbbd-proxy.mjs`, `scripts/check-cfbd-board.mjs` and their mutation harnesses extended (each new rule broken on purpose and caught, anchors unique and applied, Rule 90); `CONTRACTS.md` (and jubilant-bassoon's copy synced, Rule 86); route provenance and the seed manifest if their gates say so.
4. **Deploy and verify live:** `cbb-live-verify` and `cfb-live-verify` gain a check that every key of the contract appears on every joined side and every value's kind is the one Task 1 measured, printing `checked N of M sides`; both dispatched on a runner after the deploy.
5. **The lines the Terms draw, proved:** the same dispatches print `cbbd-route-gone`, `key-in-no-response` (CBBD) and the CFBD equivalents; a `/cfbd/ratings/elo` request answers 403.
6. **field-tonight:** decode the new keys and show them. **A second CC-CMD is written before this file closes** (Rule 87.4): what the page shows is the owner's design, not the relay's, and the F# decoders are strict about types. Until it ships, the relay's superset is invisible to the page and breaks nothing (Thoth reads the fields it names; Task 4 includes a read of the live board against `Cbb.decode` and `Cfb.decode`).
7. **Manifest:** session doc, HANDOFF entry, this file's Result section, the plan's items 3 and 4 and the 12-02 CC-CMD each gain one pointer line to this file.

## Done condition (artifacts, not actions: Rule 89)

- `outbox/ratings-fields-probe-<stamp>.json` is committed with P1 to P5 answered, and its log ends `COVERAGE:` naming the seven CFBD reads and one CBBD read made.
- `cbb-live-verify` and `cfb-live-verify` print `PASS` with the new check, `checked N of M sides` with N equal to the joined sides, on the deployed relay.
- The live boards' `cbbd.adjusted` and `cfbd.ratings` key sets equal the probe's census key sets minus the identity fields (a script compares the two, and a mutation of either side turns it red).
- `Cbb.decode` and `Cfb.decode` (field-tonight) still accept a live board body: a runner reads it.

## Not to do

- No `/cbbd` or `/cfbd` route, no list-all-teams answer, no change to a cron, binding or Durable Object, no D1 or R2 write.
- No flat key renamed or removed; no value ranked, rounded, averaged or compared; no `tempo` (the vendor sends none; P1 re-checks).
- No legal reading of the Terms.
