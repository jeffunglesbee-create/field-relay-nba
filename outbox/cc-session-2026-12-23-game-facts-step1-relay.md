# 2026-12-23 — step 1: the game line's facts are read in one place (relay)

Contract: field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, step 1. Built and committed locally; the push waits for the owner.

## What changed

- `src/game-facts.js` (new): `scoreboardFacts(ev)`, the only place the line's facts are read from a scoreboard event. The contract wrote `scoreboardFacts(ev, league)`; the reader needs no league, so it takes none.
- `src/game-line.js`: the formatters and call sites are as they were; their inputs are the facts object.
- `check-game-line-golden.mjs` gained one assertion (the line builder reads the event only through `scoreboardFacts`). `mutate-game-line-golden.mjs` breaks both files and gained seven breaks. `mutate-figure-window-record.mjs` and `mutate-record-sentence-a8.mjs` follow the moved code. No expected line in either golden file changed.

## Evidence that the output did not move

Old and new `buildGameLineParts` (line and leaders record), compared for equality:

- 10,524 real events (5,263 fetched 2026-12-22 for this run across all 25 team-sport labels, plus the 5,261 saved earlier): 0 differences.
- 200,000 copies with one to three values deleted or replaced (null, empty, stray spaces, wrong types), a quarter of them pushed into play with a made-up situation: 0 differences. In 469 both old and new throw.
- The comparison can fail: a copy that prints an absent road record as "null" gives 96,261 differences, and one that stops trimming the last play gives 22,398. The second gave none until stray-space values were added to the damage.

The comparison script is a scratch file, not committed. The committed gates are the two golden files.

## Not shown

- Three variants still have no real event in the golden fixture: `baseball:in`, `live:count-and-outs`, `live:runners`. All three need an MLB game in progress.

## Red zone closed (2026-12-23)

A watcher saved Toledo at Georgia Southern (401874410) at 00:07:07Z, 3rd and 4 at the GASO 20. It is now a golden case, its line written by the pre-rebuild file; old and new code agree on it, whole and cut. 33 events cover 70 of 73 variants; 43 of 43 breaks caught.

## Gates

Every `node|bash|sh scripts/` line in `deploy.yml` and `guards.yml`, run on `c24898f47`: 445 commands, 439 exit 0 on the first pass. 13 other shell lines that name `scripts/` were not run.

- Four need a secret or token this container does not hold (`check-sport-canonicaliser.mjs --live`, `check-queue-partition.mjs --live`, `distribute-relay-secret.sh`, `check-archive-date-keying.mjs`); they exit the same on `origin/main`.
- `mutate-cbbd-proxy.mjs` ran past the sweep's 600 s limit. Run in four shards on `b7ac7a825`: 433 of 433 caught.
- `absence-collapse-ratchet.sh` failed once. It read the harness's temporary copies of `src/` (`.mutant-tree-*`): the sweep's limit kills only the shell, so the harness ran on. It passes on a clean tree. `.gitignore` covers those copies, so `git clean -fd` does not remove any a killed harness leaves.
- On `b7ac7a825`: 141 gates whose source mentions the git file list, `outbox/` or the golden fixture: 0 failed.
