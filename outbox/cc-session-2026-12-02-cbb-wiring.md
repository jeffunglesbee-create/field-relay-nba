# CC session 2026-12-02: college basketball on the relay (the CBBD proxy and the cbb board)

**Task** (the owner's handoff, "Step 1 - field-relay-nba"): wire the GitHub secret `CBBD_API_KEY` into `deploy.yml`; add a `/cbbd/*` proxy "mirroring `/bdl`" with a 503 when the key is missing and "appropriate" caching;
add `cbb` to `V2_LEAGUES` (ESPN `mens-college-basketball/scoreboard?limit=50`), forwarding `curatedRank` and labelling periods `H1`/`H2`/`OT`; regenerate route provenance; verify live. Step 2 (the client) is a separate ask.
**Branch:** main. **Identity:** `Claude <noreply@anthropic.com>` (a Stop hook's instruction; `CLAUDE.md` says `FIELD CI <claude@field.dev>`: still the owner's to settle, raised 2026-11-26).
**Standing instruction applied this session (the owner, mid-session):** "if something can't succeed from the sandbox, put it on a runner and finish it". Every row of the next table, and the post-deploy proof, ran on a GitHub runner.

## Premises tried to refute first (Rule 100), and what answered

The sandbox reaches neither ESPN (HTTP 000), `api.collegebasketballdata.com` (agent-proxy 403), nor the relay's `workers.dev` host, and the key exists only as a GitHub secret. So the measurements are a runner's:
`scripts/cbb-source-probe.mjs` via `.github/workflows/cbb-source-probe.yml`, run three times (`outbox/cbb-source-probe-20261202T035424Z.json`, `...T035855Z.json`, `...T040022Z.json`; log `outbox/cbb-source-probe-latest.txt`).

| Premise in the ask or in my design | One command that tried to refute it | Answer (2026-12-02) | Consequence |
|---|---|---|---|
| The secret is named `CBBD_API_KEY` and is set | the runner reads `secrets.CBBD_API_KEY` into an env var and prints presence, surrounding whitespace, printable-ASCII (never the value) | present, no whitespace, printable ASCII | safe to list in the wrangler-action step. The action's own source (read): an unset or empty listed name THROWS before any secret is uploaded and before `wrangler deploy` runs, and the deploy gate can still read "live" off the old bundle |
| "Mirror `/bdl`; cache appropriately" | read `src/cache-helpers.js` and `wrangler.toml` | `/bdl` caches through `relayFetch` = `caches.default`, which does not hit on this Worker (no custom domain, `*.workers.dev` only; confirmed live 2026-07-08 by an earlier session, NOT re-measured today), and an upstream fetch with `Authorization` is not edge-cached either | the cache is KV (binding `KALI_CACHE`); a hit says `X-FIELD-Proxy: relay-cbbd-kv`; KV's 60 s TTL floor makes `/scoreboard` 60 s |
| The CBBD allowance is tight (docs: a free key is 1,000 calls a month) | `/info`, which consumes no calls | **Tier 3, 75,000 calls a month, one pool shared with CFBD** (`sharedPool: true`, `products: [cfb, cbb]`), reset `2027-01-01T00:00:00Z`, 0 used before the probe | not tight, but the route is public: paths and parameters are an allow-list, `season` the only parameter |
| `/scoreboard` exists and works | one call, `/info` balance read before and after | exists, needs the vendor's Tier 1, answers 200 (152 games, 98 KB); consumed **0** calls on all five reads across the three runs | outside the quota bound as a measurement, not a guarantee: written as such |
| `/teams`, `/conferences`, `/ratings/adjusted` are real paths | one call each | 200; 1,546 rows (1.3 MB, unfiltered), 34 rows, 365 rows (`season=2027`); each consumed exactly 1 call; `X-CallLimit-Remaining` is an integer. **Only `/ratings/adjusted?season=2027` was read with a season: `/teams` was read WITHOUT one** (a round-2 review caught my "season=2027 of each") | whether the vendor accepts `season` on `/teams`, and what it costs, is unmeasured until `cbb-live-verify.yml` reads `/cbbd/teams?season=<this year>` and the 1949 edge of both |
| ESPN `?limit=50` returns the slate | the board four ways (bare, `limit=50`, `groups=50`, `groups=50&limit=400`) on seven ET days, as event-id sets | **no**: the bare board holds 11 of 66 (12-01), 1 of 76 (11-28), 2 of 50 (11-29); `limit=50` returns exactly the bare counts; `groups=50` and `groups=50&limit=400` return the same counts on all seven days; the bare board is always a subset. There is **no independent count of Division I games**: "the slate" is what ESPN's group lists | `V2_LEAGUES.cbb.espnQuery = 'groups=50&limit=400'`. The ask's literal would have served 1 game of 76 on a Saturday |
| `curatedRank` is on each competitor, 99 = unranked | counted on the fullest board | all 704 competitors over seven boards carry it (every one from a live, final or canceled event: no scheduled event was ever on a board); on the fullest board 151 of 152 are 99 | forwarded raw, as the football adapter does; null if absent (asserted, key present) |
| `status.period` is 1, 2 for halves and 3+ for overtime | period x linescore length per status name, all seven days | finals ended in period 2 (319 games), 3 (17), 4 (2), 5 (1); halftime 1 (2); in progress 2 (10) | `H1`, `H2`, `OT`, `OT2`, `OT3` |
| Halftime and in-progress are `type.state` `in` | status x state over every board, read at 22:58 ET with games live | `STATUS_IN_PROGRESS` in (10), `STATUS_HALFTIME` in (2), `STATUS_FINAL` post (339), `STATUS_CANCELED` post (1). **`STATUS_END_PERIOD`: seen once in the first run, no raw event kept: UNVERIFIED. No `STATUS_SCHEDULED` event was on any board (each day was read after it ended), so `'pre'` and `'NS'` for a game not yet started are asserted over synthetic events only** | the adapter's `type.state === 'in'` is right for the two seen |
| The league label | `leagues[0].abbreviation` | `NCAAM` | the adapter's WNBA default would have mislabelled every cbb game |
| (mine) a handler in `src/cbbd.js` appears in the provenance manifest | run `scripts/build-route-provenance.mjs` and read it | **no**: `bodyOf()` resolves a `return handleX(` delegation only against functions in `index.js`; the first version's `/cbbd/` was silently dropped (`X-FIELD-Source: unmapped`) | the route block calls `cbbdUrl()` (the generator reads callees ending in `Url` for the host) then `cbbdServe()`: `"/cbbd/": upstream, api.collegebasketballdata.com` |
| (mine) "BSD is not read for cbb" | read `handleV2Games`' BSD live block (I had grepped it) | **false**: the block asks BSD for its live events, uncached, once per request, on every ESPN sport when `BSD_API_TOKEN` is set | the block now skips `cbb`; asserted with the token set |
| (mine) an in-route 405 for non-GET | the real-worker check | unreachable: the worker's own gate answers 405 before any route | removed; R7 asserts the gate |

## Two adversarial reviews, and what they found (Workflow `wf_35d34e01-dc3`, round 1; round 2 below)

Round 1 ran four lenses (adapter, proxy, conventions, tests), each in its own worktree over the real worker with stubs. Its verification stage (two skeptics per finding) did **not** run: my own `cd` into the
scratchpad moved the session's primary directory out of the git repo and worktree creation failed for every skeptic (42 agents errored). Every finding below was therefore verified by me, by its reproduction.

| Finding | Disposition |
|---|---|
| a cbb request calls BSD whenever the token is set (3 lenses) | **fixed** (gate), claims corrected in three places |
| AFL, the third sport on the adapter, was never asserted; `isCbb` could be widened onto it with every gate green | **fixed**: an AFL board and four mutants |
| no single-flight: 200 overlapping cold requests make 200 vendor calls, so "12,431 whatever the traffic" was false (3 lenses) | **not fixable in a Worker without a rate limit**; the claim is corrected everywhere, the behavior pinned by check Q3 as a documented limit, and the mitigation is an owner decision (below) |
| `relayFetchKV`: a failed `kv.put`, a rejecting `kv.get` or a mid-body failure is a platform 500 with no CORS, the paid answer lost; `err.message` echoed | **fixed**: the serve path is `src/cbbd.js`'s own; read failure = 503 with the vendor not asked, write failure = answer served and marked, nothing echoed |
| a vendor non-2xx was never remembered, so a refused URL cost a call a request | **fixed**: remembered 60 s |
| the bound moves with the clock (12,431 to 12,586 on 2027-01-01) | **fixed**: documented, asserted |
| the probe's `redact()` missed a trimmed/whitespace secret, JSON-escaped and URL-encoded spellings, a truncated key; a throwing fetch crashed it | **fixed**, 23 mutants; the real key has none of those properties (checked on the runner), so nothing leaked in the three runs |
| `deploy.yml`'s absence-collapse ratchet was red (57 > 56) from the probe script: MINE; red on three pushes (guards 1106 to 1108) | **fixed** |
| the wrangler-action claim in my first commit message and check W3 was wrong | **fixed** from the action's source |
| KV-served answers carried no data age | **fixed**: `X-FIELD-Data-Written-At` / `-Age-Seconds` from KV metadata |
| the key-leak assertions could not fail for the CRLF key, R5, R9, R10 or the log lines; survivors: miss-response CORS, key charset, the timeout value, `ratings?team=`, the board's other fields | **fixed**; the harness grew from 63 to 110 mutants |
| the seed-manifest question quoted full-slate volumes but the LEAGUES walkers read ESPN's featured board | **fixed**: the warning is in the question |
| no session doc, STAGED markers, or HANDOFF entry | **this file**, `// STAGED` in `src/cbbd.js`, the HANDOFF entry |
| the manifest labels `/cbbd/` `upstream` with no store (the generator reads only the route's own body, and `KALI_CACHE` is not a binding it names) | **observed, not acted on** (Rule 69): host and kind are right, the storage is not declared |

Round 2 (Workflow `wf_5ae3dbdb-729`: the claims lens that never ran; a fresh review of the rewritten serve path; one of the runner scripts and workflows; a completeness critic). 23 findings, each reproduced by its author and again by me; none was dismissed:

| Finding | Disposition |
|---|---|
| a vendor 304 throws out of `cbbdServe` (a `Response` with a body and a null-body status); any 3xx is written to the memory and never read; a redirect leaves the allow-list, and its body would be cached as the vendor's | **fixed**: `redirect: 'manual'`, a 3xx is a 502 `cbbd-redirect`, remembered; 204/205 are non-JSON; 7 statuses asserted |
| the cache key (the whole URL, query included) was never exercised: a mutant keyed without the query passed; nor was "a stored answer beats a remembered failure" | **fixed**: three URLs of one path through one KV, both orders, memory values at both ends of the range; the harness grew from 110 to 196 mutants |
| a network failure, a body failure and a refusal shorter than the TTL were asked about on every request: "12,431 whatever the traffic" and "a call a minute at most" could not both hold (43,909 calls on one URL in a simulated month) | **fixed and the claim narrowed**: refusals are remembered by what they mean (400/404/410/422 the route TTL; 401/403 300 s; 429 600 s; the rest 60 s); a short-lived refusal is up to once a minute; **whether the vendor meters a non-2xx is unmeasured** (all 17 responses were 200) |
| a cache hit said `max-age=<the whole TTL>` however old its data was | **fixed**: the life left, never negative; an unknown age is `max-age=0`; a stamp is parsed and re-written, never echoed |
| the probe's "everything passes through `redact()`, proven by `--self-test`" was false: no assertion reached `line()`, the artifact write, the header redaction or the catch (8 mutants survived) | **fixed**: `scripts/check-cbb-sinks.mjs` runs the probe and the verifier AS CHILD PROCESSES against a hostile stub; it found two real holes on its first run (a JSON-escaped key in a value is escaped a second time on serialization, and the verifier's leak search read headers as JSON and skipped the status text) |
| the probe's FATAL guard ran after the write, for the plain spelling only, and the commit step is `always()`: a flagged file was committed | **fixed**: the scan comes first, every spelling, and a flagged artifact is never written |
| the probe exited 0 when it measured nothing; a null `/scoreboard` row lost the measurement after the calls were spent; the day list duplicated and skipped an ET day across DST | **fixed**, with a COVERAGE line (Rule 91) |
| the verifier compared counts, not event IDs; its verdict flag and exit code had never failed on purpose; `judge()` threw on a null row | **fixed**: IDs, the date, a day-can-discriminate check (not proven is a failure), every breakage makes `ok` false, floors on both sides; 41 to 103 assertions, 31 to 55 mutants |
| both workflows' "Commit the artifact" step passed green with the artifact LOST when the rebase conflicted (`is-ancestor` is true for HEAD == origin's tip), and committed nothing when no JSON was tracked yet (an unmatched glob aborts `git add`) | **fixed in the two**: my first patch was an inline loop, and three repo ratchets refused it (the pre-deploy sweep on the final HEAD found all three red: `check-git-state-swallow`, `check-abort-form-loop`, `check-push-lands.py`); the steps now call the repo's one loop, `scripts/probe-commit-retry.sh` (I had not found it: Rule 62), with their own paths, author and a concurrency group. `scripts/check-cbb-commit-step.mjs` runs the step against a bare origin (18 assertions, 24 mutants). **Not fixed in 14 other workflows with the same shape: `docs/CC-CMD-2026-12-02-ancestor-guard-false-green-on-conflict.md`** |
| the claims: "season=2027 of each path" (it was `/ratings` only), "whole slate", "Division I", "15 to 76 games a day" (Thanksgiving week), finals "period 2 or 3" (also 4 and 5), `curatedRank` "on every competitor" (none was scheduled), "Q3 pins 200" (it pins 20), "9 of 10" (no artifact), the `/bdl` cache premise "refuted by measurement" (inherited from 2026-07-08, not measured), an "equivalent mutant" that was killable, "four metered calls" (three) | **corrected** in the code, CONTRACTS.md, the workflows, the check headers and the commit messages |
| **critic, blocker:** the Odds-scope gate was red at the review HEAD (a mutant list quoted the Odds host), so the deploy would never have run | already fixed before the review ran (the host is built from two parts); **proven on the final HEAD by the pre-deploy sweep** (below) |
| **critic:** the shared pool is invisible in production (no observability block; a 429 leaves no trace and no number) | **fixed**: the vendor's own `X-CallLimit-Remaining` is forwarded as sent when it is plain digits and kept with the answer, a vendor non-2xx is logged by status only |
| **critic:** `X-RELAY-Error`, `X-FIELD-Cache`, `X-Cache-TTL` are not exposed to a cross-origin browser client | **fixed**: added to `Access-Control-Expose-Headers` on every `/cbbd` answer |
| **critic:** `CONTRACTS.md` must be identical in jubilant-bassoon and the relay; `contracts-identity-check.yml` has been red since 2026-11-29 (two earlier relay sections were never synced) and this range widens the diff | **NOT done: an owner decision** (below). Syncing is a write to the other repo's main, and Step 2 is the client's ask |
| **critic:** the board's `date` defaults to the UTC day, which turns over at 7 PM ET in winter | **documented** in CONTRACTS.md: pass `date` |

Also found and fixed, not mine: step 61 of Repo guards (CC-CMD status lines) was red on runs 1103 to 1108 because another session's CC-CMD wrote `Status:` without the bold marker the ratchet counts: one token, its own commit.
Step 64 (HANDOFF stale) was red for the same runs; this entry is its fix.

## What was built (origin/main `a4fe561` ...)

origin/main `a4fe561` to `75af744` (hashes as pushed; bots committed between them):

| commit | what |
|---|---|
| `91134a0` ci | `CBBD_API_KEY` added to the wrangler-action `secrets:` list and its `env:` mapping in `deploy.yml` (the only deploy path) |
| `0ee99a9` fix | the probe keeps an absent secret absent (the absence-collapse ratchet had gone red on three pushes) and redacts every spelling of a present one |
| `c427885` fix | round 2 on the probe and its workflow: artifact scanned before it is written, `redactDeep`, ET calendar days, NOT OBSERVABLE exits, the commit step on the shared loop |
| `985c226` feat | `GET /cbbd/*` (`src/cbbd.js`): allow-list, KV cache, refusal memory by meaning, redirects not followed, hit headers, the vendor's remaining-calls number, exposed headers; manifest regenerated |
| `2d0923d` feat | `cbb` on `/v2/games`: `V2_LEAGUES.cbb`, `adaptESPNBasketball` (curatedRank, H1/H2/OT, NCAAM), the BSD gate, the seed-manifest question |
| `6c49347` ci | the checks (`check-cbbd-proxy`, `check-cbb-sinks`, `check-cbb-commit-step` and their mutation harnesses), the runner verifier and its workflow, the real events |
| `8d19615` docs | `CONTRACTS.md` for both routes (the identity check against the client copy is red: owner decision 8) |
| `789327b` docs | `CC-CMD-2026-12-02-ancestor-guard-false-green-on-conflict` (14 workflows, OPEN) |
| `8c3c641` docs | bold `Status:` marker of another session's CC-CMD (the ratchet counts only the bold form) |
| `f103715` docs | this session doc and the HANDOFF entry |
| `75af744` fix | the two runner workflows did not parse (a colon-space in a plain scalar) and the check that reads them now parses them first |

## Verified, and what is STAGED (Rules 61, 74)

**Verified** (counts from the final runs): `check-cbbd-proxy.mjs` 285 of 285 over the real worker; `mutate-cbbd-proxy.mjs` 196 of 196 caught; `cbb-live-verify.mjs --self-test` 103 of 103, `mutate-cbb-live-verify.mjs` 55 of 55;
`cbb-source-probe.mjs --self-test` 32 of 32, `mutate-cbb-source-probe.mjs` 32 of 32; `check-cbb-sinks.mjs` 30 of 30 (the probe and the verifier as child processes), `mutate-cbb-sinks.mjs` 52 caught and 6 proven equivalent (redundant redaction layers, each required to pass, with combined mutants that remove several layers and are caught), 0 survived;
`check-cbb-commit-step.mjs` 18 of 18, `mutate-cbb-commit-step.mjs` 24 of 24; route provenance 192 routes, gate PASS; `check-seed-coverage` 8 of 8.
**Ran on runners, per the owner's standing instruction (nothing below was run from the sandbox):**
- Push `f103715`: **Deploy RELAY Worker** run `46826337453`: success, 175 of 175 steps, including the College basketball gate (step 27), the route provenance gate (66) and the wrangler-action step (140): `Successfully created secret for key: CBBD_API_KEY` (12 secrets uploaded), `Uploaded field-relay-nba`, `Current Version ID: 517522a7-544c-4ce3-8803-fdc2404e0a0d`. **Repo guards** `46826337311` success.
- The same push also started: **Workflow YAML Gate** `46826337434`: **failure, MINE**: the two runner workflows did not parse (a colon-space in a one-line `run:`), so GitHub ran neither (their runs are named for the file path). The pre-push sweep covered `deploy.yml` and `guards.yml` only; this gate is a separate workflow. Fixed in `75af744` (Workflow YAML Gate `46826828843` success, Repo guards `46826828958` success); the check now parses the YAML first. **CONTRACTS.md identity check** `46826337302`: failure, expected and pre-existing (owner decision 8).
- Not mine: **ESPN core API mirror** was already failing at `a4fe561` (run `46819433331`) and failed again on later runs (`46821280482`, `46823222948`, `46827137672`); I did not investigate it.
- **cbb-live-verify.yml** run `46828984789` (dispatched after the deploy, on the relay at version `517522a7`): success, **17 of 17 checks passed**, artifact `outbox/cbb-live-verify-20261202T065945Z.json`, committed by the shared loop under the author `cbb-live-verify`:
  `/cbbd/conferences` 200, 34 rows, `X-FIELD-Source: api.collegebasketballdata.com`, `X-FIELD-Kind: upstream`; the second read `X-FIELD-Proxy: relay-cbbd-kv`, byte-identical; `/cbbd/ratings/adjusted?season=2027` 200, 365 rows; **`/cbbd/teams?season=2027` 200, 365 rows, 495 KB (the first read of `season` on `/teams`)**; `/cbbd/scoreboard` 200, 152 games; the three refusals (403 path, 400 param, 400 season); the key in none of 11 responses (3 spellings searched);
  the first season of each path: **`/cbbd/teams?season=1949` 200, 194 KB; `/cbbd/ratings/adjusted?season=1949` 200, `[]`** (recorded, unjudged);
  `/v2/games?sport=cbb&date=2026-12-02`: 71 games, **71 of 71 event ids equal ESPN's own `groups=50&limit=400` board**, ESPN's default board that day 7 (so the day could tell a relay that kept the query from one that dropped it), every game `league: NCAAM` with `curatedRank` on both sides and a label in `H1|H2|OT|OT2|F|NS`.
- **NOT proven live: the H1/H2/OT labels of a game in progress.** At 02:00 ET nothing was live (`v2-live-labels`: "0 live: none (VACUOUS)"). They are asserted over five REAL ESPN events kept from 22:58 ET on 12-01 and over synthetic overtimes. To prove them live: dispatch `cbb-live-verify.yml` while a game is on (7 to 11 PM ET) and read `v2-live-labels` for a non-zero live count: `gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/cbb-live-verify.yml/dispatches -f ref=main`, then `outbox/cbb-live-verify-latest.txt`. A one-shot reminder into this session was scheduled for 2026-12-03T01:30Z (8:30 PM ET; trigger `trig_01UbEJSg2fkX4rj8STNXwiG1`); if the session is gone by then, the command above is the whole task.

**STAGED:** the consumers of both routes. `/cbbd/*`: no client reads it. `/v2/games?sport=cbb`: the client has no `FIELD_V2_SOURCES.cbb`, no `V2_PERIOD_PREFIX.cbb`, no `injectV2SportSection('cbb', ...)`; field-laboratory's `LiveFeed.fs` has no cbb.
Blocked by: Step 2 (the owner's next ask). Unblocked when: it lands those. Verify (CONTRACTS.md carries both): `cbb-live-verify.yml` for the relay side; for the client, `curl -s "$RELAY/v2/games?sport=cbb&date=$(date +%F)"` shows every game `league: NCAAM`, `curatedRank` on both sides, `periodLabel` in `H1|H2|OT|OT2|F|NS`.
**Unverified, said so:** `STATUS_END_PERIOD`'s `type.state`; a scheduled game on real data (`'pre'`, `'NS'`, its rank); whether `/scoreboard` is ever metered (five readings, 0 each); **whether the vendor meters a non-2xx answer** (no refusal was ever recorded); which poll `curatedRank` is; `/teams` with a `season` and seasons other than 2027 (read by the verifier: the 1949 edge is recorded, unjudged); that ESPN's Division I group is itself complete; how the platform treats overlapping requests for one pending fetch (not exercised: no workerd here); `/bdl`'s cache premise (inherited from 2026-07-08).

## Integration state (Rule 65)

- **Relay contract:** `GET /cbbd/{teams[?season=YYYY],conferences,ratings/adjusted[?season=YYYY],scoreboard}`; `GET /v2/games?sport=cbb&date=YYYY-MM-DD`. Shapes, TTLs, refusals, headers: `CONTRACTS.md` ("GET /v2/games?sport=cbb", "GET /cbbd/<path>").
- **Client consumer:** none. **INTEGRATION STATUS: STAGED** (above).
- **Known for Step 2** (read in jubilant-bassoon `src/legacy/field.js`, 2026-12-02): `mapV2ToESPN` reads only `state === 'final'` as finished and this board says `'post'` (as WNBA, NFL, CFB); the client's own `ESPN_SPORTS` row for `mens-college-basketball` uses `periodPrefix: "H"`; `isFeaturedTierGame` reads `homeCuratedRank`/`awayCuratedRank`, which `mapV2ToESPN` fills from `fg.home.curatedRank`.
- **Known mismatches:** none new on the relay side; the `'post'`/`'final'` word is the client's to settle.

## Observed, not acted on (Rule 69), for the owner

1. `scripts/lib/route-scan.mjs` `bodyOf()` resolves a `return handleX(` delegation only against functions in `index.js`: a handler moved to a sibling module is silently absent from the manifest (and `check-route-provenance.mjs` still passes). Reproduced on a copy.
2. `/bdl`: `relayFetch`'s cache is a no-op on workers.dev, so every BDL request is an upstream call; and the route falls back to a key written in `src/index.js`.
3. The BSD live block fires on every other ESPN sport (nba, wnba, nfl, cfb, afl): an uncached BSD call per request, with a team-name prefix match that can attach a soccer event id to a game. Only `cbb` is gated.
4. `situation.quarter` carries a HALF for cbb (the key keeps the basketball name); `STATUS_CANCELED` reads `pre`/`NS` on every ESPN basketball board.
5. The `KALI_CACHE` binding is named for a service that was shut down on 2026-09-23; renaming it is a `wrangler.toml` change.
6. `/cbbd/teams` unfiltered is 1.3 MB: a client should send `season`.
7. The generator names no store for the KV-backed route (`kv:KALI_CACHE`): its binding regex matches `KV|PUSH_SUBS|JOURNALISM|OAUTH` only.
8. Whether serving CBBD data through a public route is within the vendor's terms is not assessed (Rule 45): for human review.
9. The pool is shared with CFBD: nothing in this repo reads CFBD today, but anything that does draws on the same 75,000.
10b. `wrangler.toml` has no `[observability]` block, so no `console` line from the Worker is kept anywhere; `/cbbd` now logs a vendor refusal by status and forwards the vendor's remaining-calls number, but only `wrangler tail` sees the log.
10c. 14 workflows share the "Commit the artifact" shape that lost artifacts on a conflict: `docs/CC-CMD-2026-12-02-ancestor-guard-false-green-on-conflict.md` (OPEN, with the census and the first task, which needs no runner and no secret).
10. The deploy gate can read "relay is live" off the old bundle when `wrangler-action` fails before deploying (an unset listed secret does exactly that): a pre-existing weakness, not changed here.

## Decisions for the owner

**SUPERSEDED the same day: the owner delegated every one of these ("Fix all reds, decisions: Go with Claudes best recommendations and state what they are"). What was decided, why, and what was measured is in the Addendum at the end. The list below is the question as it was put.**

1. **A rate limit on `/cbbd/*`.** Without one, a flood spends the shared pool (20 overlapping cold requests made 20 vendor calls on a stub, and a reviewer's 50 made 50). A Workers rate-limit binding is a `wrangler.toml` change, which I did not make; a WAF rule does not reach a workers.dev hostname. Say yes and I add it.
2. Seed `cbb` into the archive cron? (`UNDECIDED` in `src/seed-manifest.js`, with the cost and the espnQuery trap.) 3. Add `cbb` to AmbientDO's sport list? 4. `conference=` / `team=` parameters (each widens the URL set the bound counts)?
5. Step 2, the client. 6. Rename `KALI_CACHE` (needs `wrangler.toml` approval). 7. The commit identity (`noreply@anthropic.com` against `claude@field.dev`).
8. **Sync `CONTRACTS.md` to jubilant-bassoon.** `contracts-identity-check.yml` fires on this push and fails, as it has since 2026-11-29: the client copy lacks two earlier relay sections, and this range adds two more (`GET /v2/games?sport=cbb`, `GET /cbbd/<path>`). The sync is a copy of the relay file over the client's, committed straight to the client's `main`, which is a write to the other repo and so yours to say yes to (its `RELAY_GH_PAT` is proven for reads only).
9. Enable `[observability]` in `wrangler.toml` (another `wrangler.toml` change), so the one log line a refused key or an empty pool produces is kept.

## Done condition (Rule 87) and result

1. `node scripts/check-cbbd-proxy.mjs` prints `285 of 285 passed.`; `mutate-cbbd-proxy.mjs` prints `196 mutations: 196 caught, 0 survived`. 2. The pre-deploy sweeps of `deploy.yml` (134 steps run, 4 secret-only steps skipped) and `guards.yml` (64 run, 2 skipped) exit 0 on the pushed tree; so did the Deploy and Repo guards runs on the runners.
3. **Done condition of the ask, from a runner:** `/cbbd/conferences` returns 200 with `X-FIELD-Source: api.collegebasketballdata.com`, and `/v2/games?sport=cbb` returns normalized games with `curatedRank` on both sides and `H1`/`H2`/`OT` labels in the label set: `outbox/cbb-live-verify-20261202T065945Z.json`, `ok: true`, 17 of 17. **Residual, said plainly:** a game IN PROGRESS was not on the board at the time, so the live labels are proven on real captured events and not on the deployed route; the reminder above covers it.
4. Not done, and why: the `CONTRACTS.md` sync to the client (a write to another repo's `main`: yours to say yes to); the rate-limit binding and `[observability]` (`wrangler.toml`); the 14 workflows in `docs/CC-CMD-2026-12-02-ancestor-guard-false-green-on-conflict.md` (filed with its first task, which needs no runner: it is the next thing to build, and was not built here because it touches workflows this ask did not name, Rule 69).


## Addendum 2026-12-02 (13:00 to 14:00Z): the delegated decisions, the reds, and what the work found

The owner's instruction: *"Fix all reds, decisions: Go with Claudes best recommendations and state what they are."* Everything below was done under it. Nothing here was asked of the owner except the items in "Owner-only residual".

### The nine decisions, each with its reason and what was measured

| # | Question | Decision | Reason, and what was measured |
|---|---|---|---|
| 1 | A rate limit on `/cbbd/*` | **Yes.** `CBBD_RATE`, an `[[unsafe.bindings]]` `ratelimit` (the only form Wrangler 3.90 takes), 5 per 10 s per vendor URL per location, asked only on a cache miss, fails closed (a missing or throwing binding is a 503). | Overlapping cold requests each called the vendor (20 for 20 on a stub). Deployed: run 46887263443, `Unsafe Metadata: ratelimit: CBBD_RATE`. **Measured live, and it changed the claim:** `cbbd-limiter-verify.yml` run 46892032469 (`outbox/cbbd-limiter-verify-20261202T133051Z.json`): 30 simultaneous cold reads from one runner, location SEA, **23 reached the vendor and 7 were refused**, each refusal of the documented shape. So the limiter works and is a partial mitigation, not a cap; the three places that said "5 per 10 s" now say what was measured (`a30911b`). What would cap it: one pending fetch shared between requests, which needs a Durable Object, a `wrangler.toml` migration and the owner's approval. |
| 2 | Seed `cbb` into the archive cron | **Not now.** `EXCLUDED.cbb` in `src/seed-manifest.js` with its unblock criteria. | No consumer, and the cron's LEAGUES walkers do not read `espnQuery`, so a row would archive ESPN's default board: 11 of 66 events on 2026-12-01 and 1 of 76 on 2026-11-28. A quiet partial archive is worse than none. |
| 3 | Add `cbb` to AmbientDO's sport list | **No.** | No consumer reads `cbb`; same unblock as 2 (the client gets a cbb section). Not measured beyond that, and not argued from anything else. |
| 4 | `conference=` / `team=` on `/cbbd` | **No.** | Each widens the set of distinct URLs the monthly bound counts (12,431 calls a month for the table as it is). A client can filter the array it gets back. |
| 5 | Step 2, the client | **Filed, not built:** `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`. | The owner's scope for it is unknown (a section? ranked only?), and the live H1/H2/OT labels are proven on captured events, not on the deployed route (nothing was live at 02:00 ET). Tonight's check is scheduled (below). |
| 6 | Rename `KALI_CACHE` | **No.** | Cosmetic; a `wrangler.toml` binding rename with no behavior gain. |
| 7 | Commit identity | **`FIELD CI <claude@field.dev>`** plus the two attribution trailers. | What the relay's CLAUDE.md says. |
| 8 | Sync `CONTRACTS.md` to jubilant-bassoon | **Done, three times** as the relay's copy changed (client commits `5544872`, `3ab93ea`, `49e8e36`). | Both identity checks green; the copies are byte-identical. |
| 9 | `[observability]` | **Enabled, `head_sampling_rate = 0.1`.** | Until now no console line from the Worker was kept anywhere. Accepted by Wrangler 3.90 (dry run, then the deploy). |

### The reds, by repository

**field-relay-nba.** ESPN core mirror (cancelled and postponed fixtures are `post` with `completed: false`: fixed in the script with 10 checks and 10 mutants, run 46879257158 green). Rule 90 monitor (a stale registry, flipped with the evidence in each row). Brief-label migration (78 rows, verify clean, read back from D1). CONTRACTS identity (both repos green). `cbb-source-probe` (green, and green again with its corrected coverage line, run 46888838842: `CBBD reads made: 6 of 6 planned`). `r2-init.yml` retired: its POSTs are refused by the method gate at `src/index.js:14873-14896`, which names neither `/nba-clutch-update` nor `/mlb-savant-update`. `whoop-tokens-probe.yml` retired. Later the same day the owner directed that Whoop should never be associated with FIELD: the `whoop_tokens` table was dropped (0 Whoop objects in both D1 databases) and 22 files were removed from the PUBLIC client repository, where `whoop-fetch.yml` and `whoop-auto-auth.yml` had been running green (`outbox/2026-12-02-whoop-tokens-measured.md`). **Left red on purpose:** the symmetric collision merge's dry run, which is the gate working (73 MLS odds conflicts): `docs/CC-CMD-2026-09-13-archive-duplicate-rows.md`, addendum.

**field-laboratory.** `verify` was red on one commit that changed source without an outbox entry (`043673a`); the repository's documented route (move the boundary, a ninth time, `5d2bf6ef` at 02:16Z today) had already absorbed it, and the same step passes locally on today's main over 4063 commits. Docs-only pushes skip `verify`, so the red run would have stayed the latest until the next source push; a dispatch of `verify` on main (run 46895639639) finished green, so the lab has no red left. `live-check` was red because that `verify` red kept the deploy from publishing `043673a`: the lab's documented manual route (a `deploy` dispatch, run 46890355460) published, and `live-check` run 46890568741 is green. `probe-url` (a 404 from one URL it was given) and `live-score-probe` (`NOTHING-TO-JUDGE`: no game was live at 09:17Z) are dispatch probes whose red IS their answer; `live-score-probe` is scheduled again for tonight.

**field-playground.** `Open-Meteo Probe` went red at its commit step: a bare `git push` rejected because another writer landed during the run. Reproduced against a bare origin, fixed with the repository's own retry convention, and the same fix applied to the five other workflows with that bare push (six commits). Verified by dispatch run 46890096911: the new step ran and succeeded. That run's own conclusion is `cancelled` for a different reason, an external one the probe exists to record: Open-Meteo did not answer from the runner (`curl: (28) Connection timed out`).

### Found while fixing (built, per BUILD-ON-A)

1. **The ancestor-guard defect was 23 workflows, not 14.** Running the commit steps instead of reading them (`scripts/check-ancestor-guard-census.mjs`, 129 steps in 127 workflows now) found 23 that ended green with the artifact lost when another run changed the same file first. All 23 plus one more were moved onto `scripts/probe-commit-retry.sh`, one commit each; the census and its 26 mutants are gates. After: 14 land over a conflict, 12 end red (refusing to guess), 0 green with the artifact lost. `docs/CC-CMD-2026-12-02-ancestor-guard-false-green-on-conflict.md` has the table, the re-scoped Task 3 and four residuals.
2. **My own regression, found on the first live run.** The first rewritten workflow to run (Scoreboard P0 Probe, run 46894156623) ended red: two probes pushed `main` in the same instant, GitHub answered `cannot lock ref ... is at <new> but expected <old>`, and the shared script's race test knew four texts but not this one, so it did not retry (the inline loops it replaced retried on any failure). Fixed in `37dbc29` with a check that drives the exact sentence and two mutants, one of which keeps the match from widening to every lock failure.
3. **A flaky mutant on the runner.** The first dispatch of the limiter verifier failed at its own instrument step: one mutant survived on a runner and not on a laptop, because the stub relay used wall-clock windows. The stub is now deterministic and the script measures the wait it really took (`9699dc6`); three copies of the harness run at once imitated a slow runner, 44 of 44 caught each. The same gate is in `deploy.yml`, so the next source push would have been blocked.

### Owner-only residual, each with what unblocks it

1. **Rule 45 (not assessed here):** whether serving CBBD data from a public route is within the vendor's terms. For human review.
2. **The six `WHOOP_*` repository secrets in jubilant-bassoon** can only be deleted in the repository's Settings (this session's proxy refuses the secrets API), and the history of the public client repository still holds the removed Whoop files; rewriting it is yours to call.
3. **The 73 odds conflicts** in the symmetric collision merge: confirm the four-step policy in the CC-CMD addendum in one word.
4. **A cap on `/cbbd` cold reads** (item 1 above): a Durable Object, which needs a `wrangler.toml` migration.
5. **The method gate** at `src/index.js:14873` does not name `/nba-clutch-update` or `/mlb-savant-update`, so those two POST handlers cannot be reached over HTTP (the Monday cron calls the function directly). Changing the gate is a routing change CLAUDE.md puts behind your authorization.
6. **Tonight, 8:30 PM ET (a scheduled reminder, `trig_01UbEJSg2fkX4rj8STNXwiG1`):** `cbb-live-verify.yml` while games are live (done = `v2-live-labels` says `N live: H1|H2|OT` with N at least 1, 17 of 17), and the lab's `live-score-probe` (done = verdict PASS).

### Verified, with the artifact

Deploy RELAY Worker `46887263443` success (version carrying the limiter and Workers Logs); `cbbd-limiter-verify` run `46892032469`, 30 reads, `PASS limiter-live live` (`outbox/cbbd-limiter-verify-20261202T133051Z.json`); `cbb-live-verify` run `46893292041`, **17 of 17** on the deployed limiter (`v2-live-labels` still vacuous: nothing live at 08:30 ET); lab deploy `46890355460`, `live-check` `46890568741` and `verify` `46895639639` success; both CONTRACTS identity checks success (relay dispatch `46894223687`, client `46894214516`); the second relay deploy `46894156718` (the limiter-measurement comments, the census and 26 mutants as gates, the 24 workflow rewrites) success; re-runs on the rewritten steps for real: Scoreboard P0 Probe `46895221631` and Seed coverage `46895701549` success; Repo guards `46894156566` success with the census step in it.

## Addendum 2026-12-02 (14:00 to 17:00Z): Whoop out of FIELD, and the vendor's Terms of Use

**Ask (owner, verbatim):** "Whoop should never be associated with field. Please read collegebasketballdata.com", and then "state cbbd decision. This data will get used in the relay to go out tonight". The second is answered in the chat and recorded here; the owner has not yet said which CBBD values tonight's output should carry (see the residuals).

### Decisions (mine, under the standing delegation; each reversible before it shipped)

1. **Whoop: removed from every surface I could reach.** The `whoop_tokens` D1 table is dropped (no object named for it on either database); 22 files are out of the public client repository (three workflows, three scripts, sixteen artifacts); this repository's probe, its mutation harness and the weekly watch leg are gone; a guard in the client (`scripts/check-ruled-out-terms.mjs`) keeps the term out. Reason: the owner ruled it out on 2026-09-19 and again on 2026-12-02, and the first removal looked at the page's code and not at the repository's workflows.
2. **`/cbbd/*` answers only the admin bearer.** Reason: sections 2 and 5 of the vendor's Terms of Use name "programmatic access to stored raw API responses" and a "proxy" or "raw feed", and the route was a public, CORS-open proxy over stored answers. It is the default that does not depend on the legal answer, it had no consumer, and it is one commit to revert (`b0b8db76`).
3. **The route and its cache stay.** Section 4 allows "privately cache, store, normalize, and retain API responses" and server-side use; the owner's workflows read the route with the bearer.
4. **The vendor's 429s: only the quota text earns the long memory.** The "Usage and access" page names two (quota: pause; in-flight limit: wait and retry). The first version told those two apart and made any other text "the quota" (600 s, "the safer pause"); the deployed relay measured that wrong (item 5 below), so now only text saying "Monthly call quota exceeded." earns 600 s and every other 429 gets KV's 60 s floor.
5. **Step 2 does not call `/cbbd/*` and the page never holds the bearer** (sections 2 and 5: no key in client code). A CBBD value on a board is one number for one team, the owner's design to approve, and a human reviews "reasonable portions" first.
6. **No legal verdict (Rule 45).** Three questions are left for a human in `outbox/cbbd-terms-read-20261202.md`; the vendor was not contacted.
7. **Commit identity.** The relay commits from `ac8113ed` on have the author `FIELD CI <claude@field.dev>` (both repositories' `CLAUDE.md`) and the committer `Claude <noreply@anthropic.com>`, which is what the environment's Stop hook needs for GitHub to verify the SSH signature the environment adds. Commits pushed before this stay as they were.

### What was built

| repo | commit | what |
|---|---|---|
| relay | `ac8113ed` | the vendor's two 429s told apart (`refusalTtl` takes what the vendor said) |
| relay | `b0b8db76` | `/cbbd/*` answers only the admin bearer |
| relay | `1bc4a13c` | the live verifier sends the bearer, searches for it, keeps it out of every sink |
| relay | `0537d764` | the limiter verifier sends the bearer and names a refused one |
| relay | `e85c7a11` | the vendor's terms as read, `CONTRACTS.md`, the Step 2 CC-CMD |
| relay | `b1eb06f0`, `aec4a0a8` | only the quota text earns the long 429 memory (and a `quota`/`other` log label); the docs that say so |
| client | `32f519c1`, `bb4752c2` | Whoop out of the client; the guard |
| client | `ada83bb8` | the guard no longer trips on its own call site |
| client | `197c2d4d`, `6ae64e7f` | `CONTRACTS.md` synced from the relay, byte for byte, twice |

### Found while doing it (mine)

1. **The client guard failed its own CI** from 14:17Z (`bb4752c2`, Smoke Test + Live Verify run `46900759138`) until `ada83bb8` (green run `46906263957`): the workflow step and a comment named the term the guard forbids, and I had run only the guard's self-test, not its real mode. Found by the red census, not by me. The script is renamed so the term lives only in it; mutated by hand (the term appended to `.assetsignore`, the diff printed to prove it applied) the real mode goes red, restored it is green.
2. **The absence-collapse ratchet failed on my change** (`|| ''` sites 57 against a baseline of 56): the new site was inside a mutant string in `scripts/mutate-cbbd-proxy.mjs`. Rewritten without the pattern; the ratchet passes and the mutant is still caught.
3. **Running the deploy gates in parallel in one tree gave false results**: a mutation harness crashed on another harness's scratch file, and a scanner read the scratch trees as findings. The gates were rerun one at a time. Mutation harnesses that mutate `src/` in place must never run beside anything else.
4. **Two mutants survived their own harnesses and were closed:** the anonymous check did not need the status to be 401 (a 200 carrying the refusal header passed), and a run with no CBBD key passed the leak check because the sinks check ran that case against a relay that was leaking the bearer, so it failed for another reason. A third by-hand mutation applied nothing (the client has no README) and was caught only because I printed the diff before reading the result.
5. **The first version's default for an unrecognised 429 was measured wrong on the deployed relay.** Both runner verifiers failed on their first dispatch (`cbb-live-verify` run `46915095796` 17 of 18; `cbbd-limiter-verify` run `46915101415` not-observable after three attempts) for one cause: the vendor answered `/scoreboard` with a 429 at 15:29Z. The vendor was fine: `/info` at 15:34Z (probe run `46916177376`) said 74,978 of 75,000 calls left, and `/scoreboard` answered 200 three times, consuming 0. But the relay was still answering `/cbbd/scoreboard` from its REMEMBERED refusal at 15:35:57Z (`x-field-proxy: relay-cbbd-kv`, `x-relay-error: cbbd-429`, `outbox/cbb-live-verify-20261202T153557Z.json`, run `46916483462`), so the text was neither documented kind and my default had made it the quota: ten minutes of refusal for a refusal that lasted minutes. What the vendor's third 429 SAID is unknown (the relay never logs the vendor's words, by design), and so is why it sent it. The fix (`b1eb06f0`) keeps that and logs a label, `quota` or `other`. The new rule was verified over stubs (check 392 of 392, mutants 230 of 230), not live: no 429 has occurred since.
6. **The limiter does not reliably bind.** The second limiter measurement (`cbbd-limiter-verify` run `46926321664`, three bursts of 30 from one runner, locations ATL and DFW, 16:34 to 16:36Z, `outbox/cbbd-limiter-verify-20261202T163623Z.json`) ended `never-limited`: 90 of 90 cold reads reached the vendor, every one a 200, none refused. The first measurement (13:30Z, location SEA) refused 7 of 30. So the binding is a mitigation at best, and the workflow's red is its answer. I found no regression behind it: the limiter's call path is unchanged (the bearer gate runs before it, the 429 rule after the vendor answers), and the two measurements came from different Cloudflare locations (SEA; ATL and DFW), while the platform's counts are per location and approximate. `CONTRACTS.md` says so; a cap that holds needs a Durable Object (a `wrangler.toml` migration, yours to approve). With the route admin-only it matters less.
7. **Desktop Safari Viewport Audit** went red once on the Whoop commits: the harness died before producing results (`Cannot read properties of undefined (reading 'bind')`, `"results": []`) and passed on the next run of the same workflow (`46906263874`).

### Verified, with the artifact (Rules 89 and 91)

- **Local, on the final tree (`b1eb06f0`), the deploy workflow's 257 pre-deploy gate commands run one at a time: 257 passed, 0 failed.** In them: `scripts/check-cbbd-proxy.mjs` 392 of 392; `scripts/mutate-cbbd-proxy.mjs` 230 of 230; `scripts/cbb-live-verify.mjs --self-test` 120 of 120, its mutants 61 of 61; `scripts/check-cbb-sinks.mjs` 35 of 35, its mutants 70 (64 caught, 6 proven equivalent, 0 survived); `scripts/cbbd-limiter-verify.mjs --self-test` 53 of 53, its mutants 50 of 50; the commit-step mutants 26 of 26. The 61 further commands in `guards.yml` and `workflow-yaml-gate.yml` were not run locally; the pushed commits' own runs are the evidence for them (`Repo guards` `46910374783` and `46922717650`, `Workflow YAML Gate` `46910374808`, all success).
- **Deploy RELAY Worker** `46910374654` (`e85c7a11`) and `46922717809` (`aec4a0a8`, 16:30:45Z): success, 176 of 176 steps each.
- **Live, on the deployed relay, after the second deploy:** `cbb-live-verify` run `46926243994`, **18 of 18 checks passed**, artifact `outbox/cbb-live-verify-20261202T163130Z.json`: `cbbd-refuses-anonymous` 401 `cbbd-unauthorized` with a body that is not data (the closure is live); `key-in-no-response` searched 12 responses for 5 spellings of 2 secrets; `scoreboard-200` 200 with 152 games; `v2-live-labels` **`2 live: H1`**, the first non-vacuous reading, so the first-half label is observed live (`H2` and `OT` are not: they are proven on captured events and synthetic overtimes only).
- **Contract identity:** both `CONTRACTS.md` identity checks are green after each sync (relay `46910696583`, `46922781124`; client `46910474554`, `46922769292`). The client's "Smoke Test + Live Verify" is green on the guard fix and on both syncs (`46906263957`, `46910474696`, `46922768986`).

### Integration state (Rule 65)

- **Relay contract:** `GET /cbbd/<path>` with `Authorization: Bearer <FIELD_MCP_SECRET>`: 200 the vendor's JSON array as sent (`X-FIELD-Proxy: relay-cbbd` or `relay-cbbd-kv`); 401 `{ error: 'unauthorized', message: 'this route is not public' }` with `X-RELAY-Error: cbbd-unauthorized` and CORS, before every other answer; then 403/400/503/429/502 as `CONTRACTS.md` says. TTLs unchanged (86400, 21600, 60 s); a vendor 429 is remembered 600 s only when its text says the monthly quota is exhausted, else 60 s.
- **Client consumer:** none, and none is planned to call this route (the Step 2 CC-CMD).
- **Status:** VERIFIED on the deployed relay: the anonymous 401, the bearer's 200s and the key and bearer leak search (live verify `46926243994`). The new 429 rule is verified over stubs only.
- **Known mismatches:** none.

### Owner-only residual, each with what unblocks it

1. **Which CBBD values, if any, tonight's output should carry.** Asked in chat; unanswered. Nothing in the relay sends CBBD data out today (the cbb board is ESPN's). Unblocked when: you name the values; then the small purpose-built field in the Step 2 CC-CMD, after the Rule 45 question below.
2. **Rule 45 (for a human):** whether the earlier public form was within the terms; whether an admin-bearer route read by your own workflows is "private caching"; whether one CBBD number on a public board is "reasonable portions". Contact: section 14, admin@collegefootballdata.com.
3. **Whoop:** the six `WHOOP_*` secrets in jubilant-bassoon's Settings (this session's proxy refuses the secrets API); the app's authorization on Whoop's side; the removed files are still in the public repository's git history (rewriting it is your call). Oura has the same shape and was not named, so it was not touched.
4. **Other vendors' terms were not read** (this was asked for collegebasketballdata.com only).
5. **Tonight, 8:30 PM ET (the scheduled reminder, `trig_01UbEJSg2fkX4rj8STNXwiG1`, updated):** `cbb-live-verify.yml` while second halves and overtimes are on (done = `v2-live-labels` shows `H2` or `OT` among N live, 18 of 18), and the lab's `live-score-probe` (done = PASS). `cbbd-limiter-verify.yml` is red by design (item 6 above); do not dispatch both at once.
6. **Carried:** the 73 odds conflicts in the symmetric collision merge; a cap on `/cbbd` cold reads needs a Durable Object (a `wrangler.toml` migration; the limiter measurement above is the reason it would be a cap and not a mitigation); the method gate at `src/index.js` leaves `/nba-clutch-update` and `/mlb-savant-update` unreachable over HTTP.
