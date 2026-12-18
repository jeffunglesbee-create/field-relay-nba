# CC-CMD 2026-12-18: MLS rows that are never played (id shape `YYYY-MM-DD-mls-xxx-yyy`)

**Repo:** field-relay-nba. **Type:** A (data defect, cause unknown). **Status:** FILED, found while measuring `docs/CC-CMD-2026-12-18-archive-streams-gap.md`. Nothing is changed by this filing.

## 0. BUILD-ON-A
Searched `docs/` by content (`-mls-`, `MLS_`, `mls` id, `unscored`): no CC-CMD names this id shape. `CC-CMD-2026-08-06-apply-soccer-league-label-fix` (the MLS mislabel) and `CC-CMD-2026-07-14-mls-identity-resolver` concern the label and the club-id lookup, not unplayed rows. Not covered; this is new.

## 1. Measured (Rule 73: 2026-12-18, D1 query on ARCHIVE_DB `cc49101c`, `regular_season_games`, sport = 'MLS', 2026-05-01 to 2026-12-17)
- 752 rows; 422 have null `streams`; of those 419 have no scores (`home_score` null) and 414 have no ESPN event id. By month, unscored rows: July 64 of 101, August 84 of 159, September 120 of 194, October 132 of 218, November 17 of 56, December 5 of 14; May: 0 of 10.
- Their ids are `2026-09-04-mls-van-stl`, not the `MLS_2026-09-04_e761770` shape the ESPN walk writes. They carry opening odds and no start time.
- 2026-09-04: 15 rows of the first shape, none scored, none with streams, beside ONE row of the second shape (`NYCFC v Nashville`, scored 0-0, with streams and a start time). The other 14 fixtures of that slate have no scored row in the table that day.

- Across BOTH tables the archive-streams probe (run 50366162137) found **600 of 608** null-streams MLS rows with no ESPN id.

## 2. Premises, each with the one command that tests it (Rule 100)
| premise | command | state |
|---|---|---|
| the 419 are a second writer's rows (an odds or schedule path), not the ESPN walk | `grep -an "'-mls-'\|-mls-" src/index.js` (the id builder), then the D1 query of `changelog`/source columns for one id | UNTESTED |
| those fixtures were really played on the date shown | an MLS schedule or ESPN scoreboard for 2026-09-04, read on a runner | UNTESTED; the one real row that day suggests most were not played that day |
| the rows reach the served board (`/context/date/<day>`) | `scripts/relay-look.sh "/context/date/2026-09-04"`, count MLS games | UNTESTED |

## 3. Tasks
1. **Find the writer and the reason** (probe block above). **Done condition:** an outbox note naming the function and line that writes the id shape, the date source it uses, and for 2026-09-04 whether the 14 fixtures were played (a runner reading of ESPN's MLS scoreboard for that day and the neighbouring days).
2. **Decide with the evidence:** stop the writer, re-date the rows, or remove them; any removal is the owner's call (data deletion), with a `SELECT` of exactly the ids first. Not done by this filing.
3. **Consumer:** field-tonight reads these rows as games. None of field-tonight's 231 v1 reconstructed days names one as a pick (checked 2026-12-18), but the Stats and Edition surfaces for past days and the census counts (`MLS` 938 games) include them.
