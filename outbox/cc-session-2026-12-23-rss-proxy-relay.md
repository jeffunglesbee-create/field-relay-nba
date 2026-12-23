# `/rss-proxy` threw on every request (relay, 2026-12-23)

Found while reading the runs after the step 2a push: the client's `Smoke Test + Live Verify` run 51235564126 failed (F02, F03, F04, F10) on the NFL news feed through `/rss-proxy`. The client commit in that push changed only `CONTRACTS.md`.

## Cause

The route passed `headers: corsHeaders` in all five of its responses, and nothing declares that name (0 declarations at `64b5351b6`, 2026-05-30, which added the route). Every request threw a `ReferenceError`; the Worker answered HTTP 500, `error code: 1101`, with no CORS header. Probed 2026-12-23 ~03:55 UTC against the deployed Worker: no `url`, `example.com`, an nba.com feed, an nfl.com feed and an mlb.com feed all answered 500/1101. The client asks the route only for a game with no note of its own (`fetchLeagueRSS`); the passing run of 2026-12-22 18:31 UTC never mentions it.

## Fix (`src/index.js`, the `/rss-proxy` block only)

1. `corsHeaders` to the global `CORS`.
2. The allowed-site test is now the site itself or a subdomain of it. `urlHost.endsWith('nfl.com')` also passed `notnfl.com`; that was unreachable while every request threw, and the first fix would have switched it on.
3. A `url` that does not parse answers 400 instead of throwing.

## Check

`scripts/check-rss-proxy.mjs`, new, registered in `deploy.yml` and `guards.yml`. It runs the whole Worker offline with a stubbed upstream. On the unfixed code 0 of 8 cases passed; on the fixed code 8 of 8; `--mutate` breaks the route four ways and each break turns the cases red (4 of 4).

## Integration state (Rule 65)

- Contract: `GET /rss-proxy?url=<feed>` passes the upstream status and body through with CORS. `CONTRACTS.md` does not name the route.
- Consumer: jubilant-bassoon `fetchLeagueRSS` (`src/legacy/field.js`), feeds for nba.com, nhl.com, mlb.com and nfl.com.
- **VERIFIED live, with a finding:** Deploy run 51250346358. The route answers with CORS; no `url` gives 400 and `notnfl.com` 403. The four feeds: mlb.com 200 with 25 items; nfl.com 404; nba.com 404; nhl.com 200 with a web page and no items. Client smoke run 51235564126, second attempt: 36 pass, 1 fail (from 4): F03, the nfl.com 404. Probe run 51324771461 (`rss-feed-probe.yml`, a GitHub runner, the relay's label and a browser's): nfl.com and nba.com answered 404 with either label, nhl.com redirected to `/errors/not-found`, the mlb.com control served 25 items. The three addresses no longer serve a feed; the sites are not refusing the relay in particular. Looked for a replacement: one web search per league turned up no official league-wide feed; ESPN's news list for nfl, nba and nhl answered with 25 articles each from the last 24 h (read from the sandbox, not from the Worker).

## Not explained

The same client run recorded `/v2/games?sport=conference&date=2026-12-22` as HTTP 502. The read returned 200 on both dates a few minutes later. The cause is not established.
