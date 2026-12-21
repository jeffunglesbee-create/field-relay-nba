#!/usr/bin/env node
// Mutation harness for scripts/check-live-checks-feed.mjs (CLAUDE.md Rule 90). A check that has only ever passed has
// proven nothing: each mutant here is a broken copy of ONE of the two source files the check reads (src/live-refusal.js,
// src/index.js), written to a temp directory -- the tracked files are never written -- and run through the check with
// --src; it must turn the check red. The harness distrusts itself first: every anchor must occur exactly once in its
// file, every mutant must differ from the file, and the unmodified copy and a comment-only copy of each file must pass
// with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the harness,
// not a pass.
//
// SCOPE: readLiveCheckRecords|writeLiveCheckRecord|live_check_records
// SCOPE-EXCLUDES: scripts/check-live-checks-feed.mjs scripts/check-live-refusal-a1.mjs scripts/mutate-live-refusal-a1.mjs scripts/check-finish-table.mjs scripts/check-final-recap-record.mjs scripts/mutate-final-recap-record.mjs
// (The population is the files that define or call the table's functions. The omissions from FILES are the two checks
// that read them: the instruments. scripts/check-live-refusal-a1.mjs and its harness own the WRITER's behaviour and the
// consumer block; this harness owns the READ and the route. scripts/check-finish-table.mjs names the
// table in prose only (the source label of a stored sentence): it neither defines nor calls it. scripts/check-final-recap-record.mjs
// and its harness, added 2026-12-21, name `live_check_records` only to prove the final-recap record does NOT go to it: they call
// none of this table's functions.)
//
// NOT MUTATED, with the reason:
//   - the order of the keys inside by_sport and first_verdicts: the check compares them with sorted keys on purpose, so a
//     reorder is not a defect it can or should see.
//   - the wording of the covers text beyond the one clause the check asserts on (isFinal false), and of any comment.
//   - the 400 message text beyond the three outcome names.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 60;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-live-checks-feed.mjs');
const FILES = ['src/live-refusal.js', 'src/index.js'];
const NAMES = FILES.map(f => path.basename(f));
const source = Object.fromEntries(FILES.map(f => [path.basename(f), fs.readFileSync(path.join(root, f), 'utf8')]));

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const A = (file, name, append) => ({ file, name, anchor: null, append });
const LR = 'live-refusal.js', IX = 'index.js';
const MUTANTS = [
  // ---- the filters (live-refusal.js) ----
  M(LR, 'the date filter is ignored', "if (date) { clauses.push('date = ?'); binds.push(date); }", ''),
  M(LR, 'the sport filter is ignored', "if (sport) { clauses.push('sport = ?'); binds.push(sport); }", ''),
  M(LR, 'the outcome filter is ignored', "if (outcome) { clauses.push('outcome = ?'); binds.push(outcome); }", ''),
  M(LR, 'the sport filter matches by prefix', "clauses.push('sport = ?'); binds.push(sport);", "clauses.push('sport LIKE ?'); binds.push(sport + '%');"),
  M(LR, 'a bad date is accepted', 'if (date != null && !_dateOk(date)) return', 'if (false) return'),
  M(LR, 'a bad outcome is accepted', 'if (outcome != null && !LIVE_CHECK_OUTCOMES.includes(outcome)) return', 'if (false) return'),
  M(LR, 'retried-accepted is not an outcome a reader may ask for', "export const LIVE_CHECK_OUTCOMES = ['clean', 'retried-accepted', 'refused'];", "export const LIVE_CHECK_OUTCOMES = ['clean', 'refused'];"),
  // ---- paging ----
  M(LR, 'the rows come back newest first', 'ORDER BY id ASC LIMIT ? OFFSET ?', 'ORDER BY id DESC LIMIT ? OFFSET ?'),
  M(LR, 'the last page says there is more', 'hasMore: off + results.length < total', 'hasMore: off + results.length <= total'),
  M(LR, 'the cap of 200 is 2000', 'Math.min(200,', 'Math.min(2000,'),
  M(LR, 'the default page is 5 rows', ': 50));', ': 5));'),
  M(LR, 'a limit of 0 is an empty page', 'const _lim = v => Math.max(1,', 'const _lim = v => Math.max(0,'),
  M(LR, 'a negative offset is kept', 'const _off = v => Math.max(0,', 'const _off = v => Math.max(-9,'),
  M(LR, 'the total is the size of the page', 'const total = totals.rows;', 'const total = results.length;'),
  // ---- the counts, and the denominator printing with them ----
  M(LR, 'a sport with no label is dropped from every count', 'for (const r of cross.results) {\n    if (!by.has(r.sport))', 'for (const r of cross.results) {\n    if (r.sport === null) continue;\n    if (!by.has(r.sport))'),
  M(LR, 'one sport label is dropped from every count', 'for (const r of cross.results) {', "for (const r of cross.results.filter(x => x.sport !== 'CFB')) {"),
  M(LR, 'the counts ignore the filter (and bind nothing)', 'FROM live_check_records WHERE ${where}\n     GROUP BY sport, outcome, first_verdict ORDER BY sport, outcome, first_verdict`).bind(...binds).all();', 'FROM live_check_records\n     GROUP BY sport, outcome, first_verdict ORDER BY sport, outcome, first_verdict`).all();'),
  M(LR, 'the distinct-briefs count ignores the filter (and binds nothing)', 'FROM live_check_records WHERE ${where} GROUP BY sport`).bind(...binds).all();', 'FROM live_check_records GROUP BY sport`).all();'),
  M(LR, 'briefs are counted as rows', 'COUNT(DISTINCT brief_id) AS briefs', 'COUNT(brief_id) AS briefs'),
  M(LR, 'a sport carries no briefs count', 'briefs: briefsOf.get(r.sport) ?? 0', 'briefs: 0'),
  M(LR, 'the briefs total is the row total', 'briefs: [...briefsOf.values()].reduce((a, b) => a + b, 0)', 'briefs: total'),
  M(LR, 'a sport counts cells of the cross-tab, not rows', 'e.rows += r.n;', 'e.rows += 1;'),
  M(LR, 'a sport merges every outcome into clean', 'e.outcomes[r.outcome] = (e.outcomes[r.outcome] ?? 0) + r.n;', 'e.outcomes.clean = (e.outcomes.clean ?? 0) + r.n;'),
  M(LR, 'the first-verdict split is not split', 'e.first_verdicts[r.first_verdict] = (e.first_verdicts[r.first_verdict] ?? 0) + r.n;', 'e.first_verdicts.all = (e.first_verdicts.all ?? 0) + r.n;'),
  M(LR, 'the outcome totals count retried-accepted as clean', 'totals[r.outcome] = (totals[r.outcome] ?? 0) + r.n;', "totals[r.outcome === 'retried-accepted' ? 'clean' : r.outcome] = (totals[r.outcome] ?? 0) + r.n;"),
  M(LR, 'retried-accepted and refused swapped in the denominator', "retried_accepted: totals['retried-accepted'], refused: totals.refused }", "retried_accepted: totals.refused, refused: totals['retried-accepted'] }"),
  // ---- the rows ----
  M(LR, 'the texts are not read', 'first_hits, final_hits, banned, draft_text, candidate_text\n     FROM', 'first_hits, final_hits, banned, NULL AS draft_text, NULL AS candidate_text\n     FROM'),
  M(LR, 'first_hits is left a JSON string', 'first_hits: JSON.parse(first_hits)', 'first_hits'),
  M(LR, 'final_hits is read from first_hits', 'final_hits: JSON.parse(final_hits)', 'final_hits: JSON.parse(first_hits)'),
  M(LR, 'banned is left a JSON string', 'banned: JSON.parse(banned)', 'banned'),
  // ---- the read must create what it reads, and say what it covers ----
  M(LR, 'the read no longer creates the table', 'await ensureLiveCheckTable(env);\n  const lim = _lim(limit);', 'const lim = _lim(limit);'),
  M(LR, 'the read stops saying the check skips a finished game', 'for a game its job said was NOT over (isFinal false)', 'for a game its job said was NOT over'),
  // ---- the table stays insert-only ----
  A(LR, 'a function that updates a record', "\nexport const _x = `UPDATE live_check_records SET outcome = 'clean'`;\n"),
  A(LR, 'a function that deletes records', '\nexport const _y = `DELETE FROM live_check_records`;\n'),
  A(LR, 'a second INSERT', '\nexport const _z = `INSERT INTO live_check_records (date) VALUES (?)`;\n'),
  M(LR, 'the INSERT becomes an upsert', 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;', 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`;'),
  // ---- the route (index.js) ----
  M(IX, 'the route is renamed', "'/quality/live-checks' && request.method === 'GET'", "'/quality/live-check' && request.method === 'GET'"),
  M(IX, 'the route answers any method', "'/quality/live-checks' && request.method === 'GET'", "'/quality/live-checks' && request.method !== 'XX'"),
  M(IX, "the route ignores the module's status", '{ status: lc.status, headers', '{ status: 200, headers'),
  M(IX, 'the route answers the wrapper, not the body', 'JSON.stringify(lc.body)', 'JSON.stringify(lc)'),
  M(IX, 'CORS is dropped from the answer', "{ status: lc.status, headers: { ...CORS, 'Content-Type': 'application/json' } }", "{ status: lc.status, headers: { 'Content-Type': 'application/json' } }"),
  M(IX, 'the content type is dropped from the answer', "{ status: lc.status, headers: { ...CORS, 'Content-Type': 'application/json' } }", '{ status: lc.status, headers: { ...CORS } }'),
  M(IX, 'a failed read answers 200', "lc = { status: 503, body: { ok: false, error: 'query_failed'", "lc = { status: 200, body: { ok: false, error: 'query_failed'"),
  M(IX, 'a failed read is not caught', '} catch (e) {\n                // A failed read is a 503 with its cause', '} finally {\n                // A failed read is a 503 with its cause'),
  M(IX, 'a failed read names no cause', 'detail: `live-checks: ${e.message}`', "detail: 'live-checks'"),
  M(IX, 'a failed read answers an empty success', "lc = { status: 503, body: { ok: false, error: 'query_failed', detail: `live-checks: ${e.message}` } };", "lc = { status: 200, body: { ok: true, coverage: { rows: 0 }, results: [] } };"),
  M(IX, 'an unbound database reads on', "if (pathname === '/quality/live-checks' && request.method === 'GET') {\n            if (!env.ARCHIVE_DB) return new Response(", "if (pathname === '/quality/live-checks' && request.method === 'GET') {\n            if (false) return new Response("),
  M(IX, 'the route passes no outcome', "sport: sp.get('sport'), outcome: sp.get('outcome'),", "sport: sp.get('sport'),"),
  M(IX, 'the route reads sport from another parameter', "sport: sp.get('sport'), outcome: sp.get('outcome'),", "sport: sp.get('team'), outcome: sp.get('outcome'),"),
  M(IX, 'the route reads date from another parameter', "date: sp.get('date'), sport: sp.get('sport'), outcome: sp.get('outcome'),", "date: sp.get('day'), sport: sp.get('sport'), outcome: sp.get('outcome'),"),
  M(IX, 'limit and offset are swapped', "outcome: sp.get('outcome'),\n                    limit: sp.get('limit'), offset: sp.get('offset'),", "outcome: sp.get('outcome'),\n                    limit: sp.get('offset'), offset: sp.get('limit'),"),
  M(IX, 'the route deletes before it reads', 'lc = await readLiveCheckRecords(env, {', "await env.ARCHIVE_DB.prepare('DELETE FROM live_check_records').run();\n                lc = await readLiveCheckRecords(env, {"),
  M(IX, 'the import of the reader is dropped', "import { writeLiveCheckRecord, readLiveCheckRecords } from './live-refusal.js';", "import { writeLiveCheckRecord } from './live-refusal.js';"),
  M(IX, 'the import of the writer is dropped (the A1 wiring)', "import { writeLiveCheckRecord, readLiveCheckRecords } from './live-refusal.js';", "import { readLiveCheckRecords } from './live-refusal.js';"),
  A(IX, 'another writer of the table appears in index.js', '\nconst _w = `INSERT INTO live_check_records (date) VALUES (?)`;\n'),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-live-checks-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
fs.writeFileSync(path.join(TMP, 'package.json'), '{"type":"module"}\n');
function runWith(files) {
  for (const f of NAMES) fs.writeFileSync(path.join(TMP, f), files[f] ?? source[f]);
  const r = spawnSync(process.execPath, ['--no-warnings', CHECK, '--src', TMP, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}

// controls: the unmodified copy passes with enough assertions; a comment appended to each file in turn still passes
const clean = runWith({});
const cm = /^ok (\d+) assertions/m.exec(clean.out);
console.log(`positive control: the unmutated copy ${clean.status === 0 && cm ? `passes (${cm[1]} assertions)` : 'FAILED'}`);
if (clean.status !== 0 || cm === null || Number(cm[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL (UNMUTATED) the unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 400)}`); }
for (const f of NAMES) {
  const r = runWith({ [f]: `${source[f]}\n// harmless\n` });
  if (r.status !== 0) { bad++; problems.push(`CONTROL a comment-only change to ${f} turned the check red: ${r.out.slice(0, 200)}`); }
}

let caught = 0, run = 0;
for (const mu of MUTANTS) {
  let mutated;
  const text = source[mu.file];
  if (mu.anchor === null) {
    mutated = text + mu.append;
  } else {
    const count = text.split(mu.anchor).length - 1;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${mu.file}, not once`); process.exit(2); }
    const at = text.indexOf(mu.anchor);
    mutated = text.slice(0, at) + mu.replacement + text.slice(at + mu.anchor.length);
  }
  if (mutated === text) { console.error(`mutant "${mu.name}" did not change ${mu.file}`); process.exit(2); }
  run++;
  const r = runWith({ [mu.file]: mutated });
  const failed = (/^\s*FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   [${mu.file}] ${mu.name}\n           by: ${failed.slice(0, 110)}`); }
  else { bad++; problems.push(`NOT CAUGHT [${mu.file}] ${mu.name}`); console.log(`NOT CAUGHT [${mu.file}] ${mu.name}`); }
}
console.log(`\n${caught} of ${run} mutations caught.`);
console.log(`controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
