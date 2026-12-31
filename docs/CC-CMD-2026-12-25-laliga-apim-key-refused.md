# Claude Code Command — LaLiga stopped accepting the relay's subscription key between 2026-12-21 and 2026-12-22; `/laliga-apim/clasificacion` answers 401 and the health check has been red for four scheduled runs

**Date:** 2026-12-25
**Repo:** field-relay-nba (Task 4 is in jubilant-bassoon and is the owner's call)
**Branch:** main — commit directly, no feature branch, no PR
**Type:** B (correctness) — an upstream refuses our credential; detection worked, the remedy is a production change
**Status:** PARTIAL — Tasks 1, 2 and 4 are done and read live on the owner's "Yes, do both" (2026-12-25): the key is swapped (commit `5f669fb`), the deploy ran (run 51871149799), the health check read `laliga-apim` healthy (run 51875548291) and the client probe's push landed (run 51867398293). The owner's second "Yes" (the evening of 2026-12-25 ET) added the guard in the client's `prepare` script (client commit `b6d5ca8`, read on a runner in client run 51881884952). Task 3 was not needed. What remains is time-gated, not deferred: done-condition items 2 and 3 wait for the next scheduled run of the health check and the dead-crons watch after it (the Readings paragraph says when and with what command).
Session doc: `outbox/cc-session-2026-12-25-laliga-apim-key-refused.md`. Evidence: `outbox/laliga-apim-probe-read-2026-12-25.log` (the cause) and `outbox/laliga-apim-fix-read-2026-12-26.log` (the fix).

**Rule 47:** untouched. The route is a pass-through of LaLiga's own standings; the change is one credential constant.

## Why this exists

`docs/CC-CMD-2026-08-02-undocumented-api-health-check.md` built a check for two reverse-engineered upstreams and ruled that it detects and records, never remediates. It has now done its job once. The newest scheduled run of `silently-dead-crons` (51830745521, 2026-12-25 18:40Z) is red on a NEW decay, `undocumented-api-health-check.yml`, which failed its last three scheduled runs (12-22, 12-23, 12-24) and a fourth at 19:14Z on 12-25. Nothing in the repository says what to do about it, so this document does.

## What is measured (2026-12-25, every key shown as the first 8 hex of its sha256, never as a value)

| premise | the one command | result |
|---|---|---|
| the 401 is LaLiga's, not the relay's | `sed -n '69,103p' src/cache-helpers.js` | `relayFetch` fabricates only a 502 (network error) and a 400 (the reserved query parameter `__field_relay_key`, which this URL does not carry: `searchParams.has` is false); a non-OK upstream is returned as `status: upstream.status`. The handler's `upstreamStatus: 401` is LaLiga's |
| the relay changed on 12-22 | `git log 97739da2..d39f0c54 -- src/cache-helpers.js` and `git diff` of `src/index.js` over the same range, counting lines that name LaLiga or apim | 0 commits, 0 lines (97739da2 and d39f0c54 are the heads of the last OK and the first 401 readings) |
| when the check went red | `git log -- outbox/undocumented-api-health-check-latest.json` | last OK reading 2026-12-21 21:33Z, first red 2026-12-22 19:51Z, red at all four readings since; the Bundesliga half stayed healthy |
| the old key is refused at the source | client run 51853052371, the probe's in-page fetch with the old key | **401** from inside the real laliga.com page on a runner. The old key is the relay's fallback (fingerprint `299dd36b`, the same value the client probe still holds as `CONFIRMED_KEY`) |
| the site works today with another key | the same run, the site's own `clasificacion` call (countryCode=GB) | **200**, with the key in the URL as `subscription-key=`, fingerprint `b154026d` |
| the first 32-hex string in `__NEXT_DATA__` is the key | the same run's `subscriptionKeyInNextData` | **refuted**: it is `8d142746`, not the working key. The probe's field does not hold the key |
| `realClasificacionRequestHeaders` is the site's request | its `ocp-apim-subscription-key` | **refuted**: it is `299dd36b`, the probe's own call (the field holds the LAST clasificacion response seen) |
| this sandbox can check the new key | `curl` to `apim.laliga.com` | refused by the agent proxy (HTTP 403, host not allowed), so verification runs on a runner |

`outbox/laliga-apim-probe-read-2026-12-25.log` holds the commands, their output, a reader that prints only fingerprints and asserts the five claims above, and its six mutants (6 of 6 red). The first run of the mutation harness missed five of six because its own splice kept a closing brace twice; the log says so.

**Coverage (Rule 91):** one probe run, one page load at 2026-12-25T21:50:53Z, one 200 response from the site's own call. The new key is read from that one response.

## What is not known

1. **Whether the Worker carries a `LALIGA_APIM_KEY` secret.** `_laligaApimKey(env)` returns `env.LALIGA_APIM_KEY` first and the constant `LALIGA_APIM_KEY_FALLBACK` second. A secret holding the old key would shadow a corrected constant. Secrets cannot be read here. Task 2 decides it.
2. **That the client's standings keep working.** The check's own metadata says the client falls back to football-data standings on `{available:false}`. Nobody has loaded the client with the route in this state.
3. **Whether LaLiga rotated the key or revoked one of two.** Only today's state is measured: the old key is refused and the site's key is accepted. The site may have used its key for longer than the relay's was refused. The fix is the same either way.
4. **That LaLiga's response shape is unchanged.** The probe recorded no body (`sampleTeams` is empty in both the 2026-08-02 run and this one). Task 2's check reads `hasExpectedShape`.

## Tasks

**Task 1 — put the working key in the constant (DONE 2026-12-26 on the owner's "Yes, do both"; see Result).**
- Source of the value: the `subscription-key=` parameter of the 200 `clasificacion` response in the job log of client run 51853052371 (job 160310182257). Extract it into a shell variable, check that its sha256 starts with `b154026d`, and never print it. If the log has expired (GitHub keeps 90 days), the probe is dispatched once more, with the owner's word.
- Change: the value of `LALIGA_APIM_KEY_FALLBACK` in `src/index.js` (the constant above `_laligaApimKey`) and a one-line dated comment. Nothing else.
- Callers (Rule 13, read 2026-12-25): `_laligaApimKey` is called only by `_laligaApimHeaders`, which is called only by the `/laliga-apim/clasificacion` handler. The health check and the client's route verifier read the route, not the constant.
- Before the push: `node --check src/index.js`, and the gate sweep on a runner (`.github/workflows/gate-sweep.yml`, HANDOFF 2026-12-25), because a push to `main` that touches `src/**` runs the pre-deploy gates and one red gate blocks the deploy.
- Push to `main`; `deploy.yml` deploys it. Read that run to its end.

**Task 2 — prove it with an artifact (Rule 89), in the same session as Task 1.**
- Dispatch `undocumented-api-health-check.yml` once on `main`, wait for it, read `outbox/undocumented-api-health-check-latest.json` at the commit the run made, and run:
  `node -e 'const d=JSON.parse(require("fs").readFileSync("outbox/undocumented-api-health-check-latest.json","utf8")); const r=d.results.find(x=>x.name==="laliga-apim"); console.assert(r.healthy===true&&r.available===true&&r.hasExpectedShape===true, JSON.stringify({healthy:r.healthy,available:r.available,upstreamStatus:r.upstreamStatus,hasExpectedShape:r.hasExpectedShape})); console.log("laliga-apim healthy:", r.healthy)'`
- Pass is `laliga-apim healthy: true` with no assertion message. `hasExpectedShape` false with `available` true means LaLiga changed the response shape too; stop there and write it up, do not adapt the client in this document.

**Task 3 — only if Task 2 still shows `upstreamStatus: 401` (the owner's word first). NOT NEEDED: Task 2 read healthy; see Result.** That reading means a `LALIGA_APIM_KEY` secret shadows the constant. Replace or delete the secret from a runner that holds the deploy token, then repeat Task 2. A secret is a production credential; it is not touched without the owner's word.

**Task 4 — the client probe's own defects (jubilant-bassoon). The install flag is DONE 2026-12-26 on the owner's "Yes, do both"; the guard in the client's `prepare` script is DONE the same evening on the owner's second "Yes"; the extraction defects stay the owner's call, see Result.**
- *Its Push result step cannot land its artifact.* `npm ci` runs the client's `prepare` script (`git config core.hooksPath scripts`), which installs `scripts/pre-push` in CI, and that hook (added 2026-12-08, `bb7540ca`) refuses any push with no sibling `field-relay-nba` checkout. The workflow last ran on 2026-08-02, before the hook, so this is the first run that met it. Result: the run's commit `8f2df57` never reached `main`; the result file there still reads 2026-08-02.
- *How far it reaches (measured, 55 of 55 client workflows that match `npm ci|npm install` and `git push`):* 22 have a newest run since the hook, 18 of them succeeded and 4 failed; only this workflow failed at its push step (the other three failed at their own probe or check steps). 33 have not run since the hook and are untested, so nothing is claimed about them. Corrected 2026-12-26: counted per job over 154 workflow files, only 2 jobs run `prepare` before a push (see Result); both are among these 33.
- *Options:* `npm ci --ignore-scripts` in this workflow (the hooks are then never installed in CI; Playwright's browser install is its own step), or a stated bypass on the push. The least disruptive is the first, one workflow, one flag.
- *Its extraction is unreliable:* the first 32-hex string in `__NEXT_DATA__` is not the key, and the captured headers are the last response's. The site's key is the `subscription-key` parameter of its own 200 call.

## Result (2026-12-26 UTC, on the owner's "Yes, do both")

| task | what was done | artifact |
|---|---|---|
| 1 | `LALIGA_APIM_KEY_FALLBACK` holds the key the site's own call used. The value was read from the job log of client run 51853052371, asserted to be one distinct value with sha256 prefix `b154026d` before the write, and never printed. One line of `src/index.js` changed (the line count is unchanged), with a trailing dated comment | commit `5f669fb`. Gate sweep run 51866893843 on the scratch branch `sweep/laliga-key`: 184 of 184 local steps passed, 0 failed; 54 of deploy.yml's 238 steps need a secret or run after the deploy. Deploy run 51871149799 on `main`: success, deploy job 226 steps and verify job 19 steps, 0 failed in either; version `188672a0-4b51-4a86-8e6e-2f0fb13858fe` |
| 2 | the health check dispatched once on `main` at 01:10:04Z, after the deploy | run 51875548291, success; its result commit is `41e3779`; the reading stamped 2026-12-26T01:10:24Z has `laliga-apim` at httpStatus 200, available true, upstreamStatus null, hasExpectedShape true, healthy true, and the assertion printed `laliga-apim healthy: true` with no assertion message (exit 0) |
| 3 | not needed | the same reading: a Worker secret holding the refused key would have kept the answer at 401 |
| 4 | the install flag only: `npm ci --ignore-scripts` in `laliga-apim-verify-probe.yml` | client commit `b3d2836`; run 51867398293 (a second, read-only dispatch of the probe, made to show the push lands): every step success, `b3d2836..13c37da main -> main`; client records `5490a5f` |
| 5 | the guard in the client's `prepare` script: it now runs `git config core.hooksPath scripts` only when `CI` is unset (the owner's second "Yes") | client commit `b6d5ca8`; 7 of 7 local arms on a copy of the client's lockfile; client run 51881884952 (a dispatch of the client's decisive Bundesliga probe, mine and read-only, made to show a plain `npm ci` and its push land): every step success, 0 hook banners and 0 refusals in the log, result commit `0474d66`; client records `f48cd3a` |

`outbox/laliga-apim-fix-read-2026-12-26.log` holds the commands and their output, with every key masked.

What the readings do not decide:
- Whether LaLiga rotated its key or revoked one of two: only today's state was measured.
- The probe's result file holds the keys it saw, as it was written to do (three key-shaped strings, in `subscriptionKeyInNextData`, in `realClasificacionRequestHeaders` and in a URL of `allApimRequestsSeen`; the first is not a key). The extraction is unchanged here.
- Answered and corrected 2026-12-26: the guard in the client's `prepare` script for CI is done (client commit `b6d5ca8`). The figure I gave when asking, 33 client workflows that would each stop at their own push, was wrong. It was a per-file text match, published before the one command that refutes it (an install of a named package does not run `prepare`). Counted per job over 154 workflow files, 2 jobs run `prepare` before a push, 47 never did, and 4 already installed with `--ignore-scripts`. The client's session doc `outbox/cc-session-2026-12-25-prepare-ci-guard.md` has the scan, the arms and what is not proven.

## Done condition (a probe output, not "deployed")

1. Task 2's assertion prints `laliga-apim healthy: true` with no assertion message, and the same reading is committed in `outbox/undocumented-api-health-check-latest.json`.
2. The newest scheduled run of `Undocumented API Health Check` concludes `success` (it runs daily, `0 13 * * *`, and has started 4 to 9 hours late; late is not dead).
3. The `silently-dead-crons` run after that prints `NEW, not in the baseline  : 0`, with `undocumented-api-health-check.yml` absent from `FAILING 3 CONSECUTIVE RUNS`.

Readings so far (2026-12-26): item 1 is met (section 4 of `outbox/laliga-apim-fix-read-2026-12-26.log`). Items 2 and 3 wait for events, not for work. The health check's scheduled run for 2026-12-26 is set for 13:00Z and has started 4 to 9 hours late; the dead-crons watch runs at 18:40Z each day, so the watch of 2026-12-26 may still read red and the watch of 2026-12-27 should read clean. Verify, read-only:
- `gh api "repos/jeffunglesbee-create/field-relay-nba/actions/workflows/undocumented-api-health-check.yml/runs?event=schedule&per_page=1" --jq '.workflow_runs[0] | [.conclusion, .created_at] | @tsv'` prints `success` and a `created_at` on or after 2026-12-26T13:00:00Z.
- The newest `silently-dead-crons` run created after that prints `NEW, not in the baseline  : 0` and does not list `undocumented-api-health-check.yml` under `FAILING 3 CONSECUTIVE RUNS`.
Two check-ins of this session read them (2026-12-26 23:30Z and 2026-12-27 19:30Z); when both hold, this document's status becomes CLOSED.

**Readings 2026-12-27 to 2026-12-31 (added 2026-12-31, at the 22:45Z check-in):** item 2 holds on every scheduled run since the swap: `success` in runs 51986071611 (12-26), 52151853616 (12-27), 52406406599 (12-28), 52609275088 (12-29), 52830091914 (12-30) and 53033248976 (12-31). Item 3 holds in part. The health check is named in none of the five committed logs of the scheduled watch runs 52148922216, 52398027922, 52600997967, 52823273366 and 53027906899 (12-27 to 12-31), so it was absent from `FAILING 3 CONSECUTIVE RUNS` each time. `NEW, not in the baseline` read 1 on each of the five, never 0: `drama-backfill.yml` on the first four, and `field-playground:.github/workflows/build-check.yml` on 12-31 (`outbox/silently-dead-crons-2026-12-31T20-17-17-073Z.log`). drama-backfill stopped being an error in the first run dated 12-31 (run 52872946241: the 2026-12-23 Knicks vs Jazz game read `unbuildable`, `0 errors`) and ran 3 of 3 `success` that day. build-check fails its step "Chrome inventory (unslop-ui checklist, ratcheted)" on every run since the merge of playground pull request 54 on 12-29 (the check exits 0 at 3f16e9f, 1 at 44a7d43, 1 at b4e374a with 4 findings); it is another repository's work, not this key's. So the literal `NEW 0` has not printed on any scheduled watch run since the swap, each time for a workflow outside this CC-CMD. The question put to the owner on 2026-12-27, close on the substance or wait for `NEW 0`, is unanswered. This document stays PARTIAL and the done condition is not changed here.

## Explicitly not in scope

- No automatic key refresh and no remediation inside the health check: the ruling of `docs/CC-CMD-2026-08-02-undocumented-api-health-check.md` stands. A key that rotates again is again a human decision.
- The dead-cron baseline is not used for this key. An admission would hide a live 401 that has a measured fix.
- No change to the client's standings code, to the Bundesliga key, or to any route.

## Outbox

`outbox/cc-session-2026-12-25-laliga-apim-key-refused.md` (Part 2 records the fix) and `outbox/laliga-apim-fix-read-2026-12-26.log`. Manifest of the fix: commit `5f669fb`, gate sweep run 51866893843, deploy run 51871149799, health-check run 51875548291 with the Task 2 output `laliga-apim healthy: true`, client commits `b3d2836` and `5490a5f`. Still to read at close: done-condition items 2 and 3.
