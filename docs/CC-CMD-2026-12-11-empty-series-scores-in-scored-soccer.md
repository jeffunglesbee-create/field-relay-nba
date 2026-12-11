# Claude Code Command — scored soccer rows whose stored arc is a 0-0 series but whose stored final is not 0-0

**Date:** 2026-12-11
**Repo:** field-relay-nba (D1 `field-archive`, `regular_season_games`)
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (rows that record a failure to read as a measurement)
**Confidence gate:** >= 95 before any commit
**Status:** FILED 2026-12-11. Task 1 (reading arm B1) is DONE and recorded below; it widened the scope (the partial form, below). Task 1b is unblocked and not built. Task 2 waits on an owner and counsel ruling (Rule 45) for any write. Nothing in D1 has been written. The parent CC-CMD's fix is built (relay `b3526b85b`): the re-dispatched probe (run 48800412050) reads all 34 B1 rows and all 74 B3 rows as `agree` under the fixed reader, which leaves the stored arcs of those rows as the open question.
**Filed by:** Rule 87.4: the parent CC-CMD leaves these rows alone and says so, so the work on them is a second CC-CMD, not a carry-forward. Searched first, by content (BUILD-ON-A): the arc string `57,57,62,62,70`, `no-states`, "empty keyEvents"; the only hit that stores that arc as a value is a fixture of real 0-0 draws (`scripts/fixtures/truth-is-ties-2026-10.json`, Toulouse v Troyes 0-0), which is the correct use of the arc. No CC-CMD owns the 34 rows below.

---

## What was measured (2026-12-11, D1 `field-archive`)

173 rows hold the arc `[52,52,52,52,52,52,52,52,52,52,52,52,52,52,57,57,62,62,70]`, `drama_peak` 70: exactly what `scripts/drama-backfill.mjs` produces when ESPN's summary has no goal key events that its filter counts (the parent CC-CMD shows the function producing it). 139 of the 173 have a stored final of 0-0. **34 do not**: UEFA Europa League 10, MLS 8, UEFA Champions League 4, UEFA Europa Conference League 4, EFL League Two 3, EPL 3, La Liga 1, Ligue 1 1; 31 one-goal finals, 2 finals of 1-1, 1 two-goal final.

What is established: the stored arc and the stored final disagree on those 34 rows, and `drama_peak` 70 is the value of the 0-0 series, not of the game that was played. Which explanation holds (ESPN returned no goal events, the goal filter dropped them, or the stored score is wrong) was settled by the parent CC-CMD's arm B1, below.

`computeNightStars` counts a game with `drama_peak >= 70` as a drama game, and 70 is the threshold, so these rows sit exactly on it.

## TASK 1 — read the Result of the parent CC-CMD's arm B1 (DONE 2026-12-11)

Source: workflow run 48715527315, `outbox/soccer-keyevents-coverage-20261211T044458Z.json`, arm B1, 34 of 34 read, 0 failed. By agreement class: `empty_series_false_zero` **33**, `agree` **1**, `short` 0, `same_total_other_split` 0, `long` 0. By competition: UEFA Europa League 10 (9 empty, 1 agree), MLS 8, UEFA Champions League 4, UEFA Europa Conference League 4, EFL League Two 3, EPL 3, La Liga 1, Ligue 1 1 (all empty).

Which of the three explanations each row falls under: **the goal filter dropped them** for 33 of 34. Each of the 33 reconstructs a total of 0 against a stored total equal to its number of `Penalty - Scored` key events, and ESPN's `scoringPlay` count equals the stored total (the stored score is right; ESPN did return the goals). The one remaining row (UEFA Europa League, event 401915584, stored 0-1) reconstructs 0-1 on the read made 2026-12-11 with one scoring play, so none of the three explanations applies to it as measured: why it holds the empty-series arc is not established.

## WIDENED BY THAT RESULT — the partial form (BUILD-ON-A: added here, not filed again)

The same dropped type string shortens a reconstruction without emptying it. Parent CC-CMD, arm B3 (a 1-in-30 systematic sample by `rowid` of scored soccer rows with another arc): **15 of 74 reconstruct short, all 15 by `Penalty - Scored`** (UEFA Champions League 3 of 9, UEFA Europa League 2 of 9, UEFA Europa Conference League 2 of 7, EPL 1 of 5, Ligue 1 2 of 7, FIFA World Cup 1 of 3, MLS 1 of 12, UEFA Champions League Qualifying 2 of 2, UEFA Europa League Qualifying 1 of 1; the other competitions in the sample had none). It is a sample rate (no interval computed), not a count of rows, and the probe compared finals, not stored arcs. **Not established: whether the stored `drama_peak` and `drama_arc` of those rows were computed from the short tally.** If they were, the class is not 34 rows; it is every scored game with a converted penalty, which on the sample is about one in five.

## TASK 1b — compare stored arcs with the reconstruction (unblocked; not built)

Extend `scripts/probe-soccer-keyevents-coverage.mjs` (read-only; `/d1/execute` SELECTs only) so each row carries the stored `drama_peak` and `drama_arc` and whether the stored arc equals the arc the current reader reconstructs from the same summary. `measure` in `scripts/soccer-keyevents-coverage-lib.mjs` already returns `arc`; the runner's row drops it. Arms: the 15 B3 `short` rows (an immediate read), then B3 as a full population if the owner wants the class counted rather than sampled. The self-test needs a break for the new field (an equal-arc comparison that always says equal must turn it red), per Rule 90.

**Done when:** a committed `outbox/soccer-keyevents-coverage-<stamp>.json` states, for each of the 15, `storedArcEqualsCurrentReader` true or false with `checked 15 of 15`; and this document quotes the counts and says what they mean for the class. If true for all 15, the class is every scored game with a converted penalty and the rows are the parent CC-CMD's D4. If false for some, those rows were scored by something other than this reader and the explanation is read from `git log` for the writer, not assumed.

## TASK 2 — what to do about the rows (not built; the owner's ruling is the gate)

Options, none taken:

1. **Leave the 34 (and, once Task 1b has counted it, the wider class) as they are**, recorded here with the measured counts. The arc is stored and visible; the guard in the parent CC-CMD stops new ones.
2. **Reset the 34 to NULL** so the backfill, with the guard, scores them from real goals or defers them. A one-row reset precedent exists (`scripts/reset-drama-refused-read.mjs`, which refuses unless the row is exactly the stored refusal and ESPN answers now). Whether re-scoring a game that already holds a value fits the compute-once basis ('326) is Rule 45: for the owner and counsel, not assessed here.
3. **Write 0 "cannot be scored"** over them: not possible while `WHERE drama_peak IS NULL` guards the write; a reset would have to come first.

**Done when:** the owner has ruled, the ruling is quoted here, and for option 2 only: a row-level before and after in the committed log, `drama_peak` read back for each of the 34, with the number of rows changed equal to the number reset.

## Not in scope

The 628 NotScored rows (parent CC-CMD); the 139 genuine 0-0 rows (the arc is correct for them); any change to `drama-by-id`'s write-once guard.

## Result of the parent's Task 2 for these rows (2026-12-11)

The parent CC-CMD's fix is on `main` (field-relay-nba `2b0373b1b`, `d800ad6c2`, `b3526b85b`). Probe run **48800412050**, read from `outbox/soccer-keyevents-coverage-20261211T141552Z.log`: arm B1 `checked 34 of 34 rows; read 34, read failed 0`, agreement `agree` 34 (before: 1 agree, 33 empty_series_false_zero); arm B3 `checked 74 of 74`, `agree` 74 (before: 59 agree, 15 short); arm B2 unchanged, 139 of 139 `agree`.

What follows from it: the fixed reader rebuilds the stored final of every one of the 34 and of the 74 sampled. What does NOT follow: that the stored `drama_peak` and `drama_arc` of those rows are the ones the fixed reader would produce. The probe compares finals, not stored arcs; the 33 empty-series rows are known to hold the 0-0 arc against a non-0-0 final, and for the 15 `short` rows it is not known. Task 1b (comparing stored arcs with the reconstruction) is what answers it, and it is read-only. Nothing here changes a stored row (write-once); Task 2 is still the owner's and counsel's.
