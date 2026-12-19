# Session 2026-12-19 (relay): the per-sport finish table, option (b) of the A1 detector decision

Scope: task 2 of `field-laboratory` `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md` (the covering CC-CMD, found by content, BUILD-ON-A: no new CC-CMD filed), and the owner's ruling on ask A1 of `docs/CC-CMD-2026-08-23-finality-dimension.md`. The owner's words: "A1, b please", chosen from options (a) read the NBA evening first, (b) a per-sport finish table in the relay beside `SPORT_VOCAB_VIOLATIONS` with its own scoring era, (c) keep recording and stop refusing. That is a go for a LOCAL build. Nothing in this session is pushed, deployed, dispatched or written to D1. The lab half (ledger rows, task status) is recorded in `outbox/cc-session-2026-12-19-finish-table-lab.md` in `field-laboratory`.

## HEAD progression

| repo | before | after (local) |
|---|---|---|
| field-relay-nba | `49f8a3925`, then `061d0d5ca` (origin/main after CI and probe commits that touch only `outbox/**`; the working tree was rebased onto it, no file overlap) | `64641c759` (the finish table, its check and harness, the served-read change, four anchor updates, one `deploy.yml` step), then the commit that carries this file and the HANDOFF entry |
| field-laboratory | `8f84badd` (origin/main) plus three held local commits | one docs commit (ledger rows L-009 to L-019, task 2 status, the owner's ruling) |
| jubilant-bassoon | unchanged | unchanged (no contract or route change: `CONTRACTS.md` is untouched) |

## What was built

- `src/journalism-quality.js`: `FINISH_TABLE`, keyed by the classes `detectSportClass` returns (soccer, football, hockey), one row each, and `finishReading(text, sport)` returning `{text, class, status: 'row' | 'no row', applied: [ids]}`. A row removes a matched phrase from the text the FINAL reading is taken from. The hedge reading stays on the whole text, so a hedge sentence beside a hidden phrase still reads. `sport === undefined` gives today's reading and no `finish` key; `null`, an unclassified label or a class with no row gives today's reading and `status: 'no row'`.
- The three rows, each with the ledger sentences that are its evidence:
  - `soccer-holds-a-draw`: a present-tense hold ("holds a 1-1 draw", "holds Blackpool to a 1-1 draw", "holding a 2-2 draw"); L-001, L-009, L-010, L-011, L-012.
  - `football-finished-a-split-record`: `finished` followed within 40 characters by a home, road or away record or "in conference, league or division play", and not "finished the game"; L-003, L-013, L-019.
  - `hockey-past-a-team-with-the-clock`: `past <team> N-N` followed by a period or a clock ("in the third period", "through one", "through 20 minutes"); L-014, L-016.
- `finalityAgreement`, `finalityEvidence`, `liveBriefHits` and `liveRetryPrompt` take the sport; `scoreProse` and the three A1 call sites in `runQualityChain` pass it, so the retry is judged by the same table as the first read and the retry prompt quotes the real final cue.
- SCORING_ERAS era 10, a Dim 11 INSTRUMENT change: `SCALE` and the 294 total are unchanged, and `scoreProse` now passes the sport, so stored scores move on affected texts (a live game +10, a finished game -10). `from` is the time the era was written (22:30Z, minutes before the commit); `briefs.scoring_version` is the authority for a row's era.
- `scripts/live-brief-served-read.mjs` (Rule 69, a direct dependency): `judgeServed` passes `g.sport`, so the verifier that audits A1 reads the same table. Without it the verifier would fail a brief the table lets through.
- `deploy.yml`: one step, beside the A1 step, runs `check-finish-table.mjs` then `mutate-finish-table.mjs`.

## Premises tested (Rule 100), one command each

| premise | command | result |
|---|---|---|
| a whole-season "finished its regular season at 10-2" is a row | SQL on the first `finished` in each stored CFB and NFL row | REFUTED: 50 stored rows (9 game_live, 41 game_recap) use it beside a result and read as finished games; only the split-record forms are rows |
| `past <team> N-N` alone marks a live score | the stored hockey rows | REFUTED: the headline form is in game_live and game_recap rows, many of them final text; only `past … N-N` with a period or a clock marker is live |
| L-015 ("carries San Jose past unbeaten Vegas 1-0 through 20 minutes") is a false positive | `finalityAgreement` on the stored text | REFUTED: it reads `agrees` today (lowercase "unbeaten" after "past"); the row fires and the verdict does not move, so it is not evidence for the row |
| the lowercase control "lead the Rangers past the Devils 4-3" shows the row | the first run of the check | REFUTED: it read `neither` already today; replaced with stored sentences `game_recap_nhl_401892924` and `_401892909` |
| `finished the game at 7-5 in conference play` is a split record | the first run of the check | REFUTED: stored live-slot rows say "finished the game at 7-5 this season"; the row now has a lookahead that leaves "finished the game, contest or match" alone |
| a row may hide the hedge as well as the final cue | the L-001 retry text | REFUTED by design: the hedge reading stays on the whole text, asserted on the L-001 retry |

## Checks run (counts measured on the committed tree)

- `scripts/check-finish-table.mjs`: 108 assertions, PASS. Sections: row shape and the classes with no row; ten stored false-positive sentences read three ways (today, with the sport, on a finished game) and through `liveBriefHits`; eight stored finished-game sentences that must not change, plus the L-019 recap whose other cue still reads final; twelve labelled near-miss controls; seven constructed form controls (plural, "holding", en dash, capital H, capital F, away record, "through two"); class-crossing controls; seven `runQualityChain` runs with a scripted proxy; `scoreProse` (+10 and -10); `judgeServed` under board keys `efl` and `nba`; the era entry.
- `scripts/mutate-finish-table.mjs`: 49 of 49 mutations caught, an unmutated control and a comment-only control pass, 108 assertions required of the clean copy. It asserts each anchor is unique and applied. The two served-read mutants run on a copy written beside `scripts/` and deleted on exit.
- Four existing harnesses had anchors that moved with the lines they point at; each was updated and re-run: `mutate-live-refusal-a1` 75 of 75, `mutate-finality-lexicon-a2` 30 of 30, `mutate-game-brief-finality-forwarded` 30 of 30, `check-scoring-era-recorded` all passed (it expects era 10 for the new fingerprint).
- An anchor census over all 170 harness scripts against `git archive HEAD src`: 2,893 (literal, source file) pairs read, 10 changed, all read: 8 are `mutate-finish-table.mjs`'s own replacement strings (they restore the old line), 2 are non-anchor literals ("measuredEffect" 8 to 9, "const t = String(text || '');" 3 to 4).
- All 15 `check-*.mjs` scripts that import `journalism-quality` exit 0; `node --check` passes; `check-no-bdl` PASS (0 hits); a grep of the diff, both new scripts and the commit message for the skip directive and the provider name exits 1 (clean); `check-commit-skip-prose` clean on `origin/main..HEAD`.

## Coverage (Rule 91): what the evidence is and is not

The check covers 10 stored false-positive sentences plus 1 that the row fires on without changing its verdict. That is every sentence found so far, not a sample of the stock. Stock exposure, read by SQL on the first occurrence of each phrase in each row, 2026-12-19, APPROXIMATE and not the shipped regexes: soccer (17 labels, 1,461 game_live and 1,800 game_recap rows) 3 game_live and 1 game_recap rows with `hold*` before `N-N draw`, all read as live-state sentences; football (CFB and NFL, 1,192 and 803 rows) 1 row, a recap (L-019) that still reads final through "beat Navy 27-24"; hockey (NHL, 640 and 1,001 rows) 4 game_live rows with `past`, a score and a clock, 3 of which the shipped pattern matches, 0 recap.

NOT MEASURED, stated where the PASS is read: ~~how many stored rows change reading under the SHIPPED regexes~~ (MEASURED since, see "Stock read under the shipped patterns" below: 8 of 10,246, all already read); the task-2 done artifact, 20 hand-read texts per class, which the stock cannot supply (hockey 3, soccer 4, football 1) and is NOT met; any effect on production, because no production draft since the deploy has been re-read through the table; the model's response to a retry prompt that no longer quotes the hidden phrase.

## Stock read under the shipped patterns (step 1, the owner's "run step 1", 2026-12-19 22:43Z)

Artifact: `outbox/finish-table-stock-scan-2026-12-19.mjs` and its printed result `outbox/finish-table-stock-scan-2026-12-19.txt`. Every stored `game_live` and `game_recap` brief, read through the public `GET /archive/query` (read-only, bound parameters, 50 a page), run through the SHIPPED `finishReading` and `finalityAgreement` of the committed source.

- **Coverage (Rule 91):** 4,672 `game_live` rows read of the route's total 4,672 (4,672 at the last page too, 4,672 distinct ids) and 5,574 `game_recap` rows of 5,574 (5,574, 5,574 distinct): 10,246 of 10,246, whole.
- **Result:** a table row fires on 8 of 10,246 rows (0.08%). All 8 are sentences already read by hand and in the ledger: hockey 3 `game_live` (L-014, L-016, L-015), soccer 3 `game_live` (L-009, L-010, L-011) and 1 `game_recap` (L-012), football 1 `game_recap` (L-019). No row outside the ledger changes reading. The live reading moves on 6 rows (3 soccer, 2 hockey `game_live`, 1 soccer `game_recap`): `calls-a-live-game-final` to `no-clear-reading` on 4, `contradicts-itself` to `agrees` on 2. L-015 (`agrees` to `agrees`) and L-019 (unchanged) do not move.
- **Control:** the 8 known rows must each be found with the reading recorded for it, or the script exits 1. Broken on purpose: a soccer pattern that never matches exits 1 with 4 known rows missing; a hockey pattern with its clock requirement removed prints 65 rows outside the ledger.
- **What it does not say:** the stock is the CURRENT stored brief per game id (the briefs table upserts), so an overwritten text is not in it. L-003 and L-013, the football row's two `game_live` sentences, are such texts: the football row has NO stored `game_live` row in the stock, and its live evidence is `live_check_records` id 82 and the quoted L-003 fragment. The count is a lower bound on what the table has ever matched. It also does not say how often the table will fire on new drafts: `live_check_records` has no column for a table hit, so after the deploy a hidden phrase records as clean with no draft text.
- **The task-2 done artifact as written (20 hand-read texts per class) cannot be met from the stock:** the candidates are hockey 3, soccer 4, football 1. All 8 are already read. The wording needs the owner's decision (every stock row plus new rows, which needs a column or a retained draft to see new rows).
- **Task 4's timing split is not needed for these 8:** every `game_live` text among them carries its own live marker ("in this 73rd minute of play", "through 75 minutes", "through 118 minutes", "in the third period", "through one"); L-019 is a finished game's recap. The split is still what makes the 4,672-row stock table interpretable, which is a different question.

## Cost the table accepts

It costs recall on a finished game whose prose uses the phrase in its live sense. Under a FINISHED game's reading the same ten texts move from `agrees` to `no-clear-reading` (-10, 7 of the 10) or from `contradicts-itself` to `hedges-a-finished-game` (3 of the 10). A handful of stored rows are typed recap and carry live text (L-012), which is where this shows. The table is bounded to the three classes and three rows with evidence, and every other sport, label and sentence reads as before.

## Not built, and why

The earlier-game marker (L-017, Serie A "5-1 rout at Lecce this season"; L-018, MLS "0-0 draw this series"). The pattern is generic (a result with a past marker), its exposure cannot be counted by SQL, and building it without the task-4 runner read would hide real final cues. It stays a ledger sentence with this reason.

## Not verified, each with its unblock (Rule 74)

STAGED: the table in production. Blocked by: the push, which deploys the Worker (`src/**` changed). Unblocked when: the owner says yes to the push and `deploy.yml` is green. Verify after the deploy:
1. `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/live-checks?outcome=refused&limit=50"` and read each refused row's `first_verdict` and `draft_text`: no row may refuse on one of the three phrases in its class.
2. `NODE_USE_ENV_PROXY=1 node scripts/live-brief-served-read.mjs --sports <the board keys of the sports in play>` (its header lists the keys; the verifier reads the table).
3. The next game-brief cycle with a soccer, football or hockey game in play: `GET /quality/live-checks?sport=<label>` shows `coverage.rows` rising and the `first_verdict` cross-tab without a new `calls-a-live-game-final` on those phrases.

Production effect cannot be forced: it needs a draft that uses one of the phrases. The check proves the function on the stored sentences; whether the model writes them again is observed, not asserted.

## Found, not fixed (Rule 69)

`scripts/mutate-team-identity-columns.mjs` exits 2 at HEAD (a stale anchor since `cad8b1c37`); no workflow runs it. One-anchor edit, its own commit.

`scripts/check-closeout-session-doc.mjs` exited 1 at `49f8a3925`, before this session's entry: its tripwire read the placeholder `outbox/journalism-cost-levers-<date>.md` in the prompt-records close-out as a missing file. OBSERVED on CI (guards runs 50545181727 on `19a34acf1` and 50545953953 on `49f8a3925` and 50549857667 on `a9b60cfb5`, each with that one step among the failures); the other session reworded the phrase in `1bcc396ed`, which this branch is rebased onto, and the check passes locally on it. Not edited here.

## Defects found after the push (Rule 77), and what they cost

The five commits were pushed on the owner's yes at 22:47Z. Repo guards run 50549857667 failed three steps; Deploy RELAY Worker run 50549857651 failed the same scope step and was still running at 23:31Z. Two of the failures were mine:

1. `scripts/check-live-checks-feed.mjs` asserts "no other src file names the table (72 scanned)", and `src/journalism-quality.js` named it once, in the era 10 entry's production sentence.
2. `scripts/check-scope-claims.mjs` requires every file that names the table to be covered or excluded by name by the feed's mutation harness; `scripts/check-finish-table.mjs` names it as the source label of stored sentences.

Cause: before the push I ran the checks that import `journalism-quality` (15), the harnesses of the four anchors I moved, the anchor census and the docs gates. I did not run the other check scripts, and these two read the repository for a literal. Found by reading the failing step names on the running CI, reproduced locally (red at the pushed tip, green at `061d0d5ca`), fixed in `8921b09e4` (the era sentence says "live-check record 13" and "record 82"; the harness's exclusion list names `scripts/check-finish-table.mjs`). Re-run on the fixed tree: both checks pass; `mutate-live-checks-feed` 55 of 55, `mutate-scope-claims` 6 of 6, `mutate-finish-table` 49 of 49, A1 75 of 75, A2 30 of 30, game-brief 30 of 30. All 207 `check-*.mjs` scripts were then run (6 at a time): 195 exit 0, one (`check-route-provenance`) failed only because two checks wrote the same tracked file at once and passes alone, and 11 fail identically at `061d0d5ca` (network or sandbox limits, a stale anchor, the close-out placeholder), so none is caused by this change. The 11 are not all read to their cause.

Effect: the Worker was NOT deployed from the pushed range. The deploy step has no `if` of its own, so a failed earlier step skips it; run 50549857651 ends red and publishes nothing. The finish table is therefore not live. The feed route deployed earlier (run 50544221634) is unaffected. Deploying needs a second push of `8921b09e4`, which changes `src/**` and so triggers a deploy, with its own yes.

## Order of the pushes, when the owner says yes (one yes per push)

1. Relay: the five commits are pushed (22:47Z, the Worker not deployed, see above). The fix `8921b09e4` and the commit carrying this correction are pushed next, each after a fetch and a diff of `origin/main`; the push triggers a Worker deploy.
2. Lab: cherry-pick the docs commit onto `origin/main`, without the held `68c6399c` (the sentinel promotion waits for the 2026-12-20 07:00Z read).
