# CC-CMD 2026-12-18: Archive rows with null `streams` (task B of the picks persistence CC-CMD)

**Repo:** field-relay-nba (a writer fix and a backfill); the consumer is field-tonight (`docs/CC-CMD-2026-12-17-picks-persistence-priority-backfill.md`, task B, whose census and MLB fill measured the gap).
**Type:** B (bug in a writer) plus a data backfill. **Status:** FILED. Task 1 (the read-only probe) is BUILT and RUN (section 3a); Tasks 2 to 4 are unblocked for the sports section 3a names and NOT built (they change the production writer and write to D1; awaiting the owner's go-ahead).

## 0. BUILD-ON-A

Searched `docs/` and `scripts/` by content (`streams`, `broadcasts`, `buildStreamsFromESPN`, `ARCHIVE-SEED`), not by title.
- `CC-CMD-2026-07-16-broadcast-chip-durable-fix.md` made `buildStreamsFromESPN` feed the V2 adapters' `streams` array. Different field (the V2 board's structured array), not the archive's free-text column. Nothing here undoes it.
- `CC-CMD-2026-10-10-bsd-broadcasts-territory.md` (DONE) built `/bsd/events/:id/broadcasts`. Not the archive column. Untouched.
- `CC-CMD-2026-12-14-archive-coverage-census.md` measures per-sport row counts, not `streams`. This CC-CMD's probe is a second read-only script beside it and reuses its `normalizeRows`.
- field-tonight `docs/CC-CMD-2026-12-01-efl-streaming-listings.md` owns the EFL tiers' broadcast listing (Roku/Golazo). The probe below says whether ESPN has anything for them; if it does not, they stay with that CC-CMD.
- No open CC-CMD covers the archive writer's `streams` omission.

## 1. What was measured (Rule 73: 2026-12-18, `regular_season_games` only, dates 2026-05-01 to 2026-12-17, Cloudflare D1 query on ARCHIVE_DB `cc49101c`; `postseason_games` NOT measured yet, the probe reads both)

Rows with `streams` null or blank, by `sport`, with the total in brackets: MLS 422 (752), MLB 295 (1358), EFL League Two 227 (227), EFL Championship 223 (252), EFL League One 219 (219), golf 142 (142), EFL Trophy 109 (109), NBA 92 (473), FIFA World Cup 92 (103), AFL 74 (74), Ligue 1 67 (128), CFL 53 (53), NHL 52 (661), EFL Cup 49 (85), UEFA Europa Conference League Qualifying 47 (48), FA Cup 45 (60), WNBA 28 (263), `wnba` (lowercase) 23 (23), UEFA Europa League Qualifying 21 (24), PGA Tour 13 (27), UEFA Champions League Qualifying 11 (11), CFB 7, UEFA Champions League 5, NFL 3, UEFA Europa League 3, UEFA Europa Conference League 3, La Liga 2, AFLW 1. EPL, Serie A, Bundesliga, IPL: 0. The null rows are scored (final) in every sport except MLS (3 of 422 scored) and EFL Trophy (107 of 109). **MLS is a different problem and not a `streams` gap**: 419 of its 422 null rows are unscored, 414 have no ESPN id, and their ids are `YYYY-MM-DD-mls-xxx-yyy` rather than `MLS_<date>_e<id>`; on 2026-09-04 there are 15 of them (the day's whole slate, long team names, opening odds, no start time, no scores) beside ONE `MLS_2026-09-04_e761770` row that has scores and streams. Measured 2026-12-18; the cause is not known and is not asserted. Filed separately: `docs/CC-CMD-2026-12-18-mls-unscored-slate-rows.md`. Of the 419, none reached a reconstructed pick in field-tonight (none of its 231 v1 reconstructed days names an id of that shape, checked 2026-12-18).

Two shapes, from one more query (`opening_odds` and `start_time` present, null-streams rows against rows with streams):
- NHL: of 52 null rows, 2 have opening odds and 14 a start time; of 609 rows with streams, 547 and 609. NBA: 46 of 92 and 85 of 92, against 351 of 381 and 381. WNBA 16 of 28 and 23 of 28 against 204 of 235 and 202 of 235. MLS 222 of 422 and **26** of 422 against 285 of 330 and 309 of 330. Null-streams rows are much more often rows with no pre-game seed. Only a reading, not yet a proof.
- MLB: of 295 null rows, 193 have opening odds and 221 a start time, so most MLB nulls WERE seeded. By month (null of total): May 60 of 61, June 105 of 110, July 74 of 370, August 41 of 414, September 15 of 370, October 0 of 33. MLB's gap is concentrated in May and June and thins to zero, a different shape from NHL and NBA.

## 2. What the code does (read from `src/index.js` at HEAD `a92bcae0`; read, not run)

- The pre-game seed (`[ARCHIVE-SEED]`, in the journalism cycle, after the `no game lines` check) POSTs `/archive/game` with `streams: gm.broadcasts.join(', ')` where `gm.broadcasts` is `comp.broadcasts` names. It skips any game whose `espn_event_id` already has a row ("Skips any row that already exists (any state)"), so `streams` is written once, from what ESPN listed at that tick.
- The final-state catch-up (`[ARCHIVE-CATCHUP]`) POSTs the same route with scores, `went_to_ot` and `start_time`, and **no `streams` field**, although `gm.broadcasts` is already in `gameMeta` on that path.
- `/archive/game`'s two upserts say `streams = COALESCE(excluded.streams, streams)`: a later non-null value fills a null and a null never erases a value. A write can therefore only help.
- Writers not on this ESPN walk: AFL, AFLW (aflapi, `seedAflwArchive`), CFL, golf, the UEFA labels and the World Cup have their own paths; the walk's `LEAGUES` holds 17 labels (NBA, NFL, NHL, MLB, WNBA, EPL, MLS, La Liga, Serie A, Bundesliga, Ligue 1, EFL Cup, EFL Trophy, EFL Championship, EFL League One, EFL League Two, FA Cup).

## 3. Premises, and the one command that tests each (Rule 100)

| premise | refuting command | state |
|---|---|---|
| ESPN's scoreboard still lists a broadcast for a game that has finished | Task 1 (the probe; ESPN is read on a runner) | UNTESTED. A backfill from ESPN is only worth building if this holds. |
| Null rows with no pre-game seed come from the catch-up omitting `streams` | Task 1's seeded/unseeded split, then Task 2's forward check | READ in code, not run |
| MLB's May and June nulls are ESPN not listing MLB games' broadcasts then | Task 1 on the MLB rows (ESPN's broadcasts, by seeded/unseeded) | UNTESTED; the shape differs from the other sports |
| the lowercase `wnba` rows (23 of 23 null) come from a second writer | `grep -an "'wnba'" src/index.js src/game-do.js` and a D1 query of those ids | UNTESTED; carried here because it is a null source, not fixed here (touch-only) |

## 3a. Task 1's result (run 50366162137, 2026-12-18, window 2026-05-01 to 2026-12-17, both tables, 17 labels)

Its own coverage line: `2019 of 2019 null-streams rows classified (0 not classified); 17 labels asked; 568 scoreboard reads`. Counts per label of the rows ESPN's scoreboard (the row's day or the next) lists a broadcast for NOW, against all null rows asked:
MLB 293 of 295 (193 of them seeded rows), WNBA 28 of 28, NBA 40 of 92 (39 unseeded), EFL Championship 127 of 223 (all unseeded), EFL Cup 10 of 49, NFL 3 of 3, La Liga 2 of 2, MLS 3 of 608, EFL League One 1 of 219, FA Cup 1 of 45, NHL 1 of 52, EFL League Two 0 of 227, EFL Trophy 0 of 109, Ligue 1 0 of 67. **509 of 2019 rows can be filled from ESPN.** On the board with NO broadcast listed: EFL League Two 227, EFL League One 218, EFL Trophy 108, EFL Championship 96, Ligue 1 67, NBA 52, EFL Cup 39, FA Cup 44, NHL 13. NHL: **38 of 52 are not on ESPN's board for the row's day or the next** (their `espn_event_id` was not found; cause not established, not asserted). MLS: **600 of 608 have no ESPN id** (the second CC-CMD's rows; across both tables, not 414 as in the regular table alone).

What it settled (premises of section 3):
- ESPN still lists broadcasts for finished games: TRUE for MLB, WNBA, NBA (partly), EFL Championship (partly), NFL, La Liga; FALSE for the EFL lower tiers and Trophy, Ligue 1, and almost all of FA Cup and NHL.
- The seed reads only `comp.broadcasts`, never `geoBroadcasts`, so a game ESPN lists only in `geoBroadcasts` would be missed: REFUTED as the cause. Every one of the 509 fillable rows has a `broadcasts` name the seed would write (`withGeoBroadcastsOnly` is 0 in every label).
- MLB's seeded rows (193 of 295 with opening odds) have a broadcast listed now and had none when seeded: consistent with "the seed writes once, from what ESPN listed that tick, and skips the row afterwards". Not yet shown for the seed tick itself (that needs a read at seed time, which is Task 2's own check).
- EFL Championship and NBA fillable rows are almost all unseeded (127 of 127; 39 of 40), consistent with the catch-up path omitting `streams`.
- The 1,510 rows ESPN cannot fill are not this CC-CMD's to fill from ESPN: EFL lower tiers and Ligue 1 stay with other sources (field-tonight's Golazo CC-CMD for the EFL tiers), NHL's 38 and MLS's 600 are findings, and `notAsked` in the artifact names golf 142, FIFA World Cup 92, AFL 74, CFL 53, UEFA qualifiers, lowercase `wnba` 23, PGA Tour 13, CFB 7 and others.

## 4. Tasks

**Task 1 (BUILT 2026-12-18).** `scripts/archive-streams-probe.mjs` (read-only, counts only, no broadcaster name; its own `--self-test` and `scripts/mutate-archive-streams-probe.mjs`, 14 of 14 mutants caught) and `.github/workflows/archive-streams-probe.yml` (dispatch). For each null-streams row of the 17 walked labels in both tables it fetches ESPN's scoreboard for the row's day and the next, and counts per label: no ESPN id, event not on the board, on the board with no broadcast, on the board WITH a broadcast, each split by seeded and unseeded. The artifact is `outbox/archive-streams-probe-latest.json`; its `coverage` line names how many rows were classified of how many, and its `notAsked` lists the null rows of labels it did not ask (Rule 91). **Done condition:** that file exists, `coverage` reads `N of N null-streams rows classified`, and every label in section 2's list appears in `perLabel`.

**Task 2: stop making nulls (writer fix).** UNBLOCKED by 3a for MLB, WNBA, NBA, EFL Championship, NFL and La Liga. For the other labels ESPN lists nothing and the writer has nothing to write. The change: (a) add `streams: gm.broadcasts.length ? gm.broadcasts.join(', ') : null` to the catch-up's body (one line; the same join the seed uses, so Scout's exact-string registry reads it the same; `/archive/game`'s COALESCE means it cannot clobber); (b) the seed's existing-row check selects `streams` too and, for a row whose `streams` is null while ESPN now lists a broadcast, writes it. If ESPN does not list a broadcast for finals, there is nothing for the writer to fix and this task closes with that number. **Rule 90 first:** a check that the catch-up body carries `streams`, made to fail by removing the line. **Done condition:** on the first day after deploy, `SELECT sport, COUNT(*) FROM regular_season_games WHERE date = <that day> AND (streams IS NULL OR TRIM(streams) = '') AND espn_event_id IN (<ids the day's scoreboards list with a broadcast>) GROUP BY sport` returns no row for the 17 labels.

**Task 3: fill the past.** UNBLOCKED for the 509 rows of 3a. Only rows the probe classified `eventWithBroadcast`. The write is `UPDATE ... SET streams = ? WHERE id = ? AND (streams IS NULL OR TRIM(streams) = '')` or an existing route that cannot overwrite (probe first: what write paths `/archive/*` and `/d1/execute` allow; a route that writes more than `streams` is not used). First write wins; a row that already has streams is never touched. The value is the seed's own join of `comp.broadcasts` names. A workflow dispatch with `from`/`to`, a coverage line naming rows asked, written, and skipped because they already had a value. **Done condition:** the per-label `COUNT(*)` of null-streams rows (the section 1 query) equals the probe's `noEspnId + eventNotOnBoard + eventNoBroadcast` for that label, and no label's non-null `streams` changed (a before/after count of non-null rows rises by exactly the rows written).

**Task 4: the consumer re-reads.** Not in this repo: field-tonight task D in `docs/CC-CMD-2026-12-17-picks-persistence-priority-backfill.md` (added with this filing) re-runs the reconstruction into a new directory after Task 3, because v1 and v2 are first-write-wins and are not rewritten.

## 5. What this does not do, and why

- **EFL tiers and golf.** If the probe shows ESPN lists nothing for the EFL tiers, their gap stays with field-tonight's Golazo CC-CMD. Golf is `NotAContest`, never a pick.
- **AFL, CFL, the UEFA labels and the World Cup** are not walked from ESPN (or not by this table) and are named in `notAsked`. Each needs its own source decision; none is guessed here.
- **MLS's 419 unscored rows** are the second CC-CMD above, not this one: a backfill of `streams` onto a row that is never played would be filling a number onto a row that should not be there. The probe excludes nothing by id shape, so its MLS line will count them as `noEspnId` and the section 1 query's `null_and_scored` shows them apart.
- **The lowercase `wnba` label** is a labelling finding (23 rows). Fixing it is not part of this CC-CMD (touch-only); the probe names how many of its rows are null.
- **Rule 45.** The relay already stores ESPN's broadcast names in this column. Nothing in this CC-CMD adds a vendor-term judgement; whether ESPN's terms allow the stored listing is for a human to read.
- **RELAY-IS-DUMB.** A broadcaster listing is a fact any data vendor publishes, not a watch recommendation, and it is served on pull from the archive.

## 6. Outbox manifest (last task)

`outbox/cc-session-2026-12-18-archive-streams-gap.md`: commit, the probe run id and its artifact's coverage line, each task's done-condition output, and the residual (only rows ESPN cannot list).
