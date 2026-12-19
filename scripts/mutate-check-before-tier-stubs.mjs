#!/usr/bin/env node
// Mutation harness for scripts/check-before-tier-stubs.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test, and must
// turn it red. Unique anchors, a parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. A mutant caught only by a crash is reported as such.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 42;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'check-before-tier-stubs.mjs');
const MUT = path.join(dir, '.mutant-check-before-tier-stubs.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const FILTER = "const rows = record.rows.filter((r) => r.relation === 'before' && r.table === TABLE && (r.action === 'DELETE' || r.action === 'FILL-THEN-DELETE'));";
const OTHERS = "const others = key === null ? [] : rows.filter((r) => pairKey(r) === key && !(r.table === TABLE && (r.id === a.stub || r.id === a.twin)));";
const MUTANTS = [
  M('the tier is 32', "export const EXPECT = 33;", "export const EXPECT = 32;"),
  M('the tier has 3 fills', "export const EXPECT_FILL = 4;", "export const EXPECT_FILL = 3;"),
  M('the window is 0 days', "export const WINDOW_DAYS = 3;", "export const WINDOW_DAYS = 0;"),
  M('the window is 4 days', "export const WINDOW_DAYS = 3;", "export const WINDOW_DAYS = 4;"),
  M('the window reaches back 0 days', "return [shift(day, -WINDOW_DAYS), shift(day, WINDOW_DAYS)];", "return [shift(day, 0), shift(day, WINDOW_DAYS)];"),
  M('the window does not reach forward', "return [shift(day, -WINDOW_DAYS), shift(day, WINDOW_DAYS)];", "return [shift(day, -WINDOW_DAYS), shift(day, 0)];"),
  M('a window start need not be a day', "  if (!DAY.test(day)) throw new Error(`not a day: ${JSON.stringify(day)}`);\n", ''),
  M('the tier is the after-utc relation', FILTER, FILTER.replace("r.relation === 'before'", "r.relation === 'after-utc'")),
  M('the tier takes any table', FILTER, FILTER.replace(" && r.table === TABLE", '')),
  M('the tier leaves out the FILL rows', FILTER, FILTER.replace(" || r.action === 'FILL-THEN-DELETE'", '')),
  M('the tier takes any relation', FILTER, FILTER.replace("r.relation === 'before' && ", '')),
  M('a record that is not a plan is accepted', "  if (record.wrote_nothing !== true) throw new Error('the plan record does not say wrote_nothing: true');\n", ''),
  M('the tier count is not checked', "  if (rows.length !== EXPECT) throw new Error(`the plan record holds ${rows.length} rows of this tier, ${EXPECT} expected`);\n", ''),
  M('repeated stubs are accepted', "  if (new Set(rows.map((r) => r.stub)).size !== rows.length) throw new Error('the tier stub ids are not distinct');\n", ''),
  M('the fill count is not checked', "  if (fills !== EXPECT_FILL) throw new Error(`the tier holds ${fills} FILL-THEN-DELETE rows, ${EXPECT_FILL} expected`);\n", ''),
  M('the Eastern date is read in UTC', "timeZone: 'America/New_York'", "timeZone: 'UTC'"),
  M('a blank id counts as an id', "String(r.espn_event_id).trim() !== ''", "String(r.espn_event_id) !== ''"),
  M('a stub that was not read passes', "  if (stub === undefined) out.problems.push('the stub was not in its own window read');\n", ''),
  M('a twin that was not read passes', "  if (twin === undefined) out.problems.push('the twin was not in the stub window read');\n", ''),
  M('a stub with no club key passes', "  if (key === null) out.problems.push('the stub has no pairable club key');\n", ''),
  M('the stub and twin are listed as others', OTHERS, OTHERS.replace(" && !(r.table === TABLE && (r.id === a.stub || r.id === a.twin))", '')),
  M('a row of another table with the stub id is not an other', OTHERS, OTHERS.replace("!(r.table === TABLE && (r.id === a.stub || r.id === a.twin))", "!(r.id === a.stub || r.id === a.twin)")),
  M('every club pair counts as the same match', OTHERS, OTHERS.replace("pairKey(r) === key && ", '')),
  M('the id split is inverted', "  out.others_with_id = others.filter(hasId).map(shape);", "  out.others_with_id = others.filter((r) => !hasId(r)).map(shape);"),
  M('two ESPN-id rows are needed for OTHER-GAME', "out.others_with_id.length > 0 ? 'OTHER-GAME'", "out.others_with_id.length > 1 ? 'OTHER-GAME'"),
  M('an unread stub is not UNREAD', "out.verdict = out.problems.length > 0 ? 'UNREAD' : ", "out.verdict = "),
  M('the Eastern-date test is inverted', "out.twin_eastern_date === a.twin_date", "out.twin_eastern_date !== a.twin_date"),
  M('a gap of two or more days is the day before', "(Date.parse(`${a.twin_date}T00:00:00Z`) - Date.parse(`${a.stub_date}T00:00:00Z`)) / 86400000) === 1;", "(Date.parse(`${a.twin_date}T00:00:00Z`) - Date.parse(`${a.stub_date}T00:00:00Z`)) / 86400000) >= 1;"),
  M('the created day is a month', "stub.created_at.slice(0, 10);", "stub.created_at.slice(0, 7);"),
  M('the other-stub days are counted from the stub', "const k = String(o.days_from_twin); copyDays", "const k = String(o.days_from_stub); copyDays"),
  M('the unread count is zero', "    unread: count((r) => r.verdict === 'UNREAD'),", "    unread: 0,"),
  M('the ESPN-id other rows are not summed', "    other_id_rows: results.reduce((a, r) => a + r.others_with_id.length, 0),", "    other_id_rows: 0,"),
  M('only the regular table is read', "    for (const table of TABLES) rows.push(...await readRows(table, from, to));", "    for (const table of TABLES.slice(0, 1)) rows.push(...await readRows(table, from, to));"),
  M('the rows read are not counted', "    rowsRead += rows.length;\n", ''),
  M('a read need not be a SELECT', "  if (!/^SELECT /.test(q.sql)) throw new Error('this check sends SELECT statements only');\n", ''),
  M('the secret is not sent', "'X-FIELD-Relay': secret }", "'X-FIELD-Relay': '' }"),
  M('a refused answer is read as rows', " || body.success === false || body.ok === false || !Array.isArray(body.results)) throw new Error(`d1 HTTP ${r.status}`);", ") throw new Error(`d1 HTTP ${r.status}`);"),
  M('an answer with no results array is accepted', " || !Array.isArray(body.results)) throw new Error(`d1 HTTP ${r.status}`);", ") throw new Error(`d1 HTTP ${r.status}`);"),
  M('a table that is not a game table is read', "  if (!TABLES.includes(table)) throw new Error(`not a game table: ${table}`);\n", ''),
  M('a malformed row is accepted', "    if (x === null || typeof x !== 'object' || typeof x.id !== 'string' || !DAY.test(String(x.date)) || typeof x.home !== 'string' || typeof x.away !== 'string') throw new Error(`${table}: a row of the window read was not well-formed`);\n", ''),
  M('the sport is another sport', "params: ['MLS', from, to] });", "params: ['NBA', from, to] });"),
  M('the window upper bound is exclusive', "AND date >= ? AND date <= ? ORDER BY date, id`", "AND date >= ? AND date < ? ORDER BY date, id`"),
  M('a blank start_time is kept', "start_time: typeof x.start_time === 'string' && x.start_time !== '' ? x.start_time : null, created_at", "start_time: typeof x.start_time === 'string' ? x.start_time : null, created_at"),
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
