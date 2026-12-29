# Real backfill write through the editorial wiring, 2026-12-29 02:03 UTC

Owner go: "Yes" (to "run one real `GET /backfill/game-briefs?limit=1` write, which inserts a brief and spends a proxy call"). One request, issued once, against the deployed relay (`a63ffc95`, `deploy.yml` run 52414244168). Companion to `outbox/gio-editorial-live-probe-2026-12-29.json` and `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md`.

## What was run

| step | command | result |
|---|---|---|
| 1. choose a game (read-only) | `GET /backfill/game-briefs?date=D&limit=1&dry=true` for D in 2026-12-20, -21, -18, -27 | **4 of 4 dates: the route's first pick is an NBA game.** It orders by `g.date DESC` only, regular table first, so a soccer game cannot be reached with `limit=1` without writing more than the one brief the owner approved. The call site has no sport filter, so an NBA final exercises the same hand-over. |
| 2. refute the premises (D1) | the picked game, `NBA_2026-12-27_e401910198` (Knicks 115, Nets 106) | finalized (`finalized_at` 2026-12-28 01:45:25), `espn_event_id` 401910198, 0 existing `game_brief` rows. 28 games on that date had no brief, so which one `limit=1` takes is database order; the dry run named this one and the real call ran the same query. |
| 3. the block builds for that exact game | `GET /journalism/context-probe?archive=2026-12-27:401910198` | `checked 1 of 1`: `editorialBuilt` true, 255 tokens, `editorialKept` true, 476 of 600 assembled. |
| 4. the write | `GET /backfill/game-briefs?date=2026-12-27&limit=1` | HTTP 200 in 7.3 s: `processed 1, succeeded 1, failed 0`, `NBA_2026-12-27_e401910198`, 66 words, score 179. `force` was not used, so nothing was deleted. |
| 5. read it back (D1) | `SELECT ... FROM briefs WHERE game_id = 'NBA_2026-12-27_e401910198'` | one row, `source = backfill`, `scoring_version = 10` (the era already current: this change added none), `quality_score = 179`, `word_count = 66`. |

## The stored brief

> Madison Square Garden provided the backdrop for a routine hold as the Knicks snapped a recent slide in scoring margin that had followed them through the archive. New York's 14.1 NetRtg in clutch situations this season proved the difference, as they closed out the Nets 115-106 in this game. A climb in Brooklyn's scoring margin stalled tonight, leaving the visitors unable to bridge the late-game gap.

## Did the block reach the prompt? Evidence, not capture

The route does not return or log its prompt, so the prompt itself was not observed. What was measured: the editorial packet for this game (`formatEditorialPromptPacket` over `GET /v2/gio/journalism?sport=NBA&date=2026-12-27&event=401910198`, 1,019 characters, about 255 tokens) was compared word for word with the stored prose.

- A **15-word run is shared verbatim**: "knicks snapped a recent slide in scoring margin that had followed them through the archive" is the packet's `[lead | measured]` clause.
- "scoring margin stalled tonight" (4 words) is the Nets beat thread, "A climb in Nets' scoring margin stalled tonight", with the team name changed to "Brooklyn's".
- "a routine hold" is the packet's `Story shape: Routine hold`.
- 19 of the 67 prose words sit inside a 4-word-or-longer run copied from the packet. The "14.1 NetRtg in clutch situations" figure comes from another source in the same assembly, which is the block sitting beside its neighbours at the lowest priority and being kept.

A 15-word verbatim match to a sentence that exists only in the packet is not a coincidence a model produces unprompted, so the claim carried is: **the backfill's hand-over works end to end on one real game, and the packet shaped the prose.** Not claimed: anything about the other 27 unbriefed games of that date, about soccer through this route (the route cannot be steered there), or about how often the packet's wording lands in prose.

## Two observations for the owner, neither changed here

1. **"through the archive" reached public prose.** The clause text comes from `src/gio-journalism.js`; the model copied it, and "the archive" is FIELD's own term, not a reader's. The packet tells the model to use only the approved angles, so a clause that names the archive gets quoted with it. This belongs to the clause wording of the pass-2 work (the antigravity branch's author), so it is reported and not edited.
2. **One brief now exists for this game.** It is a normal production row (`source = backfill`), written on the owner's go. The dead-hour cron would have written the same row under the same id (`ON CONFLICT(id) DO NOTHING`), so nothing is duplicated and nothing was removed. It is the owner's to delete if the wording in observation 1 is unwanted. **Resolved: the owner, 2026-12-29, asked whether to keep or delete both backfilled briefs, answered "Keep both". Nothing is deleted.**
