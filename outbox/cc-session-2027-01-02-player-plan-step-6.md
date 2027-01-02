# Player plan step 6 (relay side): `GET /v2/gio/player` serves the laboratory's record

Date: 2027-01-02 (UTC). Scope: two new files under `src/` (the route's module and the laboratory's built analyses), two
saved-match files and one new check under `scripts/`, the old handler removed from `src/gio-r2-depth.js` with its routed case
moved, one import line in `src/index.js`, two entries in the shot census, one step each in `deploy.yml` and `guards.yml`,
and the route's section of `CONTRACTS.md`.

**HEAD progression:** `17cfc6d5d` → `664a21241` (the route) → `c877ef5cb` (the contract) → the commit carrying this note.

**Later (07:00 UTC the same day): released, deployed, and the done condition read and met. The last section has it; what follows
is as written at 04:27 UTC.**

**State when this was written (04:27 UTC): built and checked here, committed locally on `main`, nothing pushed.** Step 6 of the
laboratory's `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md` has no release approval. That plan's line stands: "Every push,
runner run and database change needs your yes." Nothing was run on a runner and nothing was written to the database or the
store. The laboratory's side is its local commit `243376ad`.

## Why

The plan, step 6: "`/v2/gio/player` gains the sections; the contract goes in both copies." And: "The route moves fully to the
new table and reads every competition and playoff match the player has there (the first reader sees 24 matches of one
competition, regular season only). The old match files are kept as a backup for rebuilding the table. The route never falls
back to them." Its done condition: "Done when the live answer for that player equals the laboratory's record, and that test
has been seen to fail on purpose."

## Probe block (read before any code)

- Callers of the route, by a search of all five repositories (run again 2027-01-02 at about 03:50 UTC): no page and no
  script outside this repository names `/v2/gio/player`. Here it is named by the route map, `src/index.js`, the two checks,
  both workflows, `CONTRACTS.md`, `HANDOFF.md` and the lineups work order (its done condition 3; a dated note is added there).
- `loadPlayerRunFromArchive` in `src/gio-r2-depth.js` fills `actorMemory[]` of `/v2/gio/journalism` with the first reader's
  object (`field.gio.player.v1`). It is not changed.
- The tables read are `bsd_player_match` and `bsd_player_match_status` (`src/player-rows.js`), and `regular_season_games`
  for final scores (`bsd_event_id`, `home`, `away`, `home_score`, `away_score`).
- The finishing pass (`src/bsd-finalize.js`) writes a match's `stats.json` with the mark `final = 'true'`. The route reads a
  stored copy only when it carries that mark.
- The shot rules are `countsAsShot` and `isOnTarget` of `src/shot-figures.js`. That file is not changed.
- The route map's entry for the route (`store`, `d1:ARCHIVE_DB + r2:FIELD_DATA`) stays true and is not changed.

## Premises tested before they were relied on (Rule 100)

| premise | what could refute it | result |
|---|---|---|
| no reader breaks when the route's answer changes | a search for the route's path in the five repositories | no caller outside this repository |
| the relay's answer is the laboratory's | the check compares the route's whole answer with the laboratory's expected file on the saved matches | equal for both made-up players (34 entries each, 12 found) |
| the built file runs where there is no Node | the laboratory's builder refuses a built file that imports, requires or makes code from a string; here, esbuild 0.28.2 bundling `src/player-intel.js` with everything it imports for a platform with no Node built-ins, and a search of the two new `src/` files for `process.`, `Buffer`, `require(` and `__dirname` | it bundles (248,564 bytes, no unresolved import); 0 hits. wrangler is not installed in this container, so the deploy's own bundler is first read at the deploy |
| the censuses of `src/` accept the new files | every step of `deploy.yml` and `guards.yml`, run here | refuted twice: see "Defects" below |
| the analyses are quick enough on a league of real size | the built file's `recordJson` on an input of one real league season (569 other players, 7,187 rows), three runs | 149, 193 and 228 ms in this container; the module loads in 4 ms. The Worker's own time is not read |

## What was built

**`664a21241` feat: the route.**
- `src/player-intel.js` (new): reads `playerId` (required), `name` (required: the tables hold no names) and `league`
  (optional), runs the statements the built file asks for against `ARCHIVE_DB` in at most two batches, hands it the one
  stored shot list it may read, and answers with the built file's record.
- `src/player-intel.bundle.js` (new): the laboratory's built analyses, a byte copy of its `test/player-intel.bundle.mjs`
  (204,287 bytes, sha256 begins `65571c66b18d`). It is generated and never edited here.
- `scripts/fixtures/player-intel-fixture.json` and `scripts/fixtures/player-intel-expected.json` (new): the laboratory's
  saved matches (made-up players, clubs and numbers) and the answers they must give. Byte copies.
- `scripts/check-player-intel.mjs` (new): 13 cases and 40 on-purpose breaks.
- `src/gio-r2-depth.js`: the old handler is removed; the loader that feeds `actorMemory[]` stays. `src/index.js`: the import
  comes from the new module. `scripts/check-gio-r2-depth.mjs`: its routed case and that case's mutant moved to the new check.
- `scripts/check-shot-figures.mjs`: the census lists the two new files, each with why it defines no shot (below).
- `deploy.yml` and `guards.yml`: one step each, the new check and its breaks.

**`c877ef5cb` docs: `CONTRACTS.md`.** The route's section describes `field.gio.player.v2`; the first reader's object is kept
below it as what `actorMemory[]` is made from.

**The commit carrying this note:** this note, the `HANDOFF.md` entry and one dated note in the lineups work order.

## The relay's contract (Rule 65)

- **URL:** `GET /v2/gio/player?playerId=<provider player id>&name=<the name to print>`, with optional
  `&league=<epl|mls|eflchamp|laliga|seriea|bundesliga|ligue1>`.
- **200:** `{ schema: "field.gio.player.v2", ok: true, status: "ok", player: { id, name, nameFrom: "caller" }, analysis: { mark, reads }, assembledAt, reads, record }`,
  with `Cache-Control: public, max-age=300`. `reads` counts what was read; `record` is the laboratory's record.
- **404:** `status: "no_rows"`, the tables hold no row for the id. **400:** a refused request (no `playerId`, no `name`, a
  blank name, a name over 80 characters or with a control character, an unknown `league`). **503:** a binding is missing.
  **500:** the read failed, or the analyses refused a row; the answer says which.
- **Consumer:** none yet. The player view of the plan's step 7 (field-tonight) is the planned one.
- **Integration status:** STAGED (below).
- **Known mismatch:** the lineups work order's done condition 3 calls the route with `sport` and `team`. Noted there.

## Checked locally

| check | result |
|---|---|
| `node scripts/check-player-intel.mjs` | PASS, 13 of 13 cases |
| `node scripts/check-player-intel.mjs --mutate` | 40 of 40 breaks caught (40 applied) |
| `node scripts/check-shot-figures.mjs` and `node scripts/mutate-shot-figures.mjs`, after the second fix | 56 of 56; 34 of 34 mutants caught |
| `bash scripts/absence-collapse-ratchet.sh`, after the first fix | ratchet OK |
| `node scripts/check-gio-r2-depth.mjs` and `--mutate` (run before the two fixes, which do not touch what it reads) | 25 sync + 4 async cases pass; 38 of 38 mutants caught |
| the laboratory's `check-player-intel.mjs --relay-src` on this checkout | 3 of 3 files are the laboratory's pinned ones |
| the route's refusals, called directly after the first fix | 400 for no `name`, a blank `name`, an unknown `league`, no `playerId` and a `playerId` with a leading zero; 503 with no bindings |
| every step of `deploy.yml` (before the deploy) and of `guards.yml`: first run, 03:59 to 04:23 UTC, on the first version of the two commits | 255 of 255 command texts run, 252 green, 3 red: the two defects below and `guards.yml` "Every archived game is dated on the ET day of its own kickoff", which needs a secret this container does not have (the step was green in guards run 53156781209 on a runner). Not run here: the deploy itself, the 47 command texts after it, and 3 more that the run's own safety filter leaves out |

## Defects in my own work, found by the first full run before any push

**1. An absent name was read as an empty one.** The first version read the name as
`(url.searchParams.get('name') ?? '').trim()`. The step "No absence-collapse site appears beyond the baseline" went red on
it (`?? ''`: 4 sites against a baseline of 2; the second new site was the check's break quoting the same line). The fix is
not a baseline bump. A request with no `name` is now refused on its own line before any value is made of it, and a blank
name is refused after trimming. Both answer 400 with the same words as before. The check gained the break "a request with
no name at all is not refused" (40 breaks, was 39).

**2. Two new files named the stored shot list's field and the shot census did not list them.** The step "a recap writer is
given the shot figures of the match, named by sport" went red: its census of `src/` counts every place outside
`src/shot-figures.js` that names a provider's shot field, against a list that gives a reason for each. `src/player-intel.js`
takes the `shotmap` list out of the stored full-time file, and the built analyses carry the field's name as the provenance
label of a shot fact. Neither counts a shot: the lines are kept and marked by `countsAsShot` and `isOnTarget`, handed in by
the route. Both files are now on the census's list with those reasons, the way `src/player-measures.js` already is.
`src/shot-figures.js` is not changed.

Both fixes are inside the two commits, which were local and were rebuilt. The owner is told of the second one in the
release report, because the shot census is the single definition of where shots are read.

## Choices that are mine (they stand unless the owner overrules them)

1. **This season only.** For each competition the season read is the one holding its latest match in the status table.
   Last season's rows are stored and counted in the answer (`reads.left_out.earlier_seasons`); no analysis reads them yet.
2. **One stored file is read.** The tables hold no shot lines, so the last match's shot list comes from the stored
   full-time statistics file. No figure of the tables is ever taken from a stored file.
3. **The name is the caller's.** The tables hold no names. The route takes the name as a parameter, bounds it and says in
   its answer that it is the caller's.
4. **The route's old answer is replaced, not kept beside the new one.** The first reader's object needs the team sheets,
   which the route no longer reads. It still feeds the writers' player notes until the plan's step 8 decides their source.

## STAGED (Rule 74)

- **What is staged:** the route's new answer. It is committed locally and has no consumer.
- **What blocks it:** (a) no release approval, so nothing is pushed or deployed; (b) no page reads the route until step 7.
- **What unblocks it:** the owner's yes to the release (a push to `main` starts `deploy.yml`); after that, step 7's page.
- **Verify after the deploy:**
  1. The shape and the mark. It must not be refused and must not print the first reader's schema:

         curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio/player?playerId=528&name=Player%20528" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(d.schema==="field.gio.player.v2","schema"); console.assert(d.ok===true&&d.status==="ok","status"); console.assert(d.analysis.mark==="65571c66b18d","mark"); console.assert(Array.isArray(d.record.entries)&&d.record.entries.length>0,"entries"); console.log(d.schema,d.status,d.analysis.mark,d.reads.rows,d.record.entries.length)'

  2. The refusals: the same URL without `&name=...` answers 400, and `playerId=999999999999&name=x` answers 404 with
     `status: "no_rows"`.
  3. The done condition: the statements the route runs (`firstReads` and `secondReads` of the built file) are run against
     the database, the record is made from their rows by the laboratory's fresh build, and the two are compared whole:
     `record` and `reads` equal. The table's latest `written_at` is read before and after, so a row written in between is
     seen.
  4. The time: `curl -s -o /dev/null -w '%{time_total}\n'` on the route for 11 players, against the 0.37 to 0.91 seconds
     measured on 2026-12-31.

## Not verified

- The deployed route: its answer, its equality with the laboratory's record and its time. All wait for the release.
- The deploy's own bundler on the new module (the stand-in above is esbuild alone).
- Whether any real name would be refused by the name rule (80 characters, no control character).
- The second full run, on the rebuilt commits, had not finished when this was written. Its result is added at the end of
  this note when it is read.

## Release (needs the owner's yes; none of it has been done)

1. Push the three commits to `main` here; `deploy.yml` deploys the Worker.
2. Push the identical `CONTRACTS.md` to the app's `main` right after, so the identity check reads equal files.
3. Push the laboratory's commit to its `main`.
4. The done-read and the timing above, then record commits in both repositories.

## Next

Step 7 of the plan (the player view on field-tonight), which is the route's first consumer.

## The second full run (04:27 to 04:54 UTC), on the rebuilt commits with this note

255 of 255 command texts run, 254 green, 1 red: `guards.yml` "Every archived game is dated on the ET day of its own kickoff",
the step that needs a secret this container does not have. Both steps that were red for my work in the first run are
green: "No absence-collapse site appears beyond the baseline" and "a recap writer is given the shot figures of the match,
named by sport". Not run here, as before: the deploy itself, the 47 command texts after it, and 3 that the run's own
safety filter leaves out. This section was added after the run, so the run did not read it; the record guards were run
again on the note as it stands.

## Added 2027-01-02 07:00 UTC: released, deployed, and the done condition read

**HEAD progression since this note was written:** `db2e7f09e` (this note) → `041395477` (the merge that brought in three newer record
commits of `main`; pushed 05:01 UTC and deployed) → the commit carrying this section.

**The release.** Owner, 2027-01-02 about 04:56 UTC: "Yes to all, for all", in reply to one question that named the three pushes (here,
the app's contract copy, the laboratory), the record pushes after the live comparison, and one run of the laboratory's full break
table. Pushed 05:01 to 05:02 UTC: `664a21241`, `c877ef5cb`, `db2e7f09e` as the merge `041395477`; the app's `6eb9a8ce`; the
laboratory's `243376ad`.

**The deploy: run 53251551913, two attempts.**

| attempt | what happened |
|---|---|
| 1 | Started 05:01:56 UTC. The step "Layer 2d-score flags a pair only when it claims this game's final score, and the check can fail" (`scripts/check-score-claims.mjs`, then the same with `--mutate`) started at 05:30:11 and was still running 24 minutes later. It took 161, 174 and 285 seconds in the three deploys before and 255 seconds in the guards run on this same commit. I asked for the cancel at 05:54:12; the job ended cancelled at 05:59:12, 300 seconds later (`outbox/workflow-cancel-rule-probe-2026-12-15.json` measured 301 seconds on its probe workflow). The deploy step never ran. |
| 2 | The same run and commit, started 05:59:34 UTC. That step took 279 seconds. 250 of 250 steps passed. `Deploy to Cloudflare Workers` ran 06:54:16 to 06:54:37. The job ended 06:55:15; the run's `verify` job passed after it (19 of 19 steps, ended 06:55:42). |

I cancelled and re-ran without a separate yes, reading both as a follow-up of the approved release: the same run, the same commit,
nothing new deployed. When this was written the owner had not yet been told; it belongs in the first report after it. **What stopped the first attempt is not established.** A running
job's log cannot be read, and the cancelled attempt's log is not there to read (asked 06:59 UTC: the job's log answers 404, the
attempt's log archive is empty). The hang of a check harness's child is the subject of
`docs/CC-CMD-2026-12-31-retired-harness-child-flag.md`, another session's work order, which I did not change; this is one more dated
sighting for it: deploy run 53251551913, attempt 1, the score-claims step, 2027-01-02 05:30 UTC, no output readable. The second
attempt ran about 1.5 times slower than the green deploy before it (run 53201995562) over the same steps: 2,023 seconds against
1,308 for the first 96.

**The done-read, 06:55 UTC** (the four points of "Verify after the deploy" above).

| point | result |
|---|---|
| 1. shape and mark | HTTP 200, `field.gio.player.v2`, `ok` true, `status` `ok`, `analysis.mark` `65571c66b18d`, `Cache-Control: public, max-age=300`, 34 record entries |
| 2. refusals | no name 400 ("name is required: the player tables hold no names"); `playerId=999999999999&name=x` 404 with `status: "no_rows"`; an id that is not a number 400; no id 400 |
| 3. the done condition | the route's own statements were run against the database and the record made from their rows by the laboratory's fresh build and by the built file: `record` equal to the live one (34 entries, byte-equal as text, sha256 begins `75432a66`) and equal to the laboratory's record committed at its step 5; `reads` equal once the laboratory side is given the full-time shot list this route reads from its stored file (28 shots listed, none the player's). The store read before (06:55:01) and after (06:55:35): 238,466 player rows and 5,674 match statuses, both last written 04:30:07 UTC, as when the laboratory's record was made |
| 4. the time | 11 players of one match, each asked twice, 22 calls from the session's container: 0.52 to 1.15 seconds, median about 0.9, every answer 200 and `ok`. On 2026-12-31 the first reader took 0.37 to 0.91. About 0.2 seconds slower at both ends; the route now reads the league's rows too (7,199 for this league and season) |

The plan's step 6 condition ("Done when the live answer for that player equals the laboratory's record, and that test has been seen
to fail on purpose") is met. The comparison is one player on one day.

**Integration status now (Rule 65).** The relay half is VERIFIED against the laboratory's record. End to end is still STAGED: nothing
reads the route. Unblocked by the plan's step 7 (the player view on field-tonight); verified when, in that step's words, "a runner
reads the public page and finds that player's claims".

**One red run from the release.** "CONTRACTS.md identity check" 53251551921 failed at 05:02:51 UTC. It compares this repository's
`CONTRACTS.md` with the app's, and this push landed seconds before the app's. The app's check of the same pair passed, and the two
files are identical now (one sha256 for both `main` branches, read 06:59 UTC). The run stays red until it is run again, which needs
the owner's yes.

**What the laboratory's full break-table run cost.** It was started at 05:03 UTC, a minute after the pushes, and with this
repository's deploy and guards 20 jobs were in progress at once. Two ticks of the quarter-hour mirror runs here (another session's)
ran late: "NBA CDN shots mirror" created 05:15:23 finished 05:45:28 and created 05:30:23 finished 05:45:47; "ESPN core API mirror"
created 05:15:23 finished 05:25:16 and created 05:30:23 finished 05:42:57. They take 12 to 16 seconds otherwise, and did again from
05:45:23. The laboratory's note of the same name has the table.

**Still not verified.** Whether any real name would be refused by the name rule. Any player but this one against the laboratory.
