# The banned-provider guard reaches a named repository by its directory (the relay's copy)

Date: 2027-01-02 (UTC). Scope: `scripts/check-no-bdl.mjs`, replaced by the laboratory's new copy, byte for byte. Nothing
under `src/`, no workflow, no route and no binding is changed.

**HEAD progression:** `bcc47ff06` → `0507cf48c` (the guard) → the commit carrying this note.

**State when this was written (05:38 UTC):** committed locally on `main`, not pushed. The push is approved by the owner's
words below. It is made after the deploy run of `041395477` (run 53251551913) has ended, because that run can commit
its own records to `main`.

Owner, 2027-01-02: "Yes to all, for all", the reply to a two-part question of mine whose second part was this fix in the
laboratory, the relay and the app. Then: "All open decision pushes approved".

## Why

The guard's self-test makes scratch repositories in a temporary folder. Run by a commit hook in a linked git worktree, it
ran `git init` and `git add -A` with the hook's `GIT_DIR` and `GIT_INDEX_FILE`, so both commands reached the
repository being committed. Measured in the laboratory on 2027-01-02, in a scratch clone: self-test 40 of 42, `core.bare`
set to true, and a commit that deleted 3,161 files.

Nothing of this was seen in this repository. Its copy changes because the guard is built in the laboratory and the three
copies (laboratory, relay, app) are kept byte-identical.

## What changed (one commit, `0507cf48c`)

`scripts/check-no-bdl.mjs` is the laboratory's new copy: 31501 bytes, sha256 `9de8c1d997dc0d68fa1476d9d4d4b5f2498616dcca6fbbd8c6909994b0bc5d3d`. Before: 26115 bytes, sha256
`f9541603d072fb757a90818fabd2851d4602feacab9f415e5abf8c35b262909a`, which was the laboratory's previous copy byte for byte.

The two rules, as the file's header states them:

1. A repository NAMED by its directory (`--root DIR`, a scratch repository of `--self-test`) is reached with every
   `GIT_*` variable removed. A scratch repository also takes no git configuration from outside it.
2. A run with no `--root` keeps the variables git gave it. `guards.yml` and `deploy.yml` run the guard that way, so
   what those two steps read is unchanged.

## Checked here

| check | result |
|---|---|
| this copy against the laboratory's | identical (`cmp`) |
| `node scripts/check-no-bdl.mjs --self-test` | 46 of 46 (was 42 of 42) |
| `node scripts/check-no-bdl.mjs` on this repository | PASS, 0 hits; checked 8,596 of 8,596 tracked files, scanned 1,345 |

The four new cases are broken on purpose in the laboratory, where the break harness lives (73 of 73 there, seven new
entries); this repository carries the guard only. The laboratory's record has the measurements, the cases and what was
not verified: `outbox/cc-session-2027-01-02-guard-scratch-repos.md` in `field-laboratory`.

## Verified here, and not

- Verified here: the two commands the workflows run (`--self-test`, then the guard), on this tree.
- Not verified until the push: `guards.yml` on a runner with the new copy. `deploy.yml` runs the guard only on a push
  that touches `src/**`, `wrangler.toml` or `workers/**`, and this push touches none of them.

## Carry-forwards

None here. The laboratory's record names two other self-tests that make scratch repositories and were read, not run.
