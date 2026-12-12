# Claude Code Command — every field of CBBD `/ratings/adjusted` and of the CFBD rating files, on the boards the relay already serves

**Date:** 2026-12-12
**Branch:** main — commit directly, no feature branch, no PR
**Repos:** field-relay-nba (this file; the producer), field-tonight (the consumer; Task 6), field-laboratory (LAB-FIRST-A: nothing here is new computation, so nothing is built there)
**Type:** B (data) — every value is one a data vendor publishes, forwarded as sent, on pull only (Rule 47, ADR-002 Rules A and F)
**Status:** DONE 2026-12-12 for the relay (Tasks 1 to 5 and 7): feat `3f8c90476`, ci `d3974c4d9`, docs `c7fd59734` on `main`; deploy run 49027473981 `success` (deploy and verify jobs), Repo guards run 49027473999 `success`. Task 6 (field-tonight decode and display) is the SECOND CC-CMD, field-tonight `docs/CC-CMD-2026-12-12-vendor-ratings-all-fields-display.md` (Rule 87.4); it is not started, and what the page shows is the owner's design to name.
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

## Result (2026-12-12; every line names the artifact that shows it)

- **Task 1, the probe.** Runner run 49020591508 (`outbox/ratings-fields-probe-20261212T201037Z.json`), P6 run 49020891162 (`outbox/ratings-fields-probe-20261212T201331Z.json`, `-latest.txt` ends `COVERAGE: ... reads made: 9 of 9 planned`). P1 and P2 held, P3 partly refuted (SRS: Charlotte, Troy), P4 refuted for WEPA only, P5 and P6 held (table above).
- **Tasks 2 and 3, the build and its gates.** Relay `main` `c7fd59734` (feat `3f8c90476`, ci `d3974c4d9`, docs `c7fd59734`). Local gates on the final tree: `check-cbbd-proxy` 532 of 532 (it now also asserts that a `/cfbd/` request answers 403 `path-not-whitelisted` through the real worker, R26d to R26f), `mutate-cbbd-proxy` 433 caught, 0 survived, 0 not applied; `check-cfbd-board` 87 of 87, `mutate-cfbd-board` 99 of 99; `ratings-fields-shape --self-test` 106 of 106 and its harness 37 of 37; `cbb-live-verify --self-test` 284 of 284, harness 131 of 131; `cfb-live-verify --self-test` 141 of 141, harness 48 of 48; `check-cbb-sinks` 38 of 38; `check-empty-catches` holds the baseline of 112; `check-scope-claims` 0 claims wider than their scope (after renaming a constant that looked like a file list). jubilant-bassoon `CONTRACTS.md` synced byte for byte, commit `ad53f16dc`; its identity check passed (run 49027553166) and the relay's own re-dispatched check passed (run 49027758969; the push-triggered run 49027473945 failed only because it ran before the client's sync landed).
- **Task 4, live.** `cbb-live-verify` run 49031657950 (dispatch `date=2026-12-11`, artifact `outbox/cbb-live-verify-20261212T220059Z.json`): 16 of 16 checks PASS, including `v2-cbbd-all-fields: checked 31 of 34 sides (the ones carrying a vendor value); 31 hold an adjusted row; 0 problem(s)`. The default day (2026-12-12), runs 49031497330 and 49032131602: `v2-cbbd-all-fields` PASS with `checked 193 of 204 sides ... 193 hold an adjusted row; 0 problem(s)` in both, and the run is red on `v2-archive-seeded` alone (see below). `cfb-live-verify` run 49031499266 (2026-12-12, one game): 9 of 9 PASS with `cfbd-all-fields: checked 2 of 2 sides; sides holding each file: elo 2, srs 2, sp 2, fpi 2, core 2, wepa 2`; run 49031817234 (`date=2026-12-05`, five games): 9 of 9 PASS with `checked 10 of 10 sides`, every one of the six files on all 10.
- **Task 5, the lines the Terms draw.** In those same runs: `cbbd-route-gone-admin` and `cbbd-route-gone-anonymous` PASS (403 `path-not-whitelisted`), `cfbd-route-gone` PASS (`GET /cfbd/ratings/elo` 403 `path-not-whitelisted`), `key-in-no-response` PASS in both workflows. The artifacts carry key-path counts only; no vendor field name of a deep path appears in the three committed JSONs checked.
- **The consumer still decodes.** field-tonight `tonight-slate-probe` run 49031924895 (the deployed page, 2026-12-12): the CBB group drew 59 cards, 59 with a vendor values line, the credit line `Data provided by CollegeBasketballData.com.`, no failure banner, no page error, status `decoded 139 game(s)`. `tonight-cfb-dossier-probe` run 49031926768: verdict PASS, 2 of 11 CFB rows opened (Army v Navy 2026-12-12, Miami v Wake Forest 2026-12-05), the Dossier's four ratings rows and the Stats card equal to the live board. Both read the board the deployed relay now serves with the superset.
- **What is not shown.** The cfb samples are small (2 and 10 sides), and Charlotte and Troy (SRS null) were on neither board, so the ambiguity case is proven by the fixtures and the harness only, not by a live side. `at` on the cfb board reads 2026-12-12T17:04:45Z on both days: it is the earliest of the underlying vendor reads, several of which were cached before the deploy, so it does not say when the three new reads happened. `v2-archive-seeded` is red on a same-day board whenever a game has finished since the last seeder tick (4 games at 21:59Z, 2 different games at 22:05Z; the 4 are scored in the second run), and green on a finished day; that is the open item in `docs/CC-CMD-2026-12-02-cbb-client-step-2.md` (the seeder's dead hours; the owner's choice of (a), (b) or (c)), measured again there, not changed here.
