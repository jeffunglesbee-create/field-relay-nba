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
