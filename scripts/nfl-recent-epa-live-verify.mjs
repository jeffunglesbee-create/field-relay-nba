#!/usr/bin/env node
/**
 * Live verification of GET /nflverse/team_epa_recent.json (docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 2, the owner's "Extend the builder", 2026-12-03).
 *
 * team_epa_recent.json is written by field-tonight's weekly job (scripts/build-team-epa-recent.py, nfl-team-epa-recent.yml; ported 2026-12-03 from jubilant-bassoon's section 7b of
 * build-ngs-data.py) and team_epa.json by jubilant-bassoon's, thirty minutes apart: TWO PRODUCERS, so their `updated` stamps are not expected to be equal. What ties the files together is the
 * data: the recent file's own `seasonToDate` block must equal team_epa.json team by team (the drift guard: a producer that ran late or failed shows here), and its `delta` must be recent minus seasonToDate. This reads both from the DEPLOYED relay
 * (the cloud sandbox cannot: HTTP 403 from the agent proxy to *.workers.dev) and judges them. Read-only, GETs only, no credential sent.
 *
 *   node scripts/nfl-recent-epa-live-verify.mjs              reads RELAY_BASE (default the production relay), writes outbox/nfl-recent-epa-live-verify-<stamp>.json, exits 1 on any FAIL
 *   node scripts/nfl-recent-epa-live-verify.mjs --self-test  judges a built world that must pass and a list of deliberate breakages that must each fail by name
 *
 * Rule 91: the coverage is printed in the result and written into the artifact.
 */
import { writeFileSync, mkdirSync } from 'node:fs'

export const RECENT_WEEKS = 4          // build-ngs-data.py RECENT_WEEKS; a window is at most this many weeks wide
export const DELTA_TOLERANCE = 0.0011  // each value is rounded to 3 places on its own, so a delta may differ from the rounded difference by up to one unit in the last place plus rounding
export const TEAMS = 32
const SEASON_FIELDS = ['offEpaPerPlay', 'defEpaPerPlay', 'offSuccessRate', 'offPlays']
const DELTA_FIELDS = ['offEpaPerPlay', 'defEpaPerPlay', 'offSuccessRate']

const isNum = (x) => typeof x === 'number' && Number.isFinite(x)
// `data` is an OBJECT keyed by team code (measured 2026-12-03 on the builder's own outbox/nfl/team_epa.json and team_epa_recent.json), each row also carrying its own `team`.
const dataOf = (resp) => { const d = resp?.body?.data; return d && typeof d === 'object' && !Array.isArray(d) ? d : null }

/** recent and season are { status, headers, body } for the two routes. Returns { ok, checks: [{ id, ok, detail }] }. */
export function judge(recent, season) {
  const checks = []
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail })
  const R = dataOf(recent), S = dataOf(season)

  add('recent-200-json', recent?.status === 200 && R !== null, `status ${recent?.status}, data ${R ? `object[${Object.keys(R).length}]` : 'missing'}`)
  add('season-200-json', season?.status === 200 && S !== null, `status ${season?.status}, data ${S ? `object[${Object.keys(S).length}]` : 'missing'}`)
  if (!R || !S) return { ok: false, checks }

  // Replaces `same-run` (the stamps equal), which held while ONE script wrote both files and is wrong now that two independent weekly jobs do: the first dispatch of the new producer, 2026-12-03, wrote a stamp
  // 47 minutes after the season file's. What is checked instead is that each file says WHEN it was written, as a date. The artifact records both stamps.
  const stampOk = (v) => typeof v === 'string' && v !== '' && Number.isFinite(Date.parse(v))
  add('stamps-present', stampOk(recent.body.updated) && stampOk(season.body.updated),
    `recent updated ${recent.body.updated}, season updated ${season.body.updated} (two independent weekly jobs, so the stamps need not be equal)`)
  add('same-season', isNum(recent.body.season) && recent.body.season === season.body.season, `recent season ${recent.body.season}, season ${season.body.season}`)

  const rk = Object.keys(R), sk = Object.keys(S)
  const missing = sk.filter((t) => !(t in R)), extra = rk.filter((t) => !(t in S))
  const keyed = [...rk.filter((t) => R[t]?.team !== t), ...sk.filter((t) => S[t]?.team !== t)]
  // `extra` is reported but not a condition: with both counts equal to TEAMS, no team missing from recent implies no team only in recent (equal-size sets, one contains the other).
  add('teams', rk.length === TEAMS && sk.length === TEAMS && missing.length === 0 && keyed.length === 0,
    `recent ${rk.length} teams, season ${sk.length}, missing from recent ${missing.length}, extra in recent ${extra.length}, rows whose own team differs from their key ${keyed.length}`)

  const off = []
  for (const [t, r] of Object.entries(R)) {
    const s = S[t]
    if (!s) continue
    for (const f of SEASON_FIELDS) if (!isNum(r?.seasonToDate?.[f]) || r.seasonToDate[f] !== s[f]) off.push(`${t}.${f}`)
  }
  add('seasonToDate-equals-season-file', off.length === 0 && rk.length > 0, `${off.length} value(s) differ across ${rk.length} teams x ${SEASON_FIELDS.length} fields${off.length ? `: ${off.slice(0, 5).join(', ')}` : ''}`)

  const badDelta = []
  for (const [t, r] of Object.entries(R)) for (const f of DELTA_FIELDS) {
    const a = r?.recent?.[f], b = r?.seasonToDate?.[f], d = r?.delta?.[f]
    if (!isNum(a) || !isNum(b) || !isNum(d) || Math.abs(d - (a - b)) > DELTA_TOLERANCE) badDelta.push(`${t}.${f}`)
  }
  add('delta-is-recent-minus-season', badDelta.length === 0 && rk.length > 0, `${badDelta.length} of ${rk.length * DELTA_FIELDS.length} delta value(s) off by more than ${DELTA_TOLERANCE}${badDelta.length ? `: ${badDelta.slice(0, 5).join(', ')}` : ''}`)

  const wins = new Set(), badWin = []
  for (const [t, r] of Object.entries(R)) {
    const w = r?.window
    const okw = !!w && Number.isInteger(w.fromWeek) && Number.isInteger(w.toWeek) && Number.isInteger(w.games) &&
      // fromWeek <= toWeek is implied: games >= 1 and games <= toWeek - fromWeek + 1 force toWeek - fromWeek + 1 >= 1.
      w.toWeek - w.fromWeek + 1 <= RECENT_WEEKS && w.games >= 1 && w.games <= w.toWeek - w.fromWeek + 1
    if (!okw) badWin.push(t); else wins.add(`${w.fromWeek}-${w.toWeek}`)
  }
  add('window', badWin.length === 0 && wins.size === 1 && rk.length > 0, `${badWin.length} team(s) off shape${badWin.length ? ` (${badWin.slice(0, 5).join(', ')})` : ''}; distinct week ranges: ${[...wins].join(', ') || 'none'}`)

  return { ok: checks.every((c) => c.ok), checks }
}

// ---- the self-test: a world that must pass, and breakages that must each fail by name ----
function goodWorld() {
  const codes = Array.from({ length: TEAMS }, (_, i) => `T${String(i + 1).padStart(2, '0')}`)   // synthetic codes: the judge never reads a real one
  const season = {}, recent = {}
  codes.forEach((team, i) => {
    const s = { offEpaPerPlay: Math.round((i - 16) * 7) / 1000, defEpaPerPlay: Math.round((16 - i) * 5) / 1000, offSuccessRate: 0.4 + i / 1000, offPlays: 700 + i }
    season[team] = { team, season: 2026, ...s }
    const r = { offEpaPerPlay: s.offEpaPerPlay + 0.04, defEpaPerPlay: s.defEpaPerPlay - 0.03, offSuccessRate: s.offSuccessRate + 0.02, offPlays: 180 }
    const games = i % 3 === 0 ? 3 : 4
    recent[team] = {
      team, season: 2026, window: { fromWeek: 9, toWeek: 12, games },
      recent: r, seasonToDate: { ...s },
      delta: Object.fromEntries(DELTA_FIELDS.map((f) => [f, Math.round((r[f] - s[f]) * 1000) / 1000])),
    }
  })
  // The two stamps DIFFER on purpose: the good world is the case the old `same-run` check wrongly refused.
  const env = (data, updated) => ({ status: 200, headers: {}, body: { updated, season: 2026, targetYear: 2026, source: 'nflverse', data } })
  return { recent: env(recent, '2026-12-03T20:18:27+00:00'), season: env(season, '2026-12-03T19:31:46+00:00') }
}
const clone = (x) => JSON.parse(JSON.stringify(x))

export function selfTest() {
  const fails = []
  const want = (cond, msg) => { if (!cond) fails.push(msg) }
  const g = goodWorld()
  const base = judge(g.recent, g.season)
  want(base.ok && base.checks.length === 8, `the good world does not pass all 8 checks: ${JSON.stringify(base.checks.filter((c) => !c.ok))}`)

  const breakages = [
    ['recent-200-json', 'recent route answers 403', (w) => { w.recent.status = 403 }],
    ['recent-200-json', 'recent body has no data array', (w) => { delete w.recent.body.data }],
    ['recent-200-json', 'recent data is an array, not an object keyed by team', (w) => { w.recent.body.data = Object.values(w.recent.body.data) }],
    ['teams', 'both files lack the same team', (w) => { delete w.recent.body.data.T32; delete w.season.body.data.T32 }],
    ['teams', 'recent has a different team code than the season file, same count', (w) => { const r = w.recent.body.data; r.T33 = { ...r.T32, team: 'T33' }; delete r.T32 }],
    ['teams', 'a season-file row carries another team code than its key', (w) => { w.season.body.data.T02.team = 'T01' }],
    ['teams', 'both data objects are empty', (w) => { w.recent.body.data = {}; w.season.body.data = {} }],
    ['seasonToDate-equals-season-file', 'both data objects are empty (the comparison is not vacuously green)', (w) => { w.recent.body.data = {}; w.season.body.data = {} }],
    ['delta-is-recent-minus-season', 'both data objects are empty (the comparison is not vacuously green)', (w) => { w.recent.body.data = {}; w.season.body.data = {} }],
    ['window', 'both data objects are empty (the check is not vacuously green)', (w) => { w.recent.body.data = {}; w.season.body.data = {} }],
    ['seasonToDate-equals-season-file', 'a value is missing from both files', (w) => { delete w.recent.body.data.T09.seasonToDate.offSuccessRate; delete w.season.body.data.T09.offSuccessRate }],
    ['delta-is-recent-minus-season', 'one delta is off by 0.005 (outside the rounding tolerance)', (w) => { w.recent.body.data.T03.delta.defEpaPerPlay += 0.005 }],
    ['delta-is-recent-minus-season', 'one delta has the wrong sign', (w) => { w.recent.body.data.T03.delta.offEpaPerPlay = -w.recent.body.data.T03.delta.offEpaPerPlay }],
    ['window', 'every team carries a window one week wider than the recent weeks', (w) => { for (const r of Object.values(w.recent.body.data)) r.window = { fromWeek: 8, toWeek: 12, games: 4 } }],
    ['window', 'a week number is fractional', (w) => { w.recent.body.data.T03.window.fromWeek = 9.5 }],
    ['window', 'a game count is fractional', (w) => { for (const r of Object.values(w.recent.body.data)) r.window.games = 2.5 }],
    ['window', 'every team has a reversed range', (w) => { for (const r of Object.values(w.recent.body.data)) r.window = { fromWeek: 12, toWeek: 9, games: 1 } }],
    ['season-200-json', 'season route answers 404', (w) => { w.season.status = 404 }],
    ['stamps-present', 'the recent file carries no updated stamp', (w) => { delete w.recent.body.updated }],
    ['stamps-present', 'the season file carries no updated stamp', (w) => { delete w.season.body.updated }],
    ['stamps-present', 'the recent stamp is not a date', (w) => { w.recent.body.updated = 'last Monday' }],
    ['stamps-present', 'the season stamp is empty', (w) => { w.season.body.updated = '' }],
    ['same-season', 'the seasons differ', (w) => { w.recent.body.season = 2025 }],
    ['same-season', 'the season is a string in both', (w) => { w.recent.body.season = '2026'; w.season.body.season = '2026' }],
    ['teams', 'a team is missing from the recent file', (w) => { delete w.recent.body.data.T32 }],
    ['teams', 'a row carries another team code than its key', (w) => { w.recent.body.data.T02.team = 'T01' }],
    ['teams', 'the season file has 31 rows', (w) => { delete w.season.body.data.T32 }],
    ['seasonToDate-equals-season-file', 'one season value differs', (w) => { w.recent.body.data.T06.seasonToDate.offPlays += 1 }],
    ['seasonToDate-equals-season-file', 'one seasonToDate value is missing', (w) => { delete w.recent.body.data.T08.seasonToDate.defEpaPerPlay }],
    ['seasonToDate-equals-season-file', 'a seasonToDate value is a string', (w) => { w.recent.body.data.T08.seasonToDate.offPlays = String(w.recent.body.data.T08.seasonToDate.offPlays) }],
    ['delta-is-recent-minus-season', 'one delta is wrong', (w) => { w.recent.body.data.T04.delta.offEpaPerPlay += 0.05 }],
    ['delta-is-recent-minus-season', 'a delta is missing', (w) => { delete w.recent.body.data.T04.delta.offSuccessRate }],
    ['window', 'a window is wider than the recent weeks', (w) => { w.recent.body.data.T03.window.fromWeek = 5 }],
    ['window', 'a team played more games than the window has weeks', (w) => { w.recent.body.data.T03.window.games = 5 }],
    ['window', 'a team has no window', (w) => { delete w.recent.body.data.T03.window }],
    ['window', 'two teams carry different week ranges', (w) => { w.recent.body.data.T05.window = { fromWeek: 8, toWeek: 11, games: 4 } }],
    ['window', 'a team played zero games in its window', (w) => { w.recent.body.data.T03.window.games = 0 }],
  ]
  for (const [id, what, mutate] of breakages) {
    const w = clone(goodWorld()); mutate(w)
    const j = judge(w.recent, w.season)
    const failed = j.checks.filter((c) => !c.ok).map((c) => c.id)
    want(!j.ok && failed.includes(id), `breakage "${what}": expected ${id} to fail, got ${failed.length ? failed.join(', ') : 'a pass'}`)
  }
  // a delta inside the rounding tolerance must not fail (the check is not a bit-equality test on a rounded number)
  const w = clone(goodWorld()); w.recent.body.data.T01.delta.offEpaPerPlay += 0.001
  want(judge(w.recent, w.season).ok, 'a delta one rounding unit off fails (the tolerance is too tight)')
  return { assertions: 2 + breakages.length, fails }
}

// ---- main ----
async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) })
  const text = await r.text()
  let body = null
  try { body = JSON.parse(text) } catch { /* a non-JSON body is judged as no data */ }
  return { status: r.status, headers: Object.fromEntries([...r.headers].filter(([k]) => /^(x-source|x-relay-error|content-type|cf-cache-status|age)$/i.test(k))), body, bytes: text.length }
}

if (process.argv[2] === '--self-test') {
  const { assertions, fails } = selfTest()
  for (const f of fails) console.error(`FAIL ${f}`)
  console.log(`${assertions - fails.length} of ${assertions} passed.`)
  process.exit(fails.length ? 1 : 0)
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev'
  const at = new Date().toISOString()
  const recent = await get(`${RELAY}/nflverse/team_epa_recent.json`)
  const season = await get(`${RELAY}/nflverse/team_epa.json`)
  const verdict = judge(recent, season)
  for (const c of verdict.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.id.padEnd(34)} ${c.detail}`)
  const coverage = `${verdict.checks.length} checks over 2 relay responses (${recent.bytes} and ${season.bytes} bytes), every team (${TEAMS}) against every season field (${SEASON_FIELDS.length}) and every delta field (${DELTA_FIELDS.length}), one moment (${at}). NOT covered: the R2 object itself (read through the route only; x-source below says which store answered), any other season, and a client consumer (none exists).`
  console.log(`COVERAGE: ${coverage}`)
  console.log(`x-source recent=${recent.headers['x-source'] || '-'} season=${season.headers['x-source'] || '-'}`)
  const stamp = at.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  mkdirSync('outbox', { recursive: true })
  const out = `outbox/nfl-recent-epa-live-verify-${stamp}.json`
  const sample = dataOf(recent) ? Object.values(dataOf(recent)).slice(0, 3) : null
  // The envelope fields of both files, so which producer's write is being served can be read from the artifact (2026-12-03: field-tonight's job replaced jubilant's as the producer of the recent file).
  const envelope = (r) => ({ updated: r.body?.updated ?? null, season: r.body?.season ?? null, targetYear: r.body?.targetYear ?? null, source: r.body?.source ?? null, sourceDataset: r.body?.sourceDataset ?? null })
  writeFileSync(out, JSON.stringify({ at, relay: RELAY, ok: verdict.ok, coverage, checks: verdict.checks, envelope: { recent: envelope(recent), season: envelope(season) }, headers: { recent: recent.headers, season: season.headers }, sample }, null, 2) + '\n')
  console.log(`wrote ${out}`)
  process.exit(verdict.ok ? 0 : 1)
}
