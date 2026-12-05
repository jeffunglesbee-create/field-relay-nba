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

## Result (manifest, written after the deploy)

- Commit: `cad34bb` on `main` (pushed 2026-12-05 ~13:17Z).
- Deploy: `Deploy RELAY Worker` run 47524190471, head `cad34bb`: `deploy` job success, `verify` job success, 0 failed steps
  (run started 13:17:28Z, finished by 13:55:47Z; the previous run on `0a8f497`, 47488060002, failed at the provenance step).
- Done-condition probe, 2026-12-05 ~14:00Z, via the FIELD Handoff `html_probe` (a Worker-IP GET; the sandbox cannot reach `*.workers.dev`):

  | route | HTTP | `bytes` | body prefix |
  |---|---|---|---|
  | `/uefa/schedule/uefa.champions` | 200, `application/json` | 13608 | `{"competition":"uefa.champions","season":"2026-27","generated_at":"2026-12-05T06:36:25.514Z","fixtures":[...` |
  | `/uefa/schedule/uefa.europa` | 200, `application/json` | 13685 | `{"competition":"uefa.europa","season":"2026-27","generated_at":"2026-12-05T06:36:28.066Z","fixtures":[...` |
  | `/uefa/schedule/uefa.europa.conf` | 200, `application/json` | 10380 | `{"competition":"uefa.europa.conf","season":"2026-27","generated_at":"2026-12-05T06:36:30.511Z","fixtures":[...` |

  Before the fix the same URL answered `403 Path not allowed`.
- What this proves and does not: the probe tool shows a prefix of each body, so the fixture count (144 / 144 / 108) is INFERRED, not counted:
  each live body's byte length equals the byte length of the committed `field-tonight` capture of the same competition
  (`test/fixtures/schedule-uefa.*.json`: 13608 / 13685 / 10380), captured 20 minutes earlier in the same format.
  `X-Source: r2` and the full response headers were not read.
- NOT verified: `field-tonight` Lens 3 rendering the league-phase projection from this route in a browser (needs a runner; the deployed page's
  projection note should now be `ProjectionActive` instead of "UEFA schedule unavailable"). The STAGED unblock is: dispatch a deployed-page probe
  against `https://field-tonight.jeffunglesbee.workers.dev/?lens=pickem` (corrected 2026-12-05: this line said `?lens=3`, which is the keyboard shortcut and not a lens key; field-tonight `src/Lens.fs` sends any unknown `?lens=` to the board, which has no Tables panel) and read `data-testid="table-projection-note"` for `data-method="scoreline-poisson-v1"`.
- Residual: one `BROKE E12` in `mutate-staged-verdicts-cfb-seeder-note.mjs` during the local pre-run, not reproduced on three reruns, cause unproven (above).

## Addendum, 2026-12-05 later: the counts, and the CONTRACTS.md gap closed

- **Counted, not inferred (committed copies):** `node -e` over field-tonight `test/fixtures/schedule-uefa.{champions,europa,europa.conf}.json` (a COPY of the R2 object, `generated_at` 2026-12-05T06:16:58Z, 06:17:00Z, 06:17:01Z):

  | competition | fixtures | completed | unplayed | bytes |
  |---|---|---|---|---|
  | uefa.champions | 144 | 90 | 54 | 13608 |
  | uefa.europa | 144 | 90 | 54 | 13685 |
  | uefa.europa.conf | 108 | 72 | 36 | 10380 |

  144 = 36 teams x 8 matches / 2; 108 = 36 x 6 / 2, so each file holds the whole league phase and no knockout tie.
- **Still inferred (the live bodies):** the live count of 144 / 144 / 108 rests on equal byte lengths, as above. Nothing counted the live fixtures. The count is written to be counted by the deployed-page check below, which reads the page that decodes the live body.
- **The CONTRACTS.md gap in "Not changed" is closed:** `GET /uefa/schedule/{slug}` has its own section in `CONTRACTS.md` since `458e7b6` (relay) and `fb4139d` (jubilant-bassoon); both identity checks concluded success on those commits.
- **The deployed-page check is built:** field-tonight `scripts/tonight-deployed-probe.mjs` now reads the three UEFA tabs of `?lens=pickem` (`outbox/cc-session-2026-12-05-uefa-deployed-check.md` there). Run 47554470322 (2026-12-05T18:35Z, head `f7cb3a3`): `ucl`, `uel` and `uecl` each showed 36 clubs and the `scoreline-poisson-v1` note, `uefaProjection.verdict` `AGREE`, overall `PASS`. This closes the NOT-verified item above. It does not count the live fixtures (the note's match counts are constants in the page), so 144 / 144 / 108 on the live bodies stays inferred from byte lengths.
