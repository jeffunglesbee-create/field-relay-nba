# Claude Code Command — One-time bypass of the journalism cron dead-hours gate

**Date:** 2026-07-16
**Repo:** jeffunglesbee-create/field-relay-nba (sole)
**Branch:** main — commit directly, do not create a feature branch or PR.

**Explicit, direct user authorization for this specific action, given in chat: "One time approval to bypass dead hours."** This is a real CI/CD-adjacent behavior change to a deliberate, intentional scheduling gate — treat it with the same care as any other explicitly-authorized override tonight (matching the `jq-judge-live-probe.yml`/`jq-calibration-force-probe.yml` precedent), not as a standing instruction to remove the gate.

git remote get-url origin | grep -q field-relay-nba || { echo "WRONG REPO"; exit 1; }; git pull; git log --oneline -5.

Write findings to outbox/dead-hours-bypass-2026-07-16.md. Commit the outbox manifest with `[skip ci]` in the message.

## CONTEXT

`handleJournalismCycle`'s `isLiveHours` gate (`hour>=10 || hour<=2` UTC) is deliberate, pre-existing, correct behavior — not a bug, not touched by tonight's UTC-rollover fix. Two real, currently-open threads are blocked on it:

1. **`journalism-cron-utc-rollover`'s write-side verification** — the `getFieldDateKey()` fix deployed at ~03:00 UTC, right as the gate flipped to dead-hours. No fresh `cron`-sourced write has been observed since; the WNBA `espn:401857070` recap specifically (Valkyries 88 @ Fever 75) is the concrete test case.
2. **`jq-judge-live-verify-and-calibration-watch`'s TASK 2** — needs real elapsed time and real volume of new-formula (`6aed3bb`) briefs to observe whether `brief_type_calibration` trends downward as designed. One forced synthetic row already proved the pipeline wiring works; this needs real games, not another synthetic.

## TASK 0 — Probe

Re-confirm the exact current `isLiveHours` gate condition and where it's checked within `handleJournalismCycle` (line numbers will have drifted). Confirm the real, current UTC hour at execution time to confirm the gate is genuinely blocking right now (don't bypass a gate that isn't actually closed).

## TASK 1 — One-time bypass, not a permanent change

Do not edit `isLiveHours` or its call site in `src/index.js` — that would be a real, permanent behavior change requiring its own separately-scoped review, not what was authorized. Instead, using the same sanctioned CI-as-proxy pattern already established tonight (a one-shot `workflow_dispatch` probe with unrestricted runner egress), manually trigger the real, deployed `handleJournalismCycle` logic for this one occasion — either by directly invoking the relay's own cron-equivalent route if one exists and is reachable, or by building a minimal one-shot probe script/workflow that calls the same real function the cron would call, bypassing only the time gate for this single invocation. Confirm which path is real and available before choosing.

## TASK 2 — Verify

Real, live D1 check confirming new `cron`-sourced brief rows appear post-bypass — specifically confirm `espn:401857070`'s recap now exists with the real 88-75 result. Real `/quality/report` check confirming new-formula scores are accumulating in the calibration pool. Confirm the gate itself (`isLiveHours`) is genuinely unmodified in the committed code — this was a one-time operational bypass, not a code change, and the repo should reflect that.

## DONE CONDITION

Both blocked verifications (UTC-rollover write-side, calibration real-data accumulation) get real data to observe from this one-time bypass, without any permanent change to the dead-hours gate's own logic.

**Confidence scoring:**
- TASK 0 (20 pts): confirms the gate is genuinely active right now before bypassing it
- TASK 1 (50 pts): genuine one-time bypass via a sanctioned CI-as-proxy mechanism, gate itself left untouched in the committed code
- TASK 2 (30 pts): real D1/quality-report confirmation that both blocked threads now have real data

Do not commit unless confidence >= 95. If score < 95, report verbatim and stop.

---

## 2026-12-21 addendum: the finalize step (BUILD-ON-A: added here, not filed as a new CC-CMD)

**Status:** BUILT, committed, deploy to be dispatched by hand (the push to `claude/start-s4sgt1` is merged to main by the auto-merge workflow, and that merge does not trigger `deploy.yml`). Owner orders in chat, 2026-12-21: "Check the page", then "Build the finalize step", then "All at once please". The 2026-07-16 text above stands: the `isLiveHours` gate is untouched, and this addendum does not remove it.

**Finding (measured, not read):**
1. `handleJournalismCycle` returns before its catch-up steps when `hour` is 03:00-09:59 UTC. A game that ends after about 03:00 UTC keeps no score and no `finalized_at` until the 10:00 UTC tick.
2. ARCHIVE_DB: all 11 late games of 2026-12-18 were finalized at 2026-12-19 10:00:47-51 UTC; all 10 of 2026-12-19 at 2026-12-20 10:00:40-47 UTC. Dates 2026-12-10..18 held 0 unfinalized rows at the time of the read.
3. The deployed page, read at 06:17 UTC on 2026-12-21 (field-tonight run 50741642984, `outbox/live-card-probe-overnight-latest.json` there): six finished games of 2026-12-20 (Rangers @ Islanders, Ducks @ Oilers, Pistons @ Celtics, Warriors @ Bucks, Kraken @ Avalanche, Lions @ Vikings) showed "Start time passed, no score served" and no post-game brief. Coverage of that read: 70 cards on the page, 49 matched a relay game row by id; the other 21 were not checked.

**Premise tried first (Rule 100):** that the gap reaches the viewer. One probe command, above, answered it: yes.

**Built:** `src/archive-finalize.js` (`finalizeYesterday`), called once from the dead-hours branch of `handleJournalismCycle`, before the existing backfill. It is the yesterday catch-up (ESPN scoreboard to `POST /archive/game`) and nothing else: no brief, no model call, no slate, no seed. In those hours the UTC "yesterday" is the Eastern day the late games belong to. Three departures from the inline block, each on purpose: it asks the archive first whether any row of the day is unfinalized and makes no ESPN call when none is (Rule 78); its already-scored read is bounded by the indexed `date`; it counts a refused POST as an error instead of as a fill. Budget: at most 23 scoreboard fetches per tick (the two-sided rows of the cron `LEAGUES`), plus one D1 read per finished game and one write per unscored one, against the Worker's `[limits] subrequests = 100000`.

**Checks (local, Rule 90):** `scripts/check-archive-finalize.mjs` (real SQLite reads, a fake ESPN and a fake `/archive/game`; both calls and the single table read from `src/index.js`) and `scripts/mutate-archive-finalize.mjs` (30 of 30 caught after the single-source change; 18 of 18 before it). Wired into `deploy.yml` as a step.

**Single source (2026-12-21, same session, owner: "Start single-source, yes to all, for all"):** the first build kept a copy of the league list and the POST body in the module, because `LEAGUES` was declared inside `handleJournalismCycle` after the dead-hours return. `docs/CC-CMD-2026-12-21-finalize-single-source.md` removed both: `LEAGUES` is at module scope and is handed to the module as `deps.leagues`, and the live-hours yesterday catch-up now calls the same `finalizeYesterday` (ungated, so a game with no row is still inserted). There is one sweep. What the live path gained or changed is listed in that CC-CMD, section "What changed in the live hours".

**Not covered, named:** European soccer that kicks off 05:00-10:00 UTC (the Eastern day is already the next day, so neither this step's "yesterday" nor anything else in the dead hours reaches it) still finalizes at the 10:00 UTC tick.

**Done condition (probe, run inside this session once the deploy lands):** on the first night after the deploy that has a game ending after 03:00 UTC, dispatch field-tonight `live-card-probe` with `overnight: true` and `day` set to that Eastern day, at about 06:00 UTC. `outbox/live-card-probe-overnight-latest.json` must carry `summary.staleUnfinalized` of 0 for games that are over, where the 2026-12-21 06:17 UTC read carried 6. ARCHIVE_DB: `SELECT COUNT(*) FROM regular_season_games WHERE date = '<day>' AND finalized_at IS NULL AND start_time < '<run time minus 4 hours>'` returns 0 before 10:00 UTC.


---

## 2026-12-23 addendum: the recap in the dead hours

**Owner order, chat, 2026-12-23:** "move the recap into the dead hours". It follows the 2026-12-23 measurement in `docs/CC-CMD-2026-12-21-finalize-single-source.md` (Part 2): the finalize step put the score and `finalized_at` of late games into the dead hours, and their recaps still landed at 10:00:52 and 10:00:56 UTC (5 AM Eastern) because the recap catch-up (`src/yesterday-recap.js`, finality-dimension ruling R1(a)) was asked only by the live-hours call. The 07-16 text above stands: the `isLiveHours` gate is untouched; this adds a second, separate call inside the dead-hours branch, as the finalize step did.

**Premises tried first (Rule 100), each with the one command:**
1. *The route works at any hour.* `grep -an "isLiveHours\|getUTCHours" src/index.js`: the gate is read at one place (the cycle's own early return) and `/journalism/game-complete` has no hour test. The 10:00 tick's recaps used the same route.
2. *It adds model calls.* It does not add games: the 10:00 tick would have asked for the same games. The shared KV key `recap-catchup:<eventId>` (TTL 2 days) stops the 10:00 tick from asking again (the end-to-end case in `check-yesterday-recap` asks, then asks again and gets 0 enqueued, 3 deduped). The calls move earlier, up to 4 per tick (`RECAP_CATCHUP_MAX_PER_TICK`), NBA only (`RECAP_CATCHUP_LABELS`; no league was added).
3. *The ESPN finals list is the right source.* It is not, in the dead hours: the finalize step skips ESPN when nothing is unfinalized, so a game finalized one tick earlier would never be offered again. The candidates are read from the archive instead (`recapCandidatesFromArchive`: the day's finals in a listed league with a score, no `game_recap_<sport>_<id>` row, and a `finalized_at` at least `RECAP_DEAD_HOURS_MIN_AGE_MIN` = 10 minutes old).
4. *Nothing else asks for these recaps.* GameDO asks within about a minute of a final it holds (2026-12-23: final 02:45:29, recap row 02:46:41). The 10-minute age is there so a pass never sees "no recap yet" for a game GameDO has just asked about and asks a second time. The cost is that a game the finalize step stamps gets its recap request on the next 15-minute tick, not the same one.

**Built:** `recapCandidatesFromArchive` and `RECAP_DEAD_HOURS_MIN_AGE_MIN` in `src/yesterday-recap.js`; in the dead-hours branch of `handleJournalismCycle`, after the finalize step and before the backfill, one candidates read and (only when there are candidates) one `enqueueYesterdayRecaps` call, inside its own try (Rule 5), its result in the cycle's return value (`recap:`) and in the "backfill complete" early return. `check-yesterday-recap` gains the candidates cases on real SQLite and the wiring order; `mutate-yesterday-recap` 44 of 44 (one equivalent mutant named in its source).

**Checks run locally:** the whole `scripts/check-*.mjs` sweep (no new red against the clean-tree baseline of 14), all 73 flagged non-network `check-*` commands of `deploy.yml`, the absence-collapse ratchet (exit 0; a first mutant text of mine tripped it and was rewritten), empty-catches at its baseline of 112, `check-no-bdl`, `check-imports-resolve`.

**STAGED on the deployed Worker (Rule 74):** (verifier: dead_hours_recap_catchup @ relay/staged-verification.yml) blocked by the deploy (hand-dispatched) and by a night with a late NBA final that no client held. Verify after such a night: `SELECT g.espn_event_id, g.finalized_at, b.source, b.created_at FROM regular_season_games g JOIN briefs b ON b.id = 'game_recap_nba_' || g.espn_event_id WHERE g.date = '<the Eastern day>' AND g.sport = 'NBA'`: for a game finalized in the dead hours, `created_at` must be between that `finalized_at` + 10 minutes and 09:59 UTC, where on 2026-12-22 it was 10:00:52 and 10:00:56. The log line is `[RECAP-CATCHUP] dead hours {...}`.

**Verifier added 2026-12-23** (check 22 of `scripts/verify-staged-items.mjs`): the claim was committed with no verifier and failed the staged-claim gate on that day's deploy. It judges NBA finals stamped 03:00-09:29 UTC after 2026-12-24 03:00, from both game tables; a `completion-trigger` recap at or after 10:00 is FAIL, one written at least 10 minutes after the final and before 10:00 is PASS, and nothing to judge is PENDING.

**Deployed, and how (2026-12-23, recorded at 20:15 UTC):** the owner cancelled and then postponed the deploy that was dispatched for this change (run 51361374825, cancelled with its "Deploy to Cloudflare Workers" step never started). The code was nevertheless deployed by two LATER runs that were not dispatched for it, because it was already on main: run 51384775585 (workflow_dispatch, 16:41 UTC, head `7d912460`) and run 51412434805 (push, 18:55 UTC, head `8efb339d`). Both contain the recap commit `a24bd8b2` and its call in `src/index.js` (checked: `git merge-base --is-ancestor`, and the call text present in each head), and in both "Deploy to Cloudflare Workers" and the deploy gate succeeded. So the dead-hours recap has been live since about 17:25 UTC on 2026-12-23. It acts only from 03:00 to 09:59 UTC, so it has made no call yet; its first possible tick is 03:00 UTC on 2026-12-24. The planned re-dispatch at 20:15 UTC was NOT made, since it would have redeployed the same code.

**Verified on a deployed night (2026-12-24 06:32 UTC; Eastern day 2026-12-23, 15 NBA games):** PASS. The 12 games finalized from 03:00 UTC on each have a recap created 935 to 954 seconds (15m35s to 15m54s) after `finalized_at`, all `completion-trigger`, all inside the dead hours; on 2026-12-22 the equivalent recaps landed at 10:00:52 and 10:00:56. The pattern is the design's: the finalize step stamps a game on one 15-minute tick, the recap ask (finals at least 10 minutes old) goes out on the next. Rows: finalized 03:00:26 recap 03:16:04; 03:15:23/24/24 recaps 03:31:10/14/18; 03:30:26/29 recaps 03:46:03/09; 03:45:24 x2 recaps 04:01:01/05; 04:30:24 recap 04:45:59; 05:45:24 x2 recaps 06:01:01/06; the last, finalized 06:15:24, recap 06:31:03 (not yet there at the first read, 06:30:35, then present). The 3 games finalized before 03:00 (02:30:26 x2, 02:45:24) got their recaps 17 to 22 seconds after the final: the GameDO path, and not evidence for this change. No `game_recap_nba_*` id has two rows (the duplicate query, over every recap created since 2026-12-23 00:00 UTC, is empty).

What this does not show: the log line `[RECAP-CATCHUP] dead hours {...}` was not read (the recap rows' timing is the evidence); and 12 games in a night did not reach the 4-per-tick cap (the busiest tick, 03:15, asked for 3). A night with more than 4 finals on one tick would be the first to exercise the cap in the dead hours.
