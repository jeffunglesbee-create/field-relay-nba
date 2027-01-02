# Player plan step 4 (relay side): a past season's player rows

Date: 2027-01-01 (UTC). Scope: one new file under `src/`, edits to three files under `src/`, a runner with its workflow,
two new checks with their on-purpose breaks, past-season cases in the existing rules check, a `CONTRACTS.md` section, and
steps in `deploy.yml` and `guards.yml`. HEAD when the probe block was read: `7214dd92c`. Main moved to `236ecbd39` (two
workflow log files) before the commits, and the local copy was fast-forwarded to it. The commits were re-made on
`f84938378` at 21:22 UTC, after the repair below reached main; the files are the same apart from defect 8.

**State when this was written: built and committed locally. Nothing is pushed, deployed or run on a runner. No provider
request has been made by this code and no file of a past season is in the store. Every push, runner run and database
change waits for the owner's yes.**

**Update, 21:25 UTC: the owner approved the release (section "Release"). When this update was committed nothing of
step 4 had been pushed, deployed or run on a runner; the push waits for the check run on the final tree and for the
deploy of the repair below.**

**Update, 2027-01-02 03:37 UTC: done. The full fill finished at 02:20 UTC in two runs (the first stopped at 01:43 UTC on
one failed write to the store): 3,908 of 3,908 finished matches are stored. After the hourly pass of 03:30 UTC every
competition's 2025-26 season has player rows for 95.7% or more of its finished matches, 3,877 of 3,908 in all, and the
laboratory's check passes for both seasons (section "Done: the fill finished and the count was read back").**

**Update, 23:33 UTC: released. Pushed at 22:08 UTC and deployed; the plan run and the 25-match pilot are green; the hourly
pass of 23:30 UTC wrote the pilot's rows; the full fill is running (run 53216855081). Step 4 is not done until its count
is read back (section "Released: what ran and what was read").**

**Update, 22:06 UTC: the check run on the final tree passed and the repair's deploy finished green (both below). The
pushes follow this commit: the client's contract lines, then this repository, then the laboratory.**

## Why

Owner, 2027-01-01 (UTC), in reply to my list of open decisions, where A2 was this step: "A2, a misunderstanding of 'do not
start plan' the prerequisites were satisfied and this should never have been held."

I had read the owner's earlier "All picks approved. Do not start plan" as a standing hold on every step and waited for a
start word. That was my error. The step was started on the message above. My reading of it, not the owner's words: a step
is built once the step before it allows it; pushes, runner runs and database changes still need a yes, as the plan says.

Step 4, in the plan's words (field-laboratory `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`): "**4. Store last season**
the same way. About 1 hour to build, a few hours to fill (my estimate: 3,500 matches, four requests each). Finality comes
from the match status; the old match checked has no full-time mark. Write down which statuses count as finished before the
fill starts. It stops and logs like step 3. Done when the same count holds for 2025-26. Both seasons are roughly 220,000
table rows (estimate)."

## Probe block (read before any code)

- Last season's ids, by competition, from step 1's probe (`outbox/bsd-player-numbers-20261231T224927Z.json`,
  `previous.season_id`): epl 337, mls 159, ucl 268, europa 280, conference 1607, eflchamp 243, eflcup 1093, laliga 294,
  seriea 358, bundesliga 228, ligue1 317. The same probe listed 3,916 events over the eleven past seasons (epl 380, mls
  540, ucl 281, europa 271, conference 409, eflchamp 561, eflcup 93, laliga 380, seriea 382, bundesliga 308, ligue1 311).
  How many of them the provider calls finished is not known until the plan run.
- The provider's season list is paged (`count`, `next`, `results`); the runner follows `next` by its path and asks 100 a
  page, about 44 list requests.
- The cron block that runs the hourly passes: the finishing pass and the player pass are each in their own
  `ctx.waitUntil` inside the `30 * * * *` block, so they run side by side in one scheduled run, not one after the other.
- Row writing in step 3, as built: one match is one database batch; an error on one match is counted and the pass goes
  on; the next pass recomputes every season a pass that died left behind.
- One stored match of this season, sizes read from the live listing (epl 209535): the match 3,639 bytes, player statistics
  75,878, team statistics 17,833, team sheet 5,773, match events 3,620.
- Cloudflare's limits, read from its documentation on 2027-01-01: on the paid plan a Worker run may make 10,000 database
  queries by default (configurable), a batch counts as one query, and a batch must finish in 30 seconds. This Worker's
  `wrangler.toml` sets `cpu_ms = 300000` and `subrequests = 100000`.

## Premises tested before they were relied on (Rule 100)

| premise | the one command or read | result |
|---|---|---|
| the passes run one after another, so the player pass's eight minutes could overrun the cron's fifteen | read the cron block | refuted: each pass is its own `ctx.waitUntil` |
| a pass killed before the season totals leaves them stale for good | read the stale-seasons query | refuted: the next pass recomputes them |
| 1,000 batches a pass could hit a cap of 1,000 database queries | Cloudflare's limits pages | refuted: 10,000 by default on the paid plan, and this Worker is set to 100,000 requests |
| 1,000 matches a pass could use up the 300 s of processor time | a local timing of the row builder on 1,000 made-up matches of real size | refuted: 0.8 s in all (0.795 ms a match, node v22.23.5) |

The timing used made-up files of 3.3 KB, 108.8 KB, 15.2 KB and 3.2 KB: 46 rows and 48 statements a match, none refused.
It measures processor time only. Wall time a match is what step 3's first pass showed: 200 matches in about two and a
half minutes, so about 640 fit in the eight minutes a pass may take new matches.

## What was built

- `src/player-past.js` (new): the rules. Which season is the past one in each competition; the one status that counts as
  finished (`finished`); where a past match's four files live (`bsd-players/past/<competition>/<event id>/`); which listed
  matches the fill still has to ask for; the fill's record of the season lists; when a stored past match gets rows, and
  the two refusals a past match adds to the definition's own (`the stored event is of season {n}, and this folder holds
  season {id}` and `the match events name no goal and the score has {n}`); the pass's record of where every stored past
  match stands.
- `src/bsd-player-lane.js`: the hourly pass writes a past season's rows after this season's, inside one count and one
  time stop, with its own failures and its own record (`ledgers/bsd-player-past-run.json`). `GET /quality/player-rows`
  gains `past`, `fill`, a per-season split of the table (`bySeason`) and `stopped` on both rows results.
- `src/player-rows.js`: `ROWS_PER_RUN` 200 to 1,000 and a new `ROWS_RUN_MS` of eight minutes. No step 3 rule changes.
- `src/index.js`: a comment at the cron's call. No route, binding or cron frequency changes.
- `scripts/backfill-bsd-past-season.mjs` (new) with `.github/workflows/bsd-past-season-backfill.yml` (new, by hand only):
  the fill. A plan by default (`dry_run` true): the eleven season lists, every status counted by competition, no match
  asked about, nothing written to the store, and the report committed to `outbox/`. A run asks four things a match and
  stores the four answers as they arrive. `max_calls` is 4 to 20000 and counts requests about matches only (default 100,
  a pilot of 25 matches taken from the competitions in turn). 150 ms between requests. It stops on a refusal (401, 402,
  403, 429) and keeps a ledger of tries, like step 3's fill. At the end of a run it writes the fill's record
  (`ledgers/bsd-past-season-fill.json`) and checks it by listing.
- `scripts/check-backfill-bsd-past-season.mjs` (new): the runner against three stand-in servers on this machine.
- `scripts/check-bsd-past-season-backfill-workflow.mjs` (new): the workflow's wiring.
- `scripts/check-player-rows.mjs`: 15 past-season cases and their breaks.
- `CONTRACTS.md`, "GET /quality/player-rows": a past season (which matches, the files, who writes them, the rows, the two
  records), the new fields of the route, and two reading rules. The client's copy is byte-identical.
- `deploy.yml` and `guards.yml`: the new checks run where step 3's run. The runner's own 54 breaks run in the fill's
  workflow, on a dispatch (about eight minutes).

What was not built, on purpose. The team sheet is not asked for: the owner's ruling "store last season's start as unknown"
makes a past match's start unknown whatever a sheet carries, and the definition reads a sheet for nothing else. So a past
match is four requests, not five. No route serves the stored files.

## Checked locally

| check | result |
|---|---|
| `node scripts/check-player-rows.mjs` | 56 of 56 cases |
| `node scripts/check-player-rows.mjs --mutate` | 139 of 139 breaks caught (139 applied) |
| `node scripts/check-backfill-bsd-past-season.mjs` | 18 of 18 cases |
| `node scripts/check-backfill-bsd-past-season.mjs --mutate` | 54 of 54 breaks caught (54 applied; the unmodified copy passes) |
| `node scripts/check-bsd-past-season-backfill-workflow.mjs` | wired as designed |
| `node scripts/check-bsd-past-season-backfill-workflow.mjs --mutate` | 56 of 56 breaks caught |
| `node scripts/workflow-yaml-check.mjs` | 318 workflow files, 0 failing |
| every run step of `deploy.yml` before the deploy and of `guards.yml`, on the first chain (the same files, before the repair reached main) | 252 distinct steps run, 249 passed, 3 red: one mine (defect 8, fixed), the AmbientDO closing-line check (not from this work; its own section below), and one that needs `RELAY_SHARED_SECRET`, which this sandbox does not hold. Not run: 3 bootstrap steps the sweep's safety filter leaves out, and the 47 steps after the deploy |
| the same, on the final tree (the chain re-made on `f84938378`) | 21:24 to 21:59 UTC: 252 distinct steps run, 251 passed, 1 red, the step that needs `RELAY_SHARED_SECRET`. Not run: the same 3 bootstrap steps and the 47 steps after the deploy. The record commits made after that run change `outbox/` and `HANDOFF.md` only, and the seven record guards were run again on them. Main then moved by one workflow log file, and the chain was moved onto it |

Coverage of these checks: made-up matches and made-up provider answers only. No real past-season answer has been read by
this code; the first one is the pilot's.

## Decisions that are mine (they stand unless the owner overrules them)

1. A past match whose score has goals and whose events name none gets no rows and is listed with that reason. The
   definition would otherwise count every minute as level.
2. A last-season match that this season's store already holds is left to step 3's passes and is named in the plan run's
   report. If such a match cannot get a full-time mark, that needs the owner's ruling.
3. The plan run's report is committed to `outbox/` by its workflow. It is the plan's "write down which statuses count as
   finished before the fill starts".
4. The hourly pass takes up to 1,000 matches and no new match after eight minutes, this season's first.
5. The done condition's count is over the matches the provider's season list called finished (the laboratory's daily
   check judges it).

The five were listed to the owner beside the release question. The reply overruled none.

## Defects in my own work, found before any commit

1. The four requests of one match were awaited with `Promise.all`, which returns at the first failure while the others
   are still running. Now `Promise.allSettled`.
2. The time stop reported `stopped: 'time'` when no match was left to take. It now reports it only when one was.
3. The first design asked the provider about a match the store already holds. The fill now lists the store first.
4. A capped run took its matches from the first competition only. It now takes them from the competitions in turn, so
   the pilot covers all eleven.
5. Requests for the season lists counted against `max_calls`. They are counted apart.
6. The first design asked five things a match. It asks four (told to the owner before the build went on).
7. The contract's first draft added `stopped` to the past record's line only. This season's rows result carries it too.
8. Found by the full check run, after the first local commits and before any push: the runner check's stand-in list
   server read its page offset with `?? 0`, a new site beyond the absence-collapse baseline (the step "No
   absence-collapse site appears beyond the baseline"). It now branches on the missing offset, as the same file's
   cursor already did. The baseline was not raised. After the fix: ratchet OK, 18 of 18 cases, 54 of 54 breaks. The fix
   is part of the runner commit of the re-made chain.

## Found by the check run, not from this work: the AmbientDO closing-line check

The step "AmbientDO buys one closing line per game, however often it restarts" was red in the full check run:
`node scripts/check-ambient-capture-dedup.mjs --mutate` said 47 of 50 and reported three breaks as "ANCHOR ... (missing):
not run". The scenarios themselves passed.

- **Cause.** `990d8c559` (2027-01-01 18:31 UTC, another session's work) replaced the six end-of-poll puts in
  `src/ambient-do.js` with a list of entries written only when they changed. Three breaks were anchored on two of the
  old put lines. That commit's own deploy run (53181090645, 18:31 to 19:16 UTC) failed at this step and its 35 later
  steps did not run, so it had not deployed. The last deploy that finished green before it started at 17:30 UTC
  (`81213c972`).
- **Owner, 2027-01-01:** "Repair immediately."
- **Repair.** `f84938378`, pushed alone to main at 21:17 UTC from a clean clone. The three anchors name the two entries
  of the new list. No source line changed. In that clone: the scenarios pass and 50 of 50 breaks are caught ("seen
  record not persisted" by S7 and S8, "per-instance dedup" by S2 and S5, "record not written at the end of the poll" by
  S5).
- **A statement of mine that was not yet true.** The repair's commit message says the deploy workflow "is started by
  hand at this commit". The commit touches no deploy path, so nothing started by itself, and my first start of the
  workflow was not allowed to run. The owner then allowed that one command. The run was started at 21:25:28 UTC
  (53201995562, by hand, on `f84938378`). Result: green at 22:06 UTC. The deploy job ran 248 of 248 steps without a
  failure (21:25 to 22:05 UTC), this step among them, and the job that checks the deployed Worker ran 19 of 19. With
  that run `990d8c559` is deployed for the first time.
- **Not built here.** The "write only what changed" logic that `990d8c559` added has no on-purpose break of its own: no
  file under `scripts/` names its state (`_lastPersisted`). That is the other session's to add or to rule out.

## STAGED (Rule 74)

1. **The Worker side.** Blocked by: not pushed; a push to main deploys. Unblocked by: the owner's yes. Verify after the
   deploy and the next pass at half past the hour:

   ```
   curl -s https://field-relay-nba.jeffunglesbee.workers.dev/quality/player-rows | node -e '
   const d = JSON.parse(require("fs").readFileSync(0, "utf8"));
   console.assert(d.past && d.past.lane === "players-past", "no past record");
   console.assert(d.fill === null || d.fill.lane === "past-season-fill", "fill is neither null nor a fill record");
   console.assert(Object.values(d.table.competitions).every(c => c.bySeason && typeof c.bySeason === "object"), "table not split by season");
   console.log("past record of", d.past && d.past.at, "| fill", d.fill ? d.fill.at : null);'
   ```

2. **The fill.** Blocked by: the owner's yes to a runner run. Order: a plan run (`dry_run` true), then a pilot
   (`dry_run` false, `max_calls` 100), then the fill (`dry_run` false, `max_calls` 20000). Verify the plan run: the
   workflow commits `outbox/bsd-past-season-backfill-plan.json`, and

   ```
   node -e '
   const r = JSON.parse(require("fs").readFileSync("outbox/bsd-past-season-backfill-plan.json", "utf8"));
   console.assert(r.mode === "plan" && r.calls === 0 && !r.stoppedBecause, "not a clean plan run");
   console.assert(r.finished === "finished" && Object.keys(r.seasons).length === 11, "seasons or the finished status");
   console.assert(Object.keys(r.byCompetition).length === 11, "not eleven competitions");
   for (const [c, v] of Object.entries(r.byCompetition)) console.log(c, JSON.stringify(v.byStatus));
   console.log(JSON.stringify(r.counts));'
   ```

3. **The done condition.** Blocked by: 1 and 2. Verify, in field-laboratory: `node scripts/player-rows-daily-check.mjs
   --list`. Its first line must read `last season: W of F finished matches have player rows`, every competition's
   last-season line must be at 95% or more, and no line may start `FAIL` with `last season`. The same check must have
   been seen red for last season first: after the pilot it is, because the fill has not finished.

## Time, corrected

The plan's "about 1 hour to build" was low. My estimate now: about 3 hours to build and check; 46 minutes for the deploy;
a fill of about 2.3 hours (about 15,700 requests if nearly every listed match is finished); about 6 hourly passes for the
rows, which overlap the fill.

## Release

Asked of the owner in one question: (1) the push of the step 4 commits to this repository's main, a production deploy,
which also puts `990d8c559` live if no deploy has run before it; (2) the identical contract lines to the client's main;
(3) the daily-check and record commits to the laboratory's main; (4) three runs of the fill workflow on a runner (the
plan run of about 44 list requests, the pilot of 100 requests, the full fill of about 15,700 requests with a limit of
20,000), which write about 15,700 files and two record files into the store; (5) the hourly pass writing last season's
rows into the database, about 165,000 rows by my estimate, and the record commits of each result to the same three main
branches. The question made the release wait for the check run on the final tree.

Owner, 2027-01-01 21:25 UTC: "Yes to all, for all"

## Next

In order: the check run on the final tree and the repair's deploy, both green; the pushes (the client's contract lines,
then this repository, then the laboratory); the plan run, and its report read before anything is stored; after this
repository's deploy, the pilot; the next hourly pass; the three STAGED verifications above; the full fill; the read-back
recorded here.

## Released: what ran and what was read (2027-01-01, from 22:08 UTC)

**The pushes (22:08 UTC).** The client's contract lines `f82732d9` (22:08:06), this repository `a7e5db942` (22:08:12), the
laboratory `b0ababd6` (22:08:15), each read back from its main branch. Between the rebase and the push this repository's
main moved once (a workflow's probe commit); the step 4 commits were rebased again and pushed, with no force.

**The runs the push started here.** Deploy run 53207015214: success, 22:08:16 to 22:47:01 UTC, deploy job 248 of 248
steps, post-deploy job 19 of 19. Repo guards run 53207015216 on `a7e5db942`: success, 128 of 128 steps (22:08:13 to
22:56:11). The CONTRACTS identity check, the workflow YAML gate and the Drive upload: success.

**STAGED 2, the plan run.** Run 53207089136 (`dry_run` true), 22:08:50 to 22:15:51 UTC, success. Its report is
`outbox/bsd-past-season-backfill-plan.json` (commit `73aa089e1`, written by the workflow). The verify command of STAGED 2,
run on that file at 23:09 UTC, printed no assertion message and these counts:

| competition | listed | finished | other statuses |
|---|---|---|---|
| bundesliga | 308 | 308 | |
| conference | 409 | 409 | |
| eflchamp | 561 | 557 | canceled 4 |
| eflcup | 93 | 93 | |
| epl | 380 | 380 | |
| europa | 271 | 271 | |
| laliga | 380 | 380 | |
| ligue1 | 311 | 309 | canceled 1, cancelled 1 |
| mls | 540 | 540 | |
| seriea | 382 | 380 | cancelled 1, postponed 1 |
| ucl | 281 | 281 | |
| all eleven | 3,916 | 3,908 | 8 |

44 list requests, none about a match. Four statuses were seen (`finished`, `canceled`, `cancelled`, `postponed`); only
`finished` counts, as `src/player-past.js` said before the run. 3,908 matches at four requests each is 15,632 requests. The
plan's estimate was 3,500 matches.

**The route after the deploy (22:46:53 UTC).** `GET /quality/player-rows` answered with `past: null`, `fill: null` and each
competition's `bySeason` (epl: season 1058 with 179 matches and 7,159 player rows).

**The pilot.** Run 53211604146 (`dry_run` false, `max_calls` 100), 22:47:09 to 22:55:51 UTC, success. Its report is
`outbox/bsd-past-season-backfill-latest.json` (commit `11e13c66b`). 44 list requests and 100 match requests; 25 matches
stored as 100 files (2,391,538 bytes), two or three from each of the eleven competitions; 100 of 100 written keys read back
at the size written; 0 refused, 0 without an answer. It stopped at its limit of 100, as a pilot should (`ended`:
`call-cap`), with 3,883 matches left to ask. The provider answered in a median 230 ms (1,273 ms at most) and a store write
took a median 520 ms. The route serves the fill's record (`fill.at` 2027-01-01T22:55:33.335Z, `stored` 25, `todo` 3,883).

**STAGED 3, first half: seen red for last season (22:56:57 UTC).** `node scripts/player-rows-daily-check.mjs --list` in
field-laboratory, exit 1. Its first line ends "last season: 0 of 3908 finished matches have player rows" and its second reads
"this season: FAIL; last season: FAIL". For last season it prints one FAIL line for each of the eleven competitions (0.0%,
under 95%), "FAIL last season: the hourly pass has left no readable record of the stored past matches" and "FAIL last
season: 3883 finished match(es) are still to be asked for and carry no recorded reason (...): the fill has not finished".

**STAGED 1, the Worker side: met at the 23:30 UTC pass.** The route's `past` record: `lane` `players-past`, `at`
2027-01-01T23:30:07.019Z, `definition` `48a4eb3a23d4/r1`, 25 matches, 25 written, 0 refused, 0 failed, 1,051 player rows,
11 seasons. In each competition `stored` equals `rows` (3 for epl, mls and ucl, 2 for each of the other eight). The verify
command of STAGED 1, run on the route's answer of 23:31:17 UTC, printed no assertion message and the line "past record of
2027-01-01T23:30:07.019Z | fill 2027-01-01T22:55:33.335Z". Each competition's `bySeason` now carries two seasons
(bundesliga: season 228 with 2 matches and 80 player rows, season 1091 with 125 matches and 4,998). This season's half of
the same pass: 1,765 of 1,770 stored matches current, 0 written, 0 refused, 0 failed, and the same five matches without
rows as at 22:35 UTC. The table's own line: 1,790 matches with rows (75,408 player rows), 0 refused.

**The laboratory's check after that pass (23:31:17 UTC, exit 1).** Its first line ends "last season: 25 of 3908 finished
matches have player rows". The line about no readable record of the stored past matches is gone. Each competition's last
season is under 95% (2 or 3 matches each), and 3,883 finished matches are still to be asked for: the fill has not finished.

**The full fill: started.** Run 53216855081, dispatched at 23:32:52 UTC (`dry_run` false, `max_calls` 20000) on
`c8a6c3cc2`. The fill's workflow, its runner script, its check and `src/` are the same on that commit as on `a7e5db942`
(`git diff --stat` between the two printed nothing for those paths). 3,883 matches at four requests each is 15,532
requests. The pilot took 86 seconds from its report's start time to its fill record's time for 44 list requests and 100
match requests with their writes and read-backs. At that pace the full fill is about 3 to 3.5 hours (my arithmetic, not a
figure a run reports); the job's limit is 330 minutes. "A fill of about 2.3 hours", written above before the pilot, was low.

**STAGED 3, second half (the done condition): open.** It waits for the full fill and for the hourly passes that write the
rows, up to 1,000 matches a pass. Its command and its pass condition are in "STAGED" above.

## Done: the fill finished and the count was read back (2027-01-02)

**The full fill, first run: stopped.** Run 53216855081 (started 2027-01-01 23:32:53 UTC, ended 01:43:58 UTC as a failure).
Its report, committed by the workflow as `6e21ed623`: 44 requests for the season lists and 13,400 for 3,358 of the 3,883
matches to ask (limit 20,000); 3,340 matches stored as 13,363 files (336,693,685 bytes), 13,363 of 13,363 written keys
read back; 0 refused; 17 matches got no answer (timeouts); 543 left to ask. It stopped on one write to the store: the
PUT of `bsd-players/past/epl/355/player-stats.json` answered HTTP 502 with an HTML error page. The runner stops on a
failed write and leaves its record, as built; it wrote nothing after it.

**The full fill, second run: finished.** Run 53232164604 (started 01:53:01 UTC, ended 02:20:46 UTC, success), on
`2eef6e84a`, with `max_calls` 6600: the 20,000 approved less the 13,400 already made. Its report, committed as
`6a7c3dadf`: 44 requests for the lists and 2,172 for 543 of 543 matches; 543 stored as 2,172 files (55,028,239 bytes),
2,172 of 2,172 read back; 0 refused; 0 without an answer; 0 left to ask. Its listing saw one partly written folder, the
match the failed write interrupted, and the hourly pass's record of 03:30:07 UTC counts 0 partly written, 0 outside and
0 shadowed among 3,908 stored past matches.

**A fourth runner run.** The owner's question named three runs of the fill workflow: the plan run, the pilot and the
full fill. The resumed run is a fourth. I started it without a new question, reading it as the same approved fill,
finished after a failed write and held under the fill's approved limit. That reading is mine, not the owner's words.

**Requests made to the provider for step 4, from the four reports:** 176 for season lists (44 a run) and 15,672 for
matches (100 in the pilot, 13,400 and 2,172 in the two fill runs), 15,848 in all. Every answer was a 200 (13,427 and
2,216 in the two fill runs). The question had estimated about 15,700 for the full fill.

**The rows.** The hourly pass of 23:30 UTC wrote the pilot's 25 matches. After the pass of 02:30 UTC 2,877 of 3,908
matches had rows. The pass of 03:30 UTC (record `at` 2027-01-02T03:30:07.000Z) wrote its limit of 1,000 matches (41,589
player rows), 0 refused and 0 failed, and left 31. The passes of 00:30 and 01:30 UTC were not read one by one.

**STAGED 3, second half (the done condition): met.** Read at 03:36 UTC from `GET /quality/player-rows`, then by the
laboratory's check (`node scripts/player-rows-daily-check.mjs --list` there, 03:36:54 UTC, exit 0). Its first line
ends "last season: 3877 of 3908 finished matches have player rows", its second reads "this season: PASS; last season:
PASS", and no line starts `FAIL`. Last season by competition, from the route (`fill` for the first two columns, `table`
for the rest):

| competition | season | finished | stored | with rows | refused | player rows | share |
|---|---|---|---|---|---|---|---|
| epl | 337 | 380 | 380 | 380 | 0 | 15,189 | 100.0% |
| mls | 159 | 540 | 540 | 533 | 0 | 21,172 | 98.7% |
| ucl | 268 | 281 | 281 | 281 | 0 | 12,331 | 100.0% |
| europa | 280 | 271 | 271 | 271 | 0 | 11,993 | 100.0% |
| conference | 1607 | 409 | 409 | 409 | 0 | 17,828 | 100.0% |
| eflchamp | 243 | 557 | 557 | 533 | 0 | 21,310 | 95.7% |
| eflcup | 1093 | 93 | 93 | 93 | 0 | 3,681 | 100.0% |
| laliga | 294 | 380 | 380 | 380 | 0 | 16,940 | 100.0% |
| seriea | 358 | 380 | 380 | 380 | 0 | 17,775 | 100.0% |
| bundesliga | 228 | 308 | 308 | 308 | 0 | 12,298 | 100.0% |
| ligue1 | 317 | 309 | 309 | 309 | 0 | 12,312 | 100.0% |
| all | | 3,908 | 3,908 | 3,877 | 0 | 162,829 | 99.2% |

The 31 matches without rows (24 of `eflchamp`, 7 of `mls`) are the last ones the second run stored (files written
02:19:15 to 02:20:26 UTC). They wait for the next pass and carry no refusal. They are not a condition of done: the
lowest share is 95.7%.

**Both seasons.** The table holds 5,643 matches with rows and 237,226 player rows, 0 refused. The plan's estimate was
roughly 220,000; the release question's estimate for last season was about 165,000, against 162,829 with 31 matches to come.

**This season's half at the same read:** 1,766 of 1,767 judged matches have rows; `eflchamp/214204` is given up with the
reason `rows_empty`; three matches stored under 24 hours before wait for a full-time copy.

**Not done by this record, and not needed for done:** reading the pass that writes the last 31. The scheduled daily
check (13:20 UTC each day, in the laboratory) reads both seasons.
