# A drawn game's story label is "Level finish" (2026-12-31)

**Date:** 2026-12-31 · **Branch:** main · **HEAD:** `eb75bd3f9` → `91f043bf2` (the label) → `d187608d8` (the quoted
sentence; its own record, `outbox/cc-session-2026-12-31-quote-initial.md`) → `f515cf000` (a local merge of origin/main at
`2c75288d7`: eight commits, no code) → the commit carrying this record.
**Not pushed.** Nothing here is deployed.

**Order.** Owner, 2026-12-31. The question had two parts; the second was "build locally, without pushing, the field-tonight
change that asks for soccer matches, plus a relay label for drawn matches?" The answers: "Yes, save it, add the line and push",
then "that applies to 1 and 2 and the winter classic item(s) from above". Part 1 (the record commits) was pushed at 13:15 to
13:16 UTC. This is the relay half of part 2: built and committed locally. A push needs a further yes.

**Work orders read (BUILD-ON-A).** Searched by content (`storyShape`, `routine_hold`, `Routine hold`, `classifyStoryShape`,
`classifyShape`) over `docs/` here and in field-laboratory, field-tonight and jubilant-bassoon: no work order here names the
story label. The route's landing work order is field-laboratory `docs/CC-CMD-2026-12-26-gio-archive-journalism-landing.md`
(open); this is its item 6. `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md` (done) pins the writer's packet by its header
prefixes, `Story shape:` among them, and by its size; the prefix is unchanged and both labels are 12 characters. No ruling or
hold names the label. The older open question about labels chosen partly from the drama figure is where it was: the new label
reads the final score and nothing else.

## Why

`classifyStoryShape` ends in a default, `routine_hold` ("Routine hold"). A drawn game fell through to it: nobody held anything.
Read on the deployed relay on 2026-12-31: Man City 3, Chelsea 3 (2026-12-12) was served as "Routine hold" above the route's own
lead, "Man City and Chelsea finished level without an archived outlier to separate them."

## Built (`91f043bf2`, one concern)

- `src/gio-journalism.js`: `SHAPE_LABELS` gains `level_finish: 'Level finish'`. In `classifyStoryShape` a final score that is
  level takes the default's place and nothing else's: `late_heist`, `rematch_flip`, `second_half_separation`, `quiet_crack` and
  `wire_to_wire` are tested after it, in the order they had, and still win. Only a score that was read counts: a row with no
  score is not a draw (the margin reads a missing score as 0, so the rule asks whether both scores were read).
- One caller (`assembleGioJournalism`), one reader of the label in a prompt (`formatEditorialPromptPacket`, the line
  `Story shape: <label>`). Fires per request of `GET /v2/gio/journalism` and where the recap backfills build the writer's block;
  it writes nothing to KV, D1 or R2.
- `scripts/check-gio-journalism.mjs`: row J17, and mutants M15 to M19. `CONTRACTS.md`: the key list of the
  `/v2/gio/journalism` entry, and the counts in "Held by". jubilant-bassoon `7d41d0ab` carries the same bytes (committed
  locally there, not pushed).
- `outbox/fixture-archive-row-epl-man-city-chelsea-2026-12-12.json`: the archive's row as `GET /context/date/2026-12-12`
  served it on 2026-12-31, whole. J17 reads it; nothing in the row is typed.

**ADR-002.** The label states what the final score shows. The route serves finished games only and on request.

## Relay contract (Rule 65)

- `GET /v2/gio/journalism?sport=<any non-empty>&date=<YYYY-MM-DD>&event=<ESPN event id | archive row id>`;
  `Cache-Control: public, max-age=300`. `storyShape {key, label}`; `key` is now one of `wire_to_wire`, `late_heist`,
  `second_half_separation`, `rematch_flip`, `quiet_crack`, `level_finish`, `routine_hold`.
- **Client consumer:** field-tonight `src/GioJournalism.fs` (`fromString`, `shapeOfKey`); the page prints `label` as served and
  does not refuse a key it does not know. The laboratory's and field-tonight's `src/ArchiveBrief.fs` carry the same rule in F#
  (`LevelFinish`); field-laboratory `f8edc888`, committed locally.
- **Integration status:** STAGED (below). **Known mismatches:** none in the shape. One difference by construction: the F# type
  holds scores as integers, so "a row with no score" exists only here.

## Verified here

- **Red first.** J17 was written before the change and failed on the unchanged source: got `routine_hold` / "Routine hold",
  wanted `level_finish` / "Level finish".
- `node scripts/check-gio-journalism.mjs`: 17 of 17 rows. `--mutate`: 19 of 19 mutants caught.
- The three other guards that read the packet: `check-gio-r2-depth` (25 sync and 4 async rows; 39 of 39 mutants),
  `check-gio-editorial-wiring` (45 of 45 mutants), `check-gio-editorial-live` (8 of 8 rows; 21 of 21 mutants).
- **Replayed on served data** (`outbox/gio-level-finish-replay-2026-12-31.mjs`, read-only: it asks the deployed route for each
  finished game of a slate and gives the served score and beat notebook to this checkout's `classifyStoryShape`):
  - two dates (`.out`, requested 13:33 UTC): checked 102 of 103 slate rows, every sport (1 has no ESPN id). 13 level finishes:
    served "Routine hold" 13, this checkout "Level finish" 13. 89 decided games: none given the level label.
  - 41 dates, level scores only (`.wide.out`, 13:34 UTC): checked 158 of 1,503 slate rows (45 not final, 1,298 final and not
    level, 2 level with no ESPN id). Served "Routine hold" 148 and "Quiet crack" 10, and nothing else; this checkout "Level
    finish" 148 and "Quiet crack" 10. The 10 each carry a broken thread.
- **Premise tried (Rule 100):** "a level score is only ever the default or a quiet crack today". If a level finish were served
  under another label, the rule's place in the order would matter more than stated. 158 of 158 level finishes over 41 dates are
  one of the two.
- **The replay can fail.** Against a copy of the module with the rule removed (`.broken-on-purpose.out`): `RESULT: FAIL`.
  With `--deployed` before any deploy (`.before-deploy.out`): `RESULT: FAIL`, "the deployed relay serves routine_hold, this
  checkout says level_finish".
- One of the 158 is an NFL game: Steelers 13, Ravens 13 (2026-12-20). ESPN's summary for event 401873128 says Final/OT with
  13-13, so it is a tie and the label is right for it.

- **Every check step of the deploy and guards workflows, run here before any push.** This repository has no git hooks, so
  its checks run only in CI. A script of this session (in the scratchpad, not committed) reads the two workflow files and runs
  every `run` step of the deploy job that comes before the Worker upload and every `run` step of guards, once per distinct
  command text, in two halves, each in a scratch clone in a folder named `field-relay-nba`. Coverage, the same in every run
  below: 249 command texts; 3 "Bootstrap KV namespace" steps are left out by the script's filter; the 47 steps after the
  upload are left out because they read the deployed Worker.
  - **Run 1** (about 14:01 to 14:41 UTC), `91f043bf2` and these records as drafted: 247 of 249 passed. Red: deploy step #68
    (the absence ratchet), because that clone's folder had another name and the step refuses that; read again in a folder
    named `field-relay-nba` it printed `ratchet OK`. Red: guards step #75 ("Every archived game is dated on the ET day of its
    own kickoff"), which needs `RELAY_SHARED_SECRET` and cannot run in this sandbox.
  - **Run 2** (15:19 to about 15:34 UTC), the first version of the quote commit: stopped by me, when step #68 turned out to
    be a real failure of that commit (its replay script; the account is in `outbox/cc-session-2026-12-31-quote-initial.md`).
    The commit was corrected and is `d187608d8`.
  - **Run 3** (15:37 UTC), `d187608d8`: stopped by me after 5 minutes. origin/main had moved by eight commits (twelve files
    under `outbox/` and `HANDOFF.md`, no code), and a run on a tree other than the one a push would send proves less. The
    eight were merged locally (`f515cf000`).
  - **Run 4** (15:45 to 16:20 UTC), `f515cf000` and these records as drafted, each half in a clone that holds nothing left by
    an earlier run: 248 of 249 passed. Deploy step #68 ran in full this time and passed. Red: guards step #75 again, for the
    same reason: its self-test half passes (15 of 15 fixtures) and the half that reads the archive ends "RELAY_SHARED_SECRET
    must be set". In CI that step last ran green in the guards run on `eb75bd3f9` (run 52971410499, success).
  - After run 4 three sentences of these records changed (this list, the HEAD line at the top and one phrase of the
    close-out entry). On the tree as committed, the guards steps that read records were run once more and passed (the
    banned-provider guard, document citations, staged verifiers, handoff claims and their mutation run, CC-CMD status and its hook test, close-out
    session docs, handoff currency, commit prose: 17 commands), and so did the absence ratchet (`ratchet OK`).

## STAGED (Rule 74)

- **What:** the deployed relay serving "Level finish" for a drawn game, and the recap writer's block carrying it.
- **Blocked by:** not pushed. The owner approved a local build.
- **Unblocked by:** the owner's yes to a push of `91f043bf2` and this record to `main` (with jubilant-bassoon `7d41d0ab`, which
  the contract identity check compares), and the deploy that follows.
- **Verify after the deploy:** `node outbox/gio-level-finish-replay-2026-12-31.mjs --deployed 2026-12-12 2026-12-30` must end
  `RESULT: PASS (the deployed relay serves this checkout's label for every level finish)` and exit 0. Known-bad value:
  "Routine hold" for Man City v Chelsea of 2026-12-12.

## Not verified

- Anything on the deployed relay with this change.
- A recap written with the new label in its block: none can exist before a deploy.

## Observed, not acted on

- The archive's row `NFL_2026-12-20_e401873128` carries `went_to_ot` null; ESPN says Final/OT.
- The player notes the route serves for Man City v Chelsea name "M. Rogers" under Chelsea. Read 2026-12-31 on
  `GET /bsd/events/209683/lineups` (the provider's team sheet for this match): Morgan Rogers (id 511) and Cole Palmer (id 395)
  are both listed among the away side's players, and the away side is Chelsea. The note follows the sheet.
