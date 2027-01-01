#!/usr/bin/env node
/**
 * mutate-player-measures-real-matches.mjs: each rule of scripts/player-measures-real-matches.mjs, taken away or weakened, must turn its self-test red (Rule 90).
 *
 * A mutant is a copy of that script with one line changed, written beside it (its imports are relative) under a name that starts with a dot, run with --self-test and
 * removed. It counts as caught only when the self-test ran to its own summary and a named row failed: a crash proves nothing, and a row that only says the self-test
 * did not reach its end (row Z) is a crash. An anchor that is not in the script exactly once is NOT APPLIED and fails this run. The unmutated script is run first.
 *
 * The definition itself (scripts/player-measures.mjs) is not broken here: its 87 on-purpose breaks are the laboratory's scripts/mutate-player-measures.mjs, where it is built.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const TARGET = join(HERE, 'player-measures-real-matches.mjs')
const MUTANT = join(HERE, `.player-measures-real-matches-mutant-${process.pid}.mjs`)
const src = readFileSync(TARGET, 'utf8')

const M = [
  // the list of matches
  ['last season\'s match is not listed', "for (const [season, ev] of [['this', L?.current], ['last', L?.previous]]) {", "for (const [season, ev] of [['this', L?.current]]) {"],
  ['every match is called this season\'s', "out.push({ slug, season, id: idOf(ev.id)", "out.push({ slug, season: 'this', id: idOf(ev.id)"],
  ['the two team ids are swapped', 'homeTeamId: ev.home_team_id, awayTeamId: ev.away_team_id', 'homeTeamId: ev.away_team_id, awayTeamId: ev.home_team_id'],
  ['the event\'s xG word is dropped', "hasXg: typeof ev.has_xg === 'boolean' ? ev.has_xg : null })", 'hasXg: null })'],
  ['the list may be any length', 'export const EXPECTED_MATCHES = 22', 'export const EXPECTED_MATCHES = 21'],
  ['the call budget is ten times the need', 'export const CALL_BUDGET = 96', 'export const CALL_BUDGET = 960'],
  // what the definition is handed
  ['the owner\'s ruling is not applied to last season', "startUnknownByRuling: asRuled && match.season === 'last',", 'startUnknownByRuling: false,'],
  ['the ruling is applied to this season too', "startUnknownByRuling: asRuled && match.season === 'last',", 'startUnknownByRuling: asRuled,'],
  ['the match is handed over as not finished', '  final: true, homeTeamId: match.homeTeamId', '  final: false, homeTeamId: match.homeTeamId'],
  ['the shot module\'s count rule is replaced', 'export const SHOT_RULES = { countsAsShot, isOnTarget }', 'export const SHOT_RULES = { countsAsShot: () => true, isOnTarget }'],
  ['the shot module\'s on-target rule is replaced', 'export const SHOT_RULES = { countsAsShot, isOnTarget }', 'export const SHOT_RULES = { countsAsShot, isOnTarget: s => s?.type === \'goal\' }'],
  // each value, known and unknown
  ['an unknown value is tallied as known', 'if (p[k].unknown === null) t.known++; else bump(t.unknown, p[k].unknown)', 't.known++'],
  // beside the relay's reader
  ['the reader is not told the player\'s side', 'side: p.side ?? undefined, lineups', 'side: undefined, lineups'],
  ['a refused line is not tallied by its reason', 'if (!r.ok) { bump(t.refused, r.reason); continue }', 'if (!r.ok) continue'],
  ['start is compared the wrong way round', "else judge(t.start, p.start, p.start.value, L.part === 'started')", "else judge(t.start, p.start, p.start.value, L.part !== 'started')"],
  ['a line the reader calls absent is judged as a start', "if (L.part === 'absent') t.start.readerSaysAbsent++", 'if (false) t.start.readerSaysAbsent++'],
  ['goals are compared with themselves', 'judge(t.goals, p.goal, p.goal.value, L.goals)', 'judge(t.goals, p.goal, p.goal.value, p.goal.value)'],
  ['a red card is not a booking', 'judge(t.booked, cards, p.yellow.value + p.red.value > 0, L.booked)', 'judge(t.booked, cards, p.yellow.value > 0, L.booked)'],
  ['a sending-off is read the wrong way round', 'judge(t.sentOff, p.red, p.red.value === 1, L.sentOff)', 'judge(t.sentOff, p.red, p.red.value === 0, L.sentOff)'],
  ['a value unknown here is counted as a difference', 'if (cell.unknown !== null) tally.definitionUnknown++; else if (mine === theirs) tally.same++', 'if (mine === theirs) tally.same++'],
  ['minutes unknown here are compared anyway', 'if (p.minutes.unknown !== null) { t.minutes.definitionUnknown++; continue }', 'if (false) { t.minutes.definitionUnknown++; continue }'],
  ['minutes 3 apart count as 1 apart', 'else if (size <= 1) t.minutes.within1++', 'else if (size <= 3) t.minutes.within1++'],
  ['minutes 30 apart count as 5 apart', 'else if (size <= 5) t.minutes.within5++', 'else if (size <= 30) t.minutes.within5++'],
  ['which side has more minutes is swapped (row)', 'if (gap > 0) t.minutes.rowMore++', 'if (gap < 0) t.minutes.rowMore++'],
  ['which side has more minutes is swapped (reader)', 'if (gap < 0) t.minutes.readerMore++', 'if (gap > 0) t.minutes.readerMore++'],
  ['the largest minutes gap is the last one seen', 't.minutes.maxGap = Math.max(t.minutes.maxGap, size)', 't.minutes.maxGap = size'],
  // shots
  ['every shot-list entry is counted', 'const counted = list.filter(countsAsShot)', 'const counted = list'],
  ['every counted shot is said to name a player', 'withPlayerId: counted.filter(s => idOf(s?.player_id) !== null).length', 'withPlayerId: counted.length'],
  ['every counted shot is said to name a side', "withSide: counted.filter(s => typeof s?.home === 'boolean').length", 'withSide: counted.length'],
  ['every counted shot is said to carry xG', 'withXg: counted.filter(s => num(s?.xg) !== null).length', 'withXg: counted.length'],
  ['the sides\' shot totals are swapped', 'sides: { shots: [c.home.shots, c.away.shots]', 'sides: { shots: [c.away.shots, c.home.shots]'],
  ['the team\'s shots are read from its shots on target', 'shots: [num(team.home?.total_shots), num(team.away?.total_shots)]', 'shots: [num(team.home?.shots_on_target), num(team.away?.shots_on_target)]'],
  ['only the home total is set beside the team\'s', 'const same = (a, b) => a[0] === b[0] && a[1] === b[1]', 'const same = (a, b) => a[0] === b[0]'],
  ['a player\'s shots are set beside his row\'s shots on target', "[['shot', 'total_shots'], ['onTarget', 'shots_on_target']]", "[['shot', 'shots_on_target'], ['onTarget', 'shots_on_target']]"],
  ['a figure that differs from the row is counted as the same', 'else if (p[value].value === theirs) tally.same++; else tally.different++', 'else if (true) tally.same++; else tally.different++'],
  ['a row with no figure is compared anyway', 'else if (theirs === null) tally.rowUnknown++; else if (p[value].value === theirs)', 'else if (p[value].value === theirs)'],
  ['a figure unknown here is compared anyway', 'if (p[value].unknown !== null) tally.definitionUnknown++; else if (theirs === null) tally.rowUnknown++', 'if (theirs === null) tally.rowUnknown++'],
  ['two rows with one id: the first is used', 'const row = mine.length === 1 ? mine[0] : null', 'const row = mine[0] ?? null'],
  ['xG is set beside the row\'s expected assists', 'const theirs = row ? num(row.expected_goals) : null', 'const theirs = row ? num(row.expected_assists) : null'],
  ['xG half a goal apart counts as the same', 'if (gap <= 0.005) x.within005++', 'if (gap <= 0.5) x.within005++'],
  ['xG any distance apart counts as close', 'else if (gap <= 0.05) x.within05++', 'else if (gap <= 5) x.within05++'],
  ['the largest xG gap is the last one seen', 'x.maxGap = Math.max(x.maxGap, Math.round(gap * 1000) / 1000)', 'x.maxGap = Math.round(gap * 1000) / 1000'],
  // position
  ['a player not on the sheet by id is counted as a different position', 'if (mine.length !== 1) { t.notOnSheetById++; continue }', 'if (mine.length !== 1) { t.different++; continue }'],
  ['a position unknown here is compared anyway', 'if (p.position.unknown !== null) { t.definitionUnknown++; continue }', 'if (false) { t.definitionUnknown++; continue }'],
  ['the sheet\'s letter is read in the case it came in', "const sheet = String(mine[0].position ?? '').trim().toUpperCase()", "const sheet = String(mine[0].position ?? '').trim()"],
  ['a different position is counted as the same', 'if (sheet === p.position.value) t.same++; else {', 'if (true) t.same++; else {'],
  // match events
  ['goals are sorted by the wrong key', "kinds: kinds(goals, 'goal_type')", "kinds: kinds(goals, 'type')"],
  ['an own goal with no scorer is counted as a goal that names nobody', "withoutPlayerId: goals.filter(e => norm(e?.goal_type) !== 'owngoal' && idOf(e?.player_id) === null).length", 'withoutPlayerId: goals.filter(e => idOf(e?.player_id) === null).length'],
  ['a goal with a side is counted as one without', "withoutSide: goals.filter(e => typeof e?.is_home !== 'boolean').length", "withoutSide: goals.filter(e => typeof e?.is_home === 'boolean').length"],
  ['players\' cards are counted as managers\'', 'toManagers: cards.filter(e => e?.is_manager === true).length', 'toManagers: cards.filter(e => e?.is_manager !== true).length'],
  ['a manager\'s card is counted as a card that names no player', 'withoutPlayerId: cards.filter(e => e?.is_manager !== true && idOf(e?.player_id) === null).length', 'withoutPlayerId: cards.filter(e => idOf(e?.player_id) === null).length'],
  ['substitutions with nobody coming on are read from who went off', 'inWithoutId: subs.filter(e => idOf(e?.player_in_id) === null).length', 'inWithoutId: subs.filter(e => idOf(e?.player_out_id) === null).length'],
  ['substitutions with nobody going off are read from who came on', 'outWithoutId: subs.filter(e => idOf(e?.player_out_id) === null).length', 'outWithoutId: subs.filter(e => idOf(e?.player_in_id) === null).length'],
  ['a full-time mark that is still live counts', "String(e?.text ?? '').trim().toUpperCase() === text && e?.is_live !== true)", "String(e?.text ?? '').trim().toUpperCase() === text)"],
  ['a full-time mark is read in the case it came in', "String(e?.text ?? '').trim().toUpperCase() === text && e?.is_live !== true)", "String(e?.text ?? '').trim() === text && e?.is_live !== true)"],
  ['the shootout period is read from the full-time mark', "shootoutPeriod: period('PEN')", "shootoutPeriod: period('FT')"],
  ['match events that did not decode are said to have decoded', '    decoded, entries: list.length,', '    decoded: true, entries: list.length,'],
  // rows and the team sheet
  ['a row with no minutes is not counted', 'if (v === null) { minutes.none++; continue }', 'if (v === null) continue'],
  ['rows at 0 minutes and above are swapped', 'if (v === 0) minutes.zero++; else minutes.above++', 'if (v === 0) minutes.above++; else minutes.zero++'],
  ['minutes that are not whole are not counted', 'if (!Number.isInteger(v)) minutes.notWhole++', 'if (false) minutes.notWhole++'],
  ['the largest minutes are the last row\'s', 'maxMinutes = Math.max(maxMinutes ?? 0, v)', 'maxMinutes = v'],
  ['every team sheet is said to be confirmed', "sheet: { confirmed: status === 'confirmed' || bodies.lineups?.confirmed === true,", 'sheet: { confirmed: true,'],
  ['sheet entries with an id are counted as those without', 'withoutId: entries.filter(e => idOf(e?.id) === null).length } }', 'withoutId: entries.filter(e => idOf(e?.id) !== null).length } }'],
  // one match
  ['the laboratory\'s copy is not run', "sameAsLab: lab ? JSON.stringify(lab.measuresOfMatch(inputOf(match, bodies), SHOT_RULES)) === JSON.stringify(stored) : null,", 'sameAsLab: lab ? true : null,'],
  ['last season\'s sheet is never read without the ruling', "const asSheet = match.season === 'last' ? measuresOfMatch(inputOf(match, bodies, false), SHOT_RULES) : stored", 'const asSheet = stored'],
  ['every player line is put on the home side', "bump(o, p.side ?? 'none')", "bump(o, 'home')"],
  ['the record carries the players\' own lines', 'ok: true, players: stored.players.length, sides:', 'ok: true, players: stored.players, sides:'],
  // adding up
  ['the largest is added up like a count', "total[k] = /^max/.test(k) ? Math.max(total[k] ?? 0, v) : (total[k] ?? 0) + v", 'total[k] = (total[k] ?? 0) + v'],
  ['a no is counted as a yes', "total[k][v ? 'yes' : 'no']++", 'total[k].yes++'],
  ['a list is added up like a record', "else if (v && typeof v === 'object' && !Array.isArray(v)) {", "else if (v && typeof v === 'object') {"],
  // the laboratory's copy
  ['any two files are called the same bytes', 'sameBytes: files.every(f => sums[f].relay === sums[f].lab), module }', 'sameBytes: true, module }'],
  ['one file the same is enough', 'sameBytes: files.every(f => sums[f].relay === sums[f].lab), module }', 'sameBytes: files.some(f => sums[f].relay === sums[f].lab), module }'],
  // a whole run
  ['a list of the wrong length is not a failure', 'if (matches.length !== expected) failures.push(', 'if (false) failures.push('],
  ['a run without the laboratory\'s copy is not a failure', "if (!lab) failures.push(\"the laboratory's copy was not given (--lab DIR), so the same numbers were not shown\")", 'if (!lab) void 0'],
  ['a copy that is not the laboratory\'s file is not a failure', 'else if (!lab.sameBytes) failures.push(', 'else if (false) failures.push('],
  ['a nonexistent event that answers with rows is not a failure', 'if (negRows > 0) failures.push(', 'if (false) failures.push('],
  ['an unread answer is not a failure', "const unread = PARTS.filter(([name]) => !held(name) && got[name].status !== 404)", 'const unread = []'],
  ['an answer of 404 fails the run', "const unread = PARTS.filter(([name]) => !held(name) && got[name].status !== 404)", 'const unread = PARTS.filter(([name]) => !held(name))'],
  ['a match the definition will not read is not a failure', "if (!rec.ok) { failures.push(`${key} (event ${m.id}): the definition would not read it: ${rec.reason}`); continue }", 'if (!rec.ok) continue'],
  ['two copies that give different numbers are not a failure', 'if (rec.sameAsLab === false) failures.push(', 'if (false) failures.push('],
  ['a match with different numbers is counted as the same', 'if (rec.sameAsLab === true) out.lab.matchesSame++', 'if (rec.sameAsLab !== null) out.lab.matchesSame++'],
  ['a run that read fewer matches than listed is not a failure', 'if (out.matchesRead !== matches.length) failures.push(', 'if (false) failures.push('],
  ['the seasons are added up together', "filter(([k, r]) => k.endsWith(`:${season}`) && r.ok)", 'filter(([k, r]) => r.ok)'],
  ['the match events are read from the team sheet\'s address', "['incidents', 'incidents']]", "['incidents', 'lineups']]"],
  // the report
  ['the report does not say its coverage', "lines.push(`COVERAGE: read ${o.matchesRead} of ${o.matchesListed} matches", "lines.push(`read ${o.matchesRead} of ${o.matchesListed} matches"],
  ['the report does not say the list is a sample', 'lines.push("  The list is a sample:', 'lines.push("  The list:'],
  ['the report lists 200s as 404s', "filter(([, st]) => st === 404)", 'filter(([, st]) => st === 200)'],
  ['the report says same bytes whatever was found', "same bytes ${o.lab.sameBytes ? 'yes' : 'NO'}", "same bytes ${o.lab.sameBytes ? 'yes' : 'yes'}"],
  ['the report is silent when the laboratory\'s copy was not given', ': "the laboratory\'s copy: NOT GIVEN")', ": '')"],
  ['a failed run\'s report says no failure', "o.failures.length ? `FAILED: ${o.failures.length}` : 'No failure: every match was read and the two copies agree.'", "'No failure: every match was read and the two copies agree.'"],
]

const run = text => {
  writeFileSync(MUTANT, text)
  const r = spawnSync(process.execPath, [MUTANT, '--self-test'], { encoding: 'utf8', timeout: 60000 })
  const out = r.stdout || ''
  const m = /^(\d+) of (\d+) self-test rows passed$/m.exec(out)
  if (!m) return { verdict: 'error', rows: [] }
  const rows = [...out.matchAll(/^FAIL {2}(\S+)/gm)].map(x => x[1])
  if (r.status === 0 && m[1] === m[2]) return { verdict: 'pass', rows }
  const named = rows.filter(id => id !== 'Z')
  return { verdict: r.status !== 0 && Number(m[1]) < Number(m[2]) && named.length ? 'red' : 'error', rows: named }
}

let caught = 0, notApplied = 0, exit = 1
try {
  if (run(src).verdict !== 'pass') { console.log('FAIL: the self-test is already red on an unmutated copy'); process.exitCode = 1 } else {
    console.log('positive control: the unmutated copy passes')
    for (const [label, anchor, to] of M) {
      const n = src.split(anchor).length - 1
      if (n !== 1) { notApplied++; console.log(`NOT APPLIED  ${label}  (anchor found ${n} times)`); continue }
      const mutant = src.replace(anchor, () => to)
      if (mutant === src) { notApplied++; console.log(`NOT APPLIED  ${label}  (the change is no change)`); continue }
      const v = run(mutant)
      if (v.verdict === 'red') { caught++; console.log(`CAUGHT       ${label}  (${v.rows.slice(0, 4).join(', ')}${v.rows.length > 4 ? `, and ${v.rows.length - 4} more` : ''})`) }
      else console.log(`${v.verdict === 'pass' ? 'NOT CAUGHT ' : 'HARNESS ERR'}  ${label}`)
    }
    console.log(`\n${M.length} mutations: ${caught} caught${notApplied ? `, ${notApplied} not applied` : ''}`)
    exit = caught === M.length ? 0 : 1
  }
} finally {
  rmSync(MUTANT, { force: true })
}
process.exit(exit)
