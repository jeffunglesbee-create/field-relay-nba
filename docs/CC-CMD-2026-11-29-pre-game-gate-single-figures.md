# CC-CMD-2026-11-29-pre-game-gate-single-figures

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** OPEN 2026-11-29. Filed on the owner's word the same day ("Yes, file, shots on goal is also for hockey"), answering the recommendation in the Phase 3 live read #1 report. Nothing built yet.
**Scope:** `validatePreGameBrief` in `src/pre-game-batch.js` (a pure function), its test, a mutation harness, and the CI step that runs both. **Do not touch:** the journalism prompt text in `src/journalism-quality.js` (the second CC-CMD below owns the cause), `src/index.js` (the two call sites keep the same signature), `wrangler.toml`, any cron.

## Why

The Phase 3 gate checks one thing about figures: every `N-N` token must appear in the game data. A single figure (PPG, yards, goals, a line) is never checked, and no check asks whether a sentence makes sense. The live read of 2026-11-29 10:50Z (`outbox/cc-session-2026-11-29-relay-deploy-unblock.md`, section 6) read 30 written briefs; all 30 passed the gate and **7 carry a sentence that is wrong or incoherent**:

| game | sentence | why the gate passed it |
|---|---|---|
| NFL `401873092` | "Fox broadcasts this matchup featuring 3 shots on goal equivalents for team efficiency." | no `N-N` token |
| NBA `401910056` | "both teams enter the contest with identical 12-6 or 12-7 records" | both tokens are in the data |
| EPL `401879229`, `401879231`, `401879224`; Serie A `401874994` | "an over/under line of 2.5 goals this season" | no `N-N` token |
| NFL `401873088` | "Malik Nabers leads the Giants with 747 receiving yards this season, trailing Jonathan Taylor's 760 rushing yards" | no `N-N` token |

A rejected game is batched again every 15-minute cycle (it has no D1 row), so a check that rejects wrongly costs repeated proxy calls, not only a missing brief. **The false-positive rate of every rule below is therefore the thing to measure, not the catch rate.**

## Premises, each with the one command that tests it (Rule 100)

| premise | status | the command |
|---|---|---|
| "shots on goal" is a soccer term, so reject it outside soccer | **REFUTED by the owner, 2026-11-29**: hockey uses it. The term table must map a term to the set of sports where it is legitimate, and that set is read from the census (Task 1), not written from memory | Task 1 |
| the leak "3 shots on goal equivalents" in an NFL brief comes from the prompt's example text | UNTESTED. Probed fact only: `proseStyleFor('NFL')` contains "shots" and "this match" (the one-window example and "Wembanyama blocked 3 shots"). Consistent, not shown. **No cause is claimed here** | second CC-CMD |
| "over/under ... this season" comes from the TIME-PERIOD ANCHORING (mandatory) rule, which asks every numeric statistic to carry a window | UNTESTED. Probed fact only: that rule is in the style text for NFL, NBA, NHL and EPL. **No cause is claimed here** | second CC-CMD |
| the existing validator test protects the gate | **REFUTED, read 2026-11-29**: `grep -rn "pre-game-batch-test" .github package.json` prints nothing. The test passes when run by hand (13 assertions) and runs in no workflow | Task 4 |
| the new rules are safe because they only reject bad sentences | UNTESTED until Task 5 replays them over every written brief and a person reads each would-be rejection | Task 5 |

## PROBE FIRST (Rule 87, read from HEAD)

```
git log --oneline -5
sed -n '45,75p' src/pre-game-batch.js                         # the validator: length, names a team, banned, prediction, cross-sport list, N-N tokens
grep -rn "validatePreGameBrief" src scripts                    # callers: two in src/index.js (the single-game path and the batch path), one test file
grep -rn "pre-game-batch-test" .github package.json            # prints nothing today
node scripts/pre-game-batch-test.mjs                           # "all assertions passed", exit 0
grep -n "validatePreGameBrief" -B2 -A8 src/index.js | grep -n "label"   # the label strings the callers pass (read them; do not assume 'NHL' or 'EPL')
```

Rule 13, callers: both call sites read `.ok`; the batch path also logs `.reason` as `[PRE-GAME-BATCH] <id> not written: <reason>`. Keep every new reason a stable, distinct prefix, because that log line is the only place a rejection is visible.

### Evidence on the second premise, 2026-12-27 (added; nothing above changed)

`proseStyleFor` carried the example `"Wembanyama blocked 3 shots"` until 2026-12-27. Stored recaps outside soccer that say exactly "3 shots": NHL 57, college football 20, NFL 12, NBA 5, WNBA 1 (read from `briefs` that day, not judged match by match). Consistent with the leak having come from the example; recaps written after its removal are the test. The recap writers are now given the match's shot figures (`src/shot-figures.js`); the pre-game writers are not, and this CC-CMD's gate is unchanged.

## The shot names now live in one file, 2026-12-27 (added; nothing above changed)

`src/shot-figures.js` holds the relay's definition of shots (each sport's name for them, what counts, when a writer is given a figure), on the owner's
order the same day. The term table this command file asks for should take its shot terms from there rather than restate them. Nothing of the
pre-game gate was built by that change, and pre-game briefs get no shot line from it.

## Tasks

1. **Census, before any code ($0).** Read every `pre_game` row (and the `game_recap` rows for comparison) from D1 `field-archive` (Cloudflare D1 tool if present, SELECT only; else a runner step that reads it). For each candidate term, count matches by `briefs.sport`: `shots? on goal`, `shots? on target`, `equivalents?`, and the pattern "over/under | total | spread | line" within six words of "this season | this year | on the year". Read every hit in the sports where it is rare. The allowed-sport set for each term is what the reading finds legitimate (hockey and soccer for "shots on goal", per the owner). **Artifact:** `outbox/pre-game-gate-census-2026-11-29.json`, with the printed line `read N of M rows`.
2. **Checks (pure, in `src/pre-game-batch.js`).** Put the new sentence rules in one exported function that takes `(text, label)` and no game data, so Task 5 can replay it over stored briefs; call it from `validatePreGameBrief`. Rules: (a) `sport-foreign term: <term>` from the Task 1 table; (b) `line labelled as a season figure`, narrowed until the census shows no legitimate sentence among its hits; (c) `hedged record: N-N or N-N`. **Not built, and why:** a cross-stat comparison such as "receiving yards trailing rushing yards" (1 of 30 read) has no deterministic rule that separates it from a legitimate comparison. Build it only if the Task 6 read finds it again in a fresh sample.
3. **Mutate first (Rule 90).** Before enabling each rule, write its mutants and watch the test go red. `scripts/mutate-pre-game-validator.mjs`, each mutant's anchor asserted unique and applied, with a control run on the unmutated copy. At least these: rule (a) removed; (a) allowed set widened to every sport; (a) with hockey removed from "shots on goal" (this one must turn red on the NHL case below); (b) pattern that can no longer match; (c) pattern anchored wrong; a reason string renamed. **A line that says NOT CAUGHT with no mutation applied is a failure of the harness.**
4. **Tests and the CI step (Rule 89: input and output pairs, not "verify").** Add these to `scripts/pre-game-batch-test.mjs` and keep its 13 existing assertions byte-for-byte: NFL "featuring 3 shots on goal equivalents" is rejected with a reason starting `sport-foreign term`; **NHL "The Devils put 31 shots on goal per game this season" is accepted**; EPL "Arsenal averages 6.1 shots on goal per match this season" is accepted; NBA and MLB with "shots on goal" are rejected; EPL "an over/under line of 2.5 goals this season" is rejected and "an over/under of 2.5 goals" and "Napoli enters Mapei Stadium as a -140 favorite" are accepted; "identical 12-6 or 12-7 records" is rejected and "a 12-6 record" is accepted. Then add a pre-deploy step in `.github/workflows/deploy.yml` running the test and the mutation harness (the first time the existing 13 assertions run in CI). Rule 39: this adds a step beside the other pre-deploy gates; a red gate skips every later gate and the deploy, so run the whole sequence locally before pushing.
5. **False-positive replay ($0, a person reads the result).** Run the Task 2 function over every stored `pre_game` brief. Every would-be rejection is read and classified true defect or false positive. **Artifact:** `outbox/pre-game-gate-replay-2026-11-29.json` with counts per rule per sport, the ids, the classification, and `checked N of M rows` printed. **Done only at 0 false positives**; any false positive narrows the rule and the replay runs again.
6. **Post-deploy read (execution inside the session).** After the `Deploy RELAY Worker` run for the push is green (cite its run id and read the job list: the step from Task 4 is `success`; a push is not evidence of a deploy), wait for the next 10:00Z seed and two 15-minute cycles (`send_later` if the session would end first), then read: the unwritten share of that day's unscored regular-season games (this query, run on D1 `field-archive`: `SELECT g.sport, COUNT(*) AS games, SUM(CASE WHEN b.id IS NOT NULL THEN 1 ELSE 0 END) AS with_pre_game FROM regular_season_games g LEFT JOIN briefs b ON b.game_id = g.espn_event_id AND b.brief_type='pre_game' WHERE g.date='<the day>' AND g.home_score IS NULL GROUP BY g.sport`; unwritten share is 1 minus the sum of `with_pre_game` over the sum of `games`) and a count of the new-rule matches in briefs written after the deploy. Today's baseline is 1 of 43 unwritten after the first pass. **The line is 10%, a chosen line and not a measured one (about four times the baseline); the cost line for a negative cache from the earlier read stays 25%.** At or below 10%, done. Above it, the cause is the prompt: continue with `CC-CMD-2026-11-29-pre-game-prompt-window-leak`, which is already filed.
7. **Outbox manifest, last (Rule 87.5, Rule 67).** `outbox/cc-session-<date>-pre-game-gate.md`: commit hash, deploy run id, the census and replay artifacts, the mutant table (`caught N of N`), the Task 6 numbers with their coverage lines, and a HANDOFF close-out that names the session doc.

## Done condition (artifacts)

1. `node scripts/pre-game-batch-test.mjs` prints `all assertions passed`, the diff of that file shows only added assertions, and the deploy run's job list shows the new step `success`.
2. `node scripts/mutate-pre-game-validator.mjs` prints `caught N of N` with N at least 6, and the NHL mutant is among them.
3. `outbox/pre-game-gate-replay-2026-11-29.json` has `false_positives: 0` and its `checked N of M rows` line.
4. The Task 6 read is in the outbox with the unwritten share at or below 10%, or the second CC-CMD is the next work with that read as its first evidence.
