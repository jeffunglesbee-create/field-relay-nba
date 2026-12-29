# Session 2026-12-29: the live recap writers get the GIO editorial block

Owner, 2026-12-29, to the six-hour plan: "Yes to all".

## Premises, from the database (last 7 days, read 2026-12-29)

- 179 game recaps: 133 were marked finished in the archive before the recap was written.
- Most of the rest are NHL recaps keyed by the NHL's own game id; those now go through the archive twin's ESPN id.

## Built

- A finished game only: the row must carry `finalized_at`. Without it, no block.
- No drama figure: the same formatter as the backfills, unchanged.
- The 15-minute writer keys its rewrite test on game facts, not prompt text, so adding the block rewrites nothing.

## Verified here

- `check-gio-editorial-live.mjs` runs the three real writers and GameDO against stand-ins: 5 of 5, 9 of 9 breaks caught.
- `check-gio-editorial-wiring.mjs --mutate` 43 of 43; `check-gio-journalism.mjs --mutate` 12 of 12.

## Not verified here

- A recap written in production with the block in its prompt. The first read is scheduled for 2026-12-30 07:00 UTC.
- What the writer does with the block in a short live recap.
