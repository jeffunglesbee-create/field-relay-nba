#!/usr/bin/env node
// Mutation harness for scripts/apply-cross-date-stub-fill-delete.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test, and
// must turn it red. Unique anchors, a parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. This script WRITES a value and then deletes a row: every refusal it
// makes is a claim the self-test must be able to fail, and a mutant caught only by a crash is reported as such. The statements are run for real (node:sqlite) by the self-test, so a mutant of
// the SQL text is caught by the database, not by a regex. The first two tiers' helpers it imports (liveDeps, checkAll, evidenceProblems) are mutated by their own harnesses.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 153;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'apply-cross-date-stub-fill-delete.mjs');
const MUT = path.join(dir, '.mutant-apply-cross-date-stub-fill-delete.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const FILTER = "const rows = record.rows.filter((r) => r.table === TABLE && r.action === ACTION && r.relation === RELATION);";
const ORIENT = "if (resolveTeamKey(stub.home) !== resolveTeamKey(twin.home) || resolveTeamKey(stub.away) !== resolveTeamKey(twin.away)) p.push(";
const PROBLEMS = "const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results)];";
const MUTANTS = [
  // ---- the anchor: which rows, how many, which values
  M('the count is 3', "export const EXPECT = 4;", "export const EXPECT = 3;"),
  M('the count is 5', "export const EXPECT = 4;", "export const EXPECT = 5;"),
  M('the tier is the after-utc relation', "export const RELATION = 'before';", "export const RELATION = 'after-utc';"),
  M('the tier is the DELETE action', "export const ACTION = 'FILL-THEN-DELETE';", "export const ACTION = 'DELETE';"),
  M('the filled column is closing_odds', "export const FILL_COLUMN = 'opening_odds';", "export const FILL_COLUMN = 'closing_odds';"),
  M('a pinned moneyline number is off by one (chi-clt)', "'2026-07-31-mls-chi-clt': { captured_at: '2026-07-31T10:00:24.179Z', moneyline: { home: -190, away: 390 } },", "'2026-07-31-mls-chi-clt': { captured_at: '2026-07-31T10:00:24.179Z', moneyline: { home: -191, away: 390 } },"),
  M('a pinned moneyline number is off by one (rbny-orl)', "moneyline: { home: 110, away: 185 } },", "moneyline: { home: 111, away: 185 } },"),
  M('a pinned moneyline number is off by one (skc-hou)', "moneyline: { home: 200, away: 120 } },", "moneyline: { home: 200, away: 121 } },"),
  M('a pinned draw price is off by one (sea-rbny)', "moneyline: { home: -115, away: 250, draw: 280 } },", "moneyline: { home: -115, away: 250, draw: 281 } },"),
  M('a pinned draw price is missing (sea-rbny)', "moneyline: { home: -115, away: 250, draw: 280 } },", "moneyline: { home: -115, away: 250 } },"),
  M('a pinned captured_at is a millisecond off (sea-rbny)', "'2026-09-04-mls-sea-rbny': { captured_at: '2026-09-04T10:01:04.970Z',", "'2026-09-04-mls-sea-rbny': { captured_at: '2026-09-04T10:01:04.971Z',"),
  M('a pinned captured_at is a millisecond off (chi-clt)', "'2026-07-31-mls-chi-clt': { captured_at: '2026-07-31T10:00:24.179Z',", "'2026-07-31-mls-chi-clt': { captured_at: '2026-07-31T10:00:24.178Z',"),
  M('the record need not say wrote_nothing', "  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');\n", ''),
  M('the record may be for another sport', "  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);\n", ''),
  M('the record may hold any number of rows', "  if (rows.length !== EXPECT) throw new Error(`the approved record holds ${rows.length} rows of this tier, ${EXPECT} expected`);\n", ''),
  M('repeated stub ids are accepted', "  if (new Set(ids).size !== ids.length) throw new Error('the approved stub ids are not distinct');\n", ''),
  M('two stubs may share one twin', "  if (new Set(rows.map((r) => r.twin)).size !== rows.length) throw new Error('two approved stubs share one twin, which this step does not resolve');\n", ''),
  M('a stub id need not be plain', "typeof r.stub !== 'string' || !ID_OK.test(r.stub)", "false"),
  M('a twin id need not be plain', "typeof r.twin !== 'string' || !ID_BOUND.test(r.twin)", "false"),
  M('a twin may be in another table', "if (r.twin_table !== TABLE) throw new Error(", "if (false) throw new Error("),
  M('a fill of another column is accepted', "if (JSON.stringify(r.fill) !== JSON.stringify([FILL_COLUMN])) throw new Error(", "if (false) throw new Error("),
  M('a stub with no pin is accepted', "if (PINNED[r.stub] === undefined) throw new Error(", "if (false) throw new Error("),
  M('the filter takes any table', FILTER, FILTER.replace("r.table === TABLE && ", '')),
  M('the filter takes any action', FILTER, FILTER.replace(" && r.action === ACTION", '')),
  M('the filter takes any relation', FILTER, FILTER.replace(" && r.relation === RELATION", '')),
  // ---- snapshots
  M('an empty string is a snapshot candidate', "if (typeof raw !== 'string' || raw === '') return", "if (typeof raw !== 'string') return"),
  M('a non-string is a snapshot candidate', "if (typeof raw !== 'string' || raw === '') return", "if (raw === '') return"),
  M('text that is not JSON passes', "catch { return { obj: null, problems: ['opening_odds is not JSON'] }; }", "catch { return { obj: {}, problems: [] }; }"),
  M('an array is a snapshot', "if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {", "if (obj === null || typeof obj !== 'object') return {"),
  M('null is a snapshot', "if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {", "if (typeof obj !== 'object' || Array.isArray(obj)) return {"),
  M('a number is a snapshot', "if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {", "if (obj === null || Array.isArray(obj)) return {"),
  M('a numeric captured_at is readable', "typeof obj.captured_at !== 'string' || !Number.isFinite(Date.parse(obj.captured_at))", "!Number.isFinite(Date.parse(obj.captured_at))"),
  M('an unparseable captured_at is readable', "typeof obj.captured_at !== 'string' || !Number.isFinite(Date.parse(obj.captured_at))", "typeof obj.captured_at !== 'string'"),
  M('a null moneyline is a moneyline', "obj.moneyline === null || typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)", "typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)"),
  M('a moneyline that is an array is a moneyline', "obj.moneyline === null || typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)", "obj.moneyline === null || typeof obj.moneyline !== 'object'"),
  M('a moneyline that is a number is a moneyline', "obj.moneyline === null || typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)", "obj.moneyline === null || Array.isArray(obj.moneyline)"),
  M('a moneyline with fewer keys matches', "return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);", "return ka.every((k, i) => k === kb[i] && a[k] === b[k]);"),
  M('a moneyline with other prices matches', "return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);", "return ka.length === kb.length && ka.every((k, i) => k === kb[i]);"),
  M('a snapshot with problems can match', "return s.problems.length === 0 && s.obj.captured_at === pin.captured_at", "return s.obj !== null && s.obj.captured_at === pin.captured_at"),
  M('a snapshot taken at another time can match', "&& s.obj.captured_at === pin.captured_at && sameMoney(", "&& sameMoney("),
  M('a snapshot with other prices can match', "&& sameMoney(s.obj.moneyline, pin.moneyline);", "&& true;"),
  // ---- the two statements' builders
  M('a fill is built for a twin id that is not plain', "if (typeof twinId !== 'string' || !ID_BOUND.test(twinId)) throw", "if (false) throw"),
  M('a fill is built from a value that is not a snapshot', "if (s.problems.length > 0) throw new Error(`refusing to build a fill", "if (false) throw new Error(`refusing to build a fill"),
  M('a fill binds the twin first', "return { sql: FILL_SQL, params: [value, twinId] };", "return { sql: FILL_SQL, params: [twinId, value] };"),
  M('a DELETE is built for ids that are not plain', "for (const id of [stubId, twinId]) if (typeof id !== 'string' || !ID_BOUND.test(id)) throw", "for (const id of [stubId, twinId]) if (false) throw"),
  M('a DELETE checks only the stub id', "for (const id of [stubId, twinId]) if (typeof id", "for (const id of [stubId]) if (typeof id"),
  M('a DELETE binds the twin first', "return { sql: DELETE_SQL, params: [stubId, twinId] };", "return { sql: DELETE_SQL, params: [twinId, stubId] };"),
  // ---- the SQL text, which the self-test runs for real
  M('the fill does not repeat the sport', "WHERE id = ? AND sport = '${SPORT_LABEL}' AND (${FILL_COLUMN} IS NULL OR ${FILL_COLUMN} = '') AND espn_event_id IS NOT NULL", "WHERE id = ? AND (${FILL_COLUMN} IS NULL OR ${FILL_COLUMN} = '') AND espn_event_id IS NOT NULL"),
  M('the fill overwrites a twin that holds a value', "AND (${FILL_COLUMN} IS NULL OR ${FILL_COLUMN} = '') AND espn_event_id IS NOT NULL", "AND espn_event_id IS NOT NULL"),
  M('the fill leaves an empty-string twin alone', "AND (${FILL_COLUMN} IS NULL OR ${FILL_COLUMN} = '') AND espn_event_id IS NOT NULL", "AND ${FILL_COLUMN} IS NULL AND espn_event_id IS NOT NULL"),
  M('the fill does not demand an ESPN id on the twin', "AND espn_event_id IS NOT NULL AND espn_event_id <> ''`;", "`;"),
  M('the fill accepts an empty-string ESPN id', "AND espn_event_id IS NOT NULL AND espn_event_id <> ''`;", "AND espn_event_id IS NOT NULL`;"),
  M('the DELETE does not repeat the sport', "DELETE FROM ${TABLE} WHERE id = ? AND sport = '${SPORT_LABEL}' AND (espn_event_id IS NULL", "DELETE FROM ${TABLE} WHERE id = ? AND (espn_event_id IS NULL"),
  M('the DELETE takes a row that has an ESPN id', "AND (espn_event_id IS NULL OR espn_event_id = '') AND ${FILL_COLUMN} IS NOT NULL", "AND ${FILL_COLUMN} IS NOT NULL"),
  M('the DELETE takes a stub with no odds', "AND ${FILL_COLUMN} IS NOT NULL AND ${FILL_COLUMN} <> '' AND EXISTS", "AND EXISTS"),
  M('the DELETE does not look at the twin at all', "AND EXISTS (SELECT 1 FROM ${TABLE} AS t WHERE t.id = ? AND t.sport = '${SPORT_LABEL}' AND t.${FILL_COLUMN} = ${TABLE}.${FILL_COLUMN}) ${NONE}`;", "${NONE}`;"),
  M('the DELETE does not name the twin', "AS t WHERE t.id = ? AND t.sport = '${SPORT_LABEL}' AND t.${FILL_COLUMN} = ${TABLE}.${FILL_COLUMN}", "AS t WHERE t.sport = '${SPORT_LABEL}' AND t.${FILL_COLUMN} = ${TABLE}.${FILL_COLUMN}"),
  M('the DELETE does not demand the twin be MLS', "AS t WHERE t.id = ? AND t.sport = '${SPORT_LABEL}' AND t.${FILL_COLUMN} =", "AS t WHERE t.id = ? AND t.${FILL_COLUMN} ="),
  M('the DELETE does not demand identical odds on the twin', "AND t.${FILL_COLUMN} = ${TABLE}.${FILL_COLUMN}) ${NONE}", "AND t.${FILL_COLUMN} IS NOT NULL) ${NONE}"),
  M('the DELETE ignores briefs', "const NONE = BLOCKING.map(", "const NONE = BLOCKING.filter((x) => x !== 'briefs').map("),
  M('the DELETE ignores odds_history', "const NONE = BLOCKING.map(", "const NONE = BLOCKING.filter((x) => x !== 'odds_history').map("),
  M('the DELETE ignores game_thread_notes', "const NONE = BLOCKING.map(", "const NONE = BLOCKING.filter((x) => x !== 'game_thread_notes').map("),
  // ---- one pair against the live rows
  M('a missing twin is not a problem', "problems: [`${a.stub}: its twin ${a.twin} was not read back`] };", "problems: [] };"),
  M('a twin of another sport passes', "if (twin.sport !== SPORT_LABEL) p.push(", "if (false) p.push("),
  M('a twin with no ESPN id passes', "if (!has(twin.espn_event_id)) p.push(", "if (false) p.push("),
  M('a gone stub with any snapshot on the twin is DONE', "if (typeof tv === 'string' && matchesPin(tv, pin)) return { state: 'DONE'", "if (typeof tv === 'string') return { state: 'DONE'"),
  M('a gone stub with an empty twin is not a loss', "    p.push(`${a.stub}: the stub is gone and its twin does not hold", "    void (`${a.stub}: the stub is gone and its twin does not hold"),
  M('a stub with an ESPN id passes', "if (has(stub.espn_event_id)) p.push(", "if (false) p.push("),
  M('a stub of another sport passes', "if (stub.sport !== SPORT_LABEL) p.push(", "if (false) p.push("),
  M('a snapshot that is not a snapshot is not reported', "p.push(...snap.problems.map((x) => `${a.stub}: the stub's ${x}`))", "p.push()"),
  M('a snapshot that is not the approved one passes', "if (!matchesPin(stub[FILL_COLUMN], pin)) p.push(", "if (false) p.push("),
  M('a snapshot captured after kickoff passes', "if (mark.verified !== true) p.push(", "if (false) p.push("),
  M('kickoff is read from the stub, which has none', "kickoffMark(snap.obj.captured_at, twin.start_time)", "kickoffMark(snap.obj.captured_at, stub.start_time)"),
  M('home and away may be the wrong way round', ORIENT, ORIENT.replace(/^if \(.*\) p\.push\($/, "if (false) p.push(")),
  M('only the home side is compared', ORIENT, ORIENT.replace(" || resolveTeamKey(stub.away) !== resolveTeamKey(twin.away)", '')),
  M('only the away side is compared', ORIENT, ORIENT.replace("resolveTeamKey(stub.home) !== resolveTeamKey(twin.home) || ", '')),
  M('an empty-string twin is not empty', "if (tv === null || tv === undefined || tv === '') state = 'FILL';", "if (tv === null || tv === undefined) state = 'FILL';"),
  M('any non-empty twin is FILLED', "else if (tv === stub[FILL_COLUMN]) state = 'FILLED';", "else if (tv !== null) state = 'FILLED';"),
  M('a twin holding a different value is not reported', "else p.push(`${a.stub}: its twin already holds a different opening_odds", "else void (`${a.stub}: its twin already holds a different opening_odds"),
  // ---- the planner's verdict, live
  M('pairs that are done are looked up in the plan', "    if (state !== 'FILL' && state !== 'FILLED') continue;\n", ''),
  M('a stub missing from the live plan passes', "    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }", "    if (r === undefined) { continue; }"),
  M('a filled pair is expected to be FILL-THEN-DELETE again', "const want = state === 'FILL' ? ACTION : 'DELETE';", "const want = ACTION;"),
  M('a live HOLD or another action passes', "if (r.action !== want) p.push(", "if (false) p.push("),
  M('a live fill of more than opening_odds passes', "if (state === 'FILL' && JSON.stringify(r.fill) !== JSON.stringify([FILL_COLUMN])) p.push(", "if (false) p.push("),
  M('a live relation that moved passes', "if (r.relation !== RELATION) p.push(", "if (false) p.push("),
  M('a live twin that changed passes', "if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(", "if (r.twin_table !== TABLE) p.push("),
  M('a live twin in another table passes', "if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(", "if (r.twin !== a.twin) p.push("),
  M('a moved stub date passes', "if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "if (r.twin_date !== a.twin_date) p.push("),
  M('a moved twin date passes', "if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "if (r.stub_date !== a.stub_date) p.push("),
  M('a postseason row stands in for the stub', "new Map(live.rows.filter((r) => r.table === TABLE).map((r) => [r.stub, r]))", "new Map(live.rows.map((r) => [r.stub, r]))"),
  // ---- the run
  M('apply needs no confirmed count', "if (mode === 'apply' && confirm !== String(EXPECT)) return refused(", "if (false) return refused("),
  M('apply takes any confirmation', "confirm !== String(EXPECT)", "!confirm"),
  M('a state problem does not refuse the run', "if (stateProblems.length > 0) return refused(", "if (false) return refused("),
  M('an applied archive is not recognised', "  if (present.length === 0) {", "  if (false) {"),
  M('a plan or evidence problem does not refuse the run', "if (problems.length > 0) return refused(", "if (false) return refused("),
  M('the planner\'s verdict is not consulted', PROBLEMS, "const problems = [...evidenceProblems(presentApproved, results)];"),
  M('the evidence is not consulted', PROBLEMS, "const problems = [...planProblems(states, live)];"),
  M('a reference that appeared does not refuse', "const blocked = BLOCKING.filter((t) => refsBefore[t] !== 0);", "const blocked = BLOCKING.filter((t) => refsBefore[t] > 999);"),
  M('the backup is never written', "if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts:", "if (backupPath !== undefined && false) fs.writeFileSync(backupPath, JSON.stringify({ ts:"),
  M('the backup holds the stubs as the twins', "stubs: stubRows, twins: twinRows }, null, 2));", "stubs: stubRows, twins: stubRows }, null, 2));"),
  M('plan mode writes', "  if (mode === 'plan') {\n    lines.push(`plan only:", "  if (mode === 'plan' && false) {\n    lines.push(`plan only:"),
  M('only pairs that need a fill are written', "const present = states.filter((s) => s.state === 'FILL' || s.state === 'FILLED');", "const present = states.filter((s) => s.state === 'FILL');"),
  M('the evidence is read for gone stubs too', "const results = await deps.evidence(presentApproved);", "const results = await deps.evidence(approved);"),
  M('a filled pair is filled again', "    if (state === 'FILL') {\n      const changes", "    if (true) {\n      const changes"),
  M('a fill that changed no row is accepted', "if (changes !== 1) return failed(`the fill of", "if (false) return failed(`the fill of"),
  M('a twin that vanished after the fill is accepted', "if (twinNow === undefined) return failed(", "if (false) return failed("),
  M('a twin without the stub\'s odds after the fill is accepted', "if (twinNow[FILL_COLUMN] !== stub[FILL_COLUMN]) return failed(", "if (false) return failed("),
  M('a twin that changed in another column is accepted', "if (withoutFill(twinNow) !== withoutFill(twinBefore)) return failed(", "if (false) return failed("),
  M('the twin is not compared to what was read first', "const withoutFill = (row) => { const { [FILL_COLUMN]: _gone, ...rest } = row; return stable(rest); };", "const withoutFill = (row) => '';"),
  M('a DELETE that changed no row is accepted', "if (changes !== 1) return failed(`the DELETE of", "if (false) return failed(`the DELETE of"),
  M('a stub that is still there is accepted', "if ((await deps.existing([a.stub])).size !== 0) return failed(", "if (false) return failed("),
  M('a twin that changed during the DELETE is accepted', "if (twinAfter === undefined || stable(twinAfter) !== stable(twinNow)) return failed(", "if (false) return failed("),
  M('the MLS count is not checked', "if (sportAfter !== sportBefore - deleted) return failed(", "if (false) return failed("),
  M('the reference counts are not read again', "const refsAfter = await deps.refCounts(presentIds);", "const refsAfter = refsBefore;"),
  M('the twin ids are read as stub ids', "const twinIds = approved.map((r) => r.twin);", "const twinIds = approved.map((r) => r.stub);"),
  // ---- the write layer and the live wiring
  M('the write accepts any number of params', "q.params.length === 2 && q.params.every", "q.params.every"),
  M('the write accepts a fill by prefix', "const okFill = q.sql === FILL_SQL && two", "const okFill = q.sql.startsWith('UPDATE') && two"),
  M('the write accepts a DELETE by prefix', "const okDelete = q.sql === DELETE_SQL && two", "const okDelete = q.sql.startsWith('DELETE') && two"),
  M('the write sends a fill whose value is not a snapshot', "snapshotOf(q.params[0]).problems.length === 0 && plain(q.params[1]);", "plain(q.params[1]);"),
  M('the write sends a fill whose twin id is not plain', "snapshotOf(q.params[0]).problems.length === 0 && plain(q.params[1]);", "snapshotOf(q.params[0]).problems.length === 0;"),
  M('the write sends a DELETE whose stub id is not plain', "const okDelete = q.sql === DELETE_SQL && two && plain(q.params[0]) && plain(q.params[1]);", "const okDelete = q.sql === DELETE_SQL && two && plain(q.params[1]);"),
  M('the write sends a DELETE whose twin id is not plain', "const okDelete = q.sql === DELETE_SQL && two && plain(q.params[0]) && plain(q.params[1]);", "const okDelete = q.sql === DELETE_SQL && two && plain(q.params[0]);"),
  M('the write takes a missing change count as zero', "if (!Number.isInteger(changes)) throw new Error('the write did not answer an integer change count');", ""),
  M('the call ignores a failed answer', "if (r.status !== 200 || body.success === false || body.ok === false) throw", "if (false) throw"),
  M('the call sends no secret', "headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000)", "headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000)"),
  M('the call is not a POST', "const r = await fetch(`${relay}/d1/execute`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000) });", "const r = await fetch(`${relay}/d1/execute`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000) });"),
  M('the evidence is read for the stub as the twin', "twin: a.twin, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to)", "twin: a.stub, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to)"),
  M('the evidence window bounds are swapped', "(table, from, to) => readWindow(relay, secret, table, from, to))).results,", "(table, from, to) => readWindow(relay, secret, table, to, from))).results,"),
  M('the live deps lose the earlier tiers\' reads', "  return {\n    ...liveDeps(relay, secret),\n", "  return {\n"),
  M('the DELETE goes through the first tier\'s write', "    del: (q) => write(relay, secret, q),\n", ""),
];
let bad = 0;
const problems = [];
function runWith(text) {
  fs.writeFileSync(MUT, text);
  const parse = spawnSync(process.execPath, ['--check', MUT], { encoding: 'utf8' });
  if (parse.status !== 0) return { invalid: true, detail: (parse.stderr ?? '').split('\n').slice(0, 3).join(' | ') };
  const r = spawnSync(process.execPath, ['--no-warnings', MUT, '--self-test'], { encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}
try {
  const clean = runWith(src);
  const m = clean.invalid ? null : /^ok (\d+) assertions/m.exec(clean.out);
  if (clean.invalid || clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out ? clean.out.slice(0, 300) : clean.detail}`); }
  let caught = 0, crashed = 0;
  for (const mu of MUTANTS) {
    const count = src.split(mu.anchor).length - 1;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times, not once`); process.exitCode = 2; throw new Error('anchor'); }
    const mutated = src.replace(mu.anchor, () => mu.replacement);
    if (mutated === src) { console.error(`mutant "${mu.name}" did not change the text`); process.exitCode = 2; throw new Error('noop'); }
    const r = runWith(mutated);
    if (r.invalid) { console.error(`mutant "${mu.name}" does not parse: ${r.detail}`); process.exitCode = 2; throw new Error('parse'); }
    const byAssertion = /^FAIL /m.test(r.out ?? '');
    if (r.status !== 0) { caught++; if (!byAssertion) crashed++; console.log(`CAUGHT   ${mu.name}${byAssertion ? '' : '   (by a crash, not an assertion)'}`); } else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
  }
  console.log(`\n${caught} of ${MUTANTS.length} mutations caught (${crashed} by a crash rather than an assertion); control ${clean.status === 0 ? 'ok' : 'FAILED'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
} catch (e) {
  if (process.exitCode !== 2) { console.error(e && e.stack ? e.stack : e); process.exitCode = 1; }
} finally {
  try { fs.unlinkSync(MUT); } catch (_) {
    // catch-ok: the mutant file is absent when the run stopped before it wrote one
  }
}
if (bad) { console.log(problems.join('\n')); process.exitCode = 1; }
