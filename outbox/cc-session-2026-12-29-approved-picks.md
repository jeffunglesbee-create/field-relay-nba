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
| World Cup night write-ups | 10 of 10 corrected and read back (owner: "World cup: Yes to all"; plan `outbox/recap-corrections-2026-12-29-wc-facts.json`; check run 52593974515, apply run 52594144900) |

## Score filler, first run on the new code (19:14Z, run 52594095728)

16 scores written, all dated 2026-08-04, run green, 417 rows left: 392 logged as "sport not in v2/games" (381 MLS, 6 La Liga,
2 IPL, 2 EFL Trophy, 1 PGA Tour), 14 with no ESPN id and no name match, 11 not final.

That label is wrong for MLS: `GET /v2/games?sport=mls` serves those days. The filler's sport list holds only MLB, WNBA and the
World Cup. Read-only trial over the 381 MLS rows (55 dates): 102 would match a finished game; 43 are second rows of matches that
already have a score (same date and home or away team), 35 of which would match, so filling them would score a match twice; the
other 236 do not match because team names are spelled differently. Nothing changed; adding MLS is the owner's call.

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
- The two `odds_history` rows that name a removed game id were left.
- `GET /context/game/...` and `GET /journalism/game/{eventId}` do not yet find a recap filed under the NHL's game number.
