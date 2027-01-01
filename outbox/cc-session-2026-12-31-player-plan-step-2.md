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

## Not shown here

- Anything on a real match. Every row above is a made-up match; the run is the first real reading.
- That the definition's numbers are right. The run puts them beside three other readings and counts agreement; where they
  disagree it says so and does not pick a winner.
- Anything about a whole season: 22 matches, one a competition a season, is a sample and the report says so on its third line.
- The laboratory's reader (`PlayerRun.fs`) taking the relay reader's unnamed-player rules: that is the laboratory's half of step
  2 and is recorded there.
- The provider's terms. Not read by me, and no verdict offered (Rule 45).

## Unchanged

Every route, binding, cron, secret and stored row. `src/` in full, including `src/shot-figures.js` and `src/gio-r2-depth.js`.
