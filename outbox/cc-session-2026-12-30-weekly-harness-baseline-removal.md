# Session 2026-12-30 (evening) — the weekly Draw-tab harness leaves the dead-cron baseline

**Date:** 2026-12-30, UTC 20:02Z to about 20:45Z. **Trigger:** the daily read of 20:02Z. The watch's committed log of 19:26Z (`outbox/silently-dead-crons-2026-12-30T19-30-57-112Z.log`) printed `baseline entries resolved : 1` for `jeffunglesbee-create/jubilant-bassoon:.github/workflows/mutation-harnesses-weekly.yml`, and the client's scheduled run of 2026-12-30 (jubilant-bassoon run `52772266983`, 14:40Z) was `success`. This is the stored follow-up of 2026-12-23 (scheduled task `trig_01CytbnEU8ZDCcfyxP4SKHpa`, due 2026-12-31T13:00Z), run when its criterion was met instead of when the clock said.
**Owner's word:** "Go with Claudes best recommendations" (2026-12-23), given to the choice recorded in the CC-CMD: change the one control-regex line in the client and admit the key in this repository's baseline until the 12-30 run. The removal is the second half of that choice. No new word this window.
**CC-CMD:** `docs/CC-CMD-2026-11-27-dead-crons-carry-forwards.md`, item 2 (the new "Closed 2026-12-30" paragraph). No new CC-CMD (BUILD-ON-A: nothing is deferred; the one open watch, `drama-backfill.yml`, is another session's and is named below).

## HEAD progression

| repository | commits |
|---|---|
| field-relay-nba | `9d955d9` → `8de45d6` (the removal and its evaluation log) → the commit carrying this document. Bot commits in between: the watch's own log of the dispatched run. |

## What each commit did

| commit | change | proof |
|---|---|---|
| `8de45d6` | removes the entry for `mutation-harnesses-weekly.yml` from `docs/dead-cron-baseline.json` (8 lines deleted; the WNBA entry, the comment block and the measured block untouched); adds `outbox/dead-cron-baseline-weekly-harness-removal-eval-2026-12-30.log` | the evaluation, judged with the watch's own `ratchetVerdict` and `overdueReviews` on the keys of run 52823273366's committed log: red first on the baseline as it stood (9 of 13 rows passed, 4 failed), 13 of 13 after the edit, twelve mutants each red (12 of 12 caught); the watch's self-test 160/160 and its mutation harness 109 of 109; the eight doc-reading steps of `guards.yml` (citations, staged claim, HANDOFF claims, scope claims, CC-CMD status and its hook, close-out session doc, HANDOFF current) exit 0 on the tree |
| the commit carrying this document | this session doc, the item 2 paragraph in the CC-CMD, a HANDOFF entry | the same eight steps on the tree before the push |

## Premises, each tried once before it was used (Rule 100)

- **"The client's 12-30 scheduled run succeeded"** — the CC-CMD's own verify command printed `52772266983 success 2026-12-30T14:40:32Z e316dda3`; the job has 7 steps, 7 success; the log holds `control (unmutated copy): smoke exit 0, 0 failed` and `ran 28 mutations, caught 28 of 28 (a neutral edit counts when smoke stays green); not caught 0; harness defects 0.`
- **"Only the watch reads the baseline file"** — `grep -rl dead-cron-baseline` over scripts, workflows and the doc checks (outbox and docs text excluded) names `scripts/watch-silently-dead-crons.mjs` alone; no script, workflow or check names the removed key.
- **"A resolved entry does not turn the watch red"** — the baseline's own comment block says it prints "baseline is stale, remove it" and stays green; the 12-30 19:26Z run was red for NEW `drama-backfill.yml` alone. Removing the entry is housekeeping, not a fix for a red.

## Integration state (Rule 65)

- **Producer and consumer:** the client workflow `mutation-harnesses-weekly.yml` (cron `40 6 * * 3`, Wednesday) is read by this repository's `scripts/watch-silently-dead-crons.mjs` through the Actions runs API (`event=schedule`, last three completed runs); the baseline file is read by that script only.
- **Status:** VERIFIED on a dispatched run. `silently-dead-crons.yml` run `52832157809` (head `8de45d6`, 20:19Z, committed log `outbox/silently-dead-crons-2026-12-30T20-22-54-053Z.log`) printed `carried, already admitted : 1` (the WNBA key), `NEW, not in the baseline : 1` (`drama-backfill.yml`), `UNREAD today : 0`, `baseline entries resolved : 0`, `reviews overdue : 0`. The removed key is neither carried, NEW nor resolved. The run's `Watch` step exited 1 for the one NEW key; every other step, including the watch's mutation harness, is `success`.
- **Known mismatch:** none introduced.

## STAGED

None from this change. The removal that the 2026-12-23 session doc held as STAGED is done.

## Found, not fixed

- **`drama-backfill.yml` is NEW in both watch runs of 2026-12-30** (19:26Z run 52823273366 and the dispatched 52832157809). It is another session's workflow. Its newest run (`52817441074`, 18:52Z) exits 1 on one game: `[disagree] NBA | Knicks vs Jazz (2026-12-23) [event=401910178]: the play-by-play events rebuild 114-123, the game's stored final is 114-127`, ending `=== Done: 1 processed, 1 errors, 4 deferred ===`. In `scripts/drama-backfill.mjs` a tally mismatch for nba, wnba, nhl or football is `[unbuildable]` and not an error when the game's date is before the run's UTC day minus 7 days. Today's cutoff is 2026-12-23, so a game dated 2026-12-23 is not before it; a run dated 2026-12-31 has cutoff 2026-12-24. That is a reading of the code, not yet a run. Verify: `gh api "repos/jeffunglesbee-create/field-relay-nba/actions/workflows/drama-backfill.yml/runs?per_page=3" --jq '.workflow_runs[] | [.conclusion, .created_at] | @tsv'` prints `success` for a run created on 2026-12-31. Not touched here.
- **Consequence for the LaLiga CC-CMD** (`docs/CC-CMD-2026-12-25-laliga-apim-key-refused.md`, item 3, which needs `NEW, not in the baseline : 0`): that count cannot be 0 while `drama-backfill.yml` reads NEW. The 2026-12-31T19:30Z check-in reads whatever the 12-31 scheduled watch run prints.

## Attribution

Commit identity is `Claude <noreply@anthropic.com>`, set from this repository's `CLAUDE.md` (Git section, owner 2026-12-29: GitHub showed `claude@field.dev` commits as Unverified). The stored follow-up of 2026-12-23 names `FIELD CI`; it predates that order.

## Not covered (Rule 91)

- The evaluation judges the baseline text with the watch's two functions on the keys of ONE run's committed log (52823273366). The file loader was exercised by the dispatched run 52832157809 over 4 repositories, 660 workflows, 108 judged (its `COVERAGE` line).
- The client's run is read for its conclusion, its 7 steps and the two log lines named above; the client's other workflows are not read here.
- Odds API credits: none spent. One workflow dispatched, `silently-dead-crons.yml` (read-only). Nothing deployed (no `src/**` path touched).
- CI on `8de45d6`: `Repo guards` run `52832115005` was in progress when this was written; its result is read by the follow-up scheduled for 2026-12-30T21:10Z (a read-only task, in this session).
