# ADR-005: ESPN's unofficial API stays, as a recorded tolerance with a standing flag, 2026-12-05 (scope and triggers confirmed by the owner)

**Status:** ACCEPTED by the owner's reply "C", 2026-12-05, **as a tolerance with a standing flag, not a clearance.** ADR-002's removal line for ESPN is **deferred, not superseded and not executed.** **The scope limits and re-evaluation triggers below were Claude's recommendations, set under the owner's delegation of 2026-12-05** ("for status line, go with claude's best recommendations and state what they are") **and were CONFIRMED UNCHANGED by the owner the same day** (reply "yes, no, yes" to three questions; the third was "do you confirm or change the scope and triggers", answered "yes", see HOW IT WAS REACHED for the reading). The wording is Claude's; the confirmation is the owner's. The scope is exactly what the census of 2026-12-05 found and nothing wider.
**Decision class:** Source-clearance gate per Rule 45.3 (`jubilant-bassoon/STANDARDS.md` Rule 45, LEGAL-GATE-A, 2026-05-29: "Not reversible without Jeff's approval (ADR-class)"). Not a legal opinion; Claude is not a lawyer and makes no legal assessment.
**Supersedes:** nothing. It annotates, and does not edit, ADR-002 Source Cleanup (Drive `1exp7zmdtiADes-8pA9QaLJum1m1EigbsfrXLQxyJdvM`). It supplies the Rule 45.3 record that the documents citing an "ESPN accepted-risk ADR" (2026-05-30 and 31) pointed to and that was not found (`outbox/espn-rule45-decision-page-2026-12-05.md`, "What the record does not hold").
**Recorded by:** Claude (an AI assistant), on the owner's explicit reply, **after** ESPN was already in use (ADR-002 of 2026-05-29 calls it "the live spine"), the same sequence ADR-004 records for aflapi: this is the correction, not a retroactive approval of the sequence.
**Template:** ADR-003 (stats.nba.com, Drive id `1XUPoayJUTh2Ki_DYXgw8uOAYZoGtpDt2c7510vGq64w`, 2026-06-01) and ADR-004 (`outbox/ADR-004-aflapi-afl-com-au-source-acceptance-2026-11-27.md`). **Number:** ADR-005 is the next free one (no match for ADR-005 in the five repos or in Drive, searched 2026-12-05).

## DECISION

ESPN's unofficial JSON endpoints (`site.api.espn.com`, `site.web.api.espn.com`, `sports.core.api.espn.com`; no key, no contract, no published API terms) **stay in use as they are today**, as a decision of the owner rather than a silent tolerance, **with the flag kept**. ADR-002's AUTHORIZED REMOVALS line, "ESPN unofficial API (no grant) — the live spine; remove after the live layer is re-pointed", is **deferred**: its Condition 3 (re-point first, then remove) is unchanged and nothing here executes or retires it.

## HOW IT WAS REACHED

- **The question put to the owner (2026-12-05, `outbox/espn-rule45-decision-page-2026-12-05.md`):** A, accept named uses; B, execute ADR-002's removal; C, "Record that ESPN stays as it is, as a decision, with its flag."
- **The owner's reply (verbatim, the whole message):** "C"
- **The owner's second message (verbatim, the whole message, 2026-12-05, after the terms had been read and the draft written):** "we're wasting time going over ESPN terms over and over and over, search docs on drive and repos. for status line, go with claude's best recommendations and state what they are"
- **Reading recorded here:** "C" is the Rule 45.3(b) decision. The second message delegates the open fields (the status wording, the scope limits, the triggers) to Claude's recommendation. That is a delegation of wording, **not** a second accept: ADR-004's header records that a source choice made on the delegation "Go with Claude's best recommendations" alone was NOT treated as the Rule 45.3(b) decision. Here the accept is the owner's own "C"; only the details rest on the delegation, and they are labelled so.
- **The owner's third message (verbatim, the whole message, 2026-12-05, after this ADR was committed as `3efe761` and put to the owner):** "yes, no, yes". It answers the three questions Claude's message put, in the order that message put them: (1) "Is 'FIELD has only ever had one user' still true now that field-tonight is a public site?" **yes**; (2) "Does any written permission from Disney or ESPN exist?" **no**; (3) "do you confirm or change the scope and triggers above?" **yes** (confirm, no change named). **The reading is by position.** The reply does not name the questions, and the ADR's own OPEN list (before this edit) put them in a different order; if the owner meant a different mapping, this paragraph and the two it feeds (Risk 3, Risk 5) are wrong and the owner's correction replaces them.
- **What the owner had been shown before "C":** the decision page (the record's quotes, the five-repo census, the three options and what each touches, what was not measured). **What the owner had NOT been shown before replying:** the terms quotes (read afterwards, `outbox/espn-terms-read-2026-12-05.md`) and the written text of this ADR.

## TERMS LANGUAGE (verbatim, read 2026-12-05; the URL, tool and coverage are in `outbox/espn-terms-read-2026-12-05.md`)

**No page read names `site.api.espn.com` or `sports.core.api.espn.com`.** The nearest text is the Disney Terms of Use (United States, "Last Updated: May 24, 2024"), whose preamble lists ESPN among the brands of "Disney Products":
- 2.B(viii): "use the Disney Products for any commercial or business-related use or build a business utilizing the Disney Products, or engage in any activity to enable third parties to engage in any of the foregoing activities, in each case whether or not for profit;"
- 2.B(x): "access, monitor, copy or extract the Disney Products using a robot, spider, script, or other automated means, including, for the avoidance of doubt, for the purposes of creating or developing any AI Tool, data mining or web scraping or otherwise compiling, building, creating or contributing to any collection of data, data set or database ..."
- 3.H: "Except as expressly licensed, we do not allow uses of the Disney Products ... that are commercial or business-related".

Whether the API hosts are "Disney Products", and how these clauses read against each use below, is **not settled** by the pages read and is not assessed here.

## RISKS ACKNOWLEDGED

1. **The text is restrictive in wording and addressed to the Disney Products generally.** The record's own label for ESPN since 2026-05-29 is "RED (commercial)" (matrix row, assistant-written); that label is kept as the flag below and is not endorsed as a legal grade.
2. **Storage.** ESPN-sourced data is stored: the runner mirror's D1 table `espn_core_mirror` (in `ARCHIVE_DB`) and R2 schedule files built from ESPN's core API. How much other ESPN-derived data `ARCHIVE_DB` retains was **not measured** (the decision page lists it under "Not measured"; a D1 count would say). This is database storage, as in ADR-004 and unlike ADR-003.
3. **Commercial.** Rule 45.2(c): commercialising or monetising materially raises the risk; 45.2(d): a qualified attorney before any commercial launch. ADR-002's context sentence is "FIELD has only ever had one user (Jeff). It has never been distributed, published, or used commercially". On 2026-12-05 the owner answered that it **is still true** ("yes", by the reading above). That is the owner's statement; Claude did not measure who visits `field-tonight.jeffunglesbee.workers.dev`, a deployed site at a public address, and does not claim to know. Trigger 1 is therefore not met as of that answer.
4. **Unsupported, undocumented endpoints.** No contract, SLA, schema or stability promise. The core API already answers 403 to the Worker's egress (2026-11-19 ruling: read it from GitHub runners and mirror to D1).
5. **No written permission exists**, by the owner's answer of 2026-12-05 ("no", by the reading above). 2.B opens "without our express written permission"; none was looked for in the repos or Drive by Claude, and none is claimed.
6. **The sequence.** ESPN was in use before any Rule 45.3 record for it existed. This record is the correction, not a retroactive approval.

## SCOPE LIMITS (Claude's wording; confirmed unchanged by the owner, 2026-12-05)

This ADR applies ONLY to the uses the census of 2026-12-05 found (`outbox/espn-use-census-2026-12-05.txt`; coverage and gaps in the decision page):
- The relay's reads of the three ESPN hosts above, cached (16 routes declare an ESPN host in the provenance manifest; at least 4 more read only the mirror)
- The runner mirror of the core API into D1 (`espn_core_mirror`), under the owner's 2026-11-19 ruling
- field-tonight's R2 schedule builder and the relay's `/uefa/schedule/{slug}`
- The client's direct reads, and the two fantasy routes
- Laboratory and playground tooling that reads ESPN as an analysis input, and the stored copies above (the mirror, R2, and whatever ESPN-derived data the archive holds). **Recommended IN:** the gate attaches to the source, and leaving CI-only readers out would leave uses of the same source with no record.
- The journalism routes that declare an ESPN host in the manifest (`/journalism/run`, `/journalism/context-probe`), as built

This ADR does NOT cover (each needs its own Rule 45 review, per ADR-002 Condition 2):
- Any new ESPN host, endpoint family or sport beyond the census
- Redistribution of raw ESPN payloads to third parties, a public raw-data feed, a proxy or substitute API built on ESPN
- Scraping espn.com pages (the census covers JSON endpoints only)
- Training or fine-tuning any model on ESPN content
- Commercial use of any kind

## WHEN THIS ADR TRIGGERS RE-EVALUATION (Claude's wording; confirmed unchanged by the owner, 2026-12-05)

Mandatory re-evaluation events. This ADR is then suspended pending the owner's decision; the default response is to add no new ESPN use and ask the owner (**no one-step switch-off exists for ESPN and none is built here**; removal is option B, a re-point of the live layer, not a switch):
1. First revenue event in FIELD (any direct sale, ad, sponsor, paid subscription), any public distribution beyond the present use, or a pricing or business-model change
2. Any contact from Disney or ESPN about this use
3. The Disney Terms of Use "Last Updated" date changes from May 24, 2024, or ESPN publishes an API programme or terms that name these hosts. **Annual check minimum: by 2027-12-05.**
4. ESPN blocks or challenges a read path in a way that recovery would need a workaround beyond the existing runner mirror
5. Any proposal to widen the scope above, or a clean-grant real-time multi-sport scores source becoming available (ADR-002's own precondition for removal, which then makes B possible)

## ALTERNATIVE PATHS NOT TAKEN

- **A, accept named uses:** differs from C only in whether a trigger ends the tolerance; the owner chose C, and this ADR carries triggers anyway.
- **B, execute ADR-002's removal:** the only option that follows ADR-002 as written. It needs a replacement live layer; the 2026-05-29 plan says none that is free, clean-grant, real-time and multi-sport exists. Not chosen, so not planned or priced.

## RELATED RULES AND DOCS

Rule 45 (no legal assessments; 45.3 gate), Rule 73 and Rule 91 (claims carry date, method and coverage), ADR-002 (Drive id above), ADR-003, ADR-004, `outbox/espn-rule45-decision-page-2026-12-05.md`, `outbox/espn-terms-read-2026-12-05.md`, `outbox/espn-use-census-2026-12-05.txt`, `docs/CC-CMD-2026-10-14-espn-host-flip.md` Task 5.

## EXPLICIT ACCEPT-THE-RISK STATEMENT (Rule 45.3, as recorded)

On 2026-12-05 the owner, Jeff Unglesbee, replied "C" to the question of whether to accept named ESPN uses (A), execute ADR-002's removal (B), or record that ESPN stays as it is as a decision, with its flag (C). By that reply the owner chose to keep using ESPN's unofficial endpoints as they are used today, understanding, as put to the owner before the reply, that this is not a legal opinion, that no page read names the API hosts, and that the record's own label for ESPN is RED (commercial). This is a record of the owner's reply. It did not attest that the owner had read the written text of this ADR.

On the same day the owner answered "yes, no, yes" (reading in HOW IT WAS REACHED): the one-user statement still holds, no written permission exists, and the scope limits and triggers stand as written. This did not attest that the owner re-read the whole text; it is a record of the three answers.

Recorded by Claude on the owner's explicit "C" reply and the "yes, no, yes" answers, 2026-12-05.

## OPEN, THE OWNER'S

Resolved 2026-12-05 by the owner's "yes, no, yes" (reading in HOW IT WAS REACHED): item 1 (scope and triggers confirmed), item 2 (one user: still true), item 3 (written permission: none exists).

Still open, and not blocking:

4. Whether to annotate ADR-002's removal line in Drive itself ("deferred by ADR-005"). This record does not edit ADR-002.
