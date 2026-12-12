# Session 2026-12-12: every field of CBBD `/ratings/adjusted` and of the CFBD rating files, served on the boards the relay already has

Rule 67 entry. A new file. The CC-CMD is `docs/CC-CMD-2026-12-12-vendor-ratings-all-fields.md` (premises P1 to P6, design, Result); the consumer's CC-CMD, written
before that one closes (Rule 87.4), is field-tonight `docs/CC-CMD-2026-12-12-vendor-ratings-all-fields-display.md`. Owner's words, 2026-12-12: **"every field in
/ratings/adjusted and the CFBD ratings files. we want it all."**

## Manifest

| what | value |
|---|---|
| relay commits on `main` | feat `3f8c90476` (src/cbbd.js, src/cfbd.js, their checks and harnesses), ci `d3974c4d9` (live verifiers, shape module, sinks, workflow wiring), docs `c7fd59734` (CONTRACTS.md, the CC-CMD, two pointer lines). Earlier in the session: `b64bf418f` (the CC-CMD), `f7bdd74e0` (the probe), `57f1c32f9`, `7bbd1a39c`, `a2851b1fe` |
| client commit | jubilant-bassoon `ad53f16dc` (CONTRACTS.md, byte for byte; no client code) |
| field-tonight commit | `cead7690a` (the consumer's CC-CMD; no source) |
| deploy | field-relay-nba run 49027473981 `success` (deploy and verify jobs), 2026-12-12 21:18Z to 21:58Z |
| Repo guards | run 49027473999 `success` |
| identity check | client run 49027553166 `success`; relay re-dispatch 49027758969 `success`. The push-triggered relay run 49027473945 failed first (it ran at 21:19Z, before the client's copy was pushed) |
| probe runs (Task 1) | 49020591508 (`outbox/ratings-fields-probe-20261212T201037Z.json`), 49020891162 (P6, `outbox/ratings-fields-probe-20261212T201331Z.json`) |
| live verify, cbb | 49031497330 and 49032131602 (default day, red on `v2-archive-seeded` only), 49031657950 (`date=2026-12-11`, 16 of 16 PASS) |
| live verify, cfb | 49031499266 (2026-12-12, 9 of 9), 49031817234 (`date=2026-12-05`, 9 of 9) |
| the consumer, deployed | field-tonight `tonight-slate-probe` 49031924895, `tonight-cfb-dossier-probe` 49031926768 (both `success`) |

## What was built

- `side.cbbd.adjusted` (the vendor's `/ratings/adjusted` row less `season`, `teamId`, `team`), `side.cfbd.conference` (the team table's) and `side.cfbd.ratings`
  `{ elo, srs, sp, fpi, core, wepa }` (each file's row less `year`, `team`, `teamId`). Additive: every flat key stays. Three new CFBD reads (srs, core, wepa); the
  build stays all-or-nothing across its seven reads; `cfbdWorstCaseMonthlyCalls()` 806 to 1,550 (about 14,100 of the 75,000-call pool with the CBB table).
- `plainRow()` copies a row as sent and bounded (depth 6, 200 leaves, 200 characters a string, plain keys; a non-finite number is null; an array or another type refuses the
  row, counted in `refused`, never truncated). `structuredClone` on attach, so no response shares an object with the cache.
- KV keys `cbbd-board:v3:` and `cfbd-board:v2:`: the old shapes are never read, so there is no mixed-shape window.
- No route: `/cfbd/*` answers 403 `path-not-whitelisted` like `/cbbd/*` (asserted through the real worker in `check-cbbd-proxy.mjs`, R26d to R26f, with two mutants that put a
  `/cfbd/` route back in two forms, both caught; asserted on the deployed worker by `cfbd-route-gone`).
- `scripts/ratings-fields-shape.mjs`: the runner-measured key paths per file, one judge of a row for both live verifiers. `cbb-live-verify` gained
  `v2-cbbd-all-fields`; `cfb-live-verify` gained `cfbd-all-fields` and `cfbd-route-gone`; each prints `checked N of M sides` (Rule 91).

## What the probe found that the design did not assume (P1 to P6, in the CC-CMD)

- SRS repeats two names (Charlotte, Troy), so `ratings.srs` is null for those two schools by the board's ambiguity rule; the other five files hold 138 of 138.
- WEPA writes `conference` as an abbreviation (`MWC`, `B12`, `MAC`, `SBC`): 33 of 138 equal the team table's. `side.cfbd.conference` therefore comes from the team table.
- The vendor sends no `tempo`; the plan's item 3 named one.
- An empty season answers 200 `[]`, not an error (run 49020891162), so a preseason board has null ratings and does not trip the all-or-nothing rule.

## Defects found in my own instruments, and what was done (Rule 90)

1. `scripts/ratings-fields-shape.mjs` ran its `--self-test` on import and `process.exit`-ed, so `cfb-live-verify --self-test` printed the module's "91 of 91 passed" in place of its
   own. Fixed with a main-module guard; the module's harness has an import probe that must print `AFTER-IMPORT`, and treats a self-test that prints no summary as caught.
2. A constant named `FILES` in `check-cfbd-board.mjs` (rating names, not files on disk) tripped `check-scope-claims.mjs`. Renamed to `RATING_NAMES`; no false `// SCOPE:` was added.
3. `mutate-cbbd-proxy.mjs`: one stale anchor (NOT APPLIED) and one survivor (a team with no rating row counted as refused) in the first full run. The check gained a third team
   with no row; the final run is 433 of 433 caught.
4. `check-empty-catches` printed "652 against a baseline of 112" while a harness had its `src/.mutant-tree-*` copies inside `src/`; on a clean tree it holds 112. Re-run on the real
   tree after the harness ended.

## Done conditions, read

| condition | artifact |
|---|---|
| probe committed, P1 to P5 answered, log ends `COVERAGE:` | the two `outbox/ratings-fields-probe-20261212T*.json`; `-latest.txt` ends `reads made: 9 of 9 planned` |
| `cbb-live-verify` prints the new check, `checked N of M` | run 49031657950: `v2-cbbd-all-fields ... checked 31 of 34 sides ... 31 hold an adjusted row; 0 problem(s)`; 49031497330: `checked 193 of 204 sides ... 193 hold an adjusted row; 0 problem(s)` |
| `cfb-live-verify` prints the new check, `checked N of M` | run 49031817234: `cfbd-all-fields ... checked 10 of 10 sides; sides holding each file: elo 10, srs 10, sp 10, fpi 10, core 10, wepa 10; 0 problem(s)` |
| the route is gone and the key leaves nowhere | `cbbd-route-gone-admin`, `cbbd-route-gone-anonymous`, `cfbd-route-gone`, `key-in-no-response` PASS in the same runs |
| key sets equal the census minus identity (a script compares; a mutation turns it red) | `rowVerdict` in the shape module against the pinned `EXPECTED`; 37 harness mutants on the module, 131 and 48 on the two verifiers, all caught |
| the consumer still decodes a live body | `tonight-slate-probe` 49031924895 (59 of 59 CBB cards with a vendor values line, no banner, no page error); `tonight-cfb-dossier-probe` 49031926768 (PASS) |

## Not shown (Rule 91), and one red that is not this change

- The cfb samples are 2 sides (one game) and 10 sides (five games). Charlotte and Troy were on neither board, so the SRS-null case is shown by fixtures and the harness only.
- `at` on the cfb envelope read 2026-12-12T17:04:45Z on both days: the earliest of the underlying vendor reads, several cached before the deploy. It does not say when the three
  new reads happened.
- No live OT game, no live cfb game in play was on these boards; the live verifiers' vacuous-when-idle notes apply as before.
- `v2-archive-seeded` was red on the default day and green on 2026-12-11. 4 finished games had no score at 21:59Z and 2 other ones at 22:05Z (the first four scored). It is the
  seeder's same-day case already recorded in `docs/CC-CMD-2026-12-02-cbb-client-step-2.md` (the owner's choice of (a), (b) or (c) is open); that file has a dated line with the
  game ids. `src/cbb-archive.js` imports none of the changed modules. Nothing was changed for it.

## Open, and where each item lives

- **field-tonight decode and display:** the second CC-CMD (above). Owner-gated on what the page shows; its Tasks 1 and 2 (the fixtures and the decoders) need no design.
- **Owner-gated, untouched:** D4 (the stored soccer rows; Rule 45 / '326), a span cap, D-1 and D-2 of the client's 2026-12-04 addendum, the CBB seeder dead-hours options
  (a), (b), (c), field-tonight decisions 2 and 3, the `/archive/upsets` decision, the Courier's GitHub PAT, any legal reading of the vendors' Terms.
- **Cost, from the change:** 1,550 CFBD calls a month worst case against the shared 75,000 pool; nothing is written to D1 or R2.
