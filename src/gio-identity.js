/**
 * gio-identity.js — which archive rows are the same game as an NHL slate game, and so which ESPN event id that game has.
 *
 * Why this exists. The NHL slate (handleV2Games, `cfg.nhleSource`) is built from api-web.nhle.com and carries the NHL's own game id (`nhleGameId`, 10 digits) and no ESPN
 * event id (0 of 33 games, probed 2026-12-15). Everything the GIO read from ESPN or from the archive was keyed on the ESPN id, so an NHL game got a slate-only object.
 * The archive holds the ESPN id for the same game: the 10:00 cron writes one row per ESPN scoreboard event, `NHL_<date>_e<espn id>`, with nickname team names, ESPN team ids
 * and a `start_time`. The row is the crosswalk; this module reads it at request time, by one rule, and fails closed.
 *
 * The rule, proven 2026-12-15 on a runner (field-laboratory run 49606644663, 33 of 33 games, 0 ambiguous, start time agreeing to the minute in 33 of 33, the id equal to
 * ESPN's own scoreboard join in 33 of 33, and a home/away-swapped control joining 0 of 5): the same archive date, and the slate's full team name ENDING with the row's
 * nickname, for BOTH teams. A game the rule matches to two rows, or to none, or to one whose start time disagrees, has no ESPN id here: the caller says so, it does not pick.
 * Abbreviations and the relay's resolveTeamKey are NOT used: NHLE and ESPN disagree on four abbreviations (LAK/LA, NJD/NJ, SJS/SJ, TBL/TB) and resolveTeamKey joined 0 of 23
 * NHL name pairs. src/identity-resolver.js and src/bsd-game-join.js are untouched.
 *
 * A second row can exist for the same game: the one GameDO writes (`nhl_<date>_e<NHL game id>`, full names, `espn_event_id` holding the NHL id). It is found by that id, never
 * by name, and it is only a context row when there is no ESPN twin.
 */

/** A diacritic-folded lowercase alphanumeric key: "Montréal Canadiens" and "Montreal Canadiens" are one key. */
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Minute-granular instant: "2026-12-16T00:00Z" and "2026-12-16T00:00:00Z" are the same minute. null when it does not parse. */
export function minuteOf(v) {
  const t = Date.parse(v ?? '');
  return Number.isNaN(t) ? null : Math.floor(t / 60000);
}

const NHL_ROW_COLUMNS = 'id, sport, league, date, home, away, home_score, away_score, venue, note, start_time, away_team_id, home_team_id, espn_event_id';

/** Every NHL row of the archive date, in ONE read. `sport` is 'NHL' on the cron's rows and 'nhl' on GameDO's, hence lower(). */
export async function loadNhlDateRows(db, date) {
  const r = await db.prepare(`SELECT ${NHL_ROW_COLUMNS} FROM regular_season_games WHERE date = ? AND lower(sport) = 'nhl'`).bind(String(date)).all();
  return Array.isArray(r?.results) ? r.results : [];
}

/**
 * The twins of one NHL slate game among `rows` (the date's NHL rows).
 *   espn: { status: 'resolved' | 'none' | 'ambiguous' | 'start_mismatch', eventId, row }
 *   nhle: { status: 'resolved' | 'none' | 'ambiguous', row }
 *   contextRow: the ESPN twin if there is one, else the GameDO row, else null
 */
export function resolveNhlTwins(game, date, rows) {
  const nhleId = String(game?.nhleGameId ?? '');
  const sameDay = (Array.isArray(rows) ? rows : []).filter(r => /^nhl$/i.test(String(r?.sport ?? '')) && r.date === date);
  const byId = nhleId ? sameDay.filter(r => String(r.espn_event_id ?? '') === nhleId) : [];
  const home = fold(game?.home?.name);
  const away = fold(game?.away?.name);
  const byName = home && away
    ? sameDay.filter(r => String(r.espn_event_id ?? '') !== nhleId && fold(r.home) && fold(r.away) && home.endsWith(fold(r.home)) && away.endsWith(fold(r.away)))
    : [];

  let espn;
  if (byName.length === 0) espn = { status: 'none', eventId: null, row: null };
  else if (byName.length > 1) espn = { status: 'ambiguous', eventId: null, row: null };
  else {
    const row = byName[0];
    const eventId = String(row.espn_event_id ?? '');
    const rowMinute = row.start_time ? minuteOf(row.start_time) : null;
    const slateMinute = minuteOf(game?.start);
    if (!/^\d+$/.test(eventId)) espn = { status: 'none', eventId: null, row: null };
    else if (rowMinute !== null && slateMinute !== null && rowMinute !== slateMinute) espn = { status: 'start_mismatch', eventId: null, row: null };
    else espn = { status: 'resolved', eventId, row };
  }

  const nhle = byId.length === 1 ? { status: 'resolved', row: byId[0] } : { status: byId.length === 0 ? 'none' : 'ambiguous', row: null };
  return { espn, nhle, contextRow: espn.row ?? nhle.row ?? null };
}

/**
 * attachNhlEspnIds: give each NHL slate game the ESPN event id of its archive twin, so the slate carries what every other sport's slate carries.
 *
 * `games` are the objects adaptNhle built for THIS request, so they are changed in place. A game gets `espnEventId` (a string of digits, as every other sport's slate serves it) only when
 * resolveNhlTwins says `resolved`: the same date, the slate's full name ending with the archive row's nickname for both clubs, and the start minute agreeing. Every other outcome (`none`,
 * `ambiguous`, `start_mismatch`) leaves the key ABSENT, not null and not '' (docs/CC-CMD-2026-11-22-nhl-feed-espn-event-id.md: a game that cannot be matched carries no `espnEventId`). The NHL's own
 * game id is never served as an ESPN id: the GameDO row holds it in `espn_event_id`, and resolveNhlTwins never lets that row be an ESPN twin.
 *
 * Returns { matched, byStatus } where byStatus counts each outcome, so a caller can say why a game has no id.
 */
export function attachNhlEspnIds(games, date, rows) {
  const byStatus = {};
  let matched = 0;
  for (const g of games) {
    const twins = resolveNhlTwins(g, date, rows);
    byStatus[twins.espn.status] = (byStatus[twins.espn.status] ?? 0) + 1;
    if (twins.espn.status === 'resolved') {
      g.espnEventId = twins.espn.eventId;
      matched++;
    }
  }
  return { matched, byStatus };
}

/**
 * lookupNhlEspnIds: attachNhlEspnIds with the one archive read it needs, and an account of what happened, which the slate serves as `espnIdLookup`.
 *   status: 'ok' (the date's rows were read; `matched` of `of` games got an id, `byStatus` says why the others did not)
 *           'no_games' (nothing to look up; no read was made)
 *           'no_archive_binding' (this Worker has no ARCHIVE_DB; no game has an id)
 *           'archive_unavailable' (the read threw; no game has an id, and the slate is served all the same: an archive failure never breaks the primary function)
 * It never throws and makes at most one read.
 */
export async function lookupNhlEspnIds(db, games, date) {
  const of = games.length;
  const out = status => ({ source: 'archive_twin', status, matched: 0, of });
  if (of === 0) return out('no_games');
  if (!db) return out('no_archive_binding');
  let rows;
  try {
    rows = await loadNhlDateRows(db, date);
  } catch (e) {
    console.error(`[NHL-ESPN-ID] archive read failed for ${date}: ${e?.message ?? e}`);
    return out('archive_unavailable');
  }
  const { matched, byStatus } = attachNhlEspnIds(games, date, rows);
  return { source: 'archive_twin', status: 'ok', matched, of, byStatus };
}
