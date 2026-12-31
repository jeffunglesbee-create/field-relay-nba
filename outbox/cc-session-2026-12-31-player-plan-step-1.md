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

A ninth was found by the run itself, in the report's wording and in no number: see "Who the player is" below.

Not checked here, because it cannot be from the sandbox: the live path against the real provider. The first real request is the
runner's.

## The run

Run `53050997328` (workflow_dispatch on main at `d0160fb23`, created 2026-12-31 22:49:17Z, last updated 22:50:34Z, success: the
self-test step ran first, then the probe step and the evidence commit succeeded). The run committed its evidence as `5c776d6c5`:
`outbox/bsd-player-numbers-20261231T224927Z.json` and `outbox/bsd-player-numbers-20261231T224927Z.txt`. Everything below is read
from those two files, except the two ESPN reads, which are named where they are used.

**Coverage.** 104 calls of the 116 budgeted. 103 answered 200 and 1 answered 404, the nonexistent event of the negative control
(0 rows). 11 of 11 competitions were read in both seasons, and names were compared by id in 11 of 11. One match a season in each:
22 matches. The answers below are about those 22 matches and are not a census of a season.

### The plan's four checks

| check | answer | read from |
|---|---|---|
| Last season has player numbers | **Yes, in all 11.** Last season's match has 39 to 46 player rows in every competition, and every row has a player id | 11 matches |
| A real 0 can be told from "not recorded" | **Yes where the team has a total to add up against. Not from one match where it has none.** Detail below | 22 matches |
| The key has no daily limit | **No quota is announced.** No rate-limit, quota or retry header on any of the 104 answers, and no refusal. That shows no limit was met by 104 calls in about a minute. It does not show there is none | 104 answers |
| A player keeps one id across seasons | **Yes, in every case checked.** The same club's two matches, about a year apart, share 8 to 13 player ids in each competition, 106 in all. 90 of those ids have a name in both seasons: 88 the same, 2 the same surname written differently, 0 different | 11 clubs |

### The matches read

| competition | this season | last season | events held for last season |
|---|---|---|---|
| epl | 209711, 2026-12-30, Ipswich Town v Chelsea, 40 rows | 237, 2026-01-31, Chelsea v West Ham United, 40 rows | 380 |
| mls | 657222, 2026-12-19, Vancouver Whitecaps v New England Revolution, 40 rows | 5452, 2025-12-06, Inter Miami CF v Vancouver Whitecaps, 40 rows | 540 |
| ucl | 601118, 2026-12-09, RC Lens v Bodø/Glimt, 44 rows | 2174, 2025-12-10, Borussia Dortmund v Bodø/Glimt, 41 rows | 281 |
| europa | 601290, 2026-12-10, Red Bull Salzburg v AC Sparta Praha, 43 rows | 2320, 2025-12-11, SC Freiburg v Red Bull Salzburg, 46 rows | 271 |
| conference | 601419, 2026-12-17, Universitatea Craiova v FC København, 42 rows | 225618, 2025-12-18, AEK Athens v Universitatea Craiova, 42 rows | 409 |
| eflchamp | 214257, 2026-12-29, Southampton v West Ham United, 40 rows | 3727, 2026-01-31, Stoke City v Southampton, 40 rows | 561 |
| eflcup | 649360, 2026-12-16, Crystal Palace v Sunderland, 40 rows | 203247, 2025-12-23, Arsenal v Crystal Palace, 40 rows | 93 |
| laliga | 215680, 2026-12-21, Athletic Club v Real Betis, 45 rows | 893, 2026-01-25, Deportivo Alavés v Real Betis, 39 rows | 380 |
| seriea | 210209, 2026-12-20, Atalanta v SSC Napoli, 43 rows | 1279, 2026-01-17, SSC Napoli v Sassuolo, 46 rows | 382 |
| bundesliga | 213790, 2026-12-20, FC Schalke 04 v Borussia M'gladbach, 40 rows | 1613, 2026-01-17, Hamburger SV v Borussia M'gladbach, 40 rows | 308 |
| ligue1 | 210559, 2026-12-13, Olympique Lyonnais v Olympique de Marseille, 40 rows | 1920, 2026-01-17, Angers v Olympique de Marseille, 40 rows | 311 |

In all 22: no row without a player id, no row of a third team, the declared count equal to the rows, and 28 to 32 players with
minutes. A date is the first ten characters of the provider's `event_date`; the one checked against ESPN (MLS, below) is the UTC
date. No list had to be widened: every competition had a finished match in the last 45 days.

### The plan's 13 number fields

Counts are matches out of 11. "Adds up" means each side's players sum to that side's team total (exactly; within 0.15 for xG).

| field | this season | last season | reading |
|---|---|---|---|
| minutes | recorded 11 | recorded 11 | no team total to compare with |
| goals | recorded 11 | recorded 10, zero for every player 1 (Bundesliga) | the score settles a zero |
| assists | recorded 11 | recorded 8, zero for every player 3 (Europa, Serie A, Bundesliga: matches with 1, 1 and 0 player goals) | one match cannot tell "none" from "not recorded" |
| shots | adds up 11 | adds up 11 | exact in 22 of 22 |
| on target | adds up 11 | adds up 11 | exact in 22 of 22 |
| xG | adds up 8, differs 2 (EPL, UCL), all null 1 (EFL Cup) | adds up 7, differs 4 (Championship, EFL Cup, Bundesliga, Ligue 1) | outside the EFL Cup the largest gap is 0.54 (EPL this season: 1.51 against 2.05) |
| passes | adds up 3, differs 8 | adds up 4, differs 7 | recorded in 22 of 22; the largest gap is 2.9% (700 against 721) |
| tackles | adds up 5, differs 6 | adds up 6, differs 5 | recorded in 22 of 22; no side differs by more than 2 |
| interceptions | adds up 4, differs 7 | adds up 6, differs 5 | recorded in 22 of 22; no side differs by more than 3 |
| duels won | recorded 11 | recorded 11 | the team's `duels` is a share (the two sides add to 100 in 22 of 22), so there is no count to add up against |
| duels lost | recorded 11 | recorded 11 | each side's won plus lost equals the other side's in 20 of 22 |
| yellow cards | adds up 11 | adds up 10, **not recorded 1 (MLS)** | MLS last season: 0 for every player while the team totals say 4 and 6 |
| red cards | on a player row 1 (La Liga), no red card in the match 10 | on a player row 2 (Europa, Conference), **missing 1 (EPL)**, no red card in the match 8 | of 4 team red cards, 3 are on a player row |

**xG in the EFL Cup is not usable.** Its events carry `has_xg` false in 4 of 4 and 6 of 6 listed matches, where the other ten
competitions carry true on every listed finished match but one (EPL, 1 of 81). This season its player xG is null. Last season its
players add up to 9.96 and 7.38 against a team xG of 3.82 and 0.92.

The six other fields read: accurate passes and clearances are recorded in 22 of 22 (adding up exactly in 10 and 10, and never
more than 19 passes or 4 clearances from a side's total); key passes are recorded in 22; xA in 20 (null in the EFL Cup both
seasons); fouls add up exactly in 22 of 22. **Offsides** add up in
10 of 11 this season (MLS: 0 for every player, and its team totals carry no offsides figure) and in 1 of 11 last season: in the
other ten, every player has 0 while the team total is not 0.

**So the comparison does what the plan needs.** It found three places where a 0 means "not recorded": offsides last season in ten
competitions, yellow cards in MLS last season, and one EPL red card last season. Each was visible only because the team total
said otherwise. Where a field has no team total (minutes, goals, assists, duels, chances created, xA), a zero for every player in
one match stays undetermined from that match.

### Who the player is, where he plays, whether he started

- **A player row says none of it.** 83 keys on a row in each of the 22 matches, plus 9 under `bsd_rating_breakdown`. The 83 names
  are read from the 11 matches where every key holds a value (identical in all 11); the other 11 fill a subset. None is a name,
  position or start key. The run's text file lists `accurate_opposition_half_passes` and `total_opposition_half_passes` on its
  "name, position or start keys" line: those are pass counts, and the probe's filter matched the letters of "position" inside
  "opposition". The filter now reads a key word by word (row R9, two breaks). The committed file stays as the run wrote it.
- **Name and position by id come from `stats/`.** `average_positions` has an entry with a player id, a name and a position
  (D, F, G or M) for every entry in 22 of 22 matches, and every one of those ids is a player row. The entries equal the players
  with minutes in 21 of 22 (Bundesliga this season: 31 entries for 32 players with minutes).
- **"Start" comes only from the team sheet,** which lists 22 starters on every one of the 22 sheets, with a position on every
  player. This season's sheets carry an id on every player in 11 of 11, and every player with minutes is on his sheet by id. Last
  season's sheets carry **no ids in 9 of 11** (EPL, MLS, UCL, Europa, Championship, La Liga, Serie A, Bundesliga, Ligue 1) and ids
  on every player in 2 (Conference League, EFL Cup). So in those 9, last season's "start" cannot be tied to a player by id from the
  sheet, and the plan forbids matching by name.
- **A player directory exists.** `/api/v2/players/<id>/` answered 200 with 30 keys, among them `name`, `short_name`, `position`,
  `specific_position`, `positions_detailed`, `current_team_id` and `date_of_birth`. One id was asked, and only the key names were
  kept. No file under the relay's `src/` asks for that path. It also
  carries `rating`, `potential`, `market_value_eur` and `wage_eur_annual`; the plan's decision 1 already says the provider's own
  rating is not shown.

### One id, one player

For the club in both of a competition's matches: 224 ids this season and 225 last season across the 11 clubs, 106 in both (8 to
13 a club). By id, 90 have a name in both seasons (from a team sheet where it has ids, and from `average_positions`): 88
identical, 2 the same surname in another written form (both Bodø/Glimt), 0 different. Looked up on last season's team sheet by
this season's name, 102 of the 106 are there. The 4 that are not are Bodø/Glimt players (Odin Lurås Bjørtuft, Ole Didrik
Blomberg, Jens Petter Hauge, Isak Dybvik Määttä). By id, all 12 of that club's shared ids carry the same name or surname in both
seasons, so that sheet writes those 4 names another way; the run did not print how. No id carried two people.

### Last season against this season

11 of the 83 keys are never non-null in last season's match, in 9 competitions: `best_ball_carry_progression`,
`defensive_value_normalized`, `dribble_value_normalized`, `expected_goals_on_target`, `goalkeeper_value_normalized`,
`goals_prevented`, `keeper_save_value`, `pass_value_normalized`, `shot_value_normalized`, `total_ball_carries_distance`,
`total_progressive_ball_carries_distance`. The Conference League has all 83 in both seasons. The EFL Cup lacks 4 this season
(`expected_goals`, `expected_assists`, `expected_goals_on_target`, `goals_prevented`) and 12 last season. None of the 11 is one of
the plan's 13 fields.

### Friendlies, preseason and `stage`

- An event row has no key for it: 44 keys, the same 44 read through the relay before the run.
- **Friendlies are leagues of their own.** The league list (120 of 120 rows in 2 pages; keys `country`, `current_season`, `id`,
  `is_active`, `is_women`, `name`) has 31 "International Friendly Games" and 79 "Club Friendlies". All 11 of the relay's
  competitions are on the list, and neither 31 nor 79 is among the 11 ids in the relay's competition table.
- **Preseason was not in view.** The lists read cover the last 45 days and a 70-day window about a year before (November to early
  February). No July or August match was listed, so whether a preseason match sits under one of the 11 league ids, and how it
  would be labelled, is not shown either way.
- **`stage` is not a stable label.** Values seen: `regular-season`, `league-phase`, `quarterfinals`, `semifinals`,
  `wild-card-round`, and the four MLS conference semifinal and final values. The same league's season is `regular-season` this
  season and `league-phase` last season in the Championship, the Bundesliga and Ligue 1, and the other way round in MLS.
- **`stage` did not mark two matches ESPN files under `mls-cup`.** 657222 (2026-12-19) is `league-phase` and 5452 (2025-12-06) is
  `regular-season`, the league's ordinary label in each season, while the same list gives the conference semifinals and finals
  values of their own. ESPN's scoreboard, read 2026-12-31 at 22:53Z: season slug `mls-cup` for Vancouver Whitecaps at Inter Miami
  CF under its date 20251206, and for New England Revolution at Vancouver Whitecaps under 20261218 (kickoff 2026-12-19T02:00Z).

### The coverage list

One row per sport and none per league, as read before the run. Football at 22:50:22Z: `in_season`, 232 events in the next 7
days, 1,774 in the next 30, 235 in the last 7.

### Dropped from later steps, by name

No league and no season lacks player numbers, so nothing is dropped whole. By measure:

1. **EFL Cup, both seasons: xG and xA.** Unknown there.
2. **MLS, last season: yellow cards on player rows.** Unknown there from this match; the match's events are the source.
3. **Red cards on player rows, either season.** Not relied on alone: 1 of 4 team red cards was missing from the rows. The plan
   already confirms cards by the match events.
4. **Last season, 9 competitions: "start" by player id.** The sheet has names and no ids (list above).
5. **Last season, every competition but the Conference League: offsides on player rows.** Not one of the plan's measures.

Each comes from one match a season. The plan's own safeguard covers the rest at fill time: a measure that is 0 for every player
in a match is stored as unknown for that match.

### Not shown

- Anything about a whole season. 11 of last season's 3,916 events in these competitions were read, and 11 of this season's.
- That an id can never change hands. 90 shared ids with names, 11 clubs, 0 different.
- That the key has no limit. None was announced and none was met.
- Preseason, in either direction.
- Why player sums and team totals differ by a few passes, tackles, interceptions or clearances, or by up to 0.54 xG.
- The provider's terms on storing and showing its player numbers: the owner's to read before step 3.

### After the run

`scripts/bsd-player-numbers-probe.mjs` has the key-filter fix: self-test 86 of 86 rows, 67 of 67 on-purpose breaks caught, 0
harness errors. It was not run again: the fix changes one label and no number, and a second run would spend 104 more requests on it.

Step 1's done condition is "Done when each answer is saved." Each answer is saved in the two evidence files and read above.
Steps 2 to 9 of the plan stay held.
