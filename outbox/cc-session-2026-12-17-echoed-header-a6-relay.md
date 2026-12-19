# Session 2026-12-17: ask A6, the echoed `FIELD GAME BRIEF` header comes out of stored briefs (relay)

**Covering CC-CMD (found by content, BUILD-ON-A):** field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, finding F7 and ask A6. No new CC-CMD was filed.
**Owner order:** "A1 option 2, A7 about 75 words, then build A6" (rulings recorded in the lab CC-CMD, lab `688c0be7`, pushed with the rest). Read as: build A6 locally and hold the push. A push needs its own yes.
**HEAD progression:** starts at `61ec6ca` (origin/main when this was built). Pushed to `main` after a rebase onto `525fe6c`: `83184cd` (code) and `2c2e472` (this file and HANDOFF).
**Status:** PUSHED AND DEPLOYED 2026-12-18T00:16:50Z (Deploy RELAY Worker run 50184017603 `success`; its step "the echoed prompt header comes off stored briefs" printed `ok 58 assertions` and `19 of 19 mutations caught`; Repo guards run 50184017689 `success`). Done condition 1 is met. The production read (done condition 2) is open: 0 of 24 rows touched since the deploy open with the header, but only 3 are game_live rows, so it is not yet a result (read below).

## What changed

| file | change |
|---|---|
| `src/journalism-quality.js` | NEW export `stripEchoedHeader(text)`, a pure function, with the evidence in the comment above it. |
| `src/index.js` | `stripMarkdown` calls it last, after the markdown that can wrap the header has come off. The two pre-game validators (`validatePreGameBrief`, single and batch) are handed the stripped text. The import list gains `stripEchoedHeader as jqStripEchoedHeader`. |
| `scripts/check-echoed-header-a6.mjs` | NEW. 58 assertions. Runs the real strip and the real `stripMarkdown` (its source is cut out of `src/index.js` and compiled, so it is the shipped function) over 12 verbatim stored rows, 2 stored refusals and 15 labelled controls. |
| `scripts/mutate-echoed-header-a6.mjs` | NEW. 19 mutants across both files; each anchor asserted unique and applied. |
| `.github/workflows/deploy.yml` | NEW step "the echoed prompt header comes off stored briefs", beside the other Dim 11 steps. |

**No scoring era.** `scoreProse`, SCALE and every Dim are untouched. The strip runs after the chain, as the ask specifies, so the score is still computed on the text the chain saw (see P6 for what that costs).

## The rule, and where it came from

Strip, from the start of the text only: a line beginning `FIELD GAME BRIEF` (any case, word boundary after BRIEF), then 0 to 2 more non-empty lines, then a blank line, and the whole block at most 200 characters. Anything else is returned as it came: a shape not seen in the data is not guessed at.

## Premises, each tried against stored rows (Rule 100). D1 `field-archive`, read-only, 2026-12-17

| premise | command | result |
|---|---|---|
| P1 the header is in the stored text, not added when the page renders | `brief_text LIKE 'FIELD GAME BRIEF%'` | 404 rows: game_live 186, game_recap 110, pre_game 105, narrative_context 3. The owner's Getafe @ Ajax brief is `pre_game_UEFA Europa Conference League_2026-12-17_e401915731`, and its stored text opens with the header. This resolves what I could not say earlier from the screenshot. |
| P2 the header block never contains prose | longest block, blocks over 140 characters, blocks containing `. ` | longest 140 characters, 0 over 140; the 5 blocks with `. ` are `St.` in a team name (Mississippi St., Texas St., St. Louis) and `vs.` |
| P3 a blank line follows every header | `instr(brief_text, char(10)\|\|char(10)) > 0` | 404 of 404 |
| P4 the phrase elsewhere is not an echoed header | `instr(upper(brief_text),'FIELD GAME BRIEF') > 1` | 4 rows, all stored model refusals ("I cannot write this FIELD Game Brief because ..."). The match is anchored to the start so they are untouched, and two are in the check as stored-row controls |
| P5 the character after BRIEF is a word boundary, and case varies | `substr(brief_text,17,1)`, `GLOB` (case-sensitive) | newline 363, colon 39, space 2; exact case 334 of 404, so 70 are mixed case ("FIELD Game Brief") and the match is case-insensitive |
| P6 stripping after the chain leaves the stored score where it was | the real `scoreProse` on 4 full stored rows, with and without the header | score changes by -1, 0, +1, +2 on scores of 160 to 186; words 93 to 83, 70 to 64, 89 to 78, 106 to 95. Four rows, not a rate. See "Known limit" |
| P7 the pre-game validators are unaffected by the order | read `validatePreGameBrief` in `src/pre-game-batch.js`; run it | REFUTED. Its "names neither team" gate is satisfied by a header that names both teams. A brief whose prose names neither would pass on the header and be stored without it. So both pre-game sites strip before they validate (a control in the check shows the hole and the refusal) |
| P8 every writer passes through `stripMarkdown` | `GROUP BY source` on the 404, and the 8 callers read in source | sources: cron 400, kv_capture 3, completion-trigger 1. The 3 kv_capture rows are `narrative_context`, not a game brief, and are not covered |

## Callers of `stripMarkdown` (Rule 13), all eight, as read from source at `61ec6ca`

Every caller stores or serves the text it gets back, and every one is run after the header strip, which is idempotent and touches only text that starts with the header. Series brief (after the chain, stored); game-brief backfill (after the chain, stored); the single pre-game writer and the batch pre-game writer (a validator runs first, now on the stripped text); the cron game-brief writer (after the chain, stored); the synchronous `/journalism/generate` route; the queue consumer's game-brief route (writes `brief:game:<id>` in KV and the archive row); the queue consumer's job result (`jobs:<id>`). Word counts are computed from the stripped text at the writers read (`finalText.split(...)`), so a stored `word_count` follows the stored text.

## Known limit

`quality_score` is computed by the chain on the text before the strip. On the 4 rows read the score moves by at most 2 points on a 160 to 186 scale when the header is removed; this is a size, not a bound. If it matters, the strip could move in front of the chain, which would change what the scorer is handed (an input change like eras 7 and 8, so a new era). That is a different decision and was not made here.

Historical `word_count` on header rows is overstated by the header's words (6 to 11 words on the 4 rows read). A7's ruling is "about 75 words"; a stored count taken from before the deploy includes the header and should be read with that in mind.

## Verified, locally (2026-12-17)

| check | result |
|---|---|
| `node scripts/check-echoed-header-a6.mjs` | `ok 58 assertions`, PASS |
| the same check on the pre-A6 source (`git show HEAD:` copies of both files, `--quality` and `--index`) | RED, exit 1: 42 of 58 failed, 16 passed (the stored refusals and the controls that must come out unchanged) |
| `node scripts/mutate-echoed-header-a6.mjs` | exit 0, 19 of 19 mutations caught, each by the intended assertion; controls ok (unmodified and comment-only copies pass); tracked-tree `git diff` and `git status` hashes unchanged before and after |
| `workflow-yaml-check` | 283 files, 0 failing |
| `check-game-brief-finality-forwarded` and its harness (30 of 30), `pre-game-batch-test` (the two scripts that name the text I edited) | pass |
| every non-mutation `node scripts/*.mjs` command in `deploy.yml` and `guards.yml` | 263 distinct commands; 260 exit 0; 3 non-zero: `check-queue-partition --live` and `check-sport-canonicaliser --live` stop at "RELAY_SHARED_SECRET is not set" (runner-only, not run here), and `check-empty-catches` was cut at a line continuation by my own extraction and exits 0 with the arguments the workflows give it |

**The mutation sweep over `src/index.js` (checked 33 of 152 `scripts/mutate-*.mjs` harnesses).** CI runs every harness its two workflows name, and a changed anchor in `src/index.js` would fail the deploy, so each harness that names that file was run here, in series, with no concurrent edits. 41 harnesses contain the literal `src/index.js`; 33 are named in `deploy.yml` or `guards.yml` and were run with the workflow's own arguments (one with `--anchors-only`, as CI does). Result: 33 of 33 exit 0. First pass on the uncommitted tree: 28 exit 0, 4 refused to start because they will not mutate a dirty `src/index.js` (`mutate-fifa-rank-names`, `mutate-fill-spend`, `mutate-odds-attribution`, `mutate-team-key-substitution`), and `mutate-cbbd-proxy` hit my own 900 s cap with 432 caught and 1 harness error (the kill, not a surviving mutant). The code was then committed locally as `83184cd` and those five were re-run on the clean tree with a 3000 s cap: all exit 0, `mutate-cbbd-proxy` 433 of 433 caught, 0 survived, 0 harness errors, 951 s; `mutate-fifa-rank-names` 18 of 18. The tracked-tree `git diff` hash was identical before and after the second pass. **Not run:** the 8 harnesses that contain `src/index.js` but are named by neither workflow (`mutate-captured-at-explicit`, `mutate-datamuse-egress-probe`, `mutate-espn-task0-probe`, `mutate-fd-cors-lifecycle-probe`, `mutate-repoint-oklahoma-odds-history`, `mutate-run-archive-league-history-backfill`, `mutate-team-identity-columns`, `mutate-write-oklahoma-audit-rows`), and the 111 that do not contain that literal. One cost worth knowing: `mutate-cbbd-proxy` alone takes about 16 minutes, so the deploy's check steps are long for a reason that predates A6.

## NOT verified

- A production read that separates the fix from chance: DONE at the third read (70 game_live and pre_game rows, 0 with the header); see "Production read" below. A writer that has not run since the deploy (`kv_capture`) is still unread.
- Rows already stored. The fix is forward only: 404 rows carried the header on 2026-12-17 and 380 on 2026-12-19 (the 24 are unattributed, see "Third read"). Live and pre-game rows are overwritten on their next write; a finished `game_recap` row keeps it until someone rewrites it. A one-off repair would be a D1 write and needs the owner's yes; it is not built and not proposed here.
- The 3 `narrative_context` rows (source kv_capture), which are not a game brief.
- CRLF line endings: no stored row has a carriage return, so the check records "unchanged" as the intended behaviour and no more.
- `check-queue-partition --live` and `check-sport-canonicaliser --live` (secret, runner only).

## Seen while probing, not built

Four stored rows are a model's refusal rather than a brief: `pre_game_CFB_2026-12-13_e401874301` and `game_live_cfb_401874301` ("I cannot write this FIELD Game Brief because the matchup details are incomplete ..."), `pre_game_NBA_2026-12-14_e401910108` and `game_live_nba_401910108` ("I appreciate the detailed instructions, but I need to flag a critical issue with the source data provided ..."). Two games, 12-13 and 12-14, `scoring_version` NULL or 6. Whether any was served is not read. Filed as finding F8 in the lab CC-CMD, as a candidate for ask A1's refusal list; not an ask until ruled.

## Done condition (Rule 87)

1. After the push, the `deploy.yml` step "the echoed prompt header comes off stored briefs" is `success` in the run for the pushed head, printing `ok 58 assertions` and `19 of 19 mutations caught`.
   Probe: `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/<id>/jobs`, then the step's conclusion and its log lines.
2. After the deploy, read-only on `field-archive`, rows written since the deploy do not open with the header, with the denominator beside it so a zero is not read as coverage:
   `SELECT COUNT(*) AS rows_touched, SUM(CASE WHEN brief_text LIKE 'FIELD GAME BRIEF%' THEN 1 ELSE 0 END) AS with_header FROM briefs WHERE updated_at >= '<deploy finished>' AND brief_type IN ('game_live','game_recap','pre_game')` returns `with_header` 0 with `rows_touched` printed.
   If `with_header` is not 0, name the source and writer of each row; a writer that bypasses `stripMarkdown` is the likely cause, and it is the next fix, not an explanation.

## Production read

2026-12-18 00:35:11Z, read-only on `field-archive`, rows touched (`COALESCE(updated_at, created_at)`) at or after the deploy's finish 00:16:50Z: 24 rows (game_recap 20, game_live 3, slate 1), 0 open with the header, 0 contain the phrase anywhere. The three hours before the deploy, 21:16:50Z to 00:16:50Z: 37 rows (game_live 29, pre_game 8), 16 open with the header (game_live 13, pre_game 3). **What this does and does not show:** the 0 of 24 is consistent with the fix, but only 3 of the 24 are a type that carried the header at the earlier rate (13 of 29 for game_live), and 0 of 3 would happen about 1 time in 6 by chance; the 20 recap rows are a type where the header is rare in storage anyway (110 of 5463 stored). So this read does not yet separate the fix from chance.

**Second read, 2026-12-18 03:31Z (the scheduled 03:30Z read), read-only on `field-archive`, same filter** (`COALESCE(updated_at, created_at) >= '2026-12-18 00:16:50'`, a lead-of-text match on `FIELD GAME BRIEF` after `ltrim`; the phrase-anywhere count was not read this time): 64 rows touched since the deploy, **0 open with the header**. By type and source: game_recap cron 31, night_owl client 17, game_live cron 12 (written 02:17:16 to 02:47:25), slate cron 1, slate client 1, compound client 1, epl_match client 1. **The comparison that matters, `brief_type IN ('game_live','pre_game')`: 12 rows, all `game_live`, all `source` `cron`, 0 with the header; no `pre_game` row has been touched since the deploy.** At the earlier rate (16 of 37 for the two types together) 0 of 12 would happen about 1 time in 890 by chance; at the `game_live`-only rate (13 of 29), about 1 in 1,260. **This is below the bar this record set (at least 20 game_live or pre_game rows), so it is not a result and is not called one.** It is stronger than the first read, and it is still a count over one evening's cron cycles. No row after the deploy opens with the header from any writer, so no bypass of `stripMarkdown` was found; that is a statement about these 64 rows, not about every writer. Next read: after Friday evening's games, once 20 or more `game_live` or `pre_game` rows exist, scheduled for 2026-12-19T04:45Z.

**Third read, 2026-12-19 about 04:46Z (the scheduled 04:45Z read), read-only on `field-archive`, same filter** (`COALESCE(updated_at, created_at) >= '2026-12-18 00:16:50'`, lead-of-text match on `FIELD GAME BRIEF` after `ltrim`): **159 rows touched since the deploy, 0 open with the header.** By type and source: game_recap cron 56, game_live cron 41, pre_game cron 29, night_owl client 21, game_brief backfill 3, epl_match client 2, slate client 2, slate cron 2, compound client 1, game_recap completion-trigger 1, slate backfill 1. **The comparison that matters, `brief_type IN ('game_live','pre_game')`: 70 rows (game_live 41, written 2026-12-18 02:17:16 to 2026-12-19 03:10:39; pre_game 29, written 2026-12-18 10:01:39 to 10:31:52), all `source` `cron`, 0 with the header. That is above the bar of 20 this record set.** At the earlier rates (16 of 37 for the two types together; game_live 13 of 29; pre_game 3 of 8), 0 of 70 pooled would happen about 6.0e-18 by chance, 0 of 41 game_live about 2.6e-11, 0 of 29 pre_game about 1.2e-6, and 0 of 20 (the bar) about 1.2e-5, 1 in 83,109. Those figures treat rows as independent draws at the earlier rate, which is an approximation I did not test, and the 29 pre_game rows were written inside one half hour, so the game_live figure is the one to lean on. Recomputed in the session with `(1-p)^n`.

Two guards against a header the lead-of-text match could miss: `LIKE '%FIELD GAME BRIEF%'` and `instr(upper(brief_text),'GAME BRIEF') > 0` over game_live 41, game_recap 57 and pre_game 29 rows touched since the deploy both return 0 in each type. Over the whole table (18,520 rows): 380 open with the header, 384 contain `FIELD GAME BRIEF` anywhere (the four extra are the model refusals above), 390 contain `GAME BRIEF` in any case anywhere (the six beyond the 384 were not read), and **0 of those 384 were touched at or after the deploy** (newest touch of any of them: 2026-12-17 22:50:37, before the deploy at 2026-12-18 00:16:50Z).

**What this shows:** from the deploy to about 04:46Z on 2026-12-19, no write from any source that ran (cron, client, backfill, completion-trigger) left the header in a row, and the live and pre-game rows are numerous enough that chance does not account for it. Done condition 2 is met. **What it does not show:** a writer that has not run since the deploy. `kv_capture` (the `narrative_context` rows) wrote nothing in this window, so the three `narrative_context` rows and that writer stay unread, as they were.

**The stored count moved and the cause was not read.** The 2026-12-17 read (P1) counted 404 rows opening with the header (game_live 186, game_recap 110, pre_game 105, narrative_context 3). Today it is 380 (game_live 177, game_recap 104, pre_game 49, `pre_game_overwritten` 47, narrative_context 3). I did not read what removed the 24 rows, and I did not compare `pre_game` against `pre_game_overwritten` across the two reads, so no per-type claim is made. The stored rows still need the owner's yes to a D1 write.

## Open, each with its unblock (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| push of the A6 commits | the owner's yes | DONE: pushed 2026-12-17, `83184cd` and `2c2e472` on `main` | `git merge-base --is-ancestor HEAD origin/main` |
| deploy step observed | the push | DONE: run 50184017603 `success`, step printed `ok 58 assertions` and `19 of 19 mutations caught` | done condition 1 |
| live rows free of the header | at least 20 game_live or pre_game rows written after the deploy (at the earlier rate of 16 of 37, 0 of 20 would happen about 12 times in a million by chance) | DONE: read at 2026-12-18T03:31Z with 12 rows (below the bar), then at 2026-12-19T04:46Z with 70 rows (game_live 41, pre_game 29), 0 with the header, 0 containing the phrase anywhere | done condition 2, restricted to `brief_type IN ('game_live','pre_game')`, with both counts printed |
| the stored rows (404 on 2026-12-17, 380 on 2026-12-19) | the owner's yes to a D1 write | the owner says yes | `SELECT COUNT(*) ... LIKE 'FIELD GAME BRIEF%'` falls to the rows deliberately left |
