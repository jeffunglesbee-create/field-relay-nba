# Session 2026-12-29: stored recap corrections

Owner, 2026-12-29, to the six-hour plan: "Yes to all" (database changes after saving a copy).

## The saved copies

Each plan file holds every row's old and new text; `MODE=restore` writes the old text back.

| file | rows | what is corrected |
|---|---|---|
| `outbox/recap-corrections-2026-12-29-hockey-shots.json` | 54 | shot figures written as 3 (57 rows matched; 3 are true and are left) |
| `outbox/recap-corrections-2026-12-29-draw-and-nfl.json` | 42 | 4 draw rows that left out the shootout; 38 NFL recaps with wrong records |
| `outbox/recap-corrections-2026-12-29-wc-group-stage.json` | 18 | World Cup knockout write-ups that said group stage |

One NFL row the check rejected is left unchanged (`game_recap_nfl_401872953`: its figure is true read as overall record).

## Dates, types and match ids (`outbox/column-corrections-2026-12-29.json`, 423 values)

95 NHL recaps and 313 NHL previews filed a day late; 9 in-game texts held as recaps become `game_live`; 6 World Cup match ids.
Applied by `scripts/apply-column-corrections.mjs` (`apply-column-corrections.yml`), which writes nothing if any row holds a third value.

500 more previews filed a day late are from other sports (`...-held-previews.json`). The approved line named the NHL, so they are not changed.

Effects: 27 NHL games will show two recap rows on one day (two writers, both already stored); the 9 retyped rows keep their recap ids.

## How the text was checked

- A second reader compared every row with the stored text byte for byte and every changed fact with ESPN.
- The NFL figures were recounted separately from ESPN results: every new figure is a record that team (or the pair) held.

## Not changed

Copies of the same NFL recaps held under other brief types, and night-time columns found to have the same faults.

## Applied 2026-12-29, after relay deploy run 52518908959

Each plan was run in `check` first (every row still held its old value), then `apply`, one at a time.

| plan | run | result (`-apply-result.json` beside the plan) |
|---|---|---|
| hockey shots | 52525257645 | 54 of 54 done, 0 write errors |
| draw and NFL | 52525335029 | 42 of 42 done, 0 write errors |
| World Cup group stage | 52525413477 | 18 of 18 done, 0 write errors |
| dates, types, match ids | 52525516445 | 423 of 423 done, 0 blocked, 0 id collisions |

The run reads every row back after writing and compares the whole text. Read again from D1 directly: six texts (two per
text plan) have the planned length.
