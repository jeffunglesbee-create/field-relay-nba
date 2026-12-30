# CC session 2026-12-29: the approved picks

Owner, 2026-12-29: "All picks approved. have this done by 21:00z please", then "relay recap figure check also approved".

## Built

| Item | What | Commit | Proof |
|---|---|---|---|
| Recap figure check | It no longer reads the editorial block | `8dfcee7d5` | deploy run 52575883506, live 18:19:54Z |
| Editorial block limit | 360 budget, 540 cap; a block left out is logged | `8f6828ece` | check rows L8 and their mutants |
| Stored writes | What `POST /archive/brief` and `POST /archive/score-by-id` take from a caller (CONTRACTS.md, new section) | `ca772daaf`, `5238ea410` | `check-brief-write-gate.mjs` 24 of 24, mutants 35 of 35 |
| Pre-game rewrites | A game not yet started is written again only when the writer's prompt changes (odds provider spelling aside); in play and over as before | `f42274306` | `check-pre-game-once.mjs` 93 of 93, mutants 23 of 23; replay of 12-20 to 12-28: 1,287 of 2,144 pre-game writes would be skipped |
| Hockey cards | A finished hockey card serves its own final recap, not the text written during the game (`GET /context/date`) | `da684375b` | `check-nhl-final-recap.mjs` 65 assertions, mutants 23 of 23; replay of 09-19 to 12-28: 690 of 690 finished cards show a final recap (337 showed in-game text before) |
| Score filler | Matches on the stored ESPN id and exits 1 when it cannot | `fa34049e8` | `check-score-fill.mjs`; next scheduled run |
| Football-data key | Read from the `FOOTBALL_DATA_TOKEN` secret; `/fd` answers 503 without it; the former value's hash is kept at zero | `6f9f87c7f` | key check run 52590228239: the secret is set and the provider answers 200 |

The app's copy of `CONTRACTS.md` is `0d146750` in jubilant-bassoon.

Detail on the hockey cards: `outbox/cc-session-2026-12-29-nhl-final-recap.md`.

## Deploy and checks

The first deploy of the second push (run 52593920580, `ffc8d3924`) failed at step 40: the cbbd mutations assumed `CBBD_API_KEY` was the
last secret line, which stopped being true when `FOOTBALL_DATA_TOKEN` was added after it. Fixed in `30c130860`; run 52601961328 was live at
20:43:17Z and Repo guards run 52601963915 passed.

Read after it (20:44Z): `/deploy/verify` shows `30c1308`; finished hockey cards of 12-28 show a final recap, 7 of 7 (was 4 of 7); an
unsigned score write answers 401, and so does an unsigned brief of a kind the app does not write; the CONTRACTS.md `curl` prints
`["401892997"]`; `/fd/competitions/PL` answers 200; `/archive/score-missing` lists 417 rows, 0 of them dated 2026-08-04.

5 pre-game rows written after the deploy hold `|f:` in `context_hash` (the first at 20:46:21Z). The score filler had already run green
on the new code (below). Not yet seen: an app-sent brief since the deploy (none by 21:34Z).

Correction (21:35Z): an earlier version of this line said the app sent 13 briefs between 18:00Z and 20:38Z. Of the 13 `source='client'` rows,
10 were this session's World Cup edits. The app wrote 3, all at 20:38Z. The route still takes the app's posts: every kind the app sends is on
the list in `src/app-brief.js`, and an app-shaped post to an existing id answered 200 `stored:false` at 21:34:54Z and changed nothing. A repeat
of an existing id is now dropped (add-only, as approved).

## Stored data (written through the apply workflows, each read back)

| Item | Result |
|---|---|
| Write-ups | 18 of 18 corrected (apply run 52578657274) |
| Hockey recaps | 20 of 20 corrected (apply run 52578920035) |
| Hockey dates | 9 of 9 recaps moved to the game day (apply run 52578925102); 401879309 serves on 09-20, not 09-21 |
| Second game rows | 76 deleted after a saved copy (`outbox/duplicate-rows-removed-2026-12-29.json`); 0 left, 76 twins |
| Old third-party token | redacted from a saved log, its hash kept at zero (`6f2aabc0b`) |
| World Cup night write-ups | 10 of 10 corrected and read back (owner: "World cup: Yes to all"; plan `outbox/recap-corrections-2026-12-29-wc-facts.json`; check run 52593974515, apply run 52594144900) |

## Score filler, first run on the new code (19:14Z, run 52594095728)

16 scores written, all dated 2026-08-04, run green, 417 rows left: 392 logged as "sport not in v2/games" (381 MLS, 6 La Liga,
2 IPL, 2 EFL Trophy, 1 PGA Tour), 14 with no ESPN id and no name match, 11 not final.

That label is wrong for MLS: `GET /v2/games?sport=mls` serves those days, and the filler's sport list holds only MLB, WNBA and the World
Cup. A first trial matched team names as text and read 236 rows as "spelled differently"; the relay's resolver (`src/identity-resolver.js`)
knows all 30 clubs, and the cause was the date (next section). MLS was not added to the filler: its only rows without a score are now the
5 playoff rows below.

## MLS copies removed (owner: "Yes, fix the seed and remove the copies")

**Cause.** The app repo's weekly seed (`scripts/seed-mls-return-2026.py`) dated a match by its UTC day, so an evening match got a second row
a day late. The 12-19 cleanup deleted 181 such rows and the seed's 12-21 run put 138 of them back.

**Seed.** It now takes the America/New_York day, adds only matches still to be played, and has no weekly schedule (jubilant-bassoon
`da916899`; its new test failed on the old code and passes on the new).

**Removal.** Order: copy and push (`outbox/mls-seed-copies-removed-2026-12-29.json`, `59afafb2f`), then write. Every statement was first run
on a local SQLite loaded from the copy, and counted on the live archive before it wrote.

| Step | Rows | Rule |
|---|---|---|
| Opening odds copied onto the scored match | 9 | only the copy held one; taken before kickoff, within 48 h |
| `odds_history` rows moved to the scored match | 27 | the earlier repoint tool's rules: the match has none, has an ESPN id and both odds; before kickoff; vendor start within 3 h |
| `change_log` rows | 376 | `collision_cleanup`, `row_deleted`, `new_value` = the scored match |
| Rows deleted from `regular_season_games` | 376 | MLS, no score, dated before 12-29, not one of the 5 playoff rows; no brief or note names one |

Read back through the public routes: 0 of the 376 left; 280 of 280 scored matches present, 9 of them changed in `opening_odds` only and the
rest unchanged; 220 of 220 `odds_history` rows where expected.

**Kept or not carried over.** 83 `odds_history` rows stay under removed ids (66: the match has its own; 16: taken after kickoff; 1: a second
row for the same match). Odds that differed between a copy and its match stay as the match has them; the copy file holds both. The 5 rows
`MLS_2026-12-02_e401933716`, `717`, `718`, `720`, `736` are not copies: ESPN answers 404 for those ids (a control id answered 200).

**Gap, not fixed.** `scripts/check-archive-date-keying.mjs` reads only rows with a `start_time`; the seed writes none, so it cannot see them.

## Score-checker count (read only)

Stored texts 2026-06-16 to 2026-12-29: relay game recaps had none of the three misses (0 of 5,293). The app's night write-ups
report a drawn game as a win in 157 rows: the app's prompt names the home team as winner on a level score. Not fixed.

## Earlier specs read (after the owner asked, 2026-12-29)

None of today's changes undoes an earlier ruling.

- `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md`: "last in priority" kept; only the size cap moved.
- `docs/CC-CMD-2026-10-14-archive-game-unauthenticated-write.md`: the 2026-10-18 "gate it" ruling, applied to two more write routes.
- `docs/CC-CMD-2026-12-19-journalism-cost-levers.md`: the pre-game skip acts on lever 6, the same prompt generated again.
- `docs/outbox/cc-score-fill-then-drama-2026-07-05.md`: already records team-name matching failing.
- `docs/CC-CMD-2026-10-22-journalism-game-route-prefixed-ids.md`: still open; a note added.
- Drive: searched by text; its hits are copies of session records. One was opened.

## Not done, and why

- `game_recap_nhl_401892431`: date not moved. Its text has a false team record and its card already shows a clean brief.
- 9 hockey recaps (none shown on a page today) keep false power-play or series lines.
- The two `odds_history` rows that name a removed game id (hockey, from the 76) were left.
- `GET /context/game/...` and `GET /journalism/game/{eventId}` do not yet find a recap filed under the NHL's game number.
