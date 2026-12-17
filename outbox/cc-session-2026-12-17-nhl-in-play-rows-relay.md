# Session 2026-12-17: rows over the in-play NHL capture, and the roof-flag deployed read (relay)

Rule 67 session doc. Route CC-CMD: `docs/CC-CMD-2026-12-14-v2-gio-route.md`, section 9 (the STAGED in-play item, verifier `nhl_gio_live_shape`) and section 12 (the 2026-12-17 roof-flag amendment). Owner approvals this stretch: "Yes, build the in-play rows locally and hold the push, the push is approved" (read as: build and verify first, then push); earlier "yes" to dispatching `v2-gio-nhl-live-verify.yml` once the relay deploy was green. HEAD at the start of the build: `263aa63`.

## 1. Why

Check 21 (`nhl_gio_live_shape`, `scripts/staged-verdicts.mjs`) was PENDING for want of a capture of a game in play. The capture arrived (`5ecc0f4`, `nhl-gio-fixture-capture.yml` run 49953633676, 2026-12-17T01:48:28Z: NYR at PHI, `2026020547`, `LIVE`, period 2 REG, 12:48 left, 0-3). Run locally over the committed files before any edit, the verdict read: 3 captures on file, 1 game in play, 1 read by the adapter, `guardNamesIt: false`, so PENDING with "the in-play shape is captured, not yet asserted". The unblock named by the CC-CMD is rows in `scripts/check-gio-v1.mjs` that name the file.

## 2. What the in-play documents hold (read from the capture, one game)

| field | in play | source document |
|---|---|---|
| `summary.threeStars` | `[]` (the NHL names no star yet) | landing |
| `linescore.byPeriod` | 2 entries, away 0, 0 and home 2, 1: one per period played, the one in progress included; sums 0 and 3 equal the landing's score | right-rail |
| `seasonSeriesWins` | away 1, home 0 (NYR) while PHI leads the game 3-0 | right-rail |
| `venue`, `venueLocation`, `tvBroadcasts` | as in a final: Xfinity Mobile Arena, Philadelphia, three US national entries | landing |
| `clock`, `periodDescriptor` | present (running, 768 s) and NOT read by the adapter | landing |

The GIO built from the NHL alone serves `leaders` `[]` with the group `unavailable`, because `present()` treats an empty list as absent. `adaptNhle` maps `PRE` (the not-started state in this capture; the 2026-12-15 one said `FUT`) to `pre`.

## 3. What was built

| file | change |
|---|---|
| `scripts/check-gio-v1.mjs` | rows IP0-IP7 over `outbox/fixture-nhl-gio-native-20261217T014827Z.json` (the file is named in the guard, which is what the verdict requires): IP0 pins the capture, IP1 venue, IP2 streams, IP3 empty star list and the unavailable group, IP4 period scores (in-progress period counted, sum equals the score, GIO state live), IP5 series wording follows `seasonSeriesWins` and not the game, IP6 the adapter reads no clock, period or state, IP7 one document of the pair failing; seven mutations M151-M157 over `src/gio-nhl.js` (before them one mutation, M35, targeted that file); M48's declared set gained IP3 and IP5; the two stale "no game in play" comments corrected |
| `docs/CC-CMD-2026-12-14-v2-gio-route.md` | section 9: an update under the STAGED claim (the claim line itself is untouched, its tag is what the claim resolver reads) |
| `src/gio-nhl.js` | header comment only: the "live shape is UNVERIFIED" sentence now names the capture and what remains unverified; its own commit |

## 4. Verified here (2026-12-17, this container; each from a command run in this session)

- `check-gio-v1.mjs`: PASS, 174 rows (166 before, plus IP0-IP7).
- `check-gio-v1.mjs --mutate`: 157 of 157 caught (150 before plus M151-M157), tree hash unchanged by the run.
- IP0 broken on purpose (the live game's `gameState` changed to `CRIT` in a scratch copy of the fixture): only IP0 went red. The rows IP1-IP7 are each red under at least one of M151-M157 or M48.
- The first mutation run with the new rows was 149 of 150 with one WRONG RED SET (M48, extras IP3 and IP5, by the mechanism: `firstPresent` stops skipping an empty list and a missing value). The second run after adding M151-M157 had four WRONG RED SETS (M151, M152, M154, M155); each extra row asserts the field the mutation breaks (A3 and IP7 the venue, R1b the streams and the period scores, N7b, N8a, R12, A5 the period scores, N7c, R4, A2 the series wording; R4's series assertion read at its line). The declared sets were corrected to the observed ones; the third run was clean.
- A premise of mine failed on the first run: IP7 said a lost landing loses the series wording. The wording takes its abbreviations from the slate, so it survives (`NYR leads series 1-0`); the row now says that.
- Check 21's verdict over the committed files after the rows: PASS ("holds 1 game(s) in play, the adapter reads a venue name from 1, and scripts/check-gio-v1.mjs names the file").
- `staged-verdicts-check.mjs` 600 passed; `check-no-bdl` 0 hits; `check-doc-citations` bare budget 9 holds; `check-scope-claims`, `check-handoff-claims`, `check-degrade-open-reason` pass; `check-empty-catches` holds the baseline of 112; NHL live verifier self-test PASS.

## 5. The roof-flag change, read on the deployed Worker (the done condition of the 2026-12-17 amendment)

Relay deploy run 49949728545 (SHA `7528f8f`) finished success at 01:57:44Z after 37 minutes; Repo guards 49949728555 success. The owner-approved dispatch of `v2-gio-nhl-live-verify.yml` is run 49955904773 (head `e261c86`), success, artifact `outbox/v2-gio-nhl-live-verify-latest.json` committed as `263aa63` (checkedAt 2026-12-17T02:03:25Z, 14 of 14 checks true). Its read of `nhl:2026020547` (an arena game with an ESPN twin, `identity.espn` `archive_twin`, event `401892942`): `venue.indoor` `true`, `provenance.sources.scoreboard` `"ok"`, `venue.name` Xfinity Mobile Arena from `espn_summary`. Its read of `nhl:2026020560` (CHI at OTT, Düsseldorf, no ESPN id): `venue.indoor` `null` and no `sources.scoreboard`, as designed. Coverage: 2 GIO reads of 12 games on 2 slates, 1 with an ESPN twin; so the arena control is one game, and the outdoor `false` is NOT read yet.

## 6. Open, each with its unblock (Rule 74)

1. The manifest reading of check 21 on a runner. A runner already read it once, at 01:52Z (`outbox/staged-verification-20261217T015158Z.json`): `status` PENDING, `readable_live_games` 1, `guard_names_it` false, which is the local reading before these rows. Blocked by: `staged-verification.yml` has not run on a commit holding the rows (it runs on dispatch, on a push to `outbox/.trigger-staged-verification`, and daily at 06:00 UTC). Unblocked by: the 06:00 UTC run on 2026-12-18, or an earlier dispatch, which needs the owner's yes. Verify: `node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const c=j.checks.find(x=>x.id==="nhl_gio_live_shape"); console.log(c.guard_names_it, c.status.slice(0,40))' outbox/staged-verification-<newest>.json` prints `true PASS`.
2. The outdoor game: `GET /v2/gio?sport=nhl&date=2026-12-31&event=2026020647` expecting `venue.indoor` `false`. Blocked by: the NHL slate window (`scoreboard/now`, measured 2026-12-13 to 2026-12-26) not yet reaching 12-31; expected about 12-21. A scheduled check fires 2026-12-21T15:00Z; a runner read needs the owner's yes. It must be read before the game at 2026-12-31T23:00Z.
3. Not captured and so not asserted: a game in `CRIT`, an overtime game in play, a shootout in play.
4. The laboratory's `verify-full` has not run for the mirror commit `593ab9a3`; it needs the owner's yes.
5. `nhl-gio-fixture-capture.yml`'s two cron lines: the verdict's PASS wording says they can be removed once it reads PASS on the runner; the script already reads no network once a capture of a game in play is on file, so leaving them costs one skipped run a night. Left as is until item 1 reads PASS.
6. The untracked `outbox/staged-verification-20261216T212402Z.json` is a stale manifest from 12-16 and is deliberately not committed.
