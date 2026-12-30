# Session — 2026-12-30: called-off matches, the close-game notes, and the check that failed twice

**Ruling.** Owner, 2026-12-30: "Go with Claudes best recommendations and state what they are before building". The stated
three: (1) a canceled or postponed match gets no write-up and any older text on its card is cleared; (2) the timing doubles
drop their 1-second override; (3) both close-game notes are renamed and their sentences talk about close games, not late
finishes. Not included: the published Vegas recap, the duplicate hockey recaps, the double basketball writes.

## 1. Called-off matches (`ce4bec79c`)

- ESPN files a canceled or postponed match under `state: 'post'` with `completed: false` (measured 2026-12-02, recorded in
  `scripts/espn-core-mirror.mjs`). The write-up loop read it as a match and on 2026-12-02 wrote five 0-0 recaps for MLS games
  listed as Canceled (deleted 2026-12-30).
- `calledOff(ev)` is in `src/game-facts.js`. The per-match writer skips the match and deletes a stored `brief:game:` card;
  the slate brief leaves it out of its list. `eventsOnFieldDay` is not filtered: `src/archive-finalize.js` uses it and handles
  these rows itself.
- `scripts/check-called-off.mjs` runs the real cycle on a stubbed MLS board (canceled, postponed, finished, live, upcoming,
  and one with no `completed` field). Red on the old code on 3 of 5 cases; 5 of 5 now; 6 of 6 breaks caught. In
  `deploy.yml` and `guards.yml`.
- **Not observed live:** no called-off match was on a board the relay reads at the time of writing.

## 2. The child-verdict doubles (`703b30cbe`)

- The doubles cut the helper's grace from 10 s to 1 s. Rows F and E each failed one guards run on 2026-12-29.
- The override is removed. Rows 9 of 9, breaks 60 of 60. Slower: 1 m 16 s to 2 m 28 s (rows), 3 m 40 s to 6 m 29 s (breaks),
  measured here on 4 cores. The step runs in `deploy.yml` and `guards.yml`, so each grows by about 4 minutes. No job sets a
  time limit.

## 3. "Close wins" and "Close losses" (`da8afbfed`, `058136126`)

- Both notes are computed from final margins only. Topics renamed, sentences rewritten; after a draw they say the side did not
  win (the old sentences and the first draft of the new ones called it dropped or lost). Verdicts and thresholds unchanged, so
  a draw still reads "confirmed" on a close-losses record.
- `scripts/check-gio-journalism.mjs` row J16 pins all six sentences against a loss, a win, a one-sided win and a draw; two
  breaks added (14 of 14). The same F# change is in field-tonight and field-laboratory.
- **Found on the way:** that script printed only async failures, so an ordinary failing row exited 1 with no message; it
  prints them now. A row added below the `const failed` line is counted but never judged: add rows above it.
- No contract change: `beatNotebook` keeps its fields; only two topic values and their sentences differ.

## Verified, and where

- Local, this container: the three checks above, `check-gio-editorial-wiring` 8 of 8, `check-gio-r2-depth` 18 + 3,
  `check-brief-write-gate` 24 of 24.
- After the push: deploy run and the live note names are recorded below.
