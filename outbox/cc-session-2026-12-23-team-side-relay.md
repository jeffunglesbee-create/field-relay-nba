# Session 2026-12-23: goals and red cards name their team; shootout kicks are not goals (relay)

**Asked:** owner approved the scope in field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, section 6g ("Yes push all").

## Changed

- `src/game-facts.js`: each goal and red card carries `side` (`home`/`away`) and `teamAbbr`, from the team id ESPN puts on the entry. Entries with `shootout` true are not goals.
- `src/game-line.js`: the line names the team after the player; an own goal reads `(OG, for <team>)`, because the entry's team is the one the goal counts for.
- `CONTRACTS.md`: both fields and the shootout rule (the client's copy is the same text).

This changes prompt text: the game line is what the slate brief prompt is built from.

## Proven locally

- Pinned lines: the goal and red card segments of 8 real matches were rewritten by a second reader that first reproduced each old segment; one shootout match added. They failed (9 of 9) on the old code and pass (70 of 70) on the new. 49 of 49 breaks caught.
- `check-gio-v1.mjs` passes with a new row F18; 207 of 207 breaks caught.
- The live soccer verifier's self-test and its 194 breaks pass.

## Read after the deploy

Deploy run 51449990874 succeeded (Worker deploy step 22:52:08Z); `guards.yml` run 51449990382 and both CONTRACTS identity checks succeeded.

- `efltrophy` `espn:401936575`: 4 goals, 2 home (`NCO`) and 2 away (`BLP`), on a 2-2 match. The same read before the deploy returned 9 with no team.
- `scochamp` `espn:401878500`: goal J. Murphy 83' `home` `AYR`; red card G. Gillespie 20' `away` `MORT`. Equal to ESPN's entries.
- `scochamp` `espn:401878501`: goal L. Stewart 84' `away` `ICT`. Equal to ESPN's entry.

Not read on the deployed Worker: the game line's text.

## Seen beside it

The client's run 51449980279 failed four browser tests, all on one 502 from `/v2/games?sport=eflchamp&date=2026-12-23` at 22:18Z, before this Worker was deployed. The relay answers 502 there when ESPN answers it with an error, and `eflchamp` has no second source; ESPN's status code was not captured. The next run (51450349430) passed every job.
