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
// "do not ask"; it is "put the stored text back", and if that fails the caller asks for the brief as it did before.
//
// false means "do what you did before": no row, another hash, no binding, or any failure (Rule 5).
export const RECAP_COPY_TTL_SECS = 3600;

export async function restoreStoredRecap(env, { briefId, kvKey, gameHash, sport, home, away }) {
  if (!env?.ARCHIVE_DB || !env?.FIELD_JOURNALISM || !gameHash) return false;
  try {
    const row = await env.ARCHIVE_DB.prepare(
      `SELECT brief_text, context_hash, created_at, updated_at FROM briefs WHERE id = ? AND brief_type = 'game_recap'`
    ).bind(briefId).first();
    if (!row || row.context_hash !== gameHash || !row.brief_text) return false;
    // When the TEXT was written (SQLite UTC, no zone marker), not when it was copied: the card route reports this age.
    const written = Date.parse(`${String(row.updated_at || row.created_at).replace(' ', 'T')}Z`);
    await env.FIELD_JOURNALISM.put(kvKey, JSON.stringify({
      brief: row.brief_text,
      generatedAt: Number.isFinite(written) ? written : null,
      contextHash: gameHash,
      sport, home, away,
      cycleId: null,
      isFinal: true,
    }), { expirationTtl: RECAP_COPY_TTL_SECS });
    return true;
  } catch (e) {
    console.error('[RECAP-RESTORE] failed, the brief is asked for again:', briefId, e.message);
    return false;
  }
}
