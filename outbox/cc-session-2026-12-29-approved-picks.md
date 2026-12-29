# CC session 2026-12-29: the approved picks

Owner, 2026-12-29: "All picks approved. have this done by 21:00z please", then "relay recap figure check also approved".

## Built

| Item | What | Commit | Proof |
|---|---|---|---|
| Recap figure check | It no longer reads the editorial block | `8dfcee7d5` | deploy run 52575883506, live 18:19:54Z |
| Editorial block limit | 360 budget, 540 cap; a block left out is logged | `6d8c1e75d` | check rows L8 and their mutants |
| Stored writes | What `POST /archive/brief` and `POST /archive/score-by-id` take from a caller (CONTRACTS.md, new section) | `2a02390d9`, `45f807b62` | `check-brief-write-gate.mjs` 24 of 24, mutants 35 of 35 |
| Pre-game rewrites | A game not yet started is written again only when the writer's prompt changes (odds provider spelling aside); in play and over as before | `add5596df` | `check-pre-game-once.mjs` 93 of 93, mutants 23 of 23; replay of 12-20 to 12-28: 1,287 of 2,144 pre-game writes would be skipped |
| Hockey cards | A finished hockey card serves its own final recap, not the text written during the game (`GET /context/date`) | `4a419d2b6` | `check-nhl-final-recap.mjs` 65 assertions, mutants 23 of 23; replay of 09-19 to 12-28: 690 of 690 finished cards show a final recap (337 showed in-game text before) |
| Score filler | Matches on the stored ESPN id and exits 1 when it cannot | `957dd9100` | `check-score-fill.mjs`; next scheduled run |

The app's copy of `CONTRACTS.md` is `0d146750` in jubilant-bassoon.

Detail on the hockey cards: `outbox/cc-session-2026-12-29-nhl-final-recap.md`.

## To verify after the deploy

1. `/deploy/verify` answers with the pushed commit.
2. The `curl` in CONTRACTS.md, section on the finished NHL card, prints `[ '401892997' ]`.
3. `POST /archive/score-by-id` without the secret answers 401.
4. `briefs.context_hash` of pre-game rows written after the deploy holds `|f:`.
5. The next score-filler run ends green with its writes.

## Stored data (written through the apply workflows, each read back)

| Item | Result |
|---|---|
| Write-ups | 18 of 18 corrected (apply run 52578657274) |
| Hockey recaps | 20 of 20 corrected (apply run 52578920035) |
| Hockey dates | 9 of 9 recaps moved to the game day (apply run 52578925102); 401879309 serves on 09-20, not 09-21 |
| Second game rows | 76 deleted after a saved copy (`outbox/duplicate-rows-removed-2026-12-29.json`); 0 left, 76 twins |
| Old third-party token | redacted from a saved log, its hash kept at zero (`6f2aabc0b`) |

## Score-checker count (read only)

Stored texts 2026-06-16 to 2026-12-29: relay game recaps had none of the three misses (0 of 5,293). The app's night write-ups
report a drawn game as a win in 157 rows: the app's prompt names the home team as winner on a level score. Not fixed.

## Not done, and why

- 10 World Cup write-ups with invented or wrong facts: before and after shown to the owner; waiting for a yes.
- Football-data key: the move is written and tested; it ships after the owner adds the new key as a repository secret.
- `game_recap_nhl_401892431`: date not moved. Its text has a false team record and its card already shows a clean brief.
- 9 hockey recaps (none shown on a page today) keep false power-play or series lines.
- The two `odds_history` rows that name a removed game id were left.
- `GET /context/game/...` and `GET /journalism/game/{eventId}` do not yet find a recap filed under the NHL's game number.
