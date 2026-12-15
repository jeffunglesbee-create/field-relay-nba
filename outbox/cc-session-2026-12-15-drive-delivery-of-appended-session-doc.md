# CC session 2026-12-15 — a session doc extended for eleven days was 12% in Drive; a follow-up read found it and one dispatch delivered it

**Date:** 2026-12-15 · **Repo:** field-relay-nba · **Branch:** main · **Code changed:** none (one workflow dispatch and records)
**Governing CC-CMD:** `docs/CC-CMD-2026-12-05-revised-outbox-docs-never-reach-drive.md` (Status PARTIAL; its Task 3 is the owner's decision and is not built). BUILD-ON-A: searched first; this finding is a data point for that CC-CMD, not a new one.

## 1. What was found (read only, 2026-12-15 09:50Z to 09:53Z)

A scheduled follow-up of this session read the runs of its records commits. Three `FIELD Outbox to Drive` runs (49501734726, 49501980242, 49502276509) concluded `success` with steps 4 and 5 (`Upload to Drive via Apps Script`, `Record delivered docs in the ledger`) skipped. The annotation on the latest one reads: `edited outbox doc NOT uploaded to Drive (push path uploads added files only). Dispatch with file_pattern=cc-session-2026-12-04-window-fingerprint.md`. A green conclusion says nothing about delivery here: the run is green when nothing was uploaded (Rule 91: the denominator is invisible).

- **Drive (connector search `title contains 'CC session 2026-12-04'`):** the copy of that doc was id `1k1w6iqhfGXfvlqAkmTbZgyy6wuX_AKYM`, created 2026-12-04T22:10:01Z, **13,866 bytes**. The file in the repo was **115,554 bytes**, 27 sections. The copy held 12.0% of the doc; the other 101,688 bytes, everything written after 12-04 22:09Z, were not in Drive.
- **git:** the doc was added in `ffe2f8b1` (12-04 22:09Z) and is touched by 37 commits on this clone, which is shallow, so 37 is a lower bound; 19 of them are since 2026-12-11 00:00Z. Every push that edited it produced the warning above.
- **Ledger:** `outbox/.drive-uploaded` has held the basename (line 454) since the first upload, so the 07:00Z sweep never sends it again either. Both paths skip a revised doc, by design (the workflow's own comment and the CC-CMD above say so).
- **Not only this doc.** Since 2026-12-11 00:00Z, ten `outbox/*.md` files were edited after their first upload (edits per file: 19, 14, 7, 2, 2, 2, 1, 1, 1, 1; shallow clone, lower bound), all in the ledger. One is this session's. The other nine belong to other sessions and were not dispatched.

## 2. What was done

One dispatch of `drive-upload-outbox.yml`, with `file_pattern` set to the basename: the remedy the warning names. The five newest dispatch runs of this workflow before it are all from 2026-12-05 (20:01Z to 22:04Z) and all `success`; the CC-CMD's own dispatches of that day are earlier ones (runs 47556906340, 47557179424, 47557181479). Run **49512436838**, `workflow_dispatch`, `success`, 09:53:00Z to 09:53:32Z: `Found 1 new file(s)`, `OK outbox/cc-session-2026-12-04-window-fingerprint.md -> Drive doc 1POddNvcEcC9kkrtOW47GMuv3LHUJ0s7j`, `Results: 1 uploaded, 0 failed`, the ledger step `ledger already current` (no commit).

**Read back from Drive:** `1POddNvcEcC9kkrtOW47GMuv3LHUJ0s7j`, **115,554 bytes**, equal to the repo file's size, created 09:53:14.968Z, same title as the stale copy. The stale 13,866-byte copy remains: the connector reports `canTrash: false` for both, so only the owner can trash it, and the Apps Script does not dedupe (the workflow header says Drive already holds several same-titled copies).

## 3. The practice change

Rule 67 asks for `outbox/cc-session-{date}-{scope}.md`, one per session. I added sections 20 to 27 to a doc named for 12-04, and no push can deliver an edit to it. From here: a new file for each piece of work, which the push path delivers when it is added, and no edit to an outbox doc after its first push. This doc is a new file for that reason. The 12-15 `deploy.yml` work is sections 26 and 27 of the old doc, and the dispatch above delivered them as they stood on `main` at 09:53Z (`b6d6af92` and the automated commits after it); any later edit to that doc would again stay out of Drive.

## 4. Open (Rule 74)

- **Task 3 of the CC-CMD, the owner's choice:** A (the push path selects added and modified files; every edit uploads a new same-titled copy), B (the Apps Script updates in place, which needs the owner to edit the script), or C (leave it, with the warning). This is one more data point for it: a doc extended section by section for eleven days was 12% delivered, nothing on the run's conclusion showed it, and nine other docs are in the same state. **Unblock:** the owner picks A, B or C. **Verify whichever is chosen** with the search used here: one file per basename, its size equal to the repo file's.
- **The nine other stale docs** (other sessions'): not dispatched from here. Each dispatch adds another same-titled copy; the owner decides whether to deliver them (file_pattern is the basename).
- **Not shown:** whether the Apps Script handles a doc of this size on every run (this one, 115,554 bytes, succeeded in 14 s); a larger one was not tried.
