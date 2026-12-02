#!/usr/bin/env node
// What do the two college-basketball sources actually answer? PROBE BEFORE BUILD (Rules 68, 87.1, 100).
//
// WHY THIS EXISTS. The CBB wiring ask (2026-12-02) rests on premises the sandbox cannot test: it gets HTTP 000 to
// site.api.espn.com and a proxy 403 to api.collegebasketballdata.com, and the CBBD key lives only in GitHub Actions
// secrets. So this runs on a runner, and it prints measurements. It decides nothing.
//
// PREMISES IT REFUTES OR CONFIRMS, each with the one thing that answers it:
//   P1  the GitHub secret is named CBBD_API_KEY and is set        -> presence + whitespace check (never the value)
//   P2  the key is Tier 1+, so /scoreboard answers               -> /info tierName + one /scoreboard call
//   P3  the monthly allowance (docs: 1,000 free, CFB+CBB shared) -> /info monthlyLimit / remainingCalls
//   P4  /teams, /conferences, /ratings/adjusted are real paths   -> one call each, status + shape
//   P5  X-CallLimit-Remaining exists and is an integer           -> read off the real responses
//   P6  what each call costs                                     -> /info balance before and after each one
//   P7  ESPN's default CBB scoreboard returns every D-I game     -> bare vs limit=50 vs groups=50&limit=400, as id sets
//   P8  curatedRank rides on each competitor, 99 = unranked      -> counted off the real board
//   P9  status.period is 1,2 for halves and 3+ for overtime      -> period x linescore length, per status name
//   P10 ESPN's league abbreviation is NCAAM                      -> leagues[0].abbreviation
//
// THE KEY NEVER LEAVES THIS PROCESS. It is sent as a Bearer header and nowhere else. Everything printed or written passes
// through redact(), and --self-test proves that on a fake key (and was run with redact() broken to see it fail).
//
//   node scripts/cbb-source-probe.mjs --self-test
//   CBBD_API_KEY=... node scripts/cbb-source-probe.mjs [YYYYMMDD ...]

import { readFileSync, writeFileSync } from 'node:fs'

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard'
const CBBD = 'https://api.collegebasketballdata.com'

// Every spelling of the key that could reach an output: as is, JSON-escaped (a key holding a quote or a backslash is printed that way inside JSON), URL-encoded, and the first and
// last 8 characters of a long one (a body cut at a length limit can end mid-key). Longest first, so the whole key goes before its pieces.
export const forms = (key) => {
  if (!key) return []
  const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])
  if (key.length >= 16) { f.add(key.slice(0, 8)); f.add(key.slice(-8)) }
  return [...f].filter((x) => x.length > 0).sort((a, b) => b.length - a.length)
}
export const redact = (text, key) => forms(key).reduce((t, f) => t.split(f).join('[KEY]'), String(text))
// redact() on SERIALIZED text misses a spelling that JSON.stringify escapes a second time: a vendor body that carries the JSON-escaped key as a string VALUE is written with its
// backslashes doubled, which none of forms() matches, and the middle of the key survives. (Found by scripts/check-cbb-sinks.mjs, which runs this file against a hostile stub.)
// So vendor JSON is redacted value by value, and key by key, the moment it is parsed, before anything serializes it.
export const redactDeep = (v, key) => (typeof v === 'string' ? redact(v, key)
  : Array.isArray(v) ? v.map((x) => redactDeep(x, key))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [redact(k, key), redactDeep(x, key)]))
  : v)
// The secret as it is SENT, and as it is searched for: trimmed once, here. undefined when there is none (an absent secret is not an empty one: Rule 99).
export const readKey = (raw) => (typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined)

// The ET calendar day as YYYYMMDD: ESPN's `dates=` is an ET day, which is not the UTC day after 19:00 ET.
export const etDay = (d) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(d).replaceAll('-', '')

// The last n ET calendar days, newest first, as YYYYMMDD. By CALENDAR arithmetic, not by subtracting 24-hour instants from now: across a DST change that duplicates one day and skips
// another (2026-11-02T04:30Z gave 20261101 twice and no 20261026). Start from today's ET date, take UTC noon of it (always the same calendar day in ET), and step back whole UTC days.
export const lastEtDays = (now, n) => {
  const t = etDay(now), noon = Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), 12)
  return Array.from({ length: n }, (_, i) => etDay(new Date(noon - i * 86400000)))
}

const hist = (xs) => xs.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {})

export function summarizeEspn(j) {
  const events = Array.isArray(j?.events) ? j.events : []
  const comp0 = (e) => e?.competitions?.[0] || {}
  const comps = events.flatMap((e) => comp0(e).competitors || [])
  const ranked = comps.filter((c) => c && typeof c.curatedRank === 'object' && c.curatedRank !== null)
  const name = (e) => comp0(e).status?.type?.name ?? 'MISSING'
  const homeOf = (e) => (comp0(e).competitors || []).find((c) => c.homeAway === 'home') || {}
  return {
    events: events.length,
    ids: events.map((e) => String(e.id)),
    leagueAbbreviation: j?.leagues?.[0]?.abbreviation ?? null,
    leagueName: j?.leagues?.[0]?.name ?? null,
    leagueSlug: j?.leagues?.[0]?.slug ?? null,
    statusNames: hist(events.map(name)),
    statusStateByName: hist(events.map((e) => `${name(e)}|state=${comp0(e).status?.type?.state ?? 'MISSING'}`)),
    periodByStatus: hist(events.map((e) => `${name(e)}|period=${comp0(e).status?.period ?? 'MISSING'}`)),
    homeLinescoreLengthByStatus: hist(events.map((e) => `${name(e)}|n=${(homeOf(e).linescores || []).length}`)),
    competitorsTotal: comps.length,
    curatedRankPresent: ranked.length,
    curatedRankHistogram: hist(ranked.map((c) => (c.curatedRank.current === 99 ? '99(unranked)' : c.curatedRank.current <= 25 ? 'ranked(1-25)' : `other(${c.curatedRank.current})`))),
    competitorsWithoutCuratedRank: comps.length - ranked.length,
    weekNumberPresent: events.filter((e) => e?.week?.number != null).length,
    venueFullNamePresent: events.filter((e) => comp0(e).venue?.fullName).length,
  }
}

// A trimmed, real example of one event, for the artifact: enough to read the field names, nothing else.
export function trimEvent(e) {
  if (!e) return null
  const c = e.competitions?.[0] || {}
  return {
    id: e.id, name: e.name, date: e.date, week: e.week ?? null, seasonType: e.season?.type ?? null,
    status: { name: c.status?.type?.name, state: c.status?.type?.state, period: c.status?.period, displayClock: c.status?.displayClock, shortDetail: c.status?.type?.shortDetail },
    competitors: (c.competitors || []).map((t) => ({
      homeAway: t.homeAway, score: t.score, curatedRank: t.curatedRank ?? 'ABSENT',
      linescores: t.linescores, team: { abbreviation: t.team?.abbreviation, displayName: t.team?.displayName },
    })),
  }
}

// One FULL raw event per class, first match across every board: real ESPN bodies to use as fixtures, not summaries.
// A class with no match is null, and says so in the output, rather than being filled from another class.
export function pickExamples(boards) {
  const evs = boards.flatMap((b) => (Array.isArray(b?.events) ? b.events : []))
  const st = (e) => e?.competitions?.[0]?.status
  const top25 = (e) => (e?.competitions?.[0]?.competitors || []).some((c) => c?.curatedRank?.current != null && c.curatedRank.current <= 25)
  const find = (pred) => evs.find(pred) ?? null
  return {
    halftime: find((e) => st(e)?.type?.name === 'STATUS_HALFTIME'),
    inProgress: find((e) => st(e)?.type?.name === 'STATUS_IN_PROGRESS'),
    endPeriod: find((e) => st(e)?.type?.name === 'STATUS_END_PERIOD'),
    canceled: find((e) => st(e)?.type?.name === 'STATUS_CANCELED'),
    rankedFinal: find((e) => st(e)?.type?.name === 'STATUS_FINAL' && top25(e)),
    overtimeFinal: find((e) => st(e)?.type?.name === 'STATUS_FINAL' && (st(e)?.period ?? 0) > 2),
  }
}

export function describe(json) {
  if (Array.isArray(json)) return { kind: 'array', length: json.length, firstKeys: Object.keys(json[0] || {}) }
  if (json && typeof json === 'object') return { kind: 'object', keys: Object.keys(json) }
  return { kind: 'not-json' }
}

// The CBBD plan, named ONCE so the loop and its coverage line cannot disagree. /scoreboard is read three times because one reading of "consumed 0" is one reading; the first three are
// the calls the pool is charged for. (2026-12-02: the coverage line used to print the count WITHOUT the scoreboard reads beside a literal 6 that INCLUDED them, "3 (6 are planned)", which
// reads as half a run when the run was whole. A numerator and a denominator that are counted differently are a claim about nothing.)
export const CBBD_PLAN = ['/teams', '/conferences', '/ratings/adjusted?season=2027', '/scoreboard', '/scoreboard', '/scoreboard']
export const cbbdCoverage = (calls) => {
  const c = Array.isArray(calls) ? calls : []
  return `CBBD reads made: ${c.length} of ${CBBD_PLAN.length} planned (answered 200: ${c.filter((x) => x && x.status === 200).length}; none are planned unless /info answers 200)`
}

// ── self-test ────────────────────────────────────────────────────────────────────────────────────────────────────────
if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const okf = (fn, label) => { let v; try { v = fn() } catch (e) { v = false; label += ` (it threw: ${e && e.message})` } ok(v, label) }   // a broken source must fail an assertion, not end the run
  const KEY = 'FAKE-KEY-0123456789'
  okf(() => redact(`Bearer ${KEY} and ${KEY}`, KEY) === 'Bearer [KEY] and [KEY]', 'redact replaces every occurrence')
  okf(() => !redact(`x${KEY}y`, KEY).includes(KEY), 'redact leaves no copy of the key')
  okf(() => redact('abc', '') === 'abc' && redact('abc', undefined) === 'abc', 'redact with no key is the identity, not a split on every character')
  const LONG = 'sk-live_AbCdEfGhIjKlMnOpQrStUv'   // 30 characters
  for (const [what, key] of [['a quote', 'FA"KE-abc123'], ['a backslash', 'FA\\KE-abc123'], ['a plus and a slash', 'F+K/abc=XYZ'], ['a long one', LONG]]) {   // the first three are under 16 characters: no prefix or tail piece to hide a missing spelling
    const wire = (t) => redact(t, key)
    okf(() => !wire(`{"echoedKey":${JSON.stringify(key)}}`).includes(JSON.stringify(key).slice(1, -1)) && !wire(`key=${encodeURIComponent(key)}`).includes(encodeURIComponent(key)) && !wire(`Bearer ${key}`).includes(key), `redact removes the key in its plain, JSON-escaped and URL-encoded spellings (${what})`)
  }
  ok(!redact(`401 body ${'x'.repeat(285)} key=${LONG}`.slice(0, 300), LONG).includes(LONG.slice(0, 8)) && !redact(`a prefix cut mid-key: ${LONG.slice(0, 11)}`, LONG).includes(LONG.slice(0, 8)), 'a body cut at a length limit leaves no 8-character piece of the key')
  ok(!redact(`...${LONG.slice(-9)}`, LONG).includes(LONG.slice(-8)), 'nor the tail of it')
  ok(readKey('  abc \n') === 'abc' && readKey(undefined) === undefined && readKey('') === undefined && readKey('  \n ') === undefined && readKey(7) === undefined, 'the secret is trimmed once; an absent, empty or blank one is undefined, not an empty string')
  okf(() => forms('abcdefghij').join() === 'abcdefghij' && forms('abc').join() === 'abc', 'a key under 16 characters has no prefix or tail pieces (they would redact ordinary words)')
  okf(() => forms(undefined).length === 0 && forms('').length === 0 && redact('abc', undefined) === 'abc', 'no key has no forms, and redacting with none is the identity')
  okf(() => { const k = 'Kq"7\\zT/pL+9x=Rm2WvB4nYd8sHc6JfGa1'; const body = { a: JSON.stringify(k).slice(1, -1), [k]: [encodeURIComponent(k), { n: 3, ok: true, z: null }] }; const t = JSON.stringify(redactDeep(body, k)); return !t.includes('pL+9x=Rm2W') && !t.includes('Rm2WvB4n') && t.includes('"n":3') && t.includes('true') && t.includes('null'); }, 'redactDeep removes the key from string values (incl. a JSON-escaped one that serialization would escape again), from object keys and from nested arrays, and leaves numbers, booleans and null alone')
  ok(etDay(new Date('2026-12-02T03:00:00Z')) === '20261201', 'ET day: 03:00Z is the evening of the 1st in ET')
  ok(etDay(new Date('2026-12-02T15:00:00Z')) === '20261202', 'ET day: 15:00Z is the same day')
  const board = { leagues: [{ abbreviation: 'NCAAM', name: 'NCAA Men\'s Basketball', slug: 'mens-college-basketball' }], events: [
    { id: '1', week: { number: 5 }, competitions: [{ status: { type: { name: 'STATUS_FINAL' }, period: 3 }, venue: { fullName: 'A' }, competitors: [
      { homeAway: 'home', linescores: [{ value: 30 }, { value: 30 }, { value: 5 }], curatedRank: { current: 5 } },
      { homeAway: 'away', linescores: [{ value: 28 }, { value: 32 }, { value: 4 }], curatedRank: { current: 99 } }] }] },
    { id: '2', competitions: [{ status: { type: { name: 'STATUS_IN_PROGRESS' }, period: 2 }, competitors: [
      { homeAway: 'home', linescores: [{ value: 20 }, { value: 10 }] }, { homeAway: 'away', linescores: [{ value: 18 }, { value: 9 }], curatedRank: { current: 24 } }] }] },
    { id: '3', competitions: [{ status: { type: { name: 'STATUS_SCHEDULED' }, period: 0 }, competitors: [{ homeAway: 'home' }, { homeAway: 'away' }] }] },
  ] }
  let s = {}
  try { s = summarizeEspn(board) } catch (e) { ok(false, `summarizeEspn threw on a normal board: ${e && e.message}`) }
  ok(s.events === 3 && s.ids.join() === '1,2,3', 'events and ids')
  ok(s.leagueAbbreviation === 'NCAAM', 'league abbreviation')
  ok(s.competitorsTotal === 6 && s.curatedRankPresent === 3 && s.competitorsWithoutCuratedRank === 3, 'curatedRank counted off the competitors, absent ones counted too')
  ok(s.curatedRankHistogram?.['99(unranked)'] === 1 && s.curatedRankHistogram?.['ranked(1-25)'] === 2, 'curatedRank 99 is unranked, 1-25 ranked')
  ok(s.periodByStatus?.['STATUS_FINAL|period=3'] === 1 && s.homeLinescoreLengthByStatus?.['STATUS_FINAL|n=3'] === 1, 'an overtime final reads period 3 with three linescores')
  ok(s.weekNumberPresent === 1 && s.venueFullNamePresent === 1, 'week and venue presence')
  ok(s.statusStateByName?.['STATUS_FINAL|state=MISSING'] === 1 && s.statusStateByName?.['STATUS_IN_PROGRESS|state=MISSING'] === 1, 'status x state is counted per status name, MISSING when ESPN sent none')
  const mk = (id, name, state, period, ranked) => ({ id, competitions: [{ status: { type: { name, state }, period }, competitors: [{ homeAway: 'home', curatedRank: { current: ranked ?? 99 } }, { homeAway: 'away', curatedRank: { current: 99 } }] }] })
  const ex = pickExamples([{ events: [mk('a', 'STATUS_HALFTIME', 'in', 1)] }, { events: [mk('b', 'STATUS_IN_PROGRESS', 'in', 2), mk('g', 'STATUS_FINAL', 'post', 2), mk('c', 'STATUS_FINAL', 'post', 3), mk('d', 'STATUS_FINAL', 'post', 2, 7), mk('e', 'STATUS_END_PERIOD', 'in', 2), mk('f', 'STATUS_CANCELED', 'post', 0)] }])
  ok(ex.halftime?.id === 'a' && ex.inProgress?.id === 'b' && ex.endPeriod?.id === 'e' && ex.canceled?.id === 'f', 'pickExamples finds each live/odd status across boards')
  ok(ex.overtimeFinal?.id === 'c' && ex.rankedFinal?.id === 'd', 'an overtime final is a final past period 2; a ranked final has a top-25 competitor, and neither is filled from the other class')
  ok(pickExamples([{ events: [mk('x', 'STATUS_FINAL', 'post', 2)] }]).halftime === null && pickExamples([]).overtimeFinal === null && pickExamples([null]).inProgress === null, 'a class with no match is null, not borrowed')
  ok(summarizeEspn(null).events === 0 && summarizeEspn({}).events === 0, 'no events is zero, not a throw')
  { const days = (iso, n = 7) => lastEtDays(new Date(iso), n)
    const consecutive = (ds) => ds.every((d, i) => i === 0 || (Date.UTC(+ds[i - 1].slice(0, 4), +ds[i - 1].slice(4, 6) - 1, +ds[i - 1].slice(6, 8)) - Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8))) === 86400000)
    ok(days('2026-11-02T04:30:00Z').join() === '20261101,20261031,20261030,20261029,20261028,20261027,20261026', 'across the November DST change (04:30Z is still the 1st in ET): seven distinct consecutive days, none twice (the 24-hour-instant version gave 20261101 twice and no 20261026)')
    ok(consecutive(days('2027-03-15T04:30:00Z')) && new Set(days('2027-03-15T04:30:00Z')).size === 7 && days('2027-03-15T04:30:00Z')[0] === '20270315' && days('2027-03-15T04:30:00Z')[1] === '20270314', 'across the March DST change: seven distinct consecutive days, none skipped')
    ok(days('2026-12-02T03:58:00Z')[0] === '20261201' && days('2026-12-02T05:00:00Z')[0] === '20261202', 'the ET day turns over at 05:00Z in winter, not at UTC midnight')
    ok(days('2026-07-01T03:59:00Z')[0] === '20260630' && days('2026-07-01T04:00:00Z')[0] === '20260701', 'and at 04:00Z in summer') }
  ok(describe([{ a: 1 }]).firstKeys[0] === 'a' && describe({ k: 1 }).keys[0] === 'k' && describe('x').kind === 'not-json', 'describe')
  ok(trimEvent(board.events[1]).competitors[0].curatedRank === 'ABSENT', 'trimEvent says ABSENT, not undefined, when ESPN sent no curatedRank')
  { const rec = (path, status) => ({ path, status })
    const whole = CBBD_PLAN.map((p) => rec(p, 200))
    okf(() => cbbdCoverage(whole).startsWith('CBBD reads made: 6 of 6 planned (answered 200: 6;'), 'a whole run reads 6 of 6, counting the /scoreboard reads on both sides')
    okf(() => cbbdCoverage(whole.slice(0, 3)).startsWith('CBBD reads made: 3 of 6 planned (answered 200: 3;'), 'a run that stopped after three reads says 3 of 6, not 3 of a 6 it had already counted differently')
    okf(() => cbbdCoverage([rec('/teams', 200), rec('/conferences', 401), rec('/ratings/adjusted?season=2027', 429)]).startsWith('CBBD reads made: 3 of 6 planned (answered 200: 1;'), 'a read that did not answer 200 is made but not answered')
    okf(() => cbbdCoverage(undefined).startsWith('CBBD reads made: 0 of 6 planned (answered 200: 0;') && cbbdCoverage(null).startsWith('CBBD reads made: 0 of 6') && cbbdCoverage([null]).includes('(answered 200: 0;'), 'no calls, null calls and a null entry are zero reads or zero answers, not a throw') }
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}

// ── the measurement ──────────────────────────────────────────────────────────────────────────────────────────────────
// string | undefined, and it stays that: an absent secret is not an empty one (the absence-collapse ratchet, Rule 99). Every use below tests `KEY` before it reads it.
// KEY is the TRIMMED secret and is exactly what is sent and what is redacted; KEY_RAW is kept only to report whether the stored secret had whitespace around it.
const KEY_RAW = process.env.CBBD_API_KEY
const KEY = readKey(KEY_RAW)
const out = { probedAt: new Date().toISOString(), espn: {}, cbbd: {} }
const line = (s = '') => console.log(redact(s, KEY))

async function espnFetch(qs) {
  const url = `${ESPN}?${qs}`
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) })
    if (!r.ok) return { ok: false, why: `HTTP ${r.status}` }
    return { ok: true, json: await r.json() }
  } catch (e) { return { ok: false, why: e.message } }
}

const argDates = process.argv.slice(2).filter((a) => /^\d{8}$/.test(a))
const dates = argDates.length ? argDates : lastEtDays(new Date(), 7)

line('\nESPN mens-college-basketball scoreboard: which query returns the whole slate?')
line('  date      bare  limit=50  groups=50  groups=50&limit=400   in-bare-not-in-full  in-full-not-in-bare')
line('  ' + '-'.repeat(96))
let espnAnswered = false
const espnReads = { planned: 0, answered: 0, groupsPlanned: 0, groupsAnswered: 0 }
let fullest = null
const boards = []
for (const d of dates) {
  const v = {}
  for (const [k, qs] of [['bare', `dates=${d}`], ['limit50', `dates=${d}&limit=50`], ['groups50', `dates=${d}&groups=50`], ['groups50limit400', `dates=${d}&groups=50&limit=400`]]) {
    const r = await espnFetch(qs)
    espnReads.planned++; if (k === 'groups50limit400') espnReads.groupsPlanned++
    if (r.ok) { espnReads.answered++; if (k === 'groups50limit400') espnReads.groupsAnswered++ }
    v[k] = r.ok ? summarizeEspn(r.json) : { error: r.why }
    if (r.ok) { espnAnswered = true; if (k === 'groups50limit400') boards.push(r.json); if (k === 'groups50limit400' && (!fullest || v[k].events > fullest.s.events)) fullest = { d, s: v[k], json: r.json } }
  }
  const full = v.groups50limit400
  const bare = v.bare
  const cell = (x) => (x?.events ?? '?').toString().padStart(4)
  let a = '?', b = '?'
  if (bare?.ids && full?.ids) {
    const fs = new Set(full.ids), bs = new Set(bare.ids)
    a = bare.ids.filter((i) => !fs.has(i)).length
    b = full.ids.filter((i) => !bs.has(i)).length
  }
  out.espn[d] = { ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.error ? x : { ...x, ids: undefined }])), inBareNotInFull: a, inFullNotInBare: b }
  line(`  ${d} ${cell(v.bare)}  ${cell(v.limit50).padStart(8)}  ${cell(v.groups50).padStart(9)}  ${cell(v.groups50limit400).padStart(19)}   ${String(a).padStart(19)}  ${String(b).padStart(19)}`)
}
if (fullest) {
  out.espnShape = { date: fullest.d, summary: { ...fullest.s, ids: undefined } }
  const evs = fullest.json.events || []
  const firstWith = (pred) => evs.find(pred)
  const rk = (e) => (e.competitions?.[0]?.competitors || []).some((c) => c.curatedRank?.current != null && c.curatedRank.current <= 25)
  out.espnShape.exampleRanked = trimEvent(firstWith(rk))
  out.espnShape.exampleFinal = trimEvent(firstWith((e) => e.competitions?.[0]?.status?.type?.name === 'STATUS_FINAL'))
  out.espnShape.exampleOvertimeFinal = trimEvent(firstWith((e) => e.competitions?.[0]?.status?.type?.name === 'STATUS_FINAL' && (e.competitions[0].status.period ?? 0) > 2))
  out.espnShape.exampleLive = trimEvent(firstWith((e) => e.competitions?.[0]?.status?.type?.state === 'in'))
  line(`\n  fullest slate: ${fullest.d}, ${fullest.s.events} event(s). league abbreviation: ${fullest.s.leagueAbbreviation}`)
  line(`  statuses: ${JSON.stringify(fullest.s.statusNames)}`)
  line(`  period by status: ${JSON.stringify(fullest.s.periodByStatus)}`)
  line(`  home linescore length by status: ${JSON.stringify(fullest.s.homeLinescoreLengthByStatus)}`)
  line(`  curatedRank on ${fullest.s.curatedRankPresent} of ${fullest.s.competitorsTotal} competitors: ${JSON.stringify(fullest.s.curatedRankHistogram)}`)
}

out.espnRaw = pickExamples(boards)
line('\n  raw examples kept (full ESPN events): ' + Object.entries(out.espnRaw).map(([k, v]) => `${k}=${v ? v.id : 'NONE'}`).join(' '))
{
  const agg = {}
  for (const b of boards) for (const [k, n] of Object.entries(summarizeEspn(b).statusStateByName)) agg[k] = (agg[k] || 0) + n
  out.espnStatusStateByName = agg
  line('  status x state over every board: ' + JSON.stringify(agg))
}

// CBBD. One metered call per path, with the free /info before and after each, so the cost of each call is measured.
line('\nCBBD (key present: ' + (KEY ? 'yes' : 'NO') + ')')
out.cbbd.keyPresent = !!KEY
out.cbbd.keyHasSurroundingWhitespace = KEY ? KEY_RAW !== KEY : null
out.cbbd.keyLooksBearerSafe = KEY ? /^[\x21-\x7e]+$/.test(KEY) : null
line(`  surrounding whitespace in the secret: ${out.cbbd.keyHasSurroundingWhitespace}  printable-ASCII only: ${out.cbbd.keyLooksBearerSafe}`)

async function cbbd(path) {
  const t0 = Date.now()
  try {
    const r = await fetch(CBBD + path, { headers: { Authorization: `Bearer ${KEY}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) })
    const text = await r.text()
    const headers = {}
    r.headers.forEach((v, k) => { if (/^(x-|ratelimit|retry-after|content-type|cache-control|age|cf-cache)/i.test(k)) headers[k] = redact(v, KEY) })
    let json = null; try { json = redactDeep(JSON.parse(text), KEY) } catch { /* not json */ }
    return { path, status: r.status, ms: Date.now() - t0, bytes: text.length, headers, shape: describe(json), errorText: r.ok ? null : redact(text, KEY).slice(0, 300), json }
  } catch (e) { return { path, status: null, ms: Date.now() - t0, bytes: 0, headers: {}, shape: describe(null), errorText: null, json: null, error: redact(e.message, KEY) } }
}

if (!KEY) {
  line('  NOT OBSERVABLE: CBBD_API_KEY is empty in this run, so the secret is missing or misnamed. Nothing about CBBD is concluded.')
} else {
  const info0 = await cbbd('/info')
  out.cbbd.info = { status: info0.status, body: info0.json, errorText: info0.errorText, headers: info0.headers }
  line(`  /info -> ${info0.status}  ${info0.json ? JSON.stringify(info0.json) : info0.errorText || info0.error}`)
  out.cbbd.calls = []
  let before = info0.json?.remainingCalls ?? null
  if (info0.status === 200) {
   try {
    // /scoreboard three times: one reading of 'consumed 0' is one reading, and the cache TTL chosen for it depends on whether it is metered.
    for (const p of CBBD_PLAN) {
      const c = await cbbd(p)
      const after = await cbbd('/info')
      const remAfter = after.json?.remainingCalls ?? null
      const rec = { path: p, status: c.status, ms: c.ms, bytes: c.bytes, headers: c.headers, shape: c.shape, errorText: c.errorText, error: c.error,
        callsConsumed: before != null && remAfter != null ? before - remAfter : null }
      if (p === '/scoreboard' && Array.isArray(c.json)) {
        rec.scoreboard = { games: c.json.length, status: hist(c.json.map((g) => g?.status)), periodAndLineScores: hist(c.json.map((g) => `period=${g?.period}|home=${(g?.homeTeam?.lineScores || []).length}`)), firstKeys: Object.keys(c.json[0] || {}), bettingKeys: Object.keys(c.json[0]?.betting || {}) }
      }
      out.cbbd.calls.push(rec)
      line(`  ${p} -> ${c.status}  ${c.bytes} bytes  X-CallLimit-Remaining=${c.headers['x-calllimit-remaining'] ?? 'ABSENT'}  consumed=${rec.callsConsumed}  ${c.errorText || ''}`)
      before = remAfter
    }
   } catch (e) { out.cbbd.error = redact(String(e && e.message), KEY); line(`  the CBBD loop stopped on an error AFTER spending calls (kept in the artifact): ${out.cbbd.error}`) }
  }
}

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const file = `outbox/cbb-source-probe-${stamp}.json`
const text = redact(JSON.stringify(redactDeep(out, KEY), null, 2), KEY)
// The scan comes BEFORE the write, and looks for every spelling forms() knows: a file the scan refuses is never on disk, so nothing later (the workflow's commit step is `always()`) can publish it.
if (KEY && forms(KEY).some((f) => text.includes(f))) { console.error('FATAL: the key is in the artifact; it was NOT written'); process.exit(2) }
writeFileSync(file, text)
line(`\nwrote ${file} (${text.length} bytes)`)
// What this run measured, in the same breath as its verdict (Rule 91): a run that did not measure what it exists for is not a green one.
const info = out.cbbd.info
line(`COVERAGE: ESPN reads answered ${espnReads.answered} of ${espnReads.planned} (groups=50&limit=400: ${espnReads.groupsAnswered} of ${espnReads.groupsPlanned}); CBBD key present: ${!!KEY}; CBBD /info answered 200: ${info ? info.status === 200 : false}; ${cbbdCoverage(out.cbbd.calls)}.`)
if (espnReads.groupsAnswered === 0) { line('NOT OBSERVABLE: no groups=50&limit=400 read answered, so nothing about the Division I board was measured.'); process.exit(1) }
if (!KEY) process.exit(1)
if (!info || info.status !== 200) { line(`NOT OBSERVABLE: CBBD /info did not answer 200 (${info ? info.status : 'no read'}), so the key's tier and what a call costs were not measured.`); process.exit(1) }
