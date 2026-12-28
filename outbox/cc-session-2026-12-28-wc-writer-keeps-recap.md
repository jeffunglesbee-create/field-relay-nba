# The World Cup writer keeps a stored recap (2026-12-28)

Owner: "Yes to both", after being told that a request for a finished group-stage date writes a new recap over the stored one
and could undo the 231 + 11 corrections made the same day. Covering CC-CMD:
`docs/CC-CMD-2026-12-19-journalism-cost-levers.md` task 4.

## The defect
`writeWCResult` (called by `GET /v2/games?sport=wc26`, so also by `/v2/gio` for those matches, the admin seed and the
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
  469, 477). A request for their date still writes one, once, as before; that new write-up would then be the newest for the
  match. Read 2026-12-28 from `wc_results` and `briefs`.
- A wrong recap is no longer replaced by asking for its date again.
- `CONTRACTS.md` describes the kept-recap rule for the cron and NHL writers only. The sentence for this writer is not added:
  the file must stay byte-identical with jubilant-bassoon, and no push there was approved.
