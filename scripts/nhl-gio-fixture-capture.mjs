#!/usr/bin/env node
// nhl-gio-fixture-capture.mjs: capture REAL NHL gamecenter landing and right-rail bodies, so the GIO's NHL adapter (src/gio-nhl.js) is written and tested against values
// and not against a key inventory. Phase 2 of the GIO source resilience handoff of 2026-12-15 (outbox/cc-session-2026-12-15-gio-source-resilience-findings.md, 1.5).
//
// The Phase 1 probe (field-laboratory run 49606644663) read 94 and 98 key PATHS from a final's landing and right-rail and no values. A path inventory cannot say what a goalie's
// three-star entry holds, whether `venueLocation.default` is a city, or what an overtime final's linescore looks like; these bodies can. Read directly from api-web.nhle.com with
// the relay's own NHL_HEADERS (src/index.js, read 2026-12-15); the Phase 1 probe measured the relay's /nhl/* proxy answering with the same byte count as this host for 12 of 12 reads.
//
// Selection: the five latest FINALS on the scoreboard (an overtime or shootout final is kept when present, so that shape is captured if it exists), the earliest not-started game and
// one game in play when there is one. Coverage is printed where the verdict is (Rule 91): games on the scoreboard, games captured, and the states NOT captured.
//
//   node scripts/nhl-gio-fixture-capture.mjs --self-test
//   node scripts/nhl-gio-fixture-capture.mjs --live --out outbox/fixture-nhl-gio-native-<stamp>   (writes <stamp>.json and <stamp>.txt)
//   node scripts/nhl-gio-fixture-capture.mjs --live --when-live --out ...   the scheduled form: writes NOTHING unless a game is in play, and nothing once a capture of one is on file
//
// WHY --when-live EXISTS. The in-play shape is a STAGED item (docs/CC-CMD-2026-12-14-v2-gio-route.md section 9, verifier nhl_gio_live_shape): it waits for a capture made while a game is in play,
// and a run nobody remembers to dispatch at the right hour is how a staged item rots. The scheduled form is the unblocking event itself. It reads the scoreboard once and stops there on an
// off night, and it reads no network at all once the capture is on file (the same payload builder the verdict uses decides, so the two cannot disagree about what counts as in play).
import { writeFileSync, readdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { nhlGioNativeFiles, nhlGioLivePayload } from './staged-verdicts.mjs'
import { extractNhlNative } from '../src/gio-nhl.js'
import { pathToFileURL, fileURLToPath } from 'node:url'

export const NHL = 'https://api-web.nhle.com'
export const NHL_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Referer: 'https://www.nhl.com/', Origin: 'https://www.nhl.com', Accept: 'application/json',
}
const FINAL = ['FINAL', 'OFF']
const LIVE = ['LIVE', 'CRIT']

/** Which scoreboard games to capture. Pure. */
export function pickGames(scoreboard, { finals = 5 } = {}) {
  const all = (scoreboard?.gamesByDate ?? []).flatMap(d => d.games ?? [])
  const byStart = (a, b) => String(a.startTimeUTC).localeCompare(String(b.startTimeUTC))
  const fin = all.filter(g => FINAL.includes(g.gameState)).sort(byStart).reverse()
  const ot = fin.filter(g => ['OT', 'SO'].includes(g.gameOutcome?.lastPeriodType ?? g.periodDescriptor?.periodType))
  const chosen = [...fin.slice(0, finals)]
  if (ot[0] && !chosen.some(g => g.id === ot[0].id)) chosen.push(ot[0])
  const pre = all.filter(g => !FINAL.includes(g.gameState) && !LIVE.includes(g.gameState)).sort(byStart)[0]
  const live = all.filter(g => LIVE.includes(g.gameState)).sort(byStart)[0]
  return {
    onScoreboard: all.length,
    picks: [...chosen, ...(pre ? [pre] : []), ...(live ? [live] : [])].map(g => ({ id: g.id, gameState: g.gameState })),
    statesNotCaptured: [!live && 'live', !pre && 'pre', !fin.length && 'final', !ot[0] && 'overtime-or-shootout final'].filter(Boolean),
  }
}

/** Whether a scheduled run should capture: only when a game is in play, and not once a capture of one is already on file. Pure. */
export function shouldCapture(scoreboard, { liveOnFile = false } = {}) {
  if (liveOnFile) return { capture: false, reason: 'a capture of a game in play is already on file' }
  const inPlay = (scoreboard?.gamesByDate ?? []).flatMap(d => d.games ?? []).filter(g => LIVE.includes(g.gameState))
  return inPlay.length ? { capture: true, reason: `${inPlay.length} game(s) in play` } : { capture: false, reason: 'no game is in play' }
}

/** True when a committed capture holds a game in play: the verdict's own payload builder, with no guard text (only the count of games in play is read). */
export function liveCaptureOnFile(dir = 'outbox') {
  const arts = nhlGioNativeFiles(readdirSync(dir)).map(f => ({ f, a: JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) }))
  return nhlGioLivePayload(arts, '', extractNhlNative).liveGames > 0
}

export function selfTest() {
  const rs = []
  const row = (name, ok, detail = '') => rs.push({ name, ok: Boolean(ok), detail })
  const g = (id, gameState, startTimeUTC, extra = {}) => ({ id, gameState, startTimeUTC, ...extra })
  const sb = { gamesByDate: [{ games: [g(1, 'OFF', '2026-12-10T00:00:00Z'), g(2, 'FINAL', '2026-12-11T00:00:00Z'), g(3, 'OFF', '2026-12-12T00:00:00Z', { gameOutcome: { lastPeriodType: 'OT' } }), g(4, 'FUT', '2026-12-16T00:00:00Z'), g(5, 'PRE', '2026-12-15T00:00:00Z'), g(6, 'LIVE', '2026-12-14T00:00:00Z')] }] }
  const p = pickGames(sb, { finals: 1 })
  row('N1 the latest final, the OT final, the earliest open game and the live game are picked', JSON.stringify(p.picks.map(x => x.id)) === '[3,5,6]', JSON.stringify(p))
  row('N2 an OT final already among the latest finals is not added twice', pickGames(sb, { finals: 2 }).picks.filter(x => x.id === 3).length === 1)
  row('N3 the earliest open game is the one that starts first', p.picks.some(x => x.id === 5) && !p.picks.some(x => x.id === 4))
  row('N4 absent states are named, not dropped', pickGames({ gamesByDate: [{ games: [g(1, 'OFF', '2026-12-10T00:00:00Z')] }] }).statesNotCaptured.join() === 'live,pre,overtime-or-shootout final')
  const sb2 = { gamesByDate: [{ games: [g(10, 'OFF', '2026-12-01T00:00:00Z', { gameOutcome: { lastPeriodType: 'SO' } }), g(11, 'OFF', '2026-12-05T00:00:00Z'), g(12, 'OFF', '2026-12-06T00:00:00Z')] }] }
  row('N6 an OT or shootout final older than the latest finals is still captured', JSON.stringify(pickGames(sb2, { finals: 2 }).picks.map(x => x.id)) === '[12,11,10]', JSON.stringify(pickGames(sb2, { finals: 2 }).picks))
  const ev = (id, st, date) => ({ id, date, status: { type: { state: st } } })
  const esb = [{ events: [ev('1', 'post', '2026-12-10T00:00Z'), ev('2', 'post', '2026-12-12T00:00Z'), ev('3', 'post', '2026-12-11T00:00Z'), ev('4', 'pre', '2026-12-16T00:00Z'), ev('5', 'pre', '2026-12-15T00:00Z'), ev('6', 'in', '2026-12-14T00:00Z')] }]
  row('N7 ESPN: the two latest finals and the earliest not-started event are picked, a live one is not', JSON.stringify(pickEspnEvents(esb).picks.map(x => x.id)) === '["2","3","5"]', JSON.stringify(pickEspnEvents(esb)))
  row('N8 ESPN: an empty scoreboard picks nothing', pickEspnEvents([{}, null]).picks.length === 0)
  const night = (...states) => ({ gamesByDate: [{ games: states.map((st, i) => g(100 + i, st, '2026-12-16T00:00:00Z')) }] })
  row('N9 a game in play, none on file: capture', shouldCapture(night('OFF', 'LIVE', 'FUT')).capture === true && /1 game/.test(shouldCapture(night('OFF', 'LIVE', 'FUT')).reason))
  row('N10 CRIT counts as in play', shouldCapture(night('CRIT')).capture === true)
  row('N11 no game in play (finals and not-started only): nothing, and it says why', shouldCapture(night('OFF', 'FINAL', 'FUT', 'PRE')).capture === false && /no game is in play/.test(shouldCapture(night('OFF', 'FUT')).reason))
  row('N12 a capture of a game in play already on file: nothing, even with a game in play now', shouldCapture(night('LIVE'), { liveOnFile: true }).capture === false && /already on file/.test(shouldCapture(night('LIVE'), { liveOnFile: true }).reason))
  row('N13 an empty or missing scoreboard captures nothing and does not throw', shouldCapture({}).capture === false && shouldCapture(null).capture === false && shouldCapture(undefined).capture === false)
  // N14 and N15 build directories of captures: the two real ones (no game in play), and one more made from a real one by setting a game's state (SYNTHETIC, labelled).
  const tmp = mkdtempSync(join(tmpdir(), 'nhl-live-'))
  const real = JSON.parse(readFileSync('outbox/fixture-nhl-gio-native-20261215T181654Z.json', 'utf8'))
  writeFileSync(join(tmp, 'fixture-nhl-gio-native-20261215T181654Z.json'), JSON.stringify(real))
  row('N14 the real capture on file holds no game in play: nothing on file', liveCaptureOnFile(tmp) === false)
  const synth = JSON.parse(JSON.stringify(real)); synth.games[0].landing.body.gameState = 'LIVE'
  writeFileSync(join(tmp, 'fixture-nhl-gio-native-20261216T010000Z.json'), JSON.stringify(synth))
  row('N15 a SYNTHETIC capture of a game in play is on file: the scheduled run stops', liveCaptureOnFile(tmp) === true)
  const failed = JSON.parse(JSON.stringify(real)); failed.games[0].landing.body.gameState = 'LIVE'; failed.games[0].landing.status = 500
  const tmp2 = mkdtempSync(join(tmpdir(), 'nhl-live-')); writeFileSync(join(tmp2, 'fixture-nhl-gio-native-20261216T020000Z.json'), JSON.stringify(failed))
  row('N16 a game "in play" whose landing answered 500 is not a capture of one: the scheduled run keeps going', liveCaptureOnFile(tmp2) === false)
  rmSync(tmp, { recursive: true, force: true }); rmSync(tmp2, { recursive: true, force: true })
  row('N17 the scheduled flag reaches live()', /live\(i >= 0 \? args\[i \+ 1\] : null, \{ whenLive: args\.includes\('--when-live'\) \}\)/.test(readFileSync(fileURLToPath(import.meta.url), 'utf8')))
  row('N5 an empty scoreboard picks nothing and says every state is missing', pickGames({}).picks.length === 0 && pickGames({}).statesNotCaptured.includes('final'))
  return rs
}

/** Which ESPN NHL scoreboard events to read a summary for: up to `finals` finished events and the earliest not-started one. Pure. */
export function pickEspnEvents(scoreboards, { finals = 2 } = {}) {
  const all = scoreboards.flatMap(sb => sb?.events ?? [])
  const state = e => e.status?.type?.state ?? e.competitions?.[0]?.status?.type?.state ?? null
  const byDate = (x, y) => String(x.date).localeCompare(String(y.date))
  const fin = all.filter(e => state(e) === 'post').sort(byDate).reverse().slice(0, finals)
  const pre = all.filter(e => state(e) === 'pre').sort(byDate)[0]
  return { onScoreboard: all.length, picks: [...fin, ...(pre ? [pre] : [])].map(e => ({ id: String(e.id), state: state(e) })) }
}

async function get(path) {
  const r = await fetch(`${NHL}${path}`, { headers: NHL_HEADERS, signal: AbortSignal.timeout(20000) })
  const text = await r.text()
  let body = null
  try { body = JSON.parse(text) } catch { body = null }
  return { status: r.status, bytes: text.length, body }
}

export async function live(out, { whenLive = false } = {}) {
  if (whenLive && liveCaptureOnFile()) { console.log('nothing captured: a capture of a game in play is already on file'); return }
  const sb = await get('/v1/scoreboard/now')
  if (sb.status !== 200) throw new Error(`scoreboard/now answered ${sb.status}`)
  if (whenLive) {
    const d = shouldCapture(sb.body, { liveOnFile: false })
    if (!d.capture) { console.log(`nothing captured: ${d.reason}`); return }
    console.log(`capturing: ${d.reason}`)
  }
  const sel = pickGames(sb.body)
  const games = []
  for (const p of sel.picks) {
    const landing = await get(`/v1/gamecenter/${p.id}/landing`)
    const rightRail = await get(`/v1/gamecenter/${p.id}/right-rail`)
    games.push({ id: p.id, scoreboardState: p.gameState, landing: { status: landing.status, body: landing.body }, rightRail: { status: rightRail.status, body: rightRail.body } })
  }
  const ok = games.filter(g => g.landing.status === 200 && g.rightRail.status === 200)
  const doc = {
    capturedAt: new Date().toISOString(), source: `${NHL}/v1/gamecenter/{id}/{landing,right-rail}`, headers: 'the relay NHL_HEADERS',
    coverage: `${ok.length} of ${games.length} selected games answered 200 on both endpoints; ${sel.onScoreboard} games on the scoreboard; states NOT captured: ${sel.statesNotCaptured.join(', ') || 'none'}`,
    games,
  }
  const failures = []
  if (!games.length) failures.push('no game was selected')
  if (ok.length !== games.length) failures.push(`${games.length - ok.length} selected game(s) did not answer 200 on both endpoints`)
  if (!games.some(g => g.landing.body?.homeTeam?.abbrev)) failures.push('no landing body carries a home team: the capture is blind')
  const lines = [doc.coverage, ...games.map(g => `  ${g.id} ${g.scoreboardState}: landing ${g.landing.status} right-rail ${g.rightRail.status}`), failures.length ? `FAIL: ${failures.join(' ; ')}` : 'capture held']
  if (out) { writeFileSync(`${out}.json`, JSON.stringify(doc)); writeFileSync(`${out}.txt`, `${lines.join('\n')}\n`) }
  for (const l of lines) console.log(l)
  if (failures.length) process.exit(1)
}

const ESPN = 'https://site.api.espn.com/apis/site/v2'
async function getUrl(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) })
  const text = await r.text()
  let body = null
  try { body = JSON.parse(text) } catch { body = null }
  return { status: r.status, bytes: text.length, body }
}

/** ESPN's hockey/nhl summary for real events, the document the GIO's `summary` leg reads for an NHL game once its ESPN id is known (src/gio-v1.js). */
export async function liveEspn(out, dates) {
  const sbs = []
  for (const d of dates) sbs.push((await getUrl(`${ESPN}/sports/hockey/nhl/scoreboard?dates=${d}`)).body)
  const sel = pickEspnEvents(sbs)
  const games = []
  for (const p of sel.picks) {
    const r = await getUrl(`${ESPN}/sports/hockey/nhl/summary?event=${encodeURIComponent(p.id)}`)
    games.push({ id: p.id, state: p.state, summary: { status: r.status, body: r.body } })
  }
  const ok = games.filter(g => g.summary.status === 200)
  const doc = { capturedAt: new Date().toISOString(), source: `${ESPN}/sports/hockey/nhl/{scoreboard,summary}`, dates, coverage: `${ok.length} of ${games.length} selected events answered 200; ${sel.onScoreboard} events on the scoreboards of ${dates.join(', ')}`, games }
  const failures = []
  if (!games.length) failures.push('no event was selected')
  if (ok.length !== games.length) failures.push(`${games.length - ok.length} selected event(s) did not answer 200`)
  const lines = [doc.coverage, ...games.map(g => `  ${g.id} ${g.state}: summary ${g.summary.status}`), failures.length ? `FAIL: ${failures.join(' ; ')}` : 'capture held']
  if (out) { writeFileSync(`${out}.json`, JSON.stringify(doc)); writeFileSync(`${out}.txt`, `${lines.join('\n')}\n`) }
  for (const l of lines) console.log(l)
  if (failures.length) process.exit(1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) {
    const rs = selfTest()
    for (const r of rs) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `  ${r.detail}`}`)
    const bad = rs.filter(r => !r.ok).length
    console.log(`${rs.length - bad} of ${rs.length} self-test rows passed`)
    process.exit(bad ? 1 : 0)
  }
  if (args.includes('--live')) {
    const i = args.indexOf('--out')
    await live(i >= 0 ? args[i + 1] : null, { whenLive: args.includes('--when-live') })
    process.exit(0)
  }
  if (args.includes('--live-espn')) {
    const i = args.indexOf('--out')
    const di = args.indexOf('--dates')
    await liveEspn(i >= 0 ? args[i + 1] : null, di >= 0 ? args[di + 1].split(',') : [])
    process.exit(0)
  }
  console.error('usage: --self-test | --live [--when-live] [--out STEM] | --live-espn --dates YYYYMMDD,YYYYMMDD [--out STEM]')
  process.exit(2)
}
