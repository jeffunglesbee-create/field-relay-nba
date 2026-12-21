# Session 2026-12-20 — ask A9, quarter and record arithmetic (relay): BUILT LOCALLY, push held. The quarter rule is wired for live games; the record rule is wired for FINAL recaps (2026-12-21, owner: "Option 1"), see "Option 1 built" below.

**Covering CC-CMD (found by content, BUILD-ON-A):** field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, ask A9, with findings G4 and G5 and the P5 ruling (2026-12-20). No new CC-CMD was filed; the A9 line of that file now carries this status (lab `c3577b6c`, local).
**Owner order:** "Yes, build A9 locally" (2026-12-20). Nothing in this session was pushed. Each push needs its own yes.

## HEAD progression

| repo | start | now (all local) |
|---|---|---|
| field-relay-nba | `99a8bf8ed` (`origin/main`) | `480807681` (code), then the docs commit that carries this file and the HANDOFF entry. `origin/main` has since moved to `50f26e3c9`, a bot commit touching two `outbox/odds-site-drift-*` files: no overlap with this work. |
| jubilant-bassoon | `b1543403` (`origin/main`, fast-forwarded from `b9ea94f2`) | `7b71c0f6`: `CONTRACTS.md` only, byte-identical to the relay's. Push order: client first, then relay (the identity check compares the two `main` copies). |
| field-laboratory | `960f228c` plus a bot commit | `c3577b6c`: the A9 status on the CC-CMD, docs only. |

## What A9 says, and what was built

A9: "'Through N quarters' against the linescores (G5); 'improved to' or 'fell to' a record against the context record and the result, after P5. No model call; a hit takes the same one-retry path as A1. Done: the Wizards sentence fails the first, and Indiana's and Golden State's records fail the second once P5 settles which side of the game the context record is on; a mutation per rule."

**Rule 1, WIRED (live games, through the A1 gate).** `src/journalism-quality.js`:
- `parsePromptContext(prompt)` reads the prompt's `Status:` and `Game data:` lines: the `Q1-Qn` pairs (per quarter, away first, trusted only when the pair count equals the declared `Qn`), the state (`final`, `halftime`, `live`, `pre`), and both teams' names and records. Null when the prompt has no `Game data:` line.
- `quarterClaims(text)` finds "through/after N quarters" (plural only; "the first two quarters" and the digit form read; the singular is not a claim because it can mean through, at the end of, or during) and binds a score to each by distance (48 characters, 80 when the phrase opens the sentence) and clause (a dash, a semicolon, "as", "while", "but", "with", "and" and the like end it). A record next to the phrase is not a score.
- `judgeQuarterClaims(text, ctx)` sums the first N quarters for each side and accepts either order. A claim is `mismatch` only when a score is bound and none equals the running total, and only when the prompt holds N finished quarters (the last pair of a game in progress is the quarter being played). Otherwise `no-score`, `incomplete` or `no-context`: it abstains.
- `liveBriefHits(text, clean, sport, ctx)` adds `quarter-claim-mismatch` to the hits when `ctx` is passed; `liveRetryPrompt` adds one `SCORE WINDOW` paragraph per mismatching claim (at most two) naming the phrase, the score the draft gave, and the running total by team; `runQualityChain` parses the context from the prompt and passes it to BOTH judgements (the first draft and the retried text). A retry that repeats the mistake is refused exactly as any other A1 hit is.
- The hit is recorded by the existing `writeLiveCheckRecord` as a name inside the JSON in `first_hits` / `final_hits`: no schema change. It is NOT a finality reading, so a row whose only hit is `quarter-claim-mismatch` has `first_verdict` `agrees` or `no-clear-reading` and an `outcome` other than `clean`. `CONTRACTS.md` says so (and the client copy is synced).
- The code lives inside `journalism-quality.js` and not in a new module because every check and mutation harness copies that one file to a temp directory; a relative import would have broken all of them (found when the first version, `src/claim-arithmetic.js`, was written; it was moved in and deleted).

**Rule 2, built here as STAGED (Rule 63/74), WIRED on 2026-12-21 for final recaps only (section "Option 1 built").** `recordClaimHits(text, ctx)` reads "improved/fell/dropped/moved to W-L" against the records in the FINAL prompt's context (P5: at final the context holds the post-game record, so the claimed record must equal it, not equal it plus the result). A series, last-N or streak sentence is another window and is not read. As first built it was called by the check and by nothing in the write path; on 2026-12-21 `runQualityChain` calls it for a final game (and only there).

## Why the record rule was not wired (two owner rulings; both ruled 2026-12-21, see below)

1. A refused write leaves the previous brief for that key served (A1's own design). A1's option-2 ruling ("the last accepted brief stays served with its 'as of'") was made for live briefs. A refused FINAL recap would leave the live brief served as the game's brief, which may say the game is still in progress; whether that is acceptable is the owner's call, not mine.
2. The live-check record is the live-brief table. Writing final-recap decisions into it changes task 3's series and the `GET /quality/live-checks` contract; a new table is a schema change.

**Unblock (Rule 74):** the owner rules on both. **Verify when unblocked:** replay the stored Pacers and Warriors recap prompt through `runQualityChain` with a scripted proxy: the draft ("fell to 14-13", "improved to 12-15") must take the A1 retry and a repeat must be refused, in a new row of `scripts/check-claim-arithmetic-a9.mjs`, with its mutants added to the harness.

## Rulings, 2026-12-21 (the owner: "A9#1 no. A9#2 new table")

Read as the answers to the two rulings above, in the order they were put (the reading is mine; the owner can correct it):

1. **A refused final recap leaving the live brief served as the game's brief is not acceptable.** A1's refuse-and-leave design is therefore not applied to a final recap. The ruling does not say what is done instead.
2. **The decision about a final recap is recorded in a new table**, not in `live_check_records`: task 3's series and the `GET /quality/live-checks` contract do not change; the new table is a schema change on ARCHIVE_DB (every runtime CREATE TABLE in this repo is there; `src/live-refusal.js` is the pattern).

**What a final recap does when `recordClaimHits` fires was asked of the owner on 2026-12-21 and answered: "Option 1"** (the final recap takes the ONE retry A1 already uses; a retry that clears the hit replaces the draft; a repeated hit serves the first draft exactly as today and is flagged in the new table; nothing is refused). **Still open:** whether a quarter mismatch needs a column of its own; "new table" is not an answer to that and I have not taken it as one (my recommendation stands: no column now, count the name with `LIKE` over the JSON).

## Option 1 built (2026-12-21, owner: "Option 1"): the record rule on FINAL recaps. BUILT LOCALLY, push held

**What was ruled.** "A9#1 no" (a refused final recap that leaves the live brief served is not acceptable), "A9#2 new table" (the decision is recorded in a table of its own), then "Option 1": a final recap whose record claim the prompt's game data does not hold takes the ONE retry A1 already uses; a retry that clears the claim replaces the draft; a repeated hit serves the first draft exactly as today and is flagged in the new table; **nothing is refused**.

**Premises, each with the one command that tried to refute it (Rule 100):**

| premise | command | result |
|---|---|---|
| the context's record at final is the post-game record (P5) | ESPN team schedules (`site.api.espn.com/.../teams/<abbr>/schedule`), results counted by the reader, for each team of each hit | 7 of 7 teams agree: ATL 17-10 (road 7-5), BKN 10-18 (3-10), TOR 12-16 (7-8), SEA 9-5, CAR 8-6, CIN 9-5, TEN 3-11. **My first reading said P5 was refuted** (I compared the ESPN summary header, which carries the same record as the prompt, and took the equality for a bug); the schedule counts withdrew it. A recap that says "improved to N+1" is the error, not the context. |
| the rule reads the recaps that exist | read-only D1 on `field-archive`, read twice on 2026-12-21: `prompt_records` (site `cron-game`, brief_type `game_recap`, rows dated 2026-12-19..21) joined to `briefs` on `brief_id`, distinct `brief_id` (the table keeps one row per attempt: 388 rows, 95 distinct briefs on the second read) | the first read found **20** distinct final recaps (those in the fixture: NBA 5, NHL 3, NFL 12); the second, later the same day, found **28** (`Status: Final` in the prompt body, every one with a `Game data:` line): CFB 3, NBA 5, NHL 8, NFL 12. **The 8 not in the fixture were run through the rule from the stored texts (`/tmp` scratch script, not committed): all 8 contexts parse, 2 carry a record claim (both NHL, both match the context), 0 hits.** So over the 28: **19 carry a record claim, 5 are hits** (401910146 two claims, 401910149 one, 401873125 one, 401873129 two, 401873132 one). Soccer's status "Full Time" is not `final`, so it abstains; `nhl-final` and `game-complete` prompts have no `Game data:` line and abstain (their prompts were not re-counted this session). |
| a hit is a wrong record | the same ESPN counts | **four of the five hits are verified double-counts** (146, 149, 125, 129: each says the post-game record plus the result again). **401873132 (JAX 5-3 against a context holding 4-3) is not independently verified.** 0 false positives in the 17. The right claims (TOR/HOU 150, TEN/IND 131 and every NHL recap) copy the context's record. |
| a retry that adds nothing worse still deserves to replace the draft | the real chain run on the 20 stored texts with a scripted proxy | the stored drafts already hold "to overcome" (banned in the retry check but passed by the chain's earlier layers), so rejecting a retry for ANY banned phrase would have kept the worse draft. Fixed: a candidate is accepted only if it has length > 30, no record hit, and **introduces** no banned phrase the draft did not already hold. Found by the check, not by reading. |

**Built (relay, local):**
- `src/journalism-quality.js`: `runQualityChain` has a final-recap block after A1's (`opts.checkFinalRecord === true && game && game.finalizedAt === true`, mutually exclusive with A1's `finalizedAt === null`). It reads `recordClaimHits(clean(text), parsePromptContext(prompt))`; on a hit it makes ONE retry through `callProxy(recordRetryPrompt(...))` (the retry does not spend `maxRetries`), accepts the candidate under the rule above (`layers_fired` gets `A9r`, `retries` +1), and otherwise keeps the draft. It never refuses and returns `final_check`. New export `recordRetryPrompt(prompt, text, check, ctx)` appends one `RECORD — CRITICAL` paragraph that says the records in the game data are the records after this game, names the claimed phrase(s) and the records the data holds, and asks for the whole brief again.
- `src/final-recap-check.js` (new): the DDL and INSERT of `final_recap_check_records` on ARCHIVE_DB (insert-only; 16 value columns: date, brief_id, game_id, sport, site, job_id, cycle_id, game_hash, outcome, judged, claims_json, first_hits, final_hits, banned, draft_text, candidate_text, plus `id` and `recorded_at`), `finalRecapOutcome(fc)` (`clean`, `retried-accepted`, `kept-draft`; it throws on a shape the chain cannot produce, so a wrong row is never written), `ensureFinalRecapTable`, `writeFinalRecapCheckRecord`. `judged` is the claims compared against a record the context holds, **of the first reading**; judged 0 is an abstention and the denominator of any rate (Rule 91).
- `src/index.js`: the queue consumer passes `checkFinalRecord: true` to the chain call and, after the briefs upsert and the figure-window record and before the prompt record, writes the row in its own try/catch (Rule 5: a failed record never fails the brief), with the error in KV `journalism:last-final-recap-check-error`. `brief_id` is `${_jobBriefType}_${sport lower}_${eventId}`, `date` is `briefDate` (the UTC enqueue day, as the other three records), `site` is `job.promptSite`.
- `.github/workflows/deploy.yml`: one step runs the check and its harness. `scripts/check-claim-arithmetic-a9.mjs` and its harness had two assertions and one mutant describing the old STAGED state; they now assert the wired state (called twice in the final block, not in the live block, not in `liveBriefHits`, not in `src/index.js`), 138 assertions, 84 of 84 mutants caught.

**No read route was built, and I told the owner it would be.** I said the build would include "a read route". It does not: a route needs a consumer (Rule 63), provenance, a CONTRACTS section and its own check and mutants, and nothing reads this table yet. Until one does, the table is read with SQL on ARCHIVE_DB, as `live_check_records` was read before 2026-12-19. **Unblock:** when the laboratory wants a daily record of it, add `GET /quality/final-recap-checks` on the pattern of `/quality/live-checks`, with its CONTRACTS section and the client copy synced.

**Commit:** relay `e9a410790` (local, push held), over the rulings record `69bfcb17a`.

**Proof.**

| command | result |
|---|---|
| `node scripts/check-final-recap-record.mjs` on the unchanged source (first version) | red: 30 of 67 assertions failed (no `recordRetryPrompt`, no `final_check`) |
| the same, after the build | `ok 91 assertions` over 20 verbatim stored recaps, 11 chain scenarios with a scripted proxy, the recorder against a recording D1, and the consumer's block cut out of `src/index.js` and executed |
| `node scripts/mutate-final-recap-record.mjs` | 73 of 73 caught; controls ok; 91 assertions required of the clean copy. First run 69 of 72 caught, 2 NOT CAUGHT (a `maxRetries: 0` test that `opts.maxRetries \|\| 7` turns into 7; an untrimmed-retry case) and one anchor that was not unique (`finalText` also occurs at another site); all three fixed before the harness was trusted |
| `node scripts/check-claim-arithmetic-a9.mjs` / `mutate-claim-arithmetic-a9.mjs` | 138 assertions / 84 of 84 caught |

**Gate sweep, two passes** (every plain `node`, `python3` or `bash scripts/...` command of `deploy.yml` and `guards.yml`, chained steps run as written, each worker in its own scratch clone built from the working tree with `git init` and one commit, the directory named `field-relay-nba` for the absence-collapse ratchet; 48 steps that are not plain script commands were left to CI):
1. First pass, 215 command sets: 206 pass, 4 stop at the secret or OIDC token only the runner holds, **5 were red because of this change**: `check-script-created-tables` (my mutation anchor spelled a `CREATE TABLE IF NOT EXISTS` literal, which the guard reads as a table a script creates; the DDL is now a concatenation), `check-scope-claims` (the two populations `live_check_records` and `promptSite` met my two new scripts; both are named in the `SCOPE-EXCLUDES` of `mutate-live-checks-feed.mjs` and `mutate-prompt-record.mjs`; this one is invisible in the working tree while the new files are untracked, because the guard builds its population with `git grep`), `check-brief-row-date` (it counted two records bound to `date: briefDate,`; the final-recap record keeps the UTC enqueue day too, so it counts three, with its own mutant, 47 of 47), `mutate-live-refusal-a1` (my retry prompt ended in A1's exact closing sentence, so A1's anchor matched twice; mine now ends "with the record corrected"), `mutate-figure-window-record` (my consumer block repeated its brief-id template; it is now the constant `_fcBriefId`, the pattern the prompt record uses).
2. Second pass on the fixed tree, 216 command sets (440 commands): 212 pass, the same 4 environmental stops. `mutate-final-recap-record` 73 of 73, `mutate-figure-window-record` 69 of 69, `mutate-brief-row-date` 47 of 47, `mutate-prompt-record` 99 of 99, `mutate-live-checks-feed` 55 of 55, `mutate-live-refusal-a1` 75 of 75.


**Coverage (Rule 91).** The fixture replays **20** distinct final cron-game recaps; a second read later the same day found **8 more** (3 CFB, 5 NHL; none in the fixture), run through the rule without being added to it. That is **28 of the 28** distinct final cron-game recaps with a stored prompt in 2026-12-19..21 (the prompt record starts on 2026-12-19), out of **95** distinct cron-game recaps in that window; the other 67 have no `Status: Final` in their prompt (live-game recaps, pre-game and the like; their statuses were not tabulated). 19 of the 28 carry a record claim, 5 hit. A rate beyond this corpus is **not measured**, and the fixture's own `_sizing` note says 20, not 28.

**Not verified (each with its unblock, Rule 74).**

| what | blocked by | verify when unblocked |
|---|---|---|
| what a real model writes in answer to the `RECORD` paragraph (how often a retry clears the hit) | nothing deployed; the retry is scripted in the check | after a green deploy, on ARCHIVE_DB: `SELECT outcome, COUNT(*), SUM(judged > 0) FROM final_recap_check_records GROUP BY outcome`; `retried-accepted` is the paragraph working, `kept-draft` is it failing, and the `kept-draft` rows' `draft_text` and `candidate_text` say why |
| the false-positive rate | 20 recaps, 17 with a claim | the same query over a week: every row with `first_hits` read against ESPN team schedules, as done here |
| "to move to 4-10" | the verb list has moved/moves/moving, not "move" | read the stored recaps for the form first; a verb is added only with a stored row that needs it |
| 401873132 (JAX 5-3 against 4-3) | the ESPN schedule count was not done for it | one schedule read |
| proxy cost of the retry | no cost measurement exists | one extra proxy call per hit; 5 of the 20 replayed recaps hit; the call volume follows from that, the cost does not |
| soccer, `nhl-final` and `game-complete` finals | their prompts carry no records / no `Game data:` line, or a status that is not `Final` | an owner call that those sites are wanted, then the same four-part work |

## Evidence

**The oracle shares no code with the source.** `scripts/fixtures/claim-arithmetic-a9-rows.json` holds 11 verbatim stored briefs (D1 `briefs`, read 2026-12-20) and ESPN's own linescores for each game (`site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=<id>`), summed by a function written for the check file, and the score a person reading each text says belongs to each claim.

| event | the brief says | ESPN's running total after 3 (away-home) | result |
|---|---|---|---|
| 401910117 Wizards @ Celtics (G5) | 117-114 | 90-91 | mismatch, hit |
| 401910125 Heat @ Grizzlies | 75-73 | 75-80 | mismatch, hit |
| 401910106 76ers @ Magic | 80-75 | 75-101 | mismatch, hit |
| 401910048, 401909330, 401909309 | 84-78, 70-69, 75-69 | equal | ok |
| 401937096 recap (first two quarters, reversed order) | 72-51 | equal | ok |
| 401910102 (five quarters, overtime) | 111-106 | equal | ok |
| 401910126, 401910134, 401910120 | no score bound to the phrase | n/a | abstains |

Three of the eight judgeable claims are wrong against ESPN, and the detector agrees with the oracle on every one. The Hart row is the near miss: "79-76" in that sentence is the current score and "through three quarters" qualifies a player's 18 points; it abstains.

**Record rule on the stored recap (401910120, finding G4).** ESPN's post-game records: Golden State 14-12 (road 4-10), Indiana 11-15 (home 6-7). The recap says Golden State "fell to 14-13" and Indiana "improved to 12-15": each is one game past ESPN's post-game record, which is the arithmetic the CC-CMD did by hand; the check reads both as claims not in the context, one hit.

**Commands run, all on the committed tree:**

| command | result |
|---|---|
| `node scripts/check-claim-arithmetic-a9.mjs` | `ok 138 assertions` |
| `node scripts/mutate-claim-arithmetic-a9.mjs` | 84 of 84 mutations caught; controls ok |
| `check-live-refusal-a1` / `mutate-live-refusal-a1` | 91 assertions / 75 of 75 |
| `check-finish-table` / `mutate-finish-table` | 108 assertions / 49 of 49 (two anchors moved for the fourth argument; `mutate-finish-table.mjs` edited) |
| `check-finality-lexicon-a2` | 61 assertions |
| `check-live-checks-feed` | 74 assertions (after the fix under Found, below) |
| `check-scope-claims` | all scope claims match (after the same fix) |
| the no-provider guard and the skip-prose check | pass |
| `node --check` on every edited file; `deploy.yml` parsed as YAML, the new step present | ok |

## The mutation harness: what it first missed

First run: 67 of 78 caught. The 11 survivors were each a rule the check could not see, and each was closed with a control (not by dropping the mutant): a record that "fell to" precedes (no control had a record that only that exclusion removed), the dash and semicolon clause break, the "but" break, the sentence-opening form's reach (three controls, measured gaps asserted), the two guards around a pair (a date, a three-part record), the hit's name (`'quarter-claim'` passed because the contract line contains it as a substring: the check now asserts the literal), reading the claims before the text is cleaned (the old control could not tell), the retry prompt naming claims that were not mismatches, and a streak read as a record. Six mutants were then added (the other window words, the two guards separately). Final: 84 of 84.

## Probed premises (Rule 100)

- **"Shooting splits such as '10-12 from the field' would be read as scores."** One query before building an exclusion: of 726 NBA `game_live` and `game_recap` briefs in `field-archive`, 3 contain "from the field", all as percentages; none contain "from three", "from deep", "at the line" or "free throws". No exclusion was built. (Read-only D1, 2026-12-20.)
- **"Prompts carry per-quarter, not cumulative, pairs."** Read on five real stored prompts; the pairs of each add up to the score printed on the same line.
- **"Final prompts carry the post-game record."** Game 401910145's stored recap prompt: 17-11 and 9-18, equal to ESPN's post-game records.

## Coverage (Rule 91)

- The corpus read is **11 stored briefs** (13 claims, 8 judged, 3 hits) of the 726 NBA live and recap briefs; 30 of those 726 contain the word "quarters". It is a sample, not a rate: the false-positive rate beyond it is **not measured**.
- Stored prompts exist from 2026-12-19 21:39Z only, so the contexts of the 11 stored-brief rows are rebuilt from ESPN, and the fixture's `_what` says so. The prompt SHAPE is read from five real stored prompts.
- The local gate sweep: **52 of 52** scripts that name `journalism-quality.js` or `CONTRACTS.md` were run; 41 exit 0 and 11 exit non-zero, and all 11 exit non-zero with the same code on a clean worktree of `99a8bf8ed` (they need the network, a secret, or `@cloudflare/puppeteer`, or fail on stored content). Then **297 `node scripts/…` commands from `deploy.yml` and `guards.yml`**: 209 run one at a time, 88 in parallel. Results are under Found.

## Found

- **My own comment broke two guards, again.** The STAGED comment on `recordClaimHits` named `live_check_records`; `check-live-checks-feed` ("no other src file names the table") and `check-scope-claims` went red. The 2026-12-19 HANDOFF entry for the finish table records the identical mistake. Caught by the sweep before any push; the comment now says "the live-check record".
- **The sweep itself left debris, all removed before the commit:** harness runs that timed out under parallel load were killed without their children (`timeout` kills the shell, not the node grandchildren), leaving `src/.mutant-tree-*` directories (which turned `check-odds-history-units` red), a mutated `scripts/watch-odds-daily-vs-vendor.mjs`, two overwritten `outbox/v2-gio-*-latest.json` files and nine untracked `outbox/` artifacts. Each was restored from `HEAD` or deleted after its diff was read; `git status` before the commit listed only the commit's own files.
- **Gate sweep, three passes** (every `node scripts/…` command in `deploy.yml` and `guards.yml`: 297 bare lines and 93 inline `run:` lines, chained steps run as written; steps that are curl, wrangler or gh, and the other workflows, were not run):
  1. 209 run one at a time: three non-zero. `check-live-checks-feed` and `check-scope-claims` were this change (above, fixed). `check-empty-catches` was my extraction cutting a continued command short; the real command, re-run, exits 0 and "bare holds at the baseline of 112".
  2. 88 run eight at a time with a 150 s limit: nine non-zero and one killed. `mutate-scope-claims`, `mutate-identity-route-join`, `mutate-odds-backfill-sport-filter` exit 0 when re-run alone. `mutate-odds-matcher` was red only because `check-odds-history-units` read the mutant trees my killed runs had left; green after the cleanup. Five hit the 150 s limit and `mutate-cbbd-proxy` I killed. All seven re-run one at a time with no limit exit 0: `mutate-cfbd-board` 99 of 99, `mutate-empty-catches`, `mutate-odds-matcher`, `mutate-odds-join-probe`, `mutate-odds-daily-vs-vendor --with-run`, `mutate-cbb-sinks` (81 mutations, 73 caught and 8 proven equivalent) and `mutate-cbbd-proxy` 433 of 433 (987 s). `check-cbbd-proxy` (it reads `deploy.yml`) 532 of 532.
  3. 93 inline: three non-zero, all because they need `RELAY_SHARED_SECRET` (`check-archive-date-keying`, `check-queue-partition --live`, `check-sport-canonicaliser --live`). They cannot run in this container; `guards.yml` runs them on the push. Their self-test halves pass here.
- **The client's pre-push guard blocked the push (2026-12-20, after the owner's "Yes").** It reads this checkout and counts `|| ''` sites: 58 against a baseline of 56. The two extra sites are in `scripts/probe-afl-schema-peek.mjs` line 31 and `scripts/probe-afl-under-the-radar.mjs` line 62, added by `fc6132fcc` (another commit; not mine). The relay's own `guards.yml` runs the same ratchet, so it was already red on `origin/main`. Tested before fixing: `?? ''` is flagged too (4 against a baseline of 2), and dropping the collapse exits 0. Owner choice: fix the two lines (`400a91d32`, scripts only, an absent content-type is now recorded as null in each probe's output blob; nothing branches on it) rather than bypass the hook.

## Not verified (each with its unblock, Rule 74)

| what | blocked by | verify when unblocked |
|---|---|---|
| the SCORE WINDOW paragraph makes a real model write the running total | nothing deployed; needs a live NBA game whose draft misstates a quarter score | after a green deploy, `GET /quality/live-checks?sport=NBA` rows whose `first_hits` carry `quarter-claim-mismatch`: `outcome` `retried-accepted` is the paragraph working, `refused` is it failing |
| the false-positive rate | only 11 stored rows; the prompt record is one day old | the same route over a week: every row with `quarter-claim-mismatch` read against ESPN's linescores |
| NHL and other period-based claims ("through two periods") | `parsePromptContext` reads `Q1-Qn` only; the NHL prompt carries `P1-Pn` | an owner call that the NHL case is wanted, then the same four-part work (parse, judge, controls, mutants) |
| the record rule in production | the push and the deploy (the two rulings are given, 2026-12-21) | see "Option 1 built": the `final_recap_check_records` read after a green deploy |

## Owner decisions this leaves

1. Push (each push needs its own yes): the relay (a `src/**` change, so it triggers a Worker deploy of about 38 minutes), then the lab record. The client's `CONTRACTS.md` copy was pushed 2026-12-20 and has no new change here. Done 2026-12-21: the two rulings on final recaps ("A9#1 no. A9#2 new table", "Option 1").
2. Whether a quarter-score mismatch needs a column of its own on the live-check record (today a name inside `first_hits`/`final_hits`; my recommendation: no column, count the name with `LIKE` over the JSON). "New table" did not answer it.
3. Whether soccer, `nhl-final` and `game-complete` finals are wanted under the record rule (their prompts carry no `Game data:` line or a status that is not `Final`, so they abstain).
