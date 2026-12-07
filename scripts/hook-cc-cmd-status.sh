#!/usr/bin/env bash
# Claude Code PreToolUse guard: refuse a `git commit` that stages a docs/CC-CMD-*.md whose **Status:** line is outside the
# vocabulary, repeated, or contradicted by a closing section (scripts/cc-cmd-status-check.mjs --staged). Repo guards runs the
# same check only after a commit has landed on main; this runs before. Delivered from .claude/settings.json, so it needs no
# install step; it covers Claude Code sessions in this repository, NOT commits made through other tools (the FIELD Handoff
# commit tools), which Repo guards still catches afterwards. EXIT 2 BLOCKS; a guard that cannot run exits 2 rather than 0
# (failing open is the state field-laboratory measured). `--no-verify` passes through: that is the documented override.
# `git commit -a` / `--all` stages nothing before the hook runs, so those read the working tree instead of the index.
set -uo pipefail
CMD=$(jq -r '.tool_input.command // ""' 2>/dev/null)
case "$CMD" in *--no-verify*) exit 0 ;; esac
# No `if` filter in .claude/settings.json: the docs call it best-effort, and the first fresh-session check landed a bad status through it. The command is
# matched here instead, deterministically. `git commit` with ordinary spacing; `git -C dir commit` and `git  commit` are NOT matched.
# An empty command means the tool call could not be read (jq missing or an unexpected shape): the guard cannot tell what is being run, so it checks anyway rather than fail open.
if [ -n "$CMD" ]; then printf '%s' "$CMD" | grep -Eq '(^|[;&|[:space:]])git[[:space:]]+commit([[:space:]]|$)' || exit 0; fi
cd "${CLAUDE_PROJECT_DIR:-$(dirname "$(dirname "$(readlink -f "$0")")")}" || { echo "hook-cc-cmd-status: cannot reach the project directory; blocking." >&2; exit 2; }
if [ ! -f scripts/cc-cmd-status-check.mjs ]; then echo "hook-cc-cmd-status: scripts/cc-cmd-status-check.mjs is missing; blocking." >&2; exit 2; fi
MODE=--staged
if printf '%s' "$CMD" | grep -Eq 'git commit( |.* )(-[A-Za-z]*a[A-Za-z]*|--all)( |$)'; then MODE=--worktree; fi
node scripts/cc-cmd-status-check.mjs "$MODE" >&2 || exit 2
exit 0
