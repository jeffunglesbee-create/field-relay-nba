# Session 2026-12-12 — the rank-resolved comparison of stored soccer arcs (Task 1b, the held rank line)

**Scope:** `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md`, Task 1b, the line that waited on the rank route. Read-only against D1 and the relay. Nothing was reset, overwritten or written to D1, and neither D3 nor D4 is decided here.
**Trigger:** `trig_01XNT88fA63tnBudzdbvPVJP`, set up on the owner's "Yes" for Task 1b ("automate follow-ups"), fired 2026-12-12T00:20:22Z.
**Branch:** `main`.

## Result (answer first)

1. **The rank route answers.** `GET /fifa-rankings/Argentina` returned HTTP 200 `{"ok":true,"rank":2,"points":1970.37,"team":"Argentina","source":"live"}` at 2026-12-12T00:20Z (read through `probe_relay_route`). The cap that blocked 2026-12-11 has cleared, and the table is cached again (the same route answers `"source":"kv"` a few minutes later).
2. **The probe ran complete.** `probe-soccer-keyevents-coverage.yml`, default arms B1,B2,B3, run 48905033701, success, committed `outbox/soccer-keyevents-coverage-20261212T002052Z.{json,log}` (`90a838678`). Coverage as the probe prints it: B1 34 of 34 rows, B2 139 of 139, B3 74 of 74 (247 of 247; 8 of the 247 are World Cup rows). `storedArc.rankCanary.status` is 200 (rank 2). `grep -c INCOMPLETE` on the log prints 0.
3. **Rows with a rank for both sides: B1 0, B2 4, B3 3.** B1 0 is expected (club rows; the table is FIFA's national ranking). The trigger expected B2 5 and B3 3; **B2 is 4, not 5**: Belgium v Iran (event 760451) has ranks `{home: 8, away: null}`. Cause, read from source and probed: `/fifa-rankings/Iran` answers 404 `team not found in rankings` (tableSize 211) while `/fifa-rankings/IR%20Iran` answers 200 rank 22, and `FIFA_NAME_ALIASES` in `src/index.js` (line 12699) has three entries (Cape Verde, South Korea, Ivory Coast) and none for Iran. The 2026-07-05 session doc (`outbox/cc-upset-model-v2-2026-07-05.md`) recorded the same 404 for Bosnia-Herzegovina, Iran and United States. Probed today: Bosnia-Herzegovina 200 (rank 61), Iran 404, United States 404, USA 404. The other 45 names were not re-probed.
4. **The 8 World Cup rows by class** (computed from the committed JSON by script): both readers 5 (all B2), pre-fix reader only 1 (B3, France v Spain 760514), neither reader 2 (B3, Spain v Cape Verde 760428 and Czechia v Mexico 760467).
5. **The prediction that could fail, failed.** The trigger predicted Spain v Cape Verde's rank gap at 65 to 73 places (the range where `round(-3.49 + 0.123 × gap)` is exactly 5, checked by running the formula for gaps 0 to 120: 5 holds for 65 to 73 only). Today's ranks are Spain 1 and Cape Verde 64, a gap of **63**, bonus 4. The reconstruction is 74 (70 + 4) under the current and the pre-fix reader alike; the stored peak is 75 (70 + 5). Every one of the 19 stored states is exactly 1 above the reconstruction (stored 57 ... 75, reconstructed 56 ... 74).
6. **What is and is not established about the +5.**
   - **Not reproduced by today's table.** The formula with today's ranks gives 4. The rule that preceded the formula (`rankGap >= 30 && diff <= 1` gives `floor(gap/10)`, commit `6f2c108dd`, 2026-07-05) gives 6 at gap 63, so the older rule is not the cause either (computed, not run against D1).
   - **Two committed records point the same way** (Rule 72: inherited claims, not re-verified except where marked): `outbox/cc-upset-model-v2-2026-07-05.md` lists this game as "Spain vs Cape Verde | gap 65 | 0-0 | drama before 76, after 75 | bonus 6 to 5", and `docs/CC-CMD-2026-07-04-fifa-rankings-relay.md` records Cape Verde at rank 67 (1371.11 points) on 2026-07-04. Today's table has Cape Verde at rank 64 (1402.97 points, probed 2026-12-12). Gap 65 gives exactly 5 and matches the stored 75. So the table moved between the scoring and today, and the stored value is what the 2026-07-05 table gives.
   - **Not tested:** that explanation. The 2026-07-05 table is not in hand, and Spain's rank then (2, by 67 minus 65) was not read from anywhere. Other causes not excluded: the stored arc was written by a writer other than the runner (the client's `_backfillOneDramaGame` is a second writer, Task 5 of the parent CC-CMD), or with a table that held other values for reasons I have not read.
   - **Czechia v Mexico** (stored 52, reconstruction 53, ranks 48 and 10, gap 38, bonus 1) goes the other way: the stored arc equals the no-rank arc exactly (52 = 52 at every state with a goal difference of 0 or 1). That fits a stored gap of 32 or fewer, or no ranks at all when it was stored. No committed record names this game's gap, so neither is tested.
7. **The row of arm S, France v Spain (760514):** ranks 3 and 1 (gap 2, bonus 0). Stored peak 52, current reader's peak 52, pre-fix reader's peak 52. The stored arc has 19 states and equals the pre-fix reader's arc; the current reader's arc has 20 states and first differs at state 5 (`52 52 52 52 52 37 ...` against the stored `52 ... 52 37`). So for this row the stored `drama_peak` agrees with what the fixed reader would write and the stored `drama_arc` does not. Whether that is a goal the fixed reader counts is not read from this artifact.
8. **What this does to the comparison.** A reconstruction of a World Cup row uses today's rank table, and the stored arcs used the table of the day they were written, so for World Cup rows an exact match cannot be required, and a difference of 1 in the peak is what a table that moved produces. It does not show a reader difference. The three World Cup rows that differ do so by 1 (Spain v Cape Verde, Czechia v Mexico) or in the arc only (France v Spain).

## Verified, with the artifact

| claim | artifact |
|---|---|
| route answers 200 for Argentina | `probe_relay_route /fifa-rankings/Argentina` output above (2026-12-12T00:20Z) |
| probe complete, no INCOMPLETE | run 48905033701 success; `grep -c INCOMPLETE outbox/soccer-keyevents-coverage-20261212T002052Z.log` prints 0 |
| coverage 247 of 247 | log lines `arm B1 ... 34 of 34`, `B2 ... 139 of 139`, `B3 ... 74 of 74` |
| rows with both ranks 0 / 4 / 3 | log lines 72, 75, 78 |
| Iran is the B2 shortfall | JSON row 760451 `ranks {"home":8,"away":null}`; `/fifa-rankings/Iran` 404, `/fifa-rankings/IR%20Iran` 200 rank 22 |
| classes 5 / 1 / 2 | a node script over `rows` in the JSON, run 2026-12-12 |
| gap 63, bonus 4; gap 65 to 73, bonus 5; gap 0 to 32, bonus 0 | `node -e` over the formula of `scripts/drama-backfill.mjs` line 140 |

## Not verified (and why)

- The cause of the +5 (above). Needs the table as it was on 2026-07-05; it is not in this repository.
- Why Czechia v Mexico holds no bonus.
- Whether the other 45 team names resolve (only Iran, United States, USA and Bosnia-Herzegovina were probed, Cape Verde and Argentina through the canary).
- The next scheduled read of the verifier (`staged-verification.yml`, `0 6 * * *`, 06:00Z today) was not awaited; the `fifa_rankings_resolve` claim stays live until it reads PASS.
- No D1 row was read or written in this session; every row is from the committed JSON.

## What changed in the repository

- `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md`: Status sentence, the STAGED bullet's tail (tag unchanged, so `fifa_rankings_resolve` still binds), a new section "Result of the rank-resolved re-run (2026-12-12)", and **Task 6** (the rank route misses Iran and United States; unblocked; not built here, see below).
- `HANDOFF.md`: one entry naming this document.
- This document.

## Why Task 6 is filed and not built in this session

The assigned step was to record the comparison. A change to `FIFA_NAME_ALIASES` is a change to a live route with consumers (the drama backfill, the client's `fetchTeamRank`), it deploys the Worker, and the United States entry cannot be written from what has been read: `USA` and `United States` both answer 404 and the table's own name for the team is not known. The probe-first step is in the task. Done condition and verify commands are in the CC-CMD (Rule 74, 89).

## Manifest (Rule 87.5)

- Probe run: 48905033701 (`probe-soccer-keyevents-coverage.yml`, relay `main`), result commit `90a838678`.
- This session's docs commit: the commit that adds this file (`git log -1 --format=%H -- outbox/cc-session-2026-12-12-rank-resolved-arc-comparison.md`).
- Done-condition probe output: rank canary status 200 (rank 2); `INCOMPLETE` count 0; rows with both ranks B1 0, B2 4, B3 3; World Cup classes 5 / 1 / 2.
- Genuine residual: the +5 on 760428 is explained by a committed record, not tested; Task 6 is filed.
