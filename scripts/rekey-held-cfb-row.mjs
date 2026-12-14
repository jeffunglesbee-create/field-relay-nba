#!/usr/bin/env node
// One-shot, owner-authorised (2026-12-14: "Yes", then "A, please"): move the one remaining CFB row, the Cricket Celebration Bowl final 34-51, from id CFB_2026-12-13_e401874421 and
// date 2026-12-13 to id CFB_2026-12-12_e401874421 and date 2026-12-12 in regular_season_games, AND, in the same transaction, change the game_id of the one briefs row that names the old
// id (game_brief_CFB_CFB_2026-12-13_e401874421_2026-12-13) to the new id. docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md, Task 2. The row is the HELD one of
// scripts/delete-offday-archive-rows.mjs: played on 2026-12-12, finalised at 10:00:24 on 2026-12-13 under the wrong day, the only archive record of that result. The precedent is
// docs/CC-CMD-2026-10-16-cfl-archive-date-keying.md (option A) and scripts/migrate-cfl-date-keying.mjs, whose design this follows: THIS SCRIPT NEVER WRITES.
//
//   RELAY_SHARED_SECRET=... node scripts/rekey-held-cfb-row.mjs --plan                       read only: validates, prints what it found
//   RELAY_SHARED_SECRET=... node scripts/rekey-held-cfb-row.mjs --emit                       the same, then writes the backup of both rows and the transaction (.sql) to outbox/
//   RELAY_SHARED_SECRET=... node scripts/rekey-held-cfb-row.mjs --verify --backup=<file>     reads the live rows back and checks them against that backup
//   node scripts/rekey-held-cfb-row.mjs --self-test
//
// WHY IT EMITS. /d1/execute prepares ONE statement per call (measured in scripts/migrate-cfl-date-keying.mjs), so the games row and the brief cannot move together through it, and the
// repository's CLOUDFLARE_API_TOKEN cannot reach the D1 REST /query endpoint (that script's header). The Cloudflare D1 connector can send several statements in one call, and one call is
// ONE transaction: a later statement that errors rolls the earlier ones back (measured 2026-10-18 and recorded in that header; this script's self-test shows the same on a local SQLite).
// So the transaction is emitted as text, the holder of the connector sends exactly that text, and --verify reads the result back through /d1/execute.
//
// THE TRANSACTION (five statements, literals only, each checked against a closed pattern): UPDATE the games row with every identity column in its WHERE; a guard that errors unless it
// changed exactly 1 row; UPDATE the one brief by id AND its old game_id; a guard on that; a last guard that reads the finished state (the new id under the new date, exactly one brief on the new id
// and none on the old; nothing stays under the old games id because id is the primary key and the UPDATE moved the one row). A target id that already exists fails the UPDATE with a UNIQUE error. Each guard fails with a different SQLite error, so the message
// names which one fired (whichGuard).
//
// IT REFUSES (exit 1, emits nothing) unless: exactly one row carries the old id and its identity is as measured (sport, ESPN event, kickoff, score 34-51, finalised stamp, phase); no row
// carries the new id; no OTHER row of ESPN event 401874421 is in either games table; no row of change_log, game_thread_notes or odds_history carries that event in its game_id; and the
// briefs whose game_id carries that event are exactly the one game_brief on the old id plus rows whose game_id is the bare ESPN id (game_recap_cfb_401874421 is keyed that way, and it is
// left alone). Any other form of reference is a reference this script has not been shown, and it stops.
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const TABLE = 'regular_season_games';
export const OTHER_TABLE = 'postseason_games';
export const BRIEFS = 'briefs';
export const SPORT = 'CFB';
export const ESPN_ID = '401874421';
export const OLD_ID = 'CFB_2026-12-13_e401874421';
export const NEW_ID = 'CFB_2026-12-12_e401874421';
export const OLD_DATE = '2026-12-13';
export const NEW_DATE = '2026-12-12';
export const START = '2026-12-12T17:00Z';
export const HOME_SCORE = 34;
export const AWAY_SCORE = 51;
export const FINALIZED = '2026-12-13 10:00:24';
export const PHASE = 'post-season';
export const BRIEF_ID = 'game_brief_CFB_CFB_2026-12-13_e401874421_2026-12-13';
export const BRIEF_TYPE = 'game_brief';
export const BRIEF_DATE = '2026-12-13';
export const LIKE_TABLES = ['change_log', 'game_thread_notes', 'odds_history'];

/** The America/New_York calendar day of an instant, or null when it does not parse. */
export function etDay(start) {
  if (typeof start !== 'string' || start === '') return null;
  const t = Date.parse(start);
  if (!Number.isFinite(t)) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}

const PATTERNS = {
  id: /^[A-Za-z0-9_-]+$/,
  date: /^\d{4}-\d{2}-\d{2}$/,
  instant: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/,
  stamp: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/,
  digits: /^\d+$/,
  word: /^[A-Za-z_]+$/,
};
/** A literal for the multi-statement text. A closed pattern per kind: nothing that could carry a quote, a semicolon or whitespace reaches the SQL. */
export function lit(value, kind) {
  const re = PATTERNS[kind];
  if (re === undefined) throw new Error(`lit(): unknown kind ${kind}`);
  if (typeof value !== 'string' || !re.test(value)) throw new Error(`lit(): refusing ${JSON.stringify(value)} as ${kind}`);
  return `'${value}'`;
}
export function intLit(n) {
  if (!Number.isInteger(n) || n < 0) throw new Error(`intLit(): refusing ${JSON.stringify(n)}`);
  return String(n);
}

/** The five statements of the transaction. Order matters for the guards: each of the first two guards reads changes() of the statement just before it. */
export function transactionStatements() {
  return [
    `UPDATE ${TABLE} SET id = ${lit(NEW_ID, 'id')}, date = ${lit(NEW_DATE, 'date')} WHERE id = ${lit(OLD_ID, 'id')} AND sport = ${lit(SPORT, 'word')} AND date = ${lit(OLD_DATE, 'date')} AND espn_event_id = ${lit(ESPN_ID, 'digits')} AND start_time = ${lit(START, 'instant')} AND home_score = ${intLit(HOME_SCORE)} AND away_score = ${intLit(AWAY_SCORE)} AND finalized_at = ${lit(FINALIZED, 'stamp')}`,
    `SELECT CASE WHEN changes() = 1 THEN 'ok' ELSE json('{') END AS games_guard`,
    `UPDATE ${BRIEFS} SET game_id = ${lit(NEW_ID, 'id')} WHERE id = ${lit(BRIEF_ID, 'id')} AND game_id = ${lit(OLD_ID, 'id')} AND brief_type = ${lit(BRIEF_TYPE, 'word')} AND sport = ${lit(SPORT, 'word')} AND date = ${lit(BRIEF_DATE, 'date')}`,
    `SELECT CASE WHEN changes() = 1 THEN 'ok' ELSE abs(-9223372036854775807 - 1) END AS brief_guard`,
    `SELECT CASE WHEN (SELECT COUNT(*) FROM ${TABLE} WHERE id = ${lit(NEW_ID, 'id')} AND date = ${lit(NEW_DATE, 'date')}) = 1 AND (SELECT COUNT(*) FROM ${BRIEFS} WHERE game_id = ${lit(NEW_ID, 'id')}) = 1 AND (SELECT COUNT(*) FROM ${BRIEFS} WHERE game_id = ${lit(OLD_ID, 'id')}) = 0 THEN 'ok' ELSE json_extract('{}', 'bad-path') END AS written_guard`,
  ];
}
export const transactionSql = () => `${transactionStatements().join(';\n')}\n`;

/** Which guard fired, from the error the database returned. */
export function whichGuard(message) {
  if (/malformed JSON/i.test(message)) return 'the games UPDATE did not change exactly 1 row';
  if (/integer overflow/i.test(message)) return 'the briefs UPDATE did not change exactly 1 row';
  if (/bad JSON path/i.test(message)) return 'the finished state is not one games row under the new id and date, one brief on the new id and none on the old';
  if (/UNIQUE constraint/i.test(message)) return 'the new id already exists';
  return 'unclassified';
}

export const readById = (id) => ({ sql: `SELECT * FROM ${TABLE} WHERE id = ?`, params: [id] });
export const readBrief = () => ({ sql: `SELECT * FROM ${BRIEFS} WHERE id = ?`, params: [BRIEF_ID] });
export const briefListStatement = () => ({ sql: `SELECT id, game_id FROM ${BRIEFS} WHERE game_id LIKE ? ORDER BY id`, params: [`%${ESPN_ID}%`] });
export const otherEventStatement = () => ({ sql: `SELECT COUNT(*) AS n FROM ${TABLE} WHERE espn_event_id = ? AND id != ?`, params: [ESPN_ID, OLD_ID] });
export const postseasonStatement = () => ({ sql: `SELECT COUNT(*) AS n FROM ${OTHER_TABLE} WHERE id IN (?, ?)`, params: [OLD_ID, NEW_ID] });
export function likeStatement(table) {
  if (!LIKE_TABLES.includes(table)) throw new Error(`not a table to sweep: ${table}`);
  return { sql: `SELECT COUNT(*) AS n FROM ${table} WHERE game_id LIKE ?`, params: [`%${ESPN_ID}%`] };
}

/** The columns that must read the same on the games row whichever id and date it carries. */
export function identityProblems(r, id, date) {
  const p = [];
  if (r.id !== id) p.push(`id is ${JSON.stringify(r.id)}, not ${id}`);
  if (r.date !== date) p.push(`date is ${JSON.stringify(r.date)}, not ${date}`);
  if (r.sport !== SPORT) p.push(`sport is ${JSON.stringify(r.sport)}, not ${SPORT}`);
  if (String(r.espn_event_id) !== ESPN_ID) p.push(`espn_event_id is ${JSON.stringify(r.espn_event_id)}, not ${ESPN_ID}`);
  if (r.start_time !== START) p.push(`start_time is ${JSON.stringify(r.start_time)}, not ${START}`);
  if (r.home_score !== HOME_SCORE) p.push(`home_score is ${JSON.stringify(r.home_score)}, not ${HOME_SCORE}`);
  if (r.away_score !== AWAY_SCORE) p.push(`away_score is ${JSON.stringify(r.away_score)}, not ${AWAY_SCORE}`);
  if (r.finalized_at !== FINALIZED) p.push(`finalized_at is ${JSON.stringify(r.finalized_at)}, not ${FINALIZED}`);
  if (r.phase !== PHASE) p.push(`phase is ${JSON.stringify(r.phase)}, not ${PHASE}`);
  return p;
}

/** The brief's identity, with the game_id it must carry (the old id before the move, the new id after). */
export function briefIdentityProblems(b, gameId) {
  const p = [];
  if (b.id !== BRIEF_ID) p.push(`brief id is ${JSON.stringify(b.id)}, not ${BRIEF_ID}`);
  if (b.game_id !== gameId) p.push(`brief game_id is ${JSON.stringify(b.game_id)}, not ${gameId}`);
  if (b.brief_type !== BRIEF_TYPE) p.push(`brief_type is ${JSON.stringify(b.brief_type)}, not ${BRIEF_TYPE}`);
  if (b.sport !== SPORT) p.push(`brief sport is ${JSON.stringify(b.sport)}, not ${SPORT}`);
  if (b.date !== BRIEF_DATE) p.push(`brief date is ${JSON.stringify(b.date)}, not ${BRIEF_DATE}`);
  return p;
}

/** Every reason the games reads are not "the old row there, the new id free". An empty list means they are. */
export function problemsOf(oldRows, newRows) {
  const p = [];
  if (!Array.isArray(oldRows) || !Array.isArray(newRows)) return ['a read did not answer an array of rows'];
  if (oldRows.length !== 1) p.push(`${oldRows.length} rows carry the id ${OLD_ID}, 1 expected`);
  if (newRows.length !== 0) p.push(`${newRows.length} rows already carry the target id ${NEW_ID}`);
  if (oldRows.length === 1) {
    const r = oldRows[0];
    p.push(...identityProblems(r, OLD_ID, OLD_DATE));
    const day = etDay(r.start_time);
    if (day !== NEW_DATE) p.push(`the Eastern day of start_time ${JSON.stringify(r.start_time)} is ${day}, not ${NEW_DATE}`);
    if (`${r.sport}_${day}_e${r.espn_event_id}` !== NEW_ID) p.push(`the id derived from the row is ${r.sport}_${day}_e${r.espn_event_id}, not ${NEW_ID}`);
    if (`${r.sport}_${r.date}_e${r.espn_event_id}` !== r.id) p.push(`the id ${r.id} is not the sport, date and event it carries`);
  }
  return p;
}

/** Every reason the briefs that carry this event are not "the one game_brief on the old id, and rows keyed by the bare ESPN id". */
export function briefProblems(list, briefRows) {
  const p = [];
  if (!Array.isArray(list) || !Array.isArray(briefRows)) return ['a brief read did not answer an array of rows'];
  if (briefRows.length !== 1) p.push(`${briefRows.length} briefs carry the id ${BRIEF_ID}, 1 expected`);
  else p.push(...briefIdentityProblems(briefRows[0], OLD_ID));
  const onOld = list.filter((x) => x.game_id === OLD_ID);
  if (onOld.length !== 1 || onOld[0].id !== BRIEF_ID) p.push(`the briefs on game_id ${OLD_ID} are [${onOld.map((x) => x.id).join(', ')}], not exactly [${BRIEF_ID}]`);
  for (const x of list) {
    if (x.game_id === NEW_ID) p.push(`brief ${x.id} is already on the new id ${NEW_ID}`);
    else if (x.game_id !== OLD_ID && x.game_id !== ESPN_ID) p.push(`brief ${x.id} carries the event in a form this script was not shown: game_id ${JSON.stringify(x.game_id)}`);
  }
  return p;
}

/** The columns (other than the named ones) on which two rows differ. */
export function otherColumnDiff(a, b, skip) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => !skip.includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();
}

async function d1(relay, secret, q) {
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON: ${text.slice(0, 200)}`); }
  if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}: ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

async function count(relay, secret, q, what) {
  const b = await d1(relay, secret, q);
  if (!Array.isArray(b.results) || b.results.length !== 1 || !Number.isInteger(b.results[0].n)) throw new Error(`${what}: not exactly one integer count`);
  return b.results[0].n;
}

async function rowsOf(relay, secret, q, what) {
  const b = await d1(relay, secret, q);
  if (!Array.isArray(b.results)) throw new Error(`${what} did not answer a results array`);
  return b.results;
}

/** Everything the plan and the verify read. */
async function readState(relay, secret) {
  const state = {
    oldRows: await rowsOf(relay, secret, readById(OLD_ID), 'the old-id row read'),
    newRows: await rowsOf(relay, secret, readById(NEW_ID), 'the new-id row read'),
    brief: await rowsOf(relay, secret, readBrief(), 'the brief read'),
    briefList: await rowsOf(relay, secret, briefListStatement(), 'the brief list read'),
    otherEvent: await count(relay, secret, otherEventStatement(), 'rows of the same ESPN event'),
    postseason: await count(relay, secret, postseasonStatement(), 'postseason rows'),
    like: Object.create(null),
  };
  for (const t of LIKE_TABLES) state.like[t] = await count(relay, secret, likeStatement(t), `${t} rows that carry the event`);
  return state;
}

const likeLine = (like) => LIKE_TABLES.map((t) => `${t} ${like[t]}`).join(', ');
const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');

/** mode 'plan' reads; 'emit' also writes the backup and the transaction; 'verify' reads the live rows against `backup`. Returns { code, lines, artifact }. This function never writes to D1. */
export async function run({ relay, secret, mode, backupPath, sqlPath, backup }) {
  if (mode !== 'plan' && mode !== 'emit' && mode !== 'verify') throw new Error(`mode must be plan, emit or verify, not ${JSON.stringify(mode)}`);
  const lines = [];
  const st = await readState(relay, secret);
  const moved = st.oldRows.length === 0 && st.newRows.length === 1 && st.brief.length === 1;
  if (mode === 'verify') return verify(st, backup, lines);
  if (moved && identityProblems(st.newRows[0], NEW_ID, NEW_DATE).length === 0 && briefIdentityProblems(st.brief[0], NEW_ID).length === 0 && st.briefList.every((x) => x.game_id !== OLD_ID)) {
    lines.push(`already applied: ${NEW_ID} dated ${NEW_DATE} is there with the score ${HOME_SCORE}-${AWAY_SCORE}, the brief is on it, and nothing carries ${OLD_ID}; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, alreadyApplied: true } };
  }
  const problems = [...problemsOf(st.oldRows, st.newRows), ...briefProblems(st.briefList, st.brief)];
  if (st.otherEvent !== 0) problems.push(`${st.otherEvent} other rows in ${TABLE} carry ESPN event ${ESPN_ID}`);
  if (st.postseason !== 0) problems.push(`${st.postseason} rows in ${OTHER_TABLE} carry either id`);
  for (const t of LIKE_TABLES) if (st.like[t] !== 0) problems.push(`${t} holds ${st.like[t]} rows whose game_id carries ESPN event ${ESPN_ID}`);
  const row = st.oldRows.length === 1 ? st.oldRows[0] : undefined;
  if (row !== undefined) lines.push(`the row: ${row.id} ${row.away} ${row.away_score}, ${row.home} ${row.home_score}, ${JSON.stringify(row.note)}, start_time ${row.start_time}, finalised ${row.finalized_at}, created ${row.created_at}, phase ${row.phase}`);
  lines.push(`the target ${NEW_ID}: ${st.newRows.length} rows; other ${TABLE} rows of ESPN event ${ESPN_ID}: ${st.otherEvent}; ${OTHER_TABLE} rows under either id: ${st.postseason}`);
  lines.push(`briefs that carry the event: ${st.briefList.map((x) => `${x.id} (game_id ${x.game_id})`).join('; ')}`);
  lines.push(`rows whose game_id carries the event, in the other tables: ${likeLine(st.like)}`);
  if (problems.length > 0) {
    lines.push(`REFUSED: ${problems.length} problem(s), nothing was emitted:`, ...problems.slice(0, 20).map((x) => `  ${x}`));
    return { code: 1, lines, artifact: { mode, applied: false, problems } };
  }
  const sql = transactionSql();
  lines.push(`the transaction: ${transactionStatements().length} statements, ${sql.length} bytes, sha256 ${sha(sql)}`);
  if (mode === 'plan') {
    lines.push('plan only: the rows validated; nothing was written and nothing emitted');
    return { code: 0, lines, artifact: { mode, applied: false, sha256: sha(sql) } };
  }
  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts: new Date().toISOString(), table: TABLE, oldId: OLD_ID, newId: NEW_ID, briefId: BRIEF_ID, row, brief: st.brief[0], briefList: st.briefList }, null, 2));
  if (sqlPath !== undefined) fs.writeFileSync(sqlPath, sql);
  lines.push(`emitted: backup ${backupPath}, transaction ${sqlPath}; a holder of a D1-capable credential sends that exact text in ONE call, then --verify reads the result back`);
  return { code: 0, lines, artifact: { mode, applied: false, sha256: sha(sql), backupPath, sqlPath } };
}

/** The live rows against the backup: the old row under the new id with only id and date changed, the brief on the new id with only game_id changed, nothing left on the old id. */
function verify(st, backup, lines) {
  const p = [];
  if (backup === null || typeof backup !== 'object' || backup.row === undefined || backup.brief === undefined) return { code: 1, lines: ['REFUSED: --backup must name a backup file written by --emit'], artifact: { mode: 'verify', problems: ['no backup'] } };
  if (st.oldRows.length !== 0) p.push(`${st.oldRows.length} rows still carry the old id ${OLD_ID}`);
  if (st.newRows.length !== 1) p.push(`${st.newRows.length} rows carry the new id ${NEW_ID}, 1 expected`);
  let diffRow = [];
  if (st.newRows.length === 1) {
    p.push(...identityProblems(st.newRows[0], NEW_ID, NEW_DATE));
    diffRow = otherColumnDiff(backup.row, st.newRows[0], ['id', 'date']);
    if (diffRow.length > 0) p.push(`columns of the games row other than id and date differ from the backup: ${diffRow.join(', ')}`);
  }
  let diffBrief = [];
  if (st.brief.length !== 1) p.push(`${st.brief.length} briefs carry the id ${BRIEF_ID}, 1 expected`);
  else {
    p.push(...briefIdentityProblems(st.brief[0], NEW_ID));
    diffBrief = otherColumnDiff(backup.brief, st.brief[0], ['game_id']);
    if (diffBrief.length > 0) p.push(`columns of the brief other than game_id differ from the backup: ${diffBrief.join(', ')}`);
  }
  const stillOld = st.briefList.filter((x) => x.game_id === OLD_ID);
  if (stillOld.length !== 0) p.push(`${stillOld.length} briefs still name the old id`);
  const before = JSON.stringify(backup.briefList.filter((x) => x.game_id !== OLD_ID));
  const after = JSON.stringify(st.briefList.filter((x) => x.id !== BRIEF_ID));
  if (before !== after) p.push(`the other briefs that carry the event changed: before ${before}, after ${after}`);
  lines.push(`verify: games rows under ${NEW_ID} ${st.newRows.length}, under ${OLD_ID} ${st.oldRows.length}; games columns other than id and date that differ from the backup: ${diffRow.length === 0 ? 'none' : diffRow.join(', ')}`);
  lines.push(`verify: the brief on ${BRIEF_ID}: game_id ${st.brief.length === 1 ? st.brief[0].game_id : 'absent'}; columns other than game_id that differ from the backup: ${diffBrief.length === 0 ? 'none' : diffBrief.join(', ')}; briefs still on the old id ${stillOld.length}`);
  if (p.length > 0) {
    lines.push(`VERIFY FAILED: ${p.length} problem(s):`, ...p.slice(0, 20).map((x) => `  ${x}`));
    return { code: 1, lines, artifact: { mode: 'verify', problems: p } };
  }
  lines.push(`verified: ${OLD_ID} is ${NEW_ID} dated ${NEW_DATE} with every other column as backed up, and its brief is on the new id`);
  return { code: 0, lines, artifact: { mode: 'verify', verified: true } };
}

async function main() {
  const mode = process.argv.includes('--verify') ? 'verify' : process.argv.includes('--emit') ? 'emit' : process.argv.includes('--plan') ? 'plan' : undefined;
  if (mode === undefined) { console.error('--plan, --emit or --verify is required'); process.exit(1); }
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) { console.error('RELAY_SHARED_SECRET is not set'); process.exit(1); }
  const relay = process.env.RELAY_URL ?? 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync('outbox', { recursive: true });
  const backupArg = process.argv.find((a) => a.startsWith('--backup='));
  const backup = mode === 'verify' && backupArg !== undefined ? JSON.parse(fs.readFileSync(backupArg.slice('--backup='.length), 'utf8')) : null;
  const backupPath = mode === 'emit' ? `outbox/rekey-held-cfb-row-backup-${stamp}.json` : undefined;
  const sqlPath = mode === 'emit' ? `outbox/rekey-held-cfb-row-transaction-${stamp}.sql` : undefined;
  const res = await run({ relay, secret, mode, backupPath, sqlPath, backup });
  for (const l of res.lines) console.log(l);
  fs.writeFileSync(`outbox/rekey-held-cfb-row-${mode}-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), code: res.code, lines: res.lines, ...res.artifact }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, res.lines.map((l) => `- ${l}`).join('\n') + '\n');
  process.exit(res.code);
}

// ---------------------------------------------------------------- self-test: the pure parts, the SQL on a local SQLite, then a stub relay that holds the tables
const HELD_ROW = { id: OLD_ID, sport: SPORT, league: 'CFB', date: OLD_DATE, home: 'SC State', away: 'Prairie View', home_score: HOME_SCORE, away_score: AWAY_SCORE, venue: 'Mercedes-Benz Stadium', streams: null, note: 'Cricket Celebration Bowl', tags: null, crew: null, local_note: null, created_at: '2026-12-13 10:00:24', opening_odds: null, closing_odds: null, drama_peak: 0, drama_arc: 'null', espn_event_id: ESPN_ID, went_to_ot: null, finalized_at: FINALIZED, start_time: START, importance: null, inplay_odds: null, bsd_event_id: null, home_team_id: '2569', away_team_id: '2504', phase: PHASE };
const BRIEF_ROW = { id: BRIEF_ID, date: BRIEF_DATE, brief_type: BRIEF_TYPE, sport: SPORT, game_id: OLD_ID, brief_text: 'x'.repeat(561), model: 'gemini-3.1-flash-lite', quality_score: 187, word_count: 94, source: 'backfill' };
const RECAP_ROW = { id: 'game_recap_cfb_401874421', date: BRIEF_DATE, brief_type: 'game_recap', sport: SPORT, game_id: ESPN_ID, brief_text: 'y'.repeat(377), model: 'claude-haiku-4-5-20251001', quality_score: null, word_count: 60, source: 'cron' };

async function stubRelay(opts = {}) {
  const state = { games: (opts.games ?? [HELD_ROW]).map((r) => ({ ...r })), briefs: (opts.briefs ?? [BRIEF_ROW, RECAP_ROW]).map((r) => ({ ...r })), post: opts.post ?? [], like: opts.like ?? {}, seen: [] };
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); state.seen.push(j);
      if (req.headers['x-field-relay'] !== 'good') { res.writeHead(401); res.end('{"error":"no"}'); return; }
      const ok = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ success: true, ...o })); };
      if (j.sql === `SELECT * FROM ${TABLE} WHERE id = ?`) { if (opts.badRead) { ok({}); return; } ok({ results: state.games.filter((r) => r.id === j.params[0]).map((r) => ({ ...r })) }); return; }
      if (j.sql === `SELECT * FROM ${BRIEFS} WHERE id = ?`) { ok({ results: state.briefs.filter((r) => r.id === j.params[0]).map((r) => ({ ...r })) }); return; }
      if (j.sql === `SELECT id, game_id FROM ${BRIEFS} WHERE game_id LIKE ? ORDER BY id`) { ok({ results: state.briefs.filter((r) => r.game_id.includes(ESPN_ID)).map((r) => ({ id: r.id, game_id: r.game_id })).sort((a, c) => (a.id < c.id ? -1 : 1)) }); return; }
      if (j.sql === `SELECT COUNT(*) AS n FROM ${TABLE} WHERE espn_event_id = ? AND id != ?`) { ok({ results: [{ n: state.games.filter((r) => String(r.espn_event_id) === j.params[0] && r.id !== j.params[1]).length }] }); return; }
      if (j.sql === `SELECT COUNT(*) AS n FROM ${OTHER_TABLE} WHERE id IN (?, ?)`) { ok({ results: [{ n: opts.textCount === 'post' ? '1' : state.post.filter((x) => j.params.includes(x)).length }] }); return; }
      const m = /^SELECT COUNT\(\*\) AS n FROM (\w+) WHERE game_id LIKE \?$/.exec(j.sql);
      if (m !== null) { ok({ results: [{ n: opts.textCount === 'like' ? '2' : (state.like[m[1]] ?? 0) }] }); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ success: false, error: `stub: unexpected statement ${j.sql.slice(0, 60)}` }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { state, relay: `http://127.0.0.1:${server.address().port}`, close: async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}

const LOCAL_SCHEMA = `CREATE TABLE ${TABLE} (id TEXT PRIMARY KEY, sport TEXT, date TEXT, espn_event_id TEXT, start_time TEXT, home_score INTEGER, away_score INTEGER, finalized_at TEXT, note TEXT);
CREATE TABLE ${BRIEFS} (id TEXT PRIMARY KEY, date TEXT, brief_type TEXT, sport TEXT, game_id TEXT, brief_text TEXT);`;
const LOCAL_ROWS = `INSERT INTO ${TABLE} VALUES ('${OLD_ID}','${SPORT}','${OLD_DATE}','${ESPN_ID}','${START}',${HOME_SCORE},${AWAY_SCORE},'${FINALIZED}','Cricket Celebration Bowl');
INSERT INTO ${BRIEFS} VALUES ('${BRIEF_ID}','${BRIEF_DATE}','${BRIEF_TYPE}','${SPORT}','${OLD_ID}','x');
INSERT INTO ${BRIEFS} VALUES ('game_recap_cfb_401874421','${BRIEF_DATE}','game_recap','${SPORT}','${ESPN_ID}','y');`;

/** The transaction against a local SQLite, wrapped the way D1 wraps one call: all of it, or none of it. `rows` false leaves the tables empty. */
async function sqliteScenario(setup, rows = true) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(LOCAL_SCHEMA);
  if (rows) db.exec(LOCAL_ROWS);
  if (setup !== undefined) db.exec(setup);
  let error = null;
  db.exec('BEGIN');
  try { db.exec(transactionSql()); db.exec('COMMIT'); } catch (e) { error = String(e.message); db.exec('ROLLBACK'); }
  const games = db.prepare(`SELECT id, date FROM ${TABLE} ORDER BY id`).all().map((r) => `${r.id}/${r.date}`);
  const briefs = db.prepare(`SELECT id, game_id FROM ${BRIEFS} ORDER BY id`).all().map((r) => `${r.id}>${r.game_id}`);
  db.close();
  return { error, games, briefs };
}

async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const dir = `${process.env.TMPDIR ?? '/tmp'}/rekey-held-selftest-${process.pid}`;
  fs.mkdirSync(dir, { recursive: true });
  const bp = `${dir}/backup.json`, sp = `${dir}/tx.sql`;
  eq('the constants name the sport, ESPN event, kickoff, finalised stamp and phase as measured in the backup', [SPORT, ESPN_ID, START, FINALIZED, PHASE], ['CFB', '401874421', '2026-12-12T17:00Z', '2026-12-13 10:00:24', 'post-season']);
  eq('the constants name the old and the new id, dates and score', [OLD_ID, NEW_ID, OLD_DATE, NEW_DATE, HOME_SCORE, AWAY_SCORE], ['CFB_2026-12-13_e401874421', 'CFB_2026-12-12_e401874421', '2026-12-13', '2026-12-12', 34, 51]);
  eq('the constants name the brief as read', [BRIEF_ID, BRIEF_TYPE, BRIEF_DATE], ['game_brief_CFB_CFB_2026-12-13_e401874421_2026-12-13', 'game_brief', '2026-12-13']);
  eq('etDay: 17:00Z in December is the same Eastern day', etDay('2026-12-12T17:00Z'), '2026-12-12');
  eq('etDay: 02:00Z is the evening before (EST)', etDay('2026-12-13T02:00Z'), '2026-12-12');
  eq('etDay: 04:59Z is still the day before, 05:00Z is the day', [etDay('2026-12-13T04:59Z'), etDay('2026-12-13T05:00Z')], ['2026-12-12', '2026-12-13']);
  eq('etDay: summer time shifts the cut to 04:00Z', [etDay('2026-07-01T03:59Z'), etDay('2026-07-01T04:00Z')], ['2026-06-30', '2026-07-01']);
  eq('etDay: unparseable, empty and non-text start times are null', [etDay('soon'), etDay(''), etDay(null), etDay(undefined), etDay(5)], [null, null, null, null, null]);
  // the games row
  eq('the row as measured has no problem', problemsOf([HELD_ROW], []), []);
  const bad = (name, mutate, rx) => { const r = { ...HELD_ROW }; mutate(r); eq(`problem: ${name}`, problemsOf([r], []).some((x) => rx.test(x)), true); };
  eq('problem: no row under the old id', problemsOf([], []).some((x) => /0 rows carry the id/.test(x)), true);
  eq('problem: two rows under the old id', problemsOf([HELD_ROW, HELD_ROW], []).some((x) => /2 rows carry the id/.test(x)), true);
  eq('problem: the target id is taken', problemsOf([HELD_ROW], [{ ...HELD_ROW, id: NEW_ID }]).some((x) => /already carry the target id/.test(x)), true);
  eq('problem: not an array', problemsOf(null, []).length, 1);
  eq('problem: the second read not an array', problemsOf([HELD_ROW], undefined).length, 1);
  bad('another date', (r) => { r.date = '2026-12-14'; }, /date is "2026-12-14"/);
  bad('another sport', (r) => { r.sport = 'NFL'; }, /sport is "NFL"/);
  bad('another ESPN event', (r) => { r.espn_event_id = '401874422'; }, /espn_event_id is "401874422"/);
  bad('another ESPN event (the derived id)', (r) => { r.espn_event_id = '401874422'; }, /the id derived from the row is CFB_2026-12-12_e401874422, not CFB_2026-12-12_e401874421/);
  bad('another start time', (r) => { r.start_time = '2026-12-13T20:00Z'; }, /start_time is "2026-12-13T20:00Z"/);
  bad('a start time on the Eastern day of the old date', (r) => { r.start_time = '2026-12-13T20:00Z'; }, /Eastern day of start_time .* is 2026-12-13, not 2026-12-12/);
  bad('another home score', (r) => { r.home_score = 35; }, /home_score is 35/);
  bad('another away score', (r) => { r.away_score = 0; }, /away_score is 0/);
  bad('an unscored row', (r) => { r.home_score = null; r.away_score = null; r.finalized_at = null; }, /finalized_at is null/);
  bad('another finalised stamp', (r) => { r.finalized_at = '2026-12-13 11:00:00'; }, /finalized_at is "2026-12-13 11:00:00"/);
  bad('another phase', (r) => { r.phase = 'regular'; }, /phase is "regular"/);
  bad('an id that does not carry its own date', (r) => { r.date = '2026-12-12'; }, /is not the sport, date and event it carries/);
  eq('identityProblems flags another id', identityProblems({ ...HELD_ROW, id: 'x' }, OLD_ID, OLD_DATE).some((x) => /id is "x"/.test(x)), true);
  eq('identityProblems on the moved row is empty', identityProblems({ ...HELD_ROW, id: NEW_ID, date: NEW_DATE }, NEW_ID, NEW_DATE), []);
  // the briefs
  const list = [{ id: RECAP_ROW.id, game_id: ESPN_ID }, { id: BRIEF_ID, game_id: OLD_ID }];
  eq('the briefs as measured (the game_brief on the old id, the recap on the bare ESPN id) have no problem', briefProblems(list, [BRIEF_ROW]), []);
  const bp2 = (name, l, rows, rx) => eq(`brief problem: ${name}`, briefProblems(l, rows).some((x) => rx.test(x)), true);
  bp2('the brief is absent', list, [], /0 briefs carry the id/);
  bp2('another game_id on the brief', list, [{ ...BRIEF_ROW, game_id: 'x' }], /brief game_id is "x"/);
  bp2('another brief type', list, [{ ...BRIEF_ROW, brief_type: 'game_recap' }], /brief_type is "game_recap"/);
  bp2('another brief sport', list, [{ ...BRIEF_ROW, sport: 'NFL' }], /brief sport is "NFL"/);
  bp2('another brief date', list, [{ ...BRIEF_ROW, date: '2026-12-12' }], /brief date is "2026-12-12"/);
  bp2('another brief id', list, [{ ...BRIEF_ROW, id: 'other' }], /brief id is "other"/);
  bp2('a second brief on the old id', [...list, { id: 'b2', game_id: OLD_ID }], [BRIEF_ROW], /not exactly \[game_brief/);
  bp2('no brief on the old id', [list[0]], [BRIEF_ROW], /not exactly \[game_brief/);
  bp2('a brief already on the new id', [...list, { id: 'b3', game_id: NEW_ID }], [BRIEF_ROW], /already on the new id/);
  bp2('a brief keyed in a form never shown', [...list, { id: 'b4', game_id: `CFB:${ESPN_ID}` }], [BRIEF_ROW], /a form this script was not shown/);
  eq('briefs keyed by the bare ESPN id are allowed, however many', briefProblems([{ id: 'r1', game_id: ESPN_ID }, { id: 'r2', game_id: ESPN_ID }, list[1]], [BRIEF_ROW]), []);
  eq('brief problem: not an array', briefProblems(null, [BRIEF_ROW]).length, 1);
  eq('briefIdentityProblems on the moved brief is empty', briefIdentityProblems({ ...BRIEF_ROW, game_id: NEW_ID }, NEW_ID), []);
  eq('otherColumnDiff: the skipped columns alone differ, nothing is reported', otherColumnDiff(HELD_ROW, { ...HELD_ROW, id: NEW_ID, date: NEW_DATE }, ['id', 'date']), []);
  eq('otherColumnDiff: a note changed, a column dropped and a column added are all reported', otherColumnDiff(HELD_ROW, (() => { const c = { ...HELD_ROW, note: 'x', extra: 1 }; delete c.venue; return c; })(), ['id', 'date']), ['extra', 'note', 'venue']);
  eq('otherColumnDiff: a skipped column is not reported, an unskipped one is', [otherColumnDiff({ a: 1, b: 2 }, { a: 9, b: 2 }, ['a']), otherColumnDiff({ a: 1, b: 2 }, { a: 9, b: 2 }, [])], [[], ['a']]);
  // the statements
  const st = transactionStatements();
  eq('the transaction is five statements, and the text joins them with a semicolon and a newline', [st.length, transactionSql() === `${st.join(';\n')}\n`], [5, true]);
  eq('the games UPDATE sets the new id and date and repeats every identity column', /^UPDATE regular_season_games SET id = 'CFB_2026-12-12_e401874421', date = '2026-12-12' WHERE id = 'CFB_2026-12-13_e401874421' AND sport = 'CFB' AND date = '2026-12-13' AND espn_event_id = '401874421' AND start_time = '2026-12-12T17:00Z' AND home_score = 34 AND away_score = 51 AND finalized_at = '2026-12-13 10:00:24'$/.test(st[0]), true);
  eq('the brief UPDATE sets the new game_id and names the brief by id, old game_id, type, sport and date', /^UPDATE briefs SET game_id = 'CFB_2026-12-12_e401874421' WHERE id = 'game_brief_CFB_CFB_2026-12-13_e401874421_2026-12-13' AND game_id = 'CFB_2026-12-13_e401874421' AND brief_type = 'game_brief' AND sport = 'CFB' AND date = '2026-12-13'$/.test(st[2]), true);
  eq('the guards are the three distinct errors', [/json\('\{'\)/.test(st[1]), /abs\(-9223372036854775807 - 1\)/.test(st[3]), /json_extract\('\{\}', 'bad-path'\)/.test(st[4])], [true, true, true]);
  eq('no placeholder and no comment reaches the text', [/\?/.test(transactionSql()), /--|\/\*/.test(transactionSql())], [false, false]);
  for (const [v, k] of [["x'; DROP TABLE briefs; --", 'id'], ['a b', 'id'], ['', 'id'], [null, 'id'], ['2026-1-1', 'date'], ['2026-12-12T17:00:00Z', 'instant'], ['12', 'stamp'], ['4x', 'digits'], ['C F B', 'word']]) {
    let m = null; try { lit(v, k); } catch (e) { m = e.message; }
    eq(`lit refuses ${JSON.stringify(v)} as ${k}`, /lit\(\): refusing/.test(m ?? ''), true);
  }
  { let m = null; try { lit('x', 'nope'); } catch (e) { m = e.message; } eq('lit refuses an unknown kind', /unknown kind/.test(m ?? ''), true); }
  for (const v of [-1, 1.5, '3', null]) { let m = null; try { intLit(v); } catch (e) { m = e.message; } eq(`intLit refuses ${JSON.stringify(v)}`, /intLit\(\): refusing/.test(m ?? ''), true); }
  eq('intLit accepts a score', [intLit(0), intLit(34)], ['0', '34']);
  eq('whichGuard names each guard', [whichGuard('malformed JSON'), whichGuard('integer overflow'), whichGuard("bad JSON path: 'bad-path'"), whichGuard('UNIQUE constraint failed: regular_season_games.id'), whichGuard('boom')], ['the games UPDATE did not change exactly 1 row', 'the briefs UPDATE did not change exactly 1 row', 'the finished state is not one games row under the new id and date, one brief on the new id and none on the old', 'the new id already exists', 'unclassified']);
  eq('the read statements bind what they name', [readById('x').params, readBrief().params, briefListStatement().params, otherEventStatement().params, postseasonStatement().params, likeStatement('change_log').params], [['x'], [BRIEF_ID], ['%401874421%'], [ESPN_ID, OLD_ID], [OLD_ID, NEW_ID], ['%401874421%']]);
  { let m = null; try { likeStatement('briefs'); } catch (e) { m = e.message; } eq('a table that is not swept is refused', /not a table to sweep/.test(m ?? ''), true); }
  // the transaction on a local SQLite, all-or-nothing as D1 runs one call
  { const r = await sqliteScenario();
    eq('sqlite: the transaction moves the games row and the brief and leaves the recap', [r.error, r.games, r.briefs], [null, [`${NEW_ID}/${NEW_DATE}`], [`${BRIEF_ID}>${NEW_ID}`, `game_recap_cfb_401874421>${ESPN_ID}`]]); }
  const unmoved = { games: [`${OLD_ID}/${OLD_DATE}`], briefs: [`${BRIEF_ID}>${OLD_ID}`, `game_recap_cfb_401874421>${ESPN_ID}`] };
  for (const [name, setup, guard, after] of [
    ['a games row that changed (the kickoff)', `UPDATE ${TABLE} SET start_time = '2026-12-12T18:00Z'`, 'the games UPDATE did not change exactly 1 row', unmoved],
    ['a games row that changed (the score)', `UPDATE ${TABLE} SET home_score = 35`, 'the games UPDATE did not change exactly 1 row', unmoved],
    ['a brief that changed (its game_id)', `UPDATE ${BRIEFS} SET game_id = 'other' WHERE id = '${BRIEF_ID}'`, 'the briefs UPDATE did not change exactly 1 row', { games: unmoved.games, briefs: [`${BRIEF_ID}>other`, unmoved.briefs[1]] }],
    ['a brief that changed (its type)', `UPDATE ${BRIEFS} SET brief_type = 'game_recap' WHERE id = '${BRIEF_ID}'`, 'the briefs UPDATE did not change exactly 1 row', unmoved],
    ['a new id that already exists', `INSERT INTO ${TABLE} VALUES ('${NEW_ID}','CFB','2026-12-12','1','x',0,0,'x','dup')`, 'the new id already exists', { games: [`${NEW_ID}/2026-12-12`, `${OLD_ID}/${OLD_DATE}`], briefs: unmoved.briefs }],
    ['another brief already on the new id', `INSERT INTO ${BRIEFS} VALUES ('b2','2026-12-12','game_brief','CFB','${NEW_ID}','z')`, 'the finished state is not one games row under the new id and date, one brief on the new id and none on the old', { games: unmoved.games, briefs: [`${BRIEF_ID}>${OLD_ID}`, `b2>${NEW_ID}`, unmoved.briefs[1]] }],
    ['a second brief on the old id', `INSERT INTO ${BRIEFS} VALUES ('b3','2026-12-13','game_brief','CFB','${OLD_ID}','z')`, 'the finished state is not one games row under the new id and date, one brief on the new id and none on the old', { games: unmoved.games, briefs: [`${BRIEF_ID}>${OLD_ID}`, `b3>${OLD_ID}`, unmoved.briefs[1]] }],
  ]) {
    const r = await sqliteScenario(setup);
    eq(`sqlite: ${name} fails the right guard`, whichGuard(r.error ?? ''), guard);
    eq(`sqlite: ${name} leaves both tables as they were (an earlier UPDATE in the call rolled back)`, { games: r.games, briefs: [...r.briefs].sort() }, { games: after.games, briefs: [...after.briefs].sort() });
  }
  { const good = transactionSql();
    const wrong = [['a games UPDATE that sets the wrong date', "date = '2026-12-12' WHERE id =", "date = '2026-12-11' WHERE id ="], ['a brief UPDATE that sets the wrong game_id', "UPDATE briefs SET game_id = 'CFB_2026-12-12_e401874421'", "UPDATE briefs SET game_id = 'CFB_2026-12-12_e401874499'"]];
    for (const [name, from, to] of wrong) {
      eq(`the wrong-statement test for ${name} changes the text exactly once`, good.split(from).length, 2);
      const { DatabaseSync } = await import('node:sqlite');
      const db = new DatabaseSync(':memory:'); db.exec(LOCAL_SCHEMA); db.exec(LOCAL_ROWS);
      let e = null; db.exec('BEGIN'); try { db.exec(good.replace(from, to)); db.exec('COMMIT'); } catch (x) { e = String(x.message); db.exec('ROLLBACK'); }
      eq(`sqlite: ${name} is stopped by the last guard and rolled back`, [whichGuard(e ?? ''), db.prepare(`SELECT COUNT(*) AS n FROM ${TABLE} WHERE id = '${OLD_ID}'`).get().n, db.prepare(`SELECT COUNT(*) AS n FROM ${BRIEFS} WHERE game_id = '${OLD_ID}'`).get().n], ['the finished state is not one games row under the new id and date, one brief on the new id and none on the old', 1, 1]);
      db.close();
    } }
  { const r = await sqliteScenario(undefined, false);
    eq('sqlite: on empty tables the games guard fires, not a pass', whichGuard(r.error ?? ''), 'the games UPDATE did not change exactly 1 row'); }
  // the run, against a stub that holds the tables
  { const s = await stubRelay();
    const r = await run({ relay: s.relay, secret: 'good', mode: 'plan' });
    eq('plan: exit 0, only reads were sent', [r.code, s.state.seen.every((x) => /^SELECT/.test(x.sql))], [0, true]);
    eq('plan: the row, the free target, the briefs and the zero references are reported', [r.lines.some((l) => /Prairie View 51, SC State 34/.test(l)), r.lines.some((l) => /the target CFB_2026-12-12_e401874421: 0 rows/.test(l)), r.lines.some((l) => /game_recap_cfb_401874421 \(game_id 401874421\)/.test(l)), r.lines.some((l) => /change_log 0, game_thread_notes 0, odds_history 0/.test(l)), r.lines.some((l) => /the transaction: 5 statements/.test(l))], [true, true, true, true, true]);
    eq('plan: the rows are unmoved', [s.state.games.map((x) => x.id), s.state.briefs.map((x) => x.game_id)], [[OLD_ID], [OLD_ID, ESPN_ID]]);
    fs.rmSync(bp, { force: true }); fs.rmSync(sp, { force: true });
    const withPaths = await run({ relay: s.relay, secret: 'good', mode: 'plan', backupPath: bp, sqlPath: sp });
    eq('plan: says plan only and writes no backup and no transaction even when given paths', [withPaths.code, withPaths.lines.some((l) => /^plan only:/.test(l)), fs.existsSync(bp), fs.existsSync(sp)], [0, true, false, false]);
    await s.close(); }
  { const s = await stubRelay();
    const r = await run({ relay: s.relay, secret: 'good', mode: 'emit', backupPath: bp, sqlPath: sp });
    const written = JSON.parse(fs.readFileSync(bp, 'utf8'));
    eq('emit: exit 0, the backup holds the games row, the brief and the list', [r.code, written.row.id, written.brief.id, written.briefList.length], [0, OLD_ID, BRIEF_ID, 2]);
    eq('emit: the .sql file is exactly the transaction and its hash is reported', [fs.readFileSync(sp, 'utf8') === transactionSql(), r.lines.some((l) => l.includes(sha(transactionSql())))], [true, true]);
    eq('emit: only reads were sent', s.state.seen.every((x) => /^SELECT/.test(x.sql)), true);
    await s.close(); }
  const backup = JSON.parse(fs.readFileSync(bp, 'utf8')); // written by the emit above: the unmoved rows
  for (const [name, opts, rx] of [
    ['the row absent under both ids', { games: [] }, /0 rows carry the id/],
    ['the target id taken as well', { games: [HELD_ROW, { ...HELD_ROW, id: NEW_ID, date: NEW_DATE }] }, /already carry the target id/],
    ['another row of the same ESPN event', { games: [HELD_ROW, { ...HELD_ROW, id: 'CFB_2026-12-11_e401874421', date: '2026-12-11' }] }, /1 other rows in regular_season_games carry ESPN event 401874421/],
    ['a postseason row under either id', { post: [NEW_ID] }, /1 rows in postseason_games carry either id/],
    ['a change_log row that carries the event', { like: { change_log: 2 } }, /change_log holds 2 rows whose game_id carries ESPN event/],
    ['a game_thread_notes row that carries the event', { like: { game_thread_notes: 1 } }, /game_thread_notes holds 1 rows/],
    ['an odds_history row that carries the event', { like: { odds_history: 1 } }, /odds_history holds 1 rows/],
    ['a second brief on the old id', { briefs: [BRIEF_ROW, { ...BRIEF_ROW, id: 'b2' }, RECAP_ROW] }, /not exactly \[game_brief/],
    ['a brief already on the new id', { briefs: [BRIEF_ROW, { ...RECAP_ROW, id: 'b3', game_id: NEW_ID }] }, /already on the new id/],
    ['a brief in a form never shown', { briefs: [BRIEF_ROW, { ...RECAP_ROW, id: 'b4', game_id: `CFB:${ESPN_ID}` }] }, /a form this script was not shown/],
    ['the brief absent', { briefs: [RECAP_ROW] }, /0 briefs carry the id/],
    ['the games row moved but the brief not', { games: [{ ...HELD_ROW, id: NEW_ID, date: NEW_DATE }] }, /0 rows carry the id/],
    ['the games row moved and the brief absent', { games: [{ ...HELD_ROW, id: NEW_ID, date: NEW_DATE }], briefs: [RECAP_ROW] }, /0 rows carry the id/],
    ['the games row moved and the brief on the new id but of another type', { games: [{ ...HELD_ROW, id: NEW_ID, date: NEW_DATE }], briefs: [{ ...BRIEF_ROW, game_id: NEW_ID, brief_type: 'game_recap' }, RECAP_ROW] }, /0 rows carry the id/],
    ['the games row moved, the brief moved, and a second brief left on the old id', { games: [{ ...HELD_ROW, id: NEW_ID, date: NEW_DATE }], briefs: [{ ...BRIEF_ROW, game_id: NEW_ID }, { ...BRIEF_ROW, id: 'b9' }, RECAP_ROW] }, /0 rows carry the id/],
    ['both games rows there and the brief moved', { games: [HELD_ROW, { ...HELD_ROW, id: NEW_ID, date: NEW_DATE }], briefs: [{ ...BRIEF_ROW, game_id: NEW_ID }, RECAP_ROW] }, /already carry the target id/],
    ['an unscored row', { games: [{ ...HELD_ROW, home_score: null, away_score: null, finalized_at: null }] }, /finalized_at is null/],
    ['a changed score', { games: [{ ...HELD_ROW, home_score: 35 }] }, /home_score is 35/],
  ]) {
    for (const mode of ['plan', 'emit']) {
      fs.rmSync(sp, { force: true });
      const s = await stubRelay(opts);
      const r = await run({ relay: s.relay, secret: 'good', mode, backupPath: bp, sqlPath: sp });
      eq(`${mode} refuses ${name}: exit 1, nothing emitted`, [r.code, fs.existsSync(sp), r.lines.some((l) => rx.test(l))], [1, false, true]);
      await s.close();
    }
  }
  // a re-run after the move: already applied; verify against the backup
  const movedGames = [{ ...HELD_ROW, id: NEW_ID, date: NEW_DATE }];
  const movedBriefs = [{ ...BRIEF_ROW, game_id: NEW_ID }, RECAP_ROW];
  { const s = await stubRelay({ games: movedGames, briefs: movedBriefs });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'emit', backupPath: bp, sqlPath: sp });
    eq('a re-run after the move says already applied, exit 0', [r.code, r.lines[0].startsWith('already applied')], [0, true]);
    const v = await run({ relay: s.relay, secret: 'good', mode: 'verify', backup });
    eq('verify: the moved state matches the backup, exit 0', [v.code, v.lines.some((l) => /^verified:/.test(l)), v.lines.some((l) => /games columns other than id and date that differ from the backup: none/.test(l)), v.lines.some((l) => /columns other than game_id that differ from the backup: none; briefs still on the old id 0/.test(l))], [0, true, true, true]);
    await s.close(); }
  { const s = await stubRelay({ games: [{ ...HELD_ROW, id: NEW_ID, date: '2026-12-11' }], briefs: movedBriefs });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'emit', backupPath: bp, sqlPath: sp });
    eq('a row under the new id that is not the moved row is refused, not called "already applied"', [r.code, r.lines[0].startsWith('already applied')], [1, false]);
    await s.close(); }
  for (const [name, opts, rx] of [
    ['the old row still there', { games: [HELD_ROW, ...movedGames], briefs: movedBriefs }, /1 rows still carry the old id/],
    ['no row under the new id', { games: [], briefs: movedBriefs }, /0 rows carry the new id/],
    ['the games row moved to the wrong date', { games: [{ ...HELD_ROW, id: NEW_ID, date: '2026-12-11' }], briefs: movedBriefs }, /date is "2026-12-11", not 2026-12-12/],
    ['a games column that changed (the note)', { games: [{ ...HELD_ROW, id: NEW_ID, date: NEW_DATE, note: 'changed' }], briefs: movedBriefs }, /columns of the games row other than id and date differ from the backup: note/],
    ['the brief still on the old id', { games: movedGames, briefs: [BRIEF_ROW, RECAP_ROW] }, /brief game_id is "CFB_2026-12-13_e401874421", not CFB_2026-12-12_e401874421/],
    ['the brief on the old id counted', { games: movedGames, briefs: [BRIEF_ROW, RECAP_ROW] }, /1 briefs still name the old id/],
    ['a brief column that changed (the text)', { games: movedGames, briefs: [{ ...BRIEF_ROW, game_id: NEW_ID, brief_text: 'changed' }, RECAP_ROW] }, /columns of the brief other than game_id differ from the backup: brief_text/],
    ['the brief absent', { games: movedGames, briefs: [RECAP_ROW] }, /0 briefs carry the id/],
    ['the recap changed', { games: movedGames, briefs: [{ ...BRIEF_ROW, game_id: NEW_ID }, { ...RECAP_ROW, game_id: `${ESPN_ID}x` }] }, /the other briefs that carry the event changed/],
  ]) {
    const s = await stubRelay(opts);
    const v = await run({ relay: s.relay, secret: 'good', mode: 'verify', backup });
    eq(`verify fails on ${name}: exit 1`, [v.code, v.lines.some((l) => rx.test(l))], [1, true]);
    await s.close();
  }
  { const s = await stubRelay({ games: movedGames, briefs: movedBriefs });
    for (const b of [null, {}, { row: {} }, { brief: {} }]) { const v = await run({ relay: s.relay, secret: 'good', mode: 'verify', backup: b }); eq(`verify refuses a missing or empty backup ${JSON.stringify(b)}`, [v.code, /--backup must name a backup file/.test(v.lines[0])], [1, true]); }
    await s.close(); }
  { const s = await stubRelay();
    let m = null; try { await run({ relay: s.relay, secret: 'bad', mode: 'emit', backupPath: bp, sqlPath: sp }); } catch (e) { m = e.message; }
    eq('a refused secret throws', /d1 HTTP 401/.test(m ?? ''), true);
    await s.close(); }
  for (const t of ['like', 'post']) {
    const s = await stubRelay({ textCount: t });
    let m = null; try { await run({ relay: s.relay, secret: 'good', mode: 'emit', backupPath: bp, sqlPath: sp }); } catch (e) { m = e.message; }
    eq(`a count that is text (${t}) stops the run`, /not exactly one integer count/.test(m ?? ''), true);
    await s.close();
  }
  { const s = await stubRelay({ badRead: true });
    let m = null; try { await run({ relay: s.relay, secret: 'good', mode: 'plan' }); } catch (e) { m = e.message; }
    eq('a row read that answers no results array throws', /did not answer a results array/.test(m ?? ''), true);
    await s.close(); }
  { let m = null; try { await run({ relay: 'http://127.0.0.1:1', secret: 'x', mode: 'apply' }); } catch (e) { m = e.message; } eq('a mode that is not plan, emit or verify (apply included) is refused', /mode must be plan, emit or verify/.test(m ?? ''), true); }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('rekey-held-cfb-row failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
