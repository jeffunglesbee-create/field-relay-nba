# Session 2026-12-18: ask A3 stage 2, the relay side. Each game brief is recorded against the leaders its prompt carried, insert-only

**Scope.** `field-relay-nba`: `src/game-line.js`, a new `src/figure-window.js`, the `game-brief` enqueue site and queue consumer and one read route in `src/index.js`, the route manifest, `CONTRACTS.md`, one check and its mutation harness, two workflow steps.
**Source of the ask.** field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, ask A3, stage 2. Owner ruling 2026-12-18: "We want whatever gets us the most information without deleting or overwriting anything." Then "A, and B only if the question is left open" (A: the prompt's own labelled leader lines; B, the ESPN box score at write time, is NOT built) and "Build the stage 2 relay side".
**Status: BUILT LOCALLY, PUSH HELD.** Nothing is deployed, so no row exists anywhere and the live behaviour is unread.
**HEAD progression.** base `8d3a7ba` -> `b3507ac` (the code) -> this doc's own commit. `origin/main` was `8d3a7ba` when `git rev-list --count origin/main..HEAD` read 1.

## What was wrong

The prompt carries the only statement of which number is a season figure and which a game figure: `Season leaders: NYR: Alexis Lafreniere 14 Goals ...` before the game, `Game leaders: STL: Mason McTavish 2 Goals ...` once it has started. The number carries no window (read on 48 live scoreboard events, 2026-12-18 19:27Z: NHL pre-game values are season totals, in-play and post-game values are the game's). Stage 1 (field-laboratory, 30 days) found 33 of 49 NHL "this season" goal figures were the player's game goals, but it read last writes only: a stored brief is overwritten by the next cycle and the prompt is not stored. So it could say how often a brief puts a season window on a game number, not whether the model had been told otherwise. This records both at the moment both exist.

## What was built

| file | change |
|---|---|
| `src/game-line.js` | `leadersOfTeams`, `renderLeaderItem`, `renderLeaderGroups`, `buildGameLineParts(ev, league)` -> `{ line, leaders }`; `buildGameLine` is its `line`. One extractor feeds the prompt line and the record, so they cannot disagree. |
| `src/figure-window.js` (new) | The stage 1 pairing functions, ported (`sentencesOf`, `clausesOf`, `windowsOf`, `attachedToRecord`, `figuresOf`, `windowFor`, `playerFor`); `judgeBrief`; the INSERT-only table `figure_window_records` (DDL, one INSERT, `ensureFigureWindowTable` per D1 binding, `writeFigureWindowRecord`); `readFigureWindowRecords`. |
| `src/index.js` | The slate enqueue site calls `buildGameLineParts` once and forwards `leaders` in the `game-brief` job; the consumer awaits `writeFigureWindowRecord` after the briefs INSERT, in its own try/catch with its own KV telemetry key; `GET /quality/figure-window`, a failed D1 read answered 503 `query_failed` (Rule 99). |
| `src/route-provenance.js` | Regenerated: `/quality/figure-window: store, d1:ARCHIVE_DB` (194 routes). |
| `CONTRACTS.md` | The route, the job field, the table, the verdict vocabulary and the reading rules. |
| `scripts/check-figure-window-record.mjs`, `scripts/mutate-figure-window-record.mjs`, `scripts/fixtures/game-line-leaders-golden.json` | The check (411 assertions), its harness (69 mutants), the 48 frozen lines. |
| `.github/workflows/deploy.yml`, `guards.yml` | One step each: `game-line-test.mjs` (wired nowhere before), the check, the harness. |

It changes no `brief_text`, `quality_score` or `scoring_version`, retries nothing, rewrites nothing, refuses nothing. The verdict is evidence: every row keeps the text it judged and the leaders it was judged against.

## Premises, each with the one command that tried to refute it (Rule 100)

| premise | command | result |
|---|---|---|
| `/quality/coverage` is a read route to copy (carried in from my own earlier summary) | `grep -an "quality/coverage" src/index.js` | **refuted**: one hit, a comment at the consumer. The `/quality/*` reads are `/quality/report` and `/quality/backfill-scores`. |
| `/archive/query` can read the new table | read the handler | **refuted**: the SQL is hardcoded to `briefs`. A new route was needed. |
| a new route needs only its handler | `node scripts/check-route-provenance.mjs` | **refuted**: FAIL "manifest stale". Regenerated with `build-route-provenance.mjs`. The census file is the daily bot's artifact and was not regenerated. |
| `game-line-test.mjs` guards `buildGameLine` | `grep -rn "game-line-test" .github package.json scripts` | **refuted**: nothing runs it, and its six fixtures carry no leaders. The golden file was needed, and the test is now wired. |
| every NBA or NHL prompt carries a leaders line | read the three enqueue sites | **refuted** (earlier this session): the World Cup and NHL post-game prompts have none. The record's `no-comparator` coverage exists for this. |
| the golden events are real ESPN events | read the capture's shape | **partly**: leader categories, values and states are real; the events were rebuilt from the lab's trimmed capture (athlete a string, team `shortDisplayName` set to the abbreviation). A hand-made event covers abbreviation against display name. |
| NBA in-play leader labels are `Pts/Reb/Ast` | the 2026-12-18 read | **unprobed**: no NBA game was live. An unmapped label shows as `items_counted` below `items_total`. |

## Defects in my own work this session, found by the gates and fixed

- Two wrong expectations in the check's own table (the sort order of the unit keys; a leader named after the figure, which is correctly not attributed). Fixed in the check, not in the code.
- A comment in `index.js` named the table, which the check's "no other file names the table" row caught. Reworded.
- `check-scope-claims.mjs` failed on the harness: a hardcoded file list with no `// SCOPE:`. Fixed with repo-relative paths, the declaration (population 5) and the one omission named.
- `absence-collapse-ratchet.sh` failed on `(r.results || [])` in `figure-window.js` (199 over a baseline of 198; `HEAD` was OK). The fallback was removed, not the baseline raised: D1's `.all()` always returns `results`, and an absent one should fail loudly.
- **My blanket sweep of every guard command in `deploy.yml` and `guards.yml` ran `scripts/distribute-relay-secret.sh field-laboratory jubilant-bassoon`**, which writes a secret into sibling repositories through the Deploy Courier. It exited at its first line (`: "${OIDC_TOKEN:?...}"`): `OIDC_TOKEN`, `RELAY_SECRET` and `RELAY_SHARED_SECRET` are unset in this sandbox (read as set or unset, never printed). Nothing was written and no request was sent. A second run was refused by the harness's classifier and not repeated; the script is excluded from the sweep by name now.

## Verified (commands run on this tree)

| what | command | result |
|---|---|---|
| the prompt line did not move | the check, rows 1 | 48 of 48 lines byte-identical to what `8d3a7ba` wrote; the structured leaders re-render to the segment, which sits inside the line; Season exactly when the state is `pre` |
| the judge | the check, rows 2 | 25 sentences against real leaders, each with its verdict list and mislabel count; all pass |
| the SQL | the check, rows 3, node:sqlite | a second write adds a row and leaves the first byte for byte; 17 placeholders for 17 columns; a binding never written answers `rows: 0`; filters, paging, the denominator |
| insert-only | the check, rows 4 | no UPDATE, DELETE, REPLACE, ON CONFLICT or second INSERT in the module; no other of the 67 other `src` files names the table |
| the wiring | the check, rows 5 | enqueue, consumer (own try/catch, after the briefs INSERT, same id expression, `finalText`, `job.leaders`) and route (503 `query_failed`) read out of `index.js` |
| the check can fail | `node scripts/mutate-figure-window-record.mjs` | 69 of 69 mutations caught, each by the assertion it was aimed at; controls ok (the clean copy and a comment-only copy of each file pass) |
| neighbours | `mutate-game-brief-finality-forwarded` 30 of 30; `mutate-briefs-upsert-restamps-scoring-version` 42 of 42; `check-soccer-table`; `check-debrief-pre-game-line`; `game-line-test` | all pass |
| repo gates | `check-route-provenance` PASS (194 mapped); `check-scope-claims` pass; `absence-collapse-ratchet.sh` OK; `check-empty-catches` with its real arguments "bare holds at the baseline of 112"; `check-d1-failure-distinguishable` PASS; `check-doc-citations` PASS | |
| the sweep | every non-mutation `node`, `python3` and `bash` command in the two workflows, 294 of them | 6 fail, none mine: `check-empty-catches` printed here without its arguments (my extraction cut a continued line; it passes with them), `check-sport-canonicaliser --live`, `check-queue-partition --live` and `check-archive-date-keying` need `RELAY_SHARED_SECRET` (unset here), `check-push-lands.py` and `cc-cmd-status-check` print the same output on a clean checkout of `HEAD` |

**Coverage of the check (Rule 91):** 48 real scoreboard events (NBA 28, NHL 20; pre 19, in play 1, post 28), 25 judge cases, 2 SQL databases, 3 wiring sites.
**Not covered:** the live queue and consumer (nothing here runs the cron); whether `leaders` survives queue serialisation (a plain object or null; unread live); any sport but NBA and NHL; NBA in-play labels; how many of stage 1's 33 mislabels this line would have caught (the prompt was not stored).

## STAGED (Rule 74)

- **Staged:** the route's mislabel consumer. A daily executor of the route's shape and comparator count exists in field-laboratory (local, `40b2faa4`); the mislabel read is by hand until its own item is built.
- **Blocked by:** the push (the owner's yes; it deploys on `src/**`) and one slate cycle after it. The table does not exist in production until the first consumer write or the first read of the route creates it.
- **Unblocked when:** the deploy is live and `GET /quality/figure-window?date=<UTC date>` answers `coverage.rows >= 1`.
- **Verify:** the commands under the done condition.

## Done condition (Rule 87 / 89), UNRUN: it needs the deploy

1. After the deploy and one slate cycle: `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/figure-window?date=$(date -u +%F)" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.assert(d.ok&&d.coverage.rows>=1,"no rows");console.assert(d.coverage.compared>=1,"nothing was compared");console.log(JSON.stringify(d.coverage))'` prints a `coverage` with `rows >= 1` and `compared >= 1`. Artifact: that printed object.
2. At least one `compared` row carries a figure whose verdict is not `NO-COMPARATOR`, and `results[].leaders.text` is a substring of a prompt-shaped `Game leaders:` or `Season leaders:` line. Artifact: the row's `figures[].verdict`.
3. Insert-only, observed: after a second cycle for the same game, the same `brief_id` appears in two rows, and the first row's `id`, `recorded_at` and `brief_text` are unchanged between two reads.
4. Nothing was lost: every `brief_id` of a consumer-written `game_live` or `game_recap` row of the day (`/archive/query?date=<D>&brief_type=<T>`, source `cron` or `completion-trigger`, updated after the deploy) appears among the record's `brief_id`s. A brief with no row is a failed write; the KV key `journalism:last-figure-window-error` would name it, and no route reads that key.
5. A deliberately broken verdict goes red: `node scripts/mutate-figure-window-record.mjs` prints `69 of 69 mutations caught` (run here, green).

## Open items

1. **The push** (owner's yes): the relay (deploys, and creates the table on first use) and then a straight copy of the new `CONTRACTS.md` section into jubilant-bassoon's copy (that checkout is 53 commits behind `origin/main`, whose copy is byte-identical to this one before the change).
2. **The lab side**: a daily executor of this route exists, built locally in field-laboratory `40b2faa4` (an open ask in `scripts/cc-cmd-followup.mjs`, run by `drift-sentinel.yml`; read live today, it prints `HTTP 403`, the true state before the deploy; its record is that repository's `outbox/cc-session-2026-12-18-a3-stage2-lab-verifier.md`). It reads whether the record is being written with a comparator, not the mislabel count. Still staged, recorded on that A3 entry with unblock and done condition (Rule 87.4): the per-day mislabel tabulation, and a drift check that the ported functions in `src/figure-window.js` and `scripts/figure-window-census.mjs` still agree.
3. **Comparator B** (the ESPN box score at write time) is built only if the record leaves the question open.
4. The NBA in-play label set, to be read when an NBA game is live.
