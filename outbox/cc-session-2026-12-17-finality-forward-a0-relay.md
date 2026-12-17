# Session 2026-12-17: ask A0, the queue consumer hands Dim 11 the fact it holds

**Scope.** `field-relay-nba`, the `type: 'game-brief'` route of the queue consumer in `src/index.js`, and `src/journalism-quality.js`.
**Source of the ask.** field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, "Follow-up 2026-12-17", ask A0 (finding F1). Owner order: "build A0 locally and hold the push".
**Status: A0 PUSHED AND DEPLOYED; A0c AND A0b BUILT LOCALLY (two commits), PUSH HELD.** Built and committed locally first (owner: "build A0 locally and hold the push"); pushed to `main` as `8634b8e` at 2026-12-17T14:27Z on the owner's "Yes"; `deploy.yml` run 50075814324 finished `success` at 15:09:05Z.
**HEAD progression.** base `8bae8c0` -> rebased onto `0fcd9d0` at push -> `8634b8e`.

## What was wrong

`scoreProse` reads Dim 11's fact from `opts.game.finalizedAt` and from nowhere else (`src/journalism-quality.js`, the `dim11` line): truthy means the game is over, an explicit `null` means it is not, the key absent means the dimension abstains at 10 of 20. The queue consumer's game-brief route built `game` inline with no `finalizedAt`. On the path that writes the desk's per-game briefs the dimension abstained on every row, while `job.isFinal` (ESPN's `status.type.completed`, already used a few lines below to classify the archive row as `game_live` or `game_recap`) was in the same scope.

## What was built

| file | change |
|---|---|
| `src/journalism-quality.js` | `gameFromBriefJob(job)`: three-valued map. `isFinal === true` gives `finalizedAt: true`, `=== false` gives `null`, anything else omits the key (so an unsent flag keeps abstaining). `true` is a flag, not a made-up timestamp. |
| `src/journalism-quality.js` | `SCORING_ERAS` entry 7: an INPUT change, SCALE and the 294 total untouched. States the per-row effect (+10, 0 or -10), the population reached, and what is NOT measured. |
| `src/index.js` | the import, and the game-brief route's call: `game: gameFromBriefJob(job)` in place of the inline literal. |
| `scripts/check-scoring-era-recorded.mjs` | `EXPECTED_ERA_FOR_FINGERPRINT` 6 -> 7, with the reason (the fingerprint did not move; the constant tracks the current era). Run first with the era present and the constant at 6: it went red (`CURRENT_SCORING_ERA is 6, got 7`), then green. |
| `scripts/check-game-brief-finality-forwarded.mjs` (new) | 31 assertions, below. |
| `scripts/mutate-game-brief-finality-forwarded.mjs` (new) | 20 mutants over the helper, the scorer, the chain, the era record and the call site; controls on both files. |
| `.github/workflows/deploy.yml` | one gate step running both scripts, beside the Dim 11 step, `if: always()` like its neighbours. |

## Premises, each with the one command that tried to refute it (Rule 100)

| premise | command | result |
|---|---|---|
| only `scoreProse` reads `finalizedAt` | `grep -rn "finalizedAt\|finalized_at" src scripts` | one reader (`journalism-quality.js`, dim11); one existing writer (`index.js`, the backfill, passes `game.finalized_at ?? null`) |
| the key changes what is served | `runQualityChain` under key absent / `null` / `true`, same stub proxy | text, retries, layers fired and proxy calls identical; scores 173 / 163 / 183 (probe) and 194 / 184 / 204 on the check's fixture |
| something that selects by `quality_score` is moved | read `index.js` 9797 / 9807 and 15617 | the voice-exemplar reader selects `brief_type = 'slate'` only; `/backfill/brief-scores` is a manual rescore. Game briefs feed neither. |
| unsent must keep abstaining | score the same prose with the old inline literal and with `gameFromBriefJob` on a job with no `isFinal` | equal (assertion 21) |
| `isFinal` is on every job | `grep "type: 'game-brief'"` and each site's fields | **no.** Of five enqueue sites only the 15-minute cycle (`index.js` ~10240) sends it. WC26 (~3622), NHL result (~5534), golf (~9616) and game-complete (~20070) do not, and still abstain. |

## Verified, and how

- `check-game-brief-finality-forwarded.mjs`: 31 assertions pass. The four corners through the real scorer move by exactly +10 / -10 against the abstaining baseline; no-reading prose does not move; the chain returns the same text, retries, layers and proxy calls under all three shapes; the call site passes `gameFromBriefJob(job)` and the import exists.
- `mutate-game-brief-finality-forwarded.mjs`: **20 of 20 caught**, each by the row named for the property it breaks; both controls (unmodified copy, comment-only copy) pass for both files; the tracked tree's `git diff` hash is identical before and after.
- Neighbouring guards, run locally: `check-no-bdl` 0 hits, `check-scoring-era-recorded`, `check-scale-matches-implementation`, `finality-agreement-check`, `margin-agreement-check`, `check-game-recap-classification`, `check-opts-keys-are-read`, `check-name-graph`, the prompt and prose scope checks: all pass.
- Sweep of the deploy gate's scripts that read `src/index.js` or the quality module: 136 non-mutation scripts, 134 exit 0. `check-empty-catches` showed a usage error when run bare and passes with the workflow's own arguments (bare holds at the baseline of 112). `check-archive-date-keying` stops at `RELAY_SHARED_SECRET must be set`, which this container does not have; it is not read by this change.
- The other 28 mutation harnesses in that set were meant to run serially. **Four ran** (`mutate-afl-journalism-context`, `mutate-afl-round-discovery`, `mutate-bsd-club-capture-leagues`, `mutate-bsd-game-join`), all exit 0. The sweep was stopped during the fifth (`mutate-cbbd-proxy`, still running after six minutes) by me, and the other **24 were not run**. The reason it was safe to stop: a grep over `scripts/` for the lines this change edited (the import line, the `runQualityChain(jobPrompt,` call, its option lines) and for `journalism-quality` in any `mutate-*` script finds only this change's own two scripts, so no other harness anchors on text that moved. That is an argument, not a run; a runner executes them on the push.

## Not verified, not measured

- ~~The deploy gate on a runner~~ READ 2026-12-17: see "Read on the runner" below.
- **The shift in the stored mean.** The population is known (D1 `field-archive`, `source = 'cron'`, from 2026-12-10, read 2026-12-17: 332 `game_live` rows averaging 186, 234 `game_recap` rows averaging 182.4, all era 6). The effect on those rows is not measured: `game_recap` holds jobs that sent no `isFinal`, so the share with a fact set is not recoverable from the table, and the rows' texts were not rescored. The era entry says so.
- **The fact reaching the stored score at runtime.** Nothing in D1 records Dim 11's verdict. See the done condition.

## Read on the runner (2026-12-17, read at 15:09-15:12Z)

| run | name | conclusion |
|---|---|---|
| 50075814324 | Deploy RELAY Worker | success, 14:27:49Z to 15:09:05Z; job `deploy` 199 steps, job `verify` 19 steps, none non-success, none skipped |
| 50075814353 | Repo guards | success, 88 of 88 steps |
| 50075814304 | Workflow YAML Gate | success |
| 50075814311 | cbb archive on a real SQL engine | success |

The new gate step ("the game-brief consumer hands Dim 11 the fact it holds") is step 128 of the `deploy` job. Its conclusion is `success`, and its own output is in the job log (job 154383083160): `ok 31 assertions`, `PASS: the game-brief consumer forwards isFinal to Dim 11...`, then `20 of 20 mutations caught; controls ok; 31 assertions required of each clean copy`, at 15:04:39 to 15:04:40Z. It was read from the log, not inferred from the step's conclusion.

## First done-condition read (D1 `field-archive`, 15:10Z): ZERO era-7 rows, and the filter is weaker than I wrote

`SELECT scoring_version, brief_type, source, COUNT(*) ... WHERE brief_type IN ('game_live','game_recap') AND date >= '2026-12-17'` returned 32 `game_live` (mean 194.4, created 10:01-10:03Z) and 4 `game_recap` (mean 161.5), all `cron`, all `scoring_version` 6. The newest was created before the deploy finished, so zero is expected, not a defect.

**A defect in my own done condition, found by reading the consumer's upsert (`src/index.js` ~23368).** The `ON CONFLICT(id) DO UPDATE SET` rewrites `brief_text`, `word_count`, `quality_score`, `context_hash` and `source`, and NOT `scoring_version` (or `created_at`). A row first written under era 6 and rewritten after the deploy therefore keeps the stamp 6 with an era-7 score. Only a game whose row is first inserted after the deploy is stamped 7. So (a) `scoring_version = 7` undercounts the rows A0 touched; (b) the era entry's comment, "`briefs.scoring_version` is the authority for any row written after ask 6", is true for first inserts and false for rewrites; (c) `/quality/report` reads `row.scoring_version ?? derived.era` (~15937), so an era-6 window can hold era-7 scores. This is older than A0 (every earlier era boundary crossed it the same way), and A0 is what makes it matter now, because the +10 / -10 shift lands on rows that stay stamped 6 for as long as their game is rewritten. **A0c, proposed, not built:** add `scoring_version = excluded.scoring_version` to the `DO UPDATE SET`; a src change, so a deploy, and it wants the owner's yes. Until then the done-condition read below must filter on `date` and on when the row was last written, not on `scoring_version = 7` alone. **Correction, 2026-12-17 (A0c session):** "when last written" is `COALESCE(updated_at, created_at)`, not `created_at`. `created_at` keeps its first value on a rewrite, so it hides exactly the rows this section is about; `updated_at` is moved by the `briefs_set_updated_at` trigger when the prose changes, but it is NULL on a first insert (measured in D1, before 16:20Z: of 76 rows created on 2026-12-17, 71 had it set and differing from `created_at`, 5 had it NULL, among them the `pre_game_NFL` row).

## A0c: the three stamping upserts restamp (built locally, push held)

**What was built.** `scoring_version = excluded.scoring_version` added to the `DO UPDATE SET` of the three statements that stamp it on insert: the KV sweep (`src/index.js` ~7055), the KV repair (~15225) and the queue consumer's game-brief route (~23367). The era-7 comment in `SCORING_ERAS` (`src/journalism-quality.js`) no longer calls `scoring_version` "the authority for any row written after ask 6"; it says the stamp is the authority only as far as its writer keeps it current, and names the three writers. No new era: no score changes, only which stamp sits beside it. `scripts/check-briefs-upsert-restamps-scoring-version.mjs` (33 assertions) and `scripts/mutate-briefs-upsert-restamps-scoring-version.mjs` (14 mutants, 2 controls), run by a new `deploy.yml` step "briefs upserts restamp scoring_version".

**How it is checked.** The check takes every `INSERT INTO briefs` template literal out of `src/index.js` as written (15 of 15; none interpolates), runs each upsert that lists `scoring_version` among its columns on `node:sqlite` against the briefs DDL taken from the same file (CREATE TABLE, both ALTERs, the `briefs_set_updated_at` trigger), first as era 6, then again on the same id as era 99 (a value no era will take, so a hard-coded stamp shows). After the rewrite the row must hold 99, the new score and the new text, keep its `created_at`, and have a non-NULL `updated_at`; after the first insert `updated_at` must be NULL.

**Premises, each tried against one command (Rule 100).**

| premise | command | result |
|---|---|---|
| the three sites are the only upserts that stamp on insert | the check's extraction: 15 `INTO briefs` literals, 5 upserts, 3 list `scoring_version` | holds; the count is asserted at 3, so a fourth is read before the number is raised |
| the defect is real, not a reading | the same check run against `git show HEAD:src/index.js` | RED at exactly the three sites, each `got 6`; the fixed source is green |
| a rewrite moves `updated_at` and a first insert does not | the engine run above, and D1, before 16:20Z (76 rows created 2026-12-17: 71 set, 5 NULL) | holds; the done read uses `COALESCE(updated_at, created_at)` |
| the check can fail for each reason it claims | the mutation harness | 14 of 14 caught; the unmodified copy and a comment-only copy pass with 33 assertions; tracked tree byte-identical before and after |

**Found on the way, and fixed in the check.** The first version counted `INTO briefs` after stripping `/* */` blocks with a regex and reported "15 of 11": a `/*` inside a string literal swallowed real code, hiding 4 of 15 statements. It now counts non-comment lines. Recorded because a coverage line that reads a wrong denominator is the failure Rule 91 exists for.

**Also found, and cleaned.** `check-empty-catches` failed locally (bare 3712 against a baseline of 112; 6662 empty catches in all) because 60 gitignored `src/.mutant-tree-*` directories, dated 13:33-13:35Z, were scanned too. They were left by the mutation sweep I stopped with `kill -9` earlier in this session. No process used them; I removed those 60 only. After that, `bare holds at the baseline of 112` and the control instance the audit requires, a bare catch in `src/ambient-do.js`, is flagged. A clean CI checkout never had them.

**Not verified.** (1) The run on the deploy runner: this was run locally on Node 22 (`node:sqlite` prints an ExperimentalWarning to stderr; the deploy job already runs three scripts that import it). (2) A D1 run: the engine is SQLite, as D1 is, but the statements were not executed against D1, and no D1 write was made. (3) The rows already affected. Rows rewritten between the A0 deploy (15:09:05Z) and the A0c deploy carry an era-7 score under stamp 6. They are findable by one read, `SELECT COUNT(*) FROM briefs WHERE scoring_version = 6 AND COALESCE(updated_at, created_at) >= '2026-12-17 15:09:05'` (UNRUN; it is a read-only D1 query), and not corrected: a backfill is a D1 write and needs the owner's yes.

**A0d, found here, NOT built (filed in the laboratory finality CC-CMD).** Writers that rewrite `quality_score` and never stamp at all: the slate cron upsert (~10004), `/archive/brief` (~14762, `quality_score = COALESCE(excluded.quality_score, briefs.quality_score)`), and the rescore `UPDATE briefs SET quality_score = ?` sites (~8769, ~15668, ~15827). Their rows read as `scoring_version` NULL and fall back to `eraForDate`, which is the old behaviour. The check prints their count (2 upserts) in its coverage line and does not assert it, so the fix can land without editing the check's expectations.

## A0b: three more enqueue sites send `isFinal: true`, era 8 (built locally, push held)

**What was built.** `isFinal: true` in the job literal at three `type: 'game-brief'` enqueue sites in `src/index.js`: the WC26 result (`writeWCResult`, ~3633), the NHL result (`enqueueNHLBriefs`, ~5548) and `/journalism/game-complete` (~20095), each with the reason beside it. `SCORING_ERAS` entry 8 (`from` 2026-12-17T16:28:00Z, an INPUT change like era 7: SCALE, `scoreProse` and the 294 total untouched, `scripts/check-scoring-era-recorded.mjs` tracks era 8). `scripts/check-game-brief-finality-forwarded.mjs` grows from 31 to 38 assertions: it reads every `type: 'game-brief'` literal whole (5 found), classifies each, and requires the three to send a literal `true` and the 15-minute cycle to keep sending ESPN's completed flag; its harness grows from 20 to 30 mutants. The golf enqueue (no two sides) and the jobId route still send nothing and still abstain.

**Premises, each tried against one command (Rule 100).**

| premise | command | result |
|---|---|---|
| a WC26 result job is for a finished game | `grep -an "writeWCResult(" src/*.js` and `grep -an "INTO wc_results" src/*.js` | holds, by reading: callers are the finals filter (`games.filter(g => g.state === 'final')`), and the WC26 sweep's synthetic game rebuilt from a stored `wc_results` row; the third writer is the admin-authenticated seed route, which writes a result; the prompt already says `RESULT:` |
| an NHL result job is for a finished game | read `nhlFinals`, and `adaptNhle` | holds, by reading: `nhlFinals = games.filter(g => g.state === 'final')` and `adaptNhle` maps only `FINAL` and `OFF` to `'final'` |
| a game-complete job is for a finished game | `grep -rIl "journalism/game-complete"` over the relay, client, tonight and laboratory sources, then each caller's header | holds as the route's CONTRACT, not per request: `GameDO` fires it once at the final transition (the `archived` flag), and every other caller is a one-shot dispatch script posting a completed result, synthetic (`kv-sweep-fix-setup.mjs`, `force-fresh-completion-test.mjs`, `force-batch-completion-test.mjs`, `jq-calibration-force-probe.mjs`) or real (`dead-hours-bypass-wnba-401857070.mjs`). The route is publicly POSTable (exempt from the method block at ~15065), so a stranger's POST would carry the same claim |
| `isFinal: true` moves no `brief_type` | `grep -an "isFinal" src/index.js` | holds: the only readers of `job.isFinal` are the consumer's classification (`gameBriefTypeForFinality(job.isFinal === undefined ? null : !!job.isFinal)`, where unsent and `true` both give `game_recap`) and `gameFromBriefJob`; `check-game-recap-classification` passes |
| the check can fail for each reason it claims | the check run on the A0c source, then the harness | red at exactly the three sites on the A0c source; 30 of 30 mutants caught; tracked tree identical before and after |

**Population it reaches (D1 `field-archive`, read at about 16:20Z).** `/journalism/game-complete` rows (`source = 'completion-trigger'`, all `game_recap`): 69 over all time (NHL 38, WNBA 24 under two sport labels, NBA 7), 8 of them since 2026-12-10, dated 2026-12-12 to 2026-12-14, mean 199.4. WC26 result rows (`id LIKE 'game_%_wc26_%'`): 83, dated 2026-06-24 to 2026-11-24, mean 202.6, `source = 'cron'`. The NHL result site's rows cannot be counted apart from the 15-minute cycle's: both write `source = 'cron'` `game_recap` rows with the same ids (930 NHL `game_recap` rows, mean 170.3, from both senders).

**Found while building.** The A0 check's era assertion read "the LATEST era names `gameFromBriefJob`". Once era 8 exists and names it too, that assertion could no longer fail for era 7's record being edited. It is now two assertions, one per era, and the A0 harness has a mutant for each. Also: `check-doc-citations`, a ratchet on bare `file:line` citations, failed (10 against a budget of 9) when run after the A0c record was written, because that record cited a line of `src/ambient-do.js` with no quoted fragment. I had run it before writing the record and not after. The A0c commit was unpushed, so it was amended; the citation now names the file and the instance, without a line.

**Not verified.** (1) The runner: nothing here has run on the deploy runner. (2) Runtime: no row from these paths has been scored under `isFinal: true`, and the shift in the stored mean is NOT MEASURED (era 8's `measuredEffect` says so). (3) Whether `isFinal` is TRUE of each game at runtime: premises 1 to 3 are readings of the callers, not executions; the NHL result path and the WC26 path cannot be exercised now (the tournament is over; the NHL path needs a live final). (4) Jobs already on the queue when the deploy lands carry no flag and abstain, as era 7's jobs did.

**Done condition for A0b (an artifact, Rule 89), UNRUN until the push and deploy.** After the deploy, a D1 read: `SELECT id, quality_score, scoring_version, source FROM briefs WHERE source = 'completion-trigger' AND scoring_version = 8 AND COALESCE(updated_at, created_at) >= '<deploy finish time>'` returns at least one row, and for that row `scoreProse(brief_text, { sport, game: { home, away, homeScore, awayScore, finalizedAt: true } })` equals the stored `quality_score`, and the same rescore with the key omitted differs by 10 wherever the text has a finality reading. Natural completion rows are rare (8 in the 8 days to 2026-12-17, none dated after 2026-12-14 at the read), so the execution is `.github/workflows/jq-calibration-force-probe.yml` (`workflow_dispatch`; one clearly test-labelled row, `game_recap_mlb_espn:8880001`); if a row with that id or hash already exists the consumer's gameHash check may skip it, and that is read before the dispatch is declared a result. The dispatch needs the owner's yes.

## Open, each with its unblock (Rule 74)

1. ~~Push~~ DONE, see "Read on the runner".
2. **Done condition after deploy** (an artifact, not "deploy succeeded"; read it with the `scoring_version` caveat in the section above, so also filter on `COALESCE(updated_at, created_at) >= '2026-12-17 15:09:05'`, D1's text format, not on `created_at` alone): a D1 read of `briefs` for `source = 'cron'`, `brief_type IN ('game_live','game_recap')`, `scoring_version = 7` returns rows, and for N >= 20 of them the stored `quality_score` equals `scoreProse(brief_text, { sport, game: { home, away, homeScore, awayScore, finalizedAt: <true for game_recap, null for game_live> } })` using the row's game from `regular_season_games`, and is 10 above or below the same rescore with the key omitted wherever the text has a finality reading. Team names or the score at generation can differ from the archive row, so a mismatch is a lead to read, not yet a defect. UNRUN.
3. **A0b, found while building.** BUILT LOCALLY after the owner's "Both please", push held: see "A0b" below. Original note: Three of the four sites that send no `isFinal` build `RESULT:` prompts for finished games (WC26 ~3622, NHL result ~5534, game-complete ~20070). Sending `isFinal: true` from them would give Dim 11 its fact there too, and would not move any `brief_type` (an unsent flag already classifies as `game_recap`). It touches three more call sites and wants its own commit and its own measured effect. Filed in the laboratory finality CC-CMD under ask A0, not built in the A0 commit (TOUCH-ONLY). The owner then said "Both please" (A0c and A0b); A0b is its own commit after A0c.
4. **A0c, found by the first done-condition read.** BUILT LOCALLY, push held for the owner's yes: see "A0c" below.
5. **Not touched on purpose:** the jobId route's `runQualityChain` call (`index.js` ~23487), which builds `game` from `job.home/away` and carries no `isFinal` in any job shape found.
