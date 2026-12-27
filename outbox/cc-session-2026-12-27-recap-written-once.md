# Session 2026-12-27 — a finished game's recap is written once

**Ask (owner):** "Yes, and then fix the excess recap writing."

## Cause (measured, field-archive `prompt_records`, `SELECT` only, 2026-12-27)

The card's copy of a game brief, KV `brief:game:<id>`, lives 3600 s. Two writers looked only there before asking
for a brief: the cron's per-game loop and the NHL finals path of `GET /v2/games`. A finished game was written
again from the same input each time the copy expired.

`recorded_at >= '2026-12-26'`, `brief_type='game_recap'`, read about 16:30Z on 2026-12-27:

| writer | writes | recaps | rewrites | rewrites with the same input hash | writer calls on those / all |
|---|---|---|---|---|---|
| cron-game | 430 | 64 | 371 | 366 | 1000 / 1188 |
| nhl-final | 100 | 36 | 64 | 63 | 226 / 355 |
| game-complete | 10 | 10 | 0 | 0 | 0 / 22 |

The stored row's `context_hash` equalled the latest record's `game_hash` on 64 of 64 cron recaps and 36 of 36 NHL
recaps. This is lever 6 and task 4 of `docs/CC-CMD-2026-12-19-journalism-cost-levers.md`; the NHL writer is the
part that task did not know about.

## Built

- `src/stored-recap.js`: when the copy is gone and the `briefs` row was written from the same input, the row is
  put back in KV and no brief is asked for. Any failure asks as before.
- `src/index.js`: called from the cron's per-game loop (finished games only) and the NHL finals path; the card
  route lets a finished recap be cached an hour.
- Skipping alone would have removed finished recaps from the cards after an hour: the hourly rewrite was what
  kept them there. The copy back is why they stay.
- `scripts/check-stored-recap.mjs` (27 assertions) runs the real worker against stubbed feeds. Against the code
  before the change it failed: the finished game was asked for again. `scripts/mutate-stored-recap.mjs`: 13 of
  13 broken copies caught. Both are in `deploy.yml` and `guards.yml`.
- `CONTRACTS.md` updated here and in the client copy.

## Quality side

A finished game keeps its first stored recap until the input changes (a corrected score, a changed stat line).
Before, a later attempt from the same input replaced it, better or worse; which way was not recorded (only the
last text and score are kept).

## Not verified

- **STAGED:** the effect in production. Unblocked by the deploy. Measure: after a full day, in `prompt_records`,
  `game_recap` rows with site `cron-game` or `nhl-final` whose `game_hash` equals the previous row's for the same
  `brief_id` should be 0 (before: 366 and 63); and `GET /journalism/game/<finished id>` should still answer the
  recap more than an hour after it was written.
- Live and pre-game briefs are still rewritten from unchanged input (1,077 `game_live` writes from 727 distinct
  prompts, 2026-12-26 to 12-27 16:23Z). Not touched.
- An NHL game gets two recaps, one under ESPN's id (cron) and one under the NHL's (`nhl-final`). Not touched.
