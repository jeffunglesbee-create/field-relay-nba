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

## 5. NOT verified: the live read (STAGED until the dispatch is read)

- **What is staged:** the values themselves. The sandbox cannot reach `sports.bzzoiro.com` and the token is a repository secret, so only a runner can read them.
- **Unblocked when:** `bsd-unavailable-values-probe.yml` is dispatched and its artifact is committed.
- **Verify (Rule 89, an artifact, not a feeling):**

```
node -e '
const fs=require("fs");const f=fs.readdirSync("outbox").filter(n=>/^bsd-unavailable-values-.*T.*Z\.json$/.test(n)).sort().pop();
const o=JSON.parse(fs.readFileSync("outbox/"+f,"utf8"));
console.assert(o.failures.length===0,"failures",o.failures);
console.assert(o.values.entries_total>0,"no entry read");
console.assert(o.negativeControlStatus!==200,"negative control");
console.log(f,o.coverage);'
```

- **Done condition (Rule 87):** that command exits 0 and prints a coverage line with a denominator. The values are then read by a person and recorded in section 12 of the route CC-CMD; the decision between the four options stays the owner's.

## 6. What this does not decide

Nothing about serving. `context.injuriesCount` stays `null` for soccer and `unavailable_players` stays unread by the relay until the owner chooses from the four options once the values are on the record.
