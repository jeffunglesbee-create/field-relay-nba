# CC session 2026-12-04 — the intermittent `/fd/matches` `net::ERR_FAILED`: `relayFetch` stores its own answer under a key the platform's cache fill never writes

**Date:** 2026-12-03 about 22:00Z to 2026-12-04 (relay commits 22:09Z to 06:50Z; DC3, section 5, was read at IAD by a page probe dispatched at 08:06Z).
**Spec:** `docs/CC-CMD-2026-12-04-relayfetch-cache-key.md` (this repo), which answers Task 2b of jubilant-bassoon `docs/CC-CMD-2026-12-04-layer3-adjacent-client-defects.md` (Section 2). Task: the owner's standing *"Fix all reds: decisions: Go with Claudes best recommendations and state what they are"*; the failure was first read by the client's Layer 3 page probe (jubilant-bassoon `layer-suites-probe.yml`, run 47261068445).
**Commits of this session in this repo, in order** (other sessions' commits interleave and are not claimed, among them `86fd744e`, `c056a4ce`, `8fe43191` and the BSD probe `76c40c22`):

| commit | time (Z) | what |
|---|---|---|
| `2418ed83` | 12-03 22:09 | docs: CC-CMD for Layer 2's Courier hop (`error code: 1042`) |
| `bafde3b3` | 12-03 22:09 | docs: addendum to the NBA CDN 403 CC-CMD, a fourth `/liveData/` reader (the client's NBA standings leg), three answers measured 2026-12-03 |
| `081b0441` | 12-03 23:53 | ci: Datamuse egress probe (workflow, script, mutation harness and its log) |
| `29eb7870` | 12-03 23:57 | docs: the Datamuse CC-CMD and a pointer on the 07-12 one |
| `2d5725f4` | 12-04 04:24 | ci: `fd-cors-lifecycle-probe.yml` (dispatch only), the premise for the `/fd/matches` failure |
| `ff87451b` | 12-04 04:45 | ci: the same probe, extended to ask what a cut miss leaves in the cache |
| `3cbe17e7` | 12-04 05:58 | docs: the CC-CMD for this fix, one for the dead twin `relayFetchAwaited`, a pointer on the July KV one |
| `9fc814e6` | 12-04 06:01 | **fix:** `relayFetch` and `relayFetchAwaited` store the answer under `relayCacheKey(targetUrl)`; the reserved marker is refused (`src/cache-helpers.js`, two workflows, four scripts, their recorded runs) |
| `6a10b7eb` | 12-04 06:50 | docs: DC1 and DC2 read PASS on the deployed fix; the DC1 assertion committed with its proof |

The deploy is run 47278096618 (success, job 144856670106, 06:01:13Z to 06:32:21Z; `Repo guards` 47278096562 success, 73 of 73 steps; `Workflow YAML Gate` 47278096656 success). The commit that carries this entry is docs-only: no `src/**`, no deploy.

## 1. Result

| | before | after |
|---|---|---|
| The page probe at IAD (jubilant-bassoon run 47261068445) | 13 `/fd/` requests seen across two probes, 9 got an outcome and all 9 failed: `net::ERR_FAILED`, `corsError AllowOriginMismatch`, wire status 200, `cf-cache-status HIT`, `access-control-allow-origin: http://localhost`, no `X-FIELD-Proxy` | **IAD, run 47294613974 (after the fix): 0 of 17 `/fd/` requests failed, 11 responded, all status 200 with `x-field-proxy` and ACAO `*`; 5 of 5 F02 loads clean; the DC3 assertion exits 0 (section 5).** The pages probes that landed elsewhere read INCONCLUSIVE by design: LAX (run 47282563607) 0 of 17 failed, SEA (run 47283805542) 0 of 16, MSP (run 47293712033) 0 of 17 |
| The relay's own probe, 22 stamped hits of 22 at SJC and SEA | same | DC1 PASS at SEA, LAX, MSP and IAD: every cache HIT carries `x-field-proxy` and ACAO `*` (P3: 0 of 13 HITs unstamped, at each) |
| A request carrying the reserved parameter | no marker existed; the parameter was forwarded upstream like any other | DC2 PASS: 4 of 4 spellings refused `400/fd-reserved-param`, ACAO `*` |

The fix is **correct under both candidate mechanisms** (the platform's fill lands after the relay's put, or the relay's put does nothing while `match` still sees the fill), so it did not wait for the mechanism. The mechanism at IAD is not proven (section 5).

## 2. What was built

**Probe block, from the base commit, before any code** (`9472a8fc`; the block is in the CC-CMD): 33 `relayFetch` call sites, 0 callers of `relayFetchAwaited`, 2 of `relayFetchKV`, 0 hits of the marker in the four sibling repos, no line of this repo sets an ACAO of `http://localhost` or an Allow-Methods of `GET`.

**The change.** `relayFetch` and `relayFetchAwaited` store the answer they built under the target URL plus `__field_relay_key=1`; the upstream fetch still asks the bare URL with the same `cf` options (Rule 78: the vendor call pattern is not touched). A target URL that already carries the marker, in any spelling `URLSearchParams` decodes to that name, is refused with 400, `X-RELAY-Error: <source>-reserved-param` and CORS `*`, before anything is read or fetched. Not changed: `wrangler.toml`, crons, routes, the 33 call sites, `relayFetchKV`, TTLs, `Cache-Control`, the vendor headers forwarded.

**The gates.** `scripts/check-relay-cache-key.mjs` (53 assertions over five platform worlds, run against the real module) and its mutation harness `scripts/mutate-relay-cache-key.mjs`; `scripts/check-relay-reserved-param-live.mjs` (asks the deployed relay for four spellings) and `scripts/mutate-relay-reserved-param-live.mjs`; a step in `guards.yml` and two in `deploy.yml` (the offline check and `STRUCTURAL 4b`, the live refusal). Nothing else in either workflow.

**The probe.** `fd-cors-lifecycle-probe.yml` (dispatch only) reads the lifecycle of `/fd/matches` and `/fpl/fixtures` through the relay at whatever edge the runner lands on and commits one artifact per run (`outbox/fd-cors-lifecycle-probe-2026-12-04T*Z-<run>.json`). The Datamuse egress probe and the Courier hop CC-CMD are two other reds this session's reads turned up on this repo (section 6).

## 3. Premises (Rule 100), each tried before it was believed

| premise | the one command | result |
|---|---|---|
| The failing request fails on the network | the 9 failed records in the page probe's two artifacts | **Refuted.** wire status 200, `cf-cache-status HIT`; the browser refused the answer's CORS headers |
| The answer carries the relay's headers | the same 9 records | **Refuted at IAD.** ACAO `http://localhost`, Allow-Methods `GET`, no `X-FIELD-Proxy`; none of those values can be set by this repo, so `relayFetch` did not build that answer |
| A cache HIT is the answer `relayFetch` built | every HIT row of the SJC and SEA artifacts: stamp and ACAO `*` | **Held at SJC and SEA (22 of 22), refuted at IAD (9 of 9 unstamped).** Edge-dependent |
| `caches.default` does nothing on this Worker (07-08 CC-CMD) | the same two artifacts | **Contradicted for `fd` and `fpl` at SJC and SEA.** July's Kali observation is not refuted (its route has been offline since 2026-09-23) |
| A client cannot make the relay write the marker | a read of the six routes that forward the client's query | **Refuted at build time, before the first deploy:** a client could send the marker and make its own upstream URL equal another request's relay key. Fixed by refusing it |
| The change moves the Odds API ledger | D1: `odds_reconcile_state` by site | negligible, measured: `oddsProxyRoute` has 1 row ever |

## 4. Tests, and what they were first unable to see (Rule 90)

- **The check against the helper as it was:** with the pre-change module, 33 of 51 assertions passed in the first version and 33 of 53 in the final (`outbox/relay-cache-key-check-original-2026-12-04.txt`, `...-run2.txt`): the checks fail where the old behaviour is wrong.
- **The harness proves itself.** `mutate-relay-cache-key.mjs`: 17 of 17 mutants matched their declared failing set on the first run, 22 of 22 on the second after the refusal assertions and mutants M17 to M21 were added; every assertion is failed by at least one mutant (53 of 53). Four copies of the harness, each with one deliberate defect, behaved as the header declares (a wrongly emptied declaration exits 1, a non-unique anchor exits 2, a mutation that changed nothing exits 2, a declared id that passed exits 1); the engine of each copy is byte-identical to the final file (`outbox/relay-cache-key-harness-meta-2026-12-04.txt`).
- **The live refusal check:** 14 of 14 stub cases as declared; 13 of 13 mutants; four harness self-defects (`outbox/relay-reserved-param-live-2026-12-04.txt`). Two declarations were corrected before the first run, on re-deriving them from the mechanism.
- **The probe's own harness:** 24 of 24 runs as declared (23 mutants and a control), then 46 of 46 (45 and a control) after the cut-miss arms were added (`outbox/fd-cors-mutation-result-2026-12-04*.txt`).
- **The DC1 assertion** (`outbox/relay-cache-key-dc1-assert-2026-12-04.mjs`) existed only in scratch when the first reading was taken; it is now committed with its proof, `outbox/relay-cache-key-dc1-assert-proof-result-2026-12-04.{txt,json}`: 11 of 11 scenarios as declared (three real artifacts pass; a removed stamp, an ACAO of `http://localhost`, zero hits, a partial coverage line, an incomplete artifact and usage errors each fail) and 9 of 9 edits of the assertion broke exactly the scenarios declared for them, on the first run.
- **The DC3 assertion** (jubilant-bassoon `outbox/relay-cache-key-dc3-assert-2026-12-04.mjs`) read FAIL on its first real input (run 47282563607, check C4: every F02 load answered). Investigated before anything changed: the fifth load's one request left at data-ready + 2997 ms and F02's window closes at + 4000 ms, 1003 ms later, while a relay cache miss took 1115 to 2439 ms (6 of 6) and a hit 17 to 150 ms (12 of 12) in relay probe run 47282560356. The declaration "every load answered" was wrong about the mechanism; the page and the relay were not. C4 is now "at least max(1, min-reps minus 2) F02 loads responded" (five loads 12 s apart cross at most one 60 s cache lifetime), revised in jubilant-bassoon `66420f47` with its own proof (20 of 20 scenarios and 16 of 16 mutants as declared on the first run); the first reading is kept there. Its second real reading, at IAD, passed (section 5).

## 5. What is verified, and what is not (Rules 61, 74, 91)

**Verified.** DC0 offline (above); DC1 at four edges; DC2 on the deploy run; DC3 at IAD (next paragraph); the deploy and both guard workflows green.

**DC3 at IAD: PASS.** jubilant-bassoon `layer-suites-probe` run 47294613974 (dispatched 2026-12-04 08:06Z, head `366c94a6`, success), every `cf-ray` suffix IAD, the edge where the failure was measured. The command, from jubilant-bassoon:
`node outbox/relay-cache-key-dc3-assert-2026-12-04.mjs --min-reps 5 --require-colo IAD outbox/layer3-attribution-probe-2026-12-04-47294613974-1.json outbox/layer3-dom-probe-2026-12-04-47294613974-1.json` exits 0: 5 of 5 F02 loads clean, 17 `/fd/` requests of which 0 failed, 11 responded and 6 had no outcome; the 11 that responded were all status 200 with `x-field-proxy` and ACAO `*`. The contrast is the same assertion on the pre-fix IAD run 47261068445, which exits 1: 9 of 13 `/fd/` requests failed and 0 responded. The workflow does not choose the runner's edge, so the page probe was dispatched one at a time until a run's `cf-ray` colo was IAD: attempt 1 (run 47293712033) landed at MSP and read INCONCLUSIVE with all six checks passing (0 of 17 failed), attempt 2 landed at IAD. The three blocks, pasted by the shell and not retyped, are jubilant-bassoon `outbox/relay-cache-key-dc3-iad-hunt-2026-12-04.txt`. The assertion's exit codes are 0 a pass at IAD, 1 a failure to investigate, 3 a run at another edge.

**Not shown.** (a) The mechanism. The premise that the platform's fill under the bare vendor URL is what a later request hit at IAD is a design reading, not a measurement; the fix holds under both candidate mechanisms, which is why it did not wait. (b) That the failure recurs at IAD under the old code today: the fix cannot be taken out to ask, and the pre-fix reading is one run. (c) A second IAD reading. One run at IAD after the fix is one reading of an intermittent failure; a later IAD reading that fails reopens this (Rule 77). (d) What the old helper did at IAD beyond that run: the relay's own probe was never run at IAD before the fix, so DC1's IAD reading is a post-fix reading and not a before-and-after. (e) Only `/fd` was asked live for the refusal, one route of six. (f) Vendor-call volume after the key change is modelled, not measured. (g) The vendor's own ACAO is an inference from two header values this repository cannot set. (h) The other 32 call sites were not each exercised live.

## 6. Rule 65 integration state

- **Relay contract.** No response field changed. Two behaviours changed: every `relayFetch` caller stores under the new key (cold for one TTL after deploy), and the routes that forward the client's query (`/fd`, `/nhl`, `/atp`, `/bdl`, `/espn-gambit`, `/espn-summary`) answer 400 with `X-RELAY-Error: <source>-reserved-param` to a request carrying `__field_relay_key`.
- **Client consumer.** The page's plain GET of `/fd/matches`. Nothing in the four sibling repos sends or reads the marker (0 hits at the base commit).
- **Integration status.** Relay side VERIFIED (DC0, DC1, DC2). Page level at the failing edge VERIFIED once (DC3 at IAD, run 47294613974); the mechanism and a second IAD reading are not shown (section 5).
- **Known mismatch, resolved.** The client CC-CMD's earlier probe read ACAO `*` on `/fd/matches` and the IAD page probe read `http://localhost`: the two readings were taken at different edges (premise 3).

**The two other reds this session's reads turned up on this repo.** `docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md` (OPEN: Datamuse's CloudFront answers the Worker's egress 403, so `/datamuse/words` is 502 on every call; one owner decision; nothing in `src/` changed) and `docs/CC-CMD-2026-12-03-courier-layer2-hop-1042.md` (FILED, not dispatched: one compatibility flag in `workers/field-deploy/wrangler.toml`, which this repo's CLAUDE.md puts behind the owner). The dead twin has its own CC-CMD, `docs/CC-CMD-2026-12-04-relayfetch-awaited-dead-code.md`, written to be built once DC3 is settled so that the two changes are not read together (Rule 87.4: it is the second CC-CMD, not a carry-forward). DC3 is settled as of section 5; this entry does not build it.

## 7. What went wrong on the way (Rule 77)

- The first DC3 reading failed on a declaration of mine that was wrong about the mechanism (section 4). Read before anything changed, not explained away.
- The command the CC-CMD's DC1 names existed only in a scratch directory when the first DC1 reading was taken; committed in `6a10b7eb` with its proof (section 4).
- The DC3 assertion's INCONCLUSIVE line for run 47293712033 reads "10 of 17 /fd/ requests were not answered at IAD". The 10 is the requests that responded at another edge; the 7 with no outcome are not in it, so the sentence reads as a larger statement than it counts. The script is unchanged (Rule 69): a wording fix would need its 16-mutant table re-run. Recorded in jubilant-bassoon's session incidents table.
- While reading `src/index.js`, this session printed two hardcoded vendor credentials into its own tool output once, by accident (a football-data token and a BDL API key fallback literal). Nothing was committed, copied into an artifact or sent anywhere, and the values are not repeated in this repository. Existence is flagged to the owner below.
- The local sweep of the repository's check scripts on the final tree ran 161 of 162 clean; the one that did not is `scripts/check-archive-date-keying.mjs`, which exits 1 here with `RELAY_SHARED_SECRET must be set; a guard that cannot read does not pass` (re-run 2026-12-04). That secret is not available in the sandbox and was not sought; the script runs in `guards.yml` and `deploy.yml`, and `Repo guards` 47278096562 passed on the fix commit.

## 8. For the owner

1. **Nothing to decide for DC3.** It is read at IAD (section 5). A later IAD reading that fails reopens it.
2. **The 07-08 KV decision** (`docs/CC-CMD-2026-07-08-afl-kali-kv-cache.md`) rested on "`caches.default` silently does nothing". That premise is contradicted for `fd` and `fpl` at two edges (section 3); a pointer is on that document, and the per-source decision stays yours.
3. **Datamuse** needs your decision (Rule 45: what to do about a source that blocks the Worker's egress); the Courier flag is the other owner-gated item.
4. **Hygiene, existence only:** `src/index.js` carries a hardcoded football-data token and a BDL API key fallback literal. Whether `check-exposed-secrets` tracks either by hash was not verified.
