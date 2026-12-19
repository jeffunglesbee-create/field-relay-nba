#!/usr/bin/env node
// The APPLY STEP for the second tier of the cross-date stub plan, and only that tier: the 29 MLS stubs in `regular_season_games` that the plan says DELETE and that are dated ONE DAY BEFORE
// their ESPN-id twin (relation `before`). docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, section "Found 2026-12-19". The first tier (the 140 dated the UTC kickoff day) was applied by
// scripts/apply-cross-date-stub-delete.mjs, whose relay helpers and live reads this file imports unchanged. The 4 FILL-THEN-DELETE stubs of this relation are NOT in it: they need the twin's
// opening_odds written first, which is an UPDATE and a different kind of write, so they stay held.
//
// What the owner said, and what it does not say. After the evidence check (run 50513796290: 33 of 33 stubs with no second ESPN-id row of the same two clubs within 3 days, 33 of 33 the day before
// the twin's Eastern date, 33 of 33 created on one day) the owner answered "Yes" to: "build the apply step for the 29 delete-only stubs of the 'a day before the twin' tier, with a fixed count of 29 and
// the same anchor check, without running it". That authorises BUILDING this. Running `--apply` is a separate delete on the production archive and waits for the owner's word on it.
//
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-delete-day-before.mjs --plan
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-delete-day-before.mjs --apply --confirm-count 29
//   node scripts/apply-cross-date-stub-delete-day-before.mjs --self-test
//
// THE ANCHOR is the first tier's, with the same refusal rule (ONE failure refuses the whole run, nothing written): the 29 ids come from the committed plan record (table regular_season_games,
// action DELETE, relation before; wrote_nothing true; MLS; exactly EXPECT rows), and each is re-checked against the LIVE archive through the planner's pipeline (still DELETE and `before`, same twin
// and dates, the stub has no ESPN event id and the twin has one, nothing in briefs, odds_history or game_thread_notes names the stub). This tier's own evidence is re-read live too, by
// scripts/check-before-tier-stubs.mjs, because the plan's only evidence for it is the one-day offset: no other ESPN-id row of the same two clubs within 3 days of the stub, the twin's date is its
// Eastern date, the stub is the day before it, and the stub was created on CREATED_DAY.
//
// THE DELETE is one statement (all or nothing), the same builder as the first tier's with a count of 29, repeating the sport, the missing ESPN id and a NOT EXISTS per blocking table. It must change
// exactly EXPECT rows. The full stub and twin rows are written before it. Read-back: no approved stub remains, every twin is present and byte-for-byte unchanged, the MLS row count fell by EXPECT.
// change_log rows are counted before and after and not touched.
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { has } from './plan-cross-date-stubs.mjs';
import { liveDeps, write, TABLE, SPORT_LABEL, REFERENCING, BLOCKING, ID_OK } from './apply-cross-date-stub-delete.mjs';
import { checkAll, readWindow } from './check-before-tier-stubs.mjs';

export const EXPECT = 29;
export const RELATION = 'before';
export const ACTION = 'DELETE';
export const CREATED_DAY = '2026-06-30';
export const APPROVED_RECORD = 'outbox/cross-date-stub-plan-2026-12-19T16-03-45-313Z.json';

const stable = (row) => JSON.stringify(row, Object.keys(row).sort());

/** The approved rows: this tier, out of the committed plan record. Throws unless the record is exactly what was approved. */
export function approvedRows(record) {
  if (record === null || typeof record !== 'object' || !Array.isArray(record.rows)) throw new Error('the approved record has no rows');
  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');
  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);
  const rows = record.rows.filter((r) => r.table === TABLE && r.action === ACTION && r.relation === RELATION);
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

/** Every reason the live plan and the live rows are not what the record approved. An empty list means they are. */
export function problemsOf(approved, live) {
  const p = [];
  const byStub = new Map(live.rows.filter((r) => r.table === TABLE).map((r) => [r.stub, r]));
  for (const a of approved) {
    const r = byStub.get(a.stub);
    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }
    if (r.action !== ACTION) p.push(`${a.stub}: the live plan says ${r.action} (${r.reason}), not ${ACTION}`);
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

/** This tier's own evidence, read live by check-before-tier-stubs: every approved stub must have one verdict and all of A, B and C must still hold. */
export function evidenceProblems(approved, results) {
  const p = [];
  const by = new Map(results.map((r) => [r.stub, r]));
  for (const a of approved) {
    const r = by.get(a.stub);
    if (r === undefined) { p.push(`${a.stub}: the evidence check did not read it`); continue; }
    if (r.verdict !== 'no-other-game') p.push(`${a.stub}: the evidence check says ${r.verdict} (${[...r.problems, ...r.others_with_id.map((o) => `${o.table}:${o.id} ${o.date}`)].join('; ')})`);
    if (r.twin_date_is_eastern_date !== true) p.push(`${a.stub}: the twin's date is not its Eastern date (${r.twin_eastern_date} against ${r.twin_date})`);
    if (r.stub_is_day_before_twin !== true) p.push(`${a.stub}: the stub is not dated the day before its twin`);
    if (r.stub_created_day !== CREATED_DAY) p.push(`${a.stub}: it was created on ${r.stub_created_day}, not ${CREATED_DAY}`);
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
  const results = await deps.evidence(approved);
  const problems = [...problemsOf(approved, live), ...evidenceProblems(approved, results)];
  const approvedSet = new Set(ids);
  const extras = live.rows.filter((r) => r.table === TABLE && r.action === ACTION && r.relation === RELATION && !approvedSet.has(r.stub)).length;
  lines.push(`approved: ${ids.length} stubs (${twinIds.length} distinct twins) from ${APPROVED_RECORD}; live plan rows read: ${live.rows.length}; live ${ACTION} ${RELATION} rows NOT in the record, left alone: ${extras}`);
  lines.push(`evidence re-read live: ${results.filter((r) => r.verdict === 'no-other-game').length} of ${results.length} stubs have no second ESPN-id row of the same two clubs in the window; ${results.filter((r) => r.twin_date_is_eastern_date === true).length} twin dates are Eastern dates; ${results.filter((r) => r.stub_is_day_before_twin === true).length} stubs are the day before; ${results.filter((r) => r.stub_created_day === CREATED_DAY).length} were created on ${CREATED_DAY}`);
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

export function liveDepsDayBefore(relay, secret) {
  return {
    ...liveDeps(relay, secret),
    evidence: async (approved) => (await checkAll(approved.map((a) => ({ stub: a.stub, twin: a.twin, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to) => readWindow(relay, secret, table, from, to))).results,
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
  const backupPath = `outbox/apply-cross-date-stub-delete-day-before-backup-${mode}-${stamp}.json`;
  const res = await run({ record, mode, confirm: arg('--confirm-count'), backupPath, deps: liveDepsDayBefore(relay, secret) });
  for (const l of res.lines) console.log(l);
  fs.writeFileSync(`outbox/apply-cross-date-stub-delete-day-before-${mode}-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), code: res.code, lines: res.lines, ...res.artifact }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, res.lines.map((l) => `- ${l}`).join('\n') + '\n');
  process.exit(res.code);
}

// ---------------------------------------------------------------- self-test: the pure parts, then the whole run against an in-memory archive, then the live wiring against a stub relay
async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const threw = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };
  // a broken copy must fail an assertion, not crash the test: every call a mutant could make throw goes through one of these
  const val = async (f) => { try { return await f(); } catch (e) { return `THREW ${e.message}`; } };
  const valSync = (f) => { try { return f(); } catch (e) { return `THREW ${e.message}`; } };
  const runSafe = async (args) => { try { return await run(args); } catch (e) { return { code: 99, lines: [`THREW ${e.message}`], artifact: {} }; } };
  const GUARDS = ['briefs', 'odds_history', 'game_thread_notes']; // spelled out so a change to BLOCKING cannot change what is tested
  const tmp = fs.mkdtempSync('/tmp/apply-day-before-');
  const bk = (name) => `${tmp}/${name}.json`;
  const sid = (i) => `2026-07-31-mls-b${i}-c${i}`;
  const NT = 25; // distinct twins: stubs i and i + 25 (i < 4) share one
  const tid = (i) => `FIFA World Cup 2026_2026-08-01_club${i}_club${i + 1}`;
  const planRow = (i, extra = {}) => ({ table: TABLE, stub: sid(i), twin: tid(i % NT), twin_table: TABLE, stub_date: '2026-07-31', twin_date: '2026-08-01', relation: RELATION, action: ACTION, reason: 'the stub holds nothing the twin lacks and nothing points at it', ...extra });
  const stubRowOf = (i) => ({ id: sid(i), sport: SPORT_LABEL, espn_event_id: null, home: `Club${i % NT}`, away: `Club${(i % NT) + 1}`, date: '2026-07-31', start_time: null, opening_odds: null, created_at: `${CREATED_DAY} 10:00:00` });
  const twinRowOf = (i) => ({ id: tid(i), sport: SPORT_LABEL, espn_event_id: `7${String(i).padStart(5, '0')}`, home: `Club${i}`, away: `Club${i + 1}`, date: '2026-08-01', start_time: '2026-08-02T00:30Z', opening_odds: '{"h":-110}', created_at: '2026-08-01 12:00:00' });
  const approvedRowsList = Array.from({ length: EXPECT }, (_, i) => planRow(i));
  const noise = [
    planRow(500, { stub: 'fill-1', action: 'FILL-THEN-DELETE' }),
    planRow(501, { stub: 'utc-1', relation: 'after-utc' }),
    planRow(502, { stub: 'hold-1', action: 'HOLD', reason: 'pointed at by odds_history 1' }),
    planRow(503, { stub: 'ps-1', table: 'postseason_games' }),
  ];
  const record = { ts: 'x', sport: SPORT_LABEL, wrote_nothing: true, rows: [...noise, ...approvedRowsList] };
  // ---- approvedRows
  eq('approvedRows: only this tier, in order, and exactly EXPECT', valSync(() => approvedRows(record).map((r) => r.stub)), approvedRowsList.map((r) => r.stub));
  eq('approvedRows: a FILL row, an after-utc row, a HOLD and a postseason row are not the tier', valSync(() => approvedRows(record).some((r) => ['fill-1', 'utc-1', 'hold-1', 'ps-1'].includes(r.stub))), false);
  eq('approvedRows: 28 rows of the tier is not 29', await threw(() => approvedRows({ ...record, rows: record.rows.slice(0, -1) })), `the approved record holds ${EXPECT - 1} rows of this tier, ${EXPECT} expected`);
  eq('approvedRows: 30 rows of the tier is not 29', await threw(() => approvedRows({ ...record, rows: [...record.rows, planRow(900)] })), `the approved record holds ${EXPECT + 1} rows of this tier, ${EXPECT} expected`);
  eq('approvedRows: a record that is not a plan is refused', await threw(() => approvedRows({ ...record, wrote_nothing: false })), 'the approved record does not say wrote_nothing: true, so it is not a plan');
  eq('approvedRows: another sport is refused', await threw(() => approvedRows({ ...record, sport: 'NBA' })), 'the approved record is for "NBA", not MLS');
  eq('approvedRows: a repeated stub id is refused', await threw(() => approvedRows({ ...record, rows: [...noise, ...approvedRowsList.slice(1), planRow(1)] })), 'the approved stub ids are not distinct');
  eq('approvedRows: an id with a quote is refused', /not a plain id/.test(await threw(() => approvedRows({ ...record, rows: [...noise, ...approvedRowsList.slice(1), planRow(0, { stub: "x'; DROP TABLE y; --" })] })) ?? ''), true);
  eq('approvedRows: a row with no twin is refused', /names no twin/.test(await threw(() => approvedRows({ ...record, rows: [...noise, ...approvedRowsList.slice(1), planRow(0, { twin: '' })] })) ?? ''), true);
  eq('approvedRows: a twin in the other table is refused', /not regular_season_games/.test(await threw(() => approvedRows({ ...record, rows: [...noise, ...approvedRowsList.slice(1), planRow(0, { twin_table: 'postseason_games' })] })) ?? ''), true);
  eq('approvedRows: no rows at all is refused', await threw(() => approvedRows({ wrote_nothing: true, sport: SPORT_LABEL })), 'the approved record has no rows');
  const real = (() => { try { return JSON.parse(fs.readFileSync(APPROVED_RECORD, 'utf8')); } catch (e) { return { error: e.message }; } })();
  const realRows = (() => { try { return approvedRows(real); } catch (e) { return []; } })();
  eq('the committed approved record is this tier of exactly 29, every id plain, none of them a FILL', [realRows.length, realRows.every((r) => ID_OK.test(r.stub)), realRows.every((r) => r.action === 'DELETE'), real.wrote_nothing, real.sport], [EXPECT, true, true, true, SPORT_LABEL]);
  eq('the committed record holds the 4 FILL rows of this relation apart from the 29', real.rows === undefined ? -1 : real.rows.filter((r) => r.relation === RELATION && r.action === 'FILL-THEN-DELETE').length, 4);
  // ---- deleteStatement
  const ids = approvedRowsList.map((r) => r.stub);
  const st = (() => { try { return deleteStatement(ids); } catch (e) { return { sql: `THREW ${e.message}`, params: [] }; } })();
  eq('deleteStatement: names the table, the sport and the missing ESPN id', [st.sql.startsWith(`DELETE FROM ${TABLE} WHERE id IN ('`), st.sql.includes(`AND sport = '${SPORT_LABEL}'`), st.sql.includes("(espn_event_id IS NULL OR espn_event_id = '')")], [true, true, true]);
  eq('deleteStatement: every blocking table is a NOT EXISTS', GUARDS.every((t) => st.sql.includes(`AND NOT EXISTS (SELECT 1 FROM ${t} WHERE game_id = ${TABLE}.id)`)), true);
  eq('deleteStatement: change_log is not a blocker', st.sql.includes('FROM change_log'), false);
  eq('deleteStatement: all 29 ids, each quoted once, and no bound values', [(st.sql.match(/'[^']+'/g) ?? []).filter((x) => ids.includes(x.slice(1, -1))).length, st.params], [EXPECT, []]);
  eq('deleteStatement: 28 ids are refused', await threw(() => deleteStatement(ids.slice(1))), `refusing to build a DELETE for ${EXPECT - 1} ids; ${EXPECT} expected`);
  eq('deleteStatement: 30 ids are refused', /refusing to build a DELETE for 30/.test(await threw(() => deleteStatement([...ids, 'x-1'])) ?? ''), true);
  eq('deleteStatement: a repeated id is refused', await threw(() => deleteStatement([...ids.slice(1), ids[1]])), 'refusing to build a DELETE with a repeated id');
  eq('deleteStatement: an id with a quote is refused', await threw(() => deleteStatement([...ids.slice(1), "a'b"])), 'refusing to build a DELETE with an id that is not a plain id');
  eq('deleteStatement: not an array is refused', /refusing to build a DELETE for no ids/.test(await threw(() => deleteStatement('abc')) ?? ''), true);
  // ---- evidenceProblems, one condition at a time
  const okResult = (i, o = {}) => ({ stub: sid(i), verdict: 'no-other-game', problems: [], others_with_id: [], twin_date_is_eastern_date: true, twin_eastern_date: '2026-08-01', twin_date: '2026-08-01', stub_is_day_before_twin: true, stub_created_day: CREATED_DAY, ...o });
  const allOk = approvedRowsList.map((_, i) => okResult(i));
  eq('evidenceProblems: nothing wrong when all four hold for all 29', valSync(() => evidenceProblems(approvedRowsList, allOk)), []);
  eq('evidenceProblems: another ESPN-id row (OTHER-GAME) is named with the row', valSync(() => evidenceProblems(approvedRowsList, allOk.map((r, i) => (i === 3 ? okResult(3, { verdict: 'OTHER-GAME', others_with_id: [{ table: TABLE, id: 'x9', date: '2026-08-02' }] }) : r)))), [`${sid(3)}: the evidence check says OTHER-GAME (${TABLE}:x9 2026-08-02)`]);
  eq('evidenceProblems: an unread stub is a problem', valSync(() => evidenceProblems(approvedRowsList, allOk.map((r, i) => (i === 4 ? okResult(4, { verdict: 'UNREAD', problems: ['the twin was not in the stub window read'] }) : r)))).length, 1);
  eq('evidenceProblems: a twin date that is not its Eastern date is a problem', valSync(() => evidenceProblems(approvedRowsList, allOk.map((r, i) => (i === 5 ? okResult(5, { twin_date_is_eastern_date: false, twin_eastern_date: '2026-08-02' }) : r)))).length, 1);
  eq('evidenceProblems: a twin with no start_time (null, not true) is a problem', valSync(() => evidenceProblems(approvedRowsList, allOk.map((r, i) => (i === 6 ? okResult(6, { twin_date_is_eastern_date: null, twin_eastern_date: null }) : r)))).length, 1);
  eq('evidenceProblems: a stub that is not the day before is a problem', valSync(() => evidenceProblems(approvedRowsList, allOk.map((r, i) => (i === 7 ? okResult(7, { stub_is_day_before_twin: false }) : r)))).length, 1);
  eq('evidenceProblems: a stub created on another day is a problem', valSync(() => evidenceProblems(approvedRowsList, allOk.map((r, i) => (i === 8 ? okResult(8, { stub_created_day: '2026-07-06' }) : r)))), [`${sid(8)}: it was created on 2026-07-06, not ${CREATED_DAY}`]);
  eq('evidenceProblems: a stub with no result at all is a problem, not a pass', valSync(() => evidenceProblems(approvedRowsList, allOk.slice(1))), [`${sid(0)}: the evidence check did not read it`]);
  eq('evidenceProblems: every failing condition of one stub is reported', valSync(() => evidenceProblems(approvedRowsList, allOk.map((r, i) => (i === 9 ? okResult(9, { verdict: 'OTHER-GAME', twin_date_is_eastern_date: false, stub_is_day_before_twin: false, stub_created_day: null }) : r)))).length, 4);
  // ---- the in-memory archive
  const world = (o = {}) => {
    const state = { rows: new Map(), refs: { briefs: new Map(), odds_history: new Map(), game_thread_notes: new Map(), change_log: new Map() }, events: [], deletes: 0, plan: undefined };
    for (let i = 0; i < EXPECT; i++) state.rows.set(sid(i), stubRowOf(i));
    for (let i = 0; i < NT; i++) state.rows.set(tid(i), twinRowOf(i));
    for (let i = 0; i < 60; i++) state.rows.set(`other-mls-${i}`, { id: `other-mls-${i}`, sport: SPORT_LABEL, espn_event_id: `9${i}`, home: 'A', away: 'B' });
    for (let i = 0; i < 25; i++) state.rows.set(`other-nba-${i}`, { id: `other-nba-${i}`, sport: 'NBA', espn_event_id: `8${i}` });
    state.plan = [...noise, ...approvedRowsList.map((r) => ({ ...r }))];
    if (o.extraLive) state.plan.push(planRow(700, { stub: 'new-live-before' }));
    return state;
  };
  const windowRows = (state) => async (table, from, to) => (table !== TABLE ? [] : [...state.rows.values()].filter((r) => r.sport === SPORT_LABEL && typeof r.date === 'string' && r.date >= from && r.date <= to).map((r) => ({ table, id: r.id, date: r.date, home: r.home, away: r.away, espn_event_id: r.espn_event_id ?? null, start_time: r.start_time ?? null, created_at: r.created_at ?? null })));
  const depsOf = (state, o = {}) => ({
    existing: async (list) => new Set(list.filter((i) => state.rows.has(i))),
    rowsOf: async (list) => list.filter((i) => state.rows.has(i)).map((i) => ({ ...state.rows.get(i) })),
    refCounts: async (list) => Object.fromEntries(Object.keys(state.refs).map((t) => [t, list.reduce((a, i) => a + (state.refs[t].has(i) ? state.refs[t].get(i) : 0), 0)])),
    sportCount: async () => [...state.rows.values()].filter((r) => r.sport === SPORT_LABEL).length,
    livePlan: async () => { state.events.push('livePlan'); return { rows: state.plan.map((r) => ({ ...r })), full: new Map([...state.rows.entries()].map(([k, v]) => [`${TABLE}:${k}`, { ...v }])) }; },
    evidence: async (approved) => { state.events.push('evidence'); return (await checkAll(approved.map((a) => ({ stub: a.stub, twin: a.twin, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), windowRows(state))).results; },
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
  eq('apply: exit 0, 29 deleted, none of them left', [first.res.code, first.res.artifact.changes, stubsLeft(first.state)], [0, EXPECT, 0]);
  eq('apply: every row it was not asked about is still there', [first.state.rows.size, [...first.state.rows.keys()].filter((k) => k.startsWith('other-')).length, [...first.state.rows.keys()].filter((k) => k.startsWith('FIFA')).length], [NT + 85, 85, NT]);
  eq('apply: the MLS count fell by exactly 29 and says so', [first.res.artifact.sportBefore - first.res.artifact.sportAfter, first.res.lines.some((l) => /read-back: no approved stub remains; 25 twins present and unchanged/.test(l))], [EXPECT, true]);
  eq('apply: the evidence was re-read live, and the backup existed when the DELETE was sent', first.state.events, ['livePlan', 'evidence', 'del:backup-present']);
  eq('apply: it prints the evidence it re-read, with its denominators', first.res.lines.some((l) => l.startsWith('evidence re-read live: 29 of 29 stubs have no second ESPN-id row') && l.includes('29 twin dates are Eastern dates; 29 stubs are the day before; 29 were created on 2026-06-30')), true);
  const bak = JSON.parse(fs.readFileSync(first.state.backup, 'utf8'));
  eq('apply: the backup holds all 29 stubs and the 25 distinct twins, whole', [bak.stubs.length, bak.twins.length, bak.stubs.every((r) => r.espn_event_id === null), bak.twins.every((r) => r.opening_odds === '{"h":-110}'), bak.approved_record], [EXPECT, NT, true, true, APPROVED_RECORD]);
  const dry = await go({}, 'plan');
  eq('plan: exit 0, nothing deleted, no DELETE sent, the backup is written', [dry.res.code, stubsLeft(dry.state), dry.state.deletes, fs.existsSync(dry.state.backup)], [0, EXPECT, 0, true]);
  eq('plan: it needs no --confirm-count', dry.res.lines.at(-1), 'plan only: 29 approved stubs validated against the live archive; nothing was written');
  const noConfirm = await go({}, 'apply', null);
  eq('apply without --confirm-count is refused before anything is read', [noConfirm.res.code, noConfirm.state.events, noConfirm.state.deletes], [1, [], 0]);
  const wrongConfirm = await go({}, 'apply', '140');
  eq('apply with the first tier\'s count (140) is refused', [wrongConfirm.res.code, wrongConfirm.state.deletes], [1, 0]);
  const extra = await go({ extraLive: true });
  eq('a live DELETE before row that is not in the record is counted and left alone', [extra.res.code, extra.res.lines[0].includes('NOT in the record, left alone: 1'), extra.res.artifact.changes], [0, true, EXPECT]);
  const again = await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('again'), deps: depsOf(first.state) });
  eq('run again on the applied archive: already applied, exit 0, nothing sent', [again.code, again.artifact.alreadyApplied, first.state.deletes], [0, true, 1]);
  const partialState = world(); for (let i = 0; i < 5; i++) partialState.rows.delete(sid(i));
  const partial = await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('partial'), deps: depsOf(partialState) });
  eq('24 of 29 stubs present: refused as a partial state, nothing sent', [partial.code, /24 of the 29 approved stubs exist/.test(partial.lines.at(-1)), partialState.deletes], [1, true, 0]);
  const heldNow = world(); heldNow.plan = heldNow.plan.map((r) => (r.stub === sid(5) ? { ...r, action: 'HOLD', reason: 'pointed at by odds_history 1' } : r));
  const heldRes = await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('held'), deps: depsOf(heldNow) });
  eq('one approved stub is HOLD in the live plan: the WHOLE run is refused, not the other 28 applied', [heldRes.code, heldNow.deletes, heldNow.rows.has(sid(0)), /1 problem/.test(heldRes.lines.at(-1))], [1, 0, true, true]);
  const fillNow = world(); fillNow.plan = fillNow.plan.map((r) => (r.stub === sid(6) ? { ...r, action: 'FILL-THEN-DELETE' } : r));
  eq('an approved stub that the live plan now wants filled first is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('fill'), deps: depsOf(fillNow) })).code, fillNow.deletes], [1, 0]);
  const missingPlan = world(); missingPlan.plan = missingPlan.plan.filter((r) => r.stub !== sid(7));
  eq('an approved stub the live plan no longer lists is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('mp'), deps: depsOf(missingPlan) })).code, missingPlan.deletes], [1, 0]);
  const rel = world(); rel.plan = rel.plan.map((r) => (r.stub === sid(8) ? { ...r, relation: 'after-utc' } : r));
  eq('an approved stub whose live relation is not before is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('rel'), deps: depsOf(rel) })).code, rel.deletes], [1, 0]);
  const twinMoved = world(); twinMoved.plan = twinMoved.plan.map((r) => (r.stub === sid(9) ? { ...r, twin: tid(24) } : r));
  eq('an approved stub whose live twin is another row is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('tm'), deps: depsOf(twinMoved) })).code, twinMoved.deletes], [1, 0]);
  const dateMoved = world(); dateMoved.plan = dateMoved.plan.map((r) => (r.stub === sid(10) ? { ...r, stub_date: '2026-08-03' } : r));
  eq('an approved stub whose date moved is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('dm'), deps: depsOf(dateMoved) })).code, dateMoved.deletes], [1, 0]);
  const twinDateMoved = world(); twinDateMoved.plan = twinDateMoved.plan.map((r) => (r.stub === sid(11) ? { ...r, twin_date: '2026-07-30' } : r));
  eq('an approved stub whose twin date moved is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('tdm'), deps: depsOf(twinDateMoved) })).code, twinDateMoved.deletes], [1, 0]);
  const gotId = world(); gotId.rows.set(sid(12), { ...gotId.rows.get(sid(12)), espn_event_id: '555' });
  eq('a stub that has gained an ESPN event id is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('gi'), deps: depsOf(gotId) })).code, gotId.deletes], [1, 0]);
  const twinNoId = world(); twinNoId.rows.set(tid(13), { ...twinNoId.rows.get(tid(13)), espn_event_id: null });
  eq('a twin that has no ESPN event id is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('tn'), deps: depsOf(twinNoId) })).code, twinNoId.deletes], [1, 0]);
  const otherSport = world(); otherSport.rows.set(sid(14), { ...otherSport.rows.get(sid(14)), sport: 'NBA' });
  eq('a pair that is not MLS is refused', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('os'), deps: depsOf(otherSport) })).code, otherSport.deletes], [1, 0]);
  // the evidence check reads only MLS rows, so a stub of another sport is refused there too; the pair check is asserted on its own
  const liveOtherStub = await depsOf(otherSport).livePlan();
  eq('problemsOf: a stub that is not MLS is named by the pair check itself', valSync(() => problemsOf(approvedRowsList, liveOtherStub)), [`${sid(14)}: the pair is not ${SPORT_LABEL} (NBA and ${SPORT_LABEL})`]);
  const otherTwinSport = world(); otherTwinSport.rows.set(tid(14), { ...otherTwinSport.rows.get(tid(14)), sport: 'NBA' });
  const liveOtherTwin = await depsOf(otherTwinSport).livePlan();
  eq('problemsOf: a twin that is not MLS is named by the pair check itself (stub 14 is the only one that uses it)', valSync(() => problemsOf(approvedRowsList, liveOtherTwin)), [`${sid(14)}: the pair is not ${SPORT_LABEL} (${SPORT_LABEL} and NBA)`]);
  const unread = world(); const lp0 = depsOf(unread).livePlan; const depsUnread = { ...depsOf(unread), livePlan: async () => { const p = await lp0(); p.full.delete(`${TABLE}:${tid(15)}`); return p; } };
  eq('a twin that was not read back is refused, not assumed fine', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('ur'), deps: depsUnread })).code, unread.deletes], [1, 0]);
  // this tier's own evidence, broken one way at a time in the archive
  const secondGame = world(); secondGame.rows.set('mls-second-game', { id: 'mls-second-game', sport: SPORT_LABEL, espn_event_id: '999111', home: `Club${16 % NT}`, away: `Club${(16 % NT) + 1}`, date: '2026-08-02', start_time: '2026-08-02T23:30Z', created_at: '2026-08-02 10:00:00' });
  const secondRes = await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('sg'), deps: depsOf(secondGame) });
  eq('another ESPN-id row of the same two clubs near a stub refuses the run before any DELETE', [secondRes.code, secondGame.deletes, /OTHER-GAME \(regular_season_games:mls-second-game 2026-08-02\)/.test(secondRes.lines.at(-1)), secondGame.rows.has(sid(16))], [1, 0, true, true]);
  const otherDay = world(); otherDay.rows.set(sid(17), { ...otherDay.rows.get(sid(17)), created_at: '2026-07-06 10:00:00' });
  const otherDayRes = await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('od'), deps: depsOf(otherDay) });
  eq('a stub created on another day refuses the run before any DELETE', [otherDayRes.code, otherDay.deletes, /it was created on 2026-07-06, not 2026-06-30/.test(otherDayRes.lines.at(-1))], [1, 0, true]);
  const wrongEastern = world(); wrongEastern.rows.set(tid(18), { ...wrongEastern.rows.get(tid(18)), start_time: '2026-08-02T15:00Z' });
  const wrongEasternRes = await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('we'), deps: depsOf(wrongEastern) });
  eq('a twin whose Eastern date is not its stored date refuses the run before any DELETE', [wrongEasternRes.code, wrongEastern.deletes, /the twin's date is not its Eastern date/.test(wrongEasternRes.lines.at(-1))], [1, 0, true]);
  const noStart = world(); noStart.rows.set(tid(19), { ...noStart.rows.get(tid(19)), start_time: null });
  eq('a twin that has lost its start_time refuses the run (its Eastern date cannot be confirmed)', [(await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('ns'), deps: depsOf(noStart) })).code, noStart.deletes], [1, 0]);
  for (const t of GUARDS) {
    const w = world(); w.refs[t].set(sid(20), 1);
    const r = await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk(`ref-${t}`), deps: depsOf(w) });
    eq(`${t} naming an approved stub refuses the run before any DELETE`, [r.code, w.deletes, new RegExp(`${t} 1 now name an approved stub`).test(r.lines.at(-1))], [1, 0, true]);
  }
  const cl = world(); cl.refs.change_log.set(sid(21), 3); cl.refs.change_log.set(sid(22), 4);
  const clRes = await runSafe({ record, mode: 'apply', confirm: '29', backupPath: bk('cl'), deps: depsOf(cl) });
  eq('change_log rows do not block, are counted before and after, and are not touched', [clRes.code, clRes.artifact.refsBefore.change_log, clRes.artifact.refsAfter.change_log], [0, 7, 7]);
  const race = await go({ beforeDelete: (s) => s.refs.odds_history.set(sid(23), 1) });
  eq('a reference that appears just before the DELETE stops that row: 28 changed, FAILED, exit 1', [race.res.code, race.res.artifact.changes, /FAILED: the DELETE changed 28 rows, 29 expected/.test(race.res.lines.at(-1)), race.state.rows.has(sid(23))], [1, 28, true, true]);
  const nothing = await go({ deleteNothing: true });
  eq('a DELETE that changes 0 rows is FAILED', [nothing.res.code, /changed 0 rows, 29 expected/.test(nothing.res.lines.at(-1))], [1, true]);
  const lie = await go({ deleteNothing: true, lie: EXPECT });
  eq('a DELETE that claims 29 changes and removed nothing is caught by the read-back', [lie.res.code, /29 approved stubs still exist after the DELETE/.test(lie.res.lines.at(-1))], [1, true]);
  const lostTwin = await go({ alsoDeleteTwin: true, lie: EXPECT });
  eq('a DELETE that also removed a twin is caught', [lostTwin.res.code, /1 of the 25 twins are gone/.test(lostTwin.res.lines.at(-1))], [1, true]);
  const changedTwin = await go({ alterTwin: true });
  eq('a twin changed by the DELETE is caught byte for byte', [changedTwin.res.code, /1 twins differ from what was read before the DELETE \(/.test(changedTwin.res.lines.at(-1))], [1, true]);
  const otherGone = await go({ alsoDeleteOther: true });
  eq('a DELETE that took another MLS row with it is caught by the sport count', [otherGone.res.code, /fall of 30, not 29/.test(otherGone.res.lines.at(-1))], [1, true]);
  eq('run: a mode that is neither plan nor apply throws', await threw(() => run({ record, mode: 'go', deps: depsOf(world()) })), 'mode must be plan or apply, not "go"');
  // ---- the live wiring against a stub relay: the DELETE this builds is accepted by the first tier's write helper, and the evidence reads both tables over the stub's window
  const wseen = [];
  const lw = world();
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); wseen.push(j);
      res.writeHead(200, { 'content-type': 'application/json' });
      if (/^DELETE /.test(j.sql)) { res.end(JSON.stringify({ success: true, results: [], meta: { changes: EXPECT } })); return; }
      const m = /^SELECT id, date, home, away, espn_event_id, start_time, created_at FROM (\w+) WHERE sport = \? AND date >= \? AND date <= \?/.exec(j.sql);
      if (m !== null) { res.end(JSON.stringify({ success: true, results: m[1] !== TABLE ? [] : [...lw.rows.values()].filter((r) => r.sport === j.params[0] && typeof r.date === 'string' && r.date >= j.params[1] && r.date <= j.params[2]) })); return; }
      res.end(JSON.stringify({ success: false, error: 'stub: unexpected statement' }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  eq('the first tier\'s write helper accepts this tier\'s DELETE and returns its change count', await val(() => write(url, 'good', st)), EXPECT);
  const ld = liveDepsDayBefore(url, 'good');
  const ev = await val(() => ld.evidence(approvedRowsList));
  eq('liveDepsDayBefore.evidence: one verdict per approved stub, all clean against the stub archive', [Array.isArray(ev) ? ev.length : ev, Array.isArray(ev) && ev.every((r) => r.verdict === 'no-other-game' && r.stub_created_day === CREATED_DAY), Array.isArray(ev) ? ev.map((r) => r.stub) : null], [EXPECT, true, ids]);
  eq('liveDepsDayBefore.evidence: both game tables are read for every stub, over a window of 3 days either side', [wseen.filter((q) => /FROM regular_season_games WHERE sport/.test(q.sql)).length, wseen.filter((q) => /FROM postseason_games WHERE sport/.test(q.sql)).length, wseen.find((q) => /FROM regular_season_games WHERE sport/.test(q.sql))?.params], [EXPECT, EXPECT, ['MLS', '2026-07-28', '2026-08-03']]);
  lw.rows.set('mls-second-game', { id: 'mls-second-game', sport: SPORT_LABEL, espn_event_id: '999111', home: 'Club0', away: 'Club1', date: '2026-08-02', created_at: '2026-08-02 10:00:00' });
  const ev2 = await val(() => ld.evidence(approvedRowsList));
  eq('liveDepsDayBefore.evidence: a second ESPN-id row of the same two clubs is OTHER-GAME for the stubs of that pair', [Array.isArray(ev2) ? ev2.filter((r) => r.verdict === 'OTHER-GAME').map((r) => r.stub) : ev2], [[sid(0), sid(25)]]);
  eq('liveDepsDayBefore keeps the first tier\'s reads and its one write', ['existing', 'rowsOf', 'refCounts', 'sportCount', 'livePlan', 'del', 'evidence'].every((k) => typeof ld[k] === 'function'), true);
  await new Promise((r) => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('apply-cross-date-stub-delete-day-before failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
