# CC session 2027-01-02: the World Cup recap pass had stalled (relay)

**Date:** 2027-01-02 (UTC). Written at 06:32 UTC; the full run's result and the re-run of the checks on the final commit added at 07:18 UTC.
**Repo:** field-relay-nba, branch `main`.
**HEAD progression:** `ee4b5737a` → `fdc398f8a` (the pass) → `efbc46af6` (the writer's instruction) → the commit carrying this note.
**State when written:** all three commits are local. Nothing is pushed, nothing is deployed, no stored text was changed.
**State at 08:31 UTC:** pushed at 07:31 UTC (merge `849e6ae30`), deployed at 08:13 UTC (run 53266552390, green), both missing recaps written at 08:16 UTC, the pass's list empty. No stored text was changed by hand. See "After the push".
**Work order:** `docs/CC-CMD-2026-07-15-queue-dlq-wc26-sweep-gap.md`, section "ADDED 2027-01-02". The finding was added there, not filed again (BUILD-ON-A).

## What the owner asked for

Owner, 2027-01-02, "Yes to all, for all", in reply to a question of mine that named two local builds. The part that applies here, in my question's words and not the owner's: prepare the World Cup fix locally, which cuts the false table sentences from the four new recaps with a copy saved first and repairs the stalled pass. Later the same hour the owner wrote "All open decision pushes approved". My reading of that, not the owner's words: it covers the git pushes of this work and the deploy they start; it does not cover a change to stored text, which is shown before and after and asked once.

## What was found

The full account, with the table of the seven listed matches, is in the work order's section. In short:

1. The dead-hours pass listed seven group matches as unwritten. Five have their finished recap under an older row id with an api-sports `game_id`, which the pass could not match. The writer keeps those recaps and returns, so they never left the list.
2. The pass took the three oldest and read the tried mark afterwards, so three tried matches held every place. 760469 and 760477, which have no recap under any id, were never asked for.
3. The four recaps the pass did write on 2027-01-01 state table facts of the final table as facts after their own match, and three carry a 2-3 figure the prompt did not hold.

## What was built

| commit | what | files |
|---|---|---|
| `fdc398f8a` | the pass counts a match as written when the row the writer would keep exists; the tried mark is read before the three places are counted | `src/index.js`, `scripts/check-stored-recap.mjs`, `scripts/mutate-stored-recap.mjs`, `scripts/check-brief-write-gate.mjs`, `scripts/mutate-prompt-record.mjs`, `scripts/check-wc-knockout-not-group.mjs` |
| `efbc46af6` | the writer's instruction gives the length in words | `src/index.js`, `scripts/check-stored-recap.mjs`, `scripts/mutate-stored-recap.mjs` |
| this commit | the work order's section, this note, HANDOFF, the two plan files | `docs/`, `outbox/`, `HANDOFF.md` |

Callers of the changed function (`pickWC26BriefGaps`): one, the dead-hours branch of `handleJournalismCycle`, which runs inside the existing 15-minute cron between 03:00 and 09:59 UTC. Its text is also run on its own by `scripts/check-brief-write-gate.mjs`, which is why that check's row changed. No route, binding, cron entry or contract changed. No client reads anything this changes, so there is no contract entry to make (Rule 65: not a relay-to-client change).

Cost (Rule 78): the pass now makes one more D1 read a tick (nine ids) and reads one KV mark for each listed match until three are taken. With the repair the list is two matches long, then empty.

## What was checked, and what was not

| check | result |
|---|---|
| `node scripts/check-stored-recap.mjs` | 114 of 114 (29 rows new; 12 of them red on the source as it was, 2 red after the first commit alone) |
| `node scripts/mutate-stored-recap.mjs` | 48 of 48 on-purpose breaks caught (11 new) |
| `node scripts/check-brief-write-gate.mjs` and `--mutate` | 24 of 24, and 35 of 35 breaks caught |
| `node scripts/check-wc-knockout-not-group.mjs` and `--mutate` | pass, and 27 of 27 breaks caught (26 of 27 before its anchor was moved, see below) |
| `node scripts/check-scope-claims.mjs` | red once, rightly: the check now reads `promptSite`, so the prompt-record harness had to name it in its exclusions; green after |
| `check-wc-tables-world-cup-only`, `check-v2-games-final-word`, `check-bsd-club-capture-leagues`, `check-prompt-record` | pass |
| every step of `deploy.yml` and `guards.yml` that can run in this container, in three scratch clones at `efbc46af6` | 255 run (06:48 to 07:16 UTC), 254 pass. The one red, the guards step "Every archived game is dated on the ET day of its own kickoff", needs the relay secret and is green in CI. Not run here: the three KV bootstrap steps and the 47 steps after the deploy step |

Two defects of my own tests, found by the on-purpose breaks and not by the tests passing:

- The row "when the tried mark cannot be read, the match is asked for" passed with the answer to a failed read turned round. Cause: `src/kv-provenance.js` serves `.get()` with `getWithMetadata()` and, when that throws, with the plain read; my stand-in failed only one of the two, so the read never failed. It now fails both, and the break is caught.
- One break's anchor occurred twice (the harness said so and did not count it as caught). Its anchor is now the caller's own line.

Two defects of the change itself, found by the full local run and not by the checks I had chosen to run:

- The run's first attempt went red on `deploy.yml`'s step "No absence-collapse site appears beyond the baseline": my new D1 read was written `(kept.results || [])`, one more site of that form than `docs/absence-collapse-baseline.json` allows (198 against 197). Fixed at the source, not by raising the baseline: the read takes the answer's rows as they are.
- Its second attempt went red on the step "A World Cup knockout game is never filed through the group path". That check drives the same pass, and its break "the sweep ignores its tried marker" was anchored on the caller's line the first commit removes, so its harness reported a missing anchor (26 of 27). The break now breaks the picker's read and is caught (27 of 27). I had run that check's plain half before committing and not its break half. A search of every script and workflow for the five source lines the two commits remove then found no other anchor on them.

The two commits were rebuilt after each (they were local), which is why their ids here are not the first ones made.

One mistake in running the checks, which changed nothing in the repository: while restarting the run I cleaned the three scratch clones with a command that also removed their links to `node_modules` (a link is not covered by the ignore rule for the directory). The links were put back and the run was started again from the beginning.

**Not verified (STAGED, Rule 74):**

- What is staged: the repaired pass and the reworded instruction, in production.
- What blocks it: the commits are local; a push starts a Worker deploy.
- What unblocks it: the push, then the first cron tick between 03:00 and 09:59 UTC after the deploy.
- How to verify: the two queries under "Done condition of this addition" in the work order. Each new recap is then read against ESPN and `wc_results` before it is called right.
- Not tested anywhere: a real model's answer to the reworded instruction. The check shows what the pass sends, not what comes back.

## Stored texts: prepared, not applied

- `outbox/recap-corrections-2027-01-02-wc-late-recaps.json`: four rows, old and new text with hashes and word counts, in the format `scripts/apply-recap-shot-corrections.mjs` reads. Deletions only, plus one capital letter. The old texts were taken from the live relay's `/context/date` answers at about 06:20 UTC, not retyped. The file is also the saved copy that `MODE=restore` writes back.
- `outbox/column-corrections-2027-01-02-wc-late-recap-day.json`: one row, the date of `game_recap_wc26_espn:760445` from 2026-06-18 to 2026-06-19, in the format `scripts/apply-column-corrections.mjs` reads.

What each cut removes, and why:

| recap | removed | why |
|---|---|---|
| 760441 Mexico 1-0 South Korea | "perfect group stage with a" | it was their second match of three |
| | "on 06-19" | the UTC date; the match was played on the evening of 06-18 ET, and the row is dated 06-18 |
| | "While the 2-1 and 2-3 scorelines in other group affairs kept the tension high," | no Group A match ended 2-3 |
| | "with nine points and a clean sheet" | six points after this match; nine is the final table |
| | ", but they now face the reality of a third-place finish and an early exit from the tournament" | South Korea were second after this match with one to play |
| 760443 Türkiye 0-1 Paraguay | "on 06-20" | the UTC date; played on 06-19 ET |
| | "With the group now sitting at a 2-1 record for the leaders and a 2-3 goal differential spread across the bottom half," | the leaders had two wins and no loss then; no source for the goal difference |
| 760445 Scotland 0-1 Morocco | "to move into a 2-1-0 record in Group C" | one win and one draw after this match; 2-1-0 is the final table |
| | "but ultimately slipped to a 2-3 record in their recent competitive outings" | no source |
| | "level on points with Brazil" | Morocco had four points and Brazil one after this match |
| 760452 New Zealand 1-3 Egypt | "to climb into the second spot in Group G" | Egypt were first after this match; second is the final table |
| | ", effectively keeping his side level on points with Belgium at the top of the table" | Egypt had four points and Belgium two after this match |

Kept, because they hold after the match itself: Mexico through to the knockout rounds (six points with one match left; only one other side could reach six), Morocco top of the table after their match, and the match facts named in the work order. Kept and not checked: the five club names.

Both files wait for the owner's yes: each is a change to stored rows, and each runs on a runner.

## Seen and left alone

- The same "2-3 sentence" form in four other writers (work order, same section).
- `wc_results` holds 14 round-of-32 rows. The round has 16 matches. Counted 2027-01-02; why two are absent was not looked into, and the pass reads group rows only.

## Open

1. Done: the three commits were pushed at 07:31 UTC and the deploy they started ended green at 08:14 UTC.
2. The owner's yes or no on the two plan files. The recap plan now holds six rows (see "After the push").
3. Done: the two new recaps were read at 08:17 UTC.

## After the push (added 2027-01-02, 08:31 UTC)

| what | read |
|---|---|
| push | `main` at 07:31:15 UTC, merge `849e6ae30` (it brought in four record commits made on `main` meanwhile) |
| deploy | run 53266552390: Worker published 08:13:28 UTC, deploy job green 08:14:04 UTC (250 of 250 steps), verify job green 08:14:33 UTC |
| guards | run 53266552418 on `849e6ae30`: green 08:25 UTC, 130 of 130 steps |
| first tick after the deploy | 08:15 UTC; `game_recap_wc26_espn:760469` written 08:16:05 and `game_recap_wc26_espn:760477` written 08:16:08, one `wc-result` prompt record each |
| the pass's list | empty at 08:19 UTC (72 group matches; 67 matched by `game_id`, five by the older row the writer keeps) |

Each sentence of the two new texts was read against ESPN's summary and `wc_results`; the table is in the work order, under "The done-read of this addition". One statement is false: 760477's "the 2-1 halftime lead" (Belgium led 1-0). Both texts give the UTC date of a match played the evening before in ET. Everything else read is right; the six clubs in brackets were not checked.

The recap plan file gained those two rows and its first four are unchanged byte for byte: 760469 loses " on 06-26", 760477 loses "06-27 " and "2-1 ". Still deletions only, still not applied.

Seen in this read and left alone: the voice block every prompt opens with holds a worked example with a 2-1 score, and "2-1" is in five of the six late texts (true in one). Recorded in the work order as an association; the block was not changed.

STAGED (Rule 74): the six recap corrections and the one date move. Blocked by the owner's yes (a change to stored rows, run on a runner). Unblocked by that yes. Verify: `apply-recap-shot-corrections.yml` with `mode=check` and `plan_file=outbox/recap-corrections-2027-01-02-wc-late-recaps.json` must report 6 of 6 rows as planned before `mode=apply`, and the apply run must report 6 of 6; `apply-column-corrections.yml` likewise for `outbox/column-corrections-2027-01-02-wc-late-recap-day.json`, 1 of 1.

## Applied (added 2027-01-02, 12:42 UTC)

The six recap corrections and the one row day were applied on the owner's "All approved" (about 12:21 UTC). Recap plan: check run 53296917580 (6 of 6 as planned), apply run 53296992885 at 12:24:50 UTC (`after: {"done": 6}`). Row day: check run 53296917263 (1 of 1), apply run 53296992737 at 12:25:08 UTC (`rows_changed: 1`). Read back through `GET /context/date/<day>` at 12:26:54 UTC: 6 of 6 served texts hash to the plan's new text, and 760445 is served under 2026-06-19. Nothing in this note is waiting any more. The record is `outbox/cc-session-2027-01-02-approved-corrections-applied.md`.
