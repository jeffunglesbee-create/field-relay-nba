# Claude Code Command — five soccer competitions are stored NotScored by a name match, and the soccer reader scores a missing goal list as a 0-0 draw

**Date:** 2026-12-11
**Repo:** field-relay-nba (`scripts/drama-backfill.mjs`, the probe). The proof of the fix is built in field-laboratory (LAB-FIRST-A): its `scripts/check-drama-backfill.py` already holds this script against a stand-in of the relay's routes.
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (a script that records a failure to read as data, in two places)
**Confidence gate:** >= 95 before any commit
**Status:** IN PROGRESS 2026-12-11. Task 1 (the measurement) is built and self-tested; its runner result is recorded under "Result of Task 1" when the run lands. Task 2 (the fix) is not started and waits on that result. Nothing in D1 has been written or reset.
**Filed by:** the owner's answer of 2026-12-11 to "should I file the field-relay-nba CC-CMD for it": "File the CC-CMD and run the probe", with the 628 historical rows left as they are ("B + C (keep as filed)" for field-tonight's on-read form). Searched first, by content (BUILD-ON-A), before filing: `classifySport` (docs, outbox, scripts, src, workflows), `keyEvents`, `Penalty - Scored`, the empty-series arc, `no-states`. Findings: no CC-CMD owns the classifier gap for these five names. `docs/CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score.md` names it twice as "a separate defect, carried forward, not in this CC-CMD" (this is that CC-CMD); `docs/CC-CMD-2026-07-05-backfill-wnba-afl-epl.md` fixed the same class of defect for WNBA, AFL and EPL by exact-name matches and set the convention used here. The `classifySport` hits in `docs/CC-CMD-2026-08-08-fa-cup-coverage.md` are the client's function of the same name, not this one. No document in this repository rules these five competitions out of scoring. Nothing here undoes a ruling or a hold.

---

## What was measured (2026-12-11, D1 `field-archive`, `regular_season_games`)

- **The five competitions.** `drama_peak = 0` with `drama_arc` null (NotScored), score present, `espn_event_id` present: EFL Championship 240, Serie A 140, EFL Trophy 107, EFL Cup 81, FA Cup 60: **628**. None of the five holds a NULL row that has a score; EFL Trophy holds two rows with no score at all (NULL, so `/archive/drama-missing` does not list them). Dates: 2026-08-07 to 2026-12-09.
- **No other soccer name is in that state.** Rows with a score, `drama_peak = 0`, `drama_arc` null, whose name `classifySport` calls soccer: 0 rows.
- **The classifier.** `classifySport` returns `soccer` for `s === 'epl'` or a name containing `soccer`, `world cup`, `wc26`, `fifa`, `mls`, `liga`, `ligue`, `premier` or `league`. Run from the script's own source text (`scripts/soccer-keyevents-coverage-lib.mjs` slices the function out and evaluates it): `Serie A`, `EFL Championship`, `FA Cup`, `EFL Cup`, `EFL Trophy` each return `other`, and `soccerLeagueSlug` returns `fifa.world` for each. The loop writes `writeGameDrama(game.id, 0, null)` for `other` before any ESPN request, and `/archive/drama-missing` lists only NULL rows, so the 0 is final. The relay's own mapping names the real slugs: `ita.1`, `eng.2`, `eng.fa`, `eng.league_cup`, `eng.trophy` (`src/index.js`, the league table with `espnLeague:` entries and the seed list with `label: 'Serie A'`).
- **The reader (read from the source).** `fetchSoccerHistoricalStates` opens its states with `{ homeScore: 0, awayScore: 0, period: 1, clock: '0' }` and keeps only key events whose `type.text` contains `goal` or whose `type.abbreviation` is `g`. It never reads the game's own `home_score` and `away_score`. So a 200 answer with no matching key events does not produce an empty array (the `[no-states]` branch needs one); it produces a 19-state, 90-minute 0-0 series. Run on a summary with an empty `keyEvents`, the script's own functions answer arc `[52,52,52,52,52,52,52,52,52,52,52,52,52,52,57,57,62,62,70]` and peak **70**.
- **That arc is in D1.** 173 rows hold exactly that arc. By stored final: 139 are 0-0, which is what that arc is for. **34 are not 0-0**: UEFA Europa League 10, MLS 8, UEFA Champions League 4, UEFA Europa Conference League 4, EFL League Two 3, EPL 3, La Liga 1, Ligue 1 1 (31 one-goal finals, 2 finals of 1-1, 1 two-goal final). 34 of the 2,302 scored rows with a score and an event id in the 14 soccer names that hold scored rows. What is measured is that two stored fields disagree. **Which one is wrong is not established**: ESPN returned no goal key events for those games, or the goal filter dropped them (ESPN's own type string for a converted penalty is `Penalty - Scored`, per `docs/CC-CMD-2026-07-19-mls-sub-impact-metric.md`; whether its abbreviation is `g` is not read anywhere in this repository), or the stored score is wrong. Task 1's arm B1 is the command that decides it.

## Premises, and the one command that tests each (Rule 100)

| premise the design rests on | the command | result |
|---|---|---|
| ESPN's summary carries goal key events that rebuild the stored final for the five competitions | probe arm A: every one of the 628 rows, `checked N of 628` | see "Result of Task 1" |
| the competition's own slug and `fifa.world` return the same event | probe arm C: the first 12 rows of each competition, read under both | see Result |
| the reader's reconstruction agrees with the stored final when the read is sound | probe arm B2 (the 139 stored 0-0, the control) and B3 (a systematic sample, `rowid % 30 = 0`, of the other scored soccer rows) | see Result |
| the 34 contradictions are missing or filtered goals, not wrong stored scores | probe arm B1: all 34, key-event count, `scoringPlay` count and type strings beside the stored score | see Result |
| the goal filter drops `Penalty - Scored` | the unmatched-kinds line of the probe, over rows that did not agree | see Result |

A premise not yet tested is not reported as a finding in this document: the rows above say "see Result", not a number.

## Who reads `drama_peak` (Rule 39: the consumers of what the fix will write)

`/archive/drama/leaderboard` (orders by `drama_peak DESC`), `/archive/drama/percentile` (counts rows at or below a value), `/archive/drama-by-id` (the one writer, `WHERE drama_peak IS NULL`), `/archive/drama-missing` (the queue), and, after each run, `/analytics/night-stars/recompute` and `/analytics/jinx/recompute` for every date the run touched. `computeNightStars` in `src/analytics-engine.js` counts a game as a drama game when `drama_peak >= 70`, adds that count to the star score, and falls back to a close-game rule when more than half of the slate's `drama_peak` is NULL. Two effects follow, both read from that function: a game stored as 0 can never count as a drama game, so the 628 are invisible to it; and a game stored as 70 from an empty series passes that same test, which the 34 rows below do. Whether a given date's slate hands those games to the function is not read here. Scoring the five competitions puts their finals into the percentile base, the leaderboards and Night Stars from the first scored final on, the way La Liga and Bundesliga already are. That is the intended effect, and it is the change a reader of those routes will see. The `'326` compute-once question and the Rule F against Rules B, C and E contradiction are open with the owner and counsel (Rule 45) and are neither answered nor made worse here: the same post-game value, computed by the same function, for more games.

## TASK 1 — measure what ESPN's key events say about these games (built 2026-12-11)

`scripts/soccer-keyevents-coverage-lib.mjs` (pure; the backfill's own `fetchSoccerHistoricalStates`, `dramaScoreLive` and `computeDramaRetroactive` are sliced out of `scripts/drama-backfill.mjs` by anchors that must occur exactly once, and evaluated with a stand-in `fetch`: the source, not a copy), `scripts/probe-soccer-keyevents-coverage.mjs` (the runner), `scripts/check-soccer-keyevents-coverage.mjs` (7 fixtures; `--self-test` adds 9 breaks of the module, each of which must turn the fixtures red: 9 of 9 do; the first version of the self-test had one break that changed nothing the fixtures could see, and the run said so), `.github/workflows/probe-soccer-keyevents-coverage.yml` (dispatch only; read-only: every D1 call is a SELECT and nothing is written). The runner prints `checked N of M` per arm and exits 2 (INCOMPLETE) if more than 5% of an arm's reads failed; a failed read is recorded with its status and `X-RELAY-Error`, never retried and never counted as a disagreement. The plumbing was run locally against a stand-in relay (both exit codes, both the arm-A and the arm-C failure paths); the stand-in's rows are synthetic and are not evidence about ESPN.

**Done when:** `outbox/soccer-keyevents-coverage-<stamp>.json` (no `-smoke` suffix) is committed by the workflow with `checked 628 of 628` for arm A and `readFailed` at most 5% of each of A, B1, B2, B3, and the Result below quotes its counts.

## TASK 2 — the fix (not started; builds only after Task 1's result is recorded)

In `scripts/drama-backfill.mjs`, nothing else (Rule 69):

1. `classifySport`: the five names by exact lower-cased match, the form `docs/CC-CMD-2026-07-05-backfill-wnba-afl-epl.md` set (`'serie a'`, `'efl championship'`, `'fa cup'`, `'efl cup'`, `'efl trophy'`), not a new substring such as `cup`, which would also catch names this CC-CMD does not mean.
2. `soccerLeagueSlug`: the five names to `ita.1`, `eng.2`, `eng.fa`, `eng.league_cup`, `eng.trophy`, unless arm C shows a competition's own slug failing where `fifa.world` answers; then that competition keeps `fifa.world` and the Result says why. The slugs of the competitions already scored (La Liga and others on `fifa.world`) are not touched.
3. **The tally guard.** After `fetchSoccerHistoricalStates`, compare the last state's `homeScore` and `awayScore` with `game.home_score` and `game.away_score` (`/archive/drama-missing` already returns them). A disagreement is not a score: no write, the game stays NULL, it is deferred this run by the same path a failed read takes, and the log line names both finals and the agreement class (`[disagree]`). This applies to every soccer game the script reads, the 14 competitions already scored included: it is the same branch, and leaving the guard off for the five would give them the defect the 34 rows show. It is a behaviour change for the existing competitions and is recorded as one.
4. Held by the laboratory (`scripts/check-drama-backfill.py` and `scripts/mutate-drama-backfill.py`, run on the unmodified script against a stand-in relay): new scenarios for (a) each of the five names scored through its own slug, (b) a 200 with no key events and a stored 1-0 writes nothing, (c) a 200 with no key events and a stored 0-0 writes 70, (d) a `Penalty - Scored` that the filter drops (if arm A or B shows it) writes nothing rather than a wrong value, and each broken on purpose and caught.

**Open decision, named so that it is not decided by the build:** a game the guard defers stays NULL and is retried on every run. `/archive/drama-missing` returns `ORDER BY date DESC LIMIT 20`, and the loop stops when a whole batch is already deferred, so 20 permanently deferred rows would hide every older NULL row. If Task 1 shows a disagreement rate that reaches 20 stuck rows within a season, that is for the owner: a bounded retry, or the 0 "cannot be scored" mark after a stated number of days, which is write-once and therefore a recorded measurement. Not built until ruled.

**Done when (the artifact):** the laboratory's harness is green on the new scenarios and red on each of its breaks; `node scripts/check-soccer-keyevents-coverage.mjs --self-test` still passes against the changed script; and a stand-in run prints `[ok] Serie A ...`, `[disagree] ...` and `[ok] ... 0-0 ... -> drama_peak=70` for the three cases. The live condition (a scheduled run that meets a NULL row of these competitions and writes it) cannot be made to happen on demand, as condition 4 of `docs/CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score.md` could not; it is stated as not observed, with its read command: `SELECT sport, drama_peak FROM regular_season_games WHERE sport IN ('Serie A','EFL Championship','FA Cup','EFL Cup','EFL Trophy') AND date > '2026-12-11' AND home_score IS NOT NULL` returning `drama_peak > 0` for rows whose agreement was `agree`.

## TASK 3 — the second CC-CMD (Rule 87.4): the 34 scored rows that contradict their own arc

Filed with this one, as `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md`: what to do about rows already holding a value from an empty series. Nothing is reset here.

## Not in scope, and where each goes

- **The 628 rows stay as they are** (the owner's answer). field-tonight reads them on pull as NotScored; the on-read form is field-laboratory's `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md`, whose Part B population is the closed set of these finals from before the fix.
- Resetting any row to NULL (a reset-to-NULL precedent exists, `scripts/reset-drama-refused-read.mjs`, for one row, with a proof that ESPN answers now; whether a reset of 628 rows fits the compute-once basis is Rule 45 and for the owner and counsel).
- The `soccerLeagueSlug` default for the competitions already scored.
- The Rule F contradiction and the `'326` question.
- Any change to the relay Worker (`src/`): none is made, so no deploy is triggered.

## Result of Task 1

Pending: the run has not been dispatched when this section was written.
