#!/usr/bin/env node
// Mutation harness for scripts/check-briefs-upsert-restamps-scoring-version.mjs (CLAUDE.md Rule 90).
// Each mutant is a broken copy of ONE tracked file (src/index.js), written to a temp directory -- the tracked file is
// never written -- and run through the check with --source; it must turn the check red. The harness distrusts itself
// first: every anchor must occur exactly once, every mutant must differ from the source, and the unmodified copy and a
// comment-only copy must pass with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a
// failure of the harness, not a pass.
//
// EQUIVALENT (not mutated, with the reason):
//   - `scoring_version = MAX(briefs.scoring_version, excluded.scoring_version)`: with a rewrite era above the first
//     (the check uses 6 then 99) it stamps the same value as the correct clause. It differs only when a rewrite would
//     carry an OLDER era, which CURRENT_SCORING_ERA, a constant that only grows, cannot produce.
//   - the briefs_set_updated_at trigger's NAME: the check finds the DDL by the name's prefix, so renaming it changes
//     nothing the check can see; its WHEN clause is mutated instead.
//   - the ordering of the SET assignments, and the wording of any comment.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 33;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-briefs-upsert-restamps-scoring-version.mjs');
const REL = 'src/index.js';
const text = fs.readFileSync(path.join(root, REL), 'utf8');

// The three restamp lines, each with the line before it (and for two of them the line after), because the same
// `scoring_version = excluded.scoring_version` text occurs three times at three indents.
const SWEEP = 'word_count    = excluded.word_count,\n           scoring_version = excluded.scoring_version';
const REPAIR = 'context_hash = excluded.context_hash,\n                               scoring_version = excluded.scoring_version,\n                               source';
const CONSUMER = 'context_hash = excluded.context_hash,\n                     scoring_version = excluded.scoring_version,\n                     source';
const SWEEP_UPSERT = `ON CONFLICT(id) DO UPDATE SET
           brief_text    = excluded.brief_text,
           quality_score = excluded.quality_score,
           context_hash  = excluded.context_hash,
           ${SWEEP}`;
const CONSUMER_INSERT = 'word_count, source, scoring_version)\n                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const A = (name, append) => ({ name, anchor: null, append }); // a statement added at the end of the file
const MUTANTS = [
  // the defect itself, at each site
  M('kv_sweep: the restamp is removed', SWEEP, 'word_count    = excluded.word_count'),
  M('kv_repair: the restamp is removed', REPAIR, 'context_hash = excluded.context_hash,\n                               source'),
  M('consumer: the restamp is removed', CONSUMER, 'context_hash = excluded.context_hash,\n                     source'),
  // a restamp that does not restamp
  M('kv_sweep: keeps the old stamp', SWEEP, 'word_count    = excluded.word_count,\n           scoring_version = briefs.scoring_version'),
  M('kv_repair: stamps only a NULL', REPAIR, 'context_hash = excluded.context_hash,\n                               scoring_version = COALESCE(briefs.scoring_version, excluded.scoring_version),\n                               source'),
  M('consumer: a hard-coded era', CONSUMER, 'context_hash = excluded.context_hash,\n                     scoring_version = 7,\n                     source'),
  M('kv_repair: stamps unless one is already set', REPAIR, 'context_hash = excluded.context_hash,\n                               scoring_version = CASE WHEN briefs.scoring_version IS NULL THEN excluded.scoring_version ELSE briefs.scoring_version END,\n                               source'),
  M('kv_sweep: the stamp is written into the score column', SWEEP, 'word_count    = excluded.word_count,\n           quality_score = excluded.scoring_version'),
  // the statement stops being a stamping upsert
  M('kv_sweep: the upsert becomes DO NOTHING', SWEEP_UPSERT, 'ON CONFLICT(id) DO NOTHING'),
  M('consumer: the stamp is dropped from the insert list', CONSUMER_INSERT, 'word_count, source)\n                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'),
  // a new writer, and a statement the check cannot run as written
  A('a fourth stamping upsert that never restamps', '\nconst _newWriter = `INSERT INTO briefs (id, date, brief_type, brief_text, quality_score, scoring_version) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET quality_score = excluded.quality_score`;\n'),
  A('a briefs INSERT that interpolates', '\nconst _interp = `INSERT INTO briefs (id) VALUES (${someId})`;\n'),
  // the DDL the premise rests on
  M('the updated_at trigger no longer fires', 'WHEN NEW.brief_text IS NOT OLD.brief_text', 'WHEN 0'),
  M('the scoring_version column is not created', 'ALTER TABLE briefs ADD COLUMN scoring_version INTEGER DEFAULT NULL', 'ALTER TABLE briefs ADD COLUMN scoring_ver INTEGER DEFAULT NULL'),
];
let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-briefs-restamp-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
function runWith(body) {
  const f = path.join(TMP, 'index.mutant.js');
  fs.writeFileSync(f, body);
  const r = spawnSync(process.execPath, ['--no-warnings', CHECK, '--source', f, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}

const clean = runWith(text);
const cm = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || cm === null || Number(cm[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
const comment = runWith(`${text}\n// harmless\n`);
if (comment.status !== 0) { bad++; problems.push('CONTROL a comment-only change turned the check red'); }

let caught = 0;
for (const mu of MUTANTS) {
  let mutated;
  if (mu.anchor === null && typeof mu.append !== 'string') { console.error(`mutant "${mu.name}" has neither an anchor nor an append`); process.exit(2); }
  if (mu.anchor === null) {
    mutated = text + mu.append;
  } else {
    const count = text.split(mu.anchor).length - 1;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${REL}, not once`); process.exit(2); }
    const at = text.indexOf(mu.anchor);
    mutated = text.slice(0, at) + mu.replacement + text.slice(at + mu.anchor.length);
  }
  if (mutated === text) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = runWith(mutated);
  const failed = (/^FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 110)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
