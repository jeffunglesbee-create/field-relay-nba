# Session 2026-12-12 (night): Task 5 option (b), "runner's protections": the client's soccer path has the tally guard and the 7-day window; deployed and read

Rule 67 entry for the relay's side of the owner's choice on Task 5 of `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`. This is a new file; it does not
overwrite `cc-session-2026-12-12-client-soccer-reader-comparison-relay.md`. The relay's code did not change. The client edit is in jubilant-bassoon
(`outbox/cc-session-2026-12-12-client-soccer-protections.md` there); the proof is built in field-laboratory (LAB-FIRST-A;
`outbox/cc-session-2026-12-12-client-soccer-protections-lab.md` there).

## Manifest

| what | value |
|---|---|
| owner's words | "runner's protections" (option (b): the client's soccer path gets the runner's protections; it does not stop scoring soccer) |
| client code commit | jubilant-bassoon `52a50568b` (`src/legacy/field.js` +28/-2; `smoke.js` DRAMA-BACKFILL-004; SW `2026-12-12a` to `2026-12-12b`) |
| client docs commit | jubilant-bassoon `60f559787` (CC-CMD addendum, session doc, HANDOFF part 17) |
| client deploy | deploy-gate run 49012831195 `success`; confirm step: `live site confirmed serving 2026-12-12b (attempt 1)` |
| lab commits | `043da558` (library, 51 fixtures, 38 breaks, served-page check, workflow step), `038f1abd` (outbox results), `631d830e` (the workflow's evidence commit) |
| comparison run | 49013881361 `success`, client `main` at `d72cc911`, relay classifier from `4b0eddf30` |
| relay docs commit | the commit that carries this entry |

## Done conditions, read

1. **D1, `SELECT sport, COUNT(*) FROM regular_season_games WHERE drama_arc LIKE '{%' GROUP BY sport`:** no row in any sport. Read after the deploy and again at the close
   of the session (7,647 rows read). The same query returned no row on 2026-12-11, so it cannot tell before from after. The laboratory's doc records 7,648 rows for an earlier
   read of a slightly different query (it also asked for MIN and MAX); the one-row difference is not reconciled.
2. **A committed artifact shows the client's soccer branch refusing a game whose rebuilt final differs from the stored one:** field-laboratory
   `outbox/client-soccer-reader-selftest-20261212.log` (client `52a50568b`, provenance in the header): 51 of 51 fixtures (W2 to W11 are the refusals), 38 of 38 breaks caught
   (38 applied). Before the change 18 of those 51 fixtures fail (sandbox run, not committed as a log).

## Run 49013881361, as printed

- Served page 2,100,798 bytes at SW `2026-12-12b`: `checked 5 of 5 guard tokens; 5 found exactly once`, PASS.
- `checked 2325 of 2325 scored soccer finals; read 2325, read failed 0`; class `{"agree":2325}`; the client as it calls the reader: refused 0, would write 2325, 0 differ.
- 449 games carry a `Penalty - Scored` event; 0 of those events lack ESPN's `scoringPlay` flag, so the client needs no penalty filter of its own (limit: exact type text only).
- `PASS: checked 2325 of 2325; the client would write a differing final for 0 of 2325 read games (refused 0).`

## What it does not show (Rule 100)

- `refused 0` means nothing differed to refuse. The refusals are shown by fixtures and the committed self-test log, not by real data.
- The key-event span is uncapped by the runner's protections too: La Liga event 401882849 builds 17,397 states (final agrees, guard lets it through), UECL 757986 builds 273. Peak and
  POST acceptance not measured. A cap is the owner's.
- No write by the client was observed. It writes only when a visitor's browser runs the discovery loop; which rows that loop receives is D-1 and D-2 of jubilant-bassoon's 2026-12-04 addendum, still open.
- The window leaves 451 non-MLB NULL rows older than 7 days (MLS 424, WNBA 16, La Liga 6, IPL 2, EFL Trophy 2, PGA Tour 1) to neither writer, by the code of the two windows for soccer; D4, the owner's.

## A premise I had stated, now changed (read at the close)

The CC-CMD recorded "soccer 0" for NULL finals since 2026-12-05. That was true when read. Re-read (D1, `drama_peak IS NULL AND home_score IS NOT NULL AND date >= '2026-12-05'`, by sport): **soccer 45**,
all dated 2026-12-12 (EFL League Two 12, League One 11, Championship 10, Bundesliga 4, EPL 3, La Liga 2, Serie A 2, Ligue 1 1), NHL 3 and NBA 1 (2026-12-11), golf 1. Soccer finals do land NULL and wait for a
scheduled run (`drama-backfill.yml`, cron `0 */2 * * *`). Not measured: the wait, and whether the runner or a browser scores them first.

**Rule 74, STAGED: the read of who scored them.**
- *What:* whether any of the 45 was scored by the client path rather than the runner.
- *Blocked by:* the runner's next scheduled runs; nothing else.
- *Unblocked when:* those rows carry a non-NULL `drama_peak`.
- *Verify:* `SELECT sport, substr(drama_arc,1,1) AS shape, COUNT(*) FROM regular_season_games WHERE date = '2026-12-12' AND drama_peak IS NOT NULL AND sport IN ('EFL League Two','EFL League One','EFL Championship','Bundesliga','EPL','La Liga','Serie A','Ligue 1') GROUP BY sport, shape`.
  `[` is the runner's arc, `{` the client's. A `{` row is not a violation after this change (the client's write is guarded); it would show the client reached a row first.

## Integration state (Rule 65)

- **Relay contract:** unchanged. `POST /archive/drama` and `/archive/drama-by-id` still write `WHERE drama_peak IS NULL`.
- **Client consumer:** `_backfillOneDramaGame` and `fetchSoccerHistoricalStates` at `52a50568b`. VERIFIED: deployed, served bytes carry the guard. UNTESTED on real data: a refusal.
- **Known mismatch:** none new. Open: span cap, D4, D-1/D-2.

## Process

Every commit to `main`, no branch, no PR. No skip directive on this commit. Nothing was written to or reset in D1 (reads only). D4 and the other owner-gated items are untouched.
