# The player reader: `/v2/gio/player` routed and `actorMemory` filled (2026-12-30)

Owner: "Build the player reader" (yes to: build it in the relay with its check in field-tonight, do not push,
read the coverage at 11:05 UTC on 2026-12-31). Work order: `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`
task 3 (rule 7) with the null-id rules of 6a. Built and held on 2026-12-30 (HEAD before: `29bceea4c`). **Pushed on
2026-12-31 after the coverage reading passed** (section "The coverage reading" below; the owner's "Yes to all, for
all" of 2026-12-30 to the pushes if that reading passed). **Deployed 2026-12-31** (run `52958621887`, green) **and
done condition 3 read at 12:28 UTC: PASS** (section "After a push"). One thing is not as this record said on
2026-12-30: field-tonight shows no note, because its page asks for no soccer match (section "Integration").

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

- The deployed route and notes: READ 2026-12-31 12:28 UTC, PASS (section "After a push").
- Done condition 1 of the work order (lineups at least 95% of incidents per competition, 48 hours after the
  deploy): READ 2026-12-31, held (section "The coverage reading"). On 2026-12-30 this line said the formal
  reading would be taken from 2026-12-31 11:05 UTC.
- The route's response time with notes: up to 96 more stored-file reads for a game with two candidates, and a
  recap writer waits at most 8 seconds for the block. Measured only after a deploy (today, without notes:
  0.85 to 0.89 seconds). MEASURED 2026-12-31 after the deploy, with two notes: 0.71 to 0.96 seconds over five
  requests from this sandbox (`/health` 0.03 to 0.14 the same minute), for the one event read.
- What writers do with a note: READ 2027-01-01, and no real recap prompt carries one (last section, "The first real recap
  prompts after the deploy"). Before that read this line said: no live generation was run. Still so on 2026-12-31: part D of the probe ran the
  relay's own formatter and cap on the deployed answer (both notes are in the block, the block is under its cap),
  and no writer's real prompt was read, because none exists yet: `GET /quality/prompt-records?date=2026-12-31&brief_type=game_recap`
  at 12:36:40Z holds 14 rows, none for a soccer competition, the newest written 06:36:15Z (before the deploy). The
  block itself does reach real EPL recap prompts: the three newest on record (2026-12-30, `cron-game`, events
  `401879187`, `401879189`, `401879194`, read with `full=1`) each carry `[GIO ARCHIVE EDITORIAL BRIEF ...]`, without
  notes, as they were written before the deploy. The first EPL match after it is Leeds United v Everton, 2027-01-01
  20:00Z (`/v2/games?sport=epl`); the read that settles this is that route with `sport=EPL&full=1`, looking for the
  line "Archived player notes:". It shows only if a scorer or a dismissed player has five recorded appearances.
- The notes on field-tonight's public page: read 2026-12-31, not shown (section "Integration").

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

### Read 2026-12-31, after the deploy

**The deploy.** `deploy.yml` run `52958621887` on the pushed head `76d2c558a`, 11:44:41Z to 12:30:07Z, success: job
`deploy` 247 of 247 steps, job `verify` (post-deploy) 19 of 19, none failed and none skipped. `GET /deploy/verify` at
12:31:27Z: `{"ok":true,"expected":"6cf54bf","deployed":"76d2c55","match":false,"deployedAt":"2026-12-31T12:30:01Z","runId":52958621887}`.
`expected` is the newest commit on main: three bot commits (outbox files only, no deploy) landed after the push, so
`match` is false while the deployed code is the pushed head. The contract identity check passed in both repositories
(relay run `52958621826`, jubilant-bassoon run `52958613809`; the contract copy was pushed 3 seconds before the relay
so both saw matching files). `guards.yml` run `52958621850`: success, 126 of 126 steps, none failed and none skipped
(11:44:35Z to 12:36:16Z).

**The probe**, `node outbox/gio-player-reader-live-probe-2026-12-31.mjs` (read-only GETs). It failed before the deploy
(12:01:11Z, exit 1: every starter HTTP 404 and `actorMemory` a list of 0; `outbox/gio-player-reader-live-probe-2026-12-31.before-deploy.out`),
which is its proof that it can fail (Rule 90). After the deploy (`.out` beside it, exit 0):

```
requested 2026-12-31T12:28:40.834Z
A. GET /v2/gio/player?sport=EPL&team=Chelsea&playerId=<id>: the 11 starters of the away side ("Chelsea") in outbox/fixture-bsd-epl-209696-2026-12-27.json
    1629 E. Martínez     HTTP 200 found        matchesRead 14, appearances 11, starts 11, subApps 0, goals 0, bookings 1, dismissals 0; window 2026-09-18 to 2026-12-30 (0.91 s)
     393 M. Gusto        HTTP 200 found        matchesRead 14, appearances 10, starts 4, subApps 6, goals 0, bookings 1, dismissals 0; window 2026-09-18 to 2026-12-30 (0.60 s)
     399 J. Acheampong   HTTP 200 found        matchesRead 14, appearances 13, starts 10, subApps 3, goals 0, bookings 1, dismissals 0; window 2026-09-18 to 2026-12-30 (0.50 s)
     424 M. Lacroix      HTTP 200 found        matchesRead 14, appearances 6, starts 6, subApps 0, goals 0, bookings 1, dismissals 0; window 2026-09-18 to 2026-12-30 (0.37 s)
     907 P. Chavarría    HTTP 200 found        matchesRead 14, appearances 12, starts 11, subApps 1, goals 0, bookings 2, dismissals 0; window 2026-09-18 to 2026-12-30 (0.40 s)
     474 J. Henderson    HTTP 200 found        matchesRead 14, appearances 11, starts 8, subApps 3, goals 2, bookings 2, dismissals 0; window 2026-09-18 to 2026-12-30 (0.82 s)
    1345 M. Caicedo      HTTP 200 found        matchesRead 13, appearances 13, starts 13, subApps 0, goals 3, bookings 4, dismissals 0; window 2026-10-10 to 2026-12-30 (0.38 s)
     395 C. Palmer       HTTP 200 found        matchesRead 14, appearances 14, starts 13, subApps 1, goals 2, bookings 3, dismissals 1; window 2026-09-18 to 2026-12-30 (0.38 s)
     511 M. Rogers       HTTP 200 found        matchesRead 14, appearances 14, starts 14, subApps 0, goals 4, bookings 2, dismissals 0; window 2026-09-18 to 2026-12-30 (0.39 s)
     394 P. Neto         HTTP 200 found        matchesRead 14, appearances 14, starts 13, subApps 1, goals 2, bookings 4, dismissals 0; window 2026-09-18 to 2026-12-30 (0.41 s)
     390 J. Pedro        HTTP 200 found        matchesRead 14, appearances 5, starts 3, subApps 2, goals 6, bookings 0, dismissals 0; window 2026-09-18 to 2026-12-30 (0.40 s)
   starters that answered with a status: 11 of 11; "found" with appearances >= 5: 11 of 11
   asserted starter 395: status "found", schema field.gio.player.v1, appearances 14 >= 5
   its sentence: C. Palmer has been sent off once in recorded EPL appearances for Chelsea since September. Neither their minutes nor their bookings have shifted much in their last five appearances.
B. GET /v2/gio/journalism?sport=EPL&date=2026-12-12&event=EPL_2026-12-12_e401878742
   HTTP 200; game Man City v Chelsea (EPL_2026-12-12_e401878742); actorMemory: 2 note(s); provenance {"archive":"ok","briefs":"ok","r2":"ok"}
   - C. Palmer (Chelsea; goal; 2026-09-18 to 2026-12-12): C. Palmer has been sent off once in recorded EPL appearances for Chelsea since September. Neither their minutes nor their bookings have shifted much in their last five appearances.
   - M. Rogers (Chelsea; goal; 2026-09-18 to 2026-12-12): M. Rogers has started most of their recorded EPL appearances for Chelsea since September. Bookings have come less often in their last five appearances.
C. time from this machine, 5 requests of route B one after another, then 5 of GET /health
   route B: 0.96, 0.76, 0.71, 0.93, 0.76 s (in order; lowest 0.71, middle 0.76, highest 0.96)
   /health: 0.14, 0.03, 0.03, 0.05, 0.05 s (middle 0.05)
   a recap writer waits at most 8 s for this block; highest seen here 0.96 s
D. answer B through this checkout's formatEditorialPromptPacket and editorialBlockWithinCap (what a recap writer's block goes through)
   block: 13 lines, 1557 characters; under the cap: yes; heading "Archived player notes:" on line 10
   in the block : C. Palmer
   in the block : M. Rogers
   | - C. Palmer (Chelsea, 2026-09-18 to 2026-12-12): C. Palmer has been sent off once in recorded EPL appearances for Chelsea since September. Neither their minutes nor their bookings have shifted much in their last five appearances.
   | - M. Rogers (Chelsea, 2026-09-18 to 2026-12-12): M. Rogers has started most of their recorded EPL appearances for Chelsea since September. Bookings have come less often in their last five appearances.
checked 11 of 11 starters of one club and 1 journalism event
RESULT PASS: starter 395 is found with 14 appearances; 2 player note(s) on EPL_2026-12-12_e401878742, 2 of 2 in the writer's block under its cap; route B at most 0.96 s
```

**Other answers of the deployed route**, read 12:29:24Z to 12:29:27Z, each as `CONTRACTS.md` says:

```
HTTP 400 | sport=EPL&team=Chelsea                           | {"ok":false,"error":"missing or invalid query params: sport, team, playerId"}
HTTP 400 | sport=EPL&team=Chelsea&playerId=abc              | {"ok":false,"error":"missing or invalid query params: sport, team, playerId"}
HTTP 404 | sport=NBA&team=Lakers&playerId=1                 | {"schema":"field.gio.player.v1","status":"not_applicable"}
HTTP 200 | sport=EPL&team=Chelsea&playerId=99999999         | {"schema":"field.gio.player.v1","status":"unavailable"}
HTTP 200 | sport=EPL&team=Nowhere%20FC&playerId=395         | {"schema":"field.gio.player.v1","status":"unavailable"}
HTTP 200 | sport=EPL&team=Man%20City&playerId=395           | {"schema":"field.gio.player.v1","status":"unavailable"}
```

Every answer carried `x-field-route: /v2/gio/player` and `x-field-source: d1:ARCHIVE_DB + r2:FIELD_DATA`; the 200s and
the 404 carried `cache-control: public, max-age=300`. Checked: 6 requests, one club. Not read: a `503` (it needs a
Worker without its bindings) and a `500`.

**Seen in the answers, as the contract describes it.** M. Caicedo's run is 13 matches from 2026-10-10 where the other
ten starters' is 14 from 2026-09-18: a run starts at the first match where the player is on the club's sheet. The
windows start a month earlier than on 2026-12-30 (then mid-October): the hourly finalize pass has reached older
matches, as "What will be seen at first" said it would. J. Pedro has 5 appearances now (three in the 2026-12-30 build's
reading, under the limit for a note).

### Manifest (done condition 5 of the work order)

- Commits: `5cdd1e16c` (the reader), merged with main as `2304cf86a`, pushed head `76d2c558a` (2026-12-31 11:44:33Z).
- Deploy run: `52958621887`, success.
- Condition 1 and 2: section "The coverage reading, 2026-12-31 (before the push)" above, both outputs whole.
- Condition 3: `outbox/gio-player-reader-live-probe-2026-12-31.out`, RESULT PASS, and the failing run before the
  deploy beside it.

## Integration (Rule 65)

- Relay contract: `CONTRACTS.md`, sections "GET /v2/gio/journalism" and "GET /v2/gio/player".
- Consumers, as measured on 2026-12-31:
  - **The relay's recap writers.** A note is a line of the editorial block (`formatEditorialPromptPacket`, under
    "Archived player notes:"), held by `scripts/check-gio-editorial-wiring.mjs` and seen on the deployed answer by part
    D of the probe. No real prompt carrying a note has been read.
  - **field-tonight, "Player archive notes"** (`src/DossierView.fs`; four page rows, its commit `699799c`, pushed
    2026-12-31 12:30Z): **no live path.** The page asks `/v2/gio/journalism` only for the seven sports of
    `Gio.relayKey` (NBA, WNBA, NHL, NFL, CFB, CBB, MLB: field-tonight `src/Program.fs`, `wantGioJournalism`, since its
    `fedac34` of 2026-12-27), and notes exist only for soccer. Measured on the public page with
    field-tonight `outbox/player-notes-deployed-probe-2026-12-31.mjs` at 12:29:47Z, after this deploy: for
    `EPL_2026-12-12_e401878742` the Dossier opened ("Man City v Chelsea"), the page made 32 requests to the relay and
    none to `/v2/gio/journalism`, and drew neither the brief nor the notes, while the relay's answer for that match
    held the two notes. The control in the same run (`NBA_2026-12-26_e401910187`) made the request and drew the brief,
    so the probe sees such a request when there is one. Read again at 12:40:43Z, after field-tonight's own deploy
    (its `version.txt` equal to `699799c`): the same, 32 requests and none for the brief. Checked: one soccer match,
    one control, one viewport.
- Status: the route and the notes on `/v2/gio/journalism` are VERIFIED live (condition 3). The page block is STAGED
  (Rule 74). What: the "Player archive notes" block on field-tonight. Blocked by: the page not asking the journalism
  route for a soccer match. Unblocked when: `wantGioJournalism` asks for the soccer competitions this relay holds
  match records for (an owner decision, asked 2026-12-31; not built). Verify: `PW_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium
  node outbox/player-notes-deployed-probe-2026-12-31.mjs` in field-tonight prints `RESULT: PASS` (today it prints
  `RESULT: FAIL (the page made no /v2/gio/journalism request for this match, so it has no notes to draw)`).
- **Corrected here:** on 2026-12-30 this section named field-tonight as the consumer and said nothing of the missing
  ask. That was written from the page's code for the block and its mocked page rows, and the page's request list was
  not read until 2026-12-31.
- No client calls `/v2/gio/player` itself, as on 2026-12-30. Its first planned caller is the player view, step 7 of
  field-laboratory `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`, a plan the owner holds ("Do not start plan",
  2026-12-31).

## Seen on the way, not changed

- `CONTRACTS.md` ("GET /v2/gio/player": "No client calls it: field-tonight reads the same run through `actorMemory[]`
  above") and the comments at `src/gio-r2-depth.js` line 24 and `src/index.js` line 15339 say field-tonight reads the
  run. It can draw it and never asks for it (section "Integration"). Left as they are: the contract sentence is two
  files in two repositories, the comments are a deploy, and the owner's answer on the page's ask decides which way
  the sentence is corrected.
- A drawn match gets the default story shape: `classifyStoryShape` (`src/gio-journalism.js`) has no shape for a level
  score, so Man City 3, Chelsea 3 is served, and handed to a writer, as "Routine hold". The three real EPL recap
  prompts named under "Not verified" all say `Story shape: Routine hold`: one a draw, two whose lead claim calls the
  margin "one of the widest gaps in the EPL archive". If field-tonight starts asking for soccer matches, that label
  becomes the kicker of the brief it prints. Story labels are an open owner decision (asked before this session's
  push); nothing is changed here.

- The served journalism body for Coventry v Chelsea (12-27) has `brief.perClauseNumeralOk: false`: its
  callback sentence quotes an earlier write-up with its date and minute, three numbers. It is not a player note.

## The first real recap prompts after the deploy (read 2027-01-01, 22:55 to 23:01 UTC)

"Not verified" asked what a writer's real prompt carries. Read today: no player note, in any prompt. The cause is the order of
two jobs.

**What was read.** `GET /quality/prompt-records?brief_type=game_recap&date=2027-01-01&limit=200`: 53 rows, 30 of them club
soccer (12 EFL Championship, 9 League One, 8 League Two, 1 EPL), all from `cron-game`. Each of the 30 was read whole
(`game_id=<id>&full=1`), and `GET /v2/gio/journalism` was read for the same 30 matches, one request at a time. Coverage: 30 of
30 club-soccer recap prompts on record for that date. The date's 4 World Cup prompts were not part of this read (that
competition has no player notes). 2026-12-31 holds no soccer recap prompt (49 rows: NBA, NHL, CFB).

| | of 30 |
|---|---|
| prompts with the line "Archived player notes:" | 0 |
| matches for which the route returned a note at 22:56 UTC | 12 (the 12 EFL Championship matches: 8 with two notes, 4 with one) |
| both | 0 |

**Cause: the note waits for the full-time copy, and the recap is written before that copy exists.** `loadSoccerR2Enrichment`
attaches a note only when this match's stored incidents file carries `final` (its own comment: "It waits for this match's
full-time copy"). The hourly finishing pass writes that copy, at the first half-hour mark an hour or more after the match is
over. The recap is written within minutes of full time. Upload times of the day's 12 Championship incidents files (store
listing of 22:37 UTC) beside the prompts' `recorded_at`:

| kick-off group | prompts recorded (UTC) | incidents files last written (UTC) | the file came |
|---|---|---|---|
| 1 match, 12:30 | 14:32:21 | 15:30:18 | 58 minutes after the prompt |
| 10 matches, 15:00 | 17:01:49 to 17:17:02 | 18:30:12 to 18:30:30 | 73 to 89 minutes after |
| 1 match, 17:30 | 19:31:59 | 20:30:17 | 58 minutes after |

An ESPN event is paired with a stored folder by group, not by id: the day's twelve stored folders (`eflchamp`, event ids
214262 to 214273) and the twelve prompts fall into the same three groups of 1, 10 and 1.

**The three suspects named beforehand (the 8-second wait, the size limit, the wiring) do not come into it.** When each of the
12 prompts was built the route had no note to give. For the record: the editorial block is in 29 of the 30 prompts (one League
One prompt has none), 821 to 1,168 characters long, and `formatEditorialPromptPacket` prints the heading whenever the document
holds a note.

**The other 18.** League One and League Two (17 prompts): no stored match files, so no note can exist. Leeds United v Everton
(EPL, event `401879182`, prompt recorded 22:01:30): its incidents file was written at 21:50:33, before the prompt, but that is
the in-play capture from about the 90th minute, and the route says so itself (`analyses.process`: "the stored copy is the
in-play capture from about the 90th minute; the hourly finalize pass has not replaced it"). The finishing pass first asks for
the full-time copy at 23:30 UTC.

**What it means.** As built, a recap written at full time cannot carry a player note: the note's own condition is met about an
hour later. The deployed answer read on 2026-12-31 (section "Read 2026-12-31, after the deploy") was for a match whose
full-time copy was already stored, which is why it showed two notes. A recap written after a finishing pass would carry one;
none exists to read.

**Not changed, and for the owner.** Nothing is changed by this read. The choice is which job moves: the recap waits, the
full-time copy comes sooner, or the note goes to a later text (the next preview, the page) and not the recap. Step 8 of the
player plan (laboratory `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`, "Writing") gives writers player sentences from the
same stored files and meets the same order.

**Not verified.** Any recap written after a finishing pass. The seven EPL matches of 2027-01-02.
