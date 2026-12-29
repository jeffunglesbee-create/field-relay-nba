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

## How the text was checked

- A second reader compared every row with the stored text byte for byte and every changed fact with ESPN.
- The NFL figures were recounted separately from ESPN results: every new figure is a record that team (or the pair) held.

## Not changed

Copies of the same NFL recaps held under other brief types, and night-time columns found to have the same faults.
Result of the apply run: see the `-apply-result.json` files beside each plan.
