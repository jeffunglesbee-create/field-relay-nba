# Session doc 2026-12-11: stop requesting BSD's /momentum/ and /average-positions/ (CC-CMD-2026-12-11-bsd-momentum-capture-dead-request)

**State at close (updated 2026-12-12 01:50Z): BUILT, pushed and DEPLOYED (`deploy.yml` run 48909937036 on `231aea2b`, `success` at 2026-12-12T01:40:37Z). Task 4's read half is NOT DONE.** The done condition's third clause (a captured match whose `stats.json` carries a non-empty `momentum` series, read after the deploy) is unmet: the first read, at 01:44Z, said NOT-MEASURED (0 matches captured since the deploy). The read is armed for 2026-12-12 20:00Z. The section "The one open gate" below records why the deploy waited; it is resolved.

## HEAD progression (field-relay-nba, `main`)

| commit | what |
|---|---|
| `5e2fa39a` | start (the probe artifact commit) |
| `90ca5c11` | `src/index.js`: the `/momentum/` request leaves `runBSDEndgameCapture` and `runBSDClubLeagueEndgameCapture`; `writeWCResult`'s post-final list loses `'momentum'` and `'average-positions'`. The pin (`scripts/check-bsd-club-capture-leagues.mjs`), its harness (`scripts/mutate-bsd-club-capture-leagues.mjs`) and a stale count in a `deploy.yml` comment move with it. |
| `6e4d8382` | `src/context-assembler.js`: the dead `momentum.json` read in `buildBSDHistoryContext` is removed. |
| `653563ef` | the CC-CMD's build record and status. |
| `106092dc` | `docs/absence-collapse-baseline.json` lowered by the one site `6e4d8382` removed (see "My defect"). |

The session branch `ccr-7fa7ff1c-jy4p5q` equals `main` at `106092dc` (`git diff origin/main origin/ccr-7fa7ff1c-jy4p5q` is 0 lines).

## What was measured before the change (Task 0 and the probe block)

- `/momentum/` answers 404 on 9 of 9 finished events (conference, ucl, wc26, europa) and on 4 distinct live events (649552, 649557, 649551 in league 108; 655737 in league 115). `/average-positions/` answers 404 on the same 9 finished events and on 3 live events (649552, 649557, 655737). Artifacts: `outbox/bsd-momentum-probe-20261211T210120Z.json` (run 48874824564) and `-20261211T210355Z.json` (run 48875268488).
- The same events' `/stats/` carries the momentum series: 92 points on 8 of 9 finished events; the ninth (europa 223287) carries none.
- **The sample's limits:** the four live events are in two leagues, and neither league is one of the eleven the club capture maps. No World Cup match was live. "404 live" is measured for those two leagues and inferred for the rest.

## What was verified after the change (artifacts)

- `node scripts/check-bsd-club-capture-leagues.mjs`: `ok 19 assertions` (was 14 at `5e2fa39a`). The guard now also runs the real `runBSDEndgameCapture` (World Cup) against a stub, answers `/momentum/` and `/average-positions/` with the 404 and 53-byte body BSD sends, pins two requests per captured match per tick, and asserts that no request to either endpoint is made in any scenario.
- `node scripts/mutate-bsd-club-capture-leagues.mjs`: `26 of 26 mutations caught; controls ok` (was 20 of 20). The five new mutations each put a dead request back or drop `incidents`; each was run without `--fail-fast` and read to go red on the assertion meant for it, not on a crash.
- `grep -ac "'momentum'" src/index.js` reads 0.
- **Not run by the guard:** `writeWCResult` (it needs D1 and a game row). Its request list is read as text, exactly one such list in the source. A change that keeps that text but alters what is requested would pass.

## My defect, and what it cost

I read `bash scripts/absence-collapse-ratchet.sh | tail -1`, saw `ratchet OK`, and did not read the exit code, which was 1. `6e4d8382` had removed a flagged `|| []` (`const _ents = _mom?.momentum || _mom?.results || _mom?.data || [];`), so the baseline sat one above the real count and the ratchet's own planted collapse passed: `MUTATION NOT CAUGHT`. Deploy run 48878778072 failed at that step (step 56 of 187) after about 30 minutes, and 96 gate steps behind it were skipped.

Fix: `106092dc`, written with the ratchet's own `--write-baseline` command; the diff is that one entry plus the `written` and `heads` metadata (198 flagged, was 199). Read at `106092dc`: `bash scripts/absence-collapse-ratchet.sh` exits 0, and the CI run of Repo guards (48884231048) passes that step.

To avoid a second 40-minute run on the same kind of miss, the 96 skipped steps were run locally from `deploy.yml`'s own `run:` blocks in four throwaway worktrees at `106092dc`: **95 of 96 exit 0; the one red is step 146, "a staged claim names a verifier that exists and runs".** (Parallel runs of the `mutate-*` scripts on one tree were unreliable: they edit tracked files in place, and `mutate-odds-attribution` refuses to run with unstaged changes; the comparison that counts was serial, in separate clean worktrees, and found no difference caused by this change. `mutate-cbbd-proxy` timed out at 400 s on both sides and was not compared; in CI it took 23 minutes in the last good deploy.)

## The one open gate (not this CC-CMD's)

`node scripts/staged-verifier-check.mjs` exits 1: one staged claim names no verifier, the "rank-resolved comparison" bullet in `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md`. It is another session's file; I did not edit it. I messaged that session (2026-12-11 21:2xZ; the message said "~21:40Z", which was wrong by about fifteen minutes). Its reply, read from its transcript, was a question to its own owner: build a verdict (a daily check that `/fifa-rankings/Argentina` answers 200) and add `if: always()` to the document-check steps in `guards.yml`. That is a decision for the claim's owner. Nothing in this CC-CMD weakens or skips that gate.

## What happened after the gate (2026-12-12 01:00Z follow-up)

- The other session shipped its own verifier for the claim (`staged-verifier-check` exit 0 at `231aea2b`; I read the exit code, in a worktree directory named `field-relay-nba` because the ratchet script requires that name). The ratchet exits 0 there.
- `deploy.yml` dispatched on `231aea2b` (no src push had triggered a deploy since the failed one): run 48909937036, `success`, 01:01Z to 01:40Z; every step from the first gate to the last bootstrap step `success`, none skipped. The container restarted mid-wait and the waiting job was lost; the run is GitHub's, so it was read from GitHub afterwards.
- Reader built for the read half: `scripts/bsd-club-capture-read.mjs` (self-test 26 checks, `--mutate` 12 of 12 caught, each read to go red on the check meant for it) and its runner workflow. First run 48914749004 at 01:44Z: 3312 keys, 11 of 11 slugs, **NOT-MEASURED**. `eflcup` holds 0 keys (no Carabao Cup match has been captured yet).

## Task 4 and 5: unblock criteria (Rule 74), as written before the deploy

- **Blocked by:** the staged claim above (the deploy gate step 146 / guards step 13).
- **Unblocked when:** `node scripts/staged-verifier-check.mjs; echo $?` prints 0 at `origin/main`.
- **Then:** dispatch `deploy.yml` (`gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/deploy.yml/dispatches -f ref=main`; `docs/**` pushes do not trigger it); read its conclusion (`success` required, and the "routes this deploy touched still answer" step).
- **Then, on the next match with a mapped club league in its 80-120 minute window after the deploy** (English leagues on Saturday 2026-12-12 are the first likely ones): `GET /bsd/r2/list?prefix=bsd%2F<slug>%2F` lists `stats.json` and `incidents.json` for the match, and `GET /bsd/r2/read?key=bsd/<slug>/<id>/stats.json` carries `momentum` of at least 1 point. R2 objects do not change with this deploy (a 404 was never written), so the read proves the stats capture still works, not that a request disappeared; the request count is pinned by the guard and by nothing else observable.
- **Owner-held, not done:** the sibling `shotmap.json` read in `buildBSDHistoryContext` (nothing writes that key). Recorded in the CC-CMD.

## Integration status (Rule 65)

Relay contract: no served route changed; `/bsd/events/:id/momentum` (derived from `/stats/`) is untouched. Client consumer: none affected. Status: STAGED (code on `main`, not deployed).
