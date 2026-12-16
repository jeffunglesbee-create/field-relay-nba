# GIO source resilience and sport-independent game identity: Phase 1 findings (2026-12-15)

Handoff: "Claude Code Handoff — GIO Source Resilience and Sport-Independent Game Identity" (2026-12-15). This is the reconnaissance document it asks for before any code. **No production code was changed for this handoff.** Phase 2 onward is not started and waits on the three decisions in section 5.

Labels used throughout: **VERIFIED** (a command's output, cited), **READ** (from source at the cited HEAD, not executed), **NOT VERIFIED** (said so, with what would verify it).

Evidence (all from GitHub runners, because the sandbox reaches none of the hosts):

| id | what | where |
|---|---|---|
| lab run 49606644663 | NHL gamecenter x4 through the relay AND direct, NHL/ESPN slate crosswalk, archive twins, BSD events, strict soccer join | field-laboratory `outbox/gio-source-recon-20261215T174704Z.{json,txt}` |
| lab run 49605574585 | the same, before the archive section was added | `outbox/gio-source-recon-20261215T174152Z.{json,txt}` |
| lab runs 49595705844, 49598130791, 49598964894 | ESPN summary fields for soccer, NHL, NBA, NFL, CFB | `outbox/espn-summary-gio-fields-20261215T16*Z/T17*Z.{json,txt}` |
| D1 `field-archive` reads 2026-12-15 | `regular_season_games` shape and coverage | the queries are quoted where used |
| lab run 49608094621 | the NHL baseline (what `/v2/gio` serves today), same reads as 49606644663 | field-laboratory `outbox/gio-source-recon-20261215T175402Z.{json,txt}` |
| relay run 49608463993 | BSD event detail, venue, availability, lineups, player stats, h2h (21 calls of 24) | `outbox/bsd-gio-fields-20261215T175542Z.{json,txt}` here |

Probe controls held in run 49606644663 (`controls held` on the last line of the `.txt`): a nonexistent NHL game id answered 404 from both the relay and api-web; the swapped home/away pair joined 0 of 5; the archive nickname join agreed with ESPN's own scoreboard on 33 of 33 games; the strict soccer join joined 22.

## 1. The seven reconnaissance answers

### 1.1 Actual NHL slate identity fields (VERIFIED, run 49606644663)

`GET /v2/games?sport=nhl&date=D` serves, per game: `id` (`nhl:<NHL game id>`, e.g. `nhl:2026020531`), `nhleGameId`, `sport`, `league`, `state`, `start` (the NHL's `startTimeUTC`), `home` and `away` as `{name, abbr, score}`, `periodNum`, `periodLabel`, `clock`, `venue`. **`espnEventId` is on 0 of 33 games.** The names are full ("Boston Bruins"); the abbreviations are the NHL's.

Two further facts the handoff did not state:

- **The slate reaches only about four days.** It was empty for 2026-12-07 through 12-11 (while ESPN's scoreboard held 3 to 11 games on each of those dates and the archive held 3 to 11 NHL rows) and answered 13, 4, 5 and 11 games for 12-12 through 12-15. READ: the NHL branch of `handleV2Games` (`src/index.js:5372`) reads `/v1/scoreboard/now` only. `/v1/schedule/{date}` and `/v1/score/{date}` are on the relay's NHL allow-list (`NHL_ALLOWED_PREFIXES`, `src/index.js:467`) and are not used by the slate. An NHL GIO for a game older than about four days cannot be assembled today on any identity.
- **`GET /v2/gio` already finds an NHL game by its slate id.** READ `src/gio-v1.js:204`: the match is `g.espnEventId === event || g.id === event || g.id === 'espn:' + event`, so `event=nhl:2026020531` reaches the slate game. What stops an NHL GIO is every step after the match: the archive lookup, the brief lookup and the ESPN summary all require `slateGame.espnEventId` (`src/gio-v1.js:217` and `:237`), and the ESPN summary path is null for NHL (`espnSummaryPath`, 26 of 31 leagues, nhl excluded). **Baseline, VERIFIED (run 49608094621, section F):** for three NHL games asked by slate id, `/v2/gio` answers **HTTP 200**: `id` `nhl:2026020535` (stable, non-null), `archiveId` null, `espnEventId` null, `provenance.sources` `{slate: ok, context: not_archived, summary: unavailable}`, `venue` `{name: "SAP Center at San Jose", city: null, state: null, indoor: null}` (the name is the slate's own `venue` string), no brief, `market` null, `leaders` empty, and `context.injuriesCount` `{away: 0, home: 0}` on all three. That last value is the deployed Worker's behaviour from before the null-not-zero change (pushed `86d2c80`, deploy in progress); after the deploy it is null. So an NHL GIO exists today as a slate-only object that says `unavailable` and serves a zero where nothing was stated.
- The client (jubilant-bassoon `prototype.html`) asks with `event=<game.espnEventId>` and names a game with no `espnEventId` as such, so it cannot ask for an NHL GIO at all today. READ in the earlier session; not changed.

### 1.2 NHL archive identity fields and joins (VERIFIED, D1 reads and run 49606644663)

`regular_season_games` has no NHL-game-id column (columns: id, sport, league, date, home, away, home_score, away_score, venue, streams, note, tags, crew, local_note, created_at, opening_odds, closing_odds, drama_peak, drama_arc, espn_event_id, went_to_ot, finalized_at, start_time, importance, inplay_odds, bsd_event_id, home_team_id, away_team_id, phase). 649 NHL rows exist in two families:

| family | rows | key | `espn_event_id` holds | names | `start_time` | team ids | written by |
|---|---|---|---|---|---|---|---|
| ESPN-keyed | 611 | `NHL_<date>_e<ESPN id>` | ESPN's 9-digit id | nicknames ("Senators") | set | ESPN team ids, only on rows since 2026-11-28 | the 10:00 cron from ESPN's scoreboard (INFERRED from the key shape, `start_time` and team ids; the writer was not traced to a line) |
| NHL-id-keyed | 38 | `nhl_<date>_e<NHL id>` | the NHL's 10-digit game id | full names ("Ottawa Senators") | null | null | the GameDO final-state write, `src/game-do.js:470-484` (the payload with `home_score: facts.homeScore`; INFERRED from the key shape and the evening `finalized_at`; the writer was not observed) |

Joins that exist, measured on the 33 NHL slate games of 2026-12-12 to 12-15:

- **NHL-id-keyed twin** (`espn_event_id = nhleGameId`): found for **6 of 33**; 16 of the 33 are finals with no such row. It is not a reliable path: the GameDO write does not happen for every game.
- **ESPN-keyed twin** by (archive date, the slate's full name ends with the row's nickname, for both teams): found for **33 of 33**, 0 ambiguous, 0 none; `start_time` agrees with the slate's `start` to the minute on 33 of 33; and the ESPN event id it names equals the one ESPN's own scoreboard names for the same game on **33 of 33** (an independent reading, joined by full name inside the date). The archive row exists before the game is played (the 12-15 rows are present with `finalized_at` null).
- **`resolveTeamKey` does not join NHL names.** Run on 23 NHL full-name/nickname pairs, 0 resolved to one key ("Rangers" resolves to the MLB club). The relay's one team resolver is therefore not the tool for this join, and this document does not propose changing it.
- **Abbreviations differ for four clubs**: the NHL's LAK, NJD, SJS, TBL are ESPN's LA, NJ, SJ, TB. An abbreviation join found 25 of 33 (8 none). No abbreviation table was written from memory; those four pairs are what the run printed.

NHL briefs are keyed three ways for one game (D1, 2026-12-15, Senators-Sabres of 12-14): `401892926` (pre_game, game_live, game_recap), `nhl:2026020531` (game_recap, night_owl) and bare `2026020531` (game_recap). `findBriefs(env, id)` (`src/index.js:8208`) matches `game_id = ? OR id LIKE %id%`, so asking with the NHL id finds only the NHL-id briefs and asking with the ESPN id only the ESPN-id ones. A complete NHL GIO brief needs both ids; the ESPN-keyed twin is how the second one is reached.

### 1.3 BSD game identity fields and archive joins (VERIFIED for the list, run 49606644663; the detail endpoints are section 3.4)

A BSD event row (232 rows, 2026-12-13 to 12-15, read through the relay's `/bsd/events/by-date`) carries: `id`, `league_id`, `season_id`, `home_team_id`, `home_team`, `away_team_id`, `away_team`, `event_date`, `status`, `period`, `current_minute`, `home_score`, `away_score`, `home_score_ht`, `away_score_ht`, `extra_time_score`, `penalty_shootout`, `venue_id`, `referee_id`, `home_coach(_id)`, `away_coach(_id)`, `weather`, `attendance`, `pitch_condition`, `travel_distance_km`, `is_local_derby`, `is_neutral_ground`, `head_to_head`, `highlights`, `has_xg`, `round_*`, `stage(_name)`, `group_name`, `previous_leg_event_id`, `replaced_by`, `live_websocket`, `websocket_plus`, `realtime_odds`. **No venue name on any row; only `venue_id`.**

The archive stores the join already: `bsd_event_id` is non-null on EPL 176/176, Serie A 150/150, Ligue 1 128/128, Bundesliga 117/117, EFL Championship 252/252, MLS 711/754, La Liga 165/174, UEFA Champions League 111/297, UEFA Europa League 111/297, UEFA Conference League 90/243, and **0 of 649 NHL** (D1, 2026-12-15). Written once per archive date by `runBsdGameJoinForDate` (`src/index.js:6764`) through the strict `joinGameToBsd` (`src/bsd-game-join.js`): soccer labels only (`BSD_SOCCER_SPORTS`, 14 labels), both teams must resolve in the same orientation, exactly one candidate, a kickoff more than 180 minutes apart refuses.

Measured on the 29 soccer slate games of 12-13 to 12-15: all 29 have an archive row (found by `espn_event_id`); 25 carry a stored `bsd_event_id`; the strict join run now on the slate's names agrees with the stored id on 22 and disagrees on 0; **3 games the archive joined, the slate's names do not** (Internazionale v Torino, TSG Hoffenheim v Bayern Munich, Werder Bremen v Bayer Leverkusen: the slate names differ from the archive's, and `resolveTeamKey` has no alias for the slate's spelling). The 4 games with no id are EFL League One and League Two, labels the join does not accept (whether BSD covers those leagues is NOT VERIFIED). One pre-game row (the 12-15 EFL Cup match, `finalized_at` null) already carries its `bsd_event_id`, so the id is not final-only (n = 1).

**Consequence for the design:** the BSD id should be read off the archive row, not re-derived from the slate's names. Re-deriving loses 3 of 25.

### 1.4 What ESPN supplies for soccer and hockey (VERIFIED, runs 49595705844, 49598130791, 49598964894; Worker egress for these two sports is NOT measured)

ESPN's summary answered HTTP 200 (bare, with the relay's headers, and through the relay) for 15 soccer competitions and for the NHL event 401892926.

- Soccer: venue (`gameInfo.venue` with `fullName` and `address`), `pickcenter` (with the draw price at `drawOdds.moneyLine`, 15 of 15), `leaders`, and `seasonseries` on most; **no `injuries`, no `grass`**.
- NHL (event 401892926): `venue` (Canadian Tire Centre / Ottawa, `grass: false`), `pickcenter` (DraftKings, over/under 6.5, away 124 / home -148), `leaders` (6), `injuries` (away 3, home 2), `seasonseries`, `broadcasts`, `plays`. **No `winprobability` array** (the NBA summary has one; the NHL does not), so ESPN is not an NHL win-probability source and this document does not use it as one.

### 1.5 Equivalent fields from BSD and the NHL's own endpoints

NHL (VERIFIED, run 49606644663; each endpoint answered 200 through the relay, which is the Worker's egress, and directly, with the same byte count on both paths; the negative control, a nonexistent id, answered 404 from both):

| GIO field | NHL-native source | final | pre-game |
|---|---|---|---|
| `venue.name` | `venue.default` (landing, boxscore) | present ("SAP Center at San Jose") | present |
| `venue.city` | `venueLocation.default` | present | present |
| `venue.state`, `venue.indoor` | none | absent | absent |
| `state` | `gameState` + `gameScheduleState` | present | present |
| `start` | `startTimeUTC` | present | present |
| clock, period | `clock.{timeRemaining,secondsRemaining,running,inIntermission}`, `periodDescriptor.{number,periodType}` | present | absent in landing, present empty in play-by-play |
| scores, shots | `homeTeam.score/sog`, `awayTeam.score/sog` | present | absent |
| `broadcast` | `tvBroadcasts[]` `{countryCode,id,market,network,sequenceNumber}` | present | present |
| `leaders` | `summary.threeStars[]` (landing) `{name,teamAbbrev,position,goals,assists,points,star}`; `playerByGameStats` (boxscore) | present | absent |
| series | right-rail `seasonSeries[]` and `seasonSeriesWins.{homeTeamWins,awayTeamWins}` | present | present |
| scoring, penalties, period lines | landing `summary.scoring`, `summary.penalties`; right-rail `linescore`, `shotsByPeriod`, `teamGameStats` | present | absent |
| matchup | landing `matchup.{goalieComparison,skaterComparison,...}` | absent | present |
| officials | right-rail `gameInfo.{referees,linesmen}` | present | present (referees) |
| `market` | none | absent | absent |
| `injuriesCount` | none (right-rail `gameInfo.*.scratches` is healthy scratches, not injuries) | absent | absent |

Inventories are depth-cut at 5 and the cut is reported in the run's output; 94 (landing), 186 (boxscore), 138 (play-by-play) and 98 (right-rail) key paths were read on a final. NOT VERIFIED: a game in progress (no NHL game was live when the run executed; a live read needs an evening run).

BSD (VERIFIED, runs 49606644663 and 49608463993): scores, `status`, `period`, `current_minute`, `event_date`, `weather`, `attendance` (the 2026-10-10 census found it null on 193 of 193; this run lists the key on all 232, not its values), coaches, `referee_id`, `head_to_head`, `venue_id`. The detail endpoints, read once for one finished and one not-yet-started event (relay run 49608463993, 21 of a declared 24 calls, 14 of 18 asked answered 200; the 4 that did not are `box-score/` and `pregame/`, 404 on both events; rate-limit headers: none returned):

| GIO field | BSD source | shape |
|---|---|---|
| `venue.name`, `venue.city` | `GET /api/v2/venues/{venue_id}/` | `{id, name, city, country, country_code, capacity, latitude, longitude, pitch_length_m, pitch_width_m, built_year, home_team_id, competition_assignments}`; "Estádio da Luz" / "Lisbon", "Estadio Ibercaja" / "Zaragoza". One extra call per game; no state, no surface or roof flag, so `venue.indoor` stays null |
| `state`, `start`, scores | the event row: `status`, `period`, `current_minute`, `event_date`, `home_score`, `away_score` | present on both events |
| injuries (an equivalent, not the same fact) | `GET /api/v2/events/{id}/lineups/` `unavailable_players.{home,away}[] {id, name, short_name, status, reason}` | present on both events; the `status` and `reason` VALUES were not read, so what "unavailable" covers (injured, suspended, doubtful) is NOT VERIFIED |
| `leaders` (not the same fact) | `GET /api/v2/events/{id}/player-stats/` `player_stats[] {player_id, team_id, minutes_played, rating, bsd_rating, goals, goal_assist, expected_goals, ...}` | 86 KB on the finished event, `count` 0 and 47 B on the not-yet-started one |
| head-to-head (not ESPN's season series) | the event row's `head_to_head` and `GET /events/{id}/h2h/` | different measure from ESPN's `seasonseries`; not mapped |
| weather | the event row's `weather` `{code, description, wind_speed, temperature_c}` | not a GIO field today |
| `market` | none used (the refusal below) | |
| `broadcast` | the relay's existing `/bsd/events/{id}/broadcasts`, territory-scoped (`docs/CC-CMD-2026-10-10-bsd-broadcasts-territory.md`, DONE 2026-10-11) | not read in this run |

BSD supplies no market value that substitutes for ESPN's: `docs/CC-CMD-2026-10-10-bsd-odds-substitution-refused.md` (Status DONE 2026-10-11) refuses BSD odds as a substitute for the metered vendor on measured grounds (no opening value). Whether that ruling reaches the GIO `market` block, which holds a provider's closing line and not an opening one, is a decision for the owner, not mine; this document keeps `market` ESPN-only.

### 1.6 Implemented versus genuinely missing

| item | state |
|---|---|
| `GET /v2/gio` assembly, `briefType`, summary leg for 26 of 31 leagues, null-not-zero rules | implemented, pushed `86d2c80`; deploy run 49601539616 in progress at the time of writing |
| slate match by `g.id` (reaches an NHL game) | implemented (`src/gio-v1.js:204`) |
| NHL gamecenter fetch from the Worker | implemented for play-by-play (live) and landing (finals), `src/index.js:5413`, `:5496`; used for win probability and the NHL brief's three stars; NOT used by `/v2/gio` |
| strict BSD join and the archive `bsd_event_id` | implemented and written for 14 soccer labels |
| NHL identity in `/v2/gio` (archive, briefs, ESPN summary) | missing: needs `slateGame.espnEventId` |
| NHL-native fields in the GIO | missing (no adapter) |
| BSD fields in the GIO | missing (no adapter) |
| per-field-group provenance | missing (only `sources.{slate,context,summary}`) |
| an NHL-game-id to ESPN-event-id link in the archive | missing as a column; derivable by the rule in 1.2 |
| NHL slate beyond about four days | missing (`scoreboard/now` only) |

### 1.7 Exact files to modify, by phase (nothing modified yet)

- Phase 2 (NHL identity + adapter): `src/gio-v1.js` (identity resolution, the NHL adapter or an import of one); a new pure module `src/gio-nhl.js` (landing/right-rail/boxscore to GIO fields; fetch injected so the checks run without a network); `src/index.js` (one line: pass the NHL base, headers and allow-list helper into the route, as `espnBase` was); `scripts/check-gio-v1.mjs` (rows and mutations); `CONTRACTS.md` here and byte-identical in jubilant-bassoon (Rule 86).
- Phase 3 (soccer BSD): a new pure module `src/gio-bsd.js` (event detail and venue); `src/gio-v1.js` (read `bsd_event_id` off the archive row it already reads, `SELECT` gains the column); `src/index.js` (pass `BSD_API_TOKEN` and the BSD base, as `espnBase` was); `scripts/check-gio-v1.mjs`. `src/bsd-game-join.js` is reused unchanged and not called by the route (1.3).
- Phase 4 (provenance, assembly): `src/gio-v1.js` (`assembleGio`), `CONTRACTS.md` (both repos), the lab mirror `scripts/gio-lib.mjs` and its mutations, `scripts/check-gio-live.mjs` if its shape rules change.
- Not touched: `src/identity-resolver.js`, `src/bsd-game-join.js`, `src/hockey-wp*.js`, `wrangler.toml`, any cron.

## 2. Premises tested and what happened to them (Rule 100)

| premise | one command | result |
|---|---|---|
| "NHL slate games carry no ESPN event id" | slate read for 9 dates | holds: 0 of 33 |
| "the identity resolver can join NHL names" | `resolveTeamKey` over 23 pairs | refuted: 0 of 23 |
| "an abbreviation is a safe crosswalk" | abbreviation join over 33 games | refuted: 25 of 33; LAK/LA, NJD/NJ, SJS/SJ, TBL/TB |
| "the NHL-id-keyed archive row is the NHL link" | `espn_event_id = nhleGameId` | refuted as a path: 6 of 33 |
| "the slate is the NHL's schedule" | slate for 12-07..12-11 | refuted: empty for dates older than about four days |
| "BSD gives a venue name" | event row field census | refuted for the events list (`venue_id` only); holds through `GET /api/v2/venues/{venue_id}/`, 2 of 2 events (name and city, no state) |
| "the strict BSD join can run on the slate's names" | strict join against stored ids | refuted for 3 of 25; read the id off the archive row |
| "Worker egress to the NHL's API works" | `/nhl/v1/gamecenter/*` x4 on 3 games | holds: 12 of 12 relay reads answered 200, each with the same byte count as a runner's direct read (the bodies themselves were not diffed) |

## 3. Design material (proposals; none of it decided)

### 3.1 The smallest compatible identity extension: alternatives

The GIO already has a stable non-null identity: `id`, the slate's (`nhl:2026020531`). What it lacks is the provider links. Four ways to supply the ESPN link for an NHL game:

- **A. Read-time archive twin (recommended).** One D1 read inside the request: the ESPN-keyed row for (date, home nickname, away nickname) as in 1.2. 33 of 33 unique, 33 of 33 equal to ESPN's own scoreboard. No ESPN call, no schema change, no backfill, fails closed (none or ambiguous gives `espnEventId: null` and the provenance says why). It is a lookup by a rule, not a multi-format guess chain, but it is read-time, and `docs/CC-CMD-2026-07-15-game-identity-resolver-discovery.md` (a CC-session recommendation, not an owner ruling) says a read-time resolver is the shape it would not admit and that a write-time one is the only admissible shape. Section 5 asks for the decision.
- **B. A team-id crosswalk derived from data.** The 32 NHL team ids joined to ESPN's team ids by the full-name join, kept as a committed table. More robust than names across a rename ("Utah Mammoth"), more machinery; no such table exists in the repository today.
- **C. Write-time link.** The 10:00 cron (or the slate) writes the NHL game id onto the ESPN-keyed row (a new column, one `ALTER TABLE`). The only shape the 07-15 recommendation admits; needs a migration and, for existing rows, a backfill the handoff rules out, and a writer that runs rule A once anyway.
- **D. Ask ESPN's scoreboard at request time.** Works (33 of 33) and reintroduces the dependency this handoff exists to remove. Not proposed.

Additive contract fields that carry the result without a version change: `providerIds: {espn, nhle, bsd}` (each a string or null) and, per id, how it was resolved (`slate`, `archive_twin`, `archive_stored`, none). `id` and `espnEventId` keep their meaning.

### 3.2 BSD id for soccer

Read `bsd_event_id` off the archive row the route already reads. If the row has none, say `unavailable` with the reason (no archive row; row carries no id; label not joined), do not join on slate names (1.3).

### 3.3 Provenance by field group

Keep `provenance.sources.{slate,context,summary}` exactly as served (existing consumers compare `=== 'ok'`). Add `provenance.groups`: for each of venue, state, score, broadcast, leaders, series, market, injuries, brief, a `{state, source, reason}` with `state` one of `ok`, `unavailable`, `not_applicable`, `not_attempted`. `not_applicable` is NHL `market` when ESPN is not asked for NHL, or soccer `injuries` (ESPN's soccer summary has no list, and that is a fact about the source, not a failure); `not_attempted` is a leg the route did not call (a final game whose brief lookup was skipped); `unavailable` is a call made and not answered. A missing numeric field is null, never 0 (the existing rule, `CONTRACTS.md`).

### 3.4 BSD adapter shape

The adapter reads, per soccer GIO: the archive row's `bsd_event_id` (no call), `GET /api/v2/events/{id}/` (state, score, kickoff) and `GET /api/v2/venues/{venue_id}/` (venue name and city; a venue changes rarely, so a long edge-cache TTL such as the relay's 300 s for settled data, or longer once the cost is measured; BSD returned no rate-limit headers, so the real limit is unknown and `bsd-request-budget.yml` is the place that tracks spend). `/lineups/` and `/player-stats/` are not read until the decision in section 5.3 is made. ESPN stays preferred wherever it answers: a BSD value fills a field ESPN left empty and never overwrites one ESPN supplied; where both are present and differ, the GIO keeps ESPN's and the group's provenance records that BSD said otherwise.

## 4. What was not verified

- The VALUES of BSD's `unavailable_players[].status` and `.reason`, so whether it can stand for an injury count.
- BSD's `/broadcasts` for a soccer game on the GIO's terms (territory).
- BSD's real rate limit (no headers came back; 21 calls were made).
- Worker egress to ESPN for soccer and hockey summaries (only a runner's bare read and the relay's `/espn-summary` proxy were measured; the route's own cached bare fetch is the Worker's own and is unmeasured for those sports).
- A live NHL game (state `live`): payload shape while in play, the cache TTL's effect, and `clock` fields.
- BSD coverage of EFL League One and League Two.
- The writer of the NHL-id-keyed archive rows (inferred from `src/game-do.js:470-484`, the payload with `home_score: facts.homeScore`).
- The writer of the ESPN-keyed rows is inferred to be the 10:00 cron; not traced to a line.
- Whether the 2026-10-10 BSD odds refusal reaches the GIO `market` block (an owner reading).

## 5. Decisions needed before Phase 2 (and nothing is pushed until they are made)

1. **Which identity extension: A, B or C.** A is recommended on the evidence (33 of 33, no schema change); it is read-time, which the 2026-07-15 recommendation did not admit. C is the admissible write-time shape and costs a migration.
2. **Whether the NHL slate should read past `scoreboard/now`** (`/v1/schedule/{date}`), which Workstream A's "a real NHL game" does not need but a GIO for last week's game does.
3. **(2026-12-16: the values were read, see section 12 of `docs/CC-CMD-2026-12-14-v2-gio-route.md`; the decision is still open.)** **Whether BSD's `unavailable_players` may fill `context.injuriesCount` for soccer** (ESPN's soccer summary has no injuries list, so the field is null today), or be served as a differently named field, or not at all. The handoff says fallback success is not field equivalence; BSD's list is availability for the match, ESPN's NHL/NBA list is injuries.

Every push to this repository's `main` that touches `src/**` deploys the Worker; Phases 2 to 4 each deploy. I will ask before each push.

## 6. Session record

HEAD progression, relay: `86d2c80` (the previous task's push, deploy and guards running when this was written) then this document and the BSD probe. Relay probe and this document: `a7d06e8`, `9e865a3` (the BSD probe, 11-row self-test, 6 mutations caught, one added after it survived). Lab: `179f689e`, `4e0f0d05`, `37abadd8` (the recon probe, 24-row self-test, 13 mutations each caught, two of them only after a row was added; `outbox/cc-session-2026-12-15-gio-source-recon-probe.md`). Client: `a866ee8` (`CONTRACTS.md` synced byte-identical to the relay copy at `86d2c80`; the relay's CONTRACTS identity check had failed on the push that moved the relay copy first, run 49601539717, and passed on re-dispatch, run 49603710986, after the client sync).
