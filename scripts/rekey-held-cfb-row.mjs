#!/usr/bin/env node
// One-shot, owner-authorised (2026-12-14: "Yes", to moving the one remaining CFB row, the Cricket Celebration Bowl final 34-51, from id CFB_2026-12-13_e401874421 and date 2026-12-13
// to id CFB_2026-12-12_e401874421 and date 2026-12-12 in the regular_season_games table of the archive database):
// docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md, Task 2, option (b). The row is the HELD one of scripts/delete-offday-archive-rows.mjs: a game played on 2026-12-12 and
// finalised at 10:00:24 on 2026-12-13 under the wrong day, the only archive record of that result. The precedent is option A of docs/CC-CMD-2026-10-16-cfl-archive-date-keying.md.
//
//   RELAY_SHARED_SECRET=... node scripts/rekey-held-cfb-row.mjs --plan      read only: validates the row, checks the target is free, counts what references either id, writes the backup
//   RELAY_SHARED_SECRET=... node scripts/rekey-held-cfb-row.mjs --apply     the same, then ONE UPDATE, then a read-back
//   node scripts/rekey-held-cfb-row.mjs --self-test
//
// The new id and date are DERIVED from the row's own start_time (its America/New_York day), the invariant scripts/check-archive-date-keying.mjs enforces, and must equal the two
// constants below; a start_time that moved, or a mistyped constant, refuses. It refuses (exit 1, nothing written) unless: exactly one row carries the old id and its identity is as
// measured (sport, ESPN event, start_time, score 34-51, finalised stamp, phase); no row carries the new id; no OTHER row in either games table carries ESPN event 401874421; and no
// row in briefs, change_log, game_thread_notes or odds_history names either id. That last refusal is deliberate: /d1/execute prepares ONE statement per call, so the games row and a
// referencing row cannot move in one transaction, and the owner's word names the games row. A referencing row would stop this for the owner, not be repointed.
//
// The UPDATE repeats every identity column in its WHERE, so a row that changed since the plan matches 0 rows and changes nothing; it must change exactly 1 row. The full row is written
// to outbox/ BEFORE the UPDATE. The read-back must find the new id with every other column unchanged and no row under the old id.
import fs from 'node:fs';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export const TABLE = 'regular_season_games';
export const OTHER_TABLE = 'postseason_games';
export const SPORT = 'CFB';
export const ESPN_ID = '401874421';
export const OLD_ID = 'CFB_2026-12-13_e401874421';
export const NEW_ID = 'CFB_2026-12-12_e401874421';
export const OLD_DATE = '2026-12-13';
export const NEW_DATE = '2026-12-12';
export const START = '2026-12-12T17:00Z';
export const HOME_SCORE = 34;
export const AWAY_SCORE = 51;
export const FINALIZED = '2026-12-13 10:00:24';
export const PHASE = 'post-season';
export const REFERENCING = ['briefs', 'change_log', 'game_thread_notes', 'odds_history'];

/** The America/New_York calendar day of an instant, or null when it does not parse. */
export function etDay(start) {
  if (typeof start !== 'string' || start === '') return null;
  const t = Date.parse(start);
  if (!Number.isFinite(t)) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}

export const readById = (id) => ({ sql: `SELECT * FROM ${TABLE} WHERE id = ?`, params: [id] });
export const otherEventStatement = () => ({ sql: `SELECT COUNT(*) AS n FROM ${TABLE} WHERE espn_event_id = ? AND id != ?`, params: [ESPN_ID, OLD_ID] });
export const postseasonStatement = () => ({ sql: `SELECT COUNT(*) AS n FROM ${OTHER_TABLE} WHERE id IN (?, ?)`, params: [OLD_ID, NEW_ID] });
export function referencingStatement(table, id) {
  if (!REFERENCING.includes(table)) throw new Error(`not a referencing table: ${table}`);
  return { sql: `SELECT COUNT(*) AS n FROM ${table} WHERE game_id = ?`, params: [id] };
}

/** The one UPDATE. Every identity column is repeated in the WHERE, taken from the row as read, so a row that changed since the plan matches nothing. */
export function updateStatement(row) {
  if (row === null || typeof row !== 'object') throw new Error('refusing to build an UPDATE without the row as read');
  const day = etDay(row.start_time);
  if (row.id !== OLD_ID || `${row.sport}_${day}_e${row.espn_event_id}` !== NEW_ID) throw new Error(`refusing to build an UPDATE: the row is not ${OLD_ID} whose start_time falls on ${NEW_DATE}`);
  return {
    sql: `UPDATE ${TABLE} SET id = ?, date = ? WHERE id = ? AND sport = ? AND date = ? AND espn_event_id = ? AND start_time = ? AND home_score = ? AND away_score = ? AND finalized_at = ?`,
    params: [NEW_ID, NEW_DATE, OLD_ID, row.sport, row.date, row.espn_event_id, row.start_time, row.home_score, row.away_score, row.finalized_at],
  };
}

/** The columns that must read the same on a row whichever id and date it carries. */
export function identityProblems(r, id, date) {
  const p = [];
  if (r.id !== id) p.push(`id is ${JSON.stringify(r.id)}, not ${id}`);
  if (r.date !== date) p.push(`date is ${JSON.stringify(r.date)}, not ${date}`);
  if (r.sport !== SPORT) p.push(`sport is ${JSON.stringify(r.sport)}, not ${SPORT}`);
  if (String(r.espn_event_id) !== ESPN_ID) p.push(`espn_event_id is ${JSON.stringify(r.espn_event_id)}, not ${ESPN_ID}`);
  if (r.start_time !== START) p.push(`start_time is ${JSON.stringify(r.start_time)}, not ${START}`);
  if (r.home_score !== HOME_SCORE) p.push(`home_score is ${JSON.stringify(r.home_score)}, not ${HOME_SCORE}`);
  if (r.away_score !== AWAY_SCORE) p.push(`away_score is ${JSON.stringify(r.away_score)}, not ${AWAY_SCORE}`);
  if (r.finalized_at !== FINALIZED) p.push(`finalized_at is ${JSON.stringify(r.finalized_at)}, not ${FINALIZED}`);
  if (r.phase !== PHASE) p.push(`phase is ${JSON.stringify(r.phase)}, not ${PHASE}`);
  return p;
}

/** Every reason the two reads are not "the old row there, the new id free". An empty list means they are. */
export function problemsOf(oldRows, newRows) {
  const p = [];
  if (!Array.isArray(oldRows) || !Array.isArray(newRows)) return ['a read did not answer an array of rows'];
  if (oldRows.length !== 1) p.push(`${oldRows.length} rows carry the id ${OLD_ID}, 1 expected`);
  if (newRows.length !== 0) p.push(`${newRows.length} rows already carry the target id ${NEW_ID}`);
  if (oldRows.length === 1) {
    const r = oldRows[0];
    p.push(...identityProblems(r, OLD_ID, OLD_DATE));
    const day = etDay(r.start_time);
    if (day !== NEW_DATE) p.push(`the Eastern day of start_time ${JSON.stringify(r.start_time)} is ${day}, not ${NEW_DATE}`);
    if (`${r.sport}_${day}_e${r.espn_event_id}` !== NEW_ID) p.push(`the id derived from the row is ${r.sport}_${day}_e${r.espn_event_id}, not ${NEW_ID}`);
    if (`${r.sport}_${r.date}_e${r.espn_event_id}` !== r.id) p.push(`the id ${r.id} is not the sport, date and event it carries`);
  }
  return p;
}

/** The columns (other than id and date) on which two rows differ. */
export function otherColumnDiff(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => k !== 'id' && k !== 'date' && JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();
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

async function rowsOf(relay, secret, id) {
  const b = await d1(relay, secret, readById(id));
  if (!Array.isArray(b.results)) throw new Error('the row read did not answer a results array');
  return b.results;
}

async function surroundings(relay, secret) {
  const out = { otherEvent: await count(relay, secret, otherEventStatement(), 'rows of the same ESPN event'), postseason: await count(relay, secret, postseasonStatement(), 'postseason rows'), refsOld: Object.create(null), refsNew: Object.create(null) };
  for (const t of REFERENCING) {
    out.refsOld[t] = await count(relay, secret, referencingStatement(t, OLD_ID), `${t} references to the old id`);
    out.refsNew[t] = await count(relay, secret, referencingStatement(t, NEW_ID), `${t} references to the new id`);
  }
  return out;
}

const refLine = (s) => REFERENCING.map((t) => `${t} ${s[t]}`).join(', ');

/** mode 'plan' reads only; mode 'apply' writes one UPDATE. Returns { code, lines, artifact }; writes `backupPath` before any UPDATE. */
export async function run({ relay, secret, mode, backupPath }) {
  if (mode !== 'plan' && mode !== 'apply') throw new Error(`mode must be plan or apply, not ${JSON.stringify(mode)}`);
  const lines = [];
  const oldRows = await rowsOf(relay, secret, OLD_ID);
  const newRows = await rowsOf(relay, secret, NEW_ID);
  if (oldRows.length === 0 && newRows.length === 1) {
    const late = identityProblems(newRows[0], NEW_ID, NEW_DATE);
    if (late.length === 0) {
      lines.push(`already applied: ${NEW_ID} dated ${NEW_DATE} is there with the score ${HOME_SCORE}-${AWAY_SCORE} and nothing carries ${OLD_ID}; nothing was written`);
      return { code: 0, lines, artifact: { mode, applied: false, alreadyApplied: true } };
    }
    lines.push(`REFUSED: ${NEW_ID} exists but is not the row that was moved, nothing was written:`, ...late.map((x) => `  ${x}`));
    return { code: 1, lines, artifact: { mode, applied: false, problems: late } };
  }
  const problems = problemsOf(oldRows, newRows);
  const around = await surroundings(relay, secret);
  if (around.otherEvent !== 0) problems.push(`${around.otherEvent} other rows in ${TABLE} carry ESPN event ${ESPN_ID}`);
  if (around.postseason !== 0) problems.push(`${around.postseason} rows in ${OTHER_TABLE} carry either id`);
  for (const t of REFERENCING) {
    if (around.refsOld[t] !== 0) problems.push(`${t} holds ${around.refsOld[t]} rows that name ${OLD_ID}; a UPDATE of the games row alone would orphan them and the owner's word does not name them`);
    if (around.refsNew[t] !== 0) problems.push(`${t} already holds ${around.refsNew[t]} rows that name ${NEW_ID}`);
  }
  const row = oldRows.length === 1 ? oldRows[0] : undefined;
  if (row !== undefined) lines.push(`the row: ${row.id} ${row.away} ${row.away_score}, ${row.home} ${row.home_score}, ${JSON.stringify(row.note)}, start_time ${row.start_time}, finalised ${row.finalized_at}, created ${row.created_at}, phase ${row.phase}`);
  lines.push(`the target ${NEW_ID}: ${newRows.length} rows; other ${TABLE} rows of ESPN event ${ESPN_ID}: ${around.otherEvent}; ${OTHER_TABLE} rows under either id: ${around.postseason}`);
  lines.push(`rows that name ${OLD_ID} (game_id): ${refLine(around.refsOld)}; rows that name ${NEW_ID}: ${refLine(around.refsNew)}`);
  if (problems.length > 0) {
    lines.push(`REFUSED: ${problems.length} problem(s), nothing was written:`, ...problems.slice(0, 20).map((x) => `  ${x}`));
    return { code: 1, lines, artifact: { mode, applied: false, problems, around } };
  }
  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts: new Date().toISOString(), mode, table: TABLE, oldId: OLD_ID, newId: NEW_ID, row }, null, 2));
  if (mode === 'plan') {
    lines.push(`plan only: the row validated and backed up, ${NEW_ID} is free and nothing references either id; nothing was written`);
    return { code: 0, lines, artifact: { mode, applied: false, around } };
  }
  const up = await d1(relay, secret, updateStatement(row));
  const changes = up.meta === null || up.meta === undefined ? undefined : up.meta.changes;
  lines.push(`UPDATE changed ${changes} rows`);
  if (changes !== 1) {
    lines.push(`FAILED: the UPDATE changed ${changes} rows, 1 expected`);
    return { code: 1, lines, artifact: { mode, applied: true, changes, around } };
  }
  const nowNew = await rowsOf(relay, secret, NEW_ID);
  const nowOld = await rowsOf(relay, secret, OLD_ID);
  const diff = nowNew.length === 1 ? otherColumnDiff(row, nowNew[0]) : [];
  const readBack = nowNew.length === 1 ? identityProblems(nowNew[0], NEW_ID, NEW_DATE) : [`${nowNew.length} rows carry ${NEW_ID}, 1 expected`];
  lines.push(`read-back: ${nowNew.length} rows under ${NEW_ID}, ${nowOld.length} under ${OLD_ID}; columns other than id and date that differ from the backup: ${diff.length === 0 ? 'none' : diff.join(', ')}`);
  if (readBack.length > 0 || nowOld.length !== 0 || diff.length > 0) {
    lines.push('FAILED: the read-back is not the old row under the new id', ...readBack.map((x) => `  ${x}`));
    return { code: 1, lines, artifact: { mode, applied: true, changes, around, readBack, leftUnderOld: nowOld.length, diff } };
  }
  const after = await surroundings(relay, secret);
  lines.push(`rows that name either id, after: ${refLine(after.refsOld)} / ${refLine(after.refsNew)} (not touched)`);
  lines.push(`applied: ${OLD_ID} is now ${NEW_ID} dated ${NEW_DATE}; backup ${backupPath}`);
  return { code: 0, lines, artifact: { mode, applied: true, changes, around, after } };
}

async function main() {
  const mode = process.argv.includes('--apply') ? 'apply' : process.argv.includes('--plan') ? 'plan' : undefined;
  if (mode === undefined) { console.error('--plan or --apply is required'); process.exit(1); }
  const secret = process.env.RELAY_SHARED_SECRET;
  if (!secret) { console.error('RELAY_SHARED_SECRET is not set'); process.exit(1); }
  const relay = process.env.RELAY_URL ?? 'https://field-relay-nba.jeffunglesbee.workers.dev';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync('outbox', { recursive: true });
  const backupPath = `outbox/rekey-held-cfb-row-backup-${mode}-${stamp}.json`;
  const res = await run({ relay, secret, mode, backupPath });
  for (const l of res.lines) console.log(l);
  fs.writeFileSync(`outbox/rekey-held-cfb-row-${mode}-${stamp}.json`, JSON.stringify({ ts: new Date().toISOString(), code: res.code, lines: res.lines, ...res.artifact }, null, 2));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, res.lines.map((l) => `- ${l}`).join('\n') + '\n');
  process.exit(res.code);
}

// ---------------------------------------------------------------- self-test: the pure parts, then a stub relay that holds the tables
const HELD_ROW = { id: OLD_ID, sport: SPORT, league: 'CFB', date: OLD_DATE, home: 'SC State', away: 'Prairie View', home_score: HOME_SCORE, away_score: AWAY_SCORE, venue: 'Mercedes-Benz Stadium', streams: null, note: 'Cricket Celebration Bowl', tags: null, crew: null, local_note: null, created_at: '2026-12-13 10:00:24', opening_odds: null, closing_odds: null, drama_peak: 0, drama_arc: 'null', espn_event_id: ESPN_ID, went_to_ot: null, finalized_at: FINALIZED, start_time: START, importance: null, inplay_odds: null, bsd_event_id: null, home_team_id: '2569', away_team_id: '2504', phase: PHASE };

async function stubRelay(opts = {}) {
  const state = { games: (opts.games ?? [HELD_ROW]).map((r) => ({ ...r })), post: opts.post ?? [], refs: opts.refs ?? {}, updates: [], seen: [] };
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; });
    req.on('end', () => {
      const j = JSON.parse(b === '' ? '{}' : b); state.seen.push(j);
      if (req.headers['x-field-relay'] !== 'good') { res.writeHead(401); res.end('{"error":"no"}'); return; }
      const ok = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ success: true, ...o })); };
      if (opts.badRead && j.sql === `SELECT * FROM ${TABLE} WHERE id = ?`) { ok({}); return; }
      if (j.sql === `SELECT * FROM ${TABLE} WHERE id = ?`) { ok({ results: state.games.filter((r) => r.id === j.params[0]).map((r) => ({ ...r })) }); return; }
      if (j.sql === `SELECT COUNT(*) AS n FROM ${TABLE} WHERE espn_event_id = ? AND id != ?`) { ok({ results: [{ n: state.games.filter((r) => String(r.espn_event_id) === j.params[0] && r.id !== j.params[1]).length }] }); return; }
      if (j.sql === `SELECT COUNT(*) AS n FROM ${OTHER_TABLE} WHERE id IN (?, ?)`) { ok({ results: [{ n: opts.textCount === 'post' ? '1' : state.post.filter((x) => j.params.includes(x)).length }] }); return; }
      const m = /^SELECT COUNT\(\*\) AS n FROM (\w+) WHERE game_id = \?$/.exec(j.sql);
      if (m !== null) { ok({ results: [{ n: opts.textCount === 'refs' ? '2' : (state.refs[m[1]]?.[j.params[0]] ?? 0) }] }); return; }
      if (/^UPDATE regular_season_games SET id = \?, date = \? WHERE id = \?/.test(j.sql)) {
        state.updates.push(j);
        const [newId, newDate, oldId, sport, date, espn, start, hs, as, fin] = j.params;
        if (state.games.some((r) => r.id === newId)) { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ success: false, error: 'UNIQUE constraint failed: regular_season_games.id' })); return; }
        const hit = opts.updateNothing ? [] : state.games.filter((r) => r.id === oldId && r.sport === sport && r.date === date && String(r.espn_event_id) === String(espn) && r.start_time === start && r.home_score === hs && r.away_score === as && r.finalized_at === fin);
        if (opts.vanish) state.games = state.games.filter((r) => !hit.includes(r));
        else for (const r of hit) { if (opts.copyInstead) state.games.push({ ...r, id: newId, date: newDate }); else { r.id = newId; r.date = opts.writeWrongDate ?? newDate; if (opts.alsoTouch) r.note = 'changed'; } }
        ok({ results: [], meta: { changes: opts.lieAboutChanges ?? hit.length } }); return;
      }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ success: false, error: `stub: unexpected statement ${j.sql.slice(0, 60)}` }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { state, relay: `http://127.0.0.1:${server.address().port}`, close: async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); } };
}

async function selfTest() {
  let failed = 0, n = 0;
  const eq = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL  ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); } };
  const tmp = `${process.env.TMPDIR ?? '/tmp'}/rekey-held-selftest-${process.pid}.json`;
  eq('the constants name the sport, ESPN event, kickoff, finalised stamp and phase as measured in the backup', [SPORT, ESPN_ID, START, FINALIZED, PHASE], ['CFB', '401874421', '2026-12-12T17:00Z', '2026-12-13 10:00:24', 'post-season']);
  eq('the constants name the old and the new id, dates and score', [OLD_ID, NEW_ID, OLD_DATE, NEW_DATE, HOME_SCORE, AWAY_SCORE], ['CFB_2026-12-13_e401874421', 'CFB_2026-12-12_e401874421', '2026-12-13', '2026-12-12', 34, 51]);
  eq('etDay: 17:00Z in December is the same Eastern day', etDay('2026-12-12T17:00Z'), '2026-12-12');
  eq('etDay: 02:00Z is the evening before (EST)', etDay('2026-12-13T02:00Z'), '2026-12-12');
  eq('etDay: 04:59Z is still the day before, 05:00Z is the day', [etDay('2026-12-13T04:59Z'), etDay('2026-12-13T05:00Z')], ['2026-12-12', '2026-12-13']);
  eq('etDay: summer time shifts the cut to 04:00Z', [etDay('2026-07-01T03:59Z'), etDay('2026-07-01T04:00Z')], ['2026-06-30', '2026-07-01']);
  eq('etDay: unparseable, empty and non-text start times are null', [etDay('soon'), etDay(''), etDay(null), etDay(undefined), etDay(5)], [null, null, null, null, null]);
  eq('the row as measured has no problem', problemsOf([HELD_ROW], []), []);
  const bad = (name, mutate, rx) => { const r = { ...HELD_ROW }; mutate(r); eq(`problem: ${name}`, problemsOf([r], []).some((x) => rx.test(x)), true); };
  eq('problem: no row under the old id', problemsOf([], []).some((x) => /0 rows carry the id/.test(x)), true);
  eq('problem: two rows under the old id', problemsOf([HELD_ROW, HELD_ROW], []).some((x) => /2 rows carry the id/.test(x)), true);
  eq('problem: the target id is taken', problemsOf([HELD_ROW], [{ ...HELD_ROW, id: NEW_ID }]).some((x) => /already carry the target id/.test(x)), true);
  eq('problem: not an array', problemsOf(null, []).length, 1);
  eq('problem: the second read not an array', problemsOf([HELD_ROW], undefined).length, 1);
  bad('another date', (r) => { r.date = '2026-12-14'; }, /date is "2026-12-14"/);
  bad('another sport', (r) => { r.sport = 'NFL'; }, /sport is "NFL"/);
  bad('another ESPN event', (r) => { r.espn_event_id = '401874422'; }, /espn_event_id is "401874422"/);
  bad('another ESPN event (the derived id)', (r) => { r.espn_event_id = '401874422'; }, /the id derived from the row is CFB_2026-12-12_e401874422, not CFB_2026-12-12_e401874421/);
  bad('another start time', (r) => { r.start_time = '2026-12-13T20:00Z'; }, /start_time is "2026-12-13T20:00Z"/);
  bad('a start time on the Eastern day of the old date', (r) => { r.start_time = '2026-12-13T20:00Z'; }, /Eastern day of start_time .* is 2026-12-13, not 2026-12-12/);
  bad('another home score', (r) => { r.home_score = 35; }, /home_score is 35/);
  bad('another away score', (r) => { r.away_score = 0; }, /away_score is 0/);
  bad('an unscored row', (r) => { r.home_score = null; r.away_score = null; r.finalized_at = null; }, /finalized_at is null/);
  bad('another finalised stamp', (r) => { r.finalized_at = '2026-12-13 11:00:00'; }, /finalized_at is "2026-12-13 11:00:00"/);
  bad('another phase', (r) => { r.phase = 'regular'; }, /phase is "regular"/);
  bad('an id that does not carry its own date', (r) => { r.date = '2026-12-12'; }, /is not the sport, date and event it carries/);
  eq('identityProblems flags another id', identityProblems({ ...HELD_ROW, id: 'x' }, OLD_ID, OLD_DATE).some((x) => /id is "x"/.test(x)), true);
  eq('identityProblems on the moved row is empty', identityProblems({ ...HELD_ROW, id: NEW_ID, date: NEW_DATE }, NEW_ID, NEW_DATE), []);
  eq('otherColumnDiff: id and date alone differ, nothing is reported', otherColumnDiff(HELD_ROW, { ...HELD_ROW, id: NEW_ID, date: NEW_DATE }), []);
  eq('otherColumnDiff: a note changed, a column dropped and a column added are all reported', otherColumnDiff(HELD_ROW, (() => { const c = { ...HELD_ROW, note: 'x', extra: 1 }; delete c.venue; return c; })()), ['extra', 'note', 'venue']);
  const up = updateStatement(HELD_ROW);
  eq('the UPDATE sets the new id and date and nothing else', [/^UPDATE regular_season_games SET id = \?, date = \? WHERE id = \?/.test(up.sql), up.params.slice(0, 2)], [true, [NEW_ID, NEW_DATE]]);
  eq('the UPDATE repeats the identity columns from the row as read', up.params.slice(2), [OLD_ID, 'CFB', OLD_DATE, ESPN_ID, START, 34, 51, FINALIZED]);
  eq('the UPDATE has one placeholder per bound value', [(up.sql.match(/\?/g) ?? []).length, up.params.length], [10, 10]);
  eq('the UPDATE names the scores and the finalised stamp in its WHERE', /AND home_score = \? AND away_score = \? AND finalized_at = \?$/.test(up.sql), true);
  for (const [name, row] of [['no row', null], ['another id', { ...HELD_ROW, id: 'CFB_2026-12-13_e1' }], ['a start time on another Eastern day', { ...HELD_ROW, start_time: '2026-12-13T20:00Z' }], ['another event', { ...HELD_ROW, espn_event_id: '9' }]]) {
    let m = null; try { updateStatement(row); } catch (e) { m = e.message; }
    eq(`the UPDATE is not built for ${name}`, /refusing to build an UPDATE/.test(m ?? ''), true);
  }
  { let m = null; try { referencingStatement('users', OLD_ID); } catch (e) { m = e.message; } eq('a table that does not reference games is refused', /not a referencing table/.test(m ?? ''), true); }
  eq('the referencing count binds one id', referencingStatement('briefs', OLD_ID).params, [OLD_ID]);
  eq('the same-event count excludes the old id and binds the event', otherEventStatement().params, [ESPN_ID, OLD_ID]);
  eq('the postseason count binds both ids', postseasonStatement().params, [OLD_ID, NEW_ID]);
  // the run, against a stub that holds the tables
  { const s = await stubRelay();
    const r = await run({ relay: s.relay, secret: 'good', mode: 'plan', backupPath: tmp });
    eq('plan: exit 0, no UPDATE sent, the row unmoved', [r.code, s.state.updates.length, s.state.games.map((x) => x.id)], [0, 0, [OLD_ID]]);
    eq('plan: the backup holds the row', JSON.parse(fs.readFileSync(tmp, 'utf8')).row.id, OLD_ID);
    eq('plan: the row, the free target and the zero references are reported', [r.lines.some((l) => /Prairie View 51, SC State 34/.test(l)), r.lines.some((l) => /the target CFB_2026-12-12_e401874421: 0 rows/.test(l)), r.lines.some((l) => /briefs 0, change_log 0, game_thread_notes 0, odds_history 0/.test(l))], [true, true, true]);
    await s.close(); }
  { const s = await stubRelay();
    try { fs.unlinkSync(tmp); } catch (_) { /* catch-ok: the earlier plan's backup may not exist */ }
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: exit 0, one UPDATE, the row is now under the new id and date', [r.code, s.state.updates.length, s.state.games.map((x) => [x.id, x.date])], [0, 1, [[NEW_ID, NEW_DATE]]]);
    eq('apply: every other column is as it was', otherColumnDiff(HELD_ROW, s.state.games[0]), []);
    eq('apply: the backup was written and holds the old id', JSON.parse(fs.readFileSync(tmp, 'utf8')).row.id, OLD_ID);
    eq('apply: the read-back and the untouched references are reported', [r.lines.some((l) => /read-back: 1 rows under CFB_2026-12-12_e401874421, 0 under CFB_2026-12-13_e401874421; columns other than id and date that differ from the backup: none/.test(l)), r.lines.some((l) => /not touched/.test(l))], [true, true]);
    eq('apply: no statement touched any table but the games table', s.state.seen.filter((x) => !/^SELECT/.test(x.sql)).every((x) => /^UPDATE regular_season_games /.test(x.sql)), true);
    const again = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('a second apply finds the moved row: already applied, exit 0, no second UPDATE', [again.code, again.lines[0].startsWith('already applied'), s.state.updates.length], [0, true, 1]);
    const planAgain = await run({ relay: s.relay, secret: 'good', mode: 'plan', backupPath: tmp });
    eq('a plan after the apply says the same', [planAgain.code, planAgain.lines[0].startsWith('already applied')], [0, true]);
    await s.close(); }
  for (const [name, opts, rx] of [
    ['the row absent under both ids', { games: [] }, /0 rows carry the id/],
    ['the target id taken as well', { games: [HELD_ROW, { ...HELD_ROW, id: NEW_ID, date: NEW_DATE }] }, /already carry the target id/],
    ['another row of the same ESPN event', { games: [HELD_ROW, { ...HELD_ROW, id: 'CFB_2026-12-11_e401874421', date: '2026-12-11' }] }, /1 other rows in regular_season_games carry ESPN event 401874421/],
    ['a postseason row under either id', { post: [NEW_ID] }, /1 rows in postseason_games carry either id/],
    ['a change_log row naming the old id', { refs: { change_log: { [OLD_ID]: 2 } } }, /change_log holds 2 rows that name CFB_2026-12-13_e401874421/],
    ['a briefs row naming the old id', { refs: { briefs: { [OLD_ID]: 1 } } }, /briefs holds 1 rows that name/],
    ['a game_thread_notes row naming the old id', { refs: { game_thread_notes: { [OLD_ID]: 1 } } }, /game_thread_notes holds 1 rows that name/],
    ['an odds_history row naming the old id', { refs: { odds_history: { [OLD_ID]: 1 } } }, /odds_history holds 1 rows that name/],
    ['a row already naming the new id', { refs: { change_log: { [NEW_ID]: 1 } } }, /change_log already holds 1 rows that name CFB_2026-12-12_e401874421/],
    ['an unscored row', { games: [{ ...HELD_ROW, home_score: null, away_score: null, finalized_at: null }] }, /finalized_at is null/],
    ['a changed score', { games: [{ ...HELD_ROW, home_score: 35 }] }, /home_score is 35/],
  ]) {
    for (const mode of ['plan', 'apply']) {
      const s = await stubRelay(opts);
      const before = JSON.stringify(s.state.games);
      const r = await run({ relay: s.relay, secret: 'good', mode, backupPath: tmp });
      eq(`${mode} refuses ${name}: exit 1, no UPDATE, rows kept`, [r.code, s.state.updates.length, JSON.stringify(s.state.games) === before, r.lines.some((l) => rx.test(l))], [1, 0, true, true]);
      await s.close();
    }
  }
  { const s = await stubRelay({ games: [{ ...HELD_ROW, id: NEW_ID, date: '2026-12-11' }] });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('a row under the new id that is not the moved row is refused, not called "already applied"', [r.code, r.lines.some((l) => /exists but is not the row that was moved/.test(l)), s.state.updates.length], [1, true, 0]);
    await s.close(); }
  { const s = await stubRelay({ lieAboutChanges: 0, updateNothing: true });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: an UPDATE that changed 0 rows fails', [r.code, r.lines.some((l) => /FAILED: the UPDATE changed 0 rows, 1 expected/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay({ lieAboutChanges: 2 });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: an UPDATE that reports 2 changes fails', [r.code, r.lines.some((l) => /FAILED: the UPDATE changed 2 rows, 1 expected/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay({ updateNothing: true, lieAboutChanges: 1 });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: a read-back that finds the row still under the old id fails even when changes said 1', [r.code, r.lines.some((l) => /FAILED: the read-back is not the old row under the new id/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay({ copyInstead: true });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: an UPDATE that left the old row behind fails the read-back', [r.code, r.lines.some((l) => /0 under|1 under CFB_2026-12-13_e401874421/.test(l)), r.lines.some((l) => /FAILED: the read-back is not the old row under the new id/.test(l))], [1, true, true]);
    await s.close(); }
  { const s = await stubRelay({ vanish: true });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: an UPDATE after which no row carries the new id fails the read-back', [r.code, r.lines.some((l) => /0 rows carry CFB_2026-12-12_e401874421, 1 expected/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay({ badRead: true });
    let m = null; try { await run({ relay: s.relay, secret: 'good', mode: 'plan', backupPath: tmp }); } catch (e) { m = e.message; }
    eq('a row read that answers no results array throws', /did not answer a results array/.test(m ?? ''), true);
    await s.close(); }
  { const s = await stubRelay({ writeWrongDate: '2026-12-11' });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: a row moved to the wrong date fails the read-back', [r.code, r.lines.some((l) => /date is "2026-12-11", not 2026-12-12/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay({ alsoTouch: true });
    const r = await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp });
    eq('apply: a column other than id and date that changed fails the read-back', [r.code, r.lines.some((l) => /differ from the backup: note/.test(l))], [1, true]);
    await s.close(); }
  { const s = await stubRelay();
    let m = null; try { await run({ relay: s.relay, secret: 'bad', mode: 'apply', backupPath: tmp }); } catch (e) { m = e.message; }
    eq('a refused secret throws and nothing is written', [/d1 HTTP 401/.test(m ?? ''), s.state.updates.length, s.state.games[0].id], [true, 0, OLD_ID]);
    await s.close(); }
  for (const t of ['refs', 'post']) {
    const s = await stubRelay({ textCount: t });
    let m = null; try { await run({ relay: s.relay, secret: 'good', mode: 'apply', backupPath: tmp }); } catch (e) { m = e.message; }
    eq(`a count that is text (${t}) stops the run before any UPDATE`, [/not exactly one integer count/.test(m ?? ''), s.state.updates.length, s.state.games[0].id], [true, 0, OLD_ID]);
    await s.close();
  }
  { let m = null; try { await run({ relay: 'http://127.0.0.1:1', secret: 'x', mode: 'delete', backupPath: tmp }); } catch (e) { m = e.message; } eq('a mode that is neither plan nor apply is refused', /mode must be plan or apply/.test(m ?? ''), true); }
  try { fs.unlinkSync(tmp); } catch (_) { /* catch-ok: the file is absent when no run wrote one */ }
  console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} FAILED`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest().then((c) => process.exit(c));
  else main().catch((e) => { console.error('rekey-held-cfb-row failed:', String(e && e.message ? e.message : e).replace(process.env.RELAY_SHARED_SECRET ?? '\u0000', '[redacted]')); process.exit(1); });
}
