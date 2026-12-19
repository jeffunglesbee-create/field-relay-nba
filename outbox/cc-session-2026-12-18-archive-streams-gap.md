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


## Tasks 2 and 3 (owner: "Build tasks 2 and 3", then "if a row can't be filled then a separate source must be used and accounted for in the build")
Built: `src/archive-streams.js`, the catch-up body and the fill step in `src/index.js`, `scripts/check-archive-streams.mjs` (real SQLite) and `scripts/mutate-archive-streams.mjs` (12 of 12), `scripts/backfill-archive-streams.mjs` (22 of 22 mutants) and `archive-streams-backfill.yml`, `docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md`.
Ran: dry run, then apply twice (runs 50393469962 and 50406089610): 708 rows filled, 1,808 accounted with a named next source, null counts equal the accounting per label after each apply. Details and the rows-left table: section 7 of the gap CC-CMD.
Verified here: every `deploy.yml` node gate on the committed tree (found two defects of mine, fixed), the absence-collapse ratchet, the commit-retry and abort-form-loop gates. Not run here: the `--live` and secret-needing gates (a runner), and `check-handoff-current` (red on a clean origin/main too).
Deploy: the auto-merge push did not deploy my code; `deploy.yml` was dispatched by hand (the merge commit's push is by a token that starts no workflow, and the one run that started carried an older commit).
Task 2 verified in production: the row `NBA_2026-12-18_e401910138` went from null to a value in the cycle after the dispatched deploy finished (D1 SELECT at 23:47Z). Residual: the same check over a full past day, by re-running `archive-streams-probe.yml` for it.

## Another session's finding, acted on (BSD forwards one page of at most 50 rows)
Section 8 of the gap CC-CMD (added by a parallel session, merged here) shows 4 of 5 sampled BSD events answer with fewer rows than `count`. Acted on: the backfill no longer fills from a short page (`bsd-first-page-only`), a read-only audit of the 56 BSD fills found 53 whole and 3 truncated (named in 8a, not reverted), and the accounting was re-run (37 rows moved from "no US channel" to "first page only"). Open: the relay route does not follow BSD's paging; changing a route is the owner's decision.

## 2026-12-19: the candidate sources, BSD paging, the three rows (owner: update the original CC-CMD with the additional sources if tested; resolve the truncated rows cleanly; follow BSD's paging; then task D)
- The screenshot's sources tested one by one; table in section 2a of `docs/CC-CMD-2026-12-18-archive-streams-alternate-sources.md`. New fills: CFL 53 (the CFL's own fixtures list, matched by genius id), CFB 7 (ESPN). Negative: AFL on ESPN, the CFL scoreboard, aflapi (AFLW). Not used: third-party rules and pages (Rule 45); Squiggle not tested (needs a contact address).
- Paging built, deployed and proven (section 8b of the gap CC-CMD): audit 0 truncated of 56; repair 1 extended, 2 already complete; 32 more BSD fills.
- Task D (field-tonight): `outbox/cc-session-2026-12-19-picks-v3.md`.
- Gates: the full `deploy.yml` sweep after the ratchet ran clean locally except three that need a runner or are red on a clean main (`check-handoff-current`, `--live` checks, the secret-needing date-keying guard).

## 2026-12-19 (later): the placeholders and Squiggle
- `resolveBundle:`: replaced by sourced listings on 54 rows (apply run 50435202457), decode tested at 44 of 54 and left off, 33 kept and accounted (14 with a named reason, 19 held back). Sections 5a and 8c.
- Squiggle: read through the relay's own `/squiggle` route (the standing User-Agent; the contact is a Worker secret, reported unset on 2026-12-16; no address of mine was used): negative, no broadcaster field. The AFL rows' ids are Squiggle game ids, which is the useful fact: the id join is exact if a broadcaster source for AFL is ever found.

## 2026-12-19 (latest): Squiggle read with the supplied contact
Owner supplied `claude@field.dev` as the contact. Squiggle read directly (run 50439491596): games 218 and tips 218, HTTP 200, no broadcast-like key with a value; all 138 AFL archive rows are Squiggle game ids. Negative as a broadcaster source. The relay's Worker secret `SQUIGGLE_CONTACT` is still unset (check 14, `outbox/staged-verification-20261219T034605Z.json`): setting it is the owner's step (dashboard or `wrangler secret put`), not done here.

## 2026-12-19: the decode switched on for the 14 (owner's order)
Workflow input `decode_bundle_keys` added; dry run 50499916399 (14 rows, nothing else), apply 50500508709 (14 written). Section 5b of the alternate-sources CC-CMD: these are the client's May predictions at roughly 81% measured agreement, not listings. 19 placeholder rows remain, all unscored with no ESPN id.
