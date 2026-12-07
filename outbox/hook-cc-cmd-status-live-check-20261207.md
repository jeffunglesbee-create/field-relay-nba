# Hook delivery live check, 2026-12-07

HEAD at start (step 1): `40fe0a9` (branch `main`; `scripts/hook-cc-cmd-status.sh` exists; `.claude/settings.json` line 8 has `"hooks"`; tree clean).

Edit used for A and B: line 8 of `docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md`, `**Status:** **DONE` -> `**Status:** Task 1 DONE` (sed, one line).

## A — index (`git add` then commit): LANDED
Command: `git commit -m "test: hook delivery A (local only, never pushed)"`
Output:
```
[main 2561545] test: hook delivery A (local only, never pushed)
 1 file changed, 1 insertion(+), 1 deletion(-)
EXIT=0
```
No `checked 1 CC-CMD(s)`, no FAIL line. Status message "Checking staged CC-CMD status lines" seen: NO. Reset with `git reset --hard HEAD~1`.

## B — working tree (`git commit -am`): LANDED
Command: `git commit -am "test: hook delivery B (local only, never pushed)"`
Output:
```
[main 240a6c5] test: hook delivery B (local only, never pushed)
 1 file changed, 1 insertion(+), 1 deletion(-)
EXIT=0
```
No `checked 1 CC-CMD(s)`, no FAIL line. Status message seen: NO. Reset with `git reset --hard HEAD~1`.

## Control — `--allow-empty`: LANDED
Command: `git commit --allow-empty -m "test: control (local only, never pushed)"`
Output:
```
[main 7206c46] test: control (local only, never pushed)
EXIT=0
```
No hook output visible (a firing hook on a clean commit might also print nothing; the control cannot distinguish). Status message seen: NO. Reset with `git reset --hard HEAD~1`.

## Cause evidence (A and B landed)
`cat .claude/settings.json`:
```
{
  "mcpServers": {
    "github": {
      "type": "http",
      "url": "https://api.githubcopilot.com/mcp/"
    }
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "if": "Bash(git commit*)",
            "command": "bash \"$CLAUDE_PROJECT_DIR\"/scripts/hook-cc-cmd-status.sh",
            "timeout": 30,
            "statusMessage": "Checking staged CC-CMD status lines"
          }
        ]
      }
    ]
  }
}
```
`echo "$CLAUDE_PROJECT_DIR"` in the Bash tool: empty (printed `PROJ=[]`).

## What this shows
It shows that in this fresh cloud session, Claude Code did not block a commit with an out-of-vocabulary Status line and showed no hook status message, so the hook was not observed to run. It does not show anything about the hook's behaviour on a good status, which `node scripts/test-hook-cc-cmd-status.mjs` covers; it also does not establish why (not diagnosed, per instruction).
