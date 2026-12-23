#!/usr/bin/env node
// Mutation harness for scripts/check-brief-row-date.mjs (CLAUDE.md Rule 90). A check that has only ever passed has proven
// nothing: each mutant here is a broken copy of ONE of the two source files the check reads (src/brief-date.js,
// src/index.js), written to a temp directory -- the tracked files are never written -- and run through the check with
// --src; it must turn the check red. The harness distrusts itself first: every anchor must occur exactly once in its file,
// every mutant must differ from the file, and the unmodified copy and a comment-only copy of each file must pass with at
// least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the harness, not a pass.
//
// SCOPE: briefRowDate|isGameDay|archiveGameDay|_briefRowDay|_wcGameDay|_nhlGameDay|_gcGameDay
// SCOPE-EXCLUDES: scripts/check-brief-row-date.mjs
// (The population is the files that define or call the date helper and the three site variables. The one omission from
// FILES is the check this harness mutates against: it is the instrument, and mutating the instrument is not what this
// file is for.)
//
// NOT MUTATED, with the reason:
//   - the `DAY` regular expression of src/brief-date.js, taken out alone: the calendar round trip in isGameDay rejects
//     every string the expression rejects (a timestamp, a padded day, a short month), so removing the expression changes no
//     answer. It is an equivalent mutant, said here and not left to look like coverage. Removing BOTH is the mutant
//     "any string is a day".
//   - `String(gameId)` in archiveGameDay, taken out alone: SQLite applies the column's TEXT affinity to a bound number, so the
//     number and its digits are the same id (the check runs both). An equivalent mutant, said here and not left to look like
//     coverage.
//   - the wording of any warning beyond the two facts the check reads (the tag and the job's id), and any comment.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 100;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-brief-row-date.mjs');
const FILES = ['src/brief-date.js', 'src/index.js'];
const NAMES = FILES.map(f => path.basename(f));
const source = Object.fromEntries(FILES.map(f => [path.basename(f), fs.readFileSync(path.join(root, f), 'utf8')]));

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const A = (file, name, append) => ({ file, name, anchor: null, append });
const BD = 'brief-date.js', IX = 'index.js';
const MUTANTS = [
  // ---- the two preview (pre_game) writers ----
  M(IX, 'the urgent preview writer goes back to the UTC day', 'const _pgDateStr = fieldDayOfInstant(ev.date || new Date().toISOString());', 'const _pgDateStr = (ev.date || new Date().toISOString()).slice(0, 10);'),
  M(IX, 'the batched preview writer goes back to the UTC day', 'dateStr: fieldDayOfInstant(ev.date || new Date().toISOString()) });', 'dateStr: (ev.date || new Date().toISOString()).slice(0, 10) });'),
  M(IX, 'a preview for an event with no date gets no day', 'const _pgDateStr = fieldDayOfInstant(ev.date || new Date().toISOString());', 'const _pgDateStr = fieldDayOfInstant(ev.date);'),
  M(IX, 'the batched insert binds the enqueue instant instead of its day', '.bind(`pre_game_${g.rowId}`, g.dateStr,', '.bind(`pre_game_${g.rowId}`, new Date().toISOString().slice(0, 10),'),
  // ---- the module ----
  M(BD, 'a real gameDay is ignored', 'if (isGameDay(g)) return g;', 'if (isGameDay(g)) return enqueueDay;'),
  M(BD, 'an absent gameDay answers nothing', 'if (g === undefined || g === null) return enqueueDay;', 'if (g === undefined || g === null) return undefined;'),
  M(BD, 'a null gameDay is treated as malformed (and warned about)', 'if (g === undefined || g === null) return enqueueDay;', 'if (g === undefined) return enqueueDay;'),
  M(BD, 'any string is accepted as the day', 'if (isGameDay(g)) return g;', "if (typeof g === 'string') return g;"),
  M(BD, 'a calendar-invalid day is a day (2026-02-30)', 'return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;', 'return !Number.isNaN(d.getTime());'),
  M(BD, 'any string is a day (no expression, no round trip)', "if (typeof value !== 'string' || !DAY.test(value)) return false;\n    const d = new Date(`${value}T00:00:00Z`);\n    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;", "return typeof value === 'string';"),
  M(BD, 'isGameDay accepts what it should refuse', 'return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;', 'return true;'),
  M(BD, 'a malformed gameDay is not warned about', "    console.warn(`[BRIEF-DATE] job ${job?.eventId ?? '?'} carries gameDay ${typeof g}:${String(g).slice(0, 40)}, which is not a YYYY-MM-DD day; the row keeps the enqueue's UTC day ${enqueueDay}`);\n", ''),
  M(BD, "the warning does not name the job", "job ${job?.eventId ?? '?'} carries", 'job ? carries'),
  M(BD, 'a malformed gameDay throws into the consumer', "    console.warn(`[BRIEF-DATE] job ${job?.eventId ?? '?'} carries gameDay ${typeof g}:${String(g).slice(0, 40)}, which is not a YYYY-MM-DD day; the row keeps the enqueue's UTC day ${enqueueDay}`);\n    return enqueueDay;\n", "    throw new Error('bad gameDay');\n"),
  M(BD, 'the module reads another field', 'const g = job?.gameDay;', 'const g = job?.gameDate;'),
  // ---- the archive lookup (archiveGameDay) ----
  M(BD, 'the lookup takes the first day when the rows disagree', "return distinct.length === 1 ? { day: distinct[0], reason: 'one' } : { day: null, reason: 'ambiguous' };", "return { day: distinct[0], reason: 'one' };"),
  M(BD, 'an unreadable start is not flagged', "    if (days.some(d => !isGameDay(d))) return { day: null, reason: 'unreadable' };\n", ''),
  M(BD, 'an unreadable start is flagged only when every start is unreadable', 'if (days.some(d => !isGameDay(d)))', 'if (days.every(d => !isGameDay(d)))'),
  M(BD, 'no start at all is not told apart from a disagreement', "    if (days.length === 0) return { day: null, reason: 'none' };\n", ''),
  M(BD, 'the lookup reads the null-start row GameDO writes', "WHERE espn_event_id = ? AND start_time IS NOT NULL\n         UNION ALL", "WHERE espn_event_id = ?\n         UNION ALL"),
  M(BD, 'the lookup reads regular_season_games only', "\n         UNION ALL\n         SELECT start_time FROM postseason_games WHERE espn_event_id = ? AND start_time IS NOT NULL", ''),
  M(BD, 'the lookup binds the id once, so the postseason half matches nothing', '.bind(id, id).all()', '.bind(id).all()'),
  M(BD, 'the lookup matches a neighbouring id (LIKE)', 'FROM regular_season_games WHERE espn_event_id = ? AND', "FROM regular_season_games WHERE espn_event_id LIKE '%' || ? || '%' AND"),
  M(BD, 'the lookup takes the UTC slice of the start, not the Eastern day', 'const days = (results || []).map(r => dayOf(r.start_time));', 'const days = (results || []).map(r => String(r.start_time).slice(0, 10));'),
  // ---- the wiring (index.js) ----
  M(IX, 'the game-complete site stops sending gameDay', '                        gameDay:     _gcGameDay,\n', ''),
  M(IX, 'the game-complete gameDay is the UTC day of the final that GameDO sent', 'gameDay:     _gcGameDay,', 'gameDay:     body?.date ?? null,'),
  M(IX, 'the game-complete gameDay is a constant', 'gameDay:     _gcGameDay,', "gameDay:     '2026-01-01',"),
  M(IX, 'the game-complete lookup is given a UTC slice for the day rule', 'archiveGameDay(env.ARCHIVE_DB, gameId, fieldDayOfInstant)', 'archiveGameDay(env.ARCHIVE_DB, gameId, v => String(v).slice(0, 10))'),
  M(IX, 'the game-complete lookup result is discarded', '_gcGameDay = _gc.day;', '_gcGameDay = null;'),
  M(IX, 'the game-complete lookup no longer logs a failed read by name', "'[GAME-DAY] game-complete archive lookup failed (non-fatal):'", "'[ARCHIVE] lookup failed:'"),
  M(IX, 'the game-complete lookup no longer warns on a disagreement', "if (_gc.reason === 'ambiguous' || _gc.reason === 'unreadable') console.warn(`[GAME-DAY] game-complete ${gameId}: ${_gc.reason} archive start times, the brief row will carry the UTC day of the enqueue`);\n", ''),
  M(IX, 'the archiveGameDay import is dropped', "import { briefRowDate, archiveGameDay } from './brief-date.js';", "import { briefRowDate } from './brief-date.js';"),
  M(IX, 'the briefs INSERT binds the UTC enqueue day again', '_briefRowDay,\n                  _jobBriefType,', 'briefDate,\n                  _jobBriefType,'),
  M(IX, 'the consumer skips the module', 'const _briefRowDay = briefRowDate(job, briefDate);', 'const _briefRowDay = briefDate;'),
  M(IX, 'the import of the brief-date module is dropped', "import { briefRowDate, archiveGameDay } from './brief-date.js';\n", ''),
  M(IX, 'the figure-window record is moved to the row day', 'briefId: `${_jobBriefType}_${String(job.sport || \'\').toLowerCase()}_${job.eventId}`,\n                    date: briefDate,', 'briefId: `${_jobBriefType}_${String(job.sport || \'\').toLowerCase()}_${job.eventId}`,\n                    date: _briefRowDay,'),
  M(IX, 'the final-recap record is moved to the row day', 'date: briefDate,\n                      briefId: _fcBriefId,', 'date: _briefRowDay,\n                      briefId: _fcBriefId,'),
  M(IX, 'the prompt record is moved to the row day', 'briefId: _promptBriefId,\n                    date: briefDate,', 'briefId: _promptBriefId,\n                    date: _briefRowDay,'),
  M(IX, 'the upsert rewrites date on conflict', "scoring_version = excluded.scoring_version,\n                     source = CASE WHEN briefs.source = 'completion-trigger' THEN briefs.source ELSE excluded.source END`", "scoring_version = excluded.scoring_version,\n                     date = excluded.date,\n                     source = CASE WHEN briefs.source = 'completion-trigger' THEN briefs.source ELSE excluded.source END`"),
  M(IX, 'the WC26 site stops sending gameDay', '                gameDay: _wcGameDay,\n', ''),
  M(IX, 'the WC26 gameDay is a UTC slice of the start', 'const _wcGameDay = fieldDayOfInstant(game.start);', "const _wcGameDay = (game.start || '').slice(0, 10);"),
  M(IX, 'the WC26 gameDay reads another field', 'const _wcGameDay = fieldDayOfInstant(game.start);', 'const _wcGameDay = fieldDayOfInstant(game.date);'),
  M(IX, 'the WC26 site no longer says when the start is unreadable', "        if (_wcGameDay === null) console.warn(`[GAME-DAY] WC26 result ${game.id}: no readable start, the brief row will carry the UTC day of the enqueue`);\n", ''),
  M(IX, 'the NHL site stops sending gameDay', '                                    gameDay:     _nhlGameDay,\n', ''),
  M(IX, 'the NHL gameDay is a UTC slice of the start', 'const _nhlGameDay = fieldDayOfInstant(g.start);', 'const _nhlGameDay = String(g.start).slice(0, 10);'),
  M(IX, 'the NHL gameDay reads another field', 'const _nhlGameDay = fieldDayOfInstant(g.start);', 'const _nhlGameDay = fieldDayOfInstant(g.startTime);'),
  M(IX, 'the NHL site no longer says when the start is unreadable', "                            if (_nhlGameDay === null) console.warn(`[GAME-DAY] NHL final ${g.id}: no readable start, the brief row will carry the UTC day of the enqueue`);\n", ''),
  M(IX, 'the cron game site stops sending gameDay', '              gameDay:    dateKey,\n', ''),
  M(IX, 'the cron game gameDay is the UTC day of now', '              gameDay:    dateKey,\n', '              gameDay:    new Date(now).toISOString().slice(0, 10),\n'),
  M(IX, 'the golf site starts sending a gameDay', 'away: `Round ${roundNum}`,\n', 'away: `Round ${roundNum}`,\n              gameDay: \'2026-01-01\',\n'),
  A(IX, 'a sixth game-brief enqueue site appears', "\nconst _sixth = () => env.JOURNALISM_QUEUE.send({ type: 'game-brief', promptSite: 'new-site', prompt: '', eventId: 'x' });\n"),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-brief-row-date-')));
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
if (clean.status !== 0 || cm === null || Number(cm[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL (UNMUTATED) the unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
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
  const failed = (/^FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   [${mu.file}] ${mu.name}\n           by: ${failed.slice(0, 110)}`); }
  else { bad++; problems.push(`NOT CAUGHT [${mu.file}] ${mu.name}`); console.log(`NOT CAUGHT [${mu.file}] ${mu.name}`); }
}
console.log(`\n${caught} of ${run} mutations caught.`);
console.log(`controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
