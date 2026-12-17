#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-drama-missing-sport-filter.mjs.
 *
 * Each mutation changes ONE thing in a copy of src/index.js (the filter, the column it reads, its direction, its case, the binding, the
 * refusal of a bad list and each of its limits, the order, the NULL-final condition, the failure answer, the D1 call site) and aims the
 * check at the copy through INDEX_SRC. The check must go red for every one. A mutant counts as CAUGHT only when an assertion failed
 * ("N of M passed." with N < M and a FAIL line): a crash or a syntax error proves nothing about what the check asserts and is reported as
 * a harness error. A mutation whose anchor is missing or not unique applies NOTHING, so each fails the harness by name instead of
 * passing quietly. A mutation may carry several edits; every anchor of every edit must occur exactly once in the original.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';

const INDEX = 'src/index.js';
const original = readFileSync(INDEX, 'utf8');
const born = [];
const place = (text, tag) => {
  const p = join(dirname(INDEX), `.mutant-${tag}-${Math.random().toString(36).slice(2, 8)}.js`);
  writeFileSync(p, text); born.push(p); return resolve(p);
};
process.on('exit', () => { for (const p of born) rmSync(p, { force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

// ['pass' | 'red' (an assertion failed) | 'error' (anything else), the names of the assertions that failed].
const run = (indexSrc) => {
  let out = '', code = 0;
  try {
    out = execFileSync(process.execPath, ['scripts/check-drama-missing-sport-filter.mjs'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, INDEX_SRC: indexSrc } });
  } catch (e) { out = String(e.stdout === undefined ? '' : e.stdout); code = e.status === undefined ? 1 : e.status; }
  const failed = [...out.matchAll(/^FAIL  (\S+)(?: (\S+ \S+))?/gm)].map(([, a, b]) => (a === 'C' ? `C(${b})` : a === 'fixture:' ? 'fixture' : a));
  const m = /^(\d+) of (\d+) passed\.$/m.exec(out);
  if (code === 0) return [m && m[1] === m[2] ? 'pass' : 'error', failed];
  return [m && Number(m[1]) < Number(m[2]) && /^FAIL  /m.test(out) ? 'red' : 'error', failed];
};

if (run(resolve(INDEX))[0] !== 'pass') { console.log('FAIL: the check is already red on clean source.'); process.exit(1); }
if (run(place(original, 'control'))[0] !== 'pass') {
  console.log('FAIL: an UNMUTATED copy at the mutant location is red, so no verdict below would mean anything.');
  process.exit(1);
}
console.log('baseline: the check passes on current source and on an unmutated copy at the mutant location\n');

// The text of the handler in src/index.js, one anchor per thing a mutant changes.
const LIMIT = "const limit = Math.min(20, parseInt(url.searchParams.get('limit')) || 5);\n                // ?sport=A,B";
const LABELS = "const _sportLabels = _sportParams.length === 0 ? [] : _sportParams[0].split(',');";
const TWICE = "_sportParams.length > 1 || ";
const MANY = "_sportLabels.length > 40";
const SOME = "_sportLabels.some((label) => label === '' || label !== label.trim() || label.length > 64)";
const REFUSE_RET = "return new Response(JSON.stringify({ ok: false, error: '?sport= must be given once";
const REFUSE_TAIL = "with no leading or trailing whitespace' }),\n                        { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } });";
const CLAUSE = "const _sportClause = _sportParams.length === 0 ? '' : ` AND sport IN (${_sportLabels.map(() => '?').join(',')})`;";
const CLAUSE_HEAD = " AND sport IN (${_sportLabels.map(";
const CLAUSE_GUARD = "const _sportClause = _sportParams.length === 0 ? '' : ";
const MARKS = "_sportLabels.map(() => '?').join(',')";
const BIND = ").bind(..._sportLabels, limit);";
const WHERE = "WHERE drama_peak IS NULL AND home_score IS NOT NULL${_sportClause}";
const ORDER = "WHERE drama_peak IS NULL AND home_score IS NOT NULL${_sportClause}\n                     ORDER BY date DESC";
const SELECT = "home_score, away_score,\n                            espn_event_id\n                     FROM regular_season_games\n                     WHERE drama_peak IS NULL AND home_score IS NOT NULL${_sportClause}";
const ROWS_ERR = "const rows = await d1AllOrError(_dramaMissingStmt, 'drama-missing');\n                if (rows.error) return d1FailureResponse(rows.error);";
const SITE = "d1AllOrError(_dramaMissingStmt, 'drama-missing')";

// [name, [[anchor, replacement], ...]]
const MUTANTS = [
  ['S1 the filter is ignored (no clause, no labels bound)', [[CLAUSE, "const _sportClause = '';"], [BIND, ").bind(limit);"]]],
  ['S2 the filter reads the league column, not the sport', [[CLAUSE_HEAD, " AND league IN (${_sportLabels.map("]]],
  ['S3 the filter is inverted: every sport but the ones asked for', [[CLAUSE_HEAD, " AND sport NOT IN (${_sportLabels.map("]]],
  ['S4 the labels are written into the SQL text, not bound', [[CLAUSE, "const _sportClause = _sportParams.length === 0 ? '' : ` AND sport IN (${_sportLabels.map((l) => \"'\" + l + \"'\").join(',')})`;"], [BIND, ").bind(limit);"]]],
  ['S5 the cap of 20 is raised to 200', [[LIMIT, LIMIT.replace('Math.min(20,', 'Math.min(200,')]]],
  ['S6 an empty element (and so an empty ?sport=) is accepted', [[SOME, SOME.replace("label === '' || ", '')]]],
  ['S7 a label with leading or trailing whitespace is accepted', [[SOME, SOME.replace('label !== label.trim() || ', '')]]],
  ['S8 a label may be any length', [[SOME, SOME.replace(' || label.length > 64', '')]]],
  ['S9 the longest label is 63 characters', [[SOME, SOME.replace('label.length > 64', 'label.length >= 64')]]],
  ['S10 the longest label is 65 characters', [[SOME, SOME.replace('label.length > 64', 'label.length > 65')]]],
  ['S11 a list may be any length', [[MANY, 'false']]],
  ['S12 the longest list is 39 labels', [[MANY, '_sportLabels.length > 39']]],
  ['S13 the longest list is 41 labels', [[MANY, '_sportLabels.length > 41']]],
  ['S14 sport given twice is accepted (the first is used)', [[TWICE, '']]],
  ['S15 the refusal is built but not returned', [[REFUSE_RET, REFUSE_RET.replace('return new', 'void new')]]],
  ['S16 the refusal answers 200', [[REFUSE_TAIL, REFUSE_TAIL.replace('status: 400', 'status: 200')]]],
  ['S17 the refusal has no CORS headers', [[REFUSE_TAIL, REFUSE_TAIL.replace("...CORS, ", '')]]],
  ['S18 the refusal does not name the parameter', [[REFUSE_RET, REFUSE_RET.replace("'?sport= must", "'the filter must")]]],
  ['S19 the clause is added even when there is no sport', [[CLAUSE_GUARD, 'const _sportClause = ']]],
  ['S20 the limit is bound before the labels', [[BIND, ').bind(limit, ..._sportLabels);']]],
  ['S21 the labels are trimmed instead of refused', [[LABELS, LABELS.replace(".split(',')", ".split(',').map((label) => label.trim())")]]],
  ['S22 the match is case-insensitive', [[LABELS, LABELS.replace(".split(',')", ".split(',').map((label) => label.toLowerCase())")], [CLAUSE_HEAD, " AND lower(sport) IN (${_sportLabels.map("]]],
  ['S23 the placeholder list is one short', [[MARKS, '_sportLabels.slice(1).map(() => \'?\').join(\',\')']]],
  ['S24 the order is oldest first', [[ORDER, ORDER.replace('DESC', 'ASC')]]],
  ['S25 a row with no final score is listed', [[WHERE, 'WHERE drama_peak IS NULL${_sportClause}']]],
  ['S26 a row that has a drama_peak is listed', [[WHERE, 'WHERE home_score IS NOT NULL${_sportClause}']]],
  ['S27 a failed D1 read is not checked (the answer is a 200 with games null)', [[ROWS_ERR, ROWS_ERR.split('\n')[0]]]],
  ['S28 the D1 call is labelled for another route', [[SITE, "d1AllOrError(_dramaMissingStmt, 'drama-gaps')"]]],
  ['S29 a second D1 call is labelled drama-missing', [[ROWS_ERR, ROWS_ERR + "\n                const _again = await d1AllOrError(_dramaMissingStmt, 'drama-missing');"]]],
  ['S30 the separator is not a comma', [[LABELS, LABELS.replace(".split(',')", ".split(';')")]]],
  ['S31 the row loses espn_event_id (the field the client\'s fetch needs)', [[SELECT, SELECT.replace(",\n                            espn_event_id", '')]]],
  ['S32 the answer echoes nothing but gains a key', [["JSON.stringify({ ok: true, games: rows.results })", "JSON.stringify({ ok: true, games: rows.results, n: rows.results.length })"]]],
];

let missed = 0, nothing = 0, errored = 0;
for (const [name, edits] of MUTANTS) {
  const bad = edits.filter(([anchor]) => original.split(anchor).length - 1 !== 1);
  if (bad.length) {
    nothing++;
    console.log(`NOTHING MUTATED  ${name}\n        an anchor occurs ${original.split(bad[0][0]).length - 1} times in ${INDEX}, not once: ${JSON.stringify(bad[0][0].slice(0, 90))}`);
    continue;
  }
  let text = original;
  for (const [anchor, repl] of edits) text = text.replace(anchor, () => repl);
  if (text === original) { nothing++; console.log(`NOTHING MUTATED  ${name}`); continue; }
  const [verdict, failed] = run(place(text, name.split(' ')[0]));
  const label = verdict === 'red' ? 'CAUGHT    ' : verdict === 'pass' ? 'NOT CAUGHT' : 'HARNESS ERROR (no assertion failed; a crash is not a catch)';
  const byList = [...new Set(failed)];
  console.log(`${label}  ${name}${verdict === 'red' ? `\n            red: ${byList.length} of the check's assertions: ${byList.slice(0, 12).join(' ')}${byList.length > 12 ? ' ...' : ''}` : ''}`);
  if (verdict === 'pass') missed++;
  if (verdict === 'error') errored++;
}
const caughtN = MUTANTS.length - missed - nothing - errored;
console.log(`\nmutations: ${caughtN} of ${MUTANTS.length} caught${missed ? `, ${missed} SURVIVED` : ''}${errored ? `, ${errored} harness error(s)` : ''}${nothing ? `, ${nothing} not applied` : ''}`);
console.log('COVERAGE: the filter (ignored, inverted, its column, its case, the labels bound or written into the SQL, the placeholder count, the binding order, the separator), each limit of the list (empty element, whitespace, 64 characters, 40 labels, given twice, trimmed instead of refused), the refusal (not returned, its status, its CORS headers, its naming of ?sport=), the clause with no sport, the cap of 20, the order, the NULL-final condition, the failure answer, the D1 call site and its label, the row shape and the answer\'s keys, mutated in a copy of src/index.js.');
console.log('NOT mutated here: the other readers of the table (/archive/score-missing, /archive/drama/*) and the client that sends the filter (jubilant-bassoon runDramaBackfillDiscovery): this check proves the route over one fixture world with decoys, not every archive row.');
process.exit(missed || nothing || errored ? 1 : 0);
