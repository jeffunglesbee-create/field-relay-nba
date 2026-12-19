#!/usr/bin/env node
// Mutation harness for scripts/apply-cross-date-stub-delete-day-before.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test,
// and must turn it red. Unique anchors, a parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. This script deletes rows: every refusal it makes is a claim the
// self-test must be able to fail, and a mutant caught only by a crash is reported as such. The relay helpers it imports (select, write, liveDeps) are mutated by the first tier's harness.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 77;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'apply-cross-date-stub-delete-day-before.mjs');
const MUT = path.join(dir, '.mutant-apply-cross-date-stub-delete-day-before.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const FILTER = "const rows = record.rows.filter((r) => r.table === TABLE && r.action === ACTION && r.relation === RELATION);";
const MUTANTS = [
  // ---- the anchor: which rows, how many
  M('the count is 28', "export const EXPECT = 29;", "export const EXPECT = 28;"),
  M('the count is 30', "export const EXPECT = 29;", "export const EXPECT = 30;"),
  M('the tier is the after-utc relation', "export const RELATION = 'before';", "export const RELATION = 'after-utc';"),
  M('the tier is the FILL action', "export const ACTION = 'DELETE';", "export const ACTION = 'FILL-THEN-DELETE';"),
  M('the single import day is another day', "export const CREATED_DAY = '2026-06-30';", "export const CREATED_DAY = '2026-06-29';"),
  M('the approved record is another file', "export const APPROVED_RECORD = 'outbox/cross-date-stub-plan-2026-12-19T16-03-45-313Z.json';", "export const APPROVED_RECORD = 'outbox/cross-date-stub-plan-none.json';"),
  M('the filter takes any action', FILTER, FILTER.replace(" && r.action === ACTION", '')),
  M('the filter takes any relation', FILTER, FILTER.replace(" && r.relation === RELATION", '')),
  M('the filter takes any table', FILTER, FILTER.replace("r.table === TABLE && ", '')),
  M('the record need not say wrote_nothing', "  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');\n", ''),
  M('the record may be for another sport', "  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);\n", ''),
  M('the record may hold any number of rows', "  if (rows.length !== EXPECT) throw new Error(`the approved record holds ${rows.length} rows of this tier, ${EXPECT} expected`);\n", ''),
  M('repeated stub ids are accepted', "  if (new Set(ids).size !== ids.length) throw new Error('the approved stub ids are not distinct');\n", ''),
  M('an id need not be plain', "    if (typeof r.stub !== 'string' || !ID_OK.test(r.stub)) throw new Error(`an approved stub id is not a plain id: ${JSON.stringify(r.stub)}`);\n", ''),
  M('a row may name no twin', "    if (typeof r.twin !== 'string' || r.twin === '') throw new Error(`${r.stub}: the approved row names no twin`);\n", ''),
  M('a twin may be in another table', "    if (r.twin_table !== TABLE) throw new Error(`${r.stub}: the approved twin is in ${r.twin_table}, not ${TABLE}`);\n", ''),
  // ---- the DELETE statement
  M('the DELETE is built for any count', "  if (!Array.isArray(ids) || ids.length !== EXPECT) throw new Error(`refusing to build a DELETE for ${Array.isArray(ids) ? ids.length : 'no'} ids; ${EXPECT} expected`);\n", ''),
  M('the DELETE may repeat an id', "  if (new Set(ids).size !== ids.length) throw new Error('refusing to build a DELETE with a repeated id');\n", ''),
  M('the DELETE may carry an id that is not plain', "  if (!ids.every((id) => typeof id === 'string' && ID_OK.test(id))) throw new Error('refusing to build a DELETE with an id that is not a plain id');\n", ''),
  M('the DELETE drops the sport', " AND sport = '${SPORT_LABEL}' AND (espn_event_id", " AND (espn_event_id"),
  M('the DELETE drops the no-ESPN-id guard', " AND (espn_event_id IS NULL OR espn_event_id = '') ${none}`", " ${none}`"),
  M('the DELETE drops the reference guards', "(espn_event_id IS NULL OR espn_event_id = '') ${none}`", "(espn_event_id IS NULL OR espn_event_id = '')`"),
  // ---- the live plan against the record
  M('a stub missing from the live plan passes', "    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }", "    if (r === undefined) { continue; }"),
  M('a live HOLD or FILL passes', "    if (r.action !== ACTION) p.push(", "    if (false) p.push("),
  M('a live relation that moved passes', "    if (r.relation !== RELATION) p.push(", "    if (false) p.push("),
  M('a live twin that changed passes', "    if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(", "    if (false) p.push("),
  M('a moved stub date passes', "    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "    if (r.twin_date !== a.twin_date) p.push("),
  M('a moved twin date passes', "    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "    if (r.stub_date !== a.stub_date) p.push("),
  M('a pair not read back passes', "    if (stub === undefined || twin === undefined) { p.push(`${a.stub}: a row of the pair was not read back`); continue; }", "    if (stub === undefined || twin === undefined) { continue; }"),
  M('a stub with an ESPN event id passes', "    if (has(stub.espn_event_id)) p.push(", "    if (false) p.push("),
  M('a twin with no ESPN event id passes', "    if (!has(twin.espn_event_id)) p.push(", "    if (false) p.push("),
  M('a pair that is not MLS passes', "    if (stub.sport !== SPORT_LABEL || twin.sport !== SPORT_LABEL) p.push(", "    if (false) p.push("),
  // ---- this tier's own evidence, re-read live
  M('a stub the evidence check did not read passes', "    if (r === undefined) { p.push(`${a.stub}: the evidence check did not read it`); continue; }", "    if (r === undefined) { continue; }"),
  M('a second ESPN-id row does not refuse', "    if (r.verdict !== 'no-other-game') p.push(", "    if (false) p.push("),
  M('a twin date that is not Eastern does not refuse', "    if (r.twin_date_is_eastern_date !== true) p.push(", "    if (r.twin_date_is_eastern_date === false) p.push("),
  M('a twin with no start_time does not refuse', "    if (r.twin_date_is_eastern_date !== true) p.push(", "    if (r.twin_date_is_eastern_date !== true && r.twin_date_is_eastern_date !== null) p.push("),
  M('a stub that is not the day before does not refuse', "    if (r.stub_is_day_before_twin !== true) p.push(", "    if (false) p.push("),
  M('a stub created on another day does not refuse', "    if (r.stub_created_day !== CREATED_DAY) p.push(", "    if (false) p.push("),
  M('the evidence is never re-read', "  const results = await deps.evidence(approved);", "  const results = approved.map((a) => ({ stub: a.stub, verdict: 'no-other-game', problems: [], others_with_id: [], twin_date_is_eastern_date: true, stub_is_day_before_twin: true, stub_created_day: CREATED_DAY }));"),
  M('the evidence problems are dropped', "  const problems = [...problemsOf(approved, live), ...evidenceProblems(approved, results)];", "  const problems = [...problemsOf(approved, live)];"),
  // ---- the run
  M('apply needs no confirmed count', "  if (mode === 'apply' && confirm !== String(EXPECT)) return refused(", "  if (false) return refused("),
  M('an applied archive is not recognised', "  if (found.size === 0) {", "  if (found.size === -1) {"),
  M('a partial state is not refused', "  if (found.size !== ids.length) return refused(", "  if (false) return refused("),
  M('one failing stub does not refuse the run', "  if (problems.length > 0) return refused(", "  if (problems.length > 999) return refused("),
  M('extras are counted as approved', "&& !approvedSet.has(r.stub)).length;", "&& approvedSet.has(r.stub)).length;"),
  M('a reference that appeared does not refuse', "  const blocked = BLOCKING.filter((t) => refsBefore[t] !== 0);", "  const blocked = BLOCKING.filter((t) => refsBefore[t] > 999);"),
  M('the backup is never written', "  if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts:", "  if (backupPath !== undefined && false) fs.writeFileSync(backupPath, JSON.stringify({ ts:"),
  M('plan mode deletes', "  if (mode === 'plan') {\n    lines.push(`plan only:", "  if (mode === 'plan' && false) {\n    lines.push(`plan only:"),
  M('a wrong change count is accepted', "  if (changes !== EXPECT) return failed(", "  if (false) return failed("),
  M('stubs left after the DELETE are accepted', "  if (left.size !== 0) return failed(", "  if (false) return failed("),
  M('a missing twin is accepted', "  if (twinsNow.length !== twinIds.length) return failed(", "  if (false) return failed("),
  M('a changed twin is accepted', "  if (changedTwins.length > 0) return failed(", "  if (false) return failed("),
  M('twin rows are not compared', "const stable = (row) => JSON.stringify(row, Object.keys(row).sort());", "const stable = (row) => '';"),
  M('the MLS count is not checked', "  if (sportAfter !== sportBefore - EXPECT) return failed(", "  if (false) return failed("),
  M('the twin ids are not de-duplicated', "const twinIds = [...new Set(approved.map((r) => r.twin))];", "const twinIds = approved.map((r) => r.twin);"),
  // ---- the live wiring
  M('the evidence is read for the twin as the stub', "twin: a.twin, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to)", "twin: a.stub, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to)"),
  M('the window bounds are swapped', "(table, from, to) => readWindow(relay, secret, table, from, to))).results,", "(table, from, to) => readWindow(relay, secret, table, to, from))).results,"),
  M('the live deps lose the first tier\'s reads', "  return {\n    ...liveDeps(relay, secret),\n", "  return {\n"),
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
