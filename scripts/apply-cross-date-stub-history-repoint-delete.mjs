#!/usr/bin/env node
// The APPLY STEP for the 21 stubs of the cross-date stub plan that are held ONLY because one odds_history row names them, and whose twin already holds both odds blobs: MLS stubs in
// `regular_season_games` dated ONE DAY BEFORE their ESPN-id twin (relation `before`). docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, section "Found 2026-12-19", "Audit of the 29
// odds_history holds". The 8 stubs of those 29 whose twin lacked a blob were filled and deleted by scripts/apply-cross-date-stub-history-fill-delete.mjs; this file takes the other 21.
// For each it moves the stub's history row to the twin (16 stubs), and deletes the stub (all 21). The earlier tiers are scripts/apply-cross-date-stub-delete.mjs (140),
// apply-cross-date-stub-delete-day-before.mjs (29), apply-cross-date-stub-fill-delete.mjs (4) and apply-cross-date-stub-history-fill-delete.mjs (8); this file imports their live reads and
// the evidence check unchanged.
//
// What the owner said, and what it does not say. After the 8-stub fill-then-delete was run, the owner answered "Yes" to: "build, but not run, the step that deletes the 21 stubs whose twins
// lack nothing and repoints their history rows to the twin". That authorises BUILDING this. Running `--apply` writes to and deletes from the production archive and waits for the owner's
// word on it. The 8 history rows that the earlier step left naming deleted stubs are NOT in this step (they are not these stubs' rows); they need their own word.
//
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-history-repoint-delete.mjs --plan
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-history-repoint-delete.mjs --apply --confirm-count 21
//   node scripts/apply-cross-date-stub-history-repoint-delete.mjs --self-test
//
// TWO KINDS OF PAIR, pinned below, 16 and 5. This follows option A of the CC-CMD, which the Oklahoma precedent (scripts/repoint-oklahoma-odds-history.mjs) also refuses to go beyond:
//   repoint (16)  the twin has NO history row of its own. The stub's history row gets game_id = the twin, then the stub is deleted.
//   leave   (5)   the twin already holds a history row of its own, captured AFTER kickoff (e761816, e761818, e761819, e761844, e761859). The stub is deleted and its history row is LEFT where it
//                 is, naming a game that no longer exists, readable by its own id, answering `GET /odds/history/<stub id>`. Moving it onto a twin that already has one is option B of the CC-CMD
//                 and was not chosen: two rows on one game would need the owner's word and a different precedent.
// THE ORDER IS REPOINT, THEN DELETE, so a history row never names a game that does not exist. A run that dies between the two leaves the row on the twin (a live game) and the stub in place;
// the next run reads that state (the row is on the twin) and does only the delete.
//
// WHAT A REPOINT ARMS, AND WHY IT IS GUARDED (the Oklahoma review of 2026-11-18, read again against .github/scripts/odds-backfill.js on 2026-12-19): the daily 10:00Z sync selects history
// rows by game_id for games whose opening_odds or closing_odds is NULL, so a row moved onto a twin that lacks a blob would refill it from this EARLIER snapshot. Each of the 21 twins holds
// both blobs (read 2026-12-19), and the repoint refuses unless the twin still does. The backfill dedupes by primary key only and there is no unique index on (game_id, bookmaker, snapshot_type),
// so a reprocess of the twin's date would insert `<twin>_<bookmaker>_close` beside the moved row; the repoint therefore also requires that id to be free and odds_backfill_progress to hold
// the twin's date (all 9 of them do). The primary key of the moved row and its `date` are NOT changed. Two conditions stand after the write and are recorded in the CC-CMD: if a twin's
// opening_odds or closing_odds is ever NULLed the sync refills it from the moved row, and if a progress row is ever deleted a reprocess inserts a second close row.
//
// WHAT IS PINNED, per stub: its twin, the twin's date, the one history row that names it (id, bookmaker, snapshot_time), and the kind. Read from the production archive 2026-12-19 (D1
// connector, SELECT only) and compared with it live in plan mode on a runner, so a typo is a refusal there and not a bad write.
//
// THE REFUSAL RULE is the earlier tiers': ONE failure refuses the whole run before anything is written. Per pair the live archive must match one of three states and nothing else:
//   REPOINT-THEN-DELETE  (repoint kind) the stub is there, its history row is on the stub and the twin has none: repoint, read back, DELETE.
//   DELETE               the stub is there and only the delete is left: (repoint kind) the row is already on the twin and is the twin's only one; (leave kind) the row is on the stub.
//   DONE                 the stub is gone and the row is where it ends up (on the twin for a repoint pair, on the old id for a leave pair).
//
// WHAT EACH WRITE REPEATS IN ITS OWN WHERE, so a row that changed since the read is not written. The repoint: the row's primary key and its old game_id, MLS, a close snapshot, the twin has no
// history row, the new-style id is free, the twin is MLS with an ESPN id and BOTH blobs non-empty, the stub is still a stub (MLS, no ESPN id), nothing in briefs or game_thread_notes names it,
// the progress row for the twin's date exists. The DELETE: the stub id, MLS, no ESPN id, a twin that is MLS with an ESPN id and both blobs non-empty, nothing in briefs or game_thread_notes,
// and the history row where this kind of pair needs it (repoint pair: on the twin and no row left on the stub; leave pair: the audited row on the stub and no other). Each statement must
// change exactly one row. All are tested by RUNNING them (node:sqlite), not by reading them.
//
// CHECKED LIVE BEFORE ANY WRITE, per pair that still has its stub: the planner's own pipeline, run with the odds_history references set aside (that reference is the only thing the plan
// record says held these rows), says DELETE, relation `before`, the approved twin and dates, one stub on that twin; the stub has no ESPN id, the twin has one and both blobs, both are MLS;
// the history row is the pinned one (id, bookmaker, snapshot_time, MLS, close), reads straight against the twin's sides (pairOrientation), was captured before the twin's kickoff, and has a
// commence_time within 3 hours of the twin's start_time (cin-sj is 2 h 16 min out: ESPN records a Start Delay and a kickoff at 01:47Z for a 23:30Z match); this tier's evidence (no second
// ESPN-id row of the same two clubs within 3 days, the twin date is its Eastern date, the stub is the day before it, created 2026-06-30) re-read live by scripts/check-before-tier-stubs.mjs.
// Afterwards every history row is read again and must be exactly what the pin and the kind say.
//
// NOT WRITTEN: change_log (the audit trail is the full-row backup, which also holds the 21 history rows and the twins' own history rows, and the outbox record), the twins, and any history row
// but the 16 moved ones. The stub's own blobs are lost with the delete and survive only in the backup, as in the earlier tiers: the twin holds its own.
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { read as readCensus } from './read-cross-date-stubs.mjs';
import { plan as planAll, candidatesOf, readFull, readRefs, has } from './plan-cross-date-stubs.mjs';
import { liveDeps, select, TABLE, SPORT_LABEL } from './apply-cross-date-stub-delete.mjs';
import { checkAll, readWindow } from './check-before-tier-stubs.mjs';
import { evidenceProblems, CREATED_DAY, APPROVED_RECORD } from './apply-cross-date-stub-delete-day-before.mjs';
import { pairOrientation } from '../src/odds-name-match.js';

export { TABLE, SPORT_LABEL, CREATED_DAY, APPROVED_RECORD };
export const EXPECT = 21;
export const RELATION = 'before';
export const RECORDED_ACTION = 'HOLD';
export const RECORDED_REASON = 'pointed at by odds_history 1';
export const COMMENCE_TOLERANCE_MS = 3 * 3600 * 1000;
// Read from the production archive 2026-12-19 (Cloudflare D1 connector, SELECT only).
export const PINNED = {
  '2026-07-31-mls-cin-sj': { twin: 'FIFA World Cup 2026_2026-08-01_cincinnati_sanjose', twin_date: '2026-08-01', history: { id: '2026-07-31-mls-cin-sj_betmgm_close', bookmaker: 'betmgm', snapshot_time: '2026-07-31T23:54:53Z' }, mode: 'repoint' },
  '2026-07-31-mls-mtl-ne': { twin: 'FIFA World Cup 2026_2026-08-01_cfmontral_newengland', twin_date: '2026-08-01', history: { id: '2026-07-31-mls-mtl-ne_betmgm_close', bookmaker: 'betmgm', snapshot_time: '2026-07-31T23:54:53Z' }, mode: 'repoint' },
  '2026-08-15-mls-atx-dal': { twin: 'MLS_2026-08-16_austin_dallas', twin_date: '2026-08-16', history: { id: '2026-08-15-mls-atx-dal_fanduel_close', bookmaker: 'fanduel', snapshot_time: '2026-08-15T23:54:59Z' }, mode: 'repoint' },
  '2026-08-15-mls-sea-van': { twin: 'MLS_2026-08-16_seattle_vancouver', twin_date: '2026-08-16', history: { id: '2026-08-15-mls-sea-van_fanduel_close', bookmaker: 'fanduel', snapshot_time: '2026-08-15T23:54:59Z' }, mode: 'repoint' },
  '2026-08-29-mls-stl-dal': { twin: 'MLS_2026-08-30_stlouis_dallas', twin_date: '2026-08-30', history: { id: '2026-08-29-mls-stl-dal_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-08-29T23:55:08Z' }, mode: 'repoint' },
  '2026-09-04-mls-atx-sj': { twin: 'MLS_2026-09-05_e761778', twin_date: '2026-09-05', history: { id: '2026-09-04-mls-atx-sj_mybookieag_close', bookmaker: 'mybookieag', snapshot_time: '2026-09-04T23:55:27Z' }, mode: 'repoint' },
  '2026-09-04-mls-dal-skc': { twin: 'MLS_2026-09-05_e761779', twin_date: '2026-09-05', history: { id: '2026-09-04-mls-dal-skc_mybookieag_close', bookmaker: 'mybookieag', snapshot_time: '2026-09-04T23:55:27Z' }, mode: 'repoint' },
  '2026-09-04-mls-la-ne': { twin: 'MLS_2026-09-05_e761782', twin_date: '2026-09-05', history: { id: '2026-09-04-mls-la-ne_mybookieag_close', bookmaker: 'mybookieag', snapshot_time: '2026-09-04T23:55:27Z' }, mode: 'repoint' },
  '2026-09-04-mls-phi-mtl': { twin: 'MLS_2026-09-05_e761772', twin_date: '2026-09-05', history: { id: '2026-09-04-mls-phi-mtl_mybookieag_close', bookmaker: 'mybookieag', snapshot_time: '2026-09-04T23:55:27Z' }, mode: 'repoint' },
  '2026-09-04-mls-por-min': { twin: 'MLS_2026-09-05_e761783', twin_date: '2026-09-05', history: { id: '2026-09-04-mls-por-min_mybookieag_close', bookmaker: 'mybookieag', snapshot_time: '2026-09-04T23:55:27Z' }, mode: 'repoint' },
  '2026-09-04-mls-van-stl': { twin: 'MLS_2026-09-05_e761784', twin_date: '2026-09-05', history: { id: '2026-09-04-mls-van-stl_fanduel_close', bookmaker: 'fanduel', snapshot_time: '2026-09-04T23:55:24Z' }, mode: 'repoint' },
  '2026-09-12-mls-sd-phi': { twin: 'MLS_2026-09-13_e761814', twin_date: '2026-09-13', history: { id: '2026-09-12-mls-sd-phi_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-09-12T23:54:47Z' }, mode: 'repoint' },
  '2026-09-12-mls-van-atx': { twin: 'MLS_2026-09-13_e761813', twin_date: '2026-09-13', history: { id: '2026-09-12-mls-van-atx_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-09-12T23:54:47Z' }, mode: 'repoint' },
  '2026-09-18-mls-dc-clt': { twin: 'MLS_2026-09-19_e761819', twin_date: '2026-09-19', history: { id: '2026-09-18-mls-dc-clt_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-09-18T23:55:28Z' }, mode: 'leave' },
  '2026-09-18-mls-mtl-clb': { twin: 'MLS_2026-09-19_e761818', twin_date: '2026-09-19', history: { id: '2026-09-18-mls-mtl-clb_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-09-18T23:55:28Z' }, mode: 'leave' },
  '2026-09-18-mls-ne-orl': { twin: 'MLS_2026-09-19_e761816', twin_date: '2026-09-19', history: { id: '2026-09-18-mls-ne-orl_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-09-18T23:55:28Z' }, mode: 'leave' },
  '2026-09-18-mls-sj-lafc': { twin: 'MLS_2026-09-19_e761817', twin_date: '2026-09-19', history: { id: '2026-09-18-mls-sj-lafc_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-09-18T23:55:28Z' }, mode: 'repoint' },
  '2026-09-26-mls-clb-mia': { twin: 'MLS_2026-09-27_e761844', twin_date: '2026-09-27', history: { id: '2026-09-26-mls-clb-mia_mybookieag_close', bookmaker: 'mybookieag', snapshot_time: '2026-09-26T23:53:57Z' }, mode: 'leave' },
  '2026-10-10-mls-stl-la': { twin: 'MLS_2026-10-11_e761859', twin_date: '2026-10-11', history: { id: '2026-10-10-mls-stl-la_fanduel_close', bookmaker: 'fanduel', snapshot_time: '2026-10-10T23:55:30Z' }, mode: 'leave' },
  '2026-10-31-mls-atl-tor': { twin: 'MLS_2026-11-01_e761931', twin_date: '2026-11-01', history: { id: '2026-10-31-mls-atl-tor_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-10-31T23:54:56Z' }, mode: 'repoint' },
  '2026-10-31-mls-van-sea': { twin: 'MLS_2026-11-01_e761927', twin_date: '2026-11-01', history: { id: '2026-10-31-mls-van-sea_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-10-31T23:54:56Z' }, mode: 'repoint' },
};
const PIN_KEYS = Object.keys(PINNED);

const present = (v) => typeof v === 'string' && v !== '';
const stable = (row) => JSON.stringify(row, Object.keys(row).sort());
const marks = (n) => Array.from({ length: n }, () => '?').join(',');
const chunks = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };
/** Hours between a capture and the kickoff, to one decimal. */
export const hoursBefore = (capturedAt, startTime) => Math.round((Date.parse(startTime) - Date.parse(capturedAt)) / 360000) / 10;
/** The id a moved row would have in the twin's own style: the twin's id with the stub-style suffix. */
export const newStyleId = (stubId, twinId, historyId) => `${twinId}${historyId.slice(stubId.length)}`;

const NONE_REF = ['briefs', 'game_thread_notes'].map((t) => `AND NOT EXISTS (SELECT 1 FROM ${t} WHERE game_id = ${TABLE}.id)`).join(' ');
const twinOk = (a) => `${a}.sport = '${SPORT_LABEL}' AND ${a}.espn_event_id IS NOT NULL AND ${a}.espn_event_id <> '' AND ${a}.opening_odds IS NOT NULL AND ${a}.opening_odds <> '' AND ${a}.closing_odds IS NOT NULL AND ${a}.closing_odds <> ''`;
const stubOk = (p = '') => `${p}sport = '${SPORT_LABEL}' AND (${p}espn_event_id IS NULL OR ${p}espn_event_id = '')`;
const STUB_OK = stubOk();
/** The repoint of one history row. Params: the twin, the row's id, the stub, the twin, the new-style id, the twin, the stub, the stub, the stub, the twin's date. */
export const REPOINT_SQL = `UPDATE odds_history SET game_id = ? WHERE id = ? AND game_id = ? AND sport = '${SPORT_LABEL}' AND snapshot_type = 'close' `
  + `AND NOT EXISTS (SELECT 1 FROM odds_history x WHERE x.game_id = ?) `
  + `AND NOT EXISTS (SELECT 1 FROM odds_history y WHERE y.id = ?) `
  + `AND EXISTS (SELECT 1 FROM ${TABLE} k WHERE k.id = ? AND ${twinOk('k')}) `
  + `AND EXISTS (SELECT 1 FROM ${TABLE} g WHERE g.id = ? AND ${stubOk('g.')}) `
  + `AND NOT EXISTS (SELECT 1 FROM briefs WHERE game_id = ?) AND NOT EXISTS (SELECT 1 FROM game_thread_notes WHERE game_id = ?) `
  + `AND EXISTS (SELECT 1 FROM odds_backfill_progress p WHERE p.date = ?)`;
/** The DELETE of a stub whose history row is now on the twin. Params: the stub, the twin, the row's id, the twin. */
export const DELETE_AFTER_SQL = `DELETE FROM ${TABLE} WHERE id = ? AND ${STUB_OK} AND EXISTS (SELECT 1 FROM ${TABLE} AS t WHERE t.id = ? AND ${twinOk('t')}) ${NONE_REF} `
  + `AND NOT EXISTS (SELECT 1 FROM odds_history WHERE game_id = ${TABLE}.id) AND EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? AND h.game_id = ?)`;
/** The DELETE of a stub whose history row stays on it. Params: the stub, the twin, the row's id, the stub. */
export const DELETE_LEAVE_SQL = `DELETE FROM ${TABLE} WHERE id = ? AND ${STUB_OK} AND EXISTS (SELECT 1 FROM ${TABLE} AS t WHERE t.id = ? AND ${twinOk('t')}) ${NONE_REF} `
  + `AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) = 1 AND EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? AND h.game_id = ?)`;

/** The approved rows: the 21 pinned stubs, as the committed plan record holds them (HOLD, held only for one odds_history row). Throws unless the record is exactly what was audited. */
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
    const pin = PINNED[r.stub];
    if (r.twin_table !== TABLE) throw new Error(`${r.stub}: the approved twin is in ${r.twin_table}, not ${TABLE}`);
    if (r.twin !== pin.twin) throw new Error(`${r.stub}: the approved twin is ${r.twin}, the pinned twin is ${pin.twin}`);
    if (r.twin_date !== pin.twin_date) throw new Error(`${r.stub}: the approved twin date is ${r.twin_date}, the pinned one ${pin.twin_date}`);
    if (r.action !== RECORDED_ACTION || r.reason !== RECORDED_REASON) throw new Error(`${r.stub}: the approved record says ${r.action} (${r.reason}), not ${RECORDED_ACTION} (${RECORDED_REASON})`);
    if (r.relation !== RELATION) throw new Error(`${r.stub}: the approved relation is ${r.relation}, not ${RELATION}`);
    if (r.refs === null || typeof r.refs !== 'object' || r.refs.briefs !== 0 || r.refs.game_thread_notes !== 0 || r.refs.odds_history !== 1) throw new Error(`${r.stub}: the approved record does not say briefs 0, game_thread_notes 0 and odds_history 1`);
  }
  return rows;
}

/** The repoint of one stub's history row onto its twin. Only for a pinned pair of the repoint kind. */
export function repointStatement(stubId, twinId) {
  const pin = Object.hasOwn(PINNED, stubId) ? PINNED[stubId] : undefined;
  if (pin === undefined) throw new Error(`refusing to build a repoint for ${JSON.stringify(stubId)}, which is not pinned`);
  if (pin.mode !== 'repoint') throw new Error(`refusing to build a repoint for ${stubId}: its history row stays where it is`);
  if (twinId !== pin.twin) throw new Error(`refusing to build a repoint for ${stubId} onto ${JSON.stringify(twinId)}, not its pinned twin`);
  return { sql: REPOINT_SQL, params: [twinId, pin.history.id, stubId, twinId, newStyleId(stubId, twinId, pin.history.id), twinId, stubId, stubId, stubId, pin.twin_date] };
}

/** The DELETE of one stub. The text depends on the kind: a repoint pair needs its row on the twin, a leave pair needs it on the stub. */
export function deleteStatement(stubId, twinId) {
  const pin = Object.hasOwn(PINNED, stubId) ? PINNED[stubId] : undefined;
  if (pin === undefined) throw new Error(`refusing to build a DELETE for ${JSON.stringify(stubId)}, which is not pinned`);
  if (twinId !== pin.twin) throw new Error(`refusing to build a DELETE for ${stubId} against ${JSON.stringify(twinId)}, not its pinned twin`);
  return pin.mode === 'repoint'
    ? { sql: DELETE_AFTER_SQL, params: [stubId, twinId, pin.history.id, twinId] }
    : { sql: DELETE_LEAVE_SQL, params: [stubId, twinId, pin.history.id, stubId] };
}

/** One pair against the rows read live. stub is undefined when it is gone; hist is the pinned history row read by its id (undefined when it is gone); twinHist the rows that name the twin. */
export function pairState(a, stub, twin, hist, twinHist) {
  const p = [];
  const pin = PINNED[a.stub];
  if (twin === undefined) return { state: null, problems: [`${a.stub}: its twin ${a.twin} was not read back`] };
  if (twin.sport !== SPORT_LABEL) p.push(`${a.stub}: its twin is not ${SPORT_LABEL} (${twin.sport})`);
  if (!has(twin.espn_event_id)) p.push(`${a.stub}: its twin has no ESPN event id`);
  for (const c of ['opening_odds', 'closing_odds']) if (!present(twin[c])) p.push(`${a.stub}: its twin has no ${c}, so the stub would hold something the twin lacks`);
  // a stub that is gone has nothing left for this step to do: only its twin is judged. The history rows of a gone stub are not read, so a later step that moves them does not turn this one into a refusal.
  if (stub === undefined) return { state: 'DONE', problems: p };
  if (has(stub.espn_event_id)) p.push(`${a.stub}: it has an ESPN event id (${stub.espn_event_id}), so it is not a stub`);
  if (stub.sport !== SPORT_LABEL) p.push(`${a.stub}: the stub is not ${SPORT_LABEL} (${stub.sport})`);
  if (hist === undefined) { p.push(`${a.stub}: the audited odds_history row ${pin.history.id} is gone`); return { state: null, problems: p }; }
  if (hist.snapshot_time !== pin.history.snapshot_time) p.push(`${a.stub}: its odds_history row has snapshot_time ${hist.snapshot_time}, the audited one ${pin.history.snapshot_time}`);
  if (hist.bookmaker !== pin.history.bookmaker) p.push(`${a.stub}: its odds_history row is ${hist.bookmaker}, the audited one ${pin.history.bookmaker}`);
  if (hist.sport !== SPORT_LABEL || hist.snapshot_type !== 'close') p.push(`${a.stub}: its odds_history row is ${hist.sport} ${hist.snapshot_type}, not ${SPORT_LABEL} close`);
  if (pairOrientation({ home: twin.home, away: twin.away }, hist) !== 'straight') p.push(`${a.stub}: its odds_history row (${hist.away_team} at ${hist.home_team}) does not read straight against the twin (${twin.away} at ${twin.home})`);
  if (!(Date.parse(hist.snapshot_time) < Date.parse(twin.start_time))) p.push(`${a.stub}: its odds_history row was not captured before the twin's kickoff (snapshot_time ${hist.snapshot_time}, twin start_time ${twin.start_time ?? 'absent'})`);
  if (!(Math.abs(Date.parse(hist.commence_time) - Date.parse(twin.start_time)) <= COMMENCE_TOLERANCE_MS)) p.push(`${a.stub}: its odds_history row says the match starts ${hist.commence_time}, more than 3 hours from the twin's start_time ${twin.start_time ?? 'absent'}`);
  const onStub = hist.game_id === a.stub;
  const onTwin = hist.game_id === a.twin;
  if (!onStub && !onTwin) p.push(`${a.stub}: its odds_history row is on ${hist.game_id}, neither the stub nor the twin`);
  if (pin.mode === 'repoint') {
    if (onStub) {
      if (twinHist.length !== 0) p.push(`${a.stub}: its twin already has ${twinHist.length} odds_history row(s), so the stub's row would be a second one on it`);
      return { state: 'REPOINT-THEN-DELETE', problems: p };
    }
    if (onTwin && (twinHist.length !== 1 || twinHist[0].id !== hist.id)) p.push(`${a.stub}: its twin has ${twinHist.length} odds_history row(s), the moved row alone expected`);
    return { state: 'DELETE', problems: p };
  }
  if (!onStub) p.push(`${a.stub}: its odds_history row is on ${hist.game_id}, but a leave pair's row stays on the stub`);
  if (twinHist.length === 0) p.push(`${a.stub}: its twin has no odds_history row of its own, so this pair is a repoint pair and its pin says leave`);
  return { state: 'DELETE', problems: p };
}

/** The planner's own verdict, live and with odds_history set aside, for the pairs that still have their stub: DELETE, the approved relation, twin and dates, one stub on the twin. */
export function planProblems(states, live) {
  const p = [];
  const byStub = new Map(live.rows.filter((r) => r.table === TABLE).map((r) => [r.stub, r]));
  for (const { a, state } of states) {
    if (state === 'DONE') continue;
    const r = byStub.get(a.stub);
    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }
    if (r.action !== 'DELETE') p.push(`${a.stub}: the live plan says ${r.action} (${r.reason}), not DELETE`);
    if (r.relation !== RELATION) p.push(`${a.stub}: the live relation is ${r.relation}, not ${RELATION}`);
    if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(`${a.stub}: the live twin is ${r.twin_table}:${r.twin}, the approved twin is ${a.twin}`);
    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(`${a.stub}: the dates moved (${r.stub_date} and ${r.twin_date}; approved ${a.stub_date} and ${a.twin_date})`);
    if (r.stubs_on_this_twin !== 1) p.push(`${a.stub}: ${r.stubs_on_this_twin} stubs now point at its twin, not 1`);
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
  const histIds = approved.map((r) => PINNED[r.stub].history.id);
  const rows = new Map((await deps.rowsOf([...stubIds, ...twinIds])).map((r) => [r.id, r]));
  const histById = new Map((await deps.historyById(histIds)).map((h) => [h.id, h]));
  const onTwins = await deps.historyOn(twinIds);
  const states = approved.map((a) => ({ a, ...pairState(a, rows.get(a.stub), rows.get(a.twin), histById.get(PINNED[a.stub].history.id), onTwins.filter((h) => h.game_id === a.twin)) }));
  // what a repoint arms (see the header): the twin's day must be in odds_backfill_progress and the new-style id must be free, read here so plan mode says so and not the first write
  const haveDays = new Set(await deps.progressDays([...new Set(approved.map((r) => PINNED[r.stub].twin_date))]));
  const takenIds = new Set((await deps.historyById(approved.map((r) => newStyleId(r.stub, r.twin, PINNED[r.stub].history.id)))).map((h) => h.id));
  const armProblems = states.filter((s) => s.state === 'REPOINT-THEN-DELETE').flatMap((s) => {
    const pin = PINNED[s.a.stub];
    const nid = newStyleId(s.a.stub, s.a.twin, pin.history.id);
    return [
      ...(haveDays.has(pin.twin_date) ? [] : [`${s.a.stub}: odds_backfill_progress has no row for ${pin.twin_date}, so a reprocess of that day would insert a second close row beside the moved one`]),
      ...(takenIds.has(nid) ? [`${s.a.stub}: the id ${nid} is already an odds_history row, so a reprocess of that day would collide with it`] : []),
    ];
  });
  const stateProblems = [...states.flatMap((s) => s.problems), ...armProblems];
  const count = (st) => states.filter((s) => s.state === st).length;
  lines.push(`approved: ${approved.length} stubs (${new Set(twinIds).size} distinct twins) from ${APPROVED_RECORD}; ${PIN_KEYS.filter((s) => PINNED[s].mode === 'repoint').length} repoint pairs and ${PIN_KEYS.filter((s) => PINNED[s].mode === 'leave').length} leave pairs pinned; live state: ${count('REPOINT-THEN-DELETE')} to repoint and delete, ${count('DELETE')} to delete, ${count('DONE')} done`);
  if (stateProblems.length > 0) return refused(`${stateProblems.length} problem(s):\n${stateProblems.slice(0, 25).map((x) => `  ${x}`).join('\n')}`, { problems: stateProblems });
  const present = states.filter((s) => s.state !== 'DONE');
  if (present.length === 0) {
    lines.push('already applied: every approved stub is gone and every history row is where it ends up; nothing was written');
    return { code: 0, lines, artifact: { mode, applied: false, alreadyApplied: true } };
  }
  const presentApproved = present.map((s) => s.a);
  const presentIds = presentApproved.map((a) => a.stub);
  const live = await deps.livePlan();
  const results = await deps.evidence(presentApproved);
  const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results)];
  lines.push(`evidence re-read live: ${results.filter((r) => r.verdict === 'no-other-game').length} of ${results.length} stubs have no second ESPN-id row of the same two clubs in the window; ${results.filter((r) => r.twin_date_is_eastern_date === true).length} twin dates are Eastern dates; ${results.filter((r) => r.stub_is_day_before_twin === true).length} stubs are the day before; ${results.filter((r) => r.stub_created_day === CREATED_DAY).length} were created on ${CREATED_DAY}`);
  if (problems.length > 0) return refused(`${problems.length} problem(s):\n${problems.slice(0, 25).map((x) => `  ${x}`).join('\n')}`, { problems });
  const refsBefore = await deps.refCounts(presentIds);
  lines.push(`rows in other tables that name the ${presentIds.length} stubs (game_id), before: ${Object.keys(refsBefore).map((t) => `${t} ${refsBefore[t]}`).join(', ')}`);
  const blocked = ['briefs', 'game_thread_notes'].filter((t) => refsBefore[t] !== 0);
  if (blocked.length > 0) return refused(`${blocked.map((t) => `${t} ${refsBefore[t]}`).join(', ')} now name an approved stub`, { refsBefore });
  const onStub = present.filter((s) => histById.get(PINNED[s.a.stub].history.id).game_id === s.a.stub).length;
  if (refsBefore.odds_history !== onStub) return refused(`odds_history rows naming the ${presentIds.length} stubs number ${refsBefore.odds_history}, ${onStub} expected`, { refsBefore });
  const sportBefore = await deps.sportCount();
  const stubRows = presentIds.map((id) => rows.get(id));
  const twinRows = twinIds.map((id) => rows.get(id));
  const histRows = present.map((s) => histById.get(PINNED[s.a.stub].history.id));
  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts: new Date().toISOString(), mode, table: TABLE, count: approved.length, approved_record: APPROVED_RECORD, pinned: PINNED, states: states.map((s) => ({ stub: s.a.stub, twin: s.a.twin, state: s.state })), stubs: stubRows, twins: twinRows, odds_history: histRows, odds_history_on_twins: onTwins }, null, 2));
  lines.push(`${SPORT_LABEL} rows in ${TABLE}: ${sportBefore}; ${stubRows.length} stubs, ${twinRows.length} twins and ${histRows.length} odds_history rows (${onTwins.length} more name the twins) read whole${backupPath === undefined ? '' : ` and written to ${backupPath}`}`);
  const hours = [];
  for (const s of present) {
    const pin = PINNED[s.a.stub];
    const twin = rows.get(s.a.twin);
    const h = hoursBefore(pin.history.snapshot_time, twin.start_time);
    const off = Math.round((Date.parse(histById.get(pin.history.id).commence_time) - Date.parse(twin.start_time)) / 60000);
    hours.push({ stub: s.a.stub, kind: pin.mode, state: s.state, snapshot_time: pin.history.snapshot_time, hours_before_kickoff: h, commence_minus_start_minutes: off });
    lines.push(`  ${s.state}  ${s.a.stub} -> ${s.a.twin}  ${pin.mode}  ${pin.history.id} (${h} h before kickoff, vendor start ${off} min from the twin's)`);
  }
  if (mode === 'plan') {
    lines.push(`plan only: ${present.length} pairs validated against the live archive; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, states: states.map((s) => ({ stub: s.a.stub, state: s.state, kind: PINNED[s.a.stub].mode })), hours, refsBefore, sportBefore } };
  }
  let repointed = 0;
  let deleted = 0;
  const failed = (what) => ({ code: 1, lines: [...lines, `FAILED: ${what}`], artifact: { mode, applied: true, repointed, deleted, refsBefore, sportBefore } });
  // where a pair's row must be after the writes: moved onto the twin when this run moves it, else exactly where it was
  const expectHist = (state, pin, before) => (state === 'REPOINT-THEN-DELETE' ? { ...before, game_id: pin.twin } : before);
  for (const { a, state } of present) {
    const pin = PINNED[a.stub];
    const twinBefore = rows.get(a.twin);
    const histBefore = histById.get(pin.history.id);
    if (state === 'REPOINT-THEN-DELETE') {
      const moved = await deps.repoint(repointStatement(a.stub, a.twin));
      lines.push(`${pin.history.id}: the repoint to ${a.twin} changed ${moved} rows`);
      if (moved !== 1) return failed(`the repoint of ${pin.history.id} changed ${moved} rows, 1 expected`);
      repointed++;
      const [hMid] = await deps.historyById([pin.history.id]);
      if (hMid === undefined || stable(hMid) !== stable(expectHist(state, pin, histBefore))) return failed(`${pin.history.id} is not the audited row on ${a.twin} after the repoint`);
      const [twinMid] = await deps.rowsOf([a.twin]);
      if (twinMid === undefined || stable(twinMid) !== stable(twinBefore)) return failed(`${a.twin} is gone or changed during the repoint`);
      if ((await deps.existing([a.stub])).size !== 1) return failed(`${a.stub} is gone after the repoint, which should not have touched it`);
    }
    const changes = await deps.del(deleteStatement(a.stub, a.twin));
    lines.push(`${a.stub}: the DELETE changed ${changes} rows`);
    if (changes !== 1) return failed(`the DELETE of ${a.stub} changed ${changes} rows, 1 expected`);
    deleted++;
    if ((await deps.existing([a.stub])).size !== 0) return failed(`${a.stub} still exists after the DELETE`);
    const [twinAfter] = await deps.rowsOf([a.twin]);
    if (twinAfter === undefined || stable(twinAfter) !== stable(twinBefore)) return failed(`${a.twin} is gone or changed after the DELETE`);
    const [hAfter] = await deps.historyById([pin.history.id]);
    if (hAfter === undefined || stable(hAfter) !== stable(expectHist(state, pin, histBefore))) return failed(`${pin.history.id} is not where a ${pin.mode} pair's row ends up after the DELETE`);
  }
  const sportAfter = await deps.sportCount();
  if (sportAfter !== sportBefore - deleted) return failed(`${SPORT_LABEL} rows went from ${sportBefore} to ${sportAfter}, a fall of ${sportBefore - sportAfter}, not ${deleted}`);
  const presentHistIds = present.map((s) => PINNED[s.a.stub].history.id);
  const histAfter = await deps.historyById(presentHistIds);
  const wantAfter = present.map((s) => stable(expectHist(s.state, PINNED[s.a.stub], histById.get(PINNED[s.a.stub].history.id)))).sort().join('|');
  if (histAfter.map(stable).sort().join('|') !== wantAfter) return failed('an odds_history row of the pairs written is not where its kind puts it, or changed in a column other than game_id');
  const twinHistAfter = await deps.historyOn(twinIds);
  const wantTwinHist = [...onTwins, ...present.filter((s) => s.state === 'REPOINT-THEN-DELETE').map((s) => ({ ...histById.get(PINNED[s.a.stub].history.id), game_id: s.a.twin }))].map(stable).sort().join('|');
  if (twinHistAfter.map(stable).sort().join('|') !== wantTwinHist) return failed('the odds_history rows that name the twins are not the ones before plus the moved rows');
  const refsAfter = await deps.refCounts(presentIds);
  lines.push(`read-back: ${repointed} history rows moved onto their twin and ${deleted} stubs deleted; every twin is unchanged; ${SPORT_LABEL} rows ${sportBefore} -> ${sportAfter}; the other ${presentHistIds.length - repointed} history rows are where they were`);
  lines.push(`rows in other tables that name the deleted ids (game_id), after: ${Object.keys(refsAfter).map((t) => `${t} ${refsAfter[t]}`).join(', ')} (not touched)`);
  lines.push(`applied: ${repointed} history rows repointed, ${deleted} stubs deleted; backup ${backupPath}`);
  return { code: 0, lines, artifact: { mode, applied: true, repointed, deleted, hours, refsBefore, refsAfter, sportBefore, sportAfter } };
}

async function call(relay, secret, q) {
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON`); }
  if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);
  return body;
}

/** The only writes this script sends: the repoint and the two DELETEs, by exact text, for a pinned pair, with every parameter the pin says. Answers the change count. */
export async function write(relay, secret, q) {
  // every id is BOUND, never written into the SQL, and every param must equal a value the pin gives, so a text that is not one of the three and a param that is not the pinned one both end in a refusal
  let ok = false;
  if (Array.isArray(q.params)) {
    if (q.sql === REPOINT_SQL && q.params.length === 10) {
      const [tw, hid, stub, tw2, nid, tw3, s2, s3, s4, day] = q.params;
      const pin = Object.hasOwn(PINNED, stub) ? PINNED[stub] : undefined;
      ok = pin !== undefined && pin.mode === 'repoint' && tw === pin.twin && tw2 === tw && tw3 === tw && s2 === stub && s3 === stub && s4 === stub && hid === pin.history.id && nid === newStyleId(stub, tw, hid) && day === pin.twin_date;
    } else if ((q.sql === DELETE_AFTER_SQL || q.sql === DELETE_LEAVE_SQL) && q.params.length === 4) {
      const [stub, tw, hid, where] = q.params;
      const pin = Object.hasOwn(PINNED, stub) ? PINNED[stub] : undefined;
      ok = pin !== undefined && tw === pin.twin && hid === pin.history.id && (q.sql === DELETE_AFTER_SQL ? pin.mode === 'repoint' && where === tw : pin.mode === 'leave' && where === stub);
    }
  }
  if (!ok) throw new Error('the only writes this script sends are the repoints and the guarded DELETEs that repointStatement and deleteStatement build');
  const body = await call(relay, secret, q);
  const changes = body.meta === null || body.meta === undefined ? undefined : body.meta.changes;
  if (!Number.isInteger(changes)) throw new Error('the write did not answer an integer change count');
  return changes;
}

export function liveDepsRepoint(relay, secret) {
  const byColumn = async (column, ids) => {
    const out = [];
    for (const part of chunks(ids, 40)) out.push(...await select(relay, secret, { sql: `SELECT * FROM odds_history WHERE ${column} IN (${marks(part.length)})`, params: part }));
    return out;
  };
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
    historyById: (ids) => byColumn('id', ids),
    progressDays: async (days) => {
      const out = [];
      for (const part of chunks(days, 40)) out.push(...(await select(relay, secret, { sql: `SELECT date FROM odds_backfill_progress WHERE date IN (${marks(part.length)})`, params: part })).map((r) => r.date));
      return out;
    },
    historyOn: (gameIds) => byColumn('game_id', gameIds),
    evidence: async (approved) => (await checkAll(approved.map((a) => ({ stub: a.stub, twin: a.twin, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to) => readWindow(relay, secret, table, from, to))).results,
    repoint: (q) => write(relay, secret, q),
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
  const backupPath = `outbox/apply-cross-date-stub-history-repoint-delete-backup-${mode}-${stamp}.json`;
  const res = await run({ record, mode, confirm: arg('--confirm-count'), backupPath, deps: liveDepsRepoint(relay, secret) });
  for (const l of res.lines) console.log(l);
  fs.writeFileSync(`outbox/apply-cross-date-stub-history-repoint-delete-${mode}-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), code: res.code, lines: res.lines, ...res.artifact }, null, 2));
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
  const tmp = fs.mkdtempSync('/tmp/apply-history-repoint-delete-');
  const bk = (name) => `${tmp}/${name}.json`;
  const SECRET = 'test-secret';
  const ALLOWED = ['regular_season_games', 'postseason_games', 'briefs', 'odds_history', 'game_thread_notes', 'odds_backfill_progress', 'change_log'];
  const COLS = ['id', 'sport', 'league', 'date', 'home', 'away', 'home_score', 'away_score', 'venue', 'streams', 'note', 'tags', 'crew', 'local_note', 'created_at', 'opening_odds', 'closing_odds', 'drama_peak', 'drama_arc', 'espn_event_id', 'went_to_ot', 'finalized_at', 'start_time', 'importance', 'inplay_odds', 'bsd_event_id', 'home_team_id', 'away_team_id', 'phase'];
  const HCOLS = ['id', 'game_id', 'sport', 'date', 'home_team', 'away_team', 'commence_time', 'home_ml', 'away_ml', 'draw_ml', 'over_under', 'over_price', 'under_price', 'bookmaker', 'snapshot_time', 'snapshot_type', 'created_at'];
  // the 21 pairs as the production archive held them on 2026-12-19 (D1 connector, SELECT only), typed here independently of PINNED: the club spellings on each side (the history row's own names too:
  // "CF Montreal", "St. Louis City SC", "Columbus Crew SC"), the twin's kickoff, the vendor's commence_time, the ESPN id, the history row, and the kind. own: the twin already holds a history row of its own.
  const PAIRS = [
    { stub: '2026-07-31-mls-cin-sj', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_cincinnati_sanjose', td: '2026-08-01', st: '2026-08-02T01:46Z', th: 'Cincinnati', ta: 'San Jose', sh: 'FC Cincinnati', sa: 'San Jose Earthquakes', espn: '761700', hist: '2026-07-31-mls-cin-sj_betmgm_close', hb: 'betmgm', hs: '2026-07-31T23:54:53Z', ht: 'FC Cincinnati', hat: 'San Jose Earthquakes', ct: '2026-08-01T23:30:00Z', mode: 'repoint' },
    { stub: '2026-07-31-mls-mtl-ne', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_cfmontral_newengland', td: '2026-08-01', st: '2026-08-01T23:30Z', th: 'CF Montréal', ta: 'New England', sh: 'CF Montréal', sa: 'New England Revolution', espn: '761697', hist: '2026-07-31-mls-mtl-ne_betmgm_close', hb: 'betmgm', hs: '2026-07-31T23:54:53Z', ht: 'CF Montreal', hat: 'New England Revolution', ct: '2026-08-01T23:30:00Z', mode: 'repoint' },
    { stub: '2026-08-15-mls-atx-dal', sd: '2026-08-15', twin: 'MLS_2026-08-16_austin_dallas', td: '2026-08-16', st: '2026-08-17T00:30Z', th: 'Austin', ta: 'Dallas', sh: 'Austin FC', sa: 'FC Dallas', espn: '761717', hist: '2026-08-15-mls-atx-dal_fanduel_close', hb: 'fanduel', hs: '2026-08-15T23:54:59Z', ht: 'Austin FC', hat: 'FC Dallas', ct: '2026-08-17T00:30:00Z', mode: 'repoint' },
    { stub: '2026-08-15-mls-sea-van', sd: '2026-08-15', twin: 'MLS_2026-08-16_seattle_vancouver', td: '2026-08-16', st: '2026-08-17T02:30Z', th: 'Seattle', ta: 'Vancouver', sh: 'Seattle Sounders FC', sa: 'Vancouver Whitecaps FC', espn: '761724', hist: '2026-08-15-mls-sea-van_fanduel_close', hb: 'fanduel', hs: '2026-08-15T23:54:59Z', ht: 'Seattle Sounders FC', hat: 'Vancouver Whitecaps FC', ct: '2026-08-17T02:30:00Z', mode: 'repoint' },
    { stub: '2026-08-29-mls-stl-dal', sd: '2026-08-29', twin: 'MLS_2026-08-30_stlouis_dallas', td: '2026-08-30', st: '2026-08-30T23:00Z', th: 'St. Louis', ta: 'Dallas', sh: 'St. Louis CITY SC', sa: 'FC Dallas', espn: '761769', hist: '2026-08-29-mls-stl-dal_betrivers_close', hb: 'betrivers', hs: '2026-08-29T23:55:08Z', ht: 'St. Louis City SC', hat: 'FC Dallas', ct: '2026-08-30T23:00:00Z', mode: 'repoint' },
    { stub: '2026-09-04-mls-atx-sj', sd: '2026-09-04', twin: 'MLS_2026-09-05_e761778', td: '2026-09-05', st: '2026-09-06T00:30Z', th: 'Austin', ta: 'San Jose', sh: 'Austin FC', sa: 'San Jose Earthquakes', espn: '761778', hist: '2026-09-04-mls-atx-sj_mybookieag_close', hb: 'mybookieag', hs: '2026-09-04T23:55:27Z', ht: 'Austin FC', hat: 'San Jose Earthquakes', ct: '2026-09-06T00:30:00Z', mode: 'repoint' },
    { stub: '2026-09-04-mls-dal-skc', sd: '2026-09-04', twin: 'MLS_2026-09-05_e761779', td: '2026-09-05', st: '2026-09-06T00:30Z', th: 'Dallas', ta: 'Kansas City', sh: 'FC Dallas', sa: 'Sporting Kansas City', espn: '761779', hist: '2026-09-04-mls-dal-skc_mybookieag_close', hb: 'mybookieag', hs: '2026-09-04T23:55:27Z', ht: 'FC Dallas', hat: 'Sporting Kansas City', ct: '2026-09-06T00:30:00Z', mode: 'repoint' },
    { stub: '2026-09-04-mls-la-ne', sd: '2026-09-04', twin: 'MLS_2026-09-05_e761782', td: '2026-09-05', st: '2026-09-06T01:30Z', th: 'LA Galaxy', ta: 'New England', sh: 'LA Galaxy', sa: 'New England Revolution', espn: '761782', hist: '2026-09-04-mls-la-ne_mybookieag_close', hb: 'mybookieag', hs: '2026-09-04T23:55:27Z', ht: 'LA Galaxy', hat: 'New England Revolution', ct: '2026-09-06T01:30:00Z', mode: 'repoint' },
    { stub: '2026-09-04-mls-phi-mtl', sd: '2026-09-04', twin: 'MLS_2026-09-05_e761772', td: '2026-09-05', st: '2026-09-05T23:30Z', th: 'Philadelphia', ta: 'CF Montréal', sh: 'Philadelphia Union', sa: 'CF Montréal', espn: '761772', hist: '2026-09-04-mls-phi-mtl_mybookieag_close', hb: 'mybookieag', hs: '2026-09-04T23:55:27Z', ht: 'Philadelphia Union', hat: 'CF Montreal', ct: '2026-09-05T23:30:00Z', mode: 'repoint' },
    { stub: '2026-09-04-mls-por-min', sd: '2026-09-04', twin: 'MLS_2026-09-05_e761783', td: '2026-09-05', st: '2026-09-06T02:30Z', th: 'Portland', ta: 'Minnesota', sh: 'Portland Timbers', sa: 'Minnesota United FC', espn: '761783', hist: '2026-09-04-mls-por-min_mybookieag_close', hb: 'mybookieag', hs: '2026-09-04T23:55:27Z', ht: 'Portland Timbers', hat: 'Minnesota United FC', ct: '2026-09-06T02:30:00Z', mode: 'repoint' },
    { stub: '2026-09-04-mls-van-stl', sd: '2026-09-04', twin: 'MLS_2026-09-05_e761784', td: '2026-09-05', st: '2026-09-06T02:30Z', th: 'Vancouver', ta: 'St. Louis', sh: 'Vancouver Whitecaps FC', sa: 'St. Louis CITY SC', espn: '761784', hist: '2026-09-04-mls-van-stl_fanduel_close', hb: 'fanduel', hs: '2026-09-04T23:55:24Z', ht: 'Vancouver Whitecaps FC', hat: 'St. Louis City SC', ct: '2026-09-06T02:30:00Z', mode: 'repoint' },
    { stub: '2026-09-12-mls-sd-phi', sd: '2026-09-12', twin: 'MLS_2026-09-13_e761814', td: '2026-09-13', st: '2026-09-14T01:00Z', th: 'San Diego', ta: 'Philadelphia', sh: 'San Diego FC', sa: 'Philadelphia Union', espn: '761814', hist: '2026-09-12-mls-sd-phi_betrivers_close', hb: 'betrivers', hs: '2026-09-12T23:54:47Z', ht: 'San Diego FC', hat: 'Philadelphia Union', ct: '2026-09-14T01:00:00Z', mode: 'repoint' },
    { stub: '2026-09-12-mls-van-atx', sd: '2026-09-12', twin: 'MLS_2026-09-13_e761813', td: '2026-09-13', st: '2026-09-13T22:30Z', th: 'Vancouver', ta: 'Austin', sh: 'Vancouver Whitecaps FC', sa: 'Austin FC', espn: '761813', hist: '2026-09-12-mls-van-atx_betrivers_close', hb: 'betrivers', hs: '2026-09-12T23:54:47Z', ht: 'Vancouver Whitecaps FC', hat: 'Austin FC', ct: '2026-09-13T22:30:00Z', mode: 'repoint' },
    { stub: '2026-09-18-mls-dc-clt', sd: '2026-09-18', twin: 'MLS_2026-09-19_e761819', td: '2026-09-19', st: '2026-09-19T23:30Z', th: 'D.C. United', ta: 'Charlotte', sh: 'D.C. United', sa: 'Charlotte FC', espn: '761819', hist: '2026-09-18-mls-dc-clt_betrivers_close', hb: 'betrivers', hs: '2026-09-18T23:55:28Z', ht: 'D.C. United', hat: 'Charlotte FC', ct: '2026-09-19T23:30:00Z', mode: 'leave', own: true },
    { stub: '2026-09-18-mls-mtl-clb', sd: '2026-09-18', twin: 'MLS_2026-09-19_e761818', td: '2026-09-19', st: '2026-09-19T23:30Z', th: 'CF Montréal', ta: 'Columbus', sh: 'CF Montréal', sa: 'Columbus Crew', espn: '761818', hist: '2026-09-18-mls-mtl-clb_betrivers_close', hb: 'betrivers', hs: '2026-09-18T23:55:28Z', ht: 'CF Montreal', hat: 'Columbus Crew SC', ct: '2026-09-19T23:30:00Z', mode: 'leave', own: true },
    { stub: '2026-09-18-mls-ne-orl', sd: '2026-09-18', twin: 'MLS_2026-09-19_e761816', td: '2026-09-19', st: '2026-09-19T23:30Z', th: 'New England', ta: 'Orlando', sh: 'New England Revolution', sa: 'Orlando City', espn: '761816', hist: '2026-09-18-mls-ne-orl_betrivers_close', hb: 'betrivers', hs: '2026-09-18T23:55:28Z', ht: 'New England Revolution', hat: 'Orlando City SC', ct: '2026-09-19T23:30:00Z', mode: 'leave', own: true },
    { stub: '2026-09-18-mls-sj-lafc', sd: '2026-09-18', twin: 'MLS_2026-09-19_e761817', td: '2026-09-19', st: '2026-09-19T23:30Z', th: 'San Jose', ta: 'LAFC', sh: 'San Jose Earthquakes', sa: 'Los Angeles Football Club', espn: '761817', hist: '2026-09-18-mls-sj-lafc_betrivers_close', hb: 'betrivers', hs: '2026-09-18T23:55:28Z', ht: 'San Jose Earthquakes', hat: 'Los Angeles FC', ct: '2026-09-19T23:30:00Z', mode: 'repoint' },
    { stub: '2026-09-26-mls-clb-mia', sd: '2026-09-26', twin: 'MLS_2026-09-27_e761844', td: '2026-09-27', st: '2026-09-27T23:00Z', th: 'Columbus', ta: 'Miami', sh: 'Columbus Crew', sa: 'Inter Miami CF', espn: '761844', hist: '2026-09-26-mls-clb-mia_mybookieag_close', hb: 'mybookieag', hs: '2026-09-26T23:53:57Z', ht: 'Columbus Crew SC', hat: 'Inter Miami CF', ct: '2026-09-27T23:00:00Z', mode: 'leave', own: true },
    { stub: '2026-10-10-mls-stl-la', sd: '2026-10-10', twin: 'MLS_2026-10-11_e761859', td: '2026-10-11', st: '2026-10-11T23:00Z', th: 'St. Louis', ta: 'LA Galaxy', sh: 'St. Louis CITY SC', sa: 'LA Galaxy', espn: '761859', hist: '2026-10-10-mls-stl-la_fanduel_close', hb: 'fanduel', hs: '2026-10-10T23:55:30Z', ht: 'St. Louis City SC', hat: 'LA Galaxy', ct: '2026-10-11T23:00:00Z', mode: 'leave', own: true },
    { stub: '2026-10-31-mls-atl-tor', sd: '2026-10-31', twin: 'MLS_2026-11-01_e761931', td: '2026-11-01', st: '2026-11-01T21:30Z', th: 'Atlanta', ta: 'Toronto', sh: 'Atlanta United', sa: 'Toronto FC', espn: '761931', hist: '2026-10-31-mls-atl-tor_betrivers_close', hb: 'betrivers', hs: '2026-10-31T23:54:56Z', ht: 'Atlanta United FC', hat: 'Toronto FC', ct: '2026-11-01T21:30:00Z', mode: 'repoint' },
    { stub: '2026-10-31-mls-van-sea', sd: '2026-10-31', twin: 'MLS_2026-11-01_e761927', td: '2026-11-01', st: '2026-11-01T20:30Z', th: 'Vancouver', ta: 'Seattle', sh: 'Vancouver Whitecaps FC', sa: 'Seattle Sounders FC', espn: '761927', hist: '2026-10-31-mls-van-sea_betrivers_close', hb: 'betrivers', hs: '2026-10-31T23:54:56Z', ht: 'Vancouver Whitecaps FC', hat: 'Seattle Sounders FC', ct: '2026-11-01T20:30:00Z', mode: 'repoint' },
  ];
  // asserted before any fixture is built from PINNED, so a pin that is not one of these 21 fails here and not as a crash further down
  eq('the pinned stubs are exactly the 21 typed here, nothing more and nothing less', Object.keys(PINNED).sort(), PAIRS.map((p) => p.stub).sort());
  const pairBy = (stub) => PAIRS.find((p) => p.stub === stub);
  const REPO = PAIRS.filter((p) => p.mode === 'repoint');
  const LEAVE = PAIRS.filter((p) => p.mode === 'leave');
  const nid = (p) => `${p.twin}_${p.hb}_close`;
  const stubBlob = (p, c) => `{"source":"stub-${c}","captured_at":"${p.hs}","moneyline":{"home":100,"away":200},"for":"${p.stub}"}`;
  const twinBlob = (p, c) => `{"source":"twin-${c}","captured_at":"${p.td}T10:00:00Z","moneyline":{"home":101,"away":201},"for":"${p.twin}"}`;
  const stubRow = (p) => ({ id: p.stub, sport: 'MLS', league: null, date: p.sd, home: p.sh, away: p.sa, created_at: '2026-06-30 17:13:26', opening_odds: stubBlob(p, 'opening_odds'), closing_odds: stubBlob(p, 'closing_odds') });
  const twinRow = (p) => ({ id: p.twin, sport: 'MLS', league: 'MLS', date: p.td, home: p.th, away: p.ta, home_score: 2, away_score: 1, venue: 'Some Park', streams: 'Apple TV', created_at: `${p.td} 10:00:15`, espn_event_id: p.espn, start_time: p.st, finalized_at: '2026-08-02 04:40:03', bsd_event_id: '5177', opening_odds: twinBlob(p, 'opening_odds'), closing_odds: twinBlob(p, 'closing_odds') });
  const histRow = (p) => ({ id: p.hist, game_id: p.stub, sport: 'MLS', date: p.sd, home_team: p.ht, away_team: p.hat, commence_time: p.ct, home_ml: 2.1, away_ml: 3.1, draw_ml: 3.6, over_under: null, over_price: null, under_price: null, bookmaker: p.hb, snapshot_time: p.hs, snapshot_type: 'close', created_at: '2026-08-01 11:18:52' });
  const ownRow = (p) => ({ ...histRow(p), id: `own-${p.espn}`, game_id: p.twin, date: p.td, bookmaker: 'draftkings', snapshot_time: new Date(Date.parse(p.st) + 70 * 60000).toISOString().replace('.000Z', 'Z'), created_at: '2026-09-20 11:18:52' });
  const miaStub = { id: '2026-07-31-mls-mia-clb', sport: 'MLS', league: null, date: '2026-07-31', home: 'Inter Miami CF', away: 'Columbus Crew', created_at: '2026-06-30 17:13:26' };
  const miaTwin = { id: 'FIFA World Cup 2026_2026-08-01_miami_columbus', sport: 'MLS', league: 'MLS', date: '2026-08-01', home: 'Miami', away: 'Columbus', home_score: 2, away_score: 2, venue: 'Nu Stadium', created_at: '2026-08-01 10:00:14', espn_event_id: '761701', start_time: '2026-08-02T00:10Z', finalized_at: '2026-08-02 02:15:03' };
  const DAYS = [...new Set(PAIRS.map((p) => p.td))].sort();
  // a real SQLite behind a stub of the relay's /d1/execute (same table check, same bind, same meta.changes); `o` switches failures on
  const mkWorld = async (o = {}) => {
    const db = new DatabaseSync(':memory:');
    for (const t of ['regular_season_games', 'postseason_games']) db.exec(`CREATE TABLE ${t} (${COLS.map((c) => (c === 'id' ? 'id TEXT PRIMARY KEY' : c)).join(', ')})`);
    for (const t of ['briefs', 'game_thread_notes']) db.exec(`CREATE TABLE ${t} (game_id TEXT)`);
    db.exec(`CREATE TABLE odds_history (${HCOLS.map((c) => (c === 'id' ? 'id TEXT PRIMARY KEY' : c)).join(', ')})`);
    db.exec('CREATE TABLE odds_backfill_progress (date TEXT PRIMARY KEY, processed INTEGER)');
    db.exec('CREATE TABLE change_log (id INTEGER PRIMARY KEY, game_id TEXT, source TEXT, field TEXT, old_value TEXT, new_value TEXT, ts TEXT, consumed INTEGER)');
    const insInto = (t, row) => { const cols = Object.keys(row); db.prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => row[c])); };
    const ins = (row) => insInto('regular_season_games', row);
    for (const p of PAIRS) { ins(stubRow(p)); ins(twinRow(p)); insInto('odds_history', histRow(p)); if (p.own === true) insInto('odds_history', ownRow(p)); }
    for (const d of DAYS) insInto('odds_backfill_progress', { date: d, processed: 1 });
    ins(miaStub); ins(miaTwin);
    for (let i = 0; i < 60; i++) ins({ id: `noise-mls-${i}`, sport: 'MLS', league: 'MLS', date: `2026-05-${String(1 + (i % 28)).padStart(2, '0')}`, home: `Noise Home ${i}`, away: `Noise Away ${i}`, espn_event_id: `9${i}`, start_time: `2026-05-${String(1 + (i % 28)).padStart(2, '0')}T23:00Z`, created_at: '2026-05-01 10:00:00' });
    for (let i = 0; i < 20; i++) ins({ id: `noise-nba-${i}`, sport: 'NBA', league: 'NBA', date: '2026-05-02', home: `Hawks${i}`, away: `Celtics${i}`, espn_event_id: `8${i}`, created_at: '2026-05-01 10:00:00' });
    db.prepare('INSERT INTO change_log (game_id, source, field, old_value, new_value, ts, consumed) VALUES (?,?,?,?,?,?,0)').run(PAIRS[0].stub, 'odds_backfill', 'closing_odds', null, stubBlob(PAIRS[0], 'closing_odds'), '2026-08-01T11:18:52Z');
    const w = { db, sent: [], failNth: o.failNth ?? 0, badMeta: o.badMeta === true, writesSeen: 0 };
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
        if (!/^SELECT/i.test(j.sql.trim()) && w.failNth > 0 && ++w.writesSeen === w.failNth) return send(500, { ok: false, error: 'injected' });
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
    w.deps = liveDepsRepoint(w.relay, SECRET);
    w.close = () => new Promise((r) => server.close(r));
    w.writes = () => w.sent.filter((q) => !/^SELECT/i.test(q.sql.trim()));
    w.dump = () => JSON.stringify(ALLOWED.map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map((r) => ({ ...r }))));
    w.row = (id) => { const r = db.prepare('SELECT * FROM regular_season_games WHERE id = ?').get(id); return r === undefined ? undefined : { ...r }; };
    w.set = (id, cols) => { const k = Object.keys(cols); db.prepare(`UPDATE regular_season_games SET ${k.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...k.map((c) => cols[c]), id); };
    w.setHist = (id, cols) => { const k = Object.keys(cols); db.prepare(`UPDATE odds_history SET ${k.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...k.map((c) => cols[c]), id); };
    w.hist = (id) => { const r = db.prepare('SELECT * FROM odds_history WHERE id = ?').get(id); return r === undefined ? undefined : { ...r }; };
    w.histOn = (gameId) => db.prepare('SELECT * FROM odds_history WHERE game_id = ? ORDER BY id').all(gameId).map((r) => ({ ...r }));
    w.histAll = () => JSON.stringify(db.prepare('SELECT * FROM odds_history ORDER BY id').all().map((r) => ({ ...r })));
    w.mlsCount = () => Number(db.prepare("SELECT COUNT(*) AS n FROM regular_season_games WHERE sport = 'MLS'").get().n);
    w.count = (t) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n);
    return w;
  };

  // ---- the record is what the REAL planner says about the pristine world (the odds_history rows still count there, so the 21 are HOLD): the plan rows have the planner's own shape
  const pristine = await mkWorld();
  const plan0 = await val(() => liveDeps(pristine.relay, SECRET).livePlan());
  const aside0 = await val(() => pristine.deps.livePlan());
  const record = { ts: 'x', sport: SPORT_LABEL, wrote_nothing: true, rows: plan0.rows ?? [] };
  await pristine.close();
  const pinnedOf = (rows) => rows.filter((r) => PAIRS.some((p) => p.stub === r.stub));
  eq('the real planner, on the fixture, holds all 21 for their odds_history row and nothing else', pinnedOf(record.rows).map((r) => [r.action, r.reason, r.relation, r.refs.briefs, r.refs.odds_history, r.refs.game_thread_notes]).every((x) => JSON.stringify(x) === JSON.stringify(['HOLD', RECORDED_REASON, RELATION, 0, 1, 0])), true);
  eq('...exactly 21 of them', pinnedOf(record.rows).length, EXPECT);
  eq('...and says DELETE for the unapproved Miami stub', record.rows.filter((r) => r.action === 'DELETE').map((r) => r.stub), [miaStub.id]);
  eq('with the odds_history references set aside the real planner says DELETE for each of the 21, relation before, one stub on each twin', pinnedOf(aside0.rows ?? []).map((r) => [r.action, r.relation, r.stubs_on_this_twin]).every((x) => JSON.stringify(x) === JSON.stringify(['DELETE', RELATION, 1])), true);
  eq('...21 rows of the 21', pinnedOf(aside0.rows ?? []).length, EXPECT);
  eq('...and the unapproved Miami stub is still DELETE', (aside0.rows ?? []).filter((r) => r.action === 'DELETE' && !PAIRS.some((p) => p.stub === r.stub)).map((r) => r.stub), [miaStub.id]);

  // ---- approvedRows
  const ORDER = valSync(() => approvedRows(record).map((r) => r.stub));
  eq('approvedRows: the 21, in plan order', ORDER, pinnedOf(record.rows).map((r) => r.stub));
  const row0 = pinnedOf(record.rows)[0];
  eq('approvedRows: a postseason row of a pinned stub is not one of the 21', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...row0, table: 'postseason_games' }] }).length), EXPECT);
  eq('approvedRows: a row of an unpinned stub is not one of the 21', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...row0, stub: 'x-extra', twin: 'x-extra-twin' }] }).length), EXPECT);
  eq('approvedRows: the Miami DELETE row is not one of the 21', valSync(() => approvedRows(record).some((r) => r.stub === miaStub.id)), false);
  eq('approvedRows: a stub that is an Object.prototype key is not pinned', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...row0, stub: 'constructor' }] }).length), EXPECT);
  eq('approvedRows: 20 rows is not 21', await threw(() => approvedRows({ ...record, rows: record.rows.filter((r) => r.stub !== PAIRS[0].stub) })), `the approved record holds ${EXPECT - 1} rows of the pinned stubs, ${EXPECT} expected`);
  eq('approvedRows: 22 rows is not 21', await threw(() => approvedRows({ ...record, rows: [...record.rows, { ...row0 }] })), `the approved record holds ${EXPECT + 1} rows of the pinned stubs, ${EXPECT} expected`);
  eq('approvedRows: a record that is not a plan is refused', await threw(() => approvedRows({ ...record, wrote_nothing: false })), 'the approved record does not say wrote_nothing: true, so it is not a plan');
  eq('approvedRows: another sport is refused', await threw(() => approvedRows({ ...record, sport: 'NBA' })), 'the approved record is for "NBA", not MLS');
  eq('approvedRows: no rows at all is refused', await threw(() => approvedRows({ wrote_nothing: true, sport: SPORT_LABEL })), 'the approved record has no rows');
  eq('approvedRows: null is refused', await threw(() => approvedRows(null)), 'the approved record has no rows');
  const withRow = (stub, patch) => ({ ...record, rows: record.rows.map((r) => (r.stub === stub ? { ...r, ...patch } : r)) });
  eq('approvedRows: a repeated stub id is refused', await threw(() => approvedRows(withRow(PAIRS[1].stub, { stub: PAIRS[0].stub }))), 'the approved stub ids are not distinct');
  eq('approvedRows: two stubs on one twin are refused', await threw(() => approvedRows(withRow(PAIRS[1].stub, { twin: PAIRS[0].twin }))), 'two approved stubs share one twin, which this step does not resolve');
  eq('approvedRows: a twin in another table is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { twin_table: 'postseason_games' })))).includes('the approved twin is in postseason_games'), true);
  eq('approvedRows: a twin that is not the pinned twin is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { twin: 'FIFA World Cup 2026_other' })))).includes(`the pinned twin is ${PAIRS[0].twin}`), true);
  eq('approvedRows: a twin date that is not the pinned one is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { twin_date: '2026-08-02' })))).includes(`the pinned one ${PAIRS[0].td}`), true);
  eq('approvedRows: a row recorded as DELETE is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { action: 'DELETE' })))).includes('the approved record says DELETE'), true);
  eq('approvedRows: a HOLD for another reason is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { reason: 'pointed at by briefs 1' })))).includes('the approved record says HOLD (pointed at by briefs 1)'), true);
  eq('approvedRows: another relation is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { relation: 'after-utc' })))).includes('the approved relation is after-utc'), true);
  const refsOf = (patch) => ({ ...row0.refs, ...patch });
  const REFBAD = [{ briefs: 1 }, { game_thread_notes: 1 }, { odds_history: 2 }, { odds_history: 0 }];
  eq('approvedRows: references that are not briefs 0, game_thread_notes 0, odds_history 1 are refused, each on its own', REFBAD.map((patch) => valSync(() => approvedRows(withRow(row0.stub, { refs: refsOf(patch) })))), REFBAD.map(() => `THREW ${row0.stub}: the approved record does not say briefs 0, game_thread_notes 0 and odds_history 1`));
  eq('approvedRows: a row with no refs is refused', (await said(() => approvedRows(withRow(row0.stub, { refs: null })))).includes('does not say briefs 0'), true);
  const real = JSON.parse(fs.readFileSync(APPROVED_RECORD, 'utf8'));
  eq('the committed approved record gives exactly the 21 pinned stubs, each with its pinned twin', valSync(() => approvedRows(real).map((r) => [r.stub, r.twin]).sort()), Object.keys(PINNED).sort().map((s) => [s, PINNED[s].twin]));

  // ---- the pins
  eq('each pin has exactly a twin, a twin date, a history row and a kind', Object.values(PINNED).every((x) => Object.keys(x).sort().join() === 'history,mode,twin,twin_date'), true);
  eq('each pin names the twin, the twin date, the kind and the history row the production archive holds', PAIRS.map((p) => [PINNED[p.stub].twin === p.twin, PINNED[p.stub].twin_date === p.td, PINNED[p.stub].mode === p.mode, PINNED[p.stub].history.id === p.hist, PINNED[p.stub].history.bookmaker === p.hb, PINNED[p.stub].history.snapshot_time === p.hs]).every((x) => x.every((y) => y === true)), true);
  eq('16 pairs are repoint pairs and 5 are leave pairs, and a pair is a leave pair exactly when its twin has its own history row', [REPO.length, LEAVE.length, PAIRS.every((p) => (p.mode === 'leave') === (p.own === true))], [16, 5, true]);
  eq('the five leave pairs are the five twins named in the audit', LEAVE.map((p) => p.espn).sort(), ['761816', '761818', '761819', '761844', '761859']);
  eq('every history id is the stub id, the bookmaker and _close', PAIRS.every((p) => p.hist === `${p.stub}_${p.hb}_close`), true);
  eq('newStyleId: the twin id with the stub-style suffix, for each of the 21', PAIRS.map((p) => newStyleId(p.stub, p.twin, p.hist)), PAIRS.map((p) => `${p.twin}_${p.hb}_close`));
  eq('the 21 twins fall on nine days, and the fixture has a progress row for each', [DAYS, PAIRS.every((p) => PINNED[p.stub].twin_date === p.td)], [['2026-08-01', '2026-08-16', '2026-08-30', '2026-09-05', '2026-09-13', '2026-09-19', '2026-09-27', '2026-10-11', '2026-11-01'], true]);
  eq('hoursBefore: the cin-sj closing against the twin\'s delayed kickoff, and cin-sj against its vendor start', [hoursBefore('2026-07-31T23:54:53Z', '2026-08-02T01:46Z'), hoursBefore('2026-07-31T23:54:53Z', '2026-08-01T23:30:00Z')], [25.9, 23.6]);
  eq('hoursBefore: a capture after kickoff is negative', hoursBefore('2026-08-02T02:00:00Z', '2026-08-02T01:30Z'), -0.5);
  eq('the history row\'s vendor start is the twin\'s start_time for every pair but cin-sj, which is 136 minutes earlier (ESPN records a Start Delay)', PAIRS.map((p) => Math.round((Date.parse(p.ct) - Date.parse(p.st)) / 60000)).filter((m) => m !== 0), [-136]);

  // ---- the statements
  const rs = valSync(() => repointStatement(PAIRS[0].stub, PAIRS[0].twin));
  eq('repointStatement: the fixed text and the ten params: twin, row id, stub, twin, new-style id, twin, stub, stub, stub, the twin\'s day', [rs.sql === REPOINT_SQL, rs.params], [true, [PAIRS[0].twin, PAIRS[0].hist, PAIRS[0].stub, PAIRS[0].twin, nid(PAIRS[0]), PAIRS[0].twin, PAIRS[0].stub, PAIRS[0].stub, PAIRS[0].stub, PAIRS[0].td]]);
  eq('repointStatement: a stub that is not pinned is refused', await threw(() => repointStatement('x-extra', PAIRS[0].twin)), 'refusing to build a repoint for "x-extra", which is not pinned');
  eq('repointStatement: an Object.prototype key is not pinned', (await said(() => repointStatement('constructor', PAIRS[0].twin))).startsWith('refusing to build a repoint for "constructor"'), true);
  eq('repointStatement: a leave pair is refused', await threw(() => repointStatement(LEAVE[0].stub, LEAVE[0].twin)), `refusing to build a repoint for ${LEAVE[0].stub}: its history row stays where it is`);
  eq('repointStatement: another pair\'s twin is refused', (await said(() => repointStatement(PAIRS[0].stub, PAIRS[1].twin))).includes('not its pinned twin'), true);
  const da = valSync(() => deleteStatement(REPO[0].stub, REPO[0].twin));
  eq('deleteStatement: a repoint pair gets the after-text, the row on the twin', [da.sql === DELETE_AFTER_SQL, da.params], [true, [REPO[0].stub, REPO[0].twin, REPO[0].hist, REPO[0].twin]]);
  const dl = valSync(() => deleteStatement(LEAVE[0].stub, LEAVE[0].twin));
  eq('deleteStatement: a leave pair gets the leave-text, the row on the stub', [dl.sql === DELETE_LEAVE_SQL, dl.params], [true, [LEAVE[0].stub, LEAVE[0].twin, LEAVE[0].hist, LEAVE[0].stub]]);
  eq('deleteStatement: a stub that is not pinned is refused, and so is another pair\'s twin', [await threw(() => deleteStatement('x-extra', PAIRS[0].twin)), (await said(() => deleteStatement(PAIRS[0].stub, PAIRS[1].twin))).includes('not its pinned twin')], ['refusing to build a DELETE for "x-extra", which is not pinned', true]);
  eq('the three texts are three different texts', new Set([REPOINT_SQL, DELETE_AFTER_SQL, DELETE_LEAVE_SQL]).size, 3);
  eq('the repoint sets game_id only: SET game_id = ? and no other column', [REPOINT_SQL.startsWith('UPDATE odds_history SET game_id = ? WHERE id = ? AND game_id = ?'), (REPOINT_SQL.match(/ SET /g) ?? []).length, /SET [^W]*,/.test(REPOINT_SQL)], [true, 1, false]);
  eq('the repoint names the sport and the close type, and requires no row on the twin and a free new-style id', [REPOINT_SQL.includes("sport = 'MLS' AND snapshot_type = 'close'"), REPOINT_SQL.includes('NOT EXISTS (SELECT 1 FROM odds_history x WHERE x.game_id = ?)'), REPOINT_SQL.includes('NOT EXISTS (SELECT 1 FROM odds_history y WHERE y.id = ?)')], [true, true, true]);
  eq('the repoint requires both twin blobs, an ESPN id on the twin, a stub with none, no brief or note, and the progress row', [REPOINT_SQL.includes("k.espn_event_id IS NOT NULL AND k.espn_event_id <> ''") && REPOINT_SQL.includes("k.opening_odds IS NOT NULL AND k.opening_odds <> ''") && REPOINT_SQL.includes("k.closing_odds IS NOT NULL AND k.closing_odds <> ''"), REPOINT_SQL.includes("(g.espn_event_id IS NULL OR g.espn_event_id = '')") && REPOINT_SQL.includes("g.sport = 'MLS'"), REPOINT_SQL.includes('NOT EXISTS (SELECT 1 FROM briefs WHERE game_id = ?)') && REPOINT_SQL.includes('NOT EXISTS (SELECT 1 FROM game_thread_notes WHERE game_id = ?)'), REPOINT_SQL.includes('EXISTS (SELECT 1 FROM odds_backfill_progress p WHERE p.date = ?)')], [true, true, true, true]);
  eq('both DELETEs name the sport, the missing ESPN id, a twin holding both blobs and each blocking table', [DELETE_AFTER_SQL, DELETE_LEAVE_SQL].map((t) => [t.includes("sport = 'MLS'"), t.includes("(espn_event_id IS NULL OR espn_event_id = '')"), t.includes("t.opening_odds IS NOT NULL AND t.opening_odds <> ''") && t.includes("t.closing_odds IS NOT NULL AND t.closing_odds <> ''") && t.includes("t.espn_event_id IS NOT NULL AND t.espn_event_id <> ''") && t.includes("t.sport = 'MLS'"), ['briefs', 'game_thread_notes'].every((x) => t.includes(`NOT EXISTS (SELECT 1 FROM ${x} WHERE game_id = regular_season_games.id)`))]), [[true, true, true, true], [true, true, true, true]]);
  eq('the after-DELETE refuses a stub that still has a history row and wants the row on the twin; the leave-DELETE wants exactly one row on the stub and the audited one on it', [DELETE_AFTER_SQL.includes('NOT EXISTS (SELECT 1 FROM odds_history WHERE game_id = regular_season_games.id)') && DELETE_AFTER_SQL.includes('EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? AND h.game_id = ?)'), DELETE_LEAVE_SQL.includes('(SELECT COUNT(*) FROM odds_history WHERE game_id = regular_season_games.id) = 1') && DELETE_LEAVE_SQL.includes('EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? AND h.game_id = ?)') && !DELETE_LEAVE_SQL.includes('NOT EXISTS (SELECT 1 FROM odds_history')], [true, true]);

  // ---- the guards, by running them
  const g = await mkWorld();
  const P = PAIRS[0];
  const L = LEAVE[0];
  const rep = (p) => val(() => g.deps.repoint(repointStatement(p.stub, p.twin)));
  const delOf = (p) => val(() => g.deps.del(deleteStatement(p.stub, p.twin)));
  const kept = (id) => g.row(id) !== undefined;
  const insHist = (row) => { const k = Object.keys(row); g.db.prepare(`INSERT INTO odds_history (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((c) => row[c])); };
  const histBefore0 = g.hist(P.hist);
  g.setHist(P.hist, { game_id: 'elsewhere' });
  eq('REPOINT guard: a row that is no longer on the stub takes nothing (the old game_id is in the WHERE)', [await rep(P), g.hist(P.hist).game_id], [0, 'elsewhere']);
  g.setHist(P.hist, { game_id: P.stub });
  g.setHist(P.hist, { sport: 'NBA' });
  eq('REPOINT guard: a row that is not MLS is not moved', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.setHist(P.hist, { sport: 'MLS', snapshot_type: 'open' });
  eq('REPOINT guard: a row that is not a close is not moved', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.setHist(P.hist, { snapshot_type: 'close' });
  insHist({ ...ownRow(P), id: 'on-the-twin' });
  eq('REPOINT guard: a twin that already has a history row takes none', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.db.prepare('DELETE FROM odds_history WHERE id = ?').run('on-the-twin');
  insHist({ ...histRow(P), id: nid(P), game_id: 'elsewhere' });
  eq('REPOINT guard: a new-style id that is already a row blocks the move', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.db.prepare('DELETE FROM odds_history WHERE id = ?').run(nid(P));
  for (const [what, cols] of [['a twin with no opening_odds', { opening_odds: null }], ['a twin with an empty opening_odds', { opening_odds: '' }], ['a twin with no closing_odds', { closing_odds: null }], ['a twin with an empty closing_odds', { closing_odds: '' }], ['a twin with no ESPN id', { espn_event_id: null }], ['a twin with an empty-string ESPN id', { espn_event_id: '' }], ['a twin that is not MLS', { sport: 'NBA' }]]) {
    const old = Object.fromEntries(Object.keys(cols).map((c) => [c, g.row(P.twin)[c]]));
    g.set(P.twin, cols);
    eq(`REPOINT guard: ${what} takes no row`, [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
    g.set(P.twin, old);
  }
  g.set(P.stub, { espn_event_id: '555' });
  eq('REPOINT guard: a stub that gained an ESPN id is not a stub', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.set(P.stub, { espn_event_id: null, sport: 'NBA' });
  eq('REPOINT guard: a stub that is not MLS is not moved', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.set(P.stub, { sport: 'MLS' });
  g.db.prepare('INSERT INTO briefs (game_id) VALUES (?)').run(P.stub);
  eq('REPOINT guard: a stub that a brief names is not moved', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.db.prepare('DELETE FROM briefs').run(); g.db.prepare('INSERT INTO game_thread_notes (game_id) VALUES (?)').run(P.stub);
  eq('REPOINT guard: a stub that game_thread_notes names is not moved', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.db.prepare('DELETE FROM game_thread_notes').run();
  g.db.prepare('DELETE FROM odds_backfill_progress WHERE date = ?').run(P.td);
  eq('REPOINT guard: a twin day with no progress row takes no row', [await rep(P), g.hist(P.hist).game_id], [0, P.stub]);
  g.db.prepare('INSERT INTO odds_backfill_progress (date, processed) VALUES (?, 1)').run(P.td);
  eq('REPOINT: another pair\'s twin is refused by the write layer before it is sent, and the row stays on the stub', [await val(() => g.deps.repoint({ sql: REPOINT_SQL, params: [PAIRS[3].twin, P.hist, P.stub, PAIRS[3].twin, newStyleId(P.stub, PAIRS[3].twin, P.hist), PAIRS[3].twin, P.stub, P.stub, P.stub, PAIRS[3].td] })), g.hist(P.hist).game_id], [`THREW ${'the only writes this script sends are the repoints and the guarded DELETEs that repointStatement and deleteStatement build'}`, P.stub]);
  g.set(P.stub, { espn_event_id: '' }); // an empty-string ESPN id is still no ESPN id: the stub is moved and deleted all the same
  const before0 = g.histAll();
  eq('REPOINT: with every guard true it moves exactly one row, changes game_id only and leaves the primary key and the date alone', [await rep(P), JSON.stringify({ ...g.hist(P.hist), game_id: P.stub }) === JSON.stringify(histBefore0), g.hist(P.hist).game_id, g.hist(P.hist).date], [1, true, P.twin, P.sd]);
  eq('REPOINT: the same repoint again changes nothing (the row is no longer on the stub)', [await rep(P), g.histOn(P.twin).map((h) => h.id)], [0, [P.hist]]);
  eq('REPOINT: no other history row changed', JSON.parse(g.histAll()).filter((h) => h.id !== P.hist).map((h) => JSON.stringify(h)).join('|'), JSON.parse(before0).filter((h) => h.id !== P.hist).map((h) => JSON.stringify(h)).join('|'));
  // the DELETE after a repoint
  g.db.prepare('INSERT INTO briefs (game_id) VALUES (?)').run(P.stub);
  eq('DELETE-AFTER guard: a stub that a brief names is kept', [await delOf(P), kept(P.stub)], [0, true]);
  g.db.prepare('DELETE FROM briefs').run(); g.db.prepare('INSERT INTO game_thread_notes (game_id) VALUES (?)').run(P.stub);
  eq('DELETE-AFTER guard: a stub that game_thread_notes names is kept', [await delOf(P), kept(P.stub)], [0, true]);
  g.db.prepare('DELETE FROM game_thread_notes').run();
  insHist({ ...histRow(P), id: 'second-on-stub' });
  eq('DELETE-AFTER guard: a stub that still has ANY history row is kept', [await delOf(P), kept(P.stub)], [0, true]);
  g.db.prepare('DELETE FROM odds_history WHERE id = ?').run('second-on-stub');
  g.setHist(P.hist, { game_id: 'elsewhere' });
  eq('DELETE-AFTER guard: the audited row not on the twin keeps the stub', [await delOf(P), kept(P.stub)], [0, true]);
  g.setHist(P.hist, { game_id: P.twin });
  for (const [what, cols, target] of [['a twin with no opening_odds', { opening_odds: null }, P.twin], ['a twin with an empty closing_odds', { closing_odds: '' }, P.twin], ['a twin with no ESPN id', { espn_event_id: null }, P.twin], ['a twin with an empty ESPN id', { espn_event_id: '' }, P.twin], ['a twin that is not MLS', { sport: 'NBA' }, P.twin], ['a stub that gained an ESPN id', { espn_event_id: '555' }, P.stub], ['a stub that is not MLS', { sport: 'NBA' }, P.stub]]) {
    const old = Object.fromEntries(Object.keys(cols).map((c) => [c, g.row(target)[c]]));
    g.set(target, cols);
    eq(`DELETE-AFTER guard: ${what} keeps the stub`, [await delOf(P), kept(P.stub)], [0, true]);
    g.set(target, old);
  }
  eq('DELETE-AFTER: another pair\'s twin is refused by the write layer before it is sent, and the stub stays', [await val(() => g.deps.del({ sql: DELETE_AFTER_SQL, params: [P.stub, PAIRS[3].twin, P.hist, P.twin] })), kept(P.stub)], [`THREW ${'the only writes this script sends are the repoints and the guarded DELETEs that repointStatement and deleteStatement build'}`, true]);
  const nBefore = g.mlsCount();
  eq('DELETE-AFTER: with every guard true it deletes exactly the one stub, once, and nothing else goes', [await delOf(P), g.row(P.stub), g.mlsCount(), await delOf(P)], [1, undefined, nBefore - 1, 0]);
  // the DELETE of a leave pair
  const gl = (id) => g.row(id);
  insHist({ id: 'extra-on-leave', game_id: L.stub, sport: 'MLS', snapshot_type: 'open', snapshot_time: '2026-01-01T00:00:00Z' });
  eq('DELETE-LEAVE guard: a stub with TWO history rows is kept', [await delOf(L), kept(L.stub)], [0, true]);
  g.db.prepare('DELETE FROM odds_history WHERE id = ?').run('extra-on-leave');
  g.setHist(L.hist, { game_id: L.twin });
  eq('DELETE-LEAVE guard: a stub whose audited row is no longer on it is kept (zero rows on the stub)', [await delOf(L), kept(L.stub)], [0, true]);
  g.setHist(L.hist, { game_id: L.stub });
  g.db.prepare('INSERT INTO briefs (game_id) VALUES (?)').run(L.stub);
  eq('DELETE-LEAVE guard: a stub that a brief names is kept', [await delOf(L), kept(L.stub)], [0, true]);
  g.db.prepare('DELETE FROM briefs').run(); g.db.prepare('INSERT INTO game_thread_notes (game_id) VALUES (?)').run(L.stub);
  eq('DELETE-LEAVE guard: a stub that game_thread_notes names is kept', [await delOf(L), kept(L.stub)], [0, true]);
  g.db.prepare('DELETE FROM game_thread_notes').run();
  for (const [what, cols, target] of [['a twin with no closing_odds', { closing_odds: null }, L.twin], ['a twin with an empty opening_odds', { opening_odds: '' }, L.twin], ['a twin with no ESPN id', { espn_event_id: null }, L.twin], ['a twin that is not MLS', { sport: 'NBA' }, L.twin], ['a stub that gained an ESPN id', { espn_event_id: '555' }, L.stub], ['a stub that is not MLS', { sport: 'NBA' }, L.stub]]) {
    const old = Object.fromEntries(Object.keys(cols).map((c) => [c, gl(target)[c]]));
    g.set(target, cols);
    eq(`DELETE-LEAVE guard: ${what} keeps the stub`, [await delOf(L), kept(L.stub)], [0, true]);
    g.set(target, old);
  }
  g.set(L.stub, { espn_event_id: '' });
  const nL = g.mlsCount();
  const leaveRowBefore = JSON.stringify(g.hist(L.hist));
  eq('DELETE-LEAVE: with every guard true it deletes exactly the one stub, once, and leaves its history row on the old id untouched', [await delOf(L), g.row(L.stub), g.mlsCount(), await delOf(L), JSON.stringify(g.hist(L.hist)) === leaveRowBefore], [1, undefined, nL - 1, 0, true]);
  await g.close();

  // ---- the write layer: only these statements, by exact text, with params the pins agree to
  const wl = await mkWorld();
  const sentBefore = () => wl.sent.length;
  const PW = (sql, params) => threw(() => write(wl.relay, SECRET, { sql, params }));
  const RP = repointStatement(P.stub, P.twin).params;
  const DA = deleteStatement(REPO[1].stub, REPO[1].twin);
  const DL = deleteStatement(L.stub, L.twin);
  const MSG = 'the only writes this script sends are the repoints and the guarded DELETEs that repointStatement and deleteStatement build';
  eq('write: an unguarded DELETE is refused before it is sent', [await PW('DELETE FROM regular_season_games', []), sentBefore()], [MSG, 0]);
  eq('write: a repoint text with something added is refused', [(await PW(`${REPOINT_SQL} OR 1=1`, RP)) !== null, sentBefore()], [true, 0]);
  eq('write: a DELETE text with something added is refused', [(await PW(`${DELETE_AFTER_SQL} OR 1=1`, DA.params)) !== null, (await PW(`${DELETE_LEAVE_SQL} OR 1=1`, DL.params)) !== null, sentBefore()], [true, true, 0]);
  eq('write: a repoint with nine or eleven params is refused', [(await PW(REPOINT_SQL, RP.slice(0, 9))) !== null, (await PW(REPOINT_SQL, [...RP, 'x'])) !== null, sentBefore()], [true, true, 0]);
  eq('write: a DELETE with three or five params is refused', [(await PW(DELETE_AFTER_SQL, DA.params.slice(0, 3))) !== null, (await PW(DELETE_LEAVE_SQL, [...DL.params, 'x'])) !== null, sentBefore()], [true, true, 0]);
  const swap = (arr, i, v) => arr.map((x, k) => (k === i ? v : x));
  const rpBad = [];
  for (let i = 0; i < RP.length; i++) rpBad.push((await PW(REPOINT_SQL, swap(RP, i, i === 9 ? '2020-01-01' : 'x-other'))) === MSG);
  eq('write: ...each of the ten refused with the one message', rpBad, RP.map(() => true));
  eq('write: ...and none was sent', sentBefore(), 0);
  eq('write: a repoint for a leave pair is refused (the pin says leave)', [(await PW(REPOINT_SQL, [L.twin, L.hist, L.stub, L.twin, nid(L), L.twin, L.stub, L.stub, L.stub, L.td])) === MSG, sentBefore()], [true, 0]);
  eq('write: a repoint whose new-style id is not the twin and the old suffix is refused', [(await PW(REPOINT_SQL, swap(RP, 4, `${P.twin}_other_close`))) === MSG, sentBefore()], [true, 0]);
  eq('write: a repoint for a stub that is not pinned is refused, and so is an Object.prototype key', [(await PW(REPOINT_SQL, swap(RP, 2, 'constructor'))) === MSG, sentBefore()], [true, 0]);
  const T2 = PAIRS[1].twin;
  const H2 = `${P.stub}_fanduel_close`;
  eq('write: a repoint onto ANOTHER twin of the same day, with every param consistent with that twin, is refused (the pin names the twin)', [(await PW(REPOINT_SQL, [T2, P.hist, P.stub, T2, newStyleId(P.stub, T2, P.hist), T2, P.stub, P.stub, P.stub, P.td])) === MSG, sentBefore()], [true, 0]);
  eq('write: a repoint of ANOTHER row of the stub, with every param consistent with that row, is refused (the pin names the row)', [(await PW(REPOINT_SQL, [P.twin, H2, P.stub, P.twin, newStyleId(P.stub, P.twin, H2), P.twin, P.stub, P.stub, P.stub, P.td])) === MSG, sentBefore()], [true, 0]);
  const dBad = [];
  for (let i = 0; i < 4; i++) dBad.push((await PW(DELETE_AFTER_SQL, swap(DA.params, i, 'x-other'))) === MSG);
  for (let i = 0; i < 4; i++) dBad.push((await PW(DELETE_LEAVE_SQL, swap(DL.params, i, 'x-other'))) === MSG);
  eq('write: a DELETE whose each param disagrees with the pin is refused, all eight cases', dBad, [true, true, true, true, true, true, true, true]);
  eq('write: the after-DELETE for a leave pair and the leave-DELETE for a repoint pair are refused', [(await PW(DELETE_AFTER_SQL, [L.stub, L.twin, L.hist, L.twin])) === MSG, (await PW(DELETE_LEAVE_SQL, [REPO[1].stub, REPO[1].twin, REPO[1].hist, REPO[1].stub])) === MSG, sentBefore()], [true, true, 0]);
  eq('write: the after-DELETE with the row on the stub, and the leave-DELETE with the row on the twin, are refused', [(await PW(DELETE_AFTER_SQL, [REPO[1].stub, REPO[1].twin, REPO[1].hist, REPO[1].stub])) === MSG, (await PW(DELETE_LEAVE_SQL, [L.stub, L.twin, L.hist, L.twin])) === MSG, sentBefore()], [true, true, 0]);
  eq('write: params that are not strings, ids that are not plain, and a statement that is not a string are refused', [(await PW(DELETE_AFTER_SQL, [1, 2, 3, 4])) === MSG, (await PW(REPOINT_SQL, swap(RP, 0, "a'b"))) === MSG, (await PW(DELETE_AFTER_SQL, swap(DA.params, 1, 'a;b'))) === MSG, (await PW(undefined, DA.params)) === MSG, (await PW(REPOINT_SQL, undefined)) === MSG, sentBefore()], [true, true, true, true, true, 0]);
  eq('write: the wrong secret is answered 401 and thrown, nothing changes', [await threw(() => write(wl.relay, 'wrong', repointStatement(P.stub, P.twin))), wl.hist(P.hist).game_id], ['d1 HTTP 401', P.stub]);
  eq('write: a good repoint sends the secret in X-FIELD-Relay, POSTs /d1/execute and answers the integer 1', [await val(() => write(wl.relay, SECRET, repointStatement(P.stub, P.twin))), wl.sent.at(-1).secret, wl.sent.at(-1).method, wl.sent.at(-1).url], [1, SECRET, 'POST', '/d1/execute']);
  const bad = await mkWorld({ badMeta: true });
  eq('write: an answer with no integer change count is refused, not read as zero', await threw(() => write(bad.relay, SECRET, repointStatement(P.stub, P.twin))), 'the write did not answer an integer change count');
  await bad.close(); await wl.close();
  eq('liveDepsRepoint: the earlier tiers\' reads, the history and progress reads, this tier\'s evidence and its two writes', ['existing', 'rowsOf', 'refCounts', 'sportCount', 'livePlan', 'historyById', 'historyOn', 'progressDays', 'evidence', 'repoint', 'del'].every((k) => typeof liveDepsRepoint('http://x', 's')[k] === 'function'), true);

  // ---- pairState, planProblems, branch by branch
  const aFor = (stub) => approvedRows(record).find((r) => r.stub === stub);
  const A = aFor(PAIRS[0].stub);
  const AL = aFor(L.stub);
  const stub0 = { ...stubRow(PAIRS[0]), espn_event_id: null };
  const twin0 = twinRow(PAIRS[0]);
  const hist0 = histRow(PAIRS[0]);
  const stubL = { ...stubRow(L), espn_event_id: null };
  const twinL = twinRow(L);
  const histL = histRow(L);
  const ownL = ownRow(L);
  const ps = (a, s, t, h, th) => valSync(() => pairState(a, s, t, h, th));
  const psp = (a, s, t, h, th) => { const r = ps(a, s, t, h, th); return typeof r === 'string' ? [r] : r.problems; };
  eq('pairState: a repoint pair with the row on the stub and none on the twin is REPOINT-THEN-DELETE', ps(A, stub0, twin0, hist0, []), { state: 'REPOINT-THEN-DELETE', problems: [] });
  eq('pairState: a repoint pair whose row is already on the twin, alone there, is DELETE', ps(A, stub0, twin0, { ...hist0, game_id: A.twin }, [{ ...hist0, game_id: A.twin }]), { state: 'DELETE', problems: [] });
  eq('pairState: a repoint pair whose row is on the twin beside another row is a problem', psp(A, stub0, twin0, { ...hist0, game_id: A.twin }, [{ ...hist0, game_id: A.twin }, { id: 'x', game_id: A.twin }]).some((x) => x.includes('its twin has 2 odds_history row(s), the moved row alone expected')), true);
  eq('pairState: a repoint pair whose row is on the twin but not the audited one is a problem', psp(A, stub0, twin0, { ...hist0, game_id: A.twin }, [{ id: 'x', game_id: A.twin }]).some((x) => x.includes('its twin has 1 odds_history row(s), the moved row alone expected')), true);
  eq('pairState: a repoint pair whose twin already has a row of its own is a problem', psp(A, stub0, twin0, hist0, [{ id: 'x', game_id: A.twin }]).some((x) => x.includes('its twin already has 1 odds_history row(s)')), true);
  eq('pairState: a leave pair with its row on the stub and one of its own on the twin is DELETE', ps(AL, stubL, twinL, histL, [ownL]), { state: 'DELETE', problems: [] });
  eq('pairState: a leave pair whose twin has two of its own rows is still DELETE', ps(AL, stubL, twinL, histL, [ownL, { ...ownL, id: 'own-2' }]).state, 'DELETE');
  eq('pairState: a leave pair whose row is on the twin is a problem (a leave pair\'s row stays on the stub)', psp(AL, stubL, twinL, { ...histL, game_id: AL.twin }, [ownL]).some((x) => x.includes("but a leave pair's row stays on the stub")), true);
  eq('pairState: a leave pair whose twin has no row of its own is a problem (the pin says leave, the archive says repoint)', psp(AL, stubL, twinL, histL, []).some((x) => x.includes('its twin has no odds_history row of its own, so this pair is a repoint pair and its pin says leave')), true);
  eq('pairState: no stub is DONE whatever the history row says, so a later step that moves the rows does not turn this one into a refusal', [ps(A, undefined, twin0, undefined, []), ps(A, undefined, twin0, { ...hist0, game_id: 'anywhere' }, []), ps(AL, undefined, twinL, undefined, [])], [{ state: 'DONE', problems: [] }, { state: 'DONE', problems: [] }, { state: 'DONE', problems: [] }]);
  eq('pairState: a gone stub whose twin lacks a blob is still a problem, naming the column', [psp(A, undefined, { ...twin0, opening_odds: null }, undefined, []).some((x) => x.includes('its twin has no opening_odds')), psp(A, undefined, { ...twin0, closing_odds: '' }, undefined, []).some((x) => x.includes('its twin has no closing_odds'))], [true, true]);
  eq('pairState: no twin is refused', ps(A, stub0, undefined, hist0, []), { state: null, problems: [`${A.stub}: its twin ${A.twin} was not read back`] });
  eq('pairState: no history row is refused', ps(A, stub0, twin0, undefined, []), { state: null, problems: [`${A.stub}: the audited odds_history row ${A.stub}_${PAIRS[0].hb}_close is gone`] });
  const pb = (name, got, re) => eq(`pairState: ${name}`, got.some((x) => re.test(x)), true);
  pb('a twin that is not MLS', psp(A, stub0, { ...twin0, sport: 'NBA' }, hist0, []), /its twin is not MLS/);
  pb('a twin with no ESPN id', psp(A, stub0, { ...twin0, espn_event_id: null }, hist0, []), /its twin has no ESPN event id/);
  pb('a twin with an empty-string ESPN id', psp(A, stub0, { ...twin0, espn_event_id: '' }, hist0, []), /its twin has no ESPN event id/);
  pb('a twin with no opening_odds', psp(A, stub0, { ...twin0, opening_odds: null }, hist0, []), /its twin has no opening_odds/);
  pb('a twin with an empty closing_odds', psp(A, stub0, { ...twin0, closing_odds: '' }, hist0, []), /its twin has no closing_odds/);
  pb('a stub with an ESPN id', psp(A, { ...stub0, espn_event_id: '9' }, twin0, hist0, []), /so it is not a stub/);
  pb('a stub that is not MLS', psp(A, { ...stub0, sport: 'NBA' }, twin0, hist0, []), /the stub is not MLS/);
  pb('a row with another snapshot_time', psp(A, stub0, twin0, { ...hist0, snapshot_time: '2026-07-31T23:54:54Z' }, []), /has snapshot_time 2026-07-31T23:54:54Z, the audited one/);
  pb('a row with another bookmaker', psp(A, stub0, twin0, { ...hist0, bookmaker: 'fanduel' }, []), /is fanduel, the audited one betmgm/);
  pb('a row that is not MLS', psp(A, stub0, twin0, { ...hist0, sport: 'NBA' }, []), /is NBA close, not MLS close/);
  pb('a row that is not a close', psp(A, stub0, twin0, { ...hist0, snapshot_type: 'open' }, []), /is MLS open, not MLS close/);
  pb('a row with its teams the other way round', psp(A, stub0, twin0, { ...hist0, home_team: hist0.away_team, away_team: hist0.home_team }, []), /does not read straight against the twin/);
  pb('a row with names that fit neither side', psp(A, stub0, twin0, { ...hist0, home_team: 'Nobody', away_team: 'Else' }, []), /does not read straight against the twin/);
  pb('a twin with no start_time', psp(A, stub0, { ...twin0, start_time: null }, hist0, []), /was not captured before the twin's kickoff/);
  pb('a twin whose kickoff is the moment of the capture', psp(A, stub0, { ...twin0, start_time: '2026-07-31T23:54:53Z' }, hist0, []), /was not captured before the twin's kickoff/);
  eq('pairState: a twin whose kickoff is one second after the capture is not refused for it', psp(A, stub0, { ...twin0, start_time: '2026-07-31T23:54:54Z' }, hist0, []).some((x) => /was not captured before/.test(x)), false);
  const B = PAIRS[1];
  const aB = aFor(B.stub);
  const hB = histRow(B);
  const tB = twinRow(B);
  const sB = { ...stubRow(B), espn_event_id: null };
  eq('pairState: a vendor start exactly 3 hours from the twin\'s start_time is within the tolerance, and 3 hours and a minute is not', [psp(aB, sB, tB, { ...hB, commence_time: '2026-08-02T02:30:00Z' }, []).some((x) => /more than 3 hours/.test(x)), psp(aB, sB, tB, { ...hB, commence_time: '2026-08-02T02:31:00Z' }, []).some((x) => /more than 3 hours/.test(x)), psp(aB, sB, tB, { ...hB, commence_time: '2026-08-01T20:30:00Z' }, []).some((x) => /more than 3 hours/.test(x)), psp(aB, sB, tB, { ...hB, commence_time: '2026-08-01T20:29:00Z' }, []).some((x) => /more than 3 hours/.test(x))], [false, true, false, true]);
  pb('a vendor start that cannot be read', psp(aB, sB, tB, { ...hB, commence_time: null }, []), /more than 3 hours/);
  pb('a row on another game altogether', psp(A, stub0, twin0, { ...hist0, game_id: 'elsewhere' }, []), /is on elsewhere, neither the stub nor the twin/);
  eq('pairState: cin-sj, whose vendor start is 136 minutes from the twin\'s, is within the tolerance and not refused', psp(A, stub0, twin0, hist0, []), []);
  const row = (stub, o) => ({ table: TABLE, stub, twin: A.twin, twin_table: TABLE, stub_date: A.stub_date, twin_date: A.twin_date, relation: RELATION, action: 'DELETE', reason: 'r', stubs_on_this_twin: 1, ...o });
  const st = (state) => [{ a: A, state }];
  eq('planProblems: a matching DELETE row has no problem, for each live state', [planProblems(st('REPOINT-THEN-DELETE'), { rows: [row(A.stub, {})] }), planProblems(st('DELETE'), { rows: [row(A.stub, {})] })], [[], []]);
  eq('planProblems: DONE pairs are not looked up', planProblems(st('DONE'), { rows: [] }), []);
  eq('planProblems: a stub missing from the live plan', planProblems(st('DELETE'), { rows: [] }), [`${A.stub}: it is not in the live plan`]);
  eq('planProblems: a pair the plan now calls HOLD', planProblems(st('DELETE'), { rows: [row(A.stub, { action: 'HOLD', reason: 'pointed at by briefs 1' })] }), [`${A.stub}: the live plan says HOLD (pointed at by briefs 1), not DELETE`]);
  eq('planProblems: a pair the plan calls FILL-THEN-DELETE', planProblems(st('DELETE'), { rows: [row(A.stub, { action: 'FILL-THEN-DELETE' })] }).some((x) => x.includes('not DELETE')), true);
  eq('planProblems: relation, twin, twin table and each date that moved, each its own problem', [planProblems(st('DELETE'), { rows: [row(A.stub, { relation: 'after-utc' })] }).some((x) => x.includes('relation is after-utc')), planProblems(st('DELETE'), { rows: [row(A.stub, { twin: 'other' })] }).some((x) => x.includes('the live twin is')), planProblems(st('DELETE'), { rows: [row(A.stub, { twin_table: 'postseason_games' })] }).some((x) => x.includes('the live twin is')), planProblems(st('DELETE'), { rows: [row(A.stub, { stub_date: '2026-07-30' })] }).some((x) => x.includes('the dates moved')), planProblems(st('DELETE'), { rows: [row(A.stub, { twin_date: '2026-08-02' })] }).some((x) => x.includes('the dates moved'))], [true, true, true, true, true]);
  eq('planProblems: a second stub on the twin, and a count that is missing, are problems', [planProblems(st('DELETE'), { rows: [row(A.stub, { stubs_on_this_twin: 2 })] }), planProblems(st('DELETE'), { rows: [row(A.stub, { stubs_on_this_twin: undefined })] }).length], [[`${A.stub}: 2 stubs now point at its twin, not 1`], 1]);
  eq('planProblems: a row of another table is not this stub', planProblems(st('DELETE'), { rows: [row(A.stub, { table: 'postseason_games' })] }), [`${A.stub}: it is not in the live plan`]);

  // ---- the whole run, on the real SQLite
  const kind = (q) => (q === undefined ? 'NONE' : q.sql === REPOINT_SQL ? 'REPOINT' : q.sql === DELETE_AFTER_SQL ? 'DELETE-AFTER' : q.sql === DELETE_LEAVE_SQL ? 'DELETE-LEAVE' : 'OTHER');
  const idx = (q) => (q === undefined ? -1 : PAIRS.findIndex((p) => p.stub === (q.sql === REPOINT_SQL ? q.params[2] : q.params[0])));
  const dump0 = async () => { const w = await mkWorld(); const d = w.dump(); await w.close(); return d; };
  const pristineDump = await dump0();
  eq('the fixture dump is deterministic (so "unchanged" below means something)', await dump0(), pristineDump);
  const wantWrites = ORDER.flatMap((s) => { const i = PAIRS.findIndex((p) => p.stub === s); return pairBy(s).mode === 'repoint' ? [['REPOINT', i], ['DELETE-AFTER', i]] : [['DELETE-LEAVE', i]]; });
  eq('the expected write list: 16 pairs of two writes and 5 single writes, 37 in all', [wantWrites.length, wantWrites.filter((x) => x[0] === 'REPOINT').length, wantWrites.filter((x) => x[0] === 'DELETE-LEAVE').length], [37, 16, 5]);
  // confirm: refused before ANY request, so not even a read
  for (const [name, c] of [['no count', undefined], ['a wrong count', '7'], ['the previous tier\'s count', '8'], ['the 29', '29'], ['a padded count', '21 ']]) {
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
  eq('plan mode: the backup holds the 21 stubs, the 21 twins, the 21 history rows and the 5 twin-side rows whole, the states and the pins', bkp === null ? null : [bkp.stubs.length, bkp.twins.length, bkp.odds_history.length, bkp.odds_history_on_twins.length, bkp.states.map((s) => s.state).every((x) => x === 'REPOINT-THEN-DELETE' || x === 'DELETE'), bkp.states.filter((s) => s.state === 'REPOINT-THEN-DELETE').length, bkp.stubs.every((x) => typeof x.closing_odds === 'string'), bkp.odds_history.map((h) => h.id).sort(), bkp.pinned?.[PAIRS[0].stub]?.history?.id === PAIRS[0].hist, bkp.twins.map((x) => x.id).sort(), bkp.twins.every((x) => typeof x.espn_event_id === 'string' && x.start_time !== undefined)], [21, 21, 21, 5, true, 16, true, PAIRS.map((p) => p.hist).sort(), true, PAIRS.map((p) => p.twin).sort(), true]);
  eq('plan mode: says what it read and that nothing was written', [rp.lines.some((l) => /live state: 16 to repoint and delete, 5 to delete, 0 done/.test(l)), rp.lines.some((l) => /evidence re-read live: 21 of 21 stubs have no second ESPN-id row/.test(l)), rp.lines.some((l) => /briefs 0, odds_history 21, game_thread_notes 0, change_log \d+/.test(l)), rp.lines.at(-1)], [true, true, true, 'plan only: 21 pairs validated against the live archive; nothing was written']);
  eq('plan mode: each pair is listed with its kind, its row and how long before kickoff the row was captured', PAIRS.every((p) => rp.lines.some((l) => l.includes(`${p.mode === 'repoint' ? 'REPOINT-THEN-DELETE' : 'DELETE'}  ${p.stub} -> ${p.twin}  ${p.mode}  ${p.hist} (${hoursBefore(p.hs, p.st)} h before kickoff, vendor start ${Math.round((Date.parse(p.ct) - Date.parse(p.st)) / 60000)} min from the twin's)`))), true);
  eq('plan mode: the artifact carries the hours and the vendor offset for each of the 21, and cin-sj is the one that is not 0', [rp.artifact.hours.length, rp.artifact.hours.filter((h) => h.commence_minus_start_minutes !== 0).map((h) => [h.stub, h.commence_minus_start_minutes])], [21, [['2026-07-31-mls-cin-sj', -136]]]);
  await wp.close();
  const wst = await mkWorld();
  wst.set(PAIRS[0].stub, { start_time: '2020-01-01T00:00Z' });
  const rst = await runSafe({ record, mode: 'plan', backupPath: bk('st'), deps: wst.deps });
  eq('plan mode: the hours are counted against the TWIN\'s kickoff, whatever start_time a stub carries', [rst.code, rst.artifact.hours?.find((h) => h.stub === PAIRS[0].stub)?.hours_before_kickoff], [0, hoursBefore(PAIRS[0].hs, PAIRS[0].st)]);
  await wst.close();
  // apply, the happy path
  const w1 = await mkWorld();
  const before = Object.fromEntries([...PAIRS.map((p) => p.twin), miaStub.id, miaTwin.id, 'noise-mls-3', 'noise-nba-3'].map((id) => [id, w1.row(id)]));
  const countBefore = w1.mlsCount();
  const histBefore = JSON.parse(w1.histAll());
  const r1 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('ok'), deps: w1.deps });
  eq('apply: code 0, 16 history rows repointed and 21 stubs deleted', [r1.code, r1.artifact.repointed, r1.artifact.deleted, r1.artifact.applied], [0, 16, 21, true]);
  eq('apply: exactly 37 writes, in plan order: a repoint then the delete for each repoint pair, the one delete for each leave pair', w1.writes().map((q) => [kind(q), idx(q)]), wantWrites);
  eq('apply: every stub is gone', PAIRS.map((p) => w1.row(p.stub)), PAIRS.map(() => undefined));
  eq('apply: every twin is unchanged, every column', PAIRS.every((p) => JSON.stringify(w1.row(p.twin)) === JSON.stringify(before[p.twin])), true);
  eq('apply: each repoint pair\'s row is on its twin, with the same primary key, and changed in no column but game_id', REPO.map((p) => { const a = JSON.parse(JSON.stringify(histBefore.find((h) => h.id === p.hist))); const b = { ...w1.hist(p.hist) }; return [b.game_id === p.twin, JSON.stringify({ ...a, game_id: p.twin }) === JSON.stringify(b)]; }).flat().every((x) => x === true), true);
  eq('apply: each leave pair\'s row is exactly where it was, on the deleted stub\'s id', LEAVE.map((p) => JSON.stringify(w1.hist(p.hist)) === JSON.stringify(histBefore.find((h) => h.id === p.hist))), LEAVE.map(() => true));
  eq('apply: the twins\' own five rows are untouched, and no history row was added or removed', [LEAVE.map((p) => JSON.stringify(w1.hist(`own-${p.espn}`)) === JSON.stringify(histBefore.find((h) => h.id === `own-${p.espn}`))), w1.count('odds_history')], [LEAVE.map(() => true), 26]);
  eq('apply: the Miami pair and the noise are untouched', [miaStub.id, miaTwin.id, 'noise-mls-3', 'noise-nba-3'].every((id) => JSON.stringify(w1.row(id)) === JSON.stringify(before[id])), true);
  eq('apply: MLS rows fell by exactly 21, change_log was not written, nothing was added to briefs or game_thread_notes', [countBefore - w1.mlsCount(), w1.count('change_log'), w1.count('briefs'), w1.count('game_thread_notes')], [21, 1, 0, 0]);
  const bko = JSON.parse(fs.readFileSync(bk('ok'), 'utf8'));
  eq('apply: the backup was written before the writes (the stubs with their blobs, the history rows on their stubs)', [bko.stubs.map((x) => x.id).sort(), bko.stubs.every((x) => x.closing_odds === stubBlob(pairBy(x.id), 'closing_odds') && x.opening_odds === stubBlob(pairBy(x.id), 'opening_odds')), bko.odds_history.every((h) => h.game_id === pairBy(PAIRS.find((p) => p.hist === h.id).stub).stub)], [PAIRS.map((p) => p.stub).sort(), true, true]);
  eq('apply: the read-back line says what was checked', r1.lines.some((l) => /read-back: 16 history rows moved onto their twin and 21 stubs deleted; every twin is unchanged; MLS rows \d+ -> \d+; the other 5 history rows are where they were/.test(l)), true);
  eq('apply: the last line says what was repointed and deleted', /^applied: 16 history rows repointed, 21 stubs deleted; backup /.test(r1.lines.at(-1)), true);
  const nw = w1.writes().length;
  const r1b = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('ok2'), deps: w1.deps });
  eq('apply again: already applied, code 0, no write at all', [r1b.code, w1.writes().length === nw, r1b.artifact.alreadyApplied, r1b.lines.at(-1).startsWith('already applied')], [0, true, true, true]);
  eq('plan again after apply: also already applied, writes nothing', (await runSafe({ record, mode: 'plan', backupPath: bk('ok3'), deps: w1.deps })).artifact.alreadyApplied, true);
  // after a LATER repoint of the rows the script still says already applied: the history rows of a gone stub are not read
  w1.db.prepare('UPDATE odds_history SET game_id = ?').run('somewhere-else');
  eq('apply again after the history rows were moved by a later step: still already applied, not a refusal about history', (await runSafe({ record, mode: 'plan', backupPath: bk('ok4'), deps: w1.deps })).artifact.alreadyApplied, true);
  await w1.close();
  // refusals: ONE thing wrong refuses the whole run, nothing written, and the archive is byte for byte as it was
  let seq = 0;
  const refuseCase = async (name, mutate, re) => {
    const w = await mkWorld();
    mutate(w);
    const d = w.dump();
    const path = bk(`rf-${++seq}`);
    const r = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: path, deps: w.deps });
    eq(`refused: ${name}`, [r.code, w.writes().length, w.dump() === d, re.test(r.lines.at(-1)), fs.existsSync(path)], [1, 0, true, true, false]);
    await w.close();
  };
  const RP0 = PAIRS[0];
  await refuseCase('a stub that gained an ESPN event id', (w) => w.set(PAIRS[3].stub, { espn_event_id: '555' }), /so it is not a stub/);
  await refuseCase('a twin that lost its ESPN event id', (w) => w.set(RP0.twin, { espn_event_id: null }), /its twin has no ESPN event id/);
  await refuseCase('a twin with no closing_odds', (w) => w.set(PAIRS[1].twin, { closing_odds: null }), /its twin has no closing_odds/);
  await refuseCase('a twin with an empty opening_odds', (w) => w.set(PAIRS[2].twin, { opening_odds: '' }), /its twin has no opening_odds/);
  await refuseCase('a twin that is not MLS', (w) => w.set(RP0.twin, { sport: 'NBA' }), /its twin is not MLS|not in the live plan/);
  await refuseCase('a twin that is gone', (w) => w.db.prepare('DELETE FROM regular_season_games WHERE id = ?').run(RP0.twin), /was not read back/);
  await refuseCase('a twin with no start_time (kickoff cannot be read)', (w) => w.set(RP0.twin, { start_time: null }), /not captured before the twin's kickoff/);
  await refuseCase('a twin whose kickoff is before the row was captured', (w) => w.set(PAIRS[3].twin, { start_time: '2026-08-15T20:00Z' }), /not captured before the twin's kickoff/);
  await refuseCase('a brief that names a stub', (w) => w.db.prepare('INSERT INTO briefs (game_id) VALUES (?)').run(RP0.stub), /the live plan says HOLD \(pointed at by briefs 1\)/);
  await refuseCase('a game_thread_notes row that names a stub', (w) => w.db.prepare('INSERT INTO game_thread_notes (game_id) VALUES (?)').run(PAIRS[2].stub), /the live plan says HOLD \(pointed at by game_thread_notes 1\)/);
  await refuseCase('a stub whose history row is gone', (w) => w.db.prepare('DELETE FROM odds_history WHERE id = ?').run(PAIRS[4].hist), /the audited odds_history row .* is gone/);
  await refuseCase('a stub whose history row is another snapshot', (w) => w.setHist(PAIRS[5].hist, { snapshot_time: '2026-09-04T23:55:00Z' }), /its odds_history row has snapshot_time/);
  await refuseCase('a stub whose history row is another bookmaker', (w) => w.setHist(PAIRS[5].hist, { bookmaker: 'fanduel' }), /its odds_history row is fanduel, the audited one mybookieag/);
  await refuseCase('a stub whose history row is not a close', (w) => w.setHist(PAIRS[5].hist, { snapshot_type: 'open' }), /is MLS open, not MLS close/);
  await refuseCase('a history row with its teams the other way round', (w) => w.setHist(PAIRS[6].hist, { home_team: 'Sporting Kansas City', away_team: 'FC Dallas' }), /does not read straight against the twin/);
  await refuseCase('a history row whose vendor start is 3 hours and a minute from the twin\'s', (w) => w.setHist(PAIRS[7].hist, { commence_time: '2026-09-06T04:31:00Z' }), /more than 3 hours/);
  await refuseCase('a history row that moved to another game', (w) => w.setHist(PAIRS[7].hist, { game_id: 'elsewhere' }), /neither the stub nor the twin/);
  await refuseCase('a repoint pair whose twin already has a history row of its own', (w) => w.db.prepare('INSERT INTO odds_history (id, game_id, sport, snapshot_time, snapshot_type) VALUES (?,?,?,?,?)').run('twin-own', PAIRS[8].twin, 'MLS', '2026-09-06T01:00:00Z', 'close'), /its twin already has 1 odds_history row\(s\)/);
  await refuseCase('a leave pair whose twin has lost its own row', (w) => w.db.prepare('DELETE FROM odds_history WHERE id = ?').run(`own-${LEAVE[0].espn}`), /has no odds_history row of its own, so this pair is a repoint pair and its pin says leave/);
  await refuseCase('a leave pair whose row moved onto the twin', (w) => w.setHist(LEAVE[1].hist, { game_id: LEAVE[1].twin }), /but a leave pair's row stays on the stub/);
  await refuseCase('a twin day with no odds_backfill_progress row', (w) => w.db.prepare('DELETE FROM odds_backfill_progress WHERE date = ?').run(PAIRS[9].td), /odds_backfill_progress has no row for 2026-09-05, so a reprocess of that day would insert a second close row/);
  await refuseCase('a new-style id that is already an odds_history row', (w) => w.db.prepare('INSERT INTO odds_history (id, game_id, sport, snapshot_time, snapshot_type) VALUES (?,?,?,?,?)').run(nid(PAIRS[10]), 'elsewhere', 'MLS', '2026-09-04T23:00:00Z', 'close'), /is already an odds_history row, so a reprocess of that day would collide with it/);
  await refuseCase('a second history row that names a stub (the count of rows naming the stubs is then 22, 21 expected)', (w) => w.db.prepare('INSERT INTO odds_history (id, game_id, sport, snapshot_time, snapshot_type) VALUES (?,?,?,?,?)').run('second-row', PAIRS[11].stub, 'MLS', '2026-08-01T00:00:00Z', 'open'), /odds_history rows naming the 21 stubs number 22, 21 expected/);
  await refuseCase('a second ESPN-id game of the same two clubs near a stub', (w) => w.db.prepare('INSERT INTO regular_season_games (id, sport, league, date, home, away, espn_event_id, start_time, created_at) VALUES (?,?,?,?,?,?,?,?,?)').run('second-game', 'MLS', 'MLS', '2026-08-03', 'Cincinnati', 'San Jose', '999111', '2026-08-03T23:30Z', '2026-08-03 10:00:00'), /OTHER-GAME|the live twin is|not in the live plan/);
  await refuseCase('a second stub on the same twin', (w) => w.db.prepare('INSERT INTO regular_season_games (id, sport, league, date, home, away, created_at) VALUES (?,?,?,?,?,?,?)').run('2026-08-02-mls-cin-sj', 'MLS', null, '2026-08-02', 'FC Cincinnati', 'San Jose Earthquakes', '2026-07-06 10:00:00'), /2 stubs now point at its twin, not 1/);
  await refuseCase('a stub created on another day', (w) => w.set(PAIRS[1].stub, { created_at: '2026-07-06 10:00:00' }), /created on 2026-07-06, not 2026-06-30/);
  await refuseCase('a twin date that is not its Eastern date', (w) => w.set(PAIRS[2].twin, { start_time: '2026-08-17T10:00Z' }), /more than 3 hours|not its Eastern date|not captured before/);
  // what must NOT refuse: a leave pair arms nothing, so its twin's day needs no progress row and its new-style id may be taken
  const acceptCase = async (name, mutate) => {
    const w = await mkWorld();
    mutate(w);
    const r = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk(`ac-${++seq}`), deps: w.deps });
    eq(`accepted: ${name}`, [r.code, r.artifact.deleted, w.mlsCount()], [0, 21, 104 - 21]);
    await w.close();
  };
  await acceptCase('twin days that only leave pairs use have no progress row (2026-09-27 and 2026-10-11)', (w) => { w.db.prepare("DELETE FROM odds_backfill_progress WHERE date IN ('2026-09-27', '2026-10-11')").run(); });
  await acceptCase('a leave pair\'s new-style id is already an odds_history row', (w) => w.db.prepare('INSERT INTO odds_history (id, game_id, sport, snapshot_time, snapshot_type) VALUES (?,?,?,?,?)').run(nid(LEAVE[0]), 'elsewhere', 'MLS', '2026-09-18T23:00:00Z', 'close'));
  // blocking references the planner did not see, and a stale count, each refused before any write
  const wk0 = await mkWorld();
  wk0.deps.refCounts = async () => ({ briefs: 2, odds_history: 21, game_thread_notes: 0, change_log: 5 });
  const rk0 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('k0'), deps: wk0.deps });
  eq('a brief that the planner did not see still refuses the run before any write', [rk0.code, wk0.writes().length, /briefs 2 now name an approved stub/.test(rk0.lines.at(-1)), fs.existsSync(bk('k0'))], [1, 0, true, false]);
  await wk0.close();
  const wk = await mkWorld();
  wk.deps.refCounts = async () => ({ briefs: 0, odds_history: 21, game_thread_notes: 2, change_log: 5 });
  const rk = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('k'), deps: wk.deps });
  eq('a blocking reference that the planner did not see still refuses the run before any write', [rk.code, wk.writes().length, /game_thread_notes 2 now name an approved stub/.test(rk.lines.at(-1)), fs.existsSync(bk('k'))], [1, 0, true, false]);
  await wk.close();
  // resumption: a run that died between a repoint and its delete, or between pairs, is finished by the next run and by nothing else
  const endState = (w) => PAIRS.map((p) => (w.row(p.stub) !== undefined ? (w.hist(p.hist).game_id === p.twin ? 'moved' : 'untouched') : (w.hist(p.hist).game_id === (p.mode === 'repoint' ? p.twin : p.stub) ? 'done' : 'LOST'))).join(' ');
  const doneAll = PAIRS.map(() => 'done').join(' ');
  const FIRST = PAIRS.findIndex((p) => p.stub === ORDER[0]);
  eq('the first two pairs in plan order are repoint pairs (the resumption cases below count writes from them)', ORDER.slice(0, 2).map((s) => pairBy(s).mode), ['repoint', 'repoint']);
  const wr = await mkWorld({ failNth: 3 });
  const rr1 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('rs1'), deps: wr.deps });
  eq('a run that dies on its 3rd write (the repoint of the 2nd pair) stops with a failure, after exactly 2 writes that changed anything', [rr1.code !== 0, wr.writes().length], [true, 3]);
  eq('...leaving the 1st pair done and every other pair untouched', ORDER.map((s) => endState(wr).split(' ')[PAIRS.findIndex((p) => p.stub === s)]).join(' '), ['done', ...ORDER.slice(1).map(() => 'untouched')].join(' '));
  wr.failNth = 0;
  const wrBefore = wr.writes().length;
  const rr2 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('rs2'), deps: wr.deps });
  eq('the next run resumes: 1 pair done, 20 to go; the evidence is read for the 20 stubs still there', [rr2.lines.some((l) => /live state: 15 to repoint and delete, 5 to delete, 1 done/.test(l)), rr2.lines.some((l) => /evidence re-read live: 20 of 20 stubs have no second ESPN-id row/.test(l))], [true, true]);
  eq('...writes nothing for the pair already done and ends exactly where an uninterrupted run ends', [wr.writes().slice(wrBefore).every((q) => idx(q) !== FIRST), rr2.code, rr2.artifact.deleted, endState(wr)], [true, 0, 20, doneAll]);
  await wr.close();
  // a run that dies between a repoint and its delete: the row is on the twin, the stub is still there, the next run deletes
  const wm = await mkWorld({ failNth: 2 });
  const rm1 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('rm1'), deps: wm.deps });
  eq('a run that dies on its 2nd write (the delete after the first repoint) leaves that row on the twin and the stub in place', [rm1.code !== 0, wm.writes().length, endState(wm).split(' ')[FIRST], wm.row(ORDER[0]) !== undefined, wm.hist(pairBy(ORDER[0]).hist).game_id === pairBy(ORDER[0]).twin], [true, 2, 'moved', true, true]);
  wm.failNth = 0;
  const wmBefore = wm.writes().length;
  const rm2 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('rm2'), deps: wm.deps });
  eq('...and the next run sees one pair to delete only, writes its delete first, repeats no repoint, and ends where an uninterrupted run ends', [rm2.lines.some((l) => /live state: 15 to repoint and delete, 6 to delete, 0 done/.test(l)), kind(wm.writes()[wmBefore]), idx(wm.writes()[wmBefore]) === FIRST, wm.writes().slice(wmBefore).filter((q) => kind(q) === 'REPOINT').length, rm2.code, rm2.artifact.repointed, rm2.artifact.deleted, endState(wm)], [true, 'DELETE-AFTER', true, 15, 0, 15, 21, doneAll]);
  await wm.close();
  // a run that dies on the delete of the first leave pair
  const firstLeaveAt = ORDER.findIndex((s) => pairBy(s).mode === 'leave');
  const writesBefore = ORDER.slice(0, firstLeaveAt).reduce((k, s) => k + (pairBy(s).mode === 'repoint' ? 2 : 1), 0);
  const wlv = await mkWorld({ failNth: writesBefore + 1 });
  const rl1 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('rl1'), deps: wlv.deps });
  eq('a run that dies on the delete of the first leave pair stops with a failure and leaves that stub and its row where they were', [rl1.code !== 0, wlv.row(ORDER[firstLeaveAt]) !== undefined, wlv.hist(pairBy(ORDER[firstLeaveAt]).hist).game_id], [true, true, ORDER[firstLeaveAt]]);
  wlv.failNth = 0;
  const rl2 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('rl2'), deps: wlv.deps });
  eq('...and the next run finishes it', [rl2.code, endState(wlv)], [0, doneAll]);
  await wlv.close();
  // a write that changes no row (the guard held) is a failure, not a success
  const wz = await mkWorld();
  const realDel = wz.deps.del;
  wz.deps.repoint = async () => 0;
  const rz0 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('z0'), deps: wz.deps });
  eq('a repoint that changed 0 rows is a failure that says so, and nothing is deleted', [rz0.code, rz0.lines.at(-1), wz.writes().length], [1, `FAILED: the repoint of ${pairBy(ORDER[0]).hist} changed 0 rows, 1 expected`, 0]);
  wz.deps.repoint = (q) => write(wz.relay, SECRET, q);
  wz.deps.del = async () => 0;
  const rz = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('z'), deps: wz.deps });
  eq('a DELETE that changed 0 rows is a failure that says so', [rz.code, rz.lines.at(-1)], [1, `FAILED: the DELETE of ${ORDER[0]} changed 0 rows, 1 expected`]);
  wz.deps.del = async (q) => { const c = await realDel(q); return c + 1; };
  const rz2 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('z2'), deps: wz.deps });
  eq('a DELETE that reports more than one row is a failure too', rz2.code, 1);
  await wz.close();
  const wy = await mkWorld();
  wy.deps.repoint = async () => 1;
  const ry = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('y'), deps: wy.deps });
  eq('a repoint that claims 1 row and moved none is caught by the read-back, and nothing is deleted', [ry.code, ry.lines.at(-1), wy.row(ORDER[0]) !== undefined, wy.writes().length], [1, `FAILED: ${pairBy(ORDER[0]).hist} is not the audited row on ${pairBy(ORDER[0]).twin} after the repoint`, true, 0]);
  await wy.close();
  const wx = await mkWorld();
  const realRep2 = wx.deps.repoint;
  wx.deps.repoint = async (q) => { const c = await realRep2(q); wx.set(pairBy(ORDER[0]).twin, { venue: 'tampered' }); return c; };
  const rx = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('x'), deps: wx.deps });
  eq('a twin that changed during the repoint stops the run before the DELETE', [rx.code, rx.lines.at(-1), wx.row(ORDER[0]) !== undefined], [1, `FAILED: ${pairBy(ORDER[0]).twin} is gone or changed during the repoint`, true]);
  await wx.close();
  const wx2 = await mkWorld();
  const realRep3 = wx2.deps.repoint;
  wx2.deps.repoint = async (q) => { const c = await realRep3(q); wx2.db.prepare('DELETE FROM regular_season_games WHERE id = ?').run(ORDER[0]); return c; };
  const rx2 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('x2'), deps: wx2.deps });
  eq('a stub that went with the repoint is caught before the DELETE', [rx2.code, rx2.lines.at(-1)], [1, `FAILED: ${ORDER[0]} is gone after the repoint, which should not have touched it`]);
  await wx2.close();
  const wd = await mkWorld();
  const realDel2 = wd.deps.del;
  wd.deps.del = async (q) => { const c = await realDel2(q); wd.set(pairBy(ORDER[0]).twin, { venue: 'tampered after' }); return c; };
  const rd = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('d'), deps: wd.deps });
  eq('a twin that changed during the DELETE is a failure', [rd.code, rd.lines.at(-1)], [1, `FAILED: ${pairBy(ORDER[0]).twin} is gone or changed after the DELETE`]);
  await wd.close();
  const wh = await mkWorld();
  const realDel3 = wh.deps.del;
  wh.deps.del = async (q) => { const c = await realDel3(q); if (q.params[0] === ORDER[0]) wh.setHist(pairBy(ORDER[0]).hist, { home_ml: 9.9 }); return c; };
  const rh = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('h'), deps: wh.deps });
  eq('a repointed row that changed in another column during the DELETE is caught', [rh.code, rh.lines.at(-1)], [1, `FAILED: ${pairBy(ORDER[0]).hist} is not where a ${pairBy(ORDER[0]).mode} pair's row ends up after the DELETE`]);
  await wh.close();
  const wh2 = await mkWorld();
  const realDel4 = wh2.deps.del;
  wh2.deps.del = async (q) => { const c = await realDel4(q); if (q.params[0] === ORDER[firstLeaveAt]) wh2.db.prepare('DELETE FROM odds_history WHERE id = ?').run(pairBy(ORDER[firstLeaveAt]).hist); return c; };
  const rh2 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('h2'), deps: wh2.deps });
  eq('a leave pair\'s row that went during its DELETE is caught', [rh2.code, rh2.lines.at(-1)], [1, `FAILED: ${pairBy(ORDER[firstLeaveAt]).hist} is not where a leave pair's row ends up after the DELETE`]);
  await wh2.close();
  const wt = await mkWorld();
  const realDelT = wt.deps.del;
  wt.deps.del = async (q) => { const c = await realDelT(q); if (q.params[0] === ORDER[20]) wt.setHist(pairBy(ORDER[0]).hist, { home_ml: 9.9 }); return c; };
  const rt = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('t'), deps: wt.deps });
  eq('a history row of an EARLIER pair that changed during a later pair\'s DELETE is caught by the final re-read', [rt.code, rt.lines.at(-1)], [1, 'FAILED: an odds_history row of the pairs written is not where its kind puts it, or changed in a column other than game_id']);
  await wt.close();
  const wv = await mkWorld();
  const realDel5 = wv.deps.del;
  wv.deps.del = async (q) => { const c = await realDel5(q); wv.db.prepare("DELETE FROM regular_season_games WHERE id = 'noise-mls-7'").run(); return c; };
  const rv = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('v'), deps: wv.deps });
  eq('another MLS row that went with a DELETE is caught by the sport count', [rv.code, /MLS rows went from \d+ to \d+, a fall of 22, not 21/.test(rv.lines.at(-1))], [1, true]);
  await wv.close();
  const wg = await mkWorld();
  const realDel6 = wg.deps.del;
  wg.deps.del = async (q) => { const c = await realDel6(q); if (q.params[0] === ORDER[20]) wg.db.prepare('DELETE FROM odds_history WHERE id = ?').run(`own-${LEAVE[0].espn}`); return c; };
  const rg = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('g'), deps: wg.deps });
  eq('a twin\'s own history row that went during the run is caught at the end', [rg.code, rg.lines.at(-1)], [1, 'FAILED: the odds_history rows that name the twins are not the ones before plus the moved rows']);
  await wg.close();
  const wg2 = await mkWorld();
  const realDel7 = wg2.deps.del;
  wg2.deps.del = async (q) => { const c = await realDel7(q); if (q.params[0] === ORDER[20]) wg2.db.prepare('INSERT INTO odds_history (id, game_id, sport, snapshot_time, snapshot_type) VALUES (?,?,?,?,?)').run('stray', REPO[0].twin, 'MLS', '2026-08-01T00:00:00Z', 'open'); return c; };
  const rg2 = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('g2'), deps: wg2.deps });
  eq('a history row that appeared on a twin during the run is caught at the end', [rg2.code, rg2.lines.at(-1)], [1, 'FAILED: the odds_history rows that name the twins are not the ones before plus the moved rows']);
  await wg2.close();
  const wu = await mkWorld();
  wu.deps.del = async () => 1;
  const ru = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('u'), deps: wu.deps });
  eq('a DELETE that claims 1 row and removed none is caught by the read-back', [ru.code, ru.lines.at(-1)], [1, `FAILED: ${ORDER[0]} still exists after the DELETE`]);
  await wu.close();
  const wq = await mkWorld();
  const realRefs = wq.deps.refCounts;
  let rc = 0;
  wq.deps.refCounts = async (ids) => { const r = await realRefs(ids); return ++rc === 1 ? r : { ...r, briefs: 3 }; };
  const rq = await runSafe({ record, mode: 'apply', confirm: '21', backupPath: bk('q'), deps: wq.deps });
  eq('the reference counts are read again after the writes and reported', [rq.code, rq.lines.some((l) => /after: briefs 3/.test(l)), rq.artifact.refsAfter.briefs], [0, true, 3]);
  await wq.close();
  const wo = await mkWorld();
  const ro = await runSafe({ record, mode: 'sideways', backupPath: bk('o'), deps: wo.deps });
  eq('a mode that is neither plan nor apply is refused', [ro.code, ro.lines[0]], [99, 'THREW mode must be plan or apply, not "sideways"']);
  await wo.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('apply-cross-date-stub-history-repoint-delete failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
