/**
 * nhl-final-recap.js — a finished NHL card is served its own final recap, whichever of the game's two numbers the recap was filed under and whichever of two days it was filed on.
 *
 * Why. An NHL game has two numbers. The archive row, which is the card, holds ESPN's (`espn_event_id`), and the page joins a brief to a card by it (field-tonight src/Desk.fs briefKeyMatches and
 * briefsByGame: on a finished game the game_recap, else the first brief that joins). The recap the NHL slate writes (handleV2Games, `eventId: g.id`) is filed under the NHL's (`nhl:2026020604`),
 * GameDO's completion write under the bare NHL number, and many older rows under the day after the game. None of those joins that day's card, so the card kept the game_live text written while the
 * game was on. Measured 2026-12-29 on the served days 2026-09-19 to 12-28: 337 of 690 finished hockey cards.
 *
 * The rule. It attaches nothing when in doubt: the same two clubs meet again within days, and another game's recap is worse than none.
 *   - only a finished card (finalized_at and both scores) that no game_recap of its day joins is looked at;
 *   - a game_recap of this day or the next filed under the card's own number is the card's;
 *   - else the NHL's own record of that date (api-web /v1/score/{date}) says which NHL number the card is: the relay's crosswalk (src/gio-identity.js resolveNhlTwins: same date, the full name
 *     ending with the card's nickname, both clubs, one row), a final state, and the same final score. Only a game_recap filed under that number is taken.
 * The start minute is not asked for (`start: null` skips resolveNhlTwins' guard): on 7 of the 690 cards the two sources list starts 10 to 60 minutes apart, and the final score is the stronger check.
 *
 * Nothing is written. The served row's `game_id` becomes the card's, and `stored_game_id` keeps the one it is filed under. Never throws: a failed read leaves the briefs as they were and says why.
 */
import { resolveNhlTwins } from './gio-identity.js';

const isNhl = x => /^nhl$/i.test(String(x?.sport ?? ''));
const hasText = b => typeof b?.brief_text === 'string' && b.brief_text.trim() !== '';
const isFinishedCard = r => isNhl(r) && r.finalized_at != null && r.home_score != null && r.away_score != null;
// The page's join (field-tonight briefKeyMatches): the row id, or ESPN's id with or without `espn:`.
const joins = (card, b) => {
  const g = String(b?.game_id ?? '');
  return g === String(card.id) || (card.espn_event_id != null && g.replace(/^espn:/, '') === String(card.espn_event_id));
};
const dayAfter = date => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
// An NHL game number as a recap is filed under it: `nhl:2026020604` (the slate's writer) or `2026020604` (GameDO's completion write).
const FILED_UNDER_NHL = /^(?:nhl:)?20\d{8}$/;

/** NHL game number (a string) -> the card it is, from the NHL's score board for `date`. A game that is not final, does not fit exactly one card, or has another score is not in the map. */
export function cardsByNhlNumber(board, date, rows) {
  const cards = new Map();
  const name = t => t?.name?.default || t?.commonName?.default || '';
  if (!Array.isArray(board?.games)) throw new Error('the score board holds no games list');
  for (const g of board.games) {
    if (g.gameDate !== date || (g.gameState !== 'FINAL' && g.gameState !== 'OFF')) continue;
    const twins = resolveNhlTwins({ nhleGameId: g.id, start: null, home: { name: name(g.homeTeam) }, away: { name: name(g.awayTeam) } }, date, rows);
    // The ESPN-numbered row, or, when there is none at all, the row GameDO wrote under this same NHL number.
    const card = twins.espn.status === 'resolved' ? twins.espn.row : twins.espn.status === 'none' ? twins.nhle.row : null;
    if (!card || Number(card.home_score) !== g.homeTeam?.score || Number(card.away_score) !== g.awayTeam?.score) continue;
    cards.set(String(g.id), card);
  }
  return cards;
}

/**
 * The day's briefs, with each finished NHL card's own final recap joinable to it.
 *   rows: the day's game rows as served; briefs: the day's briefs as served; readScoreBoard(date): the NHL's score board for a date.
 *   -> { briefs, attached, error }. At most one more archive read (the next day's NHL recaps) and one board read; neither when every finished NHL card already has its recap.
 */
export async function attachNhlFinalRecaps({ db, date, rows, briefs, readScoreBoard }) {
  let open = rows.filter(isFinishedCard).filter(card => !briefs.some(b => b.brief_type === 'game_recap' && hasText(b) && joins(card, b)));
  if (open.length === 0) return { briefs, attached: 0, error: null };

  const errors = [];
  let late = [];
  try {
    const next = await db.prepare("SELECT * FROM briefs WHERE brief_type = 'game_recap' AND date = ? AND lower(sport) = 'nhl'").bind(dayAfter(date)).all();
    if (!Array.isArray(next?.results)) throw new Error('the read answered without rows');
    late = next.results;
  } catch (e) { errors.push(`next day's recaps: ${e?.message ?? e}`); }
  const pool = [...briefs.filter(b => b.date === date), ...late].filter(b => b.brief_type === 'game_recap' && isNhl(b) && hasText(b));

  const found = new Map();   // recap row -> the card it belongs to
  const take = (card, b) => { if (b) { found.set(b, card); open = open.filter(c => c !== card); } };
  for (const card of open) take(card, pool.find(b => joins(card, b)));

  const numbered = pool.filter(b => FILED_UNDER_NHL.test(String(b.game_id)));
  if (open.length > 0 && numbered.length > 0) {
    try {
      for (const [number, card] of cardsByNhlNumber(await readScoreBoard(date), date, rows)) {
        if (!open.includes(card)) continue;
        take(card, numbered.find(b => b.game_id === `nhl:${number}`) ?? numbered.find(b => b.game_id === number));
      }
    } catch (e) { errors.push(`NHL score board: ${e?.message ?? e}`); }
  }

  const served = b => {
    const card = found.get(b);
    return joins(card, b) ? b : { ...b, game_id: String(card.espn_event_id ?? card.id), stored_game_id: b.game_id };
  };
  const out = briefs.map(b => (found.has(b) ? served(b) : b));
  for (const b of found.keys()) if (!briefs.includes(b)) out.push(served(b));
  return { briefs: out, attached: found.size, error: errors.length ? errors.join('; ') : null };
}
