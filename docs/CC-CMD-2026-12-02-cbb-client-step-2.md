# Claude Code Command — college basketball on the client (Step 2 of the CBB handoff)

**Date:** 2026-12-02
**Repos:** jubilant-bassoon (the page), field-laboratory (the typed feed), field-relay-nba (nothing: Step 1 is done and live)
**Branch:** main — commit directly, no feature branch, no PR
**Type:** A (feature) — display only; the relay already computes nothing here (Rule 47)
**Status:** OPEN 2026-12-02. FILED, NOT BUILT, and that was the recommendation, not an omission (reasons below). Step 1 (the relay: `GET /cbbd/*`, `GET /v2/games?sport=cbb`) shipped 2026-12-02 and is verified live except the live labels.
Session doc: `outbox/cc-session-2026-12-02-cbb-wiring.md`.

**LAB-FIRST-A applies** (owner order 2026-10-18): anything that COMPUTES goes to field-laboratory. This work computes nothing; it renders values the relay forwards (`curatedRank`, `periodLabel`, `state`, scores). Keep it that way.

## Why it is filed and not built (the recommendation the owner delegated on 2026-12-02)

1. **The ask is not in hand.** The owner's handoff named Step 2 as "a separate future ask" and never said what the page should show: a section of its own? the ambient panel? ranked games only (`isFeaturedTierGame` reads `curatedRank`)? Building a client surface on a guess is the unprompted rewrite Rule 69 prohibits, in a 34,000-line page whose layout is not to be changed without approval (CLAUDE.md rule 9).
2. **A precondition is not proven.** The relay's labels for a game IN PROGRESS (`H1`, `H2`, `OT`) are proven on five real captured events and on synthetic overtimes, not on the deployed route: nothing was live when `cbb-live-verify.yml` ran at 02:00 ET (`v2-live-labels` was vacuous). A client built against an unproven live label is Rule 61 (end-to-end before done) violated in advance. Prove it first: dispatch `cbb-live-verify.yml` between 7 and 11 PM ET and read `v2-live-labels`.

## What is already known (probed 2026-12-02 against jubilant-bassoon `main` `5544872`; every line number is a hypothesis until re-probed, Rule 72)

```
grep -n "FIELD_V2_SOURCES\s*=\|V2_PERIOD_PREFIX\s*=\|function injectV2SportSection\|function mapV2ToESPN" src/legacy/field.js
  -> 15626 FIELD_V2_SOURCES, 15669 V2_PERIOD_PREFIX, 15992 mapV2ToESPN, 16218 injectV2SportSection; the per-sport calls are at 16564 to 16639 (`if (FIELD_V2_SOURCES.nba) injectV2SportSection('nba', 'NBA')`)
```

- `src/legacy/field.js` is the ONLY JS edit target (the pre-commit hook syncs it into `index.html`; editing the script block of `index.html` is blocked). SW_VERSION in `index.html` and `sw.js` must match and be bumped on a deploy-triggering commit. `node smoke.js index.html` must show 0 failed.
- `V2_PERIOD_PREFIX` builds a label from a prefix and a period number (`nba:'Q'`), which gives `H3` for a first overtime of a two-half sport. The relay already sends the right label in `periodLabel` (`H1`, `H2`, `OT`, `OT2`, `F`, `NS`): read that, do not rebuild it (Rule 60: the relay owns the contract; a client-side relabel is a band-aid, Rule 64).
- `mapV2ToESPN` reads only `state === 'final'` as finished; this board says `'post'` for a final, as WNBA, NFL and CFB do. How it treats those is the thing to read first.
- `fg.home.curatedRank` / `fg.away.curatedRank` are already read into `homeCuratedRank` / `awayCuratedRank` (`isFeaturedTierGame`). `curatedRank` is a number (1 to 25 ranked, 99 unranked) or null, never absent on this board.
- The client already has its own direct-ESPN `NCAA Basketball` row with `periodPrefix: "H"` and no `groups=` query: it shows ESPN's DEFAULT (featured) board, the subset the relay measured at 11 of 66 events on 2026-12-01. Whether the new section replaces it or sits beside it is the owner's call.
- field-laboratory: `src/LiveFeed.fs` has no cbb. Its own rule (CLAUDE.md, "Probe-first") is that `npm run build` is `dotnet fable ... && node scripts/build-site.mjs` and only the whole of it proves the page: a half-run reads a stale build as the source.

## Tasks (each is a numbered task with its own artifact, Rules 87 and 89)

0. **Probe block, first.** The grep above; `curl -s "$RELAY/v2/games?sport=cbb&date=$(date +%F)"` through `probe_relay_route` or a runner; the client's `mapV2ToESPN` read; write what differs from this document back into it.
1. **Owner input (a question, not a task to guess):** where does college basketball appear, and which games (all, ranked only, today's slate)? Record the answer in this file before any code.
2. **Client:** `FIELD_V2_SOURCES.cbb`, an `injectV2SportSection('cbb', ...)` call placed by the answer to 1, the label read from `periodLabel`, `'post'` handled as a final, smoke assertions for each, SW_VERSION bumped in both files. Artifact: `node smoke.js index.html` with 0 failed and the new assertions named, and a commit diff naming exactly these hunks.
3. **Lab:** the typed feed in `LiveFeed.fs` if the page needs it (LAB-FIRST-A), then the WHOLE `npm run build`. Artifact: the page rendering the case, read from the fresh build (the stale-build lesson in the lab's CLAUDE.md).
4. **End to end (Rule 61, and the client's Rule 90 for anything visual):** the CI-as-proxy Playwright pattern against the deployed page while a game is live: screenshots and a boolean manifest (`cbbSectionPresent`, `liveLabelsMatch`, `rankShown`), committed to `outbox/`.
5. **Outbox manifest last:** commits, deploy run ids, the artifact paths.

## Done condition

The deployed page shows college basketball as the owner specified, a live game's period reads `H1`, `H2` or `OT` as the relay sent it, a final reads as a final, and `outbox/` holds the manifest from task 4 with every boolean true.

## Blocked by / unblocked when

Blocked by: the owner's answer to task 1; and `v2-live-labels` non-vacuous on the deployed relay (tonight, 7 to 11 PM ET). Unblocked when both are on file here.
