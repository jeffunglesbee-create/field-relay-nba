# GIO development plan, Phase One: closing the deployed checks (2026-12-26)

Plan: field-laboratory `docs/GIO-DEVELOPMENT-PLAN-2026-12-26.md`, section 4. Deployed relay: `53d2a3435` (deploy run 51888684085); no `src/`, `wrangler.toml` or `workers/` change on `main` since.

| check | status | evidence |
|---|---|---|
| 1. Repository guards on current `main` | PASS | run 51896385426 at `7d3353013`: 103 of 103 steps, ended 2026-12-26 05:07Z |
| 2. BSD goals and cards when ESPN does not supply them | DEFERRED to the read of 2026-12-27 00:40Z | see below |
| 3. Shootout totals against a finished match | PASS | MLS events 401933721 (3 and 5) and 401933555 (2 and 4) on the deployed `/v2/gio` equal ESPN's scoreboard; no shootout kick among the goals |
| 4. Public field-tonight NHL Dossier after the id fix | PASS | field-tonight `9975e17`, `outbox/tonight-dossier-gio-probe-latest.json` at that commit: 2026-12-24 22:33Z, deployed version `0c88bde`, NHL 2026-12-22 event 401892983 and an NBA game, both PASS. The relay fix finished deploying 17:46Z the same day |
| 5. Deployed game line against the pinned baseline | PASS in code; one production reading pending | below |
| 6. MLB team statistics on finished games | PASS | below |
| 7. An unavailable competition must not read as an empty slate | NOT MET | below |

## 2. BSD goals and cards
BSD is asked only when ESPN's scoreboard supplies no scoring block (`src/gio-v1.js`: unread, refused, switched off, or an event with no `details` list). Over 573 finished soccer matches, 19 league keys, 2026-11-28 to 12-25 (`gio-phase1-goals-vs-score-2026-12-26.py`, `.json`): 0 had no list, 0 had a goal count differing from the score. So on this sample the fallback matters only when ESPN cannot be read. The deployed read of that path needs the ESPN-off switch, which takes the admin token a runner holds: `v2-gio-soccer-live-verify.yml`, scheduled.

## 5. Game line
The pin is `scripts/fixtures/game-line-variants-golden.json` as of `7f4ca3c64` (32 cases). Today (`gio-phase1-gameline-diff-2026-12-26.py`): 32 of 32 found, 24 produce the same line and leaders record, 8 differ, all soccer, all only by the team named after a scorer or red-carded player (`88f14ee2b`, owner approved 2026-12-23). 5 cases were added (football leaders from the game's list, `ee05834e3`; a red-zone line, `b7ac7a825`; an EFL Trophy case). `game-line-leaders-golden.json`: unchanged. `check-game-line-golden.mjs`: 76 of 76, 70 of 73 variants covered; never pinned: baseball in play, count and outs, runners. The half-time change (`671f9d9d0`, no down and distance) is held by `game-line-test.mjs`, not by the golden file.

Pending: reading team names in a prompt written in production (`/quality/prompt-records?site=cron-game`), scheduled 2026-12-26 23:40Z.
Read 2026-12-29: 533 `cron-game` prompts with a goal or red-card line since the change, 1,383 entries, none without a team; 45 stored recaps
credit no goal to the wrong team (field-laboratory CC-CMD-2026-12-14-gio-v1-vertical-slice section 10 item 4).

## 6. MLB
55 finished games of 2026 (12 dates, April to October), 110 team sides, read from the deployed `/v2/gio` and from ESPN's summary (`gio-phase1-mlb-check-2026-12-26.py`, `.json`).

- 6,485 figures: each value and label equals ESPN's for the same group and name.
- 21 basic and 38 advanced per side.
- 11 ratios and sums recomputed from their parts, 1,205 times, 0 mismatches: AVG, OBP, SLG, OPS, isolated power, total bases, extra-base hits, ERA, WHIP, K/9, K/BB.
- 5 sides walked no one: K/BB was left out on all 5, not served as 0.
- The other served figures were compared with ESPN only, not recomputed.
- Consumers: on 2026-12-25 the public prototype page and the public field-tonight Dossier each showed World Series Game 4 (401908045) with 21 basic and 38 advanced figures equal to the relay's, advanced closed until tapped (jubilant-bassoon `outbox/cc-session-2026-12-24-mlb-team-statistics-client.md`; field-tonight `outbox/cc-session-2026-12-24-dossier-baseball-figures.md`, probe run 51716053557). Not re-read today.
- Live, in-play MLB: DEFERRED until games are played.

## 7. The stoppage
A search on 2026-12-26 reports an MLB lockout from 2026-12-02 with no next meeting set. The relay has no competition status: `/v2/games?sport=mlb&date=2026-12-26` answers `count: 0` with no reason, the same shape as any empty day, and for 2027-03-01 it lists ESPN's spring games as scheduled (`state: pre`). No code in `src/` names a lockout or a stoppage. This needs a new fact with a source; not built.
