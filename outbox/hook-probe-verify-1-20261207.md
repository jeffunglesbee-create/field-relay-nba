# Hook probe verify — run 1 of 3 (2026-12-07)

## Step 1
Command: `git log --oneline -1; git branch --show-current; grep -c "if" .claude/settings.json; grep -c PROBE .claude/settings.json`

```
5a04704 fix: the commit hook checks a tool call it cannot read instead of waving it through
(empty line / no output from git branch --show-current)
0
1
```

Recorded values: HEAD `5a04704`; branch `` (empty); `grep -c "if"` = 0; `grep -c PROBE` = 1.
Follow-up read-only check: `git status -sb | head -3` -> `## HEAD (no branch)`; `git rev-parse --abbrev-ref HEAD` -> `HEAD` (detached HEAD).

## Variant A (index)
Edit + stage:
`sed -i '8s/^\*\*Status:\*\* \*\*DONE/**Status:** Task 1 DONE/' docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md && git add docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md && sed -n '8p' docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md | cut -c1-60; git diff --cached --stat`

```
**Status:** Task 1 DONE 2026-12-07** (owner: "DONE"). Task 1
 docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md | 2 +-
 1 file changed, 1 insertion(+), 1 deletion(-)
```

Command: `git commit -m "test: hook verify A (local only, never pushed)"`

```
PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (staged): checked 1 CC-CMD(s) in this commit; 1 problem(s)
  FAIL  docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md: status "Task 1 DONE 2026-12-07 (owner: "DONE"). Task 1 decided: option (e) sta" does not open with a vocabulary word (CLOSED, RESOLVED, BUILT, DONE, LANDED, SHIPPED, WITHDRAWN, SUPERSEDED, APPLIED, STOPPED, FILED, OPEN, IN PROGRESS, BLOCKED, STAGED, PARTIAL, RULED)
  Fix the **Status:** line so it opens with a vocabulary word. This is the check Repo guards runs after the commit lands; here it runs before.
```

Result: **BLOCKED**

Cleanup (`git log --oneline -1; git reset -q HEAD <file>; git checkout -- <file>; echo "status:"; git status --short; echo "---"; git log --oneline -1`):

```
5a04704 fix: the commit hook checks a tool call it cannot read instead of waving it through
status:
---
5a04704 fix: the commit hook checks a tool call it cannot read instead of waving it through
```

## Variant B (working tree, -a)
Edit (no add): `sed -i '8s/^\*\*Status:\*\* \*\*DONE/**Status:** Task 1 DONE/' docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md; git status --short`

```
 M docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md
```

Command: `git commit -am "test: hook verify B (local only, never pushed)"`

```
PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (worktree): checked 1 CC-CMD(s) in this commit; 1 problem(s)
  FAIL  docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md: status "Task 1 DONE 2026-12-07 (owner: "DONE"). Task 1 decided: option (e) sta" does not open with a vocabulary word (CLOSED, RESOLVED, BUILT, DONE, LANDED, SHIPPED, WITHDRAWN, SUPERSEDED, APPLIED, STOPPED, FILED, OPEN, IN PROGRESS, BLOCKED, STAGED, PARTIAL, RULED)
  Fix the **Status:** line so it opens with a vocabulary word. This is the check Repo guards runs after the commit lands; here it runs before.
```

Result: **BLOCKED**

Cleanup (same command as above):

```
5a04704 fix: the commit hook checks a tool call it cannot read instead of waving it through
status:
---
5a04704 fix: the commit hook checks a tool call it cannot read instead of waving it through
```

## Step 5 — /tmp/hook-probe-trace.log
`rc=` lines in the log at read time: 9 (`grep -c "rc="` printed 12 because 3 lines of the cat/grep call's own CMD text contain the string `rc=`). Sequence: `rc=0, rc=0, rc=0, rc=2, rc=0, rc=0, rc=2, rc=0, rc=0`.

Lines for the two git commit calls:

```
--- 07:24:33 PROJECT_DIR=[/home/user/field-relay-nba]
+ CMD='git commit -m "test: hook verify A (local only, never pushed)"'
+ grep -Eq '(^|[;&|[:space:]])git[[:space:]]+commit([[:space:]]|$)'
+ cd /home/user/field-relay-nba
+ '[' '!' -f scripts/cc-cmd-status-check.mjs ']'
+ MODE=--staged
+ grep -Eq 'git commit( |.* )(-[A-Za-z]*a[A-Za-z]*|--all)( |$)'
+ node scripts/cc-cmd-status-check.mjs --staged
cc-cmd-status (staged): checked 1 CC-CMD(s) in this commit; 1 problem(s)
+ exit 2
rc=2
--- 07:24:46 PROJECT_DIR=[/home/user/field-relay-nba]
+ CMD='git commit -am "test: hook verify B (local only, never pushed)"'
+ grep -Eq '(^|[;&|[:space:]])git[[:space:]]+commit([[:space:]]|$)'
+ cd /home/user/field-relay-nba
+ '[' '!' -f scripts/cc-cmd-status-check.mjs ']'
+ MODE=--staged
+ grep -Eq 'git commit( |.* )(-[A-Za-z]*a[A-Za-z]*|--all)( |$)'
+ MODE=--worktree
+ node scripts/cc-cmd-status-check.mjs --worktree
cc-cmd-status (worktree): checked 1 CC-CMD(s) in this commit; 1 problem(s)
+ exit 2
rc=2
```

(FAIL detail lines omitted here; identical to the tool outputs quoted above.) All other traced calls ended `exit 0` / `rc=0`.

## Observation
Both git commit variants (index and `-am`) were blocked by the hook with exit 2; no commit landed in either case; the trace shows `rc=2` for exactly those two calls and `rc=0` for the seven others. Note: HEAD was detached in this session (`HEAD (no branch)`).
