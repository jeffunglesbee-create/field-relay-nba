#!/usr/bin/env node
// Mutation harness for scripts/apply-cross-date-stub-delete.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test, and must
// turn it red. Unique anchors, a parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. This script deletes rows: every refusal it makes is a claim the self-test
// must be able to fail, and a mutant that is caught only by a crash is reported as such.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 83;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'apply-cross-date-stub-delete.mjs');
const MUT = path.join(dir, '.mutant-apply-cross-date-stub-delete.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const FILTER = "const rows = record.rows.filter((r) => r.table === TABLE && r.action === 'DELETE' && r.relation === RELATION);";
const BLOCK_LINE = "  const blocked = BLOCKING.filter((t) => refsBefore[t] !== 0);";
const MUTANTS = [
  // ---- the anchor: which rows, how many
  M('the count is 139', "export const EXPECT = 140;", "export const EXPECT = 139;"),
  M('the count is 141', "export const EXPECT = 140;", "export const EXPECT = 141;"),
  M('the tier is the before relation', "export const RELATION = 'after-utc';", "export const RELATION = 'before';"),
  M('the table is the postseason table', "export const TABLE = 'regular_season_games';", "export const TABLE = 'postseason_games';"),
  M('the sport is another sport', "export const SPORT_LABEL = 'MLS';", "export const SPORT_LABEL = 'NBA';"),
  M('the approved record is another file', "export const APPROVED_RECORD = 'outbox/cross-date-stub-plan-2026-12-19T16-03-45-313Z.json';", "export const APPROVED_RECORD = 'outbox/cross-date-stub-plan-none.json';"),
  M('the filter takes any action', FILTER, "const rows = record.rows.filter((r) => r.table === TABLE && r.relation === RELATION);"),
  M('the filter takes any relation', FILTER, "const rows = record.rows.filter((r) => r.table === TABLE && r.action === 'DELETE');"),
  M('the filter takes any table', FILTER, "const rows = record.rows.filter((r) => r.action === 'DELETE' && r.relation === RELATION);"),
  M('the record need not say wrote_nothing', "  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');\n", ''),
  M('the record may be for another sport', "  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);\n", ''),
  M('the record may hold any number of rows', "  if (rows.length !== EXPECT) throw new Error(`the approved record holds ${rows.length} rows of this tier, ${EXPECT} expected`);\n", ''),
  M('repeated stub ids are accepted', "  if (new Set(ids).size !== ids.length) throw new Error('the approved stub ids are not distinct');\n", ''),
  M('an id need not be plain', "    if (typeof r.stub !== 'string' || !ID_OK.test(r.stub)) throw new Error(`an approved stub id is not a plain id: ${JSON.stringify(r.stub)}`);\n", ''),
  M('a row may name no twin', "    if (typeof r.twin !== 'string' || r.twin === '') throw new Error(`${r.stub}: the approved row names no twin`);\n", ''),
  M('a twin may be in another table', "    if (r.twin_table !== TABLE) throw new Error(`${r.stub}: the approved twin is in ${r.twin_table}, not ${TABLE}`);\n", ''),
  M('any id passes the plain-id test', "export const ID_OK = /^[A-Za-z0-9_.:-]+$/;", "export const ID_OK = /.*/;"),
  // ---- the DELETE statement
  M('the DELETE is built for any count', "  if (!Array.isArray(ids) || ids.length !== EXPECT) throw new Error(`refusing to build a DELETE for ${Array.isArray(ids) ? ids.length : 'no'} ids; ${EXPECT} expected`);\n", ''),
  M('the DELETE may repeat an id', "  if (new Set(ids).size !== ids.length) throw new Error('refusing to build a DELETE with a repeated id');\n", ''),
  M('the DELETE may carry an id that is not plain', "  if (!ids.every((id) => typeof id === 'string' && ID_OK.test(id))) throw new Error('refusing to build a DELETE with an id that is not a plain id');\n", ''),
  M('the DELETE drops the sport', " AND sport = '${SPORT_LABEL}' AND (espn_event_id", " AND (espn_event_id"),
  M('the DELETE drops the no-ESPN-id guard', " AND (espn_event_id IS NULL OR espn_event_id = '') ${none}`", " ${none}`"),
  M('the DELETE drops the reference guards', "(espn_event_id IS NULL OR espn_event_id = '') ${none}`", "(espn_event_id IS NULL OR espn_event_id = '')`"),
  M('odds_history does not block', "export const BLOCKING = ['briefs', 'odds_history', 'game_thread_notes'];", "export const BLOCKING = ['briefs', 'game_thread_notes'];"),
  M('game_thread_notes does not block', "export const BLOCKING = ['briefs', 'odds_history', 'game_thread_notes'];", "export const BLOCKING = ['briefs', 'odds_history'];"),
  M('change_log blocks', "export const BLOCKING = ['briefs', 'odds_history', 'game_thread_notes'];", "export const BLOCKING = ['briefs', 'odds_history', 'game_thread_notes', 'change_log'];"),
  M('change_log is not counted', "export const REFERENCING = ['briefs', 'odds_history', 'game_thread_notes', 'change_log'];", "export const REFERENCING = ['briefs', 'odds_history', 'game_thread_notes'];"),
  // ---- the anchor against the live archive
  M('a stub missing from the live plan passes', "    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }", "    if (r === undefined) { continue; }"),
  M('a live HOLD passes', "    if (r.action !== 'DELETE') p.push(", "    if (false) p.push("),
  M('a live relation that moved passes', "    if (r.relation !== RELATION) p.push(", "    if (false) p.push("),
  M('a live twin that changed passes', "    if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(", "    if (false) p.push("),
  M('a moved stub date passes', "    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "    if (r.twin_date !== a.twin_date) p.push("),
  M('a moved twin date passes', "    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "    if (r.stub_date !== a.stub_date) p.push("),
  M('a pair not read back passes', "    if (stub === undefined || twin === undefined) { p.push(`${a.stub}: a row of the pair was not read back`); continue; }", "    if (stub === undefined || twin === undefined) { continue; }"),
  M('a stub with an ESPN event id passes', "    if (has(stub.espn_event_id)) p.push(", "    if (false) p.push("),
  M('a twin with no ESPN event id passes', "    if (!has(twin.espn_event_id)) p.push(", "    if (false) p.push("),
  M('a pair that is not MLS passes', "    if (stub.sport !== SPORT_LABEL || twin.sport !== SPORT_LABEL) p.push(", "    if (false) p.push("),
  // ---- the run
  M('apply needs no confirmed count', "  if (mode === 'apply' && confirm !== String(EXPECT)) return refused(", "  if (false) return refused("),
  M('an applied archive is not recognised', "  if (found.size === 0) {", "  if (found.size === -1) {"),
  M('a partial state is not refused', "  if (found.size !== ids.length) return refused(", "  if (false) return refused("),
  M('one failing stub does not refuse the run', "  if (problems.length > 0) return refused(", "  if (problems.length > 999) return refused("),
  M('extras are counted as approved', "&& !approvedSet.has(r.stub)).length;", "&& approvedSet.has(r.stub)).length;"),
  M('a reference that appeared does not refuse', BLOCK_LINE, "  const blocked = BLOCKING.filter((t) => refsBefore[t] > 999);"),
  M('the backup is never written', "  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts:", "  if (backupPath !== undefined && false) fs.writeFileSync(backupPath, JSON.stringify({ ts:"),
  M('plan mode deletes', "  if (mode === 'plan') {\n    lines.push(`plan only:", "  if (mode === 'plan' && false) {\n    lines.push(`plan only:"),
  M('a wrong change count is accepted', "  if (changes !== EXPECT) return failed(", "  if (false) return failed("),
  M('stubs left after the DELETE are accepted', "  if (left.size !== 0) return failed(", "  if (false) return failed("),
  M('a missing twin is accepted', "  if (twinsNow.length !== twinIds.length) return failed(", "  if (false) return failed("),
  M('a changed twin is accepted', "  if (changedTwins.length > 0) return failed(", "  if (false) return failed("),
  M('twin rows are not compared', "const stable = (row) => JSON.stringify(row, Object.keys(row).sort());", "const stable = (row) => '';"),
  M('the MLS count is not checked', "  if (sportAfter !== sportBefore - EXPECT) return failed(", "  if (false) return failed("),
  M('the twin ids are not de-duplicated', "const twinIds = [...new Set(approved.map((r) => r.twin))];", "const twinIds = approved.map((r) => r.twin);"),
  // ---- the relay helpers
  M('a read need not be a SELECT', "  if (!/^SELECT /.test(q.sql)) throw new Error('a read must be a SELECT');\n", ''),
  M('any statement may be written', "  if (!DELETE_SHAPE.test(q.sql) || !Array.isArray(q.params) || q.params.length !== 0) throw new Error(", "  if (false) throw new Error("),
  M('bound values may ride on the write', "|| !Array.isArray(q.params) || q.params.length !== 0) throw new Error(", "|| !Array.isArray(q.params)) throw new Error("),
  M('the write shape does not demand the sport', "AND sport = 'MLS' AND \\(espn_event_id IS NULL", "AND sport = '\\w+' AND \\(espn_event_id IS NULL"),
  M('the write shape does not demand the briefs guard', String.raw` AND NOT EXISTS \(SELECT 1 FROM briefs WHERE game_id = regular_season_games\.id\)`, ''),
  M('the write shape does not demand the odds_history guard', String.raw` AND NOT EXISTS \(SELECT 1 FROM odds_history WHERE game_id = regular_season_games\.id\)`, ''),
  M('the write shape does not demand the game_thread_notes guard', String.raw` AND NOT EXISTS \(SELECT 1 FROM game_thread_notes WHERE game_id = regular_season_games\.id\)`, ''),
  M('a sport count need not be an integer', "      if (rows.length !== 1 || !Number.isInteger(rows[0].n)) throw new Error('the sport count was not one integer');\n", ''),
  M('the secret is not sent', "'X-FIELD-Relay': secret }, body", "'X-FIELD-Relay': '' }, body"),
  M('a refused answer is read as success', "  if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);", ""),
  M('a missing change count is read as zero', "  if (!Number.isInteger(changes)) throw new Error('the DELETE did not answer an integer change count');", ""),
  M('a read with no results array is accepted', "  if (!Array.isArray(body.results)) throw new Error('the read did not answer a results array');", ""),
  M('the read chunk is over the bind cap', "const CHUNK = 40;", "const CHUNK = 400;"),
  M('only the first chunk of ids is read', "      for (const part of chunks(ids, CHUNK)) for (const r of await sel(`SELECT id FROM ${TABLE}", "      for (const part of chunks(ids, CHUNK).slice(0, 1)) for (const r of await sel(`SELECT id FROM ${TABLE}"),
  M('reference counts are not summed across chunks', "          out[t] += rows[0].n;", "          out[t] = rows[0].n;"),
  M('a reference count need not be an integer', "          if (rows.length !== 1 || !Number.isInteger(rows[0].n)) throw new Error(`${t} reference count was not one integer`);\n", ''),
];
let bad = 0;
const problems = [];
function runWith(text) {
  fs.writeFileSync(MUT, text);
  const parse = spawnSync(process.execPath, ['--check', MUT], { encoding: 'utf8' });
  if (parse.status !== 0) return { invalid: true, detail: (parse.stderr ?? '').split('\n').slice(0, 3).join(' | ') };
  const r = spawnSync(process.execPath, [MUT, '--self-test'], { encoding: 'utf8', timeout: 90000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}
try {
  const clean = runWith(src);
  const m = clean.invalid ? null : /^ok (\d+) assertions/m.exec(clean.out);
  if (clean.invalid || clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out ? clean.out.slice(0, 300) : clean.detail}`); }
  let caught = 0, crashed = 0;
  for (const mu of MUTANTS) {
    const count = src.split(mu.anchor).length - 1;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times, not once`); process.exitCode = 2; throw new Error('anchor'); }
    const mutated = src.replace(mu.anchor, () => mu.replacement);
    if (mutated === src) { console.error(`mutant "${mu.name}" did not change the text`); process.exitCode = 2; throw new Error('noop'); }
    const r = runWith(mutated);
    if (r.invalid) { console.error(`mutant "${mu.name}" does not parse: ${r.detail}`); process.exitCode = 2; throw new Error('parse'); }
    const byAssertion = /^FAIL /m.test(r.out ?? '');
    if (r.status !== 0) { caught++; if (!byAssertion) crashed++; console.log(`CAUGHT   ${mu.name}${byAssertion ? '' : '   (by a crash, not an assertion)'}`); } else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
  }
  console.log(`\n${caught} of ${MUTANTS.length} mutations caught (${crashed} by a crash rather than an assertion); control ${clean.status === 0 ? 'ok' : 'FAILED'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
} catch (e) {
  if (process.exitCode !== 2) { console.error(e && e.stack ? e.stack : e); process.exitCode = 1; }
} finally {
  try { fs.unlinkSync(MUT); } catch (_) {
    // catch-ok: the mutant file is absent when the run stopped before it wrote one
  }
}
if (bad) { console.log(problems.join('\n')); process.exitCode = 1; }
