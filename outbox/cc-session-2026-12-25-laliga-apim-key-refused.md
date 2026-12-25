# Session 2026-12-25 (evening) — LaLiga refuses the relay's apim key; the probe the owner approved shows the site's own key works

**Date:** 2026-12-25, UTC 20:02Z to about 23:00Z. **Trigger:** the daily read of 20:02Z found `silently-dead-crons` red (run 51830745521, 18:40Z): NEW decay `jeffunglesbee-create/field-relay-nba:.github/workflows/undocumented-api-health-check.yml`, red on its last four scheduled runs.
**Owner's word:** "Yes", given to my question: dispatch the client's `LaLiga Apim Verify Probe` once (it loads laliga.com in a headless browser on a runner, tests the relay's key, and commits one result file to the client's `outbox`; no credits).
**CC-CMD:** `docs/CC-CMD-2026-12-25-laliga-apim-key-refused.md`, filed here (BUILD-ON-A: no CC-CMD covered the key; the health-check CC-CMD of 2026-08-02 only got a pointer). Status OPEN.
**Evidence:** `outbox/laliga-apim-probe-read-2026-12-25.log` (commands, output, the fingerprint reader, its six mutants).

## HEAD progression

| repository | commits |
|---|---|
| field-relay-nba | `dcf14e1` → the commit carrying this document (docs and outbox only: the CC-CMD, this session doc, the evidence log, a pointer in the health-check CC-CMD, a HANDOFF entry) |
| jubilant-bassoon | none landed. Run 51853052371 made a commit on the runner (`8f2df57`) that was refused at the push and never reached `main` |

## What happened, in order

| step | what | proof |
|---|---|---|
| daily read | found the red watch and the cause: LaLiga answers 401 through the relay since the 2026-12-22 19:51Z reading; relay code unchanged over that window | evidence log sections 1 and 2 |
| the owner's "Yes" | dispatched `laliga-apim-verify-probe.yml` on the client's `main` at 21:49:40Z, once | run 51853052371, job 160310182257 |
| the run | Playwright step succeeded (8.2 s); the Push result step failed, so the result file is only in the job log | the log, section 4 of the evidence log |
| the read | printed result read by fingerprint: 5 assertions pass, 6 of 6 mutants red | evidence log section 3 |

## What the probe showed (fingerprints are the first 8 hex of sha256)

- The relay's key (`299dd36b`) is refused by LaLiga from inside the real laliga.com page on a runner: **401**.
- The site's own `clasificacion` call (countryCode=GB) was answered **200** with a different key, `b154026d`, passed as `subscription-key=` in the URL.
- Two fields of the probe's result do not mean what their names say: `subscriptionKeyInNextData` is the first 32-hex string in the page data (`8d142746`, not the working key), and `realClasificacionRequestHeaders` is the LAST clasificacion response seen, which is the probe's own call (`299dd36b`). I first read the latter as the site's request; comparing the fingerprints before writing anything down showed it was not.
- Not known: whether a Worker secret `LALIGA_APIM_KEY` shadows the constant, and whether LaLiga's response shape changed. Tasks 2 and 3 of the CC-CMD decide both.

## Why the probe's artifact is missing

The workflow runs `npm ci`, whose `prepare` script sets `core.hooksPath` to `scripts`; the client's `scripts/pre-push` (added 2026-12-08, `bb7540ca`) refuses a push when no sibling `field-relay-nba` checkout exists, and a runner has none. The workflow's last run was 2026-08-02, so this was the first run that met the hook. Measured over the 55 client workflows that install dependencies and push: 22 have a newest run since the hook (18 success, 4 failure) and only this one failed at its push step; 33 have not run since and are untested. The fix is Task 4 of the CC-CMD (the owner's call; nothing was changed here, TOUCH-ONLY).

## Integration state (Rule 65)

- **Producer:** LaLiga's apim → the relay's `/laliga-apim/clasificacion` (a handler in `src/index.js`, answers `{available, data}` or `{available:false, upstreamStatus}`) → the client's LaLiga standings, which per the check's own metadata fall back to football-data standings on `available:false` (not tested) → the daily health check reads the route.
- **Status:** the cause is VERIFIED (probe run, reader, mutants). The fix is STAGED. Blocked by: the owner's word for Task 1 (a production credential and a deploy). Unblocked when: the owner answers. Verify with the command in Task 2 of the CC-CMD.
- **Known mismatches:** the two probe fields above; the probe's push step.

## Attribution

- The red health check is an upstream refusal, not a commit: nothing relevant changed in the relay between the last OK and the first red reading.
- The failed push is an interaction between a 2026-08-02 workflow and a 2026-12-08 hook; no single commit is at fault.
- My own slips, both caught before anything was published: the mutation harness's splice kept a closing brace twice (five of six mutants read MISSED until its `assertion N FAIL` column was read, then it was fixed and a re-spliced control added), and the first reading of `realClasificacionRequestHeaders` as the site's request.
- In my question to the owner I said the probe would commit one result file to the client's `outbox`. That part did not happen; the result is in the job log and in the evidence log.

## Coverage (Rule 91)

One probe run, one page load, one 200 response. The exposure table covers 55 of 55 client workflows that match `npm ci|npm install` and `git push`, one newest run each; the 33 without a post-hook run are not measured.

## Nothing deferred without a CC-CMD (Rule 87.4)

Everything open is in Tasks 1 to 4 of `docs/CC-CMD-2026-12-25-laliga-apim-key-refused.md`, each gated on the owner's word and each with its verify command or done condition.
