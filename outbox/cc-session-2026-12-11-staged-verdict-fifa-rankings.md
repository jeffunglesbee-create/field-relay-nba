# Session 2026-12-11 — a verifier for the STAGED rank-resolved comparison (the claim I wrote in f6c986f2e named none)

**Repo:** field-relay-nba. **Branch:** main. **HEAD before:** `88add15fa`. **Why:** Repo guards run 48895351903 on `88add15fa` failed one step, "a staged claim names a verifier that exists and runs (the deploy job's own gate, at push time)". `.github/workflows/deploy.yml` runs the same step, so the next push that touches `src/` would have failed its deploy on it.

## Investigation (Rule 77), before any change

- **Which claim:** the log names `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md`, the bullet "**STAGED: the rank-resolved comparison.**" It is mine, from `f6c986f2e` (the Task 1b result). Not the Task 5 text of `88add15fa`.
- **Why it was not red before:** read from the two runs' step lists, not assumed. On run 48855669509 (`3c1290c61`) this step (13) has conclusion `skipped`: the job had already failed at step 7. On run 48895351903 steps 7, 66 and 74 are `success` (another session cleared their causes) and step 13 is `failure`. So the claim was masked by earlier reds, and became visible when they cleared.
- **The rule it breaks:** a live STAGED claim in `docs/` must carry `(verifier: <id> @ relay/staged-verification.yml)` with `<id>` in `scripts/staged-verdicts.mjs`, reported by `scripts/verify-staged-items.mjs`, whose workflow has a `schedule:`. My claim named a scheduled agent trigger (`trig_01XNT88fA63tnBudzdbvPVJP`), which the gate does not count.

## What was built (single concern: the executor for that one claim)

1. `fifaRankingsAnswers` in `scripts/staged-verdicts.mjs`, registered as `fifa_rankings_resolve`. HTTP 200 with `ok: true` and an integer rank >= 1 is PASS (and names the re-dispatch of `probe-soccer-keyevents-coverage.yml` and the header line to read). 429, 502, 503 are PENDING (the vendor's cap or a missing key still holds). A 200 without a rank, a 404 `team not found` for Argentina, a 500 or any other status is FAIL. No status is PENDING. Negative control: `{ http: 200, ok: true, rank: null }`.
2. Check 20 in `scripts/verify-staged-items.mjs`: one GET of `/fifa-rankings/Argentina`, status and body read as they come. `EXPECTED_CHECKS` 19 to 20.
3. `scripts/staged-verdicts-check.mjs`: a clean payload for the new verdict, a block of 19 verdict states plus 7 executor cases against a stubbed `fetch` (URL, user agent, timeout, 200, 502, 404, non-JSON body, ok false with a rank, ok true with no rank, a fetch that throws), the claim's tag, the deploy step. 565 checks, 0 failed.
4. `scripts/mutate-staged-verdicts-fifa-rankings.mjs` (new): 28 mutants of the verdict, the executor block, the claim's tag and the deploy step; wired into `deploy.yml` beside its neighbours.
5. The claim now reads `**STAGED** (verifier: fifa_rankings_resolve @ relay/staged-verification.yml)`.

## What the new check broke, and the repair

Adding check 20 moved the executor's tail. Four mutation scripts and three checker assertions pinned `EXPECTED_CHECKS = 19`, and the nba-oncourt test sliced its block to `m.summary =`: all re-pinned to 20 and to `// ── Check 20`. Running the five neighbouring mutation scripts found the one I would have missed: nba-oncourt mutants X4, X5 and X7 anchored on text (`headers: { 'User-Agent': UA }, signal`, `, signal: AbortSignal.timeout(30000) }`, `http: res.status,`) that my block repeats, so each matched twice and applied nothing (119 of 122 applied; the script exits non-zero, which would have failed the deploy gate). Re-anchored to check 19's own `fetch(CLIENT_PAGE` and `summarizeServedPage({` lines.

## Verified, with the artifact

- `node scripts/staged-verdicts-check.mjs`: 565 passed, 0 failed.
- `node scripts/mutate-staged-verdicts-fifa-rankings.mjs`: 27 of 27 caught on its first run (E9, "ok forced true", was written to find a gap and was caught only after the test for it was added; E15 added after).
- Neighbours, first run after the re-pin: cfb-seeder-note 24 of 24, late-deficit 27 of 27, uefa-history 21 of 21, vendor-watch 37 of 37; nba-oncourt 119 of 122 (the three anchors above), then re-run after the repair, see the manifest below.
- Rule 78: the executor's read spends at most one call of the vendor's daily cap (100 a day, reached 2026-12-11) while the table is absent from KV, and nothing once a 200 has cached it. `staged-verification.yml` runs at most twice a day (06:00 UTC daily, plus Sat/Sun 16:35 and Tue/Wed 21:25), after the cap's reset.

## Not verified

- The new deploy-gate step (`mutate-staged-verdicts-fifa-rankings.mjs`) running inside a deploy: no `src/` file changed, so no deploy ran. It ran locally, 28 of 28 caught; it first runs in the gate on the next push that touches `src/`.
- The comparison itself. That is the scheduled trigger's work (`trig_01XNT88fA63tnBudzdbvPVJP`, 2026-12-12T00:20Z) and is unchanged.

## Manifest (Rule 87.5)

- **Commit:** `9653a17c9` on main (rebased from `84d4d7b57` onto the Drive-record commit `a316ecbd0`); HEAD == origin/main when pushed. No deploy: nothing under `src/`, `wrangler.toml` or `workers/` changed.
- **Done condition 1, the red step:** Repo guards run 48897440181 on `9653a17c9` completed `success`, the step "a staged claim names a verifier that exists and runs" `success`. The red it replaces: run 48895351903 on `88add15fa`, that step `failure`. Local, before the push: `node scripts/staged-verifier-check.mjs` printed `staged claims in docs/: 14`, `resolved locally  14`, and no line "NO verifier" (count 0).
- **Done condition 2, check 20 reads on a runner:** `staged-verification.yml` dispatched on `9653a17c9`, run 48897450439, `success`. Its log at 2026-12-11T23:24:08Z: `"id": "fifa_rankings_resolve"`, `"http": 502`, `"upstream_error": "upstream 429"`, and the summary line `fifa_rankings_resolve: PENDING — HTTP 502: the vendor's daily cap or a missing key still holds; the rank-resolved comparison waits`. That is the state the claim describes (read 2026-12-11), now reported by a scheduled executor.
- **Drive:** `FIELD Outbox to Drive` run 48897440200, `success`.
- **Genuine residual:** none of the claim's own work. The comparison is the scheduled trigger's (`trig_01XNT88fA63tnBudzdbvPVJP`, 2026-12-12T00:20Z) and the check will turn PASS on the first scheduled run after the vendor's cap clears and the table is cached.
