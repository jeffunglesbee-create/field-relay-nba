# Session 2026-12-28: the GIO editorial block wired at the two backfills

**CC-CMD:** `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md` (Status IN PROGRESS until the post-deploy probe is committed). **Owner decision, 2026-12-28, quoted:** "backfills only, last in priority" (answer to "Wire the block to the backfills only, last in priority?"). Same day, mid-work: "don't re-tread old decisions, always defer to other sessions". Both are applied: the decision is built as given, and where the work met another session's ground (the scoring-era ledger) it was left alone.

**HEAD progression:** `5586a1af` (this session's earlier record) -> merged `b2c1e018` (a parallel session's "undeployed src watch" chore; no file overlap, checked by `git diff --stat HEAD...origin/main` over the files this work touches) -> the commit that adds this file.

## What was built

| file | change |
|---|---|
| `src/context-assembler.js` | `archiveGameFields(row, finalizedAt = row.finalized_at)` returns `{ date, finalized_at, espn_event_id }`, exported. Priority 35, budget 240 and the guard are unchanged. |
| `src/index.js` | `executeGameBriefBackfill` and `GET /backfill/game-briefs` spread the helper into their `assembleContext` object. The second backfill's two SELECTs gain `g.finalized_at AS archive_finalized_at` (aliased so `runQualityChain`'s `game.finalized_at` still reads nothing there: scores unchanged). `GET /journalism/context-probe` gains `?archive=YYYY-MM-DD:ESPN_EVENT_ID[,...]` (max 10): per row `found`, `finalized`, `routeStatus`, `editorialBuilt`, `editorialTokensEst`, `editorialKept`, `assembledTokensEst`, and `checked N of M`. A malformed pair is refused before any read. |
| `scripts/check-gio-editorial-wiring.mjs` (new) | Rows W1 to W7; `--mutate` 27 mutants. W2 and W3 evaluate the call literal read out of `src/index.js` for each backfill, so the check holds what the code really hands over. |
| `.github/workflows/deploy.yml`, `guards.yml` | One step each running the check and its `--mutate`, `if: always()` (rule D1). |
| `outbox/gio-editorial-packet-shots-probe-2026-12-28.{mjs,out}` | The 60-match packet probe and its output (the script's own run). |
| `docs/CC-CMD-2026-12-28-backfill-route-dim11-fact.md` (new) | The follow-up the scoring finding needs. |

**Not built, on a measurement:** CC-CMD task 3 (make `statesShooting` see the packet). `src/shot-figures.js` is unchanged. See the CC-CMD's outcome table.

## Premises tried to refute before building (Rule 100)

Each has its command and coverage in the CC-CMD. In short: every finalized `regular_season_games` row has an `espn_event_id` (0 of 7,337 without), and all 260 finalized `postseason_games` rows do not (the guard returns `''` for them); only the editorial builder reads the three handed-over keys (static grep, plus a reviewer's Proxy trace over 12 sport shapes); `wrangler.toml [limits] subrequests = 100000`, so ~21 operations per game at `?limit=50` is nowhere near a limit; the packet's own clauses state no shooting figure (60 of 60 by me, then 2,219 of 2,352 by a reviewer who tried to refute it and found 6 callback quotes about an earlier match, so the claim is worded "about this match").

**One premise the CC-CMD itself carried was wrong:** task 4 said to use `/journalism/context-probe`. Its scoreboard games carry none of the three fields, so the block is `''` there before and after the change. The `?archive=` mode exists for that reason.

## Independent review (workflow `wf_537ac226-742`, three lenses, told to refute)

Run on the first version of the diff. What it found and what was done:

| finding | action |
|---|---|
| Selecting `g.finalized_at` changed `GET /backfill/game-briefs` scoring (+20 on a finalized row, same prose) | the column is aliased; scoring unchanged; row W6 pins the alias; follow-up CC-CMD filed. Not an era bump: that is the finality-dimension work's ledger. |
| W6 passed with the hand-over commented out; counted a nested hand-over; literal denominator "of 6" | comments stripped before every source read; the two backfills' real literals are evaluated (W2, W3); denominator is counted from the file (`6 of 6`). |
| W2 and W3 tested the check's own object, not the one `src/index.js` builds | now read out of `src/index.js` and evaluated. |
| W5 passed with a duplicate registration, a `sports` filter, or a computed priority | all three now fail; mutants M12 to M14. |
| no mutant made W2 the red row | M5, M11, M16 to M20 do. |
| W4 blind to bracket access, spread, destructuring, aliasing | patterns added; mutants M9, M10. |
| W7 title said "never"; regex missed `shots 27-6` | reworded to "about this match"; regex extended; callback carrier recorded (6 of 2,219). |
| probe: no `:` bound as `"undefined"`; empty block did not say why | pairs validated; `routeStatus` added. |
| the review's own probing made 133 of ~1,663 live reads fail with D1 overload | disclosed in the CC-CMD; transient; none retried. |

## Verified here, and what is STAGED

**Verified, with artifacts:** `node scripts/check-gio-editorial-wiring.mjs` 7 of 7 rows; `--mutate` 27 of 27 caught, each red in its intended row; `check-gio-r2-depth` (+ `--mutate`), `check-gio-journalism`, `check-shot-figures` (56 of 56), `check-recap-assembles-context` (+ `--self-test`), `check-bsd-history-context`, `workflow-yaml-check` (310 files, 0 failing), `check-doc-checks-always-run`, `check-no-bdl`, `absence-collapse-ratchet`, `check-empty-catches` at the baseline of 112. The probe's behaviour was exercised offline through the real Worker (fake D1, stubbed fetch): unbound database 503, malformed pairs refused with 0 D1 calls, a found finalized row `editorialKept: true` at 104 estimated tokens, an unfinalized row `routeStatus: 404`.

**STAGED (Rule 74):** the live probe. Blocked by: the deploy. Unblocked when `deploy.yml` finishes for the pushing commit. Verify:

```bash
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/journalism/context-probe?archive=2026-12-27:401878735,2026-12-26:401878731,2026-12-20:401884693,2026-12-20:401882759,2026-12-20:401874777" \
  | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.log("checked",d.checked,"of",d.of); for (const r of d.results) console.log(JSON.stringify(r))'
```

Expected shape: `checked 5 of 5`; per row `found: true`, `finalized: true`, `editorialBuilt: true`, `editorialTokensEst` between about 90 and 260, and `editorialKept` true or false. The done condition needs `editorialKept: true` on at least one real game; if it is false on every sampled game, that is reported verbatim as the owner's ruling meeting the 600-token budget, and neither the priority nor the budget is changed here.

## Carry-forwards, each with a home

- Scoring input for the second backfill: `docs/CC-CMD-2026-12-28-backfill-route-dim11-fact.md` (needs an era; the owner's or the finality-dimension session's).
- The registry `sports` keys against the archive's labels (La Liga, Serie A, Ligue 1, the European cups, the EFL and the FA Cup get no `soccer_xg`, no ESPN summary at the backfills): added to the editorial CC-CMD as finding 2.
- A packet "smaller share of the shots" beside a module line "State no shot count" (2 of 12 packets): the same finding, latent until that mapping changes.
