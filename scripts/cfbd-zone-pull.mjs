#!/usr/bin/env node
// Pulls one season's per-play passing and rushing files and the two season files from CollegeFootballData into OUT_DIR, for field-laboratory's zone test
// (field-laboratory docs/CC-CMD-2026-12-24-cfb-zone-adjustment.md). The files stay on the runner: nothing here prints a row or the key, and no request may fail.
// Usage: CBBD_API_KEY=... OUT_DIR=<dir> node scripts/cfbd-zone-pull.mjs   (YEAR optional; CFBD_ORIGIN is for the self-test)
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const KEY = typeof process.env.CBBD_API_KEY === 'string' ? process.env.CBBD_API_KEY.trim() : null
const stop = why => { console.log(`FAIL ${why}`); process.exit(1) }
if (!KEY) stop('no key in CBBD_API_KEY: nothing was asked')
const OUT = process.env.OUT_DIR
if (!OUT) stop('OUT_DIR is not set')
const YEAR = process.env.YEAR ? process.env.YEAR : '2026'
const ORIGIN = process.env.CFBD_ORIGIN ? process.env.CFBD_ORIGIN : 'https://api.collegefootballdata.com'

async function rows (route) {
  let status, body
  try {
    const r = await fetch(`${ORIGIN}${route}`, { headers: { authorization: `Bearer ${KEY}`, accept: 'application/json' }, signal: AbortSignal.timeout(60000) })
    status = r.status
    body = await r.text()
  } catch (e) { stop(`${route} did not answer: ${e.name}`) }
  if (status !== 200) stop(`${route} -> ${status}`)
  let list = null
  try { list = JSON.parse(body) } catch { stop(`${route} -> 200 but not JSON`) }
  if (!Array.isArray(list)) stop(`${route} -> 200 but not a list`)
  return list
}

mkdirSync(OUT, { recursive: true })
const played = new Set()
for (const kind of ['passing', 'rushing']) {
  const all = []
  const counts = []
  for (const [seasonType, weeks] of [['regular', 16], ['postseason', 1]]) {
    for (let week = 1; week <= weeks; week++) {
      const list = await rows(`/${kind}/plays?year=${YEAR}&week=${week}&seasonType=${seasonType}`)
      counts.push(`${seasonType[0]}${week}:${list.length}`)
      for (const row of list) { all.push(row); played.add(row.gameId) }
    }
  }
  const season = await rows(`/${kind}/teams/season?year=${YEAR}`)
  if (all.length === 0 || season.length === 0) stop(`${kind}: ${all.length} plays and ${season.length} season rows`)
  writeFileSync(path.join(OUT, `${kind}.json`), JSON.stringify(all))
  writeFileSync(path.join(OUT, `${kind}-season.json`), JSON.stringify(season))
  // shape only, never a value of an outcome: what the laboratory's integrity checks will meet
  const types = field => [...new Set(all.map(r => (r[field] === null ? 'null' : typeof r[field])))].sort().join('/')
  console.log(`SHAPE ${kind} repeated=${all.length - new Set(all.map(r => `${r.gameId}|${r.playId}`)).size} ppa=${types('ppa')} success=${types('success')} playId=${types('playId')} offense=${types('offense')} seasonTypes=${[...new Set(all.map(r => r.seasonType))].sort().join('/')}`)
  // the zone labels and the season file's zone keys: names, not outcomes
  const labels = [...new Set(all.map(r => JSON.stringify(kind === 'passing' ? r.passLocation : r.rushDirection)))].sort().join(',')
  const zoneKey = kind === 'passing' ? 'locations' : 'directions'
  const count = kind === 'passing' ? 'attempts' : 'carries'
  const zones = [...new Set(season.flatMap(x => Object.keys(x.offense[zoneKey])))].sort().join(',')
  const countTypes = [...new Set(season.flatMap(x => Object.values(x.offense[zoneKey]).map(z => typeof z[count])))].join('/')
  console.log(`LABELS ${kind} plays=${labels} season-zones=${zones} season-${count}=${countTypes} week=${types('week')} gameId=${types('gameId')} defense=${types('defense')}`)
  console.log(`PULLED ${kind} plays=${all.length} season-rows=${season.length} by week ${counts.join(' ')}`)
}
// which venue each game was at, for the zone-share test's stat-crew control, and who plays whom and when, so the zone map can be asked for one game.
// No score is kept, written or printed.
const games = []
for (const seasonType of ['regular', 'postseason']) {
  for (const g of await rows(`/games?year=${YEAR}&seasonType=${seasonType}`)) games.push({ id: g.id, venueId: g.venueId, homeTeam: g.homeTeam, awayTeam: g.awayTeam, startDate: g.startDate, completed: g.completed, notes: g.notes })
}
if (games.length === 0) stop('games: none returned')
writeFileSync(path.join(OUT, 'games.json'), JSON.stringify(games))
const venueOf = new Map(games.map(g => [g.id, g.venueId]))
const known = [...played].filter(id => typeof venueOf.get(id) === 'number').length
const kinds = field => [...new Set(games.map(g => (g[field] === null ? 'null' : typeof g[field])))].sort().join('/')
console.log(`SHAPE games rows=${games.length} id=${kinds('id')} venueId=${kinds('venueId')} played-games=${played.size} with-a-venue=${known} venues=${new Set([...played].map(id => venueOf.get(id))).size} homeTeam=${kinds('homeTeam')} startDate=${kinds('startDate')} completed=${kinds('completed')}`)
console.log('DONE')
