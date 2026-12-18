# Session 2026-12-17: ask A2, Dim 11's lexicon closed from stored rows (relay)

**Covering CC-CMD (found by content, BUILD-ON-A):** field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, follow-up 2026-12-17, ask A2. No new CC-CMD was filed.
**Owner order:** "Build a2 locally, all approvals given". Read as: build locally, read D1 read-only, hold the push. A push needs its own yes.
**HEAD progression:** starts at `d0a019b` (origin/main when this was built). Two local commits on top of it, unpushed when written, rebased onto `0386e2d` before the push: the code `7abd76e`, formerly `7ae6240` (era 9 `from` 2026-12-17T20:48:00Z, commit time 20:48:31Z) and the docs commit that carries this file and the HANDOFF entry.
**Status:** BUILT LOCALLY, PUSH HELD. Nothing is deployed, so nothing here is observed in production.

## What changed

| file | change |
|---|---|
| `src/journalism-quality.js` | Dim 11's reading: six final forms, a `scoreless` result-sense mask, and `through 90\|120 minutes` out of the hedge. Era 9 entry in `SCORING_ERAS`. |
| `scripts/check-scoring-era-recorded.mjs` | `EXPECTED_ERA_FOR_FINGERPRINT` 8 to 9. The SCALE fingerprint did not move; only the expected era did. |
| `scripts/check-finality-lexicon-a2.mjs` | NEW. 61 assertions, imports the real `finalityAgreement`. |
| `scripts/mutate-finality-lexicon-a2.mjs` | NEW. 30 mutants, each anchor asserted unique and applied. |
| `.github/workflows/deploy.yml` | NEW step "the finality lexicon reads the stored forms", beside the other Dim 11 steps. |

Era 9 is an INSTRUMENT change in Dim 11's reading only. SCALE, `scoreProse` and the 294 total are unchanged. No retry, accept or rewrite decision reads the score (`6aed3bb`, era 2), so what is served does not change; what changes is the stored `quality_score` of rows scored after the deploy.

## The forms (each read off stored rows before it was written)

Final forms added: a score then a result noun (hyphen or en dash), `win|victory over|against`, `past <Team>` (case-sensitive, weekday and month names excluded), `drew N-N`, `Nth-minute winner`, `through four quarters`.
Hedge exclusions: `scoreless` in a result sense ("played to / finished in / ended in / broke a|the scoreless", and held / holding / kept / keeping / leaving X scoreless within 40 characters, same sentence); `through 90 minutes` and `through 120 minutes`. `remain(s) scoreless` is tested on the unmasked text so a causative verb earlier in a sentence cannot hide it.

## Rows read (D1 `field-archive`, read-only, 2026-12-17)

Corpus: `game_recap` n=5463, `game_live` n=4582. Counts are SQL LIKE flags on a normalised text, **not** the shipped regexes, so they are approximations. The checks run the real function on verbatim stored sentences.

A bare `scoreless` was the only hedge cue on 127 recap and 77 live rows:

| class | recap | live | decision |
|---|---|---|---|
| Z1 finished-result ("played to a", "finished in a", "ended in a", "broke a\|the", "break the") | 31 | 18 | masked |
| Z2 causative ("held / holding / keeping / leaving X scoreless") | 52 | 25 | masked |
| Z3 "scoreless draw / stalemate / tie / deadlock / result" with no past verb | 21 | 16 | left as a hedge |
| Y live-state forms | 6 | 8 | left as a hedge |
| W unclassified | 17 | 10 | left as a hedge |

`through 90|120 minutes`: 45 recap rows (41 read hedged), 29 live rows (24). One stored FA Cup row says "head to a shootout after finishing 3-3 through 120 minutes of play": a game still being played. So 90 and 120 leave the hedge and are **not** made a final form. The dimension abstains on them.
`through four quarters`: 14 rows, 10 games; 9 are the finished sense, 1 is forward-looking ("maintain it through four quarters", cfb_401858244). Kept as a final form, with that one row named as a known false read.

Verbatim stored rows used by the check (12 excerpts, 6 forms): game_recap_nba_401909967, game_recap_760429_2026-07-15, game_recap_760428_2026-07-15, game_live_mlb_401816774, game_live_mlb_401816920, game_recap_nhl_401892924, game_recap_nba_401909954, game_recap_bundesliga_401884736, game_recap_ligue 1_401876375, game_recap_760423_2026-07-05, game_live_cfb_401858430, game_live_nfl_401873070.

## Searched for and NOT added

| candidate | evidence | why not |
|---|---|---|
| en dash in `won N-N` / `wins N-N` | 0 rows | no stored row |
| em-dash score | 0 rows | no stored row |
| `defeat` as a verb | "to defeat X" is forward-looking | would read a preview as final |
| `blanked`, `shut out`, `dismantled` | 14 of 623 live-cue rows would become self-contradicting; `shutout` is also a live noun | a hedge and a final in one row |
| bare `draw` / `drew` | 96 live rows | live text uses them |
| `through 90\|120 minutes` as final | the FA Cup row above | a live state |

## Transition matrix (same stored texts, old lexicon vs new)

| table | neither to final | hedged to final | mixed to final | hedged to neither | hedged to mixed | unchanged |
|---|---|---|---|---|---|---|
| game_recap (5463) | 1634 | 22 | 57 | 47 | 40 | 3663 |
| game_live (4582) | 546 | 9 | 21 | 38 | 6 | 3962 |

Under a finished fact a row moving neither to final gains 10 on Dim 11, hedged or mixed to final gains 20. On the 5463 recap rows Dim 11 averages about 12.8 of 20 under the old lexicon and about 16.2 under the new, about +3.4 on the 294 if every row is scored as finished. That is a computed what-if, not a measurement of any stored mean.

## Premises, and the command that tried to refute each (Rule 100)

| premise | command | result |
|---|---|---|
| P3: the lexicon gap is a class, not one row | the LIKE-flag counts above, by class | a class: 127 + 77 rows on `scoreless` alone, 1634 + 546 neither to final |
| the new final forms read their own game, not an earlier one | 13-row spot check: 1 in 23 of the pool the score-led and win-over forms move, no other lexicon cue in the row | 13 of 13 describe their own game as finished, none cites an earlier game. A sample, not a rate |
| `through 90\|120 minutes` is the length of a finished match | the stored FA Cup row | refuted for the final side: it is also a live state. Moved to "abstain" |
| an en-dash `won N-N` is in stored text | LIKE on the en dash | 0 rows, not added |
| a `game_live` row is live because of its type | read the writers | refuted: the text follows the latest write |

## Verified, locally (2026-12-17)

| check | result |
|---|---|
| `node scripts/check-finality-lexicon-a2.mjs` on the new source | `ok 61 assertions`, PASS |
| the final 61-assertion check on the pre-A2 source (`git show HEAD:src/journalism-quality.js`, `--quality <copy>`, byte-equal to HEAD by `cmp`) | RED, exit 1: 44 of 61 failed, 17 passed (the controls, live-hedge rows and unchanged corners). An earlier run at 59 assertions was recorded as "44 failed, 14 passed", which does not add to 59; this is the re-measurement |
| `node scripts/mutate-finality-lexicon-a2.mjs` | exit 0, 30 of 30 mutations caught, controls ok, 61 assertions required of the clean copy; tracked-tree `git diff` hash unchanged before and after; run again after the last rename |
| `finality-agreement-check`, `check-scoring-era-recorded`, `check-game-brief-finality-forwarded` (38 assertions), `check-slate-caps-are-derived`, `check-scale-matches-implementation`, `check-no-bdl`, `workflow-yaml-check` (283 files, 0 failing) | all exit 0 |
| every non-mutation `node scripts/*.mjs` command in `deploy.yml` and `guards.yml` | 260 distinct commands; 257 exit 0; 3 non-zero, see below |

**The 3 non-zero:** `check-queue-partition.mjs --live` and `check-sport-canonicaliser.mjs --live` both ran every offline row (PASS) and then stopped with "RELAY_SHARED_SECRET is not set. This script will not guess it." They are runner-only steps and were **not run here**. `check-empty-catches.mjs src scripts` was cut at a line continuation by my own command extraction; run with the arguments the workflows give it (the baseline of 112, its required site, and `--control`) it exits 0 (`bare holds at the baseline of 112`).

Mutation harnesses other than A2's own were not re-run (not touched, and run on a runner in CI).

## NOT measured, NOT verified

- Whether the 576 `game_live` rows that move to final were live at their last write. A `game_live` row's text follows the latest write; its type is not the fact. This is the first question for the new final forms.
- The effect on any stored mean. No stored row has been rescored by the shipped code.
- Any production read: nothing is pushed or deployed.
- `check-queue-partition --live` and `check-sport-canonicaliser --live` (secret, runner only).

## Done condition (Rule 87)

1. After the push, the `deploy.yml` step "the finality lexicon reads the stored forms" is `success` in the run for the pushed head, printing `ok 61 assertions` and `30 of 30 mutations caught`.
   Probe: `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/<id>/jobs` then the step's conclusion.
2. After the deploy, a game scored by the cron carries `scoring_version = 9`.
   Probe (read-only, `field-archive`): `SELECT scoring_version, COUNT(*) FROM briefs WHERE created_at >= '<deploy finish>' AND quality_score IS NOT NULL GROUP BY scoring_version;` Denominator printed beside it, so a zero is not read as coverage.
3. A before and after on stored rows needs `rescore-quality-6b.yml`, which is a dispatch and needs the owner's yes. Not done. Until it is, the +3.4 above stays a what-if.

## Era 9 `from`

Set to the commit time of the code commit (it must be greater than era 8's `2026-12-17T16:28:00Z`). `briefs.scoring_version` is the authority for a row's era, not `from`; same-day rows are ambiguous in `eraForDate`.

## Open, each with its unblock (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| push of the A2 commits | the owner's yes | DONE: pushed 2026-12-17 | `git merge-base --is-ancestor HEAD origin/main` |
| deploy step observed | the push | DONE: run 50162267810 `success` at 2026-12-17T22:12:50Z, step 131 printed `ok 61 assertions` and `30 of 30 mutations caught` | done condition 1 |
| era 9 rows in D1 | the deploy and the next scored write (not "one cron tick": nothing had been scored at 22:13Z, and the first scored write landed 22:50:33Z) | DONE: 76 of 76 scored rows touched since the deploy are version 9, 0 are 8 | done condition 2, read 2026-12-18 07:30Z |
| before/after rescore | the owner's yes to dispatch `rescore-quality-6b.yml` | the owner says yes | a before and after mean per `scoring_version` |
| the 576-row live question | a read of each row's last write against its game's state | not scheduled | per-row join of `briefs.updated_at` to the game's final time |

## Production read (2026-12-18 07:30Z, read-only on `field-archive`)

**Done condition 2: met.** Filter: `quality_score IS NOT NULL AND (created_at >= '2026-12-17 22:11:12' OR updated_at >= '2026-12-17 22:11:12')`. Result: `scoring_version` 9, n = 76, and no other value. Denominator, so a zero is not read as coverage: 76 rows touched since the deploy, 76 scored, 0 unscored. First touch 2026-12-17 22:50:33, last 2026-12-18 06:51:00.

| brief_type | source | scoring_version | rows |
|---|---|---|---|
| game_recap | cron | 9 | 33 |
| night_owl | client | 9 | 19 |
| game_live | cron | 9 | 12 |
| pre_game | cron | 9 | 8 |
| compound | client | 9 | 1 |
| epl_match | client | 9 | 1 |
| slate | client | 9 | 1 |
| slate | cron | 9 | 1 |

No row carries 8 after the deploy, so there is no writer to name. **What this does not show:** the filter keeps rows whose `created_at` or `updated_at` moved, and `updated_at` moves only when the prose changes, so a scored write with identical text is not in the 76; and a writer that wrote nothing in this window is unread. It shows that every writer that did write, in these eight type and source pairs, stamped 9.

**Repo guards run 50162267730** (the A2 push, head `903760a`): `failure`. 89 of 90 steps `success`; the one failure is step 79 "CC-CMD status lines are greppable and consistent", `FAIL every status opens with a word from the vocabulary`, naming `docs/CC-CMD-2026-12-17-soccer-table-context.md` only. It is the same step and the same file `outbox/cc-session-2026-12-17-label-coverage-check.md` records as not that work's, and not A2's either: the Status line opened "DEPLOYED", which is not a vocabulary word. Commit `708a1da` made it open "PARTIAL", and `node scripts/cc-cmd-status-check.mjs` reports `PASS every status opens with a word from the vocabulary` on today's tree. Later guards runs: 5 of the last 6 success; the one red, 50205375090 on `4747f0f`, failed steps 8 and 15 (different steps), was not read for this record, and the next runs are green.
