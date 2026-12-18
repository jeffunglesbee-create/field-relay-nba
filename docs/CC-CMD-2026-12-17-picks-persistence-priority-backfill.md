# CC-CMD-2026-12-17 — Picks Persistence, Priority Exclusion & Backfill (`field-relay-nba`)

**Date:** 2026-12-17
**Branch:** `main` — commit directly, no feature branch, no PR
**Target repo:** `jeffunglesbee-create/field-relay-nba` (producer)
**Paired consumer doc:** `field-tonight/docs/CC-CMD-2026-12-17-picks-persistence-priority-backfill.md`
**Status:** OPEN. PART 3 SUPERSEDED (owner ruling 2026-12-18, see "Decision, 2026-12-18" at the end: the picks are computed by the page and saved by a runner in field-tonight `outbox/picks/`, built the same day; nothing is computed or stored on the relay). PARTS 1 AND 2 NOT STARTED (2026-12-18); Part 4 (picks in editorials) HELD: it needs the relay to read picks, which now live in a git file. Held on an owner ruling, see "Hold, 2026-12-18" at the end. The paired consumer's priority exclusion (field > scout > deep, client side) is BUILT in field-tonight `5055278` and does not depend on this file.
**Origin:** Owner, 2026-12-17: *"Let's make sure all the picks (field picks, scout picks and deep cuts) are being saved. Also the priority level is field, scout, deep, if a game is in a higher level, it can't be in a lower level."* + *"Is backfill available for all three? How can historical standings be sourced?"*

---

## 1. Current State & Gaps (Verified 2026-12-17)

1. **Persistence:**
   - `field_pick` is computed by `runPhase9FieldPick` (`src/analytics-engine.js`) and saved to `ARCHIVE_DB.analytics_output` (`feature = 'field_pick'`, `date = today`) + KV `field:pick:{today}`, and served in `/analytics/newspaper/{date}` (`src/index.js`).
   - `scout_pick` and `deep_cuts` are **not** computed or saved anywhere in `field-relay-nba` (they are computed ephemerally client-side in `field-tonight` / `field-laboratory`, and drop `Final` games as `now` advances).
2. **Priority Exclusion (`field` > `scout` > `deep`):**
   - No exclusion exists between tiers. A non-national-TV game winning `field_pick` is not excluded from `scout_pick` or `deep_cuts`, and `scout_pick` is duplicated in its `deep_cuts` daypart window.
3. **Backfill & Historical Standings:**
   - Phase 9 (`field_pick`) currently only runs for `today` inside the daily cron; there is no `/analytics/field-pick/recompute?date=YYYY-MM-DD` endpoint.
   - D1 (`regular_season_games`, `postseason_games`, `postseason_series`, `cbb_games`) already archives `streams`, `note`, `round`, `opening_odds`, `closing_odds`, and kickoff times (`start`), which covers Scout Gates 0, A, D, E and Deep Cuts windows.
   - Live-only feeds (Gate B NBA milestones, Gate C season-to-date clash stats, Gate F `espn-standings/soccer/eng.1..4/standings`) are not archived per date. Note that `briefs` has a `standings_snapshot` `brief_type` queried by `/context/date/{date}`, but no daily writer populates it yet.

---

## 2. Implementation Plan (`field-relay-nba`)

### Part 1 — Daily Standings Snapshot Writer (Forward-Looking Exactness)
1. Add a lightweight daily snapshot step in `src/analytics-engine.js` (during the `0 9 * * *` cron, before pick computation) that captures:
   - English football standings (`eng.1`–`eng.4`) from `/espn-standings/soccer/{slug}/standings` (preserving ESPN's zone labels).
   - Store under `briefs` (`brief_type = 'standings_snapshot'`, `date = today`, `source = 'enrichment'`, `game_id = slug`) or in `analytics_output` (`feature = 'standings_snapshot'`).
2. Existing `/context/date/{date}` queries (`brief_type = 'standings_snapshot' AND date <= ? ORDER BY date DESC LIMIT 12`) will automatically serve these snapshots for future dates.

### Part 2 — Historical Standings Sourcing (For Backfill)
1. **English Football (`eng.1`–`eng.4`, Gate F `Stakes`):**
   - Reconstruct point-in-time standings as of any historical date `D` deterministically from `ARCHIVE_DB.regular_season_games` (`WHERE sport = ? AND date < ? AND home_score IS NOT NULL AND away_score IS NOT NULL` within the season window): 3 pts win, 1 pt draw, 0 pts loss, sorted by points, goal difference, goals for.
   - Map rank-based zone boundaries (Champions League, Europa League, Promotion, Playoffs, Relegation) from the competition's current `/espn-standings/soccer/{slug}/standings` response.
2. **NHL & MLB (already whitelisted in `src/index.js`):**
   - **NHL:** `GET /nhl/v1/standings/{YYYY-MM-DD}` (`NHL_ALLOWED_PREFIXES`).
   - **MLB:** `GET /mlb-stats/standings?leagueId=103,104&season=YYYY&date=YYYY-MM-DD` (`MLB_STATS_API_ALLOWED_PREFIXES`).
3. **ESPN-backed leagues without `?date=` support:** reconstruct W/L/T from `regular_season_games` when needed (`espn-standings` only supports `?season=YYYY`).

### Part 3 — Priority-Ordered Pick Computation & Persistence (`src/analytics-engine.js`)
Compute all three pick tiers in strict priority order for `date` (`today` in cron, or `targetDate` in recompute/backfill):
1. **Tier 1 — `field_pick` (`runPhase9FieldPick(env, date)`):**
   - Runs first. Extract `fieldPickGameId` (when not `pass`/`skipped`).
2. **Tier 2 — `scout_pick` (`runPhase9BScoutPick(env, date, { excludeIds })`):**
   - `excludeIds = Set([fieldPickGameId].filter(Boolean))`.
   - Evaluates the date's slate (from `regular_season_games` + `postseason_games`, plus `standings_snapshot` / reconstructed `eng.1`–`eng.4` table for Gate F) using Scout's gate precedence (Gate 0 broadcast check, Gate A–F, nearest-to-even coin-flip tiebreak).
   - For historical backfill (`date < today`), evaluate as of pre-slate kickoff rather than dropping `Final` games at wall-clock `now`.
   - Save to `ARCHIVE_DB.analytics_output` (`feature = 'scout_pick'`, `date`, `value` JSON with `game_id`, `sport`, `home`, `away`, `gate`, `reasons`, `level`, `excluded_ids`) and KV `field:scout_pick:{date}` (48h TTL).
3. **Tier 3 — `deep_cuts` (`runPhase9CDeepCuts(env, date, { excludeIds })`):**
   - `excludeIds = Set([fieldPickGameId, scoutPickGameId].filter(Boolean))`.
   - Partition placeable games into ET daypart windows (`7:30am` & `10am` weekends only; `12pm`, `2pm`, `4pm`, `7:30pm`, `10pm` daily) using `DeepCuts.fs` edge/halfway rules, excluding `excludeIds`.
   - Run Scout selection per window and save the full day's board (`windows[]`, `not_placed[]`, `excluded_ids`) to `ARCHIVE_DB.analytics_output` (`feature = 'deep_cuts'`, `date`) and KV `field:deep_cuts:{date}` (48h TTL).

### Part 4 — Newspaper Bundle & Backfill Endpoints (`src/index.js`)
1. **`GET /analytics/newspaper/{date}`:**
   - Include `scout_pick: preview.scout_pick?.value || null` and `deep_cuts: preview.deep_cuts?.value || null` alongside `pick` (`field_pick`).
2. **Recompute / Backfill Routes:**
   - `POST /analytics/field-pick/recompute?date=YYYY-MM-DD` (recomputes `field_pick` for `date`, then cascades `scout_pick` and `deep_cuts` so priority exclusion stays consistent).
   - `POST /analytics/picks/recompute?date=YYYY-MM-DD` (single endpoint to recompute all three tiers in order `field` → `scout` → `deep` for any historical or current `date`).
   - Add `scout_pick` and `deep_cuts` to `PURE_FEATURES` in `src/analytics-engine.js` (no AI calls; zero LLM cost on backfill).

---

## 3. Verification Plan
- `node --check src/index.js` and `node --check src/analytics-engine.js`
- `node scripts/check-no-bdl.mjs` and `node scripts/check-exposed-secrets.mjs`
- Unit/smoke check asserting:
  1. Disjointness: `field_pick.game_id ∉ {scout_pick.game_id} ∪ deep_cuts.window_picks` and `scout_pick.game_id ∉ deep_cuts.window_picks`.
  2. Backfill on a past date with `eng.1`–`eng.4` matches reconstructs table stakes from `regular_season_games` (`date < D`) and populates all three rows in `analytics_output`.
  3. `/analytics/newspaper/{date}` returns `pick`, `scout_pick`, and `deep_cuts` with no overlapping `game_id`.

---

## 4. Featuring Picks in Editorials & Analytics Features (`field-relay-nba`)

Because Field's Pick, Scout's Pick, and Deep Cuts are FIELD's own first-party metrics, all three tiers (with `field` > `scout` > `deep` priority already enforced) should be surfaced across downstream editorials and analytics features:

1. **Phase 4 — Jinx / Delivery Counter (`runPhase4Jinx` in `src/analytics-engine.js`):**
   - Extend `runPhase4Jinx` beyond `field_pick` to also grade yesterday's `scout_pick` and `deep_cuts` window picks against the completed slate, recording per-tier delivery/accuracy stats in `analytics_output` (`feature = 'jinx'`).
2. **Phase 5 — Morning Report (`runPhase5MorningReport` / `src/morning-report.js`):**
   - Tag `citableGames` with their resolved pick tier (`field_pick` | `scout_pick` | `deep_cut:<window>`) and include yesterday's pick delivery outcomes in the Morning Report's deterministic game lines / summary so the morning editorial naturally references how FIELD's picks played out.
3. **Phase 10A — Circadian Preview (`runPhase10APreview` in `src/analytics-engine.js`):**
   - Read today's `scout_pick` and `deep_cuts` alongside `field_pick` so the daytime preview highlights all three tiers.
4. **Per-Game Recaps & Editorials (`src/context-assembler.js`):**
   - Add a `field_picks` context provider in `CONTEXT_PROVIDERS` that reads `analytics_output` (`field_pick`, `scout_pick`, `deep_cuts`) for `game.date` and injects the game's pre-game pick tier and qualifying gate/reasons into recap and slate-brief prompts (replacing `jubilant-bassoon`'s `localStorage`-only `field_scout_pick_` context).

---

## Hold, 2026-12-18 (found before building; BUILD-ON-A: added here, not filed again)

Read from this repo at HEAD `2383356e` on 2026-12-18, before any code:

1. **Part 3 computes `scout_pick` and `deep_cuts` in the relay and stores them** (`analytics_output`, KV). Rule 47 (RELAY-IS-DUMB), in this repo's `CLAUDE.md` "the single most important rule", forbids the relay computing "any value where receiving it answers 'should I watch this game?'" and "Do NOT store interest levels ... in any binding". A scout pick and a deep cut are that value by their own wording ("the one game tonight you'd never find on your own, but definitely should watch").
2. **The precedent is unexplained, not an exemption.** `runPhase9FieldPick` exists (`src/analytics-engine.js:744`, called at line 1956) and stores `field_pick`. A grep of `CONTRACTS.md`, `HANDOFF.md` and `docs/CC-CMD-2026-06-22-newspaper-relay.md` for a ruling that permits it found none. Whether the owner has ruled that picks may live on the relay is not in the repo.
3. **Part 3 is also a second implementation of Scout** (`Scout.fs` gates 0 and A to F, the coin-flip tiebreak, `DeepCuts.fs` windows) in JavaScript, next to the F# one the page runs: two copies that can drift.

**Decision for the owner (nothing here changes until it is made):** (a) rule that picks may be computed and stored on the relay (then Part 3 proceeds, with the two-copy risk accepted or the F# logic compiled for the Worker); or (b) keep the relay to facts and persist the picks some other way, for example the page writing its own pick to the owner's storage; or (c) persist only what the relay already computes (`field_pick`) and leave scout and deep to the client.

**What does not need that ruling:** Part 1 (a daily `standings_snapshot` writer) and Part 2 (historical standings from `regular_season_games`, `/nhl/v1/standings/{date}`, `/mlb-stats/standings`) are factual data, relay-permitted under Rule 47, and feed a consumer that already exists (`/context/date/{date}` queries `brief_type = 'standings_snapshot'`). They are unblocked and not started: each changes the `0 9 * * *` cron or adds a D1 writer, which Rule 39 asks to be mapped first.

---

## Decision, 2026-12-18

Owner: "all three must be saved somewhere for later retrieval, computation should follow Claude's best recommendations." Recommendation taken: the page computes (the one implementation, field-tonight `src/Scout.fs` and `src/DeepCuts.fs`), a runner loads the deployed page and saves what each tier named to field-tonight `outbox/picks/<day>.json` (`picks-record.yml`, daily 10:20 UTC; first record PASS, run 50307841135). This relay is untouched: no scout_pick or deep_cuts computed or stored here (Rule 47), no write route. **Part 3 is therefore superseded and not built.** Field's Pick stays as it is (`runPhase9FieldPick`, unchanged).

Not decided, so not built: **Part 4** (Jinx grading, Morning Report tags, the circadian preview and a per-game `field_picks` context provider reading `scout_pick` and `deep_cuts`) assumed the relay held the picks. It does not. If the owner wants those editorials to mention scout and deep picks, the relay would have to read the saved file (a GitHub raw fetch from the Worker) or the page would have to post it: both are a design choice for the owner. **Parts 1 and 2** (standings snapshots and standings as of a date) are unchanged: facts the relay may serve, unblocked, not started.

