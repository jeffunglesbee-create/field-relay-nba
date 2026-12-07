# Hook probe, live session, 2026-12-07

HEAD at start and end of the session: `432dc4c` (ci: three temporary logging probe hooks to find why the commit hook did not fire)

Session notes (observed, not interpreted):
- The probe commit was created as `b5b870a` on a **detached HEAD** (`git branch --show-current` prints nothing). It was removed with `git reset --hard HEAD~1`, never pushed. The first reset attempt was denied by the auto-mode classifier; after `git status --short` showed a clean tree, one retry on its own succeeded. After the reset, `git log --oneline -1` printed `432dc4c ...`, equal to step 1.
- Step 1's `ls` ran after the unfiltered hook had already fired for that very call, which is why the unfiltered log exists in the step 1 output.

## Step 1 raw output

```
432dc4c ci: three temporary logging probe hooks to find why the commit hook did not fire
3
-rw-r--r-- 1 root root 639 Dec  7 06:58 /tmp/hook-probe-unfiltered.log
```

## Step 4 raw output

```
-rw-r--r-- 1 root root 1340 Dec  7 06:59 /tmp/hook-probe-if-nospace.log
-rw-r--r-- 1 root root 1340 Dec  7 06:59 /tmp/hook-probe-if-space.log
-rw-r--r-- 1 root root 4881 Dec  7 06:59 /tmp/hook-probe-unfiltered.log
== /tmp/hook-probe-if-nospace.log
{...,"tool_name":"Bash","tool_input":{"command":"git commit --allow-empty -m \"probe: local only, never pushed\"","description":"Create local-only empty probe commit"},"tool_use_id":"toolu_01B7wK78oRsmbuj3g8jjdrDQ"}

{...,"tool_name":"Bash","tool_input":{"command":"ls -la /tmp/hook-probe-*.log 2>&1; for f in /tmp/hook-probe-*.log; do echo \"== $f\"; cat \"$f\"; done 2>&1; echo \"CLAUDE_CODE_REMOTE=$CLAUDE_CODE_REMOTE\"; claude --version 2>&1 | head -1","description":"Dump probe logs and environment info"},"tool_use_id":"toolu_01VsNZ3wBY53mdx1PtCWuRWA"}

== /tmp/hook-probe-if-space.log
(same two records as if-nospace, byte-for-byte identical size 1340)

== /tmp/hook-probe-unfiltered.log
(8 records, one per Bash call in this session, in order)
  1. git log --oneline -1; grep -c PROBE .claude/settings.json; ls -la /tmp/hook-probe-*.log 2>&1
  2. echo probe-before-commit
  3. git commit --allow-empty -m "probe: local only, never pushed"
  4. git reset --hard HEAD~1; git log --oneline -1; git branch --show-current
  5. git status --short; git log --oneline -3
  6. git reset --hard HEAD~1
  7. git log --oneline -1; git branch --show-current
  8. ls -la /tmp/hook-probe-*.log 2>&1; for f in ...   (the step 4 dump command)
CLAUDE_CODE_REMOTE=true
2.1.337 (Claude Code)
```

(Each record also carries session_id, transcript_path, cwd, scratchpad_dir, prompt_id, permission_mode "auto", effort, hook_event_name "PreToolUse", tool_use_id; elided above as `{...}`. Unfiltered holds 8 distinct commands as listed; record 4 and 6 are the two reset attempts, the first of which was denied by the classifier but still logged by PreToolUse.)

## Table

| probe | log file present | tool calls recorded (`command` field) |
|---|---|---|
| unfiltered | yes | all 8 Bash calls listed above |
| if-nospace (`Bash(git commit*)`) | yes | `git commit --allow-empty -m "probe: local only, never pushed"`; and `ls -la /tmp/hook-probe-*.log 2>&1; for f in /tmp/hook-probe-*.log; do echo "== $f"; cat "$f"; done 2>&1; echo "CLAUDE_CODE_REMOTE=$CLAUDE_CODE_REMOTE"; claude --version 2>&1 | head -1` |
| if-space (`Bash(git commit *)`) | yes | the same two commands as if-nospace |

"PROBE" statusMessage shown to me in this session: **no** (none appeared in any tool result or message I received).

## What it shows

All three logs are present; unfiltered recorded every Bash call, and both `if` probes recorded the `git commit` call (plus, unexpectedly, the step 4 dump command, which does not contain the text "git commit"); this is stated as observed without interpretation.
