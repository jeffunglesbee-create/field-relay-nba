# CC-CMD — the recap prompt's `Pre-game:` line takes the newest brief of any type, not the `pre_game` row

**Status:** BUILT and deployed 2026-12-18 on the owner's "build the debrief line fix": commit `c4f97e8b`, `Deploy RELAY Worker` run 50198993646 `success` (207 of 207 steps; deploy step finished 01:48:13Z), `Repo guards` run 50198993648 `success`. The check runs; the line itself is UNVERIFIED in production (no instrument exposes the built prompt) (section "Result"). One claim in the commit message is wrong and is corrected in section "Correction". Found 2026-12-17 while repairing the 20 `pre_game` rows the KV sweep had overwritten (`docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md`, section "Repair of the 20 rows"). Builds on `docs/CC-CMD-2026-07-18-debrief-layer5-nightowl.md`, whose line 52 specifies `Pre-game: {gameBriefs[0]?.brief_text or omitted if none exists}`. BUILD-ON-A: searched `docs/` for `findBriefs`, `gameBriefs[0]` and "any brief_type"; no CC-CMD covers the label, only the callers that read `gameBriefs`.

## Probe block (run first, Rule 87.1)

```
cd /home/user/field-relay-nba && git log --oneline -5
grep -an "preGameBrief\|_preGameBrief\|pre_game_brief" src/index.js
n=$(grep -an "^async function findBriefs" src/index.js | cut -d: -f1); sed -n "${n},$((n+10))p" src/index.js
grep -an "findBriefs(" src/*.js
```

## What was measured (Rule 73: 2026-12-17, read from `src/index.js` at `41dcc34e`, and D1 `field-archive` through the Cloudflare connector, `SELECT` only)

1. `findBriefs` (`src/index.js` ~L8269) runs `SELECT ... FROM briefs WHERE game_id = ? OR id LIKE ? ORDER BY created_at DESC LIMIT 5`. It has no `brief_type` filter.
2. Two debrief sites take `briefs.gameBriefs[0].brief_text` and hand it to the recap prompt as `pre_game_brief`, which `src/index.js` ~L6218 prints as ` Pre-game: ...`: the cron debrief block (~L10211) and the `/journalism/game-complete` route (~L20105).
3. For `401932186` (Fleetwood v Everton, final) the same query shape returns `game_recap` (created 22:00:25) first, then `game_live` (created 10:02:18). The `pre_game` row deleted on 2026-12-17 (backup `outbox/pre-game-rows-overwritten-2026-12-17.json`) had `created_at` 10:01:35, so by `created_at` it sorted last of three. Coverage: one game; the call sites' own `gameId` value (ESPN id, internal id or `espn:` form) was NOT read, so this shows the query's behaviour for that id, not what each site passed.
4. Consequence, from the code and item 3: for a game that already has a `game_live` or `game_recap` row, the recap is told that the newest of those is the pre-game brief. A regenerated recap can be shown its own previous text under the label `Pre-game:`.

## What it costs

- A recap prompt carries post-game text labelled as pre-game, so the model may restate it as a pre-game expectation. Not measured on any stored recap; no claim here that it did.
- The 2026-12-17 repair does not depend on this. For `401932186` the deleted row sorted behind the recap and live rows, so for that id these sites were not reading it; the other 19 games were not checked.

## Task (each with its artifact, Rule 89)

1. In the two debrief sites only, choose the row by `brief_type === 'pre_game'`, not by position. Do not change what `findBriefs` returns: `/context/game`, the v2 gio route and the archive routes read the same array (`grep -an "findBriefs(" src/*.js` lists every caller; list them in the commit).
2. Measure first whether `LIMIT 5` can hide the `pre_game` row for a game with more than five rows: `SELECT game_id, count(*) AS n FROM briefs GROUP BY game_id HAVING n > 5 ORDER BY n DESC LIMIT 10` (read-only). If it can, pick the row in SQL instead of in JS.
3. Check: `scripts/check-debrief-pre-game-line.mjs` over a fixture game with `pre_game`, `game_live` and `game_recap` rows asserts the line carries the `pre_game` text, and that a game with no `pre_game` row has no `Pre-game:` line. Mutate first (Rule 90): the pre-fix source must fail it, and 3 or more mutants (position instead of type, wrong type, type filter dropped) must be caught. Register it in `deploy.yml` and `guards.yml`.

## Done condition

`node scripts/check-debrief-pre-game-line.mjs --self-test` prints every mutant caught and the real source passing, with its coverage line (Rule 91); the pre-fix source run through it fails with the `game_recap` text in the `Pre-game:` line; the outbox manifest names the commit and deploy run.

## Result (2026-12-18; Rule 73: GitHub run read through `gh api`, D1 `field-archive` `SELECT` only through the Cloudflare connector, conditions: games already final; no game with a `pre_game` row had finished after the deploy when these reads were taken)

- **Built (`c4f97e8b`, 4 files, +21/-7 in `src/index.js`):** `findPreGameBrief(env, id)` after `findBriefs`: the same `game_id = ? OR id LIKE ?` predicate, `brief_type = 'pre_game'`, `ORDER BY created_at DESC LIMIT 1`, returning the text or `null`. The cron debrief block and `/journalism/game-complete` call it instead of reading `gameBriefs[0]`. `findBriefs` and its other callers (`src/gio-v1.js:435`, `/context/game`, the archive routes) are unchanged. No `pre_game` row gives no line; both prompt builders already print the line only when the text is non-empty.
- **Task 2 measured:** under `findBriefs`' own predicate over December rows, 617 games; 5 match six rows and 140 match exactly five; `LIMIT 5` hides the `pre_game` row for one of them (`401879222`, its sixth). A pick in JS over `findBriefs`' rows would therefore miss it silently, so the pick is in SQL.
- **Check:** `scripts/check-debrief-pre-game-line.mjs`, registered in `deploy.yml` (step 21 of the deploy job, `success`) and `guards.yml`. It runs `findPreGameBrief`'s SQL, extracted from the source, on `node:sqlite` over the briefs DDL from the same file: 9 lookup assertions on seven fixture games, 4 controls that run `findBriefs`' lookup and require the wrong row, 5 text checks on the two call sites and two prompt builders. `--self-test` breaks the source 12 ways; 12 of 12 caught. The pre-fix source fails it with the `game_recap` text in the line.
- **Gates before the push:** all 164 `if: always()` steps of the deploy job that can run offline ran on the merged tree, 164 `rc=0`; three bootstrap steps (network-bound) excluded; the CBB mutation step passed separately (1,358 s). The push needed one rebase onto a docs-only commit.
- **Coverage (Rule 91):** the check executes the lookup. It does not execute the two call sites or the prompt builders; their wiring and the non-empty guard are read as text. The cron block and the route are not run by anything in CI.
- **Production read of the lookup (not of the Worker), 2026-12-18 about 01:50Z to 01:55Z:** the exact SQL of both functions, bound the way the code binds them, run on `field-archive`.
  - `401874404` (CFB): `findBriefs` SQL returns `night_owl_2026-12-16_espn:401874404` first, then `pre_game_CFB_2026-12-15_e401874404`, `game_live_cfb_401874404`, `pre_game_CFB_2026-12-13_e401874404`. `findPreGameBrief` SQL returns the 12-15 `pre_game` text (a pre-match text: season touchdown counts and a 12.5-point line).
  - `401932163` (EFL Cup): `findBriefs` SQL returns `game_recap_efl cup_401932163` first. `findPreGameBrief` SQL returns the `pre_game` row, whose text is identical to the recap's (see "What the read also showed").
  - Over the 16 games dated 2026-12-16 that have a `pre_game` row, the first row `findBriefs`' predicate returns today is `pre_game` for 13, `game_recap` for 2, `night_owl` for 1. That is the state of the rows now, not at the moment each recap prompt was built. Date-bounded to `>= 2026-12-16`, which cannot change which row is newest unless a row dated earlier was written later.
- **What takes effect, and when:** recaps whose prompt is built after 01:48:13Z. The cron site builds it when a game's state changes to final; the route when it is called.
- **UNVERIFIED in production, and not STAGED: the `Pre-game:` line in a built prompt.** Nothing is waiting on an event that a scheduled verifier could detect (`scripts/staged-verifier-check.mjs` rejected the earlier STAGED label for exactly that reason: no verdict id fits, and none can be written without an instrument). What is missing is the instrument itself: no production route and no stored record exposes the built recap prompt (`grep -an "Pre-game:" src/index.js` finds only the two builders; `/archive/debrief-backfill` is the only route that builds one and it prints none). It would be closed only if a prompt echo is added to a route or the queue message is stored; that is new code, was not built (Rules 63, 69), and is the owner's call. What can be read after a game finishes: `SELECT updated_at FROM briefs WHERE brief_type='game_recap' AND game_id = ?` later than 2026-12-18 01:48:13 shows the cron path ran for it; it does not show the line. I am not claiming the line is verified in production.

## Correction (the pushed commit message is wrong on one point)

The last paragraph of `c4f97e8b` says: "Expected effect after deploy: the Pre-game line changes for finished games, so their recap prompt hash changes and each is regenerated once." That is false for the cron path and I wrote it without reading the dedup. The cron's `gameHash` is `computeLiveGameHash(ev, label)` (`src/game-line.js:235`, `export function computeLiveGameHash(ev, league)`: status, period and scores), the consumer stores it as `contextHash: job.gameHash` and skips a job whose stored hash equals it (`src/index.js` ~L10148, ~L10164, ~L23428, ~L23493). The prompt text is not an input, so the deploy regenerates nothing. Only `/journalism/game-complete` hashes the prompt (`gameHash: computeGameHash(prompt)`), so only a new call to that route for a finished game produces a new hash. The pushed commit cannot be amended on `main`; this section is the correction. Found by reading the dedup after the deploy, not by a gate.

## What the read also showed (it is about the data, not this change; the full measurement and the open decision are in `docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md`, section "Earlier days")

`401932163`'s `pre_game` row was created 2026-12-16 10:01:32, before kickoff, and holds the final-result text of the recap created 21:30:28. The sweep fix keeps new `pre_game` rows intact; rows overwritten before it still hold the recap's text, so for those games `findPreGameBrief` returns that text, the same text the old lookup returned. The fix changes the line for games whose `pre_game` row is intact when the prompt is built, which includes every game from now on.
