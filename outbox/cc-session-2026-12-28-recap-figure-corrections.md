# 2026-12-28 - soccer recap figure corrections and the NHL 9-21 score: APPLIED

Owner: "Prepare the NHL score fix, then the soccer recap fixes", then "Yes, push it and apply both fixes". Both are written.
The sections below up to "Applied" describe the preparation as it stood before the yes.

## What is prepared
- `outbox/recap-figure-corrections-2026-12-28.json`: 270 stored recaps, each with its old text, new text, both hashes and the new word count.
- `outbox/nhl-score-correction-2026-09-21.sql`: one score, 0-0 to 1-0, with its undo.
- `.github/workflows/apply-recap-shot-corrections.yml`: takes a `plan_file` input. Left empty, it behaves as before.

## Which recaps (checked 270 of the 359 the audit listed)
269 that the app or field-tonight shows, and 1 hidden one whose first sentence a later preview could quote.
The other 89 are shown by neither and are left as they are.

## How the corrections were made
- Records and league points: computed from ESPN results. Column order is win-draw-loss: 4,162 match-to-match steps agree,
  26 differ, all in the English Trophy (penalty shootouts), which was corrected by hand.
- Everything else: edited by hand, reading each recap. Where a claim had no true replacement the phrase or sentence was cut.
- One recap (`game_recap_1489410_2026-06-25`) described a scoreless draw from start to finish; the match was 2-1.
  It is replaced by one sentence.
- One Rapid Vienna recap had the shootout winner reversed.
- Goal scorers for two matches and shot counts for the cup ties were read from ESPN's match summaries.
- Mid-match texts (4) were kept and only their figures corrected, per the owner's earlier ruling.

## Checks
- The original audit, rerun unchanged on the new texts: 2 flags in the 270, both true statements it cannot parse
  ("winless run to 3 matches", "Salford's unbeaten stretch").
- A second check that ignores team names ("improved to" must be the winner's record, "fell to" the loser's): 178 recaps fail
  it as stored, 0 after.
- Games-played counts and "entered with" records: the 8 remaining hits were read and are true.
- Apply script against a stand-in SQLite table: check, apply, apply again, undo (270 of 270 texts identical to the saved
  originals), and a row changed by someone else is reported and left alone.
- Stored text against D1: 13 of 270 sampled, length and word count equal. The workflow's `check` mode compares all 270.

## Not checked or not fixed
- Only the audit's problem types. Player names, venues, odds and player statistics other than goals were not verified.
- 9 recaps outside the audit's 359 state a games-played count that matches neither team. Not included.
- The 89 recaps nobody is shown.

## To apply, on the owner's yes
1. Push `main`. No `src/**`, `wrangler.toml` or `workers/**` change, so no deploy.
2. Dispatch the workflow with `mode=check`, `plan_file=outbox/recap-figure-corrections-2026-12-28.json`: expect 270 pending.
3. Dispatch with `mode=apply`: expect 270 done. Undo: `mode=restore` with the same plan file.
4. NHL: run the two APPLY statements in the SQL file; each changes one row.

## Applied (2026-12-28)
- Workflow `check` (run 52328163062): 270 of 270 pending, so every stored text matched its saved original byte for byte.
- Workflow `apply` (run 52330714961): 270 updates sent, 270 done, no write errors.
- NHL: `home_score` 0 to 1, one row; `/context/game/espn:401879450` serves 1-0.
- NHL change_log row 33870: written with `datetime('now')` (space format), which `/changelog/<same day>` skips because it
  compares strings against `...T00:00:00Z`. Converted that one row to `...T16:03:58.000Z`; the route now lists it.
  Several older writers use the space format too (6,327 rows); not touched.

## Served check after applying
- App game view (`/context/game`), 270 recaps: 0 lead with an old text.
- field-tonight's selection rule, run here over the live day views (simulated, not rendered): 0 cards show an old text.
- 148 of the corrected recaps have an exact copy of the old text stored under another type (live briefs, overwritten
  pre-game rows, and one July narrative row). Left alone: neither screen leads with one.

## Found after applying: the audit's list is incomplete for the World Cup
- The audit flagged World Cup points only above 9. Totals of 9 or less were never compared with the group table.
- 268 World Cup recaps were audited, 30 corrected today. Of the 238 others, 177 can be checked against a table and 92
  state a points or games figure matching neither team (some will be true statements about a third team; not all read).
- A second batch of rows (`game_recap_<id>_<date>`) is what the app shows first for 24 matches not on the list. All 24
  were read: at least 15 give a points total or record the table contradicts.
- Nothing further was written.
