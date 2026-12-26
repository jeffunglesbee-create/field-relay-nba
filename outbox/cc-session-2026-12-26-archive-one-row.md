# CC session 2026-12-26: one row per game in the archive

**Trigger:** the owner's "Resolve duplicate row" (the Christmas Day Knicks v Spurs pair).

## Done
1. **Row removed (live D1).** `nba_2026-12-25_e401909097` deleted, logged to `change_log`, full row in `outbox/duplicate-row-removed-2026-12-26-e401909097.json`. Read after: one row for the event; `/context/date/2026-12-25` serves one.
2. **Writer found.** `GameDO` posting to `/archive/game` with a lowercase sport, by elimination over this repository's and the client's callers.
3. **Fix, committed locally.** `05b9b00f9` (same event id, sport in any case, same date) and `253000dd9` (NHL: same date and both clubs). New module `src/archive-event-row.js`; new check `scripts/check-archive-event-row.mjs` in `deploy.yml` and `guards.yml`.
4. **Record** in `docs/CC-CMD-2026-09-13-archive-duplicate-rows.md`: what is stored still, what is not covered, the done condition.
5. **Pushed and deployed** on the owner's "Yes": `53d2a3435`, deploy run 51888684085, job `deploy` 227 of 227 steps, job `verify` 19 of 19.
6. **Tested on the live route** (2026-12-26 03:55Z, date 1999-01-01, which held no row before): `NBA` then `nba` wrote one row, `NBA_1999-01-01_e999000001`, score 2-1; an NHL write with an ESPN id and nicknames, then one with a 10-digit id and full names, wrote one row, `NHL_1999-01-01_e999000002`, score 4-3, ESPN id kept. Both test rows deleted; read after: 0 rows on the date, 0 `briefs` or `change_log` rows naming them. The four writes were sent with `X-FIELD-Provenance-Control: 1`.

## Verified
- The check: 16 of 16 cases; `--mutate` 12 of 12 breaks caught. Against the source before both commits 6 cases fail.
- The NHL rule against the stored rows (written in SQL): 44 of 44 `nhl_` rows match exactly one other row.
- Gate step sweep on the tree of `253000dd9`: 238 distinct step scripts (38 more call outside services and were not run here). 226 exit 0. 9 stop on a secret not held here (`deploy.yml` job `verify`, steps 4, 7 to 10 and 12 to 15). 3 failed on 150 `src/.mutant-tree-*` directories left in one scratch clone by a sweep stopped mid-run, and pass once they are removed.

## Not verified, or STAGED
- A game written by GameDO itself since the deploy: not read. Baseline at 04:00Z: 0 NBA, NHL or WNBA rows dated 2026-12-26 or later. A read is scheduled.
- Whether any caller outside these two repositories posts to the route with another sport spelling: not read.
- One of this session's D1 reads (a self-join without an index) read 6,131,949 rows, and D1 refused the next query as overloaded. Whether a live request was affected is not known.

## Open, the owner's decision
- Delete the other 76 stored duplicates (9 NBA, 23 WNBA, 44 NHL). 2 `odds_history` rows name NHL extra rows.
- Not covered: playoff games seeded into `postseason_games`.

## State
- D1 writes this session: one `change_log` insert, one delete of the duplicate, four test writes through the route and the delete of the two rows they made. Code and first records pushed; this update is a later commit.
- Before the push, on the merged tree: 131 gate steps that read the records, all exit 0.
