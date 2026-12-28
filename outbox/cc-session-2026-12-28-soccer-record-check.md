# Session 2026-12-28: the final-recap record check reads soccer

Owner: "Describe that proposal. Full time/final score acceptable for soccer. Final score/game over for other sports. Other sport
specific suggestions?", then "Yes" to building the two changes and suggestion 1 and testing them without pushing.

**Status: pushed to `main` 2026-12-28 13:06Z (the owner's "Yes"). The first deploy did not happen; see "Deploy" below.**

## Deploy

- Deploy run 52301181047 (head `9ef4f7851`) failed at step 166, `no aggregate launders an unknown into a number`; the upload
  step was skipped, so nothing changed in production.
- Cause: `scripts/apply-recap-shot-corrections.mjs` (pushed earlier in commits that touched no deploy path) wrote its counter as
  `(t[stateOf(r, stored)] || 0) + 1`. The check allows a counter, but cannot see the accumulator when the key holds a `)`.
- Fix: the key is named first. Output of check, apply and restore is identical before and after against a stubbed relay.
- Why it was not caught before the push: the check runs only in `deploy.yml`, and the local run covered only the steps
  touched by that change.

## Why soccer was never judged
The check is `parsePromptContext` + `recordClaimHits` (`src/journalism-quality.js`). A soccer game line reads `Home (…) v Away (…)`
and the reader took `@` only; a soccer status reads `Full Time` and only the word `final` counted. Recorded on 2026-12-21 as
"soccer abstains" (`outbox/cc-session-2026-12-20-a9-claim-arithmetic-relay.md`). Of 760 stored soccer prompts, 0 were readable
before this change.

## What changed (one source file)
1. A `v` line is read, for soccer only, home team first (`src/game-line.js` writes it that way). An `@` line is read as before.
2. Finished words by sport (`FINISHED_STATUS`): soccer counts `Full Time` and `Final Score`; every other sport, and no sport,
   counts `Final`, `Final Score` and `Game Over`. The record check now passes the job's sport. The live gate is unchanged.
3. `to a|an|the N-N(-N)` is read, for every sport, when the record has three parts or is followed by `record` (`season`, `home`,
   `road`, `overall` or `league record`). The guard is for scores: "Ipswich fell to a 2-0 defeat" is a stored recap, and reading
   any number after the article would have flagged it.

The lab's word list: `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md`. No score is computed differently (the scoring functions
do not call these readers; `check-scoring-era-recorded` passes), so no `SCORING_ERAS` entry.

## Measured (stored data, read 2026-12-28)
- Soccer prompts (prompt records, `game_recap`): 760; all 760 now read as final; 740 give both teams' records; the other 20 lines
  carry no records.
- Stored soccer recaps against ESPN's after-match records, through the real `recordClaimHits`: 2,124 of 2,159 matched to ESPN;
  1,612 record claims judged; 252 do not match, in 185 recaps. Every flagged record was compared with the hand review of the same
  recaps or read in its sentence: no false reading found. This is a replay, not what the writer will do on new matches.
- Wrong-record sentences from the hand review: 166 of 208 caught (123 before the article change; 38 are phrasings not read, such
  as "holds a 3-0-3 record"; 4 are read and pass).
- Other sports, stored `game_recap` rows, occurrences of " to a N-N" only (not "to an"/"to the"): 385; 108 followed by "record", 4
  three-part, 273 followed by something else and therefore still not read. One "record" is followed by a window ("in their two
  meetings"), which the window rule already skips. Their records were not compared.

## Checks run here
- `check-final-recap-record.mjs`: 117 assertions; 14 new rows failed on the old code first.
- `mutate-final-recap-record.mjs` 95 of 95 caught (17 new); `mutate-claim-arithmetic-a9.mjs` 84 of 84 (three anchors moved with
  the source lines).
- The 43 `deploy.yml`/`guards.yml` script steps whose file names the changed module or its two readers: 43 passed. The other
  workflow steps were not run.
- `absence-collapse-ratchet.sh`: ok.

## Not shown, and how to see it (STAGED)
- **Deployed:** run 52306880815 (head `89112f8d8`) succeeded 2026-12-28T14:06Z. **Blocked by:** no soccer match has finished
  since. **Unblocked by:** the next one that does (12-29).
- **Verify after a soccer match that finishes after the deploy** (D1 `field-archive`, read only):
  `SELECT date, sport, outcome, judged, claims_json FROM final_recap_check_records WHERE judged > 0 AND sport NOT IN
  ('NBA','NFL','NHL','CFB','MLB','WNBA') ORDER BY date DESC LIMIT 5;` Done when a soccer row has `judged` above 0.
- How the writer answers the rewrite request for soccer. A rewrite that still carries the claim leaves the first draft served.
- The rewrite is read again for the record and banned phrases only, not by the earlier layers, as for every other sport.
- Expected cost: a second writer call on about one soccer recap in ten (December's stored recaps: 45 of 438 had a wrong record).
- Stored recaps are not changed.

## Callers of the changed functions
`parsePromptContext`: the live gate (unchanged call), the record check (now passes the sport), `scripts/compare-nba-brief-prompts.mjs`
and two check scripts (no sport, NBA-shaped text). `recordClaimHits`: the record check, the compare script, the checks.
