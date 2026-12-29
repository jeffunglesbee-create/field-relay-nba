# 2026-12-29: three small fixes, and what the stored-text work left

## The three fixes (deployed in run 52518908959)

| Commit | What it does | Check |
|---|---|---|
| `d1606778a` | The day list serves one copy of a doubled NBA, WNBA or NHL game. 76 second copies are kept in the table and not served; other reads still see them. Deleting them needs the owner's word. | rows in `scripts/check-archive-event-row.mjs` |
| `603fe34cc` | The soccer record check reads a record a side "holds", and soccer prompts say a three-part record is wins, draws, losses. First production read: 2026-12-29 23:10 UTC. | `scripts/check-final-recap-record.mjs`, `scripts/mutate-final-recap-record.mjs` |
| `fa55164b2` | The request log redacts the relay secret header, as it did the other two secret headers. | `scripts/check-request-log-redaction.mjs` |

## Left as it was (found on 2026-12-29, outside the approved counts)

- 14 second World Cup write-ups (`night_owl`, ids `night_owl_2026-07-01_espn:760495` to `night_owl_2026-07-19_espn:760517`) place a knockout match in a
  group stage, the final among them. Only the first write-ups were corrected.
- 34 byte-identical copies of corrected NFL recaps under `game_live` (9) and `pre_game_overwritten` (25) keep the old records.
- Some night write-ups give a draw with no shootout result, or a wrong record (`night_owl` for espn:760508, 760489, 760499, 401873130).
- 17 more hockey rows carry other false shot figures.
- 498 more NHL recaps, 204 `pre_game_overwritten` rows and 69 other mid-game texts are filed under the wrong date or type.
- 500 previews filed a day late in other sports are listed in `outbox/column-corrections-2026-12-29-held-previews.json` and not applied.
- 27 NHL games now show two recap rows on one day, from the date correction.

## The editorial block: two limits measured the same day

Read through the deployed route for 78 finished games, 2026-12-26 to 28.

- **Size:** 5 of 78 blocks (all NBA, 371 to 391 estimated tokens) are over the live writers' cap of 360 and are dropped without a log line.
- **Wording filter:** it is a word list. No stored first sentence gets a figure past it (12,157 briefs read), and made-up sentences with other
  wording do, for example "a 9.4/10 thriller" or "an intensity rating of 87".

## The 19 test recaps, removed (owner: "Yes, delete the rows")

`pl_client_verify.js` in jubilant-bassoon runs after each app deploy. The app posted what it wrote about the test's match to the archive: 18
`epl_match` previews and one `night_owl` recap, which the public field-tonight page showed on 2026-12-29.

- Copy, all 14 columns of all 19 rows: `outbox/deleted-test-briefs-2026-12-29.json`.
- Deleted by id, each still holding both team names. `briefs` went from 20,169 rows to 20,150; none match the test afterwards. No row in
  `prompt_records`, `live_check_records`, `final_recap_check_records` or `figure_window_records` pointed at them.
- Gone from `GET /context/date/2026-12-29` and from the field-tonight page.
- Five were in the one-per-day `epl_match_<date>_all` slot that real write-ups also use, so a real text may have been replaced before this.
- Open: the test was changed (`a147c41a` in jubilant-bassoon, it now answers `/archive/*` itself) and has not run since. The next app deploy
  is the first proof that no new row is written.
