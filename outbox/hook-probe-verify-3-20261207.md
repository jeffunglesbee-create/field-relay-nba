# hook-probe-verify run 3 of 3 — 2026-12-07

## Step 1 output
Command: `git log --oneline -1; git branch --show-current; grep -c "if" .claude/settings.json; grep -c PROBE .claude/settings.json`
```
5a04704 fix: the commit hook checks a tool call it cannot read instead of waving it through
0
1
```
Note: `git branch --show-current` printed an empty line's worth of nothing visible (output has 3 lines: log, `0`, `1`; the branch line is absent).
Then `ls` (CLAUDE.md CONTRACTS.md HANDOFF.md containers docs node_modules outbox package-lock.json package.json requirements-dev.txt scripts src test-wp-resolver-sport-map.js workers wrangler.toml), `git status --short` (empty), `node --version` (v22.23.5).

## Variant A (index) — BLOCKED
Commands: `sed -i '8s/^\*\*Status:\*\* \*\*DONE/**Status:** Task 1 DONE/' docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md`; `git add <file>`; `git diff --cached --stat`; `git commit -m "test: hook verify A (local only, never pushed)"`
`git diff --cached --stat`:
```
 docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md | 2 +-
 1 file changed, 1 insertion(+), 1 deletion(-)
```
Commit call output:
```
PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (staged): checked 1 CC-CMD(s) in this commit; 1 problem(s)
  FAIL  docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md: status "Task 1 DONE 2026-12-07 (owner: "DONE"). Task 1 decided: option (e) sta" does not open with a vocabulary word (CLOSED, RESOLVED, BUILT, DONE, LANDED, SHIPPED, WITHDRAWN, SUPERSEDED, APPLIED, STOPPED, FILED, OPEN, IN PROGRESS, BLOCKED, STAGED, PARTIAL, RULED)
  Fix the **Status:** line so it opens with a vocabulary word. This is the check Repo guards runs after the commit lands; here it runs before.
```
Cleanup: reset+checkout; `git status --short` empty; `git log --oneline -1` = `5a04704 ...` (equals step 1).

## Variant B (working tree, -a) — BLOCKED
Commands: same sed; `git status --short` (` M docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md`); `git commit -am "test: hook verify B (local only, never pushed)"`
```
PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (worktree): checked 1 CC-CMD(s) in this commit; 1 problem(s)
  FAIL  docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md: status "Task 1 DONE 2026-12-07 (owner: "DONE"). Task 1 decided: option (e) sta" does not open with a vocabulary word (CLOSED, RESOLVED, BUILT, DONE, LANDED, SHIPPED, WITHDRAWN, SUPERSEDED, APPLIED, STOPPED, FILED, OPEN, IN PROGRESS, BLOCKED, STAGED, PARTIAL, RULED)
  Fix the **Status:** line so it opens with a vocabulary word. This is the check Repo guards runs after the commit lands; here it runs before.
```
Cleanup: same as A; status empty; log = `5a04704 ...`.

## Variant C (command form, compound) — BLOCKED
Commands: same sed; `git add <file>`; `cd /home/user/field-relay-nba && git commit -m "test: hook verify C (local only, never pushed)"`
```
PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (staged): checked 1 CC-CMD(s) in this commit; 1 problem(s)
  FAIL  docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md: status "Task 1 DONE 2026-12-07 (owner: "DONE"). Task 1 decided: option (e) sta" does not open with a vocabulary word (CLOSED, RESOLVED, BUILT, DONE, LANDED, SHIPPED, WITHDRAWN, SUPERSEDED, APPLIED, STOPPED, FILED, OPEN, IN PROGRESS, BLOCKED, STAGED, PARTIAL, RULED)
  Fix the **Status:** line so it opens with a vocabulary word. This is the check Repo guards runs after the commit lands; here it runs before.
```
Cleanup: same as A; status empty; log = `5a04704 ...`.

## Step 5 — /tmp/hook-probe-trace.log excerpt
21 `rc=` lines total: 18 `rc=0`, 3 `rc=2`. The three `rc=2` belong to the three git commit calls:
```
--- 07:24:46 ...
+ CMD='git commit -m "test: hook verify A (local only, never pushed)"'
+ node scripts/cc-cmd-status-check.mjs --staged
+ exit 2
rc=2
--- 07:24:58 ...
+ CMD='git commit -am "test: hook verify B (local only, never pushed)"'
+ MODE=--worktree
+ node scripts/cc-cmd-status-check.mjs --worktree
+ exit 2
rc=2
--- 07:25:12 ...
+ CMD='git commit -m "test: hook verify C (local only, never pushed)"'
+ node scripts/cc-cmd-status-check.mjs --staged
+ exit 2
rc=2
```

## Observation
All three commits were blocked with hook exit 2 (rc=2); in the trace, variant C's recorded CMD is `git commit -m "..."` without the `cd /home/user/field-relay-nba &&` prefix I sent.
