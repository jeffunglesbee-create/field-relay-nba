# CC-CMD-2026-09-13-archive-duplicate-rows

**Filed 2026-09-13 by the session that found it.** Rule 87.4: the dedup is out of
scope for the ambiguity work, so it gets its own CC-CMD before that one closes.

**Not started. Nothing here is authorised — every task below is read-only until
the owner approves the deletion, which is a live D1 mutation of archive rows.**

## What was measured

`GET /identity/substitution-census` now reports `same_slate_pair_collisions`: two
rows in one `(table, date, sport)` whose `${hk}|${ak}` join key is identical.
Archive-wide, from `outbox/identity-ambiguity-watch-20260913T214253Z.json`:

```
coverage:    scanned 3237 of 3237 rows across 2 tables
collisions:  197, over 3024 distinct join keys across 625 slates
```

~~Every one is exactly 2 rows. **Every one is the same real game stored twice**,
written by producers using four different id schemes:~~

**CORRECTED 2026-09-13 by Task 1.** Both halves of that sentence are wrong.
There are **two producers, not four** — this relay has exactly one INSERT path
into these tables (`/archive/game`, minting three id shapes from one ternary) and
one external writer that this repository cannot write from at all. And **one of
the 197 is not a duplicate**: 2026-09-04 Guardians–Tigers is a doubleheader, two
real games. The original table is kept below because the id-scheme counts in it
are accurate; only the inference from scheme to producer was wrong.



| n | id scheme A | id scheme B | example |
|---:|---|---|---|
| 82 | `MLS_MLS-COM-00000K_R32-02_round1_2026-02-04` | `MLS_2026-02-04_sandiegofc_pumas` | postseason, competition-structured vs slug |
| 35 | `FIFA World Cup 2026_2026-07-22_austin_seattle` | `2026-07-22-mls-atx-sea` | id says World Cup, `sport` column says MLS |
| 34 | `MLB_2026-09-02_e401816785` | `2026-09-02-mlb-…` | ESPN event id vs date-first cron id |
| 30 | `MLS_2026-08-08_newengland_houston` | `2026-08-08-mls-ne-hou` | slug vs date-first cron id |
| 15 | `MLB_…_e401816785` | `MLB_…_angels_yankees` | two producers, neither the cron |
|  1 | `…_espnid` | `…_espnid` | |

By sport: MLS 181, MLB 16. By table: `regular_season_games` 115,
`postseason_games` 82.

## What this is NOT

**No false facts were found, and that was the thing being looked for.** 68 of the
197 have odds on both rows. In every case both rows name the same two teams, so
the odds are correct for both — duplicated, not wrong. The two rows whose
FIFA-prefixed side carries a closing line are the closest call and they are
clean:

```
2026-07-25  MLS  dcunited|torontofc
  2026-07-25-mls-dc-tor                       D.C. United vs Toronto FC    open+close
  FIFA World Cup 2026_2026-07-25_dcunited_toronto  D.C. United vs Toronto  close only
2026-08-01  MLS  dcunited|nashvillesc
  2026-08-01-mls-dc-nsh                       D.C. United vs Nashville SC  open+close
  FIFA World Cup 2026_2026-08-01_dcunited_nashville D.C. United vs Nashville close only
```

Same fixture, same teams, correct line on both.

**It also costs no extra Odds-API credit.** Both writers fetch once per
`(sport, date)` and apply the one response to every pending row in that bucket,
so a duplicate row is an extra UPDATE, never an extra call. Verified by reading
`snapshotCronOdds` and `runOddsBackfillForDate` at HEAD: the fetch is outside the
row loop in both.

## What it costs

1. **Every count over the archive is inflated by ~197 rows in 3237 (6.1%).**
   Including the coverage denominators this session has been quoting.
2. **A slate is served twice.** `/archive/date/{date}` and anything reading it
   returns one real game as two.
3. **The join cannot tell them apart, and nothing can.** `byPair` is keyed on the
   team pair; two rows with one key are one lookup with two winners. That is the
   limitation this measurement exists to surface, and it applies equally to a
   GENUINE MLB doubleheader — same teams, same date, two real games. None of the
   197 is a doubleheader, but the next collision might be, which is why the
   condition is stated as a count to be investigated, not a count to be zeroed
   by deletion reflex.

## Task 1 and Task 2 — DONE 2026-09-13, read-only

**Task 1. There are two producers, not four.** `INSERT INTO regular_season_games`
and `INSERT INTO postseason_games` appear exactly twice in this repository, both
inside `/archive/game`, both fed by one id ternary:

```
series_key ? `${sport}_${series_key}_${round}_${date}`
           : isEspnEventId(source_id) ? `${sport}_${date}_e${source_id}`
                                      : `${sport}_${date}_${idTail}`
```

The fourth shape — `2026-07-22-mls-atx-sea` — matches no branch. `src/d1-provenance.js`
already establishes why: it is the **external writer's** shape, and Task 1 of
`CC-CMD-2026-09-02-d1-write-provenance` enumerated all 285 `prepare()` sites (87
writes) to prove no path here can produce it.

Classified with that module's own `idScheme()`, not a restatement of it:

| population | n | dates | what it is |
|---|---:|---|---|
| `external-vs-ours` | **99** | 2026-07-22 → 09-13, all MLS | one row dash-scheme; **in all 99 the stale row is the external one and the keeper is ours — zero exceptions** |
| `ours-vs-ours`, series-key sibling | 82 | 2026-02-04 → 07-14, postseason MLS | residue of the 2026-07-15 id-scheme migration |
| `ours-vs-ours`, espn-id sibling | 15 | 2026-09-02 → 09-04, MLB | residue of the 2026-09-01 numeric-espn upsert key |
| `two-real-games` | 1 | 2026-09-04 MLB | a doubleheader |

**So "converge the id schemes" is not available for half the population.** 99 of
197 involve a writer this repository does not control. That was the decision this
task existed to make, and the data makes it for us.

**And read-time dedupe on `(sport, date, home, away)` is now ruled out too.** The
2026-08-08 session scored it as the stronger option having found a null-team PGA
hazard and no doubleheaders *in its window*. There is one: it would merge the two
Guardians–Tigers games into a single row. The option dies on a case its own
window could not see — the same shape of error as the probe scope in Task 0.

**Task 2. The `FIFA World Cup 2026_` rows are not a second bug.** All 35 carry
`league = MLS` and an `espn_event_id`, and **35 of 35 of those ids appear in the
`UPDATE ... SET sport = league` list** in
`outbox/soccer-league-mislabel-scope-2026-08-06T14-49-49-767Z.sql`. That file
says why the id was left alone:

> `id` deliberately untouched (analytics-engine.js JOINs briefs.game_id against g.id)

So the `sport = MLS` column is the **corrected** value and the FIFA prefix in the
id is inert text from before the correction. Nothing to fix; the first hypothesis
here — that the sport column was wrong — was checked against
`canonicalizeBriefSport`, which maps `FIFA World Cup 2026` to `FIFA World Cup`
and never to `MLS`, and was refuted.

## Tasks 3, 4 and 5 — DONE 2026-09-13/14

Owner-approved, then narrowed to **82 only**. 82 rows deleted from
`regular_season_games`; `rows_total` 3237 -> 3155 and collisions 197 -> 115,
both deltas exactly 82. The run failed AFTER the deletes on a change_log batch
that exceeded D1's bound-parameter cap; repaired to 82 entries from committed
artifacts. Full account in
`outbox/cc-session-2026-09-13-duplicate-rows-task3-5.md`.

## Tasks

0. **Probe, do not assume, which row is canonical.** For each of the 197, read
   both rows in full from D1 — `change_log` author, `finalized_at`, score
   columns, `league`, `series_key`, brief/debrief references. **The artifact is
   a committed per-collision table naming which row is the keeper and why.** The
   id scheme is a hypothesis about the producer, not evidence about the row.

1. **Find the producers.** Grep every writer that INSERTs into
   `regular_season_games` / `postseason_games` and record the id it mints. Four
   schemes are in the data; the fix is one scheme, and that decision belongs
   here, not in a dedup script.

2. **The `FIFA World Cup 2026_` rows with `sport = MLS` are a second bug.**
   35 rows whose id names one competition and whose sport column names another.
   Determine which is wrong before anything is deleted — a mislabelled sport
   column also mis-buckets the row for odds.

3. **Deletion requires explicit owner approval and is not authorised by this
   document.** When approved: delete in one reversible batch, log every deleted
   id to `change_log`, and re-run the census in the same session.

4. **Done condition.** `same_slate_pair_collisions` reaches 0 archive-wide in a
   committed `outbox/identity-ambiguity-watch-*.json`, AND the per-collision
   keeper table from Task 0 is committed, AND a re-run shows `rows_total` fell
   by exactly the number of rows deleted. A count alone is not the artifact.

5. **Outbox manifest** per Rule 67.

## Not claimed

That 197 is the total number of duplicate rows in the archive. It is the number
of duplicate rows **that collide on a join key within one slate** — which is the
only duplication this instrument can see. Two rows for one game on different
dates, or with a name that folds differently, are invisible to it.

## Found 2026-11-18 (read-only; added here under BUILD-ON-A, nothing built)

1. **The delete path guards on briefs only.** `scripts/collision-cleanup-plan.mjs` (`blocked_by_briefs`) and `scripts/run-collision-cleanup.mjs` do not read `odds_history` or `game_thread_notes` before they delete a row. The laboratory's MLS merge of 2026-09-03 (`field-laboratory`, `outbox/2026-09-03-mls-merge.md`) found 22 `odds_history` rows its first draft would have deleted. Today 1,556 `odds_history` rows have 1 without a games row (the Oklahoma v Ole Miss old id, left in place on purpose), so the 82 rows deleted on 2026-09-13 left none; nothing to repair. A future delete through this path should read both tables first.
2. **A second same-date duplicate is live and no document records it.** ESPN event 401909985, 2026-11-15, both rows sport `NBA`: `NBA_2026-11-15_e401909985` (76ers v Pacers 131-124, created 10:00:24, `start_time` 2026-11-15T18:00Z, opening and closing odds) and `nba_2026-11-15_e401909985` (Philadelphia 76ers v Indiana Pacers 131-124, created 20:30:18, no `start_time`, no odds). Read from D1 on 2026-11-18. It differs from the cross-date Oklahoma pair: same date, a case-variant id, the second row without a start time and without odds, which is the shape of the finalization path writing under its own id; that mechanism was read from code and not isolated. Not touched.


## Found 2026-11-22 (read-only; added here under BUILD-ON-A by a field-laboratory session, nothing built)

1. **The class is live in a third id scheme, and the id-less rows persist after the 2026-09-03 merge.** `field-laboratory` `data/context-2026-11-21.json` (captured 2026-11-22 00:47Z from `/context/date/2026-11-21`, `capture-render-fixture` run 44968295236) holds three MLS matches each as two rows: `MLS_2026-11-21_e401933733`, `_e401933732` and `_e401933739` (an ESPN id, `start_time`, a score where finished) and `MLS_MLS-COM-000002_R16-07_roundonebestof3series_2026-11-21`, `R16-04` and `R16-08` (`espn_event_id` null, `start_time` null, score null, and the same `venue` as their twin). That is the provider-composite shape, not the dash shape. The laboratory's committed captures of 2026-08-29, 2026-09-05 and 2026-10-10 hold 13, 7 and 14 such stub and twin pairs in the DASH scheme (`2026-10-10-mls-chi-nyc` shape), the last five weeks after the merge, so the dash writer kept writing. Pairs were matched by the same sport, the same day, and the same two clubs (token subset or initials, `field-laboratory` `scripts/probe-espn-id-collisions.mjs` `sameClub`); across the 34 older pairs and the 3 of 2026-11-21 the twin's venue is equal in 35, differs only in letter case in 2 (`DICK'S` and `Dick's`), and never differs otherwise (read 2026-11-22 from the committed captures).
2. **A keeper rule must carry the stub's odds.** In 2 of those 37 pairs the stub holds an `opening_odds` line its ESPN twin does not (both Red Bull New York: `2026-08-29-mls-rbny-phi`, twin `MLS_2026-08-29_redbullny_philadelphia`; `2026-10-10-mls-rbny-sd`, twin `MLS_2026-10-10_e761853`), so deleting the stub loses the only price. It is the same shape as item 1 of the 2026-11-18 findings above, in the games row itself.
3. **Two NHL matches of 2026-11-21 are two rows that both carry an id.** `NHL_2026-11-21_e401892754` (Hurricanes v Oilers, 7-4, `start_time` 2026-11-21T18:00Z) with `nhl_2026-11-21_e2026020359` (Carolina Hurricanes v Edmonton Oilers, 7-4, no `start_time`), and `NHL_2026-11-21_e401892755` (Flames v Blackhawks, 3-4) with `nhl_2026-11-21_e2026020360`. The lowercase rows carry an NHL API id in `espn_event_id`, are scored and finalised. The same sweep over every row pair of one sport and day in the six committed `context-*` captures finds no other pair in which both rows carry an id.
4. **The laboratory hides the stub on the page; that is not a fix.** Owner ruling 2026-11-22 ("Option b", `field-laboratory` `docs/CC-CMD-2026-11-11-soccer-live-scores.md` Open question 3), built in `field-laboratory` `519af51a`: a row with no ESPN id and no score is not drawn when a row with an ESPN id is the same match. It hides nothing once the archive has no stub, so merging here retires it. Nothing in this repository changed for it.

## Addendum 2026-12-02 — the symmetric merge's dry run is red again, and it is TELLING THE TRUTH

`symmetric-collision-merge.yml` was dispatched with its default (a dry run, read-only) on 2026-12-02 12:21Z, run 46880338140, because its last run (2026-09-14, red) had been recorded as "the 2 conflicts, resolved by the owner (`8309fc4`)". Those two ARE resolved (the 09-14 conflict probe read 0 of 115). The workflow is red now for a different reason:

```
live census: scanned 7593 rows across 2 tables;   collisions 292
plan: 92 update(s) across 91 pair(s), 128 skipped, 73 conflict(s)
the 73: all regular_season_games, all MLS, 2026-08-22 to 2026-10-28, dash-scheme row (2026-08-22-mls-rbny-chi) against cron-scheme row (MLS_2026-08-22_redbullny_chicago)
        closing_odds only 56, opening_odds and closing_odds 15, opening_odds only 2
```

The executor refuses to apply anything while a conflict stands, by design ("COALESCE writes only into a NULL, and overwriting either side destroys a real price"). So the red is the gate working, not a defect to quiet. It was NOT turned green by changing its exit code or by deleting the workflow: that would be hiding the finding (Rule 77).

**Not done here, and why:** resolving 73 odds conflicts and then deduplicating is a live mutation of archive rows, and this CC-CMD's own first line says nothing in it is authorised until the owner approves the deletion. The 2026-12-02 delegation ("go with Claude's best recommendations") covered the nine decisions put to the owner that day, not this. It is the next piece of work, with the policy below recommended.

**Recommended policy (for the owner to confirm in one word, then build):**
1. `opening_odds` conflict: keep the blob with the EARLIEST `captured_at` (an opening line is the first price seen).
2. `closing_odds` conflict: keep the blob with the LATEST `captured_at` strictly BEFORE kickoff; when every candidate is at or after kickoff, move both to `inplay_odds` (the 2026-09-14 precedent, `8309fc4`, which also taught `archive_game_closing` to skip rows carrying `inplay_odds`).
3. The losing blob is written to `change_log` before anything is changed, so no price is destroyed; the executor's existing gates (UPDATE-only, an explicit id list, `odds_disagree` must reach 0) apply unchanged.
4. Only then the 92 fills, and last, with the owner's approval, the deletion of the dash-scheme twins.

**First probe, before building (Rule 100):** is the dash-scheme writer still producing rows? The latest conflicting date is 2026-10-28; Task 1 of this CC-CMD names two producers (`/archive/game`'s three id shapes, and one external writer this repository cannot write from). If one is still active the count grows while it is being cleaned, and the fix is the writer, not the merge.

## Found 2026-12-19 (read-only; added here under BUILD-ON-A by a field-tonight session, nothing built)

Read from the archive D1 (`field-archive`) on 2026-12-19, two SELECTs by team name and date, after a colour census of the deployed field-tonight page read one MLS card on its 2026-12-19 slate and an ESPN-id row for the same clubs sat one day earlier.

**The MLS Cup final is stored as three rows, and the stub pair is the 2026-11-22 class again, now across two dates.**

| table | id | date | home v away | `espn_event_id` | `start_time` | score | finalized |
|---|---|---|---|---|---|---|---|
| `regular_season_games` | `MLS_2026-12-18_e401938809` | 2026-12-18 | Vancouver v New England | 401938809 | 2026-12-19T02:00Z | 1-0 | 2026-12-19 10:00:50 |
| `postseason_games` | `MLS_MLS-COM-000002_F-01_mlscuppresentedbyaudi_2026-12-18` | 2026-12-18 | New England Revolution v TBC Away | null | null | null | null |
| `postseason_games` | `MLS_MLS-COM-000002_F-01_mlscuppresentedbyaudi_2026-12-19` | 2026-12-19 | Vancouver Whitecaps FC v New England Revolution | null | null | null | null |

- **Same match: established by every field that can be compared, not by an id.** Same two clubs, same venue (BC Place on the ESPN-id row and on the 12-19 stub), the stubs' `series_key` `MLS-COM-000002_F-01` is game 1 of the final, and an MLS Cup is one match. The stubs carry no ESPN id, so no key joins them to the ESPN-id row. The 12-18 stub's venue is "TBC".
- **The stubs are the unresolved-placeholder shape that `CC-CMD-2026-07-15-archive-game-series-upsert-key` describes** (a `TBC Away` row beside the resolved one under one `series_key`), and the two stubs sit on different dates (12-18 created 2026-12-13, 12-19 created 2026-12-14), so one series slot produced two rows a day apart.
- **What the page did with it.** The 2026-12-19 slate showed the final from the 12-19 stub, with no score, for a match the ESPN-id row records as finished 1-0. The census record is `outbox/tint-census-2026-12-19.json` in field-tonight; this was read as a card being present, not what the card said, so how the card read is not established.
- **Measured 2026-12-19 (reader `scripts/read-cross-date-stubs.mjs`, run 50500783351, record `outbox/cross-date-stubs-2026-12-19T14-47-01-734Z.json`): 235 of the 460 MLS stubs that have a twin sit on another date than it, and the UTC-day reading explains 160 of the 235, not all.** This replaces the first reading in this section ("the stub's date is the UTC day of the kickoff", read on 3 pairs), which was right for the pairs it covered and wrong as a rule. Coverage, printed by the reader: 728 MLS rows with no ESPN id (`regular_season_games` 416, `postseason_games` 312) against 339 rows with one, 318 of them with a `start_time`; paired by the census's own club key (`resolveTeamKey`, unordered), after a premise of mine was refuted (it turns `TBC Away` into `tbcaway`, not null, so the 12 placeholder stubs are excluded by name). Of the 728: 225 same-day, 235 cross-date, 256 with no twin, 12 placeholders.
  - **160 cross-date-utc**: the stub is dated one day AFTER its twin and equals the UTC day of the twin's kickoff (140 `regular_season_games` rows in the dash scheme, 20 `postseason_games` series-key rows). Among stubs dated after a twin that has a `start_time`: 160 of 160, no exception. 134 of the 140 dash rows were created 2026-07-06; the other six on later single days.
  - **75 cross-date-adjacent, counterexamples to the UTC-day reading:** 71 are dated one day BEFORE the twin's Eastern date (62 dash-scheme rows, **all 62 created 2026-06-30**, the first bulk import, against the 07-06 import above for the same fixtures; 9 `postseason_games` series-key rows dated 2026-11-20 and 2026-12-01, round one best-of-3, whose creation days were not read), and 4 are dated one day after a twin that has no `start_time`, which the UTC test cannot test. Chicago Fire v Charlotte is the example: the ESPN-id row is dated 2026-08-01 (kickoff 08-02T00:30Z), one dash row 2026-07-31 (created 06-30) and one 2026-08-02 (created 07-06), so one match is three rows.
  - **Not established:** why the 06-30 import dated its rows a day before the Eastern date and the 07-06 import used the UTC day (the writer's source is outside this repository and was not read); whether the 9 postseason rows dated a day before are a moved game of a best-of-3 or the same convention; why 256 stubs have no twin (251 in `postseason_games`, dated 2026-02 to 2026-11, the archive holds almost no ESPN-id MLS rows before July; the reason was not tested).
- **Why the page drew it.** field-tonight's `withoutShadowedRows` hides a stub only when an ESPN-id twin is in the same sport on the same day (`t.Day = g.Day`). A stub dated the UTC day sits one day from its twin, so for any kickoff after 00:00Z the rule cannot fire; the 12-19 card is that case. Not read: the laboratory's copy of the rule.
- **Consequence for the plan above:** the symmetric merge pairs rows inside one slate, so it would not pair these 235. Any cleanup of the stubs needs a cross-date rule (the two club names, and a date relation of one day either way, since the stub can be a day after the twin (160) or a day before it (71)), and the keeper rule's carry-the-stub's-odds condition (item 2 of the 2026-11-22 findings) applies unchanged. Nothing is deleted or written by this finding.
- **Dry-run plan, read 2026-12-19 (run 50508529141, record `outbox/cross-date-stub-plan-2026-12-19T16-03-45-313Z.json`, `.md` beside it; owner: "write a cleanup plan ... written but not run").** `scripts/plan-cross-date-stubs.mjs` (SELECT only; its relay helper refuses any other statement; the record says `wrote_nothing: true`; 47 assertions, `scripts/mutate-plan-cross-date-stubs.mjs` 33 of 33 caught) takes the census's cross-date stubs and decides each with the keeper table (`scripts/duplicate-row-keeper-table.mjs`): the twin must be the keeper, the stub must not hold a loss-bearing column the twin lacks, and nothing may point at the stub.
  - **Coverage:** 235 stubs planned of the 235 cross-date stubs in the census; 432 of 432 pair rows read back whole; references to the stub ids read in `briefs`, `odds_history`, `game_thread_notes` and `change_log` for all 235; `figure_window_records` and `bracket_snapshots` (not on the relay's read list) read through the D1 connector for the 173 ids that are not held: 0 rows in each.
  - **Result:** 169 DELETE, 4 FILL-THEN-DELETE, 62 HOLD. The 169 are 140 dash rows dated the UTC kickoff day (the 160-of-160 tier) and 29 dash rows dated a day before the twin. The 4 are dash rows dated a day before the twin that hold `opening_odds` the twin leaves empty (`2026-07-31-mls-chi-clt`, `2026-07-31-mls-rbny-orl`, `2026-07-31-mls-skc-hou`, `2026-09-04-mls-sea-rbny`); the twin takes the odds first, then the stub goes. The 62 holds: 29 are pointed at by an `odds_history` row (one row each, all dated a day before the twin), 29 are `postseason_games` stubs (`series_key`, `round` and `game_number` exist only on them and the series-context reads join on them; those consumers were not audited), 4 sit a day after a twin with no `start_time`, which the UTC test cannot confirm.
  - **Two evidence tiers, to be approved separately:** the 140 rest on a measured regularity (a stub dated after a twin with a `start_time` carries the UTC kickoff day, 160 of 160). The 33 dated a day before the twin (29 DELETE, 4 FILL) rest only on "the same two clubs, one day before the twin", plus all 62 dash rows of that kind (these 33 among them) having been created on 2026-06-30. Whether a same-two-clubs, one-day-apart pair can be two different regular-season games was not tested.
  - **What the plan does with `change_log`:** it counts those rows (330 name the 235 stubs, 189 name the 173 that are not held) and does not let them block, because the table records changes rather than depending on the row. If the owner wants them to block, that is one line in the planner and a re-read. A delete would leave those 189 rows naming an id that no longer exists.
  - **Shape of the twins:** 235 of 235 twins are `regular_season_games` rows; 76 of the 235 stubs share their twin with another stub of the plan (Chicago Fire v Charlotte is the case with a stub on each side).
  - **Not in the plan:** the 256 stubs with no twin and the 12 placeholders (not cross-date), and the apply step. No write path exists: if the owner approves any tier, the write is its own commit that reads this plan's record, fixes the approved count, and asserts it, in the pattern of the symmetric merge.
- **Apply step for the UTC-day tier, built 2026-12-19 (owner: "Yes" to "build the apply step for the 140 UTC-day deletes only, with a fixed count of 140 and an anchor check, and leave the other 95 stubs held"). Built, NOT run: the delete waits for the owner's word on it.** `scripts/apply-cross-date-stub-delete.mjs` (83 assertions; `scripts/mutate-apply-cross-date-stub-delete.mjs` 68 of 68 caught, each by an assertion) with the dispatch-only `.github/workflows/apply-cross-date-stub-delete.yml`.
  - **Anchor:** the 140 ids are read from the committed plan record (table `regular_season_games`, action DELETE, relation `after-utc`), which must say `wrote_nothing: true`, be for MLS and hold exactly 140 such rows. Each of the 140 is then re-checked against the live archive through the planner's own pipeline: still DELETE and `after-utc`, same twin, same two dates, the stub still has no ESPN event id, the twin still has one, and nothing in `briefs`, `odds_history` or `game_thread_notes` names the stub. One failure refuses the whole run; it never deletes "the ones that still check out". Live DELETE rows that were not in the record are counted and left alone.
  - **The delete:** one statement, so all or nothing, with the ids written as checked literals (D1 caps a statement at 100 bound values). It repeats the sport, the missing ESPN id and a NOT EXISTS for each of the three blocking tables in its own WHERE, so a reference that appeared after the read stops that row, and it must change exactly 140. The full stub and twin rows are written to `outbox/` before it runs. Read-back: no approved stub left, every twin present and byte-for-byte unchanged, the MLS row count down by exactly 140. `change_log` rows are counted before and after and not touched. `mode=apply` needs `confirm_count=140`.
  - **Checked against the live archive, nothing deleted (run 50511725138, `mode=plan`, record `outbox/apply-cross-date-stub-delete-plan-2026-12-19T16-34-22-443Z.json`, backup beside it):** 140 of 140 approved stubs validate; 235 live plan rows read; 0 live DELETE `after-utc` rows outside the record; 140 distinct twins (each stub has its own); references to the 140 stubs: `briefs` 0, `odds_history` 0, `game_thread_notes` 0, `change_log` 140; 755 MLS rows in `regular_season_games` now, so 615 expected after. The backup holds the 140 stubs and 140 twins whole; none of the 140 stubs holds an `opening_odds` value.
  - **Not covered by the self-test:** the live census-to-plan wiring (`liveDeps.livePlan`) runs only against the real archive, which the plan-mode run above did; the planner and the reader have their own self-tests and harnesses. The 95 other stubs (29 odds_history holds, 29 postseason holds, 4 untestable holds, 33 dated a day before the twin) are untouched and unapproved.
- **Applied 2026-12-19 (owner: "Yes" to dispatching the apply for the 140 UTC-day stub deletes).** Run 50513215620 (`mode=apply`, `confirm_count=140`, scripts identical to the tested `2c95e700`; record `outbox/apply-cross-date-stub-delete-apply-2026-12-19T16-49-11-009Z.json`, full-row backup `outbox/apply-cross-date-stub-delete-backup-apply-2026-12-19T16-49-11-009Z.json`). The one DELETE changed 140 rows; the script's read-back found no approved stub left, 140 of 140 twins present and unchanged, MLS rows in `regular_season_games` 755 to 615. `change_log` still names the 140 deleted ids 140 times (counted before and after, not touched); `briefs`, `odds_history` and `game_thread_notes` named none.
  - **Independent read afterwards (census run 50513328621, record `outbox/cross-date-stubs-2026-12-19T16-49-51-408Z.json`):** 588 stubs against the same 339 twins (was 728; `regular_season_games` 416 to 276, `postseason_games` 312 unchanged); `cross-date-utc` 160 to 20, all 20 in `postseason_games` and 0 in `regular_season_games`; `same-day` 225, `cross-date-adjacent` 75, `no-twin` 256 and `placeholder` 12 are unchanged, as they should be.
  - **Still held, unapproved, untouched:** 95 stubs of the plan (29 pointed at by `odds_history`, 29 postseason stubs, 4 whose twin has no `start_time`, 33 dated a day before the twin: 29 DELETE and 4 FILL-THEN-DELETE in the plan). Each tier needs its own word from the owner. The 29 `odds_history` holds also need a repoint-to-twin decision, and the postseason holds wait on the series-context reader audit.
  - **Not verified:** how any of the 140 matches renders on a page now that only the ESPN-id row remains (all are dated July to November, so none is on tonight's slate); no restore script exists, so an undo would be a re-insert from the backup file.
- **The "a day before the twin" tier tested before asking (owner: "Yes" to the read-only check; run 50513796290, record `outbox/before-tier-stub-check-2026-12-19T16-54-35-157Z.json`).** `scripts/check-before-tier-stubs.mjs` (SELECT only, 42 assertions, `scripts/mutate-check-before-tier-stubs.mjs` 43 of 43 caught, each by an assertion) took the plan's 33 stubs of this tier (29 DELETE, 4 FILL-THEN-DELETE) and read, for each, every MLS row of both game tables within 3 days either side. Coverage: 33 of 33 stubs read, 1445 rows read, 0 unread.
  - **A second game between the same two clubs: none found.** 0 of 33 stubs have another row WITH an ESPN event id for the same two clubs (resolveTeamKey, unordered) in that window, in either table. What this does not show: that the archive holds every ESPN-id row near those dates, only that none is there; it cannot rule out a game the archive lacks.
  - **The date: 33 of 33 are one day off the Eastern date.** The twin's stored date equals its start_time read in America/New_York for 33 of 33 (none lacks a start_time), and the stub is dated the day before the twin for 33 of 33. So the stub carries a date one day earlier than the match's local date.
  - **One import: 33 of 33 were created on 2026-06-30**, the first bulk import, before any of these matches was played.
  - **Other rows of the same two clubs without an id:** 16 rows (all `regular_season_games`, all dated the SAME day as the twin, created 2026-09-14 for 11 and 2026-07-06 for 5) belong to 16 of the 33 matches; the other 17 matches have just the twin and the one earlier-dated stub. Those 16 are same-day stubs of the census, which the page's own rule already reaches; this plan does not touch them.
  - **What it means for the plan:** the premise that made this tier weaker than the UTC tier ("two clubs one day apart could be two games") was tested in the archive and not found. The tier is still approved separately: its evidence is the one-day offset to the Eastern date plus a single import day, not a measured rule over a larger population.

- **Apply step for the 29 delete-only "a day before the twin" stubs (owner: "Yes" to building it, not running it; commit `3240db0a`).** `scripts/apply-cross-date-stub-delete-day-before.mjs` anchors on the same committed plan record and takes exactly the 29 rows with action DELETE and relation `before` (the 4 FILL-THEN-DELETE stubs of that relation are not in it, and a test fails if one is). It re-validates every approved id live through the planner's pipeline and reuses the first tier's guarded write: ONE DELETE statement that must change exactly 29 rows, repeating the sport, the missing ESPN id and a NOT EXISTS per blocking table. It adds the tier's own evidence, re-read live for each stub, not copied from the check record: no other ESPN-id row of the same two clubs within 3 days, the twin date is its Eastern date, the stub is the day before it, and the stub was created 2026-06-30. One failure refuses the whole run. Self-test 77 assertions; mutation harness `scripts/mutate-apply-cross-date-stub-delete-day-before.mjs` 58 of 58 caught, 0 by a crash (the first run caught 57: the pair-sport check was shadowed by the evidence check, so a direct `problemsOf` assertion was added for a stub and for a twin that is not MLS).
  - **Plan mode run 50515490919 on `3240db0a`, record `outbox/apply-cross-date-stub-delete-day-before-plan-2026-12-19T17-10-46-701Z.json`, backup `outbox/apply-cross-date-stub-delete-day-before-backup-plan-2026-12-19T17-10-46-701Z.json`:** 29 of 29 approved stubs validate (29 distinct twins); live plan rows read 95, live DELETE-before rows not in the record 0; evidence re-read live 29 of 29 for each of the four conditions; references naming the 29 stubs: briefs 0, odds_history 0, game_thread_notes 0, `change_log` 41 (counted, never blocking, the plan's own decision); MLS rows in `regular_season_games` 615; 29 stubs and 29 twins written whole to the backup. Nothing was written to the archive.
  - **Not run:** `mode=apply` needs `confirm_count=29` and the owner's word. **Not verified:** how the page renders any of the 29 matches; a restore path (none written, the backup holds the rows). The 4 FILL stubs, the 29 `odds_history` holds, the 29 postseason holds and the 4 whose twin has no `start_time` stay held and untouched.

- **Apply RUN for the 29 delete-only "a day before the twin" stubs (owner: "Yes" to dispatching it; run 50516354504 on `baa5ec87`, `mode=apply`, `confirm_count=29`).** Before dispatch the apply script, the planner, the first tier's script, the check script, the harness and the workflow showed 0 diff lines against `origin/main`. Result, record `outbox/apply-cross-date-stub-delete-day-before-apply-2026-12-19T17-18-53-587Z.json`, backup `outbox/apply-cross-date-stub-delete-day-before-backup-apply-2026-12-19T17-18-53-587Z.json`: the DELETE changed 29 rows; read-back: no approved stub remains, 29 of 29 twins present and unchanged, MLS rows in `regular_season_games` 615 to 586; `briefs`, `odds_history` and `game_thread_notes` stayed 0, `change_log` stayed 41 (untouched).
  - **Independent census (run 50516460033, record `outbox/cross-date-stubs-2026-12-19T17-19-46-225Z.json`):** MLS stubs 588 to 559, twins 339 unchanged, `cross-date-adjacent` 75 to 46 (regular_season_games 37, postseason 9), `same-day` 225, `cross-date-utc` 20 (all postseason), `no-twin` 256, `placeholder` 12. The 37 regular-season adjacent stubs left are exactly the held ones: 4 FILL-THEN-DELETE, 29 pointed at by `odds_history`, 4 whose twin has no `start_time`.
  - **Not verified:** the page's rendering of the 29 matches; a restore path (none written; an undo is a re-insert from the backup); `change_log` still names the 29 deleted ids 41 times, by the plan's own decision. **Still held, unapproved, untouched:** 66 stubs (4 FILL, 29 `odds_history` holds, 29 postseason holds, 4 untestable).

- **Apply step for the 4 FILL-THEN-DELETE "a day before the twin" stubs (owner: "Yes" to building it, not running it; commit `62b7acf3`).** `scripts/apply-cross-date-stub-fill-delete.mjs` writes each stub's `opening_odds` onto its twin, reads it back, then deletes the stub. It differs from the two delete tiers in one way that matters: it WRITES a value, so the four snapshots the decision rests on (`captured_at` and `moneyline`, read from the archive 2026-12-19) are pinned in the script and a snapshot that differs refuses the run. Per pair, live and before any write: the planner's own verdict (FILL-THEN-DELETE with fill exactly `opening_odds`, or DELETE once the twin holds the value), the pin, capture BEFORE the twin's kickoff (`kickoffMark`, the repository's own predicate), home and away the same way round on both rows (the moneyline is copied as it stands), and this tier's evidence re-read live. The fill repeats an empty-twin guard in its WHERE; the DELETE goes only while the twin holds a byte-identical `opening_odds` and nothing in briefs, odds_history or game_thread_notes names the stub; each statement must change exactly one row. A run that dies half way is finished by running it again (states FILL, FILLED, DONE). Self-test 153 assertions with the statements run for real against SQLite (`node:sqlite`) behind a stub relay, the real planner and the real evidence check; mutation harness `scripts/mutate-apply-cross-date-stub-fill-delete.mjs` 130 of 130 caught, 0 by a crash (the first run caught 123: seven survivors were gaps in the tests, and a stub-sport guard in the DELETE that no test exercised).
  - **Plan mode run 50518848551 on `62b7acf3`, record `outbox/apply-cross-date-stub-fill-delete-plan-2026-12-19T17-44-26-058Z.json`, backup `outbox/apply-cross-date-stub-fill-delete-backup-plan-2026-12-19T17-44-26-058Z.json`:** 4 of 4 validate live, all four in state FILL; evidence 4 of 4 on each condition; references naming the 4 stubs: briefs 0, odds_history 0, game_thread_notes 0, `change_log` 8 (counted, never blocking); MLS rows in `regular_season_games` 586; the 4 stubs and 4 twins written whole. Nothing was written to the archive.
  - **Read on 2026-12-19 and not resolved by this step:** the `rbny-orl` match has a SECOND stub, `2026-08-01-mls-rbny-orl` (dated the twin's own day, created 2026-07-06), holding a DIFFERENT snapshot (`captured_at` 2026-08-01T10:00:23.855Z, moneyline 125/160) from the day-before stub's (2026-07-31T10:00:24.179Z, 110/185). This step fills the twin from the day-before stub, the EARLIER capture, and leaves the same-day stub alone (it is a census same-day stub, reached by the page's own rule). Whether the earlier capture is the right "opening" for that match is the owner's to confirm.
  - **Not written by this step:** `change_log`. The relay's odds writers append a row (`consumed` 0) for every `opening_odds` they set; whatever consumes those rows has not been audited here, so the audit trail is the backup and the outbox record.
  - **Not run:** `mode=apply` needs `confirm_count=4` and the owner's word. **Not verified:** how the page renders the filled twins (the debrief's odds line reads `opening_odds`); that the UPDATE runs on the production relay (read in the handler and run against SQLite, not executed there); a restore path (none; an undo is an UPDATE back to NULL and a re-insert from the backup). The 29 `odds_history` holds, the 29 postseason holds and the 4 whose twin has no `start_time` stay held and untouched.

- **Apply RUN for the 4 FILL-THEN-DELETE stubs (owner: "Yes" to dispatching it, with the earlier 2026-07-31 snapshot for `rbny-orl`; run 50519403101 on `73bfad24`, `mode=apply`, `confirm_count=4`).** Before dispatch the script, its harness, the first two tiers' scripts, the planner, the check script and the workflow showed 0 diff lines against `origin/main`. Result, record `outbox/apply-cross-date-stub-fill-delete-apply-2026-12-19T17-49-50-084Z.json`, backup `outbox/apply-cross-date-stub-fill-delete-backup-apply-2026-12-19T17-49-50-084Z.json`: 4 twins filled (each UPDATE changed 1 row) and 4 stubs deleted (each DELETE changed 1 row); read-back: each twin holds its stub's `opening_odds` byte for byte and is otherwise unchanged, MLS rows in `regular_season_games` 586 to 582; `briefs`, `odds_history` and `game_thread_notes` stayed 0, `change_log` stayed 8 (not written).
  - **Independent reads:** a separate D1 read after the run (SELECT, connector) shows the four twins holding the pinned snapshots (captured_at 2026-07-31T10:00:24.179Z for the three July matches, 2026-09-04T10:01:04.970Z for `MLS_2026-09-05_e761780`), `closing_odds` still NULL, and the `rbny-orl` same-day stub `2026-08-01-mls-rbny-orl` untouched with its own later snapshot. Census run 50519659322, record `outbox/cross-date-stubs-2026-12-19T17-50-36-190Z.json`: MLS stubs 559 to 555, twins 339 unchanged, `cross-date-adjacent` 46 to 42 (regular_season_games 37 to 33, postseason 9), `same-day` 225, `cross-date-utc` 20 (postseason), `no-twin` 256, `placeholder` 12. The 33 regular-season adjacent stubs left are the 29 pointed at by `odds_history` and the 4 whose twin has no `start_time`.
  - **Not verified:** how the page renders the four filled twins; a restore path (none written; an undo is an UPDATE of each twin back to NULL and a re-insert of each stub from the backup); `change_log` has no row for the fill, by decision. **Still held, unapproved, untouched:** 62 stubs (29 `odds_history` holds, 29 postseason holds, 4 whose twin has no `start_time`).
  - **Audit of the series-context readers, for the 29 postseason holds (the owner's "Yes", read only, 2026-12-19; method: SELECTs through the Cloudflare D1 connector against `field-archive` and a read of the relay source at `aaf7dc00`; nothing written):**
    - **The plan's premise was half wrong in a way that matters.** All 29 twins are `regular_season_games` rows, none is a `postseason_games` row. The `postseason_games` table holds 312 MLS rows, **0 with an `espn_event_id`**, 260 scored, 141 distinct `series_key`; the ESPN-keyed record of a playoff match lives in `regular_season_games`, where 17 MLS rows carry a `phase` tag (all with an ESPN id) and 19 of the 29 twins do. So a postseason stub is not a second copy in the same table: it is the playoff-labelled row of a match whose ESPN-keyed row sits in the other table.
    - **What the series columns carry for MLS:** `game_number` is 1 on all 312 rows (it orders nothing); `series_record`, `series_margins`, `importance` and `note` are empty on all 312; `postseason_series` has 0 MLS rows. What is left is `series_key` and `round` (text). The 29 stubs: 15 scored, and in all 15 the twin holds the same score (0 differ, 0 where the stub has a score the twin lacks); 6 more have a score on the twin only; 0 briefs reference a stub or a twin; streams on the stub exist on the twin in 14 of 14 (5 differ in text), venue on the twin wherever the stub has one (10 differ in text).
    - **Readers, by what each does with an MLS stub:**
      - `executeSeriesPreviewBackfill` inner-joins `postseason_series`, which has no MLS row, so an MLS series never enters it. Deleting a stub changes nothing there.
      - `executeGameBriefBackfill` and the `BACKFILL-GAME-BRIEFS` route read both tables for a date. For a stub, `postseason_series` returns nothing, so no series record or narrative reaches the prompt; the stub changes only the wording (`playoff game`, `Round: <round>`). The twin is read as a regular game with neither.
      - `buildBackfillPrompt` (the slate recap) splits rows by the presence of `series_key`: a stub goes under `POSTSEASON GAMES`, the twin under `REGULAR SEASON GAMES`, and it never reads `phase`. The stub and twin are on different dates in the 29 pairs, so the same match is on two dates' slates, once under each heading.
      - `findSeries` is keyed on a `postseason_games.id` and cannot match an ESPN id; the callers that arrive by ESPN id (the debrief at game completion, the archive game route) reach the twin and get nothing today. Only a call with the stub's own id reaches it.
      - `GET /archive/series/:key` returns the stubs as that series' games. The client's only caller, `fetchSeriesArchive`, is given four hard-coded NBA and NHL keys; no client in the other four repositories calls the route for an MLS key. `GET /archive/date/:iso` returns the stub beside the twin, which is the duplicate itself (the client reads it only to count broadcast bundles).
      - `COLLISION_FIELDS` in the slate-collision census only reports `series_key`, `round` and `game_number`; it decides nothing.
    - **What deleting the 29 would change:** no series figure (there is none for MLS); the 29 matches lose the postseason heading and the round text in the two backfill prompts and in `/archive/series/<MLS key>`, because the twin's `phase` is read by neither prompt and 10 of the 29 twins have no `phase`; and the same match stops appearing on two dates' slates. 3 of the 29 (the 2026-11-20 `R16-04`, `R16-07`, `R16-08` stubs) also have one `odds_history` row each, so they need the repoint decision as well. 12 of the stubs are two stubs per twin on six matches (dated 12-01 and 12-03 against a 12-02 twin).
    - **Not verified:** whether the writer behind `POST /archive/game` (outside this repository) would insert a deleted stub again when it next sends the match; what the page shows for these matches either way; a live `/archive/series/<MLS key>` or `/archive/date` read (the sandbox holds no relay secret, and no runner read was made).
    - **Result:** the audit finds the stubs referenced by no series figure, and finds the cost of a delete is the playoff label on 29 matches, not a lost record. Deleting them is the owner's decision; the relay change that would make a delete lossless (read `phase` in the recap and brief prompts, and fill `phase` on the 10 twins that lack it) is code and data work with its own deploy and is not started.
  - **Audit of the 29 `odds_history` holds (the owner's "Yes", read only, 2026-12-19; method: SELECTs through the Cloudflare D1 connector, the real `pairOrientation` from `src/odds-name-match.js` run over the 29 pairs as read, and a read of `.github/scripts/odds-backfill.js` and the Oklahoma repoint at `3a1ebceb`; nothing written):**
    - **The shape.** 29 stubs, 29 history rows, one each (id `<stub id>_<bookmaker>_close`). Every row is a `close` snapshot taken at 23:5x on the stub's date, so before kickoff in 29 of 29 (23 to 26 hours before it). `commence_time` equals the twin's `start_time` to the minute in 28 of 29; the one exception is `2026-07-31-mls-cin-sj`, where the vendor says 2026-08-01T23:30Z and the twin says 2026-08-02T01:46Z (2 h 16 min apart; the reason is not read). The vendor's home and away read straight against the twin's sides in 29 of 29 (a deliberately swapped pair reads `swapped`, so the check can fail). `odds_backfill_progress` has a row for all 20 stub and twin dates.
    - **The twins.** 24 have no history row of their own. 5 do (`MLS_2026-09-19_e761819`, `e761818`, `e761816`, `MLS_2026-09-27_e761844`, `MLS_2026-10-11_e761859`), and all 5 were captured AFTER the twin's kickoff (23:54 to 23:55 against 23:00 or 23:30), so the stub's row is the only pre-kickoff line for those matches. Two of the 5 are the stub's own bookmaker (`e761844` mybookieag, `e761859` fanduel); `e761859`'s own row reads 1.05 and 31, which looks like an in-play price, against the stub's 1.48 and 5.3.
    - **The stub holds blobs the twin lacks in 8 of 29, so a bare delete is not the tier even without the history.** All 29 stubs have `opening_odds` and `closing_odds`. The twin has both empty in 6 (`col-atx`, `la-dal`, `min-sd`, `por-sea`, `stl-rsl` on 2026-08-01, and `cin-clb` on 2026-10-18) and `closing_odds` empty in 2 more (`dc-nsh`, `cin-dc`); no twin holds `{}`. The five July stubs' `opening_odds` is the draftkings capture of 2026-07-31T10:00:24.179Z (the same family the four FILL stubs carried) and their `closing_odds` is the very snapshot their history row holds; the `cin-clb` stub has one byte-identical blob in both columns. The planner reports `fill_columns` only for rows it classed FILL-THEN-DELETE, so these 8 were never evaluated: the `HOLD` came first.
    - **What a repoint arms.** The daily 10:00Z sync (`syncOddsToGameTables`) takes every history row whose `game_id` names a games row with a NULL blob and writes it into that row; for a past game with a measured `snapshot_time` it writes the SAME snapshot to `opening_odds` and `closing_odds`, byte-identical, and logs `change_log` source `odds_backfill`. A history row repointed at one of the 8 empty twins would therefore fill it from the 23:5x snapshot as BOTH columns, and the five July twins would never receive the earlier draftkings opening that their stub holds. Fill from the stub first, repoint after, or the order loses data.
    - **The precedent and what it would refuse.** `scripts/repoint-oklahoma-odds-history.mjs` moves one history row by primary key and old `game_id`, leaves the primary key and `date` alone, defaults to a dry run, and refuses unless the keeper's blobs are non-empty, the keeper has no history row, the new-style id is free and the progress row exists. Run against these 29 as read: 13 would be refused (the 8 empty twins, and the 5 that already hold a history row), 16 would pass, and the progress precondition holds for all.
    - **Readers.** `GET /odds/history/:game_id` answers by `game_id` alone (an orphaned row would still answer under the stub's id); the one consumer found, `scripts/night-owl-email.js` in jubilant-bassoon, passes a bare ESPN event id, which is neither a stub id nor a twin id for MLS. The analytics market-agreement read takes `WHERE game_id = ?` and then reads `spread`, `line` or `point_spread`, none of which is a column of `odds_history`, so it cannot set a value. The night-stars read is `WHERE date = ?`, and a repoint leaves `date` as it is. Nothing joins history to games except the sync, by `game_id`. 110 `change_log` rows name these 29 stubs, counted and not blocking, as for the earlier tiers.
    - **Not verified:** the 2 h 16 min gap on `cin-sj`; how the page shows these matches' odds; a live `/odds/history/<id>` read; whether any workflow other than the daily sync writes a games row from history by `game_id`.
    - **The choice, for the owner (nothing is built for any of it):** (1) fill the 8 twins from their stubs' own blobs, pinned as the FILL tier pinned its four (14 column writes, all from snapshots taken before kickoff), then delete the 29 stubs, then repoint the 24 history rows whose twin has none and is then complete; (2) as (1), and repoint the other 5 as well, so a twin holds the stub's pre-kickoff row beside its own post-kickoff row; (3) delete without repointing, which leaves 29 history rows naming no game and loses the 14 column values on the 8 twins; (4) keep them held. The order in (1) and (2) matters because of what the sync does. This is the third tier that needs a plan-mode run and its own word before anything is written.
- **Built, nothing written: the fill-then-delete for the 8 twins that lack odds (the owner's "Yes" to building it, as the first part of option (1) above).** `scripts/apply-cross-date-stub-history-fill-delete.mjs`, its harness `scripts/mutate-apply-cross-date-stub-history-fill-delete.mjs` and the dispatch-only workflow `.github/workflows/apply-cross-date-stub-history-fill-delete.yml` (`mode` plan or apply, `confirm_count` 8). The eight stubs are named in the script, not chosen by the planner: `2026-07-31-mls-col-atx`, `-dc-nsh`, `-la-dal`, `-min-sd`, `-por-sea`, `-stl-rsl`, `2026-09-04-mls-cin-dc` and `2026-10-17-mls-cin-clb`, each pinned to its twin, its one `odds_history` row (id and `snapshot_time`) and the exact blob strings it may write. Six pairs fill both columns and two (`dc-nsh`, `cin-dc`, whose twins already hold their own different opening) fill `closing_odds` only: 14 blobs. A fill writes only into a column that is NULL or empty, one UPDATE per column, each read back; the DELETE of the stub requires, in its own SQL, no ESPN id, no briefs row, no `game_thread_notes` row, exactly one `odds_history` row, and a twin holding a byte-identical value in each filled column. The `odds_history` rows are not touched and are asserted byte for byte after the run: each is left naming a deleted stub, which the daily sync ignores, and repointing them is the next step and needs its own build and word. The backup holds the stubs, the twins and the eight history rows. Verified locally: the self-test runs the real statements against SQLite behind a stub relay, with the real planner producing the plan record (217 assertions), and the harness applies 189 mutations to the script (each needs an assertion to fail, a crash does not count).
    - **A premise of mine was refuted, and it is the owner's decision before any apply (measured 2026-12-19, read only, D1 connector).** The 8 `closing_odds` blobs were captured 21.1 to 26.8 hours before the twin's kickoff (`col-atx` 25.6, `dc-nsh` 23.6, `la-dal` 26.6, `min-sd` 24.6, `por-sea` 26.8, `stl-rsl` 24.6, `cin-dc` 23.6, `cin-clb` 21.1), and the 6 openings 38.5 to 40.7 hours before (`cin-clb`'s opening and closing are one identical blob). The cause is the date the stubs carry: dated a day early, the backfill took its 23:5x snapshot on the stub's date, a day before the match. All 267 MLS `closing_odds` that already sit on a row with an ESPN id and a `start_time` were captured at most 16.5 hours before kickoff (none at 18 hours or more, 12 after kickoff). `src/odds-kickoff.js` defines the column as the last price before kickoff: the 8 pass its test (captured before kickoff) and are the last price the archive holds, but not the last price that existed. Not verified: which readers show `closing_odds` as a closing line. Choices: (a) fill both columns as pinned, as approved; (b) fill the 6 openings only, which leaves `dc-nsh` and `cin-dc` with nothing to give, so they stay held or are deleted losing their closing as in option (3), and needs an edit of the pins (none is built); (c) keep them held.
    - **Plan-mode run 50531834544 (commit `e8a9e643`, 2026-12-19, read only):** 8 of 8 pairs validate against the live archive, all in state FILL (six need both columns, `dc-nsh` and `cin-dc` the closing only), so the 14 pins equal the live stub strings and every kickoff, orientation, planner and evidence check held. Hours before kickoff printed for the 14 blobs equal the figures above. References before: briefs 0, `game_thread_notes` 0, `odds_history` 8, `change_log` 42 (not written); MLS rows 582; `applied: false`. Record `outbox/apply-cross-date-stub-history-fill-delete-plan-2026-12-19T19-52-17-529Z.json`, backup `outbox/apply-cross-date-stub-history-fill-delete-backup-plan-2026-12-19T19-52-17-529Z.json`. The owner's word for apply came after this line was written, with the choice stated: fill both columns as pinned.
    - **Apply RUN (the owner's "Yes", with the 21 to 27 hour closings stated in the question; run 50533100582 on the unchanged commit `e8a9e643`, 2026-12-19):** 14 fills and 8 deletes, each changing 1 row, 8 of 8 twins holding their stub's blobs byte for byte and otherwise unchanged on read-back, MLS rows 582 to 574, the 8 `odds_history` rows unchanged byte for byte. Record `outbox/apply-cross-date-stub-history-fill-delete-apply-2026-12-19T20-05-30-459Z.json`, backup `outbox/apply-cross-date-stub-history-fill-delete-backup-apply-2026-12-19T20-05-30-459Z.json`. An independent D1 read after the run (SELECT only): MLS 574, 0 of the 8 stubs left, 8 of 8 twins with a `closing_odds`, 6 of 6 twins that needed one with an `opening_odds`, 8 `odds_history` rows still naming the deleted stub ids (as designed: the daily sync ignores a row whose id names no game). `change_log` still names the 8 deleted ids (42 rows, not touched). No restore script exists; the backup holds the full rows. Still held and unapproved: 54 stubs (21 `odds_history` holds that hold nothing their twin lacks, 29 postseason, 4 untestable); the 8 orphaned history rows and the 21 others' history rows await the repoint decision (options above). Not verified: the page's rendering of the 8 filled twins.
- **Built, nothing written: delete the 21 stubs whose twins lack nothing and repoint 16 of their history rows (the owner's "Yes" to building it, as the second part of option (1) above).** `scripts/apply-cross-date-stub-history-repoint-delete.mjs`, its harness `scripts/mutate-apply-cross-date-stub-history-repoint-delete.mjs` and the dispatch-only workflow `.github/workflows/apply-cross-date-stub-history-repoint-delete.yml` (`mode` plan or apply, `confirm_count` 21). These are the 21 of the 29 `odds_history` holds whose twin already holds both `opening_odds` and `closing_odds`; the other 8 were filled and deleted above. Each stub is pinned in the script by id, with its twin, the twin's date, its one `close` history row (id, bookmaker, `snapshot_time`) and a kind. **Repoint (16):** the twin has no history row of its own, so the stub's row gets `game_id` = the twin (primary key and `date` left alone, as in the Oklahoma precedent) and then the stub is deleted; the row moves first so it never names a game that does not exist, and a run that stops between the two is finished by the next run. **Leave (5, the twins of ESPN events 761816, 761818, 761819, 761844 and 761859):** the twin already holds its own history row, captured after kickoff, so the stub is deleted and its row stays where it is, naming a deleted stub. That is option (1), not (2): option (2) would put a second row on the same game, and those 5 stub rows are the only pre-kickoff lines for those matches. Each write repeats its guards in its own SQL and must change exactly one row. The repoint requires the row's old `game_id`, MLS, a `close`, no history row on the twin, the new-style id `<twin>_<bookmaker>_close` free, a twin that is MLS with an ESPN id and both blobs non-empty, a stub that is still a stub, no briefs or `game_thread_notes` row, and an `odds_backfill_progress` row for the twin's day. The DELETE requires the stub shape, the same twin, no briefs or notes, and the audited row where this kind of pair needs it (on the twin with none left on the stub for a repoint pair; on the stub as its one and only row for a leave pair). Before any write the live planner is run with the `odds_history` references set aside and must say DELETE, relation `before`, the approved twin and dates, one stub on that twin; the evidence check is re-read; and each history row must equal its pin, read straight against the twin by `pairOrientation`, be captured before the twin's kickoff and carry a vendor start within 3 hours of the twin's `start_time`. Afterwards every history row is read again and must be exactly where its kind puts it. Verified locally: the self-test runs the real statements against SQLite behind a stub relay, with the real planner producing the plan record (243 assertions), and the harness applies 211 mutations to the script, each needing an assertion to fail (a crash does not count): 211 of 211 caught, 0 by a crash, control ok.
    - **Premises tested before building (2026-12-19, SELECTs through the D1 connector, read only):** using the history rows' own team names ("CF Montreal", "St. Louis City SC", "Columbus Crew SC", "Orlando City SC", "Atlanta United FC", "Los Angeles FC" among them) all 21 pairs read `straight` against their twins by `pairOrientation`; all 21 snapshots are before the twin's kickoff; the vendor `commence_time` equals the twin's `start_time` for 20 of 21; all nine twin days have an `odds_backfill_progress` row; `odds_history` has only its primary-key index and no trigger touches it. The backfill (`.github/scripts/odds-backfill.js`) writes history ids as `<game id>_<bookmaker>_close` with `INSERT OR IGNORE`. The live relay's `/d1/execute` takes the table name from the first match of its pattern: `odds_history` for the repoint and `regular_season_games` for both DELETE texts, both on its allow-list, and it answers `meta.changes` for a write.
    - **The `cin-sj` 2 h 16 min gap is explained (ESPN's record of event 761700, 2026-12-19):** the vendor's 23:30Z is the scheduled start; ESPN records a Start Delay at 23:59:58Z and kickoff at 01:47Z, and the twin's `start_time` 01:46Z follows the delay. That closes the "Not verified" item above for this pair.
    - **What a repoint arms, as in the audit above, re-read against the sync:** the daily sync selects history rows by `game_id` for games whose `opening_odds` or `closing_odds` is NULL, so a moved row on a twin that lacks a blob would refill that blob from this earlier snapshot. All 21 twins hold both blobs and the repoint's SQL refuses a twin that does not. Two conditions stand after the write and are recorded here: if a twin's blob is ever NULLed the sync refills it from the moved row, and if a progress row is ever deleted a reprocess inserts `<twin>_<bookmaker>_close` beside it. The read checks the progress row and the free id for every pair that still needs a repoint.
    - **Not in this step; each needs its own build and the owner's word:** the 8 history rows that now name the 8 deleted stubs of the filled twins (repoint them to the twin, option (1)); the 5 leave rows (option (2)); the remaining holds, 29 postseason and 4 whose twin has no `start_time`.
    - **Done condition for the build:** a plan-mode run on a runner prints 21 pairs validated (16 REPOINT-THEN-DELETE, 5 DELETE) with `applied: false` and writes a backup. Apply is not dispatched.
    - **Plan-mode run 50544927001 (commit `55f6951e`, 2026-12-19, read only; the self-test and the harness ran first on the runner and passed):** 21 of 21 pairs validate against the live archive: 16 in state REPOINT-THEN-DELETE and 5 in state DELETE, 0 done. The evidence check re-read live found no second ESPN-id row of the same two clubs in the window for any of the 21, all 21 twin dates are Eastern dates, all 21 stubs are the day before, and all 21 were created on 2026-06-30. Every history row equals its pin; the vendor start is 0 minutes from the twin's in 20 of 21 and -136 in `cin-sj`. Hours before the twin's kickoff: the 16 rows to be repointed 20.6 to 26.6, the 5 that stay 23.1 to 23.6. References before: briefs 0, `game_thread_notes` 0, `odds_history` 21 (5 more name the twins), `change_log` 68 (named, not written); MLS rows 574; `applied: false`. Record `outbox/apply-cross-date-stub-history-repoint-delete-plan-2026-12-19T22-07-00-936Z.json`, backup `outbox/apply-cross-date-stub-history-repoint-delete-backup-plan-2026-12-19T22-07-00-936Z.json` (21 stubs, 21 twins, 21 history rows and the 5 twin-side rows, read whole). **The same finding as the fill, for the history rows:** a `close` row taken 20.6 to 26.6 hours before kickoff would sit on the twin's id, against at most 16.5 hours for the 267 closings already on MLS rows with an ESPN id. The twin's own blobs are not changed by this step; the row is an extra snapshot under the label `close`. Not verified: which readers show a `close` row as the closing line. Two of the twins carry the id prefix `FIFA World Cup 2026_` (`..._2026-08-01_cincinnati_sanjose` and `..._2026-08-01_cfmontral_newengland`) while the row's sport is MLS; the new-style history id for them is that twin id plus `_<bookmaker>_close`, and the plan read it as free. The apply is not dispatched.

## Found 2026-12-25 (read-only; added here under BUILD-ON-A, nothing built, no row changed)

The same shape as item 2 of 2026-11-18, on Christmas Day. ESPN event 401909097 is two rows in `regular_season_games` (read from D1, 2026-12-25 after 20:37Z):

- `NBA_2026-12-25_e401909097`: Knicks v Spurs, 91-93, created 10:00:27, `start_time` 2026-12-25T17:00Z, opening and closing odds, team ids 18 and 24.
- `nba_2026-12-25_e401909097`: New York Knicks v San Antonio Spurs, 91-93, created and finalized 19:50:07, no `start_time`, no odds, no team ids.

`/context/date/2026-12-25` serves both. Effect read the same day: field-laboratory `live-check` run 51844659316 failed its brief step, because no card on the page carries the second row's id. The card the page does draw (the first row's) shows the recap. Which writer inserted the second row was not read.

## Built 2026-12-26 (the owner's "Resolve duplicate row"): one row removed, the writer fixed and deployed

**Row removed.** `nba_2026-12-25_e401909097` was deleted from `regular_season_games` (1 change), logged first to `change_log` (source `collision_cleanup`, field `row_deleted`). The full row is in `outbox/duplicate-row-removed-2026-12-26-e401909097.json`. Before the delete `briefs`, `odds_history`, `game_thread_notes` and `change_log` named it 0 times. After: one row for event 401909097, and `/context/date/2026-12-25` serves one. The census afterwards read `rows_total` 8324 and 292 same-slate pair collisions.

**Which writer (closes the "was not read" line above).** `GameDO` (`src/game-do.js`), through `POST /archive/game`. Established by elimination: it is the one caller found that sends a lowercase sport (the seeds and the finalize sweep send league labels, the CFL writer sends `CFL`, the client sends `golf`). The route built the row id from the sport string as sent.

**Fix (two commits).** `src/archive-event-row.js`. Before writing, the route looks for a row of the same event: same ESPN event id, same sport in any case, same date. For NHL, where GameDO posts the league's 10-digit id and full team names, it then looks on the same date for both clubs, one name ending with the other. The row found keeps its team names; a league id never replaces the id it holds. `scripts/check-archive-event-row.mjs` (16 cases on `node:sqlite` through the whole Worker; `--mutate` 12 of 12) runs in `deploy.yml` and `guards.yml`. Against the source before both commits, 6 of the 16 cases fail; against the first commit alone, 2 fail, both NHL.

**Why the same date only.** All 32 case-variant pairs read are same-date. A day-before window was drafted and dropped: GameDO posts only when the game is in the current UTC day's list, and an earlier read found no lowercase row created between 00:00Z and 12:00Z. A window would merge events that keep one row per day.

**Duplicates from this writer still stored (D1 reads of 2026-12-26, nothing changed).**

| group | rows | twin found by | same score | references to the extra row | odds on the extra row |
|---|---:|---|---:|---:|---|
| `nba_` | 9 | same event id, same date | 9 | 0 | none |
| `wnba` | 23 | same event id, same date | 23 | 0 | 14 hold an opening line that differs from the twin's; the extra row's was captured later in 14 of 14; no closing lines |
| `nhl_` | 44 | same date and both clubs | 44 | 2 `odds_history` rows; no `briefs` or `game_thread_notes` | 2 hold odds, only in columns the twin also fills (values not compared) |

References counted are `briefs`, `odds_history` and `game_thread_notes`. Under the NHL rule all 44 match exactly one row, and in 44 of 44 that row was created first. Deleting any of them needs the owner's word (Task 3).

**Not covered, not examined.** A playoff game whose seeded row is in `postseason_games` (GameDO sends no `series_key`). The golf, PGA Tour, EFL Trophy and MLB pairs that share an event id: none has this cause, none was examined.

**Done condition after the deploy.** (1) Two writes to the live route for a disposable event on a date with no real games, `NBA` then `nba`, leave one row, and an NHL pair (ESPN id and nicknames, then a 10-digit id and full names) leaves one row; the test rows are then deleted. This writes to the archive, so it needs the owner's word. (2) Later, a D1 read finds no `nba_` or `nhl_` row created since the deploy. (2) alone would not prove anything: GameDO writes only for games a client is watching, so no new row can also mean no write.

**Result of (1), 2026-12-26 03:55Z** (deploy run 51888684085, date 1999-01-01): met. `NBA` then `nba` left one row (`NBA_1999-01-01_e999000001`); the NHL pair left one row (`NHL_1999-01-01_e999000002`), its ESPN id kept over the 10-digit id. Both test rows deleted. (2) is not read yet.

## Built 2026-12-29: the day list serves one copy of the 76 (the owner's "Yes to all" to the six-hour plan; no row deleted)

`oneRowPerEvent` (`src/archive-event-row.js`), applied to `games.regular` on `GET /context/date/:date`, keeps the copy the writer itself
writes to (odds, then start time, then oldest) for NBA, WNBA and NHL. Every other sport is served as stored: golf keeps a row per round
under one event id and MLB plays doubleheaders. Run over the 51 dates holding a lower-case `nba_`, `wnba` or `nhl_` row (2,712 rows read
from the live route, before this build deployed): 76 hidden (9, 23, 44), each with a shown twin of the same date and score.
The rows stay in D1, so reads that do not go through this route still see both. Deleting them still needs the owner's word (Task 3).


## Done 2026-12-29: the 76 extra rows are deleted (owner: "All picks approved")

The pick was "delete after saving a copy". Order followed: copy, push, log, delete, read back.

- Copy: `outbox/duplicate-rows-removed-2026-12-29.json` (commit `e94c527b3`): all 76 rows with every column, each kept twin, and the two
  `odds_history` rows that name a removed NHL id.
- Before the delete the 76 were re-read and matched the copy (count, score sums, odds and drama counts, latest `finalized_at`).
- Logged first: 76 `change_log` rows (source `collision_cleanup`, field `row_deleted`, `new_value` = the kept twin). The insert required the
  twin to exist with the same date and score.
- Deleted 76 from `regular_season_games`. Read back: 0 of the 76 left, 76 of 76 twins present; `/archive/date/2026-12-21` lists no extra row.
- Left as they are: the two `odds_history` rows that name a removed id (re-pointing them was not asked for).

## Done 2026-12-29: the MLS copies are deleted, and the seed that re-added them is fixed (owner: "Yes, fix the seed and remove the copies")

- **Why they came back:** the app repo's weekly MLS seed dated matches by the UTC day. Its 12-21 run re-inserted 138 of the 181 rows
  deleted on 12-19. Fixed in jubilant-bassoon `da916899` (Eastern day, upcoming matches only, no schedule).
- **Removed:** 376 MLS rows without a score, each a copy of a scored row (280 matches). Copy first:
  `outbox/mls-seed-copies-removed-2026-12-29.json` (`59afafb2f`). 9 scored rows got the opening odds only their copy held; 27
  `odds_history` rows moved; 376 `change_log` rows (`new_value` = the scored row); 376 deleted; read back through the public routes.
- **Holds this closes:** the 21 `odds_history` holds (all 21 removed; 15 of their history rows moved, 6 left where they are) and the 4
  rows held as untestable (all matched to a scored row).
- **Not touched:** the 29 `postseason_games` holds; 5 playoff rows with no score that ESPN has no page for
  (`MLS_2026-12-02_e401933716`, `717`, `718`, `720`, `736`).
- Record: `outbox/cc-session-2026-12-29-approved-picks.md`, "MLS copies removed".
