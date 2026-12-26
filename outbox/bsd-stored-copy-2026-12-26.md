# Stored BSD match copies stop before full time (2026-12-26)

**Cause, read in `src/index.js`:** `runBSDClubLeagueEndgameCapture` takes matches in the 80th minute or later and skips `finished`; nothing reads a
match again afterwards.

**Known before:** the laboratory counted 734 of 784 captures stopping in play on 2026-10-16 (`docs/CC-CMD-2026-10-15-empowerment-metrics.md`
there). Nothing had re-captured them.

**Measured through the deployed relay (`/bsd/r2/list`, `/bsd/r2/read`, `/bsd/events/{id}/shotmap` and `/incidents`):**

| what | result | coverage |
|---|---|---|
| stored match folders with `incidents.json` | 1,762 | all of `bsd/` (3,671 objects) |
| no full-time (`FT`) period in the stored copy | 153 | random sample of 160 of 1,762, seed 20261226 |
| stored copy has fewer shots than BSD serves now | 22 | 29 comparable of 30 drawn from those 153; 7 the same count |
| of those 30, stored copy short of at least one goal | 4 | same |
| BSD now serves `FT` for a match whose copy lacks it | 39 | 40 of those 153; the other one serves only `Second half`, `HT` |

One case: Chelsea v Aston Villa (event 209689, 2026-12-21) is stored with 25 shots; BSD serves 28, with different expected-goals totals.

**Who reads the stored copy:** field-tonight (`src/SoccerMatch.fs`), jubilant-bassoon (`src/legacy/field.js`, the pitch view), lab census scripts.

**Fix:** `src/bsd-finalize.js`, run at :30 each hour. One hour after the last capture it asks BSD for incidents; only an answer holding `FT` is
stored. A file whose content changes keeps its first version as `*.first.json`. Cost: at most 2 BSD requests a match, 10 matches an hour, stops on 401/402/403/429.
At that rate the roughly 1,700 copies already stored take about 7 days.

**Verified here:** `check-bsd-finalize` 14 of 14, `--mutate` 12 of 12.

**Not verified:** not deployed; no stored object has been changed.
