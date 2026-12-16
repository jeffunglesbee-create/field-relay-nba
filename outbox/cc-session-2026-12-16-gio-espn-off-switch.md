# Session 2026-12-16: GIO Phase 5, the ESPN-off switch (the BSD fallback read on the deployed Worker)

**Scope.** `field-relay-nba` (route, check, verifier, workflow, CONTRACTS.md) and `jubilant-bassoon` (its byte-identical copy of CONTRACTS.md only). The lab (`field-laboratory`) is not changed: its parity check calls the relay's `handleV2GioRoute` without the new argument and without `_espn`, so the default (closed) is what it exercises.
**HEAD progression.** Relay `93833be` (start) to the three commits that carry this file (route and check; verifier and workflow; records). Client `813072c` (start, after fast-forwarding 18 commits) to the one commit that carries the CONTRACTS.md copy. **Commit and push:** held for the owner's separate approval; nothing here has run on a runner or on the deployed Worker.
**CC-CMD.** `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 11, added (BUILD-ON-A: section 10 and `outbox/cc-session-2026-12-15-gio-source-resilience-phase3.md` section 8.1 record the switch as "proposed, not built"; both are updated to point here, nothing in them is undone).
**Owner order.** "Yes, build the ESPN-off switch" (2026-12-16), in answer to: the ESPN-switched soccer live read needs a Worker-side switch that turns ESPN off for a read; build it, or leave the live read of the BSD fallback staged.

## What was built

| change | where |
|---|---|
| `?_espn=off` on `GET /v2/gio`: from an allowed caller, ESPN's summary request is not sent for that read (`summaryAttempted` stays true, `summaryOk` false: the object a real ESPN refusal gives). The slate, the archive, the NHL's own documents and BSD are read as always. | `src/gio-v1.js` `handleV2GioRoute` |
| The gate is a dependency, `espnOffAllowed(request)`, default `() => false`, so a caller that does not wire it cannot open the switch. `index.js` passes `mcpBearerMatches(req?.headers.get('Authorization'), env)`: the admin bearer (`FIELD_MCP_SECRET`), which fails closed on an unset or empty binding. | `src/gio-v1.js`, `src/index.js` (the one route line, argument added after `corsHeaders`) |
| Refusals come before any upstream work: the switch present and not allowed is `401 {"ok":false,"error":"espn-off switch not authorized"}`; allowed with a value other than `off` is `400 {"ok":false,"error":"_espn must be 'off' or absent"}`; both `Cache-Control: no-store`. An unauthorized caller gets 401 before its value is looked at. | `src/gio-v1.js` |
| A switched read is `200`, `Cache-Control: no-store`, header `X-FIELD-Espn-Switch: off`. The body carries no marker. | `src/gio-v1.js` |
| 8 new rows (X1 to X8) and 15 new mutations (M84 to M98); seven existing mutations gained declared red rows (below). Rows total 128 to 136; mutations 83 to 98. | `scripts/check-gio-v1.mjs` |
| The live verifier reads the switched game and three refusals, and its self-test and mutation script cover them: 15 new self-test cases, a run with no bearer, the requests sent to the letter, a case that pins which game is switched; mutations 52 to 85. | `scripts/v2-gio-soccer-live-verify.mjs`, `scripts/mutate-v2-gio-soccer-live-verify.mjs` |
| `FIELD_MCP_SECRET` passed to the one step that reads. | `.github/workflows/v2-gio-soccer-live-verify.yml` |
| The request-side contract, in both repos' `CONTRACTS.md` (byte-identical, `cmp` rc 0 after the edit). | `CONTRACTS.md` (relay and client) |

## Decisions I made, for the owner to veto

1. **The gate is the admin bearer, not the shared relay secret.** `docs/CC-CMD-2026-10-23-unauthenticated-odds-spend-routes.md` lines 88-89 record the 10-14 ruling: gating with a published credential is worse than leaving the route open, and `mcpBearerMatches` exists for that. `RELAY_SHARED_SECRET` rotation is still OPEN: the CC-CMD's Status line (`docs/CC-CMD-2026-08-25-rotate-relay-secret.md`, step 3 is the owner's dispatch) says so, `gh api .../workflows/rotate-relay-secret.yml/runs` returned no run on 2026-12-16, and `check-exposed-secrets.mjs` reads `RELAY_SHARED_SECRET: at most 33 occurrence(s)` where the rotation's done condition is `at most 0`. So the shared secret cannot be the gate.
2. **A request parameter and a header, not an environment variable.** An environment switch would sit on for every reader until someone turned it off and needs a binding or variable change (`wrangler.toml` is not to be touched). The parameter is per read, in the URL (so a URL-keyed cache can never hand a switched object to an ordinary reader), and `no-store` besides.
3. **The marker is a response header, not a body field.** A body field changes the `field.gio.v1` contract, the lab's `checkGio`, the parity and the client's copy for a path no client can reach (no client holds the bearer). The cost: a body saved without its headers cannot be told from a real ESPN outage. The verifier records the headers in its artifact.
4. **Unknown or wrong requests are refused, not ignored.** A `_espn` that is not allowed is 401, never a normal read, so a verifier cannot take an ordinary read for a switched one; a value other than `off` is 400.
5. **The switch leaves out ESPN's summary for every sport, not only soccer.** For an NHL game it leaves out the ESPN summary and keeps the NHL's own documents. Only soccer is read live by the verifier.

## Premises, and the one command that tried to refute each (Rule 100)

| premise | command or evidence | result |
|---|---|---|
| The shared relay secret may gate the switch | read the ruling (`grep -n "published\|10-14 ruling" docs/CC-CMD-2026-10-23-unauthenticated-odds-spend-routes.md`), the rotation CC-CMD status, the rotate workflow's runs (none) and the exposed-secrets ratchet (33, not 0) | **refuted**: published, rotation not run; the admin bearer is used |
| A runner holds `FIELD_MCP_SECRET` and the Worker accepts it under `mcpBearerMatches` | `gh api .../workflows/identity-mismatches-probe.yml/runs`: run 45059147244, `workflow_dispatch`, success, 2026-11-22, against `/identity/mismatches`, gated by `mcpBearerMatches` since 2026-10-29 | held for 2026-11-22; **not re-tested today**; the live read is the test (STAGED) |
| A switched body equals a real ESPN refusal's | row X1: `deepEqual(strip(switched), strip(S6 refusal))`, `assembledAt` removed | held, SIMULATED ESPN |
| The call site passes the real admin check | rows X7 (text of the one route line) and X8 (the real `mcpBearerMatches`, cut out of `src/index.js` and run over nine headers and five envs) | held |
| No wrapper rewrites `Cache-Control` | `grep -n -i "cache-control" src/provenance-stamp.js` (no match) and read `stampProvenance`: it adds `X-FIELD-*` and re-wraps the same body | held by reading; the live read asserts the header (STAGED) |
| Skipping the summary makes BSD fire | `bsdVenueNeeded` reads the city from ESPN's summary alone (`src/gio-bsd.js:35-39`); rows X1, S6 | held, SIMULATED |

## Verified here, with coverage

- `node scripts/check-gio-v1.mjs`: PASS, 136 rows (128 before). X1 to X6 call the real `handleV2GioRoute` over the real BSD fixtures with a stand-in ESPN that **answers**, so a summary not sent is the switch and not an outage; X7 and X8 read `src/index.js`. Coverage printed by the script: 27 of 27 request combinations; the route wiring in `index.js` is read as text and not run; the live Worker is not covered.
- `node scripts/check-gio-v1.mjs --mutate`: 98 of 98 caught (83 before). Each of M84 to M98 was caught on exactly its declared rows (the harness fails on a wrong red set), and each anchor was unique and applied. **Seven existing entries gained declared rows** (M13 +X2; M53 +X1 X2; M58 +X2; M62 +X2; M63 +X1; M65 +X1; M66 +X1): the new rows read the same code paths, so those older breaks now turn them red too; each was reasoned before it was edited (for example, M63 removes the fallback, so the switched read asks BSD for nothing and X1 fails).
- `node scripts/v2-gio-soccer-live-verify.mjs --self-test`: PASS; the switch section adds 15 relay modes, each a single wrong behaviour whose exact red set is asserted (ignored switch, cacheable read, no header, ESPN still in the object, BSD asked but unanswered, another game, another identity, city credited to ESPN, city missing, an open gate, a value read as `off`, cacheable refusals, 403 for 401), a run with no bearer (zero switch requests sent), the requests sent to the letter (`off`, `off`, `off`, `on`; the bearer on the first and last only, a labelled wrong one on the second), the bearer's absence from the artifact, and the pick of the game (a first game whose ordinary read failed is skipped).
- `node scripts/mutate-v2-gio-soccer-live-verify.mjs`: 85 of 85 caught. The first run left one survivor (the switched game taken from a failed ordinary read); a case that pins the game closed it.
- Gates run locally, all rc 0: `node --check src/index.js` and `src/gio-v1.js`, `check-route-shadowing`, `check-imports-resolve`, `check-route-provenance`, `check-do-cors`, `check-no-fabricated-values`, `check-brace-balance`, `check-bsd-field-absence`, `bsd-param-guard`, `check-exposed-secrets`, `check-no-bdl`, `check-workflow-if-eval`, `check-workflow-timeouts`, `check-ancestor-guard-census`, `workflow-yaml-check` (280 files, 0 failing), `check-push-lands`.

## NOT verified

1. **Nothing has run on a runner or on the deployed Worker.** `guards.yml` (which runs `check-gio-v1` and its `--mutate`), `deploy.yml` and the `CONTRACTS.md identity check` have not run on these commits.
2. **The switch on the deployed Worker.** That `FIELD_MCP_SECRET` in the relay repo's secrets equals the Worker's binding (last evidence: run 45059147244 on 2026-11-22), that `BSD_API_TOKEN` reaches BSD from the Worker, that Cloudflare leaves `no-store` and the header alone, and that a real ESPN-less read looks like the simulated one. The verifier is the test.
3. **The real edge cache** holding a BSD answer for 300 s (unchanged from Phase 3).
4. **`index.js` is not executed by any check**; X7 and X8 read its text and run one function cut out of it. The live read exercises the route line.
5. **The lab** was not re-run against the new relay code. Its parity (`gio-parity.yml`) clones the relay's `main` and does not send `_espn`; it should not change, and I did not run it.
6. **The switch for the NHL** (ESPN summary left out, the NHL's own documents kept) is covered by no row and no live read.
7. **A transient the relay showed before:** 3 of the first 13 reads in the Phase 4b session answered `identity.bsd: lookup_failed` (cause unknown, not investigated). A switched read that lands on one reads `bsd_asked_and_answered` false and the run goes red; the answer is to read again and, if it recurs, investigate it as its own item. There is no retry in the verifier (no fallbacks).

## STAGED, with unblock criteria (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| Push of the relay commits and the client `CONTRACTS.md` commit (push deploys the Worker: `deploy.yml`, `src/**`) | the owner's separate approval | the owner says yes | `git merge-base --is-ancestor HEAD origin/main` in each repo; `deploy.yml` run `success`; `CONTRACTS.md identity check` success on both repos (it compares `main` of each, so it is red between the two pushes: push the client first, then the relay, or re-run it) |
| The live read with ESPN left out | the deploy | `v2-gio-soccer-live-verify.yml` dispatched after the deploy | `outbox/v2-gio-soccer-live-verify-latest.json` has `ok: true`, `switch.read.ok: true`, 3 of 3 `switch.refusals` `ok: true`, every `checks.switched_*` and `checks.switch_refusals_*` true, `checks.switch_secret_present` true; its `coverage.text` ends `the switch: 1 switched read of espn:<id> and 3 refused requests` |
| `switch_secret_present` false | `FIELD_MCP_SECRET` not in the relay repo's secrets | the owner adds it (`request_credential` cannot write a repo secret) | the same artifact, `switch_secret_present: true` |
| A switched read of an NHL game, and the real edge cache | no row, no verifier path | a separate CC-CMD if wanted | not filed; stated here, not a promise |

## Integration state (Rule 65)

- **Relay contract:** `GET /v2/gio?sport&date&event&_espn=off` with `Authorization: Bearer <FIELD_MCP_SECRET>`; response and refusals as in the table above; `CONTRACTS.md` updated, the client copy byte-identical.
- **Consumer:** `scripts/v2-gio-soccer-live-verify.mjs` (the only one; no browser client holds the bearer).
- **Status:** BUILT and TESTED here (SIMULATED ESPN, real BSD fixtures); UNTESTED end to end; not pushed.
- **Known mismatches:** none known; the first real read decides.

## Files

`src/gio-v1.js`, `src/index.js`, `scripts/check-gio-v1.mjs`, `scripts/v2-gio-soccer-live-verify.mjs`, `scripts/mutate-v2-gio-soccer-live-verify.mjs`, `.github/workflows/v2-gio-soccer-live-verify.yml`, `CONTRACTS.md` (relay and client), `docs/CC-CMD-2026-12-14-v2-gio-route.md` (section 11, and a pointer in section 10), `outbox/cc-session-2026-12-15-gio-source-resilience-phase3.md` (a pointer in section 8), `HANDOFF.md`, this file.
