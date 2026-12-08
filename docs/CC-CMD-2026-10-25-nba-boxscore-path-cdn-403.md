# Claude Code Command — the client's NBA box-score and play-by-play paths read the CDN route that answers 403

**Date:** 2026-10-25
**Repo:** field-relay-nba (consumer in jubilant-bassoon)
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** A (a data path that is silently empty)
**Confidence gate:** >= 95 before any commit
**Status:** FILED, not dispatched. The direction is the owner's: the options
below differ in which repo serves the box score, and no build starts until one
is chosen.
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
