// gio-lineups-vs-incidents-probe-2026-12-27.mjs: does BSD's lineups document for a FINISHED match still describe that match?
// For each sampled match, the lineups document (GET /bsd/events/<id>/lineups through the deployed relay) is read against the R2 incidents.json the
// relay already holds for the same match, and the player-run parser pass 2 wrote (src/gio-r2-depth.js parsePlayerMatchLine) is run on every listed player.
// Three conservation checks per match, each of which a lineup of another match or a wrong sheet would break:
//   1. every player in the sheet parses (no unreadable line);
//   2. players marked came_on == substitution incidents;
//   3. goals summed over players == non-own-goal goal incidents.
// A deviation is NOT excused by reading: it counts as a named BSD id gap only when the sheet lists a player with a null id, or a substitution incident's incoming
// player has no id that is on the sheet. Each gap is printed. A deviation with no such gap is a failure.
//
//   node outbox/gio-lineups-vs-incidents-probe-2026-12-27.mjs
//
// COVERAGE (Rule 91): 40 matches = the 5 newest finalized matches in each of 8 leagues (bundesliga, eflchamp, epl, laliga, ligue1, seriea, ucl, europa), 2026-12-27.
// Two BSD calls per ten matches would be too few to say anything; this is 40 calls, spaced, against a 7,500 a day free tier (outbox/bsd-request-budget-latest.json).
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
  const linRes = await fetch(`${R}/bsd/events/${id}/lineups`); await sleep(150)
  const lin = await linRes.json()
  const incRes = await fetch(`${R}/bsd/r2/read?key=bsd/${prefix}/${id}/incidents.json`); const inc = await incRes.json()
  if (lin.lineup_status === 'confirmed') out.confirmed++
  if (linRes.headers.get('x-lineup-fill') === 'served') out.served++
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
console.log(`lineup_status confirmed on ${out.confirmed}, x-lineup-fill served on ${out.served}; updated_at by day: ${JSON.stringify(out.updatedAtDays)}`)
console.log(`player lines unreadable: ${out.unreadable}; matches where every conservation check holds exactly: ${out.ok} of ${out.matches}; matches with a named BSD id gap: ${out.idGap}; unexplained: ${out.failed.length}`)
if (out.gaps.length) console.log('BSD id gaps:\n  ' + out.gaps.join('\n  '))
if (out.failed.length) console.log('UNEXPLAINED:\n  ' + out.failed.join('\n  '))
const pass = out.failed.length === 0 && out.confirmed === out.matches
console.log(pass ? `RESULT PASS: ${out.ok + out.idGap} of ${out.matches} sampled BSD lineups agree with their match's incidents (${out.idGap} of them with a named id gap on BSD's side)` : 'RESULT FAIL')
process.exit(pass ? 0 : 1)
