# A3 stage 2: the second production read of the figure-window record, 2026-12-19 01:16Z

Scheduled read (own follow-up of `outbox/cc-session-2026-12-18-a3-stage2-relay-done-condition.md`). Route: `GET /quality/figure-window?date=<UTC enqueue date>&limit=200`, read with `curl` from the relay host at 01:15:58Z and again at 01:17:56Z.

## Done condition: `coverage.compared >= 1` is MET

| date (UTC enqueue) | rows | compared | no_comparator | sport_not_judged | figures | mislabels |
|---|---|---|---|---|---|---|
| 2026-12-18 | 65 | 40 | 2 | 23 | 34 | 0 |
| 2026-12-19 | 49 | 35 | 5 | 9 | 76 | 2 |
| both | 114 | 75 | 7 | 32 | 110 | 2 |

Both answers: `ok`, `hasMore: false`, `total` equal to the rows served (65 and 49), so no row was left behind a page. The sums agree with the verdict counts (110 figures: 70 `GAME-LEADER-GAME-WINDOW`, 36 `SEASON-LEADER-SEASON-WINDOW`, 2 `GAME-LEADER-WITH-SEASON-WINDOW`, 1 `NO-LEADER-NAMED`, 1 `LEADER-NO-WINDOW`). Coverage of this read: the two dates the route can hold today (ids 1 to 114), all rows of both, none sampled.

By sport and brief type: NBA 49 compared (all `game_live`); NHL 26 compared (23 `game_live`, 3 `game_recap`) and 7 `no-comparator` (4 `game_live` and 1 `game_recap` on 12-19, 2 `game_recap` on 12-18); 32 soccer and CFB rows `sport-not-judged`.

## What the compared rows say

- **The mislabel the census measured is in production data.** One row, id 71 (2026-12-19, NHL, `game_live`, game 401892956): leaders line `Game leaders: DET: J.T. Compher 1 Goals, Keegan Kolesar 1 Assists, J.T. Compher 1 Points`; the brief says "J.T. Compher leads the Red Wings with 1 goal this season ... Keegan Kolesar adds 1 assist this season". Both figures are verdict `GAME-LEADER-WITH-SEASON-WINDOW` (a game figure written as a season figure). 2 mislabels in 110 figures, in 1 of 75 compared rows.
- **NHL by window:** 49 figures in 26 compared rows: 36 are season figures under a `Season leaders` line (correct), 11 game figures under a `Game leaders` line (correct), 2 the mislabel above. Do not set this against stage 1's "33 of 49 NHL this-season goal figures were game goals": that read was the last write of each stored brief, this one is every write across two days, and most NHL rows here (17 of 26) carry a pre-game `Season leaders` line, where "this season" is correct. The populations differ; no cause is claimed.
- **NBA labels the extractor does not map:** 32 of 49 NBA compared rows have `items_counted < items_total`. 30 are `Season leaders: ... PPG / RPG / APG` rows (0 of 6 counted, every one `game_live`, none with a figure): by design, `src/figure-window.js` lines 35 and 36 say per-game averages are not mapped ("a count figure is never an average"), so a pre-game NBA brief's figures are **not judged**: 30 of 49 NBA compared rows (61%) carry nothing judgeable. The other 2 are in-play and are a real unmapped label, `PTS RAT`: row 86 (4 of 6) `Game leaders: UTAH: Isaiah Collier 3 Pts, Jaxson Hayes 2 Reb, Isaiah Collier 3 PTS RAT · BOS: ... Paul George 3 PTS RAT`, and row 87 (5 of 6) `... BKN: Danny Wolf 2 Pts, Day'Ron Sharpe 2 Reb, Mikel Brown Jr. 2 PTS RAT`. What `PTS RAT` is I do not know and have not looked up; it takes the third slot where `Ast` usually stands.
- **NBA in-play labels, which the first read listed as not verified:** read now, 19 NBA `Game leaders` rows carry `Pts/Reb/Ast` (16 of them 6 of 6 counted), plus the 2 `PTS RAT` rows above.
- **The two non-standard verdicts** (both NBA, written during play): row 98 `NO-LEADER-NAMED`, "paces Utah with 5 points tonight, while Jusuf Nurkic contributes 4 rebounds tonight" (`playerFor` found no player of the leaders line in the sentence, `src/figure-window.js` line 147), and row 100 `LEADER-NO-WINDOW`, "Ausar Thompson controls the glass with 6 rebounds tonight, and James Harden contributes 3 assists for the Cavaliers" (a leader matched, but the sentence has no window word, line 106). Neither is a mislabel verdict.

## Insert-only, read twice

114 rows in the first read (01:15:58Z) and 132 in the second (01:17:56Z): **114 of 114 earlier rows identical** in `brief_id`, `recorded_at` and `brief_text`, 0 changed, 0 missing, and 18 new rows (ids 115 to 132) appended. 31 of the 33 `brief_id`s carry 2 or more rows, each rewrite a distinct row with its own id, `recorded_at` and text (for example `game_recap_bundesliga_401884700`: ids 2, 35 and 66, 21:32:17Z, 22:46:26Z and 00:01:29Z, with different texts of 539, 285 and 295 characters). The first row of a brief still holds its own original text, which an overwrite by the latest write could not leave. Limit: the comparison is between two reads two minutes apart, not against the text at write time; no earlier snapshot of the texts exists.

## The lab's executor

`NODE_USE_ENV_PROXY=1 node scripts/cc-cmd-followup.mjs` in `field-laboratory` at `fc5e912e`: `LANDED CC-CMD-2026-08-23-finality-dimension (A3 stage 2, figure-window-record)`. That is the executor for the STAGED tag on A3, now reading true.

## Not verified, and what is open

- The A3 per-day mislabel tabulation read and the drift check between the relay's `src/figure-window.js` and the lab's `scripts/figure-window-census.mjs` remain STAGED on the lab's A3 line.
- Comparator B (the ESPN box score at write time) is not built; this record leaves the question open only in the sense that one mislabel in 110 figures is a count to watch, not a ruling.
- `PTS RAT` is a label to look up in the live scoreboard before it is mapped or left unmapped: one command on the scoreboard, then a one-line change in `UNIT_OF_CAT` or a recorded decision. Not done here (Rule 69).
- Whether the 30 pre-game NBA rows should be judged at all is the owner's: an average is not a count figure by the module's own design.
