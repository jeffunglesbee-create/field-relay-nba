#!/usr/bin/env node
// One-shot, owner-authorised (2026-12-14: "Yes", to "delete the 50 CFB rows dated 2026-12-13 from the regular_season_games table in the archive database"):
// docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md, Task 2. The rows are scheduled bowl-season games (kickoffs 2026-12-12 to 2027-01-26) that the journalism
// cycle stamped with 2026-12-13 because ESPN's CFB scoreboard ignored dates=; the writer is fixed (05b16955) and this removes what it wrote before the fix.
//
//   RELAY_SHARED_SECRET=... node scripts/delete-offday-archive-rows.mjs --plan      read only: validates the rows, writes the backup, counts what references them
//   RELAY_SHARED_SECRET=... node scripts/delete-offday-archive-rows.mjs --apply     the same validation, then the DELETE, then a read-back
//   node scripts/delete-offday-archive-rows.mjs --self-test
//
// It refuses (exit 1, nothing written) unless the rows are EXACTLY as measured on 2026-12-13/14: 50 of them, all sport CFB, all dated 2026-12-13, ids CFB_2026-12-13_e<espn id>,
// phase post-season, all created on 2026-12-13, and each one UNSCORED, or else scored with a TWIN: the first run (2026-12-14, run 49287739944) refused on one row that is scored and
// finalised (the 2026-12-12 game, ESPN event 401874421, which the CC-CMD had called unscored). A scored row is deleted only when another row of the same ESPN event, correctly
// dated, carries the same final and a finalised stamp, so that no result is lost with it. The full rows are written to outbox/ BEFORE the delete (the backup: opening_odds is lost with a
// row and exists nowhere else), the DELETE repeats the same predicate beside the 50 bound ids, it must change exactly 50 rows, and the read-back must find none.
//
// It does NOT touch the rows other tables hold for these games (briefs, change_log, game_thread_notes, odds_history, all keyed by game_id): the owner's word named the 50
// archive rows. It COUNTS them before and after and prints the numbers, so a reader knows what the delete leaves behind.
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export const TABLE = 'regular_season_games';
export const SPORT = 'CFB';
export const DATE = '2026-12-13';
export const EXPECT = 50;
export const ID_PREFIX = `${SPORT}_${DATE}_e`;
export const PHASE = 'post-season';
export const REFERENCING = ['briefs', 'change_log', 'game_thread_notes', 'odds_history'];

/** The rows to delete: this sport and date, dated off the Eastern day of their own start_time. SELECT * so the backup holds every column. */
export function selectStatement() {
  return { sql: `SELECT * FROM ${TABLE} WHERE sport = ? AND date = ? AND start_time IS NOT NULL AND start_time != '' AND date != date(start_time,'-5 hours') ORDER BY id`, params: [SPORT, DATE] };
}

/** The DELETE: the same off-day predicate beside the exact ids (what is scored was validated, with its twin, just before). */
export function deleteStatement(ids) {
  if (!Array.isArray(ids) || ids.length !== EXPECT) throw new Error(`refusing to build a DELETE for ${Array.isArray(ids) ? ids.length : 'no'} ids; ${EXPECT} expected`);
  return {
    sql: `DELETE FROM ${TABLE} WHERE id IN (${ids.map(() => '?').join(',')}) AND sport = ? AND date = ? AND date != date(start_time,'-5 hours')`,
    params: [...ids, SPORT, DATE],
  };
}

/** The Eastern calendar day of an instant (America/New_York), or null: the day a row's `date` must equal. */
export function easternDay(value) {
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

/** Rows of the same ESPN events under other ids: the twins a scored row needs before it may be deleted. */
export function twinStatement(events, ids) {
  if (!Array.isArray(events) || events.length === 0) throw new Error('no events to look for twins of');
  return { sql: `SELECT id, espn_event_id, sport, date, start_time, home_score, away_score, finalized_at FROM ${TABLE} WHERE espn_event_id IN (${events.map(() => '?').join(',')}) AND id NOT IN (${ids.map(() => '?').join(',')})`, params: [...events, ...ids] };
}

export function referencingStatement(table, ids) {
  if (!REFERENCING.includes(table)) throw new Error(`not a referencing table: ${table}`);
  return { sql: `SELECT COUNT(*) AS n FROM ${table} WHERE game_id IN (${ids.map(() => '?').join(',')})`, params: [...ids] };
}

/** Every reason the rows are not exactly the 50 this was written for. An empty list means they are. */
export function problemsOf(rows, twins = []) {
  const p = [];
  if (!Array.isArray(rows)) return ['the read did not answer an array of rows'];
  if (rows.length !== EXPECT) p.push(`${rows.length} rows match, ${EXPECT} expected`);
  const ids = rows.map((r) => r.id);
  if (new Set(ids).size !== ids.length) p.push('the ids are not distinct');
  for (const r of rows) {
    if (typeof r.id !== 'string' || !r.id.startsWith(ID_PREFIX)) p.push(`${r.id}: the id does not start with ${ID_PREFIX}`);
    if (r.sport !== SPORT) p.push(`${r.id}: sport is ${JSON.stringify(r.sport)}, not ${SPORT}`);
    if (r.date !== DATE) p.push(`${r.id}: date is ${JSON.stringify(r.date)}, not ${DATE}`);
    if (r.phase !== PHASE) p.push(`${r.id}: phase is ${JSON.stringify(r.phase)}, not ${PHASE}`);
    if (r.home_score !== null || r.away_score !== null || r.finalized_at !== null) {
      const twin = twins.find((t) => t.espn_event_id === r.espn_event_id && t.id !== r.id && t.sport === SPORT && t.date !== DATE && t.date === easternDay(t.start_time)
        && r.home_score !== null && t.home_score === r.home_score && t.away_score === r.away_score && t.finalized_at !== null && t.finalized_at !== undefined);
      if (twin === undefined) p.push(`${r.id}: it is scored or finalised (${r.home_score}-${r.away_score}, ${r.finalized_at}) and no correctly dated twin row carries the same final`);
    }
    if (typeof r.created_at !== 'string' || !r.created_at.startsWith(DATE)) p.push(`${r.id}: created_at ${JSON.stringify(r.created_at)} is not on ${DATE}`);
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

function twinText(twins, r) {
  const mine = twins.filter((t) => t.espn_event_id === r.espn_event_id);
  return mine.length === 0 ? 'none' : mine.map((t) => `${t.id} date ${t.date} start ${t.start_time} ${t.home_score}-${t.away_score} finalised ${t.finalized_at}`).join(' | ');
}

async function readTwins(relay, secret, scored, ids) {
  const events = [...new Set(scored.map((r) => r.espn_event_id))];
  const b = await d1(relay, secret, twinStatement(events, ids));
  if (!Array.isArray(b.results)) throw new Error('the twin read did not answer a results array');
  return b.results;
}

async function referencing(relay, secret, ids) {
  const out = Object.create(null);
  for (const t of REFERENCING) out[t] = await count(relay, secret, referencingStatement(t, ids), `${t} references`);
  return out;
}

/** mode 'plan' reads only; mode 'apply' deletes. Returns { code, lines, artifact }; writes `backupPath` before any DELETE. */
export async function run({ relay, secret, mode, backupPath }) {
  if (mode !== 'plan' && mode !== 'apply') throw new Error(`mode must be plan or apply, not ${JSON.stringify(mode)}`);
  const lines = [];
  const rows = await readRows(relay, secret);
  if (mode === 'apply' && rows.length === 0) {
    lines.push(`already applied: 0 rows match (${SPORT}, ${DATE}, off the Eastern day of their start_time); nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, alreadyApplied: true } };
  }
  const scored = rows.filter((r) => r.home_score !== null || r.away_score !== null || r.finalized_at !== null);
  const twins = scored.length === 0 ? [] : await readTwins(relay, secret, scored, rows.map((r) => r.id));
  for (const r of scored) lines.push(`scored or finalised: ${r.id} ${r.home_score}-${r.away_score} finalised ${r.finalized_at}; twins: ${twinText(twins, r)}`);
  const problems = problemsOf(rows, twins);
  const starts = rows.map((r) => r.start_time).filter((s) => typeof s === 'string').sort();
  lines.push(`rows matching: ${rows.length}; start_time ${starts[0]} to ${starts.at(-1)}; with an opening_odds capture: ${rows.filter((r) => r.opening_odds !== null && r.opening_odds !== undefined).length}`);
  if (problems.length > 0) {
    lines.push(`REFUSED: ${problems.length} problem(s), nothing was written:`, ...problems.slice(0, 20).map((x) => `  ${x}`));
    return { code: 1, lines, artifact: { mode, applied: false, problems } };
  }
  const ids = rows.map((r) => r.id);
  const before = await referencing(relay, secret, ids);
  lines.push(`rows in other tables that name these games (game_id), before: ${REFERENCING.map((t) => `${t} ${before[t]}`).join(', ')}`);
  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts: new Date().toISOString(), mode, table: TABLE, count: rows.length, rows }, null, 2));
  if (mode === 'plan') {
    lines.push(`plan only: ${rows.length} rows validated and backed up; nothing was written`);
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
  lines.push(`read-back: ${left.length} rows still match`);
  if (left.length !== 0) {
    lines.push(`FAILED: ${left.length} rows still match after the DELETE`);
    return { code: 1, lines, artifact: { mode, applied: true, changes, left: left.length, referencingBefore: before } };
  }
  const after = await referencing(relay, secret, ids);
  lines.push(`rows in other tables that name these games (game_id), after: ${REFERENCING.map((t) => `${t} ${after[t]}`).join(', ')} (not touched)`);
  lines.push(`applied: ${changes} rows deleted; backup ${backupPath}`);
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
function goodRows(n = EXPECT) {
  return Array.from({ length: n }, (_, i) => ({ id: `${ID_PREFIX}${401874400 + i}`, espn_event_id: String(401874400 + i), sport: SPORT, date: DATE, phase: PHASE, start_time: `2026-12-${String(15 + (i % 10)).padStart(2, '0')}T22:30Z`, home_score: null, away_score: null, finalized_at: null, created_at: `${DATE} 10:00:${String(24 + (i % 28)).padStart(2, '0')}`, opening_odds: i % 2 === 0 ? '{"x":1}' : null }));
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
      if (/^SELECT id, espn_event_id, sport, date, start_time/.test(j.sql)) { state.twinAsks = (state.twinAsks ?? 0) + 1; res.end(JSON.stringify({ success: true, results: opts.twins ?? [] })); return; }
      if (/^SELECT COUNT\(\*\) AS n FROM (\w+) WHERE game_id IN/.test(j.sql)) { const t = /FROM (\w+)/.exec(j.sql)[1]; res.end(JSON.stringify({ success: true, results: [{ n: opts.textCount === true ? '3' : (opts.refs?.[t] ?? 0) }] })); return; }
      if (/^DELETE FROM regular_season_games/.test(j.sql)) {
        state.deletes.push(j);
        const ids = new Set(j.params.slice(0, -2));
        const before = state.rows.length;
        if (!opts.deleteNothing) state.rows = state.rows.filter((r) => !ids.has(r.id));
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
  const ids = goodRows().map((r) => r.id);
  const del = deleteStatement(ids);
  eq('the delete binds every id then the sport and date', [del.params.length, del.params.slice(-2), del.params.slice(0, 2)], [52, ['CFB', '2026-12-13'], ids.slice(0, 2)]);
  eq('the delete repeats the off-day predicate beside the ids', /AND sport = \? AND date = \? AND date != date\(start_time,'-5 hours'\)$/.test(del.sql), true);
  eq('the delete has one placeholder per id', (del.sql.match(/\?/g) ?? []).length, 52);
  for (const k of [0, 49, 51]) { let m = null; try { deleteStatement(ids.slice(0, k).concat(Array(Math.max(0, k - 50)).fill('x'))); } catch (e) { m = e.message; } eq(`the delete is not built for ${k} ids`, /refusing to build a DELETE/.test(m ?? ''), true); }
  { let m = null; try { referencingStatement('users', ids); } catch (e) { m = e.message; } eq('a table that does not reference games is refused', /not a referencing table/.test(m ?? ''), true); }
  eq('the referencing count binds the ids', referencingStatement('briefs', ids).params.length, 50);
  eq('the good rows have no problem', problemsOf(goodRows()), []);
  const bad = (name, mutate, rx) => { const rs = goodRows(); mutate(rs); const p = problemsOf(rs); eq(`problem: ${name}`, p.some((x) => rx.test(x)), true); };
  eq('problem: 49 rows', problemsOf(goodRows(49)).some((x) => /49 rows match, 50 expected/.test(x)), true);
  eq('problem: 51 rows', problemsOf(goodRows(51)).some((x) => /51 rows match, 50 expected/.test(x)), true);
  eq('problem: 0 rows', problemsOf([]).some((x) => /0 rows match/.test(x)), true);
  eq('problem: not an array', problemsOf(null).length, 1);
  bad('a duplicate id', (rs) => { rs[1].id = rs[0].id; }, /not distinct/);
  bad('an id with another prefix', (rs) => { rs[3].id = 'CFB_2026-12-12_e1'; }, /does not start with/);
  bad('another sport', (rs) => { rs[4].sport = 'NFL'; }, /sport is "NFL"/);
  bad('another date', (rs) => { rs[5].date = '2026-12-14'; }, /date is "2026-12-14"/);
  bad('another phase', (rs) => { rs[6].phase = 'regular'; }, /phase is "regular"/);
  bad('a home score', (rs) => { rs[7].home_score = 0; }, /it is scored or finalised/);
  bad('an away score', (rs) => { rs[8].away_score = 3; }, /it is scored or finalised/);
  bad('a finalised row', (rs) => { rs[9].finalized_at = '2026-12-13 23:00:00'; }, /it is scored or finalised/);
  bad('a row created on another day', (rs) => { rs[10].created_at = '2026-12-12 10:00:00'; }, /is not on 2026-12-13/);
  bad('a row with no created_at', (rs) => { rs[11].created_at = null; }, /is not on 2026-12-13/);
  { const sc = (i) => goodRows().map((r, k) => k === i ? { ...r, home_score: 34, away_score: 51, finalized_at: '2026-12-13 10:00:24' } : r);
    const twin = (o = {}) => ({ id: 'CFB_2026-12-12_e401874400', espn_event_id: '401874400', sport: 'CFB', date: '2026-12-12', start_time: '2026-12-12T17:00Z', home_score: 34, away_score: 51, finalized_at: '2026-12-12 21:30:00', ...o });
    eq('a scored row with a correctly dated twin carrying the same final has no problem', problemsOf(sc(0), [twin()]), []);
    for (const [name, t] of [['no twin', []], ['a twin with another final', [twin({ home_score: 35 })]], ['a twin on the same wrong date', [twin({ date: '2026-12-13', id: 'CFB_2026-12-13_e401874400b' })]], ['a twin whose date is not the Eastern day of its start', [twin({ date: '2026-12-11' })]], ['a twin that is not finalised', [twin({ finalized_at: null })]], ['a twin of another event', [twin({ espn_event_id: '999' })]], ['a twin that is the row itself', [twin({ id: 'CFB_2026-12-13_e401874400' })]], ['a twin of another sport', [twin({ sport: 'NFL' })]]]) eq(`a scored row with ${name} is a problem`, problemsOf(sc(0), t).some((x) => /no correctly dated twin/.test(x)), true);
    eq('easternDay: 17:00Z on 12-12 is 12-12; 00:30Z on 01-26 is 01-25; garbage is null', [easternDay('2026-12-12T17:00Z'), easternDay('2027-01-26T00:30Z'), easternDay('x')], ['2026-12-12', '2027-01-25', null]);
    eq('twinStatement binds the events then the ids', [twinStatement(['1'], ['a', 'b']).params, /espn_event_id IN \(\?\) AND id NOT IN \(\?,\?\)$/.test(twinStatement(['1'], ['a', 'b']).sql)], [['1', 'a', 'b'], true]);
    { let m = null; try { twinStatement([], ['a']); } catch (e) { m = e.message; } eq('twinStatement refuses no events', /no events to look for twins of/.test(m ?? ''), true); }
    { const s = await stubRelay(sc(0), { twins: [twin()] });
      const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
      eq('apply: a scored row with its twin is deleted with the rest, and the twin is reported', [r.code, s.state.deletes.length, s.state.rows.length, r.lines.some((l) => /scored or finalised: CFB_2026-12-13_e401874400 34-51/.test(l) && /CFB_2026-12-12_e401874400 date 2026-12-12/.test(l))], [0, 1, 0, true]);
      await s.close(); }
    { const s = await stubRelay(sc(0), { twins: [] });
      const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
      eq('apply: a scored row with no twin refuses, nothing is deleted, and it is reported', [r.code, s.state.deletes.length, s.state.rows.length, r.lines.some((l) => /twins: none/.test(l))], [1, 0, 50, true]);
      await s.close(); }
    { const s = await stubRelay(goodRows());
      const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
      eq('the twin read is not made when no row is scored', s.state.twinAsks ?? 0, 0);
      await s.close(); } }
  // the run, against a stub that holds the rows
  { const s = await stubRelay(goodRows(), { refs: { briefs: 3, odds_history: 2 } });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'plan', backupPath: tmp });
    eq('plan: exit 0 and no DELETE sent', [r.code, s.state.deletes.length, s.state.rows.length], [0, 0, 50]);
    eq('plan: the backup holds the 50 rows', JSON.parse(fs.readFileSync(tmp, 'utf8')).rows.length, 50);
    eq('plan: the referencing counts are reported', r.lines.some((l) => /briefs 3, change_log 0, game_thread_notes 0, odds_history 2/.test(l)), true);
    await s.close(); }
  { const s = await stubRelay(goodRows(), { refs: { briefs: 3 } });
    try { fs.unlinkSync(tmp); } catch (_) { /* catch-ok: the earlier plan's backup may not exist */ }
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: exit 0, one DELETE, the rows are gone', [r.code, s.state.deletes.length, s.state.rows.length], [0, 1, 0]);
    eq('apply: the backup was written and holds the 50 rows', JSON.parse(fs.readFileSync(tmp, 'utf8')).rows.length, 50);
    eq('apply: the DELETE bound the 50 ids and the sport and date', [s.state.deletes[0].params.length, s.state.deletes[0].params.slice(-2)], [52, ['CFB', '2026-12-13']]);
    eq('apply: the referencing rows are counted before and after and are not touched', [r.lines.some((l) => /before: briefs 3/.test(l)), r.lines.some((l) => /after: briefs 3/.test(l)), s.state.seen.filter((x) => /^DELETE/.test(x.sql)).every((x) => /regular_season_games/.test(x.sql))], [true, true, true]);
    await s.close(); }
  for (const [name, rows, rx] of [['49 rows', goodRows(49), /49 rows match/], ['a scored row with no twin', goodRows().map((r, i) => i === 0 ? { ...r, home_score: 1, away_score: 0, finalized_at: '2026-12-13 10:00:24' } : r), /no correctly dated twin/], ['another sport', goodRows().map((r, i) => i === 0 ? { ...r, sport: 'NFL' } : r), /sport is/]]) {
    const s = await stubRelay(rows);
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq(`apply refuses ${name}: exit 1, no DELETE, rows kept`, [r.code, s.state.deletes.length, s.state.rows.length, r.lines.some((l) => rx.test(l))], [1, 0, rows.length, true]);
    await s.close();
  }
  { const s = await stubRelay([]);
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply on 0 rows: already applied, exit 0, no DELETE', [r.code, s.state.deletes.length, r.lines[0].startsWith('already applied')], [0, 0, true]);
    const p = await run({ relay: s.relay, secret: 'good', mode: 'plan', backupPath: tmp });
    eq('plan on 0 rows: refused, not "already applied"', [p.code, p.lines.some((l) => /REFUSED/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay(goodRows(), { lieAboutChanges: 49 });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: a DELETE that reports 49 changes fails', [r.code, r.lines.some((l) => /FAILED: the DELETE changed 49 rows/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay(goodRows(), { deleteNothing: true, lieAboutChanges: 50 });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: a read-back that still finds rows fails even when changes said 50', [r.code, r.lines.some((l) => /FAILED: 50 rows still match/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay(goodRows());
    let m = null; try { await run({ relay: s.relay, secret: 'bad', mode: 'apply', backupPath: tmp }); } catch (e) { m = e.message; }
    eq('a refused secret throws and nothing is deleted', [/d1 HTTP 401/.test(m ?? ''), s.state.rows.length], [true, 50]);
    await s.close(); }
  { const s = await stubRelay(goodRows(), { textCount: true });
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
