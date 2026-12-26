// src/archive-event-row.js: one event, one row in regular_season_games.
//
// POST /archive/game builds a row's id from the sport string exactly as the caller sends it. GameDO sends `nba` and the
// schedule seed sends `NBA`, so one game got two rows: 10 NBA and 23 WNBA games, read from D1 on 2026-12-26
// (docs/CC-CMD-2026-09-13-archive-duplicate-rows.md). The id rule is unchanged. The route asks here first whether the
// event already has a row, and writes to that one if it has.
//
// Same ESPN event id, same sport whatever its case, same date. Another date keeps its own row, as before: a moved match,
// or an event that spans days. No case-only pair read on 2026-12-26 crossed a date. Of several rows the one holding odds,
// then a start time, then the oldest, is written.

const HELD_ROW_SQL = `SELECT id, home, away FROM regular_season_games
   WHERE espn_event_id = ? AND upper(sport) = upper(?) AND date = ?
   ORDER BY (opening_odds IS NOT NULL OR closing_odds IS NOT NULL) DESC, (start_time IS NOT NULL) DESC, created_at, id
   LIMIT 1`;

export async function heldRow(db, { eventId, sport, date }) {
    return await db.prepare(HELD_ROW_SQL).bind(String(eventId), sport, date).first();
}
