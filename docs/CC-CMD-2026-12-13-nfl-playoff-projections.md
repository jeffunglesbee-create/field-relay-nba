# CC-CMD 2026-12-13 — NFL playoff Monte Carlo simulator & game-leverage scenarios (`/nfl/projections`, `/nfl/scenarios`)

**Date:** 2026-12-13
**Branch:** main — commit directly, no feature branch, no PR
**Repo:** field-relay-nba (the producer). Consumers: `field-tonight` (`docs/CC-CMD-2026-12-13-nfl-playoff-projections.md`) and `jubilant-bassoon` (`docs/CC-CMD-2026-12-13-nfl-playoff-projections.md`).
**Type:** B (modelled season projection & conditional scenario calculation, pull-only, ADR-002 Rules A and F). No cron, no push, no interest/drama score.
**Status:** BUILT LOCAL 2026-12-13 (uncommitted/undeployed). `src/nfl-playoff-projections.js` and routes `GET /nfl/projections`, `GET /nfl/scenarios` in `src/index.js` implemented and verified against live 2026 ESPN + `/nflverse/team_epa.json` data.
**Origin:** Owner, 2026-12-13: **"we want it all concerning nfl playoff percentages and scenarios"** (starting from Commanders playoff % and Seahawks–Giants game leverage).

## Contract Served

- `GET /nfl/projections[?season=YYYY&sims=N&locks=eventId:winnerAbbr,...]`
  - `sims` clamped to `[200, 5000]` (default `2000`).
  - `locks` pins specific game outcomes deterministically before simulating remaining games.
  - Returns `{ method: "nfl-epa-mc-v1", season, simulations, generatedAt, openGamesCount, locks, teams, openGames }`.
  - Each entry in `teams` (32 clubs) carries `abbr`, `name`, `conf`, `div`, `rating` (blended net EPA/play), `current` (`w`, `l`, `t`, `pct`, `pf`, `pa`, `diff`, `seed`, `clincher`), `projected` (`avgWins`, `playoffProb`, `divisionProb`, `byeProb`, `seedProbs[0..6]`), and `status` (`Clinched` | `Eliminated` | `In Hunt`).
- `GET /nfl/scenarios?team=<abbr>[&event=<espnEventId>&locks=...&sims=N]`
  - When `event` is provided, computes `computeGameScenario` for that game (`baseline`, `ifHomeWins`, `ifAwayWins`, `swingPlayoff`).
  - When `event` is omitted, evaluates all open games in the earliest open week (same conference) plus the target team's remaining games, sorted by `swingPlayoff` descending.

## Model & Tiebreakers (`src/nfl-playoff-projections.js`)

- **Inputs:** ESPN standings (`type=0&level=3`), ESPN regular-season scoreboard weeks `1..18` (`seasontype=2`), and nflverse `team_epa.json` + `team_epa_recent.json` (R2-first, GitHub fallback).
- **Alias mapping:** ESPN `LAR → LA` and `WSH → WAS` (`EPA_ABBR_ALIAS`).
- **Win probability:** `expMargin = (rH - rA) * 65 + 2.2`, `pHome = 1 / (1 + exp(-0.14 * expMargin))`, with calibrated tie probability `0.004 * (1 - 2 * |pHome - 0.5|)`.
- **Tiebreakers:** Exact NFL division cascade (H2H, division %, common games min 4, conference %, SOV, SOS, net points) and conference/Wild Card cascade (reduce each division to 1 team via division tiebreaker, then H2H / sweep, conference %, common games, SOV, SOS, net points).
- **PRNG:** Deterministic 32-bit Mulberry32 (`createSeededRng`).

## Verification (Rule 73: 2026-12-13)

- `node --check src/index.js` and `node --check src/nfl-playoff-projections.js`: **PASS**.
- `node scripts/check-no-bdl.mjs`: **PASS** (`0` hits across 6,959 tracked files).
- `node scripts/check-exposed-secrets.mjs`: **PASS**.
- Schedule-vs-standings W-L-T parity against live 2026 ESPN data: **0 mismatches** across 32 teams.
- Live 2026 simulation (`N=2000` / `N=5000`): **PASS** (`teams: 32, games: 272, open: 69`; `WSH` playoff % `29.8%` at `N=5000`; `NYG @ SEA` swing on `WSH` `22.4 pp`).
- **Not verified:** Live Cloudflare Worker deployment (`field-relay-nba.jeffunglesbee.workers.dev/nfl/projections` and `/nfl/scenarios` post-deploy).

## Manifest

- Source: `src/nfl-playoff-projections.js`, `src/index.js`
- Session doc: `outbox/cc-session-2026-12-13-nfl-playoff-projections.md`
