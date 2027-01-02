# CC session 2027-01-02: one hockey game, one recap (relay)

**Date:** 2027-01-02 (UTC). Written at 13:11 UTC.
**Repo:** field-relay-nba, branch `main`.
**HEAD progression:** `f344eeb94` → `124f9e535` (the rule, its check and its breaks) → `b7558c6f4` (the contract) → merge `7a2fc9fff` (origin/main: the correction runs' result files and another session's records) → `5094f98c9` (the records of the approved stored-text corrections, a separate subject) → the commit carrying this note.
**State when written:** built, checked here and committed. Not pushed and not deployed when this note was written; what the deploy and tonight's hockey slate show is recorded after them, below this note's last section or in a later entry.
**Work order:** `docs/CC-CMD-2026-12-19-journalism-cost-levers.md`, Task 4, as a dated addition. Nothing new was filed: it is that task's lever (a finished game written more than once), across writers.

## What the owner asked for

Owner, 2027-01-01 (UTC): "B1-B5, picks approved." Pick B5 in my own words, as I had put it to the owner on 2026-12-30 (not the owner's words): two recaps for one hockey game (3 games on 12-29); the second writer skips, and nothing is deleted.

Owner, 2027-01-02: "All open decision pushes approved". My reading of that, not the owner's words: it covers the push of this change and its records, and the deploy that push starts.

## What was found

Three writers file one NHL game's final recap, each under its own row id, and none reads another's row.

| writer | `briefs` row id | stored value (KV) | `source` | median words | games it wrote for |
|---|---|---|---|---|---|
| the NHL finals path of `GET /v2/games` (`promptSite: nhl-final`) | `game_recap_nhl_nhl:<NHL number>` | `brief:game:<NHL number>` | `cron` | 81 | 96 of 96 |
| `POST /journalism/game-complete`, sent by GameDO | `game_recap_nhl_<NHL number>` | `brief:game:<NHL number>` | `completion-trigger` | 82 | 18 of 96 |
| the cron's per-game loop (`promptSite: cron-game`) | `game_recap_nhl_<ESPN event id>` | `brief:game:<ESPN event id>` | `cron` | 50 | 50 of 96 |

Method (read 2027-01-02): `GET /context/date/<day>` from the deployed relay and the NHL's score board (`/v1/score/<day>`) for each of the 13 days with games from 2026-12-18 to 2027-01-01. Each finished game's NHL number and ESPN id were paired with the relay's own `cardsByNhlNumber`. Rows with `source` `client` were left out. 96 finished games, all 96 paired, 164 recap rows.

| | games |
|---|---|
| one recap | 46 |
| two recaps | 32 |
| three recaps | 18 |
| first to store: the finals path | 74 |
| first to store: the loop | 22 |
| first to store: the completion trigger | 0 |
| finals path and loop both wrote | 50 (finals path first in 28, loop first in 22) |
| finals path and completion trigger both wrote | 18 (finals path first in all 18; 11 of them 2 to 9 seconds apart) |
| completion trigger and loop both wrote | 18 (the loop was never before the completion trigger) |

Writes beyond the first: 68 of 164.

What a reader sees today: field-tonight's day feed joins a finished NHL card to a recap stored under the card's own id or ESPN's id first, and only a card with neither gets the recap stored under the NHL number (`attachNhlFinalRecaps`). So for the 50 games the loop wrote, the page shows the loop's 50-word text, whichever was stored first.

## The rule as built

A writer that has no recap row of its own for a finished hockey game, and finds a recap stored under another of the game's three ids, writes nothing. The oldest such text goes on that writer's stored value, marked `restored`, for one hour. A writer whose own row is stored is not a second writer and is decided by the rules of 2026-12-27 and 2026-12-28, as before: the finals path still writes its recap again once when the three stars arrive, and a changed score still writes. No row is deleted or changed, so a game written two or three times before this keeps its rows.

Where it is asked:

1. The NHL finals path's enqueue site, after its own-row restore.
2. The cron loop's enqueue site, for a finished NHL event, after its own-row restore. The loop needs the NHL number: it comes from ESPN's event and the NHL's score board for the loop's day, by the two clubs and the date (`nhlNumbersByEspnEvent` in `src/nhl-final-recap.js`). The board is read at most once a tick, and only when a finished hockey game is about to be asked for. An event that cannot be paired is asked for as before.
3. The queue consumer, before the writer is called, for a job that is final and carries `twinRecapIds`.
4. The queue consumer once more, after the text is written and before it is stored: another consumer can store the other writer's text in between.

`POST /journalism/game-complete` still queues every time; the consumer decides. Two other readers of the stored value now leave a `restored` copy alone: the recap capture inside `POST /archive/game` (which also files no row under the bare NHL number while the `nhl:<number>` row is stored) and `GET /integrity/game-briefs`.

The contract is CONTRACTS.md, "One hockey game, one recap", with the queue-job field `twinRecapIds`. The client's copy is jubilant-bassoon `c08897569` (a local commit when this note was written), byte-identical to this repository's file (sha256 begins `7096de921ed8cc66`).

## What changes for a reader

1. A game where the finals path stores first gets no loop recap, so field-tonight shows the finals path's text through the join it already has. 28 of the 96 measured games were of this kind and showed the loop's shorter text.
2. A game where the loop stores first is unchanged on the page: it showed the loop's text before and shows it after. 22 of 96.
3. For those 22 games the stored value under the NHL number holds the loop's text where it held the finals path's. Whether the app reads that stored value for hockey was not read.

## Rulings read and kept

- `docs/CC-CMD-2026-07-12-completion-trigger-close.md`, Task 2: the route queues on every completion and the consumer decides. Kept: the route's enqueue is unconditional. What the consumer asks is whether a finished game's recap is stored under the game's other id, a check of state. The check that task removed was "is anything on the card", which an in-play text satisfied. This reading is mine.
- The same work order, Task 1: the upsert's `source` CASE. Untouched, as is the whole upsert statement.
- `docs/CC-CMD-2026-12-19-journalism-cost-levers.md`, Task 4, 2026-12-27 and 2026-12-28: a writer with its own stored row. Unchanged, and the new rule is asked only after those.
- `docs/CC-CMD-2026-07-16-sweep-kv-briefs-id-mismatch.md`: the KV to D1 sweep. Not changed. It finds a game's row under either NHL form and upserts with that row's id, so it makes no new row.
- Relay CLAUDE.md: no binding, cron frequency, route or prompt changed; no Durable Object file changed; the new D1 read and the board read are each inside a try/catch and a failure means "ask as before" (core principle 5).

## Choices made while building (mine; each stands unless the owner overrules it)

1. **Which game an ESPN event is comes from the clubs and the date only.** The first build also required the NHL's board to say final with the same score. That board is served from a copy up to 300 seconds old, so right after the finals path stored its recap the loop could see the game as unfinished, ask again and store a second recap. Finality comes from ESPN's own flag on the loop's event and from the stored recap itself.
2. **The oldest stored text is the one copied** when more than one of the game's other ids holds a recap. This matters only for games written twice before the rule, and for races.
3. **Each event is paired on its own, on the loop's day.** ESPN's response can hold another day's events; only the event being decided is given to the pairing.
4. **Two NHL games fitting one ESPN event give no number** for that event, and the recap is asked for as before.
5. **The consumer drops a job at the second ask without a prompt record**, as it does for a refused in-play brief. Such a job has made its proxy calls. It happens only when two consumers work the same game at once; how often that is was not measured.

## Errors during the build, with cause and fix

| what | cause | fix |
|---|---|---|
| two NHL games fitting one ESPN event took the last one (1 of 152 rows red) | the map was overwritten | the event is dropped from the map |
| a second recap was possible right after the first | pairing asked the NHL board for a final state, and the board copy can be 300 seconds old | pairing by clubs and date only (choice 1) |
| the loop paired against the whole ESPN response | it could hold another day's events | one event at a time (choice 3) |
| one break of the hockey card's check stopped applying (22 of 23) | my helper repeated a phrase that break anchors on | the phrase is not repeated; 23 of 23 |
| one of my own breaks was not caught | it removed a guard that `resolveNhlTwins` already makes | guard and break removed; the row stays |
| a hash argument at the finals path's site had no effect | that site's rule for a stored value is that it exists | not passed there |
| the first full check run (over the first build of these two commits) had one red: the write gate's breaks, `deploy.yml` step "Stored briefs and scores take the relay secret, app rows stay out of prompts, and the check can fail", 34 of 35, "NOTHING MUTATED  an app row is restored as the recap: the anchor occurs 2 times" | that break of `scripts/check-brief-write-gate.mjs` anchored on the app-row test alone, and the new read in `src/stored-recap.js` repeats that text, so the harness mutated nothing | the break's anchor now names the own-row read it breaks (one line of the harness; the source is unchanged); 35 of 35. A first attempt reordered the new read's SQL to suit the harness; it made one of this change's own breaks ambiguous (97 of 98) and was withdrawn |

An earlier design, dropped before building: finding the NHL number through the archive's ESPN row. That row gets its final score late, so it could not say which game was finished at the time the loop asks.

## Checks

All local. Nothing here ran against the live deploy.

| check | result |
|---|---|
| `scripts/check-stored-recap.mjs` with the hockey section added and the source unchanged | red as intended: 20 of its then 152 rows failed |
| `scripts/check-stored-recap.mjs` on the commit | 200 of 200 |
| `scripts/mutate-stored-recap.mjs` on the commit | 98 of 98 breaks caught (48 before this change, all still applying) |
| `scripts/check-nhl-final-recap.mjs` and its `--mutate` | self-test passed; 23 of 23 |
| `scripts/check-brief-write-gate.mjs` and its `--mutate` | 24 of 24 cases; 35 of 35 breaks caught (34 of 35 before its anchor named the own-row read) |
| `scripts/check-scope-claims.mjs`, after staging | all scope claims match |
| the relay's own `nhlNumbersByEspnEvent` over the 13 saved days, against the pairing the archive rows give | 96 events, 96 paired, 96 agree, 0 differ |
| the same with every NHL game on the saved boards set back to in play at 0-0 | 96 of 96 agree |
| every check step of `deploy.yml` before its deploy step and of `guards.yml`, once per distinct command text, in three scratch clones of `b7558c6f4` | 255 of 255 distinct command texts ran (12:38 to 13:10 UTC); 254 passed. The one red is `guards.yml` "Every archived game is dated on the ET day of its own kickoff": its read needs `RELAY_SHARED_SECRET`, which this sandbox does not have (its self-test passed, 15 of 15 fixtures). Not run here: the three KV bootstrap steps (left out by the runner script's safety filter) and the 47 steps after the deploy step |
| the seven record guards and the commit-message check, on the tree with these records | all pass: `check-handoff-current`, `check-closeout-session-doc`, `check-doc-citations`, `cc-cmd-status-check`, the banned-provider guard, `staged-verifier-check`, `check-no-literal-secret-writes`, `check-scope-claims` (after staging) and `check-commit-skip-prose` over the unpushed commits |

Coverage, stated where it is read (Rule 91): the 200 rows run the real Worker with stubbed feeds, a stand-in queue, KV and D1. The pairing was tested on finished days and on those days set back to in play; it was not tested at the live moment a game goes final.

## Not covered, with the measured size of each

1. **The loop stores first: 22 of 96 games.** The finals path and GameDO then skip, and the game keeps the loop's text: median 50 words against 81, and no three stars.
2. **A completion job after the loop's recap and before any recap under the NHL number: 0 of 96.** It is still written, because GameDO names the game by the NHL number only.
3. **A finals-path game with no verified ESPN twin: 0 of 96.** It cannot see the loop's row.
4. **The capture inside `POST /archive/game`, in the moment between the consumer's write of the stored value and its write of the row.** Not measured.
5. **Old duplicates stay.** 50 of the 96 measured games keep two or three rows.

Not established, and not stated as findings: which scheduled path requests the hockey slate every five minutes; whether queue batches are ever worked at the same time; the exact `sport` value GameDO posts (the stored row ids are `game_recap_nhl_<number>`); whether ESPN's short club names equal the NHL board's names for clubs outside the 96 games; how often a 300-second-old board copy would have hidden a game; whether the longer text reads better.

## Integration state (Rule 65)

- **Relay contract:** no response shape changed. A stored value put back by this rule has `cycleId: null`, `isFinal: true`, `generatedAt` = when the stored row's text was written, and KV metadata `restored: true`. New optional queue-job field `twinRecapIds` (string array), documented in CONTRACTS.md.
- **Client consumer:** none new. The readers are the ones that exist: `GET /journalism/game/{eventId}` and the day feed's join for field-tonight.
- **Integration status:** staged, with the unblock criteria in the next section.
- **Known mismatches:** none.

## Done condition, and how it is read (Rule 74, Rule 89)

What is staged: the rule in production. Blocked by: the deploy of `124f9e535`, and a finished hockey slate after it. Unblocked when: the slate of 2027-01-02 (Eastern) is final, about 06:00 UTC on 2027-01-03.

The read, for a day `D` whose games all finished after the deploy:

```
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/context/date/$D" > feed.json
curl -s "https://api-web.nhle.com/v1/score/$D" > board.json
curl -s "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=${D//-/}" > espn.json
```

From `feed.json`, take `briefs` with `brief_type` `game_recap`, sport NHL, `source` not `client`, and `created_at` at or after the deploy time. Give each row its NHL number: an id ending `nhl:<number>` or `_<number>` (`20` and eight digits) carries it; an ESPN id gets it from `nhlNumbersByEspnEvent(board, D, events)`. Pass when every game on the board with `gameState` `FINAL` or `OFF` has exactly one such row, and no row is left without a game. The artifact is the per-game table and the three counts (games, rows, games with one row), recorded here.

A game with two rows is a failure of this rule and is investigated first (Rule 77): which two ids, which was stored first, and how far apart.

## After the push (2027-01-02)

Written at 14:12 UTC. The sections above are left as written.

- **Pushed:** the app's contract copy `c0889756` at 13:13:53 UTC, then this repository's `8aefdf863` at 13:14:34 UTC.
- **Deployed 14:07:55 UTC.** Run 53302401020, success: the deploy job ran 13:14:42 to 14:08:40 UTC, 250 of 250 steps; its step "Deploy to Cloudflare Workers" ran 14:07:33 to 14:07:55 UTC; the post-deploy job, 19 of 19 steps, ended 14:09:17 UTC. That is 54 minutes from push to end. Its three longest steps took 586, 529 and 276 seconds (the college basketball route check, the harness child-verdict check and the final-score pair check); why was not looked into.
- **Other runs on `8aefdf863`:** Repo guards 53302401073 success (13:14:40 to 13:57:30 UTC); CONTRACTS.md identity check 53302401064 success here, and 53302395516 success in the app; the app's Smoke Test + Live Verify 53302395561 success.
- **Live, 14:11 UTC:** `GET /v2/games?sport=nhl` answered 200.
- **The done condition is not read yet.** It needs finished hockey games after 14:07:55 UTC. The NHL board for 2027-01-02 lists 14 games: the first starts 18:00 UTC, the last three 03:00 UTC on 2027-01-03. Two check-ins are set in this session: a look at the first final at 21:20 UTC, and the full read at 06:45 UTC on 2027-01-03. The deploy time to use in the read is 14:07:55 UTC.

