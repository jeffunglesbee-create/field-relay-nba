// Probe (docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 5, Rule 68 PRE-BUILD; extends
// CC-CMD-2026-12-01-game-note-from-espn-competition-notes, which built the NBA-only archive `note`):
// what does ESPN's public scoreboard carry in competitions[0].notes for college football (bowls,
// the playoff, conference championships) and college basketball (in-season tournaments, the NCAA
// tournament, conference tournaments), against ordinary control dates?
// Writes outbox/college-notes-probe-<stamp>.json. Prints coverage (events read, events with notes)
// per league and per date, so a sample is never read as the whole (Rule 91). Red only if ESPN could
// not be read at all.
import { writeFileSync, mkdirSync } from 'node:fs'
const CFB = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=300&dates='
const CBB = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?groups=50&limit=400&dates='
const PLAN = {
  cfb: { base: CFB, dates: [
    // 2025 season: conference championships, CFP first round and quarterfinals, bowls, the final
    '20251206', '20251219', '20251220', '20251227', '20251230', '20251231', '20260101', '20260109', '20260119',
    // 2026 season, scheduled: conference championship week and bowl dates
    '20261205', '20261212', '20261219', '20261220',
    // controls: ordinary regular-season Saturdays and a rivalry week
    '20261003', '20261128', '20251115' ] },
  cbb: { base: CBB, dates: [
    // 2025 season: Thanksgiving-week multi-team events, the ACC/SEC Challenge, NCAA tournament, a conference tournament
    '20251124', '20251125', '20251126', '20251127', '20251128', '20251203', '20260310', '20260319', '20260404',
    // 2026 season: the same multi-team events and the challenge
    '20261123', '20261124', '20261125', '20261126', '20261127', '20261201', '20261202',
    // controls: ordinary dates
    '20261114', '20261210' ] },
}
const out = { probedAt: new Date().toISOString(), plan: {}, leagues: {} }
let readable = 0, attempted = 0
for (const [lg, { base, dates }] of Object.entries(PLAN)) {
  out.plan[lg] = dates
  out.leagues[lg] = {}
  for (const d of dates) {
    attempted++
    try {
      const r = await fetch(base + d, { signal: AbortSignal.timeout(25000) })
      if (!r.ok) { out.leagues[lg][d] = { status: r.status }; continue }
      const j = await r.json(); readable++
      const events = Array.isArray(j.events) ? j.events : []
      out.leagues[lg][d] = { status: 200, eventCount: events.length, events: events.map(ev => {
        const c = ev.competitions?.[0] || {}
        return { id: ev.id, name: ev.shortName || ev.name, season: ev.season, status: c.status?.type?.name ?? null,
          notes: c.notes ?? null, competitionType: c.type ?? null, neutralSite: c.neutralSite ?? null, groups: c.groups ?? null,
          tournamentId: ev.tournamentId ?? c.tournamentId ?? null, leagueSlug: ev.league?.slug ?? null }
      }) }
    } catch (e) { out.leagues[lg][d] = { error: String(e && e.message || e) } }
  }
}
mkdirSync('outbox', { recursive: true })
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)
writeFileSync(`outbox/college-notes-probe-${stamp}.json`, JSON.stringify(out, null, 1))
console.log(`COVERAGE: read ${readable} of ${attempted} date requests`)
for (const [lg, dates] of Object.entries(out.leagues)) {
  for (const [d, v] of Object.entries(dates)) {
    if (v.status !== 200) { console.log(`${lg} ${d}: ${v.status ?? v.error}`); continue }
    const withNotes = v.events.filter(e => Array.isArray(e.notes) && e.notes.length)
    const heads = [...new Set(withNotes.map(e => (e.notes[0]?.headline ?? '').trim()))].slice(0, 6)
    console.log(`${lg} ${d}: ${v.eventCount} events, ${withNotes.length} with notes${heads.length ? ' | ' + heads.map(h => JSON.stringify(h)).join(' ; ') : ''}`)
  }
}
if (readable === 0) process.exit(1)
