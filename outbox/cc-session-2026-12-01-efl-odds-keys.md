# Session record: EFL Odds API keys enabled (`2026-12-01`)

- **CC-CMD:** [docs/CC-CMD-2026-12-01-efl-odds-keys.md](../docs/CC-CMD-2026-12-01-efl-odds-keys.md)
- **Files changed:**
  - `src/odds-sport-keys.js`: added `soccer_efl_champ`, `soccer_england_league1`, `soccer_england_league2` to `ARCHIVE_SPORT_TO_ODDS_KEY`, `CRON_SPORT_LEAGUE_TO_ODDS_KEY`, and `AMBIENT_SPORT_TO_ODDS_KEY`.
  - `scripts/check-odds-key-equivalence.mjs`: updated baselines (ambient/archive coverage gap remains 6).
- **Why:** Live 2026-12-01 EFL League One (12 games) and League Two (11 games) cards showed `no odds`, preventing Scout's Pick / Deep Cuts tight-line qualification once modelled in `field-tonight`.
- **Follow-up:** Check next odds sweep for EFL club-name join rate (`identity-resolver.js`) and daily credit delta.
