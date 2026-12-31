#!/usr/bin/env node
// bsd-player-numbers-probe.mjs: what does BSD hold of the player numbers the player plan needs, per competition, this season and last?
//
// Step 1 of field-laboratory docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md ("Ask the provider what it holds"). PROBE ONLY, reads only. Nothing here ships and nothing is
// stored but this run's own two outbox files. It answers the plan's "Check these first" rows that belong to step 1:
//   1. Last season has player numbers             -> player-stats for one finished match a year before, in every competition, and how many events that season holds
//   2. A real 0 can be told from "not recorded"   -> each measure's zeros and nulls, and each side's players added up against that side's own team total
//   3. The key has no daily limit                 -> every response header name seen, and any rate-limit header with its first and last value
//   4. A player keeps one id across seasons       -> the same club's player ids in both seasons, and the name each shared id carries in each season
// plus the provider's coverage list, its league list (is every competition on it, does it name friendlies or preseason) and the `stage` values its events carry.
//
// WHAT IS COMMITTED: counts, per-side sums of one match, key names, and at most five names per competition where a name check fails. No player's row and no player's
// number is written out: whether FIELD may store and show the provider's player numbers is the owner's question, before step 3 of that plan, and this probe does not
// answer it by publishing them.
//
// The competitions are read from src/index.js (V2_LEAGUES, every integer bsdLeagueId, first slug wins, as BSD_LEAGUE_ID_TO_SLUG does), not copied here.
// Shapes were read before this was written (outbox/cc-session-2026-12-31-player-plan-step-1.md): through the relay's own read routes on 2026-12-31, an events list is
// {count,next,previous,results}, a row carries season_id, status, stage, home_team_id and away_team_id, and a team sheet player is {id,name,short_name,position,...};
// player-stats ({event_id,count,player_stats[]}, numbers, no name and no position on a row) and stats ({stats:{home,away}, average_positions:{home[],away[]}} with
// player_id, name and pos) are as outbox/bsd-gio-fields-20261215T175542Z.json recorded them. The sandbox cannot reach sports.bzzoiro.com and the token lives in CI.
//
// Controls (a broken control makes the run exit 1): the league table parsed from src/index.js must hold `epl` = 1; league 1 must yield a finished match whose
// player-stats answer 200 with at least 20 rows; a nonexistent event's player-stats must yield no rows. A refusal (401, 402, 403, 429) stops the run where it happens.
// Coverage is printed where the verdict is (Rule 91): calls made of the declared budget, competitions read of competitions parsed, and one match a season in each.
//
//   node scripts/bsd-player-numbers-probe.mjs --self-test
//   BSD_API_TOKEN=... node scripts/bsd-player-numbers-probe.mjs --live [--out outbox/bsd-player-numbers-<stamp>]
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

export const BASE = 'https://sports.bzzoiro.com'
// Rule 78: the budget is declared here and the call after it throws. It is the worst case for the 11 competitions the relay has today:
// 1 (negative control) + 11 x 8 (a list, a wider list when the first has no finished match, the list a year before, last season's event count, two player-stats,
// two team stats) + 11 (last season's team sheets) + 3 (league list pages) + 1 (coverage list) + 1 (player directory) + 11 (this season's team sheets) = 116.
// A run with no wider list and a two-page league list makes 104.
export const CALL_BUDGET = 116
export const worstCase = n => 1 + n * 8 + n + 3 + 1 + 1 + n
export const GAP_MS = 250 // 4 a second at most, under the documented ceiling of 10 (scripts/bsd-request-budget.mjs)
export const REFUSALS = [401, 402, 403, 429]
export const SETTLE_MS = 6 * 3600000 // a match is read only once its kickoff is 6 hours old, so its numbers have settled
const DAY = 86400000
// Read from the relay's own BSD calls (src/index.js bsdHeaders), as scripts/bsd-gio-fields-probe.mjs did.
export const headersFor = token => ({ Authorization: `Token ${token}`, 'User-Agent': 'FIELD/1.0', Accept: 'application/json' })

// [the plan's word, the player row's field, the team's fields to compare with (the first that adds up wins), is it one of the plan's step 2 measures]
// Step 2 names: minutes, start, position, shot, on target, xG, goal, assist, pass, tackle, interception, duel, card. Start and position are not on a player row
// (read 2026-12-15); they come from the team sheet, which this probe reads apart.
export const MEASURES = [
  ['minutes', 'minutes_played', [], true],
  ['goal', 'goals', [], true],
  ['assist', 'goal_assist', [], true],
  ['shot', 'total_shots', ['total_shots'], true],
  ['on target', 'shots_on_target', ['shots_on_target'], true],
  ['xG', 'expected_goals', ['expected_goals'], true],
  ['pass', 'total_pass', ['passes'], true],
  ['tackle', 'total_tackle', ['total_tackles', 'tackles'], true],
  ['interception', 'interception', ['interceptions'], true],
  ['duel won', 'duel_won', [], true],
  ['duel lost', 'duel_lost', [], true],
  ['yellow card', 'yellow_card', ['yellow_cards'], true],
  ['red card', 'red_card', ['red_cards'], true],
  ['accurate pass', 'accurate_pass', ['accurate_passes'], false],
  ['chance created', 'key_pass', [], false],
  ['xA', 'expected_assists', [], false],
  ['foul', 'fouls', ['fouls'], false],
  ['offside', 'total_offside', ['offsides'], false],
  ['clearance', 'total_clearance', ['clearances'], false],
]
export const PLAN_FIELDS = MEASURES.filter(m => m[3]).map(m => m[1])
// A whole number must add up exactly. xG is a sum of decimals the provider rounds per player, so it gets room.
export const FLOAT_FIELDS = new Set(['expected_goals', 'expected_assists'])
export const FLOAT_ROOM = 0.15

/** Every competition the relay has a BSD league id for: [{slug, id}], distinct by id, the first slug winning (as BSD_LEAGUE_ID_TO_SLUG). */
export function parseLeagues(source) {
  const out = []
  const seen = new Set()
  for (const m of source.matchAll(/^\s*'?([a-z0-9_]+)'?:\s*\{[^\n]*?\bbsdLeagueId:\s*(\d+)\b/gm)) {
    const id = Number(m[2])
    if (!Number.isInteger(id) || seen.has(id)) continue
    seen.add(id)
    out.push({ slug: m[1], id })
  }
  return out
}

const sleep = ms => new Promise(r => setTimeout(r, ms))
const notNull = x => x !== null && x !== undefined
const isNum = v => typeof v === 'number' && Number.isFinite(v)
const round2 = x => Math.round(x * 100) / 100

export class Refused extends Error {
  constructor(path, status) { super(`refused: HTTP ${status} on ${path}`); this.path = path; this.status = status }
}

/** A budgeted, spaced GET. The call after the budget throws and is not made; a refusal throws after it is counted; a network failure is status 0, not a throw. */
export function makeClient(token, fetchImpl = fetch, budget = CALL_BUDGET, gapMs = GAP_MS) {
  let calls = 0
  const headerSeen = {}
  const statuses = {}
  let rateFirst = null, rateLast = null
  return {
    get calls() { return calls },
    get left() { return budget - calls },
    headerSeen, statuses,
    get rateFirst() { return rateFirst },
    get rateLast() { return rateLast },
    async get(path) {
      if (calls >= budget) throw new Error(`call budget ${budget} spent before ${path}`)
      if (calls > 0 && gapMs > 0) await sleep(gapMs)
      calls++
      const t0 = Date.now()
      let r, text
      try {
        r = await fetchImpl(`${BASE}${path}`, { headers: headersFor(token), signal: AbortSignal.timeout(30000) })
        text = await r.text()
      } catch (e) {
        statuses[0] = (statuses[0] || 0) + 1
        return { path, status: 0, bytes: 0, ms: Date.now() - t0, body: null, error: String(e?.name || e?.message || e) }
      }
      const rate = {}
      for (const [k, v] of r.headers.entries()) {
        const name = k.toLowerCase()
        headerSeen[name] = (headerSeen[name] || 0) + 1
        // A value is kept short, and one that carries the token is never kept: these files are committed to a public repository.
        if (/ratelimit|rate-limit|retry-after|quota/i.test(name)) rate[name] = token && String(v).includes(token) ? '<redacted>' : String(v).slice(0, 80)
      }
      if (Object.keys(rate).length) { if (!rateFirst) rateFirst = { call: calls, ...rate }; rateLast = { call: calls, ...rate } }
      statuses[r.status] = (statuses[r.status] || 0) + 1
      if (REFUSALS.includes(r.status)) throw new Refused(path, r.status)
      let body = null
      try { body = JSON.parse(text) } catch { body = null }
      return { path, status: r.status, bytes: text.length, ms: Date.now() - t0, body }
    },
  }
}

const rowsOf = body => (Array.isArray(body) ? body : Array.isArray(body?.results) ? body.results : [])
const byNewest = (a, b) => String(b.event_date).localeCompare(String(a.event_date))
/** The finished matches of a list whose kickoff is at least the settle time old, newest first. */
export const finishedOf = (rows, now) => rows.filter(e => e && e.status === 'finished' && notNull(e.id) && Date.parse(e.event_date) <= now - SETTLE_MS).sort(byNewest)
const clubsOf = e => [e.home_team_id, e.away_team_id].filter(notNull)

/**
 * This season's match and last season's, chosen together so that one club plays in both when the lists allow it.
 * This season is the season of the newest finished match of `rowsA`; last season's match is a finished match of `rowsB` of ANOTHER season.
 * Preference: a shared club with xG on both matches, then a shared club, then no shared club (sharedTeamId null, never guessed). Null when `rowsA` has no finished match.
 */
export function pickPair(rowsA, rowsB, now) {
  const finA = finishedOf(rowsA, now)
  if (!finA.length) return null
  const season = finA[0].season_id
  const cands = finA.filter(e => e.season_id === season)
  const prevs = finishedOf(rowsB, now).filter(e => notNull(e.season_id) && e.season_id !== season)
  for (const needXg of [true, false]) {
    for (const c of cands) {
      if (needXg && c.has_xg !== true) continue
      const sharing = prevs.filter(p => clubsOf(p).some(t => clubsOf(c).includes(t)))
      const pool = needXg ? sharing.filter(p => p.has_xg === true) : sharing
      if (pool.length) return { cur: c, prev: pool[0], sharedTeamId: clubsOf(c).find(t => clubsOf(pool[0]).includes(t)) }
    }
  }
  return { cur: cands.find(e => e.has_xg === true) ?? cands[0], prev: prevs.find(e => e.has_xg === true) ?? prevs[0] ?? null, sharedTeamId: null }
}

/** The rows of players who played. When no row has minutes, every row is kept and the caller is told the minutes are not recorded. */
export function playedRows(rows) {
  const played = rows.filter(r => isNum(r.minutes_played) && r.minutes_played > 0)
  return played.length ? { rows: played, minutesRecorded: true } : { rows, minutesRecorded: false }
}

/** One measure over the given rows: how many rows, zeros, nulls, non-zero values, and the sum. `absent` when no row has the key at all. */
export function summarizeMeasure(rows, field) {
  let zeros = 0, nulls = 0, nonzero = 0, sum = 0, has = 0
  for (const r of rows) {
    if (Object.prototype.hasOwnProperty.call(r, field)) has++
    const v = r[field]
    if (!isNum(v)) nulls++
    else if (v === 0) zeros++
    else { nonzero++; sum += v }
  }
  return { n: rows.length, absent: rows.length > 0 && has === 0, zeros, nulls, nonzero, sum: round2(sum) }
}

const closeEnough = (field, a, b) => (FLOAT_FIELDS.has(field) ? Math.abs(a - b) <= FLOAT_ROOM : a === b)

/** Each side's players added up beside that side's own team total. Null when the match statistics carry no number under any of the team's field names. */
export function compareWithTeam(rows, field, teamFields, ev, stats) {
  if (!stats || !teamFields.length) return null
  const mine = teamId => round2(rows.filter(r => r.team_id === teamId).reduce((a, r) => a + (isNum(r[field]) ? r[field] : 0), 0))
  const players = { home: mine(ev.home_team_id), away: mine(ev.away_team_id) }
  const tried = teamFields.map(tf => ({ teamField: tf, home: isNum(stats.home?.[tf]) ? stats.home[tf] : null, away: isNum(stats.away?.[tf]) ? stats.away[tf] : null })).filter(t => t.home !== null || t.away !== null)
  if (!tried.length) return null
  const adds = t => ['home', 'away'].every(s => t[s] === null || closeEnough(field, players[s], t[s]))
  const hit = tried.find(adds) ?? tried[0]
  return { players, teamField: hit.teamField, team: { home: hit.home, away: hit.away }, addsUp: adds(hit) }
}

/**
 * What one measure's numbers say:
 *   absent                         no row has the key
 *   no_rows                        there were no rows to read
 *   unknown_all_null               no row has a number
 *   recorded_matches_team          non-zero somewhere, and each side adds up to the team's own total
 *   recorded_differs_from_team     non-zero somewhere, and a side does not add up
 *   recorded                       non-zero somewhere, and the team has no total to compare with
 *   unknown_zero_but_team_nonzero  0 (or nothing) on every row while a team's own total is above 0: not recorded for players
 *   all_zero_undetermined          0 on every row and no team total above 0 to say otherwise: one match cannot tell
 */
export function classify(s, cmp) {
  if (s.absent) return 'absent'
  if (s.n === 0) return 'no_rows'
  if (s.nulls === s.n) return 'unknown_all_null'
  if (s.nonzero > 0) return cmp ? (cmp.addsUp ? 'recorded_matches_team' : 'recorded_differs_from_team') : 'recorded'
  return cmp && (cmp.team.home > 0 || cmp.team.away > 0) ? 'unknown_zero_but_team_nonzero' : 'all_zero_undetermined'
}

const avgRows = statsBody => ['home', 'away'].flatMap(k => (Array.isArray(statsBody?.average_positions?.[k]) ? statsBody.average_positions[k] : []))

/** What the match statistics' average positions carry: entries, how many with an id, a name, a position, and how many of those ids are player rows of the match. */
export function avgPositionFacts(statsBody, rows) {
  const all = avgRows(statsBody)
  const ids = new Set(rows.map(r => r.player_id).filter(notNull))
  return {
    n: all.length, withId: all.filter(p => notNull(p.player_id)).length, withName: all.filter(p => typeof p.name === 'string' && p.name).length,
    withPos: all.filter(p => typeof p.pos === 'string' && p.pos).length, positions: [...new Set(all.map(p => p.pos).filter(x => typeof x === 'string'))].sort(),
    idsAmongRows: all.filter(p => notNull(p.player_id) && ids.has(p.player_id)).length,
  }
}

/** Does a row key say who the player is, where he plays or whether he started? Read word by word: `total_opposition_half_passes` holds the letters of "position"
 *  and is a pass count (the first run listed it, and its sister key, as position keys). */
export const isIdentityKey = k => String(k).toLowerCase().split('_').some(w => ['name', 'position', 'positions', 'pos', 'captain'].includes(w) || w.startsWith('substitut') || w.startsWith('start'))

/** Every measure of one match: the played rows summarised, compared with the team totals, and classified. */
export function readMatch(ev, psBody, statsBody) {
  const all = Array.isArray(psBody?.player_stats) ? psBody.player_stats : []
  const { rows, minutesRecorded } = playedRows(all)
  const stats = statsBody?.stats ?? null
  const measures = {}
  for (const [word, field, teamFields, inPlan] of MEASURES) {
    const s = summarizeMeasure(rows, field)
    const cmp = compareWithTeam(rows, field, teamFields, ev, stats)
    measures[field] = { word, inPlan, ...s, team: cmp, verdict: classify(s, cmp) }
  }
  const keys = new Set(), nested = new Set()
  for (const r of all) for (const [k, v] of Object.entries(r)) { keys.add(k); if (v && typeof v === 'object' && !Array.isArray(v)) for (const k2 of Object.keys(v)) nested.add(`${k}.${k2}`) }
  // What the team calls duels, beside the two ways of adding the players' duels up, for step 2's definition. Not judged here.
  const duels = stats ? Object.fromEntries([['home', ev.home_team_id], ['away', ev.away_team_id]].map(([side, id]) => {
    const mine = rows.filter(r => r.team_id === id)
    const won = mine.reduce((a, r) => a + (isNum(r.duel_won) ? r.duel_won : 0), 0)
    const lost = mine.reduce((a, r) => a + (isNum(r.duel_lost) ? r.duel_lost : 0), 0)
    return [side, { team: isNum(stats[side]?.duels) ? stats[side].duels : null, won, wonPlusLost: won + lost }]
  })) : null
  return {
    rows: all.length, played: rows.length, minutesRecorded, declaredCount: isNum(psBody?.count) ? psBody.count : null,
    idsNull: all.filter(r => !notNull(r.player_id)).length,
    bySide: { home: all.filter(r => r.team_id === ev.home_team_id).length, away: all.filter(r => r.team_id === ev.away_team_id).length, other: all.filter(r => r.team_id !== ev.home_team_id && r.team_id !== ev.away_team_id).length },
    keyCount: keys.size, nonNullKeys: [...keys].filter(k => all.some(r => notNull(r[k]))).sort(), nestedKeys: [...nested].sort(),
    nameOrPositionKeys: [...keys].filter(isIdentityKey).sort(),
    measures, duels, avgPositions: statsBody ? avgPositionFacts(statsBody, all) : null,
  }
}

/** The plan's step 2 number fields of one match, by what one match says about them. */
export function planTally(match) {
  const t = { withNumbers: [], zeroInThisMatch: [], notRecorded: [] }
  for (const f of PLAN_FIELDS) {
    const v = match.measures[f].verdict
    if (v.startsWith('recorded')) t.withNumbers.push(f)
    else if (v === 'all_zero_undetermined') t.zeroInThisMatch.push(f)
    else t.notRecorded.push(f)
  }
  return t
}

/** The same club's player ids in two seasons. Rows with no id are counted apart and never matched. */
export function overlap(curRows, prevRows, teamId) {
  const idsOf = rows => new Set(rows.filter(r => r.team_id === teamId && notNull(r.player_id)).map(r => r.player_id))
  const nullOf = rows => rows.filter(r => r.team_id === teamId && !notNull(r.player_id)).length
  const a = idsOf(curRows), b = idsOf(prevRows)
  return { cur: a.size, prev: b.size, both: [...a].filter(x => b.has(x)), curNoId: nullOf(curRows), prevNoId: nullOf(prevRows) }
}

export const normName = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const lastWord = s => s.split(' ').pop()
const sideOf = (lineupsBody, teamId) => ['home', 'away'].map(k => lineupsBody?.lineups?.[k]).find(t => t && t.team_id === teamId) ?? null
const everyone = t => [...(Array.isArray(t?.players) ? t.players : []), ...(Array.isArray(t?.substitutes) ? t.substitutes : [])]
const sheetPlayers = lineupsBody => ['home', 'away'].flatMap(k => everyone(lineupsBody?.lineups?.[k]))

/** What a team sheet carries for both sides: players, how many have no id, how many have a position, the position letters. */
export function sheetFacts(lineupsBody) {
  const all = sheetPlayers(lineupsBody)
  return {
    status: lineupsBody?.lineup_status ?? null, players: all.length, starters: ['home', 'away'].reduce((a, k) => a + (Array.isArray(lineupsBody?.lineups?.[k]?.players) ? lineupsBody.lineups[k].players.length : 0), 0),
    noId: all.filter(p => !notNull(p.id)).length,
    withPosition: all.filter(p => typeof p.position === 'string' && p.position.length > 0).length,
    positions: [...new Set(all.map(p => p.position).filter(x => typeof x === 'string'))].sort(),
  }
}

/** Are the ids of the players who played the ids on the team sheet? If the two were different id spaces, none would be. */
export function idsOnSheet(psBody, lineupsBody) {
  const { rows } = playedRows(Array.isArray(psBody?.player_stats) ? psBody.player_stats : [])
  const sheetIds = new Set(sheetPlayers(lineupsBody).map(p => p.id).filter(notNull))
  const ids = rows.map(r => r.player_id).filter(notNull)
  return { played: ids.length, onSheet: ids.filter(x => sheetIds.has(x)).length }
}

/** id -> every name a body gives that id: a team sheet's name and short_name, a statistics answer's average-position name. */
export function namesById(lineupsBody, statsBody) {
  const m = new Map()
  const add = (id, name) => { if (notNull(id) && typeof name === 'string' && name) m.set(id, [...(m.get(id) ?? []), name]) }
  for (const p of sheetPlayers(lineupsBody)) { add(p.id, p.name); add(p.id, p.short_name) }
  for (const p of avgRows(statsBody)) add(p.player_id, p.name)
  return m
}

/** For the ids found in both seasons: does the id carry the same name in each? `same` on an equal name, `surname` when only the last word is equal. */
export function namesAcross(curNames, prevNames, bothIds) {
  let checked = 0, same = 0, surname = 0
  const different = []
  for (const id of bothIds) {
    const a = (curNames.get(id) ?? []).map(normName).filter(Boolean), b = (prevNames.get(id) ?? []).map(normName).filter(Boolean)
    if (!a.length || !b.length) continue
    checked++
    if (a.some(x => b.includes(x))) same++
    else if (a.some(x => b.some(y => lastWord(x) === lastWord(y)))) surname++
    else if (different.length < 5) different.push(`${curNames.get(id)[0]} / ${prevNames.get(id)[0]}`)
  }
  return { checked, same, surname, different }
}

/** For the ids found in both seasons: is this season's name for that id on last season's team sheet for the same club? For a last season whose sheet has no ids. */
export function namesOnSheet(curNames, prevLineups, teamId, bothIds) {
  const prev = sideOf(prevLineups, teamId)
  if (!prev) return { checked: 0, found: 0, notFound: [], reason: 'last season\'s team sheet has no side for the club' }
  const prevNames = new Set(everyone(prev).flatMap(p => [normName(p.name), normName(p.short_name)]).filter(Boolean))
  let checked = 0, found = 0
  const notFound = []
  for (const id of bothIds) {
    const a = (curNames.get(id) ?? []).map(normName).filter(Boolean)
    if (!a.length) continue
    checked++
    if (a.some(x => prevNames.has(x))) found++
    else if (notFound.length < 5) notFound.push(curNames.get(id)[0])
  }
  return { checked, found, notFound, reason: null }
}

const tally = (rows, key) => rows.reduce((a, e) => { const k = String(e?.[key] ?? 'null'); a[k] = (a[k] || 0) + 1; return a }, {})
const listFacts = (answer, now) => { const rows = rowsOf(answer.body); return { http: answer.status, count: isNum(answer.body?.count) ? answer.body.count : null, rows: rows.length, finished: finishedOf(rows, now).length, statuses: tally(rows, 'status'), stages: tally(rows, 'stage'), seasons: tally(rows, 'season_id'), xg: tally(rows.filter(e => e?.status === 'finished'), 'has_xg') } }
const briefOf = e => (e ? { id: e.id, date: String(e.event_date).slice(0, 10), season_id: e.season_id, home: e.home_team, away: e.away_team, home_team_id: e.home_team_id, away_team_id: e.away_team_id, stage: e.stage ?? null, has_xg: e.has_xg ?? null } : null)
const ymd = ms => new Date(ms).toISOString().slice(0, 10)

export async function live(token, { source, now = Date.now(), fetchImpl = fetch, gapMs = GAP_MS } = {}) {
  const client = makeClient(token, fetchImpl, CALL_BUDGET, gapMs)
  const failures = []
  const leagues = parseLeagues(source)
  const out = { ranAt: new Date(now).toISOString(), budget: CALL_BUDGET, worstCase: worstCase(leagues.length), leaguesParsed: leagues, negativeControl: null, eventRowKeys: null, perLeague: {}, leagueList: null, coverageList: null, playerDirectory: null, refused: null }
  if (!leagues.some(l => l.slug === 'epl' && l.id === 1)) failures.push('parser control: src/index.js did not yield epl = 1')
  const kept = {} // the bodies the later passes need, held in memory and never written out
  try {
    const neg = await client.get('/api/v2/events/999999999/player-stats/')
    const negRows = Array.isArray(neg.body?.player_stats) ? neg.body.player_stats.length : 0
    out.negativeControl = { http: neg.status, rows: negRows }
    if (negRows > 0) failures.push(`negative control: a nonexistent event's player-stats carried ${negRows} rows`)
    // Pass 1: a finished match of this season, one a year before it, their player numbers and their team totals.
    for (const L of leagues) {
      const blk = { id: L.id, widened: false, listThis: null, listLast: null, current: null, previous: null, sharedTeamId: null, lastSeasonEvents: null, thisSeason: null, lastSeason: null, ids: null, namesById: null, namesOnSheet: null, verdict: null }
      out.perLeague[L.slug] = blk
      const list = (from, to) => client.get(`/api/v2/events/?league_id=${L.id}&date_from=${ymd(from)}&date_to=${ymd(to)}&limit=100`)
      let a = await list(now - 45 * DAY, now)
      if (a.status === 200 && !finishedOf(rowsOf(a.body), now).length) { blk.widened = true; a = await list(now - 200 * DAY, now) }
      blk.listThis = listFacts(a, now)
      if (a.status !== 200) { blk.verdict = `the events list answered HTTP ${a.status}`; failures.push(`${L.slug}: the events list answered HTTP ${a.status}`); continue }
      const rowsA = rowsOf(a.body)
      if (!out.eventRowKeys && rowsA[0]) out.eventRowKeys = Object.keys(rowsA[0]).sort()
      const anchor = finishedOf(rowsA, now)[0]
      if (!anchor) { blk.verdict = 'no finished match in the last 200 days'; continue }
      const d = Date.parse(anchor.event_date)
      const b = await list(d - 400 * DAY, d - 330 * DAY)
      blk.listLast = { ...listFacts(b, now), from: ymd(d - 400 * DAY), to: ymd(d - 330 * DAY) }
      const pair = pickPair(rowsA, b.status === 200 ? rowsOf(b.body) : [], now)
      const cur = pair.cur, prev = pair.prev
      blk.current = briefOf(cur); blk.previous = briefOf(prev); blk.sharedTeamId = pair.sharedTeamId
      const psCur = await client.get(`/api/v2/events/${cur.id}/player-stats/`)
      const stCur = await client.get(`/api/v2/events/${cur.id}/stats/`)
      blk.thisSeason = psCur.status === 200 ? readMatch(cur, psCur.body, stCur.status === 200 ? stCur.body : null) : { http: psCur.status }
      blk.thisSeason.teamStatsHttp = stCur.status
      // A 404 here is an answer (the provider holds no player numbers for that match) and is reported as one; any other status that is not 200 is a failed read.
      if (psCur.status !== 200 && psCur.status !== 404) failures.push(`${L.slug}: this season's player-stats answered HTTP ${psCur.status}`)
      kept[L.slug] = { cur, prev, psCur: psCur.status === 200 ? psCur.body : null, stCur: stCur.status === 200 ? stCur.body : null, psPrev: null, stPrev: null, prevLineups: null }
      if (!prev) { blk.verdict = b.status === 200 ? `no finished match of another season between ${blk.listLast.from} and ${blk.listLast.to}` : `the list a year before answered HTTP ${b.status}`; continue }
      const cnt = await client.get(`/api/v2/events/?league_id=${L.id}&season_id=${prev.season_id}&limit=1`)
      blk.lastSeasonEvents = cnt.status === 200 && isNum(cnt.body?.count) ? cnt.body.count : { http: cnt.status }
      const psPrev = await client.get(`/api/v2/events/${prev.id}/player-stats/`)
      const stPrev = await client.get(`/api/v2/events/${prev.id}/stats/`)
      blk.lastSeason = psPrev.status === 200 ? readMatch(prev, psPrev.body, stPrev.status === 200 ? stPrev.body : null) : { http: psPrev.status }
      blk.lastSeason.teamStatsHttp = stPrev.status
      kept[L.slug].psPrev = psPrev.status === 200 ? psPrev.body : null
      kept[L.slug].stPrev = stPrev.status === 200 ? stPrev.body : null
      if (psCur.status === 200 && psPrev.status === 200 && pair.sharedTeamId !== null) blk.ids = overlap(psCur.body?.player_stats ?? [], psPrev.body?.player_stats ?? [], pair.sharedTeamId)
      blk.verdict = psCur.status === 200 && psPrev.status === 200 ? 'read' : `player-stats answered HTTP ${psCur.status} this season and HTTP ${psPrev.status} last season`
    }
    // Pass 2: last season's team sheet, for every competition that has a last-season match: does it carry ids and positions?
    for (const L of leagues) {
      const k = kept[L.slug]; if (!k || !k.prev) continue
      const r = await client.get(`/api/v2/events/${k.prev.id}/lineups/`)
      out.perLeague[L.slug].lastSeason.sheet = r.status === 200 ? sheetFacts(r.body) : { http: r.status }
      k.prevLineups = r.status === 200 ? r.body : null
    }
    // The league list (two pages held the 119 football leagues read on 2026-12-23), the coverage list and the player directory.
    const listRows = []
    let path = '/api/v2/leagues/?limit=100'
    let pages = 0, listCount = null
    while (path && pages < 3) {
      const r = await client.get(path); pages++
      if (r.status !== 200) { failures.push(`the league list answered HTTP ${r.status}`); break }
      if (listCount === null && isNum(r.body?.count)) listCount = r.body.count
      listRows.push(...rowsOf(r.body))
      // The next link is followed by its path, whatever scheme and host it is written with (as scripts/bsd-leagues-baseline.mjs does); the request still goes to BASE.
      const next = typeof r.body?.next === 'string' && r.body.next ? r.body.next : null
      path = next ? next.replace(/^https?:\/\/[^/]+/, '') : null
    }
    const byLeagueId = new Map(listRows.map(r => [r.id, r]))
    out.leagueList = {
      rows: listRows.length, count: listCount, pages, allPagesRead: path === null, rowKeys: listRows[0] ? Object.keys(listRows[0]).sort() : [],
      ours: leagues.map(l => ({ slug: l.slug, id: l.id, onList: byLeagueId.has(l.id), name: byLeagueId.get(l.id)?.name ?? null, country: byLeagueId.get(l.id)?.country ?? null })),
      friendlyOrPreseason: listRows.filter(r => /friendl|pre-?season/i.test(`${r.name ?? ''}`)).map(r => `${r.id}: ${r.name}`),
    }
    const cov = await client.get('/api/v2/coverage/')
    const fb = Array.isArray(cov.body?.sports) ? cov.body.sports.find(s => s.sport === 'football') : null
    out.coverageList = { http: cov.status, generated_at: cov.body?.generated_at ?? null, sports: Array.isArray(cov.body?.sports) ? cov.body.sports.length : null, football: fb ? { status: fb.status ?? null, events_next_7d: fb.events_next_7d ?? null, events_next_30d: fb.events_next_30d ?? null, events_last_7d: fb.events_last_7d ?? null, rowKeys: Object.keys(fb).sort() } : null }
    // Is there a player directory? One id of league 1's match is asked for; only the answer's status and key names are kept.
    const eplRows = kept.epl?.psCur?.player_stats ?? []
    const oneId = (out.perLeague.epl?.ids?.both ?? [])[0] ?? eplRows.map(r => r.player_id).find(notNull)
    if (notNull(oneId)) {
      const dir = await client.get(`/api/v2/players/${oneId}/`)
      const keys = dir.status === 200 && dir.body && typeof dir.body === 'object' && !Array.isArray(dir.body) ? Object.keys(dir.body).sort() : []
      out.playerDirectory = { asked: '/api/v2/players/<an id of a league-one match>/', http: dir.status, keys, hasName: keys.some(k => /name/i.test(k)), hasPosition: keys.some(k => /position/i.test(k)) }
    } else out.playerDirectory = { asked: null, reason: 'league 1 gave no player id to ask with' }
    // Pass 3: this season's team sheet: its ids against the player rows' ids, and the names of the ids found in both seasons.
    for (const L of leagues) {
      const k = kept[L.slug]; const blk = out.perLeague[L.slug]
      if (!k || !k.psCur) continue
      if (client.left < 1) { blk.thisSeason.sheet = { reason: 'the call budget was spent before this competition' }; continue }
      const r = await client.get(`/api/v2/events/${k.cur.id}/lineups/`)
      if (r.status !== 200) { blk.thisSeason.sheet = { http: r.status }; continue }
      blk.thisSeason.sheet = sheetFacts(r.body)
      blk.thisSeason.playedIdsOnSheet = idsOnSheet(k.psCur, r.body)
      k.curLineups = r.body
    }
    for (const L of leagues) {
      const k = kept[L.slug]; const blk = out.perLeague[L.slug]
      if (!k || !blk.ids || !blk.ids.both.length) continue
      const curNames = namesById(k.curLineups ?? null, k.stCur)
      blk.namesById = namesAcross(curNames, namesById(k.prevLineups, k.stPrev), blk.ids.both)
      blk.namesOnSheet = k.prevLineups ? namesOnSheet(curNames, k.prevLineups, blk.sharedTeamId, blk.ids.both) : { checked: 0, found: 0, notFound: [], reason: 'last season\'s team sheet was not read' }
    }
  } catch (e) {
    if (e instanceof Refused) { out.refused = { path: e.path.replace(/\d{3,}/g, '<id>'), status: e.status }; failures.push(`the provider refused: HTTP ${e.status}; the run stopped there, after ${client.calls} calls`) }
    else failures.push(`the run stopped: ${e.message}`)
  }
  // An unanswered request or a server error means an answer was not saved: the run says so and fails, whichever call it was.
  const unanswered = client.statuses[0] || 0
  const serverErrors = Object.entries(client.statuses).filter(([st]) => Number(st) >= 500).reduce((a, [, n]) => a + n, 0)
  if (unanswered) failures.push(`${unanswered} request(s) got no answer`)
  if (serverErrors) failures.push(`${serverErrors} answer(s) were HTTP 5xx`)
  const epl = out.perLeague.epl
  if (!epl?.thisSeason || !(epl.thisSeason.rows >= 20)) failures.push(`positive control: league 1 did not yield a finished match with at least 20 player rows (${epl?.thisSeason?.rows ?? 'none'})`)
  // The ids are turned into counts before anything is written.
  for (const blk of Object.values(out.perLeague)) if (blk.ids) blk.ids = { ...blk.ids, both: blk.ids.both.length }
  const blocks = Object.values(out.perLeague)
  const read = blocks.filter(b => b.verdict === 'read').length
  const named = blocks.filter(b => b.namesById && b.namesById.checked > 0).length
  out.coverage = `calls made ${client.calls} of the declared budget ${CALL_BUDGET}; competitions read in both seasons ${read} of ${leagues.length} parsed; names compared by id in ${named} of ${leagues.length}; one match a season in each`
  out.calls = client.calls
  out.statuses = client.statuses
  out.headerSeen = client.headerSeen
  out.rateFirst = client.rateFirst
  out.rateLast = client.rateLast
  out.failures = failures
  return out
}

const fmtMeasures = m => {
  const groups = {}
  for (const [field, x] of Object.entries(m.measures)) (groups[x.verdict] ||= []).push(field)
  return Object.entries(groups).map(([v, fs]) => `${v} ${fs.length}: ${fs.join(', ')}`).join(' | ')
}
const fmtDiffers = m => Object.entries(m.measures).filter(([, x]) => x.team && !x.team.addsUp)
  .map(([f, x]) => `${f} players ${x.team.players.home}/${x.team.players.away} ${x.team.teamField} ${x.team.team.home}/${x.team.team.away}`).join('; ')
const fmtSheet = s => (!s ? 'not read' : s.reason ? `not read (${s.reason})` : s.http !== undefined ? `HTTP ${s.http}` : `${s.status}, ${s.players} players (${s.starters} starters), ${s.noId} with no id, ${s.withPosition} with a position [${s.positions.join(',')}]`)
const fmtAvg = a => (!a ? 'no team statistics' : `${a.n} entries, ${a.withId} with an id (${a.idsAmongRows} of them player rows), ${a.withName} with a name, ${a.withPos} with a position [${a.positions.join(',')}]`)
const fmtList = l => `${l.finished} finished of ${l.rows} rows (count ${l.count}), xG ${JSON.stringify(l.xg)}, stages ${JSON.stringify(l.stages)}, seasons ${JSON.stringify(l.seasons)}`
const fmtMatch = (m, withSheetIds) => {
  const L = []
  if (m.http !== undefined) { L.push(`    player-stats HTTP ${m.http}, team stats HTTP ${m.teamStatsHttp}`); if (m.sheet) L.push(`    team sheet: ${fmtSheet(m.sheet)}`); return L }
  const t = planTally(m)
  L.push(`    player rows ${m.rows} (home ${m.bySide.home}, away ${m.bySide.away}, other ${m.bySide.other}; played ${m.played}${m.minutesRecorded ? '' : ', MINUTES NOT RECORDED'}), no id ${m.idsNull}, keys ${m.keyCount} (${m.nonNullKeys.length} ever non-null), team stats HTTP ${m.teamStatsHttp}`)
  L.push(`    the plan's ${PLAN_FIELDS.length} number fields: ${t.withNumbers.length} with numbers, ${t.zeroInThisMatch.length} zero in this match${t.zeroInThisMatch.length ? ` (${t.zeroInThisMatch.join(', ')})` : ''}, ${t.notRecorded.length} not recorded${t.notRecorded.length ? ` (${t.notRecorded.join(', ')})` : ''}`)
  L.push(`    ${fmtMeasures(m)}`)
  const d = fmtDiffers(m); if (d) L.push(`    home/away where the players do not add up to the team: ${d}`)
  if (m.duels) L.push(`    duels, team beside players (won; won+lost): home ${m.duels.home.team} / ${m.duels.home.won}; ${m.duels.home.wonPlusLost}, away ${m.duels.away.team} / ${m.duels.away.won}; ${m.duels.away.wonPlusLost}`)
  L.push(`    name, position or start keys on a player row: ${m.nameOrPositionKeys.length ? m.nameOrPositionKeys.join(', ') : 'none'}`)
  L.push(`    average positions: ${fmtAvg(m.avgPositions)}`)
  L.push(`    team sheet: ${fmtSheet(m.sheet)}${withSheetIds && m.playedIdsOnSheet ? `; ids of those who played that are on the sheet: ${m.playedIdsOnSheet.onSheet} of ${m.playedIdsOnSheet.played}` : ''}`)
  return L
}

export function report(o) {
  const L = []
  const p = s => L.push(s)
  p(`bsd-player-numbers ${o.ranAt}`)
  p(o.coverage)
  p(`HTTP statuses: ${JSON.stringify(o.statuses)}; negative control: ${o.negativeControl ? `HTTP ${o.negativeControl.http}, ${o.negativeControl.rows} rows` : 'not reached'}`)
  p(`rate-limit headers: ${o.rateFirst ? `first ${JSON.stringify(o.rateFirst)} last ${JSON.stringify(o.rateLast)}` : 'none on any answer'}`)
  p(`header names seen (answers carrying each): ${Object.entries(o.headerSeen ?? {}).sort().map(([k, v]) => `${k} ${v}`).join(', ')}`)
  p('')
  p('SUMMARY (one match a season; the plan\'s number fields with numbers / zero in this match / not recorded)')
  for (const [slug, b] of Object.entries(o.perLeague)) {
    const side = m => (!m ? 'not read' : m.http !== undefined ? `HTTP ${m.http}` : (t => `${m.rows} rows, ${t.withNumbers.length}/${t.zeroInThisMatch.length}/${t.notRecorded.length}`)(planTally(m)))
    const ids = b.ids ? `ids in both ${b.ids.both} of ${b.ids.prev}` : 'ids not compared'
    const nm = b.namesById && b.namesById.checked ? `, same name ${b.namesById.same + b.namesById.surname} of ${b.namesById.checked}` : ''
    p(`  ${slug.padEnd(11)} this season ${side(b.thisSeason)} | last season ${side(b.lastSeason)}${typeof b.lastSeasonEvents === 'number' ? ` (${b.lastSeasonEvents} events held)` : ''} | ${ids}${nm}`)
  }
  for (const [slug, b] of Object.entries(o.perLeague)) {
    p('')
    p(`${slug} (league ${b.id})${b.widened ? '  [no finished match in 45 days, list widened to 200]' : ''}`)
    if (b.listThis) p(`  list: ${b.listThis.http === 200 ? fmtList(b.listThis) : `HTTP ${b.listThis.http}`}`)
    if (!b.current) { p(`  NOT READ: ${b.verdict}`); continue }
    p(`  this season: event ${b.current.id} ${b.current.date} ${b.current.home} v ${b.current.away}, season ${b.current.season_id}, stage ${b.current.stage}`)
    for (const s of fmtMatch(b.thisSeason, true)) p(s)
    if (b.listLast) p(`  list a year before (${b.listLast.from} to ${b.listLast.to}): ${b.listLast.http === 200 ? fmtList(b.listLast) : `HTTP ${b.listLast.http}`}`)
    if (!b.previous) { p(`  LAST SEASON NOT READ: ${b.verdict}`); continue }
    p(`  last season: event ${b.previous.id} ${b.previous.date} ${b.previous.home} v ${b.previous.away}, season ${b.previous.season_id}, stage ${b.previous.stage}; events of that season on the provider: ${typeof b.lastSeasonEvents === 'number' ? b.lastSeasonEvents : `not read (${JSON.stringify(b.lastSeasonEvents)})`}`)
    for (const s of fmtMatch(b.lastSeason, false)) p(s)
    if (b.thisSeason.http === undefined && b.lastSeason.http === undefined) {
      const gone = b.thisSeason.nonNullKeys.filter(k => !b.lastSeason.nonNullKeys.includes(k))
      p(`    non-null this season and never last season: ${gone.length ? gone.join(', ') : 'none'}`)
    }
    if (b.ids) p(`  same club (team ${b.sharedTeamId}): ids this season ${b.ids.cur}, last season ${b.ids.prev}, in both ${b.ids.both}; rows with no id ${b.ids.curNoId} and ${b.ids.prevNoId}`)
    else p(`  same club: ${b.sharedTeamId === null ? 'the two matches share no club, ids not compared' : 'not compared'}`)
    if (b.namesById) p(`    names by id: ${b.namesById.checked} shared ids have a name in both seasons: same ${b.namesById.same}, same surname ${b.namesById.surname}, different ${b.namesById.checked - b.namesById.same - b.namesById.surname}${b.namesById.different.length ? ` (${b.namesById.different.join('; ')})` : ''}`)
    if (b.namesOnSheet) p(b.namesOnSheet.reason ? `    names on last season's sheet: not checked (${b.namesOnSheet.reason})` : `    names on last season's sheet: ${b.namesOnSheet.found} of ${b.namesOnSheet.checked} shared ids are on it under this season's name${b.namesOnSheet.notFound.length ? ` (not found: ${b.namesOnSheet.notFound.join(', ')})` : ''}`)
  }
  p('')
  if (o.eventRowKeys) p(`event row keys (${o.eventRowKeys.length}): ${o.eventRowKeys.join(',')}`)
  if (o.leagueList) {
    const ll = o.leagueList
    p(`league list: ${ll.rows} rows of ${ll.count ?? 'an unstated count'} in ${ll.pages} page(s)${ll.allPagesRead ? '' : ', MORE PAGES NOT READ'}; row keys ${ll.rowKeys.join(',')}`)
    p(`  ours on it: ${ll.ours.filter(x => x.onList).length} of ${ll.ours.length}: ${ll.ours.map(x => `${x.slug}=${x.onList ? `${x.name} (${x.country})` : 'MISSING'}`).join('; ')}`)
    p(`  named friendlies or preseason: ${ll.friendlyOrPreseason.length ? ll.friendlyOrPreseason.join(' | ') : 'none'}`)
  } else p('league list: not read')
  if (o.coverageList) p(`coverage list: HTTP ${o.coverageList.http}, ${o.coverageList.sports} sports, generated ${o.coverageList.generated_at}; football ${o.coverageList.football ? `${o.coverageList.football.status}, events next 7 days ${o.coverageList.football.events_next_7d}, next 30 days ${o.coverageList.football.events_next_30d}, last 7 days ${o.coverageList.football.events_last_7d}; row keys ${o.coverageList.football.rowKeys.join(',')}` : 'row missing'}`)
  else p('coverage list: not read')
  if (o.playerDirectory) p(o.playerDirectory.asked ? `player directory: ${o.playerDirectory.asked} answered HTTP ${o.playerDirectory.http}; keys ${o.playerDirectory.keys.length ? o.playerDirectory.keys.join(',') : 'none'}; a name key ${o.playerDirectory.hasName ? 'yes' : 'no'}, a position key ${o.playerDirectory.hasPosition ? 'yes' : 'no'}` : `player directory: not asked (${o.playerDirectory.reason})`)
  else p('player directory: not reached')
  p('')
  p(o.failures.length ? `FAIL: ${o.failures.join(' ; ')}` : 'controls held')
  return L.join('\n')
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// Self-test: every rule above on rows whose answer is known, and whole runs against a provider made of the shapes read from the real one.

const row = (team, id, o = {}) => ({ id: (id ?? 0) * 10, player_id: id, team_id: team, minutes_played: 90, goals: 0, goal_assist: 0, total_shots: 1, shots_on_target: 0, expected_goals: 0.1, expected_assists: null, total_pass: 20, accurate_pass: 15, key_pass: 0, total_tackle: 2, interception: 1, duel_won: 3, duel_lost: 2, yellow_card: 0, red_card: 0, fouls: 1, total_offside: 0, total_clearance: 1, bsd_rating_breakdown: { passing: 1 }, ...o })
const teamStats = (shots, passes, o = {}) => ({ total_shots: shots, shots_on_target: 0, expected_goals: 0.2, passes, accurate_passes: 30, total_tackles: 4, tackles: 9, interceptions: 2, yellow_cards: 0, red_cards: 0, fouls: 2, duels: 6, offsides: 0, clearances: 2, ...o })
const NOW = Date.parse('2026-12-31T22:00:00Z')

export function selfTest() {
  const results = []
  const t = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) })
  // The league table.
  const src = ["    'epl':   { sport: 'soccer', espnLeague: 'eng.1', bsdLeagueId: 1, season: '2026-27' },", "    'ucl':   { sport: 'soccer', bsdLeagueId: 7 },", "    'uclqual': { sport: 'soccer', bsdLeagueId: 7 },",
    "    'eflone': { sport: 'soccer', bsdLeagueId: null },", '        const lid = cfg?.bsdLeagueId;', "    // 'ghost': { bsdLeagueId: 99 }"].join('\n')
  const pl = parseLeagues(src)
  t('P1 the table yields each integer id once, the first slug winning', pl.length === 2 && pl[0].slug === 'epl' && pl[0].id === 1 && pl[1].slug === 'ucl' && pl[1].id === 7, pl)
  t('P2 a null id, the map-building line and a commented entry are not competitions', !pl.some(l => l.slug === 'eflone' || l.slug === 'ghost' || l.id === 99), pl)
  let real = []
  try { real = parseLeagues(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.js'), 'latin1')) } catch { real = [] }
  t('P3 the relay\'s own table yields epl = 1 and no id twice', real.some(l => l.slug === 'epl' && l.id === 1) && new Set(real.map(l => l.id)).size === real.length && real.length >= 11, real)
  t('P4 the declared budget covers the worst case for the relay\'s competitions', real.length > 0 && worstCase(real.length) <= CALL_BUDGET && worstCase(11) === 116, `worst case ${worstCase(real.length)} for ${real.length}, budget ${CALL_BUDGET}`)
  // Picking the matches.
  const ev = (id, date, o = {}) => ({ id, event_date: `${date}T15:00:00+00:00`, status: 'finished', season_id: 2, home_team_id: 10, away_team_id: 11, has_xg: true, ...o })
  const A = [ev(1, '2026-12-20', { home_team_id: 20, away_team_id: 21 }), ev(2, '2026-12-30', { has_xg: false, home_team_id: 30, away_team_id: 31 }), ev(3, '2026-12-29', { home_team_id: 40, away_team_id: 41 }), ev(4, '2026-12-31', { status: 'notstarted' }), ev(5, '2026-12-31', { status: 'postponed' }), ev(6, '2026-12-31', { event_date: '2026-12-31T20:00:00+00:00' })]
  const B = [ev(20, '2026-01-02', { season_id: 1, home_team_id: 50, away_team_id: 51 }), ev(21, '2025-12-28', { season_id: 1, home_team_id: 21, away_team_id: 60 }), ev(22, '2026-01-05', { season_id: 2, home_team_id: 40, away_team_id: 41 }), ev(23, '2025-12-20', { season_id: 1, home_team_id: 30, away_team_id: 70, has_xg: false })]
  t('C1 a match that is not finished, or whose kickoff is under 6 hours old, is never read', finishedOf(A, NOW).map(e => e.id).join() === '2,3,1', finishedOf(A, NOW).map(e => e.id))
  const pp = pickPair(A, B, NOW)
  t('C2 the pair shares a club and both have xG when the lists allow it', pp.cur.id === 1 && pp.prev.id === 21 && pp.sharedTeamId === 21, { cur: pp.cur.id, prev: pp.prev.id, shared: pp.sharedTeamId })
  const p2 = pickPair(A, B.filter(e => e.id !== 21), NOW)
  t('C3 without an xG pair, a shared club still wins over none', p2.cur.id === 2 && p2.prev.id === 23 && p2.sharedTeamId === 30, { cur: p2.cur.id, prev: p2.prev.id, shared: p2.sharedTeamId })
  const p3 = pickPair(A, [B[0], B[2]], NOW)
  t('C4 with no shared club the matches are still picked and the shared club is null, not guessed', p3.cur.id === 3 && p3.prev.id === 20 && p3.sharedTeamId === null, { cur: p3.cur.id, prev: p3.prev?.id, shared: p3.sharedTeamId })
  t('C5 a match of the same season is never last season\'s match', pickPair(A, [B[2]], NOW).prev === null)
  t('C6 a list with no finished match yields no pair', pickPair(A.filter(e => e.id >= 4), B, NOW) === null)
  const p7 = pickPair([ev(9, '2026-12-28', { season_id: 3, home_team_id: 21, away_team_id: 22, has_xg: false }), ev(1, '2026-05-20', { season_id: 2, home_team_id: 21, away_team_id: 23 })], [ev(30, '2025-12-20', { season_id: 1, home_team_id: 23, away_team_id: 24 })], NOW)
  t('C7 this season is the season of the newest finished match: an older season\'s match in the same list is never this season\'s', p7.cur.id === 9 && p7.prev.id === 30 && p7.sharedTeamId === null, { cur: p7.cur.id, prev: p7.prev?.id, shared: p7.sharedTeamId })
  // The measures.
  const rows = [row(10, 1), row(10, 2, { total_shots: 3 }), row(11, 3), row(11, 4, { minutes_played: 0, total_shots: 9, total_pass: 99 })]
  const pr = playedRows(rows)
  t('M1 a player with no minutes is left out', pr.rows.length === 3 && pr.minutesRecorded === true, pr.rows.length)
  const noMin = playedRows(rows.map(r => ({ ...r, minutes_played: 0 })))
  t('M2 when no row has minutes every row is kept and the minutes are reported as not recorded', noMin.minutesRecorded === false && noMin.rows.length === 4)
  const sShots = summarizeMeasure(pr.rows, 'total_shots')
  t('M3 a measure is counted: rows, zeros, nulls, non-zero, sum', sShots.n === 3 && sShots.zeros === 0 && sShots.nonzero === 3 && sShots.sum === 5 && sShots.absent === false, sShots)
  const sXa = summarizeMeasure(pr.rows, 'expected_assists')
  t('M4 null is counted as null, not as zero', sXa.nulls === 3 && sXa.zeros === 0, sXa)
  t('M5 a key no row has is absent', summarizeMeasure(pr.rows, 'no_such_key').absent === true)
  const cu = { home_team_id: 10, away_team_id: 11 }
  const st = { home: teamStats(4, 40), away: teamStats(1, 20) }
  const cmp = compareWithTeam(pr.rows, 'total_shots', ['total_shots'], cu, st)
  t('M6 each side\'s players are added up beside that side\'s own total', cmp.players.home === 4 && cmp.team.home === 4 && cmp.players.away === 1 && cmp.team.away === 1 && cmp.addsUp === true, cmp)
  const tk = compareWithTeam(pr.rows, 'total_tackle', ['total_tackles', 'tackles'], cu, { home: teamStats(4, 40, { total_tackles: 4, tackles: 9 }), away: teamStats(1, 20, { total_tackles: 2, tackles: 9 }) })
  t('M7 of the team\'s field names the first that adds up is the one compared with', tk.teamField === 'total_tackles' && tk.addsUp === true, tk)
  const tk2 = compareWithTeam(pr.rows, 'total_tackle', ['total_tackles', 'tackles'], cu, { home: teamStats(4, 40, { total_tackles: 7, tackles: 4 }), away: teamStats(1, 20, { total_tackles: 7, tackles: 2 }) })
  t('M8 the second name is used when only it adds up', tk2.teamField === 'tackles' && tk2.addsUp === true, tk2)
  t('M9 a measure the team has no number for is not compared', compareWithTeam(pr.rows, 'duel_won', [], cu, st) === null && compareWithTeam(pr.rows, 'total_shots', ['no_such'], cu, st) === null && compareWithTeam(pr.rows, 'total_shots', ['total_shots'], cu, null) === null)
  t('K1 non-zero and both sides add up: recorded_matches_team', classify(sShots, cmp) === 'recorded_matches_team')
  t('K2 one side that does not add up is enough: recorded_differs_from_team', classify(sShots, compareWithTeam(pr.rows, 'total_shots', ['total_shots'], cu, { home: teamStats(4, 40), away: teamStats(2, 20) })) === 'recorded_differs_from_team')
  t('K3 no row has a number: unknown_all_null', classify(sXa, null) === 'unknown_all_null')
  const zeroRows = pr.rows.map(r => ({ ...r, total_shots: 0 }))
  t('K4 0 on every row while the team has a total above 0: unknown_zero_but_team_nonzero', classify(summarizeMeasure(zeroRows, 'total_shots'), compareWithTeam(zeroRows, 'total_shots', ['total_shots'], cu, st)) === 'unknown_zero_but_team_nonzero')
  t('K5 0 on every row and the team at 0 too: all_zero_undetermined', classify(summarizeMeasure(pr.rows, 'red_card'), compareWithTeam(pr.rows, 'red_card', ['red_cards'], cu, st)) === 'all_zero_undetermined')
  t('K6 non-zero and no team total to compare with: recorded', classify(summarizeMeasure(pr.rows, 'duel_won'), null) === 'recorded')
  const xg = f => compareWithTeam(pr.rows, 'expected_goals', ['expected_goals'], cu, { home: teamStats(4, 40, { expected_goals: f }), away: teamStats(1, 20, { expected_goals: 0.1 }) })
  t('K7 xG within the room counts as adding up, outside it does not', xg(0.3).addsUp === true && xg(0.5).addsUp === false, [xg(0.3), xg(0.5)])
  t('K8 a whole number gets no room', compareWithTeam(pr.rows, 'total_pass', ['passes'], cu, { home: teamStats(4, 41), away: teamStats(1, 20) }).addsUp === false)
  t('K9 a key that is absent is absent, whatever the team says', classify(summarizeMeasure(pr.rows, 'no_such_key'), cmp) === 'absent')
  const stats = { stats: st, average_positions: { home: [{ player_id: 1, name: 'A. One', pos: 'D' }, { player_id: null, name: 'No Id', pos: 'M' }], away: [{ player_id: 3, name: 'C. Three', pos: 'F' }, { player_id: 999, name: 'Not A Row', pos: 'F' }] } }
  const rm = readMatch(cu, { count: 4, player_stats: rows }, stats)
  t('R1 a match is read: rows by side, played, ids, and a verdict for every measure', rm.rows === 4 && rm.played === 3 && rm.idsNull === 0 && rm.bySide.home === 2 && rm.bySide.away === 2 && rm.bySide.other === 0 && Object.keys(rm.measures).length === MEASURES.length && rm.measures.total_shots.verdict === 'recorded_matches_team', { rows: rm.rows, played: rm.played, bySide: rm.bySide })
  t('R2 the team\'s duels are printed beside both ways of adding the players\' up', rm.duels.home.team === 6 && rm.duels.home.won === 6 && rm.duels.home.wonPlusLost === 10, rm.duels)
  const bare = readMatch(cu, { player_stats: rows }, null)
  t('R3 with no team statistics the measures are still read and none claims to match the team', Object.values(bare.measures).every(m => m.verdict !== 'recorded_matches_team') && bare.avgPositions === null && bare.duels === null)
  t('R4 a row of another team is counted as other, not as a side', readMatch(cu, { player_stats: [...rows, row(77, 9)] }, stats).bySide.other === 1)
  t('R9 a key is read word by word: an opposition-half pass count is not a position key, and short_name, position, pos, is_starter and substituted_in are', ['accurate_opposition_half_passes', 'total_opposition_half_passes', 'total_pass', 'team_id', 'player_id'].every(k => !isIdentityKey(k)) && ['short_name', 'position', 'pos', 'is_starter', 'substituted_in', 'Name', 'positions_detailed'].every(isIdentityKey), ['accurate_opposition_half_passes', 'short_name', 'is_starter'].map(k => `${k}=${isIdentityKey(k)}`))
  t('R5 a nested key is listed with its parent, and a name or position key on a row is reported', rm.nestedKeys.includes('bsd_rating_breakdown.passing') && rm.nameOrPositionKeys.length === 0 && readMatch(cu, { player_stats: [row(10, 1, { position: 'M' })] }, null).nameOrPositionKeys.join() === 'position', rm.nestedKeys)
  t('R6 average positions: entries, ids, names, positions, and which ids are player rows', rm.avgPositions.n === 4 && rm.avgPositions.withId === 3 && rm.avgPositions.withName === 4 && rm.avgPositions.withPos === 4 && rm.avgPositions.idsAmongRows === 2 && rm.avgPositions.positions.join() === 'D,F,M', rm.avgPositions)
  const pt = planTally(rm)
  t('R7 the plan\'s fields are tallied: with numbers, zero in this match, not recorded', pt.withNumbers.length + pt.zeroInThisMatch.length + pt.notRecorded.length === PLAN_FIELDS.length && PLAN_FIELDS.length === 13 && pt.zeroInThisMatch.includes('red_card') && pt.withNumbers.includes('total_shots') && !pt.notRecorded.includes('total_shots'), pt)
  t('R8 a plan field that is 0 for every player while the team has a total is tallied as not recorded', planTally(readMatch(cu, { player_stats: zeroRows }, stats)).notRecorded.includes('total_shots'))
  // Ids across seasons.
  const prevRows = [row(11, 3), row(11, 77), row(11, null), row(10, 1)]
  const ov = overlap(rows, prevRows, 11)
  t('I1 the same club\'s ids are compared, and only that club\'s', ov.cur === 2 && ov.prev === 2 && ov.both.length === 1 && ov.both[0] === 3, ov)
  t('I2 a row with no id is counted apart and never matched', ov.prevNoId === 1 && overlap([row(11, null)], [row(11, null)], 11).both.length === 0, ov)
  const sheet = (team, players, subs = []) => ({ lineup_status: 'confirmed', lineups: { home: { team_id: team, players, substitutes: subs }, away: { team_id: 999, players: [], substitutes: [] } } })
  const curSheet = sheet(11, [{ id: 3, name: 'Robert Sánchez', short_name: 'R. Sánchez', position: 'G' }, { id: 4, name: 'Cole Palmer', short_name: 'C. Palmer', position: 'M' }], [{ id: 5, name: 'Reece James', short_name: 'R. James', position: 'D' }])
  const prevSheet = sheet(11, [{ id: null, name: 'R. Sanchez', short_name: 'R. Sanchez', position: 'G' }, { id: null, name: 'N. Jackson', short_name: 'N. Jackson', position: 'F' }])
  const curNames = namesById(curSheet, { average_positions: { home: [{ player_id: 4, name: 'Palmer' }], away: [] } })
  t('N1 an id gathers every name a sheet and the average positions give it', curNames.get(4).join('|') === 'Cole Palmer|C. Palmer|Palmer' && curNames.get(3).length === 2 && !curNames.has(null), [...curNames])
  const prevNames = namesById(prevSheet, { average_positions: { home: [{ player_id: 3, name: 'Robert Sanchez' }, { player_id: 4, name: 'C. Palmer-Smith' }, { player_id: 5, name: 'Someone Else' }], away: [] } })
  const na = namesAcross(curNames, prevNames, [3, 4, 5, 6])
  t('N2 a shared id is the same person when its name is equal, accents and case aside; a different name is counted and shown', na.checked === 3 && na.same === 1 && na.surname === 0 && na.different.length === 2 && na.different[0] === 'Cole Palmer / C. Palmer-Smith', na)
  const sn = namesAcross(new Map([[1, ['Cole Palmer']]]), new Map([[1, ['C. Palmer']]]), [1])
  t('N3 an equal last word alone is counted as surname, not as same', sn.surname === 1 && sn.same === 0 && sn.checked === 1, sn)
  t('N4 an id with no name in one season is not checked, and not counted as different', namesAcross(curNames, new Map(), [3, 4]).checked === 0)
  const ns = namesOnSheet(curNames, prevSheet, 11, [3, 4])
  t('N5 a shared id is looked up by this season\'s name on last season\'s sheet for the club', ns.checked === 2 && ns.found === 1 && ns.notFound.join() === 'Cole Palmer', ns)
  t('N6 a sheet with no side for the club is a named reason, not a zero', namesOnSheet(curNames, sheet(55, []), 11, [3]).reason !== null && namesOnSheet(curNames, sheet(55, []), 11, [3]).checked === 0)
  const sf = sheetFacts(prevSheet)
  t('S1 a team sheet\'s players, starters, missing ids and positions are counted', sf.players === 2 && sf.starters === 2 && sf.noId === 2 && sf.withPosition === 2 && sf.positions.join() === 'F,G' && sheetFacts(curSheet).players === 3 && sheetFacts(curSheet).starters === 2 && sheetFacts(curSheet).noId === 0, sf)
  const ios = idsOnSheet({ player_stats: [row(11, 3), row(11, 4), row(11, 5, { minutes_played: 0 }), row(11, 88)] }, curSheet)
  t('S2 the ids of those who played are looked up on the sheet', ios.played === 3 && ios.onSheet === 2, ios)
  return results
}

/** A provider made of the shapes read from the real one, answering from a table; `over` replaces answers by a substring of the path. */
export function fakeProvider(over = {}) {
  const fin = (id, date, season, home, away, hn, an) => ({ id, event_date: `${date}T15:00:00+00:00`, status: 'finished', season_id: season, home_team_id: home, away_team_id: away, home_team: hn, away_team: an, stage: 'regular-season', has_xg: true, league_id: Math.floor(id / 1000) })
  const ps = teamIds => ({ event_id: 1, count: 44, player_stats: teamIds.flatMap(tm => Array.from({ length: 22 }, (_, j) => row(tm, tm * 100 + j, { total_shots: j === 0 ? 2 : 0, total_pass: 10, total_tackle: j < 2 ? 2 : 0, interception: j === 0 ? 2 : 0, fouls: j === 0 ? 2 : 0, total_clearance: j === 0 ? 2 : 0, accurate_pass: j < 2 ? 15 : 0, expected_goals: j < 2 ? 0.1 : 0, minutes_played: j < 14 ? 90 : 0 }))) })
  const people = (tm, withIds) => Array.from({ length: 11 }, (_, j) => ({ id: withIds ? tm * 100 + j : null, name: `Player ${tm}-${j}`, short_name: `P. ${tm}-${j}`, position: 'M' }))
  const sheetOf = (teamIds, withIds) => ({ lineup_status: 'confirmed', lineups: Object.fromEntries(['home', 'away'].map((k, i) => [k, { team_id: teamIds[i], players: people(teamIds[i], withIds), substitutes: [] }])) })
  const st = teamIds => ({ stats: { home: teamStats(2, 140, { duels: 42 }), away: teamStats(2, 140, { duels: 42 }) }, average_positions: Object.fromEntries(['home', 'away'].map((k, i) => [k, Array.from({ length: 11 }, (_, j) => ({ player_id: teamIds[i] * 100 + j, name: `Player ${teamIds[i]}-${j}`, pos: 'M', x: 1, y: 1, n: j }))])) })
  return async url => {
    const path = url.replace(BASE, '')
    const json = (status, body) => ({ status, text: async () => JSON.stringify(body), headers: new Headers({ 'content-type': 'application/json', server: 'fake' }) })
    for (const [k, v] of Object.entries(over)) if (path.includes(k)) return typeof v === 'function' ? v(path, json) : json(v.status ?? 200, v.body)
    let m
    if (path.startsWith('/api/v2/events/999999999/')) return json(404, { error: true, status: 404, detail: 'Not found.' })
    if ((m = path.match(/^\/api\/v2\/events\/\?league_id=(\d+)&season_id=(\d+)&limit=1$/))) return json(200, { count: 380, next: 'x', previous: null, results: [fin(Number(m[1]) * 1000 + 2, '2026-05-24', Number(m[2]), 1, 2, 'A', 'B')] })
    if ((m = path.match(/^\/api\/v2\/events\/\?league_id=(\d+)&date_from=(\d{4})-\d\d-\d\d&date_to=(\d{4})/))) {
      const lid = Number(m[1])
      // A list that starts and ends this year holds this season's match and one that has not started; an earlier list holds last season's, with the home club in it.
      const rows = m[3] === '2026' && m[2] === '2026'
        ? [fin(lid * 1000 + 1, '2026-12-30', 50, lid * 10, lid * 10 + 1, 'Home', 'Away'), { ...fin(lid * 1000 + 9, '2026-12-31', 50, lid * 10 + 5, lid * 10 + 6, 'Later', 'Game'), status: 'notstarted' }]
        : [fin(lid * 1000 + 2, '2025-12-28', 40, lid * 10, lid * 10 + 2, 'Home', 'Other')]
      return json(200, { count: rows.length, next: null, previous: null, results: rows })
    }
    const clubs = id => { const lid = Math.floor(id / 1000); return id % 1000 === 1 ? [lid * 10, lid * 10 + 1] : [lid * 10, lid * 10 + 2] }
    if ((m = path.match(/^\/api\/v2\/events\/(\d+)\/player-stats\/$/))) return json(200, ps(clubs(Number(m[1]))))
    if ((m = path.match(/^\/api\/v2\/events\/(\d+)\/stats\/$/))) return json(200, st(clubs(Number(m[1]))))
    if ((m = path.match(/^\/api\/v2\/events\/(\d+)\/lineups\/$/))) return json(200, sheetOf(clubs(Number(m[1])), Number(m[1]) % 1000 === 1))
    if (path.startsWith('/api/v2/leagues/')) return json(200, { count: 3, next: null, results: [{ id: 1, name: 'Premier League', country: 'England' }, { id: 7, name: 'Champions League', country: 'Europe' }, { id: 60, name: 'Club Friendlies', country: 'World' }] })
    if (path === '/api/v2/coverage/') return json(200, { generated_at: '2026-12-31T22:00:00+00:00', sports: [{ sport: 'football', name: 'Football', status: 'in_season', events_next_7d: 232, events_next_30d: 1774, events_last_7d: 235 }, { sport: 'tennis', status: 'in_season' }] })
    return json(404, { error: true })
  }
}

export async function selfTestAsync() {
  const rs = selfTest()
  const t = (name, ok, detail = '') => rs.push({ name, ok: Boolean(ok), detail: typeof detail === 'string' ? detail : JSON.stringify(detail) })
  const source = "    'epl': { sport: 'soccer', bsdLeagueId: 1 },\n    'ucl': { sport: 'soccer', bsdLeagueId: 7 },\n"
  const run = (over, src = source) => live('t', { source: src, now: NOW, fetchImpl: fakeProvider(over), gapMs: 0 })
  try {
  // The client.
  const c = makeClient('t', fakeProvider(), 2, 0)
  await c.get('/api/v2/leagues/'); await c.get('/api/v2/coverage/')
  let threw = false
  try { await c.get('/api/v2/leagues/') } catch { threw = true }
  t('B1 the call after the budget throws and is not made', threw && c.calls === 2 && c.left === 0, `calls ${c.calls}`)
  t('B2 every answer\'s header names are counted', c.headerSeen.server === 2 && c.headerSeen['content-type'] === 2, c.headerSeen)
  let n = 0
  const rl = makeClient('token-of-a-real-length', async () => ({ status: 200, text: async () => '{}', headers: new Headers({ RateLimit: `"default";r=${87 - n++};t=52800`, 'RateLimit-Policy': '"default";q=7500;w=86400' }) }), 3, 0)
  await rl.get('/x'); await rl.get('/y')
  t('B3 a rate-limit header is captured under either documented name, with its first and last value', rl.rateFirst.ratelimit === '"default";r=87;t=52800' && rl.rateLast.ratelimit === '"default";r=86;t=52800' && rl.rateFirst['ratelimit-policy'] === '"default";q=7500;w=86400' && rl.rateFirst.call === 1 && rl.rateLast.call === 2, [rl.rateFirst, rl.rateLast])
  t('B4 with no rate-limit header on any answer none is reported', c.rateFirst === null && c.rateLast === null)
  const rf = makeClient('t', async () => ({ status: 429, text: async () => '{}', headers: new Headers() }), 3, 0)
  let refused = null
  try { await rf.get('/x') } catch (e) { refused = e }
  t('B5 a refusal throws, and it is counted as a call', refused instanceof Refused && refused.status === 429 && rf.calls === 1)
  const dead = makeClient('t', async () => { throw new Error('TimeoutError') }, 3, 0)
  const dr = await dead.get('/x')
  t('B6 a network failure is status 0 and counted, not a throw', dr.status === 0 && dead.calls === 1 && dead.statuses[0] === 1, dr)
  const leaky = makeClient('tok-SECRET', async () => ({ status: 200, text: async () => '{}', headers: new Headers({ 'x-ratelimit-key': 'abc tok-SECRET def', 'retry-after': '9'.repeat(200) }) }), 3, 0)
  await leaky.get('/x')
  t('B7 a rate-limit header value that carries the token is not kept, and a long one is cut to 80 characters', leaky.rateFirst['x-ratelimit-key'] === '<redacted>' && leaky.rateFirst['retry-after'].length === 80 && !JSON.stringify(leaky.rateFirst).includes('tok-SECRET'), leaky.rateFirst)
  // A whole run.
  const o = await run()
  const e = o.perLeague.epl
  t('L1 a whole run reads both competitions in both seasons with the controls held', o.failures.length === 0 && e.verdict === 'read' && o.perLeague.ucl.verdict === 'read', o.failures)
  t('L2 this season\'s match is finished and settled, last season\'s is of another season, and they share a club', e.current.id === 1001 && e.previous.id === 1002 && e.current.season_id === 50 && e.previous.season_id === 40 && e.sharedTeamId === 10, { cur: e.current, prev: e.previous })
  t('L3 the shared club\'s ids are compared and written as counts only', e.ids.cur === 22 && e.ids.prev === 22 && e.ids.both === 22, e.ids)
  t('L4 last season\'s sheet with no ids is reported as that, and this season\'s ids are found on its sheet', e.lastSeason.sheet.players === 22 && e.lastSeason.sheet.noId === 22 && e.thisSeason.sheet.noId === 0 && e.thisSeason.playedIdsOnSheet.onSheet === 22 && e.thisSeason.playedIdsOnSheet.played === 28, { last: e.lastSeason.sheet, on: e.thisSeason.playedIdsOnSheet })
  t('L5 the names are compared by id and looked up on last season\'s sheet', e.namesById.checked === 11 && e.namesById.same === 11 && e.namesOnSheet.reason === null && e.namesOnSheet.checked === 11 && e.namesOnSheet.found === 11, { byId: e.namesById, onSheet: e.namesOnSheet })
  t('L6 players are added up against the team in both seasons', e.thisSeason.measures.total_shots.verdict === 'recorded_matches_team' && e.thisSeason.measures.total_pass.verdict === 'recorded_matches_team' && e.lastSeason.measures.total_shots.verdict === 'recorded_matches_team', { shots: e.thisSeason.measures.total_shots, pass: e.thisSeason.measures.total_pass })
  t('L7 last season\'s event count is read', e.lastSeasonEvents === 380, e.lastSeasonEvents)
  t('L8 the league list says which of ours are on it and names a friendlies league', o.leagueList.ours.every(x => x.onList) && o.leagueList.friendlyOrPreseason.join() === '60: Club Friendlies' && o.leagueList.allPagesRead === true && o.leagueList.count === 3 && o.leagueList.pages === 1, o.leagueList)
  t('L9 the coverage list\'s football row is read', o.coverageList.http === 200 && o.coverageList.sports === 2 && o.coverageList.football.status === 'in_season' && o.coverageList.football.events_next_30d === 1774, o.coverageList)
  t('L10 a player directory that is not there is reported as its status, with no keys', o.playerDirectory.http === 404 && o.playerDirectory.keys.length === 0 && o.playerDirectory.hasName === false && !/\d/.test(o.playerDirectory.asked.replace('/api/v2/', '')), o.playerDirectory)
  t('L11 the coverage line carries the calls, the competitions and the names', o.coverage === 'calls made 22 of the declared budget 116; competitions read in both seasons 2 of 2 parsed; names compared by id in 2 of 2; one match a season in each', o.coverage)
  const text = report(o)
  t('L12 the report prints the coverage, a summary line and a block for each competition, and the verdict last', text.includes(o.coverage) && /\n  epl +this season 44 rows, \d+\/\d+\/\d+ \| last season 44 rows, \d+\/\d+\/\d+ \(380 events held\) \| ids in both 22 of 22, same name 11 of 11\n/.test(text) && text.includes('\nepl (league 1)\n') && text.includes('\nucl (league 7)\n') && text.trimEnd().endsWith('controls held'), text.slice(0, 900))
  const walk = (v, f) => { if (Array.isArray(v)) v.forEach(x => walk(x, f)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { f(k, x); walk(x, f) } }
  const banned = []
  walk(o, (k, v) => { if (['player_id', 'player_stats', 'rating', 'bsd_rating'].includes(k)) banned.push(k); if (k === 'both' && typeof v !== 'number') banned.push('both as a list') })
  t('L13 no player row, no player id and no list of ids is written out', banned.length === 0 && typeof e.ids.both === 'number', banned)
  t('L15 a measure that is 0 for players and team alike is not listed as failing to add up', !/do not add up to the team: [^\n]*red_card/.test(text) && !text.includes('do not add up'), text.split('\n').filter(l => l.includes('add up')))
  t('L14 the event row keys are kept once', Array.isArray(o.eventRowKeys) && o.eventRowKeys.includes('season_id') && o.eventRowKeys.includes('stage'), o.eventRowKeys)
  // What goes wrong, on purpose.
  const neg = await run({ '/api/v2/events/999999999/': { status: 200, body: { count: 1, player_stats: [row(1, 1)] } } })
  t('F1 a nonexistent event that answers with player rows fails the run', neg.failures.some(f => f.startsWith('negative control')), neg.failures)
  const negEmpty = await run({ '/api/v2/events/999999999/': { status: 200, body: { count: 0, player_stats: [] } } })
  t('F2 a nonexistent event that answers 200 with no rows does not fail it, and is reported as that', negEmpty.failures.length === 0 && negEmpty.negativeControl.http === 200 && negEmpty.negativeControl.rows === 0, negEmpty.negativeControl)
  const few = await run({ '/api/v2/events/1001/player-stats/': { body: { count: 3, player_stats: [row(10, 1), row(10, 2), row(11, 3)] } } })
  t('F3 league 1 with fewer than 20 player rows fails the positive control', few.failures.some(f => f.startsWith('positive control')), few.failures)
  const ref = await run({ '/api/v2/events/1001/stats/': { status: 429, body: {} } })
  t('F4 a refusal stops the run where it happens and says so', ref.refused?.status === 429 && ref.calls === 5 && ref.failures.some(f => f.includes('refused')) && !/\d{3,}/.test(ref.refused.path.replace('/api/v2/', '')), { refused: ref.refused, calls: ref.calls })
  const noPrev = await run({ 'date_from=2025': { body: { count: 0, next: null, results: [] } } })
  t('F5 a competition with no match a year before is named with the dates asked, and nothing is invented for it', /^no finished match of another season between 2025-\d\d-\d\d and 2026-\d\d-\d\d$/.test(noPrev.perLeague.epl.verdict) && noPrev.perLeague.epl.lastSeason === null && noPrev.perLeague.epl.ids === null && report(noPrev).includes('LAST SEASON NOT READ'), noPrev.perLeague.epl.verdict)
  const noEpl = await run({}, "    'ucl': { sport: 'soccer', bsdLeagueId: 7 },\n")
  t('F6 a league table without epl = 1 fails the parser control', noEpl.failures.some(f => f.startsWith('parser control')), noEpl.failures)
  const zeroPass = await run({ '/api/v2/events/1001/player-stats/': (path, json) => json(200, { count: 44, player_stats: [10, 11].flatMap(tm => Array.from({ length: 22 }, (_, j) => row(tm, tm * 100 + j, { total_pass: 0, total_shots: j === 0 ? 2 : 0, minutes_played: j < 14 ? 90 : 0 }))) }) })
  t('F7 passes at 0 for every player while the team has passes is reported as not recorded', zeroPass.perLeague.epl.thisSeason.measures.total_pass.verdict === 'unknown_zero_but_team_nonzero' && /not recorded \([^)]*total_pass/.test(report(zeroPass)), zeroPass.perLeague.epl.thisSeason.measures.total_pass)
  const wide = await run({ [`date_from=${ymd(NOW - 45 * DAY)}`]: { body: { count: 0, next: null, results: [] } } })
  t('F8 with no finished match in 45 days the list is widened once and the report says so', wide.perLeague.epl.widened === true && wide.perLeague.epl.verdict === 'read' && wide.calls === 24 && report(wide).includes('list widened to 200'), { verdict: wide.perLeague.epl.verdict, calls: wide.calls })
  const noIds = await run({ '/api/v2/events/1002/player-stats/': (path, json) => json(200, { count: 44, player_stats: [10, 12].flatMap(tm => Array.from({ length: 22 }, (_, j) => row(tm, null, { minutes_played: j < 14 ? 90 : 0 }))) }) })
  t('F9 last season\'s rows with no player id share no id, and the count of such rows is reported', noIds.perLeague.epl.ids.both === 0 && noIds.perLeague.epl.ids.prevNoId === 22 && noIds.perLeague.epl.lastSeason.idsNull === 44 && noIds.perLeague.epl.namesById === null, noIds.perLeague.epl.ids)
  const dir = await run({ '/api/v2/players/': { body: { id: 1, name: 'x', position: 'M', team: {} } } })
  t('F10 a player directory that answers is reported by its key names only', dir.playerDirectory.http === 200 && dir.playerDirectory.hasName === true && dir.playerDirectory.hasPosition === true && dir.playerDirectory.keys.join() === 'id,name,position,team' && !JSON.stringify(dir.playerDirectory).includes('"x"'), dir.playerDirectory)
  const down = await run({ '/api/v2/events/7001/player-stats/': () => { throw new Error('socket') } })
  t('F11 one answer that never arrives is reported for its competition and the run goes on', down.perLeague.ucl.thisSeason.http === 0 && down.perLeague.epl.verdict === 'read' && down.perLeague.ucl.verdict !== 'read' && down.coverage.includes('competitions read in both seasons 1 of 2') && down.failures.some(f => f.startsWith('ucl: this season\'s player-stats answered HTTP 0')) && down.failures.includes('1 request(s) got no answer') && down.leagueList !== null, { ucl: down.perLeague.ucl.thisSeason, failures: down.failures })
  const moreTeams = await run({ '/api/v2/events/1001/stats/': (path, json) => json(200, { stats: { home: teamStats(3, 140), away: teamStats(2, 140) } }) })
  t('F12 a side whose players do not add up to the team is printed with both numbers', moreTeams.perLeague.epl.thisSeason.measures.total_shots.verdict === 'recorded_differs_from_team' && report(moreTeams).includes('total_shots players 2/2 total_shots 3/2'), moreTeams.perLeague.epl.thisSeason.measures.total_shots)
  const none = await run({ '/api/v2/events/7001/player-stats/': { status: 404, body: { error: true } } })
  t('F13 a competition whose match has no player numbers (404) is an answer, not a failed run, and is not counted as read', none.failures.length === 0 && none.perLeague.ucl.verdict === 'player-stats answered HTTP 404 this season and HTTP 200 last season' && none.coverage.includes('competitions read in both seasons 1 of 2') && /\n  ucl +this season HTTP 404 \| last season 44 rows/.test(report(none)), { verdict: none.perLeague.ucl.verdict, failures: none.failures, coverage: none.coverage })
  let page = 0
  const paged = await run({ '/api/v2/leagues/': (path, json) => json(200, { count: 250, next: `http://sports.bzzoiro.com/api/v2/leagues/?limit=100&offset=${++page * 100}`, results: [{ id: page === 1 ? 1 : 7 + page, name: `L${page}`, country: 'X' }] }) })
  t('F14 a league list\'s next link is followed by its path whatever its scheme, and a list cut at three pages says pages were not read', paged.leagueList.pages === 3 && paged.leagueList.rows === 3 && paged.leagueList.count === 250 && paged.leagueList.allPagesRead === false && report(paged).includes('league list: 3 rows of 250 in 3 page(s), MORE PAGES NOT READ') && paged.calls === 24, { list: paged.leagueList, calls: paged.calls })
  const five = await run({ '/api/v2/events/7002/stats/': { status: 503, body: {} } })
  t('F15 a server error on any call fails the run by name', five.failures.includes('1 answer(s) were HTTP 5xx'), five.failures)
  const lastNone = await run({ '/api/v2/events/1002/player-stats/': { status: 404, body: { error: true } } })
  t('F16 last season without player numbers (404) is reported with its team sheet, and is not a failed run', lastNone.failures.length === 0 && lastNone.perLeague.epl.lastSeason.http === 404 && lastNone.perLeague.epl.verdict === 'player-stats answered HTTP 200 this season and HTTP 404 last season' && /player-stats HTTP 404, team stats HTTP 200\n    team sheet: confirmed, 22 players/.test(report(lastNone)), { verdict: lastNone.perLeague.epl.verdict, failures: lastNone.failures })
  } catch (err) { t('Z the self-test ran to its end', false, String(err?.stack ?? err).split('\n').slice(0, 2).join(' | ')) }
  return rs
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
    const source = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.js'), 'latin1')
    const o = await live(token, { source })
    const text = report(o)
    console.log(text)
    if (outBase) { writeFileSync(`${outBase}.json`, JSON.stringify(o, null, 1)); writeFileSync(`${outBase}.txt`, text + '\n') }
    process.exit(o.failures.length ? 1 : 0)
  }
  console.error('usage: --self-test | --live [--out BASE]')
  process.exit(2)
}
