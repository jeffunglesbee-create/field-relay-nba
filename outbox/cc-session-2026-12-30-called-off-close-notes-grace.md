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
- After the push: section 4.

## 4. After the push

- **The first deploy failed.** Run `52762598280` stopped at step 69, "No absence-collapse site appears beyond the baseline":
  the new `scripts/check-called-off.mjs` read a prompt part as `c.text ?? ''` (`?? ''` 3 against a baseline of 2). That run
  deployed nothing. Repo guards `52762598232` failed the same check and no other. The ratchet had not been run before the push.
- **Fix `bc07b4db7`:** the script stops on a part with no text instead of reading it as empty. 5 of 5, 6 of 6, ratchet OK.
- **Before the second push**, every `run:` step of `deploy.yml` and `guards.yml`, once per distinct script, in three scratch
  clones: 281 run, 10 red. Seven read live data and need the relay secret, which this container does not have. Two need a
  GitHub token and passed with a placeholder one. One was red only because the local runner added `pipefail`, and passed
  without it. 16 steps (secrets, deploy, courier) were not run here.
- The fix touches only `scripts/`, so the push (`70a12a463`) started no deploy; `deploy.yml` was dispatched.
- **Deploy `52777793919`: success,** 246 of 246 steps and 19 of 19 in its verify job, finished 15:56Z.
  Its live read: `outbox/live-verify-52777793919.md`.
- **Live notes:** the close-game notes on the 2026-12-28 and 12-29 NBA and NHL games, read before and after: 15 of 15 renamed,
  same games, teams and verdicts (8 "Close wins": 1 confirmed, 7 open; 7 "Close losses": 3 confirmed, 4 open). No "late"
  wording left. The new confirmed-loss sentence is among them; no note was "broken", so that sentence is not seen live.
- **Called off, still not seen live:** 2026-12-30 and 12-31, 52 of 52 boards read, 43 events, none canceled or postponed.
- Repo guards `52777760091`, started by the push: still running when this was written (15:59Z), 107 of 125 steps done, 0 failed.
