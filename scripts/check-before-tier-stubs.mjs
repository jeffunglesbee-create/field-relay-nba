#!/usr/bin/env node
// READ ONLY. The premise behind the "a day before the twin" tier of the cross-date stub plan (33 stubs: 29 DELETE and 4 FILL-THEN-DELETE), tested before the owner is asked to approve it.
// docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, section "Found 2026-12-19". The plan's evidence for this tier is only "the same two clubs, one day before the twin". That would be wrong
// if the same two clubs really played a second game near those dates. One game between two clubs is one ESPN-id row; a second real game would be a second ESPN-id row.
//
//   A  for each of the 33 stubs, every row of either game table within 3 days of the stub's date whose two clubs (resolveTeamKey, unordered, the census's own key) are the stub's two clubs,
//      other than the stub and its twin: split into rows WITH an ESPN event id (a possible second game) and rows without (other stubs of the same match).
//      verdict no-other-game when none has an id; OTHER-GAME otherwise.
//   B  is the twin's date its Eastern calendar date, and is the stub's date the day before it? (the twin's start_time read in America/New_York).
//   C  the day each stub was created (created_at).
//
// It sends SELECT statements only and writes a file. It deletes and updates nothing.
//   RELAY_SHARED_SECRET=... node scripts/check-before-tier-stubs.mjs
//   node scripts/check-before-tier-stubs.mjs --self-test
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { pairKey, TABLES, DAY } from './read-cross-date-stubs.mjs';

export const APPROVED_RECORD = 'outbox/cross-date-stub-plan-2026-12-19T16-03-45-313Z.json';
export const EXPECT = 33;
export const EXPECT_FILL = 4;
export const WINDOW_DAYS = 3;
export const TABLE = 'regular_season_games';
const COLUMNS = 'id, date, home, away, espn_event_id, start_time, created_at';

const ET = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
export const easternDate = (startTime) => { const t = Date.parse(startTime); return Number.isNaN(t) ? null : ET.format(new Date(t)); };
const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const hasId = (r) => r.espn_event_id !== null && r.espn_event_id !== undefined && String(r.espn_event_id).trim() !== '';

/** The tier out of the committed plan record: relation before, regular_season_games, DELETE or FILL-THEN-DELETE. Throws unless it is the 33 that were shown to the owner. */
export function tierOf(record) {
  if (record === null || typeof record !== 'object' || !Array.isArray(record.rows)) throw new Error('the plan record has no rows');
  if (record.wrote_nothing !== true) throw new Error('the plan record does not say wrote_nothing: true');
  const rows = record.rows.filter((r) => r.relation === 'before' && r.table === TABLE && (r.action === 'DELETE' || r.action === 'FILL-THEN-DELETE'));
  if (rows.length !== EXPECT) throw new Error(`the plan record holds ${rows.length} rows of this tier, ${EXPECT} expected`);
  if (new Set(rows.map((r) => r.stub)).size !== rows.length) throw new Error('the tier stub ids are not distinct');
  const fills = rows.filter((r) => r.action === 'FILL-THEN-DELETE').length;
  if (fills !== EXPECT_FILL) throw new Error(`the tier holds ${fills} FILL-THEN-DELETE rows, ${EXPECT_FILL} expected`);
  return rows;
}

/** The two dates a window query reads between (inclusive). */
export function windowOf(day) {
  if (!DAY.test(day)) throw new Error(`not a day: ${JSON.stringify(day)}`);
  return [shift(day, -WINDOW_DAYS), shift(day, WINDOW_DAYS)];
}

/** One stub: A, B and C against the rows read in its window (rows from both tables, each with .table). */
export function checkOne(a, rows) {
  const stub = rows.find((r) => r.table === TABLE && r.id === a.stub);
  const twin = rows.find((r) => r.table === TABLE && r.id === a.twin);
  const out = { stub: a.stub, twin: a.twin, action: a.action, stub_date: a.stub_date, twin_date: a.twin_date, window: windowOf(a.stub_date), problems: [] };
  if (stub === undefined) out.problems.push('the stub was not in its own window read');
  if (twin === undefined) out.problems.push('the twin was not in the stub window read');
  const key = stub === undefined ? null : pairKey(stub);
  if (key === null) out.problems.push('the stub has no pairable club key');
  const others = key === null ? [] : rows.filter((r) => pairKey(r) === key && !(r.table === TABLE && (r.id === a.stub || r.id === a.twin)));
  const shape = (r) => ({ table: r.table, id: r.id, date: r.date, days_from_stub: Math.round((Date.parse(`${r.date}T00:00:00Z`) - Date.parse(`${a.stub_date}T00:00:00Z`)) / 86400000), days_from_twin: Math.round((Date.parse(`${r.date}T00:00:00Z`) - Date.parse(`${a.twin_date}T00:00:00Z`)) / 86400000), espn_event_id: hasId(r) ? String(r.espn_event_id) : null, start_time: r.start_time ?? null, created_at: r.created_at ?? null });
  out.others_with_id = others.filter(hasId).map(shape);
  out.others_without_id = others.filter((r) => !hasId(r)).map(shape);
  out.twin_start_time = twin === undefined ? null : twin.start_time ?? null;
  out.twin_eastern_date = out.twin_start_time === null ? null : easternDate(out.twin_start_time);
  out.twin_date_is_eastern_date = out.twin_eastern_date === null ? null : out.twin_eastern_date === a.twin_date;
  out.stub_is_day_before_twin = Math.round((Date.parse(`${a.twin_date}T00:00:00Z`) - Date.parse(`${a.stub_date}T00:00:00Z`)) / 86400000) === 1;
  out.stub_created_day = stub === undefined || typeof stub.created_at !== 'string' ? null : stub.created_at.slice(0, 10);
  out.verdict = out.problems.length > 0 ? 'UNREAD' : out.others_with_id.length > 0 ? 'OTHER-GAME' : 'no-other-game';
  return out;
}

export function summarize(results) {
  const count = (f) => results.filter(f).length;
  const created = {};
  for (const r of results) { const k = r.stub_created_day ?? 'unknown'; created[k] = (created[k] ?? 0) + 1; }
  const copyDays = {};
  for (const r of results) for (const o of r.others_without_id) { const k = String(o.days_from_twin); copyDays[k] = (copyDays[k] ?? 0) + 1; }
  return {
    checked: results.length,
    no_other_game: count((r) => r.verdict === 'no-other-game'),
    other_game: count((r) => r.verdict === 'OTHER-GAME'),
    unread: count((r) => r.verdict === 'UNREAD'),
    twin_date_is_eastern_date: count((r) => r.twin_date_is_eastern_date === true),
    twin_date_not_eastern_date: count((r) => r.twin_date_is_eastern_date === false),
    twin_without_start_time: count((r) => r.twin_date_is_eastern_date === null),
    stub_is_day_before_twin: count((r) => r.stub_is_day_before_twin === true),
    stub_created_days: created,
    other_stub_rows: results.reduce((a, r) => a + r.others_without_id.length, 0),
    other_stub_days_from_twin: copyDays,
    other_id_rows: results.reduce((a, r) => a + r.others_with_id.length, 0),
  };
}

export async function select(relay, secret, q) {
  if (!/^SELECT /.test(q.sql)) throw new Error('this check sends SELECT statements only');
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON`); }
  if (r.status !== 200 || body.success === false || body.ok === false || !Array.isArray(body.results)) throw new Error(`d1 HTTP ${r.status}`);
  return body.results;
}

/** Every MLS row of one table between two dates, inclusive, shaped like the census's. A malformed row throws; it is never "no row". */
export async function readWindow(relay, secret, table, from, to) {
  if (!TABLES.includes(table)) throw new Error(`not a game table: ${table}`);
  const rows = await select(relay, secret, { sql: `SELECT ${COLUMNS} FROM ${table} WHERE sport = ? AND date >= ? AND date <= ? ORDER BY date, id`, params: ['MLS', from, to] });
  return rows.map((x) => {
    if (x === null || typeof x !== 'object' || typeof x.id !== 'string' || !DAY.test(String(x.date)) || typeof x.home !== 'string' || typeof x.away !== 'string') throw new Error(`${table}: a row of the window read was not well-formed`);
    return { table, id: x.id, date: String(x.date), home: x.home, away: x.away, espn_event_id: x.espn_event_id ?? null, start_time: typeof x.start_time === 'string' && x.start_time !== '' ? x.start_time : null, created_at: typeof x.created_at === 'string' ? x.created_at : null };
  });
}

export async function checkAll(tier, readRows) {
  const results = [];
  let rowsRead = 0;
  for (const a of tier) {
    const [from, to] = windowOf(a.stub_date);
    const rows = [];
    for (const table of TABLES) rows.push(...await readRows(table, from, to));
    rowsRead += rows.length;
    results.push(checkOne(a, rows));
  }
  return { results, rowsRead };
}

async function main() {
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) { console.error('RELAY_SHARED_SECRET is not set'); process.exit(1); }
  const relay = process.env.RELAY_URL ?? 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const tier = tierOf(JSON.parse(fs.readFileSync(APPROVED_RECORD, 'utf8')));
  const { results, rowsRead } = await checkAll(tier, (table, from, to) => readWindow(relay, secret, table, from, to));
  const s = summarize(results);
  const lines = [
    `coverage: ${s.checked} of ${EXPECT} tier stubs (${tier.filter((a) => a.action === 'DELETE').length} DELETE, ${tier.filter((a) => a.action === 'FILL-THEN-DELETE').length} FILL-THEN-DELETE) read in a window of ${WINDOW_DAYS} days either side, both game tables, ${rowsRead} rows read; unread ${s.unread}`,
    `A  a second game between the same two clubs: ${s.other_game} of ${s.checked} stubs have another row WITH an ESPN event id in the window (${s.other_id_rows} rows); ${s.no_other_game} have none`,
    `A  other rows of the same two clubs WITHOUT an id (other stubs of the same match): ${s.other_stub_rows}, by days from the twin's date: ${JSON.stringify(s.other_stub_days_from_twin)}`,
    `B  the twin's date is its Eastern calendar date for ${s.twin_date_is_eastern_date} of ${s.checked} (not for ${s.twin_date_not_eastern_date}; no start_time for ${s.twin_without_start_time}); the stub is the day before the twin for ${s.stub_is_day_before_twin} of ${s.checked}`,
    `C  stubs by the day they were created: ${JSON.stringify(s.stub_created_days)}`,
    ...results.filter((r) => r.verdict !== 'no-other-game').map((r) => `  ${r.verdict}: ${r.stub} (${r.problems.join('; ')}${r.others_with_id.map((o) => `${o.table}:${o.id} ${o.date}`).join(', ')})`),
    'NOTHING WAS WRITTEN. SELECT statements only.',
  ];
  for (const l of lines) console.log(l);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync('outbox', { recursive: true });
  fs.writeFileSync(`outbox/before-tier-stub-check-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), wrote_nothing: true, record: APPROVED_RECORD, window_days: WINDOW_DAYS, rows_read: rowsRead, summary: s, results }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((l) => `- ${l}`).join('\n') + '\n');
}

// ---------------------------------------------------------------- self-test
async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const threw = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };
  const val = (f) => { try { return f(); } catch (e) { return { threw: e.message }; } };
  const reg = TABLE;
  const row = (id, date, home, away, o = {}) => ({ table: reg, id, date, home, away, espn_event_id: null, start_time: null, created_at: '2026-06-30 10:00:00', ...o });
  const a0 = { stub: '2026-07-31-mls-chi-clt', twin: 'FIFA World Cup 2026_2026-08-01_chicago_charlotte', stub_date: '2026-07-31', twin_date: '2026-08-01', action: 'FILL-THEN-DELETE', relation: 'before', table: reg };
  const stub = row(a0.stub, '2026-07-31', 'Chicago Fire FC', 'Charlotte FC');
  const twin = row(a0.twin, '2026-08-01', 'Chicago', 'Charlotte', { espn_event_id: '761780', start_time: '2026-08-02T00:30Z', created_at: '2026-08-01 12:00:00' });
  const copy = row('2026-08-02-mls-chi-clt', '2026-08-02', 'Chicago Fire FC', 'Charlotte FC', { created_at: '2026-07-06 10:00:00' });
  const unrelated = row('2026-08-01-mls-x-y', '2026-08-01', 'Seattle Sounders FC', 'Portland Timbers', { espn_event_id: '555' });
  // ---- tierOf
  const mk = (i, o = {}) => ({ table: reg, stub: `s${i}`, twin: `t${i}`, stub_date: '2026-07-31', twin_date: '2026-08-01', relation: 'before', action: i < EXPECT_FILL ? 'FILL-THEN-DELETE' : 'DELETE', ...o });
  const tierRows = Array.from({ length: EXPECT }, (_, i) => mk(i));
  const noise = [mk(100, { relation: 'after-utc' }), mk(101, { action: 'HOLD' }), mk(102, { table: 'postseason_games' })];
  const record = { wrote_nothing: true, rows: [...noise, ...tierRows] };
  eq('tierOf: exactly the before-relation DELETE and FILL rows of the regular table', val(() => tierOf(record).map((r) => r.stub)), tierRows.map((r) => r.stub));
  eq('tierOf: 32 rows is not 33', await threw(() => tierOf({ ...record, rows: record.rows.slice(0, -1) })), `the plan record holds ${EXPECT - 1} rows of this tier, ${EXPECT} expected`);
  eq('tierOf: 34 rows is not 33', await threw(() => tierOf({ ...record, rows: [...record.rows, mk(200)] })), `the plan record holds ${EXPECT + 1} rows of this tier, ${EXPECT} expected`);
  eq('tierOf: a repeated stub is refused', await threw(() => tierOf({ ...record, rows: [...noise, ...tierRows.slice(1), mk(1, { stub: 's2' })] })), 'the tier stub ids are not distinct');
  eq('tierOf: the wrong number of FILL rows is refused', await threw(() => tierOf({ ...record, rows: [...noise, ...tierRows.map((r, i) => (i === 0 ? { ...r, action: 'DELETE' } : r))] })), `the tier holds ${EXPECT_FILL - 1} FILL-THEN-DELETE rows, ${EXPECT_FILL} expected`);
  eq('tierOf: a record that is not a plan is refused', await threw(() => tierOf({ ...record, wrote_nothing: false })), 'the plan record does not say wrote_nothing: true');
  eq('tierOf: no rows is refused', await threw(() => tierOf({})), 'the plan record has no rows');
  const real = (() => { try { return JSON.parse(fs.readFileSync(APPROVED_RECORD, 'utf8')); } catch (e) { return { error: e.message }; } })();
  eq('the committed plan record holds this tier of 33, 4 of them FILL', val(() => { const t = tierOf(real); return [t.length, t.filter((r) => r.action === 'FILL-THEN-DELETE').length]; }), [EXPECT, EXPECT_FILL]);
  // ---- helpers
  eq('windowOf: three days either side, inclusive', val(() => windowOf('2026-08-01')), ['2026-07-29', '2026-08-04']);
  eq('windowOf: crosses a month and a year', [val(() => windowOf('2026-03-01')), val(() => windowOf('2026-12-31'))], [['2026-02-26', '2026-03-04'], ['2026-12-28', '2027-01-03']]);
  eq('windowOf: not a day is refused', (val(() => windowOf('Aug 1'))).threw, 'not a day: "Aug 1"');
  eq('easternDate: a 00:30Z kickoff is the evening before in New York', [easternDate('2026-08-02T00:30Z'), easternDate('2026-08-02T04:30Z'), easternDate('2026-12-02T04:30Z'), easternDate('2026-12-02T05:30Z'), easternDate('nonsense')], ['2026-08-01', '2026-08-02', '2026-12-01', '2026-12-02', null]);
  eq('hasId: null, empty and blank are not ids; a number and text are', [null, undefined, '', '  ', 0, '761780', 761780].map((v) => hasId({ espn_event_id: v })), [false, false, false, false, true, true, true]);
  // ---- checkOne
  const clean = val(() => checkOne(a0, [stub, twin, copy, unrelated]));
  eq('checkOne: a stub, its twin and a same-match stub copy: no other game', [clean.verdict, clean.others_with_id.length, clean.others_without_id.length], ['no-other-game', 0, 1]);
  eq('checkOne: the copy is counted a day after the twin and two days after the stub', [clean.others_without_id[0].days_from_twin, clean.others_without_id[0].days_from_stub, clean.others_without_id[0].id], [1, 2, copy.id]);
  eq('checkOne: a different pair of clubs is not an "other" row', [...clean.others_with_id, ...clean.others_without_id].some((o) => o.id === unrelated.id), false);
  eq('checkOne: the stub and the twin are not listed as others', [...clean.others_with_id, ...clean.others_without_id].some((o) => o.id === a0.stub || o.id === a0.twin), false);
  eq('checkOne: B, the twin 00:30Z on 08-02 is the Eastern date 08-01, which is its date; the stub is the day before', [clean.twin_eastern_date, clean.twin_date_is_eastern_date, clean.stub_is_day_before_twin], ['2026-08-01', true, true]);
  eq('checkOne: C, the stub was created on 2026-06-30', clean.stub_created_day, '2026-06-30');
  const second = row('401234', '2026-08-03', 'Charlotte FC', 'Chicago Fire FC', { espn_event_id: '999111', start_time: '2026-08-03T23:30Z' });
  const other = val(() => checkOne(a0, [stub, twin, second]));
  eq('checkOne: another ESPN-id row for the same two clubs (home and away swapped) is OTHER-GAME', [other.verdict, other.others_with_id.map((o) => [o.id, o.days_from_twin])], ['OTHER-GAME', [['401234', 2]]]);
  const farOther = val(() => checkOne(a0, [stub, twin, row('x-far', '2026-08-30', 'Chicago Fire FC', 'Charlotte FC', { espn_event_id: '3' })]));
  eq('checkOne: it only judges the rows it is given, so a window read decides the window', farOther.verdict, 'OTHER-GAME');
  const ps = val(() => checkOne(a0, [stub, twin, { ...second, table: 'postseason_games' }]));
  eq('checkOne: an ESPN-id row in the postseason table counts too', ps.verdict, 'OTHER-GAME');
  const sameIdOtherTable = val(() => checkOne(a0, [stub, twin, { ...copy, table: 'postseason_games', id: a0.stub }]));
  eq('checkOne: a postseason row that merely shares the stub id is not the stub, and is an other row', [sameIdOtherTable.others_without_id.length, sameIdOtherTable.verdict], [1, 'no-other-game']);
  const noStub = val(() => checkOne(a0, [twin]));
  eq('checkOne: a stub that was not read is UNREAD, not "no other game"', [noStub.verdict, noStub.problems.includes('the stub was not in its own window read')], ['UNREAD', true]);
  const noTwin = val(() => checkOne(a0, [stub]));
  eq('checkOne: a twin that was not read is UNREAD', [noTwin.verdict, noTwin.problems.includes('the twin was not in the stub window read')], ['UNREAD', true]);
  const unpair = val(() => checkOne(a0, [{ ...stub, home: 'TBC Home' }, twin]));
  eq('checkOne: a stub with a placeholder club is UNREAD', [unpair.verdict, unpair.problems.includes('the stub has no pairable club key')], ['UNREAD', true]);
  const noStart = val(() => checkOne(a0, [stub, { ...twin, start_time: null }]));
  eq('checkOne: a twin with no start_time has no Eastern date and is not called false', [noStart.twin_eastern_date, noStart.twin_date_is_eastern_date], [null, null]);
  const wrongDay = val(() => checkOne(a0, [stub, { ...twin, start_time: '2026-08-02T15:00Z' }]));
  eq('checkOne: a twin whose Eastern date is not its stored date is flagged false', wrongDay.twin_date_is_eastern_date, false);
  const notBefore = val(() => checkOne({ ...a0, stub_date: '2026-07-30' }, [{ ...stub, date: '2026-07-30' }, twin]));
  eq('checkOne: a stub two days before the twin is not "the day before"', notBefore.stub_is_day_before_twin, false);
  // ---- summarize
  const pad = [clean, other, noStub, { ...clean, stub_created_day: '2026-07-06' }, noStart];
  const sm = val(() => summarize(pad));
  eq('summarize: counts by verdict, with the denominator', [sm.checked, sm.no_other_game, sm.other_game, sm.unread], [5, 3, 1, 1]);
  eq('summarize: counts the Eastern-date and day-before findings', [sm.twin_date_is_eastern_date, sm.twin_date_not_eastern_date, sm.twin_without_start_time, sm.stub_is_day_before_twin], [4, 0, 1, 5]);
  eq('summarize: stubs by creation day, unknown kept', sm.stub_created_days, { '2026-06-30': 3, unknown: 1, '2026-07-06': 1 });
  eq('summarize: the other-stub rows by days from the twin, and the ESPN-id other rows', [sm.other_stub_rows, sm.other_stub_days_from_twin, sm.other_id_rows], [2, { '1': 2 }, 1]);
  // ---- checkAll reads both tables for each stub, over the window
  const calls = [];
  const world = { [reg]: [stub, twin, copy], postseason_games: [] };
  const all = await checkAll([a0], async (table, from, to) => { calls.push([table, from, to]); return world[table].filter((r) => r.date >= from && r.date <= to); });
  eq('checkAll: both game tables are read, over the stub window', calls, [[reg, '2026-07-28', '2026-08-03'], ['postseason_games', '2026-07-28', '2026-08-03']]);
  eq('checkAll: the rows read are counted', [all.rowsRead, all.results[0].verdict], [3, 'no-other-game']);
  // ---- the relay helpers, against a stub relay
  const seen = [];
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); seen.push({ ...j, secret: req.headers['x-field-relay'] });
      if (req.headers['x-field-relay'] !== 'good') { res.writeHead(401); res.end('{"error":"no"}'); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      if (j.params[2] === 'BAD') { res.end(JSON.stringify({ success: true, results: [{ id: 7, date: 'x' }] })); return; }
      if (j.params[2] === 'NORES') { res.end(JSON.stringify({ success: true })); return; }
      res.end(JSON.stringify({ success: true, results: [{ id: 'a', date: '2026-08-01', home: 'A', away: 'B', espn_event_id: null, start_time: '', created_at: '2026-06-30 10:00:00' }] }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const got = await readWindow(url, 'good', reg, '2026-07-29', '2026-08-04').catch((e) => `THREW ${e.message}`);
  eq('readWindow: binds the sport and both dates, sends the secret, shapes the row', [seen.at(-1).params, seen.at(-1).secret, Array.isArray(got) ? got[0] : got], [['MLS', '2026-07-29', '2026-08-04'], 'good', { table: reg, id: 'a', date: '2026-08-01', home: 'A', away: 'B', espn_event_id: null, start_time: null, created_at: '2026-06-30 10:00:00' }]);
  eq('readWindow: the statement is a SELECT of both bounds, inclusive, from the named table', /^SELECT id, date, home, away, espn_event_id, start_time, created_at FROM regular_season_games WHERE sport = \? AND date >= \? AND date <= \?/.test(seen.at(-1).sql), true);
  eq('readWindow: a table that is not a game table is refused before sending', [await threw(() => readWindow(url, 'good', 'briefs', 'a', 'b')), seen.at(-1).sql.includes('briefs')], ['not a game table: briefs', false]);
  eq('readWindow: a malformed row throws, it is not skipped', await threw(() => readWindow(url, 'good', reg, 'x', 'BAD')), 'regular_season_games: a row of the window read was not well-formed');
  eq('readWindow: an answer with no results array throws', await threw(() => readWindow(url, 'good', reg, 'x', 'NORES')), 'd1 HTTP 200');
  eq('readWindow: a refused secret throws, it is not an empty window', await threw(() => readWindow(url, 'bad', reg, 'x', 'y')), 'd1 HTTP 401');
  const before = seen.length;
  eq('select: a statement that is not a SELECT is refused before it is sent', [await threw(() => select(url, 'good', { sql: 'DELETE FROM regular_season_games', params: [] })), seen.length], ['this check sends SELECT statements only', before]);
  await new Promise((r) => server.close(r));
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('check-before-tier-stubs failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
