# Second real backfill write, after the Voice line, 2026-12-29 06:56 UTC

Owner go: "Yes", to "Should I run one more real backfill write on a different game to see whether the writer now weaves the packet in?" One request, issued once, against the deployed relay (`f5464754`, `deploy.yml` run 52453416040). Companion to `outbox/gio-editorial-real-backfill-2026-12-29.md` (the first write, before the Voice line) and the addendum in `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md`.

## What was run

| step | command | result |
|---|---|---|
| 1. choose a game (read-only) | `GET /backfill/game-briefs?date=2026-12-27&limit=1&dry=true` | `NBA_2026-12-27_e401910199`, Bucks @ Magic 92-113. The first write's game is no longer missing a brief, so the route's next NBA pick is a different game. Repeated immediately before the write: same game. |
| 2. refute the premises (D1) | `regular_season_games` and `briefs` by id and by `game_id` | finalized (`finalized_at` 2026-12-28 01:30:25), `espn_event_id` 401910199, **no `game_brief` row**. One row names the game, `pre_game_NBA_2026-12-27_e401910199` (`brief_type pre_game`, `source cron`): a different brief type with a different id, so the backfill's `ON CONFLICT(id)` does not meet it. My first count (`briefs.game_id = games.id`) said 0 and the second (`id LIKE`) said 1; the two answers differed because the cron's pre-game row keys `game_id` by the bare ESPN event id. |
| 3. the block builds for that exact game | `GET /journalism/context-probe?archive=2026-12-27:401910199` | `checked 1 of 1`: `editorialBuilt` true, 309 estimated tokens, `editorialKept` true, 543 of 600 assembled. |
| 4. the packet it would carry | `GET /v2/gio/journalism?sport=NBA&date=2026-12-27&event=401910199` through `formatEditorialPromptPacket` | 1,234 characters, 309 estimated tokens, **the Voice line present**; three approved claims (a lead, a prior-brief callback that quotes "94-84" and "28-13" and says "FIELD noted", and a beat thread that says "across the archived run"), the prior-brief callback line, and one beat thread. The same copy risks the first brief fell into. |
| 5. the write | `GET /backfill/game-briefs?date=2026-12-27&limit=1` | HTTP 200 in 5.3 s: `processed 1, succeeded 1, failed 0`, `NBA_2026-12-27_e401910199`, 68 words, score 177 (`outbox/gio-editorial-real-backfill-2-response-2026-12-29.json`). `force` not used, nothing deleted. |
| 6. read it back (D1) | `SELECT ... FROM briefs WHERE id LIKE ...` | one new row, `game_brief_NBA_NBA_2026-12-27_e401910199_2026-12-27`, `source backfill`, `scoring_version 10` (the era already current; this change added none), `quality_score 177`, `word_count 68`, `model gemini-3.1-flash-lite`, created 2026-12-29 06:56:47. |

## The stored brief

> Orlando handled Milwaukee with the quiet efficiency of a team that has seen this script before, cruising to a 113-92 win at the Kia Center. Road games continue to pull the Bucks backward, as their 31-of-80 shooting in this game struggled to keep pace with the Magic’s 40-of-81 performance. Orlando’s 41.7 NetRtg in clutch situations this season remains a structural advantage that makes these late-game stretches feel inevitable.

## What was measured, on both briefs, with the same method

`node outbox/gio-editorial-voice-line-prose-measure-2026-12-29.mjs` (`measured 2 of 2 briefs`; output `outbox/gio-editorial-voice-line-prose-measure-2026-12-29.out`). The packet is rebuilt from the live GIO document now, with the Voice line left out of the comparison text, and the stored prose is compared with it word for word.

| | first brief (no Voice line) | second brief (Voice line) |
|---|---|---|
| longest run of consecutive words shared with the packet | **15** ("knicks snapped a recent slide in scoring margin that had followed them through the archive") | **2** |
| prose words inside a shared run of 4 or more | **19 of 69** | **0 of 75** |
| FIELD vocabulary in the prose ("archive", "beat thread", "callback", "FIELD noted") | "archive" once | none |
| scores in the prose | 115-106 (the game's own) | 113-92 (the game's own) |
| a prior brief's score repeated | none (no callback in that packet) | none |
| numerals per sentence (packet asks at most 3 in all, 1 per sentence) | 0, 3, 0 (total 3) | 2, 4, 1 (**total 7**) |

How the angles were treated in the second brief, read against the packet: the lead ("took care of Bucks without breaking from the season's ordinary pattern") came back as "handled Milwaukee with the quiet efficiency of a team that has seen this script before" (own words, same meaning); the beat thread ("Road games have kept pulling Bucks backward across the archived run") came back as "Road games continue to pull the Bucks backward" (verb changed, "across the archived run" dropped); **the prior-brief callback does not appear at all**: no "Bane", no "Raptors", no quoted score, no "FIELD noted". That is omission, not weaving, and one sample cannot say whether the Voice line or the writer's own choice dropped it.

## What this does and does not show

- **Shows:** on this one game the writer did not copy a line and did not use FIELD's vocabulary, where on the first game it copied a 15-word clause containing "through the archive". The first brief's packet carried a clause that named the archive; this one's carried a beat thread that said "archived run" and a callback that said "FIELD noted", and none of those wordings reached the prose.
- **Does not show:** that the Voice line caused it. These are two different games with two different packets and one model call each, not an A/B. The packets are rebuilt from the live route now, not captured at write time (the first brief's rebuilt packet still contains the 15-word clause and reproduces the same 19 words, so the rebuild matches for that game). The route returns and logs no prompt, so the writer's actual input was not observed. A real comparison would regenerate the same game with and without the line; that is more writes and needs the owner's go.

## Three observations for the owner, none changed here

1. **The numeral budget is not met, and nothing checks it.** The packet says at most 3 numerals across the paragraph, 1 per sentence. The second brief has 7 (113-92, 31-of-80, 40-of-81, 41.7); the first had 3, all in one sentence. None of the second brief's figures are in the packet (checked: 31, 40, 41.7, 80, 81, 113, 92 are all absent from it), so they came from other blocks of the assembled prompt. `numeralBudget` is applied to the claims the packet carries (`src/gio-journalism.js`) and stated to the writer; no quality-chain layer or assembler step reads the finished paragraph for it.
2. **The quality chain's score layer cannot see an NBA score.** Layer 2d-score matches `\d{1,2}-\d{1,2}`: it matches "94-84" and "28-13" and does not match "113-92" or "115-106" (run on all four). For basketball it checks neither the game's own score nor a prior brief's. Added to `docs/CC-CMD-2026-06-24-layer-2d-score.md` (BUILD-ON-A), not filed new.
3. **A second production row exists.** `game_brief_NBA_NBA_2026-12-27_e401910199_2026-12-27` is a normal `source = backfill` row written on the owner's go, beside the cron's `pre_game` row for the same game, which was not touched. The dead-hour cron would have written the same id (`ON CONFLICT(id) DO NOTHING`). **Owner, 2026-12-29, asked whether to keep or delete both backfilled briefs: "Keep both".** Nothing is deleted.
