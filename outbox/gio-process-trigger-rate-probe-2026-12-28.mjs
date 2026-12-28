// gio-process-trigger-rate-probe-2026-12-28.mjs: runs the PRODUCTION analyzeSoccerProcessFromR2 (src/gio-r2-depth.js) over real stored stats.json read through the
// deployed relay (GET /bsd/r2/read), and reports how often each trigger fires under the rule now in the source: xG only when every shot has a measured number,
// and a shot count only where src/shot-figures.js says it is worth stating (the side with more shots is not ahead, has at least twice the other's and at least 10).
//
//   node outbox/gio-process-trigger-rate-probe-2026-12-28.mjs
//
// COVERAGE (Rule 91): the SAME 80 matches as outbox/gio-shot-side-orientation-probe-2026-12-27.mjs (the 10 newest finalized per league, 8 leagues, scores read from D1
// regular_season_games on 2026-12-27). The archive holds ~1,900 soccer rows with a BSD id; this samples 80 and says nothing about the other ~1,800. Every one of the 80 is
// read as a finalized copy (copyFinal true is ASSUMED for the probe, which asks about the trigger, not about the copy).
import { analyzeSoccerProcessFromR2 } from '../src/gio-r2-depth.js'
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const data = {
  bundesliga: '213792:2-1,213785:1-5,213790:2-1,213787:4-1,213788:3-2,213786:2-2,213793:1-1,213791:2-0,213789:2-0,213777:1-4',
  eflchamp: '214239:2-1,214246:1-0,214238:0-2,214240:0-1,214241:2-1,214242:0-0,214243:4-4,214244:1-1,214245:1-1,214247:1-2',
  epl: '209696:1-3,209702:2-0,209695:2-0,209698:0-2,209699:0-4,209701:0-0,209704:1-0,209700:1-1,209703:1-2,209689:0-2',
  laliga: '215680:2-1,215687:3-2,215681:0-2,215682:2-0,215685:1-0,215683:0-3,215688:4-0,215689:0-2,215686:1-3,215684:3-0',
  ligue1: '210557:2-0,210562:4-2,210559:1-2,210560:2-0,210554:1-0,210561:0-1,210556:2-0,210558:1-2,210555:1-1,210553:1-2',
  seriea: '210210:1-3,210215:1-0,210216:1-2,210212:0-2,210209:2-2,210214:4-1,210207:1-1,210208:0-3,210211:2-6,210213:1-5',
  ucl: '601082:0-0,601164:0-3,601043:2-4,601066:2-1,601134:2-2,601118:4-0,601052:1-2,601095:1-1,601145:0-1,601137:3-2',
  europa: '601284:1-4,601216:2-3,601183:1-0,601229:1-5,601235:2-2,601275:1-1,601257:1-1,601278:2-3,601302:2-1,601175:3-0',
}
const get = async (k) => { const r = await fetch(`${R}/bsd/r2/read?key=${k}`); if (!r.ok) throw new Error(`${k} http ${r.status}`); return r.json() }
const t = { matches: 0, decided: 0, found: 0, byXg: 0, shotsOnly: 0, withCounts: 0, nothing: 0, other: {}, estimatedMatches: 0, shotsOnlyEstimated: 0, shotsOnlyWinnerAheadOnXg: 0, examples: [] }
for (const [prefix, csv] of Object.entries(data)) for (const row of csv.split(',')) {
  const [id, sc] = row.split(':'); const [hs, as] = sc.split('-').map(Number); t.matches++
  const stats = await get(`bsd/${prefix}/${id}/stats.json`)
  const game = { id, date: '2026-12-27', home: 'H', away: 'A', home_score: hs, away_score: as, finalized_at: '2026-12-27 20:00:00' }
  const p = analyzeSoccerProcessFromR2({ game, statsBody: stats, fetchedAt: '2026-12-27T20:00:00Z', copyFinal: true })
  if (stats.shotmap.some((s) => s.xg_estimated === true)) t.estimatedMatches++
  if (hs === as) continue
  t.decided++
  if (p.status === 'found') {
    t.found++
    const xgFired = /carried the better of the chances/.test(p.statement)
    if (xgFired) t.byXg++; else { t.shotsOnly++; if (p.limits.some((l) => /xG is not used/.test(l))) t.shotsOnlyEstimated++ }
    if (p.facts.some((f) => /shots/.test(f.statement))) t.withCounts++
    if (t.examples.length < 12) t.examples.push(`${prefix}/${id} ${hs}-${as}: ${xgFired ? 'xG' : 'shots only'} | ${p.facts.map((f) => f.statement).slice(0, 2).join(' | ')}`)
  } else if (p.status === 'nothing_notable') t.nothing++
  else t.other[p.status] = (t.other[p.status] || 0) + 1
}
console.log(`checked ${t.matches} of 80 sampled matches (the 10 newest finalized per league, 8 leagues); ${t.decided} decided, ${t.matches - t.decided} level`)
console.log(`matches with an estimated xG on some shot: ${t.estimatedMatches}`)
console.log(`finding fired on ${t.found} of ${t.decided} decided: by xG ${t.byXg}, by shots only ${t.shotsOnly} (of which xG not used ${t.shotsOnlyEstimated}); nothing notable ${t.nothing}; other ${JSON.stringify(t.other)}`)
console.log(`findings that state a shot count: ${t.withCounts} of ${t.found}`)
for (const e of t.examples) console.log('  ' + e)
const ok = t.found + t.nothing + Object.values(t.other).reduce((a, b) => a + b, 0) === t.decided
console.log(ok ? 'RESULT PASS: every decided match got exactly one status' : 'RESULT FAIL')
process.exit(ok ? 0 : 1)
