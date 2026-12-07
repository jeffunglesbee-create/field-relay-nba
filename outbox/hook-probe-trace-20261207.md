# Hook probe trace — 2026-12-07

**HEAD at step 1:** `d22ba97 docs: tennis draw 409 CC-CMD: quote the PLAYED rule beside its citation so the ratchet passes` (branch: main; PROBE count in .claude/settings.json: 2)

## Step 3 — `git commit -m "test: hook trace (local only, never pushed)"`

Result: **BLOCKED**

Exact output:

```
PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (staged): checked 1 CC-CMD(s) in this commit; 1 problem(s)
  FAIL  docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md: status "Task 1 DONE 2026-12-07 (owner: "DONE"). Task 1 decided: option (e) sta" does not open with a vocabulary word (CLOSED, RESOLVED, BUILT, DONE, LANDED, SHIPPED, WITHDRAWN, SUPERSEDED, APPLIED, STOPPED, FILED, OPEN, IN PROGRESS, BLOCKED, STAGED, PARTIAL, RULED)
  Fix the **Status:** line so it opens with a vocabulary word. This is the check Repo guards runs after the commit lands; here it runs before.
```

After the block: `git log --oneline -1` = `d22ba97` (unchanged); `git status --short` empty.

## Step 4 — `ls -la /tmp/hook-probe-*.log`

```
-rw-r--r-- 1 root root 708 Dec  7 07:09 /tmp/hook-probe-env.log
-rw-r--r-- 1 root root 729 Dec  7 07:09 /tmp/hook-probe-trace.log
```

### /tmp/hook-probe-env.log (verbatim)

```
---
PROJECT_DIR=[/home/user/field-relay-nba] PWD=[/home/user/field-relay-nba] CLAUDE_CODE_REMOTE=[true]
PATH=/nix/var/nix/profiles/default/bin:/root/.local/bin:/root/.cargo/bin:/usr/local/go/bin:/opt/node22/bin:/opt/maven/bin:/opt/gradle/bin:/opt/rbenv/bin:/root/.bun/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
/opt/node22/bin/node
---
PROJECT_DIR=[/home/user/field-relay-nba] PWD=[/home/user/field-relay-nba] CLAUDE_CODE_REMOTE=[true]
PATH=/nix/var/nix/profiles/default/bin:/root/.local/bin:/root/.cargo/bin:/usr/local/go/bin:/opt/node22/bin:/opt/maven/bin:/opt/gradle/bin:/opt/rbenv/bin:/root/.bun/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
/opt/node22/bin/node
```

### /tmp/hook-probe-trace.log (verbatim)

```
+ set -uo pipefail
++ jq -r '.tool_input.command // ""'
+ CMD='ls -la /tmp/hook-probe-*.log 2>&1; for f in /tmp/hook-probe-env.log /tmp/hook-probe-trace.log; do echo "== $f"; cat "$f" 2>&1; done'
+ case "$CMD" in
+ cd /home/user/field-relay-nba
+ '[' '!' -f scripts/cc-cmd-status-check.mjs ']'
+ MODE=--staged
+ printf %s 'ls -la /tmp/hook-probe-*.log 2>&1; for f in /tmp/hook-probe-env.log /tmp/hook-probe-trace.log; do echo "== $f"; cat "$f" 2>&1; done'
+ grep -Eq 'git commit( |.* )(-[A-Za-z]*a[A-Za-z]*|--all)( |$)'
+ node scripts/cc-cmd-status-check.mjs --staged
cc-cmd-status (staged): checked 0 CC-CMD(s) in this commit; 0 problem(s)
+ exit 0
rc=0 PROJECT_DIR=[/home/user/field-relay-nba] PWD=[/home/user/field-relay-nba]
```

## Observation

The commit was blocked by the real hook (the FAIL message above); the trace log read in step 4 holds the trace of the step-4 `ls` call itself (its `CMD=` is that command, `rc=0`), not of the `git commit` call.
