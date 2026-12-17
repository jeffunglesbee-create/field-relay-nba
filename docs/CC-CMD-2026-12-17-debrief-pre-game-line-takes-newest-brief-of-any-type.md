# CC-CMD — the recap prompt's `Pre-game:` line takes the newest brief of any type, not the `pre_game` row

**Status:** OPEN, not built. Found 2026-12-17 while repairing the 20 `pre_game` rows the KV sweep had overwritten (`docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md`, section "Repair of the 20 rows"). Builds on `docs/CC-CMD-2026-07-18-debrief-layer5-nightowl.md`, whose line 52 specifies `Pre-game: {gameBriefs[0]?.brief_text or omitted if none exists}`. BUILD-ON-A: searched `docs/` for `findBriefs`, `gameBriefs[0]` and "any brief_type"; no CC-CMD covers the label, only the callers that read `gameBriefs`.

## Probe block (run first, Rule 87.1)

```
cd /home/user/field-relay-nba && git log --oneline -5
grep -an "preGameBrief\|_preGameBrief\|pre_game_brief" src/index.js
n=$(grep -an "^async function findBriefs" src/index.js | cut -d: -f1); sed -n "${n},$((n+10))p" src/index.js
grep -an "findBriefs(" src/*.js
```

## What was measured (Rule 73: 2026-12-17, read from `src/index.js` at `41dcc34e`, and D1 `field-archive` through the Cloudflare connector, `SELECT` only)

1. `findBriefs` (`src/index.js` ~L8269) runs `SELECT ... FROM briefs WHERE game_id = ? OR id LIKE ? ORDER BY created_at DESC LIMIT 5`. It has no `brief_type` filter.
2. Two debrief sites take `briefs.gameBriefs[0].brief_text` and hand it to the recap prompt as `pre_game_brief`, which `src/index.js` ~L6218 prints as ` Pre-game: ...`: the cron debrief block (~L10211) and the `/journalism/game-complete` route (~L20105).
3. For `401932186` (Fleetwood v Everton, final) the same query shape returns `game_recap` (created 22:00:25) first, then `game_live` (created 10:02:18). The `pre_game` row deleted on 2026-12-17 (backup `outbox/pre-game-rows-overwritten-2026-12-17.json`) had `created_at` 10:01:35, so by `created_at` it sorted last of three. Coverage: one game; the call sites' own `gameId` value (ESPN id, internal id or `espn:` form) was NOT read, so this shows the query's behaviour for that id, not what each site passed.
4. Consequence, from the code and item 3: for a game that already has a `game_live` or `game_recap` row, the recap is told that the newest of those is the pre-game brief. A regenerated recap can be shown its own previous text under the label `Pre-game:`.

## What it costs

- A recap prompt carries post-game text labelled as pre-game, so the model may restate it as a pre-game expectation. Not measured on any stored recap; no claim here that it did.
- The 2026-12-17 repair does not depend on this. For `401932186` the deleted row sorted behind the recap and live rows, so for that id these sites were not reading it; the other 19 games were not checked.

## Task (each with its artifact, Rule 89)

1. In the two debrief sites only, choose the row by `brief_type === 'pre_game'`, not by position. Do not change what `findBriefs` returns: `/context/game`, the v2 gio route and the archive routes read the same array (`grep -an "findBriefs(" src/*.js` lists every caller; list them in the commit).
2. Measure first whether `LIMIT 5` can hide the `pre_game` row for a game with more than five rows: `SELECT game_id, count(*) AS n FROM briefs GROUP BY game_id HAVING n > 5 ORDER BY n DESC LIMIT 10` (read-only). If it can, pick the row in SQL instead of in JS.
3. Check: `scripts/check-debrief-pre-game-line.mjs` over a fixture game with `pre_game`, `game_live` and `game_recap` rows asserts the line carries the `pre_game` text, and that a game with no `pre_game` row has no `Pre-game:` line. Mutate first (Rule 90): the pre-fix source must fail it, and 3 or more mutants (position instead of type, wrong type, type filter dropped) must be caught. Register it in `deploy.yml` and `guards.yml`.

## Done condition

`node scripts/check-debrief-pre-game-line.mjs --self-test` prints every mutant caught and the real source passing, with its coverage line (Rule 91); the pre-fix source run through it fails with the `game_recap` text in the `Pre-game:` line; the outbox manifest names the commit and deploy run.
