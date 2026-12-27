# CC-CMD-2026-11-22-nhl-feed-espn-event-id

**Filed from:** field-laboratory, `docs/CC-CMD-2026-11-11-live-scores-other-sports.md`.
**Ask to:** field-relay-nba.
**Status:** FILED 2026-11-22. **RELAY HALF BUILT AND DEPLOYED 2026-12-27** (commits `62488445` and `b120cfe0`, deploy run 52124114208; the owner's "Build slate fix"): `GET /v2/games?sport=nhl&date=D` carries `espnEventId` from the game's archive twin, and the done-condition probe is committed (`outbox/nhl-slate-espn-id-live-probe-2026-12-27.out`, RESULT PASS, "matched 43 of 50 games", the 7 unmatched on a date with no archive row yet). **LABORATORY HALF CLOSED 2026-12-27 WITHOUT DELETING THE JOIN** (owner: "Keep join, fix docs"): the name join is the only join for a card or feed game with no ESPN id (AFLW by design; a card from a row with `espn_event_id` null, which is what all 15 NHL playoff rows of 2026 are; a game the relay finds no verified twin for), so deleting it would turn those cards from a live reading into `live score unavailable`. Comment-only commits state this: field-laboratory `3596cf5c` and `a8b34f61`, field-tonight `9679a4d` and a correction after it. CORRECTED the same day after the owner asked what the playoff rows look like: those 2026 rows predate the ESPN-keyed writer, and a 2027 NHL playoff game will probably carry an id (not observed): see "Closed 2026-12-27", below. The Done condition's last clause ("the stand-in is deleted") is not met and is withdrawn.

## The gap

`GET /v2/games?sport=nhl&date=D` serves NHL games from api-web.nhle.com (`adaptNhle`, `src/index.js`): `id: "nhl:2026020373"`, `nhleGameId: 2026020373`,
and **no `espnEventId`**. Every other sport the route serves (nba, wnba, mlb, nfl, cfb, afl, and every soccer key) carries `espnEventId`, and the archive row
the laboratory draws as a card carries `espn_event_id` from ESPN (`NHL_2026-11-21_e401892754`, `espn_event_id` 401892754). So an NHL card cannot be joined to
its live game by id, which is how the laboratory joins everything else (field-laboratory `src/LiveFeed.fs`, `readingFor`).

Read 2026-11-22 (probe of `/v2/games?sport=nhl&date=2026-11-22`, five games, state `pre`): every game has `nhleGameId` and `abbr` for both clubs and none has an ESPN id.
The 2026-11-11 live captures (`field-laboratory` `outbox/live-capture-nhl-2026-11-11-0100Z.json`, `-0201Z.json`): 0 of 6 games joined to an archive row by id.

## What the laboratory does meanwhile (a stand-in, not a fix)

For a feed game with no `espnEventId` the laboratory joins by the two club names on the feed's ET day (`Desk.sameTeam`, home to home, away to away; the archive says
`Sabres`, the feed `Buffalo Sabres`). That is a client-side compensation for a relay field that does not exist (Rule 60, Rule 64): it is retired when this lands, and it
is wrong the day two NHL games between the same clubs share an ET day (the NHL does not schedule that).

## The ask

Serve `espnEventId` (a string) on each NHL game of `/v2/games?sport=nhl` when the game can be matched to an ESPN event, additive, no existing field changes.

- **Value:** the same id the archive stores as `espn_event_id` for that game (`regular_season_games` / `postseason_games`, ids of the shape `NHL_<date>_e<id>`).
- **How is yours to decide.** The relay already walks ESPN's NHL scoreboard for the archive; matching on the clubs' abbreviations and the ET date is one way, reading the archive row another.
  A game that cannot be matched carries no `espnEventId` (absent, not `null`, not `""`); the laboratory then falls back to the names, as it does today.
- **Not in scope:** the lowercase `nhl_<date>_e<nhleGameId>` archive rows (the NHL API id written into `espn_event_id`, found 2026-11-21 as duplicates of the ESPN-id rows: see
  `CC-CMD-2026-09-13-archive-duplicate-rows.md`, "Found 2026-11-22"); any change to `nhleGameId`, `id` or the other fields.

## Done condition

For a date with NHL games, `GET /v2/games?sport=nhl&date=D` returns games whose `espnEventId`, where present, is the `espn_event_id` of exactly one row of `/context/date/D` with `sport` `NHL`.
**Artifact:** a committed probe output listing, per game, `nhleGameId`, `espnEventId` and the archive row id it matched, with `matched N of M games` stated; and the laboratory's
name join reading `0 of N` games joined by name on that day (its `data-why` is the evidence), after which the stand-in in `src/LiveFeed.fs` is deleted in a field-laboratory commit.

## Addendum 2026-12-27 (BUILD-ON-A): the slate gap measured again; nothing in the GIO routes waits on it (corrected the same day)

Found while landing `GET /v2/gio/journalism` (`outbox/cc-session-2026-12-26-gio-archive-journalism-click-for-claim.md`). Probe, run 2026-12-27:

```bash
for sport in nhl nba; do
  curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/games?sport=$sport&date=2026-12-26" \
   | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const a=d.games||d; console.log(process.argv[1], "games", a.length, "espnEventId", a.filter(g=>g.espnEventId).length, "nhleGameId", a.filter(g=>g.nhleGameId!=null).length)' $sport
done
```

Output: `nhl games 11 espnEventId 0 nhleGameId 11` and, as the control, `nba games 8 espnEventId 8 nhleGameId 0` (the NBA slate carries the id on every game; the NHL slate on none). The gap this CC-CMD describes is still open.

**Correction, 2026-12-27, later the same day.** The first version of this addendum said the gap also keeps NHL out of two relay routes, because field-tonight's `wantGio` (`/v2/gio`) and `wantGioJournalism` (`/v2/gio/journalism`) match on `g.EspnEventId` being `Some`, "so an NHL game is never asked for either". That is wrong. Those two read `EspnEventId` from the page's `/context/date/<date>` archive rows (`espn_event_id`, decoded in tonight's `src/Desk.fs`), not from the slate, and every NHL archive row carries one. The claim came from reading that the slate has no id and assuming the page took its id from the slate; the page was not run for an NHL game before it was written. Measured afterwards: `outbox/gio-journalism-nhl-coverage-2026-12-27.mjs` asked the deployed `/v2/gio/journalism` for every NHL final of 2026-12-20 to 12-26 by that id, 38 of 38 answered 200 (36 ESPN-keyed rows, 2 GameDO rows), control 404, `outbox/gio-journalism-nhl-coverage-2026-12-27.out`; and the deployed page, driven in Chromium for two NHL finals of 2026-12-26 (`401892994`, `401892995`), sent `/v2/gio/journalism?sport=nhl&...` and drew the brief with two claim buttons, a receipt opening on click, no page error (2 of 11 games driven, one viewport; the output is not committed).

What the archive has: 676 NHL rows named `NHL_<date>_e<ESPN id>` (9-digit ids) and 44 named `nhl_<date>_e<NHL game id>` (10-digit ids), all with a non-empty `espn_event_id`. `resolveNhlTwins` (`src/gio-identity.js`) joins a slate game to the ESPN twin by one rule, proven 33 of 33 on 2026-12-15.

**Ruling for whoever builds this (corrected):** the fix for the slate gap is in the slate. `/v2/games?sport=nhl` carries `espnEventId` from the twin, resolved by `resolveNhlTwins`, so a slate consumer (the laboratory's live-score join, the reason this CC-CMD was filed) can join by id. The owner's order is "No fallbacks, only fixes", and Rule 60 makes the relay own the contract, so the client does not learn to send `nhleGameId`, and `/v2/gio/journalism` does not get its own NHL id lookup; it does not need one, because the page sends the archive row's id. Done condition: the probe above prints `espnEventId` equal to `games` for `nhl`. The journalism route is not part of it. Status unchanged: FILED, nothing here is built.

## Built 2026-12-27 (relay half): what was done, measured, and what is still open

**Built** (`src/gio-identity.js` `attachNhlEspnIds` and `lookupNhlEspnIds`, called from `handleV2Games`' NHLE branch in `src/index.js`): the date's NHL archive rows are read once (`loadNhlDateRows`), and each slate game gets `espnEventId` (a 9-digit STRING) when `resolveNhlTwins` resolves exactly one ESPN-keyed twin (same date, the slate's full club name ends with the row's nickname for both clubs, the start minute agrees). A game with no verified twin has NO key. The NHL's own game id is never served as ESPN's (GameDO's `nhl_<date>_e<NHL id>` rows are never the twin). The envelope gains `espnIdLookup { source, status, matched, of, byStatus }`; an archive failure is caught and the slate is served without ids (`status: archive_unavailable`). The check is `scripts/check-nhl-slate-espn-id.mjs` (real worker, 6 real dates, ESPN's own scoreboard as the independent reading, red 17 ways on the pre-change source, `--mutate` 13 of 13), in `deploy.yml` and `guards.yml`.

**Done-condition probe, deployed relay, read 2026-12-27 15:28Z:** `node outbox/nhl-slate-espn-id-live-probe-2026-12-27.mjs 2026-12-20 2026-12-21 2026-12-22 2026-12-26 2026-12-27 2026-12-28` -> `matched 43 of 50 games (expected 43: every game ESPN's board and the archive agree on)`, each of the 43 equal to ESPN's own event id and to the `espn_event_id` of exactly one ESPN-keyed row of `/context/date/<date>`, no game serving its NHL id, both controls firing, `RESULT: PASS`. It goes red (11 of 11 games under-served, `FAIL`) on the pre-change deployment (run before the deploy, same date 2026-12-26). The 7 games of 2026-12-28 carry no key: the archive had no row for that date.

**Not observed:** an NHL game in play (none was in play when this was read; the live-score path is exercised only on a DERIVED body, below); a playoff game (`postseason_games` is not read by the lookup, and its 2026 rows carry no ESPN id; an ESPN-keyed playoff row in `regular_season_games`, which the lookup does read, is the likelier 2027 shape: see "Closed 2026-12-27", below).

**Two behaviour changes in the relay itself, read from source and NOT observed:**
1. `src/analytics-engine.js` Phase 9 (`field_pick`, PHASE9_SPORTS includes `nhl`) builds `liveByEventId` from `/v2/games` by `espnEventId`. An NHL archive candidate now receives `start` (the prime-time point of `scoreCandidatePick`) and the live period and scores (the tier logic), which it never had. No live-only NHL candidate appears: an id is attached only when a same-date archive row exists. The pick for NHL may differ from before; watch it.
2. `src/ambient-do.js` `_closingRowsFor` matches a due NHL game by `espn_event_id` where it has one (among rows that already carry a `start_time`, i.e. the ESPN twins, with the same exactly-one-row rule) and by names where it has none. Its comment, which said NHLE boards carry no id, was corrected.

**The consumers, checked 2026-12-27** (the owner asked that nothing in field-tonight break to satisfy the laboratory):
- field-tonight: its page, driven in Chromium against the deployed Worker at 00:45Z on 2026-12-28 (7:45 pm ET on the field day 2026-12-27, no `?date`), with the relay's NHL slate answered by the LIVE relay's own body: the id-less shape, the live shape, the live shape with two games' ids swapped, and the live shape with one game's id removed. Games in play were DERIVED (one live body patched to `live` with scores). Result: id-less and live shapes read the same; the swap moves the scores (id join, not name join); the game with no id still reads by name; no page error. In `src/`, only `LiveFeed.fs` reads a slate game's id; `Desk.fs` and `Gio.fs` read archive rows and `/v2/gio` bodies; no probe, render check or mutation entry assumes an NHL slate has no id; its suite rows pin the old shape on committed captures and are unaffected.
- jubilant-bassoon: `_v2SectionGame` maps NHL games by `fg.id` and sets `espnEventId: null`; nothing reads the new key.
- field-laboratory: `LiveFeed.readingFor` is the same join as tonight's (id first, then names among the feed's id-less games; tonight's copy also reads a retired `post` state). Not driven in a browser; the relay-side effect is the same.
- `/v2/gio`, read live: `identity.espn` is `slate` for a matched NHL game (it was `archive_twin`), `none` with `espnEventId: null` and a 200 for a game with no id; `/v2/gio/journalism` unchanged (200).

**Closed 2026-12-27, the laboratory half: the join stays (owner: "Keep join, fix docs"). Corrected the same day.**

*What the Done condition assumed, and what was measured.* It read "the laboratory's name join reading `0 of N` games joined by name ... after which the stand-in in `src/LiveFeed.fs` is deleted", and assumed an NHL card always has an ESPN id to join on. D1 read 2026-12-27 (`field-archive`; conditions: the completed 2026 playoffs, and the months after):
- NHL playoffs of 2026: 15 rows, all in `postseason_games` (2026-05-17 to 2026-06-15), none in `regular_season_games` (which holds no NHL row between 2026-03-15 and 2026-09-19). Ids `nhl-east-semis-2026-g6` ... `scf_2026_g6`; `series_key`, `round` (East Semis, East CF, West CF, Stanley Cup Final), `game_number`, full club names, `league` text such as "NHL Playoffs – East Semis G6 · BUF wins 8-3, series tied 3-3", `crew`, `streams`, `venue`, FanDuel `opening_odds` and `closing_odds` JSON (13 of 15 carry a closing line), `drama_arc` on 13. `espn_event_id` null on all 15 (0 non-null, 0 empty string), `start_time` set on 3, scores null on 2 (their `league` text still says who won), `finalized_at`, `bsd_event_id`, both team ids and `phase` null on the three rows read in full. All created on 2026-06-15: 9 at 15:47:51, the 6 Cup Final rows at 20:30:29. Read as hand-seeded after the fact, not as the ESPN-keyed writer's output.
- The ESPN-keyed writer (`NHL_<date>_e<id>`, `regular_season_games`) made its first NHL row on 2026-09-19 10:01:45 and holds 727 NHL rows to 2026-12-27, all with an ESPN id.
- What that writer does with a playoff game, from the one analogue after it began: MLB's game of 2026-10-14 (ESPN scoreboard `season.type` 3, series type `playoff`) is `MLB_2026-10-14_e401908032` in `regular_season_games`, with its ESPN id and `start_time`, and there is no `postseason_games` row for that date. MLB's October 2026 rows (33) and WNBA's (20) are all ESPN-keyed. The write route sends no `series_key` on that path, so it lands in `regular_season_games`.

*What this means.* The first version of this section said an NHL playoff card has no id and the slate cannot give it one. That holds for rows shaped like the 2026 ones and was written as if it held for 2027: it did not follow from the measurement. A 2027 NHL playoff game will probably be written ESPN-keyed, and the slate's lookup reads that table, so it would carry an id. NOT observed for the NHL.

*Why the join stays anyway, on the owner's test ("could NHL have read live unavailable beforehand? If no, this is degradation").* A card that joined by names read live. Restricting the join to AFLW would turn into `live score unavailable`: a card from a row with no `espn_event_id` (the 2026 NHL playoff rows' shape), and any game the relay finds no verified twin for (ambiguous, start mismatch, archive read failing). AFLW has no id by design (laboratory `src/Suite.fs` holds two real AFLW captures with none). That is a degradation, so it was not done.

*What changed instead:* comments only, in `LiveFeed.fs` of both repos (the NHL paragraph, the `EspnEventId` field note, `readingFor`'s doc line): field-laboratory `3596cf5c` and the correction `a8b34f61`, field-tonight `9679a4d` and its correction, each with its outbox entry `outbox/cc-session-2026-12-27-nhl-join-comments.md`. Evidence they are comment-only: no non-comment changed line; `dotnet fable` before and after gives the same generated JavaScript with comments stripped, no F# warning; field-tonight's gate; the laboratory's 40 mutations that target `LiveFeed.fs` caught on the edited file (the laboratory's full mutation row was not run to the end locally; its `verify` and `guards` passed on the runner).

*Withdrawn:* the Done condition's `0 of N` clause and "the stand-in is deleted". The join is not a stand-in: it is the join for a card or feed game with no ESPN id. Not observed: a laboratory or tonight card read live from an NHL playoff row (none exists in December). **Check on the first NHL playoff slate in April 2027** (a) whether its games carry `espnEventId` on `/v2/games?sport=nhl` and (b) whether the archive wrote them ESPN-keyed into `regular_season_games`; if both, the join's NHL role ends by itself and a later, measured CC-CMD can retire it.
