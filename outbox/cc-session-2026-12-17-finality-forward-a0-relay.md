# Session 2026-12-17: ask A0, the queue consumer hands Dim 11 the fact it holds

**Scope.** `field-relay-nba`, the `type: 'game-brief'` route of the queue consumer in `src/index.js`, and `src/journalism-quality.js`.
**Source of the ask.** field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, "Follow-up 2026-12-17", ask A0 (finding F1). Owner order: "build A0 locally and hold the push".
**Status: BUILT AND COMMITTED LOCALLY. NOT PUSHED. NOT DEPLOYED.** A push to `main` touches `src/**`, so it deploys the Worker (`deploy.yml`).
**HEAD progression.** base `8bae8c0` (origin/main at the time) -> one local commit (its hash is in HANDOFF.md's entry).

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

- **The deploy gate on a runner.** 300 distinct scripts run there; this container ran the ones that read the two edited files. A push runs all of them.
- **The shift in the stored mean.** The population is known (D1 `field-archive`, `source = 'cron'`, from 2026-12-10, read 2026-12-17: 332 `game_live` rows averaging 186, 234 `game_recap` rows averaging 182.4, all era 6). The effect on those rows is not measured: `game_recap` holds jobs that sent no `isFinal`, so the share with a fact set is not recoverable from the table, and the rows' texts were not rescored. The era entry says so.
- **The fact reaching the stored score at runtime.** Nothing in D1 records Dim 11's verdict. See the done condition.

## Open, each with its unblock (Rule 74)

1. **Push.** Owner's yes. Then `deploy.yml` runs every gate (about 38 minutes in the last measured run) and deploys.
2. **Done condition after deploy** (an artifact, not "deploy succeeded"): a D1 read of `briefs` for `source = 'cron'`, `brief_type IN ('game_live','game_recap')`, `scoring_version = 7` returns rows, and for N >= 20 of them the stored `quality_score` equals `scoreProse(brief_text, { sport, game: { home, away, homeScore, awayScore, finalizedAt: <true for game_recap, null for game_live> } })` using the row's game from `regular_season_games`, and is 10 above or below the same rescore with the key omitted wherever the text has a finality reading. Team names or the score at generation can differ from the archive row, so a mismatch is a lead to read, not yet a defect. UNRUN.
3. **A0b, found while building, not built.** Three of the four sites that send no `isFinal` build `RESULT:` prompts for finished games (WC26 ~3622, NHL result ~5534, game-complete ~20070). Sending `isFinal: true` from them would give Dim 11 its fact there too, and would not move any `brief_type` (an unsent flag already classifies as `game_recap`). It touches three more call sites and wants its own commit and its own measured effect. Filed in the laboratory finality CC-CMD under ask A0, not built here (TOUCH-ONLY).
4. **Not touched on purpose:** the jobId route's `runQualityChain` call (`index.js` ~23487), which builds `game` from `job.home/away` and carries no `isFinal` in any job shape found.
