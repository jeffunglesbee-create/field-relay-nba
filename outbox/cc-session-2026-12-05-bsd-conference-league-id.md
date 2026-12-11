# Session 2026-12-05 — Conference League is BSD league 83, not Europa's 8

## Why

The 2026-12-05 BSD session asked what in FIELD would benefit from BSD, and the answer started with a premise that did not hold. The relay's registry carries
`'conference': { ..., bsdLeagueId: 8 }` (`src/index.js`, with the comment "same BSD lid=8 as Europa"), and `BSD_LEAGUE_ID_TO_SLUG` and its comment called the shared id "a disclosed, accepted
ambiguity (BSD itself doesn't distinguish the two competitions by ID)". One command each refutes it.

## Probes (through the relay's `GET /bsd/events/by-date`, 2026-12-05; bodies read, `count` and the first rows)

| request | `count` | rows |
|---|---|---|
| `date=2026-12-10&league_id=83` | 18 | `league_id` 83, `season_id` 1606, "League phase · Matchday 5": Brighton v Monaco, Thun v Gent, Sint-Truidense v Ajax, ... |
| `date=2026-12-10&league_id=8` | 18 | `league_id` 8, `season_id` 1269, "League phase · Matchday 6": Salzburg v Sparta Praha, Real Sociedad v Torreense, Lyon v Union SG, Leverkusen v Beşiktaş, ... |
| `date=2026-07-30&league_id=83` | 42 | "Qualification Round 2", Conference qualifying: Dinamo City, Sutjeska, Hibernian v Malisheva, Braga, Koper v NSÍ Runavík, ... |
| `date=2026-07-30&league_id=8` | 10 | "Qualification Round 2", Europa qualifying: Benfica v St. Gallen, Ferencváros v Twente, Anderlecht v Hammarby, CSKA Sofia v Qarabağ, PAOK v Dynamo Kyiv, ... |

- ESPN on 2026-12-10 (the committed field-tonight schedule captures, `completed` false per day): `uefa.europa` 18, `uefa.europa.conf` 18. 18 + 18 = BSD's 18 (league 8) + 18 (league 83).
- BSD's own league list (`outbox/bsd-leagues-2026-12-04T17-07-43-753Z.json`, `leagues.football`): 7 Champions League, 8 Europa League, 83 Conference League.
- `GET /bsd/r2/list?prefix=bsd/conference/` answered `"keys":[]`: the club-league capture has never written a Conference match. (Before state, read live.)
- Not verified: the ESPN counts for the qualifying window (the sandbox cannot reach `site.api.espn.com`; the fetch failed), so 42 and 10 are BSD's own counts, not cross-checked.

## What changed

- `src/index.js`: `conference` and `conferencequal` now carry `bsdLeagueId: 83`; the registry comment and the `BSD_LEAGUE_ID_TO_SLUG` comment say what was probed. No line was added or removed.
- `scripts/check-bsd-club-capture-leagues.mjs`: the expected map gains `83: 'conference'`; a new assertion pins every UEFA slug's id (`ucl`/`uclqual` 7, `europa`/`europaqual` 8, `conference`/`conferencequal` 83); a new scenario runs three live matches (leagues 83, 8, 7) through the real capture function and requires `bsd/conference/`, `bsd/europa/` and `bsd/ucl/` keys. 14 assertions (was 11).
- `scripts/mutate-bsd-club-capture-leagues.mjs`: three mutants (Conference given Europa's id; Conference qualifying given Europa's id; Europa given Conference's id).
- `.github/workflows/bsd-uefa-probe.yml`: the line it printed as fact ("conference/conferencequal=8") now prints 83.
- `scripts/soccer-player-crosscheck.js`: its own hard-coded copy (`conference` 8) is 83. Dispatch-only, not in the deploy gate, **not run** (its `season: '2026'` argument is passed on as `season_id` by `/bsd/events/season`, which reads as a different mistake; not touched, see "Adjacent").
- `docs/CC-CMD-2026-07-14-bsd-endgame-capture-generalize.md` and `docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md`: dated addenda (BUILD-ON-A); no ruling undone.

## Rule 90: the check failed on purpose before it was trusted

- New check against `origin/main`'s `src/index.js` (`--source`): **3 of 14 FAILED** (the map, the per-slug ids, the Conference capture keys). Against the changed source: **ok 14 assertions**.
- Mutation harness: **20 of 20 mutations caught; controls ok** (17 before, plus the three above).

## Consumers mapped before the change (Rules 24, 39, 71)

| consumer | effect of 8 → 83 |
|---|---|
| `BSD_LEAGUE_ID_TO_SLUG` → `runBSDClubLeagueEndgameCapture` (cron, every 5 minutes) | a Conference match at minute 80+ is now captured under `bsd/conference/<id>/` (it was skipped as "untracked"); cost stays 3 BSD requests per captured match; Europa keeps `bsd/europa/` |
| the 7 / 8 first-listed-wins ruling | kept; the three `*qual` slugs stay listed after their main slug |
| `scripts/bsd-next-goal-probe.mjs` `fieldLeagueIdsFromSource` and the census | read `bsdLeagueId` from source: league 83 joins the tracked set, one more league per run (Rule 78: a request budget caps both) |
| the lab's `probe-empowerment.mjs` `writerSlugs` | derived from the same source: `conference` shows as `in_source_not_in_store` until a match is captured (informational, not a gate) |
| the BSD game join (`bsd_event_id`, CC-CMD-2026-10-27) | matches by team names and day, never read the id; unchanged |
| `scripts/empowerment-premises.mjs` `BSD_LEAGUES` | **not changed** (a 2026-10-16 measurement over captured games; Conference has none) |

## Verified before the push

Every step of `.github/workflows/deploy.yml`'s `deploy` job from index 4 to 143 (140 steps; all have a `run:`) was run locally against the patched tree, in a clone with the patch committed (it
passed through `git apply`; the working-tree code diff was byte-identical to the patch the gate ran, `cmp`). Result: **140 of 140 pass**, reached in four passes because two of my own set-ups produced false failures:

1. **First pass, steps 4-25: 22 of 22 pass.** Step 26 hit MY runner's 240 s limit, on the untouched clone as well. Killing it mid-run left 252 `src/.mutant-tree-*` directories behind (gitignored by `.mutant-*`); step 44
   (`check-odds-history-units.mjs`) then scanned them and printed 1134 FAILED (untouched) and 1216 FAILED (patched), while the same four commands in a fresh clone exit 0 with no FAIL line. **That whole pass was discarded.**
2. **Steps 26-143 rerun in two fresh clones with a 1500 s limit: 116 steps, 114 pass.** Slice 1 (26-84): 59 steps; slice 2 (85-143): 57 steps; no `.mutant-*` leak afterwards (0 and 0).
   - Step 51 (`absence-collapse-ratchet.sh`) failed with "checkout dir must be named field-relay-nba, got gate-p1": my scratch directory name. Rerun in a clone named `field-relay-nba`: passes with the patch and on `origin/main` without it (this is the step that failed the earlier deploy `d33d90c`).
   - Step 94 (`mutate-team-key-substitution.mjs`) failed with "src/index.js is dirty; refusing to mutate": the patch was uncommitted in that clone. With the patch committed: check 78/78 assertions, 35 mutations, PASS.
3. **The docs commit that follows this one** (two CC-CMD addenda and this file) was added to the same clone and the six steps that read documents were rerun: 91 (cc-cmd queue partition), 131 (doc citations anchored), 132 (HANDOFF), 134, 135, 139: all PASS. Not all 106 steps whose scripts mention `docs/` or `outbox/` were rerun with the docs in place; those are the ones that read documents by name.
4. **Steps 112 and 130** I had left out because their text contains the word "secrets"; they need none. Both pass (`all passed`; the exposed-credential counts unchanged).

**Not run here:** steps 0-3 (checkout; the three KV bootstrap steps need Cloudflare credentials), step 144 (the deploy itself) and every post-deploy step (STRUCTURAL / PROBE / COURIER / BOOTSTRAP: they need the deployed Worker and secrets). The deploy workflow runs all of them on the pushed commit; its result is in "Result" below.

## Done condition (Rule 87), and why it has two parts

1. **In this session (checkable now):** the deploy run for the commit concludes `success` with 0 failed steps, and `GET /bsd/events/by-date?date=2026-12-10&league_id=83` still answers 18 Conference rows (the route is untouched; recorded so a tonight decoder has the call it will make).
2. **Runtime tail (cannot be read before the first Conference match reaches minute 80):** `GET /bsd/r2/list?prefix=bsd/conference/` returns at least one key `bsd/conference/<id>/stats.json`, where `<id>` is a `league_id` 83 event. Before the change it returned `"keys":[]`. The first
   candidates are the 2026-12-10 matches (kickoff 20:00Z; the capture window is minute 80-120, so keys appear from about 21:20Z). No route reads `V2_LEAGUES` back, `/health` carries no commit marker and `/bsd/coverage` has no league ids, so the deployed registry cannot be read directly; this
   is the first observable effect. This tail is scheduled, not left to memory (see Result).

## Not changed, and found on the way (Rule 69: documented, not touched)

- `scripts/empowerment-premises.mjs:46` `BSD_LEAGUES = [1, 3, 4, 5, 6, 7, 8, 12, 18, 27]` is a copy of the registry's ids, used to fetch kickoff rows for a 2026-10-16 measurement over already-captured games. Conference has none, so it is unaffected; the copy is one id short of the registry.
- `scripts/soccer-player-crosscheck.js` passes `season: '2026'` and `findFinishedBsdEvent` sends it as `season_id` through `/bsd/events/season` (`src/index.js:12504`: `season_id=${season}`), while BSD's seasons are 1112 / 1269 / 1606 in this registry's leagues. Whether that works was not tested; the script is dispatch-only (`workflow_dispatch`), and its only committed record is the 2026-07-02 session doc.
- `/bsd/events/season` returns the first page only (no `offset` or `limit` forwarded). It is why a whole-competition read of the knockout rounds needs a relay change; recorded in the laboratory's UEFA CC-CMD, not built.
- `CONTRACTS.md` has no entry for the league ids a consumer passes to `/bsd/events/by-date`. Not added: no response field changed.

## For field-tonight (the feature this ends up in)

- The relay already serves what tonight needs from BSD for the Conference League: `GET /bsd/events/by-date?date=YYYY-MM-DD&league_id=83` (pull, one day, `offset`/`limit` forwarded). **Nothing here changes a response shape**, so no tonight code is affected by this commit, and none was written.
- The knockout fields `previous_leg_event_id`, `extra_time_score` and `penalty_shootout` are populated on two-legged qualifying ties in league 83 and league 8 (event 221190: `period` "PEN", extra time {1,1}, shootout {3,4}, previous leg 221143). The row's `home_score`/`away_score` reads as the 90-minute score there. Both
  are recorded, with the STAGED unblock criteria for a live bracket, in the laboratory's `docs/CC-CMD-2026-11-27-uefa-forecast-on-tonights-cards.md` (addendum 2026-12-05).
- Tonight's rules hold for anything built on this: pull only, no fallback (a failed BSD read is a named failure), the id is the relay's to name (Rule 60), and the build lands in the laboratory first (LAB-FIRST-A).

## Result (manifest, written after the deploy)

- Commits on `main`: `c9b006d` (the fix; pushed 2026-12-05 ~15:09Z, rebased once onto two bot commits that landed while the gate ran) and `cfc03ce` (the docs).
- Deploy: `Deploy RELAY Worker` run **47534587500**, head `c9b006d`, started 15:09:50Z, finished 15:47:33Z: `deploy` job success (182 steps, 0 failed), `verify` job success (19 steps, 0 failed). Read from the run's jobs, among them
  "The BSD club-league capture reaches the leagues it should, at the cost it should": success; "Route provenance manifest matches the code, and the stamp is safe": success (no route changed, so no regeneration was needed, unlike `0a8f497`); "Deploy to Cloudflare Workers": success.
- Done condition part 1, probed 2026-12-05 ~15:48Z through `probe_relay_route`: `GET /bsd/events/by-date?date=2026-12-10&league_id=83&limit=1` answered 200 with `"count":18`, `"league_id":83`, `"season_id":1606`, "League phase · Matchday 5" (Sint-Truidense v Ajax), and a `next` URL with `offset=1`, so `limit` and `offset` reach BSD.
- Done condition part 2 (the runtime tail): **NOT YET OBSERVED, and it cannot be before the first Conference match reaches minute 80.** Scheduled for 2026-12-10 23:30Z (a one-shot task fired into the session that wrote this): probe `/bsd/r2/list?prefix=bsd/conference/` and require at least one `bsd/conference/<id>/stats.json`. If it is
  still empty, the follow-up reads whether the matches finished, whether `/bsd/events/live` carried league 83 rows, and whether `bsd/europa/` got keys on the same night; it does not explain the miss away.
- What this deploy proves and does not: the deployed code is `c9b006d`'s source, built by a workflow whose own gate ran the capture check and the mutation harness against it (a run, not a read). It does NOT prove a Conference match is captured; no live Conference match has existed since the deploy. The registry cannot be read back from the deployed Worker (no route exposes it).
- Not verified: ESPN counts for the 2026-07-30 qualifying window (the sandbox cannot reach `site.api.espn.com`; the fetch failed); `soccer-player-crosscheck.js` was edited and not run.
- Residual: none outside the scheduled tail. The laboratory's UEFA CC-CMD addendum (what tonight needs from BSD, with the STAGED criteria for a live bracket) is the follow-on record.

## Runtime tail (read 2026-12-10 ~23:35Z, by the scheduled one-shot task `trig_01EPvgxbgefZa4eEjKKKkURM`)

**Done condition part 2: MET for `stats.json`.** Method: `probe_relay_route` (self-fetch on the deployed relay), conditions: the night of the first Conference League matchday-5 fixtures after the fix deployed (run 47534587500, `c9b006d`, 2026-12-05).

- `GET /bsd/r2/list?prefix=bsd%2Fconference%2F` answered 200, `"truncated":false`, **36 keys = 18 event ids x 2 files** (`stats.json` and `incidents.json` for each). Before the fix this prefix answered `"keys":[]`. The ids: 601321, 601329, 601335, 601339, 601342, 601353, 601373, 601376, 601378, 601388, 601389, 601392, 601401, 601404, 601407, 601410, 601418, 601422.
- Upload times by group (all 2026-12-10, UTC): 601339 at 17:20; 601335, 601342, 601373, 601389, 601401, 601404, 601407, 601418 at 19:35; 601422 at 19:40; 601321, 601329, 601353, 601376, 601378, 601388, 601392, 601410 at 21:50.
- `GET /bsd/events/by-date?date=2026-12-10&league_id=83` answered 200 with `"count":18`. The probe tool truncates a body at about 12 KB, so only the first 9 of 18 rows were readable: 601410, 601392, 601388, 601378, 601376, 601353, 601329, 601321 (each `"status":"finished"`, `"event_date":"2026-12-10T20:00:00+00:00"`) and 601422 (its `event_date` was past the truncation). All 9 are among the 18 keyed ids, and the eight 20:00Z fixtures are exactly the eight ids uploaded at 21:50, which is minute 110. **Not read:** the other 9 by-date ids, so "all 18 R2 ids are the 18 by-date ids" is the same count, not a compared list.

**Not as the task text expected: no `momentum.json` anywhere, and no `average-positions.json`.** The scheduled prompt said "also incidents.json and momentum.json"; this doc's own done condition names only `stats.json`. Read, not explained:

- `bsd/conference/` has 0 `momentum.json` of 18 events, 0 `average-positions.json` of 18.
- The same absence appears in the other prefixes the same code path writes, in the samples read: `bsd/ucl/` first 12 keys (ids 601023, 601024, 601025, 601026, 601027, 601029): `stats.json` and `incidents.json` for each id (601024 also has an `average-positions.json`, dated 2026-09-08; the list was cut at 12 keys, so 601029's `stats.json` was not shown), no `momentum.json`, and 601023 was captured on 2026-12-08 at 21:50Z, two nights earlier, by the same cron; `bsd/wc26/` first 12 keys (ids 8341 to 8346): `stats.json` and `incidents.json` only. These are the first keys of each listing, not a census of those prefixes.
- What the code does (`src/index.js` `runBSDClubLeagueEndgameCapture` and `captureWithRetry`): it requests BSD's `/api/v2/events/<id>/momentum/` once per tick and writes `momentum.json` only when BSD answers a success status; `average-positions.json` is written only when the `/stats/` payload's `average_positions` has at least one key (the `{}` that BSD returns in play is deliberately not written). So a missing `momentum.json` means BSD's `/momentum/` did not return success for any of the 18 events at any tick in their window, or the write failed. **Which of those it is has not been read**: the sandbox has no BSD token, and no relay route calls BSD's `/momentum/` directly (`/bsd/events/:id/momentum` extracts the series from `/stats/`, a different source; it answered 200 with 92 points for 601410, which shows that series exists in `/stats/` and says nothing about `/momentum/`).
- Not read, each answerable by one probe: whether `/bsd/events/live` carried league 83 rows during the window (the prompt's second check; the by-date rows say `live_websocket: true` on 6 of the 8 rows whose value was readable and false on 2 (601388, 601321), which is not the same thing); whether any finished-match `bsd/europa/` or `bsd/ucl/` key carries a `momentum.json` at all (the first 100 keys of `bsd/europa/`, all from July and August 2026, `stats.json`, `incidents.json` and `average-positions.json`, none `momentum.json`).

**Residual, stated plainly:** the Conference registry fix works (18 of 18 matches captured, `stats.json` and `incidents.json`). `momentum.json` has not been captured for any league in the samples read, so it is an open question for the whole club-league capture rather than a Conference miss, and nothing here establishes why. It needs its own probe (a runner-side call to BSD's `/momentum/` for 601410, which has finished and has a 92-point series in `/stats/`) before anything claims the endpoint is dead or alive.

### Momentum probe (2026-12-11 00:44Z): BSD's `/momentum/` answers 404; the series is already in `stats.json`

Method: `scripts/bsd-momentum-probe.mjs` run by `bsd-momentum-probe.yml` (run 48684241296, head `280f1c0`), direct to `sports.bzzoiro.com` with the runner's token; artifact `outbox/bsd-momentum-probe-20261211T004447Z.json` (and `-latest.json`). Conditions: finished events only; **nothing was live when it ran (`/api/v2/events/live/` answered 200 with 0 events), so the live window is NOT measured**. Coverage as the artifact prints it: `probed /momentum/ on 9 finished events (conference, ucl, wc26, europa) and 0 of 0 live events; this is a sample, not every event`.

| read | result |
|---|---|
| `GET /api/v2/events/<id>/momentum/` on 601410, 601392, 601388 (conference), 601023, 601024, 601025 (ucl), 8341, 8345 (wc26), 223287 (europa) | **404 on 9 of 9**, the same 53-byte body each time: `{"error": true, "status": 404, "detail": "Not found"}` |
| `GET /api/v2/events/<id>/stats/` | carries a `momentum` series of **92 points on 8 of 9** (the ninth, europa 223287, an August match, carries 0) |
| the stored R2 `stats.json` | carries the series too: 92 points on 5 events, **91 on 3** (601392, 601025, 8345: captured on a tick before the last point) and 0 on europa 223287 |
| R2 `momentum.json` | absent on all 9 (the conference ids' key lists: `incidents.json`, `stats.json`) |

What this settles, and what it does not. **Settled (finished events, today):** BSD has no `/momentum/` endpoint; the relay's own comment on its `/bsd/events/:id/momentum` route ("BSD does not have a standalone /momentum/ endpoint — data is in /stats/") was right, and the capture is built as if it were wrong. Nothing is lost by `momentum.json` being absent: the series is in the `stats.json` the capture does write. **Not settled:** whether `/momentum/` answers differently while a match is live (the capture asks during minutes 80 to 120); that needs a probe run while a match is in play, and none was. The 2026-08-13 finding on `/average-positions/` (404 for a live match as for finished ones) is a different route and is not evidence for this one.

What the code still does about it, read at `280f1c0` and not changed: `src/index.js:3049` (WC endgame cron), `:3259` (club-league endgame cron) and `:3343` (WC post-final, 7 attempts 15 s apart, which also asks for `average-positions/`) each request `/momentum/` and get nothing; `src/context-assembler.js:814` (`Club fallback: separate momentum.json`) reads `bsd/wc26/<id>/momentum.json` as a "club fallback" that cannot be there; `scripts/check-bsd-club-capture-leagues.mjs:87` (`exactly three BSD requests per captured match per tick`) pins that count (momentum, incidents, stats) against a mock that answers `/momentum/` 200. Filed as `docs/CC-CMD-2026-12-11-bsd-momentum-capture-dead-request.md`, not built: it changes production Worker code and a cost pin set on 2026-11-26.

### Live window, attempt 1 (2026-12-11 21:01Z, run 48874824564, artifact `outbox/bsd-momentum-probe-20261211T210120Z.json`)

Fired by the scheduled task armed after the owner's "Yes". `/api/v2/events/live/` answered 200 with **31 live events**; the probe's own coverage line: `probed /momentum/ on 9 finished events (conference, ucl, wc26, europa) and 3 of 31 live events; this is a sample, not every event`. The three live events (649552, 649557, 649551) are all `league_id` 108, and **all three answered 404** with the same 53-byte body as the finished events; the nine finished events answered 404 again (9 of 9). So 12 of 12 reads across five competitions are 404, and the live reads are narrower than the finished ones: three events of one league out of 31 live. The CC-CMD's Task 0 rule ("every live entry 404") is met; a route that does not exist answers 404 whatever the event, which is why three live reads were taken to be enough to proceed, not to be proof for every league.
