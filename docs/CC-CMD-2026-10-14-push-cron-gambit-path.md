# Claude Code Command — the push cron's live-game poll is refused by its own route

**Date:** 2026-10-14
**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Type:** B (dead path) — touches push, so ADR-002 Rule A applies
**Status:** **DONE 2026-10-19** — option 1 landed as `32f7b596`..`2ebddc86`. Deploy run 39194042279 is green, with the absence guard passing in it. All three done-condition probes pass. Session doc: `outbox/cc-session-2026-10-19-push-cron-gambit-path.md`. The client half is filed as jubilant-bassoon `docs/CC-CMD-2026-10-19-sw-score-change-has-no-producer.md`. One ADR-002 question stays open for the owner; see the correction under the ruling.

## What was measured

Found by the 2026-10-14 ESPN inventory (workflow `wf_e4283b41-c05`), then
checked against source at `ec97b3e`:

- `handleCron` polls, for each of the 8 entries in `SPORT_CONFIG`
  (`src/analytics-engine.js:46-53`),
  `${RELAY}/espn-gambit/apis/site/v2/sports/${cfg.path}/scoreboard`
  (`src/index.js` ~5517), and `if (!r.ok) continue`.
- `/espn-gambit/*` (`src/index.js` ~17337) refuses any path for which
  `espnGambitAllowed` is false, with 403 and
  `X-RELAY-Error: espn-gambit-path-not-whitelisted`.
- `espnGambitAllowed` (`src/index.js:908`) is
  `path.startsWith('/apis/v1/challenges/')`. Executed with node on the cron's
  paths: `/apis/site/v2/sports/basketball/nba/scoreboard`,
  `.../football/nfl/scoreboard`, `.../soccer/eng.1/scoreboard` all `false`.

So every poll is refused, every iteration `continue`s, and `live` stays empty:
the live-game half of the push heartbeat collects nothing. Since when is
UNMEASURED; the clone's history is shallow.

Even an allowed path would not help as written: `/espn-gambit` proxies
`ESPN_GAMBIT_BASE` (gambit-api-partner.fantasy.espn.com), not the site API
the path names.

## Why this is the owner's decision

The dead path is the one that would push live close-game notifications.
ADR-002 Rule A says the relay serves on pull and never pushes a value-based
alert unprompted. Restoring it could reopen exactly that question, so the
first decision is whether this loop should exist at all.

1. **Delete the loop** and its `SPORT_CONFIG` gates from the cron, if push of
   live games is not wanted. No behaviour changes, since it does nothing now.
2. **Repair it**: poll `${ESPN_API_BASE}` directly (the same host as
   `/v2/games`), after an ADR-002 review of what it pushes.
3. Leave it, and record why a loop that cannot succeed stays.

## Ruling, 2026-10-18 (owner, delegated: "go with Claude's best recommendations")

**Option 1. Delete the loop and its `SPORT_CONFIG` gates from the cron.**

Three reasons, and the third is the one that decides it.

1. **Deletion changes no behaviour**, because the loop already does nothing:
   every poll 403s on `espn-gambit-path-not-whitelisted`, every iteration
   `continue`s, `live` stays empty. It is the safest change available.
2. **Repair reopens a settled ruling for a feature nobody has missed.** Option 2
   requires an ADR-002 review of what the loop would push, and ADR-002 Rule A
   has already answered it: the relay serves on pull and never pushes a
   value-based alert unprompted. Restoring a value-based live-game push means
   relitigating that to regain something absent for an unmeasured period with
   no one noticing.
3. **Option 3 is the only genuinely bad choice.** `continue` on a 403 is
   indistinguishable from `continue` on "no live games". That is the Rule 99
   shape at system level — an absence wearing the costume of a value — and this
   path held that disguise long enough that nobody noticed, which is the
   evidence it would hold it again.

**Amendment to the done condition: delete it as a STATED absence.** A silent
removal leaves a future session to read the gap as an oversight and restore it.
Record, beside the code the deletion touches, one line saying that the
live-game half of the push heartbeat does not exist and why (ADR-002 Rule A,
and this ruling). The string check below then guards the decision and not only
the deletion.

## Correction, 2026-10-19 (CC, at dispatch; the ruling above is unaltered)

The ruling's second reason says ADR-002 Rule A "has already answered" a
late-and-close relay push. jubilant-bassoon `docs/ADR-002-CONTEXT.md`
**Rule B** says the opposite: the relay's boolean `latePhase && closeGame`
gates "remain free to trigger the existing `SCORE_CHANGE` push path directly,
exactly as before". The adversarial review of the deletion found this, and it
was confirmed against the ADR text.

- **The decision stands without that reason**, on reasons 1 and 3: deleting
  changed no behaviour, and a `continue` on a 403 that reads as "no live
  games" is the shape most likely to hide again.
- **The ADR-002 question is open, and it is the owner's.** Is a relay push
  gated by raw-state booleans permitted (Rule B), or is it an unprompted
  value-based alert (Rule A, as reason 2 read it)? Code comments do not settle
  patent-compliance questions (Rule 45). The stated-absence paragraph in
  handleCron records the disagreement and says a restore needs it resolved
  first.

## Done condition

Option 1: no `espn-gambit/apis/site` string in `src/`, the stated-absence note
present beside the deletion, and a deploy green.
Option 2: one cron tick's log shows at least one sport's scoreboard read with
HTTP 200, and the ADR-002 review is written down beside the code.

## Addendum 2026-12-06: the open question has a prompt, an unknown licence, and two errors in its source document

**Status of the question:** unchanged. OPEN, and the owner's (the Correction of 2026-10-19 above). This addendum restores no push, undoes no ruling, and gives no legal view (Rule 45: for a human). It records what was measured on 2026-12-06 so the owner can decide on facts.

**The prompt (owner, 2026-12-06).** A screenshot of a push alert from The Athletic. Read from the image: title "North London derby chaos" with an alarm emoji; body "Gabriel has levelled the score for Arsenal against Tottenham. It's down to the wire. Follow live" with an arrow emoji. The owner's point: FIELD is told an alert of this kind cannot be built, and it is not known what agreement The Athletic or the New York Times has with the patent holder, so whether the same standard applies to them is unknown. Read that way, the alert is no evidence either way; it is a prompt to settle the question below.

**BUILD-ON-A (searched by content, 2026-12-06).** `grep -rIl -E "9,421,446|9421446|RUWT LLC|RUWT, LLC" field-relay-nba/docs jubilant-bassoon/docs field-laboratory/docs` names 11 files (the ADR-002 documents, `CC-CMD-2026-07-06-adr002-doc-correction.md`, `CC-CMD-2026-07-07-adr002-full-consistency-pass.md` and four others). The claim 1 text is already embedded in the full-consistency pass. Nothing here undoes any of them. In those 11 files no line mentions a licence; two mention counsel (`jubilant-bassoon/docs/ADR-002-CONTEXT.md:143`, "Counsel was not consulted", and `docs/outbox/cc-adr002-full-consistency-pass-2026-07-07.md:141`, "a matter for counsel").

### Probe block (all run 2026-12-06, read-only)

| fact | command | result |
|---|---|---|
| the patent's identity | fetch of `https://patents.google.com/patent/US9421446` | title "Rating system for identifying exciting sporting events and notifying users"; filed 2008-11-19; granted 2016-08-23; inventor Mark Phillip |
| the source doc's gloss is wrong | `grep -n "Real-time User Watch-Time" jubilant-bassoon/docs/ADR-002-CONTEXT.md` | line 13 glosses the patent as "Real-time User Watch-Time"; that string is not the title above |
| who holds it | web search summary of the Google Patents record | "Ruwt LLC", from an assignment record, with Google's own caveat that assignees may be inaccurate. NOT in the page text fetched above, so second-hand until the USPTO assignment record is read |
| the doc's summary of the claims | `ADR-002-CONTEXT.md:17-27` against claims 1-16 as fetched | the doc's fourth element is "Displays a recommendation (watch/skip/switch)". Claim 1 ends in a notification that the interest level value "has escalated to" the threshold; the word "recommendation" does not occur in claims 1-16 (read by eye, not counted). `ADR-002-CONTEXT.md` Rule F ("functions as a watch recommendation") therefore rests on the doc's paraphrase. Claims of the '427 and '326 were not read |
| Rule F bears on this question and the Correction does not name it | `grep -n "Rule F" docs/CC-CMD-2026-10-14-push-cron-gambit-path.md`, run before this addendum was appended | no match; `ADR-002-CONTEXT.md:240-244` says a relay-side "close game" push flag is not permitted. So three rules are in tension: B permits a boolean-gated push, A and F refuse it |
| any public docket naming RUWT | `outbox/ruwt-docket-probe-2026-12-06.json` | 0 results for party name, case name and "9,421,446" in the RECAP archive; the control (a known patent plaintiff) returned 102, so the probe can find a party. **Coverage: the RECAP archive only, exact string only** (Rule 91). The 24 results of a bare full-text "RUWT" query were all read (`outbox/ruwt-docket-24-results-2026-12-06.json`, 10 + 10 + 4 over three pages): the token is in a document text layer in every one (mostly scanner noise; #5 and #20, arguably #2, are address lines; #10 is a mangled word), in no party list and no case name. Per result I read the header, parties, matching entry and a ~100-character snippet, not the documents |
| any licence | web search, twice, plus the docket probe above | nothing found. Licences are not docketed, so this is not evidence that none exists |

### Tasks

1. **Owner decision (the one that gates everything else).** Three questions, none decided here: (a) is a relay push gated by raw-state booleans (late and close) permitted (Rule B) or refused (Rules A and F)? (b) does the owner want the licence and claim-reading questions put to counsel, with this addendum and the screenshot as the brief? (c) is a live-game push, if permitted, to be user-opted-in (the `my_teams` channel) or for every subscriber? Done when: the owner's answer to each is written under this heading with its date.
2. **Correct the source doc, on the owner's word.** `jubilant-bassoon/docs/ADR-002-CONTEXT.md` line 13 (the gloss) and lines 17-27 (the fourth element), each against the patent text as fetched above. Not done here: that file records the owner's rulings, and the owner has not been asked. A documentation-only change with its own commit, following the precedent of `CC-CMD-2026-07-06-adr002-doc-correction.md`. Done when: `grep -n "Real-time User Watch-Time" docs/ADR-002-CONTEXT.md` returns nothing and the element list quotes the claim.
3. **Confirm the assignee from the USPTO record**, not a search summary: the assignment record for 9,421,446, 9,744,427 and 10,328,326. Done when: the three assignees are written in this file with the record's URL.

### Not in scope

Restoring any push; reading any outlet's licence terms; a view on whether the Athletic alert falls within any claim; a view on the age or term of the patents (counsel).
