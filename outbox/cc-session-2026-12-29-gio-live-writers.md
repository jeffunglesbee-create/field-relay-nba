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

## Found by the full local run before the push (2026-12-29)

Three checks were red at the commit that was about to be pushed, and would have stopped the deploy. Two still pointed at the post-game
writer's old call (`check-recap-assembles-context.mjs`, `mutate-recap-wording.mjs`); the third, the scope list in
`mutate-prompt-record.mjs`, did not name the new `check-gio-editorial-live.mjs`. The first of these now requires the assembled context
inside the joined value, not only the key.

## How to read it in production

`GET /quality/prompt-records?site=<cron-game|game-complete|nhl-final>&brief_type=game_recap&date=<day>&full=1` on the relay. Each row
carries the first-pass prompt. A recap had the block when its prompt contains `[GIO ARCHIVE EDITORIAL BRIEF`. The record is of the
prompt sent, so it does not show what the writer did with the block; read the stored recap for that. A live brief the finality gate
refused has no row.

## The drama guard read only the drama-derived claims (found the same day, fixed)

A check after the push found that the block could still carry a drama figure: a quoted older brief is free text, and one that opens
"... with drama at 89/100" was emitted twice, as an approved claim and as the callback line. Reproduced offline with
`formatEditorialPromptPacket`. No block seen in production had one (78 finished games, 2026-12-26 to 28, read through the deployed
route: none carries drama or watch wording), and no recap prompt recorded since the deploy included the block.

Fix: every free-text line of the block (claims, both callback forms, beat threads, player notes) is dropped when it carries a drama
figure or watch wording. Check row L6 holds it with six mutants, one per line. The old row L1 could not fail for this: its fixture
had no drama wording to leak.

Run here: check-gio-editorial-live 6/6 and 15/15 mutants; check-gio-editorial-wiring 43/43 mutants (five re-anchored on the rewritten
line); check-gio-journalism 12/12; check-gio-r2-depth 23/23. On the 78 games the old and new block are identical.

Not changed: the story shape label "Late heist" is still chosen partly from the drama peak. It is a category word, not a figure.

