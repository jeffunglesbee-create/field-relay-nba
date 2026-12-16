# Session 2026-12-16: who is unavailable, per side (injuries, suspensions, named players with BSD's reasons) in `field.gio.v1`

Rule 67 session doc. Route CC-CMD: `docs/CC-CMD-2026-12-14-v2-gio-route.md` (section 13 records this, BUILD-ON-A). Companion records: field-laboratory `outbox/cc-session-2026-12-16-gio-unavailable-players-lab.md`, jubilant-bassoon `outbox/cc-session-2026-12-16-gio-unavailable-players-client.md`.

**State when this was written: BUILT AND TESTED LOCALLY IN THREE REPOSITORIES; NOTHING IS PUSHED, DEPLOYED OR READ LIVE.** HEAD of this repository is `89bb0b5` with the work uncommitted. The push waits for the owner's approval (the order of work is in section 6).

## 1. The owner's direction

After the values probe (`outbox/cc-session-2026-12-16-bsd-unavailable-values-probe.md`: `status` exactly `injured` 124 and `suspended` 4 over 128 entries) and a round of options a to d, the owner, 2026-12-16: "It seems like we're avoiding option b which should have a consumer found or built. We need injuries and suspensions per side. We need suspensionscount. We I'll need the player names and free-text reasons". So: per-side `injuriesCount`, per-side `suspensionsCount`, and a per-side named list carrying BSD's free-text reason, each with a consumer found or built (Rule 63).

## 2. What was built (relay, uncommitted)

| file | change |
|---|---|
| `src/gio-bsd.js` | `bsdLineupState`, `bsdLineupsTtl`, `extractBsdUnavailable({ body, bsdEventId })` (counts by the EXACT status word `injured` / `suspended`; any other status is listed verbatim and counted in neither, `uncounted`; an entry with no `name` and no `short_name` is dropped, `dropped`; reason is BSD's text verbatim, null when absent or blank), `fetchBsdLineups` (edge-cached with the state's horizon: 3600 s confirmed, 120 s predicted, otherwise no-store; never throws; a body about another event is `event_mismatch`) |
| `src/gio-v1.js` | `assembleGioV1` takes `bsdLineups`; BSD ranks first for `context.injuriesCount` (ESPN's count stands in only when BSD gave no usable entry, with names and suspensions null); new `context.suspensionsCount` and `context.unavailablePlayers`; the injuries group carries `source: "bsd"`, `lineupStatus` and `beta` (together, never defaulted to either of predicted or confirmed), or the reason BSD gave nothing (`lineups_unavailable`, `event_mismatch`, `no_unavailable_players`, `no_entries`), and `uncounted` / `dropped` only when positive; `provenance.sources.bsd` is now present whenever BSD was asked for the venue and/or the lineups; the route starts the lineups read in parallel with the summary for a soccer game whose archive row stores a BSD id |
| `scripts/check-gio-v1.mjs` | 156 rows (139 before this work; 108 mutations before, 141 now) |
| `CONTRACTS.md` | the three fields, the group's fields, the cost, and the orientation premise marked UNVERIFIED; byte-identical copy in jubilant-bassoon (Rule 86) |
| `outbox/fixture-bsd-lineups-captures-2026-10-11.json` | the two real lineups bodies the rows run against (confirmed event 5327, predicted event 220230), verbatim; sha256 equal to field-laboratory `data/lineups-*.json` |
| `scripts/v2-gio-soccer-live-verify.mjs` and its mutation script | the live verifier reads the new fields (section 4) |
| `scripts/bsd-unavailable-orientation-probe.mjs`, its mutation script, `.github/workflows/bsd-unavailable-orientation-probe.yml` | the probe of the one premise nobody has measured (section 5) |

**Decisions taken, and the one that changes an earlier recommendation:** (a) the lists are served in EVERY lineup state, predicted included: an injury is an injury either way, and the state travels beside it so a consumer can say "predicted"; my earlier recommendation was to hold them back until the lineup was confirmed, and the owner's ask for names and reasons made that the wrong default. (b) ESPN sports are unchanged: for NBA and NHL `injuriesCount` is ESPN's count and the names and suspensions are null (no source of names is wired for them; whether ESPN's summary could supply them was not probed here). (c) "Not stated is not zero" is kept: when BSD's lists hold no usable entry all three fields are null, because BSD does not say whether an empty list means none or not reported (21 of 52 answers had the containers and no entry; 9 of 23 finished games had entries); once one entry exists a side with none reads 0 and []. (d) The player's BSD id is not served: nothing reads it.

**Cost (Rule 78):** one BSD call per soccer game with a stored BSD id per 120 s (predicted) or 3600 s (confirmed) through the edge cache, plus the venue calls when the venue is still empty. Football is free on BSD; the ceiling is its documented 10 requests per second per IP. Pull only (Rule A): nothing is pushed, watched or diffed. No cron, binding or route changed.

**Consumers (Rule 63):** the client's `prototype.html` Story Portal (`renderPortalGio`: `Injuries: <away> n · <home> n`, `Suspensions: ...`, `Unavailable · <lineup state>`, one row per player `TEAM · name · status · reason`, every string through `escapeHtml`, the reason omitted when null; the old "Listed Injuries" line only when no list); the laboratory's existing `Lineups` view (`src/Lineups.fs`, `LineupsView.fs`) reads the same BSD document and is unchanged. The rulings of the three older BSD-lineups CC-CMDs (`2026-10-10-bsd-measure-before-building`, `2026-10-10-bsd-predicted-lineups`, `2026-10-11-predicted-xi-render-decision`) were read and none is undone: `lineup_status` and `beta` are never dropped, the four lineup states are never collapsed, Rule A holds, the unavailable list sits beside the XI, and an absent reason renders no reason.

## 3. Verified here, and with what

| claim | artifact |
|---|---|
| the route's rows pass | `node scripts/check-gio-v1.mjs`: **156 rows**, PASS |
| the rows can fail | `node scripts/check-gio-v1.mjs --mutate`: **141 of 141 caught** (baseline green first; each anchor unique, applied and parsed) |
| the guards | `check-no-bdl` 0 hits, `check-imports-resolve` 68 modules / 0 unresolved, `check-route-provenance` 193 routes mapped, `check-no-fabricated-values`, `check-bsd-field-absence`, `bsd-param-guard`, `check-route-shadowing` 0 suspicious, `workflow-yaml-check` 282 files / 0 failing |
| the laboratory's mirror agrees | `node scripts/check-gio-parity.mjs --relay-src ../field-relay-nba`: PASS, **170 of 170 cases**, 61 of 61 coverage floors, `identity.bsd` 248 of 248, `venue.indoor` 62 of 62; `--self-test` 15 rows; `--mutate` **78 of 78** turned it red |
| the laboratory's live-shape check | `check-gio-live.mjs --self-test`: 52 of 52 defects named, 14 legitimate objects accepted |
| the laboratory's `mutation-check.mjs` | 38 new entries (25 `gio-check-unavail-*`, 13 `gio-level-unavail-*`) and 2 re-anchored, each run by id: PASS; `--anchors` 0 stale (2631 of 2634 checked); `--stranded` clean |
| the client consumer | `scripts/check-prototype-gio.mjs`: 29 of 29 rows, 20 of 20 mutants; `node smoke.js index.html` 1369 passed 0 failed; `check:no-bdl` exit 0 |

## 4. The live verifier, and a defect it had in its own logic

`scripts/v2-gio-soccer-live-verify.mjs` now has 13 read checks (new: `lineups_asked_for_a_stored_id`, `unavailable_fields_coherent`, which recounts the injury and suspension counts from the named list, per side), 5 control checks (new: `unavailable_absent`) and 4 run checks (new: `named_list_read_exists`). BSD lists nobody for most finals, so when the games read serve no list the verifier reads the other finals of the slates it already holds, one at a time, until one serves a list or 6 extra reads are spent (`MAX_LIST_SEARCH`); the coverage line prints how many reads carried a list and how many were extra (Rule 91). Self-test: **96 relay answers**, the exact red set asserted for every case.

**A real defect in the existing verifier, found by writing the new rows (not by the gates):** `bsd_source_follows_need` and `bsd_not_asked_when_espn_answered` would have gone RED against the new relay. They assumed BSD is asked only when ESPN's summary left the venue empty; the relay now asks BSD's lineups for every stored-id game, so `provenance.sources.bsd` is present on a game whose venue ESPN answered. The self-test's stub played the old relay, so it stayed green. Both checks were rewritten (BSD ok needs a list or a venue value of BSD's; BSD unavailable needs the lineups reason on the injuries group and nothing from BSD; a BSD venue reason or conflict on an ESPN-complete venue still means the venue was asked) and a "normal answer" case was added (stored game, lineups nothing, ESPN answered the venue: green).

**Mutation run of the verifier, and what it found:** the first run caught 126 of 156. The 30 survivors were not noise: 3 were clauses that could not fail (a key-presence test made redundant by the value test that follows it; removed from the verifier, not from the mutation list) and 27 were missing cases. Each was closed by a case whose exact red set was predicted before it ran (25 relay answers and 2 sub-cases of the list search, e.g. "a group that names BSD with no list in the body is not a list: the search goes on"), and one mutation was added (the context object). Second run: **154 of 154 caught.** The mutation script exits 2 on a non-unique anchor and on a mutation that did not apply.

## 5. The one premise nobody has measured (Rule 100), and the probe

**Premise:** `unavailable_players.home` in BSD's lineups document is the list for the EVENT's home team (and `.away` for its away team), and `lineups.home.team_id` is the event's `home_team_id`. An `unavailable_players` entry carries a player id, name, short name, status and reason, and no team id; the relay has no player route; so the route takes BSD's own key as the side. If the key were ever swapped, a home player would be named under the away side and published. Nothing here has measured it. **It is UNVERIFIED and is written so in CONTRACTS.md.** The events list's row shape was read live on 2026-12-16 through `probe_relay_route` on `/bsd/events/by-date?date=2026-12-14`, which the relay maps onto BSD's `/api/v2/events/?date_from=&date_to=` (the same listing the probe calls; 35 rows; each row carries `id`, `league_id`, `status`, `home_team_id`, `away_team_id`, `event_date`), and the recorded lineups bodies (`outbox/fixture-bsd-lineups-captures-2026-10-11.json`) carry `lineups.{home,away}.team_id` and `players[].id` / `substitutes[].id`; those two facts are what the probe is written against.

**The probe** (`scripts/bsd-unavailable-orientation-probe.mjs`, dispatch-only workflow, 79 of 80 calls, no secret in the repo): finished events of the last 21 days, leagues ranked by documents per team, the most recent events first; for each unavailable entry the player's team is read from OTHER sampled documents (the squads in the XI and on the bench), never from the document the entry sits in. Verdicts per entry: agree, contradict, both, undetermined. **Thresholds, fixed before any run:** HOLDS needs at least 10 documents, every document's lineups orientation agreeing, at least 5 agreeing entries with at least 2 on each side, and 0 contradictions; a swapped or foreign lineups document or any contradiction is REFUTED; anything else is UNMEASURED and fails the run. Controls: positive (a lineups answer that is 200 and about the event asked), negative (a nonexistent event does not answer 200), and a swap control (judged with the two teams of every event exchanged, every agreement must become a contradiction). The artifact records event ids, sides, verdict words and counts, no name and no player id. Coverage is printed beside the verdict (Rule 91).

Self-test **36 rows**; mutations **68 of 68 caught** (first run 67 of 68: the swap control could not be made to fail, so the judge is now injectable and a lopsided judge is a test row). **It has not been run against BSD** (the sandbox cannot reach `sports.bzzoiro.com`; the runner holds `BSD_API_TOKEN`).

## 6. NOT verified, NOT done, and what unblocks each (Rule 74)

| item | blocked by | unblocked when | exact verify |
|---|---|---|---|
| nothing of this is pushed | the owner's approval | the owner approves | order: relay (ATOMIC-A: the relay deploys first), then the deploy, then the live read, then the client, then the laboratory |
| the route is not deployed | the push | `deploy.yml` finishes on the push (it triggers on `src/**`) | `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs?per_page=5` shows `deploy.yml` success for the pushed SHA |
| no live read of the new fields | the deploy | the verifier is dispatched after it | `gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/v2-gio-soccer-live-verify.yml/dispatches -f ref=main`, then read `outbox/v2-gio-soccer-live-verify-latest.json`: `ok: true`, and its coverage line says how many reads carried a named list; a run whose reads carried none is red on `named_list_read_exists`, never green |
| the orientation premise | the push (the workflow must exist on `main`) | the probe is dispatched | `gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/bsd-unavailable-orientation-probe.yml/dispatches -f ref=main`, then read `outbox/bsd-unavailable-orientation-<stamp>.txt`: the first line after the header is `VERDICT: HOLDS`, `REFUTED` or the failure `UNMEASURED`; REFUTED means the route must swap or stop serving names, and CONTRACTS.md's orientation sentence is replaced by the result either way |
| the NHL and NBA lists | no source of names is wired for them | a separate owner decision (UNPROBED: whether ESPN's summary carries names and reasons for them) | out of scope here: the fields are null for those sports and say so |
| the indoor read of the earlier push | the scheduled check at 18:43Z | it runs | `outbox/cc-session-2026-12-16-gio-indoor-families.md` section 4 |

## 7. Commits planned (single concern each, Rule 4; none made)

1. relay `feat:` the lineups read and the three fields (`src/gio-bsd.js`, `src/gio-v1.js`, `scripts/check-gio-v1.mjs`, `CONTRACTS.md`, the fixture): triggers `deploy.yml`.
2. relay `ci:` the soccer live verifier reads the new fields (verifier and its mutation script).
3. relay `ci:` the orientation probe (script, its mutation script, the workflow).
4. relay `docs:` CC-CMD section 13, this doc, the HANDOFF entry (no skip directive on it, Rule 67).
5. jubilant-bassoon `feat:` the Story Portal renders the counts and the named list, with `CONTRACTS.md` byte-identical.
6. field-laboratory `feat:` the mirror (assembler, parity, live-shape check, mutations, records), then its held indoor commit.
