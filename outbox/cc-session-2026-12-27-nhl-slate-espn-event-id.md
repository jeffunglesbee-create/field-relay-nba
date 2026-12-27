# Session handoff 2026-12-27: the NHL slate carries ESPN's event id

Owner's order: "Build slate fix" (the answer to "Build the NHL slate espnEventId for the laboratory's live-score join?"). CC-CMD: `docs/CC-CMD-2026-11-22-nhl-feed-espn-event-id.md` (its 2026-12-27 addendum rules that the fix is in the slate; this session built it). Context: `outbox/cc-session-2026-12-26-gio-archive-journalism-click-for-claim.md`, section "Correction, later 2026-12-27".

**HEAD:** relay `ae47baed` -> `67e1b557` (docs commit follows). **Branch:** main. **Deploy:** run 52124114208 green, 231 of 231 steps, commit `67e1b557` (run 52117990888 on `62488445` failed at one gate step and deployed nothing; below).

## What was built

`GET /v2/games?sport=nhl&date=D` now attaches `espnEventId` (a 9-digit string) to each game that has a verified archive twin, and NO key to a game without one. The rule is the one already in `src/gio-identity.js` (`resolveNhlTwins`: same date, the slate's full club name ends with the row's nickname for both clubs, the start minute agrees); the new part is `attachNhlEspnIds` and `lookupNhlEspnIds` (one archive read per request, none for a day with no game, never throws) and one call in `handleV2Games`' NHLE branch. The NHL's own game id is never served as ESPN's. The envelope gains `espnIdLookup { source, status, matched, of, byStatus }`. An archive failure is caught: the slate is served without ids and says so.

## Per-commit (relay, direct to `main`)

| commit | what |
|---|---|
| `62488445` | feat: the slate change; `scripts/check-nhl-slate-espn-id.mjs`; three real fixtures in `outbox/`; the check wired into `deploy.yml` and `guards.yml`; `src/route-provenance.js` regenerated (one line); the stale comment in `src/ambient-do.js` corrected |
| `b120cfe0` | fix: the check read a response with no games list as an empty slate (a flagged absence-collapse site, 22 against a baseline of 21); it now FAILs as a case of its own |
| (this commit) | docs: CONTRACTS.md, the CC-CMD status, this record, HANDOFF, the live probe and its output; `jubilant-bassoon` `fd9982f2` carries the byte-identical CONTRACTS.md |

## Rule 90: each assertion failed on purpose

- The check goes red 17 ways on the pre-change `src/` (`git archive HEAD`), and green on the changed one.
- `--mutate`: 13 mutants, each in a copy, anchor unique and applied, each red for the case it was written for (never asks the archive; envelope drops the key; only final games; null when unmatched; NHL id served for a GameDO-only game; number not string; `g.id` rewritten; archive failure throws; archive failure says ok; read for a day with no game; missing binding not named; read twice; date not passed).
- The live probe was run before the deploy and went red (`matched 0 of 11`, `RESULT: FAIL`, exit 1), then green after (`matched 43 of 50`, PASS).
- Independent reading (Rule 100): the expected ids come from ESPN's own scoreboard joined by exact club name (accents folded: the NHL says "Montréal", ESPN "Montreal"), not from the rule under test.

## Verified vs not

Verified, deployed relay, 2026-12-27 15:28Z (`outbox/nhl-slate-espn-id-live-probe-2026-12-27.out`): six dates, 50 games, **43 carry the id**, each equal to ESPN's own event and to exactly one ESPN-keyed archive row; the 7 of 2026-12-28 carry none (no archive row for that date); two controls fire. `/v2/gio` NHL: `identity.espn` `slate` for a matched game, `none` and `espnEventId: null` (200) for a game with no id; `/v2/gio/journalism` 200.

Not verified: an NHL game in play (none was); a playoff game (not read by the lookup); the live-score path on a captured live body (it was run on a DERIVED body); the two relay behaviour changes below, which are read from source.

## Two behaviour changes in the relay (read from source, not observed)

1. `src/analytics-engine.js` Phase 9 `field_pick` (NHL is in PHASE9_SPORTS) matches by `espnEventId`: an NHL archive candidate now receives `start` (the prime-time point) and the live period and scores (the tier logic). NHL's pick may differ from before. Watch it.
2. `src/ambient-do.js` closing-odds capture matches a due NHL game by `espn_event_id` where it has one, among rows that already carry a `start_time`, with the same exactly-one-row rule; by names where it has none.

## Consumers (the owner's concern: nothing in field-tonight broken for the laboratory)

- **field-tonight** (checked as a repo, not only at tonight's time): in `src/`, only `LiveFeed.fs` reads a slate game's id; `Desk.fs` and `Gio.fs` read archive rows and `/v2/gio` bodies; no probe, render check or mutation entry assumes an NHL slate has no id; the suite rows that pin the id-less shape run on committed captures and are unaffected. The deployed page was driven in Chromium at 00:45Z on 2026-12-28 (7:45 pm ET on the field day 2026-12-27, no `?date`) with the NHL slate answered by the LIVE relay's own body, in four shapes (id-less, live, two ids swapped, one id removed; games in play DERIVED). Id-less and live read the same; the swap moves the scores (it joins by id); a game with no id still reads by name; no page error. An earlier version of this check read nothing (all shapes identical, a game at 3 pm ET, a selector that did not see the live node) and was discarded, not reported.
- **jubilant-bassoon**: `_v2SectionGame` maps by `fg.id` and sets `espnEventId: null`; nothing reads the new key.
- **field-laboratory**: `LiveFeed.readingFor` is the same id-first join as tonight's. Not driven in a browser.
- No code in field-laboratory, field-tonight or jubilant-bassoon was changed, except the CONTRACTS.md mirror.

## Errors found, mine and not mine

1. **The first deploy (run 52117990888, `62488445`) failed at "No absence-collapse site appears beyond the baseline"** and deployed nothing. Cause: my check script's `?? []` on the response's games list. My local sweep had run only single-line `node`/`python3` steps of `deploy.yml` and skipped `bash` and multi-line steps, so it missed it. Fixed in `b120cfe0` by removing the collapse, not by raising the baseline. Lesson recorded: sweep every runnable step, serially.
2. **My second local sweep ran the gate steps 8-way parallel, and the `mutate-*` scripts edit and restore the working tree**: they contaminated each other (13 false reds), and I stopped it mid-run, leaving 152 `src/.mutant-tree-*` directories (gitignored) that made two later steps red until I removed them. Nothing contaminated was committed: the staged file list and line counts of `62488445` were checked against the intended edits before it was made, `b120cfe0` is one file, and `src/` equalled the committed `62488445` after the restore (`git diff --quiet HEAD -- src`). Re-run serially, all 13 steps and 6 more green.
3. **An unexplained CI stall, second occurrence.** `Repo guards` run 52117990904, step 44 (`scripts/mutate-check-retired-model-ids.mjs`): the mutant "a prefix match counts" took exactly 120.0 s (14:16:05.63 to 14:18:05.64, the harness's own `timeout: 120000`) and was reported `ERROR`; the other nine mutants took 0.1 s each, and the same step passed in 1.3 s in the deploy run beside it. This is the same step and symptom as the 120 s stall recorded on the first attempt of the previous deploy. NOT reproduced: 24 simultaneous local runs, all 11 s, none stalled. Cause not found; it is not caused by this change. The next run of both workflows (`67e1b557`) passed the step. Carry-forward below.
4. Earlier in the session, and corrected in the docs already: the claim that tonight never asks for an NHL game (it does, by the archive row's id).

## Carry-forwards, each with where it lives

1. **The laboratory half, CLOSED later the same day without deleting the join** (owner: "Keep join, fix docs"). Measured: all 15 NHL playoff rows of 2026 (`postseason_games`) carry a null `espn_event_id`; deleting the join would degrade a card from such a row, AFLW (no id by design) and a game with no verified twin. Comment-only commits: field-laboratory `3596cf5c` and the correction `a8b34f61`, field-tonight `9679a4d` and its correction. **Corrected the same day** (the owner asked what the playoff rows look like): the first wording said a playoff card can never have an id; the 2026 rows predate the ESPN-keyed writer (first NHL row 2026-09-19 10:01:45), and a playoff game written after it, MLB 2026-10-14 (`MLB_2026-10-14_e401908032`, ESPN `season.type` 3), is ESPN-keyed in `regular_season_games`. The CC-CMD has the account and the withdrawn Done clause.
2. **Watch NHL `field_pick`** after the next Phase 9 cycles (behaviour change 1).
3. **The 120 s stall** of the retired-model-id mutation harness: needs a CI run that records which child is blocked and on what (a candidate: its `execFile` default `maxBuffer` against the prefix mutant's large output; not tested). A CC-CMD should be filed if it recurs.
4. A 2027 NHL playoff game will probably be written ESPN-keyed into `regular_season_games` (the MLB analogue above) and so carry an id on the slate; NOT observed for the NHL. The 2026 playoff rows have none (15 of 15 null) and are read by the name join. Check the first playoff slate in April 2027: do its `/v2/games?sport=nhl` games carry `espnEventId`, and did the archive write them ESPN-keyed.
5. Carried from the earlier part of this session, unchanged: lab `docs/CC-CMD-2026-12-26-gio-archive-journalism-landing.md` items 2-5, tonight mutation entries for `GioJournalism.fs` and the click-for-claim blocks, and the owner's open calls in the 2026-12-26 session doc.
