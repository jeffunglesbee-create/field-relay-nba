#!/usr/bin/env node
// One-shot, owner-authorised (2026-12-14: "Yes", to "delete the 50 CFB rows dated 2026-12-13 from the regular_season_games table in the archive database"):
// docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md, Task 2. The rows are bowl-season games (kickoffs 2026-12-12 to 2027-01-26) that the journalism cycle
// stamped with 2026-12-13 because ESPN's CFB scoreboard ignored dates=; the writer is fixed (05b16955) and this removes what it wrote before the fix.
//
//   RELAY_SHARED_SECRET=... node scripts/delete-offday-archive-rows.mjs --plan      read only: validates the rows, writes the backup, counts what references them
//   RELAY_SHARED_SECRET=... node scripts/delete-offday-archive-rows.mjs --apply     the same validation, then the DELETE, then a read-back
//   node scripts/delete-offday-archive-rows.mjs --self-test
//
// ONE ROW IS HELD, NOT DELETED. The first plan run (2026-12-14, run 49287739944) found that CFB_2026-12-13_e401874421 is scored 34-51 and finalised: it is the game played on
// 2026-12-12 (Prairie View A&M 51, South Carolina State 34), and a second plan run (49288143297) found no other row for that ESPN event, so it is the ONLY archive record of that
// result. The CC-CMD had called every row unscored, and the owner's yes was given without knowing this, so the row stays until the owner decides (delete, or re-key it to
// CFB_2026-12-12_e401874421 the way docs/CC-CMD-2026-10-16-cfl-archive-date-keying.md's option A did). HELD names it; the script deletes the other 49.
//
// It refuses (exit 1, nothing written) unless the rows are EXACTLY as measured: 50 match, all sport CFB, all dated 2026-12-13, ids CFB_2026-12-13_e<espn id>, phase post-season, all
// created on 2026-12-13; exactly the HELD row is scored or finalised; the other 49 are not. The full rows are written to outbox/ BEFORE the delete (opening_odds is lost with a row and
// exists nowhere else); the DELETE repeats the predicate beside the 49 bound ids and must change exactly 49 rows; the read-back must find only the held row.
//
// It does NOT touch the rows other tables hold for these games (briefs, change_log, game_thread_notes, odds_history, all keyed by game_id): the owner's word named the archive rows.
// It COUNTS them before and after and prints the numbers, so a reader knows what the delete leaves behind.
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export const TABLE = 'regular_season_games';
export const SPORT = 'CFB';
export const DATE = '2026-12-13';
export const EXPECT_ALL = 50;
export const HELD = ['CFB_2026-12-13_e401874421'];
export const EXPECT = EXPECT_ALL - HELD.length;
export const ID_PREFIX = `${SPORT}_${DATE}_e`;
export const PHASE = 'post-season';
export const REFERENCING = ['briefs', 'change_log', 'game_thread_notes', 'odds_history'];

/** The rows in scope: this sport and date, dated off the Eastern day of their own start_time. SELECT * so the backup holds every column. */
export function selectStatement() {
  return { sql: `SELECT * FROM ${TABLE} WHERE sport = ? AND date = ? AND start_time IS NOT NULL AND start_time != '' AND date != date(start_time,'-5 hours') ORDER BY id`, params: [SPORT, DATE] };
}

/** The DELETE: the same predicate beside the exact ids, and the unscored guard. */
export function deleteStatement(ids) {
  if (!Array.isArray(ids) || ids.length !== EXPECT) throw new Error(`refusing to build a DELETE for ${Array.isArray(ids) ? ids.length : 'no'} ids; ${EXPECT} expected`);
  if (ids.some((id) => HELD.includes(id))) throw new Error('refusing to build a DELETE that names a held row');
  return {
    sql: `DELETE FROM ${TABLE} WHERE id IN (${ids.map(() => '?').join(',')}) AND sport = ? AND date = ? AND date != date(start_time,'-5 hours') AND home_score IS NULL AND away_score IS NULL AND finalized_at IS NULL`,
    params: [...ids, SPORT, DATE],
  };
}

export function referencingStatement(table, ids) {
  if (!REFERENCING.includes(table)) throw new Error(`not a referencing table: ${table}`);
  return { sql: `SELECT COUNT(*) AS n FROM ${table} WHERE game_id IN (${ids.map(() => '?').join(',')})`, params: [...ids] };
}

export const isScored = (r) => r.home_score !== null || r.away_score !== null || r.finalized_at !== null;

/** Every reason the rows are not exactly the 50 this was written for (49 unscored to delete, the HELD ones scored). An empty list means they are. */
export function problemsOf(rows) {
  const p = [];
  if (!Array.isArray(rows)) return ['the read did not answer an array of rows'];
  if (rows.length !== EXPECT_ALL) p.push(`${rows.length} rows match, ${EXPECT_ALL} expected`);
  const ids = rows.map((r) => r.id);
  if (new Set(ids).size !== ids.length) p.push('the ids are not distinct');
  for (const r of rows) {
    if (typeof r.id !== 'string' || !r.id.startsWith(ID_PREFIX)) p.push(`${r.id}: the id does not start with ${ID_PREFIX}`);
    if (r.sport !== SPORT) p.push(`${r.id}: sport is ${JSON.stringify(r.sport)}, not ${SPORT}`);
    if (r.date !== DATE) p.push(`${r.id}: date is ${JSON.stringify(r.date)}, not ${DATE}`);
    if (r.phase !== PHASE) p.push(`${r.id}: phase is ${JSON.stringify(r.phase)}, not ${PHASE}`);
    if (typeof r.created_at !== 'string' || !r.created_at.startsWith(DATE)) p.push(`${r.id}: created_at ${JSON.stringify(r.created_at)} is not on ${DATE}`);
    if (isScored(r) && !HELD.includes(r.id)) p.push(`${r.id}: it is scored or finalised (${r.home_score}-${r.away_score}, ${r.finalized_at}) and is not a held row`);
  }
  for (const h of HELD) {
    const r = rows.find((x) => x.id === h);
    if (r === undefined) p.push(`${h}: the held row is not among the rows`);
    else if (!isScored(r)) p.push(`${h}: the held row is no longer scored, so it is not the row that was held`);
  }
  return p;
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

async function readRows(relay, secret) {
  const b = await d1(relay, secret, selectStatement());
  if (!Array.isArray(b.results)) throw new Error('the row read did not answer a results array');
  return b.results;
}

async function referencing(relay, secret, ids) {
  const out = Object.create(null);
  for (const t of REFERENCING) out[t] = await count(relay, secret, referencingStatement(t, ids), `${t} references`);
  return out;
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/** mode 'plan' reads only; mode 'apply' deletes. Returns { code, lines, artifact }; writes `backupPath` before any DELETE. */
export async function run({ relay, secret, mode, backupPath }) {
  if (mode !== 'plan' && mode !== 'apply') throw new Error(`mode must be plan or apply, not ${JSON.stringify(mode)}`);
  const lines = [];
  const rows = await readRows(relay, secret);
  if (sameSet(rows.map((r) => r.id), HELD)) {
    lines.push(`already applied: only the held row${HELD.length === 1 ? '' : 's'} (${HELD.join(', ')}) still match; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, alreadyApplied: true } };
  }
  const problems = problemsOf(rows);
  const starts = rows.map((r) => r.start_time).filter((s) => typeof s === 'string').sort();
  lines.push(`rows matching: ${rows.length}; start_time ${starts[0]} to ${starts.at(-1)}; with an opening_odds capture: ${rows.filter((r) => r.opening_odds !== null && r.opening_odds !== undefined).length}`);
  for (const r of rows.filter(isScored)) lines.push(`scored or finalised: ${r.id} ${r.home_score}-${r.away_score} finalised ${r.finalized_at} (${HELD.includes(r.id) ? 'HELD, not deleted' : 'NOT a held row'})`);
  if (problems.length > 0) {
    lines.push(`REFUSED: ${problems.length} problem(s), nothing was written:`, ...problems.slice(0, 20).map((x) => `  ${x}`));
    return { code: 1, lines, artifact: { mode, applied: false, problems } };
  }
  const ids = rows.filter((r) => !HELD.includes(r.id)).map((r) => r.id);
  const before = await referencing(relay, secret, ids);
  lines.push(`to delete: ${ids.length}; held: ${HELD.length}; rows in other tables that name the ${ids.length} games (game_id), before: ${REFERENCING.map((t) => `${t} ${before[t]}`).join(', ')}`);
  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts: new Date().toISOString(), mode, table: TABLE, count: rows.length, held: HELD, rows }, null, 2));
  if (mode === 'plan') {
    lines.push(`plan only: ${rows.length} rows validated and backed up (${ids.length} to delete, ${HELD.length} held); nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, referencingBefore: before } };
  }
  const del = await d1(relay, secret, deleteStatement(ids));
  const changes = del.meta === null || del.meta === undefined ? undefined : del.meta.changes;
  lines.push(`DELETE changed ${changes} rows`);
  if (changes !== EXPECT) {
    lines.push(`FAILED: the DELETE changed ${changes} rows, ${EXPECT} expected`);
    return { code: 1, lines, artifact: { mode, applied: true, changes, referencingBefore: before } };
  }
  const left = await readRows(relay, secret);
  lines.push(`read-back: ${left.length} rows still match (${left.map((r) => r.id).join(', ')})`);
  if (!sameSet(left.map((r) => r.id), HELD)) {
    lines.push(`FAILED: after the DELETE ${left.length} rows still match, and they are not exactly the held row${HELD.length === 1 ? '' : 's'}`);
    return { code: 1, lines, artifact: { mode, applied: true, changes, left: left.map((r) => r.id), referencingBefore: before } };
  }
  const after = await referencing(relay, secret, ids);
  lines.push(`rows in other tables that name the deleted games (game_id), after: ${REFERENCING.map((t) => `${t} ${after[t]}`).join(', ')} (not touched)`);
  lines.push(`applied: ${changes} rows deleted, ${HELD.length} held; backup ${backupPath}`);
  return { code: 0, lines, artifact: { mode, applied: true, changes, referencingBefore: before, referencingAfter: after } };
}

async function main() {
  const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--plan') ? 'plan' : undefined;
  if (mode === undefined) { console.error('--plan or --apply is required'); process.exit(1); }
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) { console.error('RELAY_SHARED_SECRET is not set'); process.exit(1); }
  const relay = process.env.RELAY_URL ?? 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync('outbox', { recursive: true });
  const backupPath = `outbox/delete-offday-archive-rows-backup-${mode}-${stamp}.json`;
  const res = await run({ relay, secret, mode, backupPath });
  for (const l of res.lines) console.log(l);
  fs.writeFileSync(`outbox/delete-offday-archive-rows-${mode}-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), code: res.code, lines: res.lines, ...res.artifact }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, res.lines.map((l) => `- ${l}`).join('\n') + '\n');
  process.exit(res.code);
}

// ---------------------------------------------------------------- self-test: the pure parts, then a stub relay that holds the rows
const HELD_ID = HELD[0];
function world(n = EXPECT_ALL) {
  return Array.from({ length: n }, (_, i) => {
    const id = `${ID_PREFIX}${401874400 + i}`;
    const base = { id, espn_event_id: String(401874400 + i), sport: SPORT, date: DATE, phase: PHASE, start_time: `2026-12-${String(15 + (i % 10)).padStart(2, '0')}T22:30Z`, home_score: null, away_score: null, finalized_at: null, created_at: `${DATE} 10:00:${String(24 + (i % 28)).padStart(2, '0')}`, opening_odds: i % 2 === 0 ? '{"x":1}' : null };
    return id === HELD_ID ? { ...base, start_time: '2026-12-12T17:00Z', home_score: 34, away_score: 51, finalized_at: `${DATE} 10:00:24` } : base;
  });
}

async function stubRelay(initial, opts = {}) {
  const state = { rows: initial.map((r) => ({ ...r })), seen: [], deletes: [] };
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); state.seen.push(j);
      if (req.headers['x-field-relay'] !== 'good') { res.writeHead(401); res.end('{"error":"no"}'); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      if (/^SELECT \* FROM regular_season_games/.test(j.sql)) { res.end(JSON.stringify({ success: true, results: state.rows.map((r) => ({ ...r })) })); return; }
      if (/^SELECT COUNT\(\*\) AS n FROM (\w+) WHERE game_id IN/.test(j.sql)) { const t = /FROM (\w+)/.exec(j.sql)[1]; res.end(JSON.stringify({ success: true, results: [{ n: opts.textCount === true ? '3' : (opts.refs?.[t] ?? 0) }] })); return; }
      if (/^DELETE FROM regular_season_games/.test(j.sql)) {
        state.deletes.push(j);
        const ids = new Set(j.params.slice(0, -2));
        const before = state.rows.length;
        if (!opts.deleteNothing) state.rows = state.rows.filter((r) => !(ids.has(r.id) && r.home_score === null && r.away_score === null && r.finalized_at === null));
        const changes = opts.lieAboutChanges ?? (before - state.rows.length);
        res.end(JSON.stringify({ success: true, results: [], meta: { changes } })); return;
      }
      res.end(JSON.stringify({ success: false, error: `stub: unexpected statement ${j.sql.slice(0, 60)}` }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { state, relay: `http://127.0.0.1:${server.address().port}`, close: async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}

async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const tmp = `${process.env.TMPDIR ?? '/tmp'}/delete-offday-selftest-${process.pid}.json`;
  const sel = selectStatement();
  eq('the select binds the sport and date and compares with the Eastern day', [sel.params, /date != date\(start_time,'-5 hours'\)/.test(sel.sql), /start_time IS NOT NULL AND start_time != ''/.test(sel.sql)], [['CFB', '2026-12-13'], true, true]);
  eq('the select reads every column (the backup)', /^SELECT \* FROM regular_season_games/.test(sel.sql), true);
  eq('the constants: 50 rows in scope, 1 held, 49 to delete, the held id', [EXPECT_ALL, HELD, EXPECT], [50, ['CFB_2026-12-13_e401874421'], 49]);
  const toDelete = world().filter((r) => !HELD.includes(r.id)).map((r) => r.id);
  const del = deleteStatement(toDelete);
  eq('the delete binds every id then the sport and date', [del.params.length, del.params.slice(-2), del.params.slice(0, 2)], [51, ['CFB', '2026-12-13'], toDelete.slice(0, 2)]);
  eq('the delete repeats the off-day predicate and the unscored guard', /AND sport = \? AND date = \? AND date != date\(start_time,'-5 hours'\) AND home_score IS NULL AND away_score IS NULL AND finalized_at IS NULL$/.test(del.sql), true);
  eq('the delete has one placeholder per id and two more', (del.sql.match(/\?/g) ?? []).length, 51);
  for (const k of [0, 48, 50]) { let m = null; try { deleteStatement(toDelete.slice(0, k).concat(Array(Math.max(0, k - 49)).fill('x'))); } catch (e) { m = e.message; } eq(`the delete is not built for ${k} ids`, /refusing to build a DELETE for/.test(m ?? ''), true); }
  { let m = null; try { deleteStatement([HELD_ID, ...toDelete.slice(1)]); } catch (e) { m = e.message; } eq('the delete is not built when it names the held row', /names a held row/.test(m ?? ''), true); }
  { let m = null; try { referencingStatement('users', toDelete); } catch (e) { m = e.message; } eq('a table that does not reference games is refused', /not a referencing table/.test(m ?? ''), true); }
  eq('the referencing count binds the ids', referencingStatement('briefs', toDelete).params.length, 49);
  eq('the real-shaped world has no problem', problemsOf(world()), []);
  const bad = (name, mutate, rx) => { const rs = world(); mutate(rs); eq(`problem: ${name}`, problemsOf(rs).some((x) => rx.test(x)), true); };
  eq('problem: 49 rows', problemsOf(world(49)).some((x) => /49 rows match, 50 expected/.test(x)), true);
  eq('problem: 51 rows', problemsOf(world(51)).some((x) => /51 rows match, 50 expected/.test(x)), true);
  eq('problem: 0 rows', problemsOf([]).some((x) => /0 rows match/.test(x)), true);
  eq('problem: not an array', problemsOf(null).length, 1);
  bad('a duplicate id', (rs) => { rs[1].id = rs[0].id; }, /not distinct/);
  bad('an id with another prefix', (rs) => { rs[3].id = 'CFB_2026-12-12_e1'; }, /does not start with/);
  bad('another sport', (rs) => { rs[4].sport = 'NFL'; }, /sport is "NFL"/);
  bad('another date', (rs) => { rs[5].date = '2026-12-14'; }, /date is "2026-12-14"/);
  bad('another phase', (rs) => { rs[6].phase = 'regular'; }, /phase is "regular"/);
  bad('a row created on another day', (rs) => { rs[10].created_at = '2026-12-12 10:00:00'; }, /is not on 2026-12-13/);
  bad('a row with no created_at', (rs) => { rs[11].created_at = null; }, /is not on 2026-12-13/);
  bad('a second scored row (a home score)', (rs) => { rs[7].home_score = 0; }, /not a held row/);
  bad('a second scored row (an away score)', (rs) => { rs[8].away_score = 3; }, /not a held row/);
  bad('a second scored row (finalised only)', (rs) => { rs[9].finalized_at = '2026-12-13 23:00:00'; }, /not a held row/);
  bad('the held row unscored', (rs) => { const h = rs.find((r) => r.id === HELD_ID); h.home_score = null; h.away_score = null; h.finalized_at = null; }, /no longer scored/);
  bad('the held row absent', (rs) => { rs.splice(rs.findIndex((r) => r.id === HELD_ID), 1, { ...rs[0], id: `${ID_PREFIX}1` }); }, /held row is not among the rows/);
  // the run, against a stub that holds the rows
  { const s = await stubRelay(world(), { refs: { briefs: 3, odds_history: 2 } });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'plan', backupPath: tmp });
    eq('plan: exit 0, no DELETE sent, all 50 rows still there', [r.code, s.state.deletes.length, s.state.rows.length], [0, 0, 50]);
    eq('plan: the backup holds the 50 rows and names the held row', [JSON.parse(fs.readFileSync(tmp, 'utf8')).rows.length, JSON.parse(fs.readFileSync(tmp, 'utf8')).held], [50, HELD]);
    eq('plan: the referencing counts and the held row are reported', [r.lines.some((l) => /briefs 3, change_log 0, game_thread_notes 0, odds_history 2/.test(l)), r.lines.some((l) => /CFB_2026-12-13_e401874421 34-51 .*HELD, not deleted/.test(l))], [true, true]);
    await s.close(); }
  { const s = await stubRelay(world(), { refs: { briefs: 3 } });
    try { fs.unlinkSync(tmp); } catch (_) { /* catch-ok: the earlier plan's backup may not exist */ }
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: exit 0, one DELETE, only the held row is left', [r.code, s.state.deletes.length, s.state.rows.map((x) => x.id)], [0, 1, [HELD_ID]]);
    eq('apply: the backup was written before and holds all 50 rows', JSON.parse(fs.readFileSync(tmp, 'utf8')).rows.length, 50);
    eq('apply: the DELETE bound the 49 ids and the sport and date, and not the held id', [s.state.deletes[0].params.length, s.state.deletes[0].params.slice(-2), s.state.deletes[0].params.includes(HELD_ID)], [51, ['CFB', '2026-12-13'], false]);
    eq('apply: the referencing rows are counted before and after and are not touched', [r.lines.some((l) => /before: briefs 3/.test(l)), r.lines.some((l) => /after: briefs 3/.test(l)), s.state.seen.filter((x) => /^DELETE/.test(x.sql)).every((x) => /regular_season_games/.test(x.sql))], [true, true, true]);
    const again = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('a second apply finds only the held row: already applied, exit 0, no second DELETE', [again.code, again.lines[0].startsWith('already applied'), s.state.deletes.length], [0, true, 1]);
    const planAgain = await run({ relay: s.relay, secret: 'good', mode: 'plan', backupPath: tmp });
    eq('a plan after the apply says the same', [planAgain.code, planAgain.lines[0].startsWith('already applied')], [0, true]);
    await s.close(); }
  for (const [name, rows, rx] of [['49 rows', world(49), /49 rows match/], ['a second scored row', world().map((r, i) => i === 0 ? { ...r, home_score: 1, away_score: 0, finalized_at: '2026-12-13 10:00:24' } : r), /not a held row/], ['another sport', world().map((r, i) => i === 0 ? { ...r, sport: 'NFL' } : r), /sport is/], ['the held row unscored', world().map((r) => r.id === HELD_ID ? { ...r, home_score: null, away_score: null, finalized_at: null } : r), /no longer scored/]]) {
    const s = await stubRelay(rows);
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq(`apply refuses ${name}: exit 1, no DELETE, rows kept`, [r.code, s.state.deletes.length, s.state.rows.length, r.lines.some((l) => rx.test(l))], [1, 0, rows.length, true]);
    await s.close();
  }
  { const s = await stubRelay([]);
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply on 0 rows is refused (not "already applied": the held row is gone too)', [r.code, s.state.deletes.length, r.lines.some((l) => /REFUSED/.test(l))], [1, 0, true]);
    await s.close(); }
  { const s = await stubRelay(world(), { lieAboutChanges: 48 });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: a DELETE that reports 48 changes fails', [r.code, r.lines.some((l) => /FAILED: the DELETE changed 48 rows, 49 expected/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay(world(), { deleteNothing: true, lieAboutChanges: 49 });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: a read-back that still finds the 49 fails even when changes said 49', [r.code, r.lines.some((l) => /FAILED: after the DELETE 50 rows still match/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay(world());
    let m = null; try { await run({ relay: s.relay, secret: 'bad', mode: 'apply', backupPath: tmp }); } catch (e) { m = e.message; }
    eq('a refused secret throws and nothing is deleted', [/d1 HTTP 401/.test(m ?? ''), s.state.rows.length], [true, 50]);
    await s.close(); }
  { const s = await stubRelay(world(), { textCount: true });
    let m = null; try { await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp }); } catch (e) { m = e.message; }
    eq('a referencing count that is text stops the run before any DELETE', [/not exactly one integer count/.test(m ?? ''), s.state.deletes.length, s.state.rows.length], [true, 0, 50]);
    await s.close(); }
  { let m = null; try { await run({ relay: 'http://127.0.0.1:1', secret: 'x', mode: 'delete', backupPath: tmp }); } catch (e) { m = e.message; } eq('a mode that is neither plan nor apply is refused', /mode must be plan or apply/.test(m ?? ''), true); }
  try { fs.unlinkSync(tmp); } catch (_) { /* catch-ok: the file is absent when no run wrote one */ }
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('delete-offday-archive-rows failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
