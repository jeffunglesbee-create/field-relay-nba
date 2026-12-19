#!/usr/bin/env node
// The APPLY STEP for one tier of the cross-date stub plan, and only that tier: the 140 MLS stubs in `regular_season_games` that the plan says DELETE and whose date is the UTC kickoff day
// of their ESPN-id twin (relation `after-utc`). docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, section "Found 2026-12-19".
//
// What the owner said, and what it does not say. The plan was shown (run 50508529141) and the owner answered "Yes" to: "build the apply step for the 140 UTC-day deletes only, with a fixed
// count of 140 and an anchor check, and leave the other 95 stubs held". That authorises BUILDING this. Running `--apply` is a separate delete on the production archive and waits for the owner's
// word on it. `--plan` reads and validates and writes only a backup file; it deletes nothing.
//
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-delete.mjs --plan
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-delete.mjs --apply --confirm-count 140
//   node scripts/apply-cross-date-stub-delete.mjs --self-test
//
// THE ANCHOR. The 140 ids come from the committed plan record (APPROVED_RECORD), not from a fresh plan: rows of that record with table regular_season_games, action DELETE, relation
// after-utc. The record must say `wrote_nothing: true`, be for MLS, and hold exactly EXPECT such rows. Every one of them must then still be what the plan said, in the LIVE archive, read through
// the planner's own pipeline (census, whole rows, references): the live plan row is still DELETE and after-utc, the twin and both dates are unchanged, the stub still has no ESPN event id, the
// twin still has one, and nothing in briefs, odds_history or game_thread_notes names the stub. ONE failure refuses the whole run (exit 1, nothing written): it never deletes "the ones that still
// check out". Live DELETE/after-utc rows that were NOT in the record are counted and left alone.
//
// THE DELETE is one statement, so it is all or nothing. The ids are written into the SQL as quoted literals (each matched against ID_OK first) because D1 caps a statement at 100 bound values and
// 140 ids would need two statements. It repeats the evidence in its own WHERE: the sport, no ESPN event id, and NOT EXISTS for each blocking table, so a reference that appeared after the read
// stops that row from going. It must change exactly EXPECT rows. The full stub and twin rows are written to outbox/ BEFORE the DELETE (opening_odds and anything else on a stub is lost with it).
//
// Read-back: no approved stub id remains, every twin still exists and is byte-for-byte what it was, the MLS row count fell by exactly EXPECT. change_log rows that name the deleted ids are
// counted before and after and NOT touched (the plan's own decision: the table records changes and does not depend on the row).
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { read as readCensus } from './read-cross-date-stubs.mjs';
import { plan as planAll, candidatesOf, readFull, readRefs, has } from './plan-cross-date-stubs.mjs';

export const TABLE = 'regular_season_games';
export const SPORT_LABEL = 'MLS';
export const EXPECT = 140;
export const RELATION = 'after-utc';
export const APPROVED_RECORD = 'outbox/cross-date-stub-plan-2026-12-19T16-03-45-313Z.json';
export const REFERENCING = ['briefs', 'odds_history', 'game_thread_notes', 'change_log'];
export const BLOCKING = ['briefs', 'odds_history', 'game_thread_notes'];
export const ID_OK = /^[A-Za-z0-9_.:-]+$/;
const CHUNK = 40; // one bind per id on a read; D1 caps a statement at 100

const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const marks = (n) => Array.from({ length: n }, () => '?').join(',');
const stable = (row) => JSON.stringify(row, Object.keys(row).sort());

/** The approved rows: this tier, out of the committed plan record. Throws unless the record is exactly what was approved. */
export function approvedRows(record) {
  if (record === null || typeof record !== 'object' || !Array.isArray(record.rows)) throw new Error('the approved record has no rows');
  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');
  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);
  const rows = record.rows.filter((r) => r.table === TABLE && r.action === 'DELETE' && r.relation === RELATION);
  if (rows.length !== EXPECT) throw new Error(`the approved record holds ${rows.length} rows of this tier, ${EXPECT} expected`);
  const ids = rows.map((r) => r.stub);
  if (new Set(ids).size !== ids.length) throw new Error('the approved stub ids are not distinct');
  for (const r of rows) {
    if (typeof r.stub !== 'string' || !ID_OK.test(r.stub)) throw new Error(`an approved stub id is not a plain id: ${JSON.stringify(r.stub)}`);
    if (typeof r.twin !== 'string' || r.twin === '') throw new Error(`${r.stub}: the approved row names no twin`);
    if (r.twin_table !== TABLE) throw new Error(`${r.stub}: the approved twin is in ${r.twin_table}, not ${TABLE}`);
  }
  return rows;
}

/** The one DELETE. Exactly EXPECT distinct plain ids; the evidence is repeated in its WHERE so a row that changed since the read does not go. */
export function deleteStatement(ids) {
  if (!Array.isArray(ids) || ids.length !== EXPECT) throw new Error(`refusing to build a DELETE for ${Array.isArray(ids) ? ids.length : 'no'} ids; ${EXPECT} expected`);
  if (new Set(ids).size !== ids.length) throw new Error('refusing to build a DELETE with a repeated id');
  if (!ids.every((id) => typeof id === 'string' && ID_OK.test(id))) throw new Error('refusing to build a DELETE with an id that is not a plain id');
  const none = BLOCKING.map((t) => `AND NOT EXISTS (SELECT 1 FROM ${t} WHERE game_id = ${TABLE}.id)`).join(' ');
  return { sql: `DELETE FROM ${TABLE} WHERE id IN (${ids.map((i) => `'${i}'`).join(',')}) AND sport = '${SPORT_LABEL}' AND (espn_event_id IS NULL OR espn_event_id = '') ${none}`, params: [] };
}

/** Every reason the live archive is not what the record approved. An empty list means it is. */
export function problemsOf(approved, live) {
  const p = [];
  const byStub = new Map(live.rows.filter((r) => r.table === TABLE).map((r) => [r.stub, r]));
  for (const a of approved) {
    const r = byStub.get(a.stub);
    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }
    if (r.action !== 'DELETE') p.push(`${a.stub}: the live plan says ${r.action} (${r.reason}), not DELETE`);
    if (r.relation !== RELATION) p.push(`${a.stub}: the live relation is ${r.relation}, not ${RELATION}`);
    if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(`${a.stub}: the live twin is ${r.twin_table}:${r.twin}, the approved twin is ${a.twin}`);
    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(`${a.stub}: the dates moved (${r.stub_date} and ${r.twin_date}; approved ${a.stub_date} and ${a.twin_date})`);
    const stub = live.full.get(`${TABLE}:${a.stub}`);
    const twin = live.full.get(`${TABLE}:${a.twin}`);
    if (stub === undefined || twin === undefined) { p.push(`${a.stub}: a row of the pair was not read back`); continue; }
    if (has(stub.espn_event_id)) p.push(`${a.stub}: it has an ESPN event id (${stub.espn_event_id}), so it is not a stub`);
    if (!has(twin.espn_event_id)) p.push(`${a.stub}: its twin has no ESPN event id`);
    if (stub.sport !== SPORT_LABEL || twin.sport !== SPORT_LABEL) p.push(`${a.stub}: the pair is not ${SPORT_LABEL} (${stub.sport} and ${twin.sport})`);
  }
  return p;
}

/** mode 'plan' reads and backs up; mode 'apply' deletes. Returns { code, lines, artifact }. `deps` holds every read and the one write. */
export async function run({ record, mode, confirm, backupPath, deps }) {
  if (mode !== 'plan' && mode !== 'apply') throw new Error(`mode must be plan or apply, not ${JSON.stringify(mode)}`);
  const lines = [];
  const refused = (what, artifact = {}) => ({ code: 1, lines: [...lines, `REFUSED, nothing was written: ${what}`], artifact: { mode, applied: false, ...artifact } });
  if (mode === 'apply' && confirm !== String(EXPECT)) return refused(`--apply needs --confirm-count ${EXPECT}`);
  const approved = approvedRows(record);
  const ids = approved.map((r) => r.stub);
  const twinIds = [...new Set(approved.map((r) => r.twin))];
  const found = await deps.existing(ids);
  if (found.size === 0) {
    lines.push(`already applied: none of the ${ids.length} approved stubs exists; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, alreadyApplied: true } };
  }
  if (found.size !== ids.length) return refused(`${found.size} of the ${ids.length} approved stubs exist, a partial state that this run does not guess at`, { found: found.size });
  const live = await deps.livePlan();
  const problems = problemsOf(approved, live);
  const approvedSet = new Set(ids);
  const extras = live.rows.filter((r) => r.table === TABLE && r.action === 'DELETE' && r.relation === RELATION && !approvedSet.has(r.stub)).length;
  lines.push(`approved: ${ids.length} stubs (${twinIds.length} distinct twins) from ${APPROVED_RECORD}; live plan rows read: ${live.rows.length}; live DELETE after-utc rows NOT in the record, left alone: ${extras}`);
  if (problems.length > 0) return refused(`${problems.length} problem(s):\n${problems.slice(0, 20).map((x) => `  ${x}`).join('\n')}`, { problems });
  const refsBefore = await deps.refCounts(ids);
  lines.push(`rows in other tables that name the ${ids.length} stubs (game_id), before: ${REFERENCING.map((t) => `${t} ${refsBefore[t]}`).join(', ')}`);
  const blocked = BLOCKING.filter((t) => refsBefore[t] !== 0);
  if (blocked.length > 0) return refused(`${blocked.map((t) => `${t} ${refsBefore[t]}`).join(', ')} now name an approved stub`, { refsBefore });
  const sportBefore = await deps.sportCount();
  const stubRows = ids.map((id) => live.full.get(`${TABLE}:${id}`));
  const twinRows = twinIds.map((id) => live.full.get(`${TABLE}:${id}`));
  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts: new Date().toISOString(), mode, table: TABLE, count: ids.length, approved_record: APPROVED_RECORD, stubs: stubRows, twins: twinRows }, null, 2));
  lines.push(`${SPORT_LABEL} rows in ${TABLE}: ${sportBefore}; ${ids.length} stubs and ${twinIds.length} twins read whole${backupPath === undefined ? '' : ` and written to ${backupPath}`}`);
  if (mode === 'plan') {
    lines.push(`plan only: ${ids.length} approved stubs validated against the live archive; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, refsBefore, sportBefore, extras } };
  }
  const changes = await deps.del(deleteStatement(ids));
  lines.push(`DELETE changed ${changes} rows`);
  const failed = (what) => ({ code: 1, lines: [...lines, `FAILED: ${what}`], artifact: { mode, applied: true, changes, refsBefore, sportBefore } });
  if (changes !== EXPECT) return failed(`the DELETE changed ${changes} rows, ${EXPECT} expected`);
  const left = await deps.existing(ids);
  if (left.size !== 0) return failed(`${left.size} approved stubs still exist after the DELETE`);
  const twinsNow = await deps.rowsOf(twinIds);
  if (twinsNow.length !== twinIds.length) return failed(`${twinIds.length - twinsNow.length} of the ${twinIds.length} twins are gone`);
  const was = new Map(twinRows.map((r) => [r.id, stable(r)]));
  const changedTwins = twinsNow.filter((r) => was.get(r.id) !== stable(r));
  if (changedTwins.length > 0) return failed(`${changedTwins.length} twins differ from what was read before the DELETE (${changedTwins.slice(0, 3).map((r) => r.id).join(', ')})`);
  const sportAfter = await deps.sportCount();
  if (sportAfter !== sportBefore - EXPECT) return failed(`${SPORT_LABEL} rows went from ${sportBefore} to ${sportAfter}, a fall of ${sportBefore - sportAfter}, not ${EXPECT}`);
  const refsAfter = await deps.refCounts(ids);
  lines.push(`read-back: no approved stub remains; ${twinIds.length} twins present and unchanged; ${SPORT_LABEL} rows ${sportBefore} -> ${sportAfter}`);
  lines.push(`rows in other tables that name the deleted ids (game_id), after: ${REFERENCING.map((t) => `${t} ${refsAfter[t]}`).join(', ')} (not touched)`);
  lines.push(`applied: ${changes} rows deleted; backup ${backupPath}`);
  return { code: 0, lines, artifact: { mode, applied: true, changes, refsBefore, refsAfter, sportBefore, sportAfter, extras } };
}

// ---------------------------------------------------------------- the relay: reads are SELECT only; the one write must be the statement deleteStatement builds
const DELETE_SHAPE = /^DELETE FROM regular_season_games WHERE id IN \('[A-Za-z0-9_.:-]+'(,'[A-Za-z0-9_.:-]+')*\) AND sport = 'MLS' AND \(espn_event_id IS NULL OR espn_event_id = ''\) AND NOT EXISTS \(SELECT 1 FROM briefs WHERE game_id = regular_season_games\.id\) AND NOT EXISTS \(SELECT 1 FROM odds_history WHERE game_id = regular_season_games\.id\) AND NOT EXISTS \(SELECT 1 FROM game_thread_notes WHERE game_id = regular_season_games\.id\)$/;

async function call(relay, secret, q) {
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON`); }
  if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);
  return body;
}

export async function select(relay, secret, q) {
  if (!/^SELECT /.test(q.sql)) throw new Error('a read must be a SELECT');
  const body = await call(relay, secret, q);
  if (!Array.isArray(body.results)) throw new Error('the read did not answer a results array');
  return body.results;
}

export async function write(relay, secret, q) {
  if (!DELETE_SHAPE.test(q.sql) || !Array.isArray(q.params) || q.params.length !== 0) throw new Error('the only write this script sends is the DELETE that deleteStatement builds');
  const body = await call(relay, secret, q);
  const changes = body.meta === null || body.meta === undefined ? undefined : body.meta.changes;
  if (!Number.isInteger(changes)) throw new Error('the DELETE did not answer an integer change count');
  return changes;
}

export function liveDeps(relay, secret) {
  const sel = (sql, params) => select(relay, secret, { sql, params });
  return {
    existing: async (ids) => {
      const out = new Set();
      for (const part of chunks(ids, CHUNK)) for (const r of await sel(`SELECT id FROM ${TABLE} WHERE id IN (${marks(part.length)})`, part)) out.add(r.id);
      return out;
    },
    rowsOf: async (ids) => {
      const out = [];
      for (const part of chunks(ids, CHUNK)) out.push(...await sel(`SELECT * FROM ${TABLE} WHERE id IN (${marks(part.length)})`, part));
      return out;
    },
    refCounts: async (ids) => {
      const out = {};
      for (const t of REFERENCING) {
        out[t] = 0;
        for (const part of chunks(ids, CHUNK)) {
          const rows = await sel(`SELECT COUNT(*) AS n FROM ${t} WHERE game_id IN (${marks(part.length)})`, part);
          if (rows.length !== 1 || !Number.isInteger(rows[0].n)) throw new Error(`${t} reference count was not one integer`);
          out[t] += rows[0].n;
        }
      }
      return out;
    },
    sportCount: async (sport = SPORT_LABEL) => {
      const rows = await sel(`SELECT COUNT(*) AS n FROM ${TABLE} WHERE sport = ?`, [sport]);
      if (rows.length !== 1 || !Number.isInteger(rows[0].n)) throw new Error('the sport count was not one integer');
      return rows[0].n;
    },
    livePlan: async () => {
      const census = await readCensus({ relay, secret, sport: SPORT_LABEL });
      const cands = candidatesOf(census.rows);
      const { full } = await readFull(relay, secret, cands);
      const refs = await readRefs(relay, secret, cands.map((c) => c.id));
      return { rows: planAll(census.rows, full, refs).rows, full };
    },
    del: (q) => write(relay, secret, q),
  };
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--plan') ? 'plan' : undefined;
  if (mode === undefined) { console.error('--plan or --apply is required'); process.exit(1); }
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) { console.error('RELAY_SHARED_SECRET is not set'); process.exit(1); }
  const relay = process.env.RELAY_URL ?? 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const record = JSON.parse(fs.readFileSync(arg('--record') ?? APPROVED_RECORD, 'utf8'));
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync('outbox', { recursive: true });
  const backupPath = `outbox/apply-cross-date-stub-delete-backup-${mode}-${stamp}.json`;
  const res = await run({ record, mode, confirm: arg('--confirm-count'), backupPath, deps: liveDeps(relay, secret) });
  for (const l of res.lines) console.log(l);
  fs.writeFileSync(`outbox/apply-cross-date-stub-delete-${mode}-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), code: res.code, lines: res.lines, ...res.artifact }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, res.lines.map((l) => `- ${l}`).join('\n') + '\n');
  process.exit(res.code);
}

// ---------------------------------------------------------------- self-test: the pure parts, then the whole run against an in-memory archive, then the HTTP helpers against a stub relay
async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const threw = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };
  // a broken copy must fail an assertion, not crash the test: every call that a mutant could make throw goes through one of these
  const val = async (f) => { try { return await f(); } catch (e) { return `THREW ${e.message}`; } };
  const valSync = (f) => { try { return f(); } catch (e) { return `THREW ${e.message}`; } };
  const runSafe = async (args) => { try { return await run(args); } catch (e) { return { code: 99, lines: [`THREW ${e.message}`], artifact: {} }; } };
  const GUARDS = ['briefs', 'odds_history', 'game_thread_notes']; // spelled out here so a change to BLOCKING cannot change what is tested
  const tmp = fs.mkdtempSync('/tmp/apply-cross-date-');
  const bk = (name) => `${tmp}/${name}.json`;
  const sid = (i) => `2026-08-02-mls-s${i}-t${i}`;
  const tid = (i) => `FIFA World Cup 2026_2026-08-01_club${i}_club${i + 1}`;
  const planRow = (i, extra = {}) => ({ table: TABLE, stub: sid(i), twin: tid(i % 100), twin_table: TABLE, stub_date: '2026-08-02', twin_date: '2026-08-01', relation: RELATION, action: 'DELETE', reason: 'the stub holds nothing the twin lacks and nothing points at it', ...extra });
  const stubRowOf = (i) => ({ id: sid(i), sport: SPORT_LABEL, espn_event_id: null, home: `Club${i}`, away: `Club${i + 1}`, date: '2026-08-02', opening_odds: null });
  const twinRowOf = (i) => ({ id: tid(i), sport: SPORT_LABEL, espn_event_id: `7${String(i).padStart(5, '0')}`, home: `Club${i}`, away: `Club${i + 1}`, date: '2026-08-01', start_time: '2026-08-02T00:30Z', opening_odds: '{"h":-110}' });
  const approvedRowsList = Array.from({ length: EXPECT }, (_, i) => planRow(i));
  const noise = [
    planRow(500, { stub: 'hold-1', action: 'HOLD', reason: 'postseason stub' }),
    planRow(501, { stub: 'before-1', relation: 'before' }),
    planRow(502, { stub: 'fill-1', relation: 'before', action: 'FILL-THEN-DELETE' }),
    planRow(503, { stub: 'ps-1', table: 'postseason_games' }),
  ];
  const record = { ts: 'x', sport: SPORT_LABEL, wrote_nothing: true, rows: [...noise, ...approvedRowsList] };
  // ---- approvedRows
  eq('approvedRows: only this tier, in order, and exactly EXPECT', valSync(() => approvedRows(record).map((r) => r.stub)), approvedRowsList.map((r) => r.stub));
  eq('approvedRows: a HOLD, a before-tier DELETE, a FILL and a postseason row are not the tier', valSync(() => approvedRows(record).some((r) => ['hold-1', 'before-1', 'fill-1', 'ps-1'].includes(r.stub))), false);
  eq('approvedRows: 139 rows of the tier is not 140', await threw(() => approvedRows({ ...record, rows: record.rows.slice(0, -1) })), `the approved record holds ${EXPECT - 1} rows of this tier, ${EXPECT} expected`);
  eq('approvedRows: 141 rows of the tier is not 140', await threw(() => approvedRows({ ...record, rows: [...record.rows, planRow(900)] })), `the approved record holds ${EXPECT + 1} rows of this tier, ${EXPECT} expected`);
  eq('approvedRows: a record that is not a plan is refused', await threw(() => approvedRows({ ...record, wrote_nothing: false })), 'the approved record does not say wrote_nothing: true, so it is not a plan');
  eq('approvedRows: another sport is refused', await threw(() => approvedRows({ ...record, sport: 'NBA' })), 'the approved record is for "NBA", not MLS');
  eq('approvedRows: a repeated stub id is refused', await threw(() => approvedRows({ ...record, rows: [...noise, ...approvedRowsList.slice(1), planRow(1)] })), 'the approved stub ids are not distinct');
  eq('approvedRows: an id with a quote is refused', /not a plain id/.test(await threw(() => approvedRows({ ...record, rows: [...noise, ...approvedRowsList.slice(1), planRow(0, { stub: "x'; DROP TABLE y; --" })] })) ?? ''), true);
  eq('approvedRows: a row with no twin is refused', /names no twin/.test(await threw(() => approvedRows({ ...record, rows: [...noise, ...approvedRowsList.slice(1), planRow(0, { twin: '' })] })) ?? ''), true);
  eq('approvedRows: a twin in the other table is refused', /not regular_season_games/.test(await threw(() => approvedRows({ ...record, rows: [...noise, ...approvedRowsList.slice(1), planRow(0, { twin_table: 'postseason_games' })] })) ?? ''), true);
  eq('approvedRows: no rows at all is refused', await threw(() => approvedRows({ wrote_nothing: true, sport: SPORT_LABEL })), 'the approved record has no rows');
  const real = (() => { try { return JSON.parse(fs.readFileSync(APPROVED_RECORD, 'utf8')); } catch (e) { return { error: e.message }; } })();
  const realRows = (() => { try { return approvedRows(real); } catch (e) { return []; } })();
  eq('the committed approved record is this tier of exactly 140, every id plain', [realRows.length, realRows.every((r) => ID_OK.test(r.stub)), real.wrote_nothing, real.sport], [EXPECT, true, true, SPORT_LABEL]);
  // ---- deleteStatement
  const ids = approvedRowsList.map((r) => r.stub);
  const st = (() => { try { return deleteStatement(ids); } catch (e) { return { sql: `THREW ${e.message}`, params: [] }; } })();
  eq('deleteStatement: names the table, the sport and the missing ESPN id', [st.sql.startsWith(`DELETE FROM ${TABLE} WHERE id IN ('`), st.sql.includes(`AND sport = '${SPORT_LABEL}'`), st.sql.includes("(espn_event_id IS NULL OR espn_event_id = '')")], [true, true, true]);
  eq('deleteStatement: every blocking table is a NOT EXISTS', GUARDS.every((t) => st.sql.includes(`AND NOT EXISTS (SELECT 1 FROM ${t} WHERE game_id = ${TABLE}.id)`)), true);
  eq('deleteStatement: change_log is not a blocker', st.sql.includes('FROM change_log'), false);
  eq('deleteStatement: all 140 ids, each quoted once, and no bound values', [(st.sql.match(/'[^']+'/g) ?? []).filter((x) => ids.includes(x.slice(1, -1))).length, st.params], [EXPECT, []]);
  eq('deleteStatement: it matches the shape the relay helper accepts', DELETE_SHAPE.test(st.sql), true);
  eq('deleteStatement: 139 ids are refused', await threw(() => deleteStatement(ids.slice(1))), `refusing to build a DELETE for ${EXPECT - 1} ids; ${EXPECT} expected`);
  eq('deleteStatement: 141 ids are refused', /refusing to build a DELETE for 141/.test(await threw(() => deleteStatement([...ids, 'x-1'])) ?? ''), true);
  eq('deleteStatement: a repeated id is refused', await threw(() => deleteStatement([...ids.slice(1), ids[1]])), 'refusing to build a DELETE with a repeated id');
  eq('deleteStatement: an id with a quote is refused', await threw(() => deleteStatement([...ids.slice(1), "a'b"])), 'refusing to build a DELETE with an id that is not a plain id');
  eq('deleteStatement: not an array is refused', /refusing to build a DELETE for no ids/.test(await threw(() => deleteStatement('abc')) ?? ''), true);
  // ---- the in-memory archive
  const world = (o = {}) => {
    const state = { rows: new Map(), refs: { briefs: new Map(), odds_history: new Map(), game_thread_notes: new Map(), change_log: new Map() }, events: [], deletes: 0, plan: undefined };
    for (let i = 0; i < EXPECT; i++) state.rows.set(sid(i), stubRowOf(i));
    for (let i = 0; i < 100; i++) state.rows.set(tid(i), twinRowOf(i));
    for (let i = 0; i < 60; i++) state.rows.set(`other-mls-${i}`, { id: `other-mls-${i}`, sport: SPORT_LABEL, espn_event_id: `9${i}`, home: 'A', away: 'B' });
    for (let i = 0; i < 25; i++) state.rows.set(`other-nba-${i}`, { id: `other-nba-${i}`, sport: 'NBA', espn_event_id: `8${i}` });
    state.plan = [...noise, ...approvedRowsList.map((r) => ({ ...r }))];
    if (o.extraLive) state.plan.push(planRow(700, { stub: 'new-live-after-utc' }));
    return state;
  };
  const depsOf = (state, o = {}) => ({
    existing: async (list) => new Set(list.filter((i) => state.rows.has(i))),
    rowsOf: async (list) => list.filter((i) => state.rows.has(i)).map((i) => ({ ...state.rows.get(i) })),
    refCounts: async (list) => Object.fromEntries(Object.keys(state.refs).map((t) => [t, list.reduce((a, i) => a + (state.refs[t].has(i) ? state.refs[t].get(i) : 0), 0)])),
    sportCount: async () => [...state.rows.values()].filter((r) => r.sport === SPORT_LABEL).length,
    livePlan: async () => { state.events.push('livePlan'); return { rows: state.plan.map((r) => ({ ...r })), full: new Map([...state.rows.entries()].map(([k, v]) => [`${TABLE}:${k}`, { ...v }])) }; },
    del: async (q) => {
      state.events.push(`del:${fs.existsSync(state.backup ?? '/nonexistent') ? 'backup-present' : 'no-backup'}`);
      state.deletes++;
      if (o.beforeDelete) o.beforeDelete(state);
      const list = [...q.sql.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((x) => x !== SPORT_LABEL && x !== '');
      let gone = 0;
      for (const i of list) {
        const r = state.rows.get(i);
        if (r === undefined || o.deleteNothing) continue;
        if (r.espn_event_id !== null && r.espn_event_id !== '') continue;
        if (GUARDS.some((t) => (state.refs[t].get(i) ?? 0) > 0)) continue;
        state.rows.delete(i); gone++;
      }
      if (o.alsoDeleteTwin) { state.rows.delete(tid(3)); gone++; }
      if (o.alterTwin) state.rows.set(tid(4), { ...state.rows.get(tid(4)), opening_odds: null });
      if (o.alsoDeleteOther) { state.rows.delete('other-mls-1'); }
      return o.lie ?? gone;
    },
  });
  const go = async (o = {}, mode = 'apply', confirm = String(EXPECT), rec = record) => {
    const state = world(o); state.backup = bk(`b${n}`);
    const res = await runSafe({ record: rec, mode, confirm: mode === 'apply' ? confirm : undefined, backupPath: state.backup, deps: depsOf(state, o) });
    return { state, res };
  };
  const stubsLeft = (state) => ids.filter((i) => state.rows.has(i)).length;
  const first = await go();
  eq('apply: exit 0, 140 deleted, none of them left', [first.res.code, first.res.artifact.changes, stubsLeft(first.state)], [0, EXPECT, 0]);
  eq('apply: the rows it was not asked about are all still there', [first.state.rows.size, [...first.state.rows.keys()].filter((k) => k.startsWith('other-')).length, [...first.state.rows.keys()].filter((k) => k.startsWith('FIFA')).length], [100 + 85, 85, 100]);
  eq('apply: the MLS count fell by exactly 140 and says so', [first.res.artifact.sportBefore - first.res.artifact.sportAfter, first.res.lines.some((l) => /read-back: no approved stub remains; 100 twins present and unchanged/.test(l))], [EXPECT, true]);
  eq('apply: the backup existed when the DELETE was sent', first.state.events, ['livePlan', 'del:backup-present']);
  const bak = JSON.parse(fs.readFileSync(first.state.backup, 'utf8'));
  eq('apply: the backup holds all 140 stubs and the 100 distinct twins, whole', [bak.stubs.length, bak.twins.length, bak.stubs.every((r) => r.espn_event_id === null), bak.twins.every((r) => r.opening_odds === '{"h":-110}'), bak.approved_record], [EXPECT, 100, true, true, APPROVED_RECORD]);
  eq('apply: its own plan lines carry the counts', [first.res.lines[0].includes('140 stubs (100 distinct twins)'), first.res.lines[0].includes('NOT in the record, left alone: 0')], [true, true]);
  const dry = await go({}, 'plan');
  eq('plan: exit 0, nothing deleted, no DELETE sent, the backup is written', [dry.res.code, stubsLeft(dry.state), dry.state.deletes, fs.existsSync(dry.state.backup)], [0, EXPECT, 0, true]);
  eq('plan: it needs no --confirm-count', dry.res.lines.at(-1), 'plan only: 140 approved stubs validated against the live archive; nothing was written');
  const noConfirm = await go({}, 'apply', null);
  eq('apply without --confirm-count is refused before anything is read', [noConfirm.res.code, noConfirm.state.events, noConfirm.state.deletes], [1, [], 0]);
  const wrongConfirm = await go({}, 'apply', '139');
  eq('apply with the wrong --confirm-count is refused', [wrongConfirm.res.code, wrongConfirm.state.deletes], [1, 0]);
  const extra = await go({ extraLive: true });
  eq('a live DELETE row that is not in the record is counted and left alone', [extra.res.code, extra.res.lines[0].includes('NOT in the record, left alone: 1'), extra.res.artifact.changes], [0, true, EXPECT]);
  eq('an extra live row does not change which 140 were deleted', ids.filter((i) => !extra.state.rows.has(i)).length, EXPECT);
  const again = await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('again'), deps: depsOf(first.state) });
  eq('run again on the applied archive: already applied, exit 0, nothing sent', [again.code, again.artifact.alreadyApplied, first.state.deletes], [0, true, 1]);
  const partialState = world(); for (let i = 0; i < 10; i++) partialState.rows.delete(sid(i));
  const partial = await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('partial'), deps: depsOf(partialState) });
  eq('130 of 140 stubs present: refused as a partial state, nothing sent', [partial.code, /130 of the 140 approved stubs exist/.test(partial.lines.at(-1)), partialState.deletes], [1, true, 0]);
  const heldNow = world(); heldNow.plan = heldNow.plan.map((r) => (r.stub === sid(5) ? { ...r, action: 'HOLD', reason: 'pointed at by odds_history 1' } : r));
  const heldRes = await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('held'), deps: depsOf(heldNow) });
  eq('one approved stub is HOLD in the live plan: the WHOLE run is refused, not the other 139 applied', [heldRes.code, heldNow.deletes, heldNow.rows.has(sid(0)), /1 problem/.test(heldRes.lines.at(-1))], [1, 0, true, true]);
  const missingPlan = world(); missingPlan.plan = missingPlan.plan.filter((r) => r.stub !== sid(6));
  eq('an approved stub the live plan no longer lists is refused', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('mp'), deps: depsOf(missingPlan) })).code, missingPlan.deletes], [1, 0]);
  const rel = world(); rel.plan = rel.plan.map((r) => (r.stub === sid(7) ? { ...r, relation: 'before' } : r));
  eq('an approved stub whose live relation is not after-utc is refused', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('rel'), deps: depsOf(rel) })).code, rel.deletes], [1, 0]);
  const twinMoved = world(); twinMoved.plan = twinMoved.plan.map((r) => (r.stub === sid(8) ? { ...r, twin: tid(99) } : r));
  eq('an approved stub whose live twin is another row is refused', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('tm'), deps: depsOf(twinMoved) })).code, twinMoved.deletes], [1, 0]);
  const dateMoved = world(); dateMoved.plan = dateMoved.plan.map((r) => (r.stub === sid(9) ? { ...r, stub_date: '2026-08-03' } : r));
  eq('an approved stub whose date moved is refused', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('dm'), deps: depsOf(dateMoved) })).code, dateMoved.deletes], [1, 0]);
  const twinDateMoved = world(); twinDateMoved.plan = twinDateMoved.plan.map((r) => (r.stub === sid(10) ? { ...r, twin_date: '2026-07-31' } : r));
  eq('an approved stub whose twin date moved is refused', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('tdm'), deps: depsOf(twinDateMoved) })).code, twinDateMoved.deletes], [1, 0]);
  const gotId = world(); gotId.rows.set(sid(11), { ...gotId.rows.get(sid(11)), espn_event_id: '555' });
  eq('a stub that has gained an ESPN event id is refused', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('gi'), deps: depsOf(gotId) })).code, gotId.deletes], [1, 0]);
  const twinNoId = world(); twinNoId.rows.set(tid(12), { ...twinNoId.rows.get(tid(12)), espn_event_id: null });
  eq('a twin that has no ESPN event id is refused', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('tn'), deps: depsOf(twinNoId) })).code, twinNoId.deletes], [1, 0]);
  const otherSport = world(); otherSport.rows.set(sid(13), { ...otherSport.rows.get(sid(13)), sport: 'NBA' });
  eq('a pair that is not MLS is refused', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('os'), deps: depsOf(otherSport) })).code, otherSport.deletes], [1, 0]);
  const unread = world(); const full0 = depsOf(unread).livePlan; const depsUnread = { ...depsOf(unread), livePlan: async () => { const p = await full0(); p.full.delete(`${TABLE}:${tid(14)}`); return p; } };
  eq('a twin that was not read back is refused, not assumed fine', [(await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('ur'), deps: depsUnread })).code, unread.deletes], [1, 0]);
  for (const t of GUARDS) {
    const w = world(); w.refs[t].set(sid(15), 1);
    const r = await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk(`ref-${t}`), deps: depsOf(w) });
    eq(`${t} naming an approved stub refuses the run before any DELETE`, [r.code, w.deletes, new RegExp(`${t} 1 now name an approved stub`).test(r.lines.at(-1))], [1, 0, true]);
  }
  const cl = world(); cl.refs.change_log.set(sid(16), 3); cl.refs.change_log.set(sid(17), 4);
  const clRes = await runSafe({ record, mode: 'apply', confirm: '140', backupPath: bk('cl'), deps: depsOf(cl) });
  eq('change_log rows do not block, are counted before and after, and are not touched', [clRes.code, clRes.artifact.refsBefore.change_log, clRes.artifact.refsAfter.change_log], [0, 7, 7]);
  const race = await go({ beforeDelete: (s) => s.refs.odds_history.set(sid(18), 1) });
  eq('a reference that appears just before the DELETE stops that row: 139 changed, FAILED, exit 1', [race.res.code, race.res.artifact.changes, /FAILED: the DELETE changed 139 rows, 140 expected/.test(race.res.lines.at(-1)), race.state.rows.has(sid(18))], [1, 139, true, true]);
  const nothing = await go({ deleteNothing: true });
  eq('a DELETE that changes 0 rows is FAILED', [nothing.res.code, /changed 0 rows, 140 expected/.test(nothing.res.lines.at(-1))], [1, true]);
  const lie = await go({ deleteNothing: true, lie: EXPECT });
  eq('a DELETE that claims 140 changes and removed nothing is caught by the read-back', [lie.res.code, /140 approved stubs still exist after the DELETE/.test(lie.res.lines.at(-1))], [1, true]);
  const lostTwin = await go({ alsoDeleteTwin: true, lie: EXPECT });
  eq('a DELETE that also removed a twin is caught', [lostTwin.res.code, /1 of the 100 twins are gone/.test(lostTwin.res.lines.at(-1))], [1, true]);
  const changedTwin = await go({ alterTwin: true });
  eq('a twin changed by the DELETE is caught byte for byte', [changedTwin.res.code, /1 twins differ from what was read before the DELETE \(/.test(changedTwin.res.lines.at(-1))], [1, true]);
  const otherGone = await go({ alsoDeleteOther: true });
  eq('a DELETE that took another MLS row with it is caught by the sport count', [otherGone.res.code, /fall of 141, not 140/.test(otherGone.res.lines.at(-1))], [1, true]);
  eq('run: a mode that is neither plan nor apply throws', await threw(() => run({ record, mode: 'go', deps: depsOf(world()) })), 'mode must be plan or apply, not "go"');
  // ---- liveDeps against a stub relay that holds the archive: chunking, the bind cap, the sums across chunks
  const lw = world(); lw.refs.briefs.set(sid(0), 2); lw.refs.briefs.set(sid(139), 3); lw.refs.change_log.set(sid(70), 5);
  const lseen = [];
  const lserver = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); lseen.push(j);
      res.writeHead(200, { 'content-type': 'application/json' });
      if ((j.params ?? []).length > 100) { res.end(JSON.stringify({ success: false, error: 'too many bound values' })); return; }
      let m;
      if ((m = /^SELECT id FROM regular_season_games WHERE id IN/.exec(j.sql))) { res.end(JSON.stringify({ success: true, results: j.params.filter((i) => lw.rows.has(i)).map((id) => ({ id })) })); return; }
      if ((m = /^SELECT \* FROM regular_season_games WHERE id IN/.exec(j.sql))) { res.end(JSON.stringify({ success: true, results: j.params.filter((i) => lw.rows.has(i)).map((i) => ({ ...lw.rows.get(i) })) })); return; }
      if (/^SELECT COUNT\(\*\) AS n FROM \w+ WHERE game_id IN/.test(j.sql) && j.params.includes('bad-count-id')) { res.end(JSON.stringify({ success: true, results: [{ n: '3' }] })); return; }
      if (/WHERE sport = \?/.test(j.sql) && j.params[0] === 'BADSPORT') { res.end(JSON.stringify({ success: true, results: [{ n: 'x' }] })); return; }
      if ((m = /^SELECT COUNT\(\*\) AS n FROM (\w+) WHERE game_id IN/.exec(j.sql))) { res.end(JSON.stringify({ success: true, results: [{ n: j.params.reduce((a, i) => a + (lw.refs[m[1]].has(i) ? lw.refs[m[1]].get(i) : 0), 0) }] })); return; }
      if (/^SELECT COUNT\(\*\) AS n FROM regular_season_games WHERE sport = \?/.test(j.sql)) { res.end(JSON.stringify({ success: true, results: [{ n: [...lw.rows.values()].filter((r) => r.sport === j.params[0]).length }] })); return; }
      res.end(JSON.stringify({ success: false, error: 'stub: unexpected statement' }));
    });
  });
  await new Promise((r) => lserver.listen(0, '127.0.0.1', r));
  const ld = liveDeps(`http://127.0.0.1:${lserver.address().port}`, 'good');
  const ex = await val(() => ld.existing(ids));
  eq('liveDeps.existing: all 140 ids found across chunks, no statement over the bind cap', [ex.size, lseen.filter((q) => /^SELECT id FROM/.test(q.sql)).length, Math.max(...lseen.map((q) => q.params.length))], [EXPECT, 4, 40]);
  const twinList = [...new Set(approvedRowsList.map((r) => r.twin))];
  const rof = await val(() => ld.rowsOf(twinList));
  eq('liveDeps.rowsOf: every twin comes back whole, from three chunks', [Array.isArray(rof) ? rof.length : rof, Array.isArray(rof) && rof.every((r) => r.opening_odds === '{"h":-110}')], [100, true]);
  const rc = await val(() => ld.refCounts(ids));
  eq('liveDeps.refCounts: references in the first and the last chunk are both summed, per table', [rc.briefs, rc.change_log, rc.odds_history, rc.game_thread_notes], [5, 5, 0, 0]);
  eq('liveDeps.sportCount: the MLS count only', await val(() => ld.sportCount()), EXPECT + 100 + 60);
  eq('liveDeps.existing: an id that is not there is not found', (await val(() => ld.existing(['nope-1']))).size, 0);
  eq('liveDeps.refCounts: a count that is not an integer throws, it is not a number', await threw(() => ld.refCounts(['bad-count-id'])), 'briefs reference count was not one integer');
  eq('liveDeps.sportCount: a count that is not an integer throws', await threw(() => ld.sportCount('BADSPORT')), 'the sport count was not one integer');
  await new Promise((r) => lserver.close(r));
  // ---- the relay helpers, against a stub relay
  const seen = [];
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); seen.push({ ...j, secret: req.headers['x-field-relay'] });
      if (req.headers['x-field-relay'] !== 'good') { res.writeHead(401); res.end('{"error":"no"}'); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      if (/^SELECT /.test(j.sql)) { res.end(JSON.stringify({ success: true, results: /BADSHAPE/.test(j.sql) ? 'not-an-array' : [{ id: 'a' }] })); return; }
      if (/^DELETE /.test(j.sql)) { res.end(JSON.stringify(j.sql.includes("'" + sid(0) + "'") && !seenFail.on ? { success: true, results: [], meta: { changes: EXPECT } } : { success: true, results: [], meta: { changes: 'x' } })); return; }
      res.end('{"success":false}');
    });
  });
  const seenFail = { on: false };
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  eq('select: sends the secret header and returns the rows', [(await val(() => select(url, 'good', { sql: 'SELECT id FROM t', params: [] })))?.length, seen.at(-1)?.secret], [1, 'good']);
  const before = seen.length;
  eq('select: a statement that is not a SELECT is refused before it is sent', [await threw(() => select(url, 'good', { sql: `DELETE FROM ${TABLE} WHERE 1=1`, params: [] })), seen.length], ['a read must be a SELECT', before]);
  eq('select: a refused secret throws, it is not an empty answer', await threw(() => select(url, 'bad', { sql: 'SELECT 1', params: [] })), 'd1 HTTP 401');
  eq('select: an answer with no results array throws', await threw(() => select(url, 'good', { sql: 'SELECT BADSHAPE', params: [] })), 'the read did not answer a results array');
  eq('write: the exact DELETE is sent with the secret and its change count comes back', [await val(() => write(url, 'good', st)), seen.at(-1)?.secret, seen.at(-1)?.sql === st.sql], [EXPECT, 'good', true]);
  const sent = seen.length;
  for (const [what, q] of [['a DELETE on another table', { sql: `DELETE FROM briefs WHERE id IN ('a')`, params: [] }], ['an UPDATE', { sql: `UPDATE ${TABLE} SET home = 'x'`, params: [] }], ['a DELETE with no WHERE', { sql: `DELETE FROM ${TABLE}`, params: [] }], ['the right DELETE with a bound value', { sql: st.sql, params: ['x'] }], ['a SELECT', { sql: 'SELECT 1', params: [] }], ['a DELETE for another sport', { sql: st.sql.replace(`sport = '${SPORT_LABEL}'`, "sport = 'NBA'"), params: [] }], ['a DELETE with the ESPN-id guard removed', { sql: st.sql.replace(" AND (espn_event_id IS NULL OR espn_event_id = '')", ''), params: [] }], ['a DELETE with no NOT EXISTS', { sql: st.sql.replace(/AND NOT EXISTS.*$/, ''), params: [] }], ['a DELETE without the briefs guard', { sql: st.sql.replace(' AND NOT EXISTS (SELECT 1 FROM briefs WHERE game_id = regular_season_games.id)', ''), params: [] }], ['a DELETE without the odds_history guard', { sql: st.sql.replace(' AND NOT EXISTS (SELECT 1 FROM odds_history WHERE game_id = regular_season_games.id)', ''), params: [] }], ['a DELETE without the game_thread_notes guard', { sql: st.sql.replace(' AND NOT EXISTS (SELECT 1 FROM game_thread_notes WHERE game_id = regular_season_games.id)', ''), params: [] }], ['a DELETE with an OR 1=1 appended', { sql: `${st.sql} OR 1=1`, params: [] }]]) {
    eq(`write: ${what} is refused before it is sent`, [await threw(() => write(url, 'good', q)), seen.length], ['the only write this script sends is the DELETE that deleteStatement builds', sent]);
  }
  eq('write: a refused secret throws', await threw(() => write(url, 'bad', st)), 'd1 HTTP 401');
  seenFail.on = true;
  eq('write: a non-integer change count throws, it is not zero', await threw(() => write(url, 'good', st)), 'the DELETE did not answer an integer change count');
  await new Promise((r) => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('apply-cross-date-stub-delete failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
