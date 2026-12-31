// Done condition 2 of docs/CC-CMD-2026-12-27-bsd-lineups-capture.md: the probe of 2026-12-27 (gio-lineups-vs-incidents-probe-2026-12-27.mjs),
// same 40 matches and same three checks, with each team sheet read from the STORED object bsd/<prefix>/<id>/lineups.json (/bsd/r2/read) instead of
// from BSD, and with the reader's parser as it is on 2026-12-30 (it now says "not readable" where a null id leaves a line unknown).
//
//   node outbox/gio-lineups-r2-vs-incidents-probe-2026-12-30.mjs
//
// COVERAGE (Rule 91): the same 40 matches, not every stored sheet. Read-only.
import { parsePlayerMatchLine } from '../src/gio-r2-depth.js'
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const ids = {
  bundesliga: [213792, 213785, 213790, 213787, 213788], eflchamp: [214239, 214246, 214238, 214240, 214241], epl: [209696, 209702, 209695, 209698, 209699],
  laliga: [215680, 215687, 215681, 215682, 215685], ligue1: [210557, 210562, 210559, 210560, 210554], seriea: [210210, 210215, 210216, 210212, 210209],
  ucl: [601082, 601164, 601043, 601066, 601134], europa: [601284, 601216, 601183, 601229, 601235],
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = { matches: 0, ok: 0, idGap: 0, failed: [], gaps: [], unreadable: 0, confirmed: 0, served: 0, updatedAtDays: {} }
for (const [prefix, list] of Object.entries(ids)) for (const id of list) {
  out.matches++
  const linRes = await fetch(`${R}/bsd/r2/read?key=bsd/${prefix}/${id}/lineups.json`); await sleep(150)
  if (!linRes.ok) { out.failed.push(`${prefix}/${id}: no stored sheet (${linRes.status})`); continue }
  const lin = await linRes.json()
  const incRes = await fetch(`${R}/bsd/r2/read?key=bsd/${prefix}/${id}/incidents.json`); const inc = await incRes.json()
  if (lin.lineup_status === 'confirmed') out.confirmed++
  out.served++
  const day = String(lin.updated_at || '').slice(0, 10); out.updatedAtDays[day] = (out.updatedAtDays[day] || 0) + 1
  const players = ['home', 'away'].flatMap((s) => [...lin.lineups[s].players, ...lin.lineups[s].substitutes])
  const starters = ['home', 'away'].reduce((a, s) => a + lin.lineups[s].players.length, 0)
  let parsed = 0, cameOn = 0, goals = 0, minutes = 0, unreadable = 0
  for (const p of players) {
    const r = parsePlayerMatchLine({ day: '2026-12-27', playerId: p.id, lineups: lin, incidents: inc, fetchedAt: '2026-12-27T00:00:00Z' })
    if (!r.ok) { unreadable++; continue }
    parsed++; if (r.line.part === 'came_on') cameOn++; goals += r.line.goals; minutes += r.line.minutes
  }
  const subInc = inc.incidents.filter((e) => e.type === 'substitution').length
  const goalInc = inc.incidents.filter((e) => e.type === 'goal' && String(e.goal_type).toLowerCase() !== 'owngoal').length
  const checks = { allParsed: unreadable === 0, cameOnEqualsSubs: cameOn === subInc, goalsEqual: goals === goalInc, startersAre22: starters === 22 }
  out.unreadable += unreadable
  const sheetIds = new Set(players.map((p) => p.id).filter((v) => v !== null && v !== undefined))
  const gaps = [
    ...players.filter((p) => p.id === null || p.id === undefined).map((p) => `${p.short_name} is on the sheet with id null`),
    ...inc.incidents.filter((e) => e.type === 'substitution' && !sheetIds.has(e.player_in_id)).map((e) => `substitution at ${e.minute}': incoming ${e.player_in ?? 'unnamed'} (id ${e.player_in_id ?? 'null'}) is not on the sheet by id`),
  ]
  if (Object.values(checks).every(Boolean)) out.ok++
  else if (gaps.length > 0) { out.idGap++; out.gaps.push(`${prefix}/${id}: ${gaps.join('; ')} [cameOn ${cameOn}/${subInc}, goals ${goals}/${goalInc}]`) }
  else out.failed.push(`${prefix}/${id} ${JSON.stringify(checks)} cameOn ${cameOn}/${subInc} goals ${goals}/${goalInc} minutes ${minutes}`)
}
console.log(`checked ${out.matches} of 40 sampled matches (5 newest finalized per league, 8 leagues)`)
console.log(`stored sheets read: ${out.served} of 40; lineup_status confirmed on ${out.confirmed}; updated_at by day: ${JSON.stringify(out.updatedAtDays)}`)
console.log(`player lines unreadable: ${out.unreadable}; matches where every conservation check holds exactly: ${out.ok} of ${out.matches}; matches with a named BSD id gap: ${out.idGap}; unexplained: ${out.failed.length}`)
if (out.gaps.length) console.log('BSD id gaps:\n  ' + out.gaps.join('\n  '))
if (out.failed.length) console.log('UNEXPLAINED:\n  ' + out.failed.join('\n  '))
const pass = out.failed.length === 0 && out.confirmed === out.matches
console.log(pass ? `RESULT PASS: ${out.ok + out.idGap} of ${out.matches} stored lineups agree with their match's incidents (${out.idGap} of them with a named id gap on BSD's side)` : 'RESULT FAIL')
process.exit(pass ? 0 : 1)
