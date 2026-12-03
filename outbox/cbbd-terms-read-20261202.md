# CBBD terms and docs read, 2026-12-02

Rule 45 binds this document: it makes **no legal assessment** and certifies nothing. The vendor's words are quoted so that a human can judge them. Rule 73: every claim carries its URL, tool and date. Rule 91: the coverage is stated below. Written because the owner asked on 2026-12-02: "Please read collegebasketballdata.com". This is the source document for CBBD (terms read and quoted, with a date), in the form of `outbox/aflw-source-read-20261122.md`.

## What was read, and how

| page | URL | tool | read |
|---|---|---|---|
| Terms of Use | https://collegebasketballdata.com/terms | `mcp__Exa__web_fetch_exa`, text of the whole page (the page ended at section 14; the 40,000-character cap cut nothing) | 2026-12-02 |
| Usage and access | https://api.collegebasketballdata.com/usage-and-access | same | 2026-12-02 |
| Authentication | https://api.collegebasketballdata.com/authentication | same | 2026-12-02 |

**Not read:** the API tiers page (the usage page says it "is the source for current access levels, limits, and pricing"), the community Discord, the per-operation API reference, the account pages, any CollegeFootballData.com page. This session's sandbox cannot reach the host directly (`getaddrinfo ENOTFOUND collegebasketballdata.com`, 2026-12-02), so the fetch tool's copy is what was read, and the page can change: its section 13 says "Changes will be posted on this page with a revised effective date".

## Terms of Use, "Effective date: August 12, 2026" (verbatim)

Preamble: "Commercial use is permitted. Your subscription tier determines your API usage quota, not whether you may use the API commercially. You do not need separate written permission solely because an application is paid, subscription-based, advertising-supported, affiliate-supported, or used by a business. The quota pool is shared across CFBD and CBBD."

**1. Definitions**

- "API Data or Raw Data: Factual data, fields, records, files, and responses delivered by an API, including stored or normalized copies that retain substantially the same informational content."
- "Derived Outputs: Independently created analyses, visualizations, models, model weights, rankings, predictions, projections, summaries, and other outputs produced by transforming, interpreting, or combining API Data, rather than reproducing a substantial portion of the Raw Data."
- "Redistribution: Providing API Data itself to a third party as a standalone dataset, bulk download, raw feed, database mirror, substitute API, or substantially equivalent data service. Reasonable display and ordinary exports permitted by Section 4 are not Redistribution."

**2. API Access and Key Security**

- "API keys are non-transferable and may be used only by the individual or organization to whom they are issued."
- "You are responsible for securing your key. Keep it in server-side configuration and do not expose, transfer, publish, or embed it in a public repository, browser bundle, mobile app, or other client-side code."
- "You may not give third parties direct or programmatic access to your key or to stored raw API responses."

**3. Subscription Tiers, Quotas, and Platform Access**

- "Requests to CFBD and CBBD count against the same shared quota pool for your subscription tier. API keys remain subject to any published rate limits, endpoint access, and other restrictions. Exceeding the shared quota or another usage restriction may result in temporary or permanent suspension of access."

**4. Commercial Use and Permitted Uses** ("Subject to these Terms, the shared quota pool, and any other expressly listed usage limits, you may:")

- "use API Data in free or paid websites, applications, dashboards, newsletters, research products, client work, and internal business tools;"
- "privately cache, store, normalize, and retain API responses;"
- "display reasonable portions of factual API Data as part of a larger product;"
- "perform historical analysis, backtesting, feature engineering, and model training;"
- "publish and commercialize independently created analyses, models, model weights, predictions, projections, rankings, visualizations, and other Derived Outputs;"
- "export ordinary reports, query results, and Derived Outputs that do not function as a bulk copy of API Data; and"
- "retain API Data retrieved while your access was active in a private historical corpus after API access or a subscription ends, while continuing to comply with these Terms."
- "Server-side caching and scheduled polling are encouraged when they reduce unnecessary API traffic. Scraping, excessive polling, or activity that degrades the Services is prohibited."

**5. Prohibited Redistribution** ("You may not:")

- "sell, sublicense, publish, or provide API Data as a standalone dataset or bulk download;"
- "operate a raw feed, public database mirror, proxy, substitute API, or substantially equivalent data service;"
- "give customers direct or programmatic access to stored raw API responses;"
- "expose, transfer, publish, or embed an API key in public or client-side code;"
- "use multiple accounts or other methods to circumvent quotas or access restrictions; or"
- "represent API Data as official data from the NCAA, a conference, a school, a league, or another third party."

**6. Attribution:** "Attribution is appreciated but not required. When practical, we recommend “Data provided by CollegeBasketballData.com.” If an Application uses both platforms, we recommend “Data provided by CollegeFootballData.com and CollegeBasketballData.com.”"

**8. Third-Party Rights:** "Nothing in these Terms grants rights to team, conference, tournament, or league names as trademarks; logos; player names or likenesses; broadcast content; photographs; video; audio; or any other third-party intellectual property. You are responsible for obtaining any rights your Application requires."

**12. Enforcement and Termination:** "Rad Sports Analytics LLC may revoke or suspend API access without notice for abuse, violation of these Terms, nonpayment where applicable, or behavior that negatively affects a platform, its users, or its infrastructure."

**14. Contact:** "Questions may be sent to admin@collegefootballdata.com or discussed in the community Discord."

## Docs, verbatim

- Usage and access: "`429` with `Monthly call quota exceeded.` means your shared balance is empty. Pause metered requests. Use the advertised reset time as a guide and call `/info` to confirm that calls are available again." and "`429` with `Too many concurrent requests for this endpoint.` means the endpoint has reached its in-flight limit for your key. Wait for active requests to finish, then retry." and "Requests to `/info` appear in usage history and consume no calls." and "Metered responses include the `X-CallLimit-Remaining` header."
- Authentication: "Treat an API key like a password. Do not commit it, place it in a URL, or include it in a public browser application. Use environment variables or your deployment platform's secret storage, and add the header from server-side code."

## What this repository did, clause by clause

| clause | what the repository did before | what it does now |
|---|---|---|
| section 2 and section 5: no third-party programmatic access to stored raw responses; no proxy, no raw feed | `GET /cbbd/*` was a public route (CORS `*`, no credential) that returned the vendor's answers as sent, from KV on a hit | the route answers only the admin bearer (`FIELD_MCP_SECRET`): anyone else gets a 401 `cbbd-unauthorized` before the allow-list, the cache, the limiter or the vendor is touched (`src/index.js`, the `/cbbd/` block; `scripts/check-cbbd-proxy.mjs` R25, 10 refusal cases and a positive control; `scripts/mutate-cbbd-proxy.mjs`, the gate mutants) |
| section 2, section 5 and the Authentication page: key in server-side configuration, never in a URL or client code | the key exists as the GitHub secret `CBBD_API_KEY`, is pushed to the Worker by `deploy.yml`, and is sent as a Bearer header only | unchanged. `scripts/check-cbb-sinks.mjs` keeps the key (and now the admin bearer) out of every artifact, line of output and URL, and `scripts/mutate-cbb-sinks.mjs` proves it |
| section 4: private caching, server-side caching encouraged | KV cache keyed by the vendor URL, TTL by route | unchanged |
| section 3 and section 4: shared quota, no excessive polling | allow-list of paths and of one parameter, `CBBD_RATE` limiter, a ceiling computed from the table | unchanged |
| usage page: two different 429s | any vendor 429 was remembered for 600 s | the vendor's own text is read to tell them apart (never forwarded, stored or logged): only the quota text earns 600 s; every other 429 (the concurrency text, a text the docs do not name, an empty or unreadable body) gets 60 s, KV's floor. The first version made the unknown the quota and was measured wrong the same day: an unnamed 429 for `/scoreboard` at 15:29Z was remembered 600 s while the account had 74,978 of 75,000 calls and the vendor answered 200 at 15:34Z |
| section 6: attribution | none (nothing on the page shows a CBBD value) | the recommended line is recorded in `docs/CC-CMD-2026-12-02-cbb-client-step-2.md` for any CBBD-sourced value the page will show |
| section 5 last bullet and section 8 | not applicable: no client surface yet | recorded in the same CC-CMD: nothing may be labelled as NCAA, conference or school data; the Terms grant no rights to names, logos or likenesses |

## Not decided, for a human (Rule 45)

1. Whether the public form of `/cbbd/*` (live from the first deploy on 2026-12-02 until this change) was within the Terms. The words "proxy" and "programmatic access to stored raw API responses" are in sections 2 and 5; this document does not say whether they apply.
2. Whether an admin-bearer route that only the owner's own workflows read counts as "privately cache" under section 4.
3. Whether the Step 2 design (a small purpose-built value on a board the relay already serves, not the vendor's array) counts as "reasonable portions of factual API Data as part of a larger product" or as a Derived Output.

As quoted in `outbox/precedents-source-clearance-2026-11-26.md` (rules/P01), the project's Rule 45.3 asks for two things before a source is used: the terms read and quoted in a dated source document (this file), and the owner's informed, explicit decision on what is ambiguous. The second is NOT on file for CBBD. The closure of the public route is the default that does not depend on that decision. The vendor's published contact is section 14's admin@collegefootballdata.com.

## The owner's decision on file (Rule 45), added 2026-12-03

This section is appended and nothing above it was changed. For what the owner's words below cover, it governs over "The second is NOT on file for CBBD" and the "Not decided" list above, which were true when written on 2026-12-02.

**What was put to the owner** (the session's chat, 2026-12-02; times are the transcript's):
- 17:01Z, the assistant: "Not decided (Rule 45): whether the earlier public route broke the terms. The clauses and three questions for a human are in `outbox/cbbd-terms-read-20261202.md`."
- 17:03Z, the owner pasted a summary of the Terms that ends "CBBD/CFBD is GREEN for commercial use—as long as field-relay-nba normalizes/caches it server-side rather than exposing a raw public proxy."
- 17:04Z, the assistant: "I didn't assign that label and don't endorse it (Rule 45). The condition the summary states, no raw public proxy and normalized values only, matches what is deployed. Accepting the label is your call; say so in one line and I record it."
- 17:11Z, the assistant put options A, B and C; C was "B plus one CBBD value per card, with the "Data provided by CollegeBasketballData.com." line". The CC-CMD's table row C adds "and the Rule 45 question above answered by the owner" (`docs/CC-CMD-2026-12-02-cbb-client-step-2.md`).
- 11:58Z, 2026-12-03, the assistant, answering the owner's "What are the other two questions?": questions 2 and 3 as written in "Not decided, for a human (Rule 45)" above, word for word, each with the clause it turns on (section 4, "privately cache, store, normalize, and retain API responses;" for question 2; section 4, "display reasonable portions of factual API Data as part of a larger product;" and the section 1 definition of Derived Outputs for question 3), and the first sentence of question 1. It made no legal assessment, and it ended: "Next step: if "accepted" was meant to cover all three, say so in one line and I'll edit the record and the HANDOFF line to say it (about 5 minutes, docs only). If not, the three stay as recorded."

**The owner's words, verbatim and dated:**
1. About 17:27Z, 2026-12-02 (as that CC-CMD records it): "C, for major and mid-major conferences. No one's in trouble for anything, but we do need to get CBBD (source) up and running, what would you like to see for cbb (sport)?"
2. 17:43Z, 2026-12-02, in the plan the owner supplied, under "Architecture & Compliance Guardrails":
   > **Terms of Use Compliance (§2, §4, §5, §6, §8)**:
   > - `/cbbd/*` is locked behind **`FIELD_MCP_SECRET`** (admin/MCP bearer only; public/browser callers get `401`).
   > - Public clients (`field-tonight`, `jubilant-bassoon`) consume **normalized FIELD objects** (`/context/date`, `/v2/games?sport=cbb`) with small per-side derived/forwarded CBBD values—never a raw bulk dump or passthrough proxy.
   > - Attribution `"Data provided by CollegeBasketballData.com."` is displayed on the `cbb` group (§6); no logos/trademarks (§8).

   and, in the same plan: "Step 2 (`field-tonight` + `/context/date` seeding with CBBD enrichment) is approved and in progress under **Option C + Conference Set 2**."
3. 02:40Z, 2026-12-03: "Already accepted attribution per rule 45"
4. 12:09Z, 2026-12-03, in reply to the 11:58Z question above: "Yes"

**What the repository holds to those words** (checked 2026-12-03): `/cbbd/*` answers only the admin bearer (the table above; R25); the board carries `cbbd` per side (`conference`, `netRating`, `netRank`), forwarded as sent, with the credit line (`HANDOFF.md`, "Built (relay)"); the deployed field-tonight page carries the credit line once, on the CBB group (`field-tonight/outbox/tonight-slate-probe-latest.json`, `$.page.cbb.credit`, probed 2026-12-03T01:08Z, site version `c42d051`).

**Reading recorded here (updated 2026-12-03 after the 12:09Z reply).** The owner's words are recorded as the owner's decision under Rule 45, in the owner's words, and this document makes no legal assessment of the Terms. At 12:09Z the owner answered "Yes" to the 11:58Z question whether "accepted" in the 02:40Z words was meant to cover all three questions in "Not decided, for a human (Rule 45)" above: (1) whether the public form of `/cbbd/*` was within the Terms; (2) whether an admin-bearer route that only the owner's own workflows read counts as "privately cache" under section 4; (3) whether the Step 2 design counts as "reasonable portions of factual API Data as part of a larger product" or as a Derived Output. The decision on file is therefore the owner's "accepted" under Rule 45, recorded as covering each of the three. The questions stay in that list as written, and this document gives no answer to any of them.

> Was (written after the 02:40Z words, before the 12:09Z reply): The 02:40Z words are recorded as the owner's decision under Rule 45, in the owner's words, and this document makes no legal assessment of the Terms. It does not map the words onto questions 1 to 3 above: the 02:40Z words name attribution; the 17:43Z block states the design that questions 2 and 3 describe; the 17:27Z words are quoted with no reading, and none of the three statements names the earlier public form (question 1). If the owner means "accepted" to cover all three, one line from the owner and this paragraph is edited to say so.

**Form.** No separate ADR was written: the owner's own 17:43Z text carries the compliance statement. An ADR-004-format record (scope limits, risks acknowledged, re-evaluation triggers) can be drafted from this section if the owner wants one; it would count only after the owner confirms it.
