# Session 2026-12-05: the soccer player crosscheck tested nothing and said success

Spec: plan item 4 of the 2026-12-05 plan (the `season` argument of `scripts/soccer-player-crosscheck.js`, flagged in `outbox/cc-session-2026-12-05-bsd-conference-league-id.md`). BUILD-ON-A: `docs/CC-CMD-2026-07-02-soccer-player-crosscheck.md` is the CC-CMD that built it; its Status carries no ruling or hold, and it expected "untestable" for most of the 2026-27 domestic season in July (the season had not started). That reason no longer holds.

## Probes, 2026-12-05 (before any change)

| premise | command | result |
|---|---|---|
| `season: '2026'` is a valid BSD `season_id` | `GET /bsd/events/season?league_id=L&season=2026` through `probe_relay_route`, L = 1, 7, 18, 83 | `{"count":0,...,"results":[]}` for all four |
| BSD's real season ids are other numbers | same route, `league_id=83&season=1606` | `count` 366, `season_id` 1606, matchday 6 fixtures; (Champions 1112 and Europa 1269 from the 2026-12-05 Conference session) |
| the script says so when it tests nothing | dispatch run 47552212886 on `main`, its job log | `Processing wc26` tested (7 candidates, 2 unmatched); the other **10 of 10** competitions printed `Untestable: No finished BSD events found for bsdLeagueId=N season=2026`; the run **concluded success**; nothing printed "tested 1 of 11" |

So the script's reason text ("no finished events") covered two different facts: no finished event exists, and the query matched nothing. The first is legitimate off-season; the second is a broken query. It also could not be told apart from a pass.

## What changed (`scripts/soccer-player-crosscheck.js` only)

- The `season` column is gone from `COMPETITIONS`, and `findFinishedBsdEvent` asks for one day at a time, newest first, through `/bsd/events/by-date` (the route forwards `date_from = date_to`), for up to 10 days, and stops at the first finished event. Nothing in it names a year or a BSD season number, so it cannot rot at a season change.
- An untestable competition now says what was read: `N event(s) read, F of 10 day reads failed`. A failed day read is counted and said, no longer folded into "none found".
- The run prints `Tested: X of 11 competitions` and writes `coverage {attempted, tested, untestable}` into `outbox/soccer-player-crosscheck.json` (Rule 91). The exit code is unchanged: off-season, 0 tested is a legitimate answer, and the CC-CMD expects it.

Not changed: the wc26 path, `crossCheck`, the name rule, the ESPN fetches, the workflow.

## Checks run before the push

- `node --check scripts/soccer-player-crosscheck.js`: ok.
- `JB_CHECKOUT=/home/user/jubilant-bassoon bash scripts/absence-collapse-ratchet.sh`: its own mutation caught, then `ratchet OK: no op in field-relay-nba rose above ... docs/absence-collapse-baseline.json` (325 flagged). Run because a script-only push does not deploy, so the deploy gate would otherwise first see this file at the next `src/` push (the shape of `d33d90c`).
- Not run locally: the lookup itself. The sandbox cannot reach the relay's `*.workers.dev` host, so its test is the runner dispatch below.

## Done condition (artifact)

A dispatch of `soccer-player-crosscheck.yml` on `main` after this commit whose job log prints `Tested: N of 11 competitions`, and in which every non-wc26 line is either `Finished event found: <id>` or an untestable reason with `N event(s) read`. Pass: at least one competition other than wc26 reaches `Finished event found`, and no league that played in the window reads 0 events. Result below.

## Result, 2026-12-05 (artifact: the job log of run 47552657063, conclusion success)

Run 47552657063, `soccer-player-crosscheck.yml` dispatched on `main` at the commit that carries this fix (`feb3fef`). Read from the job log (the Actions artifact blob is not downloadable from the sandbox, so the JSON itself was not read):

| | before (run 47552212886, `20e124c`) | after (run 47552657063, `feb3fef`) |
|---|---|---|
| `Tested: X of 11 competitions` | no such line; wc26 only, in effect 1 of 11 | **11 of 11** |
| non-wc26 competitions at `Finished event found` | 0 of 10 | **10 of 10** (epl 209664, mls 656545, ucl 601132, europa 601314, conference 601414, eflchamp 214198, laliga 215662, seriea 210188, bundesliga 213771, ligue1 210552) |
| `Untestable` | 10 | **0** |
| `Candidates` / `Unmatched` | 7 / 2 (wc26 only) | **26 / 39** |
| `ESPN data gaps` | not printed | 0 competitions affected |

The pass condition above holds: 10 of 10 non-wc26 competitions reached a finished event, and none printed an untestable reason. Each competition read 29 to 32 BSD players from `average_positions` and 536 to 1202 ESPN athletes, so both sides of the comparison were populated.

## What this does not show

- **The 26 candidates and 39 unmatched were not reviewed.** `docs/CC-CMD-2026-07-02-soccer-player-crosscheck.md` Task 4 asks for that review (especially `collision_risk`). The log carries counts only; reading the entries needs the JSON, which the artifact download does not give this sandbox. The unblock is a step that prints `outbox/soccer-player-crosscheck.json` into the job log; it is recorded on the CC-CMD as its open task, not done here.
- **One finished event per competition.** The script takes the newest finished event in the 10-day window and tests that one match; 11 of 11 is 11 matches, not 11 squads. A rare-name gap that this match does not exercise stays invisible.
- **The lookback window is a choice, not a measurement.** 10 days was enough for all ten competitions on 2026-12-05 (the 2026-27 domestic seasons are in progress). It is not measured against a mid-summer window, where the old "untestable" reason is legitimate again and is now printed as such, with the read counts.
- **Premise check (Rule 100):** the claim that `season_id=2026` was the cause rests on four 0-count probes plus 10 of 10 hits after removing it; it was not tested by re-running the old query against a correct season id for the same league on a runner.
