// The date a game brief's briefs row carries.
//
// CC-CMD-2026-08-23-finality-dimension (field-laboratory), A1 follow-on item 8. Owner ruling, 2026-12-20: "Dating a day
// later is not intended." The game-brief queue consumer used to bind `briefs.date` as the UTC day of the job's
// `enqueuedAt`, so a recap first written after 00:00Z (a game that ends after 8 pm ET) was dated the day after its game
// and GET /context/date/<day>, which selects `briefs.date = ?`, did not serve it on its own game day.
//
// A job may now carry `gameDay`, the game's Eastern calendar day (the archive's own rule, fieldDayOfInstant in
// src/index.js). The consumer binds it to the briefs ROW. A job that carries none keeps the UTC enqueue day, as every job
// did before: the game-complete and golf sites send none by design (scripts/check-brief-row-date.mjs names them), and a
// job queued before this existed has none. A `gameDay` that is present and not a real YYYY-MM-DD day is a bug at the site
// that sent it, so it is warned about by name and the row keeps the enqueue day; it is never guessed at and never thrown,
// because the consumer's archive write must not break delivery (CLAUDE.md Rule 5).
//
// Importable by the check (scripts/check-brief-row-date.mjs): briefRowDate and isGameDay are pure; archiveGameDay reads through
// a database handle it is given, so the check runs the same SQL against SQLite.

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// A real calendar day written YYYY-MM-DD, and nothing else (2026-02-30 is not one; neither is a timestamp).
export function isGameDay(value) {
    if (typeof value !== 'string' || !DAY.test(value)) return false;
    const d = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// job: the queue message. enqueueDay: the UTC day of its enqueue (what the consumer used before).
export function briefRowDate(job, enqueueDay) {
    const g = job?.gameDay;
    if (g === undefined || g === null) return enqueueDay;
    if (isGameDay(g)) return g;
    console.warn(`[BRIEF-DATE] job ${job?.eventId ?? '?'} carries gameDay ${typeof g}:${String(g).slice(0, 40)}, which is not a YYYY-MM-DD day; the row keeps the enqueue's UTC day ${enqueueDay}`);
    return enqueueDay;
}

// The game's Eastern day, taken from the archive, for the one job that has no start of its own: /journalism/game-complete. Its
// caller (GameDO) sends the game's ids and score and the UTC day of the final, which for a game that ends after 00:00Z is the day
// after it was played. Owner order 2026-12-20, "Decision 1, option 2": ask the archive for the start and use its Eastern day.
//
// `db` is the ARCHIVE_DB binding; `dayOf` is fieldDayOfInstant (src/index.js, not exported, so the caller passes it). The lookup
// is by ESPN event id, in both tables, over rows that carry a start_time: findGame() cannot do it for this route, because the
// route's id is the bare ESPN (or NHL) id and findGame matches the archive's own id (`nba_2026-12-20_e401910149`) or an
// `espn:` prefix. An event id can be held more than once (the schedule row, and the row GameDO writes at the final, which has
// no start_time; WNBA and wnba spellings; and, in a handful of soccer and golf ids, one id reused for two fixtures). It answers
// a day only when every start it finds is readable and they all fall on one Eastern day. Anything else is `day: null`, with
// the reason, and the job sends none, so the row keeps the UTC enqueue day exactly as before: no guess, because a wrong day is
// silent where a missing one is not. A failing read throws to the caller, which logs it and carries on (CLAUDE.md Rule 5).
//
//   reason 'one'        every start maps to the same day
//   reason 'none'       the archive has no start for this id (every NHL id today: GameDO's row for it carries none)
//   reason 'ambiguous'  the starts fall on more than one Eastern day
//   reason 'unreadable' a start is present and does not parse
export async function archiveGameDay(db, gameId, dayOf) {
    const id = String(gameId);
    const { results } = await db.prepare(
        `SELECT start_time FROM regular_season_games WHERE espn_event_id = ? AND start_time IS NOT NULL
         UNION ALL
         SELECT start_time FROM postseason_games WHERE espn_event_id = ? AND start_time IS NOT NULL`
    ).bind(id, id).all();
    const days = (results || []).map(r => dayOf(r.start_time));
    if (days.length === 0) return { day: null, reason: 'none' };
    if (days.some(d => !isGameDay(d))) return { day: null, reason: 'unreadable' };
    const distinct = [...new Set(days)];
    return distinct.length === 1 ? { day: distinct[0], reason: 'one' } : { day: null, reason: 'ambiguous' };
}
