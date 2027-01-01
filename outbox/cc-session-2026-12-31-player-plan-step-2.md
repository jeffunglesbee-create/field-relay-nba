# Player plan step 2 (relay side): the carried definition, and the run that compares it on real matches

Date: 2026-12-31, continued past midnight UTC into 2027-01-01. Scope: two files carried from field-laboratory, one read-only
comparison script with its on-purpose breaks, one dispatch-only workflow, one step in `guards.yml`. Nothing ships from it: no
route, no D1 write, no R2 write, no deploy, and nothing under `src/` is changed. HEAD when the probe block was read: relay
`d15e90f37`.

## Why

Owner, 2026-12-31: "Start step 2, store last season's start as unknown".

Step 2, in the plan's words (field-laboratory `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`): "One definition for each
player measure, built in the laboratory, used by the relay. About 2 hours. Minutes, start, position, shot, on target, xG, goal,
assist, pass, tackle, interception, duel, card. Shot reading stays in the relay's `shot-figures.js`, already the one place for
it. Unrecorded is "unknown", never 0. A player with no id is never matched by name. The laboratory's `PlayerRun.fs` takes the
reader's unnamed-player rules. Safeguard: a measure that is 0 for every player in one match is stored as unknown for that match
(goals and cards excepted, the match events confirm those). Done when laboratory and relay give the same numbers on real matches,
and each rule fails a test when broken on purpose."

My reading, mine and not the owner's words:

- "Start step 2" is the yes for step 2 alone: its build, its pushes to the laboratory's and the relay's main, and one read-only
  runner run for its done condition (no relay route serves the provider's per-player rows, so real matches can only be read on a
  runner). A relay production deploy is not assumed covered, and none is needed: nothing under `src/` changes.
- "store last season's start as unknown" is followed as written: start is stored unknown for every match of last season, in all
  11 competitions, including the two (conference, eflcup) whose sampled last-season sheets carried ids in step 1. In the
  definition this is the caller's flag `startUnknownByRuling`.
- Steps 3 to 9 of the plan stay held.

## What this repository gets

| file | what it is |
|---|---|
| `scripts/player-measures.mjs` | The one definition of the 13 measures, carried from the laboratory byte for byte (sha256 `48a4eb3a23d4…0a2b45`). Pure: no import, no network, no clock, no file. The laboratory's copy is the source; this one is a copy and is never edited here. |
| `scripts/check-player-measures.mjs` | The laboratory's test of it, also byte for byte (sha256 `9f87071c4476…18f6a1`): 36 rows on made-up matches. |
| `scripts/player-measures-real-matches.mjs` | The comparison run. Reads step 1's 22 matches from the provider on a runner and puts the definition beside the relay's own reader (`parsePlayerMatchLine`), the relay's shot module (`countShotmap`) and the provider's own per-player and team figures. 59 self-test rows on a made-up provider. |
| `scripts/mutate-player-measures-real-matches.mjs` | 90 on-purpose breaks of the comparison script, in this repository's house form (anchor found exactly once, positive control first, a crash proves nothing). |
| `.github/workflows/player-measures-real-matches.yml` | Dispatch only. Checks out the laboratory beside the relay, runs the three self-checks, then the live run, then commits the two evidence files. |
| `.github/workflows/guards.yml` | One step added: the carried test (`check-player-measures.mjs --self-test`). |

The carried copy lives in `scripts/` for this step because a push under `src/` starts a production deploy and step 2 has none.
Where the Worker imports the definition from is step 3's decision, as a move and not a second copy.

## Work orders read first (BUILD-ON-A)

- The plan itself: step 2's text above; "Every push, runner run and database change needs your yes"; reviews and relay deploys
  are listed at steps 3, 6, 7 and 8 only.
- `docs/CC-CMD-2026-10-19-guards-only-src-readers.md`, Status PARTIAL: it counts the `guards.yml` steps whose scripts read
  `src/`, because `guards.yml` does not run on a push that touches only `src/`. The step added here runs the carried test alone,
  and that test and the definition read nothing under `src/`, so it is not a new entry on that census (its own rule, run over the
  new step, lists no reader). The comparison script does import `src/shot-figures.js` and `src/gio-r2-depth.js`; its self-test
  and its 90 breaks therefore run in its own dispatch-only workflow and are not in `guards.yml`. That leaves a known gap, stated
  here and not papered over: a later change to those two `src/` files is not re-tested against the comparison script until the
  workflow is dispatched again.
- Searched by content, not by title: `docs/` here and in the laboratory for `minutes_played`, `player-stats`, `player_stats`,
  `measuresOfMatch`, "player measure", `average_positions` and "per-player row". Seventeen relay documents match; the six about
  the provider's soccer data were opened (`CC-CMD-2026-07-02-soccer-player-crosscheck.md`, `CC-CMD-2026-07-02-goalscorer-xg.md`,
  `CC-CMD-2026-10-10-bsd-fields-already-arriving.md`, `CC-CMD-2026-10-10-bsd-measure-before-building.md`,
  `CC-CMD-2026-10-10-bsd-predicted-lineups.md`, `CC-CMD-2026-12-27-bsd-lineups-capture.md`). None defines a set of per-player
  measures or covers this comparison, so nothing here is a second filing. The one still in progress is the lineups capture, which
  writes team sheets to R2 for the player-run reader; it is not touched: this run reads the provider on a runner and writes
  nothing to R2.

## The definition, as the laboratory wrote it

One source for each measure, and a reason in words whenever a value is unknown:

- minutes, assists, passes, tackles, interceptions, duels won and lost: the provider's per-player row.
- goals, yellow and red cards: the match events, by player id (own goals are nobody's goal; a manager's card is nobody's card).
- shots, shots on target, xG: the match's shot list, read with the relay's own shot rules (`countsAsShot`, `isOnTarget` from
  `src/shot-figures.js`, handed in by the caller). The definition holds no shot rule of its own, and `src/shot-figures.js` is
  not changed.
- position: the provider's position list, by id.
- start: the team sheet, by id; unknown for all of last season by the owner's ruling.
- A player with no id is never matched by name. A value the source does not carry is unknown, never 0.
- Safeguard: a measure that is 0 for every player in the match is stored unknown for that match (goals and cards excepted).

## What the run asks, and what fails it

For each of step 1's 22 matches (11 competitions, this season and last; the list is read from the committed evidence
`outbox/bsd-player-numbers-20261231T224927Z.json`), four provider reads: the per-player rows, the match statistics (team totals,
position list, shot list), the team sheets and the match events. 22 × 4 + 1 negative control = 89 requests; the script refuses
to go past 96.

It records, as counts only:

1. Both copies of the definition: the sha256 of the two files in both repositories, and whether the laboratory's module and the
   relay's give the same numbers on every match read.
2. The definition beside the relay's reader, player by player: start, goals, booked, sent off as same, different or unknown
   here; minutes as same, 1 apart, 2 to 5 apart or further, with the largest gap; and each reason the reader refused a player.
3. The shot module's count over the shot list beside the player's row (`total_shots`, `shots_on_target`, `expected_goals`) and
   beside the team totals.
4. The position list's letter beside the team sheet's.
5. The match events by kind: goals by type, goals naming no scorer, cards by type and to managers, substitutions without ids,
   whether the record has a full-time mark, whether a shootout is marked.
6. How many values came out unknown, by measure and by reason, and how often the safeguard fired.

The run fails when: `--lab` is missing; the two copies differ in bytes; they give different numbers on any match; the list is not
22 long; the definition refuses a match; fewer matches are read than listed; the negative control carries rows; or the provider
refuses (401, 402, 403, 429). A 404 for one part of one match is a finding, not a failure: the part is handed to the definition
as missing and the report lists it. Any other non-200 is an unread match and fails the run. The JSON is written before the
report is drawn, so a report that throws still leaves the evidence.

Committed by a run: counts, per-side totals of one match, reason words, event ids and club names already public in step 1's
evidence. No player id, no player name and no player's number (self-test row F3 holds that). The provider's terms on storing and
showing its player numbers are the owner's to read before step 3.

## Premises, and the one command that would refute each (Rule 100)

None of these is reported as a finding. Each is a question the run answers; the column says where it stood when this was written.

| premise the design rests on | what would refute it | state at 2027-01-01T00:01Z |
|---|---|---|
| The row's `minutes_played` is the minutes the relay's reader derives from the sheet and the events | the run's minutes table (same, 1 apart, 2 to 5 apart, further) | not run yet |
| The shot module's count over the shot list, per player, equals the row's `total_shots` and `shots_on_target`, and per side equals the team totals | the run's shot table | not run yet |
| Last season's matches have a shot list with player ids and xG | the run's shot-list counts for the 11 last-season matches | not run yet. If they do not, shots, on target and xG come out unknown for last season under this definition while the rows carry them; that is a ruling for the owner before step 4, not something decided here |
| The position list's letter equals the team sheet's | the run's position table | not run yet |
| An unused substitute's row says 0 minutes (or carries none) | the run's row-minutes counts | not run yet |
| The safeguard fires rarely on a real match | the run's safeguard count | not run yet |
| Both copies give the same numbers | the run imports both and compares every match | same bytes measured here (sha256 above); same numbers on 2 of 2 made-up matches |

## Checked here, before any push

- `sha256sum` of the two carried files against the laboratory's working copies: identical, both pairs.
- `node scripts/check-player-measures.mjs --self-test` in this repository: 36/36 checks passed.
- `node scripts/player-measures-real-matches.mjs --self-test`: 59 of 59 rows passed.
- `node scripts/mutate-player-measures-real-matches.mjs` (2026-12-31T23:48Z): positive control passes, `90 mutations: 90 caught`,
  no mutant file left behind.
- The report drawn once on the made-up provider with the laboratory's real copy compared: same bytes yes, same numbers in 2 of
  2 matches, no failure.
- Workflow guards on the new workflow and the new step, each exit 0: `workflow-yaml-check.mjs`, `check-push-lands.mjs` (0
  defects; its self-test 17/17), `check-workflow-timeouts.mjs`, `check-workflow-if-eval.mjs`, `check-relay-secret-gates.mjs`,
  `check-probe-commit-retry.sh` (54/54), `check-doc-checks-always-run.py` (all 123 guards run steps carry `always()`), the
  banned-provider guard (0 hits), `check-no-literal-secret-writes.mjs`.

## Defects found in my own work before any provider request

1. Self-test row R3 was red on the first run (46 of 47). Cause: the made-up match's rows said 90 minutes for players its own
   substitutions took off at 29 and 61. Fix: the rows agree with the substitutions, and R3 tests the minutes buckets on an
   explicit variant.
2. Two of 90 breaks were not caught on the harness's first run (88 caught, exit 1). "The match is handed over as not finished"
   crashed the self-test before any named row failed, which proves nothing; row D0 now asserts what the definition is handed.
   "Players' cards are counted as managers'" was not caught because one player's card and one manager's card count the same
   either way; row E3 now uses three cards with one manager's.
3. Six weaknesses found by reading the script before it ran anywhere: a 404 on one part failed the whole match; the report threw
   when no match of a season decoded its events; one bad match sank the run; the JSON was written after the report; the byte
   comparison hashed decoded text and not raw bytes; the season totals summed event ids and HTTP statuses. Each is fixed and has
   a self-test row and a break.
4. The `guards.yml` step first ran three commands (the carried test, the comparison's self-test, its breaks). The last two read
   `src/`, which would have added a twelfth entry to the open work order's census. Narrowed to the carried test alone.

## The run (2027-01-01)

Pushed and run on the owner's words at the top of this note, by my reading of them: this step's pushes and one read-only
runner run for its done condition. The three commits reached main at 01:11:27Z (`9274b0779`); the laboratory's two files had
reached its main at 01:11:06Z (`b41118b7`). The first dispatch, seconds after the push, answered 404 because the new workflow
was not registered yet. The second, at 01:11:54Z, started run `53067354328`. It ended green at 01:13:03Z and committed
`outbox/player-measures-real-matches-20270101T011211Z.json` and `.txt` (`724ec6494`). Every line of the `.txt` was read.

COVERAGE, in the run's words: "read 22 of 22 matches (step 1's list), 911 player lines; 89 of 96 calls; statuses
{"200":88,"404":1}". The 404 is the negative control (0 rows). No part of a match answered 404 and no refusal status was
met. It is a sample: one finished match of this season and one of last in each of 11 competitions.

The two copies, in the run's words: "same bytes yes (sha256 48a4eb3a23d4); same numbers in 22 of 22 matches read". The
second follows from the first. The run's use is the comparison with the other readings:

| premise (from the table above) | what the run showed |
|---|---|
| The row's minutes are the reader's minutes | Not for every player. Where the reader answered (492 players): same 438, 1 apart 19, 2 to 5 apart 28, further 7; largest gap 7 this season and 15 last. The row has more for 42 and the reader for 12. One match's rows run to 94; the reader stops at 90 |
| The shot module's count equals the row's, and the side's equals the team's | Per side: shots and on target equal the team's in 22 of 22. Per player: shots the same for 909 of 911 (the 2 are in the MLS match of this season), on target for 911 of 911 |
| Last season's matches have a shot list with player ids and xG | Yes, in 11 of 11: 340 entries, 322 counted by the shot module (the 18 it leaves out are 1 in the MLS match and 17 in the EFL Cup match), and all 322 name a player, a side and an xG value. No ruling is needed for this |
| The position list's letter equals the team sheet's | Not for every player: same 345, different 56 (this season's 46: 22 list M and sheet F, 9 list D and sheet M, 8 list F and sheet M, 7 list M and sheet D). The list has none for 231 of 911 (118 this season against 117 rows with 0 minutes; 113 last against 113). Last season 372 cannot be found on the sheet by id |
| An unused substitute's row says 0 minutes or carries none | Rows with 0 minutes: 117 this season, 113 last. Rows with none: 0. Rows with a part minute: 0 |
| The safeguard fires rarely | In 3 of 22 matches, all on assists and all last season (Europa event 2320, Serie A event 1279, Bundesliga event 1613) |
| Both copies give the same numbers | 22 of 22 |

Also in the run:

- xG per player beside the row: within 0.005 for 205, within 0.05 for 52, further for 32 (7 this season, largest 0.158; 25
  last, largest 0.446). The row carries none for 542, and the EFL Cup's 80 players are unknown because the provider says
  those matches have no expected goals.
- The relay's reader answered 450 of 457 players this season (7 refused in the La Liga match: "a substitution on their side
  does not say who came on") and 42 of 454 last season (366 "its record does not reach full time", 27 and 19 for players
  without an id). Where it answered, start as the sheet gives it, goals, booked and sent off are the same for all 492.
- Last season the full-time mark is in 2 of 11 matches' events, 372 of 454 sheet entries have no id, and of 99
  substitutions 72 carry no id for the player coming on and 72 none for the player going off (this season: 1 and 0
  of 99). Start is unknown for all 454 by the ruling; the sheet itself would give it for 82.
- No goal, card or counted shot names no player, no row lacks an id, and no id has two rows, in any of the 22.

A premise the run did not test was tried afterwards with no new request (Rule 100): that the match events are complete
enough for goals and cards where the full-time mark is missing. This run's event counts were set beside the rows' sums and
the team totals in step 1's evidence (`outbox/bsd-player-numbers-20261231T224927Z.json`), match by match:

| | same in | the exception |
|---|---|---|
| goals, events (regular and penalty) beside the rows' sum | 22 of 22 | none |
| yellow cards shown to players, events beside the team totals | 22 of 22 | none. The rows equal them in 21: MLS last season's rows say 0 for every player (item 2 of step 1's dropped list) |
| red cards, events beside the team totals | 21 of 22 | the EPL match of last season (event 237) |

In that EPL match the team totals have one red card for the away side, and neither the player rows nor the match events
carry it: the events list 5 yellow cards and no red. Step 1 recorded the red as missing on the rows and expected the events
to have it. They do not. Which source is right is not known here. Under the definition that player is stored with no red
card. These are match totals; goals and cards were not compared with the rows player by player, because the run commits no
player's numbers. My first tally of this printed every match as different, because it added up a nested object wrongly. The
figures above were read from the printed values.

For the owner, before steps 3 and 4. None is decided here:

1. Minutes have two sources that differ (the first row of the table). **Ruled 2027-01-01 UTC** (owner: "Provider's row
   please"): the table stores the provider's row. The definition already reads it, so nothing changes in this repository.
   Nothing was ruled about `parsePlayerMatchLine`'s own working of minutes. Recorded in the plan as decision 6
   (field-laboratory `f69c93bd`).
2. Last season's events miss a red card the team totals have (the EPL match).
3. Position from the list differs from the sheet's for 56 of 401 players.
4. The safeguard stores a certain 0 as unknown in a goalless match: one of its three matches had no goal, two had one.
5. The reader reads 1 of 11 last-season matches, which the plan's step 4 already expects.

They are written into the plan's step 2 result in field-laboratory (`722b23f5`), with the laboratory's half: its reader now
makes this reader's four refusals for players without an id, and the two readers agree on 5,715 of 5,715 lines (4,035 on 28
real matches, 1,680 on 12 altered ones).

Found while comparing the two readers, in this repository's `src/` and not changed (step 2 does not touch `src/`): on a
constructed input, a player substituted off at 60 and shown a red card at 80 is given 80 minutes by `parsePlayerMatchLine`,
because the time he left is read from the dismissal before the substitution. No real capture holds such a player. It is
listed with six other constructed inputs in the laboratory's session note for this step, and is the owner's to rule on.

## Not shown here

- (True when this list was first written; the run is recorded under "The run" above.) Anything on a real match. Every row above is a made-up match; the run is the first real reading.
- That the definition's numbers are right. The run puts them beside three other readings and counts agreement; where they
  disagree it says so and does not pick a winner.
- Anything about a whole season: 22 matches, one a competition a season, is a sample and the report says so on its third line.
- The laboratory's reader (`PlayerRun.fs`) taking the relay reader's unnamed-player rules: that is the laboratory's half of step
  2 and is recorded there.
- The provider's terms. Not read by me, and no verdict offered (Rule 45).

## Unchanged

Every route, binding, cron, secret and stored row. `src/` in full, including `src/shot-figures.js` and `src/gio-r2-depth.js`.
