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

## Part 3 — the owner's reply, "Delete it, commit the guard": the secret is deleted and the guard is committed here (2026-12-09 evening ET; 2026-12-10, the first run at 00:09Z)

Supersedes the guard bullet of "Not done, and not measured" and the "Not done" bullet of Part 2, which are left as written. `src/` did not change: no Deploy RELAY Worker run exists after run 48347382640 (created 2026-12-09 16:18:40Z; read about 00:55Z on 2026-12-10).

**Commits:** `06c8f02` (a one-shot workflow and its script), `ed5a62e` and `47b0d1a` (the bot's two logs), `446f707` (the one-shot removed), and the commits that carry the guard, its two workflow steps and these records.

### The secret

- **How.** `06c8f02` added a dispatch-only workflow and a script written for this one deletion: one Worker, one upper-case secret name, only a `secret_text` binding, and a delete sent only after the list had been read and trusted by its control name. Run `48437073217` (2026-12-10 00:09:13Z) read the Worker's secret names through the Cloudflare API from a runner, sent one `DELETE` for the binding, and read the names again. The API returns names and types, never a value. This is neither of the two routes Part 2 named (`wrangler secret delete`, the dashboard).
- **Result, verbatim from the committed log** `outbox/retire-worker-secret-2026-12-10T0009.log` (bot commit `ed5a62e`):
  - `before: HTTP 200; 22 secret(s) listed; control FIELD_MCP_SECRET present; BDL_API_KEY PRESENT (secret_text)`
  - `delete: sent once; HTTP 200; success=true`
  - `after : HTTP 200; 21 secret(s) listed; BDL_API_KEY ABSENT`
  - `names compared before against after: removed [BDL_API_KEY]; added []`
  - `health: GET https://field-relay-nba.jeffunglesbee.workers.dev/health -> HTTP 200, 369 bytes`
  - `verdict: RETIRED: BDL_API_KEY is gone from field-relay-nba, nothing else went with it, and /health answers 200`
- **An independent read.** `worker-secret-names.yml` (the reader Part 2 used), run `48437162708`, log `outbox/worker-secret-names-2026-12-10T0009.log` (bot commit `47b0d1a`): `field-relay-nba      BDL_API_KEY            ABSENT   (21 secret(s) listed)` and `field-claude-proxy   BDL_API_KEY            ABSENT   (5 secret(s) listed)`.
- **Coverage (Rule 91).** One name on one Worker. The other 21 bindings were compared by name before and after and never read by value. Whether the bound value was the dead key is not known; nothing read the binding (Part 2: 0 reads at `a6ac95c2`, and `src/` has not changed since).
- **Not measured: whether the deletion created a new Worker version.** Cloudflare documents a new version for `wrangler secret delete`; this deletion used the API route, and the account's Worker list, read afterwards (before 00:51Z), shows `modified_on` 2026-12-09T16:56:26Z for `field-relay-nba`, which is earlier than the deletion and inside the last deploy's run (16:18:40Z to 16:58:46Z). What the field tracks is not known.
- **The one-shot is gone.** `446f707` removed the workflow and its script after the run was read; the workflow's header said it would be, because neither is a standing tool, and the guard below would flag the secret's name in both. A repeat needs a new one-shot or `wrangler secret delete`. The reader `worker-secret-names.yml` stays.

### The guard

- **The copy.** `scripts/check-no-bdl.mjs`, byte-identical with the laboratory's: 26115 bytes, sha256 `f9541603d072fb757a90818fabd2851d4602feacab9f415e5abf8c35b262909a`, laboratory commit `81b8b653` (`cmp` against it printed nothing). Its harness `scripts/mutate-no-bdl.mjs` stays in the laboratory (LAB-FIRST-A) and prints `66 of 66 mutations caught`; the committed output is the laboratory's `outbox/no-bdl-guard-harness-2026-12-10b.txt`.
- **Where it runs.** A step named "No tracked file uses the provider the owner banned (NO-BDL-A)" in `guards.yml` (after the exposed-secrets step; the workflow runs on every push that does not touch `src/**`, `wrangler.toml` or `workers/**`) and the same step in the `deploy` job of `deploy.yml` (after its exposed-secrets step, ahead of the wrangler steps), each `node scripts/check-no-bdl.mjs --self-test && node scripts/check-no-bdl.mjs`. Both YAML files parse, and each holds exactly one step of that name. This checkout has no hook installed (`core.hooksPath` unset, no non-sample file in `.git/hooks`), so here the check runs in CI only.
- **Printed, on this tree with the copy and both steps in place (before the records commit):** `self-test: 42/42`; `coverage: checked 6731 of 6731 tracked files: scanned 1013, not scanned by name 5718 (CLAUDE.md 1, HANDOFF.md 1, docs/ 496, outbox/ 5219, the guard and its harness 1), binary and not read 0, unreadable 0`; `verdict: PASS: 0 hits`.
- **Positive control.** The same check on `e4f9c48` (origin/main before the route was removed), in a scratch worktree: `checked 6712 of 6712 tracked files` and `verdict: FAIL: 40 hits in 10 files (route 17, host 6, word 5, const 6, ident 6)`. The laboratory's `outbox/no-bdl-guard-runs-2026-12-10b.txt` holds the run.
- **The Rule 99 ratchet, with the copy in the tree.** `bash scripts/absence-collapse-ratchet.sh` (client checkout at `7c11c7bf`): `ratchet OK: no op in field-relay-nba rose above .../docs/absence-collapse-baseline.json, flagged or suppressed`, exit 0. The first bytes of the check had failed the client's ratchet on one fixture line of its self-test (`|| ''` 10 > baseline 9); this copy carries the corrected bytes.
- **BUILD-ON-A.** `scripts/check-exposed-secrets.mjs` already pins the dead key's hash at zero (registry entry from `be71372`) and stays: it counts UUID-shaped tokens, not the provider's name, host or route. `scripts/check-no-foreign-domain.mjs` matches a declared list of foreign vendor hostnames against Worker source; it was not extended, because the guard reads every tracked file for five token classes. A plain case-insensitive substring test for the provider's three letters finds 1 line in 1 tracked file outside the exempt names at `446f707` (a base64 string in `.github/workflows/deploy.yml`), where the guard reads 0 hits.
- **STAGED (Rule 74): the `deploy.yml` step.** That workflow fires only on pushes that touch `src/**`, `wrangler.toml` or `workers/**`, and the commits that carry the guard touch none of them, so the step there is checked by parse and not yet by a run. Blocked by: the next push that touches one of those paths. Unblocked when: that run lists the step with conclusion `success`. Verify: `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/RUN_ID/jobs --jq '.jobs[].steps[] | select(.name|test("NO-BDL-A")) | .conclusion'` prints `success`. The twin step in `guards.yml` runs the same two commands on the push that carries these records.
- **Not covered, as the check prints it:** untracked and ignored files, the content of binary files, base64 runs of 40 or more characters for the last three classes, the text a build generates, the rule name NO-BDL-A and the names check-no-bdl, check:no-bdl and mutate-no-bdl (removed from a line before it is read; any other token on that line still counts), and the exempt names (`docs/`, `outbox/`, `CLAUDE.md`, `HANDOFF.md`). The playground carries no copy: it has no `CLAUDE.md`, and its `vite.config.js` mock of this relay's `/health` still lists the provider's name from an old capture.
- **A defect the full local run found in my own wiring.** The first text of the two steps' comments cited this session doc by its file name, which holds the provider's three letters between hyphens, so the guard read the comment as a `word` hit and failed on this repository's own workflows (2 hits in 2 files, `deploy.yml` and `guards.yml`). I had run the check before adding the steps and only parsed the YAML after, so no single-file check showed it; running every `run:` step of `guards.yml` from a copy of the tree with the change did. The comments now say "the 2026-12-09 session doc under outbox/", and the check on the edited tree prints `verdict: PASS: 0 hits`. The client's and the laboratory's step comments cite a CC-CMD and the laboratory's own file, neither of which holds the token, and both repositories' CI printed PASS.
- **What the local run of `guards.yml` covered (Rule 91).** The workflow's 78 `run:` steps, each run the way the workflow runs it (`bash -eo pipefail`) from a scratch copy of the tree with the six changed files. The first pass ran four at a time under a cap of 900 s: 69 exit 0 and 9 did not. The nine: the NO-BDL-A step (the defect in the previous bullet, fixed; it exits 0 on the corrected files); six steps that exit 0 when run alone, one after another, in a fresh copy (AFL journalism, the team-name matcher, the empty-catch counter, the absence-collapse ratchet, the push cron's live-game half, the `/nba-stats` allow-list: the AFL step's error names a `.mutant-` path, the ratchet listed `.mutant-` sites and the empty-catch counter read 8481 against its baseline of 112, which fits mutation harnesses writing into `src/` while other steps read it; for the team-name matcher, the allow-list and the push cron the cause was not read, only that they pass alone); the college-basketball step, which hit my cap and was re-run alone in its own copy (exit 0 in 1,425 s with `26 mutations: 26 caught, 0 survived` on its last line; the same step took 20 min 23 s in the Repo guards run of `446f707`); and "Every archived game is dated on the ET day of its own kickoff", which reads a CI secret (`RELAY_SHARED_SECRET`) and was not run to its end here (its self-test printed 15 of 15 fixtures). Counting the three passes, 77 of the 78 steps ran to their end with exit 0 on the edited tree and one could not be run here. The Workflow YAML Gate's four steps also ran locally: 259 workflow files, 0 failing, and the push-lands self-test 17 of 17. Not run here: the Drive upload workflow. None of the guard set ran on a runner before the push; the guards run of the pushed commit is the first such read (below).
- **Integration status (Rule 65).** No relay contract changed. The secret store lost a binding no code read; the guard adds two CI steps and one script. Known mismatches: none.
