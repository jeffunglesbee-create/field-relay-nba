# Session 2026-12-13 — NFL Playoff Monte Carlo Simulator & Scenario Leverage (`/nfl/projections`, `/nfl/scenarios`)

- **Date:** 2026-12-13
- **Scope:** `src/nfl-playoff-projections.js`, `src/index.js`

## Summary of Changes
1. Added `src/nfl-playoff-projections.js` (`METHOD_TAG = 'nfl-epa-mc-v1'`):
   - Parses ESPN `level=3` standings (`parseEspnStandingsTeams`) and 18-week regular-season schedule (`parseEspnScheduleGames`).
   - Maps ESPN team abbreviations (`LAR → LA`, `WSH → WAS`) to nflverse `team_epa.json` / `team_epa_recent.json` (`buildTeamRatings`, 70% season + 30% last-4-weeks net EPA/play).
   - Implements deterministic Mulberry32 PRNG (`createSeededRng`), NFL division & Wild Card tiebreakers (H2H, division win%, common games min 4, conference win%, SOV, SOS, net points), `simulateNflSeason`, and `computeGameScenario`.
2. Added pull-only `GET /nfl/projections` (supports `?locks=eventId:abbr,...`, `?sims=N`, `?season=YYYY`) and `GET /nfl/scenarios` (supports `?team=WSH`, optional `&event=ID`) in `src/index.js`.
3. ADR-002 compliance: pull-only `GET` routes, zero timers/push/drama scores, factual probability model outputs.

## What Was Verified
- `node --check src/index.js` and `node --check src/nfl-playoff-projections.js` passed.
- `node scripts/check-no-bdl.mjs` passed (`verdict: PASS: 0 hits`).
- Schedule-vs-standings W-L-T parity check against live 2026 ESPN data: `0` mismatches across all 32 teams.
- Live 2026 simulation (`N=2000` / `N=5000`) against ESPN + `field-relay-nba` `/nflverse/team_epa.json`: `LIVE VERIFY PASS` (`teams: 32, games: 272, open: 69, wshPO: 0.2855` at `N=2000`, `0.298` at `N=5000`; `NYG @ SEA` swing on `WSH`: `0.2235`).

## What Was Not Verified
- Live Cloudflare Worker deployment (`field-relay-nba.jeffunglesbee.workers.dev/nfl/projections` and `/nfl/scenarios` HTTP responses post-deploy).
