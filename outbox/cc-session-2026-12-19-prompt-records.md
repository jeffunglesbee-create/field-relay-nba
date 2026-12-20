# CC session 2026-12-19 — the prompt records (the owner's "Yes, build the prompt records")

**Scope:** `field-relay-nba` (code, workflows, docs), `jubilant-bassoon` (one docs commit: `CONTRACTS.md`). Direct commits to `main`, no branch, no PR.
**Covering CC-CMD (found by content, BUILD-ON-A):** `docs/CC-CMD-2026-12-17-debrief-pre-game-line-takes-newest-brief-of-any-type.md`, section "Prompt record". Second CC-CMD (Rule 87.4): `docs/CC-CMD-2026-12-19-journalism-cost-levers.md`.

## The ask, in the owner's words, in order

1. "Read cc-cmd and consumer. Sounds like both pre game brief types should feed it and prompts should be stored, categorized and verified."
2. "Voiceregisterfor should be investigated as well" (answered in chat; the numbers are in the CC-CMD above).
3. "Yes, build the prompt records."
4. "Analysis: we'll want the options that lead to faster, cheaper journalism", then "The faster and cheaper refers to the journalism production not the backend build". I had first read it as a design principle for the record's own write path; that was the wrong reading and is corrected here: the record's cost fields are the instrument, and the analysis is of the journalism pipeline (`docs/CC-CMD-2026-12-19-journalism-cost-levers.md`).

## HEAD progression

| repo | from | to | what |
|---|---|---|---|
| field-relay-nba | `ac5214e9` (the upstream state when the build was written) | `f84f0b6a` | `feat: prompt record` (8 files, +1004/-4) |
| field-relay-nba | `f84f0b6a` | `3d400b59` | `fix:` three zero-coalescing reductions in two other scripts' test doubles (3 lines) |
| jubilant-bassoon | `a202d1ea` | `7dd3bd08` | `docs: CONTRACTS.md takes the relay's new section` (identical to the relay's, `diff -q` empty) |

The first commit was rebased once onto 12 upstream files from another session (stub history fill-then-delete; no file in common) before it was pushed. The upstream session's commits and mine are separate.

## What was built (`f84f0b6a`)

- `src/prompt-record.js` (new): insert-only `prompt_records` plus content-addressed `prompt_blocks` on ARCHIVE_DB, created at runtime in one batch. The static `voiceRegisterFor` and `proseStyleFor` blocks are stored once by the first 16 hex of their SHA-256; a record keeps the prompt with each block replaced by `{{block:<id>}}` and falls back to the whole prompt unless reconstruction is byte-exact. One D1 batch per record; a block's text is sent at most once per isolate; two indexes.
- `src/index.js`: `promptSite` on the five `game-brief` enqueue literals (`wc-result`, `nhl-final`, `golf-round`, `cron-game`, `game-complete`); the consumer counts `proxy_calls` inside `callProxy` and times the job; the record is written after the briefs and figure-window writes, in its own try/catch with its own KV error key (`journalism:last-prompt-record-error`); new route `GET /quality/prompt-records` (filters, coverage aggregates, `by_site`, `verify=pre-game-line`; a failed read answers 503 `query_failed`, Rule 99).
- Covers the FIRST-PASS prompt of a job whose briefs row was stored. Not recorded, and the route says so in `covers`: retry prompts, live briefs the finality gate refused, jobs skipped as unchanged, other queue job types, writers that are not the consumer (the integrity repair path writes briefs from KV text with no prompt).
- `scripts/check-prompt-record.mjs` (480 assertions: split lossless and smaller for 26 sport labels in two prompt shapes, SQL on `node:sqlite`, one prompt per verification verdict, insert-only by source, wiring read out of `src/index.js`), `scripts/mutate-prompt-record.mjs` (99 of 99 mutants caught, with anchor-uniqueness and comment-only controls), a step in `deploy.yml` and `guards.yml`, `CONTRACTS.md` section, `src/route-provenance.js` regenerated (195 routes).

## Verified before the push (Rule 66; Rule 91 coverage printed)

- `node scripts/check-prompt-record.mjs`: `ok 480 assertions`. `node scripts/mutate-prompt-record.mjs`: 99 of 99 caught. `node scripts/mutate-figure-window-record.mjs`: 69 of 69 caught (see defect 2). `node scripts/check-route-provenance.mjs`: 195 routes, PASS.
- **The whole `deploy.yml` run-step set (220 steps) was executed offline on clean worktrees of the commit** (3 workers, one worktree each), and compared by step name with the same run on clean HEAD (`382cf258`, 219 steps): 220 of 220 read; 44 steps fail identically on both (compared by step name and return code; I read the tails of the ones attributable to the sandbox, the post-deploy probes that call `*.workers.dev` hosts, two 150 s timeouts, and the empty-catch scan, and did not read all 44); **0 fail only on my tree**; the new step passed in 10.7 s. That is a comparison of the sandbox's failures, not proof that CI is green: CI is the proof (below).

## Defects found by running the gates, and what each cost

1. `scripts/check-script-created-tables.mjs` matched the DDL text inside my own check's assertion (`CREATE TABLE IF NOT EXISTS prompt_records`) and demanded the table be on the `/d1/execute` allow-list. Fixed by comparing against `PR.PROMPT_RECORD_DDL[1]` instead of naming the statement. The table is not added to `ALLOWED_TABLES`.
2. `scripts/mutate-figure-window-record.mjs` exited 2 on three anchors that my wiring had duplicated (`briefId: ...`, a `// Rule 99` comment opening the route's catch, and the `sport:` line followed by `briefType`). It would have turned the Deploy run red. Fixed by hoisting the id into `_promptBriefId`, rewording the comment, and reordering two keys, then a counted check that every one of that harness's 15 `index.js` anchors occurs once. Found only by the clean-worktree run; the dirty-tree run showed it as a failure that the clean-HEAD run did not, and it was read, not explained away.
3. **Deploy run 50534038005 (`f84f0b6a`) failed one step, "no aggregate launders an unknown into a number", for a reason that was not this change:** three `Map.get(i) ?? 0` sites inside `reduce` in the self-test doubles of `scripts/apply-cross-date-stub-delete.mjs` (299, 406) and `scripts/apply-cross-date-stub-delete-day-before.mjs` (263). Both scripts landed after the last green deploy (`108b728d`, 15:57Z; commits 16:33Z and 17:09Z) and their own workflows do not run that guard, so it was latent: the next `src/**` push, whoever pushed it, would have gone red. Fixed in `3d400b59` with `has(i) ? get(i) : 0`; both `--self-test` runs report the same counts as before (83 and 77), both mutation harnesses catch all (68 of 68, 58 of 58), the guard passes. The fix touches another session's files because the deploy path needed it (Rule 69: a direct dependency of the ask).
4. **My process:** the first gate runner ran on the live working tree and the mutation harnesses it launched rewrote tracked files in place. Stopping the runner mid-step left `scripts/probe-commit-retry.sh` and `src/route-provenance.js` mutated; I restored both from `HEAD` (committed content re-verified: manifest PASS at 195 routes, check 480). Two concurrent runners also polluted the empty-catch scan with `src/.mutant-tree-*` directories (a reading of 17,500 and then 25,240 "bare catches" against a baseline of 112, which is the scan reading the harness's temp copies, not the code). Gates that mutate the tree run in a worktree.
5. The `CONTRACTS.md identity check` on the push failed (run 50534037954) because the client copy was synced after the relay push, not before; the same workflow re-dispatched after the client commit passed (run 50535257074). Order for a `CONTRACTS.md` change: client first when the relay push is gated on it, as `29d5ee7d` did.
6. **`Repo guards` run 50545181727 on the docs commit `19a34acf` failed one step, "HANDOFF close-outs name a session doc that exists" (step 87); every other step passed.** Cause, read from `closeOuts` in `scripts/check-closeout-session-doc.mjs` run against the committed HANDOFF: my "Checks" bullet ended "are in the session doc." and the next line began "- "; the marker regex `\bSession docs?\b[^:\n]{0,30}?(?::|—|\s-\s)` lets `\s` cross the newline, so the prose read as a second marker whose paragraph ran to the next blank line and picked up the placeholder path `outbox/journalism-cost-levers-<date>.md` from my "Open" bullet, which does not exist yet. Reproduced locally (`1 name one that is missing`), fixed by naming the real file in that bullet (`0 name one that is missing`). Not fixed, Rule 69: the regex. A close-out line that ends in "session doc" before a bullet matches the same regex and is read as a second marker (whether that fails depends on the paths in the paragraph it then reads; only this case was run); the unblock for a fix is its own commit to `scripts/check-closeout-session-doc.mjs` with a self-test case for that input, broken on purpose first (Rule 90).

## Deploy (Rule 61)

- `Deploy RELAY Worker` run 50534038005 on `f84f0b6a`: `failure` (defect 3). `Repo guards` 50534038019: `success`.
- The guard fix touches `scripts/**` only, which `deploy.yml` does not trigger on; the deploy was dispatched on `main` (`workflow_dispatch`), run 50538956748 on `3d400b59`: `success` at 21:37Z. `Repo guards` 50538930474 on `3d400b59`: `success`.

## Production read (Rule 89 artifacts; Rule 73: route and `field-archive` `SELECT` only, 2026-12-19 21:37Z to 21:58Z, conditions: Saturday late afternoon, live and final games)

- `GET /quality/prompt-records?date=2026-12-19&limit=1` at 21:37:25Z: HTTP 200, `x-field-route: /quality/prompt-records`, `x-field-kind: store`, `x-field-manifest: 2026-12-19T19:20:35.657Z` (this commit's manifest), `coverage.rows: 0`. The first consumer write landed at 21:39:15Z.
- At 21:46:37Z and 21:58:05Z: `coverage.rows: 6`. By site: `cron-game` 4, `nhl-final` 2. `with_voice_register` 2, `with_style_rules` 4, `with_debrief_block` 1, `with_pre_game_line` 1, `proxy_calls` 19 over 6 known.
- **Reconstruction is byte-exact:** `full=1` returned 6 rows; the SHA-256 of each returned prompt equals its stored `prompt_sha` for 6 of 6; 0 `{{block:` placeholders remain in any returned prompt. The blocks are shared: the two NHL recaps share block `084e4ca5bf22e460`, the two CFB live briefs share `90b7984c82f60f21`.
- **Coverage of the writer, derived independently:** `briefs` rows touched since the deploy by game-brief writes: 8; records: 6. Matching by `brief_id` and timestamp, 6 of 6 consumer writes have a record to the second. The 2 others (`game_recap_nhl_2026020567` and `...568`, source `completion-trigger`, both `updated_at` 21:45:32) carry the bare id form and an identical timestamp: the integrity repair path (`src/index.js` ~L15390, `source = 'kv_repair'`, preserves `completion-trigger`), which rewrites from KV text and has no prompt.
- **`verify=pre-game-line` for 2026-12-19:** `checked: 1`, `line-matches-row: 1`, all other verdicts 0, `ok: true`. Independent derivation on `field-archive`: the recorded Serie A prompt (game `401874813`) has `Pre-game: AS Roma maintains 33 points through 15 games this season, while Juventus holds 24 points ...`; that text is in `pre_game_Serie A_2026-12-19_e401874813` (`brief_type = 'pre_game'`, created 10:01:45) and not in `game_recap_serie a_401874813` ("Juventus upset AS Roma 3-0 ..."). The debrief fix `c4f97e8b` therefore behaves as built for that one game.
- **Sites not yet seen:** `wc-result`, `golf-round`, `game-complete`: 0 rows. Their enqueue literals carry the tag (the check reads them); no job has run through them since the deploy. The first read of each is the unblock below.

## What the first rows say about journalism cost (first read, n = 6; nothing ranked)

Full detail and the lever list are in `docs/CC-CMD-2026-12-19-journalism-cost-levers.md`. The facts that exist now: 82% to 91% of each generation prompt is static block text repeated verbatim; a brief makes 2 to 4 proxy calls (mean 3.17) in 3.1 to 4.7 s; the voice judge's prompt is 14,811 characters for a 650-character draft and runs on every first pass that no earlier layer retried; every retry re-sends the whole prompt. Not known: which layer made each extra call, the answering model, regenerations per game, tokens, money.

## Relay contract, client consumer, integration status (Rule 65)

- **Relay contract:** `GET /quality/prompt-records` (shape, query parameters, verdict table, reading rules in `CONTRACTS.md`, "GET /quality/prompt-records"). **Client consumer:** none (the client does not read it). **Integration status:** VERIFIED on 6 rows from 2 sites and 1 debrief prompt; the other sites are STAGED below. **Known mismatches:** none.
- A `GET` of the route runs `CREATE TABLE IF NOT EXISTS` on first call, which is a write of a kind; for that reason the route is not on `scripts/relay-read.mjs`'s allow-list (its admission rule excludes any write). From a sandbox it needs the relay host allowed: this session was moved to the `FIELD` environment (network only) to read it.

## Open items, each with an unblock (Rule 74)

1. **STAGED: the `wc-result`, `golf-round` and `game-complete` sites.** Blocked by: no job has run through them since the deploy. Unblocked by: a World Cup result, a golf round, a `/journalism/game-complete` call. Verify: `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/prompt-records?site=game-complete&limit=1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.assert(j.coverage.rows>=1,j.coverage)})'`.
2. **DONE 2026-12-20 06:30Z** (trigger `trig_016Co9XcwBzEZ8cLCWRJ6bEA` fired): the full-slate read of `docs/CC-CMD-2026-12-19-journalism-cost-levers.md`, Tasks 2 and 3, is `outbox/journalism-cost-levers-2026-12-20.md`.
3. **Owner decision:** the record's `layers_fired`, `answering_model` and token counts (`docs/CC-CMD-2026-12-19-journalism-cost-levers.md`, Task 1): a column added to a production table.
4. **Owner decision (unchanged from earlier in the session):** whether "both pre game brief types" meant another type than `pre_game_overwritten`, whose rows all hold post-game text (`docs/CC-CMD-2026-12-17-debrief-pre-game-line-takes-newest-brief-of-any-type.md`, section "Prompt record"). Also unchanged and not built: adding or dropping `voiceRegisterFor` at the cron site.
5. **Not touched, noted:** NHL games have two `briefs` rows each (`game_recap_nhl_nhl:2026020567` from the consumer and `game_recap_nhl_2026020567` from the completion path); not investigated here.
