# CC-CMD — `sweepKVBriefs` reuses the first row it finds for a game, so it overwrites the `pre_game` brief with the live and recap text

**Date:** 2026-12-17
**Repo:** jeffunglesbee-create/field-relay-nba (sole)
**Status:** BUILT and deployed 2026-12-17: commit `61ec6cac`, deploy run 50173781328 (deploy step finished 23:12:40Z), guards run 50173781057 `success`. The production read at 23:28Z is consistent with the fix and is not proof; the proof is the 2026-12-18 read below. The 20 pre_game rows overwritten on 2026-12-17 were DELETED from D1 on the owner's "repair the 20 pre_game rows" and "yes, delete them and record it" (section "Repair of the 20 rows"); their original pre-game text was never recoverable from D1 and was not regenerated. Found while reading the recap for `docs/CC-CMD-2026-12-17-soccer-table-context.md`; builds on `docs/CC-CMD-2026-07-16-sweep-kv-briefs-id-mismatch.md`.
**Branch:** main, commit directly.

## Probe block (run first, Rule 87.1)

```
git log --oneline -5
grep -n "async function sweepKVBriefs" src/index.js           # 6958 at 65a37a77
grep -n "WHERE game_id = ? OR game_id LIKE" src/index.js      # 7058 at 65a37a77
sed -n 7055,7096p src/index.js
```

## What was measured (Rule 73: 2026-12-17, D1 `field-archive` read through the Cloudflare connector, `SELECT` only)

1. `src/index.js` ~L7057: the sweep finds the row to refresh with `SELECT id FROM briefs WHERE game_id = ? OR game_id LIKE '%:' || ? LIMIT 1`. There is no `brief_type` filter and no `ORDER BY`. A game with three rows (`pre_game`, `game_live`, `game_recap`) returns whichever D1 yields first. Then `briefId = existingId || ...` and the upsert's `DO UPDATE` sets `brief_text` and `context_hash` (~L7090-7100).
2. Result today: `SELECT count(*) AS games, sum(CASE WHEN p.context_hash = r.context_hash AND p.brief_text = r.brief_text THEN 1 ELSE 0 END) AS equal FROM briefs p JOIN briefs r ON r.game_id = p.game_id AND r.brief_type = 'game_recap' AND r.date = p.date WHERE p.brief_type = 'pre_game' AND p.date = '2026-12-17'` returned **20 games, 20 equal**. Every game that had both a `pre_game` and a `game_recap` row today has a `pre_game` row whose text and `context_hash` are the recap's. The `pre_game` rows were updated 22:10:35Z to 22:11:05Z, about 9 minutes after the recaps (22:00:25Z to 22:01:48Z). Coverage: 20 of the games with a recap row on 2026-12-17; games with no recap row were not looked at.
3. The same pattern before the final: for Fleetwood v Everton (`401932186`) the `pre_game` row was rewritten at 17:35:49Z and 19:35:49Z, about four minutes after each `game_live` rewrite, with the `game_live` text.
4. NBA `pre_game` rows dated 2026-12-16 also carry `updated_at` values on 2026-12-17 (02:40Z and 03:05Z). Their cause was not read.

## What it costs

- The stored pre-game brief is gone for every game the sweep has touched: the original text was overwritten in place. It is not recoverable from D1. (Whether KV, the proxy cache or Drive holds a copy was not looked at.)
- A `pre_game` row then holds a recap, so any reader that filters on `brief_type = 'pre_game'` (the archive endpoints, the client) gets a recap labelled as a pre-game brief.
- The recap path reads the `pre_game` row as `Pre-game:` context (`/journalism/game-complete`). If the sweep has rewritten that row with live text before full time, the recap is told that live text is the pre-game brief. For Fleetwood v Everton the recap at 22:00:25Z read the 19:35 text, which was a real pre-game brief, so that one was not affected. Whether any recap read a live-text `pre_game` row was not measured. **Correction 2026-12-17:** this bullet's premise is unverified. `findBriefs` takes the newest brief of ANY type (`gameBriefs[0]`), so the recap may never have read the `pre_game` row; see `docs/CC-CMD-2026-12-17-debrief-pre-game-line-takes-newest-brief-of-any-type.md`.

## Task (each with its artifact, Rule 89)

1. In `sweepKVBriefs`, look the row up by `game_id` AND the `brief_type` it is about to write (`_sweepType`, already computed a few lines below), so the sweep refreshes `game_live` or `game_recap` and never `pre_game`. Fall back to the reconstructed id only when no row of that type exists.
2. Check script `scripts/check-sweep-row-type.mjs` with a mutation first (Rule 90): feed it a three-row fixture, assert the update lands on the row of the swept type, then restore the old query and see it go red.
3. Execution inside the session (Rule 87.3), after deploy and one sweep tick: the artifact is `SELECT p.id, p.updated_at, p.context_hash FROM briefs p WHERE p.brief_type='pre_game' AND p.date=date('now')` showing no `pre_game` row whose `updated_at` is later than its sweep-free baseline, and for a game that finishes after the deploy, `pre_game` text not equal to `game_recap` text.
4. Existing damage is a separate owner decision: the 20 rows from today (and earlier days) cannot be restored from D1, and a rewrite is a production D1 write. Do not write to D1 without the owner's yes. DONE for the 20 rows of 2026-12-17 (section "Repair of the 20 rows"); earlier days were not measured and are not repaired.

## Done condition

The two-row assertion above passes on a game that finishes after the deploy, the check script's mutation is caught, and the outbox manifest names the commit, deploy run and probe output.

## Result (2026-12-17T23:28Z, after deploy; Rule 73: D1 `SELECT` and `/journalism/game/401932186` read, conditions: 20 finished games with a recap row)

- Built: `sweepKVBriefs` looks up `game_id` restricted to `game_live` and `game_recap`, prefers the swept type, newest first; `_sweepType` is computed before the lookup. `scripts/check-sweep-row-type.mjs` runs that lookup on `node:sqlite` over six fixture games; its self-test breaks it 10 ways (all caught, the old query among them) and the pre-fix source fails it with `pre_game_G1` returned. Registered in `deploy.yml` and `guards.yml`. 90 cheap deploy gates passed locally first; the deploy passed all gates.
- Production read: `SELECT count(*) FROM briefs WHERE brief_type='pre_game' AND updated_at > '2026-12-17 23:12:40'` returned **0**. At 23:17:07Z to 23:18:56Z the queue consumer regenerated the recap of the same 20 games (the Fleetwood v Everton `generatedAt` 1797549427259 is 23:17:07Z and equals the D1 `game_recap` `updated_at`, so the writer was the consumer, not the sweep), each of which has a `pre_game` row (`pre_game_rows` = 1 for all 20), and the KV key for it is live. Before the fix, each of the three observed rewrites of a `pre_game` row came 3.6, 4.4 and 9.4 minutes after the matching live or recap write (17:32:12 to 17:35:49, 19:31:27 to 19:35:49, 22:01:39 to 22:11:05). At 23:28Z it was 10.9 minutes since the last recap write and all 20 `pre_game` rows still carried their 22:10-22:11 text and `updated_at`. For Fleetwood v Everton the `pre_game` row is 452 characters (the older recap text) and the recap is now 522.
- **What this read does not prove (Rule 91):** I did not observe a sweep run; the sweep's cadence is read from comments that disagree (every 15 minutes, every 5), and the three delays above are the only measured ones. Twenty games is twenty rows of one situation, not twenty independent tests. A sweep that ran and found no live KV key would also leave the `pre_game` rows alone. So this is consistent with the fix and would also be consistent with the sweep not having run.
- **The proof, armed for 2026-12-18T23:30Z:** `SELECT count(*) AS games_with_pre_and_recap, sum(CASE WHEN p.context_hash = r.context_hash AND p.brief_text = r.brief_text THEN 1 ELSE 0 END) AS pre_game_text_equals_recap_text FROM briefs p JOIN briefs r ON r.game_id = p.game_id AND r.brief_type = 'game_recap' AND r.date = p.date WHERE p.brief_type = 'pre_game' AND p.date = '2026-12-18'`. PASS = denominator above 0 and equal = 0. Today the same query returned 20 and 20.


## Repair of the 20 rows (owner's "repair the 20 pre_game rows", then "yes, delete them and record it", 2026-12-17; Rule 73: D1 `field-archive` through the Cloudflare connector, conditions: the 20 games are final)

- **What was done:** one `DELETE FROM briefs` restricted to the 20 ids, `brief_type = 'pre_game'`, `date = '2026-12-17'`, `updated_at` between 22:10:00 and 22:12:00, `source = 'cron'`, and an `EXISTS` recap row for the same `game_id` and `date` with an equal `context_hash`. D1 returned `changes: 20`.
- **Why delete and not rewrite:** the text those rows held before the sweep overwrote it is not in D1 (no backup is readable: `outbox/timetravel-window-watch-status.json` says the token cannot read Time Travel, and the repo forbids an in-place restore, `docs/CC-CMD-2026-09-07-codex-write-nondestructive-and-recovery.md`). Generating a new text now would put a post-game rewrite in a row labelled pre-game: a made-up record. A deleted row reads as "no pre-game brief"; the row it replaced read as a pre-game brief and was a recap. Finished games do not get a new `pre_game` row (the cron writes it only while `state === 'pre'`) and the sweep no longer touches the type.
- **Backup first:** `outbox/pre-game-rows-overwritten-2026-12-17.json`, commit `41dcc34e`, all 14 columns of the 20 rows. Checked against D1 by an exact-equality query built from the file: 20 of 20 rows matched. Re-inserting those rows restores the table state before the delete.
- **Before and after (same queries, 2026-12-17 about 23:43Z):** `pre_game` rows dated 2026-12-17 39 to 19; all `pre_game` rows 2,681 to 2,661; all `briefs` rows 18,421 to 18,401; `pre_game` rows in the 22:10 to 22:12 window 20 to 0; the 20 `game_recap` rows unchanged (count 20, `sum(length(brief_text))` 9,390, `updated_at` 23:17:07 to 23:18:56 both before and after).
- **Not repaired, not measured (Rule 91):** `pre_game` rows of earlier days that the sweep may have rewritten (item 4 above: NBA rows dated 2026-12-16 carry `updated_at` on 12-17 at 02:40Z and 03:05Z; cause not read). Coverage of the repair: the 20 rows of 2026-12-17 only.
- **Armed proof for 2026-12-18T23:30Z is unchanged:** it filters `p.date = '2026-12-18'`, so this delete does not touch it. The 2026-12-17 form of the query now returns 0 games, not 20.
- **Found while repairing, filed as its own CC-CMD (Rule 87.4):** the recap prompt's `Pre-game:` line takes the newest brief of any type, `docs/CC-CMD-2026-12-17-debrief-pre-game-line-takes-newest-brief-of-any-type.md`.
- **Error in this session:** I wrote the backup file before the row texts were in front of me and put an invented `read_at` time in its header; I then re-read D1, proved the file equal to it and corrected the header before any delete.
