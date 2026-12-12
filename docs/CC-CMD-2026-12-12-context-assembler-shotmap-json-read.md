# CC-CMD 2026-12-12 — the `shotmap.json` club-fallback read in `buildBSDHistoryContext` has no writer

**Status:** FILED 2026-12-12. HELD for the owner's go-ahead. The owner's "Yes" of 2026-12-11 covered the `/momentum/` request and the read built on it (`docs/CC-CMD-2026-12-11-bsd-momentum-capture-dead-request.md`), and nothing wider (Rule 69). No code changed here.
**Repo:** field-relay-nba (`src/context-assembler.js`).
**Parent:** `docs/CC-CMD-2026-12-11-bsd-momentum-capture-dead-request.md`, whose "Adjacent finding, NOT changed" bullet recorded this and whose done condition was met on 2026-12-12 (reader run 49019610232: PASS). Filed as its own CC-CMD because that one is closed and a held item must not stay inside a closed document (Rule 87.4, BUILD-ON-A: the search by content, `git grep -il "shotmap\.json" -- docs outbox`, found the parent, its session doc and the 2026-06-25 outbox record above, and no other CC-CMD).

## Evidence (Rule 73: date, method, conditions)

Read 2026-12-12 at `origin/main` `0fa652b0`, before this file existed. Each line says what it does not show.

1. **No writer in the code, and none in the history.** `git grep -an "shotmap\.json" -- src scripts .github workers` returns three lines, all in `src/context-assembler.js`: two comments and one read (`env.FIELD_DATA.get` on `bsd/wc26/${match.bsd_event_id}/shotmap.json`). The history agrees: in a full clone (`git rev-parse --is-shallow-repository` prints `false`, 8565 commits) `git log -S"'shotmap'" -- src/index.js` prints nothing, and the first capture commit, `f1e1b1e4` (2026-06-25, whose subject says "momentum/shotmap/incidents/avg-positions"), requests `['momentum', 'stats', 'incidents', 'average-positions']`: the subject names a capture the code never made. `outbox/cc-bsd-history-context-2026-06-25.md` repeats it ("`a55ebd3` writes shotmap/momentum/incidents/avg-positions to R2"); that hash is not an object in this repository (`git cat-file -t a55ebd3` fails), so the claim cannot be checked and is not relied on. The read was added by `fec96d53` and re-pointed at `stats.json` for the World Cup by `90ee12ff`; the `shotmap.json` read is the part that stayed. The other `shotmap` hits in `src/index.js` are the vendor's `shotmap[]` array inside `/stats/` and the `/bsd/events/{id}/shotmap` route (which reads `/stats/`), not an R2 key. This does NOT show that nothing outside this repository ever wrote the key; item 2 is the bucket-side check.
2. **No object in the WC prefix.** `GET /bsd/r2/list?prefix=bsd/wc26/8346/` (relay, 200, 2026-12-12) lists exactly `incidents.json` (2724 B) and `stats.json` (14086 B), uploaded 2026-06-26. `GET /bsd/r2/read?key=` for `bsd/wc26/8345/shotmap.json`, `bsd/wc26/8346/shotmap.json` and `bsd/wc26/8341/shotmap.json` answered 404 each. Three matches of the World Cup; this is NOT a scan of the bucket.
3. **The read's prefix is the World Cup's.** The read builds `bsd/wc26/<id>/shotmap.json`; the club capture writes under `bsd/<slug>/<id>/` (11 slugs, listed in the 2026-12-12 reader artifact `outbox/bsd-club-capture-read-latest.json`). So the branch that calls itself a "club fallback" looks under the World Cup prefix. Whether `buildBSDHistoryContext` is ever called with a club match was not measured.
4. **No guard covers it.** `git grep -an "buildBSDHistoryContext" -- scripts test tests .github` returns nothing: the function is referenced only in `src/` (the section table of the assembler and `src/index.js` comments).

## Task 0: close the open premise first (one command each, run before any edit)

- `GET /bsd/r2/list?prefix=bsd%2Fwc26%2F&limit=1000` (follow the cursor), count keys whose last path segment is `shotmap.json`. Expected 0. Any non-zero count refutes "nothing writes it" and ends this CC-CMD at the finding.
- Find a caller that passes a club match: read the section table entry `bsd_history` (priority 7) and every route that builds it, and print the `bsd_event_id` source. If none can pass a club event, item 3 above is moot and the read is dead for a second reason.

## Task 1 (only when Task 0 reads 0 keys, and the owner has said go)

In `buildBSDHistoryContext`, remove the `else` branch that reads `shotmap.json` (the `_smO` read and the `_shots` fallback `_sm?.shots || _sm?.results || _sm?.statistics || []`, a chain of four terms, where Rule 76 caps a fallback chain at two levels). The World Cup branch (`_bsdStats?.shotmap`) is unchanged. Update the comments that name the file. Then run `bash scripts/absence-collapse-ratchet.sh` **and read its exit code**: if it exits 1 because a flagged site is gone, lower the baseline with the ratchet's own `--write-baseline` (the `|| []` here may or may not be a flagged site; that was not measured). That step is the one the parent CC-CMD's first deploy failed on.

## Task 2: a check that can fail (Rule 90)

Nothing guards this function. Before the removal, add a check that cuts out `buildBSDHistoryContext`, runs it over a stub `FIELD_DATA` whose `get` records its keys, and asserts: (a) a match whose `stats.json` carries a non-empty `shotmap` yields a `xG` summary and no `shotmap.json` read; (b) a match whose `stats.json` has an empty shotmap makes no `shotmap.json` read. Break it on purpose by restoring the read and require (b) to go red; restore.

## Done condition

`git grep -an "shotmap\.json" -- src scripts .github workers` prints only comment lines or nothing; `node --check src/context-assembler.js` exits 0; the Task 2 check exits 0 and its restore-the-read mutation exits non-zero; `bash scripts/absence-collapse-ratchet.sh; echo $?` prints 0; a `deploy.yml` run on the commit concludes `success`, read from GitHub. "Pushed" is not the done condition.

## Why held, and what unblocks it

- **Held because** it is production Worker code (a push to `src/**` deploys, about 40 minutes of gates) and the order did not name it. The cost of leaving it is one R2 `get` that returns null for a World Cup match whose `stats.json` shotmap is empty; nothing else.
- **Unblocked when** the owner says so. Verify with the Done condition above.
