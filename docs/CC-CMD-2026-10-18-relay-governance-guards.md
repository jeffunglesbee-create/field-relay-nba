# Claude Code Command — a status may contradict its own implementation, and a close-out need not name a session doc

**Date:** 2026-10-18
**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Type:** A (governance guard) — no production change
**Confidence gate:** >= 95 before any commit
**Status:** DONE 2026-10-22, `48cd06bd`, `fb925833`, `3fbcbb5d`. The close-out budget is 6, not 36 (the 36 read one of seven forms); see `outbox/cc-session-2026-10-22-relay-governance-guards.md`.

---

## What happened, and why a guard rather than a correction

`docs/CC-CMD-2026-10-16-cfl-archive-date-keying.md` read
`**Status:** NOT STARTED — not dispatched.` while **three commits cited it by
task number** — `3ad28bd` (TASK 3), `9e76e87` (TASK 4), `85a95da` (TASK 5.5) —
plus `3b2fef2` and `147f375` on the same work. The document said the work had
not begun; five commits said otherwise. Corrected by hand 2026-10-18.

Nothing caught it. `field-laboratory` has `scripts/cc-cmd-status-check.mjs`,
which caught chat's own out-of-vocabulary status yesterday. This repo has no
equivalent, so a status line can disagree with the tree indefinitely.

The same pull found the second half of Rule 67 unguarded here: a HANDOFF
close-out can land without naming a session doc, and nothing notices.

---

## Measured first, because both guards are ratchets and a ratchet needs a number

Counted 2026-10-18 at `147f375`, over `docs/CC-CMD-*.md` and `HANDOFF.md`:

| fact | count |
|---|---|
| CC-CMD files | **386** |
| …carrying a `**Status:**` line | **55** |
| …carrying **none** | **331** |
| …whose status falls outside the laboratory's vocabulary | **8** |
| HANDOFF close-out sections | **57** |
| …naming a `**Session doc:**` | **21** |
| …naming **none** | **36** |
| …naming one that **does not exist** | **0** |

Two readings of that table decide the whole design.

**First: the problem is absence, not malformation.** 331 of 386 CC-CMDs have no
status at all and 36 of 57 close-outs name no session doc. A direct port of the
laboratory's guard requires a status on every CC-CMD and would fail 331 times
on arrival. **A guard that is red before it is wired is the wallpaper failure**
`scripts/odds-coverage.mjs` documents at its own cost, and the one TASK 4 of the
CFL CC-CMD deliberately avoided by keeping its guard out of `guards.yml`. So
both of these are ratchets on the absence, with the measured number as the
budget, exactly like `docs/exposed-secrets.sha256`.

**Second: integrity where the field exists is already perfect — 0 close-outs
name a missing doc — so that half is a TRIPWIRE at 0, not a ratchet.** Two
different facts, two different budgets. Folding them into one number is the
mistake that let `RELAY_SHARED_SECRET: at most 33 occurrence(s)` read as a pass
for a count of zero.

---

## TASK 1 — `scripts/cc-cmd-status-check.mjs`, ported with this repo's vocabulary

Port the laboratory's script. Keep its two-list shape and its self-test.

**Add `RULED` to the non-terminal vocabulary.** Two of the eight
out-of-vocabulary statuses are `RULED`, both written by chat on 2026-10-18 for
`CC-CMD-2026-10-14-archive-game-unauthenticated-write` and
`CC-CMD-2026-10-14-push-cron-gambit-path`. That is a real state the
laboratory's list lacks — decided by the owner, not yet built — and this repo
has two of them. Add the word; do not rewrite the documents to fit a list that
is missing a state they legitimately occupy.

The remaining six leading words outside the vocabulary are `STOPPED` ×2,
`FALSIFYING`, `APPLIED`, `CAUSE` and `TASKS`. **Read each before deciding.**
Some are probably states worth naming; at least one (`TASKS`) looks like a
status line that is really a sentence. Judge them one at a time and report the
judgement — do not bulk-rewrite and do not bulk-admit.

Three checks, with these budgets:

1. **a status, where one exists, opens with a vocabulary word** — ratchet,
   budget set to whatever survives the reading above (8 before adding `RULED`,
   6 after).
2. **a CC-CMD carries a status line** — ratchet, **budget 331**. New CC-CMDs
   must carry one; the back catalogue is not the target.
3. **exactly one status line per document** — the laboratory's check, which has
   a real purpose: a second status further down can silently override the
   first. Expect 0; if not, that is a finding.

---

## TASK 2 — a close-out names a session doc that exists

New `scripts/check-closeout-session-doc.mjs`, two checks on `HANDOFF.md`:

1. **a close-out names a `**Session doc:**`** — ratchet, **budget 36**.
2. **every named session doc exists on disk** — **TRIPWIRE, budget 0.** All 21
   currently resolve. This half needs no grace because it has nothing to
   forgive.

Why this is the missing direction, stated precisely so the guard is not
mistaken for one that exists:

- `scripts/check-handoff-current.mjs` already covers **work → HANDOFF**: it
  fails when work lands that no close-out records, within `GRACE_DAYS`. It
  caught chat's `d1d1ad0` on 2026-10-18.
- `field-laboratory`'s `scripts/check-session-docs-indexed.mjs` covers
  **session doc → HANDOFF**: a doc that exists and is unreferenced. Its own
  header names the ambiguity it cannot resolve — *"A doc that exists and is
  unreferenced looks identical, from HANDOFF, to a session that never wrote
  one."*
- **Neither covers close-out → session doc.** That is this task.

Chat's own 2026-10-18 close-out is one of the 36 and will stay in the baseline:
it names no session doc because chat's write allowlist is `docs/`, `HANDOFF.md`
and `CODE_MAP.json`, so it cannot write `outbox/`. That is a real exemption
shape, not a violation, and the guard should not pretend otherwise. If the
reading in TASK 1 suggests chat-authored close-outs need their own marker,
report it rather than inventing one here.

---

## TASK 3 — wire them where they can fail

Both into `guards.yml`, which already fires on `docs/**`, `outbox/**` and
`**/*.md`. Both must pass on `main` the moment they land — that is what the
measured budgets are for.

Each needs `--self-test`, and each self-test must include a case that **fails**:
a fixture status outside the vocabulary, a fixture close-out naming a file that
does not exist. A ratchet nobody has watched fail is a ratchet nobody has
tested.

---

## FORBIDDEN

- **Do not require a status on all 386 CC-CMDs**, and do not add one to the 331
  that lack it. The back catalogue is history; the ratchet is for new work.
- **Do not rewrite a status to fit the vocabulary** before reading what state
  it is describing. `RULED` is the worked example: the document was right and
  the list was short.
- **Do not fold the two close-out checks into one number.** Absence and
  broken-reference are different facts and they have different budgets, 36 and
  0.
- **Do not lower a budget you have not measured**, and do not raise one to
  absorb a new violation — raising it is the failure the ratchet exists to
  catch.
- No PR. Commit to `main`.

## Done condition

1. Both scripts pass `--self-test`, each including an assertion that fails on a
   deliberately bad fixture.
2. Both pass on `main` at their measured budgets, and `guards.yml` runs them.
3. A one-line record of the judgement on each of the six remaining
   out-of-vocabulary statuses.
4. `node scripts/cc-cmd-status-check.mjs` would have failed on
   `CC-CMD-2026-10-16-cfl-archive-date-keying.md` as it read before the
   2026-10-18 correction. Demonstrate that against the old text — a guard
   written after an incident should be shown to catch that incident.

## Why both are small and still worth it

Neither guard finds a bug. They make two documents answerable: whether a
CC-CMD's stated condition matches the tree, and whether a close-out leads to the
session it summarises. This repo's protocol opens with "Read HANDOFF.md first",
and `check-handoff-current.mjs` already says what that instruction is worth —
*"that instruction is worth exactly what the document is."* These extend the
same argument one step, to the documents HANDOFF points at.

## Addendum 2026-12-07: the status check also runs before the commit (BUILD-ON-A: added here, not filed again)

**Why.** Task 1's check ran only in `guards.yml`, after a commit had landed on main. Commit `07569339` put a status line outside the vocabulary in `docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md`; `Repo guards` was red from then on, and the same document was edited twice more (`7d6498a7`, `00785974`) on a red main, one of them recording Task 5 built while the status line still said Task 5 was open. Owner, when asked which word the line should carry: "DONE, although this really should be automated" (the line is now DONE, `84a1dfc0`).

**Built.** `scripts/cc-cmd-status-check.mjs --staged` (and `--worktree`, for `git commit -a`): the same vocabulary, one-status-line and no-contradiction checks, over only the CC-CMDs the commit records, read from the index. A new CC-CMD must carry a status; a touched old one is not made responsible for the 331-document back catalogue. It prints its coverage ("checked N CC-CMD(s) in this commit"). Delivered by `scripts/hook-cc-cmd-status.sh`, a Claude Code PreToolUse hook on `git commit*` configured in `.claude/settings.json` (exit 2 blocks, a guard that cannot run blocks, `--no-verify` passes through), the same shape as field-tonight's `hook-staged-outbox.sh`. `scripts/test-hook-cc-cmd-status.mjs` runs the hook as Claude Code does, in a throwaway repo, 8 scenarios and 5 mutants (each broken part must change its scenario's answer; each mutation anchor is asserted unique), and runs in `guards.yml` after the status step. The checker's own self-test gained 7 rows, the first of them the Datamuse line verbatim.

**Premise tried before building (Rule 100): a second check that the status line is not STALE.** The probe: over the last 400 commits touching a CC-CMD (480 file-commits), how many add a progress section and leave the Status line unchanged? Result: 69 add a progress heading, 33 of those leave the status line unchanged. Nearly half, and no command can tell a stale line from a line that is rightly unchanged (a DONE document gets addenda). A gate would fire 33 times in 400 commits to catch an unmeasured few. **Not built, and not deferred work:** the vocabulary check is what the Datamuse failure actually broke; a staleness gate has no precision figure and is the owner's to ask for.

**Coverage, stated.** The hook covers Claude Code sessions run in this repository. It does not cover commits made through other tools (the FIELD Handoff commit tools), which `guards.yml` still catches afterwards, and it does not cover a session that does not load `.claude/settings.json`. The test runs the hook script as Claude Code invokes it; it does not run it inside a live Claude Code session. The one live attempt, in the session that built the hook, was NOT blocked (the commit went through and was reset; cause not determined; the settings were loaded before the hook was added). **Task 4 of this addendum, result (2026-12-07, `0511d59f`, a fresh session started after `cf385ac7`): NOT BLOCKED.** `git commit` with a bad status staged landed; `git commit -am` with it unstaged landed; no hook status message was shown (`outbox/hook-cc-cmd-status-live-check-20261207.md`, the tool output quoted). **This addendum's claim that the status check runs before the commit is therefore WITHDRAWN until the delivery is fixed:** what is proven is the script (`scripts/test-hook-cc-cmd-status.mjs`: 8 scenarios, 5 mutants), not that Claude Code runs it. Candidate causes, none yet measured: the `if` filter (documented as "best-effort"; whether `Bash(git commit*)` with no space matches is not documented), or project hooks not loading in that cloud session (documented as not applying in a cloud thread inside a Claude project; the session was created from a repository URL). The `$CLAUDE_PROJECT_DIR` dump in that file is the Bash tool's environment, not the hook's, and shows nothing. **Task 5 (numbered, not deferred):** a probe session separates the causes with three hooks that log to `/tmp`: one unfiltered, one `if: Bash(git commit*)`, one `if: Bash(git commit *)`. Done condition: `outbox/hook-probe-live-20261207.md` naming which of the three logs exist and what each recorded.

**Task 5, result (2026-12-07, `999a482d`, a fresh session): all three probes FIRED.** The unfiltered hook logged all 8 Bash calls; `Bash(git commit*)` and `Bash(git commit *)` each logged the `git commit` call (and, unexplained, the later log-dump call, so the `if` filter has false positives, consistent with "best-effort"). So project hooks DO load in a fresh cloud session created from a repository URL, and the `if` filter matches the commit with and without the space. Two of the three candidate causes above are refuted. The real hook was therefore very probably invoked in the earlier session and did not exit 2. The "no status message seen" reports of both fresh sessions are not evidence of anything: a spinner `statusMessage` is not in a tool result. **Task 6 (numbered, not deferred):** two temporary probes use the real `if` and run in the hook's own environment: `env` logs `$CLAUDE_PROJECT_DIR`, `$PWD`, `$PATH` and where `node`, `jq`, `bash`, `git` resolve; `trace` runs the real script under `bash -x` and logs its trace and exit code. Done condition: `outbox/hook-probe-trace-20261207.md` quoting `/tmp/hook-probe-env.log` and `/tmp/hook-probe-trace.log` from a fresh session in which a bad CC-CMD status was staged and `git commit` run; then a fix chosen from what the trace shows. The three Task 5 probes are removed in the same commit that adds these two.

**Task 6, result (2026-12-07, `db2c0b38`, a third fresh session): the real hook BLOCKED.** With a bad CC-CMD status staged, `git commit` was blocked with `PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (staged): checked 1 CC-CMD(s) in this commit; 1 problem(s)` and the failing line quoted; HEAD unchanged. The hook's own environment (`outbox/hook-probe-trace-20261207.md`): `CLAUDE_PROJECT_DIR=/home/user/field-relay-nba`, `node` at `/opt/node22/bin/node`, `jq` present (its trace ran), the script exits 0 on a non-commit and 2 on the bad status. So delivery works in at least one fresh session and did not in the first (`0511d59f`: both variants landed). **Why the first session differed is NOT established.** Differences I can list and have not tested: the first session had only the real hook, with the `if` filter; the third had the real hook plus two probes; the filter is documented as best-effort and, in the Task 5 probe, matched a command that does not contain `git commit`.

**Task 7 (numbered, not deferred), the fix that removes the least deterministic part:** the real hook no longer has an `if` filter; `scripts/hook-cc-cmd-status.sh` matches the command itself (`git commit` after a start, space or `;&|`; not `git -C x commit`, not `git  commit`; a harmless command that mentions it after a space is also matched, tested and documented). The test gained scenario I (3 checks) and mutant M6 (the filter removed): 9 scenarios, 14 checks, 6 mutants, all caught. **A defect I introduced in that same change and found by reading it back:** with the filter inside the script, an unreadable tool call (empty command) exited 0, so the guard failed open, against its own header. Fixed (`418e1c6d` carried the defect; the fix is the next commit): an empty command is checked anyway. Scenario J (`{}` on stdin with a bad status staged: exit 2) and mutant M7 (the guard removed) bring the test to 10 scenarios, 15 checks, 7 mutants, all caught; M6's mutation anchor went stale in that edit and the harness's own anchor check said so. One temporary append-only `trace` probe, unfiltered, logs every Bash call the script sees and its exit code to `/tmp/hook-probe-trace.log`. **Done condition:** three fresh sessions started after this commit each stage a bad status and run `git commit` and `git commit -am`; each quotes the tool output; 3 of 3 sessions BLOCKED on both variants restores this addendum's claim (coverage "3 sessions, 2 variants each"); any LANDED leaves it withdrawn and its trace log is the evidence. The probe is removed in the commit that records the result.

**Task 7, result (2026-12-07, `682bdb90`, `e7cf230b`, `ae226941`; three fresh sessions started at `5a047043`): 7 of 7 variants BLOCKED, the control LANDED.** Run 1: `git commit` (A) and `git commit -am` (B) blocked. Run 2: B and A blocked; `git commit --allow-empty` on a clean tree landed. Run 3: A, B and a compound `cd ... && git commit` (C) blocked. Each tool output is quoted in `outbox/hook-probe-verify-{1,2,3}-20261207.md` (`PreToolUse:Bash hook error: [command hook 1]: cc-cmd-status (staged|worktree): checked 1 CC-CMD(s) in this commit; 1 problem(s)` and the failing line); each session's trace log shows `rc=2` for exactly the blocked calls and `rc=0` for the rest (9, 10 and 21 `rc=` lines). `grep -c "if" .claude/settings.json` was 0 in all three: no `if` filter. **The claim that the status check also runs before the commit is RESTORED, with this coverage:** 3 fresh sessions, 7 blocked variants, 1 control landed, all on the configuration without the `if` filter, all with the temporary trace probe present (it always exits 0; the real hook entry is byte-identical after the probe's removal, which was not itself re-verified in a session). **Limits, stated:** (a) run 3's trace recorded variant C's command without the `cd /home/user/field-relay-nba &&` prefix that was sent, so the compound form was not exercised as sent in a live session; it is covered only by scenario I in the throwaway-repo test; (b) the first fresh session (`0511d59f`, the configuration with the `if` filter) landed both variants and the third (`db2c0b38`, the same configuration plus two probes) blocked: **why is not established**, so an intermittent cause under the old configuration is not ruled out and three sessions on the new one cannot exclude it either; (c) commits through the FIELD Handoff tools do not pass through the hook; `guards.yml` still catches those after the fact. The three temporary probes and the trace probe are removed.

**Local run before commit (coverage).** All 76 `run` steps of `guards.yml` were run locally, sequentially, with a 150 s cap per step: 73 passed. Three did not: step 31 (the cbbd mutation harness) hit my cap and was not completed; step 47 (the odds matcher) failed because the orphaned cbbd process kept writing gitignored `src/.mutant-tree-*` directories that `check-odds-history-units` scans, and passed 4 of 4 commands once the orphan was killed and the 180 leftovers removed; step 66 needs `RELAY_SHARED_SECRET`, which this container does not hold. None of the three touches the files this change adds or edits; CI runs all three.
