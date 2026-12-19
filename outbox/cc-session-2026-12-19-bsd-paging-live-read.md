# BSD broadcasts paging: the deploy of the fix stopped at the ratchet's own mutation, 2026-12-19

Owner, 2026-12-19: "Fix the BSD first-page limit". Scope of this record: what stood between the fix and production, and the one-file change that clears it. The live read of the paging itself is a separate, later section (below, STAGED).

## What I found first (Rule 100: the premise, tried before building)

The premise "the fix does not exist yet" was false. `git log -- src/bsd-paging.js` shows relay commit `bac2fca` (2026-12-19 00:15:17Z, another session, cited section 8 of `docs/CC-CMD-2026-12-18-archive-streams-gap.md`, which holds my 2026-12-18 finding): `readAllPages` in `src/bsd-paging.js`, the route in `src/index.js` serving the merged listing with `X-Broadcast-Complete` and `X-Broadcast-Paging`, `scripts/check-bsd-paging.mjs`, `scripts/mutate-bsd-paging.mjs`, and a backfill repair. I built nothing that duplicates it (BUILD-ON-A). Checks I re-ran on origin's tree: `check-bsd-paging: ok`; `mutate-bsd-paging: 13 mutations: 13 caught, 0 not`. Callers of `GET /bsd/events/:id/broadcasts`, searched in the client, the laboratory, field-tonight and `src/*.js` of the relay: none (the client's one `/broadcasts` line is `/bundesliga-bapi/broadcasts`, a different route); the callers are the backfill and probe workflows, so the up-to-10 upstream calls per request (`MAX_CALLS`) are bounded by those runs.

Live at 00:35Z, before I knew the deploy state: 5 of 5 events still served the first page, no `x-broadcast-complete` header, `x-field-manifest` `2026-12-18T20:11:26Z`:

| event | count | rows served |
|---|---|---|
| 657222 | 121 | 50 |
| 210211 | 51 | 50 |
| 210213 | 46 | 46 |
| 213789 | 122 | 50 |
| 214236 | 232 | 50 |

## Why it was not live: the deploy gate

Deploy run 50416698750 (`workflow_dispatch`, created 00:15:50Z, on `172741b`, which contains `bac2fca`) concluded **failure** at 01:01:47Z: 210 steps, 1 failed, step 65 `No absence-collapse site appears beyond the baseline`; every step after the deploy step carries no `if`, so the Worker was not deployed. The guards run on my own pushed docs commit `f4dcae8` (50417574714, created 00:22:44Z, which also contains `bac2fca`) concluded failure on the same step (74): 94 of 95 steps green.

Both logs read (not inferred): `MUTATION NOT CAUGHT: a new collapse in src/ passed the ratchet`, then `ratchet OK: no op in field-relay-nba rose above ...`, then `Process completed with exit code 1`. That is not a new collapse. `scripts/absence-collapse-ratchet.sh` first writes a file `src/__absence_mutation__.js` holding one `|| []`, requires the checker to turn red, and only then runs the real check (Rule 90 in the script). It did not turn red, because the baseline had one site of slack.

The premise tried with one command, on a clean tree with the checker CI clones (jubilant-bassoon `656f512`): `below baseline: field-relay-nba flagged [|| []] 197 < 198 — lower it`. `bac2fca` removed the route's `parsed?.results || parsed?.data || parsed?.broadcasts || []` chain, a real improvement (the same chain I had named in the finding), and did not lower the baseline, so 197 flagged sites against a baseline of 198 let the mutation's new site pass.

## The change

`docs/absence-collapse-baseline.json`, written by the script's own documented command (`node <jubilant-bassoon>/scripts/check-absence-collapse.mjs "$PWD" --require=field-relay-nba/src/index.js --write-baseline=docs/absence-collapse-baseline.json`), not edited by hand. Diff against `HEAD`: 3 insertions, 4 deletions.

| change in the file | what it is |
|---|---|
| `written` 2026-12-11 to 2026-12-19; `heads` `653563ef` to `f50cce9` | the tool's provenance fields |
| removed `src/index.js :: : (parsed?.results \|\| parsed?.data \|\| parsed?.broadcasts \|\| []);` | `bac2fca`'s real removal |
| removed `src/context-assembler.js :: const _shots = _sm?.shots \|\| _sm?.results \|\| _sm?.statistics \|\| [];` | the line is no longer in `src/context-assembler.js` (`grep _shots` finds nothing); removed by an earlier commit and not accounted for in the baseline until now |
| added `scripts/mutate-bsd-history-context.mjs :: "a${_xgA.toFixed(2)}...` | a `|| []` inside a quoted anchor string in a mutation script (line 24), counted by the current checker; not executable code. Accepted as the tool wrote it. A cleaner fix is to assemble the string as the ratchet script does; that is another session's file and was not touched (Rule 69). |

Net: `|| []` 198 to 197. The baseline can only ratchet down, and the mutation requires it to equal the real count.

Artifact, run on the changed tree with the CI checker: `JB_CHECKOUT=<jubilant-bassoon 656f512> bash scripts/absence-collapse-ratchet.sh` printed `ratchet OK` and exited **0** (it exited 1 with `MUTATION NOT CAUGHT` before the change, same command, same checker). Only the ratchet's own two readers use the file (`scripts/absence-collapse-ratchet.sh` and `deploy.yml`).

## STAGED: the live read of the paging

STAGED: `GET /bsd/events/:id/broadcasts` serves the whole listing (rows equal to the body's `count`, `X-Broadcast-Complete: true`, `X-Broadcast-Paging` naming the strategy). Blocked by: no successful deploy of `bac2fca`; the baseline change above must land first and `deploy.yml` be dispatched (a push of only `docs/**` does not trigger it). Unblocked when: a deploy run concludes success. Verify: for each of events 657222, 210211, 210213, 213789, 214236, `curl -s -D - https://field-relay-nba.jeffunglesbee.workers.dev/bsd/events/<id>/broadcasts` and compare `count` with `results.length`, and read `x-broadcast-complete`, `x-broadcast-paging`, `x-field-manifest` (newer than `2026-12-18T20:11:26Z`). If `x-broadcast-complete` is `false` or the strategy is `none` for a count above 50, the vendor's paging parameter is none of `next`, `page`, `offset`: find it on a runner with `scripts/bsd-broadcasts-probe.mjs` against the vendor, never by guessing. Coverage when read: 5 events of the 5 sampled on 2026-12-18, not of every event.

Not verified: the backfill repair run (the other session's), and any event outside the five.
