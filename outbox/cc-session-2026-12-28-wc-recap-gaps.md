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
match's `game_recap_wc26_espn:` row over its own corrected text. That text is itself the corrected one, so the two rows state
nothing false; their own wording is what was lost. The cause is the one this work's item 4 removes, and the
cards were from the live check of the earlier change. A check at 19:43Z had found both unchanged. No other World Cup row
changed in that window (`briefs.updated_at` since 17:35Z, read 20:30Z). The corrected texts are in
`outbox/wc-recap-corrections-2026-12-28.json`.

**Put back 2026-12-28 21:35Z** (owner: "Yes to all"), each only while it still held the copy. Read back: both equal their own
corrected text (a character-by-character fingerprint computed in D1 matches the one computed from the correction file), 497 and
521 characters, word counts 84 and 86; no other World Cup row changed since 21:30Z.

## Not done here
- Done since (owner: "Yes to all"): `CONTRACTS.md` now names the nine older-id rows, in both repos.

## Live check (2026-12-28, after the deploy)
- Deploy run 52382153467 (`82c9b720d`) published 21:11:47Z, success. Repo guards run 52382153526, success.
- 21:17:59Z: `GET /v2/games?sport=wc26` for 2026-06-20 (3 games) and 2026-06-24 (6). Nine of nine cards filled, each equal to
  its stored row (eight against the correction file, 760465 in D1). Both matches of each same-group pair got a card.
- Read 21:27Z, after the 21:20 and 21:25 cron ticks: the nine cards unchanged; 322 World Cup recap and live rows, newest
  change still 19:50:36; no `kv_sweep` write since the request; standings of groups A, B, C, E and F as read before.
- **Not shown live:** that the copy job read these cards. It reads one page of 50 keys by name. The skip itself is covered by
  a mutant in `mutate-stored-recap.mjs`, and the real `withKvProvenance` wrapper keeps `restored` through put and list (run
  against a stand-in store). A second read is due after the cards expire, about 22:20Z.
- **What the request did write:** four `bracket_delta` rows (760448, 760463, 760465, 760466), each `significant:false` with no
  shifts, and the bracket object recomputed its stored projections. `writeWCResult` calls that object after the standings
  step, and the object skips only the last 50 results it holds. Whether these four had never reached it or had dropped out of
  the 50 is not known. The owner had been told the request would write nothing.

## Seen and not changed: other write-ups
An independent re-check of the 15 matches (read-only) confirmed the nine stored ids against ESPN and found no other finished
`game_recap`. Four of the six without one (760441, 443, 445, 452) have `night_owl` post-match write-ups, which this writer
does not read. Several `night_owl` rows carry factual errors (shot totals; 760463: they say Canada was eliminated, and Canada
went on to win a round of 32 match).

## Second read, after the cards expired (22:24Z)
322 World Cup recap and live rows. The only rows changed since 21:00Z are the two put back (760416 at 21:35:06, 760417 at
21:35:07). No `kv_sweep` row created since 21:17:46. The two older rows for 760465 and 760466 are unchanged, and the cards
for 760448, 760465 and 760466 are empty. So nothing was written over during the cards' whole hour.
