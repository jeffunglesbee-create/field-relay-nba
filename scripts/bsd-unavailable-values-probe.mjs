#!/usr/bin/env node
// bsd-unavailable-values-probe.mjs: what do the VALUES of BSD's `unavailable_players[].status` and `.reason` say?
//
// Owner decision 5.3 of outbox/cc-session-2026-12-15-gio-source-resilience-findings.md (docs/CC-CMD-2026-12-14-v2-gio-route.md, section 8 and 12): may BSD's
// `unavailable_players` stand for `context.injuriesCount` for soccer? ESPN's NHL/NBA count is injuries; BSD's list is availability for the match, and whether it also
// holds suspensions, illness or a coach's decision depends on what its `status` and `reason` say. On 2026-12-16 the owner answered "Run the probe".
//
// BUILDS ON two earlier probes and duplicates neither (BUILD-ON-A):
//   scripts/bsd-lineups-probe.mjs (CC-CMD-2026-10-10-bsd-predicted-lineups, Task 4): counted `reason` as null or not-null over 3 finished events and got 0 unavailable
//     players, so its rate was UNMEASURED; it never recorded a value. Its `reasonRate` is run again here over the wider sample, for continuity.
//   scripts/bsd-gio-fields-probe.mjs (2026-12-15): the budgeted client, reused as is; it read the KEYS of the answer (both events carried entries) and not one value.
// This reads the lineups answer for many events, across leagues and across the three states, and tallies every `status` and `reason` verbatim.
//
// It does NOT decide what a value means. The artifact says which values exist and how often; a person reads them, and what "unavailable" covers is that person's
// finding, not this script's. It records no player name and no player id: only the two fields' values, their pairs, the key sets and the counts.
//
// Controls (a broken control fails the run): a POSITIVE control, at least one lineups answer must be 200 AND about the event asked (`event_id` equals the id in the
// path), and every answer that is 200 must be; a NEGATIVE control, a nonexistent event's lineups must not answer 200. With --require-players, a run that read no
// unavailable entry at all fails as UNMEASURED instead of reporting a tally of nothing. Coverage is printed where the verdict is (Rule 91): events listed, sampled of
// available per state, leagues sampled of listed, answered of asked, entries, calls made of the budget.
//
//   node scripts/bsd-unavailable-values-probe.mjs --self-test
//   BSD_API_TOKEN=... node scripts/bsd-unavailable-values-probe.mjs --live [--back=1 --fwd=1 --pre=25 --fin=25 --other=4 --gap=150] [--require-players] [--out outbox/bsd-unavailable-values-<stamp>]
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { makeClient } from './bsd-gio-fields-probe.mjs'
import { reasonRate } from './bsd-lineups-probe.mjs'

// BSD's pricing page documents 10 requests per second per IP and no day figure two pages agree on (docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md); football is free,
// so the cost is the rate limit. The defaults below make 58 calls at 150 ms apart (about 6 per second); the hard cap is 60.
export const BUDGET = 60
export const DEFAULTS = { back: 1, fwd: 1, pre: 25, fin: 25, other: 4, gapMs: 150 }

/** UTC calendar days from `now - back` to `now + fwd`, inclusive (the day convention of the two probes this builds on). */
export function dayList(now, back, fwd) {
  const out = []
  for (let d = -back; d <= fwd; d++) out.push(new Date(now.getTime() + d * 86400000).toISOString().slice(0, 10))
  return out
}

/** `notstarted` and `finished` are BSD's own words (bsd-gio-fields-probe.mjs pickEvents); any other status is kept verbatim, never mapped to live. */
export const stateOf = (row) => {
  const s = String(row?.status ?? '').toLowerCase()
  return s === 'notstarted' ? 'pre-match' : s === 'finished' ? 'finished' : `other:${s || 'no-status'}`
}

/** Up to `n` of `list`, taking one from each league in turn, so a sample of 25 is not 25 games of the biggest league. */
function roundRobinByLeague(list, n) {
  const byLeague = new Map()
  for (const e of list) {
    const k = String(e.league)
    if (!byLeague.has(k)) byLeague.set(k, [])
    byLeague.get(k).push(e)
  }
  const queues = [...byLeague.values()]
  const out = []
  while (out.length < n && queues.some((q) => q.length)) {
    for (const q of queues) {
      if (out.length >= n) break
      if (q.length) out.push(q.shift())
    }
  }
  return out
}

/** The events to read: per state, round-robin across leagues, an id listed on two days counted once. `available` is the denominator the coverage line prints. */
export function pickSample(rows, { pre, fin, other }) {
  const groups = { 'pre-match': [], finished: [], other: [] }
  const seen = new Set()
  for (const r of rows) {
    const id = r?.id ?? r?.event_id
    if (id == null || seen.has(id)) continue
    seen.add(id)
    const st = stateOf(r)
    const e = { id, state: st, league: r.league_id ?? null }
    if (st === 'pre-match') groups['pre-match'].push(e)
    else if (st === 'finished') groups.finished.push(e)
    else groups.other.push(e)
  }
  return {
    sample: [...roundRobinByLeague(groups['pre-match'], pre), ...roundRobinByLeague(groups.finished, fin), ...roundRobinByLeague(groups.other, other)],
    available: { 'pre-match': groups['pre-match'].length, finished: groups.finished.length, other: groups.other.length },
    listed: seen.size,
  }
}

// What a field holds, as one printable word. The markers are angle-bracketed so a real value cannot be mistaken for "absent" or "null".
const label = (obj, key, maxLen) => {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return '<absent>'
  const v = obj[key]
  if (v === null) return '<null>'
  if (typeof v !== 'string') return `<${typeof v}>`
  if (v.trim() === '') return '<empty>'
  return v.length > maxLen ? `${v.slice(0, maxLen)}...` : v
}

/**
 * Tally every `status` and `reason` of every unavailable entry, verbatim. `reads` is [{ state, body }] for the answers that were 200. Player names and ids are not read.
 * An event whose answer has no `unavailable_players` container is counted apart from one whose container holds no entry, and a non-array side is malformed, not tallied.
 */
export function unavailableValues(reads, { top = 40, maxLen = 80 } = {}) {
  const status = new Map()
  const reason = new Map()
  const pairs = new Map()
  const keySets = new Map()
  const sides = new Map()
  const byState = {}
  let entries = 0
  let withEntries = 0
  let noContainer = 0
  let malformed = 0
  const bump = (m, k) => m.set(k, (m.get(k) ?? 0) + 1)
  for (const r of reads) {
    const bs = (byState[r.state] ??= { events: 0, events_with_entries: 0, entries: 0 })
    bs.events++
    const up = r.body?.unavailable_players
    let lists
    if (Array.isArray(up)) lists = [['(array)', up]]
    else if (up && typeof up === 'object') lists = Object.entries(up)
    else { noContainer++; continue }
    let n = 0
    for (const [side, list] of lists) {
      bump(sides, `${side}:${Array.isArray(list) ? 'array' : typeof list}`)
      if (!Array.isArray(list)) { malformed++; continue }
      for (const p of list) {
        if (!p || typeof p !== 'object' || Array.isArray(p)) { malformed++; continue }
        n++
        const s = label(p, 'status', maxLen)
        const why = label(p, 'reason', maxLen)
        bump(status, s)
        bump(reason, why)
        bump(pairs, `${s} | ${why}`)
        bump(keySets, Object.keys(p).sort().join(','))
      }
    }
    entries += n
    bs.entries += n
    if (n) { withEntries++; bs.events_with_entries++ }
  }
  const topOf = (m) => {
    const sorted = [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    const rest = sorted.slice(top)
    return { distinct: m.size, values: sorted.slice(0, top).map(([value, count]) => ({ value, count })), other_distinct: rest.length, other_count: rest.reduce((a, [, c]) => a + c, 0) }
  }
  return {
    events_read: reads.length,
    events_with_entries: withEntries,
    events_with_a_container_and_no_entry: reads.length - withEntries - noContainer,
    events_without_a_container: noContainer,
    entries_total: entries,
    malformed_entries: malformed,
    side_containers: Object.fromEntries(sides),
    by_state: byState,
    status: topOf(status),
    reason: topOf(reason),
    pairs: topOf(pairs),
    entry_key_sets: Object.fromEntries(keySets),
    note: entries === 0
      ? 'NO unavailable entry was read, so every tally is UNMEASURED, not zero'
      : 'tallies are over every entry in the sampled answers; a value\'s meaning is read by a person, not by this script',
  }
}

/** The whole run. `fetchImpl` and `now` are injectable so the self-test drives the real function end to end. */
export async function live(token, { now = new Date(), back = DEFAULTS.back, fwd = DEFAULTS.fwd, pre = DEFAULTS.pre, fin = DEFAULTS.fin, other = DEFAULTS.other, gapMs = DEFAULTS.gapMs, requirePlayers = false, budget = BUDGET, fetchImpl = fetch } = {}) {
  const days = dayList(now, back, fwd)
  const planned = days.length + pre + fin + other + 1
  if (planned > budget) throw new Error(`planned ${planned} calls exceed the budget ${budget}; nothing was called`)
  const client = makeClient(token, fetchImpl, budget)
  const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : null)
  const failures = []
  const rows = []
  const lists = []
  for (const d of days) {
    const r = await client.get(`/api/v2/events/?date_from=${d}&date_to=${d}&limit=100`)
    const results = Array.isArray(r.body?.results) ? r.body.results : null
    lists.push({ day: d, status: r.status, rows: results ? results.length : null, more_pages: Boolean(r.body?.next) })
    if (results) rows.push(...results)
    else failures.push(`the events list for ${d} did not answer with results (HTTP ${r.status})`)
    await sleep(gapMs)
  }
  const { sample, available, listed } = pickSample(rows, { pre, fin, other })
  const reads = []
  const perEvent = []
  let aboutOther = 0
  for (const s of sample) {
    const r = await client.get(`/api/v2/events/${s.id}/lineups/`)
    const answered = r.status === 200 && r.body !== null && typeof r.body === 'object'
    const about = answered && String(r.body.event_id) === String(s.id)
    if (answered && !about) aboutOther++
    perEvent.push({ eventId: s.id, state: s.state, league: s.league, status: r.status, aboutThisEvent: about, lineup_status: r.body?.lineup_status ?? null })
    if (answered) reads.push({ state: s.state, body: r.body })
    await sleep(gapMs)
  }
  const neg = await client.get('/api/v2/events/999999999/lineups/')
  const values = unavailableValues(reads)
  if (neg.status === 200) failures.push('negative control: a nonexistent event\'s lineups answered 200')
  if (!perEvent.some((e) => e.status === 200 && e.aboutThisEvent)) failures.push('positive control: no lineups answer was 200 and about the event asked')
  if (aboutOther > 0) failures.push(`${aboutOther} lineups answer(s) were 200 and about another event than the one asked`)
  if (sample.length === 0) failures.push('no event was sampled, so nothing was read')
  if (requirePlayers && values.entries_total === 0) failures.push('UNMEASURED: no unavailable entry was returned in any sampled answer')
  const leaguesListed = new Set(rows.map((r) => r.league_id ?? null)).size
  const leaguesSampled = new Set(sample.map((s) => s.league)).size
  const count = (st) => sample.filter((s) => (st === 'other' ? s.state.startsWith('other:') : s.state === st)).length
  const out = {
    ranAt: now.toISOString(),
    lists,
    available,
    perEvent,
    values,
    reason_rate_all_states: reasonRate(reads.map((r) => r.body)),
    negativeControlStatus: neg.status,
    rateHeaders: client.rate,
    coverage: `events listed ${listed} across ${days.length} day(s) (first page of each, limit 100); sampled ${sample.length} (pre-match ${count('pre-match')} of ${available['pre-match']}, finished ${count('finished')} of ${available.finished}, other ${count('other')} of ${available.other}) `
      + `across ${leaguesSampled} of ${leaguesListed} league(s) listed; lineups answered 200 for ${reads.length} of ${sample.length}; ${values.entries_total} unavailable entries in ${values.events_with_entries} of ${values.events_read} answers; calls made ${client.calls} of the budget ${budget}`,
    failures,
  }
  return out
}

/** A run with any failed control or unmet requirement exits 1; the evidence is written first either way. */
export const exitCode = (o) => (o.failures.length ? 1 : 0)

export function report(o) {
  const L = []
  const p = (s) => L.push(s)
  const v = o.values
  p(`bsd-unavailable-values ${o.ranAt}`)
  p(o.coverage)
  p(`negative control HTTP ${o.negativeControlStatus}; rate headers ${JSON.stringify(o.rateHeaders)}`)
  p(`lists: ${o.lists.map((l) => `${l.day} HTTP ${l.status} ${l.rows} rows${l.more_pages ? ' (more pages not read)' : ''}`).join('; ')}`)
  p(`by state: ${JSON.stringify(v.by_state)}`)
  p(`containers: ${JSON.stringify(v.side_containers)}; entry key sets: ${JSON.stringify(v.entry_key_sets)}; malformed ${v.malformed_entries}`)
  p(`events with entries ${v.events_with_entries}, with a container and no entry ${v.events_with_a_container_and_no_entry}, without a container ${v.events_without_a_container}`)
  p(v.note)
  for (const [name, t] of [['STATUS', v.status], ['REASON', v.reason], ['STATUS | REASON', v.pairs]]) {
    p('')
    p(`${name}: ${t.distinct} distinct value(s)${t.other_distinct ? `, ${t.other_distinct} more not listed (${t.other_count} entries)` : ''}`)
    for (const x of t.values) p(`  ${String(x.count).padStart(5)}  ${x.value}`)
  }
  p('')
  p(o.failures.length ? `FAIL: ${o.failures.join(' ; ')}` : 'controls held')
  return L.join('\n')
}

// ---- self-test --------------------------------------------------------------------------------------------------------------------------------------------------------------

const SENTINEL_NAME = 'SENTINEL_PLAYER_NAME'

function fakeFetch({ listRows, lineups, calls = [] }) {
  const impl = async (url) => {
    calls.push(String(url))
    const u = new URL(String(url))
    const res = (status, body) => ({ status, text: async () => JSON.stringify(body), headers: new Map() })
    if (u.pathname === '/api/v2/events/') return res(200, { results: listRows })
    const m = u.pathname.match(/^\/api\/v2\/events\/(\d+)\/lineups\/$/)
    if (m && lineups[m[1]] !== undefined) return res(200, lineups[m[1]])
    return res(404, { detail: 'Not found.' })
  }
  impl.calls = calls
  return impl
}

export async function selfTest() {
  const results = []
  const row = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail })
  const fixed = new Date('2026-12-16T12:00:00Z')
  row('V1 dayList is back..fwd inclusive, consecutive UTC days', JSON.stringify(dayList(fixed, 1, 1)) === '["2026-12-15","2026-12-16","2026-12-17"]' && dayList(fixed, 0, 0).length === 1, JSON.stringify(dayList(fixed, 1, 1)))
  row('V2 stateOf maps notstarted and finished and keeps any other status verbatim', stateOf({ status: 'notstarted' }) === 'pre-match' && stateOf({ status: 'Finished' }) === 'finished' && stateOf({ status: 'inprogress' }) === 'other:inprogress' && stateOf({}) === 'other:no-status')

  const rows = [
    ...[1, 2, 3, 4].map((i) => ({ id: i, status: 'finished', league_id: 10 })),
    { id: 5, status: 'finished', league_id: 20 }, { id: 6, status: 'finished', league_id: 30 },
    { id: 7, status: 'notstarted', league_id: 10 }, { id: 8, status: 'notstarted', league_id: 20 }, { id: 9, status: 'halftime', league_id: 10 },
    { id: 1, status: 'finished', league_id: 10 },
  ]
  const ps = pickSample(rows, { pre: 5, fin: 3, other: 5 })
  const finIds = ps.sample.filter((s) => s.state === 'finished').map((s) => s.id)
  row('V3 pickSample takes one game from each league in turn, not three from the biggest', JSON.stringify(finIds) === '[1,5,6]', JSON.stringify(finIds))
  row('V4 pickSample keeps the quotas apart, counts an id listed twice once, and reports what was available', ps.listed === 9 && ps.available.finished === 6 && ps.available['pre-match'] === 2 && ps.available.other === 1 && ps.sample.length === 3 + 2 + 1, JSON.stringify({ listed: ps.listed, available: ps.available, n: ps.sample.length }))
  row('V4b a quota of zero reads nothing of that state', pickSample(rows, { pre: 0, fin: 0, other: 0 }).sample.length === 0)

  const e = (status, reason, extra = {}) => ({ id: 1, name: SENTINEL_NAME, short_name: 'S', status, reason, ...extra })
  const reads = [
    { state: 'finished', body: { unavailable_players: { home: [e('out', 'Knee Injury'), e('out', 'Red card suspension')], away: [e('doubtful', null)] } } },
    { state: 'pre-match', body: { unavailable_players: { home: [], away: [e('out', 'Knee Injury')] } } },
    { state: 'pre-match', body: { unavailable_players: { home: [], away: [] } } },
    { state: 'finished', body: { lineup_status: 'confirmed' } },
    { state: 'finished', body: { unavailable_players: { home: [{ id: 2, name: SENTINEL_NAME }, e('', ''), e(7, 'x'.repeat(100))], away: 'not-a-list' } } },
  ]
  const v = unavailableValues(reads, { top: 40, maxLen: 80 })
  const sv = Object.fromEntries(v.status.values.map((x) => [x.value, x.count]))
  const rv = Object.fromEntries(v.reason.values.map((x) => [x.value, x.count]))
  row('V5 status values are tallied verbatim, with absent, null, empty and non-string kept apart', sv.out === 3 && sv.doubtful === 1 && sv['<absent>'] === 1 && sv['<empty>'] === 1 && sv['<number>'] === 1 && v.status.distinct === 5, JSON.stringify(sv))
  row('V5b reason values are tallied verbatim, null and absent kept apart, long text cut and marked', rv['Knee Injury'] === 2 && rv['Red card suspension'] === 1 && rv['<null>'] === 1 && rv['<absent>'] === 1 && rv['<empty>'] === 1 && rv[`${'x'.repeat(80)}...`] === 1, JSON.stringify(rv))
  row('V6 a status and a reason are counted as a PAIR', v.pairs.values.some((x) => x.value === 'out | Knee Injury' && x.count === 2) && v.pairs.values.some((x) => x.value === 'doubtful | <null>' && x.count === 1), JSON.stringify(v.pairs.values.slice(0, 3)))
  row('V7 no player name reaches the output', !JSON.stringify(v).includes(SENTINEL_NAME) && !JSON.stringify(unavailableValues(reads)).includes(SENTINEL_NAME), '')
  row('V8 an answer with no container, an answer with an empty container and an answer with entries are three different counts', v.events_without_a_container === 1 && v.events_with_a_container_and_no_entry === 1 && v.events_with_entries === 3 && v.events_read === 5, JSON.stringify({ a: v.events_without_a_container, b: v.events_with_a_container_and_no_entry, c: v.events_with_entries }))
  row('V9 a side that is not a list, and an entry that is not an object, are malformed and not tallied', v.malformed_entries === 1 && v.entries_total === 7, JSON.stringify({ malformed: v.malformed_entries, total: v.entries_total }))
  const arr = unavailableValues([{ state: 'finished', body: { unavailable_players: [e('out', 'Illness')] } }])
  row('V9b an array-shaped container is read as well as an object-shaped one', arr.entries_total === 1 && arr.side_containers['(array):array'] === 1)
  row('V10 by-state counts carry their own denominators', v.by_state.finished.events === 3 && v.by_state['pre-match'].events === 2 && v.by_state.finished.entries === 6 && v.by_state['pre-match'].entries === 1 && v.by_state.finished.events_with_entries === 2 && v.by_state['pre-match'].events_with_entries === 1, JSON.stringify(v.by_state))
  const many = unavailableValues([{ state: 'finished', body: { unavailable_players: { home: ['a', 'b', 'b', 'c', 'c', 'c', 'd', 'e'].map((r) => e('out', r)) } } }], { top: 2 })
  row('V11 the cap lists the commonest values and counts the rest', many.reason.values.length === 2 && many.reason.values[0].value === 'c' && many.reason.other_distinct === 3 && many.reason.other_count === 3 && many.reason.distinct === 5, JSON.stringify(many.reason))
  const none = unavailableValues([{ state: 'finished', body: { unavailable_players: { home: [], away: [] } } }, { state: 'finished', body: {} }])
  row('V12 no entry at all is UNMEASURED, never a tally of zero values', none.entries_total === 0 && /UNMEASURED, not zero/.test(none.note) && none.status.distinct === 0)

  // The whole run against a fake BSD.
  const listRows = [
    { id: 101, status: 'finished', league_id: 1 }, { id: 102, status: 'finished', league_id: 2 }, { id: 103, status: 'notstarted', league_id: 1 }, { id: 104, status: 'inprogress', league_id: 2 },
  ]
  const lineups = {
    101: { event_id: 101, lineup_status: 'confirmed', unavailable_players: { home: [e('out', 'Knee Injury')], away: [] } },
    102: { event_id: 102, lineup_status: 'confirmed', unavailable_players: { home: [], away: [e('suspended', 'Red card')] } },
    103: { event_id: 103, lineup_status: 'predicted', unavailable_players: { home: [e('out', 'Knee Injury')], away: [] } },
    104: { event_id: 104, lineup_status: 'confirmed', unavailable_players: { home: [], away: [] } },
  }
  const q = { back: 0, fwd: 0, pre: 3, fin: 3, other: 3, gapMs: 0 }
  const calls = []
  const good = await live('t', { ...q, now: fixed, fetchImpl: fakeFetch({ listRows, lineups, calls }) })
  row('V13 a run against a fake BSD reads every sampled event, tallies the entries and passes its controls', good.failures.length === 0 && good.values.entries_total === 3 && good.values.events_read === 4 && good.negativeControlStatus === 404, JSON.stringify({ f: good.failures, t: good.values.entries_total }))
  row('V13b the coverage line prints sampled of available, answered of asked, entries and calls of the budget', /sampled 4 \(pre-match 1 of 1, finished 2 of 2, other 1 of 1\)/.test(good.coverage) && /across 2 of 2 league\(s\) listed/.test(good.coverage) && /lineups answered 200 for 4 of 4/.test(good.coverage) && /calls made 6 of the budget 60/.test(good.coverage), good.coverage)
  row('V13c the calls are one list, four lineups and the negative control, nothing else', calls.length === 6 && calls.filter((c) => c.includes('/lineups/')).length === 5 && calls.filter((c) => c.includes('date_from')).length === 1, String(calls.length))
  row('V13d the artifact carries no player name', !JSON.stringify(good).includes(SENTINEL_NAME))
  row('V13e the old probe\'s reason rate is run over the same answers and has the same denominator', good.reason_rate_all_states.rate_denominator === good.values.entries_total, JSON.stringify(good.reason_rate_all_states))
  const text = report(good)
  row('V13f the report prints the coverage line and every distinct reason with its count', text.includes(good.coverage) && /\n\s+2\s+Knee Injury/.test(text) && /controls held/.test(text), text.slice(0, 200))

  const over = fakeFetch({ listRows, lineups, calls: [] })
  let threw = false
  try { await live('t', { ...q, pre: 30, fin: 30, other: 5, now: fixed, fetchImpl: over }) } catch (err) { threw = /exceed the budget/.test(String(err)) }
  row('V14 a plan over the budget throws before one call is made', threw && over.calls.length === 0, String(over.calls.length))

  const open = await live('t', { ...q, now: fixed, fetchImpl: async (url) => {
    const base = fakeFetch({ listRows, lineups, calls: [] })
    const r = await base(url)
    return String(url).includes('/events/999999999/') ? { status: 200, text: async () => JSON.stringify({ event_id: 999999999 }), headers: new Map() } : r
  } })
  row('V15 a nonexistent event that answers 200 fails the negative control', open.failures.some((f) => /negative control/.test(f)), JSON.stringify(open.failures))

  const wrong = await live('t', { ...q, now: fixed, fetchImpl: fakeFetch({ listRows, lineups: Object.fromEntries(Object.entries(lineups).map(([k, b]) => [k, { ...b, event_id: 7 }])) }) })
  row('V16 an answer about another event fails the positive control and is named', wrong.failures.some((f) => /positive control/.test(f)) && wrong.failures.some((f) => /another event/.test(f)), JSON.stringify(wrong.failures))

  const empty = Object.fromEntries(Object.entries(lineups).map(([k, b]) => [k, { ...b, unavailable_players: { home: [], away: [] } }]))
  const noReq = await live('t', { ...q, now: fixed, fetchImpl: fakeFetch({ listRows, lineups: empty }) })
  const req = await live('t', { ...q, now: fixed, requirePlayers: true, fetchImpl: fakeFetch({ listRows, lineups: empty }) })
  row('V17 with --require-players a run that read no entry fails as UNMEASURED; without it, the tally of nothing is reported as such', noReq.failures.length === 0 && noReq.values.entries_total === 0 && req.failures.some((f) => /UNMEASURED/.test(f)), JSON.stringify({ a: noReq.failures, b: req.failures }))

  const nolist = await live('t', { ...q, now: fixed, fetchImpl: async () => ({ status: 500, text: async () => '{}', headers: new Map() }) })
  row('V18 a list that does not answer is a named failure and nothing is read', nolist.failures.some((f) => /events list/.test(f)) && nolist.failures.some((f) => /no event was sampled/.test(f)) && nolist.values.events_read === 0, JSON.stringify(nolist.failures))
  row('V19 a run with a failure exits 1 and a clean run exits 0', exitCode({ failures: ['x'] }) === 1 && exitCode({ failures: [] }) === 0)
  let bad = 0
  for (const a of ['--pre=-1', '--pre=101', '--pre=2.5', '--pre=abc']) { try { intArg([a], 'pre', 5) } catch { bad++ } }
  row('V20 an argument that is not an integer from 0 to 100 is refused, a missing one takes the default, a valid one is read', bad === 4 && intArg([], 'pre', 5) === 5 && intArg(['--pre=0'], 'pre', 5) === 0 && intArg(['--fin=7', '--pre=9'], 'pre', 5) === 9)
  return results
}

/** `--name=N`, an integer from 0 to 100, else the default; anything else is an error and nothing is called. */
export function intArg(args, name, dflt) {
  const a = args.find((x) => x.startsWith(`--${name}=`))
  if (!a) return dflt
  const n = Number(a.slice(name.length + 3))
  if (!Number.isInteger(n) || n < 0 || n > 100) throw new Error(`--${name} must be an integer from 0 to 100`)
  return n
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) {
    const rs = await selfTest()
    for (const r of rs) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `  ${r.detail}`}`)
    const bad = rs.filter((r) => !r.ok).length
    console.log(`${rs.length - bad} of ${rs.length} self-test rows passed`)
    process.exit(bad ? 1 : 0)
  }
  if (args.includes('--live')) {
    const token = process.env.BSD_API_TOKEN
    if (!token) { console.error('BSD_API_TOKEN is not set'); process.exit(2) }
    const j = args.indexOf('--out')
    const outBase = j >= 0 ? args[j + 1] : null
    const o = await live(token, {
      back: intArg(args, 'back', DEFAULTS.back), fwd: intArg(args, 'fwd', DEFAULTS.fwd), pre: intArg(args, 'pre', DEFAULTS.pre), fin: intArg(args, 'fin', DEFAULTS.fin),
      other: intArg(args, 'other', DEFAULTS.other), gapMs: intArg(args, 'gap', DEFAULTS.gapMs), requirePlayers: args.includes('--require-players'),
    })
    const text = report(o)
    console.log(text)
    if (outBase) { writeFileSync(`${outBase}.json`, JSON.stringify(o, null, 1)); writeFileSync(`${outBase}.txt`, `${text}\n`) }
    process.exit(exitCode(o))
  }
  console.error('usage: --self-test | --live [--back=N --fwd=N --pre=N --fin=N --other=N --gap=MS] [--require-players] [--out BASE]')
  process.exit(2)
}
