// A finished game's recap is written once.
//
// docs/CC-CMD-2026-12-19-journalism-cost-levers.md task 4; owner 2026-12-27: "fix the excess recap writing".
//
// The card's copy of a game brief, KV `brief:game:<id>`, lives 3600 s. The two writers that repeat (the cron's per-game
// loop and the NHL finals path of GET /v2/games) looked only there before asking for a brief, so a finished game was
// written again from the same input about once an hour. The `briefs` row does not expire and holds the input's hash
// (`context_hash`). When the copy is gone and the row was written from this same input, the row is copied back to the card
// and no model is called.
//
// The copy back is what keeps a finished recap on screen: the hourly rewrite used to do that. So skipping is never a bare
// "do not ask"; it is "put the stored text back". When the card cannot be written the stored recap is still the recap: it
// is not asked for again, because the answer would be written over the row (2026-12-28). The next request puts it back.
//
// The copy carries KV metadata `restored`, so the KV to D1 sweep leaves it alone: it is already in the store, and copying it
// could only put one row's text over another row of the same match.
//
// false means "do what you did before": no row, other facts, no binding, or the row could not be read (Rule 5).
export const RECAP_COPY_TTL_SECS = 3600;

export async function restoreStoredRecap(env, { briefId, kvKey, gameHash, sport, home, away, keepAny = false }) {
  if (!env?.ARCHIVE_DB || !env?.FIELD_JOURNALISM || !gameHash) return false;
  let row;
  try {
    row = await env.ARCHIVE_DB.prepare(
      `SELECT brief_text, context_hash, created_at, updated_at FROM briefs WHERE id = ? AND brief_type = 'game_recap' AND COALESCE(source, '') <> 'client'`
    ).bind(briefId).first();
  } catch (e) {
    console.error('[RECAP-RESTORE] stored row not read, the brief is asked for again:', briefId, e.message);
    return false;
  }
  if (!row || !row.brief_text) return false;
  // Two hashes are compared only when they were made the same way. The NHL finals writer's ('f1:…') is of the game's
  // facts: teams, score, three stars. A row without that mark holds a hash of a whole prompt, so nothing says its facts
  // changed: it is kept, and new instructions to the writer never write a finished recap again (owner, 2026-12-28).
  // keepAny: this request knows nothing the stored text could not have (no three stars to read).
  const comparable = !String(gameHash).startsWith('f1:') || String(row.context_hash || '').startsWith('f1:');
  if (!keepAny && comparable && row.context_hash !== gameHash) return false;
  // When the TEXT was written (SQLite UTC, no zone marker), not when it was copied: the card route reports this age.
  const written = Date.parse(`${String(row.updated_at || row.created_at).replace(' ', 'T')}Z`);
  try {
    await env.FIELD_JOURNALISM.put(kvKey, JSON.stringify({
      brief: row.brief_text,
      generatedAt: Number.isFinite(written) ? written : null,
      contextHash: row.context_hash,
      sport, home, away,
      cycleId: null,
      isFinal: true,
    }), { expirationTtl: RECAP_COPY_TTL_SECS, metadata: { restored: true } });
  } catch (e) {
    console.error('[RECAP-RESTORE] card not written, the stored recap is kept:', briefId, e.message);
  }
  return true;
}
