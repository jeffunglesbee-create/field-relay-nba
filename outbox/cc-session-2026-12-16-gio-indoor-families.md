# Session 2026-12-16: `venue.indoor` served for basketball and hockey only (owner decision, "Keep for basketball and hockey")

Rule 67 session doc. Part of the GIO source-resilience work; the route's CC-CMD is `docs/CC-CMD-2026-12-14-v2-gio-route.md` (section 12 records this). The change touches `src/gio-v1.js`, so a push to `main` deploys the Worker (`deploy.yml`, `src/**`).

## 1. Why

`venue.indoor` was `grass === false` whenever ESPN's summary carried a boolean `grass`. `grass` is a surface flag, not a roof flag. The deployed route's own bodies in field-laboratory `outbox/gio-breadth-sweep-20261215T163722Z.json` (read 2026-12-16 with `node -e` over `bodies`) carry `venue.indoor` `true` for three of the four football venues the sweep asked (SoFi Stadium, Cramton Bowl, Mercedes-Benz Stadium) and `false` for the fourth (EverBank Stadium). Whether those venues have roofs was not probed here; the point is that a turf flag was being served as a roof flag for a sport whose stadiums vary, which `grass` cannot tell apart. The owner's decision of 2026-12-16 ("2. Keep for basketball and hockey") limits the field to the two sports whose venues are arenas.

## 2. What was built (local, not pushed at the time of writing)

| file | change |
|---|---|
| `src/gio-v1.js` | `INDOOR_SURFACE_FAMILIES = ['basketball', 'hockey']`; `sportFamilyOf(cfg)`: `cfg.espnSport` when it is a string, `'hockey'` when `cfg.nhleSource === true`, else null (fails closed: a soccer entry has `espnLeague` and no `espnSport`); `assembleGioV1` takes `sportFamily = null`; `indoor` is `grass === false` only for those families and only when `grass` is a boolean, null otherwise; the route passes `sportFamily: sportFamilyOf(v2Leagues?.[sport])` |
| `scripts/check-gio-v1.mjs` | G11 and G12 now say basketball and hockey; new rows Y1 (the real 31-entry `V2_LEAGUES`: served set exactly nba, wnba, cbb, nhl; nfl and cfb football, mlb baseball, afl australian-football, the 19 soccer entries none), Y2 (football, baseball, australian-football, soccer, an unknown family and none: null for grass false and true), Y3 (the real route, real entries: nba, wnba, cbb with grass false are true, nba with grass true false, cfb, nfl, mlb and a soccer key null, the summary asked once each); mutations M99 to M108 |
| `CONTRACTS.md` | the `indoor` line and the "Not stated is not zero" bullet say which sports serve it and that an outdoor hockey game is UNVERIFIED; the jubilant-bassoon copy is byte-identical (Rule 86) |

Value changes the client will see, by sport: nba, wnba, cbb, nhl unchanged; nfl, cfb, mlb, afl and soccer `indoor` goes from a boolean (where `grass` was a boolean) to null. The client's prototype shows " · Indoor" only for `true`, so football stops showing it and nothing else moves; no client code changes.

## 3. Verified here

| claim | artifact |
|---|---|
| the rows pass | `node scripts/check-gio-v1.mjs`: **139 rows** (136 before), PASS |
| the rows can fail | `node scripts/check-gio-v1.mjs --mutate`: **108 of 108 caught** (98 before). Declared red sets changed in three places, each justified: M13 and M21 gained Y3 (Y3 asserts the summary was asked and the real flag value), M20 lost S8 (a soccer row now gated out by family before the grass key is read; G10 still protects "no grass key is null") |
| the laboratory's mirror agrees | `node scripts/check-gio-parity.mjs --relay-src ../field-relay-nba`: PASS, 155 of 155 cases, 40 of 40 coverage floors, `identity.bsd` 248 of 248, `venue.indoor` family 62 of 62 comparisons over the relay's 31 keys (4 served) |
| the mirror's mutations | `--mutate`: **55 of 55** turned the parity red (42 of the lab's `gio-lib.mjs`, 13 of a copy of this repo's `gio-v1.js`); one first survived (a fail-open on a missing family: no case had a null family beside a boolean `grass`) and was closed by two soccer cases and a floor |

## 4. NOT verified (Rule 100, Rule 91)

- **An outdoor NHL game's `grass` value in ESPN is unprobed.** If ESPN reports `grass: false` for a Winter Classic or Stadium Series game, `indoor: true` is wrong for it. Unblocked when: a runner reads ESPN's summary for one such game. Verify: `node -e` over the summary body, `gameInfo.venue.grass` for an outdoor NHL event id.
- **READ 2026-12-16 ~19:15Z (the scheduled check), on the deployed Worker at `89bb0b5`** (`Deploy RELAY Worker` run 49864500628 success 18:27:58Z; `Repo guards` runs 49864500688 and 49858056013 success): `GET /v2/gio` for nba `espn:401910115` (Rocket Arena, Cleveland) and `espn:401910104` (Spectrum Center, Charlotte) answered `venue.indoor: true`, and for cfb `espn:401874403` (Cramton Bowl, Montgomery) `venue.indoor: null`, each with `provenance.sources.summary: "ok"`. Artifact: `outbox/v2-gio-indoor-live-read-20261216.json` (`allPassed: true`). **Coverage: 3 games of 15 final games on the 4 slates read; no `indoor: false` for nba was seen**, so the false branch is unread live (it is covered by the route's rows, not by this read). The outdoor-NHL question below is still unprobed.
- Verify after deploy (Rule 89, artifact): `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio?sport=cfb&event=<a cfb slate event id>" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(d.venue.indoor===null, d.venue)'` and the same for `sport=nba` (`indoor` is `true` or `false`, never null when the summary carries `grass`).

## 5. What this does not do

The probe's `unavailable_players` decision (5.3) is not part of this change. No client file changes. No binding, cron or route table change.
