// src/archive-moved-game.js: a game ESPN moves to another day takes its row with it.
//
// The pre-game seed (handleJournalismCycle) skips an event that already has a row, on any date. POST /archive/game finds a
// held row by event id, sport and the SAME date (src/archive-event-row.js). So a seeded game whose kickoff ESPN then moved
// to another day was not listed on its new day, and the first write carrying the new date made a second row beside an
// unplayed one: Oklahoma v Ole Miss, 2026-11-15, and the Rose Bowl, 2027-01-02
// (docs/CC-CMD-2026-10-16-cfl-archive-date-keying.md). cbb_games is keyed by the event id and has never had this
// (src/cbb-archive.js).
//
// The seed calls this for an event it already holds. The row is moved only when ALL of these are true:
//   - it is the event's only row in regular_season_games, and postseason_games holds none (golf keeps a row per round
//     under one event id; a pair already stored is the owner's to merge);
//   - it has no score and no finalized_at: a played game is never moved;
//   - it is dated another day than the one being seeded;
//   - its stored start_time differs from ESPN's start for the event. An event that spans days keeps the start ESPN first
//     gave it, so it is left alone; a moved game is the one whose start changed;
//   - ESPN's start falls on the day being seeded (the rule check-archive-date-keying holds every row to).
//
// The id is not changed: it keeps the old day in it, as the owner's fix of 2026-11-15 did. heldRow finds the row by event
// id, sport and date, so every later write for the new day lands on it. The pre-game brief keyed to the row goes to the new
// day with it. One change_log row records the move.
//
// postseason_games rows are not moved: their id is built from the date and a write with a series key is not redirected
// to a held row, so moving the date there would not stop a second row.

const HELD = `SELECT id, date, start_time, streams FROM regular_season_games
   WHERE espn_event_id = ? AND upper(sport) = upper(?)`;
const IN_POSTSEASON = 'SELECT COUNT(*) AS n FROM postseason_games WHERE espn_event_id = ?';
// The write decides what is never moved: a row with a score or a final stamp, and a row with no start time (`start_time = ?`
// is not true of NULL, so such a row is left as it is: nothing says its game moved). It is also guarded on the day and start
// just read, so a write that lands between the read and this one changes nothing.
const MOVE = `UPDATE regular_season_games SET date = ?, start_time = ?, streams = COALESCE(?, streams)
   WHERE id = ? AND date = ? AND start_time = ? AND home_score IS NULL AND away_score IS NULL AND finalized_at IS NULL`;
const LOG = `INSERT INTO change_log (game_id, source, field, old_value, new_value, ts)
   VALUES (?, 'archive_moved_game', 'date,start_time,streams', ?, ?, ?)`;
const BRIEF = `UPDATE briefs SET date = ? WHERE id = ? AND date = ? AND brief_type = 'pre_game'`;

/**
 * Moves the one unplayed row of `eventId` to `day` when ESPN's `startTime` for it has changed to that day.
 * `dayOf` is the archive's day of an instant (fieldDayOfInstant). Returns the moved row's id, or null when nothing moved.
 * Throws what the database throws; the caller decides what a failure costs.
 */
export async function moveHeldGame(db, { eventId, sport, day, startTime, streams, dayOf, now = () => new Date().toISOString() }) {
    // Also the answer for a start that is absent or unreadable: dayOf gives no day for it.
    if (dayOf(startTime) !== day) return null;
    const { results } = await db.prepare(HELD).bind(String(eventId), sport).all();
    if (results.length !== 1) return null;
    const row = results[0];
    if (row.date === day || row.start_time === startTime) return null;
    const post = await db.prepare(IN_POSTSEASON).bind(String(eventId)).first();
    if (Number(post?.n ?? 0) !== 0) return null;

    const moved = await db.prepare(MOVE).bind(day, startTime, streams || null, row.id, row.date, row.start_time).run();
    if (Number(moved?.meta?.changes ?? 0) !== 1) return null;
    await db.prepare(LOG).bind(
        row.id,
        JSON.stringify({ date: row.date, start_time: row.start_time, streams: row.streams ?? null }),
        JSON.stringify({ date: day, start_time: startTime, streams: streams || row.streams || null }),
        now(),
    ).run();
    // The briefs table is made on first use and may not exist yet; the game has moved either way.
    try { await db.prepare(BRIEF).bind(day, `pre_game_${row.id}`, row.date).run(); } catch (e) { console.error('[ARCHIVE-MOVE] the pre-game brief kept its old day:', e.message); }
    return row.id;
}
