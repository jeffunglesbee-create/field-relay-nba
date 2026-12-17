#!/usr/bin/env node
// Mutation harness for scripts/check-briefs-upsert-restamps-scoring-version.mjs (CLAUDE.md Rule 90). Covers the three
// A0c upserts and, from ask A0d, every other writer of briefs.quality_score: the slate cron and /archive/brief upserts,
// the four backfill inserts, kv_capture, the three score UPDATEs, and the writers that must NOT stamp.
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

const MIN_ASSERTIONS = 85;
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

const L = (...lines) => lines.join('\n');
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
  A('a sixth stamping upsert that never restamps', '\nconst _newWriter = `INSERT INTO briefs (id, date, brief_type, brief_text, quality_score, scoring_version) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET quality_score = excluded.quality_score`;\n'),
  A('a briefs INSERT that interpolates', '\nconst _interp = `INSERT INTO briefs (id) VALUES (${someId})`;\n'),
  // the DDL the premise rests on
  M('the updated_at trigger no longer fires', 'WHEN NEW.brief_text IS NOT OLD.brief_text', 'WHEN 0'),
  M('the scoring_version column is not created', 'ALTER TABLE briefs ADD COLUMN scoring_version INTEGER DEFAULT NULL', 'ALTER TABLE briefs ADD COLUMN scoring_ver INTEGER DEFAULT NULL'),

  // ---- ask A0d: every other writer of briefs.quality_score ----
  // the slate cron upsert
  M('slate cron: the restamp is removed', L('           word_count = excluded.word_count,', '           scoring_version = excluded.scoring_version`'), '           word_count = excluded.word_count`'),
  M('slate cron: the stamp column is dropped from the insert list',
    L('           (id, date, brief_type, sport, brief_text, model, quality_score, context_hash, word_count, source, scoring_version)', "         VALUES (?, ?, 'slate', NULL, ?, ?, ?, ?, ?, 'cron', ?)"),
    L('           (id, date, brief_type, sport, brief_text, model, quality_score, context_hash, word_count, source)', "         VALUES (?, ?, 'slate', NULL, ?, ?, ?, ?, ?, 'cron')")),
  M('slate cron: a hard-coded era in the bind', L('        contextHash,', '        prose.split(/\\s+/).length,', '        CURRENT_SCORING_ERA'), L('        contextHash,', '        prose.split(/\\s+/).length,', '        7')),
  // the /archive/brief upsert, whose score may be absent or the caller's
  M('archive: the restamp is removed', L('                       scoring_version = CASE WHEN excluded.quality_score IS NOT NULL THEN excluded.scoring_version ELSE briefs.scoring_version END,', '                       source = excluded.source`'), '                       source = excluded.source`'),
  M('archive: the restamp is unconditional (a failed score wipes the old stamp)', 'CASE WHEN excluded.quality_score IS NOT NULL THEN excluded.scoring_version ELSE briefs.scoring_version END', 'excluded.scoring_version'),
  M('archive: the restamp keeps an existing stamp', 'CASE WHEN excluded.quality_score IS NOT NULL THEN excluded.scoring_version ELSE briefs.scoring_version END', 'COALESCE(briefs.scoring_version, excluded.scoring_version)'),
  M('archive: the stamp is bound for a caller-supplied score too', '_scoredByRelay ? CURRENT_SCORING_ERA : null', 'CURRENT_SCORING_ERA'),
  M('archive: a hard-coded era in the bind', '_scoredByRelay ? CURRENT_SCORING_ERA : null', '_scoredByRelay ? 7 : null'),
  M('archive: the guard is never set from the scorer', L('                        finalScore = qResult?.score ?? null;', '                        _scoredByRelay = finalScore !== null;'), '                        finalScore = qResult?.score ?? null;'),
  M('archive: the guard is set true even when the scorer returned nothing', '_scoredByRelay = finalScore !== null;', '_scoredByRelay = true;'),
  M('archive: a caller-supplied score is marked as relay-scored', 'let _scoredByRelay = false;', "let _scoredByRelay = typeof quality_score === 'number';"),
  // the three score UPDATEs
  M('score-fill UPDATE: the stamp is removed', L('`UPDATE briefs SET quality_score = ?, scoring_version = ? WHERE id = ?`)', '                    .bind(_sfScore, CURRENT_SCORING_ERA, _sfRow.id).run();'), L('`UPDATE briefs SET quality_score = ? WHERE id = ?`)', '                    .bind(_sfScore, _sfRow.id).run();')),
  M('score-fill UPDATE: a hard-coded era in the bind', '.bind(_sfScore, CURRENT_SCORING_ERA, _sfRow.id)', '.bind(_sfScore, 7, _sfRow.id)'),
  M('/backfill/brief-scores UPDATE: the stamp is removed', L('                            `UPDATE briefs SET quality_score = ?, scoring_version = ? WHERE id = ?`', '                        ).bind(score, CURRENT_SCORING_ERA, row.id).run();', '                        scored.push('), L('                            `UPDATE briefs SET quality_score = ? WHERE id = ?`', '                        ).bind(score, row.id).run();', '                        scored.push(')),
  M('backfill-score UPDATE: the stamp is removed', L('                            `UPDATE briefs SET quality_score = ?, scoring_version = ? WHERE id = ?`', '                        ).bind(score, CURRENT_SCORING_ERA, row.id).run();', '                        bfResults.push('), L('                            `UPDATE briefs SET quality_score = ? WHERE id = ?`', '                        ).bind(score, row.id).run();', '                        bfResults.push(')),
  M('backfill-score UPDATE: a hard-coded era in the bind', L('                        ).bind(score, CURRENT_SCORING_ERA, row.id).run();', '                        bfResults.push('), L('                        ).bind(score, 3, row.id).run();', '                        bfResults.push(')),
  // the four backfill inserts and kv_capture: a first insert that scores and never stamped
  M('series_preview backfill: the stamp is dropped',
    L('         (id, date, brief_type, sport, game_id, brief_text, model, quality_score, word_count, source, scoring_version)', "       VALUES (?, ?, 'series_preview', ?, ?, ?, 'gemini-3.1-flash-lite', ?, ?, 'backfill', ?)"),
    L('         (id, date, brief_type, sport, game_id, brief_text, model, quality_score, word_count, source)', "       VALUES (?, ?, 'series_preview', ?, ?, ?, 'gemini-3.1-flash-lite', ?, ?, 'backfill')")),
  M('game_brief backfill (the dated one): the stamp is dropped',
    L('         (id, date, brief_type, sport, game_id, brief_text, model, quality_score, word_count, source, scoring_version)', "       VALUES (?, ?, 'game_brief', ?, ?, ?, 'gemini-3.1-flash-lite', ?, ?, 'backfill', ?)"),
    L('         (id, date, brief_type, sport, game_id, brief_text, model, quality_score, word_count, source)', "       VALUES (?, ?, 'game_brief', ?, ?, ?, 'gemini-3.1-flash-lite', ?, ?, 'backfill')")),
  M('slate backfill: the stamp is dropped',
    L('       (id, date, brief_type, sport, brief_text, model, quality_score, word_count, source, scoring_version)', "     VALUES (?, ?, 'slate', NULL, ?, 'gemini-3.1-flash-lite', ?, ?, 'backfill', ?)"),
    L('       (id, date, brief_type, sport, brief_text, model, quality_score, word_count, source)', "     VALUES (?, ?, 'slate', NULL, ?, 'gemini-3.1-flash-lite', ?, ?, 'backfill')")),
  M('game_brief backfill (the route): the stamp is dropped',
    L('                               (id, date, brief_type, sport, game_id, brief_text, model, quality_score, word_count, source, scoring_version)', "                             VALUES (?, ?, 'game_brief', ?, ?, ?, 'gemini-3.1-flash-lite', ?, ?, 'backfill', ?)"),
    L('                               (id, date, brief_type, sport, game_id, brief_text, model, quality_score, word_count, source)', "                             VALUES (?, ?, 'game_brief', ?, ?, ?, 'gemini-3.1-flash-lite', ?, ?, 'backfill')")),
  M('kv_capture: the stamp is dropped',
    L('                                   (id, date, brief_type, sport, game_id, brief_text, quality_score, source, word_count, scoring_version)', "                                 VALUES (?, ?, ?, ?, ?, ?, ?, 'kv_capture', ?, ?)"),
    L('                                   (id, date, brief_type, sport, game_id, brief_text, quality_score, source, word_count)', "                                 VALUES (?, ?, ?, ?, ?, ?, ?, 'kv_capture', ?)")),
  // the writers that must NOT stamp, and must not carry a hard-coded score
  M('slate repair (a NULL score): a stamp is added to a row that has no score',
    L('                            quality_score, word_count, source)', "                         VALUES (?, ?, 'slate', NULL, ?, NULL, NULL, ?, 'kv_repair')`"),
    L('                            quality_score, word_count, source, scoring_version)', "                         VALUES (?, ?, 'slate', NULL, ?, NULL, NULL, ?, 'kv_repair', ?)`")),
  M('debrief: a hard-coded score of 150 where the literal 0 was', "'debrief', ?, ?, ?, 0, ?, 'debrief_backfill')", "'debrief', ?, ?, ?, 150, ?, 'debrief_backfill')"),
  M('pre_game (batch): the NULL score becomes a bound score with no stamp', L("                 VALUES (?, ?, 'pre_game', ?, ?, ?, ?, NULL, ?, 'cron')", '                 ON CONFLICT(id) DO NOTHING`', '              ).bind(`pre_game_${g.rowId}`'), L("                 VALUES (?, ?, 'pre_game', ?, ?, ?, ?, ?, ?, 'cron')", '                 ON CONFLICT(id) DO NOTHING`', '              ).bind(`pre_game_${g.rowId}`')),
  A('a no-score INSERT that stamps', '\nconst _x = `INSERT INTO briefs (id, date, brief_type, brief_text, quality_score, scoring_version) VALUES (?, ?, ?, ?, NULL, ?)`;\n'),
  A('a new score INSERT that never stamps', '\nconst _y = `INSERT INTO briefs (id, date, brief_type, brief_text, quality_score) VALUES (?, ?, ?, ?, ?)`;\n'),
  A('a new UPDATE that sets quality_score and never stamps', '\nconst _z = `UPDATE briefs SET quality_score = ? WHERE id = ?`;\n'),
  A('an UPDATE briefs that is not a template literal', '\ndb.exec("UPDATE briefs SET quality_score = 1");\n'),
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
