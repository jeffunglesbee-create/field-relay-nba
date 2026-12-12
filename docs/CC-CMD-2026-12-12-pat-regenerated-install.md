# CC-CMD 2026-12-12 — the regenerated classic PAT: install it, prove it, and retire the old one everywhere

**Status:** OPEN 2026-12-12. BLOCKED on task 1, which only the owner can do (GitHub has no API to mint or install a personal access token, and the value must never pass through chat or a file).
**Repo:** field-relay-nba (workflows and scripts); the laboratory, client, tonight and playground repositories hold their own Actions secrets, which this CC-CMD can only list.
**Trigger:** codex incident `exposed-pat-pre-rule80-history` (OPEN since the pre-Rule-80 sessions: a classic PAT, scopes `repo` + `workflow`, appeared in cleartext in chat sessions; recommended rotation). The owner showed the settings page of the classic token "FIELD Deploy" (scopes `repo` and `workflow`, expiry 2027-05-16) on 2026-12-12 and answered "It was a Regenerate".

## BUILD-ON-A (searched by content, 2026-12-12: `exposed-pat`, `rotate.*RELAY_GH_PAT`, `FIELD Deploy`)

No CC-CMD covers this token. `docs/CC-CMD-2026-08-25-rotate-relay-secret.md` rotates `RELAY_SHARED_SECRET`, a different secret; its method (a runner holds the value, proves new passes and old is refused, rolls back) is the precedent used here. Rulings and holds read: codex `arch/credential-boundary` (Rule 80: tokens live in Worker secrets and Actions secrets only, sessions hold none) and relay `CLAUDE.md` "What NOT to do" (no change to bindings in `wrangler.toml`; none is needed here). Nothing below undoes either.

## What is known (every line measured; session doc `outbox/cc-session-2026-12-12-pat-identity-probe.md`)

- The Actions secret `RELAY_GH_PAT` authenticated at 03:38Z and 03:45Z (`contracts-identity-check.yml` 48926289124, `deploy.yml` 48926917607) and answers HTTP 401 at 05:51Z and 12:40Z (`pat-identity-probe.yml` 48938426719, 48975280294). It holds the old, revoked value.
- Dead consumers, measured: the FIELD Handoff tools (`get_head_sha` returned `401 Bad credentials`), and `silently-dead-crons.yml` (run 48938124122, blind on every repository it reads). Inferred, not run: the next `deploy.yml` uploads the dead value as the relay Worker's `GITHUB_PAT` and the three steps that read GitHub with it (`Rule registry check`, `Completion field-list superset check`, `Soccer league label contract check`; their `RELAY_GH_PAT` env lines are 2433, 2440 and 2454 on 2026-12-12) likely fail.
- The old value was never committed to any ref of the five repositories (`dead-pat-history-scan.yml` run 48975578103: 0 hits, 25,836 commits) and its hash is registered at zero in `docs/exposed-secrets.sha256`.
- Holders: Actions secret `RELAY_GH_PAT` (this repository); the relay Worker's `GITHUB_PAT` (`deploy.yml` lines 1473 and 1486; 18 lines of `src/index.js` read `env.GITHUB_PAT`, the first at 4312, the core mirror); the Courier Worker `field-deploy`'s own `GITHUB_PAT` (set once by wrangler, `workers/field-deploy/src/index.js` lines 9-10 and 116, not refreshed by any deploy; `sync-secret-to-worker.yml` has no option for it). NOT established: which Worker the Handoff tools' token lives on; the other four repositories' Actions secrets.

## Probe block (run first; Rule 87.1)

```
git log --oneline -5
grep -l "RELAY_GH_PAT" .github/workflows/*.yml | wc -l          # 13 on 2026-12-12 (12 plus dead-pat-history-scan.yml)
grep -n "GITHUB_PAT" .github/workflows/deploy.yml workers/field-deploy/src/index.js | head
gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/pat-identity-probe.yml/dispatches -f ref=main   # then read outbox/pat-identity-probe-latest.txt
```

## Tasks

1. **(Owner) Install the new value** as the Actions secret `RELAY_GH_PAT` in this repository's settings (Settings, Secrets and variables, Actions). Artifact: task 2.
2. **Re-probe.** Dispatch `pat-identity-probe.yml`. Artifact: `outbox/pat-identity-probe-latest.txt` with verdict `DIFFERENT-PROFILE` (classic, scopes repo and workflow, expiry not 2027-05-16) or `MATCHES-EXPOSED-PROFILE` only if the owner chose the same expiry date (then read the expiry header against the date they chose). `DEAD` means task 1 has not landed.
3. **Relay Worker.** Dispatch `deploy.yml`, which uploads `GITHUB_PAT` from the secret. Artifacts: the run's conclusion `success` and `silently-dead-crons.yml` read green on its next scheduled run; `get_head_sha` returns a 40-hex SHA (this only tests the relay's binding if that is where the Handoff tools read it: if it still answers 401 after the deploy, the premise is false and the holder is the open question above).
4. **Courier Worker.** The owner chooses: (i) `echo "<new value>" | wrangler secret put GITHUB_PAT --name field-deploy` by the owner (passes through their terminal), or (ii) extend `sync-secret-to-worker.yml` so the value flows runner to Cloudflare API only: a `field-deploy` option, an explicit binding name (`GITHUB_PAT`, from the secret `RELAY_GH_PAT`), refused for any other binding, with a mutation check (Rule 90: break the mapping, watch it go red). Recommended: (ii). Artifact: a `deploy.yml` run whose Courier sync step passes (it prints `Sync skipped (Courier GITHUB_PAT not set?` when it does not).
5. **Other holders.** List every repository and Worker that holds the old value by name (the owner reads Settings; `scripts/worker-secret-names.sh GITHUB_PAT <worker>` reads Worker secret names on a runner, never values) and re-install each. Artifact: a table of holder, how updated, probe or run id.
6. **Register the new value** at zero in `docs/exposed-secrets.sha256`, hashed by a runner from the then-live secret (the same gated workflow shape as `dead-pat-history-scan.yml`, with the gate reading a verdict that is not DEAD). Artifact: `check-exposed-secrets.mjs` passing with the new line.
7. **(Owner) Reviews no tool of mine can make:** the old token's last-used time; each repository's secrets, deploy keys, webhooks, collaborators and workflow-file history for anything created through it; and the Resend key (listed in the same incident; no reference in relay source or workflows outside `docs/` and `outbox/`). Artifact: the owner's answer, recorded in the session doc.
8. **Outbox manifest last:** commit hashes, run ids, each probe's output, the holder table.

## Done condition

(a) `pat-identity-probe` verdict is not `DEAD` and its scopes header reads `repo, workflow`; (b) relay `deploy.yml` run `success`; (c) a scheduled `silently-dead-crons.yml` run concludes `success` and judges every repository (no `UNREAD, WHOLE REPO NOT JUDGED`); (d) `get_head_sha` returns a 40-hex SHA; (e) the Courier sync step passes; (f) `docs/exposed-secrets.sha256` holds the new value's hash at zero and `check-exposed-secrets.mjs` passes; (g) the codex incident entry is updated with the date and the evidence (a codex write is the owner's call: the queue holds a pending CC-CMD to make `codex_write` non-destructive, `cc-cmd-2026-09-07-codex-write-nondestructive-and-recovery`).

## Blocked by / unblocked when

Blocked by task 1. Unblocked when the owner says the secret is installed; tasks 2 and 3 are runner actions and run at once. Task 4 waits on the owner's choice of (i) or (ii).
