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

## The probe's result (run 50366162137, after a first run 50365684441 that did not yet split by what the seed reads)

`2019 of 2019 null-streams rows classified (0 not classified); 17 labels asked; 568 scoreboard reads`. 509 rows can be filled from ESPN (MLB 293, EFL Championship 127, NBA 40, WNBA 28, EFL Cup 10, NFL 3, La Liga 2, MLS 3, and one each of League One, FA Cup, NHL). The hypothesis that the seed misses games ESPN lists only in `geoBroadcasts` is refuted (0 such rows). NHL: 38 of 52 rows are not on ESPN's board (cause unknown). MLS: 600 of 608 have no ESPN id. Detail and the premises it settled: section 3a of the CC-CMD.

## Not built, and why
Tasks 2 and 3 change the production relay writer and write to the production archive; the owner asked for the filing. They are unblocked and wait for the go-ahead.
