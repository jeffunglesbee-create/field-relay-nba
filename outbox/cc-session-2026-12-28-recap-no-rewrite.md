# Recap wording fixes without rewriting stored recaps (2026-12-28)

Owner: "use novel thinking and rule 42 to find a way to push without rewriting. the user will not be backed into a corner on this".

**State:** on `main` (`5c88553ac`), deployed (run 52201129880, `success`) and read live 2026-12-28 02:03Z.

## The problem

The NHL finals writer (`GET /v2/games?sport=nhl`) skipped a finished game only when the stored row's `context_hash` equalled a
hash of the **whole prompt**. Any change to the writer's instructions therefore rewrote every stored NHL recap whose date was
requested again, and the stored text was replaced.

Measured on field-archive (`SELECT` only, 2026-12-28 00:44-01:18Z). Corrected 2026-12-28: an earlier version of this table gave
25 rows rewritten at 15:28Z as an effect of the hash. They were not: the skip did not exist until the 19:35:17Z deploy
(`56dd5b371`, which also added the first shot figures), so before it every request after the card copy expired wrote again.

| NHL finals writer (`site = 'nhl-final'`, `prompt_records`) | writes | same-input repeats |
|---|---|---|
| 12-27 00:00Z to 19:35Z, no skip | 111 | 74 |
| 19:35Z to 00:24:58Z, skip and first shot figures | 14 | 1 |
| 00:24:58Z to 01:18Z, one shot definition | 1 | 0 |

- Stored recaps (677 rows `game_recap_nhl_nhl:*`): 11 were rewritten between 19:35Z and 00:24:58Z, after the first shot figures changed the prompt.
- Since 00:24:58Z: 1 rewritten (by 01:16Z).
- Under the deployed code of 00:24:58Z, a stored row was rewritten once if its date was requested while the writer could still reach it: the
  writer reads the NHL's `scoreboard/now` window (about a week; 12-21 onward on 12-28: 29 stored rows in 12-21 to 12-27). An earlier statement
  that all 677 rows were open to it was wrong.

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
- Live, after the deploy: `GET /v2/games?sport=nhl&date=2026-12-21` (02:03Z) returned 5 finals. All 5 card copies (`/journalism/game/<id>`) were
  empty before and held the stored text and stored `context_hash` 60 s after, so the writer ran and restored. The 5 rows' `updated_at` and hashes
  did not move and `prompt_records` shows 0 `nhl-final` writes since 02:01Z. (A first try on 12-20 proved nothing: that date had left the window.)
