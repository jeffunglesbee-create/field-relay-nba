// The pure rules of the stored player rows. Player plan step 3 (field-laboratory docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md, "Store this season";
// owner, 2027-01-01: "Read. Start step 3."). ONE source for the Worker (src/bsd-player-lane.js, the hourly lane) and for the runner
// (scripts/backfill-bsd-player-files.mjs, the fill). They live under src/ so that a change to a rule redeploys the Worker (the convention of src/bsd-lineups.js).
// No network, no clock, no store here: every function is handed what it judges. Checked by scripts/check-player-rows.mjs, and broken on purpose there (Rule 90).
//
// WHAT IS KEPT, AND WHERE
//   The provider's own answers, byte for byte, in R2 under PLAYER_PREFIX: bsd-players/<competition>/<event id>/event.json (the event: its two team ids, its season
//   id, its status, whether it has expected goals) and .../player-stats.json (every player's row, the "full answer" of the plan, so a measure added later needs no
//   new request). That prefix is outside bsd/ on purpose: GET /bsd/r2/read serves any key under bsd/ to anyone, and the plan shows the step 2 measures, not the
//   provider's whole row. It also leaves every reader of the bsd/ listing as it was.
//   The step 2 measures, and nothing else, in D1 (ARCHIVE_DB): bsd_player_match, one row for each player of each match; bsd_player_match_status, one row for
//   each match read (rows written, or refused and why); bsd_player_season and bsd_position_season, the league and position figures worked out when a match's
//   rows are written, so a player page never adds a league up on a request.
//
// WHICH MATCHES
//   A match is one bsd/<competition>/<id>/incidents.json key, in the eleven competitions of COMPETITIONS (the ones step 1 read; wc26 is outside and is counted as
//   outside). It is asked for its two files when it has not both, its incidents.json was last written at least SETTLE_MS ago, it has not been refused MAX_TRIES
//   times, and (in the Worker) its incidents.json carries the finishing pass's `final` mark. The runner cannot see that mark (GET /bsd/r2/list sends no metadata),
//   so there the provider's own `status === 'finished'` decides alone. Rows are written only for a match that has both: the mark and that status.
//
// THE DEFINITION IS NOT HERE. What each measure is, is the laboratory's scripts/player-measures.mjs, which this repository carries byte for byte at the same
// path (step 2); what counts as a shot is src/shot-figures.js. src/player-measures.js is the Worker's copy of that file, byte for byte again: it is under src/
// because a change under src/ redeploys the Worker, and because the check harnesses of this repository copy src/ alone. The check fails when the two copies
// differ, and when DEFINITION_MARK is not the first twelve hex digits of their sha256. Every row carries ROWS_MARK, and a row with another mark is written again.

import { measuresOfMatch, VALUE_NAMES, POSITIONS } from './player-measures.js';
import { countsAsShot, isOnTarget } from './shot-figures.js';
import { SETTLE_MS, MAX_TRIES, MIN_STARTERS } from './bsd-lineups.js';

export const DEFINITION_MARK = '48a4eb3a23d4';
/** Raised by hand when rowOf, the shot rules or the season arithmetic change what a stored row holds (the check pins the shot rules and says so). */
export const ROW_REVISION = 1;
export const ROWS_MARK = `${DEFINITION_MARK}/r${ROW_REVISION}`;

/** The relay's folder name under bsd/ and the provider's league id. The eleven competitions step 1 read (outbox/bsd-player-numbers-20261231T224927Z.json). */
export const COMPETITIONS = Object.freeze({ epl: 1, mls: 18, ucl: 7, europa: 8, conference: 83, eflchamp: 12, eflcup: 40, laliga: 3, seriea: 4, bundesliga: 5, ligue1: 6 });
/**
 * The provider's season ids for 2025-26, one a competition, from the same record. Owner, 2026-12-31: "store last season's start as unknown" (its team sheets
 * carry no player ids). The ids are not in time order (conference: 1606 is this season, 1607 the last), so a season is told by this list and by nothing else.
 */
export const LAST_SEASON_IDS = Object.freeze([337, 159, 268, 280, 1607, 243, 1093, 294, 358, 228, 317]);

export const PLAYER_PREFIX = 'bsd-players/';
export const LEDGER_KEY = 'ledgers/bsd-player-files.json';
export const RUN_KEY = 'ledgers/bsd-player-lane-run.json';
export const FILES_PER_RUN = 10;                 // matches an hourly pass asks about: 240 a day against a busiest day of 29 arrivals (the figure beside LANE_PER_RUN in bsd-finalize.js). The finishing pass took 10 a run as well until 2027-01-01 and takes up to 100 since; a backlog of matches without files is the fill's work, not this pass's
export const ROWS_PER_RUN = 1000;                // matches an hourly pass writes rows for, this season's first and then a past season's (no provider request; five reads and one database batch each). 200 until step 4: the passes of 2027-01-01 17:30 and 18:30 wrote 200 in 138 s and in 54 s
export const ROWS_RUN_MS = 8 * 60 * 1000;        // the rows half takes no new match once the lane has run this long: the cron's 15 minutes are shared with the finishing pass, which stops taking matches at 10
export const RETRY_MS = 6 * 60 * 60 * 1000;      // a match the provider did not answer for, or refused, is not asked again for six hours
export const TRANSIENT_STREAK = 3;               // the provider is not answering: the pass ends and records nothing about these matches
export const FINALIZE_MAX_TRIES = 8;             // src/bsd-finalize.js MAX_TRIES (not exported there; the check reads that file and fails when the two differ)
/** Owner's decision 3: a player is compared with players of the same position and league with "450 minutes or more (five full matches)". */
export const MIN_MINUTES = 450;

const MATCH_KEY = /^bsd\/([a-z0-9]+)\/([0-9]+)\/(incidents|stats|lineups)\.json$/;
const PLAYER_KEY = /^bsd-players\/([a-z0-9]+)\/([0-9]+)\/(event|player-stats)\.json$/;
export const eventKey = (prefix, id) => `${PLAYER_PREFIX}${prefix}/${id}/event.json`;
export const playerStatsKey = (prefix, id) => `${PLAYER_PREFIX}${prefix}/${id}/player-stats.json`;
export const matchFileKey = (prefix, id, name) => `bsd/${prefix}/${id}/${name}.json`;
/** The five files a match's rows are made from, in the order inputsMark writes them. */
export const INPUT_FILES = Object.freeze(['event', 'playerStats', 'stats', 'lineups', 'incidents']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const idNumber = (v) => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null; };

/**
 * The matches of the eleven competitions, from the two listings. Each is { key: '<competition>/<id>', prefix, id, files: { <name>: etag }, final, finalizeTries,
 * uploaded }: `files` has a name only when that file is stored; `final`, `finalizeTries` and `uploaded` are those of incidents.json.
 * @param {{key:string, uploaded:string|number|Date, etag?:string, final?:boolean, tries?:number}[]} storeListing every key under bsd/
 * @param {{key:string, etag?:string}[]} playerListing every key under bsd-players/
 */
export function matchesFrom(storeListing, playerListing) {
  const matches = new Map();
  let outside = 0, orphans = 0;
  for (const o of storeListing) {
    const k = MATCH_KEY.exec(String(o?.key ?? ''));
    if (!k) continue;
    const [, prefix, id, name] = k;
    if (!Object.hasOwn(COMPETITIONS, prefix)) { if (name === 'incidents') outside++; continue; }
    const key = `${prefix}/${id}`;
    if (!matches.has(key)) matches.set(key, { key, prefix, id, files: {}, final: false, finalizeTries: 0, uploaded: NaN });
    const m = matches.get(key);
    m.files[name] = String(o.etag ?? '');
    if (name === 'incidents') {
      m.final = o.final === true;
      m.finalizeTries = Number.isInteger(o.tries) && o.tries > 0 ? o.tries : 0;
      m.uploaded = new Date(o.uploaded).getTime();
    }
  }
  for (const [key, m] of matches) if (!Object.hasOwn(m.files, 'incidents')) matches.delete(key);
  for (const o of playerListing) {
    const k = PLAYER_KEY.exec(String(o?.key ?? ''));
    if (!k) continue;
    const m = matches.get(`${k[1]}/${k[2]}`);
    if (!m) { orphans++; continue; }
    m.files[k[3] === 'event' ? 'event' : 'playerStats'] = String(o.etag ?? '');
  }
  return { matches, outside, orphans };
}

/** A match has its two files. */
export const isFiled = (m) => Object.hasOwn(m.files, 'event') && Object.hasOwn(m.files, 'playerStats');

const oldestFirst = (a, b) => a.uploaded - b.uploaded || (a.key < b.key ? -1 : 1);

/**
 * The matches to ask the provider about, oldest first, and where every other match went. The counts partition the matches: each is in exactly one of filed,
 * givenUp (tries >= maxTries), notFinal, tooFresh, todo.
 */
export function filesTodo(matches, { now, ledger = {}, needFinal = true, settleMs = SETTLE_MS, maxTries = MAX_TRIES }) {
  const counts = { matches: 0, filed: 0, givenUp: 0, notFinal: 0, tooFresh: 0, todo: 0 };
  const todo = [];
  for (const m of matches.values()) {
    counts.matches++;
    if (isFiled(m)) { counts.filed++; continue; }
    const e = ledger[m.key];
    if (e && e.tries >= maxTries) { counts.givenUp++; continue; }
    if (needFinal && !m.final) { counts.notFinal++; continue; }
    if (!Number.isFinite(m.uploaded) || now - m.uploaded < settleMs) { counts.tooFresh++; continue; }
    counts.todo++;
    todo.push(m);
  }
  todo.sort(oldestFirst);
  return { todo, counts };
}

/**
 * Whether the provider's event answer is one to keep: about the asked event, in the folder's competition, finished, kicked off at least SETTLE_MS ago (the
 * finished-match rule of step 1's probe), naming two teams and a season. ok:false carries the reason, which the ledger records.
 */
export function acceptEvent(body, id, prefix, now) {
  if (!isObject(body)) return { ok: false, reason: 'not_json_object' };
  if (String(body.id) !== String(id)) return { ok: false, reason: 'event_mismatch' };
  if (idNumber(body.league_id) !== COMPETITIONS[prefix]) return { ok: false, reason: `league_mismatch:${body.league_id === undefined || body.league_id === null || body.league_id === '' ? 'league-absent' : body.league_id}` };
  if (body.status !== 'finished') return { ok: false, reason: `not_finished:${typeof body.status === 'string' && body.status !== '' ? body.status : 'status-absent'}` };
  const kickoff = typeof body.event_date === 'string' ? Date.parse(body.event_date) : NaN;
  if (!Number.isFinite(kickoff)) return { ok: false, reason: 'kickoff_absent' };
  if (kickoff > now - SETTLE_MS) return { ok: false, reason: 'not_settled' };
  const home = idNumber(body.home_team_id), away = idNumber(body.away_team_id);
  if (home === null || away === null || home === away) return { ok: false, reason: 'teams_absent' };
  if (!Number.isInteger(idNumber(body.season_id))) return { ok: false, reason: 'season_absent' };
  return { ok: true };
}

/**
 * Whether the provider's player answer is one to keep: about the asked event, and with at least MIN_STARTERS rows for each of the event's two teams. A finished
 * match has eleven starters a side, so fewer rows is a partial answer, and a store of facts about players does not keep a partial answer as if it were whole
 * (the rule of src/bsd-lineups.js acceptLineups). An open event answers 200 with no rows: `rows_empty`.
 */
export function acceptPlayerStats(body, id, event) {
  if (!isObject(body)) return { ok: false, reason: 'not_json_object' };
  if (String(body.event_id) !== String(id)) return { ok: false, reason: 'event_mismatch' };
  const rows = body.player_stats;
  if (!Array.isArray(rows)) return { ok: false, reason: 'rows_absent' };
  if (rows.length === 0) return { ok: false, reason: 'rows_empty' };
  if (!rows.every(isObject)) return { ok: false, reason: 'rows_malformed' };
  const sides = {};
  for (const side of ['home', 'away']) {
    const team = idNumber(event?.[`${side}_team_id`]);
    const n = rows.filter((r) => team !== null && idNumber(r.team_id) === team).length;
    if (n < MIN_STARTERS) return { ok: false, reason: `thin:${side}:${n}` };
    sides[side] = n;
  }
  return { ok: true, rows: rows.length, ...sides };
}

/** The definition's name for each value, and the column it is stored in. The check requires the keys to be the definition's VALUE_NAMES, in order. */
export const VALUE_COLS = Object.freeze({
  minutes: 'minutes', start: 'start', position: 'position', shot: 'shot', onTarget: 'on_target', xg: 'xg', goal: 'goal', assist: 'assist', pass: 'pass',
  tackle: 'tackle', interception: 'interception', duelWon: 'duel_won', duelLost: 'duel_lost', yellow: 'yellow', red: 'red',
});
/** The twelve measures that are amounts a player adds up over a season (minutes, start and position are not). */
export const COUNT_COLS = Object.freeze(['shot', 'on_target', 'xg', 'goal', 'assist', 'pass', 'tackle', 'interception', 'duel_won', 'duel_lost', 'yellow', 'red']);
const MATCH_COLS = ['event_id', 'player_id', 'competition', 'season_id', 'event_date', 'team_id', 'side', ...Object.values(VALUE_COLS), 'unknown', 'definition', 'written_at'];

/**
 * One match's rows, from its five stored files. `final` is the finishing pass's mark on the stored incidents.json; the event's own status is judged here, so a
 * match is read only when both say it is over. ok:false is a match the table will not hold rows for, with the reason; it is recorded, never dropped.
 * A value the definition calls unknown is stored as NULL, with its reason in `unknown` (a JSON object, column -> reason): unrecorded is never 0.
 */
export function rowsOfMatch({ prefix, id, final, event, playerStats, stats, lineups, incidents }, at) {
  const eventId = idNumber(id);
  const match = { event_id: eventId, competition: prefix, season_id: null, event_date: null, home_team_id: null, away_team_id: null };
  const accepted = acceptEvent(event, id, prefix, Date.parse(at));
  if (!accepted.ok) return { ok: false, reason: `the stored event is not one to read: ${accepted.reason}`, match };
  Object.assign(match, { season_id: idNumber(event.season_id), event_date: event.event_date, home_team_id: idNumber(event.home_team_id), away_team_id: idNumber(event.away_team_id) });
  const read = measuresOfMatch({
    final: final === true,
    homeTeamId: event.home_team_id, awayTeamId: event.away_team_id, hasXg: event.has_xg,
    startUnknownByRuling: LAST_SEASON_IDS.includes(match.season_id),
    playerStats, stats, lineups: lineups ?? null, incidents,
  }, { countsAsShot, isOnTarget });
  if (!read.ok) return { ok: false, reason: read.reason, match };
  if (read.players.length === 0) return { ok: false, reason: 'no player row carries an id', match };
  const rows = read.players.map((p) => {
    const row = { event_id: eventId, player_id: p.playerId, competition: prefix, season_id: match.season_id, event_date: match.event_date, team_id: p.teamId, side: p.side };
    const unknown = {};
    for (const name of VALUE_NAMES) {
      const col = VALUE_COLS[name];
      const cell = p[name];
      if (cell.unknown !== null) { row[col] = null; unknown[col] = cell.unknown; }
      else row[col] = typeof cell.value === 'boolean' ? (cell.value ? 1 : 0) : cell.value;
    }
    row.unknown = Object.keys(unknown).length > 0 ? JSON.stringify(unknown) : null;
    row.definition = ROWS_MARK;
    row.written_at = at;
    return row;
  });
  return { ok: true, match, rows, notes: read.notes };
}

/** What a match's rows were made from: the etag of each of the five files, `-` for one that is not stored. A stored row with another mark is written again. */
export const inputsMark = (files) => INPUT_FILES.map((n) => `${n}=${Object.hasOwn(files, n) ? files[n] : '-'}`).join(' ');

/**
 * The matches to write rows for, oldest first. A match needs the finishing pass's mark and its two files; it is current when its status row carries this
 * build's ROWS_MARK and the etags of the files it has now. The counts partition the matches.
 * @param {Map<string, {definition:string, inputs:string}>} status the status rows, by '<competition>/<event id>'
 */
export function rowsTodo(matches, status) {
  const counts = { matches: 0, notFinal: 0, notFiled: 0, current: 0, todo: 0 };
  const todo = [];
  for (const m of matches.values()) {
    counts.matches++;
    if (!m.final) { counts.notFinal++; continue; }
    if (!isFiled(m)) { counts.notFiled++; continue; }
    if (isCurrent(status.get(m.key), m)) { counts.current++; continue; }
    counts.todo++;
    todo.push(m);
  }
  todo.sort(oldestFirst);
  return { todo, counts };
}
const isCurrent = (s, m) => Boolean(s) && s.definition === ROWS_MARK && s.inputs === inputsMark(m.files);

// ── The tables ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Every runtime CREATE TABLE in this repository is on ARCHIVE_DB and is run lazily (src/figure-window.js, src/final-recap-check.js); there is no migrations
// directory. Each table can be rebuilt from the stored files: the files are the backup, the tables are what a route reads (the plan, step 6).

const seasonCols = COUNT_COLS.flatMap((c) => [`${c}_sum`, `${c}_matches`, `${c}_p90_sum`, `${c}_p90_minutes`]);
const real = (c) => (c.startsWith('xg_') && (c.endsWith('_sum')) ? 'REAL' : 'INTEGER');

export const TABLES = Object.freeze([
  `CREATE TABLE IF NOT EXISTS bsd_player_match (
    event_id INTEGER NOT NULL, player_id INTEGER NOT NULL, competition TEXT NOT NULL, season_id INTEGER NOT NULL, event_date TEXT NOT NULL,
    team_id INTEGER, side TEXT,
    minutes INTEGER, start INTEGER, position TEXT, shot INTEGER, on_target INTEGER, xg REAL, goal INTEGER, assist INTEGER, pass INTEGER, tackle INTEGER,
    interception INTEGER, duel_won INTEGER, duel_lost INTEGER, yellow INTEGER, red INTEGER,
    unknown TEXT, definition TEXT NOT NULL, written_at TEXT NOT NULL,
    PRIMARY KEY (event_id, player_id))`,
  `CREATE INDEX IF NOT EXISTS idx_bsd_player_match_player ON bsd_player_match (player_id, event_date)`,
  `CREATE INDEX IF NOT EXISTS idx_bsd_player_match_season ON bsd_player_match (competition, season_id, player_id)`,
  `CREATE TABLE IF NOT EXISTS bsd_player_match_status (
    competition TEXT NOT NULL, event_id INTEGER NOT NULL, season_id INTEGER, event_date TEXT, home_team_id INTEGER, away_team_id INTEGER,
    outcome TEXT NOT NULL, reason TEXT, player_rows INTEGER NOT NULL, notes TEXT, inputs TEXT NOT NULL, definition TEXT NOT NULL, written_at TEXT NOT NULL,
    PRIMARY KEY (competition, event_id))`,
  `CREATE TABLE IF NOT EXISTS bsd_player_season (
    competition TEXT NOT NULL, season_id INTEGER NOT NULL, player_id INTEGER NOT NULL,
    matches INTEGER NOT NULL, minutes INTEGER, minutes_matches INTEGER NOT NULL, starts INTEGER, start_matches INTEGER NOT NULL,
    minutes_g INTEGER NOT NULL, minutes_d INTEGER NOT NULL, minutes_m INTEGER NOT NULL, minutes_f INTEGER NOT NULL,
    ${seasonCols.map((c) => `${c} ${real(c)}${c.endsWith('_matches') || c.endsWith('_p90_minutes') ? ' NOT NULL' : ''}`).join(', ')},
    last_event_date TEXT, computed_at TEXT NOT NULL,
    PRIMARY KEY (competition, season_id, player_id))`,
  `CREATE TABLE IF NOT EXISTS bsd_position_season (
    competition TEXT NOT NULL, season_id INTEGER NOT NULL, position TEXT NOT NULL,
    players INTEGER NOT NULL, figures TEXT NOT NULL, league TEXT NOT NULL, computed_at TEXT NOT NULL,
    PRIMARY KEY (competition, season_id, position))`,
]);

const MATCH_INSERT = `INSERT INTO bsd_player_match (${MATCH_COLS.join(', ')}) VALUES (${MATCH_COLS.map(() => '?').join(', ')})`;
const STATUS_COLS = ['competition', 'event_id', 'season_id', 'event_date', 'home_team_id', 'away_team_id', 'outcome', 'reason', 'player_rows', 'notes', 'inputs', 'definition', 'written_at'];
const STATUS_REPLACE = `INSERT OR REPLACE INTO bsd_player_match_status (${STATUS_COLS.join(', ')}) VALUES (${STATUS_COLS.map(() => '?').join(', ')})`;

/**
 * One match's write, as statements for ONE batch (D1 runs a batch as a transaction): the match's earlier rows go, its rows are written, its status row is
 * replaced. A refused match leaves no rows and one status row that says why. The delete names the competition, so a stray folder with another competition's
 * event id cannot remove that event's rows.
 * @param {ReturnType<typeof rowsOfMatch>} read
 * @returns {{sql:string, params:unknown[]}[]}
 */
export function matchStatements(read, inputs, at) {
  const m = read.match;
  const out = [{ sql: 'DELETE FROM bsd_player_match WHERE event_id = ? AND competition = ?', params: [m.event_id, m.competition] }];
  if (read.ok) for (const row of read.rows) out.push({ sql: MATCH_INSERT, params: MATCH_COLS.map((c) => row[c] ?? null) });
  out.push({
    sql: STATUS_REPLACE,
    params: [m.competition, m.event_id, m.season_id, m.event_date, m.home_team_id, m.away_team_id, read.ok ? 'rows' : 'refused', read.ok ? null : read.reason,
      read.ok ? read.rows.length : 0, read.ok ? JSON.stringify(read.notes) : null, inputs, ROWS_MARK, at],
  });
  return out;
}

/**
 * A competition's season, added up from its match rows: one row a player. SUM over no known value is NULL, so a measure never recorded for a player stays
 * unknown and is not 0. For a rate per 90 minutes the amount and the minutes must come from the same matches: `<c>_p90_sum` adds the measure over the matches
 * whose minutes are known, `<c>_p90_minutes` adds the minutes over the matches where the measure is known.
 */
export function seasonStatements(competition, seasonId, at) {
  const select = [
    'competition', 'season_id', 'player_id', 'COUNT(*)', 'SUM(minutes)', 'COUNT(minutes)', 'SUM(start)', 'COUNT(start)',
    ...POSITIONS.map((p) => `COALESCE(SUM(CASE WHEN position = '${p}' THEN minutes END), 0)`),
    ...COUNT_COLS.flatMap((c) => [`SUM(${c})`, `COUNT(${c})`, `SUM(CASE WHEN minutes IS NOT NULL THEN ${c} END)`, `COALESCE(SUM(CASE WHEN ${c} IS NOT NULL THEN minutes END), 0)`]),
    'MAX(event_date)', '?',
  ];
  const cols = ['competition', 'season_id', 'player_id', 'matches', 'minutes', 'minutes_matches', 'starts', 'start_matches',
    ...POSITIONS.map((p) => `minutes_${p.toLowerCase()}`), ...seasonCols, 'last_event_date', 'computed_at'];
  return [
    { sql: 'DELETE FROM bsd_player_season WHERE competition = ? AND season_id = ?', params: [competition, seasonId] },
    {
      sql: `INSERT INTO bsd_player_season (${cols.join(', ')}) SELECT ${select.join(', ')} FROM bsd_player_match WHERE competition = ? AND season_id = ? GROUP BY player_id`,
      params: [at, competition, seasonId],
    },
  ];
}

const round3 = (x) => Math.round(x * 1000) / 1000;

/**
 * The league and position figures of one competition's season, from its bsd_player_season rows. A player is in the group of the position he played most
 * minutes in (the plan, step 5), when he has MIN_MINUTES or more. Equal minutes in two positions name no position: he is left out and counted, never guessed.
 * Each measure stands alone: its list holds the rate per 90 minutes of every player of the group with MIN_MINUTES or more in matches where that measure is
 * recorded, smallest first, so "compared with how many" is the list's length.
 */
export function positionFigures(seasonRows, minMinutes = MIN_MINUTES) {
  const league = { players: seasonRows.length, grouped: 0, belowMinutes: 0, tiedPosition: 0, noPosition: 0, minMinutes };
  const groups = Object.fromEntries(POSITIONS.map((p) => [p, []]));
  for (const r of seasonRows) {
    if (!(Number(r.minutes) >= minMinutes)) { league.belowMinutes++; continue; }
    const by = POSITIONS.map((p) => [p, Number(r[`minutes_${p.toLowerCase()}`]) || 0]);
    const most = Math.max(...by.map((x) => x[1]));
    if (!(most > 0)) { league.noPosition++; continue; }
    const at = by.filter((x) => x[1] === most);
    if (at.length > 1) { league.tiedPosition++; continue; }
    groups[at[0][0]].push(r);
    league.grouped++;
  }
  return POSITIONS.map((position) => ({
    position,
    players: groups[position].length,
    figures: Object.fromEntries(COUNT_COLS.map((c) => [c, groups[position]
      .filter((r) => Number(r[`${c}_p90_minutes`]) >= minMinutes && r[`${c}_p90_sum`] !== null && r[`${c}_p90_sum`] !== undefined)
      .map((r) => round3((Number(r[`${c}_p90_sum`]) / Number(r[`${c}_p90_minutes`])) * 90))
      .sort((a, b) => a - b)])),
    league,
  }));
}

/** The position rows of one competition's season, replaced whole. Four rows are always written, so a season with nobody in a group still says when it was worked out. */
export function positionStatements(competition, seasonId, figures, at) {
  return [
    { sql: 'DELETE FROM bsd_position_season WHERE competition = ? AND season_id = ?', params: [competition, seasonId] },
    ...figures.map((f) => ({
      sql: 'INSERT INTO bsd_position_season (competition, season_id, position, players, figures, league, computed_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [competition, seasonId, f.position, f.players, JSON.stringify(f.figures), JSON.stringify(f.league), at],
    })),
  ];
}

/** The seasons whose figures are older than a match written into them (or were never worked out). `rows` is the answer of STALE_SEASONS_SQL. */
export const STALE_SEASONS_SQL = `SELECT s.competition AS competition, s.season_id AS season_id, MAX(s.written_at) AS last_written,
    (SELECT MIN(p.computed_at) FROM bsd_position_season p WHERE p.competition = s.competition AND p.season_id = s.season_id) AS computed
  FROM bsd_player_match_status s WHERE s.season_id IS NOT NULL GROUP BY s.competition, s.season_id`;
export const staleSeasons = (rows) => rows.filter((r) => r.computed === null || r.computed === undefined || r.computed < r.last_written)
  .map((r) => ({ competition: r.competition, seasonId: r.season_id }));

/**
 * Where every stored match of the eleven competitions stands, and the ones with no rows, each with its state and reason. The states partition the matches:
 *   rows               the table holds its rows (`stale` counts the ones made from other files or another definition; they are written again)
 *   refused            the files were read and the match is not one the table holds rows for (the reason is the status row's)
 *   waiting-rows       finished and filed; the next pass writes it
 *   given-up           the provider refused its files MAX_TRIES times (the reason is the ledger's)
 *   waiting-files      finished; the provider has not been asked yet, or is asked again after RETRY_MS
 *   no-full-time       the finishing pass asked FINALIZE_MAX_TRIES times and the provider never sent a full-time copy
 *   waiting-full-time  the finishing pass has not stored a full-time copy yet
 */
export function laneReport(matches, ledger, status) {
  const zero = () => ({ stored: 0, final: 0, filed: 0, rows: 0, stale: 0, refused: 0, waitingRows: 0, givenUp: 0, waitingFiles: 0, noFullTime: 0, waitingFullTime: 0 });
  const competitions = Object.fromEntries(Object.keys(COMPETITIONS).map((c) => [c, zero()]));
  const withoutRows = [];
  const put = (m, state, field, reason) => {
    competitions[m.prefix][field]++;
    withoutRows.push({ competition: m.prefix, id: m.id, state, reason: reason ?? null, stored: Number.isFinite(m.uploaded) ? new Date(m.uploaded).toISOString() : null });
  };
  for (const m of matches.values()) {
    const c = competitions[m.prefix];
    c.stored++;
    if (m.final) c.final++;
    if (isFiled(m)) c.filed++;
    const s = status.get(m.key);
    const e = ledger[m.key];
    if (s && s.outcome === 'rows') {
      // the table holds its rows, whatever has happened to its files since: a later capture that took the mark off is written again once the mark is back
      c.rows++;
      if (!m.final || !isCurrent(s, m)) c.stale++;
    } else if (!m.final) {
      if (m.finalizeTries >= FINALIZE_MAX_TRIES) put(m, 'no-full-time', 'noFullTime', `the finishing pass asked ${FINALIZE_MAX_TRIES} times and got no full-time copy`);
      else put(m, 'waiting-full-time', 'waitingFullTime');
    } else if (s && s.outcome === 'refused' && isCurrent(s, m)) put(m, 'refused', 'refused', s.reason);
    else if (isFiled(m)) put(m, 'waiting-rows', 'waitingRows');
    else if (e && e.tries >= MAX_TRIES) put(m, 'given-up', 'givenUp', e.reason);
    else put(m, 'waiting-files', 'waitingFiles', e ? e.reason : null);
  }
  withoutRows.sort((a, b) => (a.competition < b.competition ? -1 : a.competition > b.competition ? 1 : Number(a.id) - Number(b.id)));
  return { competitions, withoutRows };
}
