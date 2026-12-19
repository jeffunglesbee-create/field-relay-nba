#!/usr/bin/env node
// Mutation harness for scripts/plan-cross-date-stubs.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test,
// and must turn it red. Unique anchors, parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 47;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'plan-cross-date-stubs.mjs');
const MUT = path.join(dir, '.mutant-plan-cross-date-stubs.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M('an empty string is a value', "['', 'null', '[]', '{}'].includes(v.trim())", "['null', '[]', '{}'].includes(v.trim())"),
  M('empty JSON is a value', "['', 'null', '[]', '{}'].includes(v.trim())", "['', 'null'].includes(v.trim())"),
  M('zero is not a value', '  return true;\n}\n\nconst keyOf', '  return Boolean(v);\n}\n\nconst keyOf'),
  M('a cross-date-adjacent stub is not a candidate', "r.class === 'cross-date-utc' || r.class === 'cross-date-adjacent') && r.twins.length === 1", "r.class === 'cross-date-utc') && r.twins.length === 1"),
  M('a stub with two twins is planned', '&& r.twins.length === 1);', '&& r.twins.length >= 1);'),
  M('any one-day-after gap counts as the UTC match', "if (gap === 1 && t.utc_day === c.date) return 'after-utc';", "if (gap === 1) return 'after-utc';"),
  M('a gap of two days or more before counts as before', 'if (gap === -1) return', 'if (gap <= -1) return'),
  M('an untestable twin is treated as testable', "if (gap === 1 && t.utc_day === null) return 'after-untestable';", ''),
  M('a postseason stub is not held', "if (c.table === 'postseason_games') return hold(", 'if (false) return hold('),
  M('an untestable stub is not held', "if (relation === 'after-untestable') return hold(", 'if (false) return hold('),
  M('a stub of no relation is not held', "if (relation === 'other') return hold(", 'if (false) return hold('),
  M('a missing pair row is assumed empty', 'if (stub === undefined || twin === undefined) return hold(', 'if (false) return hold('),
  M('a HUMAN verdict is not held', "if (decided.verdict === 'HUMAN') return hold(", 'if (false) return hold('),
  M('the stub may be the keeper', 'if (decided.keeper !== t.id) return hold(', 'if (false) return hold('),
  M('references never block', 'BLOCKING_REFS.filter((tb) => n[tb] > 0)', 'BLOCKING_REFS.filter((tb) => n[tb] > 99)'),
  M('odds_history does not block', "export const BLOCKING_REFS = ['briefs', 'odds_history', 'game_thread_notes'];", "export const BLOCKING_REFS = ['briefs', 'game_thread_notes'];"),
  M('change_log blocks', "export const BLOCKING_REFS = ['briefs', 'odds_history', 'game_thread_notes'];", "export const BLOCKING_REFS = ['briefs', 'odds_history', 'game_thread_notes', 'change_log'];"),
  M('game_thread_notes is not read', "export const REF_TABLES = ['briefs', 'odds_history', 'game_thread_notes', 'change_log'];", "export const REF_TABLES = ['briefs', 'odds_history', 'change_log'];"),
  M('columns outside the keeper table are not filled', 'const fill = [...new Set([...merge, ...extra])].sort();', 'const fill = [...new Set([...merge])].sort();'),
  M('the keeper table\'s loss fields are not filled', 'const fill = [...new Set([...merge, ...extra])].sort();', 'const fill = [...new Set([...extra])].sort();'),
  M('any stub value counts as a loss', '!skip.has(k) && has(stub[k]) && !has(twin[k])', '!skip.has(k) && has(stub[k])'),
  M('the opening-odds field maps to the closing column', "has_opening_odds: 'opening_odds',", "has_opening_odds: 'closing_odds',"),
  M('the planner may send any statement', "if (!/^SELECT /.test(q.sql)) throw new Error('this planner sends SELECT statements only');", ''),
  M('the chunk size is over the bind cap', 'export const CHUNK = 40;', 'export const CHUNK = 400;'),
  M('the secret is not sent', "'X-FIELD-Relay': secret }", "'X-FIELD-Relay': '' }"),
  M('a refused answer is read as rows', "if (r.status !== 200 || body.success === false || body.ok === false || !Array.isArray(body.results)) throw new Error(`d1 HTTP ${r.status}`);", ''),
  M('a malformed reference count is accepted', "if (typeof r.game_id !== 'string' || !Number.isInteger(r.n)) throw new Error(`${tb} reference read was not well-formed`);", ''),
  M('only the regular table is read back', 'for (const table of TABLES) {\n    const ids = [...want.values()]', 'for (const table of TABLES.slice(0, 1)) {\n    const ids = [...want.values()]'),
  M('the twin-claim count is wrong', "(stubsPerTwin.get(k) ?? 0) + 1", "(stubsPerTwin.get(k) ?? 0) + 2"),
  M('the reason summary does not mask numbers', ".replace(/\\d+/g, 'N')", ".replace(/\\d+/g, '')"),
  M('the cross-date total counts every census row', "census_cross_date_total: censusRows.filter((r) => r.class === 'cross-date-utc' || r.class === 'cross-date-adjacent').length,", 'census_cross_date_total: censusRows.length,'),
  M('the before-evidence is lost', "relation === 'before' ? 'same two clubs, dated one day before the twin' : 'none'", "relation === 'before' ? 'none' : 'none'"),
  M('the stub\'s reference count is read from the wrong id', "refs[tb].get(c.id) ?? 0", "refs[tb].get(t.id) ?? 0"),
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
    // a mutant that only crashes (no assertion line) is reported, so a caught-by-crash is visible
    const byAssertion = /^FAIL /m.test(r.out ?? '');
    if (r.status !== 0) { caught++; console.log(`CAUGHT   ${mu.name}${byAssertion ? '' : '   (by a crash, not an assertion)'}`); } else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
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
