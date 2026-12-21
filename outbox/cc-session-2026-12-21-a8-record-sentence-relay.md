# Session 2026-12-21 — ask A8 part (i), a record stated plainly (relay): BUILT LOCALLY, push held

**Covering CC-CMD (found by content, BUILD-ON-A):** field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, ask A8 and finding G3. No new CC-CMD was filed; the lab's A8 line carries the status.
**Owner order:** "Yes, start A8" (2026-12-21). Nothing in this session was pushed. Each push needs its own yes.
**Companion record (lab, part (ii)):** `outbox/cc-session-2026-12-21-a8-record-concession-lab.md`, lab commit `43455ebd` (the census, 107 self-test checks, 100 of 100 mutations, one real run).

## HEAD progression

| repo | start | now (all local) |
|---|---|---|
| field-relay-nba | `292686c63` (`origin/main`) | `0ab12288b` (part (i): `src/game-line.js`, `src/journalism-quality.js`, the check, the mutation harness, the fixture, one `deploy.yml` step), then the docs commit that carries this file and the HANDOFF entry. |
| field-laboratory | `30903018` | `43455ebd` (part (ii), the census), then the docs commit that records A8 on the CC-CMD. |
| jubilant-bassoon | not touched | `CONTRACTS.md` is unchanged: no response shape moved (the line is prompt text, never served). |

## What A8 says, and what was built

A8 part (i): "add to the NBA context the split each team lacks and instruct the prompt to state a record plainly and not attach a concession unless both halves of the comparison are in the context."

**The line (`src/game-line.js`).** `recordSummary(team, isHome, bothSplits = false)` takes a third argument. When it is true the summary also carries the split the team's own side did not have: a home team gets its road record, an away team its home record. `buildGameLineParts` passes `bothSplits = (league === 'NBA')` to both calls. The real G3 game now reads:

`Suns (12-14 season, 5-6 road, 7-8 home) 120 @ Pistons (15-11 season, 6-7 home, 9-4 road) 108 · Final ...`

The other leagues' lines are byte-identical to before (the check asserts NHL, MLB, NFL, CFB, WNBA and EPL; a team with no other split; CFB-style record names).

**The rule (`src/journalism-quality.js`, `PROSE_STYLE_RULES`).** One universal style rule, tagged `- RECORDS:`, 418 characters: state a team's record plainly as a fact; do not attach "despite", "even with" or "in spite of" to a record unless the `Game data:` line gives both halves of the comparison that makes (a home record against the same team's road record, or a team's record against its opponent's); a record with more losses than wins is never what a loss happened "despite"; when only one half is given, state the record and stop. It holds no numeral and no worked sentence (layer 2f, prompt-example leakage, forbids both in a rule), and it reaches every sport label, the unnamed slate and `styleRuleVariants()` because it sits in the shared block, not in `SPORT_SCOPED_RULES`.

**What the A9 reader does with the wider line.** `parsePromptContext` reads the `Game data:` line's records with `(\d+-\d+(?:-\d+)?) (?:season|home|road|conf)`; it now finds three records per NBA team instead of two. `recordClaimHits` on the real G3 line flags "15-12" as `record-claim-not-in-context` (ESPN holds 15-11) and accepts "15-11". The check asserts both.

## Why the scope is the NBA

- The owner's case and the four G3 briefs are NBA. ESPN's scoreboard gave `records` of type total, home and road for 20 of 20 competitors on the 2026-12-20 and 2026-12-21 slates (read 2026-12-21, fixture `scripts/fixtures/nba-scoreboard-records-a8.json`, three events copied whole).
- The other leagues were not measured for a second split on their scoreboards. Widening is a decision from the lab census's `tally.bySport` (stored briefs by sport; no HIT outside the NBA in 19,145 briefs), not a guess; see Not verified.
- The rule itself is universal: the instruction costs about 100 tokens a prompt call and gives the model a reason to state a record plainly everywhere. It cannot name a sport (layer 2f and the scope check forbid it).

## Evidence

| claim | artifact |
|---|---|
| the line carries both splits for the NBA and only the NBA | `node scripts/check-record-sentence-a8.mjs --line`: section 1 over the real fixture (pre, in-play and post events) and the hand-written G3 literal; section 2 over six other labels |
| the check can fail | red first: against a `git archive HEAD` copy of the unchanged source 22 of the 46 assertions FAILED; `ok 46 assertions` after the change |
| the mutations are caught | `node scripts/mutate-record-sentence-a8.mjs`: 30 of 30 caught, controls ok, 46 assertions required of the clean copy; its header lists the three EQUIVALENT cases and why |
| the rule is universal, numeral-free and reaches `styleRuleVariants()` | section 4 of the check, and `prose-style-scope-check` (44), `voice-register-scope-check` (45), `check-prompt-example-leak`, `check-negative-examples-are-not-instantiable`, `check-no-foreign-league-in-prompt` all exit 0 |
| the wider line did not move A9 | `check-claim-arithmetic-a9` (138), `check-final-recap-record` (91), `check-prompt-record`, `game-line-test` (ALL 6), `cross-window-check` (24), `check-figure-window-record` exit 0 |
| the harness is registered | `deploy.yml` step "the NBA game line gives each team both splits and the style block says to state a record plainly" (`if: always()`, after the A9 option-1 step); YAML loaded with `yaml.safe_load` |

## Probed premises (Rule 100), one command each

| premise | the command | result |
|---|---|---|
| ESPN serves the road record for a home team and the home record for an away team | scoreboard `records` of every competitor, 2026-12-20 and 2026-12-21 | 20 of 20 carry total, home and road |
| the G3 Detroit brief's "15-12" is the post-game record | ESPN scoreboard 20261216, event 401910119 | 15-11 (home 6-7, road 9-4). The brief was one game past ESPN's record; the lab note corrects "9-5" to "9-4" |
| the context at write time held the home record only | the stored prompt | `prompt_records` begins 2026-12-19, so no prompt exists for G3; the stored text and ESPN are the only record. The owner's sentence was possible because the model had one half of the comparison |
| a rule with a numeral or an exemplar is rejected | the first draft contained ".500"; `check-prompt-example-leak` and the check's own section 4 went red | reworded to "more losses than wins" |
| the new line does not change what a journalism cycle skips | `contextHash` in `handleJournalismCycle` hashes `gameLines.join('|')`; every NBA line changes once | the first cycle after deploy that has an NBA game on the slate regenerates once, as any change of line would (the line carries the score) |

## Coverage (Rule 91)

- The line check runs over **3 real scoreboard events** (one pre, one in play, one post) plus **1 hand-written literal** for G3, and **7 league labels**. It is a sample of the shape, not of the 30 teams: the full 20 of 20 read is the ESPN probe above, not an assertion in the check.
- The rule check reads the shared block as text. It cannot say how a real model answers the rule; that is the one thing the census measures after deploy (below).
- **Gate sweep (2026-12-21, three scratch clones of this tree, 7,590 files each, one `git init` commit so the harnesses that mutate `src/` in place could not touch the working tree):** every `run:` step of `deploy.yml` and `guards.yml` whose lines are plain `node`/`python3`/`bash scripts/...` commands, chained steps run as written: **217 command sets, 213 exit 0, 4 exit non-zero**, and the new `deploy.yml` step is one of the 213. The 4 are environmental, each ending in its own missing-credential line: `scripts/distribute-relay-secret.sh` ("an OIDC token for the field-deploy audience is required"), and `check-sport-canonicaliser --live`, `check-queue-partition --live` and `check-archive-date-keying` ("RELAY_SHARED_SECRET" not set; the last one's self-test half passed). They are the same four the 2026-12-20 sweep recorded; `guards.yml` runs them on a push. **48 steps were not run here** (curl, wrangler, gh, or lines that are not a plain script command), and the other workflows were not run. All three clones were clean afterwards (`git status` 0 lines), so no mutator left debris.

## Not verified (each with its unblock, Rule 74)

| what | blocked by | verify when unblocked |
|---|---|---|
| a real model states a record plainly under the RECORDS rule and the wider NBA line | the push and the deploy (Worker deploy about 38 minutes after a `src/**` push) | after a green deploy, run the lab census from the deploy day (`node scripts/record-concession-census.mjs --from=<deploy day>`, or its runner) and compare HIT and SHORTFALL against the pre-deploy run `record-concession-census-20261221T0249Z.json` (2 HIT rows, 1 distinct sentence, both NBA; 3 SHORTFALL rows, 2 distinct sentences). A week with 0 HIT on NBA briefs is the rule working; one HIT is a case to read |
| whether the other leagues need the other split | nothing; an owner call after reading the by-sport table | the same census, `by sport` section; in the 2026-12-21 run `tally.bySport` holds 2 HIT rows, both NBA, and none in the 14 other sport labels; the 3 SHORTFALL rows are MLB 1 and EFL League Two 2, each a bare season record ("despite their 67-89 record") with no comparison to make |
| whether a hit should refuse, retry or only record | an owner ruling (2 hits in 19,145 stored briefs) | rulings listed below |

## Found

- **A first draft of the rule broke its own guard.** ".500" is a numeral and layer 2f forbids numerals in a rule; the check caught it before any gate run. Reworded.
- **The census needed one more class.** The lab run found 3 rows where the loss verb is "failed to" or "trail" and the record is poor ("failed to overcome the 1-run deficit despite their 67-89 record"): reported as SHORTFALL, not counted as HIT (lab doc).
- **G3's "9-5 road" was the brief's own "15-12" carried forward.** ESPN's Detroit road record is 9-4. The substance of G3 stands (6-7 at home is under .500 and worse than 9-4 on the road).

## Owner decisions this leaves

1. Push (each push needs its own yes): the relay (a `src/**` change, so it triggers a Worker deploy), then the lab record.
2. Whether the other split should be added for other sports (decide from the census by-sport table).
3. Whether a detected "despite" on a poor record should refuse, retry or only be recorded. It is a detector with 2 hits in 19,145 stored briefs; the prompt rule is the cheap fix, the gate is the expensive one.
