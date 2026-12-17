# Session 2026-12-17 — soccer briefs carry the league table, in every competition

**Spec:** `docs/CC-CMD-2026-12-17-soccer-table-context.md` (filed from the owner's message: "soccer briefs need to take the table into consideration for context. This is all competitions").
**Branch:** main throughout (`git branch --show-current` = `main`).
**HEAD progression (field-relay-nba):** `28c93654` → `3a2b50ec` (probe) → `897b7c1a` (probe keeps every entry and the cup scoreboard) → `0435e3f9` (probe keeps five payloads) → `d1b6e9fc` (the feature) → `b6cd8040` (provenance manifest) → `ec9106dc` (slate lines).

## Per commit

| commit | what | verified how |
|---|---|---|
| `3a2b50ec`, `897b7c1a`, `0435e3f9` | `scripts/soccer-standings-probe.mjs` + `soccer-standings-probe.yml` (workflow_dispatch, calls `_reusable-probe.yml`): ESPN standings for the 19 soccer competitions the relay walks, every entry compactly, the EFL Cup scoreboard's team ids, five payloads byte for byte | runs 50108915740, 50109482043, 50109883305, all success; artifacts `outbox/soccer-standings-probe-2026-12-17T17-04-20-588Z.json`, `...T17-06-50-472Z.json`, `...T17-09-...json` |
| `d1b6e9fc` | `src/soccer-table.js` (pure), the per-game cron loop and `/journalism/game-complete` wiring, `scripts/check-soccer-table.mjs` (22 mutants), five fixtures, registered in `deploy.yml` and `guards.yml` | local: check PASS, self-test 22/22; the eight existing checks that read the touched code PASS |
| `b6cd8040` | `src/route-provenance.js` regenerated: `/journalism/game-complete` now has `site.api.espn.com` as an upstream | found by running the deploy workflow's own check scripts locally before the deploy reached them; `check-route-provenance` and `check-provenance-stamp-stability` red before, green after |
| `ec9106dc` | the slate line for each soccer game carries the same table line, in place (`gameLines[_gi]`); one reader per run | check self-test 24/24; `check-soccer-table`, `check-route-provenance`, `check-provenance-stamp-stability`, `check-recap-assembles-context`, `check-game-brief-finality-forwarded`, `check-relay-cache-key`, `mutate-empty-catches`, `mutate-cfbd-board` (99/99) PASS |

## What the probe read (Rule 73: date 2026-12-17, GitHub runner, bare URL, 19 competitions)

14 return a table, 5 return HTTP 200 with no table (eng.league_cup, eng.fa, uefa.champions_qual, uefa.europa_qual, uefa.europa.conf_qual). Every entry carries `rank`; entries are not in table order inside a grouped table; the EFL Trophy table holds under-21 sides under the senior club's short name with different ids; the scoreboard's team ids equal the standings' ids. Fleetwood Town (3891) is 9th in League Two, 27 pts from 19; Everton (368) is 13th in the Premier League, 18 pts from 15.

## Defect found while measuring, not caused by this work

The stored brief for today's 3pm tie, `brief:game:401932186` and the D1 rows `game_live_efl cup_401932186` and `pre_game_EFL Cup_2026-12-17_e401932186`, says Fleetwood "earned a 0-0 draw at home in this matchup, forcing the tie into extra time". The game had not kicked off. Recorded as an addendum to the open `docs/CC-CMD-2026-11-29-pre-game-prompt-window-leak.md` (BUILD-ON-A). **Correction, read 18:11Z:** that text is no longer stored. KV and both D1 rows now hold a 304-character brief with no `0-0`, `draw` or `extra time` (`generatedAt` 17:32:12Z, `updated_at` 17:32:12 and 17:35:49, hash still `5cf18885` with no `:t`, so before the table-line deploy). What rewrote it is not measured. I proposed deleting the `pre_game` row on the premise that it held the sentence; the owner said yes; the premise was false when I went to act, so **no delete was made**. The cause of my error: the 424-character read was ~17:12Z and I carried it forward as current for an hour without a re-read (Rule 100, a premise published without the one command that would refute it).

## My own errors in this session

- Ran the deploy workflow's 208 check commands in parallel on one tree. Mutation harnesses write `src/.mutant-*` copies and read `src/index.js`, so parallel runs polluted each other: six checks went red that were not red, and two orphaned harness processes survived their `timeout`. Killed the processes by pid (they were mine), removed the leftovers, reran the six sequentially on a clean tree and on the previous commit (the baseline). Four were pollution; **one was real** (the provenance manifest, `b6cd8040`).
- The deploy for `d1b6e9fc` would have failed at that provenance step ~40 minutes in. It was cancelled (run 50110872314) once the failure was reproduced.

- **The first deploy of the slate commit failed, and the red was on my own earlier push.** Run 50118128213 (`ec9106dc`): 165 gates passed, one red, `No absence-collapse site appears beyond the baseline` (`?? []` 22 against a baseline of 21), at `scripts/soccer-standings-probe.mjs` line 91, a probe script I committed at 3a2b50ec. Every gate in `deploy.yml` carries `if: always()`, so it was the only red; the deploy steps were skipped, nothing deployed. `guards.yml` had gone red on the same step on all three probe-script pushes (runs 50108903922, 50109484848, 50109889091) about two hours earlier, and I did not read those runs; I read the probe workflows' own success instead. A script-only push does not deploy, so the red sat unseen until a `src/` push carried it. Fixed in `f79263a8` (the result object starts with `groups: []`; reproduced red and green locally against jubilant-bassoon `d709eb0` first). Redeployed by `workflow_dispatch` of `deploy.yml` on `main`, run 50127979694, started 18:36:09Z; a script-only push cannot trigger it. The next brief regeneration now waits on that deploy, not on the 17:48Z one.

## Done-condition and STAGED items

**Done condition: MET on the game brief (read 2026-12-17T19:36Z, probe_relay_route `/journalism/game/401932186` and D1 `SELECT ... FROM briefs WHERE game_id='401932186'`).**

- Deploy: `workflow_dispatch` run 50127979694 `success`, deploy step finished 19:20:25Z, run 19:21:58Z (the first deploy, push run 50118128213, failed at the absence-collapse ratchet; see the error above).
- `contextHash` `5cf18885:t-10f39802` (was `5cf18885`), `generatedAt` 1797535886950 = 19:31:26Z, the 19:30Z tick, 11 minutes after the deploy step.
- **My regex was wrong, and the artifact caught it.** The CC-CMD asserted `/:t[0-9a-f]+$/`. `computeGameHash` is `(...|0).toString(16)` of a signed 32-bit integer, so a negative value prints with a minus sign: `-10f39802`. The real hash does not match the documented regex. Corrected in the CC-CMD to `/:t-?[0-9a-f]+$/`. The code was right and the assertion was wrong; had I run the original assertion it would have reported a red on a correct deploy.
- Text now stored (KV, and D1 `game_live_efl cup_401932186` updated 19:31:27, `pre_game_EFL Cup_2026-12-17_e401932186` updated 19:35:49, all 322 characters, same text): "Everton arrives at Highbury Stadium as a -400 favorite despite sitting 13th in the Premier League with 18 points through 15 games this season, while Fleetwood Town occupies 9th in League Two with 27 points through 19 games this season. The DraftKings line sits at O/U 2.5 goals." Every table figure matches the line read from ESPN (Everton 13th, 18 pts, 15 games; Fleetwood 9th, 27 pts, 19 games). The goal difference in the line was not used. No cross-league gap appears; the 18:47Z text (old code) had "a 73-place gap between the two clubs in the professional pyramid", which is gone. **Not checked:** `-400` and `O/U 2.5` against the odds source (they come from the pre-existing odds step, not from this change).
- One sample. The model's use of the line is read from this one regeneration; it is not a guarantee for the next.

**The pre_game row is rewritten, which I had written was not so.** `pre_game_...` changed `updated_at` at 17:35:49 and again at 19:35:49, about four minutes after each `game_live` rewrite, and now carries the new text and `context_hash`. Both cron `INSERT`s for `pre_game` are `ON CONFLICT DO NOTHING`, so another writer did it. A candidate is the KV-to-D1 repair sweep that upserts `brief_text` and `context_hash` on conflict (`src/index.js` ~L7070-7100, roughly every 5 minutes). **Not confirmed** as the writer of that row. Consequence: the delete I proposed would also have been undone by whatever rewrites that row, so it was wrong on two counts.

### STAGED (Rule 74)

| what | blocks | unblocks when | verify |
|---|---|---|---|
| Slate line carries the table | `slate_2026-12-17_cron` regenerated 19:30:58Z after the deploy but its text is NBA-heavy and names no soccer fixture, so the line is wired (`check-soccer-table` wiring checks) and not observed in prose | a slate brief whose text names a soccer game, on a day with league fixtures | `SELECT brief_text FROM briefs WHERE id='slate_<date>_cron'`, look for a position (`Nth`) beside a soccer fixture |
| Completion-route recap carries the table | the route fires only when a soccer game finals | Fleetwood v Everton final, about 22:00Z | `SELECT brief_text FROM briefs WHERE game_id='401932186' AND brief_type='game_recap'`; whether the text uses the line is read, not assumed. The line is the table as served at full time, which may already include this match |
| Table line in the figure-grounding check | the KV `game_live` / `game_recap` path has none; a figure the model writes from the line is checked by nobody | a decision to add one (not made) | not applicable until built |
