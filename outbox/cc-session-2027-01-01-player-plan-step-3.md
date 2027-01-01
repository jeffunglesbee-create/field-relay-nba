# Player plan step 3 (relay side): the player rows lane, its tables, and the runner for the backlog

Date: 2027-01-01 (UTC). Scope: three new files under `src/`, 22 added lines in `src/index.js`, one regenerated file, a
runner with its workflow, three checks with their on-purpose breaks, a `CONTRACTS.md` section, and steps in `deploy.yml` and
`guards.yml`, and a fix to the import check that the new file under `src/` needs. HEAD when the probe block was read: `ad66d8b33`. Main moved to `133500dfb` (a workflow's log file) before the
commits, and the local copy was fast-forwarded to it.

**State when this was written: built and committed locally. Nothing is pushed, deployed or run on a runner. No provider
request has been made by this code, no table exists in production, and no file is written to the store.**

**State at 2027-01-01 15:00 UTC: released. The relay is deployed, the four tables exist, the backlog of player files is
filled and the hourly pass has written its first rows. The plan's done condition (95% of each competition, read back) is
not met yet and cannot be for about a day and a half. The section "Released 2027-01-01" at the end is the record.**

**State at 2027-01-01 16:48 UTC: the finishing pass is changed from 10 to 100 matches a run on the owner's order, with a
stop on new matches ten minutes into a run, and committed with this record. It is not yet pushed, deployed or seen to
run. The last section, "The finishing pass at 100 matches a run", is the record.**

**State at 2027-01-01 22:35 UTC: the plan's done condition is met. 1,765 of the 1,770 stored matches of the eleven
competitions have player rows, every competition is at 98.8% or more of its stored matches, and the five matches without
rows are listed with their states. The section "The done condition, read back" at the end is the record. The laboratory's
daily check still exits 1 for one of the five, which that section explains.**

## Why

Owner, 2027-01-01 UTC: "Read. Start step 3."

Step 3, in the plan's words (field-laboratory `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`): "**3. Store this season.**
About 5 hours to build. The finishing pass also keeps each player's numbers, with a new table holding one row per player per
match. The fill is about 2,400 provider requests (player numbers, plus positions for the 623 matches without them), under an
hour of runner time. The table holds only the step 2 measures. The provider's full answer is also kept as a file, so adding a
measure later needs no new requests. The fill stops on a refusal (401, 402, 403, 429) and keeps a log of what was asked, as the
lineup fill does. Safeguards: a daily check fails when a finished match has no player rows, so a key that stops working or a
stalled pass shows up the next day. League and position figures are worked out when a match finishes and stored, so the player
page never reads a whole league on one request. Done when at least 95% of finished matches in each competition have player
rows, read back, with the rest listed, and the daily check has been seen to fail on purpose."

My reading, mine and not the owner's words:

- "Read." answers the plan's row "The provider's terms allow storing and publicly showing its player numbers | you read them;
  not read or judged here | before 3". It is recorded as the owner's word. Nothing about what those terms allow is stated here
  or anywhere in this work (Rule 45).
- "Start step 3" is the yes to build step 3 and to record it. The plan says "Every push, runner run and database change needs
  your yes" and puts a review before step 3's release ("Reviews 2.5 | one before each of four releases (steps 3, 6, 7, 8)").
  So the build stops at local commits, and three things are asked for: the push of `src/` to main (a production deploy whose
  first hourly pass creates four tables and starts writing rows), the runner run that fills the backlog (provider requests and
  store writes), and the pushes of the records.
- Steps 4 to 9 of the plan stay held (owner, 2026-12-31: "All picks approved. Do not start plan").

## What was built

| file | what it is |
|---|---|
| `src/player-rows.js` | the rules, with no I/O: which stored matches to ask about, which provider answers to keep, a match's rows from its five stored files, the four tables, the season sums, the position figures, and the report of where every match stands |
| `src/player-measures.js` | `scripts/player-measures.mjs` byte for byte (the laboratory's one definition; sha256 begins `48a4eb3a23d4`). The Worker cannot import from `scripts/`, so the check pins the two files equal |
| `src/bsd-player-lane.js` | the two halves of the hourly pass (`capturePlayerFiles`, `writePlayerRows`), the lane that runs them and leaves a record (`playerLane`), and the read behind the route (`readPlayerRowsStatus`) |
| `src/index.js` | 22 added lines, nothing removed: one import, one `ctx.waitUntil` in the `30 * * * *` block after the lineups lane, and the route `GET /quality/player-rows` |
| `src/route-provenance.js` | regenerated by `scripts/build-route-provenance.mjs`: 200 routes become 201 |
| `scripts/check-player-rows.mjs` | 41 cases on made-up matches (in-memory R2, `node:sqlite` for D1, a stand-in provider) and 90 on-purpose breaks |
| `scripts/backfill-bsd-player-files.mjs` | the runner for the backlog: it lists the store through the relay, asks the provider, and writes the two files per match through Cloudflare's API. It calls the Worker's own `capturePlayerFiles` |
| `scripts/check-backfill-bsd-player-files.mjs` | the runner as a child process against three stand-in servers on the machine: 16 cases, 31 on-purpose breaks |
| `.github/workflows/bsd-player-files-backfill.yml` | by hand only. A dispatch is a plan unless it says otherwise, and the default cap is 100 requests |
| `scripts/check-bsd-player-files-backfill-workflow.mjs` | the workflow's wiring read as a parsed file, with 51 on-purpose breaks |
| `CONTRACTS.md` | the section "GET /quality/player-rows": the lane, the stored files, the four tables, the route's answer and its states |
| `scripts/check-shot-figures.mjs` | one added line: the census of files that read a provider's shot list names `src/player-measures.js` and why it is not a second definition |
| `scripts/check-imports-resolve.mjs`, its self-test and its breaks | the deploy's import check now counts a name bound by destructuring a local value (`const { a, b } = rules`) as defined in the module. Its own commit, first in the chain: without it the step "Every cross-module call resolves to an import" is red on `src/player-measures.js` |

What the lane does, in one paragraph. Every hour, for up to 10 stored matches that carry the finishing pass's full-time mark
and have no files yet, it asks the provider for the event and for its player numbers, and keeps both answers byte for byte
under `bsd-players/` when both pass (the asked event, in the folder's competition, finished, kicked off at least an hour ago,
two teams, a season; at least 11 player rows a side). Then, for up to 200 matches that have the mark and both files, it reads
the five stored files, runs the definition, and writes the match's rows in one D1 batch. A match the definition refuses leaves
no rows and one status row with the reason. Then each season a match was written into has its per-player sums and its position
figures worked out again. A value the definition calls unknown is NULL with its reason, never 0.

## Decisions that are mine

1. **Each match needs the provider's event answer as well as its player numbers.** Season, league, team ids, kickoff and status
   are in none of the stored files, and a row without a season cannot be added up. So the fill is two requests a match: about
   3,500 for the 1,757 stored matches, against the plan's 2,400.
2. **Positions need no request from the fill.** The definition reads position from the stored `stats.json`, and the
   finishing pass stores the full-time `stats.json` with its position list. Counted from the store listing of
   2027-01-01T02:52Z, over the 1,757 stored matches of the 11 competitions: the finishing pass has written 1,309 since it
   shipped, and every one of them has a positions file. It has not yet written 448 (their `incidents.json` was last written
   before 2026-12-26): 311 of those have no positions file and 137 have one. 133 positions files in the store are under 65
   bytes, which is an empty list. The plan counted 1,185 of 1,808 folders with a positions file on 2026-12-31; the listing
   has 1,449. So positions arrive with the finishing pass at its own rate (10 matches an hour), and a match whose full-time
   answer carries no list gets position unknown, with the reason.
3. **Rows wait for the full-time mark.** A match without the mark gets no rows, so the 95% cannot be read back before the
   finishing pass has reached those 448: at 240 a day, just under two days from the listing above. The runner does file
   matches without the mark (the provider's own `finished` is required), so their rows follow as soon as the mark arrives.
4. **The raw answers are outside `bsd/`.** `GET /bsd/r2/read` serves any key under `bsd/`, and the raw player answer carries
   the provider's own rating (the plan's decision 1: not shown). They are kept under `bsd-players/`, which no route reads out.
   Owner, on the old match files: "Keep the old file as a backup not a fallback." The same rule is applied to these.
5. **The Worker is the only writer of the tables.** The runner writes files. The Worker's rows half turns files into rows at
   200 matches an hour, so a filled backlog of 1,757 takes about nine hours to reach the table.
6. **The runner keeps its own record of tries** in `outbox/bsd-player-files-backfill-ledger.json`, as the lineup fill does. An
   earlier note in this session said it would keep none; the plan's own words ("keeps a log of what was asked, as the lineup
   fill does") and the cost of re-asking refused matches on every run reversed that. The Worker's tries are in the store.
7. **Fifty refusals in a row count no try.** That many is a statement about the route, the token or the format, not about the
   matches: each gets back the entry it had, and the run stops. The lineup fill has the same rule.
8. **The World Cup folder is outside.** 49 stored matches are counted by the lane as `outside` and get no rows.

## What the owner needs to rule on

- **What the 95% counts.** The store does not hold the whole season: MLS is stored from July (316 stored matches; a full MLS
  season is about 540 by my estimate, not a count from the provider). My recommendation: step 3's 95% counts the matches in
  the store, and matches the store never captured come with step 4's whole-match fill. The laboratory's daily check is built
  on that reading and says so in its first line.
- **Whether early qualifying rounds are in.** 87 stored matches are from July and 133 positions files are empty. If the
  provider has no full-time marker or no player numbers for such matches, they end with a recorded reason, stay listed, and
  count against the 95% of their competition. That is what the fill will show; it is not known today.

## How the laboratory's daily check reads the route

It counts every stored match of the 11 competitions, not only the matches that carry the full-time mark. The relay stores a
match while it is in play, so a day after the store last wrote it, it is counted as finished. A match still waiting (for its
full-time copy, its files or its rows) after 24 hours is red; a match with a recorded reason (`no-full-time`, `given-up`,
`refused`) is listed and counts against the 95%. The first version of that check counted only marked matches. It would have
stayed green with a dead key: the finishing pass uses the same key, is refused first, and then no new match is ever marked,
so this lane has nothing to ask and records no refusal. Nothing else watches the finishing pass. Found before any commit;
the laboratory's record has the detail. This reading is mine.

## What was checked

| check | result |
|---|---|
| `node scripts/check-player-rows.mjs` | PASS, 41 of 41 cases |
| `node scripts/check-player-rows.mjs --mutate` | 90 of 90 breaks caught, each anchor found exactly once and applied |
| `node scripts/check-backfill-bsd-player-files.mjs` | PASS, 16 of 16 cases |
| `node scripts/check-backfill-bsd-player-files.mjs --mutate` | 31 of 31 breaks caught; the unchanged copy passes |
| `node scripts/check-bsd-player-files-backfill-workflow.mjs` | clean; `--mutate` 51 of 51 caught, both controls hold |
| `node scripts/check-bsd-finalize.mjs` and `--mutate` | 33 of 33 and 36 of 36: the existing hourly pass is unaffected by the new call and route |
| `node scripts/check-route-provenance.mjs` | PASS, 201 routes mapped |
| `node scripts/check-route-shadowing.mjs src/index.js` | 0 suspicious groups |
| `node scripts/d1-provenance-check.mjs` | self-test 16 of 16, then 20 of 20 |
| `node scripts/staged-verifier-check.mjs`, `node scripts/workflow-yaml-check.mjs` | pass (316 workflow files, 0 failing) |
| `node scripts/check-imports-resolve.mjs` | 0 unresolved over 98 modules (2 before the fix to the check, both in `src/player-measures.js`) |
| `node scripts/check-imports-resolve-selftest.mjs`, `node scripts/mutate-imports-resolve.mjs` | 18 of 18 cases; 11 of 11 breaks caught |
| `node scripts/mutate-figure-window-record.mjs`, `node scripts/mutate-prompt-record.mjs` | both run to the end (controls ok) after the route's rewording; before it each stopped on a line found twice |
| `node scripts/check-shot-figures.mjs`, `node scripts/mutate-shot-figures.mjs` | 56 of 56; 34 of 34 breaks caught |
| `bash scripts/absence-collapse-ratchet.sh`, with the client's current main as the checker | ratchet OK after the fix below; before it, `\|\| 0` stood at 3 against a baseline of 2 |
| a bundle of `src/index.js` with esbuild 0.25.0 | builds (1,971,439 bytes on the final tree); `deploy.yml` has no bundle step before the deploy, so this is the local protection (Rule 66) |

Two read-only requests went to the live relay during the build, both to `GET /bsd/r2/list`: `prefix=ledgers/` (empty) and
`prefix=nfl/` (two keys). They showed the listing route serves a prefix outside `bsd/`, which the runner depends on.

## Defects in my own work, found before any commit

- A run of refusals that ended a pass recorded a try for every match in it, so three such runs against a moved route would
  have given up on matches the provider never refused on their merits. Found while designing the runner. Fixed in the shared
  function: the entries are restored.
- Two breaks were not caught on the first `--mutate` run of the rules check (85 of 87): a corrupt record of tries being
  replaced, and the full-time mark not being read at the time of the read. A case was added for each.
- The runner check's control failed once: its temporary copy held five files of `src/`, and `src/shot-figures.js` imports
  another. The control did its job. The copy now holds all of `src/`.
- Three expectations in my own tests were wrong (an ordering tie, two page counts) and were corrected to what the code does
  after reading why.

## Defects found by the full sweep, after the local commits and before any push

The commits were made while the first sweep was still running. Over two runs the sweep showed five real reds. All five are
fixed in the local chain, and nothing had been pushed.

- `deploy.yml`, "No absence-collapse site appears beyond the baseline": the stand-in listing server in
  `scripts/check-backfill-bsd-player-files.mjs` read an absent cursor with `|| 0`, one site over the baseline. Fixed at the
  line (an absent cursor is compared with `null`); the baseline is unchanged. The runner check passes 16 of 16 and 31 of 31
  again, and the whole ratchet script ends OK.
- `deploy.yml`, "Every cross-module call resolves to an import": `src/player-measures.js` was flagged for `countsAsShot()`
  and `isOnTarget()`. It takes both as an argument and binds them with `const { countsAsShot, isOnTarget } = shotRules`.
  The check counted `const a = ...` as a local definition and did not count this form. The definition is pinned byte for
  byte in two repositories and was not changed. The check was taught the form, with two cases (one in the shape that
  failed) and two on-purpose breaks: 18 of 18, 11 of 11. A destructured name now resolves a call anywhere in the same
  module, which is the precision the check already has for `const a = ...` and for imports.
  `docs/CC-CMD-2026-10-29-imports-check-comment-stripper.md` is DONE and was left as recorded.
- `deploy.yml`, "the figure-window record is insert-only and wired, and the prompt's leaders line did not move", and
  "the prompt record is insert-only, lossless, cheap and wired": each harness breaks `src/index.js` at a line it expects to
  find exactly once. The new route was written after the pattern of those two routes, and two of its lines repeated theirs
  (a `catch` followed by a comment that began with the rule's number; a response built from a variable of the same name).
  Each harness stopped with "occurs 2 times in index.js, not once", which is what that assertion is for. The new route's
  variable and comment were reworded, and both harnesses run to the end again.
- `deploy.yml`, "a recap writer is given the shot figures of the match, named by sport": its census counts the reads of a
  provider's shot list in every file under `src/` and passes only the listed ones. `src/player-measures.js` has two, on one
  line: it tests that the list is there and keeps the entries `countsAsShot` keeps. The file is now listed in the census
  with that reason. No shot rule is written or changed, and `src/shot-figures.js` is untouched: 56 of 56, 34 of 34 breaks.

Each of the five turns its step red in the `deploy` job, before the deploy step. Why the earlier runs missed them: I had
run the lane's own checks and a list of guards by name, and none of these five steps was on that list. The sweep is the
check that runs every step, and the commits should have waited for it.

## Not shown

Written before the release and kept as written. What the release showed is under "Released 2027-01-01": the lane has run in
production once, the wall clock of a 200-match pass is measured once, and the provider answered for all but one of the 1,749
matches asked, a timeout aside.

- **Nothing here has run in production.** The D1 batch and the R2 list, get and put behaviours the lane relies on are read
  from Cloudflare's documentation and exercised against stand-ins, not against the real bindings.
- **The rows half's cost in the Worker is not measured.** 200 matches a pass is up to 1,000 store reads and 200 database
  batches inside one cron invocation. The first passes after a deploy are the measurement; `lane.rows.failed` and
  `lane.rows.error` in the route's answer show a pass that did not finish, and `ROWS_PER_RUN` is one constant.
- **The provider's answers for old matches.** Step 1 sampled 22 matches. Whether every stored match has player numbers is what
  the fill will show; a match the provider refuses three times is listed with the reason.
- **That the definition's numbers are right.** Step 2's run compared them on 22 real matches and picked no winner where
  readings differ. Step 3 stores what the definition gives.

## STAGED (Rule 74)

| what | blocked by | unblocked when | verify |
|---|---|---|---|
| the lane in production | the owner's yes to push `src/` (the plan's review before step 3's release) | `deploy.yml` green on the pushed commit, then the next `30 * * * *` tick | `curl -s https://field-relay-nba.jeffunglesbee.workers.dev/quality/player-rows \| node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.assert(d.ok===true&&d.lane&&d.lane.lane==="players"&&d.lane.error===null,JSON.stringify(d).slice(0,300))'` |
| the daily check red on purpose | the deploy above | the laboratory's `player-rows-daily` workflow dispatched before the fill | the run is red, each competition is under 95%, and its first line says how many stored matches have rows |
| 95% of each competition with player rows, read back, the rest listed (the plan's done condition) | the finishing pass: 342 stored matches had no full-time mark at 14:30 on 2027-01-01 and it marks about 10 an hour; then the rows half, 200 matches an hour | no competition line is under 95% of its counted matches | in field-laboratory, `node scripts/player-rows-daily-check.mjs --list` exits 0 and prints every stored match without rows; the scheduled `player-rows-daily` run (13:20 UTC) is green |

State of the first two rows at 2027-01-01 15:03 UTC. Row 1 is unblocked and its command passes: exit 0, `ok true`, lane
`players`, `error null`, record of 14:30:06. Row 2 is met in part: the runner run (53146322251) was red and its first line
says how many stored matches have rows, but it printed no competition lines, because the lane had left no record yet. The
competition lines under 95% were read from the sandbox at 14:33:29 ("Released 2027-01-01").
| the fill | the owner's yes to run it | `bsd-player-files-backfill.yml` dispatched: a plan, then 100 requests, then the rest | `outbox/bsd-player-files-backfill-latest.json`: `stoppedBecause` null, `verified.missing` and `verified.sizeDiffers` empty |
| the 95% read back | the fill, the finishing pass's backlog and the rows half | every competition's line in the daily check at 95% or more | the laboratory's `player-rows-daily` run green, with the rest listed by `--list` |

## The full sweep of `deploy.yml` and `guards.yml`

Every run step of `deploy.yml` before the deploy step and every run step of `guards.yml`, once per distinct command text,
in scratch clones of the committed tree: 252 steps. Three runs, because the first two found the five defects above.

| run | tree | steps run | red | the reds |
|---|---|---|---|---|
| 1 | the first four commits | one half whole (126); the other half was stopped after its first red | 3 seen | the absence-collapse ratchet and the import check (both real, fixed), and the archive date-keying check |
| 2 | with those two fixes | 252 of 252 | 4 | the figure-window harness, the prompt-record harness and the shot census (all real, fixed), and the date-keying check |
| 3 | the final tree, all but this record's last edits | 252 of 252 | 1 | the date-keying check |

**Result on the final tree: 251 of 252 steps pass.** The one red, "Every archived game is dated on the ET day of its own
kickoff" in `guards.yml`, has two halves. Its self-test passes here (15 of 15 fixtures). Its live read stops with
"RELAY_SHARED_SECRET must be set; a guard that cannot read does not pass", and this sandbox does not hold that secret. The
step was green in the guards run on `ad66d8b33` (127 of 127 steps), the last guards run read in this session.

Not run by the sweep: the three steps of `deploy.yml` that create Cloudflare resources (the KV bootstrap steps), and the 47
steps that come after the deploy. The record guards were run again by hand after this section was written, because the
sweep's clones held this file without it.

## Released 2027-01-01

The owner's answer to the question that named each action: "Yes you all, for all". I read it as the yes to every action
in that question, and that reading is mine: the pushes of the relay, laboratory and client commits, one run of the
laboratory's daily check on a runner, and the fill (a plan, 100 requests, then the rest). Times are UTC, from `date -u` or
from a run's own record.

### What was done

| what | when | result |
|---|---|---|
| client `CONTRACTS.md` pushed | 12:54 | `50504554`: the contract copy and a merge of four workflow record commits |
| relay pushed | 12:56 | `3502bd8f5`: the five commits and a merge. Main had moved by five commits (four workflow records and another session's record commit). `HANDOFF.md` conflicted with that session's new top entry; both entries are kept whole and theirs is unchanged |
| relay deploy | 12:56 to 13:38 | run 53141593701: success, job `deploy` 248 of 248 steps, job `verify` 19 of 19 |
| relay guards, same commit | from 12:56 | run 53141593721: success, 128 of 128 steps, the date-keying step included (the one the local sweep could not run) |
| contract identity check, same commit | from 12:56 | run 53141593620: success |
| first read of `GET /quality/player-rows` | 13:38:32 | 200, `ok: true`, definition `48a4eb3a23d4/r1`, 0 matches, no lane record. A read of this route creates the four tables when they do not exist, and this is the first read I know of |
| the four tables, by name | about 13:52 | `bsd_player_match`, `bsd_player_match_status`, `bsd_player_season`, `bsd_position_season` read from ARCHIVE_DB, 0 rows each |
| laboratory pushed | 13:39 | `f41e9da5`; its verify run 53146296732 and guards run 53146296781: success |
| the laboratory's daily check, once, on a runner | 13:40 | run 53146322251: exit 1 (below) |
| fill: the plan | 13:40 to 13:43 | run 53146471663: 1,757 matches, 0 with both files, 8 too fresh, 1,749 to ask. The provider was asked 0 times |
| fill: 100 requests | 13:44 to 13:48 | run 53146855691: 50 matches stored (100 files, 4,015,660 bytes), 0 refused, 100 of 100 written keys read back |
| fill: 1,700 requests | 13:50 to 14:24 | run 53147553562: 849 matches stored (1,698 files, 70,114,232 bytes), 1 refused, 1,698 of 1,698 read back |
| fill: the rest | 14:24 to 14:57 | run 53151472342: 1,698 requests, 848 matches stored (1,696 files, 70,303,247 bytes), 0 refused, 1 with no answer, 1,696 of 1,696 read back |
| the lane's first hourly pass | 14:30:07 | 10 matches asked, 200 matches' rows written (below) |

### What the provider answered

- The runner made 3,498 requests in three runs. 3,497 answered 200 and one timed out. There was no 401, 402, 403 or 429, so
  nothing stopped a run.
- 1,749 matches were asked about and 1,747 are stored: 3,494 files, 144,433,139 bytes, every written key read back.
- One match was refused: `eflchamp/214204`, `rows_empty` (a 200 with no player rows). The Worker's own pass asked again at
  14:30 and got the same. One match got no answer: `eflchamp/214099`, a timeout, which is not counted as a try.
- 10 matches were left to ask when the last run ended (those two and eight that had been too fresh). The hourly pass asks
  10 an hour.
- The last run asked 849 of the 850 matches on its list. The one it left was `eflchamp/214204`: the runner waits six hours
  between tries on a match, and its ledger entry is unchanged (one try, 13:53:24).
- "Not shown" asked whether the provider has player numbers for every stored match. For the 1,749 asked: all but one, the
  timeout aside.

### The lane's first pass on real matches (14:30:07)

- Files half: 10 matches asked (20 requests), 9 stored, 1 refused (`eflchamp/214204` again).
- Rows half: 637 matches were ready (full-time mark and both files). 200 were written, the pass's limit: 8,457 player rows,
  0 refused, 0 failed, 11 seasons worked out again.
- The pass left its record. The store's own listing (read 15:02) gives the timing: the files half's ledger was uploaded at
  14:30:38 and the pass's record at 14:32:36, so a 200-match pass ended about two and a half minutes after the 14:30 tick.
  "Not shown" called this cost unmeasured; the wall clock is now measured once, the CPU time is not.
- The record counts 1,758 stored matches in the 11 competitions, 342 of them without the full-time mark. The fill's listing
  counts 49 stored matches outside them.
- `wrangler.toml` already allows 100,000 subrequests an invocation and 300,000 ms of CPU; a 200-match pass makes about
  1,350 calls to R2, D1 and the provider (five reads and one batch a match, the listings, the season batches).

### The rows, read back from ARCHIVE_DB (about 14:34, counts only)

| competition | matches | player rows |
|---|---|---|
| bundesliga | 17 | 680 |
| conference | 36 | 1,551 |
| eflchamp | 40 | 1,597 |
| eflcup | 4 | 160 |
| epl | 26 | 1,039 |
| europa | 18 | 801 |
| laliga | 20 | 897 |
| ligue1 | 9 | 360 |
| mls | 3 | 120 |
| seriea | 20 | 946 |
| ucl | 7 | 306 |
| all | 200 | 8,457 |

- One definition mark and one season in every competition. Kickoffs from 2026-12-09 to 2026-12-26. 35 to 52 rows a match.
- Minutes are known on every row. A side's minutes, over the 400 sides: lowest 905, mean 997.6, highest 1,111; 323 sides
  between 900 and 1,000, 77 over 1,000, none under 900. Why a side passes 990 was not looked into.
- Starters: 11 on 399 of the 400 sides and 10 on one. Start is unknown on 7 rows ("the team sheet does not carry their id").
- No value unknown on 5,348 rows, and every one of them played (minutes above 0).
- Position is unknown on 2,310 rows ("the position list does not carry their id"): 2,283 of them have 0 minutes, and 27
  played.
- Assist is unknown on 932 rows, in 22 matches ("it is 0 for every player in this match").
- Expected goals is unknown on 160 rows, all the rows of the 4 EFL Cup matches ("the provider says the match has no
  expected goals"), and on no other row.
- The season table holds 4,914 rows in 11 competitions, and the position table 44 rows in 11 competitions.

### The laboratory's daily check on live data

- On a runner at 13:40:15 (run 53146322251): exit 1. Its first line says "0 of 0 stored matches have player rows" and its
  reason is `FAIL the hourly pass has left no readable record`. The lane had not run yet, so there were no competition
  lines. This is the red for a missing pass.
- The same script read the live route from this session's sandbox at 14:33:29 (`--list`, no runner): exit 1, "200 of 1529
  stored matches have player rows, in 11 competitions; not counted yet: 229 stored under 24 hours ago and still waiting".
  9 of the 11 competitions are UNDER (1.1% to 16.8%); `conference` has 36 of 36 and `eflcup` 4 of 4. It lists the 1,558
  stored matches without rows, each with its state. This is the red for matches without rows.
- The laboratory's session doc named the proof as a runner run before the fill with every competition under 95%. That exact
  artifact does not exist: the one runner run came before the lane's first record, and the read that shows competition
  lines was made from the sandbox, after the fill had begun. The scheduled run of 2027-01-02 13:20 is the first runner run
  that will show competition lines.

### Not done

- The done condition. At 14:30 the lane counted 342 stored matches without the full-time mark. The finishing pass marks
  about 10 an hour and the rows half follows at 200 an hour, so the rows for every stored match are about a day and a half
  away, and the daily check stays red until then for the reason it names.
- The two rulings under "What the owner needs to rule on".

### Errors of mine in the release

1. The merge commit pushed to the client, `50504554`, does not carry the session trailers. The relay's and the laboratory's
   merge commits do. It is published, so it stays.
2. The report before the release said the first hourly pass creates the four tables. The first read of the status route
   created them, 52 minutes before the first pass: the route's reader makes sure the tables exist, which its own comment
   says ("Read-only apart from creating the tables when they do not exist yet").


## The finishing pass at 100 matches a run (2027-01-01)

The owner, after the release report: "find the faster way to resolve the 342 matches". The 342 are the stored matches the
lane counted without the finishing pass's full-time mark at 14:30. I recommended one change and asked for it by name: the
finishing pass from 10 to 100 matches an hour, every deploy check run locally, a push to this repository's main branch,
and the record lines pushed to the laboratory's main branch. The owner's answer: "yes to all, for all".

### Why they wait (measured, read-only)

| what | result | source and coverage |
|---|---|---|
| when the 342 copies were last written | July 2026: 87. August 2026: 253. January 2027: 2 | the laboratory's daily check `--list` of 14:33:29, all 342 |
| by competition, July + August | europa 24 + 48, mls 34 + 60, ucl 29 + 34, eflchamp 36, laliga 24, epl 15, ligue1 15, seriea 14, bundesliga 7 | same |
| what that date means | a counted try rewrites `incidents.json`, so a copy last written in July or August has never been asked: 340 of 342 | `countTry` in `src/bsd-finalize.js` |
| why they are last | the pass takes never-asked matches newest first, 10 a run | `pendingMatches`; the record of 2026-12-26 allowed for it ("At that rate the roughly 1,700 copies already stored take about 7 days.") |
| seconds a match, three runs | from one match's mark to the next: 4.4 s at 13:30 (8 matches, 30.56 s from first mark to last), 4.7 s at 14:30 (10, 42.28 s), 4.6 s at 15:30 (10, 41.30 s); single gaps 3.1 to 9.6 s | upload times in the store's listing of 15:31:42 to 15:31:48, 9,824 keys, all of `bsd/` |
| seconds a match, a fourth run | 8.6 s at 16:30 (9 matches, 68.8 s; single gaps 6.1 to 10.2 s). In that run a match's five writes took 3.2 to 4.0 s and the wait before the next match's first write 2.8 to 7.0 s. Why it was slower is not known | the listing read at 16:39:15, 9,851 keys, all of `bsd/` |
| seconds before a run's first mark | 24.3, 17.3, 18.6 and 37.4 s after the half hour: the cron's start, the listing of the store and the first match | both listings |
| what those three runs did | 28 matches had their files rewritten; none had only `incidents.json` rewritten, which is what a counted try leaves | same listing |
| does the provider still mark a July match finished | 4 of 4 answers carry the `FT` period | `GET /bsd/events/{id}/incidents` at 15:33 for europa/210785, mls/5133, ucl/210770 and ucl/210771: 4 of the 87 July matches |
| would the shot rule refuse them | 0 of 4. The provider now serves 0, 22, 0 and 17 shots where the stored copies hold 0, 21, 0 and 17 | `GET /bsd/events/{id}/shotmap` and `/bsd/r2/read` at 15:55, the same 4 |

Nothing is known to be wrong with the 340. Whether every one of them finalizes is not known: 4 were asked. Two of those 4
(early qualifying rounds) hold no shots at the provider or in the store.

### The limits the number was chosen against

- **Time.** Cloudflare's Workers limits documentation (read 2027-01-01 through its documentation search) gives a
  scheduled run 15 minutes of wall time. At the pace of the first three runs measured, 100 matches take 7 to 8 minutes;
  at the pace of the fourth, 14 to 15. A count therefore does not bound a run by itself, so the pass also takes no new
  match once ten minutes have passed since the run began, the listing of the store included, and its answer then reads
  `stopped: 'time'`. On an hour like the fourth that is about 65 matches, and the rest wait an hour. A run cut off anyway
  loses only the match in hand: `incidents.json` is written last and carries the mark.
- **Requests inside the Worker.** A match is at most 2 provider requests and 9 store operations, so 100 matches are at
  most 1,100 in a run, beside the rows half's 200 matches at five reads and one database batch each. `wrangler.toml`
  sets `[limits] subrequests = 100000`. Not measured: the run's real count. The first run at 100 is the measurement.
- **The provider.** `outbox/bsd-request-budget-latest.json` (2026-10-29) records what the provider's own pages claimed
  then, 10 requests a second for one address and 7,500 a day on the free tier, and that no response header confirmed
  either. The pass asks one match at a time, about one request every 2 to 4 seconds. The backlog costs the same number of
  requests either way (about 330 matches, 2 each); the change moves them from about 33 hours into 4 to 6. The fill had
  already made 3,498 requests on the same UTC day. Neither the fill nor the lane's recorded passes saw a refusal by
  status.
- **What a bad hour costs, read from the pass.** A 401, 402, 403 or 429 ends the run and counts nothing. A read that
  times out (6 s) or throws counts no try, so that match is asked again the next run. An answer that is not OK, has no
  `FT` period, or has no shots over a copy that has them costs that match one of its 8 tries and six hours.

### What was changed

- `src/bsd-finalize.js`: `PER_RUN = 100` beside the pass's other rules, used as the default of `finalizeBsdCaptures`,
  and `RUN_MS`, ten minutes. Before each match the pass reads the clock (`clock`, a parameter so that a test can move
  it) and takes no new match once `RUN_MS` has passed since the run began; `stopped` then reads `time`, where a refusal
  puts the provider's status. The cron call in `src/index.js` is not touched. Not changed: the order (never asked
  first, newest first), the settle hour, the six-hour wait, the 8 tries, the stop on a refusal, the lineups lane (10 a
  run), this step's files half (10) and rows half (200).
- `CONTRACTS.md`, the stored-copies section: "Up to 100 matches an hour (10 until 2027-01-01), and a run takes no new
  match after its first ten minutes". The client's copy carries the same line (`cmp`: identical).
- `src/player-rows.js`: the comment beside `FILES_PER_RUN` said the finishing pass ran at the same rate. It no longer
  does, so the comment gives the lane's own reason.
- Not raised: the rows half's 200 an hour. By my count it would not bring the last rows forward by more than an hour.

### What was checked

- Each new case first, on the source without its rule. The count: red with matches 11 to 101 left (the old 10 a run);
  it drives the Worker's own `scheduled` handler on the `30 * * * *` cron with 101 waiting matches and expects only the
  oldest left. The ten minutes, with a clock that moves one minute each time the pass reads it and 30 waiting matches:
  red with all 30 stored, where 9 are expected and `stopped` reads `time`. The listing, with a clock that moves eleven
  minutes while the store is listed: red with both matches stored, where none is expected.
- `check-bsd-finalize`: 36 of 36 cases and 42 of 42 on-purpose breaks (33 and 36 before this work). Each of the six new
  breaks was also applied by hand to see which cases fail: the count back at 10 (the count case), no limit a run (the
  count case and the existing two-a-run case), the cron asking for 10 (the count case), no time limit (both time
  cases), twenty minutes (both time cases), the ten minutes counted from after the listing (the listing case).
- `check-player-rows`: 41 of 41 cases after the comment change.
- Every run step of `deploy.yml` before the deploy and of `guards.yml`, locally, twice. On the tree with the count and
  without the ten minutes: 251 of 252 pass; the one red is the archive dating guard, which stops at "RELAY_SHARED_SECRET
  must be set" after its own self-test passes, and is green in CI. On the final tree (read at 17:27): 251 of 252 pass, with the same one red. The run leaves out 3 steps that deploy or write, and the 47 steps after the deploy.

### STAGED (Rule 74)

| what | blocked by | unblocked when | verify |
|---|---|---|---|
| the pass at 100 a run in production | the push (the owner's yes is given), then `deploy.yml` green | the second `30 * * * *` run after the deploy: the lane lists the store at the start of a run, so its record shows a run's full-time marks an hour later | `curl -s https://field-relay-nba.jeffunglesbee.workers.dev/quality/player-rows \| node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));const r=d.lane.rows;console.log(d.lane.at,r.notFinal,r.refused,r.failed);console.assert(r.notFinal<=250&&r.failed===0,"not yet")'` (342 at 14:30; about 300 expected just before the first run at 100) |

### Errors of mine in this part

1. Before the owner's answer I wrote that the provider would see the same pace, and did not say that the repository
   records the provider's stated ceilings (10 requests a second, 7,500 a day on the free tier). I had not read
   `outbox/bsd-request-budget-latest.json`. I read it while building and told the owner at about 15:56. The pace a second
   is unchanged; what changes is that about 600 of the backlog's requests fall on this UTC day.
2. I measured the pass's pace from three runs and wrote "about 4 s a match", so that 100 matches were "about 7 of the
   15 minutes", into the source comment, this record, HANDOFF and my report to the owner before their answer. The
   fourth run (16:30), read while the local run of the deploy checks was going, measured 8.6 s a match: at that pace
   100 matches take 14 to 15 minutes. The first figure was also a run's span divided by its matches and not by the gaps
   between them (4.1 s where the gaps average 4.6 s). Found before any push. Fix: the ten-minute stop with its two
   cases and three breaks, the figures above, and the contract line. The 100 the owner approved is unchanged.

### The STAGED row above, resolved

Its command, run from this session's sandbox at 22:39 UTC, printed `2027-01-01T22:30:06.995Z 4 0 0` and no assertion
message: 4 stored matches without the full-time mark, 0 refused, 0 failed.


## The done condition, read back (2027-01-01 22:35 UTC)

The plan: "Done when at least 95% of finished matches in each competition have player rows, read back, with the rest listed,
and the daily check has been seen to fail on purpose." The owner ruled the same day that the 95% counts the matches the
store holds: "Store".

### The runs at 100 a run (all times UTC, 2027-01-01)

Full-time copies, from the store's own write times:

- 18:30, the first run at 100: 100 matches asked, 100 full-time copies stored, in 2.7 minutes.
- 19:30: 100 asked in 345 s, 98 stored. `laliga/213523` and `laliga/213528`, played that day, came back without the
  full-time mark.
- 20:30: not read from the store's write times. The lane counted 116 stored matches without the mark at the start of this
  run and 16 at the start of the next.
- 21:30: 63 asked in 189.5 s (3.06 s a match), 60 stored: europa 6, mls 5, ucl 2, and 47 in the World Cup folder, which
  this lane leaves outside. `eflchamp/214012`, `wc26/8359` and `wc26/8366` came back without the mark.
- 22:30: none asked. The four waiting matches were inside their wait (an hour after a match's last write, six hours
  after a try).

Rows, from `GET /quality/player-rows`:

| run | stored matches without the full-time mark, as the lane counted them | matches with rows after the run | player rows |
|---|---|---|---|
| 19:30 | not read | 1,200 | not read |
| 20:30 | 116 | 1,400 | 58,917 |
| 21:30 | 16 | 1,600 | 67,333 |
| 22:30 | 4 | 1,765 | 74,357 |

The 22:30 run's record (`2027-01-01T22:30:06.995Z`, no error): the files half counted 1,770 matches, 1,767 filed, asked
one match and stored its two files; the rows half wrote 165 matches (7,024 player rows), 0 refused, 0 failed. The table then
held 1,765 matches with rows and 0 refused.

### Each competition (the laboratory's daily check with `--list`, read from this session's sandbox at 22:35:31)

| competition | stored | counted by the check | with rows | share of the counted | share of all stored |
|---|---|---|---|---|---|
| bundesliga | 125 | 125 | 125 | 100.0% | 100.0% |
| conference | 36 | 36 | 36 | 100.0% | 100.0% |
| eflchamp | 300 | 299 | 298 | 99.7% | 99.3% |
| eflcup | 4 | 4 | 4 | 100.0% | 100.0% |
| epl | 180 | 179 | 179 | 100.0% | 99.4% |
| europa | 180 | 180 | 180 | 100.0% | 100.0% |
| laliga | 172 | 170 | 170 | 100.0% | 98.8% |
| ligue1 | 126 | 126 | 126 | 100.0% | 100.0% |
| mls | 316 | 316 | 316 | 100.0% | 100.0% |
| seriea | 160 | 160 | 160 | 100.0% | 100.0% |
| ucl | 171 | 171 | 171 | 100.0% | 100.0% |
| all eleven | 1,770 | 1,766 | 1,765 | 99.9% | 99.7% |

The check leaves a waiting match out of a competition's count for 24 hours after the store last wrote it, which is the
difference between the two shares. Both are above 95% in every competition. Outside the count: 49 stored matches of the
World Cup folder, and the matches the store never captured.

### The rest, listed (the route's own list of stored matches without rows)

| match | state | stored | what happens next |
|---|---|---|---|
| `eflchamp/214204` | waiting for its files; the provider's answer holds no player rows (`rows_empty`) | 2026-12-27 12:30 | asked again six hours after each refusal; after 3 refusals the lane records it as given up. The status route does not show how many it has, and the lane's own record of tries was not read |
| `epl/209720` | waiting for a full-time copy | 2027-01-01 21:50 | the finishing pass asks an hour after the last write: the 23:30 run |
| `eflchamp/214012` | waiting for a full-time copy; asked at 21:30 | 2027-01-01 21:33 | asked again six hours later: the 04:30 run |
| `laliga/213523` | waiting for a full-time copy; asked at 19:30 | 2027-01-01 19:32 | the 02:30 run |
| `laliga/213528` | waiting for a full-time copy; asked at 19:30 | 2027-01-01 19:33 | the 02:30 run |

The "what happens next" column is read from the source's wait times, not seen to happen.

### The daily check's verdict is a different thing

The same read exits 1: "this season: FAIL", for one line: `eflchamp/214204` has no player rows and no recorded reason
more than 24 hours after the store last wrote it. That is the check doing its job on a match the provider has nothing for,
and it is not the done condition, which is the share and the list above. The line goes away when the lane records the
match as given up, or if the provider starts answering for it. At the 21:35 read the same line named 14 matches; 13 of them
got their full-time copy in the 21:30 run and their rows in the 22:30 run.

### Seen to fail on purpose: what there is

The check was red on a runner twice on live data (the laboratory's record has both): run 53146322251 at 13:40, before the
lane's first record, and run 53176311078 at 17:53, started on the owner's "Yes, runner approved" while 9 of the 11
competitions were under 95%, each named in its own FAIL line. Its self-test and on-purpose breaks ran in the same runs.
The form an earlier section of this record named, a runner run before the fill with every competition under 95%, was never
captured and cannot be now: `conference` and `eflcup` were already at 100% in every read with competition lines.

### Early qualifying rounds

The plan's open question on them does not change this count: every stored match of `ucl`, `europa` and `conference` has
rows (171 of 171, 180 of 180, 36 of 36).

### Not shown

- The pass's CPU time.
- A scheduled runner run of the daily check with competition lines. The first is 2027-01-02 13:20; since the laboratory's
  push of 22:08 it judges last season too (step 4).
- That the five matches above get their rows or their recorded reason.

