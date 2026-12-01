# Session 2026-11-30: `/nhl-stats/team/summary` on the relay (owner approved)

**Commits (main):** `1810f71` (the probe, the contract, the command document; NO route change), `1161611` (the route change, `src/index.js`, 10 lines), this entry.

**Order, and why:** Rule 90. The new probe block went to `main` first and was run against the live relay while the route was still refused: it reported **FAIL, status 403, routeState refused** (run 46479705999, the same run's shift-chart route and the negative control both PASS, so the probe was not failing wholesale). Only then was the route change pushed.

**Change:** `NHL_STATS_ALLOWED_PREFIXES` gains `'/team/summary'`; `/team/*` is cached 1800 s (`NHL_STATS_TEAM_TTL`) instead of the shift-chart 30 s. No new route, binding, cron or Durable Object; `check-route-provenance.mjs` before and after: 191 routes, 189 with a declared source, PASS; `check-route-shadowing.mjs`: 0 suspicious groups; `node --check src/index.js` ok. `CONTRACTS.md` records the shape and that **the percentages are fractions**.

**Premises, tested not assumed (probe block of the command document):** the vendor serves the path (measured direct from a runner, 200, 32 rows); the values are fractions in 0..1 (measured; the probe block now requires it); the relay host reaches `api.nhle.com` (it already did for shift charts; and now for this path: below).

**Verified AFTER the deploy** (deploy.yml run for `1161611`: completed success; `live-route-probe.yml` run 46487562897): `/nhl-stats/team/summary` PASS, status 200, 32 rows, `X-NhlStats-State: vendor`, seasonId 20262027, `powerPlayPct 0.242424`, `penaltyKillPct 0.756411`, `faceoffWinPct 0.491696` (Washington Capitals); the shift-chart route (699 rows) and the negative control (403 in the route's own words) still PASS.

**Not done / not covered:** possession (`/team/shotshares` answers 500 at the vendor; NOT added); the playoff split (`gameTypeId=3`); the cache behaviour under load; the consumer (field-tonight's Scout Gate C) is a separate change in a separate repository. `/team/powerplay` and `/team/penaltykill` were deliberately not added (they add nothing `/team/summary` lacks).
