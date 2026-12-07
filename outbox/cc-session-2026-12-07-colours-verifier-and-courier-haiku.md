# Session 2026-12-07 — CBB colours verifier, Courier Layer 2 on Haiku, Datamuse ruling

Session doc (Rule 67). Spec: the pasted "Handoff for Claude Code — Verification & Follow-Up (2026-12-06)". Owner's instruction that this session carries out: "use haiku, run and read ESPN, yes option (e) it does stand. everything else go with claude's best recommendations and state what they are."

## HEAD progression (relay `main`)

`79a5f913` (Courier Layer 2 model id, authored by the owner's account, not this session) -> `9fc9f276`, `13e5719c` (the model probe and its run) -> `8584cacc` (verifier checks the team colours, writes the Task 0 artifact) -> `ee55d9c3` (Courier CC-CMD) -> `0cc26e5d` (the colour bar is reported, not judged) -> `07569339` (Datamuse CC-CMD ruling). Merges from `origin/main` between them carry other sessions' commits (`07711090` among them) and the workflows' own artifact commits.

## What each commit did, and how it was verified

| commit | what | verified |
|---|---|---|
| `9fc9f276`, `13e5719c` | `scripts/courier-layer2-model-probe.mjs` and its runner run: the proxy answers an image request for `claude-haiku-4-5-20251001` and `claude-haiku-5-5` | runner artifact in `outbox/`; both models answered. Nothing was changed from the probe: the id the Courier and jubilant already carry stays. |
| `8584cacc` | `cbb-live-verify` check `v2-colours` and the artifact `outbox/cbb-colours-probe-<date>-<stamp>.json` | self-test, mutants and the sinks check; first live run RED (see `0cc26e5d`) |
| `ee55d9c3` | Courier CC-CMD: "No model change (LIFTED ...)", the movers brief as a numbered Task 4, citations re-quoted so the ratchet returns to 9 | `scripts/check-doc-citations.mjs` PASS, budget 9 |
| `0cc26e5d` | the 95% bar is a fact about ESPN's data: reported (`bar`, `meetsBar`, the check's detail), not judged. `v2-colours` fails only on a relay side that is not ESPN's own value, on `both = 0`, or on an unreadable board. | self-test 279 of 279; `mutate-cbb-live-verify` 136 of 136 caught; `check-cbb-sinks` 38 of 38; `mutate-cbb-sinks` 82 (74 caught, 8 proven equivalent, 0 survived, 0 not applied); live run 47729010782: 23 of 23 checks ok |
| `07569339` | Datamuse CC-CMD: the owner's ruling and Task 5 | `check-doc-citations` PASS, budget 9 |

## Task 0, measured (the done condition the CBB colours CC-CMD set)

Method: `cbb-live-verify.yml` on a runner, ESPN `mens-college-basketball` scoreboard `groups=50&limit=400`, board date 2026-12-06. Two reads, the same board both times (so one day, not two): runs 47727289634 and 47729010782, artifacts `outbox/cbb-colours-probe-2026-12-06-20261207T011120Z.json` and `...T012654Z.json`. Both: 82 sides, 70 with both `color` and `alternateColor` as six hex digits = **85.4%, below the CC-CMD's 95% bar**; the relay's value is ESPN's own on all of them (0 mismatched, 0 off shape). The 12 without: Southern Indiana, Le Moyne, North Alabama, Saint Peter's, Quinnipiac, Alice Lloyd, North Carolina Wesleyan, William Peace, Maine Maritime, Calumet St. Joseph, Medgar Evers, Life University. The CC-CMD's own stop rule applies, so "ESPN's own colours" is the owner's decision (recorded in field-tonight `docs/CC-CMD-2026-12-02-cbb-team-colours.md`, addendum 2026-12-07).

## Courier Layer 2 on Haiku

See `docs/CC-CMD-2026-12-03-courier-layer2-hop-1042.md`, addendum 2026-12-07 and the section added after the deploy. Deploy runs, in order:

- 47724475610 (`79a5f913`): FAILED at "doc citations are anchored, not just numbered" (bare citations 11, budget 9). Cause: my re-quoted fragment of the old model id no longer existed after the Courier edit. Fixed in `ee55d9c3`.
- 47725587103 (`07711090`, another session's commit, with `79a5f913` as an ancestor but not the fix): failed at the same step. I ran `check-doc-citations.mjs` on that tree first and it printed FAIL; the run then failed there. I asked to cancel it and the permission classifier refused ("Destructive or Unwanted Actions"), so I did not cancel; it ended by itself.
- 47729641433 (workflow_dispatch on `c2fbe613`, which contains the fix): **success**. The Courier carrying `claude-haiku-4-5-20251001` is deployed.

Then jubilant `smoke-and-verify.yml` by workflow_dispatch, run 47733952054, job 146350921716, step "AI Screenshot Review (Layer 2)": 360px PASS, 393px PASS, **820px FAIL**, 1200px PASS (`Layer 2 complete: 3 pass, 1 fail`). 4 of 4 answered, against 4 of 4 errors on 2026-12-06. Manifest: `outbox/courier-layer2-verify-20261207.json`. The 820px FAIL (model says the right panel is nearly empty and the left navigation cramped) is NOT checked: the screenshot was not opened. That is Task 6 of the Courier CC-CMD.

**Observed in the same run, not caused by this work and not root-caused:** the "Browser runtime tests (Playwright)" job failed on F05 (`broadcast chips on game cards name a provider`) and F13 (`game cards have broadcast stream chips`). Runs of `smoke-and-verify.yml`: success at 2026-12-06T23:41Z (job started), failure from 00:45Z in three consecutive runs (47724475656, 47724964148, 47733952054). No commit to `index.html`, `sw.js`, `field_utils.js` or `wrangler.jsonc` landed in that window (`git log --since=2026-12-06T22:00Z` on those paths prints nothing; the last deploy-gate run was 47699135555 at 20:40Z), so the deployed page did not change between a pass and a fail. Something outside the page did (the relay's data for tonight's games, the hour, or the vendor). Recorded as Task 10 in `docs/CC-CMD-2026-12-03-layer1-layer3-masked-reds.md` (jubilant-bassoon), which already owns F05 and F13.

## Stated recommendations adopted (the owner said to go with them)

1. **Courier model: keep `claude-haiku-4-5-20251001`.** The probe showed it and `claude-haiku-5-5` both answer image requests through the proxy; the Courier and jubilant already carry the first. No edit was needed.
2. **Layer 2 runs on dispatch and on pushes that change a deploying file** (jubilant `af21c92`: `layer2_gate.js`, 27 mutants, the workflow step). Reason: four vision calls per run, cost unmeasured because no call had succeeded.
3. **The colour bar is reported, not judged** (`0cc26e5d`). Reason: failing the verifier for ESPN's coverage would fail the relay for a fact it does not control.
4. **The movers brief (`wc:brief:movers`, a retired model id on a path of unproven liveness) is documented, not changed** (Courier CC-CMD Task 4). Reason: a model change on a published-prose path is the owner's line, and a `src/**` edit runs the whole relay deploy.
5. **Datamuse Task 3 is closed as a decision, not built** (its purpose, the choice among b/c/e, is made); **Task 5 (retire `/datamuse/words`) is numbered** and waits on the owner's route authorization.

## Disclosed

- `FIELD Outbox to Drive` is push-triggered on `outbox/`. My pushes to `outbox/` in both repos will have started it. I did not dispatch any Drive upload myself.
- ESPN was read only by the workflows the owner named: `cbb-live-verify` (relay), `tonight-deployed-probe` (field-tonight). The relay's "ESPN core API mirror" runs in the Actions list are the relay's own `*/15` cron, not this session.

## Carry-forwards (each one is in a CC-CMD, none is prose)

- Layer 2's four PASS/FAIL lines: the Courier CC-CMD, "Done condition" and its addendum.
- Retire `/datamuse/words`: `docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md`, Task 5, blocked on the owner's route authorization.
- Movers brief model: the Courier CC-CMD, Task 4, blocked on the owner naming the model.
- ESPN colour coverage 85.4% (the owner's decision), and the probe's overall `NOT-PASS` on a night with no live tennis tournament: field-tonight `docs/CC-CMD-2026-12-02-cbb-team-colours.md` addendum 2026-12-07 and `outbox/cc-session-2026-12-07-cbb-tint-probe.md`.

## Later the same day: the owner's answers, and what was built from them

Owner, 2026-12-07: "yes, remove datamuse, the default for briefs, is Gemini flash-lite 3.1 (re-read j-layer/brief architecture docs if necessary)", and on the field-tonight probe, "`NO PLAY` (exiting `0`, not `PASS` and not `FAIL`)", with the reading of `tennis_live_probe.js` that a night with nothing to render proves nothing and must not be green or red. Still unanswered: whether ESPN's colours stand at 85.4% (decision 1 of the earlier report).

**Relay commits (local `main`, pushed together so the deploy runs the final tree):**

| commit | what | verified |
|---|---|---|
| `cb955224` | `GET /datamuse/words` handler deleted from `src/index.js`; `src/route-provenance.js` regenerated (193 to 192 routes); provenance census regenerated | `check-route-provenance` PASS after the census was regenerated (a stale committed census was the first failure); `check-provenance-stamp-stability` PASS |
| `949141cf` | the movers brief sends `moversBriefProxyBody(prompt)` to `JOURNALISM_CLAUDE_PROXY` with `X-FIELD-Relay`; gate is `env.RELAY_SHARED_SECRET`; the manifest (`/wc/projections*` upstream) regenerated in the same commit | `grep -rn "claude-sonnet-4-20250514" src workers` prints nothing |
| `51580f1c` | `scripts/check-retired-model-ids.mjs` (self-test, 10 mutants, 10 caught), `scripts/movers-brief-proxy-probe.mjs` (17 self-test cases, 11 mutants, 11 caught), `movers-brief-proxy-probe.yml` (dispatch only), two wired steps each in `guards.yml` and `deploy.yml` | all four scripts re-run on the merged tree: rc 0 |
| `7d6498a7`, `2ca551fe` | the Datamuse and Courier CC-CMDs (Task 5 built, authorization recorded; Task 4 built, Task 5 numbered) | `check-doc-citations` PASS at the budget of 9; the two bare `route-provenance` line citations that took it to 11 are re-worded |

**Defects found in my own instruments on the way (each fixed before the commit that carried it):** the guard printed `c/index.js` for a root of `.` (found by the CLI test I wrote for it; `relative(root, f)`); the mutation harness's copy of the guard did not run as the entry point (`endsWith` replaced by an `import.meta.url` compare); one mutant, "a different id is looked for", survived because the fixture's id was derived from the list under test (pinned as a literal, Rule 90); the probe's first mutants were not applied (anchors retargeted, then a red-over-greys case added to discriminate). A Task number I wrote in the relay docs for the jubilant entry ("Task 7") was wrong; the entry is Task 10 (`50cce524`).

**Recommendations adopted on the owner's "go with Claude's best", stated:**

1. **The movers brief sends the Haiku id and lets the proxy choose** (the J-layer convention in `CLAUDE.md`, "Journalism Model"). No Gemini id is written in the relay, so the proxy's default can move without a relay edit, and the answering model is read from `X-FIELD-Model`, never from the request.
2. **The branch's gate changed from `ANTHROPIC_API_KEY` to `RELAY_SHARED_SECRET`**, because the proxy holds the upstream keys. A relay without the shared secret no longer attempts the brief; before, one without the Anthropic key did not either.
3. **`datamuse-egress-probe.yml` is left in place.** Its `relay-web-fetch` and `direct-ua-*` rows are the evidence the decision rested on; its two route rows will now read the route's absence.
4. **`NO PLAY` also covers a night with no college basketball on the board** (`NO-CBB-GAMES-ON-BOARD`), which goes one step past the letter of the owner's tennis ruling. Reason: the same argument holds (nothing to render, nothing proven), and the alternative was the same probe reporting PASS or FAIL on a board it could not read from. Say so if the owner wants it narrower.

**field-tonight (`9c42751`, `a2b3aec`, `de61f8e`):** the deployed probe's verdicts are `PASS`, `NO PLAY` (exit 0), `UNKNOWN` (exit 0) and `FAIL` (exit 1), with `notExercised` listing what a NO PLAY did not read; 55 mutants in `scripts/mutate-tonight-deployed-probe.mjs`. Runs 47729008614 and 47739225563 are the evidence; the second read PASS because two tournaments were in play, so **the NO PLAY path is unit-proven and has not been seen live**: it needs a night with no live tennis, and one cannot be forced.

## The first deploy of this push failed at a gate nobody in this session touched

Deploy `47740774925` (head `59a757e3`) failed at "a staged claim names a verifier that exists and runs" (`scripts/staged-verifier-check.mjs`): `docs/CC-CMD-2026-10-14-push-cron-gambit-path.md` carried a line `3. **STAGED:** /v2/games still serves _crunch "late_deficit" ...` with no verifier tag. That line was committed by another session at 2026-12-07 02:14 UTC (`42b42d9b`, a docs-only commit, so no deploy ran against it); my push was the first deploy since, and the gate had never seen the line. The earlier green deploy `47729641433` (`c2fbe613`) predates it. I did not rationalize it: I read the failing log, found the commit that added the line, and built what the gate asks for instead of rewording the claim until it stopped matching.

**Fix, commit `2454b511`:** check 18 of `scripts/verify-staged-items.mjs` (verdict `lateDeficitServed` in `scripts/staged-verdicts.mjs`) reads `/v2/games` for `epl`, `mls`, `eflchamp` and `ucl` and counts live games that lead after minute 60. PASS needs one carrying `_crunch` "late_deficit" and no led game without shots data lacking a `_crunch`; that miss is FAIL (the claim says it is investigated); nothing live and led is PENDING. Premises checked first (Rule 100): `/v2/games?sport=eflchamp` and `ucl` answer 200 with a `games` array (probed 2026-12-07 through `probe_relay_route`); `hasStats` is assigned in one place in `src/` and is `false` for every live soccer game, so the claim's "no shots data" filter currently selects every led game; `late_deficit` is only reached when no shootout, man-advantage or added-time condition applies, so a led game carrying another condition is PENDING for late_deficit, not a miss.

Rule 90: `scripts/mutate-staged-verdicts-late-deficit.mjs`, 27 mutants, 27 caught. The first run caught 26: the guard against `ledNoStatsMissing > ledNoStats` was not distinguishable (a miss is FAIL either way), so the check now requires the malformed-payload message too. The CFB and UEFA-history harnesses were re-anchored to the new check count (24 of 24 and 21 of 21 still caught; the CFB `E11` anchor had also moved because my check now follows check 17).

**One decision stated:** `staged-verification.yml` runs daily at 06:00 UTC, when no soccer game is past minute 60, so a verifier on that slot alone could only ever say PENDING. It gained two slots (Saturday and Sunday 16:35 UTC; Tuesday and Wednesday 21:25 UTC), four short runs a week, each of which commits a manifest to `outbox/`. If four extra manifests a week is not wanted, the cron lines are the only thing to remove; the claim then has a verifier that cannot observe its event.

**Local gate before the push:** every `node` command of `deploy.yml` that needs no network or secret, 209 of them, run on the committed tree: 0 not passing (the 20-minute CBB block and the steps needing credentials ran only in CI). The push of `2454b511` touched no deploy-trigger path, so the deploy was started by `workflow_dispatch`: run `47747072454`.

## Open numbered steps after the push (Rule 87.3; results are appended below when read)

1. The relay deploy of the pushed head (`47747072454`, head `2454b511`; the first, `47740774925`, failed as described above): every gate green, deploy step green. Done condition: the run's `conclusion` is `success` and its `head_sha` is the pushed commit (read with `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/<id>`); the relay has no version route, so steps 2 to 4 are what show the new code is the code answering.
2. `/datamuse/words` on the deployed relay answers the not-found body (Datamuse CC-CMD, Task 5 done condition, second half).
3. `movers-brief-proxy-probe.yml` dispatched and `outbox/movers-brief-proxy-probe-latest.txt` read: `X-FIELD-Model` matches `^gemini-3\.1-flash-lite` and the text is at least 50 characters (Courier CC-CMD, Task 5).
4. `X-FIELD-Source` of `/wc/projections` and `/wc/projections/refresh` names `field-claude-proxy.jeffunglesbee.workers.dev` on the deployed relay.
5. The first field-tonight `NO PLAY` run on a night with no live tennis (a scheduled check, not a hope).

## Results of the numbered steps (read 2026-12-07 after the deploy)

1. **Deploy `47747072454`** (head `2454b511`, `workflow_dispatch`): conclusion **success**, about 42 minutes. Every gate in `deploy.yml` ran, including the three this session added (`check-retired-model-ids`, `movers-brief-proxy-probe` self-test and mutants, `mutate-staged-verdicts-late-deficit`) and the staged-claim gate that failed the first deploy.
2. **`/datamuse/words` on the deployed relay:** `datamuse-egress-probe.yml` run `47752147429`, 7 of 7 requests answered. The two route rows read **HTTP 403 `Path not allowed`**, the relay's catch-all refusal for an unclaimed path, no longer the 502 `datamuse HTTP 403` body. The done condition's wording ("the not-found body") was wrong and is corrected in the Datamuse CC-CMD. The same run re-measured the Worker's egress: `relay-web-fetch` still 403 from CloudFront, direct runner rows 200.
3. **Movers brief:** `movers-brief-proxy-probe.yml` run `47752080776`, **`X-FIELD-Model: gemini-3.1-flash-lite`**, HTTP 200, 777 characters, verdict `ANSWERED-BY-DEFAULT`. One request over a synthetic fixture; the production branch was not executed and `wc:brief:movers` was not written. Not shown: that it fires on a real significant mover, and whether the prose is publishable.
4. **`X-FIELD-Source` of `/wc/projections*`: NOT read on the deployed route.** The manifest is generated from the code and `check-route-provenance` passed inside the deploy that succeeded, so the code and the manifest agree; the runtime probe reads 6 of 192 routes and `/wc/projections` is not one of them, so the deployed header itself was not seen. `probe_relay_route` returns the body and not the headers.
5. **field-tonight `NO PLAY` on a night with no live tennis:** not yet observed; `trig_01AXoeSqNcrfgbvt3TVxHH8B` fires 2026-12-07 13:14 UTC to dispatch the probe and read the verdict.

**Still open, and whose:** the owner's decision 1 (do ESPN's colours stand at 85.4% with plain cards where a side lacks them); Courier Task 6 (the 820px FAIL, screenshot unopened); jubilant Task 10 (F05/F13, not root-caused); the first real movers brief; the first live `late_deficit_served_live` reading (PENDING until a soccer game is past minute 60 with a lead at a scheduled slot).

## Observed 2026-12-07 08:21 UTC: GitHub's scheduler runs this account's crons hours late (measured, 2026-12-04 to 2026-12-07)

Found while reading the Monday check of the NFL recent-EPA job (field-tonight `nfl-team-epa-recent.yml`, cron `30 7 * * 1`): at 08:21 UTC, 51 minutes after its slot, the workflow had no run besides the 2026-12-03 dispatch. That alone would be a question; the rest of the account's schedule events answer it.

| workflow | cron | scheduled runs read | created_at | late by |
|---|---|---|---|---|
| relay `staged-verification.yml` | `0 6 * * *` | `47352659402`, `47534778716`, `47665631037` | 2026-12-04 14:19Z, 2026-12-05 15:11Z, 2026-12-06 15:13Z | 8h19m, 9h11m, 9h13m |
| field-tonight `deploy.yml` hourly backstop | hourly | six runs | 2026-12-05 14:21Z, 22:18Z; 2026-12-06 03:56Z, 13:28Z, 21:52Z; 2026-12-07 03:29Z | every 5 to 10 hours, not hourly |

Coverage (Rule 91): 3 runs of one daily cron and 6 of one hourly cron, read from `gh api .../runs` on one morning. It shows lateness and dropped slots for those two workflows; it does not show the cause (queue load, an account limit and the schedule trigger's documented best-effort timing are all candidates; none was tested).

**What it does to what was built today.** The two slots added to `staged-verification.yml` for check 18 (Saturday and Sunday 16:35 UTC, Tuesday and Wednesday 21:25 UTC) exist so a run lands while a soccer game is past minute 60. If a slot fires 8 or 9 hours late it reads an empty board and says PENDING, as the 06:00 slot does. So the schedule can fail to deliver the verifier's event; it cannot be relied on to, and a PENDING from it is not evidence about the relay. The verifier is correct and tested; the delivery is best-effort. An executor that does not depend on the scheduler (a run triggered by a deploy, by a push, or by the relay itself on a live game) is the fix, and it is not built: it needs the owner's choice of trigger, because the relay's CLAUDE.md forbids a new cron frequency and a push from the relay to GitHub is a new outward path.

**Follow-up scheduled:** `send_later` (trigger `trig_011ad9iFcRMDsKWyAxubsMjQ`, fires 10:23 UTC) to read the NFL job's scheduled run and, if it is still absent, to dispatch that nflverse job once (it reads no ESPN) and the relay's `nfl-recent-epa-live-verify.yml`, and to report the lateness.

## The Monday NFL recent-EPA check (own follow-up, read 2026-12-07 10:24 to 10:26 UTC)

1. **The scheduled run did not exist** at 10:24Z, nearly three hours after the `30 7 * * 1` slot (the scheduler lateness above). By the follow-up's own instruction I dispatched `nfl-team-epa-recent.yml` once (it reads nflverse, no ESPN): field-tonight run `47799756221`, success. Its log: `Teams: 32; window {'fromWeek': 10, 'toWeek': 13}`, `R2 write OK -> nfl/2026/team_epa_recent.json (11,432 bytes)`, `R2 read-back identical -> nfl/2026/team_epa_recent.json`, `Published 32 teams, season 2026`. No committed copy was made. The scheduled run, if it fires later, rewrites the same object.
2. **The relay's live verify read `ok: false`** (`nfl-recent-epa-live-verify.yml` run `47799876870`, artifact `outbox/nfl-recent-epa-live-verify-20261207T102505Z.json`, 8 checks over 2 relay responses, every team (32) against every season field (4) and every delta field (3)). Seven checks passed, including 32 teams, one shared window (weeks 10-13) and every delta equal to recent minus seasonToDate (0 of 96 off). **One failed: `seasonToDate-equals-season-file`, 97 values over 32 teams x 4 fields differ** (first named: `BUF.offEpaPerPlay`, `BUF.defEpaPerPlay`, `BUF.offSuccessRate`, `BUF.offPlays`, `NO.offEpaPerPlay`). The run at 09:02Z the same day, before the rewrite, read `ok: true` with both files stamped 2026-12-03 and window 9-12.
3. **What I think it is, and have not shown:** the recent file was rebuilt from play-by-play that now includes week 13, and the season file `/nflverse/team_epa.json` (jubilant's weekly job) is still the 2026-12-03T19:31Z build through week 12, so the two files describe different weeks until that job runs. Supporting: its scheduled runs landed 2026-11-23 18:48Z and 2026-11-30 19:46Z, so today's likely lands ~19:00 to 20:00Z; 97 of 128 values differing, not all, fits teams on a bye. **Untested premise.** The relay's verifier header says the two producers "are independent, so their updated stamps are only required to be present", but this check needs them in the same data week, which independent late schedules do not guarantee. Whether that is a defect in the verifier's design is for the CC-CMD (`docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md` item 2) once the hypothesis is confirmed or refuted.
4. **Follow-up scheduled** (`trig_01RYNWQ4RGXXo7TUUDWjbsyt`, fires 20:06 UTC): read jubilant's `nfl-ngs-update.yml` run; if it landed, re-dispatch the live verify and record whether `ok` is true. If the check still fails against a refreshed season file, the hypothesis is refuted and `scripts/build-team-epa-recent.py`'s season block is investigated against the season file's builder. jubilant's job is not dispatched from here (not authorized).

### The NFL recent-EPA verify, after both weekly jobs ran (read 2026-12-07 21:03 UTC): the hypothesis holds

Both scheduled runs landed today, hours late: jubilant `nfl-ngs-update.yml` (cron `0 7 * * 1`) run `47909691676` at 20:17:41Z, **13h17m after its slot** (its previous three scheduled runs were 9h32m, 11h48m and 12h46m late, so the lateness has grown each week); field-tonight `nfl-team-epa-recent.yml` (cron `30 7 * * 1`) run `47916741899` at 20:54:22Z, **13h24m after its slot**. Both succeeded.

The relay's live verify, dispatched after them (run `47918529554`, artifact `outbox/nfl-recent-epa-live-verify-20261207T210356Z.json`): **`ok: true`, 8 of 8 checks, every team (32) against every season field (4) and every delta field (3)**. `seasonToDate-equals-season-file`: **0 values differ** (it was 97 at 10:25Z). The stamps: season file 2026-12-07T20:18:49Z, recent file 2026-12-07T20:54:37Z. So the 10:25Z failure was the two files describing different weeks (recent rebuilt through week 13, season file still through week 12), and it cleared when the season file was rebuilt from the same play-by-play. Not covered (the artifact says so): the R2 object itself, only the route's answer, any other season, any client consumer.

**What this does not close.** The check passes only while the two independent weekly jobs have both run since the same week's games. They run hours apart and hours late, so for most of every Monday (07:30Z to about 20:18Z today) the route's two files disagree and this verify reads FAIL. A verdict that reads red for half of every week for a reason that is not a defect is a design gap in the check, to be settled in `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md` item 2 (for example by judging the equality only when the two stamps are within a window, or by reading the window of each file). Not changed here, because it is the check's author's call and the finding is one day of data.
