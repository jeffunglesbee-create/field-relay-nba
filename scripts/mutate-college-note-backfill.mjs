#!/usr/bin/env node
/**
 * Rule 90 for scripts/college-note-backfill.mjs --self-test.
 *
 * Each mutation changes ONE thing in a copy of the script (written beside it as scripts/.mutant-cnb-*.mjs so its relative imports and fixtures resolve) and the self-test must go red for every one.
 * A mutant counts as CAUGHT only when the self-test printed "self-test: N of M passed" with N < M and a FAIL line: a crash or a timeout proves nothing about what the test asserts and is reported as a
 * harness error. A mutation whose anchor is missing or not unique applies NOTHING, so it fails the harness by name instead of passing quietly (the 2026-09-05 harness printed NOT CAUGHT with no mutation
 * applied, which is worse than no test). NO MUTANT IS LISTED AS EQUIVALENT.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const born = [];
process.on('exit', () => { for (const p of born) rmSync(p, { force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

let lastErr = '';
const verdict = (file) => {
  let out = '', code = 0;
  lastErr = '';
  try { out = execFileSync(process.execPath, ['--no-warnings', file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }); }
  catch (e) { out = String(e.stdout === undefined ? '' : e.stdout); code = e.status === undefined || e.status === null ? 1 : e.status; lastErr = String(e.stderr || '').trim().split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 300); }
  const m = /^self-test: (\d+) of (\d+) passed$/m.exec(out);
  if (code === 0) return m && m[1] === m[2] ? 'pass' : 'error';
  return m && Number(m[1]) < Number(m[2]) && /^FAIL  /m.test(out) ? 'red' : 'error';
};
const SRC = readFileSync('scripts/college-note-backfill.mjs', 'utf8');
const place = (text) => { const f = `scripts/.mutant-cnb-${Math.random().toString(36).slice(2, 8)}.mjs`; writeFileSync(f, text); born.push(f); return f; };
if (verdict('scripts/college-note-backfill.mjs') !== 'pass') { console.log('FAIL: the self-test is already red on clean source.'); process.exit(1); }
if (verdict(place(SRC)) !== 'pass') { console.log('FAIL: an UNMUTATED copy at the mutant location is red, so no verdict below would mean anything.'); process.exit(1); }
console.log('baseline: the self-test passes on current source and on an unmutated copy at the mutant location\n');

const M = [
  // the planner
  ['a game ESPN lists with no note is written as a note', 'if (note === null) { noNote.push(id); continue; }', 'if (note === undefined) { noNote.push(id); continue; }'],
  ['an event id is compared as the database returned it (a number never matches)', 'const id = String(h.espn_event_id);', 'const id = h.espn_event_id;'],
  ['a held row ESPN does not list is written anyway', 'if (ev === undefined) { notOnBoard.push(id); continue; }', "if (ev === undefined) { notOnBoard.push(id); updates.push({ id, date: h.date, note: 'x' }); continue; }"],
  ['a held row ESPN does not list is not counted', 'if (ev === undefined) { notOnBoard.push(id); continue; }', 'if (ev === undefined) { continue; }'],
  ['the board of ANOTHER day is searched (a date with no board reads the first board)', 'const ev = index.has(h.date) ? index.get(h.date).get(id) : undefined;', 'const ev = (index.get(h.date) || [...index.values()][0] || new Map()).get(id);'],
  ['the note is taken from the event, not its competition', 'const note = headlineNote(ev.competitions && ev.competitions[0]);', 'const note = headlineNote(ev);'],
  // the statements
  ['cbb: a held note is overwritten', "UPDATE cbb_games SET note = ? WHERE espn_event_id = ? AND note IS NULL'", "UPDATE cbb_games SET note = ? WHERE espn_event_id = ?'"],
  ['cfb: a held note is overwritten', "WHERE espn_event_id = ? AND sport = 'CFB' AND (note IS NULL OR note = '')\",\n    countSql", "WHERE espn_event_id = ? AND sport = 'CFB'\",\n    countSql"],
  ['cfb: another sport with the same id value is written', "WHERE espn_event_id = ? AND sport = 'CFB' AND (note IS NULL OR note = '')\",\n    countSql", "WHERE espn_event_id = ? AND (note IS NULL OR note = '')\",\n    countSql"],
  ['cfb: an EMPTY note is not filled', "WHERE espn_event_id = ? AND sport = 'CFB' AND (note IS NULL OR note = '')\",\n    countSql", "WHERE espn_event_id = ? AND sport = 'CFB' AND note IS NULL\",\n    countSql"],
  ['cbb: the held read takes every row, not those lacking a note', 'FROM cbb_games WHERE note IS NULL ORDER BY date', 'FROM cbb_games ORDER BY date'],
  ['cfb: the held read takes the rows that have a note', "(note IS NULL OR note = '') ORDER BY date", "(note IS NOT NULL OR note = '') ORDER BY date"],
  ['cfb: the held read takes every sport', "FROM regular_season_games WHERE sport = 'CFB' AND (note IS NULL", 'FROM regular_season_games WHERE (note IS NULL'],
  ['cbb: the post-write count reads the rows WITHOUT a note', 'SUM(note IS NOT NULL) AS rows_with_note FROM cbb_games', 'SUM(note IS NULL) AS rows_with_note FROM cbb_games'],
  ['the football board asks for the wrong group', "${date.replace(/-/g, '')}&groups=80&limit=300", "${date.replace(/-/g, '')}&groups=50&limit=300"],
  ['the basketball board asks for the wrong group', "${date.replace(/-/g, '')}&groups=50&limit=400", "${date.replace(/-/g, '')}&groups=80&limit=400"],
  ['the board is asked for the wrong date', "dates=${date.replace(/-/g, '')}&groups=50", 'dates=20261201&groups=50'],
  // the run
  ['a dry run writes', 'if (!ctx.dry) {', 'if (true) {'],
  ['the sport list is ignored', 'for (const sport of ctx.sports) {', "for (const sport of ['cbb', 'cfb']) {"],
  ['a 429 is tolerated', "if (r.status !== 200) throw new Error(`ESPN answered", "if (r.status !== 200 && r.status !== 429) throw new Error(`ESPN answered"],
  ['a non-200 board is read as an empty board', "if (r.status !== 200) throw new Error(`ESPN answered ${r.status} for ${url}: the run stops (a scoreboard that does not answer 200 is not retried and not skipped)`);", ''],
  ['a SELECT with no results array is read as an empty table', 'if (!Array.isArray(body.results)) throw new Error(`d1 answered a SELECT with no results array: ${JSON.stringify(body).slice(0, 200)}`);', ''],
  ['a count read of the wrong size is accepted', 'if (counted.length !== 1) throw new Error', 'if (false) throw new Error'],
  ['a refused write is not an error', "if (!r.ok || body.success === false || body.ok === false) throw new Error(`d1 HTTP", "if (false) throw new Error(`d1 HTTP"],
  ['a written row is counted twice', 'if (changes === 1) rep.rows_written++;', 'if (changes === 1) rep.rows_written += 2;'],
  ['an update that changed nothing is counted as written', 'else if (changes === 0) rep.rows_already_filled_when_written++;', 'else if (changes === 0) rep.rows_written++;'],
  ['the held rows are not counted', 'rep.rows_without_note = held.length;', 'rep.rows_without_note = 0;'],
  ['the events on the boards are not counted', 'rep.events_on_boards += boards[date].length;', 'rep.events_on_boards += 0;'],
  ['the dates read are not counted', 'rep.dates_read++;', ''],
  ['the same date is read once per row, not once per date', 'const dates = [...new Set(held.map((h) => h.date))];', 'const dates = held.map((h) => h.date);'],
];
let caught = 0, survived = 0, errors = 0, notApplied = 0;
for (const [label, anchor, to] of M) {
  const n = SRC.split(anchor).length - 1;
  if (n !== 1) { notApplied++; console.log(`NOT APPLIED  ${label}  (anchor found ${n} times; a mutation that changes nothing proves nothing)`); continue; }
  const mutated = SRC.replace(anchor, () => to);
  if (mutated === SRC) { notApplied++; console.log(`NOT APPLIED  ${label}  (replacement equals the anchor)`); continue; }
  const v = verdict(place(mutated));
  if (v === 'red') { caught++; console.log(`CAUGHT       ${label}`); }
  else if (v === 'pass') { survived++; console.log(`NOT CAUGHT   ${label}`); }
  else { errors++; console.log(`HARNESS ERR  ${label}  (the self-test crashed or timed out: that is not a catch) ${lastErr}`); }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${survived} survived, ${errors} harness errors, ${notApplied} not applied`);
process.exit(survived === 0 && errors === 0 && notApplied === 0 ? 0 : 1);
