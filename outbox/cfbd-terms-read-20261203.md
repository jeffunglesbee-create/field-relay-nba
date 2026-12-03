# CFBD terms and docs read, 2026-12-03

Rule 45 binds this document: it makes **no legal assessment** and certifies nothing. The vendor's words are quoted so that a human can judge them. Rule 73: every claim carries its URL, tool and date. Rule 91: the coverage is stated below. Written because the owner answered "Yes, read the terms" on 2026-12-03 to the question whether to read and quote CollegeFootballData.com's terms before any CFB efficiency feed is built (`docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md`, Decision 4). It is the source document for CFBD in the form of `outbox/precedents-source-clearance-2026-11-26.md` (rules/P01): terms read and quoted with a date. **The owner's decision has not been made; nothing is built.** The CBBD counterpart is `outbox/cbbd-terms-read-20261202.md`.

## What was read, and how

| page | URL | tool | read |
|---|---|---|---|
| Terms of Use | https://collegefootballdata.com/terms | `mcp__Exa__web_fetch_exa`, text of the whole page (it ended at section 14; the 60,000-character cap cut nothing) | 2026-12-03 |
| Usage and access | https://api.collegefootballdata.com/usage-and-access | same | 2026-12-03 |
| Authentication | https://api.collegefootballdata.com/authentication | same | 2026-12-03 |
| Data availability ("Coverage was last verified on September 3, 2026") | https://api.collegefootballdata.com/data-availability | same | 2026-12-03 |
| Getting started | https://api.collegefootballdata.com/ | same | 2026-12-03 |
| Methodology overview | https://api.collegefootballdata.com/methodology-overview | `mcp__Exa__web_search_exa` highlights (the search's excerpt, not a full-page fetch) | 2026-12-03 |
| Ratings operations (`/ratings/sp`, `/ratings/fpi`) | https://api.collegefootballdata.com/api/ratings | same, highlights | 2026-12-03 |

**Not read:** the API tiers page; the community Discord; the per-operation pages for `/ratings/elo`, `/ratings/srs`, `/ratings/core` and WEPA; any SP+-specific methodology page (`https://api.collegefootballdata.com/methodology-and-resources` and `/methodology` both returned `CRAWL_NOT_FOUND`); the account pages; the CFBD GitHub licences. The sandbox cannot reach the host directly (the CBBD document recorded `getaddrinfo ENOTFOUND` for the sister host on 2026-12-02; not re-tested), so the fetch tool's copy is what was read, and the page can change (its section 13 says so). The Terms text was not diffed against the CBBD document's quoted copy; the sections below are read, not assumed identical.

## Terms of Use, "Effective date: August 12, 2026": the sections that bear on this question (verbatim)

Preamble: "Commercial use is permitted. Your subscription tier determines your API usage quota, not whether you may use the API commercially. You do not need separate written permission solely because an application is paid, subscription-based, advertising-supported, affiliate-supported, or used by a business. The quota pool is shared across CFBD and CBBD."
"These Terms govern API access and API data provided through CollegeFootballData.com and CollegeBasketballData.com, both of which are operated by Rad Sports Analytics LLC."

**1. Definitions.** "Applicable Platform: The Rad Sports Analytics platform whose API you access or whose API Data you use. For API access through this site, the Applicable Platform is CollegeFootballData.com (CFBD)." "Derived Outputs: Independently created analyses, visualizations, models, model weights, rankings, predictions, projections, summaries, and other outputs produced by transforming, interpreting, or combining API Data, rather than reproducing a substantial portion of the Raw Data." "Redistribution: Providing API Data itself to a third party as a standalone dataset, bulk download, raw feed, database mirror, substitute API, or substantially equivalent data service. Reasonable display and ordinary exports permitted by Section 4 are not Redistribution."

**2.** "Each user or organization receives an API key tied to a verified email address and the Applicable Platform." "Keep it in server-side configuration and do not expose, transfer, publish, or embed it in a public repository, browser bundle, mobile app, or other client-side code." "You may not give third parties direct or programmatic access to your key or to stored raw API responses."

**3.** "Requests to CFBD and CBBD count against the same shared quota pool for your subscription tier." "One subscription covers both CFBD and CBBD. You do not need to purchase a separate subscription for each platform." "An Application may combine CFBD and CBBD API Data and Derived Outputs under the same subscription, subject to these Terms and the shared quota pool and any expressly listed access restrictions."

**4.** you may "privately cache, store, normalize, and retain API responses"; "display reasonable portions of factual API Data as part of a larger product"; "publish and commercialize independently created analyses, models, model weights, predictions, projections, rankings, visualizations, and other Derived Outputs". "Server-side caching and scheduled polling are encouraged when they reduce unnecessary API traffic. Scraping, excessive polling, or activity that degrades the Services is prohibited."

**5.** "You may not: sell, sublicense, publish, or provide API Data as a standalone dataset or bulk download; operate a raw feed, public database mirror, proxy, substitute API, or substantially equivalent data service; give customers direct or programmatic access to stored raw API responses; expose, transfer, publish, or embed an API key in public or client-side code; use multiple accounts or other methods to circumvent quotas or access restrictions; or represent API Data as official data from the NCAA, a conference, a school, a league, or another third party."

**6.** "Attribution is appreciated but not required. When practical, we recommend 'Data provided by CollegeFootballData.com.' If an Application uses both platforms, we recommend 'Data provided by CollegeFootballData.com and CollegeBasketballData.com.'"

**8.** "Nothing in these Terms grants rights to team, conference, tournament, or league names as trademarks; logos; player names or likenesses; broadcast content; photographs; video; audio; or any other third-party intellectual property. You are responsible for obtaining any rights your Application requires."

**9.** the Services "are provided 'as-is'". "No particular field, endpoint, correction schedule, availability level, stable identifier, or support response time is guaranteed." The operator "may modify, limit, suspend, or discontinue an API or feature at any time without notice."

**14.** "Questions may be sent to admin@collegefootballdata.com or discussed in the community Discord."

## What the vendor's pages say about the ratings this question concerns

- **Which ratings are the vendor's own.** Methodology overview: "PPA, win probability, WEPA, Elo, SRS, and CORE are proprietary CFBD models." SP+ and FPI are **not** in that sentence.
- **FPI:** Data availability, row "FPI | 2005–present | FPI ratings": "FPI is third-party data and follows the source's publication schedule." The operation `/ratings/fpi` "Returns historical Football Power Index (FPI) ratings." Fields shown: `year, team, conference, fpi, resumeRanks, efficiencies`. A 2017 ESPN article calls it "ESPN's College Football Power Index (FPI)" (https://www.espn.com/blog/statsinfo/print?id=122612, a secondary source for the owner of the rating).
- **SP+:** `/ratings/sp` "Returns SP+ ratings by team and season." Data availability: "SP ratings | 1970–present | Team ratings, conference ratings | Current-season values can change as games are played." Fields shown: `year, team, conference, rating, ranking, secondOrderWins, sos, offense {pace, runRate, passingDowns, standardDowns, passing, rushing, explosiveness, success, rating, ranking}, defense {havoc {db, frontSeven, total}, ..., rating, ranking}, specialTeams {rating}`. **The vendor's pages read here do not say who owns SP+.** A third-party library's documentation (the cfbfastR guide, https://cfbfastr.sportsdataverse.org/articles/intro.html) calls it "Bill Connelly's opponent-adjusted efficiency rating, via `cfbd_ratings_sp()`": a secondary source, not the vendor's statement.
- **Access:** `Authorization: Bearer <key>`; "Request a free API key if you need one." `401` means the request is not authorized. "A quota or entitlement response means the current account cannot complete that request." The tiers page, which "is the source for current access levels, limits, and pricing", was not read.

## What this does not settle

1. **Whether the existing key works on CFBD.** Section 2 says a key is "tied to a verified email address and the Applicable Platform"; Section 3 says one subscription covers both. The relay holds `CBBD_API_KEY` (GitHub secret, 2026-12-02) and its `/info` read of 2026-12-02 recorded `sharedPool: true, products cfb+cbb` (`src/cbbd.js` header). Whether that key authorises a CFBD operation has not been tried; one call would show it, and it spends quota from the shared pool (75,000 a month, 0 used on 2026-12-02 per the same header).
2. **Whether showing SP+ or FPI values on a public board is within these Terms.** Section 4 permits "reasonable portions of factual API Data as part of a larger product"; Section 8 grants no rights to third-party intellectual property and makes you "responsible for obtaining any rights your Application requires". For FPI the vendor says the data is third-party; for SP+ its pages do not say. That is for a human (Rule 45); nothing here assesses it.
3. **The three questions Decision 3 of the CBBD document recorded** (whether a public-facing form of the route was within the Terms; whether the admin-bearer route the owner's workflows read is "private caching"; whether a few numbers per team are "reasonable portions") apply to CFBD in the same words and have not been put to the vendor. The vendor's published contact is admin@collegefootballdata.com (Section 14).

## The options this leaves, for the owner's decision

| option | what it uses | what the vendor's pages say about its origin | note |
|---|---|---|---|
| A | CFBD's own models: Elo (`/ratings/elo`), SRS (`/ratings/srs`), CORE (`/ratings/core`), WEPA (team) | "proprietary CFBD models" | removes the third-party-origin question for those values; their field shapes were not read |
| B | SP+ (`/ratings/sp`) | not stated on the pages read | the field shape is known (above) |
| C | FPI (`/ratings/fpi`) | "third-party data" | ESPN's rating; the question in point 2 applies most directly |
| D | nothing | n/a | item 4 of the plan stays on hold |

Whichever is chosen, the design the CBBD document and its CC-CMD set holds: the relay serves ONE number for ONE team as part of a board it already serves, small and purpose-built, never the vendor's array, never from a page, and the key stays server-side (Sections 2 and 5); the relay's cache and limiter are the only fetch path (Rule 78); a rank is forwarded as sent and nothing is computed (Rule 47); and if a CFBD value is shown, "Data provided by CollegeFootballData.com." where it is shown (Section 6, recommended, not required).

## The owner's decision on file

**2026-12-03, the owner, in answer to the options table above** (their words, verbatim): "Option A, B and C for item 4." and, to the question whether that meant all three, "#3 yes all three."

So: options A (CFBD's own Elo / SRS / CORE / WEPA), B (SP+) and C (FPI). Option D (nothing) is not chosen. This is the owner's explicit Rule 45.3 decision for the three sources; it records a decision and assesses nothing (Rule 45).

**What this decision does not settle, so it is not read as settling it:**

1. The vendor's pages say FPI is third-party data and do not say who owns SP+ (the "What the vendor's pages say" section above). The owner's choice is the only authority recorded for showing them; no legal assessment is made here.
2. The three questions the CBBD document's Decision 3 recorded (a public-facing form of the route, the admin-bearer route as "private caching", a few numbers per team as "reasonable portions") apply to CFBD in the same words and have not been put to the vendor.
3. Facts still unread or untried, each of which gates the build: the field shapes of `/ratings/elo`, `/ratings/srs`, `/ratings/core` and WEPA (option A) were not read; and whether the relay's existing `CBBD_API_KEY` authorises a CFBD operation has not been tried (one call spends quota from the shared 75,000-a-month pool).

The design the earlier section sets holds for all three: the relay serves ONE number per team as part of a board it already serves, small and purpose-built, never the vendor's array, the key stays server-side, the relay's cache and limiter are the only fetch path (Rule 78), a rank is forwarded as sent and nothing is computed (Rule 47), and "Data provided by CollegeFootballData.com." where a value is shown. Nothing is built by this entry.
