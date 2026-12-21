// src/archive-finalize.js
// docs/CC-CMD-2026-07-16-dead-hours-bypass.md, section "2026-12-21: the finalize step". handleJournalismCycle returns before its catch-up steps in the dead hours (UTC 03:00-09:59:
// `isLiveHours = hour >= 10 || hour <= 2`), so a game that ends after about 03:00 UTC keeps no score and no `finalized_at` until the 10:00 UTC tick. Measured: all 11 late games of 2026-12-18
// were finalized at 2026-12-19 10:00:47-51 UTC and all 10 of 2026-12-19 at 2026-12-20 10:00:40-47; the deployed page showed six finished games of 2026-12-20 as "Start time passed, no score
// served" at 06:17 UTC (field-tonight outbox/live-card-probe-overnight-latest.json, run 50741642984).
//
// This is the yesterday catch-up of the journalism cycle (src/index.js "Yesterday catch-up: archive gap-fill"), ESPN scoreboard to POST /archive/game, run in the dead hours and ONLY that: no brief is
// generated, no model is called, no slate is built, no row is seeded. The score a finished game carries is a fact ESPN publishes, stored as ESPN gave it (Rule 47: nothing is computed here).
//
// THREE DEPARTURES FROM THE INLINE BLOCK, each on purpose:
//   1. It asks the archive FIRST whether any row of the day is still unfinalized, and makes no ESPN call when none is (17 calls per tick saved on a night with nothing outstanding; Rule 78).
//   2. Its "is this game already scored" read is bounded by `date` (indexed) as well as `espn_event_id` (not indexed, probed 2026-12-18): the inline read scans the table once per final.
//   3. It checks the POST's status and counts a refusal as an error instead of counting the attempt as a fill.
// The league list is a copy of the NON-individual rows of the cron's LEAGUES table, because that table is declared inside handleJournalismCycle after the dead-hours return and cannot be read from
// it. scripts/check-archive-finalize.mjs reads both and fails when they differ, as the body below is compared with the inline block's body.

/** The cron's LEAGUES rows that have two sides. Order and labels identical to src/index.js LEAGUES (the label is the archive `sport` value and the id prefix). */
export const FINALIZE_LEAGUES = [
    { sport: 'basketball', league: 'nba', label: 'NBA' },
    { sport: 'football', league: 'nfl', label: 'NFL' },
    { sport: 'hockey', league: 'nhl', label: 'NHL' },
    { sport: 'baseball', league: 'mlb', label: 'MLB' },
    { sport: 'basketball', league: 'wnba', label: 'WNBA' },
    { sport: 'soccer', league: 'eng.1', label: 'EPL' },
    { sport: 'soccer', league: 'usa.1', label: 'MLS' },
    { sport: 'soccer', league: 'esp.1', label: 'La Liga' },
    { sport: 'soccer', league: 'ita.1', label: 'Serie A' },
    { sport: 'soccer', league: 'ger.1', label: 'Bundesliga' },
    { sport: 'soccer', league: 'fra.1', label: 'Ligue 1' },
    { sport: 'soccer', league: 'eng.league_cup', label: 'EFL Cup' },
    { sport: 'soccer', league: 'eng.trophy', label: 'EFL Trophy' },
    { sport: 'soccer', league: 'eng.2', label: 'EFL Championship' },
    { sport: 'soccer', league: 'eng.3', label: 'EFL League One' },
    { sport: 'soccer', league: 'eng.4', label: 'EFL League Two' },
    { sport: 'soccer', league: 'eng.fa', label: 'FA Cup' },
    { sport: 'soccer', league: 'uefa.champions', label: 'UEFA Champions League' },
    { sport: 'soccer', league: 'uefa.europa', label: 'UEFA Europa League' },
    { sport: 'soccer', league: 'uefa.europa.conf', label: 'UEFA Europa Conference League' },
    { sport: 'soccer', league: 'uefa.champions_qual', label: 'UEFA Champions League Qualifying' },
    { sport: 'soccer', league: 'uefa.europa_qual', label: 'UEFA Europa League Qualifying' },
    { sport: 'soccer', league: 'uefa.europa.conf_qual', label: 'UEFA Europa Conference League Qualifying' },
    { sport: 'football', league: 'college-football', label: 'CFB' },
    { sport: 'soccer', league: 'fifa.world', label: 'FIFA World Cup' },
];

/** The key order of the object POSTed to /archive/game, identical to the inline yesterday catch-up's body. scripts/check-archive-finalize.mjs compares it with src/index.js. */
export const BODY_KEYS = ['sport', 'league', 'date', 'home', 'away', 'home_team_id', 'away_team_id', 'phase', 'note', 'home_score', 'away_score', 'venue', 'start_time', 'source_id', 'went_to_ot'];

const TABLES = ['regular_season_games', 'postseason_games'];

/** The UTC day before `now`, as the inline block computes it. In the dead hours (03:00-09:59 UTC) that is the Eastern calendar day the late games belong to. Pure. */
export function yesterdayKeyOf(now) {
    return new Date(now - 86400000).toISOString().slice(0, 10);
}

/** How many rows of `day` have no `finalized_at`, over both tables. A read that fails is an error, not zero: the caller must not read "nothing outstanding" out of a broken database. */
export async function countUnfinalized(db, day) {
    let total = 0;
    for (const t of TABLES) {
        const r = await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE date = ? AND finalized_at IS NULL`).bind(day).first();
        total += Number(r && r.n) || 0;
    }
    return total;
}

/** The object POSTed for one finished game: the inline block's body, key for key. Pure. */
export function bodyFor(gm, day, computeWentToOT) {
    return {
        sport: gm.league,
        league: gm.league,
        date: day,
        home: gm.home,
        away: gm.away,
        home_team_id: gm.homeTeamId || null,
        away_team_id: gm.awayTeamId || null,
        phase: gm.phase || null,
        note: gm.note || null,
        home_score: gm.homeScore,
        away_score: gm.awayScore,
        venue: gm.venue,
        start_time: gm.startTime || null,
        source_id: gm.eventId,
        went_to_ot: computeWentToOT(gm.league, gm.periodNum),
    };
}

/** The finished games of one scoreboard answer, as the inline block reads them. Pure given the injected helpers. */
export function finalsOf(events, label, day, deps) {
    const out = [];
    for (const ev of deps.eventsOnFieldDay(events, day, label)) {
        const comp = ev && ev.competitions && ev.competitions[0];
        if (!comp || !comp.status || !comp.status.type || comp.status.type.completed !== true) continue;
        const teams = comp.competitors ? comp.competitors : [];
        const home = teams.find(t => t.homeAway === 'home') || teams[0];
        const away = teams.find(t => t.homeAway === 'away') || teams[1];
        const nameOf = (t) => (t && t.team ? (t.team.shortDisplayName || t.team.displayName || '') : '');
        const idOf = (t) => (t && t.team && t.team.id != null && String(t.team.id) !== '' ? String(t.team.id) : null);
        out.push({
            league: label,
            home: nameOf(home),
            away: nameOf(away),
            homeTeamId: idOf(home),
            awayTeamId: idOf(away),
            phase: (ev.season && ev.season.slug) || (comp.notes && comp.notes[0] && comp.notes[0].headline) || null,
            note: deps.noteOf(label, comp),
            homeScore: home && home.score != null ? home.score : null,
            awayScore: away && away.score != null ? away.score : null,
            periodNum: comp.status.period != null ? comp.status.period : null,
            startTime: comp.date || null,
            venue: comp.venue && comp.venue.fullName ? comp.venue.fullName : '',
            eventId: String(ev.id || ''),
        });
    }
    return out;
}

/**
 * One finalize pass. `deps`: { espnApiBase, relayBase, eventsOnFieldDay, noteOf, computeWentToOT, fetchFn }. Returns
 * { day, unfinalized, leagues, finals, posted, errors, skipped }. `skipped` is the reason no ESPN call was made, or null. Never throws: the caller is the journalism cycle (Rule 5).
 */
export async function finalizeYesterday(env, deps, now = Date.now()) {
    const day = yesterdayKeyOf(now);
    const result = { day, unfinalized: 0, leagues: 0, finals: 0, posted: 0, errors: 0, skipped: null };
    if (!env || !env.ARCHIVE_DB) { result.skipped = 'no archive database'; return result; }
    try { result.unfinalized = await countUnfinalized(env.ARCHIVE_DB, day); }
    catch (e) { console.error('[ARCHIVE-FINALIZE] the unfinalized count failed:', e.message); result.errors++; return result; }
    if (result.unfinalized === 0) { result.skipped = 'nothing unfinalized'; return result; }
    const espnDate = day.replace(/-/g, '');
    for (const { sport, league, label } of FINALIZE_LEAGUES) {
        let finals;
        try {
            const r = await deps.fetchFn(`${deps.espnApiBase}/sports/${sport}/${league}/scoreboard?dates=${espnDate}`);
            if (!r.ok) { result.errors++; continue; }
            const d = await r.json();
            result.leagues++;
            finals = finalsOf(d && d.events, label, day, deps);
        } catch (e) { console.error('[ARCHIVE-FINALIZE] per-league ESPN fetch failed:', e.message); result.errors++; continue; }
        for (const gm of finals) {
            if (!gm.eventId) continue;
            result.finals++;
            let existing;
            try {
                existing = await env.ARCHIVE_DB.prepare(
                    `SELECT home_score FROM regular_season_games WHERE date = ? AND espn_event_id = ?
                     UNION ALL
                     SELECT home_score FROM postseason_games WHERE date = ? AND espn_event_id = ?
                     LIMIT 1`
                ).bind(day, gm.eventId, day, gm.eventId).first();
            } catch (e) {
                console.error('[ARCHIVE-FINALIZE] the already-scored read failed, skipping this game to avoid a duplicate write:', e.message);
                result.errors++;
                continue;
            }
            if (existing && existing.home_score !== null) continue;
            try {
                const w = await deps.fetchFn(`${deps.relayBase}/archive/game`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(bodyFor(gm, day, deps.computeWentToOT)),
                });
                if (w.ok) result.posted++; else result.errors++;
            } catch (e) { console.error('[ARCHIVE-FINALIZE] the archive write failed, will retry next tick:', e.message); result.errors++; }
        }
    }
    return result;
}
