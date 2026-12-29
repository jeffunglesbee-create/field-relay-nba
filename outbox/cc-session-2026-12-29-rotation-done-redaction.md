# 2026-12-29 — the shared secret was rotated, and the old value is out of the files on main

**Repos:** field-relay-nba, jubilant-bassoon · **Work orders:** `docs/CC-CMD-2026-08-25-rotate-relay-secret.md`,
`docs/CC-CMD-2026-10-18-redact-shared-secret-prose.md`

## The rotation

Run 52474078796 (#2), dispatched by the owner, 07:35Z to 07:36Z, success. It committed its own log (`e5b5d2702`).

```
  PASS  relay, the secret -> 200
  PASS  relay, a wrong value -> 401
  PASS  relay, no header -> 401
  PASS  proxy, the secret (empty body, no AI call) -> 400
  PASS  proxy, a wrong value -> 403
  PASS  relay, the OLD value -> 401
  PASS  proxy, the OLD value -> 403
ROTATED: the new value is live in 5 places and the old one is refused
COVERAGE: 7 request(s): /d1/execute on the relay and the proxy's relay check.
Other gated routes share relaySecretMatches; scripts/check-relay-secret-gates.mjs proves that statically.
```

Checked from outside the run:

- the committed log and the run's 13 log files hold the new value nowhere, tested against the fingerprint the run published;
- "ESPN core API mirror" run 52475466705 (07:45Z) succeeded. It calls `/d1/execute` with the Actions secret on every run that is not a dry
  run, so a real job's new secret was accepted.

Not checked: GitHub's secret timestamps (this session's proxy refuses that path). No workflow ran in field-laboratory or jubilant-bassoon
between 07:36Z and 07:48Z, so their copies of the new value are proven by the run's own write result only.

## The redaction

| repo | copies before | files | allowance |
|---|---|---|---|
| field-relay-nba | 33 | 19 | 33 to 0 |
| jubilant-bassoon | 5 | 3 | 5 to 0 |

field-laboratory, field-tonight and field-playground held none. All copies were in markdown. Both leak lists also carry the new value's
fingerprint at 0. `CONTRACTS.md` is identical in the two repos.

`check-exposed-secrets.mjs` has a new read-only `--list` (names, files, counts; no line text; exit 0).

## What redaction does and does not do

The rotation is what ended the exposure: the old value is refused. Redaction only stops a dead value spreading. Git history still holds
it. Branches other than `main` were not changed and can still hold it. jubilant-bassoon serves its `CONTRACTS.md` as a site file, so the
deployed app may show the old copy until its next deploy (read from its config, not fetched).

## Done condition, measured after the redaction

```
PASS  RELAY_SHARED_SECRET (cron/self-call shared secret): at most 0 occurrence(s)
PASS  RELAY_SHARED_SECRET (current value, set 2026-12-29 by rotation run 52474078796): at most 0 occurrence(s)
```

jubilant-bassoon's guard reads the same two lines at 0, the two `CONTRACTS.md` files compare equal, and its commit hook passed smoke,
units and lint.

Commits: here `a1fdff858` (`--list`) and `740075bba` (redaction); jubilant-bassoon `409f0fe4`.

## Commit identity

Session commits are now `Claude <noreply@anthropic.com>`, replacing the 2026-10-23 instruction to keep `claude@field.dev` (owner,
2026-12-29: "'Unverified' will bite later on. Change the author if necessary."). These commits were re-signed before any push. Commits
already on `main` were not rewritten.

## Found by review, fixed

The leak checker read `src/index.js` as binary because it holds two NUL bytes. Recorded in
`docs/CC-CMD-2026-12-12-pat-regenerated-install.md`.

## Not done

`docs/CC-CMD-2026-10-14-archive-game-unauthenticated-write.md` (ruled option 1) was waiting on this. It is unblocked and not built: it
changes the Worker and deploys.
