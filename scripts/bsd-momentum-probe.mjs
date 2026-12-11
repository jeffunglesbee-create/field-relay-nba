#!/usr/bin/env node
// Does BSD's own `/api/v2/events/<id>/momentum/` answer? (2026-12-11, the open question in
// outbox/cc-session-2026-12-05-bsd-conference-league-id.md, "Runtime tail".)
//
// THE QUESTION. On 2026-12-10 the club-league endgame capture wrote bsd/conference/<id>/stats.json and
// incidents.json for 18 of 18 matches and momentum.json for none; the same absence reads in the first keys of
// bsd/ucl/ and bsd/wc26/. The capture asks BSD for `/momentum/` once per tick and writes only on a success status
// (`captureWithRetry`, src/index.js). A comment in the relay's own `/bsd/events/:id/momentum` route says "BSD does
// not have a standalone /momentum/ endpoint — data is in /stats/". That comment is a premise, not a measurement, and
// the capture is built as if it were false. This calls the endpoint and reads what it says.
//
// DIRECT, NOT THROUGH THE RELAY. The relay's momentum route reads /stats/, so going through it would measure a
// different source. The token is a runner secret here (bsd-form-probe.yml does the same); it is sent as a header and
// never printed or written.
//
// WHAT IT READS PER EVENT (a denominator is printed, Rule 91):
//   1. GET <BSD>/api/v2/events/<id>/momentum/        status, shape, and the body's first characters when it is not a success
//   2. GET <BSD>/api/v2/events/<id>/stats/           whether the `momentum` series the relay serves is there, and how long
//   3. the relay's R2 listing and stats.json         whether momentum.json exists, and whether the CAPTURED stats.json already
//                                                    carries the series (if it does, nothing is being lost by momentum.json's absence)
// Plus the live feed: how many events BSD calls live right now, and `/momentum/` for up to three of them. A live-window
// answer can differ from a finished one (that was the open theory for average-positions until 2026-08-13), so if
// nothing is live when this runs, LIVE is reported as not measured and not as a pass.
//
// Read-only: GETs only. Usage: node scripts/bsd-momentum-probe.mjs | --self-test
import { writeFileSync, mkdirSync } from 'node:fs'

export const BASE = 'https://sports.bzzoiro.com'
export const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev'
// [slug under bsd/ in R2, BSD event id]: finished events from four captures of different ages. Ids are the ones read from
// the relay's R2 listings on 2026-12-10 (bsd/conference/, bsd/ucl/, bsd/wc26/) and 2026-12-11 (bsd/europa/).
export const EVENTS = [
  ['conference', '601410'], ['conference', '601392'], ['conference', '601388'],
  ['ucl', '601023'], ['ucl', '601024'], ['ucl', '601025'],
  ['wc26', '8341'], ['wc26', '8345'],
  ['europa', '223287'],
]

const head = (s, n = 160) => String(s ?? '').replace(/\s+/g, ' ').slice(0, n)

/** Pure. What a /momentum/ answer is: a class, and the number of points when it is a series. */
export const classify = (status, text) => {
  if (status === 404) return { cls: 'not-found', points: null }
  if (status === 401 || status === 403) return { cls: 'auth', points: null }
  if (status === 429) return { cls: 'rate-limited', points: null }
  if (status !== 200) return { cls: `http-${status}`, points: null }
  let j
  try { j = JSON.parse(text) } catch { return { cls: 'ok-unparsable', points: null } }
  const lens = Array.isArray(j) ? [j.length]
    : j && typeof j === 'object' ? Object.values(j).filter(Array.isArray).map(a => a.length) : []
  const points = lens.length ? Math.max(...lens) : 0
  return { cls: points > 0 ? 'ok-series' : 'ok-empty', points }
}

const get = async (url, headers = {}) => {
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'FIELD/1.0', ...headers }, signal: AbortSignal.timeout(30000) })
    return { status: r.status, text: await r.text() }
  } catch (e) { return { status: 0, text: String(e && e.message || e) } }
}

const main = async () => {
  const token = process.env.BSD_API_TOKEN
  if (!token) { console.error('FAIL: BSD_API_TOKEN absent. Every answer would be UNKNOWN, not "no endpoint".'); process.exit(1) }
  const auth = { Authorization: `Token ${token}` }
  const out = { generated_at: new Date().toISOString(), relay: RELAY, base: BASE, events: [], live: null }

  for (const [slug, id] of EVENTS) {
    const m = await get(`${BASE}/api/v2/events/${id}/momentum/`, auth)
    const s = await get(`${BASE}/api/v2/events/${id}/stats/`, auth)
    let stats = null
    try { stats = JSON.parse(s.text) } catch { /* reported as null */ }
    const list = await get(`${RELAY}/bsd/r2/list?prefix=${encodeURIComponent(`bsd/${slug}/${id}/`)}`)
    let keys = null
    try { keys = JSON.parse(list.text).keys.map(k => k.key.split('/').pop()) } catch { /* null */ }
    let storedMomentum = null
    if (keys && keys.includes('stats.json')) {
      const r = await get(`${RELAY}/bsd/r2/read?key=${encodeURIComponent(`bsd/${slug}/${id}/stats.json`)}`)
      try { const j = JSON.parse(r.text); storedMomentum = Array.isArray(j.momentum) ? j.momentum.length : (j.momentum == null ? 0 : -1) } catch { storedMomentum = null }
    }
    out.events.push({
      slug, id,
      momentum_endpoint: { status: m.status, ...classify(m.status, m.text), bytes: m.text.length, body_head: m.status === 200 ? null : head(m.text) },
      stats_endpoint: { status: s.status, momentum_points: stats && Array.isArray(stats.momentum) ? stats.momentum.length : null, top_level_keys: stats && typeof stats === 'object' ? Object.keys(stats).length : null },
      r2: { keys, momentum_json_present: keys ? keys.includes('momentum.json') : null, stored_stats_momentum_points: storedMomentum },
    })
  }

  const live = await get(`${BASE}/api/v2/events/live/`, auth)
  let liveEvents = []
  try { const j = JSON.parse(live.text); liveEvents = Array.isArray(j) ? j : (j.events || j.results || []) } catch { /* stays empty */ }
  out.live = { status: live.status, count: liveEvents.length, probed: [] }
  for (const e of liveEvents.slice(0, 3)) {
    const id = String(e.id ?? e.event_id)
    const m = await get(`${BASE}/api/v2/events/${id}/momentum/`, auth)
    out.live.probed.push({ id, league_id: e.league_id ?? null, ...classify(m.status, m.text), status: m.status, body_head: m.status === 200 ? null : head(m.text) })
  }

  const tally = {}
  for (const e of out.events) tally[e.momentum_endpoint.cls] = (tally[e.momentum_endpoint.cls] || 0) + 1
  out.coverage = `probed /momentum/ on ${out.events.length} finished events (${EVENTS.map(e => e[0]).filter((v, i, a) => a.indexOf(v) === i).join(', ')}) and ${out.live.probed.length} of ${out.live.count} live events; this is a sample, not every event`
  out.tally = tally
  console.log(out.coverage)
  for (const e of out.events) {
    const m = e.momentum_endpoint
    console.log(`${e.slug.padEnd(10)} ${e.id.padEnd(7)} /momentum/ ${String(m.status).padEnd(3)} ${m.cls.padEnd(12)} ${m.points ?? '-'} pt | /stats/ momentum ${e.stats_endpoint.momentum_points ?? '-'} pt | R2 momentum.json ${e.r2.momentum_json_present} | stored stats.json momentum ${e.r2.stored_stats_momentum_points ?? '-'} pt${m.body_head ? ` | ${m.body_head}` : ''}`)
  }
  console.log(`live: BSD status ${out.live.status}, ${out.live.count} event(s) live now; ${out.live.count === 0 ? 'LIVE NOT MEASURED (nothing live when this ran)' : `probed ${out.live.probed.length}: ${out.live.probed.map(p => `${p.id} ${p.status} ${p.cls}`).join('; ')}`}`)
  console.log(`tally of /momentum/ on finished events: ${JSON.stringify(tally)}`)

  const ts = out.generated_at.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  mkdirSync('outbox', { recursive: true })
  writeFileSync(`outbox/bsd-momentum-probe-${ts}.json`, JSON.stringify(out, null, 2))
  writeFileSync('outbox/bsd-momentum-probe-latest.json', JSON.stringify(out, null, 2))
  console.log(`wrote outbox/bsd-momentum-probe-${ts}.json`)
}

const selfTest = () => {
  const bad = []
  const eq = (n, g, w) => { if (JSON.stringify(g) !== JSON.stringify(w)) bad.push(`${n}: got ${JSON.stringify(g)} want ${JSON.stringify(w)}`) }
  eq('404 is not-found', classify(404, '{"error":true,"status":404,"detail":"Not found"}'), { cls: 'not-found', points: null })
  eq('401 and 403 are auth, not "no endpoint"', [classify(401, '').cls, classify(403, '').cls], ['auth', 'auth'])
  eq('429 is rate-limited, not "no endpoint"', classify(429, '').cls, 'rate-limited')
  eq('500 names its status', classify(500, '').cls, 'http-500')
  eq('0 (the fetch failed) names its status', classify(0, 'timeout').cls, 'http-0')
  eq('200 with a bare array is a series of its length', classify(200, '[{"m":1,"v":3},{"m":2,"v":4}]'), { cls: 'ok-series', points: 2 })
  eq('200 with {momentum:[...]} is a series of its length', classify(200, '{"event_id":"1","momentum":[{"m":1,"v":0}]}'), { cls: 'ok-series', points: 1 })
  eq('200 with several lists reads the longest, whichever comes first', classify(200, '{"a":[],"momentum":[1,2,3],"b":[1]}'), { cls: 'ok-series', points: 3 })
  eq('200 with an empty list is ok-empty, never a series', classify(200, '{"event_id":"1","momentum":[]}'), { cls: 'ok-empty', points: 0 })
  eq('200 with an empty array is ok-empty', classify(200, '[]'), { cls: 'ok-empty', points: 0 })
  eq('200 with an object that holds no list is ok-empty', classify(200, '{"detail":"nothing"}'), { cls: 'ok-empty', points: 0 })
  eq('200 that is not JSON is ok-unparsable', classify(200, '<html>'), { cls: 'ok-unparsable', points: null })
  eq('the event list has no repeated id', new Set(EVENTS.map(e => e[1])).size, EVENTS.length)
  const n0 = bad.length; eq('MUST-FAIL', classify(404, '').cls, 'ok-series')
  if (bad.length === n0 + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted')
  if (bad.length) { console.error(`bsd-momentum-probe self-test: ${bad.length} failure(s)\n${bad.join('\n')}`); process.exit(1) }
  console.log('bsd-momentum-probe self-test: ok (the deliberately wrong expectation was refused)')
}

if (process.argv.includes('--self-test')) selfTest()
else main().catch(e => { console.error(String(e && e.stack || e)); process.exit(1) })
