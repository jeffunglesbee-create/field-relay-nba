#!/usr/bin/env node
// Read-only: does the archive hold rows dated on a day other than the Eastern day of their own start_time, and how many rows of one sport label does one date hold?
// Written for docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md (Task 1's writer done condition): after the 2026-12-14 10:00Z pass, did any CFB row dated
// 2026-12-14 land off its Eastern day, and did the pass write any CFB row at all? A count of 0 off-day rows over 0 rows proves nothing, so the verdict names that case.
// SELECT only, through the authenticated /d1/execute (the way scripts/check-archive-date-keying.mjs and scripts/read-archive-label-dates.mjs read it).
//
// The Eastern day is date(start_time, '-5 hours'): Eastern Standard Time, correct for every date from 2026-11-02 to 2027-03-13 (the scan starts at 2026-11-02, the first
// day after the autumn change). It is the same answer the guard's America/New_York function gives over that window, not the same code.
//
//   RELAY_SHARED_SECRET=... node scripts/read-offday-archive-rows.mjs --sport CFB --date 2026-12-14     writes outbox/offday-archive-rows-<stamp>.json
//   node scripts/read-offday-archive-rows.mjs --self-test
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export const TABLES = ['regular_season_games', 'postseason_games'];
export const SPORT = /^[A-Za-z0-9 .-]{1,40}$/;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const SCAN_FROM = '2026-11-02';
const EXEMPT = ['golf', 'PGA Tour'];

/** The four statements. Every value is bound; the table is one of two names. */
export function statements({ sport, date }) {
  if (!SPORT.test(sport)) throw new Error(`not a sport label: ${JSON.stringify(sport)}`);
  if (!DAY.test(date)) throw new Error(`not a date: ${JSON.stringify(date)}`);
  const checkable = "start_time IS NOT NULL AND start_time != ''";
  const off = "date != date(start_time,'-5 hours')";
  const exempt = `sport NOT IN (${EXEMPT.map(() => '?').join(',')})`;
  return {
    perDate: { sql: 'SELECT date, COUNT(*) AS n, MIN(created_at) AS first_created, MAX(created_at) AS last_created FROM regular_season_games WHERE sport = ? GROUP BY date ORDER BY date DESC LIMIT 6', params: [sport] },
    offOnDate: { sql: `SELECT COUNT(*) AS n FROM regular_season_games WHERE sport = ? AND date = ? AND ${checkable} AND ${off}`, params: [sport, date] },
    mismatches: (table) => {
      if (!TABLES.includes(table)) throw new Error(`not a game table: ${table}`);
      return { sql: `SELECT date, sport, COUNT(*) AS n FROM ${table} WHERE ${checkable} AND ${exempt} AND date >= ? AND ${off} GROUP BY date, sport ORDER BY date, sport`, params: [...EXEMPT, SCAN_FROM] };
    },
    examined: (table) => {
      if (!TABLES.includes(table)) throw new Error(`not a game table: ${table}`);
      return { sql: `SELECT COUNT(*) AS n FROM ${table} WHERE ${checkable} AND ${exempt} AND date >= ?`, params: [...EXEMPT, SCAN_FROM] };
    },
  };
}

/** results array of a d1 answer, or null when the answer is not one (a failed read is never "no rows"). */
export function resultsOf(body) {
  if (body === null || typeof body !== 'object' || !Array.isArray(body.results)) return null;
  return body.results;
}

/** The one count of a COUNT(*) answer, or null when it is not exactly one integer. */
export function countOf(body) {
  const r = resultsOf(body);
  if (r === null || r.length !== 1 || r[0] === null || typeof r[0] !== 'object' || !Number.isInteger(r[0].n)) return null;
  return r[0].n;
}

/** Well-formed { date, n, first_created, last_created } rows, or null. */
export function perDateOf(body) {
  const r = resultsOf(body);
  if (r === null) return null;
  const out = [];
  for (const x of r) {
    if (x === null || typeof x !== 'object' || !DAY.test(String(x.date)) || !Number.isInteger(x.n)) return null;
    out.push({ date: String(x.date), n: x.n, first_created: x.first_created ?? null, last_created: x.last_created ?? null });
  }
  return out;
}

/** Well-formed { date, sport, n } rows, or null. */
export function mismatchesOf(body) {
  const r = resultsOf(body);
  if (r === null) return null;
  const out = [];
  for (const x of r) {
    if (x === null || typeof x !== 'object' || !DAY.test(String(x.date)) || typeof x.sport !== 'string' || !Number.isInteger(x.n)) return null;
    out.push({ date: String(x.date), sport: x.sport, n: x.n });
  }
  return out;
}

/** The verdict, from the numbers alone. Its `code` is the process exit code: only a measured off-day row is red. */
export function verdict({ sport, date, perDate, offOnDate }) {
  const row = perDate.find((r) => r.date === date);
  const rowsOnDate = row === undefined ? 0 : row.n;
  if (offOnDate > 0) return { code: 1, word: 'REFUTED', text: `${offOnDate} of ${rowsOnDate} ${sport} rows dated ${date} are off the Eastern day of their own start_time` };
  if (rowsOnDate === 0) return { code: 0, word: 'INCONCLUSIVE', text: `0 ${sport} rows are dated ${date}, so 0 off-day rows says nothing (a day with no ${sport} games reads the same)` };
  return { code: 0, word: 'CONSISTENT', text: `${rowsOnDate} ${sport} rows are dated ${date}, 0 of them off the Eastern day of their own start_time (no control: this does not show the old writer would have failed on this day)` };
}

async function d1(relay, secret, q) {
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(30000) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON`); }
  if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);
  return body;
}

export async function read({ relay, secret, sport, date }) {
  const s = statements({ sport, date });
  const perDate = perDateOf(await d1(relay, secret, s.perDate));
  if (perDate === null) throw new Error('the per-date read did not answer well-formed rows');
  const offOnDate = countOf(await d1(relay, secret, s.offOnDate));
  if (offOnDate === null) throw new Error('the off-day count did not answer one integer');
  const mismatches = Object.create(null);
  const examined = Object.create(null);
  for (const table of TABLES) {
    const m = mismatchesOf(await d1(relay, secret, s.mismatches(table)));
    if (m === null) throw new Error(`the ${table} mismatch scan did not answer well-formed rows`);
    mismatches[table] = m;
    const n = countOf(await d1(relay, secret, s.examined(table)));
    if (n === null) throw new Error(`the ${table} row count did not answer one integer`);
    examined[table] = n;
  }
  return { sport, date, perDate, offOnDate, mismatches, examined };
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const sport = arg('--sport') ?? 'CFB';
  const date = arg('--date');
  if (date === undefined) { console.error('--date YYYY-MM-DD is required'); process.exit(1); }
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) { console.error('RELAY_SHARED_SECRET is not set'); process.exit(1); }
  const relay = process.env.RELAY_URL ?? 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const got = await read({ relay, secret, sport, date });
  const v = verdict(got);
  const lines = [
    `verdict: ${v.word}: ${v.text}`,
    `${sport} rows by date (newest 6, regular_season_games): ${got.perDate.map((r) => `${r.date} n=${r.n} created ${r.first_created} to ${r.last_created}`).join(' | ')}`,
    `rows off their Eastern day since ${SCAN_FROM}, golf and PGA Tour exempt: ${TABLES.map((t) => `${t}: ${got.mismatches[t].length === 0 ? 'none' : got.mismatches[t].map((m) => `${m.sport} ${m.date} x${m.n}`).join(', ')}`).join(' | ')}`,
    `coverage: the mismatch scan examined ${TABLES.map((t) => `${got.examined[t]} rows of ${t}`).join(' and ')} (rows with a start_time, dated on or after ${SCAN_FROM}, exempt labels excluded); the off-day count is for ${sport} on ${date} only`,
  ];
  for (const l of lines) console.log(l);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync('outbox', { recursive: true });
  fs.writeFileSync(`outbox/offday-archive-rows-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), verdict: v, ...got }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((l) => `- ${l}`).join('\n') + '\n');
  process.exit(v.code);
}

// ---------------------------------------------------------------- self-test: the pure parts, then a stub relay
async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const s = statements({ sport: 'CFB', date: '2026-12-14' });
  eq('perDate binds the sport and reads regular_season_games', [s.perDate.params, /FROM regular_season_games WHERE sport = \?/.test(s.perDate.sql)], [['CFB'], true]);
  eq('offOnDate binds sport then date', s.offOnDate.params, ['CFB', '2026-12-14']);
  eq('offOnDate compares the stored date with the Eastern day of start_time', /date != date\(start_time,'-5 hours'\)/.test(s.offOnDate.sql), true);
  eq('offOnDate skips rows with no start_time', /start_time IS NOT NULL AND start_time != ''/.test(s.offOnDate.sql), true);
  eq('mismatches binds the exempt labels then the scan start', s.mismatches('regular_season_games').params, ['golf', 'PGA Tour', '2026-11-02']);
  eq('mismatches excludes the exempt labels', /sport NOT IN \(\?,\?\)/.test(s.mismatches('postseason_games').sql), true);
  eq('mismatches names the table it is given', /FROM postseason_games WHERE/.test(s.mismatches('postseason_games').sql), true);
  eq('examined uses the same predicate as mismatches without the off-day clause', [/sport NOT IN \(\?,\?\) AND date >= \?$/.test(s.examined('regular_season_games').sql), s.examined('regular_season_games').params], [true, ['golf', 'PGA Tour', '2026-11-02']]);
  for (const bad of ["x'; DROP TABLE t; --", '', 'a'.repeat(41), 'CFB\n']) { let m = null; try { statements({ sport: bad, date: '2026-12-14' }); } catch (e) { m = e.message; } eq(`a sport that is not a label is refused: ${JSON.stringify(bad).slice(0, 24)}`, /not a sport label/.test(m ?? ''), true); }
  for (const bad of ['2026-12-1', '12-14-2026', "2026-12-14'", '']) { let m = null; try { statements({ sport: 'CFB', date: bad }); } catch (e) { m = e.message; } eq(`a date that is not a date is refused: ${JSON.stringify(bad)}`, /not a date/.test(m ?? ''), true); }
  for (const fn of ['mismatches', 'examined']) { let m = null; try { s[fn]('users'); } catch (e) { m = e.message; } eq(`${fn}: a table that is not a game table is refused`, /not a game table/.test(m ?? ''), true); }
  eq('countOf reads one integer', countOf({ results: [{ n: 7 }] }), 7);
  eq('countOf reads a zero as zero', countOf({ results: [{ n: 0 }] }), 0);
  for (const [name, body] of [['no results', {}], ['null', null], ['two rows', { results: [{ n: 1 }, { n: 2 }] }], ['no rows', { results: [] }], ['text count', { results: [{ n: '7' }] }], ['a null row', { results: [null] }]]) eq(`countOf: ${name} is null, not 0`, countOf(body), null);
  eq('perDateOf reads well-formed rows', perDateOf({ results: [{ date: '2026-12-14', n: 3, first_created: 'a', last_created: 'b' }] }), [{ date: '2026-12-14', n: 3, first_created: 'a', last_created: 'b' }]);
  eq('perDateOf: an empty results array is an empty answer', perDateOf({ results: [] }), []);
  for (const [name, body] of [['no results', {}], ['a date that is not a date', { results: [{ date: 'x', n: 1 }] }], ['a text count', { results: [{ date: '2026-12-14', n: '1' }] }]]) eq(`perDateOf: ${name} is null`, perDateOf(body), null);
  eq('mismatchesOf reads well-formed rows', mismatchesOf({ results: [{ date: '2026-12-13', sport: 'CFB', n: 50 }] }), [{ date: '2026-12-13', sport: 'CFB', n: 50 }]);
  for (const [name, body] of [['no results', {}], ['no sport', { results: [{ date: '2026-12-13', n: 1 }] }], ['a text count', { results: [{ date: '2026-12-13', sport: 'CFB', n: '1' }] }]]) eq(`mismatchesOf: ${name} is null`, mismatchesOf(body), null);
  const pd = [{ date: '2026-12-14', n: 9, first_created: null, last_created: null }, { date: '2026-12-13', n: 50, first_created: null, last_created: null }];
  eq('verdict: off-day rows are REFUTED and red', [verdict({ sport: 'CFB', date: '2026-12-14', perDate: pd, offOnDate: 2 }).word, verdict({ sport: 'CFB', date: '2026-12-14', perDate: pd, offOnDate: 2 }).code], ['REFUTED', 1]);
  eq('verdict: no rows on the date is INCONCLUSIVE, not a pass', [verdict({ sport: 'CFB', date: '2026-12-15', perDate: pd, offOnDate: 0 }).word, verdict({ sport: 'CFB', date: '2026-12-15', perDate: pd, offOnDate: 0 }).code], ['INCONCLUSIVE', 0]);
  eq('verdict: rows on the date and none off is CONSISTENT', [verdict({ sport: 'CFB', date: '2026-12-14', perDate: pd, offOnDate: 0 }).word, verdict({ sport: 'CFB', date: '2026-12-14', perDate: pd, offOnDate: 0 }).code], ['CONSISTENT', 0]);
  eq('verdict: off-day rows win over a row count of 0', verdict({ sport: 'CFB', date: '2026-12-15', perDate: pd, offOnDate: 1 }).word, 'REFUTED');
  eq('verdict: the date is matched exactly, not by prefix', verdict({ sport: 'CFB', date: '2026-12-1', perDate: pd, offOnDate: 0 }).word, 'INCONCLUSIVE');
  // a stub relay: answers per statement shape, and refuses the wrong secret
  const seen = [];
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); seen.push({ secret: req.headers['x-field-relay'], sql: j.sql, params: j.params });
      if (req.headers['x-field-relay'] !== 'good') { res.writeHead(401); res.end('{"error":"no"}'); return; }
      let results;
      if (/GROUP BY date ORDER BY date DESC LIMIT 6/.test(j.sql)) results = [{ date: '2026-12-14', n: 9, first_created: '2026-12-14 10:00:20', last_created: '2026-12-14 10:00:40' }];
      else if (/GROUP BY date, sport/.test(j.sql)) results = /FROM regular_season_games/.test(j.sql) ? [{ date: '2026-12-13', sport: 'CFB', n: 50 }] : [];
      else if (/AND date = \?/.test(j.sql)) results = [{ n: 0 }];
      else results = [{ n: /FROM regular_season_games/.test(j.sql) ? 1780 : 0 }];
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ success: true, results }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const relay = `http://127.0.0.1:${server.address().port}`;
  const got = await read({ relay, secret: 'good', sport: 'CFB', date: '2026-12-14' });
  eq('read: six statements, each with the secret', [seen.length, seen.every((x) => x.secret === 'good')], [6, true]);
  eq('read: the per-date rows', got.perDate.map((r) => [r.date, r.n]), [['2026-12-14', 9]]);
  eq('read: the off-day count for the date', got.offOnDate, 0);
  eq('read: the mismatch rows per table', [got.mismatches.regular_season_games, got.mismatches.postseason_games], [[{ date: '2026-12-13', sport: 'CFB', n: 50 }], []]);
  eq('read: the examined counts per table (the denominator)', got.examined, { regular_season_games: 1780, postseason_games: 0 });
  let refused = null; try { await read({ relay, secret: 'bad', sport: 'CFB', date: '2026-12-14' }); } catch (e) { refused = e.message; }
  eq('read: a refused secret throws, it is not an empty answer', /d1 HTTP 401/.test(refused ?? ''), true);
  server.closeAllConnections(); await new Promise((r) => server.close(r));
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('read-offday-archive-rows failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
