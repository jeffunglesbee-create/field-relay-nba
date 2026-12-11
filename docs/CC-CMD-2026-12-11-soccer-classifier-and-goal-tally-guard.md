# Claude Code Command — five soccer competitions are stored NotScored by a name match, and the soccer reader scores a missing goal list as a 0-0 draw

**Date:** 2026-12-11
**Repo:** field-relay-nba (`scripts/drama-backfill.mjs`, the probe). The proof of the fix is built in field-laboratory (LAB-FIRST-A): its `scripts/check-drama-backfill.py` already holds this script against a stand-in of the relay's routes.
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (a script that records a failure to read as data, in two places)
**Confidence gate:** >= 95 before any commit
**Status:** IN PROGRESS 2026-12-11. Task 1 (the measurement) is DONE (run 48715527315). Task 2 (the fix) is BUILT and pushed on the owner's "Yes" (D1 yes, D2 unchanged): field-relay-nba `2b0373b1b` (tally guard), `d800ad6c2` (goal filter), `b3526b85b` (five names); field-laboratory `7a242101` (the proof). The re-dispatched probe, run 48800412050 on `b3526b85b`, printed `checked 628 of 628` for arm A with all 628 `agree`; see "Result of Task 2". NOT observed: a scheduled run that meets a NULL row of these competitions and writes it (the queue held no soccer row when this was written, see below). D3 (defer policy) is RULED and BUILT (owner, 2026-12-11: "bounded retry, 7 days"): field-relay-nba `3c1290c61`, field-laboratory `020c14b1`; see "Result of D3". Open, and the owner's with counsel: D4 (rows already stored; Rule 45 / '326). Nothing in D1 has been written or reset.
**Filed by:** the owner's answer of 2026-12-11 to "should I file the field-relay-nba CC-CMD for it": "File the CC-CMD and run the probe", with the 628 historical rows left as they are ("B + C (keep as filed)" for field-tonight's on-read form). Searched first, by content (BUILD-ON-A), before filing: `classifySport` (docs, outbox, scripts, src, workflows), `keyEvents`, `Penalty - Scored`, the empty-series arc, `no-states`. Findings: no CC-CMD owns the classifier gap for these five names. `docs/CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score.md` names it twice as "a separate defect, carried forward, not in this CC-CMD" (this is that CC-CMD); `docs/CC-CMD-2026-07-05-backfill-wnba-afl-epl.md` fixed the same class of defect for WNBA, AFL and EPL by exact-name matches and set the convention used here. The `classifySport` hits in `docs/CC-CMD-2026-08-08-fa-cup-coverage.md` are the client's function of the same name, not this one. No document in this repository rules these five competitions out of scoring. Nothing here undoes a ruling or a hold.

---

## What was measured (2026-12-11, D1 `field-archive`, `regular_season_games`)

- **The five competitions.** `drama_peak = 0` with `drama_arc` null (NotScored), score present, `espn_event_id` present: EFL Championship 240, Serie A 140, EFL Trophy 107, EFL Cup 81, FA Cup 60: **628**. None of the five holds a NULL row that has a score; EFL Trophy holds two rows with no score at all (NULL, so `/archive/drama-missing` does not list them). Dates: 2026-08-07 to 2026-12-09.
- **No other soccer name is in that state.** Rows with a score, `drama_peak = 0`, `drama_arc` null, whose name `classifySport` calls soccer: 0 rows.
- **The classifier.** `classifySport` returns `soccer` for `s === 'epl'` or a name containing `soccer`, `world cup`, `wc26`, `fifa`, `mls`, `liga`, `ligue`, `premier` or `league`. Run from the script's own source text (`scripts/soccer-keyevents-coverage-lib.mjs` slices the function out and evaluates it): `Serie A`, `EFL Championship`, `FA Cup`, `EFL Cup`, `EFL Trophy` each return `other`, and `soccerLeagueSlug` returns `fifa.world` for each. The loop writes `writeGameDrama(game.id, 0, null)` for `other` before any ESPN request, and `/archive/drama-missing` lists only NULL rows, so the 0 is final. The relay's own mapping names the real slugs: `ita.1`, `eng.2`, `eng.fa`, `eng.league_cup`, `eng.trophy` (`src/index.js`, the league table with `espnLeague:` entries and the seed list with `label: 'Serie A'`).
- **The reader (read from the source).** `fetchSoccerHistoricalStates` opens its states with `{ homeScore: 0, awayScore: 0, period: 1, clock: '0' }` and keeps only key events whose `type.text` contains `goal` or whose `type.abbreviation` is `g`. It never reads the game's own `home_score` and `away_score`. So a 200 answer with no matching key events does not produce an empty array (the `[no-states]` branch needs one); it produces a 19-state, 90-minute 0-0 series. Run on a summary with an empty `keyEvents`, the script's own functions answer arc `[52,52,52,52,52,52,52,52,52,52,52,52,52,52,57,57,62,62,70]` and peak **70**.
- **That arc is in D1.** 173 rows hold exactly that arc. By stored final: 139 are 0-0, which is what that arc is for. **34 are not 0-0**: UEFA Europa League 10, MLS 8, UEFA Champions League 4, UEFA Europa Conference League 4, EFL League Two 3, EPL 3, La Liga 1, Ligue 1 1 (31 one-goal finals, 2 finals of 1-1, 1 two-goal final). 34 of the 2,302 scored rows with a score and an event id in the 14 soccer names that hold scored rows. What is measured is that two stored fields disagree. **Which one is wrong is not established**: ESPN returned no goal key events for those games, or the goal filter dropped them (ESPN's own type string for a converted penalty is `Penalty - Scored`, per `docs/CC-CMD-2026-07-19-mls-sub-impact-metric.md`; whether its abbreviation is `g` is not read anywhere in this repository), or the stored score is wrong. Task 1's arm B1 is the command that decides it, and it did: see "Result of Task 1" (33 of the 34 are games whose every goal was a `Penalty - Scored`).

## Premises, and the one command that tests each (Rule 100)

| premise the design rests on | the command | result |
|---|---|---|
| ESPN's summary carries goal key events that rebuild the stored final for the five competitions | probe arm A: every one of the 628 rows, `checked N of 628` | **Partly.** 628 of 628 read; 531 rebuild the stored final exactly; 97 do not, and every one of the 97 is short by its `Penalty - Scored` count |
| the competition's own slug and `fifa.world` return the same event | probe arm C: the first 12 rows of each competition, read under both | **Yes where both read** (48 of 48 identical key events and reconstruction). **EFL Cup's own slug is refused** (12 of 12, HTTP 403) |
| the reader's reconstruction agrees with the stored final when the read is sound | probe arm B2 (the 139 stored 0-0, the control) and B3 (a systematic sample, `rowid % 30 = 0`, of the other scored soccer rows) | **B2: 139 of 139 agree.** B3: 59 of 74 agree, 15 do not (all 15 by `Penalty - Scored`) |
| the 34 contradictions are missing or filtered goals, not wrong stored scores | probe arm B1: all 34, key-event count, `scoringPlay` count and type strings beside the stored score | **Filtered goals.** 33 of 34 reconstruct a total of 0 against a stored total equal to their `Penalty - Scored` count; 1 reconstructs correctly now |
| the goal filter drops `Penalty - Scored` | the unmatched-kinds line of the probe, over rows that did not agree | **Yes.** 145 rows carry that key event (157 events); all 145 are non-agreeing; no agreeing row carries one |

The "Result" column was filled from the committed run, not from reading: `outbox/soccer-keyevents-coverage-20261211T044458Z.json` (run 48715527315). Details, coverage and what remains unestablished are under "Result of Task 1".

## Who reads `drama_peak` (Rule 39: the consumers of what the fix will write)

`/archive/drama/leaderboard` (orders by `drama_peak DESC`), `/archive/drama/percentile` (counts rows at or below a value), `/archive/drama-by-id` (the one writer, `WHERE drama_peak IS NULL`), `/archive/drama-missing` (the queue), and, after each run, `/analytics/night-stars/recompute` and `/analytics/jinx/recompute` for every date the run touched. `computeNightStars` in `src/analytics-engine.js` counts a game as a drama game when `drama_peak >= 70`, adds that count to the star score, and falls back to a close-game rule when more than half of the slate's `drama_peak` is NULL. Two effects follow, both read from that function: a game stored as 0 can never count as a drama game, so the 628 are invisible to it; and a game stored as 70 from an empty series passes that same test, which the 34 rows below do. Whether a given date's slate hands those games to the function is not read here. Scoring the five competitions puts their finals into the percentile base, the leaderboards and Night Stars from the first scored final on, the way La Liga and Bundesliga already are. That is the intended effect, and it is the change a reader of those routes will see. The `'326` compute-once question and the Rule F against Rules B, C and E contradiction are open with the owner and counsel (Rule 45) and are neither answered nor made worse here: the same post-game value, computed by the same function, for more games.

## TASK 1 — measure what ESPN's key events say about these games (built 2026-12-11)

`scripts/soccer-keyevents-coverage-lib.mjs` (pure; the backfill's own `fetchSoccerHistoricalStates`, `dramaScoreLive` and `computeDramaRetroactive` are sliced out of `scripts/drama-backfill.mjs` by anchors that must occur exactly once, and evaluated with a stand-in `fetch`: the source, not a copy), `scripts/probe-soccer-keyevents-coverage.mjs` (the runner), `scripts/check-soccer-keyevents-coverage.mjs` (7 fixtures; `--self-test` adds 9 breaks of the module, each of which must turn the fixtures red: 9 of 9 do; the first version of the self-test had one break that changed nothing the fixtures could see, and the run said so), `.github/workflows/probe-soccer-keyevents-coverage.yml` (dispatch only; read-only: every D1 call is a SELECT and nothing is written). The runner prints `checked N of M` per arm and exits 2 (INCOMPLETE) if more than 5% of an arm's reads failed; a failed read is recorded with its status and `X-RELAY-Error`, never retried and never counted as a disagreement. The plumbing was run locally against a stand-in relay (both exit codes, both the arm-A and the arm-C failure paths); the stand-in's rows are synthetic and are not evidence about ESPN.

**Done when:** `outbox/soccer-keyevents-coverage-<stamp>.json` (no `-smoke` suffix) is committed by the workflow with `checked 628 of 628` for arm A and `readFailed` at most 5% of each of A, B1, B2, B3, and the Result below quotes its counts.

## TASK 2 — the fix (BUILT 2026-12-11 on the owner's "Yes": D1 yes, D2 unchanged; D3 and D4 are still the owner's; see "Result of Task 2")

In `scripts/drama-backfill.mjs`, nothing else (Rule 69). The anchors that `scripts/soccer-keyevents-coverage-lib.mjs` slices on (`function dramaScoreLive`, `async function fetchMLBHistoricalStates`, `async function fetchSoccerHistoricalStates`, `// === Sport classification ===`, `function classifySport`, `// === FIFA rankings (in-memory cache) ===`) must stay in place and unique, or the probe's self-test goes red.

1. `classifySport`: the five names by exact lower-cased match, the form `docs/CC-CMD-2026-07-05-backfill-wnba-afl-epl.md` set (`'serie a'`, `'efl championship'`, `'fa cup'`, `'efl cup'`, `'efl trophy'`), not a new substring such as `cup`, which would also catch names this CC-CMD does not mean.
2. **The goal filter in `fetchSoccerHistoricalStates`** (added by the Result; this is the larger defect). Count `Penalty - Scored` by its exact `type.text`, not by a substring such as `penalty`: the measured vocabulary also holds `Penalty - Saved` (38 events), `Penalty - Missed` (13) and `Penalty - Hit Woodwork` (2), none of which is a goal. Measured basis: the 157 `Penalty - Scored` events in 145 rows account for the whole shortfall of every non-agreeing row (133 rows short by one, 12 by two) and no agreeing row carries one. Two of those rows are shootout games and in both the shortfall equals their `Penalty - Scored` count, so no shootout kick appears under that type string in this data. The rest of the filter is not touched.
3. `soccerLeagueSlug`: **no change is recommended.** The default (`fifa.world`) read all 628 events with no failure and returned key events and a reconstruction identical to the competition's own slug in 48 of 48 pairs where both answered; the own slug of EFL Cup is refused by the relay (12 of 12). Giving four competitions their own slug and leaving EFL Cup on `fifa.world` adds a special case and no measured benefit. What would change the answer: ESPN stops answering a summary under a slug that is not the event's competition (measured 2026-12-11 only, not a documented behaviour), or the relay's `espnSummaryAllowed` is widened (a `src/` change and a deploy, out of scope here).
4. **The tally guard.** After `fetchSoccerHistoricalStates`, compare the last state's `homeScore` and `awayScore` with `game.home_score` and `game.away_score` (`/archive/drama-missing` already returns them). A disagreement is not a score: no write, the game stays NULL, it is deferred this run by the same path a failed read takes, and the log line names both finals and the agreement class (`[disagree]`). Both sides are compared, not the total: on the current reader `same_total_other_split` is 0 of 875, which says nothing about how the fixed reader attributes a penalty goal to a side; the laboratory fixture and the re-dispatched probe are what show it. The guard applies to every soccer game the script reads, the 14 competitions already scored included; it is a behaviour change for the existing competitions and is recorded as one.
5. Held by the laboratory (`scripts/check-drama-backfill.py` and `scripts/mutate-drama-backfill.py`, run on the unmodified script against a stand-in relay): new scenarios for (a) each of the five names classified soccer and scored through the default slug, (b) a 200 with no counted key events and a stored 1-0 writes nothing, (c) a 200 with no key events and a stored 0-0 writes 70, (d) a game whose only goal is a `Penalty - Scored` writes its real arc, not the 0-0 series, (e) `Penalty - Saved`, `Penalty - Missed` and `Penalty - Hit Woodwork` do not count, and each broken on purpose and caught.

**Decisions for the owner, named so that the build does not take them:**

- **D1. Fix the goal filter (item 2).** Recommended yes: with the guard alone, every game with a converted penalty defers, and the 20-game window below fills with them. Effect: from the first run after the change, games scored later count their penalties, in the 14 competitions already scored as well as the five. Values already stored do not change (write-once), so the percentile base afterwards mixes games scored by the old reader and games scored by the new one. That is a comparability change, recorded here, not decided here.
- **D2. Slugs (item 3).** Recommended: leave `fifa.world`.
- **D3. The defer policy (RULED 2026-12-11 and built: see "Result of D3").** A game the guard defers stays NULL and is retried on every run. `/archive/drama-missing` returns `ORDER BY date DESC LIMIT 20`, and the loop stops when a whole batch is already deferred, so 20 permanently deferred rows would hide every older NULL row. How many games the fixed reader still defers is not known until the probe is re-dispatched against the changed script; if it reaches a count that can fill the window, a bounded retry, or the 0 "cannot be scored" mark after a stated number of days (write-once, therefore a recorded measurement), is for the owner. Not built until ruled.
- **D4. Rows already stored** (the 34 and the wider `short` class): the second CC-CMD, Rule 45. Nothing is reset here.

**Done when (the artifact):** the laboratory's harness is green on the new scenarios and red on each of its breaks; `node scripts/check-soccer-keyevents-coverage.mjs --self-test` still passes against the changed script; `probe-soccer-keyevents-coverage.yml` re-dispatched after the push prints `checked 628 of 628` for arm A with `short` and `empty_series_false_zero` at 0, or with each remaining row named by event id; and a stand-in run prints `[ok] Serie A ...`, `[disagree] ...` and `[ok] ... 0-0 ... -> drama_peak=70` for the three cases. The live condition (a scheduled run that meets a NULL row of these competitions and writes it) cannot be made to happen on demand, as condition 4 of `docs/CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score.md` could not; it is stated as not observed, with its read command: `SELECT sport, drama_peak FROM regular_season_games WHERE sport IN ('Serie A','EFL Championship','FA Cup','EFL Cup','EFL Trophy') AND date > '2026-12-11' AND home_score IS NOT NULL` returning `drama_peak > 0` for rows whose agreement was `agree`.

## TASK 3 — the second CC-CMD (Rule 87.4): the 34 scored rows that contradict their own arc

Filed with this one, as `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md`: what to do about rows already holding a value from an empty series. Nothing is reset here.

## Not in scope, and where each goes

- **The 628 rows stay as they are** (the owner's answer). field-tonight reads them on pull as NotScored; the on-read form is field-laboratory's `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md`, whose Part B population is the closed set of these finals from before the fix.
- Resetting any row to NULL (a reset-to-NULL precedent exists, `scripts/reset-drama-refused-read.mjs`, for one row, with a proof that ESPN answers now; whether a reset of 628 rows fits the compute-once basis is Rule 45 and for the owner and counsel).
- The `soccerLeagueSlug` default for the competitions already scored.
- The Rule F contradiction and the `'326` question.
- Any change to the relay Worker (`src/`): none is made, so no deploy is triggered.

## Result of Task 1

Full run: workflow run **48715527315** (success), committed as `outbox/soccer-keyevents-coverage-20261211T044458Z.json` and `.log`. Relay read: `https://field-relay-nba.jeffunglesbee.workers.dev`, 2026-12-11. An earlier run, **48715315863** (3 rows per arm, `-smoke` files), is smoke only: it found the EFL Cup refusal below and nothing in it is counted here.

Task 1's done condition is met: `checked 628 of 628` for arm A, and `readFailed` 0 for each of A, B1, B2 and B3.

**Arms, as run, with coverage (Rule 91):**

| arm | what it is | checked | read | failed |
|---|---|---|---|---|
| A | the 628 NotScored finals, read under `soccerLeagueSlug()` as the backfill has it (`fifa.world`) | 628 of 628 | 628 | 0 |
| B1 | scored rows with the empty-series arc and a stored final that is not 0-0 | 34 of 34 | 34 | 0 |
| B2 | scored rows with the empty-series arc and a stored 0-0 (the control) | 139 of 139 | 139 | 0 |
| B3 | scored soccer rows with another arc, a 1-in-30 systematic sample (`rowid % 30 = 0`); **a sample, not the population, and its population count is not in the committed JSON** | 74 | 74 | 0 |
| C | the first 12 rows per competition from A, read under the competition's own slug | 60 | 48 | 12 (all EFL Cup) |

**Agreement of the reconstruction with the stored final** (`agree`; `short` = reconstructed total below the stored total; `empty_series_false_zero` = reconstructed total 0 against a stored total above 0; `same_total_other_split` and `long` were 0 in every arm):

| arm | agree | short | empty_series_false_zero |
|---|---|---|---|
| A (628) | 531 | 90 | 7 |
| B1 (34) | 1 | 0 | 33 |
| B2 (139) | 139 | 0 | 0 |
| B3 (74) | 59 | 15 | 0 |

Arm A by competition: EFL Championship 240 (203 agree, 34 short, 3 empty), EFL Trophy 107 (85, 22, 0), Serie A 140 (121, 18, 1), EFL Cup 81 (74, 5, 2), FA Cup 60 (48, 11, 1). Arm B1 by competition: UEFA Europa League 10 (9 empty, 1 agree), MLS 8, UEFA Champions League 4, UEFA Europa Conference League 4, EFL League Two 3, EPL 3, La Liga 1, Ligue 1 1 (all empty).

**What the run establishes** (each from the committed JSON, by a command run on it on 2026-12-11):

1. ESPN's `scoringPlays` count equals the stored total goals in **875 of 875** rows read in arms A, B1, B2 and B3.
2. **145 rows do not agree, and every one is short by exactly its number of `Penalty - Scored` key events** (133 rows by one, 12 by two: 157 events). **No agreeing row carries a `Penalty - Scored`.** The goal filter in `fetchSoccerHistoricalStates` (`type.text` contains `goal`, or abbreviation `g`) drops that type, whose abbreviation is empty in this data. Compared: totals. Not compared: the home/away split of those 145.
3. So the 97 non-agreeing rows of arm A are not games ESPN cannot rebuild: add the penalty goals and the total matches. 531 of the 628 already rebuild exactly. The 7 "empty series" rows in A and the 33 in B1 are games in which every goal was a converted penalty (reconstructed total 0, stored total equal to the penalty count): 31 of the 34 contradictory rows are one-goal finals, and a one-goal final that is a penalty reads as a 0-0.
4. The control holds: all 139 stored 0-0 rows reconstruct to 0-0, so the empty-series arc is correct for a true 0-0 and wrong for a game whose goals were penalties.
5. The same defect, in its partial form, is in the sample of already-scored rows: **15 of 74 (20%)** reconstruct short, every one by `Penalty - Scored`. It is a sample rate, with no interval computed, and it is not a count of rows.
6. The measured key-event vocabulary (875 rows): counted by the reader `Goal`, `Goal - Header`, `Own Goal`, `Goal - Volley`, `Goal - Free-kick`; not counted `Penalty - Scored`, `Penalty - Saved`, `Penalty - Missed`, `Penalty - Hit Woodwork`, cards, substitutions, delays, period markers and shootout markers. Of 19 shootout games, 2 carry `Penalty - Scored` and in both the shortfall equals that count, so shootout kicks do not appear under that type here.
7. Slugs (arm C, 60 pairs): 48 read under both, **48 of 48 identical key events and identical reconstruction**; 12 read only under the default; 0 only under the own slug; 0 under neither. All 12 failures are EFL Cup under `eng.league_cup`: HTTP 403, `X-RELAY-Error: espn-summary-path-not-whitelisted`. Cause, read from `espnSummaryAllowed` in `src/index.js`: its pattern `/^\/sports\/[a-z]+\/[a-z0-9.-]+\/summary$/` has no underscore in the league segment. `ita.1`, `eng.2`, `eng.fa` and `eng.trophy` pass it and read.

**What it does not establish:**

- Whether the stored `drama_peak` and `drama_arc` of the 15 `short` B3 rows were computed from the short tally. The probe compares finals, not stored arcs. The command that would answer it is the second CC-CMD's Task 1b.
- Whether the home/away split rebuilds after a fix, and what the fixed reader's disagreement rate is: neither is measured until the changed script exists and the probe is re-dispatched (Task 2's done condition).
- Why one B1 row (UEFA Europa League, event 401915584, stored 0-1) holds the empty-series arc while its current read reconstructs 0-1 with one scoring play. Not read.
- That ESPN answers a summary under a slug that is not the event's competition on any other day: measured on 2026-12-11 only.
- The population size behind B3's 20%.

## Result of Task 2

Built on the owner's "Yes" of 2026-12-11 to "fix the goal filter, add the tally guard and the five exact-name classifications (D1 yes, D2 unchanged), prove them in the laboratory first, and re-run the probe against the changed script". Three commits, in this order on purpose: with the guard first, no later commit in the sequence can write a short series.

| commit | repo | what |
|---|---|---|
| `2b0373b1b` | field-relay-nba | the tally guard: `assertTallyMatches` throws `TallyMismatchError` when the rebuilt home and away score are not the stored final (both sides; a stored final that is not a pair of integers is refused too); the log line is `[disagree]`; nothing is written and the game stays NULL |
| `d800ad6c2` | field-relay-nba | the goal filter counts the exact type text `penalty - scored`; the coverage probe's self-test fixture that stood for the old behaviour now documents the new one, and a second fixture (synthetic type name) keeps the "scoring play the reader drops" case |
| `b3526b85b` | field-relay-nba | `classifySport`: `serie a`, `efl championship`, `fa cup`, `efl cup`, `efl trophy`, by exact name |
| `7a242101` | field-laboratory | the proof (LAB-FIRST-A): three scenarios and 17 mutants in `scripts/check-drama-backfill.py` and `scripts/mutate-drama-backfill.py` |

`soccerLeagueSlug` is unchanged (D2). No `src/` change, so no deploy. No row in D1 was written or reset.

**The proof, by artifact:**

- The laboratory's new scenarios were run on the relay's UNMODIFIED script first: `five_competitions` and `tally_guard` red. `penalty_goals_count` was first green on two zeros (Serie A was still 'other', so both games stored 0); it was rewritten under Bundesliga and made to require a real score, after which it was red on the unmodified script (5 of 11 checks).
- After the change: `python3 scripts/check-drama-backfill.py` against the relay's `drama-backfill.mjs` and `reset-drama-refused-read.mjs`: **139 of 139 checks, 11 scenarios**. The lab's `verify.yml` job `drama-backfill` reads the relay's `main`.
- `python3 scripts/mutate-drama-backfill.py`: **41 of 41 mutations caught** (37 of the backfill, 4 of the reset). The first run caught 40: D24 (home side only compared) survived until the case "1-0 rebuilt, 1-1 stored" was added.
- `node scripts/check-soccer-keyevents-coverage.mjs --self-test` on the changed script: **8 fixtures, 9 breaks, each break red**. The fixtures run against the pre-fix reader (`git show HEAD:scripts/drama-backfill.mjs` before the commits) are red on the penalty fixture in three fields (agreement, reconstructed, kinds), so they can see the fix.
- The Rule 99 ratchet run locally on the changed script flagged nothing of this change; its one failure is a site in `scripts/bsd-momentum-probe.mjs` (another session's file, not touched, Rule 69).

**The re-run:** workflow run **48800412050** (success) on `b3526b85b`, committed as `outbox/soccer-keyevents-coverage-20261211T141552Z.json` and `.log`. Coverage printed by the probe: arm A `checked 628 of 628 rows; read 628, read failed 0`; B1 34 of 34; B2 139 of 139; B3 74 of 74 (the same 1-in-30 sample rule as the first run, and its population count is still not in the committed JSON); arm C 60 of 60 with 48 read.

| arm | agree before (run 48715527315) | agree now | short | empty_series_false_zero | long | same_total_other_split |
|---|---|---|---|---|---|---|
| A (628) | 531 | **628** | 0 | 0 | 0 | 0 |
| B1 (34) | 1 | **34** | 0 | 0 | 0 | 0 |
| B2 (139) | 139 | 139 | 0 | 0 | 0 | 0 |
| B3 (74) | 59 | **74** | 0 | 0 | 0 | 0 |

**What it establishes** (from the committed log and JSON, 2026-12-11):

1. The 145 rows that did not agree (97 + 33 + 15) now agree. `long` is 0 in every arm: a converted penalty is not counted twice. `same_total_other_split` is 0 in every arm: agreement compares both sides, so the home and away split of every one of the 875 reconstructions equals the stored final. The summary's `unmatchedKinds` is empty in each of A, B1, B2 and B3: no scoring play of a type the reader still drops.
2. The deferral count D3 asked for, on stored finals: **0 of 875** rows would be refused by the guard under the fixed reader.
3. Arm C is unchanged: the same 12 EFL Cup reads under `eng.league_cup` answer HTTP 403 `espn-summary-path-not-whitelisted`; 48 of 48 pairs identical under both slugs.

**What it does not establish:**

- **The 628 stay as they are.** They hold `drama_peak = 0`, and `/archive/drama-missing` lists `drama_peak IS NULL`, so the changed script does not read them. The probe shows what the fixed reader would produce for them; nothing writes it. Resetting them is D4 (Rule 45, the compute-once question) and is the owner's. The same holds for the 34 scored rows with the empty-series arc and the 15 sampled `short` rows: the values already stored do not change (write-once).
- **D3 is not settled by 0 of 875.** The probe reads finished games' summaries long after the final. The backfill reads a game soon after it ends; whether ESPN's key events lag the scoreboard's final at that moment is not measured. A game read early would defer (`[disagree]`), stay NULL and be retried, and 20 permanently deferred rows would fill the 20-row window of `/archive/drama-missing`. The measurement is the `[disagree]` lines of the scheduled `drama-backfill.yml` runs (every 2 hours) once soccer finals reach the queue; the queue at the time of writing (`SELECT sport, COUNT(*) FROM regular_season_games WHERE drama_peak IS NULL AND home_score IS NOT NULL GROUP BY sport`, read 2026-12-11) holds one golf row and no soccer row. No defer policy is built; D3 is the owner's.
- **Live write not observed.** A scheduled run that meets a NULL row of these competitions and writes it cannot be made to happen on demand. Read command, once such a row exists: `SELECT sport, drama_peak FROM regular_season_games WHERE sport IN ('Serie A','EFL Championship','FA Cup','EFL Cup','EFL Trophy') AND date > '2026-12-11' AND home_score IS NOT NULL` returning `drama_peak > 0` for rows whose agreement was `agree`.
- **A behaviour change for the 14 competitions already scored**, recorded as D1 said it would be: games scored from now count their penalty goals, and the guard applies to every soccer game the script reads. The percentile base afterwards mixes games scored by the old reader and the new one. That is a comparability change, not decided here.
- The relay's `Repo guards` run on `b3526b85b` (48799838213) is read in the session doc; its steps that were red before this change (anchored citations, CC-CMD status ratchet, the `bsd-momentum-probe.mjs` site) are not caused by it.

## Addendum to the Result of Task 2: the stored arcs (2026-12-11)

Task 1b of the second CC-CMD answered one thing the Result of Task 2 left open: **15 of 15** of the B3 rows the first measurement found `short` hold the arc the reader before the fix builds, none the fixed reader's (probe run 48832941759, `outbox/soccer-keyevents-coverage-20261211T170856Z.json`). The stored values of those rows, and of every scored game with a converted penalty, were computed from the short tally; that is D4. And for D3, two rows of 108 compared (1 of 34 in B1, 1 of 74 in B3) hold an arc built from a tally that lacked a goal ESPN carries today, with no relation to penalties: a read at scoring time that comes up short of ESPN's list as it stands now. Both would be deferred by the guard and would have been scored on a retry. Details, and the rank-lookup caveat, are in the second CC-CMD's "Result of Task 1b".

## Result of D3 (2026-12-11)

**Ruling (owner, 2026-12-11, quoted):** "D3: bounded retry, 7 days (with D4 left open pending counsel on Rule 45 / '326)". Not the 0 "cannot be scored" mark: that is write-once and would forfeit a game ESPN may yet complete, and it is what the owner ruled against.

**Built** (single-concern commits, lab first per LAB-FIRST-A): field-laboratory `020c14b1` (scenario `soccer_retry_window`, 19 checks; mutants D38 to D54) and field-relay-nba `3c1290c61` (`scripts/drama-backfill.mjs`). A soccer game that has an ESPN event id and is dated more than 7 days before the run is **not read**: nothing is written (no 0 either), the row stays NULL, the log says `[stale]` with the game and its event, the run does not fail for it (exit 0; a row inside the window that fails or disagrees still ends the run non-zero), its date triggers no recompute, and a batch of only such rows ends the loop and says so. A game exactly 7 days old is read. Other sports are not bound; a soccer row with no event id still stores its 0. The cutoff is printed at the top of every run (`Soccer retry window: 7 days; a soccer game dated before <day> is not read`). `DRAMA_BACKFILL_TODAY` (YYYY-MM-DD) states the day for a check; a value that is set and is not a date stops the run before it lists anything.

**Live (production path, no clock override):** workflow dispatch, run 48856101386 on `3c1290c61`, success. Its log opens `Soccer retry window: 7 days; a soccer game dated before 2026-12-04 is not read` (2026-12-11 less 7 days), then scores the queue's one row (a golf row, the existing unsupported-sport branch, stored 0 as the scheduled run would have) and ends `0 errors, 0 deferred`. **Not observed live:** a `[stale]` line, because the queue holds no soccer row; read command once one exists: the run log of a scheduled or dispatched run (`gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/<id>/jobs`, then the job's logs) containing `[stale]`, with the row's `drama_peak` still NULL in `regular_season_games`.

**Decisions inside the ruling, mine, each open to the owner:**

1. **The 7 days count from the game's date**, not from the first failure. A run keeps no memory of when it first failed, and a bound from the first failure needs state (a committed ledger or a column) that nothing here has. The scheduled run reads a new final within hours of it, so the date is the first attempt to within a day. Cost: a soccer row that is NULL for any other reason and older than 7 days is not read either (see 3).
2. **The ruling was about the guard's deferrals; the bound covers every NULL soccer row with an event id**, including one whose read failed (an ESPN 403 or 5xx). The two cannot be told apart before the read, and reading them to tell is the unbounded retry. A soccer row whose read fails for 7 days is now left, not retried for ever. To bound only the guard, the script needs the state in 1.
3. **A later reset of old soccer rows (D4 option 2, if counsel allows it) is not scored by this script as it stands**: a reset row is NULL and older than 7 days, so it is outside the window. D4's own build must widen the window for that run (the constant `SOCCER_RETRY_DAYS`, or a run input added then). Recorded here so that it is not found out by a reset that scores nothing.

**What the 7 days are worth, measured 2026-12-11:** the scheduled workflow is `0 */2 * * *` and GitHub ran it 17 times in the 7 days from 2026-12-04 (read from the workflow's run list, event schedule; 84 nominal), the last three at 2026-12-10 04:51Z, 2026-12-10 21:39Z and 2026-12-11 11:15Z. A game gets about 17 reads in its window, not 84. The queue held 1 golf row and no soccer row (D1 `field-archive`, read 2026-12-11), and the fixed reader would defer 0 of 875 stored finals; the two stored arcs that lack a goal (second CC-CMD, Task 1b) were stored before the guard existed, so they show that a goal can be missing at read time, **not** that it arrives within 7 days: whether ESPN's list was short then or the goal was added later is not established.

**`/archive/drama-missing` (option 1 or 2 of the question put to the owner): script only, no `src/` change, no deploy.** A deferred or stale row still occupies the relay's 20-row window (newest first), so 20 of them at the head hide every older NULL row. The lab scenario states that limit rather than hiding it: 25 stale rows end the loop in at most 3 listings, and an older MLB row behind them is not reached (`25 stale rows: the row behind the 20-row window is not reached`). It is not present today (1 NULL row; 0 of 875 guard deferrals), and the cure is a change to a route, a deploy and a contract sync for a condition that is not there. The bound itself does not remove the limit: a stale row stays NULL and stays in the list.

## TASK 4 — page `/archive/drama-missing` past a window of deferred rows (HELD: trigger not met; Rule 74)

**What:** `GET /archive/drama-missing` takes `before_date` and `before_id` and returns rows ordered `date DESC, id DESC` strictly after that pair, so the script can walk past 20 deferred or stale rows. The route has no tie-break on `date` today. A `src/index.js` change, a Worker deploy, a CONTRACTS.md entry synced to jubilant-bassoon; the script change ships after the deploy (ATOMIC-A). Not to touch: the write-once guard of `/archive/drama-by-id`, the 20-row cap, the default order.
**Blocked by:** nothing but the trigger: no run has yet ended on a batch that hides older NULL rows.
**Unblocked when** a run log carries a `Batch` line saying `all deferred` with `older than 7 days` or a failed or disagreeing read AND this returns more than 20: `SELECT COUNT(*) FROM regular_season_games WHERE drama_peak IS NULL AND home_score IS NOT NULL` (D1 `field-archive`).
**Done when:** the lab's `soccer_retry_window` scenario's "25 stale rows" case reaches the row behind the window (the check that states the limit is inverted, and mutated), and `curl` of the route with the pair returns the next rows.
