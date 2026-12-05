# ESPN and the Rule 45 record: what exists, what is missing, and the owner's choice (2026-12-05)

Rule 45 binds this page: it makes **no legal assessment** and certifies nothing. The labels RED, GREEN and "accepted" are quoted from the project's own documents and are not endorsed. Rule 73: each claim carries its source and date. Rule 91: the coverage is stated in "What this page covers". Rule 100: what was not measured is listed under "Not measured", and none of it is reported as a finding.

**Why this exists.** The owner asked on 2026-12-05 to "search docs on drive and repos for espn decision", then said "Go" on the plan whose item 1 is this page. Spec of record: the open ESPN CC-CMD, `docs/CC-CMD-2026-10-14-espn-host-flip.md`, Task 5 (BUILD-ON-A: of the 178 relay CC-CMDs that mention ESPN, none matches `AUTHORIZED REMOVALS`, `ADR-002 Source`, `accepted-risk ADR` or `remove after the live layer`, so no other CC-CMD holds this question and none is filed). The raw census this page reads is `outbox/espn-use-census-2026-12-05.txt`.

## The question for the owner

Pick one, in your own words, under "Owner reply" at the bottom:

- **A.** Record an accept-the-risk decision for named ESPN uses.
- **B.** Execute ADR-002's removal line: re-point the live layer, then remove ESPN.
- **C.** Record that ESPN stays as it is, as a decision, with its flag.

Whichever you pick changes an ADR-class record, which is yours alone ("Not reversible without Jeff's approval"). Nothing here edits ADR-002.

## What the record holds

| date | document | what it says | who |
|---|---|---|---|
| 2026-05-29 | Matrix, `docs/data-sourcing-legitimacy-2026-05-29.md` in jubilant-bassoon, row 1 | "ESPN unofficial API ... PRIMARY PRODUCTION — **RED (commercial)**. No public API and no terms granting use of the JSON endpoints; undocumented/unsupported, governed only by ESPN's general Terms of Use (no automated/derivative grant)." And: "*Mitigation in place:* relay cache, low rate, derived-only publishing (reduces copyright risk, not ToU-breach risk)." | assistant-written; terms "checked live 2026-05-29" |
| 2026-05-29 | Diversification plan, `docs/espn-diversification-plan-2026-05-29.md` in jubilant-bassoon | ESPN "is also the weakest-posture source: an unofficial site endpoint, no agreement, and ESPN's site terms don't grant automated use." | assistant-written |
| 2026-05-29 | ADR-002 Source Cleanup, Drive `1exp7zmdtiADes-8pA9QaLJum1m1EigbsfrXLQxyJdvM` | "Status: ACCEPTED (Jeff)". "Class: ADR — not reversible without Jeff's approval (per STANDARDS Rule 30 / Rule 45)". Under AUTHORIZED REMOVALS: "ESPN unofficial API (no grant) — the live spine; remove after the live layer is re-pointed." Its one accept-the-risk is for API-Sports. Condition 2: "No new source enters FIELD without the Rule 45 gate (terms read + recorded accept-the-risk)." Condition 3: "Live metrics are re-pointed through the provider abstraction BEFORE ESPN is removed, so the app never breaks mid-migration." Context: "FIELD has only ever had one user (Jeff). It has never been distributed, published, or used commercially, so the restrictive clauses in source terms have not been triggered in practice." | the owner (status line) |
| 2026-05-30 and 31 | Drive docs that cite an "ESPN accepted-risk ADR": the golf doc `1jm_E-5Si5gQhOLjQO6TbRV0Jl3WKp9-xVc5tyu1Z5bw` and a Relay Enhancement spec (its Drive id is not given in the survey) | Golf doc: "The existing ESPN accepted-risk ADR covers "live sports scores." It should be explicitly updated to include golf leaderboard data." Spec: "RED: ESPN (current primary — accepted-risk ADR)". The survey adds two more Drive docs of those dates that say "covered by ADR" and "WITHIN ACCEPTED POSTURE" (ids not given there). | assistant-written; the ADR they cite was not found (rows below) |
| 2026-06-26 | Session docs, as reported by the 2026-11-26 survey | The live layer moved from API-Sports to ESPN plus BSD. The survey: "No Drive doc records the owner superseding ADR-002 when ESPN, api-web, cdn.nba.com, BSD and Kali replaced API-Sports (2026-06-26)." I did not open those session docs. | assistant-written |
| 2026-10-14 to 2026-11-19 | `docs/CC-CMD-2026-10-14-espn-host-flip.md`, Tasks 1 and 3 | Task 1 re-pointed the Worker's reads. Task 3: `sports.core.api.espn.com` answers 403 to the Worker and 200 to a GitHub runner; the owner ruled 2026-11-19 "Move the 5 other relay routes to runners". That is a ruling on how the relay reaches the core API. The CC-CMD has no Rule 45 text. | the owner (the ruling) |
| 2026-11-26 | `outbox/precedents-source-clearance-2026-11-26.md` | "Treatment of ESPN has been tolerance with a standing flag." "I found no ESPN-specific ADR or accept-the-risk text in Drive. The only ESPN treatment in Drive is ADR-002, which authorizes REMOVAL." The only owner words it found for any accept decision are the token "A1". | assistant-written survey |
| 2026-11-28 | Laboratory UEFA replication, `outbox/cc-session-2026-11-28-uefa-replication.md` | Not asserted: "That the ESPN data's licence allows this use (Rule 45: flagged for a human)." | assistant-written |

For contrast, the gate has been used: stats.nba.com (ADR-003, the survey's "single complete instance"), `aflapi.afl.com.au` (ADR-004, "ACCEPTED by the owner's reply "Accept", 2026-11-27"), CBBD ("Update 2026-12-03: the owner has accepted under Rule 45", `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`) and CFBD ("DECIDED 2026-12-03, "all three"", `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md`, with `outbox/cfbd-terms-read-20261203.md`). Each of those has a quoted-terms document and a recorded reply. ESPN has a matrix row, and no quoted terms and no recorded reply.

## What the record does not hold

1. No accept-the-risk decision for ESPN. The ADR that several documents cite was not found in Drive, in the five repos, or by the 2026-11-26 survey.
2. No record that ADR-002's removal line was superseded, annotated or deferred.
3. No quoted terms text for ESPN. The matrix summarises and cites "ESPN ToU — 2026-05-29"; Rule 45.3(a) asks for the terms page "read and quoted in its source doc with date". The CBBD and CFBD documents are the form that satisfies it.
4. No decision on whether Rule 45.3 reaches CI-only tools, laboratory analysis inputs or playground probes. The survey: "not decided anywhere I found".

## Census, measured 2026-12-05

Sources: `origin/main` of each repo (relay `7439188`, jubilant-bassoon `4e2f016`, field-laboratory `b797b861`, field-tonight `8908887`, field-playground `8c9a05c`). Commands are in the census file. The first count I ran printed "binary file matches" on the relay's `src/index.js` and under-counted; every figure here uses `git grep -a`.

| repo | ESPN host strings (non-doc, non-test, non-fixture files) | files with a host string, of files mentioning "espn" in any case |
|---|---|---|
| field-relay-nba | site.api 122, sports.core.api 25, site.web.api 23, www.espn.com 15, espn.com 7, two fantasy hosts 10 | 75 of 278 |
| jubilant-bassoon (client) | site.api 119, www.espn.com 67, site.web.api 13, sports.core.api 12, a.espncdn.com 12, plus.espn.com 9 | 41 of 107 |
| field-laboratory | site.api 14, espn.com 2 | 14 of 105 |
| field-tonight | plus.espn.com 2, espn.com 2, www.espn.com 1, sports.core.api 1, site.api 1 | 4 of 54 |
| field-playground | site.api 7, sports.core.api 1 | 3 of 38 |

What the table does not show: a string count is not a call-site count, and the last column is the gap between files that name a host and files that name ESPN through a constant, an identifier or a comment. The two do not reconcile to one number, and this page claims none. Two better-grounded figures:

- **Relay routes served.** `src/route-provenance.js` (generated 2026-12-05T13:07:55Z) lists 193 routes; **16 declare an ESPN host**: `/espn-gambit`, `/espn-standings`, `/espn-summary`, `/fantasy/ownership`, `/integrity/games`, `/journalism/context-probe`, `/journalism/run`, `/mcp`, `/nfl/epa/plays`, `/soccer/sub-impact`, `/soccer/xg`, `/test/drama-score-cost`, `/v2/`, `/v2/games`, `/v2/golf/enriched`, `/v2/golf/player-stats`. Fourteen name `site.api.espn.com`; two name fantasy hosts. The manifest records hosts only, and its filter was checked to be able to fail (changing one route to a D1-only source dropped the count from 16 to 15).
- **Routes the manifest understates.** `/v2/golf/eventlog` and `/v2/golf/competitor-stats` declare only `d1:ARCHIVE_DB`, yet their data is ESPN's core API read by a runner and stored in `espn_core_mirror`. `/soccer/xg` and `/soccer/sub-impact` read the core API the same way, and name only `site.api` for their other reads. So at least 4 routes depend on the core API, and the manifest names the core host for none of them.

Other uses, measured: the relay has 51 workflows of 250 that name ESPN; the relay's `*/15` tick dispatches the runner mirror (`dispatchEspnCoreMirror`); field-tonight's `scripts/build-uefa-schedule.mjs` reads `sports.core.api.espn.com` from a runner and writes R2 `uefa/2026-27/schedule-{slug}.json`; field-tonight's `src/` holds no ESPN data host (its `CLAUDE.md` says the page reads the relay on pull only), and `src/Broadcast.fs` holds ESPN watch links, which are outbound links and not data reads; the client's `src/legacy/field.js` holds 17 `site.api.espn.com` strings and 1 `site.web.api.espn.com` string, and 1509 lines that contain "espn" in any case.

## What each option touches

| | what you decide | what it touches, measured above | what I can build afterwards | what stays blocked |
|---|---|---|---|---|
| **A** accept, named scope | Which uses are in: relay data reads, the core-API mirror and its D1 table, the R2 schedule builder, the client's direct reads, the two fantasy routes, laboratory and playground tooling (Rule 45.3's reach into CI-only tools is undecided), and whether stored copies (the archive, the mirror, R2) are covered. Also whether "only ever had one user" still holds, which I did not measure. | 16 routes plus at least 4 mirror-only, 51 workflows, one R2 writer in field-tonight, 17 client strings | the terms read-and-quote document Rule 45.3(a) asks for, from a runner (about 20 minutes; the sandbox cannot reach espn.com); the ADR draft for your wording | nothing else waits on it |
| **B** execute removal | Which providers replace the live layer. ADR-002 condition 3 says re-point first, then remove. The 2026-05-29 plan says no free, clean-grant, real-time multi-sport scores feed exists, and the survey reports that the 2026-06-26 session docs say "No active API-Sports subscriptions". B would also reverse or replace work built on ESPN: the 2026-10-14 re-point, the 2026-11-19 runner mirror (owner-ruled), the 2026-10-24 NBA board move and the 2026-12-04 `/espn-summary` college slugs. I have not checked which of those the owner ruled on besides the runner mirror. | everything above | an inventory of what each ESPN read feeds, to size the re-point (not priced here) | the re-point, until a replacement is chosen per sport |
| **C** keep, recorded | The same scope list as A, with the flag kept and a review trigger. ADR-002's removal line is then annotated by you as deferred. | same as A | the same ADR draft | the same as A |

A and C cost the same to record. They differ in whether the ADR names a trigger that ends the tolerance. B is the only option that follows ADR-002 as it is written today.

## Not measured

- ESPN's current Terms of Use: not read in this session. The only terms text is the 2026-05-29 matrix summary. A runner read-and-quote is the missing step for A or C, and can be done before you choose if you want it first.
- Whether anyone but the owner uses the deployed field-tonight site.
- How much ESPN-derived data `ARCHIVE_DB` retains. A D1 count would say (about 5 minutes).
- The 2026-06-26 session docs, the 2026-05-11 Drive doc "Reducing ESPN API Dependence", the bodies of ADR-003 and ADR-004, and `STANDARDS.md` outside Rule 45: not opened.
- The Rule 45.3 scope question for CI-only tools and laboratory inputs.

## What this page covers (Rule 91)

Drive: 3 searches (fullText ESPN with terms, licence or Rule 45 or legitimacy; titles with ESPN, legitimacy, data sourcing or source clearance; ADR titles with ESPN or Source Cleanup), 40 results listed, the first two with a further page not fetched, ADR-002 read in full. Repos: `git grep` over `origin/main` of all five for markdown mentioning ESPN with terms, licence, legal, permitted, unofficial, undocumented or scrape; the matrix row, the plan's opening, Rule 45's text, the host-flip CC-CMD (read through) and the 2026-11-26 survey's ESPN passages (read). The survey reports a wider Drive sweep than mine, and its "not found" is not proof of absence.

## What I will not do with your reply

Write the ADR body. The wording of an accept is yours; I will draft it from your reply and the census, and the status line stays yours to set.

## Owner reply (verbatim, pasted by the session that receives it)

"C" — 2026-12-05, in chat, after the report of the plan's item 1; the whole reply. No scope list, review trigger or wording came with it.

Follow-through, same day (drafter's notes, not the owner's words): the terms were read and quoted in `outbox/espn-terms-read-2026-12-05.md` (Rule 45.3(a)); the ADR body is drafted for the owner's edit in `outbox/adr-draft-espn-kept-with-flag-2026-12-05.md`, with its status line, the scope list, the flag wording and the review trigger left to the owner.

Second owner message, same day (verbatim, the whole message): "we're wasting time going over ESPN terms over and over and over, search docs on drive and repos. for status line, go with claude's best recommendations and state what they are". Result: `outbox/ADR-005-espn-unofficial-api-tolerance-2026-12-05.md`, written in the form of ADR-003 and ADR-004 (both in Drive), with the status line, scope limits and triggers as Claude's recommendations, labelled as such. The earlier draft is superseded.

Third owner message, same day (verbatim, the whole message): "yes, no, yes". It answers three questions put in Claude's message after ADR-005 was committed, in that message's order: the one-user statement still holds (yes); no written permission from Disney or ESPN exists (no); the scope limits and triggers are confirmed (yes). The mapping is by position and is stated in ADR-005 so the owner can correct it.

Four later owner messages, same day (verbatim): "this is very disconcerting and feels like a double cross from sonnet, why the 180 on ESPN after nearly 7 months?"; "we are not engaged in commercial usage or scraping"; "If we are engaged in scraping, that is not a permission the user knowingly gave at any point. and how did the session go from finishing the UEFA forecaster to ESPN terms?"; "it was the users understanding that the ESPN matter was already in an acceptable state which is why this feels like a bait and switch". Then "record", to Claude's offer to set ADR-005 UNDER REVIEW and add the facts the owner had not been shown. ADR-005 now reads UNDER REVIEW; it carries the `Origin`/`Referer` finding (Risk 7) and the four earlier documents that described ESPN as already accepted (Risk 8). This page's "What the record does not hold" stands; the census above counted hosts and routes and did not count request headers. Then, on 2026-12-05 at 20:11Z, the owner set status 2 by the reply "status 2, headers later, which was an auto complete suggestion from claude" (words Claude had proposed; see ADR-005, Status): kept as the de facto state, with the flag, no accept; the header practice was left for later, and the owner then chose to leave it as it is (reply "#1.", Task 6; see ADR-005, Status).

Drive, checked 2026-12-05, before the review: the owner-confirmed ADR-005 is id `1kg-vm_zHKxwbRDG-Vp8YmOoNf6vk98Y7` (12,827 bytes, equal to the repo file). The first upload, id `1VXvJoWOtYsi9fn9qwiT3cuoaroctIYSC` (11,247 bytes), still says the confirmation is pending; the push path does not send a revised file, so the second copy came from a manual dispatch.
