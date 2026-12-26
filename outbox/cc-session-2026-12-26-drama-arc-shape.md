# Session 2026-12-26: one stored shape for `drama_arc`

Found reading a failed laboratory CI run after the NBA work: `verify` run 51980674035, step 118 (render check on the live
slate), "ARC MALFORMED". The live field-tonight page showed it on 3 cards (read with a browser, 2026-12-26).

## Cause
Three rows held an object (`{peak, ..., samples}`), written by the app's backfill for soccer finals of the day. The
runner writes a list of scores, and the laboratory and field-tonight read only a list. Not caused by the NBA writes,
which are lists. No code reads the object's other fields (app, relay, both pages; searched).

## Built
- `src/drama-arc.js`, used by `POST /archive/drama` and `/archive/drama-by-id`: an object is stored as the list of its
  `samples[].s`; an object with no scores is refused with 400 and nothing is written.
- CONTRACTS.md (relay and client copy): one stored shape, the list.
- Addendum in `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`: the two writers race (first count),
  and a `{` arc no longer marks a client write.

`check-drama-identity` 23 of 23 cases (13 failed before the change), 14 of 14 breaks caught.

## Staged, not verified
| staged | blocked by | unblocked by | verify |
|---|---|---|---|
| the relay's one shape | not pushed | the push and its deploy | `deploy.yml` run green |
| the 3 stored objects | a D1 write | the owner's word, after the deploy | `SELECT COUNT(*) FROM regular_season_games WHERE drama_arc LIKE '{%'` reads 0; the field-tonight page holds no "ARC MALFORMED" |

The conversion: `UPDATE regular_season_games SET drama_arc = (SELECT json_group_array(json_extract(value,'$.s')) FROM
json_each(regular_season_games.drama_arc,'$.samples')) WHERE drama_arc LIKE '{%'`. The old values:
`outbox/drama-arc-objects-before-2026-12-26.json`.

## Also seen
`POST /archive/drama` does not record its write in the D1 provenance log, though `src/d1-provenance.js` says every
runtime write to the games tables does. Not changed here.
