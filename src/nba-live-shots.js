// The compact shape of GET /nba/live/shots (CONTRACTS.md "GET /nba/live/shots"). Pure: no fetch, no clock but the one passed in.
// Why it exists, and why it is rows of numbers under a byte budget: see the route's comment in src/index.js.
export const LIVE_SHOTS_MAX_BYTES = 11000; // the MCP probe tool cuts at 12 KB; the margin is for the envelope the tool wraps around the body
export const LIVE_SHOTS_FIELDS = ['seq', 'period', 'clock', 'home', 'x', 'y', 'made', 'points', 'type', 'shooter'];
// ESPN gives a free throw a coordinate too, and it is a placeholder (measured 2026-12-31 on events 401910220, 401910224 and 401910225:
// x -214748340, y -214748365 on 137 of 137 free throws). A real coordinate is in feet on a 50 by 94 court, so anything this far out is not one.
const COORD_LIMIT = 200;
const coord = v => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= COORD_LIMIT ? v : null);
export function liveShotsFrom(summary, event, from, nowMs) {
    const comp = summary?.header?.competitions?.[0] || {};
    const st = comp.status || {};
    const teams = {}, sideOf = {};
    for (const c of comp.competitors || []) {
        teams[c.homeAway] = { id: c.team?.id ?? null, abbr: c.team?.abbreviation ?? null, color: c.team?.color ?? null, altColor: c.team?.alternateColor ?? null, score: c.score === undefined ? null : Number(c.score) };
        if (c.team?.id) sideOf[c.team.id] = c.homeAway === 'home' ? 1 : c.homeAway === 'away' ? 0 : null;
    }
    const nameOf = {};
    for (const t of summary?.boxscore?.players || [])
        for (const g of t?.statistics || [])
            for (const a of g?.athletes || []) if (a?.athlete?.id) nameOf[a.athlete.id] = a.athlete.shortName ?? null;
    // ESPN's `plays` is in the order the plays happened; `sequenceNumber` is not (measured the same night: 9 places over three games where a
    // later play carries a lower number). So the array order is kept, and `seq` is carried as the play's name, never sorted on.
    const plays = Array.isArray(summary?.plays) ? summary.plays : [];
    // A field goal attempt is a shooting play that is not a free throw. ESPN's type text is the only field that says "free throw" in words.
    const fgs = plays.filter(p => p?.shootingPlay && !/^Free Throw/i.test(p.type?.text ?? ''));
    const types = [], typeAt = new Map(), players = [], playerAt = new Map();
    const index = (list, at, key, value) => { if (!at.has(key)) { at.set(key, list.length); list.push(value); } return at.get(key); };
    const rows = fgs.map(p => {
        const who = p.participants?.[0]?.athlete?.id ?? null; // the shooter: measured 390 of 390 field goals over those three games
        return [
            Number(p.sequenceNumber), p.period?.number ?? null, p.clock?.displayValue ?? null,
            sideOf[p.team?.id] ?? null, coord(p.coordinate?.x), coord(p.coordinate?.y),
            p.scoringPlay ? 1 : 0, p.pointsAttempted ?? null,
            p.type?.text == null ? null : index(types, typeAt, p.type.text, p.type.text),
            who === null ? null : index(players, playerAt, who, { id: who, name: nameOf[who] ?? null }),
        ];
    });
    const newest = plays.length ? plays[plays.length - 1] : null;
    const start = Math.min(from, rows.length);
    let n = rows.length - start, out;
    for (;;) {
        out = {
            event, state: st.type?.state ?? null, status: st.type?.name ?? null, detail: st.type?.detail ?? null, period: st.period ?? null, clock: st.displayClock ?? null,
            away: teams.away ?? null, home: teams.home ?? null, servedAt: new Date(nowMs).toISOString(),
            latest: newest ? { period: newest.period?.number ?? null, clock: newest.clock?.displayValue ?? null, wallclock: newest.wallclock ?? null } : null,
            shotsInFeed: rows.length, from: start, more: start + n < rows.length,
            types, players, fields: LIVE_SHOTS_FIELDS, shots: rows.slice(start, start + n),
        };
        if (n <= 1 || JSON.stringify(out).length <= LIVE_SHOTS_MAX_BYTES) break;
        n -= 1; // the newest shot goes first, and `more` says so: the reader asks again with from = from + shots.length, so no shot is lost
    }
    return out;
}
