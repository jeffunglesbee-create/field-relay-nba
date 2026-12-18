// src/archive-streams.js
// docs/CC-CMD-2026-12-18-archive-streams-gap.md, Task 2. The archive's `streams` column is free text, written once by the pre-game seed (src/index.js [ARCHIVE-SEED]) from ESPN's
// `comp.broadcasts` names joined with ", ". Two things left it null for games ESPN does list a broadcast for (probe, run 50366162137: 509 of 2019 null rows): the final-state catch-up
// wrote no `streams`, and the seed skips a row that already exists, so a listing that arrived after the seed tick was never written.
//
// One definition of the stored text (`streamsFromBroadcasts`, the seed's own join) and one guarded write (`fillBlankStreams`). The write can only turn a BLANK `streams` into a value:
// `WHERE ... AND (streams IS NULL OR TRIM(streams) = '')` is in the statement itself, so a value already there is never replaced, whatever the caller passes. The relay computes nothing here
// (Rule 47): a broadcaster listing is a fact ESPN publishes, stored as ESPN gave it.
//
// The rows are found by `date` AND `espn_event_id`: there is no index on espn_event_id (probed 2026-12-18, sqlite_master), so a lookup by that column alone scans the table on every
// statement; `date` is indexed (idx_regular_date, idx_postseason_date) and bounds the scan to one day.

/** The text the archive stores for a game's broadcasts: the non-empty names joined with ", ", or null when ESPN lists none. Identical to the seed's `gm.broadcasts.join(', ')` for any list of names. Pure. */
export function streamsFromBroadcasts(broadcasts) {
    const names = (Array.isArray(broadcasts) ? broadcasts : []).map(n => (typeof n === 'string' ? n.trim() : '')).filter(Boolean);
    return names.length ? names.join(', ') : null;
}

export const BLANK_STREAMS = "(streams IS NULL OR TRIM(streams) = '')";

// The two tables a game can live in (the seed and the catch-up both look in both). A static list: the table name is interpolated into SQL.
export const ARCHIVE_TABLES = ['regular_season_games', 'postseason_games'];

/** The statements that fill a blank `streams` for these games on `dateKey`. A game with no listed broadcast, no event id or an individual-competitor event (golf) gets none. Pure given a db with prepare().bind(). */
export function fillStatements(db, gameMeta, dateKey) {
    const out = [];
    for (const gm of Array.isArray(gameMeta) ? gameMeta : []) {
        if (!gm || !gm.eventId || gm.individual) continue;
        const streams = streamsFromBroadcasts(gm.broadcasts);
        if (streams === null) continue;
        for (const table of ARCHIVE_TABLES) {
            out.push(db.prepare(`UPDATE ${table} SET streams = ? WHERE date = ? AND espn_event_id = ? AND ${BLANK_STREAMS}`).bind(streams, dateKey, String(gm.eventId)));
        }
    }
    return out;
}

// D1's batch ceiling; the same conservative chunk the sync reconciler uses.
const CHUNK = 40;

/** Runs `fillStatements` in chunks and returns { considered, filled, errors }. `filled` is the sum of the statements' `meta.changes`: rows that really went from blank to a value. Never throws: the caller is the journalism cycle. */
export async function fillBlankStreams(env, gameMeta, dateKey) {
    const result = { considered: 0, filled: 0, errors: 0 };
    if (!env || !env.ARCHIVE_DB) return result;
    let stmts;
    try { stmts = fillStatements(env.ARCHIVE_DB, gameMeta, dateKey); }
    catch (e) { console.error('[ARCHIVE-STREAMS] could not build the statements:', e.message); result.errors++; return result; }
    result.considered = stmts.length / ARCHIVE_TABLES.length;
    for (let i = 0; i < stmts.length; i += CHUNK) {
        try {
            const rs = await env.ARCHIVE_DB.batch(stmts.slice(i, i + CHUNK));
            for (const r of rs) result.filled += Number(r?.meta?.changes) || 0;
        } catch (e) {
            console.error('[ARCHIVE-STREAMS] a batch failed, will retry next cycle:', e.message);
            result.errors++;
        }
    }
    return result;
}
