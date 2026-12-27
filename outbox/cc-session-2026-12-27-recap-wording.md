# Session 2026-12-27 — three causes of wrong recap wording

**Ask (owner):** "Yes" to building the three fixes in the relay and testing them without pushing. Then, on the third:
"This season good for pregame but not for in game briefs".

Built and committed locally. **Nothing is pushed.** A push touching `src/` also deploys the held GIO pass 2 and the
unpushed shot rule.

## Causes (read from stored text and the writers, 2026-12-27)

| symptom | measured | cause |
|---|---|---|
| regular-season NHL recaps say "series" | 16 of the NHL result writer's 53 regular-season recaps since 12-21 | it asked every game about "the series or standings"; both hockey voice examples are playoff games |
| records counted twice (401873150 "4-12", ESPN 3-12; 401873146 "7-9", 6-9; 401873132 "11-4", 10-4) | 3 of 20 NFL recaps since 12-20 | the record check did not read "move to" or the other base verb forms |
| one game's yards called "this season" (401873150, 401873145) | 2 of 8 NFL recaps given game leaders | the style rule offered "this season" to every writer. Likely cause, not proven |

The three records stay stored as written.

## Built

- `nhlPlayoffById` (`src/journalism-quality.js`): the NHL game id's type digits. A regular-season NHL result or
  game-complete writer is asked about standings only and gets no hockey example, nor the heading above them. The two
  backfill writers use the archive row's `series_key` (only `postseason_games` has one; its 15 NHL rows run
  2026-05-17 to 2026-06-15). The cron writer uses its existing playoff flag (ESPN sent a series on 2 of 2 playoff
  games on 2026-05-10 and on 0 of 11 regular-season games on 2026-12-26).
- `proseStyleFor(sport, { started, playoff })`: for a game under way or over the time-period rule offers "in this
  game" ("in this match" in soccer) instead of "this season", and keeps "this season" for season figures. A game not
  started gets the old rule. A regular-season NHL started-game writer is not offered "this series".
- `RECORD_CLAIM` reads improve, fall, drop, move and slip in their base forms. Same single retry, no refusal.
- `staticCandidates()` and `styleRuleVariants()` know the new forms.
- The debug comparison route passes a game id through when it is given one.

## Verified

- `check-recap-wording.mjs`: 48 rows against the real worker with stubbed feeds; red on the old code.
  `mutate-recap-wording.mjs`: 26 of 26. Both run in `deploy.yml` and `guards.yml`.
- `check-final-recap-record.mjs`: 99 rows; its mutations 78 of 78. `mutate-claim-arithmetic-a9.mjs`: 84 of 84.
- With no new option, style and voice blocks are identical to `origin/main` for 13 of 13 sport labels; the scoring
  era is unchanged.
- Full local run of the `deploy.yml` and `guards.yml` commands: 256 distinct commands (13 more are not run here), on commit
  `2f9e88baf`. At this writing 182 have finished and 5 were red. Three came from this change and are fixed in `81ae860ba`
  and `012693418`, each rerun alone and passing. Two were red before it: another session's status line in
  `CC-CMD-2026-12-27-bsd-lineups-capture.md`, and the archived-game date check, which needs `RELAY_SHARED_SECRET`. The
  remaining 74 were still running.

## Not verified

- What a model writes with the new wording: nothing is deployed.
- The two backfill writers are not exercised by the new check.

## What a deploy would do

The stored-recap reuse compares a hash of the whole prompt, so each finished recap still on a list whose prompt
changed is written once more and replaces the stored text.

## Not changed

- The quality score does not count "in this game" as a time period. It triggers no retry; changing it needs a new
  scoring era.
- Regular-season NHL writers have no voice example. Writing one is content work.
- Pre-game writers still offer "this series" (1 of 148 NHL pre-game texts since 12-01 used the word).

## Found, not fixed: the app's own night-owl writer

`fetchNightOwlFromClaude` (jubilant-bassoon `src/legacy/field.js`) ends every non-soccer prompt with "Series
implication.", and soccer too when the record names a series. NHL rows since 12-01: 89 of 151 `night_owl` texts use
"series"; the 8 read from 12-27 all treat one regular-season game as a series. The word also appears in NBA 28 of 84,
NFL 15 of 19 and CFB 12 of 20 (not read, so not counted as wrong). No relay change reaches that text.
