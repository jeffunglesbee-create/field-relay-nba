# Session 2026-12-26: the drama backfill did not cover the NBA

Owner: "The backfill should've covered nba".

## What was wrong
Read from D1 `field-archive` and the runner's log, 2026-12-26.

- `scripts/drama-backfill.mjs` filed `NBA` under `other` and stored `drama_peak` 0 without reading the game. The mark
  is written once. NBA: 534 of 534 regular-season finals held 0 (2026-10-03 to 2026-12-25, all with an ESPN event id).
  Run 51936430146 (10:44Z) stored one of them.
- The zeros were served: `GET /archive/drama/percentile?sport=NBA&score=5` answered percentile 98.7 of 541 games. No
  caller was found in the app, field-tonight or laboratory sources.
- Playoff games are never offered: `/archive/drama-missing` reads `regular_season_games` only, and the NBA postseason
  rows hold no `espn_event_id`.
- The app's own backfill lists MLB and soccer only. Left as it is: the runner writes by real row id every two hours,
  and a second NBA reader in the app would duplicate it.
- The same `other` path holds NHL 709 of 709, NFL 276 of 276 and CFB 925 of 925 finals at 0. Not changed here.

## Built
`scripts/drama-backfill.mjs`, one reader for NBA and WNBA:

- NBA is read and scored on the basketball scale the WNBA already used.
- The score at each play is the sum of the scoring plays. ESPN's running score column ends off by 1 to 3 points in
  some games. Against the stored final: NBA 530 of 545 by the column, 541 by the sum; WNBA 241 of 247 by both.
- A clock of bare seconds ("34.8") is under a minute. It was read as 34 minutes.
- The plays must rebuild the stored final before anything is written. A game more than 7 days old whose plays do not is
  left empty without failing the run. A newer one counts as an error, as soccer does.

The basketball branch is otherwise the WNBA port: it adds no situation, upset or win-probability bonus. A tied score at
the opening is 52 on this scale, so 52 is the lowest value a game can take.

## Verified
Laboratory `check-drama-backfill.py` 171 of 171 in 13 scenarios; `mutate-drama-backfill.py` 66 of 66 caught. The NBA
scenario failed on the unchanged script first (NBA stored 0 unread). `probe-client-soccer-reader.mjs` used NBA as its
example of an unread sport and now uses NHL; its rehearsal is 22 of 22 against this script and the one on main.

Dry run over the real games, play-by-play read through the relay, writes recorded locally and sent nowhere: 534
regular-season rows and 11 playoff rows with a stored final. 541 of 545 get a value (regular season: min 52, median 57,
max 74). Left empty: events 401898716, 401901823, 401910021, 401910178. In the dry run every regular row was dated old;
on real dates 401910178 (2026-12-23) fails the run until 2026-12-31.

## Playoff values (not written)
Arcs and ids: `outbox/nba-playoff-drama-2026-12-26.json`.

| row | stored now | computed |
|---|---|---|
| `nba-ecf-2026-g1` | 44 | 74 |
| `nba-wcf-2026-g3` | empty | 52 |
| `nba-ecf-2026-g3` | 52 | 52 |
| `nba-wcf-2026-g4` | empty | 52 |
| `nba-ecf-2026-g4` | 44 | 52 |
| `nba-wcf-2026-g5` | 52 | 52 |
| `nba-wcf-2026-g6` | 52 | 52 |
| `nba-wcf-2026-g7` | 52 | empty (the row has no final score) |
| `nba_finals_2026_g1` | empty | 70 |
| `nba_finals_2026_g2` | 52 | 70 |
| `nba_finals_2026_g3` | empty | 70 |
| `nba_finals_2026_g4` | empty | 70 |

The values stored now came from other games held at the same schedule position (session doc
`outbox/cc-session-2026-12-26-gio-phase1-and-stored-copies.md`).

## Done on the owner's yes (2026-12-26, about 17:11Z)
- Pushed: relay `8ef39e430`, laboratory `4a1ea9f7`.
- `UPDATE regular_season_games SET drama_peak=NULL, drama_arc=NULL WHERE sport='NBA' AND drama_peak=0 AND (drama_arc IS
  NULL OR drama_arc='null')`: 534 rows changed. After it, all 542 NBA rows are empty and 534 are listed for the job.
- 7 playoff rows emptied, then the 11 values above written through `POST /archive/drama-by-id` (each `changes: 1`) and
  read back. `nba-wcf-2026-g7` left empty. What the 7 rows held: `outbox/nba-playoff-drama-before-2026-12-26.json`.
- Not recomputed: the `night_stars` entries for the May and June playoff dates, written 2026-08 from the old values.

## Refill verified (2026-12-26)
Run 51981577484, dispatched on the owner's yes at 17:19Z. `=== Done: 531 processed, 1 errors, 4 deferred ===` (the error
is counted as processed: 530 `[ok] NBA`). `night_stars` and `jinx` recomputed for 77 dates each, every call 200.

- D1 after it: 530 NBA regular-season rows filled (lowest 52, highest 74), 0 zeros. 12 empty: 4 listed for the job and
  8 with no score yet.
- The run is marked failed by one game, `Knicks` v `Jazz` 2026-12-23 (401910178: plays rebuild 114-123, stored 114-127).
  It is inside the 7-day window until 2026-12-31. The other three unbuildable events logged `[unbuildable]`.
- `/archive/drama/percentile?sport=NBA&score=60` answers 51.2 of 541 games.

No second run: it would read the same four games and write nothing.

## Also seen
- `POST /archive/drama-by-id` takes no secret; it writes only an empty row.
- `Grizzlies` v `Hornets` 2026-10-16 (event 401901822): the stored final is 117-98, ESPN's official final 116-98.
