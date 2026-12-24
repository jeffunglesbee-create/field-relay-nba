# CC session 2026-12-24: `/v2/gio` finds an NHL game by its ESPN id

## Found

field-tonight's Dossier block (its commit `f3a56d6`, deployed 2026-12-24) asks `GET /v2/gio` with the slate row's `espn_event_id`. Read on the
deployed relay, sport by sport, with real slate rows: NBA 4 of 4, CFB 4 of 4, NFL 1 of 1, MLB 4 of 4, WNBA 3 of 3 and CBB 4 of 4 answered
200; **NHL 0 of 4: 404 `game not found on slate`** (2026-12-22). The same game answered 200 by its NHL game id.

Cause: the NHL slate carries no ESPN id, so the route's lookup among slate games could not match one. `CONTRACTS.md` promises the ESPN id as a
way to ask. The route resolved the ESPN twin only after it had found the game.

How it got through: field-tonight's captured NHL body was fetched by the NHL game id, and its browser check opens no NHL Dossier. That the
page's id is accepted for every sport was not probed before building.

## Built

`src/gio-v1.js`: when a number matches no slate game on the NHL slate, the date's NHL archive rows are read once and the game whose ESPN twin
(`resolveNhlTwins`, the rule already used) is that id is served. A failed read answers 502 `archive lookup failed`, not 404. `CONTRACTS.md`
says so (relay and client copies).

## Verified on this machine

- `scripts/check-gio-v1.mjs`: rows R2c to R2f new; R2c, R2d and R2e failed before the change. PASS after it.
- `--mutate`: 218 of 218 caught, M216 to M218 new; M5 and M44 now also declare R2c.
- Every `run:` step of `deploy.yml` and `guards.yml` that makes no outward call, on clean copies: 227 of 237 exit 0. The other 10 exit as they did in the
  previous full run: 9 lack `RELAY_SHARED_SECRET` or `RELAY_GH_PAT` here, 1 passes the 900 s limit. 38 steps with outward calls were not run.

## The premise read on live data

The fix needs an archive row for each game the page shows. Read 2026-12-24 (`resolveNhlTwins` and the route's direct match over the deployed `/context/date` rows and
`/v2/games` slate): 2026-12-20 to 12-22, 27 of 27 ids find their game (25 by twin, 2 whose row holds the NHL id). The rows were written at 10:00, before their start, in
25 of 27. Dates 12-27 and 12-28 have 7 slate games each and no archive row yet, so the page lists none of them. Playoff rows (`postseason_games`, 15 NHL) hold no ESPN id.

## Deployed and read (2026-12-24)

- Pushed to `main` (owner: "Yes"), head `529390a6b`. Deploy run 51629795277, guards run 51629795268, contracts identity 51629795207: success.
- Deployed relay, `/v2/gio` by ESPN id for every NHL row of 2026-12-20 to 12-22: **27 of 27** answer 200 with the right home team and injury counts. An unknown id is 404; the
  NHL-id and NBA reads answer as before.
- field-tonight's build (same source as deployed), served on this machine with the deployed relay's live answers, 390 px wide: the block shows in **11 of 11** NHL Dossiers of 2026-12-22.

## Not verified

The deployed page's own address was not loaded (not reachable from here). No NHL game was in play.
