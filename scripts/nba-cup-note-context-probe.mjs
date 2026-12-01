// Done-condition probe (CC-CMD-2026-12-01-game-note-from-espn-competition-notes): the DEPLOYED /context/date serves the NBA Cup note. /context/date/<date> is read-only (four SELECTs, read to the end
// 2026-12-01), so this is a plain GET. Asserts, for a Group Play date and a non-Cup date: every Cup-date NBA row carries a note starting "NBA Cup", and the control date's NBA rows carry none.
import { writeFileSync, mkdirSync } from 'node:fs'
const BASE = 'https://field-relay-nba.jeffunglesbee.workers.dev/context/date/'
const read = async d => {
  const r = await fetch(BASE + d, { signal: AbortSignal.timeout(30000) })
  const j = await r.json()
  // an answer without the rows is a failed read, not an empty slate (an absent list must not read as "no games")
  if (!Array.isArray(j.games?.regular)) throw new Error(`/context/date/${d}: games.regular is not an array (status ${r.status})`)
  return { status: r.status, nba: j.games.regular.filter(g => g.sport === 'NBA').map(g => ({ id: g.id, home: g.home, away: g.away, note: g.note ?? null })) }
}
const cup = await read('2026-11-27'), control = await read('2026-11-30')
const out = { probedAt: new Date().toISOString(), cupDate: { date: '2026-11-27', ...cup }, controlDate: { date: '2026-11-30', ...control } }
const cupOk = cup.nba.length > 0 && cup.nba.every(g => /^NBA Cup/.test(g.note || ''))
const controlOk = control.nba.length > 0 && control.nba.every(g => g.note === null)
out.assertions = { cupDateEveryNbaRowHasACupNote: cupOk, controlDateNbaRowsHaveNoNote: controlOk, cupRows: cup.nba.length, controlRows: control.nba.length }
mkdirSync('outbox', { recursive: true })
writeFileSync(`outbox/nba-cup-note-context-probe-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)}.json`, JSON.stringify(out, null, 1))
console.log(JSON.stringify(out.assertions))
if (!(cupOk && controlOk)) process.exit(1)
