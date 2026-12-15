#!/usr/bin/env node
// bsd-gio-fields-probe.mjs: which of a GIO's fields does BSD carry for a soccer event, in what shape, and is the venue NAME among them?
//
// Phase 1 of the "GIO Source Resilience and Sport-Independent Game Identity" handoff of 2026-12-15 (outbox/cc-session-2026-12-15-gio-source-resilience-findings.md).
// PROBE ONLY. Nothing here ships. field-laboratory's gio-source-recon probe measured the BSD events LIST (232 rows, 2026-12-13..15): every row carries `venue_id` and no
// venue name, plus weather, attendance, head_to_head, referee and coach ids and the scores. That probe has no BSD token (it lives only here as a secret, and the sandbox cannot
// reach sports.bzzoiro.com), so the detail endpoints a venue name, an injury list and player-level numbers would come from were not read. This reads them, once, for one
// finished event and one not-yet-started event, and prints each answer's key inventory VERBATIM (BSD's own names; mapping them to FIELD's is a later decision).
//
// Controls (a broken control makes the run exit 1): a POSITIVE control, the finished event's detail must answer 200 with a home team; a NEGATIVE control, an event id that
// does not exist must not answer 200. Coverage is printed where the verdict is (Rule 91): calls made of the declared budget, endpoints answered of endpoints asked.
//
//   node scripts/bsd-gio-fields-probe.mjs --self-test
//   BSD_API_TOKEN=... node scripts/bsd-gio-fields-probe.mjs --live [--out outbox/bsd-gio-fields-<stamp>]
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const BASE = 'https://sports.bzzoiro.com'
export const CALL_BUDGET = 24
// Read from the relay's own BSD calls (src/index.js fetchBsdEventsForDay and bsdHeaders), 2026-12-15.
export const headersFor = token => ({ Authorization: `Token ${token}`, 'User-Agent': 'FIELD/1.0', Accept: 'application/json' })
// Detail paths of the events API as BSD's own index lists them (outbox/bsd-newsletter-claims-latest.json, apiIndex.openApiPaths); `{venue}` is the event's venue_id.
export const EVENT_PATHS = ['', 'availability/', 'player-stats/', 'box-score/', 'lineups/', 'stats/', 'pregame/', 'h2h/']

/** Key-path inventory (the lab probe's, copied): arrays fold to `[]`, depth-capped, cut reported. */
export function inventory(value, { maxDepth = 4, cap = 400 } = {}) {
  const seen = new Map()
  let cutByCap = false
  let cutByDepth = false
  const typeOf = v => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
  const add = (p, t) => {
    if (!seen.has(p)) {
      if (seen.size >= cap) { cutByCap = true; return }
      seen.set(p, new Set())
    }
    seen.get(p).add(t)
  }
  const walk = (v, p, depth) => {
    if (v && typeof v === 'object') {
      if (depth >= maxDepth) { cutByDepth = true; return }
      const entries = Array.isArray(v) ? v.map(x => [`${p}[]`, x]) : Object.entries(v).map(([k, x]) => [p ? `${p}.${k}` : k, x])
      for (const [q, x] of entries) { add(q, typeOf(x)); walk(x, q, depth + 1) }
    }
  }
  walk(value, '', 0)
  return { paths: Object.fromEntries([...seen].map(([k, s]) => [k, [...s].sort()])), cutByCap, cutByDepth }
}

/** A budgeted GET: the (N+1)th call throws instead of being made. */
export function makeClient(token, fetchImpl = fetch, budget = CALL_BUDGET) {
  let calls = 0
  const rate = {}
  return {
    get calls() { return calls },
    rate,
    async get(path) {
      if (calls >= budget) throw new Error(`call budget ${budget} spent before ${path}`)
      calls++
      const t0 = Date.now()
      const r = await fetchImpl(`${BASE}${path}`, { headers: headersFor(token), signal: AbortSignal.timeout(20000) })
      const text = await r.text()
      for (const [k, v] of r.headers.entries()) if (/ratelimit|retry-after/i.test(k)) rate[k] = v
      let body = null
      try { body = JSON.parse(text) } catch { body = null }
      return { path, status: r.status, bytes: text.length, ms: Date.now() - t0, body }
    },
  }
}

/** Which events to read: the first finished event with xG (the richest case) else the first finished; the first not-yet-started. */
export function pickEvents(events) {
  const fin = events.filter(e => e.status === 'finished')
  const finished = fin.find(e => e.has_xg === true && e.venue_id != null) ?? fin.find(e => e.venue_id != null) ?? null
  const open = events.find(e => e.status === 'notstarted' && e.venue_id != null) ?? null
  return { finished, open }
}

export async function readEvent(client, ev) {
  const out = {}
  for (const sub of EVENT_PATHS) {
    const r = await client.get(`/api/v2/events/${ev.id}/${sub}`)
    out[sub || 'detail'] = summarize(r)
  }
  const v = await client.get(`/api/v2/venues/${ev.venue_id}/`)
  out.venue = summarize(v)
  return out
}

export function summarize(r) {
  const inv = r.body && typeof r.body === 'object' ? inventory(r.body) : null
  return {
    path: r.path, status: r.status, bytes: r.bytes, ms: r.ms,
    topKeys: r.body && typeof r.body === 'object' && !Array.isArray(r.body) ? Object.keys(r.body) : Array.isArray(r.body) ? `array(${r.body.length})` : null,
    pathCount: inv ? Object.keys(inv.paths).length : null, cutByDepth: inv?.cutByDepth ?? null, cutByCap: inv?.cutByCap ?? null,
    paths: inv?.paths ?? null,
    // The two scalars the GIO needs, when the answer carries them: a venue name and a city.
    venueName: r.body?.name ?? r.body?.venue?.name ?? null, venueCity: r.body?.city ?? r.body?.venue?.city ?? null,
  }
}

export function selfTest() {
  const results = []
  const row = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail })
  const inv = inventory({ a: { b: 1, c: [{ d: 'x' }, { d: 2 }] }, e: null })
  row('B1 inventory folds arrays, merges element types, keeps null', inv.paths['a.c[].d'].join() === 'number,string' && inv.paths.e.join() === 'null', JSON.stringify(inv.paths))
  row('B2 a depth cut is reported', inventory({ a: { b: { c: { d: { e: 1 } } } } }, { maxDepth: 3 }).cutByDepth === true)
  row('B3 a cap cut is reported', inventory({ a: 1, b: 2, c: 3 }, { cap: 2 }).cutByCap === true)
  const evs = [
    { id: 1, status: 'notstarted', venue_id: 9 }, { id: 2, status: 'finished', venue_id: 4, has_xg: false }, { id: 3, status: 'finished', venue_id: 5, has_xg: true },
    { id: 4, status: 'finished', venue_id: null, has_xg: true }, { id: 5, status: 'notstarted', venue_id: 7 },
  ]
  const p = pickEvents(evs)
  row('B4 pickEvents prefers a finished event with xG and a venue, and the first open one with a venue', p.finished.id === 3 && p.open.id === 1, JSON.stringify(p))
  row('B5 pickEvents falls back to a finished event with a venue when none has xG', pickEvents(evs.filter(e => e.id !== 3)).finished.id === 2)
  row('B6 pickEvents answers null, not a guess, when nothing fits', pickEvents([{ id: 1, status: 'live', venue_id: 1 }]).finished === null)
  row('B11 an open event with no venue is skipped, not read', pickEvents([{ id: 0, status: 'notstarted', venue_id: null }, ...evs]).open.id === 1)
  const s = summarize({ path: '/x', status: 200, bytes: 10, ms: 1, body: { name: 'Anfield', city: 'Liverpool' } })
  row('B7 summarize reads a venue name and city', s.venueName === 'Anfield' && s.venueCity === 'Liverpool', JSON.stringify(s))
  row('B8 summarize reports null, not a zero or empty string, when the answer has no name', summarize({ path: '/x', status: 200, bytes: 2, ms: 1, body: {} }).venueName === null)
  return results
}

export async function selfTestAsync() {
  const rs = selfTest()
  const row = (name, ok, detail = '') => rs.push({ name, ok: Boolean(ok), detail })
  const fake = async () => ({ status: 200, text: async () => '{}', headers: new Map([['x-ratelimit-remaining', '9']]) })
  const c = makeClient('t', fake, 2)
  await c.get('/a'); await c.get('/b')
  let threw = false
  try { await c.get('/c') } catch { threw = true }
  row('B9 the call after the budget throws and is not made', threw && c.calls === 2, `calls ${c.calls}`)
  row('B10 rate-limit headers are captured', c.rate['x-ratelimit-remaining'] === '9', JSON.stringify(c.rate))
  return rs
}

export async function live(token, outBase) {
  const client = makeClient(token)
  const failures = []
  const day = d => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10)
  const events = []
  for (const d of [day(-1), day(0)]) {
    const r = await client.get(`/api/v2/events/?date_from=${d}&date_to=${d}&limit=50`)
    if (Array.isArray(r.body?.results)) events.push(...r.body.results)
  }
  const { finished, open } = pickEvents(events)
  const out = { ranAt: new Date().toISOString(), listEvents: events.length, finished: finished ? { id: finished.id, league_id: finished.league_id, venue_id: finished.venue_id, has_xg: finished.has_xg } : null,
    open: open ? { id: open.id, league_id: open.league_id, venue_id: open.venue_id } : null, finishedEvent: null, openEvent: null }
  if (finished) out.finishedEvent = await readEvent(client, finished)
  if (open) out.openEvent = await readEvent(client, open)
  const neg = await client.get('/api/v2/events/999999999/')
  out.negativeControlStatus = neg.status
  if (neg.status === 200) failures.push('negative control: a nonexistent event id answered 200')
  const pos = out.finishedEvent?.detail
  if (!pos || pos.status !== 200 || !(pos.topKeys || []).includes('home_team')) failures.push(`positive control: the finished event's detail did not answer 200 with a home team (status ${pos?.status ?? 'none'})`)
  if (!finished) failures.push('no finished event with a venue in yesterday and today, so nothing was read')
  const asked = [out.finishedEvent, out.openEvent].filter(Boolean).flatMap(e => Object.values(e))
  out.coverage = `calls made ${client.calls} of the declared budget ${CALL_BUDGET}; endpoints answered 200 ${asked.filter(a => a.status === 200).length} of ${asked.length} asked (${events.length} events listed)`
  out.rateHeaders = client.rate
  out.failures = failures
  return out
}

export function report(o) {
  const L = []
  const p = s => L.push(s)
  p(`bsd-gio-fields ${o.ranAt}`)
  p(o.coverage)
  p(`finished: ${JSON.stringify(o.finished)}  open: ${JSON.stringify(o.open)}  negative control HTTP ${o.negativeControlStatus}`)
  p(`rate headers: ${JSON.stringify(o.rateHeaders)}`)
  for (const [label, ev] of [['FINISHED', o.finishedEvent], ['OPEN', o.openEvent]]) {
    if (!ev) { p(`${label}: none`); continue }
    p('')
    p(`${label}`)
    for (const [k, r] of Object.entries(ev)) {
      p(`  ${k.padEnd(14)} HTTP ${r.status} ${r.bytes}B paths ${r.pathCount}${r.cutByDepth ? ' (depth-cut)' : ''}  top: ${Array.isArray(r.topKeys) ? r.topKeys.join(',') : r.topKeys}${r.venueName ? `  venue name: ${r.venueName} / ${r.venueCity}` : ''}`)
    }
  }
  p('')
  p(o.failures.length ? `FAIL: ${o.failures.join(' ; ')}` : 'controls held')
  return L.join('\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) {
    const rs = await selfTestAsync()
    for (const r of rs) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `  ${r.detail}`}`)
    const bad = rs.filter(r => !r.ok).length
    console.log(`${rs.length - bad} of ${rs.length} self-test rows passed`)
    process.exit(bad ? 1 : 0)
  }
  if (args.includes('--live')) {
    const token = process.env.BSD_API_TOKEN
    if (!token) { console.error('BSD_API_TOKEN is not set'); process.exit(2) }
    const j = args.indexOf('--out'); const outBase = j >= 0 ? args[j + 1] : null
    const o = await live(token, outBase)
    const text = report(o)
    console.log(text)
    if (outBase) { writeFileSync(`${outBase}.json`, JSON.stringify(o, null, 1)); writeFileSync(`${outBase}.txt`, text + '\n') }
    process.exit(o.failures.length ? 1 : 0)
  }
  console.error('usage: --self-test | --live [--out BASE]')
  process.exit(2)
}
