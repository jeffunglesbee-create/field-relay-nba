# Session doc 2026-12-19: archive stubs dated on another day than their ESPN-id twin

Scope: `docs/CC-CMD-2026-09-13-archive-duplicate-rows.md`, section "Found 2026-12-19" (added under BUILD-ON-A; no new CC-CMD filed). Read-only against the archive; nothing was written to D1.

## HEAD progression
`9a739c62` (first finding) -> `f52ba8cc` (stub date read as the UTC day, on 3 pairs) -> `fd20806c` (the reader) -> the census result and its correction -> `42e367c4` (the dry-run planner, its mutation harness and workflow) -> this commit (the plan's result).

## What was built
- `scripts/read-cross-date-stubs.mjs`: SELECT-only reader. Every row of one sport with no ESPN event id (a stub) against every row with one (a twin), in both game tables, paired by `resolveTeamKey` (the census's own join key, unordered). Seven classes, coverage printed with the result. 49 assertions.
- `scripts/mutate-read-cross-date-stubs.mjs`: 33 mutations, 33 caught (Rule 90). Four were read to fail on an assertion rather than a crash; two that failed by crash were made to fail on assertions first.
- `.github/workflows/read-cross-date-stubs.yml`: dispatch only; self-test and mutation harness run before the read; the record is committed to `outbox/`.
- The merge plan (`buildSymmetricPlan`) and its apply path are untouched. They are the owner-approved write path with a fixed approved pair count, so the census is a separate reader, not an extension of them.

## Premises, and the command that tested each (Rule 100)
| premise | result |
|---|---|
| "a placeholder club resolves to no key" | refuted: `resolveTeamKey("TBC Away")` is `tbcaway`. Placeholders ("TBC Away" 9 uses, "TBC Home" 3, the only two in the archive) are excluded by name. |
| "a name-prefix join pairs the clubs" | refuted: 14 of 31 rows paired. `resolveTeamKey` paired 17 of 17 spellings tried. |
| "every cross-date stub carries the UTC day of its twin's kickoff" (my own statement, `f52ba8cc`, read on 3 pairs) | refuted as a rule. 160 of 160 stubs dated after a twin with a start_time carry it; 71 stubs are dated a day BEFORE the twin. |
| "every MLS `postseason_games` row is a stub" | held: 312 of 312 have no ESPN id and no start_time. |

## Result (run 50500783351, record `outbox/cross-date-stubs-2026-12-19T14-47-01-734Z.json`)
728 stubs against 339 twins (318 with a start_time). same-day 225, cross-date-utc 160, cross-date-adjacent 75, no-twin 256, placeholder 12. 460 stubs have a twin and 235 of them (51%) are on another date, so the page's same-day hiding rule can reach 225 of the 460. Detail, the 06-30 and 07-06 creation days, and the example (Chicago Fire v Charlotte, three rows for one match) are in the CC-CMD section.

## Verified vs not
- Verified: the counts above (the reader's own coverage line), the creation days of the 62 and 140 dash rows (D1 read through the Cloudflare connector, `created_at` by id list).
- Not verified: why the 06-30 import used a different date than the 07-06 one (the writer is outside this repository); the creation days of the 9 `postseason_games` rows dated a day before their twin; why 251 postseason stubs have no twin; whether any cross-date stub is a different game of a best-of-3 than its twin; how the page rendered any of them (only the 2026-12-19 final's card was seen, and only as present).

## Carry-forward
No second CC-CMD: the open work is the cleanup decision, which sits behind the owner approval already written into `docs/CC-CMD-2026-09-13-archive-duplicate-rows.md` ("nothing here is authorised until the owner approves the deletion"). Relay contract (Rule 65): none changed. Client consumer: none. Integration status: reader VERIFIED on live data (run 50500783351).

## Part 2: the dry-run plan (owner: "write a cleanup plan for the 235 cross-date stubs ... written but not run")
- **Built:** `scripts/plan-cross-date-stubs.mjs` (47 assertions), `scripts/mutate-plan-cross-date-stubs.mjs` (33 mutants, 33 caught, every one by an assertion; the first run caught 32 and the survivor, a gap of two or more days read as "before", showed the self-test had no case for a stub dated far before its twin, so one was added; three mutants that had failed only by crashing were made to fail on assertions), `.github/workflows/plan-cross-date-stubs.yml` (dispatch only; the self-test and the harness run before the read). The planner's one relay helper throws on any statement that is not a SELECT, and a self-test sends it a DELETE and an UPDATE.
- **Run:** 50508529141 on `42e367c4`, all steps green; record `outbox/cross-date-stub-plan-2026-12-19T16-03-45-313Z.json` and `.md`. Result, coverage and the two evidence tiers are in the CC-CMD section: 169 DELETE, 4 FILL-THEN-DELETE, 62 HOLD of 235, 432 of 432 pair rows read back.
- **Premises, and what tested each (Rule 100):** "the references are only in `briefs`" refuted by the 2026-11-18 finding already in the CC-CMD, so `odds_history`, `game_thread_notes` and `change_log` are read too, and the run found 32 `odds_history` rows (29 stubs held on them); "the relay can read every table that names a game id" refuted: `figure_window_records` and `bracket_snapshots` are not on its list, so the 173 non-held ids were read through the D1 connector (0 rows each; the id list was copied from the plan's own output, so a mistyped id would have dropped one id from that check).
- **Not verified:** that the 33 "a day before" stubs are the same game as their twin rather than a different game of the same two clubs; the series-context readers of `postseason_games` (the 29 postseason holds wait on that audit); what a delete does to the 189 `change_log` rows that name a planned stub; the writer that made the stubs (outside this repository).
- **Done condition for this part:** the plan record exists, says `wrote_nothing: true`, and carries 235 rows each with an action and a reason (read from the committed JSON). The cleanup itself is not done and is not authorised: the owner decides which tier, if any, is applied.

## Part 3: the apply step for the 140 UTC-day deletes (owner: "Yes" to building it, the other 95 stubs held)
- **Built, not run:** `scripts/apply-cross-date-stub-delete.mjs` (83 assertions), `scripts/mutate-apply-cross-date-stub-delete.mjs` (68 mutants, 68 caught, every one on an assertion), `.github/workflows/apply-cross-date-stub-delete.yml` (dispatch only; `plan` or `apply`, and `apply` needs `confirm_count=140`). The pattern is the precedent the owner approved for the 49 CFB rows: `scripts/delete-offday-archive-rows.mjs` (plan and apply modes, backup before the DELETE, a fixed count, a read-back), with one change: one DELETE statement instead of a bound list, because 140 ids exceed D1's 100-bind cap and one statement is all or nothing.
- **What the self-test caught about itself (Rule 90):** the first harness run left three survivors and eight mutants caught only by a crash. A test looped over the `BLOCKING` constant it was supposed to check, a "no NOT EXISTS" case did not separate two forms of the shape regex, and nothing fed the helpers a malformed count. All three were fixed in the test (the names are spelled out in it now, the write shape demands each guard by name, malformed counts are sent), and every call a mutant could make throw was moved behind a wrapper so it fails an assertion.
- **Run:** 50511725138, `mode=plan`, all steps green, on `2c95e700`. 140 of 140 approved stubs validate against the live archive; `briefs`, `odds_history` and `game_thread_notes` name none of them; `change_log` names them 140 times (counted, not blocking); MLS rows in `regular_season_games` 755, 615 expected after. Backup `outbox/apply-cross-date-stub-delete-backup-plan-2026-12-19T16-34-22-443Z.json` (140 stubs and 140 twins whole).
- **Premises, and what tested each (Rule 100):** "`/d1/execute` can run this DELETE" (read: the handler checks only the first table name against its list, `regular_season_games` is on it, and the CFB delete used the same path); "140 binds fit in one statement" refuted (D1 caps a statement at 100), hence literals checked against a plain-id pattern; "the twin of each approved stub is its own row" measured: 140 distinct twins.
- **Not verified:** the DELETE itself has never been run (it waits for the owner); how D1 reports `meta.changes` for this statement is the precedent's shape, not tested on this one; `liveDeps.livePlan` is exercised only by the plan-mode run on the real archive, not by the self-test.
- **Done condition for the apply, when the owner approves it:** the committed apply record says `code: 0`, `changes: 140`, and its read-back lines show no approved stub left, 140 twins present and unchanged, and MLS rows 755 to 615; a fresh `read-cross-date-stubs` run then shows cross-date-utc 20 (the postseason stubs, held) in place of 160.

## Part 4: the apply, run (owner: "Yes" to dispatching it)
- **Run:** 50513215620, `mode=apply`, `confirm_count=140`, all steps green. Before dispatching, `git diff origin/main` on the apply script, the planner, the harness and the workflow was 0 lines, and no commit had touched the apply, planner, reader or keeper-table scripts since `2c95e700`, so the code that ran is the code that was tested.
- **Result (the script's own read-back):** DELETE changed 140 rows; no approved stub left; 140 of 140 twins present and unchanged; MLS rows 755 to 615; `briefs`, `odds_history` and `game_thread_notes` 0 before and after; `change_log` 140 before and after (not touched). Record `outbox/apply-cross-date-stub-delete-apply-2026-12-19T16-49-11-009Z.json`, backup beside it.
- **Result (an independent read, which is the reader and not the apply's own check):** census run 50513328621: 588 stubs (was 728) against 339 twins (unchanged); `cross-date-utc` 20, all postseason (was 160); `cross-date-adjacent` 75, `same-day` 225, `no-twin` 256, `placeholder` 12 unchanged.
- **Done condition met:** the apply record says `code: 0` and `changes: 140` with the read-back lines above, and the fresh census shows `cross-date-utc` 20 in place of 160.
- **Not verified:** the page's rendering of any of the 140 matches; a restore path (none written; the backup holds the rows); `change_log` rows now naming 140 ids that no longer exist (by the plan's own decision).
- **Carry-forward:** none that is mine to do. The 95 held stubs each need an owner decision (tier by tier) and the postseason holds need an audit of the series-context readers; both sit behind the owner approval already written into this CC-CMD, so no second CC-CMD is filed.
