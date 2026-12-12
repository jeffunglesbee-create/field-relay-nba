# Session 2026-12-12 (night, second part) — the `/cbbd/*` route is deleted on the owner's order

**Scope:** one order. The owner answered "Delete the /cbbd/* route" (2026-12-12), after a "leave" answer earlier the same night. Everything below follows from deleting that route and nothing else: the route block, its manifest entry, its gate, its live verifier, the two runner workflows whose only subject it was, and the text that described it. The key, the cache, the limiter and the board's values stay.
**Branch:** `main`.
**Earlier part of the session:** `outbox/cc-session-2026-12-12-cbbd-key-checks.md` (the key's value is in no repository's history; the owner's questions).
**Contract and ruling records:** `CONTRACTS.md` (section "GET /cbbd/<path> — REMOVED"), `docs/CC-CMD-2026-12-02-cbb-client-step-2.md` ("Order 2026-12-12 ... SUPERSEDES the ruling above"), relay `CLAUDE.md` ("What NOT to do").

## Result (answer first)

**Done condition met on the deployed relay.** A runner read of `GET /cbbd/conferences` returns **403, body `Path not allowed`, `X-RELAY-Error: path-not-whitelisted`**, both WITH the admin bearer (`cbbd-route-gone-admin`) and WITHOUT it (`cbbd-route-gone-anonymous`), in three runs of `cbb-live-verify.yml` (48930571271, 48930704436, 48930854266; artifacts `outbox/cbb-live-verify-20261212T042525Z.json`, `...T042649Z.json`, `...T042829Z.json`). `key-in-no-response` passed in all three (5 responses, 5 spellings of 2 secrets).

**Two of those three runs ended red, for checks that are not the route's** (listed under "Open"): `v2-archive-seeded` on 2026-12-11 (5 finished games with no score in the archive; twice, 1.5 minutes apart) and `v2-query-discriminates` on 2026-12-10. The 2026-12-10 run's `v2-archive-seeded` passed (19 rows, every finished game scored). The first run (2026-12-11) was 14 of 15.

**The first push was red and nothing deployed from it.** `05c98f30c` failed `deploy.yml` (48924268179) and `guards.yml` (48924268124) at "No absence-collapse site appears beyond the baseline": my `MUTANT_SHARD` line in `scripts/mutate-cbbd-proxy.mjs` was a 57th `|| ''` site against a baseline of 56. Fixed in `d056239cd` (an unset variable is the full run; a malformed one exits 2). `guards.yml` for `d056239cd` (48924411744): success. `deploy.yml` re-dispatched on `d056239cd` (48926917607): success, including "Deploy to Cloudflare Workers" and "the routes this deploy touched still answer". The deploy from `05c98f30c` never reached the publish step; the Worker was updated by run 48926917607.

## What changed, per commit

| repo | commit | what |
|---|---|---|
| relay | `b7568dc1d` | the route, its manifest entry, its gate (R26, R26b, R26c, R1e; R25 deleted), its live verifier, the sinks and commit-step checks, the retirement of two scripts and two workflows, the comments, CONTRACTS.md, census and view. 28 files |
| relay | `05c98f30c` | docs: the CC-CMD supersession and relay CLAUDE.md. (This is also the head of the first push: red, see Result.) |
| relay | `d056239cd` | fix: the shard switch of `scripts/mutate-cbbd-proxy.mjs` (the `|| ''` the ratchet counted) |
| jubilant-bassoon | `aa1d4b94` | CONTRACTS.md, byte-identical with the relay's (`cmp`). Committed on a local `main` because the client's pre-commit hook refuses any other branch; its pre-push ratchet read the relay at `d056239cd` and passed |
| relay | this document and the HANDOFF entry | the commit that carries them |

Retired (git rm): `scripts/cbbd-limiter-verify.mjs`, `scripts/mutate-cbbd-limiter-verify.mjs`, `.github/workflows/cbbd-limiter-verify.yml`, `scripts/cbb-board-probe.mjs`, `.github/workflows/cbb-board-probe.yml`. Their records in `outbox/` stay as recorded. Three comments in other workflows that said "as cbbd-limiter-verify.yml calls it" now say "as the other runner probes call it" (`datamuse-egress-probe.yml`, `gamedo-cors-verify.yml`, `secret-history-scan.yml`).

## Premises tried to be refuted before building (Rule 100)

| premise | the one command | result |
|---|---|---|
| nothing outside this repository calls `/cbbd` | `git grep -I -l "/cbbd"` in all five repositories, excluding `docs/`, `outbox/` and `HANDOFF.md` | field-laboratory, field-tonight, field-playground: no hits. jubilant-bassoon: `CONTRACTS.md` only (its byte-identical copy of the contract). Relay: the files this change edits |
| the gate can tell a route that is there from one that is not | the NEW assertions (R26, R26b, R26c, R1e) run against the UNCHANGED source, before the route was removed | 490 of 507 passed; exactly 17 failed (11 R26, 5 R26b, R1e). Red on purpose, then green after the removal |
| removing the route leaves the manifest consistent | `node scripts/check-route-provenance.mjs` on the route-less tree | first FAIL: `1 unmapped: /cbbd/` from the committed census (`outbox/provenance-census-latest.json`, regenerated only by the daily workflow). Regenerated and committed with the code, as `/bdl` did. Then PASS, 190 routes mapped, 188 with a declared source |
| the declared-source check still means something without the route | the same check on the route-less tree with the check unchanged | FAIL: `2 named but absent: /v2/ -> api.collegebasketballdata.com; /v2/games -> ...`. The host had been "present" only through a COMMENT in the deleted block |
| widening that check makes it right | inject a bogus host into the manifest and run the widened check | first version PASSED the bogus host (it read `src/route-provenance.js`, which holds every declared host). Fixed by excluding that file; then `1 named but absent: /bogus-probe/ -> no-such-host.invalid` |
| the catch-all's answer is what the order's consumers will see | read `src/index.js` at the end of the fetch handler, then run it | 403, body `Path not allowed`, `X-RELAY-Error: path-not-whitelisted` (R26 through the real worker, 11 cases) |

## What was run, with the numbers

| what | result |
|---|---|
| `scripts/check-cbbd-proxy.mjs` on the final source | **514 of 514** |
| `scripts/mutate-cbbd-proxy.mjs`, 8 shards in parallel on the final source | **419 of 419 caught**, 0 survived, 0 harness errors, 0 not applied (53/53/53/52/52/52/52/52). Manual run with the bearer-gated route restored: 16 assertions fail, ids `R26` and `R26b` only |
| `scripts/cbb-live-verify.mjs --self-test`; `scripts/mutate-cbb-live-verify.mjs` | 248 of 248; **121 of 121 caught** |
| `scripts/check-cbb-sinks.mjs`; `scripts/mutate-cbb-sinks.mjs` | 38 of 38; 81 mutations: 73 caught, 8 proven equivalent, 0 survived, 0 not applied |
| `scripts/check-cbb-commit-step.mjs`; `scripts/mutate-cbb-commit-step.mjs` | 20 of 20 (two workflows now); 26 of 26 caught |
| `scripts/check-cfbd-board.mjs`; `scripts/mutate-cfbd-board.mjs` | 57 of 57; 51 of 51 caught |
| `scripts/check-cfb-sinks.mjs`; `scripts/mutate-cfb-sinks.mjs` | 13 of 13; 12 of 12 caught |
| `scripts/check-route-provenance.mjs`; `scripts/mutate-route-provenance-truncation.mjs` (clean tree) | PASS (190 routes, 188 with a declared source); 4 mutations, PASS |
| `scripts/mutate-workflow-timeouts.mjs` | 28 of 28 caught |
| `check-no-bdl`, `check-exposed-secrets`, `check-no-literal-secret-writes`, `check-relay-secret-gates`, `check-courier-sync-uses-secrets`, `check-workflow-if-eval`, `check-workflow-timeouts`, `check-kv-provenance`, `check-provenance-stamp-stability`, `check-commit-skip-prose` | all exit 0 |
| `scripts/absence-collapse-ratchet.sh` after `d056239cd` | `ratchet OK`; before it, CI read `[|| ''] 57 > baseline 56` |
| CI: `CONTRACTS.md identity check` | relay push run 48924268115 FAILED (the client copy had not landed yet: the window between the two pushes); client run 48924476896 success; relay re-dispatch 48926289124 success at `d056239cd` |

Not run locally, run only in CI: the deploy.yml steps outside this change's reach (hundreds of them); the guards.yml run for `d056239cd` is the evidence for those.

## Mistakes in the work, recorded

- **A stale mutation process.** An unsharded run of `scripts/mutate-cbbd-proxy.mjs` (pid 3168, started at 03:01Z) survived the kill I thought I had made earlier and was still creating `src/.mutant-tree-*` directories (115 of them) at 03:10Z. Found by `ps` before trusting any tree-dependent result; killed with SIGKILL, its trees removed (they are gitignored). The shard results below were started after it was gone.
- **A stub mode list that still named the old mode.** After renaming the sinks check's `short` mode to `routeback`, S15 failed with three extra checks (`v2-archive-seeded`, `v2-ids-match-espn`, `v2-query-discriminates`) because the ESPN half of the stub (`evs0`, line 61) still listed `short`. Found by reading the S15 got/want, not by assumption; fixed; the check ran 38 of 38.
- **A provider token in my own contract text.** My first CONTRACTS wording named the removed provider's route as a comparison. `scripts/check-no-bdl.mjs` failed on it (`CONTRACTS.md:1378 [route]`); reworded, guard PASS in both repositories.
- **An unverified sentence in a workflow header.** I wrote that a count "was measured through the route on 2026-12-02 (outbox/cbb-live-verify-latest.txt)" without having read that file; removed before commit and replaced with "this header states no count for them".
- **Over-broad filter.** Dropping every live-verify case that matched `source-stamped` also dropped 'the board route is unmapped' (`v2-source-stamped`), which left the mutant 'board stamp ignored' uncaught. Found by the mutation run; the case is restored.

## Verified end to end vs not

**Verified on the deployed relay (runner, 2026-12-12 04:2xZ, `cbb-live-verify.yml`):** the route answers the catch-all's 403 with and without the bearer; no secret appears in any of 5 responses; the board (`/v2/games?sport=cbb`) still serves `cbbd` values (`v2-cbbd-values`: envelope ok, 34 sides, 31 joined, credit exact; 2026-12-11) and still matches ESPN's 17 events (`v2-ids-match-espn`).

**Not verified:** (1) CFBD's board on the deployed relay (`cfb-live-verify.yml` was not run; the sandbox gate `check-cfbd-board` 57 of 57 and its 51 mutants cover it over stubs). (2) The limiter and cache on the deployed relay: their live proofs went with the route (see the CC-CMD). (3) `drive-upload-outbox.yml` delivery of this document, which is read after the commit that carries it.

## Open, with unblock criteria (Rule 74)

1. **`v2-archive-seeded` on 2026-12-11: 5 finished games with no score in the archive** (ESPN ids 401917566, 401906856, 401924923, 401911402, 401909803), identical in two reads 1.5 minutes apart, 04:25Z and 04:26Z (23:25 ET). Premise tested: a diff of `src/` between the pre-change deploy (`231aea2ba`) and `d056239cd` touches only `src/index.js` (the route block, one import line, one comment), `src/cbbd.js` and `src/cfbd.js` (comments), `src/route-provenance.js`; `git diff ... -- src/index.js` has 0 added or removed lines matching archive, cbb_games, finaliz or score, and `src/cbb-archive.js` is not in the diff. So this change does not touch the archive path. What it IS is not established: the 2026-12-10 run read every finished game scored, so a lag of the scoring write after late finishes is the candidate, not a finding. Unblock: re-run `cbb-live-verify.yml` with `date=2026-12-11` after the next archive cycle; if the same five ids are still unscored, it is a defect of the archive writer, for its own CC-CMD (BUILD-ON-A: search `docs/CC-CMD-2026-12-0*-cbb-*` first).
   **Resolved at 07:15Z (the scheduled re-read, run 48944997743): not lag, and not this change; a mechanism.** The same ids were still unscored at 07:05Z, now 8 of 17 (the five earlier ones plus three that finished since). Read from the archive itself: no `cbb_games` row dated 12-05 to 12-12 has a `finalized_at` after `2026-12-12 02:30:26`, and on 12-09 and 12-10 every game tipping at 01:00Z or later was stamped `10:00:24`/`10:00:26` the next morning. `seedCbbArchive` is called only from `handleJournalismCycle`, after the `isLiveHours = hour >= 10 || hour <= 2` gate (UTC), so for UTC 03:00 to 09:59 it does not run. That gate is a ruled, deliberate one (`docs/CC-CMD-2026-07-16-dead-hours-bypass.md`) and is untouched. Finding, premises, three options for the owner and the verify commands are in `docs/CC-CMD-2026-12-02-cbb-client-step-2.md`, section "Update 2026-12-12, 07:15Z". The mechanism is a code read plus the rows; the gate was not mutated. **Prediction tested at 10:26Z and held:** the eight rows are stamped `2026-12-12 10:00:26`, all 17 are scored, and `cbb-live-verify.yml` run 48963089799 (`date=2026-12-11`) read 15 of 15 green including `v2-archive-seeded` (consistent with the gate as the cause, not a proof of it).
2. **`v2-query-discriminates` on 2026-12-10** failed while `cbbd-route-gone-*`, `v2-ids-match-espn` and `v2-archive-seeded` passed. Its own text (read in `outbox/cbb-live-verify-20261212T042829Z.json`): "ESPN default board 19 vs groups=50&limit=400 19: NOT PROVEN, this day cannot tell a relay that kept the query from one that dropped it; dispatch on a day with a bigger slate". The check cannot be satisfied on a day when ESPN's two boards are equal in size; it is not about the relay. Not changed. Its 2026-12-11 reading (default 1 against 17) passed.
3. The owner's two open decisions from the earlier part of the session are unchanged: whether the exposed PAT of codex incident `exposed-pat-pre-rule80-history` was rotated, and whether a cache expiry serves a visibly stale value or a named failure.

## Carried findings (not changed: Rule 69; recorded so a CC-CMD can take them)

- `scripts/check-handoff-current.mjs` reads a stale HEAD line (see the earlier session doc). Unchanged here.
- `cors0` and the `EXPOSE` list in `cbbdServe` are kept because every caller now passes `{}` and mutants for them stay caught. Deleting both is a change nobody asked for.
