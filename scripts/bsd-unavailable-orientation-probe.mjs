#!/usr/bin/env node
// bsd-unavailable-orientation-probe.mjs: is `unavailable_players.home` BSD's list for the event's HOME team, and `.away` for its away team?
//
// The relay serves per-side unavailable players (context.unavailablePlayers.{away,home}, with counts) from BSD's lineups document and takes the document's own `home` and
// `away` keys as the event's home and away. Nothing in an `unavailable_players` entry names a team (it carries only the player's id, name, status, reason), so the premise
// "the key says which team" was assumed when the route was built, never measured (Rule 100, PREMISE-FIRST-A; docs/CC-CMD-2026-12-14-v2-gio-route.md section 13). It is the one
// premise a wrong answer would turn into a published fault: a home player named under the away side. This probe tries to refute it with one measurement and reports the result.
//
// Two premises, both measured on the same documents:
//   A. LINEUPS ORIENTATION: `lineups.home.team_id` is the event's `home_team_id` (and away likewise). The event rows come from the events LIST, which names both ids.
//   B. UNAVAILABLE ORIENTATION: for an `unavailable_players.<side>` entry, the player is a member of the event's `<side>` team. A player's team is not in the entry, so it is read
//      from OTHER documents: a player who appears in the XI or on the bench of another sampled document is a member of that document's team there. The entry's verdict is
//        agree        the player was seen for the team of the side it sits under, and not for the other team of the event
//        contradict   the player was seen for the other team of the event, and not for the one of its side
//        both         seen for both teams (a transfer inside the window; not evidence either way)
//        undetermined never seen in another sampled document
//      The document the entry sits in is NEVER evidence for itself (a check that derives its subject from the same input verifies the copy).
//
// THE THRESHOLD, stated before the run (Rule 100): the premise HOLDS only if every document's lineups orientation agrees (premise A, 0 swapped, 0 other, 0 missing), there are
// 0 contradictions, at least MIN_AGREE (5) agreeing entries and at least MIN_AGREE_PER_SIDE (2) on each side, over at least MIN_DOCS (10) documents. Any swapped lineups
// document or any contradiction REFUTES it. Anything else is UNMEASURED, which is a failed run (exit 1) and never a pass: an under-sampled run does not confirm the premise.
//
// Sampling (so a team appears in many documents and the evidence exists): finished events of the last N days, the leagues ranked by documents per team, the most recent events of
// each league first. Rows without both team ids are counted and left out. Records no player name and no player id: event ids, sides, verdict words and counts only.
//
// Controls (a broken control fails the run): POSITIVE, at least one lineups answer is 200 and about the event asked, and every 200 is; NEGATIVE, a nonexistent event's lineups must
// not answer 200; SWAP, the same judgement with the two teams of every event exchanged must turn every agreement into a contradiction and every contradiction into an agreement
// (the judge reads orientation: a judge that said "seen for either team" would fail it). Coverage is printed where the verdict is (Rule 91): events listed, finished, usable,
// documents read of asked, teams, documents per team, entries and how many were determined, calls made of the budget.
//
//   node scripts/bsd-unavailable-orientation-probe.mjs --self-test
//   BSD_API_TOKEN=... node scripts/bsd-unavailable-orientation-probe.mjs --live [--back=20 --leagues=4 --docs=57 --gap=150] [--out outbox/bsd-unavailable-orientation-<stamp>]
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { makeClient } from './bsd-gio-fields-probe.mjs'
import { dayList } from './bsd-unavailable-values-probe.mjs'

// BSD documents 10 requests per second per IP; football is free, so the cost is the rate limit. The defaults plan 21 list calls + 57 documents + 1 control = 79 calls at 150 ms
// apart (about 6 a second); the hard cap is 80 and a plan over it throws before a call is made.
export const BUDGET = 80
export const DEFAULTS = { back: 20, leagues: 4, docs: 57, gapMs: 150 }
export const MIN_DOCS = 10
export const MIN_AGREE = 5
export const MIN_AGREE_PER_SIDE = 2
export const SIDES = ['home', 'away']
const opposite = (s) => (s === 'home' ? 'away' : 'home')
const str = (v) => String(v)

/** Finished events with both team ids, from the list rows (one event once, whatever page or day it came from). Rows with no team id are counted and left out. */
export function finishedRows(rows) {
  const seen = new Set()
  const usable = []
  let finished = 0
  let noTeamIds = 0
  for (const r of rows) {
    const id = r?.id ?? null
    if (id == null || seen.has(str(id))) continue
    seen.add(str(id))
    if (String(r.status ?? '').toLowerCase() !== 'finished') continue
    finished++
    if (r.home_team_id == null || r.away_team_id == null) { noTeamIds++; continue }
    usable.push({ id, league: r.league_id ?? null, home: r.home_team_id, away: r.away_team_id, date: String(r.event_date ?? '') })
  }
  return { usable, finished, noTeamIds, listed: seen.size }
}

/** Leagues ranked by documents per team (events x 2 / teams), then by events, then by id; at most `n`. A team in many documents is what makes a player findable elsewhere. */
export function pickLeagues(usable, n) {
  const by = new Map()
  for (const e of usable) {
    const k = str(e.league)
    if (!by.has(k)) by.set(k, { league: e.league, events: [], teams: new Set() })
    const g = by.get(k)
    g.events.push(e)
    g.teams.add(str(e.home))
    g.teams.add(str(e.away))
  }
  return [...by.values()]
    .map((g) => ({ ...g, perTeam: (g.events.length * 2) / g.teams.size }))
    .sort((a, b) => b.perTeam - a.perTeam || b.events.length - a.events.length || str(a.league).localeCompare(str(b.league)))
    .slice(0, n)
}

/** Up to `docs` events: the chosen leagues in rank order, the most recent event of each first. */
export function pickDocs(usable, { leagues, docs }) {
  const chosen = pickLeagues(usable, leagues)
  const sample = []
  for (const g of chosen) {
    const recentFirst = [...g.events].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : str(a.id).localeCompare(str(b.id))))
    for (const e of recentFirst) {
      if (sample.length >= docs) break
      sample.push(e)
    }
  }
  return { sample, leaguesChosen: chosen.map((g) => ({ league: g.league, events: g.events.length, teams: g.teams.size, perTeam: Number(g.perTeam.toFixed(2)) })) }
}

/** team id -> player id -> the set of event ids whose document had that player in the XI or on the bench for that team. */
export function squads(docs) {
  const byTeam = new Map()
  for (const d of docs) {
    for (const s of SIDES) {
      const side = d.body?.lineups?.[s]
      const t = side?.team_id
      if (t == null) continue
      const m = byTeam.get(str(t)) ?? new Map()
      byTeam.set(str(t), m)
      for (const p of [...(Array.isArray(side.players) ? side.players : []), ...(Array.isArray(side.substitutes) ? side.substitutes : [])]) {
        if (p?.id == null) continue
        const set = m.get(str(p.id)) ?? new Set()
        set.add(str(d.eventId))
        m.set(str(p.id), set)
      }
    }
  }
  return byTeam
}

/** Premise A for one document: its lineups home/away team ids against the event's. */
export function orientationOf(body, ev) {
  const h = body?.lineups?.home?.team_id
  const a = body?.lineups?.away?.team_id
  if (h == null || a == null) return 'missing'
  if (str(h) === str(ev.home) && str(a) === str(ev.away)) return 'agree'
  if (str(h) === str(ev.away) && str(a) === str(ev.home)) return 'swapped'
  return 'other'
}

const blank = () => ({ agree: 0, contradict: 0, both: 0, undetermined: 0 })

/** Premise B over every unavailable entry. `swap` exchanges the two teams of every event (the swap control). A player's own document never counts as evidence for his entry. */
export function judge(docs, evs, { swap = false } = {}) {
  const sq = squads(docs)
  const total = blank()
  const bySide = { home: blank(), away: blank() }
  const perEntry = []
  let withoutPlayerId = 0
  for (const d of docs) {
    const ev = evs.get(str(d.eventId))
    const up = d.body?.unavailable_players
    if (!ev || !up || typeof up !== 'object' || Array.isArray(up)) continue
    for (const s of SIDES) {
      const list = up[s]
      if (!Array.isArray(list)) continue
      const own = swap ? ev[opposite(s)] : ev[s]
      const other = swap ? ev[s] : ev[opposite(s)]
      for (const p of list) {
        let v = 'undetermined'
        if (p == null || typeof p !== 'object' || p.id == null) withoutPlayerId++
        else {
          const elsewhere = (team) => [...(sq.get(str(team))?.get(str(p.id)) ?? [])].some((e) => e !== str(d.eventId))
          const seenOwn = elsewhere(own)
          const seenOther = elsewhere(other)
          v = seenOwn && seenOther ? 'both' : seenOwn ? 'agree' : seenOther ? 'contradict' : 'undetermined'
        }
        total[v]++
        bySide[s][v]++
        perEntry.push({ eventId: d.eventId, side: s, verdict: v })
      }
    }
  }
  return { total, bySide, perEntry, withoutPlayerId, entries: perEntry.length }
}

/** The verdict from the counts and the thresholds above. REFUTED beats everything; HOLDS needs every threshold; the rest is UNMEASURED. */
export function verdictOf({ docs, orient, j }) {
  if (orient.swapped + orient.other > 0 || j.total.contradict > 0) return 'REFUTED'
  const enough = docs >= MIN_DOCS && orient.agree === docs && j.total.agree >= MIN_AGREE &&
    j.bySide.home.agree >= MIN_AGREE_PER_SIDE && j.bySide.away.agree >= MIN_AGREE_PER_SIDE
  return enough ? 'HOLDS' : 'UNMEASURED'
}

/** The swap control: judged with the two teams of every event exchanged, every agreement is a contradiction and every contradiction an agreement, and the rest is unchanged. */
export const swapHolds = (j, sw) => sw.total.contradict === j.total.agree && sw.total.agree === j.total.contradict && sw.total.both === j.total.both && sw.total.undetermined === j.total.undetermined

/** The whole run. `fetchImpl` and `now` are injectable so the self-test drives the real function end to end. */
export async function live(token, { now = new Date(), back = DEFAULTS.back, leagues = DEFAULTS.leagues, docs = DEFAULTS.docs, gapMs = DEFAULTS.gapMs, budget = BUDGET, fetchImpl = fetch, judgeFn = judge } = {}) {
  const days = dayList(now, back, 0)
  const planned = days.length + docs + 1
  if (planned > budget) throw new Error(`planned ${planned} calls exceed the budget ${budget}; nothing was called`)
  const client = makeClient(token, fetchImpl, budget)
  const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : null)
  const failures = []
  const rows = []
  const lists = []
  for (const dday of days) {
    const r = await client.get(`/api/v2/events/?date_from=${dday}&date_to=${dday}&limit=100`)
    const results = Array.isArray(r.body?.results) ? r.body.results : null
    lists.push({ day: dday, status: r.status, rows: results ? results.length : null, more_pages: Boolean(r.body?.next) })
    if (results) rows.push(...results)
    else failures.push(`the events list for ${dday} did not answer with results (HTTP ${r.status})`)
    await sleep(gapMs)
  }
  const { usable, finished, noTeamIds, listed } = finishedRows(rows)
  const { sample, leaguesChosen } = pickDocs(usable, { leagues, docs })
  const evs = new Map(sample.map((e) => [str(e.id), e]))
  const read = []
  const perDoc = []
  let aboutOther = 0
  for (const e of sample) {
    const r = await client.get(`/api/v2/events/${e.id}/lineups/`)
    const answered = r.status === 200 && r.body !== null && typeof r.body === 'object'
    const about = answered && str(r.body.event_id) === str(e.id)
    if (answered && !about) aboutOther++
    if (about) read.push({ eventId: e.id, body: r.body })
    perDoc.push({ eventId: e.id, status: r.status, aboutThisEvent: about, orientation: about ? orientationOf(r.body, e) : null })
    await sleep(gapMs)
  }
  const neg = await client.get('/api/v2/events/999999999/lineups/')
  const orient = { agree: 0, swapped: 0, other: 0, missing: 0 }
  for (const p of perDoc) if (p.orientation) orient[p.orientation]++
  const j = judgeFn(read, evs)
  const sw = judgeFn(read, evs, { swap: true })
  const swapHeld = swapHolds(j, sw)
  if (neg.status === 200) failures.push('negative control: a nonexistent event\'s lineups answered 200')
  if (!perDoc.some((p) => p.status === 200 && p.aboutThisEvent)) failures.push('positive control: no lineups answer was 200 and about the event asked')
  if (aboutOther > 0) failures.push(`${aboutOther} lineups answer(s) were 200 and about another event than the one asked`)
  if (!swapHeld) failures.push('swap control: with the two teams of every event exchanged, the agreements did not become contradictions')
  if (sample.length === 0) failures.push('no event was sampled, so nothing was read')
  const verdict = verdictOf({ docs: read.length, orient, j })
  if (verdict === 'UNMEASURED') failures.push(`UNMEASURED: ${read.length} document(s) (need ${MIN_DOCS}), ${j.total.agree} agreeing entr${j.total.agree === 1 ? 'y' : 'ies'} (need ${MIN_AGREE}; home ${j.bySide.home.agree}, away ${j.bySide.away.agree}, need ${MIN_AGREE_PER_SIDE} each), lineups orientation agreed on ${orient.agree} of ${read.length}`)
  const perTeam = teamsPerDoc(read)
  return {
    ranAt: now.toISOString(),
    thresholds: { MIN_DOCS, MIN_AGREE, MIN_AGREE_PER_SIDE },
    verdict,
    lists,
    leaguesChosen,
    lineupsOrientation: orient,
    entries: { total: j.entries, ...j.total, bySide: j.bySide, withoutPlayerId: j.withoutPlayerId },
    swapControl: { held: swapHeld, contradictionsWhenSwapped: sw.total.contradict, agreementsWhenSwapped: sw.total.agree },
    perDoc,
    perEntry: j.perEntry,
    negativeControlStatus: neg.status,
    rateHeaders: client.rate,
    coverage: `events listed ${listed} over ${days.length} day(s) (first page of each, limit 100), finished ${finished}, usable (both team ids) ${finished - noTeamIds}${noTeamIds ? `, ${noTeamIds} finished without both team ids left out` : ''}; `
      + `${leaguesChosen.length} league(s) chosen; documents read ${read.length} of ${sample.length} asked (200 and about the event); ${perTeam.teams} team(s), ${perTeam.min} to ${perTeam.max} documents each (median ${perTeam.median}); `
      + `${j.entries} unavailable entries, ${j.entries - j.total.undetermined - j.total.both} determined (${j.total.agree} agree, ${j.total.contradict} contradict), ${j.total.both} seen for both teams, ${j.total.undetermined} never seen elsewhere; `
      + `${client.calls} calls of the budget ${budget}`,
    failures,
  }
}

function teamsPerDoc(read) {
  const count = new Map()
  for (const d of read) for (const s of SIDES) { const t = d.body?.lineups?.[s]?.team_id; if (t != null) count.set(str(t), (count.get(str(t)) ?? 0) + 1) }
  const v = [...count.values()].sort((a, b) => a - b)
  return { teams: v.length, min: v[0] ?? 0, max: v[v.length - 1] ?? 0, median: v.length ? v[Math.floor(v.length / 2)] : 0 }
}

/** A run with any failed control or an UNMEASURED verdict exits 1; the evidence is written first either way. REFUTED is a finding, not a failure of the probe. */
export const exitCode = (o) => (o.failures.length ? 1 : 0)

export function report(o) {
  const L = []
  const p = (s) => L.push(s)
  p(`bsd-unavailable-orientation ${o.ranAt}`)
  p(`VERDICT: ${o.verdict} (thresholds: ${o.thresholds.MIN_DOCS} documents, ${o.thresholds.MIN_AGREE} agreeing entries, ${o.thresholds.MIN_AGREE_PER_SIDE} on each side, 0 contradictions, 0 swapped lineups)`)
  p(o.coverage)
  p(`negative control HTTP ${o.negativeControlStatus}; rate headers ${JSON.stringify(o.rateHeaders)}`)
  p(`lists: ${o.lists.map((l) => `${l.day} HTTP ${l.status} ${l.rows} rows${l.more_pages ? ' (more pages not read)' : ''}`).join('; ')}`)
  p(`leagues: ${JSON.stringify(o.leaguesChosen)}`)
  p(`premise A, lineups orientation (lineups.home.team_id = the event's home_team_id): ${JSON.stringify(o.lineupsOrientation)}`)
  p(`premise B, unavailable orientation: total ${o.entries.total}; agree ${o.entries.agree}, contradict ${o.entries.contradict}, both ${o.entries.both}, undetermined ${o.entries.undetermined}; home ${JSON.stringify(o.entries.bySide.home)}; away ${JSON.stringify(o.entries.bySide.away)}; entries with no player id ${o.entries.withoutPlayerId}`)
  p(`swap control: ${o.swapControl.held ? 'held' : 'BROKEN'} (swapped: ${o.swapControl.contradictionsWhenSwapped} contradictions, ${o.swapControl.agreementsWhenSwapped} agreements)`)
  p('')
  p(o.failures.length ? `FAIL: ${o.failures.join(' ; ')}` : 'controls held')
  return L.join('\n')
}

// ---- self-test --------------------------------------------------------------------------------------------------------------------------------------------------------------

const SENTINEL_NAME = 'SENTINEL_PLAYER_NAME'

// Twelve events over four teams (each team plays six). Team T's squad is T*100+1..14 in every document; player T*100+20 is on the bench of a team's LAST game only, and is listed as
// unavailable in the five before it (so every such entry has other documents that show him, and they are the right team's).
const PAIRS = [[1, 2], [3, 4], [3, 1], [2, 4], [2, 3], [4, 1], [1, 2], [3, 4], [1, 3], [4, 2], [2, 3], [1, 4]]
const gamesOf = (t) => PAIRS.map((p, i) => [p, i]).filter(([p]) => p.includes(t)).map(([, i]) => i)
const squad = (t) => Array.from({ length: 14 }, (_, k) => ({ id: t * 100 + k + 1, name: SENTINEL_NAME, short_name: 'S', position: 'M', jersey_number: k + 1, ai_score: 1 }))

export function world({ unavail, swapDoc = () => false, dropTeamIds = false, sparse = false } = {}) {
  const listRows = PAIRS.map(([h, a], i) => ({
    id: 5000 + i, league_id: 10, status: 'finished', event_date: `2026-12-${String(10 + i).padStart(2, '0')}T20:00:00+00:00`,
    ...(dropTeamIds ? {} : { home_team_id: h, away_team_id: a }),
  }))
  const lineups = {}
  PAIRS.forEach(([h, a], i) => {
    const mk = (t) => {
      const last = gamesOf(t)[gamesOf(t).length - 1] === i
      return { team_id: t, team_name: 'T', formation: '4-4-2', confidence: 1, players: squad(t).slice(0, 11), substitutes: [...squad(t).slice(11), ...(last ? [{ id: t * 100 + 20, name: SENTINEL_NAME, short_name: 'S' }] : [])] }
    }
    const out = (t) => (gamesOf(t).indexOf(i) < gamesOf(t).length - 1 ? [{ id: t * 100 + 20, name: SENTINEL_NAME, short_name: 'S', status: 'injured', reason: null }] : [])
    const home = mk(h)
    const away = mk(a)
    const uh = unavail ? unavail(i, 'home', h, a) : out(h)
    const ua = unavail ? unavail(i, 'away', a, h) : out(a)
    lineups[5000 + i] = {
      event_id: 5000 + i, lineup_status: 'confirmed', beta: false, updated_at: 'x',
      lineups: swapDoc(i) ? { home: { ...away }, away: { ...home } } : { home, away },
      unavailable_players: sparse ? { home: [], away: [] } : { home: uh, away: ua },
    }
  })
  return { listRows, lineups }
}

function fakeFetch({ listRows, lineups, calls = [], listFor = () => null }) {
  const impl = async (url) => {
    calls.push(String(url))
    const u = new URL(String(url))
    const res = (status, body) => ({ status, text: async () => JSON.stringify(body), headers: new Map() })
    if (u.pathname === '/api/v2/events/') {
      const day = u.searchParams.get('date_from')
      return res(200, { results: listFor(day) ?? (day === '2026-12-16' ? listRows : []) })
    }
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
  const q = { back: 0, leagues: 4, docs: 57, gapMs: 0 }
  const run = (w, extra = {}) => live('t', { ...q, now: fixed, fetchImpl: fakeFetch(w), ...extra })

  const good = await run(world())
  row('O1 a world where every key says its own team: HOLDS, 20 agreeing entries (5 per team), on both sides, 0 contradictions', good.verdict === 'HOLDS' && good.entries.agree === 20 && good.entries.bySide.home.agree + good.entries.bySide.away.agree === 20 && good.entries.bySide.home.agree >= 2 && good.entries.bySide.away.agree >= 2 && good.entries.contradict === 0 && good.failures.length === 0, JSON.stringify([good.verdict, good.entries, good.failures]))
  row('O2 the lineups orientation is counted per document and all 12 agree', good.lineupsOrientation.agree === 12 && good.lineupsOrientation.swapped === 0, JSON.stringify(good.lineupsOrientation))
  row('O3 the swap control holds on a good world (20 agreements become 20 contradictions)', good.swapControl.held && good.swapControl.contradictionsWhenSwapped === 20 && good.swapControl.agreementsWhenSwapped === 0, JSON.stringify(good.swapControl))

  // Premise B refuted: team 1's player listed under the AWAY key of an event team 1 plays at home.
  const wrongSide = await run(world({ unavail: (i, side, own, opp) => (i === 0 && side === 'away' ? [{ id: 120, name: SENTINEL_NAME, status: 'injured', reason: null }] : gamesOf(own).indexOf(i) < gamesOf(own).length - 1 ? [{ id: own * 100 + 20, name: SENTINEL_NAME, status: 'injured', reason: null }] : []) }))
  row('O4 a player of the home team listed under the away key is a contradiction, and the verdict is REFUTED', wrongSide.verdict === 'REFUTED' && wrongSide.entries.contradict === 1 && wrongSide.failures.length === 0, JSON.stringify([wrongSide.verdict, wrongSide.entries.contradict, wrongSide.failures]))
  // Premise A refuted: one document's lineups sides exchanged.
  const swapped = await run(world({ swapDoc: (i) => i === 2 }))
  row('O5 a lineups document whose home and away team ids are the event\'s exchanged is REFUTED on premise A', swapped.verdict === 'REFUTED' && swapped.lineupsOrientation.swapped === 1, JSON.stringify([swapped.verdict, swapped.lineupsOrientation]))
  // A third team's ids on a document: 'other'.
  const other = await run(world())
  const otherW = world(); otherW.lineups[5001].lineups.home.team_id = 99
  const otherR = await run(otherW)
  row('O6 a lineups document naming a team that is not the event\'s is "other" and REFUTES', otherR.verdict === 'REFUTED' && otherR.lineupsOrientation.other === 1 && other.verdict === 'HOLDS', JSON.stringify(otherR.lineupsOrientation))
  const otherAway = world(); otherAway.lineups[5000].lineups.away.team_id = 99
  const otherAwayR = await run(otherAway)
  const otherBoth = world(); otherBoth.lineups[5000].lineups.home.team_id = 2; otherBoth.lineups[5000].lineups.away.team_id = 99
  const otherBothR = await run(otherBoth)
  row('O6b a lineups document whose home id is right and whose away id is not the event\'s (or whose home id is the event\'s AWAY and its away id is nobody\'s) is "other", not agree and not swapped', otherAwayR.lineupsOrientation.other === 1 && otherAwayR.lineupsOrientation.agree === 11 && otherBothR.lineupsOrientation.other === 1 && otherBothR.lineupsOrientation.swapped === 0 && otherAwayR.verdict === 'REFUTED' && otherBothR.verdict === 'REFUTED', JSON.stringify([otherAwayR.lineupsOrientation, otherBothR.lineupsOrientation]))
  const missingW = world(); delete missingW.lineups[5003].lineups.away.team_id
  const missingR = await run(missingW)
  row('O7 a lineups document with no team id is "missing": not a refutation, and never enough for HOLDS', missingR.lineupsOrientation.missing === 1 && missingR.verdict === 'UNMEASURED' && missingR.failures.some((f) => /UNMEASURED/.test(f)), JSON.stringify([missingR.verdict, missingR.lineupsOrientation]))

  // Not enough evidence is UNMEASURED and a failed run, never HOLDS.
  const sparse = await run(world({ sparse: true }))
  row('O8 no unavailable entry at all: UNMEASURED, the run fails and says what was missing', sparse.verdict === 'UNMEASURED' && sparse.entries.total === 0 && sparse.failures.some((f) => /UNMEASURED: 12 document\(s\)/.test(f)) && exitCode(sparse) === 1, JSON.stringify([sparse.verdict, sparse.failures]))
  const few = await run(world({ unavail: (i, side, own) => (i === 0 || i === 1) ? [{ id: own * 100 + 20, name: SENTINEL_NAME, status: 'injured', reason: null }] : [] }))
  row('O9 four agreeing entries (below the five required): UNMEASURED', few.entries.agree === 4 && few.verdict === 'UNMEASURED', JSON.stringify([few.entries.agree, few.verdict]))
  const homeOnly = await run(world({ unavail: (i, side, own) => (side === 'home' && gamesOf(own).indexOf(i) < gamesOf(own).length - 1 ? [{ id: own * 100 + 20, name: SENTINEL_NAME, status: 'injured', reason: null }] : []) }))
  row('O10 enough agreeing entries but all on the home side: UNMEASURED (each side needs two)', homeOnly.entries.agree >= MIN_AGREE && homeOnly.entries.bySide.away.agree === 0 && homeOnly.verdict === 'UNMEASURED', JSON.stringify([homeOnly.entries.agree, homeOnly.entries.bySide, homeOnly.verdict]))
  const awayOnly = await run(world({ unavail: (i, side, own) => (side === 'away' && gamesOf(own).indexOf(i) < gamesOf(own).length - 1 ? [{ id: own * 100 + 20, name: SENTINEL_NAME, status: 'injured', reason: null }] : []) }))
  row('O10b enough agreeing entries but all on the away side: UNMEASURED', awayOnly.entries.agree >= MIN_AGREE && awayOnly.entries.bySide.home.agree === 0 && awayOnly.verdict === 'UNMEASURED', JSON.stringify([awayOnly.entries.agree, awayOnly.entries.bySide, awayOnly.verdict]))
  const oneAway = await run(world({ unavail: (i, side, own) => ((side === 'home' || i === 0) && gamesOf(own).indexOf(i) < gamesOf(own).length - 1 ? [{ id: own * 100 + 20, name: SENTINEL_NAME, status: 'injured', reason: null }] : []) }))
  row('O10c one agreeing entry on a side (two required) with plenty on the other: UNMEASURED', oneAway.entries.bySide.away.agree === 1 && oneAway.entries.bySide.home.agree >= MIN_AGREE && oneAway.verdict === 'UNMEASURED', JSON.stringify([oneAway.entries.bySide, oneAway.verdict]))
  const nine = await run(world(), { docs: 9 })
  row('O11b nine documents (ten required): UNMEASURED; ten HOLDS', nine.verdict === 'UNMEASURED' && nine.perDoc.length === 9 && (await run(world(), { docs: 10 })).verdict === 'HOLDS', JSON.stringify([nine.verdict, nine.perDoc.length]))
  const fewDocs = await run(world(), { docs: 5 })
  row('O11 fewer than ten documents: UNMEASURED however good they are', fewDocs.verdict === 'UNMEASURED' && fewDocs.perDoc.length === 5, JSON.stringify([fewDocs.verdict, fewDocs.perDoc.length]))

  // The evidence rules.
  const oneDocOnly = await run(world({ unavail: (i, side, own) => (i === 0 && side === 'home' ? [{ id: 199, name: SENTINEL_NAME, status: 'injured', reason: null }] : []) }))
  row('O12 a player nobody else shows is undetermined and counts for nothing (and the coverage says so: 0 determined of 1)', oneDocOnly.entries.undetermined === 1 && oneDocOnly.entries.agree === 0 && /1 unavailable entries, 0 determined \(0 agree, 0 contradict\), 0 seen for both teams, 1 never seen elsewhere/.test(oneDocOnly.coverage), oneDocOnly.coverage)
  const weird = world(); weird.lineups[5000].unavailable_players = null; weird.lineups[5001].unavailable_players = []; weird.lineups[5002].unavailable_players = { home: null, away: 'x' }
  const weirdR = await run(weird)
  row('O12b a document whose unavailable_players is null, an array, or whose sides are not lists is read without a throw and its entries are not counted', weirdR.verdict === 'HOLDS' && weirdR.failures.length === 0 && weirdR.perDoc.length === 12, JSON.stringify([weirdR.verdict, weirdR.failures]))
    const bothW2 = world({ sparse: true }); bothW2.lineups[5000].unavailable_players.home = [{ id: 101, name: SENTINEL_NAME }]; bothW2.lineups[5003].lineups.home.players.push({ id: 101 })
  const bothR = await run(bothW2)
  row('O13 a player of the home team seen in the home team\'s other documents and in the other team\'s is "both", not an agreement', bothR.entries.both === 1 && bothR.entries.agree === 0, JSON.stringify(bothR.entries))
  const selfEvidence = world({ sparse: true }); selfEvidence.lineups[5000].unavailable_players.home = [{ id: 777, name: SENTINEL_NAME }]; selfEvidence.lineups[5000].lineups.home.players.push({ id: 777 })
  const selfR = await run(selfEvidence)
  row('O14 a document is never evidence for its own entry (the player in the same document\'s XI stays undetermined)', selfR.entries.undetermined === 1 && selfR.entries.agree === 0, JSON.stringify(selfR.entries))
  const noId = world({ sparse: true }); noId.lineups[5000].unavailable_players.home = [{ name: SENTINEL_NAME, status: 'injured' }, null]
  const noIdR = await run(noId)
  row('O15 an entry with no player id (or not an object) is counted as such and as undetermined', noIdR.entries.withoutPlayerId === 2 && noIdR.entries.undetermined === 2, JSON.stringify(noIdR.entries))

  // The sampling.
  const noTeams = await run(world({ dropTeamIds: true }))
  row('O16 list rows with no team ids are counted, left out, and named in the coverage; nothing is sampled', noTeams.perDoc.length === 0 && /12 finished without both team ids left out/.test(noTeams.coverage) && noTeams.failures.some((f) => /no event was sampled/.test(f)), noTeams.coverage)
  const lg = pickLeagues([
    ...[1, 2, 3, 4, 5, 6].map((i) => ({ id: i, league: 'A', home: i % 3 + 1, away: (i + 1) % 3 + 4, date: 'd' })),
    { id: 20, league: 'B', home: 31, away: 32, date: 'd' }, { id: 21, league: 'B', home: 32, away: 31, date: 'd' }, { id: 22, league: 'B', home: 31, away: 32, date: 'd' },
    { id: 30, league: 'C', home: 41, away: 42, date: 'd' },
  ], 2)
  row('O17 leagues are ranked by documents per team, not by size, and cut at n', lg.map((g) => g.league).join(',') === 'B,A' && lg[0].perTeam === 3, JSON.stringify(lg.map((g) => [g.league, g.perTeam])))
  const picked = pickDocs([
    { id: 1, league: 'A', home: 1, away: 2, date: '2026-12-01' }, { id: 2, league: 'A', home: 2, away: 1, date: '2026-12-09' }, { id: 3, league: 'A', home: 1, away: 2, date: '2026-12-05' },
  ], { leagues: 1, docs: 2 })
  row('O18 within a league the most recent events come first, and the cap is respected', picked.sample.map((e) => e.id).join(',') === '2,3', JSON.stringify(picked.sample))
  const dup = finishedRows([{ id: 1, status: 'finished', home_team_id: 1, away_team_id: 2 }, { id: 1, status: 'finished', home_team_id: 1, away_team_id: 2 }, { id: 2, status: 'notstarted', home_team_id: 1, away_team_id: 2 }, { id: 3, status: 'Finished', home_team_id: 1 }, { status: 'finished' }])
  row('O19 an event listed twice counts once; an unfinished one and one with a missing team id and one with no id are not usable', dup.usable.length === 1 && dup.finished === 2 && dup.noTeamIds === 1 && dup.listed === 3, JSON.stringify(dup))

  // The controls.
  const wrongDoc = world(); for (const k of Object.keys(wrongDoc.lineups)) wrongDoc.lineups[k].event_id = 7
  const wrongR = await run(wrongDoc)
  row('O20 an answer about another event fails the positive control and is named', wrongR.failures.some((f) => /positive control/.test(f)) && wrongR.failures.some((f) => /another event/.test(f)) && wrongR.perDoc.every((p) => p.orientation === null && p.aboutThisEvent === false) && wrongR.entries.total === 0, JSON.stringify(wrongR.failures))
  const open = await run(world(), { fetchImpl: async (url) => { const r = await fakeFetch(world())(url); return String(url).includes('/events/999999999/') ? { status: 200, text: async () => JSON.stringify({ event_id: 999999999 }), headers: new Map() } : r } })
  row('O21 a nonexistent event that answers 200 fails the negative control', open.failures.some((f) => /negative control/.test(f)), JSON.stringify(open.failures))
  const exact = await live('t', { ...q, docs: 12, budget: 14, now: fixed, fetchImpl: fakeFetch(world()) })
  const short = fakeFetch(world())
  let shortThrew = false
  try { await live('t', { ...q, docs: 12, budget: 13, now: fixed, fetchImpl: short }) } catch (err) { shortThrew = /exceed the budget/.test(String(err)) }
  row('O22b the plan counts the days, the documents and the control: 14 calls fit a budget of 14 and not one of 13', exact.perDoc.length === 12 && /14 calls of the budget 14/.test(exact.coverage) && shortThrew && short.calls.length === 0, exact.coverage)
  const over = fakeFetch(world())
  let threw = false
  try { await live('t', { ...q, back: 40, docs: 57, now: fixed, fetchImpl: over }) } catch (err) { threw = /exceed the budget/.test(String(err)) }
  row('O22 a plan over the budget throws before one call is made', threw && over.calls.length === 0, String(over.calls.length))
  const nolist = await live('t', { ...q, now: fixed, fetchImpl: async () => ({ status: 500, text: async () => '{}', headers: new Map() }) })
  row('O23 a list that does not answer is a named failure and nothing is read', nolist.failures.some((f) => /events list/.test(f)) && nolist.failures.some((f) => /no event was sampled/.test(f)) && nolist.perDoc.length === 0, JSON.stringify(nolist.failures))

  // The swap control can fail: a judge that reads "seen for either team" breaks it.
  const sw = judge(good.perDoc.length ? Object.entries(world().lineups).map(([id, body]) => ({ eventId: id, body })) : [], new Map(world().listRows.map((r) => [str(r.id), { id: r.id, home: r.home_team_id, away: r.away_team_id }])), { swap: true })
  row('O24 judged with the teams exchanged, the 20 agreements are 20 contradictions', sw.total.contradict === 20 && sw.total.agree === 0, JSON.stringify(sw.total))

  const j0 = { total: { agree: 3, contradict: 1, both: 2, undetermined: 4 } }
  const s0 = { total: { agree: 1, contradict: 3, both: 2, undetermined: 4 } }
  const lopsided = await run(world(), { judgeFn: (d, e, o) => { const r = judge(d, e, o); if (o?.swap) r.total.contradict++; return r } })
  row('O24a a judge that does not turn agreements into contradictions when the teams are exchanged breaks the swap control, and the run says so', lopsided.swapControl.held === false && lopsided.failures.some((f) => /swap control/.test(f)) && exitCode(lopsided) === 1, JSON.stringify([lopsided.swapControl, lopsided.failures]))
  row('O24b the swap control reads the four counts: it holds on a mirror image and fails when any one count differs', swapHolds(j0, s0) && !swapHolds(j0, { total: { ...s0.total, contradict: 2 } }) && !swapHolds(j0, { total: { ...s0.total, agree: 2 } }) && !swapHolds(j0, { total: { ...s0.total, both: 3 } }) && !swapHolds(j0, { total: { ...s0.total, undetermined: 5 } }), '')

  // What is written.
  const text = JSON.stringify(good) + report(good)
  row('O25 the artifact and the report carry no player name and no player id of the world (sentinel name, ids 120..420)', !text.includes(SENTINEL_NAME) && !/"id":\s*[1-4]20/.test(text) && !/\b[1-4]20\b/.test(report(good)), '')
  row('O26 the coverage prints its denominators (events listed, finished, usable, documents read of asked, teams, entries determined, calls of the budget)', /events listed 12 over 1 day\(s\)/.test(good.coverage) && /documents read 12 of 12 asked/.test(good.coverage) && /4 team\(s\), 6 to 6 documents each/.test(good.coverage) && /20 unavailable entries, 20 determined \(20 agree, 0 contradict\)/.test(good.coverage) && /calls of the budget 80/.test(good.coverage), good.coverage)
  row('O27 a clean run exits 0, UNMEASURED or a failed control exits 1, and REFUTED alone (no failed control) exits 0 with the finding in the report', exitCode(good) === 0 && exitCode(sparse) === 1 && exitCode(wrongSide) === 0 && /VERDICT: REFUTED/.test(report(wrongSide)), '')
  let bad = 0
  for (const a of ['--back=-1', '--back=101', '--back=2.5', '--back=abc']) { try { intArg([a], 'back', 5) } catch { bad++ } }
  row('O28 an argument that is not an integer from 0 to 100 is refused, a missing one takes the default, a valid one is read', bad === 4 && intArg([], 'back', 5) === 5 && intArg(['--back=0'], 'back', 5) === 0 && intArg(['--docs=7', '--back=9'], 'back', 5) === 9, '')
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
    const o = await live(token, { back: intArg(args, 'back', DEFAULTS.back), leagues: intArg(args, 'leagues', DEFAULTS.leagues), docs: intArg(args, 'docs', DEFAULTS.docs), gapMs: intArg(args, 'gap', DEFAULTS.gapMs) })
    const text = report(o)
    console.log(text)
    if (outBase) { writeFileSync(`${outBase}.json`, JSON.stringify(o, null, 1)); writeFileSync(`${outBase}.txt`, `${text}\n`) }
    process.exit(exitCode(o))
  }
  console.error('usage: --self-test | --live [--back=N --leagues=N --docs=N --gap=MS] [--out BASE]')
  process.exit(2)
}
