# Shots: one place that reads and defines them (2026-12-27)

**Owner:** "Describe the issue, because right now, every single session or commit wants to do something different with 'shots' and that's untenable", then
"Go with Claude's best recommendations about what changes the least. then work on a singular touch point/definition for reading and defining shots".

**State:** for `main` with GIO pass 2 taken off it by a revert, so a deploy ships the shot change alone (owner: "only the
shot change first please"). Rows below about `src/gio-r2-depth.js` and its check are not in this change: their edits are
kept in `outbox/gio-r2-depth-shot-edits-2026-12-27.patch`.

To restore pass 2: revert the revert, `git apply` that patch, and put the census line for `gio-r2-depth.js` (3 reads)
back in `scripts/check-shot-figures.mjs`, which fails until it is there.

## Rulings adopted (the session's recommendations, taken on that instruction)

1. A soccer or hockey shot count is given to a writer only when it disagrees with the score.
2. No figure given: the writer is told to state no shot count.
3. Live: the same test, with the time the figures were read.
4. Totals from ESPN (hockey also NHL `sog`); BSD for shot-by-shot work; a ball cleared off the line is on target.
5. Own goals and shootout kicks are not shots.
6. Basics only; shot types and xG are not part of this.
7. Only counts of shots are governed (not golf strokes, jump shots, shot clock).
8. Old stored recaps: NOT touched. A D1 write, to be approved separately.
9. The held chance comparison counts the same way; it stays held.

**The thresholds are the session's, not the owner's:** the side with more shots is not ahead, has at least twice the other's, and has at least 10
(soccer) or 20 (hockey). One constant, `WORTH_STATING` in `src/shot-figures.js`.

## What was there

Three places worded shot figures for a writer: `shot-figures.js`, a "Shots:" line in the soccer xG context, and a World Cup history line that handed
over both teams' shots added together as "N shots, M OT". Four other places read shot fields their own way (NHL series aggregate, the held GIO
analysis, the cron, the NHL finals).

## Built

| file | change |
|---|---|
| `src/shot-figures.js` | the definition in words, every reader, the rule, the only wording |
| `src/index.js` | cron writer also speaks for soccer and hockey in play; NHL finals passes the score; `/soccer/xg` gains `score` per side and `_final` |
| `src/context-assembler.js` | the soccer "Shots:" line is gone; history line under the same rule; one shot statement per prompt |
| `src/gio-r2-depth.js` (held) | shootout kicks no longer counted |
| `src/nhl-series-r2.js` | reads `sog` through the module |
| `CONTRACTS.md` | `/soccer/xg` fields and a "Shots" section (same file in jubilant-bassoon) |

## Checks

- `scripts/check-shot-figures.mjs`: 56 of 56. Against `src/` as pushed (`79f3c267b`) it failed 36 of 55 rows (run before the 56th was added).
- `scripts/mutate-shot-figures.mjs`: 34 of 34 caught. `check-gio-r2-depth.mjs --mutate`: 18 of 18. `mutate-bsd-history-context.mjs`: 15 of 15.
- The check also counts shot-field reads in every other `src/` file, so a new second reader fails it.
- Full local run of every `deploy.yml` and `guards.yml` check: 255 distinct ran, 13 not run here, 2 red, both there before this change (CC-CMD status
  lines: another session's `CC-CMD-2026-12-27-bsd-lineups-capture.md`; archived-game dates: needs `RELAY_SHARED_SECRET`).

## Measured (read-only)

- How often the rule fires, on finished matches of 12-26 and 12-27: **soccer 6 of 44** (eng.1, eng.2, eng.3, sco.1, sco.2, ita.1, esp.1, por.1);
  **NHL 0 of 11**.
- ESPN against BSD totals, 38 soccer matches: 72 of 76 team totals equal; on target 76 of 76 counting `blocked-off-line`, 63 of 76 without.

## Not covered

- What the model writes. Nothing is deployed.
- A writer whose sources all fail gets no line, and pre-game briefs get none.
- A stated limit of the census: it reads source text, so a read built from a computed name would pass it.
- Outside the relay, unchanged: field-tonight counts a ball cleared off the line as not on target (`src/SoccerMatch.fs`, `isOnTarget`); the app's
  writing instructions still hold the "3 shots" example (`src/legacy/field.js`, `FIELD_PROSE_STYLE`; whether that path runs was not checked).
