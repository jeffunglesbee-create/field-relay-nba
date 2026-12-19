#!/usr/bin/env node
// Mutation harness for scripts/apply-cross-date-stub-history-fill-delete.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test, and
// must turn it red. Unique anchors, a parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. This script WRITES values and then deletes rows: every refusal it
// makes is a claim the self-test must be able to fail, and a mutant caught only by a crash is reported as such. The statements are run for real (node:sqlite) by the self-test, so a mutant of
// the SQL text is caught by the database, not by a regex. The earlier tiers' helpers it imports (liveDeps, checkAll, evidenceProblems) are mutated by their own harnesses.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 215;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'apply-cross-date-stub-history-fill-delete.mjs');
const MUT = path.join(dir, '.mutant-apply-cross-date-stub-history-fill-delete.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M("the count is 7", "export const EXPECT = 8;", "export const EXPECT = 7;"),
  M("the count is 9", "export const EXPECT = 8;", "export const EXPECT = 9;"),
  M("the tier is the after-utc relation", "export const RELATION = 'before';", "export const RELATION = 'after-utc';"),
  M("the recorded action is DELETE", "export const RECORDED_ACTION = 'HOLD';", "export const RECORDED_ACTION = 'DELETE';"),
  M("the recorded reason is another", "export const RECORDED_REASON = 'pointed at by odds_history 1';", "export const RECORDED_REASON = 'pointed at by odds_history 2';"),
  M("a third column may be filled", "export const FILL_COLUMNS = ['closing_odds', 'opening_odds'];", "export const FILL_COLUMNS = ['closing_odds', 'opening_odds', 'venue'];"),
  M("a pinned closing moneyline number is off by one (col-atx)", "\"moneyline\":{\"home\":-145,\"away\":330,\"draw\":300}}'", "\"moneyline\":{\"home\":-146,\"away\":330,\"draw\":300}}'"),
  M("a pinned opening captured_at is a millisecond off (shared draftkings text)", "const O_DK = '\"source\":\"draftkings\",\"captured_at\":\"2026-07-31T10:00:24.179Z\"", "const O_DK = '\"source\":\"draftkings\",\"captured_at\":\"2026-07-31T10:00:24.180Z\""),
  M("a pinned opening moneyline is off by one (col-atx)", "\"moneyline\":{\"home\":-140,\"away\":310}}`", "\"moneyline\":{\"home\":-140,\"away\":311}}`"),
  M("a pinned opening moneyline is off by one (min-sd)", "\"moneyline\":{\"home\":-105,\"away\":220}}`", "\"moneyline\":{\"home\":-105,\"away\":221}}`"),
  M("a pinned closing source is another (dc-nsh)", "{\"source\":\"betmgm\",\"captured_at\":\"2026-07-31T23:54:53Z\",\"moneyline\":{\"home\":190,\"away\":125,\"draw\":250}", "{\"source\":\"fanduel\",\"captured_at\":\"2026-07-31T23:54:53Z\",\"moneyline\":{\"home\":190,\"away\":125,\"draw\":250}"),
  M("a pinned closing total is off by one (por-sea)", "\"moneyline\":{\"home\":115,\"away\":195,\"draw\":270},\"total\":{\"over\":3.5,\"under\":3.5}}'", "\"moneyline\":{\"home\":115,\"away\":195,\"draw\":270},\"total\":{\"over\":3.5,\"under\":3.6}}'"),
  M("a pinned closing draw price is off by one (cin-dc)", "\"moneyline\":{\"home\":-182,\"away\":410,\"draw\":350}", "\"moneyline\":{\"home\":-182,\"away\":410,\"draw\":351}"),
  M("a pinned closing is the stub's opening (cin-clb)", "closing_odds: `{\"source\":\"mybookieag\",\"captured_at\":\"2026-10-17T23:54:37Z\",\"moneyline\":{\"home\":134", "closing_odds: `{\"source\":\"mybookieag\",\"captured_at\":\"2026-10-17T23:54:37Z\",\"moneyline\":{\"home\":135"),
  M("a pinned twin is another (cin-clb)", "twin: 'MLS_2026-10-18_e761889', history:", "twin: 'MLS_2026-10-18_e761890', history:"),
  M("a pinned history snapshot_time is off (col-atx)", "history: { id: '2026-07-31-mls-col-atx_fanduel_close', snapshot_time: '2026-07-31T23:55:14Z' }", "history: { id: '2026-07-31-mls-col-atx_fanduel_close', snapshot_time: '2026-07-31T23:55:15Z' }"),
  M("a pinned history id is off (stl-rsl)", "history: { id: '2026-07-31-mls-stl-rsl_betmgm_close'", "history: { id: '2026-07-31-mls-stl-rsl_betmgm_closed'"),
  M("la-dal loses its opening pin", ", opening_odds: `{${O_DK},\"moneyline\":{\"home\":110,\"away\":195}}`", ""),
  M("a stub is pinned that is not in the record", "'2026-10-17-mls-cin-clb': {\n    twin:", "'2026-10-17-mls-cin-xxx': {\n    twin:"),
  M("the record need not say wrote_nothing", "  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');\n", ""),
  M("the record may be for another sport", "  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);\n", ""),
  M("the record may hold any number of rows", "  if (rows.length !== EXPECT) throw new Error(`the approved record holds ${rows.length} rows of the pinned stubs, ${EXPECT} expected`);\n", ""),
  M("repeated stub ids are accepted", "  if (new Set(ids).size !== ids.length) throw new Error('the approved stub ids are not distinct');\n", ""),
  M("two stubs may share one twin", "  if (new Set(rows.map((r) => r.twin)).size !== rows.length) throw new Error('two approved stubs share one twin, which this step does not resolve');\n", ""),
  M("a twin may be in another table", "if (r.twin_table !== TABLE) throw new Error(", "if (false) throw new Error("),
  M("a twin may be another than the pinned one", "if (r.twin !== PINNED[r.stub].twin) throw new Error(", "if (false) throw new Error("),
  M("a row may be recorded as anything", "if (r.action !== RECORDED_ACTION || r.reason !== RECORDED_REASON) throw new Error(", "if (false) throw new Error("),
  M("the recorded reason is not read", "if (r.action !== RECORDED_ACTION || r.reason !== RECORDED_REASON) throw new Error(", "if (r.action !== RECORDED_ACTION) throw new Error("),
  M("the recorded action is not read", "if (r.action !== RECORDED_ACTION || r.reason !== RECORDED_REASON) throw new Error(", "if (r.reason !== RECORDED_REASON) throw new Error("),
  M("a row may be in another relation", "if (r.relation !== RELATION) throw new Error(`${r.stub}: the approved relation", "if (false) throw new Error(`${r.stub}: the approved relation"),
  M("the references are not read", "if (r.refs === null || typeof r.refs !== 'object' || r.refs.briefs !== 0 || r.refs.game_thread_notes !== 0 || r.refs.odds_history !== 1) throw new Error(", "if (false) throw new Error("),
  M("a brief reference is not read", "r.refs.briefs !== 0 ||", "false ||"),
  M("a game_thread_notes reference is not read", "r.refs.game_thread_notes !== 0 ||", "false ||"),
  M("the odds_history reference may be any number", "|| r.refs.odds_history !== 1) throw new Error(", "|| false) throw new Error("),
  M("a missing refs object is not refused", "if (r.refs === null || typeof r.refs !== 'object' ||", "if ("),
  M("the filter takes any table", "const rows = record.rows.filter((r) => r.table === TABLE && Object.hasOwn(PINNED, r.stub));", "const rows = record.rows.filter((r) => Object.hasOwn(PINNED, r.stub));"),
  M("the filter takes a prototype key", "Object.hasOwn(PINNED, r.stub));", "PINNED[r.stub] !== undefined);"),
  M("an empty string is a snapshot candidate", "if (typeof raw !== 'string' || raw === '') return", "if (typeof raw !== 'string') return"),
  M("a non-string is a snapshot candidate", "if (typeof raw !== 'string' || raw === '') return", "if (raw === '') return"),
  M("text that is not JSON passes", "catch { return { obj: null, problems: ['is not JSON'] }; }", "catch { return { obj: {}, problems: [] }; }"),
  M("an array is a snapshot", "if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {", "if (obj === null || typeof obj !== 'object') return {"),
  M("null is a snapshot", "if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {", "if (typeof obj !== 'object' || Array.isArray(obj)) return {"),
  M("a number is a snapshot", "if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) return {", "if (obj === null || Array.isArray(obj)) return {"),
  M("a numeric captured_at is readable", "typeof obj.captured_at !== 'string' || !Number.isFinite(Date.parse(obj.captured_at))", "!Number.isFinite(Date.parse(obj.captured_at))"),
  M("an unparseable captured_at is readable", "typeof obj.captured_at !== 'string' || !Number.isFinite(Date.parse(obj.captured_at))", "typeof obj.captured_at !== 'string'"),
  M("a null moneyline is a moneyline", "obj.moneyline === null || typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)", "typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)"),
  M("a moneyline that is an array is a moneyline", "obj.moneyline === null || typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)", "obj.moneyline === null || typeof obj.moneyline !== 'object'"),
  M("a moneyline that is a number is a moneyline", "obj.moneyline === null || typeof obj.moneyline !== 'object' || Array.isArray(obj.moneyline)", "obj.moneyline === null || Array.isArray(obj.moneyline)"),
  M("any string matches a pin", "export const matchesPin = (raw, pinned) => typeof raw === 'string' && raw === pinned;", "export const matchesPin = (raw, pinned) => typeof raw === 'string';"),
  M("a string of the pin's length matches it", "export const matchesPin = (raw, pinned) => typeof raw === 'string' && raw === pinned;", "export const matchesPin = (raw, pinned) => typeof raw === 'string' && raw.length === pinned.length;"),
  M("a fill is built for a column that is not a fill column", "if (!FILL_COLUMNS.includes(column)) throw new Error(", "if (false) throw new Error("),
  M("a fill is built for a twin id that is not plain", "if (typeof twinId !== 'string' || !ID_BOUND.test(twinId)) throw new Error('refusing to build a fill", "if (false) throw new Error('refusing to build a fill"),
  M("a fill is built from a value that is not a snapshot", "if (s.problems.length > 0) throw new Error(`refusing to build a fill", "if (false) throw new Error(`refusing to build a fill"),
  M("a fill binds the twin first", "return { sql: FILL_SQL[column], params: [value, twinId] };", "return { sql: FILL_SQL[column], params: [twinId, value] };"),
  M("a DELETE is built for ids that are not plain", "for (const id of [stubId, twinId]) if (typeof id !== 'string' || !ID_BOUND.test(id)) throw", "for (const id of [stubId, twinId]) if (false) throw"),
  M("a DELETE checks only the stub id", "for (const id of [stubId, twinId]) if (typeof id", "for (const id of [stubId]) if (typeof id"),
  M("a DELETE binds the twin first", "return { sql: deleteSql(cols), params: [stubId, twinId] };", "return { sql: deleteSql(cols), params: [twinId, stubId] };"),
  M("deleteSql takes a column set that is not a list", "if (!Array.isArray(cols) || !cols.every(", "if (!cols.every("),
  M("deleteSql takes any column", "FILL_COLUMNS.includes(c) && (i === 0 || cols[i - 1] < c)", "(i === 0 || cols[i - 1] < c)"),
  M("deleteSql takes columns in any order", "FILL_COLUMNS.includes(c) && (i === 0 || cols[i - 1] < c)", "FILL_COLUMNS.includes(c)"),
  M("the fill does not repeat the sport", "WHERE id = ? AND sport = '${SPORT_LABEL}' AND (${c} IS NULL OR ${c} = '') AND espn_event_id IS NOT NULL", "WHERE id = ? AND (${c} IS NULL OR ${c} = '') AND espn_event_id IS NOT NULL"),
  M("the fill overwrites a twin that holds a value", "AND (${c} IS NULL OR ${c} = '') AND espn_event_id IS NOT NULL AND espn_event_id <> ''`", "AND espn_event_id IS NOT NULL AND espn_event_id <> ''`"),
  M("the fill leaves an empty-string twin alone", "AND (${c} IS NULL OR ${c} = '') AND espn_event_id IS NOT NULL AND espn_event_id <> ''`", "AND ${c} IS NULL AND espn_event_id IS NOT NULL AND espn_event_id <> ''`"),
  M("the fill does not demand an ESPN id on the twin", "AND (${c} IS NULL OR ${c} = '') AND espn_event_id IS NOT NULL AND espn_event_id <> ''`", "AND (${c} IS NULL OR ${c} = '')`"),
  M("the fill accepts an empty-string ESPN id", "AND espn_event_id IS NOT NULL AND espn_event_id <> ''`]))", "AND espn_event_id IS NOT NULL`]))"),
  M("the DELETE does not repeat the sport", "DELETE FROM ${TABLE} WHERE id = ? AND sport = '${SPORT_LABEL}' AND (espn_event_id IS NULL", "DELETE FROM ${TABLE} WHERE id = ? AND (espn_event_id IS NULL"),
  M("the DELETE takes a row that has an ESPN id", "AND (espn_event_id IS NULL OR espn_event_id = '')${have}", "${have}"),
  M("the DELETE leaves an empty-string ESPN id alone", "AND (espn_event_id IS NULL OR espn_event_id = '')${have}", "AND espn_event_id IS NULL${have}"),
  M("the DELETE takes a stub whose filled column is empty", "const have = cols.map((c) => ` AND ${c} <> ''`).join('');", "const have = '';"),
  M("the DELETE does not look at the twin at all", "AND EXISTS (SELECT 1 FROM ${TABLE} AS t WHERE t.id = ? AND t.sport = '${SPORT_LABEL}' AND t.espn_event_id IS NOT NULL AND t.espn_event_id <> ''${same}) ${NONE_REF}", "${NONE_REF}"),
  M("the DELETE does not name the twin", "AS t WHERE t.id = ? AND t.sport", "AS t WHERE t.sport"),
  M("the DELETE does not demand the twin be MLS", "AS t WHERE t.id = ? AND t.sport = '${SPORT_LABEL}' AND t.espn_event_id", "AS t WHERE t.id = ? AND t.espn_event_id"),
  M("the DELETE does not demand an ESPN id on the twin", "AND t.espn_event_id IS NOT NULL AND t.espn_event_id <> ''${same})", "${same})"),
  M("the DELETE accepts an empty-string ESPN id on the twin", "AND t.espn_event_id IS NOT NULL AND t.espn_event_id <> ''${same})", "AND t.espn_event_id IS NOT NULL${same})"),
  M("the DELETE does not demand identical blobs on the twin", "const same = cols.map((c) => ` AND t.${c} = ${TABLE}.${c}`).join('');", "const same = '';"),
  M("the DELETE demands only a present blob on the twin", "const same = cols.map((c) => ` AND t.${c} = ${TABLE}.${c}`).join('');", "const same = cols.map((c) => ` AND t.${c} IS NOT NULL`).join('');"),
  M("the DELETE ignores briefs", "const NONE_REF = ['briefs', 'game_thread_notes'].map(", "const NONE_REF = ['game_thread_notes'].map("),
  M("the DELETE ignores game_thread_notes", "const NONE_REF = ['briefs', 'game_thread_notes'].map(", "const NONE_REF = ['briefs'].map("),
  M("the DELETE does not look at odds_history", "const HIST_ONE = `AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) = 1`;", "const HIST_ONE = '';"),
  M("the DELETE takes a stub with two history rows", "WHERE game_id = ${TABLE}.id) = 1`;", "WHERE game_id = ${TABLE}.id) >= 1`;"),
  M("the DELETE takes a stub with no history row", "WHERE game_id = ${TABLE}.id) = 1`;", "WHERE game_id = ${TABLE}.id) >= 0`;"),
  M("the DELETE texts include one the pins do not use", "const DELETE_TEXTS = new Set(Object.keys(PINNED).map((s) => deleteSql(fillOf(s))));", "const DELETE_TEXTS = new Set([...Object.keys(PINNED).map((s) => deleteSql(fillOf(s))), deleteSql([])]);"),
  M("the fill texts are the first column only", "const FILL_TEXTS = new Set(Object.values(PINNED).flatMap((p) => Object.keys(p.values)).map((c) => FILL_SQL[c]));", "const FILL_TEXTS = new Set([FILL_SQL.closing_odds]);"),
  M("the comparison keeps the columns it should leave out", "for (const c of cols) delete copy[c]; return stable(copy);", "return stable(copy);"),
  M("the hours are computed in minutes", "/ 360000) / 10;", "/ 60000) / 10;"),
  M("the hours are not rounded to a tenth", "Math.round((Date.parse(startTime) - Date.parse(capturedAt)) / 360000) / 10;", "(Date.parse(startTime) - Date.parse(capturedAt)) / 3600000;"),
  M("the hours count from kickoff to the capture the wrong way", "(Date.parse(startTime) - Date.parse(capturedAt)) / 360000) / 10;", "(Date.parse(capturedAt) - Date.parse(startTime)) / 360000) / 10;"),
  M("a missing twin is not a problem", "problems: [`${a.stub}: its twin ${a.twin} was not read back`] };", "problems: [] };"),
  M("a twin of another sport passes", "if (twin.sport !== SPORT_LABEL) p.push(", "if (false) p.push("),
  M("a twin with no ESPN id passes", "if (!has(twin.espn_event_id)) p.push(", "if (false) p.push("),
  M("a gone stub with the blobs half there is DONE", "if (lost.length === 0) return { state: 'DONE'", "if (lost.length < cols.length) return { state: 'DONE'"),
  M("a gone stub with nothing on the twin is DONE", "if (lost.length === 0) return { state: 'DONE'", "if (true) return { state: 'DONE'"),
  M("a gone stub is never a loss", "const lost = cols.filter((c) => !matchesPin(twin[c], pin.values[c]));", "const lost = [];"),
  M("a gone stub is a loss only for the first column", "const lost = cols.filter((c) => !matchesPin(twin[c], pin.values[c]));", "const lost = cols.slice(0, 1).filter((c) => !matchesPin(twin[c], pin.values[c]));"),
  M("a loss is not reported", "    p.push(`${a.stub}: the stub is gone and its twin does not hold", "    void (`${a.stub}: the stub is gone and its twin does not hold"),
  M("a stub with an ESPN id passes", "if (has(stub.espn_event_id)) p.push(", "if (false) p.push("),
  M("a stub of another sport passes", "if (stub.sport !== SPORT_LABEL) p.push(", "if (false) p.push("),
  M("only the first column is looked at", "  for (const c of cols) {\n    const snap", "  for (const c of cols.slice(0, 1)) {\n    const snap"),
  M("a snapshot that is not a snapshot is not reported", "p.push(...snap.problems.map((x) => `${a.stub}: the stub's ${c} ${x}`))", "p.push()"),
  M("a blob that is not the approved one passes", "if (!matchesPin(stub[c], pin.values[c])) p.push(", "if (false) p.push("),
  M("a blob captured after kickoff passes", "if (mark.verified !== true) p.push(", "if (false) p.push("),
  M("kickoff is read from the stub, which has none", "kickoffMark(snap.obj.captured_at, twin.start_time)", "kickoffMark(snap.obj.captured_at, stub.start_time)"),
  M("home and away may be the wrong way round", "if (resolveTeamKey(stub.home) !== resolveTeamKey(twin.home) || resolveTeamKey(stub.away) !== resolveTeamKey(twin.away)) p.push(", "if (false) p.push("),
  M("only the home side is compared", "if (resolveTeamKey(stub.home) !== resolveTeamKey(twin.home) || resolveTeamKey(stub.away) !== resolveTeamKey(twin.away)) p.push(", "if (resolveTeamKey(stub.home) !== resolveTeamKey(twin.home)) p.push("),
  M("only the away side is compared", "if (resolveTeamKey(stub.home) !== resolveTeamKey(twin.home) || resolveTeamKey(stub.away) !== resolveTeamKey(twin.away)) p.push(", "if (resolveTeamKey(stub.away) !== resolveTeamKey(twin.away)) p.push("),
  M("an empty-string twin is not empty", "if (tv === null || tv === undefined || tv === '') needs.push(c);", "if (tv === null || tv === undefined) needs.push(c);"),
  M("a twin holding a different blob is not reported", "else if (tv !== stub[c]) p.push(`${a.stub}: its twin already holds a different", "else if (false) p.push(`${a.stub}: its twin already holds a different"),
  M("any non-empty twin is taken as filled", "else if (tv !== stub[c]) p.push(", "else if (tv === 'x') p.push("),
  M("a pair is always FILL", "state: needs.length > 0 ? 'FILL' : 'FILLED', needs, problems: p };", "state: 'FILL', needs, problems: p };"),
  M("a pair is always FILLED", "state: needs.length > 0 ? 'FILL' : 'FILLED', needs, problems: p };", "state: 'FILLED', needs, problems: p };"),
  M("pairs that are done are looked up in the plan", "    if (state !== 'FILL' && state !== 'FILLED') continue;\n", ""),
  M("a stub missing from the live plan passes", "    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }", "    if (r === undefined) { continue; }"),
  M("a filled pair is expected to be FILL-THEN-DELETE again", "const want = state === 'FILL' ? 'FILL-THEN-DELETE' : 'DELETE';", "const want = 'FILL-THEN-DELETE';"),
  M("a live HOLD or another action passes", "if (r.action !== want) p.push(", "if (false) p.push("),
  M("a live fill of other columns passes", "if (state === 'FILL' && JSON.stringify(r.fill) !== JSON.stringify(needs)) p.push(", "if (false) p.push("),
  M("a live fill of fewer columns than are empty passes", "JSON.stringify(r.fill) !== JSON.stringify(needs)) p.push(", "r.fill.length > needs.length) p.push("),
  M("a live relation that moved passes", "if (r.relation !== RELATION) p.push(", "if (false) p.push("),
  M("a live twin that changed passes", "if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(", "if (r.twin_table !== TABLE) p.push("),
  M("a live twin in another table passes", "if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(", "if (r.twin !== a.twin) p.push("),
  M("a moved stub date passes", "if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "if (r.twin_date !== a.twin_date) p.push("),
  M("a moved twin date passes", "if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "if (r.stub_date !== a.stub_date) p.push("),
  M("a second stub on the twin passes", "if (r.stubs_on_this_twin !== 1) p.push(", "if (false) p.push("),
  M("a postseason row stands in for the stub", "new Map(live.rows.filter((r) => r.table === TABLE).map((r) => [r.stub, r]))", "new Map(live.rows.map((r) => [r.stub, r]))"),
  M("a stub with the wrong number of history rows passes", "if (mine.length !== 1) { p.push(", "if (false) { p.push("),
  M("a history row of another id passes", "if (mine[0].id !== pin.id) p.push(", "if (false) p.push("),
  M("a history row of another snapshot passes", "if (mine[0].snapshot_time !== pin.snapshot_time) p.push(", "if (false) p.push("),
  M("a history row of another sport or type passes", "if (mine[0].sport !== SPORT_LABEL || mine[0].snapshot_type !== 'close') p.push(", "if (false) p.push("),
  M("a history row of another type passes", "if (mine[0].sport !== SPORT_LABEL || mine[0].snapshot_type !== 'close') p.push(", "if (mine[0].sport !== SPORT_LABEL) p.push("),
  M("a history row of another sport passes", "if (mine[0].sport !== SPORT_LABEL || mine[0].snapshot_type !== 'close') p.push(", "if (mine[0].snapshot_type !== 'close') p.push("),
  M("every history row stands in for the stub", "const mine = histRows.filter((h) => h.game_id === a.stub);", "const mine = histRows;"),
  M("apply needs no confirmed count", "if (mode === 'apply' && confirm !== String(EXPECT)) return refused(", "if (false) return refused("),
  M("apply takes any confirmation", "confirm !== String(EXPECT)", "!confirm"),
  M("a state problem does not refuse the run", "if (stateProblems.length > 0) return refused(", "if (false) return refused("),
  M("an applied archive is not recognised", "  if (present.length === 0) {", "  if (false) {"),
  M("only pairs that need a fill are written", "const present = states.filter((s) => s.state === 'FILL' || s.state === 'FILLED');", "const present = states.filter((s) => s.state === 'FILL');"),
  M("a plan or evidence problem does not refuse the run", "if (problems.length > 0) return refused(`${problems.length} problem(s)", "if (false) return refused(`${problems.length} problem(s)"),
  M("the planner's verdict is not consulted", "const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results), ...historyProblems(presentApproved, histBefore)];", "const problems = [...evidenceProblems(presentApproved, results), ...historyProblems(presentApproved, histBefore)];"),
  M("the evidence is not consulted", "const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results), ...historyProblems(presentApproved, histBefore)];", "const problems = [...planProblems(states, live), ...historyProblems(presentApproved, histBefore)];"),
  M("the history rows are not consulted", "const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results), ...historyProblems(presentApproved, histBefore)];", "const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results)];"),
  M("the evidence is read for gone stubs too", "const results = await deps.evidence(presentApproved);", "const results = await deps.evidence(approved);"),
  M("the history is read for every stub, gone or not", "const histBefore = await deps.historyRows(presentIds);", "const histBefore = await deps.historyRows(stubIds);"),
  M("a brief or a note that appeared does not refuse", "const blocked = ['briefs', 'game_thread_notes'].filter((t) => refsBefore[t] !== 0);", "const blocked = ['briefs', 'game_thread_notes'].filter((t) => refsBefore[t] > 999);"),
  M("a note that appeared does not refuse", "const blocked = ['briefs', 'game_thread_notes'].filter(", "const blocked = ['briefs'].filter("),
  M("a count of history rows that is not one per stub does not refuse", "if (refsBefore.odds_history !== presentIds.length) return refused(", "if (false) return refused("),
  M("the backup is never written", "if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({ ts:", "if (backupPath !== undefined && false) fs.writeFileSync(backupPath, JSON.stringify({ ts:"),
  M("the backup holds the stubs as the twins", "stubs: stubRows, twins: twinRows, odds_history: histBefore }", "stubs: stubRows, twins: stubRows, odds_history: histBefore }"),
  M("the backup leaves the history rows out", "stubs: stubRows, twins: twinRows, odds_history: histBefore }", "stubs: stubRows, twins: twinRows, odds_history: [] }"),
  M("the hours are read from the stub", "const h = hoursBefore(at, twin.start_time);", "const h = hoursBefore(at, rows.get(s.a.stub)?.start_time);"),
  M("plan mode writes", "  if (mode === 'plan') {\n    lines.push(`plan only:", "  if (mode === 'plan' && false) {\n    lines.push(`plan only:"),
  M("every column is filled again", "    for (const c of needs) {", "    for (const c of cols) {"),
  M("a filled pair is filled again", "    for (const c of needs) {", "    for (const c of ['closing_odds']) {"),
  M("a fill that changed no row is accepted", "if (changes !== 1) return failed(`the ${c} fill of", "if (false) return failed(`the ${c} fill of"),
  M("a fill is not counted", "      filled++;\n", ""),
  M("a twin that vanished after a fill is accepted", "if (twinMid === undefined) return failed(", "if (false) return failed("),
  M("a twin without the stub's blob after a fill is accepted", "if (twinMid[c] !== stub[c]) return failed(", "if (false) return failed("),
  M("a twin that changed in another column during a fill is accepted", "if (without(twinMid, touched) !== without(twinBefore, touched)) return failed(", "if (false) return failed("),
  M("the touched columns are not tracked", "      touched.add(c);\n", ""),
  M("a twin that vanished before the DELETE is accepted", "if (twinNow === undefined) return failed(`${a.twin} is gone before the DELETE`);", ""),
  M("a twin missing a blob before the DELETE is accepted", "if (cols.some((c) => twinNow[c] !== stub[c])) return failed(", "if (false) return failed("),
  M("a twin that changed since the plan is accepted before the DELETE", "if (without(twinNow, cols) !== without(twinBefore, cols)) return failed(", "if (false) return failed("),
  M("a DELETE that changed no row is accepted", "if (changes !== 1) return failed(`the DELETE of", "if (false) return failed(`the DELETE of"),
  M("a DELETE is not counted", "    deleted++;\n", ""),
  M("a stub that is still there is accepted", "if ((await deps.existing([a.stub])).size !== 0) return failed(", "if (false) return failed("),
  M("a twin that changed during the DELETE is accepted", "if (twinAfter === undefined || stable(twinAfter) !== stable(twinNow)) return failed(", "if (false) return failed("),
  M("the MLS count is not checked", "if (sportAfter !== sportBefore - deleted) return failed(", "if (false) return failed("),
  M("the history rows are not read again", "const histAfter = await deps.historyRows(presentIds);", "const histAfter = histBefore;"),
  M("a history row that changed or went is accepted", "if (histAfter.map(stable).sort().join('|') !== histBefore.map(stable).sort().join('|')) return failed(", "if (false) return failed("),
  M("the reference counts are not read again", "const refsAfter = await deps.refCounts(presentIds);", "const refsAfter = refsBefore;"),
  M("the twin ids are read as stub ids", "const twinIds = approved.map((r) => r.twin);", "const twinIds = approved.map((r) => r.stub);"),
  M("the write accepts any number of params", "const two = Array.isArray(q.params) && q.params.length === 2 && q.params.every(", "const two = Array.isArray(q.params) && q.params.every("),
  M("the write accepts a fill by prefix", "const okFill = FILL_TEXTS.has(q.sql) && two", "const okFill = typeof q.sql === 'string' && q.sql.startsWith('UPDATE') && two"),
  M("the write accepts a DELETE by prefix", "const okDelete = DELETE_TEXTS.has(q.sql) && two", "const okDelete = typeof q.sql === 'string' && q.sql.startsWith('DELETE') && two"),
  M("the write sends a fill whose value is not a snapshot", "snapshotOf(q.params[0]).problems.length === 0 && plain(q.params[1]);", "plain(q.params[1]);"),
  M("the write sends a fill whose twin id is not plain", "snapshotOf(q.params[0]).problems.length === 0 && plain(q.params[1]);", "snapshotOf(q.params[0]).problems.length === 0;"),
  M("the write sends a DELETE whose stub id is not plain", "const okDelete = DELETE_TEXTS.has(q.sql) && two && plain(q.params[0]) && plain(q.params[1]);", "const okDelete = DELETE_TEXTS.has(q.sql) && two && plain(q.params[1]);"),
  M("the write sends a DELETE whose twin id is not plain", "const okDelete = DELETE_TEXTS.has(q.sql) && two && plain(q.params[0]) && plain(q.params[1]);", "const okDelete = DELETE_TEXTS.has(q.sql) && two && plain(q.params[0]);"),
  M("the write takes a missing change count as zero", "if (!Number.isInteger(changes)) throw new Error('the write did not answer an integer change count');", ""),
  M("the call ignores a failed answer", "if (r.status !== 200 || body.success === false || body.ok === false) throw", "if (false) throw"),
  M("the call sends no secret", "headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000) });\n  const text", "headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: q.sql, params: q.params }), signal: AbortSignal.timeout(60000) });\n  const text"),
  M("the call is not a POST", "const r = await fetch(`${relay}/d1/execute`, { method: 'POST',", "const r = await fetch(`${relay}/d1/execute`, { method: 'PUT',"),
  M("the live plan keeps the odds_history references", "      refs.odds_history = new Map();\n", ""),
  M("the live plan sets the briefs aside instead", "      refs.odds_history = new Map();\n", "      refs.briefs = new Map();\n"),
  M("the live plan sets the notes aside too", "      refs.odds_history = new Map();\n", "      refs.odds_history = new Map();\n      refs.game_thread_notes = new Map();\n"),
  M("the live plan sets the briefs aside too", "      refs.odds_history = new Map();\n", "      refs.odds_history = new Map();\n      refs.briefs = new Map();\n"),
  M("the history read is not a read of odds_history", "`SELECT * FROM odds_history WHERE game_id IN (${marks(part.length)})`", "`SELECT * FROM briefs WHERE game_id IN (${marks(part.length)})`"),
  M("the evidence is read for the stub as the twin", "twin: a.twin, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to)", "twin: a.stub, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to)"),
  M("the evidence window bounds are swapped", "(table, from, to) => readWindow(relay, secret, table, from, to))).results,", "(table, from, to) => readWindow(relay, secret, table, to, from))).results,"),
  M("the live deps lose the earlier tiers' reads", "  return {\n    ...liveDeps(relay, secret),\n    // the planner's own pipeline", "  return {\n    // the planner's own pipeline"),
  M("the DELETE goes through the first tier's write", "    del: (q) => write(relay, secret, q),\n  };\n}\n\nasync function main", "  };\n}\n\nasync function main"),
];
let bad = 0;
const problems = [];
function runWith(text) {
  fs.writeFileSync(MUT, text);
  const parse = spawnSync(process.execPath, ['--check', MUT], { encoding: 'utf8' });
  if (parse.status !== 0) return { invalid: true, detail: (parse.stderr ?? '').split('\n').slice(0, 3).join(' | ') };
  const r = spawnSync(process.execPath, ['--no-warnings', MUT, '--self-test'], { encoding: 'utf8', timeout: 180000 });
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

