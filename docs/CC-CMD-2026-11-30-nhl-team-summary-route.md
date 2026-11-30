# Claude Code Command — the relay serves NHL team special teams (`/nhl-stats/team/summary`)

**Date:** 2026-11-30
**Repo:** field-relay-nba
**Branch:** main — commit directly, no feature branch, no PR
**Owner direction:** "NHL change approved" (2026-11-30), in answer to the decision list at `field-tonight/outbox/cc-session-2026-11-30-scout-gate-c-probe.md`.
**Status:** DONE 2026-11-30. Done condition met: before the route change `outbox/live-route-probe-*.json` (run 46479705999, `1810f71`) has the new block as FAIL (403 refused); after the deploy of `1161611` it has it as PASS (run 46487562897, `outbox/live-route-probe-20261130T184425Z.json`): 200, 32 rows, seasonId 20262027, powerPlayPct 0.242424 and penaltyKillPct 0.756411 for Washington (fractions).

## Why
field-tonight's Scout Gate C (a stat anomaly) needs each NHL team's power-play and penalty-kill rate against the league. The client's source is a hardcoded
"2026 playoffs" table. The relay's `/nhl-stats/*` allowed only `/shiftcharts` (a 403 `path not allowed`, measured 2026-11-30).

## PROBE BLOCK (run first; values measured 2026-11-30 DIRECT from a GitHub runner to the vendor, `field-tonight/outbox/gate-c-probe-latest.json`)
```
GET https://api.nhle.com/stats/rest/en/team/summary?limit=-1&cayenneExp=seasonId=20262027 and gameTypeId=2   -> 200, 101 ms, 32 rows, total 32
    row keys include teamFullName, teamId, seasonId, gamesPlayed, powerPlayPct (0.29213 for Vegas), penaltyKillPct, faceoffWinPct
GET .../team/powerplay and .../team/penaltykill  -> 200, 32 rows each (nothing summary lacks)
GET .../team/shotshares                           -> 500   (NOT added)
```
Premises tested, not assumed: (1) the vendor serves the path today; (2) the values are fractions; (3) the relay host (Cloudflare) can reach `api.nhle.com` at all: it already does for `/shiftcharts` (`docs/CC-CMD-2026-10-11-nhl-shift-charts-on-ice.md`). NOT tested before deploy: that the relay's own fetch of `/team/summary` succeeds (that is the done condition).

## Tasks
1. `src/index.js`: add `'/team/summary'` to `NHL_STATS_ALLOWED_PREFIXES`; cache `/team/*` for 1800 s (`NHL_STATS_TEAM_TTL`) instead of the shift-chart 30 s. No other path, no binding, no cron, no new route (so `route-provenance` is unchanged: 191 routes, 189 declared, measured before and after).
2. `scripts/live-route-probe.mjs`: a block that requires 32 rows AND `powerPlayPct`, `penaltyKillPct` as numbers in 0..1. Rule 90: pushed BEFORE the route change, so the first run against the live relay must FAIL (403), and only then does the change ship.
3. `CONTRACTS.md`: the producer shape, the fractions warning, what is not served.
4. Execute (not a carry-forward): dispatch `live-route-probe.yml` before the route change (expect the new block FAIL), push the route change, wait for `deploy.yml`, dispatch it again (expect PASS).
5. `outbox/cc-session-2026-11-30-nhl-team-summary-route.md` with the commit hashes, the two run ids and the probe output. LAST.

## DONE CONDITION (an artifact)
`outbox/live-route-probe-*.json` from a run AFTER the deploy contains `/nhl-stats/team/summary answers with 32 teams and PP% / PK% as fractions` with verdict `PASS`, `rows: 32`; and the run BEFORE the deploy contains the same name with verdict `FAIL` (status 403). "Deploy succeeded" is not a done condition.

## Not covered (so nobody reads it as a claim)
Possession (`shotshares`) has no source; the playoff split (`gameTypeId=3`) was not probed; the vendor's behaviour from Cloudflare under load; the consumer (field-tonight Gate C) is a separate change in a separate repository and is NOT part of this command.
