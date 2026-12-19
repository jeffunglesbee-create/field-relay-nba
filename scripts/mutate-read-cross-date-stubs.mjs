#!/usr/bin/env node
// Mutation harness for scripts/read-cross-date-stubs.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test,
// and must turn it red. Unique anchors, parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 49;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'read-cross-date-stubs.mjs');
const MUT = path.join(dir, '.mutant-read-cross-date-stubs.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M('the sport pattern accepts anything', 'export const SPORT = /^[A-Za-z0-9 .-]{1,40}$/;', 'export const SPORT = /^.{1,40}$/s;'),
  M('the sport pattern has no length limit', '.-]{1,40}$/;', '.-]{1,}$/;'),
  M('the date pattern is not anchored at the end', 'export const DAY = /^\\d{4}-\\d{2}-\\d{2}$/;', 'export const DAY = /^\\d{4}-\\d{2}-\\d{2}/;'),
  M('the sport is not checked', "if (!SPORT.test(sport)) throw new Error(`not a sport label: ${JSON.stringify(sport)}`);", ''),
  M('any table is allowed', "if (!TABLES.includes(table)) throw new Error(`not a game table: ${table}`);", ''),
  M('stubs read the rows that have an id', 'stubs: (table) => one(table, NO_ID),', 'stubs: (table) => one(table, HAS_ID),'),
  M('twins read the rows that have no id', 'twins: (table) => one(table, HAS_ID),', 'twins: (table) => one(table, NO_ID),'),
  M('an empty-string id is not a missing id', "const NO_ID = \"(espn_event_id IS NULL OR espn_event_id = '')\";", 'const NO_ID = "(espn_event_id IS NULL)";'),
  M('a missing results array is an empty answer', "if (body === null || typeof body !== 'object' || !Array.isArray(body.results)) return null;\n  return body.results;", "if (body === null || typeof body !== 'object') return null;\n  return Array.isArray(body.results) ? body.results : [];"),
  M('a row with no id is accepted', "typeof x.id !== 'string' || ", ''),
  M('a row with no away club is accepted', " || typeof x.away !== 'string') return null;", ') return null;'),
  M('an empty start_time is a start_time', "typeof x.start_time === 'string' && x.start_time !== '' ? x.start_time : null", "typeof x.start_time === 'string' ? x.start_time : null"),
  M('the pair key is ordered', '[h, a].sort().join', '[h, a].join'),
  M('a placeholder is a club', "&& !PLACEHOLDER.test(n) ?", '&& true ?'),
  M('one resolvable club is enough to pair', 'return h && a ? [h, a]', 'return h || a ? [h, a]'),
  M('the same-day test compares the UTC day', 'cands.filter((t) => t.date === stub.date);', 'cands.filter((t) => utcDayOf(t) === stub.date);'),
  M('the UTC test also takes the stub\'s own date', 't.date !== stub.date && utcDayOf(t) === stub.date', 'utcDayOf(t) === stub.date'),
  M('the UTC test reads the Eastern date', 't.date !== stub.date && utcDayOf(t) === stub.date', 't.date !== stub.date && t.date === stub.date'),
  M('a same-day twin hides a UTC-day twin', 'if (sameDay.length > 0 && utc.length === 0) return', 'if (sameDay.length > 0) return'),
  M('one UTC twin is not required', 'if (utc.length === 1) return', 'if (utc.length >= 1) return'),
  M('an ambiguous stub is dropped', "  if (utc.length > 1) return { class: 'cross-date-utc-ambiguous', twins: utc.map(brief) };\n", ''),
  M('the adjacent window is two days', 'Math.abs(days(t.date, stub.date)) <= 1', 'Math.abs(days(t.date, stub.date)) <= 2'),
  M('the adjacent window ignores direction', 'Math.abs(days(t.date, stub.date)) <= 1', 'days(t.date, stub.date) <= 1'),
  M('the per-table counts are not kept', 'byTable[r.table][r.class]++;', ''),
  M('the twin denominator counts rows with no start_time', 'twins_with_start_time: twins.filter((t) => utcDayOf(t) !== null).length', 'twins_with_start_time: twins.length'),
  M('unpairable twins are not counted', 'twins_with_unpairable_clubs: twins.filter((t) => pairKey(t) === null).length', 'twins_with_unpairable_clubs: 0'),
  M('the swap flag is never set', 'swapped: resolveTeamKey(t.home) !== resolveTeamKey(stub.home)', 'swapped: false'),
  M('counterexamples are not reported', "if (byClass['cross-date-adjacent'] > 0) return { word: 'COUNTEREXAMPLES'", "if (byClass['cross-date-adjacent'] > 9999) return { word: 'COUNTEREXAMPLES'"),
  M('none found reads as the pattern holding', "=== 0) return { word: 'NONE'", "=== -1) return { word: 'NONE'"),
  M('an ambiguous cross-date stub is not counted', "byClass['cross-date-utc'] + byClass['cross-date-utc-ambiguous'] === 0", "byClass['cross-date-utc'] === 0"),
  M('only the first table is read', 'for (const table of TABLES) {\n    const a = rowsOf', 'for (const table of TABLES.slice(0, 1)) {\n    const a = rowsOf'),
  M('the secret is not sent', "'X-FIELD-Relay': secret }", "'X-FIELD-Relay': '' }"),
  M('a refused secret is an empty answer', "if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}`);", ''),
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
