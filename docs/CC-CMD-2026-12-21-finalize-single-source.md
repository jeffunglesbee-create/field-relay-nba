# CC-CMD 2026-12-21: one copy of the yesterday catch-up

**Date:** 2026-12-21. **Repo:** field-relay-nba. **Branch:** claude/start-s4sgt1 (merged to main by the auto-merge workflow).
**Status:** BUILT 2026-12-21 (owner: "Start single-source, yes to all, for all"), deploy dispatched by hand after the merge to main; the done condition's deployed-night half is STAGED (below). Filed because `docs/CC-CMD-2026-07-16-dead-hours-bypass.md` (addendum 2026-12-21) ships a second copy of two things, with a check that fails when they drift, and Rule 87 asks for a second CC-CMD instead of a carry-forward.
**Rulings and holds read:** the 2026-07-16 CC-CMD (the `isLiveHours` gate is deliberate; not to be edited by this task), and relay CLAUDE.md "Do NOT make structural changes to the fetch handler routing" (this touches the journalism cycle, not the fetch handler).

## Probe block (run first, at HEAD)
```
git log --oneline -5
grep -an "const LEAGUES = \[" src/index.js
grep -an "Yesterday catch-up: archive gap-fill" src/index.js
grep -ln "const LEAGUES = \[\|yesterdayFinals\|yesterdayKey" scripts/*.mjs
node scripts/check-archive-finalize.mjs
```

## Task 1: one league list
Move the cron `LEAGUES` table from inside `handleJournalismCycle` to module scope (or to a module `src/cron-leagues.js`), keep `individual: true` on the golf row, and make `FINALIZE_LEAGUES` in `src/archive-finalize.js` the two-sided filter of it. Update the anchors of every script the probe lists (the `from: '\n  const LEAGUES = ['` form in `scripts/check-backfill-soccer-labels.mjs` and its mutator among them).

## Task 2: one catch-up body
Make the live-hours yesterday catch-up block call `finalizeYesterday` and delete the inline copy. The module's three deliberate departures (unfinalized-first gate, date-bound already-scored read, refused POST counted as an error) then apply in the live hours too: confirm the first does not starve the live-hours case where a game has NO row (the inline block INSERTs it; the gate would skip it), and if it does, restrict the gate to the dead-hours call.

## Added 2026-12-21 (BUILD-ON-A, another session's change to the same block): the recap call in the live-hours catch-up
Owner ruling R1(a), 2026-12-21 ("All picks approved"): the yesterday catch-up now also asks for the recap of each NBA final that has none. It is one call, `await enqueueYesterdayRecaps(env, yesterdayFinals, { relayBase: ydayRelayBase, ... })` from `src/yesterday-recap.js`, placed in the live-hours block directly after its `/archive/game` loop and before the CFL archive collection. **Task 2 deletes that block, so the call must move with it, not disappear:** after the block calls `finalizeYesterday`, the recap step still needs the list of the day's finals (`finalsOf`'s output) and the relay base, and must run in the live hours only (the dead-hours finalize stays "no brief, no model call"). `scripts/check-yesterday-recap.mjs` fails if the call is missing, is outside the live-hours catch-up, or if the live-hours gate is edited; it will go red on Task 2 until its anchors are moved with the call, which is the intended signal. Record: `outbox/cc-session-2026-12-21-yesterday-recap-relay.md`.

## Done condition
`node scripts/check-archive-finalize.mjs` and its mutator pass with the parity checks replaced by "the live path calls the module"; `grep -c "yesterdayFinals" src/index.js` is 0; every script in the probe list passes on a tree where `LEAGUES` is module-scoped; a deployed night shows the live-hours yesterday catch-up still filling a game that had no row (ARCHIVE_DB read, named in the session doc).


## Result (2026-12-21)

**Measured first (the probe, replacing the "eight scripts" figure, which was a broad-grep count and not a count of anchors):** 9 scripts named the moved `LEAGUES` declaration and 7 named the inline yesterday block; the real anchors that broke when the code moved were in these, each found by running it: `check-backfill-soccer-labels` (+ its mutator's frozen fixture), `check-seed-coverage`, `check-seeded-labels-classify`, `check-individual-sports-not-archived`, `check-leagues-label-contract`, `check-scoreboard-day-filter` (+ mutator), `check-team-identity-columns` (+ mutator), `check-competition-note`. `check-yesterday-recap` and its mutator were unchanged and pass: the variable names its anchors read (`yesterdayFinals`, `ydayRelayBase`, `_ydayFilled`) were kept.

**A silent failure the move would have caused, caught by running the checks and not by reading them:** `check-seed-coverage` and `check-seeded-labels-classify` found the table with `indexOf('  const LEAGUES = [')`. A debug route (`/journalism/context-probe`) declares its own indented five-row `const LEAGUES`, and with the cron table at module scope that indented text became the FIRST match: both checks parsed the five-row table instead of the cron's 26 rows (one of them failed on "5 row(s)", the other only printed five labels). All the parsers now anchor on `\nconst LEAGUES = [` (module scope), which the debug route's table does not match.

**Task 1 (one league list): done.** `LEAGUES` is at module scope above `handleJournalismCycle`, `finalizeDeps(env)` hands it to `src/archive-finalize.js` as `deps.leagues`, and the module holds no table (`FINALIZE_LEAGUES` is gone; a mutant that puts one back is caught).

**Task 2 (one catch-up body): done.** The inline sweep (about 130 lines, with its two long comments, which moved into the module) is replaced by `finalizeYesterday(env, _fd, Date.now(), { gateOnUnfinalized: false })`. The dead-hours call passes `{ gateOnUnfinalized: true }`. The recap step (`enqueueYesterdayRecaps`, finality-dimension R1(a)) still receives `yesterdayFinals`: the module returns every finished game it read, scored or not, with the ESPN `sport` (a check asserts it).

**What changed in the live hours (each was a decision, not an accident):**
1. A refused POST to `/archive/game` is counted as an error. The inline code counted the attempt as a fill.
2. The "already scored" read looks at the day's rows first (indexed) and widens to every date only when a write is about to happen. The inline read looked at every date with an unordered `LIMIT 1`, so a scored row elsewhere could be missed when an unscored one came first; the new read is stricter in that case and never looser.
3. The log lines of the failure paths read `[ARCHIVE-FINALIZE]` instead of `[ARCHIVE-YDAY]` (the `[ARCHIVE-YDAY] n yesterday finals gap-filled` line is unchanged). No script, workflow or dashboard in the repository reads the old failure lines (grep, 2026-12-21).
4. The live-hours call does NOT gate on an unfinalized row, because the inline code inserted a game that has no row, which a row count cannot see. A check holds both flags (`ungated: a finished game with no row is read and posted`).

**Checks:** `check-archive-finalize` (real SQLite, 24 assertions groups, both calls, one table, no second sweep) and `mutate-archive-finalize` 30 of 30; the nine scripts above all pass, `mutate-backfill-soccer-labels` 75 of 75, `mutate-scoreboard-day-filter` 12 of 12, `mutate-team-identity-columns` 12 of 12, `mutate-yesterday-recap` 31 of 31, `mutate-archive-streams` 12 of 12, `mutate-seed-coverage` / `mutate-bsd-club-capture-leagues` / `mutate-run-archive-league-history-backfill` / `mutate-staged-verdicts-cfb-seeder-note` all caught. All 212 `check-*.mjs` run: the same 14 as on a clean tree stay red (network, live or already red), and no new red. Absence-collapse ratchet exit 0; empty-catches at its baseline of 112.
**Screen of the other mutators:** of the 45 deploy-wired mutators that read `src/index.js`, a string screen (every anchor literal that existed in the old file and does not now; every anchor whose occurrence count changed) found 2 affected (both handled above); the rest were not run, and are covered by the deploy's own run of them.
**Found and repaired while here (adjacent, named):** `mutate-team-identity-columns` had two stale anchors on the clean tree (the catch-up and seed bodies gained a `note:` line after it was written) and was wired into no workflow, so it aborted before reaching any later mutant; its two anchors are repaired because the new yesterday-sweep mutants sit in the same list and could not run behind an abort. `mutate-cbbd-proxy` did not finish in 8 minutes locally and leaked 24 `src/.mutant-tree-*` copies (not touched here; its anchors are not in the text this task changed).

## Done condition (probe output)
- DONE here: `grep -c "yesterdayFinals.push(" src/index.js` is 0; `node scripts/check-archive-finalize.mjs` prints `ok`; every script in the probe list passes on the tree where `LEAGUES` is module-scoped.
- STAGED (Rule 74): "a deployed night shows the live-hours yesterday catch-up still filling a game that had no row". Blocked by the deploy and by a night that has such a game (a game ESPN lists that the 10:00 UTC seed never wrote, which has not been seen to happen). Unblocked: after the deploy, `[ARCHIVE-YDAY] n yesterday finals gap-filled` or `[RECAP-CATCHUP]` in the 10:00 UTC tick's log (`wrangler tail`), or `SELECT COUNT(*) FROM briefs WHERE source = 'completion-trigger' AND date = '<the day>'` greater than 0 for an NBA day. The ungated branch itself is held by `check-archive-finalize` (a game with no row is posted when ungated, skipped when gated), not by a deployed night.

## First deploy failed, and why (Rule 77)

Run 50997540636 (dispatched 07:11 UTC 2026-12-22) failed at one step, "An NBA Cup game's note reaches the archive, for the NBA only" (`node scripts/check-competition-note.mjs --mutate`): 10 of 12 mutations caught, two anchors no longer applied (the yesterday walk's `note: competitionNote(label, comp),` and the third `note: gm.note || null,` body had moved into `src/archive-finalize.js`). Every other step passed, including `check-archive-finalize` and `mutate-archive-finalize`; the deploy step itself is gated behind the red step, so nothing deployed. **Cause: my screen ran the no-argument mode of each `check-*` script and the `mutate-*` scripts, and missed `check-*` scripts that carry their mutation harness behind a flag.** Fixed: the check now reads the module's text (`NOTE_FINALIZE_SRC`) and holds 14 mutations (the yesterday body and walk in the module, and `noteOf: competitionNote` in the deps). Then ran every flagged `check-*` command in `deploy.yml` that does not need the network (73 commands: `--mutate`, `--self-test`, `--offline`, and path arguments): all 73 exit 0.

## Deployed (2026-12-22)

Run 51062483432 (workflow_dispatch 12:53 UTC, main `5ba42933`) completed success at 13:37 UTC (44 minutes): the `check-archive-finalize` / `mutate-archive-finalize` step (20), "Deploy to Cloudflare Workers" (187) and the deploy gate (188) all succeeded; the verify job succeeded. The push-triggered run 51061391988 (`b5c71219`, which predates the `check-competition-note` fix) failed at step 82 as predicted and its deploy step was skipped, so nothing from it reached the Worker.

The live evidence is still to come and is not claimed here: (1) the next night's late games finalized between 03:00 and 09:59 UTC (ARCHIVE_DB, the Eastern day's `finalized_at`), now through the single sweep; (2) the 10:00 UTC tick's recap catch-up still enqueueing recaps (`[RECAP-CATCHUP]` in the log, or `briefs` rows with source `completion-trigger`), which proves the live-hours call still hands the recap step its finals.

## Verified on a deployed night (part 1, 2026-12-23 06:30 UTC)

The first night after run 51062483432 (the refactor, with the dead-hours call going through the single sweep). ARCHIVE_DB, Eastern day 2026-12-22: 22 games, 0 unfinalized, 0 started more than 4 hours before the read and still unfinalized, 0 finalized at or after 10:00 UTC, 9 finalized inside the dead hours, latest `finalized_at` 2026-12-23 06:15:25. The 9, kickoff then finalization (UTC): NHL 00:00 to 03:15:24; NBA 01:00 to 03:45:25; NHL 01:00 to 03:45:29, 04:00:24, 04:00:24; NHL 02:30 to 05:15:24; CFB 01:40 to 05:15:25; NHL 02:40 to 05:30:29; NBA 03:30 to 06:15:25. Each is stamped on a 15-minute cron tick, 2.5 to 2.75 hours after kickoff. Control: 2026-12-21's late games the same way (11 of 11); on the nights of 2026-12-18 and 2026-12-19, at 10:00:4x.

Same limit as the first verification, stated again: the stamps are consistent with the dead-hours step and do not by themselves exclude the live GameDO path for a game a client was watching.

Part 2 (the 10:00 UTC recap catch-up, which proves the live-hours call still hands the recap step its finals) is read after 10:30 UTC and appended below when it has run.

### Part 2 (read 2026-12-23 12:43 UTC): the 10:00 UTC recap catch-up after the refactor

ARCHIVE_DB, NBA games of Eastern day 2026-12-22 (3 of 3 have a recap row; none missing):

| game | finalized_at (UTC) | recap source | recap created (UTC) |
|---|---|---|---|
| Raptors @ Wizards | 2026-12-23 02:45:29 | completion-trigger | 02:46:41 (one minute after the final: the GameDO path) |
| Pistons @ Thunder | 2026-12-23 03:45:25 | completion-trigger | 10:00:52 |
| Mavericks @ Warriors | 2026-12-23 06:15:25 | completion-trigger | 10:00:56 |

The two recaps created at 10:00:52 and 10:00:56 are for games the dead-hours step finalized 4 to 6 hours earlier. They appear at the 10:00 UTC tick, on the live-hours call, which means the live-hours call still hands the recap step its finals after the refactor (the step was reached with games that were ALREADY scored, so the scored-or-not read did not hide them from the recap list). Across 2026-12-21..23 the recap sources are: completion-trigger 5 (first 2026-12-22 10:01:01), cron 7, kv_capture 5. PASS for what this part asked.

What this does not show: the recap rows carry the same source label whether GameDO or the catch-up asked for them, so "the catch-up asked" is read from the creation time (10:00:5x, the tick) and not from a log line.

**A consequence worth the owner's decision, not built:** the scores and `finalized_at` now land overnight, but the recap of a game that no client was holding still waits for the 10:00 UTC tick (5 AM Eastern): the recap catch-up (`src/yesterday-recap.js`, finality-dimension ruling R1(a)) runs only in the live-hours call, and the dead hours make no model call by design. Moving it into the dead-hours call would spend model calls in hours the gate was written to keep quiet (docs/CC-CMD-2026-07-16-dead-hours-bypass.md calls the gate deliberate). Not changed.
