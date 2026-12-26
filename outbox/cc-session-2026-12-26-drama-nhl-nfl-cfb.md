# Session 2026-12-26 — NHL, NFL and college football read by the drama runner

Owner: "Yes, push, and cover nhl, nfl, and college football too". The push named there is the NBA record commit.
**Nothing in this entry has been pushed, and nothing has been written to the database.**

## What was stored
`drama_peak = 0` on rows with an ESPN event id: NHL 665, NFL 276, college football 925 (the runner had no reader for them).
13 NHL playoff finals had no value and no event id. 44 NHL rows carry NHL league ids (`2026xxxxxx`); each duplicates an ESPN row, so they stay as they are.

## Built (`scripts/drama-backfill.mjs`)
- The app's score table for hockey and both kinds of football. Goalie pulled and delayed penalty are not in ESPN's play data and are not scored.
- Hockey: goals summed from the scoring plays; the clock is turned from elapsed to remaining. Shootout attempts are counted apart and the winner gets one goal.
- Football: each play's score is the latest scoring play at or before it (matched by play id). A scoring play missing from the drives writes nothing.
- A game whose plays do not rebuild the stored final writes nothing, as for basketball.

## ESPN faults measured on the 1,879 games, and what they changed
- Football running score on a play: it goes down 790 times, in 465 of 1,201 games; in 9 college games the last play disagrees with ESPN's own final.
  The scoring-play list ends on the stored final in 1,201 of 1,201, never goes down, and every entry is in the drives.
- Hockey shootouts: 25 of 665 games list every attempt that scored, which added one or two goals too many under a plain sum.

## Dry run (real ESPN summaries, a local stand-in for the relay; every write caught, none sent)
- 1,878 of 1,879 built, 600 per run, four runs.
- Not built: event 401879450 (Blue Jackets v Red Wings, 2026-09-21): stored 0-0, ESPN says 1-0.

| sport | rows | median | 70 or more | distinct values |
|---|---|---|---|---|
| NHL (playoffs included) | 677 | 70 | 81% | 10 |
| NFL | 276 | 62 | 20% | 21 |
| college football | 925 | 57 | 10% | 25 |

NHL values bunch high and take few values because the app's table scores margins of one to three goals alike; the table was copied, not changed.
411 college games peak at 57: level at 0-0 on a first-quarter fourth down or inside the 20 is that score, and nothing later beat it.

## Checks
Lab `scripts/check-drama-backfill.py` 200 of 200; `scripts/mutate-drama-backfill.py` 105 of 105 caught (101 backfill, 4 reset).

## STAGED — unblocked by the owner's word, in this order
1. Push (the runner is read from `main`; a reset before the push would be marked 0 again).
2. Set the listed 1,865 zeros to empty: `outbox/drama-reset-ids-2026-12-26.json`, `UPDATE regular_season_games SET drama_peak = NULL WHERE drama_peak = 0 AND id IN (...)`.
3. Write the 13 playoff values from `outbox/drama-nhl-playoff-values-2026-12-26.json`, `WHERE drama_peak IS NULL`.
4. Run `drama-backfill.yml` four times, or let its schedule do it.
Verify: `SELECT sport, COUNT(*) FROM regular_season_games WHERE drama_peak IS NULL AND home_score IS NOT NULL GROUP BY sport` returns no NHL, NFL or CFB row.
(Read 2026-12-26 before any of this: the only empty rows with a score were 4 NBA rows, so the 20-game window is not blocked.)

## Done on the owner's "Yes to all, for all" (2026-12-26); supersedes "nothing has been pushed or written" above
1. Pushed: relay `e7a214ff0` (deploy run 51998186442, success), app `8c268487`, lab `dd04b1f2`.
2. `drama_arc` objects converted to the list of scores: 6 rows, not 3 (the app wrote 3 more finals that day before the deploy).
   6 of 6 read back equal to their samples. Old values: `outbox/drama-arc-objects-before-2026-12-26-second-read.json`.
3. Zeros emptied: 1,865 (`changes: 1865`), after counts and event-id sums matched the listed ids (college 925, NFL 276, NHL 664).
   To undo: set `drama_peak = 0` on the ids in `outbox/drama-reset-ids-2026-12-26.json` (their arcs were empty).
4. Playoff values: 13 of 13 written through `POST /archive/drama-by-id` (each `changes: 1`).
5. `drama-backfill.yml`, four passes by hand, one at a time (runs 52003051924, 52003973157, 52004623418, 52005107150):
   567, 541, 496 and 267 processed; 266 recompute calls, all HTTP 200. Each run is marked failed by one error, the NBA row below.

## Result, read from D1 afterwards
| sport | scored | lowest | highest | still 0 | empty with a score |
|---|---|---|---|---|---|
| college football | 926 | 32 | 85 | 0 | 0 |
| NFL | 276 | 52 | 85 | 0 | 0 |
| NHL (regular) | 664 | 52 | 95 | 45 | 0 |
| NHL playoffs | 13 | 61 | 95 | 0 | 0 |
| NBA | 531 | 52 | 74 | 0 | 4 |
- NFL, NHL and the playoffs equal the dry run in row count, sum of values and number of arc points; for the regular rows also in
  the sum of event id times value. College has one row more: event 401874417, a final of the same day.
- The 45 NHL zeros: 44 league-id duplicates and event 401879450 (stored score wrong).
- The 4 empty NBA rows: Knicks v Jazz 12-23 (retried, and fails the run, until it is 7 days old) and three older unbuildable ones.
- No `drama_arc` object is left. Lab `verify` run 51998340495 passed on re-run; relay guards 51998186432 passed.
- Relay `CONTRACTS.md identity check` 51998186414 failed once: it ran before the app's copy was pushed; re-run passed.
- Not recomputed: `night_stars` for the May and June playoff dates (as for the NBA playoffs).
