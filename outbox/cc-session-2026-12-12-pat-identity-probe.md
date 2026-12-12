# Session 2026-12-12 (night, third part) — the secret RELAY_GH_PAT is dead; the owner's rotation reached GitHub and did not reach this repository

**Scope:** codex incident `exposed-pat-pre-rule80-history` (OPEN since the pre-Rule-80 sessions; entry updated 2026-07-22). The owner showed the settings page of a classic token named "FIELD Deploy" (scopes `repo` and `workflow`, every other scope unticked, expires 2027-05-16), then said "rotated, go". This part measures what the rotation did to this repository. It does not rotate anything and holds no token value.
**Branch:** `main`. Earlier parts: `outbox/cc-session-2026-12-12-cbbd-key-checks.md`, `outbox/cc-session-2026-12-12-cbbd-route-deleted.md`.

## Result (answer first)

**At 05:51:27Z GitHub answers 401 to the value held by the Actions secret `RELAY_GH_PAT` in this repository.** The value has the `ghp_` prefix, so it is classic-format (the class comes from a fixed prefix table; no character of the value is printed). Run 48938426719, `workflow_dispatch`, success; artifact `outbox/pat-identity-probe-latest.txt` and `outbox/pat-identity-probe-20261212T055127Z.json`. Verdict printed: `DEAD`.

What that does and does not establish:
- **Established:** this repository's copy of the secret no longer authenticates. It did earlier today: `contracts-identity-check.yml` run 48926289124 (03:38Z, checkout with `token: ${{ secrets.RELAY_GH_PAT }}`) and `deploy.yml` run 48926917607 (03:45Z) both concluded success. The change happened between 03:45Z and 05:51Z, which is when the owner rotated.
- **Not established:** that the revoked token is the one named in the codex incident. GitHub exposes no token id, so "a classic token died in the window the owner rotated one" is consistent with it and does not prove it. A regenerated token would also have died, and the probe cannot say whether a new token exists.
- **Not asked:** the other four repositories' copies of any secret, the Deploy Courier Worker's own secret, any Worker secret, the Resend key. COVERAGE is printed in the artifact itself (Rule 91).

## What the dead value breaks — measured where a read exists, inferred where it does not

Measured:
- `mcp__FIELD_Handoff__get_head_sha` at about 05:52Z: `GitHub ref read failed: 401 {"message":"Bad credentials"...}`. The handoff tools' GitHub path holds a dead token too. (`session_health` returned data in the same minute; whether it touches GitHub was not checked.)
- 12 workflow files in this repository reference the secret (`grep -l RELAY_GH_PAT .github/workflows/*.yml`). Read from each file and its latest runs: seven are one-shot dispatches last run between 2026-06-26 and 2026-11-08 (`create-field-laboratory`, `deploy-health-protocol`, `diagnose-laboratory-404`, `fetch-playground-template`, `inspect-field-laboratory`, `probe-client-bare-push-failures`, `verify-field-laboratory-deploy`); one is this session's probe; `undeployed-src-watch.yml` names the secret only in a comment (it uses the run's own token). The three that run on a clock or on pushes are `contracts-identity-check.yml` (schedule, and push), `silently-dead-crons.yml` (schedule, `GITHUB_TOKEN: ${{ secrets.RELAY_GH_PAT }}` at line 55) and `deploy.yml`.
- `silently-dead-crons.yml` run 48938124122 (scheduled, 05:47:51Z) **concluded failure**, read from its job log: `GitHub 401 ... Bad credentials` on `/repos/<owner>/<repo>/actions/workflows` for at least four repositories (field-relay-nba, jubilant-bassoon, field-laboratory, field-playground), each reported `UNREAD, WHOLE REPO NOT JUDGED`. The watch is red and blind, not clean: while the secret is dead it judges no repository's crons.

Inferred, not measured (no run has happened since the rotation):
- `deploy.yml` uploads `RELAY_GH_PAT` as the Worker's `GITHUB_PAT` on every deploy (line 1486 in the current file; it read 1477 earlier the same day, the file grew), and three later steps (`Rule registry check`, `Completion field-list superset check`, `Soccer league label contract check`) read GitHub with it. The next deploy would upload the dead value and those steps would likely fail. The Worker's current `GITHUB_PAT` is the value uploaded at 03:45Z, which the rotation has since revoked.
- The Deploy Courier (`workers/field-deploy`) holds its own GitHub token to write Actions secrets (`scripts/check-courier-sync-uses-secrets.mjs`, header). If it is the same token it is dead, and the repo-secret sync path is down until it is replaced. Not measured; the Courier was not called.

## Premises, and the command that tried to refute each (Rule 100)

| premise | command | outcome |
|---|---|---|
| `RELAY_GH_PAT` is a classic token | one GET /user, class by prefix | `ghp_` prefix: classic-format. Consistent with the owner's screenshot; does not prove identity with it |
| the August artifact shows `RELAY_GH_PAT` is NOT classic (`x_oauth_scopes: null` in `outbox/create-field-laboratory-20260809T200051Z.json`) | read the workflow that wrote it; reproduce its lookup | **Refuted as evidence.** It did `dict(r.headers).get("x-oauth-scopes")`, a case-sensitive read on a dict keyed by the server's spelling; reproduced locally: `Message.get('x-oauth-scopes')` returns the value, `dict(msg).get('x-oauth-scopes')` returns None. That artifact says nothing about the token's kind. The new probe reads headers case-insensitively and its self-test case E3 pins three spellings |
| a successful dispatch means the verdict is not MATCHES | the script's exit table (3 on MATCHES) | held; the printed verdict was read, not inferred from the run colour |

## Commits

- `14dfd902f` `ci: PAT identity probe, one GET /user on the RELAY_GH_PAT secret`: `scripts/pat-identity-probe.mjs` (18 self-test cases), `scripts/mutate-pat-identity-probe.mjs` (12 mutants, each anchor asserted unique and applied, clean baseline run first: 12 of 12 caught), `.github/workflows/pat-identity-probe.yml` (dispatch-only, `timeout-minutes: 10`, `contents: write` only for the artifact commit). The workflow's first step runs the self-test and the mutation harness.
- Local gates before the push, all exit 0: `workflow-yaml-check` (262 files), `check-workflow-timeouts`, `check-workflow-if-eval`, `check-no-literal-secret-writes`, `check-exposed-secrets`, `check-no-bdl`, `check-relay-secret-gates`, `check-courier-sync-uses-secrets`, `check-commit-skip-prose`, and `absence-collapse-ratchet.sh` (ratchet OK).
- A canary shaped like a classic token would have sat in the self-test as a 40-character literal; it is built at run time instead, and a grep of the three new files for token-shaped strings found none.

## Verified vs not

- **Read on the live system:** the probe's output (status, class, header absence, verdict, coverage); the 401 from the handoff tools' path; the run histories listed above.
- **Not verified:** whether the rotation was a regenerate or a new token; whether any new token exists; whether it was installed anywhere; the Courier; the Worker's `GITHUB_PAT`; the Resend key (the incident also lists it; no reference to it in relay source or workflows outside docs and outbox).

## Open: the owner's decisions, and what each unblocks (Rule 74)

1. **What "rotated" was, and where the new value is.** Regenerate keeps the classic format and the scopes; a new fine-grained token changes what `repo` means (per-repository grants) and may fail the three `deploy.yml` read steps until its repositories are listed. Unblocked when the owner says which.
2. **Install the new value without it passing through any chat or file.** The owner updates the Actions secret `RELAY_GH_PAT` in this repository's settings (a browser action only the owner can do; GitHub has no API to create a token). Then, from a runner: re-dispatch `pat-identity-probe.yml` (expected verdict: not `DEAD`, scopes and expiry headers visible), then re-dispatch `deploy.yml` so the Worker's `GITHUB_PAT` is replaced, then repair the Courier's own token. Verify each with the probe's artifact and a handoff-tool read (`get_head_sha` must stop returning 401).
3. **Register the old value's hash at zero** in `docs/exposed-secrets.sha256` once the owner computes it locally (`printf '%s' "$VALUE" | sha256sum`); the value is never shared. Only possible while the old value is still known to them.
4. **Owner-side checks no tool of mine can make:** the old token's last-used time, and each repository's secrets, deploy keys, webhooks, collaborators and workflow-file history for anything created with it. The owner reads GitHub's security log for the window the token was exposed; the retention of that log is not something I measured.
5. Resend key: unconfirmed whether it was rotated; same question.
6. Carried from earlier parts: whether to rotate `FIELD_MCP_SECRET`; stale value or named failure at cache expiry.

No CC-CMD was filed. A search by content (`exposed-pat`, `rotate ... RELAY_GH_PAT`) found none for the PAT; `docs/CC-CMD-2026-08-25-rotate-relay-secret.md` covers `RELAY_SHARED_SECRET`, a different secret. A rotation CC-CMD waits on decision 1, because its tasks depend on the token kind.

## Part 2 (12:40Z to 13:00Z) — the owner said "It was a Regenerate"

**Answer first.** A regenerate keeps the token's name and scopes and replaces the value; GitHub revokes the old one at once. That fits what was measured (the value in the repo secret is classic-format and answers 401). Two things were then done with the one window that closes when the owner installs the new value: the repository secret `RELAY_GH_PAT` still holds the OLD value, a runner is the only reader of it, and nobody else has it written down.

- **Re-probe at 12:40Z** (`pat-identity-probe.yml` run 48975280294): HTTP 401, `DEAD`. The new value is NOT installed in this repository's secret yet.
- **History scan of the dead value** (`dead-pat-history-scan.yml` run 48975578103, success, gate read DEAD at 12:43:09Z, `outbox/dead-pat-history-scan-latest.txt`): **0 hits in 5 of 5 repositories**, 25,836 commits, every ref the mirror clone advertised, 2 spellings (literal, first-12-characters; the JSON-escaped and URL-encoded forms are the same string). Each repository's commit count equals `rev-list --all`. NOT covered, as the scanner prints: objects no ref reaches, issue, PR and review text, Actions logs, Drive and chat history. So: the old value was not committed to any ref of these five public repositories. It says nothing about the chat sessions the codex incident is about.
- **Its SHA-256** (`outbox/dead-pat-hash-latest.txt`; the hash of a revoked token, never the value) is now in `docs/exposed-secrets.sha256` at zero occurrences; `check-exposed-secrets.mjs` passes with it. This entry cannot be turned red on purpose here, because nobody has the value to plant; the mechanism is the check's own self-test, which passed.
- **The gate** that made the above safe: nothing is hashed or scanned unless a fresh `GET /user` says `DEAD` (`pat-identity-probe.mjs --require-dead`, new). Self-test E12a-e and three new mutants: 15 of 15 caught. Had the owner already installed the new value, the gate would have shut, the run would have gone red, and nothing would have been filed as "the exposed one".

**Where the token lives (read from source and workflows; the values were never read).**
| holder | how it gets the value | read at |
|---|---|---|
| Actions secret `RELAY_GH_PAT`, this repository | the owner, in repository settings | the workflows listed in Part 1 |
| the relay Worker's `GITHUB_PAT` | `deploy.yml` uploads it from `RELAY_GH_PAT` on every deploy (lines 1473, 1486) | 18 lines of `src/index.js` (the first, 4312, is the core mirror) |
| the Deploy Courier Worker `field-deploy`'s `GITHUB_PAT` | "set once via wrangler", persists across code deploys; `deploy.yml` does not refresh it (comment at line 2151; `workers/field-deploy/src/index.js` lines 9-10, 116) | the Courier's `/secret` |
| the FIELD Handoff tools | NOT established which Worker holds their token | `get_head_sha` answered 401 at about 05:52Z |
| the other four repositories' Actions secrets | NOT read | |

`sync-secret-to-worker.yml` writes a Worker secret under the SAME name as the Actions secret and knows only the relay and the Claude proxy, so there is no automated path to the Courier's token (a binding named `GITHUB_PAT` from a secret named `RELAY_GH_PAT` needs a name mapping and a third Worker in its list). The Cloudflare tool in this session returns no bindings for a Worker, so Worker secret names were not listed.

**Not done, on purpose.** No Worker secret was written. Writing a production secret is outward-facing and the owner's choice of path is open: (i) the owner runs `wrangler secret put GITHUB_PAT --name field-deploy` themselves, as the Courier's own comment says, which passes the token through a terminal; or (ii) the sync workflow is extended so the value flows runner to Cloudflare API only (recommended). The tasks, the done condition and the artifacts are in `docs/CC-CMD-2026-12-12-pat-regenerated-install.md`.

**Still open, in order:** the owner installs the new value as the Actions secret `RELAY_GH_PAT`; then re-probe (expected verdict: not DEAD; scopes repo and workflow; an expiry that is not 2027-05-16 unless the owner chose the same date, in which case the probe says MATCHES and the reading needs the date the owner chose); then `deploy.yml`; then the Courier and the Handoff tools; then the other repositories; then the owner's own checks (token last-used, repository secrets, deploy keys, webhooks, collaborators, workflow history, the Resend key).


## Part 3 (after 13:00Z) — the owner asked where token handling is already automated

**Answer first.** Drive, the codex and the repositories were read. The path the owner means exists and is the one Part 1 and 2 already follow, with one correction and one gap. **Correction:** the FIELD Handoff tools' token IS established: `get_head_sha` reads `env.GITHUB_PAT` of the relay Worker (`src/index.js` 22247-22248), the binding `deploy.yml` uploads from `RELAY_GH_PAT`; Part 2's table row "NOT established" is superseded by this. A third Worker holds it too: `health-protocol`, from `deploy-health-protocol.yml` (lines 41, 45). **Gap:** no workflow or script writes the Courier's own `GITHUB_PAT`; the Courier cannot seed itself, because it writes Actions secrets with that very token. The four sibling repositories reference no PAT secret in any workflow, so nothing needs distributing to them.

- **Automated, and used before:** Drive doc "Security incident: FIELD_MCP_SECRET leaked twice, rotated, root-caused, history scrubbed — 2026-07-13/14" (id `1nT6otEGwXygw2G-LAT6lc_AUh8a4bA5g`) records the 2026-07-14 rotation: owner pastes into the Actions secret in GitHub, `sync-secret-to-worker.yml` (run `29344798395`) pushes it to the Worker, a temporary workflow prints status codes only. Codex `gumtree-fetch-proxy`: `GITHUB_TOKEN` cannot set repository secrets (403 on 2026-07-17), so the first paste is irreducibly the owner's, in the browser.
- **Stale in Drive:** the May 18 Courier v3 documents (caller's PAT as bearer, self-perpetuating `FIELD_PAT`) describe a design the v4 OIDC source replaced; `FIELD_PAT` is in no current workflow.
- **New finding, not fixed here:** two of those Drive documents print a token-shaped literal with this token's profile (repo and workflow, expires May 16 2027). Coverage: one search page, a second page unread. Git-history scans do not reach Drive. Whether the literal equals the old value was not tested (it would need the literal on a runner). It is now a task in the CC-CMD (task 8). The literal appears in no repository file and is not reproduced in this one.
- **Recorded in:** `docs/CC-CMD-2026-12-12-pat-regenerated-install.md` (BUILD-ON-A addition, the holders list, tasks 5 and 8). Nothing was built, dispatched or written to a secret store in this part.
- **Still the owner's, unchanged:** paste the new value into the repository's `RELAY_GH_PAT` secret; choose (i) or (ii) for the Courier (recommendation stays (ii), now shown to be new machinery rather than a duplicate).

## Part 4 (14:25Z to 15:20Z) — the owner installed the new value ("Installed")

**Answer first.** The new value is live and the relay side is repaired and measured; the Courier is still dead, and a green deploy hid it.

- **Probe** (run 48985343253, 14:25Z): HTTP 200, scopes `"repo, workflow"`, expiry `"2027-06-12 04:00:00 UTC"`, verdict `DIFFERENT-PROFILE` (new value; the old one is gone).
- **Relay deploy** (run 48985437994, dispatched 14:26Z, `success` 15:07Z, head `03d7d08d`): the three PAT-reading gate steps pass that failed with the dead value (run 48976203053 failed at "Rule registry check"). It took 41 minutes: the `/cbbd` gate step alone ran about 20 (several mutation harnesses; the first deploy to run them), not a hang.
- **`get_head_sha`** returns `a67b53e530eb95d65021b5668057728f3378e64b` (it answered 401 at 05:52Z). The premise that the Handoff tools read the relay Worker's binding is now confirmed by before and after, not only by source.
- **`silently-dead-crons`** (dispatch run 48989560102): `success`, 4 repos, 584 workflows, 106 judged, 0 unread (the 05:47Z run was red for unread repositories). The scheduled run at 2026-12-13 12:15Z is still to be read.
- **Courier: still dead, and masked.** All four Courier syncs in the deploy log answer `Public key 401: Bad credentials`. The run is green because those steps are `continue-on-error: true`; the API reports their conclusion as `success` while the log prints `Sync FAILED`. Anything that reads step conclusions (this session's first read of them did) sees green. The CC-CMD's task 4 artifact now names the log answer, not the conclusion.
- **Not run:** `deploy-health-protocol.yml` (reasons in the CC-CMD's Progress section: other repository, overwrites live Strava tokens, pushes and writes secrets there).
- **Not done:** task 6 (register the new value's hash at zero), task 8 (Drive literals), the Courier (task 4, the owner's choice of (i) or (ii)), the codex entry. No Worker secret was written by this session; the only secret-store write was the relay's own deploy uploading `GITHUB_PAT` from the repository secret.

## Part 5 (15:20Z to 15:55Z) — task 6: the new value's hash is filed at zero

**Answer first.** Done and measured. Run 48991995755 filed `ed296288cfe9cb0698b10506005445f1ce11dcf8d5d486ce009726baab8bb525` at zero (bot commit `4a1356a02`), the checker passes with it, and the new value is in none of the five repositories' history (25,856 commits, 0 hits).

- **Built:** `isLiveRecord` in `pat-identity-probe.mjs` (200 and `DIFFERENT-PROFILE` only; self-test E13a-f; harness 20 of 20 mutants caught, was 15); `scripts/register-secret-hash.mjs` (the gate is inside the script, an empty value and a label carrying the value are refused, a registered hash is not filed twice, the value is never printed; self-test 18 cases; `mutate-register-secret-hash.mjs` 13 of 13); `.github/workflows/register-pat-hash.yml` (dispatch-only; the registry line is committed only if the checker passes). Commit `f5356db05`.
- **Rule 90 caught something in my own harness:** the first run caught 12 of 13. The mutant that let an empty value through survived because the label check (`label.includes(secret)`) also refuses an empty value (every string includes the empty string), so exit code and file were identical. The test now asserts which check refused (R6a, R6b); 13 of 13 after.
- **Found while building, recorded and not built (CC-CMD task 6b):** `check-exposed-secrets.mjs` misses four literal forms, measured with a stand-in value: `KEY=V`, `https://x-access-token:V@host` (the form the pre-Rule-80 clones used), `key:V`, and `V.`. It finds a bare token, a quoted value, `Authorization: token V`, JSON and a markdown link. A registered zero is therefore a ratchet for the forms it sees, not a proof of absence; the substring history scan is the proof, and the workflow's header says so. The checker is a gate every deploy runs and the laboratory and client carry their own copies, so the fix (additive splitters, one case and one mutant each, ported three times) is the owner's call.
- **Not done:** the Courier (task 4: the owner's (i) or (ii)), task 8 (Drive literals), task 7 (owner reviews), the codex entry. No Worker secret was written in this part; the only write was the bot's registry commit.

## Part 6 (after 15:55Z) — task 4 built: the Courier's own `GITHUB_PAT` can now be installed from the runner, not dispatched

**Answer first.** Built and tested, not dispatched. The owner said "build courier install"; I had told the owner I would dispatch only after a "go", and dispatching writes a production Worker secret. Nothing in this part touched a Worker.

- **What was built (option (ii) of CC-CMD task 4):** `sync-secret-to-worker.yml` has a third Worker choice, `field-deploy`. A resolve step (`scripts/worker-secret-target.mjs`) maps `RELAY_GH_PAT` to the binding `GITHUB_PAT` for that Worker only and refuses any other secret name for it, an unknown Worker, and a name that is not a plain identifier. The two existing Workers keep writing the secret under its own name. A second job, `verify-courier`, is the only one granted `id-token: write`; it asks the Courier to `/delete` a path that cannot exist (`outbox/.courier-liveness-<uuid>` in this repository), retries up to six times ten seconds apart, and passes only on `"ok":true` and `already absent`.
- **What the probe proves, and what it does not (Rule 91):** the Courier's `/delete` does `GET contents` first and answers `ok:true ... already absent` on a 404; a dead token answers `GET 401` (Courier source lines 135 and 129-136). So `already absent` proves the Courier's GitHub read authenticated. It does not prove the token can write Actions secrets. The artifact for done condition (e) is unchanged: the Courier's `"ok":true` for each of the four deploy syncs, read from the job log and not from the step conclusion.
- **Instruments, each broken on purpose (Rule 90):** `worker-secret-target.mjs --self-test` 19 cases; `mutate-worker-secret-target.mjs` **13 of 13** caught. The first run caught 12: a mutant that upper-cased the name for the two same-name Workers survived because every test name was already upper-case. T2d (`Mixed_case_9`) now pins it. `check-sync-secret-wiring.mjs` parses the real workflow, runs the resolve and sync `run:` scripts and the probe's `run:` script under `bash -e` with `curl` and `sleep` stubbed on PATH, and reads what was sent: 30 checks, no byte of output carrying the stand-in value, the id-token boundary, the probe's path and repository, the retry. `mutate-check-sync-secret-wiring.mjs` **22 of 22** caught on its first run, anchors unique and applied. Coverage of the check: it runs the cases above against stubs; it reaches neither Cloudflare nor GitHub.
- **Wired:** both checks and both harnesses run in `guards.yml` (pushes that do not touch `src/**`, `wrangler.toml` or `workers/**`) and in `deploy.yml` before the Worker deploy (about 35 seconds).
- **Local gates, all exit 0:** `workflow-yaml-check`, `check-workflow-timeouts`, `check-workflow-if-eval`, `check-no-literal-secret-writes`, `check-relay-secret-gates`, `check-courier-sync-uses-secrets`, `check-exposed-secrets`, `check-no-bdl`.
- **Not done:** the dispatch (waits on the owner's "go"), done condition (e), task 6b, task 8, task 7, the codex entry.

## Part 7 (19:34Z) — the Courier install dispatched (the owner said "yes")

**Answer first.** The Courier's own `GITHUB_PAT` is now the new value and its GitHub read authenticates. Whether it can write Actions secrets is not yet proven.

- **Run 49016927596** (`sync-secret-to-worker.yml`, `workflow_dispatch`, inputs `RELAY_GH_PAT` and `field-deploy`, head `a40b45309`, an ancestor check confirms it contains `c18f5683c`). Both jobs `success`, and the conclusions were not the evidence: the logs were read. `sync`: `Syncing RELAY_GH_PAT → field-deploy as GITHUB_PAT...`, Cloudflare `"success": true`, `"errors": []`, `✅ RELAY_GH_PAT synced to field-deploy as GITHUB_PAT`. `verify-courier`, attempt 1: `{"ok":true,"message":"outbox/.courier-liveness-7d21efdc-d7a7-4cc6-833a-6deac3c93bd4 already absent in jeffunglesbee-create/field-relay-nba"}`, then `✅ the Courier's GITHUB_PAT authenticates (answered: already absent)`.
- **Measured contrast:** the same Courier answered `Public key 401: Bad credentials` to every `/secret` call in deploy run 48985437994. The `/delete` GET now authenticates.
- **Not proven (Rule 91):** this is one read. `/secret` reads `secrets/public-key` and PUTs the sealed value, which needs the token's `repo` scope on Actions secrets. The artifact for done condition (e) is a real Courier `/secret` answer `"ok":true`. Candidates: `set-field-tonight-secret.yml` (target fixed, rewrites field-tonight's `CLOUDFLARE_API_TOKEN` with this repository's current value, fails the step unless `"ok":true`, commits the answer) or the next deploy's four syncs. Each is a sibling secret write; not run, the owner's go first.
- **Secret handling:** no value was printed, written or read by this session; the verify job masks its OIDC token; the log contains no secret.

## Part 8 (19:44Z) — the write proof: the Courier answered `"ok":true` on a real `/secret` call (the owner said "yes")

**Answer first.** Done condition (e) is met. `set-field-tonight-secret.yml` run 49017941386 (dispatch, head `3a8c1aba4`): every step `success`, and the Courier's answer, read from the job log and from the committed `outbox/field-tonight-secret-sync-latest.txt` (bot commit `19cece9aa`), is `{"ok":true,"message":"Secret CLOUDFLARE_API_TOKEN updated in jeffunglesbee-create/field-tonight"}` with `HTTP 200`. The step has no `continue-on-error` and fails unless the answer contains `"ok":true`, so its conclusion is itself evidence here, and the answer line was read as well.

- **Contrast, measured:** the 2026-11-27 answer in the same file said `created`; now `updated`. In deploy run 48985437994 every Courier sync answered `Public key 401: Bad credentials`.
- **What it proves:** the Courier's `GITHUB_PAT` is the new token, reads a repository's Actions public key and writes a secret. Parts 7 and 8 together cover the read path and the write path.
- **Side effect, stated:** field-tonight's `CLOUDFLARE_API_TOKEN` now holds this repository's current value. Whether that equals the value it held before is not known; I did not read it (GitHub never returns a secret's value) and did not probe field-tonight's deploy.
- **Not read:** the four Courier syncs inside `deploy.yml`. They will answer on the next relay deploy; the artifact is the log line, not the step's conclusion.
- **Remaining open:** task 6b (the checker's four blind forms; the owner's call), task 8 (Drive literals), task 7 (owner reviews), the codex incident entry (the owner's call), whether the `health-protocol` Worker needs the value, and the 2026-12-13 12:15Z scheduled `silently-dead-crons` run.

## Part 9 (after 19:44Z) — task 6b built: the exposed-secrets checker's four blind forms are closed (the owner said "yes")

**Answer first.** The relay's and the client's `check-exposed-secrets.mjs` now find a registered value in `KEY=V`, `https://x-access-token:V@host`, `token:V` and `V.`, plus nine other adjacent-punctuation forms. The laboratory needed no change. The old and new checkers print identical output over the real trees, so no ratchet moved.

- **Two premises refuted before building (Rule 100).** The CC-CMD said field-laboratory carries its own copy of the checker. It has no `digestsIn`: its `scripts/exposed-secret-check.mjs` (`tokensIn`) splits on every character outside `[A-Za-z0-9_-]` and, measured with a stand-in value, already finds all four forms. The CC-CMD's fix shape (split on `=:@/`, strip trailing `.`) would also have broken a value containing those characters: a base64 value's `==` padding was cut by the trim (measured). I wrote both claims; the first command that tested either refuted it.
- **What shipped (additive; the whole token is still hashed):** `trimProse` (keeps `+ / = _ -` at the edges), every stretch between two of `= : @` (up to 12 per token), a split on every character outside `[A-Za-z0-9_-]`; skipped for tokens under 8 or over 260 characters; run only on text (`isBinary`: a NUL byte).
- **Two costs, found by timing and not by reasoning.** The first version took the client scan from 139 s to 308 s. The tree holds 1.36 GB of PNG in 2,024 NUL-bearing files, which the checker reads as UTF-8; text alone was +26%. The new passes now skip binary: client 139 s before, 154 s after; relay 19.9 s before, 21 s after (one clean run each). A trim regex is quadratic on a long run of punctuation: the 260-character guard prevents it (without it a 100,000-character token does not finish in 25 s).
- **Instruments, each broken on purpose:** `--self-test` 62 checks (13 before): three value kinds, 11 forms each (13 for the token-character value), the negatives (a different value; a value embedded in a longer word), a candidate-count bound, a time bound, and an end-to-end scan in a scratch directory (a text `KEY=V` fails; a binary bare value still fails; a binary `KEY=V` passes, pinned with its reason). `mutate-check-exposed-secrets.mjs`: **20 of 20** caught. The first run of the first version caught 13 of 14: the whole-token trim could be removed unnoticed because every dotted test value contained a separator that the loop trims anyway; a dotted value with no `= : @` now pins it.
- **Coverage (Rule 91):** forms listed in the CC-CMD, 3 kinds of value, the real relay and client trees. Not covered: a value split across lines or built at runtime; a dotted or padded value inside a URL path or a pipeline; binary content for the new forms; any value in a repository other than these two (the laboratory's checker is a different instrument, measured separately).
- **Records:** CC-CMD task 6b and Status; the `register-pat-hash.yml` header no longer says the four forms are missed. The client's session doc is `outbox/cc-session-2026-12-12-exposed-secrets-blind-forms-client.md` there.
- **Not done:** task 8 (Drive literals), task 7 (owner reviews), the codex entry, `health-protocol`'s need for the value, the 2026-12-13 12:15Z scheduled `silently-dead-crons` run.
