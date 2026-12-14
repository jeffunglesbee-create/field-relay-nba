#!/usr/bin/env node
// Mutation harness for scripts/rekey-held-cfb-row.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test, and must
// turn it red. Unique anchors, parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. This script rewrites a primary key: every refusal it makes is a
// claim the self-test must be able to fail.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 86;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'rekey-held-cfb-row.mjs');
const MUT = path.join(dir, '.mutant-rekey-held-cfb-row.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const UPDATE_BLOCK = "    sql: `UPDATE ${TABLE} SET id = ?, date = ? WHERE id = ? AND sport = ? AND date = ? AND espn_event_id = ? AND start_time = ? AND home_score = ? AND away_score = ? AND finalized_at = ?`,\n    params: [NEW_ID, NEW_DATE, OLD_ID, row.sport, row.date, row.espn_event_id, row.start_time, row.home_score, row.away_score, row.finalized_at],";
const MUTANTS = [
  M('the new id is another id', "export const NEW_ID = 'CFB_2026-12-12_e401874421';", "export const NEW_ID = 'CFB_2026-12-12_e401874422';"),
  M('the old id is another id', "export const OLD_ID = 'CFB_2026-12-13_e401874421';", "export const OLD_ID = 'CFB_2026-12-13_e401874422';"),
  M('the new date is another day', "export const NEW_DATE = '2026-12-12';", "export const NEW_DATE = '2026-12-11';"),
  M('the old date is another day', "export const OLD_DATE = '2026-12-13';", "export const OLD_DATE = '2026-12-14';"),
  M('the home score is another score', "export const HOME_SCORE = 34;", "export const HOME_SCORE = 35;"),
  M('the away score is another score', "export const AWAY_SCORE = 51;", "export const AWAY_SCORE = 50;"),
  M('the finalised stamp is another stamp', "export const FINALIZED = '2026-12-13 10:00:24';", "export const FINALIZED = '2026-12-13 10:00:25';"),
  M('the start time is another hour', "export const START = '2026-12-12T17:00Z';", "export const START = '2026-12-12T18:00Z';"),
  M('the phase is another phase', "export const PHASE = 'post-season';", "export const PHASE = 'regular';"),
  M('the ESPN event is another event', "export const ESPN_ID = '401874421';", "export const ESPN_ID = '401874422';"),
  M('the sport is another sport', "export const SPORT = 'CFB';", "export const SPORT = 'NFL';"),
  M('nothing is checked for references to change_log', "export const REFERENCING = ['briefs', 'change_log', 'game_thread_notes', 'odds_history'];", "export const REFERENCING = ['briefs', 'game_thread_notes', 'odds_history'];"),
  M('nothing is checked for references to odds_history', "export const REFERENCING = ['briefs', 'change_log', 'game_thread_notes', 'odds_history'];", "export const REFERENCING = ['briefs', 'change_log', 'game_thread_notes'];"),
  M('the Eastern day is read as the UTC day', "timeZone: 'America/New_York'", "timeZone: 'UTC'"),
  M('an unparseable start time is not null', "if (!Number.isFinite(t)) return null;", ""),
  M('a start time that is not text is read', "if (typeof start !== 'string' || start === '') return null;", ""),
  M('the UPDATE has no identity guard', UPDATE_BLOCK, "    sql: `UPDATE ${TABLE} SET id = ?, date = ? WHERE id = ?`,\n    params: [NEW_ID, NEW_DATE, OLD_ID],"),
  M('the UPDATE does not repeat the finalised stamp', UPDATE_BLOCK, "    sql: `UPDATE ${TABLE} SET id = ?, date = ? WHERE id = ? AND sport = ? AND date = ? AND espn_event_id = ? AND start_time = ? AND home_score = ? AND away_score = ?`,\n    params: [NEW_ID, NEW_DATE, OLD_ID, row.sport, row.date, row.espn_event_id, row.start_time, row.home_score, row.away_score],"),
  M('the UPDATE sets the date to the old date', UPDATE_BLOCK, UPDATE_BLOCK.replace('params: [NEW_ID, NEW_DATE,', 'params: [NEW_ID, OLD_DATE,')),
  M('the UPDATE sets the id to the old id', UPDATE_BLOCK, UPDATE_BLOCK.replace('params: [NEW_ID, NEW_DATE,', 'params: [OLD_ID, NEW_DATE,')),
  M('the UPDATE is built without the row', "if (row === null || typeof row !== 'object') throw new Error('refusing to build an UPDATE without the row as read');", ""),
  M('the UPDATE is built for another id', "if (row.id !== OLD_ID || `${row.sport}_${day}_e${row.espn_event_id}` !== NEW_ID) throw", "if (false || `${row.sport}_${day}_e${row.espn_event_id}` !== NEW_ID) throw"),
  M('the UPDATE is built for an id that is not the derived one', "if (row.id !== OLD_ID || `${row.sport}_${day}_e${row.espn_event_id}` !== NEW_ID) throw", "if (row.id !== OLD_ID || false) throw"),
  M('the id is not checked on a row', "if (r.id !== id) p.push(", "if (false) p.push("),
  M('the date is not checked on a row', "if (r.date !== date) p.push(", "if (false) p.push("),
  M('the sport is not checked on a row', "if (r.sport !== SPORT) p.push(", "if (false) p.push("),
  M('the ESPN event is not checked on a row', "if (String(r.espn_event_id) !== ESPN_ID) p.push(", "if (false) p.push("),
  M('the start time is not checked on a row', "if (r.start_time !== START) p.push(", "if (false) p.push("),
  M('the home score is not checked on a row', "if (r.home_score !== HOME_SCORE) p.push(", "if (false) p.push("),
  M('the away score is not checked on a row', "if (r.away_score !== AWAY_SCORE) p.push(", "if (false) p.push("),
  M('the finalised stamp is not checked on a row', "if (r.finalized_at !== FINALIZED) p.push(", "if (false) p.push("),
  M('the phase is not checked on a row', "if (r.phase !== PHASE) p.push(", "if (false) p.push("),
  M('the old row count is not checked', "if (oldRows.length !== 1) p.push(", "if (false) p.push("),
  M('a taken target id is not checked', "if (newRows.length !== 0) p.push(", "if (false) p.push("),
  M('the Eastern day of the start time is not checked', "if (day !== NEW_DATE) p.push(", "if (false) p.push("),
  M('the derived id is not checked', "if (`${r.sport}_${day}_e${r.espn_event_id}` !== NEW_ID) p.push(", "if (false) p.push("),
  M('an id that does not carry its own date is accepted', "if (`${r.sport}_${r.date}_e${r.espn_event_id}` !== r.id) p.push(", "if (false) p.push("),
  M('the reads are not checked for arrays', "if (!Array.isArray(oldRows) || !Array.isArray(newRows)) return ['a read did not answer an array of rows'];", ""),
  M('the id column is left out of the comparison of unchanged columns', "return [...keys].filter((k) => k !== 'id' && k !== 'date' && JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();", "return [...keys].filter((k) => k !== 'id' && JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();"),
  M('the comparison ignores columns added', "const keys = new Set([...Object.keys(a), ...Object.keys(b)]);", "const keys = new Set([...Object.keys(a)]);"),
  M('the comparison ignores columns dropped', "const keys = new Set([...Object.keys(a), ...Object.keys(b)]);", "const keys = new Set([...Object.keys(b)]);"),
  M('the comparison sees nothing', "JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();", "false).sort();"),
  M('a re-run is not recognised', "if (oldRows.length === 0 && newRows.length === 1) {", "if (false) {"),
  M('a row under the new id counts as already applied whatever it is', "if (late.length === 0) {", "if (true) {"),
  M('a taken target counts as already applied while the old row is still there', "if (oldRows.length === 0 && newRows.length === 1) {", "if (newRows.length === 1) {"),
  M('other rows of the same ESPN event are not checked', "if (around.otherEvent !== 0) problems.push(", "if (false) problems.push("),
  M('postseason rows are not checked', "if (around.postseason !== 0) problems.push(", "if (false) problems.push("),
  M('references to the old id are not checked', "if (around.refsOld[t] !== 0) problems.push(", "if (false) problems.push("),
  M('references to the new id are not checked', "if (around.refsNew[t] !== 0) problems.push(", "if (false) problems.push("),
  M('the problems are not a refusal', "if (problems.length > 0) {", "if (problems.length > 1000) {"),
  M('the backup is not written', "if (backupPath !== undefined) fs.writeFileSync(", "if (false) fs.writeFileSync("),
  M('plan mode goes on to write', "if (mode === 'plan') {", "if (mode === 'plan' && false) {"),
  M('an UPDATE that changed the wrong number passes', "if (changes !== 1) {", "if (false) {"),
  M('the read-back is not checked at all', "if (readBack.length > 0 || nowOld.length !== 0 || diff.length > 0) {", "if (false) {"),
  M('the read-back does not look at the new row', "if (readBack.length > 0 || nowOld.length !== 0 || diff.length > 0) {", "if (nowOld.length !== 0 || diff.length > 0) {"),
  M('the read-back does not look for the old row', "if (readBack.length > 0 || nowOld.length !== 0 || diff.length > 0) {", "if (readBack.length > 0 || diff.length > 0) {"),
  M('the read-back does not compare the other columns', "if (readBack.length > 0 || nowOld.length !== 0 || diff.length > 0) {", "if (readBack.length > 0 || nowOld.length !== 0) {"),
  M('the read-back sees a missing row as fine', "const readBack = nowNew.length === 1 ? identityProblems(nowNew[0], NEW_ID, NEW_DATE) : [`${nowNew.length} rows carry ${NEW_ID}, 1 expected`];", "const readBack = nowNew.length === 1 ? identityProblems(nowNew[0], NEW_ID, NEW_DATE) : [];"),
  M('a mode that is neither is accepted', "if (mode !== 'plan' && mode !== 'apply') throw new Error(", "if (false) throw new Error("),
  M('a refused secret is an empty answer', "if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}: ${JSON.stringify(body).slice(0, 300)}`);", ""),
  M('the secret is not sent', "'X-FIELD-Relay': secret }", "'X-FIELD-Relay': '' }"),
  M('a count that is not one integer is accepted', "|| !Number.isInteger(b.results[0].n)) throw new Error(`${what}: not exactly one integer count`);", ") throw new Error(`${what}: not exactly one integer count`);"),
  M('a row read that answers no results array is accepted', "if (!Array.isArray(b.results)) throw new Error('the row read did not answer a results array');", ""),
  M('the other-event count includes the old row', "AND id != ?`, params: [ESPN_ID, OLD_ID] });", "`, params: [ESPN_ID] });"),
  M('the postseason count looks at one id only', "WHERE id IN (?, ?)`, params: [OLD_ID, NEW_ID] });", "WHERE id IN (?)`, params: [OLD_ID] });"),
  M('a referencing table is not checked against the list', "if (!REFERENCING.includes(table)) throw new Error(`not a referencing table: ${table}`);", ""),
];
let bad = 0;
const problems = [];
function runWith(text) {
  fs.writeFileSync(MUT, text);
  const parse = spawnSync(process.execPath, ['--check', MUT], { encoding: 'utf8' });
  if (parse.status !== 0) return { invalid: true, detail: (parse.stderr ?? '').split('\n').slice(0, 3).join(' | ') };
  const r = spawnSync(process.execPath, [MUT, '--self-test'], { encoding: 'utf8', timeout: 60000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}
try {
  const clean = runWith(src);
  const m = clean.invalid ? null : /^ok (\d+) assertions/m.exec(clean.out);
  if (clean.invalid || clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out ? clean.out.slice(0, 300) : clean.detail}`); }
  let caught = 0;
  for (const mu of MUTANTS) {
    const count = src.split(mu.anchor).length - 1;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times, not once`); process.exitCode = 2; throw new Error('anchor'); }
    const mutated = src.replace(mu.anchor, () => mu.replacement);
    if (mutated === src) { console.error(`mutant "${mu.name}" did not change the text`); process.exitCode = 2; throw new Error('noop'); }
    const r = runWith(mutated);
    if (r.invalid) { console.error(`mutant "${mu.name}" does not parse: ${r.detail}`); process.exitCode = 2; throw new Error('parse'); }
    if (r.status !== 0) { caught++; console.log(`CAUGHT   ${mu.name}`); } else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
  }
  console.log(`\n${caught} of ${MUTANTS.length} mutations caught; control ${clean.status === 0 ? 'ok' : 'FAILED'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
} catch (e) {
  if (process.exitCode !== 2) { console.error(e && e.stack ? e.stack : e); process.exitCode = 1; }
} finally {
  try { fs.unlinkSync(MUT); } catch (_) {
    // catch-ok: the mutant file is absent when the run stopped before it wrote one
  }
}
if (bad) { console.log(problems.join('\n')); process.exitCode = 1; }
