# Session handoff 2026-12-26: `GET /v2/gio/journalism` (`field.gio.journalism.v1`)

Owner ask: "Write the code for all three, the click for claim, the archived backed items and the nimble and well spoken Items, please." Turning points remain separate.
Base commit: `f377ecb` on `main`. **Status: LOCAL ONLY — unstaged, not committed, not pushed, not deployed.**

## Built

- `src/gio-journalism.js`: pull-only, read-only D1 (`ARCHIVE_DB`: `regular_season_games` + `briefs`) module serving `schema: "field.gio.journalism.v1"`:
  - **Archive-backed analyses:** `computeArchiveOutlier` (drama peak / margin percentile, `n >= 10` minimum sample), `computeRematchMemory` (prior meetings in either orientation + FIELD's own prior `briefs` callback excerpt), `computeExpectationDelivery` (`opening_odds` implied home win prob vs. final score and archived drama median, marked `inferred` with competing `alternatives`), and `computeBeatNotebook` (`>= 5` archived games per team: home/road split, recent margin drift, close-game streak; verdict `confirmed` / `broken` / `open`).
  - **Nimble editorial shaping:** `classifyStoryShape` (`wire_to_wire`, `late_heist`, `second_half_separation`, `rematch_flip`, `quiet_crack`, `routine_hold`), single-angle pruning, `enforceNumeralBudget` (`<= 3` numerals total), natural caveat clause from the sharpest open alternative.
  - **Click-for-claim receipts:** every entry in `brief.clauses[]` carries `id`, `text`, `role`, and full `receipt` (`claimKind`, `standing`, `method`, `sample`, `window`, `facts[]` with `sources[]`, `alternatives[]`, `asOf`, `limits[]`).
  - **Writer feeder:** `formatEditorialPromptPacket(doc)` formats a tight, anti-ledger editorial prompt block ready for the relay's brief-writing path.
  - **HTTP handler:** `handleV2GioJournalismRoute` (`GET /v2/gio/journalism?sport=...&date=...&event=...`): strict `400` param guard, `503` if `ARCHIVE_DB` absent, `404` if game not archived, `200` with `Cache-Control: public, max-age=300`.
- `src/index.js`: imported `handleV2GioJournalismRoute` and wired `pathname === '/v2/gio/journalism'` right next to `/v2/gio`. Zero edits to `src/gio-v1.js`.
- `scripts/check-gio-journalism.mjs`: 10 unit/route assertions plus `--mutate` (4 Rule 90 mutation checks).

## Companion work in the other repos (also local, uncommitted)

- `field-laboratory` (on `300385c`): `src/ArchiveBrief.fs`, `src/Laboratory.fsproj`, `src/Suite.fs` (674/674 checks held).
- `field-tonight` (on `b823bd3`): `src/Change.fs`, `src/ArchiveBrief.fs`, `src/GioJournalism.fs`, click-for-claim UI in `src/DossierView.fs`, fetch wiring in `src/Program.fs`, CSS in `site/index.html`, tests in `src/Suite.fs` (1513/1513 checks held).

## Verified on this machine

- `node --check src/gio-journalism.js`: clean.
- `node scripts/check-gio-journalism.mjs`: **10 of 10 passed**.
- `node scripts/check-gio-journalism.mjs --mutate`: **4 of 4 mutants caught**.
- `node scripts/check-gio-v1.mjs`: **230 rows PASS** (zero regression on `/v2/gio`).

## Not verified, and limits

- Not committed, pushed, or deployed; no live D1 query against production `field-archive` has been run yet.
- `CONTRACTS.md` (and client copy) has not yet been updated with the `field.gio.journalism.v1` contract (Rule 65 — update before deploy).
- `scripts/gate-sweep.mjs` / full repo guards (e.g., `check-scope-claims`, `check-script-created-tables`) have not been run on the new script yet.
- `formatEditorialPromptPacket` is exported and tested but **not yet wired** into the relay's live LLM brief-writing pipeline in `src/index.js`.
- Target game lookup matches `(espn_event_id = ? OR id = ?) AND date = ?`: NHL games whose D1 row stores only the NHLE id (not ESPN id) will return 404 until either twin lookup from `gio-identity.js` is reused here or the Phase 2 game crosswalk lands.

## Next steps

1. Document `GET /v2/gio/journalism` (`field.gio.journalism.v1`) in `CONTRACTS.md` (and sync the client copy).
2. Reuse `resolveNhlTwins` (`src/gio-identity.js`) inside `handleV2GioJournalismRoute` so NHL ESPN ids resolve identically to `/v2/gio`.
3. Run the relay gate sweep (`gate-sweep.yml` / local guards), commit, push, deploy, and probe `GET /v2/gio/journalism` live against real archived NBA/NHL/NFL/soccer games.
4. Optionally wire `formatEditorialPromptPacket` into the live recap/brief prompt builder in `src/index.js` so LLM-drafted briefs inherit the archive callbacks and numeral budget.
