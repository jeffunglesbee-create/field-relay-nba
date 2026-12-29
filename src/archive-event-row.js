// src/archive-event-row.js: one event, one row in regular_season_games.
//
// POST /archive/game builds a row's id from the sport string exactly as the caller sends it. GameDO sends `nba` and the
// schedule seed sends `NBA`, so one game got two rows (docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, 2026-12-26).
// The id rule is unchanged. The route asks here first whether the event already has a row, and writes to that one if it
// has.
//
// The row is found by event id: same id, same sport whatever its case, same date. Another date keeps its own row, as
// before: a moved match, or an event that spans days. No pair read on 2026-12-26 crossed a date.
//
// NHL has a second step. GameDO names a game by the league's own 10-digit id and the full team names, the seed by the
// ESPN id and nicknames, so the event id finds nothing. Two NHL clubs do not meet twice on one date, so the date and
// BOTH clubs name the row: one name ends with the other ("Carolina Hurricanes", "Hurricanes"). No other sport is
// matched by name: MLB plays doubleheaders.
//
// Of several rows the one holding odds, then a start time, then the oldest, is written.

export const ROW_ORDER = '(opening_odds IS NOT NULL OR closing_odds IS NOT NULL) DESC, (start_time IS NOT NULL) DESC, created_at, id';
const BY_EVENT = `SELECT id, home, away, espn_event_id FROM regular_season_games
   WHERE espn_event_id = ? AND upper(sport) = upper(?) AND date = ?
   ORDER BY ${ROW_ORDER} LIMIT 1`;
const NHL_DAY = `SELECT id, home, away, espn_event_id FROM regular_season_games
   WHERE date = ? AND upper(sport) = 'NHL'
   ORDER BY ${ROW_ORDER}`;

const LEAGUE_ID = /^\d{10}$/;
const words = (s) => String(s || '').toLowerCase().trim();
const sameClub = (a, b) => {
    const x = words(a), y = words(b);
    return !!x && !!y && (x === y || x.endsWith(` ${y}`) || y.endsWith(` ${x}`));
};

export async function heldRow(db, { eventId, sport, date, home, away }) {
    const byEvent = await db.prepare(BY_EVENT).bind(String(eventId), sport, date).first();
    if (byEvent || String(sport).toUpperCase() !== 'NHL') return byEvent;
    const { results } = await db.prepare(NHL_DAY).bind(date).all();
    return results.find((r) => sameClub(r.home, home) && sameClub(r.away, away)) ?? null;
}

// The day list serves one row per game. Second copies written before 2026-12-26 are stored for NBA and WNBA (same event
// id, same date) and NHL (same date, both clubs), and are kept: this only decides which copy is served. Every other sport
// is served as stored, because golf keeps a row per round under one event id and MLB plays doubleheaders.
const ONE_ROW_SPORTS = new Set(['NBA', 'WNBA', 'NHL']);
const hasOdds = (r) => (r.opening_odds != null || r.closing_odds != null ? 1 : 0);
const hasStart = (r) => (r.start_time != null ? 1 : 0);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// ROW_ORDER above, over rows already read.
const byRowOrder = (a, b) => hasOdds(b) - hasOdds(a) || hasStart(b) - hasStart(a)
    || compare(String(a.created_at ?? ''), String(b.created_at ?? '')) || compare(String(a.id), String(b.id));

export function oneRowPerEvent(rows) {
    const ordered = [...rows].sort(byRowOrder);
    const kept = [];
    const hidden = new Set();
    for (const r of ordered) {
        const sport = String(r.sport).toUpperCase();
        const copy = kept.some((k) => {
            if (!ONE_ROW_SPORTS.has(sport)) return false;
            if (String(k.sport).toUpperCase() !== sport || k.date !== r.date) return false;
            if (r.espn_event_id != null && String(k.espn_event_id) === String(r.espn_event_id)) return true;
            return sport === 'NHL' && sameClub(k.home, r.home) && sameClub(k.away, r.away);
        });
        if (copy) hidden.add(r); else kept.push(r);
    }
    return rows.filter((r) => !hidden.has(r));
}

// An NHL league id never replaces the id a row already holds; an ESPN id does replace a league id.
export const keepsEventId = (held, incoming) => held.espn_event_id != null && LEAGUE_ID.test(String(incoming));
