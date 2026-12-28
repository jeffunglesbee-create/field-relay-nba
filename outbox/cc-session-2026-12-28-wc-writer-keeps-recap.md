# The World Cup writer keeps a stored recap (2026-12-28)

Owner: "Yes to both", after being told that a request for a finished group-stage date writes a new recap over the stored one
and could undo the 231 + 11 corrections made the same day. Covering CC-CMD:
`docs/CC-CMD-2026-12-19-journalism-cost-levers.md` task 4.

## The defect
`writeWCResult` (called by `GET /v2/games?sport=wc26`, so also by `/v2/gio` for those matches, and by the
dead-hours sweep) enqueued a `game-brief` job on every call. The queue's only duplicate check is the card copy
`brief:game:<id>`, which expires after 3600 s. The upsert then wrote `brief_text` over `game_recap_wc26_<id>`.

## The change (same rule as the NHL finals writer, `src/stored-recap.js`)
- Before any fetch or enqueue, the stored row is put back on the card and the function returns.
- The job's hash is `f1:` + a hash of the two teams and the score. A row without that mark (every row written before this) is
  kept whatever it holds. A row with it is written again only when the score differs.
- No row, or a failed read, asks for the brief as before.

## Verified before the push
- `scripts/check-stored-recap.mjs` with the new rows on the old code: 9 of 56 failed (among them "a recap stored before facts
  hashes is not written again"). After the change: 55 of 55 (one row dropped with the card shortcut that was not built).
- `scripts/mutate-stored-recap.mjs`: 28 of 28 mutants caught (6 new ones for this writer).

## What it does not cover
- 15 of the 72 group matches have no `game_recap_wc26_` row (439, 441, 443, 445, 448, 452, 453, 454, 455, 459, 463, 465, 466,
  469, 477). Read 2026-12-28 from `wc_results` and `briefs`. A request that reaches the recap step for one of them still asks
  for a new write-up, which would then be listed first. 8 of the 15 have a corrected row under
  `game_recap_FIFA World Cup_<id>`, which this writer does not look up. (Corrected 2026-12-28: this line first said such a
  request writes one; when the match is the second of its group in the request it stops at the standings step first.
  Corrected again the same day: only 4 of those rows are recaps, 760439, 760448, 760453 and 760463; the others are
  pre-match or in-play texts. Five more of the 15 have a recap under `game_recap_wc26_football:<apiSportsId>`: 760454,
  760455, 760459, 760465, 760466. See `outbox/cc-session-2026-12-28-wc-recap-gaps.md`.)
- The second finished match of one group in one request is not reached: the standings step fails before the restore.
  Older than this change.
- If putting the card fails, `restoreStoredRecap` returns false and the writer asks for a new recap, which overwrites the
  stored one. Read in `src/stored-recap.js`; reproduced by a reviewer with a put that throws.
- The KV sweep can copy a restored card over another row of the same match (it prefers `game_live`, else the newest).
  Older than this change. No row had changed at 19:36Z. (20:29Z: two had, at 19:50:36Z, the rows of 760416 and 760417.
  See `outbox/cc-session-2026-12-28-wc-recap-gaps.md`.)
  All four are in `docs/CC-CMD-2026-12-28-wc-same-group-finals.md`.
- A wrong recap is no longer replaced by asking for its date again.
- `CONTRACTS.md` describes the kept-recap rule for the cron and NHL writers only. The sentence for this writer is not added:
  the file must stay byte-identical with jubilant-bassoon, and no push there was approved.

## Live check after the deploy (2026-12-28, deploy run 52361617709, commit `ed9266a27`)
- `GET /v2/games?sport=wc26&date=2026-06-11` (two finals, both Group A): the card for 760415 held the stored text
  (`contextHash` -19b46f79); the card for 760414 stayed empty. Cause: the standings step, above.
- `date=2026-06-12` (760416 Group B, 760417 Group D): both cards equal the corrected texts.
- D1 after both: no `wc-result` prompt record, 83 World Cup recap rows, none changed since the corrections were applied.
  Checked 4 of 72 group matches.
