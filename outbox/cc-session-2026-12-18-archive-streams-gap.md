# 2026-12-18: archive rows with null `streams` (filed and probe built)

Owner: "File task B in field-relay-nba" (task B of field-tonight's `docs/CC-CMD-2026-12-17-picks-persistence-priority-backfill.md`).

## Filed
- `docs/CC-CMD-2026-12-18-archive-streams-gap.md`: measured gap (D1, 2026-05-01 to 2026-12-17), the code's two writers read, four premises each with the one command that tests it, four tasks with done conditions, what it does not do.
- `docs/CC-CMD-2026-12-18-mls-unscored-slate-rows.md`: a finding made while measuring (419 unscored MLS rows with a different id shape), filed under Rule 87.4 rather than left as a note.

## Built
- `scripts/archive-streams-probe.mjs` (read-only, counts only), `scripts/mutate-archive-streams-probe.mjs` (14 of 14 mutants caught), `.github/workflows/archive-streams-probe.yml` (dispatch). Self-test run here: ok.

## What was verified and what was not
- Verified by query (Cloudflare D1 MCP, 2026-12-18): the per-sport null counts, that the null rows are scored in every sport except MLS and EFL Trophy, the seeded/unseeded split, the MLB monthly shape, and the MLS id-shape finding.
- Read in code, not run: the seed skips an existing row; the catch-up body has no `streams`; `/archive/game` COALESCEs.
- NOT verified: that ESPN still lists broadcasts for finished games (the probe's job; the sandbox reaches neither ESPN nor the relay), and `postseason_games`.
- Not changed: `src/`. No D1 write was made.

## Carry-forward
The probe run and Tasks 2 to 4 of the first CC-CMD, each gated on the probe's counts; Task 1 of the second CC-CMD. The probe's run id and coverage line are added below when it lands.
