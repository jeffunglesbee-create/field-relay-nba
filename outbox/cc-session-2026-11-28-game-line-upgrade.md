# Session 2026-11-28: Cross-Sport `buildGameLine` & Inflection-Point Live Brief Hash

## What changed

1. **Extracted & upgraded `buildGameLine` into pure module `src/game-line.js` (0 extra API calls):**
   - **Universal layer:** honest matchup order (`Home v Away` for soccer via `isSoccerLeague`, `Away @ Home` for North American sports); record splits (`total`, `home`/`homerecord`, `road`/`awayrecord`, `vsconf`) explicitly tagged `season`; AP Top-25 `curatedRank` (`1..25`, suppressing ESPN's unranked `99` sentinel); period/quarter/inning `linescores` during and after play; pre-game/live `comp.odds` (favorite, spread, O/U, provider); event `comp.notes`; venue + `[indoor]`; broadcast; series; top-3 leaders explicitly labelled `Season leaders` (`state === 'pre'`) vs `Game leaders` (`state !== 'pre'`); MLB/NHL `probables`.
   - **Sport-family extractors:**
     - Soccer (all 16+ leagues): `comp.details` goal scorers, minutes, penalties, own goals, and red cards (filtering out yellow cards).
     - NFL / CFB: live `comp.situation` (`downDistanceText` or `down >= 1 && distance >= 1`, `[red zone]`, `lastPlay.text`).
     - MLB: live `comp.situation` (`outs`, `balls-strikes`, `onFirst/Second/Third`, `lastPlay.text`) + probables.
     - NBA / WNBA / NHL: quarter/period linescores + live `lastPlay.text`.
     - Individual sports (Golf / Tennis): refused (`return null` when `competitors.length !== 2` or missing `team`), and guarded with `if (individual) continue;` in the per-game `JOURNALISM_QUEUE` loop (`src/index.js`, matching the slate loop guard).

2. **Inflection-point `computeLiveGameHash(ev, league)` (`src/game-line.js`, wired into `src/index.js`):**
   - Scheduled (`pre`) and Final (`post`) games keep exact status + score hashing so pre-game and final recaps fire promptly and once.
   - Live (`in`) games hash `(status, period, leader, marginBucket, totalBucket)` (step 2 for soccer/NHL/MLB, step 10 for NBA/CFB/CBB/NFL) so `game_live` briefs refresh on period breaks, lead changes, and scoring runs rather than re-enqueueing on every basket.

## Verified (commands run)

- Probed live ESPN scoreboards on `2026-11-28` across NBA (`5` events), NHL (`13`), CFB (`53`), EPL (`3`), MLS (`6`), plus scheduled `2026-11-29` NBA/NFL (`odds`), `2026-11-22` NFL, and `2026-09-20` MLB:
  - Confirmed CFB uses `homerecord`/`awayrecord`/`vsconf` while NBA/NHL/MLB/NFL use `home`/`road`.
  - Confirmed `curatedRank.current === 99` on unranked NHL/CFB teams and `down === 0, distance === 0` during CFB 2-pt conversions (both guarded).
  - Confirmed ESPN `team.leaders` serves season averages pre-game and in-game box leaders during play (labelled distinctly).
- `node scripts/game-line-test.mjs` -> `ALL 6 SPORT-FAMILY & HASH ASSERTIONS PASSED`.
- `node --check src/index.js` -> exit `0` (clean syntax).

## Not verified / limits

- Live Worker deploy (`deploy.yml`) and post-deploy D1 brief quality inspection run on GitHub Actions after push to `main`.
