#!/usr/bin/env node
// A DRY-RUN PLAN, and only a plan. For every archive stub the census (scripts/read-cross-date-stubs.mjs) found on another date than its ESPN-id twin: what a cleanup would do
// to it, and what stops it. It reads the archive (SELECT only) and writes a file. It has no write path: the one function that talks to the relay refuses any statement that is
// not a SELECT, and there is no apply flag. Nothing in docs/CC-CMD-2026-09-13-archive-duplicate-rows.md authorises a write here ("nothing here is authorised until the owner
// approves the deletion"); this file is what the owner would be approving, or declining, so it names every row.
//
// REUSED, NOT RESTATED. The keeper/stale verdict is `decide` from duplicate-row-keeper-table.mjs and the fields whose loss a delete must not cause are its LOSS_BEARING list; a
// second copy of either would be the source-versus-copy substitution this repository's rules prohibit.
//
// WHAT THE ACTIONS MEAN
//   DELETE             the stub is the stale row, the twin is the keeper, the stub holds nothing the twin lacks and no table points at the stub's id
//   FILL-THEN-DELETE   as DELETE, but the stub holds a value in a column the twin leaves empty (odds, venue, a team id, streams ...): the twin would be filled by COALESCE first
//                      (never overwritten), which is a different authorisation from a delete (the 2026-09-14 symmetric merge)
//   HOLD               a named reason. Never decided here.
// WHAT A HOLD COVERS, each a way a delete could be wrong:
//   - a postseason_games stub: its series_key, round and game_number exist only on it, and the series-context reads (postseason_series JOIN postseason_games) key on them; the twin
//     is in regular_season_games and has none. The 2026-09-13 deletes of 82 postseason rows left the keeper in postseason_games; this is not that case. Consumers not audited.
//   - the twin has no start_time, so the UTC-day test cannot confirm the match
//   - the verdict is HUMAN, or the stub is the scored row
//   - briefs, odds_history or game_thread_notes point at the stub's id (the 2026-11-18 finding: the earlier delete path read briefs only)
// WHAT THIS DOES NOT READ: figure_window_records and bracket_snapshots, which the relay's /d1/execute does not allow; they are read once, by another route, and the reading is
// recorded beside the plan, not by this script.
//
//   RELAY_SHARED_SECRET=... node scripts/plan-cross-date-stubs.mjs --sport MLS     writes outbox/cross-date-stub-plan-<stamp>.{json,md}
//   node scripts/plan-cross-date-stubs.mjs --self-test
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { read as readCensus, SPORT, TABLES } from './read-cross-date-stubs.mjs';
import { classify as classifyPair, LOSS_BEARING } from './duplicate-row-keeper-table.mjs';

export const CHUNK = 40; // one bind per id; D1 caps a statement at 100
export const REF_TABLES = ['briefs', 'odds_history', 'game_thread_notes', 'change_log'];
// change_log is the audit trail: a row there names the stub, it does not depend on it, so it is counted and shown but never blocks.
export const BLOCKING_REFS = ['briefs', 'odds_history', 'game_thread_notes'];
// columns that are EXPECTED to differ between a stub and its twin (display names, labels, ids, the audit stamp) or are handled by LOSS_BEARING below
const NOT_LOSS = ['id', 'date', 'home', 'away', 'league', 'sport', 'created_at'];
const LOSS_COLUMN = { has_opening_odds: 'opening_odds', has_closing_odds: 'closing_odds', espn_event_id: 'espn_event_id', venue: 'venue', start_time: 'start_time', finalized_at: 'finalized_at' };

/** A value that is really there. 0 and false are values; '', 'null', '[]' and '{}' are not. */
export function has(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string') return !['', 'null', '[]', '{}'].includes(v.trim());
  return true;
}

const keyOf = (table, id) => `${table}:${id}`;
const days = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

/** The census rows worth planning: a cross-date stub with exactly one twin. */
export function candidatesOf(censusRows) {
  return censusRows.filter((r) => (r.class === 'cross-date-utc' || r.class === 'cross-date-adjacent') && r.twins.length === 1);
}

/** How the stub's date sits against its twin: the UTC-day match (stub one day after, equal to the kickoff's UTC day), an untestable one, a day before, or something else. */
export function relationOf(c) {
  const t = c.twins[0];
  const gap = days(c.date, t.date);
  if (gap === 1 && t.utc_day === c.date) return 'after-utc';
  if (gap === 1 && t.utc_day === null) return 'after-untestable';
  if (gap === -1) return 'before';
  return 'other';
}

/** The keeper-table's pair shape from two full rows plus the reference counts. */
export function pairOf(meta, stub, twin, refs) {
  const shape = (r, n) => ({ id: r.id, home: r.home, away: r.away, league: r.league ?? null, home_score: r.home_score ?? null, away_score: r.away_score ?? null, espn_event_id: has(r.espn_event_id) ? String(r.espn_event_id) : null, venue: has(r.venue) ? r.venue : null, start_time: has(r.start_time) ? r.start_time : null, finalized_at: has(r.finalized_at) ? r.finalized_at : null, has_opening_odds: has(r.opening_odds), has_closing_odds: has(r.closing_odds), briefs_referencing: n });
  return { table: meta.table, date: meta.date, sport: meta.sport, pair_key: `${stub.id}|${twin.id}`, games: [shape(stub, refs.briefs), shape(twin, 0)] };
}

/** Columns the stub fills and the twin leaves empty, beyond the keeper table's six: streams, team ids, a bsd id, notes ... */
export function extraLossColumns(stub, twin) {
  const skip = new Set([...NOT_LOSS, ...Object.values(LOSS_COLUMN), 'home_score', 'away_score']);
  return Object.keys(stub).filter((k) => !skip.has(k) && has(stub[k]) && !has(twin[k])).sort();
}

/**
 * One candidate -> its action and the reason. `full` maps "table:id" to the whole row; `refs` is { briefs, odds_history, game_thread_notes, change_log } each a Map id -> count.
 */
export function planOne(c, full, refs, stubsPerTwin) {
  const t = c.twins[0];
  const relation = relationOf(c);
  const out = { table: c.table, stub: c.id, twin: t.id, twin_table: t.table, stub_date: c.date, twin_date: t.date, twin_start_time: t.start_time, relation, evidence: relation === 'after-utc' ? 'the stub date is the UTC kickoff day of the twin' : relation === 'before' ? 'same two clubs, dated one day before the twin' : 'none', home: c.home, away: c.away, stubs_on_this_twin: stubsPerTwin.get(keyOf(t.table, t.id)) ?? 0 };
  const n = Object.fromEntries(REF_TABLES.map((tb) => [tb, refs[tb].get(c.id) ?? 0]));
  out.refs = n;
  const hold = (reason) => ({ ...out, action: 'HOLD', reason });
  if (c.table === 'postseason_games') return hold('postseason stub: series_key, round and game_number exist only on it and the series-context reads join on them (consumers not audited)');
  if (relation === 'after-untestable') return hold('the twin has no start_time, so the UTC-day test cannot confirm the match');
  if (relation === 'other') return hold('not one day apart');
  const stub = full.get(keyOf(c.table, c.id));
  const twin = full.get(keyOf(t.table, t.id));
  if (stub === undefined || twin === undefined) return hold('a row of the pair was not read back');
  const decided = classifyPair([pairOf({ table: c.table, date: c.date, sport: stub.sport }, stub, twin, { briefs: n.briefs })])[0];
  out.verdict = decided.verdict;
  out.names = { stub: [stub.home, stub.away], twin: [twin.home, twin.away] };
  if (decided.verdict === 'HUMAN') return hold(`no safe answer: ${decided.why}`);
  if (decided.keeper !== t.id) return hold(`the stub is the keeper by the keeper table (${decided.verdict}): it carries the result or the anchor`);
  const blocked = BLOCKING_REFS.filter((tb) => n[tb] > 0);
  if (blocked.length > 0) return hold(`pointed at by ${blocked.map((tb) => `${tb} ${n[tb]}`).join(', ')}`);
  const merge = decided.merge_required.map((f) => LOSS_COLUMN[f]);
  const extra = extraLossColumns(stub, twin);
  const fill = [...new Set([...merge, ...extra])].sort();
  if (fill.length > 0) return { ...out, action: 'FILL-THEN-DELETE', reason: `the stub holds ${fill.join(', ')} that the twin leaves empty`, fill };
  return { ...out, action: 'DELETE', reason: 'the stub holds nothing the twin lacks and nothing points at it' };
}

/** Plan every candidate; the twin-claim counts are computed once over all of them. */
export function plan(censusRows, full, refs) {
  const cands = candidatesOf(censusRows);
  const stubsPerTwin = new Map();
  for (const c of cands) { const k = keyOf(c.twins[0].table, c.twins[0].id); stubsPerTwin.set(k, (stubsPerTwin.get(k) ?? 0) + 1); }
  const rows = cands.map((c) => planOne(c, full, refs, stubsPerTwin));
  const by = (f) => rows.reduce((a, r) => { const k = f(r); a[k] = (a[k] ?? 0) + 1; return a; }, {});
  return {
    considered: cands.length,
    census_cross_date_total: censusRows.filter((r) => r.class === 'cross-date-utc' || r.class === 'cross-date-adjacent').length,
    by_action: by((r) => r.action),
    by_reason: by((r) => `${r.action}: ${r.reason.replace(/\d+/g, 'N')}`),
    by_relation_and_action: by((r) => `${r.relation} -> ${r.action}`),
    fill_columns: rows.filter((r) => r.action === 'FILL-THEN-DELETE').reduce((a, r) => { for (const f of r.fill) a[f] = (a[f] ?? 0) + 1; return a; }, {}),
    rows,
  };
}

async function d1(relay, secret, q) {
  if (!/^SELECT /.test(q.sql)) throw new Error('this planner sends SELECT statements only');
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON`); }
  if (r.status !== 200 || body.success === false || body.ok === false || !Array.isArray(body.results)) throw new Error(`d1 HTTP ${r.status}`);
  return body.results;
}

const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const marks = (n) => Array.from({ length: n }, () => '?').join(',');

/** Whole rows for the stubs and twins: "table:id" -> row. */
export async function readFull(relay, secret, cands) {
  const want = new Map();
  for (const c of cands) { want.set(keyOf(c.table, c.id), [c.table, c.id]); want.set(keyOf(c.twins[0].table, c.twins[0].id), [c.twins[0].table, c.twins[0].id]); }
  const full = new Map();
  for (const table of TABLES) {
    const ids = [...want.values()].filter(([t]) => t === table).map(([, id]) => id);
    for (const part of chunks(ids, CHUNK)) {
      const rows = await d1(relay, secret, { sql: `SELECT * FROM ${table} WHERE id IN (${marks(part.length)})`, params: part });
      for (const r of rows) full.set(keyOf(table, r.id), r);
    }
  }
  return { full, wanted: want.size };
}

/** Per table, id -> number of rows that name it. A failed read throws; it is never "none". */
export async function readRefs(relay, secret, stubIds) {
  const refs = {};
  for (const tb of REF_TABLES) {
    refs[tb] = new Map();
    for (const part of chunks(stubIds, CHUNK)) {
      const rows = await d1(relay, secret, { sql: `SELECT game_id, COUNT(*) AS n FROM ${tb} WHERE game_id IN (${marks(part.length)}) GROUP BY game_id`, params: part });
      for (const r of rows) { if (typeof r.game_id !== 'string' || !Number.isInteger(r.n)) throw new Error(`${tb} reference read was not well-formed`); refs[tb].set(r.game_id, r.n); }
    }
  }
  return refs;
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const sport = arg('--sport') ?? 'MLS';
  if (!SPORT.test(sport)) throw new Error(`not a sport label: ${JSON.stringify(sport)}`);
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) { console.error('RELAY_SHARED_SECRET is not set'); process.exit(1); }
  const relay = process.env.RELAY_URL ?? 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const census = await readCensus({ relay, secret, sport });
  const cands = candidatesOf(census.rows);
  const { full, wanted } = await readFull(relay, secret, cands);
  const refs = await readRefs(relay, secret, cands.map((c) => c.id));
  const p = plan(census.rows, full, refs);
  const refRows = Object.fromEntries(REF_TABLES.map((tb) => [tb, [...refs[tb].values()].reduce((a, b) => a + b, 0)]));
  const lines = [
    `plan: ${p.considered} stubs planned of ${p.census_cross_date_total} cross-date stubs in the census (${p.census_cross_date_total - p.considered} had no single twin)`,
    `coverage: ${census.stubs_examined} ${sport} stubs and ${census.twins_examined} twins read by the census; ${full.size} of ${wanted} pair rows read back whole; references read for ${cands.length} stub ids in ${REF_TABLES.join(', ')} (rows naming a stub: ${REF_TABLES.map((tb) => `${tb} ${refRows[tb]}`).join(', ')})`,
    `by action: ${Object.entries(p.by_action).map(([k, v]) => `${k} ${v}`).join(' | ')}`,
    ...Object.entries(p.by_reason).sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${String(v).padStart(4)}  ${k}`),
    `relation -> action: ${Object.entries(p.by_relation_and_action).map(([k, v]) => `${k} ${v}`).join(' | ')}`,
    `columns the twin would be filled with first: ${Object.keys(p.fill_columns).length === 0 ? 'none' : Object.entries(p.fill_columns).map(([k, v]) => `${k} ${v}`).join(', ')}`,
    'NOTHING WAS WRITTEN. This is a plan; no write path exists in this script.',
  ];
  for (const l of lines) console.log(l);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync('outbox', { recursive: true });
  const slim = p.rows.map((r) => ({ ...r }));
  fs.writeFileSync(`outbox/cross-date-stub-plan-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), sport, wrote_nothing: true, coverage: { census_stubs: census.stubs_examined, census_twins: census.twins_examined, pair_rows_read: full.size, pair_rows_wanted: wanted, reference_rows: refRows }, ...p, rows: slim }, null, 2));
  const md = ['# Cross-date stub cleanup: a dry-run plan (nothing written)', '', ...lines.map((l) => `- ${l}`), '', '| action | stub | twin | stub date | twin date | relation | refs (b/o/g/c) | what |', '|---|---|---|---|---|---|---|---|',
    ...p.rows.map((r) => `| ${r.action} | \`${r.stub}\` | \`${r.twin}\` | ${r.stub_date} | ${r.twin_date} | ${r.relation} | ${r.refs.briefs}/${r.refs.odds_history}/${r.refs.game_thread_notes}/${r.refs.change_log} | ${r.action === 'FILL-THEN-DELETE' ? `fill ${r.fill.join(', ')}` : r.action === 'HOLD' ? r.reason : ''} |`)];
  fs.writeFileSync(`outbox/cross-date-stub-plan-${stamp}.md`, md.join('\n') + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.map((l) => `- ${l}`).join('\n') + '\n');
}

// ---------------------------------------------------------------- self-test: the pure parts, then a stub relay
async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  eq('has: null, undefined, empty and the empty JSON forms are not values', [null, undefined, '', ' ', 'null', '[]', '{}'].map(has), [false, false, false, false, false, false, false]);
  eq('has: 0, false and text are values', [0, false, 'x', '{"h":-110}'].map(has), [true, true, true, true]);
  // fixtures: the club names and dates of the Chicago Fire v Charlotte match read on 2026-12-19; the ids are the archive's
  const reg = 'regular_season_games';
  const twinRow = { id: 'FIFA World Cup 2026_2026-08-01_chicago_charlotte', sport: 'MLS', league: 'MLS', date: '2026-08-01', home: 'Chicago', away: 'Charlotte', home_score: 2, away_score: 1, espn_event_id: '761704', start_time: '2026-08-02T00:30Z', finalized_at: '2026-08-02 10:00:15', venue: 'Soldier Field', opening_odds: null, closing_odds: null };
  const stubRow = (id, date, extra = {}) => ({ id, sport: 'MLS', league: null, date, home: 'Chicago Fire FC', away: 'Charlotte FC', home_score: null, away_score: null, espn_event_id: null, start_time: null, finalized_at: null, venue: null, opening_odds: null, closing_odds: null, streams: null, ...extra });
  const cen = (id, date, twinDate, utc, table = reg, twinId = twinRow.id, twinTable = reg) => ({ table, id, league: null, date, home: 'Chicago Fire FC', away: 'Charlotte FC', class: utc === date ? 'cross-date-utc' : 'cross-date-adjacent', twins: [{ table: twinTable, id: twinId, date: twinDate, utc_day: utc, start_time: utc === null ? null : `${utc}T00:30Z`, swapped: false }] });
  const noRefs = () => Object.fromEntries(['briefs', 'odds_history', 'game_thread_notes', 'change_log'].map((t) => [t, new Map()]));
  const fullOf = (...rows) => new Map(rows.map(([t, r]) => [`${t}:${r.id}`, r]));
  const cases = [
    ['after', cen('2026-08-02-mls-chi-clt', '2026-08-02', '2026-08-01', '2026-08-02'), stubRow('2026-08-02-mls-chi-clt', '2026-08-02')],
    ['before', cen('2026-07-31-mls-chi-clt', '2026-07-31', '2026-08-01', '2026-08-02'), stubRow('2026-07-31-mls-chi-clt', '2026-07-31')],
  ];
  const census = cases.map((c) => c[1]);
  const full = fullOf([reg, twinRow], ...cases.map((c) => [reg, c[2]]));
  const p = plan(census, full, noRefs());
  const act = Object.fromEntries(p.rows.map((r) => [r.stub, r.action]));
  eq('a stub dated the UTC kickoff day, holding nothing the twin lacks, is DELETE', act['2026-08-02-mls-chi-clt'], 'DELETE');
  eq('a stub dated a day before is DELETE too, with its own evidence line', [act['2026-07-31-mls-chi-clt'], p.rows.find((r) => r.stub === '2026-07-31-mls-chi-clt')?.evidence], ['DELETE', 'same two clubs, dated one day before the twin']);
  eq('two stubs on one twin are both counted against it', p.rows.map((r) => r.stubs_on_this_twin), [2, 2]);
  eq('the relations are named', p.rows.map((r) => r.relation), ['after-utc', 'before']);
  eq('the display names travel with the plan', p.rows[0].names, { stub: ['Chicago Fire FC', 'Charlotte FC'], twin: ['Chicago', 'Charlotte'] });
  const one = (stub, mod = {}, refs = noRefs(), extraTwin = {}) => {
    const c = cen(stub.id, stub.date, '2026-08-01', stub.date === '2026-08-02' ? '2026-08-02' : '2026-08-02', ...(mod.cen ?? []));
    const r = plan([c], fullOf([reg, { ...twinRow, ...extraTwin }], [mod.stubTable ?? reg, stub]), refs);
    return r.rows[0];
  };
  const s2 = (extra) => stubRow('2026-08-02-mls-chi-clt', '2026-08-02', extra);
  eq('opening odds on the stub only: FILL-THEN-DELETE with that column', [one(s2({ opening_odds: '{"h":-110}' })).action, one(s2({ opening_odds: '{"h":-110}' })).fill], ['FILL-THEN-DELETE', ['opening_odds']]);
  eq('closing odds on the stub only', one(s2({ closing_odds: '{"h":-105}' })).fill, ['closing_odds']);
  eq('a venue the twin lacks is filled first', one(s2({ venue: 'X' }), {}, noRefs(), { venue: null }).fill, ['venue']);
  eq('a column outside the keeper table\'s six (streams) is also loss-bearing', one(s2({ streams: 'ESPN+' })).fill, ['streams']);
  eq('a team id on the stub only is loss-bearing', one(s2({ home_team_id: '123' })).fill, ['home_team_id']);
  eq('a value the twin also has is no loss', one(s2({ streams: 'ESPN+' }), {}, noRefs(), { streams: 'ESPN+' }).action, 'DELETE');
  eq('the stub\'s empty-JSON odds are not odds', one(s2({ opening_odds: '{}' })).action, 'DELETE');
  const refsOf = (t, n) => { const r = noRefs(); r[t].set('2026-08-02-mls-chi-clt', n); return r; };
  eq('a brief on the stub holds it', [one(s2(), {}, refsOf('briefs', 1)).action, one(s2(), {}, refsOf('briefs', 1)).reason], ['HOLD', 'pointed at by briefs 1']);
  eq('odds_history rows on the stub hold it (the 2026-11-18 blind spot)', one(s2(), {}, refsOf('odds_history', 3)).reason, 'pointed at by odds_history 3');
  eq('game_thread_notes rows on the stub hold it', one(s2(), {}, refsOf('game_thread_notes', 1)).action, 'HOLD');
  eq('change_log rows name the stub but do not hold it', [one(s2(), {}, refsOf('change_log', 4)).action, one(s2(), {}, refsOf('change_log', 4)).refs.change_log], ['DELETE', 4]);
  eq('a scored stub against an unscored twin is held (the stub is the keeper)', one(s2({ home_score: 1, away_score: 0 }), {}, noRefs(), { home_score: null, away_score: null, espn_event_id: null }).action, 'HOLD');
  eq('both scored with different scores: HUMAN, held', /^no safe answer: both scored and the scores DIFFER/.test(one(s2({ home_score: 3, away_score: 3 })).reason), true);
  eq('a postseason stub is held, whatever it holds', one(s2(), { stubTable: 'postseason_games', cen: ['postseason_games'] }).action, 'HOLD');
  eq('its reason names the series columns that exist only on the stub', /series_key, round and game_number/.test(one(s2(), { stubTable: 'postseason_games', cen: ['postseason_games'] }).reason), true);
  const untestable = plan([cen('2026-08-02-mls-chi-clt', '2026-08-02', '2026-08-01', null)], fullOf([reg, twinRow], [reg, s2({})]), noRefs()).rows[0];
  eq('a twin with no start_time cannot confirm: held as untestable', [untestable.relation, untestable.action], ['after-untestable', 'HOLD']);
  const far = plan([cen('2026-08-05-mls-chi-clt', '2026-08-05', '2026-08-01', '2026-08-02')], fullOf([reg, twinRow], [reg, stubRow('2026-08-05-mls-chi-clt', '2026-08-05')]), noRefs()).rows[0];
  eq('four days apart is not one day: held', [far.relation, far.action], ['other', 'HOLD']);
  const farBefore = plan([cen('2026-07-28-mls-chi-clt', '2026-07-28', '2026-08-01', '2026-08-02')], fullOf([reg, twinRow], [reg, stubRow('2026-07-28-mls-chi-clt', '2026-07-28')]), noRefs()).rows[0];
  eq('four days BEFORE the twin is not one day either: held', [farBefore.relation, farBefore.action], ['other', 'HOLD']);
  const missing = (() => { try { return plan([cen('2026-08-02-mls-chi-clt', '2026-08-02', '2026-08-01', '2026-08-02')], fullOf([reg, s2({})]), noRefs()).rows[0]; } catch (e) { return { action: 'THREW', reason: e.message }; } })();
  eq('a twin that was not read back is held, not assumed empty', [missing.action, missing.reason], ['HOLD', 'a row of the pair was not read back']);
  eq('candidatesOf drops a stub with two twins', candidatesOf([{ ...cen('a', '2026-08-02', '2026-08-01', '2026-08-02'), twins: [{}, {}] }]).length, 0);
  eq('candidatesOf drops the classes that are not cross-date', candidatesOf([{ class: 'same-day', twins: [{}] }, { class: 'no-twin', twins: [] }]).length, 0);
  eq('candidatesOf keeps the two cross-date classes', candidatesOf(census).length, 2);
  eq('the summary counts by action and keeps the census total as its denominator', [p.by_action, p.considered, p.census_cross_date_total], [{ DELETE: 2 }, 2, 2]);
  eq('a census row of another class counts in neither the plan nor the cross-date total', [plan([...census, { class: 'no-twin', twins: [] }], full, noRefs()).considered, plan([...census, { class: 'no-twin', twins: [] }], full, noRefs()).census_cross_date_total], [2, 2]);
  eq('a cross-date stub with two twins is in the census total but not planned', [plan([...census, { ...cen('x', '2026-08-02', '2026-08-01', '2026-08-02'), twins: [{}, {}] }], full, noRefs()).considered, plan([...census, { ...cen('x', '2026-08-02', '2026-08-01', '2026-08-02'), twins: [{}, {}] }], full, noRefs()).census_cross_date_total], [2, 3]);
  eq('the reason summary masks the numbers so equal reasons group', plan([cen('2026-08-02-mls-chi-clt', '2026-08-02', '2026-08-01', '2026-08-02')], fullOf([reg, twinRow], [reg, s2({})]), (() => { const r = noRefs(); r.briefs.set('2026-08-02-mls-chi-clt', 7); return r; })()).by_reason, { 'HOLD: pointed at by briefs N': 1 });
  eq('LOSS_BEARING still names the six fields this planner maps', LOSS_BEARING.map(([f]) => f).sort(), Object.keys(LOSS_COLUMN).sort());
  eq('every reference table the planner reads is named', REF_TABLES, ['briefs', 'odds_history', 'game_thread_notes', 'change_log']);
  eq('the chunk size stays under the bind cap', CHUNK <= 100, true);
  // a stub relay: answers per statement, refuses the wrong secret, and refuses anything but a SELECT
  const seen = [];
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); seen.push({ secret: req.headers['x-field-relay'], sql: j.sql, params: j.params });
      if (req.headers['x-field-relay'] !== 'good') { res.writeHead(401); res.end('{"error":"no"}'); return; }
      let results = [];
      if (/^SELECT \* FROM regular_season_games/.test(j.sql)) results = [twinRow, s2({})].filter((r) => j.params.includes(r.id));
      else if (/^SELECT \* FROM postseason_games/.test(j.sql)) results = [{ id: 'PS_STUB', sport: 'MLS' }].filter((r) => j.params.includes(r.id));
      else if (/FROM briefs/.test(j.sql) && j.params.includes('malformed')) results = [{ game_id: 5, n: '2' }];
      else if (/FROM briefs/.test(j.sql)) results = [{ game_id: '2026-08-02-mls-chi-clt', n: 2 }];
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ success: true, results }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const relay = `http://127.0.0.1:${server.address().port}`;
  let rf = { full: new Map(), wanted: -1 }; let rfErr = null; try { rf = await readFull(relay, 'good', [cen('2026-08-02-mls-chi-clt', '2026-08-02', '2026-08-01', '2026-08-02')]); } catch (e) { rfErr = e.message; }
  eq('readFull with the secret is answered, not refused', rfErr, null);
  eq('readFull: both rows come back by id, and it counts what it wanted', [[...rf.full.keys()].sort(), rf.wanted], [[`${reg}:${twinRow.id}`, `${reg}:2026-08-02-mls-chi-clt`].sort(), 2]);
  const soft = async (f) => { try { return await f(); } catch (e) { return { full: new Map(), briefs: new Map(), odds_history: new Map(), refused: e.message }; } };
  const rr = await soft(() => readRefs(relay, 'good', ['2026-08-02-mls-chi-clt']));
  eq('readRefs: one statement per reference table, each reading game_id', [seen.filter((x) => /GROUP BY game_id/.test(x.sql)).length, REF_TABLES.every((t) => seen.some((x) => new RegExp(`FROM ${t} WHERE game_id IN`).test(x.sql)))], [4, true]);
  eq('readRefs: the count lands on the stub id', [rr.briefs.get('2026-08-02-mls-chi-clt'), rr.odds_history.size], [2, 0]);
  const rp = await soft(() => readFull(relay, 'good', [{ ...cen('PS_STUB', '2026-12-19', '2026-12-18', '2026-12-19', 'postseason_games') }]));
  eq('readFull reads the postseason table as well as the regular one', [...rp.full.keys()].some((k) => k === 'postseason_games:PS_STUB'), true);
  let bad = null; try { await readRefs(relay, 'good', ['malformed']); } catch (e) { bad = e.message; }
  eq('a malformed reference answer throws, it is not a count', /not well-formed/.test(bad ?? ''), true);
  eq('readFull sends only SELECT statements', seen.every((x) => /^SELECT /.test(x.sql)), true);
  eq('chunking: 90 ids make three statements of at most 40', chunks(Array.from({ length: 90 }, (_, i) => i), CHUNK).map((c) => c.length), [40, 40, 10]);
  let refused = null; try { await readRefs(relay, 'bad', ['x']); } catch (e) { refused = e.message; }
  eq('a refused secret throws, it is not an empty answer', /d1 HTTP 401/.test(refused ?? ''), true);
  let write = null; try { await d1(relay, 'good', { sql: 'DELETE FROM regular_season_games WHERE id = ?', params: ['x'] }); } catch (e) { write = e.message; }
  eq('the relay helper refuses a statement that is not a SELECT, before sending it', [write, seen.some((x) => /^DELETE/.test(x.sql ?? ''))], ['this planner sends SELECT statements only', false]);
  let upd = null; try { await d1(relay, 'good', { sql: 'UPDATE regular_season_games SET home = ?', params: ['x'] }); } catch (e) { upd = e.message; }
  eq('an UPDATE is refused too', upd, 'this planner sends SELECT statements only');
  server.closeAllConnections(); await new Promise((r) => server.close(r));
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('plan-cross-date-stubs failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
