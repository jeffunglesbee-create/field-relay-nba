#!/usr/bin/env node
// Mutation harness for scripts/check-figure-window-record.mjs (CLAUDE.md Rule 90). A check that has only ever passed has
// proven nothing: each mutant here is a broken copy of ONE of the source files the check reads (src/game-line.js,
// src/game-facts.js, src/figure-window.js, src/index.js), written to a temp directory -- the tracked files are never written -- and run
// through the check with --src; it must turn the check red. The harness distrusts itself first: every anchor must occur
// exactly once in its file, every mutant must differ from the file, and the unmodified copy and a comment-only copy of each
// file must pass with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the
// harness, not a pass.
//
// SCOPE: buildGameLineParts|writeFigureWindowRecord|readFigureWindowRecords
// SCOPE-EXCLUDES: scripts/check-figure-window-record.mjs scripts/check-game-line-golden.mjs scripts/mutate-game-line-golden.mjs
// (The population is the files that define or call the record's functions. The one omission from FILES is the check
// this harness mutates against: it is the instrument, and mutating the instrument is not what this file is for.)
// (check-game-line-golden.mjs and mutate-game-line-golden.mjs, added 2026-12-22, are left out because they read the line
// builder only: they pin the line's text and write or read no record.)
//
// NOT MUTATED, with the reason:
//   - `if (token.length < 3) continue;` in playerFor (the guard against two-letter tokens such as "Jr"): no case in the
//     table names a leader with a token under three characters, so removing it changes nothing the check can see. That is
//     a gap in the table, said here and not left to look like coverage.
//   - `Math.min(200, ...)` in the read: the check's database holds five rows, so a cap of 200 and of 2000 answer alike.
//   - the order of the SET of columns in the DDL, the wording of any comment, and the indexes' names beyond their count.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 400;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-figure-window-record.mjs');
const FILES = ['src/game-line.js', 'src/game-facts.js', 'src/figure-window.js', 'src/index.js'];
const NAMES = FILES.map(f => path.basename(f));
const source = Object.fromEntries(FILES.map(f => [path.basename(f), fs.readFileSync(path.join(root, f), 'utf8')]));

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const A = (file, name, append) => ({ file, name, anchor: null, append });
const GL = 'game-line.js', GF = 'game-facts.js', FW = 'figure-window.js', IX = 'index.js';
const MUTANTS = [
  // ---- the prompt line must not move (game-line.js) ----
  M(GL, 'leaders joined with another separator', "renderLeaderGroups(leaderGroups).join(' · ')", "renderLeaderGroups(leaderGroups).join(' | ')"),
  M(GL, 'an item loses its category', "${it.player} ${it.value}${it.cat ? ' ' + it.cat : ''}`.trim();", '${it.player} ${it.value}`.trim();'),
  M(GF, 'two categories per team instead of three', '(team.leaders || []).slice(0, 3)', '(team.leaders || []).slice(0, 2)'),
  M(GL, 'Season and Game swapped', "window: state === 'pre' ? 'Season' : 'Game'", "window: state === 'pre' ? 'Game' : 'Season'"),
  M(GL, 'the leaders segment is not pushed into the line', '  if (leaders) parts.push(leaders.text);\n', ''),
  M(GL, 'the segment prefix changes', '`${leaders.window} leaders: ${', '`${leaders.window} leader: ${'),
  M(GL, 'buildGameLine returns an empty string for no competition', 'return buildGameLineParts(ev, league)?.line ?? null;', "return buildGameLineParts(ev, league)?.line ?? '';"),
  M(GL, 'a game with no leaders gets an empty leaders object, not null', 'const leaders = leaderGroups.length\n    ?', 'const leaders = true\n    ?'),
  M(GF, 'a leader with no value is rendered', 'if (top?.displayValue && top?.athlete?.displayName) {', 'if (top?.athlete?.displayName) {'),
  M(GF, 'a leader with no name is rendered', 'if (top?.displayValue && top?.athlete?.displayName) {', 'if (top?.displayValue) {'),
  M(GF, 'the group label is the display name', "const abbr = team.team?.abbreviation || '';", "const abbr = team.team?.shortDisplayName || '';"),
  M(GL, 'the two teams are read in the other order', 'for (const team of [first, second]) {\n    const abbr', 'for (const team of [second, first]) {\n    const abbr'),
  // ---- the judge (figure-window.js) ----
  M(FW, "a game leader with a season window is no longer a mislabel", "return window === 'THIS_SEASON' ? 'GAME-LEADER-WITH-SEASON-WINDOW' : 'GAME-LEADER-GAME-WINDOW';", "return 'GAME-LEADER-GAME-WINDOW';"),
  M(FW, 'a season leader with a game window is no longer a mislabel', "return window === 'GAME' ? 'SEASON-LEADER-WITH-GAME-WINDOW' : 'SEASON-LEADER-SEASON-WINDOW';", "return 'SEASON-LEADER-SEASON-WINDOW';"),
  M(FW, 'no window word is no longer its own verdict', "  if (window === 'NONE') return 'LEADER-NO-WINDOW';\n", ''),
  M(FW, "the prompt's Game and Season labels are read the wrong way round", "if (leaderWindow === 'Game') return", "if (leaderWindow === 'Season') return"),
  M(FW, 'goals is not a unit', "goals: 'goal', ", ''),
  M(FW, 'a per-game average label counts as a point figure', "assists: 'assist', points: 'point',", "assists: 'assist', ppg: 'point', points: 'point',"),
  M(FW, 'Pts is a rebound', "pts: 'point'", "pts: 'rebound'"),
  M(FW, 'only one verdict is counted as a mislabel', "new Set(['GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW'])", "new Set(['GAME-LEADER-WITH-SEASON-WINDOW'])"),
  M(FW, 'a figure within one of the leader value counts as equal', 'const match = items.find(it => it.value === fig.value);', 'const match = items.find(it => Math.abs(it.value - fig.value) <= 1);'),
  M(FW, '"tonight" is not a game window', '\\b(tonight|this game|today', '\\b(this game|today'),
  M(FW, '"on the year" is not a season window', '(this season|on the year|this year)', '(this season|this year)'),
  M(FW, 'a record is never recognised', 'export const attachedToRecord = (s, at) => /(', 'export const attachedToRecord = (s, at) => false && /('),
  M(FW, 'an average is a count figure', 'average: Boolean(m[3])', 'average: false'),
  M(FW, 'a job with no leaders is compared anyway', 'const compared = leaders != null;', 'const compared = true;'),
  M(FW, 'a soccer sport is judged', "export const JUDGED_SPORTS = ['NBA', 'NHL'];", "export const JUDGED_SPORTS = ['NBA', 'NHL', 'EPL'];"),
  M(FW, 'no sport is refused', 'if (!JUDGED_SPORTS.includes(sport)) {', 'if (false) {'),
  M(FW, 'compared and no-comparator swapped', "coverage: compared ? 'compared' : 'no-comparator',", "coverage: compared ? 'no-comparator' : 'compared',"),
  M(FW, 'a leaders line naming neither window is accepted', "if (leaders != null && leaders.window !== 'Season' && leaders.window !== 'Game') {", 'if (false) {'),
  M(FW, 'the mislabel count is always zero', 'n_mislabel: figures.filter(f => MISLABEL_VERDICTS.has(f.verdict)).length,', 'n_mislabel: 0,'),
  M(FW, 'accents matter', "const deburr = s => String(s).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');", 'const deburr = s => String(s);'),
  M(FW, 'a figure takes a window from a later clause', 's.matchAll(/[,;:()\\u2013\\u2014]/g)', 's.matchAll(/[;]/g)'),
  M(FW, 'a leader named after the figure owns it', 'if (m.index < fig.at) found.push', 'if (m.index < fig.at + 200) found.push'),
  M(FW, 'a figure names the first of two leaders with one surname', 'return names.length === 1 ? { player: found.find(f => f.at === latest).p } : { ambiguous: names };', 'return { player: found.find(f => f.at === latest).p };'),
  // ---- the table is insert-only, and writes what it names ----
  M(FW, 'the INSERT becomes an upsert', 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;', 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`;'),
  A(FW, 'a function that updates a record', '\nexport const _x = `UPDATE figure_window_records SET n_mislabel = 0`;\n'),
  A(FW, 'a function that deletes records', '\nexport const _y = `DELETE FROM figure_window_records`;\n'),
  A(FW, 'a second INSERT', '\nexport const _z = `INSERT INTO figure_window_records (date) VALUES (?)`;\n'),
  M(FW, 'the first two binds are swapped', 'rec.date, rec.briefId,', 'rec.briefId, rec.date,'),
  M(FW, 'a record with no leaders stores the text null', 'rec.leaders == null ? null : JSON.stringify(rec.leaders)', 'JSON.stringify(rec.leaders ?? null)'),
  M(FW, 'the table is created once for the whole process, not once per binding', 'const _ready = new WeakSet();', 'const _ready = { has: () => globalThis.__fwReady === true, add: () => { globalThis.__fwReady = true; } };'),
  M(FW, 'the write no longer creates the table', 'await ensureFigureWindowTable(env);\n  await env.ARCHIVE_DB.prepare(FIGURE_WINDOW_INSERT)', 'await env.ARCHIVE_DB.prepare(FIGURE_WINDOW_INSERT)'),
  M(FW, 'the read no longer creates the table', "await ensureFigureWindowTable(env);\n  const lim", 'const lim'),
  // ---- the read prints its denominator ----
  M(FW, 'the rows come back newest first', 'ORDER BY id ASC LIMIT ? OFFSET ?', 'ORDER BY id DESC LIMIT ? OFFSET ?'),
  M(FW, 'the mislabel total is always zero', 'COALESCE(SUM(n_mislabel), 0) AS mislabels', '0 AS mislabels'),
  M(FW, 'the last page says there is more', 'hasMore: off + results.length < total', 'hasMore: off + results.length <= total'),
  M(FW, 'the date filter is ignored', "if (date) { clauses.push('date = ?'); binds.push(date); }", ''),
  M(FW, 'the sport filter is ignored', "if (sport) { clauses.push('sport = ?'); binds.push(sport); }", ''),
  M(FW, 'the coverage filter is ignored', "if (coverage) { clauses.push('coverage = ?'); binds.push(coverage); }", ''),
  M(FW, 'a bad date is accepted', "if (date != null && !/^\\d{4}-\\d{2}-\\d{2}$/.test(date)) return", 'if (false) return'),
  M(FW, 'no-comparator is not a coverage a reader may ask for', "export const COVERAGES = ['compared', 'no-comparator', 'sport-not-judged'];", "export const COVERAGES = ['compared', 'sport-not-judged'];"),
  M(FW, 'the read stops saying what it covers', 'One row per briefs write by the game-brief queue consumer', 'One row per briefs write'),
  // ---- the wiring (index.js) ----
  M(IX, 'the job stops forwarding the leaders', '              leaders:    _gameParts.leaders,\n', ''),
  M(IX, 'the consumer gives the record no leaders', 'leaders: job.leaders ?? null,', 'leaders: null,'),
  M(IX, 'the record is not awaited, so a rejection escapes its try', 'await writeFigureWindowRecord(env, {', 'writeFigureWindowRecord(env, {'),
  M(IX, "the record names another row than the briefs INSERT's", 'briefId: `${_jobBriefType}_', 'briefId: `'),
  M(IX, 'the route is renamed', "'/quality/figure-window' && request.method === 'GET'", "'/quality/figure-windows' && request.method === 'GET'"),
  M(IX, "the route ignores the module's status", '{ status: fw.status, headers', '{ status: 200, headers'),
  M(IX, 'a failed read answers 200', "fw = { status: 503, body: { ok: false, error: 'query_failed'", "fw = { status: 200, body: { ok: false, error: 'query_failed'"),
  M(IX, 'a failed read is not caught', '            } catch (e) {\n                // Rule 99', '            } finally {\n                // Rule 99'),
  M(IX, 'a failed read names no cause', "error: 'query_failed', detail: `figure-window: ${e.message}`", "error: 'query_failed', detail: 'figure-window'"),
  M(IX, 'the record is given the prompt instead of the brief', 'text: finalText,\n                    leaders: job.leaders ?? null,', 'text: job.prompt,\n                    leaders: job.leaders ?? null,'),
  M(IX, 'the line and the leaders come from two calls', 'const _baseGameLine = _gameParts?.line ?? null;', 'const _baseGameLine = buildGameLine(ev, label);'),
  M(IX, 'the import of buildGameLineParts is dropped', "import { buildGameLine, buildGameLineParts, computeLiveGameHash } from './game-line.js';", "import { buildGameLine, computeLiveGameHash } from './game-line.js';"),
  M(IX, "a failure writes the briefs telemetry key", "'journalism:last-figure-window-error'", "'journalism:last-archive-write-error'"),
  M(IX, 'a failed record is rethrown into the delivery', 'console.error("[JOURNALISM-QUEUE] figure-window record failed:", e.message);', 'console.error("[JOURNALISM-QUEUE] figure-window record failed:", e.message); throw e;'),
  M(IX, 'the record is given the raw job sport', 'sport: canonicalizeBriefSport(job.sport) || null,\n                    briefType', 'sport: job.sport || null,\n                    briefType'),
  A(IX, 'another writer of the table appears in index.js', '\nconst _w = `INSERT INTO figure_window_records (date) VALUES (?)`;\n'),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-figure-window-')));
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
  const failed = (/^FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   [${mu.file}] ${mu.name}\n           by: ${failed.slice(0, 110)}`); }
  else { bad++; problems.push(`NOT CAUGHT [${mu.file}] ${mu.name}`); console.log(`NOT CAUGHT [${mu.file}] ${mu.name}`); }
}
console.log(`\n${caught} of ${run} mutations caught.`);
console.log(`controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
