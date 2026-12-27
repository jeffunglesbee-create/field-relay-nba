// gio-shot-side-orientation-probe-2026-12-27.mjs: reads real R2 stats.json and incidents.json for 80 finished soccer matches through the
// deployed relay (GET /bsd/r2/read) and reports what the shot and incident objects actually carry, against the final score in the archive.
//
//   node outbox/gio-shot-side-orientation-probe-2026-12-27.mjs
//
// COVERAGE (Rule 91): 80 matches = the 10 newest finalized matches, per league, of 8 leagues (bundesliga, eflchamp, epl, laliga, ligue1, seriea,
// ucl, europa), each with its bsd_event_id and final score read from D1 regular_season_games on 2026-12-27. The archive holds ~1,900 soccer rows
// with a BSD id; this is a sample of them and says nothing about the other 1,800.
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
const bump = (o, k) => { o[k] = (o[k] || 0) + 1 }
const t = { matches: 0, goalShotsEqualScoreByHomeFlag: 0, goalShotsEqualScoreSwapped: 0, mismatched: [], shots: 0, shotsWithHome: 0, shotsWithIsHome: 0,
  shotKeys: {}, gtype: {}, sit: {}, xgEstimatedShots: 0, withFT: 0, periodTexts: {}, decided: 0, flagged: 0, flaggedByXgGap: 0, flaggedByShareOnly: 0, flaggedShareOnlyWinnerAheadOnXg: 0 }
for (const [prefix, csv] of Object.entries(data)) for (const row of csv.split(',')) {
  const [id, sc] = row.split(':'); const [hs, as] = sc.split('-').map(Number); t.matches++
  const stats = await get(`bsd/${prefix}/${id}/stats.json`), inc = await get(`bsd/${prefix}/${id}/incidents.json`)
  for (const s of stats.shotmap) { t.shots++; if ('home' in s) t.shotsWithHome++; if ('is_home' in s) t.shotsWithIsHome++; for (const k of Object.keys(s)) bump(t.shotKeys, k); if ('gtype' in s) bump(t.gtype, s.gtype); bump(t.sit, s.sit); if (s.xg_estimated === true) t.xgEstimatedShots++ }
  const goals = (flag) => stats.shotmap.filter((s) => s.type === 'goal' && s.home === flag).length
  const gh = goals(true), ga = goals(false)
  if (gh === hs && ga === as) t.goalShotsEqualScoreByHomeFlag++
  else if (gh === as && ga === hs && hs !== as) t.goalShotsEqualScoreSwapped++
  else t.mismatched.push(`${prefix}/${id} score ${hs}-${as} goal shots ${gh}-${ga}`)
  const per = inc.incidents.filter((e) => e.type === 'period'); for (const e of per) bump(t.periodTexts, `${e.text}|live=${e.is_live}`)
  if (per.some((e) => String(e.text).toUpperCase() === 'FT' && e.is_live !== true)) t.withFT++
  if (hs !== as) {
    t.decided++
    const shots = stats.shotmap.filter((s) => s.gtype !== 'own'); const homeWon = hs > as
    const sum = (flag, f) => shots.filter((s) => s.home === flag).reduce((a, s) => a + f(s), 0)
    const wXg = sum(homeWon, (s) => s.xg), lXg = sum(!homeWon, (s) => s.xg), wN = sum(homeWon, () => 1)
    const byXg = lXg - wXg >= 0.75, byShare = wN / shots.length < 0.4
    if (byXg || byShare) { t.flagged++; if (byXg) t.flaggedByXgGap++; else { t.flaggedByShareOnly++; if (wXg > lXg) t.flaggedShareOnlyWinnerAheadOnXg++ } }
  }
}
console.log(`checked ${t.matches} of 80 sampled matches (10 newest finalized per league, 8 leagues); ${t.shots} shots`)
console.log(`shot side: \`home\` on ${t.shotsWithHome} of ${t.shots} shots, \`is_home\` on ${t.shotsWithIsHome}`)
console.log(`goal-type shots grouped by \`home\` equal the final score in ${t.goalShotsEqualScoreByHomeFlag} of ${t.matches} matches (swapped ${t.goalShotsEqualScoreSwapped}, other ${t.mismatched.length})`)
if (t.mismatched.length) console.log(t.mismatched.join('\n'))
console.log('shot keys:', JSON.stringify(t.shotKeys))
console.log('gtype values (goals only):', JSON.stringify(t.gtype), '| sit values:', JSON.stringify(t.sit), '| shots with an estimated xG:', t.xgEstimatedShots)
console.log(`incidents: period texts ${JSON.stringify(t.periodTexts)}; ${t.withFT} of ${t.matches} carry FT with is_live false`)
console.log(`pass 2 trigger on these ${t.decided} decided matches: flagged ${t.flagged} (xG gap ${t.flaggedByXgGap}, shot share only ${t.flaggedByShareOnly}; of the share-only ones the winner was AHEAD on xG in ${t.flaggedShareOnlyWinnerAheadOnXg})`)
const ok = t.goalShotsEqualScoreByHomeFlag === t.matches && t.shotsWithIsHome === 0 && t.shotsWithHome === t.shots
console.log(ok ? 'RESULT PASS: the shot side is `home`, and it agrees with the final score in every sampled match' : 'RESULT FAIL')
process.exit(ok ? 0 : 1)
