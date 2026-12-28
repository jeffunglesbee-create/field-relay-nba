# Recap wording fixes without rewriting stored recaps (2026-12-28)

Owner: "use novel thinking and rule 42 to find a way to push without rewriting. the user will not be backed into a corner on this".

**State:** built and tested locally. Not pushed.

## The problem

The NHL finals writer (`GET /v2/games?sport=nhl`) skipped a finished game only when the stored row's `context_hash` equalled a
hash of the **whole prompt**. Any change to the writer's instructions therefore rewrote every stored NHL recap whose date was
requested again, and the stored text was replaced.

Measured on field-archive (`SELECT` only, 2026-12-28 00:44Z), rows `game_recap_nhl_nhl:*`:

| | rows |
|---|---|
| stored NHL finals recaps | 677 |
| rewritten 15:28-15:31Z on 12-27, after the 15:27:44Z deploy (older rows) | 25 |
| rewritten 20:39-20:41Z on 12-27 | 11 |
| rewritten since the 00:24:58Z shot deploy | 0 |

The shot deploy added a line to every NHL prompt, so under the deployed code any of the 677 is rewritten once when its date is
next requested.

The other recap writers were not at risk: the cron's per-game loop hashes status and score (`computeLiveGameHash`);
`/journalism/game-complete` is posted once by the live-game object; the game-brief backfill skips a game that has a row.

## The change (Rule 42: stop asking whether the prompt is the same; ask whether the facts are)

- The NHL writer's hash is `f1:` + a hash of the two teams, the score and the three stars.
- A row without the `f1:` mark was written from a whole-prompt hash: nothing says its facts changed, so its text is put back.
  No migration and no database write.
- When the three stars cannot be read, whatever is stored is put back.
- A row with an `f1:` hash is written again only when the score or the three stars differ.

## What it costs

- The stored recaps are never corrected by new wording. NHL recaps that call a regular-season game a "series" stay as they are.
  The recap fixes apply to recaps written from now on.
- A recap first written before this change, without three stars, keeps its text if the stars appear later.

## Verified

- `scripts/check-stored-recap.mjs`: 8 of 42 failed before the change (among them "a recap stored before facts hashes is not
  written again"), 42 of 42 after.
- `scripts/mutate-stored-recap.mjs`: 22 of 22 caught.
- NOT verified: the live Worker (not deployed). After a deploy: request a past NHL date and read that its rows' `updated_at`
  did not move.
