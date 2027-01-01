// The player lane. Player plan step 3 (field-laboratory docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "The finishing pass also keeps each player's
// numbers, with a new table holding one row per player per match." The rules (which matches, what is accepted, what a row holds, the tables) are
// src/player-rows.js; this file is the reading and the writing.
//
// Two passes, run one after the other by playerLane from the `30 * * * *` cron, beside finalizeBsdCaptures and captureLineups and sharing nothing with them:
//   capturePlayerFiles  asks the provider for the event and the player rows of up to FILES_PER_RUN finished matches that have not both files, and stores each
//                       accepted answer byte for byte. The runner (scripts/backfill-bsd-player-files.mjs) runs this same function for the backlog, with its own
//                       way of reading the store and writing to it.
//   writePlayerRows     turns the stored files of up to ROWS_PER_RUN finished, filed matches into table rows. It asks the provider nothing, and it is the ONLY
//                       writer of the four tables.
// Each pass has its own try/catch, so a failure in one does not reach the other (CLAUDE.md core principle 5: an archive write never breaks a primary function;
// here it never breaks the other archive write either), and playerLane itself is caught at its call in src/index.js.
//
// Stops, as the lineups lane: a 401, 402, 403 or 429 ends the files pass and asks nothing more; an answer that is not an answer (a 5xx, a timeout) is not a
// try, it only holds the match back six hours, and TRANSIENT_STREAK of them in a row end the pass; a refused answer is a try, and MAX_TRIES of them leave the
// match alone with its reason on record. The tries are kept in LEDGER_KEY and the last run in RUN_KEY, both outside bsd/ and outside bsd-players/.
//
// A PAST SEASON (player plan step 4, src/player-past.js). Its matches are folders of four files under bsd-players/past/, stored whole by a runner
// (scripts/backfill-bsd-past-season.mjs); this lane never asks the provider about one. After this season's rows, writePlayerRows runs a second time over the
// past matches with what is left of the pass's count and time, and a record of where they stand is left at PAST_RUN_KEY. That second run has its own
// try/catch: nothing in it reaches this season's files, rows or record.

import { classifyStatus, addTry } from './bsd-lineups.js';
import {
  ROWS_MARK, PLAYER_PREFIX, LEDGER_KEY, RUN_KEY, FILES_PER_RUN, ROWS_PER_RUN, ROWS_RUN_MS, RETRY_MS, TRANSIENT_STREAK, TABLES, STALE_SEASONS_SQL, INPUT_FILES,
  matchesFrom, filesTodo, acceptEvent, acceptPlayerStats, eventKey, playerStatsKey, matchFileKey, rowsOfMatch, inputsMark, rowsTodo, matchStatements,
  seasonStatements, positionFigures, positionStatements, staleSeasons, laneReport,
} from './player-rows.js';
import { PAST_RUN_KEY, PAST_FILL_KEY, pastMatchesFrom, pastInputKeys, rowsOfPastMatch, pastReport } from './player-past.js';

const BASE = 'https://sports.bzzoiro.com';
const json = { contentType: 'application/json' };

/** One question to the provider, read as bytes. `kind` is classifyStatus's word; a network error or a timeout is the provider not answering. */
async function ask(io, id, what) {
  let r = null;
  try { r = await io.fetch(id, what); } catch { r = null; }
  const kind = r ? classifyStatus(r.status) : 'transient';
  if (kind !== 'ok') return { kind, status: r ? r.status : 0 };
  let body;
  try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(r.buf)); } catch { body = undefined; }
  return { kind, status: 200, buf: r.buf, body };
}

/**
 * Ask the provider for the event and the player rows of the matches that have not both files, oldest first, and store each pair of accepted answers verbatim.
 * A match costs two requests, so a run never starts a match it has not two requests left for.
 * @param {{ matches: Map<string, object>, io: { fetch: Function, put: Function, readLedger: Function, writeLedger: Function }, now?: number, perRun?: number,
 *   maxCalls?: number, needFinal?: boolean, retryMs?: number, refusedStreak?: number }} opts  `io.fetch(id, 'event' | 'player-stats')` answers { status, buf };
 *   `io.put(key, buf, type, at)` answers the stored object's etag or nothing; `io.readLedger()` answers the tries, {} when there are none, null when the ledger
 *   is there and unreadable. `refusedStreak` ends a run after that many refused matches in a row with none accepted between them (the route, the token or the
 *   format may have moved), and none of that run of refusals is counted as a try (`uncounted` says how many): the runner sets it, because it asks thousands
 *   in one run; the hourly pass asks ten.
 * `ended` says why the pass stopped before its list ran out: 'provider-stop' (a 401, 402, 403 or 429, kept in `stopped`), 'transient-streak', 'refused-streak',
 * 'call-cap', or null.
 */
export async function capturePlayerFiles({ matches, io, now = Date.now(), perRun = FILES_PER_RUN, maxCalls = Infinity, needFinal = true, retryMs = RETRY_MS, refusedStreak = Infinity }) {
  const done = { lane: 'player-files', matches: 0, filed: 0, givenUp: 0, notFinal: 0, tooFresh: 0, todo: 0, waiting: 0, asked: 0, calls: 0, written: 0, refused: 0, uncounted: 0, transient: 0, stopped: null, ended: null, ledger: 'ok', error: null, refusals: [] };
  try {
    const held = await io.readLedger();
    if (held === null) { done.ledger = 'corrupt'; return done; }
    const { todo, counts } = filesTodo(matches, { now, ledger: held, needFinal });
    Object.assign(done, counts);
    const at = new Date(now).toISOString();
    const eligible = todo.filter((m) => {
      const e = held[m.key];
      return !e || !(now - Date.parse(e.last) < retryMs);
    });
    done.waiting = todo.length - eligible.length;

    const next = { ...held };
    const heldBack = [];          // matches the provider did not answer for, in the order asked
    const refusedBefore = [];     // the ledger entries the refusals since the last accepted match replaced
    let streak = 0;
    for (const m of eligible.slice(0, perRun)) {
      if (done.calls + 2 > maxCalls) { done.ended = 'call-cap'; break; }
      done.asked++;
      const answers = [];
      let outcome = 'ok';
      for (const what of ['event', 'player-stats']) {
        done.calls++;
        const a = await ask(io, m.id, what);
        if (a.kind === 'stop') { done.stopped = a.status; done.ended = 'provider-stop'; outcome = 'stop'; break; }
        if (a.kind === 'transient') { done.transient++; streak++; heldBack.push(m.key); outcome = 'transient'; break; }
        streak = 0;
        const verdict = a.kind === 'terminal' ? { ok: false, reason: `${what}_http_${a.status}` }
          : what === 'event' ? acceptEvent(a.body, m.id, m.prefix, now)
          : acceptPlayerStats(a.body, m.id, answers[0].body);
        if (!verdict.ok) {
          refusedBefore.push([m.key, next[m.key]]);
          next[m.key] = addTry(next[m.key], verdict.reason, at);
          done.refused++; done.refusals.push({ match: m.key, reason: verdict.reason });
          outcome = 'refused';
          break;
        }
        answers.push(a);
      }
      if (outcome === 'stop') break;
      if (outcome === 'transient') { if (streak >= TRANSIENT_STREAK) { done.ended = 'transient-streak'; break; } continue; }
      if (outcome === 'refused') {
        if (refusedBefore.length < refusedStreak) continue;
        // this many in a row is a statement about the provider, not about these matches: each gets back the entry it had
        for (const [key, before] of refusedBefore) { if (before === undefined) delete next[key]; else next[key] = before; }
        done.uncounted = refusedBefore.length;
        done.ended = 'refused-streak';
        break;
      }
      refusedBefore.length = 0;
      // the event first: a match counts as filed only with both, so a pass that dies between the two writes is taken up again
      m.files.event = String((await io.put(eventKey(m.prefix, m.id), answers[0].buf, 'event', at)) ?? '');
      m.files.playerStats = String((await io.put(playerStatsKey(m.prefix, m.id), answers[1].buf, 'player-stats', at)) ?? '');
      done.written++;
      delete next[m.key];
    }
    // matches the provider did not answer for are held back six hours, unless the pass ended because it stopped answering: then nothing is recorded about the last run of them
    for (const key of streak >= TRANSIENT_STREAK ? heldBack.slice(0, heldBack.length - streak) : heldBack) {
      const prev = next[key];
      next[key] = { reason: 'transient', tries: prev && Number.isInteger(prev.tries) ? prev.tries : 0, first: prev && prev.first ? prev.first : at, last: at };
    }
    if (JSON.stringify(next) !== JSON.stringify(held)) await io.writeLedger(next);
  } catch (e) {
    done.error = e.message;
    console.error('[BSD-PLAYERS] files', e.message);
  }
  return done;
}

/** The Worker's way of asking, storing and keeping the tries: the provider directly, the R2 binding, LEDGER_KEY. */
export function workerIo({ bucket, token, fetchImpl = fetch }) {
  return {
    fetch: async (id, what) => {
      const r = await fetchImpl(`${BASE}/api/v2/events/${id}/${what === 'event' ? '' : `${what}/`}`, {
        headers: { Authorization: `Token ${token}`, 'User-Agent': 'FIELD/1.0', Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      return { status: r.status, buf: r.status === 200 ? await r.arrayBuffer() : null };
    },
    put: async (key, buf, type, at) => {
      const stored = await bucket.put(key, buf, { httpMetadata: json, customMetadata: { type, captured: at, source: 'player-lane' } });
      return stored ? stored.etag : undefined;
    },
    /** {} when there is no ledger yet; null when the object exists and is not a JSON object: it is never replaced by an empty one. */
    readLedger: async () => {
      const held = await bucket.get(LEDGER_KEY);
      if (!held) return {};
      try {
        const parsed = JSON.parse(await held.text());
        return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },
    writeLedger: (next) => bucket.put(LEDGER_KEY, JSON.stringify(next), { httpMetadata: json }),
  };
}

/** The match folders: incidents.json with the finishing pass's mark and tries, and the stats and team-sheet files beside it. */
async function listStore(bucket) {
  const listing = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix: 'bsd/', cursor, include: ['customMetadata'] });
    for (const o of page.objects) {
      if (o.key.endsWith('/incidents.json')) {
        const meta = o.customMetadata || {};
        listing.push({ key: o.key, uploaded: o.uploaded, etag: o.etag, final: meta.final === 'true', tries: Number(meta.tries || 0) });
      } else if (o.key.endsWith('/stats.json') || o.key.endsWith('/lineups.json')) listing.push({ key: o.key, uploaded: o.uploaded, etag: o.etag });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return listing;
}

async function listPlayerFiles(bucket) {
  const listing = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix: PLAYER_PREFIX, cursor });
    for (const o of page.objects) listing.push({ key: o.key, etag: o.etag, uploaded: o.uploaded });
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return listing;
}

const _ready = new WeakSet();
/** The four tables and their indexes, created once per isolate (the pattern of src/figure-window.js). */
export async function ensurePlayerTables(db) {
  if (_ready.has(db)) return;
  for (const ddl of TABLES) await db.prepare(ddl).run();
  _ready.add(db);
}

/** A stored file: its parsed body (undefined when the text is not JSON), its etag and whether it carries the finishing pass's mark. null when it is not stored. */
async function readStored(bucket, key) {
  const held = await bucket.get(key);
  if (!held) return null;
  let body;
  try { body = JSON.parse(await held.text()); } catch { body = undefined; }
  return { body, etag: String(held.etag ?? ''), final: (held.customMetadata || {}).final === 'true' };
}

const FILE_WORDS = { event: 'event', playerStats: 'player rows', stats: 'match statistics', lineups: 'team sheet', incidents: 'match events' };
const STATUS_SQL = 'SELECT competition, event_id, season_id, outcome, reason, player_rows, inputs, definition, written_at FROM bsd_player_match_status';
const bound = (db) => (s) => db.prepare(s.sql).bind(...s.params);

/** A competition's season, added up again from its match rows, then its position figures from those sums. Two batches: the second reads what the first wrote. */
async function refreshSeason(db, { competition, seasonId }, at) {
  await db.batch(seasonStatements(competition, seasonId, at).map(bound(db)));
  const rows = (await db.prepare('SELECT * FROM bsd_player_season WHERE competition = ? AND season_id = ?').bind(competition, seasonId).all()).results;
  await db.batch(positionStatements(competition, seasonId, positionFigures(rows), at).map(bound(db)));
}

/**
 * Write the rows of up to `perRun` finished, filed matches whose rows are missing or were made from other files or another definition, oldest first, then work
 * the season and position figures out again for every season a match was written into. One match is one batch, so a match has all its rows or none.
 * A match the definition will not read gets a status row with the reason and no player rows. An error on one match is counted and the pass goes on: that match
 * is tried again by the next pass, and it shows as waiting until then.
 * A past match (`past: true`, src/player-past.js) is read from its own four keys and judged by rowsOfPastMatch; everything after that is the same write.
 * The pass takes no new match once `clock()` has reached `deadline` (`stopped: 'time'`, said only when a match of its count was left); the matches left are the
 * next pass's.
 * @returns {Promise<{done: object, status: Map<string, object>}>} the counts, and the status rows as they stand after the pass
 */
export async function writePlayerRows({ matches, bucket, db, now = Date.now(), perRun = ROWS_PER_RUN, deadline = Infinity, clock = Date.now }) {
  const done = { lane: 'player-rows', matches: 0, notFinal: 0, notFiled: 0, current: 0, todo: 0, written: 0, refused: 0, failed: 0, playerRows: 0, seasons: 0, stopped: null, error: null };
  const status = new Map();
  try {
    await ensurePlayerTables(db);
    const at = new Date(now).toISOString();
    for (const r of (await db.prepare(STATUS_SQL).all()).results) status.set(`${r.competition}/${r.event_id}`, r);
    const { todo, counts } = rowsTodo(matches, status);
    Object.assign(done, counts);
    // the seasons whose sums this pass must work out again: the one a match is written into, and the one it was in before (a match that is now refused
    // leaves its old season)
    const touched = new Map();
    const touch = (competition, seasonId) => {
      if (seasonId !== null && seasonId !== undefined) touched.set(`${competition}/${seasonId}`, { competition, seasonId });
    };
    let left = Math.min(todo.length, perRun);          // the matches of this pass's count still to take
    for (const m of todo.slice(0, perRun)) {
      try {
        const names = INPUT_FILES;
        const keys = m.past ? pastInputKeys(m.prefix, m.id)
          : [eventKey(m.prefix, m.id), playerStatsKey(m.prefix, m.id), matchFileKey(m.prefix, m.id, 'stats'), matchFileKey(m.prefix, m.id, 'lineups'), matchFileKey(m.prefix, m.id, 'incidents')];
        const files = await Promise.all(keys.map((k) => (k === null ? null : readStored(bucket, k))));
        const by = Object.fromEntries(names.map((n, i) => [n, files[i]]));
        const etags = Object.fromEntries(names.filter((n) => by[n]).map((n) => [n, by[n].etag]));
        // the team sheet is the one file a match may lack (the definition then calls start unknown); a file that is stored and does not decode is a fault in the
        // store, and the match is refused by name so that the daily check shows it
        const broken = names.find((n) => (by[n] ? by[n].body === undefined : n !== 'lineups'));
        const read = broken
          ? { ok: false, reason: `the stored ${FILE_WORDS[broken]} ${by[broken] ? 'did not decode' : 'file is gone'}`, match: { event_id: Number(m.id), competition: m.prefix, season_id: null, event_date: null, home_team_id: null, away_team_id: null } }
          : (m.past ? rowsOfPastMatch : rowsOfMatch)({ prefix: m.prefix, id: m.id, final: by.incidents.final, event: by.event.body, playerStats: by.playerStats.body, stats: by.stats.body, lineups: by.lineups ? by.lineups.body : null, incidents: by.incidents.body }, at);
        const inputs = inputsMark(etags);
        const before = status.get(m.key);
        await db.batch(matchStatements(read, inputs, at).map(bound(db)));
        if (before) touch(m.prefix, before.season_id);
        touch(m.prefix, read.match.season_id);
        status.set(m.key, { competition: m.prefix, event_id: Number(m.id), season_id: read.match.season_id, outcome: read.ok ? 'rows' : 'refused', reason: read.ok ? null : read.reason, player_rows: read.ok ? read.rows.length : 0, inputs, definition: ROWS_MARK, written_at: at });
        if (read.ok) { done.written++; done.playerRows += read.rows.length; } else done.refused++;
      } catch (e) {
        done.failed++;
        console.error('[BSD-PLAYERS] rows', m.key, e.message);
      }
      if (--left > 0 && clock() >= deadline) { done.stopped = 'time'; break; }
    }
    // and every season a pass that died before this point left behind: its figures are older than a match written into it
    for (const s of staleSeasons((await db.prepare(STALE_SEASONS_SQL).all()).results)) touch(s.competition, s.seasonId);
    for (const season of touched.values()) {
      await refreshSeason(db, season, at);
      done.seasons++;
    }
  } catch (e) {
    done.error = e.message;
    console.error('[BSD-PLAYERS] rows', e.message);
  }
  return { done, status };
}

/**
 * The hourly lane: list the store once, file what the provider will give, write the rows the files allow, and leave a record of the run at RUN_KEY
 * (where every stored match stands, and each match without rows with its state and reason). GET /quality/player-rows serves that record beside the table's own counts.
 */
export async function playerLane({ bucket, db, token, fetchImpl = fetch, now = Date.now(), filesPerRun = FILES_PER_RUN, rowsPerRun = ROWS_PER_RUN, rowsRunMs = ROWS_RUN_MS, clock = Date.now }) {
  const out = { lane: 'players', at: new Date(now).toISOString(), definition: ROWS_MARK, outside: 0, orphans: 0, files: null, rows: null, competitions: null, withoutRows: 0, error: null };
  let withoutRows = [];
  const deadline = clock() + rowsRunMs;
  let playerListing = null, storeMatches = null, used = 0;
  try {
    playerListing = await listPlayerFiles(bucket);
    const listed = matchesFrom(await listStore(bucket), playerListing);
    storeMatches = listed.matches;
    out.outside = listed.outside;
    out.orphans = listed.orphans;
    const io = workerIo({ bucket, token, fetchImpl });
    out.files = await capturePlayerFiles({ matches: listed.matches, io, now, perRun: filesPerRun, needFinal: true });
    let status = new Map();
    if (db) {
      const wrote = await writePlayerRows({ matches: listed.matches, bucket, db, now, perRun: rowsPerRun, deadline, clock });
      out.rows = wrote.done;
      status = wrote.status;
      used = wrote.done.written + wrote.done.refused + wrote.done.failed;
    } else out.rows = { lane: 'player-rows', error: 'ARCHIVE_DB is not bound' };
    const report = laneReport(listed.matches, (await io.readLedger()) ?? {}, status);
    out.competitions = report.competitions;
    withoutRows = report.withoutRows;
    out.withoutRows = withoutRows.length;
  } catch (e) {
    out.error = e.message;
    console.error('[BSD-PLAYERS]', e.message);
  }
  try {
    await bucket.put(RUN_KEY, JSON.stringify({ ...out, withoutRows }), { httpMetadata: json });
  } catch (e) {
    out.error = out.error ? `${out.error}; run record: ${e.message}` : `run record: ${e.message}`;
    console.error('[BSD-PLAYERS] run record', e.message);
  }
  // this season's record is written before anything is done about a past season
  const past = await pastRows({ bucket, db, playerListing, storeMatches, now, perRun: Math.max(0, rowsPerRun - used), deadline, clock });
  out.past = { matches: past.matches, partial: past.partial, written: past.rows ? past.rows.written : null, withoutRows: past.withoutRows, error: past.error };
  return out;
}

/**
 * The past seasons' half of the lane: write the rows of the past matches that have none, with what this season's rows left of the pass's count and time, and
 * leave a record at PAST_RUN_KEY (where every stored past match stands, and each one without rows with its state and reason). The past matches are read only
 * when this season's listing completed: a folder the store also holds is the store's, and that cannot be told without the store's listing.
 */
async function pastRows({ bucket, db, playerListing, storeMatches, now, perRun, deadline, clock }) {
  const past = { lane: 'players-past', at: new Date(now).toISOString(), definition: ROWS_MARK, matches: 0, partial: 0, outside: 0, shadowed: 0, rows: null, competitions: null, withoutRows: 0, error: null };
  let list = [];
  try {
    if (!db) throw new Error('ARCHIVE_DB is not bound');
    if (!playerListing || !storeMatches) throw new Error('the listing of this season did not complete, so the past matches were not read');
    const found = pastMatchesFrom(playerListing, storeMatches);
    Object.assign(past, { matches: found.matches.size, partial: found.partial.length, outside: found.outside, shadowed: found.shadowed });
    const wrote = await writePlayerRows({ matches: found.matches, bucket, db, now, perRun: clock() >= deadline ? 0 : perRun, deadline, clock });
    past.rows = wrote.done;
    const standing = pastReport(found.matches, found.partial, wrote.status);
    past.competitions = standing.competitions;
    list = standing.withoutRows;
    past.withoutRows = list.length;
  } catch (e) {
    past.error = e.message;
    console.error('[BSD-PLAYERS] past', e.message);
  }
  try {
    await bucket.put(PAST_RUN_KEY, JSON.stringify({ ...past, withoutRows: list }), { httpMetadata: json });
  } catch (e) {
    past.error = past.error ? `${past.error}; past record: ${e.message}` : `past record: ${e.message}`;
    console.error('[BSD-PLAYERS] past record', e.message);
  }
  return past;
}

/**
 * GET /quality/player-rows: what the table holds now, and the lane's last record. Read-only apart from creating the tables when they do not exist yet.
 * `table` is read from D1 at the time of the request; `lane` is the record the last hourly pass left, so it is up to an hour old and says when it was made.
 * `past` is the same pass's record of the past season's matches (null before the first pass that wrote one) and `fill` is the record the last run of the fill
 * left of the provider's season lists (null before the first run); `table` holds both seasons, told apart by season id (`bySeason`).
 * A failed read throws, and the route answers 503 (CONTRACTS.md, "A failed D1 read is a 503").
 */
export async function readPlayerRowsStatus(env) {
  if (!env.ARCHIVE_DB) return { status: 503, body: { ok: false, error: 'ARCHIVE_DB not bound' } };
  if (!env.FIELD_DATA) return { status: 503, body: { ok: false, error: 'FIELD_DATA not bound' } };
  await ensurePlayerTables(env.ARCHIVE_DB);
  const rows = (await env.ARCHIVE_DB.prepare(`${STATUS_SQL} ORDER BY competition, event_id`).all()).results;
  const table = { matches: rows.length, withRows: 0, refused: 0, playerRows: 0, otherDefinition: 0, competitions: {}, refusedMatches: [] };
  for (const r of rows) {
    const c = table.competitions[r.competition] ?? (table.competitions[r.competition] = { withRows: [], refused: 0, playerRows: 0, seasons: [], bySeason: {} });
    const seasonKey = r.season_id === null || r.season_id === undefined ? 'unknown' : String(r.season_id);
    const ofSeason = c.bySeason[seasonKey] ?? (c.bySeason[seasonKey] = { withRows: 0, refused: 0, playerRows: 0 });
    if (r.outcome === 'rows') { ofSeason.withRows++; ofSeason.playerRows += r.player_rows; } else ofSeason.refused++;
    if (r.definition !== ROWS_MARK) table.otherDefinition++;
    if (r.season_id !== null && r.season_id !== undefined && !c.seasons.includes(r.season_id)) c.seasons.push(r.season_id);
    if (r.outcome === 'rows') {
      table.withRows++; table.playerRows += r.player_rows;
      c.withRows.push(r.event_id); c.playerRows += r.player_rows;
    } else {
      table.refused++; c.refused++;
      table.refusedMatches.push({ competition: r.competition, id: String(r.event_id), reason: r.reason });
    }
  }
  const held = await env.FIELD_DATA.get(RUN_KEY);
  let lane = null;
  if (held) {
    try { lane = JSON.parse(await held.text()); } catch { lane = { error: 'the lane record did not decode' }; }
  }
  const heldPast = await env.FIELD_DATA.get(PAST_RUN_KEY);
  let past = null;
  if (heldPast) {
    try { past = JSON.parse(await heldPast.text()); } catch { past = { error: 'the past record did not decode' }; }
  }
  const heldFill = await env.FIELD_DATA.get(PAST_FILL_KEY);
  let fill = null;
  if (heldFill) {
    try { fill = JSON.parse(await heldFill.text()); } catch { fill = { error: 'the fill record did not decode' }; }
  }
  return {
    status: 200,
    body: {
      ok: true,
      definition: ROWS_MARK,
      coverage: `${rows.length} matches in the status table: ${table.withRows} with rows (${table.playerRows} player rows), ${table.refused} refused; lane record ${lane && lane.at ? `of ${lane.at}` : 'absent'}`,
      table,
      lane,
      past,
      fill,
    },
  };
}
