# 2027-01-02: the Rose Bowl moved a day, and the archive did not follow it

Owner, 2027-01-02: "make sure to account for the weather delay with the Rose Bowl", then, to the question of where:
"Yes, fix it in the relay's data, picks and write-ups as well."

No source file changed. Four guarded writes to the archive database (`field-archive`), through the Cloudflare D1
connector. Rule 73 for every reading below: 2027-01-02 12:33Z to 12:45Z, the game scheduled and not started.

## What was found

- ESPN event 401874321, Texas at Wake Forest, College Football Playoff quarterfinal at the Rose Bowl. ESPN's scoreboard
  and summary at 12:33Z and again at 12:38Z: `2027-01-02T21:00Z`, `STATUS_SCHEDULED`, broadcast ABC.
- The archive held one row, `CFB_2027-01-01_e401874321`, created 2027-01-01 10:00:54: `date` 2027-01-01, `start_time`
  `2027-01-02T01:00Z`, `streams` ESPN, an opening line, no score. No row in `postseason_games`.
- `/context/date/2027-01-02` listed 56 games and not this one. `/context/date/2027-01-01` still listed it as unplayed.
  The field-tonight page builds its slate from `/context/date`, so the game was not on today's page.
- **The cause of the move is the owner's word (weather).** ESPN's feed carries the new time and no note of a delay or a
  postponement; its forecast for the stadium read "Mostly sunny, 59". I could not read another source.

## Why the archive did not follow (read from `main` at `aad143e`, not run)

1. The pre-game seed in `handleJournalismCycle` asks whether ANY row holds the ESPN event id, in either games table,
   and skips the game if one does ("Skips any row that already exists (any state)"). On 01-02 the row of 01-01
   answered that question, so nothing was written for the new day.
2. `/archive/game` finds a held row by event id, sport AND date (`src/archive-event-row.js`: "Another date keeps its
   own row, as before: a moved match"). So the first write carrying 2027-01-02 (live archival or the final) would
   have made a second row, `CFB_2027-01-02_e401874321`, and left the 01-01 row unplayed for good: the Oklahoma v Ole
   Miss pair of 2026-11-15 again (`docs/CC-CMD-2026-10-16-cfl-archive-date-keying.md`).

This is item 7 of that CC-CMD's 2026-11-18 section, still open: a game moved to another day. Added there, not filed
again.

## The writes

The shape is the one the owner approved for the same case on 2026-11-15: one in-place update of the row's day, the id
unchanged, only while no second row exists. Each statement carried its own conditions; each reported `changes: 1`.

| # | Statement | Undo |
|---|---|---|
| 1 | `regular_season_games`: `date` 2027-01-01 to 2027-01-02 and `start_time` `2027-01-02T01:00Z` to `2027-01-02T21:00Z`, where the id, the old date, the old start, no score, no `finalized_at`, exactly one row of the event in this table and none in `postseason_games` | the reverse update |
| 2 | `change_log` 35160: source `archive_moved_game`, field `date,start_time`, the old and new values | delete that row |
| 3 | `briefs` `pre_game_CFB_2027-01-01_e401874321`: `date` 2027-01-01 to 2027-01-02 (the text is untouched) | the reverse update |
| 4 | `regular_season_games`: `streams` ESPN to ABC on the same row (what the seed writes from ESPN's `broadcasts` names), and `change_log` 35161 | the reverse update; delete that row |

The id keeps 2027-01-01 in it. `heldRow` finds the row by event id, sport and date, so tonight's writes for 2027-01-02
land on it whatever its id says. Not done: a re-key of the id (the 2026-12-14 shape for the Celebration Bowl row); it
would have to carry `change_log` 35000, the brief and any `odds_history` row with it, and nothing needs it today.

## Read back after the writes (by 12:45Z)

- D1: one games row for the event, `date` 2027-01-02, `start_time` `2027-01-02T21:00Z`, `streams` ABC, no score.
- `/context/date/2027-01-02`: 57 games, this one among them. `/context/date/2027-01-01`: 45, without it.
- The deployed field-tonight page: "ROSE BOWL / Texas @ Wake Forest / Scheduled 4:00 PM EST ... Watch on ABC".

**The two `change_log` timestamps were typed by hand, not taken from a clock.** 35160 says 12:39:30Z (ESPN was read at
12:38:57Z, so it is close). 35161 says 12:47:00Z, and the write happened before 12:45:41Z (the next clock reading this
session has). Corrected here rather than by a fifth write; the row's old and new values are right.

## Picks

- **2027-01-01, recorded 18:16Z (`field-tonight` `outbox/picks/2027-01-01.json`):** no pick names this game. Field's
  Pick that day was a pass and its ranked list was five NBA games. Nothing to correct.
- **2027-01-02:** Scout's Pick and the Deep Cuts are computed by the page from `/context/date`, so they now see the
  game. The daily record started between 17:42Z and 20:51Z on each of the last five days, before the 21:00Z kickoff; I did not
  dispatch an earlier one.
- **Field's Pick for 2027-01-02 does not exist.** `analytics_output` has no `field_pick` row for the day and
  `/analytics/newspaper/2027-01-02` serves `pick: null`. The 09:00Z run wrote `circadian_preview` and not the pick.
  Not caused by the move (the pick ranks ESPN's own list, not the archive), not investigated, and not generated here:
  it is a model call.

## Write-ups

- No stored write-up says the game was played on 01-01, or names a result. Read: every `briefs` row for the event, and
  every row dated 2026-12-31 on that names either team.
- `slate_2027-01-02_cron` already names the game as today's.
- **Left as they are, each for the owner:**
  1. `pre_game_CFB_2027-01-01_e401874321` says "for this ESPN broadcast" and "a 3.5-point favorite". The broadcast is
     now ABC; the line is the 01-01 snapshot. I did not edit stored model text.
  2. `pre_game_CFB_2026-12-13_e401874321`, dated 2027-01-02 since December, says "TBD arrives ... on ESPN". It is a
     second pre-game text on the same card. Which of the two the page shows was not read (the card's BRIEF control did
     not open under the browser here).
  3. `circadian_preview` for 2027-01-02 (09:00:21Z) names Chargers at Chiefs as the marquee game and does not mention
     this one. Whether its input held the game was not read.

## Not built

The seed's skip (cause 1). The fix is a change to `src/index.js` and a deploy; it is written up in the CC-CMD with its
done condition. Until it lands, the next game ESPN moves to another day needs the same four writes.

## Armed

A check after the final (about 01:30Z on 2027-01-03), read-only: one row for the event, scored, dated 2027-01-02; no
`CFB_2027-01-02_e401874321`; `check-archive-date-keying` green on the next push.

Scheduled: trigger `trig_01GnLbyAJUuP7zqdCtgugevS`, 2027-01-03T01:30Z, into this session.
