// The compact shape of GET /nfl/live/plays (CONTRACTS.md "GET /nfl/live/plays"). Pure: no fetch, no clock but the one passed in.
// Why it exists, and why it is trimmed to a byte budget: see the route's comment in src/index.js.
export const LIVE_PLAYS_MAX_BYTES = 11000; // the MCP probe tool cuts at 12 KB; the margin is for the envelope the tool wraps around the body
export function livePlaysFrom(summary, event, last, nowMs) {
    const comp = summary?.header?.competitions?.[0] || {};
    const st = comp.status || {};
    const teams = {}, byId = {};
    for (const c of comp.competitors || []) {
        const t = { id: c.team?.id ?? null, abbr: c.team?.abbreviation ?? null, color: c.team?.color ?? null, altColor: c.team?.alternateColor ?? null, score: c.score === undefined ? null : Number(c.score) };
        teams[c.homeAway] = t; if (t.id) byId[t.id] = t.abbr;
    }
    const drives = summary?.drives || {};
    const prev = Array.isArray(drives.previous) ? drives.previous : [];
    // ESPN lists the drive in progress in BOTH drives.previous and drives.current (measured 2026-12-22 on event 401873139: the last previous
    // drive and the current one are the same drive, id 40187313919), so a play is served once, in the order first met, and keeps the
    // named players of whichever listing carried them.
    const all = (drives.current ? prev.concat([drives.current]) : prev).flatMap(d => d?.plays || []);
    const spot = x => (x ? { team: byId[x.team?.id] ?? null, yardsToEndzone: x.yardsToEndzone ?? null, down: x.down ?? null, distance: x.distance ?? null } : null);
    const rows = all.map(p => ({
        id: p.id, seq: Number(p.sequenceNumber), period: p.period?.number ?? null, clock: p.clock?.displayValue ?? null,
        type: p.type?.text ?? null, text: (p.text || '').trim(),
        start: spot(p.start), end: spot(p.end), yards: p.statYardage ?? null, yac: p.yardsAfterCatch ?? null,
        scoring: !!p.scoringPlay, turnover: !!p.isTurnover, penalty: !!p.isPenalty, score: [p.awayScore ?? null, p.homeScore ?? null],
        wallclock: p.wallclock ?? null, modified: p.modified ?? null,
        who: (p.participants || []).map(q => ({ role: q.type ?? null, id: q.athlete?.id ?? null, name: q.athlete?.displayName ?? null,
            jersey: q.athlete?.jersey ?? null, pos: q.athlete?.position?.abbreviation ?? null, team: q.athlete?.team?.abbreviation ?? null })),
    }));
    const once = new Map();
    for (const r of rows.splice(0)) { const had = once.get(r.id); if (!had) once.set(r.id, r); else if (!had.who.length && r.who.length) had.who = r.who; }
    rows.push(...once.values());
    let n = Math.min(last, rows.length), out;
    for (;;) {
        out = {
            event, state: st.type?.state ?? null, status: st.type?.name ?? null, detail: st.type?.detail ?? null, period: st.period ?? null, clock: st.displayClock ?? null,
            away: teams.away ?? null, home: teams.home ?? null, playsInFeed: rows.length, servedAt: new Date(nowMs).toISOString(), plays: rows.slice(rows.length - n),
        };
        if (n <= 1 || JSON.stringify(out).length <= LIVE_PLAYS_MAX_BYTES) break;
        n -= 1; // the oldest play goes first: the reply stays whole JSON and keeps the newest plays
    }
    return out;
}
