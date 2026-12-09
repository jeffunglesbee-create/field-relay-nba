# ADR-006: stats.nba.com `/leaguedashplayerstats` through the relay's proxy, as the source of the Lineup Edge player rating, 2026-12-09 (STATUS: the owner's reply is recorded; the scope and conditions are Claude's wording and the owner has not confirmed them)

**Status:** **RECORDED, AWAITING THE OWNER'S CONFIRMATION OF SCOPE.** The owner's message of 2026-12-09, queued at 02:49:06Z by the session log's timestamp, opens with the words "NBA stats, accept the risk." (the whole message is quoted under HOW IT WAS REACHED). This record reads those words as the Rule 45.3(b) accept-the-risk reply for the one endpoint path below, and records two things about that reading: the reply names no endpoint, and the terms clauses (iii) to (vii) of section 9 were read after it, so they were not in front of the owner when it was sent. **Until the owner confirms, the scope is exactly what is deployed and nothing wider.** The scope limits and the re-evaluation triggers below are Claude's wording and rest on no delegation.
**Decision class:** Source-clearance gate per Rule 45.3 (`jubilant-bassoon/STANDARDS.md` Rule 45, LEGAL-GATE-A). Not a legal opinion; Claude is not a lawyer and makes no legal assessment.
**Supersedes:** nothing. It extends ADR-003 (Drive `1XUPoayJUTh2Ki_DYXgw8uOAYZoGtpDt2c7510vGq64w`, 2026-06-01) by one path, and does not edit it. It does not supply the missing record for the four paths added on 2026-06-10.
**Recorded by:** Claude (an AI assistant), in the same commit as the allow-list change and before that change deploys. ADR-004 and ADR-005 were written after their sources were in use; this one is not.
**Template:** ADR-003, ADR-004 (`outbox/ADR-004-aflapi-afl-com-au-source-acceptance-2026-11-27.md`) and ADR-005 (`outbox/ADR-005-espn-unofficial-api-tolerance-2026-12-05.md`). **Number:** ADR-006 is the next free one: no match in field-relay-nba, field-laboratory, jubilant-bassoon or field-playground other than this change's own files, and none in Drive (`fullText contains 'ADR-006'`, empty result), searched 2026-12-09.

## DECISION

The relay's `/nba-stats` proxy serves one more path, `/leaguedashplayerstats` (`NBA_STATS_ALLOWED_PATHS` in `src/index.js`), with a cache lifetime of 21600 seconds (`NBA_STATS_TTL_BY_PATH`) in place of the proxy's 900, for one consumer: the client's Lineup Edge (jubilant-bassoon `docs/CC-CMD-2026-12-09-lineup-edge-quality-signal.md`), which replaces `fetchBDLSeasonAverages` as its source of each player's season plus-minus. BDL's `season_averages` answered HTTP 200 with 0 rows today for `season=2025` and `season=2026`, so Lineup Edge draws nothing on any NBA card at present (lab run 48217416952).

The relay stores nothing beyond `relayFetch`'s cache. The client will keep a trimmed name-to-plus-minus map in the browser and show "NBA.com" wherever it shows the rating; both are in the client CC-CMD and neither is built yet.

**Narrower than the note that proposed it.** The owner's note (quoted below) proposed a nightly job writing the data to R2, and the 5-man `leaguedashlineups` endpoint. This record covers neither. R2 persistence is named in ADR-003's scope limits as not covered, and a runner cannot reach stats.nba.com today (6 of 6 timeouts), so the note's job would not have run. `leaguedashlineups` has no consumer. The owner has not been asked about this narrowing; it is the first question under OPEN.

**Taking it off (ADR-003's default response to a trigger is a fast flip to disabled):** delete the `'/leaguedashplayerstats'` entry from `NBA_STATS_ALLOWED_PATHS` and its entry from `NBA_STATS_TTL_BY_PATH`. `scripts/check-nba-stats-scope.mjs` guards widening and not removal, so that deploys with it green (`scripts/mutate-nba-stats-scope.mjs`, equivalents E4 to E7).

## HOW IT WAS REACHED

- **The owner's note (2026-12-09, queued at 02:25:59Z; it began "Status check please" and the rest is a pasted suggestion; excerpts, verbatim):** "Run a daily GitHub Action (e.g. nba_api LeagueDashPlayerStats or hoopR via SportsDataverse) that writes nba/{season}/player_ratings.json to FIELD_DATA (R2)." / "In that same nightly GitHub Action, pull LeagueDashLineups (group_quantity=5) into R2 alongside individual NET_RATING / PLUS_MINUS as the fallback for unseen 5-man units." / "stats.nba.com/stats—which you already have wired and proven 200 from your relay Worker in nba-clutch-r2.js (and already proxied at /nba-stats/*, which jubilant-bassoon calls for leagueLeaders)." / "/stats/leaguedashplayerstats (MeasureType=Base or Advanced)" / "/stats/leaguedashlineups (GroupQuantity=5, MeasureType=Advanced)".
- **The owner's reply (verbatim, the whole message, queued 2026-12-09 02:49:06Z):** "NBA stats, accept the risk.\n\nWhat else needs to be completed and how long will it take?" The second sentence is a question about the remaining work and is not part of the decision.
- **What the session had put to the owner before the reply:** nothing about Rule 45 for these endpoints. The session's only chat messages between the note and the reply that mention Lineup Edge are three one-sentence status lines, none of which names Rule 45 (session transcript read 2026-12-09). The reply was not an answer to a question Claude had asked. This record does not know what the owner saw in the session's tool feed.
- **Reading recorded here (Claude's, not the owner's):** "NBA stats" is the stats.nba.com player-level endpoints the note names; "accept the risk" is a Rule 45.3(b) accept-the-risk decision of the kind ADR-003 records for `/leagueLeaders` ("A1"). The reply names neither `leaguedashplayerstats` nor `leaguedashlineups`, and says nothing about R2.
- **What was read after the reply:** ADR-003 in Drive (2026-12-09); the NBA terms, section 9 (below, 2026-12-09); the precedents record (`outbox/precedents-source-clearance-2026-11-26.md`); the relay's code. **Not in front of the owner when the reply was sent, as far as the session log shows:** the text of clauses (iii) to (vii); ADR-003's two limits that the note's design crosses (database storage beyond the relay's per-request cache; other endpoints); the reach measurements below.
- **Rule 45.3 as ADR-003 reads it:** (a) terms read and quoted with a date, (b) an informed accept-the-risk decision recorded. (a) is met below, after the reply. Whether (b) is met depends on the owner's answer to OPEN 1, which is why this record is not marked accepted.

## TERMS LANGUAGE (verbatim, read 2026-12-09)

**Source:** `https://www.nba.com/termsofuse`, the live page, fetched with a web-fetch tool on 2026-12-09 (characters 0 to 39,585 of the page, which hold the table of contents and sections 1 to 12; section 13 begins at the cut and the rest was not read). Section 9, "NBA STATISTICS", in full:

> The Operator of the Services may make available through the Services statistics, including statistics generated and/or calculated by the Operator using proprietary calculations and analyses, relating to or arising out of the performance of players during or in connection with League and/or Women’s National Basketball Association (“WNBA”) games, competitions, or events (collectively, “NBA Statistics”). By using such NBA Statistics, you agree that: (i) any use, display, or publication of the NBA Statistics shall include a prominent attribution to NBA.com in connection with such use, display, or publication; (ii) the NBA Statistics may only be used, displayed, or published for legitimate news reporting or private, non-commercial purposes; (iii) the NBA Statistics may not be used in connection with any sponsorship or commercial identification; (iv) the NBA Statistics may not be used in connection with any gambling activity (including legal gambling activity); (v) the NBA Statistics may not be used in connection with any fantasy game or other commercial product or service; (vi) the NBA Statistics may not be used in connection with any product or service that presents a live, near-live, or other real-time or archived play-by-play account or depiction of any NBA game; and (vii) the NBA Statistics may not be used in connection with any website, product, or service that features a database (in any medium or format) of comprehensive, regularly updated statistics from NBA, WNBA or G-League games, competitions, or events without the Operator’s express prior consent.

ADR-003's quotation of the same section breaks off inside clause (iii) ("may not [snippet truncated in source]"), so the end of (iii) and clauses (iv) to (vii) were not in front of the June decision either; the precedents record says the same. Section 1 of the same page defines "Basketball Content" to include "statistics, updated scores" and then reads: "No Basketball Content from the Services may be reproduced, republished, uploaded, posted, modified, reused, transmitted, reproduced, distributed, copied, publicly displayed, linked to, or otherwise used except as provided in these Terms of Use without the written permission of the Operator."

**Facts of this project that the clauses can be read against, stated without a reading of them:** FIELD shows live NBA scores; the ambient panel carries live betting odds from the Odds API; Lineup Edge's second tier parses ESPN's play list for substitutions; the client builds an in-browser lookup from the response; the relay caches the vendor's response and returns it to any caller (CORS is `*`); and `src/nba-clutch-r2.js` already writes team clutch statistics to R2 on a weekly cron.

## RISKS ACKNOWLEDGED

1. **The text is restrictive, and clauses (iii) to (vii) were not read before the reply.** The labels are the owner's to apply; this record applies none. Clause (iv) (gambling), clause (vi) (a product presenting real-time play-by-play) and clause (vii) (a database of comprehensive, regularly updated statistics) are the ones the facts above touch, by Claude's reading of where they sit, and that reading is not a legal one.
2. **The database clause.** The endpoint returns every player's season line. The relay caches the vendor's answer for six hours per data center and serves it to any caller, and the client will keep a trimmed copy. Whether a cached proxy answer, or a name-to-number map in a browser, is "a database" is not assessed here (Rule 45).
3. **Attribution is a condition, and none exists yet for this data.** ADR-003: "every FIELD surface that displays NBA leader data sourced from stats.nba.com must include a visible 'Stats: NBA.com' attribution", and the app-side consumer "must surface attribution wherever the data lands". Until the client shows it, nothing shows this data, and the allow-list entry has no reader (a staged state, with the client CC-CMD as its unblock).
4. **Reach and bans (ADR-003 Risk 3).** Measured 2026-12-09: a GitHub runner (`ubuntu-latest`) to stats.nba.com timed out 6 of 6 times at 40 s (lab run 48217416952, 02:59Z); the Worker, through this proxy, answered `/leagueLeaders` for Season 2026-27 with HTTP 200 and 37,312 bytes (lab run 48218981468, job 148013984985, 03:11Z). `/leaguedashplayerstats` has not yet been read through the Worker; the first read is part of the build. If it fails, nothing is built on a fallback.
5. **Undocumented API (ADR-003 Risk 4).** No contract, SLA or schema promise.
6. **The relay sends browser-like headers to stats.nba.com** (`Origin: https://www.nba.com`, `Referer: https://www.nba.com/stats/`, a desktop-Chrome `User-Agent`: `NBA_STATS_HEADERS`). ADR-003's implementation notes record this as "a stability hedge". It is an existing practice, applies to this path, and is not assessed here.
7. **The record around ADR-003 is incomplete.** The 2026-06-10 extension of four paths (relay commit `ee3ac21`) has no decision record, and ADR-003's no-R2 limit was never assessed against `src/nba-clutch-r2.js` (`outbox/precedents-source-clearance-2026-11-26.md`, "No record found of how the 2026-06-10 NBA allow-list extension (4 endpoints) or the R2 persistence of NBA clutch data was approved"). This record repairs neither, and adds a gate so a path cannot be added without one (`scripts/check-nba-stats-scope.mjs`).

## SCOPE LIMITS (Claude's wording; not confirmed by the owner)

This record applies ONLY to:
- the one path `/leaguedashplayerstats`, through the relay's `/nba-stats` proxy, query string passed through, cache lifetime 21600 s, and no storage by the relay (no R2, D1 or KV);
- one consumer, Lineup Edge in the client, reading each player's name and per-game plus-minus from the response;
- display with a visible "NBA.com" attribution at every surface that shows what it yields;
- a gate that pins the allow-list to the declared paths and the route to a cache-only shape (`scripts/check-nba-stats-scope.mjs` with its mutation harness, in `deploy.yml` and `guards.yml`).

This record does NOT cover (each needs its own Rule 45 review and a record before it is built):
- `/leaguedashlineups`, or any other stats.nba.com endpoint;
- a copy of the data anywhere but the relay's cache and the browser: no R2 object, no D1 table, no KV key, and no scheduled job (cron, runner or Action) that fetches it. The note's nightly R2 drop is such a job;
- republishing the vendor's payload in a feed or API of FIELD's own, a second consumer, or a surface without the attribution;
- commercial use of any kind.

## WHEN THIS ADR TRIGGERS RE-EVALUATION (Claude's wording)

ADR-003's six events apply unchanged (USPTO patent from provisional to non-provisional; first revenue event in FIELD; a cease-and-desist or equivalent contact from the NBA; an IP ban whose recovery needs a workaround; a material change to the NBA Terms of Use, annual check minimum; a pricing or business-model change). ADR-003's response applies too: "this ADR is suspended pending counsel review. Relay route can remain deployed but a fast-flip to disabled state is the default response." Two more here:
7. Any proposal to widen the scope above (lineups, a stored copy, a scheduled fetch, a second consumer, a surface without attribution).
8. The text of section 9 changes from what is quoted above. This record read it on 2026-12-09; the next check is due by 2027-12-09.

## ALTERNATIVE PATHS NOT TAKEN

- **The note's nightly R2 drop.** Not taken: a runner cannot reach the host (6 of 6 timeouts), and ADR-003's scope limit names R2 persistence as not covered. It would need its own decision.
- **BDL's paid tier (GOAT).** Not bought, by the owner's decision of 2026-12-09 ("Rule 42 for all 5 decisions", decision 2 of 5). ADR-003 names a paid source as the successor path.
- **PBPStats or hoopR, which the note also names.** Not evaluated; each is a different source and would need its own review.
- **Doing nothing.** Lineup Edge keeps drawing nothing on NBA cards, as it does today.

## RELATED RULES AND DOCS

Rule 45 (no legal assessments; 45.3 gate), Rule 73 and Rule 91 (claims carry date, method and coverage), ADR-003 (Drive id above), ADR-004, ADR-005, `outbox/precedents-source-clearance-2026-11-26.md`, `outbox/nba-stats-scope-check-2026-12-09.txt` (the gate's runs), `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md` (the 2026-12-09 addendum), and in field-laboratory `outbox/nba-ratings-source-probe-2026-12-09.md` and `outbox/nba-ratings-source-result-2026-12-09.md`.

## OPEN, THE OWNER'S

1. **Does "NBA stats, accept the risk." stand for this one path, with clauses (iii) to (vii) above in view** (in particular (iv), (vi) and (vii)), **and with the narrowing under DECISION: one path, a cache and no storage, no 5-man lineups?** A yes confirms the scope and the triggers as written; a no, or a change, replaces them. Until then the scope is what is deployed and nothing wider.
2. Whether the note's R2 snapshot or the lineups endpoint is wanted. Each is a separate decision with its own record; nothing here builds either.
3. Whether to annotate ADR-003 in Drive ("extended by ADR-006"). This record does not edit it.
