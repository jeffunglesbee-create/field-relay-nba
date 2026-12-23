# 2026-12-23 — step 2a: `/v2/gio` serves the scoreboard facts (relay)

Contract: field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, step 2a. Owner: "Yes, build step 2a locally". Built and committed locally; the push waits for the owner.

## What changed

- `src/gio-v1.js`: each competitor gains `shortName`, `rank`, `records`, `probable`; `context` gains `round` and `note`; three provenance groups, `scoreboard`, `team`, `probables`. The values come from `scoreboardFacts(ev)`, the object the game line is written from. An absent value is null.
- One scoreboard read per request serves both these facts and the hockey roof flag. `fetchEspnRoof` is replaced by `fetchEspnScoreboardEvent`, `roofOfRead` and `boardOfRead`. For a league whose slate comes from ESPN the read uses the slate's own URL and cache options. A game with no ESPN id or no summary path is not asked (`not_attempted`).
- `?_espn=off` now leaves the scoreboard read out too.
- `scripts/check-gio-v1.mjs`: rows F1 to F8 over the saved real events, and mutations M162 to M175. Earlier rows and red sets updated for the second upstream URL.
- `scripts/v2-gio-soccer-live-verify.mjs` and its mutation script: see "A defect in the live verifier".
- `CONTRACTS.md`, the same text as the copy in jubilant-bassoon.

## Evidence

- `check-gio-v1.mjs`: 186 rows pass; 175 of 175 mutations caught.
- 10,524 saved team events: 0 differences between what the GIO serves and an independent reader of the event, round and note, and the game line's text. Values served before are unchanged against the previous file. A copy with the rank dropped, and one serving the road side as home, both produce differences.
- The route run locally on real ESPN and the deployed slates: 16 ordinary and 16 ESPN-off reads over seven leagues pass the verifier's two new rules and the laboratory's shape checker. All 10,524 saved events assemble to a coherent object.
- Laboratory parity: 223 of 223 cases, 112 of 112 mutations (field-laboratory session doc of the same date).
- field-tonight's compiled decoder reads all 10,524 assembled objects and six live-shape ones, and refuses a broken one. It reads none of the new fields.

## A defect in the live verifier, found before any run

`same_game_as_the_ordinary_read` compared `competitors` whole. With this change the ESPN-off read has the four scoreboard keys null and the ordinary read has them, so the first run after the deploy would have failed. It now compares the sides without those four.

Added: `scoreboard_facts_coherent` (every read), `no_scoreboard_fact_with_espn_off` (the switched read), `scoreboard_read_exists` (at least one whole read had team facts). Self-test passes; 174 of 174 mutations caught.

## What is true of the data

- `context.round` is null on every saved event: ESPN's competition `type` carries only an id and an abbreviation.
- Over 10,524 events: a rank on 58 sides, a probable on 6,516 sides (2,784 of them without wins, losses or ERA), records on 19,190 sides.

## Not built, not shown

- `fetchedAt`. The contract asks whether a cached response's true fetch time can be learned, and that needs a deployed probe.
- Whether the added scoreboard read is served from the edge cache filled by the slate. Not measured.
- No deployed read. `CONTRACTS.md` describes what the branch does, not what production does, until the deploy.

## Integration state (Rule 65)

- **Contract:** `GET /v2/gio?sport=&date=&event=`, the fields above; cache behaviour unchanged.
- **Consumers:** jubilant-bassoon `prototype.html` reads none of the new fields; field-tonight ignores them; field-laboratory `scripts/gio-lib.mjs` mirrors them.
- **STAGED:** the deployed read and the ESPN-off verifier. Blocked by: the push (it deploys the Worker) and the owner's yes to dispatch `v2-gio-soccer-live-verify.yml`. Unblocked when: both are given. Verify: that workflow's run is green, including `every_read_scoreboard_facts_coherent`, `scoreboard_read_exists` and `switched_no_scoreboard_fact_with_espn_off`.
- **Known mismatches:** none found.

## Gates

Every `node|bash|sh scripts/` line in `deploy.yml` and `guards.yml`, run on a throwaway commit of this tree over `3b21c1e4e`: 444 commands, 440 exit 0 on the first pass, none past the 900 s limit. 13 other shell lines that name `scripts/` were not run.

- Four need a secret or token this container does not hold (`check-sport-canonicaliser.mjs --live`, `check-queue-partition.mjs --live`, `distribute-relay-secret.sh`, `check-archive-date-keying.mjs`); they exit the same on `origin/main`.
- `mutate-cbbd-proxy.mjs` was left out of that run and run in four shards: 433 of 433 caught.
- One comment in `src/gio-v1.js` was reworded after the first run (the slate read and this read share a cache key; a cache hit is not measured). The four shards ran on the reworded file, and `check-gio-v1.mjs` with its mutations, the golden check, and the live verifier's self-test and mutations were run again on it: all pass.
