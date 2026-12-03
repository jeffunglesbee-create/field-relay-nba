#!/usr/bin/env node
/**
 * Rule 90 for scripts/nfl-recent-epa-live-verify.mjs: each mutation breaks ONE condition of judge() (or one constant) in a copy of the script, and the script's own
 * --self-test (a good world plus deliberate breakages) must go red. CAUGHT = exit 1 with a FAIL line; a crash or any other exit is a harness error, not a catch; an anchor
 * that is missing or not unique applies nothing and fails the harness by name. NOT CAUGHT with no mutation applied would be worse than no test, so the anchor is asserted first.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/nfl-recent-epa-live-verify.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-nfl-recent-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const run = (file) => {
  try { execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return 'pass' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
const clean = join(dir, 'clean.mjs'); writeFileSync(clean, src)
if (run(SRC) !== 'pass' || run(clean) !== 'pass') { console.log('FAIL: the self-test is not green on clean source.'); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy\n')

const M = [
  ['recent: the status is ignored', "recent?.status === 200 && R !== null", "R !== null"],
  ['recent: a body with no data object passes', "recent?.status === 200 && R !== null", "recent?.status === 200"],
  ['season: the status is ignored', "season?.status === 200 && S !== null", "S !== null"],
  ['data: an array is accepted as the keyed object', "d && typeof d === 'object' && !Array.isArray(d) ? d : null", "d && typeof d === 'object' ? d : null"],
  ['stamps-present: the recent stamp is not required', "stampOk(recent.body.updated) && stampOk(season.body.updated)", "stampOk(season.body.updated)"],
  ['stamps-present: the season stamp is not required', "stampOk(recent.body.updated) && stampOk(season.body.updated)", "stampOk(recent.body.updated)"],
  ['stamps-present: a stamp that is not a date passes', "v !== '' && Number.isFinite(Date.parse(v))", "v !== ''"],
  // 'an empty stamp passes' (dropping `v !== ''`) was written and SURVIVED, and is provably equivalent: Date.parse('') is NaN, so the Number.isFinite test already refuses an empty string. Removed, not listed as caught.
  ['stamps-present: the two stamps must be equal again (the retired same-run rule)', "stampOk(recent.body.updated) && stampOk(season.body.updated),", "stampOk(recent.body.updated) && recent.body.updated === season.body.updated,"],
  ['same-season: the seasons are not compared', "isNum(recent.body.season) && recent.body.season === season.body.season", "isNum(recent.body.season)"],
  ['same-season: a non-number season passes', "isNum(recent.body.season) && recent.body.season === season.body.season", "recent.body.season === season.body.season"],
  ['teams: the count is not required', "rk.length === TEAMS && sk.length === TEAMS && missing.length === 0", "missing.length === 0"],
  ['teams: a team missing from recent passes', "sk.length === TEAMS && missing.length === 0 && keyed.length === 0", "sk.length === TEAMS && keyed.length === 0"],
  ['teams: a row under another team code passes', "missing.length === 0 && keyed.length === 0", "missing.length === 0"],
  ['teams: only the recent rows are held to their key', "const keyed = [...rk.filter((t) => R[t]?.team !== t), ...sk.filter((t) => S[t]?.team !== t)]", "const keyed = [...rk.filter((t) => R[t]?.team !== t)]"],
  ['seasonToDate: values are not compared', "|| r.seasonToDate[f] !== s[f]) off.push", ") off.push"],
  ['seasonToDate: a value that is not a number passes', "if (!isNum(r?.seasonToDate?.[f]) || r.seasonToDate[f] !== s[f]) off.push", "if (r?.seasonToDate?.[f] !== s[f]) off.push"],
  ['seasonToDate: a team absent from the season file is skipped silently AND counted as nothing', "off.length === 0 && rk.length > 0, `${off.length} value(s) differ", "off.length === 0, `${off.length} value(s) differ"],
  ['seasonToDate: the result is ignored', "add('seasonToDate-equals-season-file', off.length === 0 && rk.length > 0,", "add('seasonToDate-equals-season-file', true,"],
  ['seasonToDate: offPlays is not compared', "const SEASON_FIELDS = ['offEpaPerPlay', 'defEpaPerPlay', 'offSuccessRate', 'offPlays']", "const SEASON_FIELDS = ['offEpaPerPlay', 'defEpaPerPlay', 'offSuccessRate']"],
  ['delta: the tolerance is ten times too loose', "export const DELTA_TOLERANCE = 0.0011", "export const DELTA_TOLERANCE = 0.011"],
  ['delta: the tolerance is zero', "export const DELTA_TOLERANCE = 0.0011", "export const DELTA_TOLERANCE = 0"],
  ['delta: a missing delta passes', "!isNum(a) || !isNum(b) || !isNum(d) || Math.abs", "Math.abs"],
  ['delta: the result is ignored', "add('delta-is-recent-minus-season', badDelta.length === 0 && rk.length > 0,", "add('delta-is-recent-minus-season', true,"],
  ['delta: the sign is dropped', "Math.abs(d - (a - b)) > DELTA_TOLERANCE", "Math.abs(Math.abs(d) - Math.abs(a - b)) > DELTA_TOLERANCE"],
  ['delta: the success-rate delta is not looked at', "const DELTA_FIELDS = ['offEpaPerPlay', 'defEpaPerPlay', 'offSuccessRate']", "const DELTA_FIELDS = ['offEpaPerPlay', 'defEpaPerPlay']"],
  ['window: weeks need not be integers', "Number.isInteger(w.fromWeek) && Number.isInteger(w.toWeek) && Number.isInteger(w.games) &&", "isNum(w.fromWeek) && isNum(w.toWeek) && isNum(w.games) &&"],
  ['window: a range wider than the window passes', "w.toWeek - w.fromWeek + 1 <= RECENT_WEEKS && w.games >= 1", "w.games >= 1"],
  ['window: zero games passes', "w.games >= 1 && w.games <=", "w.games >= 0 && w.games <="],
  ['window: more games than weeks passes', "&& w.games <= w.toWeek - w.fromWeek + 1\n", "\n"],
  ['window: teams may carry different ranges', "badWin.length === 0 && wins.size === 1 && rk.length > 0", "badWin.length === 0 && rk.length > 0"],
  ['window: no window at all passes', "badWin.length === 0 && wins.size === 1", "wins.size === 1"],
  ['window: the recent-weeks constant is wrong', "export const RECENT_WEEKS = 4 ", "export const RECENT_WEEKS = 8 "],
  ['verdict: a failed check does not fail the run', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: true, checks }"],
  ['verdict: the early return reports ok', "if (!R || !S) return { ok: false, checks }", "if (!R || !S) return { ok: true, checks }"],
]

let caught = 0, survived = [], errors = []
for (const [name, from, to] of M) {
  const n = src.split(from).length - 1
  if (n !== 1) { console.log(`FAIL (harness): "${name}": anchor found ${n} time(s), needs exactly 1`); process.exit(1) }
  const file = join(dir, `m${caught + survived.length + errors.length}.mjs`)
  writeFileSync(file, src.replace(from, () => to))
  const v = run(file)
  console.log(`${v === 'red' ? 'CAUGHT     ' : v === 'pass' ? 'NOT CAUGHT ' : 'ERROR      '} ${name}`)
  if (v === 'red') caught++; else if (v === 'pass') survived.push(name); else errors.push(name)
}
console.log(`\nmutations: ${caught} of ${M.length} caught${errors.length ? `, ${errors.length} harness error(s)` : ''}`)
console.log('COVERAGE: judge() and its constants in scripts/nfl-recent-epa-live-verify.mjs, mutated one condition at a time in a copy. NOT mutated: get() and the main block (the live read), which only a deployed run exercises.')
process.exit(caught === M.length ? 0 : 1)
