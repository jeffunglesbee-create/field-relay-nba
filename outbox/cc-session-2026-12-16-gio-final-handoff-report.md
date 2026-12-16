# Final handoff report: GIO source resilience and sport-independent game identity (2026-12-15 to 2026-12-16)

The report the handoff "Claude Code Handoff — GIO Source Resilience and Sport-Independent Game Identity" asks for in its section 13, in its 12 items. Written 2026-12-16 after the owner's five answers ("1. Run the probe, 2. Keep for basketball and hockey. 3. Keep both while the parity runs. 4. Should be captured tonight. 5. Write final handoff report.").

**Labels** (the handoff's five): **existing** (there before this work), **implemented** (in committed source), **tested** (a local or CI check ran it, with the check named), **live-verified** (a runner read the deployed Worker, with the run named), **deployed** (the Worker or page serving it, with the run named). A claim without a label is not made. Sources of each number are the phase session docs named in item 3; nothing here was written from memory.

**One state to read first.** The `venue.indoor` rule (owner decision 2, 2026-12-16) is implemented and tested and is **committed locally in the relay (`13cf29f`, `3e88f11`) and the client (`d420f17`), not pushed, not deployed, not live-verified**; the laboratory half is built and gated, not committed. Everything else in this report is pushed.

## 1. Files inspected (existing)

Read before building, each phase's list is in its session doc's evidence section: the relay's `/v2/gio` route (`src/gio-v1.js`) and its `V2_LEAGUES` table and `/v2/games` handler in `src/index.js`; the NHL's own documents (`api-web.nhle.com` gamecenter landing and right-rail); ESPN's summary; the archive (`ARCHIVE_DB`, D1) rows and their `bsd_event_id`; `src/bsd-game-join.js`; BSD's `events/{id}/`, `venues/{id}/` and `events/{id}/lineups/`; the laboratory's `gio-lib.mjs`, `check-gio-live.mjs` and the breadth-sweep and recon probes; the client's `prototype.html` Story Portal; `CONTRACTS.md` in both repositories. Phase 1's seven reconnaissance answers: `outbox/cc-session-2026-12-15-gio-source-resilience-findings.md` section 1.

## 2. Existing capabilities reused (existing)

`GET /v2/gio` with the slate, archive and ESPN-summary legs and `briefType` (built earlier in this thread); the archive's stored `bsd_event_id` written by `src/bsd-game-join.js` (read off the row, not re-joined, because the name join lost 3 of 25); the NHL landing fetch's URL, headers and cache options in `handleV2Games`; the relay's edge-cache pattern (`cacheEverything`, 300 s); the `mcpBearerMatches` admin bearer; `check-gio-v1.mjs` and its `--mutate` harness; the lab's parity and breadth-sweep tooling; the probe-commit script `probe-commit-retry.sh`.

## 3. Files changed (implemented)

| repo | new | changed |
|---|---|---|
| field-relay-nba | `src/gio-identity.js` (67 lines), `src/gio-nhl.js` (125), `src/gio-bsd.js` (107); verifiers `scripts/v2-gio-nhl-live-verify.mjs`, `v2-gio-soccer-live-verify.mjs` and their mutation scripts; workflows `v2-gio-nhl-live-verify.yml`, `v2-gio-soccer-live-verify.yml`, `bsd-unavailable-values-probe.yml`; `scripts/bsd-unavailable-values-probe.mjs` and its mutation script | `src/gio-v1.js` (443 lines now), one line of `src/index.js` in Phase 3 and one argument on the existing `/v2/gio` call in Phase 5, `scripts/check-gio-v1.mjs`, `nhl-gio-fixture-capture.yml` (a scheduled in-season capture), `CONTRACTS.md`, `HANDOFF.md`, the route CC-CMD |
| field-laboratory | `scripts/check-gio-parity.mjs`, `docs` and `outbox` records | `scripts/gio-lib.mjs` (the assembler at the relay's level, the 14 BSD keys, the indoor families), `scripts/mutation-check.mjs`, `scripts/probe-espn-summary-gio-fields.mjs` |
| jubilant-bassoon | none | `CONTRACTS.md` only (byte-identical copy, Rule 86); no client code changed |

Per-phase commits: relay `62b3c22` (Phase 2), `f6e8cea` (Phase 3), `0c942bf` `5ffdabf` `e929fda` (Phase 5), `b3f6aa1` (the probe), `13cf29f` (indoor, local); lab `c034c9ec` (Phase 4), `1ba29175` (Phase 4b); client `8634d5f` `03d0108` `3fff50f` `d420f17` (the last local). Session docs: `outbox/cc-session-2026-12-15-gio-source-resilience-{findings,phase2,phase3}.md`, `cc-session-2026-12-16-gio-espn-off-switch.md`, `...-bsd-unavailable-values-probe.md`, `...-gio-indoor-families.md`; lab `cc-session-2026-12-16-gio-phase4-lab-mirror.md`, `...-phase4b-bsd-keys.md`, `...-gio-indoor-families-lab.md`.

## 4. Identity contract before and after (implemented, tested, live-verified for NHL and soccer, deployed)

- **Before:** `espnEventId` came from the slate. The NHL slate carries the NHL's own game id and no ESPN id (0 of 33 games), so an NHL GIO was slate-only: no archive row, no brief, `summary: unavailable`.
- **After:** `id` is the canonical game id; `identity.espn` says how the ESPN id was got (`slate | archive_twin | none | ambiguous | start_mismatch | lookup_failed | not_attempted`), `identity.bsd` how the BSD id was got (`archive_stored | none | lookup_failed | not_attempted | not_applicable`), `identity.providerIds` is crosswalk metadata (`espn`, `nhle`, `bsd`), not the identity. `event=` accepts an ESPN id, a slate id, `nhl:<id>` or the bare NHL id. The NHL twin is found at read time by (date, full name ends with the row's nickname, both teams): 33 of 33 NHL games joined to exactly one row, 0 ambiguous, start time agrees 33 of 33, the twin's ESPN id equals ESPN's own scoreboard for 33 of 33 (lab run 49606644663, Phase 1). Tested by `check-gio-v1.mjs` (139 rows now); live: item 8.

## 5. NHL and BSD source-field mapping (implemented, tested, live-verified)

| GIO field | NHL (`src/gio-nhl.js`, `nhl_native`) | BSD (`src/gio-bsd.js`, `bsd`) |
|---|---|---|
| `venue.name` | the slate's own (ranks above the landing) | `venues/{venue_id}/` `name`, only when ESPN, the slate and the archive row left it empty |
| `venue.city` | landing `venueLocation.default` | `venues/{venue_id}/` `city`, same condition |
| `venue.state`, `venue.indoor` | none | none (no state, no surface or roof flag) |
| `broadcast.streams` | `tvBroadcasts`, US entries only, `type` null (`groups.broadcast.territory: US`) | none read |
| `leaders`, `competitors.*.linescores` | the three stars of a final game; one number per period | none read |
| `context.seasonSeriesSummary` | the NHL's season series, worded like ESPN's | none |
| `market`, `injuriesCount` | none (`not_attempted` when no ESPN id) | none: `unavailable_players` was probed (item 12), not served |
| kickoff and id check | landing start | `events/{id}/` `id` must equal the id asked and `event_date` must be within `BSD_KICKOFF_REFUSE_MINUTES` (180) of the game's start, else `groups.venue.bsd` says why and nothing is used |

Precedence: ESPN's summary wins where it has the value; the NHL's or BSD's wins where ESPN has none; a source that lacks a value never replaces one that has it; where two sources name the venue differently ESPN's is served and `groups.venue.conflict` holds both.

## 6. GIO schema and provenance changes (implemented, tested, deployed; `CONTRACTS.md` GIO section)

Added: the `identity` block; `provenance.groups` (nine groups: identity, venue, broadcast, linescores, leaders, market, injuries, series, brief; each `state` is `ok | unavailable | not_applicable | not_attempted` with a named `source`, plus `citySource`, `conflict`, `territory`, and `bsd` reason where they apply); `provenance.sources.nhl` and `.bsd` (present only when that source was asked); null-not-zero for `injuriesCount` and `venue.indoor`; the request-side `_espn=off` switch (admin bearer, `no-store`, header `X-FIELD-Espn-Switch: off`, no body marker). **Owner decision 2 (implemented, tested, NOT pushed):** `venue.indoor` is served for basketball and hockey only, null for every other sport; 4 of 31 keys serve it (nba, wnba, cbb, nhl).

## 7. Test counts and mutation results (tested)

| check | now | earlier counts | note |
|---|---|---|---|
| relay `check-gio-v1.mjs` rows | **139** | 99 (Phase 2), 128 (Phase 3), 136 (Phase 5) | PASS |
| relay `check-gio-v1.mjs --mutate` | **108 of 108 caught** | 54, 83, 98 | each mutation's red set declared and asserted exactly; anchors unique and applied |
| soccer live verifier | self-test PASS; **85 of 85** mutations caught | 52 | Phase 5 |
| NHL live verifier | 28 answers, 32 of 32 mutations caught | | Phase 2 |
| BSD `unavailable_players` probe | self-test **28 of 28**; **42 of 42** mutations caught | | first run 41, one survivor closed by a row |
| lab `check-gio-parity.mjs` | **155 of 155 cases**, 40 of 40 floors, `identity.bsd` 248 of 248, `venue.indoor` family 62 of 62 | 150 of 150, 36 floors, 32 mutations (Phase 4) | local, against the relay's working tree |
| lab parity `--mutate` | **55 of 55** (42 lab, 13 relay copy) | 43 of 43 | one survivor closed by cases |
| lab `gio-lib.mjs` self-test | 28 scenarios PASS | | |
| lab confidence gate | `c034c9ec` and `1ba29175`: `total 100`, 530 of 530 (`verify-full.yml` runs 49790894505, 49803948461) | | the indoor change: 15 rows PASS locally, the mutation row (20 points) not finished in the sandbox, to be run by `verify-full.yml` after the push |

## 8. Live NHL verification (live-verified, one reading)

`v2-gio-nhl-live-verify.yml` run 49648588284 on the deployed relay, `ok: true`, artifact `outbox/v2-gio-nhl-live-verify-latest.json`. Coverage: 2 slates read, 19 games on them, 2 GIOs. `nhl:2026020551` (not started, no archive row): `identity.espn: none`, `espnEventId: null`, venue `TD Garden` / `Boston`, broadcast and series from `nhl_native`, `market` and `injuries` `not_attempted`, `market: null`, `injuriesCount: null`, no zero served. `nhl:2026020536`: `identity.espn: archive_twin`, ESPN id `401892931`, summary ok. **Not covered:** a game in play (the shape awaits `nhl-gio-fixture-capture.yml --when-live`, scheduled `15 1,3 * 10-12,1-6 *`; the owner's answer 4: it should be captured tonight; check 21 stays staged until it lands), an NHL read with ESPN switched off, the playoffs path.

## 9. Live soccer verification (live-verified)

`v2-gio-soccer-live-verify.yml`: run 49683003176 (normal path, `ok: true`, 14 of 14, 3 of 3 stored BSD ids read `archive_stored`; BSD correctly not asked because ESPN answered), then run 49835415867 after the Phase 5 switch, `ok: true`, **38 of 38 checks**, artifact `outbox/v2-gio-soccer-live-verify-latest.json`: one switched read of `espn:401879205` returned "The MKM Stadium, Hull" with the city from BSD and `summary: unavailable`; 3 of 3 refused switch requests (no bearer, wrong bearer, bad value) correct. **Not covered:** the other 13 BSD-covered keys read live, a BSD answer that is not ok, the real edge cache holding a BSD answer for 300 s, an NHL switched read. The lab's `fetchAndAssembleGio` read 13 of 13 BSD-covered games identical to the relay's on `identity.bsd` (Phase 4b).

## 10. Deployment run and deployed verification (deployed)

`deploy.yml` runs: Phase 2 `49639168074` (success 2026-12-15 21:10Z, after two earlier stops on my own gates, fixed by `9c0163e` and `db0eb44`); Phase 3 `49677341598` (2026-12-16 00:22Z); Phase 5 `49824960714` (2026-12-16 15:38Z). The probe changed no `src/` file and deployed nothing. `venue.indoor` and the client `CONTRACTS.md` copy were **not** deployed when this was written; update 2026-12-16 ~19:15Z: the relay half IS deployed (run 49864500628, `89bb0b5`, success) and was read live (gap 1 below); the client copy is still not pushed. Repo guards run 49858056013 on the probe's push (`b3f6aa1`) was still in progress when this was written (earlier guard runs took 40 to 47 minutes); its two sibling runs, Workflow YAML Gate 49858055941 and FIELD Outbox to Drive 49858055974, are success.

## 11. API-cost and caching impact (tested by reading the source, measured only where stated)

Pull-only: nothing scheduled by the route, no cron changed, no binding, Durable Object or secret added (`BSD_API_TOKEN` already existed). NHL game: 2 upstream calls (landing, right-rail), `cacheEverything`, 300 s (30 s while live), 8 s timeout; one ESPN summary only when an ESPN id exists; one D1 read of the date's NHL rows when the slate game has no ESPN id. Soccer: zero BSD calls when ESPN's summary supplies the venue; otherwise two (event, venue) per game per 300 s through the edge cache. The switched read is `no-store`. BSD sends no rate-limit headers; its documented ceiling (10 requests a second per IP, 7,500 a day on the free tier) is a docs claim, not verified as enforced. The probe used 56 of a budget of 60 BSD calls once, on a runner. Serving BSD's `unavailable_players` would add one BSD call per soccer GIO (not measured against any quota). Not measured: request latency of the deployed route.

## 12. Remaining gaps and owner decisions

**Owner decisions still open (one):**
1. **Whether BSD's `unavailable_players` may fill `context.injuriesCount` for soccer.** The probe is read (run 49858089065, `outbox/bsd-unavailable-values-20261216T172156Z.json`): 128 entries in 29 of 52 answers; `status` is `injured` 124 and `suspended` 4, nothing else; 32 `reason` values; all four suspensions carry `suspended`. The list is separable by `status`. Options: (a) keep null; (b) a differently named field; (c) `injuriesCount` from the `injured` entries only; (d) never. Not measured: whether an empty list means none or not reported (21 of 52 answers carried the containers and no entry).

**Decisions made by the owner this round:** probe run (done); `indoor` for basketball and hockey (implemented, awaiting the push); both assemblers kept while the parity runs (no demotion; the parity compares them on 155 cases); NHL in-play capture tonight (scheduled, unread).

**Gaps, each with what unblocks it:**
1. ~~The push and deploy of the indoor change, then a read of the deployed `/v2/gio` for a cfb and an nba game~~ DONE 2026-12-16 ~19:15Z: deploy run 49864500628 success at `89bb0b5`; nba `indoor: true` on 2 games, cfb `indoor: null` on 1 game, 3 of 15 final games read, no nba `false` seen (artifact `outbox/v2-gio-indoor-live-read-20261216.json`; `cc-session-2026-12-16-gio-indoor-families.md` section 4).
2. An outdoor NHL game's ESPN `grass` value is unprobed (UNVERIFIED): if ESPN reports `grass: false` there, hockey `indoor: true` is wrong for that game.
3. The NHL in-play shape, an NHL switched read, the other 13 BSD keys, and the real edge cache are unread.
4. The lab: `identity.espn` of an NHL game is not ported (5 of 31 games differ between the lab and the relay in the Phase 4b live read: 3 NHL, 2 `eflcup`, none caused by that change); the full gate for the indoor change waits for `verify-full.yml` after the push; `gio-breadth-sweep.yml` has not been dispatched on the pushed code; `drift-sentinel.yml`'s first run with the new step has not been read.
5. A transient: 3 of the first 13 reads in the Phase 4b session answered `identity.bsd: lookup_failed`, cause not investigated; none in the Phase 5 live run's 4 reads.

**One defect found and fixed on the way (lab):** the ESPN-summary probe's self-test row P9 was failing at `HEAD` (10 of 11 rows) because it asserted that the sport decides the draw share, which the relay's rule stopped doing on 2026-12-15; its workflow runs that self-test first. Corrected in the lab change; not run on a runner.

*FIELD should know what game it is looking at independently of ESPN, and it should be able to build useful intelligence from the best available sources for that sport.* For an NHL game and for a soccer game with a stored BSD id, the deployed route now does: the game's identity is established without an ESPN id, and the venue, city, broadcast and series come from a named source per field group. What it does not do yet is supply injuries or a market for either, and it has been read live for two NHL games and one switched soccer game, not for the breadth of leagues.
