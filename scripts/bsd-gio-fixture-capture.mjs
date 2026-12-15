#!/usr/bin/env node
// bsd-gio-fixture-capture.mjs: capture REAL BSD event-detail and venue bodies for soccer games whose archive row carries a stored `bsd_event_id`, so the GIO's BSD adapter
// (src/gio-bsd.js) is written and tested against values and not against a key inventory. Phase 3 of the GIO source resilience handoff of 2026-12-15
// (outbox/cc-session-2026-12-15-gio-source-resilience-findings.md, 3.2 and 3.4).
//
// The Phase 1 probe (relay run 49608463993) read the key PATHS of one finished and one not-started event and no values beyond a venue name for each. A path inventory cannot say whether
// `home_team` is a string or an object on every event, whether `event_date` is an ISO instant, or whether a venue name is the stadium's own or a sponsor's; these bodies can. The games are
// the archive rows committed in outbox/fixture-archive-soccer-rows-2026-12-13-15.json (read from D1 2026-12-15), so each BSD event is asked for BY THE ID THE ARCHIVE STORED, which is
// exactly how the route will ask. One not-started event is added from BSD's own list so the shape before kickoff is on file too.
//
// Coverage is printed where the verdict is (Rule 91): calls made of the declared budget, games read of games asked, controls. A broken control exits 1:
//   POSITIVE  each stored id's detail answers 200 and its own `id` is that id (the id asked for is the event answered);
//   NEGATIVE  an event id that does not exist must not answer 200.
//
//   node scripts/bsd-gio-fixture-capture.mjs --self-test
//   BSD_API_TOKEN=... node scripts/bsd-gio-fixture-capture.mjs --live --out outbox/fixture-bsd-gio-<stamp>   (writes <stamp>.json and <stamp>.txt)
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { BASE, makeClient, pickEvents } from './bsd-gio-fields-probe.mjs'

export const CALL_BUDGET = 24
export const ARCHIVE_FIXTURE = 'outbox/fixture-archive-soccer-rows-2026-12-13-15.json'
// One row per league that the fixture holds, the sponsor-named and the accented venues among them, a cup and a Tuesday-night fixture. Chosen from the rows committed in the fixture.
export const PICK_ROW_IDS = [
  'EPL_2026-12-13_e401878746', 'EPL_2026-12-14_e401879205', 'La Liga_2026-12-13_e401882769', 'La Liga_2026-12-13_e401882776',
  'Serie A_2026-12-13_e401874766', 'Bundesliga_2026-12-13_e401884707', 'Ligue 1_2026-12-13_e401876372', 'EFL Cup_2026-12-15_e401932185',
]

export function pickRows(fixture, ids = PICK_ROW_IDS) {
  const byId = new Map((fixture?.rows ?? []).map(r => [r.id, r]))
  const missing = ids.filter(id => !byId.has(id))
  if (missing.length) throw new Error(`archive fixture has no row ${missing.join(', ')}`)
  return ids.map(id => byId.get(id))
}

const day = d => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10)

/** Read the bodies. `client` is a budgeted client (makeClient); `rows` the archive rows. Returns the capture and the failures. */
export async function capture(client, rows) {
  const failures = []
  const games = []
  for (const row of rows) {
    const detail = await client.get(`/api/v2/events/${row.bsd_event_id}/`)
    const venueId = detail.body?.venue_id ?? null
    const venue = venueId == null ? null : await client.get(`/api/v2/venues/${venueId}/`)
    if (detail.status !== 200) failures.push(`positive control: ${row.id} stored id ${row.bsd_event_id} answered HTTP ${detail.status}`)
    else if (String(detail.body?.id) !== String(row.bsd_event_id)) failures.push(`positive control: ${row.id} asked for ${row.bsd_event_id} and was answered by event ${detail.body?.id}`)
    games.push({ archiveRowId: row.id, bsdEventId: String(row.bsd_event_id), detail: { status: detail.status, body: detail.body }, venue: venue ? { status: venue.status, body: venue.body } : null })
  }
  // One not-started event from BSD's own list (today and tomorrow, UTC days), asked for the same way.
  const events = []
  for (const d of [day(0), day(1)]) {
    const r = await client.get(`/api/v2/events/?date_from=${d}&date_to=${d}&limit=50`)
    if (Array.isArray(r.body?.results)) events.push(...r.body.results)
  }
  const { open } = pickEvents(events)
  let openEvent = null
  if (open) {
    const detail = await client.get(`/api/v2/events/${open.id}/`)
    const venue = detail.body?.venue_id == null ? null : await client.get(`/api/v2/venues/${detail.body.venue_id}/`)
    if (detail.status !== 200) failures.push(`positive control: the not-started event ${open.id} answered HTTP ${detail.status}`)
    openEvent = { bsdEventId: String(open.id), listRow: open, detail: { status: detail.status, body: detail.body }, venue: venue ? { status: venue.status, body: venue.body } : null }
  }
  const neg = await client.get('/api/v2/events/999999999/')
  if (neg.status === 200) failures.push('negative control: a nonexistent event id answered 200')
  const answered = games.filter(g => g.detail.status === 200).length
  const venues = games.filter(g => g.venue?.status === 200).length
  const coverage = `calls made ${client.calls} of the declared budget ${CALL_BUDGET}; stored-id details answered 200 ${answered} of ${rows.length} asked; venues answered 200 ${venues} of ${games.filter(g => g.venue).length} asked; `
    + `${events.length} events listed, ${openEvent ? '1 not-started event read' : 'NO not-started event with a venue found, so that state is not on file'}`
  return { capturedAt: new Date().toISOString(), source: BASE, archiveFixture: ARCHIVE_FIXTURE, coverage, negativeControlStatus: neg.status, games, openEvent, rateHeaders: client.rate, failures }
}

/** The exit code of a live run: any failed control is 1. */
export const exitCodeFor = o => (o.failures.length ? 1 : 0)

export function report(o) {
  const L = [`bsd-gio-fixture ${o.capturedAt}`, o.coverage, `negative control HTTP ${o.negativeControlStatus}; rate headers ${JSON.stringify(o.rateHeaders)}`, '']
  for (const g of o.games) {
    const b = g.detail.body
    L.push(`${g.archiveRowId}  bsd ${g.bsdEventId}  detail HTTP ${g.detail.status}  ${typeof b?.home_team === 'string' ? b.home_team : JSON.stringify(b?.home_team)} v ${typeof b?.away_team === 'string' ? b.away_team : JSON.stringify(b?.away_team)}  ${b?.event_date}  venue_id ${b?.venue_id}  venue HTTP ${g.venue?.status ?? 'none'}  ${g.venue?.body?.name ?? ''} / ${g.venue?.body?.city ?? ''}`)
  }
  if (o.openEvent) L.push(`not started  bsd ${o.openEvent.bsdEventId}  detail HTTP ${o.openEvent.detail.status}  ${o.openEvent.detail.body?.event_date}  venue ${o.openEvent.venue?.body?.name ?? ''} / ${o.openEvent.venue?.body?.city ?? ''}`)
  L.push('', o.failures.length ? `FAIL: ${o.failures.join(' ; ')}` : 'controls held')
  return L.join('\n')
}

export async function selfTest() {
  const results = []
  const row = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail })
  const rows = [{ id: 'A', bsd_event_id: '10' }, { id: 'B', bsd_event_id: '20' }]
  const ev = (id, extra = {}) => ({ id: Number(id), home_team: 'H', away_team: 'A', event_date: '2026-12-13T14:00:00Z', venue_id: 7, ...extra })
  const make = (answer) => {
    const client = makeClient('t', async (url) => {
      const path = String(url).replace(BASE, '')
      const a = answer(path)
      return { status: a.status, text: async () => JSON.stringify(a.body ?? {}), headers: new Map() }
    }, CALL_BUDGET)
    return client
  }
  const good = path => {
    const m = path.match(/^\/api\/v2\/events\/(\d+)\/$/)
    if (m) return m[1] === '999999999' ? { status: 404, body: { detail: 'Not found' } } : { status: 200, body: ev(m[1]) }
    if (/^\/api\/v2\/venues\/\d+\/$/.test(path)) return { status: 200, body: { id: 7, name: 'Stadium', city: 'Town' } }
    if (path.startsWith('/api/v2/events/?')) return { status: 200, body: { results: [{ id: 99, status: 'notstarted', venue_id: 7 }] } }
    return { status: 500, body: {} }
  }
  const okRun = await capture(make(good), rows)
  row('C1 a clean run holds both controls and reads each stored id and its venue', okRun.failures.length === 0 && okRun.games.length === 2 && okRun.games.every(g => g.venue?.status === 200), JSON.stringify(okRun.failures))
  row('C2 the coverage line says calls, games asked and the not-started event', /calls made \d+ of the declared budget 24; stored-id details answered 200 2 of 2 asked; venues answered 200 2 of 2 asked; .*1 not-started event read/.test(okRun.coverage), okRun.coverage)
  const wrongId = await capture(make(p => (p === '/api/v2/events/10/' ? { status: 200, body: ev(11) } : good(p))), rows)
  row('C3 the positive control fails when the event answered is not the id asked', wrongId.failures.some(f => /asked for 10 and was answered by event 11/.test(f)), JSON.stringify(wrongId.failures))
  const notFound = await capture(make(p => (p === '/api/v2/events/20/' ? { status: 404, body: {} } : good(p))), rows)
  row('C4 the positive control fails when a stored id does not answer 200', notFound.failures.some(f => /stored id 20 answered HTTP 404/.test(f)), JSON.stringify(notFound.failures))
  const neg = await capture(make(p => (p === '/api/v2/events/999999999/' ? { status: 200, body: ev(999999999) } : good(p))), rows)
  row('C5 the negative control fails when a nonexistent id answers 200', neg.failures.some(f => /negative control/.test(f)), JSON.stringify(neg.failures))
  const noVenue = await capture(make(p => (/^\/api\/v2\/events\/10\/$/.test(p) ? { status: 200, body: ev(10, { venue_id: null }) } : good(p))), rows)
  row('C6 an event with no venue_id makes no venue call and records venue null', noVenue.games[0].venue === null && noVenue.games[1].venue !== null, JSON.stringify(noVenue.games[0]))
  const noOpen = await capture(make(p => (p.startsWith('/api/v2/events/?') ? { status: 200, body: { results: [] } } : good(p))), rows)
  row('C7 no not-started event is said in the coverage line, not hidden', noOpen.openEvent === null && /NO not-started event/.test(noOpen.coverage), noOpen.coverage)
  const openDown = await capture(make(p => (p === '/api/v2/events/99/' ? { status: 500, body: {} } : good(p))), rows)
  row('C11 the positive control fails when the not-started event does not answer 200', openDown.failures.some(f => /not-started event 99 answered HTTP 500/.test(f)), JSON.stringify(openDown.failures))
  row('C12 a run with a failed control exits 1 and a clean one exits 0', exitCodeFor(neg) === 1 && exitCodeFor(okRun) === 0)
  let threw = false
  try { pickRows({ rows: [{ id: 'X' }] }, ['X', 'Y']) } catch (e) { threw = /no row Y/.test(e.message) }
  row('C8 a row id the fixture does not hold stops the run instead of reading fewer games', threw)
  let spent = false
  try { await capture(makeClient('t', async () => ({ status: 200, text: async () => '{}', headers: new Map() }), 3), rows) } catch (e) { spent = /call budget 3 spent/.test(e.message) }
  row('C9 the call after the budget throws and is not made', spent)
  const real = JSON.parse(readFileSync(ARCHIVE_FIXTURE, 'utf8'))
  const picked = pickRows(real)
  row('C10 the committed archive fixture holds every picked row, each with a stored bsd id, an espn id and a start time',
    picked.length === PICK_ROW_IDS.length && picked.every(r => /^\d+$/.test(r.bsd_event_id) && /^\d+$/.test(r.espn_event_id) && r.start_time), `${picked.length} picked`)
  return results
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) {
    const rs = await selfTest()
    for (const r of rs) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `  ${r.detail}`}`)
    const bad = rs.filter(r => !r.ok).length
    console.log(`${rs.length - bad} of ${rs.length} self-test rows passed`)
    process.exit(bad ? 1 : 0)
  }
  if (args.includes('--live')) {
    const token = process.env.BSD_API_TOKEN
    if (!token) { console.error('BSD_API_TOKEN is not set'); process.exit(2) }
    const j = args.indexOf('--out'); const outBase = j >= 0 ? args[j + 1] : null
    const rows = pickRows(JSON.parse(readFileSync(ARCHIVE_FIXTURE, 'utf8')))
    const o = await capture(makeClient(token, fetch, CALL_BUDGET), rows)
    const text = report(o)
    console.log(text)
    if (outBase) { writeFileSync(`${outBase}.json`, JSON.stringify(o, null, 1)); writeFileSync(`${outBase}.txt`, text + '\n') }
    process.exit(exitCodeFor(o))
  }
  console.error('usage: --self-test | --live [--out BASE]')
  process.exit(2)
}
