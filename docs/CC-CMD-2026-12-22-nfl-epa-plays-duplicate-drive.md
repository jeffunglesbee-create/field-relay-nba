# CC-CMD 2026-12-22: `/nfl/epa/plays` serves the drive in progress twice

**Date:** 2026-12-22. **Repo:** field-relay-nba. **Status:** OPEN. Filed from `outbox/cc-session-2026-12-22-nfl-live-plays.md` (Rule 87.4: the finding is out of scope of that session, so it gets its own CC-CMD). BUILD-ON-A: searched `docs/` by content (`drives.current`, `current drive`, `epa/plays`) and found no CC-CMD that covers it; the route's own CC-CMD is field-laboratory `docs/CC-CMD-2026-08-27-relay-per-play-epa.md` (CLOSED 2026-08-27, no ruling or hold on this).
**Rulings and holds read:** `docs/CC-CMD-2026-08-27-relay-per-play-epa.md` (the route is a transcription; `currentDrive` is the index the client keys on; Rule 60: the relay owns the contract). Nothing there forbids serving a play once.

## What was measured (Rule 73: 2026-12-22, ~04:20Z, event 401873139, NE at KC, in progress, by curl against the deployed route and the ESPN summary)

- `GET /nfl/epa/plays?event=401873139`: 156 plays, 155 distinct `id`, `driveCount` 22, `currentDrive` 21.
- In the ESPN summary the last element of `drives.previous` and `drives.current` are the same drive (id 40187313919). The route builds `all = prev.concat([drives.current])` and tags each play with the index of its drive, so the drive in progress is served under two indexes.
- After the game ended (same event, `STATUS_FINAL`, read after the final whistle on 2026-12-22) `drives.current` is absent and the summary holds 198 plays, 198 distinct: the duplicate exists only while a drive is in progress.

## What is NOT known

Who is hurt. The one consumer found, jubilant-bassoon `_fetchNFLGameEpa` (`src/legacy/field.js` ~7283), keeps plays with `drive === currentDrive`, so it reads the drive once. A consumer that sums across drives (a game total, a play count) would count the in-progress drive twice. field-laboratory: `grep -rln "currentDrive\|epa/plays" src scripts` found none (2026-12-22). So this is a contract defect with no measured victim.

## Probe block (run first, at HEAD)
```
git log --oneline -5
grep -an "const all = drives.current ? prev.concat" src/index.js
grep -an "drive: i" src/index.js
node scripts/nfl-epa-transcription-check.mjs
```

## Task 1: serve a play once
In the `/nfl/epa/plays` handler (`src/index.js`, the `all.forEach((d, i) => ...)` loop): when `drives.current` has the same `id` as the last element of `drives.previous`, do not index it twice. Keep `currentDrive` as the index of the drive in progress and keep every drive's index stable for the drives before it (the client keys on `currentDrive`). The simplest form drops the matching last `previous` element and lets `current` carry the index.

## Task 2: a check that fails on a duplicate, and its mutant
`scripts/check-nfl-live-plays.mjs` already holds the real-shape fixture pattern (a drive listed in both `previous` and `current`). Add a check for this route on the same shape (`distinct ids === plays`, `currentDrive` unchanged) and a mutant that restores the double listing. Wire both into `deploy.yml` beside "The compact live NFL plays reply".

## Done condition
During the next live NFL game, `curl -s "$RELAY/nfl/epa/plays?event=<id>" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.assert(new Set(d.plays.map(p=>p.id)).size===d.plays.length)'` prints nothing, and `currentDrive` equals the index of the drive whose plays are last. If no game is live, the fixture check and its mutant are the artifact and the live curl stays STAGED with exactly this command (unblocked by: the next live NFL game).
