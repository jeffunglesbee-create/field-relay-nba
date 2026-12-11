# Claude Code Command — scored soccer rows whose stored arc is a 0-0 series but whose stored final is not 0-0

**Date:** 2026-12-11
**Repo:** field-relay-nba (D1 `field-archive`, `regular_season_games`)
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (rows that record a failure to read as a measurement)
**Confidence gate:** >= 95 before any commit
**Status:** FILED 2026-12-11. Task 1 (reading arm B1) is DONE and recorded below. Task 1b is BUILT and was run on the owner's "Yes" (probe run 48832941759, `outbox/soccer-keyevents-coverage-20261211T170856Z.{json,log}`): 15 of 15 of the B3 rows the first measurement found short hold the arc the reader before the goal-tally fix reconstructs, and none holds the arc of the fixed reader; the run is INCOMPLETE on one point, the rank lookup (the relay's `/fifa-rankings` answered HTTP 502, upstream 429), which leaves the national-side rows unresolved and is STAGED with its unblock under "Result of Task 1b". Task 2 waits on an owner and counsel ruling (Rule 45) for any write. Nothing in D1 has been written or reset.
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

## TASK 1b — compare stored arcs with the reconstruction (BUILT and run 2026-12-11; one STAGED item, see "Result of Task 1b")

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

## Result of Task 1b (2026-12-11)

Built as the owner's "Yes" asked: `scripts/probe-soccer-keyevents-coverage.mjs` (read-only, `/d1/execute` SELECTs only) now carries, for each row of arms B1, B2 and B3, the stored `drama_peak` and `drama_arc` and whether the stored arc equals the arc each of two readers reconstructs from the same summary: **the reader now** (this checkout's `scripts/drama-backfill.mjs`) and **the reader before the goal-tally fix** (that file at `2c60efb16`, fetched by SHA in the workflow and refused unless it lacks the clause the fix added). Relay commits `cc2a83a1d` (the comparison) and `c836575d6` (the canary gate, below). The self-test grew to 17 breaks, each red; a no-op break written first was removed because it changed nothing. The runner script itself was run end to end against a local stand-in relay, and four breaks of its own logic (the pre-fix flag, the pre-fix source, the ranks, the arm S filter) each turned an expected-class assertion red while the unbroken copy passed.

**Run 48832941759** on `cc2a83a1d`, arms B1, B2, B3 (A and C are already committed), `outbox/soccer-keyevents-coverage-20261211T170856Z.json` and `.log`. Coverage printed by the probe: B1 34 of 34 compared, B2 139 of 139, B3 74 of 74 (the 1-in-30 sample), arm S **15 of 15** (the B3 rows run 48715527315 found short, named by id from that run's committed artifact). All 247 reads succeeded and all 247 reconstructions agree with their stored final.

| arm | checked | pre-fix reader only | current reader only | both readers | neither |
|---|---|---|---|---|---|
| S (the 15 `short` B3 rows) | **15 of 15** | **15** | 0 | 0 | 0 |
| B1 (34) | 34 of 34 | 33 | 0 | 0 | 1 |
| B2 (139, the control) | 139 of 139 | 0 | 0 | 139 | 0 |
| B3 (74, a sample) | 74 of 74 | 15 | 0 | 57 | 2 |

"Pre-fix reader only" means the stored arc is exactly what the reader before the fix reconstructs and not what the fixed reader reconstructs (the tally was short when the arc was stored); "both readers" means the two readers build the same arc for that game.

**What it establishes** (each from the committed JSON, by a command run on it on 2026-12-11):

1. **The class is wider than the 34, and it is what this document's Task 1b predicted.** All 15 sampled `short` rows hold the arc of the short tally. A converted penalty was dropped when the arc was stored, so the stored `drama_peak` and `drama_arc` of every scored soccer game with a converted penalty were computed from a tally short by its penalty goals. On the sample that is 15 of 74 (20%; a sample rate with no interval, not a count of rows). What follows for those rows is the parent CC-CMD's D4 (Rule 45), the owner's.
2. **B2 holds as the control**: 139 of 139 true 0-0 games hold the arc both readers build.
3. **Two stored arcs match neither reader, and in both a goal that ESPN carries today was missing when the arc was stored.** (a) B1, UEFA Europa League 2026-09-17, event 401915584, stored 0-1: the stored arc is the 19-state empty series (`52 ... 70`) while both readers rebuild 0-1 from one scoring play, so the tally at storing time held no goal. This is the row the first Result could not explain; it is explained, and it is not the penalty defect. (b) B3, MLS 2026-10-24, event 761892, stored 2-2: the stored arc has 20 states and the reconstruction 21; the first 20 are equal, the stored peak is 52 and the reconstruction's 21st state scores 78 (the stored arc ends `42, 42, 47, 47`). So the stored arc is the reconstruction without its last state, which fits a scoring play missing from ESPN's list when the arc was stored; what the 21st state is in game terms was not read from the artifact. The guard of `2b0373b1b` compares the rebuilt final with the stored final, so it would have deferred (a) (rebuilt 0-0 against a stored 0-1) and would have deferred (b) if the list lacked its last goal at read time (rebuilt one goal short of the stored 2-2); the rows themselves cannot show which. **For D3** they are the measured instances that a read at scoring time can come up short of ESPN's key events as they stand now: 1 of 34 in B1, 1 of 74 in B3 (a sample), 0 of 139 in B2 (a stored 0-0 cannot show it). Why ESPN's list was short then (a read before the list was updated, or an omission since repaired) is not established; the games now carry the goal, so a retry would have scored them.
4. A third row matches neither reader and is **not** that: B3, FIFA World Cup 2026-06-15, event 760428, stored 0-0: the stored arc is the 0-0 series plus 5 at every one of its 19 states (peak 75 against 70). That offset is the size of the rank bonus the scorer adds when both sides have a rank and the game is within a goal, which fits the row (by the formula in `scripts/drama-backfill.mjs`, `round(-3.49 + 0.123 × gap)`, a gap of 65 to 73 places gives exactly 5), but it is **not confirmed**: the rank lookup was down (below).

**What it does not establish, and the one STAGED item (Rule 74):**

- **National-side rows are unresolved.** The run is INCOMPLETE by its own rule (exit 2): its canary, `GET /fifa-rankings/Argentina`, answered **HTTP 502**, and so did a read of the route by hand later the same day: `{"ok":false,"error":"upstream 429","upstreamBody":"... Daily request cap reached (100 requests/day) ... retry_after 24592 ..."}` (read 2026-12-11 through the relay, not a runner). The route reads the table from KV and calls its vendor only when the table is missing, so the table is not in KV, and a refused call is not cached. Every comparison above was therefore made with no rank bonus. The backfill asks for a rank for every soccer game, clubs included (`getFifaRanking(game.home)`), so under a down route the rank is null for all 247 rows. Whether a club name would have a rank with the route up is **not measured** (the table is FIFA's men's national ranking; premise, not tested: a club has none). The 14 distinct competition names in the 247 rows are 13 club competitions and the World Cup, and the World Cup rows are the ones a rank can change: 5 in B2 (all "both readers" under no rank bonus), 3 in B3 (Czechia v Mexico `both readers`, Spain v Cape Verde `neither`, France v Spain `pre-fix reader only`). **The row of arm S in question is France v Spain, event 760514, `pre-fix reader only` under no rank bonus.** By the formula a gap of 32 places or fewer gives a bonus of 0 (33 gives 1; the source comment says "threshold ~28", which the arithmetic does not support); the gap for this row was not measured.
- **STAGED** (verifier: fifa_rankings_resolve @ relay/staged-verification.yml): the rank-resolved comparison. Blocked by: the vendor's daily cap (the response's `retry_after` was 24592 s from the read, about 00:00 UTC). Unblocked when `curl -s -o /dev/null -w '%{http_code}' https://field-relay-nba.jeffunglesbee.workers.dev/fifa-rankings/Argentina` prints 200. Verify: re-dispatch `probe-soccer-keyevents-coverage.yml` (default `arms` B1,B2,B3) and read arm B3's header line `rows with a rank for both sides N` (N above 0) with no `INCOMPLETE` line; the three World Cup rows of B3 and event 760514 are then compared with their ranks.
- The canary is a call that spends one vendor request when the table is cold, and the first Task 1b run asked the route once per team name after its canary had already failed (a defect of mine: the probe went on to look ranks up per team name although its canary had already been refused). `c836575d6` gates the lookups on the canary: with the route down the probe makes exactly one rank call, shown against a stand-in relay (1 call where there had been one per team name; 17 with the route answering). Whether any of those lookups reached the vendor, and what had used the cap before the canary asked, is not known from here.
- **A finding for the owner, not touched (Rule 69):** while the table is absent from KV, `getFifaRanking` in `scripts/drama-backfill.mjs` gets a non-OK answer and returns null for every team, so a national-team game scored in that state is scored with no rank bonus; and every call to the route is a vendor request, so the cap above is also spent by the backfill and by any client that asks. The relay's route, the vendor plan and the 7-day KV TTL are not changed here.

## Found 2026-12-11 20:40Z by the daily read: the held rank line of Task 1b fails the staged-verifier check

`node scripts/staged-verifier-check.mjs` fails on `main`: one live claim names no verifier, the bold line "the rank-resolved comparison" in the Task 1b result above. Green at `a0e1fd35`, red from `f6c986f2`. `deploy.yml` runs the same check as a blocking step before `wrangler deploy`, so a push that touches `src/**` cannot deploy until it passes, and `guards.yml` has not shown it since 00:46Z because a failing step above it skips it. The check's failure message prints the tag it wants (the bold word and a parenthesised verifier id at `relay/staged-verification.yml`); the id must be a verdict in `scripts/staged-verdicts.mjs`, and its workflow must run on a schedule. What that verifier is, is this CC-CMD's decision. Nothing above is changed. The other four red checks and the evidence are in section 20 of `outbox/cc-session-2026-12-04-window-fingerprint.md`.
