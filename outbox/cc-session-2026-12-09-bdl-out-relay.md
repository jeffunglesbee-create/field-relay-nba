# Session 2026-12-09 — the relay stops serving BallDontLie (owner order NO-BDL-A)

**Repo:** field-relay-nba · **Branch:** main · **Scope:** bdl-out-relay
**Spec:** jubilant-bassoon `docs/CC-CMD-2026-12-09-lineup-edge-quality-signal.md`, section 13 (footprint, order of work across the repositories, done condition). Nothing in this repository's CC-CMDs was edited (BUILD-ON-A: the docs that name `/bdl` stay as recorded, as the order says).
**Order (direct, 2026-12-09, standing, all repositories), verbatim:** "Bdl api key has been invalid for around six months" and "don't use BDL for any process, item or feature". The key is dead on the owner's word. It was not tried: no request to `/bdl` was made from a session or from a runner before the route was removed.
**Commits:** `8287c87` (route removal, `src/`), `be71372` (registry entry), `7c0b87b` (CONTRACTS.md), and the commit that carries this document, the CLAUDE.md paragraph and the HANDOFF entry.

## HEAD progression (field-relay-nba, origin/main)

| commit | time (2026-12-09) | what |
|---|---|---|
| `e4f9c48` | before 16:18Z | origin/main when the footprint was measured: the key literal matched once in all 6,712 tracked files (`src/index.js`, the fallback) |
| `8287c87` | 16:18Z | **fix:** the `/bdl` route and its key fallback removed (`src/`, so `deploy.yml` fires) |
| `be71372` | 16:18Z | **ci:** the exposed-secrets registry pins the removed key at zero (`docs/exposed-secrets.sha256`, docs only) |
| `7c0b87b` | 16:53Z | **docs:** CONTRACTS.md stops naming `/bdl` (three lines), byte-identical with the client's copy |
| (this commit) | | **docs:** CLAUDE.md NO-BDL-A, this document, the HANDOFF entry |

## What was built, per commit

**`8287c87`**: 11 files, +445 / −522 (most of the lines are the regenerated `outbox/provenance-census-latest.json` and `outbox/provenance-view.html`). Removed: the route handler, its allow-list, its cache TTL helper, the vendor base URL, the key fallback written in the source, the 401 wrapper, the word in the `/health` banner, the route's provenance entry (192 to 191 routes) and the comments that named the route (`src/cache-helpers.js`, `src/cbbd.js`, three scripts, two workflow comments). The 401 wrapper answered HTTP 200 with a `tier_required` body for any upstream 401, so a dead key looked like a plan tier; with the wrapper gone nothing in this repository can say that.
**`be71372`**: one registry entry, max 0, whose comment records what it rests on: at `e4f9c48` the hash of every UUID-shaped token in all 6,712 tracked files matched once (`src/index.js`); over the edited tree 0; over a hash that matches nothing 0. The same hash is in jubilant-bassoon's registry.
**`7c0b87b`**: the three lines of the `/cbbd` section of CONTRACTS.md that named `/bdl` as the shape it differs from. They now say "the relay's other vendor routes" and state the no-literal-key rule on its own terms.
**This commit:** the NO-BDL-A paragraph in CLAUDE.md, and the one exception to the rule "Do NOT remove or rename existing routes" (a direct owner order that names the route).

## Verified, and where (Rule 91: each line says what it covered)

| what | where | result |
|---|---|---|
| the handler with `/bdl/*` requests | a stub of the fetch handler, here | 4 of 4 requests answer 403 `path-not-whitelisted`; 0 outbound calls |
| 21 harness commands, base against the committed clean copy of the edited tree | here | 21 of 21 exit 0 on both |
| `scripts/mutate-cbbd-proxy.mjs` on that copy | here | 428 mutations: 428 caught, 0 survived, 0 harness errors, 0 not applied |
| the other two workflows on `be71372` | runner, runs `48347374151` (cbb archive on a real SQL engine) and `48347374189` (Workflow YAML Gate) | both `success` |
| contracts identity, relay side | runner, run `48354811725` on `7c0b87b` (16:53:46Z) | `failure`, a transient read from its log: "CONTRACTS.md has DIVERGED", relay copy `2f4b241b6533b3ae` against the client's old copy `27e24de4b43c5b5f`. The check's client checkout began at 16:53:54Z; the client copy landed at 16:54:25Z. Dispatched again on the same `7c0b87b`, run `48355360038` (16:56:26Z): `success` |
| contracts identity, client side | runner, run `48354950223` on client `478cbd45` (push, 16:54:27Z) | `success` |
| Deploy RELAY Worker on `be71372` | runner, run `48347382640`, 16:18:40Z to 16:58:46Z | `success` |
| Repo guards on `be71372` | runner, run `48347374276`, 16:18:38Z to 17:02:11Z | `success` |
| a GET of `/bdl/nba/v1/players` on the deployed Worker | runner, laboratory `probe-url`, run `48355961515` (16:59:28Z, after the deploy finished) | HTTP 403, 16 bytes, body `Path not allowed`. That workflow marks any non-2xx as failed, so the run is red; the answer is the one wanted. The body is the one the final `/nba/*` block returns, and the same `return` in `src/index.js` sets `X-RELAY-Error: path-not-whitelisted`. `probe-url` prints status and body, not headers: the header is read from the source, not from the response |

## Not done, and not measured

- Whether the Worker has a `BDL_API_KEY` secret set out of band is not measured (the variable was never in `wrangler.toml` or a workflow: 0 at `e4f9c48`). If it is there, it is the owner's to delete; nothing reads it now.
- A guard that fails when the use returns was designed (section 13 of the CC-CMD) and built in the laboratory, and was not adopted: the owner chose the minimal finish on 2026-12-09. This repository has the registry entry only.
- The docs and outbox files that name `/bdl` stay as recorded.

## Part 2 — the Worker secret store, measured after the first push (17:22Z)

Supersedes the first bullet of "Not done, and not measured" above, which is left as it was written.

- **How.** The existing dispatch-only workflow `worker-secret-names.yml` (built for the 2026-08-25 shared-secret rotation) was dispatched with `secret_name=BDL_API_KEY`: run `48360717380`, head `fb780f35`, 17:21:56Z to about 17:22:20Z. It lists binding names and types from the Cloudflare API and never a value. Its log is committed as `outbox/worker-secret-names-2026-12-09T1722.log` (bot commit `a6ac95c2`). The old route read `env.BDL_API_KEY` (2 reads in `src/index.js` at `8287c87^`), so that is the name asked for.
- **Result, verbatim from that log.**
  - `field-relay-nba      BDL_API_KEY            PRESENT   (22 secret(s) listed)`
  - `field-claude-proxy   BDL_API_KEY            ABSENT   (5 secret(s) listed)`
- **Reading it.** PRESENT on the relay is trusted because the script's control (`FIELD_MCP_SECRET`, which every deploy puts on the relay) must be in the same list; without it the line reads UNREADABLE. The run is red because the script exits 0 only when the name is PRESENT on every Worker it was given, and the proxy line is ABSENT: the verdict lines are the answer, not the run's colour. The self-test step passed (step 3), the lookup step failed (step 4) and the log was committed (step 5).
- **Coverage (Rule 91).** One name on two Workers. No other name in either secret store was looked for or read.
- **What it does not show.** The value: the API never returns one, so whether the bound value is the dead key is not known. Nothing reads the binding: `git grep` for `env.BDL` and `BDL_API_KEY` over `src`, `workers`, `wrangler.toml` and `.github` returns 0 lines at `a6ac95c2`; the only tracked non-doc file that names it is `docs/exposed-secrets.sha256` (2 lines, the registry).
- **Not done.** The binding is not deleted: that changes the production secret store, and the owner has not asked for it. To remove it, `wrangler secret delete BDL_API_KEY --name field-relay-nba`, or the Worker's page in the Cloudflare dashboard (`sync-secret-to-worker.yml` only writes a secret and has no delete mode). To confirm afterwards, dispatch `worker-secret-names.yml` again with the same input and read `ABSENT` on the relay line.
