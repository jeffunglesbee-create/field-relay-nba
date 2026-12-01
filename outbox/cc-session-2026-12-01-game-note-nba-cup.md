# Session 2026-12-01: a game's `note` from ESPN's competition notes (NBA Cup)

CC-CMD: `docs/CC-CMD-2026-12-01-game-note-from-espn-competition-notes.md` (BUILD-ON-A search recorded there). Consumer: field-tonight Scout Gate D (`Scout.gateTournamentStakes`).

## Commits (all direct to main; the CI-skip directive not used)
- `a2be550` the dispatch-only ESPN probe (Rule 68 pre-build): run 46662850495, artifact `outbox/nba-cup-note-probe-20261201T1402.json`.
- `cad8b1c` `src/competition-note.js`, both ESPN walks, the three `/archive/game` bodies, `scripts/check-competition-note.mjs` (9 cases, 8 of 8 mutations caught), the deploy-gate step.
- `8b48afc` the read-only backfill plan: artifact `outbox/nba-cup-note-backfill-plan-20261201T1406.json` (53 dates read of 53; 65 events carry a note: 60 "NBA Cup - Group Play", 2 "NBA Canada Games 2026", 2 "NBA China Game", 1 "NBA Mexico City Game").
- `a4fb956` the deployed-route probe.
- Deploy run 46663380307 (`7161fe8`, the commit that carries the code): success.

## Backfill (Task 4), applied to ARCHIVE_DB with bound-by-construction SQL (ids matched `^\d{6,12}$`, headlines `^[A-Za-z0-9 -]+$`)
`UPDATE regular_season_games SET note = ... WHERE sport = 'NBA' AND note IS NULL AND espn_event_id IN (...)`. Dry-run count first: 60 of 60 for Group Play. Applied: **60 rows changed** (Group Play), then **5 rows changed** (the three preseason labels). Reversible: `SET note = NULL` for those ids.

## Done condition, as probe output
- `SELECT note, COUNT(*) ... WHERE sport='NBA' AND note IS NOT NULL GROUP BY note` -> NBA Cup - Group Play 60 (2026-10-30 .. 2026-11-27); NBA China Game 2; NBA Canada Games 2026 2; NBA Mexico City Game 1.
- The deployed route, read from a runner (run 46665825569, `outbox/nba-cup-note-context-probe-*.json`): `/context/date/2026-11-27`: 11 of 11 NBA rows carry "NBA Cup - Group Play"; `/context/date/2026-11-30` (not a Cup date): 7 of 7 NBA rows have `note: null`.

## Not verified / residual
- A Cup game SEEDED AFTER the deploy (the seed path writes the note on insert): none has been seeded yet; the next Cup date is the first proof. The check covers the code, the backfill and the read prove the data and the route.
- Cup knockout rounds and the final ("NBA Cup - Quarterfinals", "NBA Cup Championship") are read from ESPN's 2025 dates only; the 2026 knockouts have not been played.
- Other leagues have no note on purpose (see `src/competition-note.js`).

## Correction (2026-12-01 19:1xZ): my done-condition probe BLOCKED the relay's deploy

`scripts/nba-cup-note-context-probe.mjs` (committed in `a4fb956`) read `(j.games?.regular || [])`: one more absence-collapse site, and `deploy.yml`'s `absence-collapse-ratchet.sh` failed `200 > baseline 199` on every push after it, so **`d7b86dc` (the EFL Championship / League One / League Two odds keys, a different session's work) never reached the Worker** and the 23 EFL matches of tonight carried no odds. Found from the owner's screenshot-driven request for tonight's odds, by reading the relay's handoff for the EFL odds keys. Fixed: the probe now throws when `games.regular` is not an array (a missing list is a failed read, not an empty slate); the ratchet passes locally (`ratchet OK`). Pushed to main so the deploy can run; the live check of the EFL odds is the next step.
