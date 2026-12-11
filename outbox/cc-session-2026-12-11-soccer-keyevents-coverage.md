# Session 2026-12-11 — what ESPN's key events say about the soccer finals the backfill stored as NotScored or scored from an empty series

**Scope:** field-relay-nba, `scripts/` and `.github/workflows/` and `docs/` only. No `src/` change, no deploy, no D1 write.
**Owner's instruction this session (via the question dialog, 2026-12-11):** "File the CC-CMD and run the probe (Recommended)" for the relay fix, with the 628 historical rows left as they are; and "B + C (keep as filed)" for field-tonight's on-read form. The fix itself was to wait on what the probe showed. It is not started: its decisions are the owner's (D1 to D4 in the first CC-CMD).
**Specs:** `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md` (Status IN PROGRESS; Task 1 DONE, Task 2 waits on D1 to D3) and `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md` (Status FILED; Task 1 DONE, Task 1b unblocked and not built, Task 2 waits on the owner and counsel, Rule 45).

## Commits (all on `main`; every push was rebased onto origin and landed, read back)

| commit | what |
|---|---|
| `8530155bd` | ci: the read-only probe (`scripts/soccer-keyevents-coverage-lib.mjs`, `scripts/probe-soccer-keyevents-coverage.mjs`, `scripts/check-soccer-keyevents-coverage.mjs`, `.github/workflows/probe-soccer-keyevents-coverage.yml`) and one `guards.yml` step that runs the self-test |
| `a972403df` | docs: the two CC-CMDs (the five soccer competitions stored NotScored by a name match; the 34 scored rows whose arc is a 0-0 series) |
| `22d93fad3` | ci: arm A reads the 628 under the slug the backfill uses (`fifa.world`); the competition's own slug becomes the measured arm C (the smoke run showed `eng.league_cup` refused) |
| `f269687b6`, `314bec42e` | the workflow's own result commits: smoke run 48715315863, full run 48715527315 |
| `8ca778c9d` | docs: the measurement recorded in both CC-CMDs |

## What was measured (read from the committed JSON, 2026-12-11)

Full run **48715527315**, `outbox/soccer-keyevents-coverage-20261211T044458Z.{json,log}`. Smoke run 48715315863 (3 rows per arm) is smoke only and counts for nothing below.

Coverage (Rule 91): arm A **628 of 628** read; B1 **34 of 34**; B2 **139 of 139**; B3 **74** (a 1-in-30 systematic sample by `rowid` of scored soccer rows with another arc; a sample, population count not in the JSON); C 60 checked, 48 read, 12 failed (all EFL Cup). `readFailed` 0 for A, B1, B2, B3.

| arm | agree | short | empty_series_false_zero |
|---|---|---|---|
| A (628 NotScored finals) | 531 | 90 | 7 |
| B1 (34 scored, empty arc, stored final not 0-0) | 1 | 0 | 33 |
| B2 (139 scored, empty arc, stored 0-0: the control) | 139 | 0 | 0 |
| B3 (74 sampled scored rows) | 59 | 15 | 0 |

1. ESPN's `scoringPlay` count equals the stored total goals in **875 of 875** rows read in A, B1, B2, B3.
2. **All 145 non-agreeing rows are short by exactly their `Penalty - Scored` key-event count** (133 rows by one, 12 by two; 157 events). No agreeing row carries one. The goal filter in `fetchSoccerHistoricalStates` (`type.text` contains `goal`, or abbreviation `g`) drops that type, which has an empty abbreviation. Compared: totals. Not compared: the home/away split.
3. So the 628 are not unscoreable: 531 rebuild exactly through the backfill's own default slug, and the other 97 rebuild once the penalty goals are counted. The empty-series arc in the 34 is the arc of a game whose every goal was a converted penalty (33 of 34), not of a game ESPN has no goals for.
4. **The slug question.** `fifa.world` read all 628. Where both the default and the competition's own slug answered, the key events and the reconstruction were identical (48 of 48 pairs). The relay refuses `eng.league_cup` (HTTP 403, `X-RELAY-Error: espn-summary-path-not-whitelisted`, 12 of 12): `espnSummaryAllowed` in `src/index.js` has `/^\/sports\/[a-z]+\/[a-z0-9.-]+\/summary$/`, no underscore in the league segment.
5. The first measurement design was wrong in one way the smoke run caught: arm A had read the 628 under the own slug, which is not what the backfill does and which the relay refuses for EFL Cup. Fixed in `22d93fad3` before the full run.

## Verified, and how (Rule 89 artifacts)

- `node scripts/check-soccer-keyevents-coverage.mjs --self-test`: 7 fixtures, 9 breaks, each break asserting its anchor is unique and applied. The first version caught 8 of 9: "an anchor may occur more than once" was an equivalent mutant (doubling the whole backfill tripped the other anchor's check); fixed by one fixture per anchor.
- The probe's plumbing was run locally against a stand-in relay (both exit codes; the arm-C failure path); the stand-in's rows are synthetic and are not evidence about ESPN.
- `workflow-yaml-check`, `check-push-lands`, `check-workflow-timeouts`, `check-workflow-if-eval`, `check-no-bdl`, `check-exposed-secrets`, `check-no-literal-secret-writes`, `check-commit-skip-prose` and `cc-cmd-status-check --staged`: pass on the tree committed here.

## Not shown, each with its unblock (Rule 74)

1. **Task 2 (the fix).** Not started. Blocked by the owner's answers to D1 (fix the goal filter), D2 (slugs; recommended: unchanged), D3 (the defer policy against `/archive/drama-missing`'s 20-row window). Unblocked when those are answered. Verify: the laboratory's `scripts/check-drama-backfill.py` and `scripts/mutate-drama-backfill.py` on the new scenarios (each red on its break), `node scripts/check-soccer-keyevents-coverage.mjs --self-test`, and `probe-soccer-keyevents-coverage.yml` re-dispatched after the push, whose arm A prints `checked 628 of 628` with `short` and `empty_series_false_zero` at 0 or each remaining row named.
2. **Task 1b of the second CC-CMD** (does the stored arc of the 15 `short` B3 rows equal what the current reader reconstructs?). Unblocked, not built here. Whether the class of already-scored rows is "every game with a converted penalty" (about one in five on the sample, no interval computed) turns on it. Verify: a committed `outbox/soccer-keyevents-coverage-<stamp>.json` with `storedArcEqualsCurrentReader` for 15 of 15.
3. **Rows already stored** (the 34 and the wider class): Rule 45, for the owner and counsel (the `'326` compute-once basis). Nothing is reset. The 628 stay NotScored by the owner's answer.
4. **One B1 row** (UEFA Europa League, event 401915584, stored 0-1) holds the empty-series arc but reconstructs 0-1 now: cause not established.
5. **ESPN's tolerance of a slug that is not the event's competition** is measured on 2026-12-11 only.

## Reds on `main` that this session did not cause and did not fix (Rule 69; read on the clean tree by stashing the session's changes)

- `scripts/check-doc-citations.mjs`: 11 bare citations against a budget of 9 (the extra two are in `outbox/cc-session-2026-12-05-bsd-conference-league-id.md`), plus anchored citations that drifted. Neither new CC-CMD adds one.
- `scripts/cc-cmd-status-check.mjs`, repo-wide: 332 CC-CMDs without a Status against a budget of 331. Neither new CC-CMD is in that set.
- `Repo guards` on `main` was red before this session's first push (from `280f1c0f9`, 2026-12-11 00:44Z). Read on run 48716551891 (the push of `53b281d7d`): this session's own step (the keyEvents self-test) passed; three steps failed: the anchored-citation check and the CC-CMD status ratchet (both as above, neither new CC-CMD in their output), and the absence-collapse ratchet, **which was partly this session's**: `|| ''` 57 over a baseline of 56 was the probe's own `(res.headers.get('cf-ray') || '')`, and `|| []` 200 over 199 is `scripts/bsd-momentum-probe.mjs`, another session's file, untouched here. An earlier note in this session that every red step predated it was wrong for that step. The probe's site is fixed in `1139e4bf9` (read once, an absent header stays null) and reproduced both ways with the ratchet's own script before and after; the `bsd-momentum-probe.mjs` site is not fixed (Rule 69).

## Relay contract / client consumer / integration status (Rule 65)

None changed. No route, field, KV or D1 shape was touched; nothing here is consumed by jubilant-bassoon or field-tonight. field-tonight's on-read NotScored form is field-laboratory's `docs/CC-CMD-2026-12-11-notscored-finish-words-and-soccer-fit.md`; its Part B soccer population is the closed set of the 628, and the rebuild result above (531 of 628 exact) is the fact that CC-CMD does not yet carry.

## Rule 45

Nothing assessed. Flagged for the owner and counsel: whether re-scoring a game that already holds a stored value fits the `'326` compute-once basis (the 34 rows, and the wider class if Task 1b shows it).
