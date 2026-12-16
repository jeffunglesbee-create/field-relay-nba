# Session 2026-12-16: the BSD `unavailable_players` values probe (owner decision 5.3, "Run the probe")

Rule 67 session doc. Part of the GIO source-resilience work; the route's CC-CMD is `docs/CC-CMD-2026-12-14-v2-gio-route.md` (section 12 records this). No `src/` file is touched, so nothing deploys.

## 1. Why

Decision 5.3 of `outbox/cc-session-2026-12-15-gio-source-resilience-findings.md`: may BSD's `unavailable_players` stand for `context.injuriesCount` for soccer? ESPN's NHL and NBA count is injuries. BSD's list is availability for the match, and what it covers (injury, suspension, illness, a coach's decision) depends on its `status` and `reason` values. Those values had never been read. The owner's answer, 2026-12-16: "Run the probe."

## 2. What exists, and what this builds on (BUILD-ON-A)

| existing | what it read | why it is not enough |
|---|---|---|
| `scripts/bsd-lineups-probe.mjs` + `bsd-lineups-probe.yml` (CC-CMD-2026-10-10-bsd-predicted-lineups, Task 4, DONE 2026-10-11) | whether `reason` was null or not, over 3 finished events | artifact `outbox/bsd-lineups-probe-latest.json`: `players_total 0`, "UNMEASURED, not zero". No value was recorded. |
| `scripts/bsd-gio-fields-probe.mjs` (run 49608463993, 2026-12-15) | the KEYS of the lineups answer for 1 finished and 1 open event | `unavailable_players.{home,away}[] {id, name, short_name, status, reason}`, every field a `string` or `number` by type; the values were not read. |

Neither is modified. The new probe imports `makeClient` from the second and `reasonRate` from the first, and runs the old rate over the wider sample for continuity.

## 3. What was built

- `scripts/bsd-unavailable-values-probe.mjs`: lists the first page (limit 100) of BSD's events for UTC yesterday, today and tomorrow; samples up to 25 pre-match, 25 finished and 4 other-status events, one league in turn so the sample is not one league; reads each one's `/lineups/`; tallies every entry's `status` and `reason` verbatim, their pairs and the entry key sets, per state. It records no player name and no player id. It does not say what a value means.
- Controls: a positive one (a lineups answer that is 200 AND whose `event_id` is the id asked, and every 200 answer must be), a negative one (a nonexistent event's lineups must not answer 200), and `--require-players` (a run that read no entry fails as UNMEASURED rather than reporting a tally of nothing).
- Coverage printed where the verdict is (Rule 91): events listed, sampled of available per state, leagues sampled of listed, answered of asked, entries and events with entries, calls made of the budget.
- Budget: 58 calls, about 6 a second (150 ms apart) against BSD's documented 10 a second per IP; the hard cap is 60 and a plan over it throws before any call. Football is free, so the cost is the rate limit (`docs/CC-CMD-2026-10-10-bsd-measure-before-building.md`, Task 5).
- `scripts/mutate-bsd-unavailable-values-probe.mjs`: 42 mutations; each anchor is asserted unique and applied, the mutated copy runs from a temp directory with its two imports pointed at the real files.
- `.github/workflows/bsd-unavailable-values-probe.yml`: dispatch only; runs the self-test and the mutations, then the live read with `BSD_API_TOKEN`, then commits `outbox/bsd-unavailable-values-<stamp>.{json,txt}` through `scripts/probe-commit-retry.sh`, then fails the job if the probe step failed.

## 4. Verified here

| claim | artifact |
|---|---|
| the self-test passes | `node scripts/bsd-unavailable-values-probe.mjs --self-test`: **28 of 28** rows |
| the self-test can fail | `node scripts/mutate-bsd-unavailable-values-probe.mjs`: **42 of 42 caught**. The first run caught 41; one survivor (events-with-entries per state was not asserted) was closed by adding that to row V10, not by deleting the mutation. |
| the guards that read a new script or workflow | rc 0: `check-no-bdl`, `check-relay-secret-gates`, `check-no-literal-secret-writes`, `check-workflow-if-eval`, `check-workflow-timeouts`, `check-exposed-secrets`, `check-ancestor-guard-census`, `workflow-yaml-check` |

## 5. Verified live (read 2026-12-16)

- **Run:** `bsd-unavailable-values-probe.yml` run 49858089065, success; artifact `outbox/bsd-unavailable-values-20261216T172156Z.json` (+ `.txt`), committed by the bot and pulled.
- **The staged command was run on that artifact, rc 0:** `bsd-unavailable-values-20261216T172156Z.json events listed 85 across 3 day(s) (first page of each, limit 100); sampled 52 (pre-match 25 of 55, finished 23 of 23, other 4 of 7) across 22 of 22 league(s) listed; lineups answered 200 for 52 of 52; 128 unavailable entries in 29 of 52 answers; calls made 56 of the budget 60`.
- **Values:** `status` is `injured` 124 and `suspended` 4 and nothing else; `reason` has 32 distinct values; all four suspensions carry `status: suspended`, all other entries `injured`; entry keys `id name reason short_name status` in 128 of 128; negative control HTTP 404; no rate-limit headers.
- **Not measured:** whether an empty list means none or not reported (21 of 52 answers carried the containers and no entry); a live (in-play) match's list (4 sampled "other" events); the per-call cost of serving it.
- **Recorded for the owner:** section 12 of `docs/CC-CMD-2026-12-14-v2-gio-route.md`.

## 6. What this does not decide

Nothing about serving. `context.injuriesCount` stays `null` for soccer and `unavailable_players` stays unread by the relay until the owner chooses from the four options (keep null; a differently named field; `injuriesCount` from the `injured` entries only; never) with the values on the record.
