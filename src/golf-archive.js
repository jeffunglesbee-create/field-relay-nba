// Golf rows for the archive, written by the journalism cycle.
//
// The served app used to post these from the viewer's browser (jubilant-bassoon saveGolfRoundFinal and _saveGolfPlayoff).
// POST /archive/game takes the relay secret since 2026-12-29 (CC-CMD-2026-10-14-archive-game-unauthenticated-write), and a
// browser cannot hold it, so the relay writes the same rows itself: the same completion rule, the same fields. Two
// differences, both on purpose: the row is dated by the round's first tee in Eastern time (the browser used the viewer's
// day, which gave one round two rows), and a row the app already wrote is updated in place.

/** The latest round any player in the field has begun, or 0 when no player states one. */
const latestRound = (lb) => Math.max(0, ...(Array.isArray(lb) ? lb : []).map(p => Number(p?.round) || 0));

/**
 * The browser's rule, _isGolfRoundComplete: the status words, else the top 60 all through 18. One difference: all through 18
 * must be all through the SAME round, the latest anyone has begun. Between waves a player not yet started still shows the
 * last round's 18, and the browser's rule read that as complete.
 */
export function isGolfRoundComplete(golf) {
    if (!golf) return false;
    if (/(complete|official|final)/.test(String(golf.status || '').toLowerCase())) return true;
    const lb = golf.leaderboard;
    if (!Array.isArray(lb) || lb.length < 60) return false;
    const latest = latestRound(lb);
    return lb.slice(0, 60).every(p => {
        const thru = Number(p && p.thru);
        return Number.isFinite(thru) && thru >= 18 && (latest === 0 || Number(p.round) === latest);
    });
}

function easternDay(value) {
    const t = Date.parse(value);
    return Number.isNaN(t) ? null : new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

/** The bodies POST /archive/game takes, from the /v2/golf/enriched object. Either is null when it cannot be stated. */
export function golfArchiveBodies(enriched) {
    const none = { round: null, playoff: null };
    if (!enriched || !enriched.eventId || !enriched.name) return none;
    const base = { sport: 'golf', league: 'PGA Tour' };
    const tail = { venue: enriched.venue || '', source_id: 'golf_' + enriched.eventId };

    let round = null;
    const leader = enriched.leaderboard?.[0];
    const number = Number(enriched.round);
    if (Number.isInteger(number) && number > 0 && leader?.name && easternDay(enriched.roundStart)) {
        const date = easternDay(enriched.roundStart);
        round = { ...base, date, home: enriched.name, away: 'R' + number, home_score: leader.toPar ?? null, start_time: enriched.roundStart, ...tail, note: `${leader.name} ${leader.toPar}` };
    }

    let playoff = null;
    const po = enriched.playoff;
    // A playoff is played the day of the last round, so without its own tee time it takes that day.
    const playoffDay = po ? easternDay(po.start) ?? easternDay(enriched.roundStart) : null;
    if (po && po.complete === true && po.winner?.name && playoffDay) {
        const others = (Array.isArray(po.players) ? po.players : []).filter(p => p && p.athleteId !== po.winner.athleteId && p.name).map(p => p.name);
        // The winner's score to par when it is one number; a playoff of several holes is joined ("E -1") and is not one.
        const result = typeof po.winner.result === 'string' && /^[+-]?\d+$|^E$/.test(po.winner.result)
            ? (po.winner.result === 'E' ? 0 : Number(po.winner.result)) : null;
        playoff = {
            ...base, date: playoffDay, home: enriched.name, away: 'PO', home_score: result, start_time: po.start, ...tail,
            note: others.length ? `${po.winner.name} won the playoff over ${others.join(', ')}` : `${po.winner.name} won the playoff`,
        };
    }
    return { round, playoff };
}

const asStored = v => (v === null || v === undefined || v === '' ? '' : Number.isFinite(Number(v)) ? String(Number(v)) : String(v));
const sameRow = (row, body) => asStored(row.home_score) === asStored(body.home_score) && String(row.note ?? '') === String(body.note ?? '');

/** A round can still be followed by a playoff while the top two are level. */
function nothingLeftToWrite(enriched, regularRounds, playoff) {
    if (enriched.playoff) return enriched.playoff.complete === true && playoff !== null;
    if (Number(enriched.round) < Number(regularRounds)) return true; // a tie before the last round is just a tie
    const [a, b] = enriched.leaderboard || [];
    return !!a && (!b || a.toPar !== b.toPar);
}

/**
 * One step of the cycle. `deps`: { relayBase, fetchFn, scoreboard, enriched }. The scoreboard is one cached ESPN read; the
 * full object is read only when a round is complete and not yet written. Returns { posted, errors, skipped }.
 */
export async function archiveGolfRound(env, deps) {
    const result = { posted: 0, errors: 0, skipped: null };
    if (!env?.ARCHIVE_DB) { result.skipped = 'no archive database'; return result; }
    const board = await deps.scoreboard();
    if (!board?.active || !board.eventId) { result.skipped = 'no tournament'; return result; }
    if (!isGolfRoundComplete({ status: board.roundStatus || board.status, leaderboard: board.leaderboard })) { result.skipped = 'round in play'; return result; }

    const markKey = `golf-archive:${board.eventId}`;
    const mark = `${board.round}|${board.leaderboard?.[0]?.name}|${board.leaderboard?.[0]?.toPar}`;
    try {
        if (await env.FIELD_JOURNALISM?.get(markKey) === mark) { result.skipped = 'already written'; return result; }
    } catch (e) { console.error('[GOLF-ARCHIVE] the mark read failed, reading the tournament again:', e.message); }

    const enriched = await deps.enriched();
    if (!isGolfRoundComplete(enriched)) { result.skipped = 'round in play'; return result; }
    // Never write a round that someone has already played past: the row would be replaced by the standings of a later day.
    if (latestRound(enriched.leaderboard) > Number(enriched.round)) { result.skipped = 'a later round has begun'; return result; }
    const { round, playoff } = golfArchiveBodies(enriched);
    for (const body of [playoff, round]) {
        if (!body) continue;
        const row = await env.ARCHIVE_DB
            .prepare('SELECT date, home_score, note FROM regular_season_games WHERE espn_event_id = ? AND away = ? ORDER BY date LIMIT 1')
            .bind(body.source_id, body.away).first();
        if (row && sameRow(row, body)) continue;
        const send = row ? { ...body, date: row.date } : body;
        try {
            const w = await deps.fetchFn(`${deps.relayBase}/archive/game`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': env.RELAY_SHARED_SECRET },
                body: JSON.stringify(send),
            });
            if (!w.ok) { result.errors++; continue; }
        } catch (e) { console.error('[GOLF-ARCHIVE] the archive write failed, will retry next cycle:', e.message); result.errors++; continue; }
        result.posted++;
    }
    // The mark is the scoreboard's. The object may be an older cached copy, so it counts only when both name the same leader.
    const agrees = enriched.leaderboard?.[0]?.name === board.leaderboard?.[0]?.name
        && String(enriched.leaderboard?.[0]?.toPar) === String(board.leaderboard?.[0]?.toPar);
    if (result.errors === 0 && round && agrees && nothingLeftToWrite(enriched, board.regularRounds, playoff)) {
        try { await env.FIELD_JOURNALISM?.put(markKey, mark, { expirationTtl: 604800 }); }
        catch (e) { console.error('[GOLF-ARCHIVE] the mark write failed:', e.message); }
    }
    return result;
}
