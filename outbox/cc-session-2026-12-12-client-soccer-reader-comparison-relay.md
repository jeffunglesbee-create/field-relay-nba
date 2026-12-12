# Session 2026-12-12 (evening): Task 5's read-only comparison is built and read, and the closed verify gap

Rule 67 entry for the relay's side of Task 5 of `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`. This is a new file; it does not
overwrite `cc-session-2026-12-12-rank-route-names.md`. The relay's code did not change: the comparison is built in field-laboratory (LAB-FIRST-A), whose
own entry is `outbox/cc-session-2026-12-12-client-soccer-reader-comparison-lab.md` there.

## Manifest

| what | value |
|---|---|
| lab commits | `e3ae6cfa` (library, 17-break self-test, probe, workflow, `verify.yml` job), `11ec16fb` (key-event wallclock span; 18 of 18 breaks) |
| lab evidence commits | `b49296cb` (run 1), `39d3a3d2` (run 2), each by the workflow's own commit step |
| comparison runs | 49000221675 (`20261212T165345Z`, client `e8c989d4`, relay `9cc0ea65`), 49000967462 (`20261212T170122Z`); both `success` |
| lab `verify.yml` job `client-soccer-reader` | `success` on `e3ae6cfa` and on `11ec16fb` |
| relay docs commit | the commit that carries this entry |

## Done condition, read from the artifact

Run 49000221675: `checked 2325 of 2325 scored soccer finals; read 2325, read failed 0`; class `{"agree":2325}`; **0 differ**; no INCOMPLETE line.
Run 49000967462: `checked 2325 of 2325; read 2324, read failed 1` (`EFL League Two event 401881350: HTTP 403 X-RELAY-Error espn-summary-403`); 0 differ.
The CC-CMD's condition for the fix is a count above 0. It is not met, so Task 5's fix stays HELD, and the owner's choice between its two options is still
the owner's. The result and its limits are in the CC-CMD under "Result of the Task 5 comparison".

## What the 0 does not show

The comparison measures the client's reader on today's ESPN summary against the stored final. A game the runner's guard deferred is not in the stored
population, and soccer NULL finals were 0 when read, so a thin or partial summary at the moment the client first meets a NULL row cannot be reconstructed from
this. Not measured: how long a soccer final waits NULL before the runner scores it.

## A finding the run added

2 of 2,325 games build more than 100 states (median 31): La Liga event 401882849 builds 17,397 (wallclocks `2026-10-10T12:02:23Z` to
`2026-12-09T20:34:58Z`), UECL event 757986 builds 273 (`2025-10-23T16:45:54Z` to `2025-10-24T14:51:44Z`). The final agrees in both. Not measured: the peak the
client's scorer gives an arc that long, and whether the POST of one is accepted. It is recorded in the CC-CMD as an input to the owner's choice, not acted on.

## The verify gap of run 48976203053, closed

Earlier this day the `verify` job of deploy run 48976203053 got HTTP 401 at step 8 with `RELAY_GH_PAT` and nine steps behind it did not run. After the owner
replaced the secret, `pat-identity-probe.yml` run 48998912194 read HTTP 200, classic token, scopes `repo, workflow`, expiry 2027-06-12, verdict
DIFFERENT-PROFILE; `rerun-failed-jobs` on 48976203053 (attempt 2) concluded `success` with the verify job 19 of 19 steps and steps 8 to 17 (rule registry,
completion field list, went-to-OT, soccer label contract, `/pl/fixtures`, record-streak, label canonicaliser, queue partition, ET-day, Commit results) all `success`.
The rank-route commit `7d4217dde` has therefore now passed every verify step.

## Not verified, and what would verify it

- The comparison on a NULL soccer row: nothing to read until the queue holds one; a NULL row at the client's first listing is the case the 0 cannot reach.
- The lab's main `verify` job on `11ec16fb` was still running when this entry was written. Read afterwards from that commit's check runs: `verify` `success`, with `client-soccer-reader`, `drama-backfill`, `patent-watch`, `push-lands`, `claim-sweep`, `browser-gate`, `guards` and `weather-availability` all `success` (on `e3ae6cfa` its `verify` was `cancelled`, superseded by the next push, and is not counted).
