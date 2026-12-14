#!/usr/bin/env node
// Mutation harness for scripts/read-offday-archive-rows.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test,
// and must turn it red. Unique anchors, parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 44;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'read-offday-archive-rows.mjs');
const MUT = path.join(dir, '.mutant-read-offday-archive-rows.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M('the sport pattern allows a quote', "export const SPORT = /^[A-Za-z0-9 .-]{1,40}$/;", "export const SPORT = /^[A-Za-z0-9 .'-;]{1,40}$/;"),
  M('the sport pattern has no length limit', '.-]{1,40}$/;', '.-]{1,}$/;'),
  M('the date pattern is not anchored at the end', "export const DAY = /^\\d{4}-\\d{2}-\\d{2}$/;", "export const DAY = /^\\d{4}-\\d{2}-\\d{2}/;"),
  M('the sport is not checked', "if (!SPORT.test(sport)) throw new Error(`not a sport label: ${JSON.stringify(sport)}`);", ''),
  M('the date is not checked', "if (!DAY.test(date)) throw new Error(`not a date: ${JSON.stringify(date)}`);", ''),
  M('any table is allowed in the mismatch scan', "mismatches: (table) => {\n      if (!TABLES.includes(table)) throw new Error(`not a game table: ${table}`);", "mismatches: (table) => {"),
  M('any table is allowed in the row count', "examined: (table) => {\n      if (!TABLES.includes(table)) throw new Error(`not a game table: ${table}`);", "examined: (table) => {"),
  M('the off-day test compares with the UTC day', "const off = \"date != date(start_time,'-5 hours')\";", "const off = \"date != date(start_time)\";"),
  M('the off-day test uses the wrong offset', "const off = \"date != date(start_time,'-5 hours')\";", "const off = \"date != date(start_time,'-4 hours')\";"),
  M('rows with no start_time are counted as off', "const checkable = \"start_time IS NOT NULL AND start_time != ''\";", "const checkable = \"1 = 1\";"),
  M('the exempt labels are not excluded', "const exempt = `sport NOT IN (${EXEMPT.map(() => '?').join(',')})`;", "const exempt = '1 = 1';"),
  M('the off-day count is not bound to the date', "AND date = ? AND ${checkable} AND ${off}`, params: [sport, date] },", "AND ${checkable} AND ${off}`, params: [sport] },"),
  M('the scan starts a day early', "export const SCAN_FROM = '2026-11-02';", "export const SCAN_FROM = '2026-11-01';"),
  M('a missing results array is an empty answer', "if (body === null || typeof body !== 'object' || !Array.isArray(body.results)) return null;\n  return body.results;", "if (body === null || typeof body !== 'object' || !Array.isArray(body.results)) return [];\n  return body.results;"),
  M('a count of two rows is read as the first', "if (r === null || r.length !== 1 ||", "if (r === null || r.length < 1 ||"),
  M('a text count is accepted', "typeof r[0] !== 'object' || !Number.isInteger(r[0].n)) return null;\n  return r[0].n;", "typeof r[0] !== 'object') return null;\n  return r[0].n;"),
  M('off-day rows are not red', "if (offOnDate > 0) return { code: 1,", "if (offOnDate > 0) return { code: 0,"),
  M('zero rows is a pass', "if (rowsOnDate === 0) return { code: 0, word: 'INCONCLUSIVE',", "if (rowsOnDate === 0) return { code: 0, word: 'CONSISTENT',"),
  M('the date is matched by prefix', "perDate.find((r) => r.date === date);", "perDate.find((r) => r.date.startsWith(date));"),
  M('a refused secret is an empty answer', "if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);", ''),
  M('the secret is not sent', "'X-FIELD-Relay': secret }", "'X-FIELD-Relay': '' }"),
  M('the postseason table is not scanned', "for (const table of TABLES) {\n    const m = mismatchesOf", "for (const table of TABLES.slice(0, 1)) {\n    const m = mismatchesOf"),
  M('the denominator is not read', "const n = countOf(await d1(relay, secret, s.examined(table)));", "const n = 0;"),
];
let bad = 0;
const problems = [];
function runWith(text) {
  fs.writeFileSync(MUT, text);
  const parse = spawnSync(process.execPath, ['--check', MUT], { encoding: 'utf8' });
  if (parse.status !== 0) return { invalid: true, detail: (parse.stderr || '').split('\n').slice(0, 3).join(' | ') };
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
