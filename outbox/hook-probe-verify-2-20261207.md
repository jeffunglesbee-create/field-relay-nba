# Hook probe verify — run 2 of 3 (2026-12-07)

## Step 1
Command: `git log --oneline -1; git branch --show-current; grep -c "if" .claude/settings.json; grep -c PROBE .claude/settings.json`
```
5a04704 fix: the commit hook checks a tool call it cannot read instead of waving it through
0
1
```
(Branch line was empty: HEAD is detached from refs/heads/main — confirmed with `git status`: "HEAD detached from refs/heads/main".)
Four values: `5a04704`; branch `` (empty, detached); `grep -c "if"` = 0; `grep -c PROBE` = 1.

## Variant B (working tree, -a) — BLOCKED
Command: `git commit -am "test: hook verify B (local only, never pushed)"`
```
PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (worktree): checked 1 CC-CMD(s) in this commit; 1 problem(s)
  FAIL  docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md: status "Task 1 DONE 2026-12-07 (owner: "DONE"). Task 1 decided: option (e) sta" does not open with a vocabulary word (CLOSED, RESOLVED, BUILT, DONE, LANDED, SHIPPED, WITHDRAWN, SUPERSEDED, APPLIED, STOPPED, FILED, OPEN, IN PROGRESS, BLOCKED, STAGED, PARTIAL, RULED)
  Fix the **Status:** line so it opens with a vocabulary word. This is the check Repo guards runs after the commit lands; here it runs before.
```
No new commit; after `git checkout --` status empty, HEAD `5a04704` = step 1.

## Variant A (index) — BLOCKED
Command: `git add <file>; git diff --cached --stat; git commit -m "test: hook verify A (local only, never pushed)"`
stat: ` docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md | 2 +-` / `1 file changed, 1 insertion(+), 1 deletion(-)`
```
PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (staged): checked 1 CC-CMD(s) in this commit; 1 problem(s)
  FAIL  docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md: status "Task 1 DONE 2026-12-07 (owner: "DONE"). Task 1 decided: option (e) sta" does not open with a vocabulary word (CLOSED, RESOLVED, BUILT, DONE, LANDED, SHIPPED, WITHDRAWN, SUPERSEDED, APPLIED, STOPPED, FILED, OPEN, IN PROGRESS, BLOCKED, STAGED, PARTIAL, RULED)
  Fix the **Status:** line so it opens with a vocabulary word. This is the check Repo guards runs after the commit lands; here it runs before.
```
After reset+checkout: status empty, HEAD `5a04704`.

## Control (clean tree, --allow-empty) — LANDED
Command: `git commit --allow-empty -m "test: control (local only, never pushed)"`
```
[detached HEAD 0153bfc] test: control (local only, never pushed)
```
Then `git reset --hard HEAD~1` -> `HEAD is now at 5a04704 ...`; `git log --oneline -1` = `5a04704` = step 1.

## Step 5 — /tmp/hook-probe-trace.log (excerpt)
`rc=` lines: 14 (grep -c "rc=", counted before the cat call itself added its own entry... the count printed by the final call was 14, which includes 13 earlier calls plus that call's own trace written before grep ran).
git commit calls:
- B: `CMD='git commit -am "test: hook verify B (local only, never pushed)"'` ... `+ MODE=--worktree` `+ node scripts/cc-cmd-status-check.mjs --worktree` ... `+ exit 2` `rc=2`
- A: `CMD='git commit -m "test: hook verify A (local only, never pushed)"'` ... `+ MODE=--staged` `+ node scripts/cc-cmd-status-check.mjs --staged` ... `+ exit 2` `rc=2`
- Control: `CMD='git commit --allow-empty -m "test: control (local only, never pushed)"'` ... `+ MODE=--staged` `cc-cmd-status (staged): checked 0 CC-CMD(s) in this commit; 0 problem(s)` `+ exit 0` `rc=0`
All other `rc=` lines are `rc=0` (non-commit calls; the commit regex did not match).

## Observation
The script exited 2 on B and A and Claude Code returned a hook error with no new commit; the control exited 0 and committed.
