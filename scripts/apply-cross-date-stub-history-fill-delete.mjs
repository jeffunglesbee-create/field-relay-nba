#!/usr/bin/env node
// The APPLY STEP for the 8 odds-holding stubs of the cross-date stub plan that were held ONLY because one odds_history row names them: MLS stubs in `regular_season_games`
// dated ONE DAY BEFORE their ESPN-id twin (relation `before`). docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, section "Found 2026-12-19", "Audit of the 29 odds_history holds".
// For each of the 8 it copies the odds blob(s) the twin leaves empty onto the twin, reads each back, and only then deletes the stub. It does NOT touch the stub's odds_history row:
// that row is left naming a stub that no longer exists, and a LATER step (not this one, not approved) repoints it to the twin. The earlier tiers are
// scripts/apply-cross-date-stub-delete.mjs (140), scripts/apply-cross-date-stub-delete-day-before.mjs (29) and scripts/apply-cross-date-stub-fill-delete.mjs (4); this file imports their live
// reads and evidence check unchanged.
//
// What the owner said, and what it does not say. After the audit of the odds_history holds the owner was offered four options and answered "Yes" to: "Do you want me to build, but not run,
// the fill-then-delete step for the 8 twins that lack odds, as the first part of option A?" That authorises BUILDING this. Running `--apply` writes to and deletes from the production
// archive and waits for the owner's word on it.
//
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-history-fill-delete.mjs --plan
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-history-fill-delete.mjs --apply --confirm-count 8
//   node scripts/apply-cross-date-stub-history-fill-delete.mjs --self-test
//
// WHAT IS PINNED. Each blob that is copied is pinned here as the exact string the production archive held on 2026-12-19 (SELECT only): 14 blobs, 6 stubs with an opening_odds and a
// closing_odds to fill, 2 (dc-nsh and cin-dc) with a closing_odds only because their twin already holds its own opening_odds. A string that differs by one byte (a recapture, a hand
// edit) refuses the run. The pin is checked live in plan mode on a runner, so a typo in it is a refusal there, not a bad write. Also pinned per stub: the one odds_history row that names
// it (its id and snapshot_time).
//
// WHAT THE OWNER SHOULD KNOW BEFORE THE WORD TO APPLY (measured 2026-12-19, read-only). The 8 closing_odds blobs were captured 21.1 to 26.8 hours before the twin's kickoff (the stub was dated
// the day before, so the backfill took its snapshot on the wrong day). Every one of the 267 MLS closing_odds already held with an ESPN id was captured at most 16.5 hours before kickoff.
// `src/odds-kickoff.js` says a closing_odds is "the last price before kickoff"; these pass its predicate (captured before kickoff) and are the last price this archive holds for those games,
// but they are not the last price that existed. The blobs are copied as they are, including their own captured_at, so a reader can tell. Whether to write them is the owner's call; dropping
// closing_odds from a pin below is how the answer "openings only" is built (the delete then goes with nothing to fill for that column).
//
// THE REFUSAL RULE is the earlier tiers': ONE failure refuses the whole run before anything is written. Per pair the live archive must match one of three states and nothing else:
//   FILL    the stub holds the pinned blobs and at least one of the twin's pinned columns is NULL or '' (not even '{}': that is not overwritten here): UPDATE each empty one, read it back,
//           DELETE the stub. The other columns of the pair must already equal the stub's.
//   FILLED  every pinned column of the twin already equals the stub's byte for byte (a run died between the last fill and the delete): only the DELETE is left.
//   DONE    the stub is gone and the twin holds every pinned blob (a run died after some pairs): nothing to do for it.
// A stub that is gone while its twin lacks a pinned blob is refused loudly: that would be a blob lost, and the backup file is the only copy.
//
// WHAT EACH WRITE REPEATS IN ITS OWN WHERE, so a row that changed since the read is not written. A fill: the twin id, MLS, that column empty, an ESPN event id present. The delete: the stub
// id, MLS, no ESPN event id, each filled column present on the stub, a twin of this pair that is MLS, has an ESPN id and holds a BYTE-IDENTICAL value in each filled column right now, no
// row in briefs or game_thread_notes, and EXACTLY ONE odds_history row naming the stub (the audited one). Each statement must change exactly one row. All of them are tested by RUNNING
// them (node:sqlite), not by reading them.
//
// CHECKED LIVE BEFORE ANY WRITE, per pair that still has its stub: the planner's own pipeline, run with the odds_history references set aside (that reference is the only thing the plan
// record says held these rows, and it is the one this step accepts; briefs and game_thread_notes still hold), says relation `before`, the approved twin and dates, one stub on that twin, and
// FILL-THEN-DELETE with exactly the columns the twin still lacks (or DELETE when none); the stub has no ESPN id, the twin has one, both are MLS; each blob parses, is the pinned one, and was
// captured BEFORE the twin's kickoff (kickoffMark); the stub and the twin have home and away the same way round (the blob is copied as it stands); this tier's evidence (no second ESPN-id
// row of the same two clubs within 3 days, the twin date is its Eastern date, the stub is the day before it, created 2026-06-30) re-read live by scripts/check-before-tier-stubs.mjs; and
// exactly one odds_history row names the stub, the pinned one. Afterwards each history row is read again and must be byte for byte what it was.
//
// NOT WRITTEN: change_log (the audit trail is the full-row backup, which also holds the 8 history rows, and the outbox record) and odds_history (left for the repoint step). Where a stub
// holds an opening_odds and its twin already holds a different one (dc-nsh, cin-dc), the stub's is not copied: the twin's own stands, and the stub's survives only in the backup.
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { read as readCensus } from './read-cross-date-stubs.mjs';
import { plan as planAll, candidatesOf, readFull, readRefs, has } from './plan-cross-date-stubs.mjs';
import { liveDeps, select, TABLE, SPORT_LABEL } from './apply-cross-date-stub-delete.mjs';
import { checkAll, readWindow } from './check-before-tier-stubs.mjs';
import { evidenceProblems, CREATED_DAY, APPROVED_RECORD } from './apply-cross-date-stub-delete-day-before.mjs';
import { resolveTeamKey } from '../src/identity-resolver.js';
import { kickoffMark } from '../src/odds-kickoff.js';

export { TABLE, SPORT_LABEL, CREATED_DAY, APPROVED_RECORD };
// Ids are BOUND here (never written into the SQL), so this is hygiene; it allows the spaces that real twin ids carry ("FIFA World Cup 2026_..."), which ID_OK does not.
export const ID_BOUND = /^[A-Za-z0-9_.: -]+$/;
export const EXPECT = 8;
export const RELATION = 'before';
export const RECORDED_ACTION = 'HOLD';
export const RECORDED_REASON = 'pointed at by odds_history 1';
export const FILL_COLUMNS = ['closing_odds', 'opening_odds'];
const O_DK = '"source":"draftkings","captured_at":"2026-07-31T10:00:24.179Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"}';
const NO_KICKOFF = '"_kickoff":{"at":null,"verified":false,"late_minutes":null}';
// Read from the production archive 2026-12-19 (Cloudflare D1 connector, SELECT only). `values` is what each stub holds in the column the twin leaves empty.
export const PINNED = {
  '2026-07-31-mls-col-atx': {
    twin: 'FIFA World Cup 2026_2026-08-01_colorado_austin', history: { id: '2026-07-31-mls-col-atx_fanduel_close', snapshot_time: '2026-07-31T23:55:14Z' },
    values: { closing_odds: '{"source":"fanduel","captured_at":"2026-07-31T23:55:14Z","moneyline":{"home":-145,"away":330,"draw":300}}', opening_odds: `{${O_DK},"moneyline":{"home":-140,"away":310}}` },
  },
  '2026-07-31-mls-dc-nsh': {
    twin: 'FIFA World Cup 2026_2026-08-01_dcunited_nashville', history: { id: '2026-07-31-mls-dc-nsh_betmgm_close', snapshot_time: '2026-07-31T23:54:53Z' },
    values: { closing_odds: '{"source":"betmgm","captured_at":"2026-07-31T23:54:53Z","moneyline":{"home":190,"away":125,"draw":250},"total":{"over":2.5,"under":2.5}}' },
  },
  '2026-07-31-mls-la-dal': {
    twin: 'FIFA World Cup 2026_2026-08-01_lagalaxy_dallas', history: { id: '2026-07-31-mls-la-dal_betmgm_close', snapshot_time: '2026-07-31T23:54:53Z' },
    values: { closing_odds: '{"source":"betmgm","captured_at":"2026-07-31T23:54:53Z","moneyline":{"home":120,"away":190,"draw":260},"total":{"over":3.5,"under":3.5}}', opening_odds: `{${O_DK},"moneyline":{"home":110,"away":195}}` },
  },
  '2026-07-31-mls-min-sd': {
    twin: 'FIFA World Cup 2026_2026-08-01_minnesota_sandiego', history: { id: '2026-07-31-mls-min-sd_fanatics_close', snapshot_time: '2026-07-31T23:55:14Z' },
    values: { closing_odds: '{"source":"fanatics","captured_at":"2026-07-31T23:55:14Z","moneyline":{"home":100,"away":240,"draw":280}}', opening_odds: `{${O_DK},"moneyline":{"home":-105,"away":220}}` },
  },
  '2026-07-31-mls-por-sea': {
    twin: 'FIFA World Cup 2026_2026-08-01_portland_seattle', history: { id: '2026-07-31-mls-por-sea_betmgm_close', snapshot_time: '2026-07-31T23:54:53Z' },
    values: { closing_odds: '{"source":"betmgm","captured_at":"2026-07-31T23:54:53Z","moneyline":{"home":115,"away":195,"draw":270},"total":{"over":3.5,"under":3.5}}', opening_odds: `{${O_DK},"moneyline":{"home":100,"away":205}}` },
  },
  '2026-07-31-mls-stl-rsl': {
    twin: 'FIFA World Cup 2026_2026-08-01_stlouis_saltlake', history: { id: '2026-07-31-mls-stl-rsl_betmgm_close', snapshot_time: '2026-07-31T23:54:53Z' },
    values: { closing_odds: '{"source":"betmgm","captured_at":"2026-07-31T23:54:53Z","moneyline":{"home":105,"away":220,"draw":270},"total":{"over":3.5,"under":3.5}}', opening_odds: `{${O_DK},"moneyline":{"home":105,"away":205}}` },
  },
  '2026-09-04-mls-cin-dc': {
    twin: 'MLS_2026-09-05_e761773', history: { id: '2026-09-04-mls-cin-dc_mybookieag_close', snapshot_time: '2026-09-04T23:55:27Z' },
    values: { closing_odds: `{"source":"mybookieag","captured_at":"2026-09-04T23:55:27Z","moneyline":{"home":-182,"away":410,"draw":350},"total":{"over":3.5,"under":3.5},${NO_KICKOFF}}` },
  },
  '2026-10-17-mls-cin-clb': {
    twin: 'MLS_2026-10-18_e761889', history: { id: '2026-10-17-mls-cin-clb_mybookieag_close', snapshot_time: '2026-10-17T23:54:37Z' },
    values: {
      closing_odds: `{"source":"mybookieag","captured_at":"2026-10-17T23:54:37Z","moneyline":{"home":134,"away":165,"draw":295},"total":{"over":3.5,"under":3.5},${NO_KICKOFF}}`,
      opening_odds: `{"source":"mybookieag","captured_at":"2026-10-17T23:54:37Z","moneyline":{"home":134,"away":165,"draw":295},"total":{"over":3.5,"under":3.5},${NO_KICKOFF}}`,
    },
  },
};
/** The columns this stub's pin fills, in the planner's order (sorted). */
export const fillOf = (stub) => Object.keys(PINNED[stub].values).sort();

const NONE_REF = ['briefs', 'game_thread_notes'].map((t) => `AND NOT EXISTS (SELECT 1 FROM ${t} WHERE game_id = ${TABLE}.id)`).join(' ');
const HIST_ONE = `AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) = 1`;
export const FILL_SQL = Object.fromEntries(FILL_COLUMNS.map((c) => [c, `UPDATE ${TABLE} SET ${c} = ? WHERE id = ? AND sport = '${SPORT_LABEL}' AND (${c} IS NULL OR ${c} = '') AND espn_event_id IS NOT NULL AND espn_event_id <> ''`]));
/** The DELETE of one stub, for the columns its pin fills (a sorted subset of FILL_COLUMNS). Params: the stub id, then the twin id. */
export function deleteSql(cols) {
  if (!Array.isArray(cols) || !cols.every((c, i) => FILL_COLUMNS.includes(c) && (i === 0 || cols[i - 1] < c))) throw new Error(`refusing to build a DELETE for columns ${JSON.stringify(cols)}`);
  const have = cols.map((c) => ` AND ${c} <> ''`).join(''); // a NULL is not <> '' either
  const same = cols.map((c) => ` AND t.${c} = ${TABLE}.${c}`).join('');
  return `DELETE FROM ${TABLE} WHERE id = ? AND sport = '${SPORT_LABEL}' AND (espn_event_id IS NULL OR espn_event_id = '')${have} AND EXISTS (SELECT 1 FROM ${TABLE} AS t WHERE t.id = ? AND t.sport = '${SPORT_LABEL}' AND t.espn_event_id IS NOT NULL AND t.espn_event_id <> ''${same}) ${NONE_REF} ${HIST_ONE}`;
}
// The statements this script may send, by exact text: one fill per column the pins use, one DELETE per column set the pins use.
const FILL_TEXTS = new Set(Object.values(PINNED).flatMap((p) => Object.keys(p.values)).map((c) => FILL_SQL[c]));
const DELETE_TEXTS = new Set(Object.keys(PINNED).map((s) => deleteSql(fillOf(s))));

const stable = (row) => JSON.stringify(row, Object.keys(row).sort());
const without = (row, cols) => { const copy = { ...row }; for (const c of cols) delete copy[c]; return stable(copy); };
const marks = (n) => Array.from({ length: n }, () => '?').join(',');
const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };
/** Hours between a capture and the kickoff, to one decimal. */
export const hoursBefore = (capturedAt, startTime) => Math.round((Date.parse(startTime) - Date.parse(capturedAt)) / 360000) / 10;

/** The approved rows: the 8 pinned stubs, as the committed plan record holds them (HOLD, held only for one odds_history row). Throws unless the record is exactly what was audited. */
export function approvedRows(record) {
  if (record === null || typeof record !== 'object' || !Array.isArray(record.rows)) throw new Error('the approved record has no rows');
  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');
  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);
  const rows = record.rows.filter((r) => r.table === TABLE && Object.hasOwn(PINNED, r.stub));
  if (rows.length !== EXPECT) throw new Error(`the approved record holds ${rows.length} rows of the pinned stubs, ${EXPECT} expected`);
  const ids = rows.map((r) => r.stub);
  if (new Set(ids).size !== ids.length) throw new Error('the approved stub ids are not distinct');
  if (new Set(rows.map((r) => r.twin)).size !== rows.length) throw new Error('two approved stubs share one twin, which this step does not resolve');
  for (const r of rows) {
    if (r.twin_table !== TABLE) throw new Error(`${r.stub}: the approved twin is in ${r.twin_table}, not ${TABLE}`);
    if (r.twin !== PINNED[r.stub].twin) throw new Error(`${r.stub}: the approved twin is ${r.twin}, the pinned twin is ${PINNED[r.stub].twin}`);
    if (r.action !== RECORDED_ACTION || r.reason !== RECORDED_REASON) throw new Error(`${r.stub}: the approved record says ${r.action} (${r.reason}), not ${RECORDED_ACTION} (${RECORDED_REASON})`);
    if (r.relation !== RELATION) throw new Error(`${r.stub}: the approved relation is ${r.relation}, not ${RELATION}`);
    if (r.refs === null || typeof r.refs !== 'object' || r.refs.briefs !== 0 || r.refs.game_thread_notes !== 0 || r.refs.odds_history !== 1) throw new Error(`${r.stub}: the approved record does not say briefs 0, game_thread_notes 0 and odds_history 1`);
  }
  return rows;
}

/** Parse one odds blob: an object with a readable captured_at and a moneyline object. Never throws; says what is wrong. */
export function snapshotOf(raw) {
  const problems = [];
  if (typeof raw !== 'string' || raw === '') return { obj: null, problems: ['is not a non-empty string'] };
  let obj = null;
  try { obj = JSON.parse(raw); } catch { return { obj: null, problems: ['is not JSON'] }; }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return { obj: null, problems: ['is not a JSON object'] };
  if (typeof obj.captured_at !== 'string' || !Number.isFinite(Date.parse(obj.captured_at))) problems.push('has no readable captured_at');
  if (obj.moneyline === null || typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)) problems.push('has no moneyline object');
  return { obj, problems };
}

/** Is this string exactly the approved blob (the whole string, byte for byte)? */
export const matchesPin = (raw, pinned) => typeof raw === 'string' && raw === pinned;

/** The UPDATE of one column: the stub's own string onto its twin. */
export function fillStatement(column, twinId, value) {
  if (!FILL_COLUMNS.includes(column)) throw new Error(`refusing to build a fill for the column ${JSON.stringify(column)}`);
  if (typeof twinId !== 'string' || !ID_BOUND.test(twinId)) throw new Error('refusing to build a fill for a twin id that is not a plain id');
  const s = snapshotOf(value);
  if (s.problems.length > 0) throw new Error(`refusing to build a fill from a value that is not a snapshot: ${s.problems.join('; ')}`);
  return { sql: FILL_SQL[column], params: [value, twinId] };
}

/** The DELETE of one stub, which goes only while its twin holds a byte-identical value in each filled column and exactly one history row names the stub. */
export function deleteStatement(stubId, twinId, cols) {
  for (const id of [stubId, twinId]) if (typeof id !== 'string' || !ID_BOUND.test(id)) throw new Error('refusing to build a DELETE with an id that is not a plain id');
  return { sql: deleteSql(cols), params: [stubId, twinId] };
}

/** One pair against the rows read live. stub is undefined when it is gone. Returns { state: FILL | FILLED | DONE | null, needs, problems }; needs are the columns the twin still lacks. */
export function pairState(a, stub, twin) {
  const p = [];
  const pin = PINNED[a.stub];
  const cols = fillOf(a.stub);
  if (twin === undefined) return { state: null, needs: [], problems: [`${a.stub}: its twin ${a.twin} was not read back`] };
  if (twin.sport !== SPORT_LABEL) p.push(`${a.stub}: its twin is not ${SPORT_LABEL} (${twin.sport})`);
  if (!has(twin.espn_event_id)) p.push(`${a.stub}: its twin has no ESPN event id`);
  if (stub === undefined) {
    const lost = cols.filter((c) => !matchesPin(twin[c], pin.values[c]));
    if (lost.length === 0) return { state: 'DONE', needs: [], problems: p };
    p.push(`${a.stub}: the stub is gone and its twin does not hold the approved ${lost.join(', ')}; the backup is the only copy`);
    return { state: null, needs: [], problems: p };
  }
  if (has(stub.espn_event_id)) p.push(`${a.stub}: it has an ESPN event id (${stub.espn_event_id}), so it is not a stub`);
  if (stub.sport !== SPORT_LABEL) p.push(`${a.stub}: the stub is not ${SPORT_LABEL} (${stub.sport})`);
  const needs = [];
  for (const c of cols) {
    const snap = snapshotOf(stub[c]);
    if (snap.problems.length > 0) p.push(...snap.problems.map((x) => `${a.stub}: the stub's ${c} ${x}`));
    else {
      if (!matchesPin(stub[c], pin.values[c])) p.push(`${a.stub}: the stub's ${c} is not the approved one (captured_at ${snap.obj.captured_at}; approved ${snapshotOf(pin.values[c]).obj.captured_at})`);
      const mark = kickoffMark(snap.obj.captured_at, twin.start_time);
      if (mark.verified !== true) p.push(`${a.stub}: the ${c} was not captured before the twin's kickoff (captured_at ${snap.obj.captured_at}, twin start_time ${twin.start_time ?? 'absent'})`);
    }
    const tv = twin[c];
    if (tv === null || tv === undefined || tv === '') needs.push(c);
    else if (tv !== stub[c]) p.push(`${a.stub}: its twin already holds a different ${c} (${String(tv).slice(0, 80)})`);
  }
  if (resolveTeamKey(stub.home) !== resolveTeamKey(twin.home) || resolveTeamKey(stub.away) !== resolveTeamKey(twin.away)) p.push(`${a.stub}: home and away are not the same way round on the stub (${stub.home} v ${stub.away}) and the twin (${twin.home} v ${twin.away}); the blob would be copied onto the wrong side`);
  return { state: needs.length > 0 ? 'FILL' : 'FILLED', needs, problems: p };
}

/** The planner's own verdict, live and with odds_history set aside, for the pairs that still have their stub. FILL expects FILL-THEN-DELETE with exactly the columns still empty, FILLED expects DELETE. */
export function planProblems(states, live) {
  const p = [];
  const byStub = new Map(live.rows.filter((r) => r.table === TABLE).map((r) => [r.stub, r]));
  for (const { a, state, needs } of states) {
    if (state !== 'FILL' && state !== 'FILLED') continue;
    const r = byStub.get(a.stub);
    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }
    const want = state === 'FILL' ? 'FILL-THEN-DELETE' : 'DELETE';
    if (r.action !== want) p.push(`${a.stub}: the live plan says ${r.action} (${r.reason}), not ${want}`);
    if (state === 'FILL' && JSON.stringify(r.fill) !== JSON.stringify(needs)) p.push(`${a.stub}: the live plan would fill ${JSON.stringify(r.fill)}, not ${JSON.stringify(needs)}`);
    if (r.relation !== RELATION) p.push(`${a.stub}: the live relation is ${r.relation}, not ${RELATION}`);
    if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(`${a.stub}: the live twin is ${r.twin_table}:${r.twin}, the approved twin is ${a.twin}`);
    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(`${a.stub}: the dates moved (${r.stub_date} and ${r.twin_date}; approved ${a.stub_date} and ${a.twin_date})`);
    if (r.stubs_on_this_twin !== 1) p.push(`${a.stub}: ${r.stubs_on_this_twin} stubs now point at its twin, not 1`);
  }
  return p;
}

/** The odds_history rows read live for the stubs that are still there: exactly one each, the audited one. */
export function historyProblems(approved, histRows) {
  const p = [];
  for (const a of approved) {
    const mine = histRows.filter((h) => h.game_id === a.stub);
    if (mine.length !== 1) { p.push(`${a.stub}: ${mine.length} odds_history rows name it, exactly 1 expected`); continue; }
    const pin = PINNED[a.stub].history;
    if (mine[0].id !== pin.id) p.push(`${a.stub}: its odds_history row is ${mine[0].id}, the audited row is ${pin.id}`);
    if (mine[0].snapshot_time !== pin.snapshot_time) p.push(`${a.stub}: its odds_history row has snapshot_time ${mine[0].snapshot_time}, the audited one ${pin.snapshot_time}`);
    if (mine[0].sport !== SPORT_LABEL || mine[0].snapshot_type !== 'close') p.push(`${a.stub}: its odds_history row is ${mine[0].sport} ${mine[0].snapshot_type}, not ${SPORT_LABEL} close`);
  }
  return p;
}

/** mode 'plan' reads, validates and backs up; mode 'apply' writes. Returns { code, lines, artifact }. `deps` holds every read and the two writes. */
export async function run({ record, mode, confirm, backupPath, deps }) {
  if (mode !== 'plan' && mode !== 'apply') throw new Error(`mode must be plan or apply, not ${JSON.stringify(mode)}`);
  const lines = [];
  const refused = (what, artifact = {}) => ({ code: 1, lines: [...lines, `REFUSED, nothing was written: ${what}`], artifact: { mode, applied: false, ...artifact } });
  if (mode === 'apply' && confirm !== String(EXPECT)) return refused(`--apply needs --confirm-count ${EXPECT}`);
  const approved = approvedRows(record);
  const stubIds = approved.map((r) => r.stub);
  const twinIds = approved.map((r) => r.twin);
  const found = await deps.existing(stubIds);
  const rows = new Map((await deps.rowsOf([...stubIds.filter((id) => found.has(id)), ...twinIds])).map((r) => [r.id, r]));
  const states = approved.map((a) => ({ a, ...pairState(a, found.has(a.stub) ? rows.get(a.stub) : undefined, rows.get(a.twin)) }));
  const stateProblems = states.flatMap((s) => s.problems);
  const count = (st) => states.filter((s) => s.state === st).length;
  lines.push(`approved: ${approved.length} stubs (${new Set(twinIds).size} distinct twins) from ${APPROVED_RECORD}; pinned blobs: ${Object.values(PINNED).reduce((n, p) => n + Object.keys(p.values).length, 0)}; live state: ${count('FILL')} to fill and delete, ${count('FILLED')} filled and waiting to delete, ${count('DONE')} done`);
  if (stateProblems.length > 0) return refused(`${stateProblems.length} problem(s):\n${stateProblems.slice(0, 20).map((x) => `  ${x}`).join('\n')}`, { problems: stateProblems });
  const present = states.filter((s) => s.state === 'FILL' || s.state === 'FILLED');
  if (present.length === 0) {
    lines.push('already applied: every approved stub is gone and every twin holds its approved blobs; nothing was written');
    return { code: 0, lines, artifact: { mode, applied: false, alreadyApplied: true } };
  }
  const presentApproved = present.map((s) => s.a);
  const presentIds = presentApproved.map((a) => a.stub);
  const live = await deps.livePlan();
  const results = await deps.evidence(presentApproved);
  const histBefore = await deps.historyRows(presentIds);
  const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results), ...historyProblems(presentApproved, histBefore)];
  lines.push(`evidence re-read live: ${results.filter((r) => r.verdict === 'no-other-game').length} of ${results.length} stubs have no second ESPN-id row of the same two clubs in the window; ${results.filter((r) => r.twin_date_is_eastern_date === true).length} twin dates are Eastern dates; ${results.filter((r) => r.stub_is_day_before_twin === true).length} stubs are the day before; ${results.filter((r) => r.stub_created_day === CREATED_DAY).length} were created on ${CREATED_DAY}`);
  if (problems.length > 0) return refused(`${problems.length} problem(s):\n${problems.slice(0, 20).map((x) => `  ${x}`).join('\n')}`, { problems });
  const refsBefore = await deps.refCounts(presentIds);
  lines.push(`rows in other tables that name the ${presentIds.length} stubs (game_id), before: ${Object.keys(refsBefore).map((t) => `${t} ${refsBefore[t]}`).join(', ')}`);
  const blocked = ['briefs', 'game_thread_notes'].filter((t) => refsBefore[t] !== 0);
  if (blocked.length > 0) return refused(`${blocked.map((t) => `${t} ${refsBefore[t]}`).join(', ')} now name an approved stub`, { refsBefore });
  if (refsBefore.odds_history !== presentIds.length) return refused(`odds_history rows naming the ${presentIds.length} stubs number ${refsBefore.odds_history}, one each expected`, { refsBefore });
  const sportBefore = await deps.sportCount();
  const stubRows = presentIds.map((id) => rows.get(id));
  const twinRows = twinIds.map((id) => rows.get(id));
  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts: new Date().toISOString(), mode, table: TABLE, count: approved.length, approved_record: APPROVED_RECORD, pinned: PINNED, states: states.map((s) => ({ stub: s.a.stub, twin: s.a.twin, state: s.state, needs: s.needs })), stubs: stubRows, twins: twinRows, odds_history: histBefore }, null, 2));
  lines.push(`${SPORT_LABEL} rows in ${TABLE}: ${sportBefore}; ${stubRows.length} stubs, ${twinRows.length} twins and ${histBefore.length} odds_history rows read whole${backupPath === undefined ? '' : ` and written to ${backupPath}`}`);
  const hours = [];
  for (const s of states) {
    const twin = rows.get(s.a.twin);
    const per = fillOf(s.a.stub).map((c) => {
      const at = snapshotOf(PINNED[s.a.stub].values[c]).obj.captured_at;
      const h = hoursBefore(at, twin.start_time);
      hours.push({ stub: s.a.stub, column: c, captured_at: at, hours_before_kickoff: h });
      return `${c} captured_at ${at} (${h} h before kickoff)`;
    });
    lines.push(`  ${s.state}  ${s.a.stub} -> ${s.a.twin}  ${per.join(', ')}`);
  }
  if (mode === 'plan') {
    lines.push(`plan only: ${present.length} pairs validated against the live archive; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, states: states.map((s) => ({ stub: s.a.stub, state: s.state, needs: s.needs })), hours, refsBefore, sportBefore } };
  }
  let filled = 0;
  let deleted = 0;
  const failed = (what) => ({ code: 1, lines: [...lines, `FAILED: ${what}`], artifact: { mode, applied: true, filled, deleted, refsBefore, sportBefore } });
  for (const { a, needs } of present) {
    const stub = rows.get(a.stub);
    const twinBefore = rows.get(a.twin);
    const cols = fillOf(a.stub);
    const touched = new Set();
    for (const c of needs) {
      const changes = await deps.fill(fillStatement(c, a.twin, stub[c]));
      lines.push(`${a.twin}: the ${c} fill changed ${changes} rows`);
      if (changes !== 1) return failed(`the ${c} fill of ${a.twin} changed ${changes} rows, 1 expected`);
      filled++;
      touched.add(c);
      const [twinMid] = await deps.rowsOf([a.twin]);
      if (twinMid === undefined) return failed(`${a.twin} is gone after the ${c} fill`);
      if (twinMid[c] !== stub[c]) return failed(`${a.twin} does not hold the stub's ${c} after the fill`);
      if (without(twinMid, touched) !== without(twinBefore, touched)) return failed(`${a.twin} changed in a column other than ${[...touched].join(', ')}`);
    }
    const [twinNow] = await deps.rowsOf([a.twin]);
    if (twinNow === undefined) return failed(`${a.twin} is gone before the DELETE`);
    if (cols.some((c) => twinNow[c] !== stub[c])) return failed(`${a.twin} does not hold all of the stub's ${cols.join(', ')} before the DELETE`);
    if (without(twinNow, cols) !== without(twinBefore, cols)) return failed(`${a.twin} changed in a column other than ${cols.join(', ')}`);
    const changes = await deps.del(deleteStatement(a.stub, a.twin, cols));
    lines.push(`${a.stub}: the DELETE changed ${changes} rows`);
    if (changes !== 1) return failed(`the DELETE of ${a.stub} changed ${changes} rows, 1 expected`);
    deleted++;
    if ((await deps.existing([a.stub])).size !== 0) return failed(`${a.stub} still exists after the DELETE`);
    const [twinAfter] = await deps.rowsOf([a.twin]);
    if (twinAfter === undefined || stable(twinAfter) !== stable(twinNow)) return failed(`${a.twin} is gone or changed after the DELETE`);
  }
  const sportAfter = await deps.sportCount();
  if (sportAfter !== sportBefore - deleted) return failed(`${SPORT_LABEL} rows went from ${sportBefore} to ${sportAfter}, a fall of ${sportBefore - sportAfter}, not ${deleted}`);
  const histAfter = await deps.historyRows(presentIds);
  if (histAfter.map(stable).sort().join('|') !== histBefore.map(stable).sort().join('|')) return failed('an odds_history row of a deleted stub changed or went; this step does not touch them');
  const refsAfter = await deps.refCounts(presentIds);
  lines.push(`read-back: ${filled} blobs copied onto ${present.length} twins and ${deleted} stubs deleted, each twin holds its stub's blobs byte for byte and is otherwise unchanged; ${SPORT_LABEL} rows ${sportBefore} -> ${sportAfter}; ${histAfter.length} odds_history rows unchanged`);
  lines.push(`rows in other tables that name the deleted ids (game_id), after: ${Object.keys(refsAfter).map((t) => `${t} ${refsAfter[t]}`).join(', ')} (not touched)`);
  lines.push(`applied: ${filled} blobs copied, ${deleted} stubs deleted; the ${histAfter.length} odds_history rows still name the deleted ids until they are repointed; backup ${backupPath}`);
  return { code: 0, lines, artifact: { mode, applied: true, filled, deleted, hours, refsBefore, refsAfter, sportBefore, sportAfter } };
}

async function call(relay, secret, q) {
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON`); }
  if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);
  return body;
}

/** The only writes this script sends: a fill UPDATE or the guarded DELETE, by exact text. Answers the change count. */
export async function write(relay, secret, q) {
  const two = Array.isArray(q.params) && q.params.length === 2 && q.params.every((x) => typeof x === 'string');
  const plain = (id) => typeof id === 'string' && ID_BOUND.test(id);
  const okFill = FILL_TEXTS.has(q.sql) && two && snapshotOf(q.params[0]).problems.length === 0 && plain(q.params[1]);
  const okDelete = DELETE_TEXTS.has(q.sql) && two && plain(q.params[0]) && plain(q.params[1]);
  if (!okFill && !okDelete) throw new Error('the only writes this script sends are the fill UPDATEs and the guarded DELETEs that fillStatement and deleteStatement build');
  const body = await call(relay, secret, q);
  const changes = body.meta === null || body.meta === undefined ? undefined : body.meta.changes;
  if (!Number.isInteger(changes)) throw new Error('the write did not answer an integer change count');
  return changes;
}

export function liveDepsHistory(relay, secret) {
  return {
    ...liveDeps(relay, secret),
    // the planner's own pipeline with the odds_history references set aside: the plan record held these rows only for that reference
    livePlan: async () => {
      const census = await readCensus({ relay, secret, sport: SPORT_LABEL });
      const cands = candidatesOf(census.rows);
      const { full } = await readFull(relay, secret, cands);
      const refs = await readRefs(relay, secret, cands.map((c) => c.id));
      refs.odds_history = new Map();
      return { rows: planAll(census.rows, full, refs).rows, full };
    },
    historyRows: async (ids) => {
      const out = [];
      for (const part of chunks(ids, 40)) out.push(...await select(relay, secret, { sql: `SELECT * FROM odds_history WHERE game_id IN (${marks(part.length)})`, params: part }));
      return out;
    },
    evidence: async (approved) => (await checkAll(approved.map((a) => ({ stub: a.stub, twin: a.twin, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to) => readWindow(relay, secret, table, from, to))).results,
    fill: (q) => write(relay, secret, q),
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
  const backupPath = `outbox/apply-cross-date-stub-history-fill-delete-backup-${mode}-${stamp}.json`;
  const res = await run({ record, mode, confirm: arg('--confirm-count'), backupPath, deps: liveDepsHistory(relay, secret) });
  for (const l of res.lines) console.log(l);
  fs.writeFileSync(`outbox/apply-cross-date-stub-history-fill-delete-${mode}-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), code: res.code, lines: res.lines, ...res.artifact }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, res.lines.map((l) => `- ${l}`).join('\n') + '\n');
  process.exit(res.code);
}

// ---------------------------------------------------------------- self-test: the pure parts, then the whole run against a REAL SQLite (node:sqlite) behind a stub relay, with the real planner, the real evidence check and the real live reads
async function selfTest() {
  const { DatabaseSync } = await import('node:sqlite');
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const threw = async (f) => { try { await f(); return null; } catch (e) { return e.message; } };
  const said = async (f) => (await threw(f)) ?? 'DID NOT THROW'; // a message that always exists, so a broken copy fails an assertion instead of crashing .includes
  // a broken copy must fail an assertion, not crash the test: every call a mutant could make throw goes through one of these
  const val = async (f) => { try { return await f(); } catch (e) { return `THREW ${e.message}`; } };
  const valSync = (f) => { try { return f(); } catch (e) { return `THREW ${e.message}`; } };
  const runSafe = async (args) => { try { return await run(args); } catch (e) { return { code: 99, lines: [`THREW ${e.message}`], artifact: {} }; } };
  const tmp = fs.mkdtempSync('/tmp/apply-history-fill-delete-');
  const bk = (name) => `${tmp}/${name}.json`;
  const SECRET = 'test-secret';
  const ALLOWED = ['regular_season_games', 'postseason_games', 'briefs', 'odds_history', 'game_thread_notes', 'change_log'];
  const COLS = ['id', 'sport', 'league', 'date', 'home', 'away', 'home_score', 'away_score', 'venue', 'streams', 'note', 'tags', 'crew', 'local_note', 'created_at', 'opening_odds', 'closing_odds', 'drama_peak', 'drama_arc', 'espn_event_id', 'went_to_ot', 'finalized_at', 'start_time', 'importance', 'inplay_odds', 'bsd_event_id', 'home_team_id', 'away_team_id', 'phase'];
  const HCOLS = ['id', 'game_id', 'sport', 'date', 'home_team', 'away_team', 'commence_time', 'home_ml', 'away_ml', 'draw_ml', 'over_under', 'over_price', 'under_price', 'bookmaker', 'snapshot_time', 'snapshot_type', 'created_at'];
  // the eight pairs as the production archive held them on 2026-12-19, typed here independently of PINNED: the club spellings on each side, the twin's kickoff, the ESPN id, the history row, and what each blob must say
  // snap = [source, captured_at, home, away, draw, total over, total under], per column; len = [closing length, opening length] as D1 reported them
  const DK1 = 'draftkings';
  const PAIRS = [
    { stub: '2026-07-31-mls-col-atx', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_colorado_austin', td: '2026-08-01', st: '2026-08-02T01:30Z', th: 'Colorado', ta: 'Austin', sh: 'Colorado Rapids', sa: 'Austin FC', espn: '761707', scored: true, hist: '2026-07-31-mls-col-atx_fanduel_close', hb: 'fanduel', hs: '2026-07-31T23:55:14Z', len: [105, 174], snap: { closing_odds: ['fanduel', '2026-07-31T23:55:14Z', -145, 330, 300, null, null], opening_odds: [DK1, '2026-07-31T10:00:24.179Z', -140, 310, null, null, null] } },
    { stub: '2026-07-31-mls-dc-nsh', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_dcunited_nashville', td: '2026-08-01', st: '2026-08-01T23:30Z', th: 'D.C. United', ta: 'Nashville', sh: 'D.C. United', sa: 'Nashville SC', espn: '761699', scored: true, hist: '2026-07-31-mls-dc-nsh_betmgm_close', hb: 'betmgm', hs: '2026-07-31T23:54:53Z', len: [136, null], snap: { closing_odds: ['betmgm', '2026-07-31T23:54:53Z', 190, 125, 250, 2.5, 2.5] },
      stubOpen: '{"source":"draftkings","captured_at":"2026-07-31T10:00:24.179Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"},"moneyline":{"home":185,"away":130}}', twinOpen: '{"source":"draftkings","captured_at":"2026-08-01T10:00:23.855Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"},"moneyline":{"home":185,"away":130}}' },
    { stub: '2026-07-31-mls-la-dal', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_lagalaxy_dallas', td: '2026-08-01', st: '2026-08-02T02:30Z', th: 'LA Galaxy', ta: 'Dallas', sh: 'LA Galaxy', sa: 'FC Dallas', espn: '761709', scored: true, hist: '2026-07-31-mls-la-dal_betmgm_close', hb: 'betmgm', hs: '2026-07-31T23:54:53Z', len: [136, 173], snap: { closing_odds: ['betmgm', '2026-07-31T23:54:53Z', 120, 190, 260, 3.5, 3.5], opening_odds: [DK1, '2026-07-31T10:00:24.179Z', 110, 195, null, null, null] } },
    { stub: '2026-07-31-mls-min-sd', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_minnesota_sandiego', td: '2026-08-01', st: '2026-08-02T00:30Z', th: 'Minnesota', ta: 'San Diego', sh: 'Minnesota United FC', sa: 'San Diego FC', espn: '761703', scored: true, hist: '2026-07-31-mls-min-sd_fanatics_close', hb: 'fanatics', hs: '2026-07-31T23:55:14Z', len: [105, 174], snap: { closing_odds: ['fanatics', '2026-07-31T23:55:14Z', 100, 240, 280, null, null], opening_odds: [DK1, '2026-07-31T10:00:24.179Z', -105, 220, null, null, null] } },
    { stub: '2026-07-31-mls-por-sea', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_portland_seattle', td: '2026-08-01', st: '2026-08-02T02:45Z', th: 'Portland', ta: 'Seattle', sh: 'Portland Timbers', sa: 'Seattle Sounders FC', espn: '761708', scored: true, hist: '2026-07-31-mls-por-sea_betmgm_close', hb: 'betmgm', hs: '2026-07-31T23:54:53Z', len: [136, 173], snap: { closing_odds: ['betmgm', '2026-07-31T23:54:53Z', 115, 195, 270, 3.5, 3.5], opening_odds: [DK1, '2026-07-31T10:00:24.179Z', 100, 205, null, null, null] } },
    { stub: '2026-07-31-mls-stl-rsl', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_stlouis_saltlake', td: '2026-08-01', st: '2026-08-02T00:30Z', th: 'St. Louis', ta: 'Salt Lake', sh: 'St. Louis CITY SC', sa: 'Real Salt Lake', espn: '761705', scored: true, hist: '2026-07-31-mls-stl-rsl_betmgm_close', hb: 'betmgm', hs: '2026-07-31T23:54:53Z', len: [136, 173], snap: { closing_odds: ['betmgm', '2026-07-31T23:54:53Z', 105, 220, 270, 3.5, 3.5], opening_odds: [DK1, '2026-07-31T10:00:24.179Z', 105, 205, null, null, null] } },
    { stub: '2026-09-04-mls-cin-dc', sd: '2026-09-04', twin: 'MLS_2026-09-05_e761773', td: '2026-09-05', st: '2026-09-05T23:30Z', th: 'Cincinnati', ta: 'D.C. United', sh: 'FC Cincinnati', sa: 'D.C. United', espn: '761773', scored: false, hist: '2026-09-04-mls-cin-dc_mybookieag_close', hb: 'mybookieag', hs: '2026-09-04T23:55:27Z', len: [201, null], snap: { closing_odds: ['mybookieag', '2026-09-04T23:55:27Z', -182, 410, 350, 3.5, 3.5] },
      stubOpen: '{"source":"draftkings","captured_at":"2026-09-04T10:01:04.970Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"},"moneyline":{"home":-190,"away":390,"draw":350}}', twinOpen: '{"source":"draftkings","captured_at":"2026-09-05T10:01:14.238Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"},"moneyline":{"home":-175,"away":370,"draw":330}}' },
    { stub: '2026-10-17-mls-cin-clb', sd: '2026-10-17', twin: 'MLS_2026-10-18_e761889', td: '2026-10-18', st: '2026-10-18T21:00Z', th: 'Cincinnati', ta: 'Columbus', sh: 'FC Cincinnati', sa: 'Columbus Crew', espn: '761889', scored: true, hist: '2026-10-17-mls-cin-clb_mybookieag_close', hb: 'mybookieag', hs: '2026-10-17T23:54:37Z', len: [200, 200], snap: { closing_odds: ['mybookieag', '2026-10-17T23:54:37Z', 134, 165, 295, 3.5, 3.5], opening_odds: ['mybookieag', '2026-10-17T23:54:37Z', 134, 165, 295, 3.5, 3.5] } },
  ];
  // asserted before any fixture is built from PINNED, so a pin that is not one of these eight fails here and not as a crash further down
  eq('the pinned stubs are exactly the eight typed here, nothing more and nothing less', Object.keys(PINNED).sort(), PAIRS.map((p) => p.stub).sort());
  const pairBy = (stub) => PAIRS.find((p) => p.stub === stub);
  const blob = (p, c) => PINNED[p.stub].values[c];
  const stubOpening = (p) => p.stubOpen ?? PINNED[p.stub].values.opening_odds ?? null;
  const stubRow = (p) => ({ id: p.stub, sport: 'MLS', league: null, date: p.sd, home: p.sh, away: p.sa, created_at: '2026-06-30 17:13:26', opening_odds: stubOpening(p), closing_odds: blob(p, 'closing_odds') });
  const twinRow = (p) => ({ id: p.twin, sport: 'MLS', league: 'MLS', date: p.td, home: p.th, away: p.ta, home_score: p.scored ? 2 : null, away_score: p.scored ? 1 : null, venue: 'Some Park', streams: 'Apple TV', created_at: `${p.td} 10:00:15`, espn_event_id: p.espn, start_time: p.st, finalized_at: p.scored ? '2026-08-02 04:40:03' : null, bsd_event_id: '5177', opening_odds: p.twinOpen ?? null });
  const histRow = (p) => ({ id: p.hist, game_id: p.stub, sport: 'MLS', date: p.sd, home_team: p.sh, away_team: p.sa, commence_time: `${p.st.slice(0, 16)}:00Z`, home_ml: 2.1, away_ml: 3.1, draw_ml: 3.6, over_under: null, over_price: null, under_price: null, bookmaker: p.hb, snapshot_time: p.hs, snapshot_type: 'close', created_at: '2026-08-01 11:18:52' });
  const sameDayStub = { id: '2026-08-01-mls-dc-nsh', sport: 'MLS', league: null, date: '2026-08-01', home: 'D.C. United', away: 'Nashville SC', created_at: '2026-07-06 13:49:51', opening_odds: PAIRS[1].twinOpen, closing_odds: '{"source":"betmgm","captured_at":"2026-08-01T23:54:00Z","moneyline":{"home":200,"away":120,"draw":240}}' };
  const miaStub = { id: '2026-07-31-mls-mia-clb', sport: 'MLS', league: null, date: '2026-07-31', home: 'Inter Miami CF', away: 'Columbus Crew', created_at: '2026-06-30 17:13:26' };
  const miaTwin = { id: 'FIFA World Cup 2026_2026-08-01_miami_columbus', sport: 'MLS', league: 'MLS', date: '2026-08-01', home: 'Miami', away: 'Columbus', home_score: 2, away_score: 2, venue: 'Nu Stadium', created_at: '2026-08-01 10:00:14', espn_event_id: '761701', start_time: '2026-08-02T00:10Z', finalized_at: '2026-08-02 02:15:03' };
  const MLS_ROWS = PAIRS.length * 2 + 1 + 2 + 60; // eight stubs, eight twins, the same-day stub, the Miami pair, sixty noise rows
  // a real SQLite behind a stub of the relay's /d1/execute (same table check, same bind, same meta.changes); `o` switches failures on
  const mkWorld = async (o = {}) => {
    const db = new DatabaseSync(':memory:');
    for (const t of ['regular_season_games', 'postseason_games']) db.exec(`CREATE TABLE ${t} (${COLS.map((c) => (c === 'id' ? 'id TEXT PRIMARY KEY' : c)).join(', ')})`);
    for (const t of ['briefs', 'game_thread_notes']) db.exec(`CREATE TABLE ${t} (game_id TEXT)`);
    db.exec(`CREATE TABLE odds_history (${HCOLS.map((c) => (c === 'id' ? 'id TEXT PRIMARY KEY' : c)).join(', ')})`);
    db.exec('CREATE TABLE change_log (id INTEGER PRIMARY KEY, game_id TEXT, source TEXT, field TEXT, old_value TEXT, new_value TEXT, ts TEXT, consumed INTEGER)');
    const insInto = (t, row) => { const cols = Object.keys(row); db.prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => row[c])); };
    const ins = (row) => insInto('regular_season_games', row);
    for (const p of PAIRS) { ins(stubRow(p)); ins(twinRow(p)); insInto('odds_history', histRow(p)); }
    ins(sameDayStub); ins(miaStub); ins(miaTwin);
    for (let i = 0; i < 60; i++) ins({ id: `noise-mls-${i}`, sport: 'MLS', league: 'MLS', date: `2026-05-${String(1 + (i % 28)).padStart(2, '0')}`, home: `Noise Home ${i}`, away: `Noise Away ${i}`, espn_event_id: `9${i}`, start_time: `2026-05-${String(1 + (i % 28)).padStart(2, '0')}T23:00Z`, created_at: '2026-05-01 10:00:00' });
    for (let i = 0; i < 20; i++) ins({ id: `noise-nba-${i}`, sport: 'NBA', league: 'NBA', date: '2026-05-02', home: `Hawks${i}`, away: `Celtics${i}`, espn_event_id: `8${i}`, created_at: '2026-05-01 10:00:00' });
    db.prepare('INSERT INTO change_log (game_id, source, field, old_value, new_value, ts, consumed) VALUES (?,?,?,?,?,?,0)').run(PAIRS[0].stub, 'odds_backfill', 'closing_odds', null, blob(PAIRS[0], 'closing_odds'), '2026-08-01T11:18:52Z');
    const w = { db, sent: [], failDelete: o.failDelete ?? 0, failFillWhen: o.failFillWhen ?? null, badMeta: o.badMeta === true, deletesSeen: 0 };
    const server = http.createServer((req, res) => {
      let b = '';
      req.on('data', (d) => { b += d; });
      req.on('end', () => {
        const j = b === '' ? {} : JSON.parse(b);
        w.sent.push({ secret: req.headers['x-field-relay'], sql: j.sql, params: j.params, url: req.url, method: req.method });
        const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
        if (req.url !== '/d1/execute' || req.method !== 'POST') return send(404, { ok: false });
        if (req.headers['x-field-relay'] !== SECRET) return send(401, { ok: false });
        const tableName = j.sql.match(/(?:INTO|FROM|UPDATE|TABLE(?:\s+IF\s+NOT\s+EXISTS)?)\s+(\w+)/i)?.[1];
        if (tableName && !ALLOWED.includes(tableName)) return send(403, { ok: false, error: 'table not allowed' });
        if (/^DELETE/.test(j.sql) && w.failDelete > 0 && ++w.deletesSeen === w.failDelete) return send(500, { ok: false, error: 'injected' });
        if (/^UPDATE/.test(j.sql) && w.failFillWhen !== null && w.failFillWhen(j)) return send(500, { ok: false, error: 'injected' });
        try {
          const st = db.prepare(j.sql);
          const params = j.params ?? [];
          if (/^SELECT/i.test(j.sql.trim())) return send(200, { success: true, results: st.all(...params).map((r) => ({ ...r })), meta: {} });
          const r = st.run(...params);
          return send(200, { success: true, results: [], meta: w.badMeta ? {} : { changes: Number(r.changes) } });
        } catch (e) { return send(500, { ok: false, error: e.message }); }
      });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    w.relay = `http://127.0.0.1:${server.address().port}`;
    w.deps = liveDepsHistory(w.relay, SECRET);
    w.close = () => new Promise((r) => server.close(r));
    w.writes = () => w.sent.filter((q) => !/^SELECT/i.test(q.sql.trim()));
    w.dump = () => JSON.stringify(ALLOWED.map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map((r) => ({ ...r }))));
    w.row = (id) => { const r = db.prepare('SELECT * FROM regular_season_games WHERE id = ?').get(id); return r === undefined ? undefined : { ...r }; };
    w.set = (id, cols) => { const k = Object.keys(cols); db.prepare(`UPDATE regular_season_games SET ${k.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...k.map((c) => cols[c]), id); };
    w.hist = (stub) => db.prepare('SELECT * FROM odds_history WHERE game_id = ? ORDER BY id').all(stub).map((r) => ({ ...r }));
    w.histAll = () => JSON.stringify(db.prepare('SELECT * FROM odds_history ORDER BY id').all().map((r) => ({ ...r })));
    w.mlsCount = () => Number(db.prepare("SELECT COUNT(*) AS n FROM regular_season_games WHERE sport = 'MLS'").get().n);
    w.count = (t) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n);
    return w;
  };

  // ---- the record is what the REAL planner says about the pristine world (the odds_history rows still count there, so the eight are HOLD): the plan rows have the planner's own shape
  const pristine = await mkWorld();
  const plan0 = await val(() => liveDeps(pristine.relay, SECRET).livePlan());
  const aside0 = await val(() => pristine.deps.livePlan());
  const record = { ts: 'x', sport: SPORT_LABEL, wrote_nothing: true, rows: plan0.rows ?? [] };
  await pristine.close();
  const eightOf = (rows) => rows.filter((r) => PAIRS.some((p) => p.stub === r.stub));
  eq('the real planner, on the fixture, holds all eight for their odds_history row and nothing else', eightOf(record.rows).map((r) => [r.action, r.reason, r.relation, r.refs.briefs, r.refs.odds_history, r.refs.game_thread_notes]).every((x) => JSON.stringify(x) === JSON.stringify(['HOLD', RECORDED_REASON, RELATION, 0, 1, 0])), true);
  eq('...and says DELETE for the unapproved Miami stub', record.rows.filter((r) => r.action === 'DELETE').map((r) => r.stub), [miaStub.id]);
  const fillsAside = Object.fromEntries(eightOf(aside0.rows ?? []).map((r) => [r.stub, [r.action, r.fill]]));
  const BOTH = ['closing_odds', 'opening_odds'];
  eq('with the odds_history references set aside the real planner says FILL-THEN-DELETE, six stubs filling both columns and two filling the closing only', Object.fromEntries(PAIRS.map((p) => [p.stub, fillsAside[p.stub]])), Object.fromEntries(PAIRS.map((p) => [p.stub, ['FILL-THEN-DELETE', p.snap.opening_odds === undefined || p.stubOpen !== undefined ? ['closing_odds'] : BOTH]])));
  eq('...each of the eight with exactly one stub on its twin', eightOf(aside0.rows ?? []).map((r) => r.stubs_on_this_twin), PAIRS.map(() => 1));
  eq('...and the unapproved Miami stub is still DELETE', (aside0.rows ?? []).filter((r) => r.action === 'DELETE').map((r) => r.stub), [miaStub.id]);

  // ---- approvedRows
  const ORDER = valSync(() => approvedRows(record).map((r) => r.stub));
  eq('approvedRows: the eight, in plan order', ORDER, eightOf(record.rows).map((r) => r.stub));
  const row0 = eightOf(record.rows)[0];
  eq('approvedRows: a postseason row of a pinned stub is not one of the eight', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...row0, table: 'postseason_games' }] }).length), EXPECT);
  eq('approvedRows: a row of an unpinned stub is not one of the eight', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...row0, stub: 'x-extra', twin: 'x-extra-twin' }] }).length), EXPECT);
  eq('approvedRows: the Miami DELETE row is not one of the eight', valSync(() => approvedRows(record).some((r) => r.stub === miaStub.id)), false);
  eq('approvedRows: a stub that is an Object.prototype key is not pinned', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...row0, stub: 'constructor' }] }).length), EXPECT);
  eq('approvedRows: 7 rows is not 8', await threw(() => approvedRows({ ...record, rows: record.rows.filter((r) => r.stub !== PAIRS[0].stub) })), `the approved record holds ${EXPECT - 1} rows of the pinned stubs, ${EXPECT} expected`);
  eq('approvedRows: 9 rows is not 8', await threw(() => approvedRows({ ...record, rows: [...record.rows, { ...row0 }] })), `the approved record holds ${EXPECT + 1} rows of the pinned stubs, ${EXPECT} expected`);
  eq('approvedRows: a record that is not a plan is refused', await threw(() => approvedRows({ ...record, wrote_nothing: false })), 'the approved record does not say wrote_nothing: true, so it is not a plan');
  eq('approvedRows: another sport is refused', await threw(() => approvedRows({ ...record, sport: 'NBA' })), 'the approved record is for "NBA", not MLS');
  eq('approvedRows: no rows at all is refused', await threw(() => approvedRows({ wrote_nothing: true, sport: SPORT_LABEL })), 'the approved record has no rows');
  eq('approvedRows: null is refused', await threw(() => approvedRows(null)), 'the approved record has no rows');
  const withRow = (stub, patch) => ({ ...record, rows: record.rows.map((r) => (r.stub === stub ? { ...r, ...patch } : r)) });
  eq('approvedRows: a repeated stub id is refused', await threw(() => approvedRows(withRow(PAIRS[1].stub, { stub: PAIRS[0].stub }))), 'the approved stub ids are not distinct');
  eq('approvedRows: two stubs on one twin are refused', await threw(() => approvedRows(withRow(PAIRS[1].stub, { twin: PAIRS[0].twin }))), 'two approved stubs share one twin, which this step does not resolve');
  eq('approvedRows: a twin in another table is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { twin_table: 'postseason_games' })))).includes('the approved twin is in postseason_games'), true);
  eq('approvedRows: a twin that is not the pinned twin is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { twin: 'FIFA World Cup 2026_other' })))).includes(`the pinned twin is ${PAIRS[0].twin}`), true);
  eq('approvedRows: a row recorded as DELETE is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { action: 'DELETE' })))).includes('the approved record says DELETE'), true);
  eq('approvedRows: a HOLD for another reason is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { reason: 'pointed at by briefs 1' })))).includes('the approved record says HOLD (pointed at by briefs 1)'), true);
  eq('approvedRows: another relation is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { relation: 'after-utc' })))).includes('the approved relation is after-utc'), true);
  const refsOf = (patch) => ({ ...row0.refs, ...patch });
  eq('approvedRows: references that are not briefs 0, game_thread_notes 0, odds_history 1 are refused, each on its own', [{ briefs: 1 }, { game_thread_notes: 1 }, { odds_history: 2 }, { odds_history: 0 }].map((patch) => valSync(() => approvedRows(withRow(row0.stub, { refs: refsOf(patch) })))), [{ briefs: 1 }, { game_thread_notes: 1 }, { odds_history: 2 }, { odds_history: 0 }].map(() => 'THREW ' + `${row0.stub}: the approved record does not say briefs 0, game_thread_notes 0 and odds_history 1`));
  eq('approvedRows: a row with no refs is refused', (await said(() => approvedRows(withRow(row0.stub, { refs: null })))).includes('does not say briefs 0'), true);
  const real = JSON.parse(fs.readFileSync(APPROVED_RECORD, 'utf8'));
  eq('the committed approved record gives exactly the eight pinned stubs, each with its pinned twin', valSync(() => approvedRows(real).map((r) => [r.stub, r.twin]).sort()), Object.keys(PINNED).sort().map((s) => [s, PINNED[s].twin]));

  // ---- the pins
  eq('the pins are exactly the eight stubs, each with a twin, a history row and values', [Object.keys(PINNED).sort(), Object.values(PINNED).every((x) => Object.keys(x).sort().join() === 'history,twin,values')], [PAIRS.map((p) => p.stub).sort(), true]);
  eq('each pin names the twin and the history row the production archive holds', PAIRS.map((p) => [PINNED[p.stub].twin === p.twin, PINNED[p.stub].history.id === p.hist, PINNED[p.stub].history.snapshot_time === p.hs]).every((x) => x.every((y) => y === true)), true);
  eq('six stubs fill both columns and two (dc-nsh, cin-dc) fill the closing only', PAIRS.map((p) => fillOf(p.stub).join('+')), PAIRS.map((p) => (p.stubOpen === undefined ? 'closing_odds+opening_odds' : 'closing_odds')));
  const shapeOf = (raw) => { const o = JSON.parse(raw); return [o.source, o.captured_at, o.moneyline.home, o.moneyline.away, o.moneyline.draw ?? null, o.total === undefined ? null : o.total.over, o.total === undefined ? null : o.total.under]; };
  eq('every pinned blob says what the production archive said: source, captured_at, home, away, draw, total over and under (typed independently)', PAIRS.map((p) => Object.keys(p.snap).sort().map((c) => JSON.stringify(shapeOf(blob(p, c))) === JSON.stringify(p.snap[c]))).flat().every((x) => x === true), true);
  eq('...fourteen blobs in all', PAIRS.reduce((k, p) => k + Object.keys(p.snap).length, 0), 14);
  eq('every pinned blob has the length D1 reported for it', PAIRS.map((p) => [blob(p, 'closing_odds').length, PINNED[p.stub].values.opening_odds === undefined ? null : PINNED[p.stub].values.opening_odds.length]), PAIRS.map((p) => p.len));
  eq('each stub\'s history row is the same snapshot as its closing_odds', PAIRS.map((p) => shapeOf(blob(p, 'closing_odds'))[1] === p.hs && shapeOf(blob(p, 'closing_odds'))[0] === p.hb), PAIRS.map(() => true));
  eq('only cin-clb holds one blob for both columns', PAIRS.filter((p) => PINNED[p.stub].values.opening_odds === PINNED[p.stub].values.closing_odds).map((p) => p.stub), ['2026-10-17-mls-cin-clb']);
  eq('the two stubs that fill the closing only hold an opening of their own that differs from their twin\'s', PAIRS.filter((p) => p.stubOpen !== undefined).map((p) => [p.stubOpen !== p.twinOpen, p.stubOpen.length === p.twinOpen.length]), [[true, true], [true, true]]);
  eq('hoursBefore: the closing and the opening of col-atx against the twin\'s kickoff', [hoursBefore(shapeOf(blob(PAIRS[0], 'closing_odds'))[1], PAIRS[0].st), hoursBefore(shapeOf(blob(PAIRS[0], 'opening_odds'))[1], PAIRS[0].st)], [25.6, 39.5]);
  eq('hoursBefore: every closing is 21.1 to 26.8 hours before its twin\'s kickoff, none under 21', (() => { const h = PAIRS.map((p) => hoursBefore(shapeOf(blob(p, 'closing_odds'))[1], p.st)); return [Math.min(...h), Math.max(...h)]; })(), [21.1, 26.8]);
  eq('hoursBefore: a capture after kickoff is negative', hoursBefore('2026-08-02T02:00:00Z', '2026-08-02T01:30Z'), -0.5);

  // ---- snapshots (every call goes through valSync so a broken copy fails an assertion rather than crashing the test)
  const good = blob(PAIRS[0], 'opening_odds');
  const sp = (x) => valSync(() => snapshotOf(x).problems);
  const mp = (raw, pinned) => valSync(() => matchesPin(raw, pinned));
  eq('snapshotOf: a real blob has no problem', sp(good), []);
  eq('snapshotOf: null, an empty string and a number are not snapshots', [null, '', 5].map((x) => sp(x)[0]), ['is not a non-empty string', 'is not a non-empty string', 'is not a non-empty string']);
  eq('snapshotOf: text that is not JSON', sp('{not json'), ['is not JSON']);
  eq('snapshotOf: an array, a bare number and null are not objects', [sp('[1]'), sp('7'), sp('null')], [['is not a JSON object'], ['is not a JSON object'], ['is not a JSON object']]);
  eq('snapshotOf: no captured_at, an unreadable one and a number', [sp('{"moneyline":{"home":1,"away":2}}'), sp('{"captured_at":"soon","moneyline":{"home":1,"away":2}}'), sp('{"captured_at":5,"moneyline":{"home":1,"away":2}}')], [['has no readable captured_at'], ['has no readable captured_at'], ['has no readable captured_at']]);
  eq('snapshotOf: no moneyline, a null one, an array and a number', [sp('{"captured_at":"2026-07-31T10:00:24.179Z"}'), sp('{"captured_at":"2026-07-31T10:00:24.179Z","moneyline":null}'), sp('{"captured_at":"2026-07-31T10:00:24.179Z","moneyline":[1]}'), sp('{"captured_at":"2026-07-31T10:00:24.179Z","moneyline":5}')], [['has no moneyline object'], ['has no moneyline object'], ['has no moneyline object'], ['has no moneyline object']]);
  eq('matchesPin: each pinned blob matches itself and no other of its stub or of any other', PAIRS.map((p) => Object.keys(p.snap).map((c) => mp(blob(p, c), blob(p, c)))).flat().every((x) => x === true), true);
  eq('matchesPin: another stub\'s blob does not', mp(blob(PAIRS[2], 'opening_odds'), blob(PAIRS[0], 'opening_odds')), false);
  eq('matchesPin: one byte different does not', [mp(good.replace('10:00:24.179Z', '10:00:24.180Z'), good), mp(good.replace('-140', '-141'), good), mp(`${good} `, good), mp(good.replace('"source":"draftkings",', ''), good)], [false, false, false, false]);
  eq('matchesPin: a value that is not a string does not match, and does not throw', [mp(null, good), mp(undefined, good), mp(5, good)], [false, false, false]);

  // ---- the statements, built and run for real
  const f1 = valSync(() => fillStatement('closing_odds', PAIRS[0].twin, blob(PAIRS[0], 'closing_odds')));
  eq('fillStatement: the fixed text for the column, the value first and the twin second', [f1.sql, f1.params], [FILL_SQL.closing_odds, [blob(PAIRS[0], 'closing_odds'), PAIRS[0].twin]]);
  eq('fillStatement: the opening fill is its own text', valSync(() => fillStatement('opening_odds', PAIRS[0].twin, good).sql), FILL_SQL.opening_odds);
  eq('fillStatement: a column that is not a fill column is refused', await threw(() => fillStatement('venue', PAIRS[0].twin, good)), 'refusing to build a fill for the column "venue"');
  eq('fillStatement: a value that is not a snapshot is refused', (await said(() => fillStatement('closing_odds', PAIRS[0].twin, '{}'))).startsWith('refusing to build a fill from a value that is not a snapshot'), true);
  eq('fillStatement: a twin id that is not plain is refused', await threw(() => fillStatement('closing_odds', "x'; DROP", good)), 'refusing to build a fill for a twin id that is not a plain id');
  const d1 = valSync(() => deleteStatement(PAIRS[0].stub, PAIRS[0].twin, BOTH));
  eq('deleteStatement: the text for the column set, the stub first and the twin second', [d1.sql, d1.params], [deleteSql(BOTH), [PAIRS[0].stub, PAIRS[0].twin]]);
  eq('deleteStatement: a stub id or a twin id that is not plain is refused', [await threw(() => deleteStatement("x'", PAIRS[0].twin, BOTH)), await threw(() => deleteStatement(PAIRS[0].stub, 'a;b', BOTH))], ['refusing to build a DELETE with an id that is not a plain id', 'refusing to build a DELETE with an id that is not a plain id']);
  eq('deleteSql: columns that are not sorted, not distinct, not fill columns or not a list are refused', [BOTH.slice().reverse(), ['closing_odds', 'closing_odds'], ['venue'], 'closing_odds'].map((c) => valSync(() => deleteSql(c))), [BOTH.slice().reverse(), ['closing_odds', 'closing_odds'], ['venue'], 'closing_odds'].map((c) => `THREW refusing to build a DELETE for columns ${JSON.stringify(c)}`));
  eq('deleteSql: no columns is a DELETE that names none; one column names that one; two name both', [valSync(() => deleteSql([])).includes('closing_odds'), valSync(() => deleteSql(['closing_odds'])).includes('opening_odds'), valSync(() => deleteSql(BOTH)).includes('t.opening_odds = regular_season_games.opening_odds')], [false, false, true]);
  eq('the DELETE names the sport, the missing ESPN id, a filled column that is not empty, a twin holding the same string and each blocking table', [deleteSql(BOTH).includes("sport = 'MLS'"), deleteSql(BOTH).includes("(espn_event_id IS NULL OR espn_event_id = '')"), deleteSql(BOTH).includes("closing_odds <> ''") && deleteSql(BOTH).includes("opening_odds <> ''"), deleteSql(BOTH).includes('t.closing_odds = regular_season_games.closing_odds'), ['briefs', 'game_thread_notes'].every((t) => deleteSql(BOTH).includes(`NOT EXISTS (SELECT 1 FROM ${t} WHERE game_id = regular_season_games.id)`))], [true, true, true, true, true]);
  eq('the DELETE demands exactly one odds_history row and does not forbid it', [deleteSql(BOTH).includes('(SELECT COUNT(*) FROM odds_history WHERE game_id = regular_season_games.id) = 1'), deleteSql(BOTH).includes('NOT EXISTS (SELECT 1 FROM odds_history')], [true, false]);
  eq('each fill names the sport, its own empty column and an ESPN id that is present', FILL_COLUMNS.map((c) => [FILL_SQL[c].includes("sport = 'MLS'"), FILL_SQL[c].includes(`SET ${c} = ?`), FILL_SQL[c].includes(`(${c} IS NULL OR ${c} = '')`), FILL_SQL[c].includes("espn_event_id IS NOT NULL AND espn_event_id <> ''")]), [[true, true, true, true], [true, true, true, true]]);
  eq('the statements this script may send: the two fills and the two DELETEs the pins use', [[...FILL_TEXTS].sort(), [...DELETE_TEXTS].sort()], [[FILL_SQL.closing_odds, FILL_SQL.opening_odds].sort(), [deleteSql(BOTH), deleteSql(['closing_odds'])].sort()]);
  // the guards, by running them
  const g = await mkWorld();
  const P = PAIRS[0];
  const fillOnto = (c, id, value) => val(() => g.deps.fill(fillStatement(c, id, value)));
  const delOf = (stub, twin, cols) => val(() => g.deps.del(deleteStatement(stub, twin, cols)));
  const kept = (id) => g.row(id) !== undefined;
  eq('DELETE guard: a twin that holds neither blob takes nothing', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.stub, { closing_odds: null });
  eq('FILL guard: a stub (no ESPN id) is never filled', [await fillOnto('closing_odds', P.stub, blob(P, 'closing_odds')), g.row(P.stub).closing_odds], [0, null]);
  g.set(P.stub, { closing_odds: blob(P, 'closing_odds') });
  eq('FILL guard: a row of another sport is never filled', [await fillOnto('closing_odds', 'noise-nba-1', blob(P, 'closing_odds')), g.row('noise-nba-1').closing_odds ?? null], [0, null]);
  g.set(P.twin, { espn_event_id: '' });
  eq('FILL guard: an empty-string ESPN id is not an ESPN id', [await fillOnto('closing_odds', P.twin, blob(P, 'closing_odds')), g.row(P.twin).closing_odds ?? null], [0, null]);
  g.set(P.twin, { espn_event_id: null });
  eq('FILL guard: a row with no ESPN id is not filled', [await fillOnto('closing_odds', P.twin, blob(P, 'closing_odds')), g.row(P.twin).closing_odds ?? null], [0, null]);
  g.set(P.twin, { espn_event_id: P.espn, closing_odds: '{"already":"here"}' });
  eq('FILL guard: a twin that already holds a value is not overwritten', [await fillOnto('closing_odds', P.twin, blob(P, 'closing_odds')), g.row(P.twin).closing_odds], [0, '{"already":"here"}']);
  g.set(P.twin, { closing_odds: '' });
  eq('FILL guard: an empty-string twin is filled', [await fillOnto('closing_odds', P.twin, blob(P, 'closing_odds')), g.row(P.twin).closing_odds === blob(P, 'closing_odds')], [1, true]);
  eq('FILL: the closing is filled once and the same fill again changes nothing', await fillOnto('closing_odds', P.twin, blob(P, 'closing_odds')), 0);
  eq('FILL: the opening fill touches the opening only, once', [await fillOnto('opening_odds', P.twin, good), g.row(P.twin).opening_odds === good, g.row(P.twin).closing_odds === blob(P, 'closing_odds'), await fillOnto('opening_odds', P.twin, good)], [1, true, true, 0]);
  const insHist = (row) => { const k = Object.keys(row); g.db.prepare(`INSERT INTO odds_history (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((c) => row[c])); };
  g.db.prepare('INSERT INTO briefs (game_id) VALUES (?)').run(P.stub);
  eq('DELETE guard: a stub that a brief names is kept even when the twin holds its blobs', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.db.prepare('DELETE FROM briefs').run(); g.db.prepare('INSERT INTO game_thread_notes (game_id) VALUES (?)').run(P.stub);
  eq('DELETE guard: a stub that game_thread_notes names is kept', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.db.prepare('DELETE FROM game_thread_notes').run(); g.db.prepare('DELETE FROM odds_history WHERE game_id = ?').run(P.stub);
  eq('DELETE guard: a stub that no odds_history row names is kept (the audit said exactly one)', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  insHist(histRow(P)); insHist({ ...histRow(P), id: 'second-row' });
  eq('DELETE guard: a stub that TWO odds_history rows name is kept', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.db.prepare('DELETE FROM odds_history WHERE id = ?').run('second-row');
  eq('DELETE guard: a row that HAS an ESPN id is not a stub (the twin, named as the stub, with its own blobs as the twin)', [await delOf(P.twin, P.twin, BOTH), kept(P.twin)], [0, true]);
  g.set(P.stub, { espn_event_id: '555' });
  eq('DELETE guard: a stub that gained an ESPN id is kept', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.stub, { espn_event_id: null, closing_odds: null });
  eq('DELETE guard: a stub with no closing_odds is kept (a NULL is not a blob)', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.stub, { closing_odds: '' }); g.set(P.twin, { closing_odds: '' });
  eq('DELETE guard: a stub and a twin that both hold the empty string have nothing in common', [await delOf(P.stub, P.twin, ['closing_odds']), kept(P.stub)], [0, true]);
  g.set(P.stub, { closing_odds: blob(P, 'closing_odds') }); g.set(P.twin, { closing_odds: blob(P, 'closing_odds') });
  eq('DELETE guard: the twin of ANOTHER pair does not stand in for this one', [await delOf(P.stub, PAIRS[3].twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.stub, { sport: 'NBA' });
  eq('DELETE guard: a stub that is not MLS is kept', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.stub, { sport: 'MLS' }); g.set(P.twin, { sport: 'NBA' });
  eq('DELETE guard: a twin that is not MLS does not count', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.twin, { sport: 'MLS', espn_event_id: null });
  eq('DELETE guard: a twin with no ESPN id does not count', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.twin, { espn_event_id: '' });
  eq('DELETE guard: a twin with an empty-string ESPN id does not count', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.twin, { espn_event_id: P.espn, closing_odds: '{"other":1}' });
  eq('DELETE guard: a twin holding a DIFFERENT closing_odds takes nothing', [await delOf(P.stub, P.twin, BOTH), await delOf(P.stub, P.twin, ['closing_odds']), kept(P.stub)], [0, 0, true]);
  g.set(P.twin, { closing_odds: blob(P, 'closing_odds'), opening_odds: '{"other":1}' });
  eq('DELETE guard: a twin holding a different opening_odds takes nothing when the opening is part of the pair, and the closing-only DELETE does not look at it', [await delOf(P.stub, P.twin, BOTH), kept(P.stub)], [0, true]);
  g.set(P.twin, { opening_odds: good });
  const nBefore = g.mlsCount();
  g.set(P.stub, { espn_event_id: '' });
  eq('DELETE: a stub whose ESPN id is the empty string is still a stub: it goes while its twin holds both strings, once, nothing else goes and its history row stays', [await delOf(P.stub, P.twin, BOTH), g.row(P.stub), g.mlsCount(), g.hist(P.stub).length, await delOf(P.stub, P.twin, BOTH)], [1, undefined, nBefore - 1, 1, 0]);
  await g.close();
  const g2 = await mkWorld();
  const D = PAIRS[1];
  eq('FILL: dc-nsh\'s closing is filled while its twin keeps its own opening', [await val(() => g2.deps.fill(fillStatement('closing_odds', D.twin, blob(D, 'closing_odds')))), g2.row(D.twin).opening_odds === D.twinOpen], [1, true]);
  eq('DELETE guard: a DELETE that includes the opening is refused when the stub\'s opening is not the twin\'s', [await val(() => g2.deps.del(deleteStatement(D.stub, D.twin, BOTH))), g2.row(D.stub) !== undefined], [0, true]);
  eq('DELETE: the closing-only DELETE goes although the openings differ', [await val(() => g2.deps.del(deleteStatement(D.stub, D.twin, ['closing_odds']))), g2.row(D.stub)], [1, undefined]);
  await g2.close();

  // ---- the write layer: only these statements, by exact text, and an answer that must carry a change count
  const wl = await mkWorld();
  const sentBefore = () => wl.sent.length;
  const PW = (sql, params) => threw(() => write(wl.relay, SECRET, { sql, params }));
  eq('write: a DELETE that is not a guarded one is refused before it is sent', [await PW('DELETE FROM regular_season_games', []), sentBefore()], ['the only writes this script sends are the fill UPDATEs and the guarded DELETEs that fillStatement and deleteStatement build', 0]);
  eq('write: a fill text with something added is refused', [(await PW(`${FILL_SQL.closing_odds} OR 1=1`, [blob(P, 'closing_odds'), P.twin])) !== null, sentBefore()], [true, 0]);
  eq('write: a DELETE text with something added is refused', [(await PW(`${deleteSql(BOTH)} OR 1=1`, [P.stub, P.twin])) !== null, sentBefore()], [true, 0]);
  eq('write: a DELETE for a column set the pins do not use is refused', [(await PW(deleteSql(['opening_odds']), [P.stub, P.twin])) !== null, (await PW(deleteSql([]), [P.stub, P.twin])) !== null, sentBefore()], [true, true, 0]);
  eq('write: a fill with the wrong number of params is refused', [(await PW(FILL_SQL.closing_odds, [blob(P, 'closing_odds')])) !== null, sentBefore()], [true, 0]);
  eq('write: a fill or a DELETE with THREE params is refused', [(await PW(FILL_SQL.closing_odds, [blob(P, 'closing_odds'), P.twin, 'x'])) !== null, (await PW(deleteSql(BOTH), [P.stub, P.twin, 'x'])) !== null, sentBefore()], [true, true, 0]);
  eq('write: a fill whose value is not a snapshot is refused', [(await PW(FILL_SQL.closing_odds, ['{}', P.twin])) !== null, sentBefore()], [true, 0]);
  eq('write: a fill whose twin id is not plain is refused', [(await PW(FILL_SQL.closing_odds, [blob(P, 'closing_odds'), "a'b"])) !== null, sentBefore()], [true, 0]);
  eq('write: a DELETE with an id that is not plain is refused', [(await PW(deleteSql(BOTH), ["a'b", P.twin])) !== null, (await PW(deleteSql(BOTH), [P.stub, 'a;b'])) !== null, sentBefore()], [true, true, 0]);
  eq('write: a DELETE with params that are not strings is refused', [(await PW(deleteSql(BOTH), [1, 2])) !== null, sentBefore()], [true, 0]);
  eq('write: a statement that is not a string is refused', [(await PW(undefined, [P.stub, P.twin])) !== null, sentBefore()], [true, 0]);
  eq('write: the wrong secret is answered 401 and thrown, nothing changes', [await threw(() => write(wl.relay, 'wrong', { sql: FILL_SQL.closing_odds, params: [blob(P, 'closing_odds'), P.twin] })), wl.row(P.twin).closing_odds ?? null], ['d1 HTTP 401', null]);
  eq('write: a good fill sends the secret in X-FIELD-Relay, POSTs /d1/execute and answers the integer 1', [await val(() => write(wl.relay, SECRET, { sql: FILL_SQL.closing_odds, params: [blob(P, 'closing_odds'), P.twin] })), wl.sent.at(-1).secret, wl.sent.at(-1).method, wl.sent.at(-1).url], [1, SECRET, 'POST', '/d1/execute']);
  const bad = await mkWorld({ badMeta: true });
  eq('write: an answer with no integer change count is refused, not read as zero', await threw(() => write(bad.relay, SECRET, { sql: FILL_SQL.closing_odds, params: [blob(P, 'closing_odds'), P.twin] })), 'the write did not answer an integer change count');
  await bad.close(); await wl.close();
  eq('liveDepsHistory: the earlier tiers\' reads, the history read, this tier\'s evidence and its two writes', ['existing', 'rowsOf', 'refCounts', 'sportCount', 'livePlan', 'historyRows', 'evidence', 'fill', 'del'].every((k) => typeof liveDepsHistory('http://x', 's')[k] === 'function'), true);

  // ---- pairState, planProblems and historyProblems, branch by branch
  const aFor = (stub) => approvedRows(record).find((r) => r.stub === stub);
  const A = aFor(PAIRS[0].stub);
  const AD = aFor(PAIRS[1].stub);
  const stub0 = { ...stubRow(PAIRS[0]), espn_event_id: null };
  const twin0 = twinRow(PAIRS[0]);
  const stubD = { ...stubRow(PAIRS[1]), espn_event_id: null };
  const twinD = twinRow(PAIRS[1]);
  const has2 = { closing_odds: blob(PAIRS[0], 'closing_odds'), opening_odds: blob(PAIRS[0], 'opening_odds') };
  eq('pairState: a stub holding both pins and a twin holding neither is FILL, both columns needed', valSync(() => pairState(A, stub0, twin0)), { state: 'FILL', needs: BOTH, problems: [] });
  eq('pairState: an empty-string twin column is needed too', valSync(() => pairState(A, stub0, { ...twin0, closing_odds: '' }).needs), BOTH);
  eq('pairState: a twin that already holds the closing is FILL for the opening only', valSync(() => pairState(A, stub0, { ...twin0, closing_odds: has2.closing_odds })), { state: 'FILL', needs: ['opening_odds'], problems: [] });
  eq('pairState: a twin that already holds the opening is FILL for the closing only', valSync(() => pairState(A, stub0, { ...twin0, opening_odds: has2.opening_odds })), { state: 'FILL', needs: ['closing_odds'], problems: [] });
  eq('pairState: a twin holding both strings is FILLED, nothing needed', valSync(() => pairState(A, stub0, { ...twin0, ...has2 })), { state: 'FILLED', needs: [], problems: [] });
  eq('pairState: no stub and a twin holding both pins is DONE', valSync(() => pairState(A, undefined, { ...twin0, ...has2 })), { state: 'DONE', needs: [], problems: [] });
  eq('pairState: no stub and a twin holding only the closing is a loss, naming the opening', valSync(() => { const r = pairState(A, undefined, { ...twin0, closing_odds: has2.closing_odds }); return [r.state, r.problems.length, r.problems[0].includes('approved opening_odds;')]; }), [null, 1, true]);
  eq('pairState: no stub and an empty twin is a loss naming both columns', valSync(() => pairState(A, undefined, twin0).problems.map((x) => x.includes('approved closing_odds, opening_odds;'))), [true]);
  eq('pairState: no stub and a twin holding another stub\'s blobs is refused', valSync(() => pairState(A, undefined, { ...twin0, closing_odds: blob(PAIRS[2], 'closing_odds'), opening_odds: blob(PAIRS[2], 'opening_odds') }).state), null);
  eq('pairState: no twin is refused', valSync(() => pairState(A, stub0, undefined)), { state: null, needs: [], problems: [`${A.stub}: its twin ${A.twin} was not read back`] });
  eq('pairState: each of nine breaks gives its own problem', [
    pairState(A, stub0, { ...twin0, sport: 'NBA' }).problems.some((x) => x.includes('its twin is not MLS')),
    pairState(A, stub0, { ...twin0, espn_event_id: null }).problems.some((x) => x.includes('its twin has no ESPN event id')),
    pairState(A, { ...stub0, espn_event_id: '9' }, twin0).problems.some((x) => x.includes('so it is not a stub')),
    pairState(A, { ...stub0, sport: 'NBA' }, twin0).problems.some((x) => x.includes('the stub is not MLS')),
    pairState(A, { ...stub0, closing_odds: null }, twin0).problems.some((x) => x.includes("the stub's closing_odds is not a non-empty string")),
    pairState(A, stub0, { ...twin0, start_time: null }).problems.some((x) => x.includes("the closing_odds was not captured before the twin's kickoff")),
    pairState(A, stub0, { ...twin0, home: twin0.away, away: twin0.home }).problems.some((x) => x.includes('the same way round')),
    pairState(A, { ...stub0, closing_odds: stub0.closing_odds.replace('23:55:14Z', '23:55:15Z') }, twin0).problems.some((x) => x.includes("the stub's closing_odds is not the approved one")),
    pairState(A, stub0, { ...twin0, closing_odds: '{"captured_at":"2026-08-01T10:00:00Z","moneyline":{"home":1,"away":2}}' }).problems.some((x) => x.includes('its twin already holds a different closing_odds')),
  ], [true, true, true, true, true, true, true, true, true]);
  eq('pairState: only the home club different, and only the away club different, are each the wrong way round', [pairState(A, stub0, { ...twin0, home: 'Houston' }).problems.some((x) => x.includes('the same way round')), pairState(A, stub0, { ...twin0, away: 'Houston' }).problems.some((x) => x.includes('the same way round'))], [true, true]);
  eq('pairState: a closing captured exactly AT kickoff is not before it', valSync(() => pairState(A, stub0, { ...twin0, start_time: PAIRS[0].hs }).problems.some((x) => x.includes('not captured before'))), true);
  eq('pairState: kickoff is checked per column: an opening before kickoff and a closing after it name the closing only', valSync(() => pairState(A, stub0, { ...twin0, start_time: '2026-07-31T20:00Z' }).problems.map((x) => [x.includes('the closing_odds was not captured before'), x.includes('the opening_odds was not captured before')])), [[true, false]]);
  eq('pairState: an unapproved blob is named with both captured_at values', valSync(() => pairState(A, { ...stub0, opening_odds: stub0.opening_odds.replace('10:00:24.179Z', '10:00:25.000Z') }, twin0).problems.some((x) => x.includes('10:00:25.000Z') && x.includes('approved 2026-07-31T10:00:24.179Z'))), true);
  eq('pairState: a twin holding {} in a pinned column is not overwritten', valSync(() => pairState(A, stub0, { ...twin0, opening_odds: '{}' }).problems.length), 1);
  eq('pairState: dc-nsh: a twin with an opening of its own that differs from the stub\'s is no problem, only the closing is needed', valSync(() => pairState(AD, stubD, twinD)), { state: 'FILL', needs: ['closing_odds'], problems: [] });
  eq('pairState: dc-nsh: the stub\'s own opening is not checked here (the planner covers the columns that are not filled)', valSync(() => pairState(AD, { ...stubD, opening_odds: null }, twinD).problems), []);
  const row = (stub, o) => ({ table: TABLE, stub, twin: A.twin, twin_table: TABLE, stub_date: A.stub_date, twin_date: A.twin_date, relation: RELATION, action: 'FILL-THEN-DELETE', fill: BOTH, reason: 'r', stubs_on_this_twin: 1, ...o });
  const st = (state, needs) => [{ a: A, state, needs }];
  eq('planProblems: a matching FILL row has no problem; a matching DELETE row has none for FILLED; the opening alone has none for a half-filled twin', [planProblems(st('FILL', BOTH), { rows: [row(A.stub, {})] }), planProblems(st('FILLED', []), { rows: [row(A.stub, { action: 'DELETE', fill: undefined })] }), planProblems(st('FILL', ['opening_odds']), { rows: [row(A.stub, { fill: ['opening_odds'] })] })], [[], [], []]);
  eq('planProblems: DONE pairs are not looked up', planProblems(st('DONE', []), { rows: [] }), []);
  eq('planProblems: a stub missing from the live plan', planProblems(st('FILL', BOTH), { rows: [] }), [`${A.stub}: it is not in the live plan`]);
  eq('planProblems: a FILL pair the plan now calls HOLD', planProblems(st('FILL', BOTH), { rows: [row(A.stub, { action: 'HOLD', reason: 'pointed at' })] }).some((x) => x.includes('says HOLD (pointed at), not FILL-THEN-DELETE')), true);
  eq('planProblems: a FILLED pair the plan still calls FILL-THEN-DELETE', planProblems(st('FILLED', []), { rows: [row(A.stub, {})] }).some((x) => x.includes('not DELETE')), true);
  eq('planProblems: a fill of more, or of less, than the columns still empty', [planProblems(st('FILL', ['opening_odds']), { rows: [row(A.stub, {})] }).some((x) => x.includes('would fill')), planProblems(st('FILL', BOTH), { rows: [row(A.stub, { fill: ['closing_odds'] })] }).some((x) => x.includes('would fill')), planProblems(st('FILL', BOTH), { rows: [row(A.stub, { fill: [...BOTH, 'venue'] })] }).some((x) => x.includes('would fill'))], [true, true, true]);
  eq('planProblems: relation, twin and dates that moved, each its own problem', [planProblems(st('FILL', BOTH), { rows: [row(A.stub, { relation: 'after-utc' })] }).some((x) => x.includes('relation is after-utc')), planProblems(st('FILL', BOTH), { rows: [row(A.stub, { twin: 'other' })] }).some((x) => x.includes('the live twin is')), planProblems(st('FILL', BOTH), { rows: [row(A.stub, { twin_table: 'postseason_games' })] }).some((x) => x.includes('the live twin is')), planProblems(st('FILL', BOTH), { rows: [row(A.stub, { stub_date: '2026-07-30' })] }).some((x) => x.includes('the dates moved')), planProblems(st('FILL', BOTH), { rows: [row(A.stub, { twin_date: '2026-08-02' })] }).some((x) => x.includes('the dates moved'))], [true, true, true, true, true]);
  eq('planProblems: a second stub on the twin, and a count that is missing, are problems', [planProblems(st('FILL', BOTH), { rows: [row(A.stub, { stubs_on_this_twin: 2 })] }), planProblems(st('FILL', BOTH), { rows: [row(A.stub, { stubs_on_this_twin: undefined })] }).length], [[`${A.stub}: 2 stubs now point at its twin, not 1`], 1]);
  eq('planProblems: a row of another table is not this stub', planProblems(st('FILL', BOTH), { rows: [row(A.stub, { table: 'postseason_games' })] }), [`${A.stub}: it is not in the live plan`]);
  const hrow = (p, o) => ({ ...histRow(p), ...o });
  const ap = [A];
  eq('historyProblems: the audited row has no problem', historyProblems(ap, [hrow(PAIRS[0], {})]), []);
  eq('historyProblems: two rows', historyProblems(ap, [hrow(PAIRS[0], {}), hrow(PAIRS[0], { id: 'second' })]), [`${A.stub}: 2 odds_history rows name it, exactly 1 expected`]);
  eq('historyProblems: no row', historyProblems(ap, []), [`${A.stub}: 0 odds_history rows name it, exactly 1 expected`]);
  eq('historyProblems: another row id, another snapshot_time, another sport, another type, each its own problem', [historyProblems(ap, [hrow(PAIRS[0], { id: 'other' })]).length, historyProblems(ap, [hrow(PAIRS[0], { snapshot_time: '2026-07-31T23:55:15Z' })]).length, historyProblems(ap, [hrow(PAIRS[0], { sport: 'NBA' })]).length, historyProblems(ap, [hrow(PAIRS[0], { snapshot_type: 'open' })]).length], [1, 1, 1, 1]);
  eq('historyProblems: a row that names another stub is not this stub\'s', historyProblems(ap, [hrow(PAIRS[1], {})]), [`${A.stub}: 0 odds_history rows name it, exactly 1 expected`]);

  // ---- the whole run, on the real SQLite
  const kind = (q) => (FILL_TEXTS.has(q.sql) ? `FILL ${/SET (\w+) =/.exec(q.sql)[1]}` : DELETE_TEXTS.has(q.sql) ? 'DELETE' : 'OTHER');
  const idx = (q) => PAIRS.findIndex((p) => p.twin === q.params[1]);
  const dump0 = async () => { const w = await mkWorld(); const d = w.dump(); await w.close(); return d; };
  const pristineDump = await dump0();
  eq('the fixture dump is deterministic (so "unchanged" below means something)', await dump0(), pristineDump);
  // confirm: refused before ANY request, so not even a read
  for (const [name, c] of [['no count', undefined], ['a wrong count', '7'], ['the previous tier\'s count', '4'], ['the 29', '29'], ['a padded count', '8 ']]) {
    const w = await mkWorld();
    const r = await runSafe({ record, mode: 'apply', confirm: c, backupPath: bk('cf'), deps: w.deps });
    eq(`apply with ${name}: refused with no request at all`, [r.code, w.sent.length, r.lines.at(-1)], [1, 0, `REFUSED, nothing was written: --apply needs --confirm-count ${EXPECT}`]);
    await w.close();
  }
  // plan mode: validates, backs up, writes nothing
  const wp = await mkWorld();
  const rp = await runSafe({ record, mode: 'plan', confirm: undefined, backupPath: bk('plan'), deps: wp.deps });
  const bkp = fs.existsSync(bk('plan')) ? JSON.parse(fs.readFileSync(bk('plan'), 'utf8')) : null;
  eq('plan mode: code 0, no write sent, the archive byte for byte unchanged', [rp.code, wp.writes().length, wp.dump() === pristineDump, rp.artifact.applied], [0, 0, true, false]);
  eq('plan mode: the backup holds the 8 stubs, the 8 twins and the 8 history rows whole, the states and the pins', bkp === null ? null : [bkp.stubs.length, bkp.twins.length, bkp.odds_history.length, bkp.states.map((s) => s.state), bkp.stubs.every((x) => typeof x.closing_odds === 'string'), bkp.twins.every((x) => x.closing_odds === null), bkp.odds_history.map((h) => h.id).sort(), bkp.pinned[PAIRS[0].stub].values.closing_odds === blob(PAIRS[0], 'closing_odds')], [8, 8, 8, PAIRS.map(() => 'FILL'), true, true, PAIRS.map((p) => p.hist).sort(), true]);
  eq('plan mode: says what it read and that nothing was written', [rp.lines.some((l) => /live state: 8 to fill and delete, 0 filled and waiting to delete, 0 done/.test(l)), rp.lines.some((l) => /evidence re-read live: 8 of 8 stubs have no second ESPN-id row/.test(l)), rp.lines.some((l) => /briefs 0, odds_history 8, game_thread_notes 0, change_log \d+/.test(l)), rp.lines.at(-1)], [true, true, true, 'plan only: 8 pairs validated against the live archive; nothing was written']);
  eq('plan mode: each pair is listed with its blobs and how long before kickoff they were captured', PAIRS.every((p) => rp.lines.some((l) => l.includes(`FILL  ${p.stub} -> ${p.twin}`) && fillOf(p.stub).every((c) => l.includes(`${c} captured_at ${p.snap[c][1]} (${hoursBefore(p.snap[c][1], p.st)} h before kickoff)`)))), true);
  eq('plan mode: the artifact carries the hours for each of the 14 blobs', [rp.artifact.hours.length, rp.artifact.hours.filter((h) => h.column === 'closing_odds').map((h) => h.hours_before_kickoff).sort((a, b) => a - b)], [14, [21.1, 23.6, 23.6, 24.6, 24.6, 25.6, 26.6, 26.8]]);
  await wp.close();
  // apply, the happy path
  const w1 = await mkWorld();
  const before = Object.fromEntries([...PAIRS.map((p) => p.twin), sameDayStub.id, miaStub.id, miaTwin.id, 'noise-mls-3', 'noise-nba-3'].map((id) => [id, w1.row(id)]));
  const countBefore = w1.mlsCount();
  const histBefore = w1.histAll();
  const r1 = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('ok'), deps: w1.deps });
  eq('apply: code 0, 14 blobs copied and 8 stubs deleted', [r1.code, r1.artifact.filled, r1.artifact.deleted, r1.artifact.applied], [0, 14, 8, true]);
  eq('apply: exactly twenty-two writes, each pair filled (closing then opening) and then deleted, in plan order', w1.writes().map((q) => [kind(q), idx(q)]), ORDER.flatMap((s) => { const i = PAIRS.findIndex((p) => p.stub === s); return [...fillOf(s).map((c) => [`FILL ${c}`, i]), ['DELETE', i]]; }));
  eq('apply: every stub is gone', PAIRS.map((p) => w1.row(p.stub)), PAIRS.map(() => undefined));
  eq('apply: every twin holds its stub\'s pinned blobs byte for byte', PAIRS.map((p) => fillOf(p.stub).every((c) => w1.row(p.twin)[c] === blob(p, c))), PAIRS.map(() => true));
  eq('apply: every twin is otherwise unchanged (every column but the filled ones)', PAIRS.every((p) => { const a = { ...before[p.twin] }; const b = { ...w1.row(p.twin) }; for (const c of fillOf(p.stub)) { delete a[c]; delete b[c]; } return JSON.stringify(a) === JSON.stringify(b); }), true);
  eq('apply: the two twins with an opening of their own keep it', [w1.row(PAIRS[1].twin).opening_odds === PAIRS[1].twinOpen, w1.row(PAIRS[6].twin).opening_odds === PAIRS[6].twinOpen], [true, true]);
  eq('apply: the same-day stub, the Miami pair and the noise are untouched', [sameDayStub.id, miaStub.id, miaTwin.id, 'noise-mls-3', 'noise-nba-3'].every((id) => JSON.stringify(w1.row(id)) === JSON.stringify(before[id])), true);
  eq('apply: MLS rows fell by exactly 8, change_log was not written, and the 8 odds_history rows are exactly as they were', [countBefore - w1.mlsCount(), w1.count('change_log'), w1.histAll() === histBefore, w1.count('odds_history')], [8, 1, true, 8]);
  const bko = JSON.parse(fs.readFileSync(bk('ok'), 'utf8'));
  eq('apply: the backup was written before the writes (the stubs with their blobs, the history rows)', [bko.stubs.map((x) => x.id).sort(), bko.stubs.map((x) => x.closing_odds === blob(pairBy(x.id), 'closing_odds')), bko.odds_history.length], [PAIRS.map((p) => p.stub).sort(), PAIRS.map(() => true), 8]);
  eq('apply: the backup holds the stub\'s own opening for the two stubs whose twin keeps another', [bko.stubs.find((x) => x.id === PAIRS[1].stub).opening_odds === PAIRS[1].stubOpen, bko.stubs.find((x) => x.id === PAIRS[6].stub).opening_odds === PAIRS[6].stubOpen], [true, true]);
  eq('apply: the read-back line says what was checked', r1.lines.some((l) => /read-back: 14 blobs copied onto 8 twins and 8 stubs deleted, each twin holds its stub's blobs byte for byte and is otherwise unchanged; MLS rows \d+ -> \d+; 8 odds_history rows unchanged/.test(l)), true);
  eq('apply: the last line says the history rows still name the deleted ids', /^applied: 14 blobs copied, 8 stubs deleted; the 8 odds_history rows still name the deleted ids until they are repointed; backup /.test(r1.lines.at(-1)), true);
  const nw = w1.writes().length;
  const r1b = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('ok2'), deps: w1.deps });
  eq('apply again: already applied, code 0, no write at all', [r1b.code, w1.writes().length === nw, r1b.artifact.alreadyApplied, r1b.lines.at(-1).startsWith('already applied')], [0, true, true, true]);
  eq('plan again after apply: also already applied, writes nothing', (await runSafe({ record, mode: 'plan', backupPath: bk('ok3'), deps: w1.deps })).artifact.alreadyApplied, true);
  // after a LATER repoint of the history rows the script still says already applied (the history rows are not read for a stub that is gone)
  w1.db.prepare('UPDATE odds_history SET game_id = ?').run('somewhere-else');
  eq('apply again after the history rows were moved: still already applied, not a refusal about history', (await runSafe({ record, mode: 'plan', backupPath: bk('ok4'), deps: w1.deps })).artifact.alreadyApplied, true);
  await w1.close();
  // a twin whose columns hold the empty string are still filled
  const we = await mkWorld(); we.set(PAIRS[0].twin, { opening_odds: '', closing_odds: '' });
  eq('apply: a twin holding the empty string in both columns is filled like a NULL one', [(await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('em'), deps: we.deps })).code, we.row(PAIRS[0].twin).opening_odds === blob(PAIRS[0], 'opening_odds'), we.row(PAIRS[0].twin).closing_odds === blob(PAIRS[0], 'closing_odds')], [0, true, true]);
  await we.close();
  // refusals: ONE thing wrong refuses the whole run, nothing written, and the archive is byte for byte as it was
  let seq = 0;
  const refuseCase = async (name, mutate, re) => {
    const w = await mkWorld();
    mutate(w);
    const d = w.dump();
    const path = bk(`rf-${++seq}`);
    const r = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: path, deps: w.deps });
    eq(`refused: ${name}`, [r.code, w.writes().length, w.dump() === d, re.test(r.lines.at(-1)), fs.existsSync(path)], [1, 0, true, true, false]);
    await w.close();
  };
  await refuseCase('a stub whose closing_odds is not the approved one (captured_at)', (w) => w.set(PAIRS[1].stub, { closing_odds: blob(PAIRS[1], 'closing_odds').replace('23:54:53Z', '23:54:54Z') }), /the stub's closing_odds is not the approved one/);
  await refuseCase('a stub whose opening_odds is not the approved one (a moneyline number)', (w) => w.set(PAIRS[2].stub, { opening_odds: blob(PAIRS[2], 'opening_odds').replace('"home":110', '"home":111') }), /the stub's opening_odds is not the approved one/);
  await refuseCase('a stub whose closing_odds is not JSON', (w) => w.set(PAIRS[0].stub, { closing_odds: 'oops' }), /the stub's closing_odds is not JSON/);
  await refuseCase('a stub that gained an ESPN event id', (w) => w.set(PAIRS[3].stub, { espn_event_id: '555' }), /so it is not a stub|not in the live plan/);
  await refuseCase('a twin that lost its ESPN event id', (w) => w.set(PAIRS[0].twin, { espn_event_id: null }), /its twin has no ESPN event id/);
  await refuseCase('a twin that already holds a different closing_odds', (w) => w.set(PAIRS[1].twin, { closing_odds: '{"captured_at":"2026-08-01T10:00:00Z","moneyline":{"home":1,"away":2}}' }), /already holds a different closing_odds/);
  await refuseCase('a twin that holds {} in the opening', (w) => w.set(PAIRS[2].twin, { opening_odds: '{}' }), /already holds a different opening_odds/);
  await refuseCase('a twin with no start_time (kickoff cannot be read)', (w) => w.set(PAIRS[0].twin, { start_time: null }), /not captured before the twin's kickoff/);
  await refuseCase('a twin whose kickoff is before the closing was taken', (w) => w.set(PAIRS[3].twin, { start_time: '2026-07-31T20:00Z' }), /the closing_odds was not captured before the twin's kickoff/);
  await refuseCase('a twin with home and away the other way round', (w) => w.set(PAIRS[2].twin, { home: 'Dallas', away: 'LA Galaxy' }), /the same way round/);
  await refuseCase('a twin that is not MLS', (w) => w.set(PAIRS[0].twin, { sport: 'NBA' }), /its twin is not MLS|not in the live plan/);
  await refuseCase('a twin that is gone', (w) => w.db.prepare('DELETE FROM regular_season_games WHERE id = ?').run(PAIRS[0].twin), /was not read back/);
  await refuseCase('a stub that is gone while its twin lacks the blobs', (w) => w.db.prepare('DELETE FROM regular_season_games WHERE id = ?').run(PAIRS[1].stub), /the stub is gone and its twin does not hold the approved closing_odds/);
  await refuseCase('a brief that names a stub', (w) => w.db.prepare('INSERT INTO briefs (game_id) VALUES (?)').run(PAIRS[0].stub), /the live plan says HOLD \(pointed at by briefs 1\)/);
  await refuseCase('a game_thread_notes row that names a stub', (w) => w.db.prepare('INSERT INTO game_thread_notes (game_id) VALUES (?)').run(PAIRS[2].stub), /the live plan says HOLD \(pointed at by game_thread_notes 1\)/);
  await refuseCase('a stub whose odds_history row is gone', (w) => w.db.prepare('DELETE FROM odds_history WHERE game_id = ?').run(PAIRS[4].stub), /0 odds_history rows name it, exactly 1 expected/);
  await refuseCase('a stub that TWO odds_history rows name', (w) => w.db.prepare('INSERT INTO odds_history (id, game_id, sport, snapshot_time, snapshot_type) VALUES (?,?,?,?,?)').run('second-row', PAIRS[4].stub, 'MLS', '2026-08-01T00:00:00Z', 'open'), /2 odds_history rows name it, exactly 1 expected/);
  await refuseCase('a stub whose odds_history row is another snapshot', (w) => w.db.prepare('UPDATE odds_history SET snapshot_time = ? WHERE game_id = ?').run('2026-07-31T23:55:00Z', PAIRS[5].stub), /its odds_history row has snapshot_time/);
  await refuseCase('a stub whose odds_history row has another id', (w) => w.db.prepare('UPDATE odds_history SET id = ? WHERE game_id = ?').run('renamed', PAIRS[5].stub), /its odds_history row is renamed/);
  await refuseCase('a stub that holds a third loss-bearing column the twin leaves empty (a venue)', (w) => { w.set(PAIRS[0].stub, { venue: 'Somewhere' }); w.set(PAIRS[0].twin, { venue: null }); }, /would fill/);
  await refuseCase('a stub of the closing-only pair whose twin has lost its own opening (the planner then wants it filled too)', (w) => w.set(PAIRS[1].twin, { opening_odds: null }), /would fill/);
  await refuseCase('a second ESPN-id game of the same two clubs near a stub', (w) => w.db.prepare('INSERT INTO regular_season_games (id, sport, league, date, home, away, espn_event_id, start_time, created_at) VALUES (?,?,?,?,?,?,?,?,?)').run('second-game', 'MLS', 'MLS', '2026-08-03', 'Colorado', 'Austin', '999111', '2026-08-03T23:30Z', '2026-08-03 10:00:00'), /OTHER-GAME|the live twin is|not in the live plan/);
  await refuseCase('a second stub on the same twin', (w) => w.db.prepare('INSERT INTO regular_season_games (id, sport, league, date, home, away, created_at) VALUES (?,?,?,?,?,?,?)').run('2026-08-02-mls-col-atx', 'MLS', null, '2026-08-02', 'Colorado Rapids', 'Austin FC', '2026-07-06 10:00:00'), /2 stubs now point at its twin, not 1/);
  await refuseCase('a stub created on another day', (w) => w.set(PAIRS[1].stub, { created_at: '2026-07-06 10:00:00' }), /created on 2026-07-06, not 2026-06-30/);
  await refuseCase('a twin date that is not its Eastern date', (w) => w.set(PAIRS[2].twin, { start_time: '2026-08-02T15:00Z' }), /not its Eastern date|not captured before|not in the live plan/);
  // races after the plan was read, for a pair whose twin already holds its blobs (only the DELETE is left): the twin read just before the DELETE
  const filledWorld = async (wrap) => {
    const w = await mkWorld();
    for (const p of PAIRS) for (const c of fillOf(p.stub)) w.set(p.twin, { [c]: blob(p, c) });
    const real = w.deps.rowsOf;
    const target = pairBy(ORDER[0]).twin;
    let seen = 0;
    w.deps.rowsOf = async (ids) => { const r = await real(ids); return ids.length === 1 && ids[0] === target && ++seen === 1 ? wrap(r) : r; };
    return w;
  };
  const wa = await filledWorld(() => []);
  const ra = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('ra'), deps: wa.deps });
  eq('a twin that cannot be read just before the DELETE stops the run with no write', [ra.code, ra.lines.at(-1), wa.writes().length], [1, `FAILED: ${pairBy(ORDER[0]).twin} is gone before the DELETE`, 0]);
  await wa.close();
  const wb = await filledWorld((r) => r.map((x) => ({ ...x, closing_odds: '{"changed":1}' })));
  const rb = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('rb'), deps: wb.deps });
  eq('a twin whose blob changed since the plan was read stops the run with no write', [rb.code, /does not hold all of the stub's closing_odds/.test(rb.lines.at(-1)), wb.writes().length], [1, true, 0]);
  await wb.close();
  const wc = await filledWorld((r) => r.map((x) => ({ ...x, venue: 'changed' })));
  const rcw = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('rcw'), deps: wc.deps });
  eq('a twin that changed in another column since the plan was read stops the run with no write', [rcw.code, /changed in a column other than/.test(rcw.lines.at(-1)), wc.writes().length], [1, true, 0]);
  await wc.close();
  // resumption: a run that died between a fill and its delete, half way through a pair, or between pairs, is finished by the next run and by nothing else
  const w1x = (w, p) => {
    const s = w.row(p.stub);
    const t = w.row(p.twin);
    const got = fillOf(p.stub).filter((c) => t[c] === blob(p, c)).length;
    if (s === undefined) return got === fillOf(p.stub).length ? 'done' : 'LOST';
    return got === fillOf(p.stub).length ? 'filled' : got === 0 ? 'untouched' : 'partial';
  };
  const states = (w) => ORDER.map((s) => w1x(w, pairBy(s))).join(' ');
  const wr = await mkWorld({ failDelete: 3 });
  const rr1 = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('rs1'), deps: wr.deps });
  eq('a run that dies on the 3rd DELETE stops with a failure', [rr1.code !== 0, wr.writes().filter((q) => kind(q) === 'DELETE').length], [true, 3]);
  eq('...leaving pairs 1 and 2 done, pair 3 filled with its stub still there, the rest untouched', states(wr), 'done done filled untouched untouched untouched untouched untouched');
  wr.failDelete = 0;
  const wrBefore = wr.writes().length;
  const rr2 = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('rs2'), deps: wr.deps });
  eq('the next run resumes: 2 done, 1 waiting to delete, 5 to fill and delete', rr2.lines.some((l) => /live state: 5 to fill and delete, 1 filled and waiting to delete, 2 done/.test(l)), true);
  eq('...and reads the evidence for the 6 stubs that are still there, not the 8', rr2.lines.some((l) => /evidence re-read live: 6 of 6 stubs have no second ESPN-id row/.test(l)), true);
  eq('...writes the 3rd pair\'s DELETE first and nothing for the pairs already done', [kind(wr.writes()[wrBefore]), wr.writes().slice(wrBefore).every((q) => idx(q) !== PAIRS.findIndex((p) => p.stub === ORDER[0]) && idx(q) !== PAIRS.findIndex((p) => p.stub === ORDER[1]))], ['DELETE', true]);
  eq('...and ends exactly where an uninterrupted run ends', [rr2.code, rr2.artifact.deleted, states(wr), wr.count('odds_history')], [0, 6, 'done done done done done done done done', 8]);
  await wr.close();
  // half a pair: the opening fill of the first two-column pair dies after its closing went in
  const firstBoth = ORDER.find((s) => fillOf(s).length === 2);
  const wf = await mkWorld({ failFillWhen: (j) => j.sql === FILL_SQL.opening_odds && j.params[1] === pairBy(firstBoth).twin });
  const rf1 = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('rf1'), deps: wf.deps });
  eq('a run that dies on the opening fill of a two-column pair stops with a failure and leaves that twin half filled', [rf1.code !== 0, w1x(wf, pairBy(firstBoth)), wf.row(pairBy(firstBoth).stub) !== undefined], [true, 'partial', true]);
  wf.failFillWhen = null;
  const wfBefore = wf.writes().length;
  const rf2 = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('rf2'), deps: wf.deps });
  eq('...and the next run fills only the opening of that twin, then finishes the rest', [rf2.code, kind(wf.writes()[wfBefore]), idx(wf.writes()[wfBefore]) === PAIRS.findIndex((p) => p.stub === firstBoth), states(wf)], [0, 'FILL opening_odds', true, 'done done done done done done done done']);
  eq('...for 1 blob of that pair and the 13 others it had not reached: the next run copies 13 blobs in all, not 14', rf2.artifact.filled, 13);
  await wf.close();
  // a DELETE that changes no row (the guard held) is a failure, not a success
  const wz = await mkWorld();
  const realDel = wz.deps.del;
  wz.deps.del = async () => 0;
  const rz = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('z'), deps: wz.deps });
  eq('a DELETE that changed 0 rows is a failure that says so', [rz.code, rz.lines.at(-1)], [1, `FAILED: the DELETE of ${ORDER[0]} changed 0 rows, 1 expected`]);
  wz.deps.del = async (q) => { const c = await realDel(q); return c + 1; };
  const rz2 = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('z2'), deps: wz.deps });
  eq('a DELETE that reports more than one row is a failure too', rz2.code, 1);
  await wz.close();
  const wy = await mkWorld();
  const realFill = wy.deps.fill;
  wy.deps.fill = async () => 0;
  const ry = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('y'), deps: wy.deps });
  eq('a fill that changed 0 rows is a failure, and nothing is deleted', [ry.code, ry.lines.at(-1), wy.row(ORDER[0]) !== undefined, wy.writes().length], [1, `FAILED: the ${fillOf(ORDER[0])[0]} fill of ${pairBy(ORDER[0]).twin} changed 0 rows, 1 expected`, true, 0]);
  wy.deps.fill = async (q) => { await realFill(q); wy.set(pairBy(ORDER[0]).twin, { venue: 'tampered' }); return 1; };
  const ry2 = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('y2'), deps: wy.deps });
  // the first pair fills two columns: the check after the FIRST fill must stop the run before the second fill, one write in all (the check before the DELETE alone would let the second fill happen first)
  eq('the first pair fills two columns, so the check after a single fill is the one under test', fillOf(ORDER[0]).length, 2);
  eq('a twin that changed in another column during a fill is a failure at once, with one write, and the stub is not deleted', [ry2.code, ry2.lines.at(-1), wy.writes().length, wy.row(ORDER[0]) !== undefined], [1, `FAILED: ${pairBy(ORDER[0]).twin} changed in a column other than ${fillOf(ORDER[0])[0]}`, 1, true]);
  await wy.close();
  const wx = await mkWorld();
  const realDel2 = wx.deps.del;
  wx.deps.del = async (q) => { const c = await realDel2(q); wx.set(pairBy(ORDER[0]).twin, { venue: 'tampered after' }); return c; };
  const rx = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('x'), deps: wx.deps });
  eq('a twin that changed during the DELETE is a failure', [rx.code, /is gone or changed after the DELETE/.test(rx.lines.at(-1))], [1, true]);
  await wx.close();
  const wv = await mkWorld();
  const realDel3 = wv.deps.del;
  wv.deps.del = async (q) => { const c = await realDel3(q); wv.db.prepare("DELETE FROM regular_season_games WHERE id = 'noise-mls-7'").run(); return c; };
  const rv = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('v'), deps: wv.deps });
  eq('another MLS row that went with the DELETE is caught by the sport count', [rv.code, /MLS rows went from \d+ to \d+, a fall of \d+, not 8/.test(rv.lines.at(-1))], [1, true]);
  await wv.close();
  const wh = await mkWorld();
  const realDel4 = wh.deps.del;
  wh.deps.del = async (q) => { const c = await realDel4(q); if (q.params[0] === ORDER[7]) wh.db.prepare('UPDATE odds_history SET snapshot_time = ? WHERE game_id = ?').run('2026-01-01T00:00:00Z', ORDER[7]); return c; };
  const rh = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('h'), deps: wh.deps });
  eq('an odds_history row that changed during the run is caught at the end', [rh.code, rh.lines.at(-1)], [1, 'FAILED: an odds_history row of a deleted stub changed or went; this step does not touch them']);
  await wh.close();
  const wg = await mkWorld();
  const realDel5 = wg.deps.del;
  wg.deps.del = async (q) => { const c = await realDel5(q); if (q.params[0] === ORDER[7]) wg.db.prepare('DELETE FROM odds_history WHERE game_id = ?').run(ORDER[7]); return c; };
  const rg = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('g'), deps: wg.deps });
  eq('an odds_history row that went during the run is caught at the end', [rg.code, rg.lines.at(-1)], [1, 'FAILED: an odds_history row of a deleted stub changed or went; this step does not touch them']);
  await wg.close();
  const wu = await mkWorld();
  wu.deps.del = async () => 1;
  const ru = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('u'), deps: wu.deps });
  eq('a DELETE that claims 1 row and removed none is caught by the read-back', [ru.code, ru.lines.at(-1)], [1, `FAILED: ${ORDER[0]} still exists after the DELETE`]);
  await wu.close();
  const wt = await mkWorld();
  wt.deps.fill = async () => 1;
  const rt = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('t'), deps: wt.deps });
  eq('a fill that claims 1 row and wrote none is caught by the read-back, and nothing is deleted', [rt.code, rt.lines.at(-1), wt.row(ORDER[0]) !== undefined], [1, `FAILED: ${pairBy(ORDER[0]).twin} does not hold the stub's ${fillOf(ORDER[0])[0]} after the fill`, true]);
  await wt.close();
  const ws = await mkWorld();
  const realRows = ws.deps.rowsOf;
  const firstTwin = pairBy(ORDER[0]).twin;
  let calls = 0;
  ws.deps.rowsOf = async (ids) => { const r = await realRows(ids); return ids.length === 1 && ids[0] === firstTwin && ++calls === 1 ? [] : r; };
  const rs = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('s'), deps: ws.deps });
  eq('a twin that cannot be read back after the fill stops the run before the DELETE', [rs.code, rs.lines.at(-1), ws.writes().filter((q) => kind(q) === 'DELETE').length], [1, `FAILED: ${firstTwin} is gone after the ${fillOf(ORDER[0])[0]} fill`, 0]);
  await ws.close();
  const wq = await mkWorld();
  const realRefs = wq.deps.refCounts;
  let rc = 0;
  wq.deps.refCounts = async (ids) => { const r = await realRefs(ids); return ++rc === 1 ? r : { ...r, briefs: 3 }; };
  const rq = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('q'), deps: wq.deps });
  eq('the reference counts are read again after the writes and reported', [rq.code, rq.lines.some((l) => /after: briefs 3/.test(l)), rq.artifact.refsAfter.briefs], [0, true, 3]);
  await wq.close();
  const wk = await mkWorld();
  wk.deps.refCounts = async () => ({ briefs: 0, odds_history: 8, game_thread_notes: 2, change_log: 5 });
  const rk = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('k'), deps: wk.deps });
  eq('a blocking reference that the planner did not see still refuses the run before any write', [rk.code, wk.writes().length, /game_thread_notes 2 now name an approved stub/.test(rk.lines.at(-1)), fs.existsSync(bk('k'))], [1, 0, true, false]);
  await wk.close();
  const wj = await mkWorld();
  wj.deps.refCounts = async () => ({ briefs: 0, odds_history: 9, game_thread_notes: 0, change_log: 5 });
  const rj = await runSafe({ record, mode: 'apply', confirm: '8', backupPath: bk('j'), deps: wj.deps });
  eq('a count of odds_history rows other than one per stub refuses the run before any write', [rj.code, wj.writes().length, rj.lines.at(-1), fs.existsSync(bk('j'))], [1, 0, 'REFUSED, nothing was written: odds_history rows naming the 8 stubs number 9, one each expected', false]);
  await wj.close();
  const wo = await mkWorld();
  const ro = await runSafe({ record, mode: 'sideways', backupPath: bk('o'), deps: wo.deps }).catch((e) => e);
  eq('a mode that is neither plan nor apply is refused', [ro.code, ro.lines?.[0]], [99, 'THREW mode must be plan or apply, not "sideways"']);
  await wo.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}


if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('apply-cross-date-stub-history-fill-delete failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
