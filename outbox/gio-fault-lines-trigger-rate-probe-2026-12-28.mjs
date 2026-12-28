// gio-fault-lines-trigger-rate-probe-2026-12-28.mjs: runs the PRODUCTION loadSoccerR2Enrichment (src/gio-r2-depth.js) over real archive rows and real stored
// incidents.json (read through the deployed relay, GET /archive/sport/<label> and GET /bsd/r2/read), and reports how often the opening-quarter fault line fires.
//
//   node outbox/gio-fault-lines-trigger-rate-probe-2026-12-28.mjs
//
// COVERAGE (Rule 91): 6 of the 14 archive labels that carry a BSD id (Bundesliga, EFL Championship, EPL, La Liga, Ligue 1, Serie A), the 250 newest finalized rows
// of each label as `peers` (what production reads), and each team's NEWEST finalized game with a BSD id as "tonight". It says nothing about the other 8 labels
// (cups, MLS, European qualifying). The stored copy's `final` flag is not served by /bsd/r2/read, so the process finding is out of scope here; only r2Threads is read.
import { loadSoccerR2Enrichment } from '../src/gio-r2-depth.js'
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const LABELS = ['Bundesliga', 'EFL Championship', 'EPL', 'La Liga', 'Ligue 1', 'Serie A']
const cache = new Map(); let reads = 0, missing = 0
const bucket = { get: async (key) => {
  if (!cache.has(key)) cache.set(key, (async () => {
    reads++
    const r = await fetch(`${R}/bsd/r2/read?key=${key}`)
    if (!r.ok) { missing++; return null }
    const text = await r.text()
    return { text: async () => text, uploaded: null, customMetadata: {} }
  })())
  return cache.get(key)
} }
const norm = (s) => String(s ?? '').trim().toLowerCase()
const t = { labels: 0, games: 0, teamsSeen: 0, teamsWith5Priors: 0, fired: 0, verdicts: {}, perLabel: {}, examples: [] }
for (const label of LABELS) {
  const r = await fetch(`${R}/archive/sport/${encodeURIComponent(label)}`); if (!r.ok) throw new Error(label + ' ' + r.status)
  const rows = (await r.json()).games.filter((g) => g.finalized_at).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 250)
  t.labels++
  const covered = new Set(); const lab = { teams: 0, with5: 0, fired: 0 }
  for (const g of rows) {
    if (!g.bsd_event_id || (covered.has(norm(g.home)) && covered.has(norm(g.away)))) continue
    t.games++
    const out = await loadSoccerR2Enrichment({ db: null, bucket, game: g, peers: rows, assembledAt: '2026-12-28T00:00:00Z' })
    for (const team of [g.home, g.away]) {
      if (covered.has(norm(team))) continue
      covered.add(norm(team)); lab.teams++
      const priors = rows.filter((p) => String(p.id) !== String(g.id) && String(p.date).slice(0, 10) < String(g.date).slice(0, 10) && p.bsd_event_id && (norm(p.home) === norm(team) || norm(p.away) === norm(team))).slice(0, 8)
      if (priors.length >= 5) lab.with5++
      const th = out.r2Threads.find((x) => norm(x.team) === norm(team))
      if (th) { lab.fired++; t.verdicts[th.verdict] = (t.verdicts[th.verdict] || 0) + 1; if (t.examples.length < 6) t.examples.push(`${label}: ${th.summary} (sample ${th.sample}, ${th.window})`) }
    }
  }
  t.perLabel[label] = lab; t.teamsSeen += lab.teams; t.teamsWith5Priors += lab.with5; t.fired += lab.fired
}
console.log(`checked ${t.labels} of 14 labels, ${t.games} games as "tonight", ${t.teamsSeen} teams; ${reads} R2 reads (${missing} not found)`)
for (const [l, v] of Object.entries(t.perLabel)) console.log(`  ${l.padEnd(18)} teams ${String(v.teams).padStart(2)}  with 5+ prior BSD matches ${String(v.with5).padStart(2)}  fault line fired ${v.fired}`)
console.log(`teams with 5+ prior matches: ${t.teamsWith5Priors} of ${t.teamsSeen}; fault line fired for ${t.fired} of them (${t.teamsWith5Priors ? Math.round(100 * t.fired / t.teamsWith5Priors) : 0}%); verdicts ${JSON.stringify(t.verdicts)}`)
t.examples.forEach((e) => console.log('  ' + e))
const ok = t.fired <= t.teamsWith5Priors && t.teamsSeen > 0
console.log(ok ? 'RESULT PASS: ran the production function on real rows; fired never exceeds the teams that had enough priors' : 'RESULT FAIL')
process.exit(ok ? 0 : 1)
