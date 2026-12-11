# Session 2026-12-11: D3 — the soccer retry window (bounded retry, 7 days)

Rule 67 session doc. D3 of `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`, built on the owner's ruling: "D3: bounded retry, 7 days
(with D4 left open pending counsel on Rule 45 / '326)". A new file; it does not overwrite `cc-session-2026-12-11-soccer-goal-tally-fix.md` or
`cc-session-2026-12-11-stored-arc-comparison.md`. No `src/` change, no Worker deploy, no D1 reset.

## HEAD progression

field-laboratory `020c14b1` (the proof, first per LAB-FIRST-A), field-relay-nba `3c1290c61` (the script), then the docs commit that carries this file.
Order note: the lab's `verify` job reads the relay's `main`, so the relay was pushed before the lab.

| commit | what | files |
|---|---|---|
| lab `020c14b1` verify | scenario `soccer_retry_window` (19 checks), `run_script` states the day, mutants D38 to D54, D09 anchor repointed; outbox entry | `scripts/check-drama-backfill.py`, `scripts/mutate-drama-backfill.py`, `outbox/cc-session-2026-12-11-drama-backfill-retry-window-lab.md` |
| relay `3c1290c61` fix | a soccer game with an event id dated before (run day - 7) is not read: nothing written, stays NULL, `[stale]`, exit 0, no recompute; `DRAMA_BACKFILL_TODAY`; cutoff printed in every log | `scripts/drama-backfill.mjs` |

## Verified (artifact for each)

| claim | artifact |
|---|---|
| the scenario can fail | against the relay script before the change: `147 of 158 checks passed` (11 red) |
| the change satisfies it | against `3c1290c61`: `158 of 158 checks passed in 12 scenarios` |
| the check can be made to fail | `python3 scripts/mutate-drama-backfill.py`: `58 of 58 mutations caught` (D38 to D54 new). The first run was 56 of 58: D50 and D52 survived because their checks matched text the Done line also prints, and D09's anchor no longer matched (`NOTHING MUTATED`); the checks were tightened and the anchor repointed |
| the relay's own gates | `node scripts/check-soccer-keyevents-coverage.mjs --self-test`: `OK: 8 fixtures, 17 breaks`; the absence-collapse ratchet lists only the old `bsd-momentum-probe.mjs` site |
| the production path | dispatch run 48856101386 on `3c1290c61`, success: log line `Soccer retry window: 7 days; a soccer game dated before 2026-12-04 is not read`, then `1 processed, 0 errors, 0 deferred` |

## Decisions I took inside the ruling (each open to the owner)

1. **Days count from the game's date**, not the first failure (a run has no memory; a first-failure bound needs a ledger or a column).
2. **The bound covers every NULL soccer row with an event id**, a failed read included, because the two cannot be told apart before the read.
3. **A later D4 reset of old soccer rows is not scored by this script as it stands** (the reset rows would be outside the window); D4's build must widen the window for that run.
4. **`/archive/drama-missing` is not touched** (script only, no deploy). The limit it leaves (20 deferred or stale rows at the head hide older NULL rows) is stated by the lab scenario and held as Task 4 of the parent CC-CMD with its trigger and verify command. It is absent today: the queue held 1 golf row and no soccer row, and the fixed reader would defer 0 of 875 stored finals.

## Corrections to the premises I was handed (Rule 72)

- The text pasted with the ruling says a bounded retry "catches delayed or corrected ESPN key-event feeds (like the 2 earlier rows that later gained their missing goal)". What was measured (Task 1b) is that those two rows hold arcs stored **without** a goal ESPN carries today; whether the feed was short then or the goal was added later is **not established**, and neither row was retried by anything (they were stored before the guard). The ruling stands on its own; that premise is not recorded as a finding.
- The same text says filtering by age in the script alone "would still stop if 20 stale NULL rows occupied the top-20 window". Correct, and shown by the lab scenario; but stale rows sort behind newer ones (the route is newest first), so they hide only rows **older** than themselves, and none exist today.
- **"Every two hours" is not what runs:** 17 scheduled runs in the 7 days from 2026-12-04 (84 nominal; the last three 2026-12-10 04:51Z, 2026-12-10 21:39Z, 2026-12-11 11:15Z). A game's window holds about 17 reads.

## Not verified, and what would verify it (Rule 74)

- **A live `[stale]` line.** The queue has no soccer row, so it cannot be made to appear on demand. Unblocked when a soccer row stays NULL for more than 7 days; verify with the row's `drama_peak` still NULL and a `[stale]` line in a run's log.
- **Whether guard deferrals occur at scoring time**, the question that rated D3: still not measured (no soccer row has reached the queue since the guard). The `[disagree]` count in the run logs is the measurement.
- **One side effect of the dispatch, disclosed:** the run scored the queue's one row, a golf row dated 2026-12-11, through the existing unsupported-sport branch (stored 0). The scheduled run would have done the same; the dispatch did it earlier.

## For the owner

- **D4 stays open** (the 34 empty-series rows, the wider short-tally class, the 628 NotScored finals; Rule 45 / '326, counsel). Nothing was reset or overwritten, and note 3 above is the coupling D4's build inherits.
- The rank-resolved re-run of Task 1b is scheduled (`trig_01XNT88fA63tnBudzdbvPVJP`, 2026-12-12T00:20Z) and unchanged by this.
