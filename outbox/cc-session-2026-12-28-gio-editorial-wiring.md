# Session 2026-12-28: the GIO editorial block wired at the two backfills

**CC-CMD:** `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md` (Status DONE 2026-12-29). **Owner decision, 2026-12-28, quoted:** "backfills only, last in priority" (answer to "Wire the block to the backfills only, last in priority?"). Same day, mid-work: "don't re-tread old decisions, always defer to other sessions". Both are applied: the decision is built as given, and where the work met another session's ground (the scoring-era ledger) it was left alone.

**HEAD progression:** `5586a1af` (this session's earlier record) -> merged `b2c1e018` (a parallel session's "undeployed src watch" chore; no file overlap, checked by `git diff --stat HEAD...origin/main` over the files this work touches) -> `604b331b` (the wiring) -> `a063a80f` (manifest regenerated) -> `a63ffc95` (merge with main, deployed) -> the commit that records the live probe.

## What was built

| file | change |
|---|---|
| `src/context-assembler.js` | `archiveGameFields(row, finalizedAt = row.finalized_at)` returns `{ date, finalized_at, espn_event_id }`, exported. Priority 35, budget 240 and the guard are unchanged. |
| `src/index.js` | `executeGameBriefBackfill` and `GET /backfill/game-briefs` spread the helper into their `assembleContext` object. The second backfill's two SELECTs gain `g.finalized_at AS archive_finalized_at` (aliased so `runQualityChain`'s `game.finalized_at` still reads nothing there: scores unchanged). `GET /journalism/context-probe` gains `?archive=YYYY-MM-DD:ESPN_EVENT_ID[,...]` (max 10): per row `found`, `finalized`, `routeStatus`, `editorialBuilt`, `editorialTokensEst`, `editorialKept`, `assembledTokensEst`, and `checked N of M`. A malformed pair is refused before any read. |
| `scripts/check-gio-editorial-wiring.mjs` (new) | Rows W1 to W7; `--mutate` 27 mutants. W2 and W3 evaluate the call literal read out of `src/index.js` for each backfill, so the check holds what the code really hands over. |
| `.github/workflows/deploy.yml`, `guards.yml` | One step each running the check and its `--mutate`, `if: always()` (rule D1). |
| `outbox/gio-editorial-packet-shots-probe-2026-12-28.{mjs,out}` | The 60-match packet probe and its output (the script's own run). |
| `docs/CC-CMD-2026-12-28-backfill-route-dim11-fact.md` (new) | The follow-up the scoring finding needs. |

**Not built, on a measurement:** CC-CMD task 3 (make `statesShooting` see the packet). `src/shot-figures.js` is unchanged. See the CC-CMD's outcome table.

## Premises tried to refute before building (Rule 100)

Each has its command and coverage in the CC-CMD. In short: every finalized `regular_season_games` row has an `espn_event_id` (0 of 7,337 without), and all 260 finalized `postseason_games` rows do not (the guard returns `''` for them); only the editorial builder reads the three handed-over keys (static grep, plus a reviewer's Proxy trace over 12 sport shapes); `wrangler.toml [limits] subrequests = 100000`, so ~21 operations per game at `?limit=50` is nowhere near a limit; the packet's own clauses state no shooting figure (60 of 60 by me, then 2,219 of 2,352 by a reviewer who tried to refute it and found 6 callback quotes about an earlier match, so the claim is worded "about this match").

**One premise the CC-CMD itself carried was wrong:** task 4 said to use `/journalism/context-probe`. Its scoreboard games carry none of the three fields, so the block is `''` there before and after the change. The `?archive=` mode exists for that reason.

## Independent review (workflow `wf_537ac226-742`, three lenses, told to refute)

Run on the first version of the diff. What it found and what was done:

| finding | action |
|---|---|
| Selecting `g.finalized_at` changed `GET /backfill/game-briefs` scoring (+20 on a finalized row, same prose) | the column is aliased; scoring unchanged; row W6 pins the alias; follow-up CC-CMD filed. Not an era bump: that is the finality-dimension work's ledger. |
| W6 passed with the hand-over commented out; counted a nested hand-over; literal denominator "of 6" | comments stripped before every source read; the two backfills' real literals are evaluated (W2, W3); denominator is counted from the file (`6 of 6`). |
| W2 and W3 tested the check's own object, not the one `src/index.js` builds | now read out of `src/index.js` and evaluated. |
| W5 passed with a duplicate registration, a `sports` filter, or a computed priority | all three now fail; mutants M12 to M14. |
| no mutant made W2 the red row | M5, M11, M16 to M20 do. |
| W4 blind to bracket access, spread, destructuring, aliasing | patterns added; mutants M9, M10. |
| W7 title said "never"; regex missed `shots 27-6` | reworded to "about this match"; regex extended; callback carrier recorded (6 of 2,219). |
| probe: no `:` bound as `"undefined"`; empty block did not say why | pairs validated; `routeStatus` added. |
| the review's own probing made 133 of ~1,663 live reads fail with D1 overload | disclosed in the CC-CMD; transient; none retried. |

## Verified here, and what is STAGED

**Verified, with artifacts:** `node scripts/check-gio-editorial-wiring.mjs` 7 of 7 rows; `--mutate` 27 of 27 caught, each red in its intended row; `check-gio-r2-depth` (+ `--mutate`), `check-gio-journalism`, `check-shot-figures` (56 of 56), `check-recap-assembles-context` (+ `--self-test`), `check-bsd-history-context`, `workflow-yaml-check` (310 files, 0 failing), `check-doc-checks-always-run`, `check-no-bdl`, `absence-collapse-ratchet`, `check-empty-catches` at the baseline of 112. The probe's behaviour was exercised offline through the real Worker (fake D1, stubbed fetch): unbound database 503, malformed pairs refused with 0 D1 calls, a found finalized row `editorialKept: true` at 104 estimated tokens, an unfinalized row `routeStatus: 404`.

**Live probe, run 2026-12-29 after the deploy (VERIFIED, no longer STAGED):** `deploy.yml` run 52414244168 on `a63ffc95`: `deploy` success (236 of 236 steps), `verify` success. `GET /journalism/context-probe?archive=` on the deployed relay with six real finals chosen by a D1 query: **`checked 6 of 6`**, `editorialBuilt` true and `editorialKept` true on all six (EPL 100 tokens in 415 assembled, La Liga 170 in 170, Bundesliga 174 in 256, Serie A 93 in 93, MLS 217 in 306, NBA 210 in 420; budget 600). Raw output `outbox/gio-editorial-live-probe-2026-12-29.json`; the table and its bounds are in the CC-CMD. **The real backfill write, run afterwards on the owner's "Yes" (2026-12-29 02:03 UTC):** one `GET /backfill/game-briefs?date=2026-12-27&limit=1`, one brief written for `NBA_2026-12-27_e401910198` (66 words, score 179, `scoring_version` 10, `source = backfill`), and a 15-word run of the stored prose matches that game's editorial packet verbatim; full record `outbox/gio-editorial-real-backfill-2026-12-29.md`. The route's own prompt is not exposed, so this is evidence the packet reached it, not a capture; the route's first pick was an NBA game on 4 of 4 dates, so soccer through this route is not shown. The call sites are held by rows W2 and W3; the first scheduled `executeGameBriefBackfill` tick is their first live use, and what it writes will carry a `Prior`-style editorial section only where the guard passes.

## 2026-12-29, after the real write: the Voice line (owner: "left, yet, mixed in more gracefully")

Built, measured and reviewed as written up in `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md` ("Addendum 2026-12-29"): one pinned line in the editorial packet, only when the packet has an angle to weave, asking for the angles in the writer's own words, no copying a line, no "the archive", "beat thread" or "callback", and a prior brief paraphrased without its score. Clause wording untouched. Row W8 and mutants M28 to M43 (43 of 43 caught, each by its intended assertion); the 60-match live sample reads 145 / 226 / 313 estimated tokens against 93 / 173 / 260 before, and 2,219 saved captures read 58 / 204 / 350 with 0 over the 360 skip line. An offline two-reviewer pass (`wf_f1fa0531-6b1`) found a first draft that told the writer to quote a prior brief, which the quality chain's 2d-score layer retries (58% of real callback excerpts carry a flagged score), a W8 that could not tell "Never" from "Always", and one assertion row that had never failed on its own; all fixed before the first push. **Effect on the writer: NOT measured** (no model call; the route does not expose its prompt). **Post-deploy (VERIFIED 2026-12-29):** `deploy.yml` run 52453416040 on `f5464754` (the Voice line `1940fc2b`, the parallel session's `/nhl-sprites/*` `7e91d1d6`, and the pragma fix `aa633f00`): `deploy` success 236 of 236, `verify` success 19 of 19; Repo guards run 52453416083 on the same commit success. The first push of the Voice line (`14260518`, runs 52442091528 and 52442091489) failed at "No new bare empty catch" for the reason in the next section; nothing deployed from it. Live `GET /journalism/context-probe?archive=` on seven real finals: `checked 7 of 7` (HTTP 200, `outbox/gio-editorial-voice-line-live-probe-2026-12-29.json`), block built and kept in all seven, each editorial block 52 or 53 estimated tokens larger than in the earlier probe (EPL 100 to 153, La Liga 170 to 222, Bundesliga 174 to 227, Serie A 93 to 146, MLS 217 to 270, NBA 210 to 263, NBA 255 to 308), assembled packets 146 to 529 of the 600 budget. The 53 is the Voice line's own size, so the deployed formatter carries it. Seven finals are a sample: the 2,219-packet size census above is the wider measure. **Not measured:** whether the writer obeys the line (no model call; one more real backfill write, which needs the owner's go).

## 2026-12-29, main was already red when the Voice line landed (parallel session's `/nhl-sprites/*`)

After the Voice-line sweep passed 194 of 194, `git merge origin/main` brought in `7e91d1d6` ("feat(nhl): add /nhl-sprites/* 10 Hz proxy and 12s live PBP TTL", pushed 02:58 UTC by the parallel session). Pushing `main` then failed both Deploy RELAY Worker (run 52442091528) and Repo guards (run 52442091489) at one step, "No new bare empty catch": 113 against the baseline of 112.

**Whose it was (measured, not read).** The same check on three trees: `7e91d1d6^` holds at 112; `7e91d1d6` FAILS at 113; my `1940fc2b` holds at 112. The parallel session's own deploy run on `7e91d1d6` (52437195734) failed at the same step, before my merge. So `main` was red from `7e91d1d6`, and the Voice line was never the cause.

**What else is red there (Rule 100).** A failing step skips the rest of its run, so the run could not say. The full 194-step `deploy.yml` sweep on the merged commit `14260518` (in a separate worktree) passed 192 and failed 2. One is the empty catch. The other, `deploy#67` absence-collapse ratchet, failed in 0.0 s because the ratchet refuses a checkout directory not named `field-relay-nba` (mine was `wt-merged`); rerun in a correctly named worktree it reads `ratchet OK`. So one real failure, not two. Route provenance, the NHL whitelist and every other gate passed on the merged commit.

**Fix (comment only).** The catch is `try { const b = JSON.parse(text); frames = ... } catch (_) {}` in the `/nhl-sprites/*` handler. Read from the code: `frames` starts `null`, and the response spreads `X-NhlSprites-Frames` only when `frames !== null`, serving `text` unchanged either way. A `// catch-ok:` pragma carrying that reason is on the same line, the form the check's own header says it honours; no behaviour changed. Before: 113 and FAIL. After: `bare holds at the baseline of 112` and the ratchet passes. The baseline was NOT lowered or raised. If the parallel session fixes the line another way, theirs replaces this comment.

## The gate sweep, and what it found (Rule 77: investigated, not explained)

`node scripts/gate-sweep.mjs --run --workflow deploy.yml --no-runner` on the committed tree `46a1936f`: **194 of 194 local steps ran, 192 passed, 2 failed** (`deploy#94` route provenance manifest matches the code; `deploy#95` the provenance stamp moves only when the provenance does). Cause, by running the same check at `origin/main` (`0238bb1e`, PASS) and at my HEAD (FAIL: `src/route-provenance.js is stale`): my `GET /journalism/context-probe` change moved what the route reads. The regenerated manifest differs in exactly two lines, the generation timestamp and `"/journalism/context-probe": { k: "upstream", s: "d1:ARCHIVE_DB + r2:FIELD_DATA + site.api.espn.com" }` (it was `site.api.espn.com`), which is true of the new archive mode. Committed as `a063a80f`; the provenance steps rerun through the sweep itself (`--only rovenance`): 3 of 3 passed, verdict PASS. The first sweep run, on the uncommitted tree, stopped at step 30 with `moved HEAD` because I committed while it ran; that was my doing, not a gate, and the run above is the clean one.

**A push-order finding.** I pushed the work branch `claude/gracious-mendel-u4y5f4` BEFORE `main`, as a backup. The relay's `auto-merge-stray-branches.yml` merged it into `main` within minutes (`97ba8539`, by `github-actions[bot]`), so `main` held `604b331b` (the wiring, without the manifest fix) for about 20 minutes. No deploy ran for that merge: a push made with `GITHUB_TOKEN` starts no `push` workflows, and `deploy.yml` last ran at 20:45 UTC. Nothing was served from it. The order that works is `main` first, then the branch (the branch is then already contained). The deploy for the real push is run `52414244168` on `a63ffc95`.

## Carry-forwards, each with a home

- Scoring input for the second backfill: `docs/CC-CMD-2026-12-28-backfill-route-dim11-fact.md` (needs an era; the owner's or the finality-dimension session's).
- The registry `sports` keys against the archive's labels (La Liga, Serie A, Ligue 1, the European cups, the EFL and the FA Cup get no `soccer_xg`, no ESPN summary at the backfills): added to the editorial CC-CMD as finding 2.
- A packet "smaller share of the shots" beside a module line "State no shot count" (2 of 12 packets): the same finding, latent until that mapping changes.
