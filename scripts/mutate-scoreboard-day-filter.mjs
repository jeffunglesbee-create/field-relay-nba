#!/usr/bin/env node
// Mutation harness for scripts/check-scoreboard-day-filter.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy of src/index.js (in a temp directory; the tracked file is never
// written) run through the check with --source, and must turn it red. The harness distrusts itself first: every anchor must occur exactly once in the source, every mutant must
// differ from the source, and the unmodified copy and a comment-only copy must pass with at least MIN_ASSERTIONS assertions.
//
// EQUIVALENT (not mutated, with the reason): the `label` default of the helper (every call site passes a label, so the default is never read); the `list.length - kept.length`
// arithmetic in the warning (the warning check pins "2 of 3", which depends on it, but not the wording around it).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 19;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-scoreboard-day-filter.mjs');
const src = fs.readFileSync(path.join(root, 'src/index.js'), 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const KEEP = 'if (d !== null && d !== day) continue;';
const W1 = 'const events = eventsOnFieldDay(d?.events, dateKey, label);';
const modSrc = fs.readFileSync(path.join(root, 'src/archive-finalize.js'), 'utf8');   // the yesterday sweep lives here since 2026-12-21
const W2 = 'for (const ev of deps.eventsOnFieldDay(events, day, label)) {';
const W2K = 'finalsOf(d && d.events, sport, label, day, deps)';
const W3 = 'for (const ev of eventsOnFieldDay(d?.events, dateKey, label)) {';
const MUTANTS = [
  M('the filter keeps every event', KEEP, 'if (false) continue;'),
  M('the filter keeps the other days and drops the requested one', KEEP, 'if (d !== null && d === day) continue;'),
  M('an event whose start cannot be read is dropped', KEEP, 'if (d !== day) continue;'),
  M('the day is the UTC day of the event start', 'const d = fieldDayOfInstant(ev?.competitions?.[0]?.date || ev?.date);', "const d = typeof ev?.date === 'string' ? ev.date.slice(0, 10) : null;"),
  M('the event start is checked before the competition start', 'ev?.competitions?.[0]?.date || ev?.date', 'ev?.date || ev?.competitions?.[0]?.date'),
  M('a drop is silent', 'console.warn(`[SCOREBOARD-DAY]', 'void (`[SCOREBOARD-DAY]'),
  M('a clean answer logs a warning', 'if (kept.length !== list.length) {', 'if (true) {'),
  M('the slate walk iterates the raw answer', W1, 'const events = d?.events;'),
  { name: 'the yesterday sweep iterates the raw answer', module: true, anchor: W2, replacement: 'for (const ev of events) {' },
  M('the per-game brief enqueue iterates the raw answer', W3, 'for (const ev of (d?.events)) {'),
  { name: "the yesterday sweep filters on today's key, not yesterday's", module: true, anchor: W2K, replacement: 'finalsOf(d && d.events, sport, label, yesterdayKeyOf(now + 86400000), deps)' },
  M('a fourth walker over LEAGUES is added without the filter', 'function adaptESPNWCSoccer(', 'const _w4 = () => { for (const {sport, league, label, individual} of LEAGUES) {} };\nfunction adaptESPNWCSoccer('),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-day-filter-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const MUT = path.join(TMP, 'index.mutant.js');
const MODMUT = path.join(TMP, 'archive-finalize.mutant.js');
function runWith(text, modText) {
  fs.writeFileSync(MUT, text);
  if (modText !== undefined) fs.writeFileSync(MODMUT, modText);
  const r = spawnSync(process.execPath, [CHECK, '--source', MUT, ...(modText !== undefined ? ['--module', MODMUT] : []), '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
const clean = runWith(src);
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
const comment = runWith(`${src}\n// harmless\n`);
if (comment.status !== 0) { bad++; problems.push('CONTROL a comment-only change turned the check red'); }
let caught = 0;
for (const mu of MUTANTS) {
  const base = mu.module ? modSrc : src;
  const count = base.split(mu.anchor).length - 1;
  if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times, not once`); process.exit(2); }
  const at = base.indexOf(mu.anchor);
  const mutated = base.slice(0, at) + mu.replacement + base.slice(at + mu.anchor.length);
  if (mutated === base) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = mu.module ? runWith(src, mutated) : runWith(mutated);
  const failed = (/^FAIL\s+(.*)$/m.exec(r.out) || [])[1] || '';
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 110)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${clean.status === 0 && comment.status === 0 ? 'ok' : 'FAILED'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
