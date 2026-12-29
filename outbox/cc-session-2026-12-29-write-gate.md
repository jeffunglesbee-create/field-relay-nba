# Session 2026-12-29: the two open write routes take the relay secret

Owner, 2026-12-29, to the six-hour plan: "Yes to all".

## What changed

- `POST /archive/game` and `POST /journalism/game-complete` require `X-FIELD-Relay`; without it, 401.
- Every write call in the Worker sends it: AFLW seed, yesterday catch-up, seed, CFL, finalize, recap catch-up, GameDO.
  Runner scripts and their workflows send it too.
- Golf: the served app posted round and playoff rows from the browser, which the 2026-10-14 work order did not list.
  `src/golf-archive.js` writes them from the journalism cycle. App commit: the two posts are removed (smoke 1371 of 1371).
- Two deliberate-break tests had targets on lines that changed; both re-pointed (12 of 12, 44 of 44).
- `scripts/check-team-identity-columns.mjs` was already failing 8 of 15 on the untouched tree (its table lacked columns;
  no workflow runs it). Fixed in its own commit.

## Verified here, before the push

- `scripts/check-archive-write-gate.mjs`: 21 cases, including one real run of the journalism cycle; 13 of 13 breaks caught.
  Its first run of the cycle found the golf step placed outside the job; fixed before any commit.

## Not verified here

- The deployed Worker and the Actions secret holding the same value: shown only by the reads after the deploy.
- The golf writer against ESPN's live feed: no PGA round is in play on 2026-12-29 (the season's latest golf row is 2026-12-14).

## After the deploy

Deploy run 52518908959 (commit b25142265), 240 steps, passed. Probed on the live relay at 12:55 UTC with an empty body:
`/archive/game` and `/journalism/game-complete` each answered 401 with no header and 401 with a wrong one.

Not yet measured: a scheduled write getting through. Game rows are written around 10:00 UTC (the last was 10:01:56, before
the deploy), so it is read 2026-12-30 10:20 UTC. A POST with the right secret was not sent by hand.

## The check reads all of src/

The caller row read five named files, so a new unguarded write in any other file passed. It now reads every `src/*.js`. Shown first:
with an unprotected `POST /archive/game` added to a scratch copy's `src/drama-row.js`, the old row passed 24 of 24 and the new one
fails ("call sites is 10, expected 9"). On the real tree 24 of 24 hold and `--mutate` catches 18 of 18.
