# Session 2026-12-20 (relay): a game brief's briefs row is filed under the game's Eastern day

Owner ruling, 2026-12-20, in chat: "Dating a day later is not intended." Owner order: "Yes, build it locally." Then "Yes, push it", "Yes, add it and push both", "Yes, dispatch it". **BUILT, PUSHED AND DEPLOYED (relay deploy run 50679927120, Worker version 95a408f4-0fce-41a0-8b66-fcbd196ed484); the production effect is STAGED until an NHL game ends after 00:00Z.**

Covering CC-CMD, found by content (BUILD-ON-A): field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, ask A1 follow-on item 8, parts (i) to (vii). No new
CC-CMD was filed. Part (vii) is the lab's record of this build; the lab's own session doc is `outbox/cc-session-2026-12-20-brief-row-date-lab.md` there.

## HEAD progression

| repo | start | commits (pushed 2026-12-20; the later pushes are in "After the push" below) |
|---|---|---|
| field-relay-nba | `34a758a49` | `c68d97bd0` the fix, check, harness, fixture, two workflow steps · `3d33e8552` CONTRACTS.md · `feb505357` scope-claims fix · the docs commit that carries this file |
| jubilant-bassoon | `b8ace3e5` | `8657fd39` CONTRACTS.md copy, byte-identical to the relay's (`cmp` identical) |
| field-laboratory | `8e3d3ad6` | `e1537761` the drift sentinel's executor · `c729352b` CC-CMD item 8 (vii) |

## The defect, as measured (read-only, earlier in the session; the lab's CC-CMD item 8 (v) and (vi) carry the SQL and results)

The queue consumer bound `briefs.date` to the UTC day of the job's `enqueuedAt`. A recap first written after 00:00Z (a game that ends after 8 pm ET) was filed under the day
after its game, and `GET /context/date/<day>`, which selects `briefs.date = ?`, did not serve it on its own day. Of the 70 NHL recaps whose game could be read against
`api-web.nhle.com`, 70 were dated the Eastern day plus one and 0 the game's day (and 0 of 70 were on the feed of the game's day). Of the 394 distinct recaps that join to an
ESPN id, 389 were dated the game's day and 5 later.

## What was built

- `src/brief-date.js`: `briefRowDate(job, enqueueDay)`. A real `YYYY-MM-DD` calendar day in `job.gameDay` wins; absent or null keeps the UTC enqueue day as before; a malformed
  one warns `[BRIEF-DATE]` by job id, keeps the enqueue day and never throws. `isGameDay` needs both the pattern and the calendar round trip: V8 parses `2026-02-30` as a valid
  date (it rolls over), so the pattern alone is not enough.
- `src/index.js` (+21/-1): `gameDay` is sent at three of the five `type: 'game-brief'` sites: `wc-result` (`fieldDayOfInstant(game.start)`), `nhl-final` (`fieldDayOfInstant(g.start)`,
  the NHL's `startTimeUTC`) and `cron-game` (`dateKey`, the field day the loop filtered by). `fieldDayOfInstant` is the archive's own plain-Eastern rule, found by search and reused (Rule 62); I had
  started to write a new helper with a 4 am rollback and stopped. The consumer binds `_briefRowDay` in the briefs INSERT's date position.
- **The three records do not move.** `figure_window_records.date`, `prompt_records.date` and `live_check_records.date` keep the UTC enqueue day, because the lab's verifiers read them for
  one UTC date (`scripts/cc-cmd-followup.mjs` reads `/quality/figure-window?date=<yesterday UTC>`). The upsert never rewrote `date`, so rows already written are unchanged.
- `CONTRACTS.md`: a new section `briefs.date` and three sentences corrected (`the same date the briefs row carries` stayed true only for a job that sends no `gameDay`); client copy mirrored.
- **Not built, by design, and named in the check:** `game-complete` (the completion trigger carries only the UTC day of the final transition and no start time; the route's `findGame` is
  best-effort) and `golf-round` (not read). Their rows keep the UTC enqueue day.

## Premises tested (Rule 100), one command each

| premise | command | result |
|---|---|---|
| the consumer binds the UTC enqueue day | read the INSERT; then the check, before the fix | red, **14 of 21** assertions failed (module missing, wiring absent) |
| the ET day of `startTimeUTC` is the NHL's own `gameDate` | `scripts/fixtures/brief-row-date-nhl-70.json`, 70 games read from api-web.nhle.com, through the real `fieldDayOfInstant` | 70 of 70 |
| `verifyPreGameLines` (the prompt record) depends on the briefs row's date | read `src/prompt-record.js:279` | it joins on `game_id`, not date: unaffected |
| `/context/date` reads `briefs.date = ?` | read `src/index.js` ~13313 | `SELECT * FROM briefs WHERE date = ? OR (...)` |
| a mutant that removes the day pattern changes an answer | the harness's first run | **NOT CAUGHT**: the calendar round trip rejects every string the pattern rejects, so it was an equivalent mutant. Replaced by one that removes both (`any string is a day`), caught |
| a premise for the lab verifier: "a recap written on a later UTC day than its date proves the fix" | D1 `field-archive`, `SUM(substr(created_at,1,10) > date)` | **refuted**: 63 of 496 `cron` recaps already satisfy it with this relay unchanged; narrowed to `nhl:`-keyed `cron` rows it is 0 of 108 (lab session doc) |

## Verified, with the artifact

- `node scripts/check-brief-row-date.mjs`: red before, `ok 103 assertions` after. Its coverage line says what it does not cover: the live queue and consumer, and that a production job
  carries `gameDay`.
- `node scripts/mutate-brief-row-date.mjs`: **30 of 30** mutations caught, positive control passes with 103 assertions, comment-only controls pass. Both run in `deploy.yml` and `guards.yml`.
- `node scripts/mutate-prompt-record.mjs`: 99 of 99 after the header change below.
- Full local gate, **coverage said here (Rule 91)**: the `run:` steps of `deploy.yml` and `guards.yml`, 318 `run:` steps (224 in `deploy.yml`, 94 in `guards.yml`; counted by parsing both YAML files), 263 distinct command texts, grouped below by what they are (215 + 10 + 38 = 263).

| what | count | outcome |
|---|---|---|
| steps that are plain local script commands (`node`/`python3`/`bash scripts/...`, `&&`-joined allowed), run in three scratch clones of HEAD | 215 distinct command sets | **211 pass**; 4 not (below) |
| shell steps with no network token in their text | 10 | 3 pass (`STRUCTURAL 4b`, `bracketDelta` probe, `/pl/fixtures` smoke); 6 failed only because `RELAY_SHARED_SECRET` or `RELAY_GH_PAT` is not set here; 1 prints a summary |
| steps that name curl, wrangler, secrets, deploy, OIDC or `${{` | 38 | **not run here**: they act on production or need CI's secrets |

The 4 plain-script steps that did not pass are environmental, each with its line: `check-sport-canonicaliser.mjs --live` and `check-queue-partition.mjs --live` ("RELAY_SHARED_SECRET is not set. This
script will not guess it."), `check-archive-date-keying.mjs` (its self-test passed, 15 of 15 fixtures and `fieldDayOfInstant` agrees with the oracle on 7 start times; its live half stops at "RELAY_SHARED_SECRET must be set"), and
`distribute-relay-secret.sh` (needs an OIDC token; it is a deploy bootstrap, not a check). The ratchet `absence-collapse-ratchet.sh` refuses a checkout not named `field-relay-nba`; it passes in the real tree (`ratchet OK`).
The client's own pre-push checks (absence-collapse over both repos, no-BDL self-test and run, doc-citations self-test and run) all exit 0 against this state.

## Found and fixed during the session (all before any commit left this machine)

- **The scope guard failed on my own new files.** `check-scope-claims.mjs` builds each harness's population with `git grep` over its `SCOPE` words; `mutate-prompt-record.mjs` scopes `promptSite`, and my check
  and harness name the `promptSite` labels of the five sites, so both joined its population. It passed while my files were untracked, which is the case the guard's own note warns about. `feb505357` names the two
  files in that harness's `SCOPE-EXCLUDES` (a comment-only header change; the harness still catches 99 of 99). This is a separate commit and not an amend, because the lab already cites `c68d97bd0`.
- **My first full-gate attempt corrupted the working tree.** I ran the harnesses in parallel in one tree; several mutate `src/` in place and collided (`.mutant-*` files vanished, `index.lock`, "unstaged changes"). Killing the runner left five files mutated
  (`src/analytics-engine.js`, `src/index.js`, `scripts/lib/route-scan.mjs`, `scripts/check-identity-table-collisions.mjs`, `scripts/watch-odds-daily-vs-vendor.mjs`), none of them mine to keep: I read each one-line diff,
  restored them from the index with `git checkout --`, confirmed `git diff` was empty and re-ran my check and harness (103 and 30 of 30) before committing anything. The sweep was then run in three scratch clones, which cannot touch this tree.
- One harness error in `mutate-cbbd-proxy.mjs` (432 of 433 caught, 1 "check crashed or timed out") during that damaged run. Reproduced alone against `34a758a49` and against HEAD: caught in 2.4 s on both (`R17` fails, 531 of 532). It did not recur in the clean sweep.

## Not verified, each with its unblock (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| a production job carries `gameDay` (STAGED) | the relay deployed at 21:44Z (version 95a408f4) but no NHL game has ended after 00:00Z since | an NHL game ends after 00:00Z and its recap is written | the lab's verifier `brief-row-date` (`lab/drift-sentinel.yml`, daily 06:35Z) reads `LANDED`; by hand: `curl -s https://field-relay-nba.jeffunglesbee.workers.dev/context/date/<the game's Eastern day>` lists an `nhl:` `cron` `game_recap` whose `created_at` day is after its `date` |
| the 6 shell steps and 4 plain-script steps named above that need CI's credentials | `RELAY_SHARED_SECRET`, `RELAY_GH_PAT`, an OIDC token are CI's | the push runs `deploy.yml` | the run's step list, read, not assumed |
| game-complete, golf-round | no start time in scope; golf not read | the owner decides how game-complete gets a game day | the check's `site game-complete does not send gameDay` row flips by design when that is built |
| rows already written (70 NHL, 5 later-dated joined) | a D1 `UPDATE` of `briefs.date` needs its own order | the owner orders it | recount: NHL `nhl:` cron recaps filed under their ET day, per the lab census |
| the 38 unmeasured `nhl:` rows, the 5 unread unjoined rows | not read | read by a future census | the lab's `outbox/briefs-date-census-2026-12-20.md` |
| the push, in this order | the owner's yes | the owner says yes | client `8657fd39` first, then the relay, then the lab; `git merge-base --is-ancestor HEAD origin/main` in each |

Push-order note: `deploy.yml` filters on `src/**`, so the first relay push started a deploy, which failed (below); the client's identity check compares CONTRACTS.md byte for byte, so the client copy went first.

## After the push (2026-12-20, 20:18Z to 21:51Z)

| step | what | result |
|---|---|---|
| 1 | client pushed, `7729b6d1..b876596c` (a merge of 13 bot commits, then `8657fd39`) | its `CONTRACTS.md` identity check passed |
| 2 | relay pushed, `dda9fe715..02efb6d02` (a merge of 8 bot commits, then my four) | deploy run 50674947158 **failed** at step 64, the empty-catch ratchet; `Deploy to Cloudflare Workers` was skipped, so production stayed on the 12:57Z build (`ea8a9538d`, A9, without this fix) |
| 3 | lab pushed, `8e3d3ad6..c729352b` | `verify` and `guards` passed |
| 4 | client run 50674910272, attempt 1 | `Smoke Test + Live Verify` failed at Playwright test F10 only |
| 5 | relay guards run 50674947117 | **failed** at steps 56 and 65 |

**Why the first relay deploy failed (two causes, one mine).**
- **Not mine:** the bare empty-catch count was 113 against a baseline of 112 before my push. It rose in an owner-account commit, `247f776dc`, which added a bare `catch {}` on line 23 of `scripts/probe-nfl-coord-sources.mjs`. That commit carried the skip directive, so no gate ran on it. The count was measured on three trees built with `git archive`: 112 at `34a758a49`, 113 at `dda9fe715`, 113 at `02efb6d02`. The owner said "Yes, add it" and `0e6127107` gave the catch a reason comment (comment only, behaviour unchanged); the check then reads 112 and exits 0.
- **Mine:** a sentence in my HANDOFF entry said 38 steps were "NOT run here" beside the name `deploy.yml`. `check-handoff-claims` read it as a claim that `deploy.yml` had never run and found a success at 12:57Z (guards step 56). `f657cc9e8` rewords it to "left to CI"; the extractor now sees 2 claims, not 3.
- **The gap in my local coverage:** in this sandbox `check-handoff-claims` printed "all 3 claim(s) ... still hold", but every claim's run state was `unreadable` (no Actions API), so it never tested the sentence. I reported the six doc guards as passing on that output. Reading the per-claim state lines would have shown it. CI could read the runs and failed it.

**Why the second push did not deploy.** `deploy.yml` starts on `src/**`, `wrangler.toml` or `workers/**`. The fix commits touched `scripts/` and `HANDOFF.md` only, so the push (`7f8d0a3fc..884267d66`, merging two bot commits) started only `Repo guards`. The owner said "Yes, dispatch it", and `deploy.yml` was dispatched on `main` at `884267d66`.

**Done-condition artifacts (Rule 87).**
- Deploy run 50679927120, `884267d66`, 21:06:11Z to 21:44:40Z: conclusion success, **216 of 216 steps success, none skipped**. Step 64 (the ratchet), step 180 (`Deploy to Cloudflare Workers`), step 181 (the deploy gate) and step 214 (the routes this deploy touched still answer) are all success; the `verify` job passed.
- The log says `Uploaded field-relay-nba`, `Current Version ID: 95a408f4-0fce-41a0-8b66-fcbd196ed484` at 21:44:00Z.
- `Repo guards` run 50679785167: 98 of 98 steps success.
- `GET /health` at 21:51Z answers HTTP 200, `RELAY OK ... quality-source=fresh`. That proves the Worker is up, not the brief-row behaviour.
- `c68d97bd0` is an ancestor of `884267d66` (`git merge-base --is-ancestor`).

**The client's F10 failure.** The re-run (owner: "Yes, re-run the failed client job") finished green: attempt 2 passed F10 in 3.6 s, 39 pass, 0 fail, 3 skip, 0 flaky. Attempt 1 failed F10 on both tries with a console error from the `?debug=1` panel's fetch to `api.github.com` ("Permission was denied for this request to access the `loopback` address space"). My push changed only `CONTRACTS.md` in the client and F10 loads the live deployed page. The cause is not established. An earlier docs-only push, `b9ea94f2` at 12-19 21:58Z, failed the same workflow with a different error (a CORS block on the relay's `/rss-proxy`). The re-run also ran the job `Update FIELD current state in repo` (skipped in attempt 1), and a bot commit, `223dd9c8` ("ci: update current state b876596"), appeared on the client's `main` afterwards; I did not read which job pushed it.

**Identity.** The unpushed commits are authored `claude@field.dev` / `FIELD CI`, as the relay's `CLAUDE.md` says. A stop hook asked for `noreply@anthropic.com`; I kept the repo's rule and told the owner; the owner's reply ("Yes, add it and push both") addressed the push and said nothing about the identity.

**Still STAGED (Rule 74).** Verifier `brief-row-date` (`lab/drift-sentinel.yml`) reads `LANDED` only after an NHL game ends after 00:00Z and its recap is written. By hand: `curl -s https://field-relay-nba.jeffunglesbee.workers.dev/context/date/<the game's Eastern day>` lists an `nhl:` `cron` `game_recap` whose `created_at` day is after its `date`. Open decisions are unchanged: how `game-complete` gets a game day, and the stored-row repair.

## Part 2 — Decision 1 built, Decision 2 recorded (2026-12-20, from about 23:00Z)

**Owner order, verbatim:** "Decision 1, option 2. Decision 2, wait then repair". Decision 1 is `game-complete` getting a game day from the archive; Decision 2 is the repair of the rows already written. Everything below is local; the push is held for the owner's own yes.

**HEAD progression:** `9f55612bb` (origin/main, a bot's undeployed-src watch) -> `65e05ff26` (the build) -> `a20afc145` (CONTRACTS.md) -> `cdc52401c` (the `gameDay` line moved to the end of the job, after the sweep found the anchor it broke) -> the commit that carries this part and HANDOFF. Client: `8f97006b` (CONTRACTS.md copy, byte-identical, checked with `cmp`). Lab: `35d923b6` and `26d38e28` (CC-CMD item 8 (viii); the 39-row read).

### Premises tested (Rule 100), one command each, before the build

| premise | one command | result |
|---|---|---|
| the route can use `findGame`, which it already runs | the first two `findGame` predicates over the 76 completion-trigger rows' `game_id` (D1) | **refuted: 0 of 76.** `findGame` matches the archive's own id (`nba_2026-12-20_e401910149`) or an `espn:` prefix; GameDO sends the bare id. A side finding: `debriefCtx` is only set when `findGame` returns a row, so on this evidence the completion recap's debrief context (drama peak, odds, series line) has been null for every GameDO completion. Not traced further, not part of this item. |
| the archive holds a `start_time` for what GameDO sends | by month and sport, `espn_event_id = game_id` joined to both tables, `start_time IS NOT NULL` | NBA 8 of 8, WNBA 24 of 24 (18 `WNBA`, 6 `wnba`), **NHL 0 of 43**, MLB 0 of 1 (not archived; id `espn:8880001`) |
| an NHL game has a twin archive row with a start | same sport, teams and day, other id, for the six latest NHL completions | none: only `nhl_<day>_e<NHLE id>`, `start_time` null |
| the archive row's `date` can stand in for a start | `date` against the Eastern day of `start_time`, rows that have one | holds, 4,331 of 4,331 rows (MLB, CFB, NHL, NBA, MLS, NFL, WNBA, EPL), but **GameDO writes the finalization row with `date` = the UTC day of the final** (the `/archive/game` handler takes `date` from the body) and no late-final NHL or NBA finalization row exists yet to read, so `date` is not a verified source for them; `start_time` is the measured one |
| one ESPN id is one fixture | ids with two distinct non-null `start_time` values | 10 (the full list, under a limit of 12): 1 PGA Tour, 3 `golf_` ids, 2 La Liga, 2 EFL Trophy, 2 MLS, e.g. La Liga 401882849 at 2026-10-10 and 2026-12-09; the build answers a day only when every start falls on one Eastern day |
| the lookup is cheap | `meta.rows_read` of the exact query (id 401910149) | 8,112 rows, `espn_event_id` has no index, once per game at its final |
| WNBA and `wnba` are two games | ids held under more than one `sport` value, and WNBA ids with two distinct start times | 23 ids, all 23 are exactly the pair `WNBA,wnba` (0 other), and 0 of them carry two distinct start times: one game each |
| the archive row exists when the route looks | read in `game-do.js` | **not established.** GameDO fires `/archive/game` and `/journalism/game-complete` together and unawaited. For NBA and WNBA the schedule row (created 10:00:26 for a 20:00Z game, `start_time` set) is there hours before; a row GameDO writes at the final may not be. Either way the fallback is today's behaviour. |

### What was built

- `archiveGameDay(db, gameId, dayOf)` in `src/brief-date.js`: `espn_event_id` in `regular_season_games` and `postseason_games`, rows with a `start_time`; `{ day, reason }` with reason `one`, `none`, `ambiguous` or `unreadable`; a failing read throws to the caller.
- `/journalism/game-complete` (`src/index.js`): before the prompt is built, inside `if (env.ARCHIVE_DB)` and a try that logs `[GAME-DAY] game-complete archive lookup failed (non-fatal)`, calls it with `fieldDayOfInstant`, warns `[GAME-DAY] game-complete <id>: ambiguous|unreadable ...` and sends `gameDay: _gcGameDay` (null when the archive has no day). The consumer is unchanged: null keeps the UTC enqueue day.
- `CONTRACTS.md` (relay and client): `game-complete` moved from "sends none" to "sends it from the archive"; counts and the not-covered line updated.
- Not touched: `golf-round`, GameDO, `findGame`, the consumer, the three records.

### Verified, with the artifact

| command | result |
|---|---|
| `node --no-warnings scripts/check-brief-row-date.mjs` | `ok 124 assertions`; **red 8 of 109 before the code existed**; 15 cases run the lookup's own SQL against in-memory SQLite |
| `node --no-warnings scripts/mutate-brief-row-date.mjs` | 46 of 46 caught (17 new on the lookup and its wiring, 1 retired), positive control 124 assertions; `String(gameId)` is named as an equivalent mutant |
| `node --check src/index.js`, `node --check src/brief-date.js` | syntax ok |
| `git diff --staged` of `src/index.js` | 1 import, 1 block of 17 lines, 1 job field; no other function touched. Callers of what changed: the one route; `briefRowDate`, `isGameDay` unchanged |
| the whole `deploy.yml` and `guards.yml` run list, in three fresh `git archive` clones of `cdc52401c` (each with its own repository, steps run in parallel across the clones, one at a time within each) | 215 distinct plain script command sets run: **211 pass, 4 stop at a secret only the runner holds** (`RELAY_SHARED_SECRET` for `check-sport-canonicaliser --live`, `check-queue-partition --live` and `check-archive-date-keying`; an OIDC token for `distribute-relay-secret.sh`); `absence-collapse-ratchet.sh` insists the checkout directory be named `field-relay-nba` and passes from one so named. 48 steps that are not a plain script command were left to CI. **The first sweep (of `a20afc145`) found one fault of mine:** `mutate-game-brief-finality-forwarded.mjs` anchors the three contiguous lines `isFinal`, `enqueuedAt`, `source` of the game-complete enqueue and my `gameDay` line sat between the first two (anchor count 0 instead of 1); moved to the end of the job in `cdc52401c`, and the whole sweep re-run from fresh clones. |

### Not verified, each with its unblock (Rule 74)

1. **That a production game-complete job carries `gameDay`, and that the row is filed under the game's day.** Blocked by: the push and the deploy, and an NBA or WNBA game that ends after 00:00Z. Verify: `SELECT id, date, created_at FROM briefs WHERE source = 'completion-trigger' AND created_at >= '<deploy time>' AND CAST(strftime('%H', created_at) AS INTEGER) < 5` must show each NBA or WNBA row's `date` one day before its created UTC day. No lab verifier for this path is built.
2. **That the archive row is there when the route looks** (above). Unblock: the same query shows a late NBA or WNBA row dated the day before; a row dated the created day means the lookup missed, and `[GAME-DAY]` is silent for a miss by design (reason `none`).
3. **NHL.** Stays on the fallback: 0 of 43 have a start in the archive. The NHL's own `startTimeUTC` (as `nhl-final` uses) would need the route to fetch it, or GameDO to send it; neither is ordered.

### Decision 2, recorded: wait, then repair

No D1 write. It waits for the lab verifier `brief-row-date` to read `LANDED` (the deploy, an NHL game that ends after 00:00Z, a second distinct probe date, about 2026-12-22). **The reads it also waited for are done (read-only, 2026-12-20; lab `outbox/nhl-recap-date-check-39-2026-12-20.mjs` and its `.out.txt`, commit `26d38e28`).** The `nhl:` rows not in the first 70 number 39 (38 at the census plus 2026020576, written at 20:37Z after it): 39 of 39 answered by api-web.nhle.com, 0 errors, all `OFF`; 25 filed the day after the game, 14 on the game's day, 0 other; all 39 carry the UTC day they were written under and the 25 were written after 00:00Z. With the 70: **95 of 109 `nhl:` recaps are a day late, 14 are not.** The 5 unjoined rows are not games with a day to repair: two golf round recaps (written 21:46Z and 20:16Z), `game_recap_nhl_failed` (a `kv_sweep` row whose game id is the word `failed`; a junk row, not investigated) and two MLB rows for the synthetic game 8880001. The repair set is the 95.

Then one repair under one order: an `UPDATE` of `briefs.date` only, by id, guarded on the old value, a printed plan, an `outbox/` snapshot of the rows first (precedent: `scripts/delete-offday-archive-rows.mjs`), a re-count as the done condition; `figure_window_records`, `prompt_records` and `live_check_records` untouched. The final go on the exact plan is the owner's before the write. **Withdrawn: my caution to leave out the last two days' rows.** The lab verifier reads `/context/date/<yesterday UTC>` once per run (`briefRowDateLanded` and its entry in `scripts/cc-cmd-followup.mjs`) and every row the repair would move ends up on 2026-12-19 or earlier, which is never again "yesterday" after the run of 2026-12-20, so a repaired row cannot read as a false `LANDED`. From the code and the dates; not run on repaired data. Not built: the repair script (it waits on the verifier and the owner's go).

### Read while here: the `golf-round` enqueue site (the lab record called it unread)

Read in `src/index.js` (the golf block of the journalism cycle, every 15 minutes): when `golfData.active` and the round's status matches `complete|official|final`, a KV key `brief:golf:round:<eventId>:R<round>` (TTL 86400) is checked and the job is enqueued with `eventId` `golf_<eventId>_R<round>`, `sport: 'PGA Tour'`, `enqueuedAt: Date.now()`, no `isFinal`, no `gameDay`. So its row is dated the UTC day of the cron tick that first saw the round complete. D1, read 2026-12-20: 23 golf recap rows listed, mostly the tournament's last round (R4, two R5), created 10:30Z to 22:46Z; **2 of the 23 were created after 00:00Z** (2026-11-09 00:15:43Z, round R5, and 2026-10-05 00:31:41Z, round R4), so `date` is the next UTC day for those, probably a day after the round. Not read: which fields `golfData` carries (whether it has the round's own day), and the round's day for those two rows against the archive's golf rows. No change made.
