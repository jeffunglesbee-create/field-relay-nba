#!/usr/bin/env node
// Read-only: how many archive rows with no ESPN event id (a "stub") are dated on a different day from the one ESPN-id row they are the same match as?
// Written for docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, section "Found 2026-12-19". The finding: the MLS Cup final is stored as an ESPN-id row dated 2026-12-18
// (Eastern day of a kickoff at 2026-12-19T02:00Z) and a postseason stub dated 2026-12-19 (the UTC day), and the same-slate collision census cannot see a pair that spans two
// dates. Measured by hand on three pairs; this reads all of them. SELECT only, through the authenticated /d1/execute, never a write.
//
// WHAT IT CLASSIFIES. Every row of one sport with no ESPN event id, in either game table (a "stub"), against every row of that sport that has one (a "twin"):
//   same-day                   a twin with the same two clubs and the stub's own date, and no twin on the stub's date by UTC day instead
//   same-day-and-utc           both: a same-day twin AND a twin whose UTC kickoff day is the stub's date (a series with a match on each day; not decided here)
//   cross-date-utc             no same-day twin; exactly ONE twin dated another day whose start_time falls on the stub's date in UTC. The pattern under test.
//   cross-date-utc-ambiguous   as above with more than one such twin
//   cross-date-adjacent        no same-day and no UTC-day twin, but a twin of the same two clubs dated one day either side. NOT explained by the UTC-day reading: a counterexample
//   no-twin                    no twin of the same two clubs within one day
//   placeholder                a club name that is a bracket placeholder ("TBC Away", "TBC Home": the only two the archive holds, 12 uses, read 2026-12-19), so there is nothing to pair
// The clubs are paired by resolveTeamKey (which turns "TBC Away" into the key "tbcaway", so a placeholder is excluded by name first), the census's own join key (measured 17 of 17 MLS spellings matched, where a name-prefix join missed 17 of 31 rows), unordered, so a
// home/away swap still pairs and is flagged.
//
// WHAT IT DOES NOT SAY. That a same-day twin IS the stub's match (two games of a series between the same clubs on one day do not exist, but a stub a day off and a twin on its
// own day could be two different games of a best-of-3; those land in same-day-and-utc and are listed, not resolved). resolveTeamKey is sport-blind, so only one sport is read at
// a time. Nothing here decides a cleanup: it counts.
//
//   RELAY_SHARED_SECRET=... node scripts/read-cross-date-stubs.mjs --sport MLS     writes outbox/cross-date-stubs-<stamp>.json
//   node scripts/read-cross-date-stubs.mjs --self-test
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { resolveTeamKey } from '../src/identity-resolver.js';

export const TABLES = ['regular_season_games', 'postseason_games'];
export const SPORT = /^[A-Za-z0-9 .-]{1,40}$/;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
const START = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}/;
const PLACEHOLDER = /^TB[CD]\b/i;
const COLUMNS = 'id, league, date, home, away, espn_event_id, start_time';
const NO_ID = "(espn_event_id IS NULL OR espn_event_id = '')";
const HAS_ID = "(espn_event_id IS NOT NULL AND espn_event_id != '')";
export const CLASSES = ['same-day', 'same-day-and-utc', 'cross-date-utc', 'cross-date-utc-ambiguous', 'cross-date-adjacent', 'no-twin', 'placeholder'];

/** The four statements. The sport is bound; the table is one of two names. */
export function statements({ sport }) {
  if (!SPORT.test(sport)) throw new Error(`not a sport label: ${JSON.stringify(sport)}`);
  const one = (table, where) => {
    if (!TABLES.includes(table)) throw new Error(`not a game table: ${table}`);
    return { sql: `SELECT ${COLUMNS} FROM ${table} WHERE sport = ? AND ${where} ORDER BY date, id`, params: [sport] };
  };
  return {
    stubs: (table) => one(table, NO_ID),
    twins: (table) => one(table, HAS_ID),
  };
}

/** results array of a d1 answer, or null when the answer is not one (a failed read is never "no rows"). */
export function resultsOf(body) {
  if (body === null || typeof body !== 'object' || !Array.isArray(body.results)) return null;
  return body.results;
}

/** Well-formed game rows, or null. A row needs a string id, a YYYY-MM-DD date and string clubs; start_time may be absent. */
export function rowsOf(body, table) {
  const r = resultsOf(body);
  if (r === null) return null;
  const out = [];
  for (const x of r) {
    if (x === null || typeof x !== 'object' || typeof x.id !== 'string' || !DAY.test(String(x.date)) || typeof x.home !== 'string' || typeof x.away !== 'string') return null;
    out.push({ table, id: x.id, league: x.league ?? null, date: String(x.date), home: x.home, away: x.away, espn_event_id: x.espn_event_id ?? null, start_time: typeof x.start_time === 'string' && x.start_time !== '' ? x.start_time : null });
  }
  return out;
}

const days = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
const utcDayOf = (r) => { const m = r.start_time === null ? null : START.exec(r.start_time); return m === null ? null : m[1]; };
/** Unordered pair of club keys, or null when either club is a placeholder or resolves to nothing. */
export function pairKey(r) {
  const club = (n) => (typeof n === 'string' && n !== '' && !PLACEHOLDER.test(n) ? resolveTeamKey(n) : null);
  const h = club(r.home);
  const a = club(r.away);
  return h && a ? [h, a].sort().join('|') : null;
}

/** One stub against every twin: its class and the twins that decided it. */
export function classifyOne(stub, twinsByPair) {
  const key = pairKey(stub);
  if (key === null) return { class: 'placeholder', twins: [] };
  const cands = twinsByPair.get(key) ?? [];
  const brief = (t) => ({ table: t.table, id: t.id, date: t.date, utc_day: utcDayOf(t), start_time: t.start_time, swapped: resolveTeamKey(t.home) !== resolveTeamKey(stub.home) });
  const sameDay = cands.filter((t) => t.date === stub.date);
  const utc = cands.filter((t) => t.date !== stub.date && utcDayOf(t) === stub.date);
  if (sameDay.length > 0 && utc.length === 0) return { class: 'same-day', twins: sameDay.map(brief) };
  if (sameDay.length > 0) return { class: 'same-day-and-utc', twins: [...sameDay, ...utc].map(brief) };
  if (utc.length === 1) return { class: 'cross-date-utc', twins: utc.map(brief) };
  if (utc.length > 1) return { class: 'cross-date-utc-ambiguous', twins: utc.map(brief) };
  const adjacent = cands.filter((t) => Math.abs(days(t.date, stub.date)) <= 1);
  if (adjacent.length > 0) return { class: 'cross-date-adjacent', twins: adjacent.map(brief) };
  return { class: 'no-twin', twins: [] };
}

/** Every stub classified, with the denominators. */
export function classify(stubs, twins) {
  const byPair = new Map();
  for (const t of twins) {
    const k = pairKey(t);
    if (k === null) continue;
    (byPair.get(k) ?? byPair.set(k, []).get(k)).push(t);
  }
  const rows = stubs.map((s) => ({ table: s.table, id: s.id, league: s.league, date: s.date, home: s.home, away: s.away, ...classifyOne(s, byPair) }));
  const byClass = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  const byTable = Object.fromEntries(TABLES.map((t) => [t, Object.fromEntries(CLASSES.map((c) => [c, 0]))]));
  for (const r of rows) { byClass[r.class]++; byTable[r.table][r.class]++; }
  return { stubs_examined: stubs.length, twins_examined: twins.length, twins_with_start_time: twins.filter((t) => utcDayOf(t) !== null).length, twins_with_unpairable_clubs: twins.filter((t) => pairKey(t) === null).length, byClass, byTable, rows };
}

/** The reading of the UTC-day pattern, from the counts alone. A census is not red: only a failed read is. */
export function pattern({ byClass }) {
  if (byClass['cross-date-adjacent'] > 0) return { word: 'COUNTEREXAMPLES', text: `${byClass['cross-date-adjacent']} stub(s) have a twin one day off whose kickoff is NOT on the stub's date in UTC, so the UTC-day reading does not explain every cross-date stub` };
  if (byClass['cross-date-utc'] + byClass['cross-date-utc-ambiguous'] === 0) return { word: 'NONE', text: 'no cross-date stub was found' };
  return { word: 'HOLDS', text: `${byClass['cross-date-utc'] + byClass['cross-date-utc-ambiguous']} cross-date stub(s), 0 counterexamples (a twin one day off that the UTC day does not explain)` };
}

async function d1(relay, secret, q) {
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON`); }
  if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);
  return body;
}

export async function read({ relay, secret, sport }) {
  const s = statements({ sport });
  const stubs = [];
  const twins = [];
  for (const table of TABLES) {
    const a = rowsOf(await d1(relay, secret, s.stubs(table)), table);
    if (a === null) throw new Error(`the ${table} stub read did not answer well-formed rows`);
    stubs.push(...a);
    const b = rowsOf(await d1(relay, secret, s.twins(table)), table);
    if (b === null) throw new Error(`the ${table} twin read did not answer well-formed rows`);
    twins.push(...b);
  }
  return { sport, ...classify(stubs, twins) };
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const sport = arg('--sport') ?? 'MLS';
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) { console.error('RELAY_SHARED_SECRET is not set'); process.exit(1); }
  const relay = process.env.RELAY_URL ?? 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const got = await read({ relay, secret, sport });
  const p = pattern(got);
  const pick = (c) => got.rows.filter((r) => r.class === c);
  const show = (r) => `${r.table} ${r.id} (${r.home} v ${r.away}, dated ${r.date}) <- ${r.twins.map((t) => `${t.table} ${t.id} dated ${t.date}, kickoff ${t.start_time}${t.swapped ? ', home/away swapped' : ''}`).join(' ; ')}`;
  const lines = [
    `pattern: ${p.word}: ${p.text}`,
    `coverage: ${got.stubs_examined} ${sport} stub rows (no ESPN id; ${TABLES.map((t) => `${t}: ${got.rows.filter((r) => r.table === t).length}`).join(', ')}) against ${got.twins_examined} ${sport} rows with an ESPN id, ${got.twins_with_start_time} of them with a start_time (the UTC-day test needs one), ${got.twins_with_unpairable_clubs} unpairable by club name`,
    `by class: ${CLASSES.map((c) => `${c} ${got.byClass[c]}`).join(' | ')}`,
    ...TABLES.map((t) => `  ${t}: ${CLASSES.map((c) => `${c} ${got.byTable[t][c]}`).join(' | ')}`),
    ...['cross-date-utc', 'cross-date-utc-ambiguous', 'cross-date-adjacent', 'same-day-and-utc'].flatMap((c) => [`${c} (${pick(c).length}):`, ...pick(c).slice(0, 60).map((r) => `  ${show(r)}`)]),
  ];
  for (const l of lines) console.log(l);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync('outbox', { recursive: true });
  fs.writeFileSync(`outbox/cross-date-stubs-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), pattern: p, ...got }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((l) => `- ${l}`).join('\n') + '\n');
}

// ---------------------------------------------------------------- self-test: the pure parts, then a stub relay
// The fixtures use the club names and dates read from the archive on 2026-12-19; the ids are labels, not the archive's.
async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const tw = (id, date, home, away, start, table = 'regular_season_games') => ({ table, id, league: 'MLS', date, home, away, espn_event_id: id.replace(/\D/g, '') || '1', start_time: start });
  const st = (id, date, home, away, table = 'postseason_games') => ({ table, id, league: 'Major League Soccer - Cup Playoffs', date, home, away, espn_event_id: null, start_time: null });
  const twins = [
    tw('cup', '2026-12-18', 'Vancouver', 'New England', '2026-12-19T02:00Z'),
    tw('west', '2026-12-12', 'Vancouver', 'St. Louis', '2026-12-13T02:00Z'),
    tw('east', '2026-12-12', 'New England', 'Charlotte', '2026-12-12T23:30Z'),
    tw('semi', '2026-12-05', 'New England', 'Columbus', '2026-12-06T00:30Z'),
    tw('nostart', '2026-12-09', 'Miami', 'Dallas', null),
    tw('swapped', '2026-12-10', 'Charlotte', 'Houston', '2026-12-10T19:00Z'),
    tw('s1', '2026-11-28', 'Houston', 'San Jose', '2026-11-29T01:30Z'),
    tw('s2', '2026-11-29', 'San Jose', 'Houston', '2026-11-29T20:00Z'),
    tw('amb1', '2026-11-20', 'Chicago', 'Cincinnati', '2026-11-21T01:00Z'),
    tw('amb2', '2026-11-20', 'Cincinnati', 'Chicago', '2026-11-21T01:00Z'), // a second ESPN-id row of the same match (the archive holds such duplicates)
    tw('far', '2026-12-03', 'Nashville', 'Portland', '2026-12-04T02:00Z'),
    tw('two', '2026-12-14', 'Seattle', 'Colorado', '2026-12-14T20:00Z'),
  ];
  const stubs = [
    st('cupStub', '2026-12-19', 'Vancouver Whitecaps FC', 'New England Revolution'),
    st('cupTbc', '2026-12-18', 'New England Revolution', 'TBC Away'),
    st('westStub', '2026-12-13', 'Vancouver Whitecaps FC', 'St. Louis CITY SC'),
    st('eastStub', '2026-12-12', 'New England Revolution', 'Charlotte FC'),
    st('semiStub', '2026-12-06', 'New England Revolution', 'Columbus Crew'),
    st('nostartStub', '2026-12-10', 'Inter Miami CF', 'FC Dallas'),
    st('swappedStub', '2026-12-10', 'Houston Dynamo FC', 'Charlotte FC'),
    st('seriesStub', '2026-11-29', 'Houston Dynamo FC', 'San Jose Earthquakes'),
    st('ambStub', '2026-11-21', 'Chicago Fire FC', 'FC Cincinnati'),
    st('farStub', '2026-12-10', 'Nashville SC', 'Portland Timbers'),
    st('lonely', '2026-12-15', 'LAFC', 'LA Galaxy'),
    st('twoStub', '2026-12-16', 'Seattle Sounders FC', 'Colorado Rapids'),
    st('regStub', '2026-12-13', 'St. Louis CITY SC', 'Vancouver Whitecaps FC', 'regular_season_games'),
  ];
  const got = classify(stubs, twins);
  const cls = Object.fromEntries(got.rows.map((r) => [r.id, r.class]));
  eq('the MLS Cup stub (dated the UTC day of a kickoff at 02:00Z) is cross-date-utc', cls.cupStub, 'cross-date-utc');
  eq('its twin is the ESPN row dated the Eastern day', got.rows.find((r) => r.id === 'cupStub').twins.map((t) => [t.id, t.date, t.utc_day, t.swapped]), [['cup', '2026-12-18', '2026-12-19', false]]);
  eq('a TBC placeholder pairs with nothing', cls.cupTbc, 'placeholder');
  eq('the West final stub is cross-date-utc', cls.westStub, 'cross-date-utc');
  eq('a stub on the twin\'s own date is same-day, even when kickoff is on the same UTC day', cls.eastStub, 'same-day');
  eq('the conference semifinal stub is cross-date-utc', cls.semiStub, 'cross-date-utc');
  eq('a one-day-off twin with no start_time cannot be explained by the UTC day: cross-date-adjacent', cls.nostartStub, 'cross-date-adjacent');
  eq('a home/away swap still pairs on the same date and is flagged', [cls.swappedStub, got.rows.find((r) => r.id === 'swappedStub').twins[0]?.swapped], ['same-day', true]);
  eq('a stub with a same-day twin and a UTC-day twin of another game is listed as both, not decided', cls.seriesStub, 'same-day-and-utc');
  eq('two twins both on the stub\'s UTC day, none on its own date, is ambiguous', cls.ambStub, 'cross-date-utc-ambiguous');
  eq('a twin a week away is no twin', cls.farStub, 'no-twin');
  eq('a stub whose clubs have no row at all is no-twin', cls.lonely, 'no-twin');
  eq('a twin two days off is no twin (only one day either side is adjacent)', cls.twoStub, 'no-twin');
  eq('a stub in the regular table is read the same way', cls.regStub, 'cross-date-utc');
  eq('the class counts add up to the stubs examined', [Object.values(got.byClass).reduce((a, b) => a + b, 0), got.stubs_examined], [13, 13]);
  eq('the per-table counts add up to the per-class counts', CLASSES.every((c) => got.byTable.regular_season_games[c] + got.byTable.postseason_games[c] === got.byClass[c]), true);
  eq('byClass counts', got.byClass, { 'same-day': 2, 'same-day-and-utc': 1, 'cross-date-utc': 4, 'cross-date-utc-ambiguous': 1, 'cross-date-adjacent': 1, 'no-twin': 3, placeholder: 1 });
  eq('the twins with a start_time are counted (the denominator of the UTC test)', [got.twins_examined, got.twins_with_start_time, got.twins_with_unpairable_clubs], [12, 11, 0]);
  eq('a twin whose club resolves to nothing is counted as unpairable, not dropped silently', classify([], [tw('x', '2026-12-01', 'TBC Home', 'Vancouver', '2026-12-01T20:00Z')]).twins_with_unpairable_clubs, 1);
  eq('pairKey is unordered', pairKey({ home: 'Vancouver', away: 'New England' }) === pairKey({ home: 'New England Revolution', away: 'Vancouver Whitecaps FC' }), true);
  eq('pairKey: an empty club name pairs with nothing', pairKey({ home: '', away: 'Vancouver' }), null);
  eq('pattern: a counterexample outranks the pattern', pattern({ byClass: { 'cross-date-utc': 9, 'cross-date-utc-ambiguous': 0, 'cross-date-adjacent': 1 } }).word, 'COUNTEREXAMPLES');
  eq('pattern: cross-date stubs and no counterexample is HOLDS', pattern({ byClass: { 'cross-date-utc': 3, 'cross-date-utc-ambiguous': 0, 'cross-date-adjacent': 0 } }).word, 'HOLDS');
  eq('pattern: an ambiguous cross-date stub still counts as a cross-date stub', pattern({ byClass: { 'cross-date-utc': 0, 'cross-date-utc-ambiguous': 2, 'cross-date-adjacent': 0 } }).word, 'HOLDS');
  eq('pattern: none found is NONE, not HOLDS', pattern({ byClass: { 'cross-date-utc': 0, 'cross-date-utc-ambiguous': 0, 'cross-date-adjacent': 0 } }).word, 'NONE');
  const s = statements({ sport: 'MLS' });
  eq('stubs read the no-id rows, binding only the sport', [/espn_event_id IS NULL OR espn_event_id = ''/.test(s.stubs('postseason_games').sql), s.stubs('postseason_games').params], [true, ['MLS']]);
  eq('twins read the has-id rows', /espn_event_id IS NOT NULL AND espn_event_id != ''/.test(s.twins('regular_season_games').sql), true);
  eq('each statement names the table it is given', [/FROM postseason_games WHERE/.test(s.stubs('postseason_games').sql), /FROM regular_season_games WHERE/.test(s.twins('regular_season_games').sql)], [true, true]);
  eq('the statements select only', [s.stubs('postseason_games').sql, s.twins('postseason_games').sql].every((q) => /^SELECT /.test(q)), true);
  for (const bad of ["x'; DROP TABLE t; --", '', 'a'.repeat(41), 'MLS\n']) { let m = null; try { statements({ sport: bad }); } catch (e) { m = e.message; } eq(`a sport label of ${JSON.stringify(bad).slice(0, 24)} is refused`, /not a sport label/.test(m ?? ''), true); }
  for (const fn of ['stubs', 'twins']) { let m = null; try { s[fn]('users'); } catch (e) { m = e.message; } eq(`${fn}: a table that is not a game table is refused`, /not a game table/.test(m ?? ''), true); }
  eq('rowsOf reads well-formed rows', rowsOf({ results: [{ id: 'a', league: 'MLS', date: '2026-12-18', home: 'Vancouver', away: 'New England', espn_event_id: '1', start_time: '2026-12-19T02:00Z' }] }, 'regular_season_games'), [{ table: 'regular_season_games', id: 'a', league: 'MLS', date: '2026-12-18', home: 'Vancouver', away: 'New England', espn_event_id: '1', start_time: '2026-12-19T02:00Z' }]);
  eq('rowsOf: an empty start_time is no start_time', rowsOf({ results: [{ id: 'a', date: '2026-12-18', home: 'h', away: 'a', start_time: '' }] }, 't')[0].start_time, null);
  eq('rowsOf: an empty results array is an empty answer', rowsOf({ results: [] }, 't'), []);
  for (const [name, body] of [['no results', {}], ['null', null], ['a row with no id', { results: [{ date: '2026-12-18', home: 'h', away: 'a' }] }], ['a date that is not a date', { results: [{ id: 'a', date: 'x', home: 'h', away: 'a' }] }], ['a row with no club', { results: [{ id: 'a', date: '2026-12-18', home: 'h' }] }], ['a date with trailing text', { results: [{ id: 'a', date: '2026-12-18junk', home: 'h', away: 'a' }] }]]) eq(`rowsOf: ${name} is not an answer`, rowsOf(body, 't'), null);
  // a stub relay: answers per statement shape, and refuses the wrong secret
  const seen = [];
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); seen.push({ secret: req.headers['x-field-relay'], sql: j.sql, params: j.params });
      if (req.headers['x-field-relay'] !== 'good') { res.writeHead(401); res.end('{"error":"no"}'); return; }
      const isStub = /espn_event_id IS NULL/.test(j.sql);
      const post = /FROM postseason_games/.test(j.sql);
      const results = isStub ? (post ? [{ id: 'cupStub', league: 'L', date: '2026-12-19', home: 'Vancouver Whitecaps FC', away: 'New England Revolution', espn_event_id: null, start_time: null }] : [])
        : (post ? [] : [{ id: 'cup', league: 'MLS', date: '2026-12-18', home: 'Vancouver', away: 'New England', espn_event_id: '401938809', start_time: '2026-12-19T02:00Z' }]);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ success: true, results }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const relay = `http://127.0.0.1:${server.address().port}`;
  let live = null; let liveError = null;
  try { live = await read({ relay, secret: 'good', sport: 'MLS' }); } catch (e) { liveError = e.message; }
  eq('read: the right secret is answered', liveError, null);
  eq('read: four statements, each with the secret', [seen.length, seen.every((x) => x.secret === 'good')], [4, true]);
  eq('read: both tables are read for stubs and for twins', [seen.filter((x) => /espn_event_id IS NULL/.test(x.sql)).map((x) => /FROM (\w+)/.exec(x.sql)[1]), seen.filter((x) => /IS NOT NULL/.test(x.sql)).map((x) => /FROM (\w+)/.exec(x.sql)[1])], [['regular_season_games', 'postseason_games'], ['regular_season_games', 'postseason_games']]);
  eq('read: the stub is paired across the two dates', [live?.stubs_examined, live?.twins_examined, live?.byClass['cross-date-utc']], [1, 1, 1]);
  let refused = null; try { await read({ relay, secret: 'bad', sport: 'MLS' }); } catch (e) { refused = e.message; }
  eq('read: a refused secret throws, it is not an empty answer', /d1 HTTP 401/.test(refused ?? ''), true);
  server.closeAllConnections(); await new Promise((r) => server.close(r));
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('read-cross-date-stubs failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
