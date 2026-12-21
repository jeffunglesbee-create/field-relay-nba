# Session 2026-12-21: the dead-hours finalize step (relay)

Owner orders: "Check the page", "Build the finalize step", "All at once please". CC-CMD: `docs/CC-CMD-2026-07-16-dead-hours-bypass.md`, addendum 2026-12-21; follow-up `docs/CC-CMD-2026-12-21-finalize-single-source.md`.

**HEAD progression:** relay `652c182f` (origin/main at start) to the commit that carries this file. Client: nothing (no response shape moved). field-tonight: `1ae1df8` (the `--overnight` probe, which measured the gap).

## Measured before building
- ARCHIVE_DB: 12-18's 11 late games finalized at 2026-12-19 10:00:47-51 UTC; 12-19's 10 at 2026-12-20 10:00:40-47 UTC; the dead-hours gate (`isLiveHours = hour >= 10 || hour <= 2`) is in `handleJournalismCycle`.
- Deployed page at 06:17 UTC 2026-12-21: 6 finished games shown as "Start time passed, no score served", no debrief (field-tonight run 50741642984). Coverage: 70 cards, 49 matched to a relay row, 21 not checked.
- Budget: the Worker has `[limits] subrequests = 100000`; the step makes at most 23 scoreboard fetches per tick and none when no row of the day is unfinalized.

## Built
`src/archive-finalize.js`; one call in the dead-hours branch of `src/index.js`; `scripts/check-archive-finalize.mjs`; `scripts/mutate-archive-finalize.mjs` (18 of 18 caught); a `deploy.yml` step. The gate itself is untouched.

## Verified locally
- `check-archive-finalize` ok; mutator 18 of 18; the check first went red on its own parity assertion (two cron rows, CFB and FIFA World Cup, were missing from my first list), then ok.
- All 212 `scripts/check-*.mjs` run: 17 non-zero. Against a clean tree 14 of the 17 were non-zero too (network, live, or already red). The other 3 went green when run alone: `check-imports-resolve` was a real finding (the injected helper was named `competitionNote`, which the checker reads as an unimported call; renamed `noteOf`), the other two (`check-cfl-pipeline-registered`, `check-provenance-stamp-stability`) were interference from running 200 checks in parallel.
- Absence-collapse ratchet: exit 0. `check-no-bdl`: 0 hits.

## NOT verified (STAGED, Rule 74)
- **What is staged:** the finalize step on the deployed Worker.
- **Blocked by:** the deploy (hand-dispatched, about 40 minutes) and a night with a game ending after 03:00 UTC.
- **Verify:** field-tonight `live-card-probe` with `overnight: true` and the Eastern `day`, at about 06:00 UTC; `summary.staleUnfinalized` must be 0 for games that are over; and `SELECT COUNT(*) FROM regular_season_games WHERE date = '<day>' AND finalized_at IS NULL AND start_time < '<now minus 4h>'` returns 0 before 10:00 UTC.
- The `/archive/game` POST was never run against the real route here; the check uses a fake of it.

## Open
`CC-CMD-2026-12-21-finalize-single-source` (one league list, one catch-up body). European soccer kicking off 05:00-10:00 UTC still finalizes at the 10:00 UTC tick (named in the addendum).
