# Session 2026-12-05 — Regenerate `src/route-provenance.js` so `/uefa/schedule/:slug` can deploy

## Why

`0a8f497` (`GET /uefa/schedule/:slug`) hand-added one line to `src/route-provenance.js` and did not regenerate the file.
`Deploy RELAY Worker` run 47488060002 (head `0a8f497`) failed at the step
"Route provenance manifest matches the code, and the stamp is safe":
`FAIL the manifest matches the code it describes -> src/route-provenance.js is stale. Run: node scripts/build-route-provenance.mjs`.
The route was therefore never deployed. Probe 2026-12-05 ~12:50Z against the live relay:
`GET /uefa/schedule/uefa.champions` -> `403 Path not allowed` (the `/nba/*` catch-all answering an unrouted path).

## What changed

- `src/route-provenance.js`: regenerated with `node scripts/build-route-provenance.mjs`. Diff is exactly 3 lines:
  the route count in two comments (192 -> 193) and `ROUTE_PROVENANCE_GENERATED_AT`. No route entry changed.

## Verified before the push (probe output, not reading)

- `node scripts/check-route-provenance.mjs` as committed at `106ee38`: 2 FAIL lines. After regeneration: 0 FAIL lines.
- `node --check src/route-provenance.js`: ok.
- Every `run:` step of `.github/workflows/deploy.yml` between the provenance step and "Deploy to Cloudflare Workers" (76 steps) was run locally:
  - In a `git archive` copy (no `.git`): 66 pass, 10 fail. I did not trace why each of the 10 failed there.
  - Re-run in a real clone (`git clone`, change applied): 9 of those 10 pass, so those 9 failed because the copy had no repository, not because of the change.
  - The 10th, `the CFB seeder-note staged verdict and its executor are mutation-tested`, reported `BROKE E12 ... 23 of 24 mutations caught` ONCE.
    Not reproduced: 24 of 24 caught on `origin/main` without the change, and 24 of 24 caught on two reruns with the change.
    The harness counts a crash or a 60 s timeout as BROKE and does not say which; I did not capture it. CAUSE UNPROVEN.
- NOT run locally: the steps BEFORE the provenance step (they passed in run 47488060002 on the same source) and every post-deploy step
  (STRUCTURAL / PROBE / COURIER / BOOTSTRAP, which need the deployed Worker and secrets).
  Earlier failed deploys: `d33d90c` failed at "No absence-collapse site appears beyond the baseline"; `a83179e` failed at
  "STRUCTURAL 6 - WOW 6 /journalism/generate e2e". Neither was investigated here.

## Done condition (Rule 87)

`GET https://field-relay-nba.jeffunglesbee.workers.dev/uefa/schedule/uefa.champions` returns HTTP 200, `X-Source: r2`, and a JSON body whose
`competition` is `uefa.champions` and whose `fixtures` has 144 entries (54 unplayed, 2026-12-05 capture). The deploy run id and the probe output
are recorded in the manifest commit that follows this one.

## Not changed

`src/index.js`, `wrangler.toml`, `CONTRACTS.md`. The `/uefa/schedule/` response shape (`competition`, `season`, `generated_at`,
`fixtures[{id,date,completed,homeId,awayId}]`) is produced by `field-tonight/scripts/build-uefa-schedule.mjs` and consumed by
`field-tonight/src/Tables.fs` (`uefaScheduleFromBody`); it is not listed in this repo's `CONTRACTS.md`. That gap is real and untouched here.
