# Session handoff 2026-12-27: GIO Journalism Pass 2 — R2 depth, team callbacks, and ADR-002-safe writer wiring

Owner ask: "write pass 2 if not done already."

**Landed 2026-12-27 with fixes: see `outbox/cc-session-2026-12-27-gio-journalism-pass2-landing.md`.** That document records six defects found by running this branch on real captures, what was held back (the player route and actor memory), and closes the first two items of "Not verified" below (the CONTRACTS.md sync and the CI wiring). Figures below are this branch's own, before those fixes.
Branch: `antigravity/gio-journalism-pass2` on top of `origin/main` (`935ec05`).

## Built

- `src/gio-r2-depth.js`: pull-only, read-only R2 (`FIELD_DATA`: `bsd/<sport>/<bsd_event_id>/{lineups,incidents,stats}.json`) + D1 (`ARCHIVE_DB`: finalized `regular_season_games`) module:
  - **R2 Player Memory (`GET /v2/gio/player`, schema `field.gio.player.v1`):** `parsePlayerMatchLine`, `analyzePlayerRun`, `loadPlayerRunFromArchive`, `handleV2GioPlayerRoute`. Mirrors `field-laboratory/src/PlayerRun.fs` + `Change.fs`: confirmed lineups + full-time (`FT`) required, own goals excluded, minutes capped at 90, unreadable matches listed in `limits` and never counted as missed, `n >= 5` appearances bar, recent 5-match shift detection, nimble click-for-claim clauses.
  - **R2 Process vs. Scoreboard:** `analyzeSoccerProcessFromR2` compares archived shotmap xG (`>= 0.75` gap) / shot share (`< 40%`, `n >= 10` non-own-goal shots) against final score; emits an `inferred` finding with `"single-match finishing or goalkeeping variance"` and `"game-state effects after taking an early lead"` as open `alternatives`.
  - **R2 Fault Lines:** `computeR2FaultLines` scans prior archived `incidents.json` (`>= 5` matches) for recurring opening-15' concessions (`confirmed` / `broken` / `open`).
  - **Key Actor Selection:** `selectKeyActorIdsFromIncidents` + `loadSoccerR2Enrichment` attaches up to 2 key players (dismissed first, then non-own-goal scorers) to `GET /v2/gio/journalism` when `FIELD_DATA` is bound and the game carries `bsd_event_id`.
- `src/gio-journalism.js`: purely additive Pass 2 fields on `field.gio.journalism.v1` (zero Pass 1 mutation anchors disturbed):
  - `computeTeamBriefCallbacks`: non-rematch prior brief callbacks for each team's most recent earlier game in `briefs` (skips `CALLBACK_SKIPPED_BRIEF_TYPES`, dated strictly by that game's own date, whole first sentence). Used as the callback clause when no rematch `callback` exists.
  - `perClauseNumeralOk` (`brief.perClauseNumeralOk`), `teamCallbacks[]`, `actorMemory[]`, `analyses.process`, and `provenance.sources.r2`.
  - **ADR-002 PROHIBITED #3 guard in `formatEditorialPromptPacket`:** strips any clause derived from `drama_peak` / `drama_median` so raw drama numbers or drama percentiles never enter an LLM prompt.
- `src/context-assembler.js`: registered `gio_archive_editorial` (`buildGioArchiveEditorialContext`, priority 35, budget 240) — finalized games only, read-only, fail-independent, using the ADR-002-safe `formatEditorialPromptPacket`.
- `src/index.js`: wired `GET /v2/gio/player` beside `/v2/gio/journalism`.
- `src/route-provenance.js`: regenerated via `scripts/build-route-provenance.mjs` (199 routes, 0 partial reads).
- `CONTRACTS.md`: documented Pass 2 additive fields on `GET /v2/gio/journalism` and new `GET /v2/gio/player` contract.
- `scripts/check-gio-r2-depth.mjs`: 9 sync + 2 async tests + 5 Rule 90 mutation checks.

## Verified on this machine

- `node scripts/check-gio-journalism.mjs`: **15/15 passed**, `--mutate`: **12/12 mutants caught**.
- `node scripts/check-gio-r2-depth.mjs`: **9 sync + 2 async passed**, `--mutate`: **5/5 mutants caught**.
- `node scripts/check-route-provenance.mjs`: **PASS** (199 routes mapped, 197 declared, 0 partial reads).
- `node scripts/check-empty-catches.mjs src/gio-r2-depth.js src/gio-journalism.js --baseline=0`: **0 bare catches**.
- `node scripts/check-recap-assembles-context.mjs`: **all passed**.
- `node scripts/check-gio-v1.mjs`: **230 rows PASS**.

## Not verified, and limits

- `jubilant-bassoon/CONTRACTS.md` has not yet been synced byte-for-byte with `field-relay-nba/CONTRACTS.md` (Rule 86 — sync before landing on `main`).
- `scripts/check-gio-r2-depth.mjs` is not yet wired into `.github/workflows/deploy.yml` / `guards.yml` (Rule 66 — wire before landing on `main`).
- No live Worker deploy or live R2 `FIELD_DATA` read has been executed yet; `analyzePlayerRun` / `loadSoccerR2Enrichment` were tested against synthetic BSD-shaped fixtures.
- Full `gate-sweep.mjs` has not been run here.
