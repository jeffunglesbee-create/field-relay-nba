# Session 2026-12-11: soccer drama backfill — tally guard, penalty goals, five competitions

Rule 67 session doc. Task 2 of `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`, built on the owner's
"Yes" (D1 yes, D2 unchanged). The measurement that motivated it is in
`outbox/cc-session-2026-12-11-soccer-keyevents-coverage.md` (a separate file; this one does not overwrite it).

## HEAD progression (field-relay-nba, branch main)

`2c60efb16` → `2b0373b1b` → `d800ad6c2` → `b3526b85b` (pushed together, landed: `git rev-parse HEAD origin/main` equal),
then the result commit of probe run 48800412050, then the docs commit that carries this file.

| commit | what | files |
|---|---|---|
| `2b0373b1b` fix | tally guard: `assertTallyMatches` + `TallyMismatchError`; log tag `[disagree]` | `scripts/drama-backfill.mjs` |
| `d800ad6c2` fix | goal filter counts the exact type text `penalty - scored`; self-test fixture updated, one added | `scripts/drama-backfill.mjs`, `scripts/check-soccer-keyevents-coverage.mjs` |
| `b3526b85b` fix | `classifySport`: `serie a`, `efl championship`, `fa cup`, `efl cup`, `efl trophy` by exact name | `scripts/drama-backfill.mjs` |

Order is deliberate: guard, then filter, then classification, so that no prefix of the sequence can write a wrong series.
`soccerLeagueSlug` unchanged (D2). No `src/` change, no deploy, no D1 write or reset.

field-laboratory `7a242101` (the proof, built first per LAB-FIRST-A, pushed after the relay because its `verify.yml` job
reads the relay's `main`): `scripts/check-drama-backfill.py`, `scripts/mutate-drama-backfill.py`, the step label in
`.github/workflows/verify.yml`, and its own outbox entry `outbox/cc-session-2026-12-11-drama-backfill-tally-guard-lab.md`.

## Verified (artifact for each)

| claim | artifact |
|---|---|
| the lab scenarios can fail | red on the relay's UNMODIFIED script before the change (`five_competitions`, `tally_guard`; `penalty_goals_count` after it was made non-vacuous) |
| the change satisfies them | `check-drama-backfill.py` against the changed script: 139 of 139 checks, 11 scenarios; lab `verify` job `drama-backfill` on the runner, push `7a242101`: success (run 48800405343) |
| the check can be made to fail | `mutate-drama-backfill.py`: 41 of 41 caught (D21 to D37 new); D24 survived the first run and is now caught by the home-equal, away-differs case |
| the relay's own fixtures see the fix | `node scripts/check-soccer-keyevents-coverage.mjs --self-test`: 8 fixtures, 9 breaks, all red; the same fixtures are red against the pre-fix reader |
| the fix does what the measurement said it would | probe run 48800412050 on `b3526b85b`, `outbox/soccer-keyevents-coverage-20261211T141552Z.{json,log}`: arm A `checked 628 of 628`, 628 agree; B1 34 of 34, 34 agree; B2 139 of 139; B3 74 of 74, 74 agree; `short`, `long`, `empty_series_false_zero`, `same_total_other_split` all 0; `unmatchedKinds` empty. Before: 531 / 1 / 139 / 59 agree |

## Not verified, and what would verify it

- **A scheduled backfill run that writes a soccer row of these competitions, or logs `[disagree]`.** Not observable on demand. The queue
  (`drama_peak IS NULL AND home_score IS NOT NULL`) held one golf row and no soccer row when read on 2026-12-11 (D1 `field-archive`).
  Unblocked when a soccer final of one of the competitions reaches the queue; verify with the read command in the CC-CMD's Result of Task 2
  and the `drama-backfill.yml` run log.
- **Whether ESPN's key events lag the scoreboard's final at the moment the backfill reads** (D3). The probe reads finished games well after the
  final, so 0 of 875 refused says nothing about early reads. D3 is the owner's; no defer policy is built.
- **Stored arcs of rows already scored** (the 34 B1 rows and the 15 sampled `short` rows): the probe compares finals, not stored arcs.
  `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md` Task 1b answers it (read-only); unblocked, not built.

## Behaviour changes to record

- Games scored from now count their penalty goals, in the 14 competitions already scored as well as the five. Values already stored do not
  change (write-once), so the percentile base mixes both readers.
- The tally guard applies to every soccer game the script reads. A disagreement is deferred, not stored.
- The 628 NotScored finals hold `drama_peak = 0`, which the queue does not list: the changed script does not read them. They stay as the owner
  ruled; resetting them is D4 (Rule 45, the `'326` compute-once question), flagged for the owner and counsel, not assessed.

## CI

- Repo guards run 48799838213 on `b3526b85b`: the three steps red on the clean tree before this session (anchored citations, absence-collapse
  ratchet at the `bsd-momentum-probe.mjs` `|| []` site, CC-CMD status ratchet 332 against 331) are red again; no other step was red when read,
  and the run was still in progress. `check-doc-citations` is 11 bare against a budget of 9 with and without this change (measured with the
  change stashed). Not touched (Rule 69).
- Lab `guards` run 48800405574: success. Relay probe workflow 48800412050: success.

## Open, each with its unblock

1. D3 and D4: the owner's.
2. Task 1b of the second CC-CMD: read-only, unblocked, not built.
3. field-tonight's on-read NotScored estimate keeps its B + C form (the owner's answer); the codex row `field-tonight-notscored-on-read-estimate`
   was not changed by this result (the 628 are still stored 0, so the on-read population is unchanged).
