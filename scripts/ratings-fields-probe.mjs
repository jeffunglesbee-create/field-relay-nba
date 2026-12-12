#!/usr/bin/env node
// Which fields do CBBD's /ratings/adjusted and CFBD's six rating files really carry, to what depth, and does each team join to exactly one row? PROBE BEFORE BUILD (Rules 68, 87.1, 100).
//
// WHY THIS EXISTS. docs/CC-CMD-2026-12-12-vendor-ratings-all-fields.md: the owner ordered "every field in /ratings/adjusted and the CFBD ratings files" on 2026-12-12. The earlier probes
// (scripts/cbb-source-probe.mjs, scripts/cfbd-source-probe.mjs) recorded the FIRST row's keys (CBBD) and one level of child keys (CFBD), and counted a team with "a row", not a team with exactly
// one. The board forwards the vendor's row as sent, so the build needs every key path, its types, how often it is present, and the join's exactly-one count, measured now, not read from a 12-02 or
// 12-04 artifact (Rule 72). The sandbox reaches neither vendor and the key exists only as a GitHub Actions secret, so this runs on a runner. It prints measurements and decides nothing.
//
// WHAT IT WRITES, AND WHAT IT DOES NOT. Per file: status, bytes, the quota header, then per KEY PATH how many rows hold it, its types, and the numeric range; per file the bytes of the compact row
// without its identity fields, and the exactly-one / none / many counts of the join. It does NOT write the vendor's rows (the Terms, section 5, bar a standalone dataset), and no string VALUE reaches
// the artifact (only that a path held a string).
//
// THE KEY NEVER LEAVES THIS PROCESS. Same discipline as scripts/cfbd-source-probe.mjs, whose helpers (forms, redact, redactDeep, readKey, leakedIn, buildArtifact) are copied here because that
// file runs its measurement on import: redacted the moment it is parsed, the finished text scanned for every spelling BEFORE it is written, both proved by --self-test and by
// scripts/mutate-ratings-fields-probe.mjs.
//
//   node scripts/ratings-fields-probe.mjs --self-test
//   CBBD_API_KEY=... node scripts/ratings-fields-probe.mjs [cfbdSeason] [cbbdSeason]   (defaults: the season of today's ET day for each vendor)
import { writeFileSync } from 'node:fs'

export const CFBD = 'https://api.collegefootballdata.com'
export const CBBD = 'https://api.collegebasketballdata.com'

export const forms = (key) => {
  if (!key) return []
  const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])
  if (key.length >= 16) { f.add(key.slice(0, 8)); f.add(key.slice(-8)) }
  return [...f].filter((x) => x.length > 0).sort((a, b) => b.length - a.length)
}
export const redact = (text, key) => forms(key).reduce((t, f) => t.split(f).join('[KEY]'), String(text))
export const redactDeep = (v, key) => (typeof v === 'string' ? redact(v, key)
  : Array.isArray(v) ? v.map((x) => redactDeep(x, key))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [redact(k, key), redactDeep(x, key)]))
  : v)
export const readKey = (raw) => (typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined)
export const leakedIn = (text, key) => forms(key).some((f) => String(text).includes(f))
export const buildArtifact = (out, key) => {
  const text = redact(JSON.stringify(redactDeep(out, key), null, 2), key)
  return { text, leaked: leakedIn(text, key) }
}

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
const keyOf = (v) => (v === undefined || v === null ? null : String(v).trim())

// The season each vendor names a YYYY-MM-DD day by, as the relay derives it (src/cbbd.js cbbdSeasonOf: the ENDING year, July starts the next; src/cfbd.js cfbdSeasonOf: the STARTING year,
// January to June belong to the season that began the year before).
export const seasonsOf = (day) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day))
  if (m === null) return null
  const month = Number(m[2]), y = Number(m[1])
  if (month < 1 || month > 12) return null
  return { cfbd: month >= 7 ? y : y - 1, cbbd: month >= 7 ? y + 1 : y }
}
export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

// The plan, named ONCE so the loop and its coverage line cannot disagree (Rule 91).
export const plan = (cfbdSeason, cbbdSeason) => [
  { vendor: 'cbbd', name: 'adjusted', path: `/ratings/adjusted?season=${cbbdSeason}`, census: true },
  { vendor: 'cbbd', name: 'teams', path: `/teams?season=${cbbdSeason}`, census: false },
  { vendor: 'cfbd', name: 'elo', path: `/ratings/elo?year=${cfbdSeason}`, census: true },
  { vendor: 'cfbd', name: 'srs', path: `/ratings/srs?year=${cfbdSeason}`, census: true },
  { vendor: 'cfbd', name: 'sp', path: `/ratings/sp?year=${cfbdSeason}`, census: true },
  { vendor: 'cfbd', name: 'fpi', path: `/ratings/fpi?year=${cfbdSeason}`, census: true },
  { vendor: 'cfbd', name: 'core', path: `/ratings/core?year=${cfbdSeason}`, census: true },
  { vendor: 'cfbd', name: 'wepa', path: `/wepa/team/season?year=${cfbdSeason}`, census: true },
  { vendor: 'cfbd', name: 'teamsFbs', path: `/teams/fbs?year=${cfbdSeason}`, census: false },
]
export const coverage = (calls, p) => {
  const c = Array.isArray(calls) ? calls : []
  return `reads made: ${c.length} of ${p.length} planned (answered 200: ${c.filter((x) => x && x.status === 200).length}; CBBD ${c.filter((x) => x && x.vendor === 'cbbd').length} of ${p.filter((x) => x.vendor === 'cbbd').length}, CFBD ${c.filter((x) => x && x.vendor === 'cfbd').length} of ${p.filter((x) => x.vendor === 'cfbd').length})`
}

// ── THE CENSUS ─────────────────────────────────────────────────────────────────────────────────
export const MAX_DEPTH = 8
const isRow = (r) => r !== null && typeof r === 'object' && !Array.isArray(r)
/** Pure. Every KEY PATH of an array of rows: `a.b` for an object child, `a[]` for an array's elements. Per path: how many ROWS hold it (`rows`), how many times it occurs, its types, numeric min and max, and for an
 *  array its shortest and longest length. A path deeper than MAX_DEPTH is not descended into and is listed in `truncated`. Never a value: a string is a type and nothing more. */
export const censusOf = (rows) => {
  const paths = new Map()
  const truncated = new Set()
  let maxDepth = 0, maxLeaves = 0, rowCount = 0
  const rec = (p) => { let r = paths.get(p); if (!r) { r = { rows: 0, occurrences: 0, types: {}, min: null, max: null, lenMin: null, lenMax: null }; paths.set(p, r) } return r }
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isRow(row)) continue
    rowCount++
    const seen = new Set()
    let leaves = 0
    const walk = (v, p, depth) => {
      maxDepth = Math.max(maxDepth, depth)
      const r = rec(p), t = typeOf(v)
      seen.add(p)
      r.occurrences++
      r.types[t] = (r.types[t] || 0) + 1
      if (typeof v === 'number' && Number.isFinite(v)) { r.min = r.min === null ? v : Math.min(r.min, v); r.max = r.max === null ? v : Math.max(r.max, v) }
      if (t === 'object') {
        if (depth >= MAX_DEPTH) { truncated.add(p); return }
        for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`, depth + 1)
      } else if (t === 'array') {
        r.lenMin = r.lenMin === null ? v.length : Math.min(r.lenMin, v.length)
        r.lenMax = r.lenMax === null ? v.length : Math.max(r.lenMax, v.length)
        if (depth >= MAX_DEPTH) { truncated.add(p); return }
        for (const x of v) walk(x, `${p}[]`, depth + 1)
      } else leaves++
    }
    for (const [k, x] of Object.entries(row)) walk(x, k, 1)
    for (const p of seen) paths.get(p).rows++
    maxLeaves = Math.max(maxLeaves, leaves)
  }
  return { rows: rowCount, maxDepth, maxLeaves, truncated: [...truncated].sort(), paths: Object.fromEntries([...paths.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) }
}
/** Pure. The compact JSON bytes of each row without its identity fields (what a board would carry per team): { n, min, max, mean }. */
export const rowBytes = (rows, identity) => {
  const sizes = []
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isRow(row)) continue
    const rest = Object.fromEntries(Object.entries(row).filter(([k]) => !identity.includes(k)))
    sizes.push(JSON.stringify(rest).length)
  }
  return { n: sizes.length, min: sizes.length ? Math.min(...sizes) : null, max: sizes.length ? Math.max(...sizes) : null, mean: sizes.length ? Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length) : null }
}
/** Pure. For each team row, how many rating rows carry its key: exactly one, none, more than one (never resolved). `teamKey(teamRow)` and `rowKey(ratingRow)` pick the keys; up to 5 team labels per bucket. */
export const exactlyOne = (teams, rows, teamKey, rowKey, label) => {
  const count = new Map()
  for (const r of Array.isArray(rows) ? rows : []) { const k = isRow(r) ? keyOf(rowKey(r)) : null; count.set(k, (count.get(k) || 0) + 1) }
  let one = 0, none = 0, many = 0
  const noneNames = [], manyNames = []
  let n = 0
  for (const t of Array.isArray(teams) ? teams : []) {
    if (!isRow(t)) continue
    n++
    const k = keyOf(teamKey(t))
    const c = k ? (count.get(k) || 0) : 0
    if (c === 1) one++
    else if (c === 0) { none++; noneNames.push(label(t)) }
    else { many++; manyNames.push(label(t)) }
  }
  return { teams: n, exactlyOne: one, none, many, noneNames: noneNames.slice(0, 5), manyNames: manyNames.slice(0, 5) }
}
/** Pure. Teams whose rating row (found exactly once by key) names the same `conference` as the team row, and the ones that name another: { compared, equal, different, differing: up to 5 'team: A vs B' }. */
export const conferenceAgreement = (teams, rows, teamKey, rowKey, label) => {
  const byKey = new Map()
  for (const r of Array.isArray(rows) ? rows : []) { const k = isRow(r) ? keyOf(rowKey(r)) : null; byKey.set(k, byKey.has(k) ? null : r) }
  let compared = 0, equal = 0, different = 0
  const differing = []
  for (const t of Array.isArray(teams) ? teams : []) {
    if (!isRow(t)) continue
    const k = keyOf(teamKey(t))
    const r = k ? byKey.get(k) : null
    if (!r) continue
    compared++
    if (t.conference === r.conference) equal++
    else { different++; differing.push(`${label(t)}: ${String(t.conference)} vs ${String(r.conference)}`) }
  }
  return { compared, equal, different, differing: differing.slice(0, 5) }
}

// ── self-test ──────────────────────────────────────────────────────────────────────
if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const okf = (fn, label) => { let v; try { v = fn() } catch (e) { v = false; label += ` (it threw: ${e && e.message})` } ok(v, label) }
  const KEY = 'FAKE-KEY-0123456789'
  okf(() => redact(`Bearer ${KEY} and ${KEY}`, KEY) === 'Bearer [KEY] and [KEY]', 'redact replaces every occurrence')
  okf(() => redact('abc', '') === 'abc' && redact('abc', undefined) === 'abc', 'redact with no key is the identity')
  const LONG = 'sk-live_AbCdEfGhIjKlMnOpQrStUv'
  for (const [what, key] of [['a quote', 'FA"KE-abc123'], ['a backslash', 'FA\\KE-abc123'], ['a plus and a slash', 'F+K/abc=XYZ'], ['a long one', LONG]]) {
    okf(() => !redact(`{"echoedKey":${JSON.stringify(key)}}`, key).includes(JSON.stringify(key).slice(1, -1)) && !redact(`key=${encodeURIComponent(key)}`, key).includes(encodeURIComponent(key)) && !redact(`Bearer ${key}`, key).includes(key), `redact removes a key with ${what} in every spelling`)
  }
  ok(!redact(`a prefix cut mid-key: ${LONG.slice(0, 11)}`, LONG).includes(LONG.slice(0, 8)), 'a body cut at a length limit leaves no 8-character prefix of a long key')
  ok(!redact(`...${LONG.slice(-9)}`, LONG).includes(LONG.slice(-8)), 'nor the tail of it')
  okf(() => forms('abcdefghij').join() === 'abcdefghij' && forms(undefined).length === 0 && forms('').length === 0, 'a key under 16 characters has no pieces, and no key has no forms')
  okf(() => readKey('  abc \n') === 'abc' && readKey(undefined) === undefined && readKey('') === undefined && readKey('  \n ') === undefined && readKey(7) === undefined, 'the secret is trimmed once; an absent, empty or blank one is undefined')
  okf(() => { const k = 'Kq"7\\zT/pL+9x=Rm2WvB4nYd8sHc6JfGa1'; const body = { a: JSON.stringify(k).slice(1, -1), [k]: [encodeURIComponent(k), { n: 3, ok: true, z: null }] }; const t = JSON.stringify(redactDeep(body, k)); return !forms(k).some((f) => t.includes(f)) && t.includes('"n":3') && t.includes('"ok":true') && t.includes('"z":null') }, 'redactDeep removes the key from values and from object keys, and keeps numbers, booleans and nulls')
  okf(() => redactDeep([1, 'x', { y: [2] }], KEY).length === 3 && redactDeep([1, 'x', { y: [2] }], KEY)[2].y[0] === 2, 'redactDeep descends into arrays')
  { const k = 'Kq"7\\zT/pL+9x=Rm2WvB4nYd8sHc6JfGa1'
    const hostile = { calls: [{ status: 401, errorText: `bad key ${k}`, shape: { keys: [k, encodeURIComponent(k)] }, echo: JSON.stringify(k) }] }
    const a = buildArtifact(hostile, k)
    okf(() => a.leaked === false && !forms(k).some((f) => a.text.includes(f)), 'an artifact built from a hostile body carries no spelling of the key')
    okf(() => buildArtifact({ a: 1 }, undefined).leaked === false, 'no key, nothing to leak')
    okf(() => { const r = buildArtifact({ a: 'xxx[KEY]yyy' }, 'x[KEY]y'); return r.leaked === true && r.text.includes('x[KEY]y') }, 'a key the redaction re-creates is reported as leaked: the scan runs on the finished text')
    okf(() => leakedIn(`x${k}y`, k) && leakedIn(JSON.stringify(k).slice(1, -1), k) && leakedIn(encodeURIComponent(k), k) && leakedIn(k.slice(0, 8), k) && leakedIn(k.slice(-8), k), 'the scan finds the key in each spelling, and a prefix or a tail of it')
    okf(() => !leakedIn('nothing of the key here', k) && !leakedIn(k, undefined) && !leakedIn(k, ''), 'the scan finds nothing in clean text, and nothing when there is no key') }
  // seasons
  okf(() => { const s = seasonsOf('2026-12-12'); return s.cfbd === 2026 && s.cbbd === 2027 }, 'December 2026 is CFBD season 2026 and CBBD season 2027')
  okf(() => { const s = seasonsOf('2027-01-10'); return s.cfbd === 2026 && s.cbbd === 2027 }, 'January 2027 is still CFBD season 2026 and CBBD season 2027')
  okf(() => { const s = seasonsOf('2026-07-01'); return s.cfbd === 2026 && s.cbbd === 2027 }, 'July starts the next season for both')
  okf(() => { const s = seasonsOf('2026-06-30'); return s.cfbd === 2025 && s.cbbd === 2026 }, 'June 30 is the season before')
  okf(() => seasonsOf('nope') === null && seasonsOf('2026-13-01') === null, 'a non-day and a month 13 have no season')
  // plan and coverage
  const P = plan(2026, 2027)
  okf(() => P.length === 9 && P[0].path === '/ratings/adjusted?season=2027' && P[2].path === '/ratings/elo?year=2026' && P[8].path === '/teams/fbs?year=2026', 'the plan names nine reads: the CBBD pair, six CFBD files, the FBS team table')
  okf(() => P.filter((x) => x.census).map((x) => x.name).join() === 'adjusted,elo,srs,sp,fpi,core,wepa' && P.filter((x) => x.vendor === 'cbbd').length === 2 && P.filter((x) => x.vendor === 'cfbd').length === 7, 'seven files get a census, the two team tables do not; two reads are CBBD and seven CFBD')
  okf(() => plan(2025, 2026).every((x) => x.path.includes('2025') || x.path.includes('2026')) && plan(2025, 2026)[0].path.endsWith('season=2026') && plan(2025, 2026)[2].path.endsWith('year=2025'), 'each vendor takes its own season')
  okf(() => coverage(P.map((x) => ({ vendor: x.vendor, status: 200 })), P) === 'reads made: 9 of 9 planned (answered 200: 9; CBBD 2 of 2, CFBD 7 of 7)', 'a whole run reads 9 of 9 and says how many per vendor')
  okf(() => coverage([{ vendor: 'cbbd', status: 200 }, { vendor: 'cfbd', status: 401 }], P) === 'reads made: 2 of 9 planned (answered 200: 1; CBBD 1 of 2, CFBD 1 of 7)', 'a read that did not answer 200 is made but not answered')
  okf(() => coverage([], P.slice(0, 3)).startsWith('reads made: 0 of 3 planned') && coverage([], P.slice(0, 3)).includes('CBBD 0 of 2, CFBD 0 of 1'), 'the denominator is the plan given, split by vendor, not a constant')
  okf(() => coverage([], [{ vendor: 'cbbd' }, { vendor: 'cbbd' }, { vendor: 'cbbd' }, { vendor: 'cfbd' }]).includes('CBBD 0 of 3, CFBD 0 of 1'), 'each vendor\'s denominator is counted from the plan, whatever its size')
  okf(() => coverage(undefined, P).startsWith('reads made: 0 of 9') && coverage([null], P).includes('answered 200: 0'), 'no calls, and a null call, count as none answered')
  // census
  const ROWS = [
    { year: 2026, team: 'A', rating: 10.5, ranking: 3, offense: { rating: 1, ranking: 2 }, defense: { havoc: { total: 0.1 }, rating: 2 }, tags: [1, 2, 3], note: null },
    { year: 2026, team: 'B', rating: -4, ranking: null, offense: { rating: 3 }, defense: { rating: 7 }, tags: [], note: 'ZZ-SECRET-STRING-VALUE' },
    { year: 2026, team: 'C', rating: 0.5, ranking: 90, offense: { rating: 5, extra: 1 }, tags: [4] },
  ]
  let C
  try { C = censusOf(ROWS) } catch (e) { C = { rows: -1, maxDepth: -1, maxLeaves: -1, truncated: [], paths: {} }; ok(false, `the census threw on well-formed rows: ${e && e.message}`) }
  okf(() => C.rows === 3 && C.paths['rating'].rows === 3 && C.paths['rating'].min === -4 && C.paths['rating'].max === 10.5, 'row count, and per path the rows holding it and the numeric range')
  okf(() => C.paths['ranking'].types.number === 2 && C.paths['ranking'].types.null === 1 && C.paths['ranking'].min === 3 && C.paths['ranking'].max === 90, 'types are counted per path, nulls excluded from the range')
  okf(() => C.paths['offense.rating'].rows === 3 && C.paths['offense.extra'].rows === 1 && C.paths['defense.havoc.total'].rows === 1 && C.paths['defense.havoc'].types.object === 1, 'child paths are listed at every depth, each with the rows that hold it')
  okf(() => C.paths['note'].rows === 2 && C.paths['note'].types.null === 1 && C.paths['note'].types.string === 1, 'a path some rows lack is counted over the rows that have it')
  okf(() => C.paths['tags'].lenMin === 0 && C.paths['tags'].lenMax === 3 && C.paths['tags[]'].occurrences === 4 && C.paths['tags[]'].rows === 2, 'an array reports its shortest and longest length, and its elements count by occurrence and by row')
  okf(() => C.maxDepth === 3 && C.truncated.length === 0, 'the deepest path is three levels (defense.havoc.total) and nothing was cut')
  okf(() => !JSON.stringify(C).includes('ZZ-SECRET'), 'a string value never reaches the census')
  okf(() => C.maxLeaves === 12 && censusOf([{ a: 1, b: { c: 2 } }, { a: 1 }]).maxLeaves === 2, 'the most leaves one row holds is counted (containers are not leaves)')
  okf(() => { const deep = (d) => (d === 0 ? 1 : { x: deep(d - 1) }); const r = censusOf([{ r: deep(12) }]); return r.truncated.length === 1 && r.maxDepth <= MAX_DEPTH + 1 && !('r.x.x.x.x.x.x.x.x.x.x.x.x' in r.paths) }, 'a row nested beyond the depth limit is cut and the cut path is named')
  okf(() => { const deepA = (d) => (d === 0 ? 1 : [deepA(d - 1)]); const r = censusOf([{ r: deepA(12) }]); return r.truncated.length === 1 && r.maxDepth <= MAX_DEPTH + 1 }, 'an array nested beyond the depth limit is cut and the cut path is named')
  okf(() => censusOf([null, 3, 'x', [1], { team: 'T' }]).rows === 1 && Object.keys(censusOf([null, 3, 'x', [1], { team: 'T' }]).paths).join() === 'team', 'a string, a number, an array and a null are not rows')
  okf(() => censusOf(undefined).rows === 0 && censusOf({}).rows === 0 && Object.keys(censusOf([]).paths).length === 0, 'a body that is not an array has no rows')
  okf(() => Object.keys(censusOf([{ b: 1, a: 2, c: { z: 1, y: 2 } }]).paths).join() === 'a,b,c,c.y,c.z', 'paths are listed in sorted order, so two runs over the same fields print the same lines')
  okf(() => Object.keys(censusOf([{ a: 1, 'a.b': 2 }]).paths).length === 2, 'two keys are two paths, even when one contains a dot')
  // bytes
  okf(() => { const b = rowBytes([{ year: 1, team: 'A', rating: 1 }, { year: 1, team: 'B', rating: 12345 }], ['year', 'team']); return b.n === 2 && b.min === JSON.stringify({ rating: 1 }).length && b.max === JSON.stringify({ rating: 12345 }).length && b.mean === Math.round((b.min + b.max) / 2) }, 'row bytes are the compact JSON without the identity fields')
  okf(() => rowBytes([], ['a']).n === 0 && rowBytes([], ['a']).min === null && rowBytes([null, 5], ['a']).n === 0, 'no rows, no bytes, and a non-row is not counted')
  // exactly one
  const TEAMS = [{ id: 1, school: 'A', conference: 'X' }, { id: 2, school: 'B', conference: 'X' }, { id: 3, school: 'C', conference: 'Y' }, { id: 4, school: 'D', conference: 'Y' }, { id: 5, school: 'E' }]
  const RATED = [{ team: 'A', conference: 'X' }, { team: 'B', conference: 'Z' }, { team: 'B', conference: 'X' }, { team: 'C', conference: 'Y' }, { team: 'Q' }]
  const E = exactlyOne(TEAMS, RATED, (t) => t.school, (r) => r.team, (t) => t.school)
  okf(() => E.teams === 5 && E.exactlyOne === 2 && E.none === 2 && E.many === 1 && E.noneNames.join() === 'D,E' && E.manyNames.join() === 'B', 'a team with one row is matched, with none is none, with two is many and never matched')
  okf(() => exactlyOne([{ id: ' 1 ' }], [{ k: 1 }], (t) => t.id, (r) => r.k, (t) => t.id).exactlyOne === 1, 'keys are trimmed and compared as text, so a number matches its string')
  okf(() => exactlyOne([{ id: null }, {}], [{ k: null }, { k: '' }], (t) => t.id, (r) => r.k, () => 'x').none === 2, 'an empty, null or absent key matches nothing, not even another empty key')
  okf(() => exactlyOne(Array.from({ length: 20 }, (_, i) => ({ id: i })), [], (t) => t.id, (r) => r.k, (t) => String(t.id)).noneNames.length === 5, 'at most five names are listed per bucket')
  okf(() => exactlyOne(TEAMS, undefined, (t) => t.school, (r) => r.team, (t) => t.school).none === 5 && exactlyOne(undefined, RATED, (t) => t.school, (r) => r.team, (t) => t.school).teams === 0, 'a body that is not an array is no rows and no teams')
  // conference agreement
  const A = conferenceAgreement(TEAMS, RATED, (t) => t.school, (r) => r.team, (t) => t.school)
  okf(() => A.compared === 2 && A.equal === 2 && A.different === 0, 'only a team found exactly once is compared (B has two rows, D and E none), and equal names agree')
  okf(() => { const a = conferenceAgreement([{ school: 'A', conference: 'X' }], [{ team: 'A', conference: 'Z' }], (t) => t.school, (r) => r.team, (t) => t.school); return a.compared === 1 && a.equal === 0 && a.different === 1 && a.differing[0] === 'A: X vs Z' }, 'a different conference is counted and named, both spellings shown')
  okf(() => conferenceAgreement([{ school: 'A' }], [{ team: 'A' }], (t) => t.school, (r) => r.team, (t) => t.school).equal === 1, 'two teams that both name no conference agree (undefined equals undefined) and are still compared')
  okf(() => conferenceAgreement(Array.from({ length: 20 }, (_, i) => ({ school: 's' + i, conference: 'X' })), Array.from({ length: 20 }, (_, i) => ({ team: 's' + i, conference: 'Y' })), (t) => t.school, (r) => r.team, (t) => t.school).differing.length === 5, 'at most five differing teams are listed')
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}

// ── the measurement ────────────────────────────────────────────────────────────────────
const KEY_RAW = process.env.CBBD_API_KEY
const KEY = readKey(KEY_RAW)
const seasons = seasonsOf(etDay(new Date()))
const arg = (i) => process.argv.slice(2).filter((a) => /^\d{4}$/.test(a))[i]
const cfbdSeason = Number(arg(0) || seasons.cfbd), cbbdSeason = Number(arg(1) || seasons.cbbd)
const P = plan(cfbdSeason, cbbdSeason)
const out = { probedAt: new Date().toISOString(), cfbdSeason, cbbdSeason, keyPresent: !!KEY, keyHasSurroundingWhitespace: KEY ? KEY_RAW !== KEY : null, calls: [], files: {}, joins: {} }
const line = (s = '') => console.log(redact(s, KEY))

async function read(p) {
  const base = p.vendor === 'cfbd' ? CFBD : CBBD
  const t0 = Date.now()
  try {
    const r = await fetch(base + p.path, { headers: { Authorization: `Bearer ${KEY}`, Accept: 'application/json' }, signal: AbortSignal.timeout(45000) })
    const text = await r.text()
    const headers = {}
    r.headers.forEach((v, k) => { if (/^(x-calllimit|ratelimit|retry-after|content-type)/i.test(k)) headers[k] = redact(v, KEY) })
    let json = null; try { json = redactDeep(JSON.parse(text), KEY) } catch { /* not json */ }
    return { vendor: p.vendor, name: p.name, path: p.path, status: r.status, ms: Date.now() - t0, bytes: text.length, headers, isArray: Array.isArray(json), errorText: r.ok ? null : redact(text, KEY).slice(0, 300), json }
  } catch (e) { return { vendor: p.vendor, name: p.name, path: p.path, status: null, ms: Date.now() - t0, bytes: 0, headers: {}, isArray: false, errorText: null, error: redact(e.message, KEY), json: null } }
}

line(`ratings fields probe (key present: ${KEY ? 'yes' : 'NO'}; CFBD season ${cfbdSeason}, CBBD season ${cbbdSeason})`)
const rowsOf = {}   // the vendor's rows, in memory only
if (!KEY) {
  line('NOT OBSERVABLE: CBBD_API_KEY is empty in this run, so the secret is missing or misnamed. Nothing is concluded.')
} else {
  for (const p of P) {
    const c = await read(p)
    rowsOf[p.name] = Array.isArray(c.json) ? c.json : []
    out.calls.push({ vendor: c.vendor, name: c.name, path: c.path, status: c.status, ms: c.ms, bytes: c.bytes, headers: c.headers, rows: rowsOf[p.name].length, errorText: c.errorText, error: c.error })
    line(`  ${c.path} -> ${c.status}  ${c.bytes} bytes  rows ${c.isArray ? rowsOf[p.name].length : '-'}  X-CallLimit-Remaining=${c.headers['x-calllimit-remaining'] ?? 'ABSENT'}  ${c.errorText || c.error || ''}`)
  }
  const IDENTITY = { adjusted: ['season', 'teamId', 'team'], elo: ['year', 'team'], srs: ['year', 'team'], sp: ['year', 'team'], fpi: ['year', 'team'], core: ['year', 'team'], wepa: ['year', 'team', 'teamId'] }
  for (const p of P.filter((x) => x.census)) {
    const rows = rowsOf[p.name]
    const census = censusOf(rows)
    out.files[p.name] = { path: p.path, census, rowBytesWithoutIdentity: rowBytes(rows, IDENTITY[p.name]), identityRemoved: IDENTITY[p.name] }
    line(`\n== ${p.name} (${p.path}): ${census.rows} rows, deepest path ${census.maxDepth} levels, most leaves in a row ${census.maxLeaves}, row bytes without ${IDENTITY[p.name].join('/')}: ${JSON.stringify(out.files[p.name].rowBytesWithoutIdentity)}${census.truncated.length ? `  CUT at depth ${MAX_DEPTH}: ${census.truncated.join(', ')}` : ''}`)
    for (const [path, r] of Object.entries(census.paths)) {
      const range = r.min !== null ? `  ${r.min}..${r.max}` : ''
      const len = r.lenMin !== null ? `  length ${r.lenMin}..${r.lenMax}` : ''
      line(`   ${path.padEnd(44)} rows ${String(r.rows).padStart(4)}/${census.rows}  ${JSON.stringify(r.types)}${range}${len}`)
    }
  }
  // THE JOINS, as the relay does them (src/cbbd.js cbbdBoardMap: /teams `id` = /ratings/adjusted `teamId`; src/cfbd.js: /teams/fbs `school` = a rating row's `team`; WEPA also carries `teamId`).
  const lab = (t) => String(t.school ?? t.displayName ?? t.id)
  out.joins.cbbdAdjustedById = exactlyOne(rowsOf.teams, rowsOf.adjusted, (t) => t.id, (r) => r.teamId, lab)
  out.joins.cbbdConference = conferenceAgreement(rowsOf.teams, rowsOf.adjusted, (t) => t.id, (r) => r.teamId, lab)
  for (const f of ['elo', 'srs', 'sp', 'fpi', 'core', 'wepa']) {
    out.joins[`cfbd_${f}_bySchool`] = exactlyOne(rowsOf.teamsFbs, rowsOf[f], (t) => t.school, (r) => r.team, lab)
    out.joins[`cfbd_${f}_conference`] = conferenceAgreement(rowsOf.teamsFbs, rowsOf[f], (t) => t.school, (r) => r.team, lab)
  }
  out.joins.cfbd_wepa_byTeamId = exactlyOne(rowsOf.teamsFbs, rowsOf.wepa, (t) => t.id, (r) => r.teamId, lab)
  line('\nJOINS (teams with exactly one / no / more than one rating row):')
  for (const [k, j] of Object.entries(out.joins)) {
    if ('exactlyOne' in j) line(`  ${k.padEnd(26)} teams ${j.teams}  exactly one ${j.exactlyOne}  none ${j.none}${j.noneNames.length ? ' (' + j.noneNames.join(', ') + ')' : ''}  many ${j.many}${j.manyNames.length ? ' (' + j.manyNames.join(', ') + ')' : ''}`)
    else line(`  ${k.padEnd(26)} compared ${j.compared}  same conference ${j.equal}  different ${j.different}${j.differing.length ? ' (' + j.differing.join('; ') + ')' : ''}`)
  }
}

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const file = `outbox/ratings-fields-probe-${stamp}.json`
const { text, leaked } = buildArtifact(out, KEY)
if (leaked) { console.error('FATAL: the key is in the artifact; it was NOT written'); process.exit(2) }
writeFileSync(file, text)
line(`\nwrote ${file} (${text.length} bytes)`)
line(`COVERAGE: key present: ${!!KEY}; ${coverage(out.calls, P)}; census of ${Object.keys(out.files).length} of ${P.filter((x) => x.census).length} files. NOT measured: any season but CFBD ${cfbdSeason} and CBBD ${cbbdSeason}, the cost of a non-2xx answer, a second key, the vendor's rows on another day (a field a vendor adds later).`)
if (!KEY) process.exit(1)
if (out.calls.length === 0 || out.calls.every((c) => c.status === null)) { line('NOT OBSERVABLE: no read reached a vendor.'); process.exit(1) }
if (out.calls.some((c) => c.status !== 200)) { line('INCOMPLETE: a read did not answer 200; its census is empty and no conclusion is drawn from it.'); process.exit(1) }
