# Session 2026-12-26: GIO phase one, the drama row, and the stored BSD copies

## Commits (local when this was written; not pushed, not deployed)
| commit | what |
|---|---|
| `ee461fa67` | `POST /archive/drama` writes only the row it names (`src/drama-row.js`, `scripts/check-drama-identity.mjs`) |
| `6030ce3ba` | GIO plan phase one: the deployed checks and what each showed (`outbox/gio-phase1-close-2026-12-26.md`) |
| `d88c6cf04` | a half-hourly pass stores the full-time copy of a finished BSD match (`src/bsd-finalize.js`, cron `30 * * * *`) |
| `8ebf1de51` | that pass keeps the first copy whenever the full-time answer differs |
| `03feb9297` | merge of the automated odds record on `main`; no source file changed by it |

The record of the stored-copy measurement is `outbox/bsd-stored-copy-2026-12-26.md`.

## Relay contract
- `POST /archive/drama` `{ source_id, drama_peak, drama_arc }`. A row is named by its own id or its ESPN event id, exactly.
  Otherwise the answer is 200 `{ok:false, error:"no_row"}`, or `error:"ambiguous"` with `rows`. A row already scored
  answers `{ok:true, skipped:true, reason:"already_scored"}`. CONTRACTS.md has the section.
- `GET /bsd/r2/read?key=bsd/<competition>/<event>/incidents.json` keeps its shape. What changes is the content: the
  full-time answer replaces the in-play capture, and a file whose content changed keeps its first version as
  `*.first.json`. No TTL.

## Client consumers
- The app's drama backfill (`jubilant-bassoon/src/legacy/field.js`) sends `source_id`. A schedule position such as `g1`
  now writes nothing.
- The stored copies are read by field-tonight (`src/SoccerMatch.fs`), the app's pitch view and laboratory census scripts.

## Checked here
- `check-bsd-finalize` 14 of 14; `--mutate` 12 of 12.
- Every `run:` script of `deploy.yml` and `guards.yml` that makes no outward call, on `8ebf1de51`: 240 distinct, 231 exit 0.
  The other 9 (`deploy.yml` steps 4, 7, 8, 9, 10, 12, 13, 14, 15) stop because `RELAY_SHARED_SECRET` or `RELAY_GH_PAT`
  is not set in the sandbox. A runner has them.

## Staged, not verified
| staged | blocked by | unblocked by | verify |
|---|---|---|---|
| full-time finaliser | not deployed; no stored object changed | the deploy of `8ebf1de51`, then a :30 pass reaching the match | `curl -s "$RELAY/bsd/r2/read?key=bsd/epl/209689/incidents.json"` holds a period with `text` `FT`, and `.../bsd/r2/list?prefix=bsd/epl/209689/` lists `incidents.first.json` |
| drama row fix | not deployed | the same deploy | `POST $RELAY/archive/drama {"source_id":"g1","drama_peak":1}` answers `no_row` |

The pass takes never-asked matches newest first, 10 an hour, over about 1,760 stored copies, so the match above can be
several days away.

## Verified after the push (2026-12-26)
- Drama row fix: `POST /archive/drama {"source_id":"g1","drama_peak":1}` answers `no_row`.
- Full-time finaliser: the 14:30Z pass stored 9 matches with `FT`, each keeping `incidents.first.json` and
  `stats.first.json`. `bsd/epl/209689` holds `FT`; its stored shot count went from 25 to 28.

## Carry-forwards, each needing the owner's word
- Seven postseason rows hold a `drama_peak` written to the wrong row. Clearing them is a D1 write, after the deploy.
