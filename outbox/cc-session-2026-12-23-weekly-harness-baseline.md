# Session 2026-12-23 (evening) — the weekly Draw-tab harness: fixed in the client, admitted in the dead-cron baseline until its 12-30 run

**Date:** 2026-12-23, UTC 20:02Z to about 22:20Z. **Trigger:** the daily read of 20:02Z found `silently-dead-crons` red (run 51412745937, 18:57Z): NEW decay `jeffunglesbee-create/jubilant-bassoon:.github/workflows/mutation-harnesses-weekly.yml` (carried 1, NEW 1, overdue 0).
**Owner's word:** "Go with Claudes best recommendations", given to my question: change the one control-regex line in the client's `scripts/mutate-tennis-draw-pick.mjs` and push it to the client's main, and admit the key in this repository's dead-cron baseline until the 12-30 run. Both were done; nothing else was authorized or done.
**CC-CMD:** `docs/CC-CMD-2026-11-27-dead-crons-carry-forwards.md`, item 2 (the Regression and Resolved paragraphs). No new CC-CMD (BUILD-ON-A; nothing deferred without one: the one open step is in the CC-CMD and scheduled).

## HEAD progression

| repository | commits (author FIELD CI unless noted) |
|---|---|
| field-relay-nba | `61b8866` (evidence log and the Regression paragraph, before the owner's word; author "Claude", see Attribution) → `5190120` (baseline entry and its evaluation log) → the commit carrying this document |
| jubilant-bassoon | `0dc8214` (the one-line fix) → `e8cfbf8` (session doc and HANDOFF entry) → `98e61ec` (Safari audit CC-CMD addendum) |

## What each commit did

| commit | change | proof |
|---|---|---|
| `0dc8214` (client) | the control line of `scripts/mutate-tennis-draw-pick.mjs` reads `/Results: \d+ passed, (\d+) failed/` where it read `/(\d+) failed/`; one insertion, one deletion | dispatched `mutation-harnesses-weekly.yml`, run 51445417416, head `0dc8214`, `success`: `control (unmutated copy): smoke exit 0, 0 failed`, `ran 28 mutations, caught 28 of 28 ...; not caught 0; harness defects 0.` The fixed expression is still red for a summary of `2 failed` and for no summary line |
| `e8cfbf8` (client) | the client's Rule 67 record: `outbox/cc-session-2026-12-23-weekly-harness-control-parse.md` and a HANDOFF entry | Smoke Test + Live Verify 51446326352 `success`; FIELD Outbox to Drive 51446326599 `success` |
| `98e61ec` (client) | addendum 2026-12-23 in `docs/CC-CMD-2026-12-08-safari-audit-leg-never-runs.md` (below) | Smoke Test and the client's hooks passed on the commit; citation budget 26 held |
| `5190120` (relay) | the entry for the weekly workflow in `docs/dead-cron-baseline.json` (kind `dead`, first_seen 2026-12-23, red_since 2026-12-09, review_by 2027-01-06); `outbox/dead-cron-baseline-mutation-harnesses-weekly-eval-2026-12-23.log` | the watch's own `ratchetVerdict` and `overdueReviews` on the keys of the real 18:57Z run: red first 6 of 12 rows on the baseline as it stood, then 12 of 12, twelve mutants each red (anchors asserted unique and applied); the watch's self-test 160/160, its mutation harness 109 of 109; dispatched `silently-dead-crons.yml` run 51447528745 `success`: carried 2, NEW 0, UNREAD 0, resolved 0, overdue 0 |

## Why the weekly run was red

Not a rotted picker. Its last three scheduled runs (48411522598 of 12-09, 49860407356 of 12-16, 51353762965 of 12-23) each stopped at step 4 on `control (unmutated copy): smoke exit 0, 1 failed`. The control line took the first `N failed` in smoke's output, and a `smoke.js` row label added by `a8ad9a8b` (FIELD CI, 2026-12-09T06:56:06Z) contains `U1 failed`, which prints at output line 1310 of 1377, before `Results: 1371 passed, 0 failed`. Smoke exits 0. The bisect over 26 commits and the discarded false attribution to `350f452` (a shallow-clone boundary) are in `outbox/mutate-tennis-draw-pick-control-parse-2026-12-23.log`. The searched scope for the same pattern: `scripts/` and the top-level `.js` and `.mjs` files of the client; this script is the only match.

## Integration state (Rule 65)

- **Producer and consumer:** the client workflow `mutation-harnesses-weekly.yml` (cron `40 6 * * 3`, `workflow_dispatch`) is read by this repository's `scripts/watch-silently-dead-crons.mjs` through the Actions runs API (`event=schedule`, last 3 completed). The baseline file is this repository's, `docs/dead-cron-baseline.json`.
- **Status:** the fix is VERIFIED on a dispatched run. The watch's reading of the baseline is VERIFIED on a dispatched run of the watch. The weekly cron's own next result is STAGED.
- **Known mismatch:** none open. The entry's `note` and `unblocked_by` say the red is the three failures the watch keeps until the next scheduled run.

## STAGED, with unblock criteria (Rule 74)

- **Staged:** the removal of the baseline entry for `mutation-harnesses-weekly.yml`.
- **Blocked by:** the watch judges scheduled runs only and the cron is weekly; the next is 2026-12-30 (Wednesday 06:40Z; the three runs on record started 8 to 15 hours after the cron time).
- **Unblocked when:** that run concludes `success`. Verify: `gh api "repos/jeffunglesbee-create/jubilant-bassoon/actions/workflows/mutation-harnesses-weekly.yml/runs?event=schedule&per_page=1" --jq '.workflow_runs[0] | [.conclusion, .created_at] | @tsv'` prints `success` and a 2026-12-30 date. Then the watch lists the key as resolved and the entry is removed.
- **Automated:** scheduled task `trig_01CytbnEU8ZDCcfyxP4SKHpa` fires 2026-12-31T13:00Z with the full procedure (red first, removal, records, dispatch). If the run failed, the entry stays, the cause is investigated first, and review_by 2027-01-06 stops it hiding.

## Found, not fixed: the client's Desktop Safari audit on `0dc8214`

Run 51445397386 concluded `failure`: both legs (jobs 158973134925 and 158973135566) ended `cancelled` at 15 min 00 s and 15 min 01 s with no runner and 0 steps, and each carries the annotation `The job was not acquired by Runner of type hosted even after multiple attempts`. The commit changed one file the audit does not read, and no step of the leg ran. The client CC-CMD `docs/CC-CMD-2026-12-08-safari-audit-leg-never-runs.md` already covers the symptom (DONE except Task 3, the owner's), so the finding went into it as an addendum (`98e61ec`) and no new CC-CMD was filed. Measured there over the 10 push runs on main since 12-21: 7 of 20 legs never got a runner, the 13 that did passed, 5 of 10 runs red, each with a lost leg. Task 3 stays the owner's.

## Attribution

The container's git identity was unset at the start of this window, so relay commits `4659fd3` and `61b8866` carry the author "Claude" instead of FIELD CI; both were already pushed and are not rewritten. The identity was set in both clones before the later commits, and the unpushed client commit was re-authored before its push.

## Not covered (Rule 91)

- The evaluation harness judges the baseline text with the watch's two functions on the keys of one run's committed log (51412745937). It does not run the watch's file loader or read GitHub; run 51447528745 did, over 4 repositories, 646 workflows, 108 judged.
- The client's Desktop Safari audit was read for push runs on main since 2026-12-21 only; the macOS pool's state and the reason no runner was assigned within 15 minutes are not read.
- Odds API credits: none spent. No workflow dispatched except `mutation-harnesses-weekly.yml` (client) and `silently-dead-crons.yml` (relay, read-only).
