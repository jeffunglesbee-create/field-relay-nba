# Session doc 2026-12-13: remove the `shotmap.json` club fallback from `buildBSDHistoryContext` (CC-CMD-2026-12-12-context-assembler-shotmap-json-read)

**State at close: BUILT, pushed and the Worker DEPLOYED (`deploy` job of run 49116758716 `success`, 194 of 194 steps); the run as a whole is `failure` because its `verify` job failed on an unrelated live-data check. PARTIAL, not DONE.**

## Recommendation stated first, and what was done against it

The owner said "Go with Claudes best recommendations on this issue and state what they are first". Stated before any action: (1) run the two premise checks, and stop at the finding if either refutes; (2) remove the fallback; (3) add the guard first and break it on purpose; (4) run the ratchet and read its exit code; (5) let the `src/` push deploy and read the run's conclusion from GitHub. All five were done. Step 5 read `failure`.

## HEAD progression (field-relay-nba, `main`)

| commit | what |
|---|---|
| `e3252f37` | start: the shotmap CC-CMD filed (held) and the momentum CC-CMD closed |
| `5d6dc224` | `src/context-assembler.js` (the `else` branch removed, two comments corrected), `scripts/check-bsd-history-context.mjs` and `scripts/mutate-bsd-history-context.mjs` (new), `.github/workflows/deploy.yml` (a step after the club-league one) |
| the commit that carries this document | the CC-CMD record, the new CC-CMD for the CFB rows, this document, the HANDOFF entry |

## Measured before the change (Task 0)

- `bsd/wc26/` in R2 through `/bsd/r2/list`: 101 keys over 2 pages, 49 matches (8341 to 8390), none named `shotmap.json`. Read by me from the probe output, not counted by a program; the coverage line is that sentence.
- The one caller is the section table (`sports: ['wc26']`); `src/index.js` names the function in two comments only.
- Refuted claim: the 2026-12-12 CC-CMD said no document names the key. `outbox/cc-bsd-history-context-2026-06-25.md` does, and cites a commit hash (`a55ebd3`) that is not an object in this repository; the first capture commit (`f1e1b1e4`) lists `['momentum', 'stats', 'incidents', 'average-positions']`, so its subject line ("momentum/shotmap/incidents/avg-positions") names a capture the code never made.

## Verified after the change

- `node scripts/check-bsd-history-context.mjs`: `6 of 15 FAILED` on the old source (the intended six), `ok 15 assertions` after the removal.
- `node scripts/mutate-bsd-history-context.mjs`: `14 of 14 mutations caught; controls ok`. Each mutant's failing assertion was printed and read.
- `bash scripts/absence-collapse-ratchet.sh`: exit 0. It exited 1 first, on my own harness text (`|| 0` inside a mutant string; the checker scans `scripts/`); fixed in the harness, baseline untouched.
- Exit codes read for 18 other checks and 3 in-place mutation scripts (listed in the CC-CMD's build record). One apparent failure (`check-empty-catches` exit 2) was a usage error from running it without the workflow's arguments; with them it exits 0 and bare holds at 112.

## The gate that went red (not this CC-CMD's)

`check-archive-date-keying.mjs` failed in `deploy.yml`'s `verify` job (step 16) and in `guards.yml` (step 71). Cause as far as measured: 50 CFB rows dated 2026-12-13 whose `start_time` runs from 2026-12-12 to 2027-01-26 (bowl-season games, none finished, written at the 10:00Z pass). The check was green at 2026-12-12T21:18Z. Not diagnosed beyond that. Filed as `docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md` (Status FILED); the writer fix and the D1 rows are owner-gated and were not touched. No gate was weakened or skipped.

### The probe (owner: "yes, run the CFB scoreboard probe", 2026-12-13)

`scripts/cfb-scoreboard-day-probe.mjs` and `.github/workflows/cfb-scoreboard-day-probe.yml` (committed `011e92a3`); run 49167969861 at 21:44Z, `success`; artifact `outbox/cfb-scoreboard-day-probe-latest.json`. Coverage as printed: `8 of 8 arms answered 200 with an events array (4 dates x 2 queries)`. **Result: ESPN's CFB scoreboard returned the same 50 events (47 with groups=80) for every date asked, including 2026-11-21, a regular-season Saturday that is already past; 0 of 50 on the requested Eastern day for three of the four dates.** The no-query arm's 50 events and its first and last start match the 50 D1 rows. So the rows are what a walker that stamps its own `dateKey` on ESPN's answer writes while ESPN ignores `dates=`. Not shown: when this began, whether it ends with the bowl season, what a date range or a `week` parameter does, and whether the other walkers of this scoreboard are exposed. The probe's self-test goes red (4 of 7) when the Eastern day is read as UTC, and the workflow runs both. Details and the recommended writer fix: `docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md` (Evidence 4 and 5, Tasks 1 and 2; the owner's go-ahead for those is not yet given).

### The writer fix (owner: "yes, build the writer fix, and go with claude's best recommendations and state what they are", 2026-12-13)

Recommendations stated first: read every walker; fix at the invariant (the Eastern kickoff day), keeping unreadable starts and logging every drop; a check red on the old source plus a mutation harness; leave the 50 rows and the other consumers alone but measure the `/v2/games` exposure; read exit codes, run the gates, push, read the deploy from GitHub. All five were followed; the fourth's answer is below.

- **Built (`05b16955`):** `eventsOnFieldDay` in `src/index.js` gates the three scoreboard walkers inside `handleJournalismCycle` (slate walk, yesterday sweep, per-game brief enqueue). `scripts/check-scoreboard-day-filter.mjs` `ok 20 assertions` (6 of 7 groups red on the old source); `scripts/mutate-scoreboard-day-filter.mjs` `12 of 12 mutations caught; controls ok`; a `deploy.yml` step runs both before the deploy step.
- **Premises refuted before building:** the two other `scoreboard?dates=` readers (`/integrity/games`, the debug probe) list `LEAGUES` without CFB, so they are not writers of these rows; `yesterdayEspnDate` is derived from `yesterdayKey`, so filtering by `yesterdayKey` filters by the day actually requested and stamped.
- **Measured, `/v2/games` (read at about 22:00Z through `probe_relay_route`, 12 KB of 195,411 bytes shown):** `sport=cfb&date=2026-12-14` returns a `post` game that started 2026-12-12T17:00Z and `pre` games from 12-15 onward. That read path serves off-day events for a CFB date and was NOT changed. The game count was not read.
- **Measured, the filter's reach on the archive:** 1,780 non-golf rows dated on or after 2026-11-02 across 20 sports; 50 off (the CFB rows); 1,730 of 1,730 others already on their own Eastern day. Archived events only; it says nothing about events the archive never wrote.
- **Before the push:** every runnable pre-deploy step of `deploy.yml` run locally in four clean worktrees: **150 of 156 exit 0**, 0 red; not run: 5 steps that use secrets and `mutate-cbbd-proxy` (23 minutes, left to CI). Pushed as `05b16955`; runs 49169874823 (deploy), 49169874814 (guards) started 22:02Z.
- **After the push, read from GitHub:** job `deploy` `success`, 195 of 195 steps, including the new step 53 "A scoreboard answer is filtered to the day being walked" and the wrangler deploy (step 159); job `verify` `failure`, 19 of 19 steps, the one failed step being "every archived game is dated on the ET day of its own kickoff". `Repo guards` run 49169874814: `failure`, 86 of 86 steps, the one failed step being "Every archived game is dated on the ET day of its own kickoff". D1 read while the deploy job was at 110 of 194 steps (the guards run had just reported its failed step): still exactly the same 50 rows (`CFB`, date 2026-12-13, created 10:00:24 to 10:00:52, no other sport off its day). Not read: that the deployed bundle contains `eventsOnFieldDay` (the Cloudflare Worker metadata the tool returns has no modified time); the 2026-12-14 10:00Z pass is the observable.
- **2026-12-14 11:00Z follow-up (my own scheduled read):** the Cloudflare connector needed a sign-in, so I built `scripts/read-offday-archive-rows.mjs` (self-test 46 assertions) with `scripts/mutate-read-offday-archive-rows.mjs` (23 of 23 mutants caught) and the dispatch-only workflow `read-offday-archive-rows.yml`, `8b111a19`, and read through it. CFB 12-14: 0 rows, 0 off-day, INCONCLUSIVE. NBA 12-14 control: 11 rows created 10:00:27 to 10:00:32, 0 off-day, so the pass ran. Mismatch scan: 1,801 rows, still only the 50 CFB rows of 12-13. `/v2/games?sport=cfb&date=2026-12-14` still returns the stale set. Reading: consistent with the filter dropping it, not proof (CC-CMD Evidence 7). Conclusive reading set for 2026-12-19.
- **The rows, 2026-12-14 (owner: "Yes" to deleting the 50):** 49 deleted, 1 held. Script `scripts/delete-offday-archive-rows.mjs` (self-test 48 assertions) + `scripts/mutate-delete-offday-archive-rows.mjs` (39 of 39 caught) + workflow `delete-offday-archive-rows.yml` (plan | apply). Two plan runs REFUSED and wrote nothing, because one of the 50, `CFB_2026-12-13_e401874421` (Cricket Celebration Bowl, SC State 34, Prairie View 51, played 2026-12-12), is a finished game and no other archive row carries that event; my CC-CMD and my question to the owner said none had been played, which was wrong (the one row I had read in full was unscored; I generalised from it). Plan run 49288907594 `success` (50 matched, 35 with `opening_odds`, 49 to delete, 1 held); apply run 49289080024: `DELETE changed 49 rows`, read-back 1 row. Backup of all 50 rows with every column: `outbox/delete-offday-archive-rows-backup-apply-2026-12-14T12-44-32-592Z.json`. The apply run's conclusion is `failure` at its guard step only, and the guard's own output is `1 mismatch(es) and 0 unparseable over 6701 compared rows` (the held row); the independent reader (run 49289200392) found the same one row over 1752 `regular_season_games` rows and 0 `postseason_games`. Left untouched: 35 `change_log` rows that name the deleted games.
- **The re-key, 2026-12-14 (owner: "Yes" to moving the held row to `CFB_2026-12-12_e401874421` / 2026-12-12):** built, not applied. `scripts/rekey-held-cfb-row.mjs` (self-test 86 assertions) + `scripts/mutate-rekey-held-cfb-row.mjs` (66 of 66 caught) + `rekey-held-cfb-row.yml` (plan | apply), `ae3ee201`. Plan run 49310438204 refused and wrote nothing: the row, the free target and the zero same-event rows all match, but one `briefs` row names the old id (`game_brief_CFB_CFB_2026-12-13_e401874421_2026-12-13`, source `backfill`), and `src/analytics-engine.js` joins briefs to the games tables on `game_id`. The script refuses a referencing row by design (one statement per `/d1/execute` call cannot move two tables together; the "Yes" names the games row).
- **Not done, owner-gated:** the held row. Choices: (A) re-key it and repoint that one brief's `game_id` in one transaction (recommended), (B) re-key the games row only and orphan the brief, (C) neither, or delete it. D1 writes; the earlier "Yes" covers the games row only. `Repo guards` and the deploy `verify` job stay red on that one row until then; the check is not weakened.

## Unblock criteria (Rule 74) for the one open clause

- **Staged / pending:** the Done condition's last clause (a `deploy.yml` run that concludes `success` on a commit containing `5d6dc224`).
- **Blocked by:** the CFB date-keying rows above.
- **Unblocked when:** `node scripts/check-archive-date-keying.mjs` exits 0 against the live tables.
- **Then:** `gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/deploy.yml/dispatches -f ref=main`, and read the run's `conclusion` (`success` required) and the `verify` job's step 16.

## Integration status (Rule 65)

Relay contract: no served route changed. Client consumer: none. Status: DEPLOYED (the `deploy` job and its post-deploy probes succeeded); the removal is verified by the check, not by an observable (the removed read returned null for every World Cup match in R2).
