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


---

## Part 2 (2026-12-09, 00:00Z to about 01:45Z): the live read is committed, the client's second-caller defect is fixed, the first-final proof is armed

**Spec:** the same CC-CMD, addendum "2026-12-09" (a pure append; its Status block is unedited). **This repo's commit for this part:** the docs commit that carries this text. No `src/` change: the code and the records it cites are in jubilant-bassoon and field-laboratory.

### HEAD progression (the repositories where the work happened)

| repo | commit | time (UTC) | what |
|---|---|---|---|
| field-laboratory | `38c3cf00` | 00:25Z | the first live probe, run 48192287299 (dispatched 00:02:12Z): NOT JUDGED, because the game tipped late (the board read `pre` until about 00:13Z, and both compound prompts were built before that) |
| field-laboratory | `18cb029a` | 00:46Z | the second live probe, run 48197453139 (dispatched 00:35:56Z): PASS, 13 of 13 checks, one game, one moment; **done condition 3 (ii)** |
| field-laboratory | `41607e60` | 01:02Z | diagnostic: every POST in the probe's JSON carries `games` and `leagues` |
| jubilant-bassoon | `8d76f20` | 01:09Z | `fetchNBALiveBoxscore` hands a second caller the read that is out, not null (SW `2026-12-08h`) |
| field-laboratory | `2c9890ac` | 01:22Z | the A764 harness re-run on the `8d76f20` page, 21 of 21 |

### What was built, per commit

- `8d76f20` (client, 7 files: the served page `src/legacy/field.js`, `index.html` and `sw.js` (+29 / -5 in those three since the `g` build), `smoke.js`, the A762 harness and its two result files): the old body of `fetchNBALiveBoxscore` is `readNBALiveBoxscore`; `fetchNBALiveBoxscore` keeps the read that is out in `_nbaLiveBoxscoreInflight[eid]` and deletes it when the read settles. The two callers (the compound brief and RAI Tier 0) are unchanged. Smoke A762 R11, R12 and R13 were written first and R11 was red on the unfixed text; harness rows W1, W2, W3, W5 and W7 were added with their red sets declared before the run.
- `41607e60` (laboratory): `leagueCounts(prompt)` in `scripts/nba-client-path-probe.mjs`; pinned by P14 (self-test 63 of 63), with M57 and M58 turning only P14 red (58 of 58 caught).
- `18cb029a` and `38c3cf00` are the workflow's own commits of its logs.

### Verified, and where (Rule 91: each line says what it covered)

| what | where | result |
|---|---|---|
| a live NBA game's box score read through the client's own path | runner, run 48197453139, laboratory `18cb029a` | PASS, 13 of 13 checks; 1 game, 1 compound prompt in 14 loads, 1 moment; `[LEADERS]` and `[OFFICIALS]` lines printed; `[FOUL TROUBLE]` not owed; `[ON COURT]` not judged (STAGED) |
| the first live probe | runner, run 48192287299, laboratory `38c3cf00` | NOT JUDGED (late tip); read from its committed JSON: ATL–BOS `pre` on 90 of 240 board samples, `in` on the remaining 150 from t = 457 s; compound prompts at t = 3.6 s and 3.8 s only |
| prompts per page load | the committed JSON of both live runs | first load: 12 prompts of 7.6 K, 1 or 2 compound (22.8 K to 23.0 K), 6 of 9.6 K, 1 or 2 of 9.7 K; every later load (9 and 13 of them): the 12 prompts of 7.6 K only. A run judges the moment of its first load; the guard that stops the compound prompt on a reload is NOT established |
| the build on the site | Deploy gate runs 48139395818 (`d39eb4a`, `2026-12-08e`, attempt 1) and 48202435133 (`8d76f20`, `2026-12-08h`, attempt 2) | each run's own assertion line "live site confirmed serving …" |
| the second-caller fix | smoke A762 R11 to R13 on the page's function text; Deploy gate log of `8d76f20` "Results: 1304 passed, 0 failed"; A762 harness 91 of 91 edits, 61 smoke + 30 unit rows as declared; the laboratory's A764 harness 21 of 21 | all as declared |
| six workflows on `8d76f20` | runner | Deploy gate 48202435133, Smoke Test + Live Verify 48202435265, chrome inventory 48202435311, Desktop Chrome Viewport Audit 48202435091, Desktop Safari Viewport Audit 48202435227, Code Map (L3) 48202435081: all `success` |
| the Layer 3 job of that push, as a control for proof (i) | job 147961060889 | `success`, 38 pass · 0 fail · 4 skip; F03 and F10 `✓`; `grep -a -c todaysScoreboard_00.json` on its log prints 0. Not proof (i): no NBA game was final on the board (read 01:29:48Z, `/v2/games?sport=nba&date=2026-12-08`: ATL–BOS `live` Q3 10:44, MEM–SA `pre`, `count: 2`) |
| the laboratory's own guards on `2c9890ac` | runner, run 48204310236 | `success` |

Not run here, and not claimed: any judged live moment after the first load of a run; any live game on the `h` page (the live read of section 2 went through `g`; the page differs from `h` by the wrapper only, by `git diff --stat` and the `field.js` diff); the stint figure; `[ON COURT]`.

### STAGED (Rule 74): proof (i) of the CC-CMD's done condition 3

- **What is staged:** a Layer 3 job with NBA finals on the board names `todaysScoreboard_00.json` 0 times, with F03 and F10 passing.
- **What blocks it:** no NBA game is final. At 01:29:48Z ATL–BOS was in the third quarter (BOS 67, ATL 48) and MEM–SA had not started.
- **What unblocks it:** ATL–BOS `state` reading `final` on `/v2/games?sport=nba&date=2026-12-08` (the relay's word for a finished NBA game), expected about 02:15Z to 02:30Z, and a Layer 3 job run after it and before 05:00Z (the ET date rolls and the finals leave the board).
- **Verify:** `gh api repos/jeffunglesbee-create/jubilant-bassoon/actions/jobs/<job id>/logs | grep -a -c todaysScoreboard_00.json` prints `0`, and the same log holds `✓` lines for F03 and F10.
- **Armed (Rule 87.3), so not a carry-forward:** `trig_01EVqxzs1HmyBobdj9K9mox9` (02:40Z), which also dispatches the second live box-score probe and, after about 04:20Z, applies U0 to U3 and appends the result to the CC-CMD; `trig_0186sBrSGb2mJZX6i1kGL6tF` (02:36Z), the third client-path probe, now dispatched only once the board reads MEM–SA `live`.

### Defects in my own work this part (Rule 77)

1. **The race of the second caller was carried as a working hypothesis for the NOT JUDGED rehearsal** until I read the prompts. The prompts have no NBA block at all, and the box score adds lines to a block without deciding whether the game has one, so the race cannot explain it. Withdrawn before it was written into any record; the race remained a defect on its own terms, and the narrow claim for it is in the CC-CMD.
2. **The first live probe was armed from the scheduled tip.** The game started about 13 minutes late, so the run began on a board that read `pre` and built its only compound prompts before the game was in play. Neither live run judged a later moment (table above), so a run started before the game is in play was lost; the third run waits for `live`.
3. **The second-caller defect was in what I shipped.** A gate that stamps at the start of a read and fills its cache at the end was kept as it came (the plan's build item 3: "same cache, 90 s guard and result keys"), and A762's cases R1 to R10 had no case with two callers at once. Fixed in `8d76f20`; R11 is red on the unfixed text. It was not seen in production or in any probe run.
4. Earlier in the same evening, in the laboratory: my first rehearsal run (48169230077) found defects in my own judge and a vacuous tampered check; fixed and re-proven in run 48173840514 (laboratory note, sections "what the first rehearsal found" and "Result of the re-run").

### Open items

- **Owner decisions** (as in Part 1; none is deferred work): the stint figure (my recommendation stays: do not show it); reviving Lineup Edge (the provider's GOAT tier and a V2 id path); whether to reduce the 57 glyphs behind the raised chrome-inventory ceilings; whether the client's pre-push walk should ignore what git ignores.
- **Not established:** the guard that stops the compound prompt on a reload (candidates read, none observed); why the clean rehearsal of run 48197453139 had no NBA block (the `games` and `leagues` fields of the probe run dispatched at 01:20Z will say whether the twelve-game limit or the sections' contents did it).
