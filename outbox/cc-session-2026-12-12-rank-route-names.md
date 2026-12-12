# Session 2026-12-12 — the rank route finds Iran, USA and Congo DR (Task 6), the claim prose, the Task 5 decision

**Scope:** `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md` Task 6 and the staged claim `fifa_rankings_resolve`; `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md` Task 5 (decision recorded, comparison not built). Read-only against D1. **Nothing was written to or reset in D1.** D3 is decided (7 days, earlier); D4 is not decided here.
**Order:** the owner's "Go with Claude's best recommendations" and "And state what they are before building". The recommendations were stated in chat before the build. One was revised after reading the precedent (below).
**Branch:** `main`.

## HEAD progression (relay)

| commit | what |
|---|---|
| `3e144d82e` | `ci:` read-only probe of the team names the FIFA rankings table holds (`scripts/probe-fifa-rankings-names.mjs`, its workflow) |
| `909dc8d42` | the probe's artifact, committed by the runner (run 48975768361, 211 of 211 entries) |
| `7d4217dde` | `fix:` the rankings route finds Iran, USA and Congo DR through one tested lookup module |
| the docs commit that carries this file | CC-CMD Task 6 result, claim prose, Task 5 decision, this doc, HANDOFF |

## What was built (`7d4217dde`)

- `src/fifa-rank-lookup.js`: `FIFA_NAME_ALIASES` (six entries: cape verde, south korea, ivory coast, and the three added: iran to `ir iran`, united states to `usa`, dr congo to `congo dr`), `fifaTeamName(entry)`, `findFifaRankEntry(table, canonicalName)`. `src/index.js` imports them; its inline copy of the map and the lookup are gone (3 insertions, 19 deletions). Call chain: `/fifa-rankings/<team>` handler only, per request, KV-backed (`field:fifa-rankings:men`, 7-day TTL); the vendor is called only when the table is missing, which this change does not touch.
- `scripts/check-fifa-rank-names.mjs`: 26 checks; prints `COVERAGE: 50 of 50 names the backfill sends, against 211 of 211 table names`, and what it does not cover.
- `scripts/mutate-fifa-rank-names.mjs`: 18 mutations (A1-A7 aliases, L1-L4 lookup, R1-R4 route, F1 fixture, W1-W2 deploy wiring), **18 of 18 caught**, each anchor unique and applied. Run after `git add` (the harness refuses a dirty mutated file).
- `.github/workflows/deploy.yml`: two steps next to the rank-lookup verdict mutation step.
- Local gates on the final tree, all exit 0: `check-no-bdl`, `workflow-yaml-check`, `check-workflow-if-eval`, `check-workflow-timeouts`, `staged-verifier-check`, `cc-cmd-status-check`, `check-doc-citations`, `check-route-provenance`, `check-kv-provenance`, `check-imports-resolve`, `check-do-cors`, `check-no-fabricated-values`, `check-team-identity-collisions`, `check-captured-at-explicit`, `check-leagues-label-contract`, `check-route-shadowing`, `check-commit-skip-prose`.

## Verified on the deployed system

- **Before the change** (50 names, `probe_relay_route`): 46 answered 200; 404 for Congo DR, Iran, USA, United States.
- **Deploy run 48976203053:** the `deploy` job 192 of 192 steps success. The run's conclusion is `failure` because the `verify` job's step 8 (rule-registry check) read HTTP 401 from `api.github.com` with `RELAY_GH_PAT`; the PAT identity probe read that secret DEAD at 12:40Z (run 48975280294). Nine verify steps behind it were skipped and **did not run on this commit**: completion field list, went-to-OT live invariant, soccer league-label contract, `/pl/fixtures`, record-streak recompute and newspaper probe, three archive checks, Commit results. Not fixed here; the PAT is the owner's (the regenerated-PAT CC-CMD holds it).
- **After the change, all 50 names answer 200** with `ok:true`, an integer rank and `source:"kv"`. Iran: `{"ok":true,"rank":22,"points":1609.85,"team":"IR Iran","source":"kv"}`; the CC-CMD's done-condition assertion was evaluated on that body and passed. USA and United States: rank 16, team "USA". Congo DR: 41. Cape Verde: "Cabo Verde" 64. South Korea: "Korea Republic" 32. Ivory Coast: "Côte d'Ivoire" 31. Argentina: 2.
- **Probe re-dispatched** (`probe-soccer-keyevents-coverage.yml`, run 48980129713, `outbox/soccer-keyevents-coverage-20261212T133124Z.{json,log}`): arm B2 `rows with a rank for both sides 5` (4 before), B3 3, B1 0, no `INCOMPLETE` line. Belgium v Iran (event 760451): ranks 8 and 22, stored peak 70, current 70, pre-fix 70, stored arc equal to both readers' arcs.

## Premises refuted or corrected (Rule 100)

- **"Only Iran and United States are missing"** (my Task 6 filing): false. Congo DR also answered 404. Corrected in the CC-CMD.
- **"51 names, 47 answered 200"** (my miscount, in a pushed probe header and a chat line): the list is 50 distinct names, 46 answered 200. Caught by the new check's own assertion. The header is corrected in `7d4217dde`.
- **"Retire the claim and its tag"** (my first recommendation): revised after reading the precedent. `nba_oncourt_thresholds` keeps its `**STAGED** (verifier: ...)` tag after the verdict reads PASS, and the gates pin the tag. The bullet's prose now reads RESOLVED 2026-12-12; the tag is unchanged; the verdict is a daily read of the route. The verdict `fifa_rankings_resolve` PASS (run 48948674763) covers Argentina's route answer only. The 06:00Z scheduled run did not fire on 2026-12-12; that was reported and the read dispatched once.
- **"The Task 5 trigger is probably met continuously"** (my recommendation, citing 17 soccer finals NULL in the 7 days from 2026-12-04): not supported. Read 2026-12-12 in D1 (NULL finals since 2026-12-05 by sport): NHL 3, NBA 1, golf 1, soccer 0; `drama_arc LIKE '{%'` returned no row. The decision rests on the trigger being unobservable afterwards, not on that figure.

## Task 5 decision recorded (not built)

The trigger as worded is replaced: the read-only comparison (the client's reader against stored finals) is unblocked now, built in field-laboratory first (LAB-FIRST-A); the fix waits on a disagreement count above 0 and on the owner's choice between the client dropping soccer scoring and the client's soccer path getting the runner's protections.

## Open, none of it started

- The Task 5 comparison (cross-repo, field-laboratory first).
- Owner-gated: D4 (the 34 empty-series rows, the wider short-tally class, the 628 NotScored finals; Rule 45 / `'326`; counsel), the PAT secret, and the items listed in earlier HANDOFF entries.
- Untested: whether the 2026-07-05 table explains the +5 on Spain v Cape Verde; how long a soccer final waits NULL before the runner scores it.
- The nine skipped verify steps on `7d4217dde` stay unread until `RELAY_GH_PAT` is replaced and the verify job can run.
