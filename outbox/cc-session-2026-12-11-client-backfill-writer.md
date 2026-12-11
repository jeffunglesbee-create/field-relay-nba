# Session 2026-12-11 — the client is a second writer of `drama_peak` (recorded as a held task; nothing built)

**Repo:** field-relay-nba. **Branch:** main. **HEAD before:** `653563ef7`. **Commits:** one, docs only (the CC-CMD, this entry, HANDOFF). No `src/`, no deploy, no D1 write, no client change.
**Why:** the owner asked "Have other sessions dealt with this?" about the soccer retry bound, then answered "Yes" to recording the client writer as a held task in the parent CC-CMD (BUILD-ON-A: added to `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md` as Task 5, not filed as a new CC-CMD).

## What was found (all by reading or by one command, 2026-12-11)

1. No earlier CC-CMD or session bounded the drama-backfill retry. The "failed read stays NULL, retried next run" rule is `docs/CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score.md`; it sets no limit.
2. The `'326` compute-once question is open in the relay's parent CC-CMD, the relay's second CC-CMD, and field-laboratory's `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md` (decision 3). Its origin is `docs/CC-CMD-2026-07-06-drama-peak-immutability-guard.md`. `outbox/counsel-brief-us9421446-2026-12-07.md` (a snapshot, not the live Doc) has no hit for `drama_peak`, write-once, immutab*, compute-once. No counsel reply is recorded.
3. jubilant-bassoon `docs/CC-CMD-2026-07-02-drama-backfill-client.md`, addendum 2026-12-04, Status OPEN: the client's own backfill reads the same queue (D-1 sport routing, D-2 the 20-row cap), and proposes a relay `sport=` filter on `/archive/drama-missing`. The route still takes `limit` only.
4. The client writes. `runDramaBackfillDiscovery` and `_backfillOneDramaGame` (`src/legacy/field.js`) run on every page boot, rebuild a game and POST `/archive/drama` (`WHERE drama_peak IS NULL`, write-once). Soccer goes to `fetchSoccerHistoricalStates(espn_event_id)` with no league (default slug `fifa.world`), counting `scoringPlay`. No tally guard, no penalty-goal filter, no 7-day window.

## Premise tested (Rule 100), and a correction to my own earlier statement

I had told the owner that the client's `fifa.world` read answers 404 for club matches. The addendum measured non-soccer rows, not club matches; the attribution was wrong, and one command refutes the claim: through the relay's `/espn-summary`, La Liga event 401882849 answers HTTP 200 under `fifa.world` (448,764 bytes) and under `esp.1` (444,703 bytes). So the client can read a club match. Whether its `keyEvents` carry `wallclock` and `scoringPlay` is NOT shown (the probe tool truncated the body).

## Realized exposure

`SELECT sport, substr(drama_arc,1,1), COUNT(*) ... GROUP BY sport, 2 ORDER BY 2 DESC` on D1 `field-archive`: no group begins with `{`; the client's arc is an object, the runner's an array of numbers. So no stored row in any sport has the shape the client path writes. Limits: shape, not writer.

## Verified vs not

- **Verified:** the client code path (read), the relay handler's write-once clause (read), the two probe answers (HTTP 200 both), the shape query (no `{` group), `node scripts/cc-cmd-status-check.mjs` passes, the CC-CMD has exactly one Status line.
- **Not verified:** that the client would build states for a club match; that the two readers disagree on any real game; how often a soccer row is in the queue while a client page is open; whether the other sessions in `list_sessions` touched the soccer backfill (their transcripts were not read); the live counsel Doc.

## Held (Rule 74), in the CC-CMD as Task 5

Trigger (owner's wording): a soccer row enters the NULL queue. That cannot be observed afterwards, so the arming evidence is `SELECT sport, COUNT(*) FROM regular_season_games WHERE drama_arc LIKE '{%' GROUP BY sport` returning a soccer sport (no row on 2026-12-11). First step when unblocked is a comparison, not a fix. Whether the trigger as worded is routinely met is NOT measured; flagged for the owner.

## Open for the owner (unchanged)

D4 (the 34, the short-tally class, the 628; Rule 45 and `'326`, counsel); field-tonight decisions 2 and 3; whether to narrow the 7-day bound to guard deferrals only (needs a ledger or a column). Scheduled: the rank-resolved Task 1b re-run, `trig_01XNT88fA63tnBudzdbvPVJP`, 2026-12-12T00:20Z.
