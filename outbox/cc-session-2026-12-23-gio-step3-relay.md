# CC session — 2026-12-23 — GIO step 3: period scores for NFL and college football (relay)

Owner: "Yes" to "Do you want me to build step 3 locally now, without pushing anything?"
Plan: field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, migration step 3.

## What was wrong

`/v2/gio` took period scores from the slate or the NHL only, and the slate's NFL and college football boards carry none. Read on the deployed route 2026-12-23 about 17:50Z:
NFL `espn:401873133` (2026-12-20) and CFB `espn:401874297` (2026-12-19) both served `linescores: null` while ESPN's scoreboard listed four quarters a side.

## What changed (local)

| file | change |
|---|---|
| `src/gio-v1.js` | `LINESCORE_BOARD_FAMILIES = ['football']`; `boardLinescores(side)`; the scoreboard the route already reads is the last source for the two lists, never for a game the slate says has not started; the `linescores` group names `espn_scoreboard` for it. No new request. |
| `scripts/check-gio-v1.mjs` | rows F14-F17; mutations M195-M201; F14, F16 and F17 added to the declared red sets of 10 older mutations they now also catch |
| `CONTRACTS.md` | one bullet, "Period scores for football" (same text in the client's copy) |

Unchanged: `/v2/games`, the game line, `src/game-facts.js`, every other sport.

## Verified here

| check | result |
|---|---|
| rows written before the change | F14, F16, F17 failed; F15 passed (nothing served the lists yet; M196 is what makes it fail) |
| `check-gio-v1` | PASS |
| `check-gio-v1 --mutate` | 201 of 201 caught |
| saved events, second reader (`value` against the route's `displayValue`) | 10,524 events, 586 football, 480 served, 0 differences; 9,938 other-sport events, none served |
| quarters add up to the final score | 954 of 954 finished football sides |
| laboratory parity | 238 of 238 cases; 137 of 137 mutations |

## Not verified

Nothing is pushed or deployed. The plan's done condition is the deployed route serving the lists for one game of each, after a deploy:

    curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio?sport=nfl&date=2026-12-20&event=espn:401873133"   # home [0,14,0,14], away [0,7,0,0]
    curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio?sport=cfb&date=2026-12-19&event=espn:401874297"   # home [7,17,10,10], away [0,0,12,6]

No live football game has been read through the new code; the live cases are saved events.

## Integration state

- Relay contract: `competitors.{home,away}.linescores: number[] | null` (an entry may be `null`), `provenance.groups.linescores {state, source}`; cache unchanged.
- Client consumer: none reads it yet (step 5 of the plan). field-tonight's decoder names no `linescores` field of the GIO.
- Known mismatch: none found.
