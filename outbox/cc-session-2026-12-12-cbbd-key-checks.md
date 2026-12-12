# Session 2026-12-12 — where the CBBD key lives, and whether its value was ever committed to a FIELD repository

**Scope:** two things a first answer on 2026-12-12 listed as "not checked": (1) the live Worker's secret store, (2) the key's value in git history. Around them, an analysis (no change made) of making the CBBD and CFBD paths private. Read-only against the Worker and the repositories; one runner measurement; one instrument committed.
**Branch:** `main`.
**HEAD progression:** `231aea2` (start; the relay deploy 48909937036 for it finished 01:40:37Z) → `413a1eee` (the instrument, workflow and proof) → `516a4206` (the artifact, committed by the workflow) → the commit that carries this document.

## Result (answer first)

1. **The key's value is in none of the five repositories' git history.** Run 48919976872 (`workflow_dispatch`, 2026-12-12T02:34Z, success, about 9 minutes end to end): 5 of 5 repositories, 25,779 commits, every ref the mirror clone advertised, 0 hits across 3 spellings (literal, url-encoded, first 12 characters; the JSON-escaped spelling is identical to the literal for this key, so it is not a fourth). Per repository, commits read of commits `rev-list --all` counts: field-relay-nba 8815 of 8815 (5 refs), field-laboratory 4532 of 4532 (18), field-tonight 440 of 440 (3), jubilant-bassoon 10563 of 10563 (7; 117,004,040,235 bytes of patch text in 458 s), field-playground 1429 of 1429 (32). Artifacts: `outbox/secret-history-scan-20261212T023437Z.json`, `outbox/secret-history-scan-latest.txt` (`516a4206`).
2. **The vendor accepts the key now.** The same run sent the GitHub secret's value to the vendor's free `/info`: **HTTP 200**, top-level keys `monthlyLimit, patronLevel, products, remainingCalls, resetAt, sharedPool, tierName, usedCalls` (names only; no value was printed or kept).
3. **The Worker holds a key.** Deploy run 48909937036 uploaded it at 2026-12-12T01:39:17Z (`wrangler secret bulk`: "Successfully created secret for key: CBBD_API_KEY"), and `GET /v2/games?sport=cbb` on the deployed relay attached `cbbd` values to today's games (read through `probe_relay_route`). The board values come from cached reads (ratings up to 6 h, teams up to 24 h old), so that second fact shows the key worked recently, not at the moment of reading. That the Worker's copy equals the secret the scan used is an inference: the deploy copies the GitHub secret into the Worker, and nothing shows the secret changed between 01:39Z and 02:34Z.

## Where the key is looked for (read from source, HEAD `231aea2`)

- The Worker reads `env.CBBD_API_KEY` in one place, `cbbdKey(env)` (`src/cbbd.js:194`): trimmed, one printable-ASCII token or a 503 (`key-missing`, `key-invalid`). No `[vars]` entry in `wrangler.toml`, no literal fallback.
- It reaches the Worker from the GitHub Actions secret `CBBD_API_KEY` of `field-relay-nba`, through `deploy.yml` (the `secrets:` list of the wrangler-action step, and its `env:` mapping), on every relay deploy.
- Four more relay workflows hold the same secret: `cbb-live-verify`, `cbb-source-probe`, `cfb-live-verify`, `cfbd-source-probe`. No other repository's workflow names it. This session's `secret-history-scan.yml` is the sixth.
- One key serves both products (`cfbd.js` reaches the vendor through `cbbdServe`); the `/cbbd/*` allow-list is fixed to the CBBD base and cannot reach CFBD.

## What was built (`413a1eee`) and what proves it (Rule 90)

- `scripts/secret-history-scan.mjs`: mirror-clones each repository and streams `git log --all --cc --text -U0` through a literal search for each spelling. A hit records commit, path, added or removed, and which spelling; the matched line and the value are never kept; a path holding the secret is recorded with the spelling replaced; every printed line is checked for a spelling before it is printed. The commits read must equal `rev-list --all --count` and git must exit 0, or the repository is an error, not a clean result.
- `scripts/mutate-secret-history-scan.mjs`: 19 cases on the committed scanner (real git repositories in a temp dir: added then removed, on a branch only, behind a `refs/pull` ref only, in a binary file, in a commit message only, in a merge commit only, each non-literal spelling, split across stream chunks, non-ASCII, and the failure paths) and 16 mutants of a copy, each of which must turn a case red. Local run: control green, 16 of 16 caught, each by the case built for it. The same proof ran on the runner as the first step of the workflow (success).
- Before the first control was green, case C13 was wrong, not the scanner (the sentinel must start a line); it is kept as fixed, and the control's first red is how it was found.
- Real-history dry run before any commit: 13,117 commits over two local histories read equal to `rev-list` each; the CLI over two real clones with a fake key exited 0 and wrote no spelling.
- `.github/workflows/secret-history-scan.yml`: dispatch-only, 120-minute cap, the commit-with-retry step the repo already uses. The workflow guards `workflow-yaml-check`, `check-workflow-timeouts`, `check-no-literal-secret-writes`, `check-workflow-if-eval` and `check-courier-sync-uses-secrets` passed locally; the YAML gate passed on the push. The Repo guards run for `413a1eee` (48919971476) was still running when this was written; it is read in the HANDOFF entry's last line.

## Premises, and the one command that tried to refute each (Rule 100)

| premise | attempt | read |
|---|---|---|
| "no hits" means the value is absent | the mutation harness (a scan that cannot find a planted value does not count) and the per-repository commit count against `rev-list --all` | 16 of 16 mutants caught; 5 of 5 counts equal. The scan could still have searched the wrong string; the run printed 3 spellings, so the value was at least 8 characters and 16 or more (a prefix spelling exists), and the vendor answered 200 to the same value |
| the history scan covers everything git can reach | reading the clone's refs | every ref the mirror advertised (5, 18, 3, 7, 32); not objects no ref reaches |
| the secret has no surrounding whitespace | not tested in this run: per the Fetch spec a header value is stripped of surrounding whitespace, so the 200 does not show it. The 2026-12-02 source probe recorded `keyHasSurroundingWhitespace: false` | UNVERIFIED today; a value with spaces would be searched with them, and the 12-character prefix would carry a leading one |
| the sandbox could not read the GitHub secret list | `gh api .../actions/secrets` | HTTP 403 from the proxy ("Access to this GitHub Actions path is not permitted"); the secret's presence is read from the deploy log instead |

## Not covered (Rule 91)

Objects no ref reaches (a force-pushed-away commit GitHub may still hold); issue, PR and review text; Actions logs and artifacts (GitHub masks a secret in logs, so a log is not searchable for it); Drive and chat history; base64 or a value split across lines; the Cloudflare dashboard and Workers Logs (7 days of sampled logs, written "by status only"); one runner, one run, one evening. The vendor's `/info` was read once.

## A mistake of this session

To reuse `keyForms`, I imported `scripts/cbb-live-verify.mjs`; that module runs its live checks on import. It wrote `outbox/cbb-live-verify-20261212T022735Z.json` and `outbox/cbb-colours-probe-2026-12-11-20261212T022735Z.json` into the working tree (untracked, 0 of 23 checks passed because the sandbox cannot reach the relay; no secret was set, none was sent). Both were removed and `git status` read clean before anything was staged. The scanner carries its own copy of the four spellings, with a comment saying why. The module's import-time behaviour is not changed (TOUCH-ONLY-A); if a library `keyForms` is wanted, it is a separate commit.

## Findings for the owner's decision (no decision taken; added to `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`, BUILD-ON-A)

The owner asked for CBBD and CFBD to be made completely private. Read from source, run, and artifact (HEAD `231aea2`); none of it was changed:

- `/cbbd/*` answers 401 `cbbd-unauthorized` without the admin bearer, before the allow-list, the cache or the vendor (`src/index.js:18281`); CFBD has no route. The last runner reading of the 401 on the deployed relay is `outbox/cbb-live-verify-20261207T012654Z.json`, check `cbbd-refuses-anonymous`; this session did not re-read it.
- The board never uses the route: `cbbdRows` calls `cbbdServe(..., env, {})` directly (`src/cbbd.js:408`). The only public vendor-derived values are the `/v2/games` overlays, which the owner ruled in (option C for cbb on 2026-12-02; options A, B and C for CFB on 2026-12-03).
- The route's bearer, `FIELD_MCP_SECRET`, is in 19 relay workflows, 3 of which read `/cbbd`, and it also gates the MCP OAuth and the admin routes. Its blast radius is larger than the route.
- Bearer-authenticated 200s carry `Cache-Control: public, max-age=N` (`src/cbbd.js:225`; pinned in six places of `scripts/check-cbbd-proxy.mjs`). Not measured as a leak; `public` lets a shared cache reuse an authenticated response (RFC 9111, section 3.5).
- `check-cbbd-proxy.mjs` pins `Access-Control-Allow-Origin: *` on the route and on its 401 (R1f, R2d, R25), so stripping CORS changes those pins and their mutants. The 401 comes before CORS matters, so it changes who can read nothing.
- Public vendor calls: a cold board map is built from a public request (`cbbdBoardValues`); overlapping cold requests reach the vendor (23 of 30 on 2026-12-02, `outbox/cbbd-limiter-verify-20261202T133051Z.json`). A scheduled warm-up that only reads would skip an entry seconds from expiry; it needs a forced refresh. A quota matter, not a privacy one.
- **An open incident outranks the route:** codex entry `exposed-pat-pre-rule80-history` (2026-07-22): a GitHub PAT with repo and workflow scope sat in chat history, rotation not confirmed. A workflow-scope credential can run a workflow that reads any repo secret, `CBBD_API_KEY` included. Whether it is still live was not checked, and a leaked credential is not something this session tests.

**Owner decisions waiting, with what each unblocks (Rule 74):**

1. Has the exposed PAT been rotated? Unblocks: whether any route-level change can matter at all.
2. Remove `/cbbd/*` (option A) with a metadata-only bearer endpoint for the cache and limiter proofs, or leave it? A removes the only raw-read route, deletes R25 and rewrites the 513-assertion check and its mutation harness; the removed route would answer 403 `path-not-whitelisted` through the `/nba/*` catch-all by the `/bdl` precedent (not probed for `/cbbd`). If left: `private, no-store` on the route's 200s is worth more than any CORS change.
3. At cache expiry, should the board serve a visibly stale value or show a named failure? ("No fallbacks" points to the named failure.) Unblocks the forced-refresh warm-up.

## Verified, with the artifact

| claim | artifact |
|---|---|
| the key's value is in no repository's history (5 of 5, 25,779 commits) | run 48919976872; `outbox/secret-history-scan-20261212T023437Z.json`; `outbox/secret-history-scan-latest.txt` |
| the vendor accepts the key now | the same `-latest.txt`, first line: `status 200` |
| the instrument fails when it should | `scripts/mutate-secret-history-scan.mjs`: control 19 of 19, 16 of 16 mutants caught (local and on the runner) |
| the Worker received the key at 01:39:17Z | deploy run 48909937036, wrangler-action step log |

## Open, with unblock criteria

- Decision 2 was answered later the same night: "Out of a, b, and leave, the choice is leave" (owner). Recorded as a ruling in `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`; options A and B are not built. The `private, no-store` change was a conditional recommendation, is not covered by that answer, and is not built. Decisions 1 (the PAT) and 3 (stale value or named failure at expiry) are still the owner's; no follow-up is armed because each needs their answer.
- The sixth holder of `CBBD_API_KEY`, this workflow, is dispatch-only and stays in the repository; delete it if the owner does not want a standing path that reads the key into a runner.
- Registering the key's hash at zero in `docs/exposed-secrets.sha256`, so the tracked-file check refuses it if it is ever committed: a runner would compute the hash from the secret. Not done; nobody asked for it.

## Two things read about `scripts/check-handoff-current.mjs` (not changed: Rule 69)

1. **A local FAIL that was the sandbox's shallow clone, not HANDOFF.** At close-out the guard failed here with "05f5ed0 is a known commit but not in this history — it was rebased away". Premise tested with one command: `git rev-parse --is-shallow-repository` said `true` (61 commits deep). After `git fetch --unshallow origin main` (8,491 commits) `git merge-base --is-ancestor 05f5ed0 HEAD` exits 0 and the guard prints PASS on all four rows, with this session's HANDOFF entry in the tree. The runner clones with `fetch-depth: 0` and the last completed Repo guards run (48914953335) printed the same PASS. The script's own header names the shallow/rewritten ambiguity; its code turns a known-but-unreachable sha into "rebased away", so a shallow local clone reads as a rewritten history.
2. **It reads a stale HEAD.** The guard takes the first `**HEAD:** \`a\` → \`b\`` line. 41 entries use `**HEAD:** see the commit that carries this entry`, which the regex does not match, so it falls through to the 2026-11-24 entry (`eee533b` → `05f5ed0`) and reports "1337 commit(s) since it". Its date check (newest `SESSION CLOSE-OUT` heading against commit dates) does not depend on that sha, so the check still works as a staleness guard today. The lag figure it prints is meaningless. Open, unblock: a change to the parse (take the commit that introduced the first HEAD line, e.g. via `git log -S`), with its mutation, in its own commit. Not part of this session's task.
