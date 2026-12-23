# CC-CMD 2026-12-23: the "do we already have a preview?" check never matches

**Status:** FILED, not built. No code changed. Found while fixing preview dating; kept out of that change.

## The defect

In `handleJournalismCycle`, before writing a `pre_game` brief, the check is

    SELECT id FROM briefs WHERE game_id = ? AND brief_type = 'pre_game' LIMIT 1

bound to `_pgArchRow.id` (the archive row's id). Both preview writers store the **ESPN event id** in `game_id`
(`eventId` on the urgent path, `g.id` on the batched path). So the check does not find the row it wrote. Each
cycle that sees the game still in `pre` asks the proxy for a new preview, and `ON CONFLICT(id) DO NOTHING`
discards it.

## What was measured (2026-12-23, `field-archive`, SELECT only)

Cron `pre_game` rows dated 2026-12-20 or later: 162. `game_id` equals an archive row id: **0**. `game_id`
equals an archive row's `espn_event_id`: 133 (the other 29 were not classified). Across all matched cron
rows, `game_id` equals the archive id in 4 of 1,294.

## Not measured

How many proxy calls this costs. No count of calls was read; the waste is inferred from the code and the rows.

## Probe first

1. `git log --oneline -5`
2. `grep -a -n "_pgExisting\|_pgDeferred.push\|VALUES (?, ?, 'pre_game'" src/index.js`
3. Read every reader of `_pgExisting` and every other writer of `brief_type = 'pre_game'`.
4. Premise to refute before building: nothing depends on the repeated generation. On 2026-12-23 no KV or
   `.put(` call was found inside the two preview blocks; re-check, including the prompt record.

## Proposed change (verify the premise first)

Look the row up by the key the insert conflicts on: `WHERE id = ?` bound to `pre_game_<archive row id>`, with
no `brief_type` filter, so a row relabelled `pre_game_overwritten` also counts as already written.

## Done when

- A check runs the guard's own SQL, read out of `src/index.js`, against SQLite holding a row written by the
  insert's own SQL: it fails on today's code and passes after, and a mutation that restores the old binding
  turns it red. The check says how many writers it covered.
- After deploy, one cycle's log for a slate that already has previews shows no new preview generation for
  those games (name the log line read and the time).
