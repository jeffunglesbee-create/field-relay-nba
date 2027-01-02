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

---

# Part 2 (14:00Z to 14:40Z): the stale phrases rewritten, and the seed fixed

Owner, 2027-01-02, to my question "Do you want me to rewrite the stale pre-game text, and build the seed fix in the
relay?": "Yes, rewrite the stale text and build the seed fix".

## The two pre-game briefs

Done with the relay's own tool for stored text (`scripts/apply-recap-shot-corrections.mjs`, its workflow): a plan file
holding each row whole before and after, a read-only check run, then an apply run that writes a row only where its text
is exactly the saved old text. The owner's steer on earlier stored-text corrections was "correct information while
rewriting and deleting as little as possible", so only the stale words change.

| row | old | new |
|---|---|---|
| `pre_game_CFB_2027-01-01_e401874321` | "for this ESPN broadcast." | "for this ABC broadcast." |
| `pre_game_CFB_2026-12-13_e401874321` | "TBD arrives for" | "Texas arrives for" |
| the same row | "at the Rose Bowl on ESPN." | "at the Rose Bowl on ABC." |

- **Read before writing (ESPN summary, 14:08Z, game scheduled):** broadcast ABC; Texas 11-3, Wake Forest 12-1;
  DraftKings "TEX -3.5". So the first brief's "3.5-point favorite" and both records are current and stay. Part 1 called
  that line stale without reading it; it was not.
- **Not read:** the player figures in either brief (Manning 26 touchdowns, Lopez 210 of 316 for 3,123 yards and 25,
  Hernandez 86 for 1,347 and 9, "last five home games"). Neither team has played since the briefs were written.
- Plan: `outbox/rose-bowl-brief-corrections-2027-01-02.json` (`b1a7957`). Check run 53308391447: 2 planned, 2 pending.
  Apply run 53308505455: success; its result is `outbox/rose-bowl-brief-corrections-2027-01-02-apply-result.json`.
  Read back through the D1 connector after the run: both rows hold the new text, 59 words each, `updated_at`
  2027-01-02 14:10:18.
- **My error:** an earlier check run, 53308359816, failed. My push of the plan had been rejected (the remote had moved)
  and I dispatched the run in the same command without reading the push's answer, so the run had no plan file. Nothing
  was written by it.
- **Not changed:** today's preview (`circadian_preview`), which states nothing about this game. The slate brief
  `slate_2027-01-02_cron` was rewritten by the cron at 14:00:37 and no longer names the game; in Part 1 it did. Seen,
  not investigated.
- Undo: the same workflow, `mode=restore`, the same plan file.

## The seed fix (`f4cc28f`, merged to `main` as `a9479d3`)

- `src/archive-moved-game.js`, new: `moveHeldGame`. Its header states the rule.
- `src/index.js`, the pre-game seed in `handleJournalismCycle`: its own read of a held event now returns the row's
  `date` as well. A held row dated today is skipped as before. A held row dated another day is put to `moveHeldGame`,
  then skipped. Rule 24: the seed runs on every live-hours tick of the 15-minute cron; the added cost is one read per
  held game dated another day, and nothing for the rest. Rule 5: the call is in its own try, a failure is logged and
  the seed goes on.
- **What moves:** the event's only row in `regular_season_games`, with no row in `postseason_games`, no score and no
  final stamp, whose stored start differs from ESPN's start, when ESPN's start is on the day being seeded. The row's
  `date`, `start_time` and `streams` (kept when ESPN names none) change; its id does not. The pre-game brief keyed to
  the row takes the new day. One `change_log` row, source `archive_moved_game`.
- **What never moves:** a played or finalized row; one of two rows; a row whose start ESPN has not changed (an event
  that spans days); a row with no start time; a `postseason_games` row (a write with a series key is not redirected to
  a held row, so moving its date would not stop a second row: still open, and no case of it has been seen).
- `/archive/game` and `heldRow` are unchanged. Callers of the changed code: the seed only.

### The check: `scripts/check-archive-moved-game.mjs`

The real `scheduled` handler, clock fixed at 2027-01-02T15:00Z, ESPN's college-football board stubbed, every other
upstream 404, `ARCHIVE_DB` on node:sqlite, the seed's own POST handed to the same worker. The first case uses the Rose
Bowl row's values as D1 held them this morning.

- 23 of 23 cases: 17 through the cron, 6 on `moveHeldGame` directly (inputs the seed never hands it, and another
  writer re-dating the row between the read and the write). Its output says so, and that only the CFB board is run.
- `--mutate`: 25 of 25 breaks caught, each anchor asserted to be found once.
- **What mutation found first.** The first run was 16 of 16 cases and 16 of 22 breaks. Five survivors were guards
  written twice (once in JavaScript, once in the UPDATE's WHERE), so deleting either copy changed nothing: the
  JavaScript copies are gone and the SQL ones are each broken and caught. One was the write's guard on the day it
  read, which the cron cannot reach: the direct case with a racing writer catches it. Two later survivors were input
  guards that a following line already covered; those lines are removed.
- Wired into `guards.yml` and `deploy.yml`, after the one-row-per-event check.

### Run here before the push

- `check-archive-moved-game` and its `--mutate`; `check-archive-event-row` 20 of 20 and 16 of 16 breaks.
- Every plain check `deploy.yml` names (no `--mutate`, no `mutate-*`, no `--self-test`), with the new files staged:
  **207 of 207 exit 0.**
- **Not run here:** 5 commands that need `RELAY_SHARED_SECRET` or arguments (`check-archive-date-keying`,
  `check-queue-partition --live`, `check-sport-canonicaliser --live`, `check-empty-catches`, `run-mutant-shards`), and the workflow's mutation and self-test commands, about 220 (a serial attempt was stopped at the
  10-minute limit about a quarter through; `check-child-verdict --mutate` timed out in it at 240 s). They run on the
  runner.
- A first parallel run showed `check-route-provenance` failing on a route named `/__stability_probe__`. Run alone it
  passes, with my change and without: another check edits `src/` while it runs, and I had run them side by side.

## A done condition I wrote wrongly

Part 1's CC-CMD text said the fix is done when, after deploy, no new row has an id naming one day and a `date` naming
another. That is what the fix produces: a moved row keeps its id. Restated in the CC-CMD: after deploy, no event has
two rows on different dates with one of them unplayed, and `change_log` holds no `archive_moved_game` row for a game
ESPN did not move.

## Deployed and read back

- **Deploy run 53311277633 on `a9479d3`: success** (deploy job 251 steps, verify job 19). Step 81, this check and its
  breaks: success. Step 215, "Deploy to Cloudflare Workers": success at 15:17:35Z. Guards run 53311277699 on the same
  commit: success, this check at step 93. The Worker reports no commit of its own on `/health`; that it runs `a9479d3`
  rests on the deploy step and its gate, not on a read of the Worker.
- **After the first cron tick on the new code** (D1 connector, 15:32Z; the cycle ran, its per-game briefs are stamped
  15:31:10 to 15:31:19):
  - `change_log` rows with source `archive_moved_game`: 2, both this morning's by hand (35160, 35161). The new code
    moved nothing.
  - events since 2026-12-26 with two rows on different dates and one unplayed: 0.
  - the Rose Bowl row: `CFB_2027-01-01_e401874321`, 2027-01-02, `2027-01-02T21:00Z`, ABC. Unchanged.
- **Not shown in production:** a move made by the new code. No game has moved since the deploy, and none was staged:
  that would be a write to the live archive for a test. The cases are the evidence for the move itself.
- The check at about 01:30Z (trigger `trig_01GnLbyAJUuP7zqdCtgugevS`) stands: one scored row for the event after the
  final.
