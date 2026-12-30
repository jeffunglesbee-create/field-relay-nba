# The player reader: `/v2/gio/player` routed and `actorMemory` filled (2026-12-30)

Owner: "Build the player reader" (yes to: build it in the relay with its check in field-tonight, do not push,
read the coverage at 11:05 UTC on 2026-12-31). Work order: `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`
task 3 (rule 7) with the null-id rules of 6a. **Nothing is pushed or deployed.** HEAD before: `29bceea4c`.

## Built

- `src/gio-r2-depth.js`, `src/index.js`, `src/route-provenance.js`: `GET /v2/gio/player` is routed; the
  journalism route attaches up to two player notes (`actorMemory`) for a finished soccer match: the sent off
  first, then the scorers.
- Null ids (rule 6a, 1 to 3), on the three real matches in `outbox/fixture-bsd-null-id-cases-2026-12-30.json`.
- Only full-time copies of the match events (`final: 'true'`), only the club's own side, only from the first
  match where the player is on the club's sheet, and never a match after the game the note is for.
- `src/context-assembler.js`: the writer's block leaves player notes out, last first, before it would pass the
  540 tokens at which the whole block is dropped, and logs it.
- `CONTRACTS.md` (same bytes in jubilant-bassoon).

## The sentences

The held-back wording could be false (a yellow-card ban counted against a sending-off, "roughly half" when it
was more, "without a discipline flare-up" after a dismissal) and spoke of "the archive". Each sentence now says
one counted thing with at most one number and no word about the archive. A name with a digit ("Ligue 1",
"Iberia 1999") is left out of the sentence. Booked is any card, as in the laboratory's `PlayerRun.fs`. A
suspension is now counted: the old match for "suspend" never matched the provider's "..._suspension".

## Verified

- `scripts/check-gio-r2-depth.mjs`: 25 sync + 4 async rows; 39 of 39 deliberate breaks caught.
- `scripts/check-gio-editorial-wiring.mjs`: 9 of 9 rows (W9 new: size limit); 45 of 45 breaks caught.
- Real records (read-only): the reader over 17 Chelsea EPL matches saved from `/bsd/r2/read`, rows from D1.
  31 players, 18 with a note, 11 under 5 appearances, 2 unreadable; no sentence with two numbers. C. Palmer,
  E. Emegha, L. Colwill and M. Gusto recounted from the raw files by separate code: every count equal.
- Writer block today, 10 real soccer finals: 225 to 314 tokens (limit 540).
- Local run of the script commands of `deploy.yml` and `guards.yml` (457): 447 passed. Of the other 10: five
  mutation harnesses refuse uncommitted edits (all five passed on a committed copy); the absence ratchet needs
  the folder's real name (passed in it); three `--live` checks need `RELAY_SHARED_SECRET`, not held here, so
  they are first run by CI; `distribute-relay-secret.sh`, a courier step that should not be in a local run,
  was started once and stopped at its own first guard (no token), so nothing was sent.
- Done condition 2 of the work order, run early: `outbox/gio-lineups-r2-vs-incidents-probe-2026-12-30.mjs`
  reads the 40 sheets from R2: PASS, 37 exact and the same 3 named null-id gaps. The reader's new rules leave 9
  player lines unreadable in those three (2 before): the two unnamed players and 7 home bench players of
  laliga/215680, where a substitution does not say who came on.

## Not verified

- The deployed route and notes: not pushed.
- Done condition 1 of the work order (lineups at least 95% of incidents per competition, 48 hours after the
  deploy): formal reading from 2026-12-31 11:05 UTC (reminder set). The order puts this reader after it.
- The route's response time with notes: up to 96 more stored-file reads for a game with two candidates, and a
  recap writer waits at most 8 seconds for the block. Measured only after a deploy (today, without notes:
  0.85 to 0.89 seconds).
- What writers do with a note: no live generation was run.

## What will be seen at first

- On 2026-12-30 matches up to at least 2026-10-10 are still the in-play copies (read from the live
  `analyses.process` of four EPL games, 08-24 to 10-10), so counts start in mid-October and grow as the hourly
  finalize pass (ten matches a run) reaches older ones.
- Under five appearances in that window there is no note (J. Pedro, three goals on 12-27: three appearances).

## After a push: the work order's done condition 3

```
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio/player?sport=EPL&team=Chelsea&playerId=<id of a Chelsea starter in outbox/fixture-bsd-epl-209696-2026-12-27.json>"
  # status "found", counts.appearances >= 5
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio/journalism?sport=EPL&date=2026-12-12&event=EPL_2026-12-12_e401878742"
  # actorMemory non-empty
```

## Integration (Rule 65)

- Relay contract: `CONTRACTS.md`, sections "GET /v2/gio/journalism" and "GET /v2/gio/player".
- Consumer: field-tonight `src/DossierView.fs`, "Player archive notes"; four page rows added there
  (`outbox/cc-session-2026-12-30-player-notes.md`).
- Status: STAGED until pushed. No client calls `/v2/gio/player` itself.

## Seen on the way, not changed

- The served journalism body for Coventry v Chelsea (12-27) has `brief.perClauseNumeralOk: false`: its
  callback sentence quotes an earlier write-up with its date and minute, three numbers. It is not a player note.
