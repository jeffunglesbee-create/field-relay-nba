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
// Pure, and importable by the check (scripts/check-brief-row-date.mjs).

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
