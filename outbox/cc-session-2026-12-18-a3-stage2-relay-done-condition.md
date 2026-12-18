# A3 stage 2, relay side: the first production read (2026-12-18 21:33Z). PARTIAL: the record is live and writing; no comparator has been observed yet

**What this is.** The first read of the done condition set in `outbox/cc-session-2026-12-18-a3-stage2-relay.md`, taken after the push. It does not meet the condition (`coverage.compared >= 1`) and says why. A later read is scheduled and will be a new dated file, not an edit of this one.

## What was pushed and what it did

| item | value | how read |
|---|---|---|
| pushed heads | relay `72058c3` (code `b3507ac`), client `29d5ee7`, lab `40b2faa4` | `git ls-remote origin refs/heads/main` equals `git rev-parse HEAD` in each, after each push |
| relay deploy | run 50384807358, `deploy` job success; step 173 `Deploy to Cloudflare Workers` success, completed 2026-12-18T21:31:16Z | `gh api .../actions/runs/50384807358/jobs` |
| the new gate step in the deploy | step 138 success (21:28:03Z) | same |
| the new gate step in the guards | step 93 success (21:34:01Z) | `gh api .../actions/runs/50384807846/jobs` |
| CONTRACTS.md identity check | success on the relay push and on the client push | `gh api .../actions/runs?head_sha=...` |
| lab `verify` and `guards` | both success on `40b2faa4` (runs 50384842827, 50384842879) | same |

## The guards run is red, and the cause is not this change

Run 50384807846 (`Repo guards`) concluded **failure**. Two steps failed, and they are the same two that failed on the previous push to main, `8d3a7ba` (run 50376745113, 2026-12-18T19:57Z), which carried none of this work:

| step | failure | where it comes from |
|---|---|---|
| 10 `every push-retry loop verifies the push landed` | `.github/workflows/archive-streams-probe.yml -> probe / Commit the counts` has a push-retry loop with no landing check after it | the file was added by commit `547d46e` (2026-12-18 18:54Z, "file the archive null-streams CC-CMD with a read-only ESPN probe..."); `git log` shows no other commit touches it, and none of `b3507ac` or `72058c3` does |
| 83 `CC-CMD status lines are greppable and consistent` | `333 without, budget 331 (ratchet)`: two CC-CMDs filed without a `**Status:**` line; and `CC-CMD-2026-12-17-picks-persistence-priority-backfill.md` has a status that opens `PART 3 SUPERSEDED (owner ruling 2026-12-18 ...`, a word outside the vocabulary | filed by commits other than this work, which files no CC-CMD and edits neither of those two; the guards run on `cbaa4f7` (2026-12-18T12:02Z) was green, so both began after it |

Both reproduce locally with identical output on `8d3a7ba` and on this tree (`python3 scripts/check-push-lands.py`, `node scripts/cc-cmd-status-check.mjs`). Neither was touched: the files belong to other asks (TOUCH-ONLY-A), and the second involves an owner ruling's status wording, which this work must not edit. Reported to the owner in the session, not fixed.

## The done-condition read

`curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/figure-window?date=2026-12-18&limit=50"`, 21:33Z:

```
coverage: {"rows":3,"compared":0,"no_comparator":0,"sport_not_judged":3,"figures":0,"mislabels":0}
1 2026-12-18 21:32:08 game_live_serie a_401874996       | Serie A        game_live  sport-not-judged  figs 0
2 2026-12-18 21:32:17 game_recap_bundesliga_401884700   | Bundesliga     game_recap sport-not-judged  figs 0
3 2026-12-18 21:32:28 game_live_efl league one_401880057 | EFL League One game_live  sport-not-judged  figs 0
```

| clause | result |
|---|---|
| the route answers 200 with the contracted shape | **met** (`ok: true`, `coverage`, `results`) |
| the table was created in production on first use | **met**: the first row is id 1, written 21:32:08Z, 52 s after the deploy step finished |
| `coverage.rows >= 1` | **met**: 3 |
| `coverage.compared >= 1` | **NOT met**: 0. All three rows are soccer, which is `sport-not-judged` by design. No NBA or NHL job has passed through the consumer since the deploy. |
| nothing was lost: every consumer-written brief since the deploy has a row | **met for this cycle**: `/archive/query?date=2026-12-18` shows 4 briefs updated at or after 21:31Z; 3 are consumer-written (cron `game_live`, `game_recap`, `game_live`) and are the 3 rows, the same `id` in both; the 4th is `slate_2026-12-18_cron`, a `slate` row written by a different writer, which records nothing by design |
| the row's `brief_id` equals the briefs `id` | **met** for all three, including the space in `serie a` and `efl league one`, which the briefs `id` also carries |
| a row is never updated | not observable in one cycle: no game has had a second cycle since the deploy |

## Why `compared` is 0, and what was and was not checked

- Tonight's NBA and NHL slate has not started: the relay's `/context/date/2026-12-18` lists 12 NBA games (first tip 2026-12-19T00:00Z) and 7 NHL games (one at 2026-12-18T18:00Z, Blackhawks at Senators; the rest from 00:00Z). It was 21:33Z at the read.
- **Not verified: whether an NBA or NHL cycle has run since the deploy.** The one cycle observed (`cycle_id` `de601986`) wrote three soccer rows. 0 NBA or NHL rows in one cycle is not a finding about the comparator and is not read as one.
- The NHL game that started at 18:00Z has no row. If it is final, its recap is an NHL post-game prompt, which carried no leaders line when read earlier this session, so it would be a `no-comparator` row; none has been written for it in this cycle. Not read further here.
- Unobserved: `leaders` surviving the queue (the field is forwarded by the dominant slate site, and no NBA or NHL job from it has been consumed), and NBA in-play labels (`items_counted` against `items_total`).

## The lab executor

`NODE_USE_ENV_PROXY=1 node scripts/cc-cmd-followup.mjs` in field-laboratory at 21:33Z: `no rows  CC-CMD-2026-08-23-finality-dimension (A3 stage 2, figure-window-record)`, probe `/quality/figure-window?date=2026-12-17`. The state moved from `HTTP 403` to `no rows`, as written in its entry: the route answers and yesterday's UTC date has nothing in it, because the table did not exist yesterday. It reads LANDED from tomorrow's run if tonight's slate writes a row with a comparator.

## Next read, and what it settles

At about 2026-12-19T01:15Z, when the 00:00Z to 01:00Z tip-offs are in play: `coverage.compared >= 1` for `date=2026-12-18` (or the UTC date then current), one `compared` row's `figures[].verdict` read against its `leaders.text`, and any NBA `items_counted < items_total`, which would name an NBA label this extractor does not map. Written as a new dated file in this directory.
