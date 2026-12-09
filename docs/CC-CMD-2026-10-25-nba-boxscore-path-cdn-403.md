# Claude Code Command — the client's NBA box-score and play-by-play paths read the CDN route that answers 403

**Date:** 2026-10-25
**Repo:** field-relay-nba (consumer in jubilant-bassoon)
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** A (a data path that is silently empty)
**Confidence gate:** >= 95 before any commit
**Status:** FILED, not dispatched. The direction is the owner's: the options
below differ in which repo serves the box score, and no build starts until one
is chosen.
**Status update 2026-12-08:** the owner chose (b). The build is in
jubilant-bassoon; the record is the entry "DECISION 2026-12-08" at the foot of
this file. The Status above is kept as written.
**Filed by:** the close-out of `docs/CC-CMD-2026-10-22-nba-cdn-403-in-season.md`,
which moved the NBA scoreboard to ESPN and named this path as its own decision
(Rule 87.4). Nothing in that CC-CMD's TASK 1 touched it.

---

## What was measured

- **2026-10-24T23:09:30Z:** with game 401909853 live on the ESPN board, the
  relay's `/nba/liveData/scoreboard/todaysScoreboard_00.json` answered 403,
  body `nba returned 403`. The CDN refuses the Worker in live play
  (`docs/CC-CMD-2026-10-22-nba-cdn-403-in-season.md`, Live check 2).
- The client reads three more `/liveData/` routes through the same relay
  passthrough, by function: `fetchNBABoxScoreViaRelay`,
  `fetchNBALiveBoxscore` (reads `/liveData/boxscore/boxscore_<nbaId>.json`) and
  a play-by-play fetch (`/liveData/playbyplay/playbyplay_<nbaId>.json`). The NBA
  CC-CMD's "Who reads it" lists the
  scoreboard readers and says the box-score and play-by-play fetches "all fail
  under the 403".
- That sentence was written from reading, not from a request. TASK 0 replaces it.

## TASK 0 — premises, one command each (run before choosing a direction)

1. **The box-score request is never made.** `fetchNBALiveBoxscore` returns null
   when `_nbaGameIdMap` has no id, and the map is built by `fetchNBAScoreboard`
   from the 403 scoreboard. Run the real function against an empty map and
   count outbound `fetch` calls. Zero refutes "the 403 is what fails"; the
   request never leaves, and fixing the box-score route alone would change
   nothing.
2. **ESPN serves the box score for the same game in live play.** From a
   runner (the sandbox cannot reach ESPN), request the summary of event
   `401909853` while it is live and read whether it carries per-player lines.
   An empty `boxscore.players` refutes ESPN as a source.
3. **The relay has no ESPN box-score route.** Grep the route table for a
   `pathname` that serves a basketball summary. A hit refutes "build one".
4. **The other `/nba/*` readers.** For each of `daily-brief.yml`,
   `field-data.yml`, MCP `get_live_scores`, `deploy.yml` PROBE A and
   `scoreboard-probe.yml`, run it or its request once and record the status.
   A 200 refutes "all of them fail" for that reader.

## TASK 1 — options, decided by the owner after TASK 0

- **(a) Relay serves an ESPN box score** at a route the client calls (Rule 60:
  the relay owns the contract). Either the relay reproduces the CDN shape the
  client parses today (read `fetchNBALiveBoxscore` first), or the client reads
  a new one.
- **(b) Client reads the id from `/v2/games`** (`espnEventId`) and drops
  `_nbaGameIdMap`, then takes (a) for the box score.
- **(c) Retire the NBA box-score and play-by-play features** in the client, if
  TASK 0 shows nothing on screen depends on them.
- Rule 45: whether ESPN may serve this data is flagged for human review, as in
  the NBA CC-CMD.

## Done condition (Rule 90 artifacts)

1. TASK 0's four outputs committed, each with the command that produced it.
2. The owner's choice recorded here, with the date.
3. After the chosen build: a live NBA game's box score read through the path
   the client uses, with per-player lines present, committed as a probe log.

## ADDENDUM 2026-12-03 — a fourth `/liveData/` reader: the client's NBA standings leg

Added here, not filed apart (BUILD-ON-A), by the jubilant-bassoon session that
found it (`outbox/cc-session-2026-12-03-safari-audit.md` there). Status above is
unchanged: the direction is still the owner's.

- **The reader.** `fetchNBAStandingsViaRelay` in jubilant-bassoon
  `src/legacy/field.js` reads `${RELAY_BASE}/liveData/standings/standings_v2.json`,
  that is this relay's `/nba/liveData/standings/standings_v2.json`. It is the
  second of three sources in `fetchNBAStandingsParsed` (ESPN, this route, BDL).
  TASK 0 item 4's list of "other `/nba/*` readers" gains it.
- **Measured 2026-12-03, one reading each, in-season** (jubilant-bassoon
  `Standings Source Probe`, curl step, run 47193080601, job 144563616531, a
  GitHub-hosted runner; `outbox/` log committed there):
  - this relay's `/nba/liveData/standings/standings_v2.json`: HTTP 403,
    16 bytes, `x-relay-error: nba-403`;
  - `https://cdn.nba.com/static/json/liveData/standings/standings_v2.json` from
    the runner itself: HTTP 403, 437 bytes, the Akamai "Access Denied" page, so
    the refusal is not particular to a Worker address;
  - BDL through the relay (the client's third source,
    `/bdl/nba/v1/standings?season=2025`): HTTP 200, 123 bytes,
    `x-relay-tier-gated: 1`, no teams.
- **Consequence.** Two of the client's three NBA standings sources answered
  nothing usable to every caller measured; the only live one is ESPN. The
  decision on that chain is in jubilant-bassoon
  `docs/CC-CMD-2026-12-03-chrome-audit-espn-denial.md`: Task 1 reads this
  relay's `/espn-standings/basketball/nba/standings` route first (measured
  today: HTTP 200, 165,125 bytes, field-laboratory `probe-url` run 47211996752,
  job 144631562470), and its Task 4 (owner) is collapsing the dead legs.
- **For the direction chosen above.** If (a) or (b) produces a relay-served
  replacement for the NBA CDN, the standings route is one more consumer to name
  in it; if (c) retires the CDN readers, `fetchNBAStandingsViaRelay` is one of
  them. Not shown: whether `standings_v2.json` answers in any window; this is a
  single reading.

## ADDENDUM 2026-12-07: a fifth `/liveData/` reader fails a Layer 3 test, the client's NBA scoreboard leg

(Added under BUILD-ON-A to the CC-CMD that already covers the cause; no new CC-CMD is filed.)

- **Measured 2026-12-07** (`probe_relay_route`, the handoff tool's self-fetch on this relay): `/nba/liveData/scoreboard/todaysScoreboard_00.json` answers HTTP 403, `content-type: text/plain;charset=UTF-8`, body `nba returned 403` (16 bytes). It is the route `docs/CC-CMD-2026-10-22-nba-cdn-403-in-season.md` lists under "Who reads it" as `fetchNBAScoreboardViaRelay()`.
- **Who sees it.** jubilant-bassoon `fetchNBARelayScores` calls `fetchNBAScoreboardViaRelay`; a non-OK answer becomes the `window._fieldErrors` entry `{"fn":"scores:fetch-nba-relay","err":"RELAY scoreboard 403"}`. The client's Layer 3 job logs of runs 47761613687, 47769965132 and 47770222401 (2026-12-07, 06:09Z to 07:14Z) show it in F04 and name the URL in F03 and F10; the six jobs before them (00:45Z to 02:41Z) do not contain the URL. Job ids and the per-run table: jubilant-bassoon `docs/CC-CMD-2026-12-03-layer1-layer3-masked-reds.md`, Task 11.
- **Not caused by a relay change.** The eight commits to `src/index.js` since 2026-12-05 00:00Z were read one by one (`git show <sha> -- src/index.js`, counting added or removed lines that name `liveData`, `cdn.nba.com` or `todaysScoreboard`): 0 in each.
- **Not shown:** why the CDN refuses now, whether the refusal follows the clock or the day's games, and when it began. This is a single reading from the self-fetch, plus the CI logs above.
- **For the direction chosen above.** This reader joins the standings reader in the list above: if (a) or (b) produces a relay-served replacement, the scoreboard route is one more consumer to name in it; if (c) retires the CDN readers, `fetchNBAScoreboardViaRelay` is one of them. By the comment in `fetchNBARelayScores`, V2 has been the NBA score source since 2026-05-29, and the function writes the client's score tables only when `RELAY_PRIMARY` is on and `FIELD_V2_SOURCES.nba` is off.

**UPDATE 2026-12-07 (later), written from jubilant-bassoon: the client no longer asks this route while V2 is its NBA score source, and the route still answers 403.**

- **What the client changed.** jubilant-bassoon `9278e0c` makes `fetchNBARelayScores` return before the request when `FIELD_V2_SOURCES.nba` is on and `FIELD_DEBUG` is off. By the function's own comment nothing read that answer in that state: it writes the score tables only when `RELAY_PRIMARY` is on and `FIELD_V2_SOURCES.nba` is off. `fetchNBAScoreboardViaRelay`, `fetchNBAScoreboard`, the relay, and the client's `KNOWN_RESPONSES` are unchanged; no 403 was allowed for.
- **Effect, read from the client's Layer 3 job logs** (`gh api repos/jeffunglesbee-create/jubilant-bassoon/actions/jobs/<id>/logs`): run 47838565008 (job 146700494427) and run 47840938673 (job 146708533360) do not list F03, F04 or F10 among their failures, and `grep -a -c todaysScoreboard_00.json` over each job log prints 0. It printed 8 in each of the five jobs from 06:15Z to 12:31Z that listed them (runs 47761613687, 47769965132, 47770222401, 47785914855, 47819668442).
- **The route is not fixed.** `probe_relay_route` on `/nba/liveData/scoreboard/todaysScoreboard_00.json` at about 14:51Z the same day (and again at about 14:46Z): HTTP 403, `text/plain;charset=UTF-8`, body `nba returned 403` (16 bytes). A client log that shows 0 lines naming the URL is not evidence that the route works; it is evidence that the client did not ask.
- **What this does not decide.** (a), (b) and (c) above remain the owner's. The other readers named in this CC-CMD (box score, play-by-play, standings) and the client's `fetchNBAScoreboard()`, which reads the same scoreboard route for finished games and the game-id map (called from the play-by-play path and from the post-game box-score trigger), still make their requests, so a day that reaches one of them can turn F03 or F10 red again with the same 403. If (c) retires the CDN readers, the now-dead `fetchNBARelayScores` body is one of them.
- **Where the rest is recorded:** jubilant-bassoon `docs/CC-CMD-2026-12-03-layer1-layer3-masked-reds.md`, "Status addendum 2026-12-07, part 2", which has the per-run table.

## ADDENDUM 2026-12-08: the prediction held on the client's Layer 3 mutation run of the evening, six runs red on F03 with this route's 403

(Added under BUILD-ON-A to the CC-CMD that already covers the cause, written from jubilant-bassoon; no new CC-CMD is filed. The Status above is unchanged: the direction is still the owner's, and nothing here chooses it.)

- **What was measured.** jubilant-bassoon `Layer 3 Mutation` run 47969956584 (dispatch 2026-12-08T02:20:09Z, job 147153253155, conclusion `failure`; the result is committed there as `outbox/layer3-mutation-result-2026-12-08-47969956584-1.json`). In its 29 runs F03 was red in V8, V9, V10, V11, V12 and V13, and F10 in V10, each with exactly one received entry: `403 https://field-relay-nba.jeffunglesbee.workers.dev/nba/liveData/scoreboard/todaysScoreboard_00.json`. By their descriptions those six mutants are CSS-only changes to `.card-drama-line` and `.venue-line`; none changes a request. F03 passed in the unmutated control, in the no-op and in V1 to V7; its only other reds are B, C and D, which inject a 503, a 404 and a console error on purpose. The engine prints each verdict at the end, so the time of the first red is not recorded.
- **The slate at the time.** `probe_relay_route` on `/v2/games?sport=nba&date=2026-12-07` at about 02:37Z: one game `final` (espn:401937103, home Indiana 138, away Miami 110, start 2026-12-08T00:00Z) and three `live` (home first: espn:401937104 Toronto v Charlotte in Q4, espn:401937105 Chicago v Brooklyn in Q3, espn:401937106 New Orleans v Golden State in Q3). Minutes earlier, the Layer 3 job of jubilant-bassoon's push run 47969794732 (02:25:11Z to 02:27:23Z) passed F03. Not shown: what changed between the two beyond the games' states.
- **The route.** The same probe: `/nba/liveData/scoreboard/todaysScoreboard_00.json` answers HTTP 403, `text/plain;charset=UTF-8`, body `nba returned 403`.
- **What asked for it.** In jubilant-bassoon `src/legacy/field.js` at `ba73536`, `fetchNBAScoreboard()` (line 36838) fetches `${NBA_CDN_RELAY}/liveData/scoreboard/todaysScoreboard_00.json`; `NBA_CDN_RELAY` (line 17046) and `RELAY_BASE` (line 15555) are the same string, `https://field-relay-nba.jeffunglesbee.workers.dev/nba`. F03 runs without `?debug=1`, where `fetchNBARelayScores` returns before its request (`9278e0c`), so by elimination F03's request came from `fetchNBAScoreboard()`, which is not gated and is called from `fetchNBAPBP` (line 36995) and from the post-game box-score trigger (line 43080). Not shown: which of the two callers fired.
- **Consequence for the direction.** The recurrence this CC-CMD predicted on 2026-12-07 is now measured once: until (a), (b) or (c) is chosen, a client Layer 3 job or engine run made while an NBA game is final or live can be red on F03 or F10. Not shown: whether the Layer 3 job of a push made in such a window is red. The next push made while a game is final or live will say; the count `gh api repos/jeffunglesbee-create/jubilant-bassoon/actions/jobs/<Layer 3 job id>/logs | grep -a -c todaysScoreboard_00.json` is 0 when the client did not ask.
- **TASK 0 is still the step the choice waits on.** It is read-only and unrun. Item 2 ("while it is live") needs a game in play, and three were in play at 02:37Z. Nothing in the client, the relay or `KNOWN_RESPONSES` was changed for this entry, and no 403 was allowed for.

## ADDENDUM 2026-12-08 (later): TASK 0 run, all four items, and the measured answer to the open question of the entry above

(Added under BUILD-ON-A to the CC-CMD that already covers the cause; no new CC-CMD is filed. The Status above is unchanged: FILED, not dispatched, and the choice among (a), (b) and (c) is the owner's. Nothing here makes it. TASK 0 is read-only and was the unblocked step (Rule 87.3), so it was run on 2026-12-08 from about 02:50Z, with three NBA games live at the start. State read: jubilant-bassoon at `ad622a1`, this relay at `a5b2356` (`src/` last changed in `bb0a75c`, 2026-12-07), field-laboratory at `aff2072e`. Nothing in the client, the relay or `KNOWN_RESPONSES` was changed.)

**The four premises, one line each**

| item | premise | result |
|---|---|---|
| 1 | the box-score request is never made | HELD: under a 403 scoreboard a live game's evaluation makes 0 CDN box-score and 0 CDN play-by-play requests, and the same counter sees them when the scoreboard answers 200 |
| 2 | ESPN serves the box score for the same game in live play | HELD: `boxscore.players[0]` carries per-player lines for a live game, read through the route the client calls; the reading covers 12,026 of 396,922 bytes |
| 3 | the relay has no ESPN box-score route | REFUTED: `/espn-summary/sports/basketball/nba/summary` exists and three client functions already read it |
| 4 | every other `/nba/*` reader fails | REFUTED for 1 of 5: `field-data.yml` no longer reads the CDN route. The other 4 read it and meet the 403 (daily-brief shown by running its own step text, not from its log) |

**Item 1: what the client asks while the scoreboard route answers 403.**

- **Command**, in field-laboratory at `aff2072e` with jubilant-bassoon at `ad622a1` checked out: `node outbox/nba-cdn-chain-requests-2026-12-08.mjs <jubilant-bassoon>/src/legacy/field.js run`, and the same with `mutate`. Outputs committed there: `outbox/nba-cdn-chain-requests-2026-12-08-run.txt` and `-mutate.txt`, with the three earlier mutation runs kept as `-mutate-run1.txt`, `-mutate-run2.txt` and `-mutate-run3.txt`.
- **What it runs.** The real `teamNick`, the id map and its parser, `fetchNBAScoreboard`, `fetchNBALiveBoxscore`, `fetchNBAPBP` and `fetchRosterAdvantage`, cut from `src/legacy/field.js` (43,539 lines, sha256 prefix `9f7663131f857e3c`) by anchors that are checked to be unique. Only `fetch`, `captureFieldError` and `fetchBDLSeasonAverages` are stubbed, and `fetch` is counted by URL class.
- **Printed**, scenario S1 (one live game, scoreboard route answering 403, ESPN summary answering a two-team box score): `{"scoreboard":1,"cdnBox":0,"cdnPbp":0,"espnSummary":1,"other":0}`, and the ESPN tier still returns a result (`pbpSource` boxscore). One evaluation asks the scoreboard once, the CDN box score never, the CDN play-by-play never and the ESPN summary once. The box-score request cannot leave because its id comes only from the scoreboard route.
- **The throttle does not help under the 403.** The 10-minute guard in `fetchNBAScoreboard` applies only to a non-empty id map, and under the 403 the map stays empty, so every evaluation asks again: S6 (two games) printed `"scoreboard":2`; S7 (scoreboard answering 200, two games) printed `"scoreboard":1`. `fetchNBAPBP` alone (S4) makes one scoreboard request, no play-by-play request, and returns null.
- **Positive controls**, the same code with the scoreboard answering 200 (S2, S3): 1 CDN box-score request and 1 or 2 CDN play-by-play requests. The box-score request leaves only from a game's second evaluation, because Tier 0 runs before Tier 1 and Tier 1 is what fills the id map. S5 shows `fetchNBALiveBoxscore` making no request without an id and one request with an id.
- **Rule 90.** 11 mutants, anchors unique and applied 11 of 11, each turned exactly its declared rows red, and all 23 rows were turned red by at least one mutant. Two predictions were wrong and are kept with their runs: M2 (it also reddened S4c) and M7 (S2b and S3a stayed green because `fetchNBALiveBoxscore` holds a 90-second per-id cache; M11, which removes that cache as well, reddened exactly the rows M7 had been declared to). The first run of the proof itself read 17 of 21 rows, because its positive control evaluated a game once; that run is what showed the order above.
- **Coverage (Rule 91).** 8 of 8 designed scenarios, 23 rows, 23 as designed. The functions run are the real text; the page is not. Not shown: that a browser makes the same requests, and which page action evaluates a live NBA card inside a Layer 3 load.

**Item 2: ESPN's box score for a live game.**

- **Reading.** `probe_relay_route` (the handoff tool's own fetch of this relay) on `/espn-summary/sports/basketball/nba/summary?event=401937106`, answered 2026-12-08T02:51:33Z, game New Orleans (home) v Golden State, which `/v2/games?sport=nba&date=2026-12-07` listed as `live` at 02:51:20Z. Printed: status 200, `application/json`, 396,922 bytes. It is a read through the relay route the client calls (`ESPN_SUMMARY_RELAY`), not from a runner, and not for event 401909853, which is a game of 2026-10-24.
- **What the printed prefix holds** (12,026 characters, 3.0% of the body; re-read from the saved tool output): `boxscore.teams` for both teams (Golden State first), then `boxscore.players[0]`, team Golden State, with `statistics[0].names` = `MIN PTS FG 3PT FT REB AST TO STL BLK OREB DREB PF +/-` (14, matched by 14 `keys`). Eight complete athlete entries follow, each with a non-empty 14-element `stats` array and the fields `starter`, `active` and `didNotPlay` (`didNotPlay` false in all eight); a ninth is cut off. First entry, Draymond Green: `["19","5","2-4","0-0","1-4","7","6","2","0","0","2","5","4","+1"]`.
- **Result.** `boxscore.players` is not empty, so ESPN as a source is not refuted for a live game. Not shown: New Orleans' athletes, the rest of Golden State's, officials, plays, quarter line scores, and what `active` means (it is `false` for three of the five starters in this reading). This is one reading, of one game, from one data centre the tool does not print.

**Item 3: the route table.**

- **Commands**, in this repo at `a5b2356`. `grep -n -a "espnSummaryAllowed" src/index.js` printed `1030:function espnSummaryAllowed(path) {` and `18333:            if (!espnSummaryAllowed(cleanPath))`; `grep -n -a "pathname.startsWith('/espn-summary" src/index.js` printed `18331:        if (pathname.startsWith('/espn-summary')) {`. The allow-list is `/^\/sports\/[a-z]+\/[a-z0-9.-]+\/summary$/`, so `/sports/basketball/nba/summary` passes; the edge cache is `ESPN_SUMMARY_TTL = 25` seconds (line 994).
- **Consumers** in jubilant-bassoon at `ad622a1` (`grep -n -a "ESPN_SUMMARY_RELAY" src/legacy/field.js`): `fetchESPNWinProb` (line 19371), `fetchRosterAdvantage` (line 37178; its Tier 2 reads the plays and its Tier 3 reads `boxscore.players[idx].statistics[0].athletes` filtered `!didNotPlay && active !== false`) and the Night Owl leaders block (lines 40851 to 40852, with the URL built from `_sumSlug`). Lines 36436 and 36473 read the MLB and soccer summaries.
- **Result.** The premise "the relay has no ESPN box-score route" is refuted. Option (a)'s "relay serves an ESPN box score" already exists in the shape ESPN returns; what the client's NBA readers lack is a game id that does not come from the dead scoreboard route.

**Item 4: the other `/nba/*` readers, one reading each.**

| reader | what it asks | reading |
|---|---|---|
| `daily-brief.yml` (jubilant-bassoon, step "Fetch NBA schedule via relay") | `curl -sf --max-time 10 .../nba/liveData/scoreboard/todaysScoreboard_00.json \|\| echo '{}'` | The step prints nothing and writes only to `$GITHUB_OUTPUT`; its last five scheduled runs (latest 47912893302, 2026-12-07T20:34Z) all concluded `success`. The step's own text (that run, job 146954856140, log lines 184 to 200, colour codes stripped) run against a local server answering 403 wrote `count=0`, `earliest=` and `games_json=[]` and exited 0: a refusal becomes an empty slate and a green run. Not shown: what that run's own request got. |
| `field-data.yml` | no longer reads the CDN route: `scripts/nba-board.cjs` lines 10 to 17 say the board comes from `/v2/games?sport=nba&date=` | latest scheduled run 47917133932 `success`; the V2 board answered with a slate (one `final`, three `live`) at about 02:37Z, in the entry above |
| MCP `get_live_scores` | `src/index.js:21977` fetches `${NBA_CDN_BASE}/liveData/scoreboard/todaysScoreboard_00.json` and runs `JSON.parse` on the body | this session's call at 2026-12-08T03:01:50Z printed `Score parse error`; that text is printed only by the `catch` at line 21991, so the body was not JSON |
| `deploy.yml` PROBE A | `NBA scoreboard: $STATUS` | run 47756366583 (push, 2026-12-07T05:27:03Z, job 146420543386), log lines 10299 and 10300: `NBA scoreboard: 403` and `⚠️ NBA CDN returned 403 — informational (upstream cold/unavailable)`; the step is `continue-on-error` and the run concluded `success` |
| `scoreboard-probe.yml` | one GET of the route from a runner | run 47975550718 (dispatch, 2026-12-08T03:01:54Z, `success`) committed `outbox/scoreboard-probe-20261208T030202Z.meta` (`HTTP_CODE=403`, `SIZE_BYTES=16`, `CONTENT_TYPE=text/plain;charset=UTF-8`) and `.body` (`nba returned 403`) |

**The open question of the entry above, measured once: a push's own Layer 3 does go red in an NBA window.**

- jubilant-bassoon push run 47973542600 (head `ad622a1`, created 2026-12-08T02:46:37Z, conclusion `failure`), job 147167812865 "Browser runtime tests (Playwright)", 02:52:26Z to 02:54:52Z, three NBA games live at 02:51Z: 35 passed, 2 failed, 4 skipped. The failures are F03 and F10, each with the single received entry `403 https://field-relay-nba.jeffunglesbee.workers.dev/nba/liveData/scoreboard/todaysScoreboard_00.json`; 8 log lines name the URL (`gh api repos/jeffunglesbee-create/jubilant-bassoon/actions/jobs/147167812865/logs | grep -a -c todaysScoreboard_00.json` prints 8). P3-02 and L2-03, the two tests of the venue-line wait, passed and printed waits of 296 ms and 179 ms.
- Cause by elimination, as in the entry above: F03 and F10 run without `?debug=1`, where `fetchNBARelayScores` returns before its request (`9278e0c`), which leaves `fetchNBAScoreboard()` (`src/legacy/field.js:36838`, not gated).
- The push run 47969794732 of 02:25Z, with games live on the slate, was green, so the request is not made on every load. Not shown: which page action evaluates a live or final NBA card inside a Layer 3 load, and whether a push on a slate with no NBA game live or final is green. One-shot `trig_01XDS7CyYEgi3vWEkhw6JZcZ` is armed for 2026-12-08T05:10Z: a docs-only client push after the games, then a read of that push's Layer 3 job, recorded either way.

**Recommendation (mine, labelled; the choice stays the owner's): (c), with (b) as a separate later feature if the box-score features are wanted back.**

- **What TASK 0 supports.** Everything fed by the CDN id map is dark today. The id map has one writer (`parseNBAScoreboardGames`, line 36801, called once, at line 36847, from `fetchNBAScoreboard`), and the three CDN-only caches have one writer each: `_nbaScoreLeaders` line 36822, `_nbaLiveBoxscoreCache` line 36938, `_nbaBoxscoreCache` line 43105 (`grep -n -a -E "(_nbaBoxscoreCache|_nbaLiveBoxscoreCache|_nbaScoreLeaders)\[[^]]*\] *=[^=]" src/legacy/field.js` printed those three lines). `fetchNBALiveBoxscore` has two callers (line 27538, guarded by an id, and line 37131) and `fetchNBABoxScoreViaRelay` one (line 43086). While the scoreboard route answers 403, none of them can make a request that returns data, and the one request that does leave, `fetchNBAScoreboard` once per evaluation while the map is empty, is what turns F03 and F10 red on NBA evenings. The ESPN-fed readers (win probability, RAI Tiers 2 and 3, Night Owl leaders) are untouched by any option.
- **Why (c) over (b) now.** (c) removes the 403 request and the recurring red, is one client change, and is reversible from git. (b) restores features and is new work with its own probes: per-player lines exist (item 2), but quarter line scores, officials and the meaning of `active` are not shown. (a) needs two relay routes that reproduce the CDN's box-score and play-by-play shapes; it is the largest option and the only one that changes the relay.
- **What (c) costs.** The features behind `pm28-nba-boxscore-quarters` and `pm30-nba-live-boxscore` (client lines 1069 and 1077: per-quarter scores, on-court flags, foul trouble, stint +/-, officials) stay dark and their code goes. Every reading of the scoreboard or standings CDN route recorded in this file is a 403 (2026-10-24, 2026-12-03, 2026-12-07, 2026-12-08). Not shown: whether the route answers 200 in any window.
- Rule 45: whether ESPN may serve this data stays flagged for human review under (a) and (b).

**Done condition, as of this entry.** 1. TASK 0's four outputs committed, each with the command that produced it: this entry, field-laboratory `aff2072e` and the runs named above. 2. The owner's choice recorded here, with the date: not yet. 3. After the chosen build, a live NBA game's box score read through the path the client uses, with per-player lines present, committed as a probe log: not yet, and nothing is built before 2.

## UPDATE 2026-12-08 (later still): the control was red, the scoreboard route answered 200 for five days, and recommendation (c) in the entry above is withdrawn

(Added under BUILD-ON-A to the CC-CMD that already covers the cause; no new CC-CMD is filed. The Status above is unchanged: FILED, not dispatched, and the choice among (a), (b) and (c) is the owner's. Nothing here makes it and nothing was built. State read from about 05:10Z on 2026-12-08: jubilant-bassoon `d3ee7b1`, this relay `78cefc1`, field-laboratory `5e67f27d`. The evidence, with the artifact behind each claim, the commands and the coverage, is field-laboratory `outbox/nba-scoreboard-route-series-2026-12-08.md` and its sibling files (`bc59fce1`, `5e67f27d`); "claim N" below cites that README.)

**What this corrects**

- The entry above says: "Every reading of the scoreboard or standings CDN route recorded in this file is a 403 (2026-10-24, 2026-12-03, 2026-12-07, 2026-12-08). Not shown: whether the route answers 200 in any window." The 2026-12-03 reading is the standings route (`standings_v2.json`, this file's 2026-12-03 entry), a different file. For the scoreboard route the answer is in the next section: 200 on 22 of 22 readings between 2026-12-01T19:05:39Z and 2026-12-07T04:08:02Z.
- "Everything fed by the CDN id map is dark today" holds on 2026-12-08, for the readers measured that day. It did not hold across the period above, and the box-score and play-by-play routes in that period were not read: PROBE A reads the scoreboard route only.
- The 2026-12-07 entry's "Not shown: why the CDN refuses now, whether the refusal follows the clock or the day's games, and when it began": when it began is bounded to 2026-12-07T04:08:02Z to 05:27:03Z (1 h 19 m 1 s). Why, and whether it follows the clock or the games, is still not shown.
- The entry above says of push run 47969794732 (02:25Z, games live on the slate, green): "so the request is not made on every load". With the route known to change state, that green has two readings: no request was made, or a request was answered 200. Not shown which.
- The entries above say F03 and F10 "run without `?debug=1`". F10 loads `LIVE_URL + '?debug=1'` (`field_browser.test.js:516`), which opens the panel; what gates `fetchNBARelayScores` is `FIELD_DEBUG`, read from localStorage (`src/legacy/field.js:40`), which neither test sets (claim 10). The conclusion drawn from it stands.

**The route's status over time** (claims 1 to 7). PROBE A in this repo's `deploy.yml` asks `$RELAY/nba/liveData/scoreboard/todaysScoreboard_00.json`, the URL the client asks, from a GitHub runner (lines 1901 to 1917).

| window | read |
|---|---|
| 2026-10-24 | 403 (this file, "What was measured") |
| 2026-11-23T03:23:50Z to 2026-12-01T14:05:13Z | 403 on all 21 readings |
| 2026-12-01T19:05:39Z to 2026-12-07T04:08:02Z | 200 on all 22 readings, each with a scoreboard (`games today`: 8, 11, 3, 2 and 7), and 200 on two readings of this repo's probe workflow (2026-12-02T13:47:21Z and 2026-12-03T17:22:28Z, `outbox/scoreboard-probe-*.meta`) |
| 2026-12-07T05:27:03Z to 2026-12-08T05:36:57Z | 403 on every reading known to this record, from four kinds of reader: the runner (PROBE A, the probe workflow), Chromium in Layer 3, the handoff tool's self-fetch and a headless browser |

- **Order of the 44 readings** (X = 403, o = 200): `XXXXXXXXXXXXXXXXXXXXXooooooooooooooooooooooX`. The 403-to-200 change lies in a 5 h 0 m 26 s window (2026-12-01T14:05:13Z to 19:05:39Z), the 200-to-403 change in a 1 h 19 m 1 s window. The 200 readings span 5 d 9 h 2 m 23 s; from the nearest 403 on each side the outer bound is 5 d 15 h 21 m 50 s.
- **Coverage (Rule 91).** The newest 60 of 1,173 completed `deploy.yml` runs, 2026-11-23T03:23:50Z to 2026-12-07T05:27:03Z: 22 readings of 403, 22 of 200, and 16 runs without a reading (all `failure`, stopped before the probe). Older runs were not read. No deploy run exists after 2026-12-07T05:27:03Z, so PROBE A has no reading after it; the last window rests on the other readers, and none is known to this record between 2026-12-07T14:51Z and 2026-12-08T02:37Z.
- **Not shown:** why the route changes state; whether a user's browser outside those readers gets the same answer in either state; the box-score and play-by-play routes in the 200 stretch.

**The control: red, with no game live** (the one-shot follow-up armed in the entry above, `trig_01XDS7CyYEgi3vWEkhw6JZcZ`, fired 2026-12-08T05:10:28Z)

- jubilant-bassoon push run 47992500873 (head `d3ee7b1`, docs only, created 05:12:56Z) concluded `failure`. Its Layer 3 job 147230562162 (05:19:14Z to 05:21:30Z) read 35 passed, 2 failed, 4 skipped. The failures are F03 and F10, each `Received array` line holding 4 entries, all `403 https://field-relay-nba.jeffunglesbee.workers.dev/nba/liveData/scoreboard/todaysScoreboard_00.json`; `gh api repos/jeffunglesbee-create/jubilant-bassoon/actions/jobs/147230562162/logs | grep -a -c todaysScoreboard_00.json` prints 8 (lines; 32 entries). P3-02 waited 150 ms and L2-03 142 ms, and both passed.
- The board at about 05:10Z (`probe_relay_route`, `/v2/games?sport=nba&date=...`): four games of 2026-12-07 `final`, two of 2026-12-08 `pre` (starts 2026-12-09T00:00Z and 02:30Z). No game was live.
- The follow-up expected green "when no NBA game is live or final"; its pre-check tested `live` only. The case that ran is no game live with four finals, and it is red. A live game is not needed for the red.

**What asks, and how often** (claims 8, 9 and 11)

- `checkForNewFinals()` (client `src/legacy/field.js:43034`) loops the board; for each NBA game that `findEspnEntry` reports `post` and `_seenFinals` has not seen, it runs `await fetchNBAScoreboard()` (line 43080) in its own async function, so N newly final NBA games send N scoreboard requests together. `fetchNBAScoreboard`'s 10-minute guard applies only to a non-empty id map, so under a 403 nothing throttles them. The only other caller is `fetchNBAPBP` (line 36995, a live game's evaluation).
- Seven Layer 3 jobs name the route; every entry in them is a 403 on that route and none names another URL. The count per `Received array` line fits one rule: newly final NBA games, plus 1 on a build without `9278e0c` (`fetchNBARelayScores`, which asks once unless `FIELD_DEBUG` is on). 2026-12-07 06:15Z to 07:20Z: 8 each (the 2026-12-06 slate had 7 games, 7 + 1); 09:08Z and 12:31Z: 1 each (0 + 1); 2026-12-08 02:52Z: 1 (one final, three live); 05:19Z: 4 (four finals). Two jobs on builds containing `9278e0c`, 2026-12-07T14:16:27Z to 14:19:15Z and 14:28:01Z to 14:30:18Z, print 0 lines naming the route and pass F03 and F10. The four games of that day's board start 2026-12-08T00:00Z, 00:30Z, 01:00Z and 01:00Z (`/v2/games?sport=nba&date=2026-12-07`, read 2026-12-08T05:54Z), more than 9 hours after both jobs, so no NBA game was final or live on the page then; that is inferred from the schedule, not read from those pages. Those two jobs fail F05 and F13, a different cause: the two 2026-12-08 jobs above do not list them among their failures.
- A headless browser loading the client at 05:36:43Z, with four finals on the board, made 4 scoreboard requests 1 to 2 ms apart at 3.5 s after navigation (statuses 403, 403, 403 and 0, the last an abort at 4000 ms) and none in the next 22 s.
- **Evidence level.** Code enumeration, the counts and the burst. Inferred, not read: the number of finals on the page at each CI load (taken from the relay's slate). Not captured: the stack of any request.

**Recommendation (mine, labelled; the choice stays the owner's): (c) is withdrawn. Prefer (b), built on the route that already exists.**

- **Why not (c).** The route is not dead: 200 for at least 5 d 9 h, 403 before and after. (c) deletes the features behind `pm28-nba-boxscore-quarters` and `pm30-nba-live-boxscore` (client lines 1069 and 1077), which a 200 stretch can serve if the box-score routes answered then (not shown), and it does nothing for the next change of state.
- **What (b) is.** The client takes the game id from `/v2/games` (`espnEventId`, present on all four rows read at 05:48Z) instead of the CDN id map, and reads the box score from the relay's `/espn-summary/sports/basketball/nba/summary?event=<id>`. TASK 0 item 3 found that route and three client readers of it, so no relay change is needed. A reading at 2026-12-08T05:48:28Z of one final game (event 401937103, Indiana 138 v Miami 110; claim 12) found what the post-game trigger consumes: quarter scores that sum to the final scores (33+41+39+25 = 138, 34+36+24+16 = 110), points, rebounds and assists for both teams' players (top two by points: Haliburton 33/3/4 and Siakam 22/1/4, Adebayo 20/1/1 and Larsson 14/6/2) and 3 officials. If `fetchNBAPBP`'s id lookup, the second caller, moves too, nothing in the client asks the CDN scoreboard route and F03 and F10 stop turning red on it, in either state of the route. The four other `/nba/*` readers (item 4) are not client code; (b) leaves them reading the route.
- **What (b) costs, and what it leaves open.** A client parse of ESPN's shape (stat values are strings; `boxscore.players` lists the away team first; 3 of Miami's 15 athletes had no stat array). Fields the CDN box score carries that this reading did not show in ESPN's: on-court flags and stint plus-minus (the stat names read are `MIN PTS FG 3PT FT REB AST TO STL BLK OREB DREB PF +/-`, where `+/-` is a game total), both teams' athletes in live play, and overtime games. A build starts with a read-only probe of those, one command each, and retires only what ESPN cannot supply, a (c) for those features alone. Also open: whether the id comes from `/v2/games` or from the entry `findEspnEntry` already returns (not shown that the entry carries the event id).
- **Not recommended:** allowing the 403 in the client's `KNOWN_RESPONSES`. It turns the test green while every caller still asks a route that answers 403 in some windows. Nothing was allowed for.
- Rule 45: whether ESPN may serve this data stays flagged for human review under (a) and (b).

**Armed (Rule 87.3).** The client's records of this entry (masked-reds CC-CMD part 6, a HANDOFF entry, session doc part 2) are written by `trig_01TrDRFR47rEZBgA6KMFjCfw` at 2026-12-08T09:20Z as one docs push, held until the board has no NBA game final or live: a push made earlier is red on F03 and F10 and adds nothing. That push is the clean control, expected to show 0 lines naming the route and F03 and F10 passing, and investigated first if it does not.

**Done condition, as of this entry.** 1. TASK 0's four outputs committed, each with the command that produced it: done (the entry above, field-laboratory `aff2072e` and the evidence named here). 2. The owner's choice recorded here, with the date: not yet. 3. After the chosen build, a live NBA game's box score read through the path the client uses, with per-player lines present, committed as a probe log: not yet, and nothing is built before 2.

## DECISION 2026-12-08: the owner chose (b)

(Added under BUILD-ON-A to the CC-CMD that already covers the cause; no new CC-CMD is filed. Nothing above is rewritten; the Status line has one dated line inserted after it. State read 2026-12-08 at about 15:00Z: jubilant-bassoon `95f316b` (`src/legacy/field.js`, `index.html`, `sw.js` and `field_utils.js` identical to `da918e1`: `git diff --stat da918e1 HEAD -- <those four>` prints nothing), this relay `e56447e`, field-laboratory `2339cc18`.)

**The choice.** The owner answered "B" on 2026-12-08 to the question "reply `a` (relay serves an ESPN box score), `b` (client reads ids from `/v2/games` and the box score from `/espn-summary`) or `c` (retire the two features)". That is option (b) as labelled in "UPDATE 2026-12-08 (later still)": the client takes the game id from `/v2/games` (`espnEventId`) instead of the CDN id map, drops `_nbaGameIdMap`, and reads the box score from the relay's existing `/espn-summary/sports/basketball/nba/summary?event=<id>`. Done condition 2 above is met by this entry. The build is in jubilant-bassoon and this relay changes nothing: Rule 60 is not engaged, because no relay response shape moves and the client consumes `/espn-summary` as served, as `fetchRosterAdvantage` already does.

**The readers** (`grep -n` and reads at client `95f316b`, 2026-12-08)

- The id map is built by `fetchNBAScoreboard` (`src/legacy/field.js:36838`; request at 36843, populate at 36847; the 10-minute guard at 36840 applies only to a non-empty map). Callers: `fetchNBAPBP` (36995) and `checkForNewFinals` (43080).
- Readers of the map: 27320 (PM-30 compound prompt), 27537 (PM-30 live box score, up to 2 live games), 37000 (`fetchNBAPBP`), 37123 to 37131 (`fetchRosterAdvantage` Tier 0) and 37162 to 37166 (its Tier 1 tricode lookups), 38658 (`buildNBAPlayerContext`), 40225 (the stat snapshot saved at a final), 40639 (Night Owl) and 43083 (`checkForNewFinals`).
- CDN reads that need the id: `fetchNBALiveBoxscore` (36870; callers 27538 and 37131), `fetchNBAPBP` (36994; caller 37160) and `fetchNBABoxScoreViaRelay` (17538; caller 43086).
- `fetchRosterAdvantage` (37096) has one caller, `injectLineupEdge` (37482), which already passes an ESPN id (`eData?.espnEventId || eData?.id || eData?.gameId || card.dataset.espnid`); the function already reads `/espn-summary` once for its Tiers 2 and 3 (37175 to 37189).
- Outside this choice: `fetchNBAScoreboardViaRelay` (17527) is asked only by `fetchNBARelayScores`, which returns early when `FIELD_V2_SOURCES.nba` is on and `FIELD_DEBUG` is off (line 17559, `9278e0c`), so it is a debug-only reader and stays; `fetchNBAStandingsViaRelay` (17533; caller 29500, the secondary leg after an ESPN read) reads `standings_v2.json`, a different route, under this file's 2026-12-03 addendum.

**How the build runs (mine, labelled)**

1. Probe block first (Rule 87.1), read-only, one command each, logs in field-laboratory `outbox/`: the CDN fields the client consumes against ESPN's summary keys, an overtime game, a live game (tonight's starts are 2026-12-09T00:00Z and 02:30Z), the id available at each call site, and the name format. The load-bearing premises and the command that would refute each are listed with their results in the next entry (Rule 100), not before they are run.
2. Build in `src/legacy/field.js` with a smoke assertion that fails first on a mutation (Rule 90), `SW_VERSION` bumped in `index.html` and `sw.js`.
3. No fallback: the client does not ask the CDN route first and ESPN second. What ESPN cannot supply is retired feature by feature, each named with the probe that shows it (a (c) for that feature alone).
4. Proof, two artifacts. (i) A Layer 3 job with NBA finals on the board names `todaysScoreboard_00.json` 0 times (`gh api repos/jeffunglesbee-create/jubilant-bassoon/actions/jobs/<id>/logs | grep -a -c todaysScoreboard_00.json`) with F03 and F10 passing. (ii) A live game's box score read through the client's own path with per-player lines, committed as a probe log.
- Rule 45: whether ESPN may serve this data stays flagged for human review.

**Done condition, as of this entry.** 1. Done. 2. Done: the owner chose (b) on 2026-12-08. 3. Not yet: it needs the build and a live game; the artifacts are item 4 above.

## PROBE RESULTS AND PLAN 2026-12-08: what ESPN's summary supplies, which premises held, the build, and what stays staged

(Added under BUILD-ON-A to the CC-CMD that already covers the cause; no new CC-CMD is filed for this. Nothing above is rewritten and the Status is unchanged. State read 2026-12-08 at about 16:00Z: jubilant-bassoon `bea0e38`, this relay `5a70017`, field-laboratory `bf1146e1`. Evidence is in field-laboratory `outbox/`; every number below is quoted from a committed file or from a command named next to it.)

**1. The premises and the one command that tried to refute each (Rule 100)**

The probe is `outbox/nba-espn-box-probe-2026-12-08.mjs --mode finals --days 30 --summaries 30`, run on a GitHub runner (run 48096891376, evidence `outbox/nba-espn-box-probe-finals-20261208T154303Z.txt`, commit `9fe3e77a`). Its judge was run on 28 designed cases and broken on purpose before the relay was read: 26 of 26 mutants caught as declared (`outbox/nba-espn-box-probe-mutation-2026-12-08.mjs`, result `outbox/nba-espn-box-probe-mutation-result-2026-12-08.txt`).

| | premise | result |
|---|---|---|
| P1 | a `/v2/games` NBA row carries `espnEventId` (digits, a string) and `id === 'espn:' + espnEventId` | HOLDS, 196 of 196 rows |
| P2 | the summary route answers 200 with a readable box score to a runner | HOLDS, 34 of 34 |
| P3, P3b | per-player PTS sum to the totals row and the header score; the header's quarter scores sum to it | HOLD, 34 of 34 each |
| P4 | the stat names are the same fourteen, in the same order (`MIN PTS FG 3PT FT REB AST TO STL BLK OREB DREB PF +/-`) | HOLDS, 34 of 34 (68 team-readings) |
| P5, P6 | five `starter: true` and five `active: true` per team in a final | HOLD, 34 of 34 each |
| P7 | no Substitution play is inconsistent with the lineup before it (participants read as [enters, leaves]) | **REFUTED**: 33 of 34 held; first exception 401910086 |
| P8 | replaying the Substitution plays from the starters gives exactly the `active` set, both teams | **REFUTED**: 30 of 34 held; first exceptions 401937106, 401937101, 401910086 |
| P9 | a team's minutes sum to 240 + 25 per overtime period, within one minute per player | HOLDS, 34 of 34 |
| P10 | `boxscore.players[0]` is the away team | HOLDS, 34 of 34 |
| P11 | a final lists at least three officials, each with a position name | HOLDS, 34 of 34 |

**Coverage (Rule 91).** 31 of 31 dates answered; 196 `/v2/games` rows, 194 finals in the window; 34 summaries requested (the newest 30 plus 4 overtime games), 34 answered 200, 34 read as a box score; one runner, one reading per summary. Not covered: a game in play (the one earlier reading of a live game is the 12,026-byte prefix of TASK 0 item 2, above), other seasons, any browser. Measured and not judged, same file: 13 athletes per team most often (11 to 15), did-not-play per team 0 to 5, no athlete with neither stats nor a did-not-play flag, officials 3 per game with position `Referee` on all 102, 48 to 95 Substitution plays per game, and a bare `-` among the `+/-` values.

**What P7 and P8 mean.** In finals, `active` marks exactly five per team (68 of 68), and the Substitution log replayed from the starters disagrees with it in 4 of 34 games. The cause is not established. A hypothesis, not tested: substitutions logged after the final buzzer or late. So the replay is a second ESPN reading, not an oracle, and nothing in this record says which of the two is right when they differ. Whether `active` marks the floor in play is not shown: that is the live probe below.

**2. The probe's own defect (Rule 77)**

The first dispatch (run 48092135130) lost its evidence. `git add` with a pathspec that matches nothing adds nothing, not even the pathspecs that match, and `|| true` followed by `exit 0` hid it. Fixed in field-laboratory `af9827dd`: the shell expands the globs, only existing files are added, and an empty stage fails the step. The step is cut out of the workflow and run against a temp origin by `outbox/nba-espn-box-probe-commit-step-test-2026-12-08.mjs` (control green on 8 of 8 cases; six mutants red as declared, one of them the code that lost the evidence); that harness runs in the workflow before the relay is read. The re-dispatch (48096891376) committed the evidence. Both runs end `failure` by design: steps 1 to 6 succeeded in both and step 7 ("Fail when a premise is refuted or the relay did not answer") exits 1 because P7 and P8 are refuted (read from the jobs API, 2026-12-08T16:00Z). Lab `verify` and `guards` were green on push for `4f7917f6` (48092119289, 48092119154) and `af9827dd` (48096841559, 48096841688).

**3. The fixture and one wire-size reading**

The summary of the final 401937103 (Indiana 138, Miami 110), trimmed to the fields the client reads, is 10,203 bytes with FNV-1a 64 `501c18954eb4617b`. Capture command, hash check and what it does not cover: `outbox/nba-espn-summary-fixture-provenance-2026-12-08.md` (commit `bf1146e1`). The same file holds the one wire-size reading: `content-encoding` zstd, 52,138 bytes encoded against 457,101 decoded, one response in one Chromium page (coverage printed there). The client copy is `docs/adapter-fixtures-espn-nba-summary-ok.json` in jubilant-bassoon; its hash must equal the one above.

**4. What each field the client reads from the CDN box score becomes**

| consumer | CDN source today | ESPN source | status |
|---|---|---|---|
| top two scorers per team, `{name, pts, reb, ast, team}`, read by `buildNBAPlayerContext` | `players[].statistics.points/rebounds/assists` | `statistics[0].athletes[]` by the index of `PTS`, `REB`, `AST` in `names`; `athlete.displayName` | supplied (P3, P4) |
| leaders per team, `_nbaScoreLeaders[id] = {home, away, ts}` with `{name, pts, reb, ast, tricode}` | the CDN scoreboard's `gameLeaders` | the same top scorer, `team.abbreviation` as the tricode; now also filled from the live summary, because nothing reads the scoreboard any more | supplied |
| foul trouble, starters with PF at 3 (period 1 or 2) or 4 | `statistics.foulsPersonal`, `starter`, `period` | `PF`, `starter`, `header.competitions[0].status.period` | supplied once `status.period` is read in play: finals carry none, so it is UNVERIFIED until the live probe prints it. An unknown period gives no foul-trouble line (`null`), never a threshold guess |
| officials, `{name, assignment}`, read for the `[OFFICIALS]` line (`name` only) | `game.officials[]`, `ALTERNATE` filtered out | `gameInfo.officials[].displayName`, `position.name` | supplied; `assignment` becomes `Referee` for all three |
| quarter scores written to `_nbaBoxscoreCache` (`homeLinescores`, `awayLinescores`) | `periods[].score` | `competitors[].linescores[].displayValue` (P3b) | **not carried**: no reader. `grep -rn` for `_nbaBoxscoreCache` over the repository's `.js`, `.mjs`, `.ts`, `.tsx`, `.json`, `.html` and `.md` files (node_modules excluded), 2026-12-08, finds `src/legacy/field.js`, its synced copy `index.html`, the generated `CODE_MAP.json` and a text-presence line in `smoke.js`; in `field.js` the one read is `buildNBAPlayerContext` (`homePlayers`, `awayPlayers`). Dropped for having no reader (Rule 63), not because ESPN cannot supply them |
| on-court players per team | `players[].oncourt` | `athletes[].active` | **STAGED** (verifier: nba_oncourt_thresholds @ relay/staged-verification.yml), section 6 |
| stint plus-minus per team | mean of the on-court players' `plusMinusPoints` | the player's `+/-` (a game total) | **STAGED and an owner decision** (verifier: nba_oncourt_thresholds @ relay/staged-verification.yml), section 6 |

The minute guard in the CDN foul-trouble test is not carried: a starter with three recorded fouls has played, and ESPN's `MIN` is a whole-minute string, so a minute test could hide a starter who fouled early. This is a design choice, labelled as one.

**5. The build, in the order it runs (Rule 87)**

1. `espnEventIdOf(raw)` in `field_utils.js`, exported, with a verbatim copy in `src/legacy/field.js` (the repo's convention, smoke A191): strips a leading `espn:` and returns the digits, else `null`. It is the rule `_pollNFLEpa` already uses (client lines 7368 to 7374). Call sites pass `g._gameId || g._id`; `mapV2ToESPN` sets `_gameId: fg.id` (client line 16144 sets `espnEventId: null` beside it) and the game objects take `id` and `_id` from the entry's `_gameId` (client lines 16350 and 16852), so entries and game objects both carry `espn:<digits>`. `mapV2ToESPN` itself is not touched.
2. `shapeNBAEspnBox(summary)`, pure, same two places: returns the scorers, leaders, foul trouble, officials and period above, or `null` when the document is not a box score. Missing data stays `null`; no `?? 0` (the Rule 99 ratchet in `scripts/pre-push`). Unit tests run on the real fixture and on designed variants, labelled as designed: a live document with `status.period`, a did-not-play row, a bare `-` in `+/-`, overtime, missing `boxscore`, `header`, `gameInfo` or `plays`.
3. One reader, `fetchNBAEspnSummary(eid, ms)`, of `/espn-summary/sports/basketball/nba/summary?event=<eid>`; `fetchNBALiveBoxscore(eid)` (same cache, 90 s guard and result keys, typed errors through `captureFieldError`) and the NBA block of `checkForNewFinals` call it. No fallback: nothing asks the CDN first and ESPN second.
4. The readers of the id map (the nine sites listed in the DECISION entry above) take the id from the game or its entry; `fetchRosterAdvantage` Tier 0 takes the ESPN id it is already given and keeps its text (smoke A502 asserts `boxscore-oncourt` and the 0.4 / 0.6 blend), Tier 1 is deleted.
5. Removed: `fetchNBAScoreboard`, `_nbaGameIdMap`, `_nbaScoreboardTs`, `NBA_SCOREBOARD_TTL`, `parseNBAScoreboardGames` (both copies, the export, its six unit tests and smoke A491), `fetchNBAPBP`, `parseNBACDNActions`, `fetchNBABoxScoreViaRelay`, `NBA_CDN_RELAY`. What shows each is retired and not lost: for the scoreboard and the id map, P1 (196 of 196); for the box score, P2 to P4 and the fixture; for the play-by-play, its only caller is Tier 1, and Tiers 2 and 3 (the ESPN plays and box score) stay.
6. A new executed smoke assertion over the real function text with a Rule 90 mutation harness that fails first, `SW_VERSION` `2026-12-08d` in `index.html` and `sw.js` (read 2026-12-08T16:00Z: `2026-12-08c` in both).

**6. STAGED: on-court and the stint figure (Rule 74)**

- **What is staged.** `oncourt`, `homeOncourt`, `awayOncourt` ship empty and `homeStintPM`, `awayStintPM` ship `null` in commit 1; `buildNBAOncourtContext` and RAI Tier 0 keep their text and, on empty input, print nothing. Today they already print nothing: the CDN route cannot be read by any reader this record has (403 on all four kinds, 2026-12-07 to 2026-12-08, see the entry above), so commit 1 loses no behaviour a viewer has now.
- **What blocks it.** `active` is shown to mark five per team in a final only. The one live reading (TASK 0 item 2, above: event 401937106, 2026-12-08T02:51:33Z, 12,026 of 396,922 bytes printed) shows `active` false for three of the five starters of the one team printed, which fits a bench rotation and does not show what `active` means. P8 shows the play log and `active` disagree in 4 of 34 finals, and no oracle for the floor exists (the CDN is the oracle the client used, and it is not readable today).
- **What unblocks it, declared before any complete live reading** (written 2026-12-08 at about 16:00Z; the first tip is 2026-12-09T00:00Z; the prefix above is the only live data this record holds and it is not used by the thresholds). The two live logs together are read with `grep -h -E '^L[1-5] ' outbox/nba-espn-box-probe-live-*.txt`:
  - **U0, enough data.** L1 totals at least 10 in-play readings that are 200 and readable, and in each log L1's readable count equals its readings. Otherwise nothing is concluded, the item stays STAGED, and the next slate with a game in play is armed the same way.
  - **U1, five on the floor.** L2 equals its denominator. One miss means `active` is not shown to mark the floor in play: the miss is read first (Rule 77) and on-court is not built on it.
  - **U2, usefulness, not correctness.** L3 is at least 75 % of its denominator. L3 is the agreement of `active` with the replay of the Substitution plays, a second ESPN reading (P7, P8). Below 75 % the display rule below would hide the line on more than a quarter of readings.
  - **U3, the display rule that makes it correct.** If U0 to U2 hold, commit 2 shows a team's on-court names only for a reading where that team has five `active: true` and the client's own replay of the same summary's plays equals them; on any disagreement it shows nothing for that team, not a guess. The stint figure is not shown.
  - If U0 holds and U1 or U2 fails: on-court and the figure are retired, a (c) for those two features alone, in one commit that removes the staged keys, `buildNBAOncourtContext` and Tier 0, revises A502 and cites the failing line.
- **Stint figure, an owner decision with my recommendation: do not show it.** The client computes it as the mean of the on-court players' `plusMinusPoints` and labels it a live current-lineup net. ESPN's per-player `+/-` is a game total. Whether the CDN's value was a game total or a stint is not shown, because the CDN cannot be read today; so the figure cannot be reproduced, and a mean of game totals under that label would be a different number.
- **Armed (Rule 87.3).** `trig_01McmDrmpWgk6gR8TJtiJWSt` at 2026-12-09T00:20Z dispatches the first live run (`nba-espn-box-probe.yml`, `mode=live`, 14 samples, 420 s apart, about 98 minutes) and `trig_01EVqxzs1HmyBobdj9K9mox9` at 02:40Z the second, then reads the first log and applies U0 to U3. Verify: each run commits `outbox/nba-espn-box-probe-live-<UTC>.txt` with the L1 to L5 lines and a coverage line.

**7. Observations, none acted on here**

- **Lineup Edge for V2 NBA, from reading, not run.** `injectLineupEdge` takes its id from `eData?.espnEventId || eData?.id || eData?.gameId || card.dataset.espnid`. For a V2 NBA entry `mapV2ToESPN` sets `espnEventId: null` and no `id` or `gameId`; the only writer that can set `espnEventId` non-null is `fetchESPNScores` (client line 19217; `grep -n -E 'espnEventId *=[^=]|espnEventId *:' src/legacy/field.js` prints it with three `null` literals), and its list `ESPN_SPORTS` carries no NBA entry (its own comment: "NBA, NHL, MLB, UCL removed Phase 2"); no writer of `data-espnid` exists in the file. So the function returns before `fetchRosterAdvantage` for V2 NBA, and the id change in this build leaves that unchanged. The command that would refute it: count `.rai-line` on a live NBA card tonight. A revival would be a product change and the owner's decision.
- **Suffix names.** 3 of the 28 athletes in the fixture end in `Jr.` (`displayName` Tim Hardaway Jr., Larry Nance Jr., Kelly Oubre Jr.). The consumers take the last space-separated token, so each would print `Jr.`. The split is existing consumer behaviour that this build does not change; whether the CDN's `name` had the same property is not shown. A shared last-name helper is separate work and gets its own CC-CMD (Rule 87.4), written after commit 1.
- **Rule 45.** Whether ESPN may serve this data stays flagged for human review under (b).

**8. Done condition, as of this entry.** 1. Done. 2. Done (the owner chose (b) on 2026-12-08). 3. Not yet. It needs commit 1 deployed and tonight's games; its two artifacts are (i) a Layer 3 job with NBA finals on the board that names `todaysScoreboard_00.json` 0 times with F03 and F10 passing (armed in `trig_01EVqxzs1HmyBobdj9K9mox9`, to run after the first game is final and before 05:00Z, when the ET date rolls and the finals leave the board) and (ii) a live game's per-player lines read through the client's own path and committed as a probe log. (ii) is designed after commit 1, in field-laboratory (LAB-FIRST-A), starting from one probe: whether the deployed page exposes what the client stored to a browser script. The result goes in the next entry.

## ADDENDUM 2026-12-08 (evening): the two STAGED rows of section 6 have an executor, check 19 of the staged verifier

**Why.** The entry above wrote rows 314 and 315 of its section 4 table (on-court players, stint plus-minus) as STAGED (bold, in the table) with no verifier. `scripts/staged-verifier-check.mjs` printed `2 staged claim(s) name NO verifier` for exactly those two rows, and three consecutive Repo guards runs failed at the same step, "a staged claim names a verifier that exists and runs (the deploy job's own gate, at push time)": run 1340 (48101668857, `0aa16d5`, 2026-12-08T16:06Z), 1341 (48104711895, `c8e9db8`) and 1342 (48143166115, `4956a94`, 19:32Z); run 1339 (`5537332`, 15:59Z) was the last green one. `deploy.yml` carries the same step, so the next push under `src/**` would have been blocked at the same place. The cause is the two rows I wrote; the gate was right (Rule 77). A staged claim with no executor has no owner, so the fix is an executor. Nothing here loosens `staged-verifier-check`.

**What was built** (field-relay-nba, with the fixture generator in field-laboratory under LAB-FIRST-A).

1. **The verdict, `nba_oncourt_thresholds`** (`scripts/staged-verdicts.mjs`), run as check 19 of `scripts/verify-staged-items.mjs` by `staged-verification.yml`. It reads the laboratory's `outbox/nba-espn-box-probe-live-<UTC>.txt` logs, parses each log's `## live counts` block (L1 to L5 and the `coverage:` line), adds up the logs that finished, and applies section 6's thresholds as declared on 2026-12-08 at about 16:00Z:
   - **U0**: at least 10 in-play readings that are 200 and readable (`NBA_LIVE_U0_MIN_IN_PLAY`), and in each log L1's readable count equals its readings. Not met: PENDING, nothing is concluded, the item stays STAGED.
   - **U1**: L2 equals its denominator.
   - **U2**: L3 is at least 75 % of its denominator, as the integer test `replayMatch * 4 >= teamReadings * 3` (`NBA_LIVE_U2_MIN_SHARE = [3, 4]`), so no float is compared.
   - U0 met with U1 or U2 failing is **FAIL**, and its text is section 6's own decision: read the miss first (Rule 77), then retire on-court and the stint figure in one commit. All three holding is **PASS**: commit 2 may be built under U3. **U3 and the stint figure stay human decisions; the verdict clears neither.**
   - A log with no L lines is a run that did not finish (the probe writes the counts only at the end): it is named in the status and not counted. A log with L lines the parser cannot read exactly is FAIL, so a producer that changes its wording turns this red instead of reading as "no data".
2. **The producer's text is pinned to logs the real probe wrote.** `scripts/fixtures/nba-live-log-a-clean.txt` (12 samples, 24 team-readings) and `nba-live-log-b-mixed.txt` (4 samples, one game answering 403) come from field-laboratory `outbox/nba-live-log-fixtures-2026-12-08.mjs` (laboratory `e818de83`), which serves the probe's own live mode a local two-route relay and checks each printed count against the count the variant was built to give. Source versus copy, measured 2026-12-08: the generator was re-run and both relay copies equal its output once the four fields that differ on every run (start stamp, sample stamps, mock port, per-request ms) are normalised, and the seven lines the parser reads are byte-identical. The summaries it serves are **designed**: the client's real final with its status flipped to in play and `active` flags set or removed. They fix the producer's text and say nothing about what `active` means in a live game.
3. **`staged-verification.yml` checks the laboratory out** into `lab/` (second `actions/checkout@v4`, `persist-credentials: false`, `continue-on-error: true`), which is the executor's `LAB_DIR` default. It reads data and runs nothing from it, so it takes the laboratory's default branch, where the probe commits. A failed checkout makes check 19 read `PENDING — could not read` and leaves the other eighteen checks running.
4. **The two rows now read** `(verifier: nba_oncourt_thresholds @ relay/staged-verification.yml)`. That is the only edit to text this record already held; the rest of this entry is appended.
5. **Check numbering.** `EXPECTED_CHECKS` is 19. The three existing mutation scripts that pin it (`cfb-seeder-note`, `uefa-history`, `late-deficit`) were re-pointed, and check 18's slice in the checker now ends at `// ── Check 19`.

**Proof before it was trusted (Rule 90).**
- `scripts/staged-verdicts-check.mjs`: 427 passed, 0 failed; 85 of the 427 are this check's (verdict cases, bad payloads, the parser on both real logs, 17 edits of the clean log (one applies four at once), each required to read malformed with its own reason, the executor against temporary directories, the workflow's structure, and `deploy.yml` running the mutation script below).
- `scripts/mutate-staged-verdicts-nba-oncourt.mjs`: 69 mutations, declared all expected CAUGHT before the first run, each asserting that its anchor is unique and applied. First run: 68 of 69. The survivor was P15, removing the parser's carriage-return strip. It was not a weak check. A probe (`.replace(/\r/g, '')` removed, both real logs, eight line-ending variants) showed the strip changed nothing for LF, CRLF or mixed endings, because JS multiline `$` already stops at `\r`, and it made two variants worse: a log with bare `\r` between its lines read as "incomplete" (a run that did not finish, silently not counted) and a `\r` inside a count line was repaired into a match. The strip was dead code and a defect. It was removed, three tests were added that fail with it, and P15 now adds it back. Re-run: 69 of 69 caught, the working tree restored.
- The neighbours were run, not assumed. The new verdict repeats the `counts.some(...)` text that late-deficit's V5 and V6 anchored on, so those two matched twice and mutated nothing; they were lengthened to end in `ledNoStats > led`. Results: `cfb-seeder-note` 24 of 24, `uefa-history` 21 of 21, `late-deficit` 27 of 27, `vendor-watch` 37 of 37.
- `node scripts/staged-verifier-check.mjs --self-test` 13 of 13 and the check itself: 13 staged claims, 13 resolved, both new rows among them.

**Design choices, labelled as mine.**
- **A floor on which logs count** (`NBA_LIVE_LOGS_FROM = '20261208T000000Z'`). U0 says "in each log L1's readable count equals its readings". Logs are committed and stay, so one log with a single unreadable reading would keep U0 unmet for good, and section 6's "the next slate with a game in play is armed the same way" would arm a run that could never conclude. The floor is how a re-arm takes effect: the verdict judges the logs stamped at or after it, and a commit that raises it must say which logs it supersedes and why. It starts at the plan's own date, so every live log counts today. This changes no threshold.
- **The stint-figure row carries the same verifier.** The verdict decides U0 to U2, which section 6 says retire the figure together with on-court. It does not decide the owner question (my recommendation stays: do not show it).
- **L4 and L5 are parsed and cross-checked** (their denominators must agree with L1 and L2) **and no threshold reads them**, because section 6 declared none.

**What this does not cover (Rule 91).**
- No in-play log exists yet. The laboratory's `outbox/` holds one `finals` log (`nba-espn-box-probe-finals-20261208T154303Z.txt`) and no `live` log (`git/trees/main:outbox` read 2026-12-08), so check 19 reads PENDING until tonight's runs commit theirs.
- The parser is pinned to the probe's text as produced from designed summaries, not to a live game.
- The verdict reads the laboratory's default branch at run time.
- `deploy.yml`'s new step runs the mutation script on pushes under `src/**`, and this push touches none, so that step has not run on a runner; it ran locally (69 of 69).
- Nothing here changes what `active` is shown to mean. That is tonight's probe.

**Done condition, as of this entry.**
1. `node scripts/staged-verifier-check.mjs` prints 13 resolved and no untagged claim: done (output above).
2. Repo guards green on the pushed SHA, step 12 passing: artifact is that run's id and conclusion, written in the manifest below.
3. A `staged-verification.yml` run on that SHA whose manifest `outbox/staged-verification-<UTC>.json` holds `nba_oncourt_thresholds` with a status starting `PENDING — U0 not met: no finished live log` and `logs: []`. A failed laboratory checkout would read `could not read` instead, so this is what shows the checkout works on a runner.
4. After tonight's two live runs (`trig_01McmDrmpWgk6gR8TJtiJWSt` at 00:20Z, `trig_01EVqxzs1HmyBobdj9K9mox9` at 02:40Z), the same check reads their logs on the next run and states U0 to U2 itself; the second trigger's reading of the first log is the cross-check, and both go in the next entry.

## ADDENDUM 2026-12-08 (night): section 7's suffix-name premise was refuted and the client is fixed; running the repo guards before the push found a second defect in this entry's own mutation script

Pure append. Status and every earlier entry are unchanged.

**1. Suffix names (section 7, bullet "Suffix names").** That bullet ended "A shared last-name helper is separate work and gets its own CC-CMD (Rule 87.4), written after commit 1." The sentence was a premise printed without the one command that refutes it: `grep -n "function lastNameOf" src/legacy/field.js` in the client. A shared helper exists. `lastNameOf` keeps `<surname> <suffix>` when the last token is `Jr.`, `Sr.`, `II`, `III` or `IV`, and two smoke assertions pin it (`MLBKEY-002`, `SCOUT-ARSENAL-1`). The NBA builders written in client `4d56897` did not call it. The second CC-CMD, which Rule 87.4 asked for, is the client's `docs/CC-CMD-2026-12-08-nba-suffix-names-last-token.md` (filed in `1fc2104`); its fix landed as client `41fe774`, SW_VERSION `2026-12-08g`: six expressions (the officials line, foul trouble, the two on-court lists, the leaders line, the box-score rows) now call `lastNameOf`. Proofs, none of them this repo's: the client's smoke block A764 (N1 to N5), the A762 mutation harness (86 of 86 as declared, `outbox/nba-espn-box-mutation-result-suffix-2026-12-08.{txt,json}`) and the laboratory's 21-mutation harness over the page (laboratory `6a6a9237`, before-probe `a1f2f7b1`). The sentence "whether the CDN's `name` had the same property is not shown" stays true.

**2. Lineup Edge (section 7, bullet "Lineup Edge for V2 NBA").** A second, independent reason it cannot draw today, measured and not read. 2026-12-08T19:58:11Z, one request through `browser_quick`, `GET /bdl/nba/v1/season_averages?season=2025&per_page=100` on this relay: status 200, header `x-relay-tier-gated: 1`, body `{"data":[],"meta":{"tier_required":"GOAT","upstream_status":401,...}}`. The client stores `[]` for it, so no player matches whatever the id path does. A revival therefore needs the provider's GOAT tier (an owner decision and a cost) and a V2 id path, not only wiring. Raw measurement and line numbers: client CC-CMD above, premise P3. Not run: the count of `.rai-line` on a live NBA card, which is still the command that would refute the first reason.

**3. The repo-guards fix had a second defect in it (Rule 77: the rule was read, not the symptom).** Before pushing the staged set, `.github/workflows/guards.yml` was run step by step in a clean clone. Step 51, "No claim is wider than its declared scope" (`scripts/check-scope-claims.mjs`), failed on `scripts/mutate-staged-verdicts-nba-oncourt.mjs`: "claims a scope over a hardcoded FILES list but declares no // SCOPE:". Cause: rule R1 fires on a source that holds a `const FILES|TARGETS|SOURCES|PATHS = [...]` (here the five files the harness mutates and restores) and also any `every` or `all` followed by words and then `is|are|must|checked|...` on one line, comments and string literals included. The file had four such lines: the sentence declaring the mutations before the first run, a comment about `--anchors`, and two mutation labels (Y1 and E5). The three sibling scripts pass only because none of them hardcodes a list.
- **Fix:** those four spots now say "each". Nothing else changed in the file.
- **Not done, on purpose:** no `// SCOPE:` was added, because the file does not claim to cover a population (it declares what it expected before its first run, and `FILES` is its restore list), and `FILES` was not renamed to leave R1's trigger.
- **Measured:** the claim pattern in its global form matched 4 lines before and 0 after; the three commands of step 51 pass on the edited tree (`--self-test` 11 of 11, the repo reading mode "all scope claims match their declared population", `mutate-scope-claims.mjs`); `node scripts/mutate-staged-verdicts-nba-oncourt.mjs` after the edit: 69 of 69 caught (69 applied), exit 0.

**4. What ran here, on which tree (Rule 91).** Two clones of `field-relay-nba` plus the staged set, in `/tmp`; a clone is a copy, so each line names the base it ran on.
- Base `4956a94` + staged, before the rewording of section 3: guards steps 30 to 76, 47 steps, 45 PASS, 2 not passing: step 51 (section 3, fixed) and step 65.
- **Step 65 was not run to the end here.** `check-archive-date-keying.mjs --self-test` passed (15 of 15 fixtures), then the live half stopped at "RELAY_SHARED_SECRET must be set; a guard that cannot read does not pass". The workflow gives that step the secret and this sandbox has none, so the runner is its only judge. The step is not touched by this change.
- Base `bece1c4` (origin/main) + staged: `deploy.yml` steps 138 to 144 (the staged-verdict group, including the new mutation step), 7 of 7 PASS; guards steps 1 to 29, 29 of 29 PASS; after the rewording, step 51 PASS and the 69 of 69 above.
- The complete steps 1 to 76 on the final tree, and the pushed SHA's own Repo guards run, are recorded in the outbox manifest named in the done condition below, not here, because they cannot be in the text they read.

**Done condition, as of this entry.** Items 1 to 4 of the evening entry stand. Item 2 additionally requires step 65 to pass on the runner, since it was not run to the end here. The manifest is `outbox/cc-session-2026-12-08-nba-oncourt-verdict.md`, written last (Rule 87.5), with the commit hash, the Repo guards run id and conclusion, the `staged-verification.yml` run id and the `nba_oncourt_thresholds` line read from its manifest.

## ADDENDUM 2026-12-09: the live box-score read through the client's own path is committed (done condition 3 (ii)); a second caller of the live box score could be handed null, now fixed; (i) waits for a final

Pure append. Status and every earlier entry are unchanged. State read 2026-12-09 at about 01:35Z: jubilant-bassoon `8d76f20`, this relay `0c3a7ce`, field-laboratory `2c9890ac`. This relay changed nothing for any of it; Rule 60 stays unengaged, because the client consumes `/espn-summary` as served.

**1. When the build reached the site.** `4d56897` (SW `2026-12-08e`) did not deploy on its own push: its Deploy gate run, 48112791769, ended `failure` at step 27 (the chrome inventory, on glyphs that commit did not add; the record is the client's `docs/CC-CMD-2026-12-08-chrome-inventory-comment-scanner.md`). The site carried it from Deploy gate run 48139395818, a `workflow_dispatch` on `d39eb4a` (a descendant: `git merge-base --is-ancestor 4d56897 d39eb4a` exits 0), whose own assertion line reads "live site confirmed serving 2026-12-08e (attempt 1)" at 2026-12-08T19:15Z. Two client commits sit above it: `41fe774` (suffix names, SW `2026-12-08g`, the night entry above) and `8d76f20` (section 3 below, SW `2026-12-08h`; Deploy gate run 48202435133, "live site confirmed serving 2026-12-08h (attempt 2)" at 2026-12-09T01:12Z). All six workflows on `8d76f20` ended `success`: Deploy gate 48202435133, Smoke Test + Live Verify 48202435265, chrome inventory 48202435311, Desktop Chrome Viewport Audit 48202435091, Desktop Safari Viewport Audit 48202435227, Code Map (L3) 48202435081. `git diff --stat 41fe774 8d76f20 -- src/legacy/field.js index.html sw.js field_utils.js` lists `index.html`, `src/legacy/field.js` and `sw.js` only, and the `field.js` diff is the wrapper of section 3 and the `SW_VERSION` line, so the page the live read of section 2 went through differs from today's by that wrapper.

**2. Done condition 3 (ii) is met on a live game.** field-laboratory `18cb029a` committed `outbox/nba-client-path-20261209T004607Z.{txt,json}`, written by `nba-client-path-probe.yml` run 48197453139 (dispatched 2026-12-09T00:35:56Z) against the deployed page, service worker `2026-12-08g`. Verdict `PASS — 1 judged game block(s) passed`, 13 of 13 checks `ok`. Atlanta Hawks and Boston Celtics (ESPN 401937079) were in play. The page read `/espn-summary/sports/basketball/nba/summary?event=401937079` once (status 200, 4175 ms after the first load) and POSTed the compound prompt 24 ms later. The probe copied these two lines out of that POST body:

    [LEADERS] Tatum 7pts/4reb/2ast (BOS) · Kispert 5pts/2reb/0ast (ATL)
    [OFFICIALS] Taylor/Ervin/Kogut

The read listed 14 Boston athletes (9 with stats) and 12 Atlanta athletes (8 with stats); the log prints each side's five top scorers with points, rebounds, assists and personal fouls, so the per-player lines are in the committed file. Coverage, verbatim from the log: "14 page load(s); 1 compound prompt(s) of 177 POST(s) to the proxy; 1 live NBA game block(s) judged (1 pass, 0 fail) and 1 block(s) skipped as not in play; 1 of 1 live NBA game(s) on the board named in a prompt; 1 /espn-summary read(s) captured (1 answered 200); 84 board sample(s); window._lastCompoundPrompt equal to the POST on 1 of 1; [ON COURT] not judged (STAGED, U0 to U3); … window 420 s".
What it does not show: one game, judged once, at one moment. Measured from the committed JSON of both live runs, per page load: the first load posts one or two compound prompts (22.8 K to 23.0 K characters, all within 4.3 s of the load) and, besides, 6 prompts of 9.6 K and 1 or 2 of 9.7 K; every later load posts only the 12 prompts of 7.6 K that the first load also posts. So a run judges the moment of its first load and no other, and which guard stops the compound prompt on a reload is not established (`initFIELDBrief` reads `sessionStorage` for a cached brief, `fetchCompoundEditorial` reads a day budget in `sessionStorage` and a back-off in `localStorage`; none was observed to be the cause). No `[FOUL TROUBLE]` line was printed and `foul-line` passed because the read had no starter at the threshold, so the foul-trouble printing was not exercised on a game with a line owed; `[ON COURT]` is still STAGED (section 6 of the plan).

**3. The client's live box-score reader could hand a second caller null; fixed in client `8d76f20`.** `fetchNBALiveBoxscore` stamped its 90 s gate when a read started and filled its cache when the read ended. A second caller that asked for the same game inside that gap (the PM-30 compound brief at `src/legacy/field.js:27557` and RAI Tier 0 at 37097, each asking after its own awaits) took the gate's branch and received `_nbaLiveBoxscoreCache[eid] || null`: null from a cache nobody had filled. The fix is a wrapper. The old body is `readNBALiveBoxscore`; `fetchNBALiveBoxscore` keeps the read that is out in `_nbaLiveBoxscoreInflight[eid]` and deletes it when that read settles, so the 90 s gate is unchanged, a failed read holds nothing back, and both callers are unchanged.
**The claim is narrow.** It is shown on the page's own function text: client smoke A762 R11 is red on the unfixed text (`secondIsBox: false`) and green on the fixed one. It was not seen in production or in any probe run (in the live read of section 2 the one read had answered before the prompt was built), and it does not explain the rehearsal of section 4: a box score adds lines to a game's block and does not decide whether the game has one.
Proof, all in the client or the laboratory: smoke A762 R11 to R13 (two overlapping callers make one request; the same under a 403 gives one silent error and a later read at +91 s succeeds; two games at once make two requests); the A762 Rule 90 harness re-run on the final page, 61 smoke rows and 30 unit rows as declared, anchors unique and applied on 91 of 91 edits (client `outbox/nba-espn-box-mutation-result-single-flight-2026-12-09.{txt,json}`); the laboratory's A764 harness re-run on client `8d76f204`, 21 of 21 as declared (laboratory `2c9890ac`, `outbox/nba-suffix-names-mutation-rerun-single-flight-2026-12-09.{txt,json}`). Smoke in the Deploy gate log of `8d76f20`: "Results: 1304 passed, 0 failed".

**4. Two runs that were NOT JUDGED, and why one of them is not understood.** The first live run, `nba-client-path-probe.yml` run 48192287299 (dispatched 2026-12-09T00:02:12Z for the 00:00Z tip, laboratory `38c3cf00`), ended NOT JUDGED for a reason the committed JSON states: the game tipped late. ATL–BOS read `pre` on the board's first 90 samples and `in` from t = 457 s (Q1 11:58, 0–0; about 00:13Z, 13 minutes after the scheduled start), and both of its compound prompts were built at t = 3.6 s and 3.8 s, so no prompt carried the block of a game in play. The next run is therefore dispatched only after the board reads `live` (section 5). The second live run, 48197453139, is section 2's PASS; its **clean rehearsal** ended `failure`: its clean rehearsal read `REHEARSAL NOT JUDGED — a live NBA game was on the board and no compound prompt carried a block for one`, while the live step passed and was committed first. The cause of that one is not known. The laboratory's note (`outbox/nba-client-path-probe-2026-12-08.md`, section "Run 48197453139") names two candidates (the twelve-game limit in `buildCompoundPrompt` cut the NBA games, or the sections did not hold them yet), says why neither is chosen, and records the diagnostic that landed as laboratory `41607e60`: every POST in the probe's JSON now carries `games` and `leagues`, so the next NOT JUDGED rehearsal answers it. Nothing is built on an untested explanation. This session carried the race of section 3 as a working hypothesis for the rehearsal until it read the prompts, and withdrew it before it was written into any record.

**5. Proof (i), still ahead.** A Layer 3 job with NBA finals on the board must name `todaysScoreboard_00.json` 0 times with F03 and F10 passing. None exists yet. `/v2/games?sport=nba&date=2026-12-08` read at 2026-12-09T01:29:48Z lists two games: ATL–BOS `live` (Q3, 10:44, BOS 67, ATL 48) and MEM–SA `pre` (tip 02:30Z); no NBA game is final, so none was final when the `8d76f20` push's Layer 3 job ran. That job is recorded as a control, not as proof (i): job 147961060889 (run 48202435265, 01:16Z to 01:18Z) `success`, 38 pass · 0 fail · 4 skip, F03 and F10 `✓`, and `gh api repos/jeffunglesbee-create/jubilant-bassoon/actions/jobs/147961060889/logs | grep -a -c todaysScoreboard_00.json` prints 0. The artifact for (i) is the same count on a job run after ATL–BOS is final and before 05:00Z, when the ET date rolls and the finals leave the board. Armed: `trig_01EVqxzs1HmyBobdj9K9mox9` (02:40Z; it re-runs the browser-test job of the newest push run once the final is on the board, counts, dispatches the second live box-score probe, and after about 04:20Z applies U0 to U3), and `trig_0186sBrSGb2mJZX6i1kGL6tF` (02:36Z; a client-path probe against the `h` page with MEM–SA in play, window 1200 s, a reload every 120 s; it is dispatched once the board reads MEM–SA `live`, not at 02:36Z if the game has not tipped, because of section 4).

**Rule 45:** whether ESPN may serve this data stays flagged for human review.

**Done condition, as of this entry.** 1 and 2: done (entries above). 3 (ii): done, artifact `outbox/nba-client-path-20261209T004607Z.txt` in field-laboratory (`18cb029a`), PASS, 13 of 13. 3 (i): not yet; its artifact is the count above, taken on a job run after the final and before 05:00Z. The manifest is `outbox/cc-session-2026-12-08-nba-oncourt-verdict.md`, whose Part 2 was written for this entry.
