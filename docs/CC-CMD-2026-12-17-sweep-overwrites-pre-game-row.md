# CC-CMD — `sweepKVBriefs` reuses the first row it finds for a game, so it overwrites the `pre_game` brief with the live and recap text

**Date:** 2026-12-17
**Repo:** jeffunglesbee-create/field-relay-nba (sole)
**Status:** OPEN, not built. Found while reading the recap for the soccer table work (`docs/CC-CMD-2026-12-17-soccer-table-context.md`); filed rather than fixed because it changes a production write path and the owner has not asked for it (Rule 69). Builds on `docs/CC-CMD-2026-07-16-sweep-kv-briefs-id-mismatch.md`, which wrote the lookup.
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
- The recap path reads the `pre_game` row as `Pre-game:` context (`/journalism/game-complete`). If the sweep has rewritten that row with live text before full time, the recap is told that live text is the pre-game brief. For Fleetwood v Everton the recap at 22:00:25Z read the 19:35 text, which was a real pre-game brief, so that one was not affected. Whether any recap read a live-text `pre_game` row was not measured.

## Task (each with its artifact, Rule 89)

1. In `sweepKVBriefs`, look the row up by `game_id` AND the `brief_type` it is about to write (`_sweepType`, already computed a few lines below), so the sweep refreshes `game_live` or `game_recap` and never `pre_game`. Fall back to the reconstructed id only when no row of that type exists.
2. Check script `scripts/check-sweep-row-type.mjs` with a mutation first (Rule 90): feed it a three-row fixture, assert the update lands on the row of the swept type, then restore the old query and see it go red.
3. Execution inside the session (Rule 87.3), after deploy and one sweep tick: the artifact is `SELECT p.id, p.updated_at, p.context_hash FROM briefs p WHERE p.brief_type='pre_game' AND p.date=date('now')` showing no `pre_game` row whose `updated_at` is later than its sweep-free baseline, and for a game that finishes after the deploy, `pre_game` text not equal to `game_recap` text.
4. Existing damage is a separate owner decision: the 20 rows from today (and earlier days) cannot be restored from D1, and a rewrite is a production D1 write. Do not write to D1 without the owner's yes.

## Done condition

The two-row assertion above passes on a game that finishes after the deploy, the check script's mutation is caught, and the outbox manifest names the commit, deploy run and probe output.
