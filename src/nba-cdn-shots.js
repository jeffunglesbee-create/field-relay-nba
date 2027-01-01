// The compact shots shape built from cdn.nba.com's play-by-play (outbox/ADR-007-cdn-nba-com-play-by-play-mirror-2027-01-01.md).
// Pure: no fetch, no clock but the one passed in. Two callers: the runner mirror (scripts/nba-cdn-mirror.mjs), which builds the stored
// object and decides what a pass writes and removes, and GET /nba/cdn/shots (src/index.js), which lists the stored games and pages
// one out under the same byte budget as GET /nba/live/shots. The rows use that route's columns, so one page can draw either source.
import { LIVE_SHOTS_MAX_BYTES, LIVE_SHOTS_FIELDS } from './nba-live-shots.js';

export const CDN_SHOTS_SOURCE = 'cdn.nba.com';
export const CDN_SHOTS_PREFIX = 'nba/live/shots/';
export const cdnShotsKey = gameId => `${CDN_SHOTS_PREFIX}${gameId}.json`;
export const CDN_GAME_ID = /^[0-9]{10}$/;

const STATE = { 1: 'pre', 2: 'in', 3: 'post' };
const round1 = v => Math.round(v * 10) / 10;
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
// The CDN's clock is an ISO duration ("PT05M53.00S"). It is shown the way GET /nba/live/shots shows ESPN's: "5:53", and tenths under a minute ("45.3").
export function clockDisplay(c) {
    const m = /^PT(\d+)M(\d+(?:\.\d+)?)S$/.exec(String(c));
    if (!m) return null;
    const min = Number(m[1]), sec = Number(m[2]);
    return min > 0 ? `${min}:${String(Math.floor(sec)).padStart(2, '0')}` : sec.toFixed(1);
}
// `name` is the CDN's teamName ("Wizards"), the one text a reader can match to another source's team: the CDN's tricode is not ESPN's abbreviation.
const team = t => (t ? { id: t.teamId == null ? null : String(t.teamId), abbr: t.teamTricode ?? null, name: t.teamName ?? null, score: num(t.score) } : null);
const boardOf = g => ({
    state: STATE[g?.gameStatus] ?? null, detail: typeof g?.gameStatusText === 'string' ? g.gameStatusText.trim() : null,
    period: num(g?.period), clock: clockDisplay(g?.gameClock), away: team(g?.awayTeam), home: team(g?.homeTeam),
});

// pbp: the CDN's playbyplay_<gameId>.json. game: that game's entry in todaysScoreboard_00.json. Returns null when the play-by-play
// holds no action list, so the caller counts an unread file and writes nothing over what it had.
export function cdnShotsFrom(pbp, game, mirroredAtMs) {
    const actions = pbp?.game?.actions;
    if (!Array.isArray(actions) || !game?.gameId) return null;
    const homeId = game.homeTeam?.teamId, awayId = game.awayTeam?.teamId;
    const types = [], typeAt = new Map(), players = [], playerAt = new Map();
    const index = (list, at, key, value) => { if (!at.has(key)) { at.set(key, list.length); list.push(value); } return at.get(key); };
    // The position: xLegacy and yLegacy are tenths of a foot from the basket, x across the court and y out from it. GET /nba/live/shots puts the
    // basket at x 25, y 0, in feet. Measured 2027-01-01 (scripts/probe-nba-cdn-cadence.mjs) against ESPN's coordinate for the same attempts.
    const shots = actions.filter(a => a?.isFieldGoal === 1).map(a => {
        const text = [a.descriptor, a.subType].filter(s => typeof s === 'string' && s).join(' ');
        return [
            num(a.actionNumber), num(a.period), clockDisplay(a.clock),
            a.teamId == null ? null : a.teamId === homeId ? 1 : a.teamId === awayId ? 0 : null,
            num(a.xLegacy) === null ? null : round1(25 + a.xLegacy / 10), num(a.yLegacy) === null ? null : round1(a.yLegacy / 10),
            a.shotResult === 'Made' ? 1 : a.shotResult === 'Missed' ? 0 : null,
            a.actionType === '3pt' ? 3 : a.actionType === '2pt' ? 2 : null,
            text ? index(types, typeAt, text, text) : null,
            a.personId == null ? null : index(players, playerAt, a.personId, { id: String(a.personId), name: a.playerNameI ?? null }),
        ];
    });
    const newest = actions.length ? actions[actions.length - 1] : null;
    return {
        source: CDN_SHOTS_SOURCE, attribution: 'NBA.com', game: String(game.gameId), ...boardOf(game),
        mirroredAt: new Date(mirroredAtMs).toISOString(),
        latest: newest ? { period: num(newest.period), clock: clockDisplay(newest.clock), wallclock: newest.timeActual ?? null } : null,
        shotsInFeed: shots.length, types, players, fields: LIVE_SHOTS_FIELDS, shots,
    };
}

// One line per mirrored game, for the reply that lists them: the stored object without its shots.
export const cdnGameLine = stored => ({
    game: stored?.game ?? null, state: stored?.state ?? null, detail: stored?.detail ?? null, period: stored?.period ?? null, clock: stored?.clock ?? null,
    away: stored?.away ?? null, home: stored?.home ?? null, mirroredAt: stored?.mirroredAt ?? null, shotsInFeed: Array.isArray(stored?.shots) ? stored.shots.length : null,
});

// What one pass of the mirror does (ADR-007: games in play only, nothing kept as an archive). games: the CDN scoreboard's list.
// presentKeys: the keys now under the prefix. A game in play is mirrored; every other key under the prefix is removed, which covers a
// game that has ended, one from an earlier day, and anything else left there.
export function cdnPassPlan(games, presentKeys) {
    const mirror = games.filter(g => g?.gameStatus === 2 && CDN_GAME_ID.test(String(g.gameId)));
    const keep = new Set(mirror.map(g => cdnShotsKey(g.gameId)));
    return { mirror, remove: presentKeys.filter(k => k.startsWith(CDN_SHOTS_PREFIX) && !keep.has(k)) };
}
// Whether a run has a reason to go on: a game is in play, or one that has not started is due to before the run ends.
export function cdnKeepWatching(games, endMs) {
    return games.some(g => g?.gameStatus === 2 || (g?.gameStatus === 1 && Date.parse(g.gameTimeUTC) <= endMs));
}

// One page of a stored object. The newest shots are cut first and `more` says so, as in GET /nba/live/shots.
export function cdnShotsPage(stored, from, nowMs) {
    const rows = Array.isArray(stored?.shots) ? stored.shots : [];
    const start = Math.min(from, rows.length);
    let n = rows.length - start, out;
    for (;;) {
        out = { ...stored, servedAt: new Date(nowMs).toISOString(), shotsInFeed: rows.length, from: start, more: start + n < rows.length, shots: rows.slice(start, start + n) };
        if (n <= 1 || JSON.stringify(out).length <= LIVE_SHOTS_MAX_BYTES) break;
        n -= 1;
    }
    return out;
}
