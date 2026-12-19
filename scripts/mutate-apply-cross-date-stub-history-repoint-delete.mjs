#!/usr/bin/env node
// Mutation harness for scripts/apply-cross-date-stub-history-repoint-delete.mjs (CLAUDE.md Rule 90). Each mutant is a broken copy written NEXT TO the real one under a dot-name, run with --self-test, and
// must turn it red. Unique anchors, a parse check, and a clean copy that must pass with at least MIN_ASSERTIONS assertions. This script MOVES history rows and then deletes rows: every refusal it
// makes is a claim the self-test must be able to fail, and a mutant caught only by a crash is reported as such. The statements are run for real (node:sqlite) by the self-test, so a mutant of
// the SQL text is caught by the database, not by a regex. The earlier tiers' helpers it imports (liveDeps, checkAll, evidenceProblems) are mutated by their own harnesses.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 240;
const dir = path.dirname(fileURLToPath(import.meta.url));
const REAL = path.join(dir, 'apply-cross-date-stub-history-repoint-delete.mjs');
const MUT = path.join(dir, '.mutant-apply-cross-date-stub-history-repoint-delete.mjs');
const src = fs.readFileSync(REAL, 'utf8');
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M("the count is 20", "export const EXPECT = 21;", "export const EXPECT = 20;"),
  M("the count is 22", "export const EXPECT = 21;", "export const EXPECT = 22;"),
  M("the tier is the after-utc relation", "export const RELATION = 'before';", "export const RELATION = 'after-utc';"),
  M("the recorded action is DELETE", "export const RECORDED_ACTION = 'HOLD';", "export const RECORDED_ACTION = 'DELETE';"),
  M("the recorded reason is another", "export const RECORDED_REASON = 'pointed at by odds_history 1';", "export const RECORDED_REASON = 'pointed at by odds_history 2';"),
  M("the commence tolerance is 2 hours", "export const COMMENCE_TOLERANCE_MS = 3 * 3600 * 1000;", "export const COMMENCE_TOLERANCE_MS = 2 * 3600 * 1000;"),
  M("the commence tolerance is 4 hours", "export const COMMENCE_TOLERANCE_MS = 3 * 3600 * 1000;", "export const COMMENCE_TOLERANCE_MS = 4 * 3600 * 1000;"),
  M("a pinned snapshot_time is a second off (cin-sj)", "'2026-07-31-mls-cin-sj_betmgm_close', bookmaker: 'betmgm', snapshot_time: '2026-07-31T23:54:53Z'", "'2026-07-31-mls-cin-sj_betmgm_close', bookmaker: 'betmgm', snapshot_time: '2026-07-31T23:54:54Z'"),
  M("a pinned bookmaker is another (mtl-ne)", "'2026-07-31-mls-mtl-ne_betmgm_close', bookmaker: 'betmgm'", "'2026-07-31-mls-mtl-ne_betmgm_close', bookmaker: 'fanduel'"),
  M("a pinned history id is another (stl-dal)", "history: { id: '2026-08-29-mls-stl-dal_betrivers_close'", "history: { id: '2026-08-29-mls-stl-dal_betrivers_closed'"),
  M("a pinned twin is another (atx-sj)", "'2026-09-04-mls-atx-sj': { twin: 'MLS_2026-09-05_e761778'", "'2026-09-04-mls-atx-sj': { twin: 'MLS_2026-09-05_e761770'"),
  M("a pinned twin date is another (atx-dal)", "'2026-08-15-mls-atx-dal': { twin: 'MLS_2026-08-16_austin_dallas', twin_date: '2026-08-16'", "'2026-08-15-mls-atx-dal': { twin: 'MLS_2026-08-16_austin_dallas', twin_date: '2026-08-17'"),
  M("a repoint pair is pinned as a leave pair (sj-lafc)", "'2026-09-18-mls-sj-lafc_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-09-18T23:55:28Z' }, mode: 'repoint'", "'2026-09-18-mls-sj-lafc_betrivers_close', bookmaker: 'betrivers', snapshot_time: '2026-09-18T23:55:28Z' }, mode: 'leave'"),
  M("a leave pair is pinned as a repoint pair (stl-la)", "'2026-10-10-mls-stl-la_fanduel_close', bookmaker: 'fanduel', snapshot_time: '2026-10-10T23:55:30Z' }, mode: 'leave'", "'2026-10-10-mls-stl-la_fanduel_close', bookmaker: 'fanduel', snapshot_time: '2026-10-10T23:55:30Z' }, mode: 'repoint'"),
  M("a stub is pinned under another key (van-sea)", "'2026-10-31-mls-van-sea': {", "'2026-10-31-mls-van-seb': {"),
  M("the record need not say wrote_nothing", "  if (record.wrote_nothing !== true) throw new Error('the approved record does not say wrote_nothing: true, so it is not a plan');\n", ""),
  M("the record may be for another sport", "  if (record.sport !== SPORT_LABEL) throw new Error(`the approved record is for ${JSON.stringify(record.sport)}, not ${SPORT_LABEL}`);\n", ""),
  M("the record may hold any number of rows", "  if (rows.length !== EXPECT) throw new Error(`the approved record holds ${rows.length} rows of the pinned stubs, ${EXPECT} expected`);\n", ""),
  M("repeated stub ids are accepted", "  if (new Set(ids).size !== ids.length) throw new Error('the approved stub ids are not distinct');\n", ""),
  M("two stubs may share one twin", "  if (new Set(rows.map((r) => r.twin)).size !== rows.length) throw new Error('two approved stubs share one twin, which this step does not resolve');\n", ""),
  M("a twin may be in another table", "if (r.twin_table !== TABLE) throw new Error(", "if (false) throw new Error("),
  M("a twin may be another than the pinned one", "if (r.twin !== pin.twin) throw new Error(", "if (false) throw new Error("),
  M("a twin date may be another than the pinned one", "if (r.twin_date !== pin.twin_date) throw new Error(", "if (false) throw new Error("),
  M("a row may be recorded as anything", "if (r.action !== RECORDED_ACTION || r.reason !== RECORDED_REASON) throw new Error(", "if (false) throw new Error("),
  M("the recorded reason is not read", "if (r.action !== RECORDED_ACTION || r.reason !== RECORDED_REASON) throw new Error(", "if (r.action !== RECORDED_ACTION) throw new Error("),
  M("the recorded action is not read", "if (r.action !== RECORDED_ACTION || r.reason !== RECORDED_REASON) throw new Error(", "if (r.reason !== RECORDED_REASON) throw new Error("),
  M("a row may be in another relation", "if (r.relation !== RELATION) throw new Error(", "if (false) throw new Error("),
  M("the references are not read", "if (r.refs === null || typeof r.refs !== 'object' || r.refs.briefs !== 0 || r.refs.game_thread_notes !== 0 || r.refs.odds_history !== 1) throw new Error(", "if (false) throw new Error("),
  M("a brief reference is not read", "r.refs.briefs !== 0 ||", "false ||"),
  M("a game_thread_notes reference is not read", "r.refs.game_thread_notes !== 0 ||", "false ||"),
  M("the odds_history reference may be any number", "|| r.refs.odds_history !== 1) throw new Error(", "|| false) throw new Error("),
  M("a missing refs object is not refused", "if (r.refs === null || typeof r.refs !== 'object' ||", "if ("),
  M("the filter takes any table", "const rows = record.rows.filter((r) => r.table === TABLE && Object.hasOwn(PINNED, r.stub));", "const rows = record.rows.filter((r) => Object.hasOwn(PINNED, r.stub));"),
  M("the filter takes a prototype key", "const rows = record.rows.filter((r) => r.table === TABLE && Object.hasOwn(PINNED, r.stub));", "const rows = record.rows.filter((r) => r.table === TABLE && PINNED[r.stub] !== undefined);"),
  M("a record with no rows array is read", "if (record === null || typeof record !== 'object' || !Array.isArray(record.rows)) throw", "if (record === null || typeof record !== 'object') throw"),
  M("the hours are counted from the capture to the capture", "export const hoursBefore = (capturedAt, startTime) => Math.round((Date.parse(startTime) - Date.parse(capturedAt)) / 360000) / 10;", "export const hoursBefore = (capturedAt, startTime) => Math.round((Date.parse(capturedAt) - Date.parse(startTime)) / 360000) / 10;"),
  M("the hours are rounded to whole hours", "/ 360000) / 10;", "/ 3600000);"),
  M("the new-style id drops a character", "historyId.slice(stubId.length)}`", "historyId.slice(stubId.length + 1)}`"),
  M("the new-style id keeps the stub id", "`${twinId}${historyId.slice(stubId.length)}`", "`${stubId}${historyId.slice(stubId.length)}`"),
  M("twin: no sport check", "`${a}.sport = '${SPORT_LABEL}' AND ${a}.espn_event_id IS NOT NULL", "`${a}.id IS NOT NULL AND ${a}.espn_event_id IS NOT NULL"),
  M("twin: a NULL ESPN id passes", "${a}.espn_event_id IS NOT NULL AND ${a}.espn_event_id <> '' AND", "${a}.espn_event_id <> '' AND"),
  M("twin: an empty ESPN id passes", "${a}.espn_event_id IS NOT NULL AND ${a}.espn_event_id <> '' AND", "${a}.espn_event_id IS NOT NULL AND"),
  M("twin: a NULL opening passes", "${a}.opening_odds IS NOT NULL AND ${a}.opening_odds <> '' AND", "${a}.opening_odds <> '' AND"),
  M("twin: an empty opening passes", "${a}.opening_odds IS NOT NULL AND ${a}.opening_odds <> '' AND", "${a}.opening_odds IS NOT NULL AND"),
  M("twin: a NULL closing passes", "${a}.closing_odds IS NOT NULL AND ${a}.closing_odds <> ''`", "${a}.closing_odds <> ''`"),
  M("twin: an empty closing passes", "${a}.closing_odds IS NOT NULL AND ${a}.closing_odds <> ''`", "${a}.closing_odds IS NOT NULL`"),
  M("stub: any sport", "const stubOk = (p = '') => `${p}sport = '${SPORT_LABEL}' AND (", "const stubOk = (p = '') => `${p}id IS NOT NULL AND ("),
  M("stub: an ESPN id is allowed", "AND (${p}espn_event_id IS NULL OR ${p}espn_event_id = '')`", "AND (1)`"),
  M("stub: an empty ESPN id is an ESPN id", "(${p}espn_event_id IS NULL OR ${p}espn_event_id = '')`", "(${p}espn_event_id IS NULL)`"),
  M("stub: a NULL ESPN id is an ESPN id", "(${p}espn_event_id IS NULL OR ${p}espn_event_id = '')`", "(${p}espn_event_id = '')`"),
  M("no brief blocks a stub", "const NONE_REF = ['briefs', 'game_thread_notes'].map(", "const NONE_REF = ['game_thread_notes'].map("),
  M("no game_thread_notes row blocks a stub", "const NONE_REF = ['briefs', 'game_thread_notes'].map(", "const NONE_REF = ['briefs'].map("),
  M("repoint: any sport", "AND sport = '${SPORT_LABEL}' AND snapshot_type = 'close' `\n", "AND snapshot_type = 'close' `\n"),
  M("repoint: any snapshot type", "AND sport = '${SPORT_LABEL}' AND snapshot_type = 'close' `\n", "AND sport = '${SPORT_LABEL}' `\n"),
  M("repoint: the old game_id is not in the WHERE", "WHERE id = ? AND game_id = ? AND sport", "WHERE id = ? AND (game_id = ? OR 1) AND sport"),
  M("repoint: a twin with a row takes another", "  + `AND NOT EXISTS (SELECT 1 FROM odds_history x WHERE x.game_id = ?) `", "  + `AND NOT EXISTS (SELECT 1 FROM odds_history x WHERE x.game_id = ? AND 0) `"),
  M("repoint: a taken new-style id does not block", "  + `AND NOT EXISTS (SELECT 1 FROM odds_history y WHERE y.id = ?) `", "  + `AND NOT EXISTS (SELECT 1 FROM odds_history y WHERE y.id = ? AND 0) `"),
  M("repoint: the twin may be any row", "AND EXISTS (SELECT 1 FROM ${TABLE} k WHERE k.id = ? AND ${twinOk('k')}) `", "AND EXISTS (SELECT 1 FROM ${TABLE} k WHERE k.id = ? OR 1) `"),
  M("repoint: the stub may be any row", "AND EXISTS (SELECT 1 FROM ${TABLE} g WHERE g.id = ? AND ${stubOk('g.')}) `", "AND EXISTS (SELECT 1 FROM ${TABLE} g WHERE g.id = ? OR 1) `"),
  M("repoint: a brief does not block", "AND NOT EXISTS (SELECT 1 FROM briefs WHERE game_id = ?) AND NOT EXISTS (SELECT 1 FROM game_thread_notes WHERE game_id = ?) `", "AND NOT EXISTS (SELECT 1 FROM briefs WHERE game_id = ? AND 0) AND NOT EXISTS (SELECT 1 FROM game_thread_notes WHERE game_id = ?) `"),
  M("repoint: a note does not block", "AND NOT EXISTS (SELECT 1 FROM briefs WHERE game_id = ?) AND NOT EXISTS (SELECT 1 FROM game_thread_notes WHERE game_id = ?) `", "AND NOT EXISTS (SELECT 1 FROM briefs WHERE game_id = ?) AND NOT EXISTS (SELECT 1 FROM game_thread_notes WHERE game_id = ? AND 0) `"),
  M("repoint: a day with no progress row is accepted", "AND EXISTS (SELECT 1 FROM odds_backfill_progress p WHERE p.date = ?)`", "AND EXISTS (SELECT 1 FROM odds_backfill_progress p WHERE p.date = ? OR 1)`"),
  M("after-DELETE: a stub that still has a history row goes", "`AND NOT EXISTS (SELECT 1 FROM odds_history WHERE game_id = ${TABLE}.id) AND EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? AND h.game_id = ?)`;\n/** The DELETE of a stub whose history row stays", "`AND NOT EXISTS (SELECT 1 FROM odds_history WHERE game_id = ${TABLE}.id AND 0) AND EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? AND h.game_id = ?)`;\n/** The DELETE of a stub whose history row stays"),
  M("after-DELETE: the row need not be on the twin", "`AND NOT EXISTS (SELECT 1 FROM odds_history WHERE game_id = ${TABLE}.id) AND EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? AND h.game_id = ?)`;\n/** The DELETE of a stub whose history row stays", "`AND NOT EXISTS (SELECT 1 FROM odds_history WHERE game_id = ${TABLE}.id) AND EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? OR h.game_id = ?)`;\n/** The DELETE of a stub whose history row stays"),
  M("leave-DELETE: any number of rows on the stub", "AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) = 1 AND", "AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) >= 0 AND"),
  M("leave-DELETE: two rows on the stub are accepted", "AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) = 1 AND", "AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) >= 1 AND"),
  M("leave-DELETE: the audited row need not be on the stub", "AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) = 1 AND EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? AND h.game_id = ?)`;", "AND (SELECT COUNT(*) FROM odds_history WHERE game_id = ${TABLE}.id) = 1 AND EXISTS (SELECT 1 FROM odds_history h WHERE h.id = ? OR h.game_id = ?)`;"),
  M("repointStatement: any stub", "  if (pin === undefined) throw new Error(`refusing to build a repoint for ${JSON.stringify(stubId)}, which is not pinned`);\n", ""),
  M("repointStatement: a leave pair is repointed", "  if (pin.mode !== 'repoint') throw new Error(`refusing to build a repoint for ${stubId}: its history row stays where it is`);\n", ""),
  M("repointStatement: any twin", "  if (twinId !== pin.twin) throw new Error(`refusing to build a repoint for ${stubId} onto ${JSON.stringify(twinId)}, not its pinned twin`);\n", ""),
  M("repointStatement: the params swap the twin and the row id", "params: [twinId, pin.history.id, stubId, twinId, newStyleId(stubId, twinId, pin.history.id), twinId, stubId, stubId, stubId, pin.twin_date]", "params: [pin.history.id, twinId, stubId, twinId, newStyleId(stubId, twinId, pin.history.id), twinId, stubId, stubId, stubId, pin.twin_date]"),
  M("repointStatement: the progress day is the stub day", "stubId, stubId, stubId, pin.twin_date] };", "stubId, stubId, stubId, stubId.slice(0, 10)] };"),
  M("deleteStatement: any stub", "  if (pin === undefined) throw new Error(`refusing to build a DELETE for ${JSON.stringify(stubId)}, which is not pinned`);\n", ""),
  M("deleteStatement: any twin", "  if (twinId !== pin.twin) throw new Error(`refusing to build a DELETE for ${stubId} against ${JSON.stringify(twinId)}, not its pinned twin`);\n", ""),
  M("deleteStatement: the kinds swap their texts", "  return pin.mode === 'repoint'\n    ? { sql: DELETE_AFTER_SQL,", "  return pin.mode !== 'repoint'\n    ? { sql: DELETE_AFTER_SQL,"),
  M("deleteStatement: a repoint pair names the stub for its row", "? { sql: DELETE_AFTER_SQL, params: [stubId, twinId, pin.history.id, twinId] }", "? { sql: DELETE_AFTER_SQL, params: [stubId, twinId, pin.history.id, stubId] }"),
  M("deleteStatement: a leave pair names the twin for its row", ": { sql: DELETE_LEAVE_SQL, params: [stubId, twinId, pin.history.id, stubId] };", ": { sql: DELETE_LEAVE_SQL, params: [stubId, twinId, pin.history.id, twinId] };"),
  M("pairState: no twin is not refused", "  if (twin === undefined) return { state: null, problems: [`${a.stub}: its twin ${a.twin} was not read back`] };\n", ""),
  M("pairState: a twin of another sport passes", "  if (twin.sport !== SPORT_LABEL) p.push(`${a.stub}: its twin is not", "  if (false) p.push(`${a.stub}: its twin is not"),
  M("pairState: a twin with no ESPN id passes", "  if (!has(twin.espn_event_id)) p.push(`${a.stub}: its twin has no ESPN event id`);\n", ""),
  M("pairState: a twin with no opening passes", "for (const c of ['opening_odds', 'closing_odds']) if (!present(twin[c]))", "for (const c of ['closing_odds']) if (!present(twin[c]))"),
  M("pairState: a twin with no closing passes", "for (const c of ['opening_odds', 'closing_odds']) if (!present(twin[c]))", "for (const c of ['opening_odds']) if (!present(twin[c]))"),
  M("pairState: the empty string is a blob", "const present = (v) => typeof v === 'string' && v !== '';", "const present = (v) => typeof v === 'string';"),
  M("pairState: null is a blob", "const present = (v) => typeof v === 'string' && v !== '';", "const present = (v) => v !== '';"),
  M("pairState: a gone stub is not DONE", "  if (stub === undefined) return { state: 'DONE', problems: p };", "  if (stub === undefined) return { state: 'DELETE', problems: p };"),
  M("pairState: a stub with an ESPN id passes", "  if (has(stub.espn_event_id)) p.push(`${a.stub}: it has an ESPN event id", "  if (false) p.push(`${a.stub}: it has an ESPN event id"),
  M("pairState: a stub of another sport passes", "  if (stub.sport !== SPORT_LABEL) p.push(`${a.stub}: the stub is not", "  if (false) p.push(`${a.stub}: the stub is not"),
  M("pairState: a missing history row passes", "  if (hist === undefined) { p.push(`${a.stub}: the audited odds_history row ${pin.history.id} is gone`); return { state: null, problems: p }; }\n", "  if (hist === undefined) return { state: 'DELETE', problems: p };\n"),
  M("pairState: another snapshot_time passes", "  if (hist.snapshot_time !== pin.history.snapshot_time) p.push(", "  if (false) p.push("),
  M("pairState: another bookmaker passes", "  if (hist.bookmaker !== pin.history.bookmaker) p.push(", "  if (false) p.push("),
  M("pairState: another sport passes", "  if (hist.sport !== SPORT_LABEL || hist.snapshot_type !== 'close') p.push(", "  if (hist.snapshot_type !== 'close') p.push("),
  M("pairState: another snapshot type passes", "  if (hist.sport !== SPORT_LABEL || hist.snapshot_type !== 'close') p.push(", "  if (hist.sport !== SPORT_LABEL) p.push("),
  M("pairState: a row the wrong way round passes", "  if (pairOrientation({ home: twin.home, away: twin.away }, hist) !== 'straight') p.push(", "  if (false) p.push("),
  M("pairState: a row of unreadable orientation passes", "if (pairOrientation({ home: twin.home, away: twin.away }, hist) !== 'straight') p.push(", "if (pairOrientation({ home: twin.home, away: twin.away }, hist) === 'swapped') p.push("),
  M("pairState: the orientation is read against the stub sides", "pairOrientation({ home: twin.home, away: twin.away }, hist)", "pairOrientation({ home: stub.away, away: stub.home }, hist)"),
  M("pairState: a capture after kickoff passes", "  if (!(Date.parse(hist.snapshot_time) < Date.parse(twin.start_time))) p.push(", "  if (false) p.push("),
  M("pairState: a capture at kickoff passes", "  if (!(Date.parse(hist.snapshot_time) < Date.parse(twin.start_time))) p.push(", "  if (!(Date.parse(hist.snapshot_time) <= Date.parse(twin.start_time))) p.push("),
  M("pairState: a vendor start far from the twin's passes", "  if (!(Math.abs(Date.parse(hist.commence_time) - Date.parse(twin.start_time)) <= COMMENCE_TOLERANCE_MS)) p.push(", "  if (false) p.push("),
  M("pairState: a vendor start exactly at the tolerance is refused", "<= COMMENCE_TOLERANCE_MS)) p.push(", "< COMMENCE_TOLERANCE_MS)) p.push("),
  M("pairState: a vendor start earlier than the twin's is not measured", "Math.abs(Date.parse(hist.commence_time) - Date.parse(twin.start_time))", "(Date.parse(hist.commence_time) - Date.parse(twin.start_time))"),
  M("pairState: a row on another game passes", "  if (!onStub && !onTwin) p.push(", "  if (false) p.push("),
  M("pairState: a twin that already has a row passes", "      if (twinHist.length !== 0) p.push(", "      if (false) p.push("),
  M("pairState: a repoint pair with the row on the stub is DELETE", "      return { state: 'REPOINT-THEN-DELETE', problems: p };", "      return { state: 'DELETE', problems: p };"),
  M("pairState: a repoint pair with the row already moved is repointed again", "    return { state: 'DELETE', problems: p };\n  }\n  if (!onStub) p.push(", "    return { state: 'REPOINT-THEN-DELETE', problems: p };\n  }\n  if (!onStub) p.push("),
  M("pairState: a moved row beside others passes", "    if (onTwin && (twinHist.length !== 1 || twinHist[0].id !== hist.id)) p.push(", "    if (false) p.push("),
  M("pairState: a moved row beside another row passes", "(twinHist.length !== 1 || twinHist[0].id !== hist.id)) p.push(", "(twinHist.length < 1 || twinHist[0].id !== hist.id)) p.push("),
  M("pairState: a moved row that is not the audited one passes", "(twinHist.length !== 1 || twinHist[0].id !== hist.id)) p.push(", "(twinHist.length !== 1)) p.push("),
  M("pairState: a leave pair whose row moved passes", "  if (!onStub) p.push(`${a.stub}: its odds_history row is on ${hist.game_id}, but a leave pair's row stays on the stub`);\n", ""),
  M("pairState: a leave pair whose twin has no row of its own passes", "  if (twinHist.length === 0) p.push(", "  if (false) p.push("),
  M("planProblems: DONE pairs are looked up", "    if (state === 'DONE') continue;\n", ""),
  M("planProblems: the live rows of any table count", "live.rows.filter((r) => r.table === TABLE).map(", "live.rows.map("),
  M("planProblems: a missing live row passes", "    if (r === undefined) { p.push(`${a.stub}: it is not in the live plan`); continue; }", "    if (r === undefined) continue;"),
  M("planProblems: a live HOLD passes", "    if (r.action !== 'DELETE') p.push(", "    if (false) p.push("),
  M("planProblems: another relation passes", "    if (r.relation !== RELATION) p.push(", "    if (false) p.push("),
  M("planProblems: another twin passes", "    if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(", "    if (r.twin_table !== TABLE) p.push("),
  M("planProblems: a twin in another table passes", "    if (r.twin !== a.twin || r.twin_table !== TABLE) p.push(", "    if (r.twin !== a.twin) p.push("),
  M("planProblems: a moved stub date passes", "    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "    if (r.twin_date !== a.twin_date) p.push("),
  M("planProblems: a moved twin date passes", "    if (r.stub_date !== a.stub_date || r.twin_date !== a.twin_date) p.push(", "    if (r.stub_date !== a.stub_date) p.push("),
  M("planProblems: a second stub on the twin passes", "    if (r.stubs_on_this_twin !== 1) p.push(", "    if (r.stubs_on_this_twin > 2) p.push("),
  M("planProblems: a missing count passes", "    if (r.stubs_on_this_twin !== 1) p.push(", "    if (r.stubs_on_this_twin > 1) p.push("),
  M("apply takes any confirmation", "confirm !== String(EXPECT)", "!confirm"),
  M("apply needs no confirmation", "if (mode === 'apply' && confirm !== String(EXPECT)) return refused(", "if (false) return refused("),
  M("the history is not read for the twins", "const onTwins = await deps.historyOn(twinIds);", "const onTwins = [];"),
  M("the twins are not read", "deps.rowsOf([...stubIds, ...twinIds])", "deps.rowsOf([...stubIds])"),
  M("the stubs are not read", "deps.rowsOf([...stubIds, ...twinIds])", "deps.rowsOf([...twinIds])"),
  M("the write takes params that are not a list", "  if (Array.isArray(q.params)) {", "  if (true) {"),
  M("the progress days are not read", "const haveDays = new Set(await deps.progressDays([...new Set(approved.map((r) => PINNED[r.stub].twin_date))]));", "const haveDays = new Set(approved.map((r) => PINNED[r.stub].twin_date));"),
  M("the new-style ids are not read", "const takenIds = new Set((await deps.historyById(approved.map((r) => newStyleId(r.stub, r.twin, PINNED[r.stub].history.id)))).map((h) => h.id));", "const takenIds = new Set();"),
  M("a missing progress day does not refuse", "      ...(haveDays.has(pin.twin_date) ? [] : [", "      ...(true ? [] : ["),
  M("a taken new-style id does not refuse", "      ...(takenIds.has(nid) ? [", "      ...(false ? ["),
  M("the arming checks are made for every pair", "const armProblems = states.filter((s) => s.state === 'REPOINT-THEN-DELETE').flatMap(", "const armProblems = states.filter((s) => s.state !== 'DONE').flatMap("),
  M("the arming checks are never made", "const armProblems = states.filter((s) => s.state === 'REPOINT-THEN-DELETE').flatMap(", "const armProblems = states.filter((s) => s.state === 'NEVER').flatMap("),
  M("a state problem does not refuse the run", "  if (stateProblems.length > 0) return refused(", "  if (false) return refused("),
  M("an applied archive is not recognised", "  if (present.length === 0) {", "  if (false) {"),
  M("pairs that need a repoint are not written", "const present = states.filter((s) => s.state !== 'DONE');", "const present = states.filter((s) => s.state === 'DELETE');"),
  M("a plan or evidence problem does not refuse the run", "  if (problems.length > 0) return refused(`${problems.length} problem(s)", "  if (false) return refused(`${problems.length} problem(s)"),
  M("the planner's verdict is not consulted", "const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results)];", "const problems = [...evidenceProblems(presentApproved, results)];"),
  M("the evidence is not consulted", "const problems = [...planProblems(states, live), ...evidenceProblems(presentApproved, results)];", "const problems = [...planProblems(states, live)];"),
  M("the evidence is read for gone stubs too", "const results = await deps.evidence(presentApproved);", "const results = await deps.evidence(approved);"),
  M("a brief or a note that appeared does not refuse", "const blocked = ['briefs', 'game_thread_notes'].filter((t) => refsBefore[t] !== 0);", "const blocked = ['briefs', 'game_thread_notes'].filter((t) => refsBefore[t] > 999);"),
  M("a note that appeared does not refuse", "const blocked = ['briefs', 'game_thread_notes'].filter(", "const blocked = ['briefs'].filter("),
  M("a brief that appeared does not refuse", "const blocked = ['briefs', 'game_thread_notes'].filter(", "const blocked = ['game_thread_notes'].filter("),
  M("a count of history rows other than the expected does not refuse", "  if (refsBefore.odds_history !== onStub) return refused(", "  if (false) return refused("),
  M("the expected count of history rows is all of the pairs", "  const onStub = present.filter((s) => histById.get(PINNED[s.a.stub].history.id).game_id === s.a.stub).length;", "  const onStub = present.length;"),
  M("the backup is never written", "if (backupPath !== undefined) fs.writeFileSync(backupPath, JSON.stringify({", "if (backupPath !== undefined && false) fs.writeFileSync(backupPath, JSON.stringify({"),
  M("the backup holds the stubs as the twins", "stubs: stubRows, twins: twinRows,", "stubs: stubRows, twins: stubRows,"),
  M("the backup leaves the history rows out", "odds_history: histRows, odds_history_on_twins: onTwins }", "odds_history: [], odds_history_on_twins: onTwins }"),
  M("the backup leaves the twin-side rows out", "odds_history: histRows, odds_history_on_twins: onTwins }", "odds_history: histRows, odds_history_on_twins: [] }"),
  M("the backup leaves the pins out", "approved_record: APPROVED_RECORD, pinned: PINNED,", "approved_record: APPROVED_RECORD,"),
  M("the hours are read from the stub", "const h = hoursBefore(pin.history.snapshot_time, twin.start_time);", "const h = hoursBefore(pin.history.snapshot_time, rows.get(s.a.stub).start_time ?? twin.start_time);"),
  M("plan mode writes", "  if (mode === 'plan') {\n    lines.push(`plan only:", "  if (mode === 'plan' && false) {\n    lines.push(`plan only:"),
  M("a repoint pair is not repointed", "    if (state === 'REPOINT-THEN-DELETE') {\n      const moved", "    if (false) {\n      const moved"),
  M("a repoint that changed no row is accepted", "      if (moved !== 1) return failed(", "      if (false) return failed("),
  M("a repoint is not counted", "      repointed++;\n", ""),
  M("a row that is not on the twin after the repoint is accepted", "      if (hMid === undefined || stable(hMid) !== stable(expectHist(state, pin, histBefore))) return failed(", "      if (false) return failed("),
  M("a twin that changed during the repoint is accepted", "      if (twinMid === undefined || stable(twinMid) !== stable(twinBefore)) return failed(", "      if (false) return failed("),
  M("a stub that went with the repoint is accepted", "      if ((await deps.existing([a.stub])).size !== 1) return failed(", "      if (false) return failed("),
  M("a DELETE that changed no row is accepted", "    if (changes !== 1) return failed(`the DELETE of", "    if (false) return failed(`the DELETE of"),
  M("a DELETE that changed several rows is accepted", "    if (changes !== 1) return failed(`the DELETE of", "    if (changes < 1) return failed(`the DELETE of"),
  M("a DELETE is not counted", "    deleted++;\n", ""),
  M("a stub that is still there is accepted", "    if ((await deps.existing([a.stub])).size !== 0) return failed(", "    if (false) return failed("),
  M("a twin that changed during the DELETE is accepted", "    if (twinAfter === undefined || stable(twinAfter) !== stable(twinBefore)) return failed(", "    if (false) return failed("),
  M("a row that moved or changed during the DELETE is accepted", "    if (hAfter === undefined || stable(hAfter) !== stable(expectHist(state, pin, histBefore))) return failed(", "    if (false) return failed("),
  M("every row is expected on the twin", "const expectHist = (state, pin, before) => (state === 'REPOINT-THEN-DELETE' ? { ...before, game_id: pin.twin } : before);", "const expectHist = (state, pin, before) => ({ ...before, game_id: pin.twin });"),
  M("no row is expected on the twin", "const expectHist = (state, pin, before) => (state === 'REPOINT-THEN-DELETE' ? { ...before, game_id: pin.twin } : before);", "const expectHist = (state, pin, before) => before;"),
  M("the MLS count is not checked", "if (sportAfter !== sportBefore - deleted) return failed(", "if (false) return failed("),
  M("the history rows are not read again", "const histAfter = await deps.historyById(presentHistIds);", "const histAfter = present.map((s) => expectHist(s.state, PINNED[s.a.stub], histById.get(PINNED[s.a.stub].history.id)));"),
  M("the rows after the writes are not compared", "if (histAfter.map(stable).sort().join('|') !== wantAfter) return failed(", "if (false) return failed("),
  M("the twin-side rows are not read again", "const twinHistAfter = await deps.historyOn(twinIds);", "const twinHistAfter = [...onTwins, ...present.filter((s) => s.state === 'REPOINT-THEN-DELETE').map((s) => ({ ...histById.get(PINNED[s.a.stub].history.id), game_id: s.a.twin }))];"),
  M("the twin-side rows are not compared", "if (twinHistAfter.map(stable).sort().join('|') !== wantTwinHist) return failed(", "if (false) return failed("),
  M("the moved rows are not expected on the twins", "const wantTwinHist = [...onTwins, ...present.filter((s) => s.state === 'REPOINT-THEN-DELETE').map(", "const wantTwinHist = [...onTwins, ...present.filter((s) => s.state === 'NEVER').map("),
  M("the reference counts are not read again", "const refsAfter = await deps.refCounts(presentIds);", "const refsAfter = refsBefore;"),
  M("the write takes any number of repoint params", "if (q.sql === REPOINT_SQL && q.params.length === 10) {", "if (q.sql === REPOINT_SQL) {"),
  M("the write takes any number of DELETE params", "} else if ((q.sql === DELETE_AFTER_SQL || q.sql === DELETE_LEAVE_SQL) && q.params.length === 4) {", "} else if ((q.sql === DELETE_AFTER_SQL || q.sql === DELETE_LEAVE_SQL)) {"),
  M("the write sends a repoint for an unpinned stub", "ok = pin !== undefined && pin.mode === 'repoint' && tw === pin.twin", "ok = pin.mode === 'repoint' && tw === pin.twin"),
  M("the write sends a repoint for a leave pair", "ok = pin !== undefined && pin.mode === 'repoint' && tw === pin.twin", "ok = pin !== undefined && tw === pin.twin"),
  M("the write sends a repoint onto another twin", "ok = pin !== undefined && pin.mode === 'repoint' && tw === pin.twin && tw2 === tw", "ok = pin !== undefined && pin.mode === 'repoint' && tw2 === tw"),
  M("the write lets the second twin differ", "&& tw2 === tw && tw3 === tw", "&& tw3 === tw"),
  M("the write lets the third twin differ", "&& tw2 === tw && tw3 === tw", "&& tw2 === tw"),
  M("the write lets the stub copies differ (second)", "&& s2 === stub && s3 === stub && s4 === stub &&", "&& s3 === stub && s4 === stub &&"),
  M("the write lets the stub copies differ (third)", "&& s2 === stub && s3 === stub && s4 === stub &&", "&& s2 === stub && s4 === stub &&"),
  M("the write lets the stub copies differ (fourth)", "&& s2 === stub && s3 === stub && s4 === stub &&", "&& s2 === stub && s3 === stub &&"),
  M("the write lets another row be moved", "&& hid === pin.history.id && nid === newStyleId(stub, tw, hid)", "&& nid === newStyleId(stub, tw, hid)"),
  M("the write lets another new-style id be used", "&& hid === pin.history.id && nid === newStyleId(stub, tw, hid) && day === pin.twin_date;", "&& hid === pin.history.id && day === pin.twin_date;"),
  M("the write lets another progress day be named", "&& nid === newStyleId(stub, tw, hid) && day === pin.twin_date;", "&& nid === newStyleId(stub, tw, hid);"),
  M("the write sends a DELETE for an unpinned stub", "      ok = pin !== undefined && tw === pin.twin && hid === pin.history.id && (", "      ok = tw === pin.twin && hid === pin.history.id && ("),
  M("the write sends a DELETE against another twin", "      ok = pin !== undefined && tw === pin.twin && hid === pin.history.id && (", "      ok = pin !== undefined && hid === pin.history.id && ("),
  M("the write sends a DELETE for another row", "      ok = pin !== undefined && tw === pin.twin && hid === pin.history.id && (", "      ok = pin !== undefined && tw === pin.twin && ("),
  M("the write sends the after-DELETE for a leave pair", "(q.sql === DELETE_AFTER_SQL ? pin.mode === 'repoint' && where === tw : pin.mode === 'leave' && where === stub)", "(q.sql === DELETE_AFTER_SQL ? where === tw : pin.mode === 'leave' && where === stub)"),
  M("the write sends the leave-DELETE for a repoint pair", "(q.sql === DELETE_AFTER_SQL ? pin.mode === 'repoint' && where === tw : pin.mode === 'leave' && where === stub)", "(q.sql === DELETE_AFTER_SQL ? pin.mode === 'repoint' && where === tw : where === stub)"),
  M("the write lets the after-DELETE name another row holder", "(q.sql === DELETE_AFTER_SQL ? pin.mode === 'repoint' && where === tw : pin.mode === 'leave' && where === stub)", "(q.sql === DELETE_AFTER_SQL ? pin.mode === 'repoint' : pin.mode === 'leave' && where === stub)"),
  M("the write lets the leave-DELETE name another row holder", "(q.sql === DELETE_AFTER_SQL ? pin.mode === 'repoint' && where === tw : pin.mode === 'leave' && where === stub)", "(q.sql === DELETE_AFTER_SQL ? pin.mode === 'repoint' && where === tw : pin.mode === 'leave')"),
  M("the write sends what it refused", "  if (!ok) throw new Error('the only writes this script sends are the repoints and the guarded DELETEs that repointStatement and deleteStatement build');", "  if (false) throw new Error('x');"),
  M("the write takes a missing change count as zero", "  if (!Number.isInteger(changes)) throw new Error('the write did not answer an integer change count');\n", ""),
  M("the call ignores a failed answer", "if (r.status !== 200 || body.success === false || body.ok === false) throw", "if (false) throw"),
  M("the call sends no secret", "headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify({ sql: q.sql, params: q.params })", "headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sql: q.sql, params: q.params })"),
  M("the call is not a POST", "const r = await fetch(`${relay}/d1/execute`, { method: 'POST',", "const r = await fetch(`${relay}/d1/execute`, { method: 'PUT',"),
  M("the live plan keeps the odds_history references", "      refs.odds_history = new Map();\n", ""),
  M("the live plan sets the briefs aside instead", "      refs.odds_history = new Map();\n", "      refs.briefs = new Map();\n"),
  M("the live plan sets the notes aside too", "      refs.odds_history = new Map();\n", "      refs.odds_history = new Map();\n      refs.game_thread_notes = new Map();\n"),
  M("the live plan sets the briefs aside too", "      refs.odds_history = new Map();\n", "      refs.odds_history = new Map();\n      refs.briefs = new Map();\n"),
  M("the history read by id reads another column", "    historyById: (ids) => byColumn('id', ids),", "    historyById: (ids) => byColumn('game_id', ids),"),
  M("the history read by game reads another column", "    historyOn: (gameIds) => byColumn('game_id', gameIds),", "    historyOn: (gameIds) => byColumn('id', gameIds),"),
  M("the history read is not a read of odds_history", "`SELECT * FROM odds_history WHERE ${column} IN (${marks(part.length)})`", "`SELECT * FROM briefs WHERE ${column} IN (${marks(part.length)})`"),
  M("the progress read is not by date", "`SELECT date FROM odds_backfill_progress WHERE date IN (${marks(part.length)})`", "`SELECT date FROM odds_backfill_progress WHERE processed IN (${marks(part.length)})`"),
  M("the progress read answers rows, not dates", "params: part })).map((r) => r.date));", "params: part })).map((r) => r));"),
  M("the evidence is read for the stub as the twin", "twin: a.twin, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to)", "twin: a.stub, stub_date: a.stub_date, twin_date: a.twin_date, action: a.action })), (table, from, to)"),
  M("the evidence window bounds are swapped", "(table, from, to) => readWindow(relay, secret, table, from, to))).results,", "(table, from, to) => readWindow(relay, secret, table, to, from))).results,"),
  M("the live deps lose the earlier tiers' reads", "  return {\n    ...liveDeps(relay, secret),\n    // the planner's own pipeline", "  return {\n    // the planner's own pipeline"),
  M("the repoint is not sent through the write layer", "    repoint: (q) => write(relay, secret, q),", "    repoint: async () => 1,"),
  M("the DELETE is not sent through the write layer", "    del: (q) => write(relay, secret, q),", "    del: async () => 1,"),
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

