# CC-CMD 2026-12-21: one copy of the yesterday catch-up

**Date:** 2026-12-21. **Repo:** field-relay-nba. **Branch:** claude/start-s4sgt1 (merged to main by the auto-merge workflow).
**Status:** OPEN. Filed because `docs/CC-CMD-2026-07-16-dead-hours-bypass.md` (addendum 2026-12-21) ships a second copy of two things, with a check that fails when they drift, and Rule 87 asks for a second CC-CMD instead of a carry-forward.
**Rulings and holds read:** the 2026-07-16 CC-CMD (the `isLiveHours` gate is deliberate; not to be edited by this task), and relay CLAUDE.md "Do NOT make structural changes to the fetch handler routing" (this touches the journalism cycle, not the fetch handler).

## Probe block (run first, at HEAD)
```
git log --oneline -5
grep -an "const LEAGUES = \[" src/index.js
grep -an "Yesterday catch-up: archive gap-fill" src/index.js
grep -ln "const LEAGUES = \[\|yesterdayFinals\|yesterdayKey" scripts/*.mjs
node scripts/check-archive-finalize.mjs
```

## Task 1: one league list
Move the cron `LEAGUES` table from inside `handleJournalismCycle` to module scope (or to a module `src/cron-leagues.js`), keep `individual: true` on the golf row, and make `FINALIZE_LEAGUES` in `src/archive-finalize.js` the two-sided filter of it. Update the anchors of every script the probe lists (the `from: '\n  const LEAGUES = ['` form in `scripts/check-backfill-soccer-labels.mjs` and its mutator among them).

## Task 2: one catch-up body
Make the live-hours yesterday catch-up block call `finalizeYesterday` and delete the inline copy. The module's three deliberate departures (unfinalized-first gate, date-bound already-scored read, refused POST counted as an error) then apply in the live hours too: confirm the first does not starve the live-hours case where a game has NO row (the inline block INSERTs it; the gate would skip it), and if it does, restrict the gate to the dead-hours call.

## Done condition
`node scripts/check-archive-finalize.mjs` and its mutator pass with the parity checks replaced by "the live path calls the module"; `grep -c "yesterdayFinals" src/index.js` is 0; every script in the probe list passes on a tree where `LEAGUES` is module-scoped; a deployed night shows the live-hours yesterday catch-up still filling a game that had no row (ARCHIVE_DB read, named in the session doc).
