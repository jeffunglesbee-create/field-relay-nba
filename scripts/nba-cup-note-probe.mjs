// Probe (CC-CMD-2026-12-01-game-note-from-espn-competition-notes, Rule 68 PRE-BUILD): what does ESPN's public NBA scoreboard say, per event, that marks an NBA Cup game?
// Prints per event: id, name, event-level season (type, slug), and competitions[0].notes / type / series, for known NBA Cup dates of 2025 and 2026 and one ordinary date as a control.
// Writes outbox/nba-cup-note-probe-<stamp>.json; the run goes red only if ESPN could not be read at all.
import { writeFileSync, mkdirSync } from 'node:fs'
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates='
const DATES = ['20251031', '20251107', '20251114', '20251121', '20251128', '20251209', '20251210', '20251213', '20251216', '20251110', '20261030', '20261106', '20261113', '20261120', '20261127', '20261130']
const out = { probedAt: new Date().toISOString(), dates: {} }
let readable = 0
for (const d of DATES) {
  try {
    const r = await fetch(BASE + d, { signal: AbortSignal.timeout(20000) })
    if (!r.ok) { out.dates[d] = { status: r.status }; continue }
    const j = await r.json(); readable++
    out.dates[d] = { status: 200, events: (j.events || []).map(ev => {
      const c = ev.competitions?.[0] || {}
      return { id: ev.id, name: ev.shortName || ev.name, season: ev.season, notes: c.notes ?? null, competitionType: c.type ?? null, series: c.series ?? null, groupId: c.groups ?? null, leagueSlug: ev.league?.slug ?? null }
    }) }
  } catch (e) { out.dates[d] = { error: String(e && e.message || e) } }
}
mkdirSync('outbox', { recursive: true })
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)
writeFileSync(`outbox/nba-cup-note-probe-${stamp}.json`, JSON.stringify(out, null, 1))
const withNotes = Object.entries(out.dates).flatMap(([d, v]) => (v.events || []).filter(e => e.notes && e.notes.length).map(e => `${d} ${e.name}: ${JSON.stringify(e.notes)}`))
console.log(`read ${readable} of ${DATES.length} dates; ${withNotes.length} events carry notes`)
for (const l of withNotes.slice(0, 40)) console.log(l)
if (readable === 0) process.exit(1)
