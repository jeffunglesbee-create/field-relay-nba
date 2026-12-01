# Claude Code Handoff — EFL Odds API Keys (`field-relay-nba`, `2026-12-01`)

**CC-CMD:** [docs/CC-CMD-2026-12-01-efl-odds-keys.md](../docs/CC-CMD-2026-12-01-efl-odds-keys.md)
**Code commit:** `d7b86dc` on `field-relay-nba` `main`

## 1. What landed (`d7b86dc`)

- `src/odds-sport-keys.js`: added the three vendor-verified EFL keys (`soccer_efl_champ`, `soccer_england_league1`, `soccer_england_league2`) to:
  - `ARCHIVE_SPORT_TO_ODDS_KEY` (`'efl championship'`, `'efl league one'`, `'efl league two'`; 16 → 19)
  - `CRON_SPORT_LEAGUE_TO_ODDS_KEY` (`'soccer|eng.2'`, `'soccer|eng.3'`, `'soccer|eng.4'`; 6 → 9)
  - `AMBIENT_SPORT_TO_ODDS_KEY` (`eflchamp`, `eflone`, `efltwo`; 11 → 14; `AMBIENT`/`ARCHIVE` gap unchanged at 6)
- `scripts/check-odds-key-equivalence.mjs`: updated baseline tables to match.

## 2. Live verification results (`2026-12-01`)

- **All odds guards in `Repo guards` (`46703362173`) PASSED**, including `check-odds-key-equivalence.mjs`, `check-odds-backfill-sport-filter.mjs`, `check-odds-label-split.mjs`, `check-odds-live-disabled.mjs`, `check-odds-matcher.mjs`, budget schema/batch, and site caps.
- **`CC-CMD status lines` (`46703362173`):** failed on our new CC-CMD using `EXECUTED` instead of a vocabulary word — fixed in this commit to `PARTIAL` and verified locally with `node scripts/cc-cmd-status-check.mjs`.
- **LIVE DEPLOY BLOCKED (`Deploy RELAY Worker` `46703361953` failed — PRE-EXISTING):**
  - Failed at `No absence-collapse site appears beyond the baseline`:
    `RATCHET FAILED: field-relay-nba flagged [|| []] 200 > baseline 199. New site(s): field-relay-nba/scripts/nba-cup-note-context-probe.mjs`
  - Because `deploy.yml` runs that ratchet before deploying to Cloudflare, **`d7b86dc` is on `main` but NOT yet live on the Worker.**
- **Pre-existing `Repo guards` failure:** `HANDOFF.md is not stale` (newest close-out is `2026-11-29`; 10 commits from `2026-12-01` are unrecorded).

## 3. Next steps for Claude Code

1. **Unblock `Deploy RELAY Worker`:** remove the `|| []` absence-collapse in `scripts/nba-cup-note-context-probe.mjs` (so `absence-collapse-ratchet.sh` drops back to `199 <= 199`) and push to `main` so `d7b86dc` actually deploys to the live Worker.
2. **Update `HANDOFF.md`:** write a `2026-12-01` close-out so `HANDOFF.md is not stale` goes green.
3. **Verify live EFL odds after deploy:**
   - Wait for the next opening-odds sweep (or run `targeted-odds-fill.yml` with `apply=false` dry run first, then `apply=true` for today's date).
   - Check D1 rows for `EFL Championship`, `EFL League One`, and `EFL League Two` to confirm `opening_odds` populates and inspect any unmatched club-name aliases in `src/identity-resolver.js` (`Barnet F.C.`, `Wrexham AFC`, `Wolves`, etc.).
   - Confirm daily spend in `outbox/odds-daily-vs-vendor-*.log` stays well below `3800/day`.
   - Once verified live, flip `docs/CC-CMD-2026-12-01-efl-odds-keys.md` status from `PARTIAL` to `DONE`.
