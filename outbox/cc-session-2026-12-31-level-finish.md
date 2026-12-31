# A drawn game's story label is "Level finish" (2026-12-31)

**Date:** 2026-12-31 · **Branch:** main · **HEAD:** `eb75bd3f9` → `91f043bf2` (the label) → `d187608d8` (the quoted
sentence; its own record, `outbox/cc-session-2026-12-31-quote-initial.md`) → `f515cf000` (a local merge of origin/main at
`2c75288d7`: eight commits, no code) → `ceb3f72f8` (this record) → `8f7921f16` (a merge of one workflow commit, one file
under `outbox/`).
**Pushed 2026-12-31 16:24 UTC and deployed 17:05 UTC**, on the owner's "Yes, push all four once the run passes". What was read
on the deployed relay is under "After the push" at the end. Everything above that section was written before the push and is
left as written, except the lines that said nothing was pushed.

**Order.** Owner, 2026-12-31. The question had two parts; the second was "build locally, without pushing, the field-tonight
change that asks for soccer matches, plus a relay label for drawn matches?" The answers: "Yes, save it, add the line and push",
then "that applies to 1 and 2 and the winter classic item(s) from above". Part 1 (the record commits) was pushed at 13:15 to
13:16 UTC. This is the relay half of part 2: built and committed locally. The yes to the push came later the same day.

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
  `/v2/gio/journalism` entry, and the counts in "Held by". jubilant-bassoon `7d41d0ab` carries the same bytes (pushed
  2026-12-31 16:24 UTC, before this repository's push).
- `outbox/fixture-archive-row-epl-man-city-chelsea-2026-12-12.json`: the archive's row as `GET /context/date/2026-12-12`
  served it on 2026-12-31, whole. J17 reads it; nothing in the row is typed.

**ADR-002.** The label states what the final score shows. The route serves finished games only and on request.

## Relay contract (Rule 65)

- `GET /v2/gio/journalism?sport=<any non-empty>&date=<YYYY-MM-DD>&event=<ESPN event id | archive row id>`;
  `Cache-Control: public, max-age=300`. `storyShape {key, label}`; `key` is now one of `wire_to_wire`, `late_heist`,
  `second_half_separation`, `rematch_flip`, `quiet_crack`, `level_finish`, `routine_hold`.
- **Client consumer:** field-tonight `src/GioJournalism.fs` (`fromString`, `shapeOfKey`); the page prints `label` as served and
  does not refuse a key it does not know. The laboratory's and field-tonight's `src/ArchiveBrief.fs` carry the same rule in F#
  (`LevelFinish`); field-laboratory `f8edc888`, pushed 2026-12-31.
- **Integration status:** VERIFIED on the deployed relay, 2026-12-31 17:08 UTC ("After the push"). The page that prints the
  label for soccer is field-tonight `586e635`, pushed 17:12 UTC; its own record says what was read there. **Known mismatches:** none in the shape. One difference by construction: the F# type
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

## STAGED (Rule 74): unblocked and read, 2026-12-31

- **What was staged:** the deployed relay serving "Level finish" for a drawn game, and the recap writer's block carrying it.
- **What blocked it:** the commit was not pushed. **What unblocked it:** the owner's yes, the push of 16:24 UTC and the deploy
  that ended 17:05 UTC.
- **The command, run after the deploy:** `node outbox/gio-level-finish-replay-2026-12-31.mjs --deployed 2026-12-12 2026-12-30`
  ended `RESULT: PASS (the deployed relay serves this checkout's label for every level finish)`, exit 0. The known-bad value,
  "Routine hold" for Man City v Chelsea of 2026-12-12, is gone. Output: `outbox/gio-level-finish-replay-2026-12-31.after-deploy.out`.

## Not verified

- A recap written with the new label in its block. The block carries the label (the line `Story shape: Level finish`, read in
  the packet built from the served brief of Wolves v Millwall of 2026-12-12); no recap written after the deploy was read.
- Level finishes outside the dates read: two dates in the replay, eleven slates in the comparison below.

## Observed, not acted on

- The archive's row `NFL_2026-12-20_e401873128` carries `went_to_ot` null; ESPN says Final/OT.
- The player notes the route serves for Man City v Chelsea name "M. Rogers" under Chelsea. Read 2026-12-31 on
  `GET /bsd/events/209683/lineups` (the provider's team sheet for this match): Morgan Rogers (id 511) and Cole Palmer (id 395)
  are both listed among the away side's players, and the away side is Chelsea. The note follows the sheet.

## After the push (2026-12-31)

Times are UTC.

- **The yes.** A status note at 15:52 told the owner how many local commits were waiting ("relay 4, laboratory 2,
  field-tonight 2, app 1") and that the full run was under way. The owner answered "Yes, push all four once the run passes".
  The run is run 4 above (248 of 249; the one red step needs a secret this sandbox does not hold and is green in CI).
- **Pushed.** jubilant-bassoon first, 16:24:05 (`7c90c1c0..b87c4129`); this repository 16:24:32 (`a49045886..8f7921f16`); the
  laboratory 16:24:43 (`cd5d5c9b..bf2e84fd`). The first push here was refused at 16:24:06: in the 45 seconds between the
  fetch and the push a workflow had committed one file under `outbox/`. It was merged (`8f7921f16`); the handoff-claims,
  handoff-currency and close-out checks and the commit-prose check were run again (exit 0 each); the two copies of the
  contract compared equal; and the push went through. The app's contract check read this repository at 16:25:02, after the
  push, and passed.
- **Runs on `8f7921f16`.** "Deploy RELAY Worker" `52999080863`: success, 16:24:34 to 17:05:20, the deploy job 247 of 247 steps
  and the post-deploy job 19 of 19. "Repo guards" `52999080845`: success, 126 of 126 steps, ended 17:18:11. "CONTRACTS.md
  identity check" `52999080867` and the Drive upload `52999080841`: success. In the app, the identity check `52999015217` and
  "Smoke Test + Live Verify" `52999015163`: success. In the laboratory, `guards` `52999107056` and `verify` `52999107006`: success.
- **The label on the deployed relay, 17:08:41.** The staged command above: 102 of 103 rows of the two slates checked (1 has no
  ESPN id), 13 level finishes, served now `{"Level finish":13}`; 89 decided games keep the labels they had (78 "Routine hold",
  7 "Quiet crack", 3 "Rematch flip", 1 "Late heist"). The same script over the same two dates at 13:33, before the deploy and
  without `--deployed` (so the served labels were printed and not required), printed `{"Routine hold":13}` for the 13
  (`outbox/gio-level-finish-replay-2026-12-31.out`).
- **The same 512 briefs before and after.** `outbox/gio-journalism-deploy-diff-2026-12-31.mjs` compares what the route served
  at 15:01 (512 briefs of 11 slates, kept in `outbox/gio-journalism-before-deploy-2026-12-31.json`) with what it served at
  17:16 (`outbox/gio-journalism-after-deploy-2026-12-31.json`): **52 story labels changed, every one from "Routine hold" to
  "Level finish"**, and no other label moved. For one of the 52 (Wolves v Millwall of 2026-12-12) the two answers were compared
  field by field: `storyShape.key` and `storyShape.label` differ, and two `fetchedAt` times; nothing else in `storyShape`,
  `brief` or `analyses`. Output `outbox/gio-journalism-deploy-diff-2026-12-31.out`, `RESULT: PASS`. The script was broken on
  purpose eight ways, two of them on the label (a decided game given another label; a level finish served under another
  label), and each was caught by the line that names it (`outbox/gio-journalism-deploy-diff-2026-12-31.broken-on-purpose.out`;
  the breaks are `outbox/gio-journalism-deploy-diff-2026-12-31.break.mjs`, no request made).
- **Coverage of those two reads.** Two dates in the first, the 512 briefs the earlier replay had saved in the second. Every
  other finished game is not covered. The quote's part of the same comparison is in
  `outbox/cc-session-2026-12-31-quote-initial.md`, "After the push".
- **This section's own push.** The commit that adds the two "After the push" sections and their evidence files was pushed
  on the owner's later message, "Any pushes that are needed are a yes to all".

