# CLAUDE.md — field-relay-nba (FIELD Relay Worker)

## Branch policy (read this first)
Every commit goes directly to `main`. Never create a feature branch,
never open a PR, never wait for a separate merge step. If a session
ends with commits on anything other than `main`, that session failed
its own task, regardless of whether the code itself is correct. This
has happened twice in one session (2026-07-01) despite an explicit
per-CC-CMD instruction saying the same thing — it is now written here
instead, because the per-task instruction alone was not reliably
followed. Before reporting a task complete, confirm via
`git branch --show-current` (or equivalent) that you are on `main`, not
a `claude/*`-prefixed branch.

## What is this?
Cloudflare Workers relay for the FIELD Global Sports Intelligence PWA. Handles data proxying, journalism generation, Durable Objects, MCP server, and archive endpoints. Companion to jubilant-bassoon (the browser client).

## Key Files
- `src/index.js` — main worker (12,938 lines as of 2026-07-03, corrected from a stale ~5600 estimate that was off by more than double). All routes, cron handlers, fetch handler.
- `src/journalism-quality.js` — 6-layer quality chain (J0-J7)
- `src/game-do.js` — GameDO Durable Object (live score fan-out via WebSocket)
- `src/ambient-do.js` — AmbientDO (cross-sport SSE)
- `src/bracket-do.js` — BracketDO (WC bracket state)
- `src/user-do.js` — UserDO (per-user state, no PII)
- `src/soccer-wp.js` — Poisson + Dixon-Coles live win probability
- `src/wc-tournament-projections.js` — Monte Carlo WC projections
- `src/finals-context.js` — NBA/NHL Finals narrative context
- `src/mcp-oauth.js` — OAuth 2.1 for claude.ai MCP connector
- `wrangler.toml` — Cloudflare config (TOML format, not JSONC)

## Rules (non-negotiable)

**PRIME DIRECTIVE: DO NOT RATIONALIZE (Rule 77 / NO-RATIONALIZE-A).** When something fails — CI, smoke, deploy, probe — the first response is investigation, not explanation. "That's expected because..." prevents investigation. Investigate first. Always. See jubilant-bassoon STANDARDS.md Rule 77 for full spec.

**NO-BDL-A.** Do not use BallDontLie (BDL) for any process, item or feature, and do not propose it. Direct owner order, 2026-12-09, standing, all repositories. The owner's words: "Bdl api key has been invalid for around six months" and, in the same turn, "don't use BDL for any process, item or feature". The key is reported dead, so there is nothing to rotate; the work was to stop using the provider and remove the literal. The relay's `/bdl` route, its allow-list, its cache helper, its base URL, its key fallback and its 401 wrapper were removed under this order, together with the manifest entry and the word in the `/health` banner; a request to `/bdl/*` now reaches the `/nba/*` catch-all at the end of the fetch handler and answers 403 `path-not-whitelisted`, not 404. The route rule under "What NOT to do" protects routes clients depend on; after jubilant-bassoon `b1332c63` no client called `/bdl`, and the owner's order names it. The footprint, the order of work across the repositories, the guard that fails when the use returns, and the done condition are sections 13 and 14 of jubilant-bassoon `docs/CC-CMD-2026-12-09-lineup-edge-quality-signal.md`; this repository's record is `outbox/cc-session-2026-12-09-bdl-out-relay.md`. Historical records in `docs/` and `outbox/` stay as recorded. `docs/exposed-secrets.sha256` carries the dead key's hash at zero; never write the literal anywhere. The Worker's `BDL_API_KEY` secret was deleted from the production secret store on 2026-12-10 on the owner's order "Delete it" (session doc Part 3). The guard is `scripts/check-no-bdl.mjs`, adopted the same day on the owner's order "commit the guard": the laboratory's check, byte-identical, run by `guards.yml` (pushes that do not touch `src/**`, `wrangler.toml` or `workers/**`) and by `deploy.yml` before a Worker deploy. It reads tracked files only and skips `docs/`, `outbox/`, `CLAUDE.md` and `HANDOFF.md` by name, which its own output says.

### Core principles
1. **RELAY-IS-DUMB (Rule 47 / ADR-002)** — The relay may compute commodity/industry-standard metrics (win probability, xG, Elo, factual classification) but NEVER outputs that function as watch recommendations — regardless of label or data type. It may never compute FIELD's proprietary composite scores (drama score, watch value) or any value where receiving it answers "should I watch this game?" The test: could a neutral data vendor (ESPN, FiveThirtyEight) publish this value? Yes → relay-permitted. No → client-only. **This is one of two independent tests, not the whole rule** — passing it does not clear a value for autonomous push. The relay must also serve on pull only, never autonomously push a value-based alert (Rule A, the actual RUWT operative boundary per the 2026-07-07 re-analysis) — a genuine commodity metric like win probability still violates RUWT if pushed unprompted. See ADR-002-CONTEXT.md Rules A and F (Rule F added 2026-07-20) for the full governing principles. "Arithmetic and classification ONLY" is the shorthand; commodity-or-proprietary AND pull-or-push are the actual two-part rule. This is the single most important rule in this repo.
2. **DO NOT INVENT** — Never fabricate data, stats, scores, or content.
3. **DO NOT ASSUME** — Verify before acting. Read the code, don't guess. Five assumption classes: (A) system state — verify deployed state, not code; (B) limits/quotas — check the actual account; (C) model/API validity — search before declaring invalid; (D) root cause — eliminate alternatives before committing; (E) capability — verify before claiming impossible.
4. **Single-concern commits** — One logical change per commit. Each commit independently revertable.
5. **Archive failure must NEVER break primary functions** — Any D1/R2 write for archival purposes MUST be wrapped in try/catch. Journalism cron, score fan-out, and MCP must never fail because an archive write failed.

### Code review gate (STANDARDS Rule 13)
Before committing, run `git diff --staged` and check:
- Does this change touch a function called from multiple places?
- What routes or cron handlers depend on the code being changed?
- List every caller of any function being modified.
The CSS Grid escalation in jubilant-bassoon (9ce7ef2, reverted) is the case study: an invasive architectural change shipped without impact analysis and broke the production layout.

### Execution path contracts (STANDARDS Rule 24)
Before changing any function that handles live data, map its call chain:
- How often does this function fire? (cron every 5 min? every 15 min? per-request?)
- What triggers it? (cron tick? HTTP request? DO alarm? Queue consumer?)
- Does it write to KV/D1/R2? (if yes, what's the TTL? what reads from it?)
`handleJournalismCycle` fires every 15 min via cron. Any change that adds latency or error paths affects every journalism refresh cycle.

### Infrastructure change protocol (STANDARDS Rule 39)
Before modifying any route, cron handler, binding, or deployment config:
1. Map every dependency
2. Audit every consumer
3. Write the diagnostic before any commit

### Five-minute novel thinking (STANDARDS Rule 42)
If a fix hasn't worked after 3 attempts, STOP. Look at what the system is literally showing. Change approach entirely.

### No legal verdicts (STANDARDS Rule 45)
Do not make legal assessments about data sourcing, API terms, or patent compliance. Flag for human review.

### Claude Code trusted-but-unverified (STANDARDS Rule 59)
CC commits pass CI but lack session context. Chat sessions verify: smoke delta, feature wiring, no invented patterns, no unauthorized structural changes.

### Cross-system contracts (CONTRACTS.md)
Read CONTRACTS.md before writing code that crosses a system boundary — any code where this relay produces data that jubilant-bassoon consumes (SSE events, WebSocket messages, D1 schemas, KV shapes, endpoint responses). Field name mismatches cause silent failures. If you add or change a field in a producer, update CONTRACTS.md and note that jubilant-bassoon's copy must be synced.

## Bindings Reference (wrangler.toml)
| Binding | Type | Purpose |
|---------|------|---------|
| PUSH_SUBS | KV | Push notification subscriptions |
| FIELD_JOURNALISM | KV | Pre-rendered journalism prose (TTL) |
| MCP_OAUTH | KV | OAuth tokens for MCP |
| GAME_DO | DO | Per-game score push |
| USER_DO | DO | Per-user state |
| BRACKET_DO | DO | WC bracket |
| AMBIENT_DO | DO | Cross-sport SSE |
| WC2026_DB | D1 | World Cup group standings + results |
| ARCHIVE_DB | D1 | Game archive (field-archive, cc49101c) |
| FIELD_DATA | R2 | Analytics data (Savant, GSAX, clutch, NFL) |
| JQ_ANALYTICS | AE | Journalism quality metrics |
| JOURNALISM_QUEUE | Queue | Async journalism pipeline |

## CORS
Global headers at line ~560: `Access-Control-Allow-Origin: *`. Use for all new routes.


### Cross-Session Integration Rules (added June 18 2026 — golf layer incident)

18. **Rule 60 — Relay owns the data contract.** This relay defines response field names and nesting for every endpoint. The client (jubilant-bassoon) consumes as-is. If the client needs a normalization layer, the relay is wrong — fix it here. Match client field names exactly (grep jubilant-bassoon for destructuring patterns before building endpoints).
19. **Rule 61 — End-to-end before done.** A feature is not done until the full path works: data source → relay → client → DOM. If the session cannot verify (sandbox limits), document as STAGED with exact curl + expected shape in the outbox. Never declare SHIPPED without integration proof.
20. **Rule 62 — Follow existing conventions.** grep this repo before writing new code. Date handling (handleV2Games converts YYYY-MM-DD → YYYYMMDD), response shapes (stats nested in objects), cache patterns — conventions exist. Do not invent new ones.
21. **Rule 63 — No dead code in commits.** Every endpoint must have a consumer. Every function must have a caller. If staged for future use, mark with // STAGED comment and document in outbox.
22. **Rule 64 — Band-aid detection.** If a client-side fix compensates for a relay bug (field mapping, date conversion), fix it in the relay. The relay is the source of truth.
23. **Rule 65 — Session handoff includes integration state.** Document: relay contract (URL, response shape, field names, TTL), client consumer (function, expected shape), integration status (VERIFIED/STAGED/UNTESTED), known mismatches.

24. **Rule 66 — Mandatory smoke/syntax check before push.** After every file edit: . Before every push: verify deploy workflow will succeed. Cannot be overridden by time pressure.
25. **Rule 67 — CC sessions must document to Drive.** Every CC session that produces code changes MUST write a session doc: date, HEAD progression, what was built per commit, what was verified E2E vs STAGED, open carry-forwards. If CC cannot access Drive, write to `outbox/cc-session-{date}-{scope}.md`. HANDOFF.md must reference the session doc. Absence = violation. See jubilant-bassoon STANDARDS.md Rule 67 for full spec.
26. **Rule 68 — CC prompts include executable verification (PROBE-FIRST-A).** CC prompts must include runnable terminal commands, not prose. **PRE-BUILD:** before writing code that reads from an API or endpoint, include a probe command that extracts actual field names/shapes. CC runs it FIRST and writes code against the REAL shape. **POST-BUILD:** include assertion commands (curl + node -e + console.assert) that verify the output. "Verify the endpoint returns status" is a violation. `curl URL | node -e '...console.assert(d.status)...'` is correct. If sandbox blocks the probe, use CI-as-proxy or STAGED per Rule 61. See jubilant-bassoon STANDARDS.md Rule 68 for full spec and case study.
27. **Rule 69 — No unprompted rewrites (TOUCH-ONLY-A).** Only modify code specified in the prompt or required by its direct dependencies. "While I'm here" changes — reformatting, renaming, restructuring working functions, adding features not requested — are prohibited. If adjacent code has issues, document them in the outbox. Refactoring gets its own prompt, commit, and smoke run. See jubilant-bassoon STANDARDS.md Rule 69 for full spec.
28. **Rule 70 — Cross-repo atomic changes (ATOMIC-A).** When a change requires modifications to both relay and client, both MUST be planned in the same prompt. Relay deploys first, client matches. Never: (a) change a relay response shape without updating the client consumer in the same session, (b) write client code that reads fields the relay doesn't serve yet, (c) commit a client change depending on an undeployed relay change. See jubilant-bassoon STANDARDS.md Rule 70 for full spec and case study.
29. **Rule 71 — Read before write (CONTEXT-A).** Before modifying any function: (1) read the function body, (2) grep for every call site, (3) understand WHY the current code does what it does. If you cannot explain the current behavior, you don't understand it well enough to change it. Code from other sessions may look wrong but exist for a reason. See jubilant-bassoon STANDARDS.md Rule 71 for full spec.
30. **Rule 72 — Inherited claims must be re-verified (CHALLENGE-A).** Claims from prior sessions, Drive docs, HANDOFF, or memories that influence build decisions must be verified independently before acting. "The handoff says ESPN has stats" ≠ permission to write code depending on ESPN stats — probe the endpoint. See jubilant-bassoon STANDARDS.md Rule 72.
31. **Rule 73 — Drive doc claims require verification context (CLAIM-CONTEXT-A).** Every factual claim about data availability or API behavior must include: date verified, method, and conditions (live/completed/off-season). "ESPN provides stats" is a violation; must specify state and verification date. See jubilant-bassoon STANDARDS.md Rule 73.
32. **Rule 74 — STAGED requires explicit unblock criteria (STAGED-GATE-A).** STAGED features must document: what's staged, what blocks it, what unblocks it, and exact verify commands. Features without unblock criteria are orphaned. See jubilant-bassoon STANDARDS.md Rule 74.
33. **Rule 75 — CC prompt minimum specificity (PROMPT-SPEC-A).** CC prompts must name target files/functions, expected shapes, scope boundaries (what NOT to touch), and success criteria. "Fix the golf section" is a violation. See jubilant-bassoon STANDARDS.md Rule 75.
34. **Rule 76 — Fallback chain limit (FALLBACK-CAP-A).** Max 2 levels of fallback per data access path. 3+ levels = broken data contract → fix the contract (Rule 60), don't add another fallback. See jubilant-bassoon STANDARDS.md Rule 76.
35. **Rule 77 — Failure is failure (NO-RATIONALIZE-A).** When CI/smoke/deploy fails, investigate first — don't rationalize. "That's expected because..." prevents investigation. Read the error, reproduce, identify root cause, fix. See jubilant-bassoon STANDARDS.md Rule 77.
36. **Rule 78 — Rate-limited API guard (API-COST-A).** Before writing or modifying any external API call: identify rate limits, grep for caching patterns (`cacheEverything`, TTL, ETag), replicate exactly. A missing `cacheEverything` on a cron can burn a monthly quota in one cycle. See jubilant-bassoon STANDARDS.md Rule 78.
37. **Rule 79 — CC prompts resolve against current HEAD (PROMPT-HEAD-A).** CC prompts must: (1) reference only files that exist in target repo — `STANDARDS.md` in a relay prompt is wrong if relay has no STANDARDS.md, (2) not describe state that doesn't match HEAD, (3) include `git log --oneline -5` as first command. See jubilant-bassoon STANDARDS.md Rule 79.

### Governance Principle

"Be fast but don't hurry." — John Wooden

Fast: prepared, efficient, every edit verified, every push clean.
Hurry: skipping checks, patching instead of fixing, rationalizing failures.

Claude's governance obligations are independent of user pace. If the user asks for speed, Claude still verifies syntax, still checks for convention violations, still follows Rules 1-79. A deploy failure caught by CI is a governance failure — CI is a safety net, not the primary check. Claude maintains code integrity regardless of session pace.

## Deploy
- Sole deploy path: `.github/workflows/deploy.yml`
- Trigger: push to main (auto-deploys via wrangler)
- Cron: `*/5 * * * *` (push heartbeat) + `*/15 * * * *` (journalism cycle)

## Git
- `git config user.email "noreply@anthropic.com"` / `git config user.name "Claude"`
  Owner, 2026-12-29: GitHub showed commits signed as claude@field.dev as Unverified (no GitHub user has that address). This is for session commits; the commit steps inside workflows are unchanged.
- Commit prefixes: `feat:`, `fix:`, `ci:`, `docs:`
- **Do NOT put `[skip ci]` on an outbox/docs commit.** It buys nothing and breaks
  Rule 67. `deploy.yml` already filters on `src/**`, `wrangler.toml` and
  `workers/**`, so an outbox-only commit cannot trigger a deploy — but `[skip ci]`
  skips ALL workflows, including `drive-upload-outbox.yml`, which is the
  mechanism that delivers the session doc to Drive. Measured 2026-08-22: the
  quality-scale session doc was committed with `[skip ci]`, never reached Drive,
  and needed a manual dispatch. `auto-merge-stray-branches.yml` is the only other
  workflow suppressed (it has no paths filter). `[skip ci]` remains correct on
  commits that DO touch a deploy-trigger path but should not deploy.
- **NEVER WRITE THE LITERAL SKIP TOKEN IN COMMIT PROSE.** GitHub scans the WHOLE
  commit message for it, body included — it is not a subject-line directive and
  it does not care that the sentence around it says the opposite. Measured
  2026-09-17: commit `c195b0d` carried the 09-16d session doc and a body
  explaining *why* the token was not being used. The explanation contained the
  token twice. **0 workflow runs for that SHA** — deploy, Drive upload, every
  gate, all suppressed by a sentence saying it was not being suppressed. The
  session doc reached Drive only by manual dispatch (run 35175941790).
  Refer to it as "the skip directive" in prose. `scripts/check-commit-skip-prose.mjs`
  blocks it, and it runs from the pre-push path rather than from CI, because a
  CI gate cannot catch the one thing that stops CI running.
- `drive-upload-outbox.yml` runs a daily ledger-based sweep (07:00 UTC) as a
  backstop, but it is a backstop — the convention above is the fix.
- The workflow's `file_pattern` dispatch input matches a BASENAME (`find -name`),
  not a path. `outbox/foo.md` matches nothing; `foo.md` matches.

## Key Functions
- `handleJournalismCycle(env)` — line 5504 as of 2026-07-03 (corrected from a stale ~2893 estimate). Every 15 min. Generates slate brief, stores in FIELD_JOURNALISM KV.
- Route section starts at line 6642 as of 2026-07-03 (corrected from a stale ~3329 estimate, which had drifted inside an unrelated NHL fetch helper). Pattern: `pathname === '/...'` or `pathname.startsWith('/...')`.
- Archive routes at line 8139 as of 2026-07-03 (`/archive/*`, corrected from a stale ~3835 estimate) — currently read-only GET endpoints.
- MCP probe allow-list — hardcoded array in the `/mcp` route handler. New routes that should be probeable must be added here.

## Journalism Model
The relay calls field-claude-proxy (separate worker) which routes to Gemini 3.1 Flash-Lite (primary, Paid Tier 1) with Claude Haiku 4.5 fallback. The proxy handles model routing — this relay sends prompts and receives prose.

**Verified 2026-08-14** (Rule 73 context: direct POSTs to the proxy from a GH Actions
runner, unique prompt per call so cache is excluded; `scripts/jlayer-model-probe.mjs`,
artifacts in `outbox/jlayer-model-probe-20260814T09*.log`):

- **Default routing:** `gemini-3.1-flash-lite` answered 9/9 unforced calls,
  `X-FIELD-Model` present every time, `X-FIELD-Gemini-Error` empty every time. The
  Haiku fallback did not fire; behavior under Gemini quota pressure is UNVERIFIED.
- **Do not read the request body to learn the model.** Every J-layer call site sends
  `model: 'claude-haiku-4-5-20251001'` and lets the proxy decide. The answering model
  is only in the `X-FIELD-Model` RESPONSE header.
- **`X-FIELD-Test-Model` steers routing but `gemini-3.5-flash` is currently BROKEN:**
  3/3 forced calls returned HTTP 500 (Cloudflare error page) while 3/3 interleaved
  unforced controls returned 200. An out-of-allow-list value (a Claude model name)
  falls through to the default with a normal 200. Production is unaffected — it never
  sets this header — but `/debug/gemini-model-test` (src/index.js ~8926) and
  `scripts/gemini-model-sanity-check.mjs` both force `gemini-3.5-flash` and are
  therefore broken today. Gated by
  `docs/CC-CMD-2026-08-14-gemini-35-flash-route-500.md`.

## What NOT to do
- Do NOT modify wrangler.toml bindings without explicit approval
- Do NOT add new Durable Object classes (requires migration entries)
- Do NOT change cron frequencies
- Do NOT remove or rename existing routes (clients depend on them) (the exception is a direct owner order that names the route: NO-BDL-A removed `/bdl` on 2026-12-09; the owner's order "Delete the /cbbd/* route" removed `/cbbd/*` on 2026-12-12, answered 403 `path-not-whitelisted` by the `/nba/*` catch-all, the cache, limiter and board values behind `GET /v2/games` kept, `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`)
- Do NOT store interest levels, drama scores, or engagement metrics in any binding
- Do NOT change the journalism prompt structure without reading src/journalism-quality.js first
- Do NOT make structural changes to the fetch handler routing without authorization (see CSS Grid case study)

## CC-CMD Self-Completion (Rule 87 — SELF-COMPLETE-A)

Every CC-CMD must be self-completing. Follow-ups, post-deploy verifications,
and carry-forwards are spec failures.

**Required in every CC-CMD:**

1. **Probe block first.** Read every constant, URL, function name, and line
   reference from current HEAD before writing any code. Never write from
   memory — probe it. The probe block populates the spec.

2. **Explicit done condition.** Define what done looks like as a verifiable
   probe output: a specific endpoint returning a specific value, a D1 count
   reaching zero, a smoke assertion passing. "Deploy succeeded" is not a
   done condition.

3. **Execution inside the session.** If the task requires running something
   after deploy (backfill loop, verification curl, D1 query), that execution
   is a numbered task in this CC-CMD — not a carry-forward.

4. **No deferred work without a second CC-CMD.** If work is out of scope,
   write a second CC-CMD before closing the first. "Worth a separate session"
   is a carry-forward and a spec failure.

5. **Outbox manifest is the last task.** Covers: commit hash, deploy run ID,
   done-condition probe output, any genuine residual (proxy failures only —
   not deferred work).

**Violation signals:** carry-forwards without a second CC-CMD; verification
steps blocked by sandbox egress (use relay self-probe endpoints instead, or
`scripts/relay-look.sh` for the five routes a runner can read for you: docs/relay-from-the-sandbox.md);
URLs or function names written from memory rather than probed from source.

---

## Rule 88 — Correct route, fast execution (CORRECT-FAST-A)

Don't take the fast route. Take the correct route and do it fast.

"Fast" means minimize time to correct completion — not time to first attempt.
A correct approach executed in 5 minutes is faster than a shortcut that
requires 3 iterations. If the correct approach isn't obvious, probe more —
not guess faster. Uncertainty is not permission to shortcut.

**The test before executing:** "Is this the right way, or the quick way?"
If quick way — stop, find the right way, then move at pace.

See STANDARDS.md Rule 88 for full rationale and case study.

## Rule 89 — Verification tasks specify an artifact, never a bare action (VERIFY-ARTIFACT-A)

A CC-CMD task or Done Condition that says "verify," "confirm," "test," or
"check" a behavior, without also specifying the concrete,
externally-checkable thing that must exist afterward as proof, is
satisfiable without actually proving the claim. Every verification
instruction must state what artifact proves it: a specific curl response
field whose value must NOT equal a known-bad string; an enumerated set of
input/output pairs that must all pass; a diff showing exactly N lines
changed in exactly these files. "Looks right" and "works" are not
artifacts. This rule binds chat's CC-CMD authoring as much as CC's
execution — a vague verification task is a spec failure when written, not
a CC execution failure when satisfied loosely.

See jubilant-bassoon CLAUDE.md Rule 90 (VERIFY-ARTIFACT-A) for the full
rationale, historical citations, and the visual/rendering Playwright
corollary (client-specific, does not apply to this relay).

## Rule 90 — An assertion is not trusted until it has failed on purpose (MUTATE-FIRST-A)

A check that has only ever passed has proven nothing. It may be asserting the
right thing; it may also be unable to match the code it is aimed at, and those
two look identical from the outside.

**Write the mutation before the check, not after.** Break the thing the check
exists to catch, watch the check go red, then restore. A check that cannot be
made to fail does not go in.

**This rule is written from a count, not a principle.** On 2026-09-05, building
the provenance layer produced seventeen defects. Fifteen were in the measuring
apparatus rather than the product: every wrapper — response stamp, KV write, KV
read — worked first time and needed no correction. What failed, repeatedly, were
the census, the manifest generator, the gates, the tests, the probes, and once
the mutation harness itself.

The ones that shipped were all written before this rule was being followed, and
trusted because they passed:

| defect | why it passed |
|---|---|
| an em-dash in a header value | `Headers.set()` throws above U+00FF; the catch swallowed it and 23 routes would have shipped unstamped, while every store-backed test passed |
| the WebSocket guard test | asserted object identity against a mock with mutable headers, so it passed with the guard deleted |
| the oldest-read test | its mock returned the same `_at` for every key, so oldest and newest were identical and it passed with the comparison inverted |
| the census's `BILLED` regex | required a `${template}` sport key and saw none of the three literal-key sites the file existed for |
| a probe | printed PASS while its own committed output showed the defect in plain text |
| the mutation harness | printed NOT CAUGHT when its anchor was not unique, so nothing was mutated and the gate passed on clean source |

Every one was caught by mutation once mutation was applied. None was caught by
review, by reading, or by the check passing.

**The corollary for the harness:** a mutation script must assert its own anchor
is unique and applied before reporting a result. NOT CAUGHT with no mutation
applied is worse than no test.

## Rule 91 — A sampling probe reports its coverage in its own output (SAMPLE-COVERAGE-A)

A probe that checks a subset must say so where the result is read, in the same
breath as PASS. Otherwise every reader — including the author, in the same
session — infers completeness from a green result.

Measured on 2026-09-05: the provenance runtime probe checks **6 routes of 186**.
Its output said PASS. Session status reports then said "186/186 verified live"
for hours. The mechanism was verified on six routes and the other 180 were
inferred — the same source-versus-copy substitution this repo's rules already
prohibit, made while building the gates that enforce them.

**Required form:** the coverage appears in the probe's own printed result and in
its committed artifact — `checked 6 of 186 routes` — not in a comment, not in a
commit message, not in the reader's head. A PASS whose denominator is invisible
is a claim about everything.


## Rule 100 — A premise is not probed until one command has tried to refute it (PREMISE-FIRST-A)

Rule 87.1 says probe before writing — and it works, on **inputs**: what shape
does this endpoint return, what is this function actually named, what is on line
5504. What it does not reach is the **premise**: whether that input is the right
one to use, whether the number is what it appears to be, whether the check being
written can fail for the reason claimed.

Premises never get written down, so they never get tested. They live in prose,
travel into commit messages as assertions, and are only falsified when something
downstream falls over.

**This rule is written from a count, not a principle.** On 2026-09-14, one
session published five conclusions whose refutation was already in hand or one
command away:

| premise | what refuted it | cost to check first |
|---|---|---|
| `LOSS_BEARING` is the right field set for a fill | its own header comment says *delete* — nothing disappears in a fill | one read |
| re-deriving the plan verifies the apply | it uses the same booleans the apply just used; a check that re-derives its subject verifies the copy | one question |
| `23:55:28` on two dates is a defaulted timestamp | `GROUP BY substr(captured_at,12,8)` — a 40-second cron window, six rows on that second | one query |
| kickoff was ~23:45, from `finalized_at` minus a two-hour match | `start_time` on the twin says 23:30, and it was already in the payload that had been read | **zero** |
| `dash: 0` late captures means that writer is punctual | those rows carry no `start_time` and were never in the denominator | one question |

Every one was caught, mostly by gates the same session built. The code was fine.
What was spent was the reader's trust, five times, on findings that arrived and
were then withdrawn.

### The rule

**Before building, list the load-bearing premises and the ONE command that would
refute each. Run those commands first.** Not a probe of the code — an
enumeration of the claims the design rests on.

The fourth row is the one to remember: the refuting value was a column on a row
already fetched and read. It was derived instead.

### The corollary, which is the more expensive half

**An untested premise is not reported as a finding.** Believing one briefly
costs nothing. Publishing it — to a CC-CMD, a commit message, a status report —
converts a private guess into something a reader now has to un-learn. The
"defaulted timestamp" claim above was filed in a CC-CMD and stated to the owner
before the one query was spent. That publication, not the belief, was the defect.
