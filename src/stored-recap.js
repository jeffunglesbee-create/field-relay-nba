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
//
// One game, one recap (2027-01-02; open decision B5, owner 2027-01-01: "B1-B5, picks approved"). One hockey game's final
// recap can be filed under three row ids (src/nhl-final-recap.js nhlRecapRowIds), by three writers that do not read each
// other's rows. Measured on the 96 games of 13 days: 50 had two or three recaps. restoreTwinRecap is the same "put the stored
// text back", asked by a writer that has no recap of its own for the game: when another of the game's ids holds one, that
// text goes on this writer's card and it does not write. A writer whose own recap is stored is not a second writer, and its
// own rule above decides, as before. No row is deleted or changed, so a game written twice before this rule keeps both rows.
export const RECAP_COPY_TTL_SECS = 3600;

// What both restores put on the card: the stored text, the time it was written, finished. It throws when the card cannot be
// written; each caller says what that means for it.
async function putCopy(env, kvKey, row, { contextHash, sport, home, away }) {
  // When the TEXT was written (SQLite UTC, no zone marker), not when it was copied: the card route reports this age.
  const written = Date.parse(`${String(row.updated_at || row.created_at).replace(' ', 'T')}Z`);
  await env.FIELD_JOURNALISM.put(kvKey, JSON.stringify({
    brief: row.brief_text,
    generatedAt: Number.isFinite(written) ? written : null,
    contextHash,
    sport, home, away,
    cycleId: null,
    isFinal: true,
  }), { expirationTtl: RECAP_COPY_TTL_SECS, metadata: { restored: true } });
}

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
  try {
    await putCopy(env, kvKey, row, { contextHash: row.context_hash, sport, home, away });
  } catch (e) {
    console.error('[RECAP-RESTORE] card not written, the stored recap is kept:', briefId, e.message);
  }
  return true;
}

// The stored final recaps among `ids`, oldest first: written by a relay writer (the app's own rows are not recaps of record).
async function readStoredRecaps(env, ids) {
  const r = await env.ARCHIVE_DB.prepare(
    `SELECT id, brief_text, context_hash, created_at, updated_at FROM briefs WHERE brief_type = 'game_recap' AND COALESCE(source, '') <> 'client' AND id IN (${ids.map(() => '?').join(', ')})`
  ).bind(...ids).all();
  if (!Array.isArray(r?.results)) throw new Error('the read answered without rows');
  return r.results.filter(x => x.brief_text).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || ids.indexOf(a.id) - ids.indexOf(b.id));
}

/**
 * A writer that has no recap of its own for a finished game asks whether the game's recap is stored under another id.
 *   ownId: the row id this writer would store under; twinIds: the game's other row ids; kvKey: this writer's card;
 *   cardHash: the hash this writer compares its card with, so the copy reads as unchanged to it (the row's own when not given).
 * true: a recap of the game is stored under another id and none under ownId. The oldest such text is on the card (or the card
 * could not be written: the stored recap is still the recap) and the writer writes nothing.
 * false means "do what you did before": this writer's own recap is stored, no other id holds one, nothing to ask about, no
 * binding, or the rows could not be read (Rule 5).
 */
export async function restoreTwinRecap(env, { ownId, twinIds, kvKey, cardHash, sport, home, away }) {
  const others = [...new Set((Array.isArray(twinIds) ? twinIds : []).map(String))].filter(id => id && id !== String(ownId));
  if (!env?.ARCHIVE_DB || !env?.FIELD_JOURNALISM || !ownId || others.length === 0) return false;
  let stored;
  try {
    stored = await readStoredRecaps(env, [String(ownId), ...others]);
  } catch (e) {
    console.error('[RECAP-TWIN] stored rows not read, the brief is asked for as before:', ownId, e.message);
    return false;
  }
  if (stored.some(x => x.id === String(ownId))) return false;
  const twin = stored[0];
  if (!twin) return false;
  try {
    await putCopy(env, kvKey, twin, { contextHash: cardHash ?? twin.context_hash, sport, home, away });
  } catch (e) {
    console.error('[RECAP-TWIN] card not written, the stored recap is kept:', ownId, e.message);
  }
  return true;
}

/** Whether a final recap is stored under any of `ids`. false when there is nothing to ask or the rows cannot be read: the caller then does what it did before (Rule 5). */
export async function storedRecapExists(env, ids) {
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(Boolean);
  if (!env?.ARCHIVE_DB || wanted.length === 0) return false;
  try {
    return (await readStoredRecaps(env, wanted)).length > 0;
  } catch (e) {
    console.error('[RECAP-TWIN] stored rows not read:', wanted[0], e.message);
    return false;
  }
}
