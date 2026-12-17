# Session 2026-12-17: hockey `venue.indoor` from ESPN's scoreboard roof flag (relay half)

Rule 67 session doc. Route CC-CMD: `docs/CC-CMD-2026-12-14-v2-gio-route.md`, section 12 (amendment of 2026-12-17). The change touches `src/gio-v1.js`, so a push to `main` deploys the Worker (`deploy.yml`, `src/**`). HEAD at the start and at the time of writing: `b985c2d` (local, nothing pushed).

## 1. Why

Owner, 2026-12-17, ending a semantics argument: "Temporary rinks are built for outdoor games, so they can both be played on ice and be outdoors." The relay served `indoor = (grass === false)` for hockey, a surface rule. Measured the same day (field-laboratory run 49945087546, `outbox/espn-summary-gio-fields-20261217T005032Z.{txt,json}`, committed by that workflow): ESPN's summary says `venue.grass false` for all three outdoor NHL games (2026-01-02 Winter Classic at loanDepot park, ESPN event `401802992`; 2026-02-01 Stadium Series at Raymond James Stadium, `401803224`; 2026-12-31 Winter Classic at Rice-Eccles Stadium, `401891812`, NHL game `2026020647`, 23:00Z). The old rule would serve `indoor: true` for an open-air stadium.

ESPN's SCOREBOARD venue block (keys `id, fullName, address, indoor`) carries a boolean `indoor`: loanDepot park true, Raymond James Stadium false, Rice-Eccles Stadium false, Canadian Tire Centre (arena control, event `401892926`) true. The summary's venue keys are `id, fullName, address, grass, images`, no roof key. The NHL's own documents carry no flag (`src/gio-nhl.js`).

## 2. What was built (local, uncommitted until the commit that carries this doc)

| file | change |
|---|---|
| `src/gio-v1.js` | `INDOOR_SURFACE_FAMILIES = ['basketball']`; new `INDOOR_ROOF_FAMILIES = ['hockey']`; new pure `extractScoreboardRoof(board, espnEventId)` and async `fetchEspnRoof({espnBase, path, date, espnEventId, live, fetchFn})` (URL `${espnBase}/sports/${path}/scoreboard?dates=YYYYMMDD`, `cf: {cacheEverything: true, cacheTtl: live ? 30 : 300}`, never throws; reasons `http_<status>`, `unreadable`, `event_absent`, `no_flag`, `bad_date`); `assembleGioV1` takes `roof = null`, serves hockey `indoor` only from a boolean `roof.indoor` (else null), and adds `provenance.sources.scoreboard` (`ok` / `unavailable`) only when `roof.asked`; the route starts the scoreboard read in parallel with the summary for a hockey game with an ESPN id, and under the ESPN-off switch answers `{asked: true, ok: false, reason: 'not_sent'}` without a fetch |
| `scripts/check-gio-v1.mjs` | G11/G12 rewritten (hockey grass no longer yields a value), new G13 (roof-flag rows) and G14 (`sources.scoreboard` presence), Y1/Y2 updated, route stub `scoreboardOf` (a decoy event first, carrying the opposite flag) and `askNhl` options (`board`: arena, outdoor, noflag, absent, refused, down, badjson; `espnOff`), R1 and R4 updated, new rows H1 to H8, mutations M142 to M150 added, M99, M102 and M103 re-anchored |
| `scripts/v2-gio-nhl-live-verify.mjs` | new read check `scoreboard_claim_follows_identity`; the indoor clause now reads `typeof indoor === 'boolean'` when `sources.scoreboard` is `ok` and `null` otherwise; the twin fixture carries `scoreboard: 'ok'`; five new self-test cases |
| `scripts/mutate-v2-gio-nhl-live-verify.mjs` | the read-check list extended; new clause mutations |
| `CONTRACTS.md` | the `venue.indoor` line and the "Not stated is not zero" paragraph amended; `sources.scoreboard` documented; the jubilant-bassoon copy must be synced (Rule 86) |
| `docs/CC-CMD-2026-12-14-v2-gio-route.md` | amendment under section 12 |

Value changes the client will see: an NHL game in an enclosed arena goes from `indoor` true (surface) to true (roof, when ESPN's scoreboard carries the flag), unchanged to the eye; an open-air NHL game goes from true to false; when the scoreboard read fails or the flag is absent `indoor` is null where it used to be a boolean. The client shows " · Indoor" only for `true`. No basketball, football or soccer value moves.

## 3. Verified here (2026-12-17, this container; every number from a command run in this session)

| claim | artifact |
|---|---|
| the rows pass | `node scripts/check-gio-v1.mjs`: **166 rows** (156 on a clean `git archive HEAD` export measured the same way), PASS |
| the rows can fail | `node scripts/check-gio-v1.mjs --mutate`: **150 of 150 caught** (141 of 141 on the clean export), exit 0, baseline green first, each anchor unique, applied and parsed, no leftover `.mutant-*` files |
| the NHL live verifier's self-test | `node scripts/v2-gio-nhl-live-verify.mjs --self-test`: PASS, 33 relay answers, each of the 12 read checks and both run checks has a case only it catches |
| the verifier's own mutations | `node scripts/mutate-v2-gio-nhl-live-verify.mjs`: **39 of 39 caught** |
| no BDL | `node scripts/check-no-bdl.mjs`: PASS, 0 hits |

Defects found in my own apparatus, each before it could ship (Rule 90):

- The first draft of `scoreboard_claim_follows_identity` passed vacuously on the 403 catch-all body (no `provenance` at all reads as "no scoreboard claim"). Fixed by requiring `isObj(g.provenance?.sources)` in the not-obtained branch; a self-test case now fails without it.
- The first `--mutate` run answered 136 of 150, with **14 `WRONG RED SET`**, none NOT CAUGHT: every mutant went red, and 14 older entries (M5, M17, M20, M21, M44, M52, M88, M89, M105, M106, M107, M108, M144, M146) had a declared red set that differed from the rows that actually fail, in rows (extra or missing) that the new and rewritten rows account for. Each differed set was checked against the rows' own text before the declared set was corrected to the observed one. The second run is 150 of 150.

## 4. NOT verified (Rule 100, Rule 91)

- **The deployed behaviour.** Nothing here reads the deployed Worker, and `/v2/gio` is not on the sandbox's relay probe allow-list. Unblocked when: the push deploys and `v2-gio-nhl-live-verify.yml` is dispatched on `main`. Verify: the committed `outbox/v2-gio-nhl-live-verify-latest.json` shows an arena NHL game with `venue.indoor === true` and `provenance.sources.scoreboard === "ok"`.
- **The 2026-12-31 game.** `GET /v2/gio?sport=nhl&date=2026-12-31&event=2026020647` can answer only once the NHL slate window (`scoreboard/now`, measured 2026-12-17 as 2026-12-13 to 2026-12-26) carries the date, about 2026-12-21, and only until a few days after the game. Deployed before then, the read is made once, on a runner, in that window. Must deploy before 2026-12-31 23:00Z.
- **Coverage of the roof flag.** `indoor` was read on 4 ESPN scoreboard events (an arena and loanDepot park true, Raymond James Stadium and Rice-Eccles Stadium false). It is not measured across every NHL arena, and not for other sports. A venue without the flag serves null, not false.
- **Basketball** is still on the surface rule; no outdoor basketball game has been read. Recorded, not decided.
- **ESPN's scoreboard date.** Each of the three outdoor games sat on the board of its NHL schedule date (Eastern). A game that crosses midnight Eastern is not covered by a measurement; the route reads the board for the slate's `date` and an absent event serves null (`event_absent`).

## 5. What this does not do

No binding, cron, route table or `wrangler.toml` change. No client file changes here; the laboratory's `gio-lib.mjs` and parity check, and the jubilant-bassoon `CONTRACTS.md` copy, are the next commits (ATOMIC-A: relay deploys first).
