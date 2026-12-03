# CC-CMD 2026-12-03: a tournament the page links to as live has a draw the relay refuses (409)

**Status: OPEN. Nothing built. Found by `tonight-deployed-probe` (field-tonight run on d661de3).**

## Evidence (probed 2026-12-03 through probe_relay_route, tournament in play, not completed)
- `GET /bsd/tennis/draw?tournament=216` -> **409** `a player appears twice in one round`: Round of 32, player 63, matches 62220 and 62207; `matchDateRange` 2026-11-30..2026-12-04; `mainDrawMatches` 27.
- `GET /bsd/tennis/draw?tournament=77&season=2026` -> 200, `complete:true`, 127 main-draw matches (the control).
- `GET /bsd/tennis/matches?tournament=216` -> 404 (no such route; only `/bsd/tennis/matches/by-date`).
- Field-tonight's Live now line links every tournament with a match in play; the page then shows "The draw did not load. 409 ...". The relay's refusal is deliberate and documented at the code (src/index.js ~12217-12265, Antalya 2026-09-06): two events under one tournament id in the same calendar year cannot be separated by the year-of-match_date season partition.

## What is NOT known (Rule 100: each premise gets one refuting command first)
| premise | refuting command |
|---|---|
| 216 is a weekly series (UTR/ITF style) whose weeks share an id | `/bsd/tennis/tournaments` row for 216: name, category |
| the two events are separable by a date gap | list 216's main-draw rows by date (a runner script over the BSD matches with `tournament=216`); a gap of at least one idle day between the two clusters would support a split, none would refute it |
| the first probe failure (2c54014) was the same draw | none: that run had no diagnostics; do not claim it |

## Candidate fixes (choose after the table above is filled; do not build before)
1. **Relay (Rule 60 owner):** partition an id's rows into editions by a measured date-gap rule, serve `edition` as a selector, keep the 409 when no gap separates them. Only if the gap premise holds on measured data.
2. **Page (field-tonight):** link a tournament's draw from Live now only when the relay can serve it. Needs the relay to say so (a draw-able flag on the tournament census), otherwise the page compensates for a relay fact (Rule 64).

## Done condition
`curl .../bsd/tennis/draw?tournament=<the live id>` returns 200 with a single edition, OR Live now does not link a draw that answers 409; `tonight-deployed-probe` on a later run prints `drawLive.panel.loaded: true` for the tournament it links, in `outbox/tonight-deployed-manifest-latest.json` on field-tonight main.

BUILD-ON-A: searched `docs/` and `outbox/` here and in field-tonight for the 409 text: no existing CC-CMD covers it.
