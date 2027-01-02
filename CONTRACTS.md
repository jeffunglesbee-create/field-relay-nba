# CONTRACTS.md — Cross-System Data Contracts

> **This file must be identical in jubilant-bassoon AND field-relay-nba.**
> If you update one, update the other. Both CC sessions read their own
> repo's copy. A mismatch causes silent failures at system boundaries.

Last synced: 2027-01-02 (relay copy → client: `GET /v2/gio/player` is the record made from the stored player rows, `field.gio.player.v2`; straight copy); before that, 2027-01-01 (relay copy → client: the new section `GET /quality/player-rows — the state of the player rows`; straight copy); before that, 2026-12-31 (relay copy → client: `GET /v2/gio/player` is routed and `actorMemory[]` is filled; straight copy); before that, 2026-12-31 (relay copy → client: the new section `GET /nba/live/shots`; straight copy); before that, 2026-12-29 (relay copy → client: the new section `POST /archive/brief and POST /archive/score-by-id — what each takes`; straight copy); before that, 2026-12-29 (relay copy → client: the two write routes require `X-FIELD-Relay`, and the relay writes golf rows; straight copy); before that, 2026-12-28 (relay copy → client: the World Cup writer paragraph under the same section; straight copy); before that, 2026-12-27 (relay copy → client: the `GET /journalism/game/{eventId}` section, a finished game's recap is written once; straight copy); before that, 2026-12-26 (relay copy → client: the new section `Stored BSD match copies — replaced after full time` (relay-owned; straight copy); before that, 2026-12-26 (relay copy → client: the new section `POST /archive/drama — which row a source_id names` (written 2026-12-26, relay-owned; the client takes the section by a straight copy); before that, 2026-12-23 (relay copy → client: the `briefs.date` section gains one bullet on how the two preview (`pre_game`) writers date their rows (written 2026-12-23, relay-owned; the client has no `pre_game` reference in `src/legacy/field.js`; the client takes the bullet by a straight copy); before that, 2026-12-22 (relay copy → client: the `GET /journalism/game/{eventId}` entry gains the stored value's `isFinal` field (written 2026-12-22, additive, the client reads `brief` only at all four of its call sites; the client takes the section by a straight copy, which also brings the relay-only section `GET /nfl/live/plays` (written 2026-12-22, committed in `c2b8a5cec`, not in the client's copy before this sync)); before that, 2026-12-21: the new section `GET /bsd/events/{id}/metadata — a BSD football match's kit colours, fun facts and preview` (written 2026-12-21, relay-owned passthrough; the client and field-tonight read `jerseys.{home,away}.player` and `funfacts` from it; the client takes the section by a straight copy); before that, 2026-12-20 (relay copy → client: the new section "`briefs.date` — the day a game brief's row is filed under" (written 2026-12-20, relay-owned; the client does not write the column and reads it only through `GET /context/date/<day>`, and takes the section by a straight copy), and the three sentences that said a record's `date` is "the same `date` the briefs row carries" (the figure-window and live-checks sections and the `prompt_records` columns), which stay true only for a job that sends no `gameDay`; before that, 2026-12-19 (relay copy → client: the new section `GET /quality/live-checks — the live-brief check record` (written 2026-12-19, relay-owned; the client does not read it and takes the section by a straight copy); and, earlier the same day, the new section `GET /quality/prompt-records — the prompt record` (written 2026-12-19, relay-owned; the client does not read it and takes the section by a straight copy); and, 2026-12-18, the new section `GET /quality/figure-window — the figure-window record` (written 2026-12-18, relay-owned; the client does not read it and takes the section by a straight copy); and, earlier the same day, the new section `GET /archive/drama-missing — the sport filter`, which the client's copy took in its own commit, jubilant-bassoon `314413f4` (00:48Z), and, later the same day, that section's Consumers bullet, which said the client sends `?limit=20` with no `sport` and now says it sends the 20 labels of `DRAMA_BACKFILL_SPORTS` since jubilant-bassoon `ca75405e`; before that, 2026-12-12 (relay copy → client: `GET /v2/games?sport=cbb` gains `side.cbbd.adjusted` and `?sport=cfb` gains `side.cfbd.conference` and `side.cfbd.ratings`, the owner's "every field" order, written before the relay deploy that carries them; before that, 2026-12-08 (relay copy → client: the section `UserDO events` is replaced by `UserDO routes`, because the old section's event types, `/user/state` body and `/user/delete` were never in the source, and the new section `GET /fifa-rankings/{team}` documents the 404 the client matches by its exact body; before that, 2026-12-05 (relay copy → client: the new sections `GET /uefa/schedule/{slug}` and `BSD football league ids`, and the corrected Europa/Conference sentence under `BSD endgame-capture R2 key format`; before that, 2026-12-04 (relay copy → client, again later the same day: the integration note under `GET /v2/games?sport=cfb — the vendor's values on each side` said the consumer was NOT BUILT and named the live check `v2-cfbd-values`; it now says the consumer is built and live and names the check `cfbd-values`, the name in `scripts/cfb-live-verify.mjs`; before that, 2026-12-04, relay copy → client: the new section `GET /v2/games?sport=cfb — the vendor's values on each side` (`teamId` and `cfbd` on each cfb side, envelope `cfbd`), written the same day before the relay deploy that carries them; before that, 2026-12-04, relay copy → client: the new section `GET /journalism/tonight`, which documents the empty answer `{ brief: null, generatedAt: null }` that the client's `fetchPrerenderedJournalism()` now accepts as "no brief now"; before that, 2026-12-03, relay copy → client: the `supersededScheduledRowsExcluded` anomaly on `/bsd/tennis/draw`, in the tennis round-names section; the identity check went red on the relay push 9b57662 because only the relay copy had been edited; before that, 2026-12-02: relay copy → client, a second time the same day: the `GET /cbbd/<path>` section now says the route answers only the admin bearer (a 401 `cbbd-unauthorized` before anything else), splits the vendor's two 429s (600 s and 60 s) and records the vendor's Terms of Use as read; earlier the same day, relay copy → client: the whole file, after the identity check had been red since 2026-11-29. The client copy lacked four things, all relay-owned: `GET /nhl-stats/team/summary` (added 2026-11-30), `home_team_id` / `away_team_id` / `phase` on `/context/date` game rows (added 2026-11-29), and, new today, `GET /v2/games?sport=cbb` and `GET /cbbd/<path>`, plus the one line that said CBB was "unconfirmed" and now says confirmed; the client copy held no line the relay copy lacked besides that one; before that, 2026-11-07: the join cadence of the `bsd_event_id` section on `/context/date` game rows, corrected again: a pass that leaves rows unjoined holds its date 6 h, not 36 h, and the window is read today first; before that, 2026-10-29: the client reader of `bsd:ball` / `bsd:stats` and the shot placement `transformReference.sharedPitch`; before that, 2026-10-28, the `bsd:stats` and `bsd:ball` SSE events, and the `bsd_event_id` section on `/context/date` game rows, added 2026-10-27))))))))))

---

## EPL league-table line (relay-internal)

Producer: `buildFPLMatchEventsContext` in `src/context-assembler.js`, appended to
the existing `[FPL MATCH EVENTS]` block. Source: `bootstrap-static`'s `teams[]`,
already fetched by that builder — no extra request.

```
League table: Arsenal 1st on 3 points from 1 | Spurs 8th on 1 point from 1
League table: Coventry City 20th, no matches played yet | ...
```

**Why position and not a record.** Observed 2026-08-22: "Brentford leads Spurs
3-0 in the 58th minute … The game remains a 0-0-0 stalemate in league
standings." `0-0-0` is a won-drawn-lost record, which is the wrong season stat
for European football twice over — the table separates sides on points and goal
difference, and on an opening weekend every record is 0-0-0, so the line is
vacuous before it is contradictory. This line never emits a W-D-L triple.

**Ownership.** FPL owns league position, points and matches played for EPL, as
it already owns bonus and BPS. ESPN keeps the scoreline, status, venue,
broadcast and `keyEvents` minutes.

---

## GET /nhl-stats/team/summary (relay passthrough to api.nhle.com)

Producer: the `/nhl-stats/*` route in `src/index.js` (`NHL_STATS_ALLOWED_PREFIXES`), a byte-for-byte passthrough of
`https://api.nhle.com/stats/rest/en/team/summary`. Consumer: field-tonight, Scout's Gate C (a stat anomaly). Added 2026-11-30
(`docs/CC-CMD-2026-11-30-nhl-team-summary-route.md`); the consumer's copy of this shape must be synced if it changes.

Request the consumer sends: `?limit=-1&cayenneExp=seasonId=<YYYYYYYY> and gameTypeId=2` (regular season; `seasonId` is the two years run
together, `20262027`).

```
{ "data": [ { "teamFullName": "Vegas Golden Knights", "teamId": 54, "seasonId": 20262027, "gamesPlayed": 28,
              "powerPlayPct": 0.29213, "penaltyKillPct": 0.8..., "faceoffWinPct": 0.5..., "pointPct": 0.66071, ... } ], "total": 32 }
```

**THE PERCENTAGES ARE FRACTIONS (0..1), not percents.** `0.292` is 29.2%. A consumer that compares them with a percent-valued league
average is wrong by a factor of 100. Measured 2026-11-30 (a runner, direct to the vendor): 32 rows, `powerPlayPct 0.29213` for Vegas.
Not served: possession (`/team/shotshares` answered 500) and `/team/powerplay`, `/team/penaltykill` (nothing `/team/summary` lacks).
A 200 with zero rows is a real answer and a different one from a failure; the relay states which in `X-NhlStats-State`.
Cache: 1800 s (a team aggregate changes once per game).

---

## GET /nhl/v1/{skater,goalie}-stats-leaders/{season}/{gameType} (relay passthrough to api-web.nhle.com)

Producer: the `/nhl/*` route in `src/index.js` (`NHL_ALLOWED_PREFIXES`), proxying `https://api-web.nhle.com`.
Added 2026-12-06 (`docs/CC-CMD-2026-12-04-nhl-leaders-allowlist.md`, Task 3, after `jubilant-bassoon` derived the season).

- Skater: `/nhl/v1/skater-stats-leaders/{YYYYYYYY}/{2|3}?categories=points,goals,assists&limit=10`
- Goalie: `/nhl/v1/goalie-stats-leaders/{YYYYYYYY}/{2|3}?categories=wins,goalsAgainstAverage,savePctg&limit=10`
- `gameType=3` (playoffs) returns `200` with empty category arrays (`[]`) until playoffs start.
- Cache: `900 s` (`NHL_CACHE_TTL_LEADERS`, matching the client's 15-minute cache).

---

## bracket:updated (WebSocket)

Producer: BracketDO (`src/bracket-do.js`)
Consumer: jubilant-bassoon `_handleMessage` in BracketDO WebSocket client

```
{
  type:        "bracket:updated"
  isLive:      boolean          // true = provisional (live goal), false = canonical (game final)
  delta: {
    significant: boolean        // any team shifted ≥ 5pp
    maxChampShift: number       // largest abs champDelta in pp
    shifts: [{
      name:        string       // canonical team name ("England")
      team:        string       // alias = name (client reads this)
      fifaCode:    string       // "ENG"
      group:       string       // "Group L"
      champBefore: number       // pp (e.g. 3.7)
      champAfter:  number       // pp (e.g. 4.2)
      champDelta:  number       // pp (e.g. 0.5) — relay canonical
      pChampDelta: number       // 0-1 scale (e.g. 0.005) — client alias
      advBefore:   number       // pp
      advAfter:    number       // pp
      advDelta:    number       // pp
    }]
    narrativeSeeds: string[]    // human-readable, for journalism queue
    triggerGame: object|null    // the game that triggered this recomputation
  }
  sourceGroup: string           // group of the scoring game (for CASCADE filtering)
  trigger:     string           // "USA 2-1 Paraguay (67')"
  ts:          number           // Date.now()
}
```

Client rules:
- CASCADE filters `delta.shifts` to `s.group !== sourceGroup`
- CASCADE threshold: `Math.abs(s.pChampDelta) >= 0.005`
- Re-render bracket tab on ANY bracket:updated (isLive or not)
- isLive=true → show CASCADE narrative; isLive=false → skip CASCADE

---

## AmbientDO SSE events (/live/ambient)

Producer: AmbientDO (`src/ambient-do.js`)
Consumer: jubilant-bassoon `AmbientEventSource` (~line 26124)

### Event: score
```
{
  gameId:      string    // "mlb_2026-06-21_nyymets_balorioles"
  sport:       string    // "MLB", "NBA", "wc26", etc.
  home:        string    // "New York Mets"
  away:        string    // "Baltimore Orioles"
  homeScore:   number
  awayScore:   number
  period:      string    // "5th", "Q3", "2H"
  periodLabel: string    // "5th Inning", "3rd Quarter"
  clock:       string    // "2:34" or ""
  state:       string    // "live" or "in"
}
```

### Event: lead_change
```
{
  gameId:    string
  sport:     string
  home:      string
  away:      string
  prevLeader: string     // team name
  newLeader:  string     // team name
  scoreline:  string     // "NYM 4-3 BAL"
}
```

### Event: final
```
{
  gameId:    string
  sport:     string
  home:      string
  away:      string
  homeScore: number
  awayScore: number
  winner:    string     // team name or "draw"
}
```

### Event: wp_update
```
{
  gameId:      string
  sport:       string
  home:        string
  away:        string
  homeWP:      number    // 0-1
  awayWP:      number    // 0-1
  drawWP:      number    // 0-1 (soccer only)
  wpDelta:     number    // signed, home perspective
  peakCollapse: number   // how far WP fell from peak
  urgency:     number    // composite urgency score
  confidence:  number    // model confidence
  ts:          number
}
```

### Event: all_final
```
{
  count: number    // total games that went final
  date:  string    // ISO date
}
```

### Event: connected
```
{
  liveGames: [{
    gameId, sport, home, away, homeScore, awayScore,
    period, clock, state
  }]
}
```

### Event: bsd:stats
Producer: `_bsdOnFrame` in `src/ambient-do.js`, from a BSD WebSocket `event` frame. Fields are the
vendor's own, forwarded unchanged (Rule 47, Rule 60). Consumer: jubilant-bassoon `_bsdOnSSEFrame`,
which reads `data.shotmap` (an array) and nothing else; there is no `shots` key. It ignores a frame whose `id`
is not the match it activated: AmbientDO fans every subscribed match out to every client.
```
{
  type:     "bsd:stats"
  id:       string       // String(frame.event_id)
  time:     object       // frame.time whole: minute, second, display, period, injury_time,
                         //   period_started_at_uts, status, kickoff_at
  score:    { home: number, away: number }
  stats:    { home: {...}, away: {...} }   // nested per side; the key count DIFFERS BY MATCH (43 per
                         //   side on event 602466; 36 to 39 on two DFB Pokal matches); throw_ins,
                         //   free_kicks, goal_kicks, corner_kicks, fouls are CUMULATIVE counts where present
  shotmap:  array | null // null = nothing new, on most frames: none of 170 recorded WebSocket event frames
                         //   carries the key. An ARRAY is the vendor's REST /stats/ shotmap, unchanged, handed
                         //   over ONCE per poll (and again after a (re)subscribe); [] means no shots yet.
                         //   Records are the shotmap shape below (pos{x,y,z}, home, xg, ...).
  momentum: null         // as shotmap
}
```
- **No top-level `minute` or `period`.** Until 2026-10-28 the payload read `frame.minute` and
  `frame.period`, which an event frame does not have; both reached every client absent.
- `time.period`, over the 107 recorded event frames (3 matches, 2026-10-28): a string on 66 (`"1T"` 32,
  `"2T"` 33, `"HT"` 1) with `second` and `display` null; the number `1` or `2` on 40 (20 each), with a real
  `second` and `display`; the number `31` on 1, with `second` null. A reader must accept both types.
- **Where a live match's shots come from (2026-10-29).** The WebSocket never carries them, so AmbientDO polls the REST
  `GET /api/v2/events/{id}/stats/` once a minute for each match somebody activated whose WebSocket is still streaming
  (a frame in the last 180 s), and puts the vendor's `shotmap` array into the next `bsd:stats`. Nothing about BSD's
  allowance can be read (no rate-limit header of any name on 6 calls; the vendor's pages say none, 7,500 and 100 a
  day: `outbox/bsd-request-budget-latest.json`), so the poll stops itself: a hard cap of **600 calls per UTC day**
  (the owner's number), counted and stored BEFORE each request and reset at 00:00Z; the first 429, 401, 402 or 403
  stops it for the rest of the day; one Analytics Engine datapoint per attempt (index `bsd-stats-poll`).
  `GET /ambient/state` reports `bsdPoll`: `{cap, intervalMs, freshMs, day, calls, stopped, capReachedAt, last,
  timerArmed, shotmapsCached[]}`. **Verified live** on event 7314 (Brasileirão, 2026-10-29): a bsd:stats carried a
  26-shot array through the deployed relay (`outbox/bsd-fanout-live-verify-latest.json` at `d78d51dd`, run 40976350727). Anyone can
  POST `/ambient/bsd/subscribe` for a live tracked match, so an anonymous caller can spend the cap: the cap is the bound.
- **Placing a shotmap record on the ball's pitch** (client, `_bsdShotPoint`). A record is `pos{x,y,z}`, `home`,
  `xg`: no top-level `x`, `y` or `team`. `pos` is target-goal-relative per team; the ball is on ONE shared pitch
  (home attacks x = 100). `/bsd/contract` `transformReference.sharedPitch`: home `x = 100 - x; y = 100 - y`,
  away `x = x; y = y`. NOT `mirrorAway`, which is the other orientation (home raw, home attacks x = 0). Measured
  2026-10-29 by joining each goal's incident sequence `pos` to its shotmap `pos`: 121 of 126 goals (2 own goals
  excluded), 38 finished websocket_plus matches, home 69 of 69 exact, away 51 of 52 exact and the 52nd 0.5 off
  (`outbox/bsd-shared-pitch-fit-latest.json`, `scripts/bsd-shared-pitch-fit.mjs`). A record with no numeric `pos`
  or no boolean `home` is not drawn.
- Evidence and limit (as of 2026-10-28): `scripts/check-bsd-ws-fanout.mjs` replays those 107 frames through
  the real function. They are THREE matches (events 602466 Categoría Primera A, 602352 and 602347 DFB Pokal);
  every other league is unmeasured.

### Event: bsd:ball
Producer: `_bsdOnFrame`, from a BSD WebSocket `livedata` frame. Same rules as above.
```
{
  type:       "bsd:ball"
  id:         string       // String(frame.event_id)
  uts:        number       // epoch SECONDS (1793153961 = 2026-10-28T02:19:21Z)
  coords:     { x, y } | null  // the NEWEST point of frame.coordinates (index 0), or null when the
                           //   window is empty. x and y are integers (x 5 to 95, y 0 to 100 observed).
  situation:  string       // attack safe dangerous possession freekick shotofftarget throwin
                           //   substitution corner goal_kick card temporary_interruption gameon (seen)
  side:       "home" | "away" | null   // null on the dead-time markers temporary_interruption and gameon (3 of 3 seen)
  time:       object       // the minute the incident is STAMPED with, from the match clock it carries:
                           //   minute, second, display, period, injury_time, period_started_at_uts
  commentary: string
}
```
- **`frame.coordinates` is a sliding window, newest first.** Up to four `{x, y}` points. In 216 of 233
  consecutive multi-point pairs (four matches) the next frame is the previous one with new points PREPENDED; in 0
  it is appended, 17 are gaps. Until 2026-10-28 the relay took the LAST element, which is the OLDEST point.
  Elements carry `x` and `y` and nothing else (1014 of 1014): no player or team identifier. They are positions at
  incidents, not a continuous track.
- **Coverage varies by match, not by flag.** Event 602466 (Categoría Primera A) had both `live_websocket` and
  `websocket_plus` true and an empty window on 14 of 14 frames; its `time.second` was 0 on all 14. Events 602352
  and 602347 (DFB Pokal) and 210143 (Serie A) carried one to four points on 306 of 378 frames, with a real
  `time.second`. Window lengths over 392 frames of four matches: 4 on 236, 1 on 70, 0 on 86.
- **Frame of reference.** One shared pitch: the home side defends x=0 and attacks toward x=100 (home goal kicks at
  x=5, away goal kicks at x=95, away shots at x=10 to 20; first half, four matches). **Second half: measured in ONE
  match** (event 602352): a home goal at x=93, away shots at x=11 to 19, a home goal kick at x=5, so BSD does not
  flip the frame at half time there. One second half is thin evidence; a reader should not assume it for another.
- **Which matches stream.** `/bsd/events/live` rows carry `live_websocket` AND `websocket_plus`. A row with
  `live_websocket: false` delivered no frame to the relay in 150 s (event 601989, Veikkausliiga).
- **Client reader (VERIFIED on the deployed page 2026-10-29, jubilant-bassoon `bsd-pitch-probe.yml`).**
  `_bsdOnSSEFrame` reads `data.coords` (`{x, y}`), keeps the previous point on a frame whose `coords` is null
  (72 of 378 recorded frames), drops a point older than 30 s (273 gaps between point-carrying frames, 4 captures,
  3 matches: median 5 s, p90 17 s, p95 26 s, max 112 s; 263 of 273 within 30 s), and ignores a frame whose `id`
  is not its active match. Age is taken at receipt on the device's monotonic clock, not against `uts`. The probe
  feeds the page's own EventSource this payload (the served `frameShapes.livedata.example` verbatim) and reads
  the SVG back; it proves the reader, not a live match. Owned by
  `docs/CC-CMD-2026-10-28-bsd-pitch-renderer-fields.md`.
- **Where the client draws it.** The pitch lines are a rectangle inset 5% from the canvas on every side, and the ball
  and the shots are mapped INTO that rectangle: `cx = W * (0.05 + 0.9 * x / 100)`, `cy = H * (0.05 + 0.9 * (100 - y) / 100)`
  (y inverted for the screen). `/bsd/contract` `toScreenSVG` describes a pitch that fills its canvas; apply it to the
  rectangle, not to the canvas. Until 2026-10-29 the ball and shots were mapped to the whole canvas, 5% outside the drawn
  goal line (`docs/CC-CMD-2026-10-29-bsd-pitch-inset.md`).
- **Incident types seen** (`situation`, 392 frames): safe, attack, dangerous, possession, freekick, shotontarget,
  throwin, shotofftarget, goal_kick, goalkeeper_saved, substitution, goal, card, corner, temporary_interruption,
  gameon, possible_event. Restarts (`freekick`, `throwin`, `goal_kick`, `corner`) and the dead-time markers
  (`temporary_interruption`, `gameon`) are typed events with a second-grain clock where `time.second` is real.
- Evidence and limit (as of 2026-10-28): `scripts/check-bsd-ws-fanout.mjs` replays the 392 recorded livedata frames
  of four matches (and 170 event frames), plus 18 synthetic cases, through the real function.
  `scripts/bsd-contract-verify.mjs --source-notes` reads the served notes where they are written.

Client rules:
- Score/lead_change → write to espnScores + _sseScoreTs buffer
- wp_update → write to espnScores._liveOddsWP + dispatch field:wp_update
- Coalesced render via _sseRenderTimer (200ms for score, 80ms for WP)
- _sseScoreTs stores {type, ts, data?} objects (migrated June 21)
- Pulse Chip reads _sseScoreTs for 5-min window events

---

## _sseScoreTs event buffer

Producer: AmbientEventSource handlers in jubilant-bassoon
Consumer: getPulseChip(), _getVelocity()

```
Map<gameId: string, Array<{
  type:  "score" | "lead_change" | "wp_update"
  ts:    number     // Date.now()
  data?: object     // wp_update includes {homeWP, awayWP, wpDelta}
}>>
```

Max 20 entries per game. Pruned on read (8-min window for velocity,
5-min window for Pulse Chip).

---

## Pulse Chip signal priority

Producer: getPulseChip(gameId, espnGame) in jubilant-bassoon
Consumer: game card template

Priority order (first match wins):
1. ⚡ Lead changes (≥2 in 5 min)
2. 🔥 Scoring run (≥3 scores in 5 min)
3. 📊 Odds velocity (wp_update totalDelta ≥ 0.08)
4. ⚾ MLB situation (2 out, runners on, margin ≤ 2)

Returns: `{icon: string, text: string}` or `null`
Renders only when `espnGame.state === 'in'`

---

## Game table odds columns

Producer: odds-backfill.js sync step + relay live capture
Consumer: jubilant-bassoon buildOddsStory()

**`_kickoff` — whether the blob may call itself a closing line.**
`closing_odds` means the last price before kickoff, and MEASURED 2026-09-14 no
writer had ever enforced it: 91 of 877 askable rows were captured at or after
kickoff, one by 64 days. All three writers now stamp `_kickoff` from one shared
rule (`src/odds-kickoff.js`), comparing instants rather than text — `start_time`
arrives as both `2026-07-25T20:05Z` and `2026-06-06T23:00:00+00:00`, and as
strings `'Z'` sorts above `':'`.

- `verified: true` — the capture provably precedes kickoff.
- `verified: false, late_minutes: n` — captured n minutes after kickoff. An
  in-play price, not a close. `closing_odds_capture` no longer writes one:
  since 2026-10-22 it buys up to 10 minutes BEFORE kickoff and refuses a line
  this mark calls late (relay `docs/CC-CMD-2026-10-22-closing-capture-before-
  kickoff.md`). Its lines are `verified: true`; it was late by construction
  before, firing on the pre-to-live transition.
- `verified: false, late_minutes: null` — kickoff unknown or unreadable.
  Unverified, NOT on time (Rule 99).
- **`_kickoff` absent entirely** — written before 2026-09-14, when nothing
  checked. That is every row in the archive as of that date, and it is the
  honest answer for all of them. A consumer must not read absence as verified.
- **The same mark on `opening_odds`** (2026-10-29). The CI backfill writes one snapshot into BOTH columns, so a finite
  `late_minutes` on the OPENING blob means the "opening" was captured during the game; it is not an opening price. Priced
  openings carrying it, 2026-09-16 to 2026-10-29: CFB 116 of 183, NHL 97 of 202, NBA 15 of 69, NFL 4 of 33. A consumer that
  says "opened" must not print one. The test is a finite `late_minutes`, NOT `verified: false`, which is also written for a
  kickoff nobody could read (an unreadable kickoff is unknown, not late). Relay: `knownLateOpening` in
  `src/odds-consumer-rules.js` (debrief line, backfill prompt, slate annotation, odds story, `lineMovement`). Client:
  `_openingCapturedLate` in `src/debrief/index.ts` (`buildOddsStory`, `buildOddsMovement`).

Consumers may treat an unverified closing line as they choose; the relay states
the fact and does not decide (Rule 60, ADR-002 pull-only).

```
opening_odds: JSON string
closing_odds: JSON string

{
  source:      string    // "draftkings", "odds-api-historical", etc.
  captured_at: string    // ISO timestamp
  _kickoff: {            // added 2026-09-14 — see below. ABSENT on every row
    at:           string|null   // written before 2026-09-14.
    verified:     boolean
    late_minutes: number|null
  }
  moneyline: {
    home: number         // American format (-150, +130)
    away: number
    draw?: number        // soccer only
  }
  spread?: {
    home: number         // the handicap, e.g. +1.5 / -1.5
    away: number
    homePrice?: number   // American format. OMITTED, never null, when the book
    awayPrice?: number   // serves no price — absent and captured must differ.
  }
  total?: {
    over: number
    under: number
  }
}
```

Note: historical backfill writes the SAME data to both columns
(one snapshot serves as both opening and closing for completed games).
Live capture (future) will write opening on first sight, closing at
game start.

Note on `spread`: **the point does not say who is favoured — the price does.**
Measured 2026-08-26 through the relay's `/odds` proxy (field-relay-nba
`scripts/odds-spread-shape-probe.mjs`, artifact
`outbox/odds-spread-shape-20260826T002201Z.json`), DraftKings MLB:

```
Red Sox @ Marlins   home +1.5 at -371   home is the FAVOURITE
Brewers @ Mets      home +1.5 at  +101  home is the UNDERDOG
```

Any client code inferring a favourite from the sign of `spread.home` alone is
wrong on the first of those. `homePrice` / `awayPrice` were added by
field-relay-nba CC-CMD-2026-08-25-spread-price-capture and are additive: `home`
and `away` keep their exact meaning and position, so `buildOddsStory()` and
every other existing reader is unaffected.

Rows written before that deploy carry no price keys. Absent is not zero and not
even money — it is "not captured", and the three states must stay distinct.

---

## POST /archive/brief and POST /archive/score-by-id — what each takes (relay-owned, written 2026-12-29)

**`POST /archive/score-by-id`** requires the header `X-FIELD-Relay` (the relay secret) and answers `401` without it.
Callers: `scripts/score-fill.mjs` and `scripts/d1-write-provenance-verify.mjs`.

**`POST /archive/brief`** takes two kinds of caller.

| | with `X-FIELD-Relay` (the relay's own writers) | without it (the app) |
|---|---|---|
| an id that already has a row | replaces `brief_text`, `word_count` and `source`, and the score when one is sent or computed | changes nothing: `200 {"ok": true, "stored": false, "scored": false}`, and no model is asked |
| `source` | as sent (`client` when absent) | always `client` |
| `quality_score` | as sent, or computed by the relay when absent | computed by the relay; a value sent is not taken |
| `brief_type` and `id` | any | the app's forms only (below), otherwise `401` |

The app's forms (`src/app-brief.js`):

- `<kind>_<date>_<game_id, else "all">` for `compound`, `series_preview`, `game_ondemand`, `slate`, `mlb_game`, `wnba_game`,
  `stakes`, `epl_match`, `wc_tab` and `night_owl`. `compound`, `slate` and `wc_tab` send no `game_id`.
- `<kind>_<game_id, else sport, else "unknown">_<date>_<milliseconds>` for `series_preview` and `stakes_brief`.

`date` is `YYYY-MM-DD`. A kind the app starts writing needs an entry in `src/app-brief.js` before the relay stores it.

**For readers.** An app row holds the first version posted under its id. The read routes show rows with `source = 'client'`
as before. The relay's writers do not quote them to a model, and such a row does not count as the relay's own recap or
series preview.

## briefs.sport — POST /archive/brief and the queue consumer

**The relay owns this column (Rule 60).** Callers may send any string; the relay
canonicalises it at the boundary with `canonicalizeBriefSport` (src/index.js).
Client code must NOT normalise before sending, and must not be relied on to.

**The authority is the games tables**, not this document: 28 distinct labels
across `regular_season_games` and `postseason_games`, measured 2026-09-09 by
`scripts/brief-sport-authority-census.mjs`. A brief whose `sport` matches no
games-table label is unreachable by every sport-filtered read, including
`/archive/query?sport=`.

Two of the 28 are **lowercase and correct** — `golf` and `wnba`. The games tables
carry those exact forms. A "fix the lowercase values" pass breaks working joins;
this is CC-CMD-2026-08-20's central warning.

### `game.league` is a CAPTION, not a label — and it means two different things

jubilant-bassoon passes `game.league` as `sport` at
`src/legacy/field.js:31075` (`epl_match`) and `:41603` (`night_owl`). Both call
sites carry a comment saying `league` "carries the competition's real declared
label (the relay sets it from its LEAGUES table)". That is true **only for
relay-sourced soccer**, where the deploy's "Soccer league label contract check"
asserts it.

It is false for the client's own hardcoded fixture tables, where `league` is a
display caption:

```
src/legacy/field.js:9461   league: 'CFL – 2026 Season · ' + (round.name || '')
src/legacy/field.js:9326   league: "WNBA – 2026 Season"
```

So the non-conforming set was never a fixed list of variants — it is whatever
`game.league` happens to hold. Measured accumulation, all four from these
producers:

| value | rows | producer |
|---|---|---|
| `MLS Soccer` | 7 | client `game.league` (section label, field.js:9206) |
| `CFL – 2026 Season · Week 14` | 2 | client `game.league` (caption, field.js:9461) |
| `PGA TOUR` | 2 | relay, golf per-round enqueue (index.js ~8540) |
| `wc` | 1 | relay, BracketDO (bracket-do.js ~409) |

Counted 2026-08-24: 2 rows. 2026-08-31: 7. 2026-09-07: 10. 2026-09-09: 12.

**The client was deliberately NOT changed.** The relay owns the contract and now
enforces it; a client-side normalisation would be the band-aid Rule 64 names.
Both relay producers were fixed at source anyway, so the canonicaliser is their
safety net rather than their mechanism.

`scripts/check-sport-canonicaliser.mjs` guards both halves: the static mappings
in the deploy gate, and `--live` in the verify job asserting the declared set
still covers what the games tables hold.

## /d1/execute endpoint

Producer: GitHub Actions scripts (odds-backfill.js)
Consumer: field-relay-nba relay worker

```
POST /d1/execute
Headers: X-FIELD-Relay: <RELAY_SHARED_SECRET redacted 2026-12-29 — see field-relay-nba docs/CC-CMD-2026-10-18-redact-shared-secret-prose.md>
Body: { sql: string, params?: any[] }

Response: { success: boolean, results: any[], meta: object }

Table allowlist: odds_history, odds_backfill_progress,
  regular_season_games, postseason_games
```

SELECT uses .all(), mutations use .run().

---

## O(1) Newspaper bundle (planned)

Producer: relay GET /analytics/newspaper/{date}
Consumer: jubilant-bassoon fetchNewspaper()

```
{
  date:           string     // "2026-06-21"
  generated_at:   string     // ISO timestamp
  morning_report: string     // prose, v4 voice
  truth_is: {
    type:     string          // "upset", "streak", "stat"
    headline: string
    brief:    string
  } | null
  night_stars: {
    stars:      number        // 1-5
    starScore:  number
    totalGames: number
    degraded:   boolean
  } | null
  pick: {
    game_id: string
    sport:   string
    home:    string
    away:    string
    brief:   string
  } | null
  preview:       string | null
  streak_board: {
    hot:  [{ team, sport, streak }]
    cold: [{ team, sport, streak }]
  } | null
  completed_games: [{
    id:              string
    sport:           string
    home:            string
    away:            string
    homeScore:       number
    awayScore:       number
    wentToOT:        boolean
    wasUpset:        boolean
    isSeriesClinch:  boolean
    isElimination:   boolean
    finalTimestamp:   number
  }] | null
  sport_of_week:    object | null   // Monday only — {winner, dramaTotal, gamesPlayed, runnerUp, runnerUpDrama, summary, allSports}
  composite_brief:  string | null   // Monday only — AI prose blending best briefs across sports
  contradiction:    string | null   // Monday only — one-sentence acknowledgment of weekly narrative flip (null if none)
  broken_record:    object | null   // Monday only — {records: [{team, phrase, occurrences, dates}], lookback_days: 14}
}
```

Client rules:
- null sections → hide (no placeholder)
- What Changed filters completed_games against localStorage field_last_visit
- Shows in PREVIEW and LATE Circadian modes, minimized in PRIME

---

## drama_arc (D1 column + POST /archive/drama-arc)

Producers: jubilant-bassoon (client computes via buildDramaArc / live drama tracker) and the relay's runner
(`scripts/drama-backfill.mjs`)
Consumer: relay POST /archive/drama and /archive/drama-by-id → stores in the games tables' drama_arc (TEXT)
Read back via: GET /archive/game → game.drama_arc_parsed; GET /context/date → games[].drama_arc

Stored and served as ONE shape (2026-12-26): the list of scores, oldest first.

```
[44, 61, 70]          // whole numbers, 0-100
```

POST body: `{ source_id: string, drama_peak: number, drama_arc: array | object | string }`
- a list is stored as it is (the runner)
- an object is stored as the list of its `samples[].s` (the client posts `{peak, peakPeriod, ..., samples: [{s, p}]}`);
  its other fields are not stored
- an object with no whole-number samples is refused with 400 and nothing is written, peak included
- the same holds for a JSON string of any of these

---

## POST /archive/drama — which row a source_id names

Written 2026-12-26, relay-owned. Body: `{ source_id, drama_peak, drama_arc }`. The route the section above calls `/archive/drama-arc` is this one.

`source_id` names a row by the row's own `id`, or by its ESPN event id (digits, with or without `espn:`). Both are matched exactly; no part of an id matches. A schedule position such as `g3` names no row.

| Answer | Meaning |
|---|---|
| 200 `{ok:true, id, table, drama_peak}` | written |
| 200 `{ok:true, skipped:true, reason:"already_scored", id, table}` | the row holds a value and keeps it |
| 200 `{ok:false, error:"no_row", source_id}` | no row is named by it |
| 200 `{ok:false, error:"ambiguous", source_id, rows}` | two games are held under the event id; nothing written |
| 500 `{ok:false, error, source_id}` | the lookup or the write failed |

Producer: jubilant-bassoon (the final save, the backfill, golf). It does not read the answer. It sends the row id from `/archive/drama-missing`, a `golf_` id, or `game._id`; a `game._id` that is a schedule position is answered `no_row`.

---

## UserDO routes — POST /user/init, GET /user/state, POST /user/event (relay serves; corrected 2026-12-08)

Producer: jubilant-bassoon `src/legacy/field.js`: `_userDoRelay(path, method, body)` sends `/user/init` and every `/user/event`, and
`fetchUserState()` is the one read of `/user/state`. Relay: `src/index.js` hands every `/user/*` request to the per-user Durable Object `USER_DO`
(keyed by the userId), and `src/user-do.js` (`UserDO.fetch`, `_handleInit`, `_handleState`, `_handleEvent`) answers. The userId is an opaque
client-generated id kept in localStorage as `field_user_id`; no PII is stored. Writes are fire-and-forget from the client; nothing here is pushed to it.

```
every route takes ?userId={id}
  400  { ok: false, error: "missing userId" }            no userId, or one shorter than 8 characters (checked in index.js, and again in the DO)
  503  { ok: false, error: "USER_DO not configured" }    the binding is absent
  404  { ok: false, error: "not found" }                 any other path or method at the DO (there is no /user/delete)
  500  { ok: false, error: <String(err)> }

POST /user/init
  200  { ok: true, created: true,  syncToken }                                          the first call for this userId
  200  { ok: true, created: false, syncToken, stateSize: { watchHistory, missedPeaks } }

GET /user/state
  200  { ok: true, syncToken,
         watchHistory:          [{ gameId, sport, ts }],                      // the last 50
         seriesLedger:          { <seriesKey>: [{ gameId, sport, ts }] },
         dramaticMomentsMissed: [{ gameId, sport, peakDrama, ts }],
         picks:                 { totalMade, totalCorrect, accuracyRate },    // accuracyRate: rounded to 3 places, null while totalMade is 0
         updatedAt }
  404  { ok: false, error: "not initialized" }       this userId has no state yet: the normal answer of every first visit

POST /user/event   body { type, ...payload }          every 400 and 404 below is { ok: false, error }
  "watch_open"     { gameId, sport }                    200 { ok: true, watchHistoryLen }
  "series_game"    { seriesKey, gameId, sport }         200 { ok: true, seriesGames }     400 "missing seriesKey"
  "peak_missed"    { gameId, sport, peakDrama }         200 { ok: true, missedCount }
  "pick_made"      { gameId, sport, predictedWinner }   200 { ok: true, totalMade }       400 "missing gameId or predictedWinner"
  "pick_resolved"  { gameId, wasCorrect }               200 { ok: true, totalCorrect, resolvedProbability?, probabilitySource?, probabilityLabel? }
                                                        400 "missing gameId"              404 "pick not found or already resolved"
  no type, or a body that is not JSON                   400 "missing event type"
  any other type                                        400 "unknown event type: <type>"
```

- `pick_resolved` also accepts `revealedProbability` and `probabilitySource`; the client sends neither. Without them the DO resolves the win
  probability itself (`src/wp-resolver.js`) for a pick that carries a sport and a `predictedWinner`, and the three optional fields come back only
  when it found one.
- `fetchUserState()` keeps the 200 body as `window._userState`; `buildPickEmStatsSection` reads `picks.totalMade`, `picks.totalCorrect` and
  `picks.accuracyRate` from it, and `fetchUserState()` itself reads `dramaticMomentsMissed` (recap hydration) and `watchHistory` (the sport-affinity
  tally). It answers a 404 as "no state yet" only when
  the body is exactly `ok === false` and `error === "not initialized"`; a 404 with any other body is recorded as `user:fetch-state`. That string is
  therefore part of this contract (client commit `8a819da9`, smoke A751).
- **Verified (Rule 73).** The 404 for a never-initialised userId was observed live on 2026-12-06: `404 {"ok":false,"error":"not initialized"}` with
  `x-field-source: do:USER_DO`, by a runner's page probe (jubilant-bassoon `layer-suites-probe` run 47712706148, 9 of 9 fresh-browser page loads;
  `outbox/layer3-attribution-probe-2026-12-06-47712706148-1.json`). Every other answer above is read from `src/user-do.js` and `src/index.js` at
  relay HEAD `f205b1f64` on 2026-12-08 and was not requested live in this edit (the sandbox cannot reach the relay host).
- **Correction, 2026-12-08.** The section that stood here, `UserDO events` (written with this file on 2026-06-21, commit `7c270367b`), listed the
  event types `watch`, `game_pinned` and `game_unpinned`, a `/user/state` body with `meta` and `pinnedGames`, and a route `/user/delete`. `git log -S`
  over `src/` in the relay's full history (8,229 commits, not shallow, read 2026-12-08) finds none of `game_pinned`, `game_unpinned`, `pinnedGames`,
  `user/delete` or `deleteAll` at any commit, and a grep of the client's `src/legacy/field.js` finds none of them either; the client sends the five
  types above. They are removed, not renamed.

---

## GET /fifa-rankings/{team} — a national team's FIFA men's world ranking (relay serves; written 2026-12-08)

Producer: field-relay-nba `src/index.js` (`pathname.startsWith('/fifa-rankings/')`). The whole table comes from KV (`FIELD_JOURNALISM`, key
`field:fifa-rankings:men`); when it is absent the route fetches it once from Parse.bot (secret `PARSEBOT_FIFA_KEY`) and writes it back for
`FIFA_RANKINGS_KV_TTL_SECS`. Pull only. Consumer: jubilant-bassoon `fetchTeamRank(teamName)` in `src/legacy/field.js` (and `getCachedTeamRank`, which
calls it); the route's own comment names the soccer upset bonus in `dramaScoreLive` as the use. It caches an answer for 7 days (`FIFA_RANK_TTL`).

```
{team}  the name, percent-encoded. `resolveTeamName` runs first, then three FIFA spellings (cape verde → cabo verde, south korea → korea republic,
        ivory coast → côte d'ivoire), and the result is matched case-insensitively against the table's en-GB name.
200  { ok: true, rank: <number>, points: <number>, team: <FIFA's name>, source: "kv" | "live" }
404  { ok: false, error: "team not found in rankings", source, tableSize }
       the answer for EVERY club team: the table holds national teams only (tableSize 211 on 2026-12-06)
400  { ok: false, error: "team name required" }
502  { ok: false, error: "upstream <status>", upstreamBody }       Parse.bot refused and there is no KV copy
503  { ok: false, error: "PARSEBOT_FIFA_KEY not configured" }     X-RELAY-Error: fifa-rankings-no-key
500  { ok: false, error: <message> }
```

- `fetchTeamRank` returns `rank` when `ok` is true. It answers a 404 as a definitive "no rank" (cached the full 7 days) only when the body is
  exactly `ok === false` and `error === "team not found in rankings"`; a 404 with any other body (for example `/context`'s `Context endpoint not
  found`) is a recorded failure and is not cached. That string is therefore part of this contract (client commit `3ce42c40`, smoke A750). The
  client asks for the board's soccer teams, club teams included, so each club costs a browser one 404 a week.
- **Verified (Rule 73).** The 404 was observed live on 2026-12-06 for 20 distinct clubs (Arsenal, Juventus, Marseille and 17 more): body
  `{"ok":false,"error":"team not found in rankings","source":"kv","tableSize":211}`, `content-type: application/json`,
  `x-field-source: api.parse.bot + kv:FIELD_JOURNALISM`, by the same runner page probe (run 47712706148, 9 of 9 page loads). Both answers were
  read again on 2026-12-08 at about 16:10Z through the handoff tool's self-fetch (`probe_relay_route`, which returns status, content type and body, no
  headers): `/fifa-rankings/Argentina` answered 200 with `{"ok":true,"rank":2,"points":1970.37,"team":"Argentina","source":"kv"}` and
  `/fifa-rankings/Arsenal` answered 404 with the body above. `source: "live"` and the 400, 500, 502 and 503 answers are read from the source at
  relay HEAD `f205b1f64` and were not requested live. To read the 200 from a runner:
  `curl -s https://field-relay-nba.jeffunglesbee.workers.dev/fifa-rankings/Argentina | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(d.ok===true && typeof d.rank==="number" && typeof d.points==="number" && typeof d.team==="string", JSON.stringify(d))'`.

---

## Circadian per-game state (planned)

Producer: jubilant-bassoon getCardCircadian(game)
Consumer: game card render variants

```
function getCardCircadian(game) → "PREVIEW" | "PRIME" | "NIGHT" | "LATE"

  PREVIEW: game.status === 'pre'
  PRIME:   game.status === 'in'
  NIGHT:   game.status === 'post' && minutesSinceFinal < 120
  LATE:    game.status === 'post' && minutesSinceFinal >= 120

Disclosure intent:
  PREVIEW → "anticipation" (full predictive data, no restriction)
  PRIME   → "attention"    (named states only, no composites)
  NIGHT   → "reflection"   (full data, amnesty zone)
  LATE    → "reflection"   (compressed)

shouldUnseal(game) = getDisclosureIntent(game) !== 'attention'
```

---

## Shared Odds API budget (planned)

Producer/Consumer: AmbientDO + odds-backfill.js

```
KV key: odds:daily:YYYY-MM-DD
Value:  string (integer count of credits used today)
TTL:    86400 seconds

SHARED_DAILY_CEILING = 2700
Fail-open on KV error (return true)

AmbientDO: consumeSharedOddsCredit(env, units) before each live odds fetch
Backfill:  read daily key before each sport-date fetch
```

---

## Rule 87 — CC-CMDs must be self-completing (SELF-COMPLETE-A)

Every CC-CMD must be self-completing. Follow-ups, post-deploy verifications,
and carry-forwards are spec failures — they mean the done condition was not
defined upfront or tasks were intentionally deferred.

**Required in every CC-CMD:**

1. **Probe block first.** Read every constant, URL, function name, and line
   reference from current HEAD before writing any code. Never write from
   memory — probe it. The probe block populates the spec.

2. **Explicit done condition.** Define what done looks like as a verifiable
   probe output: a specific endpoint returning a specific value, a D1 count
   reaching zero, a smoke assertion passing. "Deploy succeeded" is not a
   done condition.

3. **Execution inside the session.** If the task requires running something
   after deploy (backfill loop, verification curl, D1 query), that execution
   is a numbered task in this CC-CMD — not a carry-forward.

4. **No deferred work without a second CC-CMD.** If work is genuinely out of
   scope, write a second CC-CMD before closing the first. "Worth a separate
   session" is a carry-forward and a spec failure.

5. **Outbox manifest is the last task.** Covers: commit hash, deploy run ID,
   done-condition probe output, any genuine residual (proxy failures only —
   not deferred work).

**Violation signals:** carry-forwards without a second CC-CMD written;
verification steps blocked by sandbox egress (use relay self-probe endpoints
instead); URLs or function names written from memory rather than probed.

---

## Rule 88 — Correct route, fast execution (CORRECT-FAST-A)

Don't take the fast route. Take the correct route and do it fast.

"Fast" means minimize time to correct completion — not time to first attempt.
A correct approach executed in 5 minutes is faster than a shortcut that
requires 3 iterations. If the correct approach isn't obvious, probe more —
not guess faster. Uncertainty is not permission to shortcut.

**The test before executing:** "Is this the right way, or the quick way?"
If quick way — stop, find the right way, then move at pace.

See STANDARDS.md Rule 88 for full rationale and case study.

---

## /soccer/xg (relay route)

Producer: field-relay-nba `/soccer/xg` route (src/index.js)
Consumer: context-assembler.js `buildSoccerXGContext` (relay-internal);
relay's own `handleV2Games` second-leg enrichment (round-label CC-CMD,
SHIPPED 2026-06-30 — relay commit 5911f0b5, verified live)

```
GET /soccer/xg?league={espnLeagueSlug}&event={espnEventId}

{
  event:           string
  league:          string
  _hasXG:          boolean   // true only for leagues ESPN provides xG for (not MLS)
  _hasMatchStats:  boolean   // added 2026-06-30 — possession/shots/passes/cards,
                              // present even when _hasXG is false
  _series:         {         // added 2026-06-30 (round-label CC-CMD, SHIPPED) —
                              // null unless ESPN's /summary returns series data
                              // (two-legged ties only)
    title: string|null, leg: number|null, totalLegs: number|null,
    completed: boolean|null, homeAggregate: number|null,
    awayAggregate: number|null, otherLegEventId: string|null
  } | null,
  _mirror:         {         // added 2026-11-19 — when the runner mirror read each
                              // side's statistics (ISO), or null; `error` says why a
                              // side is missing ("not mirrored", or a read failure).
                              // _hasXG/_hasMatchStats false WITH a non-null error means
                              // "not read", never "no xG". See "ESPN core API mirror".
    home: string|null, away: string|null, error: string|null
  },
  _source:         "espn-core"
  _final:          boolean   // added 2026-12-27 — ESPN's status.type.completed for the match
  home: { id, name, abbr, score,   // score added 2026-12-27: ESPN's score string, or null
          expectedGoals?, possessionPct?, totalShots?,
          shotsOnTarget?, totalPasses?, passPct?, totalTackles?,
          interceptions?, foulsCommitted?, yellowCards?, redCards?,
          totalCrosses?, wonCorners? }
  away: { ...same shape as home }
}
```

Note: `_series`/`aggregateScore` is ESPN-native and only covers
ESPN-sourced soccer. Stats-api-sourced tournaments (e.g. TELUS Canadian
Championship, via the tournament multiplexer) have NO equivalent field —
two-legged ties there are two independent `postseason_games` rows with no
linking aggregate. Do not assume this contract covers that source.

---

## ESPN core API mirror — /soccer/xg, /soccer/sub-impact, /v2/golf/competitor-stats, /v2/golf/eventlog (added 2026-11-19)

`docs/CC-CMD-2026-10-14-espn-host-flip.md` Task 3. ESPN's core API answers 403 to the relay Worker, so these
routes no longer fetch it: a GitHub runner (`scripts/espn-core-mirror.mjs`, dispatched by the relay's */15
cron) reads it and writes ARCHIVE_DB `espn_core_mirror` (`url` primary key = the core URL, https, no query;
`kind`; `body` trimmed to the fields the routes read, in ESPN's shape; `fetched_at`; `final`). The routes
read that table (`readCoreMirror`, `src/espn-core-mirror.js`). Freshness: a live soccer game about every 2
minutes, a finished one once at full time; golf stats every 15 minutes while anyone is on the course and once
when each player finishes; golf eventlogs daily.

Fields added:

| route | field | meaning |
|---|---|---|
| `/soccer/xg` | `_mirror {home, away, error}` | above |
| `/soccer/sub-impact` | `positionsUnresolved` (number) | incoming substitutes whose position could not be read; `defensiveSubs: []` with this above 0 is "not read", not "none happened" |
| `/v2/golf/competitor-stats` | `mirroredAt` (ISO) | when the runner read the stats; a missing row is `{ok:false, error:"not mirrored"}` (was `"ESPN 403"`) |
| `/v2/golf/eventlog` | `mirroredAt` (ISO) | the same |

- **Producer:** field-relay-nba. **Consumers:** context-assembler `buildSoccerXGContext` and `handleV2Games`
  (xg, unchanged fields), jubilant-bassoon MLS panels (`hasDefensiveSubImpact`, `defensiveSubs`, xg fields;
  none read the new fields), `/v2/golf/enriched`'s top-20 stats. jubilant-bassoon's copy must be synced.

---

## /soccer/season-form (relay route)

Producer: field-relay-nba `/soccer/season-form` route (src/index.js)
Consumer: context-assembler.js `buildSoccerSeasonFormContext`

```
GET /soccer/season-form?team_id={MLS-CLU-xxxxxx}&competition_id=&season_id=

{
  _hasForm: boolean
  _source:  "mls-stats-api"
  team_id, team_name, matches_played: number
  xG: number, xG_efficiency: number, goals: number, clean_sheets: number
  possession_ratio: number, shots_conversion_rate: number,
  passes_conversion_rate: number
}
```

Season-to-date aggregate, distinct grain from `/soccer/xg` (per-match).
KNOWN GAP: `buildSoccerSeasonFormContext` needs `game.mlsHomeTeamId`/
`mlsAwayTeamId` (stats-api `MLS-CLU-xxxxxx` format — NOT the same id space
as ESPN's numeric competitor ids) on the game object to ever call this.
Nothing populates those fields yet — context builder returns `''` for
every game until identity-resolver gains a name→MLS-CLU-xxxxxx mapping.
Separate CC-CMD needed, not yet written.

---

## game.round (client-facing, all sports)

Producer: multiple — `adaptESPNWCSoccer` (ESPN `comp.notes[0].headline`,
round-label CC-CMD, SHIPPED 2026-06-30 — relay commit 5911f0b5), tournament
multiplexer (stats-api `section_name`/`match_type`, written directly to
`postseason_games.round`, SHIPPED), pre-existing NBA/NHL/UFL postseason
data (already populated before this session, format: "East CF" etc.)
Consumer: jubilant-bassoon round badge — `buildRoundBadge(game)`,
index.html:7716. SHIPPED 2026-06-30, commit 989f098. Renders `.round-badge`
span for any non-empty `game.round`, plus an "Agg: X-Y" line when
`game.series.homeAggregate`/`awayAggregate` are present and `series.leg
!== 1`. Single function, all sports, no branching. Data pipeline:
`mapV2ToESPN` maps round/series onto game objects; `fetchV2AllScores`
triggers a re-render only when round data is newly arrived (not on every
poll). Verified: 809/0 smoke (A-ROUND-1/2), full CI green including
Playwright browser runtime tests.

Verified live 2026-06-30 against real UCL Round of 16 second legs:
```
round:  "2nd Leg - Arsenal advance 3-1 on aggregate"
series: { title: "Round of 16", leg: 2, totalLegs: 2, completed: true,
          homeAggregate: 3, awayAggregate: 1, otherLegEventId: "401862578" }
```
Confirmed across 7 real ties (Arsenal, Sporting CP, PSG, Real Madrid,
Barcelona, Bayern Munich, Liverpool, Atlético Madrid). N+1 avoidance
confirmed empirically: a same-day EPL slate (10 games, no leg notes)
triggered zero extra `/soccer/xg` fetches.

```
game.round: string   // human-readable, vocabulary varies by source:
                      //   NBA/NHL: "East CF", "Stanley Cup Final"
                      //   UFL: "Playoff Eliminator"
                      //   MLS tournaments: "Quarterfinal", "Round of 16"
                      //   ESPN live soccer: "1st Leg", "2nd Leg"
```

Deliberately not normalized across sources — rendered as-is. A unified
taxonomy would be a future data-layer decision, not assumed needed.

## BSD endgame-capture R2 key format (FIELD_DATA bucket)

Producer: `runBSDEndgameCapture` (WC26) and `runBSDClubLeagueEndgameCapture`
(all other BSD-covered leagues), both `src/index.js`, relay commit TBD —
CC-CMD-2026-07-14-bsd-endgame-capture-generalize. Fired from `scheduled()`
on every cron tick; captures momentum/stats/incidents/average-positions for
any live game crossing the 80-120 minute window.

```
R2 key: bsd/{slug}/{bsdEventId}/{momentum,stats,incidents,average-positions}.json
  slug = 'wc26' for World Cup games (unchanged, pre-existing format)
       = one of epl, mls, ucl, europa, conference, eflchamp, eflcup, laliga,
         seriea, bundesliga, ligue1 for club leagues — derived from BSD's own
         league_id via BSD_LEAGUE_ID_TO_SLUG, itself derived from V2_LEAGUES
         so the two tables can't drift apart. BSD DOES tell Europa (8) from
         Conference (83): the earlier text here said they shared league_id 8
         and wrote under 'europa'; that was wrong, corrected 2026-12-05 (code
         c9b006d; see "BSD football league ids" at the end of this file).
```

**RESOLVED (2026-08-13) — the open question below is now answered.** The
2026-07-15 note could not distinguish "the route does not exist" from "it is
a live-only feed that stops serving after full time", because every test to
that point used a finished event. Measured across 6 events via
`scripts/bsd-avgpos-diagnose.mjs`
(`outbox/bsd-avgpos-diagnose-2026-08-13T*.log`):

| event | status | `/average-positions/` | `/stats/`.average_positions |
|---|---|---|---|
| 207955 | **2nd_half (LIVE)** | 404 | `{}` (empty) |
| 223324 | finished | 404 | `{away, home}` |
| 207987 | finished | 404 | `{away, home}` |
| 207962 | finished | 404 | `{away, home}` |
| 207956 | finished | 404 | `{away, home}` |
| 587659 | finished | 404 | `{}` (empty) |

All six returned the byte-identical body
`{"error": true, "status": 404, "detail": "Not found"}`. **A live match 404s
exactly like a finished one, so the live-only theory is falsified** — the
dedicated endpoint never serves. ("Not found" rather than a subscription
error also argues against a plan gate, but that is inference, not proof.)

The same run confirms the other half: `/stats/`'s embedded
`average_positions` is populated **post-final only** — the live event's was
`{}`. So during play the data does not exist in *either* source, which the
prior note correctly suspected but could not show.

Consequences:
- `GET /bsd/events/{id}/average-positions` (relay) now serves
  `parsed.average_positions` from `/stats/`, same shape as the R2 object.
  Returns `{}` during play, `{away, home}` after final, 404 only when the
  key is absent entirely.
- `_bsdCaptureStatsWithAvgPositions`'s dead level-1 call was **removed**
  (commit `1e6b449`), so `/stats/` is the only source rather than a
  fallback, and `customMetadata.source` is now `stats-embedded` (was
  `stats-fallback` — that name described a fallback that no longer exists).
  Covers both `runBSDEndgameCapture` (WC26) and
  `runBSDClubLeagueEndgameCapture`, which share the helper.
- The capture now refuses to write an EMPTY `average_positions` (commit
  `1f08656`). `{}` is truthy and is what a match in progress returns, and
  this cron fires across an 80-120 minute window — mostly pre-final — so the
  unguarded write would overwrite populated positions with nothing. Same
  failure class as `src/mlb-savant-r2.js` `7588b24` the same day.
  **Not yet observed firing:** verify on the next club match crossing the
  window via `GET /bsd/r2/read?key=bsd/{slug}/{id}/average-positions.json`
  — pass is a populated `{away, home}` with source `stats-embedded`.

**BSD source-endpoint note, revised (2026-07-15) — superseded by the above,
retained for provenance:** `/api/v2/events/{id}/average-positions/`
404s when tested against a finished event — but that's consistent with two
different explanations that weren't distinguished by testing against a
weeks-old finished game: either the route doesn't exist, or it's a
live-only real-time feed that stops serving once the match ends. Two
independent historical codex entries (`bsd-endgame-cron-validation-june26`,
`cf/2026-07-02/soccer-crosscheck-first-run-bugs`) both hit the identical
404 against non-live events, and the first explicitly labels its own
confirmation that `/stats/`'s embedded `average_positions` field is
populated as "post-final" — not confirmed present during live play, which
is when this cron's 80-120 min window actually fires. Neither source is
safely known-good for the live window alone. `runBSDClubLeagueEndgameCapture`
tries the dedicated endpoint first, falls back to the `/stats/`-embedded
field only if that fails (2-level fallback, Rule 76) — genuine live-endpoint
behavior remains unverified since no club match was live during this
investigation. `runBSDEndgameCapture` (WC26) is unchanged — out of that
dispatch's scope; see `docs/CC-CMD-2026-07-15-bsd-wc26-avgpos-fix.md`
(updated to recommend the same fallback, not a straight swap).

Consumer: **none yet.** jubilant-bassoon's post-game pitch replay ("site 3",
`index.html` ~L42601) still reads the pre-existing hardcoded
`bsd/wc26/${_bsBsdEventId}/stats.json` key only — confirmed untouched as of
its own CC-CMD-2026-07-14-bsd-pitch-generalize (`docs/outbox/cc-bsd-pitch-
generalize-2026-07-14.md`, scored 100/100), which explicitly scoped site 3
out. This entry documents the convention a future client-side fix to site 3
must match — `bsd/{slug}/{bsdEventId}/stats.json` — so that fix doesn't have
to independently reverse-engineer or guess the relay's real key shape.

## Stored BSD match copies (`bsd/{slug}/{bsdEventId}/*.json`) — replaced after full time (2026-12-26)

Producer: the endgame captures (in play), then `finalizeBsdCaptures` (`src/bsd-finalize.js`, on the half-hour cron). Read through
`GET /bsd/r2/read?key=`. Shapes are unchanged: they are BSD's own `incidents` and `stats` bodies.

- A copy is **final** when its `incidents.json` holds `{"type":"period","text":"FT"}`. BSD writes FT at 90' before extra time too. A copy not yet finalised can stop at about the 90th minute:
  shots, goals and totals can be missing. A reader showing a finished match must not present such a copy as the whole match.
- Where the full-time answer differs, the capture made during play is kept at `incidents.first.json` and `stats.first.json`.
- Up to 100 matches an hour (10 until 2027-01-01), and a run takes no new match after its first ten minutes; copies stored before this pass are taken newest first.

## FieldGame home/away curatedRank (NFL/CFB, ESPN adapter)

Producer: `adaptESPNFootball(ev, sport)`, `src/index.js` ~L1249 —
CC-CMD-2026-07-15-cfb-curatedrank-relay. `home`/`away` objects now carry
`curatedRank: number | null`, sourced from ESPN's raw competitor field
`curatedRank.current` (flattened, matching the existing `score` convention).

```
FieldGame.home.curatedRank / FieldGame.away.curatedRank: number | null
  1-25 for ranked teams, 99 for unranked (ESPN's own convention) — confirmed
  live 2026-07-15 against a real ESPN CFB scoreboard fetch (Ohio State
  Buckeyes curatedRank.current: 1, UCLA Bruins: 99). null only if ESPN omits
  the field entirely (not observed within FBS scope — groups=80 always
  returns at least {current: 99} for unranked FBS teams; the null fallback
  is a defensive guard, not a case seen in real data).
  NFL/CFB, and cbb since 2026-12-02 (confirmed: see the cbb board below) only — not added to adaptESPNMLB or
  other sport adapters, since ESPN's curatedRank convention is specific to
  American football / basketball ranking polls.
```

## FieldGame home/away `color` and `alternateColor` (`cbb` only, ESPN adapter)

Producer: `adaptESPNBasketball(ev, 'cbb')`, `src/index.js` — `field-tonight/docs/CC-CMD-2026-12-02-cbb-team-colours.md`.
Each `cbb` side carries `color: string | null` and `alternateColor: string | null` (lowercased 6-hex string without `#`, or `null` if omitted or malformed). Not added to other sports on `adaptESPNBasketball`.

Consumer: jubilant-bassoon's `isFeaturedTierGame` (rank ≤25 signal), which
reads `g.homeCuratedRank`/`g.awayCuratedRank` on the client's schedule
objects — a *different* field name/location than `FieldGame.home.curatedRank`
above. This relay change alone does not thread the value all the way to the
client grid: a separate client-side pipeline (CFB section-injection,
`docs/CC-CMD-2026-07-15-cfb-section-injection.md`, jubilant-bassoon) still
needs to map `fg.home.curatedRank` → `g.homeCuratedRank` on schedule
objects. Until that lands, the client's existing `?? 99` defensive read
means the rank signal safely never fires (no crash, no invented data) —
consistent with how this repo's other "producer ships, consumer pending"
entries above are handled.

---

## GET /v2/games?sport=nba — the NBA board (ESPN, since 2026-10-24)

Producer: `handleV2Games`, ESPN branch, `adaptESPNBasketball(ev, 'nba')`
(`src/index.js`). From 2026-06-26 the board came from cdn.nba.com, which
refuses the Worker in season. The old branch answered that refusal with a 200
empty slate (`source: 'nba-cdn-empty'`). That value no longer exists.
`docs/CC-CMD-2026-10-22-nba-cdn-403-in-season.md` (field-relay-nba).

```
200 { sport: 'nba', date, games: FieldGame[], count, source: 'espn-wc', ts }
    `date` is honoured: ESPN is asked for dates=YYYYMMDD of the requested
    YYYY-MM-DD. A day with no games is games: [], count: 0.
502 { error: 'ESPN upstream <status>', sport, date }   ESPN answered non-OK
500 { error: <message>, sport, date }                  the fetch threw
    No NBA secondary source exists, so a failure is never a 200.

FieldGame (NBA):
  id           'espn:<ESPN event id>'     (was 'nba:<10-digit CDN id>')
  espnEventId  '<ESPN event id>'          equals the archive's espn_event_id
  sport 'nba', league 'NBA'
  state        'pre' | 'live' | 'final'   a break (halftime, end of a
               quarter) is 'live'. A finished game is 'final' on every
               V2 board; WNBA, AFL, college basketball, NFL, CFB and MLB
               said 'post' until 2026-12-14, when the owner chose 'final'
               (docs/CC-CMD-2026-10-24-v2-final-word.md, field-relay-nba)
  start        ISO instant
  home / away  { name: ESPN displayName, abbr, score: number, 0 before tip }
  periodNum, periodLabel ('NS' | 'Q1'..'Q4' | 'OT', 'OT2', ... | 'F'),
  clock, venue, situation (live only), linescores, round, streams
  nbaGameId    REMOVED. No /v2/games reader used it. The client builds its
               own CDN id map from /nba/*.
```

Consumers: AmbientDO's closing-line capture (matches `espnEventId` to the
archive row), jubilant-bassoon `fetchV2Games` / `fetchV2AllScores` /
`mapV2ToESPN`, GameDO `_fetchFacts`, analytics-engine Phase 9 and 10A. The
`/nba/*` passthrough to cdn.nba.com is a separate route and is unchanged.

---

## GET /v2/games?sport=<soccer key> — the soccer board (field-laboratory's live scores, written 2026-11-11)

Producer: `handleV2Games`, soccer branch, `adaptESPNWCSoccer(ev, sportKey)` (`src/index.js`), `source: 'espn-wc'`. The keys the
laboratory asks for are its sixteen soccer sports: `epl`, `mls`, `laliga`, `seriea`, `bundesliga`, `ligue1`, `ucl`, `uclqual`,
`europa`, `europaqual`, `conference`, `conferencequal`, `wc26`, `eflcup`, `efltrophy`, `facup`, and, from 2026-11-22, the seven keys of the
section after this one (`nba`, `wnba`, `nhl`, `mlb`, `nfl`, `cfb`, `afl`); an unknown key answers 400 and lists the keys the relay has.
Consumer: field-laboratory (`src/LiveFeed.fs` `feedGameDecoder` and `wholeScore`; `scripts/live-score-probe.mjs` `decodeFeed`, which
keeps its own JS copy because it runs on a runner that builds nothing). Its CC-CMD is
`docs/CC-CMD-2026-11-11-soccer-live-scores.md` (field-laboratory). As of this entry the laboratory's reader is built and not yet deployed
(branch `live-scores-t3`, landing after its scored gate). Pull only: the page asks once a minute per key while a card is inside its
window (kickoff to kickoff + 3 h for soccer, longer for the other sports: next section) and the tab is visible; nothing is pushed.

```
200 { sport, date, games: FieldGame[], count, source: 'espn-wc', ts }
    `date` is the ET field day the caller passes (YYYY-MM-DD). The relay's default when it is empty is the UTC day, which is
    the wrong day after 19:00 Eastern in winter (20:00 in summer), so the laboratory always passes it.

FieldGame (soccer), the keys the laboratory reads marked *:
  id           'espn:<ESPN event id>'
  espnEventId* '<ESPN event id>'   a STRING; equals the archive's espn_event_id; the laboratory joins its card on it
  sport, league ('EFL Trophy', ...), start (ISO instant at minute resolution, '2026-11-11T19:00Z'), venue, round
  state*       'pre' | 'live' | 'final'
               'live' is ESPN state 'in'. There is NO half-time state word: a break is 'live' (see situation.isHalftime).
               'final' is ESPN `completed`.
  home / away  { name, abbr, score* }   score is Number(ESPN's score): a whole number, or null when ESPN gave none.
               A game not yet started reports 0 (an integer, NOT null), so a consumer must read the score beside `state`.
  clock*       ESPN's displayClock as served: "0'" before the start, "18'", "45'+3'" (first-half added time and at the break),
               "90'+8'". Verbatim text; the laboratory shows it as served.
  periodNum    0 before and after the game, 1, 2, 3 (extra time), 5 (shootout); 1 at the half-time break
  periodLabel  '' before and after the game, otherwise the minute ("18'")
  situation*   null unless the game is live. A live game carries an object:
                 { elapsed, isStoppage, isHalftime*, isShootout, manAdvantage, homeSOT, awaySOT, hasStats }
               isHalftime   boolean, true exactly when ESPN's status name is STATUS_HALFTIME
               isStoppage   boolean, displayClock.includes('+'): it is NOT half time. A game in first-half added time with the
                            ball in play is isStoppage true and isHalftime false.
               The BSD enrichment (`BSD_API_TOKEN` set) can give ANY game it matches by team names `{ elapsed }`, whatever its state.
  matchEvents, streams, winProb, openingWP, wpDelta, recentWPHistory, openingAdvanceProb (live games), _crunch (live, by condition)
               not read by the laboratory
```

What the laboratory does with it (the relay owns the shape, Rule 60; this is the consumer's side of the contract):

- `state` `live` with both scores is a live reading; with `situation.isHalftime` true it is half time (the card's note says `Half time`,
  owner approved 2026-11-11). `final` with both scores is full time while the archive row has no score (the card stays `In progress`
  with a `Full time` note; only the archive makes a game `Final`). `pre` is no reading, whatever its score.
- A game with no `state`, or with neither an `espnEventId` nor both `home.name` and `away.name` (from 2026-11-22 a game with no id but both
  names is valid: NHL, next section); a score that is not a JSON number, a numeric string included, or is fractional, negative or
  larger than the int32 maximum; a `clock` that is not a string; a `situation` that is neither absent, null nor an object; or an
  `isHalftime` that is not a boolean makes the laboratory fail the WHOLE answer for that sport key. Every card of that key inside
  its window then reads `live score unavailable`. Absent and null scores, clocks and flags are not errors.
- Joined by `espnEventId`, never by team names (the archive says `Man Utd`, the feed `Manchester United`); the one exception is a feed game
  that carries no `espnEventId` at all (NHL, next section), which is joined by the card's two club names.

Observed (Rule 73: date, method, conditions). 2026-11-11, EFL Trophy, kickoff 19:00Z, two games, read from the deployed relay by
field-laboratory's `live-shape-capture` workflow into `outbox/live-capture-efltrophy-2026-11-11-{1918Z,1954Z,2059Z,2121Z}.json`
(field-laboratory, `v2.body`): a game `live` at 18' (0-0, clock `18'`, `isHalftime` false); at the break (3-0 and 0-2, clock `45'+3'`,
`periodNum` 1, `isStoppage` true, `isHalftime` true, `state` still `live`); `final` at 20:59:30Z with `situation: null` (5-2 `90'+3'`, 0-4
`90'+8'`) while the archive rows had no score (finalised at 21:00:26Z and 21:00:28Z by the `*/15` tick). A game in the second half was
read once through the relay (about 20:34Z: `periodNum` 2, clocks `74'` and `76'`, `isHalftime` false, `isStoppage` false) and is not in a
committed capture. NOT observed: stoppage time of the second half while live, extra time and its break, a shootout, and the status
names ESPN uses for them; the relay sets `isHalftime` only for `STATUS_HALFTIME`.

**The laboratory's copy must be synced** (ATOMIC-A): a change to `state`, `espnEventId`, `home.score`, `away.score`, `clock` or
`situation.isHalftime` (a new state word, a score as a string, `situation` as another type) is made together with
`src/LiveFeed.fs` and `scripts/live-score-probe.mjs` in field-laboratory, relay first; the laboratory's
`scripts/check-live-probe-keys.mjs` (on that branch until it lands) holds its two decoders to each other on a battery of bodies and on every committed capture.

---

## GET /v2/games?sport=<nba|wnba|nhl|mlb|nfl|cfb|afl> — the other boards (field-laboratory's live scores, written 2026-11-22)

Producers (`src/index.js`, read 2026-11-22): `nba`, `wnba` and `afl` (ESPN sport `australian-football`) are `adaptESPNBasketball(ev, sportKey)`; `nfl` and `cfb` are
`adaptESPNFootball`; `mlb` is `adaptESPNMLB`; `nhl` is `adaptNhle` (api-web.nhle.com). Consumer: field-laboratory (`src/LiveFeed.fs` `feedGameDecoder`, `readingFor`,
`liveClockText`; `scripts/live-score-probe.mjs`, which keeps its own JS copy). Its CC-CMD is `docs/CC-CMD-2026-11-11-live-scores-other-sports.md` (field-laboratory). Pull only,
as the soccer board: the page asks once a minute per key while a card is inside its window and the tab is visible. The window is the sport's: NBA, WNBA, NHL and AFL 3.5 h after the
start, NFL 4 h, MLB and CFB 4.5 h (soccer 3 h); the laboratory chose them (not measured); a game outrunning one reads `live updates stopped` on the card.

```
200 { sport, date, games: FieldGame[], ... }     the same envelope as the soccer board

What the laboratory reads of a FieldGame beyond the soccer board's keys (`state`, `home.score`, `away.score`, `clock`, `situation.isHalftime` as there):
  espnEventId   a STRING for nba, wnba, afl, nfl, cfb, mlb and (from 2026-12-27) nhl. NHL: the id is ESPN's, taken from the game's archive twin (`NHL_<date>_e<id>`, the row the archive writes from ESPN's
                scoreboard) by the one rule in `src/gio-identity.js` (same date; the slate's full club name ends with the row's nickname for both clubs; the start minute agrees). It is ABSENT (not null, not '') on a game with no
                verified twin: a date with no archive row yet, two rows that fit one game, a start that disagrees, a failed archive read, or a playoff game (`postseason_games` is not read). The NHL's own game id is
                never served in its place (GameDO writes it into an archive row's `espn_event_id`; that row is never taken as the twin). A game's `id` stays 'nhl:<nhleGameId>' and `nhleGameId` stays; no other field moves.
                The NHL envelope also carries `espnIdLookup`: { source: 'archive_twin', status, matched, of, byStatus }: status 'ok' (the date's rows were read; byStatus counts resolved, none, ambiguous, start_mismatch),
                'no_games', 'no_archive_binding' or 'archive_unavailable' (no game has an id, and the slate is served all the same: an archive failure never breaks the board).
                The laboratory joins by id first, and a game with no id to a card by the card's two club names (home to home, away to away). That stand-in stays for AFLW, which has no ESPN id, and for an NHL game with no
                verified twin: `docs/CC-CMD-2026-11-22-nhl-feed-espn-event-id.md`.
  home.name, away.name   strings; read for the NHL join.
  state         'pre' | 'live' | 'final'. A finished game is 'final' for every sport (chosen 2026-12-14, `docs/CC-CMD-2026-10-24-v2-final-word.md`; until then wnba, afl, mlb, nfl, cfb and
                cbb said 'post'). The laboratory reads 'final' as over; its `post` branch was removed with the choice (field-laboratory `373da82d`), so 'post', like any other
                word, is a state the laboratory does not read.
  periodLabel   verbatim, one string: nba/wnba/afl 'Q<n>' while live (overtime 'OT', 'OT2'...), 'F' when over, 'NS' before; nfl/cfb 'Q<n>' while live, 'F' when over, '' before;
                nhl 'P<n>' (or the period type when not regulation) while live, '' before; mlb 'T<n>' (top) or 'B<n>' (bottom) of inning n, 'F', 'NS'.
  clock         verbatim: nba 'M:SS' and 'SS.t' under a minute; nhl 'MM:SS' (the adapter's timeRemaining); nfl/cfb 'M:SS'; mlb's clock is not read (its note is the inning alone).
  situation.isHalftime   boolean, nfl/cfb and nba/wnba/afl (from 2026-11-22): true exactly when ESPN's status name is STATUS_HALFTIME. For basketball it is in the live situation object
                `{ quarter, clock, possession, isHalftime }`; the first NBA halftime body (laboratory capture 2026-11-22 21:41:15Z) was `live`, `Q2`, clock `0.1`, scores 51-52, before the flag existed. A halftime and an end of quarter are 'live' (see below), and the
                laboratory shows 'Half time' for the flag. Football situation objects now always carry the key (false while in play); a halftime game with no ESPN situation carries
                { down: null, distance: null, yardLine: null, possession: null, isRedZone: false, isHalftime: true }.
```

The card's note is the period and the clock (`Q2 6:17`, `P2 10:11`), the inning for MLB (`Top 5`), and `Game over` once the feed says the game is over (soccer says `Full time`).

Observed (Rule 73: date, method, conditions), all through field-laboratory's `live-shape-capture` workflow into its `outbox/live-capture-<sport>-<date>-<HHMM>Z.json` (`v2.body`):
NBA and NHL, 2026-11-12 01:00Z and 02:00Z (10 NBA games live: `Q2` to `Q4`; NHL `P1`, `P2`, no `espnEventId`); NFL, 2026-11-22 18:34:29Z (7 games live: `Q1`, `Q2`, `clock` `3:45`,
`2:00`, `15:00`, `espnEventId` a string, `situation` `{ down, distance, yardLine, possession, isRedZone }`, no `isHalftime`; the capture joined 11 of 11 games to archive rows by id);
NHL, 2026-11-22 18:34:16Z (`nhl:2026020373`, `P1`, `02:57`, no `espnEventId`); and a finished CFB game of 2026-11-21 read through the relay on 2026-11-22 (`state` `post`, `periodLabel`
`F`, `clock` `0:00`; field-laboratory `outbox/relay-cfb-post-body-2026-11-22.md`). The same board after the change to `final`, read 2026-12-14 18:20Z (the games of 2026-12-12,
5 of 5 `final`, `periodLabel` `F`, `clock` `0:00`; field-laboratory `outbox/live-capture-cfb-2026-12-12-1820Z.json`).
FOOTBALL BREAKS, observed 2026-11-22 19:41:15Z (field-laboratory `outbox/live-capture-nfl-2026-11-22-1941Z.json`): three NFL games at halftime (ESPN's own summary for one read `Halftime`) were served
`state` `pre` with `periodNum` 2, `periodLabel` `""`, `clock` `0:00` and scores, because the adapter read only `STATUS_IN_PROGRESS` as live; four others were `live` in Q2 and Q3. Fixed the same day:
`docs/CC-CMD-2026-11-22-football-break-served-as-pre.md` (a break is `live`, read by name and by ESPN's `type.state` `in`, and `situation.isHalftime` is set).
NOT observed: any MLB, WNBA or AFL game; a finished NBA or NHL game; a football halftime AFTER the fix (the done condition of that CC-CMD); a baseball delay or break (the MLB adapter still reads
only `STATUS_IN_PROGRESS` as live; its status names for them are not read); a body with `staleSeconds` (field-laboratory `docs/CC-CMD-2026-11-22-live-feed-failover-staleness.md`).

Observed, NHL slate ids (Rule 73): the DEPLOYED relay (deploy run 52124114208, commit `67e1b557`), read 2026-12-27 15:28Z by `outbox/nhl-slate-espn-id-live-probe-2026-12-27.mjs` (output `.out`, RESULT PASS) over six dates, 2026-12-20, 21, 22, 26, 27 and 28:
50 slate games, 43 carry `espnEventId`, and each of the 43 equals ESPN's own NHL scoreboard event for the same two clubs (exact full name, accents folded) and is the `espn_event_id` of exactly one ESPN-keyed archive row of `/context/date/<date>`;
the 7 games of 2026-12-28 carry none and say so (`espnIdLookup` `{ status: 'ok', matched: 0, of: 7, byStatus: { none: 7 } }`) because the archive had no row for that date; two dates (2026-12-20, 12-21) also hold a GameDO row beside the ESPN twin and the id served is the twin's.
Games read were FINAL and FUT only. NOT observed: an NHL game in play (none was), so the id on a live NHL game rests on the same lookup and not on a live capture; a playoff game (`postseason_games` is not read by the lookup, so a playoff game carries no id).

**The laboratory's copy must be synced** (ATOMIC-A), relay first, as for the soccer board: a change to any key above, to the state words, or to which sports carry an `espnEventId`.

## `journalism` on GET /v2/games?sport=afl — Kali and Squiggle context per game (relay-owned; written 2026-11-24)

Producer: `buildAFLJournalismContext` (`src/index.js`), called from `handleV2Games` only when `KALI_AFL_TOKEN` is set (the block's gate; the Squiggle half rides on it too), with `src/afl-squiggle.js` for finals.
Consumer: none that reads a value. jubilant-bassoon's one reader, `tests/adapter-visible-value.spec.js` (optional-chained, runs only on dispatch), and no field-laboratory code. If a consumer is added it must be synced here first.

```
game.journalism: {
  kali:     null | { homeWinPct, awayWinPct, squiggleConsensus, factors, homeBreakdown, awayBreakdown, _kaliProof: { adapterId, sourceId, round, year } },
  squiggle: null | { homeConfidence: string, awayConfidence: number }
}
```
`squiggle` is Squiggle's Aggregate tip for THIS game: `homeConfidence` is the game's home club's percentage as a two-decimal STRING and `awayConfidence` is the rest as a NUMBER (float noise included: `100 - 72.30` is `27.700000000000003`). The two types differ because the value is passed through as Squiggle serves it; they are kept as they were (a change is a contract decision: `docs/CC-CMD-2026-11-24-afl-squiggle-reads-and-the-round-label.md`). When Squiggle's row lists the two clubs the other way round to ESPN's game, each side's value goes to the right club (the home value is then `(100 - h).toFixed(2)`). A row whose `hconfidence` is not a non-empty string or a number in 0..100 (a tip not yet computed arrives as null, which `Number()` reads as 0) is no tip: `squiggle` stays null, for a regular game and for a final. The relay reads Squiggle with `;source=8` (the Aggregate source), so the rows are Squiggle's consensus alone.
Presence: every game of the slate carries `journalism: { kali: null, squiggle: null }` once the context ran for it, and a value where a row joined. No `journalism` key at all when the context returned nothing (no Kali token, or a slate of regular games with no week number).

The join (since 2026-11-24): a Kali or Squiggle row belongs to a game only when BOTH its clubs are the game's two clubs, by the AFL identity key (`resolveAFLTeamKey`, `sameAFLClub` in `src/identity-resolver.js`): ESPN's "GWS GIANTS" and Squiggle's "Greater Western Sydney" are one club. Before it a game of GWS carried `squiggle: null` and a prefix rule joined rows by their home club alone.
Round and year: a REGULAR game is read through its ESPN week (`event.week.number`, 0 for the Opening Round) as the Squiggle and Kali round, in the year of its own ESPN `event.season.year` (the clock's year when an event has none; never the AFL config's constant). A FINAL (ESPN `event.season.type` 3, slug `post-season`) is not: ESPN's week restarts at 1 for the postseason (1 Wildcard Finals ... 5 Grand Final) and Squiggle numbers the finals 25-29 in 2026, so its tip is the Aggregate row of its own two clubs on its Melbourne kickoff day (`squiggleTipForGame`, one read of `?q=tips;year=Y;team=T;source=8`), `kali` stays `null`, and a final with no row is `squiggle: null` with a warning (`[AFL-SQUIGGLE]`), never another round's tip.
Observed (Rule 73), 2026-11-24, `probe_relay_route` on the deployed relay before the fix: 2026-09-05 Adelaide Crows v Western Bulldogs `squiggle` `{ "47.29", 52.71 }` (March's round-2 tip; the final's own is 68.60 for Adelaide), the 2026-09-26 Grand Final `null`, GWS GIANTS v Geelong Cats (2026-07-11) `null`, the Opening Round games (2026-03-05) no `journalism` key. After the fix: `scripts/check-afl-journalism-context.mjs` and `.github/workflows/afl-finals-live-check.yml`.
`game.round` on the AFL board is a NUMBER (ESPN's week: 0 for the Opening Round, 1-24, then 1-5 for the finals), against the string the `game.round` section above specifies, and a final's number is a regular round's: known, not changed here (the client's badge shows it as a bare digit and hides 0).

## GET /squiggle?q=... — `X-FIELD-Squiggle-Contact` (relay-owned, additive, written 2026-11-26)

The route forwards a Squiggle `?q=` query unchanged (`src/index.js`, `pathname.startsWith('/squiggle')`) and now adds one response header on every answer to a forwarded query (a 200, an upstream refusal such as a 403 or 503, a cache hit; not the route's own 400 for a missing `q=`, nor OPTIONS or a 405, nor the 500 `relayFetch` throws on an upstream 304): `X-FIELD-Squiggle-Contact: set | unset | invalid`. It says whether the owner's Worker secret `SQUIGGLE_CONTACT` is in the User-Agent the relay sends to Squiggle (Squiggle requires a contact address there): `set` (one plain address, sent: ` - <address>` after the usual User-Agent, Squiggle's own example shape), `unset` (the owner has not set the secret), `invalid` (set, but not one plain address: none is sent). It is a word and never the address. Producer: `squiggleContactState` (`src/afl-squiggle.js`). Consumer: check 14 of `scripts/verify-staged-items.mjs` (`squiggle_contact_set`). The body is unchanged, so no client reads anything new; jubilant-bassoon's and field-laboratory's copies need no sync.

## GET /v2/games?sport=cbb — the college basketball board (ESPN, relay-owned, written 2026-12-02)

Men's Division I. Producer: `V2_LEAGUES.cbb` and `adaptESPNBasketball(ev, 'cbb')` (`src/index.js`), the same adapter as `nba`, `wnba` and `afl`, with four differences, each only for `cbb`. Same envelope as
the other boards: `200 { sport: 'cbb', date, games: FieldGame[], count, source: 'espn-wc', cbbd, ts }` (`source` is the handler's literal for every ESPN-routed sport; `cbbd` is described below and is present only when the board has at least one game). Pull only. Consumer: field-tonight (in progress 2026-12-02; see the end).
`scripts/check-cbbd-proxy.mjs` holds the shape, over five real captured ESPN events (`outbox/fixture-cbb-espn-live-2026-12-01.json`).

```
GET /v2/games?sport=cbb&date=YYYY-MM-DD    date is the ET calendar day, as for every ESPN board. WITHOUT `date` the handler's default is the UTC day (src/index.js, handleV2Games), which turns over at 7 PM ET in winter,
                                           in college basketball's prime time: pass `date`.
ESPN read:   .../sports/basketball/mens-college-basketball/scoreboard?dates=YYYYMMDD&groups=50&limit=400
```

The query is not optional. ESPN's DEFAULT board is a featured subset: measured 2026-12-02 on a runner (`outbox/cbb-source-probe-20261202T035424Z.json`, seven ET days), the bare board held 11 of the 66 events of 12-01,
1 of 76 on 11-28 and 2 of 50 on 11-29, and `limit=50` alone returned the same counts as no parameter; `groups=50` (Division I) and `groups=50&limit=400` returned the same event counts on all seven days (`limit=400` is a guard, the largest day
seen was 76). There is NO independent count of Division I games to compare either against, so this board is what ESPN's Division I group lists, not a verified whole slate (`cbb-live-verify.yml`'s `v2-count-matches-espn` compares the relay with the SAME ESPN query: it shows the relay forwards every event, not that ESPN's group is complete). The bare board was always a subset of the full one. Wired as `V2_LEAGUES.cbb.espnQuery`, read by the one URL builder in `handleV2Games`; no other sport has one.

```
FieldGame (cbb) = the FieldGame of the other basketball boards, with:
  league        'NCAAM' (ESPN's own abbreviation for the board, leagues[0].abbreviation, read 2026-12-02), not the adapter's WNBA default
  home/away     { name, abbr, score: number, teamId: string | null, curatedRank: number | null, cbbd: { conference: string | null, netRating: number | null, netRank: number | null, offensiveRating: number | null, defensiveRating: number | null, adjusted: object | null } | null }   (cbbd: see "The vendor's values" below; present on every side exactly when the envelope's cbbd.ok is true)
                teamId is ESPN's team id as sent, a string ('156' is Creighton; the captured events carry 26 UCLA, 2483 Oregon, 57 Florida, 150 Duke, 12 Arizona, 61 Georgia, 103 Boston College). All 142 sides on the 2026-12-02 board carried one.
                It is the key the vendor's /teams rows carry as `sourceId` (measured on a runner 2026-12-02, outbox/cbb-board-probe-latest.txt: 134 of the 142 sides matched a vendor team, none matched twice, 8 matched none).
                null only if ESPN omits it (asserted over a synthetic event; not seen). Present for cbb ONLY, like curatedRank: nba, wnba and afl have no such key (asserted).
                curatedRank is ESPN's poll rank as sent: 1-25 ranked, 99 unranked (all 704 competitors over the probe's seven boards carried it, 151 of the 152 on the fullest board being 99; real: Louisville 25, Creighton 99).
                Every one of those 704 was from a live, final or canceled event: NO scheduled event was on any board, so a scheduled game's rank is UNMEASURED. null only if ESPN omits it (not seen). Which poll it is, ESPN does not say on this board. Same convention as FieldGame home/away curatedRank (NFL/CFB) above.
                Present for cbb ONLY: nba, wnba and afl have no such key (asserted).
  periodNum     ESPN's status.period as sent: 1 and 2 are the halves, 3 and up overtimes (measured over seven boards, outbox/cbb-source-probe-20261202T040022Z.json: finals ended in period 2 (319), 3 (17), 4 (2) and 5 (1); halftime 1 (2); in progress 2 (10))
  periodLabel   live: 'H1' | 'H2' | 'OT' (period 3) | 'OT2' (period 4) | 'OT3' ...     final: 'F'     not started: 'NS'     (the quarter sports read 'Q1'..'Q4', 'OT', 'OT2'). 'NS' for a game not yet started is asserted over a SYNTHETIC event only (no scheduled event was ever on a board); OT2 and OT3 over synthetic live events, with the real period-4 and period-5 finals as the only real evidence.
  clock         ESPN's displayClock, as for the other basketball boards (real: '14:25'; halftime '0:00')
  linescores    { home: number[], away: number[] } one entry per period played: [43] at halftime, [27, 42] after regulation, [26, 32, 10] after one overtime
  situation     live only: { quarter: <ESPN's period: 1 or 2 is a HALF here, the key keeps the basketball name>, clock, possession: null, isHalftime: true exactly when ESPN's status is STATUS_HALFTIME }
  state         'pre' | 'live' | 'final'. A final is 'final', as on every other V2 board (until 2026-12-14 this board said 'post', as WNBA, AFL, NFL and CFB did; NBA alone said 'final'). A canceled game (STATUS_CANCELED, state 'post' at ESPN) reads 'pre' with 'NS', as on the other basketball boards.
```

The vendor's values (written 2026-12-02; the owner's option C in `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`: "a CBBD value on each college-basketball card"). Producer: `cbbdBoard` and the functions it calls (`src/cbbd.js`, "THE BOARD'S VALUES"), called from `handleV2Games` for `cbb` boards with at least one game. FORWARDED AS SENT: the relay adds, ranks, rounds and compares nothing, a neutral data vendor publishes these numbers, and they ride a pull, never a push (Rule 47 / ADR-002). Whether four numbers and a conference per team (net rating, net rank, offensive rating, defensive rating) are the "reasonable portions of factual API Data" the vendor's Terms of Use section 4 allow on a public page is for human review (Rule 45); the owner accepted it on 2026-12-03 for the two ratings added that day (`docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md`) and, on 2026-12-12, widened it to every field of the `/ratings/adjusted` row ("every field in /ratings/adjusted and the CFBD ratings files. we want it all."; `docs/CC-CMD-2026-12-12-vendor-ratings-all-fields.md`); nothing here is a legal verdict.

```
envelope.cbbd   { ok: true, season: number, at: string | null, source: 'api.collegebasketballdata.com', credit: 'Data provided by CollegeBasketballData.com.', sides: number, joined: number }
                { ok: false, why: string, season?: number }        no side carries a cbbd key
  season   the vendor's ENDING year (2026-27 is 2027; July starts the next). Only the CURRENT season's boards get values (a public route that took any date would spend the shared 75,000-call pool one season at a time):
           a day in another season is why 'not-the-current-season' (with that season), a malformed one 'date-not-a-day'.
  at       when the relay read the RATINGS from the vendor (cbbdServe's own X-FIELD-Data-Written-At, read in-process), or null when that is unknown. The ratings are a daily snapshot (the vendor's job runs at 10:00 UTC, its docs, 2026-12-02), so a board shows the snapshot as of `at`, not as of the game's day.
  credit   the line to show wherever these numbers are shown (the vendor's Terms of Use ask for attribution). The relay supplies it, so every consumer shows the same words; a consumer shows it when the envelope says ok, and the numbers only when it does.
  sides / joined   how many sides the board has and how many found a vendor team (2026-12-02, 71 events: 142 and 134).
  why      teams-<code> or ratings-<code>, where <code> is what cbbdServe (src/cbbd.js) answers for that read (key-missing, key-invalid, cache-unreadable, limiter-missing, limiter-unreadable, rate-limited, 401, 403, 429, 404, 502, not-json) or not-json / not-an-array for a 200 body that is not a list;
           cache-missing, cache-unreadable (the KV that holds the join cannot be read, and the vendor is then NOT asked); no-teams-for-season (the vendor answered with no teams); error (anything not named above, contained).
           building (the join map is not in KV and the vendor took longer than the board may wait: `CBBD_BOARD_WAIT_MS`, 3000 ms, changed without a deploy by `env.CBBD_BOARD_WAIT_MS`, whole milliseconds from 1 to 20000; the board is served without values at once, the build goes on in the background and the next request finds the map. A consumer treats it like any other named failure; a verifier waits and asks once more).
side.cbbd       { conference: string | null, netRating: number | null, netRank: number | null, offensiveRating: number | null, defensiveRating: number | null, adjusted: object | null }  |  null
  conference  the vendor's /teams row's `conference` as sent ('Big Ten', 'SEC', 'A-10', ...: 34 names on the vendor's list), null when it is empty. The ratings row of the same team names the same conference (365 of 365 on 2026-12-02).
  netRating   the vendor's /ratings/adjusted `netRating` as sent: a number, whole or fractional (45 whole and 320 fractional of 365 on 2026-12-02). Not a string, not coerced.
  netRank     the vendor's /ratings/adjusted `rankings.net` as sent: an integer (all 365 on 2026-12-02). What it ranks and in which direction is the vendor's definition; the relay does not interpret it.
  offensiveRating / defensiveRating   (added 2026-12-03 on the owner's answer, docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 3) the vendor's /ratings/adjusted `offensiveRating` and `defensiveRating` as sent: a finite number, else null. Not a string, not coerced. The vendor's definition of each (the direction of 'better', the scale) is not interpreted by the relay. Their kinds were not tallied in the probe artifacts (which record first-row keys only); the relay passes only finite numbers.
  The WHOLE value is null for a side with no vendor team (8 of 142 on 2026-12-02; outbox/cbb-board-probe-latest.txt names them), for a side ESPN gave no team id, and for an ESPN id two vendor team rows claim. A number the vendor did not send, sent as a non-number, or sent on two rating rows for one team is null (never 0, never the first or the last).
  adjusted    (added 2026-12-12, the owner's order above) the vendor's whole /ratings/adjusted row for the team, AS SENT, minus its three identity keys `season`, `teamId` and `team` (the board already carries the team and its season), or null: for a team the join does not hold, for a row two rows claim, and for a row `plainRow` (src/cbbd.js) refuses. Measured 2026-12-12 on a runner (`outbox/ratings-fields-probe-20261212T201037Z.json`, run 49020591508, season 2027, 365 rows): the keys are `conference` (string), `netRating`, `offensiveRating`, `defensiveRating` (numbers) and `rankings` { `net`, `offense`, `defense` } (numbers), so today `adjusted` holds exactly those five paths. The flat keys above are the same values and stay; `adjusted.rankings.net` is `netRank`. Unlike the flat keys, a value inside `adjusted` is forwarded as the vendor sent it, so a string stays a string (`adjusted.conference` is the vendor's rating-row conference; the flat `conference` is the team table's: they agree 365 of 365). A key the vendor adds later rides without a change here, inside the bounds `plainRow` holds: depth 6 (the row is level 1), 200 leaves, strings of at most 200 characters, keys matching ^[A-Za-z][A-Za-z0-9]{0,63}$, values null, boolean, finite number, string or object; a non-finite number becomes null; an array, or any other type, refuses the WHOLE row (null, counted in the map's `refused`). Each side gets its OWN copy (`structuredClone`), so one side's object is never another's. No tempo in the vendor's rating rows. Colours, logos and venues of the /teams rows are not forwarded.
JOIN     ESPN's team id (side.teamId) = the vendor's /teams `sourceId` (a string), then that team row's `id` (an integer) = the /ratings/adjusted row's `teamId`. Measured on a runner 2026-12-02 (outbox/cbb-board-probe-latest.txt, season 2027): 134 of 142 sides matched, none twice; 365 of 365 ratings rows have a team row and 365 of 365 team rows a rating; no key is held by two rows.
SOURCE   the same keyed, KV-cached, rate-limited reads cbbdServe makes (the /cbbd route that also made them was deleted on 2026-12-12): /teams?season= (cached 24 h) and /ratings/adjusted?season= (6 h), for the current season only, so the worst case the CBBD table in src/cbbd.js computes does not move. The join is kept in KV (key cbbd-board:v3:<season>, one hour; v3 since 2026-12-12 because the kept entries gained `adjusted`, v2 since 2026-12-03 because they gained the two ratings; an entry under an older key is never read) so a board request is one KV read.
         When the cache cannot be read the vendor is NOT asked, and the board is still served without values (ok: false). The board is ESPN's and is never held up by this beyond the bound above (MEASURED 2026-12-02, before the bound existed: a vendor that never answered held the board 20,004 ms; one that answered in 2 s, 2,053 ms).
```

Measured live states, 2026-12-02 03:58Z (22:58 ET on 12-01), over every board of the probe's seven days: `STATUS_IN_PROGRESS|state=in` 10, `STATUS_HALFTIME|state=in` 2, `STATUS_FINAL|state=post` 339, `STATUS_CANCELED|state=post` 1.
`STATUS_END_PERIOD` was seen once in an earlier read (period 2) and was not on the board when the raw events were kept: its `type.state` is UNVERIFIED, and the adapter reads it through `type.state === 'in'` as for the NBA.
A cbb request makes the ESPN read and, for the vendor's values (below), one read of the join in KV (a cold join adds two cached vendor reads and a KV write): no win probability, no Odds call, no D1 write, no brief, and no BSD read. The last needed a change: `handleV2Games`' BSD live block asks BSD for its live events, uncached, once per request, on every other ESPN sport whenever `BSD_API_TOKEN` is set (and matches them to games by team name), so it now skips `cbb` (`sport !== 'cbb'`); the first version of this board said BSD was not read, from a grep, and review found the fetch by running the worker with the token set. Asserted with the token set: the one ESPN URL and no other fetch (the check's stub throws on any other); WNBA still makes the BSD read it always has. AmbientDO does not poll `cbb`, and `cbb` is not in the archive cron's LEAGUES table: it reaches the archive by its own seeder (`seedCbbArchive`, section "cbb rows on `/context/date`" below; `src/seed-manifest.js` `SEEDED_ELSEWHERE`), at 15 to 76 games a day on the seven ET days ending 2026-12-01 (Thanksgiving week; a typical week's volume is unmeasured).

STAGED (Rule 61/74): jubilant-bassoon and field-laboratory do not read this board. Blocked by: `FIELD_V2_SOURCES.cbb`, `V2_PERIOD_PREFIX.cbb` ('H') and an `injectV2SportSection('cbb', ...)` call in jubilant-bassoon, and field-laboratory's `LiveFeed.fs`, none of which exist. field-tonight (a separate site) is the consumer of the vendor's values (CC-CMD above), in progress 2026-12-02; its integration status is recorded in `outbox/` there and in the Step 2 CC-CMD here.
Known for that work: jubilant-bassoon's `mapV2ToESPN` reads only `state === 'final'` as finished, and this board said `'post'` (like WNBA, NFL and CFB) until 2026-12-14, when every board moved to `'final'`; its `fg.home.curatedRank` is read into `homeCuratedRank`.
Verify when unblocked: `curl -s "$RELAY/v2/games?sport=cbb&date=$(date +%F)" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(d.games.length>0 && d.games.every(g=>g.league==="NCAAM" && "curatedRank" in g.home && /^(H1|H2|OT\d?|F|NS)$/.test(g.periodLabel)))'`.

## cbb rows on `/context/date?include=cbb` — `seedCbbArchive` (relay-owned, written 2026-12-02)

The slate of the page that shows a card per game (field-tonight) is `/context/date/<ET day>`, which reads only the archive, so cbb is seeded there (the owner's choice, `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`). Producer: `seedCbbArchive` (`src/index.js`), awaited once per journalism tick
(every 15 minutes) for yesterday, today and tomorrow of the FIELD day. The rows are in a TABLE OF THEIR OWN, `cbb_games` (`src/cbb-archive.js`), and are served only to a caller that asks: `GET /context/date/<day>?include=cbb`. Declared in `src/seed-manifest.js` as `SEEDED_ELSEWHERE.cbb` (not a row of the cron's
`LEAGUES` table, which would also feed the journalism lines, the odds snapshot and the brief queue, and reads no per-row query); `scripts/check-seed-coverage.mjs` holds the declaration (the function must exist and be awaited INSIDE the journalism cycle; its live half compares the archive's rows with ESPN's played games BY EVENT ID, through the same query a consumer sends).

WHY NOT `regular_season_games`, and why opt-in (MEASURED 2026-12-02: the first version wrote that table through `/archive/game`, and an adversarial review ran the real readers over college rows): the archive's readers are written for the pro sports and many take a day's rows with no sport filter. With college rows
in that table the captured Arizona 97-63 LSU N Orleans final became the Phase 3 anomaly headline "Arizona routed LSU N Orleans 97-63 - 34-point margin" and three routine college blowouts "3 unusual finishes" at rarity 0.9; Night Stars went from 1 game to 31 (stars 1 to 4, close games 0 to 5); the morning report's first 16 recap games
were all college with 5 pro games present; the record-streak board ranked "Duke CBB 4" above "Lakers NBA 3"; the newspaper's `completed_games` held 40 college rows to 1 NBA; and the dead-hour backfills read every row of a date and call the model. A college slate is 15 to 76 rows a day against 10 for the NBA. A table nothing else reads
cannot do that, with no audit of readers that exist now or are written later. The DEFAULT `/context/date/<day>` response is byte for byte what it was (no cbb row, no read of the table, no new key): the lab, the playground and any other consumer see no change until they ask. `scripts/cbb-live-verify.mjs` checks the default response holds no CBB row on the deployed relay.

```
GET /context/date/<YYYY-MM-DD>?include=cbb     games.regular[]  = the day's other rows (as before), then the day's cbb rows in tip order (start_time, then event id)
  include   a comma-separated list, trimmed and lower-cased; 'cbb' is the only name that does anything; anything else is ignored. Without it the response is unchanged.
  A cbb row has EXACTLY the keys of a row in that response (id, sport, league, date, home, away, home_score, away_score, venue, streams, note, tags, crew, local_note, created_at, opening_odds, closing_odds, drama_peak, drama_arc,
  espn_event_id, went_to_ot, finalized_at, start_time, importance, inplay_odds, bsd_event_id, home_team_id, away_team_id, phase), the ones the table does not store null (the relay prices, scores and writes nothing about a college game):
  sport, league   'CBB'     the archive's label, NOT ESPN's 'NCAAM'
  id              CBB_<date>_e<ESPN event id>     follows the event: a game ESPN moves to another day keeps ONE row, with the new date and id
  espn_event_id   the bare ESPN event id as a string ('401921875'): the board's `espnEventId`, and the board's `id` without its 'espn:' prefix. THIS is the key that joins a card to GET /v2/games?sport=cbb, and the table's primary key
  home, away      ESPN's SHORT names ('UCLA', 'Duke', 'LSU N Orleans'). The board's side.name is the full displayName ('UCLA Bruins'): do not join on names
  home_team_id, away_team_id   ESPN's team ids as strings ('26'); the board's side.teamId
  phase           the event's season slug ('regular-season'), or the first competition note's headline when ESPN sends no slug
  note            ESPN's competition note for the game, trimmed (competitions[0].notes[0].headline: 'Players Era 16 - Bracket Final', "SEC/ACC Men's Challenge"), or null where ESPN sends none (measured 2026-12-03: 389 of 917 events across 18 dates carry one). It names the event a game is part of; it is NOT a statement that the game matters or that it is a tournament, and the relay classifies nothing (which notes count as stakes is the consumer's rule). Taken from the first note only, refreshed until the game is scored, never erased by a tick that lacks it. A row scored before the column existed is filled by the one-off scripts/college-note-backfill.mjs. The same field with the same source is written on CFB rows of regular_season_games (sport 'CFB', from 2026-12-03)
  venue, start_time, streams   as ESPN sends them (start_time 'YYYY-MM-DDTHH:MMZ'; streams the broadcast names joined by ', ' or null). Refreshed each tick until the game is final (ESPN lists tomorrow's games with placeholder times that resolve later); a value ESPN omits never erases one held
  home_score, away_score   null until the game is FINAL (both scores, and ESPN calling it over); then ESPN's numbers, and never revised here. A live game's row stays a skeleton (the live score is the board's)
  finalized_at    the engine's datetime ('YYYY-MM-DD HH:MM:SS', UTC) when the score arrived; first write wins
  created_at      the engine's datetime when the row was first written
  went_to_ot      null: cbb has no entry in the went-to-OT league map, so the value is unknown, not guessed
  _errors         a failed cbb read is named ({ source: 'cbb', reason }) and costs nothing else: the response is ok and the other rows are there
```

What is archived: ESPN's Division I board for the day, read with the same query the board uses (`groups=50&limit=400`: the default board is a featured subset, 11 of the 66 games on 2026-12-01). One row per ESPN EVENT. A game that has no row is written; a game not yet final is written again when ESPN's tip time, venue, broadcaster, date, names, team ids or season slug differ from the held row's (a
postponed game ESPN lists on its new day MOVES its row); a final is written with both scores; a scored row is never written again. A game ESPN lists `STATUS_CANCELED` (measured) or `STATUS_POSTPONED` (the name, not measured on this board) whose row has no score is DELETED, on that word only: an event ESPN does not list (a partial board) is never
deleted. An event ESPN lists on two days' boards in one tick is handled once, on the first. An event with no bare numeric id, or without two named sides, is not archived, and neither is a game ESPN calls over with a score missing (the next tick asks again). One D1 read per day (the held rows for that board's event ids, any day, at most 90 ids a statement) and one batched write (at most 50
statements a batch) when something changed; a tick with nothing new writes nothing. Bounded: the clock is checked before every read and every write, and after 25 s the function stops and says how many days it left (`deferredDays`). Postseason: every game is a `cbb_games` row, the NCAA tournament included (no `series_key`); March Madness is a later ask.

Archive failure never breaks the cycle (Rule 5): the call is in its own `try/catch`, and `seedCbbArchive` itself never throws.

Integration state (Rule 65): relay VERIFIED in-process over the real worker and a recording D1 (`scripts/check-cbbd-proxy.mjs`, with its mutants) and on a REAL SQL engine over multiple ticks (`scripts/check-cbb-archive-sql.mjs`, Node 22, its own workflow, with its mutants); the deployed archive and the isolation are read by `scripts/cbb-live-verify.mjs` (`v2-archive-seeded`,
`archive-default-isolated`) and by `seed-coverage.yml`'s live half for a past day. Consumer: field-tonight (it asks `?include=cbb`), in progress 2026-12-02. **jubilant-bassoon's copy of this file must be replaced by this one** (`contracts-identity-check.yml`).

## GET /v2/games?sport=cfb — the vendor's values on each side (CollegeFootballData.com, relay-owned, written 2026-12-04)

Producer: `cfbdBoard` and the functions it calls (`src/cfbd.js`), called from `handleV2Games` for `cfb` boards. The board itself is ESPN's, unchanged (`adaptESPNFootball`, see "the other boards" above); this section is what was ADDED. Item 4 of `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md`: the owner chose all three sources on 2026-12-03 ("Option A, B and C for item 4"). FORWARDED AS SENT: the relay adds, ranks, rounds and compares nothing, a neutral data vendor publishes these numbers, and they ride a pull, never a push (Rule 47 / ADR-002). Whether four numbers per team are the "reasonable portions of factual API Data" the vendor's Terms of Use section 4 allow on a public page is for human review (Rule 45); on 2026-12-12 the owner widened it to every field of the six ratings files ("every field in /ratings/adjusted and the CFBD ratings files. we want it all."; `docs/CC-CMD-2026-12-12-vendor-ratings-all-fields.md`); nothing here is a legal verdict. There is NO `/cfbd` route: the Terms bar a raw feed or proxy, so the numbers leave only through this board. Consumer: field-tonight (STAGED until it deploys; Rules 63, 74).

```
side (home and away of a cfb game)   gains two keys:
  teamId   string | null   ESPN's team id as sent, for cfb only ('228' style; the other football board, nfl, does not carry it)
  cfbd     { elo: number | null, spRating: number | null, spRank: number | null, fpi: number | null, conference: string | null, ratings: { elo: object | null, srs: object | null, sp: object | null, fpi: object | null, core: object | null, wepa: object | null } | null } | null
           present on every side exactly when the envelope's cfbd.ok is true; null for a side the join does not hold (a team the vendor has no row for, an FCS team, a team two rows claim, a side ESPN gave no id)
           elo       the vendor's own Elo model ('/ratings/elo' `elo`)
           spRating  SP+ rating as the vendor lists it ('/ratings/sp' `rating`)
           spRank    SP+ rank as the vendor lists it ('/ratings/sp' `ranking`); Elo and FPI carry no rank and none is computed
           fpi       FPI, listed by the vendor as third-party data ('/ratings/fpi' `fpi`)
           a value that is not a finite number is null; "7" is not 7 (nothing is coerced)
           conference  (added 2026-12-12) the vendor's /teams/fbs row's `conference` as sent, null when blank. This one is the TEAM TABLE's, not a rating row's: the five files elo, srs, sp, fpi and core carry the same conference for every team they join (138 of 138, 136 of 136 for srs), WEPA does not (below).
           ratings     (added 2026-12-12, the owner's order above) one entry per file, each the vendor's whole row for the team AS SENT, minus its identity keys `year`, `team` and `teamId`, or null (no row, an ambiguous name, a row `plainRow` refuses). The flat keys above are the same values and stay. Measured 2026-12-12 on a runner (`outbox/ratings-fields-probe-20261212T201037Z.json`, run 49020591508, season 2026), key paths per row (an object's children are listed after a dot; every leaf is a number, a string or null; no arrays anywhere):
             elo    conference, elo                                                                                  (138 rows)
             srs    conference, division, ranking, rating                                                            (268 rows; the join starts from the 138 team-table rows, so a row for any other name is never read)
             sp     conference, ranking, rating, secondOrderWins, sos, specialTeams.rating, offense.{ranking, rating, success, explosiveness, rushing, passing, standardDowns, passingDowns, runRate, pace}, defense.{ranking, rating, success, explosiveness, rushing, passing, standardDowns, passingDowns, havoc.{total, frontSeven, db}}   (139 rows: 138 teams and a `nationalAverages` row that has no conference and joins no team; about 21 of its 29 leaves are null in 2026)
             fpi    conference, fpi, efficiencies.{overall, offense, defense, specialTeams}, resumeRanks.{fpi, averageWinProbability, gameControl, remainingStrengthOfSchedule, strengthOfRecord, strengthOfSchedule}   (138 rows)
             core   conference, overall, offense, defense, offensePlays, defensePlays, modelVersion, throughSeasonType, throughWeek   (138 rows)
             wepa   conference, epa.{total, passing, rushing}, epaAllowed.{total, passing, rushing}, explosiveness, explosivenessAllowed, successRate.{total, standardDowns, passingDowns}, successRateAllowed.{total, standardDowns, passingDowns}, rushing.{lineYards, secondLevelYards, openFieldYards, highlightYards}, rushingAllowed.{...the same four}   (138 rows; also carries `teamId`, which is omitted like the others)
           What each number means (direction of better, scale, the week it runs through) is the vendor's definition; the relay does not interpret, round, rank or combine any of it. A key the vendor adds later rides without a change here, inside the bounds `plainRow` (src/cbbd.js) holds: depth 6, 200 leaves, strings of at most 200 characters, keys matching ^[A-Za-z][A-Za-z0-9]{0,63}$, null/boolean/finite number/string/object only; a non-finite number becomes null; an array or any other type refuses the WHOLE row. Each side gets its OWN copy (`structuredClone`).
           ratings.wepa.conference is the vendor's ABBREVIATION ('MWC', 'B12', 'MAC', 'SBC': 33 of 138 equal the team table's spelling, 105 differ), forwarded as sent; use `cfbd.conference` for a name that is the same on every side.
           ratings.srs is null for Charlotte and Troy: the SRS file lists each of those two names twice (136 of 138 FBS teams join exactly once), and an ambiguous name is refused, never resolved. Every other file joins 138 of 138.
           Size: about 1.9 KB more JSON per side (per team: elo 37 B, srs 69, sp 487, fpi 276, core 183, wepa 839, measured without identity keys), so a full Saturday board of about 110 sides is roughly 250 to 300 KB before compression.

envelope.cfbd   { ok: true, season: number, at: string | null, source: 'api.collegefootballdata.com', credit: 'Data provided by CollegeFootballData.com.', sides: number, joined: number }
                { ok: false, why: string, season?: number }        no side carries a cfbd key
  season   the vendor's `year`: the year the season STARTS (January to June belong to the season that began the year before: 2026-12-04 and 2027-01-10 are both 2026)
  at       the EARLIEST of the six ratings reads' stamps (X-FIELD-Data-Written-At; three until 2026-12-12), as ISO text, or null when any of them does not say (unreadable is UNKNOWN, never now)
  sides    how many sides the board had; joined how many of them carry a non-null cfbd
  why      date-not-a-day (the date is not YYYY-MM-DD),
           not-the-current-season (the board's day is not in the current season; only the current season is served, with `season` the board's own),
           cache-missing | cache-unreadable (the KV binding is absent, or cannot be read: not a miss, the vendor is NOT asked),
           building (the join map is not in KV and the vendor took longer than the board may wait: `CBBD_BOARD_WAIT_MS`, 3000 ms; the board is served without values at once and the build goes on in the background, so a verifier waits and asks once more),
           teams-<code> | elo-<code> | srs-<code> | sp-<code> | fpi-<code> | core-<code> | wepa-<code> where <code> is what the cbbdServe path (src/cbbd.js, the keyed in-process read) answers for that read (key-missing, key-invalid, limiter-missing, limiter-unreadable, rate-limited, 401, 403, 429, 404, 502, not-json) or not-json / not-an-array for a 200 body that is not a list,
           no-teams-for-season (the join came out empty),
           error (a thrown error; only its name is logged).
```

JOIN (measured, not assumed; `outbox/cfbd-source-probe-20261204T181458Z.json`, run 47395614375, season 2026, ESPN's own boards for 2026-11-14, -21 and -28): a side's ESPN team id = the vendor's `/teams/fbs` `id` (130 of the 134 distinct board teams matched, none twice; the 4 that did not are FCS: Chattanooga, Wofford, Tennessee Tech, Samford), then that team's `school` = a rating row's `team` EXACTLY (Elo 138 of 138 rows, FPI 138 of 138, SP+ 138 of 139: the other row is `nationalAverages`, no team). The rating rows carry no team id, which is why the team table is read. A team id two rows hold, a school name two team rows hold, or a name two rating rows hold is refused (null), never resolved.
SOURCE: the same keyed, KV-cached, rate-limited path the college-basketball board uses (`cbbdServe` in `src/cbbd.js`; the one key `CBBD_API_KEY`, which the probe showed authorises CFBD; ONE pool of 75,000 calls a month shared by both vendors; no uncached fallback), for the CURRENT season only, so the URLs are fixed: seven a season (`/teams/fbs` cached 24 h; `/ratings/elo`, `/ratings/srs`, `/ratings/sp`, `/ratings/fpi`, `/ratings/core` and `/wepa/team/season` cached 6 h; four reads until 2026-12-12). Each file's row costs one metered call (measured 2026-12-04 through the vendor's free `/info`, `outbox/cfbd-source-probe-latest.txt`: `consumed=1` for each of the seven). The build is all-or-nothing: if any read fails the board says `cfbd: { ok: false, why }` and carries no cfbd values. A season with no rows answers 200 `[]` on every one of the nine reads (measured 2026-12-12, run 49020891162, season 2028, `outbox/ratings-fields-probe-20261212T201331Z.json`), so an empty season builds a board with null ratings, not an error. The join is kept in KV as a compact map (key `cfbd-board:v2:<season>`, one hour; v1 until 2026-12-12 and an entry under it is never read), so a board request is one KV read. `cfbdWorstCaseMonthlyCalls()` is the ceiling (1,550 a month since 2026-12-12: 2 seasons x 31 days for the team table plus 6 files x 2 x 124 refreshes; 806 before) and is ADDED to the college-basketball table's in the shared pool (about 14,100 of 75,000 in all).
CREDIT: the vendor asks for "Data provided by CollegeFootballData.com." where its data is shown; the board carries it as `envelope.cfbd.credit` and the consumer shows it.
NOT SERVED: nothing of the six ratings files is withheld since 2026-12-12 (the owner's order above). Elo, SRS, SP+, FPI, CORE and WEPA all ride in `ratings`; what stays out is the vendor's other endpoints (games, plays, drives, lines, recruiting and the rest), none of which this board reads.

Integration state (Rule 65): relay VERIFIED in-process (`scripts/check-cfbd-board.mjs` with its mutants `scripts/mutate-cfbd-board.mjs`; the key leaves nowhere, `scripts/check-cfb-sinks.mjs`); the DEPLOYED board is read by `scripts/cfb-live-verify.mjs` (workflow `cfb-live-verify.yml`, dispatch-only; check `cfbd-values`): run 47418358296 on the relay deployed by run 47411989396, 7 of 7 PASS on 2026-11-28 (53 games, 106 of 106 sides joined; `outbox/cfb-live-verify-latest.txt`). Consumer: field-tonight (`src/Cfb.fs`; the Dossier's Ratings block and four rows on the Stats card), built and deployed in `ffa5ef0` AFTER that live check (ATOMIC-A) and read on the deployed page by its probe, run 47419780187: PASS on two games, the rows equal to the board's. **jubilant-bassoon's copy of this file must be replaced by this one** (`contracts-identity-check.yml`); field-tonight keeps no copy.

## GET /cbbd/<path> — REMOVED 2026-12-12 on the owner's direct order (it was CollegeBasketballData, keyed and cached, admin bearer only; written 2026-12-02)

Producer: none. The `pathname.startsWith('/cbbd/')` block of `src/index.js` and its entry in `src/route-provenance.js` are deleted. `cbbdUrl` and `cbbdServe` (`src/cbbd.js`) stay, called in-process by `cbbdFetch` for the college-basketball board's values (`GET /v2/games?sport=cbb`, the `cbbd` block and the `cbbd` field on each side, above) and, through it, by `src/cfbd.js` for the college-football board (`GET /v2/games?sport=cfb`, above). Nothing in this file is promised about a `/cbbd` URL.

What a request to `/cbbd/<anything>` gets now (asserted by `scripts/check-cbbd-proxy.mjs` R26, R26b and R26c through the real worker, and by `cbb-live-verify.yml` checks `cbbd-route-gone-admin` and `cbbd-route-gone-anonymous` against the deployed relay):

```
403  text body 'Path not allowed'    X-RELAY-Error: path-not-whitelisted
```

The same answer with the admin bearer and without it: the request reaches the `/nba/*` catch-all at the end of the fetch handler, no code of the old route runs, and nothing is read from KV, spent from the limiter or asked of the vendor. It is a 403, not a 404: the catch-all refuses a path that is not on its allow-list.

Consumer: none. No client called it (probed 2026-12-12 with `git grep /cbbd` in field-laboratory, field-relay-nba, jubilant-bassoon, field-tonight and field-playground, outside `docs/`, `outbox/` and `HANDOFF.md`: the only mention outside this repository is jubilant-bassoon's copy of this file).

WHY: the owner ordered the route deleted ("Delete the /cbbd/* route", 2026-12-12), after an earlier answer of "leave" on 2026-12-12 that this order supersedes. The vendor's Terms of Use bar a raw feed, a proxy and access to stored raw API responses (sections 2 and 5) and allow private server-side caching and normalisation and displaying reasonable portions of factual data as part of a larger product (section 4); the owner's reading of them is recorded as theirs in `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`, and this file makes no legal assessment of it (Rule 45). The cache, the limiter, the key handling and the board's values were kept; their design is described at the top of `src/cbbd.js`.

## GET /v2/games?sport=aflw — the AFLW board (aflapi.afl.com.au, written 2026-11-23)

AFLW is not on ESPN (core `australian-football/leagues` lists `afl` only, runner probe 2026-11-22), so this board is the AFL's own API: `https://aflapi.afl.com.au/afl/v2`, competition 3 ("NAB AFLW"), read
with two edge-cached GETs (the season list, 3600 s, then the season's matches at `pageSize=200`, 30 s), pull only. Producer: `adaptAflapi` and the `aflapiSource` branch of `handleV2Games` (`src/index.js`).
The decision to use this source is `docs/CC-CMD-2026-11-22-aflw-live-source.md` (G0, ruled 2026-11-23); `scripts/check-v2-games-aflw.mjs` holds the shape.

```
200 { sport: 'aflw', date, games: FieldGame[], count, source: 'aflapi', ts }     date is the ET calendar day of each game's kickoff (fieldDayOfInstant, the archive's date key)
200 { sport, date, games: [], count: 0, source: 'aflapi', note: 'no <year> season on aflapi', ts }     aflapi lists no season for the request's year (an honest empty answer, with the off answer below and a day with no match)
200 { sport, date, games: [], count: 0, source: 'aflapi', note: 'aflw feed switched off', ts }     the owner's switch is on (below): nothing was asked of aflapi
502 { error, sport, date }     an aflapi non-2xx, a thrown fetch, a 200 that is not JSON, a paginated answer, or a status the adapter has not been shown. NEVER an empty slate.

FieldGame: { id: 'aflw:<aflapi match id>', aflapiMatchId, sport: 'aflw', league: 'AFLW', state, start (ISO, Z), home: { name, abbr, score }, away: { name, abbr, score },
             periodNum: 0, periodLabel: 'NS' | 'F', clock: '', venue }
  espnEventId   ABSENT. The game is not on ESPN. As NHL's, the laboratory joins an id-less feed game to a card by the card's two club names.
  state         STAGE 1 (2026-11-23): 'pre' for aflapi status SCHEDULED, 'final' for CONCLUDED. Added 2026-11-27: 'pre' for UNCONFIRMED_TEAMS (read that day: the deployed route answered a 502 naming it for match 9081, the Grand Final, about six
                hours before its start), 'pre' for CONFIRMED_TEAMS (read at 08:41Z on the Grand Final day, about four minutes before the start) and 'live' for LIVE (read at 08:58Z, 13 minutes in; the captures are
                field-relay-nba `outbox/aflapi-aflw-gf-9081-20261127T0841Z.json` and `...T0858Z.json`). Any other status string (POSTPONED, CANCELLED, any word between LIVE and CONCLUDED) is a 502 naming it and the match id,
                until it is read. A LIVE item carried NO score object, no period and no clock key, so a live game is served with both scores null and empty periodNum 0, periodLabel '' and clock '' (unknown: not 'NS', the game has started).
  home.score, away.score   aflapi `score.totalScore` (points: goals x 6 + behinds), a number once the match has a score object, else null. A SCHEDULED item has no score object.
  periodNum / periodLabel / clock   the contract's empty values ('NS' before, 'F' after, ''), because no period or clock key exists on a SCHEDULED, CONFIRMED_TEAMS, LIVE (13 minutes in, 2026-11-27) or CONCLUDED aflapi item (read on 8988 and 9081, detail path included). A live game's periodLabel is '' and not 'NS'.
                Whether a later point of a live match carries one is read by the remaining Grand Final captures (CC-CMD Task 1).
```

Two owner-set Worker secrets, both optional, both approved 2026-11-27 (`outbox/ADR-004-aflapi-afl-com-au-source-acceptance-2026-11-27.md`, `docs/CC-CMD-2026-11-22-aflw-live-source.md` Task 6). Neither changes the body of a served board; each adds one response header word, never the secret's value:
`X-FIELD-Aflapi-Contact: set | unset | invalid` on a served board (the 200 with games and the 200 'no season' note; not the 502, not the off answer). `AFLAPI_CONTACT` is one plain address (`isPlainAddress`, the shape the Squiggle contact uses): `set` = the User-Agent of both reads is `FIELD/1.0 - <address>`
(trimmed, address last), `unset` = `FIELD/1.0` as before, `invalid` = set but not one plain address, none sent. `X-FIELD-Aflapi-Feed: off` on the off answer only (absent otherwise). `AFLW_FEED_OFF`: any non-empty value but `0`, `false` or `no` (trimmed, case-insensitive) is off, so a typo fails closed; off = the 200 above with `note: 'aflw feed switched off'`,
zero requests to aflapi, and `seedAflwArchive` reads nothing and writes nothing (its result says `off: true`); cards already in the archive stay. The off answer is cached 60 s (`Cache-Control: public, max-age=60`, which sets how soon a flip back to on shows to a client that caches) and carries the CORS header. A client that reads `games` sees an empty slate, the same shape as the 'no season' answer, so no client reads anything new: the laboratory's consumer code needs no change, and jubilant-bassoon's copy of this file is the same file (`contracts-identity-check.yml`), synced in the same session. A secret added in the Cloudflare dashboard takes effect when the owner presses Deploy there; `wrangler secret put` deploys at once. A value that is not a string (a dashboard JSON variable, a `[vars]` boolean) is read as its text, so `true` and `1` are off and `false` and `0` are not. Producers: `aflapiContactState`, `aflwFeedOff` (`src/index.js`);
checks `scripts/check-v2-games-aflw.mjs` (A17-A21) and `scripts/check-aflw-archive-seed.mjs` (S12-S13).

Observed (Rule 73), 2026-11-27 about 02:45Z, `probe_relay_route` on the deployed relay before this change: `/v2/games?sport=aflw&date=2026-11-27` answered HTTP 502 `aflapi status "UNCONFIRMED_TEAMS" is not mapped (match 9081); only SCHEDULED and CONCLUDED have been read`: the Grand Final's status had moved off SCHEDULED, about six hours before the 08:45Z start.

Observed (Rule 73): `html_probe` from a Cloudflare Worker IP, 2026-11-22 and 2026-11-23: match 9081 (the 2026 Grand Final, `SCHEDULED`, `utcStartTime` `2026-11-27T08:45:00.000+0000`), matches 8988 and 8884 (`CONCLUDED`, with
`score.totalScore`), the season list (11 seasons, `2026 NAB AFLW Season` is id 96); real bodies in `outbox/aflapi-aflw-fixtures-20261123.json`. NOT observed: any live aflapi match, so no live status string, period or clock;
a match with a postponed or abandoned status; a finals match that went to extra time.

Archive rows (from 2026-11-23, `seedAflwArchive`, Task 3 of the CC-CMD): the journalism cycle writes each AFLW match through `/archive/game` for today's FIELD slate and the next three ET days, so
`/context/date/<ET day>` lists it in `games.regular` (or the route's equivalent): `sport` and `league` `AFLW`, `id` `AFLW_<date>_<home>_<away>` (the route's name scheme), `espn_event_id` `aflapi:<aflapi match id>`
(NOT an ESPN id; golf's `golf_<event>` is the precedent for a synthetic there), `home` and `away` the aflapi team names, `start_time` `YYYY-MM-DDTHH:MMZ`, scores null until the match is `CONCLUDED`, then its points.
The laboratory joins such a card to the feed above by the two club names, as it joins NHL. Not yet read on the deployed relay: that is the CC-CMD's done condition D2b.

**The laboratory's copy must be synced** (ATOMIC-A), relay first: the lab adds `Sport.AFLW` and the live key `aflw` after this board is deployed and read (CC-CMD Part B). **And jubilant-bassoon's copy of this file**
must be replaced by this one in the same session (`contracts-identity-check.yml` fails the relay's push otherwise).


---

---

## GET /journalism/tonight (alias /journalism/brief) — the slate brief for the current FIELD date

Producer: `src/index.js`, the route `pathname === '/journalism/tonight' ||
pathname === '/journalism/brief'`. Backing KV key `journalism:<getFieldDateKey()>` in
`FIELD_JOURNALISM`: `getFieldDateKey` (`src/field-date.js`) is the ET date with a 4am ET
rollback, and `handleJournalismCycle` (cron `*/15`) writes the key with
`expirationTtl: 86400`.
Consumer: jubilant-bassoon `src/legacy/field.js`, `fetchPrerenderedJournalism()`,
reached from `initFIELDBrief`.

```
GET /journalism/tonight →
  200 { brief: string, generatedAt: number, contextHash: string, gameCount: number,
        cycleId: string, proseScore: number, clicheCount: number }
        the stored object, verbatim; generatedAt is milliseconds since the epoch.
        Cache-Control: public,max-age=<max(0, 900 - age)>
        X-Journalism-Age: <age>s       X-Journalism-Cycle: <cycleId>
        (age = seconds since generatedAt, rounded)
  200 { brief: null, generatedAt: null }
        NO BRIEF FOR THIS DATE KEY YET. The documented empty answer, not an error.
        Cache-Control: public,max-age=60
  503 { error: 'not configured' }
        FIELD_JOURNALISM is not bound.
```

**When the empty answer is given.** `handleJournalismCycle` writes the key in live hours
only (`isLiveHours`: UTC hour ≥ 10 or ≤ 2). A new date's key therefore does not exist from
the 04:00 ET rollover (09:00Z in winter, 08:00Z in summer) until the first live-hours cycle
writes it, and the route answers the empty body for that whole stretch; before the
rollover the previous date's key (24-hour expiry) is still served. The `900` in the
Cache-Control line is `JOURNALISM_TTL_SECS`, the response's cache budget. It is not the
key's life. All of this paragraph is read from the source; the two instants below are the
measurements.

Observed (Rule 73), 2026-12-04, `probe_relay_route` on the deployed relay, a 200 both
times: at 09:52Z `{"brief":null,"generatedAt":null}` (33 bytes); at about 10:05Z the seven
keys above (840 bytes), `generatedAt` 1796378422971, which is 10:00:22.971Z. The response
headers were not observed (that tool returns status, content type and body): they are
read from the source.

**Consumer rule.** `fetchPrerenderedJournalism()` accepts exactly
`{ brief: null, generatedAt: null }` as "no brief now": it returns null, records no field
error and does not cache the answer, so the next call asks again. Any other 200 without a
usable `brief` (no `brief` key, a null brief with a `generatedAt`, an empty string, a JSON
null body), any non-2xx status and any body that is not JSON is still recorded as a
`journalism:prerendered-fetch` field error. A change to the empty answer's shape (for
example `{ brief: null }` alone, or a non-200 status) must be paired with the client's
change in the same session: until it is, every page load in that stretch fills
`window._fieldErrors`, which Layer 3's F04 reported on 2026-12-04 (run 47308003821).

**jubilant-bassoon's copy of this file must be replaced by this one in the same session**
(`contracts-identity-check.yml`).


---

## GET /journalism/game/{eventId} — per-game brief lookup

Producer: `src/index.js` ~L12906 route handler; backing KV key written by
the `JOURNALISM_QUEUE` consumer's `game-brief` branch (`src/index.js`,
`async queue()`) and by `enqueueNHLBriefs`'s own pre-enqueue dedup check in
`handleV2Games`. The NBA CDN board's `enqueueNBABriefs` was removed on
2026-10-24 with that board (see the NBA board section below).
Consumer: jubilant-bassoon `scripts/night-owl-email.js`'s `fetchRelayBrief()`
— confirmed via direct source read (`mcp__FIELD_Handoff__read_source`,
2026-07-15), not assumed.

```
GET /journalism/game/{eventId} → { brief: string | null }
  eventId MUST be the bare, unprefixed ESPN numeric event id (e.g. "760424",
  not "espn:760424" / "nhl:760424" / "nba:760424"). Confirmed live 2026-07-15
  against the real client call site:
    fetch(`https://field-relay-nba.jeffunglesbee.workers.dev/journalism/game/${espnEventId}`)
  where espnEventId is a raw ESPN scoreboard event id, never sport-prefixed.
  Route strips non [a-zA-Z0-9_:-] characters from the path segment and does
  a direct KV get on `brief:game:{eventId}` — no normalization, no fallback
  lookup across shapes. {brief: null} on any miss (never an error status).
```

**Write-side id shape — CC-CMD-2026-07-15-brief-game-kv-id-convention (fixed
2026-07-15):** every real writer of the backing `brief:game:{id}` KV key
strips its own internal sport-tag prefix (`espn:`/`nhl:`/`nba:`) before
building the key, via `stripKVIdPrefix()` (`src/index.js`, defined next to
`canonicalizeWC26Sport`) — applied only at the KV-key-construction point;
`job.eventId` / `g.id` / the `briefs.game_id` D1 column keep their original
prefixed values everywhere else. Before this fix, WC26/NHL/NBA game briefs
were silently unreachable via this route (real briefs existed in KV, but
under a prefixed key the client's bare-id request never matched) — MLB/WNBA/
other sports flowing through `handleJournalismCycle`'s generic per-league
loop already used bare ids and were unaffected.

**Known gap, deliberately not fixed in this pass:** Golf's KV key
(`golf_{eventId}_R{roundNum}`, `src/index.js` ~L6927) is not a
`{prefix}:{id}` shape `stripKVIdPrefix()` recognizes, and its round suffix
is functionally load-bearing (distinguishes R1–R4 recaps for the same
event) — collapsing it to match the client's round-agnostic bare-id request
needs its own dedicated look, not a rushed change under this dispatch.
`/journalism/game-complete`'s GameDO-sourced `gameId` (`src/game-do.js`,
set from a client-supplied WebSocket query param) was also left unverified
— not confirmed against real client code in this session.

**The stored value, and what the route serves (2026-12-22, owner: "Mid game text is
not a recap but should be kept"):** the route answers the stored `brief:game:{id}`
value as written, so the keys beyond `brief` are served too. The value is
`{ brief, generatedAt, contextHash, sport, home, away, cycleId, isFinal }`, written
by the `JOURNALISM_QUEUE` consumer and, for a finished game only, copied back from its
`briefs` row (below). `isFinal` is `true`, `false` or `null`: the
game's state WHEN THE TEXT WAS WRITTEN (the `job.isFinal` that also types the
consumer's own `briefs` row; `null` when the job did not say). It is not the game's
state now. The `/archive/game` KV capture types the row it files by it, so a text
written in play is filed as `game_live` even when the game has ended since; a value
with no `isFinal` (a raw string, or an entry written before the field existed, gone
within the one-hour KV TTL) is typed by the game's state now as before. Additive:
the client reads `brief` only (jubilant-bassoon `src/legacy/field.js`, the four
`/journalism/game/` call sites, read 2026-12-22 at `origin/main`), so nothing there
changes; the client's copy of this file must be synced.

**A finished game's recap is written once (2026-12-27, owner: "fix the excess recap writing";
`src/stored-recap.js`).** The stored value lives 3600 s. When it has expired and the game's
`briefs` row (`game_recap_{sport}_{eventId}`) holds a `context_hash` equal to the hash of the
input the writer would be given now, the cron's per-game loop and the NHL finals path of
`GET /v2/games` put the row's text back instead of asking for a new one. A value put back this
way has `cycleId: null`, `isFinal: true`, and `generatedAt` = when the row's text was written
(`updated_at`, else `created_at`), so it can be older than an hour. The route's `Cache-Control`
is `public,max-age=3600` for any value with `isFinal: true`; for every other value it is still
`3600 - age`. A different hash, no row, or a failed read asks for the brief as before.

**What that hash is of (2026-12-28, owner: "push without rewriting").** The cron's: the game's
status and score. The NHL finals path's: `f1:` and a hash of the two teams, the score and the
three stars, not of the writer's instructions. An NHL row without the `f1:` mark was written
before this and is put back whatever hash it holds, and so is any stored NHL row when the three
stars cannot be read. Changing the instructions therefore writes no finished recap again. A
value put back carries the row's own `context_hash` as `contextHash`.

**The World Cup writer (2026-12-28, owner: "Yes to both").** The path of `GET /v2/games?sport=wc26` for a finished group match
puts a stored `game_recap_wc26_{eventId}` row back on the card instead of asking for a new one. Its hash is `f1:` and a hash of
the two teams and the score; a row without that mark is kept whatever it holds. Nine matches have no such row and hold
their finished recap under an older row id (`WC_RECAP_UNDER_OLDER_ID` in `src/index.js`); the writer puts that row back too.
It looks under no other row id.

**One hockey game, one recap (2027-01-02, open decision B5; owner 2027-01-01: "B1-B5, picks approved"; `src/stored-recap.js`
`restoreTwinRecap`).** One NHL game's final recap can be stored under three row ids, by three writers that do not read each
other's rows (`src/nhl-final-recap.js` `nhlRecapRowIds`): the NHL finals path of `GET /v2/games` files
`game_recap_nhl_nhl:{NHL number}`, `POST /journalism/game-complete` (GameDO) files `game_recap_nhl_{NHL number}`, and the cron's
per-game loop files `game_recap_nhl_{ESPN event id}`. The first two share the stored value `brief:game:{NHL number}`; the loop's
is `brief:game:{ESPN event id}`. Measured 2027-01-02 from the relay's day feed for the 13 days with games from 2026-12-18 to
2027-01-01: 96 finished games, 164 recap rows; 46 games had one recap, 32 had two, 18 had three.

The rule: a writer that has no recap row of its own for a finished game, and finds a recap stored under another of the game's
ids, writes nothing. The oldest stored text among those ids is put on that writer's stored value, with `cycleId: null`,
`isFinal: true`, `generatedAt` = when that row's text was written, KV metadata `restored: true`, for 3600 s. Its `contextHash`
is the asking writer's own hash where that writer compares its stored value by hash (the cron's loop, and the queue consumer
with `job.gameHash`), and the stored row's `context_hash` at the NHL finals path's enqueue site, whose rule for a stored value
is that it exists. A writer whose own row is stored is not a second writer: "A finished game's recap is written once" above
decides for it as before, so the NHL finals path still writes its recap again once when the three stars arrive, and a changed
score still writes. No row is deleted or changed: a game written two or three times before this rule keeps its rows.

Where it is asked: at the NHL finals path's enqueue site; at the cron loop's enqueue site, for a finished NHL event; and twice
in the queue consumer, for a job with `isFinal: true` that carries `twinRecapIds` (below), before the writer is called and once
more before the text is stored. A job dropped at the second ask has made its proxy calls, stores nothing and leaves no
`prompt_records` row, as a refused in-play brief does. `POST /journalism/game-complete` still queues every time (the ruling of
`docs/CC-CMD-2026-07-12-completion-trigger-close.md`, kept); the consumer decides.

How the loop learns the NHL number: from ESPN's event (finished, the two clubs' `shortDisplayName`, the loop's day) and the
NHL's score board for that day (`/v1/score/{date}`, served from a copy up to 300 s old, read at most once a tick and only when
a finished hockey game is about to be asked for), by the two clubs and the date alone (`nhlNumbersByEspnEvent`). The NHL's
state and score are not asked, so a copy of the board that still shows the game in play names the same game. An event that
cannot be paired (the board was not read, no game of that date fits, two fit) is asked for as before.

Two other readers of the stored value leave a `restored` value alone, so a copy is never filed as a new row: the recap capture
inside `POST /archive/game`, which also files no `game_recap_nhl_{NHL number}` row while `game_recap_nhl_nhl:{NHL number}` is
stored, and `GET /integrity/game-briefs`.

```
job (queue message, type 'game-brief')   twinRecapIds?: string[]   /* the other briefs row ids this game's final recap can be stored under; optional */
```

Who sends `twinRecapIds`: `nhl-final` (always: the bare-number id, and ESPN's id when the game has a verified ESPN twin),
`cron-game` (a finished NHL event whose NHL number was found), `game-complete` (sport `nhl` and a game id of the NHL's form,
`20` and eight digits). No other job carries it, and the consumer asks nothing of a job without it.

Not covered, with the measured size of each: (1) when the loop writes first (22 of the 96 games), the NHL finals path and GameDO
skip, and the game keeps the loop's text (median 50 words against 81, and no three stars); (2) a completion job that arrives
after the loop's recap and before any recap under the NHL number is still written, because GameDO names the game by the NHL
number only (0 of 96); (3) an NHL finals game with no verified ESPN twin cannot see the loop's row (0 of 96); (4) the capture
inside `POST /archive/game` can still file a second row in the moment between the consumer's write of the stored value and its
write of the row (not measured). Verification: `scripts/check-stored-recap.mjs` (200 rows) and
`scripts/mutate-stored-recap.mjs` (98 breaks, each caught). The client's copy of this file must be synced.

**A game that has not started is written again only when the writer would be given other facts (2026-12-29, approved by the
owner; `src/stored-pre-game.js`).** For a game whose ESPN state is `pre`, the cron's per-game `contextHash` is the state hash,
then `|f:`, then 16 hex digits of a SHA-256 of the whole prompt, with the odds provider's name reduced to lower-case letters and
digits first ("Draft Kings" is "DraftKings"). Where the cron would ask for the brief again (the stored value has expired, or the
state hash has changed) and the `briefs` row `game_live_{sport}_{eventId}` holds that same `contextHash`, the row's text is put
back with `cycleId: null`, `isFinal: false` and `generatedAt` = when the row's text was written, which can be more than an hour
ago (`Cache-Control` is then `max-age=0`). A different hash, no row, or a failed read asks for the brief as before. A game in play or over keeps the state
hash alone. The state part of a `contextHash` is what stands before `|f:`.


---

## ESPN per-sport event source (summary endpoint)

Producer: ESPN `site.web.api.espn.com/apis/site/v2/sports/{path}/summary?event={id}`
Consumer: relay recap/brief generation (ask 5, CC-CMD-2026-08-20-brief-data-quality)

**There is no single container. Each sport puts scoring events somewhere
different, and the three probed independently disagreed.** Verified 2026-08-21
against real finalized events (Rule 73 context: one completed event per sport;
NBA/NHL ids came from the ESPN scoreboard for 2026-01-15 because both are out of
season in D1 in August).

| sport | ESPN path | container | filter | prose field |
|-------|-----------|-----------|--------|-------------|
| soccer | `soccer/{league-slug}` | `keyEvents` | `scoringPlay === true` | `text` |
| MLB | `baseball/mlb` | `plays` | `scoringPlay === true` | `text` |
| NBA | `basketball/nba` | `plays` | `scoringPlay === true` | `text` |
| NHL | `hockey/nhl` | `plays` | `scoringPlay === true` | `text` |
| NFL | `football/nfl` | `scoringPlays` | *(all items are scoring)* | `text` |

`keyEvents` is ABSENT for MLB, NBA, NHL and NFL. `plays` is ABSENT for soccer and
NFL. `commentary` exists for soccer only. **Do not read a container without
checking the sport** — every one of these absences was measured, not assumed.

Verbatim samples, one per sport:

```
soccer  "Goal! Shamrock Rovers 1, KuPS 0. Enda Stevens (Shamrock Rovers) right
         footed shot from the centre of the box to the centre of the goal."
MLB     "Walker homered to center (407 feet), Wetherholt scored and Herrera scored."
NBA     "Paolo Banchero makes driving layup (Anthony Black assists)"
NHL     "Cole Caufield Goal (22) Wrist Shot, assists: Noah Dobson (21)"
NFL     "Woody Marks 20 Yd Run (Ka'imi Fairbairn Kick)"
```

### Read `text`, not the structured participant fields

Soccer `participants[]` entries are `{athlete:{id,displayName}}` with **no role
field**; role is positional (`[0]` scorer, `[1]` assister). Measured across 18
goals: the assister is structurally present on only 8 of 14 assisted goals, while
`text` carried it 14/14. NBA and NHL `text` likewise names assists inline.
Structured names also disagree with the prose ("Dali" vs "Dalisson De Almeida").

Use `participants[0].athlete.id` for stable joins. Not as a prose source.

### Scoring-item volume differs by an order of magnitude

Per completed event: NFL 8, NHL 8, soccer 2–4, MLB 11, **NBA 119** (every made
basket is a scoring play). A generator that concatenates scoring items will
produce a usable paragraph for four sports and an unusable wall for basketball —
NBA needs selection, not enumeration.

### Cost

One summary fetch per game **at finalization**, not per cron tick: ~28 calls/day
against a 14-day mean of 28 games/day. Per-tick would be 2,688 calls / 790 MB.
Payload sizes measured: MLB 1,082 KB, soccer 301 KB. Rule 78 applies — replicate
the existing `cacheEverything` + TTL pattern.

### Soccer near-miss enrichment — ADOPTED

`commentary` carries `Shot Off Target`, `Shot Hit Woodwork` and `Foul` events
that `keyEvents` does not contain at all. Availability measured over 20 fixtures:
**12 rich-tier (98–129 commentary items, 5–16 near-misses), 8 sparse-tier (18–29
items, 0 near-misses)** — a clean bimodal split with nothing in between, so
`commentary.length >= 60` identifies a rich fixture before parsing.

Enrichment therefore fires on ~60% of soccer fixtures. Recaps use near-miss items
where present and degrade to goals-only where not. The same tier governs whether
`participants[1]` is populated (sparse: 0/6 assists structured; rich: 8/8).

`keyEvents` and `commentary` **overlap; neither is a superset** — verified by
per-item id join across 6 fixtures. `keyEvents` uniquely holds substitutions and
period markers; `commentary` uniquely holds near-misses. All goal items appear in
both (0 missing across 6 fixtures), so the goal read path is unaffected.

#### BUILT 2026-08-24 — the block shape, and one correction to the framing above

**"Near miss" was the wrong name for most of this.** ESPN has exactly one type
for a shot that missed — `Shot Off Target` — and it covers a tap-in skied over
the bar and a speculative 35-yarder identically. Nothing in the type separates
them. Only `Shot Hit Woodwork` is a genuine near miss. Pooling them under one
heading licenses "they came close again and again" as a description of wild
shooting: a claim invented by the label rather than supported by the source.

The block therefore emits two labelled groups and says so in its own text:

```
[MATCH EVENTS]
P1 12' — Goal! Arsenal 1, Chelsea 0. Saka.
P2 58' — Goal! Arsenal 1, Chelsea 1. Palmer.
P2 88' — Goal! Arsenal 2, Chelsea 1. Havertz.

Hit the woodwork:
34' — Rice hits the left post.
90' — Havertz rattles the crossbar.
Attempts off target:
70' — Attempt missed. Saka shoots wide.
(None of the above are goals. An off-target attempt is not a near miss — do not
describe these as chances that nearly scored.)
(3 of 16 attempts — woodwork first, then the latest.)
```

**Fouls are excluded** despite being in the same container. A foul is not an
attempt, there are dozens per fixture, and the budget is better spent on the
woodwork line.

**Attempts never enter `selectScoringPlays`.** That selector ranks by running
score and an attempt carries none, so a merged list falls to `items.slice(-8)`.
Measured on a 3-goal, 16-attempt fixture that **dropped the opening goal** and
labelled 19 items "scoring plays" when 16 were misses — strictly worse than
goals-only. Attempts are a separate appended section; `formatMatchEvents(items)`
with no second argument is byte-identical to its pre-enrichment self for every
sport.

**Cap 3, and it is measured, not chosen.** `match_events` declares 200 tokens and
the assembler silently drops any block over `budget * 1.5` = 300 — which presents
as a brief with no events at all, not a long one. Worst realistic fixture:

| cap | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|
| tokens | 167 | **214** | 255 | 297 | 338 (over) |

`remaining` is decremented by ACTUAL tokens, so a 338-token block would leave
`fpl_match_events` (~98 real tokens, authoritative for EPL goals/assists/cards/
saves/bonus) unable to fit. Raising the declared budget was the wrong lever: it
widens the drop ceiling without creating room in the 600-token total. The volume
is carried by the count note instead — "(3 of 16 attempts)" costs four tokens
where fourteen more lines of ESPN prose cost a hundred and twenty.

**Every woodwork item survives the cap**, even past it. A fixture with five posts
is the fixture most worth describing.

**Tiering counts attempts directly, not `commentary.length >= 60`.** The length
threshold is a correlate measured over 20 fixtures; the array is already in hand,
so counting the thing itself cannot mis-tier when ESPN changes how chatty its
commentary is. The raw item count is still reported in the note so the bimodal
claim stays checkable against live data.

**A fixture with no attempt data says so, as missing data**: "(No shot detail
available for this fixture — goals only. This is missing data, not a quiet game:
do not infer that few chances were created.)"

Guard: `scripts/match-events-check.mjs`, 44 assertions (was 25, none removed).



### WNBA, and the EPL slug — second measurement, 2026-08-23

The table above was measured 2026-08-21 on one event per sport. Re-probed
2026-08-23 through the relay's own `/espn-summary` proxy against finalized games
FIELD had actually briefed, with event ids taken from `/archive/query`'s
`game_id` (Rule 73 conditions: completed games, August, so NBA and NHL are out of
season and were NOT re-measured — their rows above stand on the 2026-08-21
scoreboard probe alone). Artifact:
`outbox/scoring-containers-2026-08-23T05-58-*.json`.

| sport | ESPN path | container | scoring items | running score on EVERY item |
|-------|-----------|-----------|---------------|------------------------------|
| MLB | `baseball/mlb` | `plays` (601 total) | 5 | yes |
| **WNBA** | `basketball/wnba` | `plays` (410 total) | **112** | yes |
| NFL | `football/nfl` | `scoringPlays` | 7 | yes (no `scoreValue` field) |
| **EPL** | `soccer/eng.1` | `keyEvents` (20 total) | 3 | **no** |

Two things this adds that the 2026-08-21 probe could not:

**WNBA is the volume case, and it is in season.** 112 scoring items is the same
wall as NBA's 119, so the selection rule below is exercised by live data now
rather than from October. Anything that treats "NBA needs selection" as a
basketball-in-winter problem is wrong by one sport.

**`soccer/eng.1` works through `/espn-summary`.** The relay's `_ESPN_SPORT_SLUG`
maps every soccer key to `fifa.world`, which is the World Cup and wrong for a
domestic league. `eng.1` is verified reachable. Other domestic slugs are NOT
verified and must not be inferred from this one. `football/nfl` is likewise
reachable although absent from `_ESPN_SPORT_SLUG`.

### Running score is the selection key, and soccer does not have it

`homeScore` and `awayScore` are present on **every** scoring item for MLB, WNBA
and NFL — checked across the whole array, not just element 0, because "the first
item has it" is how a selection rule ends up throwing halfway down a list. EPL
`keyEvents` carries neither, and needs neither at three items.

Any consumer ranking scoring plays must verify the field on the whole array and
degrade to the chronological tail when it is missing or partial. A partial array
is the dangerous case: arithmetic on `undefined` yields `NaN`, `Math.sign(NaN)`
is `NaN`, and a lead-change test silently finds no lead changes anywhere.

## `[MATCH EVENTS]` prompt block (relay-internal)

Producer: `formatMatchEvents` / `buildMatchEventsContext` in
`src/context-assembler.js`, context source `match_events`, priority 4, budget
200. Consumer: the journalism generator prompt. Not client-facing — briefs are,
this block is not.

```
[MATCH EVENTS]
Q4 9:02 — Caitlin Clark makes 26-foot three point jumper (Aliyah Boston assists)
Q4 8:01 — Alyssa Thomas makes driving layup (DeWanna Bonner assists)
(8 of 112 scoring plays — lead changes and the closing period.)
```

**The block never states a scoreline.** `homeScore`/`awayScore` are read for
ranking and discarded. This is deliberate: on 2026-08-22 a live EPL brief invented
"a 2-1 result" from a goalscorer list that carried no score at all, and a block
printing running totals invites the generator to do arithmetic and report the
score as of the 8th-from-last scoring play as if it were final.

**Above 12 scoring items the block is a selection, not a list** — lead changes
plus the closing period, capped at 8, in chronological order. The truncation is
stated in the block itself, in the last line, because the generator has no other
way to know the list was cut and a brief written from 8 of 112 plays that reads
as a full account of the game is a distinct failure from one that admits its
scope. MLB (5), NFL (7) and EPL (3) enumerate whole.

**Authority.** Per the FPL/ESPN split below, this block is authoritative for
goals, assists and match narrative; `[FPL MATCH EVENTS]` is authoritative for
bonus points and saves. They are registered as separate sources at different
priorities and must not both name the same goal.

---

## Team identity — one resolver, one table (relay-owned)

Producer/owner: `field-relay-nba/src/identity-resolver.js` (`resolveTeamKey`)
Consumers: the odds join, the FPL→game join, every archive match

**There is exactly one club-alias table, and it lives in the relay.** Any join
that matches a club name from one source against a club name from another
resolves BOTH sides through `resolveTeamKey` and compares the returned keys.

### Why this is a contract and not a style note

A missing alias is a **miss** — the column stays NULL, which is merely
unhelpful. A collision is a **corruption**: the odds join keys on
`resolveTeamKey(home) + '|' + resolveTeamKey(away)`, so two clubs sharing a key
attach one club's line to another club's game, silently, and it looks entirely
plausible on the card. Two independent alias tables can drift into exactly that.

Guarded by `scripts/check-team-identity-collisions.mjs` (deploy-gating): 35 alias
pairs must resolve together, and no two distinct clubs may share a key.
Negative-tested by club name.

**Never normalise by token-stripping.** Spanish naming is the case that proves
it: unqualified *"Real"* means **Real Madrid**, while **Real Sociedad**'s short
form is *"Sociedad"* — the "Real" is dropped. A strip-leading-"Real" rule points
the wrong way in two directions at once, and Real Betis v Real Sociedad was a
real fixture on 2026-08-21. Per-club entries only.

### `FPL_SHORT_NAME_MAP` is superseded

`jubilant-bassoon/src/legacy/field.js:19195` carries a 12-entry FPL club-alias
map. Measured 2026-08-21, entry by entry: **11 of the 12 already resolved through
`resolveTeamKey`; `Spurs` was the only gap**, now added. The relay resolver is a
strict superset.

So the FPL→game join uses `resolveTeamKey`, **not** a second table. Any FPL
spelling found missing is added to `identity-resolver.js`, where the collision
guard covers it — never to a parallel map. The client map is retained only until
its call sites are repointed; it must not gain new entries.

### Short codes: scoped tables only, never the global resolver

`resolveTeamKey` is **cross-sport**, so a 2–4 letter code passed to it is
ambiguous by construction. Measured 2026-08-22: FPL's Sunderland is
`short_name: "SUN"`, which strips to `sun` and resolves to the **WNBA
Connecticut Sun**.

That is correct behaviour for the WNBA alias and must not be "fixed" — aliasing
the short code would break the WNBA join instead. The rule is the other way
round:

- **Join on the full `name`**, through `resolveTeamKey`. All 20 FPL club names
  resolve to distinct keys (verified, and asserted by
  `scripts/check-team-identity-collisions.mjs`).
- **For codes, use a scoped closed dictionary.** The working precedent is
  `_FPL_SHORT_TO_ESPN_ABBR` (`src/context-assembler.js:997`) — FPL `short_name` →
  ESPN abbreviation, `MCI→MNC` and `MUN→MAN` the two real mismatches.
  `'SUN':'SUN'` is safe there because the lookup is scoped to EPL and never
  leaves it.

**A closed dictionary is only correct until the league is promoted into, and its
own size will not tell you.** This entry previously read "live-verified across
three matchdays, 18/20 direct". Measured 2026-08-23: the table held **20
entries** and still missed **three of the twenty clubs in the season** — `COV`,
`HUL`, `IPS` — while carrying `BUR`, `WHU`, `WOL` for clubs no longer in it. The
count matching the league size is what made it look complete, and "verified
across three matchdays" was true of the fixtures that happened to be played.

The cost of the gap is silent. An unmapped club makes `teamIdFor` return null and
`buildFPLMatchEventsContext` returns `''` for **both** sides of that fixture, so
every Coventry, Hull and Ipswich match got no goalscorers, no cards and no table
for a full gameweek — and an empty context source is indistinguishable from one
with nothing to say.

**The rule: verify a scoped table against the live roster, never against itself.**
`scripts/verify-epl-grounding.mjs` now diffs `_FPL_SHORT_TO_ESPN_ABBR` against
`bootstrap-static`'s current team list every run and fails on any club it cannot
map, so the next promotion breaks a check instead of three clubs' fixtures.
Missing codes are read from `/espn-standings/soccer/eng.1/standings`, which lists
all twenty in one response — not guessed.

**"Resolvable" is a question about WHICH table.** A 2026-08-21 summary recorded
"Coventry, Ipswich and Hull all resolvable as of today". That was true of
`resolveTeamKey` and false of the scoped code table the builder actually reads,
and the gap above survived a full day underneath it. Names and codes are separate
key spaces with separate coverage; a claim about one says nothing about the other.

**If FIELD ever mints its own EPL short codes, Sunderland must not be `SUN`.**
Use **`SND`** (or `SUND` where four characters are acceptable). The live hazard
is `resolveAbbr()` at `src/context-assembler.js:123`, which passes any
`/^[A-Z]{2,4}$/` string through unchanged — so an EPL code added to that table
would inherit the collision silently. That resolver currently covers MLB, NHL
and NBA only.

### Source authority for shared FPL/ESPN fields

FPL `event/{gw}/live/` and ESPN `keyEvents` both carry goals and assists. To stop
two feeds disagreeing inside one brief:

| field | authoritative source |
|-------|---------------------|
| goals, assists, match narrative | **ESPN** (`keyEvents`, per the per-sport table above) |
| bonus points, saves, FPL-native stats | **FPL** (`event/{gw}/live/`) |
| cards, minutes | FPL (finer-grained), falling back to ESPN prose |

ESPN owns the match story; FPL adds the fantasy layer ESPN does not carry. A
brief must never name the same goal from both.

## GET /nfl/epa/plays?event={espnGameId} (relay route)

Per-play Expected Points Added for one NFL game. Producer: `src/nfl-epa.js` +
the route in `src/index.js`. Consumers: jubilant-bassoon `_fetchNFLGameEpa`
(`src/legacy/field.js`), and field-laboratory.

```json
{
  "event": "401873282",
  "currentDrive": 12,
  "driveCount": 13,
  "plays": [
    { "id": "4018732821234", "epa": -0.17, "ep_start": 2.11, "ep_end": 1.94,
      "scoringPlay": false, "drive": 12,
      "down": 2, "distance": 7, "yardsToEndzone": 41 }
  ]
}
```

| field | meaning |
|-------|---------|
| `currentDrive` | index into the drive sequence of the drive still IN PROGRESS, or **`null`** when none is. A finished game has drives and no current one. |
| `driveCount` | number of drives in the sequence. `currentDrive`, when non-null, is always `driveCount - 1`. |
| `plays[].drive` | the play's drive index, comparable to `currentDrive`. |
| `plays[].epa` | rounded to 2dp. Absent plays (kickoffs, XPs, timeouts, period ends, snaps missing down/distance/field position) are omitted entirely, not served with a null EPA. |
| `plays[].down`, `.distance`, `.yardsToEndzone` | the three EP-lookup inputs, under ESPN's own names. `yardsToEndzone` IS `yardline_100` — no conversion. |

**The route does not serve a situation string.** The client renders
`"3rd & 7 @ OPP 22"` from `down`/`distance`/`yardsToEndzone`; an English word
list and an OWN/OPP viewpoint are a display choice, and a second consumer
wanting a different label would otherwise have to un-format this one. Both
`scripts/nfl-epa-transcription-check.mjs` (317 synthetic plays) and
`scripts/nfl-epa-route-probe.mjs` (live) assert the label rebuilds from those
three numbers byte for byte, so the drop is lossless rather than assumed to be.

**The route does not serve scores.** `_fetchNFLGameEpa` used to stash
`homePts`/`awayPts` on its state object; nothing in the client ever read them
(verified by grep at 2026-08-27 — the only readers of that state are
`_buildUFLEpaHTML`, which reads `lastPlay`, `driveEpa` and `drivePlayCount`, and
the card renderer's `_epaLive?.lastPlay` guard). Rule 63: they are not carried
into this contract. If a consumer ever needs them, they come from
`/espn-summary`, and this table gets a row.

**One model, one owner.** EPA used to be computed in the browser. It is computed
here now so field-laboratory and the PWA cannot drift into two EP models of the
same quantity. `scripts/nfl-epa-transcription-check.mjs` holds the client's
former code verbatim and blocks the deploy if the two ever disagree.

## The `CFB` archive label (relay-owned, three consumers)

College football is seeded into the journalism cron's `LEAGUES` table as
`{sport:'football', league:'college-football', label:'CFB'}` (field-relay-nba
`c52f496`, 2026-08-27). The archive writes `sport: gm.league` from that `label`,
so **`CFB` is the string that lands in the `sport` column and is served by
`/context/date`**.

It was declared before any row was written, because a label chosen after the
fact orphans the rows already there (`CC-CMD-2026-08-20-brief-data-quality`
ask 3). Three parties consume it, and each matches it differently:

| consumer | how it matches | breaks if the label changes |
|---|---|---|
| field-laboratory `sportOfString` (`src/Desk.fs`) | **verbatim**, no case fold, no alias | the desk renders `CFB · UNMODELLED SPORT` and the drift sentinel files an issue within a day |
| field-relay-nba `detectSportClass` (`src/journalism-quality.js`) | **substring** — `s.includes('cfb')` | the class goes null and `voiceRegisterFor` drafts every CFB brief against EVERY sport's exemplars, silently |
| field-relay-nba `seed-manifest.js` / `check-seed-coverage.mjs` | by V2_LEAGUES key `cfb`, not by label | unaffected |

**`College Football` is not this label.** It is jubilant-bassoon's section
*heading* (`injectV2SportSection('cfb', 'College Football')`); the client's own
`_sport` is the lowercase slug `cfb`. Neither string reaches the archive.

**The substring consumer is the dangerous one, and it failed once already.**
`detectSportClass` matched `nfl`, `football` and `cfl`, and `'cfb'` contains none
of them — so `NFL`, `CFL` and `College Football` all classified while the one
string the archive actually serves did not. Fixed 2026-08-29 (`7a0caad`), along
with `EFL Cup` and `EFL Trophy`, which had the same defect for weeks because
`'efl cup'` does not contain `'epl'`.

`scripts/check-seeded-labels-classify.mjs` now blocks the deploy on any seeded
label that classifies to null. It asserts nothing about WHICH class — that is a
judgement, and a linter guessing it would be worse than none.

**Adding a competition to `LEAGUES` is therefore a three-repo act**: pick the
label, add a `Sport` case matching it verbatim in field-laboratory, and make sure
`detectSportClass` recognises it. The third was invisible until it wasn't.

## A failed D1 read is a 503, never `ok: true` with empty data (relay-owned)

**Added 2026-09-12, Rule 99 (DISTINGUISHABILITY-A).**

Eight D1 reads in `src/index.js` used `.all().catch(() => ({ results: [] }))`.
A query *failure* became an empty result set, and each consumer then published
it as a successful answer about the data:

| route / caller | what it said when the query threw |
|---|---|
| postseason cron helper | `{ok:false, skipped:true, reason:'no active postseason series'}` |
| `GET /archive/drama/leaderboard` | HTTP 200 `{ok:true, games:[]}` |
| `GET /archive/drama-missing` | HTTP 200 `{ok:true, games:[]}` |
| `GET /archive/score-missing` | HTTP 200 `{ok:true, games:[], count:0}` |
| `GET /integrity/briefs` | `slateCount: 0` → `divergence: true` → offers a repair |
| `GET /integrity/games` | a gap reported for every league |
| `POST /backfill/brief-scores` | `{ok:true, dry_run:true, found:0}` |

### The contract

A D1 read failure on any of these routes now answers:

```
HTTP 503
{ "ok": false, "error": "query_failed", "detail": "<label>: <message>" }
```

`d1AllOrError(stmt, label)` returns `{ results, error }` where `results` is
`null` on failure and an array on success — a sibling of the value, not a member
of it. Callers branch on `error`, never on `results.length`.

### Consumer position: no change needed, verified not assumed

Checked 2026-09-12 before choosing this shape. Every consumer of every affected
route already branches on `res.ok` and none reads a body field on failure:

| consumer | what it does |
|---|---|
| jubilant-bassoon `src/legacy/field.js:35370` (`runDramaBackfillDiscovery`) | `if (!r.ok) return 0;` |
| `scripts/drama-backfill.mjs:302` | `if (!res.ok) { console.error(...); break; }` |
| `scripts/score-fill.mjs:31` | `if (!listRes.ok) throw` |
| `scripts/verify-drama-leaderboard.mjs:10` | logs the HTTP status |
| `scripts/check-seed-coverage.mjs`, `jq-pre-game-*.mjs` | relay-side, same repo |

`/archive/drama/leaderboard`, `/archive/score-missing`, `/integrity/briefs`,
`/integrity/games` and `/backfill/brief-scores` have **no** jubilant-bassoon
consumer at all. `/archive/drama-missing` is the only one, and it was already
correct.

So this is a behaviour change that no consumer has to absorb: they were all
written to distrust a non-2xx and were simply never given one. **jubilant-bassoon
needs no matching change** (Rule 91 SCOPE-LEGIBLE-A, cross-repo radius).

`scripts/check-d1-failure-distinguishable.mjs` blocks the deploy if the banned
catch returns, or if any `d1AllOrError` result has `.results` read before
`.error` is checked.

## GET /archive/drama-missing — the `sport` filter (relay-owned, written 2026-12-17)

**Added 2026-12-17**, on the owner's ruling "2b" of 2026-12-17
(`docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`, "Rulings of
2026-12-17"). The need is D-1 and D-2 of jubilant-bassoon
`docs/CC-CMD-2026-07-02-drama-backfill-client.md` (addendum of 2026-12-04).

`GET /archive/drama-missing?limit=N` lists the newest `limit` rows (default 5, at
most 20) that have no `drama_peak` and a final score, of every sport. It takes one
optional parameter:

| request | answer |
|---|---|
| no `sport` | what it always was: HTTP 200 `{ok:true, games:[...]}`, the same rows in the same order, the same SQL |
| `?sport=A,B` | only the rows whose `regular_season_games.sport` is one of the labels named, newest first, the cap of 20 applied AFTER the filter: HTTP 200 `{ok:true, games:[...]}` |
| a well-formed label no row carries | HTTP 200 `{ok:true, games:[]}` |
| `?sport=` empty, an empty element (`A,,B`, a leading or trailing comma), an element with leading or trailing whitespace, more than 40 labels, a label over 64 characters, or `sport` given twice | HTTP 400 `{ok:false, error:"?sport= must be given once, as 1 to 40 exact sport labels ..."}` before any D1 call |
| a failed D1 read | HTTP 503 `{ok:false, error:"query_failed", detail:"drama-missing: ..."}` (unchanged; the section above) |

- **The labels are the archive's, verbatim.** A label is a value of
  `regular_season_games.sport` (`EPL`, `MLS`, `UEFA Europa Conference League`,
  `EFL Cup`, `MLB`), compared exactly: case-sensitive (`WNBA` and `wnba` are two
  labels in the archive), no trimming, bound as parameters and never written into
  the SQL. A malformed list is refused, never read as "all rows" and never
  narrowed to its first element. The route holds no list of sports and no class
  token such as `soccer`: which labels a caller may ask for is the caller's table.
- **Read 2026-12-17 (SELECT over `regular_season_games` through the Cloudflare D1
  tool, 7,796 rows):** 32 distinct labels, the longest 40 characters, 0 rows whose
  label holds a comma, 0 with leading or trailing whitespace, 0 with no label. The
  limits (40 labels, 64 characters) sit above every label the archive holds.
- **Why the filter is in the route.** The cap of 20 is spent on the newest rows of
  every sport. A caller that can rebuild only some sports (the client's backfill
  rebuilds MLB and soccer) cannot clear the others, and a filter applied to the
  unfiltered 20 rows leaves the cap spent on rows it throws away.
- **Consumers.** jubilant-bassoon `runDramaBackfillDiscovery` sends
  `?limit=20&sport=<labels>` since jubilant-bassoon `ca75405e` (SW_VERSION
  `2026-12-17b`, deployed after this route, Rule 70): the 20 labels of its
  `DRAMA_BACKFILL_SPORTS` (MLB and the 19 soccer labels of the relay's
  `SOCCER_LEAGUE_LABELS`), comma-joined and URL-encoded in one `sport` parameter, and
  it refuses a row of any other sport. `scripts/drama-backfill.mjs`,
  `scripts/probe-d1-failure-shape-live.mjs`, the laboratory's
  `scripts/check-drama-backfill.py` and the client's `scripts/savant-csv-probe.py`
  send no `sport`. The laboratory's `scripts/check-client-drama-sports.mjs` fails when
  a soccer label the relay writes is on neither the client's list nor named as left
  out. **jubilant-bassoon's copy of this contract is held identical to this one**
  (Rule 86; `contracts-identity-check.yml` in each repository).
- **Held by** `scripts/check-drama-missing-sport-filter.mjs` (the real route over a
  SQLite D1 with decoy rows; the request with no `sport` pinned to the old SQL up to
  whitespace and bound with the limit alone) and
  `scripts/mutate-drama-missing-sport-filter.mjs`, which breaks a copy of the route
  in each way the check exists to catch. Both run in `guards.yml` and `deploy.yml`.

## GET /context/game/{id} — `resolved` and `id_form` (relay-owned)

**Added 2026-09-12.** The response previously carried `game: null` for two
source states that warrant different client action, and no way to tell them
apart:

| source state | what the client should do |
|---|---|
| the id is a form this endpoint can look up, nothing matched | render what it has; this game simply is not archived |
| the id is not a form this endpoint can resolve at all | resolve a real id and ask again — the answer means nothing |

Because `findBriefs` falls back to `id LIKE '%<id>%'`, the second state was not
merely uninformative, it was actively wrong. Probed 2026-09-12:
`/context/game/g19` — a jubilant-bassoon slate POSITION, reassigned to a
different game every day, not a game identity — returned five `mlb_game`
briefs from five different games on five different dates (Cubs/White Sox
08-19, Phillies/Marlins 08-18, Giants/Padres 08-16 …). The client rendered one
of them as that card's pre-game brief.

### Shape

Every `/context/game/{id}` response now carries two new top-level fields
alongside the existing ones. Both are always present.

```jsonc
{
  "ok": true,
  "id": "espn:401816899",
  "resolved": true,          // NEW — did findGame return a row?
  "id_form": "resolved",     // NEW — "resolved" | "unresolved" | "unrecognized"
  "game": { /* … */ },
  "archive": { /* … */ }, "series": null, "enrichment": null, "bracketDelta": null
}
```

`id_form` values:

- **`resolved`** — `findGame` returned a row. `resolved: true`.
- **`unresolved`** — the id is a form this endpoint can look up but nothing
  matched. `resolved: false`; the archive/series/enrichment fan-out still runs
  and may carry content. Recognised forms: `^[a-z]+:\d+$` (`espn:401816899`),
  any id containing `YYYY-MM-DD`, any id with an `_YYYYMMDD` segment, and any
  id with a bare 4-digit year segment (`golf_travelers_2026`,
  `nba_finals_2026_g4`).
- **`unrecognized`** — none of the above. The endpoint returns HTTP 200 with
  `resolved: false` and `game`, `archive`, `series`, `enrichment` and
  `bracketDelta` ALL null. The four lookups are not run at all: a row matching
  an unrecognisable id matches by coincidence, and a coincidence the client
  cannot distinguish from a match is worse than nothing.

It stays a 200, not a 404, because the client's `if (!r.ok) return` would
absorb a 404 identically to a network failure — the distinction this change
exists to create would be destroyed by the status code carrying it.

### Client position (jubilant-bassoon)

`injectDebriefCards` resolves a durable id BEFORE asking, and asks for nothing
when none resolves — so a correct client never sees `unrecognized`. The field
is the relay's own guard against the next consumer that does.

Consumers verified 2026-09-12: `injectDebriefCards`
(`src/legacy/field.js`, sends `_gameId` / `findEspnEntry(...)._gameId`) and
`hydrateMissedRecaps` (sends `eData._gameId`, always `espn:NNN`). Both send
recognised forms. Neither reads the two new fields yet; both are additive.

Gate: `scripts/check-context-game-id-forms.mjs`, blocking in `deploy.yml`,
12 enumerated id forms, 3 proven mutations.

### `_errors` — the partial-answer marker (client-read since 2026-10-20)

`findGame` and the four fan-out lookups are each settled. A rejected lookup
does not change the status: the body is still HTTP 200 and `ok: true`, the
failed section is `null`, and `_errors` names it:

```jsonc
"_errors": [ { "source": "archive", "reason": "D1_ERROR: …" } ]   // source: game | archive | series | enrichment | bracketDelta
```

- `_errors` is **absent** on a complete answer (`_errors.length ? _errors :
  undefined`). It is never `[]`. jubilant-bassoon tests its truthiness, so a
  relay that sent `[]` on success would make every healthy answer look
  partial.
- The relay KV-caches a body carrying `_errors` like any other: 300 s for a
  final, 60 s otherwise. Filed: field-relay-nba
  `docs/CC-CMD-2026-10-20-context-game-caches-partial-answers.md`.
- `findBracketDelta` catches its own D1 error and returns `null`. So a
  bracketDelta failure arrives as a clean answer with no `_errors`, and no
  client can tell it from a real absence. Filed in the same CC-CMD.

**Client position (jubilant-bassoon `injectDebriefCards`):** a body carrying
`_errors` may render once. It is never kept: not in the session Map, not in
the field-debriefs Cache API. It never replaces a cached copy on
revalidation. `docs/CC-CMD-2026-10-20-debrief-cache-outlives-archive-repair.md`.
Gate: `scripts/check-debrief-cache-revalidates.mjs` (cases C6b, C6c, C8b),
which models the relay's two shapes.

## `game.winProb` — two models, one shape

**Producer:** `src/index.js` — the soccer/WC path (`computeLiveWP`,
`src/soccer-wp.js`) and, from 2026-10-11, the NHL path
(`winProbFromPlayByPlay`, `src/hockey-wp.js`).
**Consumer:** jubilant-bassoon, on the `/v2/games` payload.

Both producers emit the SAME shape, so no consumer needs to branch on sport:

```
winProb: { homeWin: number, draw: number, awayWin: number, source: string }
```

NHL adds three fields, all additive:

```
           label: 'FIELD model probability'   // never 'Market estimate'
           state: 'modelled' | 'prior'
```

### `draw` is 0 for hockey, and that is a fact

An NHL game cannot end level — a tie after regulation is decided in overtime
or a shootout. `draw: 0` is therefore the true probability, not a placeholder
for an unmodelled outcome. It is also the reason the hockey model is a separate
file: `soccer-wp.js`'s `DC_RHO = -0.130` is a low-score DRAW inflation
correction, and porting it to a sport without draws would be a category error
dressed as reuse.

### A refusal is NOT a number

`winProb` is **absent** when the model declined to score, and the reason is on
the game object instead:

| field | when |
|---|---|
| `winProbState: 'refused'` + `winProbProblems: [...]` | score, clock, strength or goalie state unreadable |
| `winProbState: 'prior'` | no shots taken yet — `winProb.homeWin` is the measured home-win base rate, labelled `'FIELD pre-game prior'`, NOT a read of this game |
| `winProbState: 'upstream-failed'` | the gamecenter play-by-play call did not answer |
| `winProbCaveats: [...]` | scored, but an input was not reported (e.g. `goalieInNetId` absent — goalie quality is not a model input, so nothing was substituted) |

A consumer that reads `winProb.homeWin` without checking `winProbState` gets
`undefined` rather than a wrong number, which is the intended failure.

### Labels are reserved and must not be reused

`src/wp-resolver.js` serves two other probability labels and the hockey model
must never carry either: `'Market estimate'` (a de-vigged book price, line 511)
and `'Statistical probability'` (a vendor's own published model). These are
three different kinds of number and conflating them is the substitution this
repository keeps finding. Both reserved strings are exported as constants from
`src/hockey-wp.js` so a check can assert the distinction rather than a spelling.

Gate: `scripts/check-hockey-wp.mjs` (39 checks) and
`scripts/mutate-hockey-wp.mjs` (13 mutations, all caught), both in `guards.yml`.
The calibration that earned the model its place is
`outbox/hockey-wp-calibration-latest.json`.

## `bsd_event_id` on `/context/date` game rows (relay-owned, additive)

**Added 2026-10-27** (`docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md`). A soccer game row now carries
`bsd_event_id`, the id `/bsd/events/{id}/lineups` takes, so a game can find its own lineup. Before this the only
game-to-BSD join was live-only (`g.bsdEventId` in `handleV2Games`) and a pre-match game could not find one.

| field | shape | meaning |
|---|---|---|
| `games.regular[].bsd_event_id`, `games.postseason[].bsd_event_id` | string (a BSD event id) or `null` | joined to exactly one BSD event; **`null` or absent means "not joined", never a guess** |

- Only the soccer `sport` labels in `BSD_SOCCER_SPORTS` (`src/bsd-game-join.js`) are ever joined. As of 2026-12-30: `MLS`,
  `EPL`, `La Liga`, `Serie A`, `Bundesliga`, `Ligue 1`, `UEFA Champions League`, `UEFA Europa League`,
  `UEFA Europa Conference League`, the `Qualifying` label of each of those three, `EFL Championship`, `EFL Cup`,
  `EFL League One` and `EFL League Two` (16). Any other sport's row carries `null`.
- The join is `resolveTeamKey` on both sides, same orientation, one candidate; the kickoff instant may refuse a pair
  more than 180 minutes apart and never chooses one (owner ruling 2026-10-19). A row with no `start_time` is joined on
  names alone and counted as unjudged. Two candidates is `null`, not the first. Source: `src/bsd-game-join.js`.
- Written by `runBsdGameJoinForDate` (`POST /admin/bsd-game-join {"date":"YYYY-MM-DD"}`, and from the journalism cycle:
  one date that reads BSD per tick, today first, then the next three days, then yesterday; after a pass a date is held an
  hour when the pass left nothing unjoined (its next pass finds nothing pending and makes no BSD call) and 6 h when it
  left rows unjoined, so an unmatchable row costs at most 4 BSD reads a day and does not hold back the day's rows, created
  about 10:00Z, which are joined by the tick that creates them (the first date to read BSD in a tick; a second date waits
  for its own tick), not at the next midnight UTC; corrected 2026-11-07: an empty date held an hour, not 36 h, and a date
  left with unjoined rows 6 h), only where `bsd_event_id IS NULL`, through `reconcile()` with
  change_log source `bsd_game_join`. Never overwritten.
- Two archive rows that are the SAME fixture written under two id schemes both carry the one event id; that is correct
  and is the archive's duplicate problem, not this field's.
- **Producer:** field-relay-nba. **Consumer:** field-laboratory reads it as OPTIONAL (`get.Optional.Field`), so its
  absence on an older cached payload is tolerated. The laboratory's copy of this contract must be synced when the
  field is first consumed (`field-laboratory` `docs/CC-CMD-2026-10-27-lineups-on-game-cards.md`).

## `home_team_id`, `away_team_id`, and `phase` on `/context/date` game rows (relay-owned, additive)

**Added 2026-11-29.** Additive nullable string columns on `regular_season_games` and `postseason_games` (added lazily
via `ensureTeamIdentityColumns(env)` in `src/index.js`), served automatically on `/context/date/{date}` rows (`SELECT *`).
Club display names vary across competition rounds and seasons (e.g. `Paris Saint-Germain` in finals vs `PSG` in league
phase, or `Man United` vs `Man Utd`); ESPN's competitor `team.id` is stable across name changes, and `phase` records the
event's competition stage (`season.slug` or competition note headline).

| field | shape | meaning |
|---|---|---|
| `games.regular[].home_team_id`, `games.postseason[].home_team_id` | string (ESPN competitor `team.id`) or `null` | immutable ESPN team identifier for the home side; `null` or absent on historical rows written before 2026-11-29 or non-ESPN sources |
| `games.regular[].away_team_id`, `games.postseason[].away_team_id` | string (ESPN competitor `team.id`) or `null` | immutable ESPN team identifier for the away side; `null` or absent on historical rows written before 2026-11-29 or non-ESPN sources |
| `games.regular[].phase`, `games.postseason[].phase` | string or `null` | ESPN `event.season.slug` (e.g. `league-phase`, `round-of-16`, `qualifying`) falling back to `competitions[0].notes[0].headline`; `null` when neither is present |

- **Upsert semantics:** `POST /archive/game` uses `COALESCE(excluded.<col>, <col>)` on conflict so a later write that
  omits these fields never clobbers an already-persisted value, while a later write that supplies them fills a `NULL`.
- **Writers:** `POST /archive/game`, the journalism cron (`[ARCHIVE-CATCHUP]`, `[ARCHIVE-SEED]`, `[ARCHIVE-YDAY]`, the AFLW and CFL
  seeds, and the golf rows of `src/golf-archive.js`), `GameDO` at the final, and `scripts/run-archive-league-history-backfill.mjs`.
- **Auth (from 2026-12-29):** `POST /archive/game` and `POST /journalism/game-complete` require the header `X-FIELD-Relay` (the relay
  secret) and answer `401` without it. No browser may call either: the served app sends neither since 2026-12-29 (its golf game rows
  are written by the relay; it still posts `/archive/drama` and `/archive/brief`).
- **Producer:** field-relay-nba. **Consumers:** must read all three fields as optional/nullable; jubilant-bassoon and
  field-laboratory copies of `CONTRACTS.md` should be synced when a consumer starts reading them.

## GET /v2/golf/enriched — round start times and ESPN's time flag (added 2026-11-18)

`docs/CC-CMD-2026-11-16-golf-tee-times.md`, Task 2. Fields added to the active-tournament response (KV key `golf:enriched:v10:<date>` since 2026-11-24, 180 s):

| field | type | meaning |
|---|---|---|
| `startDate` | ISO string or null | the event's start as ESPN serves it; on every PGA event read so far a DATE with a midnight-ET placeholder time |
| `timeValid` | boolean or null | ESPN's own flag on `startDate`; `false` means the time is not a time and must not be read as a tee time |
| `roundStart` | ISO UTC or null | the CURRENT round's first tee: the earliest `teeTime` among competitors whose leaderboard `linescores[]` entry for that round carries a `teeTime` (ESPN's golf leaderboard, one read; since 2026-11-20 from linescores, because `status` names only the current round) |
| `roundLastTee` | ISO UTC or null | that round's latest `teeTime` |
| `teeTimes` | `{ round, inRound, withTeeTime, competitors }` or null | which round the times are for (the scoreboard's `round`, or before the first shot the round the field is teed up for), how many competitors are in it and carry a time, out of how many on the leaderboard; null when the read failed. `failedReads` (2026-11-18 shape) is gone: there is one read, not one per competitor |

- **Producer:** field-relay-nba (`getGolfLeaderboardFacts`: `${ESPN_API_BASE}/sports/golf/leaderboard?league=pga&event=<id>`, edge-cached 300 s, called only from this route; it also supplies `venue` and `venueLocation`, from the host course). Changed 2026-11-19 from ESPN's core API, which answers 403 to the Worker and left these fields null live. **Consumer:** jubilant-bassoon `saveGolfRoundFinal` (`src/legacy/field.js`) posts `roundStart` as the archive row's `start_time`. jubilant-bassoon's copy of this contract must be synced with that change.
- Since 2026-11-24 a playoff is never a round. `round`, `today` and `thru` count only the tournament's regular rounds (the leaderboard's `numberOfRounds`, served by the scoreboard as `regularRounds`). `toPar` after a playoff is the official total over the regular rounds. `playoff` is `{ start, players: [{athleteId, name, result, position}], winner, complete }` or null (`src/golf-round-line.js`). Client: `saveGolfRoundFinal` posts a separate `away: 'PO'` row once `playoff.complete` (jubilant-bassoon `_saveGolfPlayoff`).
- Since 2026-11-21 each leaderboard entry's `today` and `thru` are the player's CURRENT round (its own score and holes completed), read from that round's linescore; before, they were round 1's in every round (`src/golf-round-line.js`).
- A `roundStart` of null is "not read", never "no round". `round` is unchanged and can still be null before the first shot; `teeTimes.round` names the round `roundStart` belongs to.

## Tennis main-draw `round_name` vocabulary — `/bsd/tennis/matches/by-date`, `/bsd/tennis/matches/live`, `/bsd/tennis/draw` (relay-owned, written 2026-11-27)

The relay serves each BSD tennis match with the vendor's `round_name` unchanged, on all three routes (one feed: by-date and the draw route read `${BSD_BASE}/tennis/api/v2/matches/`, live reads `.../matches/live/`). To the relay a match is MAIN DRAW if and only if its `round_name` is exactly one of these seven strings and its `status` is not `cancelled`:

`Round of 128` · `Round of 64` · `Round of 32` · `Round of 16` · `Quarterfinals` · `Semifinals` · `Final`

That list is `ORDER` in the draw route (`src/index.js`, `const ORDER = [...]`); a draw's `rounds[].index` and a node's `roundIndex` are the position in it, 0 to 6. Every other row is OUTSIDE the main draw. The draw route counts them in `roundsOutsideMainDraw`, keyed by the name: `Qualification Round 1`, `Qualification Round 2`, `Qualification Final`, `""` (blank: round-robin rubbers and tie rows carry no round name), and `(absent)` for a row with no `round_name` at all. A cancelled row in a main-draw round is left out of `nodes` and reported as the `cancelledRowsExcluded` anomaly. A `scheduled` row twinned by a played row for the same pairing in the same round (same two player ids, or one id and the same name under a second player record) is a stale duplicate: it is left out of `nodes` and reported as the `supersededScheduledRowsExcluded` anomaly (`matches`, `rows: [{ id, supersededBy }]`, at most 20); two `scheduled` twins are NOT excluded and the route still answers 409. Added 2026-12-03 (additive; field-tonight's decoder does not read `anomalies`).

Observed (Rule 73), 2026-11-26, `probe_relay_route` on the deployed relay: draw 135/2026 (US Open Men, complete): `rounds` Round of 128 to Final at indices 0..6, `roundsOutsideMainDraw` `{Qualification Final: 16, Qualification Round 2: 32, Qualification Round 1: 66}`, `tournament.category` `grand_slam`; draw 209/2026 (ATP Finals, complete): `{"": 12}`; draw 446/2026 (Davis Cup, in progress): `{"": 339, Qualification Final: 7, Qualification Round 1: 13}`; `/bsd/tennis/matches/live` (3 rows, status `live`): `round_name` `Round of 16` on each. Not observed: a by-date card read in full (the probe returns its first ~12 KB), so that by-date rows carry the same names is read from the shared feed, not seen.

**Consumer:** jubilant-bassoon decides per row whether a Draw tab is offered by this vocabulary (`_TENNIS_MAIN_DRAW_ROUNDS` and `_tennisRowInMainDraw` in `src/legacy/field.js`, replacing a name list). That is a second copy of the seven names. If `ORDER` or the vendor's labels move, the client's copy must move with them, and jubilant-bassoon's copy of this file must be the same file when that client change lands (`contracts-identity-check.yml` requires the two to be byte-identical).

**Guard:** `scripts/tennis-tier-ladders.mjs` (weekly, `.github/workflows/tennis-tier-ladders.yml`) replays the deployed client's picker. Its V1 check offers a card row bearing each main-draw round of the complete US Open Men 2026 edition (read from that draw payload's `rounds`, so the replay keeps no list of its own) and requires a Draw tab; its V2 check offers a row bearing each key of `roundsOutsideMainDraw` in any draw payload it read and requires none. A name dropped or mistyped in the client fails the run.

---

## GET /nflverse/team_epa_recent.json — each NFL team's last 4 weeks against its season to date (added 2026-12-03)

`docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md` item 2 (the owner's answer "Extend the builder", 2026-12-03; the field-tonight plan's "NFL Rolling Trend"). Producer: field-tonight `scripts/build-team-epa-recent.py`, run by `nfl-team-epa-recent.yml` (Mondays 07:30 UTC, and on dispatch). Ported on 2026-12-03 from jubilant-bassoon, where it had been section 7b of `scripts/build-ngs-data.py`; `team_epa.json` is still jubilant-bassoon's, so the two files are written by independent weekly jobs and their `updated` stamps are not equal. Stored in R2 `FIELD_DATA` at `nfl/<season>/team_epa_recent.json` and NOWHERE ELSE: no committed copy and no raw-GitHub fallback (it is not in `NFLVERSE_OUT_ALLOWED`), so a read that misses R2 answers `403 nflverse-not-whitelisted`, as for the other R2-only files. Served by the relay's `GET /nflverse/<file>` as built (R2, `Cache-Control: public, max-age=86400`, `X-Source: r2`); the relay computes nothing (Rule 47: a commodity statistic any data vendor publishes, on pull only). Consumer: field-tonight, STAGED until it reads it (Rules 63, 74). Verify: `curl -s $RELAY/nflverse/team_epa_recent.json | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(Object.keys(d.data).length>=28 && d.sourceDataset); const t=Object.values(d.data)[0]; console.assert(t.window.toWeek>=t.window.fromWeek && "delta" in t)'`.

```
{ updated: ISO, season: number, targetYear: number, source: string, sourceDataset: string,   // the same envelope as team_epa.json
  data: { "<TEAM>": {                                                                           // nflverse team abbreviation, e.g. "ARI"
      team:   string,
      season: number,
      window: { fromWeek: number, toWeek: number, games: number },
      recent:       { offEpaPerPlay: number|null, defEpaPerPlay: number|null, offSuccessRate: number|null, offPlays: number },
      seasonToDate: { offEpaPerPlay: number|null, defEpaPerPlay: number|null, offSuccessRate: number|null, offPlays: number },
      delta:        { offEpaPerPlay: number|null, defEpaPerPlay: number|null, offSuccessRate: number|null } } } }
```

- **The window** is the 4 most recent weeks that appear in the data (`toWeek` the latest week with a play, `fromWeek` three before it, never below 1). Weeks, not games: `games` is the number of distinct weeks the team played inside it, so a team on a bye has 3 (12 of 32 teams on 2026-12-03). Early in a season, before 4 weeks exist, the window is every week and `delta` is only the plays with no week.
- **The window overlaps the season to date** (it is part of it). `delta` is `recent - seasonToDate`, each from its own unrounded mean and rounded to 3 places; nothing else is computed.
- **Same plays and rounding as `team_epa.json`** (nflfastR play-by-play: scrimmage pass and rush plays with a real `epa`; each `epa` rounded to 4 places before it is summed), and the same filters: no season-type filter, so postseason plays enter both blocks once they exist. While only regular-season plays exist, `seasonToDate` equals the same team's `team_epa.json` row (checked on a real run; see the CC-CMD). `defEpaPerPlay` is the EPA the team's defense allowed per play, as there: lower is better for the defense. A play with no `week` counts in `seasonToDate` and never in `recent`.
- **A team is left out** when it has fewer than 50 offensive plays in the window or in the season (the floor `team_epa.json` uses for the season). A value that cannot be computed (no defensive plays, no scored plays) is null, never 0.
- **Shape measured 2026-12-03** on a runner (`outbox/nfl-pbp-week-probe-20261203T1734.json`, field-relay-nba): `play_by_play_2026.parquet` has `week` (int32, no null among the 23,037 qualifying plays), weeks 1 to 12, `season_type` REG only, 32 teams. Freshness is weekly: a consumer shows `window.toWeek` (the data's latest week) beside any number it displays.
- jubilant-bassoon's copy of this file must be synced with this change.

## GET /uefa/schedule/{slug} — the league-phase fixture list (relay serves, field-tonight writes; written 2026-12-05)

Producer: field-tonight `scripts/build-uefa-schedule.mjs` (`buildLeague`, `parseEvent`), run by
`.github/workflows/uefa-schedule-update.yml`. It reads ESPN's core API (`sports.core.api.espn.com`, which a Worker cannot reach, so a
runner reads it) and PUTs `uefa/2026-27/schedule-{slug}.json` into the R2 bucket `field-relay-data`, reading it back to compare.
Relay: `GET /uefa/schedule/{slug}` in `src/index.js`, bound to `FIELD_DATA`. R2 is the only source: no committed copy, no fallback (the
relay's route-provenance manifest records the path as `/uefa/schedule/`). Pull only.

```
slug (the only three the route serves): uefa.champions | uefa.europa | uefa.europa.conf
200  Content-Type: application/json   Cache-Control: public, max-age=3600   X-Source: r2   body = the R2 object, unchanged:
  {
    competition:  "uefa.europa.conf",      // the slug
    season:       "2026-27",
    generated_at: "2026-12-05T06:17:01.761Z",
    fixtures: [ { id: "401915747", date: "2026-10-15T16:45Z", completed: true, homeId: "19246", awayId: "2528" }, ... ]
  }
403  X-RELAY-Error: uefa-schedule-not-whitelisted   (any other slug; plain-text body)
404  { error: "UEFA schedule not populated in R2", key }
502  { error: "FIELD_DATA R2 binding missing" }  or  { error: <message>, key }   (an R2 read that threw)
```

- `id`, `date`, `homeId`, `awayId` are strings; `completed` is a boolean (ESPN's status `type.completed === true`). `homeId` / `awayId` are
  **ESPN team ids**, not BSD ids. `date` is ESPN's own string, minute precision, UTC (`2026-10-15T16:45Z`). `fixtures` is sorted by `date`
  and then `id`. The writer asks ESPN for season type 1; the three committed fixtures hold exactly the league-phase match counts (36 teams x 8 matches / 2 = 144, and 36 x 6 / 2 = 108), so no knockout tie is in them.
- A fixture that lacks `competitions[0]`, a home or away competitor id, or a status reference makes the writer throw, so a malformed
  fixture never reaches R2 as a field the consumer must guess about.
- Consumer: field-tonight `src/Tables.fs` (`uefaScheduleRoute`, then a decoder that reads only `completed`, `homeId`, `awayId`).
  jubilant-bassoon has no consumer of this route (a search of `index.html` and `src` for the path and the slug found none on 2026-12-05).
- **Integration status (Rule 65):** shape read from the writer's source and agreed by the three committed fixtures in field-tonight
  `test/fixtures/` (144 / 144 / 108 fixtures; 90 / 90 / 72 completed; generated 2026-12-05 06:16Z). The LIVE route body was not read in the
  session that wrote this: `/uefa/schedule/` is not on `probe_relay_route`'s allow-list and the sandbox cannot reach the relay host
  (curl exit 56, CONNECT 403, 2026-12-05). Verify from a runner: `curl -s https://field-relay-nba.jeffunglesbee.workers.dev/uefa/schedule/uefa.europa.conf | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.assert(d.competition==="uefa.europa.conf"&&d.season==="2026-27"&&d.fixtures.length>=100&&d.fixtures.every(f=>typeof f.completed==="boolean"&&f.homeId&&f.awayId))'` exits 0.

## BSD football league ids — what the relay maps, and what a BSD season id is (relay-owned, written 2026-12-05)

`V2_LEAGUES.<slug>.bsdLeagueId` in `src/index.js` holds BSD's own league id for each soccer board; `BSD_LEAGUE_ID_TO_SLUG` is derived from it
(first-listed slug wins where a qualifying board shares the id), and the endgame capture writes under that slug (key format above).

| BSD league_id | BSD's name (capture `outbox/bsd-leagues-2026-12-04T17-07-43-753Z.json`, football surface) | slug the capture writes under |
|---|---|---|
| 1 | Premier League | epl |
| 3 / 4 / 5 / 6 | La Liga / Serie A / Bundesliga / Ligue 1 | laliga / seriea / bundesliga / ligue1 |
| 7 | Champions League | ucl (`uclqual` shares it) |
| 8 | Europa League | europa (`europaqual` shares it) |
| 83 | Conference League | conference (`conferencequal` shares it) |
| 12 | Championship | eflchamp |
| 18 | MLS | mls |
| 40 | Carabao Cup | eflcup |

- **Conference is 83, not 8.** `V2_LEAGUES` had it on 8 until `c9b006d` (2026-12-05); a Conference match in play matched no slug and was skipped by the capture.
- **A BSD `season_id` is BSD's own number per league and season, not a year.** Probed 2026-12-05 through `probe_relay_route`:
  `/bsd/events/by-date?date=2026-12-10&league_id=8` answers `season_id` 1269 and `league_id=83` answers 1606; Champions 1112 is from the same
  registry and was not separately probed. `/bsd/events/season?league_id=L&season=2026` answers `count` 0 for L = 1, 7, 18 and 83. A caller that needs
  a league's matches for a day uses `/bsd/events/by-date` with `league_id`; `scripts/soccer-player-crosscheck.js` was repaired to do so (`feb3fef`).
- The BSD names are from the capture of 2026-12-04; a new `bsdLeagueId` is read from a fresh BSD league listing, not copied from this table.

## GET /bsd/events/{id}/metadata — a BSD football match's kit colours, fun facts and preview (relay passthrough, written 2026-12-21)

Owner ruling, 2026-12-21 ("All picks approved", ruling R8 of the finality-dimension CC-CMD): the route's answer is written down here after one read of it. The relay forwards BSD's own body; it names no field, so BSD owns every name below.

Producer: the `metadataM` branch of `src/index.js` (`/^\/bsd\/events\/(\d+)\/metadata$/`): one `fetch` of BSD `GET /api/v2/events/{id}/metadata/` with the relay's BSD headers, the body forwarded as text and the vendor's status kept. `Content-Type: application/json` and the global CORS headers. `Cache-Control: public, max-age=300` when the vendor answered 2xx, `no-store` otherwise. The upstream `fetch` carries no cache option (read at relay `55aa8cafe`), so nothing in the branch caches the upstream answer. A non-numeric id does not match this branch and answered 404 `{"error":"Unknown BSD route","path":"/bsd/events/abc/metadata"}` (read 2026-12-21).

```jsonc
{
  "event_id": 209689,        // number; equals the id asked for
  "jerseys": {               // OR null
    "home": { "player": KIT, "GK": KIT },
    "away": { "player": KIT, "GK": KIT }
  },
  "funfacts": [ { "type_id": 25, "sentence": "Morgan Rogers is Chelsea's top scorer with 6 goals. ..." } ],   // [] is a valid answer
  "ai_preview": { "text": "**Chelsea's looking to build momentum ...**", "generated_at": "2026-12-21T14:41:15.411946+00:00" }   // OR null
}
// KIT = { "base": "1532c1", "real": true, "type": "short_sleeves", "number": "f7d444", "sleeve": "1532c1",
//         and, on some kits only: "sleevelong", "stripes", "horizontalstripes" }  (colours are 6-digit hex strings, no "#")
```

**Read 2026-12-21 through the deployed relay, 16 of the 16 events BSD listed for that day** (`/bsd/events/by-date?date=2026-12-21`: 13 leagues, 7 not started, 5 in the first half, 4 finished), plus event id 1 and a non-numeric id. It is one day and sixteen matches, not every event BSD holds:

| what was read | result (denominator in each row) |
|---|---|
| HTTP status | 200 on 16 of 16, `public, max-age=300` on 16 of 16. A non-ok vendor answer was not observed, so the `no-store` branch is read from source, not from a response |
| top-level keys | `event_id, jerseys, funfacts, ai_preview` on 16 of 16; `event_id` equals the id asked on 16 of 16 |
| `jerseys` | an object with `home` and `away` on 14 of 16; **`null` on 2 of 16** (one not started, one finished). Each of the 14 had `player` and `GK` on both sides (56 kits) |
| kit `real` | `true` on 51 of 56 kits, **`false` on 5 of 56** (all four kits of one not-started match and one kit of a finished one); those carry placeholder colours such as `D8D8D8` and `585858` |
| kit `base` | matched 6 hex digits on 56 of 56, in lower case on 54 and **upper case on 2** (`D8D8D8`, both `real:false`). A reader that compares colours compares case-insensitively |
| kit `type` | `short_sleeves` on 53, `long_sleeves` on 3 of 56 |
| optional kit keys | `sleevelong` on 10, `stripes` on 9 (a hex string), `horizontalstripes` on 2 (a hex string), of 56 kits. The other keys (`base, real, type, number, sleeve`) were on 56 of 56 |
| `funfacts` | an array on 16 of 16: 12 had 3 items, 1 had 1, **3 had 0**. Each item is `{ type_id, sentence }`; `type_id` values seen: 1, 2, 23, 24, 25, 26, 27. What each id means was not read, so none is named here |
| `ai_preview` | `{ text, generated_at }` on 16 of 16, `text` non-empty on 16 of 16, `generated_at` an ISO-8601 string with a UTC offset on 16 of 16 |
| a numeric id BSD has no match for (id 1) | **200**, `{"event_id":1,"jerseys":null,"funfacts":[],"ai_preview":null}`, `public, max-age=300`. A 200 does not say the match exists |

**What a reader must do with that**
- A real match can answer `jerseys: null` or `funfacts: []`, and `real: false` marks a placeholder colour. None of these is an error, and a placeholder is not a colour to draw.
- A kit's colour is usable only when `real === true` AND `base` is 6 hex digits. All three readers below apply exactly that.
- `ai_preview` is BSD's pre-match prose. No consumer reads it (below). A consumer that shows it is a new consumer and gets its own ADR-002 read first; it is vendor text, not a FIELD value, and the relay does not judge it.

**Consumers (grep of jubilant-bassoon, field-relay-nba, field-laboratory and field-tonight, 2026-12-21): two in jubilant-bassoon `src/legacy/field.js`, one in field-tonight**
- `_applyBSDMatchStats(games)`: for a game with a `bsdEventId` whose ESPN state is `in` or `post`, fetches this route beside `/bsd/events/{id}/shotmap`. Stores `md.jerseys` whole on `g.bsdJerseys`; derives `g.bsdKitColors = { home, away }` from `jerseys.{home,away}.player` through `_bsdValidKitHex` (`real === true` and a 6-hex `base`, returned as `#base`), setting the away colour to `null` when it equals the home colour; stores a non-empty `funfacts` array on `g.bsdFunfacts`.
- `_bsdFetchMetadata(eventId)`: the same fetch for the pitch view, cached per id in `_bsdMetaCache`. Returns `{ home, away, funfacts }`, or `null` when `jerseys` is absent or when there is no valid kit colour and no fun fact. Only `home` and `away` are used (`_bsdKitColors`, the shot dots' colours).
- **field-tonight** `SoccerMatch.decodeBsdMetadata` (`src/SoccerMatch.fs`), fetched from `src/Program.fs` for a game whose `BsdEventId` is all digits (else no request): decodes `event_id`, `jerseys.{home,away}.{player,GK}` (a kit is kept only when `base` is 6 hex, lower-cased; `real` defaults to false when absent) and `funfacts` (a string or `{ sentence }`, blanks dropped). `DossierView` draws a colour from `hexKitColor` over `HomePlayer` and `AwayPlayer` only (`real` and 6 hex, the same rule). A final game's raw answer is kept in `localStorage` under `field-tonight:bsd-metadata:<id>`; a game in play is fetched again. Its decoder and its suite fixture also tolerate `"GK": null` and a kit with only `base` and `real`; neither shape was among the 56 kits read above.
- **Not read by anything:** `g.bsdJerseys` and `g.bsdFunfacts` (client) are set and have no reader; the `funfacts` that `_bsdFetchMetadata` returns are dropped by its callers; field-tonight decodes `GK` and `funfacts` and nothing reads `HomeGk`, `AwayGk` or `FunFacts` (grep over its `src`, outside the decoder and the suite); `number`, `sleeve`, `type`, the stripe keys and `type_id` feed no colour path; **`ai_preview` is read by no code in the four repositories.** They are on this page because BSD serves them, not because anyone consumes them.
- **Integration status: UNTESTED end to end** (no deployed page was read for a drawn colour by this entry). **Read:** the input shape the three readers parse, `jerseys.home.player` and `jerseys.away.player` with `real`, `base` and `funfacts`, on 16 of 16 answers. **Not read:** a non-ok vendor answer, a match in a league other than the 13 read, and what `type_id` means.
- jubilant-bassoon's copy of this file must be synced with this change.

## Game Intelligence Object (`GIO v1`, `field-laboratory` assembled, pull-only, ADR-002 compliant)

Canonical per-game factual intelligence contract. **Served by the relay: `GET /v2/gio?sport=<sport>&date=<YYYY-MM-DD>&event=<ESPN event id | slate id | NHL game id>`** (`src/gio-v1.js`; 400 with `missing required params: sport, date, event` when any is absent or empty, 404 when the game is not on that day's slate, 502 when the slate did not answer; `Cache-Control: public, max-age=30` for a live game, `300` otherwise), pull-only, without proprietary watch-value/drama judgments (`ADR-002 / Rule F`). `field-laboratory` (`scripts/gio-lib.mjs`) is a second assembler that builds the same object from the relay's pull routes (`/v2/games`, `/context/game/{id}`, `/espn-summary/...`) and is held to this contract; the relay's route is the one a client calls.

```jsonc
{
  "schema": "field.gio.v1",
  "id": "espn:401910098",               // canonical relay FieldGame id
  "archiveId": "NBA_2026-12-13_e401910098", // ARCHIVE_DB id when resolved, else null
  "espnEventId": "401910098",           // null when no ESPN id could be established (see `identity`)
  "identity": {
    "espn": "slate",                    // how espnEventId was obtained: slate | archive_twin | none | ambiguous | start_mismatch | lookup_failed | not_attempted
    "bsd": "not_applicable",            // how the BSD id was obtained: archive_stored | none | lookup_failed | not_attempted, or not_applicable for a sport BSD does not cover (no `bsdLeagueId` in V2_LEAGUES)
    "providerIds": { "espn": "401910098", "nhle": null, "bsd": null }   // crosswalk metadata, NOT the GIO's identity (`id` is); nhle is the NHL's own game id for an NHL game, bsd is the BSD event id the archive stored for a soccer game
  },
  "sport": "nba",
  "league": "NBA",
  "state": "pre | live | final",
  "start": "2026-12-13T20:00Z",
  "venue": {
    "name": "Barclays Center",
    "city": "Brooklyn",
    "state": "NY",
    "indoor": true                      // basketball: true when ESPN's summary venue says grass false (a court), false when grass true. HOCKEY (2026-12-17): the ESPN SCOREBOARD venue's own `indoor` boolean, never the surface (a rink is no roof: temporary rinks are built for outdoor games). null for every other sport (a surface flag is not a roof), when the summary has no grass key (soccer) or no summary, and for hockey when the scoreboard did not answer, did not list the game or carried no flag
  },
  "broadcast": {
    "streams": [{ "label": "DAZN (YES)", "market": "Home", "type": "Streaming" }],
    "hasOta": false
  },
  "competitors": {
    "away": { "name": "Boston Celtics", "abbr": "BOS", "score": 115, "linescores": [23, 24, 44, 24],
              "shortName": "Celtics", "rank": null,   // the next four are from ESPN's scoreboard (2026-12-23); see "The scoreboard facts" below
              "records": { "total": "18-6", "home": "10-2", "road": "8-4", "conference": null },
              "probable": null,                       // MLB and NHL: { "player": "...", "wins": "9", "losses": "4", "era": "3.10" }
              "shootoutScore": null,                  // soccer: this side's total in a penalty shootout (2026-12-25); null when there was none
              "teamLeaders": [ { "category": "Points", "player": "...", "displayValue": "31", "window": "game" } ],   // ESPN's scoreboard list for this side, at most three (2026-12-23); null when none. NOT `leaders[]`, which is another feed
              "statistics": [ { "name": "fieldGoalsMade-fieldGoalsAttempted", "label": "FG", "value": "12-23" } ] },   // ESPN's box score for this side (2026-12-24); null before the start; see "Team figures" below
    "home": { "name": "Brooklyn Nets", "abbr": "BKN", "score": 105, "linescores": [29, 26, 22, 28], "shortName": "Nets", "rank": null, "records": null, "probable": null, "shootoutScore": null, "teamLeaders": null, "statistics": null }
  },
  "status": { "detail": "In Progress", "clock": "4:12", "period": 3 },   // the live facts below are ESPN's scoreboard's (2026-12-23, step 2b); see "The live facts"
  "situation": { "downDistanceText": "3rd & 4 at MICH 32", "down": 3, "distance": 4, "isRedZone": false, "lastPlay": "..." },   // only while in play, and only the keys of the sport: baseball { outs, balls, strikes, onFirst, onSecond, onThird, lastPlay }; every other sport { lastPlay }
  "scoring": { "goals": [ { "player": "A. Name", "clock": "12'", "penalty": false, "ownGoal": false, "side": "home", "teamAbbr": "ABC" } ], "redCards": [ { "player": "B. Name", "clock": "77'", "side": "away", "teamAbbr": "XYZ" } ], "yellowCards": [ { "player": "C. Name", "clock": "30'", "side": "home", "teamAbbr": "ABC" } ] },   // a soccer game that has started; `side` keys into `competitors`
  "scoreboard": { "series": null, "odds": { "details": "BOS -7.5", "overUnder": 213.5, "provider": "DraftKings" }, "indoor": true, "broadcast": "ESPN" },   // beside `context.seasonSeriesSummary`, `market`, `venue.indoor`, `broadcast.streams`: another feed, replacing none
  "market": {
    "provider": "DraftKings",
    "details": "BOS -7.5",
    "overUnder": 213.5,
    "moneyline": { "away": -316, "home": 255 },
    "impliedWinProb": { "away": 0.729, "home": 0.271, "draw": null }   // draw is a number only when the price block has a draw price (drawOdds.moneyLine): a three-way market; the shares sum to 1
  },
  "leaders": [   // every category ESPN's summary lists, per side, in ESPN's order; no cap (2026-12-24). Read that day: basketball and hockey 6 in all, NFL and college football 8 to 10, soccer 4 to 10
                 // `category` is the source's key ("passingYards"); `label` is the words to show ("Passing Yards"): ESPN's short or full display name, null when it sent neither; an NHL three-star's label is its category (2026-12-25)
    { "category": "points", "player": "...", "teamAbbr": "BOS", "displayValue": "...", "window": "season | game | null" }
  ],
  "context": {
    "brief": null,                      // text of ONE stored brief from ARCHIVE_DB, else null
    "briefType": null,                  // that brief's `brief_type` (game_brief | game_recap | night_owl | pre_game | game_live | ...), beside the text; null when `brief` is null
    "injuriesCount": { "away": 0, "home": 0 },   // injured players per side. A soccer game: BSD's `unavailable_players` entries whose status is "injured" (null when BSD listed no entry). Any other sport: ESPN's count, null when the summary has no injuries list or there is no summary; {away, home} once the list is present (0 for a team with no entry)
    "suspensionsCount": { "away": 0, "home": 0 },   // BSD only (a soccer game): entries whose status is "suspended", per side. null when BSD listed no entry, and for every sport BSD does not cover
    "unavailablePlayers": {              // BSD only (a soccer game); null under the same rule as suspensionsCount. Every entry with a name, in BSD's order
      "away": [ { "name": "Kaka Scabin", "status": "injured", "reason": "Knee Injury" } ],    // status: BSD's word, verbatim ("injured" | "suspended" seen); reason: BSD's free text, verbatim, null when BSD sent none
      "home": [ { "name": "Tim Ream", "status": "suspended", "reason": "red_card_suspension" } ]
    },
    "seasonSeriesSummary": null,        // factual series string when available
    "round": null,                      // ESPN's `type.text` for the round (2026-12-23); null when not sent (it was on none of 10,524 saved events)
    "note": null                        // ESPN's headline note, e.g. "AWM New Orleans Bowl" (2026-12-23); null when not sent
  },
  "provenance": {
    "assembledAt": "2026-12-14T17:20:00Z",
    "sources": {
      "slate": "ok | unavailable",
      "context": "ok | not_archived | unavailable",
      "summary": "ok | unavailable",
      "nhl": "ok | unavailable",          // present only for a game the NHL adapter was asked about (an NHL slate game)
      "scoreboard": "ok | unavailable",   // present only for a hockey game whose ESPN id is known (2026-12-17) and about the ROOF FLAG only (the read itself is `groups.scoreboard`): ESPN's scoreboard for the slate's date was asked for the venue's roof flag. ok when it listed the game and its venue carried a boolean `indoor`; unavailable for a refusal, an unreadable body, an absent game or no flag (venue.indoor is then null). Left out with the summary by the ESPN-off switch, and then reads unavailable, as a refusal does
      "bsd": "ok | unavailable"           // present only for a game BSD was asked about (a soccer game whose archive row stores a BSD id: its lineups are always asked, its venue only when no other source supplied the name or city). ok when any BSD document supplied a value that was used
    },
    "groups": {                          // one record per field group: identity, venue, broadcast, linescores, leaders, statistics, market, injuries, series, brief, scoreboard, team, probables, status, situation, scoring
      "identity":   { "state": "ok", "source": "slate" },
      "venue":      { "state": "ok", "source": "espn_summary", "citySource": "espn_summary" },   // + "conflict": {<winning source>: name, nhl_native | bsd: name} when two sources name the venue differently; + "bsd": <reason> when BSD was asked and gave no venue; `source` and `citySource` may also be nhl_native, slate, archive or bsd
      "broadcast":  { "state": "ok", "source": "slate" },                                       // + "territory": "US" when the source is nhl_native
      "linescores": { "state": "ok", "source": "slate" },
      "leaders":    { "state": "ok", "source": "espn_summary" },
      "statistics": { "state": "ok", "source": "espn_summary" },                              // not_applicable before the start
      "market":     { "state": "ok", "source": "espn_summary" },
      "injuries":   { "state": "ok", "source": "espn_summary" },                              // a soccer game with BSD's answer: { "state": "ok", "source": "bsd", "lineupStatus": "confirmed", "beta": false }; + "uncounted": n, "dropped": n when above 0; BSD asked and gave nothing: + "bsd": <reason>
      "series":     { "state": "unavailable", "source": null },
      "brief":      { "state": "ok", "source": "archive" },
      "scoreboard": { "state": "ok", "source": "espn_scoreboard" },                          // the read itself: context.round and context.note come from it
      "team":       { "state": "ok", "source": "espn_scoreboard" },                          // shortName, rank, records
      "probables":  { "state": "unavailable", "source": null },
      "status":     { "state": "ok", "source": "espn_scoreboard" },
      "situation":  { "state": "ok", "source": "espn_scoreboard" },                          // not_applicable before the start and after the end
      "scoring":    { "state": "empty", "source": "espn_scoreboard" }                        // empty: asked, and no goal and no card; not_applicable before the start; source is bsd when BSD's incidents gave them
    }
  }
}
```

- **Which brief:** the one `GET /context/game/{id}` lists first in `archive.gameBriefs` (`game_id` match or an id that embeds the ESPN event id, newest `created_at` first), so the two routes cannot disagree; `briefType` says what kind it is, because `gameBriefs` mixes types (event 401910098, 2026-12-15: `game_brief`, two `night_owl`, `game_recap`, `pre_game`, `game_live`). The game row's `note` is never used for it: in ARCHIVE_DB it is an event or venue label (NBA 72 of 457 rows, 14 to 23 characters; golf `Rico Hoey -14`). (Owner, 2026-12-15: "Besides the text".)
- **The summary leg (2026-12-15):** ESPN's summary is read for every `V2_LEAGUES` entry that has an ESPN path, `<espnSport || 'soccer'>/<espnLeague>` (`espnSummaryPath` in `src/gio-v1.js`; the rule `handleV2Games` uses for its scoreboard): 26 of 31 entries, all of nba, mlb, wnba, afl, nfl, cfb, cbb and the 19 soccer entries (18 with `sport: 'soccer'` plus `wc26`); none for nhl, pga, aflw, atp, wta. Before this date only the 7 entries with `espnSport` were read, so a soccer game was served no venue, market or leaders. The host is the relay's `ESPN_API_BASE`. A game whose summary ESPN does not answer is served with `provenance.sources.summary: "unavailable"` and the fields above null or empty; an NHL game has no ESPN event id on its slate game, so the route establishes one first (see **Identity** below) and asks `hockey/nhl` for the summary under it (`NHL_ESPN_SUMMARY_PATH`; probed 2026-12-15, 3 of 3 events answered 200). Probed 2026-12-15 from a GitHub runner: ESPN answered the summary with HTTP 200 for 15 soccer competitions, one NHL event and four NFL and CFB events.
- **Not stated is not zero:** `context.injuriesCount` is `null` when the summary carries no `injuries` list, and `venue.indoor` is `null` when the summary venue has no `grass` key. Both were `{away: 0, home: 0}` and `false` until 2026-12-15, which said "no injuries" and "outdoor" where ESPN said nothing. `venue.indoor` is read from a surface flag (ESPN's summary venue has no roof key: id, guid, fullName, address, grass, images), so it is served only where a non-grass surface implies a building: **basketball and hockey** (the `V2_LEAGUES` entries nba, wnba, cbb and nhl; `INDOOR_SURFACE_FAMILIES` and `sportFamilyOf` in `src/gio-v1.js`). For football (nfl, cfb), baseball, australian-football, soccer and any entry nobody classified it is `null`, whatever `grass` says: a turf football stadium read `true` until 2026-12-16 (Cramton Bowl, Mercedes-Benz Stadium and SoFi, probed 2026-12-15), and turf says nothing about a roof. Owner decision, 2026-12-16: "Keep for basketball and hockey". A consumer that shows " · Indoor" only for `true` is unchanged; it stops showing it for a football game. **AMENDED 2026-12-17 for hockey** (owner: "Temporary rinks are built for outdoor games, so they can both be played on ice and be outdoors"). MEASURED the same day (field-laboratory run 49945087546, `outbox/espn-summary-gio-fields-20261217T005032Z.{txt,json}`): ESPN's summary says `venue.grass false` for the 2026-01-02 Winter Classic (loanDepot park), the 2026-02-01 Stadium Series (Raymond James Stadium) and the 2026-12-31 Winter Classic (Rice-Eccles Stadium), identically bare, with headers and through `/espn-summary`, so the surface rule served `indoor: true` for an open-air stadium. ESPN's SCOREBOARD venue carries an `indoor` boolean (keys id, fullName, address, indoor): an arena true, loanDepot park true, Raymond James Stadium false, Rice-Eccles Stadium false (one read each). Hockey `venue.indoor` is therefore that flag: `INDOOR_ROOF_FAMILIES`, `fetchEspnScoreboardEvent` and `roofOfRead` in `src/gio-v1.js` ask `GET {ESPN_API_BASE}/sports/hockey/nhl/scoreboard?dates=YYYYMMDD` for the slate's date (ESPN dates its scoreboard by the Eastern date: all three games sat on the board of their own date), edge-cached 300 s (30 s live), one call shared by every game of the date, and read the game's own event by ESPN id; `provenance.sources.scoreboard` says whether it answered. The flag is the VENUE's, not the game's: it says whether the building is enclosed, not how a game in it was staged (ESPN says `indoor: true` for loanDepot park, a roofed ballpark). Basketball keeps the surface rule (`INDOOR_SURFACE_FAMILIES = ['basketball']`): no outdoor basketball game has been read, which is recorded, not decided. NOT measured: whether the scoreboard's `indoor` is present for every NHL arena, or on any other sport's scoreboard. jubilant-bassoon's copy of this contract must be synced.
- **Identity (2026-12-15, source resilience Phase 2):** a game is asked for by `event` = its ESPN event id, its slate id (`espn:<id>` or, for the NHL, `nhl:<NHL game id>`) or the bare NHL game id. The NHL slate (`api-web.nhle.com`) carries the NHL's own game id and no ESPN id (0 of 33 games), so for an NHL game the route reads the archive's NHL rows of the date once (`regular_season_games`, `src/gio-identity.js`) and resolves the ESPN twin by one rule: same archive date, the slate's full team name ENDING with the row's nickname for BOTH teams, and the row's `start_time` the same minute as the slate's. Exactly one row that passes gives `espnEventId` and `identity.espn: "archive_twin"`; two give `ambiguous`, none `none`, one with a different start `start_mismatch`, a failing read `lookup_failed` (and `provenance.sources.context: "unavailable"`), and no archive binding `not_attempted`: in each of those `espnEventId` is null, ESPN's summary is not asked, and the NHL's own documents are still read. The rule joined 33 of 33 NHL games with 0 ambiguous on a runner (field-laboratory run 49606644663); NHL playoff games are in `postseason_games`, which this lookup does not read (UNVERIFIED, no playoff game to read until April). The briefs of an NHL game are asked under both ids (the ESPN id and the NHL id, which an NHL brief's id embeds) and the newest of all is served.
- **An NHL game asked for by its ESPN id (2026-12-24):** the NHL slate carries no ESPN id, so a bare ESPN event id matched no slate game and every NHL game asked for that way answered 404, although the request line above promises it (the ESPN id is what a page's archive row holds). Now, when a number matches no slate game on the NHL slate, the date's NHL archive rows are read once and the game whose ESPN twin is that id is served, by the identity rule above. A failed read answers 502 `archive lookup failed`; no twin, or no archive binding, answers 404 `game not found on slate`.
- **The NHL slate carries the ESPN id (2026-12-27):** `GET /v2/games?sport=nhl` now attaches `espnEventId` from the same archive twin (see "the other boards"), so the two bullets above describe what this route does when the slate gave none. A game with a verified twin is now found by `g.espnEventId === event` and reads `identity.espn: "slate"` (and `provenance.groups.identity.source: "slate"`); `archive_twin`, `ambiguous`, `start_mismatch`, `none` and `lookup_failed` are read for an NHL game the slate gave no id (the twin is looked for again, one more read, and says why it is missing). The id and the row are the same ones.
- **The NHL's own documents (2026-12-15):** for every NHL slate game the route also reads `GET /v1/gamecenter/{id}/landing` and `/right-rail` (`src/gio-nhl.js`, the landing fetch's URL, headers and cache options: `cacheEverything`, 300 s, 30 s for a live game). From them: `venue.city` (`venueLocation.default`), `broadcast.streams` (`tvBroadcasts`, the US entries only; `type` is null: the NHL does not say TV or streaming), `leaders` (the three stars of a FINAL game, `category` "first star" / "second star" / "third star", a skater as "1 G, 1 A", a goalie as "0.952 SV%, 1.00 GAA"), `competitors.*.linescores` (one number per period, overtime and the shootout period included, summing to the score) and `context.seasonSeriesSummary` (worded like ESPN's: "SJ leads series 2-0", "Series tied 1-1", with the NHL's abbreviation). The NHL's documents carry no market, no injuries, no venue state and no surface flag: those stay null for an NHL game without an ESPN summary. Read from six real games on 2026-12-15 (five finals including an overtime and a shootout final, one not started); a game IN PLAY was not captured, so the live shape is UNVERIFIED.
- **The scoreboard facts (2026-12-23, step 2a of field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`):** `competitors.*.shortName`, `rank`, `records`, `probable` and `context.round`, `note` are read from the game's own event on ESPN's SCOREBOARD by `scoreboardFacts` (`src/game-facts.js`), the same reader the game line is written from, so what is served and what the line says cannot differ. `shortName` is `team.shortDisplayName`, else the abbreviation. `rank` is 1 to 25, else null. `records` is `{total, home, road, conference}` (ESPN's summary strings; CFB's `homerecord`/`awayrecord`/`vsconf` read as home/road/conference), and `records` itself is null when ESPN sent none. `probable` is `{player, wins, losses, era}`, strings, each figure null when not sent; null without a named starter. An absent value is null, never 0, "" or false. For a league whose slate is ESPN's scoreboard the route reads the slate's own URL (`espnQuery` included) with the slate's cache options (15 s), so it is the same edge-cache entry (NOT measured: that it is a hit); for the NHL it is the one read that already served the roof flag. It is not asked without an ESPN id or an ESPN summary path (tennis, golf): the three groups read `not_attempted`. A refused, unreadable or event-less board, or an event the reader cannot read, gives null fields and `unavailable` groups and never fails the request. NOT served yet: a fetch time per group. Measured 2026-12-23 over 10,524 saved events: every served value equals what a second reader finds and what the line used.
- **The live facts (2026-12-23, step 2b of the same document):** `status`, `situation`, `scoring`, `scoreboard` and `competitors.*.teamLeaders` come from the same event and the same reader as the facts above (no further request), so they follow the same read, the same cache and the same failure rule: not asked or not read, each is null (`scoring` and `shootoutScore` have a second source: see "BSD's goals and cards" below). `status` is `{detail, clock, period}` (`status.type.description`, `displayClock`, `period`). `situation` is served only while the game's state is `in` and only in its sport's keys (football `{downDistanceText, down, distance, isRedZone, lastPlay}`, baseball `{outs, balls, strikes, onFirst, onSecond, onThird, lastPlay}`, every other sport `{lastPlay}`), and is null when all of them are. `scoring` is `{goals[], redCards[], yellowCards[]}` for a game that has started whose event carries ESPN's `details` list: an entry is `{player, clock, penalty, ownGoal, side, teamAbbr}` (goals) or `{player, clock, side, teamAbbr}` (red and yellow cards; a second yellow is one entry in each list), `player` and `clock` null when not sent. `side` is `home` or `away`, the key of `competitors`, taken from the team id ESPN puts on the entry, and `teamAbbr` is that side's abbreviation; both are null when the id is neither team's. Use `side` to tell the teams apart (two teams can share an abbreviation). On an own goal the side is the team the goal counts for, not the scorer's. Scored penalty-shootout kicks are not goals and are left out; `context.note` carries the penalty result when ESPN sends one, and `competitors.*.shootoutScore` is that side's total as an integer (the event's `competitors[].shootoutScore`, sent only on a match settled on penalties: 2 of 2 such finishes and none of 123 others, read 2026-12-25). A sport whose scoreboard carries no list reads `scoring` null and its group `unavailable`. `scoreboard` is `{series, odds, indoor, broadcast}`, each null when not sent; it stands beside `context.seasonSeriesSummary`, `market`, `venue.indoor` and `broadcast.streams` and replaces none of them. `teamLeaders` is at most three `{category, player, displayValue, window}` per side; `window` is `season` before the start and `game` after it; ESPN sends soccer's pre-game list with a category repeated ("goals" and "goalsLeaders"), and it is served as sent. For a side with no list of its own (measured 2026-12-24: football once play starts), the entries are the categories of the event's game-level list whose player is on that side, so a side can have fewer than three, or none (null). Measured 2026-12-23 over 10,524 saved events: every served value equals what a second reader finds.
- **Period scores for football (2026-12-23, step 3 of the same document):** for NFL and CFB, `competitors.*.linescores` is filled from the same scoreboard event when neither the slate nor the NHL gave a list (the slate's two football boards carry none): one number per period played (in the saved events a finished game has four, five or six), and an entry that is not a number is `null` in its place. `provenance.groups.linescores` then reads `{ "state": "ok", "source": "espn_scoreboard" }`. The list is not read for a game the slate says has not started (`not_applicable`), nor for any other sport. A scoreboard not asked or not read leaves the two lists `null` and the group `unavailable`. `/v2/games` and the game line are unchanged.
- **Team figures (2026-12-24, step 6 of field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`):** `competitors.*.statistics` is that side's box score from the summary (`boxscore.teams[].statistics`, matched by `homeAway`): a LIST of `{name, label, value}` with ESPN's names, labels, order and `displayValue` strings as sent. It is a list and not an object because a name can repeat (NFL lists `interceptions` twice); `label` is null when ESPN sends none; nothing is converted to a number. Read 2026-12-24: basketball 25 per side, NFL 25, college football 15, hockey 14, soccer 27 or 28; a reader must not assume a count or a position. Served ONLY when the summary's own status says the game is in play or completed; otherwise null (`provenance.groups.statistics` `not_applicable`: scheduled, postponed or any other game the summary calls neither, because before the start the same list holds season figures). Baseball (owner, 2026-12-24: basics first, advanced available but hidden at first): ESPN's box score is grouped (batting, pitching, fielding, 171 figures a side), and only named ones are served, in the same list, each entry also carrying `group` (`batting`, `pitching` or `fielding`) and `advanced` (boolean): the basic entries first in box-score order (up to 21), then the advanced ones (up to 38). A name repeats across groups (`hits`, `walks`, `strikeouts`), so a reader keys on `group` with `name`, and shows the advanced ones only when asked. A ratio with nothing to divide by (no walks, no innings yet) is left out, because ESPN sends 0 for it. `label` is ESPN's `displayName`. Other sports' entries have neither `group` nor `advanced`. A grouped box score holding none of these figures is `unavailable`, `reason: grouped_figures_not_served`. Read on finished games only: no baseball game in play (off-season). There are no expected goals in it. The source is ESPN only, so `_espn=off` leaves it `not_attempted`.
- **Precedence:** ESPN's summary wins where it has the value; the NHL's wins where ESPN has none; the slate and the archive come after. A source that lacks a value never replaces one that has it. Where ESPN and the NHL both name the venue and differ, ESPN's is served and `groups.venue.conflict` holds both. `leaders` is one source's list, never a mix: ESPN's category leaders, else the NHL's stars.
- **The BSD venue fallback (2026-12-15, source resilience Phase 3, `src/gio-bsd.js`):** for a soccer game (a `V2_LEAGUES` entry with a numeric `bsdLeagueId`: 14 of 31, epl, mls, ucl, europa, conference, their three qualifying entries, eflchamp, eflcup, laliga, seriea, bundesliga, ligue1) whose archive row stores a `bsd_event_id` (written by `src/bsd-game-join.js`; the route reads it off the row and does not join on the slate's names), BSD is asked ONLY when no other source supplied the venue's name or its city: the event (`GET /api/v2/events/{id}/`: `id`, `event_date`, `venue_id`), then the venue it names (`GET /api/v2/venues/{venue_id}/`: `id`, `name`, `city`). The answer is used only if the id answered is the id asked and the kickoff is within `BSD_KICKOFF_REFUSE_MINUTES` (180) of the game's start; otherwise `provenance.groups.venue.bsd` says why (`event_unavailable`, `event_mismatch`, `kickoff_mismatch`, `no_venue_id`, `venue_unavailable`, `venue_mismatch`, `venue_empty`) and `provenance.sources.bsd` is `unavailable`. BSD ranks last for the name and the city and never replaces a value another source has; where its name differs from the winner's, `groups.venue.conflict` holds both (BSD names differ from ESPN's and the archive's for 4 of 8 measured games, e.g. "MKM Stadium" and "The MKM Stadium"). BSD is also read for who is unavailable and for goals and cards (the two bullets below); no market, leaders or broadcasts come from it. With ESPN's summary answering with a name and a city there is no BSD call at all (18 of 18 soccer summaries of the 2026-12-15 sweep carried both). Cost of the venue fallback: at most two BSD requests per game per 300 s through the edge cache, 4 s timeout each; BSD sends no rate-limit headers (documented ceiling 10 requests a second per IP, 7,500 a day on the free tier).
- **BSD's goals and cards (2026-12-25, `src/gio-bsd.js`, `fetchBsdIncidents`):** BSD is asked for a match's incidents (`GET /api/v2/events/{id}/incidents/`) only when the game is not `pre`, the archive row stores a `bsd_event_id`, and ESPN's scoreboard supplied no `scoring` (not asked, refused, switched off, or an event with no `details` list): with ESPN answering there is no call. `scoring` then has the same shape, `provenance.groups.scoring.source` is `bsd` (state `ok`, or `empty` when BSD lists neither a goal nor a card) and `provenance.sources.bsd` is `ok`; when BSD's answer cannot be used the group is `unavailable` and `scoring` is null. Entries are ordered by minute and `clock` is `12'` or `45'+2'`. An own goal's side is the team it counts for. A `yellowRed` card is in `redCards`; a manager's card is left out. `competitors.*.shootoutScore` is read from BSD's `PEN` period entry in the same case. Cost: one request per game per 60 s while in play, per 300 s after, through the edge cache. BSD covers the 14 leagues named above.
- **Who is unavailable (2026-12-16; owner: "We need injuries and suspensions per side. We need suspensionscount. I'll need the player names and free-text reasons"; `src/gio-bsd.js`, `extractBsdUnavailable` and `fetchBsdLineups`):** for a soccer game whose archive row stores a `bsd_event_id` (the gate of the venue fallback above, but asked whether or not ESPN answered, because ESPN's soccer summary carries no injuries list: 0 of 15 competitions, 2026-12-15), the route reads BSD's `GET /api/v2/events/{id}/lineups/` in parallel with ESPN's summary, and uses the body only if its `event_id` is the id asked. `unavailable_players.{home,away}[]` (`id, name, short_name, status, reason`; 128 entries in 29 of 52 events read 2026-12-16, `status` exactly `injured` 124 and `suspended` 4, outbox/bsd-unavailable-values-20261216T172156Z.json) becomes `context.injuriesCount` (entries whose `status` is exactly `injured`), `context.suspensionsCount` (exactly `suspended`), each `{away, home}`, and `context.unavailablePlayers` (every entry that has a name, in BSD's order: `name` is BSD's `name` else its `short_name`, `status` BSD's word verbatim, `reason` BSD's free text verbatim and null when BSD sent none, never "unknown"). The player's BSD id is not served: nothing reads it. An entry whose status is neither word is listed and counted in neither (`provenance.groups.injuries.uncounted`); an entry with no name is not listed and not counted (`dropped`); neither has been seen in the 128. **Not stated is not zero:** when the lists hold no usable entry the three fields are `null`, because BSD does not say whether an empty list means "none" or "not reported" (21 of 52 answers carried the containers and no entry; 9 of 23 finished games carried entries); once one entry exists, a side with none reads `0` and `[]`. ESPN's count is served (names and suspensions null) only when BSD gave none, and BSD's wins when both exist (never observed for soccer). The group says what BSD said about its own answer: `provenance.groups.injuries` is `{ state: "ok", source: "bsd", lineupStatus, beta }` where `lineupStatus` is the lineups route's four words, `predicted`, `confirmed`, `status-absent` or `status-unrecognised:<word>`, never defaulted to either of the first two (docs/CC-CMD-2026-10-10-bsd-predicted-lineups.md, Rule 99), and `beta` is BSD's boolean or null; when BSD gave nothing it is `{ state: "unavailable", source: null, bsd: <reason> }` (state `ok` and source `espn_summary` when ESPN's count stood in) with the reason `lineups_unavailable` (an HTTP failure, a timeout, a body that is not JSON), `event_mismatch`, `no_unavailable_players` or `no_entries`, plus `lineupStatus` and `beta` when BSD answered about the game. The lists are served in every lineup state, predicted included: an injury is an injury either way, and the state travels beside it so a consumer can say "predicted" (docs/CC-CMD-2026-10-11-predicted-xi-render-decision.md). Cost (Rule 78): one BSD call per game per 120 s (predicted) or 3600 s (confirmed) through the edge cache, the lineups route's own horizons; a lineup with no status, an unknown status or another game's body is not stored; none for a game with no stored id, a league BSD does not cover, or no BSD token. **Orientation (HOLDS in the sample read 2026-12-16, `bsd-unavailable-orientation-probe.yml` run 49884303090, `outbox/bsd-unavailable-orientation-20261216T192627Z.json`):** the side a name is served under is BSD's own key (`unavailable_players.home` is served as `home`), and no entry names a team (an entry carries a player id, never a team id). The probe judged each entry against the player's membership in OTHER sampled documents' XI and bench: 57 of 57 lineups documents' `home`/`away` team ids equal the event's `home_team_id`/`away_team_id`, and of 92 entries 53 could be placed and all 53 sit under their own team's side (home 26, away 27), 0 contradictions; 39 were never seen in another document (no evidence either way). The sample is 57 finished events from 4 leagues over the 21 days to 2026-12-16 (the first page of each day; five days had more pages that were not read), so a league or a game outside it is not covered by this measurement. Pull only (Rule A): nothing is pushed, watched or diffed.
- **The ESPN-off switch (2026-12-16, source resilience Phase 5; owner: "Yes, build the ESPN-off switch"; a request-side switch, the object keeps its shape):** `GET /v2/gio?sport=...&date=...&event=...&_espn=off` leaves ESPN's summary and this route's own scoreboard read out of that one read, so the BSD venue fallback can be read on the deployed Worker, where ESPN otherwise always answers. It is gated by the admin bearer (`Authorization: Bearer <FIELD_MCP_SECRET>`, `mcpBearerMatches` in `src/index.js`; the published relay secret is not accepted: the 10-14 ruling) and fails closed, before anything upstream is read: no bearer or a wrong one is `401 {"ok": false, "error": "espn-off switch not authorized"}`, and a value other than `off` from an authorized caller is `400 {"ok": false, "error": "_espn must be 'off' or absent"}`, both `Cache-Control: no-store`. An authorized read is `200` with the object a real ESPN refusal gives (`provenance.sources.summary` `unavailable`, every group that came from ESPN `unavailable`, BSD asked and its venue filled, and for a match under way or over its goals and cards), `Cache-Control: no-store` and `X-FIELD-Espn-Switch: off`; the slate (which for most leagues is ESPN's scoreboard), the archive and the NHL's own documents are read as always. The switch is marked by the header and not by the body: no client sends it, and a body saved without its headers is indistinguishable from a real ESPN outage. Consumer: `scripts/v2-gio-soccer-live-verify.mjs` (workflow `v2-gio-soccer-live-verify.yml`, secret `FIELD_MCP_SECRET`). The jubilant-bassoon copy must stay byte-identical (Rule 86).
- **Field-group provenance (2026-12-15):** `provenance.groups.<group>.state` is `ok` (a value is present; `source` is `espn_summary`, `nhl_native`, `slate`, `archive`, `bsd`, `archive_twin` or `espn_scoreboard`), `unavailable` (no value, and a source that could carry it was asked or is the slate), `empty` (the `scoring` group only: asked, and there is no goal and no card; `source` is named and the three lists are served empty), `not_applicable` (no value and none can exist: `linescores` and `scoring` of a game that has not started, `situation` of a game that is not in play) or `not_attempted` (no value, and the source was not asked: ESPN's summary has no ESPN id to be asked for, the archive no id to look up). `provenance.sources.summary` is unchanged and reads `unavailable` for both of the last cases; the groups are what tell them apart. No number in the object is a default: an absent one is null, and its group is `unavailable` or `not_attempted`.
- **Fetch times (2026-12-25, section 3c of field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`):** the groups `scoreboard`, `team`, `status`, `situation`, `scoring` and `probables` also carry `fetchedAt`: an ISO time, when the answer named by `source` left that source (HTTP `Date` minus `Age`, so an answer served from the edge cache keeps the time it was fetched; BSD's is kept with the cached copy). It is null when `source` is null and when the time cannot be read. It is the time of the source's answer, not of any fact in it, and it can be later than `assembledAt` by about a second, because HTTP dates carry no fraction. The other groups do not carry the key.
- **No silent empty masking:** `provenance.sources.*` explicitly distinguishes `ok`, `not_archived` (`resolved: false` on `/context/game/{id}`), and `unavailable` (upstream/network failure).
- **Consumer:** `jubilant-bassoon` (`prototype.html` Story Portal GIO block): reads `GET /v2/gio?sport=<game.sport>&date=<slate date>&event=<game.espnEventId>` and renders the served object (venue, the brief with its `context.briefType` beside it, series, injuries, and the `provenance.sources` line); it assembles nothing itself (owner, 2026-12-15: "Serve from the relay"). For a soccer game whose `context.unavailablePlayers` is served (2026-12-16) it shows the injured and suspended counts per side with the teams named, every unavailable player under their team with BSD's own `status` word and free-text `reason` (escaped as text; a missing reason is shown as none, never as a word), and the lineup's state from `provenance.groups.injuries.lineupStatus` beside the list (`predicted lineup`, `confirmed lineup`, `lineup status not stated`); it does not also show the one-number "Listed Injuries" line for such a game, and when the three fields are null it shows no injuries, suspensions or unavailable row and no zero in their place. A non-200, a body that is not JSON, or another `schema` is a named failure in the block, and a game with no `espnEventId` says so. Held by `scripts/check-prototype-gio.mjs` there (mocked relay, 29 rows, 20 mutants) and, on a runner, against this route (`prototype-gio-check.yml`, `live`).


## GET /v2/gio/journalism — the archive-backed, click-for-claim brief (relay-owned, written 2026-12-27)

**Added 2026-12-27**, on the owner's ask of 2026-12-26 ("Write the code for all three, the click for claim, the archived backed items and the nimble and well spoken Items"). Schema `field.gio.journalism.v1`. **Served by the relay: `GET /v2/gio/journalism?sport=<sport>&date=<YYYY-MM-DD>&event=<ESPN event id | archive row id>`** (`src/gio-journalism.js`, wired in `src/index.js` beside `/v2/gio`; `src/gio-v1.js` is untouched). Pull-only and read-only: it reads `ARCHIVE_DB` (`regular_season_games`, `briefs`), writes nothing, and is never pushed.

**Statuses.** `400 {"ok": false, "error": "missing required query params: sport, date, event"}` when any is absent or empty; `503 archive database unavailable` without the binding; `404 game not found in archive` when no row has that event id (or row id) on that date; `404 game not finalized in the archive` when the row has no `finalized_at` (ADR-002 amnesty zone: the clauses state archived drama numbers, which are permitted only once the game is over; the route fails closed and serves no journalism object beside the refusal); `500 archive journalism read failed` when D1 throws; `200` with `Cache-Control: public, max-age=300`.

**The lookup, as measured 2026-12-27 against the live archive.** The row is `WHERE (espn_event_id = ? OR id = ?) AND date = ?`. For NHL the archive holds two row kinds: the ESPN twin (`NHL_<date>_e<ESPN id>`, 676 rows, 9-digit ids) and GameDO's (`nhl_<date>_e<NHL game id>`, 44 rows, 10-digit ids). This route does not resolve an NHL game id to its ESPN twin (`resolveNhlTwins` in `src/gio-identity.js` is what `/v2/gio` uses for that). Until 2026-12-27 the NHL slate carried no `espnEventId` (0 of 11 games on 2026-12-26 from `GET /v2/games?sport=nhl&date=2026-12-26`, against 8 of 8 for NBA the same day; it now carries the archive twin's, "the other boards" above), and a client that takes the id from the archive row (`/context/date/<date>` `espn_event_id`, which is what field-tonight sends) has one for every NHL game. Measured 2026-12-27 against the deployed route: 38 of 38 NHL finals of 2026-12-20 to 12-26 answered 200 by that id (36 ESPN-keyed rows, and 2 GameDO rows whose `espn_event_id` holds the NHL id), `outbox/gio-journalism-nhl-coverage-2026-12-27.out`. Nothing in this route waits on the slate gap, which stays open for slate consumers (`docs/CC-CMD-2026-11-22-nhl-feed-espn-event-id.md`).

**The object (200).** `schema`, `gameId`, `espnEventId`, `sport`, `league`, `date`, `home`, `away`, `score {home, away}`, `storyShape {key, label}` (`key` one of `wire_to_wire`, `late_heist`, `second_half_separation`, `rematch_flip`, `quiet_crack`, `level_finish`, `routine_hold`; `level_finish`, label "Level finish", added 2026-12-31: a final score that is level takes it in the default's place, so a drawn match is no longer a "Routine hold", and every other key still wins over it; from 2027-01-02 no key is chosen from the drama peak: `late_heist` is a market upset (`analyses.delivery.upset`) on a row whose `went_to_ot` is 1, and a row that says 0 or does not say takes the next key that fits; `wire_to_wire` is a win by 15 or more with the winner ahead after every period, read from period scores the archive row does not carry, so the route serves none today; field-tonight shows `label` as served and does not refuse a key it does not know, `shapeOfKey` in its `src/GioJournalism.fs`), `archiveWindow {games, from, to, label}`, `brief {text, numeralCount, numeralBudget, clauses[]}`, `beatNotebook[]`, `callback` (`null` unless FIELD's own earlier brief of a prior meeting was found: `{gameId, date, briefType, excerpt, fetchedAt}`, where `date` is the archived game's date, the one the lead names, `excerpt` is the brief's first sentence, and briefs of type `game_live`, `pre_game` and `pre_game_overwritten` are never quoted), `analyses` (`outlier`, `rematch`, `delivery`, each with a `status` of `found`, `nothing_notable`, `insufficient`, `not_applicable` or `unavailable`, and a `why` or the full finding when found) and `provenance {assembledAt, sources {archive, briefs}}` (`ok` or `empty`).

- **`brief.clauses[]`** is the click-for-claim surface: each is `{id, text, role, receipt}` with `role` one of `lead`, `caveat`, `callback`, `beat_thread`, `evidence`. `receipt` is `{claimKind, standing, method {name, version, needs}, sample, window, facts[], alternatives[], asOf, limits[]}`; `claimKind` is `measured` or `inferred`, a fact is `{statement, sources[]}` and a source is `{provider, from, field, fetchedAt}`; an alternative is `{explanation, status, evidence}`.
- **Numeral budget.** `brief.numeralBudget` is 3 and `brief.numeralCount` is at most that; the clauses are pruned to one lead angle (a broken beat-notebook thread, else the market upset, else a rematch, else an archive outlier).
- **Minimum samples.** An outlier needs 10 archived peer games of the sport, a beat thread needs 5 of the team's prior games; below that the analysis is `insufficient`, never a zero.
- **Stamps.** `asOf` and `fetchedAt` are ISO-8601 UTC instants. The archive stores `finalized_at` as `YYYY-MM-DD HH:MM:SS` in UTC with no zone mark (D1 `datetime('now')`); the route marks it `Z` and does not otherwise change it.
- **What it is not.** It computes no drama score and gives no watch recommendation: the drama figures it states are the archive's own post-game values, ranked against the archive's other games of that sport (ADR-002 Rule F, Rule A pull-only).

**Consumer:** `field-tonight` (`src/GioJournalism.fs` decodes it strictly into `ArchiveBrief.TraceableBrief` and refuses another `schema` or an unknown `claimKind`; `src/DossierView.fs` renders each clause as a button that opens its receipt). The client asks once per finished game when its Dossier opens and only when the game carries an ESPN event id. **Held by** `scripts/check-gio-journalism.mjs` (17 rows, 19 mutants, counted 2026-12-31) and by the real-row run recorded in the session document. The `jubilant-bassoon` copy of this file must stay byte-identical (Rule 86).

**Pass 2 additions (2026-12-27, purely additive on `field.gio.journalism.v1`).** `brief.perClauseNumeralOk` (boolean: every clause carries `<= 1` numeral), `teamCallbacks[]` (each side's most recent non-rematch archived game holding a post-game brief in `briefs`: `{team, gameId, date, opponent, briefType, excerpt, fetchedAt}`; used as the callback clause when no rematch `callback` exists), `analyses.process` and `provenance.sources.r2` (`ok` or `empty`), and `actorMemory[]` (filled from 2026-12-30; held back from 2026-12-27 while nothing wrote `lineups.json`): up to two players of this match, the sent off first and then the scorers, each `{playerId, playerName, team, trigger ("dismissal" or "goal"), window, text, clauses[]}`, the clauses in the click-for-claim shape with a `measured` receipt. It is that player's run in this competition up to and including this match, made by the first player reader (`field.gio.player.v1`, described at the end of `GET /v2/gio/player` below; ended at the match's date). It is `[]` until this match's full-time copy of `incidents.json` is stored, and a run that does not reach this match is not attached. `formatEditorialPromptPacket` strips any clause backed by `drama_peak` / `drama_median` before returning prompt text (ADR-002 PROHIBITED #3) and is wired for finalized games only in `src/context-assembler.js` (`gio_archive_editorial`, `buildGioArchiveEditorialContext`; priority 35, budget 360, skipped above 540 tokens with a log line; the packet ends with the line `[END GIO ARCHIVE EDITORIAL BRIEF]`, and the recap figure check (2d) reads nothing between the header and that line). The prompt packet carries the approved clauses, the callback, the beat threads and the player notes (under `Archived player notes:`); it does NOT carry `analyses.process`. A packet that would pass 540 tokens leaves player notes out, the last first, and logs it.

**`analyses.process`** (R2 `bsd/<prefix>/<bsd_event_id>/stats.json` shotmap against the final score; `inferred`, finishing or goalkeeping variance and game-state effects named as open `alternatives`). A shot's side is its boolean `home` and an own goal is `gtype: "own"` (read from 2,305 real shots of 80 finished matches, `outbox/gio-shot-side-orientation-probe-2026-12-27.out`; the shot has no `is_home`, `goal_type` or `situation`). **Statuses:** `found`, `nothing_notable` (level, or the result agrees with the shots), `insufficient` (under 10 non-own-goal shots), `unavailable` (no final score; a shot with no boolean side, named and never counted for the away team; or **a stored copy the hourly finalize pass has not replaced yet**: `src/bsd-finalize.js` marks the full-time copy `final`, and the in-play capture it replaces held fewer shots than BSD served in 22 of 29 compared matches, e.g. 25 stored against 28 served with different xG totals, `outbox/bsd-stored-copy-2026-12-26.md`; at 10 matches an hour that backlog of about 1,760 clears in about a week) and `not_applicable` (no archived shotmap, or a competition with no R2 prefix). **It says which trigger fired, and words a shot count only where `src/shot-figures.js` does:** an xG gap of 0.75 or more, on xG that BSD measured for every counted shot, gives `statement` "<winner> took the points even though <loser> carried the better of the chances" and a first fact "<loser> out-created <winner> by A to B xG". Shots alone give "<winner> took the points on the smaller share of the shots" and a second fact "<loser> took n of the match's m shots while <winner> took k", and they fire only when the shot module says a count is worth stating (the side with more shots was not ahead, has at least twice the other side's and at least 10) AND either xG is not usable or the side with more shots also had at least as much xG. A count "(n shots to m)" follows the xG fact only when the same rule holds; otherwise the fact carries no count. xG level to the cent reads "xG was level at A each". `limits` names the number of shots measured. An estimated or missing xG on a counted shot makes the match unusable on xG and `limits` says "xG is not used"; an estimated own goal does not (BSD estimates an own goal's xG; own goals are not counted shots). On 63 real decided matches the finding now fires 6 times, 3 on xG and 3 on shots alone (`outbox/gio-process-trigger-rate-probe-2026-12-28.out`); the earlier 40%-share bar fired 11 times, 3 of them with the winner ahead on xG. **The R2 path is reached by the archive's competition label, not a key** (`regular_season_games.sport` holds "La Liga", "Serie A", "UEFA Champions League"): 13 of the 14 labels that carry a BSD id map to the prefix that holds their matches (`outbox/gio-r2-prefix-by-label-probe-2026-12-27.out`); "UEFA Europa Conference League Qualifying" has no object in the bucket and answers `not_applicable`.

**Held by** `scripts/check-gio-r2-depth.mjs` (25 sync + 4 async rows on real captures, 38 mutants, counted 2027-01-02: the routed case and its mutant went to `scripts/check-player-intel.mjs` with the route).

## GET /v2/gio/player — one player's record (relay-owned; the first reader written 2026-12-27 and routed 2026-12-30; this version 2027-01-02)

**Served by the relay:** `GET /v2/gio/player?playerId=<BSD player id>&name=<display name>[&league=<league key>]` (`src/player-intel.js`; player plan step 6, `field-laboratory` `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`). Pull-only; writes nothing. **It replaces `field.gio.player.v1` on this route:** `sport` and `team` are no longer parameters and the object is another shape. No caller existed when it changed (searched 2027-01-02: no code in `field-tonight`, `jubilant-bassoon`, `field-laboratory` or `field-playground` names the route). The first reader is described at the end of this section: it is still what `actorMemory[]` above is made from.

**One analysis, run in two places.** The record is made by the laboratory's analyses, run here as they are. `src/player-intel.bundle.js` is the laboratory's built file (`field-laboratory` `test/player-intel.bundle.mjs`, the same bytes): it holds the analyses and the reading of the player tables, so which matches count, what is compared and how a sentence is worded are decided in one place. `src/player-intel.js` computes no figure and words no sentence. It checks what was asked, brings the built file its rows and the one stored file it asks for, and turns its answer into a response.

**Parameters.** `playerId`: a whole number above 0, at most 15 digits. `name`: required, because the player tables hold no names; trimmed, 80 characters or fewer, no control character. It is the name the record's sentences use; it is checked against nothing, and the answer says so (`player.nameFrom: "caller"`). `league`: optional, one of `epl`, `mls`, `eflchamp`, `laliga`, `seriea`, `bundesliga`, `ligue1`; without it the league is that of the player's latest league row of this season.

**Statuses.** `400` with `error` for a parameter that breaks a rule above, before anything is read; `503` without `ARCHIVE_DB` or `FIELD_DATA`; `404` with `status: "no_rows"` when `bsd_player_match` holds no row for that id (it carries `schema`, `ok: false`, `player`, `analysis` and `error`, and no `record`); `500 player record refused` with `detail` when the analyses refuse a row they are given; `500 player read failed` with `detail` when a read throws or returns no list of rows; otherwise `200` with `Cache-Control: public, max-age=300`. A failed read is a failed answer: the route never answers from fewer reads, and it never falls back to the stored team sheets and match events.

**What is read.** D1 `bsd_player_match` and `bsd_player_match_status` (the player rows, `GET /quality/player-rows` below) and `regular_season_games` (final scores, joined on `bsd_event_id`): three statements in one batch (every competition's seasons, the player's rows, the red cards of his matches), then three in a second batch for his league season (its rows, its matches, their final scores). A player with no league row of this season gets the first batch only. R2: at most one file, `bsd/<competition>/<event id>/stats.json` of the last match he came on in, for its shot list, and only the copy the finalize pass marked `final: 'true'`; an in-play copy is not read, and the record then says no full-time shot list is on file. No figure of the tables is taken from a stored file. **This season only:** for each competition the season read is the one holding its latest match in `bsd_player_match_status`. Rows of earlier seasons are stored, are counted in `reads.left_out.earlier_seasons`, and are read by no analysis yet.

**The object (`200`).** `schema: "field.gio.player.v2"`, `ok: true`, `status: "ok"`, `player {id, name, nameFrom}`, `analysis {mark, reads}` (`mark`: the first 12 characters of the sha256 of `src/player-intel.bundle.js`; `reads`: the version of the table reading), `assembledAt` (ISO-8601 UTC), `reads` and `record`.

**`reads`: what this record was made from.** `version`; `seasons` (competition to season id, for each competition he has a row in this season); `league` and `league_season` (`null` with no league row of this season); `rows` (his rows read); `left_out {earlier_seasons, season_not_settled}` (his rows not read: of a season before the competition's latest, or of a competition whose latest season cannot be told because two seasons end on the same day); `others {players, rows}` (the other players of that league season); `points {stated: true, matches, rows}` or `{stated: false, why, events}` (every team's points a match from the league season's final scores, for the opponent-strength test: `matches` is the league matches scored and `rows` his rows given an opponent's figure; not stated when a league match has no single final score on file or one club name meets two provider team ids, and the test then reads `not tested`); `sendings_off {known, not_known}` (his rows whose match is known to have had a sending-off or none, and those where that is not known); `shots {event_id, listed, counted, his, why}` (the shot list of that one match: lines on file, lines `src/shot-figures.js` counts as shots, and his; `why` is `null` or the reason there is no list); `written_to` (the latest `written_at` among the rows read, or `null`).

**`record`: the laboratory's record.** `player {id, name}` (`id` is a string), `rules {latest, one_in, arrangements, compare_minutes, fewest_others, figures[]}` (the last 5 matches, 1 in 60, 20,000 arrangements, 450 minutes, at least 10 others, 13 figures), `left_out[]` (sentences naming matches that do not count: preseason and friendly matches, and matches with no competition marked, which are listed and never guessed) and `entries[]`. An entry is one analysis of one figure: `analysis` (`change`: the last five matches against the ones before; `trend`: the direction across the matches; `comparison`: against the same position in the same league, 450 minutes or more; `match`: the last match, read off its row, with its shots), `figure` (one of `rules.figures`, empty for `match`), `matches`, `last_match` (the date of the last match it uses, or `null`) and `outcome`, one of five. `found` carries `claim`, `reasoning`, `facts[] {statement, value, how, rests_on}`, `alternatives[] {explanation, test, by}` (the evidence test: opponent strength, a different position, a sending-off, too few minutes; `test` is `not tested`, `ruled out` or `still possible`), `standing` (`counted`, `alternatives ruled out` or `open`), `unsettled` (how many alternatives are not ruled out), `period`, `method {name, version, needs}`, `as_of`, `limits[]` and `paragraph` (the claim, its facts and its alternatives as one text). `nothing notable`, `unavailable` and `not applicable` carry `why`. `insufficient` carries `have`, `need` and `of`. A player whose rows are all of earlier seasons gets `200` with `reads.rows: 0` and no entry `found`.

**What it is not.** Each measure stands on its own: no combined player rating (the provider's own included), no drama score, no prediction and nothing that says what to watch (ADR-002 Rule F, Rule A pull-only). A comparison says the player stands above or below the others on one figure and does not call that a strength or a weakness.

**Held by** `scripts/check-player-intel.mjs` (13 cases, 40 on-purpose breaks with `--mutate`, counted 2027-01-02; in `deploy.yml` and `guards.yml`): on saved made-up matches in the relay's own tables (`node:sqlite` for D1, an in-memory R2) the route's answer must equal `scripts/fixtures/player-intel-expected.json` for `scripts/fixtures/player-intel-fixture.json`. Those two files and the built file are byte copies of the laboratory's. The laboratory's own check (`field-laboratory` `scripts/check-player-intel.mjs`, in `verify.yml`) requires the same answers of a fresh build and pins the three files by sha256 (`test/player-intel-pin.json`), and its `drift-sentinel.yml` compares the relay's three copies with that pin every day. The answers are compared on those saved matches, not on every input. **Consumer:** none yet. The player view on `field-tonight` (player plan step 7) is the first; until the deployed answer for one real player has been compared with the laboratory's record (the step's done condition), the route is staged, and `outbox/cc-session-2027-01-02-player-plan-step-6.md` holds the commands.

**The first reader (`field.gio.player.v1`): off the route, still what `actorMemory[]` is made from.** `loadPlayerRunFromArchive` (`src/gio-r2-depth.js`, unchanged) reads D1 `regular_season_games` and R2 `bsd/<prefix>/<bsd_event_id>/lineups.json` and `incidents.json`, and writes nothing. `GET /v2/gio/journalism` calls it for up to two players of a finished match. Its `status` is one of `found`, `insufficient` (under 5 appearances: `have`, `need`), `unavailable` (no match readable, or the player is on none of the club's sheets) or `not_applicable` (a competition with no R2 prefix). The stored match files it reads are kept: the plan's step 6 keeps them as a backup for rebuilding the player tables, never as a fallback for the route. The four paragraphs below describe this reader as they did while it was the route.

**The object (`found`).** `schema: "field.gio.player.v1"`, `status`, `playerId`, `playerName`, `team` and `league` as the archive spells them, `sport`, `window {from, to, label}`, `counts {matchesRead, appearances, starts, subApps, goals, bookings, dismissals, missed, suspended}`, `recentChange {minutes, bookings}` (the last five appearances against the earlier ones: minutes by 20 or more, share of appearances with a card by 30 points or more), `brief {text, clauses[]}`, `provenance {assembledAt, asOf, unreadableMatches}`.

**What is counted.** The club's 24 most recent finished matches of that competition (ended at the match's date when the journalism route asks). Only matches with a confirmed team sheet and a full-time (`FT`) record whose stored `incidents.json` is the finalize pass's full-time copy (`final: 'true'`). Only that club's side of each match. The run starts at the first match where the player is on the club's sheet (starting, bench or unavailable). Own goals are not goals; a booking is any card; a dismissal is a red or a second yellow; a suspension is an unavailability reason containing `suspen`. A match that could not be read is named in `limits` and never counted as missed.

**What is not said (BSD lists some players with no id).** A player the match events name but the sheet does not: that match is not counted. A side whose sheet has an unnamed entry: nobody is reported absent from it. A substitution with no incoming id: nobody on that side's bench is reported unused. One with no outgoing id: nobody unsubstituted on that side is reported to have played to the end.

**The sentences.** One or two, each carrying at most one number; no drama or watch words and nothing about the archive itself. A competition or club whose name carries a digit is left out of the sentence (`league`, `the club`).

## GET /quality/figure-window — the figure-window record (relay-owned, written 2026-12-18)

**Added 2026-12-18**, `docs/CC-CMD-2026-08-23-finality-dimension.md` (field-laboratory), ask A3 stage 2, on the owner's ruling "We want whatever gets us the most information without deleting or overwriting anything." Producer: `src/figure-window.js`, written by the `JOURNALISM_QUEUE` consumer's `game-brief` branch (`src/index.js`). **The client does not read this route or the job field below; it is here because the relay owns every contract (Rule 60) and the file is kept identical.**

**What it is for.** The prompt tells the model which number is a season figure and which a game figure (`Season leaders:` before the game, `Game leaders:` once it has started; the number itself carries no window). A stored brief is overwritten by the next cycle and the prompt is not stored, so nothing could later ask whether the brief kept the label. This records, at the one moment both are in hand, the text just written, the leaders the prompt carried and a verdict per count figure.

### The queue-job field `leaders` (producer: the slate enqueue site, consumer: the `game-brief` branch)

```
leaders: { window: 'Season' | 'Game',                       // Season exactly when the game has not started (state 'pre')
           groups: [ { abbr: string, items: [ { player: string, value: string, cat: string } ] } ],   // up to 3 items per team, in the prompt's order
           text:   string }                                  // the exact segment inside the prompt: "Game leaders: STL: Mason McTavish 2 Goals, ... · BOS: ..."
       | null                                                // the game's line carries no leaders
```

Sent only by the dominant slate enqueue site (the `game-brief` send that carries `prompt: gamePrompt`). Every other enqueue site, and any job queued before this field existed, has none, and is recorded as `no-comparator`. `src/game-line.js` `buildGameLineParts` builds both the line and this object from one extractor, so they cannot disagree; `buildGameLine` is its `line` and its output is pinned byte for byte against 48 real scoreboard lines (`scripts/fixtures/game-line-leaders-golden.json`).

### The table `figure_window_records` (ARCHIVE_DB, created at runtime by `ensureFigureWindowTable`)

One row per briefs write by the consumer, **INSERT-only**: no UPSERT, UPDATE or DELETE exists anywhere, so a later cycle for the same game adds a row and the first stays as written. It changes no `brief_text`, `quality_score` or `scoring_version`, retries nothing and refuses nothing. A failure to write it is logged and written to KV `journalism:last-figure-window-error`; it never touches the delivery or the briefs row.

### The route

```
GET /quality/figure-window?date=YYYY-MM-DD&sport=NBA&coverage=compared&limit=50&offset=0     (every parameter optional; limit default 50, max 200)
{ ok: true, covers: string, rules_version: 1,
  filter:   { date: string|null, sport: string|null, coverage: string|null },
  coverage: { rows, compared, no_comparator, sport_not_judged, figures, mislabels },   // the denominator, under the SAME filter as the rows below
  total, count, offset, hasMore,
  results: [ { id, recorded_at, date, brief_id, game_id, sport, brief_type, job_id, cycle_id, rules_version,
               coverage, leaders_window, items_total, items_counted, brief_text, n_figures, n_mislabel,
               leaders: <the object above> | null,
               figures: [ { sentence, unit: 'point'|'rebound'|'assist'|'goal', value: number,
                            window: 'THIS_SEASON' | 'GAME' | 'NONE', windowFrom: 'following'|'preceding'|'lead'|null,
                            player: string|null, leaderValue: string|null, verdict, candidates?: string[] } ] } ] }
```

Rows are in write order (`id` ascending, a total order, so paging never skips or repeats). `date` is the UTC date of the job's enqueue. It is the `date` the briefs row carries for a job that sends no `gameDay`; for a job that does (the section "`briefs.date` — the day a game brief's row is filed under", below) the briefs row carries the game's Eastern day and this `date` is still the UTC day of the enqueue. A bad `date` or `coverage` is HTTP 400 `{ok:false, error}`; `ARCHIVE_DB` unbound is 503; a failed D1 read is HTTP 503 `{ok:false, error:'query_failed', detail:'figure-window: <message>'}` (the section above, Rule 99), never an empty success. A database never written answers `rows: 0`, not an error.

| `coverage` | meaning |
|---|---|
| `compared` | NBA or NHL, and the job carried the leaders line: every count figure was judged against it |
| `no-comparator` | NBA or NHL, no leaders line (other enqueue sites, jobs queued before the field existed, the World Cup and NHL post-game prompts): the windows are recorded, nothing is compared (`NO-COMPARATOR`) |
| `sport-not-judged` | any other sport: a row with no figures. NBA and NHL are the only sports whose leader labels were read off live scoreboards |

| `verdict` (per figure) | meaning |
|---|---|
| `GAME-LEADER-WITH-SEASON-WINDOW` | the figure equals a **Game** leader's value and the brief calls it "this season" (the stage 1 shape) — **a mislabel** |
| `SEASON-LEADER-WITH-GAME-WINDOW` | equals a **Season** leader's value and the brief calls it "tonight" — **a mislabel** |
| `GAME-LEADER-GAME-WINDOW`, `SEASON-LEADER-SEASON-WINDOW` | the window agrees with the prompt's label |
| `LEADER-NO-WINDOW` | equals a leader's value, no window word governs it |
| `VALUE-DIFFERS` | a leader is named for this count but the number is not that leader's (`leaderValue` says what it was) |
| `LEADER-OTHER-CATEGORY` | a leader is named, and the line has no count of this kind for them (NBA pre-game leaders are per-game averages and are never counted) |
| `NO-LEADER-NAMED`, `AMBIGUOUS-PLAYER` | no leader before the figure in its sentence, or two with one surname |
| `AVERAGE` | "per game", "a night": never a count figure |
| `NO-COMPARATOR` | the row has no leaders line |

### Reading rules

- **A verdict is evidence, not a ruling.** Every row keeps `brief_text` and `leaders`, so any row can be re-judged; `rules_version` names the rule that wrote it. A figure is paired with the latest leader name before it in its sentence, so a team figure written after a leader's name can read as `VALUE-DIFFERS`.
- **The denominator is `coverage.rows`.** Read a rate against it and against `compared`, never against a count of games. The consumer is the dominant briefs writer and not the other nine; stage 1's 33 mislabels were measured on last writes only, and how many of them this line would have caught is unmeasured (the prompt was not stored).
- **Not measured:** NBA in-play leader labels (none was live at the 2026-12-18 read; an unmapped label shows as `items_counted` below `items_total`), and any sport but NBA and NHL.
- **Consumer:** field-laboratory's A3 stage 2 read (`docs/CC-CMD-2026-08-23-finality-dimension.md`), STAGED until it is built; until then it is read by hand: `curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/quality/figure-window?date=<UTC date>' | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(d.coverage)'`.
- jubilant-bassoon's copy of this file must be synced with this change.

## GET /quality/prompt-records — the prompt record (relay-owned, written 2026-12-19)

**Added 2026-12-19**, `docs/CC-CMD-2026-12-17-debrief-pre-game-line-takes-newest-brief-of-any-type.md`, on the owner's order "build the prompt records" (stored, categorized and verified) and "the options that lead to faster, cheaper journalism". The client does not read it. It is the first instrument that exposes a built recap prompt: until it, the `Pre-game:` line in a recap prompt was UNVERIFIED in production, and `briefs.source = 'cron'` named four different enqueue sites.

### The queue-job field `promptSite` (producer: the five game-brief enqueue sites, consumer: the `game-brief` branch)

```
promptSite: 'wc-result' | 'nhl-final' | 'golf-round' | 'cron-game' | 'game-complete'   // which prompt builder made the job; absent on a job queued before 2026-12-19
```

| `promptSite` | the prompt builder | static blocks it carries |
|---|---|---|
| `cron-game` | the journalism cron's per-game `gamePrompt` (every sport that is not World Cup or golf; NHL games too, under ESPN's event id: corrected 2027-01-02, see "One hockey game, one recap") | style rules only |
| `game-complete` | `buildGameCompletePrompt`, via `POST /journalism/game-complete` | voice register and style rules |
| `nhl-final` | the NHL post-game pipeline | voice register (`voiceRegisterFor('NHL')`) |
| `wc-result` | `writeWCResult` | voice register (`voiceRegisterFor('WC26')`) |
| `golf-round` | the golf per-round brief | neither (an inline voice line) |

### The tables (ARCHIVE_DB, created at runtime by `ensurePromptRecordTables`, one batch per binding)

`prompt_records` is **INSERT-only**: no UPSERT, UPDATE or DELETE exists anywhere, so a later cycle for the same brief adds a row and the first stays as written. One row per briefs write by the game-brief queue consumer, written after the briefs row and the figure-window row, in its own try/catch (a failure is logged and goes to KV `journalism:last-prompt-record-error`, and touches neither the delivery nor any other row).

`prompt_blocks` is content-addressed: `id` is the first 16 hex of the SHA-256 of the block's text, so an id that exists already holds those bytes (`INSERT OR IGNORE`). The static voice and style blocks are about 12k of a 13k-character game-complete prompt; a record keeps the prompt with each block replaced by `{{block:<id>}}`, which `full=1` expands. A prompt that already contains the token syntax, or that cannot be rebuilt byte for byte, is stored whole.

```
prompt_records: id, recorded_at, date (UTC enqueue date; the briefs row's date only for a job that sends no `gameDay`), brief_id (= the briefs row id), game_id, sport (canonical), brief_type ('game_recap'|'game_live'),
                job_id, cycle_id, site (= promptSite, NULL if absent), source (= briefs.source), game_hash (= job.gameHash), prompt_sha (SHA-256 of the whole prompt),
                prompt_chars, body, block_ids (JSON array), has_voice_register, has_style_rules, has_debrief_block, has_pre_game_line  (0|1),
                proxy_calls (calls the consumer made to the proxy for this job: the first pass, each quality-chain retry, the voice judge; NULL if unknown), elapsed_ms (job start to record write)
```

### The route

```
GET /quality/prompt-records?date=YYYY-MM-DD&sport=EPL&site=cron-game&brief_type=game_recap&game_id=...&full=1&verify=pre-game-line&limit=50&offset=0     (every parameter optional; verify needs date; limit default 50, max 200, max 50 with full=1)
{ ok: true, covers: string,
  filter:   { date, sport, site, brief_type, game_id },
  coverage: { rows, with_voice_register, with_style_rules, with_debrief_block, with_pre_game_line, proxy_calls, proxy_calls_known },   // the denominator, under the SAME filter as the rows below
  by_site:  [ { site, rows, avg_prompt_chars, avg_proxy_calls, avg_elapsed_ms, with_voice_register } ],   // the cost handle: where tokens and seconds go
  total, count, offset, hasMore,
  results:  [ { id, recorded_at, date, brief_id, game_id, sport, brief_type, job_id, cycle_id, site, source, game_hash, prompt_sha, prompt_chars, block_ids: string[],
                has_voice_register, has_style_rules, has_debrief_block, has_pre_game_line, proxy_calls, elapsed_ms, prompt?: string  /* only with full=1 */ } ],
  pre_game_line_check?: { date, checked, 'line-matches-row', 'no-row-no-line', 'line-differs-from-row', 'row-but-no-line', 'line-without-current-row', ok: boolean, examples: [ { id, brief_id, game_id, verdict } ] } }   /* only with verify=pre-game-line */
```

Rows are in write order (`id` ascending). A bad `date`, `site`, `brief_type` or `verify`, or `verify` without `date`, is HTTP 400 `{ok:false,error}`; a failed D1 read is HTTP 503 `query_failed` (Rule 99), never an empty success.

| `pre_game_line_check` verdict | meaning |
|---|---|
| `line-matches-row` | the prompt's `Pre-game:` line is the text of the game's newest `pre_game` row |
| `no-row-no-line` | the game has no `pre_game` row and the prompt has no line |
| `line-differs-from-row`, `row-but-no-line` | the defect the check exists to find: `ok` is false while either is above zero |
| `line-without-current-row` | the prompt has a line and no `pre_game` row answers for the game now: a row relabelled or removed after the prompt was built, or a game the `game_id` predicate cannot find. Not counted against `ok`; `examples` names the games |

### Reading rules

- **The denominator is `coverage.rows`.** Read a rate against it and against `coverage.proxy_calls_known`, never against a count of games.
- **First pass only.** The row is the prompt the consumer sent first. The quality chain's retry prompts are built from it and are not kept; `proxy_calls` counts them. A live brief the finality gate refused has no briefs write and no record; a job skipped as unchanged has none either.
- **`site` is NULL for a job queued before the tag.** `source` is the briefs value and is `cron` for four sites; `site` is what tells them apart.
- **The verification keys on `game_id` (the ESPN event id),** with `findPreGameBrief`'s predicate (`game_id = ? OR id LIKE %id%`, `brief_type = 'pre_game'`, newest first). The cron site resolves an archive id first and the route receives the id directly, so a game whose `pre_game` row only an archive id reaches shows as `line-without-current-row` or `row-but-no-line`. Read `examples` before reading a count as a defect.
- jubilant-bassoon's copy of this file must be synced with this change.

## GET /quality/live-checks — the live-brief check record (relay-owned, written 2026-12-19)

**Added 2026-12-19**, `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md` (field-laboratory), task 3, on the owner's ruling "whatever gets us the most information without deleting or overwriting anything" (2026-12-18). Producer of the table: `src/live-refusal.js` (ask A1), written by the `JOURNALISM_QUEUE` consumer's `game-brief` branch (`src/index.js`); the route is the same module's reader. **The client does not read this route; it is here because the relay owns every contract (Rule 60) and the file is kept identical.** Until this route existed the table could be read only with SQL on `ARCHIVE_DB`.

**What it is for.** A1 judges every live brief (a game the job says is NOT over) with two deterministic detectors, retries once, and refuses to store a brief that still fails. The detectors read English, and English finish-words are not the same in every sport (a 1-1 level score is a draw in soccer and cannot be a final result in hockey, basketball or baseball). One day's checks are a few dozen rows, so the rate per sport label has to be read against its own denominator, every day, without a SQL console. This route returns the rows and, under the same filter, the counts per sport label, per outcome and per first verdict.

### The table `live_check_records` (ARCHIVE_DB, created at runtime by `ensureLiveCheckTable`)

One row per live-brief check, **INSERT-only**: no UPSERT, UPDATE or DELETE exists anywhere, so a later cycle for the same game adds a row and the first stays as written. The clean rows are the denominator and keep no texts; a hit keeps the draft it judged (`draft_text`) and the retried text (`candidate_text`). A failure to write a row is logged and written to KV `journalism:last-live-check-error`; it never changes the decision (a refusal still refuses). A finished game and a job that sent no `isFinal` are not checked and have no row.

### The route

```
GET /quality/live-checks?date=YYYY-MM-DD&sport=NHL&outcome=refused&limit=50&offset=0     (every parameter optional; limit default 50, max 200)
{ ok: true, covers: string,
  filter:   { date: string|null, sport: string|null, outcome: string|null },
  coverage: { rows, briefs, clean, retried_accepted, refused },          // the denominator, under the SAME filter as everything below
  by_sport: [ { sport: string|null,                                       // the label as stored; a row with no label is one entry with sport: null, never folded into another
                rows, briefs,                                             // briefs = distinct brief_id
                outcomes:       { clean, 'retried-accepted', refused },
                first_verdicts: { <verdict>: count } } ],                 // only verdicts that occur appear
  total, count, offset, hasMore,
  results: [ { id, recorded_at, date, brief_id, game_id, sport, job_id, cycle_id, game_hash,
               outcome, first_verdict,
               first_hits: string[], final_hits: string[], banned: string[],
               draft_text: string|null, candidate_text: string|null } ] }
```

`date` is the UTC date of the job's enqueue (the briefs row's `date` only for a job that sends no `gameDay`; the briefs row of one that does carries the game's Eastern day, the section "`briefs.date` — the day a game brief's row is filed under", below), so a UTC evening that ends after midnight UTC lands on the next `date`. `sport` is an exact match on the stored label (`EFL League Two`, not `EFL`). `by_sport` is ordered by label, `null` first; `results` are in write order (`id` ascending, a total order, so paging never skips or repeats). A bad `date` or `outcome` is HTTP 400 `{ok:false, error}`; `ARCHIVE_DB` unbound is 503; a failed D1 read is HTTP 503 `{ok:false, error:'query_failed', detail:'live-checks: <message>'}` (the section "A failed D1 read is a 503", Rule 99), never an empty success. A database never written answers `rows: 0`, not an error. With no `date` the read covers the whole table; the daily consumer always sends one.

| `outcome` | meaning |
|---|---|
| `clean` | the first draft passed both detectors; stored as written; no texts kept |
| `retried-accepted` | the first draft failed, the one retry passed and was stored; `draft_text` is the draft it replaced and `candidate_text` the retry |
| `refused` | the retry failed too (or was unusable): **nothing was stored**, the previous brief stays served; both texts are kept |

| `first_verdict` (what the finality reading made of the first draft; for a live game only these four occur) | meaning |
|---|---|
| `agrees` | the draft reads as in progress |
| `no-clear-reading` | neither a final nor an in-progress reading: nothing to judge |
| `calls-a-live-game-final` | the draft reads as if the game is over (a hit) |
| `contradicts-itself` | the draft carries both readings (a hit) |

`first_hits` and `final_hits` are the detector names from the first draft and the retry (`calls-a-live-game-final`, `contradicts-itself`, `banned-phrase`, `quarter-claim-mismatch`); `banned` is the banned phrases found in the first draft. An empty `final_hits` on a hit row means the retry fixed it. `quarter-claim-mismatch` (ask A9) names a draft whose "through N quarters" score is not the running score the prompt's quarter scores add up to; it is NOT a finality reading, so a row whose only hit is `quarter-claim-mismatch` has a `first_verdict` of `agrees` or `no-clear-reading` and an `outcome` other than `clean`. It is judged only for a game with at least N finished quarters in the prompt, and only for a score bound to the phrase; a claim with no score, or about a quarter in progress, is not judged and is not a hit.

### Reading rules

- **A hit is evidence, not a ruling.** The detectors have false positives, and this table is how they are found: a draft's `first_verdict` names which reading fired and both texts are kept so the sentence can be read. `calls-a-live-game-final` on a soccer 1-1 is not the same event as on a hockey 4-3.
- **The denominator is `coverage.rows`, and per label `by_sport[].rows`.** Read a rate against it and say how many `briefs` (games) are behind it: the same game is checked again every cycle, so rows are not games. Rows are one cycle's checks, not a sample.
- **Not covered:** a game whose job sent no `isFinal` (nothing is checked), and the game state at the moment of the check (pre or in play): the row does not record it.
- **Consumer:** field-laboratory's daily per-label record (`docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md`, task 3); until it runs it is read by hand: `curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/quality/live-checks?date=<UTC date>' | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(d.coverage, d.by_sport.map(e=>[e.sport,e.rows,e.outcomes]))'`.
- jubilant-bassoon's copy of this file must be synced with this change.

## GET /quality/player-rows — the state of the player rows (relay-owned, written 2027-01-01)

**Added 2027-01-01**, player plan step 3 (`field-laboratory` `docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md`, "Store this season."). Producers: `src/player-rows.js` (the rules and the tables) and `src/bsd-player-lane.js` (the hourly lane and this route's read). Step 4 of the plan (a past season, added the same day) adds `src/player-past.js`: the section "A past season" below. **The client does not read this route or these tables.** The route's consumer is the laboratory's daily check (`field-laboratory` `scripts/player-rows-daily-check.mjs`, workflow `player-rows-daily.yml`). No route serves a player's rows yet: `GET /v2/gio/player` still reads the stored match files, and moves to the table in the plan's step 6.

**What it is for.** A finished soccer match's player numbers are kept twice: the provider's two answers as files, byte for byte, and one row per player per match in a table that holds the step 2 measures and nothing else (`scripts/player-measures.mjs` is the one definition; `src/player-measures.js` is its byte-identical copy for the Worker). This route says where every stored match stands, so a key that stops working or a stalled pass is seen the next day.

### The lane (the `30 * * * *` cron, when `FIELD_DATA` and `BSD_API_TOKEN` are bound)

A third pass of the hourly cron, beside the finishing pass and the lineups lane. It has two halves, run in this order. A failure in either is caught, logged as `[BSD-PLAYERS]` and written into the run record; it reaches no other pass.

1. **Files.** For up to `FILES_PER_RUN` (10) stored matches of the 11 competitions that carry the finishing pass's full-time mark, whose stored copy is at least an hour old and that have no files yet, oldest first: `GET /api/v2/events/{id}/` and `GET /api/v2/events/{id}/player-stats/` (two provider requests a match). The two answers are kept only when both pass. The event must be the asked one, in the folder's competition, `status: "finished"`, kicked off at least an hour ago, with two teams and a season. The player answer must be for the asked event, with at least 11 rows for each of the event's two teams. A refusal is recorded with its reason, and the match is asked again after six hours, three times at most. A 401, 402, 403 or 429 ends the pass. A match the provider does not answer for (a 5xx, or no response) is not a try; three such matches in a row end the pass.
2. **Rows.** For up to `ROWS_PER_RUN` (1,000 a pass; 200 until step 4) matches that have the mark and both files, and whose status row is missing or was made from other files or another definition: read the five stored files (`event`, `player-stats`, `stats`, `lineups`, `incidents`), run the definition, and write the match in ONE D1 batch (its earlier rows deleted, its rows inserted, its status row replaced), so a match is never half written. Then each competition season a match was written into has its season rows and its position figures worked out again. The rows half takes no new match once the lane has run `ROWS_RUN_MS` (eight minutes): the cron's fifteen are shared with the finishing pass, and the matches left are the next pass's.
3. **A past season's rows.** After this season's matches, with what is left of the pass's count and of its time: each past match (a folder of four files under `bsd-players/past/`, below) whose status row is missing or was made from other files or another definition is read and written the same way, in one batch. The Worker asks the provider nothing about a past match. A failure here is caught, logged as `[BSD-PLAYERS] past` and written into the past record; it does not reach this season's record.

### The stored files (R2 `FIELD_DATA`)

| key | what |
|---|---|
| `bsd-players/{competition}/{id}/event.json`, `bsd-players/{competition}/{id}/player-stats.json` | the provider's two answers, byte for byte (`customMetadata: { type, captured, source: 'player-lane' }` when the Worker wrote them). Outside `bsd/` on purpose: `GET /bsd/r2/read` serves any key under `bsd/`, and these carry the provider's own player rating, which is not shown (the plan, decision 1). They are the backup the tables can be rebuilt from, never a fallback for a route. |
| `ledgers/bsd-player-files.json` | the lane's tries: `{ "{competition}/{id}": { reason, tries, first, last } }`. An unreadable one stops the files half; it is never replaced by an empty one. |
| `ledgers/bsd-player-lane-run.json` | the last pass's record (the `lane` object below) |

`scripts/backfill-bsd-player-files.mjs` (workflow `bsd-player-files-backfill.yml`, run by hand) writes the same two files for the backlog through the same function. It writes no table, and keeps its own tries in `outbox/bsd-player-files-backfill-ledger.json`.

### A past season (player plan step 4, added 2027-01-01)

The plan, step 4: "Store last season the same way. ... Finality comes from the match status; the old match checked has no full-time mark. Write down which statuses count as finished before the fill starts. It stops and logs like step 3." Producer: `src/player-past.js`. It adds to step 3 and changes none of its rules.

- **Which matches.** The events of each competition's past season that the provider's own season list calls **`finished`**. That is the one status that counts; every other status a list carries is counted by name in the fill's plan, and no match of it is asked for. The seasons are the provider's ids 337, 159, 268, 280, 1607, 243, 1093, 294, 358, 228 and 317, in the order of the 11 competitions (`PAST_SEASON`, which the check holds equal to `LAST_SEASON_IDS`). A match the store (`bsd/`) holds is the hourly passes' own: the fill does not ask for it and names it (`inStore`).
- **The files.** `bsd-players/past/{competition}/{id}/event.json`, `player-stats.json`, `stats.json` and `incidents.json`: the provider's four answers, byte for byte, stored only when all four are accepted. The event must be the asked one, in the folder's competition, `finished`, and of the competition's past season; the player answer passes step 3's rule; the statistics are a JSON object; the match events carry their list. The team sheet is not asked for: a past match's `start` is unknown by the owner's ruling whatever a sheet says, and the definition reads a sheet for nothing else. They are under `bsd-players/`, so no route serves them.
- **Who writes them.** `scripts/backfill-bsd-past-season.mjs` (workflow `bsd-past-season-backfill.yml`, run by hand; a dispatch defaults to a plan). It asks the provider for the eleven season lists (every page, every row held to the league and the season asked, the rows gathered held to the provider's own `count`), then four requests a match, 150 ms apart, the oldest of each competition first and the competitions in turn. The stops and the ledger rules are step 3's (a 401, 402, 403 or 429 ends the run; three asks with no answer or fifty refused matches in a row end it uncounted; a refusal is one try, a match is given up at three and waits six hours between them; `outbox/bsd-past-season-backfill-ledger.json`). A plan asks about no match, writes nothing to R2 and commits `outbox/bsd-past-season-backfill-plan.json`: every status by competition. It writes no table.
- **The rows.** Written by the hourly lane (item 3 above) with the same definition, into the same four tables, under the past season's `season_id`. A past match needs no full-time mark: the provider's `finished` on its stored event is its finality, judged again when the rows are written. Two refusals are a past match's own: `the stored event is of season {n}, and this folder holds season {id}`, and `the match events name no goal and the score has {n}` (the event's score has goals and its match events name none, so a count read from them would be a false 0). A folder without its four files is never read (`waiting-files`), and neither is one whose match the store holds.
- **Two records.** `ledgers/bsd-player-past-run.json` is the lane's last record of the past matches (`past` in the route's answer). `ledgers/bsd-past-season-fill.json` is the fill's record of the season lists (`fill`), written by the runner at the end of a run that asked about matches, as the store stood then.

### The tables (ARCHIVE_DB, created at runtime by `ensurePlayerTables`)

- **`bsd_player_match`**, one row per player per match, key `(event_id, player_id)`: `competition, season_id, event_date, team_id, side`, then the 15 values of the definition in its order (`minutes, start, position, shot, on_target, xg, goal, assist, pass, tackle, interception, duel_won, duel_lost, yellow, red`), then `unknown, definition, written_at`. **A value the definition calls unknown is NULL, never 0**, and `unknown` is a JSON object `{ column: reason }` naming each one. `start` is 1 or 0; `position` is `G`, `D`, `M` or `F`. `start` is unknown for a match of last season (owner, 2026-12-31: "store last season's start as unknown"). `minutes` is the provider's row (owner, 2026-12-31: "Provider's row please"). The provider's rating is not a column.
- **`bsd_player_match_status`**, one row per match read, key `(competition, event_id)`: `season_id, event_date, home_team_id, away_team_id`, then `outcome` (`rows` or `refused`), `reason` (why a match has no rows), `player_rows` (the count written), `notes` (JSON, the definition's notes on a match it read), `inputs` (the five files' etags), `definition` (the rule that wrote it) and `written_at`. A match is written again when `inputs` or `definition` no longer matches.
- **`bsd_player_season`**, one row per player per competition season, replaced whole from `bsd_player_match`: `matches, minutes, minutes_matches, starts, start_matches, minutes_g, minutes_d, minutes_m, minutes_f`, then for each of the twelve amounts `{c}_sum, {c}_matches, {c}_p90_sum, {c}_p90_minutes`, then `last_event_date, computed_at`. A sum over no known value is NULL. A rate per 90 minutes is `{c}_p90_sum / {c}_p90_minutes * 90`: the amount over the matches whose minutes are known, the minutes over the matches where the amount is known.
- **`bsd_position_season`**, four rows (`G`, `D`, `M`, `F`) per competition season: `players`, `figures` (JSON: for each amount, the rates per 90 minutes of the group's players with 450 minutes or more in matches where that amount is recorded, smallest first, so "compared with how many" is the list's length), `league` (JSON: `players, grouped, belowMinutes, tiedPosition, noPosition, minMinutes`) and `computed_at`. A player with 450 minutes or more belongs to the position he played most minutes in. Equal minutes in two positions name none: he is counted in `tiedPosition` and not guessed.

### The route

```
GET /quality/player-rows          (no parameter)
{ ok: true,
  definition: string,                              // '{first 12 hex of the definition file's sha256}/r{row revision}'
  coverage: string,                                // one sentence: the counts below and the time of the lane's record
  table: { matches, withRows, refused, playerRows, otherDefinition,       // bsd_player_match_status, read at the time of the request
           competitions: { [competition]: { withRows: number[], refused, playerRows, seasons: number[],
                                            bySeason: { [season id | 'unknown']: { withRows, refused, playerRows } } } },   // 'unknown': a refused match whose season was not read
           refusedMatches: [ { competition, id, reason } ] },
  lane: null                                       // no hourly pass has left a record yet
      | { lane: 'players', at: ISO, definition, outside, orphans, error: string|null,           // the last hourly pass's record: up to an hour old
          files: { matches, filed, givenUp, notFinal, tooFresh, todo, waiting, asked, calls, written, refused, uncounted, transient,
                   stopped: 401|402|403|429|null, ended: 'provider-stop'|'transient-streak'|'refused-streak'|'call-cap'|null,
                   ledger: 'ok'|'corrupt', error: string|null, refusals: [ { match, reason } ] } | null,
          rows:  { matches, notFinal, notFiled, current, todo, written, refused, failed, playerRows, seasons, stopped: 'time'|null, error: string|null } | null,
          competitions: { [competition]: { stored, final, filed, rows, stale, refused, waitingRows, givenUp, waitingFiles, noFullTime, waitingFullTime } } | null,
          withoutRows: [ { competition, id, state, reason: string|null, stored: ISO|null } ] },
  past: null                                       // no pass has left a past record yet (before step 4's deploy)
      | { lane: 'players-past', at: ISO, definition, matches, partial, outside, shadowed, error: string|null,   // the last pass's record of the past matches
          rows:  { matches, notFinal, notFiled, current, todo, written, refused, failed, playerRows, seasons, stopped: 'time'|null, error: string|null } | null,
          competitions: { [competition]: { stored, rows, stale, refused, waitingRows, waitingFiles } } | null,
          withoutRows: [ { competition, id, state: 'refused'|'waiting-rows'|'waiting-files', reason: string|null, stored: ISO|null } ] },
  fill: null                                       // the fill has not asked about a match yet
      | { lane: 'past-season-fill', at: ISO, finished: 'finished', seasons: { [competition]: season id },       // the fill's record, as the store stood at `at`
          counts: { listed, finished, stored, inStore, givenUp, waiting, todo },
          competitions: { [competition]: { listed, byStatus: { [status]: number }, finished, stored, inStore, givenUp, waiting, toAsk } },
          notStored: [ { competition, id, state: 'given-up'|'waiting'|'to-ask', reason, tries, last: ISO } ],     // finished, not stored, and asked before
          inStore: [ { competition, id } ] } }                                                                  // finished, and held by the store
```

`503 { ok: false, error }` when a binding is missing or the D1 read fails (the section "A failed D1 read is a 503"). The first request creates the four tables if they are not there; it writes nothing else.

| `state` (a stored match without rows) | meaning |
|---|---|
| `waiting-full-time` | the finishing pass has not marked it yet |
| `no-full-time` | the finishing pass asked 8 times and got no full-time copy |
| `waiting-files` | finished; the provider has not been asked yet, or is asked again after six hours (`reason` is the last refusal, if any) |
| `given-up` | the provider refused its files three times (`reason` is the last refusal) |
| `waiting-rows` | finished and filed; the next pass writes it |
| `refused` | the files were read and the match is not one the table holds rows for (`reason` is the status row's) |

### Reading rules

- **The counts partition the stored matches.** In `lane.competitions[c]`, `stored` is `rows` plus the six states, and `withoutRows` lists exactly the matches of the six states. A match is finished when it carries the full-time mark (`final`). `stale` counts matches inside `rows` that wait to be written again.
- **`table` and `lane` are read at different times.** `table` is D1 at the request. `lane` is what the last pass left, and `at` says when.
- **What is in no count.** Stored matches outside the 11 competitions (`outside`: the World Cup folder) and matches the store never captured.
- **A past season is counted apart.** `lane` is this season's store and nothing else: a past match is in none of its counts. For a past season, a competition's finished matches are `fill.competitions[c].finished` (the provider's own list, and `stored + inStore + givenUp + waiting + toAsk`), the ones with rows are `table.competitions[c].bySeason[{the past season's id}].withRows`, and the rest are named in `fill.notStored`, `fill.inStore` and `past.withoutRows`. `rows` in `past.competitions[c]` counts the stored past matches whose rows are written (`stored` is `rows` plus the three states). `fill` is as old as the fill's last run and `past` as the last pass: each carries its `at`.
- **`stopped: 'time'`** on a `rows` object means that pass took no new match after eight minutes and left some of its count for the next one.
- **Not a player route.** Nothing in this answer carries a player's number. ADR-002: the tables hold arithmetic a neutral vendor publishes, they are read on pull only, and nothing in them is a watch recommendation.

## `briefs.date` — the day a game brief's row is filed under (relay-owned, written 2026-12-20)

Owner ruling, 2026-12-20: "Dating a day later is not intended." The game-brief queue consumer used to bind `briefs.date` as the UTC day of the job's `enqueuedAt`, so a recap first written after 00:00Z (a game that ends after 8 pm ET) was filed under the day after its game, and `GET /context/date/<day>`, which selects `briefs.date = ?`, did not serve it on its own game day. Measured on 2026-12-20 against `ARCHIVE_DB` (`field-archive`) and `api-web.nhle.com`: of the 70 NHL `game_recap` rows written since 2026-12-06 whose NHL game could be read, 70 were dated the Eastern day plus one and 0 the game's day (and 0 of 70 were on the `/context/date` feed of their game's day). Of the 394 distinct recaps that join to an ESPN id, 389 were dated the game's day and 5 later.

```
job (queue message, type 'game-brief')   gameDay?: 'YYYY-MM-DD'   /* the game's Eastern calendar day; optional */
briefs.date  (the row the consumer inserts)
   = job.gameDay                         when present and a real YYYY-MM-DD calendar day
   = UTC day of job.enqueuedAt           when absent or null (every job before this existed, and the sites below that send none)
   = UTC day of job.enqueuedAt           when present and NOT a real day, with one console.warn '[BRIEF-DATE] job <eventId> carries gameDay <type>:<value> ...'; never thrown, never guessed at
```

- **Who sends `gameDay`** (`type: 'game-brief'` enqueue sites in `src/index.js`, five): `wc-result` (the Eastern day of `game.start`), `nhl-final` (the Eastern day of the NHL's `startTimeUTC`) and `cron-game` (the field day the cron loop filtered the scoreboard by). Both start-derived sites use `fieldDayOfInstant`, the archive's own plain-Eastern rule (no 4 am rollback), and send `null` with a `[GAME-DAY]` warning when the start cannot be read. **`game-complete` sends it from the archive, since the owner's order of 2026-12-20 ("Decision 1, option 2").** The completion trigger carries only the UTC day of the final transition (GameDO's `new Date().toISOString().slice(0, 10)`, which the route does not use) and no start, so the route asks the archive: `archiveGameDay` in `src/brief-date.js` reads `espn_event_id = <gameId>` in `regular_season_games` and `postseason_games`, over rows that carry a `start_time`, and sends the Eastern day of them. It sends `null`, and the row keeps the UTC enqueue day as before, when the archive holds no start for the id (every NHL id today: the row GameDO writes at the final carries none), when the starts it holds fall on more than one Eastern day (an id reused for two fixtures), or when one cannot be read (a `[GAME-DAY]` warning for the last two). It cannot use `findGame`, which matches the archive's own id (`nba_2026-12-20_e401910149`) or an `espn:` prefix and finds nothing for the bare id GameDO sends (0 of 76 completion-trigger rows, read 2026-12-20). GameDO fires `/archive/game` and `/journalism/game-complete` together, unawaited, so the schedule row an NBA or WNBA game has hours earlier is there when the route looks, and a row GameDO writes at the final may not be. **`golf-round` sends none, by design and not by omission:** the golf site has not been read.
- **The upsert never rewrites `date`.** `ON CONFLICT(id) DO UPDATE` leaves the day a row was first written under, so a later job for the same game does not move it. Rows already written are unchanged; a repair of them is a D1 write that needs its own order from the owner.
- **The three records keep the UTC enqueue day.** `figure_window_records.date`, `prompt_records.date` and `live_check_records.date` are read by the laboratory "for ONE UTC date" (`GET /quality/figure-window?date=`, `/quality/prompt-records?date=`, `/quality/live-checks?date=`); they do not move, so a record and its briefs row can carry different `date`s, and `brief_id` is the join.
- **Consumers:** `GET /context/date/<day>` (the brief is now served on the game's own Eastern day); the windowed readers of `briefs.date` in `src/analytics-engine.js` and `src/index.js` (`date >= ?` ranges, per-day `GROUP BY`) see a late recap on its game's day. `GET /context/game/...` is keyed on the game, not the date, and does not change.
- **Verification:** `scripts/check-brief-row-date.mjs` (the module's table, the 70 real NHL games and six real D1 rows through the real `fieldDayOfInstant`, the archive lookup's own SQL run against SQLite over the row shapes read from D1, and the wiring read out of `src/index.js`) and `scripts/mutate-brief-row-date.mjs` (46 breaks, each must turn the check red), run by `deploy.yml` and `guards.yml`. **Not covered by either:** the live queue and consumer (nothing there runs them), that a production job carries `gameDay` (needs a deploy and a game that ends after 00:00Z), and that the archive row is there when `game-complete` looks (the two POSTs are unawaited and concurrent). **STAGED until then:** `curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/context/date/<the game's Eastern day>'` must list the recap of a game that ended after 8 pm ET, written after the deploy.
- **Preview rows (`brief_type: 'pre_game'`) do not go through the queue** (written 2026-12-23). Both writers in `handleJournalismCycle` (urgent and batched) insert the row themselves and date it `fieldDayOfInstant(ev.date)`, the Eastern day of the start. Before that they took a UTC slice of the start, so a late-evening Eastern start (7 pm or later in winter) was filed under the next day, and `GET /context/date/<day>`, which returns every brief of a day, served it there. Rows already written are unchanged, and `ON CONFLICT(id) DO NOTHING` keeps the first date.
- jubilant-bassoon's copy of this file must be synced with this change.

## `GET /context/date/<day>` — a finished NHL card's final recap (relay-owned, written 2026-12-29)

An NHL game has two numbers. The archive row, which is the card, holds ESPN's (`espn_event_id`); the recap written from the NHL slate is filed under the NHL's (`briefs.game_id` = `nhl:{nhlGameId}`; GameDO's completion write stores the bare `{nhlGameId}`), and many such rows are dated the day after the game. A consumer joins a brief to a card by the card's `id` or ESPN number (field-tonight `briefKeyMatches`), so a finished card kept the `game_live` text written during the game: 337 of 690 finished NHL cards on the served days 2026-09-19 to 12-28 (measured 2026-12-29).

The route now serves such a card its own recap. It acts only on an NHL card of the day with `finalized_at` and both scores that no `game_recap` in the payload joins:

```
briefs[]  (a row the route re-numbered)
   game_id         = the card's espn_event_id (its id when it has none)
   stored_game_id  = the game_id the row is stored under ('nhl:2026020604'); present ONLY on a re-numbered row
   date            = as stored. A recap dated the day after is appended to briefs[], so briefs[] can hold a game_recap whose date is not <day>
```

- **Which recap.** A `game_recap` of `<day>` or the next day filed under the card's own number; else one filed under the NHL number that the NHL's own record of `<day>` (`api-web.nhle.com/v1/score/<day>`) gives the card: both clubs, one archive row, state `FINAL` or `OFF`, the same final score. `nhl:{id}` is preferred to the bare number. Anything less attaches nothing. The start time is not compared (on 6 of the 337 the two sources list different starts).
- **Nothing is written** to `ARCHIVE_DB`; the stored row keeps its `game_id` and `date`.
- **Cost.** Nothing when every finished NHL card already joins a recap. Else one `ARCHIVE_DB` read (the next day's NHL recaps) and, only if a recap under an NHL number is in hand, one score-board read (cached 300 s, 4 s limit).
- **Failure.** Either read failing leaves that part undone, answers 200 and adds `_errors: [{ source: 'nhl_recaps', reason }]`.
- **Not changed:** `GET /context/game/...` (matches `briefs.game_id`, or a brief id that holds the asked id) and `GET /journalism/game/{eventId}` (reads KV `brief:game:{eventId}`); neither looks up the NHL number for an ESPN id.
- **Verification:** `scripts/check-nhl-final-recap.mjs` (+ `--mutate`, 23 breaks), run by `deploy.yml` and `guards.yml`. **STAGED until deployed:** `curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/context/date/2026-12-26' | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(d.briefs.filter(b=>b.stored_game_id==="nhl:2026020604").map(b=>b.game_id))'` must print `[ '401892997' ]`.
- jubilant-bassoon's copy of this file must be synced with this change.

## GET /nfl/live/plays?event={espnGameId}&last={1..20, default 12} (relay route)

The newest plays of one NFL game, compact, for a consumer that cannot read ESPN's whole summary (~600 KB, the plays after the first 12 KB).
Producer: `src/nfl-live-plays.js` + the route in `src/index.js`, upstream the same 25 s summary `/espn-summary` and `/nfl/epa/plays` use.
Consumer: field-playground `prototypes/nfl-live-frankenstein-3d` (a claude.ai artifact reading the route through the FIELD Handoff
connector's `probe_relay_route`, which cuts any reply at 12 KB; the route is in that tool's allow-list for this reason). Pull only; no value judgement.

```json
{
  "event": "401873139", "state": "in", "status": "STATUS_IN_PROGRESS", "detail": "1:49 - 4th Quarter", "period": 4, "clock": "1:49",
  "away": { "id": "17", "abbr": "NE", "color": "002a5c", "altColor": "c60c30", "score": 16 },
  "home": { "id": "12", "abbr": "KC", "color": "e31837", "altColor": "ffb612", "score": 20 },
  "playsInFeed": 184, "servedAt": "2026-12-22T04:12:00.000Z",
  "plays": [
    { "id": "4018731393697", "seq": 369700, "period": 4, "clock": "5:09", "type": "Pass Reception",
      "text": "(No Huddle, Shotgun) T.DeVito pass short right to R.Doubs to KC 41 for 14 yards (A.Gilman).",
      "start": { "team": "NE", "yardsToEndzone": 55, "down": 2, "distance": 10 }, "end": { "team": "NE", "yardsToEndzone": 41, "down": 2, "distance": 10 },
      "yards": 14, "yac": 3, "scoring": false, "turnover": false, "penalty": false, "score": [13, 20],
      "wallclock": "2026-12-22T03:53:31Z", "modified": "2026-12-22T03:53Z",
      "who": [ { "role": "passer", "id": "4240391", "name": "Tommy DeVito", "jersey": "16", "pos": "QB", "team": "NE" } ] }
  ]
}
```

| field | meaning |
|-------|---------|
| `plays` | the newest `last` plays of the feed, oldest first, NEWEST LAST. Trimmed from the OLD end until the body is under 11,000 bytes, so the reply is always whole JSON and may hold fewer than `last` (`playsInFeed` is the feed's full count). |
| `plays` (once each) | a play is served once. ESPN lists the drive in progress in BOTH `drives.previous` and `drives.current` (measured 2026-12-22 on event 401873139: the last `previous` drive and `current` were the same drive, id 40187313919), so the tail plays arrive twice; the first listing keeps its place and the names are taken from whichever listing carried them. `playsInFeed` counts distinct plays. |
| `plays[].start`, `.end` | where the ball was at the snap and where the play ended; `yardsToEndzone` is ESPN's own (yards to the end zone of the team named in `team`, i.e. the team with the ball) and is passed through unchanged. `null` for a play ESPN gives no spot (none seen in a live game on 2026-12-22). |
| `plays[].who` | ESPN's `participants`, with roles as ESPN names them (`passer`, `receiver`, `tackler` ...). **ESPN attaches participants to the newest play only** (measured 2026-12-22 over four snapshots of one live game: 1 of 174, 0 of 188, 1 of 184, direct from ESPN and through the relay): a consumer that wants the named players of a play must keep them as the play arrives. Older plays have `who: []`; their text still names the players, abbreviated. |
| `plays[].yards`, `.yac` | ESPN's `statYardage` and `yardsAfterCatch`. |
| `servedAt` | when this body was shaped (the upstream summary may be up to 25 s older; ESPN's own wallclock for a play runs 30 to 55 s behind the snap, measured 2026-12-22 over 4 plays with a 10 s poll). |

**Not served:** scores per team beyond the two in `away`/`home`, odds, win probability, anything from `pickcenter`, boxscore or leaders.
The jubilant-bassoon copy of this contract must be synced if a client reads the route.

## GET /nba/live/shots?event={espnGameId}&from={0..9999, default 0} (relay route)

Every field goal attempt of one NBA game, compact, for a consumer that cannot read ESPN's whole summary (297 to 474 KB, measured 2026-12-31).
Producer: `src/nba-live-shots.js` + the route in `src/index.js`, upstream the same 25 s summary `/espn-summary` uses.
Consumer: the claude.ai artifact "NBA live shot chart", reading the route through the FIELD Handoff connector's `probe_relay_route`, which cuts
any reply at 12 KB; the route is in that tool's allow-list for this reason (owner's authorization, 2026-12-31). Pull only; no value judgement.
The route's word for a row is "shot"; each row is a field goal attempt, basketball's own name for it (see "Shots: one definition" below, which
governs the counts a writer is given and is not engaged here).

```json
{
  "event": "401910224", "state": "in", "status": "STATUS_IN_PROGRESS", "detail": "10:20 - 4th Quarter", "period": 4, "clock": "10:20",
  "away": { "id": "18", "abbr": "NY", "color": "1d428a", "altColor": "f58426", "score": 90 },
  "home": { "id": "26", "abbr": "UTAH", "color": "4e008e", "altColor": "79a3dc", "score": 89 },
  "servedAt": "2026-12-31T04:20:00.000Z",
  "latest": { "period": 4, "clock": "10:19", "wallclock": "2026-12-31T04:14:44Z" },
  "shotsInFeed": 131, "from": 0, "more": false,
  "types": ["Cutting Layup Shot", "Jump Shot"],
  "players": [ { "id": "3062679", "name": "J. Hart" } ],
  "fields": ["seq", "period", "clock", "home", "x", "y", "made", "points", "type", "shooter"],
  "shots": [ [7, 1, "11:39", 0, 26, 2, 1, 2, 0, 0] ]
}
```

| field | meaning |
|-------|---------|
| `shots` | one row per field goal attempt, in the order the plays happened (ESPN's array order), oldest first. A row's values are in the order `fields` lists; read a value by its name's position in `fields`, not by a fixed index. Free throws are not served (ESPN marks them `shootingPlay` too, with a placeholder coordinate). |
| `seq` | ESPN's `sequenceNumber` as a number: the play's name within the game (the play id is the event id followed by it, on 1,159 of 1,159 plays measured 2026-12-31). It is NOT an order: a later play can carry a lower number (9 places over three games). |
| `period`, `clock` | the period number (5 and up are overtimes) and ESPN's game clock text at the attempt (`"11:39"`, `"24.0"`). |
| `home` | `1` when the shooting team is the home side, `0` when it is the away side, `null` when ESPN's team id is neither. |
| `x`, `y` | ESPN's coordinate, unchanged, both teams drawn on ONE half court. Measured 2026-12-31 on 285 attempts whose sentence gives a distance: the basket is at x 25, y 0 and the unit is a foot (the distance from that point is within 1.5 ft of the sentence on 281 of 285); x runs 0 to 50 across the court, y runs from about -4 (behind the basket) toward midcourt and past it for a heave (largest seen 70). `null` when ESPN gives the placeholder or no coordinate (0 of 390 attempts over three games). |
| `made` | `1` made, `0` missed or blocked (ESPN's `scoringPlay`). |
| `points` | what the attempt was for, `2` or `3` (ESPN's `pointsAttempted`), not what it scored. |
| `type` | an index into `types`, ESPN's own name for the attempt (`"Driving Layup Shot"`). `null` when ESPN names none. |
| `shooter` | an index into `players`: the first athlete ESPN lists on the play, who is the shooter on 390 of 390 attempts measured 2026-12-31. `name` is the box score's short name, `null` when the box score does not list the athlete. `null` when the play lists nobody. |
| `types`, `players` | built from every attempt of the game, so an index means the same on every page. |
| `shotsInFeed`, `from`, `more` | the game's count of attempts; how many were skipped (`from`, clamped to the count); and whether attempts remain after this page. A reply over 11,000 bytes is cut from the NEWEST end and says `more: true`; ask again with `from` = `from` + `shots.length`. A finished game of 159 attempts is 6,895 bytes, so one reply normally holds the game. |
| `latest` | the period, clock and ESPN wallclock of the newest play of ANY kind in the feed, or `null` before the game: how old the feed is. Measured 2026-12-31 on one game in play: 62 s behind the read. |
| `servedAt` | when this body was shaped (the upstream summary may be up to 25 s older). |

**The rows are ESPN's play-by-play, not its box score.** Measured 2026-12-31 on three games (events 401910220 final, 401910224 and 401910225
in play): made and attempted counted from the rows equal the box score line for 56 of 59 shooters, and each of the other 3 has ONE more attempt
in the rows, a missed `Heave Jump Shot` at the end of a period, which ESPN's box score leaves out. A made heave was not seen. A reader that
shows totals says which of the two it shows.

A game not started answers 200 with `shots: []`, empty tables and `latest: null`. A non-numeric `event` or a `from` that is not 0 to 9999
answers 400 `{ "error": ... }`. An upstream refusal is passed on with its status and `X-RELAY-Error: espn-summary-<status>`.
**Not served:** free throws, rebounds, fouls, substitutions, the play's sentence, win probability, odds, box score lines.
The jubilant-bassoon copy of this contract must be synced if a client reads the route.

## GET /nba/cdn/shots and GET /nba/cdn/shots?game={nbaGameId}&from={0..9999, default 0} (relay route, read from a runner mirror)

The same chart as `GET /nba/live/shots` above, from a second source: cdn.nba.com's play-by-play, for NBA games IN PLAY only.
Producer: the runner mirror (`.github/workflows/nba-cdn-mirror.yml`, `scripts/nba-cdn-mirror.mjs`, shape in `src/nba-cdn-shots.js`), which
writes one R2 object per game in play (`nba/live/shots/<gameId>.json` in `field-relay-data`, overwritten in place, about every 10 s) and
removes it on the pass that sees the game ended. The route in `src/index.js` only reads the bucket; it calls no upstream.
Consumer: the claude.ai artifact "NBA live shot chart", through `probe_relay_route` (12 KB cut; the route is in that tool's allow-list).
Pull only; no value judgement. The source and its limits are the owner's recorded decision,
`outbox/ADR-007-cdn-nba-com-play-by-play-mirror-2027-01-01.md`: a consumer that draws this data shows the `attribution` text, and the
decision covers this one consumer.

Both examples show the shape; their values are made up, not a recorded reply.

With no `game`, the games the mirror holds now (an empty `games` when no NBA game is in play):

```json
{
  "source": "cdn.nba.com", "attribution": "NBA.com", "servedAt": "2027-01-02T00:10:05.000Z",
  "games": [ { "game": "0022600486", "state": "in", "detail": "Q4 2:10", "period": 4, "clock": "2:10",
               "away": { "id": "1610612759", "abbr": "SAS", "name": "Spurs", "score": 91 },
               "home": { "id": "1610612764", "abbr": "WAS", "name": "Wizards", "score": 88 },
               "mirroredAt": "2027-01-02T00:10:00.000Z", "shotsInFeed": 113 } ]
}
```

With `game`, that game's field goal attempts:

```json
{
  "source": "cdn.nba.com", "attribution": "NBA.com", "game": "0022600486",
  "state": "in", "detail": "Q4 2:10", "period": 4, "clock": "2:10",
  "away": { "id": "1610612759", "abbr": "SAS", "name": "Spurs", "score": 91 },
  "home": { "id": "1610612764", "abbr": "WAS", "name": "Wizards", "score": 88 },
  "mirroredAt": "2027-01-02T00:10:00.000Z", "servedAt": "2027-01-02T00:10:05.000Z",
  "latest": { "period": 4, "clock": "2:10", "wallclock": "2027-01-02T00:09:30.0Z" },
  "shotsInFeed": 113, "from": 0, "more": false,
  "types": ["pullup Jump Shot", "driving Layup"],
  "players": [ { "id": "1630001", "name": "A. Player" } ],
  "fields": ["seq", "period", "clock", "home", "x", "y", "made", "points", "type", "shooter"],
  "shots": [ [7, 1, "11:39", 0, 26.2, 2.1, 1, 2, 0, 0] ]
}
```

`fields`, `shots`, `types`, `players`, `shotsInFeed`, `from` and `more` mean what they mean in `GET /nba/live/shots`, and a reply is cut
under the same 11,000 bytes. What differs, field by field:

| field | meaning |
|-------|---------|
| `game` | the NBA's ten-digit game id (`0022600486`), NOT ESPN's event id. The two routes do not share an id; the same game is found in both by its two teams. |
| `mirroredAt` | when the runner read the CDN for this object. The age of the data is `servedAt` minus `mirroredAt` plus the age `latest` shows; the route does not judge it. An object that stops being rewritten (the runner failed, or the CDN refused it) keeps its last `mirroredAt`. |
| `attribution` | `"NBA.com"`, on every reply. |
| `seq` | the CDN's `actionNumber`: the action's name within the game, not an order. |
| `clock` | the CDN's game clock (`PT05M53.00S`) written the way the other route writes ESPN's: `"5:53"`, and tenths under a minute (`"45.3"`). `null` when the CDN's text is not in that form. |
| `home` | `1` when the action's team id is the scoreboard's home team, `0` when it is the away team, `null` when it is neither. |
| `x`, `y` | feet, in the other route's frame (basket at x 25, y 0, both teams on one half court), computed from the CDN's `xLegacy` and `yLegacy` (tenths of a foot from the basket): x = 25 + xLegacy / 10, y = yLegacy / 10, rounded to a tenth. Measured 2027-01-01 on one game (SAS at WAS, run 53216885849): against ESPN's coordinate for the same attempt, both are within 1 ft on 111 of 111 pairs that carried all four numbers. `null` when the CDN gives no position. |
| `made` | `1` for the CDN's `shotResult` "Made", `0` for "Missed", `null` for anything else. |
| `points` | `3` for the CDN's `actionType` "3pt", `2` for "2pt", `null` otherwise: what the attempt was for. |
| `type` | an index into `types`: the CDN's `descriptor` and `subType` joined (`"pullup Jump Shot"`). These are the CDN's words, not ESPN's, so the two routes' `types` do not match text for text. |
| `shooter` | an index into `players`: the CDN's `personId` (the NBA's id, not ESPN's) and its short name (`playerNameI`). |
| `latest` | the period, clock and the CDN's own time (`timeActual`) of the newest action of any kind. |
| `state`, `detail`, `period`, `clock`, `away`, `home` | from the CDN's scoreboard at the same pass: `state` is `"in"` for a mirrored game; team `id` is the NBA's team id, `abbr` its tricode (`SAS`, `WAS`: not ESPN's `SA`, `WSH`) and `name` the CDN's `teamName` (`"Wizards"`), the text a reader matches to the other route's game: on 2027-01-01 the one game in play matched ESPN's event by both team names (1 of 1). There are no team colours. |

**Which source is ahead.** Measured 2027-01-01 from one runner reading both every 10 s for 10 minutes on one game (run 53216885849): of 10
attempts that first appeared during the watch, the CDN held all 10 before ESPN's summary did, by a median of 20 s (one pass is the resolution).
One evening, one game, one runner: not a standing figure.

**The two sources do not hold the same rows.** Same run, at the last read: 112 attempts were named alike (period, clock, made or missed) of
113 in each feed; the CDN had one attempt ESPN did not, and ESPN had one missed `Heave Jump Shot` at the end of a period that the CDN did not.

A game the mirror does not hold (not started, ended, or not an NBA game id of today) answers 404 `{ "error": "no mirror for this game", "game": ... }`.
A `game` that is not ten digits, a `from` that is not 0 to 9999, or a `from` with no `game` answers 400 `{ "error": ... }`. Without the R2
binding the route answers 503. **Not served:** finished games (use `GET /nba/live/shots`), free throws, any other action, box scores,
standings, odds, anything else from the CDN.
The jubilant-bassoon copy of this contract must be synced if a client reads the route.

---

## Shots: one definition (field-relay-nba `src/shot-figures.js`, 2026-12-27)

Producer and only reader of provider shot figures in the relay: `src/shot-figures.js`. `scripts/check-shot-figures.mjs` fails when another
file in `src/` starts reading one.

- **Names.** Soccer: "shots" and "shots on target". Hockey: "shots on goal" (ESPN `shotsTotal`, NHL `sog`). Basketball: "field goals" and
  "three-pointers", never "shots". Football and baseball: no shot figure.
- **Counting a shot-by-shot list (BSD `shotmap`).** `gtype: "own"` and `sit: "shootout"` are not shots. On target: `type` of `goal`, `save` or
  `blocked-off-line`.
- **When a writer is given a soccer or hockey count.** Only when it disagrees with the score: the side with more shots is not ahead, has at least
  twice the other's, and has at least 10 (soccer) or 20 (hockey). Otherwise the writer's prompt says `State no shot count for this match.`
- **Live.** The same rule on the score at that moment; the line gives the Eastern time the figures were read.
- **Not covered.** Routes that pass a provider's statistics through (`/soccer/xg`, `/v2/gio` team statistics, the BSD routes) keep the provider's
  names and values. The client's own shot displays are not governed by this.

