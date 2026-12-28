# CC-CMD 2026-12-28: `GET /backfill/game-briefs` hands the quality chain no finality fact, so Dim 11 abstains on every row it writes

**Status:** FILED 2026-12-28, not built, and left to the finality-dimension work on purpose (owner, 2026-12-28: "always defer to other sessions"). Found while wiring the GIO editorial block (`docs/CC-CMD-2026-12-28-gio-editorial-wiring.md`, finding 1), where it was avoided rather than changed: that change selects the archive's `finalized_at` AS `archive_finalized_at`, so scoring on this route is exactly what it was.

Searched first (BUILD-ON-A): `git grep -n "backfill/game-briefs" -- docs outbox HANDOFF.md` finds only the two 2026-06-22 CC-CMDs that built the route, and no CC-CMD or era entry names Dim 11 on it. The finality-dimension asks (A0, A0b, A1, A2; eras 7 to 10 in `src/journalism-quality.js`) supplied the fact on the queue consumer, the 15-minute cycle, the WC26 and NHL results and `/journalism/game-complete`, and not here.

## Probe block (read at HEAD, 2026-12-28)

```bash
git grep -an "finalizedAt: game.finalized_at" -- src/index.js   # two sites: executeGameBriefBackfill (SELECT * rows: the fact IS supplied) and GET /backfill/game-briefs (its two SELECTs carry no finalized_at: the fact is always null)
sed -n 140,236p src/journalism-quality.js                        # eras 7 and 8: an input change is an era, "a stored total on one side of this line abstained on Dim 11 and on the other side does not"
```

- Measured by the review of the editorial wiring, through the real Worker with a fake D1 and a stub proxy returning identical prose: a finalized row scores 147 with the column unselected and 167 with it selected (Dim 11 moves by the amounts eras 7 and 8 record). Offline harness: not committed (it was a scratch file); the change is one line, so the first task below re-measures it from the era's own script.

## The change, and why it is not just a line

1. In `GET /backfill/game-briefs`, pass `finalizedAt: game.archive_finalized_at ?? null` (the alias the editorial wiring already selects) to `runQualityChain`. The value is a timestamp or null, which `gameFromBriefJob`'s three-valued reading does not take as `true`: read what `runQualityChain` does with a timestamp string versus `true` before writing it, and pass the form the dimension reads.
2. Add era 11 to `SCORING_ERAS` with `from` (the commit time), `deploy`, `change`, and a `measuredEffect` counted from D1 (the population this route reaches: `briefs` with `source = 'backfill'` and `brief_type = 'game_brief'`), `recordedRetroactively: false`. Without it a `/quality/report` window mixes rows that abstained with rows that did not.
3. Re-score nothing. The route is on-demand, never cron; rows it wrote earlier keep their era stamp.

## Unblock, and done condition

Unblocked when the owner (or the finality-dimension session) says so: it moves stored scores, which is theirs to decide. Done when `node scripts/check-scoring-era-recorded.mjs` passes with era 11, a control-flow row shows the route's `runQualityChain` call receiving the fact for a finalized row and not for an unfinalized one (and a mutant that drops it turns that row red), and the next `GET /backfill/game-briefs?dry=true` run shows rows scored under era 11 in `briefs.scoring_version`. Artifact: the committed check output plus one `SELECT scoring_version, COUNT(*) FROM briefs WHERE source = 'backfill' GROUP BY scoring_version` result, with its date.
