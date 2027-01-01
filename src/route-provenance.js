// GENERATED FILE — do not edit by hand.
// Regenerate: node scripts/build-route-provenance.mjs
// Gate:       node scripts/check-route-provenance.mjs  (blocking in deploy.yml)
//
// Where each route's data comes from, read out of the handler that answers it.
// The response wrapper in src/index.js stamps X-FIELD-Source from this, so all
// 202 routes describe themselves without 202 hand edits.
//
// `k` is the kind of surface, `s` the declared upstreams and storage bindings.
// s: null means the route answers without reading anything -- a trigger that
// returns an acknowledgement, or a pure computation. That is a real answer, not
// a gap, and the gate checks it stays true.

export const ROUTE_PROVENANCE_GENERATED_AT = "2027-01-01T23:54:53.219Z";
export const ROUTE_PROVENANCE = {
  "/admin/archive/backfill-went-to-ot": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/admin/bsd-game-join": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/admin/wc/bsd-backfill": { k: "trigger", s: "d1:WC2026_DB + sports.bzzoiro.com" },
  "/ambient/": { k: "durable-object", s: "do:AMBIENT_DO", p: 1 },
  "/analytics/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/analytics/circadian-late/recompute": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/analytics/degraded": { k: "store", s: "d1:ARCHIVE_DB" },
  "/analytics/jinx/recompute": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/analytics/morning-report/recompute": { k: "trigger", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/analytics/newspaper/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/analytics/night-stars/recompute": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/analytics/record-streak/recompute": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/analytics/run": { k: "store", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/analytics/status": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/archive/": { k: "upstream", s: "api.the-odds-api.com + d1:ARCHIVE_DB + field-claude-proxy.jeffunglesbee.workers.dev + kv:FIELD_JOURNALISM", p: 1 },
  "/archive/backfill": { k: "trigger", s: "d1:ARCHIVE_DB + field-claude-proxy.jeffunglesbee.workers.dev" },
  "/archive/backfill-enrich": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/archive/bracket-replay": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/bracket-snapshot": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/brief": { k: "upstream", s: "d1:ARCHIVE_DB + field-claude-proxy.jeffunglesbee.workers.dev" },
  "/archive/date/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/archive/debrief-backfill": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/archive/drama": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/drama-by-id": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/drama-missing": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/drama/leaderboard": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/drama/percentile": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/game": { k: "upstream", s: "api.the-odds-api.com + d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/archive/last-meeting": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/odds-backfill": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/archive/query": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/score-by-id": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/score-missing": { k: "store", s: "d1:ARCHIVE_DB" },
  "/archive/series/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/archive/sport/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/archive/tagged/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/atp": { k: "proxy", s: "app.atptour.com + www.atptour.com", p: 1 },
  "/audio/tts": { k: "computed", s: "ai:AI" },
  "/backfill/brief-scores": { k: "trigger", s: "d1:ARCHIVE_DB + field-claude-proxy.jeffunglesbee.workers.dev" },
  "/backfill/game-briefs": { k: "trigger", s: "d1:ARCHIVE_DB + field-claude-proxy.jeffunglesbee.workers.dev" },
  "/briefs/spot-check": { k: "store", s: "d1:ARCHIVE_DB" },
  "/bsd/": { k: "upstream", s: "r2:FIELD_DATA + sports.bzzoiro.com", p: 1 },
  "/bsd/contract": { k: "computed", s: "r2:FIELD_DATA + sports.bzzoiro.com (inherited from the enclosing block)" },
  "/bsd/coverage": { k: "upstream", s: "sports.bzzoiro.com" },
  "/bsd/events/by-date": { k: "upstream", s: "sports.bzzoiro.com" },
  "/bsd/events/live": { k: "upstream", s: "sports.bzzoiro.com" },
  "/bsd/events/season": { k: "upstream", s: "sports.bzzoiro.com" },
  "/bsd/r2/list": { k: "store", s: "r2:FIELD_DATA" },
  "/bsd/r2/read": { k: "store", s: "r2:FIELD_DATA" },
  "/bsd/tennis/draw": { k: "upstream", s: "sports.bzzoiro.com" },
  "/bsd/tennis/matches/by-date": { k: "upstream", s: "sports.bzzoiro.com" },
  "/bsd/tennis/matches/live": { k: "upstream", s: "sports.bzzoiro.com" },
  "/bsd/tennis/tournaments": { k: "upstream", s: "sports.bzzoiro.com" },
  "/budget/odds": { k: "store", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/bundesliga-bapi/broadcasts": { k: "proxy", s: "wapp.bapi.bundesliga.com" },
  "/bundesliga-bapi/resolve-dayid": { k: "upstream", s: "d1:ARCHIVE_DB + www.bundesliga.com" },
  "/cfl/": { k: "upstream", s: "cflscoreboard.cfl.ca + echo.pims.cfl.ca + www.cfl.ca", p: 1 },
  "/cfl/fixtures": { k: "upstream", s: "cflscoreboard.cfl.ca" },
  "/cfl/odds-probs": { k: "upstream", s: "api.the-odds-api.com + d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/cfl/rosters": { k: "upstream", s: "cflscoreboard.cfl.ca" },
  "/cfl/scoreboard/rounds": { k: "upstream", s: "cflscoreboard.cfl.ca" },
  "/cfl/scoreboard/squads": { k: "upstream", s: "cflscoreboard.cfl.ca" },
  "/cfl/standings": { k: "upstream", s: "cflscoreboard.cfl.ca" },
  "/cfl/stats/players": { k: "upstream", s: "cflscoreboard.cfl.ca" },
  "/cfl/stats/teams": { k: "upstream", s: "cflscoreboard.cfl.ca" },
  "/cfl/teams": { k: "upstream", s: "cflscoreboard.cfl.ca" },
  "/changelog/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/circadian/": { k: "store", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM", p: 1 },
  "/context/": { k: "store", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM", p: 1 },
  "/context/date/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/context/game/": { k: "store", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM", p: 1 },
  "/d1/execute": { k: "store", s: "d1:ARCHIVE_DB" },
  "/debug/gemini-model-test": { k: "trigger", s: "field-claude-proxy.jeffunglesbee.workers.dev" },
  "/debug/last-archive-error": { k: "trigger", s: "kv:FIELD_JOURNALISM" },
  "/debug/odds-budget-latency": { k: "trigger", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/debug/odds-fallback-key": { k: "trigger", s: "api.the-odds-api.com" },
  "/debug/recent-requests": { k: "trigger", s: "kv:MCP_OAUTH" },
  "/deploy/verify": { k: "upstream", s: "api.github.com" },
  "/dropbox/upload": { k: "upstream", s: "content.dropboxapi.com + jubilant-bassoon.jeffunglesbee.workers.dev" },
  "/espn-gambit": { k: "proxy", s: "gambit-api-partner.fantasy.espn.com", p: 1 },
  "/espn-standings": { k: "proxy", s: "site.api.espn.com", p: 1 },
  "/espn-summary": { k: "proxy", s: "site.api.espn.com", p: 1 },
  "/fantasy/ownership": { k: "upstream", s: "lm-api-reads.fantasy.espn.com" },
  "/fd": { k: "proxy", s: "api.football-data.org", p: 1 },
  "/field/data/today": { k: "proxy", s: "raw.githubusercontent.com" },
  "/fifa-rankings/": { k: "upstream", s: "api.parse.bot + kv:FIELD_JOURNALISM", p: 1 },
  "/fpl": { k: "proxy", s: "fantasy.premierleague.com", p: 1 },
  "/freshness/": { k: "store", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM", p: 1 },
  "/health": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/health/sources": { k: "computed", s: "undeclared (computed; reads via a dispatch table, not statically followable)" },
  "/identity/mismatches": { k: "upstream", s: "api.the-odds-api.com + d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/identity/substitution-census": { k: "store", s: "d1:ARCHIVE_DB" },
  "/integrity/briefs": { k: "store", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/integrity/game-briefs": { k: "store", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/integrity/games": { k: "upstream", s: "d1:ARCHIVE_DB + site.api.espn.com" },
  "/journalism/brief": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/journalism/brief/history": { k: "store", s: "d1:ARCHIVE_DB" },
  "/journalism/context-probe": { k: "upstream", s: "d1:ARCHIVE_DB + r2:FIELD_DATA + site.api.espn.com" },
  "/journalism/enqueue": { k: "store", s: "kv:FIELD_JOURNALISM + kv:JOURNALISM_QUEUE" },
  "/journalism/game-complete": { k: "upstream", s: "d1:ARCHIVE_DB + kv:FIELD_JOURNALISM + kv:JOURNALISM_QUEUE + site.api.espn.com" },
  "/journalism/game-lines": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/journalism/game/": { k: "store", s: "kv:FIELD_JOURNALISM", p: 1 },
  "/journalism/generate": { k: "upstream", s: "field-claude-proxy.jeffunglesbee.workers.dev + kv:FIELD_JOURNALISM" },
  "/journalism/result/": { k: "store", s: "kv:FIELD_JOURNALISM", p: 1 },
  "/journalism/run": { k: "upstream", s: "cflscoreboard.cfl.ca + d1:ARCHIVE_DB + d1:WC2026_DB + do:AMBIENT_DO + do:BRACKET_DO + do:GAME_DO + do:USER_DO + field-claude-proxy.jeffunglesbee.workers.dev + kv:FIELD_JOURNALISM + kv:JOURNALISM_QUEUE + kv:MCP_OAUTH + kv:PUSH_SUBS + r2:FIELD_DATA + site.api.espn.com" },
  "/journalism/tonight": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/jq/retry-telemetry": { k: "store", s: "d1:ARCHIVE_DB" },
  "/kali/": { k: "proxy", s: "kaliaflstats.com", p: 1 },
  "/laliga-apim/clasificacion": { k: "proxy", s: "apim.laliga.com + www.laliga.com" },
  "/live-wp/": { k: "durable-object", s: "do:AMBIENT_DO", p: 1 },
  "/live/ambient": { k: "durable-object", s: "do:AMBIENT_DO" },
  "/mcp": { k: "store", s: "api.github.com + cdn.nba.com + d1:ARCHIVE_DB + kv:MCP_OAUTH + site.api.espn.com" },
  "/mlb-savant-update": { k: "store", s: "r2:FIELD_DATA" },
  "/mlb-stats": { k: "proxy", s: "r2:FIELD_DATA + raw.githubusercontent.com + statsapi.mlb.com", p: 1 },
  "/mlb-umpire-scrape": { k: "trigger", s: "baseballsavant.mlb.com" },
  "/mls/stats": { k: "proxy", s: "stats-api.mlssoccer.com", p: 1 },
  "/mls/stats/team-metrics": { k: "upstream", s: "stats-api.mlssoccer.com" },
  "/nba-clutch-update": { k: "store", s: "r2:FIELD_DATA" },
  "/nba-clutch/": { k: "proxy", s: "r2:FIELD_DATA + raw.githubusercontent.com", p: 1 },
  "/nba-stats": { k: "proxy", s: "stats.nba.com", p: 1 },
  "/nba/cdn/shots": { k: "store", s: "r2:FIELD_DATA" },
  "/nba/live/shots": { k: "proxy", s: "site.api.espn.com" },
  "/nfl-r2-update": { k: "store", s: "r2:FIELD_DATA" },
  "/nfl/epa/plays": { k: "proxy", s: "raw.githubusercontent.com + site.api.espn.com" },
  "/nfl/live/plays": { k: "proxy", s: "site.api.espn.com" },
  "/nfl/projections": { k: "proxy", s: "r2:FIELD_DATA + raw.githubusercontent.com + site.api.espn.com" },
  "/nfl/scenarios": { k: "proxy", s: "r2:FIELD_DATA + raw.githubusercontent.com + site.api.espn.com" },
  "/nflverse/": { k: "proxy", s: "r2:FIELD_DATA + raw.githubusercontent.com", p: 1 },
  "/nhl-gsax/": { k: "store", s: "r2:FIELD_DATA", p: 1 },
  "/nhl-series/": { k: "store", s: "r2:FIELD_DATA", p: 1 },
  "/nhl/": { k: "proxy", s: "api-web.nhle.com", p: 1 },
  "/odds": { k: "proxy", s: "api.the-odds-api.com + d1:ARCHIVE_DB + kv:FIELD_JOURNALISM", p: 1 },
  "/odds-story/preview": { k: "store", s: "d1:ARCHIVE_DB" },
  "/odds/history/": { k: "store", s: "d1:ARCHIVE_DB", p: 1 },
  "/pin/game/": { k: "durable-object", s: "do:GAME_DO", p: 1 },
  "/pl/": { k: "proxy", s: "footballapi.pulselive.com", p: 1 },
  "/provenance/kv": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/push/game-final": { k: "store", s: "kv:PUSH_SUBS" },
  "/push/subscribe": { k: "store", s: "kv:PUSH_SUBS" },
  "/push/unsubscribe": { k: "store", s: "kv:PUSH_SUBS" },
  "/quality/backfill-scores": { k: "trigger", s: "d1:ARCHIVE_DB" },
  "/quality/figure-window": { k: "store", s: "d1:ARCHIVE_DB" },
  "/quality/live-checks": { k: "store", s: "d1:ARCHIVE_DB" },
  "/quality/player-rows": { k: "store", s: "d1:ARCHIVE_DB + r2:FIELD_DATA" },
  "/quality/prompt-records": { k: "store", s: "d1:ARCHIVE_DB" },
  "/quality/report": { k: "store", s: "d1:ARCHIVE_DB" },
  "/repo/archive": { k: "upstream", s: "api.github.com" },
  "/rss-proxy": { k: "computed", s: "caller-supplied (computed; fetches the URL given in the request)" },
  "/savant/sync": { k: "store", s: "d1:ARCHIVE_DB" },
  "/schedule/ai-fallback": { k: "upstream", s: "field-claude-proxy.jeffunglesbee.workers.dev + kv:FIELD_JOURNALISM" },
  "/session/record": { k: "store", s: "d1:ARCHIVE_DB" },
  "/signal/crunch/": { k: "durable-object", s: "do:GAME_DO", p: 1 },
  "/soccer-fbref/": { k: "proxy", s: "r2:FIELD_DATA + raw.githubusercontent.com", p: 1 },
  "/soccer/fbref/fetch": { k: "upstream", s: "fbref.com + r2:FIELD_DATA" },
  "/soccer/season-form": { k: "upstream", s: "stats-api.mlssoccer.com" },
  "/soccer/sub-impact": { k: "upstream", s: "d1:ARCHIVE_DB + site.api.espn.com" },
  "/soccer/xg": { k: "upstream", s: "d1:ARCHIVE_DB + site.api.espn.com" },
  "/sportradar-ufl": { k: "proxy", s: "api.sportradar.com", p: 1 },
  "/squiggle": { k: "proxy", s: "api.squiggle.com.au", p: 1 },
  "/stat/": { k: "upstream", s: "stat-job-watcher.jeffunglesbee.workers.dev", p: 1 },
  "/test/combined-generate-judge": { k: "upstream", s: "field-claude-proxy.jeffunglesbee.workers.dev" },
  "/test/drama-score-cost": { k: "upstream", s: "aflapi.afl.com.au + api-web.nhle.com + d1:ARCHIVE_DB + d1:WC2026_DB + do:BRACKET_DO + do:GAME_DO + espn-primary-forced-failure.invalid + kv:FIELD_JOURNALISM + kv:JOURNALISM_QUEUE + r2:FIELD_DATA + site.api.espn.com + sports.bzzoiro.com" },
  "/test/gemini-judge": { k: "upstream", s: "field-claude-proxy.jeffunglesbee.workers.dev" },
  "/test/prefilter": { k: "computed", s: null },
  "/test/workers-ai-judge": { k: "computed", s: null },
  "/uefa/schedule/": { k: "store", s: "r2:FIELD_DATA", p: 1 },
  "/unpin/game/": { k: "durable-object", s: "do:GAME_DO", p: 1 },
  "/user/": { k: "durable-object", s: "do:USER_DO", p: 1 },
  "/user/event": { k: "computed", s: "do:USER_DO (inherited from the enclosing block)" },
  "/v2/": { k: "upstream", s: "aflapi.afl.com.au + api-web.nhle.com + api.collegebasketballdata.com + api.collegefootballdata.com + api.squiggle.com.au + api.the-odds-api.com + d1:ARCHIVE_DB + d1:WC2026_DB + do:BRACKET_DO + do:GAME_DO + espn-primary-forced-failure.invalid + kaliaflstats.com + kv:FIELD_JOURNALISM + kv:JOURNALISM_QUEUE + r2:FIELD_DATA + site.api.espn.com + sports.bzzoiro.com", p: 1 },
  "/v2/games": { k: "upstream", s: "aflapi.afl.com.au + api-web.nhle.com + api.collegebasketballdata.com + api.collegefootballdata.com + api.squiggle.com.au + api.the-odds-api.com + d1:ARCHIVE_DB + d1:WC2026_DB + do:BRACKET_DO + do:GAME_DO + espn-primary-forced-failure.invalid + kaliaflstats.com + kv:FIELD_JOURNALISM + kv:JOURNALISM_QUEUE + r2:FIELD_DATA + site.api.espn.com + sports.bzzoiro.com" },
  "/v2/gio": { k: "upstream", s: "aflapi.afl.com.au + api-web.nhle.com + d1:ARCHIVE_DB + d1:WC2026_DB + do:BRACKET_DO + do:GAME_DO + espn-primary-forced-failure.invalid + kv:FIELD_JOURNALISM + kv:JOURNALISM_QUEUE + r2:FIELD_DATA + site.api.espn.com + sports.bzzoiro.com" },
  "/v2/gio/journalism": { k: "store", s: "d1:ARCHIVE_DB + r2:FIELD_DATA" },
  "/v2/gio/player": { k: "store", s: "d1:ARCHIVE_DB + r2:FIELD_DATA" },
  "/v2/golf/competitor-stats": { k: "store", s: "d1:ARCHIVE_DB" },
  "/v2/golf/enriched": { k: "upstream", s: "kv:FIELD_JOURNALISM + site.api.espn.com" },
  "/v2/golf/eventlog": { k: "store", s: "d1:ARCHIVE_DB" },
  "/v2/golf/player-stats": { k: "upstream", s: "kv:FIELD_JOURNALISM + site.api.espn.com" },
  "/wc-context-patch": { k: "store", s: "r2:FIELD_DATA" },
  "/wc/": { k: "store", s: "d1:WC2026_DB", p: 1 },
  "/wc/admin/seed": { k: "store", s: "d1:WC2026_DB" },
  "/wc/bracket": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/wc/bracket/live": { k: "durable-object", s: "do:BRACKET_DO" },
  "/wc/bracket/refresh": { k: "trigger", s: "do:BRACKET_DO" },
  "/wc/bracket/state": { k: "durable-object", s: "do:BRACKET_DO" },
  "/wc/brief/tournament": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/wc/elimination-traps": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/wc/match-wp": { k: "computed", s: "d1:WC2026_DB (inherited from the enclosing block)" },
  "/wc/matchup/cache": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/wc/movers": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/wc/odds-probs": { k: "upstream", s: "api.the-odds-api.com + d1:ARCHIVE_DB + kv:FIELD_JOURNALISM" },
  "/wc/projections": { k: "upstream", s: "field-claude-proxy.jeffunglesbee.workers.dev + kv:FIELD_JOURNALISM" },
  "/wc/projections/refresh": { k: "trigger", s: "field-claude-proxy.jeffunglesbee.workers.dev + kv:FIELD_JOURNALISM" },
  "/wc/results": { k: "store", s: "d1:WC2026_DB" },
  "/wc/standings": { k: "store", s: "d1:WC2026_DB" },
  "/wc/third-place": { k: "store", s: "d1:WC2026_DB" },
  "/wc/traps": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/wc/wp/verify": { k: "upstream", s: "api.the-odds-api.com" },
  "/web-fetch": { k: "upstream", s: "cloudflare-dns.com + kv:FIELD_JOURNALISM" },
  "/wiki/trending": { k: "upstream", s: "kv:FIELD_JOURNALISM + wikimedia.org" },
  "/wnba/slate": { k: "store", s: "kv:FIELD_JOURNALISM" },
  "/ws/game/": { k: "durable-object", s: "do:GAME_DO", p: 1 },
};

// Exact match first, then the longest matching prefix, so /wc/odds-probs beats
// /wc/ and a route added under an existing prefix inherits rather than falls
// through to nothing.
//
// `p: 1` marks an entry the router matches with startsWith. The first version
// inferred that from a trailing slash instead, and 13 of the 50 prefix routes
// do not have one -- /fd, /fpl, /nba-stats, /odds and nine more. Every real
// request under them stamped "unmapped" in production while the census counted
// them as mapped, which is the worst of both: a gap that reports as covered.
// Caught by the runtime probe, not by any static check, because /odds is in the
// manifest and /odds/v4/sports is what a client actually asks for.
//
// `t: 1` marks an entry whose sources are a PARTIAL READ. The scanner walks
// forward at most 1500 lines looking for brace balance; when a handler block is
// longer than that the scan gives up, and `s` describes only what fitted inside
// the window. 0 of 202 entries are in that state.
//
// It is not cosmetic. /archive/'s window ended nine lines past the /cfl/ routes,
// so the entry claimed echo.pims.cfl.ca and www.cfl.ca — hosts /archive/* never
// fetches. Adding ~40 unrelated lines to src/index.js pushed those routes out of
// the window and the hosts silently vanished from the manifest. NEITHER value
// was a fact about /archive/; both were artifacts of where an arbitrary boundary
// landed, and the churn read as a real provenance change in review.
//
// Raising the window would change WHICH entries are wrong without making any of
// them say so, which is why the flag came first.
export function provenanceFor(pathname) {
  const exact = ROUTE_PROVENANCE[pathname];
  if (exact) return exact;
  let best = null, bestLen = -1;
  for (const p in ROUTE_PROVENANCE) {
    const e = ROUTE_PROVENANCE[p];
    if (!e.p && !p.endsWith('/')) continue;
    if (pathname.startsWith(p) && p.length > bestLen) { best = e; bestLen = p.length; }
  }
  return best;
}
