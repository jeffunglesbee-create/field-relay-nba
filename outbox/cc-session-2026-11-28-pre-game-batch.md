# Pre-game brief coverage, batched and validated

- `src/pre-game-batch.js` (pure): `chunk`, `buildPreGameBatchPrompt`, `parsePreGameBatch`, `validatePreGameBrief`; `scripts/pre-game-batch-test.mjs` passes.
- The pre_game writer in the journalism cycle no longer requires `isPlayoff || nationalBroadcast`; it covers every scheduled (`state === 'pre'`) game that has a D1 game row. Playoff/national games keep the one-call-per-game path; all others are deferred and written by one call per <=12 games per sport.
- Write-time gate ($0): a brief is written only if it names a team, has no banned phrase, no prediction, no cross-sport vocabulary, and every N-N figure appears in the game data. A rejected brief is not written and is logged.
- `model` now stores the proxy's `X-FIELD-Model` header (`proxy-model-unreported` if absent) instead of a hard-coded `gemini-3.1-flash-lite`.
- Limit: games with no row in `regular_season_games`/`postseason_games` still get no D1 pre_game brief; the KV game-brief path is unchanged. Not exercised against the live proxy or D1 from this VM.

## Follow-up: dedup skip
An unchanged game hash used to `continue` the whole per-game iteration, skipping the pre_game D1 write as well as the enqueue. It now sets `_unchangedGame`, which skips only the debrief fetch and the game-brief enqueue; the pre_game block still runs (for `state === 'pre'` games). Cost: two D1 reads per scheduled game per cycle (row lookup + existing-brief check); LLM calls only happen when no pre_game row exists. Not exercised against live D1 from this VM. Validator also changed to whole-token figure matching.
