# CC session 2027-01-02: stored night write-ups that give a drawn match a winner (relay)

**Date:** 2027-01-02 (UTC). Written at 08:35 UTC.
**Repo:** field-relay-nba, branch `main`.
**HEAD progression:** `c53d3a13b` → the commit that records the World Cup pass's done-read → the commit carrying this note.
**State when written:** a plan of 319 corrections is prepared and checked. **Nothing has been written to the database.** No source file changed.
**Added 2027-01-02, 12:42 UTC:** the 319 corrections were applied at 12:26 UTC on the owner's "All approved" and read back. The record is `outbox/cc-session-2027-01-02-approved-corrections-applied.md`.
**Earlier records this builds on:** `outbox/cc-session-2026-12-29-approved-picks.md` here ("report a drawn game as a win in 157 rows ... Not fixed.") and the app's `outbox/cc-session-2026-12-29-draw-writeups.md` ("The 157 stored night write-ups (not approved)."). No work order covers stored night write-ups, so this is recorded as those were, in a session note.

## What the owner asked for

Owner, 2027-01-01 (UTC): "B1-B5, picks approved." Pick B4 in my own words, as I had put it to the owner on 2026-12-30 (not the owner's words): 157 app write-ups call a draw a win; find which are still shown and fix only those.

Owner, 2027-01-02: "All open decision pushes approved". My reading of that, not the owner's words: it covers the push of these records. It does not cover a change to stored text, which is shown before and after and asked once.

The owner's steer on an earlier set of stored-text corrections in this thread: "correct information while rewriting and deleting as little as possible".

## Which are still shown

1. **The app: none.** It writes a night write-up with `archiveBrief('night_owl', …)` and never reads a stored one back. What it shows comes from the device's own cache.
2. **field-tonight: every one, on request.** The relay's day feed (`GET /context/date/<day>`) serves each night write-up whose row day is that day. The page lists them under "Desk Briefs", group "Night Owl", for whatever day `?date=` opens (`renderDeskBriefs` in `src/Scoreboard.fs` there), and `briefsByGame` (`src/Desk.fs`) can put one on the back of a card when no relay brief joins the match.
3. **New ones are right.** The app fix went live on 2026-12-30 at 02:52 UTC. None of the 319 rows below was written after it (the last at 2026-12-29 22:13 UTC).

So "still shown" is all of them, through a day a reader picks. Today's page shows none that is false.

## What was read

- **The set.** The app's night write-ups (`brief_type = 'night_owl'`, `source = 'client'`) on matches the archive holds as finished with a level score: **536 rows on 305 matches**, row days 2026-06-27 to 2027-01-02. 524 were found in the live relay's day feeds for 83 days, by joining each write-up to the feed's own games; one join of `briefs` to the archive's games in D1 found 12 more. The texts are the stored texts as the day feeds served them on 2027-01-02 at about 07:36 UTC.
- **Left out, 6 rows.** Five rows of three World Cup knockout matches that ESPN shows were decided on penalties (760489, 760499, 760508): a winner is true there. One World Cup group row (760471, Japan 1-1 Sweden): not checked.
- **Read, 530 rows on 301 matches**: 529 on soccer matches and one on an NFL tie (Steelers 13-13 Ravens, unchanged).
- **ESPN, for every match with a changed row (213 matches):** the summary shows full time, no winner on either side, no shootout, the archive's own level score, and a regular-season or league-phase match.

The count of 157 from 2026-12-29 cannot be reproduced: neither its rule nor its list of rows was recorded. The plan file here is the list for this count.

## The rule, in plain words

A piece of text is cut when it says one of these of a match that ended level with no decider:

1. a side won, was beaten, or took "the victory", "the win" or a "margin of victory";
2. a side advanced, progressed, went through or went out;
3. the match went to extra time, penalties, a shootout, away goals or a tie-break;
4. the draw "functions as a win".

The cut is the smallest that removes the claim. A sentence that denies the claim ("neither side found a winner") is kept.

| kind of cut | cuts | rows |
|---|---|---|
| a clause, the sentence stays | 268 | 244 |
| a later sentence with nothing true left in it | 57 | 47 |
| the first sentence replaced by the app's own result line | 46 | 46 |
| a false tail, trimmed back to the plain statement of the draw | 35 | 35 |
| an exact piece of text, by hand after reading | 31 | 24 |
| a word group ("margin of victory" to "margin") | 9 | 8 |

240 rows have one cut; 66 have more than one kind. The result line is the app's own wording with ESPN's club names, home side first: "Como and AS Roma finished level, 0–0." Its 205 words across 46 rows are the only words added anywhere. The texts are 5,128 words shorter in all, by the tool's own count.

One row is a special case and is named here so it is not a surprise: `night_owl_2026-12-06_espn:401879215` narrates a 3-0 Crystal Palace win with a clean sheet. ESPN: Aston Villa 3-3 Crystal Palace; Palace led 3-0 at 42 minutes, Villa scored at 79', 84' and 90'+5'. Eze and Schlupp, whom it names, are not in either team sheet; Mateta scored the first goal. It reduces from 90 words to 14: "Aston Villa and Crystal Palace finished level, 3–3. Jean-Philippe Mateta converted the primary opportunity." Every other row keeps 25 words or more.

### Changed rows by competition (ESPN's names) and by month of the row day

| competition | rows | | month | rows |
|---|---|---|---|---|
| English League One | 73 | | 2026-07 | 1 |
| English League Championship | 54 | | 2026-08 | 5 |
| English Premier League | 35 | | 2026-09 | 44 |
| English League Two | 31 | | 2026-10 | 78 |
| Spanish LALIGA | 31 | | 2026-11 | 84 |
| UEFA Europa League | 27 | | 2026-12 | 107 |
| German Bundesliga | 16 | | | |
| MLS | 15 | | | |
| UEFA Conference League | 13 | | | |
| French Ligue 1 | 11 | | | |
| Italian Serie A | 8 | | | |
| UEFA Champions League | 5 | | | |

## The files

| file | what it is |
|---|---|
| `outbox/night-writeup-corrections-2027-01-02.json` | the plan in the corrections tool's format: 319 rows, each with its whole old and new text, both hashes and the new word count. It is also the saved copy that `mode=restore` writes back |
| `outbox/night-writeup-corrections-2027-01-02-rows.md` | the same 319 rows for reading: the match, the row id, the word counts and each cut |

## What was checked, and what was not

1. **The plan against its sources, when it was built.** Each row's old text equals the stored text as served; each row is a `night_owl` row from the app; each match's ESPN line shows full time, no winner, no shootout and a level score; hashes and word counts are computed as `scripts/apply-recap-shot-corrections.mjs` computes them; no row is named twice. 319 of 319.
2. **A second script that shares no code with the rule.** For every changed row it compares old and new word by word: every added word must lie inside ESPN's result line at the start of the text; the result line must carry ESPN's names and score; the text must start with a capital, end with a full stop, and have no doubled space, no space before punctuation, no sentence starting in lower case, no word left hanging at a sentence end, and 8 words or more. Unchanged rows must be identical. **319 rows, 0 faults.**
3. **That script has failed on purpose** (Rule 90): a foreign word added, the last full stop dropped, a hanging word at the end, two sentences swapped, a double space, another score in the result line, another club in the result line, a sentence starting in lower case. **8 of 8 caught**, and 0 faults on the untouched data.
4. **Reading.** In the texts as they would stand: every kept sentence with a win word (80), an advance word (33), a decider word other than "regulation" (16), the 57 uses of "regulation", and 45 sentences that imply a result. In full: all 30 changed rows dated 12-12 to 12-16, all 35 trims, the 9 word cuts, all 194 distinct removed clauses, the 14 cuts that took the middle out of a sentence, and each hand-cut row.
5. **ESPN's goals** for the three rows where a cut turned on when the goals came: 401878741 (no goal after 61 minutes, so its "added period" sentences are cut), 401881214 (the equaliser was a penalty at 90'+2', so "decided from the spot" is kept and only the invented shootout is cut) and 401879215 (above).

**Not run:** the tool's own check mode against the database. It needs the relay secret and a runner, and it is the first step of an apply.

### Faults found on the way, each fixed before any output was used

| fault | how it was found | fix |
|---|---|---|
| the tail trim left broken sentences in about 20 of the first 42 | reading every trim | the trim was rewritten; all trims re-read |
| the patterns missed a plain false claim in about 20 rows | reading every kept sentence with a win, advance or decider word | exact-text cuts by hand, and two more patterns |
| the second script gave four false alarms, and the fix for them hid one real break (`2026-09-27_espn:401880837`) | listing the 14 cuts that took the middle out of a sentence | a hand cut |
| one hand cut was wrong ("decided from the spot", 401881214) | ESPN's goals | removed |
| two pattern cuts took text that is not a result claim ("functions as a stalemate", "claiming the result") | reading the removed clauses | narrowed; those two rows are unchanged again |

## Left as they are

Listed so that nobody takes the corrected texts for checked in full. Counts are in the texts as they would stand after the corrections (530 rows).

- **"Series record" sentences:** 90 sentences in 86 rows ("holds a 0-points advantage over Brest in their current head-to-head series record"). Not a winner claim; not checked.
- **Play that "proved decisive" or was "the difference"** in a drawn match: 7 sentences in 6 rows.
- **A draw that "felt like" a win or a defeat:** 6. **A side that "claimed" or "clinched the result":** 5. **"Next round":** 4. **"Moves forward":** 4. **"Return leg"** in a league-phase match: 3.
- **Not checked at all:** possession, xG, shots, table positions, points totals and player names, except the three players of the Aston Villa row.
- **The kept text was searched by word family and read in part**, as listed under "Reading"; it was not read in full.
- **Seen, and no part of this:** a raw drama figure ("drama peak of 78/100") in two of the 530 (`night_owl_2026-08-02_espn:761705`, `night_owl_2026-12-08_espn:401915371`), not judged here (jubilant-bassoon `docs/ADR-002-CONTEXT.md` is where that is judged); "thriller" in two rows; "2024 campaign" in five; the app writes most matches' night write-up twice, on the match day and the day after (536 rows on 305 matches).

## Considered and not chosen

- **Hiding the rows on the page.** The false text stays in the feed for every other reader of it.
- **Deleting the rows.** The true text goes with the false, and the steer is to delete as little as possible.
- **Rewriting the sentences.** Nothing is written here except the 46 result lines, which are the app's own fixed wording.

## STAGED (Rule 74)

- **What:** the 319 corrections in `outbox/night-writeup-corrections-2027-01-02.json`.
- **Blocked by:** the owner's yes. It is a change to stored text, and it runs on a runner.
- **Unblocked by:** that yes.
- **Verify:** dispatch `apply-recap-shot-corrections.yml` with `mode=check` and `plan_file=outbox/night-writeup-corrections-2027-01-02.json`; its result file must say `planned: 319` and `before: {"pending": 319}`. Then `mode=apply`; its result file must say `after: {"done": 319}`, no `write_errors` and no `not_as_planned`. A row whose stored text is neither the old nor the new text fails the run and is left alone. Then read three corrected rows back through `GET /context/date/<day>`.
- **Undo:** the same workflow with `mode=restore`.
- **Applied (added 2027-01-02, 12:42 UTC):** check run 53297042266 said `planned: 319` and `before: {"pending": 319}`; apply run 53297175056 said `after: {"done": 319}` with no write error and nothing off plan. Read back through `GET /context/date/<day>`: checked 40 of 319 rows, 40 equal to the plan's new text. The rest of the read-back is in `outbox/cc-session-2027-01-02-approved-corrections-applied.md`.

## Not built

- The scripts that made the plan are scratch files and are not committed; the plan file holds every row whole, before and after. No standing check was added: the app's writer is pinned by its own `scripts/check-draw-writeups.mjs` since the fix that went live on 2026-12-30 (UTC).
