# Session doc: the `/espn-summary` allow-list admits the college league slugs (2026-12-04)

Spec: `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md`, section "Item 6". Origin: field-tonight consumers slice 4 (college "Last five games" and head-to-head from `/espn-summary`), session doc `outbox/cc-session-2026-12-03-consumers-from-the-dossier-prototype.md` in field-tonight.

## Manifest (Rule 87, task 5)

| | |
|---|---|
| commit | `a83179e49485c7985467b5b9e125f60017724dca` on `main` (HEAD was `77d3c12`, equal to `origin/main`, when it was made) |
| files | `src/index.js` (one character), `scripts/check-espn-summary-allow-list.mjs`, `scripts/mutate-espn-summary-allow-list.mjs`, `.github/workflows/deploy.yml` (one step), the CC-CMD |
| deploy run | 47342490571. Gate step passed 13:54:11Z. `Deploy to Cloudflare Workers` succeeded 13:56:41Z to 13:57:04Z. Run conclusion FAILURE at a later step (below). |
| done condition | both college routes 200 through the live relay, `application/json`, a body that carries `lastFiveGames`; NFL control still 200 |

## What was probed, in order (Rule 87 task 1, Rule 100)

1. The live relay, before the change (`probe_relay_route`): `/espn-summary/sports/football/college-football/summary?event=401869535` 403 `ESPN Summary path not allowed` (29 bytes); `/espn-summary/sports/basketball/mens-college-basketball/summary?event=401926079` the same 403; the NFL control 200.
2. The source: `src/index.js:1024` `espnSummaryAllowed` matched the league against `[a-z0-9.]+`; `espnStandingsAllowed` (line 1020) already used `[a-z0-9.-]+`.
3. The function has ONE call site, the `/espn-summary` handler (`src/index.js:18315`), whose only branch on it is the 403.

## The check, run red first (Rule 90)

`scripts/check-espn-summary-allow-list.mjs` cuts the real function out of `src/index.js` by name and runs it. On the unfixed source its first version had 19 assertions and 5 FAILED: the four college inputs, and `/sports/football/../summary` (the pattern admits `..` as a league segment). The fifth is not part of this item and is not touched (TOUCH-ONLY-A): it was removed from the check and recorded as an observation in the CC-CMD (not probed against the vendor host, so no effect is claimed). A prefix assertion (`/x/sports/football/nfl/summary` must be refused) was added because, reading the patterns, the dropped-start-anchor mutation had no assertion that could fail on it; that was reasoned before the harness ran, not observed. Final: 19 assertions, 0 failed on the fixed source; the four college ones red on the unfixed one.

`scripts/mutate-espn-summary-allow-list.mjs`: 10 mutations (the old pattern; a dropped end anchor; a dropped start anchor; a slash in the class; the query not stripped; uppercase admitted; a hyphen in the sport segment; an empty league; an optional league; `return true`), each asserting its anchor unique and its effect present before the verdict, restoring by the bytes it read first, and requiring the file byte-identical at the end. 10 of 10 caught, each by the assertion it names. It runs in the deploy gate (step 100) beside the other source checks and passed there.

## Verification, after the deploy

| route (through the live relay) | before | after |
|---|---|---|
| `/espn-summary/sports/football/college-football/summary?event=401869535` | 403, 29 bytes | 200, `application/json`, 120,077 bytes, begins `{"boxscore":`, carries `lastFiveGames` |
| `/espn-summary/sports/basketball/mens-college-basketball/summary?event=401926079` | 403, 29 bytes | 200, `application/json`, 79,277 bytes, begins `{"boxscore":`, carries `lastFiveGames` |
| `/espn-summary/sports/football/nfl/summary?event=401873096` (control) | 200 | 200, `application/json`, 592,120 bytes |

NOT verified: that the two college bodies carry a `header` key (the probe tool prints a prefix of about 12 KB). The CC-CMD's done condition first said so; it was corrected, not assumed. field-tonight's decoder is the next reader of these bodies.

## The residual: the deploy run's conclusion is failure, and the cause is not established

Step `STRUCTURAL 6 — WOW 6 /journalism/generate e2e` ended `Process completed with exit code 28` at 13:57:53Z, 20 s after it started: curl's `--max-time 20` on `POST /journalism/generate` (a one-sentence baseball prompt). The steps after it were skipped: structural 7, the probes, the Courier and bootstrap steps, and `the routes this deploy touched still answer`.

Read, not assumed:

- That request is not on a path the changed function is on.
- The step succeeded in each of the five previous deploy runs (47278096618, 47195713491, 47195137832, 47180009690, 47177399910), in 2 to 3 s each.
- Of the last 40 deploy runs (2026-11-24 to 2026-12-04), 10 failed. This one is the only failure at this step; the other nine failed at earlier gates (a Courier secret-sync gate 4 times, a staged-claim verifier twice, and one each at the absence-collapse baseline, the bare-empty-catch gate and the brace counter).
- The other three workflows on the SHA (Repo guards, Workflow YAML Gate, cbb archive on a real SQL engine) are success.

What is NOT known: why this one request took longer than 20 s (the proxy, the model behind it, or the first request after a deploy are guesses and are not claimed). Nothing was re-run: a re-run is a 30 to 55 minute deploy, and the Actions budget is the standing constraint. The next push that touches `src/**` runs the step again, which is the test; if it times out a second time, it is a finding with its own CC-CMD and `scripts/jlayer-model-probe.mjs` (direct POSTs to the proxy, unique prompt per call) is the instrument.
