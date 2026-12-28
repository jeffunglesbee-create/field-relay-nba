# Claude Code Command — a finished World Cup match can still get a new recap, or no card

**Repo:** field-relay-nba · **Branch:** main, direct commits
**Status:** DONE — 2026-12-28. All four fixes deployed (`82c9b720d`), checked live at 21:27Z and again at 22:24Z after the cards expired; the two overwritten rows put back at 21:35Z (owner: "Yes to all"). The live check added four `bracket_delta` rows and changed no existing row.

Searched by content first (BUILD-ON-A): no CC-CMD covers the standings step. Related:
`docs/CC-CMD-2026-12-19-journalism-cost-levers.md` task 4 (a finished recap is written once).

## Probe first
`git log --oneline -5`; then read `writeWCResult`, `recomputeGroupStandings`, `sweepKVBriefs` (`src/index.js`) and
`src/stored-recap.js` at HEAD. Line numbers are not given on purpose.

## Found 2026-12-28 (after `ed9266a27`)
1. `recomputeGroupStandings` is a DELETE and then an INSERT, two separate statements. Finals of one request run together, so
   two matches of one group collide: `UNIQUE constraint failed: wc_group.group_id, wc_group.team`. The loser never reaches the
   BracketDO notify, the stored-recap restore or the recap request, and the rejection is not logged. Reproduced on the real
   worker with in-memory stores; 760414 showed it live. Which call loses depends on statement order, sometimes neither.
   `wc_group` in production equals the aggregate of `wc_results` (48 rows, 0 differences, read 2026-12-28).
2. The writer looks only under `game_recap_wc26_<id>` of the ESPN id. 15 group matches have no row there. By id and by
   both team names in `briefs` (read 2026-12-28):
   - **4** have a finished recap under `game_recap_FIFA World Cup_<n>`: 760439, 760448, 760453, 760463.
   - **5** have one under `game_recap_wc26_football:<apiSportsId>` (written 06-24 and 06-25): 760454 (1489401), 760455
     (1489400), 760459 (1539008), 760465 (1489406), 760466 (1489407). The goals in each agree with ESPN's match summary.
   - **6** showed none: 760441, 443, 445, 452, 469, 477. Their `game_recap` row under the cron's id is pre-match or in-play.
     (760441, 443, 445 and 452 have `night_owl` post-match write-ups, which the writer does not read.)
   This line first said all 15 had their recap under the cron's id, then that only 4 had one. Both were wrong: the second
   search did not look under the api-sports id. An adversarial review found it before the push.
3. `restoreStoredRecap` returns false when the card put fails, and the writer then overwrites the stored recap.
4. `sweepKVBriefs` copies a restored card over a different row of the same match.

5. Found 2026-12-28 at 20:29Z: `game_recap_760416_2026-07-05` and `game_recap_760417_2026-07-05` were written over at
   19:50:36Z. Each now holds the text of its `game_recap_wc26_espn:` row in place of its own corrected text (finding 4,
   from the live check of the earlier change, which restored unmarked cards). The corrected texts are `new_text` in
   `outbox/wc-recap-corrections-2026-12-28.json` (497 and 521 characters).

## Tasks, in this order
1. The writer keeps the older-id row as the recap for the nine listed matches only, under the id each is stored with. (A
   rule of "any stored `game_recap` of the match" would have shown 11 previews and in-play texts as final recaps.) Deploys
   in the same push as task 3, so that fixing the standings step writes nothing over a match that has a recap.
2. A recap that was read and is kept is never asked for again because the card put failed.
3. The standings DELETE and INSERT run as one `db.batch`.
4. The sweep leaves a card that was restored from the store where it is.
5. After the deploy, put the two overwritten rows back to their corrected texts. A write to production D1: owner's yes first.
   Done when both rows equal `new_text` and still do after a sweep tick.

## Done when (each with a mutant that fails)
- Two finals of one group in one request: both cards equal the stored texts, 0 queue jobs, `wc_group` equals the aggregate.
- Each of the nine matches, with only its older row: 0 queue jobs, that text on the card. A match outside the list with
  only a cron-form row: one queue job, nothing put on the card.
- A card put that throws: 0 queue jobs, stored row unchanged.
- One sweep after a restore: no `briefs` row changes.
- Every check that runs the World Cup writer fails when a writer call is rejected.
- Live, after the deploy: `GET /v2/games?sport=wc26&date=2026-06-20` (760448 and 760446 are both Group E; 760448 is one of
  the nine; all three matches of the date already have a recap). All three cards filled, `briefs` rows unchanged, and still
  unchanged after a sweep tick.

## Seen in review and not changed (older than this work, outside the approval)
- The six matches without a finished recap get one on request. The sweep picks its row by game, so if the new row's write
  fails, or a sweep tick lands between the card put and that write, the recap goes over the older pre-match or in-play row.
- A stored row that cannot be READ is asked for again (Rule 5: a failed archive read does not stop journalism). The answer
  is then saved over it.
- The integrity repair route copies a card into a row without looking at the `restored` mark.
- `sweepKVBriefs` reads one page of 50 keys and keeps no cursor. It also takes the `brief:game:<id>:failed` marker keys.
- `/v2/gio/journalism` can quote a pre-match row of an older id form as the note of a meeting.
