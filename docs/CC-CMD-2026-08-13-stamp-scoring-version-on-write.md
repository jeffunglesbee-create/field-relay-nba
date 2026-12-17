# CC-CMD-2026-08-13-stamp-scoring-version-on-write

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR

One-liner:
```
git remote get-url origin | grep -q field-relay-nba || { echo "WRONG REPO"; exit 1; }
git pull. Read docs/CC-CMD-2026-08-13-stamp-scoring-version-on-write.md. Execute all tasks.
Do not commit unless confidence >= 95. If score < 95, report verbatim and stop.
```

---

## State at HEAD

`briefs.scoring_version` exists (`430dfdf`), history is labelled — 1941 era-1,
1158 era-2, 1 era-3, 56 boundary-date rows deliberately NULL
(`outbox/jq-scoring-version-backfill-*.log`) — and `/quality/report` prefers
the stored value, falling back to `eraForDate(row.date)`.

**Nothing writes the column.** Every new scored brief lands NULL and is
covered by the date fallback. That fallback is correct *only while scores are
written at generation time*. The moment anything rescores old text — which
`CC-CMD-2026-08-13-jq-dim1-unit-and-taper` may motivate — a row's date stops
predicting its formula and the fallback silently mislabels it.

So this is not tidying. It is closing the window before the thing that breaks
it is built.

## Why it was not done in the same pass

There are **13** `INSERT INTO briefs` sites plus at least two
`ON CONFLICT ... quality_score = excluded.quality_score` updates. Stamping
them blind is exactly the change Rule 13 exists to stop. They need
enumerating, and the ones that write a score need distinguishing from the ones
that write `quality_score = NULL` and leave scoring to a later path.

## TASK 0 — enumerate, from HEAD

```
grep -n "INSERT INTO briefs" src/index.js
grep -n "quality_score = excluded.quality_score" src/index.js
grep -n "let finalScore" src/index.js
```

For each site record: does it write a non-null `quality_score` at insert
time, or NULL-then-update elsewhere?

**Artifact:** that table committed to `outbox/`, one row per site, before any
edit. A site that writes NULL must NOT be stamped — stamping a version onto a
row with no score asserts a scoring that did not happen.

## TASK 1 — stamp only the sites that score

Use `CURRENT_SCORING_ERA` from `src/journalism-quality.js` — already exported
and already imported by `src/index.js`. Do not hardcode `3`; the whole point
is that the constant moves when the formula does.

Scope boundary: do not refactor the INSERTs, do not unify them, do not change
column order for tidiness. One added column value per qualifying site.

## TASK 2 — the fallback must become dead, and be seen to be

Once writes are stamped, `eraForDate` remains only for pre-column rows. Do NOT
delete it — those 3,156 rows are real and 56 of them are permanently NULL by
design.

**Artifact:** after 24h of live traffic, the share of NEW scored briefs
carrying a non-null `scoring_version`:

```sql
SELECT scoring_version, COUNT(*) FROM briefs
 WHERE quality_score IS NOT NULL AND date >= date('now','-1 day')
 GROUP BY scoring_version
```

Pass is **zero NULLs** among rows dated after this deploys. A NULL there means
a scoring path was missed in TASK 0, and names which day to look at.

## DONE CONDITION

1. The TASK 0 site table, committed.
2. The 24h query above returning no NULL bucket for post-deploy dates.
3. `/quality/report` showing `era_scoped: true` for at least one brief_type —
   proving the stored version is actually feeding calibration rather than the
   fallback doing all the work.

## Explicitly NOT in scope

- Do not rescore or backfill any `quality_score`.
- Do not relabel the 56 boundary-date rows. They are correctly NULL: era
  `from` carries a time of day, `briefs.date` does not.
- Do not change `eraForDate`, `SCORING_ERAS`, or the calibration logic.

## Outbox

`outbox/cc-session-2026-08-13-stamp-scoring-version-on-write.md`

---

## Addendum 2026-12-17 — status, and what the site table found (BUILD-ON-A: added here, not filed again)

**Status, which this CC-CMD never carried.** Until today the done condition below was false. Writers that stamp on insert exist (the KV sweep, the KV repair, the queue consumer, kv_capture), but six writers of `quality_score` never did, so a read-only D1 query on 2026-12-17 found 6,691 of 18,397 scored rows with no `scoring_version`, 5,862 of them dated 2026-08-25 or later (cron `pre_game` 2,432, client `night_owl` 2,247 and `mlb_game` 453, backfill `game_brief` 258, `slate` 320, others 152; attributed by `source` and `brief_type`, not row by row).

**TASK 0, done in `outbox/cc-session-2026-12-17-finality-forward-a0-relay.md`, section "A0d"** (one row per site: 15 `INTO briefs` and 4 `UPDATE briefs`). It was written in the same commit as the edit, not before it as the task asked; the enumeration itself (a probe of every writer) preceded the edit in the session. Sites that write a literal NULL or 0 are NOT stamped, as TASK 0 requires: the two pre_game inserts, the slate repair, the debrief blob. The four backfill inserts, the slate cron upsert, the `/archive/brief` upsert and the three UPDATEs that set `quality_score` were the gap. The two non-obvious ones: the `/archive/brief` upsert keeps an old score when scoring fails, so its restamp is conditional on a new score, and its stamp is bound only for a score the relay computed; and the score UPDATEs also run on rows that have no timestamp to read (a score-only write moves neither `created_at` nor `updated_at`).

**TASK 1, built locally in the A0d commit (push held)**, from `CURRENT_SCORING_ERA`, one added column value per qualifying site, no refactor. The check `scripts/check-briefs-upsert-restamps-scoring-version.mjs` (85 assertions, harness 42 of 42) now holds the rule so a new writer is read first.

**TASK 2's query needs two corrections before it is run.** `date >= date('now','-1 day')` selects by game date, so it includes rows written by the old code on the deploy day, and `pre_game` rows are dated as far ahead as 2027-01-26 (in the 2026-12-17 read) and scored before the deploy. Use, with `<D>` the UTC time the deploy job finished and at least 24 hours of live writes after it: (1) `SELECT COUNT(*) FROM briefs WHERE quality_score IS NOT NULL AND scoring_version IS NULL AND source <> 'debrief_backfill' AND created_at >= '<D>'` returns 0; (2) the same without the `created_at` clause, read at `<D>` and again 24 hours later, does not grow. The second is the only live evidence for the score UPDATE paths, because they leave no timestamp. `debrief_backfill` rows store a literal 0 on a JSON blob and are excluded on purpose.

**Open, and not decided here: what the stamp means.** Eras 7 and 8 are input eras: SCALE and `scoreProse` did not move; the change is whether the caller hands Dim 11 the finality fact. `CURRENT_SCORING_ERA` therefore names the formula build, not the inputs. Read from the call sites, seven of the nine writers stamped today abstain on Dim 11 (no `finalizedAt`), and two supply it. The KV repair already stamped that way before A0d. Whether era-scoped calibration should treat an abstaining score stamped 8 as an era-8 score is unmeasured and is the owner's call.

DONE CONDITION (replaces 2 above; UNRUN until the push and a deploy): queries (1) and (2).
