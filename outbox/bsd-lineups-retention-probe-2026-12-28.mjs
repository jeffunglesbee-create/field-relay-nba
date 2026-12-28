// bsd-lineups-retention-probe-2026-12-28.mjs: how far back does BSD still serve a confirmed lineup for a finished match?
//
//   node outbox/bsd-lineups-retention-probe-2026-12-28.mjs
//
// docs/CC-CMD-2026-12-27-bsd-lineups-capture.md said this was NOT KNOWN ("the oldest sampled is 2026-08-21, four months"). This asks BSD, through the deployed
// relay (GET /bsd/events/<id>/lineups, the same call the writer would make), about the OLDEST finalized archive match of each of the 14 labels that carry a BSD id, and
// about the match at the middle of each label's age range. The age of a match is the archive's `date`, today is the date this runs.
//
// COVERAGE (Rule 91): 2 matches per label x 14 labels = at most 28 BSD calls, 150 ms apart (BSD's documented ceiling is 7,500 a day). It says what BSD served for
// THOSE matches on the day it ran. It does not say what BSD will serve next month, and it does not read the other matches of a label.
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const LABELS = ['EPL', 'MLS', 'Bundesliga', 'La Liga', 'Serie A', 'Ligue 1', 'EFL Championship', 'EFL Cup', 'UEFA Champions League', 'UEFA Champions League Qualifying',
  'UEFA Europa League', 'UEFA Europa League Qualifying', 'UEFA Europa Conference League', 'UEFA Europa Conference League Qualifying']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const today = new Date().toISOString().slice(0, 10)
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)
const rows = []
let calls = 0, served = 0, notServed = 0, labelsRead = 0
console.log(`run date ${today}`)
console.log('label'.padEnd(36), 'which'.padEnd(7), 'match date', 'age(d)', 'status/state/fill, players, bsd updated_at')
for (const label of LABELS) {
  const a = await fetch(`${R}/archive/sport/${encodeURIComponent(label)}`)
  if (!a.ok) { console.log(`${label}: archive read answered ${a.status}`); continue }
  const finals = (await a.json()).games.filter((g) => g.finalized_at && g.bsd_event_id).sort((x, y) => String(x.date).localeCompare(String(y.date)))
  if (!finals.length) { console.log(`${label}: no finalized row with a BSD id`); continue }
  labelsRead++
  const picks = finals.length > 1 ? [['oldest', finals[0]], ['middle', finals[Math.floor(finals.length / 2)]]] : [['oldest', finals[0]]]
  for (const [which, g] of picks) {
    const r = await fetch(`${R}/bsd/events/${g.bsd_event_id}/lineups`); calls++
    const text = await r.text(); let b = null; try { b = JSON.parse(text) } catch { /* not JSON */ }
    const state = r.headers.get('x-lineup-state'), fill = r.headers.get('x-lineup-fill')
    const starters = b?.lineups ? ['home', 'away'].reduce((n, s) => n + (b.lineups[s]?.players?.length ?? 0), 0) : 0
    const isServed = r.status === 200 && b?.lineup_status === 'confirmed' && starters === 22
    if (isServed) served++; else notServed++
    rows.push({ label, which, date: String(g.date).slice(0, 10), isServed })
    console.log(label.padEnd(36), which.padEnd(7), String(g.date).slice(0, 10), String(days(String(g.date).slice(0, 10), today)).padStart(6),
      `${r.status} ${b?.lineup_status ?? '-'} / ${state ?? '-'} / ${fill ?? '-'}, starters ${starters}, ${String(b?.updated_at ?? '-').slice(0, 10)}${isServed ? '' : '  <- NOT SERVED AS CONFIRMED WITH 22 STARTERS: ' + text.slice(0, 120)}`)
    await sleep(150)
  }
}
const oldestServed = rows.filter((r) => r.isServed).sort((x, y) => x.date.localeCompare(y.date))[0]
const oldestAsked = rows.slice().sort((x, y) => x.date.localeCompare(y.date))[0]
console.log(`\nOLDEST SERVED: ${oldestServed ? `${oldestServed.label} ${oldestServed.date} (${days(oldestServed.date, today)} days before ${today})` : 'none'}; OLDEST ASKED: ${oldestAsked ? `${oldestAsked.label} ${oldestAsked.date} (${days(oldestAsked.date, today)} days), served=${oldestAsked.isServed}` : 'none'}`)
console.log(`COVERAGE: ${calls} BSD calls over ${labelsRead} of ${LABELS.length} labels (oldest and middle finalized match of each); served as confirmed with 22 starters ${served}, not ${notServed}. Every other match was NOT asked.`)
console.log(`RESULT: ${notServed === 0 ? 'PASS (every asked match, down to the oldest of its label, is still served)' : 'FINDING (' + notServed + ' asked match(es) not served as confirmed with 22 starters; named above)'}`)
