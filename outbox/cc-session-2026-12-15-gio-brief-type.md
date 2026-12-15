# 2026-12-15 — `GET /v2/gio`: the brief is the one `/context/game` lists first, and it says what type it is

**Owner's answers, 2026-12-15, to "which brief type" and "how does the client get a `field.gio.v1`":** (1) "Besides the text." (2) "Serve from the relay."
Both land on the route that already exists (`docs/CC-CMD-2026-12-14-v2-gio-route.md`, BUILD-ON-A: this is added to that CC-CMD, section 6, not filed again).

**A premise corrected (Rule 100).** Earlier in this session, from the laboratory side, I told the owner "nothing serves a `field.gio.v1`". It was false: this route has been deployed since
2026-12-15 03:50Z. It was never probed; the search that shows it is `grep -rli gio docs src`. Nothing was built on it.

## Done condition (set before building)

The deployed `GET /v2/gio?sport=nba&date=2026-12-13&event=401910098` serves `context.brief` equal to the `game_brief` text of event 401910098 (510 characters, the one
`/context/game/NBA_2026-12-13_e401910098` lists first) and `context.briefType` equal to `"game_brief"`, read by a runner and asserted by `node -e`. Before: 409 characters, no `briefType`
(`outbox/v2-gio-401910098-20261215T102625Z.txt` in field-laboratory, run 49518478301).

## RESULT: the done condition is met (read 2026-12-15 11:07Z)

Deploy RELAY Worker run 49519220661 (head `135c502`): `success`, 197 of 197 steps, 0 failed (deploy step 161 `success`).
field-laboratory `v2-gio-capture` run 49525786640 asked the deployed Worker; evidence `outbox/v2-gio-401910098-20261215T110713Z.{json,txt,context.json}` there:
`GET /v2/gio?sport=nba&date=2026-12-13&event=401910098`: HTTP 200, 1996 bytes; `context.brief` 510 characters, `context.briefType` `"game_brief"`; `provenance.sources` `{"slate":"ok","context":"ok","summary":"ok"}`;
`check-gio-live PASS`; `/context/game/NBA_2026-12-13_e401910098` `gameBriefs[0]` 510 characters, type `"game_brief"`; `TWO ROUTES AGREE ON THE BRIEF: true`. Before: 409 characters, no `briefType`.

## What was read, and from where (Rule 73; D1 read-only through the Cloudflare connector, 2026-12-15 ~10:20 UTC)

- `briefs` has `updated_at` (nullable), `game_id`, `brief_type`; `regular_season_games` has every column the route selects. The queries were valid, so this was not a column error.
- Event 401910098 has six brief rows: `game_brief` (game_id `NBA_2026-12-13_e401910098`, `updated_at` NULL), two `night_owl` (game_id `espn:401910098`), `game_recap`, `pre_game` and `game_live` (game_id `401910098`).
- The route's own query, `briefs WHERE game_id = '401910098' ORDER BY updated_at DESC LIMIT 1`, sees only the last three; `game_live` was updated last. The deployed route served a 409-character brief.
  `game_live` and `game_recap` hold the SAME 409-character text (`SELECT ... WHERE brief_text = <the served text>` returns both rows), so the payload cannot say which row it came from. That is the case for `briefType`.
- `/context/game` (`findBriefs`: `game_id = ? OR id LIKE ?`, `ORDER BY created_at DESC LIMIT 5`) lists the `game_brief` first. Two routes of this relay disagreed about the brief of one game.
- Brief types by row count: `game_recap` 5433, `game_live` 4531, `night_owl` 2795, `pre_game` 2628, `mlb_game` 1128, `game_brief` 649, `slate` 578 (no game_id), `narrative_context` 175, `epl_match` 172, `wc_matchup` 72, `compound` 50, `bracket_delta` 8.
- `regular_season_games.note` is an event or venue label, not prose: NBA 72 of 457 rows, 14 to 23 characters; CFB `Frisco Football Classic`; golf `Rico Hoey -14`. The route used it as the fallback for `brief`.
- A premise tested and REFUTED (not filed as a finding): that the route misses postseason games because it reads only `regular_season_games`. `postseason_games` has 344 rows and none carries an `espn_event_id`
  (`regular_season_games`: 7301 do), so for ESPN ids the two lookups are equivalent today. `findGame`'s order (postseason first) matters only once postseason rows carry the id.

## Changes (this commit: `src/gio-v1.js`, `src/index.js`, `scripts/check-gio-v1.mjs`)

1. `handleV2GioRoute` takes `findBriefs` (wired in `src/index.js`, as `handleV2Games` is) and reads the game's briefs the way `/context/game` does; `briefRow` is `gameBriefs[0]`.
2. `assembleGioV1` serves `context.briefType` = the brief's `brief_type` (null when `brief` is null, and null for a brief with no type, not a guessed one).
3. The game row's `note` is no longer a fallback for `brief`.
4. `scripts/check-gio-v1.mjs`: rows B1 to B7 (the assembler and the handler against a stubbed `ARCHIVE_DB` and `findBriefs`) and six mutations M7 to M12, each with its red set declared before the run.
   Baseline PASS; `--mutate`: 12 of 12 caught, each by exactly its declared rows (the harness checks missing and extra).

## Verified before the push

`node --check`; `check-gio-v1` PASS and `--mutate` 12 of 12; `check-no-bdl` PASS; `check-route-provenance` PASS (193 routes mapped, 191 with a source, unchanged); `check-brace-balance` PASS;
`check-route-shadowing` 0 suspicious. NOT run locally: the other ~150 gates of `deploy.yml` (it runs them all and reports every red) and the empty-catch ratchet (needs tree-sitter).

## STAGED (Rule 63, Rule 74)

SUPERSEDED the same day: the route has a client caller now. `jubilant-bassoon` `prototype.html` `renderPortalGio` reads `GET /v2/gio` and renders `context.briefType` beside the brief (ATOMIC-A: this deploy first, then the client).
Its record: `jubilant-bassoon` `outbox/cc-session-2026-12-15-prototype-gio-from-relay.md`. READ LIVE 2026-12-15 11:24Z: that repository's `prototype-gio-check` run 49528694106 (`live` job) opened the page against this deployed route for event 401910098 and the block showed `Brief · game brief`, the served 510-character brief, venue, series, injuries and the sources line (`8 of 8 rows pass`, `outbox/prototype-gio-live-401910098-20261215T112424Z.txt` there).
DEPLOYED 2026-12-15 on the owner's "yes": `deploy-gate.yml` run 49559516398 there, `success`; the site's `/prototype.html` was read by `prototype-gio-check` run 49560762812 and is byte-identical to the repository page (5 of 5 rows, `outbox/prototype-deployed-20261215T141809Z.txt` there). Nothing is STAGED.
Verify: `grep -n "v2/gio" prototype.html` in that repository prints the call.
