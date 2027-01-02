# ADR-007: cdn.nba.com live play-by-play copied by a runner into R2 and served by the relay, 2027-01-01 (STATUS: CONFIRMED by the owner, "Final confirmation given", after this record was written)

**Status:** **CONFIRMED BY THE OWNER, 2027-01-01.** The owner answered "Yes" to one question (quoted under HOW IT WAS REACHED), which quoted ADR-003's storage limit and no clause of NBA.com's terms. This record was then written with the terms in it, and Claude told the owner in chat: "Your "Yes" is recorded as ADR-007, held pending one confirmation I'll put to you at the end." Before that question was put, the owner sent (verbatim, the whole message): "Final confirmation given". This record reads it as the Rule 45.3(b) confirmation of OPEN 1 for the scope below, and records what it does not know: Claude's chat text had quoted no clause when the message was sent; the clauses were in this file, written through a tool the owner's app can show; whether the owner read them there is not known to this record. The reply to the owner that follows this commit states clauses (i), (ii), (vi) and (vii) and section 1 in plain words, and the fast flip below stays one edit. **The build starts on this confirmation.**
**Decision class:** Source-clearance gate per Rule 45.3 (`jubilant-bassoon/STANDARDS.md` Rule 45, LEGAL-GATE-A). Not a legal opinion; Claude is not a lawyer and makes no legal assessment.
**Supersedes:** nothing. It does not edit ADR-003 (Drive `1XUPoayJUTh2Ki_DYXgw8uOAYZoGtpDt2c7510vGq64w`) or ADR-006 (`outbox/ADR-006-nba-stats-player-averages-2026-12-09.md`), whose OPEN 1 is the same kind of question and is still unanswered in this record.
**Recorded by:** Claude (an AI assistant), before any code.
**Template:** ADR-006. **Number:** ADR-007 is the next free one: no match in the docs or outbox of field-relay-nba, jubilant-bassoon, field-laboratory or field-tonight, and no Drive file titled with it (`title contains 'ADR-007'`, empty; `fullText contains 'ADR-007'` returns two HTML files with UUID titles from May and June 2026, not opened), searched 2027-01-01.

## DECISION (as asked, not yet confirmed)

A GitHub runner would read `cdn.nba.com/static/json/liveData/playbyplay/playbyplay_<gameId>.json` for each NBA game in play, write it to the relay's R2 bucket (`FIELD_DATA`), and the relay would serve shots from that object, so that a live NBA shot page does not depend on ESPN. The runner is needed because the CDN answers the relay Worker 403 for long stretches and a runner 200 (`docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`, addendum 2027-01-01).

## HOW IT WAS REACHED

- **The owner's direction, 2026-12-26 (verbatim):** "Prioritize non-espn sources but prioritize live above everything if possible. Use gh runner if/when needed".
- **The owner's request, 2027-01-01 (verbatim):** "Check docs on drive and on repos for using nba/cdn with runner".
- **What Claude put to the owner, 2027-01-01 (the closing question, verbatim):** "Do you accept storing cdn.nba.com play-by-play in R2 for the relay to serve, as a recorded Rule 45 decision?" The same message said, of the record: "No accept-the-risk record for cdn.nba.com was found. ADR-003 covers stats.nba.com's `leagueLeaders` path only and excludes "no D1, no R2, no KV persistence of NBA data". A mirror stores. I make no judgment on that (Rule 45)."
- **The owner's reply (verbatim, the whole message):** "Yes"
- **Not in front of the owner when the reply was sent:** any text of NBA.com's terms. That message quoted none. ADR-006 holds section 9 in full (read 2026-12-09) and Claude had not read ADR-006 when it asked; it was read after the reply, and the live terms page was read again the same day (below).
- **Rule 45.3 (`STANDARDS.md` in jubilant-bassoon, as quoted in ADR-006):** "SOURCE-CLEARANCE GATE: no new data source enters the FIELD product (relay route or client fetch) until (a) its actual terms page has been read and quoted in its source doc with date, AND (b) Jeff records an informed, explicit accept-the-risk decision. Ambiguous sources stay OUT until that decision." (a) is met below, after the reply. Whether (b) is met, in particular "informed", is OPEN 1.

## TERMS LANGUAGE (verbatim, read 2027-01-01)

**Source:** `https://www.nba.com/termsofuse`, the live page, read with a web-fetch tool on 2027-01-01. The page ends "LAST UPDATED: July 13, 2026". The tool returned the passages of sections 1, 6, 7 and 9 that matched a query; the rest of the page was not read in this reading, so a clause elsewhere on automated access, if one exists, is not quoted here.

Section 9, "NBA STATISTICS", in full:

> The Operator of the Services may make available through the Services statistics, including statistics generated and/or calculated by the Operator using proprietary calculations and analyses, relating to or arising out of the performance of players during or in connection with League and/or Women’s National Basketball Association (“WNBA”) games, competitions, or events (collectively, “NBA Statistics”). By using such NBA Statistics, you agree that: (i) any use, display, or publication of the NBA Statistics shall include a prominent attribution to NBA.com in connection with such use, display, or publication; (ii) the NBA Statistics may only be used, displayed, or published for legitimate news reporting or private, non-commercial purposes; (iii) the NBA Statistics may not be used in connection with any sponsorship or commercial identification; (iv) the NBA Statistics may not be used in connection with any gambling activity (including legal gambling activity); (v) the NBA Statistics may not be used in connection with any fantasy game or other commercial product or service; (vi) the NBA Statistics may not be used in connection with any product or service that presents a live, near-live, or other real-time or archived play-by-play account or depiction of any NBA game; and (vii) the NBA Statistics may not be used in connection with any website, product, or service that features a database (in any medium or format) of comprehensive, regularly updated statistics from NBA, WNBA or G-League games, competitions, or events without the Operator’s express prior consent.

Section 1, "OWNERSHIP AND USE RESTRICTIONS", two sentences:

> The basketball-related content and materials contained within the Services (including, but not limited to, video, audio, photos, text, images, statistics, updated scores, logos, and other intellectual property related to the Leagues and their member teams) (“Basketball Content”) are owned, licensed, controlled, and/or entitled to use by the Operator. No Basketball Content from the Services may be reproduced, republished, uploaded, posted, modified, reused, transmitted, reproduced, distributed, copied, publicly displayed, linked to, or otherwise used except as provided in these Terms of Use without the written permission of the Operator.

The text of section 9 is the same as ADR-006's reading of 2026-12-09.

## FACTS OF THIS PROPOSAL THE CLAUSES CAN BE READ AGAINST (stated without a reading of them)

- What would be copied is the play-by-play of each NBA game in play: every action with its clock, players, result and shot position, rewritten every 20 to 30 seconds while the game is on.
- Its use is a page that draws each shot of a game during play, and the list of the newest attempts. The page exists today on ESPN's data (`/nba/live/shots`, claude.ai artifact "NBA live shots", private to the owner). **Changed since, recorded 2027-01-02 01:20 UTC:** that artifact's sharing now reads `public` (the artifact service's own answer; it read `owner` at each of Claude's saves on 2026-12-31 and 2027-01-01). Claude's tools cannot change an artifact's sharing, so the change was made outside this session. "Private to the owner" was one of the facts the owner's confirmation was read against, so Claude did NOT put the NBA.com source on that artifact and asked the owner first (OPEN item 3). The page with the NBA.com source exists only as a file on the field-playground branch `claude/keen-einstein-bfpeu9` (`cbcbfa8`). The public artifact still draws ESPN's feed only. What a visitor without the owner's "FIELD Handoff" connector sees on it was not tested.
- The copy would sit in R2 and be served by the relay to any caller (the relay's CORS is `*`).
- The runner sends `Referer` and `Origin` of nba.com and a desktop-browser `User-Agent`; without them the CDN answers 403 (7 of 7 reads). This is the relay's existing `NBA_HEADERS` practice and is not assessed here.
- The page shows no "NBA.com" attribution today, because it shows ESPN's data.
- From ADR-006, not re-read today: the client's ambient panel carries live betting odds from the Odds API. The shot page carries none.
- Whether the CDN's play-by-play files are "NBA Statistics" under section 9, "Basketball Content" under section 1, both or neither is not assessed here.

## WHAT IS ALREADY IN THE PRODUCT (reported, not assessed)

- The relay's `/nba/*` passthrough to cdn.nba.com has been deployed since 2026. The 2026-11-26 precedents survey: "No Drive doc records the owner superseding ADR-002 when ESPN, api-web, cdn.nba.com, BSD and Kali replaced API-Sports (2026-06-26)". This record does not supply one for that route.
- `src/nba-clutch-r2.js` writes stats.nba.com team clutch statistics to R2 weekly; ADR-006 reports no decision record for it beyond a code comment.

## SCOPE, IF CONFIRMED (Claude's wording)

Only: the `playbyplay_<gameId>.json` file of games in play and the scoreboard file needed to find them; one R2 object per game, overwritten in place; one relay route that serves shots from it; a visible "NBA.com" attribution wherever that data is drawn. Not covered: box scores, standings, odds or any other CDN file; stats.nba.com; keeping finished games as an archive; a second consumer; commercial use. ADR-003's six re-evaluation events apply unchanged, and its response: a fast flip to disabled.

## OPEN, THE OWNER'S (item 1 answered 2027-01-01: "Final confirmation given")

1. **Does "Yes" stand with section 9 clauses (i), (ii), (vi) and (vii) and section 1 above in view**, for the scope above? A yes confirms it; a no, or a change, replaces it. **Answered: confirmed, see Status.**
2. If yes: the "NBA.com" attribution on the shot page is a condition of clause (i) and is built with the mirror. **Built 2027-01-02:** every reply of `/nba/cdn/shots` carries `"attribution":"NBA.com"`, and the page shows "Source: NBA.com" under the score whenever it draws that feed (field-playground `prototypes/nba-live-shots/index.html`).

3. **ANSWERED 2027-01-02: "Yes".** Claude's question, verbatim: "Do you want me to put the NBA.com source on the public artifact "NBA live shots" as it is shared now?" It was asked twice (01:32 and 03:47 UTC), each time after stating that the artifact now reads public and that the record said private to the owner, and after restating section 9 clauses (i), (ii), (vi), (vii) and section 1 in plain words in the first of those messages. The owner's whole reply: "Yes". Claude saved the page to the artifact at 12:25:08 UTC (version `1798892708-051d`, still shared publicly; the served file's sha256 equals field-playground `cbcbfa8`'s `prototypes/nba-live-shots/index.html`). So the fact "private to the owner" is replaced, by the owner's decision, with: the page that draws this data is on a publicly shared artifact. It reads through the viewer's own "FIELD Handoff" connector. What a visitor without that connector sees was then tested on the page file (2027-01-02 14:24 UTC): a notice that the connector is not connected and an empty court, no data; a real stranger's visit on claude.ai was not made. A second save followed at 14:25:07 UTC (version `1798899907-c2be`, one sentence of the not-started message; session doc). No legal reading of this is made here. The question as first recorded:

   **Asked 2027-01-02:** the artifact "NBA live shots" is now shared publicly (see the facts section). Does the owner want the NBA.com source on the public artifact, on a private one, or not on an artifact at all? Until answered, the mirror and the route run and the only reader of the route is a person who asks the relay for it.

## TAKING IT OFF (ADR-003's default response to a trigger is a fast flip to disabled)

Disable the mirror workflow (it then writes nothing), and delete the objects under its R2 prefix. The relay route then answers that it holds no mirror for the game.

The exact names (added 2027-01-02, built in `c3fc5be3`):

1. **Stop the writing:** disable the workflow `nba-cdn-mirror.yml` ("NBA CDN shots mirror") in this repository's Actions settings. The Worker's `*/15` cron keeps asking GitHub to start it (`dispatchNbaCdnMirror` in `src/index.js`); what GitHub answers to a dispatch of a disabled workflow has NOT been tested here; the Worker logs any answer that is not a success under `[NBA-CDN-MIRROR]` and goes on, and a disabled workflow runs nothing. No deploy is needed.
2. **Remove what is stored:** delete every object under the prefix `nba/live/shots/` in the R2 bucket `field-relay-data` (the Worker's `FIELD_DATA` binding). There is one object per game in play, `nba/live/shots/<ten-digit NBA game id>.json`, and nothing else is written by the mirror.
3. **What a reader then gets:** `GET /nba/cdn/shots` answers `{"games":[]}` and `GET /nba/cdn/shots?game=<id>` answers 404 `no mirror for this game`. The shot page then draws ESPN's feed and its NBA.com choice is off.
4. **To remove the code as well** (a deploy): the route block and `dispatchNbaCdnMirror` in `src/index.js`, `src/nba-cdn-shots.js`, `scripts/nba-cdn-mirror.mjs`, the workflow, the three `scripts/check-nba-cdn-*.mjs` and their step in `deploy.yml`, the allow-list entry `/nba/cdn/shots`, and the section of `CONTRACTS.md` in both repositories.

Left alone, the mirror removes a game's object on the first pass that sees the game is no longer in play, so with no game in play the prefix is empty.

## MEASURED FIRST

Read-only measurement on a runner, storing nothing and committing counts and timings only, as the probes of 2026-10-24, 2026-12-22 and 2026-12-31 did: whether the CDN keeps answering one runner address over hundreds of reads, and which of the CDN and ESPN shows a shot first. The second decides whether a mirror would be more live than what is deployed, which is the owner's first priority. Results are added to `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`.
