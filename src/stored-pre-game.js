// A game that has not started is written again only when the writer would be given other facts.
//
// docs/CC-CMD-2026-12-19-journalism-cost-levers.md; owner 2026-12-29: skip a pre-game rewrite only when the writer would be
// given the same facts as last time, and leave in-game rewrites as they are.
//
// The card's copy of a game brief, KV `brief:game:<id>`, lives 3600 s, and the cron wrote a game that had not started again
// each time that copy expired. The text's row (briefs `game_live_<sport>_<eventId>`) does not expire. Its `context_hash` now
// holds two things: the state hash the cron has always compared, and after the mark below a fingerprint of the whole prompt
// the text was written from. When the copy is gone and the prompt built now has that fingerprint, the row is copied back to
// the card and no model is called. Any other prompt is written again, as before.
//
// The same facts are the same prompt, apart from the spelling of the odds provider: ESPN sends both "DraftKings" and
// "Draft Kings" (both are in stored prompts of 12-19 to 12-29). So a moved line, another probable starter, record, leader or
// table position, or anything else the prompt says, is a rewrite without being listed here. The writer's instructions are
// part of the prompt, so a change to them is a rewrite too.
//
// The copy back is marked `restored`, as a finished recap's is (src/stored-recap.js): the KV to D1 sweep leaves it alone.
import { sha256Hex } from './prompt-record.js';
import { RECAP_COPY_TTL_SECS } from './stored-recap.js';

const FACTS_MARK = '|f:';

/** What the cron compares while the copy is on the card: all of the hash for a game in play or over, the state part before it. */
export const stateHashOf = contextHash => String(contextHash).split(FACTS_MARK)[0];

/** The hash a not-yet-started game's job carries: the state hash, the mark, and the fingerprint of the prompt it will send. */
export async function preGameHash(stateHash, prompt, provider) {
  const oneSpelling = provider
    ? prompt.split(`Line (${provider}):`).join(`Line (${provider.toLowerCase().replace(/[^a-z0-9]/g, '')}):`)
    : prompt;
  return `${stateHash}${FACTS_MARK}${(await sha256Hex(oneSpelling)).slice(0, 16)}`;
}

// true: the stored text was written from this hash's facts, so it goes back on the card and nothing is asked for. When the
// card cannot be written it is still not asked for again; the next tick tries the card again.
// false means "do what you did before": no row, other facts, no binding, or the row could not be read (Rule 5).
export async function restoreStoredPreGame(env, { briefId, kvKey, gameHash, sport, home, away }) {
  if (!env?.ARCHIVE_DB || !env?.FIELD_JOURNALISM) return false;
  let row;
  try {
    row = await env.ARCHIVE_DB.prepare(
      `SELECT brief_text, created_at, updated_at FROM briefs WHERE id = ? AND brief_type = 'game_live' AND context_hash = ?`
    ).bind(briefId, gameHash).first();
  } catch (e) {
    console.error('[PRE-GAME-RESTORE] stored row not read, the brief is asked for again:', briefId, e.message);
    return false;
  }
  if (!row?.brief_text) return false;
  // When the TEXT was written (SQLite UTC, no zone marker), not when it was copied: the card route reports this age.
  const written = Date.parse(`${String(row.updated_at || row.created_at).replace(' ', 'T')}Z`);
  try {
    await env.FIELD_JOURNALISM.put(kvKey, JSON.stringify({
      brief: row.brief_text,
      generatedAt: Number.isFinite(written) ? written : null,
      contextHash: gameHash,
      sport, home, away,
      cycleId: null,
      isFinal: false,
    }), { expirationTtl: RECAP_COPY_TTL_SECS, metadata: { restored: true } });
  } catch (e) {
    console.error('[PRE-GAME-RESTORE] card not written, the stored text is kept:', briefId, e.message);
  }
  return true;
}
