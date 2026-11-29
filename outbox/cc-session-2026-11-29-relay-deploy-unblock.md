# CC session 2026-11-29: the relay has not deployed since the Phase 3 commits, and why (Rule 67)

**Task.** A handoff from the field-tonight session (pasted by the owner, 2026-11-28) said the relay's Phase 3 journalism commits (`3c3654ad`, `a9f509a1`, `b0b0a806`, `3d80105c`) were "pushed to main ... unit-tested locally ... not yet observed against live D1/proxy cron execution" and asked the next session to confirm a live cron cycle. Premise first (Rule 100): were they deployed at all?
**Branch:** main, no PR.

## 1. What was read, before anything was changed

- The four commits are on main and the handoff's local claims hold: `node --check src/index.js`, `scripts/game-line-test.mjs` (6 assertions) and `scripts/pre-game-batch-test.mjs` pass on current main.
- **They were not deployed.** `Deploy RELAY Worker` runs 1135 (`3c3654ad`), 1136 (`a9f509a1`), 1137 (`b0b0a806`), 1138 (`3d80105c`) and 1139 (`7059f653`) all concluded failure, as did the dispatch run 1134 of 2026-11-27 19:23Z. The deploy job's step "Deploy to Cloudflare Workers" was skipped in each. The last green deploy is `2df6cd8`, 2026-11-27 09:02:59Z (from the undeployed-src watch's log). So there was nothing live to observe, and the handoff's "pushed to main" meant pushed, not deployed.
- The first red step of run 1138 is step 107, "Courier secret syncs carry variables, not values". A failing pre-deploy gate skips every gate after it (steps 108 to 137) and the deploy, so **everything after it was unexercised on these commits**.

## 2. Four gates, each hidden behind the one before it

Reproduced locally (not a sandbox artefact: each exits 1 on a clean tree and reads its own reason), then fixed one at a time, each with the gate shown failing and passing.

| gate | why it was red | fix | commit |
|---|---|---|---|
| Courier secret syncs carry variables, not values | `.github/workflows/set-field-tonight-secret.yml` (`82fa59b5`, 2026-11-27) calls the Courier and was never added to the gate's scanned list, so "every workflow calling the Courier is scanned" failed | added to `WFS`; new self-test case 1c, because cases 1 and 1b mutate the first match in the joined text, which is deploy.yml's | `ci: the Courier gate scans the field-tonight one-shot...` |
| The brace counter reads structure, not prose | `/archive/` reached 1501 lines against a 1500-line scan window; the gate's own margin line said `-1 line(s) of headroom` | window 2000 (486 lines of headroom, printed by the gate); the gate's two literals; the truncation harness's anchor; `src/route-provenance.js` rebuilt as `check-route-provenance.mjs` instructs (diff: timestamp, `t: 1` dropped from `/archive/` and `/mcp`, count comment 2 to 0; the source lists are byte-identical) | `fix: the route-body window is 2000 lines...` |
| A partial route parse says so in the manifest (the harness) | after the window change M2, M3 and M4 went NOT CAUGHT: they were written when two routes really were truncated and depended on the live manifest being partial | M2 to M4 now force truncation (window 200, manifest rebuilt from the unmutated builder, a PREMISE check that the manifest carries a flag); all four caught; the premise check shown to fire with the forcing window at 5000 | `fix: the partial-read mutations force truncation...` |
| no individual-competitor event reaches the archive catch-up or the slate prompt | its self-test case "dropping individual from the sweep's loop head is detected" failed: `3c3654ad` gave the journalism-queue loop the same loop head, and the check used the FIRST such head, so dropping `individual` from the sweep still read as destructured. The real check had become blind to the deletion it exists to catch | follow the loop head nearest before the sweep's own fetch; self-test 14 of 14 | `fix: the individual-sports sweep check follows the loop that makes the fetch...` |
| HANDOFF still describes this repository | no close-out since 2026-11-27 (6 work commits post-date it by more than a day) | the close-out that carries this session doc | this commit |

## 3. The Phase 3 diff, read before any deploy (Rule 59; read, not built here)

All four commits are authored `Antigravity <noreply@github.com>`, not the repo's `FIELD CI` identity (the CLAUDE.md convention). What I checked:
- **Rule 5 (archive failure never breaks the cycle):** the new pre_game writes, the single-call path and the batch, sit in try/catch (`[GAME-BRIEF-ENQUEUE] ... non-fatal`, `[PRE-GAME-BATCH] failed (non-fatal)`).
- **Rule 47 / ADR-002:** the briefs are factual ("No predictions" in the prompt, a prediction regex in the validator); `buildGameLine` adds records, AP rank, odds, linescores and notes from the ESPN event it already holds; no new external fetch.
- **Callers (Rule 13):** `buildGameLine` has two call sites in `src/index.js` (8880, 9855), both unchanged in arguments; `computeLiveGameHash` one.
- **A finding the handoff does not state:** a brief that fails `validatePreGameBrief` is "not written", and the handoff says "not retried". What the code does is retry it on the NEXT cycle: `_pgDeferred` is built from games that have no D1 `pre_game` row, so a game whose brief keeps being rejected is re-batched every 15 minutes. The cost is bounded (at most one call per sport per 12 games per cycle) but it is not zero, and it is unmeasured. It is the first thing to read in the live data (below). A negative cache (a KV key per game id and hash with a TTL) is the fix if the rejection rate is not small; not built here, not asked for.

## 4. Verification

**Verified here:** each gate above, shown red and then green; the harness mutants (brace 5 of 5, truncation 4 of 4); the full pre-deploy gate list run locally before and after (before: 127 passed, 3 failed besides the Courier one; the three failures are the rows above). **Not run here:** the five pre-deploy steps that need secrets or network (`SKIP-secret/expr` in the local runner); they run on the runner.

## 5. Open, with unblock criteria (Rule 74)

1. **The deploy.** These commits touch `scripts/**`, `src/route-provenance.js` (a deploy-trigger path, so the push of this change triggers `deploy.yml`) and docs. Unblocked when: the push's `Deploy RELAY Worker` run is green, including "Deploy to Cloudflare Workers" and "Deploy gate - confirm relay is live". Verify: `get_deploy_status` / the run's jobs; the undeployed-src watch's next log reads `commits unbuilt : 0`.
2. **The live observation the handoff asked for.** Blocked by: item 1. Unblocked when: a journalism cycle has run on the deployed code (every 15 minutes) and D1 has `briefs` rows with `brief_type = 'pre_game'` written after the deploy. Verify (read-only, ARCHIVE_DB): `SELECT model, COUNT(*) FROM briefs WHERE brief_type='pre_game' AND created_at > '<deploy time>' GROUP BY model` expects real `X-FIELD-Model` values and few or no `proxy-model-unreported`; and the worker log line `[PRE-GAME-BATCH] N written, M not written, of K deferred` gives the rejection rate (N and M).

## 6. Update — Phase 3 live read #1 (2026-11-29 10:50Z; read-only, no credits)

**Method.** Cloudflare D1 tool, database `field-archive` (`cc49101c-0569-4d41-8e7a-be139cde4f26`), SELECT only. Deployed commit `478cdc74`; `Deploy RELAY Worker` run 46229357841: deploy job success (05:29 to 05:39Z), verify job success (05:40Z), every step success in the job list. Queries are the three the scheduled task carried, plus a sample read, a postseason read and a read of the two game rows quoted below.

**1. Rows written by the new code** (`brief_type='pre_game' AND created_at > '2026-11-29 05:40:00'`): **43**. 42 at 10:01 to 10:02 (the 10:00Z seed's first cycle), 1 at 10:47:39. None between 05:40 and 10:01, which fits: the game rows are created by the seed (the two rows read below were created 10:00:35 and 10:00:43). Per sport: NBA 10, NFL 10, EPL 6, La Liga 4, Serie A 4, Bundesliga 3, Ligue 1 3, NHL 2, EFL Championship 1. All `source = 'cron'`.

**2. Model values.** 43 of 43 `gemini-3.1-flash-lite`; **0 `proxy-model-unreported`**. A real `X-FIELD-Model` reads the same as the old literal, so this is the absence test, not a new string: the proxy reported a model on every batch call that wrote a row.

**3. Coverage** (`regular_season_games`, `date='2026-11-29'`, `home_score IS NULL`, joined to `briefs` on `espn_event_id`): **43 games, 43 with a pre_game brief, 0 without**. NFL 10/10, NBA 10/10, EPL 6/6, Serie A 4/4, La Liga 4/4, Ligue 1 3/3, Bundesliga 3/3, NHL 2/2, EFL Championship 1/1. `postseason_games`: 2 rows (MLS Cup Playoffs), 0 with a brief. Both rows have `espn_event_id` and `start_time` NULL (created 2026-11-09), and the batch writer takes non-playoff scheduled games from the ESPN scoreboard (comment above the `_pgDeferred` loop in `src/index.js`), so they are outside this path. Not a Phase 3 defect.

**4. Rejection share: small.** Unwritten after the first pass: 1 of 43 (2.3%); now 0 of 43. The one was Arsenal v Man City (EPL `401878753`): written 10:47:39, so it was batched again at least once. Why it missed the first pass is NOT known: a rejection is logged to the Worker console as `[PRE-GAME-BATCH] <id> not written: <reason>`, which this session cannot read. The 25% bar for the negative cache is nowhere near: **do not build it.** Limit of this reading: one seed, one day, 43 games; a game that appears later in the day is not covered.

**5. Samples read against `validatePreGameBrief`** (`src/pre-game-batch.js`: 30 to 700 characters, names a team, no banned phrase, no prediction wording, no cross-sport word from a short list, and every `N-N` token must appear in the game data). Read: NBA 10, NFL 10, EPL 6, Serie A 4. All 30 name a team and none predicts. Quoted:

- NBA `401910059`: "Winless in nine road games this season, the Clippers visit Chase Center to face a Warriors team holding an 8-1 home record this season. Darius Garland averages 20.6 PPG this season for Los Angeles, while Yaxel Lendeborg leads Golden State with 18.9 PPG this season. Coverage airs on ClipperVision."
- NFL `401873087`: "Joe Burrow enters this matchup with 29 passing touchdowns this season, while Tyler Shough has recorded 16 passing touchdowns this season. The 7-3 Bengals host the 3-7 Saints at Paycor Stadium on CBS. DraftKings lists Cincinnati as a 9.5-point favorite with an over/under of 47.5 points for this game."
- EPL `401878753` (the late one): "Erling Haaland has scored 9 goals for Manchester City this season, while Martin Ødegaard has recorded 3 goals for Arsenal this season. Arsenal enters this match at Emirates Stadium with a 9-1-1 record this season, while Manchester City holds a 7-1-3 record this season on USA Net."
- Serie A `401874992`: "Vasilije Adzic leads Sassuolo with 3 goals this season, while Kevin De Bruyne paces Napoli with 4 goals this season. Napoli enters Mapei Stadium as a -140 favorite against Sassuolo. CBSSN broadcasts this matchup between the 5-3-4 Napoli side and the 2-2-8 Sassuolo squad with an over/under of 2.5."

**What the gate does not see (7 of the 30 read).** The gate checks `N-N` tokens only; a single figure (PPG, yards, goals, a line) is never checked against the data, and nothing checks that a sentence makes sense:

- NFL `401873092`: "Fox broadcasts this matchup featuring 3 shots on goal equivalents for team efficiency." (a soccer and hockey figure in an NFL brief).
- NFL `401873088`: "Malik Nabers leads the Giants with 747 receiving yards this season, trailing Jonathan Taylor's 760 rushing yards this season." (a receiving total set against another team's rushing total).
- NBA `401910056`: "both teams enter the contest with identical 12-6 or 12-7 records" (both tokens are in the data, so the figure check passes; the sentence is incoherent).
- Soccer, 4 of the 10 read: "an over/under line of 2.5 goals this season" (EPL `401879229`, `401879231`, `401879224`; Serie A `401874994`): a single-game line labelled as a season figure.

Checked and cleared: NFL `401873085` says "Reliant Stadium"; the game row's `venue` column says "Reliant Stadium", so that is the data, not an invention. The cause of the four "over/under ... this season" lines was not investigated (Rule 100: no cause is claimed).

**6. Open, with unblock criteria (Rule 74).** (a) The gate's blind spot above. Nothing built here. The owner answered "Yes, file, shots on goal is also for hockey" on 2026-11-29, and the work is filed as `docs/CC-CMD-2026-11-29-pre-game-gate-single-figures.md` (the gate; the term table is sport-aware, so hockey keeps "shots on goal") and `docs/CC-CMD-2026-11-29-pre-game-prompt-window-leak.md` (the cause, which no one has shown). Verify: re-read the sample (`brief_type='pre_game'`, `created_at > '2026-11-29 05:40:00'`) and count briefs matching `shots on goal` in non-soccer sports and `over/under` followed by `this season` in soccer; both should be 0. (b) A second observation on a later seed, to put a second point behind "the rejection share is small"; not scheduled.

**Provenance of the Phase 3 commits (owner, 2026-11-29).** (a) The owner confirmed that commits authored `Antigravity` are Gemini sessions, used while Claude's usage limits are near full; the Phase 3 commits (`3c3654ad`, `a9f509a1`, `b0b0a806`, `3d80105c`) are therefore Gemini-authored, reviewed here by reading (section 3), not rebuilt. (b) A Gemini session does not run this repo's pre-deploy gates the way a Claude Code session is told to, so "pushed to main" from one of them is not evidence of a deploy; the check is the `Deploy RELAY Worker` run's conclusion, which is how the four hidden red gates (section 2) went unnoticed for about 30 hours.
