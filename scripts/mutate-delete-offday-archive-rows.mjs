#!/usr/bin/env node
// Mutation harness for scripts/delete-offday-archive-rows.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test,
// and must turn it red. Unique anchors, parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. This script deletes rows: every refusal it makes is a
// claim the self-test must be able to fail.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 55;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'delete-offday-archive-rows.mjs');
const MUT = path.join(dir, '.mutant-delete-offday-archive-rows.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M('the expected count is 51', "export const EXPECT = 50;", "export const EXPECT = 51;"),
  M('the date is another day', "export const DATE = '2026-12-13';", "export const DATE = '2026-12-14';"),
  M('the sport is another sport', "export const SPORT = 'CFB';", "export const SPORT = 'NFL';"),
  M('the select drops the Eastern-day clause', " AND date != date(start_time,'-5 hours') ORDER BY id`", " ORDER BY id`"),
  M('the select uses the UTC day', "date != date(start_time,'-5 hours') ORDER BY id`", "date != date(start_time) ORDER BY id`"),
  M('the select keeps rows with no start_time', "AND start_time IS NOT NULL AND start_time != '' AND date != date(start_time,'-5 hours') ORDER BY id`", "AND date != date(start_time,'-5 hours') ORDER BY id`"),
  M('the delete drops the off-day predicate', " AND date = ? AND date != date(start_time,'-5 hours')`,", " AND date = ?`,"),
  M('the delete drops the sport and date', "params: [...ids, SPORT, DATE],", "params: [...ids],"),
  M('the delete is built for any number of ids', "if (!Array.isArray(ids) || ids.length !== EXPECT) throw new Error(`refusing to build a DELETE for ${Array.isArray(ids) ? ids.length : 'no'} ids; ${EXPECT} expected`);", ''),
  M('the referencing table is not checked', "if (!REFERENCING.includes(table)) throw new Error(`not a referencing table: ${table}`);", ''),
  M('the count is not checked', "if (rows.length !== EXPECT) p.push(`${rows.length} rows match, ${EXPECT} expected`);", ''),
  M('distinct ids are not checked', "if (new Set(ids).size !== ids.length) p.push('the ids are not distinct');", ''),
  M('the id prefix is not checked', "if (typeof r.id !== 'string' || !r.id.startsWith(ID_PREFIX)) p.push(", "if (false) p.push("),
  M('the sport is not checked', "if (r.sport !== SPORT) p.push(", "if (false) p.push("),
  M('the date is not checked', "if (r.date !== DATE) p.push(", "if (false) p.push("),
  M('the phase is not checked', "if (r.phase !== PHASE) p.push(", "if (false) p.push("),
  M('a home score is allowed', "if (r.home_score !== null || r.away_score !== null || r.finalized_at !== null) {\n      const twin", "if (r.away_score !== null || r.finalized_at !== null) {\n      const twin"),
  M('an away score is allowed', "if (r.home_score !== null || r.away_score !== null || r.finalized_at !== null) {\n      const twin", "if (r.home_score !== null || r.finalized_at !== null) {\n      const twin"),
  M('a finalised row is allowed', "if (r.home_score !== null || r.away_score !== null || r.finalized_at !== null) {\n      const twin", "if (r.home_score !== null || r.away_score !== null) {\n      const twin"),
  M('a scored row needs no twin', "if (twin === undefined) p.push(", "if (false) p.push("),
  M('a twin may carry another final', "t.home_score === r.home_score && t.away_score === r.away_score", "true"),
  M('a twin may be unfinalised', "&& t.finalized_at !== null && t.finalized_at !== undefined);", ");"),
  M('a twin may sit on the wrong date', "t.date !== DATE && t.date === easternDay(t.start_time)", "true"),
  M('a twin may be of another event', "t.espn_event_id === r.espn_event_id && t.id !== r.id", "t.id !== r.id"),
  M('a row may be its own twin', "t.id !== r.id && t.sport === SPORT", "t.sport === SPORT"),
  M('a twin may be of another sport', "t.sport === SPORT && t.date !== DATE", "t.date !== DATE"),
  M('the Eastern day is the UTC day', "{ timeZone: 'America/New_York' });\n}\n\n/** Rows of the same ESPN events", "{ timeZone: 'UTC' });\n}\n\n/** Rows of the same ESPN events"),
  M('twins are never read', "const twins = scored.length === 0 ? [] : await readTwins(", "const twins = true ? [] : await readTwins("),
  M('the twin read does not exclude the rows themselves', " AND id NOT IN (${ids.map(() => '?').join(',')})`, params: [...events, ...ids] };", "`, params: [...events] };"),
  M('the twin read is built for no events', "if (!Array.isArray(events) || events.length === 0) throw new Error('no events to look for twins of');", ''),
  M('created_at is not checked', "if (typeof r.created_at !== 'string' || !r.created_at.startsWith(DATE)) p.push(", "if (false) p.push("),
  M('the problems are not a refusal', "if (problems.length > 0) {", "if (problems.length > 1000) {"),
  M('a re-run on 0 rows is not handled', "if (mode === 'apply' && rows.length === 0) {", "if (false) {"),
  M('plan mode goes on to delete', "if (mode === 'plan') {", "if (mode === 'plan' && false) {"),
  M('the backup is not written', "if (backupPath !== undefined) fs.writeFileSync(", "if (false) fs.writeFileSync("),
  M('a DELETE that changed the wrong number passes', "if (changes !== EXPECT) {", "if (false) {"),
  M('the read-back is not checked', "if (left.length !== 0) {", "if (false) {"),
  M('a mode that is neither is accepted', "if (mode !== 'plan' && mode !== 'apply') throw new Error(", "if (false) throw new Error("),
  M('a refused secret is an empty answer', "if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}: ${JSON.stringify(body).slice(0, 300)}`);", ''),
  M('the secret is not sent', "'X-FIELD-Relay': secret }", "'X-FIELD-Relay': '' }"),
  M('a count that is not one integer is accepted', "|| !Number.isInteger(b.results[0].n)) throw new Error(`${what}: not exactly one integer count`);", ") throw new Error(`${what}: not exactly one integer count`);"),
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
