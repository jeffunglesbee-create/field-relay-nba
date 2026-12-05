# Claude Code Command — a revised outbox doc never reaches Drive

**Date:** 2026-12-05
**Branch:** main — commit directly, no feature branch, no PR
**Repos:** field-relay-nba
**Type:** C (tooling) — no relay behaviour, no deploy path (`deploy.yml` filters on `src/**`, `wrangler.toml`, `workers/**`)
**Status:** PARTIAL — Task 1 (say so, instead of staying silent) is built and its verification is Task 2; Task 3 (deliver revisions) is the owner's decision and is not built.
**Origin:** found while delivering ADR-005 (`outbox/ADR-005-espn-unofficial-api-tolerance-2026-12-05.md`). It was uploaded to Drive on first commit, then revised to record the owner's answers. The revision did not upload. The ADR is the Rule 45.3 record, so a stale copy in Drive is the harm.

## BUILD-ON-A: existing CC-CMDs searched by content

Searched `docs/CC-CMD-*.md` for `diff-filter`, `modified outbox`, `edited outbox`, `already-uploaded`. Two files match `diff-filter`; neither concerns uploads (`CC-CMD-2026-07-01-branch-enforcement-hook.md` filters staged `.js` files; `CC-CMD-2026-11-27-dead-crons-carry-forwards.md` matched on a different term). No CC-CMD covers this. The workflow's own header (SCHEDULED BACKSTOP, 2026-08-22) lists three silent-failure modes for delivery; a revised doc is a fourth and is not listed.

## What was measured (2026-12-05)

| claim | command or read | result |
|---|---|---|
| the push path selects added files only | `.github/workflows/drive-upload-outbox.yml`, "Find new outbox .md files" | `git diff --name-only --diff-filter=A "$BEFORE" HEAD -- 'outbox/*.md'` |
| the ledger path skips a revised doc too | same step, schedule branch | skips any basename already in `outbox/.drive-uploaded`; ADR-005's basename was there from the first upload |
| the revision was not sent | job log of push run 47556826554 (head `72c905d`) | `No new outbox files found`, while the ADR had changed in that push |
| a dispatch does send it | `workflow_dispatch` run 47556906340, `file_pattern` = the ADR's basename | success; Drive search by the new title returns one file, id `1kg-vm_zHKxwbRDG-Vp8YmOoNf6vk98Y7`, 12,827 bytes, equal to the local file's 12,827 |
| the stale copy stays | Drive search by the old title | id `1VXvJoWOtYsi9fn9qwiT3cuoaroctIYSC`, 11,247 bytes, still says the owner's confirmation is pending; the connector reports `canTrash: false` and `canEdit: false` for it |
| Apps Script source is not in this repo | `grep -rli "appsscript\|doPost(e)\|DriveApp"` over `*.gs *.js *.md *.yml`, no matches | whether the Apps Script can update a file in place is **unknown** |

**Coverage (Rule 91).** Outbox `.md` files modified after being added: 8, counted with `git log --diff-filter=M` over this clone, which is **shallow** (`git rev-parse --is-shallow-repository` prints `true`), so 8 is a lower bound and the real count is not known. Which of the 8 had been uploaded before the edit was not checked. One doc (ADR-005) is shown to have been affected.

## Tasks

1. **Say so.** In the push path, after the added-files selection, print a `::warning file=...::` for each outbox `.md` edited in the push, naming the dispatch that delivers it. It changes nothing about what is uploaded and cannot fail the step. Built in the commit that precedes this file. Proof it can fail on purpose (Rule 90), run in a scratch repository: with `--diff-filter=M` an edited file warns and an added file does not; with the filter broken to `Z` nothing prints.
2. **Verify it in a real run.** The push that carries this file also edits an outbox doc (the decision page, which now names the Drive ids above). Done condition: the job log of that push's `FIELD Outbox to Drive` run contains `edited outbox doc NOT uploaded to Drive` naming `outbox/espn-rule45-decision-page-2026-12-05.md`. The result is appended below.
3. **Deliver revisions (owner's decision, not built).** Options:
   - **A.** Push path selects `AM`. Every edit uploads a new copy. The Apps Script does not dedupe (the workflow header says Drive already holds several same-titled copies from repeated dispatches), so a stale copy and a current one carry the same title and nothing marks the latest.
   - **B.** The Apps Script updates in place by basename. No duplicates. Its source is not in this repo, so whether it can is unknown.
   - **C.** Leave delivery as it is; after revising an outbox doc, dispatch with `file_pattern` set to its basename. Task 1's warning says so on every such push.
   - **Recommendation: B**, because identical titles make a stale ADR indistinguishable from the current one, and the ADR-class records are the ones where that matters. Until B is possible, C with Task 1's warning. **Unblock:** the owner pastes the Apps Script source, or says whether it can update by name. **Verify when built:** edit an outbox doc, push, and a Drive search by its title returns exactly one file whose byte size equals the local file's.

## Done condition

Task 2's log line exists (artifact: the run id and the matching line, recorded below). Task 3 stays open until the owner chooses; it is a named decision, not a carry-forward.

## Result

(appended after the push)
