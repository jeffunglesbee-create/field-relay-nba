# CC session 2026-12-28 - deploy time

Asked: the owner said "Yes" to looking at whether the slow gate step can run faster without testing less, then "Yes" to splitting it and pushing.

## HEAD
`05b6a2605` (pushed earlier this session), then automated record commits, then `3626fb783` (record of the recap reuse read live), then
`14ed39e5c` (the split), then this record.

## Built (`14ed39e5c`)
- `scripts/run-mutant-shards.mjs`: runs a mutation harness as N processes through its own `MUTANT_SHARD=k/N`. Red unless every part exits 0,
  says which part it is, the parts agree on the total, their sizes add up to it, and each prints one verdict per mutation.
- `scripts/mutate-run-mutant-shards.mjs`: 8 breaks of that runner, each must turn its self-test red.
- `.github/workflows/deploy.yml` and `guards.yml`: run the self-test, the breaks, then `scripts/mutate-cbbd-proxy.mjs` in 8 parts.

## Verified
- Before the change: 8 parts side by side gave the same 433 verdicts as the single run (0 lines differ), 137 s against 990 s.
- Runner self-test 8 of 8 cases; 8 of 8 breaks of the runner caught (7 of 8 on the first run, then the missing case was added).
- Full local run on `14ed39e5c`: 254 of 255 distinct commands passed, 13 not run here. The red one is "Every archived game is dated on the ET
  day of its own kickoff", which needs RELAY_SHARED_SECRET. The changed step took 574 s with two other check sets running beside it
  (1,421 s before).

## Not verified
- The step time on GitHub, for the guards run or a deploy. This push triggers no deploy.

## Carry-forward
- Read the "College basketball" step time from the Repo guards run of this push (command in
  `docs/CC-CMD-2026-12-15-deploy-gates-report-all-reds.md`).
