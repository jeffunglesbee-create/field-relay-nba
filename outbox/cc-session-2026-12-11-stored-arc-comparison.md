# Session 2026-12-11: Task 1b — the stored arcs against the reconstruction

Rule 67 session doc. Task 1b of `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md`, built on the owner's "Yes" to
"say 'yes' and I'll build it". Read-only: `/d1/execute` SELECTs and ESPN reads on a runner, no D1 write, no reset, no `src/` change,
no deploy. The tally-guard work that preceded it is `outbox/cc-session-2026-12-11-soccer-goal-tally-fix.md` (a separate file).

## HEAD progression (field-relay-nba, branch main)

`a0e1fd355` (docs of Task 2) → `cc2a83a1d` (the comparison) → `c836575d6` (canary gate), then the result commit of probe run 48832941759
(`7fb2494c2`), then the docs commit that carries this file.

| commit | what | files |
|---|---|---|
| `cc2a83a1d` ci | the probe stores each row's `drama_peak` and `drama_arc` and compares the stored arc with the arc the reader now and the reader before the goal-tally fix (`2c60efb16`, fetched by SHA, refused unless it lacks the clause the fix added) reconstruct; arm S = the B3 rows an earlier artifact found `short`; 9 new self-test breaks; workflow input `arms` | `scripts/probe-soccer-keyevents-coverage.mjs`, `scripts/soccer-keyevents-coverage-lib.mjs`, `scripts/check-soccer-keyevents-coverage.mjs`, `.github/workflows/probe-soccer-keyevents-coverage.yml` |
| `c836575d6` ci | rank lookups run only while the canary (`GET /fifa-rankings/Argentina`) answers; with the route down the probe makes one rank call, says `RANK LOOKUP UNAVAILABLE`, and ends INCOMPLETE | `scripts/probe-soccer-keyevents-coverage.mjs` |

## Verified (artifact for each)

| claim | artifact |
|---|---|
| the comparison can fail | `node scripts/check-soccer-keyevents-coverage.mjs --self-test`: `OK: 8 fixtures, 17 breaks`, every break red; a no-op break I wrote first (a comment appended to a slice) was removed because it changed nothing |
| the runner script itself can fail | run end to end against a local stand-in relay: unbroken copy PASS; four breaks of its own logic (the pre-fix flag, the pre-fix source, the ranks, the arm S filter) each turned an expected-class assertion red; route down: 1 rank call, exit 2; route up: 17 rank calls, exit 0 |
| the result | run 48832941759 on `cc2a83a1d`, `outbox/soccer-keyevents-coverage-20261211T170856Z.{json,log}`. Coverage in the probe's own output: B1 34 of 34, B2 139 of 139, B3 74 of 74 (the `rowid % 30 = 0` sample), arm S 15 of 15. All 247 rows read and agree with their stored final. Class counts are in the table of the CC-CMD's "Result of Task 1b" and were re-derived from the committed JSON before this commit (see the corrections below) |

## What it found

1. All 15 of the B3 rows the first measurement found `short` hold the arc of the short tally (the reader before the fix), none the fixed
   reader's. The class is every scored soccer game with a converted penalty; on the sample 15 of 74 (a sample rate, no interval).
2. B2 holds as the control: 139 of 139 hold the arc both readers build.
3. Two stored arcs match neither reader and both are prefixes of the reconstruction's goal list (B1 UEL event 401915584, B3 MLS event 761892):
   a goal ESPN carries today was missing when the arc was stored. This is measured evidence for D3's early-read question (1 of 34 in B1,
   1 of 74 in B3, 0 of 139 in B2 where a stored 0-0 cannot show it), not a rate. Why the list was short then is not established.
4. A third (B3 World Cup Spain v Cape Verde, event 760428) is the 0-0 series plus 5 at every state; that is a rank bonus's shape, not confirmed.

## Mistakes in this session

- **The probe kept looking ranks up after its canary failed.** First run 48832941759 ended INCOMPLETE (exit 2): the canary answered HTTP 502.
  The route's body, read afterwards through the relay, says `upstream 429 ... Daily request cap reached (100 requests/day)`. The code went on to
  ask once per team name. Fixed in `c836575d6` and shown against the stand-in. Whether any of those calls reached the vendor, and what spent the
  cap before the canary asked, is not known from here.
- **Four details of the first draft of the result were written from memory and wrong against the artifact**, and were corrected before commit by
  reading the committed JSON: the stoppage-time decomposition of the MLS row's 21st state (not in the artifact; removed), the rank-gap threshold
  ("about 28", which is the source comment; the arithmetic gives 0 up to a gap of 32), the number of club competitions (13, not 14; the 14 names include the
  World Cup), and a sentence on what the guard would do with the MLS row (reworded to what the comparison does).
- An earlier misread of the committed JSON of Task 2 (a filter on a field written rows lack) is described in the Task 2 session doc.

## Not verified, and what would verify it (Rule 74)

- **The rank-resolved comparison.** STAGED. Blocked by the vendor's daily cap behind `/fifa-rankings`. Unblocked when
  `curl -s -o /dev/null -w '%{http_code}' https://field-relay-nba.jeffunglesbee.workers.dev/fifa-rankings/Argentina` prints 200 (the reset was about 00:00 UTC
  from the `retry_after` of 24592 s read on 2026-12-11). Verify: re-dispatch `probe-soccer-keyevents-coverage.yml` (default `arms` B1,B2,B3), read arm B3's
  `rows with a rank for both sides N` with N above 0 and no `INCOMPLETE` line; the World Cup rows (B2 5, B3 3) are then compared with their ranks. Prediction that can
  fail: Spain v Cape Verde's rank gap is 65 to 73 places (that gap gives a bonus of exactly 5); if not, the +5 has another cause.
- **Clubs have no rank** (premise, not tested; needs the route up).
- **Any live scheduled-run write or `[disagree]` line**, as in the Task 2 session doc.

## For the owner (not touched, Rule 69)

- **The `/fifa-rankings` cap.** While the table is absent from KV, the backfill's `getFifaRanking` gets a non-OK answer and returns null for every team, so a
  national-team game scored in that state gets no rank bonus; every call to the route is a vendor request. Who or what spent the 100 requests is unknown.
- **D3 and D4 stay yours.** Task 1b's rows are inputs to them: the 15 and the wider class (D4), the two missing-goal instances (D3). Nothing was reset or written.
- Pre-existing reds, unchanged by this work: Repo guards steps (anchored citations, the `bsd-momentum-probe.mjs` `|| []` site, CC-CMD status 332 against 331) and
  `check-doc-citations` at 11 bare against 9.
