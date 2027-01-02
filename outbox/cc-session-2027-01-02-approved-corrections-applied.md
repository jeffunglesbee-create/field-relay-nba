# CC session 2027-01-02: the approved stored-text corrections, applied and read back (relay)

**Date:** 2027-01-02 (UTC). Written at 12:42 UTC.
**Repo:** field-relay-nba, branch `main`.
**HEAD progression:** no source file changed. The six runs below committed their own result files to `main` (`5cb1102fc`, `474cc4cbb`, `f3ee7eb54`, `bae834d25`, `a0df0c9a0`, `d1804cb77`); the commit carrying this note adds the records.
**State when written:** all five approved parts are done and read back. Nothing here is waiting.
**Earlier records this closes:** `outbox/cc-session-2027-01-02-wc-sweep-stall.md` (six World Cup recap corrections and one row day, prepared there) and `outbox/cc-session-2027-01-02-night-writeup-draws.md` (319 night write-ups, prepared there). Both said the changes were not applied when they were written; each now carries a dated line that points here.

## What the owner asked for

Owner, 2027-01-02 (about 12:21 UTC). The message quoted my own question back and added two words. My question, as quoted:

> Do you want me to (1) cut the false table and score statements from five World Cup recaps in the archive database, (2) cut the four day-late dates from four World Cup recaps, (3) move the Scotland v Morocco recap's row day from 2026-06-18 to 2026-06-19, (4) write the 319 corrected night write-ups to the archive database, and (5) re-run the relay's failed CONTRACTS.md identity check once?

The owner's words: "All approved".

My question had also said that each of parts 1 to 4 is one check run and then one apply run on a runner in this repository, and that the old texts stay in the plan files, so each can be restored.

## What was done

| part | plan file | check run | apply run |
|---|---|---|---|
| 1 and 2: six World Cup recaps (false table and score statements cut from five, day-late dates cut from four) | `outbox/recap-corrections-2027-01-02-wc-late-recaps.json` | 53296917580, 12:24:04 UTC: `planned: 6`, `before: {"pending": 6}`, nothing off plan | 53296992885, 12:24:50 UTC: `updates_sent: 6`, `after: {"done": 6}`, no write error |
| 3: the row day of `game_recap_wc26_espn:760445` (Scotland v Morocco), 2026-06-18 to 2026-06-19 | `outbox/column-corrections-2027-01-02-wc-late-recap-day.json` | 53296917263, 12:24:05 UTC: `planned: 1`, `before: {"briefs.date": {"pending": 1}}`, no blocked row, no id collision | 53296992737, 12:25:08 UTC: `updates_sent: 1`, `rows_changed: 1`, `after: {"briefs.date": {"done": 1}}`, no write error |
| 4: 319 night write-ups on drawn matches | `outbox/night-writeup-corrections-2027-01-02.json` | 53297042266, 12:25:39 UTC: `planned: 319`, `before: {"pending": 319}`, nothing off plan | 53297175056, 12:26:43 UTC: `updates_sent: 319`, `after: {"done": 319}`, no write error |
| 5: the failed CONTRACTS.md identity check | none | none | run 53251551921 re-run once at 12:23:54 UTC: attempt 2, success |

The text plans ran through `apply-recap-shot-corrections.yml` and the row day through `apply-column-corrections.yml`. Each run committed its own result file beside its plan: the plan's name with `-check-result.json` or `-apply-result.json` in place of `.json`.

Which recap lost what is the table in `outbox/cc-session-2027-01-02-wc-sweep-stall.md` ("What each cut removes, and why", and "After the push" for the last two rows). Why the one row day moved is in `docs/CC-CMD-2026-07-15-queue-dlq-wc26-sweep-gap.md`: the match was played on 2026-06-19 ET (kickoff 22:00 UTC) and the row was dated the day before. Which night write-ups changed and how is `outbox/night-writeup-corrections-2027-01-02-rows.md`.

Part 5 went first, for a reason that had an end: the re-run compares this repository's `CONTRACTS.md` at the failed run's commit (`041395477`) with the app's `main` as it stands at the re-run. The two were the same file at 12:23 UTC (sha256 beginning `e6db73b403c3bba4`), and they stop being the same once the next contract change reaches the app.

## Read back

| what | how | result |
|---|---|---|
| the six recaps | D1, one read by id, about 12:26 UTC | six rows, `updated_at` 2027-01-02 12:24:50; words 39, 64, 65, 70, 88, 94 and characters 246, 388, 375, 436, 545, 561, each the plan's figure for its new text |
| the six recaps | `GET /context/date/<day>` for their five days, 12:26:54 UTC; each served text hashed and compared with the plan's `new_sha256` | 6 of 6 equal |
| the row day | the same two reads | `game_recap_wc26_espn:760445` has `date` 2026-06-19 and is served under 2026-06-19 |
| the 319 write-ups | the apply run's own re-read of every row, by hash | `after: {"done": 319}` |
| the 319 write-ups | D1, one aggregate read at 12:38 UTC over `night_owl` rows updated between 12:26:00 and 12:27:30 | 319 rows, the first at 12:26:27 and the last at 12:26:43; 160,749 characters and 24,348 words in all, which are the plan's totals for its new texts |
| the 319 write-ups | `GET /context/date/<day>` for four of the plan's days (2026-07-17, 2026-09-13, 2026-11-29, 2026-12-13), 12:38:57 UTC, by hash | checked 40 of 319 rows through the feed: 40 equal to the plan's new text |

Coverage of the last row: the public feed was read for 40 of the 319 rows. The other 279 rest on the run's own re-read and on the D1 totals, not on the feed.

## What a reader sees now

- The six World Cup recaps no longer state a table place, points total or score that was false on the day of the match, and no longer give the UTC date of a match played the evening before in ET.
- The Scotland v Morocco recap is listed under 2026-06-19.
- The 319 night write-ups no longer say that a side won, advanced, or went to extra time or penalties in a match that ended level with no decider. field-tonight lists a night write-up under "Desk Briefs" when its day is opened; the app shows none of them (both read for the earlier note, not again here).

## Undo

Each plan file holds every row whole, before and after. The same workflow with `mode=restore` and the same `plan_file` writes the old values back. A restore is a change to stored rows on a runner and needs the owner's yes.

## Not done, not checked

- What the two earlier notes list as left alone stays as listed there. In the night write-ups: 90 "series record" sentences, other soft phrasings, and every figure and player name not named in that note. In the World Cup recaps: the club names in brackets.
- The page was not opened in a browser after the writes. It reads these rows from the feed that was read back here.
- `updated_at` on the changed text rows is now the time of the correction. The row-day write left `updated_at` as the text write had set it.
- No source file, route, binding, cron entry or contract changed, and no standing check was added by this step.

## Integration state (Rule 65)

- **Relay contract:** unchanged. `GET /context/date/<day>` serves the same fields; 325 rows carry new values (325 texts; one of those rows also a new day).
- **Client consumer:** unchanged.
- **Status:** VERIFIED for the six recaps and the row day (every row, through the feed). For the night write-ups, VERIFIED through the feed for 40 of 319, and by the run's re-read and the D1 totals for all 319.
- **Known mismatches:** none found.
