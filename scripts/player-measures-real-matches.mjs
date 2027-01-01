// player-measures-real-matches.mjs: player plan step 2's done condition, on real matches (field-laboratory docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md, step 2:
// "Done when laboratory and relay give the same numbers on real matches"; owner, 2026-12-31: "Start step 2, store last season's start as unknown").
//
// WHAT IT READS. The 22 finished matches step 1 read (outbox/bsd-player-numbers-20261231T224927Z.json: one of this season and one of last in each of the relay's 11
// competitions). For each it asks the provider four things, player-stats/, stats/, lineups/ and incidents/, and runs scripts/player-measures.mjs on them: the one
// definition of each player measure, built in the laboratory and carried here byte for byte. READS ONLY: nothing is written anywhere but this run's two files.
//
// WHAT IT SHOWS, in counts:
//   1. the laboratory's copy of the definition and the relay's are the same bytes, and give the same numbers for every player of every match (--lab DIR);
//   2. each measure's values, known and unknown by reason, by season, with the measures the safeguard turned unknown;
//   3. the definition beside the relay's own reader (src/gio-r2-depth.js parsePlayerMatchLine): start, goals, cards and minutes for every player the reader answers for;
//   4. the definition's shot figures (the relay's src/shot-figures.js over the shot list) beside the provider's own per-player numbers, and beside the team totals;
//   5. the position list beside the team sheet's positions; what the match events and the rows carry (ids, full-time marks, shootouts, managers' cards, minutes).
// Only (1) can fail the run, with an unread match, a refusal or a negative control that answers with rows. The rest are findings, and the step's record reads them.
// An answer of 404 is a finding too (the provider does not hold that part of that match): the definition is handed nothing for it and says which values it cannot give.
//
// THE COMMITTED FILES hold counts, per-side totals of one match and reason words. No player's row, id or name is written (the provider's terms on its player numbers
// are the owner's to read before step 3 of the plan).
//
// Usage: node scripts/player-measures-real-matches.mjs --self-test
//        BSD_API_TOKEN=... node scripts/player-measures-real-matches.mjs --live --lab DIR [--out BASE]
// Its on-purpose breaks: node scripts/mutate-player-measures-real-matches.mjs
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, appendFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { makeClient, Refused } from './bsd-player-numbers-probe.mjs'
import { measuresOfMatch, VALUE_NAMES, WHY } from './player-measures.mjs'
import { countsAsShot, isOnTarget, countShotmap } from '../src/shot-figures.js'
import { parsePlayerMatchLine } from '../src/gio-r2-depth.js'

export const EVIDENCE = 'outbox/bsd-player-numbers-20261231T224927Z.json'
export const EXPECTED_MATCHES = 22
export const PARTS = [['playerStats', 'player-stats'], ['stats', 'stats'], ['lineups', 'lineups'], ['incidents', 'incidents']]
export const CALL_BUDGET = 96 // 22 matches x 4 + 1 control = 89; the 97th call throws and is not made
export const SHOT_RULES = { countsAsShot, isOnTarget }

const HERE = dirname(fileURLToPath(import.meta.url))
const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o }
const idOf = v => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null }
const norm = s => String(s ?? '').trim().toLowerCase()
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

/** Step 1's 22 matches: this season's and last season's of each competition. */
export function matchesOf(evidence) {
  const out = []
  for (const [slug, L] of Object.entries(evidence?.perLeague ?? {})) {
    for (const [season, ev] of [['this', L?.current], ['last', L?.previous]]) {
      if (!ev || idOf(ev.id) === null) continue
      out.push({ slug, season, id: idOf(ev.id), date: String(ev.date ?? '').slice(0, 10), homeTeamId: ev.home_team_id, awayTeamId: ev.away_team_id, hasXg: typeof ev.has_xg === 'boolean' ? ev.has_xg : null })
    }
  }
  return out
}

/** What the definition is handed for one match. Last season's start is unknown by the owner's ruling; `asRuled: false` shows what the sheet itself would give. */
export const inputOf = (match, bodies, asRuled = true) => ({
  final: true, homeTeamId: match.homeTeamId, awayTeamId: match.awayTeamId, hasXg: match.hasXg, startUnknownByRuling: asRuled && match.season === 'last',
  playerStats: bodies.playerStats, stats: bodies.stats, lineups: bodies.lineups, incidents: bodies.incidents,
})

/** Each of the fifteen values: how many players have it, and how many do not, by reason. */
export function valueTally(players) {
  const out = {}
  for (const k of VALUE_NAMES) {
    const t = { known: 0, unknown: {} }
    for (const p of players) { if (p[k].unknown === null) t.known++; else bump(t.unknown, p[k].unknown) }
    out[k] = t
  }
  return out
}

/** The definition beside the relay's reader, for every player line. `players` is the definition's answer with the sheet read as it is. */
export function againstReader(match, bodies, players, readAt = '2026-12-31T23:59:59Z') {
  const three = () => ({ same: 0, different: 0, definitionUnknown: 0 })
  const t = { asked: 0, answered: 0, refused: {}, start: { ...three(), readerSaysAbsent: 0 }, goals: three(), booked: three(), sentOff: three(),
    minutes: { same: 0, within1: 0, within5: 0, further: 0, definitionUnknown: 0, maxGap: 0, rowMore: 0, readerMore: 0 } }
  for (const p of players) {
    t.asked++
    const r = parsePlayerMatchLine({ day: match.date, playerId: p.playerId, side: p.side ?? undefined, lineups: bodies.lineups, incidents: bodies.incidents, fetchedAt: readAt })
    if (!r.ok) { bump(t.refused, r.reason); continue }
    t.answered++
    const L = r.line
    const judge = (tally, cell, mine, theirs) => { if (cell.unknown !== null) tally.definitionUnknown++; else if (mine === theirs) tally.same++; else tally.different++ }
    if (L.part === 'absent') t.start.readerSaysAbsent++
    else judge(t.start, p.start, p.start.value, L.part === 'started')
    judge(t.goals, p.goal, p.goal.value, L.goals)
    const cards = p.yellow.unknown !== null ? p.yellow : p.red
    judge(t.booked, cards, p.yellow.value + p.red.value > 0, L.booked)
    judge(t.sentOff, p.red, p.red.value === 1, L.sentOff)
    if (p.minutes.unknown !== null) { t.minutes.definitionUnknown++; continue }
    const gap = p.minutes.value - L.minutes
    const size = Math.abs(gap)
    if (size === 0) t.minutes.same++; else if (size <= 1) t.minutes.within1++; else if (size <= 5) t.minutes.within5++; else t.minutes.further++
    if (gap > 0) t.minutes.rowMore++
    if (gap < 0) t.minutes.readerMore++
    t.minutes.maxGap = Math.max(t.minutes.maxGap, size)
  }
  return t
}

const rowsById = bodies => {
  const by = new Map()
  for (const row of Array.isArray(bodies.playerStats?.player_stats) ? bodies.playerStats.player_stats : []) {
    const id = idOf(row?.player_id)
    if (id !== null) by.set(id, [...(by.get(id) ?? []), row])
  }
  return by
}

/** The shot list's own facts, its side totals beside the team's, and each player's figures beside his row's. */
export function shotFacts(bodies, players) {
  const list = bodies.stats?.shotmap
  const three = () => ({ same: 0, different: 0, definitionUnknown: 0, rowUnknown: 0 })
  const t = { list: Array.isArray(list), entries: null, counted: null, withPlayerId: null, withSide: null, withXg: null, sides: null, team: null, sidesSameAsTeam: null,
    perPlayer: { shot: three(), onTarget: three(), xg: { within005: 0, within05: 0, further: 0, definitionUnknown: 0, rowUnknown: 0, maxGap: 0 } } }
  if (t.list) {
    const counted = list.filter(countsAsShot)
    const c = countShotmap(list)
    Object.assign(t, { entries: list.length, counted: counted.length, withPlayerId: counted.filter(s => idOf(s?.player_id) !== null).length,
      withSide: counted.filter(s => typeof s?.home === 'boolean').length, withXg: counted.filter(s => num(s?.xg) !== null).length,
      sides: { shots: [c.home.shots, c.away.shots], onTarget: [c.home.onTarget, c.away.onTarget] } })
  }
  const team = bodies.stats?.stats
  if (team && typeof team === 'object') t.team = { shots: [num(team.home?.total_shots), num(team.away?.total_shots)], onTarget: [num(team.home?.shots_on_target), num(team.away?.shots_on_target)] }
  const same = (a, b) => a[0] === b[0] && a[1] === b[1]
  if (t.sides && t.team) t.sidesSameAsTeam = { shots: same(t.sides.shots, t.team.shots), onTarget: same(t.sides.onTarget, t.team.onTarget) }
  const by = rowsById(bodies)
  for (const p of players) {
    const mine = by.get(p.playerId) ?? []
    const row = mine.length === 1 ? mine[0] : null
    for (const [value, key] of [['shot', 'total_shots'], ['onTarget', 'shots_on_target']]) {
      const tally = t.perPlayer[value]
      const theirs = row ? num(row[key]) : null
      if (p[value].unknown !== null) tally.definitionUnknown++; else if (theirs === null) tally.rowUnknown++; else if (p[value].value === theirs) tally.same++; else tally.different++
    }
    const x = t.perPlayer.xg
    const theirs = row ? num(row.expected_goals) : null
    if (p.xg.unknown !== null) x.definitionUnknown++
    else if (theirs === null) x.rowUnknown++
    else {
      const gap = Math.abs(p.xg.value - theirs)
      if (gap <= 0.005) x.within005++; else if (gap <= 0.05) x.within05++; else x.further++
      x.maxGap = Math.max(x.maxGap, Math.round(gap * 1000) / 1000)
    }
  }
  return t
}

const sheetEntries = bodies => ['home', 'away'].flatMap(k => {
  const s = bodies.lineups?.lineups?.[k] ?? bodies.lineups?.[k]
  return [...(Array.isArray(s?.players) ? s.players : []), ...(Array.isArray(s?.substitutes) ? s.substitutes : [])]
})

/** The position list's position beside the team sheet's, for every player the sheet carries by id. `pairs` holds position letters only. */
export function positionFacts(bodies, players) {
  const t = { same: 0, different: 0, definitionUnknown: 0, notOnSheetById: 0, pairs: {} }
  const entries = sheetEntries(bodies)
  for (const p of players) {
    const mine = entries.filter(e => idOf(e?.id) === p.playerId)
    if (mine.length !== 1) { t.notOnSheetById++; continue }
    if (p.position.unknown !== null) { t.definitionUnknown++; continue }
    const sheet = String(mine[0].position ?? '').trim().toUpperCase()
    if (sheet === p.position.value) t.same++; else { t.different++; bump(t.pairs, `list ${p.position.value}, sheet ${sheet || 'none'}`) }
  }
  return t
}

/** What the match events carry. */
export function eventFacts(bodies) {
  const raw = bodies.incidents?.incidents
  const decoded = Array.isArray(raw)
  const list = decoded ? raw : []
  const of = type => list.filter(e => norm(e?.type) === type)
  const kinds = (xs, key) => xs.reduce((o, e) => bump(o, String(e?.[key] ?? 'none')), {})
  const period = text => list.some(e => norm(e?.type) === 'period' && String(e?.text ?? '').trim().toUpperCase() === text && e?.is_live !== true)
  const goals = of('goal'), cards = of('card'), subs = of('substitution')
  return {
    decoded, entries: list.length,
    goals: { n: goals.length, kinds: kinds(goals, 'goal_type'), withoutPlayerId: goals.filter(e => norm(e?.goal_type) !== 'owngoal' && idOf(e?.player_id) === null).length, withoutSide: goals.filter(e => typeof e?.is_home !== 'boolean').length },
    cards: { n: cards.length, kinds: kinds(cards, 'card_type'), toManagers: cards.filter(e => e?.is_manager === true).length, withoutPlayerId: cards.filter(e => e?.is_manager !== true && idOf(e?.player_id) === null).length },
    substitutions: { n: subs.length, inWithoutId: subs.filter(e => idOf(e?.player_in_id) === null).length, outWithoutId: subs.filter(e => idOf(e?.player_out_id) === null).length },
    fullTimeMark: period('FT'), shootoutPeriod: period('PEN'),
  }
}

/** What the rows' minutes are, and what the team sheet is. `maxMinutes` is the largest any row carries: 90, or more if added time is counted. */
export function rowAndSheetFacts(bodies) {
  const rows = Array.isArray(bodies.playerStats?.player_stats) ? bodies.playerStats.player_stats : []
  const minutes = { none: 0, zero: 0, above: 0, notWhole: 0 }
  let maxMinutes = null
  for (const r of rows) {
    const v = num(r?.minutes_played)
    if (v === null) { minutes.none++; continue }
    if (v === 0) minutes.zero++; else minutes.above++
    if (!Number.isInteger(v)) minutes.notWhole++
    maxMinutes = Math.max(maxMinutes ?? 0, v)
  }
  const entries = sheetEntries(bodies)
  const status = norm(bodies.lineups?.lineup_status ?? bodies.lineups?.status)
  return { rows: rows.length, minutes, maxMinutes, sheet: { confirmed: status === 'confirmed' || bodies.lineups?.confirmed === true, entries: entries.length, withoutId: entries.filter(e => idOf(e?.id) === null).length } }
}

/** One match: the definition's answer, as it would be stored, and everything it is set beside. `lab` is the laboratory's copy of the definition, or null. */
export function readOne(match, bodies, lab = null, readAt = undefined) {
  const stored = measuresOfMatch(inputOf(match, bodies), SHOT_RULES)
  if (!stored.ok) return { ok: false, reason: stored.reason }
  const asSheet = match.season === 'last' ? measuresOfMatch(inputOf(match, bodies, false), SHOT_RULES) : stored
  return {
    ok: true, players: stored.players.length, sides: stored.players.reduce((o, p) => bump(o, p.side ?? 'none'), { home: 0, away: 0, none: 0 }), notes: stored.notes,
    sameAsLab: lab ? JSON.stringify(lab.measuresOfMatch(inputOf(match, bodies), SHOT_RULES)) === JSON.stringify(stored) : null,
    values: valueTally(stored.players),
    startAsTheSheetGivesIt: valueTally(asSheet.players).start,
    reader: againstReader(match, bodies, asSheet.players, readAt),
    shots: shotFacts(bodies, stored.players),
    position: positionFacts(bodies, stored.players),
    events: eventFacts(bodies),
    ...rowAndSheetFacts(bodies),
  }
}

/** Counts added up over matches: numbers add, true and false are counted, `max...` keeps the largest, lists and words are left out. */
export function addUp(records) {
  const into = (total, rec) => {
    for (const [k, v] of Object.entries(rec ?? {})) {
      if (typeof v === 'number') total[k] = /^max/.test(k) ? Math.max(total[k] ?? 0, v) : (total[k] ?? 0) + v
      else if (typeof v === 'boolean') { total[k] = total[k] ?? { yes: 0, no: 0 }; total[k][v ? 'yes' : 'no']++ }
      else if (v && typeof v === 'object' && !Array.isArray(v)) { total[k] = total[k] ?? {}; into(total[k], v) }
    }
    return total
  }
  return records.reduce(into, {})
}

/** The laboratory's copy: is it the same file, and what does it compute? */
export async function labCopy(labDir, here = HERE) {
  const read = (dir, name) => readFileSync(join(dir, name)) // the bytes, not the text: the same file is the same bytes
  const files = ['player-measures.mjs', 'check-player-measures.mjs']
  const sums = Object.fromEntries(files.map(f => [f, { relay: sha(read(here, f)), lab: sha(read(join(labDir, 'scripts'), f)) }]))
  const module = await import(pathToFileURL(resolve(labDir, 'scripts', 'player-measures.mjs')).href)
  return { dir: labDir, sums, sameBytes: files.every(f => sums[f].relay === sums[f].lab), module }
}

export async function live(token, { evidence, lab = null, expected = EXPECTED_MATCHES, fetchImpl = fetch, gapMs, now = Date.now() } = {}) {
  const failures = []
  const matches = matchesOf(evidence)
  const client = makeClient(token, fetchImpl, CALL_BUDGET, gapMs)
  const out = { ranAt: new Date(now).toISOString(), evidence: EVIDENCE, budget: CALL_BUDGET, matchesListed: matches.length, matchesRead: 0, playerLines: 0,
    lab: lab ? { dir: lab.dir, sums: lab.sums, sameBytes: lab.sameBytes, matchesSame: 0 } : null, negativeControl: null, perMatch: {}, bySeason: null, calls: 0, statuses: {}, failures }
  if (matches.length !== expected) failures.push(`step 1's record lists ${matches.length} matches, not ${expected}`)
  if (!lab) failures.push("the laboratory's copy was not given (--lab DIR), so the same numbers were not shown")
  else if (!lab.sameBytes) failures.push("the relay's copy of the definition or of its test is not the laboratory's file")
  try {
    const neg = await client.get('/api/v2/events/999999999/player-stats/')
    const negRows = Array.isArray(neg.body?.player_stats) ? neg.body.player_stats.length : 0
    out.negativeControl = { http: neg.status, rows: negRows }
    if (negRows > 0) failures.push(`negative control: a nonexistent event's player-stats carried ${negRows} rows`)
    for (const m of matches) {
      const key = `${m.slug}:${m.season}`
      const got = {}
      for (const [name, tail] of PARTS) got[name] = await client.get(`/api/v2/events/${m.id}/${tail}/`)
      const rec = { event: m.id, date: m.date, http: Object.fromEntries(PARTS.map(([name]) => [name, got[name].status])) }
      out.perMatch[key] = rec
      const held = name => got[name].status === 200 && got[name].body !== null
      const unread = PARTS.filter(([name]) => !held(name) && got[name].status !== 404)
      if (unread.length) { failures.push(`${key} (event ${m.id}): ${unread.map(([name]) => `${name} HTTP ${got[name].status}`).join(', ')}`); continue }
      try {
        Object.assign(rec, readOne(m, Object.fromEntries(PARTS.map(([name]) => [name, held(name) ? got[name].body : null])), lab?.module ?? null, out.ranAt))
      } catch (e) { failures.push(`${key} (event ${m.id}): reading it threw: ${String(e?.message ?? e).slice(0, 160)}`); continue }
      if (!rec.ok) { failures.push(`${key} (event ${m.id}): the definition would not read it: ${rec.reason}`); continue }
      out.matchesRead++
      out.playerLines += rec.players
      if (rec.sameAsLab === true) out.lab.matchesSame++
      if (rec.sameAsLab === false) failures.push(`${key} (event ${m.id}): the laboratory's copy and the relay's gave different numbers`)
    }
  } catch (e) {
    failures.push(e instanceof Refused ? `stopped: ${e.message}` : `stopped: ${String(e?.message ?? e)}`)
  }
  out.calls = client.calls
  out.statuses = client.statuses
  const read = season => Object.entries(out.perMatch).filter(([k, r]) => k.endsWith(`:${season}`) && r.ok).map(([, { event, date, http, ok, ...counts }]) => counts)
  out.bySeason = { this: { matches: read('this').length, ...addUp(read('this')) }, last: { matches: read('last').length, ...addUp(read('last')) } }
  if (out.matchesRead !== matches.length) failures.push(`read ${out.matchesRead} of ${matches.length} matches`)
  return out
}

const reasons = o => Object.entries(o ?? {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join('; ') || 'none'

export function report(o) {
  const lines = []
  lines.push(`Player measures on real matches, ${o.ranAt}`)
  lines.push(`COVERAGE: read ${o.matchesRead} of ${o.matchesListed} matches (step 1's list), ${o.playerLines} player lines; ${o.calls} of ${o.budget} calls; statuses ${JSON.stringify(o.statuses)}`)
  lines.push("  The list is a sample: one finished match of this season and one of last in each competition the relay has a provider id for. It is not every match the provider holds.")
  const gone = Object.entries(o.perMatch).flatMap(([k, r]) => Object.entries(r.http ?? {}).filter(([, st]) => st === 404).map(([part]) => `${k} ${part}`))
  lines.push(`  answers of 404 (the provider holds no such part): ${gone.length ? gone.join(', ') : 'none'}`)
  lines.push(`negative control: ${o.negativeControl ? `HTTP ${o.negativeControl.http}, ${o.negativeControl.rows} rows` : 'not reached'}`)
  lines.push(o.lab
    ? `the laboratory's copy: same bytes ${o.lab.sameBytes ? 'yes' : 'NO'} (sha256 ${o.lab.sums['player-measures.mjs'].relay.slice(0, 12)}); same numbers in ${o.lab.matchesSame} of ${o.matchesRead} matches read`
    : "the laboratory's copy: NOT GIVEN")
  for (const [season, label] of [['this', 'THIS SEASON'], ['last', 'LAST SEASON']]) {
    const s = o.bySeason?.[season]
    if (!s || !s.matches) { lines.push('', `${label}: no match read`); continue }
    lines.push('', `${label}: ${s.matches} matches, ${s.players} player lines (home ${s.sides.home}, away ${s.sides.away}, on neither team ${s.sides.none})`)
    lines.push('  each value: players with it / without it (why)')
    for (const k of VALUE_NAMES) lines.push(`    ${k.padEnd(12)} ${String(s.values[k].known).padStart(4)} / ${String(Object.values(s.values[k].unknown).reduce((a, b) => a + b, 0)).padStart(4)}  ${reasons(s.values[k].unknown)}`)
    if (season === 'last') lines.push(`    start, as the sheet itself would give it: ${s.startAsTheSheetGivesIt.known} / ${reasons(s.startAsTheSheetGivesIt.unknown)}`)
    const r = s.reader
    lines.push(`  beside the relay's reader: asked ${r.asked}, answered ${r.answered}; refused: ${reasons(r.refused)}`)
    if (r.answered) {
      for (const k of ['start', 'goals', 'booked', 'sentOff']) lines.push(`    ${k.padEnd(8)} same ${r[k].same}, different ${r[k].different}, unknown here ${r[k].definitionUnknown}${k === 'start' ? `, reader says absent ${r.start.readerSaysAbsent}` : ''}`)
      lines.push(`    minutes  same ${r.minutes.same}, 1 apart ${r.minutes.within1}, 2 to 5 apart ${r.minutes.within5}, further ${r.minutes.further}, unknown here ${r.minutes.definitionUnknown}; the row has more ${r.minutes.rowMore}, the reader more ${r.minutes.readerMore}; largest gap ${r.minutes.maxGap}`)
    }
    const sh = s.shots
    lines.push(`  shot lists: ${sh.list.yes} of ${s.matches} matches have one; ${sh.entries ?? 0} entries, ${sh.counted ?? 0} counted by the shot module; of those ${sh.withPlayerId ?? 0} name a player, ${sh.withSide ?? 0} a side, ${sh.withXg ?? 0} an xG value`)
    if (sh.sidesSameAsTeam) lines.push(`    side totals beside the team's: shots same in ${sh.sidesSameAsTeam.shots.yes} matches, not ${sh.sidesSameAsTeam.shots.no}; on target same in ${sh.sidesSameAsTeam.onTarget.yes}, not ${sh.sidesSameAsTeam.onTarget.no}`)
    for (const k of ['shot', 'onTarget']) lines.push(`    ${k.padEnd(8)} beside the row: same ${sh.perPlayer[k].same}, different ${sh.perPlayer[k].different}, unknown here ${sh.perPlayer[k].definitionUnknown}, row has none ${sh.perPlayer[k].rowUnknown}`)
    lines.push(`    xG       beside the row: within 0.005 ${sh.perPlayer.xg.within005}, within 0.05 ${sh.perPlayer.xg.within05}, further ${sh.perPlayer.xg.further}, unknown here ${sh.perPlayer.xg.definitionUnknown}, row has none ${sh.perPlayer.xg.rowUnknown}; largest gap ${sh.perPlayer.xg.maxGap}`)
    lines.push(`  position beside the sheet's: same ${s.position.same}, different ${s.position.different} (${reasons(s.position.pairs)}), unknown here ${s.position.definitionUnknown}, not on the sheet by id ${s.position.notOnSheetById}`)
    const e = s.events
    lines.push(`  match events: decoded in ${e.decoded.yes} of ${s.matches}; full-time mark in ${e.fullTimeMark.yes} of ${s.matches}, a shootout period in ${e.shootoutPeriod.yes}; goals ${e.goals.n} (${reasons(e.goals.kinds)}), ${e.goals.withoutPlayerId} name no scorer; cards ${e.cards.n} (${reasons(e.cards.kinds)}), ${e.cards.toManagers} to managers, ${e.cards.withoutPlayerId} name no player; substitutions ${e.substitutions.n}, ${e.substitutions.inWithoutId} with no id coming on, ${e.substitutions.outWithoutId} with none going off`)
    lines.push(`  rows: ${s.rows}; minutes above 0 on ${s.minutes.above}, 0 on ${s.minutes.zero}, none on ${s.minutes.none}, not whole on ${s.minutes.notWhole}; the largest ${s.maxMinutes ?? 'none'}`)
    lines.push(`  team sheets: confirmed ${s.sheet.confirmed.yes} of ${s.matches}; ${s.sheet.entries} entries, ${s.sheet.withoutId} with no id`)
  }
  const guarded = Object.entries(o.perMatch).filter(([, r]) => r.ok && r.notes.safeguarded.length)
  lines.push('', `the safeguard (0 for every player) turned a measure unknown in ${guarded.length} of ${o.matchesRead} matches${guarded.length ? ':' : ''}`)
  for (const [k, r] of guarded) lines.push(`  ${k} (event ${r.event}): ${r.notes.safeguarded.join(', ')}`)
  const blind = Object.entries(o.perMatch).filter(([, r]) => r.ok && (r.notes.unclaimed.goals || r.notes.unclaimed.cards || r.notes.unclaimed.shots || r.notes.rowsWithoutId || r.notes.idsWithTwoRows))
  lines.push(`matches with a goal, card or counted shot that names no player, a row with no id or two rows with one id: ${blind.length}`)
  for (const [k, r] of blind) lines.push(`  ${k} (event ${r.event}): goals ${r.notes.unclaimed.goals}, cards ${r.notes.unclaimed.cards}, shots ${r.notes.unclaimed.shots}, rows without id ${r.notes.rowsWithoutId}, ids with two rows ${r.notes.idsWithTwoRows}`)
  lines.push('', o.failures.length ? `FAILED: ${o.failures.length}` : 'No failure: every match was read and the two copies agree.')
  for (const f of o.failures) lines.push(`  ${f}`)
  return lines.join('\n')
}

// ── self-test: made-up matches (ids 1 to 6, teams 10 and 20), a made-up provider ─────────────────────────────────────────────────────────
const row = (player_id, team_id, over = {}) => ({ player_id, team_id, minutes_played: 90, goal_assist: 0, total_pass: 30, total_tackle: 2, interception: 1, duel_won: 4, duel_lost: 3, total_shots: 0, shots_on_target: 0, expected_goals: 0, ...over })
const realShot = (player_id, home, over = {}) => ({ player_id, home, type: 'miss', sit: 'regular', gtype: null, xg: 0.1, ...over })
export const madeUp = (lastSeason = false) => ({
  playerStats: { count: 6, player_stats: [
    row(1, 10, { minutes_played: 29, goal_assist: 1, total_shots: 2, shots_on_target: 1, expected_goals: 0.3 }), row(2, 10, { minutes_played: 61 }), row(3, 10, { minutes_played: 0, total_pass: 0 }),
    row(4, 20, { minutes_played: 61, total_shots: 1, shots_on_target: 1, expected_goals: 0.35 }), row(5, 20, { minutes_played: 29 }), row(6, 20, { minutes_played: 0, total_pass: 0 }),
  ] },
  stats: {
    stats: { home: { total_shots: 2, shots_on_target: 1 }, away: { total_shots: 1, shots_on_target: 1 } },
    average_positions: { home: [{ player_id: 1, pos: 'F' }, { player_id: 2, pos: 'M' }], away: [{ player_id: 4, pos: 'G' }, { player_id: 5, pos: 'D' }] },
    shotmap: [realShot(1, true, { type: 'goal', xg: 0.1 }), realShot(1, true, { xg: 0.2 }), realShot(1, true, { sit: 'shootout', type: 'goal', xg: 0.76 }), realShot(5, true, { gtype: 'own', type: 'goal', xg: 0 }), realShot(4, false, { type: 'save', xg: 0.345 })],
  },
  lineups: { lineup_status: 'confirmed', lineups: {
    home: { team_id: 10, players: [{ id: lastSeason ? null : 1, position: 'F' }], substitutes: [{ id: lastSeason ? null : 2, position: 'D' }, { id: lastSeason ? null : 3, position: 'G' }] },
    away: { team_id: 20, players: [{ id: lastSeason ? null : 4, position: 'G' }], substitutes: [{ id: lastSeason ? null : 5, position: 'D' }, { id: lastSeason ? null : 6, position: 'M' }] },
  } },
  incidents: { incidents: [
    { type: 'goal', goal_type: 'regular', player_id: 1, is_home: true, minute: 12 },
    { type: 'goal', goal_type: 'ownGoal', player_id: 5, is_home: true, minute: 55 },
    { type: 'card', card_type: 'yellow', player_id: 2, is_home: true, minute: 30 },
    { type: 'card', card_type: 'yellow', player_id: null, is_manager: true, is_home: false, minute: 71 },
    ...(lastSeason
      ? [{ type: 'substitution', player_in: 'Made Up Five', player_out: 'Made Up Four', is_home: false, minute: 61 }]
      : [{ type: 'substitution', player_in_id: 5, player_out_id: 4, is_home: false, minute: 61 }, { type: 'substitution', player_in_id: 2, player_out_id: 1, is_home: true, minute: 29 }, { type: 'period', text: 'FT', is_live: false }]),
  ] },
})
const MATCH = { slug: 'made', season: 'this', id: 501, date: '2026-12-30', homeTeamId: 10, awayTeamId: 20, hasXg: true }
const LAST = { ...MATCH, season: 'last', id: 502, date: '2026-01-31' }
const FAKE_EVIDENCE = { perLeague: { made: { current: { id: 501, date: '2026-12-30', home_team_id: 10, away_team_id: 20, has_xg: true }, previous: { id: 502, date: '2026-01-31', home_team_id: 10, away_team_id: 20, has_xg: true } } } }
const SAME_LAB = { dir: 'lab', sums: { 'player-measures.mjs': { relay: 'a'.repeat(64), lab: 'a'.repeat(64) }, 'check-player-measures.mjs': { relay: 'b'.repeat(64), lab: 'b'.repeat(64) } }, sameBytes: true, module: { measuresOfMatch } }

export function fakeProvider(over = {}) {
  const calls = []
  const json = (status, body) => ({ status, headers: new Map(), text: async () => JSON.stringify(body) })
  const fetchImpl = async url => {
    const path = String(url).replace('https://sports.bzzoiro.com', '')
    calls.push(path)
    for (const [prefix, answer] of Object.entries(over)) if (path.startsWith(prefix)) return json(answer.status, answer.body)
    if (path.startsWith('/api/v2/events/999999999/')) return json(404, { detail: 'Not found.' })
    const m = /^\/api\/v2\/events\/(\d+)\/([a-z-]+)\/$/.exec(path)
    const body = m ? madeUp(m[1] === '502')[PARTS.find(p => p[1] === m[2])?.[0]] : undefined
    return body === undefined ? json(404, { detail: 'Not found.' }) : json(200, body)
  }
  return { fetchImpl, calls }
}

export async function selfTest() {
  const rs = []
  const t = (name, ok, detail) => rs.push({ name, ok: Boolean(ok), detail: ok ? '' : JSON.stringify(detail ?? null).slice(0, 400) })
  try {
    // the list of matches
    const ms = matchesOf(FAKE_EVIDENCE)
    t('L1 a competition gives this season\'s match and last season\'s, with the event\'s team ids and its xG word', ms.length === 2 && ms[0].season === 'this' && ms[0].id === 501 && ms[1].season === 'last' && ms[1].id === 502 && ms[0].homeTeamId === 10 && ms[0].awayTeamId === 20 && ms[0].hasXg === true && ms[0].date === '2026-12-30', ms)
    t('L2 a competition with no match of last season gives one', matchesOf({ perLeague: { a: { current: { id: 1 }, previous: null } } }).length === 1 && matchesOf({}).length === 0)
    const real = matchesOf(JSON.parse(readFileSync(join(HERE, '..', EVIDENCE), 'utf8')))
    t('L3 step 1\'s committed record gives 22 matches, 11 of each season, every one with two team ids', real.length === EXPECTED_MATCHES && real.filter(m => m.season === 'last').length === 11 && real.every(m => idOf(m.homeTeamId) !== null && idOf(m.awayTeamId) !== null && m.homeTeamId !== m.awayTeamId) && new Set(real.map(m => m.id)).size === 22, real.length)
    t('L4 the budget covers the 22 matches and the control, and no more than a few beyond', CALL_BUDGET >= EXPECTED_MATCHES * PARTS.length + 1 && CALL_BUDGET <= EXPECTED_MATCHES * PARTS.length + 8)

    // the definition with the relay's real shot rules
    const handed = inputOf(MATCH, madeUp())
    t('D0 the match is handed to the definition as finished, with the event\'s two teams, its xG word and the four answers', handed.final === true && handed.homeTeamId === 10 && handed.awayTeamId === 20 && handed.hasXg === true && handed.playerStats.player_stats.length === 6 && Array.isArray(handed.stats.shotmap) && handed.lineups.lineup_status === 'confirmed' && handed.incidents.incidents.length === 7, Object.keys(handed))
    const one = readOne(MATCH, madeUp(), { measuresOfMatch })
    const def = measuresOfMatch(inputOf(MATCH, madeUp()), SHOT_RULES)
    const p = id => def.players.find(x => x.playerId === id)
    t('D1 the real shot rules are what counts a shot: a shootout kick and an own goal are not his shots', p(1).shot.value === 2 && p(1).onTarget.value === 1 && p(1).xg.value === 0.3 && p(5).shot.value === 0 && p(4).shot.value === 1 && p(4).onTarget.value === 1, [p(1).shot, p(1).onTarget, p(1).xg, p(5).shot])
    t('D2 a match of last season is handed over with the owner\'s ruling, and one of this season is not', inputOf(LAST, madeUp(true)).startUnknownByRuling === true && inputOf(MATCH, madeUp()).startUnknownByRuling === false && inputOf(LAST, madeUp(true), false).startUnknownByRuling === false && inputOf(MATCH, madeUp()).final === true)
    t('D3 the same copy gives the same numbers, and a copy that differs is seen', one.sameAsLab === true && readOne(MATCH, madeUp(), { measuresOfMatch: (m, r) => { const x = measuresOfMatch(m, r); x.players[0].pass = { value: 31, unknown: null }; return x } }).sameAsLab === false && readOne(MATCH, madeUp()).sameAsLab === null, one.sameAsLab)
    t('D4 a match the definition will not read is said so', readOne({ ...MATCH, awayTeamId: 10 }, madeUp()).ok === false && /two teams/.test(readOne({ ...MATCH, awayTeamId: 10 }, madeUp()).reason))

    // each value, known and unknown
    const v = one.values
    t('V1 every value is tallied for every player', VALUE_NAMES.every(k => v[k].known + Object.values(v[k].unknown).reduce((a, b) => a + b, 0) === 6), v)
    t('V2 a player the position list does not carry is unknown by that reason', v.position.known === 4 && v.position.unknown[WHY.notOnPositionList] === 2, v.position)
    const lastOne = readOne(LAST, madeUp(true), { measuresOfMatch })
    t('V3 last season: start is unknown by the ruling for every player, and the sheet itself would give none either', lastOne.values.start.known === 0 && lastOne.values.start.unknown[WHY.startRuling] === 6 && lastOne.startAsTheSheetGivesIt.known === 0 && lastOne.startAsTheSheetGivesIt.unknown[WHY.notOnSheet] === 6, [lastOne.values.start, lastOne.startAsTheSheetGivesIt])
    const lastWithIds = readOne(LAST, madeUp(false), { measuresOfMatch })
    t('V4 last season with ids on the sheet: stored unknown by the ruling, though the sheet would give all six', lastWithIds.values.start.known === 0 && lastWithIds.startAsTheSheetGivesIt.known === 6, [lastWithIds.values.start, lastWithIds.startAsTheSheetGivesIt])

    // beside the relay's reader
    const r = one.reader
    t('R1 the reader is asked for every player line and answers', r.asked === 6 && r.answered === 6 && Object.keys(r.refused).length === 0, r)
    t('R2 start, goals and cards agree with the reader on the made-up match', r.start.same === 6 && r.start.different === 0 && r.goals.same === 6 && r.booked.same === 6 && r.sentOff.same === 6, r)
    const apart = madeUp(); apart.playerStats.player_stats[0].minutes_played = 30; apart.playerStats.player_stats[1].minutes_played = 58; apart.playerStats.player_stats[3].minutes_played = 90
    const am = readOne(MATCH, apart).reader.minutes
    t('R3 minutes are set beside the reader\'s: the same, 1 apart, 2 to 5 apart, further, and which side has more', r.minutes.same === 6 && r.minutes.maxGap === 0 && am.same === 3 && am.within1 === 1 && am.within5 === 1 && am.further === 1 && am.rowMore === 2 && am.readerMore === 1 && am.maxGap === 29 && am.definitionUnknown === 0, [r.minutes, am])
    const off = againstReader(MATCH, madeUp(), def.players.map(x => (x.playerId === 1 ? { ...x, start: { value: false, unknown: null }, goal: { value: 0, unknown: null }, yellow: { value: 1, unknown: null }, red: { value: 1, unknown: null }, minutes: { value: 30, unknown: null } } : x)))
    t('R4 a line that differs from the reader\'s is counted as different, value by value', off.start.different === 1 && off.goals.different === 1 && off.booked.different === 1 && off.sentOff.different === 1 && off.minutes.within1 === 1, off)
    const unk = againstReader(MATCH, madeUp(), def.players.map(x => (x.playerId === 1 ? { ...x, start: { value: null, unknown: 'x' }, goal: { value: null, unknown: 'x' }, yellow: { value: null, unknown: 'x' }, red: { value: null, unknown: 'x' }, minutes: { value: null, unknown: 'x' } } : x)))
    t('R5 a value unknown here is counted as that, not as different', unk.start.definitionUnknown === 1 && unk.goals.definitionUnknown === 1 && unk.booked.definitionUnknown === 1 && unk.sentOff.definitionUnknown === 1 && unk.minutes.definitionUnknown === 1 && unk.start.different === 0, unk)
    t('R6 last season: the reader refuses every line, by its own reason', lastOne.reader.answered === 0 && lastOne.reader.refused['its record does not reach full time'] === 6, lastOne.reader)
    const gone = madeUp(); gone.lineups.lineups.home.players = []
    const goneDef = measuresOfMatch(inputOf(MATCH, gone), SHOT_RULES)
    const goneR = againstReader(MATCH, gone, goneDef.players)
    t('R7 a player the reader refuses is tallied under the reader\'s reason', goneR.answered === 5 && goneR.refused['the match events name them but the team sheet does not'] === 1, goneR)
    const otherSide = madeUp(); otherSide.lineups.lineups.away.substitutes.pop(); otherSide.lineups.lineups.home.substitutes.push({ id: null, position: 'M' })
    const os = readOne(MATCH, otherSide).reader
    t('R8 the reader is asked on the player\'s own side: an unnamed player on the other side does not stop it saying he was absent', os.answered === 6 && os.start.readerSaysAbsent === 1 && os.start.same === 5 && Object.keys(os.refused).length === 0, os)
    const reds = madeUp(); reds.incidents.incidents.push({ type: 'card', card_type: 'red', player_id: 5, is_home: false, minute: 80 }, { type: 'card', card_type: 'yellow', player_id: 4, is_home: false, minute: 20 }, { type: 'card', card_type: 'yellowRed', player_id: 4, is_home: false, minute: 50 })
    const rr = readOne(MATCH, reds).reader
    t('R9 a straight red and a second yellow are each a booking and a sending-off, as the reader has them', rr.answered === 6 && rr.booked.same === 6 && rr.booked.different === 0 && rr.sentOff.same === 6 && rr.sentOff.different === 0, rr)

    // shots beside the rows and the team
    const s = one.shots
    t('S1 the shot list\'s own facts: entries, counted, with a player, a side and an xG value', s.list === true && s.entries === 5 && s.counted === 3 && s.withPlayerId === 3 && s.withSide === 3 && s.withXg === 3, s)
    t('S2 the sides\' totals are set beside the team\'s', s.sides.shots.join() === '2,1' && s.team.shots.join() === '2,1' && s.sidesSameAsTeam.shots === true && s.sidesSameAsTeam.onTarget === true, s)
    t('S3 each player\'s figures are set beside his row\'s', s.perPlayer.shot.same === 6 && s.perPlayer.onTarget.same === 6 && s.perPlayer.xg.within005 === 5 && s.perPlayer.xg.within05 === 1 && s.perPlayer.xg.maxGap === 0.005, s.perPlayer)
    const wrong = madeUp(); wrong.playerStats.player_stats[0].total_shots = 3; wrong.playerStats.player_stats[3].expected_goals = 0.9; delete wrong.playerStats.player_stats[1].shots_on_target; wrong.stats.stats.away.total_shots = 5
    const ws = readOne(MATCH, wrong).shots
    t('S4 a row that differs, a row with no figure and a team total that differs are each counted', ws.perPlayer.shot.different === 1 && ws.perPlayer.onTarget.rowUnknown === 1 && ws.perPlayer.xg.further === 1 && ws.perPlayer.xg.maxGap === 0.555 && ws.sidesSameAsTeam.shots === false, ws)
    const noList = madeUp(); delete noList.stats.shotmap
    const ns = readOne(MATCH, noList).shots
    t('S5 a match with no shot list: said so, and every player\'s figures are unknown here', ns.list === false && ns.entries === null && ns.perPlayer.shot.definitionUnknown === 6 && ns.sidesSameAsTeam === null, ns)
    const blind = madeUp(); blind.stats.shotmap.push(realShot(null, true), { ...realShot(2, true), home: null }, { ...realShot(2, true), xg: null })
    const bs = readOne(MATCH, blind)
    t('S6 a counted shot that names no player, one that names no side and one with no xG value are each counted as that', bs.shots.counted === 6 && bs.shots.withPlayerId === 5 && bs.shots.withSide === 5 && bs.shots.withXg === 5 && bs.notes.unclaimed.shots === 1, bs.shots)
    const twice = madeUp(); twice.playerStats.player_stats.push(row(1, 10, { total_shots: 2, shots_on_target: 1, expected_goals: 0.3 }))
    const tw = readOne(MATCH, twice)
    t('S7 a player with two rows has no row figure to set his shots beside', tw.notes.idsWithTwoRows === 1 && tw.shots.perPlayer.shot.rowUnknown === 1 && tw.shots.perPlayer.shot.same === 5 && tw.shots.perPlayer.xg.rowUnknown === 1, [tw.notes, tw.shots.perPlayer])

    // position, events, rows, sheet
    t('P1 the position list beside the sheet: same, different by letters, and not on the sheet', one.position.same === 3 && one.position.different === 1 && one.position.pairs['list M, sheet D'] === 1 && one.position.definitionUnknown === 2 && lastOne.position.notOnSheetById === 6, [one.position, lastOne.position])
    const lower = madeUp(); lower.lineups.lineups.home.players[0].position = ' f '
    t('P2 the sheet\'s letter is read whatever its case', readOne(MATCH, lower).position.same === 3 && readOne(MATCH, lower).position.different === 1)
    const e = one.events
    t('E1 the events\' facts: goals by kind, cards to managers, substitutions, the full-time mark', e.decoded === true && e.goals.n === 2 && e.goals.kinds.ownGoal === 1 && e.goals.withoutPlayerId === 0 && e.cards.n === 2 && e.cards.toManagers === 1 && e.cards.withoutPlayerId === 0 && e.substitutions.n === 2 && e.substitutions.inWithoutId === 0 && e.fullTimeMark === true && e.shootoutPeriod === false, e)
    t('E2 last season\'s shape: substitutions without ids and no full-time mark are counted', lastOne.events.substitutions.inWithoutId === 1 && lastOne.events.substitutions.outWithoutId === 1 && lastOne.events.fullTimeMark === false, lastOne.events)
    const odd = madeUp(); odd.incidents.incidents.push({ type: 'goal', goal_type: 'regular', player_id: null, minute: 80 }, { type: 'goal', goal_type: 'ownGoal', player_id: null, is_home: true, minute: 85 }, { type: 'card', card_type: 'red', is_home: true }, { type: 'period', text: 'PEN', is_live: false }, { type: 'substitution', player_in_id: 3, player_out_id: null, is_home: true, minute: 88 })
    const oe = eventFacts(odd)
    const none = eventFacts({ incidents: null })
    t('E3 a goal with no scorer and no side, a card with no player and a shootout period are counted', oe.goals.withoutPlayerId === 1 && oe.goals.withoutSide === 1 && oe.cards.withoutPlayerId === 1 && oe.cards.n === 3 && oe.cards.toManagers === 1 && oe.shootoutPeriod === true && oe.substitutions.inWithoutId === 0 && oe.substitutions.outWithoutId === 1, oe)
    const mark = (text, is_live) => eventFacts({ incidents: { incidents: [{ type: 'period', text, is_live }] } }).fullTimeMark
    t('E5 a full-time mark counts whatever its case, and not while it is still live', mark('FT', false) === true && mark('ft', false) === true && mark('FT', true) === false && mark('HT', false) === false)
    t('E4 match events that did not decode: said so, in the same shape, with nothing counted', none.decoded === false && none.entries === 0 && none.goals.n === 0 && none.cards.n === 0 && none.substitutions.n === 0 && none.fullTimeMark === false, none)
    t('W1 the rows\' minutes: above 0, 0, none, and the largest', one.rows === 6 && one.minutes.above === 4 && one.minutes.zero === 2 && one.minutes.none === 0 && one.maxMinutes === 61, [one.rows, one.minutes, one.maxMinutes])
    t('W4 each player line is on the home side, the away side or neither', one.sides.home === 3 && one.sides.away === 3 && one.sides.none === 0 && readOne({ ...MATCH, homeTeamId: 99 }, madeUp()).sides.none === 3, one.sides)
    const noMin = madeUp(); noMin.playerStats.player_stats[2].minutes_played = null; noMin.playerStats.player_stats[0].minutes_played = 97.5
    const nm = rowAndSheetFacts(noMin)
    t('W2 a row with no minutes, and minutes that are not whole, are counted', nm.minutes.none === 1 && nm.minutes.notWhole === 1 && nm.maxMinutes === 97.5, nm)
    const predicted = madeUp(); predicted.lineups.lineup_status = 'predicted'
    t('W3 the team sheet: confirmed or not, its entries, those with no id', one.sheet.confirmed === true && one.sheet.entries === 6 && one.sheet.withoutId === 0 && lastOne.sheet.withoutId === 6 && rowAndSheetFacts(predicted).sheet.confirmed === false, [one.sheet, lastOne.sheet])

    // adding up
    const sum = addUp([one, one])
    const three = addUp([{ n: 1, maxGap: 3, seen: true, deep: { n: 1 } }, { n: 2, maxGap: 7, seen: false, deep: { n: 4 } }, { n: 3, maxGap: 5, seen: true, deep: null }])
    t('A1 counts add over matches, yes and no are counted, the largest is kept', sum.players === 12 && sum.values.minutes.known === 12 && sum.reader.start.same === 12 && sum.shots.list.yes === 2 && sum.events.fullTimeMark.yes === 2 && sum.position.pairs['list M, sheet D'] === 2 && three.n === 6 && three.maxGap === 7 && three.seen.yes === 2 && three.seen.no === 1 && three.deep.n === 5, [three])
    t('A2 a list and a word are left out of the sum', addUp([{ a: [1, 2], b: 'x', c: 1 }, { a: [3], b: 'y', c: 2 }]).a === undefined && addUp([{ c: 1 }, { c: 2 }]).c === 3)

    // a whole run against a made-up provider
    const run = async (over = {}, opts = {}) => { const f = fakeProvider(over); const o = await live('tok', { evidence: FAKE_EVIDENCE, lab: SAME_LAB, expected: 2, fetchImpl: f.fetchImpl, gapMs: 0, now: Date.parse('2026-12-31T23:00:00Z'), ...opts }); return { o, calls: f.calls } }
    const ok = await run()
    t('F1 a clean run reads both matches, makes 9 calls, has no failure and says the two copies agree', ok.o.matchesRead === 2 && ok.o.calls === 9 && ok.o.failures.length === 0 && ok.o.lab.matchesSame === 2 && ok.o.playerLines === 12 && /No failure/.test(report(ok.o)), ok.o.failures)
    t('F2 the report says its coverage in its first lines, and that the list is a sample (Rule 91)', /COVERAGE: read 2 of 2 matches \(step 1's list\), 12 player lines; 9 of 96 calls/.test(report(ok.o)) && /The list is a sample/.test(report(ok.o).split('\n')[2]), report(ok.o).split('\n').slice(1, 3))
    t('F3 the committed record holds no player id, name or row', !/"player_id"|"playerId"|Made Up|"name"/.test(JSON.stringify(ok.o)) && JSON.stringify(ok.o).length > 2000)
    t('F4 the seasons are added up apart', ok.o.bySeason.this.matches === 1 && ok.o.bySeason.last.matches === 1 && ok.o.bySeason.this.reader.answered === 6 && ok.o.bySeason.last.reader.answered === 0, ok.o.bySeason)
    const neg = await run({ '/api/v2/events/999999999/': { status: 200, body: { player_stats: [row(1, 10)] } } })
    t('F5 a nonexistent event that answers with rows fails the run, and the report says the run failed', neg.o.failures.some(f => f.startsWith('negative control')) && /FAILED: 1\n {2}negative control/.test(report(neg.o)) && !/No failure/.test(report(neg.o)), neg.o.failures)
    const hole = await run({ '/api/v2/events/502/stats/': { status: 500, body: { detail: 'Server error.' } } })
    t('F6 a match with one unread answer is named and fails the run, and the other is still read', hole.o.matchesRead === 1 && hole.o.failures.some(f => /made:last \(event 502\): stats HTTP 500/.test(f)) && hole.o.failures.some(f => f === 'read 1 of 2 matches') && hole.o.perMatch['made:this'].ok === true, hole.o.failures)
    const notHeld = await run({ '/api/v2/events/502/stats/': { status: 404, body: { detail: 'Not found.' } }, '/api/v2/events/501/incidents/': { status: 404, body: { detail: 'Not found.' } } })
    t('F13 an answer of 404 is a finding and not a failed run: the match is read without that part, and the report names it', notHeld.o.failures.length === 0 && notHeld.o.matchesRead === 2 && notHeld.o.perMatch['made:last'].shots.list === false && notHeld.o.perMatch['made:last'].values.position.known === 0 && notHeld.o.perMatch['made:this'].values.goal.known === 0 && notHeld.o.perMatch['made:this'].events.decoded === false && /answers of 404 \(the provider holds no such part\): made:this incidents, made:last stats/.test(report(notHeld.o)), [notHeld.o.failures, report(notHeld.o).split('\n')[3]])
    const noRows = await run({ '/api/v2/events/501/player-stats/': { status: 404, body: { detail: 'Not found.' } } })
    t('F14 a match whose player rows the provider does not hold fails the run by the definition\'s own reason', noRows.o.failures.some(f => /made:this \(event 501\): the definition would not read it: its player rows did not decode/.test(f)), noRows.o.failures)
    const thrower = await run({}, { lab: { ...SAME_LAB, module: { measuresOfMatch: () => { throw new Error('made-up throw') } } } })
    t('F15 a match whose reading throws is named and fails the run, and the run goes on to the next', thrower.o.failures.filter(f => /reading it threw: made-up throw/.test(f)).length === 2 && thrower.o.calls === 9, thrower.o.failures)
    const refused = await run({ '/api/v2/events/501/lineups/': { status: 429, body: {} } })
    t('F7 a refusal stops the run where it happens', refused.o.failures.some(f => /stopped: refused: HTTP 429/.test(f)) && refused.calls.length === 4 && refused.o.matchesRead === 0, [refused.o.failures, refused.calls.length])
    const noLab = await run({}, { lab: null })
    t('F8 a run without the laboratory\'s copy fails', noLab.o.failures.some(f => /laboratory's copy was not given/.test(f)) && /NOT GIVEN/.test(report(noLab.o)), noLab.o.failures)
    const otherBytes = await run({}, { lab: { ...SAME_LAB, sameBytes: false } })
    t('F9 a copy that is not the laboratory\'s file fails the run', otherBytes.o.failures.some(f => /is not the laboratory's file/.test(f)) && /same bytes NO/.test(report(otherBytes.o)), otherBytes.o.failures)
    const otherNumbers = await run({}, { lab: { ...SAME_LAB, module: { measuresOfMatch: (m, r) => { const x = measuresOfMatch(m, r); x.players[0].pass = { value: 31, unknown: null }; return x } } } })
    t('F10 two copies that give different numbers fail the run, match by match', otherNumbers.o.failures.filter(f => /gave different numbers/.test(f)).length === 2 && otherNumbers.o.lab.matchesSame === 0, otherNumbers.o.failures)
    const short = await run({}, { expected: 22 })
    t('F11 a list that is not the expected length fails the run', short.o.failures.some(f => f === "step 1's record lists 2 matches, not 22"), short.o.failures)
    const refusedByDefinition = await run({}, { evidence: { perLeague: { made: { current: { id: 501, date: '2026-12-30', home_team_id: 10, away_team_id: 10, has_xg: true }, previous: FAKE_EVIDENCE.perLeague.made.previous } } } })
    t('F12 a match the definition will not read is named and fails the run', refusedByDefinition.o.failures.some(f => /made:this \(event 501\): the definition would not read it: the event does not name two teams/.test(f)), refusedByDefinition.o.failures)
    const here = await labCopy(join(HERE, '..'), HERE)
    t('B1 the copy check reads both files and compares their bytes', here.sameBytes === true && here.sums['player-measures.mjs'].relay.length === 64 && typeof here.module.measuresOfMatch === 'function', here.sums)
    const dir = mkdtempSync(join(tmpdir(), 'player-measures-copy-'))
    try {
      mkdirSync(join(dir, 'scripts'))
      for (const f of ['player-measures.mjs', 'check-player-measures.mjs']) copyFileSync(join(HERE, f), join(dir, 'scripts', f))
      appendFileSync(join(dir, 'scripts', 'check-player-measures.mjs'), '\n')
      const other = await labCopy(dir, HERE)
      t('B2 one added byte in either file is not the same file', other.sameBytes === false && other.sums['player-measures.mjs'].relay === other.sums['player-measures.mjs'].lab && other.sums['check-player-measures.mjs'].relay !== other.sums['check-player-measures.mjs'].lab, other.sums)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  } catch (err) { t('Z the self-test ran to its end', false, String(err?.stack ?? err).split('\n').slice(0, 3).join(' | ')) }
  return rs
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const arg = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null }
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
    const evidence = JSON.parse(readFileSync(join(HERE, '..', EVIDENCE), 'utf8'))
    const lab = arg('--lab') ? await labCopy(arg('--lab')) : null
    const o = await live(token, { evidence, lab })
    const outBase = arg('--out')
    if (outBase) writeFileSync(`${outBase}.json`, JSON.stringify(o, null, 1)) // first, so a report that cannot be drawn does not lose the run
    let text
    try { text = report(o) } catch (e) { text = `The report could not be drawn: ${String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')}`; o.failures.push('the report could not be drawn') }
    console.log(text)
    if (outBase) writeFileSync(`${outBase}.txt`, text + '\n')
    process.exit(o.failures.length ? 1 : 0)
  }
  console.error('usage: --self-test | --live --lab DIR [--out BASE]')
  process.exit(2)
}
