# CC-CMD 2026-12-13 — 50 CFB bowl-season rows were archived under 2026-12-13, and `check-archive-date-keying` has turned the deploy verify job and `Repo guards` red

**Status:** FILED 2026-12-13. Found while closing `docs/CC-CMD-2026-12-12-context-assembler-shotmap-json-read.md`; not caused by it. Cause NOT diagnosed (Task 0). Nothing here is built: it changes a production archive writer and, for the rows, writes to D1, and the order that started this session named neither.
**Repo:** field-relay-nba (the archive collector in `src/index.js`; D1 `ARCHIVE_DB`).
**Parent / related (BUILD-ON-A):** `docs/CC-CMD-2026-10-16-cfl-archive-date-keying.md` (DONE 2026-10-19: the same invariant for CFL, whose guard `scripts/check-archive-date-keying.mjs` is the check that went red). Searched by content on 2026-12-13 (`git grep -il "archive-date-keying" -- docs`, `git grep -il bowl -- docs`); no open CC-CMD covers CFB bowl rows.

## Evidence (Rule 73: date, method, conditions)

1. **The two red steps.** Run 49116758716 (`deploy.yml` on `5d6dc224`, push, 2026-12-13): job `deploy` `success` (194 of 194 steps), job `verify` `failure`, failed step 16, "every archived game is dated on the ET day of its own kickoff". Run 49116758783 (`guards.yml`, same commit): job `guards` `failure`, failed step 71, "Every archived game is dated on the ET day of its own kickoff". The previous `deploy.yml` run, 49027473981 on `c7fd5973` (2026-12-12T21:18Z), was `success`, so the check was green about 17 hours earlier. The step logs could not be read (`gh run view --log` is refused here); the rows below were read from D1 instead.
2. **The rows.** Cloudflare D1 `ARCHIVE_DB` (`cc49101c-0569-4d41-8e7a-be139cde4f26`), read-only `SELECT`s on 2026-12-13, comparing `date` with `date(start_time,'-5 hours')` (Eastern Standard Time, valid for every date after 2026-11-01; the check's own function uses `America/New_York`, so this is the same answer for these rows, not the same code):
   - `regular_season_games`, excluding the exempt labels `golf` and `PGA Tour`, rows dated on or after 2026-11-02 whose `date` differs from that ET day: **50 rows, all `sport` CFB, all `date` 2026-12-13**, `start_time` from 2026-12-12T17:00Z to 2027-01-26T00:30Z.
   - `postseason_games`: **0** such rows.
   - One row read in full, `CFB_2026-12-13_e401874403`: `date` 2026-12-13, `start_time` 2026-12-15T22:30Z, `phase` `post-season`, `note` "IS4S Salute to Veterans Bowl", `home_score`, `away_score`, `finalized_at` all null, `created_at` 2026-12-13 10:00:39, `opening_odds` captured 10:01:05Z.
3. **What the rows are.** Scheduled bowl-season games (and the national championship on 2027-01-26), written once at the 10:00Z pass of 2026-12-13, none finished, each carrying the date of the day it was written rather than the day it is played. One of them (`e401874421`, `start_time` 2026-12-12T17:00Z) was played the day before.

**Not measured:** which function wrote them and what request it made (the collector's CFB scoreboard URL was not read to the end; the table row that feeds it carries a long comment saying `groups=80` is deliberately not appended); whether the same games are written again under tomorrow's date (the id is `<sport>_<date>_e<espn id>`, so they would be new rows, but no second day has been observed); whether any row dated before 2026-11-02 is off (the last green run says none); why ESPN's answer for one day carries the whole post-season (not probed: this container cannot reach ESPN or the relay).

## Task 0: close the premises first (one command each; any refutation ends this at the finding)

- Read the loop that consumes the `LEAGUES` table row labelled `CFB` and print the exact scoreboard URL it builds for a given `dateKey`. Does it carry a `dates=` value? Is `dateKey` also passed as `date` to `/archive/game` for every event it returns?
- Re-run the D1 count above after the 2026-12-14 10:00Z pass: `SELECT date, COUNT(*) FROM regular_season_games WHERE sport='CFB' AND phase='post-season' GROUP BY date`. Rows for 2026-12-14 with start times on other days confirm a daily repeat; none refute it.
- Runner probe (the container cannot reach ESPN; `workflow_dispatch`, committed artifact): the CFB scoreboard for `dates=20261213` and for `dates=20261214`, with and without `groups=80`, printing event count and the set of ET start days. Done when the artifact shows which request returns events whose ET day is not the requested day.

## Task 1 (only after Task 0, and only on the owner's go-ahead)

Fix the writer so a row's `date` is the ET day of its own `start_time` (the invariant the guard already checks), or skip events that are not on the requested day; whichever Task 0's probe shows is the cause. A mutation (Rule 90): put the old behaviour back and require the new check to go red. Do not weaken or exempt `check-archive-date-keying.mjs` (no new exempt label: the two exemptions it has are structural, per its header).

## Task 2: the 50 rows (owner-gated: it is a D1 write)

Decide with the owner what happens to the 50 existing rows: they hold `opening_odds` captured on 2026-12-13, so deleting them discards that capture; re-dating them to the ET day of their `start_time` would keep it. Neither is done without the owner's word. Until then the check stays red on them.

## Done condition

`node scripts/check-archive-date-keying.mjs` against the live tables exits 0 (read from a `deploy.yml` run's `verify` job, not from this document); that run's conclusion is `success`; `guards.yml` on `main` concludes `success`; and the same D1 query as Evidence 2 returns 0 rows.

## Why this matters now

`main`'s `verify` job and `Repo guards` are red until this is resolved, for every push, not only for the one that found it. The Worker deploys regardless (the `deploy` job ran to the end), so the cost is the loss of the post-deploy signal and a red `main`, not a broken site.
