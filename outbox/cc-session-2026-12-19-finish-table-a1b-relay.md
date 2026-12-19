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

NOT MEASURED, stated where the PASS is read: how many stored rows change reading under the SHIPPED regexes (a runner read over every row is task 4 of the ledger CC-CMD); the task-2 done artifact, 20 hand-read texts per class from a "written while not final" population, which depends on task 4 and is NOT met; any effect on production, because no production draft since the deploy has been re-read through the table; the model's response to a retry prompt that no longer quotes the hidden phrase.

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

`scripts/check-closeout-session-doc.mjs` exits 1 at HEAD, before this session's entry, and still does with it: the tripwire "every named session doc exists" reads the placeholder `outbox/journalism-cost-levers-<date>.md` in another session's close-out (the prompt-records entry, `19a34acf1`) as a path to a missing file. Both docs that entry really names exist. `guards.yml` runs this check (step "HANDOFF close-outs name a session doc that exists") on pushes that do not touch `src/**`; it was `success` in run 50544221593 on `406312a9a`, which is older than that entry. The runs on `19a34acf1` (50545181727) and `49f8a3925` (50545953953) were still `in_progress` at 22:40Z with that step `pending`, so a red there is PREDICTED from the local exit 1 and not yet observed. Read both runs' step before reporting it as a CI failure. Not edited here: it is another session's entry in the same top region of `HANDOFF.md` this entry was inserted into. The fix is one reworded phrase in its own commit.

## Order of the pushes, when the owner says yes (one yes per push)

1. Relay: fetch and diff `origin/main` for overlapping files first, then push `64641c759` and the docs commit to `main`. The push triggers a Worker deploy and the A1 step now runs the new check.
2. Lab: cherry-pick the docs commit onto `origin/main`, without the held `68c6399c` (the sentinel promotion waits for the 2026-12-20 07:00Z read).
