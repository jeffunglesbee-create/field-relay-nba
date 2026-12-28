// gio-journalism-post-deploy-probe-2026-12-28.mjs: the DEPLOYED relay (deploy.yml run 52316018179, commit 4ad09188, success) asked for GIO journalism.
//
//   node outbox/gio-journalism-post-deploy-probe-2026-12-28.mjs
//
// What it checks, on live answers (GET /archive/sport/<label>, GET /v2/gio/journalism, GET /v2/gio/player):
//   A. For each of the 14 archive labels that carry a BSD id: the newest finalized game with an event id is asked. The answer must hold the contract
//      (schema, ADR-002 fail-closed fields, numerals within budget, actorMemory is [], teamCallbacks is an array) and `analyses.process` must be reached
//      (an object with a status). Time per game is printed.
//   B. Five real matches whose stored shotmap was captured on 2026-12-27 (outbox/fixture-bsd-process-cases-2026-12-27.json): the live `analyses.process`
//      must equal what the production function (src/gio-r2-depth.js, this checkout) says for the same capture. This is the check that the NEW shot rule is
//      the one deployed: the old rule worded "(22 shots to 12)" for Schalke 2-1 Gladbach and fired on Stoke 1-2 Wrexham.
//   C. GET /v2/gio/player answers something other than 200 (the route is not served).
//   D. The checker itself: each assertion is run on a body with one claim spoiled and must report it (Rule 90).
//
// COVERAGE (Rule 91): printed in the COVERAGE line at the end: games asked of labels asked, the five fixtures, and what is NOT read (a game whose archive
// row has no espn_event_id or id is asked by id; a label with no finalized BSD row is named, not skipped silently).
import { readFileSync } from 'node:fs'
import { analyzeSoccerProcessFromR2 } from '../src/gio-r2-depth.js'
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const LABELS = ['EPL', 'MLS', 'Bundesliga', 'La Liga', 'Serie A', 'Ligue 1', 'EFL Championship', 'EFL Cup',
  'UEFA Champions League', 'UEFA Champions League Qualifying', 'UEFA Europa League', 'UEFA Europa League Qualifying',
  'UEFA Europa Conference League', 'UEFA Europa Conference League Qualifying']
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
const PROCESS_STATUSES = ['found', 'nothing_notable', 'insufficient', 'unavailable', 'not_applicable']

const get = async (path) => {
  const t0 = Date.now()
  const r = await fetch(R + path)
  const text = await r.text()
  let body = null; try { body = JSON.parse(text) } catch { /* not JSON */ }
  return { status: r.status, headers: r.headers, body, ms: Date.now() - t0 }
}

// The rule of src/shot-figures.js, stated for a printed count "(a shots to b)" where a is the side with more shots: a >= 10 and a >= 2b.
export function processBroken(p) {
  const c = []
  const ok = (claim, held) => { if (!held) c.push(claim) }
  ok('process is an object with a known status', !!p && typeof p === 'object' && PROCESS_STATUSES.includes(p.status))
  if (!p || p.status !== 'found') return c
  ok('claimKind is inferred', p.claimKind === 'inferred')
  ok('the statement is one of the two forms', /took the points even though .+ carried the better of the chances$/.test(p.statement) || /took the points on the smaller share of the shots$/.test(p.statement))
  ok('two alternatives stay open', Array.isArray(p.alternatives) && p.alternatives.length === 2)
  ok('asOf is ISO with a zone', ISO_Z.test(p.asOf ?? ''))
  const facts = (p.facts ?? []).map((f) => f.statement)
  ok('the last fact is the final score', /^Final score: /.test(facts[facts.length - 1] ?? ''))
  for (const f of facts) {
    const m = /\((\d+) shots to (\d+)\)/.exec(f)
    if (m) ok(`a stated shot count (${m[1]} to ${m[2]}) is at least 10 and at least twice the other`, +m[1] >= 10 && +m[1] >= 2 * +m[2])
  }
  const xgNotUsed = (p.limits ?? []).some((l) => /^xG is not used: /.test(l))
  if (xgNotUsed) ok('no fact quotes xG when xG is not used', facts.every((f) => !/xG/.test(f)))
  ok('the first limit names the shots measured', /^Measured across \d+ shots in the archived R2 shotmap, own goals and shootout kicks left out\.$/.test(p.limits?.[0] ?? ''))
  if (/carried the better of the chances$/.test(p.statement)) {
    const m = /by (\d+\.\d\d) to (\d+\.\d\d) xG/.exec(facts[0] ?? '')
    ok('the xG claim rests on a gap of 0.75 or more', !!m && +m[1] - +m[2] >= 0.75 - 0.0101)
  }
  return c
}

export function journalismBroken(body, headers, event) {
  const c = []
  const ok = (claim, held) => { if (!held) c.push(claim) }
  ok('schema is field.gio.journalism.v1', body?.schema === 'field.gio.journalism.v1')
  ok('espnEventId echoes the request', String(body?.espnEventId) === String(event))
  ok('cache-control is public, max-age=300', headers.get('cache-control') === 'public, max-age=300')
  ok('brief.clauses is an array', Array.isArray(body?.brief?.clauses))
  ok('numeralCount within numeralBudget', body?.brief?.numeralCount <= body?.brief?.numeralBudget)
  ok('actorMemory is []', Array.isArray(body?.actorMemory) && body.actorMemory.length === 0)
  ok('teamCallbacks is an array', Array.isArray(body?.teamCallbacks))
  ok('provenance.assembledAt is ISO with a zone', ISO_Z.test(body?.provenance?.assembledAt ?? ''))
  c.push(...processBroken(body?.analyses?.process).map((x) => `process: ${x}`))
  return c
}

let fails = 0
const say = (ok, line) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${line}`) }

// ── A. one newest finalized game per label ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const times = []; let asked = 0, labelsWithGame = 0, postseasonSkipped = 0; const processTally = {}; const noGame = []
console.log('A. one newest finalized game per label')
for (const label of LABELS) {
  const a = await get(`/archive/sport/${encodeURIComponent(label)}`)
  if (a.status !== 200) { say(false, `${label}: archive read answered ${a.status}`); continue }
  // The route reads D1 regular_season_games only (src/gio-journalism.js); a postseason row (series_key set, D1 postseason_games) answers 404 "game not found in
  // archive". Measured 2026-12-28: MLS Cup row MLS_MLS-COM-000002_F-01_..._2026-12-19 is in postseason_games, 0 in regular_season_games. So a postseason row is
  // not asked, and the count of those left out is printed.
  const finals = (a.body.games ?? []).filter((g) => g.finalized_at && g.bsd_event_id)
  postseasonSkipped += finals.filter((g) => g.series_key).length
  const rows = finals.filter((g) => !g.series_key).sort((x, y) => String(y.date).localeCompare(String(x.date)))
  if (rows.length === 0) { noGame.push(label); console.log(`SKIP  ${label}: no finalized row with a BSD id`); continue }
  labelsWithGame++
  const g = rows[0]; const event = g.espn_event_id || g.id
  const r = await get(`/v2/gio/journalism?sport=${encodeURIComponent(label.toLowerCase())}&date=${encodeURIComponent(g.date)}&event=${encodeURIComponent(event)}`)
  asked++; times.push(r.ms)
  if (r.status !== 200) { say(false, `${label}: ${g.home} v ${g.away} ${g.date} answered ${r.status}`); continue }
  const broken = journalismBroken(r.body, r.headers, event)
  const ps = r.body.analyses?.process?.status; processTally[ps] = (processTally[ps] || 0) + 1
  say(broken.length === 0, `${label.padEnd(34)} ${g.home} v ${g.away} ${String(g.date).slice(0, 10)}  process=${ps}  clauses=${r.body.brief?.clauses?.length}  teamCallbacks=${r.body.teamCallbacks?.length}  ${r.ms} ms${broken.length ? '  BROKEN: ' + broken.join('; ') : ''}`)
}

// ── B. five real captures: the live answer equals the production function on the same capture ────────────────────────────────────────────────────────
console.log('\nB. five real matches (capture 2026-12-27): live analyses.process against the production function on the capture')
const fx = JSON.parse(readFileSync(new URL('./fixture-bsd-process-cases-2026-12-27.json', import.meta.url), 'utf8'))
let compared = 0, identical = 0
for (const [name, c] of Object.entries(fx.cases)) {
  const label = c.d1_id.split('_')[0]
  const game = { home: c.home, away: c.away, home_score: c.home_score, away_score: c.away_score, date: c.date, finalized_at: c.date + 'T23:59:59Z' }
  const want = analyzeSoccerProcessFromR2({ game, statsBody: c.stats, fetchedAt: '2026-12-28T00:00:00Z', copyFinal: true })
  const r = await get(`/v2/gio/journalism?sport=${encodeURIComponent(label.toLowerCase())}&date=${c.date}&event=${encodeURIComponent(c.d1_id)}`)
  const espnId = /_e(\d+)$/.exec(c.d1_id)?.[1]   // asked by D1 id; the answer echoes the ESPN id (measured: Bundesliga_2026-12-20_e401884693 -> 401884693)
  times.push(r.ms)
  if (r.status !== 200) { say(false, `${name}: ${c.home} ${c.home_score}-${c.away_score} ${c.away} answered ${r.status}`); continue }
  const got = r.body.analyses?.process
  compared++
  const same = got?.status === want.status && got?.statement === want.statement
    && JSON.stringify((got?.facts ?? []).map((f) => f.statement)) === JSON.stringify((want.facts ?? []).map((f) => f.statement))
    && JSON.stringify(got?.limits ?? null) === JSON.stringify(want.limits ?? null)
  if (same) identical++
  const note = same ? '' : `  live=${got?.status}${got?.statement ? ' "' + got.statement + '"' : got?.reason ? ' (' + got.reason.slice(0, 70) + ')' : ''}  want=${want.status}${want.statement ? ' "' + want.statement + '"' : ''}`
  say(same && journalismBroken(r.body, r.headers, espnId).length === 0, `${name.padEnd(32)} ${c.home} ${c.home_score}-${c.away_score} ${c.away}: live process=${got?.status}, production function on the capture=${want.status}${note}`)
  if (want.status === 'found') console.log(`        ${want.statement} | ${(want.facts ?? []).map((f) => f.statement).join(' | ')}`)
}

// ── C. the player route is not served ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nC. the player route')
const pl = await get('/v2/gio/player?sport=epl&date=2026-12-27&player=1')
say(pl.status !== 200, `GET /v2/gio/player does not answer 200 (got ${pl.status}${pl.body?.error ? ', ' + pl.body.error : ''})`)

// ── D. the checker can fail ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log('\nD. the assertions, run on spoiled bodies, must report the spoiling')
const goodFound = { status: 'found', claimKind: 'inferred', statement: 'A took the points on the smaller share of the shots', alternatives: [1, 2], asOf: '2026-12-28T00:00:00Z',
  facts: [{ statement: 'B out-created A by 1.39 to 0.96 xG (27 shots to 6)' }, { statement: 'Final score: B 1, A 2' }], limits: ['Measured across 33 shots in the archived R2 shotmap, own goals and shootout kicks left out.'] }
const spoilCases = [
  ['a count under twice the other', { ...goodFound, facts: [{ statement: 'B out-created A by 2.25 to 1.28 xG (22 shots to 12)' }, goodFound.facts[1]] }],
  ['a count under the floor of 10', { ...goodFound, facts: [{ statement: 'B out-created A by 1.39 to 0.96 xG (9 shots to 1)' }, goodFound.facts[1]] }],
  ['xG quoted while xG is not used', { ...goodFound, limits: [goodFound.limits[0], 'xG is not used: 33 of those shots carry an xG that BSD marks as estimated or does not give.'] }],
  ['the better-chances claim on a 0.30 xG gap', { ...goodFound, statement: 'A took the points even though B carried the better of the chances', facts: [{ statement: 'B out-created A by 1.30 to 1.00 xG' }, goodFound.facts[1]] }],
  ['an unknown status', { status: 'maybe' }],
]
say(processBroken(goodFound).length === 0, 'control: the unspoiled body is not reported')
for (const [what, spoiled] of spoilCases) say(processBroken(spoiled).length >= 1, `control: ${what} is reported`)
const j = journalismBroken({ schema: 'field.gio.journalism.v1', espnEventId: '1', brief: { clauses: [], numeralCount: 0, numeralBudget: 3 }, actorMemory: [{ x: 1 }], teamCallbacks: [], provenance: { assembledAt: '2026-12-28T00:00:00Z' }, analyses: { process: goodFound } },
  new Headers({ 'cache-control': 'public, max-age=300' }), '1')
say(j.length === 1 && /actorMemory/.test(j[0]), 'control: a non-empty actorMemory is reported (and nothing else is)')

// ── coverage and result ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const sorted = [...times].sort((a, b) => a - b)
console.log(`\nTIMING: ${times.length} journalism calls, median ${sorted[Math.floor(sorted.length / 2)]} ms, max ${sorted[sorted.length - 1]} ms`)
console.log(`PROCESS STATUS BY LABEL (A): ${JSON.stringify(processTally)}`)
console.log(`COVERAGE: A asked ${asked} games of ${LABELS.length} labels (${labelsWithGame} labels had a finalized BSD row${noGame.length ? '; none: ' + noGame.join(', ') : ''}), one game per label, the newest; B compared ${compared} of ${Object.keys(fx.cases).length} fixtures, ${identical} identical to the production function; ${postseasonSkipped} finalized postseason rows with a BSD id were left out of A (the route does not serve them); every other game was NOT asked.`)
console.log(`RESULT: ${fails === 0 ? 'PASS' : 'FAIL (' + fails + ')'}`)
process.exit(fails === 0 ? 0 : 1)
