# CC session 2026-12-06 — handoff verification: the deploy was red, why, and what was measured after

Scope: the "Handoff for Claude Code — Verification & Follow-Up (2026-12-06)", relay half. Rule 67 session doc.
Other halves: `field-tonight/outbox/cc-session-2026-12-06-cbb-rule90-and-card-checks.md`, jubilant-bassoon `outbox/layer3-*-probe-2026-12-06-47712706148-1.json`.

## HEAD progression (relay `main`, from `git log`, oldest first)

| sha | author | what |
|---|---|---|
| `2303ed6f` | the other session | Datamuse option (e) scorer, NHL leaders allow-list, Courier 1042 flag, CBB team colours (`validHex`, `color`/`alternateColor` in `adaptESPNBasketball`) |
| `e80f0a48` | undeployed-src-watch | automated chore, not a change of mine |
| `40aba5b5` | this session | `ci:` re-anchor two mutants that `2303ed6f`'s colour lines moved |
| `b98babac` | this session | `ci:` check and mutate the `color` / `alternateColor` fields `2303ed6f` added |
| `8232fe94` | this session | `docs:` the Datamuse CC-CMD said nothing in `src` changed; `2303ed6f` shipped option (e) |

No file under `src/` was touched by this session. All commits are on `main`.

## 1. The deploy was red, and the reason was not a product defect

- Deploy run **47699134104** and Repo guards run **47699133952** both ended at the CBB step: `413 mutations, 412 caught, 0 survived, 1 not applied`.
- Cause: `2303ed6f` put a `validHex` helper and a colour line into `adaptESPNBasketball`. Two mutation anchors stopped matching. A mutant whose anchor is not found fails the run as "not applied", not as "survived" (Rule 90: the harness asserts its own anchor).
  1. `scripts/mutate-cbbd-proxy.mjs`, "the away rank is the home rank": the anchor ran from the away `curatedRank` line through `periodNum`, and the colour line now sits between them. Re-anchored on the one line it mutates, as its home-side twin already is.
  2. `scripts/check-v2-games-nba-board.mjs`, "basketball halftime is live but never flagged": its anchor ended in `} : null; return { id: ...` and `validHex` now sits between them. Re-anchored on `isHalftime: stt === 'STATUS_HALFTIME',` then `} : null;`, which occur once in `src/index.js`.
- The second anchor was **invisible in CI**: the run never got that far. It was found only by replaying `deploy.yml`'s later steps locally.
- Deploy re-dispatched on `40aba5b5`: run **47708685476**, `success`, head sha `40aba5b59c33018848580f34950599b1f0184220` (read back with `gh api .../actions/runs/47708685476`).

### Process error, recorded

The first local replay ran two processes that both write into `src/` (the mutation scripts create `src/.mutant-tree-*`). They contaminated each other and five steps failed for a reason unrelated to the change (ENOENT in `tree()`, `.mutant-*` collisions). A 900 s timeout also killed the CBB step. The affected steps were rerun serially, alone, with no timeout. The commit message for `40aba5b5` says so. Rule for next time: one tree-touching process at a time.

## 2. What `b98babac` added, and the measured result

`2303ed6f` forwarded `team.color` and `team.alternateColor` on cbb sides with `CONTRACTS.md` written and neither a check nor a mutant behind it (field-tonight `CC-CMD-2026-12-02-cbb-team-colours`, task 1, names that gap).

- `scripts/check-cbbd-proxy.mjs`: 508 → **513** assertions. V11 (the five real events' own hexes per side), V11b (each equals what the raw event says for that side, so a home/away swap fails), V11c (SYNTHETIC: upper case lower-cased; leading `#`, eight digits, five digits, a non-hex word, a number, an empty string, `null` and an absent key are each `null`), V11d (both keys present on both sides in every case), V7i (WNBA, NBA and AFL carry neither key).
- `scripts/mutate-cbbd-proxy.mjs`: 413 → **428** mutants.
- Measured on the covering run, Repo guards **47709874755**, head sha `b98babacb66c6fb79225a2ba79d9c3da390205c2`, job `guards`, step "College basketball - /cbbd ...": `513 of 513 passed` and `428 mutations: 428 caught, 0 survived, 0 harness errors, 0 not applied` (job log lines 2678 and 3110).
- Not covered by that run: a real ESPN response (the sandbox and the runner step read a committed capture; `outbox/fixture-cbb-espn-live-2026-12-01.json`). The colour hexes in V11 are the five real events' own, captured 2026-12-01; whether ESPN still sends them tonight is `cbb-live-verify.yml`'s question and that workflow is **held** (see below).

## 3. Runner probes, with the denominator each one reports (Rule 91)

| probe | run / artifact | result | coverage |
|---|---|---|---|
| NHL leaders (`nhl-leaders-probe.yml`, `base: .../nhl`) | `outbox/nhl-leaders-probe-20261206T225959Z.json`, `outbox/nhl-leaders-probe-latest.txt` | both controls fired | `8 of 8 requests answered; states {"rows":5,"empty":2,"http-404":1}`; positive control `S-REG` (skater, 20252026, game type 2) 10 rows per category, 10 of 10 readable; negative control `S-NONE` (season 20992100) answered `404` with `x-relay-error: nhl-404`; current-season goalie `G-CUR` 10 of 10 readable |
| live route probe, check **1c** | run **47712579026**, `outbox/live-route-probe-latest.json` (`probed_at_utc` 20261206T232008Z) | **1c PASS**: `/nhl/v1/skater-stats-leaders` and `/goalie-stats-leaders` both `200`, `skOk` and `gkOk` both `true` | whole probe: `{"pass":7,"fail":0,"unmeasured":1,"surfaces":8}`. Check 1c asserts, per category, that the array is non-empty and **row 0** carries a numeric `value`, `teamAbbrev` and `lastName.default`; it does not read rows 1-9. It reads season `20252026`, the last completed season, not `20262027` |
| live route probe, the unmeasured one | same artifact | `/bsd/tv-channels/:id/broadcasts` UNMEASURED: "no tv_channel id in the event broadcasts rows — not invented" | 1 of 8 surfaces. Not a failure, and not a pass. |
| post-deploy live verify | `outbox/live-verify-47708685476.md` | reserved cache-key marker: `4 of 4 requests, 4 of 4 refused (attempt 1 of 3)`; `/health` `quality-source=fresh` | `/circadian/late` for `2026-12-06` answered `{"ok":false,"text":null}` at 22:59 UTC. **Observed, not judged**: whether that is "the late phase has not run yet today" or a fault was not probed. |

Datamuse (jubilant `layer-suites-probe`, run **47712706148**): `0 datamuse requests, 0 502s, 9 of 9 loads, 18 of 18 requests`.

Added after the first write of this doc (jubilant-bassoon runs that were queued behind the runner backlog):

| probe | run / artifact | result | coverage |
|---|---|---|---|
| `layer3-mutation.yml` | run **47712708586**, `outbox/layer3-mutation-result-2026-12-06-47712708586-1.json` / `.txt` (jubilant) | **PASS** | `coverage: 25 of 25 mutants as declared (0 not judged, 0 not applied); control red: none; control skipped: F14`. F03 passed in the control and went red in mutants B, C and D (as declared). `control skipped: F14` is the control run's own state; F14 went red in J and K |
| Courier Layer 2 (`smoke-and-verify.yml`) | run **47713752784**, job **146293227310**, step "AI Screenshot Review (Layer 2)" | **NOT MET.** `error code: 1042` is gone; **4 of 4 reviews errored** with `Proxy 404: ... model: claude-sonnet-4-20250514 was not found. It was retired on 2026-06-15` | 4 of 4 screenshots, 0 of 4 verdicts. The retired id is in `workers/field-deploy/src/index.js` (the Courier), not the proxy, which forwards the body unchanged |

The Layer 2 finding is recorded in `docs/CC-CMD-2026-12-03-courier-layer2-hop-1042.md` as Task 3 (commit `247c1039`), **held for the owner**: that CC-CMD's own Not-to-do says "No model change", and the model is a spend choice. The handoff's side question, whether to gate Layer 2 to bound vision spend: recommendation unchanged (`workflow_dispatch` plus deploy-triggering pushes), cost per run unmeasured because no call has ever succeeded. Same retired string also at `src/index.js` in the World Cup movers brief; liveness of that path was not probed.

## 4. Flagged, not changed

- **Datamuse option (e) shipped in `2303ed6f` without a recorded owner decision.** `docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md` said nothing in `src` changed; `8232fe94` corrects the status line and adds an addendum. The route is still registered in `src/route-provenance.js`. Client callers were **not checked**. Task 3 of that CC-CMD is unbuilt. This needs the owner's ruling; nothing was reverted or built.
- ESPN-reading workflows were **not dispatched** (the owner's standing hold): `cbb-live-verify.yml`, and, on the field-tonight side, `tonight-deployed-probe` and `tonight-slate-probe` for the CBB tint check and the colours Task 0 probe. Items 1c, NHL leaders and the live route probe read NHL, BSD and the relay itself, not ESPN.
- No Drive upload was dispatched (owner's standing hold). This doc reaches Drive by the daily ledger sweep or by the owner's word.

## 5. Verified vs not (Rule 61)

| claim | state | evidence |
|---|---|---|
| relay deploy of `40aba5b5` is green | VERIFIED | run 47708685476, `conclusion: success` |
| Repo guards on `b98babac` green with the new check and mutants | VERIFIED | run 47709874755; 513 of 513; 428 of 428 caught |
| NHL leaders routes serve readable rows, controls fire | VERIFIED (live) | artifacts above |
| ESPN still sends `color` / `alternateColor` tonight | NOT VERIFIED | held workflow; the check reads the 2026-12-01 capture |
| `/circadian/late` for today | OBSERVED `ok:false` | not investigated |
| Layer 2 reviews give PASS/FAIL | NOT MET | 4 of 4 errored on a retired model id; Task 3 of the Courier CC-CMD, held |
| Layer 3 mutation 25 of 25, F03 green | VERIFIED | run 47712708586 |
| Datamuse (e) was an owner decision | UNKNOWN | no record found; flagged |

## 6. Done condition

Probe output that closes this entry: Repo guards 47709874755 `success` on `b98babac` with `428 mutations: 428 caught, 0 survived, 0 harness errors, 0 not applied`; deploy 47708685476 `success` on `40aba5b5`; live route probe 47712579026 `{"pass":7,"fail":0,"unmeasured":1,"surfaces":8}` with check 1c PASS. Two residuals are the owner's to give: the Datamuse ruling, and the Courier's model id (Layer 2 prints no verdict until it changes).
