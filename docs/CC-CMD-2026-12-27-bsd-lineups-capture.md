# CC-CMD-2026-12-27-bsd-lineups-capture

**Filed from:** field-relay-nba, the pass-2 landing session (`outbox/cc-session-2026-12-27-gio-journalism-pass2-landing.md`). Owner: "propose how to write lineups.json".
**Ask to:** field-relay-nba (`src/bsd-finalize.js`, `src/index.js`, `scripts/check-bsd-finalize.mjs`).
**Status:** FILED 2026-12-27, proposed. **Not built. Waits on the owner's go**, because the writer adds BSD requests (Rule 78) and a decision between the design in "The ask" and the runner backfill in "Alternatives". Everything the design rests on was probed on 2026-12-27 and is below with its method and coverage.

BUILD-ON-A: searched `docs/` of the relay, the laboratory and field-tonight for `lineups.json` and for a lineups capture; the relay has none, the laboratory's `CC-CMD-2026-10-27-lineups-on-game-cards.md`, `CC-CMD-2026-11-03-lineup-card-live-path.md` and `CC-CMD-2026-11-11-soccer-live-scores.md` are about showing a lineup on a live card (a pull of `GET /bsd/events/:id/lineups`), not about storing one. Nothing here undoes a ruling or a hold in them.

## The gap

`src/gio-r2-depth.js` holds a player-run reader (`parsePlayerMatchLine`, `analyzePlayerRun`, `loadPlayerRunFromArchive`, `handleV2GioPlayerRoute`, `selectKeyActorIdsFromIncidents`) that needs `bsd/<prefix>/<bsd_event_id>/lineups.json`. It is held back (STAGED, unrouted; `actorMemory` is `[]`; commit `8196f89b`) because the bucket holds no such object.

## Probe block (run first; every figure below came from these)

```bash
# 1. the object does not exist: list every soccer prefix the writer uses and count what each match has
node outbox/gio-r2-prefix-by-label-probe-2026-12-27.mjs          # lists 15 prefixes, 1,783 incidents.json objects
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/bsd/r2/list?prefix=bsd/epl/&limit=1000" \
  | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); const k=d.keys.map(o=>o.key.split("/").slice(3).join("/")); const t={}; k.forEach(f=>t[f]=(t[f]||0)+1); console.log(t)'
#    2026-12-27: {"incidents.json":168,"stats.json":168,"average-positions.json":36,"incidents.first.json":36,"stats.first.json":36}  -> no lineups.json
# 2. nothing in the Worker writes one
git grep -n "lineups\.json" -- src ':!src/gio-r2-depth.js'        # 0 hits
# 3. BSD still serves a confirmed lineup for a finished match, and it agrees with the stored incidents
node outbox/gio-lineups-vs-incidents-probe-2026-12-27.mjs        # 40 of 40; RESULT PASS
```

**What was measured, 2026-12-27 (Rule 73: date, method, conditions):**

| Fact | Value | Method and coverage |
|---|---|---|
| `lineups.json` in the bucket | **0 of 1,783** stored matches | `GET /bsd/r2/list`, 15 prefixes, every page (`truncated: false`) |
| a writer in the Worker | none | `git grep`, 0 hits outside the reader |
| BSD serves lineups for finished matches | confirmed and `served` for **48 of 48** sampled (8 EPL events 2026-08-21 to 12-27, then 40 across 8 leagues) | `GET /bsd/events/:id/lineups` through the deployed relay; `x-lineup-state: confirmed`, `x-lineup-fill: served` |
| the sheet agrees with the match | **37 of 40 conserve exactly** (22 starters, came-on = substitution incidents, goals = goal incidents); **3 have a named null id on BSD's side** (a player listed with `id: null`, twice; a substitution whose incoming player has no id, once); 0 unexplained | `outbox/gio-lineups-vs-incidents-probe-2026-12-27.out`; the parser on a real pair: 40 of 40 players, minutes sum to 1,980 = 22 x 90 |
| `updated_at` is NOT the capture time | 30 of 40 carry `2026-12-26T23:01Z`, 10 carry 12-27 | the same probe: BSD refreshed old sheets in one pass, so the writer records its own capture time and does not read BSD's |
| document size | about 5.8 KB each | 1,783 x 5.8 KB is about 10 MB |
| matches a day | 1 to 35, median about 12 | D1 `regular_season_games` rows with a BSD id, 2026-12-10 to 12-27 |

**Measured 2026-12-28 (added to this CC-CMD under BUILD-ON-A; method and coverage in `outbox/bsd-lineups-retention-probe-2026-12-28.out`, `RESULT: PASS`):** BSD still serves a confirmed sheet with 22 starters for the OLDEST finalized match of every label and for the middle one: 28 of 28 asked, across all 14 labels, down to 2026-05-05 (UEFA Champions League, 237 days before the run). That is a lower bound on retention, not a limit: the archive holds no BSD-id match older than 2026-05-05, so there was nothing older to ask. BSD refreshes `updated_at` on old sheets (27 of 28 read 2026-12-28; the two oldest European rows read 2026-10-25 and 2026-08-22), so `updated_at` still says nothing about when a match was captured. Content over a refresh (`outbox/bsd-lineups-refresh-compare-2026-12-28.out`, 3 of 3 pairs read), two real pairs only: EPL 209696 held on 2026-12-27 (`outbox/fixture-bsd-epl-209696-2026-12-27.json`) is identical today apart from `updated_at`; the confirmed sheet of event 5327 captured 2026-10-11 is identical today (same XI and bench). A PREDICTED sheet is not: the one captured for event 220230 on 2026-10-11 (`outbox/fixture-bsd-lineups-captures-2026-10-11.json`) has 8 of 11 away starters in common with the confirmed sheet BSD serves for it now, and a different bench. That last pair is why rule 4 below writes only `confirmed`. Two pairs say nothing about how often a confirmed sheet changes.

**Not known (so the design does not lean on it):** whether BSD will keep serving a finished match's lineup past 237 days (no match is older to ask); how often a later BSD refresh changes a confirmed sheet's content (2 pairs, 0 changed; the `.first` copy rule below keeps the first reading if it does); BSD's live request count today (`outbox/bsd-request-budget-latest.json`, 2026-10-29: header verdict `NO-HEADER`; the documented ceiling is 10 requests a second per IP and 7,500 a day on the free tier).

## The ask

One writer, in the place the relay already goes back to a finished match: `finalizeBsdCaptures` (`src/bsd-finalize.js`, run by the `30 * * * *` cron, `perRun = 10`).

1. **Why there.** It already asks BSD once per finished match through `read(id, what)` (`/api/v2/events/{id}/{what}/`, so `what = 'lineups'` is the same call), stops on 401, 402, 403 or 429, keeps a first copy beside a changed one (`keepFirst`), counts tries against `MAX_TRIES = 8`, marks `final`, and lists every stored key once, so "which matches lack `lineups.json`" costs no extra R2 operation. The endgame crons (every 5 minutes, 80 to 120 minutes after kickoff) are not used: they would add a request to every tick of a match, against about one needed.
2. **Lane A, matches being finalized.** In the same iteration, one more `read(id, 'lineups')` (three calls a match, not two).
3. **Lane B, matches already finalized with no `lineups.json`** (the backlog, and any match whose lane-A read was refused): at most `LINEUPS_PER_RUN = 40` an hour, newest first, one call each, 150 ms apart (under 7 a second). The listing already in memory gives the set difference.
4. **Acceptance (Rule 99).** Write only when `lineup_status === 'confirmed'`, `event_id` equals the id asked, and both `lineups.home.players` and `lineups.away.players` are non-empty arrays. Anything else writes nothing, counts a try (`lineupTries` in `incidents.json`'s custom metadata beside `tries`, the same `MAX_TRIES`), and is asked again next run.
5. **What is stored.** The BSD body verbatim, so the reader's `lineup_status`, `lineups.<side>.players|substitutes` and `unavailable_players.<side>` are exactly BSD's. Custom metadata `{type:'lineups', captured:<ISO now>, lineup_status, bsd_updated_at, source:'finalize'}`. R2's own `uploaded` is the capture time the reader already uses. If a held copy differs from a later read, the earlier one is kept as `lineups.first.json`, as for stats.
6. **Failure isolation (relay Rule 5).** Both lanes sit inside the pass's existing `try`/`catch`; a failed read is counted and logged and never stops incidents or stats from finalizing.
6a. **The reader's null-id rules (added 2026-12-28, from real matches; BUILD-ON-A, not a new CC-CMD).** BSD's sheet carries `id: null` on some players (3 of 40 matches), so `parsePlayerMatchLine` must say what it cannot know. Probed on real captures (laliga/215687, laliga/215680, eflchamp/214241): a player in the incidents but missing from the sheet returned `ok: true` with 0 minutes and `part: "absent"` (laliga/215687, player 244974, whose sheet entry is "A. L. Molina" with a null id). The rules, each with a real-fixture row and a mutant: (1) a player the incidents name who is missing from the sheet gives `ok: false`; (2) when the sheet has a null-id entry, absence cannot be confirmed, so a query for a player the sheet does not list gives `ok: false`, never "did not play"; (3) a substitution incident with a null `player_in_id` (or `player_out_id`) on a side means that side's bench `unused` lines (or its starters' full-time lines) cannot be confirmed (laliga/215680: 11 substitution incidents, 10 players parse as `came_on`, one home bench player is mislabelled `unused`). Sheets 215680 and 209696 with no nulls parse unchanged, and the simulated guard flipped exactly one line in the sample (215687/244974). The rules rest on 3 failing sheets in 40 and were simulated on 4 matches; they are not airtight until the rows run on all 3.

7. **Unblock the reader, after the backlog drains** (a second numbered task, not a carry-forward): route `/v2/gio/player` again, restore the actor-memory loop, require the finalized copy (`final: 'true'`) of `incidents.json` in the reader as the process finding now does, and update `CONTRACTS.md`.

**Cost (Rule 78).** Forward: one call per finished soccer match, 1 to 35 a day. Backlog: 1,783 calls at 40 an hour, about 45 hours (recent history alone: 506 matches with a BSD id since 2026-11-15 is about 13 hours and 963 since 2026-10-18 about 24, newest first, read from D1 on 2026-12-27; not "a few hours"), about 960 a day for two days, against the documented 7,500 a day. No `cacheEverything` applies: these are token calls from the Worker, as the other BSD reads in this file are, and each is asked once. **Execution path (Rule 24):** hourly at :30, not on the journalism or score path; nothing reads `lineups.json` until task 7.

**Consumers audited (Rule 39).** `src/bsd-finalize.js` lists `bsd/` and keeps only keys ending `/incidents.json`; `scripts/bsd-club-capture-read.mjs`, `scripts/check-bsd-frame-contract.mjs` and `scripts/bsd-id-scan.mjs` look files up by name in a map, so a new name is not read as an error; `/bsd/r2/list` and `/bsd/r2/read` serve any key.

## Alternatives, and why not

- **B. A runner backfill** (`scripts/build-nfl-player-stats.mjs` is the precedent: the Cloudflare API with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, a read-back through the relay). Drains the 1,783 in about five minutes instead of 45 hours, and spends the same 1,783 calls. It costs a new script, a new workflow and a second writer path for the same object, and the forward lane is still needed. Recommended only if the owner wants player memory live today rather than in two days.
- **C. Read BSD live instead of storing** (24 calls per player request). Rejected: it stores nothing, so the archive has no point-in-time record (BSD's `updated_at` showed a bulk refresh of old sheets); it spends 24 calls per page view; and BSD's retention of old sheets is unmeasured.

## Done condition (artifacts, Rule 89)

1. `GET /bsd/r2/list` per prefix, 48 hours after the deploy: `lineups.json` keys are at least 95% of `incidents.json` keys in each of the 10 populated prefixes. Command: the probe-block listing, grouped, run for each prefix; print `checked N of 10 prefixes`.
2. `node outbox/gio-lineups-vs-incidents-probe-2026-12-27.mjs` with the lineups read from `bsd/<prefix>/<id>/lineups.json` through `/bsd/r2/read` instead of BSD: `RESULT PASS` over the same 40 matches (37 exact, the 3 named null-id gaps unchanged).
3. After task 7: `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio/player?sport=EPL&team=Chelsea&playerId=<a Chelsea starter id from outbox/fixture-bsd-epl-209696-2026-12-27.json>"` answers `status: found` with `counts.appearances >= 5`; and `/v2/gio/journalism` for a finished EPL game with a goal or a dismissal has a non-empty `actorMemory` (`node -e` assertion on both, committed with its output).
4. `scripts/check-bsd-finalize.mjs --mutate` gains one mutant per rule above (acceptance dropped, `lineupTries` not counted, the 40 cap removed, the first-copy rule removed) and each turns the check red (Rule 90).
5. The outbox manifest names the commit, the deploy run, and the outputs of 1 to 3.
