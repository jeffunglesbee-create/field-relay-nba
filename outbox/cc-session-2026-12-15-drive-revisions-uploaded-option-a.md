# CC session 2026-12-15 — a revised outbox doc now reaches Drive as a second file titled with the commit (owner's option A)

**Date:** 2026-12-15 · **Repo:** field-relay-nba · **Branch:** main · **CC-CMD:** `docs/CC-CMD-2026-12-05-revised-outbox-docs-never-reach-drive.md`, Task 3
**HEAD progression:** `b11fc0b3` (start) → `223a3420` (the workflow) → the commit that carries this file (the records) → one later commit that appends section 8 below.
**Scope:** `.github/workflows/drive-upload-outbox.yml` only. No `src/`, no `deploy.yml`, no Apps Script change, no credits.

## 1. The decision

The follow-up read of the same day found a session doc extended for eleven days at 12% of its size in Drive. Task 3 of the CC-CMD (deliver revisions) had waited on the owner since 2026-12-05, with three options: A (the push path selects added and modified files), B (the Apps Script updates in place), C (leave it).

The owner asked for Rule 42 on it: "what is the least disruptive change for this to achieve the results needed?" The analysis found three attempts that had not worked (the warning on every edited doc, which a green run hides; manual dispatches, which need someone to read the annotation; and the practice "a session's doc is a new file", which holds only for docs that are not extended) and a system that already named its own remedy. Option B is a script edit and a new web-app deployment version by the owner, with a probe first. Option A is one workflow file. The owner answered "Yes, option A".

## 2. What changed

Three edits in `.github/workflows/drive-upload-outbox.yml`, all on the push path (commit `223a3420`):

1. The select step uses `--diff-filter=AM` instead of `A`, so a doc modified in the push is selected together with the added ones.
2. The same step writes the modified docs to `/tmp/revised.txt` (`--diff-filter=M`). The `::warning` it used to print for each edited doc is removed; it was the stand-in for this.
3. The upload step appends ` — rev <first 7 of GITHUB_SHA>` to the title of each doc named in that file. The Apps Script makes one file per POST, so a revision is a second file, and the tag is what tells the two apart.

Unchanged: the first-push, `workflow_dispatch` and `schedule` paths (they write no revised list, so their titles stay plain), the ledger step (a revision's basename is already in the ledger, so it prints "ledger already current"), the job's 15-minute and 120-second limits.

## 3. Evidence (log: `outbox/drive-upload-select-sim-2026-12-15.log`, harness source inside)

A harness reads the `run:` text of the real select step and the real upload step out of the workflow file, runs them with `bash -e -c` in a scratch git repository of four commits, and points the upload at a local server that records every title and body. Eighteen rows over four trigger paths.

| subject | rows passed |
|---|---|
| the workflow before the edit (`b11fc0b3`) | 12 of 18; the six that need a revised doc fail (it selects only the three added docs) |
| the workflow after the edit (`223a3420`) | 18 of 18 |
| eight mutants of the edited text (old filter, suffix line removed, revised list written nowhere, list holding the added docs, `-x` dropped, every upload tagged, deleted docs selected, pathspec widened past `.md`) | 8 of 8 red; each anchor occurred once and was applied |
| ten workflow lints and the timeouts mutation harness | all exit 0; 28 of 28 timeouts mutations caught |

The rows cover: a modified doc is selected and tagged; an added doc is selected and plain; a doc added and edited in the same push is plain (it is new to Drive); a doc deleted in the push, a doc edited then reverted, and a non-`.md` file are not selected; `q.md` is plain while `q.md.md` is tagged; each upload carries the HEAD text of its file; the `grep … &&` line runs under `bash -e` and does not stop the loop for an added doc.

Premises checked before building (Rule 100), each by one command (output in the log): no workflow rewrites an outbox doc on a cadence (`live-verify-*.md`, the one automated writer, has 35 adds and 0 edits since 12-01); an em-dash in a Drive title survives the upload path (the 4,971-byte doc delivered at 09:56Z has one); renames of outbox docs since 12-01: 0; the most docs added or edited in one commit, over the whole shallow history of 8,598 commits: 5.

## 4. Coverage (Rule 91)

Simulated: four of four trigger paths of the select step, each followed by the real upload step against a stand-in for the Apps Script. Not simulated: the ledger step (unchanged, and it pushes to origin), the real Apps Script, Drive, and a GitHub-hosted runner. Section 8 is the read of the run and of Drive.

## 5. Callers of the edited steps (Rule 13)

The upload step reads `/tmp/new-files.txt` as before and now `/tmp/revised.txt`, written only by the push path. The ledger step reads `/tmp/uploaded-ok.txt`, basenames only. Scripts that read this workflow's text: `check-workflow-timeouts.mjs` and `mutate-workflow-timeouts.mjs` (it is their protected file), and, over every workflow, `check-push-lands.*`, `workflow-yaml-check.mjs`, `check-workflow-if-eval.mjs`, `check-spend-after-gate.mjs`, `check-no-literal-secret-writes.mjs` and `check-ancestor-guard-census.mjs`; all exit 0 (section 3). `check-commit-skip-prose.mjs` and `guards.yml` name the workflow in comments only. The warning's text is quoted only in the CC-CMD and in records (`git grep` outside `outbox/` and `HANDOFF.md`).

## 6. Volume, as measured on 2026-12-15 (shallow clone, so a lower bound)

Since 2026-12-01, 153 commits modified an outbox `.md`: 167 modifications of 39 docs, 11.1 a day over 15 days. Three running-log docs account for 71 of them (36, 21 and 14). A push uploads one copy per modified doc however many commits it carries, so 11.1 a day is the ceiling at this rate. At about 3 seconds per upload (the workflow's own figure: 899 docs in about 45 minutes) the 15-minute limit allows roughly 300 uploads in one push; the largest commit in the history touched 5 docs.

## 7. Limits of option A, accepted with the choice, each with its remedy

1. A failed upload of a revision is not retried by the daily sweep: the basename is already in the ledger. The run is red (the step exits 1). Remedy: dispatch with `file_pattern` the basename (a plain-titled copy).
2. A revision committed with the skip directive triggers no run. Remedy: the same dispatch. The convention in CLAUDE.md is that outbox commits do not carry it.
3. No in-place update: every revision adds a file and the older copies stay; the connector reports `canTrash` false on all of them. Option B is the way to have exactly one file per doc; the owner chose A.
4. The tag is the head commit of the push. When a push carries several commits, it is not necessarily the commit that edited the doc; the uploaded text is the head's text of the file.
5. A doc modified in a push whose first upload never happened gets its first Drive copy with the tag.
6. A pure rename is selected by neither the old filter nor the new one (0 in 15 days).
7. The nine other sessions' docs found stale on 12-15 stay stale until their next edit or one dispatch each.

The practice adopted this morning ("a session's doc is a new file; an outbox doc is not edited after its first push") is no longer needed for delivery. A new file per piece of work still keeps the Drive folder from collecting copies of one doc.

## 8. Live proof

The push that carries this file adds it (plain title). A later commit appends the verification below; the edited workflow selects that commit's change to this file as a modification, so Drive should hold two files for this doc, the second titled with ` — rev <sha7>`.

**Done condition (Rule 89):** a Drive search in folder `0ABxH84VndHL7Uk9PVA` for this doc's title returns two files; the second's title ends ` — rev <sha7>` where `<sha7>` is the later commit; its `fileSize` equals the byte size of this file at that commit; the first keeps the size of this file as first pushed.

**Push 1, read 2026-12-15.** Commit `eb91fcdd` carried the workflow (`223a3420`) and this file, added. Run 49564311634 (`FIELD Outbox to Drive`, event `push`) concluded success: 7 of 7 steps, 0.2 minutes. Its log shows the edited select step (`--diff-filter=AM` and the `/tmp/revised.txt` line), `Found 1 new file(s): outbox/cc-session-2026-12-15-drive-revisions-uploaded-option-a.md`, `OK … -> Drive doc 1A5l2hzyBuA-s9IFiuBR_EtXnUZuORr37` and `Results: 1 uploaded, 0 failed`. Read back with the Drive connector (`get_file_metadata`): that file is 8,016 bytes, equal to this file at `eb91fcdd` (`git cat-file -s`), in folder `0ABxH84VndHL7Uk9PVA`, and its title is this file's first line with no tag, which is right for an added doc. The ledger commit that followed (`67322a34`) added this file's basename to `outbox/.drive-uploaded`.

**Push 2, the commit that appends this block.** It modifies this file, so the edited workflow should select it as modified, write it to `/tmp/revised.txt`, and upload a second copy titled with ` — rev <sha7>`. The read of that run and of Drive (the two ids, the titles, the sizes against the repo file) is recorded in the Result of `docs/CC-CMD-2026-12-05-revised-outbox-docs-never-reach-drive.md` and in `HANDOFF.md`, and not here: editing this file again to record it would upload a third copy.
