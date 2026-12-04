# Claude Code Command — delete `relayFetchAwaited`, the helper nothing calls or imports

**Date:** 2026-12-04
**Branch:** main — commit directly, no feature branch, no PR
**Repos:** field-relay-nba
**Type:** cleanup — Rule 63 (no dead code in commits: every function has a caller). Deletes code; changes no behaviour.
**Status:** FILED — blocked on one condition, stated below; built the same session once it is lifted (Rule 87.4: filing is not the work).
**Origin:** Decision 5 of `CC-CMD-2026-12-04-relayfetch-cache-key.md`. That change had to touch `relayFetchAwaited` so a revived caller could not reopen the cache-key alias, and the helper has no caller, so the better change is to remove it, in its own commit.

## BUILD-ON-A: existing CC-CMDs searched by content, not title

`relayFetchAwaited` appears in two CC-CMDs: `CC-CMD-2026-07-08-afl-kali-kv-cache.md` and `CC-CMD-2026-12-04-relayfetch-cache-key.md`, plus `outbox/cc-afl-kali-relayfetch-fix-2026-07-08.md`. The 07-08 document's sentence "Do not delete or modify `relayFetch`/`relayFetchAwaited` — the other 22 callers still use them ... explicitly out of scope here" is a scope boundary of that task. It names callers that `relayFetchAwaited` does not have (below), and it is not a hold on this work. Its Task 3 moved the two Kali sites to `relayFetchKV`; that is the only CC-CMD that names a caller of this helper. Nothing here undoes or works around a ruling.

## Probe block (run first; Rule 87.1)

```
git log --oneline -5
grep -a 'relayFetchAwaited(' src/*.js | grep -avc 'function relayFetchAwaited'   # 0 call sites
grep -an "import .*cache-helpers" src/*.js                                        # index.js imports { relayFetch, relayFetchKV }; wp-resolver.js imports { relayFetchKV }
grep -ac "relayFetchAwaited" src/*.js | grep -v ':0'                             # the definition and its comments in cache-helpers.js, and one comment in wp-resolver.js
```

Measured 2026-12-04 at `9472a8fc` plus the uncommitted cache-key change: 0 call sites, 0 importers.

## Tasks

1. Delete `relayFetchAwaited` and its leading comment from `src/cache-helpers.js`.
2. Update the comment in `src/wp-resolver.js` that names it, only if it would otherwise state a fact that is no longer true (read the sentence first; do not rewrite its history).
3. `scripts/check-relay-cache-key.mjs` and `scripts/mutate-relay-cache-key.mjs`: drop the `relayFetchAwaited` rows. The assertion count and the mutant count change; both new numbers are measured, each mutant's declared failing set is re-derived from the mechanism before the first run, and a mismatch is investigated, not re-declared (Rule 90). The file header sentence "relayFetchAwaited has no caller in this repository today" goes with it.
4. `deploy.yml` and `guards.yml`: no edit expected (the steps call the scripts, not the helper). Confirm with `grep -n relayFetchAwaited .github/workflows/*.yml`, which must print nothing.

## Blocked by, unblocked when, verify

- **Blocked by:** DC3 of `CC-CMD-2026-12-04-relayfetch-cache-key.md`. A deletion in the same module while that deploy is unverified would make a failed DC3 harder to read and the cache-key commit harder to revert on its own.
- **Unblocked when:** DC3 has passed and is recorded in that document's Result section.
- **Verify:** `grep -a 'relayFetchAwaited' src/*.js | wc -l` prints 0 or only the one wp-resolver comment if Task 2 judged it still true; `node scripts/check-relay-cache-key.mjs | tail -1` prints `N of N PASS` with the new N; `node scripts/mutate-relay-cache-key.mjs | tail -1` prints `M of M mutants matched their declared failing set exactly` with the new M; `node scripts/check-odds-calls-guarded.mjs` and `node scripts/check-route-provenance.mjs` still pass.

## Done conditions

- The four verify commands above, each printing its stated line, with their output committed in `outbox/` beside the commit.
- `git diff --staged --stat` shows only `src/cache-helpers.js`, the two scripts, and (if Task 2 applied) `src/wp-resolver.js`; no workflow file.
- The `git show` of the commit is a pure deletion in `src/` apart from the comment edit: no added executable line.
