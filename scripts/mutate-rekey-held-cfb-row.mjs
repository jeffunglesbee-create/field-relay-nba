#!/usr/bin/env node
// Mutation harness for scripts/rekey-held-cfb-row.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test, and must
// turn it red. Unique anchors, parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. The script emits the text of a transaction that rewrites a primary
// key and repoints a brief: every refusal and every guard in it is a claim the self-test must be able to fail.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 152;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'rekey-held-cfb-row.mjs');
const MUT = path.join(dir, '.mutant-rekey-held-cfb-row.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const OFF = (name, anchor) => M(name, anchor, anchor.replace(/if \(.*\) (p\.push\(|problems\.push\()$/, 'if (false) $1'));
const MUTANTS = [
  // the constants
  M('the new id is another id', "export const NEW_ID = 'CFB_2026-12-12_e401874421';", "export const NEW_ID = 'CFB_2026-12-12_e401874422';"),
  M('the old id is another id', "export const OLD_ID = 'CFB_2026-12-13_e401874421';", "export const OLD_ID = 'CFB_2026-12-13_e401874422';"),
  M('the new date is another day', "export const NEW_DATE = '2026-12-12';", "export const NEW_DATE = '2026-12-11';"),
  M('the old date is another day', "export const OLD_DATE = '2026-12-13';", "export const OLD_DATE = '2026-12-14';"),
  M('the home score is another score', "export const HOME_SCORE = 34;", "export const HOME_SCORE = 35;"),
  M('the away score is another score', "export const AWAY_SCORE = 51;", "export const AWAY_SCORE = 50;"),
  M('the finalised stamp is another stamp', "export const FINALIZED = '2026-12-13 10:00:24';", "export const FINALIZED = '2026-12-13 10:00:25';"),
  M('the start time is another hour', "export const START = '2026-12-12T17:00Z';", "export const START = '2026-12-12T18:00Z';"),
  M('the phase is another phase', "export const PHASE = 'post-season';", "export const PHASE = 'regular';"),
  M('the ESPN event is another event', "export const ESPN_ID = '401874421';", "export const ESPN_ID = '401874422';"),
  M('the sport is another sport', "export const SPORT = 'CFB';", "export const SPORT = 'NFL';"),
  M('the brief is another brief', "export const BRIEF_ID = 'game_brief_CFB_CFB_2026-12-13_e401874421_2026-12-13';", "export const BRIEF_ID = 'game_brief_CFB_CFB_2026-12-13_e401874421_2026-12-12';"),
  M('the brief type is another type', "export const BRIEF_TYPE = 'game_brief';", "export const BRIEF_TYPE = 'game_recap';"),
  M('the brief date is another day', "export const BRIEF_DATE = '2026-12-13';", "export const BRIEF_DATE = '2026-12-12';"),
  M('change_log is not swept', "export const LIKE_TABLES = ['change_log', 'game_thread_notes', 'odds_history'];", "export const LIKE_TABLES = ['game_thread_notes', 'odds_history'];"),
  M('game_thread_notes is not swept', "export const LIKE_TABLES = ['change_log', 'game_thread_notes', 'odds_history'];", "export const LIKE_TABLES = ['change_log', 'odds_history'];"),
  M('odds_history is not swept', "export const LIKE_TABLES = ['change_log', 'game_thread_notes', 'odds_history'];", "export const LIKE_TABLES = ['change_log', 'game_thread_notes'];"),
  // the Eastern day
  M('the Eastern day is read as the UTC day', "timeZone: 'America/New_York'", "timeZone: 'UTC'"),
  M('an unparseable start time is not null', "if (!Number.isFinite(t)) return null;", ""),
  M('a start time that is not text is read', "if (typeof start !== 'string' || start === '') return null;", ""),
  // the literals
  M('an id may carry anything', "  id: /^[A-Za-z0-9_-]+$/,", "  id: /^.*$/,"),
  M('a date may be anything', "  date: /^\\d{4}-\\d{2}-\\d{2}$/,", "  date: /^.*$/,"),
  M('an instant may be anything', "  instant: /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}Z$/,", "  instant: /^.*$/,"),
  M('a stamp may be anything', "  stamp: /^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$/,", "  stamp: /^.*$/,"),
  M('digits may be anything', "  digits: /^\\d+$/,", "  digits: /^.*$/,"),
  M('a word may be anything', "  word: /^[A-Za-z_]+$/,", "  word: /^.*$/,"),
  M('an unknown literal kind is accepted', "if (re === undefined) throw new Error(`lit(): unknown kind ${kind}`);", ""),
  M('a literal that is not text is accepted', "if (typeof value !== 'string' || !re.test(value)) throw", "if (!re.test(value)) throw"),
  M('a literal is not checked', "if (typeof value !== 'string' || !re.test(value)) throw", "if (false) throw"),
  M('a negative number is a literal', "if (!Number.isInteger(n) || n < 0) throw", "if (!Number.isInteger(n)) throw"),
  M('a fraction or text is a literal', "if (!Number.isInteger(n) || n < 0) throw", "if (n < 0) throw"),
  // the transaction
  M('the games UPDATE does not set the date', "SET id = ${lit(NEW_ID, 'id')}, date = ${lit(NEW_DATE, 'date')} WHERE id = ${lit(OLD_ID, 'id')}", "SET id = ${lit(NEW_ID, 'id')} WHERE id = ${lit(OLD_ID, 'id')}"),
  M('the games UPDATE sets the date to the old date', "SET id = ${lit(NEW_ID, 'id')}, date = ${lit(NEW_DATE, 'date')} WHERE", "SET id = ${lit(NEW_ID, 'id')}, date = ${lit(OLD_DATE, 'date')} WHERE"),
  M('the games UPDATE does not check the sport and old date', " AND sport = ${lit(SPORT, 'word')} AND date = ${lit(OLD_DATE, 'date')} AND espn_event_id", " AND espn_event_id"),
  M('the games UPDATE does not check the old date', " AND date = ${lit(OLD_DATE, 'date')} AND espn_event_id", " AND espn_event_id"),
  M('the games UPDATE does not check the ESPN event', " AND espn_event_id = ${lit(ESPN_ID, 'digits')}", ""),
  M('the games UPDATE does not check the kickoff', " AND start_time = ${lit(START, 'instant')}", ""),
  M('the games UPDATE does not check the home score', " AND home_score = ${intLit(HOME_SCORE)}", ""),
  M('the games UPDATE does not check the away score', " AND away_score = ${intLit(AWAY_SCORE)}", ""),
  M('the games UPDATE does not check the finalised stamp', " AND finalized_at = ${lit(FINALIZED, 'stamp')}`,", "`,"),
  M('the games guard never fires', "ELSE json('{') END AS games_guard", "ELSE 'ok' END AS games_guard"),
  M('the games guard accepts any count', "SELECT CASE WHEN changes() = 1 THEN 'ok' ELSE json('{') END", "SELECT CASE WHEN changes() >= 0 THEN 'ok' ELSE json('{') END"),
  M('the brief UPDATE sets the old game_id', "UPDATE ${BRIEFS} SET game_id = ${lit(NEW_ID, 'id')} WHERE", "UPDATE ${BRIEFS} SET game_id = ${lit(OLD_ID, 'id')} WHERE"),
  M('the brief UPDATE does not name the brief', "WHERE id = ${lit(BRIEF_ID, 'id')} AND game_id = ${lit(OLD_ID, 'id')} AND brief_type", "WHERE game_id = ${lit(OLD_ID, 'id')} AND brief_type"),
  M('the brief UPDATE does not check the old game_id', " AND game_id = ${lit(OLD_ID, 'id')} AND brief_type", " AND brief_type"),
  M('the brief UPDATE does not check the type', " AND brief_type = ${lit(BRIEF_TYPE, 'word')}", ""),
  M('the brief UPDATE does not check the sport', " AND sport = ${lit(SPORT, 'word')} AND date = ${lit(BRIEF_DATE, 'date')}", " AND date = ${lit(BRIEF_DATE, 'date')}"),
  M('the brief UPDATE does not check the date', " AND date = ${lit(BRIEF_DATE, 'date')}`,", "`,"),
  M('the brief guard never fires', "ELSE abs(-9223372036854775807 - 1) END AS brief_guard", "ELSE 'ok' END AS brief_guard"),
  M('the brief guard accepts any count', "SELECT CASE WHEN changes() = 1 THEN 'ok' ELSE abs(", "SELECT CASE WHEN changes() >= 0 THEN 'ok' ELSE abs("),
  M('the last guard never fires', "ELSE json_extract('{}', 'bad-path') END AS written_guard", "ELSE 'ok' END AS written_guard"),
  M('the last guard does not read the games row', "(SELECT COUNT(*) FROM ${TABLE} WHERE id = ${lit(NEW_ID, 'id')} AND date = ${lit(NEW_DATE, 'date')}) = 1 AND (SELECT COUNT(*) FROM ${BRIEFS} WHERE game_id = ${lit(NEW_ID, 'id')}) = 1", "(SELECT COUNT(*) FROM ${BRIEFS} WHERE game_id = ${lit(NEW_ID, 'id')}) = 1"),
  M('the last guard does not read the new date', "WHERE id = ${lit(NEW_ID, 'id')} AND date = ${lit(NEW_DATE, 'date')}) = 1 AND", "WHERE id = ${lit(NEW_ID, 'id')}) = 1 AND"),
  M('the last guard does not count the briefs on the new id', "(SELECT COUNT(*) FROM ${BRIEFS} WHERE game_id = ${lit(NEW_ID, 'id')}) = 1 AND", ""),
  M('the last guard does not count the briefs left on the old id', " AND (SELECT COUNT(*) FROM ${BRIEFS} WHERE game_id = ${lit(OLD_ID, 'id')}) = 0 THEN", " THEN"),
  M('the statements are joined without a newline', "`${transactionStatements().join(';\\n')}\\n`", "`${transactionStatements().join(';')}\\n`"),
  M('the text has no closing newline', "`${transactionStatements().join(';\\n')}\\n`", "`${transactionStatements().join(';\\n')}`"),
  M('the guard messages are swapped', "if (/malformed JSON/i.test(message)) return 'the games UPDATE did not change exactly 1 row';", "if (/malformed JSON/i.test(message)) return 'the briefs UPDATE did not change exactly 1 row';"),
  M('the briefs guard is not recognised', "if (/integer overflow/i.test(message)) return", "if (/nothing matches/i.test(message)) return"),
  M('the last guard is not recognised', "if (/bad JSON path/i.test(message)) return", "if (/nothing matches/i.test(message)) return"),
  M('a taken id is not recognised', "if (/UNIQUE constraint/i.test(message)) return", "if (/nothing matches/i.test(message)) return"),
  // the reads
  M('the brief list is not ordered', "export const briefListStatement = () => ({ sql: `SELECT id, game_id FROM ${BRIEFS} WHERE game_id LIKE ? ORDER BY id`", "export const briefListStatement = () => ({ sql: `SELECT id, game_id FROM ${BRIEFS} WHERE game_id LIKE ?`"),
  M('the sweep looks for the wrong event', "params: [`%${ESPN_ID}%`] });\nexport const otherEventStatement", "params: [`%${OLD_ID}%`] });\nexport const otherEventStatement"),
  M('the other-event count includes the old row', "AND id != ?`, params: [ESPN_ID, OLD_ID] });", "`, params: [ESPN_ID] });"),
  M('the postseason count looks at one id only', "WHERE id IN (?, ?)`, params: [OLD_ID, NEW_ID] });", "WHERE id IN (?)`, params: [OLD_ID] });"),
  M('a table that is not swept is swept', "if (!LIKE_TABLES.includes(table)) throw new Error(`not a table to sweep: ${table}`);", ""),
  M('the sweep of a table binds no event', "return { sql: `SELECT COUNT(*) AS n FROM ${table} WHERE game_id LIKE ?`, params: [`%${ESPN_ID}%`] };", "return { sql: `SELECT COUNT(*) AS n FROM ${table} WHERE game_id LIKE ?`, params: ['%'] };"),
  // the games row
  OFF('the id is not checked on a row', "if (r.id !== id) p.push("),
  OFF('the date is not checked on a row', "if (r.date !== date) p.push("),
  OFF('the sport is not checked on a row', "if (r.sport !== SPORT) p.push("),
  OFF('the ESPN event is not checked on a row', "if (String(r.espn_event_id) !== ESPN_ID) p.push("),
  OFF('the start time is not checked on a row', "if (r.start_time !== START) p.push("),
  OFF('the home score is not checked on a row', "if (r.home_score !== HOME_SCORE) p.push("),
  OFF('the away score is not checked on a row', "if (r.away_score !== AWAY_SCORE) p.push("),
  OFF('the finalised stamp is not checked on a row', "if (r.finalized_at !== FINALIZED) p.push("),
  OFF('the phase is not checked on a row', "if (r.phase !== PHASE) p.push("),
  OFF('the old row count is not checked', "if (oldRows.length !== 1) p.push("),
  OFF('a taken target id is not checked', "if (newRows.length !== 0) p.push("),
  OFF('the Eastern day of the start time is not checked', "if (day !== NEW_DATE) p.push("),
  OFF('the derived id is not checked', "if (`${r.sport}_${day}_e${r.espn_event_id}` !== NEW_ID) p.push("),
  OFF('an id that does not carry its own date is accepted', "if (`${r.sport}_${r.date}_e${r.espn_event_id}` !== r.id) p.push("),
  M('the games reads are not checked for arrays', "if (!Array.isArray(oldRows) || !Array.isArray(newRows)) return ['a read did not answer an array of rows'];", ""),
  // the briefs
  OFF('the brief id is not checked', "if (b.id !== BRIEF_ID) p.push("),
  OFF('the brief game_id is not checked', "if (b.game_id !== gameId) p.push("),
  OFF('the brief type is not checked', "if (b.brief_type !== BRIEF_TYPE) p.push("),
  OFF('the brief sport is not checked', "if (b.sport !== SPORT) p.push("),
  OFF('the brief date is not checked', "if (b.date !== BRIEF_DATE) p.push("),
  OFF('the brief count is not checked', "if (briefRows.length !== 1) p.push("),
  M('the brief identity is not checked on the old id', "else p.push(...briefIdentityProblems(briefRows[0], OLD_ID));", ""),
  OFF('the briefs on the old id are not checked', "if (onOld.length !== 1 || onOld[0].id !== BRIEF_ID) p.push("),
  M('a second brief on the old id passes', "if (onOld.length !== 1 || onOld[0].id !== BRIEF_ID) p.push(", "if (onOld.length < 1 || onOld[0].id !== BRIEF_ID) p.push("),
  M('no brief on the old id passes', "if (onOld.length !== 1 || onOld[0].id !== BRIEF_ID) p.push(", "if (onOld.length > 1 || (onOld.length === 1 && onOld[0].id !== BRIEF_ID)) p.push("),
  M('a brief already on the new id is not checked', "if (x.game_id === NEW_ID) p.push(`brief ${x.id} is already on the new id ${NEW_ID}`);", "if (false) p.push(`brief ${x.id} is already on the new id ${NEW_ID}`);"),
  M('a brief keyed in a form never shown is accepted', "else if (x.game_id !== OLD_ID && x.game_id !== ESPN_ID) p.push(", "else if (false) p.push("),
  M('a brief keyed by the bare ESPN id is refused', "else if (x.game_id !== OLD_ID && x.game_id !== ESPN_ID) p.push(", "else if (x.game_id !== OLD_ID) p.push("),
  M('the brief reads are not checked for arrays', "if (!Array.isArray(list) || !Array.isArray(briefRows)) return ['a brief read did not answer an array of rows'];", ""),
  // the comparison of columns
  M('the skipped columns are reported', "filter((k) => !skip.includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]))", "filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))"),
  M('the comparison ignores columns added', "const keys = new Set([...Object.keys(a), ...Object.keys(b)]);", "const keys = new Set([...Object.keys(a)]);"),
  M('the comparison ignores columns dropped', "const keys = new Set([...Object.keys(a), ...Object.keys(b)]);", "const keys = new Set([...Object.keys(b)]);"),
  M('the comparison sees nothing', "&& JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();", "&& false).sort();"),
  // the run
  M('a mode that is not plan, emit or verify is accepted', "if (mode !== 'plan' && mode !== 'emit' && mode !== 'verify') throw new Error(", "if (false) throw new Error("),
  M('verify is not its own mode', "if (mode === 'verify') return verify(st, backup, lines);", ""),
  M('a re-run is not recognised', "if (moved && identityProblems(st.newRows[0], NEW_ID, NEW_DATE).length === 0", "if (false && identityProblems(st.newRows[0], NEW_ID, NEW_DATE).length === 0"),
  M('a re-run is recognised with the old row still there', "const moved = st.oldRows.length === 0 && st.newRows.length === 1 && st.brief.length === 1;", "const moved = st.newRows.length === 1 && st.brief.length === 1;"),
  M('a re-run is recognised without the brief', "const moved = st.oldRows.length === 0 && st.newRows.length === 1 && st.brief.length === 1;", "const moved = st.oldRows.length === 0 && st.newRows.length === 1;"),
  M('a re-run is recognised whatever the games row is', " && identityProblems(st.newRows[0], NEW_ID, NEW_DATE).length === 0 && briefIdentityProblems(st.brief[0], NEW_ID).length === 0", " && briefIdentityProblems(st.brief[0], NEW_ID).length === 0"),
  M('a re-run is recognised whatever the brief is', " && briefIdentityProblems(st.brief[0], NEW_ID).length === 0 && st.briefList.every", " && st.briefList.every"),
  M('a re-run is recognised with a brief left on the old id', " && st.briefList.every((x) => x.game_id !== OLD_ID)) {", ") {"),
  OFF('other rows of the same ESPN event are not checked', "if (st.otherEvent !== 0) problems.push("),
  OFF('postseason rows are not checked', "if (st.postseason !== 0) problems.push("),
  M('the other tables are not checked', "for (const t of LIKE_TABLES) if (st.like[t] !== 0) problems.push(", "for (const t of LIKE_TABLES) if (false) problems.push("),
  M('the games problems are dropped', "const problems = [...problemsOf(st.oldRows, st.newRows), ...briefProblems(st.briefList, st.brief)];", "const problems = [...briefProblems(st.briefList, st.brief)];"),
  M('the brief problems are dropped', "const problems = [...problemsOf(st.oldRows, st.newRows), ...briefProblems(st.briefList, st.brief)];", "const problems = [...problemsOf(st.oldRows, st.newRows)];"),
  M('the problems are not a refusal', "if (problems.length > 0) {\n    lines.push(`REFUSED: ${problems.length} problem(s), nothing was emitted:`", "if (problems.length > 1000) {\n    lines.push(`REFUSED: ${problems.length} problem(s), nothing was emitted:`"),
  M('plan mode goes on to write', "if (mode === 'plan') {", "if (mode === 'plan' && false) {"),
  M('the backup is not written', "if (backupPath !== undefined) fs.writeFileSync(", "if (false) fs.writeFileSync("),
  M('the transaction is not written', "if (sqlPath !== undefined) fs.writeFileSync(sqlPath, sql);", ""),
  M('the backup omits the brief', "row, brief: st.brief[0], briefList: st.briefList }, null, 2));", "row, briefList: st.briefList }, null, 2));"),
  M('the backup omits the list of briefs', "row, brief: st.brief[0], briefList: st.briefList }, null, 2));", "row, brief: st.brief[0] }, null, 2));"),
  // verify
  M('verify accepts no backup', "if (backup === null || typeof backup !== 'object' || backup.row === undefined || backup.brief === undefined) return", "if (false) return"),
  M('verify accepts a backup with no brief', "|| backup.row === undefined || backup.brief === undefined) return", "|| backup.row === undefined) return"),
  M('verify accepts a backup with no row', "|| backup.row === undefined || backup.brief === undefined) return", "|| backup.brief === undefined) return"),
  OFF('verify does not look for the old row', "if (st.oldRows.length !== 0) p.push("),
  OFF('verify does not look for the new row', "if (st.newRows.length !== 1) p.push("),
  M('verify does not read the games row', "p.push(...identityProblems(st.newRows[0], NEW_ID, NEW_DATE));\n    diffRow", "diffRow"),
  M('verify does not compare the games columns', "diffRow = otherColumnDiff(backup.row, st.newRows[0], ['id', 'date']);", "diffRow = [];"),
  M('verify skips the id only', "diffRow = otherColumnDiff(backup.row, st.newRows[0], ['id', 'date']);", "diffRow = otherColumnDiff(backup.row, st.newRows[0], ['id']);"),
  M('verify skips the date only', "diffRow = otherColumnDiff(backup.row, st.newRows[0], ['id', 'date']);", "diffRow = otherColumnDiff(backup.row, st.newRows[0], ['date']);"),
  OFF('verify does not count the briefs', "if (st.brief.length !== 1) p.push("),
  M('verify does not read the brief', "p.push(...briefIdentityProblems(st.brief[0], NEW_ID));\n    diffBrief", "diffBrief"),
  M('verify does not compare the brief columns', "diffBrief = otherColumnDiff(backup.brief, st.brief[0], ['game_id']);", "diffBrief = [];"),
  M('verify skips no brief column', "diffBrief = otherColumnDiff(backup.brief, st.brief[0], ['game_id']);", "diffBrief = otherColumnDiff(backup.brief, st.brief[0], []);"),
  OFF('verify does not look for a brief left on the old id', "if (stillOld.length !== 0) p.push("),
  M('verify does not compare the other briefs', "if (before !== after) p.push(", "if (false) p.push("),
  M('verify compares the other briefs with the moved one in', "const after = JSON.stringify(st.briefList.filter((x) => x.id !== BRIEF_ID));", "const after = JSON.stringify(st.briefList);"),
  M('verify compares the other briefs with the old one in', "const before = JSON.stringify(backup.briefList.filter((x) => x.game_id !== OLD_ID));", "const before = JSON.stringify(backup.briefList);"),
  M('verify never fails', "if (p.length > 0) {\n    lines.push(`VERIFY FAILED", "if (p.length > 1000) {\n    lines.push(`VERIFY FAILED"),
  // the relay
  M('a refused secret is an empty answer', "if (r.status !== 200 || body.success === false || body.ok === false) throw new Error(`d1 HTTP ${r.status}: ${JSON.stringify(body).slice(0, 300)}`);", ""),
  M('the secret is not sent', "'X-FIELD-Relay': secret }", "'X-FIELD-Relay': '' }"),
  M('a count that is not one integer is accepted', "|| !Number.isInteger(b.results[0].n)) throw new Error(`${what}: not exactly one integer count`);", ") throw new Error(`${what}: not exactly one integer count`);"),
  M('a read that answers no results array is accepted', "if (!Array.isArray(b.results)) throw new Error(`${what} did not answer a results array`);", ""),
];
let bad = 0;
const problems = [];
function runWith(text) {
  fs.writeFileSync(MUT, text);
  const parse = spawnSync(process.execPath, ['--check', MUT], { encoding: 'utf8' });
  if (parse.status !== 0) return { invalid: true, detail: (parse.stderr ?? '').split('\n').slice(0, 3).join(' | ') };
  const r = spawnSync(process.execPath, ['--no-warnings', MUT, '--self-test'], { encoding: 'utf8', timeout: 90000 });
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
