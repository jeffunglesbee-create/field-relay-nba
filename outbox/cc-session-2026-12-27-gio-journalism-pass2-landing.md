# Session 2026-12-27: GIO journalism pass 2, landed on main with fixes (relay half)

Owner: "Land with fixes, let's reconcile everything and propose how to write lineups.json."
Branch pass 2 came from: `origin/antigravity/gio-journalism-pass2` (`87c3310e`). Its own record: `outbox/cc-session-2026-12-27-gio-journalism-pass2.md` (its "Not verified" list is closed below).

## HEAD progression (relay)

`59a30381` (origin/main when this began) -> `e569e54d` merge of pass 2 -> `ea00a88d` -> `7b187a8d` -> `f422cc9f` -> `8196f89b` -> `dc6ddb20` -> the commit that carries this document, the CI wiring and `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`. The client's `CONTRACTS.md` mirror landed first, as `6930015c` in jubilant-bassoon (push client first, then relay).

## What pass 2 got wrong when run on real data

Pass 2's checks used synthetic fixtures; every defect below was found by running the module on stored captures of finished matches.

| # | Defect | Evidence | Fix |
|---|---|---|---|
| 1 | The shot's side was read from `is_home`. BSD's shotmap carries `home`. Every shot counted for the away team. | 2,305 real shots in 80 matches: `home` on 2,305, `is_home` on 0. On a real EPL match all 23 shots fell to the away side. | `ea00a88d`. A shot with no boolean side makes the finding `unavailable` and says so. |
| 2 | Own goals were excluded by `goal_type`. The shot field is `gtype` (`regular`, `penalty`, `own`). | `outbox/gio-shot-side-orientation-probe-2026-12-27.out`: goal-type shots grouped by `home` equal the final score in 80 of 80 matches. | `ea00a88d` |
| 3 | The R2 prefix map was keyed on slugs; the archive stores competition labels ("La Liga", "Serie A", "UEFA Champions League"...). Only EPL, Bundesliga and MLS reached R2. | `outbox/gio-r2-prefix-by-label-probe-2026-12-27.out`: 14 labels x 6 matches = 84; 80 resolve (EFL Cup 4 of 6; conference qualifying 0 of 6, left unmapped on purpose). | `7b187a8d` |
| 4 | The finding fired on shot share alone, then wrote "out-created ... by 2.14 to 3.06 xG" for a team that had the lower xG. | Real Stoke 1-2 Wrexham (214247): Wrexham 3.06 xG to 2.14 on 10 shots to 21. | `f422cc9f`: the statement names what fired; xG direction is read from the sign; estimated-xG shots are counted in `limits`. |
| 5 | The finding was drawn from the in-play copy of a match's stats. | `outbox/bsd-stored-copy-2026-12-26.md`: 22 of 29 compared stored copies held fewer shots than BSD served (25 against 28 on Chelsea v Aston Villa). `src/bsd-finalize.js` replaces them hourly, 10 a run. | `dc6ddb20`: the finding waits for the object `bsd-finalize` marks `final`. |
| 6 | `GET /v2/gio/player` and the journalism route's `actorMemory` read `bsd/<prefix>/<id>/lineups.json`. The bucket holds none. | 0 of 1,783 stored matches across 15 prefixes; `git grep lineups.json` finds only the pass-2 module. | `8196f89b`: route unrouted, `actorMemory` served as `[]`, code kept and marked STAGED with unblock criteria. The key-actor name now reads the incident's `player` (it read `player_name`). |

## Verified here (commands in the commits)

- `node scripts/check-gio-r2-depth.mjs`: 16 sync + 3 async rows on three real finished matches (exact figures asserted, e.g. `Gladbach out-created Schalke by 2.25 to 1.28 xG (22 shots to 12)`) and one real lineups+incidents pair. `--mutate`: 18 of 18 caught. Each new row was run on the old source first and failed there.
- `check-gio-journalism` 15 of 15, `--mutate` 12 of 12; `check-route-provenance` PASS; `check-gio-v1` PASS; `check-recap-assembles-context` passed; `check-empty-catches --baseline=0`; `absence-collapse-ratchet.sh`; `check-no-bdl`: PASS; `check-doc-checks-always-run.py` OK with the new step (106 run steps in `guards.yml`, 195 pre-deploy in `deploy.yml`).
- Probes, each printing its coverage (Rule 91): shot orientation `checked 80 of 80`; prefix by label `14 labels x 6`; lineups against incidents `checked 40 of 40` (37 conserve exactly, 3 named null ids on BSD's side, 0 unexplained).
- The wiring: `scripts/check-gio-r2-depth.mjs` and `--mutate` run in `deploy.yml` and `guards.yml` (the closed item 2 of the pass-2 doc). `CONTRACTS.md` is byte-identical in jubilant-bassoon (`6930015c`; the closed item 1).

## Rule 24: the autonomous path

`assembleContext` is called at 5 sites, 4 inside `handleJournalismCycle` (15-minute cron) and 1 in `executeGameBriefBackfill`. The new `gio_archive_editorial` block (priority 35, budget 240, skipped above 360 tokens, finals only, fail-independent) calls `handleV2GioJournalismRoute` in process per game. **Its cost per game is not measured.** The post-deploy probe times `/v2/gio/journalism` on the live Worker per game and records it (task below).

## Not verified, and the unblock

- **Deploy held by the owner.** After the push the owner said "Don't change shots right now", then "Relay as well. All three". Deploy run 52161317915 was force-cancelled at step 39 of 233, before `Deploy to Cloudflare Workers` started; `main` carries pass 2 and the live Worker does not. The unconditional checks of the other run on that commit (Repo guards) were left running. Release: dispatch `deploy.yml` on `main`.
- **Deploy and live read.** Nothing was deployed when this was written. The post-deploy probe (live `/v2/gio/journalism` for one final game per label; `analyses.process` reached for the 13 mapped labels; `actorMemory` is `[]`; `/v2/gio/player` no longer answers 200; time per game) runs after `deploy.yml` finishes and is committed as `outbox/gio-journalism-post-deploy-probe-2026-12-27.mjs` and `.out`.
- **STAGED: the player route and actor memory.** Blocked by: no `lineups.json` is written. Unblocked when `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md` is built and its done condition passes. Verify: the done-condition item 3 in that document.
- **`computeR2FaultLines`** and **`teamCallbacks`** were not run on real captures here (fault lines read `incidents.json`, which exists; they are exercised by the check's synthetic rows only).
- Full `gate-sweep.mjs` was not run.
- The laboratory and field-tonight halves of pass 2 are a separate landing (their own session docs).
