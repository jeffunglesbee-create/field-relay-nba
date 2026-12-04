# Claude Code Command — relayFetch stores its own answer under a key the platform's cache fill never writes (the intermittent `/fd/matches` `net::ERR_FAILED`)

**Date:** 2026-12-04
**Branch:** main — commit directly, no feature branch, no PR
**Repos:** field-relay-nba (this file; the fix), jubilant-bassoon (where it was seen: `layer-suites-probe.yml` run 47261068445, the Layer 3 test F02, and its CC-CMD `docs/CC-CMD-2026-12-04-layer3-adjacent-client-defects.md`, Section 2, Tasks 2a and 2b)
**Type:** fix — relay response correctness. Rules 60 and 70: the browser refused the relay's answer, so the relay changes first and the client records the result.
**Status:** IN PROGRESS — built and proven offline 2026-12-04 (DC0). Not yet committed, deployed or verified live: DC1 to DC3 are numbered tasks of this session (Rule 87.3) and the "Result" section is filled in as each one runs.
**Origin:** the owner's standing order "Fix all reds: decisions: Go with Claudes best recommendations and state what they are". The client CC-CMD's Task 2b: "fix at the cause. If the relay's answer is at fault, that is a relay CC-CMD, deployed first (Rule 70, Rule 60). If the page's request is, fix it here. No `.catch`, no exemption of the relay host in `SOFT_FAIL_DOMAINS`, no retry added to hide it (Rule 76)."

## BUILD-ON-A: existing CC-CMDs searched by content, not title

`docs/CC-CMD-*.md` searched 2026-12-04, before this file existed, for `relayFetch` (10 files), `caches.default` (4; 11 files name one or the other), `cacheEverything` (14), `relayFetchAwaited` (1), `AllowOriginMismatch` (0), `fd/matches` (0), `__field_relay_key` (0). Nothing files this defect. A grep of those 11 files for HOLD, HELD and VOID markers finds one line, in the 11-03 drama-backfill document, and it says none of that document's neighbours is on a hold or a VOID list; it is not about this helper. Four documents govern the mechanism:

- `CC-CMD-2026-07-08-afl-kali-kv-cache.md` — no Status line; every done condition ticked. Its rulings are scoped to that task: the code change was "the Kali call sites only", and "Do not delete or modify `relayFetch`/`relayFetchAwaited` — the other 22 callers still use them ... that's explicitly out of scope here". There is no standing hold: the sentence says "here", and its Task 5 leaves "whether they warrant the same KV treatment" as "a real follow-up decision, not assumed either way". **This CC-CMD neither undoes nor works around that.** It moves no caller to KV, claims no caller is cached, and leaves the KV-per-source decision where it was. It does record a measurement that contradicts that document's premise for two sources (row 4 below); a pointer is added to it (Task 5).
- `CC-CMD-2026-07-08-afl-kali-relayfetch-fix.md` — where `relayFetch` was extracted and the "key on the target URL alone" design came from. The design is kept; a fixed marker is added to the key.
- `CC-CMD-2026-11-22-kali-shut-down.md` — DONE 2026-11-23. Kali's hosted API has been offline since 2026-09-23 (README banner read 2026-11-22), so July's Kali observation cannot be re-run on its own route.
- `CC-CMD-2026-10-19-odds-guard-before-fetch.md` — DONE 2026-10-19: every fetch-like call must follow the crediting guard and sit inside its block. This change adds no fetch-like call, and `scripts/check-odds-calls-guarded.mjs` passes on the final tree.

## Probe block (Rule 87.1; run from the base commit, `9472a8fc`, before any code)

```
git log --oneline -5
git show 9472a8fc:src/cache-helpers.js > /tmp/cache-helpers-prefix.js          # the helper before this change, byte for byte
grep -a 'relayFetch(' src/index.js | grep -avc 'function relayFetch'            # 33 call sites (a count: call arguments in that file hold credential literals, so no line is printed)
grep -a 'relayFetchAwaited(' src/*.js | grep -avc 'function relayFetchAwaited'  # 0: no caller; src/index.js imports { relayFetch, relayFetchKV } only
grep -a 'relayFetchKV(' src/*.js | grep -avc 'function relayFetchKV'            # 2: untouched
for r in jubilant-bassoon field-laboratory field-playground field-tonight; do git -C ../$r grep -a -c "__field_relay_key" HEAD; done   # 0 hits in each: nothing sends or reads the marker
grep -aoh "Access-Control-Allow-Origin['\"]*: *['\"][^'\"]*['\"]" src/*.js | sort | uniq -c   # '*' (9 sites) and the client origin (1): never http://localhost
grep -aoh "Access-Control-Allow-Methods['\"]*: *['\"][A-Z, ]*['\"]" src/*.js | sort | uniq -c # 'GET, POST, OPTIONS' (4) and 'POST' (1): never 'GET'
```

## What each claim measured (Rule 100: the premise, the one command that could refute it, the result)

| # | premise | refuting command or read | result |
|---|---|---|---|
| 1 | The failing `/fd/matches` request fails on the network | the 9 failed records in `jubilant-bassoon/outbox/layer3-dom-probe-2026-12-04-47261068445-1.json` and `...layer3-attribution-probe-...-47261068445-1.json` (`failed`, `extra.statusCode`) | **Refuted.** 13 requests seen across the two page probes, 9 got an outcome and all 9 failed: `net::ERR_FAILED`, `corsError AllowOriginMismatch`, `failedParameter http://localhost`, wire status 200, `cf-cache-status HIT`; 4 recorded no outcome; 0 succeeded. The `cf-ray` of each of the 9 ends `IAD`. |
| 2 | The answer carries the relay's headers | the same 9 records, and the three plain Node GETs in `...layer3-requests-probe-...-47261068445-1.json` | **Refuted at IAD.** All 9 carry `access-control-allow-origin: http://localhost` and `access-control-allow-methods: GET`, and none carries `X-FIELD-Proxy`, `X-Cache-TTL` or `Cache-Control`. The probe greps above show no line of this repo sets that ACAO or that Allow-Methods value, so the answer was not built by `relayFetch`. The client CC-CMD's earlier probe reading (ACAO `*`) is contradicted by this run. |
| 3 | A cache HIT on `/fd/matches` is the answer `relayFetch` built | `node` over `outbox/fd-cors-lifecycle-probe-2026-12-04T0424Z-47266337249.json` (SJC) and `...T0446Z-47268889935.json` (SEA): every row with `cf-cache-status HIT` must carry `x-field-proxy` and ACAO `*` | **Held at SJC and SEA, refuted at IAD.** 22 of 22 HITs stamped (SJC 8 `/fd/matches` + 1 `/fpl/fixtures` of 16 requests; SEA 12 + 1 of 23), against 9 of 9 unstamped at IAD. So it is edge-dependent. The mechanism at IAD is **not proven**. |
| 4 | `caches.default` silently does nothing on this Worker (07-08 CC-CMD: "conclusively diagnosed ... all 24 have been silently uncached since they were written") | the same two artifacts | **Contradicted for `fd` and `fpl` at SJC and SEA:** a stamped HIT is the relay's own `put` landing and its `match` hitting. July's Kali observation is **not** refuted (its route has been offline since 2026-09-23). The 07-08 document's premise is therefore false for at least these two sources at those two edges. |
| 5 | A client cannot make the relay write the marker, so the new key is only ever the relay's | a read of `src/index.js` (2026-12-04): `/fd`, `/nhl`, `/atp`, `/bdl`, `/espn-gambit` and `/espn-summary` build the vendor URL as `${BASE}${path}${url.search}` | **Refuted at build time.** A client could send the marker itself and make its own upstream URL equal another request's relay key. Fixed by refusal (Decision 4), found before the first deploy. |
| 6 | Dropping `cf:{cacheTtl, cacheEverything}` from the upstream fetch would end the aliasing | not run | **Untested, not adopted.** Rule 78 (API-COST-A) says replicate the existing caching pattern exactly; removing it changes how often a rate-limited vendor is asked. |
| 7 | The change moves the Odds API credit ledger | D1 `ARCHIVE_DB`, 2026-12-04: `SELECT site, COUNT(*), SUM(n), SUM(credits_kept) FROM odds_reconcile_state GROUP BY site` | **Negligible, measured:** `oddsProxyRoute` (the only site that reaches `relayFetch` with `source = 'odds'`) has 1 row ever (2026-12-02, n 1, 1 credit kept); the next site has n 18014. The effect on a busy route is modelled, not measured (Impact analysis). |
| 8 | Passing the offline check shows the fix works on the platform | n/a | **No.** The check runs the real module over a model of the platform in five worlds; the live test is DC3. |

## The change

- `src/cache-helpers.js`: `relayFetch` and `relayFetchAwaited` store the answer they built under `relayCacheKey(targetUrl)`: the target URL plus the marker `__field_relay_key=1` (joined with `?` or `&`). The upstream fetch still asks the bare `targetUrl` with the same `cf` options, so the marker never goes upstream. A `targetUrl` that already carries the marker, in any spelling `URLSearchParams` decodes to its name, is refused with 400, `X-RELAY-Error: <source>-reserved-param` and CORS `*`, before anything is read, fetched or stored.
- `scripts/check-relay-cache-key.mjs` (53 assertions over five platform worlds) and `scripts/mutate-relay-cache-key.mjs` (22 mutants, each with its failing set declared before the first run).
- `scripts/check-relay-reserved-param-live.mjs` (asks the deployed relay for the four spellings; `--self-test` has 14 stub cases) and `scripts/mutate-relay-reserved-param-live.mjs` (13 mutants).
- `deploy.yml`: the offline step, the deploy-job step `STRUCTURAL 4b` (live refusal, retried like `STRUCTURAL 1`), and the same `coverage:` line in `outbox/live-verify-<run_id>.md`. `guards.yml`: the offline step. Nothing else in either file, and not the guarded "Commit results" step.
- **Not changed:** `wrangler.toml`, crons, routes, every one of the 33 call sites, `relayFetchKV`, TTLs, `Cache-Control`, the vendor headers forwarded.

## Impact analysis (Rules 13, 24, 71, 78)

- **Callers (counts, by the probe block):** 33 `relayFetch` call sites, all in `src/index.js`, sources `kali` 1, `squiggle` 1, `odds` 1, `nhl` 1, `fd` 1, `laliga-apim` 1, `fpl` 1, `pl` 7, `atp` 1, `bdl` 1, `espn-gambit` 1, `espn-summary` 2, `espn-standings` 1, `field-data` 1, `mlb-analytics` 1, `mlb-stats` 1, `mls-stats` 1, `nflverse` 2, `nba-clutch` 1, `soccer-fbref` 1, `bundesliga-bapi-broadcasts` 1, `sportradar-ufl` 1, `nba-mcp` 1, `nba-stats` 1, `nba` 1. `relayFetchAwaited`: 0 callers, 0 importers. Whether each site is a route handler or a helper a cron reaches was not classified; it does not change the result, because the contract is the same for every caller: same arguments, same return shape, same TTL, one extra `new URL()` parse, and an invalid URL throws as it did (`new Request` threw on it before; checked in Node 22, not in the Workers runtime).
- **Reaches:** (a) the key moves, so every route is cold under its new key for one TTL after deploy, and each first request per key and edge asks upstream through the platform's fill (modelled: served from the fill when it is still warm, so the vendor is not necessarily asked again); (b) six routes now answer 400 to a request that carries the marker; nothing sends it (0 hits in the four sibling repos).
- **Odds ledger (the one coupling).** `/odds` runs `consumeOddsCredit`, then `relayFetch(..., 'odds', ctx)` (TTL 3600), then `reconcileOddsCredit`, which refunds a call it sees as a cache HIT and keeps the estimate otherwise. A relay-key HIT is stamped and carries `cf-cache-status: HIT`, so steady state reconciles as before. The difference is the cold first request per URL and edge after deploy: it can keep one estimated credit that a warm platform fill would have let it refund. Bounded by one per distinct odds URL per edge, and `oddsProxyRoute` has been called once, ever (row 7).
- **Other direct `caches.default` users (read for key and `cf:` option only, 8 sites in `src/index.js`):** five BSD sites key on the BSD vendor URL and show no `cf:` option within 40 lines after the match (one comment says `cf:{cacheTtl:60}` was added and reverted); one keys on the request's own URL; one keys on an invented host (`field-relay-cache`) with no `cf:`; one (`/fantasy/ownership`) keys on `field-relay-nba.internal` and fills upstream with `cf:{cacheTtl:21600, cacheEverything:true}`. None has the shape that was observed failing (vendor-URL key plus a `cf` fill). This read is shallow by design; it is a list of where to look if another route shows a raw hit.
- **Rule 62 (existing conventions).** Two relay-own cache keys already live on invented hosts (`field-relay-nba.internal`, `field-relay-cache`). They were not copied: nothing measured shows a HIT under such a key on this Worker, while a vendor-host key holding the relay's stamped answer is measured to HIT at two edges (22 of 22). A wrong guess here would silently turn caching off for 33 callers (Rule 78). The invented-host key would also need no reserved parameter and no refusal; if the owner prefers it, the change is local to `relayCacheKey` and `carriesRelayKeyMark`.

## Rejected alternatives

1. Drop the `cf` options (row 6): untested, Rule 78.
2. Re-shape an unstamped entry on a hit: treats the symptom, hides which mechanism is at work, and leaves the alias that can also return a vendor error body.
3. Invented-host key (Rule 62 above): unmeasured on this Worker.
4. KV (July's route for Kali): needs a new binding (`wrangler.toml` is not to be changed without approval), and the 07-08 document left the per-source decision to the owner.
5. Strip the marker from the key function instead of refusing it: it cannot stop a client from forging it through the upstream URL, which is what the platform fills under.

## Decisions (the owner said to go with the best recommendation and state it)

1. **Where:** the relay. The page sends a plain GET and the relay's own answer is what the browser refuses (Rules 60 and 70). No `.catch`, no `SOFT_FAIL_DOMAINS` exemption, no retry (Rule 76).
2. **What:** change the key the relay's own answer is stored under; leave the upstream fetch and its `cf` options exactly as they are.
3. **Mechanism not claimed:** the fix is correct under both candidates (the platform's fill lands after the relay's put; the relay's put does nothing while `match` still sees the fill), so it does not wait for the mechanism to be proven.
4. **The marker is reserved and refused**, because six routes forward the client's query.
5. **Both helpers change, including the one with no caller,** so a revived `relayFetchAwaited` cannot reopen the alias. Deleting it is `CC-CMD-2026-12-04-relayfetch-awaited-dead-code.md`, not this file.
6. **No change to the KV-per-source question** the 07-08 document left to the owner; only a new datum is added to it.

## Tasks (numbered; each is executed in this session)

1. Change and offline proof. **Done** (DC0).
2. Wire the checks into `deploy.yml` and `guards.yml`. **Done.**
3. Commit (docs first, then the fix), push to `main`, watch `deploy.yml`.
4. Live proof: DC1, DC2, DC3.
5. Record the result in jubilant-bassoon's CC-CMD Section 2 (Tasks 2a and 2b), add the pointer to `CC-CMD-2026-07-08-afl-kali-kv-cache.md`, write the session doc and the HANDOFF reference (Rule 67).

## Done conditions (each names the artifact that proves it; Rule 89)

- **DC0, offline, in the gate.** `node scripts/check-relay-cache-key.mjs | tail -1` prints `53 of 53 PASS`; `CACHE_HELPERS_MODULE=/tmp/cache-helpers-prefix.js node scripts/check-relay-cache-key.mjs | grep -c '^FAIL'` prints `20` (the helper before the change fails exactly the assertions it should; `33 of 53 PASS`); `node scripts/mutate-relay-cache-key.mjs | tail -1` prints `22 of 22 mutants matched their declared failing set exactly`; `node scripts/check-relay-reserved-param-live.mjs --self-test | tail -1` prints `14 of 14 cases matched`; `node scripts/mutate-relay-reserved-param-live.mjs | tail -1` prints `13 of 13 mutants matched`. Committed first runs and second runs are in `outbox/relay-cache-key-*-2026-12-04*.txt` and `outbox/relay-reserved-param-live-2026-12-04.txt`.
- **DC1, relay probe after deploy.** `fd-cors-lifecycle-probe.yml` dispatched; its committed artifact passes `node <assertion> <artifact>`: HITs greater than 0 and every HIT carrying `x-field-proxy` and ACAO `*`. The assertion was run on the SJC and SEA artifacts (passes) and on a copy with one stamp removed (fails), before use. A regression check: it cannot distinguish the fix from the old behaviour at an edge that was already fine.
- **DC2, the deployed refusal.** `outbox/live-verify-<run_id>.md` of the deploy run contains `coverage: checked 4 of 4 requests, 4 of 4 refused`, and the `STRUCTURAL 4b` step is green.
- **DC3, the real test.** jubilant-bassoon `layer-suites-probe.yml` on the deployed relay, with F02 asked for 5 times: in the committed `layer3-attribution-probe-*` and `layer3-dom-probe-*` artifacts every `/fd/` record has `outcome` other than `failed`, the coverage line reads `0 ... had a failed /fd/ request`, and F02 passes 5 of 5 with `0 failed request(s)` printed. The `cf-ray` suffix of each record is stated, so that a pass at SJC is not read as a pass at IAD.

## What a pass does not show (Rule 91)

- The offline check is a model of the platform in five worlds. It shows the code is right in each, not which one is real.
- Only `/fd` is asked live for the refusal: one route of the six that forward the client's query, four spellings.
- DC1 asks two routes at the edge the runner lands on; only DC3 sees the page's edge.
- The vendor's own ACAO is an inference from two header values this repository cannot set. The vendor was not asked directly with a key.
- Vendor-call volume after the key change is modelled (a warm platform fill serves the upstream fetch), not measured.
- The 32 other call sites were not each exercised live.

## Result (filled in as each condition runs)

- Commits: `3cbe17e7` (this CC-CMD, the one for the dead twin, the pointer on the July KV one), `9fc814e6` (the fix in `src/cache-helpers.js`, the live refusal step and the offline check in `deploy.yml`, `guards.yml`, four scripts and their recorded runs).
- Deploy run: 47278096618, success (job 144856670106, 06:01:13Z to 06:32:21Z; steps `Deploy to Cloudflare Workers` and `STRUCTURAL 4b` success). Repo guards 47278096562 and Workflow YAML Gate 47278096656 on the same commit: success.
- DC1: **PASS, at SEA only.** Run 47282560356 (dispatched 06:35:52Z), artifact `outbox/fd-cors-lifecycle-probe-2026-12-04T0636Z-47282560356.json`. `node outbox/relay-cache-key-dc1-assert-2026-12-04.mjs <artifact>` exits 0: `P1 complete=true; coverage: checked 23 of 23 requests`, `P2 13 of 22 relay requests were answered from the cache`, `P3 0 of 13 HIT(s) without the relay stamp or with access-control-allow-origin other than *`, colo SEA. All nine `/fd/matches` answers of the lifecycle (A1 to A9) carry `x-field-proxy: relay-fd`, `x-cache-ttl: 60` and ACAO `*`; the six misses took 1115 to 2439 ms and the twelve hits 17 to 150 ms; the request past the 60 s TTL (A9, 70 s) was a miss again. The assertion is committed with its proof, `outbox/relay-cache-key-dc1-assert-proof-result-2026-12-04.{txt,json}`: 11 of 11 scenarios as declared (the three real artifacts pass; one stamp removed, one ACAO set to `http://localhost`, zero hits, a partial coverage line, an incomplete artifact, usage errors each fail; a hit on another origin is not counted) and 9 of 9 edits of the assertion broke exactly the scenarios declared for them, on the first run. **This is a regression check, not the proof:** SEA and SJC already passed before the fix (runs 47268889935 and 47266337249: 13 and 9 stamped hits).
- DC2: **PASS.** `outbox/live-verify-47278096618.md` (commit `983fd008`) line 18 reads `coverage: checked 4 of 4 requests, 4 of 4 refused (attempt 1 of 3)`; each of the four spellings answered `400/fd-reserved-param/acao=*`; the `STRUCTURAL 4b` step (step 157) is green.
- DC3: **not shown yet.** First dispatch, jubilant-bassoon run 47282563607 (06:35:53Z, `reps=5`): every answered `/fd/` request was at **LAX**, not at IAD where the failure was measured, so the run cannot show the fix. What it does show at LAX: 0 of 17 `/fd/` requests failed (10 responded, every one status 200 with `x-field-proxy: relay-fd` and ACAO `*`; 7 had no outcome when their capture window closed); each of the 5 f02 loads sent exactly one `/fd/` request (the boot fix live); 5 of 5 f02 loads had no failed request outside SOFT_FAIL_DOMAINS; 4 of 5 got an answer inside F02's window. The assertion as first committed (C4: every f02 load answered) read FAIL on the fifth, whose answer was still pending 1003 ms after its request went out, F02's window closing there (a cache miss costs 1115 to 2439 ms, DC1's artifact). Investigated, then revised in jubilant-bassoon `66420f47` with its own mutation proof (20 of 20 scenarios and 16 of 16 mutants as declared on the first run). The first reading is kept in `outbox/relay-cache-key-dc3-lax-first-reading-2026-12-04.txt` there; the revised reading of the same artifacts, `...-lax-second-reading-...txt`, passes all six checks and ends `INCONCLUSIVE` (exit 3: no answered request at IAD). A second dispatch, run 47283805542, is in flight.
