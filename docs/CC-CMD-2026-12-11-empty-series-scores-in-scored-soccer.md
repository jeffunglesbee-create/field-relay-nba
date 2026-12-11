# Claude Code Command — scored soccer rows whose stored arc is a 0-0 series but whose stored final is not 0-0

**Date:** 2026-12-11
**Repo:** field-relay-nba (D1 `field-archive`, `regular_season_games`)
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (rows that record a failure to read as a measurement)
**Confidence gate:** >= 95 before any commit
**Status:** FILED 2026-12-11. Measured, not built. Blocked on the runner result of Task 1 of `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`, and on an owner and counsel ruling (Rule 45) for any write.
**Filed by:** Rule 87.4: the parent CC-CMD leaves these rows alone and says so, so the work on them is a second CC-CMD, not a carry-forward. Searched first, by content (BUILD-ON-A): the arc string `57,57,62,62,70`, `no-states`, "empty keyEvents"; the only hit that stores that arc as a value is a fixture of real 0-0 draws (`scripts/fixtures/truth-is-ties-2026-10.json`, Toulouse v Troyes 0-0), which is the correct use of the arc. No CC-CMD owns the 34 rows below.

---

## What was measured (2026-12-11, D1 `field-archive`)

173 rows hold the arc `[52,52,52,52,52,52,52,52,52,52,52,52,52,52,57,57,62,62,70]`, `drama_peak` 70: exactly what `scripts/drama-backfill.mjs` produces when ESPN's summary has no goal key events that its filter counts (the parent CC-CMD shows the function producing it). 139 of the 173 have a stored final of 0-0. **34 do not**: UEFA Europa League 10, MLS 8, UEFA Champions League 4, UEFA Europa Conference League 4, EFL League Two 3, EPL 3, La Liga 1, Ligue 1 1; 31 one-goal finals, 2 finals of 1-1, 1 two-goal final.

What is established: the stored arc and the stored final disagree on those 34 rows, and `drama_peak` 70 is the value of the 0-0 series, not of the game that was played. What is **not** established: whether ESPN returned no goal events for them, whether the goal filter dropped them, or whether the stored score is the wrong one. The parent CC-CMD's arm B1 reads all 34 and says which.

`computeNightStars` counts a game with `drama_peak >= 70` as a drama game, and 70 is the threshold, so these rows sit exactly on it.

## TASK 1 — read the Result of the parent CC-CMD's arm B1

Done when this document quotes arm B1's counts by agreement class (`empty_series_false_zero`, `short`, `same_total_other_split`, `long`, `agree`) for the 34, and names which of the three explanations above each row falls under.

## TASK 2 — what to do about the rows (not built; the owner's ruling is the gate)

Options, none taken:

1. **Leave the 34 as they are**, recorded here with the measured counts. The arc is stored and visible; the guard in the parent CC-CMD stops new ones.
2. **Reset the 34 to NULL** so the backfill, with the guard, scores them from real goals or defers them. A one-row reset precedent exists (`scripts/reset-drama-refused-read.mjs`, which refuses unless the row is exactly the stored refusal and ESPN answers now). Whether re-scoring a game that already holds a value fits the compute-once basis ('326) is Rule 45: for the owner and counsel, not assessed here.
3. **Write 0 "cannot be scored"** over them: not possible while `WHERE drama_peak IS NULL` guards the write; a reset would have to come first.

**Done when:** the owner has ruled, the ruling is quoted here, and for option 2 only: a row-level before and after in the committed log, `drama_peak` read back for each of the 34, with the number of rows changed equal to the number reset.

## Not in scope

The 628 NotScored rows (parent CC-CMD); the 139 genuine 0-0 rows (the arc is correct for them); any change to `drama-by-id`'s write-once guard.
