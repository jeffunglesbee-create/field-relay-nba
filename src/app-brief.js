// What POST /archive/brief accepts from a caller that does not send the relay secret.
//
// The app posts from the browser, which holds no secret. Such a post adds a row and never changes one; the relay records
// it as the app's (source 'client') and scores it itself. The kinds and the id forms are the ones the app's two helpers
// build (jubilant-bassoon src/legacy/field.js):
//   archiveBrief    <kind>_<date>_<game_id, else 'all'>
//   _archiveBrief   <kind>_<game_id, else sport, else 'unknown'>_<date>_<milliseconds>
// A kind the app starts writing is added here.
//
// Rows recorded this way are read back for display. The relay's writers do not quote them to a model, and a recap or a
// series preview the relay has not written itself still counts as not written: those queries say
// COALESCE(source, '') <> 'client' in their own SQL (scripts/check-brief-write-gate.mjs runs each of them).
export const APP_SOURCE = 'client';

const DATED_KINDS = ['compound', 'series_preview', 'game_ondemand', 'slate', 'mlb_game', 'wnba_game', 'stakes', 'epl_match', 'wc_tab', 'night_owl'];
const STAMPED_KINDS = ['series_preview', 'stakes_brief'];
// One row for the whole day. The app sends no game id with these, and the relay's own ids for a day's slate start the same way.
const WHOLE_DAY_KINDS = ['compound', 'slate', 'wc_tab'];

/** Why a post without the secret is refused, or null when it is one of the app's. `body` is the request body as parsed. */
export function appPostRefusal(body) {
  const { id, brief_type: kind, date, game_id: gameId, sport, brief_text: text } = body || {};
  if (!DATED_KINDS.includes(kind) && !STAMPED_KINDS.includes(kind)) return 'brief_type is not one the app writes';
  if (typeof text !== 'string') return 'brief_text is not a string';
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'date is not YYYY-MM-DD';
  if (gameId && typeof gameId !== 'string' && typeof gameId !== 'number') return 'game_id is not a string or a number';
  if (sport && typeof sport !== 'string') return 'sport is not a string';
  if (gameId && WHOLE_DAY_KINDS.includes(kind)) return 'this brief_type takes no game_id';
  if (DATED_KINDS.includes(kind) && id === `${kind}_${date}_${gameId || 'all'}`) return null;
  if (STAMPED_KINDS.includes(kind) && typeof id === 'string') {
    const head = `${kind}_${gameId || sport || 'unknown'}_${date}_`;
    if (id.startsWith(head) && /^\d+$/.test(id.slice(head.length))) return null;
  }
  return 'id is not in a form the app builds';
}
