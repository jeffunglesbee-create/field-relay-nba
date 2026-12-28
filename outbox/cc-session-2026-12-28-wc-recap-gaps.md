# Four World Cup recap gaps (2026-12-28)

Owner: "Yes to both" (push the notes; then fix all four gaps, test them, push to the relay's main, which deploys).
CC-CMD: `docs/CC-CMD-2026-12-28-wc-same-group-finals.md`.

## Built
1. `recomputeGroupStandings`: DELETE and INSERT in one `db.batch`. Two finals of one group in one request no longer stop
   the second one.
2. `writeWCResult`: nine matches have their finished recap under an older row id (`WC_RECAP_UNDER_OLDER_ID`). The writer
   puts that row on the card.
3. `restoreStoredRecap`: a card that cannot be written no longer makes the writer ask for a new recap.
4. The restored card carries KV metadata `restored`; `sweepKVBriefs` leaves it alone.

## Tested
- New rows of `scripts/check-stored-recap.mjs` on the old code: 15 of 75 failed. The five api-sports rows added later, on
  the code with four ids: 10 of 85 failed. After: 85 of 85.
- `scripts/mutate-stored-recap.mjs`: 37 of 37 mutants caught.
- `check-wc-tables-world-cup-only`, `check-v2-games-nba-board` and `check-v2-games-final-word` passed while the new batch
  call was throwing inside them: the route waits on its writers with `allSettled`. Each now fails on a rejected writer
  (red with `db.batch is not a function` first, then their database stand-ins took a batch). Mutants: 11/11, 15/15, 12/12.
- The 13 checks that name the World Cup writer or its database, run with every rejected promise traced: none rejected.

## Review
An adversarial workflow (three reviewers: standings, kept rows, sweep and card) ran on the first two commits. It found the
five matches this session had missed and the three checks above. Both fixed before the push. The rest is in the CC-CMD under
"Seen in review and not changed".

## Wrong statements made and corrected
- "8 corrected recaps are filed under the older name." Of those rows, 4 are recaps.
- "The other 11 get their first real recap on request." 5 of the 11 already had one, under the api-sports id. 6 had none.

## Two rows written over (found 20:29Z)
`game_recap_760416_2026-07-05` and `game_recap_760417_2026-07-05` were changed at 19:50:36Z: the sweep put the text of each
match's `game_recap_wc26_espn:` row over its own corrected text. The cause is the one this work's item 4 removes, and the
cards were from the live check of the earlier change. A check at 19:43Z had found both unchanged. No other World Cup row
changed in that window (`briefs.updated_at` since 17:35Z, read 20:30Z). The corrected texts are in
`outbox/wc-recap-corrections-2026-12-28.json`. Putting them back is a D1 write and has not been approved.

## Not done here
- `CONTRACTS.md` says the World Cup writer looks under no other row id. That is now wrong. The file must stay
  byte-identical with jubilant-bassoon, and no push there was approved.
- Live check after the deploy: pending.
