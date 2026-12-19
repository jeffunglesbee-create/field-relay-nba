#!/usr/bin/env node
// The APPLY STEP for the 4 FILL-THEN-DELETE stubs of the cross-date stub plan, and only those: the MLS stubs in `regular_season_games` that are dated ONE DAY BEFORE their ESPN-id twin and
// hold an `opening_odds` snapshot the twin leaves empty (relation `before`, fill ['opening_odds']). docs/CC-CMD-2026-09-13-archive-duplicate-rows.md, section "Found 2026-12-19". The first
// tier (140 dated the UTC kickoff day) was applied by scripts/apply-cross-date-stub-delete.mjs and the second (29 delete-only, a day before) by
// scripts/apply-cross-date-stub-delete-day-before.mjs; this file imports their live reads and their evidence check unchanged. Those two only ever DELETE. This one WRITES a value first:
// it copies the stub's `opening_odds` onto the twin, reads it back, and only then deletes the stub.
//
// What the owner said, and what it does not say. After the plan (run 50508529141) and the evidence check (run 50513796290: no second ESPN-id game, one import day, one day off the Eastern
// date) and the day-before tier's delete (run 50516354504) the owner answered "Yes" to: "take the 4 FILL stubs next, by building (not running) the step that writes the twin's opening_odds
// and then deletes the stub". That authorises BUILDING this. Running `--apply` writes to and deletes from the production archive and waits for the owner's word on it.
//
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-fill-delete.mjs --plan
//   RELAY_SHARED_SECRET=... node scripts/apply-cross-date-stub-fill-delete.mjs --apply --confirm-count 4
//   node scripts/apply-cross-date-stub-fill-delete.mjs --self-test
//
// WHAT IS PINNED, and why. A DELETE removes a row; this step WRITES a value, so the value the owner approved is pinned here: for each of the 4 stubs, the `captured_at` and the `moneyline` of
// the snapshot read from the production archive on 2026-12-19 (SELECT only). A snapshot that differs from the pin (a recapture, a hand edit) refuses the run. The pin is checked live in
// plan mode on a runner, so a typo in it is a refusal there, not a bad write.
//
// THE REFUSAL RULE is the earlier tiers': ONE failure refuses the whole run before anything is written. Per pair the live archive must match one of three states, and nothing else:
//   FILL    the stub holds the pinned snapshot, the twin's opening_odds is NULL or '' (not even '{}': that is not overwritten here), so: UPDATE the twin, read it back, DELETE the stub.
//   FILLED  the stub holds the pinned snapshot and the twin already holds exactly the same string (a run died between the fill and the delete): only the DELETE is left.
//   DONE    the stub is gone and the twin holds the pinned snapshot (a run died after some pairs): nothing to do for it.
// A stub that is gone while its twin lacks the pinned snapshot is refused loudly: that would be a snapshot lost, and the backup file is the only copy.
//
// WHAT EACH WRITE REPEATS IN ITS OWN WHERE, so a row that changed since the read is not written. The fill: the twin id, MLS, opening_odds empty, an ESPN event id present. The delete: the stub
// id, MLS, no ESPN event id, opening_odds present, a twin of this pair that holds a BYTE-IDENTICAL opening_odds right now, and no row in briefs, odds_history or game_thread_notes. Each
// statement must change exactly one row. Both are tested by RUNNING them (node:sqlite), not by reading them.
//
// CHECKED LIVE BEFORE ANY WRITE, per pair that still has its stub: the planner's own pipeline says relation `before`, the approved twin and dates, and fill exactly ['opening_odds']
// (FILL) or DELETE (FILLED); the stub has no ESPN id, the twin has one, both are MLS; the snapshot parses, is the pinned one, and was captured BEFORE the twin's kickoff (kickoffMark, the
// repository's own predicate: an opening captured after kickoff is not an opening); the stub and the twin have home and away the same way round (the moneyline is copied as it stands, so
// a swapped pair would write the price of the wrong side); and this tier's evidence (no second ESPN-id row of the same two clubs within 3 days, the twin date is its Eastern date, the stub is
// the day before it, created 2026-06-30), re-read live by scripts/check-before-tier-stubs.mjs.
//
// NOT WRITTEN: change_log. The relay's own odds writers append a change_log row (`consumed` 0) for every opening_odds they set; whatever consumes those rows has not been audited here, so
// this step does not append one and the audit trail is the full-row backup and the outbox record. A reader of change_log will not see this fill.
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { has } from './plan-cross-date-stubs.mjs';
import { liveDeps, TABLE, SPORT_LABEL, REFERENCING, BLOCKING, ID_OK } from './apply-cross-date-stub-delete.mjs';
import { checkAll, readWindow } from './check-before-tier-stubs.mjs';
import { evidenceProblems, CREATED_DAY, APPROVED_RECORD } from './apply-cross-date-stub-delete-day-before.mjs';
import { resolveTeamKey } from '../src/identity-resolver.js';
import { kickoffMark } from '../src/odds-kickoff.js';

export { TABLE, SPORT_LABEL, CREATED_DAY, APPROVED_RECORD };
// Ids are BOUND here (never written into the SQL), so this is hygiene; it allows the spaces that real twin ids carry ("FIFA World Cup 2026_..."), which ID_OK does not.
export const ID_BOUND = /^[A-Za-z0-9_.: -]+$/;
export const EXPECT = 4;
export const RELATION = 'before';
export const ACTION = 'FILL-THEN-DELETE';
export const FILL_COLUMN = 'opening_odds';
// Read from the production archive 2026-12-19 (Cloudflare D1 connector, SELECT only): the snapshot each stub holds and the twin lacks.
export const PINNED = {
  '2026-07-31-mls-chi-clt': { captured_at: '2026-07-31T10:00:24.179Z', moneyline: { home: -190, away: 390 } },
  '2026-07-31-mls-rbny-orl': { captured_at: '2026-07-31T10:00:24.179Z', moneyline: { home: 110, away: 185 } },
  '2026-07-31-mls-skc-hou': { captured_at: '2026-07-31T10:00:24.179Z', moneyline: { home: 200, away: 120 } },
  '2026-09-04-mls-sea-rbny': { captured_at: '2026-09-04T10:01:04.970Z', moneyline: { home: -115, away: 250, draw: 280 } },
};

const NONE = BLOCKING.map((t) => `AND NOT EXISTS (SELECT 1 FROM ${t} WHERE game_id = ${TABLE}.id)`).join(' ');
export const FILL_SQL = `UPDATE ${TABLE} SET ${FILL_COLUMN} = ? WHERE id = ? AND sport = '${SPORT_LABEL}' AND (${FILL_COLUMN} IS NULL OR ${FILL_COLUMN} = '') AND espn_event_id IS NOT NULL AND espn_event_id <> ''`;
export const DELETE_SQL = `DELETE FROM ${TABLE} WHERE id = ? AND sport = '${SPORT_LABEL}' AND (espn_event_id IS NULL OR espn_event_id = '') AND ${FILL_COLUMN} IS NOT NULL AND ${FILL_COLUMN} <> '' AND EXISTS (SELECT 1 FROM ${TABLE} AS t WHERE t.id = ? AND t.sport = '${SPORT_LABEL}' AND t.${FILL_COLUMN} = ${TABLE}.${FILL_COLUMN}) ${NONE}`;

const stable = (row) => JSON.stringify(row, Object.keys(row).sort());
const withoutFill = (row) => { const { [FILL_COLUMN]: _gone, ...rest } = row; return stable(rest); };

/** The approved rows: this tier, out of the committed plan record. Throws unless the record is exactly what was approved. */
export function approvedRows(record) {
  if (record === null || typeof record !== 'object' || !Array.isArray(record.rows)) throw new Error('the approved record has no rows');
  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');
  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);
  const rows = record.rows.filter((r) => r.table === TABLE && r.action === ACTION && r.relation === RELATION);
  if (rows.length !== EXPECT) throw new Error(`the approved record holds ${rows.length} rows of this tier, ${EXPECT} expected`);
  const ids = rows.map((r) => r.stub);
  if (new Set(ids).size !== ids.length) throw new Error('the approved stub ids are not distinct');
  if (new Set(rows.map((r) => r.twin)).size !== rows.length) throw new Error('two approved stubs share one twin, which this step does not resolve');
  for (const r of rows) {
    if (typeof r.stub !== 'string' || !ID_OK.test(r.stub)) throw new Error(`an approved stub id is not a plain id: ${JSON.stringify(r.stub)}`);
    if (typeof r.twin !== 'string' || !ID_BOUND.test(r.twin)) throw new Error(`${r.stub}: the approved twin id is not a plain id: ${JSON.stringify(r.twin)}`);
    if (r.twin_table !== TABLE) throw new Error(`${r.stub}: the approved twin is in ${r.twin_table}, not ${TABLE}`);
    if (JSON.stringify(r.fill) !== JSON.stringify([FILL_COLUMN])) throw new Error(`${r.stub}: the approved fill is ${JSON.stringify(r.fill)}, not ${JSON.stringify([FILL_COLUMN])}`);
    if (PINNED[r.stub] === undefined) throw new Error(`${r.stub}: no snapshot is pinned for this stub`);
  }
  return rows;
}

/** Parse one opening_odds string: an object with a readable captured_at and a moneyline object. Never throws; says what is wrong. */
export function snapshotOf(raw) {
  const problems = [];
  if (typeof raw !== 'string' || raw === '') return { obj: null, problems: ['opening_odds is not a non-empty string'] };
  let obj = null;
  try { obj = JSON.parse(raw); } catch { return { obj: null, problems: ['opening_odds is not JSON'] }; }
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return { obj: null, problems: ['opening_odds is not a JSON object'] };
  if (typeof obj.captured_at !== 'string' || !Number.isFinite(Date.parse(obj.captured_at))) problems.push('opening_odds has no readable captured_at');
  if (obj.moneyline === null || typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)) problems.push('opening_odds has no moneyline object');
  return { obj, problems };
}

const sameMoney = (a, b) => {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
};

/** Is this opening_odds string exactly the approved snapshot of this stub (captured_at and moneyline)? */
export function matchesPin(raw, pin) {
  const s = snapshotOf(raw);
  return s.problems.length === 0 && s.obj.captured_at === pin.captured_at && sameMoney(s.obj.moneyline, pin.moneyline);
}

/** The UPDATE: the stub's own opening_odds string onto its twin. */
export function fillStatement(twinId, value) {
  if (typeof twinId !== 'string' || !ID_BOUND.test(twinId)) throw new Error('refusing to build a fill for a twin id that is not a plain id');
  const s = snapshotOf(value);
  if (s.problems.length > 0) throw new Error(`refusing to build a fill from a value that is not a snapshot: ${s.problems.join('; ')}`);
  return { sql: FILL_SQL, params: [value, twinId] };
}

/** The DELETE of one stub, which goes only while its twin holds a byte-identical opening_odds. */
export function deleteStatement(stubId, twinId) {
  for (const id of [stubId, twinId]) if (typeof id !== 'string' || !ID_BOUND.test(id)) throw new Error('refusing to build a DELETE with an id that is not a plain id');
  return { sql: DELETE_SQL, params: [stubId, twinId] };
}

/** One pair against the rows read live. stub is undefined when it is gone. Returns { state: FILL | FILLED | DONE | null, problems }. */
export function pairState(a, stub, twin) {
  const p = [];
  const pin = PINNED[a.stub];
  if (twin === undefined) return { state: null, problems: [`${a.stub}: its twin ${a.twin} was not read back`] };
  if (twin.sport !== SPORT_LABEL) p.push(`${a.stub}: its twin is not ${SPORT_LABEL} (${twin.sport})`);
  if (!has(twin.espn_event_id)) p.push(`${a.stub}: its twin has no ESPN event id`);
  const tv = twin[FILL_COLUMN];
  if (stub === undefined) {
    if (typeof tv === 'string' && matchesPin(tv, pin)) return { state: 'DONE', problems: p };
    p.push(`${a.stub}: the stub is gone and its twin does not hold the approved snapshot (captured_at ${pin.captured_at}); the backup is the only copy`);
    return { state: null, problems: p };
  }
  if (has(stub.espn_event_id)) p.push(`${a.stub}: it has an ESPN event id (${stub.espn_event_id}), so it is not a stub`);
  if (stub.sport !== SPORT_LABEL) p.push(`${a.stub}: the stub is not ${SPORT_LABEL} (${stub.sport})`);
  const snap = snapshotOf(stub[FILL_COLUMN]);
  if (snap.problems.length > 0) p.push(...snap.problems.map((x) => `${a.stub}: the stub's ${x}`));
  else {
    if (!matchesPin(stub[FILL_COLUMN], pin)) p.push(`${a.stub}: the stub's snapshot is not the approved one (captured_at ${snap.obj.captured_at}; approved ${pin.captured_at})`);
    const mark = kickoffMark(snap.obj.captured_at, twin.start_time);
    if (mark.verified !== true) p.push(`${a.stub}: the snapshot was not captured before the twin's kickoff (captured_at ${snap.obj.captured_at}, twin start_time ${twin.start_time ?? 'absent'})`);
  }
  if (resolveTeamKey(stub.home) !== resolveTeamKey(twin.home) || resolveTeamKey(stub.away) !== resolveTeamKey(twin.away)) p.push(`${a.stub}: home and away are not the same way round on the stub (${stub.home} v ${stub.away}) and the twin (${twin.home} v ${twin.away}); the moneyline would be copied onto the wrong side`);
  let state = null;
  if (tv === null || tv === undefined || tv === '') state = 'FILL';
  else if (tv === stub[FILL_COLUMN]) state = 'FILLED';
  else p.push(`${a.stub}: its twin already holds a different opening_odds (${String(tv).slice(0, 80)})`);
  return { state, problems: p };
}

/** The planner's own verdict, live, for the pairs that still have their stub. FILL expects FILL-THEN-DELETE, FILLED expects DELETE (the twin now holds what the stub holds). */
export function planProblems(states, live) {
  const p = [];
  const byStub = new Map(live.rows.filter((r) => r.table === TABLE).map((r) => [r.stub, r]));
  for (const { a, state } of states) {
    if (state !== 'FILL' && state !== 'FILLED') continue;
    const r = byStub.get(a.stub);
    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }
    const want = state === 'FILL' ? ACTION : 'DELETE';
    if (r.action !== want) p.push(`${a.stub}: the live plan says ${r.action} (${r.reason}), not ${want}`);
    if (state === 'FILL' && JSON.stringify(r.fill) !== JSON.stringify([FILL_COLUMN])) p.push(`${a.stub}: the live plan would fill ${JSON.stringify(r.fill)}, not ${JSON.stringify([FILL_COLUMN])}`);
    if (r.relation !== RELATION) p.push(`${a.stub}: the live relation is ${r.relation}, not ${RELATION}`);
    if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(`${a.stub}: the live twin is ${r.twin_table}:${r.twin}, the approved twin is ${a.twin}`);
    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(`${a.stub}: the dates moved (${r.stub_date} and ${r.twin_date}; approved ${a.stub_date} and ${a.twin_date})`);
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
  lines.push(`approved: ${approved.length} stubs (${new Set(twinIds).size} distinct twins) from ${APPROVED_RECORD}; pinned snapshots: ${Object.keys(PINNED).length}; live state: ${count('FILL')} to fill and delete, ${count('FILLED')} filled and waiting to delete, ${count('DONE')} done`);
  if (stateProblems.length > 0) return refused(`${stateProblems.length} problem(s):\n${stateProblems.slice(0, 20).map((x) => `  ${x}`).join('\n')}`, { problems: stateProblems });
  const present = states.filter((s) => s.state === 'FILL' || s.state === 'FILLED');
  if (present.length === 0) {
    lines.push(`already applied: every approved stub is gone and every twin holds its approved snapshot; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, alreadyApplied: true } };
  }
  const presentApproved = present.map((s) => s.a);
  const presentIds = presentApproved.map((a) => a.stub);
  const live = await deps.livePlan();
  const results = await deps.evidence(presentApproved);
  const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results)];
  lines.push(`evidence re-read live: ${results.filter((r) => r.verdict === 'no-other-game').length} of ${results.length} stubs have no second ESPN-id row of the same two clubs in the window; ${results.filter((r) => r.twin_date_is_eastern_date === true).length} twin dates are Eastern dates; ${results.filter((r) => r.stub_is_day_before_twin === true).length} stubs are the day before; ${results.filter((r) => r.stub_created_day === CREATED_DAY).length} were created on ${CREATED_DAY}`);
  if (problems.length > 0) return refused(`${problems.length} problem(s):\n${problems.slice(0, 20).map((x) => `  ${x}`).join('\n')}`, { problems });
  const refsBefore = await deps.refCounts(presentIds);
  lines.push(`rows in other tables that name the ${presentIds.length} stubs (game_id), before: ${REFERENCING.map((t) => `${t} ${refsBefore[t]}`).join(', ')}`);
  const blocked = BLOCKING.filter((t) => refsBefore[t] !== 0);
  if (blocked.length > 0) return refused(`${blocked.map((t) => `${t} ${refsBefore[t]}`).join(', ')} now name an approved stub`, { refsBefore });
  const sportBefore = await deps.sportCount();
  const stubRows = presentIds.map((id) => rows.get(id));
  const twinRows = twinIds.map((id) => rows.get(id));
  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts: new Date().toISOString(), mode, table: TABLE, count: approved.length, approved_record: APPROVED_RECORD, pinned: PINNED, states: states.map((s) => ({ stub: s.a.stub, twin: s.a.twin, state: s.state })), stubs: stubRows, twins: twinRows }, null, 2));
  lines.push(`${SPORT_LABEL} rows in ${TABLE}: ${sportBefore}; ${stubRows.length} stubs and ${twinRows.length} twins read whole${backupPath === undefined ? '' : ` and written to ${backupPath}`}`);
  for (const s of states) lines.push(`  ${s.state}  ${s.a.stub} -> ${s.a.twin}  snapshot captured_at ${PINNED[s.a.stub].captured_at} moneyline ${JSON.stringify(PINNED[s.a.stub].moneyline)}`);
  if (mode === 'plan') {
    lines.push(`plan only: ${present.length} pairs validated against the live archive; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, states: states.map((s) => ({ stub: s.a.stub, state: s.state })), refsBefore, sportBefore } };
  }
  let filled = 0;
  let deleted = 0;
  const failed = (what) => ({ code: 1, lines: [...lines, `FAILED: ${what}`], artifact: { mode, applied: true, filled, deleted, refsBefore, sportBefore } });
  for (const { a, state } of present) {
    const stub = rows.get(a.stub);
    const twinBefore = rows.get(a.twin);
    if (state === 'FILL') {
      const changes = await deps.fill(fillStatement(a.twin, stub[FILL_COLUMN]));
      lines.push(`${a.twin}: the fill changed ${changes} rows`);
      if (changes !== 1) return failed(`the fill of ${a.twin} changed ${changes} rows, 1 expected`);
      filled++;
    }
    const [twinNow] = await deps.rowsOf([a.twin]);
    if (twinNow === undefined) return failed(`${a.twin} is gone after the fill`);
    if (twinNow[FILL_COLUMN] !== stub[FILL_COLUMN]) return failed(`${a.twin} does not hold the stub's opening_odds after the fill`);
    if (withoutFill(twinNow) !== withoutFill(twinBefore)) return failed(`${a.twin} changed in a column other than ${FILL_COLUMN}`);
    const changes = await deps.del(deleteStatement(a.stub, a.twin));
    lines.push(`${a.stub}: the DELETE changed ${changes} rows`);
    if (changes !== 1) return failed(`the DELETE of ${a.stub} changed ${changes} rows, 1 expected`);
    deleted++;
    if ((await deps.existing([a.stub])).size !== 0) return failed(`${a.stub} still exists after the DELETE`);
    const [twinAfter] = await deps.rowsOf([a.twin]);
    if (twinAfter === undefined || stable(twinAfter) !== stable(twinNow)) return failed(`${a.twin} is gone or changed after the DELETE`);
  }
  const sportAfter = await deps.sportCount();
  if (sportAfter !== sportBefore - deleted) return failed(`${SPORT_LABEL} rows went from ${sportBefore} to ${sportAfter}, a fall of ${sportBefore - sportAfter}, not ${deleted}`);
  const refsAfter = await deps.refCounts(presentIds);
  lines.push(`read-back: ${filled} twins filled and ${deleted} stubs deleted, each twin holds its stub's opening_odds byte for byte and is otherwise unchanged; ${SPORT_LABEL} rows ${sportBefore} -> ${sportAfter}`);
  lines.push(`rows in other tables that name the deleted ids (game_id), after: ${REFERENCING.map((t) => `${t} ${refsAfter[t]}`).join(', ')} (not touched)`);
  lines.push(`applied: ${filled} twins filled, ${deleted} stubs deleted; backup ${backupPath}`);
  return { code: 0, lines, artifact: { mode, applied: true, filled, deleted, refsBefore, refsAfter, sportBefore, sportAfter } };
}

async function call(relay, secret, q) {
  const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON`); }
  if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);
  return body;
}

/** The only two writes this script sends: the fill UPDATE and the guarded DELETE, by exact text. Answers the change count. */
export async function write(relay, secret, q) {
  const two = Array.isArray(q.params) && q.params.length === 2 && q.params.every((x) => typeof x === 'string');
  const plain = (id) => typeof id === 'string' && ID_BOUND.test(id);
  const okFill = q.sql === FILL_SQL && two && snapshotOf(q.params[0]).problems.length === 0 && plain(q.params[1]);
  const okDelete = q.sql === DELETE_SQL && two && plain(q.params[0]) && plain(q.params[1]);
  if (!okFill && !okDelete) throw new Error('the only writes this script sends are the fill UPDATE and the guarded DELETE that fillStatement and deleteStatement build');
  const body = await call(relay, secret, q);
  const changes = body.meta === null || body.meta === undefined ? undefined : body.meta.changes;
  if (!Number.isInteger(changes)) throw new Error('the write did not answer an integer change count');
  return changes;
}

export function liveDepsFill(relay, secret) {
  return {
    ...liveDeps(relay, secret),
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
  const backupPath = `outbox/apply-cross-date-stub-fill-delete-backup-${mode}-${stamp}.json`;
  const res = await run({ record, mode, confirm: arg('--confirm-count'), backupPath, deps: liveDepsFill(relay, secret) });
  for (const l of res.lines) console.log(l);
  fs.writeFileSync(`outbox/apply-cross-date-stub-fill-delete-${mode}-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), code: res.code, lines: res.lines, ...res.artifact }, null, 2));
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
  const tmp = fs.mkdtempSync('/tmp/apply-fill-delete-');
  const bk = (name) => `${tmp}/${name}.json`;
  const SECRET = 'test-secret';
  const ALLOWED = ['regular_season_games', 'postseason_games', 'briefs', 'odds_history', 'game_thread_notes', 'change_log'];
  const COLS = ['id', 'sport', 'league', 'date', 'home', 'away', 'home_score', 'away_score', 'venue', 'streams', 'note', 'tags', 'crew', 'local_note', 'created_at', 'opening_odds', 'closing_odds', 'drama_peak', 'drama_arc', 'espn_event_id', 'went_to_ot', 'finalized_at', 'start_time', 'importance', 'inplay_odds', 'bsd_event_id', 'home_team_id', 'away_team_id', 'phase'];
  // the four strings exactly as the production archive held them on 2026-12-19 (Cloudflare D1 connector, SELECT only), typed here independently of PINNED so that a typo in either shows
  const RAW = {
    '2026-07-31-mls-chi-clt': '{"source":"draftkings","captured_at":"2026-07-31T10:00:24.179Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"},"moneyline":{"home":-190,"away":390}}',
    '2026-07-31-mls-rbny-orl': '{"source":"draftkings","captured_at":"2026-07-31T10:00:24.179Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"},"moneyline":{"home":110,"away":185}}',
    '2026-07-31-mls-skc-hou': '{"source":"draftkings","captured_at":"2026-07-31T10:00:24.179Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"},"moneyline":{"home":200,"away":120}}',
    '2026-09-04-mls-sea-rbny': '{"source":"draftkings","captured_at":"2026-09-04T10:01:04.970Z","_oddsProof":{"adapterId":"odds-api","sourceId":"odds-api-the-odds-api"},"moneyline":{"home":-115,"away":250,"draw":280}}',
  };
  const oddsOf = (stub) => RAW[stub];
  // the four real pairs, with the club spellings the archive holds on each side
  const PAIRS = [
    { stub: '2026-07-31-mls-chi-clt', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_chicago_charlotte', td: '2026-08-01', st: '2026-08-02T00:30Z', th: 'Chicago', ta: 'Charlotte', sh: 'Chicago Fire FC', sa: 'Charlotte FC', espn: '761704' },
    { stub: '2026-07-31-mls-rbny-orl', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_redbullny_orlando', td: '2026-08-01', st: '2026-08-01T23:30Z', th: 'Red Bull NY', ta: 'Orlando', sh: 'Red Bull New York', sa: 'Orlando City', espn: '761696' },
    { stub: '2026-07-31-mls-skc-hou', sd: '2026-07-31', twin: 'FIFA World Cup 2026_2026-08-01_kansascity_houston', td: '2026-08-01', st: '2026-08-02T00:30Z', th: 'Kansas City', ta: 'Houston', sh: 'Sporting Kansas City', sa: 'Houston Dynamo FC', espn: '761706' },
    { stub: '2026-09-04-mls-sea-rbny', sd: '2026-09-04', twin: 'MLS_2026-09-05_e761780', td: '2026-09-05', st: '2026-09-06T00:30Z', th: 'Seattle', ta: 'Red Bull NY', sh: 'Seattle Sounders FC', sa: 'Red Bull New York', espn: '761780' },
  ];
  const stubRow = (p) => ({ id: p.stub, sport: 'MLS', league: null, date: p.sd, home: p.sh, away: p.sa, created_at: '2026-06-30 17:13:26', opening_odds: oddsOf(p.stub) });
  const twinRow = (p) => ({ id: p.twin, sport: 'MLS', league: 'MLS', date: p.td, home: p.th, away: p.ta, home_score: 2, away_score: 1, venue: 'Some Park', streams: 'Apple TV', created_at: `${p.td} 10:00:15`, espn_event_id: p.espn, start_time: p.st, finalized_at: '2026-08-02 02:40:03', bsd_event_id: '5177' });
  const sameDayStub = { id: '2026-08-01-mls-rbny-orl', sport: 'MLS', league: null, date: '2026-08-01', home: 'Red Bull New York', away: 'Orlando City', created_at: '2026-07-06 13:49:51', opening_odds: JSON.stringify({ source: 'draftkings', captured_at: '2026-08-01T10:00:23.855Z', moneyline: { home: 125, away: 160 } }) };
  const miaStub = { id: '2026-07-31-mls-mia-clb', sport: 'MLS', league: null, date: '2026-07-31', home: 'Inter Miami CF', away: 'Columbus Crew', created_at: '2026-06-30 17:13:26' };
  const miaTwin = { id: 'FIFA World Cup 2026_2026-08-01_miami_columbus', sport: 'MLS', league: 'MLS', date: '2026-08-01', home: 'Miami', away: 'Columbus', home_score: 2, away_score: 2, venue: 'Nu Stadium', created_at: '2026-08-01 10:00:14', espn_event_id: '761701', start_time: '2026-08-02T00:10Z', finalized_at: '2026-08-02 02:15:03' };
  // a real SQLite behind a stub of the relay's /d1/execute (same table check, same bind, same meta.changes); `o` switches failures on
  const mkWorld = async (o = {}) => {
    const db = new DatabaseSync(':memory:');
    for (const t of ['regular_season_games', 'postseason_games']) db.exec(`CREATE TABLE ${t} (${COLS.map((c) => (c === 'id' ? 'id TEXT PRIMARY KEY' : c)).join(', ')})`);
    for (const t of ['briefs', 'odds_history', 'game_thread_notes']) db.exec(`CREATE TABLE ${t} (game_id TEXT)`);
    db.exec('CREATE TABLE change_log (id INTEGER PRIMARY KEY, game_id TEXT, source TEXT, field TEXT, old_value TEXT, new_value TEXT, ts TEXT, consumed INTEGER)');
    const ins = (row) => { const cols = Object.keys(row); db.prepare(`INSERT INTO regular_season_games (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).run(...cols.map((c) => row[c])); };
    for (const p of PAIRS) { ins(stubRow(p)); ins(twinRow(p)); }
    ins(sameDayStub); ins(miaStub); ins(miaTwin);
    for (let i = 0; i < 60; i++) ins({ id: `noise-mls-${i}`, sport: 'MLS', league: 'MLS', date: `2026-05-${String(1 + (i % 28)).padStart(2, '0')}`, home: `Noise Home ${i}`, away: `Noise Away ${i}`, espn_event_id: `9${i}`, start_time: `2026-05-${String(1 + (i % 28)).padStart(2, '0')}T23:00Z`, created_at: '2026-05-01 10:00:00' });
    for (let i = 0; i < 20; i++) ins({ id: `noise-nba-${i}`, sport: 'NBA', league: 'NBA', date: '2026-05-02', home: `Hawks${i}`, away: `Celtics${i}`, espn_event_id: `8${i}`, created_at: '2026-05-01 10:00:00' });
    db.prepare("INSERT INTO change_log (game_id, source, field, old_value, new_value, ts, consumed) VALUES (?,?,?,?,?,?,0)").run(PAIRS[0].stub, 'odds_api', 'opening_odds', null, oddsOf(PAIRS[0].stub), '2026-07-31T10:00:24.317Z');
    const w = { db, sent: [], failDelete: o.failDelete ?? 0, failFill: o.failFill ?? 0, badMeta: o.badMeta === true, deletesSeen: 0, fillsSeen: 0 };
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
        if (/^UPDATE/.test(j.sql) && w.failFill > 0 && ++w.fillsSeen === w.failFill) return send(500, { ok: false, error: 'injected' });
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
    w.deps = liveDepsFill(w.relay, SECRET);
    w.close = () => new Promise((r) => server.close(r));
    w.writes = () => w.sent.filter((q) => !/^SELECT/i.test(q.sql.trim()));
    w.dump = () => JSON.stringify(ALLOWED.map((t) => db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map((r) => ({ ...r }))));
    w.row = (id) => { const r = db.prepare('SELECT * FROM regular_season_games WHERE id = ?').get(id); return r === undefined ? undefined : { ...r }; };
    w.set = (id, cols) => { const k = Object.keys(cols); db.prepare(`UPDATE regular_season_games SET ${k.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...k.map((c) => cols[c]), id); };
    w.mlsCount = () => Number(db.prepare("SELECT COUNT(*) AS n FROM regular_season_games WHERE sport = 'MLS'").get().n);
    return w;
  };

  // ---- the record is what the REAL planner says about the pristine world, so the plan rows have the planner's own shape
  const pristine = await mkWorld();
  const plan0 = await val(() => pristine.deps.livePlan());
  const record = { ts: 'x', sport: SPORT_LABEL, wrote_nothing: true, rows: plan0.rows ?? [] };
  await pristine.close();
  eq('the real planner, on the fixture, says FILL-THEN-DELETE for the four pairs and DELETE for the unapproved Miami stub', [record.rows.filter((r) => r.action === ACTION).map((r) => r.stub).sort(), record.rows.filter((r) => r.action === 'DELETE').map((r) => r.stub)], [PAIRS.map((p) => p.stub).sort(), [miaStub.id]]);
  eq('every one of the four fills exactly opening_odds, relation before, on the real twin', record.rows.filter((r) => r.action === ACTION).map((r) => [r.fill, r.relation, r.twin === PAIRS.find((p) => p.stub === r.stub).twin]).every((x) => JSON.stringify(x) === JSON.stringify([[FILL_COLUMN], RELATION, true])), true);

  // ---- approvedRows
  eq('approvedRows: the four, in plan order', valSync(() => approvedRows(record).map((r) => r.stub)), record.rows.filter((r) => r.action === ACTION).map((r) => r.stub));
  const extraRow = { ...record.rows.find((r) => r.action === ACTION), stub: 'x-post', twin: 'x-post-twin' };
  eq('approvedRows: a postseason row of the same action and relation is not the tier', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...extraRow, table: 'postseason_games' }] }).length), EXPECT);
  eq('approvedRows: a row of the same action in another relation is not the tier', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...extraRow, relation: 'after-utc' }] }).length), EXPECT);
  eq('approvedRows: a row of the same relation in another action is not the tier', valSync(() => approvedRows({ ...record, rows: [...record.rows, { ...extraRow, action: 'HOLD' }] }).length), EXPECT);
  eq('approvedRows: a DELETE row is not the tier', valSync(() => approvedRows(record).some((r) => r.stub === miaStub.id)), false);
  eq('approvedRows: 3 rows of the tier is not 4', await threw(() => approvedRows({ ...record, rows: record.rows.filter((r) => r.stub !== PAIRS[0].stub) })), `the approved record holds ${EXPECT - 1} rows of this tier, ${EXPECT} expected`);
  eq('approvedRows: 5 rows of the tier is not 4', await threw(() => approvedRows({ ...record, rows: [...record.rows, { ...record.rows.find((r) => r.action === ACTION), stub: 'x-extra', twin: 'x-extra-twin' }] })), `the approved record holds ${EXPECT + 1} rows of this tier, ${EXPECT} expected`);
  eq('approvedRows: a record that is not a plan is refused', await threw(() => approvedRows({ ...record, wrote_nothing: false })), 'the approved record does not say wrote_nothing: true, so it is not a plan');
  eq('approvedRows: another sport is refused', await threw(() => approvedRows({ ...record, sport: 'NBA' })), 'the approved record is for "NBA", not MLS');
  eq('approvedRows: no rows at all is refused', await threw(() => approvedRows({ wrote_nothing: true, sport: SPORT_LABEL })), 'the approved record has no rows');
  const withRow = (stub, patch) => ({ ...record, rows: record.rows.map((r) => (r.stub === stub ? { ...r, ...patch } : r)) });
  eq('approvedRows: a repeated stub id is refused', await threw(() => approvedRows(withRow(PAIRS[1].stub, { stub: PAIRS[0].stub }))), 'the approved stub ids are not distinct');
  eq('approvedRows: two stubs on one twin are refused', await threw(() => approvedRows(withRow(PAIRS[1].stub, { twin: PAIRS[0].twin }))), 'two approved stubs share one twin, which this step does not resolve');
  eq('approvedRows: a stub id that is not plain is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { stub: "x'; DROP TABLE y; --" })))).startsWith('an approved stub id is not a plain id'), true);
  eq('approvedRows: a twin id that is not plain is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { twin: "x'; DROP" })))).includes('the approved twin id is not a plain id'), true);
  eq('approvedRows: a twin in another table is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { twin_table: 'postseason_games' })))).includes('the approved twin is in postseason_games'), true);
  eq('approvedRows: a fill of another column is refused', (await said(() => approvedRows(withRow(PAIRS[0].stub, { fill: ['opening_odds', 'venue'] })))).includes('the approved fill is'), true);
  eq('approvedRows: a stub with no pinned snapshot is refused', (await said(() => approvedRows({ ...record, rows: record.rows.map((r) => (r.stub === PAIRS[0].stub ? { ...r, stub: '2026-07-31-mls-other', twin: 'FIFA World Cup 2026_other' } : r)) }))).includes('no snapshot is pinned for this stub'), true);
  const real = JSON.parse(fs.readFileSync(APPROVED_RECORD, 'utf8'));
  eq('the committed approved record gives exactly the four pinned stubs', valSync(() => approvedRows(real).map((r) => r.stub).sort()), Object.keys(PINNED).sort());

  eq('the pins are the production snapshots: each raw string matches its own pin and no other', PAIRS.map((p) => PAIRS.map((q) => matchesPin(RAW[p.stub], PINNED[q.stub]))), [[true, false, false, false], [false, true, false, false], [false, false, true, false], [false, false, false, true]]);
  eq('the pins are exactly the four stubs, each with captured_at and a moneyline', [Object.keys(PINNED).sort(), Object.values(PINNED).every((x) => Object.keys(x).sort().join() === 'captured_at,moneyline')], [PAIRS.map((p) => p.stub).sort(), true]);
  // ---- snapshots (every call goes through valSync so a broken copy fails an assertion rather than crashing the test)
  const good = oddsOf(PAIRS[0].stub);
  const sp = (x) => valSync(() => snapshotOf(x).problems);
  const mp = (raw, pin) => valSync(() => matchesPin(raw, pin));
  eq('snapshotOf: a real snapshot has no problem', sp(good), []);
  eq('snapshotOf: null, an empty string and a number are not snapshots', [null, '', 5].map((x) => sp(x)[0]), ['opening_odds is not a non-empty string', 'opening_odds is not a non-empty string', 'opening_odds is not a non-empty string']);
  eq('snapshotOf: text that is not JSON', sp('{not json'), ['opening_odds is not JSON']);
  eq('snapshotOf: an array, a bare number and null are not objects', [sp('[1]'), sp('7'), sp('null')], [['opening_odds is not a JSON object'], ['opening_odds is not a JSON object'], ['opening_odds is not a JSON object']]);
  eq('snapshotOf: no captured_at, an unreadable one and a number', [sp('{"moneyline":{"home":1,"away":2}}'), sp('{"captured_at":"soon","moneyline":{"home":1,"away":2}}'), sp('{"captured_at":5,"moneyline":{"home":1,"away":2}}')], [['opening_odds has no readable captured_at'], ['opening_odds has no readable captured_at'], ['opening_odds has no readable captured_at']]);
  eq('snapshotOf: no moneyline, a null one, an array and a number', [sp('{"captured_at":"2026-07-31T10:00:24.179Z"}'), sp('{"captured_at":"2026-07-31T10:00:24.179Z","moneyline":null}'), sp('{"captured_at":"2026-07-31T10:00:24.179Z","moneyline":[1]}'), sp('{"captured_at":"2026-07-31T10:00:24.179Z","moneyline":5}')], [['opening_odds has no moneyline object'], ['opening_odds has no moneyline object'], ['opening_odds has no moneyline object'], ['opening_odds has no moneyline object']]);
  eq('matchesPin: the pinned snapshot matches, each of the four against its own pin', PAIRS.map((p) => mp(oddsOf(p.stub), PINNED[p.stub])), [true, true, true, true]);
  eq('matchesPin: another stub\'s snapshot does not', mp(oddsOf(PAIRS[1].stub), PINNED[PAIRS[0].stub]), false);
  eq('matchesPin: a later captured_at does not', mp(good.replace('10:00:24.179Z', '10:00:24.180Z'), PINNED[PAIRS[0].stub]), false);
  eq('matchesPin: a moneyline with one number changed does not', mp(good.replace('-190', '-191'), PINNED[PAIRS[0].stub]), false);
  eq('matchesPin: a moneyline with an extra key does not, one with its LAST sorted key missing does not, one with its first missing does not', [mp(good.replace('"away":390', '"away":390,"draw":1'), PINNED[PAIRS[0].stub]), mp(good.replace('"home":-190,', ''), PINNED[PAIRS[0].stub]), mp(good.replace(',"away":390', ''), PINNED[PAIRS[0].stub])], [false, false, false]);
  eq('matchesPin: a moneyline whose key is renamed does not', mp(good.replace('"away":390', '"awai":390'), PINNED[PAIRS[0].stub]), false);
  eq('matchesPin: the right captured_at with a null moneyline does not match (and does not throw)', mp('{"captured_at":"2026-07-31T10:00:24.179Z","moneyline":null}', PINNED[PAIRS[0].stub]), false);
  eq('matchesPin: something that is not a snapshot does not (and does not throw)', mp('nope', PINNED[PAIRS[0].stub]), false);

  // ---- the two statements, built and run for real
  const f1 = valSync(() => fillStatement(PAIRS[0].twin, good));
  eq('fillStatement: the fixed text, the value first and the twin second', [f1.sql, f1.params], [FILL_SQL, [good, PAIRS[0].twin]]);
  eq('fillStatement: a value that is not a snapshot is refused', (await said(() => fillStatement(PAIRS[0].twin, '{}'))).startsWith('refusing to build a fill from a value that is not a snapshot'), true);
  eq('fillStatement: a twin id that is not plain is refused', await threw(() => fillStatement("x'; DROP", good)), 'refusing to build a fill for a twin id that is not a plain id');
  const d1 = valSync(() => deleteStatement(PAIRS[0].stub, PAIRS[0].twin));
  eq('deleteStatement: the fixed text, the stub first and the twin second', [d1.sql, d1.params], [DELETE_SQL, [PAIRS[0].stub, PAIRS[0].twin]]);
  eq('deleteStatement: a stub id or a twin id that is not plain is refused', [await threw(() => deleteStatement("x'", PAIRS[0].twin)), await threw(() => deleteStatement(PAIRS[0].stub, 'a;b'))], ['refusing to build a DELETE with an id that is not a plain id', 'refusing to build a DELETE with an id that is not a plain id']);
  eq('the DELETE names the sport, the missing ESPN id, an odds-holding stub, a twin holding the same string and each blocking table', [DELETE_SQL.includes("sport = 'MLS'"), DELETE_SQL.includes("(espn_event_id IS NULL OR espn_event_id = '')"), DELETE_SQL.includes('opening_odds IS NOT NULL'), DELETE_SQL.includes('t.opening_odds = regular_season_games.opening_odds'), BLOCKING.every((t) => DELETE_SQL.includes(`FROM ${t} WHERE game_id = regular_season_games.id`))], [true, true, true, true, true]);
  eq('the fill names the sport, an empty opening_odds and an ESPN id that is present', [FILL_SQL.includes("sport = 'MLS'"), FILL_SQL.includes("(opening_odds IS NULL OR opening_odds = '')"), FILL_SQL.includes("espn_event_id IS NOT NULL AND espn_event_id <> ''")], [true, true, true]);
  // the guards, by running them
  const g = await mkWorld();
  const P = PAIRS[0];
  const fillOf = (twin, value) => val(() => g.deps.fill(fillStatement(twin, value)));
  const delOf = (stub, twin) => val(() => g.deps.del(deleteStatement(stub, twin)));
  eq('DELETE guard: a twin that does not hold the stub\'s odds yet takes nothing', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  eq('FILL guard: a stub (no ESPN id) is never filled', [await fillOf(P.stub, good), g.row(P.stub).opening_odds === good], [0, true]);
  eq('FILL guard: a row of another sport is never filled', [await fillOf('noise-nba-1', good), g.row('noise-nba-1').opening_odds ?? null], [0, null]);
  g.set(P.twin, { opening_odds: '{"already":"here"}' });
  eq('FILL guard: a twin that already holds a value is not overwritten', [await fillOf(P.twin, good), g.row(P.twin).opening_odds], [0, '{"already":"here"}']);
  eq('DELETE guard: a twin holding a DIFFERENT string takes nothing', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  g.set(P.twin, { opening_odds: null });
  eq('FILL: an empty twin is filled, once', [await fillOf(P.twin, good), g.row(P.twin).opening_odds === good, await fillOf(P.twin, good)], [1, true, 0]);
  g.db.prepare('INSERT INTO briefs (game_id) VALUES (?)').run(P.stub);
  eq('DELETE guard: a stub that a brief names is kept even when the twin holds its odds', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  g.db.prepare('DELETE FROM briefs').run(); g.db.prepare('INSERT INTO odds_history (game_id) VALUES (?)').run(P.stub);
  eq('DELETE guard: a stub that odds_history names is kept', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  g.db.prepare('DELETE FROM odds_history').run(); g.db.prepare('INSERT INTO game_thread_notes (game_id) VALUES (?)').run(P.stub);
  eq('DELETE guard: a stub that game_thread_notes names is kept', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  g.db.prepare('DELETE FROM game_thread_notes').run();
  eq('DELETE guard: a row that HAS an ESPN id is not a stub (the twin, named as the stub, with its own odds as the twin)', [await delOf(P.twin, P.twin), g.row(P.twin) !== undefined], [0, true]);
  g.set(P.stub, { espn_event_id: '555' });
  eq('DELETE guard: a stub that gained an ESPN id is kept', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  g.set(P.stub, { espn_event_id: null, opening_odds: null });
  eq('DELETE guard: a stub with no odds is kept (there is nothing to compare, and a NULL never equals)', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  g.set(P.stub, { opening_odds: good });
  eq('DELETE guard: the twin of ANOTHER pair does not stand in for this one', [await delOf(P.stub, PAIRS[1].twin), g.row(P.stub) !== undefined], [0, true]);
  g.set(P.stub, { sport: 'NBA' });
  eq('DELETE guard: a stub that is not MLS is kept', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  g.set(P.stub, { sport: 'MLS' });
  g.set(P.twin, { sport: 'NBA' });
  eq('DELETE guard: a twin that is not MLS does not count', [await delOf(P.stub, P.twin), g.row(P.stub) !== undefined], [0, true]);
  g.set(P.twin, { sport: 'MLS' });
  eq('DELETE: the stub goes while its twin holds the same string, once, and nothing else goes', [await delOf(P.stub, P.twin), g.row(P.stub), g.mlsCount(), await delOf(P.stub, P.twin)], [1, undefined, 60 + 4 + 3 + 3 + 1 - 1 - 0, 0]);
  await g.close();

  // ---- the write layer: only these two statements, by exact text, and an answer that must carry a change count
  const wl = await mkWorld();
  const sentBefore = () => wl.sent.length;
  eq('write: a DELETE that is not the guarded one is refused before it is sent', [await threw(() => write(wl.relay, SECRET, { sql: 'DELETE FROM regular_season_games', params: [] })), sentBefore()], ['the only writes this script sends are the fill UPDATE and the guarded DELETE that fillStatement and deleteStatement build', 0]);
  eq('write: the fill text with something added is refused', [(await threw(() => write(wl.relay, SECRET, { sql: `${FILL_SQL} OR 1=1`, params: [good, P.twin] }))) !== null, sentBefore()], [true, 0]);
  eq('write: the DELETE text with something added is refused', [(await threw(() => write(wl.relay, SECRET, { sql: `${DELETE_SQL} OR 1=1`, params: [P.stub, P.twin] }))) !== null, sentBefore()], [true, 0]);
  eq('write: a fill with the wrong number of params is refused', [(await threw(() => write(wl.relay, SECRET, { sql: FILL_SQL, params: [good] }))) !== null, sentBefore()], [true, 0]);
  eq('write: a fill with THREE params is refused', [(await threw(() => write(wl.relay, SECRET, { sql: FILL_SQL, params: [good, P.twin, 'x'] }))) !== null, (await threw(() => write(wl.relay, SECRET, { sql: DELETE_SQL, params: [P.stub, P.twin, 'x'] }))) !== null, sentBefore()], [true, true, 0]);
  eq('write: a fill whose value is not a snapshot is refused', [(await threw(() => write(wl.relay, SECRET, { sql: FILL_SQL, params: ['{}', P.twin] }))) !== null, sentBefore()], [true, 0]);
  eq('write: a fill whose twin id is not plain is refused', [(await threw(() => write(wl.relay, SECRET, { sql: FILL_SQL, params: [good, "a'b"] }))) !== null, sentBefore()], [true, 0]);
  eq('write: a DELETE with an id that is not plain is refused', [(await threw(() => write(wl.relay, SECRET, { sql: DELETE_SQL, params: ["a'b", P.twin] }))) !== null, (await threw(() => write(wl.relay, SECRET, { sql: DELETE_SQL, params: [P.stub, 'a;b'] }))) !== null, sentBefore()], [true, true, 0]);
  eq('write: a DELETE with params that are not strings is refused', [(await threw(() => write(wl.relay, SECRET, { sql: DELETE_SQL, params: [1, 2] }))) !== null, sentBefore()], [true, 0]);
  eq('write: the wrong secret is answered 401 and thrown, nothing changes', [await threw(() => write(wl.relay, 'wrong', { sql: FILL_SQL, params: [good, P.twin] })), wl.row(P.twin).opening_odds], ['d1 HTTP 401', null]);
  eq('write: a good fill sends the secret in X-FIELD-Relay, POSTs /d1/execute and answers the integer 1', [await val(() => write(wl.relay, SECRET, { sql: FILL_SQL, params: [good, P.twin] })), wl.sent.at(-1).secret, wl.sent.at(-1).method, wl.sent.at(-1).url], [1, SECRET, 'POST', '/d1/execute']);
  const bad = await mkWorld({ badMeta: true });
  eq('write: an answer with no integer change count is refused, not read as zero', await threw(() => write(bad.relay, SECRET, { sql: FILL_SQL, params: [good, P.twin] })), 'the write did not answer an integer change count');
  await bad.close(); await wl.close();
  eq('liveDepsFill: the first tiers\' reads, this tier\'s evidence and its two writes', ['existing', 'rowsOf', 'refCounts', 'sportCount', 'livePlan', 'evidence', 'fill', 'del'].every((k) => typeof liveDepsFill('http://x', 's')[k] === 'function'), true);

  // ---- pairState and planProblems, branch by branch
  const A = approvedRows(record)[0];
  const stub0 = { ...stubRow(PAIRS[0]), espn_event_id: null };
  const twin0 = twinRow(PAIRS[0]);
  eq('pairState: a stub holding the pin and an empty twin is FILL', valSync(() => pairState(A, stub0, twin0)), { state: 'FILL', problems: [] });
  eq('pairState: an empty-string twin is FILL too', valSync(() => pairState(A, stub0, { ...twin0, opening_odds: '' }).state), 'FILL');
  eq('pairState: a twin holding the stub\'s exact string is FILLED', valSync(() => pairState(A, stub0, { ...twin0, opening_odds: stub0.opening_odds })), { state: 'FILLED', problems: [] });
  eq('pairState: no stub and a twin holding the pin is DONE', valSync(() => pairState(A, undefined, { ...twin0, opening_odds: stub0.opening_odds })), { state: 'DONE', problems: [] });
  eq('pairState: no stub and an empty twin is a loss, refused', valSync(() => pairState(A, undefined, twin0).problems.length), 1);
  eq('pairState: no stub and a twin holding another snapshot is refused', valSync(() => pairState(A, undefined, { ...twin0, opening_odds: oddsOf(PAIRS[1].stub) }).state), null);
  eq('pairState: no twin is refused', valSync(() => pairState(A, stub0, undefined)), { state: null, problems: [`${A.stub}: its twin ${A.twin} was not read back`] });
  eq('pairState: each of seven breaks gives its own problem', [
    pairState(A, stub0, { ...twin0, sport: 'NBA' }).problems.some((x) => x.includes('its twin is not MLS')),
    pairState(A, stub0, { ...twin0, espn_event_id: null }).problems.some((x) => x.includes('its twin has no ESPN event id')),
    pairState(A, { ...stub0, espn_event_id: '9' }, twin0).problems.some((x) => x.includes('so it is not a stub')),
    pairState(A, { ...stub0, sport: 'NBA' }, twin0).problems.some((x) => x.includes('the stub is not MLS')),
    pairState(A, { ...stub0, opening_odds: null }, twin0).problems.some((x) => x.includes("the stub's opening_odds is not a non-empty string")),
    pairState(A, stub0, { ...twin0, start_time: null }).problems.some((x) => x.includes("not captured before the twin's kickoff")),
    pairState(A, stub0, { ...twin0, home: twin0.away, away: twin0.home }).problems.some((x) => x.includes('the same way round')),
  ], [true, true, true, true, true, true, true]);
  eq('pairState: only the home club different, and only the away club different, are each the wrong way round', [pairState(A, stub0, { ...twin0, home: 'Houston' }).problems.some((x) => x.includes('the same way round')), pairState(A, stub0, { ...twin0, away: 'Houston' }).problems.some((x) => x.includes('the same way round'))], [true, true]);
  eq('pairState: a snapshot captured exactly AT kickoff is not before it', valSync(() => pairState(A, stub0, { ...twin0, start_time: PINNED[A.stub].captured_at }).problems.some((x) => x.includes("not captured before"))), true);
  eq('pairState: an unapproved snapshot is named with both captured_at values', valSync(() => pairState(A, { ...stub0, opening_odds: stub0.opening_odds.replace('10:00:24.179Z', '10:00:25.000Z') }, twin0).problems.some((x) => x.includes('10:00:25.000Z') && x.includes('approved 2026-07-31T10:00:24.179Z'))), true);
  eq('pairState: a twin holding {} is not overwritten', valSync(() => pairState(A, stub0, { ...twin0, opening_odds: '{}' }).state), null);
  const row = (stub, o) => ({ table: TABLE, stub, twin: A.twin, twin_table: TABLE, stub_date: A.stub_date, twin_date: A.twin_date, relation: RELATION, action: ACTION, fill: [FILL_COLUMN], reason: 'r', ...o });
  const st = (state) => [{ a: A, state }];
  eq('planProblems: a matching FILL row has no problem; a matching DELETE row has none for FILLED', [planProblems(st('FILL'), { rows: [row(A.stub, {})] }), planProblems(st('FILLED'), { rows: [row(A.stub, { action: 'DELETE', fill: [] })] })], [[], []]);
  eq('planProblems: DONE pairs are not looked up', planProblems(st('DONE'), { rows: [] }), []);
  eq('planProblems: a stub missing from the live plan', planProblems(st('FILL'), { rows: [] }), [`${A.stub}: it is not in the live plan`]);
  eq('planProblems: a FILL pair the plan now calls HOLD', planProblems(st('FILL'), { rows: [row(A.stub, { action: 'HOLD', reason: 'pointed at' })] }).some((x) => x.includes('says HOLD (pointed at), not FILL-THEN-DELETE')), true);
  eq('planProblems: a FILLED pair the plan still calls FILL-THEN-DELETE', planProblems(st('FILLED'), { rows: [row(A.stub, {})] }).some((x) => x.includes('not DELETE')), true);
  eq('planProblems: a fill of more than opening_odds', planProblems(st('FILL'), { rows: [row(A.stub, { fill: ['opening_odds', 'venue'] })] }).some((x) => x.includes('would fill')), true);
  eq('planProblems: relation, twin and dates that moved, each its own problem', [planProblems(st('FILL'), { rows: [row(A.stub, { relation: 'after-utc' })] }).some((x) => x.includes('relation is after-utc')), planProblems(st('FILL'), { rows: [row(A.stub, { twin: 'other' })] }).some((x) => x.includes('the live twin is')), planProblems(st('FILL'), { rows: [row(A.stub, { twin_table: 'postseason_games' })] }).some((x) => x.includes('the live twin is')), planProblems(st('FILL'), { rows: [row(A.stub, { stub_date: '2026-07-30' })] }).some((x) => x.includes('the dates moved')), planProblems(st('FILL'), { rows: [row(A.stub, { twin_date: '2026-08-02' })] }).some((x) => x.includes('the dates moved'))], [true, true, true, true, true]);
  eq('planProblems: a row of another table is not this stub', planProblems(st('FILL'), { rows: [row(A.stub, { table: 'postseason_games' })] }), [`${A.stub}: it is not in the live plan`]);

  // ---- the whole run, on the real SQLite
  const sql = (q) => (q.sql === FILL_SQL ? 'FILL' : q.sql === DELETE_SQL ? 'DELETE' : 'OTHER');
  const dump0 = async () => { const w = await mkWorld(); const d = w.dump(); await w.close(); return d; };
  const pristineDump = await dump0();
  eq('the fixture dump is deterministic (so "unchanged" below means something)', await dump0(), pristineDump);
  // confirm: refused before ANY request, so not even a read
  for (const [name, c] of [['no count', undefined], ['a wrong count', '3'], ['the previous tier\'s count', '29'], ['a padded count', '4 ']]) {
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
  eq('plan mode: the backup holds the 4 stubs and the 4 twins whole, the states and the pins', bkp === null ? null : [bkp.stubs.length, bkp.twins.length, bkp.states.map((s) => s.state), bkp.stubs.every((x) => typeof x.opening_odds === 'string'), bkp.twins.every((x) => x.opening_odds === null), bkp.pinned[PAIRS[0].stub].captured_at], [4, 4, ['FILL', 'FILL', 'FILL', 'FILL'], true, true, PINNED[PAIRS[0].stub].captured_at]);
  eq('plan mode: says what it read and that nothing was written', [rp.lines.some((l) => /live state: 4 to fill and delete, 0 filled and waiting to delete, 0 done/.test(l)), rp.lines.some((l) => /evidence re-read live: 4 of 4 stubs have no second ESPN-id row/.test(l)), rp.lines.some((l) => /briefs 0, odds_history 0, game_thread_notes 0, change_log \d+/.test(l)), rp.lines.at(-1)], [true, true, true, 'plan only: 4 pairs validated against the live archive; nothing was written']);
  eq('plan mode: each pair is listed with its snapshot', PAIRS.every((p) => rp.lines.some((l) => l.includes(`FILL  ${p.stub} -> ${p.twin}`) && l.includes(PINNED[p.stub].captured_at))), true);
  await wp.close();
  // apply, the happy path
  const w1 = await mkWorld();
  const before = Object.fromEntries([...PAIRS.map((p) => p.twin), sameDayStub.id, miaStub.id, miaTwin.id, 'noise-mls-3', 'noise-nba-3'].map((id) => [id, w1.row(id)]));
  const countBefore = w1.mlsCount();
  const r1 = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('ok'), deps: w1.deps });
  eq('apply: code 0, 4 filled and 4 deleted', [r1.code, r1.artifact.filled, r1.artifact.deleted, r1.artifact.applied], [0, 4, 4, true]);
  eq('apply: exactly eight writes, each pair filled then deleted, in plan order', w1.writes().map((q) => [sql(q), q.params.at(-1) === undefined ? null : q.params.includes(PAIRS[0].twin) ? 0 : q.params.includes(PAIRS[1].twin) ? 1 : q.params.includes(PAIRS[2].twin) ? 2 : q.params.includes(PAIRS[3].twin) ? 3 : -1]), [['FILL', 0], ['DELETE', 0], ['FILL', 1], ['DELETE', 1], ['FILL', 2], ['DELETE', 2], ['FILL', 3], ['DELETE', 3]]);
  eq('apply: every stub is gone', PAIRS.map((p) => w1.row(p.stub)), [undefined, undefined, undefined, undefined]);
  eq('apply: every twin holds its stub\'s string byte for byte', PAIRS.map((p) => w1.row(p.twin).opening_odds === oddsOf(p.stub)), [true, true, true, true]);
  eq('apply: every twin is otherwise unchanged (all 28 other columns)', PAIRS.every((p) => { const a = { ...before[p.twin] }; const b = { ...w1.row(p.twin) }; delete a.opening_odds; delete b.opening_odds; return JSON.stringify(a) === JSON.stringify(b); }), true);
  eq('apply: the same-day stub of rbny-orl (its own, different snapshot), the Miami stub and twin, and the noise are untouched', [sameDayStub.id, miaStub.id, miaTwin.id, 'noise-mls-3', 'noise-nba-3'].every((id) => JSON.stringify(w1.row(id)) === JSON.stringify(before[id])), true);
  eq('apply: MLS rows fell by exactly 4 and change_log was not written', [countBefore - w1.mlsCount(), Number(w1.db.prepare('SELECT COUNT(*) AS n FROM change_log').get().n)], [4, 1]);
  const bko = JSON.parse(fs.readFileSync(bk('ok'), 'utf8'));
  eq('apply: the backup was written before the writes (it holds the stubs with their odds and the twins empty)', [bko.stubs.map((x) => x.id), bko.twins.every((x) => x.opening_odds === null), bko.stubs.map((x) => x.opening_odds === oddsOf(x.id))], [PAIRS.map((p) => p.stub), true, [true, true, true, true]]);
  eq('apply: the read-back line says what was checked', r1.lines.some((l) => /read-back: 4 twins filled and 4 stubs deleted, each twin holds its stub's opening_odds byte for byte and is otherwise unchanged; MLS rows \d+ -> \d+/.test(l)), true);
  const nw = w1.writes().length;
  const r1b = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('ok2'), deps: w1.deps });
  eq('apply again: already applied, code 0, no write at all', [r1b.code, w1.writes().length === nw, r1b.artifact.alreadyApplied, r1b.lines.at(-1).startsWith('already applied')], [0, true, true, true]);
  eq('plan again after apply: also already applied, writes nothing', (await runSafe({ record, mode: 'plan', backupPath: bk('ok3'), deps: w1.deps })).artifact.alreadyApplied, true);
  await w1.close();
  // a twin whose opening_odds is the empty string is still filled
  const we = await mkWorld(); we.set(PAIRS[0].twin, { opening_odds: '' });
  eq('apply: a twin holding the empty string is filled like a NULL one', [(await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('em'), deps: we.deps })).code, we.row(PAIRS[0].twin).opening_odds === oddsOf(PAIRS[0].stub)], [0, true]);
  await we.close();
  // refusals: ONE thing wrong refuses the whole run, nothing written, and the archive is byte for byte as it was
  let seq = 0;
  const refuseCase = async (name, mutate, re) => {
    const w = await mkWorld();
    mutate(w);
    const d = w.dump();
    const path = bk(`rf-${++seq}`);
    const r = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: path, deps: w.deps });
    eq(`refused: ${name}`, [r.code, w.writes().length, w.dump() === d, re.test(r.lines.at(-1)), fs.existsSync(path)], [1, 0, true, true, false]);
    await w.close();
  };
  await refuseCase('a stub whose snapshot is not the approved one (captured_at)', (w) => w.set(PAIRS[1].stub, { opening_odds: oddsOf(PAIRS[1].stub).replace('10:00:24.179Z', '10:00:24.180Z') }), /not the approved one/);
  await refuseCase('a stub whose snapshot is not the approved one (a moneyline number)', (w) => w.set(PAIRS[2].stub, { opening_odds: oddsOf(PAIRS[2].stub).replace('"home":200', '"home":201') }), /not the approved one/);
  await refuseCase('a stub whose opening_odds is not JSON', (w) => w.set(PAIRS[0].stub, { opening_odds: 'oops' }), /the stub's opening_odds is not JSON/);
  await refuseCase('a stub that gained an ESPN event id', (w) => w.set(PAIRS[3].stub, { espn_event_id: '555' }), /so it is not a stub|not in the live plan/);
  await refuseCase('a twin that lost its ESPN event id', (w) => w.set(PAIRS[0].twin, { espn_event_id: null }), /its twin has no ESPN event id/);
  await refuseCase('a twin that already holds a different opening_odds', (w) => w.set(PAIRS[1].twin, { opening_odds: '{"captured_at":"2026-08-01T10:00:00Z","moneyline":{"home":1,"away":2}}' }), /already holds a different opening_odds/);
  await refuseCase('a twin that holds {}', (w) => w.set(PAIRS[1].twin, { opening_odds: '{}' }), /already holds a different opening_odds/);
  await refuseCase('a twin with no start_time (kickoff cannot be read)', (w) => w.set(PAIRS[0].twin, { start_time: null }), /not captured before the twin's kickoff/);
  await refuseCase('a twin whose kickoff is before the snapshot was taken', (w) => w.set(PAIRS[3].twin, { start_time: '2026-09-04T09:00Z' }), /not captured before the twin's kickoff/);
  await refuseCase('a twin with home and away the other way round', (w) => w.set(PAIRS[2].twin, { home: 'Houston', away: 'Kansas City' }), /the same way round/);
  await refuseCase('a twin that is not MLS', (w) => w.set(PAIRS[0].twin, { sport: 'NBA' }), /its twin is not MLS|not in the live plan/);
  await refuseCase('a twin that is gone', (w) => w.db.prepare('DELETE FROM regular_season_games WHERE id = ?').run(PAIRS[0].twin), /was not read back/);
  await refuseCase('a stub that is gone while its twin lacks the snapshot', (w) => w.db.prepare('DELETE FROM regular_season_games WHERE id = ?').run(PAIRS[1].stub), /the stub is gone and its twin does not hold the approved snapshot/);
  await refuseCase('a brief that names a stub', (w) => w.db.prepare('INSERT INTO briefs (game_id) VALUES (?)').run(PAIRS[0].stub), /live plan says HOLD|now name an approved stub/);
  await refuseCase('an odds_history row that names a stub', (w) => w.db.prepare('INSERT INTO odds_history (game_id) VALUES (?)').run(PAIRS[1].stub), /live plan says HOLD|now name an approved stub/);
  await refuseCase('a game_thread_notes row that names a stub', (w) => w.db.prepare('INSERT INTO game_thread_notes (game_id) VALUES (?)').run(PAIRS[2].stub), /live plan says HOLD|now name an approved stub/);
  await refuseCase('a stub that holds a second loss-bearing column the twin leaves empty (a venue)', (w) => { w.set(PAIRS[0].stub, { venue: 'Somewhere' }); w.set(PAIRS[0].twin, { venue: null }); }, /would fill/);
  await refuseCase('a second ESPN-id game of the same two clubs near a stub', (w) => w.db.prepare('INSERT INTO regular_season_games (id, sport, league, date, home, away, espn_event_id, start_time, created_at) VALUES (?,?,?,?,?,?,?,?,?)').run('second-game', 'MLS', 'MLS', '2026-08-02', 'Chicago', 'Charlotte', '999111', '2026-08-02T23:30Z', '2026-08-02 10:00:00'), /OTHER-GAME|the live twin is|not in the live plan/);
  await refuseCase('a stub created on another day', (w) => w.set(PAIRS[1].stub, { created_at: '2026-07-06 10:00:00' }), /created on 2026-07-06, not 2026-06-30/);
  await refuseCase('a twin date that is not its Eastern date', (w) => w.set(PAIRS[2].twin, { start_time: '2026-08-02T15:00Z' }), /not its Eastern date|not captured before|not in the live plan/);
  // resumption: a run that died between a fill and its delete, or between pairs, is finished by the next run and by nothing else
  const wr = await mkWorld({ failDelete: 3 });
  const rr1 = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('rs1'), deps: wr.deps });
  eq('a run that dies on the 3rd DELETE stops with a failure', [rr1.code !== 0, wr.writes().filter((q) => sql(q) === 'FILL').length, wr.writes().filter((q) => sql(q) === 'DELETE').length], [true, 3, 3]);
  eq('...leaving pairs 1 and 2 done, pair 3 filled with its stub still there, pair 4 untouched', [PAIRS.map((p) => w1x(wr, p)).join(' ')], ['done done filled untouched']);
  wr.failDelete = 0;
  const wrBefore = wr.writes().length;
  const rr2 = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('rs2'), deps: wr.deps });
  eq('the next run resumes: 2 done, 1 waiting to delete, 1 to fill and delete', rr2.lines.some((l) => /live state: 1 to fill and delete, 1 filled and waiting to delete, 2 done/.test(l)), true);
  eq('...and reads the evidence for the 2 stubs that are still there, not the 4', rr2.lines.some((l) => /evidence re-read live: 2 of 2 stubs have no second ESPN-id row/.test(l)), true);
  eq('...writes only what is left: the 3rd pair\'s DELETE, then the 4th pair\'s fill and DELETE', wr.writes().slice(wrBefore).map((q) => sql(q)), ['DELETE', 'FILL', 'DELETE']);
  eq('...and ends exactly where an uninterrupted run ends', [rr2.code, rr2.artifact.filled, rr2.artifact.deleted, PAIRS.map((p) => w1x(wr, p)).join(' '), PAIRS.every((p) => wr.row(p.twin).opening_odds === oddsOf(p.stub))], [0, 1, 2, 'done done done done', true]);
  await wr.close();
  const wf = await mkWorld({ failFill: 2 });
  const rf1 = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('rf1'), deps: wf.deps });
  eq('a run that dies on the 2nd fill stops with a failure, pair 1 done and the rest untouched', [rf1.code !== 0, PAIRS.map((p) => w1x(wf, p)).join(' ')], [true, 'done untouched untouched untouched']);
  wf.failFill = 0;
  const rf2 = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('rf2'), deps: wf.deps });
  eq('...and the next run finishes the other three', [rf2.code, rf2.artifact.filled, rf2.artifact.deleted, PAIRS.map((p) => w1x(wf, p)).join(' ')], [0, 3, 3, 'done done done done']);
  await wf.close();
  // a DELETE that changes no row (the guard held) is a failure, not a success
  const wz = await mkWorld();
  const realDel = wz.deps.del;
  wz.deps.del = async () => 0;
  const rz = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('z'), deps: wz.deps });
  eq('a DELETE that changed 0 rows is a failure that says so', [rz.code, rz.lines.at(-1)], [1, `FAILED: the DELETE of ${PAIRS[0].stub} changed 0 rows, 1 expected`]);
  wz.deps.del = async (q) => { const c = await realDel(q); return c + 1; };
  const rz2 = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('z2'), deps: wz.deps });
  eq('a DELETE that reports more than one row is a failure too', rz2.code, 1);
  await wz.close();
  const wy = await mkWorld();
  const realFill = wy.deps.fill;
  wy.deps.fill = async () => 0;
  const ry = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('y'), deps: wy.deps });
  eq('a fill that changed 0 rows is a failure, and nothing is deleted', [ry.code, ry.lines.at(-1), wy.row(PAIRS[0].stub) !== undefined], [1, `FAILED: the fill of ${PAIRS[0].twin} changed 0 rows, 1 expected`, true]);
  wy.deps.fill = async (q) => { await realFill(q); wy.set(PAIRS[0].twin, { venue: 'tampered' }); return 1; };
  const ry2 = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('y2'), deps: wy.deps });
  eq('a twin that changed in another column during the fill is a failure, and the stub is not deleted', [ry2.code, /changed in a column other than opening_odds/.test(ry2.lines.at(-1)), wy.row(PAIRS[0].stub) !== undefined], [1, true, true]);
  await wy.close();
  const wx = await mkWorld();
  const realDel2 = wx.deps.del;
  wx.deps.del = async (q) => { const c = await realDel2(q); wx.set(PAIRS[0].twin, { venue: 'tampered after' }); return c; };
  const rx = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('x'), deps: wx.deps });
  eq('a twin that changed during the DELETE is a failure', [rx.code, /is gone or changed after the DELETE/.test(rx.lines.at(-1))], [1, true]);
  await wx.close();
  const wv = await mkWorld();
  const realDel3 = wv.deps.del;
  wv.deps.del = async (q) => { const c = await realDel3(q); wv.db.prepare("DELETE FROM regular_season_games WHERE id = 'noise-mls-7'").run(); return c; };
  const rv = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('v'), deps: wv.deps });
  eq('another MLS row that went with the DELETE is caught by the sport count', [rv.code, /MLS rows went from \d+ to \d+, a fall of 5, not 4/.test(rv.lines.at(-1))], [1, true]);
  await wv.close();
  const wu = await mkWorld();
  wu.deps.del = async () => 1;
  const ru = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('u'), deps: wu.deps });
  eq('a DELETE that claims 1 row and removed none is caught by the read-back', [ru.code, ru.lines.at(-1)], [1, `FAILED: ${PAIRS[0].stub} still exists after the DELETE`]);
  await wu.close();
  const wt = await mkWorld();
  wt.deps.fill = async () => 1;
  const rt = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('t'), deps: wt.deps });
  eq('a fill that claims 1 row and wrote none is caught by the read-back, and nothing is deleted', [rt.code, rt.lines.at(-1), wt.row(PAIRS[0].stub) !== undefined], [1, `FAILED: ${PAIRS[0].twin} does not hold the stub's opening_odds after the fill`, true]);
  await wt.close();
  const ws = await mkWorld();
  const realRows = ws.deps.rowsOf;
  let calls = 0;
  ws.deps.rowsOf = async (ids) => { const r = await realRows(ids); return ids.length === 1 && ids[0] === PAIRS[0].twin && ++calls === 1 ? [] : r; };
  const rs = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('s'), deps: ws.deps });
  eq('a twin that cannot be read back after the fill stops the run before the DELETE', [rs.code, rs.lines.at(-1), ws.writes().filter((q) => sql(q) === 'DELETE').length], [1, `FAILED: ${PAIRS[0].twin} is gone after the fill`, 0]);
  await ws.close();
  const wq = await mkWorld();
  const realRefs = wq.deps.refCounts;
  let rc = 0;
  wq.deps.refCounts = async (ids) => { const r = await realRefs(ids); return ++rc === 1 ? r : { ...r, briefs: 3 }; };
  const rq = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('q'), deps: wq.deps });
  eq('the reference counts are read again after the writes and reported', [rq.code, rq.lines.some((l) => /after: briefs 3/.test(l)), rq.artifact.refsAfter.briefs], [0, true, 3]);
  await wq.close();
  const wk = await mkWorld();
  wk.deps.refCounts = async () => ({ briefs: 0, odds_history: 0, game_thread_notes: 2, change_log: 5 });
  const rk = await runSafe({ record, mode: 'apply', confirm: '4', backupPath: bk('k'), deps: wk.deps });
  eq('a blocking reference that the planner did not see still refuses the run before any write', [rk.code, wk.writes().length, /game_thread_notes 2 now name an approved stub/.test(rk.lines.at(-1)), fs.existsSync(bk('k'))], [1, 0, true, false]);
  await wk.close();
  const wo = await mkWorld();
  const ro = await runSafe({ record, mode: 'sideways', backupPath: bk('o'), deps: wo.deps }).catch((e) => e);
  eq('a mode that is neither plan nor apply is refused', [ro.code, ro.lines?.[0]], [99, 'THREW mode must be plan or apply, not "sideways"']);
  await wo.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;

  // "done" = stub gone and twin holds the pin; "filled" = stub there and twin holds its string; "untouched" = stub there and twin empty
  function w1x(w, p) {
    const s = w.row(p.stub);
    const t = w.row(p.twin);
    if (s === undefined) return t.opening_odds === oddsOf(p.stub) ? 'done' : 'LOST';
    return t.opening_odds === null ? 'untouched' : t.opening_odds === s.opening_odds ? 'filled' : 'DIFFERENT';
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('apply-cross-date-stub-fill-delete failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
