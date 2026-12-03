#!/usr/bin/env node
/**
 * Backfill the archive `note` for college rows that were written before the column (or the rule) existed
 * (docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 5, the owner's "CFB and CBB", 2026-12-03).
 *
 * WHY. cbb_games was created 2026-12-02 without `note`, and the seeder never rewrites a SCORED row (it settles it), so a game scored before the column existed would keep a null note for good.
 * regular_season_games has held every CFB game since 2026-08-29 with no note, because the CFB label was not noted until this change. Both are one-off fills, and neither is the relay's job: the
 * sandbox and the Worker cannot read ESPN's scoreboard for it, a runner can (docs/relay-from-the-sandbox.md), and it writes through the relay's authenticated /d1/execute like the ESPN core mirror.
 *
 * WHAT IT WRITES. One statement per game: `SET note = ?` and nothing else, only where the row has no note (null, or '' for CFB), matched by the ESPN event id. The note is headlineNote(comp)
 * from src/competition-note.js, the SAME function the archive writers use, so a backfilled row and a freshly written one cannot differ. A row whose game ESPN lists with no note keeps null (unknown is
 * not stored, not guessed). A held row ESPN's board for its day does not list is counted and left alone.
 *
 * It reads ESPN once per distinct date of the rows that lack a note, sequentially. A scoreboard that does not answer 200 stops the run (403 and 429 included, never retried or skipped), and a
 * write the relay refuses stops it. `--dry-run` reads everything and writes nothing. COVERAGE is printed per sport and written to outbox/college-note-backfill-<stamp>.json (Rule 91): rows
 * lacking a note, dates read, events on those boards, rows found on a board, rows with a note to write, rows written.
 *
 * `--self-test` runs the planner and the statements against the real ESPN fixtures and a SQLite engine (node:sqlite): scripts/mutate-college-note-backfill.mjs breaks each rule in turn (Rule 90).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { headlineNote } from '../src/competition-note.js';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
export const TARGETS = {
  cbb: {
    table: 'cbb_games',
    board: (date) => `${ESPN}/basketball/mens-college-basketball/scoreboard?dates=${date.replace(/-/g, '')}&groups=50&limit=400`,
    heldSql: 'SELECT espn_event_id, date FROM cbb_games WHERE note IS NULL ORDER BY date',
    updateSql: 'UPDATE cbb_games SET note = ? WHERE espn_event_id = ? AND note IS NULL',
    countSql: 'SELECT COUNT(*) AS rows_total, SUM(note IS NOT NULL) AS rows_with_note FROM cbb_games',
  },
  cfb: {
    table: 'regular_season_games',
    board: (date) => `${ESPN}/football/college-football/scoreboard?dates=${date.replace(/-/g, '')}&groups=80&limit=300`,
    heldSql: "SELECT espn_event_id, date FROM regular_season_games WHERE sport = 'CFB' AND (note IS NULL OR note = '') ORDER BY date",
    updateSql: "UPDATE regular_season_games SET note = ? WHERE espn_event_id = ? AND sport = 'CFB' AND (note IS NULL OR note = '')",
    countSql: "SELECT COUNT(*) AS rows_total, SUM(note IS NOT NULL AND note <> '') AS rows_with_note FROM regular_season_games WHERE sport = 'CFB'",
  },
};

// Pure. held: [{ espn_event_id, date }]; boards: { 'YYYY-MM-DD': [ESPN event, ...] } -> what to write and what was left alone.
export function planBackfill(held, boards) {
  const index = new Map();
  for (const [date, events] of Object.entries(boards)) {
    const byId = new Map();
    for (const ev of events) if (ev && ev.id !== undefined && ev.id !== null) byId.set(String(ev.id), ev);
    index.set(date, byId);
  }
  const updates = [], noNote = [], notOnBoard = [];
  for (const h of held) {
    const id = String(h.espn_event_id);
    const ev = index.has(h.date) ? index.get(h.date).get(id) : undefined;
    if (ev === undefined) { notOnBoard.push(id); continue; }
    const note = headlineNote(ev.competitions && ev.competitions[0]);
    if (note === null) { noNote.push(id); continue; }
    updates.push({ id, date: h.date, note });
  }
  return { updates, noNote, notOnBoard };
}

async function d1(ctx, sql, params = []) {
  const r = await ctx.fetchFn(`${ctx.relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': ctx.secret }, body: JSON.stringify({ sql, params }) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`d1 HTTP ${r.status}, not JSON: ${text.slice(0, 200)}`); }
  if (!r.ok || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}: ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

// A SELECT whose answer has no results array is an error, not an empty table: reading it as "no rows lack a note" would end a failed read as a finished backfill.
async function select(ctx, sql) {
  const body = await d1(ctx, sql);
  if (!Array.isArray(body.results)) throw new Error(`d1 answered a SELECT with no results array: ${JSON.stringify(body).slice(0, 200)}`);
  return body.results;
}

async function readBoard(ctx, url) {
  const r = await ctx.fetchFn(url, { signal: AbortSignal.timeout(25000) });
  if (r.status !== 200) throw new Error(`ESPN answered ${r.status} for ${url}: the run stops (a scoreboard that does not answer 200 is not retried and not skipped)`);
  const j = await r.json();
  return Array.isArray(j.events) ? j.events : [];
}

// Mutates `report` as it goes, so a run that stops half way still leaves its coverage behind.
export async function run(ctx, report) {
  for (const sport of ctx.sports) {
    const T = TARGETS[sport];
    const rep = report[sport] = { rows_without_note: 0, dates_read: 0, events_on_boards: 0, rows_on_a_board: 0, rows_with_a_note_to_write: 0, rows_written: 0, rows_already_filled_when_written: 0, rows_without_note_on_espn: 0, rows_not_on_their_days_board: 0 };
    const held = await select(ctx, T.heldSql);
    rep.rows_without_note = held.length;
    const dates = [...new Set(held.map((h) => h.date))];
    const boards = {};
    for (const date of dates) {
      boards[date] = await readBoard(ctx, T.board(date));
      rep.dates_read++;
      rep.events_on_boards += boards[date].length;
      if (ctx.pauseMs) await new Promise((res) => setTimeout(res, ctx.pauseMs));
    }
    const plan = planBackfill(held, boards);
    rep.rows_on_a_board = held.length - plan.notOnBoard.length;
    rep.rows_with_a_note_to_write = plan.updates.length;
    rep.rows_without_note_on_espn = plan.noNote.length;
    rep.rows_not_on_their_days_board = plan.notOnBoard.length;
    if (!ctx.dry) {
      for (const u of plan.updates) {
        const res = await d1(ctx, T.updateSql, [u.note, u.id]);
        const changes = res.meta && typeof res.meta.changes === 'number' ? res.meta.changes : null;
        if (changes === 1) rep.rows_written++;
        else if (changes === 0) rep.rows_already_filled_when_written++;
        else throw new Error(`${T.table}: the update for ESPN event ${u.id} reported ${changes} changes (a row is matched by its ESPN id: 0 or 1)`);
      }
    }
    const counted = await select(ctx, T.countSql);
    if (counted.length !== 1) throw new Error(`${T.table}: the count read returned ${counted.length} rows, expected 1`);
    rep.after = { rows_total: counted[0].rows_total, rows_with_note: counted[0].rows_with_note };
    rep.sample = plan.updates.slice(0, 5);
  }
  return report;
}

const coverage = (report, dry) => Object.entries(report).filter(([k]) => k !== 'meta').map(([sport, r]) =>
  `COVERAGE ${sport}: ${r.rows_without_note} rows lacked a note; ${r.dates_read} dates read, ${r.events_on_boards} events on those boards; ${r.rows_on_a_board} rows found on their day's board, ${r.rows_not_on_their_days_board} not; ` +
  `${r.rows_with_a_note_to_write} carry a note on ESPN, ${r.rows_without_note_on_espn} carry none; ${dry ? 'DRY RUN, 0 written' : `${r.rows_written} written, ${r.rows_already_filled_when_written} already filled`}; table now ${r.after ? `${r.after.rows_with_note} of ${r.after.rows_total} with a note` : 'not read'}`);

// ── the self-test ─────────────────────────────────────────────────────────────
async function selfTest() {
  const { DatabaseSync } = await import('node:sqlite');
  let total = 0, passed = 0;
  const eq = (label, got, want) => { total++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { passed++; return; } console.log(`FAIL  ${label}\n        got  ${g}\n        want ${w}`); };
  const here = (p) => new URL(p, import.meta.url);
  const FX = JSON.parse(readFileSync(here('../outbox/fixture-cbb-espn-live-2026-12-01.json'), 'utf8'));
  const E = FX.events; // halftime, in progress, canceled, final, final: ESPN ids 401921875, 401906775, 401909496, 401909744, 401906785
  const board = Object.values(E);
  const CH = "SEC/ACC Men's Challenge";

  // P. the planner, over the five REAL events of 2026-12-01 (Florida-Duke and Georgia-Boston College carry the Challenge note; UCLA-Oregon, the canceled game and Arizona-LSU carry none)
  const held = [{ espn_event_id: '401921875', date: '2026-12-01' }, { espn_event_id: '401906775', date: '2026-12-01' }, { espn_event_id: '401909496', date: '2026-12-01' }, { espn_event_id: '401909744', date: '2026-12-01' }, { espn_event_id: '401906785', date: '2026-12-01' }];
  let plan = planBackfill(held, { '2026-12-01': board });
  eq('P1 the two games whose competition carries a note are written, with the headline, in held order', plan.updates, [{ id: '401906775', date: '2026-12-01', note: CH }, { id: '401906785', date: '2026-12-01', note: CH }]);
  eq('P2 the three with no note are left alone and counted as such (unknown is not stored, not guessed)', [plan.noNote, plan.notOnBoard], [['401921875', '401909496', '401909744'], []]);
  plan = planBackfill([...held.slice(0, 2), { espn_event_id: '999', date: '2026-12-01' }, { espn_event_id: '401906785', date: '2026-12-09' }], { '2026-12-01': board });
  eq('P3 a held row ESPN does not list that day, and one held under a day that has no board read, are counted as not on their board and never written', [plan.updates.map((u) => u.id), plan.noNote, plan.notOnBoard], [['401906775'], ['401921875'], ['999', '401906785']]);
  plan = planBackfill([{ espn_event_id: 401906775, date: '2026-12-01' }], { '2026-12-01': board });
  eq('P4 an event id the database returns as a NUMBER still matches the board id (a string)', plan.updates.map((u) => u.id), ['401906775']);
  const ev = (id, notes) => ({ id, competitions: [{ notes }] });
  plan = planBackfill([1, 2, 3, 4].map((i) => ({ espn_event_id: String(i), date: 'D' })), { D: [ev('1', [{ headline: '  Padded  ' }]), ev('2', [{ headline: '   ' }]), ev('3', []), ev('4', [{ headline: 'First' }, { headline: 'Second' }])] });
  eq('P5 the note is trimmed, a blank headline and an empty list are no note, and only the FIRST note counts (headlineNote, the function the archive writers use)', [plan.updates.map((u) => u.note), plan.noNote], [['Padded', 'First'], ['2', '3']]);
  // the REAL college football data: the probe artifact (read from ESPN by a runner on 2026-12-03) holds 203 events on 16 dates, 42 with a note
  const probe = JSON.parse(readFileSync(here('../outbox/college-notes-probe-20261203T1722.json'), 'utf8'));
  const cfbBoards = {}, cfbHeld = [];
  for (const [d, v] of Object.entries(probe.leagues.cfb)) {
    if (v.status !== 200) continue;
    const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
    cfbBoards[date] = v.events.map((e) => ({ id: e.id, competitions: [{ notes: e.notes }] }));
    for (const e of v.events) cfbHeld.push({ espn_event_id: e.id, date });
  }
  plan = planBackfill(cfbHeld, cfbBoards);
  eq('P6 over the 16 real CFB dates of the probe: 203 held rows, 42 carry a note to write, 161 carry none, none missing from their board', [cfbHeld.length, plan.updates.length, plan.noNote.length, plan.notOnBoard.length], [203, 42, 161, 0]);

  // S. the statements, in an engine: the guard decides what may be written
  const mk = () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE cbb_games (espn_event_id TEXT PRIMARY KEY, date TEXT, home TEXT, note TEXT)');
    db.exec('CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT, league TEXT, espn_event_id TEXT, date TEXT, home TEXT, note TEXT)');
    return db;
  };
  const stub = (db, { espn = {}, refuse = false, afterHeld = null, noResults = false, doubleCount = false } = {}) => {
    const calls = [];
    const fetchFn = async (url, init) => {
      calls.push(url.includes('/d1/execute') ? ['d1', JSON.parse(init.body).sql] : ['espn', url]);
      if (url.includes('/d1/execute')) {
        if (refuse && /^UPDATE/.test(JSON.parse(init.body).sql)) return { ok: false, status: 500, text: async () => JSON.stringify({ ok: false, error: 'boom' }) };
        const { sql, params } = JSON.parse(init.body);
        if (noResults && /^SELECT/i.test(sql)) return { ok: true, status: 200, text: async () => JSON.stringify({ success: true }) };
        const st = db.prepare(sql);
        const body = /^SELECT/i.test(sql) ? { success: true, results: doubleCount && /COUNT\(\*\)/.test(sql) ? [...st.all(...params), ...st.all(...params)] : st.all(...params) } : { success: true, results: [], meta: { changes: Number(st.run(...params).changes) } };
        if (afterHeld && /^SELECT espn_event_id, date FROM cbb_games/.test(sql)) afterHeld();
        return { ok: true, status: 200, text: async () => JSON.stringify(body) };
      }
      const m = /dates=(\d{4})(\d{2})(\d{2})/.exec(url);
      const date = `${m[1]}-${m[2]}-${m[3]}`;
      const hit = espn[date];
      if (typeof hit === 'number') return { status: hit, json: async () => ({}) };
      return { status: 200, json: async () => ({ events: hit || [] }) };
    };
    return { fetchFn, calls };
  };
  const tryRun = (ctx, rep) => run(ctx, rep).then(() => 'ok', (e) => `threw: ${String(e.message).slice(0, 80)}`);   // a run that throws FAILS an assertion, it does not crash the test
  const ctxOf = (s, over = {}) => ({ fetchFn: s.fetchFn, relay: 'https://relay.test', secret: 'S', dry: false, sports: ['cbb', 'cfb'], pauseMs: 0, ...over });
  const seedDb = () => {
    const db = mk();
    const ins = db.prepare('INSERT INTO cbb_games (espn_event_id, date, home, note) VALUES (?, ?, ?, ?)');
    ins.run('401921875', '2026-12-01', 'UCLA', null); ins.run('401906775', '2026-12-01', 'Florida', null); ins.run('401909496', '2026-12-01', 'Canceled', null);
    ins.run('401909744', '2026-12-01', 'Arizona', null); ins.run('401906785', '2026-12-01', 'Georgia', 'A note already held');
    const cf = db.prepare('INSERT INTO regular_season_games (id, sport, league, espn_event_id, date, home, note) VALUES (?, ?, ?, ?, ?, ?, ?)');
    cf.run('CFB_a', 'CFB', 'CFB', '7001', '2026-11-28', 'Ohio State', null); cf.run('CFB_b', 'CFB', 'CFB', '7002', '2026-11-28', 'Navy', '');
    cf.run('CFB_c', 'CFB', 'CFB', '7003', '2026-11-28', 'Army', 'Held already'); cf.run('CFB_d', 'CFB', 'CFB', '7004', '2026-11-28', 'Plain', null);
    cf.run('NBA_x', 'NBA', 'NBA', '7001', '2026-11-28', 'Lakers', null);   // another sport sharing an id value: must never be touched
    return db;
  };
  const cfbBoard = [ev('7001', [{ headline: 'Rivalry' }]), ev('7002', [{ headline: 'Rivalry Week' }]), ev('7003', [{ headline: 'Different' }]), ev('7004', [])];
  const dump = (db) => [db.prepare('SELECT espn_event_id, note FROM cbb_games ORDER BY espn_event_id').all().map((r) => [r.espn_event_id, r.note]), db.prepare('SELECT id, note FROM regular_season_games ORDER BY id').all().map((r) => [r.id, r.note])];
  let db = seedDb(), s = stub(db, { espn: { '2026-12-01': board, '2026-11-28': cfbBoard } }), report = {};
  const s1 = await tryRun(ctxOf(s), report);
  eq('S1 the notes are written where the row has none (null, or empty for CFB) and ONLY there: a held note is kept, no note on ESPN stays null, and another sport with the same id value is untouched',
    [s1, dump(db)], ['ok', [[['401906775', CH], ['401906785', 'A note already held'], ['401909496', null], ['401909744', null], ['401921875', null]], [['CFB_a', 'Rivalry'], ['CFB_b', 'Rivalry Week'], ['CFB_c', 'Held already'], ['CFB_d', null], ['NBA_x', null]]]]);
  eq('S2 the coverage counts: cbb 4 rows lacked a note (the fifth held one), 1 date read, 5 events, 4 found, 1 to write, 3 without; cfb 3 lacked one, 1 date, 2 to write, 1 without',
    [report.cbb?.rows_without_note, report.cbb?.dates_read, report.cbb?.events_on_boards, report.cbb?.rows_on_a_board, report.cbb?.rows_with_a_note_to_write, report.cbb?.rows_without_note_on_espn, report.cbb?.rows_written, report.cfb?.rows_without_note, report.cfb?.dates_read, report.cfb?.rows_with_a_note_to_write, report.cfb?.rows_without_note_on_espn, report.cfb?.rows_written],
    [4, 1, 5, 4, 1, 3, 1, 3, 1, 2, 1, 2]);
  eq('S2b the table counts after the write are read back from the table itself: cbb 2 of 5 with a note, cfb 3 of 4', [report.cbb?.after, report.cfb?.after], [{ rows_total: 5, rows_with_note: 2 }, { rows_total: 4, rows_with_note: 3 }]);
  const again = {};
  const r3 = await tryRun(ctxOf(stub(db, { espn: { '2026-12-01': board, '2026-11-28': cfbBoard } })), again);
  eq('S3 a second run writes nothing: the rows that have a note are not read as lacking one (idempotent)', [r3, again.cbb && again.cbb.rows_written, again.cfb && again.cfb.rows_written, again.cbb && again.cbb.rows_with_a_note_to_write, again.cfb && again.cfb.rows_with_a_note_to_write], ['ok', 0, 0, 0, 0]);
  db = seedDb(); s = stub(db, { espn: { '2026-12-01': board, '2026-11-28': cfbBoard } });
  const dryReport = {};
  const r4 = await tryRun(ctxOf(s, { dry: true }), dryReport);
  eq('S4 --dry-run reads ESPN and the table and sends NO write: the statements it sent are SELECTs only, and the table is unchanged', [r4, s.calls.filter((c) => c[0] === 'd1' && !/^SELECT/.test(c[1])).length, dump(db)[0].filter((r) => r[1] !== null).length, dryReport.cbb && dryReport.cbb.rows_with_a_note_to_write], ['ok', 0, 1, 1]);
  db = seedDb(); s = stub(db, { espn: { '2026-12-01': 429, '2026-11-28': cfbBoard } });
  const stopped = await run(ctxOf(s), {}).then(() => 'resolved', (e) => String(e.message).slice(0, 27));
  eq('S5 a scoreboard that answers anything but 200 (429 here) stops the run: nothing is written, and the later sport is not started', [stopped, s.calls.filter((c) => c[0] === 'd1' && /^UPDATE/.test(c[1])).length, s.calls.filter((c) => c[0] === 'espn').length], ['ESPN answered 429 for https', 0, 1]);
  db = seedDb(); s = stub(db, { espn: { '2026-12-01': board, '2026-11-28': cfbBoard }, refuse: true });
  const refused = await run(ctxOf(s), {}).then(() => 'resolved', (e) => String(e.message).slice(0, 30));
  eq('S6 a write the relay refuses stops the run (it is not counted as written and not skipped)', refused, 'd1 HTTP 500: {"ok":false,"erro');
  const sqlOf = (t) => TARGETS[t].updateSql;
  eq('S7 each update statement sets the note and nothing else, and is guarded: cbb on a null note; cfb on a null or empty note and on the CFB label', [/^UPDATE cbb_games SET note = \? WHERE espn_event_id = \? AND note IS NULL$/.test(sqlOf('cbb')), /^UPDATE regular_season_games SET note = \? WHERE espn_event_id = \? AND sport = 'CFB' AND \(note IS NULL OR note = ''\)$/.test(sqlOf('cfb'))], [true, true]);
  eq('S8 the scoreboards asked for are the Division I group for basketball and the FBS group for football, for the held date', [TARGETS.cbb.board('2026-12-05'), TARGETS.cfb.board('2026-09-12')], [`${ESPN}/basketball/mens-college-basketball/scoreboard?dates=20261205&groups=50&limit=400`, `${ESPN}/football/college-football/scoreboard?dates=20260912&groups=80&limit=300`]);
  db = seedDb(); s = stub(db, { espn: { '2026-12-01': board, '2026-11-28': cfbBoard } });
  const r9 = await tryRun(ctxOf(s, { sports: ['cfb'] }), {});
  eq('S9 the sport list is honoured: asking for cfb reads no basketball board and writes no basketball row', [r9, s.calls.filter((c) => c[0] === 'espn').every((c) => /college-football/.test(c[1])), dump(db)[0].filter((r) => r[1] !== null).length], ['ok', true, 1]);
  db = seedDb(); s = stub(db, { espn: { '2026-12-01': board, '2026-11-28': cfbBoard }, afterHeld: () => db.exec("UPDATE cbb_games SET note = 'raced' WHERE espn_event_id = '401906775'") });
  const raced = {};
  const r10 = await tryRun(ctxOf(s, { sports: ['cbb'] }), raced);
  eq('S10 a row that gains a note between the read and the write (the seeder wrote it) is not overwritten and is counted as already filled, not as written', [r10, raced.cbb && raced.cbb.rows_written, raced.cbb && raced.cbb.rows_already_filled_when_written, db.prepare("SELECT note FROM cbb_games WHERE espn_event_id = '401906775'").get().note], ['ok', 0, 1, 'raced']);
  db = seedDb(); s = stub(db, { espn: { '2026-12-01': board, '2026-11-28': cfbBoard }, noResults: true });
  const r11 = await tryRun(ctxOf(s), {});
  eq('S11 a SELECT the relay answers with no results array stops the run: it is not read as an empty table, and nothing is written', [r11, s.calls.filter((c) => c[0] === 'd1' && /^UPDATE/.test(c[1])).length], ['threw: d1 answered a SELECT with no results array: {"success":true}', 0]);
  db = seedDb(); s = stub(db, { espn: { '2026-12-01': board, '2026-11-28': cfbBoard }, doubleCount: true });
  const r12 = await tryRun(ctxOf(s, { sports: ['cbb'] }), {});
  eq('S12 a count read that returns anything but one row stops the run (the figure printed as "table now" is never a guess)', r12, 'threw: cbb_games: the count read returned 2 rows, expected 1');
  console.log(`COVERAGE: ${total} assertions: the planner over the 5 real events of 2026-12-01 and the 203 real CFB events of the probe; the statements and the run (dry run, idempotence, a refused write, a non-200 board) in a SQLite engine behind a stub of the relay and of ESPN. NOT covered: ESPN answering, D1 itself, the real /d1/execute.`);
  console.log(`self-test: ${passed} of ${total} passed`);
  if (passed !== total) process.exitCode = 1;
}

// ── main ──────────────────────────────────────────────────────────────────────
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) {
    await selfTest();
  } else {
    const dry = process.argv.includes('--dry-run');
    const si = process.argv.indexOf('--sport');
    const pick = si > 0 ? process.argv[si + 1] : 'both';
    if (!['cbb', 'cfb', 'both'].includes(pick)) { console.log(`--sport must be cbb, cfb or both, not ${pick}`); process.exit(2); }
    const secret = process.env.RELAY_SHARED_SECRET;
    if (!secret) { console.log('RELAY_SHARED_SECRET is not set'); process.exit(2); }
    const report = { meta: { startedAt: new Date().toISOString(), dry, sport: pick } };
    let failure = null;
    try {
      await run({ fetchFn: fetch, relay: process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev', secret, dry, sports: pick === 'both' ? ['cbb', 'cfb'] : [pick], pauseMs: 250 }, report);
    } catch (e) { failure = String(e && e.message || e); }
    report.meta.finishedAt = new Date().toISOString();
    report.meta.failure = failure;
    mkdirSync('outbox', { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13);
    writeFileSync(`outbox/college-note-backfill-${stamp}.json`, JSON.stringify(report, null, 1));
    for (const line of coverage(report, dry)) console.log(line);
    if (failure) { console.log(`FAILED: ${failure}`); process.exit(1); }
  }
}
