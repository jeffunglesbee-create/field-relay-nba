**SUPERSEDED 2026-12-05 by `outbox/ADR-005-espn-unofficial-api-tolerance-2026-12-05.md`, which sets the status line, scope and triggers as Claude's recommendations on the owner's delegation. This draft is kept for the record only.**

# DRAFT: ESPN's unofficial API stays as it is, recorded with its flag

**Status:** *(the owner's line; the drafter does not set it)*

Rule 45 binds this draft: nothing in it is a legal assessment. The wording of an ADR-class record is the owner's ("Class: ADR — not reversible without Jeff's approval", ADR-002, Drive `1exp7zmdtiADes-8pA9QaLJum1m1EigbsfrXLQxyJdvM`). Everything under a heading marked **PROPOSED** is the drafter's, for the owner to keep, change or strike. Nothing here edits ADR-002.

## Decision (the owner's words)

On 2026-12-05, asked to pick A (accept named ESPN uses), B (execute ADR-002's removal) or C ("Record that ESPN stays as it is, as a decision, with its flag"), the owner replied: **"C"**. That is the whole reply. No scope list, no review trigger and no wording came with it, so each of those below is a proposal.

## Context (quoted, with date and source)

- ADR-002 Source Cleanup, 2026-05-29, "Status: ACCEPTED (Jeff)": under AUTHORIZED REMOVALS, "ESPN unofficial API (no grant) — the live spine; remove after the live layer is re-pointed." Condition 3: "Live metrics are re-pointed through the provider abstraction BEFORE ESPN is removed, so the app never breaks mid-migration." Context sentence: "FIELD has only ever had one user (Jeff). It has never been distributed, published, or used commercially, so the restrictive clauses in source terms have not been triggered in practice."
- The matrix row, 2026-05-29 (assistant-written): "RED (commercial). No public API and no terms granting use of the JSON endpoints ... governed only by ESPN's general Terms of Use (no automated/derivative grant)."
- 2026-11-26 survey (assistant-written): "Treatment of ESPN has been tolerance with a standing flag. ... I found no ESPN-specific ADR or accept-the-risk text in Drive."
- Terms read 2026-12-05 (`outbox/espn-terms-read-2026-12-05.md`): Disney Terms of Use, "Last Updated: May 24, 2024", 2.B(viii) "use the Disney Products for any commercial or business-related use or build a business utilizing the Disney Products ... whether or not for profit"; 2.B(x) "access, monitor, copy or extract the Disney Products using a robot, spider, script, or other automated means ... data mining or web scraping or otherwise compiling, building, creating or contributing to any collection of data, data set or database"; 3.H "Except as expressly licensed, we do not allow uses of the Disney Products ... that are commercial or business-related". Whether the API hosts are "Disney Products", and how these clauses read against each use, is not settled there.

## Scope (PROPOSED, from the census of 2026-12-05, `outbox/espn-use-census-2026-12-05.txt`)

1. The relay's reads of ESPN (16 routes declare an ESPN host; at least 4 more read only the mirror), cached.
2. The runner mirror of the core API into D1 (`espn_core_mirror`), under the owner's 2026-11-19 ruling on how the relay reaches that host.
3. field-tonight's R2 schedule builder (`/uefa/schedule/{slug}`).
4. The client's direct reads, and the two fantasy routes.
5. Laboratory and playground tooling, and stored copies (the archive, the mirror, R2): **undecided whether Rule 45.3 reaches them; the owner decides.**

## The flag (PROPOSED wording)

ESPN stays flagged **RED (commercial)**, as the 2026-05-29 matrix labelled it, with the terms of 2026-12-05 quoted above as the reason on record. The label is the matrix's, not a finding of this draft.

## ADR-002's removal line (PROPOSED annotation)

"Deferred by the owner's decision of 2026-12-05 (C); not executed, not superseded. Condition 3 (re-point before removal) is unchanged."

## Review trigger (the owner picks; none is chosen here)

Candidates, at most five, none measured as better than another:
1. A date.
2. The Disney Terms of Use "Last Updated" date changes from May 24, 2024.
3. Any contact from Disney or ESPN about FIELD's use.
4. A source with a clean grant for real-time multi-sport scores becomes available (ADR-002's own precondition for removal).
5. FIELD gains a user other than the owner, or is used commercially (ADR-002's own context sentence stops being true).

## Left open

- Whether ADR-002's context sentence ("only ever had one user") is true today: **not measured**. field-tonight is a deployed site at a public address.
- Whether any written permission from ESPN exists: not looked for.
- Whether the matrix's 2026-05-29 reading of the terms was the same text: not shown.
