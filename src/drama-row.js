// src/drama-row.js: which row a POST /archive/drama names.
//
// The route used to strip every punctuation mark from source_id and take the first row whose id CONTAINED what was left.
// The app sends a game's position on its schedule (`g1`, `g2`, ...) when the game has no id of its own, so `g3` named
// `nba-ecf-2026-g3`. All seven postseason rows holding a drama_peak on 2026-12-26 were the first row containing
// `g1` to `g7`. A row id holding `_` could not be matched at all (docs/CC-CMD-2026-07-06-drama-peak-immutability-guard.md).
//
// A row is now named by its own id, or by its ESPN event id, both exactly. Nothing else.
import { ROW_ORDER } from './archive-event-row.js';

const TABLES = ['postseason_games', 'regular_season_games'];

export async function dramaRow(db, sourceId) {
    const named = String(sourceId);
    for (const table of TABLES) {
        const row = await db.prepare(`SELECT id FROM ${table} WHERE id = ?`).bind(named).first();
        if (row) return { table, id: row.id };
    }
    const event = named.replace(/^espn:/, '');
    if (!/^\d+$/.test(event)) return null;
    const found = [];
    for (const table of TABLES) {
        const { results } = await db.prepare(
            `SELECT id, upper(sport) AS sport, date FROM ${table} WHERE espn_event_id = ? ORDER BY ${ROW_ORDER}`
        ).bind(event).all();
        for (const r of results) found.push({ table, ...r });
    }
    if (!found.length) return null;
    // Rows of one sport and date are one game held twice. Anything else is two games, and neither is guessed at.
    if (new Set(found.map((r) => `${r.sport} ${r.date}`)).size > 1) return { ambiguous: found.map((r) => r.id) };
    return { table: found[0].table, id: found[0].id };
}
