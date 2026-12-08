# Session 2026-12-08 — the two STAGED NBA rows have an executor (check 19), the Repo guards red they caused is closed, and what tonight's logs will decide

**Repo:** field-relay-nba · **Branch:** main · **Scope:** nba-oncourt-verdict
**Spec:** `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`, addenda "2026-12-08 (evening)" and "2026-12-08 (night)". Its Status block was not edited (BUILD-ON-A: pure appends).
**Commit:** `842e92c` (pushed 21:51Z). **Runner reads:** Repo guards run `48177322012` on `842e92c`: `success`; Staged verification run `48177432002` on `842e92c`: success; manifest `outbox/staged-verification-20261208T223230Z.json` (committed by CI as `89630fb`).

## Why this session existed

`0aa16d5` (16:05Z, mine) appended the NBA box-score plan to the CC-CMD and wrote two rows of its section 4 table (on-court players, stint plus-minus) as STAGED with no verifier. `scripts/staged-verifier-check.mjs` read `2 staged claim(s) name NO verifier` for exactly those two rows, and Repo guards failed at step 12, "a staged claim names a verifier that exists and runs (the deploy job's own gate, at push time)", on eight runs in a row: 1340 to 1347 (run ids 48101668857 on `0aa16d5`, 48104711895, 48143166115, 48146168592, 48146419306, 48157476340, 48157917070 and 48163753940 on `5547bab`, the last at 21:18Z; the failing step read on each of the eight). The last green run was 1339 (48100334691, `5537332`). `deploy.yml` carries the same step, and the sibling session's HANDOFF entry for its GameDO CORS change (`88aca23`) recorded its deploy as blocked by this check ("step 145"); it now records that change deployed in run 48179421973. The gate was right (Rule 77); the fix is an executor for the rows, and nothing here loosens `staged-verifier-check`.

## HEAD progression (field-relay-nba, origin/main)

| commit | time | what |
|---|---|---|
| `0aa16d5` | 16:05Z | docs (mine): the two untagged STAGED rows. Repo guards red from this commit |
| `bece1c4` | 20:23Z | origin/main when the verdict was built and run in `/tmp` clones |
| `842e92c` | 21:51Z | **fix (mine), parent `ab835d0`**: the verdict, its fixtures, its mutation script, the workflow wiring, the CC-CMD addenda |
| `89630fb` | 22:32Z | CI: the manifest of Staged verification run 48177432002 |

## What was built, per commit

**`842e92c`**: 12 files, +582 / -16.
- `scripts/staged-verdicts.mjs` (+93): the verdict `nba_oncourt_thresholds` (U0 at least 10 in-play readings that are 200 and readable, and every log's L1 readable count equals its readings; U1 L2 equals its denominator; U2 L3 at least 75 % as the integer test `replayMatch * 4 >= teamReadings * 3`). U0 not met is PENDING and states that nothing is concluded; U0 met with U1 or U2 failing is FAIL; all three holding is PASS. U3 and the stint figure stay human decisions.
- `scripts/verify-staged-items.mjs` (+34): check 19, `EXPECTED_CHECKS` 19. It reads the laboratory's `outbox/nba-espn-box-probe-live-<UTC>.txt` logs stamped `20261208T000000Z` or later (`NBA_LIVE_LOGS_FROM`), from a checkout in `lab/`.
- `.github/workflows/staged-verification.yml` (+12): the laboratory checkout (`persist-credentials: false`, `continue-on-error: true`; a failed checkout reads `PENDING — could not read` and leaves the other eighteen checks running). `.github/workflows/deploy.yml` (+6): the new mutation script runs in the staged-verdict group.
- `scripts/staged-verdicts-check.mjs` (+171): 427 assertions, 85 of them this check's. `scripts/mutate-staged-verdicts-nba-oncourt.mjs` (125 lines): 69 mutations. `scripts/fixtures/nba-live-log-a-clean.txt` and `-b-mixed.txt`: logs the real probe wrote from designed summaries (laboratory `e818de83`). Three neighbouring mutation scripts re-pointed (`cfb-seeder-note`, `uefa-history`, `late-deficit`).
- The two rows now read `(verifier: nba_oncourt_thresholds @ relay/staged-verification.yml)`; the CC-CMD gained the evening and night addenda.

## Verified, and where (Rule 91: each line says what it covered)

| what | where | result |
|---|---|---|
| `node scripts/staged-verifier-check.mjs` | here, rebased tree | 13 staged claims, 13 resolved, both rows among them |
| `scripts/staged-verdicts-check.mjs` | here, rebased tree | 427 passed, 0 failed |
| `scripts/mutate-staged-verdicts-nba-oncourt.mjs` | here | 69 of 69 caught (68 on the first run; the survivor P15 was a dead carriage-return strip, removed, three tests added) |
| neighbours | here | `cfb-seeder-note` 24/24, `uefa-history` 21/21, `late-deficit` 27/27, `vendor-watch` 37/37 |
| `guards.yml` steps, tree at `842e92c` | here, one process group per step | 75 of the workflow's 76 `run:` steps in three phases (27, 47 and 1; the longest, step 30, `cbb-source-probe.mjs --self-test`, took 1,535 s), 0 not passing; step 65 not run |
| `deploy.yml` steps 138 to 144 (the staged-verdict group) | here | 7 of 7 PASS |
| Repo guards on `842e92c`, all 80 steps of the job (76 `run:` steps plus setup, checkout, post-checkout and complete) | runner, run `48177322012` | `success` |
| Workflow YAML Gate on `842e92c` | runner, run 48177321676 | success |
| Deploy RELAY Worker | runner, run 48179421973: `workflow_dispatch` on `main` at `ee68d7c` (a bot commit above `842e92c`; `git merge-base --is-ancestor 842e92c ee68d7c` says yes), 22:43Z to 23:27Z | `success`; job `deploy` 187 of 187 steps, job `verify` 19 of 19; step 146, "a staged claim names a verifier that exists and runs", `success`; step 151, "Deploy to Cloudflare Workers", `success`. `842e92c` changes no path `deploy.yml` listens to on a push (`src/**`, `wrangler.toml`, `workers/**`), so its own push started no deploy; this run carried the sibling's `88aca23` (GameDO CORS), by that session's own HANDOFF entry |
| Staged verification on `842e92c` | runner, run 48177432002 | success; entry `nba_oncourt_thresholds`: `PENDING — U0 not met: no finished live log (0 of 0 live log(s) finished); nothing is concluded and the item stays STAGED`, `logs: []`. A failed checkout would read `could not read`, so this is the artifact that the laboratory checkout works on a runner. 19 of 19 checks returned |

Not run here: guards step 65 (`check-archive-date-keying.mjs` live half needs `RELAY_SHARED_SECRET`; its `--self-test` passed 15 of 15 here); the runner is its only judge, and the run read above is `success`.

## STAGED (Rule 74): the conclusion of the verdict

- **What is staged:** U0 to U2 stated by check 19 on real in-play logs, and under them commit 2 of the client build (on-court players) and the fate of the stint figure.
- **What blocks it:** no finished `nba-espn-box-probe-live-*` log exists. The laboratory's `outbox/` holds one `finals` log and no `live` log (tree read 2026-12-08); the verdict counts only logs that wrote their `## live counts` block.
- **What unblocks it:** tonight's two runs of the laboratory's `nba-espn-box-probe.yml` in live mode, dispatched by `trig_01McmDrmpWgk6gR8TJtiJWSt` (2026-12-09T00:20Z, ATL-BOS ESPN 401937079 tips 00:00Z) and `trig_01EVqxzs1HmyBobdj9K9mox9` (02:40Z, MEM-SA 401937080 tips 02:30Z). Each commits `outbox/nba-espn-box-probe-live-<UTC>.txt` about 98 minutes after it starts. Then `staged-verification.yml` runs again (its own daily schedule, or a dispatch).
- **Verify commands:**
  1. `gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/staged-verification.yml/dispatches -f ref=main`
  2. `git pull`, then `node -e "const m=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));console.log(m.checks.find(c=>c.id==='nba_oncourt_thresholds').status)" outbox/staged-verification-<newest UTC>.json`
  3. Done when the status no longer starts with `PENDING` and `inPlay` is at least 10. A PASS lets commit 2 be built under U3; a FAIL says to read the miss first (Rule 77) and then retire on-court and the stint figure in one commit.
- **Armed, so it is not a carry-forward:** the two triggers above; the 02:40Z one also carries proof (i) of the same CC-CMD (a Layer 3 job with NBA finals on the board naming `todaysScoreboard_00.json` 0 times, before 05:00Z) and the instruction to apply U0 to U3 and append the result to the CC-CMD.

## Defects in my own work this session (Rule 77)

1. `0aa16d5` wrote two STAGED rows with no verifier. Repo guards was red on it from 16:06Z (run 1340) and stayed red through run 1347; the fix was pushed at 21:51Z, about 5 hours 45 minutes after the commit. The failing step is named in the Repo guards run of the commit that introduced it; a docs-only commit needs that run read as much as a `src/` one.
2. The first verdict mutation run left one survivor (P15): the parser's carriage-return strip was dead code, and on bare `\r` it made a log read "incomplete". Removed; three tests fail with it; P15 adds it back and is caught.
3. Running `guards.yml` step by step before pushing found a second defect in the fix itself: `scripts/check-scope-claims.mjs` rule R1 fired on my mutation script (four lines containing "every ... is" over a hardcoded `FILES` list). Four spots reworded to "each"; no `// SCOPE:` added because the file claims no population.
4. Separate repository, same night: the laboratory's `verify` was red from 21:32Z on each of the three pushes of the NBA client path probe's mutation script (`check:mutate-copy`, 5 of 7 clauses), found at 22:35Z and fixed in laboratory `e9423585`. Recorded in that repository's `outbox/nba-client-path-probe-2026-12-08.md`.

## Open items

- **Owner decisions** (recorded in the client HANDOFF and the CC-CMD; none is deferred work): the stint figure (recommendation: do not show it); reviving Lineup Edge (the provider's GOAT tier and a V2 id path); whether to reduce the 57 glyphs behind the raised chrome-inventory ceilings; whether the client's pre-push walk should ignore what git ignores.
- **Not established:** any real in-play reading of `active` (the fixtures are designed); the client's own parse of a live box score (the laboratory's `nba-client-path-probe.yml` is the instrument, armed for tonight).
