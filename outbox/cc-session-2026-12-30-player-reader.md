# The player reader: `/v2/gio/player` routed and `actorMemory` filled (2026-12-30)

Owner: "Build the player reader" (yes to: build it in the relay with its check in field-tonight, do not push,
read the coverage at 11:05 UTC on 2026-12-31). Work order: `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`
task 3 (rule 7) with the null-id rules of 6a. Built and held on 2026-12-30 (HEAD before: `29bceea4c`). **Pushed on
2026-12-31 after the coverage reading passed** (section "The coverage reading" below; the owner's "Yes to all, for
all" of 2026-12-30 to the pushes if that reading passed). The deploy and condition 3 are added when read.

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

- The deployed route and notes: read after the deploy of the 2026-12-31 push (condition 3 below).
- Done condition 1 of the work order (lineups at least 95% of incidents per competition, 48 hours after the
  deploy): READ 2026-12-31, held (section "The coverage reading"). On 2026-12-30 this line said the formal
  reading would be taken from 2026-12-31 11:05 UTC.
- The route's response time with notes: up to 96 more stored-file reads for a game with two candidates, and a
  recap writer waits at most 8 seconds for the block. Measured only after a deploy (today, without notes:
  0.85 to 0.89 seconds).
- What writers do with a note: no live generation was run.

## The coverage reading, 2026-12-31 (before the push)

Both commands are read-only and ask only the relay's own stored-file routes. The lane was deployed at
2026-12-29T11:04:57Z, so the first was started 48 hours and 1 minute after it.

Done condition 1, started 2026-12-31T11:06:10Z, exit 0:

```
$ node outbox/bsd-lineups-lane-live-probe-2026-12-29.mjs 2026-12-29T11:04:57Z
listed 8972 keys in 12 pages (every page followed to truncated=false)
  bundesliga   incidents  125  lineups  125  100.0%
  conference   incidents   36  lineups   36  100.0%
  eflchamp     incidents  288  lineups  288  100.0%
  eflcup       incidents    4  lineups    4  100.0%
  epl          incidents  179  lineups  179  100.0%
  europa       incidents  180  lineups  180  100.0%
  laliga       incidents  172  lineups  172  100.0%
  ligue1       incidents  126  lineups  126  100.0%
  mls          incidents  316  lineups  316  100.0%
  seriea       incidents  160  lineups  160  100.0%
  ucl          incidents  171  lineups  171  100.0%
  wc26         incidents   49  lineups   49  100.0%
checked 12 of 12 prefixes holding incidents.json; 0 below 95%
matches with incidents.json and no lineups.json: 0 of 1806 (0 older than 2 hours)
lineups.json written after 2026-12-29T11:04:57Z: 32 of 1806  e.g. bundesliga/213731@11:30:12 bundesliga/213734@11:30:10 eflchamp/214250@01:30:16 eflchamp/214251@01:30:17 eflchamp/214252@01:30:19
RESULT PASS: coverage held on 12 prefixes; written-since-deploy 32; missing-and-old 0
```

Against the reading of 2026-12-29 (`outbox/bsd-lineups-lane-live-probe-2026-12-29.out`): 22 more matches hold
`incidents.json` (1,806 against 1,784) and 22 more `lineups.json` were written after the deploy (32 against 10).
Which writer wrote them was not read: the probe counts a sheet uploaded after the deploy as the lane's on its own
stated premise, and the runner's schedule had not been retired (task 4).

Done condition 2, started 2026-12-31T11:06:14Z, exit 0 (the same 40 matches as 2026-12-30, same result):

```
$ node outbox/gio-lineups-r2-vs-incidents-probe-2026-12-30.mjs
checked 40 of 40 sampled matches (5 newest finalized per league, 8 leagues)
stored sheets read: 40 of 40; lineup_status confirmed on 40; updated_at by day: {"2026-12-29":40}
player lines unreadable: 9; matches where every conservation check holds exactly: 37 of 40; matches with a named BSD id gap: 3; unexplained: 0
BSD id gaps:
  eflchamp/214241: N. Boot is on the sheet with id null [cameOn 9/9, goals 3/3]
  laliga/215680: substitution at 87': incoming  (id null) is not on the sheet by id [cameOn 10/11, goals 3/3]
  laliga/215687: A. L. Molina is on the sheet with id null; substitution at 90': incoming A. L. Molina (id 244974) is not on the sheet by id [cameOn 9/10, goals 4/4]
RESULT PASS: 40 of 40 stored lineups agree with their match's incidents (3 of them with a named id gap on BSD's side)
```

Coverage: condition 1 reads every key under `bsd/` (12 pages) and all 12 competitions that hold match events;
condition 2 reads 40 sampled matches, not every stored sheet.

## The merged tree, checked before the push (2026-12-31)

`origin/main` had moved 41 commits since the reader was built (among them the route `GET /nba/live/shots`), so it
was merged in (`2304cf86a`, no rebase): `HANDOFF.md` keeps both sides' entries, the "Last synced" line of
`CONTRACTS.md` names both syncs, and `src/route-provenance.js` was regenerated by its script (200 routes).

- `scripts/check-gio-r2-depth.mjs`: 25 sync + 4 async rows; 39 of 39 breaks caught.
  `scripts/check-gio-editorial-wiring.mjs`: 9 of 9 rows; 45 of 45 breaks caught.
- Local run of the script commands of `deploy.yml` before its deploy step and of `guards.yml`, in four scratch
  copies of the merged commit: 249 distinct commands, 247 passed. Of the other two:
  `mutate-afl-journalism-context.mjs` stopped when the scratch disk filled (`ENOSPC`) and caught 103 of 103 once
  space was freed; `check-archive-date-keying.mjs` needs `RELAY_SHARED_SECRET`, not held here (its self-test passed
  15 of 15), so its live read is first run by CI.
- Not run here: the 47 commands at or after the deploy step, the post-deploy job included (they act on the deployed
  Worker), and the 3 KV bootstrap commands.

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
- Status: STAGED until the deploy of the 2026-12-31 push is read (condition 3). No client calls `/v2/gio/player` itself.

## Seen on the way, not changed

- The served journalism body for Coventry v Chelsea (12-27) has `brief.perClauseNumeralOk: false`: its
  callback sentence quotes an earlier write-up with its date and minute, three numbers. It is not a player note.
