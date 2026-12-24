# CC session — 2026-12-24 — the ESPN-off soccer check never reached the only games in its window

## What happened
- Run 51651771825 of `v2-gio-soccer-live-verify.yml` (dispatched with the owner's yes, "Yes, dispatch it") FAILED: 47 of 49 checks not passed, no GIO read.
- The job committed its result file with `ok: false` (commit 5f6525f96).

## Cause
- The check reads three ET days before today, five BSD-covered leagues, and stopped after 8 slate reads.
- 2026-12-23 and 2026-12-22 had no final game in any of the five (ESPN's scoreboard agrees: 0 events in each). 8 reads end inside 12-22.
- 2026-12-21, never read, had one final in the Premier League (espn:401879202) and one in La Liga (espn:401882765).

## Change
- `scripts/v2-gio-soccer-live-verify.mjs`: the 8-read limit is removed; all three days can be read (at most 15 slate reads). It still stops at three games.
- The self-test case that pinned the limit now pins that a game on the third day is read. Before the change it failed (8 reads against 15).
- `scripts/mutate-v2-gio-soccer-live-verify.mjs`: the mutation that removed the limit now puts it back. 194 of 194 caught.

## Read from the sandbox against the live relay (result file not committed)
- 20 of 49 checks passed: every check that does not need `FIELD_MCP_SECRET`.
- The other 29 are the switched read (ESPN left out) and its refusals. NOT seen here: only the runner holds the secret.
- Coverage: 15 covered slates, 2 GIOs of final games, 5 control slates, 1 control GIO.
- The first GIO read of 401879202 in the failed window reported BSD lineups unavailable; two later reads reported them `ok`.

## Open
- UNBLOCKS WHEN the fix is on `main` and the workflow is dispatched again, before 2026-12-25T05:00Z (after that the window holds no game until the
  2026-12-26 games are in it, i.e. from 2026-12-27 ET). Verify: `jq .ok outbox/v2-gio-soccer-live-verify-latest.json` prints `true`.
- A run whose three days hold no game of the five leagues still fails. That is the check saying it read nothing, not a fault in the relay.

## Second run, with the fix on main (owner: "Yes, push it and run the check again")
- Pushed: b549b0bae (the fix and a merge of two result files other jobs added). Run 51655526005 FAILED: 46 of 49. The three refusals answered as designed.
- Coverage: 15 covered slates, 2 GIOs of final games, 5 control slates, 1 control GIO, 1 switched read (espn:401879202) and 3 refused requests.
- `switched_same_game_as_the_ordinary_read`: the check compared every side field outside its scoreboard list. `competitors.*.statistics` (step 6, 2026-12-24) comes
  from ESPN's summary, so it is a list on the ordinary read and null with ESPN left out. The check was older than the field.
- `switched_city_is_bsds`: the venue group said `bsd: "venue_unavailable"` (the event answered, its venue document did not). The same match gave `London` from BSD in
  run 51241662509 on 2026-12-23, and `src/gio-bsd.js` has no commit since that run's result. One failed read is the evidence; a second run is the test of it.
- `switched_read_exists` follows from the two above.

## Second change
- `SUMMARY_SIDE_FACTS = ['statistics']`: left out of the same-game comparison, and required null with ESPN left out (`no_group_from_espn_summary`).
- The mock relay now serves the statistics. With that alone the self-test failed on `switched_same_game_as_the_ordinary_read`, as the run did; it passes with the change.
- A case serves a team figure with the switch on and must go red. Two mutations added. 196 of 196 caught.
- The switched read itself cannot be run from the sandbox (no secret).

## Third run (owner: "Yes") — passed
- Pushed: ced0798a2. Run 51672804131: `ok: true`, 49 of 49, at 2026-12-24T21:49:44Z.
- Coverage: 15 covered slates, 2 GIOs of final games, 5 control slates, 1 control GIO, 1 switched read (espn:401879202) and 3 refused requests.
- With ESPN left out the venue city was `London`, `citySource: bsd`: the second run's `venue_unavailable` did not recur.
- The open item above is closed.
