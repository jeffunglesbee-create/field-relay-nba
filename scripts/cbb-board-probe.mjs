#!/usr/bin/env node
/**
 * Does ESPN's college basketball board join the vendor's team table, and by which key? And which conferences are on it?
 * docs/CC-CMD-2026-12-02-cbb-client-step-2.md, "field-tonight", option C (the owner, 2026-12-02: a CBBD value on each cbb card, for major and mid-major conferences).
 *
 * WHY. The board the relay serves carries no ESPN team id per side ({ name, abbr, score, curatedRank }), and the vendor's /teams rows carry `sourceId`. A third party's documentation of the
 * vendor's API (sportsdataverse's hoopR, `cbbd_teams`) calls it "Source (ESPN) team id"; the vendor's own reference page says only "sourceId". That is a claim about a copy of the vendor's
 * words, so it is MEASURED here against ESPN's own board for the same day: for every side of every game, does its ESPN team id appear among the vendor's `sourceId`s, and how do the
 * name keys (displayName, shortDisplayName, abbreviation) fare beside it? The rule 100 reading: one command, run before anything is built on the premise.
 *
 * WHAT IT READS. ESPN's Division I board for one ET day (the same URL the relay reads: groups=50&limit=400), and, from the DEPLOYED relay with the admin bearer (the route is the bearer's
 * since 2026-12-02): /cbbd/teams?season=, /cbbd/ratings/adjusted?season=, /cbbd/conferences. The relay serves those from its cache (24 h, 6 h, 24 h), so a run normally spends no vendor call.
 *
 * WHAT IT DECIDES: nothing. It prints counts, the unmatched names, and a conference table (teams, best, median and worst net rank by the vendor's own `rankings.net`), and writes the same
 * to outbox/. The bearer is sent and never printed; the artifact is scanned for it before it is written.
 *
 *   FIELD_MCP_SECRET=... [RELAY=https://...] [DATE=YYYY-MM-DD] node scripts/cbb-board-probe.mjs
 *   node scripts/cbb-board-probe.mjs --self-test
 */
import { writeFileSync, mkdirSync } from 'node:fs'

// The vendor's season is the ENDING year; from July on it is next year's.
export const seasonOf = (now) => (now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear())
export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

// Every side of every event on ESPN's board: its ESPN team id and the name keys. An event with no competitors contributes nothing.
export function sidesOf(events) {
  const out = []
  for (const ev of Array.isArray(events) ? events : []) {
    const comps = ev && ev.competitions && ev.competitions[0] && Array.isArray(ev.competitions[0].competitors) ? ev.competitions[0].competitors : []
    for (const c of comps) {
      const t = c && c.team ? c.team : {}
      out.push({ eventId: String(ev.id), homeAway: c.homeAway, id: t.id === undefined ? null : String(t.id), displayName: t.displayName, shortDisplayName: t.shortDisplayName, abbreviation: t.abbreviation, location: t.location })
    }
  }
  return out
}

const keyOf = (v) => (v === undefined || v === null ? null : String(v).trim())

// How many sides find a vendor team by one key, how many find more than one (a key that cannot be trusted), and which find none.
export function joinBy(sides, teams, espnKey, cbbdKey) {
  const index = new Map()
  for (const t of teams) {
    const k = keyOf(cbbdKey(t))
    index.set(k, (index.has(k) ? index.get(k) : 0) + 1)
  }
  let matched = 0, ambiguous = 0
  const unmatched = []
  for (const s of sides) {
    const k = keyOf(espnKey(s))
    const n = k === null || k === '' ? 0 : (index.has(k) ? index.get(k) : 0)
    if (n === 1) matched++
    else if (n > 1) { ambiguous++; unmatched.push({ key: k, why: 'ambiguous' }) }
    else unmatched.push({ key: k, why: 'none' })
  }
  return { sides: sides.length, matched, ambiguous, unmatched: unmatched.filter((u) => u.why === 'none').length, unmatchedKeys: unmatched.map((u) => `${u.key} (${u.why})`) }
}

export const METHODS = [
  { name: 'ESPN team id = vendor sourceId', espn: (s) => s.id, cbbd: (t) => t.sourceId },
  { name: 'displayName', espn: (s) => s.displayName, cbbd: (t) => t.displayName },
  { name: 'shortDisplayName', espn: (s) => s.shortDisplayName, cbbd: (t) => t.shortDisplayName },
  { name: 'abbreviation', espn: (s) => s.abbreviation, cbbd: (t) => t.abbreviation },
]

// The vendor's ratings rows against its team rows: by the ratings row's teamId and the team row's id.
export function ratingsJoin(teams, ratings) {
  const ids = new Set(teams.map((t) => String(t.id)))
  const rated = new Set(ratings.map((r) => String(r.teamId)))
  return { teams: teams.length, ratings: ratings.length, ratingsWithATeam: ratings.filter((r) => ids.has(String(r.teamId))).length, teamsWithARating: teams.filter((t) => rated.has(String(t.id))).length }
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  const n = s.length
  if (n === 0) return null
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2
}

// One row per conference named on the vendor's ratings rows: its team count and the best, median and worst `rankings.net` it holds (the vendor's own rank, not computed here).
export function conferenceTable(ratings) {
  const by = new Map()
  for (const r of ratings) {
    const c = r.conference === null || r.conference === undefined ? '(none)' : String(r.conference)
    const rank = r.rankings && typeof r.rankings.net === 'number' ? r.rankings.net : null
    if (!by.has(c)) by.set(c, [])
    if (rank !== null) by.get(c).push(rank)
    else by.get(c).push(Number.NaN)
  }
  const rows = []
  for (const [conference, ranks] of by) {
    const real = ranks.filter((x) => !Number.isNaN(x))
    rows.push({ conference, teams: ranks.length, unranked: ranks.length - real.length, best: real.length ? Math.min(...real) : null, median: median(real), worst: real.length ? Math.max(...real) : null })
  }
  return rows.sort((a, b) => (a.best === null ? 1e9 : a.best) - (b.best === null ? 1e9 : b.best))
}

// Which conference each ESPN side is in, by one join, and for each conference how many games have either side, and both sides, in it. A side with no vendor team is counted as (unjoined).
export function conferencesTonight(sides, teams, espnKey, cbbdKey) {
  const byKey = new Map()
  for (const t of teams) {
    const k = keyOf(cbbdKey(t))
    if (k !== null && k !== '') byKey.set(k, t)
  }
  const games = new Map()
  for (const s of sides) {
    const k = keyOf(espnKey(s))
    const t = k !== null && byKey.has(k) ? byKey.get(k) : null
    const conf = t && t.conference ? String(t.conference) : '(unjoined)'
    if (!games.has(s.eventId)) games.set(s.eventId, [])
    games.get(s.eventId).push(conf)
  }
  const tally = new Map()
  for (const confs of games.values()) {
    for (const c of new Set(confs)) {
      if (!tally.has(c)) tally.set(c, { conference: c, gamesWithEitherSide: 0, gamesWithBothSides: 0 })
      const row = tally.get(c)
      row.gamesWithEitherSide++
      if (confs.length === 2 && confs[0] === c && confs[1] === c) row.gamesWithBothSides++
    }
  }
  return [...tally.values()].sort((a, b) => b.gamesWithEitherSide - a.gamesWithEitherSide)
}

// One row per game: the vendor's conference for each side (null when a side has no vendor team: a non-Division-I opponent, say).
export function gamePairs(sides, teams, espnKey, cbbdKey) {
  const byKey = new Map()
  for (const t of teams) {
    const k = keyOf(cbbdKey(t))
    if (k !== null && k !== '') byKey.set(k, t)
  }
  const games = new Map()
  for (const s of sides) {
    const k = keyOf(espnKey(s))
    const t = k !== null && byKey.has(k) ? byKey.get(k) : null
    if (!games.has(s.eventId)) games.set(s.eventId, { eventId: s.eventId, sides: [] })
    games.get(s.eventId).sides.push({ name: s.displayName, conference: t && t.conference ? String(t.conference) : null })
  }
  return [...games.values()]
}

// How many of the games a list of conferences would show: with a side in it, with both sides in it, and with neither.
export function listImpact(pairs, list) {
  const inList = new Set(list)
  let either = 0, both = 0
  for (const g of pairs) {
    const hits = g.sides.filter((x) => inList.has(x.conference)).length
    if (hits >= 1) either++
    if (g.sides.length === 2 && hits === 2) both++
  }
  return { games: pairs.length, either, both, neither: pairs.length - either }
}

// WHAT KIND of value a field holds, as a word. A whole number and a fractional one are told apart, and so are an empty string and a string, because the board's guards (src/cbbd.js, cbbdBoardMap) test exactly these and a
// guard that rejects the vendor's real type reads as "no value" on every team.
export const kindOf = (v) => {
  if (v === undefined) return 'absent'
  if (v === null) return 'null'
  if (typeof v === 'number') return Number.isFinite(v) ? (Number.isInteger(v) ? 'integer' : 'number') : 'non-finite'
  if (typeof v === 'string') return v.trim() === '' ? 'empty-string' : 'string'
  return typeof v
}
const field = (row, name) => (row !== null && typeof row === 'object' ? row[name] : undefined)
const tally = (rows, pick) => {
  const out = {}
  for (const r of rows) { const k = kindOf(pick(r)); out[k] = (Object.hasOwn(out, k) ? out[k] : 0) + 1 }
  return out
}
// The kinds of the fields the board would forward or join on, counted over every row. Kinds only: the VALUES are the vendor's data, and a committed artifact is not a place to keep them.
export function valueKinds(teams, ratings) {
  const net = (r) => { const k = field(r, 'rankings'); return k !== null && typeof k === 'object' ? k.net : undefined }
  return {
    teams: { id: tally(teams, (t) => field(t, 'id')), sourceId: tally(teams, (t) => field(t, 'sourceId')), conference: tally(teams, (t) => field(t, 'conference')) },
    ratings: { teamId: tally(ratings, (r) => field(r, 'teamId')), conference: tally(ratings, (r) => field(r, 'conference')), netRating: tally(ratings, (r) => field(r, 'netRating')), 'rankings.net': tally(ratings, net) },
  }
}

// Keys that more than one row holds: the join refuses such a key instead of choosing one of its rows.
export function duplicateKeys(rows, pick) {
  const seen = new Map()
  for (const r of rows) { const k = keyOf(pick(r)); if (k !== null && k !== '') seen.set(k, (seen.has(k) ? seen.get(k) : 0) + 1) }
  return [...seen.values()].filter((n) => n > 1).length
}

// For every team row that has a ratings row (by the team's id and the rating's teamId), whether the two rows name the same conference. Both rows carry one, so the board has to pick: this says whether the pick matters.
export function conferenceAgreement(teams, ratings) {
  const byTeam = new Map()
  for (const r of ratings) { const k = keyOf(field(r, 'teamId')); if (k !== null && k !== '') byTeam.set(k, r) }
  let compared = 0, agree = 0
  const different = []
  for (const t of teams) {
    const k = keyOf(field(t, 'id'))
    if (k === null || !byTeam.has(k)) continue
    compared++
    const a = field(t, 'conference'), b = field(byTeam.get(k), 'conference')
    if (a === b) agree++
    else different.push(`${a} / ${b}`)
  }
  return { compared, agree, different: different.length, examples: different.slice(0, 8) }
}

export const MAJOR = ['ACC', 'Big 12', 'Big East', 'Big Ten', 'Pac-12', 'SEC']
export const MID = ['American', 'A-10', 'Mountain West', 'WCC', 'MVC', 'CUSA', 'Sun Belt', 'MAC', 'CAA', 'Big West']

if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const ev = (id, a, b) => ({ id, competitions: [{ competitors: [
    { homeAway: 'home', team: { id: a[0], displayName: a[1], shortDisplayName: a[2], abbreviation: a[3] } },
    { homeAway: 'away', team: { id: b[0], displayName: b[1], shortDisplayName: b[2], abbreviation: b[3] } } ] }] })
  const events = [ev('E1', ['333', 'Alabama Crimson Tide', 'Alabama', 'ALA'], ['150', 'Duke Blue Devils', 'Duke', 'DUKE']),
                   ev('E2', ['2305', 'Kansas Jayhawks', 'Kansas', 'KU'], ['9999', 'Nowhere State Owls', 'Nowhere St', 'NWS']),
                   { id: 'E3' }, { id: 'E4', competitions: [{ competitors: [] }] }]
  const sides = sidesOf(events)
  ok(sides.length === 4, 'an event with no competitors, and one with no competitions, contribute no side')
  ok(sides[0].id === '333' && typeof sides[0].id === 'string', 'a team id is read as a string')
  ok(sidesOf(null).length === 0 && sidesOf(undefined).length === 0, 'no events is no sides, not a throw')
  const teams = [ { id: 1, sourceId: '333', displayName: 'Alabama Crimson Tide', shortDisplayName: 'Alabama', abbreviation: 'ALA', conference: 'SEC' },
                  { id: 2, sourceId: 150, displayName: 'Duke Blue Devils', shortDisplayName: 'Duke', abbreviation: 'DUKE', conference: 'ACC' },
                  { id: 3, sourceId: '2305', displayName: 'Kansas Jayhawks', shortDisplayName: 'Kansas', abbreviation: 'KAN', conference: 'Big 12' },
                  { id: 4, sourceId: '77', displayName: 'Alabama Crimson Tide', shortDisplayName: 'Bama', abbreviation: 'ALA', conference: 'SEC' } ]
  const byId = joinBy(sides, teams, METHODS[0].espn, METHODS[0].cbbd)
  ok(byId.sides === 4 && byId.matched === 3 && byId.unmatched === 1 && byId.ambiguous === 0, 'the id join: 3 of 4 (a numeric sourceId matches a string id, 9999 matches nothing)')
  const byName = joinBy(sides, teams, METHODS[1].espn, METHODS[1].cbbd)
  ok(byName.matched === 2 && byName.ambiguous === 1, 'the displayName join: Duke and Kansas match, Alabama is ambiguous because two vendor rows carry the name, and an ambiguous side is NOT counted as matched')
  const byAbbr = joinBy(sides, teams, METHODS[3].espn, METHODS[3].cbbd)
  ok(byAbbr.matched === 1 && byAbbr.ambiguous === 1 && byAbbr.unmatched === 2, 'the abbreviation join: Duke only (KU is not KAN, ALA is ambiguous, NWS is absent)')
  ok(joinBy([{ id: '33' }], [{ sourceId: '333' }], (s) => s.id, (t) => t.sourceId).matched === 0, 'an id that is a prefix of another does not match it')
  ok(joinBy([{ id: null }], [{ sourceId: null }], (s) => s.id, (t) => t.sourceId).matched === 0, 'a missing id on both sides is not a match')
  const rj = ratingsJoin(teams, [ { teamId: 1 }, { teamId: 2 }, { teamId: 42 } ])
  ok(rj.ratingsWithATeam === 2 && rj.teamsWithARating === 2, 'ratings join: a rating with no team row and a team with no rating are both counted apart')
  const ct = conferenceTable([ { conference: 'SEC', rankings: { net: 3 } }, { conference: 'SEC', rankings: { net: 40 } }, { conference: 'SEC', rankings: { net: 100 } }, { conference: 'MAC', rankings: { net: 200 } }, { conference: 'MAC', rankings: {} }, { conference: null, rankings: { net: 7 } } ])
  ok(ct[0].conference === 'SEC' && ct[1].conference === '(none)' && ct[1].best === 7 && ct[2].conference === 'MAC', 'the conference table sorts by best rank (3, 7, 200), and a team with no conference is a row of its own')
  const sec = ct.find((r) => r.conference === 'SEC')
  ok(sec.teams === 3 && sec.best === 3 && sec.median === 40 && sec.worst === 100, 'SEC: 3 teams, best 3, median 40, worst 100')
  const mac = ct.find((r) => r.conference === 'MAC')
  ok(mac.teams === 2 && mac.unranked === 1 && mac.best === 200 && mac.median === 200, 'MAC: a team with no net rank is counted, as unranked, and is not a rank of zero')
  ok(median([1, 2, 3, 4]) === 2.5 && median([]) === null, 'median of an even count is the mean of the middle two, of none is null')
  const tonight = conferencesTonight(sides, teams, METHODS[0].espn, METHODS[0].cbbd)
  const get = (c) => tonight.find((r) => r.conference === c)
  ok(get('SEC').gamesWithEitherSide === 1 && get('ACC').gamesWithEitherSide === 1 && get('Big 12').gamesWithEitherSide === 1 && get('(unjoined)').gamesWithEitherSide === 1, 'tonight: each conference has its game, and the game with an unjoined side is counted under (unjoined)')
  ok(tonight.every((r) => r.gamesWithBothSides === 0), 'tonight: no game here has both sides in one conference, so no conference counts one as both')
  const empty = conferencesTonight([ { eventId: 'E8', id: '' }, { eventId: 'E8', id: '5' } ], [ { sourceId: '', conference: 'GHOST' }, { sourceId: '5', conference: 'SEC' } ], METHODS[0].espn, METHODS[0].cbbd)
  ok(!empty.some((r) => r.conference === 'GHOST'), 'tonight: an empty id on a side does not join a vendor row whose sourceId is empty')
  const same = conferencesTonight(sidesOf([ev('E9', ['333', 'A', 'A', 'A'], ['334', 'B', 'B', 'B'])]), [ { sourceId: '333', conference: 'SEC' }, { sourceId: '334', conference: 'SEC' } ], METHODS[0].espn, METHODS[0].cbbd)
  ok(same[0].gamesWithEitherSide === 1 && same[0].gamesWithBothSides === 1, 'a game between two teams of one conference counts once as either and once as both')
  const pairs = gamePairs(sides, teams, METHODS[0].espn, METHODS[0].cbbd)
  ok(pairs.length === 2 && pairs[0].sides.length === 2 && pairs[1].sides[1].conference === null, 'pairs: one row per game, a side with no vendor team has a null conference (E3 and E4 had no sides, so no row)')
  ok(listImpact(pairs, ['SEC']).either === 1 && listImpact(pairs, ['SEC']).both === 0 && listImpact(pairs, ['SEC']).neither === 1, 'impact: one game has an SEC side, none has two, one has none')
  ok(listImpact(pairs, ['SEC', 'ACC']).both === 1 && listImpact(pairs, ['SEC', 'ACC']).either === 1, 'impact: a game whose two sides are in the list (SEC and ACC) counts once as either and once as both')
  ok(listImpact(pairs, ['Big 12']).either === 1 && listImpact(pairs, ['Big 12']).both === 0, 'impact: a game with one side in the list and one outside it is "either" and not "both"')
  ok(listImpact(pairs, []).either === 0 && listImpact(pairs, []).neither === 2, 'impact: an empty list shows nothing')
  ok(listImpact([ { sides: [ { conference: null }, { conference: null } ] } ], ['SEC']).either === 0, 'impact: a null conference is not in any list')
  ok(MAJOR.length === 6 && new Set([...MAJOR, ...MID]).size === MAJOR.length + MID.length, 'the two candidate lists name 6 and 10 conferences and share none')
  ok([kindOf(undefined), kindOf(null), kindOf(3), kindOf(3.5), kindOf(NaN), kindOf('  '), kindOf('x'), kindOf(true), kindOf({})].join() === 'absent,null,integer,number,non-finite,empty-string,string,boolean,object', 'kindOf names every kind: absent, null, integer, number, non-finite, empty-string, string, boolean, object')
  ok(kindOf(Infinity) === 'non-finite' && kindOf(0) === 'integer' && kindOf(-2.5) === 'number' && kindOf('0') === 'string', 'kindOf: infinity is non-finite, zero is an integer, a negative fraction is a number, the string "0" is a string and not a number')
  const vk = valueKinds([ { id: 1, sourceId: '333', conference: 'SEC' }, { id: 2, sourceId: 150, conference: '' }, { id: 3 }, null ],
                        [ { teamId: 1, conference: 'SEC', netRating: 12.5, rankings: { net: 4 } }, { teamId: 2, netRating: 7, rankings: {} }, { teamId: '3', netRating: null }, undefined ])
  ok(JSON.stringify(vk.teams.sourceId) === '{"string":1,"integer":1,"absent":2}' && JSON.stringify(vk.teams.conference) === '{"string":1,"empty-string":1,"absent":2}' && JSON.stringify(vk.teams.id) === '{"integer":3,"absent":1}', 'valueKinds, teams: a string and a number sourceId are told apart, an empty conference is not a conference, and a null row counts as absent rather than throwing')
  ok(JSON.stringify(vk.ratings.netRating) === '{"number":1,"integer":1,"null":1,"absent":1}' && JSON.stringify(vk.ratings['rankings.net']) === '{"integer":1,"absent":3}' && JSON.stringify(vk.ratings.teamId) === '{"integer":2,"string":1,"absent":1}', 'valueKinds, ratings: a fractional and a whole netRating are told apart, rankings.net is absent when rankings is empty or missing, and a string teamId is not an integer')
  ok(duplicateKeys([ { sourceId: '1' }, { sourceId: 1 }, { sourceId: '2' }, { sourceId: null }, { sourceId: '' }, { sourceId: '' } ], (t) => t.sourceId) === 1 && duplicateKeys([], (t) => t.sourceId) === 0, 'duplicateKeys: "1" and 1 are one key held twice, a null or empty key is not a key, and no rows is none')
  const ca = conferenceAgreement([ { id: 1, conference: 'SEC' }, { id: 2, conference: 'ACC' }, { id: 3, conference: 'MAC' }, { id: 9, conference: 'X' } ], [ { teamId: 1, conference: 'SEC' }, { teamId: 2, conference: 'Big East' }, { teamId: 3, conference: null } ])
  ok(ca.compared === 3 && ca.agree === 1 && ca.different === 2 && ca.examples.join('|') === 'ACC / Big East|MAC / null', 'conferenceAgreement: three teams have a rating (the fourth is not compared), one agrees, a different conference and a null one both count as differing')
  ok(seasonOf(new Date('2026-12-02T12:00:00Z')) === 2027 && seasonOf(new Date('2027-03-01T12:00:00Z')) === 2027 && seasonOf(new Date('2027-06-30T23:59:00Z')) === 2027 && seasonOf(new Date('2027-07-01T00:00:00Z')) === 2028, 'the season is the ending year, June is still this one, and July starts the next')
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad === 0 ? 0 : 1)
}

const RELAY = process.env.RELAY && process.env.RELAY.trim() !== '' ? process.env.RELAY.replace(/\/$/, '') : 'https://field-relay-nba.jeffunglesbee.workers.dev'
const ADMIN = typeof process.env.FIELD_MCP_SECRET === 'string' && process.env.FIELD_MCP_SECRET.trim() !== '' ? process.env.FIELD_MCP_SECRET.trim() : undefined
const DATE = process.env.DATE && /^\d{4}-\d{2}-\d{2}$/.test(process.env.DATE) ? process.env.DATE : etDay(new Date())
const SEASON = seasonOf(new Date())

async function getJson(url, headers) {
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(45000) })
    const text = await r.text()
    let body = null
    try { body = JSON.parse(text) } catch (_) { body = null }
    return { status: r.status, body, bytes: text.length }
  } catch (e) { return { status: `ERR ${String(e && e.message).slice(0, 80)}`, body: null, bytes: 0 } }
}

if (!ADMIN) { console.log('NOT OBSERVABLE: FIELD_MCP_SECRET is empty in this run, so the relay refuses every /cbbd read (401) and nothing about the vendor was measured.'); process.exit(1) }
const auth = { Authorization: `Bearer ${ADMIN}` }
const d8 = DATE.replace(/-/g, '')
const espn = await getJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=${d8}&groups=50&limit=400`, {})
const teamsR = await getJson(`${RELAY}/cbbd/teams?season=${SEASON}`, auth)
const ratingsR = await getJson(`${RELAY}/cbbd/ratings/adjusted?season=${SEASON}`, auth)
const confR = await getJson(`${RELAY}/cbbd/conferences`, auth)

const line = (s = '') => console.log(s)
line(`relay ${RELAY}  date ${DATE}  season ${SEASON}`)
line(`reads: ESPN board ${espn.status} (${espn.bytes} bytes)  /cbbd/teams ${teamsR.status} (${teamsR.bytes})  /cbbd/ratings/adjusted ${ratingsR.status} (${ratingsR.bytes})  /cbbd/conferences ${confR.status} (${confR.bytes})`)
const events = espn.body && Array.isArray(espn.body.events) ? espn.body.events : null
const teams = Array.isArray(teamsR.body) ? teamsR.body : null
const ratings = Array.isArray(ratingsR.body) ? ratingsR.body : null
const confs = Array.isArray(confR.body) ? confR.body : null
if (!events || !teams || !ratings || !confs) {
  line(`NOT OBSERVABLE: a read did not answer with the shape it needs (ESPN events ${events ? 'ok' : 'missing'}, teams ${teams ? 'ok' : 'missing'}, ratings ${ratings ? 'ok' : 'missing'}, conferences ${confs ? 'ok' : 'missing'}).`)
  process.exit(1)
}
const sides = sidesOf(events)
const out = { at: new Date().toISOString(), relay: RELAY, date: DATE, season: SEASON, counts: { events: events.length, sides: sides.length, teams: teams.length, ratings: ratings.length, conferences: confs.length } }
line(`counts: ${events.length} events, ${sides.length} sides, ${teams.length} vendor teams, ${ratings.length} ratings rows, ${confs.length} vendor conferences`)
line(`vendor team row keys: ${Object.keys(teams[0]).join(', ')}`)
line(`vendor ratings row keys: ${Object.keys(ratings[0]).join(', ')}   rankings keys: ${ratings[0].rankings ? Object.keys(ratings[0].rankings).join(', ') : 'none'}`)
out.teamKeys = Object.keys(teams[0])
out.ratingsKeys = Object.keys(ratings[0])
out.kinds = valueKinds(teams, ratings)
out.duplicates = { teamsBySourceId: duplicateKeys(teams, (t) => field(t, 'sourceId')), ratingsByTeamId: duplicateKeys(ratings, (r) => field(r, 'teamId')) }
out.conferenceAgreement = conferenceAgreement(teams, ratings)
line('')
line('VALUE KINDS over every vendor row (the kinds, never the values; integer = a whole number, number = a fractional one):')
for (const [group, fields] of Object.entries(out.kinds)) for (const [name, t] of Object.entries(fields)) line(`  ${group}.${name}`.padEnd(28) + JSON.stringify(t))
line(`keys held by more than one row: teams by sourceId ${out.duplicates.teamsBySourceId}, ratings by teamId ${out.duplicates.ratingsByTeamId}`)
line(`conference named by the team row and by the ratings row of the same team: ${out.conferenceAgreement.agree} of ${out.conferenceAgreement.compared} agree${out.conferenceAgreement.different ? `; differ: ${out.conferenceAgreement.examples.join('; ')}` : ''}`)
out.joins = METHODS.map((m) => ({ method: m.name, ...joinBy(sides, teams, m.espn, m.cbbd) }))
line('')
line('JOIN of every side on ESPN\'s board to the vendor\'s team table, by key:')
for (const j of out.joins) line(`  ${j.method.padEnd(34)} matched ${String(j.matched).padStart(4)} of ${j.sides}   ambiguous ${j.ambiguous}   none ${j.unmatched}${j.unmatched ? '   e.g. ' + j.unmatchedKeys.slice(0, 8).join('; ') : ''}`)
out.ratingsJoin = ratingsJoin(teams, ratings)
line(`ratings rows with a team row: ${out.ratingsJoin.ratingsWithATeam} of ${out.ratingsJoin.ratings}; team rows with a rating: ${out.ratingsJoin.teamsWithARating} of ${out.ratingsJoin.teams}`)
out.conferenceTable = conferenceTable(ratings)
line('')
line('CONFERENCES on the vendor\'s ratings rows (teams; best / median / worst of the vendor\'s own net rank), best first:')
for (const r of out.conferenceTable) line(`  ${String(r.conference).padEnd(28)} ${String(r.teams).padStart(3)} teams   ${String(r.best).padStart(4)} / ${String(r.median).padStart(5)} / ${String(r.worst).padStart(4)}${r.unranked ? `   (${r.unranked} unranked)` : ''}`)
const idMethod = METHODS[0]
out.tonight = conferencesTonight(sides, teams, idMethod.espn, idMethod.cbbd)
line('')
line(`CONFERENCES TONIGHT (${DATE}, joined by ${idMethod.name}): games with either side / both sides in it`)
for (const r of out.tonight) line(`  ${String(r.conference).padEnd(28)} ${String(r.gamesWithEitherSide).padStart(3)} / ${String(r.gamesWithBothSides).padStart(3)}`)
const pairs = gamePairs(sides, teams, idMethod.espn, idMethod.cbbd)
out.pairs = pairs
const extra = typeof process.env.CONFERENCES === 'string' && process.env.CONFERENCES.trim() !== '' ? process.env.CONFERENCES.split(',').map((x) => x.trim()).filter((x) => x !== '') : null
const lists = [ { name: 'MAJOR (6, a candidate)', list: MAJOR }, { name: 'MAJOR + MID (16, a candidate)', list: [...MAJOR, ...MID] } ]
if (extra) lists.push({ name: `CONFERENCES input (${extra.length})`, list: extra })
out.impact = lists.map((l) => ({ name: l.name, list: l.list, ...listImpact(pairs, l.list) }))
line('')
line(`GAMES A LIST OF CONFERENCES WOULD SHOW on ${DATE} (of ${pairs.length}): with a side in it / with both sides in it / with neither`)
for (const i of out.impact) line(`  ${i.name.padEnd(34)} ${String(i.either).padStart(3)} / ${String(i.both).padStart(3)} / ${String(i.neither).padStart(3)}`)
const known = new Set(out.conferenceTable.map((r) => String(r.conference)))
const unknownNames = lists.flatMap((l) => l.list).filter((c) => !known.has(c))
line(unknownNames.length ? `  NOT a vendor conference name (check the spelling): ${[...new Set(unknownNames)].join(', ')}` : '  every name in these lists is a vendor conference name')
line('')
line(`COVERAGE: ${sides.length} sides over ${events.length} events on ONE day (${DATE}); the join keys are tried against ${teams.length} vendor team rows of season ${SEASON}; four keys. NOT covered: another day, a team the vendor lacks for this season, a name ESPN changes tomorrow, and whether the vendor's ratings are current to the day (its rows carry no date).`)

mkdirSync('outbox', { recursive: true })
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const text = JSON.stringify(out, null, 2)
if (text.includes(ADMIN)) { console.error('FATAL: the admin bearer is in the artifact; it was NOT written'); process.exit(2) }
writeFileSync(`outbox/cbb-board-probe-${stamp}.json`, text)
line(`wrote outbox/cbb-board-probe-${stamp}.json`)
