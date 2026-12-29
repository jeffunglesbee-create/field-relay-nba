// src/archive-finalize.js
// docs/CC-CMD-2026-07-16-dead-hours-bypass.md, section "2026-12-21: the finalize step". handleJournalismCycle returns before its catch-up steps in the dead hours (UTC 03:00-09:59:
// `isLiveHours = hour >= 10 || hour <= 2`), so a game that ends after about 03:00 UTC keeps no score and no `finalized_at` until the 10:00 UTC tick. Measured: all 11 late games of 2026-12-18
// were finalized at 2026-12-19 10:00:47-51 UTC and all 10 of 2026-12-19 at 2026-12-20 10:00:40-47; the deployed page showed six finished games of 2026-12-20 as "Start time passed, no score
// served" at 06:17 UTC (field-tonight outbox/live-card-probe-overnight-latest.json, run 50741642984).
//
// This is the yesterday catch-up of the journalism cycle, ESPN scoreboard to POST /archive/game, and it is the ONE copy of it (docs/CC-CMD-2026-12-21-finalize-single-source.md): the live-hours call in
// src/index.js ("Yesterday catch-up: archive gap-fill") and the dead-hours call in the branch above it both run this function. It generates no brief, calls no model, builds no slate and seeds no row. The
// score a finished game carries is a fact ESPN publishes, stored as ESPN gave it (Rule 47: nothing is computed here). The league list is the cron's LEAGUES table, handed in as `deps.leagues`.
//
// Differences from the inline block this replaced, each on purpose:
//   1. `opts.gateOnUnfinalized` (the dead-hours call): ask the archive FIRST whether any row of the day is unfinalized, and make no ESPN call when none is (Rule 78). The live-hours call does not gate: a
//      game with no row at all is inserted by the catch-up, and a gate on rows could not see it.
//   2. The "already scored" read looks at the day's rows first (`date` is indexed; `espn_event_id` is not, probed 2026-12-18) and widens to every date only when a write is about to happen, so a game
//      scored under another day's key still suppresses the write, as the inline read did, without a table scan per final per tick.
//   3. A refused POST is counted as an error, not as a fill.

/** The key order of the object POSTed to /archive/game (the order the inline catch-up used; scripts/check-archive-finalize.mjs holds it). */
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
                // CC-CMD-2026-08-06-apply-soccer-league-label-fix: was
                //   gm.sport === 'soccer' ? 'FIFA World Cup 2026' : gm.league
                // `gm.sport` is ESPN's TOP-LEVEL sport (the literal 'soccer'), not the
                // competition -- so that ternary relabeled EVERY soccer league as the
                // World Cup. Measured 2026-08-06: 52 of 60 checkable archived rows
                // (86.7%) mislabeled, all really MLS. `gm.league` already carries the
                // correct per-competition label from this file's own LEAGUES table, and
                // the non-soccer branch of that same ternary was already using it.
                //
                // The prior comment here (CC-CMD-2026-07-15-wc-label-fragmentation)
                // concluded "no change needed" because canonicalizeBriefSport() already
                // normalizes the persisted `sport` COLUMN. That reasoning solved label
                // FRAGMENTATION (12 WC26 variants -> 1 canonical) but not label
                // CORRECTNESS: canonicalizeBriefSport maps anything starting with
                // 'fifa world cup' TO the canonical WC label, so it cemented the MLS
                // mislabel rather than fixing it. It also predates MLS sharing this
                // branch.
                //
                // Its one still-valid point is preserved: this literal feeds
                // /archive/game's `id` construction (id = `${sport}_${date}_...`, built
                // BEFORE canonicalizeBriefSport is applied). For genuine WC rows the
                // persisted `sport` column is UNCHANGED by this fix -- LEAGUES' own WC
                // label is 'FIFA World Cup', which canonicalizeBriefSport still maps to
                // SOCCER_LEAGUE_LABELS.wc26 exactly as before -- only the id PREFIX
                // changes. Safe to land only when no soccer row is seeded-but-unfinal;
                // verified zero exposed rows before this deployed.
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
export function finalsOf(events, sport, label, day, deps) {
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
            sport,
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

/** True when a row with this ESPN event id already holds a score: first among the day's rows (indexed), then, only when that finds none, among every date's (the inline catch-up read every date; a game scored under another day's key must still suppress the write). A failing read throws. */
export async function alreadyScored(db, day, eventId) {
    const onDay = await db.prepare(
        `SELECT home_score FROM regular_season_games WHERE date = ? AND espn_event_id = ? AND home_score IS NOT NULL
         UNION ALL
         SELECT home_score FROM postseason_games WHERE date = ? AND espn_event_id = ? AND home_score IS NOT NULL
         LIMIT 1`
    ).bind(day, eventId, day, eventId).first();
    if (onDay) return true;
    const anywhere = await db.prepare(
        `SELECT home_score FROM regular_season_games WHERE espn_event_id = ? AND home_score IS NOT NULL
         UNION ALL
         SELECT home_score FROM postseason_games WHERE espn_event_id = ? AND home_score IS NOT NULL
         LIMIT 1`
    ).bind(eventId, eventId).first();
    return !!anywhere;
}

/**
 * One pass. `deps`: { espnApiBase, relayBase, leagues, eventsOnFieldDay, noteOf, computeWentToOT, fetchFn }. `opts.gateOnUnfinalized` (default false): see the header.
 * Returns { day, unfinalized, leagues, finals: [every finished game read, as the recap catch-up wants them], finalsRead, posted, errors, skipped }. `skipped` is the reason no ESPN call
 * was made, or null. Never throws: the caller is the journalism cycle (Rule 5).
 */
export async function finalizeYesterday(env, deps, now = Date.now(), opts = {}) {
    const day = yesterdayKeyOf(now);
    const result = { day, unfinalized: null, leagues: 0, finals: [], finalsRead: 0, posted: 0, errors: 0, skipped: null };
    if (!env || !env.ARCHIVE_DB) { result.skipped = 'no archive database'; return result; }
    if (opts.gateOnUnfinalized === true) {
        try { result.unfinalized = await countUnfinalized(env.ARCHIVE_DB, day); }
        catch (e) { console.error('[ARCHIVE-FINALIZE] the unfinalized count failed:', e.message); result.errors++; return result; }
        if (result.unfinalized === 0) { result.skipped = 'nothing unfinalized'; return result; }
    }
    const espnDate = day.replace(/-/g, '');
    for (const { sport, league, label, individual } of deps.leagues) {
        // The THIRD gate, the one the 2026-08-25 golf-label fix missed
        // (field-laboratory docs/CC-CMD-2026-08-25-golf-sport-label.md). This sweep
        // walks LEAGUES itself, so the slate walk's gate never reached it, and every
        // PGA event since 2026-10-08 was archived here as sport='PGA Tour' with no
        // sides, the top two players' scores, and ESPN's midnight placeholder as its
        // start (rows created the day after their date, finalized at creation;
        // ARCHIVE_DB read 2026-11-18). Skipped before the ESPN call, as the slate
        // walk does.
        if (individual) continue;
        let found;
        try {
            const r = await deps.fetchFn(`${deps.espnApiBase}/sports/${sport}/${league}/scoreboard?dates=${espnDate}`);
            if (!r.ok) { result.errors++; continue; }
            const d = await r.json();
            result.leagues++;
            found = finalsOf(d && d.events, sport, label, day, deps);
        } catch (e) { console.error('[ARCHIVE-FINALIZE] per-league ESPN fetch failed:', e.message); result.errors++; continue; }
        for (const gm of found) {
            result.finals.push(gm);
            if (!gm.eventId) continue;
            result.finalsRead++;
            let scored;
            try { scored = await alreadyScored(env.ARCHIVE_DB, day, gm.eventId); }
            catch (e) {
                console.error('[ARCHIVE-FINALIZE] the already-scored read failed, skipping this game to avoid a duplicate archive write:', e.message);
                result.errors++;
                continue;
            }
            if (scored) continue;
            try {
                const w = await deps.fetchFn(`${deps.relayBase}/archive/game`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': deps.relaySecret },
                    body: JSON.stringify(bodyFor(gm, day, deps.computeWentToOT)),
                });
                if (w.ok) result.posted++; else result.errors++;
            } catch (e) { console.error('[ARCHIVE-FINALIZE] the archive write failed, will retry next cycle:', e.message); result.errors++; }
        }
    }
    return result;
}
