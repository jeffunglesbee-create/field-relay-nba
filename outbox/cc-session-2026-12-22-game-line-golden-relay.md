# CC session 2026-12-22: every variant of the game line, pinned byte for byte

**Why:** task 0 of section 8 of field-laboratory `docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md`. The game line is to be rebuilt from GIO's facts; its text goes into prompts and is matched by the context blocks, so it is pinned first. The owner asked for the plan ("Yes, write the plan into the GIO CC-CMD"); task 0 was built under BUILD-ON-A because it needs no ruling. It lives here and not in the laboratory because it has to gate this Worker's deploy.

**Added (no file under `src/` changed):**
- `scripts/check-game-line-golden.mjs` and `scripts/fixtures/game-line-variants-golden.json`: real ESPN events cut to the fields the line reads, and the line today's function writes for each.
- `scripts/mutate-game-line-golden.mjs`: breaks on a copy of the module, each anchor unique, on a clean control.
- One step in `deploy.yml` that runs both.

**Read from the runs (sandbox):**
- 5,263 events (5,261 fetched over the 25 team-sport labels, 2 taken from fixtures already here): cutting them to the read fields changed no line.
- 32 events cover 69 of 73 variants. Missing: `baseball:in`, `live:red-zone`, `live:count-and-outs`, `live:runners`.
- 35 of 35 breaks caught; 3 not exercised for lack of a real event (red zone, outs, runners). Each of those 3 turns `scripts/game-line-test.mjs` red (made-up events).

**Seen while reading, not changed:** the `else if (noteHeadline)` branch of `buildGameLineParts` cannot be reached, because a note headline already makes the series part non-empty. The rebuild has to keep the behaviour, not the dead branch.

**Push:** held for the owner.
