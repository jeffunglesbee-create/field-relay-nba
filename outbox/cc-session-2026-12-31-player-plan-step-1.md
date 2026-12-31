# Player plan step 1: ask the provider what it holds

Date: 2026-12-31. Scope: one read-only probe of the provider (BSD, sports.bzzoiro.com) and its dispatch-only workflow.
Nothing ships from it: no route, no D1 write, no R2 write, no deploy. HEAD when the probe block was read: relay `f47ff90b6`;
`src/index.js` is unchanged from there to `81d518809`, the commit this builds on.

## Why

Owner, 2026-12-31: "Start step 1 of the player plan if step 0 is done".

Step 0 is done. Read again at 2026-12-31T22:45:30Z: `GET /v2/gio/player?sport=EPL&team=Chelsea&playerId=395` on the deployed
relay answered HTTP 200 with `status: "found"`. The plan says the same in its own words: "step 0, approved before this plan
existed, is done".

Step 1, in the plan's words (field-laboratory `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`): "Ask the provider what it
holds. One runner run, reads only, a few dozen requests. About 45 minutes. Player numbers for one or two finished matches in every
competition plus last season, its coverage list and the quota header. Its docs say it sends `0` both for "none" and for "not
recorded", so a measure that is 0 for every player across a competition's sample is treated as unknown there. Check here that a
player keeps the same id from last season to this one. Done when each answer is saved. A league or season it lacks is dropped
from later steps, by name."

My reading, mine and not the owner's words: "Start step 1" is the yes for step 1 alone, which is this probe's push to main and
its one runner run. The plan's status line stands for steps 2 to 9: "HELD. Do not start until the owner says so."

## Work orders read first (BUILD-ON-A)

- The plan itself. Its "Check these first" table gives step 1 four rows: last season has player numbers; a real 0 can be told
  from "not recorded" (add the players up against the team totals); the key has no daily limit (read the quota header); a
  player keeps one id across seasons. Its step 5 adds: "Step 1 reads whether the provider marks them" (preseason and friendlies).
  A sixth row, the provider's terms on storing and publicly showing its player numbers, is the owner's to read before step 3 and
  is not read or judged here.
- `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`, IN PROGRESS. It governs the team-sheet capture (R2 keys, the lane, the reader).
  This probe reads `lineups/` and writes nothing, so it touches none of its rulings.
- A search of the work orders by content for a provider player-numbers probe found none: the eight that mention `player-stats`
  are about NFL files in R2, golf, another probe family and the lineups capture. No new work order is filed, because the plan
  carries step 1's text and its done condition.
- Precedent built on: `bsd-gio-fields-probe` of 2026-12-15 (workflow, script, budget, controls, commit step). Its record
  `outbox/bsd-gio-fields-20261215T175542Z.json` holds the typed key paths of `player-stats/` and `stats/` used below.

## Probe block: what was read before the probe was written

Read on 2026-12-31 between 22:16Z and 22:27Z through the relay's own read routes, with no secret.

| read | answer |
|---|---|
| `/bsd/events/by-date?date=2026-12-30&league_id=1` | 200. `{count,next,previous,results}`, 7 rows, all `finished`, `season_id` 1058, `stage` "regular-season", `has_xg` true on all 7. A row has 44 keys; none marks a friendly |
| `/bsd/events/by-date?date=2026-03-14&league_id=1` | 200. 6 rows: 5 `finished`, 1 `postponed`; `season_id` 337 |
| `/bsd/events/season?league_id=1&season=337` | 200. `count` 380, 50 rows on the page, and a `next` link written as `https://sports.bzzoiro.com/api/v2/events/?league_id=1&limit=50&offset=50&season_id=337` |
| `/bsd/events/209711/lineups` (this season) | 200, `confirmed`. Each side has 11 players and 9 substitutes; player keys `id,name,short_name,position,jersey_number,captain,ai_score`; 20 of 20 carry an id on each side |
| `/bsd/events/297/lineups` (last season) | 200, `confirmed`. Same keys; **0 of 20 carry an id on either side**; 20 of 20 carry a position |
| `/bsd/coverage` | 200. 7 rows, one per sport and none per league. Football: `in_season`, 232 events in the next 7 days, 1,774 in the next 30, 235 in the last 7 |
| `outbox/bsd-gio-fields-20261215T175542Z.json` | `player-stats/` is `{event_id,count,player_stats[]}`. A row has `player_id`, `team_id`, `minutes_played` and the number fields, and no name, position or start key. `stats/` has `stats.home` and `stats.away` totals and `average_positions.home[]` and `.away[]`, each entry with `player_id`, `name` and `pos` |

The relay has no route that serves `player-stats`, the sandbox cannot reach the provider, and the token lives in CI as
`BSD_API_TOKEN`. So the run is a runner's.

## Premises, and what tried to refute each (Rule 100)

| premise the design could have rested on | the check | result |
|---|---|---|
| A team sheet identifies last season's players by id | last season's sheet for event 297 | Refuted: no player on it has an id. The probe takes names by id from `average_positions` in both seasons, and reports each sheet's count of players with no id |
| A player row says who the player is, where he plays and whether he started | the 12-15 key inventory | Refuted: no name, position or start key. The probe lists any such key it finds and reads the team sheet apart |
| A season is selected with `season=` | the relay's season route sends `season_id` | `season_id` works (380 events for season 337). The probe asks with `season_id` |
| The provider's coverage list says which leagues it covers | `/bsd/coverage` | Refuted: it is per sport. Per-league coverage comes from the league list and from asking each competition |
| An events row marks a friendly or preseason match | the 44 row keys | No such key. The probe tallies the `stage` values it sees and looks for friendlies or preseason in the league list's names |
| A `next` link is written with https on the same host | the real link above | Held for this one answer. The probe follows a link by its path whatever scheme it carries, as `scripts/bsd-leagues-baseline.mjs` does, and says so when pages are left unread |

Not testable before the run, and so the run's own questions: whether last season has player numbers in each competition, whether a
player id is the same in both seasons, whether any answer carries a quota header, whether `/api/v2/players/<id>/` exists (no code
in the relay asks it; the probe asks once and keeps the status and key names only).

## What the probe does

`scripts/bsd-player-numbers-probe.mjs`, run by `.github/workflows/bsd-player-numbers-probe.yml` (dispatch only, 10-minute limit).

1. A negative control: a nonexistent event's `player-stats/` must carry no rows.
2. For each of the 11 competitions the relay has a provider id for, read from `src/index.js` and not copied (epl 1, mls 18, ucl 7,
   europa 8, conference 83, eflchamp 12, eflcup 40, laliga 3, seriea 4, bundesliga 5, ligue1 6): the events of the last 45 days
   (200 days once, if none is finished), the events of the 70 days ending 330 days before the newest finished match, one settled
   match from each (the same club in both where there is one, with xG on both where there is one), then for each match its
   `player-stats/` and its `stats/`, and the event count of last season.
3. Last season's team sheet for each, then the league list (up to 3 pages of 100), the coverage list and the one player-directory
   question, then this season's team sheet for each.

For each match it reports: rows, rows per side, players who played, rows with no id, and for each of the plan's 13 number fields
(minutes, goals, assists, shots, on target, xG, passes, tackles, interceptions, duels won, duels lost, yellow cards, red cards)
and 6 more, one of: recorded and adding up to the team's total, recorded and not adding up, recorded with no team total to compare,
all null, zero for every player while the team total is not zero (not recorded), zero for players and team alike (cannot be told
from one match), or absent. Across seasons it reports, for the club in both matches, how many player ids are in both, and for
those ids whether the name is the same.

**Requests.** The plan says "a few dozen". This run makes about 104 (the cap is 116, and the call after it is not made). The
difference is deliberate and is stated here rather than discovered later: the plan's four check rows cannot be answered for 11
competitions and two seasons in fewer, because each match needs its player numbers and its team totals, and names by id need
both sheets. Basis for it being safe: the provider documents a ceiling of 10 requests a second per IP (`scripts/bsd-request-budget.mjs`);
the probe spaces its calls 250 ms apart; the lineups runner made 775 requests in one run on 2026-12-29 with no refusal
(`outbox/cc-session-2026-12-29-bsd-lineups-lane.md`); and a 401, 402, 403 or 429 stops this run where it happens.

**What is committed.** Counts, per-side sums of one match, key names, event ids, club names, and at most five player names per
competition where a name check fails. No player's row, no player id and no player's number is written out. Whether FIELD may store
and show the provider's player numbers is the owner's question before step 3 (Rule 45: not judged here), and a probe that
published them would have answered it by accident. A rate-limit header value is cut to 80 characters, and one that contains the
token is replaced.

**Controls.** The league table parsed from `src/index.js` must hold epl = 1. League 1 must yield a finished match with at least
20 player rows. The nonexistent event must yield none. An unanswered request or a 5xx on any call fails the run by name. A 404 on a
competition's `player-stats/` is an answer and is reported as one; that competition is then not counted as read.

**Coverage, printed where the verdict is (Rule 91).** Calls made of the budget, competitions read in both seasons of competitions
parsed, competitions whose names were compared by id, and "one match a season in each". One match is a sample: a field that is 0
for every player in it is reported as "zero in this match", never as recorded and never as missing.

## Checks before the push

| check | result |
|---|---|
| `node scripts/bsd-player-numbers-probe.mjs --self-test` | 85 of 85 rows. Two of them read the real `src/index.js`: 11 competitions parsed, and the budget equals the worst case for 11 |
| each rule broken on purpose (Rule 90) | 65 of 65 breaks turned the self-test red; 0 not caught; 0 harness errors. The harness requires each anchor to occur exactly once and the text to change, and its control (the unbroken copy) is green. 61 were caught by a named row; 4 by the self-test stopping (row Z) |
| the workflow gate's four checks (`workflow-yaml-check`, `check-push-lands` and its self-test, `check-workflow-timeouts`) | all exit 0; 314 workflow files, 0 failing |
| `check-workflow-if-eval`, `check-probe-commit-retry.sh` (54 of 54), the banned-provider guard (0 hits), `check-no-literal-secret-writes`, `check-relay-secret-gates`, `staged-verifier-check` | all exit 0 |

The breaks, by what each protects: the budget and the refusal stop; a network failure counted and not thrown; the settled and
finished filters; last season being another season; the shared-club and xG preferences; "no minutes means did not play"; null
not counted as zero; home and away not swapped; the team field that adds up; the room given to xG and none to whole numbers; each
verdict of a measure; rows of a third team; ids compared within the club, and a row with no id never matched; accents folded;
surname-only not counted as the same name; sheet players with no id counted; the league table deduplicated; the three controls;
the wider list; the list a year before; ids written as counts; no player row written; the directory answer reduced to key names;
no id in an asked or refused path; the friendlies search; the coverage line; a 404 as an answer; a season not read not counted
as read; the token never kept in a header value; the next link followed by path; the page cap and its notice; an unanswered
request and a server error failing the run; the sheet printed when the numbers are missing.

Defects found while building, each caught by a row or a break before any provider request was made:

1. The first self-test expected 17 calls from the fake provider; the real count was 16. My arithmetic, not the code.
2. A row meant to prove no player id is written matched the key name `player_id` in the key inventory. It now walks the output for
   banned property names.
3. The report listed a field under "players do not add up to the team" when both were 0. It now lists only sides that differ.
4. A player-directory answer that was not 200 had its error body's key names listed. Keys are listed for a 200 only.
5. A competition whose `player-stats/` did not answer was still counted as "read in both seasons". It now needs 200 on both.
6. The league list's next page was followed only when the link was written with https. It is followed by path, and the list's own
   count is printed beside the rows read.
7. A rate-limit header value was written out whole. It is cut, and one carrying the token is replaced.
8. A crash inside the self-test ended it with a stack trace and no tally. It is now a red row.

Not checked here, because it cannot be from the sandbox: the live path against the real provider. The first real request is the
runner's.

## The run

Task 3 of this session, after the push: dispatch the workflow once, read the committed `.json` and `.txt`, and record every answer
below and in the plan. Not run at this commit.
