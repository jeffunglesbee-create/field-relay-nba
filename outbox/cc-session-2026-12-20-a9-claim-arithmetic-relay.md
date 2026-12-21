# Session 2026-12-20 — ask A9, quarter and record arithmetic (relay): BUILT LOCALLY, push held. The quarter rule is wired; the record rule is built and proven but STAGED.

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

**Rule 2, STAGED (Rule 63/74).** `recordClaimHits(text, ctx)` reads "improved/fell/dropped/moved to W-L" against the records in the FINAL prompt's context (P5: at final the context holds the post-game record, so the claimed record must equal it, not equal it plus the result). A series, last-N or streak sentence is another window and is not read. It is called by the check and by nothing in the write path (the check asserts both facts).

## Why the record rule is not wired (two owner rulings)

1. A refused write leaves the previous brief for that key served (A1's own design). A1's option-2 ruling ("the last accepted brief stays served with its 'as of'") was made for live briefs. A refused FINAL recap would leave the live brief served as the game's brief, which may say the game is still in progress; whether that is acceptable is the owner's call, not mine.
2. The live-check record is the live-brief table. Writing final-recap decisions into it changes task 3's series and the `GET /quality/live-checks` contract; a new table is a schema change.

**Unblock (Rule 74):** the owner rules on both. **Verify when unblocked:** replay the stored Pacers and Warriors recap prompt through `runQualityChain` with a scripted proxy: the draft ("fell to 14-13", "improved to 12-15") must take the A1 retry and a repeat must be refused, in a new row of `scripts/check-claim-arithmetic-a9.mjs`, with its mutants added to the harness.

## Rulings, 2026-12-21 (the owner: "A9#1 no. A9#2 new table")

Read as the answers to the two rulings above, in the order they were put (the reading is mine; the owner can correct it):

1. **A refused final recap leaving the live brief served as the game's brief is not acceptable.** A1's refuse-and-leave design is therefore not applied to a final recap. The ruling does not say what is done instead.
2. **The decision about a final recap is recorded in a new table**, not in `live_check_records`: task 3's series and the `GET /quality/live-checks` contract do not change; the new table is a schema change on ARCHIVE_DB (every runtime CREATE TABLE in this repo is there; `src/live-refusal.js` is the pattern).

**Not ruled, so not built (asked of the owner 2026-12-21):** what a final recap does when `recordClaimHits` fires, namely whether it takes the one retry, and what is written if the retry repeats the hit (the draft, the candidate, or neither). **Also still open:** whether a quarter mismatch needs a column of its own; "new table" is not an answer to that and I have not taken it as one. The record rule stays outside the write path until the first is ruled.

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
| the record rule in production | the two rulings above | see "Why the record rule is not wired" |

## Owner decisions this leaves

1. Push: the client `CONTRACTS.md` copy first, then the relay (a `src/**` change, so it triggers a Worker deploy), then the lab status commit.
2. The two rulings on final recaps, which release the record rule.
3. Whether a quarter-score mismatch should also be recorded in a column of its own on the live-check record (today it is a name inside `first_hits`/`final_hits`; this is the same D1-column question already open for table hits).
