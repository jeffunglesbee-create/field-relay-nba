# Claude Code Command — a finished World Cup match can still get a new recap, or no card

**Repo:** field-relay-nba · **Branch:** main, direct commits
**Status:** FILED 2026-12-28 — held for the owner; nothing built.

Searched by content first (BUILD-ON-A): no CC-CMD covers the standings step. Related:
`docs/CC-CMD-2026-12-19-journalism-cost-levers.md` task 4 (a finished recap is written once).

## Probe first
`git log --oneline -5`; then read `writeWCResult`, `recomputeGroupStandings`, `sweepKVBriefs` (`src/index.js`) and
`src/stored-recap.js` at HEAD. Line numbers are not given on purpose.

## Found 2026-12-28 (after `ed9266a27`)
1. `recomputeGroupStandings` is a DELETE and then an INSERT, two separate statements. Finals of one request run together, so
   two matches of one group collide: `UNIQUE constraint failed: wc_group.group_id, wc_group.team`. The loser never reaches the
   BracketDO notify, the stored-recap restore or the recap request, and the rejection is not logged. Reproduced on the real
   worker with in-memory stores; 760414 showed it live. Which call loses depends on statement order, sometimes neither.
   `wc_group` in production equals the aggregate of `wc_results` (48 rows, 0 differences, read 2026-12-28).
2. The writer looks only under `game_recap_wc26_<id>`. 15 group matches have their recap under another id only.
3. `restoreStoredRecap` returns false when the card put fails, and the writer then overwrites the stored recap.
4. `sweepKVBriefs` copies a restored card over a different row of the same match.

## Tasks, in this order
1. The writer treats any stored `game_recap` of the match as kept, whatever its id. Before task 3, so that fixing the
   standings step writes nothing over a match that has a recap.
2. A recap that was read and is kept is never asked for again because the card put failed.
3. The standings DELETE and INSERT run as one `db.batch`.
4. The sweep leaves a card that was restored from the store where it is.

## Done when (each with a mutant that fails)
- Two finals of one group in one request: both cards equal the stored texts, 0 queue jobs, `wc_group` equals the aggregate.
- A match whose only recap is under `game_recap_FIFA World Cup_<id>`: 0 queue jobs.
- A card put that throws: 0 queue jobs, stored row unchanged.
- One sweep after a restore: no `briefs` row changes.
- Live, after the deploy: one request for a date with two same-group finals, both cards filled, `briefs` rows unchanged.
