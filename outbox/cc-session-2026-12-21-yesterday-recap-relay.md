# Session 2026-12-21: the yesterday catch-up asks for the recap of an NBA final that has none (ruling R1(a))

Owner order: "All picks approved" (2026-12-21), which answered ruling R1 of the laboratory's finality-dimension CC-CMD (`docs/CC-CMD-2026-08-23-finality-dimension.md` there, ask A1 follow-on): route (a), the yesterday catch-up enqueues the recap it now omits, "after its own probe"; the `isLiveHours` gate is not touched; routes (b) and (c) are not taken. BUILD-ON-A: no new CC-CMD. The change touches the block that `docs/CC-CMD-2026-12-21-finalize-single-source.md` (another session's, OPEN) Task 2 will replace, so the finding is added there (three lines) and its Status was read first.

HEAD at start: relay `c2ea4efc4` (local `main`; `origin/main` was `55aa8cafe`, so one local commit is unpushed). Build commit: `cae321c81` (local, unpushed). Source: `src/yesterday-recap.js` (new), `src/index.js` (+8 lines: one import, one guarded call). Not deployed, not pushed.

## Probe block (run before writing; Rule 87 and Rule 100)

All reads on 2026-12-21 from `ARCHIVE_DB` (`field-archive`), read-only SELECTs.

| premise | the one command | result |
|---|---|---|
| the gap is 55 of 89 games | `SELECT COUNT(DISTINCT espn_event_id)` over `regular_season_games`, `sport='NBA'`, `date` 2026-12-06..12-19, then a `NOT EXISTS` on `briefs` | **the denominator was rows, not games: 89 rows are 86 distinct games; 55 of 86 have no recap.** For 12-06..12-20: 100 rows = 96 distinct games, 58 without a recap |
| a recap may exist under another id form | the same query against `game_recap_nba_<id>`, `game_recap_nba_espn:<id>` and the canonical form | **refuted: none of the 58 has a recap under any form.** All 38 NBA recaps carry `game_recap_nba_<bare id>`: 34 `source='cron'`, 4 `source='completion-trigger'` |
| the unrecapped games all finalized late | `finalized_at` of the 58 | **confirmed: every one was finalized at the 10:00Z tick** (the live-hours catch-up), none by GameDO at the final whistle |
| the yesterday catch-up writes a brief | read `[ARCHIVE-YDAY]` in `src/index.js` | **refuted: it writes the game row only.** The dead-hours `finalizeYesterday` (`src/archive-finalize.js`) writes no brief and makes no model call either |
| a recap writer exists that a catch-up can call | read `/journalism/game-complete` and its caller GameDO | **confirmed: one writer.** It builds the prompt with debrief and sport context, takes `gameDay` from the archive row, enqueues `source:'completion-trigger'`, `isFinal:true`, and always answers 202; POST is open to the Worker by the exemption line in the fetch handler |
| the consumer's id is the id the catch-up must test | read the INSERT bind in the queue consumer | `${_jobBriefType}_${sport lowercased}_${job.eventId}`; `ON CONFLICT(id) DO UPDATE` overwrites `brief_text`, so the step reads the primary key first and never asks twice for a stored recap |
| a duplicate game row explains some of the gap | `GROUP BY espn_event_id HAVING COUNT(*) > 1` | **found a different thing:** 4 NBA games have two `regular_season_games` rows (for example 401910149, "Nets" and "Brooklyn Nets"), one from GameDO and one from the catch-up. Not fixed here (Rule 69); recorded in Carry-forwards |

Coverage (Rule 91): NBA only, 2026-12-06..12-20 (the dates the table holds), 96 distinct games. NFL, NHL and the other leagues were NOT counted, so the build is scoped to NBA (`RECAP_CATCHUP_LABELS = ['NBA']`); another league needs its own count first (Rule 100).

## Built

- `src/yesterday-recap.js`: `enqueueYesterdayRecaps(env, finals, deps)`. For each NBA final, sorted by event id: read the primary key `game_recap_nba_<id>` from `briefs`; present means done. Otherwise read the KV key `recap-catchup:<id>` (48 hours); present means asked already. Otherwise, up to 4 per tick, POST the game's body to `/journalism/game-complete` with the GameDO body keys (`sport, gameId, home, away, homeScore, awayScore`, scores as numbers), and on an ok answer write the KV key. A failed read skips the game rather than asking blind. It never throws and returns its own tally (`finals, candidates, haveRecap, deduped, enqueued, capped, errors, skipped`).
- `src/index.js`: the import, and one call inside its own `try` directly after the `_ydayFilled` log line of the live-hours yesterday catch-up. A failure logs `[RECAP-CATCHUP]` and never breaks the catch-up (Rule 5). `const isLiveHours = hour >= 10 || hour <= 2;` is unchanged.
- `scripts/check-yesterday-recap.mjs`, `scripts/mutate-yesterday-recap.mjs`, one step in `deploy.yml` (after the dead-hours finalize step) and one in `guards.yml`.
- `docs/CC-CMD-2026-12-21-finalize-single-source.md`: the note that Task 2 must move the call with the block.

Why this route and not a new writer: one prompt builder and one writer already exist and are exercised nightly; a second would be a second place for the id form, the prompt and `gameDay` to drift. Why the trigger is "no recap row" and not "this block filled the row": the dead-hours finalize pre-fills rows, so "I filled it" would never fire for them. Why the live hours only: the gate is the 2026-07-16 dead-hours ruling and stays; the recap appears at the 10:00Z tick instead of never.

## Verified

1. **Red first (Rule 90).** Before the wiring, the new check failed on exactly the seven wiring clauses and passed the pure-function ones; after the wiring: `check-yesterday-recap: ok`.
2. **31 mutations, 31 caught, 0 not** (`node scripts/mutate-yesterday-recap.mjs`, restored from `.mutbak`, each anchor asserted unique and applied; the first run read 30 of 31 because the id-template anchor occurred four times in the source; the anchor, in the check and in the mutant, was moved to the INSERT bind where it is unique).
3. **Replay over real data** (`ARCHIVE_DB`, 2026-12-20, 10 distinct NBA games, 7 with a recap): tick 1 asked for the 3 without (`401910156 Pistons @ Celtics 115-118`, `401910157 Warriors @ Bucks 116-101`, `401910158 Pacers @ Clippers 132-124`), `haveRecap 7`, `errors 0`; tick 2 asked for none (`deduped 3`). One day, ten games, archive names and scores; it proves the arithmetic of the step on real rows, not the deployed behaviour.
4. `node --check` on both source files; `workflow-yaml-check` 299 files, 0 failing; the timeout and `if`-evaluation checks ran.
5. **Gate sweep** (every plain `node scripts/...` command of `deploy.yml` and `guards.yml`, run in two isolated trees, mine against clean HEAD): **399 of the 401 distinct lines of `deploy.yml` and `guards.yml` that name `node scripts/`** (305 as plain commands, 94 as one-line `run:` steps and `&&` chains; the other 2 contain a pipe or a redirect and were not run), each run in an isolated `git worktree` of HEAD with my 7 files overlaid and again in a clean worktree of HEAD, the tree reset (checkout, clean) before every command. Not covered: any step that runs a script without the text `node scripts/` (`bash`, `npm run`, `python`, inline `node -e`), and the workflows other than these two. Results:
   - Plain 305: **300 pass in mine, 302 at HEAD.** The 6 that differ: `check-yesterday-recap` and `mutate-yesterday-recap` do not exist at HEAD (MODULE_NOT_FOUND there) and pass in mine; four mutators (`mutate-odds-attribution`, `mutate-provenance-stamp-stability`, `mutate-team-key-substitution`, `mutate-fill-spend`) fail in mine and pass at HEAD, and pass (exit 0) when run in a worktree where my change is a commit instead of an uncommitted diff (three of them print "src/index.js has unstaged changes" or "is dirty; refusing to mutate"; the fourth prints "an UNMUTATED copy ... is red" and passes the same way once committed; the mechanism of that fourth was not read). One fails in both, `mutate-cbbd-proxy`, by timing out at 600 s with four commands running at once; run alone in a clean worktree with my change committed it ended **433 caught, 0 survived, 0 harness errors, 0 not applied, exit 0**, in 16 min 32 s.
   - Chained and one-line 94: **87 pass in mine, 91 at HEAD.** 4 differ, all the same refusal on an uncommitted diff (`mutate-staged-verdicts-fifa-rankings`, `mutate-staged-verdicts-nhl-live-shape`, `mutate-fifa-rank-names`, `mutate-staged-verdicts-nba-oncourt`), and all 4 pass (exit 0) with my change committed. 3 fail in both for a missing `RELAY_SHARED_SECRET` (`check-sport-canonicaliser --live`, `check-queue-partition --live`, `check-archive-date-keying`): they read the live relay and cannot run here; they are the same at HEAD, so they show nothing about this change.
   - The first attempt at this sweep ran six commands at once in ONE tree, and many mutators rewrite `src/index.js` in place; it left a deleted line in `src/index.js` (the POST exemption of `/journalism/game-complete`), a mutated `scripts/watch-odds-daily-vs-vendor.mjs` and about 90 temp trees. All of it was reverted with `git checkout` and the temp trees deleted, the wiring re-applied from a script that asserts its anchors are unique, and `git diff --stat` read 8 insertions in `src/index.js` before the sweep above was run. That first result was discarded, not used.

## Not verified

- **Deployed behaviour.** Nothing is pushed or deployed. No live night has been read.
- **The model call.** The route always answers 202 and swallows its own errors, so a swallowed failure is not retried inside the 48-hour window; the check pins that a refused or thrown route is counted, not that the route's inner failure is seen.
- **Other leagues.** Not counted, not built.
- **The recap text.** This step enqueues; what the quality chain does to a recap that arrives with `source:'completion-trigger'` was not read in this session.

## Done condition (to be run after the deploy, on the first night; Rule 87)

`SELECT COUNT(DISTINCT g.espn_event_id) FROM regular_season_games g WHERE g.sport='NBA' AND g.date = <the Eastern day just finished> AND NOT EXISTS (SELECT 1 FROM briefs b WHERE b.id = 'game_recap_nba_' || g.espn_event_id)` returns 0 by the end of the 10:00Z tick plus the consumer delay, and the worker log for that tick holds a `[RECAP-CATCHUP]` line with `enqueued` equal to the number of games that had none. A tail that returns more than 0 names the games the route swallowed.

## Carry-forwards

1. Push and deploy: need the owner's yes (the two run together with the CONTRACTS commit).
2. Duplicate `regular_season_games` rows for one `espn_event_id` (GameDO row plus catch-up row, 4 games in 12-06..12-20). Not in scope of R1; add to the covering CC-CMD only if the owner wants it.
3. When `docs/CC-CMD-2026-12-21-finalize-single-source.md` Task 2 lands, `scripts/check-yesterday-recap.mjs` goes red until its anchors move with the call. That is the intended signal and is written into that CC-CMD.
