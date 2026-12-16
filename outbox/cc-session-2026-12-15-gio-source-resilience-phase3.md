# GIO source resilience, Phase 3: the BSD venue fallback for a soccer game (2026-12-15)

Handoff: "Claude Code Handoff — GIO Source Resilience and Sport-Independent Game Identity" (2026-12-15). Phase 1 is `outbox/cc-session-2026-12-15-gio-source-resilience-findings.md`, Phase 2 is `outbox/cc-session-2026-12-15-gio-source-resilience-phase2.md`. Owner orders for this phase, answering "Do you want me to build Phase 3 locally now, the soccer fallback using BSD ... with ESPN preferred and the push held for your yes?": "Yes, build Phase 3 locally", then, mid-build, "And yes on push". The push is read as approval to push this phase to relay `main` once the gates pass, which deploys the Worker; the byte-identical client `CONTRACTS.md` copy (Rule 86) goes to jubilant-bassoon `main` with it.

**Status: BUILT, TESTED (gate pass in section 6), PUSHED, DEPLOYED (run 49677341598, 2026-12-16 00:22:50Z) and READ LIVE on the normal path (run 49683003176, `ok: true`, 3 of 3 stored ids; section 12). The BSD fallback itself is tested over real BSD bodies with a SIMULATED ESPN refusal, not read live.** The only field BSD fills is the venue's name and city. Nothing else is read from BSD, and the reasons are in section 3.

Labels: **VERIFIED** (a command's output, cited), **READ** (source or record at the cited place, not executed), **SIMULATED** (a mock answering as a failing upstream would), **NOT VERIFIED** (said so, with what would verify it).

## 1. HEAD progression and what each commit is

| commit | state | what |
|---|---|---|
| `a9bec57` | on `origin/main` (CI bot) | `bsd-gio-fixture-capture.yml` run 49660851193 output: `outbox/fixture-bsd-gio-20261215T221456Z.{json,txt}`, real BSD event-detail and venue bodies, asked by the id the archive stored |
| `26d4a2c` | on `origin/main` | `scripts/bsd-gio-fixture-capture.mjs` (12 self-test rows, 10 mutations caught), its workflow (dispatch-only) and `outbox/fixture-archive-soccer-rows-2026-12-13-15.json` (25 real `regular_season_games` rows read from D1) |
| next | the commit that carries `src/gio-bsd.js` | `feat:` `src/gio-bsd.js` (new), `src/gio-v1.js`, one line of `src/index.js`, `scripts/check-gio-v1.mjs` |
| next | the commit that carries this document | `docs:` `CONTRACTS.md` GIO section, `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 10, this document, the HANDOFF entry |

Branch is `main`. No feature branch, no PR. Commits are authored `Claude <noreply@anthropic.com>` (the stop hook's requirement, as in Phase 2). The skip directive is on none of them.

## 2. Evidence the build rests on (read from runners or D1, none from memory)

- **BSD bodies (VERIFIED, runner):** `bsd-gio-fixture-capture.yml` run 49660851193 made 21 of its 24-call budget: for 8 archive rows of 2026-12-13..15 it asked `GET /api/v2/events/{stored bsd_event_id}/` (8 of 8 answered 200, `id` equal to the id asked) and `GET /api/v2/venues/{venue_id}/` (8 of 8 answered 200), plus one not-started event (655520: Estádio José Alvalade, Lisbon) and a nonexistent id as a negative control (404). The event body carries `id` (number), `home_team`/`away_team` (strings), `event_date` (ISO with `+00:00`), `venue_id` (number), `status`; the venue body carries `id`, `name`, `city` and nothing else (no state, surface, roof). BSD sent no rate-limit header (`outbox/bsd-request-budget-latest.json`: `NO-HEADER`).
- **The archive's stored ids (VERIFIED, D1 read, fixture `outbox/fixture-archive-soccer-rows-2026-12-13-15.json`):** the 25 soccer rows of those three dates all carry `bsd_event_id` and `venue` (a name). The archive carries no city.
- **ESPN's soccer summary was NOT captured** in this phase. Where a row needs one it is a STAND-IN carrying only the two keys the assembler reads (`gameInfo.venue.fullName`, `gameInfo.venue.address.city`), and the row's name says so. The lab sweep `gio-breadth-sweep-20261215T180702Z.json` (field-laboratory, READ) gave a venue name and a city on 18 of 18 soccer cells, which is why the normal path is zero BSD calls.

## 3. Design decisions taken

1. **BSD fills the venue's name and city, and nothing else.** Those are the only fields found in a BSD body that mean the same thing as the GIO's. `venue.state` and `venue.indoor` are not in BSD. `market`: BSD's odds are a different instrument (BSD's own refusal on odds is an open owner item). `injuriesCount`: BSD's `unavailable_players` is a lineup field, and whether it may stand for ESPN's injuries list is owner decision 5.3, which has not been made, so it is not read. `broadcast`: `/bsd/.../broadcasts` was not probed in this phase. `leaders`: BSD's player stats are per-match numbers the GIO does not carry.
2. **The id comes off the archive row, not a join on the slate's names.** Measured against the 25 rows: the strict join on the slate's names agreed with the stored id on 22 of 25 and lost 3 that `src/bsd-game-join.js` had joined with more evidence. The route reads `regular_season_games.bsd_event_id` in the same SELECT it already makes for the context row (one more column, no extra query).
3. **BSD is asked only when it is needed:** a stored id exists and no other source supplied the venue's name (ESPN's summary, the slate, the archive row) or ESPN's summary lacks the city. With ESPN answering, zero calls.
4. **BSD ranks last, never overwrites, and says what it said.** A BSD value fills a field the sources before it left empty. Where its name differs from the winner's, `provenance.groups.venue.conflict` holds both (BSD names differ from ESPN's and the archive's on 4 of 8 measured games).
5. **It re-checks its own answer:** the id answered must equal the id asked, the venue answered must equal the venue the event named, and the kickoff must be within `BSD_KICKOFF_REFUSE_MINUTES` (180, imported from `src/bsd-game-join.js`, the join's own constant). A body that fails any of these is not used and `groups.venue.bsd` names the reason.
6. **Cost (Rule 78):** two requests at most per game per 300 s, through `caches.default` under explicit keys with `Cache-Control: public, max-age=300` (the convention of `fetchBsdEventsForDay`), 4 s timeout each, never throws. One TTL for live and final games because a venue's name and the event's venue id do not move during a match; it differs from the live/final split the NHL adapter uses because the NHL documents carry the score.

## 4. What was built (READ from the committed source; behaviour VERIFIED by the guard in section 6)

- `src/gio-bsd.js`: `bsdVenueNeeded`, `extractBsdVenue` (pure, seven named refusal reasons), `fetchBsdVenue` (event, then the venue it names, edge cache, timeout, never throws, returns what it cost).
- `src/gio-v1.js`: `assembleGioV1` gets `bsdVenue`; `identity.bsd` (`archive_stored | none | lookup_failed | not_attempted | not_applicable`) and `identity.providerIds.bsd`; `provenance.sources.bsd` only for a game BSD was asked about; `provenance.groups.venue` gains `bsd` (reason) and the conflict form; `handleV2GioRoute` takes `bsd`, reads `bsd_event_id`, decides `bsdVia` from `V2_LEAGUES[sport].bsdLeagueId` (14 of the 31 real entries, pinned by row W2) and the archive row.
- `src/index.js`: one line, `bsd: env.BSD_API_TOKEN ? { base: 'https://sports.bzzoiro.com', headers: { Authorization: 'Token ...', ... } } : null`, beside `nhl:`; the headers are the ones line 6727 of the same file uses for its BSD reads. No token means no BSD and nothing else changes.
- `scripts/check-gio-v1.mjs`: 99 rows to 128, 54 mutations to 83.

## 5. Rule 100: premises, each with the one command that tried to refute it

| premise | command | result |
|---|---|---|
| the archive's stored id is the right game | row S1: both team names through `resolveTeamKey`, same orientation, kickoff gap, for the 8 captured games | 8 of 8 agree, 0 minutes apart. Holds |
| BSD names the venue as ESPN and the archive do | S6/S7 over the 8 real pairs | REFUTED for 4 of 8 ("MKM Stadium"/"The MKM Stadium", "Bernabéu"/"Santiago Bernabéu", "San Siro/Giuseppe Meazza"/"San Siro", "Stade Yves Allainmat-Le Moustoir"/"Stade du Moustoir - Yves Allainmat"). BSD ranks last, differences are recorded |
| the slate's names are enough to find the BSD game | strict join against the 25 stored ids | REFUTED: 22 of 25. The id is read off the archive row |
| ESPN's soccer summary often lacks the venue | the lab sweep's 18 soccer cells | REFUTED for the normal path: 18 of 18 carry name and city. BSD is a fallback and the normal path costs nothing |
| my async rows ran | `row()` made to throw on a promise | REFUTED: S5 and S5b passed with their bodies unread. `row()` now rejects a promise and both rows await first |
| the mock archive returns what the SELECT names | the mock returned the whole fixture row | REFUTED by mutation M65 being inexpressible: the SELECT could drop `bsd_event_id` and every row still passed. The mock now returns only the selected columns |

## 6. Verification (Rule 89, with artifacts) and mutation proof (Rule 90)

**VERIFIED here:** `node scripts/check-gio-v1.mjs`: 128 rows, `check-gio-v1 PASS`. `node scripts/check-gio-v1.mjs --mutate`: **83 of 83 caught**, every one with exactly its declared red set (the 29 new red sets were written into the table before the first run). 6 older mutations (M12, M13, M18, M20, M48, M53) went red on additional rows the new soccer rows added; each was read (the soccer rows depend on the summary path, on a failed archive read being seen as failed, on an absent injuries list staying null, on the venue winner) and their declared sets were extended with a comment saying so, not silently adjusted.

| rows | what they prove | basis |
|---|---|---|
| S0, S1, S2, S2b | the fixtures are the captures; the stored id is the right game; real bodies read to a name and a city | REAL (runner capture and D1 read) |
| S3, S3b, S3c, S4 | the seven refusal reasons, the 180-minute boundary, one-sided venues, the need test | pure functions over real bodies; the refusals are SIMULATED by editing a real body |
| S5, S5b | two requests, the venue the event names, headers and signal sent, `max-age=300`, a second call served from cache; a 500, a 404, a throw, a non-JSON body and a non-numeric id each a named absence, no throw | fake cache keyed by URL, REAL edge cache not exercised |
| S6, S6b, S6c, S7 | ESPN refusing (SIMULATED 403): BSD asked, city BSD's, name the archive's, nothing else taken from BSD, no zero anywhere; BSD's name when no other source has one; a differing name recorded | real archive row, real BSD bodies |
| S8, S8b | ESPN answering: BSD not asked; ESPN naming a venue but no city: BSD fills the city only | ESPN summary is a labelled STAND-IN |
| S9 to S16 | no stored id, BSD refusing, BSD unreachable, a kickoff hours off, BSD not wired, the archive failing, a league BSD does not cover, two renders cost two upstream requests, cache header unchanged | SIMULATED failures over real bodies |
| A6, A7 | the assembler ranks BSD last and records what it said; an assembly with no BSD answer says so | direct |
| W1, W2 | `src/index.js` passes BSD to the route the way the file's other BSD readers do; BSD covers 14 of 31 entries | READ from the source text; W1 is broken on purpose by M82 and M83 through a new `index` target of the mutation harness |

**Not covered by any row, said here:** the timeout's duration (S5 asserts a live abort signal is sent, not 4000 ms); the REAL edge cache; ESPN's real soccer summary; the Worker as deployed. The last three are what section 12's live read is for.

### 6.1 Gate pass over the deploy and guard workflows (Rule 66, Rule 77)

Every `run:` step of `deploy.yml` that precedes the Worker deploy (steps 4 to 159, 156 steps) and of `guards.yml` (84 steps), 240 in all, run locally from four scratch worktrees at the committed tree (`3bab3b9`), one step at a time per worktree. **VERIFIED: 237 green.** The 3 others:

- `deploy.yml` step 56 and `guards.yml` step 67 are one command (the absence-collapse ratchet). It refuses a checkout not named `field-relay-nba`, so it failed in a scratch worktree in 0.0 s; run in the real checkout it is green (`ratchet OK`, require OK).
- `guards.yml` step 70 (`check-archive-date-keying.mjs`) needs `RELAY_SHARED_SECRET`, a CI secret. Its self-test passed (15 of 15 fixtures); its live half was NOT RUN here. Nothing in this change touches what it reads.

Defects in how I ran the gates, recorded under Rule 77 (the change's code was not the cause of any of them): the first runs overlapped tree-mutating mutation scripts in one working tree, then I killed them mid-mutation. That left `.github/scripts/odds-backfill.js` mutated (restored from HEAD; it is not a file of this change) and 471 gitignored `src/.mutant-tree-*` directories (removed), which made the empty-catch gate read 48,824 bare catches against a baseline of 112. Three mutation steps also refuse a tree with unstaged changes ("restoring would lose them"), so the gate is run on committed state, and the rerun used clean worktrees. `scripts/check-commit-skip-prose.mjs`: no commit message suppresses CI.

## 7. Cost and operation (STANDARDS Rule 78, 24)

- The route is pull-only; nothing scheduled, no backfill, no cron changed, no binding, Durable Object or secret added (`BSD_API_TOKEN` is the secret the relay's other BSD readers already use).
- In the normal path (ESPN's summary answers with name and city): zero BSD requests. In the fallback path: two per game per 300 s through the edge cache; a second render inside that window costs none (S15).
- BSD sends no rate-limit headers, so the request count is the only guard; the documented ceiling is 10 requests a second per IP and 7,500 a day on the free tier (docs claim, NOT VERIFIED as enforced).

## 8. What was NOT done, and what unblocks it (Rule 74)

1. **The live soccer read with ESPN deliberately unavailable.** ESPN refusing is SIMULATED in S6. A live read with ESPN left out needs a Worker-side switch that does not exist; adding one is an owner decision (it would be a debug path in a production route), so it is proposed, not built (UPDATE 2026-12-16: the owner said "Yes, build the ESPN-off switch"; see `outbox/cc-session-2026-12-16-gio-espn-off-switch.md`). What IS verifiable live without it: the normal path, a soccer game read from the deployed relay, which must answer `identity.bsd: 'archive_stored'`, `providerIds.bsd` a numeric string, no `sources.bsd`, and the venue from `espn_summary`. That read is section 12.1 (done, run 49683003176).
2. **`unavailable_players` as `injuriesCount`:** owner decision 5.3. Unblocked by an owner answer; the field stays `null` with group state `unavailable` until then.
3. **BSD broadcasts:** `/bsd/.../broadcasts` was not probed here; unblocked by a probe (the workflow `bsd-broadcasts-probe.yml` exists).
4. **`venue.indoor` for football, widening `espnSummaryAllowed`, the NHL slate past `scoreboard/now`, BSD odds refusal's reach over `market`:** open owner items from Phase 1, unchanged.
5. **Phase 4** (the lab's `scripts/gio-lib.mjs` mirror) and **Phase 5's remaining half** (the soccer read, section 12) are not done by this document.

## 9. Integration state (Rule 65) and consumers audited (Rule 70)

- **Relay contract:** `GET /v2/gio?sport&date&event`, `field.gio.v1`, adds `identity.bsd`, `identity.providerIds.bsd`, `provenance.sources.bsd` (only when BSD was asked), `provenance.groups.venue.bsd` and the `bsd` form of `conflict`; `CONTRACTS.md` updated, the client copy byte-identical.
- **Consumers (READ 2026-12-15):** `prototype.html` reads `provenance.sources.slate|context|summary` by name; the lab's checks read `sources.slate|context|summary` by name and `sources` as one object; none enumerates keys, so the added keys change none of them. `identity.providerIds` gained a key the Phase 2 consumers do not read.
- **Integration status:** relay side BUILT and TESTED; end to end (data source, relay, client, DOM) is VERIFIED for the relay half on the normal soccer path (section 12.1); the client renders none of the new fields (its consumer is out of scope until the contract is stable).

## 10. Phase 3 against the handoff's workstreams (existing / implemented / tested / live-verified / deployed)

| workstream | existing | implemented | tested (here) | live-verified | deployed |
|---|---|---|---|---|---|
| A, identity lookup | NHL twin (Phase 2) | `identity.bsd`, the id read off the archive row | S1, S6 to S9, S12 to S14 | yes, 3 of 3 stored ids read `archive_stored` (section 12.1) | yes, run 49677341598 |
| B, NHL adapter | Phase 2 | unchanged | unchanged | Phase 2 | Phase 2 |
| C, BSD soccer fallback | `bsd-game-join.js`, archive `bsd_event_id` | `gio-bsd.js`, wiring, venue only | 29 new rows, 29 new mutations | NO: ESPN answered on all 3 reads, so BSD was correctly not asked; the fallback is tested only (section 12.1, 8.1) | yes, run 49677341598 |
| D, provenance semantics | Phase 2 groups | `sources.bsd`, `groups.venue.bsd`, `conflict` for BSD | S6 to S11, A6, A7 | the normal-path half: groups complete, no zero, every venue has a named source, no `sources.bsd` when ESPN answered (section 12.1); the BSD-asked half NOT | yes, run 49677341598 |

## 11. Run log (artifacts)

- `bsd-gio-fixture-capture.yml` run 49660851193, artifact `outbox/fixture-bsd-gio-20261215T221456Z.json` and `.txt`.
- `outbox/fixture-archive-soccer-rows-2026-12-13-15.json` (25 rows, D1 read 2026-12-15).
- `outbox/bsd-gio-fields-20261215T175542Z.{json,txt}` (the field probe the design was written from).

## 12. Push, deploy and live read (recorded 2026-12-16)

### 12.1 Push, deploy, and the live soccer read (Rule 89, artifacts named)

- **Pushed** to `main` 2026-12-15 about 23:48Z: `f6e8cea` (`feat:`, `src/gio-bsd.js`, `src/gio-v1.js`, one line of `src/index.js`, `scripts/check-gio-v1.mjs`), `123a191` (`ci:`, the soccer live verifier, its mutation script, its dispatch-only workflow), `28ada9e` (`docs:`, `CONTRACTS.md`, the CC-CMD section 10, this document, HANDOFF). The client copy of `CONTRACTS.md` is jubilant-bassoon `03d0108`, byte-identical (Rule 86). Branch `main`, no PR.
- **Deployed (VERIFIED):** `deploy.yml` run 49677341598, success 2026-12-16 00:22:50Z; its steps "Deploy to Cloudflare Workers", "Deploy gate" and "the routes this deploy touched still answer" and its `verify` job are success.
- **Live read (VERIFIED, runner):** `v2-gio-soccer-live-verify.yml` run 49683003176, success; artifact `outbox/v2-gio-soccer-live-verify-latest.json` (bot commit `ed9660d`), `checkedAt` 2026-12-16T00:24:29Z, `ok: true`, 14 of 14 checks true. **Coverage, as the artifact prints it:** read 3 covered slates and 3 GIOs of final games (3 with a stored BSD id), 6 control slates and 0 control GIOs. **There was no control game on the three days, so `every_control_read_ok` is vacuous.** The 3 reads:

| sport | ESPN id | `identity.bsd` | `providerIds.bsd` | venue | venue group |
|---|---|---|---|---|---|
| epl | 401879205 | `archive_stored` | 642951 | The MKM Stadium, Hull | `ok`, name and city from `espn_summary` |
| laliga | 401882772 | `archive_stored` | 215673 | RCDE Stadium, Barcelona | `ok`, name and city from `espn_summary` |
| seriea | 401875032 | `archive_stored` | 210197 | New Balance Arena, Bergamo | `ok`, name and city from `espn_summary` |

  In all three `provenance.sources` is `{slate, context, summary: ok}` with no `bsd` key: ESPN answered, so BSD was not asked, as designed (the check `every_read_bsd_not_asked_when_espn_answered` is true over a body that is a GIO, not over a refusal). `venue.indoor` is `null` on all three (football: open item, section 8.4).
- **What this does and does not show (Rule 100).** It shows the deployed route returns the new identity fields from the archive row on a real soccer game, the soccer summary answers with name and city on 3 of 3 (the lab sweep gave 18 of 18), and no BSD call is made when ESPN answers. It does NOT show that the fallback works when ESPN is empty: that is covered by `check-gio-v1.mjs` over real BSD bodies with ESPN refused by a mock (SIMULATED), and the live proof needs the owner decision of section 8.1. It does not show the real edge cache holding a BSD answer for 300 s.
- **Premise tried and held:** "a soccer game ESPN answers for costs no BSD call." One command refuted-or-held it: the artifact's `sources` has no `bsd` key on 3 of 3 reads. A game read twice would be needed to show cache reuse, and none was read twice.

### 12.2 Checks that ran on the pushed commits

- Relay Repo guards run 49677341529 on `28ada9e`: success (about 39 minutes). `CONTRACTS.md identity check`: success on the relay (run 49677341527) and the client (run 49677332979). Workflow YAML gate, Outbox-to-Drive, cbb archive: success. The guards step that needs `RELAY_SHARED_SECRET` ran in CI, where the secret exists; locally only its self-test ran (section 6.1).
- Client "Smoke Test + Live Verify" run 49677333088 on `03d0108` failed in "Browser runtime tests (Playwright)": one test, F10 (`?debug=1` panel renders without error), 37 of 38 passed. The error is the page's own console: a fetch to `api.github.com/.../actions/runs?per_page=3` "blocked by CORS policy: Permission was denied for this request to access the `loopback` address space" (the debug panel's CI-status fetch). The commit changes `CONTRACTS.md` only, so it cannot have touched the page; the same commit class on `8634d5f` was green. The failed job was re-run (attempt 2); its result is in 12.3.

### 12.3 Result of the client re-run

Re-run (attempt 2) of run 49677333088: success, all jobs green, 38 of 38 passed with 1 flaky. F10 failed its first try again, this time with `page.goto: Timeout 30000ms exceeded` on the live URL `?debug=1` (31.1 s), then passed on its retry (2.4 s). So F10 failed three of four tries across the two attempts, with two different errors (the loopback CORS denial, a navigation timeout), and passed the fourth. Both are the browser's view of the live deployed client from a runner. **Cause: NOT identified.** What is established: `CONTRACTS.md` is the only file `03d0108` changes, the test and the page are untouched by this session (`git log` for `field_browser.test.js` shows no commit of this session), and the debug panel's fetch is `RUNS_URL` in `src/legacy/field.js` (`api.github.com/.../actions/runs?per_page=3`). What is not: why Chrome on the runner called `api.github.com` a loopback address, or how often F10 is flaky (no count was taken). That is a client test-infrastructure question; it is recorded here and not worked around (no skip, no quarantine).
