#!/usr/bin/env node
// Is the DEPLOYED college-football board what src/cfbd.js says it is? Run on a runner (the sandbox reaches neither the relay's workers.dev host nor ESPN), after the deploy that carries
// GET /v2/games?sport=cfb with the vendor's values (item 4 of docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md), as a dispatch of .github/workflows/cfb-live-verify.yml.
//
// WHY THIS EXISTS (Rule 87.3: a verification that has to happen after the deploy is a task in the session, not a carry-forward; Rule 89: a verification names the artifact that proves it).
// scripts/check-cfbd-board.mjs runs the route over SYNTHETIC events and vendor rows. This reads the real thing: the relay's cfb board for a day, ESPN's own board for the same day, and
//   - the BOARD: the relay's games are exactly the events of ESPN's board (by event id), and every side carries ESPN's team id (the join key; null only where ESPN sent none)
//   - the VALUES: the envelope's `cfbd` is ok with the vendor's credit line and counts that match the sides, each side being null (no vendor team: an FCS opponent) or exactly
//     { elo, fpi, spRank, spRating } of the right kinds, with at least 90% of the sides joined (MEASURED 2026-12-04, outbox/cfbd-source-probe-20261204T181458Z.json: 130 of 134 board teams joined,
//     the 4 that did not were FCS) and at least one side holding all four numbers (a check that read nothing is not a pass)
//   - the CACHE: a second read right after the first is served with values, not "building" (the join map is kept in KV on the real binding, not a Map stub)
//   - the OTHER BOARDS: an nfl board carries no cfbd key and no teamId
//   - the KEY: the real CBBD_API_KEY, which this run holds as a secret, appears in no response header or body
// Checks are pure over a map of responses (judge), so they are exercised without a network by --self-test, which also breaks each response on purpose.
//
//   node scripts/cfb-live-verify.mjs --self-test
//   CBBD_API_KEY=... [RELAY=https://...] [DATE=YYYY-MM-DD] node scripts/cfb-live-verify.mjs
import { writeFileSync } from 'node:fs'

// The line the vendor's Terms of Use recommend showing with its data, as the relay sends it. Pinned here, not read from the relay's source: this judges the DEPLOYED answer.
const CFBD_CREDIT = 'Data provided by CollegeFootballData.com.'
const SIDE_KEYS = 'elo,fpi,spRank,spRating'
const JOIN_FLOOR = 0.9

export const keyForms = (key) => {
  if (!key) return []
  const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])
  if (key.length >= 16) f.add(key.slice(0, 12))
  return [...f].filter((x) => x.length > 0)
}
// A board whose join map was not in KV answers `cfbd.why: 'building'` ONCE (src/cfbd.js: the board never waits on the vendor beyond a bound; the build goes on in the background and the next read finds the map).
// That is a state the board is allowed to be in, not a verdict about the values, so the measurement waits and asks again, once.
export const isBuilding = (resp) => !!resp && !!resp.body && !!resp.body.cfbd && resp.body.cfbd.ok === false && resp.body.cfbd.why === 'building'
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
/** Pure. The most recent Saturday on or before `now`'s ET day (college football's slate is on Saturdays). */
export const lastSaturday = (now) => {
  const [y, m, d] = etDay(now).split('-').map(Number)
  const t = Date.UTC(y, m - 1, d)
  return new Date(t - ((new Date(t).getUTCDay() + 1) % 7) * 86400000).toISOString().slice(0, 10)
}
const sidesOf = (resp) => (Array.isArray(resp?.body?.games) ? resp.body.games.flatMap((g) => [g && g.home, g && g.away]) : [])

// R: name -> { status, headers (lower-case names), text, body (parsed JSON or null) }
// ctx: { key, date, espnCount: number | null, espnIds: ['espn:<id>', ...] }
export function judge(R, ctx) {
  const checks = []
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail: String(detail) })
  const v2 = R.v2
  const games = Array.isArray(v2?.body?.games) ? v2.body.games : []
  const sides = sidesOf(v2)
  const cf = v2?.body?.cfbd

  add('cfb-200', v2?.status === 200 && games.length > 0, `status ${v2?.status}, games ${games.length}`)
  const ids = games.map((g) => g && g.id)
  add('cfb-matches-espn', Array.isArray(ctx.espnIds) && ctx.espnIds.length > 0 && new Set(ids).size === ids.length && ids.every((i) => ctx.espnIds.includes(i)) && ctx.espnIds.every((i) => ids.includes(i)),
      `relay ${games.length} games (${new Set(ids).size} distinct ids), ESPN ${ctx.espnCount}`)
  const digitIds = sides.filter((s) => s && typeof s.teamId === 'string' && /^\d+$/.test(s.teamId)).length
  const keyed = sides.length > 0 && sides.every((s) => s && typeof s === 'object' && (s.teamId === null || (typeof s.teamId === 'string' && /^\d+$/.test(s.teamId))))
  add('cfb-team-ids', keyed && digitIds / sides.length >= JOIN_FLOOR, `${digitIds} of ${sides.length} sides carry a digit-string teamId, every side has the key: ${keyed}`)
  const withObj = sides.filter((s) => s && s.cfbd !== null && typeof s.cfbd === 'object')
  const withNull = sides.filter((s) => s && s.cfbd === null)
  const shapeOk = withObj.every((s) => Object.keys(s.cfbd).sort().join() === SIDE_KEYS && ['elo', 'fpi', 'spRank', 'spRating'].every((k) => s.cfbd[k] === null || isNum(s.cfbd[k])))
  const whole = withObj.filter((s) => ['elo', 'fpi', 'spRank', 'spRating'].every((k) => isNum(s.cfbd[k]))).length
  add('cfbd-values', games.length > 0 && !!cf && cf.ok === true && Number.isInteger(cf.season) && cf.source === 'api.collegefootballdata.com' && cf.credit === CFBD_CREDIT
      && (cf.at === null || Number.isFinite(Date.parse(cf.at))) && cf.sides === sides.length && cf.joined === withObj.length && withObj.length + withNull.length === sides.length
      && withObj.length / Math.max(1, sides.length) >= JOIN_FLOOR && shapeOk && whole >= 1,
      `cfbd ${JSON.stringify(cf)}; sides ${sides.length}, with values ${withObj.length}, null ${withNull.length}, all four numbers ${whole}, shape ok ${shapeOk}`)
  const b = R.v2b
  add('cfbd-second-read', !!b && b.status === 200 && b.body?.cfbd?.ok === true && b.body.cfbd.joined === cf?.joined && b.body.cfbd.sides === cf?.sides && JSON.stringify(sidesOf(b).map((s) => s && s.cfbd)) === JSON.stringify(sides.map((s) => s && s.cfbd)),
      `second read status ${b?.status}, cfbd ${JSON.stringify(b?.body?.cfbd)}, same values: ${!!b && JSON.stringify(sidesOf(b).map((s) => s && s.cfbd)) === JSON.stringify(sides.map((s) => s && s.cfbd))}`)
  const nfl = R.nfl
  add('nfl-untouched', nfl?.status === 200 && Array.isArray(nfl.body?.games) && !('cfbd' in (nfl.body || {})) && !sidesOf(nfl).some((s) => s && ('teamId' in s || 'cfbd' in s)), `nfl status ${nfl?.status}, games ${Array.isArray(nfl?.body?.games) ? nfl.body.games.length : 'n/a'}, an nfl board with cfbd or teamId: ${!!nfl && ('cfbd' in (nfl.body || {}) || sidesOf(nfl).some((s) => s && ('teamId' in s || 'cfbd' in s)))}`)
  // The key. A "key" too short to be searched for is not a leak check, and no key at all is NOT RUN: that fails.
  const forms = typeof ctx.key === 'string' && ctx.key.length >= 8 ? keyForms(ctx.key) : []
  const hit = forms.length === 0 ? null : Object.entries(R).filter(([, r]) => r && (forms.some((f) => String(r.text).includes(f)) || forms.some((f) => Object.values(r.headers || {}).some((hv) => String(hv).includes(f))))).map(([k]) => k)
  add('key-in-no-response', forms.length > 0 && hit.length === 0, forms.length === 0 ? 'NOT RUN: no key (or one too short to search for) in this run' : `the key appears in: ${hit.length ? hit.join(', ') : 'no response'}`)
  return { ok: checks.every((c) => c.ok), checks }
}

// ── self-test ──────────────────────────────────────────────────────────────────────────────────
if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const KEY = 'FAKE-CBBD-KEY-0123456789abcdef'
  const resp = (status, body, headers = {}) => ({ status, headers, text: JSON.stringify(body), body })
  const side = (i, cf) => ({ name: 'T' + i, abbr: 'T', score: 0, curatedRank: 99, teamId: String(100 + i), cfbd: cf })
  const vals = (i) => ({ elo: 1500 + i, spRating: 5.5 + i, spRank: i + 1, fpi: 2.25 + i })
  const board = () => {
    const games = Array.from({ length: 6 }, (_, g) => ({ id: `espn:${5000 + g}`, home: side(2 * g, g === 5 ? null : vals(2 * g)), away: side(2 * g + 1, vals(2 * g + 1)) }))   // 12 sides, 11 with values, 1 null
    return { sport: 'cfb', games, count: 6, cfbd: { ok: true, season: 2026, at: '2026-12-04T10:00:00.000Z', source: 'api.collegefootballdata.com', credit: CFBD_CREDIT, sides: 12, joined: 11 } }
  }
  const good = () => ({ v2: resp(200, board()), v2b: resp(200, board()), nfl: resp(200, { sport: 'nfl', games: [{ id: 'espn:1', home: { name: 'A' }, away: { name: 'B' } }], count: 1 }) })
  const ctx = () => ({ key: KEY, date: '2026-11-28', espnCount: 6, espnIds: Array.from({ length: 6 }, (_, g) => `espn:${5000 + g}`) })
  const failing = (R, c = ctx()) => judge(R, c).checks.filter((x) => !x.ok).map((x) => x.id)
  ok(judge(good(), ctx()).ok === true && failing(good()).length === 0, 'the good world passes every check')
  const cases = [
    ['the board answers 500', (R) => { R.v2.status = 500 }, ['cfb-200']],
    ['the board is empty', (R) => { R.v2.body.games = []; R.v2.body.count = 0 }, ['cfb-200', 'cfb-matches-espn', 'cfb-team-ids', 'cfbd-values']],
    ['a game ESPN lists is missing', (R) => { R.v2.body.games = R.v2.body.games.slice(0, 5) }, ['cfb-matches-espn']],
    ['a game is served twice IN ADDITION (seven games, six distinct)', (R) => { R.v2.body.games.push({ ...R.v2.body.games[0] }); R.v2.body.count = 7; R.v2.body.cfbd.sides = 14; R.v2.body.cfbd.joined = 13 }, ['cfb-matches-espn']],
    ['the relay serves a game ESPN does not list (and lacks none of ESPN\'s)', (R) => { R.v2.body.games.push({ ...R.v2.body.games[0], id: 'espn:9999' }); R.v2.body.count = 7; R.v2.body.cfbd.sides = 14; R.v2.body.cfbd.joined = 13 }, ['cfb-matches-espn']],
    ['a game is served twice and another lacks (same length)', (R) => { R.v2.body.games[1] = { ...R.v2.body.games[0] } }, ['cfb-matches-espn']],
    ['a side has no teamId key', (R) => { delete R.v2.body.games[0].home.teamId }, ['cfb-team-ids']],
    ['a teamId is a number, not a string', (R) => { R.v2.body.games[0].home.teamId = 100 }, ['cfb-team-ids']],
    ['a teamId is text that is not digits', (R) => { R.v2.body.games[0].home.teamId = 'georgia' }, ['cfb-team-ids']],
    ['most sides have no teamId', (R) => { for (const g of R.v2.body.games) { g.home.teamId = null; g.away.teamId = null } }, ['cfb-team-ids']],
    ['the envelope says not ok', (R) => { R.v2.body.cfbd = { ok: false, why: 'teams-500', season: 2026 } }, ['cfbd-values']],
    ['the envelope says not ok and everything else is perfect', (R) => { R.v2.body.cfbd.ok = false }, ['cfbd-values']],
    ['the credit names the basketball vendor', (R) => { R.v2.body.cfbd.credit = 'Data provided by CollegeBasketballData.com.' }, ['cfbd-values']],
    ['the source is another host', (R) => { R.v2.body.cfbd.source = 'api.collegebasketballdata.com' }, ['cfbd-values']],
    ['the envelope counts the wrong sides', (R) => { R.v2.body.cfbd.sides = 11 }, ['cfbd-values']],
    ['the envelope counts the wrong joined', (R) => { R.v2.body.cfbd.joined = 12 }, ['cfbd-values']],
    ['the season is text', (R) => { R.v2.body.cfbd.season = '2026' }, ['cfbd-values']],
    ['the age is not a date', (R) => { R.v2.body.cfbd.at = 'yesterday' }, ['cfbd-values']],
    ['a side has the vendor\'s nested object too', (R) => { R.v2.body.games[0].home.cfbd.offense = { rating: 1 } }, ['cfbd-values']],
    ['a side lacks one of the four', (R) => { delete R.v2.body.games[0].home.cfbd.fpi }, ['cfbd-values']],
    ['an elo is a string', (R) => { R.v2.body.games[0].home.cfbd.elo = '1500' }, ['cfbd-values']],
    ['a side has no cfbd key although the envelope is ok', (R) => { delete R.v2.body.games[5].home.cfbd }, ['cfbd-values']],
    ['half the sides are unjoined', (R) => { for (let g = 0; g < 3; g++) { R.v2.body.games[g].home.cfbd = null; R.v2.body.games[g].away.cfbd = null } R.v2.body.cfbd.joined = 5 }, ['cfbd-values']],
    ['no side holds all four numbers', (R) => { for (const g of R.v2.body.games) for (const s of [g.home, g.away]) if (s.cfbd) s.cfbd.spRank = null }, ['cfbd-values']],
    ['the second read is still building', (R) => { R.v2b = resp(200, { sport: 'cfb', games: R.v2.body.games, cfbd: { ok: false, why: 'building', season: 2026 } }) }, ['cfbd-second-read']],
    ['the second read has other values', (R) => { R.v2b.body.games[0].home.cfbd.elo = 1 }, ['cfbd-second-read']],
    ['the second read is missing', (R) => { delete R.v2b }, ['cfbd-second-read']],
    ['the nfl board carries cfbd', (R) => { R.nfl.body.cfbd = { ok: true } }, ['nfl-untouched']],
    ['an nfl side carries a teamId', (R) => { R.nfl.body.games[0].home.teamId = '3' }, ['nfl-untouched']],
    ['the nfl board answers 500', (R) => { R.nfl.status = 500 }, ['nfl-untouched']],
    ['the key is in a body', (R) => { R.v2.text = `{"note":"${KEY}"}` }, ['key-in-no-response']],
    ['the key is in a header', (R) => { R.nfl.headers = { 'x-debug': `Bearer ${KEY}` } }, ['key-in-no-response']],
    ['the key is in a body URL-encoded (a key holding characters that change)', (R) => { R.v2b.text = `?k=${encodeURIComponent('FAKE+KEY/abc123=XYZ-0123')}` }, ['key-in-no-response'], 'FAKE+KEY/abc123=XYZ-0123'],
  ]
  for (const [label, mutate, want, key] of cases) {
    const R = good(); mutate(R)
    const c0 = () => ({ ...ctx(), ...(key ? { key } : {}) })
    let got; try { got = failing(R, c0()) } catch (e) { got = ['THREW ' + e.message] }
    ok(want.every((id) => got.includes(id)) && got.length >= 1, `breaking "${label}" fails ${want.join('+')} (got ${got.join(',') || 'nothing'})`)
    let v; try { v = judge(R, c0()).ok } catch (_) { v = 'THREW' }
    ok(v === false, `... and the VERDICT is not ok, and judge() did not throw: "${label}" (got ${v})`)
  }
  ok(failing(good(), { ...ctx(), key: 'abc' }).join() === 'key-in-no-response' && failing(good(), { ...ctx(), key: undefined }).join() === 'key-in-no-response' && failing(good(), { ...ctx(), key: '' }).join() === 'key-in-no-response', 'a "key" too short to search for, an absent one and an empty one FAIL the leak check as not run')
  ok(failing(good(), { ...ctx(), espnCount: null, espnIds: [] }).join() === 'cfb-matches-espn' && failing((() => { const R = good(); R.v2.body.games = []; R.v2.body.count = 0; return R })(), { ...ctx(), espnCount: 0, espnIds: [] }).includes('cfb-matches-espn'), 'a day whose ESPN board could not be read (or is empty) cannot be compared: that FAILS, even against an empty relay board (two empty lists agree, and that is nothing compared)')
  { const at = (mutate) => { const R = good(); mutate(R); return failing(R) }
    ok(at((R) => { R.v2.body.cfbd.at = null }).length === 0, 'the age may be null (the relay says so when it does not know it): that passes')
    ok(at((R) => { for (const r of [R.v2, R.v2b]) r.body.games[0].home.cfbd = { elo: null, spRating: null, spRank: null, fpi: null } }).length === 0, 'a joined side whose four values are all null is allowed by the shape (the other sides still hold numbers)')
    // the floor, both sides: 10 of 11 sides with values is above 0.9 of 12? 11/12 = .916 passes; 10/12 = .833 fails
    ok(at((R) => { R.v2.body.games[4].home.cfbd = null; R.v2.body.cfbd.joined = 10; R.v2b.body = JSON.parse(JSON.stringify(R.v2.body)) }).join() === 'cfbd-values', '10 of 12 sides joined (83%) is below the floor of 90%')
    ok(at((R) => { R.v2.body.games[5].home.cfbd = vals(10); R.v2.body.cfbd.joined = 12; R.v2b.body = JSON.parse(JSON.stringify(R.v2.body)) }).length === 0, '12 of 12 joined passes') }
  ok(isBuilding({ body: { cfbd: { ok: false, why: 'building' } } }) === true && isBuilding({ body: { cfbd: { ok: true } } }) === false && isBuilding({ body: { cfbd: { ok: false, why: 'teams-500' } } }) === false && isBuilding({ body: { cfbd: { ok: true, why: 'building' } } }) === false && isBuilding(null) === false && isBuilding({}) === false && isBuilding({ body: null }) === false, 'only a named failure that says building is building')
  ok(lastSaturday(new Date('2026-12-04T15:00:00Z')) === '2026-11-28' && lastSaturday(new Date('2026-11-28T18:00:00Z')) === '2026-11-28' && lastSaturday(new Date('2026-11-29T18:00:00Z')) === '2026-11-28' && lastSaturday(new Date('2026-12-05T02:00:00Z')) === '2026-11-28', 'the last Saturday: from a Friday, on a Saturday, from a Sunday, and Saturday 02:00 UTC (still Friday night in New York)')
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}

// ── the measurement ──────────────────────────────────────────────────────────────────────────────
const RELAY = (process.env.RELAY || 'https://field-relay-nba.jeffunglesbee.workers.dev').replace(/\/$/, '')
// string | undefined: an absent secret is not an empty one, and judge() fails the leak check as NOT RUN for either (Rule 99).
const KEY_RAW = process.env.CBBD_API_KEY
const KEY = typeof KEY_RAW === 'string' && KEY_RAW.trim() !== '' ? KEY_RAW.trim() : undefined
const DATE = process.env.DATE && /^\d{4}-\d{2}-\d{2}$/.test(process.env.DATE) ? process.env.DATE : lastSaturday(new Date())

async function get(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) })
    const text = await r.text()
    let body = null; try { body = JSON.parse(text) } catch { /* not JSON */ }
    return { status: r.status, headers: Object.fromEntries([...r.headers.entries()]), text, body }
  } catch (e) { return { status: `ERR ${e.message}`, headers: {}, text: '', body: null } }
}
const R = {}
R.v2 = await get(`${RELAY}/v2/games?sport=cfb&date=${DATE}`)
if (isBuilding(R.v2)) { await new Promise((r) => setTimeout(r, 10000)); R.v2 = await get(`${RELAY}/v2/games?sport=cfb&date=${DATE}`) }   // see isBuilding: asked ONCE more, so a board still building is judged as it is
R.v2b = await get(`${RELAY}/v2/games?sport=cfb&date=${DATE}`)
R.nfl = await get(`${RELAY}/v2/games?sport=nfl&date=${DATE}`)
const espn = await get(`https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates=${DATE.replace(/-/g, '')}`)
const events = Array.isArray(espn.body?.events) ? espn.body.events : null
const ctx = { key: KEY, date: DATE, espnCount: events ? events.length : null, espnIds: events ? events.map((e) => `espn:${e && e.id}`) : [] }

let verdict
try { verdict = judge(R, ctx) } catch (e) { verdict = { ok: false, checks: [{ id: 'judge-crashed', ok: false, detail: `judge() threw: ${String(e && e.message).slice(0, 200)}` }] } }
const redact = (s) => keyForms(KEY).sort((a, b) => b.length - a.length).reduce((t, f) => t.split(f).join('[KEY]'), String(s))
console.log(`relay ${RELAY}  date ${DATE}`)
for (const c of verdict.checks) console.log(`  ${c.ok ? 'PASS' : 'FAIL'}  ${c.id.padEnd(22)} ${redact(c.detail)}`)
console.log(`COVERAGE: ${verdict.checks.length} checks over ${Object.keys(R).length} relay responses (cfb board twice, nfl board once) for ONE day (${DATE}) and one ESPN read of the same day; ${events ? events.length : 'no'} ESPN events. NOT covered: another day, the vendor's own numbers (what Elo, SP+ or FPI should be for a team), the join for a team that is not on this day's board, and the 90% floor's cause for any one unjoined side.`)
console.log(`${verdict.checks.filter((c) => c.ok).length} of ${verdict.checks.length} passed.`)
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const file = `outbox/cfb-live-verify-${stamp}.json`
const redactDeep = (v) => (typeof v === 'string' ? redact(v) : Array.isArray(v) ? v.map(redactDeep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [redact(k), redactDeep(x)])) : v)
const summarize = (r) => ({ status: r.status, headers: Object.fromEntries(Object.entries(r.headers).filter(([k]) => /^(x-field-|x-relay-|x-cache|content-type|cf-cache|age)/.test(k))), bytes: r.text.length })
const sample = (r) => (Array.isArray(r.body?.games) ? r.body.games.slice(0, 3).map((g) => ({ id: g.id, home: { name: g.home?.name, teamId: g.home?.teamId, cfbd: g.home?.cfbd }, away: { name: g.away?.name, teamId: g.away?.teamId, cfbd: g.away?.cfbd } })) : null)
const text = redact(JSON.stringify(redactDeep({ at: new Date().toISOString(), relay: RELAY, date: DATE, ctx: { espnCount: ctx.espnCount, keyPresent: !!KEY }, ok: verdict.ok, checks: verdict.checks, envelope: R.v2.body?.cfbd ?? null, firstThreeGames: sample(R.v2), responses: Object.fromEntries(Object.entries(R).map(([k, r]) => [k, summarize(r)])) }), null, 2))
if (KEY && keyForms(KEY).some((f) => text.includes(f))) { console.error('FATAL: the key is in the artifact; it was NOT written'); process.exit(2) }
writeFileSync(file, text)
console.log(`wrote ${file}`)
process.exit(verdict.ok ? 0 : 1)
