# GIO source resilience, Phase 2: the NHL identity lookup, the NHL-native adapter and field-group provenance (2026-12-15)

Handoff: "Claude Code Handoff — GIO Source Resilience and Sport-Independent Game Identity" (2026-12-15). Phase 1 is `outbox/cc-session-2026-12-15-gio-source-resilience-findings.md`. Owner order for this phase, answering "Want me to build Phase 2 locally ... and hold the push until you approve it?": **"Yes, build Phase 2 locally"**.

**Status: BUILT, TESTED, PUSHED, DEPLOYED (run 49639168074 on `db0eb44`, success 21:10Z) and LIVE-READ for NHL (artifact `outbox/v2-gio-nhl-live-verify-latest.json`, run 49648588284, `ok: true`). Not done: the in-play NHL shape, soccer (Phase 3), the lab mirror (Phase 4), the ESPN-switched soccer read (Phase 5).** First push 2026-12-15 19:13Z (`38f4825`). The owner approved the push ("Yes, push the relay") after the build was held for approval. The first deploy run stopped at its own staged-claim gate on a defect of mine (section 12) and was cancelled before the Worker step; a fix and a fresh `deploy.yml` dispatch follow it. Sections 1 to 14 were written before the deploy and keep their wording; section 15 is the live read.

Labels: **VERIFIED** (a command's output, cited), **READ** (source or record at the cited place, not executed), **SIMULATED** (a mock answering as a failing upstream would), **NOT VERIFIED** (said so, with what would verify it).

## 1. HEAD progression and what each commit is

| commit | state | what |
|---|---|---|
| `1c429f1` | on `origin/main` | last synced origin (after `4b88c63` and `0848d77` below, plus CI-bot fixture commits) |
| `4b88c63` | pushed earlier, dispatch-only | `scripts/nhl-gio-fixture-capture.mjs` and `.github/workflows/nhl-gio-fixture-capture.yml`: captures the NHL's landing and right-rail for the newest finals and the next game, from a runner (the sandbox reaches none of the hosts). Self-test 8 rows, 9 mutations caught |
| `0848d77` | pushed earlier, dispatch-only | the same script extended with `--live-espn`: ESPN `hockey/nhl/summary` for three games. Runs 49612867205 and 49613452586 succeeded; CI committed the evidence (section 2) |
| `8ba0859` | pushed 19:13Z | `docs:` `outbox/fixture-archive-nhl-rows-2026-12-14-15.json`, 17 real `regular_season_games` rows read from D1, byte-identical to a D1 `group_concat` of the same columns |
| `62b3c22` | pushed 19:13Z | `feat:` `src/gio-identity.js` (new), `src/gio-nhl.js` (new), `src/gio-v1.js`, one line of `src/index.js`, and `scripts/check-gio-v1.mjs` (+548 lines) |
| `38f4825` | pushed 19:13Z | `docs:` `CONTRACTS.md` GIO section, `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 9, the findings document's citation fix, this document, the HANDOFF entry |

| next | the commit that carries section 12 | `fix:` the in-play NHL shape claim has a staged verifier (check 21), its mutation script and deploy step; the claim is tagged |

Branch is `main` (`git branch --show-current`). No feature branch, no PR. The three commits were re-authored as `Claude <noreply@anthropic.com>` after a stop hook reported that GitHub would show `claude@field.dev` commits as Unverified, then rebased over a CI-bot commit before the push; their hashes changed both times (`753003b` to `6d436da` to `8ba0859`, `092ea02` to `6b1ba01` to `62b3c22`, the docs commit to `38f4825`), the trees did not, and the gate runs in section 6 were made on the `62b3c22` tree under its earlier hash.

## 2. Evidence the build rests on (all read from runners or D1, none from memory)

| what | where | coverage |
|---|---|---|
| NHL landing + right-rail, 6 games | `outbox/fixture-nhl-gio-native-20261215T181654Z.{json,txt}` (CI-committed, run 49612867205) | 6 of 87 games on the scoreboard; 5 finals (one overtime, one shootout), 1 not started; **states NOT captured: live** |
| ESPN `hockey/nhl/summary`, 3 games | `outbox/fixture-espn-nhl-summary-20261215T181945Z.{json,txt}` (run 49613452586) | 3 of 3 answered 200 (events 401892930 post, 401892929 post, 401892931 pre) |
| archive NHL rows | `outbox/fixture-archive-nhl-rows-2026-12-14-15.json` | 17 rows of 2 dates: 2026-12-14 five ESPN-keyed plus one GameDO NHL-id-keyed row, 2026-12-15 eleven ESPN-keyed |
| identity rule, 33 games | field-laboratory run 49606644663 (Phase 1) | 33 of 33 joined to exactly one row, 0 ambiguous, start time agrees 33 of 33, the twin's ESPN id equals ESPN's own scoreboard join 33 of 33, swapped home/away control joined 0 of 5 |

## 3. Design decision taken (findings section 5.1, option A)

The ESPN twin of an NHL slate game is found **at read time, in the archive, by one verified rule**, and the answer fails closed. The rule, in `src/gio-identity.js`: same archive date, and the slate team's full name (folded: NFD, accents stripped, lowercase, non-alphanumerics removed) ends with the archive row's nickname (folded) for BOTH teams, and the start-time minute agrees when both sides carry one. Abbreviations and `resolveTeamKey` are not used. Outcomes: `resolved`, `none`, `ambiguous` (two rows fit: no ESPN id, not the first), `start_mismatch` (names fit, start differs: no ESPN id).

This is the shape `docs/CC-CMD-2026-07-15-game-identity-resolver-discovery.md` recommended against. That was a CC recommendation, not an owner ruling; what changed is the evidence in section 2 (33 of 33 unique, ESPN's own join agreeing 33 of 33, control 0 of 5). `src/identity-resolver.js` and `src/bsd-game-join.js` are untouched (handoff scope boundary). **The owner has not ruled on 5.1**; "Yes, build Phase 2 locally" authorises the build and holds the push. The push question below names it.

## 4. What was built (READ from the committed source; behaviour VERIFIED by the guard in section 6)

- **`src/gio-identity.js`**: `fold`, `minuteOf`, `loadNhlDateRows(db, date)` (one D1 read: the NHL rows of the date, `lower(sport) = 'nhl'`), `resolveNhlTwins(game, date, rows)`. The GameDO row (`nhl_<date>_e<NHLE id>`, found by the NHL id) is a **context row only when there is no ESPN twin** and is never a nickname candidate (its team names are full names, its `start_time` is null).
- **`src/gio-nhl.js`**: `fetchNhlNative` reads `/v1/gamecenter/{id}/landing` and `/right-rail` (same URL base, headers and cache options as the landing fetch `handleV2Games` already makes) in parallel; `extractNhlNative` yields venue name and city, **US-territory** broadcasts, the three stars, period scores, the season series. A non-OK status, a throw, a malformed body, a non-object or an array is `null` for that document, never a thrown error and never a number.
- **`src/gio-v1.js`**: `event` also matches the bare NHL game id; the twin's ESPN id then drives the archive row, the briefs (asked under **both** ids, the newest wins) and the `hockey/nhl` ESPN summary exactly as a slate id does; `identity` and `provenance.groups` are added; `provenance.sources.nhl` appears only for a game the NHL adapter was asked about; `sources.slate|context|summary` keep their meaning. Precedence: ESPN summary > slate > NHL native > archive for the venue name; ESPN > NHL for city, series and leaders; slate > NHL for broadcasts. A source that lacks a value never replaces one that has it.
- **`src/index.js`**: one line, `nhl: { base: NHL_BASE, headers: NHL_HEADERS }` beside `espnBase`.
- **Provenance groups (handoff workstream D)**: `identity, venue, broadcast, linescores, leaders, market, injuries, series, brief`, each `{ state, source }`. `ok` = a value is present. `unavailable` = no value and a source was asked (or the slate is the source). `not_applicable` = no value and none can exist (linescores of a game in state `pre`). `not_attempted` = the source was not asked (the ESPN summary without an ESPN id; the archive without an id). A conflict between two sources' venue names is served as `groups.venue.conflict`, not resolved silently.
- **`CONTRACTS.md`** GIO section updated (route `event` forms, `identity`, `sources.nhl`, `groups` with an example, the Identity, NHL-documents, Precedence and Field-group bullets). The client copy must be byte-identical (Rule 86) and **has not been touched**; it moves at push time (section 9).

## 5. Rule 100: premises, each with the one command that tried to refute it

| premise | the refuting attempt | result |
|---|---|---|
| two ESPN-keyed NHL archive rows can share (date, home, away), which would make the rule ambiguous in production | D1: `SELECT date, home, away, count(*) ... GROUP BY 1,2,3 HAVING count(*) > 1` over the ESPN-keyed rows | 0 duplicate pairs across the whole archive |
| some ESPN-keyed NHL rows lack `start_time`, so the start check would silently skip | D1: ESPN-keyed rows with a null `start_time` | 0 of 611; the 38 null-start rows are exactly the 38 NHL-id-keyed GameDO rows |
| `espn_event_id` can hold something that is not a number | D1: rows whose `espn_event_id` is not all digits | none among ESPN-keyed rows; the GameDO rows hold the NHL id there (numeric too), which is why they are excluded from the nickname rule and a row-shape check (I10) stays |
| the landing's `venue.default` is the same string as ESPN's `gameInfo.venue.fullName` | printed both from the two captures | equal on all 3 venue pairs read (`SAP Center at San Jose`, `Ball Arena`, `TD Garden`); 3 is a sample, not the league, so `groups.venue.conflict` exists and the precedence is declared rather than assumed |
| a goalie star has goals and assists | read `summary.threeStars[]` in the captures | goalies carry `goalsAgainstAverage` and `savePctg` and **no** `goals`/`assists` keys; a missing key must not read as 0 (mutations M36, M37) |
| NHL `seasonSeriesWins` equals ESPN's `seasonseries` | compared on the 3 games both documents cover | equal 3 of 3 (3 is the sample; it is not a proof for the league) |
| `/v2/gio` could be asked about a game by the ESPN id the NHL lacks | read `handleV2Games`' NHL adapter | `adaptNhle` emits no `espnEventId`; the NHL slate id is `nhl:<NHLE id>` |
| the in-play NHL document has the same shape as the final one | **could not be tried**: no game was in play at 18:16 UTC | NOT VERIFIED (STAGED, section 8) |

## 6. Verification (Rule 89, with artifacts) and mutation proof (Rule 90)

**Guard:** `node scripts/check-gio-v1.mjs` printed `check-gio-v1 PASS`, exit 0, **99 rows** (the 51 older rows plus 48 new: P0, I1–I11 + I7b, N1–N9 with N7a/b/c and N8a/b/c, R1–R13a, A1–A5), measured here against the base worktree at `1c429f1` (51 rows, 24 mutations caught). Its own coverage line: `Phase 2 fixtures: 6 NHL games (5 final, 1 not started; no game in play), 3 ESPN NHL summaries, 17 archive rows of 2 dates; identity rows I1-I11, adapter rows N1-N9, route rows R1-R13, assembler rows A1-A5` (Rule 91). **Failures in the rows (a 403 from ESPN, a 500 from the NHL, a throwing fetch, a malformed body, the archive failing) are SIMULATED. They are not live observations.**

**Mutations:** `node scripts/check-gio-v1.mjs --mutate` printed `mutations: 54 of 54 caught (baseline green first; each anchor unique, applied and parsed)`, exit 0. 30 of the 54 are new (M25–M54); each has a red set declared before the run, and the run's `by:` lines equal the declaration. The handoff's six named mutations:

| handoff mutation | caught by |
|---|---|
| remove NHL identity lookup | M44: R1 R1b R2 R3 R4 R5 R6 R7 R9 R10 R11 |
| require an ESPN id again | M45: R6 R7 R8 R11 R12 (and M52, the opposite error, ESPN asked without an id: R6 R7 R11) |
| remove the BSD fallback | **not applicable yet**: Phase 3 has not been built |
| collapse `not_applicable` into `unavailable` | M47: R10 R11 A4 |
| missing numeric as zero | M37 (a skater with no goals key reads `0 G, 0 A`): N7a; M38 (a period with no score): N7b; M39 (a 0–0 series reads tied): N7c |
| a native value overwritten by a missing ESPN value | M48: R1b R4 R7 R11 R12 A1 A2 A4 A5 |

The rest: identity M25–M34 (start time not compared; a game with no start read as disagreeing; two fits resolve to the first; one team only, both directions; GameDO row as a candidate; date not compared; sport not compared; a non-numeric id used; accents not folded), adapter M35–M43 (CA broadcasts, goalie as skater, periods, array body, live TTL, headers, a throw), route and assembler M49–M54 (series wording order, bare NHL id, lookup failure read as ok, `sources.nhl` always, live cache). Two real test gaps were found by mutants that survived the first draft and were closed: an OT final older than the latest finals (capture self-test row N6) and home-differs (I7b); I11 needed a synthetic accented row (labelled SYNTHETIC in the row, because the real rows carry nicknames).

**Other gates, run against HEAD `62b3c22` (387 commands taken from `deploy.yml` and `guards.yml`, in four worktrees):** 9 nonzero, each classified, none a Phase 2 defect except one that is now fixed:

| gate | verdict | classification |
|---|---|---|
| `check-doc-citations` | red, **mine** | the Phase 1 findings document carried 11 bare `file:line` citations against a budget of 9 (at `86d2c80` it was 9). Fixed by quoting, in the findings document, the two `game-do.js` citations that stood without a quoted fragment (they now quote `home_score: facts.homeScore`); now 9 = budget, PASS |
| `mutate-cbbd-proxy` | timed out at 240 s in the 4-way run | re-run alone under `timeout 900`: `433 mutations: 432 caught, 0 survived, 1 harness errors, 0 not applied`, exit 124 (the one error was `context: cbb rows are never served`, the check crashed or timed out while other jobs ran, which the harness says is not a catch). That mutation alone: `1 caught`, 7 s. Whole table again in 4 shards on a quiet machine (`MUTANT_SHARD=k/4`): 109 + 108 + 108 + 108 = **433 of 433 caught, 0 harness errors**, each shard exit 0 |
| `mutate-provenance-stamp-stability` | red under 4-way parallel load | passes alone, twice; the base worktree passes too; a concurrency flake, not a change in this phase |
| `absence-collapse-ratchet.sh` | red in a worktree | environmental (it reads its own directory name); `ratchet OK` in the real checkout |
| `distribute-relay-secret.sh`, `check-sport-canonicaliser --live`, `check-queue-partition --live`, `check-archive-date-keying`, `check-relay-reserved-param-live` | red here | need `RELAY_SHARED_SECRET`, an OIDC token or the network; **they will run on CI after a push** and are not claimed |
| `check-no-bdl.mjs` | PASS, 0 hits | NO-BDL-A |
| `check-commit-skip-prose.mjs` | clean | no commit message suppresses CI by accident |

Gate coverage, said plainly (Rule 91): the 387 commands cover the steps of those two workflows that run `node`/`bash`; `verify`-job steps that read the live Worker were not run, because the route is not deployed.

## 7. Cost and operation (STANDARDS Rule 78, 24)

Per `GET /v2/gio` for an NHL slate game, new behaviour only, READ from `src/gio-v1.js` lines 286–346:

- **NHL, upstream:** 2 calls (landing, right-rail), each `cf: { cacheEverything: true, cacheTtl: 300 }`, **30 when the slate says `live`**; `AbortSignal.timeout(8000)`; the same headers the existing landing fetch uses (M41, M42 prove the TTL and the headers).
- **ESPN, upstream:** 1 summary call, the same cache options the route already used; now also asked for an NHL game, but only when an ESPN id exists.
- **D1:** one read of the NHL rows of the date, only when the slate game has no ESPN id (the whole NHL slate, today); up to 2 `findBriefs` calls (one per id, the bare NHL id and the ESPN id); each call reads at least its game-brief SELECT (`ORDER BY created_at DESC LIMIT 5`), and its other statements were not traced for this path. Before this change an NHL game (the slate gives it no ESPN id) read no archive row, no briefs and no ESPN summary: `src/gio-v1.js` at `62b3c22~1` guarded all three on `slateGame.espnEventId`.
- **Client-side effect:** the response keeps `Cache-Control: public, max-age=30` (live) or `300`; no per-render upstream call is added beyond what the edge cache absorbs.
- **No cron, no backfill, no scheduled ingestion, no new binding, no new dependency.** The archive read is a SELECT inside the existing try/catch (Core principle 5: a failed lookup sets `identity.espn = 'lookup_failed'` and `context` unavailable; the route still answers).
- **Not measured:** the actual request latency of the new route against the deployed Worker (nothing is deployed). No claim is made about it.

## 8. What was NOT done, and what unblocks it (Rule 74)

1. **The push and deploy.** Blocked by the owner's approval (the order was to hold it). Unblocked by "yes, push". Verify after deploy: `curl -s 'https://<relay>/v2/gio?sport=nhl&date=<D>&event=nhl:<NHLE id>' | node -e 'const g=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(g.venue?.name, "venue"); console.assert(g.provenance.groups.venue.source, "source"); console.assert(g.espnEventId===null||typeof g.espnEventId==="string"); console.assert(g.identity.espn); console.assert(g.context.injuriesCount===null||typeof g.context.injuriesCount==="number")'` (or the Phase 5 live-check artifact, field-laboratory `scripts/check-gio-live.mjs`).
2. **NHL in-play shape, STAGED with an executor (check 21, `nhl_gio_live_shape`).** Blocked by no game in play at 18:16 UTC. Unblocked by a committed capture of a game in play: `nhl-gio-fixture-capture.yml` now runs at 01:15 and 03:15 UTC from October to June as `--when-live` (section 13), and can be dispatched by hand. The daily `staged-verification.yml` run judges what is on file and reports it in `outbox/staged-verification-*.json`: PENDING (no capture of a game in `LIVE`/`CRIT`, or one is on file and `scripts/check-gio-v1.mjs` does not name its file yet), FAIL (the adapter reads no venue name from an in-play landing document), PASS (read and named, so its rows run on every push). Verify by hand: `node scripts/verify-staged-items.mjs` reads the files only for this check, or `node --input-type=module -e` over `nhlGioLivePayload` as in section 12. Until then the live branch of the adapter is the cache TTL and the not-started shape, and an in-play landing document may hold fields the adapter has not seen.
3. **NHL playoffs.** `postseason_games` is not read by the identity lookup. Unblocked by a playoff game existing (April). Until then an NHL playoff game answers `identity.espn: 'none'` and still gets the native fields.
4. **Phase 3** (BSD soccer fallback), **Phase 4** (the laboratory's second assembler `scripts/gio-lib.mjs` mirrors the relay's extractors and does not know `identity`, `provenance.groups`, `sources.nhl`; it must be brought level after the deploy) and **Phase 5** (live verification of one NHL and one soccer game with ESPN deliberately unavailable). **Open design question for Phase 5:** an NHL game for a date the archive has no twin for gives a natural native-only GIO (`identity.espn: 'none'`, a real observation); a game that does have an ESPN id needs a Worker-side switch that makes the ESPN summary `not_attempted`, and soccer needs one regardless. The switch is a source change, so it is proposed to the owner, not added unasked.
5. **Open owner decisions, unanswered, not blocking Phase 2:** NHL slate reaching past `scoreboard/now` (findings: empty for 12-07 to 12-11); BSD `unavailable_players` as `injuriesCount` for soccer; `venue.indoor` for football; widening `espnSummaryAllowed`; an evening-ET sweep for state `live`; the BSD odds refusal's reach over the GIO `market`.

## 9. Integration state (Rule 65) and consumers audited (Rule 70)

- **Relay contract:** `GET /v2/gio?sport=<sport>&date=<YYYY-MM-DD>&event=<ESPN event id | slate id | NHL game id>`, `field.gio.v1`; added fields `identity`, `provenance.groups`, `provenance.sources.nhl`; TTL 30 s live, 300 s otherwise. DEPLOYED 2026-12-15 21:10Z and read live for one NHL game with no ESPN id and one with a twin (section 15); the in-play shape stays staged (`nhl_gio_live_shape`).
- **Client consumer:** `jubilant-bassoon/prototype.html` reads `provenance.sources.slate|context|summary` by name (line 1781) and asks with `event=<game.espnEventId>`, so an NHL game without one is still named as such there; unchanged and out of scope until the relay contract is stable. READ by grep and read, not run.
- **Others read:** field-laboratory `scripts/check-gio-live.mjs` checks the three `sources` by name; `gio-breadth-sweep-lib.mjs` reads `sources` as one object; `jubilant-bassoon/scripts/check-prototype-gio.mjs` builds its own mocks. None enumerates keys, so the added keys change none of them (READ). **field-tonight has no GIO consumer** (`grep -rn 'v2/gio\|gio.v1'` finds nothing); an earlier belief in this session that it had a `Gio.fs` decoder was wrong and is corrected in `docs/CC-CMD-2026-12-14-v2-gio-route.md`.
- **Known mismatch:** none open at the contract level. **Byte-identity (Rule 86):** the relay's `CONTRACTS.md` has changed and the client's has not. At push time the client copy is made identical **first or in the same step**; on the last push the relay moved first and the relay's `CONTRACTS.md identity check` went red until the client caught up (the check compares the two repos' `main`).

## 10. Phase 2 against the handoff's workstreams (existing / implemented / tested / live-verified / deployed)

| workstream | existing | implemented | tested (here) | live-verified | deployed |
|---|---|---|---|---|---|
| A, sport-independent identity lookup for NHL | `espnEventId` on the slate for ESPN-sourced sports | `gio-identity.js` read-time twin; bare NHL id accepted | 99-row guard, 54 mutations | **yes, for NHL**: a future-date game answered `identity.espn: none`, `espnEventId: null`; today's game answered `archive_twin` with its ESPN id (section 15) | **yes** |
| B, NHL-native adapter | the NHL landing fetch in `handleV2Games`; the NHL slate | `gio-nhl.js` landing + right-rail | N1–N9 over 6 real games | **yes, for a game not started**: venue and city, US broadcasts and the season series read from `nhl_native`; in-play shape NOT VERIFIED | **yes** |
| C, BSD soccer fallback | `bsd-game-join.js`, archive `bsd_event_id` | **not started** | none | none | none |
| D, provenance semantics | `provenance.sources.*` | `provenance.groups`, four states | A1–A5, R10, R11 | **yes, for NHL**: all nine groups present with a state on both reads; `market` and `injuries` `not_attempted` on the native-only read | **yes** |

The handoff's 13-item final report is not written yet: it is due when Phase 5 is done, and these Phase 2 labels feed it.

## 11. Run log (artifacts)

- Guard rows, this session: `check-gio-v1 PASS`, 99 rows, exit 0. Mutations: `54 of 54 caught`, exit 0.
- Base for comparison: worktree at `1c429f1`: 51 rows, `24 of 24 caught`.
- `mutate-cbbd-proxy`: as in the gate table, 433 of 433 caught in four shards; the single-process run needs more than 900 s on this sandbox when other jobs run, so the CI step (which runs it unsharded) was not reproduced here and is read on the first push.
- Committed fixtures: the three files in section 2.

## 12. The deploy stopped on my own STAGED claim, and what fixed it (Rule 77)

The push of 2026-12-15 (relay `main`, tip `38f4825`) triggered `Deploy RELAY Worker` (run 49624534671) and `Repo guards` (run 49624534616). `Repo guards` step 15, "a staged claim names a verifier that exists and runs (the deploy job's own gate, at push time)", failed at 19:15:07Z; the same gate sits in the deploy job at `deploy.yml` line 1646, before the `wrangler-action` step at line 1682, so the deploy would have stopped there with nothing deployed (the same stop as run 44761140537 on 2026-11-20). I cancelled run 49624534671 while it was still in an earlier step.

**Cause, mine:** `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 9 carried `**STAGED (Rule 74):**` over three items and no verifier tag. I wrote section 9 after the 387-command gate pass in section 6, and re-ran only `check-doc-citations` after the docs edits, not `staged-verifier-check.mjs`. Reproduced locally first: `node scripts/staged-verifier-check.mjs` exit 1, `1 staged claim(s) name NO verifier`, then fixed and `exit 0`.

**Fix (the repo's own route, not a relabel):** only item 1 is a staged verification (a future event nothing was re-evaluating). It now has an executor:
- `nhlGioLiveShape`, `nhlGioLivePayload`, `nhlGioNativeFiles` in `scripts/staged-verdicts.mjs` (a verdict over the committed captures and the guard's source; `mustFailOn` and a clean payload declared); registered as `nhl_gio_live_shape`.
- check 21 in `scripts/verify-staged-items.mjs` (`EXPECTED_CHECKS` 20 to 21, the pinned count raised in `staged-verdicts-check.mjs` and in the five older `mutate-staged-verdicts-*.mjs` scripts, whose anchors moved with it; the fifa executor slice now ends at check 21's header).
- a section in `scripts/staged-verdicts-check.mjs` (the payload builder over the two real captures and SYNTHETIC in-play captures, every state the verdict reaches, the executor block run against stand-ins, the claim's tag, the deploy step): 598 rows pass (569 before).
- `scripts/mutate-staged-verdicts-nhl-live-shape.mjs`: 24 of 24 mutations caught, and a `deploy.yml` step that runs it. The five older mutate scripts re-run on the changed tree: 24 of 24, 28 of 28, 27 of 27, 122 of 122, 21 of 21.
- the claim now carries `**STAGED** (verifier: nhl_gio_live_shape @ relay/staged-verification.yml)`. Items 2 (playoffs, a limit) and 3 (production behaviour, Phase 5's done condition) are written as "Limits and open work, not staged": neither is a verification waiting on an event with an owner to build, and the gate says so in the claim's own words.

**Real payload on the real outbox (read 2026-12-15):** `{"artifacts":2,"liveGames":0,"readable":0,"liveFile":"","guardNamesIt":false}`, verdict `PENDING — none of the 2 NHL capture(s) on file holds a game in play`.

**Coverage said plainly (Rule 91):** the executor block was run here against stand-ins for `readdirSync`/`readFileSync`; the whole `verify-staged-items.mjs` (D1 and the live relay for the other 20 checks) was not run here and runs in `staged-verification.yml` on its schedule. The in-play verdict has never seen a real in-play document.

## 13. The unblocking event is scheduled (Rule 87 task 3, "Automate follow-ups")

Section 12 gave the in-play item an executor; the event it waits for was still "someone dispatches the capture while a game is in play". It is now automated, in `scripts/nhl-gio-fixture-capture.mjs` and `.github/workflows/nhl-gio-fixture-capture.yml` (no `src/**`, so no deploy):

- `--when-live`: `shouldCapture(scoreboard, { liveOnFile })` and `liveCaptureOnFile()` (the verdict's own payload builder with no guard text, so the two cannot disagree about what counts as in play). A scheduled run stops before any network read once a capture of a game in play is on file; otherwise it reads the scoreboard once and writes nothing on a night with no game in play.
- the workflow: `schedule: cron '15 1,3 * 10-12,1-6 *'` (01:15 UTC, an Eastern game in its second period; 03:15 UTC, a Pacific one), October to June. A scheduled run runs the self-test, captures with `--when-live`, skips the ESPN step (dispatch only), and commits only when it wrote a file. Cost: two short jobs a night in season; after the capture lands they stop at the first line, and the verdict's PASS says the two cron lines can be removed.
- **Mutation proof (Rule 90), ad hoc, anchors unique and applied, file restored byte-identical after:** self-test rows N9 to N17 (17 of 17 pass; N14 to N16 build capture directories, one SYNTHETIC in-play capture and one whose landing answered 500); 8 of 8 mutations caught (on-file stop ignored: N12; CRIT not in play: N10; wrong no-game reason: N11; a night with no game captures: N11 N13; nothing ever on file: N15; flag not passed: N17; a missing scoreboard throws: crash; a failed landing counted as a capture: N16). The mutation table is not committed as a script (the capture script's own earlier mutations were not either); the rows are.
- **Not proved here:** the scheduled run itself. `schedule:` events fire from the default branch on GitHub's clock, and a manual `workflow_dispatch` runs the non-schedule branch of the step (it passes no `--when-live`). The first scheduled run after 01:15 UTC is the proof, and its log says either `capturing: N game(s) in play` or `nothing captured: no game is in play`. `check-workflow-if-eval` and `workflow-yaml-check` pass on the file (43 of 277 workflows now declare a schedule, 43 of 44 root jobs run on it, the 1 skipped predates this change).
- the verdict's PASS now says the schedule can be removed; `staged-verdicts-check.mjs` 600 rows pass and `mutate-staged-verdicts-nhl-live-shape.mjs` catches 26 of 26 (two new: PASS without the removal sentence, and the capture workflow without its schedule).

## 14. The second deploy stopped on another mutate script that my change moved (Rule 77)

`Deploy RELAY Worker` run 49630956211 (dispatched on `9c0163e`) passed every gate except one and stopped before the Worker step: "the file-reading staged verdicts are mutation-tested", `node scripts/mutate-staged-verdicts-vendor-watch.mjs`. `Repo guards` run 49630916268 on the same tree was green. Reproduced locally first: `35 of 37 mutations caught`, `FAIL C10` and `FAIL C11`, "anchor matched 2 times, expected 1: NOTHING MUTATED".

**Cause, mine:** that script anchors on the text `Z\.json$/.test(f)).sort()` in `cflAbortArtifactFiles`, and `nhlGioNativeFiles` in the same module ended with the identical text, so the anchor was no longer unique. In section 12 I re-ran five of the staged-verdict mutate scripts, found by memory of the ones I had edited; `deploy.yml` runs seven, and `vendor-watch` was not among the five. The list should have come from `grep -n 'mutate-staged' .github/workflows/deploy.yml`, not from recall.

**Fix:** `nhlGioNativeFiles` now filters with a named regex (`NHL_NATIVE_FILE.test(f)`), so the anchor is unique again. All seven re-run on the fixed tree: vendor-watch 37 of 37, nhl-live-shape 26 of 26, cfb-seeder-note 24 of 24, fifa-rankings 28 of 28, late-deficit 27 of 27, uefa-history 21 of 21, nba-oncourt 122 of 122. `staged-verdicts-check.mjs` 600 rows pass. `watch-odds-daily-vs-vendor.mjs --self-test` and `check-refusal-streak.mjs`, the other two files that read the verdicts module, pass.

## 15. The live read of the deployed route (Rule 87 task 3, Rule 89; read 2026-12-15 21:10Z to 21:13Z)

Deploy `49639168074` (dispatched on `db0eb44`) succeeded, both jobs (`deploy`, `verify`), 21:10:06Z. The route and the NHL read were then read by two runner workflows, not by this sandbox (the sandbox cannot reach `*.workers.dev`).

- **The route is live:** `v2-gio-live-verify.yml`, run 49648170429, `success`; artifact `outbox/v2-gio-live-verify-latest.json`: `GET /v2/gio` with no query answers 400 `missing required params: sport, date, event`, stamped `/v2/gio`, manifest `2026-12-15T02:45:15.106Z`.
- **NHL read, new workflow `v2-gio-nhl-live-verify.yml` (`9c32683`, fixed in `9e0bad3`):** the first run, 49648176495 on the deployed relay, was RED on one check, and the defect was the verifier's: it asserted `context.injuriesCount` is a number (written from recall, not probed), where `CONTRACTS.md` and `extractInjuriesCount` say `{away, home}` and the relay served `{away: 2, home: 4}`. Fixed, the bare number and the negative and one-sided counts became failing cases (28 answers; 32 mutations, 32 caught), and the run 49648588284 on `9e0bad3` is `ok: true` with no check false.
- **What that artifact shows (coverage: read 2 slates, 19 games on them, and 2 GIOs, 1 of them with no ESPN id):**
  - `nhl:2026020551`, 2026-12-17, state `pre`, no archive row: `identity.espn: none`, `espnEventId: null`, `sources.summary: unavailable`, `sources.nhl: ok`; venue `TD Garden` / `Boston` (name from `slate`, city from `nhl_native`); broadcast from `nhl_native` (US); series `STL leads series 1-0` from `nhl_native`; `market` and `injuries` groups `not_attempted`; `market: null`, `injuriesCount: null`, `venue.indoor: null`, scores null, `linescores` `not_applicable`. No zero was served for an absent value.
  - `nhl:2026020536`, 2026-12-15, state `pre`: `identity.espn: archive_twin`, `espnEventId: 401892931`, summary `ok`, venue and city from `espn_summary`, `injuriesCount {away: 1, home: 4}`, market object, series from `espn_summary`, brief from `archive`.
- **Not covered, said where it is read (Rule 91):** two of the 19 slate games were read. No game in play (the live shape stays staged; the scheduled capture is the unblock). A game with an ESPN id and ESPN deliberately switched off: not read (the Worker has no switch, an owner decision). Soccer: not built. The playoffs path is unread (`postseason_games`).
- **My earlier expectation that the venue name would come from `nhl_native` was wrong:** the slate game already carries `venue`, and `firstPresent` ranks `slate` above `nhl_native`, so the name is `slate` and only the city is `nhl_native`. The check asserts a named source from the allowed set, not a particular one.
- **Sandbox boundary:** all live reads here were made by GitHub runners; this container reads `/v2/games` through the Handoff tool and nothing else of the Worker.
