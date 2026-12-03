// College basketball in the archive: the table, the pure planner that decides what a day's writes are, and the read the context route uses.
// docs/CC-CMD-2026-12-02-cbb-client-step-2.md ("seed into /context/date", the owner's choice of 2026-12-02). The seeder that calls this is seedCbbArchive in src/index.js.
//
// WHY ITS OWN TABLE, NOT regular_season_games (MEASURED 2026-12-02, an adversarial review of the first version, which wrote cbb rows into regular_season_games through /archive/game; the repros are in
// outbox/cc-session-2026-12-02-cbb-board-values-and-archive.md): the archive's readers are written for the pro sports and many of them read a day's rows with no sport filter. With cbb rows in that
// table the real captured Arizona 97-63 LSU N Orleans final became the Phase 3 anomaly headline "Arizona routed LSU N Orleans 97-63 - 34-point margin" and three routine college blowouts became "3 unusual
// finishes" at rarity 0.9; Night Stars went from 1 game to 31 (stars 1 to 4, close games 0 to 5); the morning report's first 16 recap games were all college with 5 pro games present; the record-streak
// board ranked "Duke CBB 4" above "Lakers NBA 3"; the newspaper's completed_games held 40 cbb rows to 1 NBA; and the dead-hour backfills read every row of a date and call the model. A college game is
// 15 to 76 rows a day, against 10 for the NBA. A table nothing else reads cannot do that, and it needs no audit of readers that exist now or are written later: a reader that wants cbb asks for it.
//
// WHAT IS STORED: the columns a card needs, one row per ESPN event, keyed by the ESPN event id (so a game ESPN moves to another day follows its row: no second row). WHAT IS SERVED: /context/date asks
// for these rows only when the caller says `?include=cbb`, and serves each with exactly the keys a regular_season_games row has in that response (CBB_ROW_KEYS), the ones cbb has no value for as null:
// the relay prices, scores and writes nothing about a college game (Rule 47), so odds, drama and brief columns are not stored here and are never invented.

import { headlineNote } from './competition-note.js';

export const CBB_TABLE = 'cbb_games';
export const CBB_LABEL = 'CBB';

// The key set of a row in /context/date's games.regular (the real capture test/fixtures/context-2026-10-10-subset.json in field-tonight holds the first 26; home_team_id, away_team_id and phase are the
// columns /archive/game adds lazily), in that response's own order. A cbb row is served with exactly these.
export const CBB_ROW_KEYS = ['id', 'sport', 'league', 'date', 'home', 'away', 'home_score', 'away_score', 'venue', 'streams', 'note', 'tags', 'crew', 'local_note', 'created_at', 'opening_odds',
  'closing_odds', 'drama_peak', 'drama_arc', 'espn_event_id', 'went_to_ot', 'finalized_at', 'start_time', 'importance', 'inplay_odds', 'bsd_event_id', 'home_team_id', 'away_team_id', 'phase'];

export const CBB_DDL = [
  `CREATE TABLE IF NOT EXISTS ${CBB_TABLE} (
     id TEXT NOT NULL,
     sport TEXT NOT NULL,
     league TEXT,
     date TEXT NOT NULL,
     home TEXT,
     away TEXT,
     home_score INTEGER,
     away_score INTEGER,
     venue TEXT,
     streams TEXT,
     note TEXT,
     created_at TEXT DEFAULT (datetime('now')),
     espn_event_id TEXT NOT NULL PRIMARY KEY,
     finalized_at TEXT,
     start_time TEXT,
     home_team_id TEXT,
     away_team_id TEXT,
     phase TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS idx_${CBB_TABLE}_date ON ${CBB_TABLE}(date)`,
];

// The `note` column was added 2026-12-03 (docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 5, the owner's "CFB and CBB"): ESPN's competition note, the headline naming the event a game is part of
// ("Players Era 16 - Bracket Final", "T. Rowe Price ACC Tournament - 1st Round"), through headlineNote (src/competition-note.js). The table was created 2026-12-02 without it and CREATE TABLE IF NOT EXISTS
// adds nothing to a table that exists, so each isolate also runs this once, the way the repo adds a column elsewhere (an ALTER whose "duplicate column" answer is the expected one on every run after
// the first, and on a table the DDL above just created with the column). Any OTHER failure is thrown: a column that is missing would make every upsert fail, and that must not read as success.
export const CBB_MIGRATIONS = [`ALTER TABLE ${CBB_TABLE} ADD COLUMN note TEXT`];

// A binding's DDL has been run once in this isolate (the statements are idempotent, so another isolate running them again is harmless). Keyed by the binding object, not a module flag, so a second
// database in one process (a test) is its own.
const ready = new WeakSet();
export async function ensureCbbTable(db) {
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function') throw new Error('the archive database is not available');
  if (ready.has(db)) return;
  await db.batch(CBB_DDL.map((sql) => db.prepare(sql)));
  for (const sql of CBB_MIGRATIONS) {
    try { await db.prepare(sql).run(); }
    catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
  }
  ready.add(db);
}

// ── what one ESPN event says, as a row ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const text = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null);
const idOf = (v) => (v !== undefined && v !== null && String(v).trim() !== '' ? String(v) : null);
const nameOf = (t) => { const x = t && t.team ? t.team : {}; const short = text(x.shortDisplayName); return short !== null ? short : text(x.displayName); };
const scoreOf = (t) => { const n = t && t.score !== undefined && t.score !== null && String(t.score).trim() !== '' ? Number(t.score) : NaN; return Number.isFinite(n) ? n : null; };

// { skip: 'unusable' } when the event is not a game this table can hold (no numeric ESPN event id, or a side with no name); else { eventId, canceled, final, row }.
// canceled: ESPN says STATUS_CANCELED or STATUS_POSTPONED (nothing was played on this day). final: ESPN says the game is over AND both scores are numbers; a game ESPN calls over with a score missing is
// not written as final (the next tick asks again), so a final row always has both scores. The row's scores are set only for a final: the archive holds results, the board holds live scores.
export function cbbRowFromEvent(ev, date) {
  const comp = ev && Array.isArray(ev.competitions) ? ev.competitions[0] : null;
  const eventId = ev ? idOf(ev.id) : null;
  const status = comp && comp.status && comp.status.type ? comp.status.type : {};
  const teams = comp && Array.isArray(comp.competitors) ? comp.competitors : [];
  const home = teams.find((t) => t && t.homeAway === 'home'), away = teams.find((t) => t && t.homeAway === 'away');
  if (eventId === null || !/^\d+$/.test(eventId) || nameOf(home) === null || nameOf(away) === null) return { skip: 'unusable' };
  const canceled = status.name === 'STATUS_CANCELED' || status.name === 'STATUS_POSTPONED';
  const names = Array.isArray(comp.broadcasts) ? comp.broadcasts.flatMap((b) => (b && Array.isArray(b.names) ? b.names : [])) : [];
  const homeScore = scoreOf(home), awayScore = scoreOf(away);
  const final = !canceled && status.completed === true && homeScore !== null && awayScore !== null;
  const row = {
    espn_event_id: eventId, id: `${CBB_LABEL}_${date}_e${eventId}`, sport: CBB_LABEL, league: CBB_LABEL, date,
    home: nameOf(home), away: nameOf(away),
    home_team_id: idOf(home.team && home.team.id), away_team_id: idOf(away.team && away.team.id),
    home_score: final ? homeScore : null, away_score: final ? awayScore : null,
    venue: text(comp.venue && comp.venue.fullName), streams: names.length ? names.join(', ') : null,
    phase: text(ev.season && ev.season.slug) !== null ? ev.season.slug : text(comp.notes && comp.notes[0] && comp.notes[0].headline),
    start_time: text(comp.date),
    note: headlineNote(comp),
  };
  return { eventId, canceled, final, unscoredFinal: !canceled && status.completed === true && !final, row };
}

// The fields a not-yet-final row may change, and what counts as a change: ESPN gives a value that is not null and differs from the held one. A value ESPN omits never erases a held one (the same
// COALESCE the archive route uses), so a board read that leaves out a venue or a broadcaster does not blank the row.
const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];
export const changedFields = (held, row) => REFRESHED.filter((k) => row[k] !== null && row[k] !== undefined && row[k] !== held[k]);

// The decision for one day, pure: from the board's events and the rows held for those event ids (a Map by ESPN event id, from ANY day), what to upsert and what to delete.
//   - no row held: written (a skeleton, or a final with both scores).
//   - a row held WITH a score: settled, never written again (a result is not revised here).
//   - a row held without a score and ESPN says final: written with the scores.
//   - a row held without a score and a field differs (the tip time resolved from ESPN's placeholder, a broadcaster, a venue, the date a postponed game moved to): written with the new values.
//   - ESPN lists the event STATUS_CANCELED or STATUS_POSTPONED and the held row has no score: deleted. Only on that explicit word: an event ESPN does not list (a partial board) is never deleted.
// `seen` is shared by the days of one tick: an event ESPN lists on two days' boards is handled once (the first), so two boards cannot move one row back and forth.
export function planCbbDay(events, held, date, seen = new Set()) {
  const out = { upserts: [], deletes: [], counts: { games: 0, seeded: 0, finalised: 0, updated: 0, moved: 0, removed: 0, settled: 0, skipped: 0, duplicates: 0 } };
  const c = out.counts;
  for (const ev of Array.isArray(events) ? events : []) {
    const p = cbbRowFromEvent(ev, date);
    if (p.skip) { c.skipped++; continue; }
    if (seen.has(p.eventId)) { c.duplicates++; continue; }
    seen.add(p.eventId);
    const h = held.get(p.eventId);
    if (p.canceled) {
      if (h && (h.home_score === null || h.home_score === undefined)) { out.deletes.push(p.eventId); c.removed++; } else c.skipped++;
      continue;
    }
    if (p.unscoredFinal) { c.skipped++; continue; }
    c.games++;
    if (!h) { out.upserts.push(p.row); if (p.final) c.finalised++; else c.seeded++; continue; }
    if (h.home_score !== null && h.home_score !== undefined) { c.settled++; continue; }
    const moved = h.date !== date;
    if (p.final) { out.upserts.push(p.row); c.finalised++; if (moved) c.moved++; continue; }
    if (changedFields(h, p.row).length === 0) { c.settled++; continue; }
    out.upserts.push(p.row); c.updated++; if (moved) c.moved++;
  }
  return out;
}

// ── SQL ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The upsert follows the archive route's own COALESCE rules (a value that is not sent never erases one that is held; finalized_at is first-write-wins, stamped when a score arrives), except that
// the key is the ESPN event id and the id and date follow the event.
export const CBB_UPSERT_SQL = `INSERT INTO ${CBB_TABLE}
  (espn_event_id, id, sport, league, date, home, away, home_team_id, away_team_id, home_score, away_score, venue, streams, phase, start_time, note, finalized_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? IS NOT NULL THEN datetime('now') ELSE NULL END)
ON CONFLICT(espn_event_id) DO UPDATE SET
  id            = excluded.id,
  date          = excluded.date,
  home          = excluded.home,
  away          = excluded.away,
  home_team_id  = COALESCE(excluded.home_team_id, home_team_id),
  away_team_id  = COALESCE(excluded.away_team_id, away_team_id),
  home_score    = COALESCE(excluded.home_score, home_score),
  away_score    = COALESCE(excluded.away_score, away_score),
  venue         = COALESCE(excluded.venue, venue),
  streams       = COALESCE(excluded.streams, streams),
  phase         = COALESCE(excluded.phase, phase),
  start_time    = COALESCE(excluded.start_time, start_time),
  note          = COALESCE(excluded.note, note),
  finalized_at  = COALESCE(finalized_at, excluded.finalized_at)`;
export const cbbUpsertBinds = (r) => [r.espn_event_id, r.id, r.sport, r.league, r.date, r.home, r.away, r.home_team_id, r.away_team_id, r.home_score, r.away_score, r.venue, r.streams, r.phase, r.start_time, r.note ?? null, r.home_score];   // a row built before the column existed has no `note` key, and undefined cannot be bound: it means no note
// The guard in the statement is the point: a delete decided from a stale read cannot remove a row a score has reached since.
export const CBB_DELETE_SQL = `DELETE FROM ${CBB_TABLE} WHERE espn_event_id = ? AND home_score IS NULL`;
const CBB_HELD_COLUMNS = 'espn_event_id, id, date, home, away, home_team_id, away_team_id, home_score, venue, streams, phase, start_time, note';
const CHUNK = 90;   // D1 binds at most 100 values to one statement

// The rows held for these ESPN event ids, from any day: a Map by event id. Throws when D1 answers without a results array (the caller skips the day: a write made blind would be a guess).
export async function readHeldCbb(db, eventIds) {
  const held = new Map();
  const ids = [...new Set(eventIds)];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    const rs = await db.prepare(`SELECT ${CBB_HELD_COLUMNS} FROM ${CBB_TABLE} WHERE espn_event_id IN (${part.map(() => '?').join(', ')})`).bind(...part).all();
    if (!rs || !Array.isArray(rs.results)) throw new Error('D1 answered without a results array');
    for (const r of rs.results) held.set(String(r.espn_event_id), r);
  }
  return held;
}

// One day's plan as D1 statements, written in batches (a batch is one transaction and one round trip). 50 statements to a batch.
export async function writeCbbPlan(db, plan) {
  const stmts = [...plan.upserts.map((r) => db.prepare(CBB_UPSERT_SQL).bind(...cbbUpsertBinds(r))), ...plan.deletes.map((id) => db.prepare(CBB_DELETE_SQL).bind(id))];
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
  return stmts.length;
}

// The READ the context route uses (`/context/date/<day>?include=cbb`): the day's rows, each with exactly CBB_ROW_KEYS. Throws on a D1 failure (the route names it in `_errors`).
export async function cbbRowsForDate(db, date) {
  await ensureCbbTable(db);
  const rs = await db.prepare(`SELECT * FROM ${CBB_TABLE} WHERE date = ? ORDER BY start_time, espn_event_id`).bind(date).all();
  if (!rs || !Array.isArray(rs.results)) throw new Error('D1 answered without a results array');
  return rs.results.map((r) => Object.fromEntries(CBB_ROW_KEYS.map((k) => [k, r[k] === undefined ? null : r[k]])));
}
