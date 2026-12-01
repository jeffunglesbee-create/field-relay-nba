# CC-CMD-2026-12-01 — Enable The Odds API for EFL Championship, League One, and League Two

**Status:** PARTIAL — code landed on `main` (`d7b86dc`, owner approved 2026-12-01); live Worker deploy blocked by pre-existing absence-collapse ratchet in `scripts/nba-cup-note-context-probe.mjs`
**Repo:** `jeffunglesbee-create/field-relay-nba`

## 1. Verified Premises (probed 2026-12-01)

| Premise | Source | Result |
|---|---|---|
| Vendor Odds API keys exist | `outbox/cup-competitions-odds-keys-2026-09-15T21-40-29-029Z.log` (`/v4/sports`) | `soccer_efl_champ` (`Championship`), `soccer_england_league1` (`League 1`), `soccer_england_league2` (`League 2`) |
| Daily & monthly quota headroom | `outbox/odds-daily-vs-vendor-2026-12-01T1556.log` | `99 / 3800` daily counter; `120` monthly credits used in 2026-12 (vs. `12,734` total in 2026-11) |
| EFL leagues already seeded in relay | `src/index.js:1499–1501, 2344–2346, 8724–8732` | `eflchamp` (`soccer|eng.2` / `EFL Championship`), `eflone` (`soccer|eng.3` / `EFL League One`), `efltwo` (`soccer|eng.4` / `EFL League Two`) |
| Root cause of `no odds` on EFL cards | `src/odds-sport-keys.js` | All three absent from `ARCHIVE_SPORT_TO_ODDS_KEY`, `CRON_SPORT_LEAGUE_TO_ODDS_KEY`, and `AMBIENT_SPORT_TO_ODDS_KEY`; `index.js:7158` skipped them |

## 2. Changes Landed

1. `src/odds-sport-keys.js`:
   - `ARCHIVE_SPORT_TO_ODDS_KEY`: `'efl championship': 'soccer_efl_champ'`, `'efl league one': 'soccer_england_league1'`, `'efl league two': 'soccer_england_league2'` (16 → 19 keys)
   - `CRON_SPORT_LEAGUE_TO_ODDS_KEY`: `'soccer|eng.2': 'soccer_efl_champ'`, `'soccer|eng.3': 'soccer_england_league1'`, `'soccer|eng.4': 'soccer_england_league2'` (6 → 9 keys)
   - `AMBIENT_SPORT_TO_ODDS_KEY`: `eflchamp: 'soccer_efl_champ'`, `eflone: 'soccer_england_league1'`, `efltwo: 'soccer_england_league2'` (11 → 14 keys; `AMBIENT`/`ARCHIVE` gap stays exactly 6: `cfl`, `cfb`, `nfl`, `ufl`, `afl`, `ipl`)
2. `scripts/check-odds-key-equivalence.mjs`: updated the three baseline tables to match the owner-approved additions.

## 3. Post-Deploy Verification (for Claude Code / next odds run)

1. Confirm `deploy.yml` succeeds on `main`.
2. After the next scheduled opening-odds sweep (or manual `targeted-odds-fill.yml`), verify D1 rows for `EFL Championship`, `EFL League One`, and `EFL League Two` populate `opening_odds` and check for any unmatched club-name aliases in `identity-resolver.js` (e.g. `Barnet F.C.` vs `Barnet`, `Wrexham AFC` vs `Wrexham`, `Wolves` vs `Wolverhampton Wanderers`).
3. Confirm daily credit spend stays well under the `3800/day` cap in `outbox/odds-daily-vs-vendor-*.log`.
