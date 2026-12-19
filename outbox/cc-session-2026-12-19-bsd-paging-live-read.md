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

## Read, 2026-12-19 02:19Z: the deploy, the live paging, and one guards step that was mine

**Deploy.** Run 50425321924 (`workflow_dispatch`, created 01:27:25Z, on `20f00a4`, which contains `bac2fca`, `ddcfcb1` and `8b57502` and differs from `8b57502` only by the bot's `outbox/.drive-uploaded` ledger; `src` and the baseline are identical) concluded **success** at 02:04:38Z: job `deploy` 210 of 210 steps, job `verify` 19 of 19. The ratchet step that failed in run 50416698750 passed.

**Live paging, 51 events.** After the deploy, `GET /bsd/events/:id/broadcasts` for the 5 events of the first sample and then for every distinct `bsd_event_id` on the `/context/date` slates of 2026-12-13 to 2026-12-18, 2026-12-20 and 2026-12-21 (the 12-20 and 12-21 slates had none; the one id on the 12-19 slate, 657222, was probed separately): **51 of 51 served whole** (`results` length equal to the body's `count`, every row `id` distinct, `X-Broadcast-Complete: true`). Coverage: 51 events, every id those slates carry, not a sample of them; events outside those dates are not read.

| event | count before the deploy | rows before | count after | rows after | complete | paging |
|---|---|---|---|---|---|---|
| 657222 | 121 | 50 | 121 | 121 | true | none |
| 210211 | 51 | 50 | 51 | 51 | true | none |
| 210213 | 46 | 46 | 46 | 46 | true | none |
| 213789 | 122 | 50 | 122 | 122 | true | none |
| 214236 | 232 | 50 | 232 | 232 | true | page |

Across the 51: 30 have a count above 50, 9 above 200 (the largest 408); `X-Broadcast-Paging` is `none` for 42 and `page` for 9. The 9 that paged are the 9 above 200.

**Two expectations I wrote into the scheduled read were wrong, and the data says why.**
- I expected `X-Broadcast-Paging` to name a strategy wherever the count is above 50. It is `none` for 121 and 122 rows because the route's first call asks for `limit=200` and the vendor honours it, so the whole listing arrives in one call; `page` appears only above 200. So the vendor's paging parameters are `limit` (honoured at 200 rows, observed) and `page` (the second and later pages, observed on 9 events). `next` is absent and `offset` was never needed. Nothing about the vendor was guessed; the three strategies the route tries in order are the ones that did the work.
- I expected `x-field-manifest` to be newer than `2026-12-18T20:11:26Z`. It reads `2026-12-18T20:11:26.272Z` before and after the deploy, so it is not a deploy marker; the deploy proof is the new `x-broadcast-complete` header and rows equal to the count.

**The STAGED claim above is RESOLVED** (unblock: deploy run 50425321924 concluded success; verify: the table). Not verified: the backfill repair run, which is the other session's, and the cost of a paged request (a count above 200 is two or three upstream calls and the route sets no `cf` cache on them; the only callers are the backfill and probe workflows, per the search above).

**Guards run 50425268128 on `8b57502` failed on one step, 87 `HANDOFF close-outs name a session doc that exists`, and the cause is mine.** Log, read: `248 close-out(s) in HANDOFF.md; 241 name a session doc, 7 do not (budget 6) ... FAIL a close-out names a session doc: 7 without, budget 6`, newest without: my entry of `ddcfcb1`. I had written `Record: outbox/...`, and `scripts/check-closeout-session-doc.mjs` reads a `Session doc:` marker. I ran the citation and claims checks before the push and not this one, which is the miss. Reproduced locally before the change (`7 without, budget 6`, exit 1); the marker is added in the entry (see the HANDOFF line), and the check's result after is in the commit that carries this section. Not read: a guards run on that commit.

## Read, 2026-12-19 03:25Z: the guards run on the pushed record is green

Run 50432281638 (`Repo guards`, `push`, on `f1b4ef8`, created 02:33:02Z, concluded **success** 03:15:45Z): job `guards` 95 of 95 steps success, 0 failure, 0 skipped, 0 cancelled. The three steps this record is about: step 74 `No absence-collapse site appears beyond the baseline` success (03:09:49Z), step 83 `CC-CMD status lines are greppable and consistent` success (03:10:31Z), step 87 `HANDOFF close-outs name a session doc that exists` success (03:14:31Z). Read through `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/50432281638` and `.../jobs?per_page=100`; coverage: the 1 guards run on the pushed commit, all 95 steps.

Where this leaves the thread: the paging fix is deployed and read live (51 of 51 events whole), the baseline is 197 and the ratchet's own mutation turns red as designed, and the HANDOFF entry that failed step 87 now carries its `Session doc:` marker with the check green on a runner, not only locally. Still open and not mine: the backfill repair run (the other session's), and the cost of a paged request (a count above 200 is two or three upstream calls, no `cf` cache; the only callers are the backfill and probe workflows).

