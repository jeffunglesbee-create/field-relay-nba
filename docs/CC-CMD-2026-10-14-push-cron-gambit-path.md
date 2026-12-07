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

### Update 2026-12-06 (later): the documentation search, and what the record supports about B versus A and F

**The prompt (owner, 2026-12-06).** "First, search docs on drive and repos for all previous RUWT documentation, then, which is more legally defensible, B, or A and F?" B is Rule B's boolean gates (`jubilant-bassoon/docs/ADR-002-CONTEXT.md:166`). A and F are Rule A (`:150`) and Rule F (`:201`, the push-flag text at `:240-244`). The owner's question is a legal one; Rule 45 applies, so this section states what the record contains and what each side rests on, and does not rule.

**Coverage (Rule 91: what was searched, and what was not).**

| store | method | result | not covered |
|---|---|---|---|
| five repos at HEAD | `git grep -l RUWT HEAD` per repo (field-playground excludes `outbox/artifact-under-test-*`, which is boilerplate noise) | field-laboratory 19 files, field-playground 15, field-relay-nba 49, jubilant-bassoon 71, field-tonight 6 = **160**; the patent number (`9,421,446` or `9421446`): 1, 0, 9, 14, 1 = **25** | the 160 files were listed, not each read |
| five repos, same-line pairing | `git grep -liE 'RUWT.*licen[cs]\|licen[cs].*RUWT'` | 3 files, all in field-relay-nba and all written today (this CC-CMD, the Drive-upload ledger line naming today's session doc, the docket manifest); **0 pre-existing** | a licence mentioned on a different line from RUWT is not matched |
| five repos, history | `git log --all -i -G'RUWT.*licen[cs]\|licen[cs].*RUWT'` for commits dated 2026-01-01 to 2026-12-05 (jubilant-bassoon: no start date), after unshallowing | field-laboratory 0, field-playground 0, field-relay-nba 0, field-tonight 0, jubilant-bassoon 0 (all 10,175 commits, no start date, before 2026-12-06; the first attempt timed out at 270 s and the rerun with a 1,500 s limit exited 0 with no output) | the same one-line pairing as above |
| Drive | `fullText contains 'RUWT'`, two result pages read (the first listed 5 titles earlier in the session, the second 50); a further page token remained | at least 55 titles; the total was not counted | titles only for all but the four read below |
| Drive, two targeted queries | `RUWT` with any of {opinion letter, counsel confirmed, counsel advised, counsel reviewed, FTO opinion received}; and with any of {licensee, license agreement, licensed from RUWT, RUWT customers} | first 10 of each: all Claude-authored May 2026 analyses, the 2026-07-07/08 session, the 2026-08-03 baseline-audit result and today's session doc; no title is a counsel opinion or an agreement | whether the Drive operator matches phrases was not verified; bodies beyond the four read were not read |
| codex | `codex_search RUWT` | 17 entries; the one that bears on push read in full (`rule-push-send-condition-never-drama-gated`) | the other 16 were listed, not read |

Read in full, 2026-12-06: `ADR-002-CONTEXT.md` lines 1-262; four Drive documents (the push-notification architecture spec `1IhrdaVGVCjdX4Asc_WXxAKbtXXuL8JpxDfVPNPFXmRk`, 2026-05-28; the drama tiered architecture `1oIzWYSZQp6FBKKoMuR4C-0KGyZ5GR3mcXtnakFc9w2Q`, 2026-05-26; the patent truce strategy `18dmSr4-x62Vdp_t5PittiL2gODlaejS88UHFn3dcREU`, 2026-05-26; the competitive analysis `1wBJtn4ivh9Yht8hC5nmEXoIThA-7fd3Kkhs_IgmUCoM`, 2026-05-24). Drive's own Rule-letter scheme differs from the repo's (the Drive tiered doc calls per-device classification "Rule B" and the push checker "Rule D"), so "Rule B" names different rules in the two stores: cite letter and store.

**What the record contains (each line has its artifact).**

1. **No counsel opinion was found, and the documents say so.** `jubilant-bassoon/.github/adr/ADR-002-continuation-patent-addendum.md:146` "ADR-002 remains PROPOSED (Drive doc) — not ratified by counsel"; `.github/adr/ADR-002-r2-addendum.md:133` "pending registered patent attorney review"; `outbox/precedents-source-clearance-2026-11-26.md:273` (this repo) "The only counsel statements are 'counsel was not consulted' (ADR-002 amendment 2026-10-21) and 'ADR-002 remains PROPOSED ... not ratified by counsel'". The Drive documents read name Claude as author (the tiered and truce documents) or say "Claude is not a patent attorney" (the competitive analysis); the push spec names no author and its "Patent status" lines carry no counsel reference in the text read.
2. **The counsel questions that were drafted do not include B.** The tiered document's "WHAT COUNSEL MUST CONFIRM" lists P1 to P6 (the post-game temporal argument; the provisional filing; whether "sporting event" covers concluded events; the displayed number on the must-watch banner; the pre-game label; a provisional as an admission). None asks whether a push gated by a named boolean on live statistics is outside the claims. B has never been put to counsel as a question.
3. **A, B and F disagree inside one file.** Rule B (`:166`): boolean gates such as `latePhase && closeGame` "remain free to trigger the existing `SCORE_CHANGE` push path directly". Rule F (`:240`): a relay that detects `margin <= 3 && phase === 'crunch'` and pushes "is autonomously generating a watch signal. The boolean form does not change what it does." Rule A (`:150`) allows an alert only "from a user's own pre-authorized, named condition". No text says whether Rule F's refusal survives that pre-authorisation. That is Task 1 question (c).
4. **The 2026-07-18 firm constraint is stricter than B and narrower than F.** Codex `rule-push-send-condition-never-drama-gated`: the send decision "must be based on an objective event (e.g. game reaches final status) only. It must NEVER be gated on drama_score or any other computed interest/drama metric". It does not say whether a margin threshold is a computed metric.
5. **B's origin is a Claude-authored spec that ranks it "low risk", not zero, and builds it last.** The push spec (2026-05-28) tiers: 1 zero risk (morning brief, post-game), 2 very low (scheduled pre-game), 3 "Low risk, requires named condition discipline" (overtime started, no-hitter through 6, late-close for the user's own teams, fired once, each a condition the user ticked), 4 do not build. Tier 3 "is earned after Tier 1 and 2 are established and logged".
6. **RUWT's own site, probed today, describes an operating B2B licensor whose patented product alerts on the same named conditions.** `html_probe https://www.areyouwatchingthis.com/`, HTTP 200, 2026-12-06, visible text limited to 3000 characters: "the world's leading B2B sports engagement platform"; sections "Sports Media & Broadcast", "Sportsbooks & Wagering", "Schedule Demo"; "Our patented algorithms empower media, Smart TVs, and leagues to turn overtime, no-hitters, and upsets into live tune-in spikes"; "National sports broadcasters and publishers use our excitement ratings and automated headlines"; "FanPrint ... learns each fan's personal excitement threshold ... to trigger alerts that convert". It is marketing copy. Whether any of it maps to claim language is counsel's. No customer list was in the text read, so **whether The Athletic or its owner holds a licence remains unknown**. The two Drive documents that describe RUWT disagree and cite no source, date or method (Rule 73): the competitive analysis (05-24) lists customers (CBS Sports, FOX Sports, SBNation, VSiN, FanDuel Sports Network, DraftKings Network, Optimove); the truce strategy (05-26) calls the product "modest" with "no known history of aggressive patent enforcement". Neither is verified.
7. **The expiry date in the Drive documents ("July 2033") is not verified.** `html_probe https://patents.google.com/patent/US9421446B2/en` returned HTTP 503 (a "Sorry..." page). No view on term is taken (counsel).

8. **The "named boolean" safe harbour, in the Drive documents, includes wrapping a numeric threshold in a function name.** The penalty-intelligence architecture (`1zD_iy5boYsEgNLjY7mQ-eNigmhA1kAW1jPUSGMLBoDg`, 2026-05-28, read in full; Claude-authored) says that firing on "WP between 0.35 and 0.65" "IS a threshold comparison on a computed value", then clears the same test as `isPoissonGenuinelyContested(game)`: "SAFE when implemented as a named binary classifier. The function name and documentation matter". Rule F (2026-07-20) says the opposite of that move: "The boolean form does not change what it does." Which is right is claim construction; the two statements are both in the record and neither was put to counsel.

**What can be said about B versus A and F without a legal verdict.**

- **Set inclusion.** Every push A and F allow, B allows; B also allows boolean-gated `SCORE_CHANGE` pushes. A push that is not sent cannot be an act a claim reaches. That is arithmetic about the two rule sets, not a view on any claim.
- **What each rests on, as the documents state it.** B rests on AND-versus-sum and on Defense 3's "These are factual observations about game state, not interest-level assessments." Claim 1 of `'446`, as read earlier this session, recites an interest level value and a threshold and does not recite a sum, so AND-versus-sum answers a claim that sums, not claim 1 as read (the Drive documents disagree among themselves on which patent recites summing: the 05-24 analysis puts it in `'326`, the 05-28 penalty document in `'446`; the claim text was not re-read for this section). Whether a boolean is an "interest level value" is claim construction. A and F rest on push-versus-pull as "the operative boundary" (the 2026-07-07 re-analysis, Claude-authored, counsel not consulted) and on Rule F's "the boolean form does not change what it does".
- **A position nobody has ruled on.** The permitted set in B is not uniform: discrete events (overtime started, final, penalty shootout, red card) versus a threshold on a statistic (`isCrunchTime`, margin at or under N in the final period). The codex constraint's example is a discrete event. A rule that allows the first and refuses the second exists in no document.
- **The Athletic alert's wording.** Its trigger (a goal that levels the score) is a discrete event. Its copy ("It's down to the wire") reads, by my reading, as the excitement-describing class that the push spec's copy rules exclude ("describe WHAT IS, never HOW EXCITING IT IS"), so B as documented would not permit that copy either.
- **Not decided here:** which is more defensible. That is counsel's, and the record contains no counsel opinion on either.

**Questions the record shows were never put to counsel (inputs to Task 1 (b), not new tasks).**

- Q1. Is a push gated by a named boolean on live statistics (`isOvertime`; `latePhase && closeGame`) within claim 1 of `'446` as construed?
- Q2. Does a user's own pre-authorisation of that named condition (`my_teams`, Rule A's clause) change Q1?
- Q3. Does the answer differ for a discrete event versus a threshold on a statistic?
- Q4. Does another outlet's licence from the assignee, if one exists, bear on FIELD's position at all?

### Ruling 2026-12-06 (owner): Rules A and F stay in force for now

**The owner's words:** "Keep A and F in force for now". Task 1 (a) is answered: Rules A and F stand, Rule B's permission is not exercised. Task 1 (b) (counsel) is not answered and stays open. Task 1 (c) (user-opted-in or all subscribers, if permitted) is moot only where A and F are fully in force; see the next section. No expiry or lifting condition was given and none is invented here: lifting is the owner's. `ADR-002-CONTEXT.md` is not edited (Rule B's text still reads as a permission, which now conflicts with the ruling; correcting it needs the owner's word, as Task 2 does).

**What the ruling was given on.** In this session I told the owner that "the live push loop has been deleted since 2026-10-19". That is true of `handleCron`'s live-game loop (`scripts/check-push-cron-live-absence.mjs` passes: 62 src files, 5 handleCron properties). It was incomplete: a second relay-originated push path remains (below). The ruling was made without it.

### Found while recording the ruling: a relay-originated live push path remains (probed 70891999)

| fact | command | result |
|---|---|---|
| the relay computes named conditions from live soccer statistics and a win probability | `grep -an "let crunchCondition = null" src/index.js`; `grep -an "loserWP < 0.15" src/index.js` | `handleV2Games`, `src/index.js:5229` and `:5235`: `penalty_shootout`; `man_advantage` with margin at most 1; `added_time` with margin at most 1; `late_deficit` (elapsed over 60, trailing side's Poisson win probability under 0.15) |
| it posts them to the game's Durable Object | `grep -an "https://field/crunch" src/index.js` | `src/index.js:5242` |
| the DO fans out a web push to pinned subscribers | `src/game-do.js:219` (`POST /crunch`, comment "Relay computes named condition ... DO fans out to push subscribers") and `_fanoutCrunch` at `:628`, payload type `CRUNCH_TIME_SIGNAL`, dedup 30 minutes per game and condition | pinned means the user sent `{type:'pin'}` over the game WebSocket (jubilant-bassoon `src/legacy/field.js:15836`) |
| what triggers it | `grep -an "handleV2Games(" src/index.js` | the `/v2/games` route (`:14921`) and a test route; not `handleCron`. A client's pull of `/v2/games` while a soccer game is live causes a push to other users |
| the guard does not see it | `grep -n "crunch" scripts/check-push-cron-live-absence.mjs` | no match |
| the client says otherwise | jubilant-bassoon `sw.js:330-331` comment: "No composite value, no server-side threshold — the originating client made the determination" | untrue for pushes that come from `/crunch`; true for the two page-side emitters (`field.js:15861`, `:37567`, which `POST /signal/crunch` and which the 2026-10-19 CC-CMD kept on purpose) |

Rule A's text allows an alert "from a user's own pre-authorized, named condition"; Rule F's text says a relay that detects a close-game condition and pushes "is autonomously generating a watch signal. The boolean form does not change what it does", and names a pushed win-probability crossing as still violating Rule A. A pin is the user choosing a game, not choosing a named condition. Whether that is enough is the question Task 1 (c) asked. The 2026-10-19 CC-CMD did not cover this path (its only mention of `/signal/crunch` is the page-side emitters), so this is added here rather than filed anew.

### Task 4 (STAGED: blocked on the owner's answer to one question)

**The question:** does "A and F in force" mean the relay's own `/crunch` trigger goes, as the cron's loop did on 2026-10-19 (page-side emitters stay), or does the pin count as Rule A's pre-authorisation? Options recorded for the owner: (1) remove all four conditions; (2) keep only `penalty_shootout` (a discrete event) and remove the three that test a margin or a win probability; (3) keep all four and record the pin as an exception to Rule F.

**Unblocked when:** the owner answers. **If (1) or (2):** delete the named conditions in `handleV2Games` and the `POST` at `:5242`, keep `/signal/crunch`, extend `scripts/check-push-cron-live-absence.mjs` to pin the absence with its mutation (Rule 90: the guard must go red when the call is restored), correct the `sw.js` comment in the client, and confirm both page-side emitters still reach `_fanoutCrunch`. **Done when:** `grep -an "https://field/crunch" src/index.js` prints nothing (option 1) or only the `penalty_shootout` branch (option 2), the guard passes on the new tree and fails on the restored call, and a `/v2/games` request for a live soccer game produces no `/crunch` request to the DO. **If (3):** write the exception into `ADR-002-CONTEXT.md` on the owner's word. Not built before the answer: it removes a user-facing alert for pinned games.

### Ruling 2026-12-06 (owner), second answer: the pinned-game CRUNCH push stays, as a recorded exception

**Asked** (the Task 4 question, three options). **Answered:** "Keep all four as an exception", the pin treated as Rule A's pre-authorisation. No code changes: the four conditions, the `/crunch` POST and the fan-out stay as built.

**Task 4 is closed.** Option (3) was the owner's choice, so the exception is written into `jubilant-bassoon/docs/ADR-002-CONTEXT.md` ("Amendment 2026-12-06", jubilant-bassoon commit `41d99e33`, pushed to `main`, docs only so no deploy path is touched). Artifact: `git -C jubilant-bassoon grep -n "Amendment 2026-12-06" HEAD -- docs/ADR-002-CONTEXT.md` prints one line. Rules A to F and Rule B's text are not edited (the hold is recorded beside them, not over them).

**Relay deploy, the earlier blocker:** run 47708685476 (`workflow_dispatch`, `40aba5b5`) completed `success` at 2026-12-06T22:59:51Z after 47 minutes; its `deploy` and `verify` jobs both concluded `success`, including "The push cron's live-game half stays absent, and says so" and "Live-check endpoints".

### Task 5 (STAGED): two comments that now say the opposite of the exception

| where | what it says | why it is untrue |
|---|---|---|
| `src/game-do.js`, header (the "RUWT compliance" paragraph) | "CRUNCH TIME notifications fired here are TRIGGERED by browsers that compute the named condition locally — not by server-side scoring"; "No threshold comparison here" | the `/crunch` route is fed by the relay's own `handleV2Games`, and `late_deficit` tests a win probability against 0.15 |
| jubilant-bassoon `sw.js:330-331` | "No composite value, no server-side threshold — the originating client made the determination" | true of the page-side `/signal/crunch` emitters, untrue of pushes that come from `/crunch` |

**Blocked by:** cost, not a decision. The relay comment is a `src/**` change (a full deploy); the client comment is an `sw.js` change (a `SW_VERSION` bump in `index.html` and `sw.js`, and a client deploy). Neither is worth a deploy for a comment alone (Rule 69). **Unblocked when:** the next commit that touches `src/game-do.js`, or a client deploy that already bumps `SW_VERSION`, whichever comes first; it is then folded into that commit. **Verify:** `grep -n "not by server-side scoring" src/game-do.js` prints nothing and `grep -n "the originating client made the determination" sw.js` prints nothing, or each is followed by a sentence naming the `/crunch` route. Until then the ADR amendment is the record that these two comments are wrong.

### Update 2026-12-06 (last): the counsel brief, and two findings from writing it

**Task 1 (b) has its document.** A one-page brief for a patent attorney, "Brief for patent counsel: FIELD's relay push alerts and US 9,421,446", is a Claude Doc at https://claude.ai/artifact/V77y42HVN5kzviN3F6YzZR (private to the owner). It carries claims 1, 11, 12, 8 and 9 verbatim, the four relay conditions with source lines, Q1 to Q4 each with the fact it turns on, and what is not established. The claim text was fetched on 2026-12-06 from the Google Patents page and is saved unedited, with its provenance header, at `outbox/us9421446b2-google-patents-fetch-2026-12-06.txt`. Not read: the USPTO record, the prosecution history, assignment records, the two continuations. Counsel has not been sent anything; sending is the owner's.

**Finding 1: `man_advantage` cannot fire.** Probed at relay `787db618`:

```
grep -an "manAdvantage" src/index.js
```

returns four lines: `:2686` (`manAdvantage: null`, where the live situation is built), `:5197` and `:5761` (reads, `|| null`), `:5231` (the condition). `src/soccer-wp.js` only receives it as a parameter. The one enrichment that writes into a live situation sets `situation.elapsed` alone (`:5071-5073`). Nothing assigns a non-null value, so the owner's "keep all four" covers three conditions that can fire and one that cannot.

**Finding 2: no code creates a pin.** The pinned-game CRUNCH push reaches only subscribers with a `pin:` entry in the game's Durable Object. The entry points are `pin()` (`jubilant-bassoon/src/legacy/field.js:15834`, mirrored in `index.html:20901`), the relay route `POST /pin/game/:sport/:gameId` (`src/index.js:10956`, `pathname.startsWith('/pin/game/')`) and the Durable Object route `/pin` (`src/game-do.js:166`, `pathname.endsWith('/pin')`). Probed 2026-12-06 with `git grep -n "pin/game\|/pin'\|/pin\"\|type: *'pin'"` in the relay and `git grep -n "pin("` in jubilant-bassoon, field-tonight, field-laboratory and field-playground (documents, outbox files and JSON excluded): the relay matches are definitions and the route table only; jubilant-bassoon has the two definitions and no call; field-laboratory and field-playground have no call; field-tonight has its own local "My Slate" pin (a card button and a calendar download) that sends nothing to a relay pin route or a WebSocket pin message. A pin created by an earlier client version could still be in production storage; no Durable Object was queried.

**What this does to the ruling: nothing is undone.** The owner's two rulings of 2026-12-06 stand as written. What changes is what they cover in practice: as the source stands, the exception permits a path with one inert condition and an audience no current client can create. Rule 63 (no dead code) would normally flag both; Rule 69 and the standing instruction not to remove routes mean nothing is removed here.

### Task 6 (STAGED): count the pins that exist in production

**What is staged:** a read of how many `pin:` keys each live-game Durable Object holds. **Blocked by:** no read path from the sandbox was found in this session (no route or script lists Durable Object storage). **Unblocked when:** a runner script or read-only route that counts `pin:` keys is written, or the owner decides the count does not matter. **Verify:** that script's output, with its coverage (`checked N of M objects`, Rule 91) in the printed result. Until then the brief says "audience empty unless earlier pins remain", which is the most the record supports.

### Ruling 2026-12-07 (owner): `late_deficit` leaves the push and stays on pull; Task 5, relay half, done

**The owner's words:** "delete late_deficit, wrap it in to task 5 comment fix". **What the probe found before building:** `late_deficit` is also a pulled field. `g._crunch` is served on `/v2/games` (`CONTRACTS.md`: `_crunch (live, by condition)`), and the client's World Cup Watch Engine reads it: `g._crunch === 'late_deficit' ? 3 : 0` (selector tier 3, `_otwFindWCLiveGame`) and `return 'LATE · 1 GOAL'` (`_buildWCOTWLabel`), both in `jubilant-bassoon/src/legacy/field.js`. Deleting the branch would have removed that from pull as well. The analysis the owner ruled on had listed pull as needing no relay change; that row missed that `_crunch` is itself the pulled field. **Asked which was meant, the owner chose "Push only".** Nothing here undoes a ruling: the exception of 2026-12-06 narrows from four conditions to three.

**What `late_deficit` selected** (`outbox/late-deficit-wp-sweep-2026-12-07.mjs`, output beside it as `.txt`): with no shots data and no pregame odds, the trailing side's win probability is 0.049 for 1-0, 2-1 and 3-2 at minute 61, 0.007 for 2-0 and 0.001 for 3-0, so the test fires for any lead from minute 61. It stayed silent in 738 of 5,376 grid states (13.7%), all with the trailing side far ahead on shots on target or odds (1-0 at 61' with 8 shots to 0: 0.231). The grid is inputs, not production frequency.

**What changed** (one relay deploy):

| file | change |
|---|---|
| `src/index.js` | new `const CRUNCH_PUSH_CONDITIONS = ['penalty_shootout', 'man_advantage', 'added_time']`, and the `/crunch` POST in `handleV2Games` is gated on `CRUNCH_PUSH_CONDITIONS.includes(crunchCondition)`. The `late_deficit` branch and `g._crunch = crunchCondition` are untouched. |
| `src/game-do.js` | comments only: the header's browser-side claim and its "RUWT compliance" paragraph, the WOW 2 feature line, and two comments in `_fanoutCrunch`; each said the browser always made the determination, which is untrue of `/crunch`. |
| `scripts/check-push-cron-live-absence.mjs` | check 7: the `/crunch` POST must be gated on the list, the list must equal the ruled set, and only one `/crunch` POST may exist. Self-test: 27 of 27 (C1 to C6 mutations caught, E3 and E4 stay green). Run against the unmodified source first it failed with two findings. |

**Task 5, status.** The relay half is done, and it covers more than the two comments Task 5 named: the same file's header line "Drama computation, CRUNCH TIME detection, watch verdicts — all browser-side", the WOW 2 feature line and two comments in `_fanoutCrunch` said the same untrue thing, so they are corrected in the same commit. **The client half stays staged**: `jubilant-bassoon/sw.js`, "No composite value, no server-side threshold — the originating client made the determination", is still untrue of pushes from `/crunch` (`added_time` and `man_advantage` test the score margin on the relay). Blocked by cost, as before: a comment-only `sw.js` change costs a `SW_VERSION` bump in `index.html` and `sw.js` and a client deploy. Unblocked at the next client commit that is made anyway. Verify then: `grep -n "the originating client made the determination" sw.js` returns nothing.

**Done condition (Rule 89), checked after deploy:** (1) the relay deploy run for the commit concludes `success`; (2) the deployed worker source contains `CRUNCH_PUSH_CONDITIONS.includes(crunchCondition)`; (3) `/v2/games` still serves `_crunch: "late_deficit"` on a live soccer game with a lead after minute 60, if one is live (coverage stated with the result). The manifest below is filled in after those.

### Manifest, Ruling 2026-12-07 (filled in after the deploy)

| item | result |
|---|---|
| relay commit | `07711090` on `main` (the `CRUNCH_PUSH_CONDITIONS` gate, the `game-do.js` comments, check 7 in `scripts/check-push-cron-live-absence.mjs`) |
| client note | jubilant-bassoon `287629c7`, the ADR-002-CONTEXT paragraph for this ruling |
| first deploy run | `47725587103` (the push of `07711090`): **failure** at the step "doc citations are anchored, not just numbered". Not at this change: the step "The push cron's live-game half stays absent, and says so" passed in that run, and the parent commit `13e5719c` failed the same ratchet (11 bare against a budget of 9). Cause: `docs/CC-CMD-2026-12-03-courier-layer2-hop-1042.md` quoted `model:'claude-sonnet-4-20250514'` from `workers/field-deploy/src/index.js`, which `79a5f913` had changed to Haiku; another session corrected the document in `ee55d9c3`. |
| deploy run that shipped it | `47729641433` (a dispatch at `c2fbe613`, which contains `07711090`): **success**, jobs `deploy` and `verify` both success |

**Done condition, as run:**

1. The relay deploy run concludes `success`: yes, `47729641433`.
2. The deployed worker holds the gate: yes. `workers_get_worker_code` for `field-relay-nba` on 2026-12-07 (2,416,271 characters, searched by exact string, not read end to end) returns `var CRUNCH_PUSH_CONDITIONS = ["penalty_shootout", "man_advantage", "added_time"];`, `if (env3.GAME_DO && CRUNCH_PUSH_CONDITIONS.includes(crunchCondition))`, `crunchCondition = "late_deficit"` and `g._crunch = crunchCondition` once each, and `https://field/crunch` once. The bundle strips comments, so the `game-do.js` comment fix is verified from the committed source only.
3. **STAGED** (verifier: late_deficit_served_live @ relay/staged-verification.yml): `/v2/games` still serves `_crunch: "late_deficit"` on a live game. **Checked:** 4 soccer keys (`epl`, `mls`, `eflchamp`, `ucl`) at 02:16 UTC on 2026-12-07, each with `games: []`, so nothing was live and the pulled value was not observed. **Blocked by:** no soccer game live. **Unblocked when:** one is live after minute 60 with a lead. **Verify** (prints the games it checked, and asserts that a led game with no shots data carries a `_crunch`; a miss is explained only by the trailing side being a wide pregame favourite, so a miss is investigated):

```
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/games?sport=epl" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const live=d.games.filter(g=>g.state==="live"&&(g.situation?.elapsed||0)>60&&g.home.score!==g.away.score); console.log("checked",live.length,"live games with a lead after 60:",live.map(g=>g._crunch||null)); console.assert(live.filter(g=>g.situation.hasStats===false).every(g=>g._crunch),"a led live game after 60 with no shots data has no _crunch")'
```

**Executor, so the claim is not an orphan (added 2026-12-07, the staged-claim gate blocked the relay deploy `47740774925` on it):** check 18 of `scripts/verify-staged-items.mjs`, verdict `lateDeficitServed` in `scripts/staged-verdicts.mjs`. It reads `/v2/games` for `epl`, `mls`, `eflchamp` and `ucl` and counts the live games that lead after minute 60. It says PASS when one carries `_crunch` `late_deficit` and none that has no shots data lacks a `_crunch`; FAIL when a led game with no shots data carries none (the miss this claim says to investigate); PENDING when nothing is live and led, or when every led game carries another condition. `staged-verification.yml` runs daily at 06:00 UTC, when no soccer game is past minute 60, so it gained two slots when one is: Saturday and Sunday 16:35 UTC and Tuesday and Wednesday 21:25 UTC. Rule 90: `scripts/mutate-staged-verdicts-late-deficit.mjs`, 27 mutants, 27 caught, in `deploy.yml`.

**Task 5:** the relay half shipped in `47729641433`. The client half (`jubilant-bassoon/sw.js`) stays staged as written above.

### Task 1 (b): the done condition that was missing (STAGED: blocked on the owner sending the brief)

Task 1 (b) asked whether the owner wants the questions put to counsel, and its only done condition was the owner's answer. The brief now exists, and nothing in this file tied the item's end to counsel's reply. Added here, to this CC-CMD, per BUILD-ON-A; no new CC-CMD is filed and no ruling above is altered.

- **What is staged:** the brief (the Claude Doc named under "Task 1 (b) has its document") goes to counsel; counsel's answer to each of Q1 to Q4 is recorded; the owner rules on each.
- **Blocked by:** counsel has not been sent anything, and the owner has named no counsel. Sending is the owner's. Nothing in the repository acts on a counsel answer automatically: no workflow, guard or code path reads this section, so each ruling takes effect only when the owner rules and someone edits the rule documents.
- **Unblocked when:** the owner sends the brief. No expiry is set and none is invented.
- **Privilege, flagged for human review, no view taken here:** whether counsel's own words may be committed to this repository is for counsel and the owner. An answer line may hold a pointer (where the answer is kept) in place of the text.

**Done condition (Rule 89).** A heading `### Counsel's answers (Task 1 (b))` appears in this file, and under it, for each of Q1, Q2, Q3 and Q4, exactly these two line shapes:

```
- Q1 answered 2026-MM-DD (written or oral; kept at <where>): <counsel's answer, or the pointer>
- Q1 owner ruling 2026-MM-DD: <the owner's ruling on that question>
```

The first line is the date counsel answered, not the date it was recorded; the second is the owner's, and may say "no change" or "deferred", with a date. A question counsel declined to answer is recorded as such on its first line, not left absent. Verify, from the repository root; it prints each question's state, states its coverage (4 questions checked), and exits non-zero if any answer or ruling is missing or the heading is absent:

```
node -e '
const fs=require("fs");
const t=fs.readFileSync("docs/CC-CMD-2026-10-14-push-cron-gambit-path.md","utf8");
const m=t.match(/^### Counsel.s answers \(Task 1 \(b\)\)\n([\s\S]*?)(?=^### |(?![\s\S]))/m);
const body=m?m[1]:"";
let bad=0;
for(const q of [1,2,3,4]){
  const a=new RegExp("^- Q"+q+" answered 20\\d\\d-\\d\\d-\\d\\d \\(","m").test(body);
  const r=new RegExp("^- Q"+q+" owner ruling 20\\d\\d-\\d\\d-\\d\\d: \\S","m").test(body);
  console.log("Q"+q,"answered:",a,"ruled:",r); if(!a||!r)bad++;
}
console.log("heading found:",!!m,"| checked 4 questions");
process.exit(bad||!m?1:0)'
```

**The brief is also in the repository (2026-12-07, owner: "commit to the repo").** `outbox/counsel-brief-us9421446-2026-12-07.md` is a snapshot of the Claude Doc, revision 16. The Doc stays the source and this is the copy; if they differ, the Doc governs until a newer snapshot is committed. Its header says what was checked (the five claim blockquotes against the saved Google Patents text, 5 of 5; the rule quotes against the ADR file, 4 of 4; every line cite read) and what was not (the other prose, compared by eye). It has not been sent to anyone.

### Rulings 2026-12-07 (owner), second set: Task 1 (b) and (c), Task 2, Task 6, and the allow-list

Asked "what other answers are needed" and given the open items, the owner answered each. Dated 2026-12-07.

- **Task 1 (b): yes.** The licence and claim-reading questions are to be put to counsel, with the brief. Sending is still the owner's act: no counsel is named and nothing in the repository reaches one. The done condition for counsel's reply is the section "Task 1 (b): the done condition that was missing".
- **Task 1 (c): answered.** For the `/crunch` exception the audience is pinned subscribers only, a per-game opt-in (`_fanoutCrunch` lists the `pin:` keys of that game's Durable Object, and sends to no one else). For any future live-game push, should Rules A and F ever be lifted: user-opted-in only, never every subscriber. A general rule written as the owner's answer to what (c) asked; no code or rule document changes with it.
- **Task 1, the owner decision, is complete:** (a) 2026-12-06, (b) and (c) 2026-12-07.
- **Task 2: yes, done.** `jubilant-bassoon/docs/ADR-002-CONTEXT.md`, commit `819398ba` on `main`, docs only. Line 13 now carries the patent's title, and the element list quotes claim 1 in place of the paraphrase whose fourth element ("Displays a recommendation (watch/skip/switch)") is not in the claim. Artifacts: `grep -c "Real-time User Watch-Time" docs/ADR-002-CONTEXT.md` prints `0`; 5 of 5 quoted patent fragments in the new section are found in `outbox/us9421446b2-google-patents-fetch-2026-12-06.txt` (the sixth quoted string is the paraphrase being retracted, correctly absent; a changed word in a fragment turned the check red). The word "recommend" occurs once in the whole fetched page, in the title of another patent in its citation list, and in none of the 20 claims. **Left untouched, outside what was asked (Rule 69):** the sentence beneath the list, "All four elements must be present for infringement. Remove any one and the claim does not read on the implementation", is a statement about claim construction, which is counsel's (Q1). Rules A to F are untouched.
- **Task 6: closed.** The owner decided the production pin count does not matter, which is the unblock criterion Task 6 itself names, so no runner script or read route is built. The owner's reasons, as given: claim 1 is an apparatus claim, so the question turns on how the system is configured and not on how many users are pinned; no current client code calls a pin entry point (Finding 2 above); and legacy pins would sit on concluded games. The brief's wording ("no production Durable Object was queried, so whether any pin exists in production is not established") stays as it is.
  - **Checked today, supporting it:** nothing deletes a `pin:` key except an unpin message (`ctx.storage.delete` at both entry points in `src/game-do.js`), and `alarm()` is the poll loop and does not clear pins, so a legacy pin would persist on its game's Durable Object.
  - **Not checked, so not claimed:** (1) whether an older client build still running in someone's browser sends pins; a search of jubilant-bassoon's 10,186 commits for a pin sender was stopped before it finished, and a commit-message search found nothing relevant, so the history is unexamined. (2) Whether the crunch POST reaches the same Durable Object that holds the pins: the relay's `handleV2Games` addresses it by `idFromName(g.id)`, while the `/ws/game/` and `/pin/game/` routes use `idFromName(`${sport}:${gameId}`)`. For tennis and NHL `g.id` carries a `tennis:` or `nhl:` prefix; the soccer id was not read. Verify: print a soccer game's `id` from a `/v2/games` response beside the `sport` and `gameId` the client puts in its WebSocket URL (`jubilant-bassoon/src/legacy/field.js`, the URL built with `/ws/game/`); if the two strings differ, a pin never receives a CRUNCH push. This is a question, not a finding, until that is run.
- **Allow-list: keep.** `www.courtlistener.com` stays on the environment's network allow-list. Nothing was changed.

### Finding 2026-12-07: the relay's `/crunch` POST and the pin routes name different Durable Objects for ESPN soccer games (OPEN, owner's decision)

Raised by the owner's Task 6 answer, which cited `idFromName(g.id)`: the one command that tests that premise shows it is only half of the story.

| who addresses the game's Durable Object | how | for ESPN soccer game 401879212 |
|---|---|---|
| `handleV2Games`, the `/crunch` POST, the `/wp` POST (three sites) | `idFromName(g.id)`, and `/v2/games` serves `"id":"espn:401879212"` for it (probed 2026-12-07, `/v2/games?sport=epl&date=2026-12-06`) | `espn:401879212` |
| the relay's `/ws/game/`, `/signal/crunch/` and `/pin/game/` routes | `idFromName(`${sport}:${gameId}`)` | `epl:401879212` if the client passes sport `epl` |
| the client | `ensureGameSocket(_gSport, _gId)` with the id's `^[a-z]+:` prefix stripped | `epl:401879212` (the sport is what the card carries; for the two names to match it would have to be `espn`) |

`_fanoutCrunch` lists the `pin:` keys of the Durable Object it runs in. A Durable Object keeps its own storage, so the object named `espn:401879212` holds no pin that was made through a route addressing `epl:401879212`. **Read together: the relay-classified CRUNCH push (`penalty_shootout`, `added_time`) for ESPN soccer games posts to an object that no pin or socket route addresses, so as built it reaches no one, whether or not any client ever pins.** Two things I did not run: the value the client actually passes as `_gSport` for a soccer card (read from source, not captured), and a pin created end to end in a test object. NHL game ids carry an `nhl:` prefix and the client's key for NHL is `nhl:<id>`, so the two forms coincide there; the CRUNCH block is soccer-only, so it does not matter for the push. The `/wp` POSTs address `g.id` the same way; what that means for win-probability facts is not examined here (Rule 69).

**What it changes:** the 2026-12-06 exception ("keep all four, the pin as Rule A's pre-authorisation") describes a push that, for soccer, cannot reach a pinned subscriber. Nothing is wrong with the ruling; the build does not do what the ruling covers. The counsel brief's "Audience" bullet says the relay "posts the condition to that game's Durable Object", which this table qualifies.

**Decision for the owner, not taken here (activating it would turn an inert push live):** (1) leave it as built, so the exception is moot for soccer and the brief says so; (2) fix the address so the push reaches pinned subscribers (the exception then applies as ruled; a relay change, a full deploy); (3) remove the `/crunch` POST. **Verify, whichever is chosen:** a pin made through `/pin/game/epl/401879212` is found by `_fanoutCrunch` after a `/crunch` POST for the same game (a test, not run). **Not blocking anything:** Task 6 stays closed, since the count of pins matters even less if the push cannot reach them.

### Task 3 and the continuation claims, worked 2026-12-07 ("go")

**The two continuation patents' claims are read.** Pages fetched 2026-12-07 and saved unedited with a provenance header: `outbox/us9744427b2-google-patents-fetch-2026-12-07.txt` and `outbox/us10328326b2-google-patents-fetch-2026-12-07.txt`. Both fetched texts have lost the dependency references of the dependent claims ("The sporting event rating and notification system of , wherein"; the string `claim 1` occurs 0 times in the '427 file), so what a dependent claim depends on is not stated; independent claims are told apart by their opening words.

| patent | independent claims (by opening words) | what differs from the '446 | "recommend" in the claims |
|---|---|---|---|
| '427 | 1 (system), 10 (system, recording device), 11 (method) | claim 1 requires the rating to meet "each of the one or more threshold levels" and notifications that the rating "has escalated to the corresponding one of the one or more thresholds"; wording is "rating" and "game statistics" where the '446 says "interest level value" and "live in-game statistics" | none (the word is absent from the whole page) |
| '326 | 1 (system), 11 (system, recording device), 12 (method) | **claims 1 and 12 recite notifications "in response to ... the rating ... has changed" and "an audible or visible indication that the rating has changed", with no threshold in the claim**; claim 11 carries the threshold and the recording device | none in the claims (the one occurrence is the title of a cited patent, after the page's "Cited By" list) |

Summing scenario values appears in dependent claims 7 and 18 of the '427 and in no claim of the '326 (searched "summ" in each claims region: '427 claims 7 and 18; '326 none). **Why this matters to the brief:** it asked only about claim 1 of the '446, which recites a threshold. ADR-002-CONTEXT Rule A's own words are "a computed value crossing a threshold **or changing**"; the '326's independent claims 1 and 12 are the claims written about a change. Whether anything the relay does is a notification keyed to a change in a rating is a question the brief does not yet put to counsel (proposed as Q5 in the brief, owner to approve).

**What Google's pages print about ownership and term (Google-derived; its pages say the status, assignee and expiration lines are assumptions and not legal conclusions; NOT the USPTO record):**

| | assignment event | maintenance fees | status / expiration printed |
|---|---|---|---|
| '446 | 2016-12-01 "Owner name: RUWT, LLC, TEXAS", assignor PHILLIP, MARK, reel/frame 040486/0308 | 4th year paid 2020-01-25; 8th year paid 2024-01-31 (both small entity) | the page has an "Adjusted expiration" label and no date; no "Active" line |
| '427 | "Assigned to RUWT, LLC" 2016-12-01, assignor PHILLIP, MARK (no reel/frame in the saved text); Google lists Ruwt LLC as original and current assignee | none listed in the saved text | Active; anticipated expiration 2028-11-19 |
| '326 | 2018-08-13 "Owner name: RUWT, LLC, TEXAS", effective 2016-12-01, reel/frame 046623/0178 | 4th year paid 2022-06-28 (small entity) | Active; anticipated expiration 2028-11-19 |

The 2028-11-19 date is twenty years from the '446's 2008-11-19 filing, as Google computes it; any terminal disclaimer or term adjustment is not shown. The brief's "term is not established" stays true, but the maintenance-fee events show the '446 was kept in force through at least 2024-01-31.

**Task 3 (the USPTO's own record): runs of `scripts/uspto-assignment-probe.mjs` and `scripts/uspto-assignment-browser-probe.mjs` from a runner (the sandbox cannot reach the USPTO).** Measured, in order: `assignment.uspto.gov` and `assignment-api.uspto.gov` do not resolve (`ENOTFOUND`; the USPTO announced the legacy applications would end on 2025-10-20 in favour of Assignment Search inside Assignment Center); Assignment Center's public download route exists but answers a structured 404 ("No reel/frame found") even for the sample reel/frame in the USPTO's own API documentation; the data API (`api.uspto.gov`) needs a key from a USPTO.gov account with MFA; the public search page loads in a real browser and defaults to a Reel/Frame search that refuses a bare patent number. Result of the reel/frame search run is recorded in the next paragraph.

**Task 3 DONE 2026-12-07 (the USPTO's own record, read from a runner; run 47739335589, commit `a0c193c2`, artifact `outbox/uspto-assignment-browser-probe-20261207T030046Z.json`).** The page is https://assignmentcenter.uspto.gov/search/patent (a single-page app); its search calls `POST https://assignmentcenter.uspto.gov/ipas/search/api/v3/public/search/patent` and the artifact holds the JSON it returned. Each assignee below is the `assigneeName` field of that JSON:

| patent | reel/frame | recorded | assignee | assignor, execution date | conveyance | other properties on the same record |
|---|---|---|---|---|---|---|
| '446 (12274081) | 040486/0308 | 2016-12-01 | RUWT, LLC, 813 West 30th Street, Austin, Texas 78705 | PHILLIP, MARK, 2016-12-01 | assignment of assignor's interest | 60989277 (provisional, filed 2007-11-20), 14957209 |
| '427 (14957209) | 040486/0308 (same record as the '446) | 2016-12-01 | RUWT, LLC (same record) | PHILLIP, MARK (same record) | same | listed as property 3 of 3; issued 2017-08-29 per the record |
| '326 (15660607) | 046623/0178 | 2018-08-13 | RUWT, LLC, 813 West 30th Street, Austin, Texas 78705 | PHILLIP, MARK, 2016-12-01 | assignment of assignor's interest | none (1 property); issued 2019-06-25 per the record |

All three assignees match, and match what Google's pages printed above. Reel/frame 040486/0308 covers the '446 and the '427 together with the 2007 provisional, so the '427 is read from the '446's record, not from a record of its own. `deleteStatusIndicator` is false on both records. `imageURL` on each record points at the USPTO's download route for the assignment document; that route was not fetched for these two (it answered 404 for the USPTO's documentation sample earlier in this section), so the recorded document itself is unread.

**Coverage (Rule 91):** searched 3 reel/frame numbers in a real browser: 2 for RUWT patents, 1 control (066070/0442, answered Pacific Biosciences of California, Inc., and none of the three RUWT numbers appeared in it, so the search can return a non-RUWT answer and the two RUWT answers are not an echo of the query). The probe's own gate, `controlValid`, is true. This is the USPTO's assignment record only. It says who was assigned the properties and when. It does not say term, maintenance, terminal disclaimer, later assignments or security interests unless those are recorded against the same reel/frame (a search by patent number, which would show later records, was refused by the page: the form accepts a reel/frame by default). The term and maintenance facts above therefore remain Google-derived.

### Ruling 2026-12-07 (owner), third set: option C, the relay's `/crunch` POST is removed

The owner's words, choosing among (a) leave as built, (b) fix the address, (c) remove the POST: "Option C, go with Claudes best recommendations". What I took "best recommendations" to cover: the Durable Object route the POST fed goes with it (it would have no caller), the guard is rewritten to hold the removal, the code comments that described the path are corrected, and the counsel brief is brought up to date with a Q5. The owner can undo any of those four; the removal itself is the ruling.

**Premises, each with the one command that tried to refute it (Rule 100), run before the change:**

| premise | command | result |
|---|---|---|
| the POST in `handleV2Games` is the only caller of the Durable Object's `/crunch` route | `grep -rn crunch src scripts .github` and a list of every `stub.fetch` target in `src/index.js` | one POST site (`https://field/crunch`); the public routes forward only to fixed internal paths (`/ws`, `/signal/crunch`, `/pin`, `/unpin`), so no client can reach `/crunch` |
| no client calls it | the same grep over `jubilant-bassoon` `src/legacy/field.js` and `sw.js` | only `/signal/crunch/<sport>/<gameId>`: three emitters in `field.js`, one in `sw.js` |
| the pulled `_crunch` does not depend on the POST | read the block: `g._crunch = crunchCondition;` precedes the POST and is untouched | the Watch Engine reads it (`field.js` tiers keyed on `g._crunch === 'penalty_shootout'`, `'man_advantage'`, `'added_time'`, `'late_deficit'`) |
| nothing else pins the removed set | `grep -rl "check-push-cron-live-absence\|CRUNCH_PUSH_CONDITIONS"` | the gate itself, `deploy.yml` and `guards.yml` (which run the gate), `HANDOFF.md`, this file, and `jubilant-bassoon` `docs/ADR-002-CONTEXT.md` (prose) |

**What changed (relay, one concern).** `src/index.js`: the `CRUNCH_PUSH_CONDITIONS` constant and the `if (env.GAME_DO && CRUNCH_PUSH_CONDITIONS.includes(crunchCondition))` POST are gone; `g._crunch` is still set for all four conditions and a stated-absence paragraph ("THE RELAY DOES NOT PUSH CRUNCH CONDITIONS") records why. `src/game-do.js`: the `/crunch` route is gone and the header, the feature line and two `_fanoutCrunch` comments no longer describe a relay-originated source. `scripts/check-push-cron-live-absence.mjs`, item 7: no `https://field/crunch` POST in any `src` file, no `CRUNCH_PUSH_CONDITIONS`, no quoted `'/crunch'` route in `game-do.js`, and the stated-absence paragraph must cite this file. Self-test 28 of 28, including seven mutations of the new item (C1 to C7) and two equivalents that must stay green.

**What stays, unchanged:** `_crunch` on pull for all four values (`man_advantage` still cannot fire; `late_deficit` still pulled); the browser-signalled path (`/signal/crunch/<sport>/<gameId>`, the `signal-crunch` WebSocket message, `_fanoutCrunch`), because a browser names the condition there and the owner's rulings did not touch it; the `/pin` and `/unpin` routes; `sendWebPush`'s five references (the pin is unchanged).

**Effects on earlier items.** The Durable Object address finding above is resolved for the relay path by removing the path; nothing was changed about the addresses themselves. Task 5's client half (the `sw.js` comment "the originating client made the determination") is now true of every `CRUNCH_TIME_SIGNAL` push the system can send, so that comment needs no change and no `SW_VERSION` bump. The ADR-002-CONTEXT amendment's sentence that the exception path "stays" is superseded by this ruling, recorded as a new paragraph there and not edited in place.

**An inference this probe turned up, read and not run (Rule 100: not a finding).** `src/index.js` builds an `enrichedEnv` object carrying `_sendWebPush` in the `/ws/game/` and `/signal/crunch/` handlers, and never passes it to the Durable Object (`stub.fetch(...)` is called with a URL and headers only); `_fanoutCrunch` guards on `this.env._sendWebPush`, and `grep -n _sendWebPush src/*.js` finds no assignment on the Durable Object's own `env`. If a Durable Object's `env` is the runtime's binding object and nothing can add a property to it from the calling Worker, `_fanoutCrunch` always sends 0, for the browser-signalled path as well. The command that would settle it: pin a real push subscription through `POST /pin/game/<sport>/<gameId>`, then `POST /signal/crunch/<sport>/<gameId>`, and read the device or the returned `sent`. Not run: it needs a real subscription from the owner's device. Not changed: it is outside option C.

**Done condition (Rule 87/89), all four artifacts to be recorded in the session doc's next update:** (1) `node scripts/check-push-cron-live-absence.mjs --self-test` prints "28 of 28 passed" and the live check prints PASS; (2) the deployed worker script, read with the Cloudflare tool after the deploy, contains `https://field/crunch` 0 times and `CRUNCH_PUSH_CONDITIONS` 0 times, contains "THE RELAY DOES NOT PUSH CRUNCH CONDITIONS" once, and still contains `/signal/crunch`; (3) `GET /v2/games` for a soccer key answers 200 with the same top-level keys it answered before the change, and any live game that meets a condition still carries `_crunch` (if no game meets one at probe time, that is stated and the pull path is reported as unexercised); (4) the deploy run id and its conclusion.

**Correction found while rewriting the counsel brief, 2026-12-07 (a premise the brief carried untested).** The brief's "Trigger" bullet read "a client's pull request to `/v2/games` ... No cron job runs it". That omitted the relay's own poll: `AmbientDO` calls `/v2/games?sport=<sport>&date=<date>` (`_fetchSport`) for each in-season league in its `AMBIENT_SPORTS` list (epl, mls, laliga, seriea, bundesliga, ligue1, wc26 among them) from `alarm()`, which re-arms itself every 15 seconds while a game is live and every 60 seconds otherwise; the alarm chain is first armed when a client opens the ambient stream (`_handleSSE`), and nothing in `src/index.js` arms it otherwise. So the removed push was triggered by the relay's own poll once a client had ever opened the stream, not only by client requests. Not checked: whether the alarm chain was running in production at any moment. The brief (Doc and repo snapshot) now says this. The command that refuted the old wording: `grep -n "/v2/games" src/ambient-do.js`. The same wording appears nowhere else in the five repositories' documents (`grep -rn "No cron job runs it"` over relay `docs`, `outbox`, `HANDOFF.md` and jubilant-bassoon `docs`: one hit, the brief snapshot).

### Option C: done-condition results, 2026-12-07 (read after the deploy)

Code `bb0a75c5`, docs `1f039f36`; deploy run `47756366583` ran on head `1f039f36`, which carries `bb0a75c5`: **success**.

| # | done-condition item | artifact | result |
|---|---|---|---|
| 1 | self-test and live check | `node scripts/check-push-cron-live-absence.mjs --self-test`; then the same script without the flag (re-run 2026-12-07 after the deploy) | `28 of 28 passed.`; `PASS — ... Checked 62 src files for the path, the producer and the push-sender pin; handleCron for 5 properties.` |
| 2 | deployed worker script | Cloudflare `workers_get_worker_code`, read after the deploy | `field/crunch` 0 times; `CRUNCH_PUSH_CONDITIONS` 0 times; no `endsWith("/crunch")` route; `endsWith("/signal/crunch")` once. The marker sentence is **not** in the bundle, and cannot be: see the correction below |
| 3 | `/v2/games` | one request per soccer key (epl, mls, laliga, seriea, bundesliga, ligue1, wc26) | 200 for 7 of 7. No live game at probe time, so no `_crunch` was served: **the pull path is unexercised on the deployed worker** (Rule 91: 7 of 7 keys answered, 0 live) |
| 4 | deploy run and conclusion | run `47756366583` | success |

**Correction to this CC-CMD's own done condition (item 2).** It asked for "THE RELAY DOES NOT PUSH CRUNCH CONDITIONS" to appear once in the deployed script. That sub-check cannot be satisfied: the deploy bundles with comments stripped, and the existing `handleCron` marker, which the same gate requires in `src/`, also appears 0 times in the deployed script. I wrote a check that could not pass for the reason claimed. The marker is held in `src/index.js` by `scripts/check-push-cron-live-absence.mjs` (it must exist, with the ruling path within 700 characters after it), and the deployed behaviour is held by the three string counts above. A comment cannot be verified in a deployed bundle; behaviour can.

**Where the gate ran.** `deploy.yml`'s pre-deploy steps ran in CI and passed (the deploy is the artifact). Before pushing I ran about 145 of those steps locally in sharded copies; the gates that refuse a dirty tree or a checkout not named `field-relay-nba` were re-run in a clean clone with that name and passed; the three KV-bootstrap steps need credentials and were not run here; one step ran past my local 900 s limit (a limit of my runner, not a failure) and passed in CI. The local run is a convenience, not the record.

**Still not established (not findings):** (a) whether any `CRUNCH_TIME_SIGNAL` push was ever delivered by either path; (b) the `_sendWebPush` inference above, which needs a real push subscription to settle; (c) `_crunch` served on a live game.

**Not mine, found while reading the deploy's sibling run.** `Repo guards` (run `47756366581`) fails at "CC-CMD status lines are greppable and consistent": `CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md` has a status line that opens with `Task 1 DECIDED ...`, which is not a word in `scripts/cc-cmd-status-check.mjs`'s vocabulary. It came with another session's commit `07569339`. I did not edit that document: which word is true (`OPEN`, `PARTIAL`, `DONE`) depends on state I did not verify, and the owner's order is that a CC-CMD's ruling and holds are not to be worked around. Reported to the owner.
