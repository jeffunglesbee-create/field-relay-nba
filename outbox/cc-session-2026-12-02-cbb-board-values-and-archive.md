# Session 2026-12-02 (17:30Z onward): college basketball values on the board, the cbb archive on a table of its own, and what field-tonight reads

**Ask (owner, verbatim, in order):** "C, for major and mid-major conferences. No one's in trouble for anything, but we do need to get CBBD (source) up and running, what would you like to see for cbb (sport)?" then, after the proposal and a measured menu of conference lists: "2, seed into /context/date on the relay, go. Push access to field-tonight is approved." and the pasted "College Basketball (CBB) Plan Going Forward" (Step 1 live; Step 2 field-tonight + `/context/date` seeding in progress; Phases 3 to 5 future).
**Spec:** `docs/CC-CMD-2026-12-02-cbb-client-step-2.md` (BUILD-ON-A: this work is added to it, not filed again).
**Client half:** `outbox/cc-session-2026-12-02-cbb.md` in field-tonight.

## HEAD progression (relay, `main`)

| commit | what |
|---|---|
| `163f2e94` | probe: `scripts/cbb-board-probe.mjs` counts the KINDS of the values the board would forward (never the values), the keys two rows hold, and whether a team's two rows name one conference (already on main) |
| `5c7bd3c0` | feat: the cbb board's sides carry ESPN's team id (`teamId`, cbb only) |
| `a6a8e17e` | feat: the board carries the vendor's conference, net rating and net rank per side (`cbbdBoard` and its pure parts in `src/cbbd.js`; the `cbbd` envelope block; `v2-team-ids` and `v2-cbbd-values` in the live verifier) |
| `30370b0f` | fix: the board never waits on the vendor beyond 3 s; the build finishes in the background (review finding 3) |
| `5cf6d438` | feat: cbb reaches the archive on a table of its own (`cbb_games`), served on `/context/date?include=cbb` (review findings 1, 2, 4, 5, and 6 for the gate) |
| `95ed7930` | feat: the live verifier judges the cbb archive and the isolation the table exists for |
| the commit that carries this document | docs: this session doc, HANDOFF, the Step 2 CC-CMD |

A first version of the seeder (5 commits, parked on the local branch `cbb-v1-seeder`, never pushed) wrote cbb rows into `regular_season_games`. It passed every gate it had and was withdrawn on the review's findings below. Nothing from it is on `main`.

## What the adversarial review found, and what closed each (all six reproduced here before anything was changed)

The review ran the real worker over a real SQLite stand-in for D1 (repros in the review's scratch; the cases are now in `scripts/check-cbbd-proxy.mjs` and `scripts/check-cbb-archive-sql.mjs`).

| # | finding (measured) | closed by | proof |
|---|---|---|---|
| 1 HIGH | cbb rows in `regular_season_games` reach readers that take a day's rows with no sport filter: the real Arizona 97-63 LSU N Orleans final became the Phase 3 headline "Arizona routed LSU N Orleans 97-63 - 34-point margin"; three routine blowouts "3 unusual finishes" at rarity 0.9; Night Stars 1 game to 31 (stars 1 to 4, close games 0 to 5); the morning recap's first 16 games all college with 5 pro games present; the record-streak board ranked "Duke CBB 4" above "Lakers NBA 3"; `completed_games` 40 college to 1 NBA; the dead-hour backfills read every row of a date and call the model | the rows are in their own table, `cbb_games`, served ONLY on `/context/date?include=cbb`; the default response is byte for byte what it was | `R1`/`R2` (default response unchanged with the table full, the table never read), `S7b` on a real engine; `archive-default-isolated` on the deployed relay |
| 2 MED-HIGH | the seeder deduped on (sport, date): a canceled game stayed, a rescheduled one was held twice (and `v2-archive-seeded` went red by its own design) | one row per ESPN event keyed by its id; `planCbbDay` moves a moved game's row and deletes a canceled one with no score, on that word only | `Y4`, `Y5`-`Y5e`, and the review's own scenario in `S3`-`S3d` on SQLite |
| 3 MED | a hung vendor held the ESPN board 20,004 ms (a 2 s vendor, 2,053 ms) while CONTRACTS said it never would | `CBBD_BOARD_WAIT_MS` (3 s, `env.CBBD_BOARD_WAIT_MS`): past it the board answers `cbbd.why: 'building'` and the build goes on through `ctx.waitUntil` | `X15`-`X15j`, 12 mutants; the verifier asks once more after 10 s |
| 4 LOW-MED | a held non-final row was "settled": the tip time, venue and broadcaster froze at first sighting (ESPN lists tomorrow with placeholder times) | a not-yet-final row is refreshed when ESPN differs; a value ESPN omits never erases one held | `Y3`, `Y3b`, `Y3c` (each of nine fields on its own), `S4`-`S4c` on SQLite |
| 5 LOW | the 25 s budget stopped writes, not reads | the clock is checked before every read and write; `deferredDays` says how many days were left | `Y12`, `Y12b`, `Y12c` |
| 6 LOW | the seed-coverage live half counted rows by label (a leftover offset a missing game; an unscored final counted as covered) and accepted any `await seedCbbArchive(env` substring | the live half compares BY EVENT ID (missing, strays, duplicates, unscored) through `scripts/seeded-coverage.mjs`, shared with the verifier; the call must be INSIDE the journalism cycle | gate self-test 43, 35 mutants, the verifier's non-count cases |

## Decisions (mine, under the owner's standing delegation; each reversible)

1. **Its own table AND opt-in.** The owner said "seed into /context/date"; the page still gets its slate from `/context/date`, with `?include=cbb`. The default response is untouched, so the lab, the playground and every other consumer see no change until they ask. Reversal: make `includeCbb` default true (one line) once the other consumers model CBB; or move the rows into `regular_season_games`, which is NOT recommended (finding 1). The cost: the owner's literal `curl /context/date/<day>` shows no college rows; the doc and CONTRACTS say why.
2. **A seeder of its own, not a row of the cron's LEAGUES table** (as the manifest had recorded). A LEAGUES row also feeds the journalism slate lines, the odds snapshot and the brief queue, and the walkers read no per-row query, so they would archive ESPN's featured subset (11 of 66 games on 2026-12-01).
3. **The vendor's values come only for the CURRENT season** (a public route that took any date would spend the shared 75,000-call pool one season at a time). Names: `side.cbbd = { conference, netRating, netRank } | null`; envelope `cbbd = { ok, season, at, source, credit, sides, joined }` or `{ ok: false, why }`. The credit line travels with the data.
4. **The join is kept in KV for an hour** (`cbbd-board:v1:<season>`); a cache that cannot be read is a named failure and the vendor is not asked.
5. **The SQL check runs in its own Node 22 workflow, not in deploy.yml.** `node:sqlite` needs Node 22 and deploy.yml's gates run on the runner's default Node (measured: no `setup-node` step in `deploy.yml`; I did not measure which Node that is). The deploy gate's check records the statements the seeder sends; the engine runs them in `cbb-archive-sql.yml`. Cost: the engine check does not block a deploy; the deployed archive is judged by the live verifier.
6. **`cbb_games` is on `ALLOWED_TABLES`** (the `/d1/execute` admin allow-list): `check-script-created-tables` flagged the DDL text in an expectation, and an operator may need to purge a bad day.
7. **Rule 45 (ON FILE 2026-12-03, covers the three questions):** the owner, "Already accepted attribution per rule 45" (2026-12-03 02:40Z), then "Yes" (12:09Z) to the question whether "accepted" was meant to cover all three questions in `outbox/cbbd-terms-read-20261202.md`; recorded verbatim with the earlier words they follow in that document ("The owner's decision on file"); nothing here is a legal verdict. Was: whether three numbers per team are the "reasonable portions of factual API Data" the vendor's Terms of Use section 4 allow on a public page is for a human; the owner's choice of C is recorded as the decision.
8. **Rule 47 / ADR-002:** forwarded as sent; the relay adds, ranks, rounds and compares nothing; pull only. The roadmap's Phase 3.2 (a relay cron that tags bubble teams and lowers EMBER's drama threshold) would put a watch-value computation on the relay and conflicts with Rule 47 and Rule A: NOT started; when Phase 3 is reached it belongs on the client or in the laboratory. The table has no odds, drama or brief columns.

## Premises, each refuted (or not) by one command before it was built on (Rule 100)

| premise | the command | result |
|---|---|---|
| the vendor's `sourceId` is ESPN's team id, as a string | `cbb-board-probe.yml` (run 46933669063, 2026-12-02 17:32Z): the id join over 142 sides | 134 matched, 0 ambiguous, 8 none |
| the guards' kinds are the vendor's kinds | the same probe after the kinds commit (run 46935112640) | `teams.sourceId` string (365 of 365), `teams.id` and `ratings.teamId` integer, `netRating` a number (320 fractional, 45 whole), `rankings.net` integer (365), no key held by two rows |
| the team row's conference is the right one to forward | the same run | the team row and the ratings row of one team name one conference: 365 of 365 |
| **a cbb row in `regular_season_games` reaches nothing it should not** (the first design's premise) | the review's repros, re-run here: `s6`, `s7`, `s7b`, `s8` | REFUTED: detectAnomalies headline, Night Stars 1 to 31, recap 16 of 16 college |
| a vendor that does not answer cannot hold the board longer than its own timeout | `s3`, re-run here | REFUTED as a bound: 20,004 ms |
| the cbb date read can be one D1 read per day by (sport, date) | `s1` | REFUTED: canceled and rescheduled games break it |
| ESPN lists a canceled game as `STATUS_CANCELED` | the 7-day probe (`outbox/cbb-source-probe-20261202T040022Z.json`) | one such event; `STATUS_POSTPONED` is the name, NOT measured on this board |
| how long a cold join takes through the relay | not measured (the design does not depend on it: a slow build costs one `building` answer) | UNMEASURED |

## Found while doing it (mine)

1. **Five mutants of the verifier's new checks survived** their first run (a null game, an empty board, `ok:false`, an array as a value, a missing key) and **three of the first seeder's mutants** (the check read the unmutated source): closed by cases that isolate each condition and by removing a redundant guard.
2. **This session's own harness defects, caught by the sweep and by the measurement, not by reading:** the three older `board:` mutants named the call line the bounded-wait change had rewritten (3 of 299 NOT APPLIED: caught by the full sweep, fixed in the same commit); the field-tonight browser-break harness compiled the ORIGINAL tree through absolute paths in `src/obj`, so every "survived" was void (the second harness proves each break is applied by comparing build digests); a scripted edit that wrote `src/index.js` through the wrong encoding emptied it mid-write (restored from git; the edit is now built in a temp file, syntax-checked, then swapped); a missing `const mod` made the check end with "a promise never settled".
3. **Two gates went red because of the archive and are fixed in it:** `check-script-created-tables` (see decision 6) and the two mutation anchors of `check-aflw-archive-seed` that named log text this seeder repeats (23 of 24 caught, now 24 of 24).
4. **The absence-collapse ratchet** flagged two lines I wrote (`|| ''` on the include parameter, `|| []` on a line I had changed): the parameter is read without the collapse and the default payload line is left byte for byte as it was.
5. **The ratchet and a mutation harness must not run in one tree:** the harness's temp trees under `src/` read as new lines. Run in a copy.

## Verified (artifacts)

- `scripts/check-cbbd-proxy.mjs` **506 of 506** through the real worker over the five REAL captured events and stubs; `scripts/mutate-cbbd-proxy.mjs` `scripts/mutate-cbbd-proxy.mjs` **398 of 398** caught (the whole table, run in a copy of the final tree).
- `scripts/check-cbb-archive-sql.mjs` **23 of 23** on a real SQL engine (node:sqlite) over several ticks; `scripts/mutate-cbb-archive-sql.mjs` **25 of 25** caught.
- `scripts/check-seed-coverage.mjs` self-test **43 of 43**, offline gate 11/11, `scripts/mutate-seed-coverage.mjs` **35 of 35**; `scripts/check-aflw-archive-seed.mjs --mutate` **24 of 24**.
- `scripts/cbb-live-verify.mjs --self-test` **219 of 219**, `scripts/mutate-cbb-live-verify.mjs` **105 of 105**; `scripts/check-cbb-sinks.mjs` 35 of 35, `scripts/mutate-cbb-sinks.mjs` 70 mutations (64 caught, 6 proven equivalent as before).
- **Cross-repo shape (Rule 61/70), run offline:** the relay's own seeder and route over a real SQLite (the SQL check's world) wrote and served the five captured events as `/context/date/2026-12-01?include=cbb` (4 rows, 29 keys each); field-tonight's compiled `Desk.decodePayload` read it: OK, 4 games, `Sport` CBB, `EspnEventId` the ESPN id as a string (the join key), scores and ISO start times. This proves the shape, not the deployed relay.
- The pre-deploy gate commands, one shard each in three correctly named worktrees: 318 commands on `95ed7930`, three shards: 316 exit 0 and two non-zero, each checked. `check-archive-date-keying.mjs` needs the `RELAY_SHARED_SECRET` repository secret (not in this sandbox) and PASSED on the runners (deploy run 46966261676 and Repo guards run 46966261356). `mutate-cbbd-proxy.mjs` hit the sweep's own 900 s wrapper under CPU load (957 s) and was run on its own in a copy: 398 of 398 caught. Earlier sweeps of the same work found three reds that are now fixed inside the commits that caused them: three older board mutants whose anchors named a line the bounded-wait commit rewrote (3 of 299 NOT APPLIED), `check-script-created-tables` for `cbb_games`, and two AFLW-gate mutation anchors this seeder made ambiguous (23 of 24).
- Deploy RELAY Worker: run 46966261676, `deploy` and `verify` both success (21:20Z, 38 minutes after the push). Repo guards 46966261356, Workflow YAML Gate and `cbb-archive-sql.yml` (run 46966261325, the first CI run of the SQL check, on Node 22) green. The CONTRACTS.md identity check failed on the push run because jubilant-bassoon's copy was synced minutes later (`7b9c11f1`); the re-dispatches of both repos' checks succeeded.
- Live, on the deployed relay: `cbb-live-verify.yml` run 46975294583, dispatched ALONE at 21:31:43Z after the first `*/15` tick (21:30:31Z, 11 minutes after the deploy finished): **22 of 22** (`outbox/cbb-live-verify-20261202T213214Z.json`). `v2-cbbd-values`: ok, season 2027, 142 sides, 134 joined (all with a conference and both numbers), credit exact. `v2-archive-seeded`: 71 CBB rows in `/context/date/2026-12-02?include=cbb` for the 71 games ESPN played: no game missing, no stray row, none held twice, every finished game scored. `archive-default-isolated`: 40 rows in the default response, 0 of them CBB. `v2-team-ids`: 0 of 142 sides without. `v2-live-labels`: VACUOUS (no game was live at 21:32Z). D1, read-only: `cbb_games` 165 rows (2026-12-01 65, all scored; 2026-12-02 71, 3 scored; 2026-12-03 29), 0 events held twice, 0 CBB rows in `regular_season_games` or `postseason_games`. `seed-coverage.yml` live for 2026-12-01 (run 46975529978): ESPN played 65, archive rows 65, missing 0, strays 0, duplicates 0, unscored 0: PASS 17 of 17 (`SEEDED_ELSEWHERE.cbb.since` 2026-12-01 is right: the first tick covered it). field-tonight, `tonight-slate-probe.yml` run 46976379486 on the deployed page: `relay.cbb.rows` 71, `page.cbb.cards` 37 of 71 drawn, 37 values lines, credit exact, no banner (its own doc).

## NOT verified (STAGED, Rule 74)

The deployed values, archive and isolation WERE verified live (above). What is still open:

- **`v2-live-labels` on real second halves: RESOLVED 2026-12-03; an overtime has still not been seen live.** It was blocked by no game being live at 21:32Z, so the check was vacuous. `cbb-live-verify.yml` run 47008930883, dispatched ALONE at 01:07:42Z with games in play (the evening of 2026-12-02, Eastern): **22 of 22**, `v2-live-labels` "54 live: H1,H2" (`outbox/cbb-live-verify-20261203T010810Z.json`). The done condition (N at least 1 naming `H2` or `OT`) is met by `H2`; the same read: `v2-200` 71 games, `v2-ids-match-espn` 0 missing and 0 stray, `v2-cbbd-values` sides 142 and joined 134, `v2-archive-seeded` 71 CBB rows, `key-in-no-response` over 14 responses. Client side of the same evening: field-tonight `outbox/cc-session-2026-12-02-cbb.md`, "Verified live with games in play" (the deployed page showed cards in play with `H2` clocks, and its own poll updated 17 of 23 scores in 135 s). The reminder (trigger `trig_01UbEJSg2fkX4rj8STNXwiG1`) fired at 01:31Z, after its checks were done, and is spent.
- **The vendor's third 429 text** is carried from the earlier addendum.
- **How long a cold join takes through the relay, and `STATUS_POSTPONED` on this board.** Neither was observed: the verifier's own `/cbbd/ratings` read warmed the cache before the board read, so the cold-build time is still unmeasured; the design does not depend on it (a slow build costs one `building` answer).
- **The seeder's behaviour on a real cancellation or move**: covered on a real SQL engine and in-process, not yet seen in production (none occurred in the first tick). `seed-coverage.yml`'s daily live half will judge it by event id.

## Integration state (Rule 65)

- **Relay contract:** `GET /v2/games?sport=cbb&date=<ET day>`: sides `{ name, abbr, score, teamId, curatedRank, cbbd }`, envelope `cbbd`; `GET /context/date/<ET day>?include=cbb`: the day's other rows, then the `cbb_games` rows with exactly the keys of a row in that response (CONTRACTS.md, "The vendor's values" and "cbb rows on /context/date?include=cbb"). TTLs: the board 15 s, the join 1 h in KV, `/context/date` 300 s.
- **Client consumer:** field-tonight `Cbb.decode`, `Cbb.applyToSlate`, `Cbb.valuesLine` (`src/Cbb.fs`), the slate request ends `?include=cbb`; the board is read once per slate load for a slate with a CBB card.
- **Status:** relay VERIFIED in-process and on a real engine; DEPLOYED/LIVE per the lines above; client per its own session doc. Known mismatches: none.

## Owner-only residual

The six `WHOOP_*` secrets in jubilant-bassoon's Settings and the app's side; the Durable Object cap for `/cbbd`; other vendors' terms unread; the 73 odds conflicts; the method gate leaving `/nba-clutch-update` and `/mlb-savant-update` unreachable. Team colours for cbb and the live close-game wording are filed as two CC-CMDs in field-tonight `docs/` (Rule 87.4).
