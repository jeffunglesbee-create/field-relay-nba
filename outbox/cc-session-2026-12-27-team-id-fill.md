# ESPN team ids filled on older soccer rows (2026-12-27)

Owner: "Yes, fill the team ids", to: write ESPN's two team ids into the 1,563 soccer rows in the field-archive database,
only where they are empty and ESPN's score matches the row. No code changed.

## Why
field-tonight builds "What changed" (and reads ESPN's match summary) only when the row has ESPN's match id and both team
ids. Rows dated 2026-11-28 and earlier had the match id and not the team ids.

## What was written
- Listed from `/context/date`, 2026-05-05 to 2026-11-28: 1,563 rows with `espn_event_id` and `bsd_event_id` and no team
  ids, all in `regular_season_games`. None half filled.
- ESPN's summary read for each event: 1,558 agreed on score and on both names. 5 rows have no score stored and were left
  empty (listed in the file below).
- One statement: set both ids by the row's team name from a map of 329 names, each name with one ESPN id across the 1,558
  events, only where both ids were null. D1 reported 1,558 rows changed.
- Every one of the 1,558 rows was then read back and equals ESPN's ids for its own event.

Row ids: `outbox/team-id-fill-2026-12-27-ids.json`. To undo: set both columns to NULL for the ids under `filled`.

## What the public page shows, over the 260 matches with a sending-off the relay held on 2026-12-26
235 have a row the page can use (57 before). All 235 were opened on the public page on 2026-12-27:
26 show the paragraph, 203 show one line (96 too few shots, 51 within chance, 55 moved under 20 points, 1 record stops
before full time), 6 show nothing: 5 have no shot-by-shot record (UEFA qualifiers) and 1 no longer has the card.

Not covered: 6 World Cup rows with no BSD event id, and 19 UEFA qualifying matches with no row at all.
