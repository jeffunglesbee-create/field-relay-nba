# Session 2026-12-19: ask A1, a live brief that still fails after one retry is not stored (relay)

**Covering CC-CMD (found by content, BUILD-ON-A):** field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, ask A1 and findings F1, F3 and F9. No new CC-CMD was filed. Its A1 text, the rulings (A1 option 2, 2026-12-17: the last accepted brief stays served with its "as of", so A5 comes first) and the holds were read before building; nothing here undoes or works around one.
**Owner order:** "Build A1 locally" (2026-12-19). Read as: build and commit locally and hold the push. A push needs its own yes.
**HEAD progression:** starts at `e02ee67`; `origin/main` was `9a739c6` when this was written (three docs and outbox commits by other sessions, no `src/**`). The commit is local.
**Status:** BUILT, PUSHED (`108b728db`, 2026-12-19 15:57Z, on the owner's "Yes") AND DEPLOYED (run 50507955995 `success` 16:38Z, Worker version `b4b1aa74`), after being built locally under "Build A1 locally". First production read below: 16 checks, 1 refusal, and it reads as a false positive.

## What changed

| file | change |
|---|---|
| `src/journalism-quality.js` | NEW exports `finalityEvidence`, `liveBriefHits`, `liveRetryPrompt` (pure). `runQualityChain` gets a last layer, A1, before the score: opt-in (`opts.refuseLive === true`) and only where `game.finalizedAt === null`; on a hit it makes ONE retry naming the verdict and the words that caused it, judges the retry again, and either takes it (`layers_fired` gets `A1`) or reports `live_check.refused`. The return object carries `live_check` only when the layer ran. |
| `src/live-refusal.js` | NEW. Insert-only table `live_check_records` on `ARCHIVE_DB` (created `IF NOT EXISTS`, like `figure_window_records`), one row per check, texts kept only on a hit. No route reads it. |
| `src/index.js` | The game-brief consumer passes `refuseLive: true` and `liveClean: stripMarkdown`, records the check in its own try/catch (a failure leaves a 7-day KV diagnostic `journalism:last-live-check-error`), and on `live_check.refused` acks the message and `continue`s before the KV put and the briefs upsert. |
| `scripts/check-live-refusal-a1.mjs` | NEW. 86 assertions (below). |
| `scripts/mutate-live-refusal-a1.mjs` | NEW. 70 mutants over four files; each anchor asserted unique and applied. |
| `scripts/live-brief-served-read.mjs` | NEW. The done condition (iii) as a read-only command. |
| `scripts/fixtures/live-refusal-a1-rows.json` | NEW. Eight verbatim stored `game_live` rows and the sizing counts. |
| `.github/workflows/deploy.yml` | NEW step "a live brief that still fails after one retry is not stored" (check, then mutations). |

No scoring era: SCALE and `scoreProse` are untouched, and the score is computed on the text that is returned (the retry's text when A1 takes it, the draft's when it refuses, and nothing is stored in that case).

## The rule, exactly

A LIVE game is one the job says is not over: `gameFromBriefJob` sets `finalizedAt: null` from `job.isFinal === false`, which is ESPN's own completed flag at the enqueue site. A finished game (`true`) and a job that sent no flag (the key is omitted) are not touched. A **hit** is `finalityAgreement(text, false).verdict` of `calls-a-live-game-final` or `contradicts-itself`, or `hasCliche(text)` naming a banned phrase, judged on the text that would be stored (`stripMarkdown` is applied first, so an echoed prompt header is not a hit). No new lexicon and no score threshold. A hit gets one retry; if the retried text still has a hit, or the retry returns nothing usable (under 31 characters), the write is skipped.

A1 does not spend `maxRetries` (the earlier layers may have used all seven; the check runs this case) and its retry text is not re-read by the layers above it. That is how every layer's retry already works (finding F3), and it means an A1 retry can introduce what 2b to 2g would have caught.

## What a refusal leaves, and what it does not

Read from the source (`src/index.js`, the consumer), and executed with stubs by the check: the message is acked, not retried, and both writes are skipped, so the previous KV entry and the previous `briefs` row stay as they are. The `briefs.updated_at` trigger moves only when `brief_text` changes (the A5 premise), so the old row keeps its old time and A5's label reads it. The next cron cycle enqueues the game again, and because the refused attempt never wrote its `gameHash` to KV, that hash is not skipped as unchanged: a refused game is regenerated each tick until its state changes or its text passes. That costs, per tick, the same generation any changed game costs plus at most one A1 call.

**Not carried over, read and not changed:** the KV entry `brief:game:<id>` expires 3600 s after the last ACCEPTED write (`expirationTtl: 3600`, unchanged). The client's `/journalism/game/<id>` therefore returns `{"brief":null}` an hour after the last accepted brief of a game that keeps being refused, while the `briefs` row stays (served by `/context/date` and `/archive/query`, which is where the lab and field-tonight read the label). I did not extend the TTL: that would keep a stale brief alive on the route that carries no label. Whether the client shows anything at that point is not read.

## Premises, each tried (Rule 100)

| premise | command | result |
|---|---|---|
| P1 `game_live` rows are exactly the jobs with `isFinal === false` | read `gameBriefTypeForFinality` (`src/index.js`) | true -> `game_recap`, false -> `game_live`, unknown -> `game_recap`. Holds by the source. |
| P2 a skipped write leaves the old text served | the dedup path already does `msg.ack(); continue;` before both writes; the check cuts the A1 block out of the real source and runs it with stubs | refusal: 1 ack, the code below the block is not reached, 0 writes. NOT run against production. |
| P3 the hit rate (done condition (i)) | `GET /archive/query?brief_type=game_live&limit=50&offset=N`, 94 pages, every row run through the real `finalityAgreement` and `hasCliche` | below |
| P4 the detector is right on live prose | read the six rows written since the A0 deploy that it flags | **Not shown, and partly refuted by reading.** Below. |
| P5 the instrument P2 names (`rescore-quality-6b.yml`) is usable | read its latest manifest, `outbox/rescore-quality-6b-20261214T233718Z.json` | `error: HTTP 500 ... D1 DB exceeded its CPU time limit`; no rows. Not dispatched. The same rows came from `/archive/query`, which needs no dispatch. |

## Done condition (i): the count, with N beside it (Rule 91)

Read 2026-12-19 at 13:23Z through `GET /archive/query` (HTTP 200 on all 94 pages): **4,672 of 4,672 stored `game_live` rows** (`total` 4,672, 4,672 distinct ids, 0 empty), each judged by HEAD's functions (the A2 lexicon included).

| verdict on the stored text (judged as a live game) | rows |
|---|---|
| `calls-a-live-game-final` | 1,386 |
| `contradicts-itself` | 18 |
| `no-clear-reading` | 2,621 |
| `agrees` | 647 |
| banned phrase (any verdict) | 223 |
| **any hit** (final, contradicts, or banned) | **1,489 (31.9%)** |

Source of the 1,489: cron 1,488, kv_sweep 1. By the month of the row's last write the rate falls: 2026-08 50.5% (392 rows), 09 35.8% (1,170), 10 28.8% (1,139), 11 34.3% (1,226), 12 16.5% (733). Since the A0 deploy (rows with `COALESCE(updated_at, created_at) >= 2026-12-18 00:16:50`): **110 rows, 6 hits (5.5%)**: 4 final-calling, 1 self-contradicting, 1 banned phrase. These are the LAST write per game, so they are a stock of served rows, not a per-cycle rate, and the drop from 30% to 5.5% is not explained (a different slate mix is one candidate; none was tested). The count of rows the refusal would REFUSE, which needs the retry to fail too, cannot be measured here: it needs the model.

**P4, the six rows since the deploy, read by me (a reading, not a measurement):**

| id | verdict | what the text says | my reading |
|---|---|---|---|
| `game_live_nhl_401892957` | calls final | "a 5-4 victory over Seattle", written 03:10Z | plausible true hit: the game had ended by the clock; the job's flag was still false (a race between the flag and the text) |
| `game_live_serie a_401874996` | calls final | "Inter Milan's 5-1 rout at Lecce this season" | looks like a FALSE positive: an earlier result of the season |
| `game_live_nhl_401892946` | calls final | "lead St. Louis past Boston 5-3 in the third period" | looks like a FALSE positive: a live score |
| `game_live_cfb_401874298` | calls final | "Miami finished this season with a 7-0 home record" | looks like a FALSE positive: a season record |
| `game_live_epl_401879203` | contradicts | "complicating a 1-1 draw ... at halftime" | ambiguous |
| `game_live_nhl_401891810` | banned phrase "to overcome" | a final-sounding brief ("defeating the Senators 3-1") the lexicon does not read as final | a true banned-phrase hit |

So the refusal inherits the lexicon's reading of season and record language. If the model's retry restates that language, the brief is refused and the previous one stays served with its label; the retry prompt does tell the model to name earlier games only as earlier games. The three false-looking rows are in the fixture, listed as read-not-asserted: the check treats them like any hit and does not claim the detector is right about them. **Owner decision, not mine:** ship as built and read `live_check_records` after one live evening, or narrow the lexicon first (a change to `finalityAgreement` moves scores and needs a scoring era, so it is its own ask under A2).

## Baseline for done condition (iii), read before any A1 code runs

`NODE_USE_ENV_PROXY=1 node scripts/live-brief-served-read.mjs --sports bundesliga,seriea,laliga,epl,eflchamp,eflone,efltwo,ligue1` at 2026-12-19T14:36:15Z against the deployed relay (which does not have A1): `checked 6 live game(s) in 8 sport(s): 6 with a served brief, 0 without; 0 call the game final, 0 contradict themselves, 0 hold a banned phrase`, RESULT PASS. Six games in two hours of a Saturday is a baseline for soccer and not the done condition, which names a live NBA evening.

## What the checks do and do not show

`scripts/check-live-refusal-a1.mjs`, 86 assertions: the hit set on verbatim stored rows (the 5-4 victory row, the halftime contradiction, the banned-phrase row, a row that agrees, a row with no finality wording) and labelled controls; the evidence the retry prompt quotes agrees with `finalityAgreement`'s reading on every stored row held and on five labelled sentences; the retry prompt; eleven scenarios through the REAL `runQualityChain` with a scripted proxy that records every call (clean draft, one retry that fixes it, a retry that still fails, a contradiction, a banned phrase that layer 2h's own retry leaves in (F3, executed), an unusable retry, five controls that must not change, the retry budget, `liveClean`, the score); the recorder against a recording D1; the consumer's A1 block executed; the served-read judge on nine stub boards. **Red on the pre-A1 source** (the check cannot import the new functions). `scripts/mutate-live-refusal-a1.mjs`: **70 of 70 caught**, controls clean, no file left behind.

**Covers (Rule 91): eight verbatim stored rows (three read-not-asserted) of 4,672; the consumer's A1 block, not the whole consumer; the model's behaviour on the retry prompt is NOT shown (the proxy is scripted).** The consumer's call to the chain, its import and the block's position before both writes are asserted from the source text, which proves they are there and not that the queue runs them.

## Not verified, with unblock criteria (Rule 74)

1. **Production behaviour of A1: PARTLY READ** (the section "Production read" below, 16 checks). One live NBA evening is still unread. It was blocked by the push and the deploy; both are done, and `live_check_records` has rows. Verify, read-only, on `field-archive`: `SELECT outcome, COUNT(*) FROM live_check_records WHERE date = '<day>' GROUP BY outcome;` (clean, retried-accepted, refused: the denominator is the sum), and for the refused rows `SELECT brief_id, first_hits, final_hits, draft_text, candidate_text FROM live_check_records WHERE outcome = 'refused';`.
2. **Done condition (iii).** Blocked by: the deploy and a live NBA evening. Verify: `NODE_USE_ENV_PROXY=1 node scripts/live-brief-served-read.mjs --sports nba --json <file>`; RESULT PASS with `checked N` and N at least 1, the per-game list is the artifact. NOT JUDGED (exit 2) is not a pass.
3. **The refused game's label on the page.** A5 shows "as of" on a brief older than the next cron tick; that a refused game then shows the old brief with its label is read from the source (P2) and not seen on the deployed field-tonight page.
4. **The false-positive rate of the detector on live prose.** Blocked by: the owner's call above and data from item 1.

## Open for the owner

(1) The push of this commit and of the lab record (A1 status). (2) The detector decision above. (3) The new table `live_check_records` is an addition to the ask (the ask does not name a record): it exists because a refusal leaves no trace in `briefs`, so without it a rate cannot be read; it keeps the drafts on a hit, never overwrites, and no route serves it. Drop it by removing the recorder call and the module; the refusal does not depend on it.

## Run notes

The local sweep of every command in `deploy.yml`'s job was run twice. The first run's timeout killed `mutate-cbbd-proxy.mjs`'s shell and left the node process running, which kept writing `src/.mutant-tree-*` copies while later steps ran; it and 434 leftover directories (all created by that run, all gitignored) were removed, and the second run killed whole process groups. Two real failures of mine were found by the sweep and fixed: `check-script-created-tables.mjs` read a `CREATE TABLE` pattern in my check as a script creating the table, and `mutate-finality-lexicon-a2.mjs` found its mask anchor twice because my evidence function repeated the A2 expression verbatim (the same read showed the evidence took its hedged words from the unmasked text; now fixed and asserted).

## Production read, 2026-12-19 (after the deploy)

Read-only, from `field-archive` and the served routes. The deploy run was 50507955995 (`success`, 16:38Z); the table did not exist at 16:40Z (`sqlite_master`) and had rows by 16:49Z, because it is created by the first game-brief job that carries a check.

| cycle | checks | clean | retried-accepted | refused |
|---|---|---|---|---|
| 16:46Z | 13 | 12 | 0 | 1 |
| 17:01Z | 3 | 3 | 0 | 0 |
| total | 16 | 15 | 0 | 1 |

Coverage (Rule 91): 16 checks over two cycles, soccer only (an NBA game was not live), so this is not a rate and not the NBA done condition.

**The one refusal, read in full.** `game_live_efl league two_401881207`, Tranmere v Swindon, the 89th minute, 1-1. The draft: "Fourth-place Tranmere holds a 1-1 draw against 22nd-place Swindon ... in the 89th minute." `finalityEvidence` on it returns `final: ["1-1 draw"]` and nothing else, verdict `calls-a-live-game-final`. The retry (the model answered the prompt that says the game is in progress): "Fourth-place Tranmere currently holds a 1-1 draw ... in the 89th minute", evidence `final: ["1-1 draw"]`, `hedged: ["currently"]`, verdict `contradicts-itself`, so refused. By my reading both texts are correct live prose and the lexicon read "draw" as a finished game. That is a false positive, observed once in production.

**What it cost.** The previous accepted brief stayed served: "Swindon leads 1-0 at the 59th minute following A. Munda's 46th-minute goal", 1,989 s old at 16:50Z, while the game stood 1-1 at the 89th. That is the option 2 the owner ruled working as designed, and it serves a wrong score for the time it holds. At 17:06Z the game is final and the served text is a correct recap ("Swindon held 4th-place Tranmere to a 1-1 draw ...", 247 s old).

**How far the word reaches (measured on the 4,672 stored rows, the stock from the sizing, judged with HEAD's functions).** "draw" is the only final evidence on 63 of the 1,386 final-calling rows (4.5%); 134 rows carry it among their evidence. The larger evidence phrases: "fell to" 420, "victory over" 318, "finished" 199, "defeated" 189, "2-1 victory" 65 (phrases counted; a row can carry several; `finalityEvidence` lists at most four per row). So narrowing "draw" alone would clear a small part, and the other phrases are the ones the six post-deploy rows showed misfiring ("this season", an earlier game, a live score in a period).

**Served read.** `scripts/live-brief-served-read.mjs`: 16:40Z, 10 sports, 28 live games, 28 with a served brief, 0 call the game final, 0 contradict, 0 banned, PASS; 17:06Z, 11 sports, 2 live games, 2 served, 0, PASS. Most of the 16:40Z briefs were written before the deploy, so the first is a baseline, and neither reading includes an NBA game.

**Owner decision, now with a production instance.** The detector refused a correct brief and left a wrong score served for the game's last half hour. Options: (a) leave it and read the NBA evening; (b) narrow the final reading for in-play markers ("Nth minute", "currently", "at halftime", "in the Nth period"), as its own commit and scoring era under A2 (a `finalityAgreement` change moves the stored score); (c) keep recording and stop refusing (the call site's `refuseLive` flag), a one-line change that needs its own deploy. Each is a build, a push and a deploy, each needing the owner's yes; none is started.

## A defect in the served-brief read, found by reading it live (2026-12-19 17:12Z) and fixed

`scripts/live-brief-served-read.mjs` reported an NHL game two minutes in as `NO SERVED BRIEF`, and the run as FAIL. The premise "the brief is missing" was not tested before it was believed (Rule 100). One command refuted it: `GET /v2/games?sport=nhl` returns `id: "nhl:2026020567"` and `nhleGameId` and no `espnEventId` on 9 of 9 games, while briefs are keyed by the ESPN event id. The reader stripped only an `espn:` prefix, so it asked for a brief under `nhl:2026020567`. By sport on the live board at 17:20Z: NBA 4 of 4 games carry an ESPN id, CFB 5 of 5, EPL 5 of 5, NHL 0 of 9. The NBA evening that done condition (iii) names was never affected; any NHL read was.

**Fix.** `eventIdOf(g)` returns the ESPN event id from `espnEventId` or `espn:<digits>` and null otherwise; a live game with no key is listed as `NOT MAPPED`, counted as `not mappable to a brief key (not judged)`, never as a game without a brief. A run with any unmappable game cannot be PASS: it is NOT JUDGED (exit 2), and a FAIL among the games that could be read still wins. Rule 91: the unmappable count is on the printed line.

**Checks.** `scripts/check-live-refusal-a1.mjs` 91 assertions (five new: an unmappable game beside a clean one, beside a final-calling one, alone, and the id mapping both ways), red on the old reader (`eventIdOf is not a function`). `scripts/mutate-live-refusal-a1.mjs` 75 of 75 caught (five new mutants: unmappable counted as a missing brief, unmappable not stopping a PASS, unmappable outranking a FAIL, any board id taken as a key, the entry's ESPN id ignored). One existing mutant's anchor moved with the new lines and was updated; the harness stopped on it, as it should.

**Not shown.** The brief for an NHL game still cannot be read by this command: that needs the NHL game's ESPN twin (`src/gio-identity.js` resolves it from the archive). Until a mapping is added, NHL games print as not mappable. At 17:19Z the NHL game's check at 17:16Z was recorded clean, so a brief was written under its ESPN id.

