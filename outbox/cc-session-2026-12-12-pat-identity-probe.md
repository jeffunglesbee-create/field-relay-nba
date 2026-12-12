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
- `deploy.yml` line 1477 uploads `RELAY_GH_PAT` as the Worker's `GITHUB_PAT` on every deploy, and lines 2424, 2431 and 2445 read the client repo with it. The next deploy would upload the dead value and those steps would likely fail. The Worker's current `GITHUB_PAT` is the value uploaded at 03:45Z, which the rotation has since revoked.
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
