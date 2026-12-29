// src/yesterday-recap.js
// finality-dimension CC-CMD (field-laboratory docs/CC-CMD-2026-08-23-finality-dimension.md), ruling R1(a) of 2026-12-21 (owner: "All picks approved"):
// the yesterday catch-up enqueues the recap it omits. The isLiveHours gate of handleJournalismCycle is NOT touched (docs/CC-CMD-2026-07-16-dead-hours-bypass.md).
//
// WHAT WAS MEASURED (ARCHIVE_DB, read 2026-12-21, Rule 91 denominators): 100 final NBA games of 2026-12-06..20 in regular_season_games; 38 have a game_recap
// (34 written by 'cron', 4 by 'completion-trigger'); 58 have none, and the 55 of 2026-12-06..19 have none under any id form (game_id bare, 'espn:'-prefixed, or the
// canonical id game_recap_nba_<id>). Every game without a recap was finalized at the 10:00 UTC tick. The only recap writers a game that ends after the live hours
// can reach are /journalism/game-complete (called by GameDO at the final, once, for a game it holds) and the cron's per-game loop (live hours, the game's field day).
// The yesterday catch-up writes the game row and nothing else; this module is what it was missing.
//
// WHAT IT DOES: for each final game of the day the catch-up already read from ESPN, in a league listed below, with no briefs row `game_recap_<sport>_<id>` and not
// already enqueued by this step, POST the same body GameDO sends to /journalism/game-complete. That route is the one place a final's recap prompt is built (debrief
// context, sport context, the game's Eastern day for briefs.date), so nothing here builds a prompt or calls a model: one prompt builder, one writer, one source label.
// The row it produces carries source 'completion-trigger', as the GameDO-triggered ones do.
//
// SCOPE IS A LIST, NOT A GUESS (Rule 100): only NBA was measured. Another league is added here after its own count of finals against recaps, not before.
//
// DEAD HOURS (owner, 2026-12-23: "move the recap into the dead hours"): the live-hours call above ran only at the 10:00 UTC tick, so the recap of a late game no client held landed at 5 AM Eastern
// (measured 2026-12-23: the recaps of the 03:45 and 06:15 finals were created at 10:00:52 and 10:00:56). The dead-hours branch now makes the same ask on every tick, from the ARCHIVE (the games it
// finalized, plus any other final without a recap) through recapCandidatesFromArchive, so it does not depend on an ESPN read. The route has no hour gate; the model call is the same call the 10:00 tick
// made for the same game, made earlier, and the KV dedup key below is shared, so the 10:00 tick does not ask again. docs/CC-CMD-2026-07-16-dead-hours-bypass.md, addendum 2026-12-23.
//
// Never throws (Rule 5): the caller is the journalism cycle.

/** The catch-up's league labels (src/index.js LEAGUES `label`) whose recap gap was measured. */
export const RECAP_CATCHUP_LABELS = ['NBA'];

/** At most this many recaps are enqueued per tick; the rest wait for the next tick (15 minutes), so a night with many finals does not put all the model calls in one cycle. */
export const RECAP_CATCHUP_MAX_PER_TICK = 4;

/** One enqueue per game per this many seconds. A recap the quality chain refuses (docs: A1) is not asked for again, and a route answer of 202 that swallowed an error is not retried every tick. */
export const RECAP_CATCHUP_KV_TTL_S = 172800;

/** The briefs.id the queue consumer gives a final's recap: `${brief_type}_${sport lower-cased}_${eventId}` (all 38 NBA recaps of 2026-12-06..20 are canonical in this form). */
export function recapIdFor(label, eventId) {
    return `game_recap_${String(label).toLowerCase()}_${eventId}`;
}

/** The FIELD_JOURNALISM key that records "this step asked for this game's recap". */
export function recapCatchupKey(eventId) {
    return `recap-catchup:${eventId}`;
}

/** The body GameDO POSTs to /journalism/game-complete (src/game-do.js), key for key apart from `date`, which the route does not read. Null when the game cannot be recapped. Pure. */
export function bodyForRecap(gm) {
    if (!gm || typeof gm.eventId !== 'string' || gm.eventId === '') return null;
    if (!gm.home || !gm.away) return null;
    if (gm.homeScore == null || gm.awayScore == null) return null;
    const homeScore = Number(gm.homeScore), awayScore = Number(gm.awayScore);
    if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) return null;
    return { sport: String(gm.league).toLowerCase(), gameId: gm.eventId, home: gm.home, away: gm.away, homeScore, awayScore };
}

/**
 * One pass over the catch-up's finals. `finals`: the objects src/index.js builds (league, home, away, homeScore, awayScore, eventId).
 * `deps`: { relayBase, fetchFn }. Returns { finals, candidates, haveRecap, deduped, enqueued, capped, errors, skipped }; `skipped` names why nothing was looked at, or is null.
 */
export async function enqueueYesterdayRecaps(env, finals, deps) {
    const result = { finals: 0, candidates: 0, haveRecap: 0, deduped: 0, enqueued: 0, capped: 0, errors: 0, skipped: null };
    try {
        if (!env || !env.ARCHIVE_DB || !env.FIELD_JOURNALISM) { result.skipped = 'no archive database or journalism store'; return result; }
        const mine = (Array.isArray(finals) ? finals : [])
            .filter(gm => gm && RECAP_CATCHUP_LABELS.includes(gm.league) && typeof gm.eventId === 'string' && gm.eventId !== '')
            .sort((a, b) => (a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0));
        result.finals = mine.length;
        for (const gm of mine) {
            const body = bodyForRecap(gm);
            if (!body) continue;
            result.candidates++;
            let row;
            try {
                row = await env.ARCHIVE_DB.prepare("SELECT 1 AS x FROM briefs WHERE id = ? AND COALESCE(source, '') <> 'client'").bind(recapIdFor(gm.league, gm.eventId)).first();
            } catch (e) {
                console.error('[RECAP-CATCHUP] the briefs read failed, skipping this game rather than enqueue blind:', e.message);
                result.errors++;
                continue;
            }
            if (row) { result.haveRecap++; continue; }
            let asked;
            try { asked = await env.FIELD_JOURNALISM.get(recapCatchupKey(gm.eventId)); }
            catch (e) {
                console.error('[RECAP-CATCHUP] the dedup read failed, skipping this game rather than enqueue blind:', e.message);
                result.errors++;
                continue;
            }
            if (asked) { result.deduped++; continue; }
            if (result.enqueued >= RECAP_CATCHUP_MAX_PER_TICK) { result.capped++; continue; }
            try {
                const w = await deps.fetchFn(`${deps.relayBase}/journalism/game-complete`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': env.RELAY_SHARED_SECRET },
                    body: JSON.stringify(body),
                });
                if (!w.ok) { result.errors++; continue; }
            } catch (e) {
                console.error('[RECAP-CATCHUP] the game-complete call failed, will look again next tick:', e.message);
                result.errors++;
                continue;
            }
            result.enqueued++;
            try { await env.FIELD_JOURNALISM.put(recapCatchupKey(gm.eventId), String(Date.now()), { expirationTtl: RECAP_CATCHUP_KV_TTL_S }); }
            catch (e) { console.error('[RECAP-CATCHUP] the dedup write failed (the next tick may ask again):', e.message); result.errors++; }
        }
    } catch (e) { console.error('[RECAP-CATCHUP] step failed:', e.message); result.errors++; }
    return result;
}

/** A final must have stood this long before the dead-hours pass asks for its recap. GameDO asks within about a minute of a final it holds (measured 2026-12-23: final 02:45:29, recap row 02:46:41), and a pass that looked sooner would find "no recap yet" and ask a second time. */
export const RECAP_DEAD_HOURS_MIN_AGE_MIN = 10;

const RECAP_TABLES = ['regular_season_games', 'postseason_games'];

/**
 * The finals of Eastern day `day` that are in a recap-listed league, carry a score and a finalized_at older than RECAP_DEAD_HOURS_MIN_AGE_MIN, and have no `game_recap_<sport>_<id>` row, as the
 * objects enqueueYesterdayRecaps takes. Read from the archive, not ESPN: the row holds the names and the score the recap body needs. A failing read throws (the caller must not read "none" out of a
 * broken database). Pure given a db with prepare().bind().all().
 */
export async function recapCandidatesFromArchive(db, day, nowMs = Date.now()) {
    const cutoff = new Date(nowMs - RECAP_DEAD_HOURS_MIN_AGE_MIN * 60000).toISOString().slice(0, 19).replace('T', ' ');
    const out = [];
    for (const label of RECAP_CATCHUP_LABELS) {
        for (const t of RECAP_TABLES) {
            const r = await db.prepare(
                `SELECT g.sport AS league, g.home AS home, g.away AS away, g.home_score AS homeScore, g.away_score AS awayScore, g.espn_event_id AS eventId
                 FROM ${t} g
                 WHERE g.date = ? AND g.sport = ? AND g.finalized_at IS NOT NULL AND g.finalized_at <= ?
                   AND g.home_score IS NOT NULL AND g.away_score IS NOT NULL AND g.espn_event_id IS NOT NULL AND g.espn_event_id <> ''
                   AND NOT EXISTS (SELECT 1 FROM briefs b WHERE b.id = 'game_recap_' || lower(g.sport) || '_' || g.espn_event_id AND COALESCE(b.source, '') <> 'client')`
            ).bind(day, label, cutoff).all();
            for (const row of r.results) out.push({ league: row.league, home: row.home, away: row.away, homeScore: row.homeScore, awayScore: row.awayScore, eventId: String(row.eventId) });
        }
    }
    return out;
}
