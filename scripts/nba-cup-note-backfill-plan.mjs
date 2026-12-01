// Backfill PLAN for the NBA rows already in the archive (CC-CMD-2026-12-01-game-note-from-espn-competition-notes, Task 4). Read-only: it reads ESPN's public NBA scoreboard for every date
// the archive holds NBA rows for (2026-10-03 .. 2026-12-01, read from ARCHIVE_DB on 2026-12-01), computes each event's note with the REAL competitionNote, and writes
// outbox/nba-cup-note-backfill-plan-<stamp>.json: { events: [{date, id, headline}], dates: {date: {status, events, withNote}} }. It applies nothing.
import { writeFileSync, mkdirSync } from 'node:fs'
import { competitionNote } from '../src/competition-note.js'
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates='
const dates = []
for (let d = new Date('2026-10-03T00:00:00Z'); d <= new Date('2026-12-01T00:00:00Z'); d = new Date(d.getTime() + 86400000)) dates.push(d.toISOString().slice(0, 10))
const out = { probedAt: new Date().toISOString(), events: [], dates: {} }
let readable = 0
for (const date of dates) {
  try {
    const r = await fetch(BASE + date.replaceAll('-', ''), { signal: AbortSignal.timeout(20000) })
    if (!r.ok) { out.dates[date] = { status: r.status }; continue }
    const j = await r.json(); readable++
    const evs = j.events || []
    let withNote = 0
    for (const ev of evs) {
      const headline = competitionNote('NBA', ev.competitions?.[0])
      if (headline) { withNote++; out.events.push({ date, id: String(ev.id), headline }) }
    }
    out.dates[date] = { status: 200, events: evs.length, withNote }
  } catch (e) { out.dates[date] = { error: String(e && e.message || e) } }
}
mkdirSync('outbox', { recursive: true })
writeFileSync(`outbox/nba-cup-note-backfill-plan-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)}.json`, JSON.stringify(out, null, 1))
const byHeadline = {}; for (const e of out.events) byHeadline[e.headline] = (byHeadline[e.headline] || 0) + 1
console.log(`read ${readable} of ${dates.length} dates; ${out.events.length} events carry a note`, JSON.stringify(byHeadline))
if (readable < dates.length) process.exit(1)
