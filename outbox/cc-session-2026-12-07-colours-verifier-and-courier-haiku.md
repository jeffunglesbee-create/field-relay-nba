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
