#!/usr/bin/env node
// What does CollegeFootballData (CFBD) answer to the relay's existing key, and in what shape? PROBE BEFORE BUILD (Rules 68, 87.1, 100).
//
// WHY THIS EXISTS. Item 4 of docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md: the owner decided on 2026-12-03 ("Option A, B and C for item 4", "#3 yes all three") to forward a CFB team rating
// from CFBD's own models (Elo, SRS, CORE, WEPA: option A), SP+ (B) and FPI (C). outbox/cfbd-terms-read-20261203.md lists what gates the build: "the field shapes of /ratings/elo, /ratings/srs,
// /ratings/core and WEPA were not read" and "whether the relay's existing CBBD_API_KEY authorises a CFBD operation has not been tried (one call spends quota from the shared pool)". The sandbox
// reaches neither CFBD nor CBBD and the key exists only as a GitHub Actions secret, so this runs on a runner. It prints measurements and decides nothing.
//
// WHAT IT WRITES, AND WHAT IT DOES NOT. Per endpoint: status, bytes, the response headers that carry quota, and the SHAPE of the body (row count, each field's types, null count, numeric
// min and max, one level of child keys, three team-name spellings). It does NOT write the vendor's rows: a committed per-team table would be a copy of the data (the Terms, section 5, bar a
// standalone dataset), and the shapes are all a consumer is written against.
//
// THE KEY NEVER LEAVES THIS PROCESS. It is sent as a Bearer header and nowhere else. Everything printed or written passes through redact()/redactDeep() the moment it is parsed, the text is
// scanned for every spelling of the key BEFORE it is written (a file the scan refuses is never on disk), and --self-test proves both on a hostile body.
//
//   node scripts/cfbd-source-probe.mjs --self-test
//   CBBD_API_KEY=... node scripts/cfbd-source-probe.mjs [season]
import { writeFileSync } from 'node:fs'

export const CFBD = 'https://api.collegefootballdata.com'

// Every spelling of the key that could reach an output: as is, JSON-escaped, URL-encoded, and the first and last 8 characters of a long one (a body cut at a length limit can end mid-key).
// Longest first, so the whole key goes before its pieces. (The same functions as scripts/cbb-source-probe.mjs, which cannot be imported: it runs its measurement on import.)
export const forms = (key) => {
  if (!key) return []
  const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])
  if (key.length >= 16) { f.add(key.slice(0, 8)); f.add(key.slice(-8)) }
  return [...f].filter((x) => x.length > 0).sort((a, b) => b.length - a.length)
}
export const redact = (text, key) => forms(key).reduce((t, f) => t.split(f).join('[KEY]'), String(text))
// Vendor JSON is redacted value by value, and key by key, the moment it is parsed: redacting SERIALIZED text misses a spelling JSON.stringify escapes a second time.
export const redactDeep = (v, key) => (typeof v === 'string' ? redact(v, key)
  : Array.isArray(v) ? v.map((x) => redactDeep(x, key))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [redact(k, key), redactDeep(x, key)]))
  : v)
// The secret as it is SENT and searched for: trimmed once. undefined when there is none (an absent secret is not an empty one: Rule 99).
export const readKey = (raw) => (typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined)

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)

/** Pure. The SHAPE of a body: for an array of rows, the row count and per field its types, nulls, numeric min and max and (one level) child keys; the first three `team` strings. Never the rows. */
export const shapeOf = (json) => {
  if (!Array.isArray(json)) {
    const isObj = json !== null && typeof json === 'object'
    return { kind: isObj ? 'object' : 'not-json', keys: isObj ? Object.keys(json) : [] }
  }
  const fields = {}
  for (const row of json) {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) continue
    for (const [k, v] of Object.entries(row)) {
      const f = (fields[k] ??= { types: {}, nulls: 0, min: null, max: null, childKeys: [] })
      const t = typeOf(v)
      f.types[t] = (f.types[t] || 0) + 1
      if (v === null) f.nulls++
      if (typeof v === 'number' && Number.isFinite(v)) { f.min = f.min === null ? v : Math.min(f.min, v); f.max = f.max === null ? v : Math.max(f.max, v) }
      if (t === 'object') for (const c of Object.keys(v)) if (!f.childKeys.includes(c)) f.childKeys.push(c)
    }
  }
  const teams = json.map((r) => (r && typeof r === 'object' ? r.team : undefined))
  return { kind: 'array', rows: json.length, fields, distinctTeams: new Set(teams).size, teamNameSample: teams.slice(0, 3).map((t) => (typeof t === 'string' ? t : null)) }
}

// The plan, named ONCE so the loop and its coverage line cannot disagree (the defect scripts/cbb-source-probe.mjs had on 2026-12-02: a numerator and a denominator counted differently).
export const cfbdPlan = (season) => [`/ratings/elo?year=${season}`, `/ratings/srs?year=${season}`, `/ratings/sp?year=${season}`, `/ratings/fpi?year=${season}`, `/ratings/core?year=${season}`, `/wepa/team/season?year=${season}`, `/teams/fbs?year=${season}`]
export const cfbdCoverage = (calls, plan) => {
  const c = Array.isArray(calls) ? calls : []
  return `CFBD reads made: ${c.length} of ${plan.length} planned (answered 200: ${c.filter((x) => x && x.status === 200).length})`
}

// ── THE JOIN TO ESPN (added 2026-12-04, for the CFB board of docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 4) ─────────────────────────────────────────────────────────────────
// The six rating endpoints above carry a team NAME (`team`) and no id, except WEPA (`teamId`). The relay's CFB board names its teams by ESPN, so a board value needs a key. The premise to
// refute, in one run before anything is built on it (Rule 100): that /teams/fbs `id` is ESPN's team id, and that each rating row's `team` equals exactly one /teams/fbs `school`.
// A copy of the vendor's words (a third party's documentation, a team table read once) is not the source: the source is ESPN's own board for the same days.
const keyOf = (v) => (v === undefined || v === null ? null : String(v).trim())
export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
/** Pure. The last `n` Saturdays on or before `now`'s ET day, newest first, as YYYY-MM-DD (college football's slate is on Saturdays). */
export const lastSaturdays = (now, n) => {
  const [y, m, d] = etDay(now).split('-').map(Number)
  const t = Date.UTC(y, m - 1, d)
  const back = (new Date(t).getUTCDay() + 1) % 7
  return Array.from({ length: n }, (_, i) => new Date(t - (back + 7 * i) * 86400000).toISOString().slice(0, 10))
}
/** Pure. Every side of every event on ESPN's board: its ESPN team id (a string, or null) and name. An event with no competitors contributes nothing. */
export const sidesOf = (events) => {
  const out = []
  for (const ev of Array.isArray(events) ? events : []) {
    const comps = ev && ev.competitions && ev.competitions[0] && Array.isArray(ev.competitions[0].competitors) ? ev.competitions[0].competitors : []
    for (const c of comps) {
      const t = c && c.team ? c.team : {}
      out.push({ eventId: String(ev.id), id: t.id === undefined || t.id === null ? null : String(t.id), displayName: t.displayName })
    }
  }
  return out
}
/** Pure. One entry per distinct team (by ESPN id; a side with no id is its own team), so a team on three boards is counted once. */
export const distinctSides = (sides) => {
  const seen = new Map()
  for (const s of sides) { const k = s.id === null ? `noid:${s.displayName}:${s.eventId}` : `id:${s.id}`; if (!seen.has(k)) seen.set(k, s) }
  return [...seen.values()]
}
/** Pure. How many sides find exactly one row by one key, how many find more than one (a key that cannot be trusted), and how many find none (with up to 12 of their ESPN names). */
export const joinByKey = (sides, rows, sideKey, rowKey) => {
  const index = new Map()
  for (const r of rows) { const k = keyOf(rowKey(r)); if (k !== null && k !== '') index.set(k, (index.get(k) || 0) + 1) }
  let matched = 0, ambiguous = 0, none = 0
  const noneNames = []
  for (const s of sides) {
    const k = keyOf(sideKey(s))
    const n = k === null || k === '' ? 0 : (index.get(k) || 0)
    if (n === 1) matched++
    else if (n > 1) ambiguous++
    else { none++; noneNames.push(s.displayName) }
  }
  return { sides: sides.length, matched, ambiguous, none, noneNames: [...new Set(noneNames)].slice(0, 12) }
}
/** Pure. Each rating row's `team` against the /teams/fbs `school`s: rows matching exactly one, more than one, none (up to 5 of their names), team names a rating file repeats, and teams that have a row. */
export const nameJoin = (ratingRows, teamRows) => {
  const schools = new Map()
  for (const t of teamRows) { const k = keyOf(t && t.school); if (k) schools.set(k, (schools.get(k) || 0) + 1) }
  const seen = new Map()
  let matchedOnce = 0, ambiguous = 0, none = 0
  const noneNames = []
  for (const r of ratingRows) {
    const k = keyOf(r && r.team)
    if (k) seen.set(k, (seen.get(k) || 0) + 1)
    const n = k ? (schools.get(k) || 0) : 0
    if (n === 1) matchedOnce++
    else if (n > 1) ambiguous++
    else { none++; noneNames.push(k) }
  }
  return { rows: ratingRows.length, matchedOnce, ambiguous, none, noneNames: noneNames.slice(0, 5), duplicateTeamNames: [...seen.values()].filter((c) => c > 1).length, teams: teamRows.length, teamsWithARow: teamRows.filter((t) => seen.has(keyOf(t && t.school))).length }
}
/** Pure. The end of the join: for each side whose ESPN id finds exactly one /teams/fbs row, does its school find exactly ONE row in each named rating set? `all` = in every set, `none` = in no set. */
export const reach = (sides, teamRows, sets) => {
  const byId = new Map()
  for (const t of teamRows) { const k = keyOf(t && t.id); if (k) byId.set(k, byId.has(k) ? null : t) }
  const names = Object.keys(sets)
  const counts = Object.fromEntries(names.map((n) => { const m = new Map(); for (const r of sets[n]) { const k = keyOf(r && r.team); if (k) m.set(k, (m.get(k) || 0) + 1) } return [n, m] }))
  const per = Object.fromEntries(names.map((n) => [n, 0]))
  let withTeam = 0, all = 0, none = 0
  for (const s of sides) {
    const k = keyOf(s.id)
    const t = k === null ? null : (byId.get(k) || null)
    if (t === null) continue
    withTeam++
    const school = keyOf(t.school)
    const has = names.map((n) => school !== null && counts[n].get(school) === 1)
    names.forEach((n, i) => { if (has[i]) per[n]++ })
    if (has.every(Boolean)) all++
    if (!has.some(Boolean)) none++
  }
  return { sides: sides.length, withTeam, all, none, per }
}
/** Pure. WHAT KIND of value a field holds, as a word: the board's guards test exactly these (a whole number, a fractional one, null, absent, a string), and a guard that rejects the vendor's real type reads as "no value" on every team. */
export const kindOf = (v) => {
  if (v === undefined) return 'absent'
  if (v === null) return 'null'
  if (typeof v === 'number') return Number.isFinite(v) ? (Number.isInteger(v) ? 'integer' : 'number') : 'non-finite'
  if (typeof v === 'string') return v.trim() === '' ? 'empty-string' : 'string'
  return typeof v
}
/** Pure. The kinds (never the values) a field holds over every row, as { kind: count }. */
export const kindsOf = (rows, pick) => {
  const out = {}
  for (const r of rows) { let v; try { v = pick(r) } catch { v = undefined }; const k = kindOf(v); out[k] = (out[k] || 0) + 1 }
  return out
}

/** Pure. Does any spelling of the key survive in `text`? The scan that runs on the finished text, separate from the redaction that should have made it unnecessary. */
export const leakedIn = (text, key) => forms(key).some((f) => String(text).includes(f))

/** Pure. The artifact text, redacted value by value, and whether any spelling of the key survived in it (then it is NOT written). */
export const buildArtifact = (out, key) => {
  const text = redact(JSON.stringify(redactDeep(out, key), null, 2), key)
  return { text, leaked: leakedIn(text, key) }
}

// ── self-test ──────────────────────────────────────────────────────────────────────
if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const okf = (fn, label) => { let v; try { v = fn() } catch (e) { v = false; label += ` (it threw: ${e && e.message})` } ok(v, label) }   // a broken source must fail an assertion, not end the run
  const KEY = 'FAKE-KEY-0123456789'
  okf(() => redact(`Bearer ${KEY} and ${KEY}`, KEY) === 'Bearer [KEY] and [KEY]', 'redact replaces every occurrence')
  okf(() => redact('abc', '') === 'abc' && redact('abc', undefined) === 'abc', 'redact with no key is the identity, not a split on every character')
  const LONG = 'sk-live_AbCdEfGhIjKlMnOpQrStUv'
  for (const [what, key] of [['a quote', 'FA"KE-abc123'], ['a backslash', 'FA\\KE-abc123'], ['a plus and a slash', 'F+K/abc=XYZ'], ['a long one', LONG]]) {
    okf(() => !redact(`{"echoedKey":${JSON.stringify(key)}}`, key).includes(JSON.stringify(key).slice(1, -1)) && !redact(`key=${encodeURIComponent(key)}`, key).includes(encodeURIComponent(key)) && !redact(`Bearer ${key}`, key).includes(key), `redact removes a key with ${what} in every spelling`)
  }
  ok(!redact(`a prefix cut mid-key: ${LONG.slice(0, 11)}`, LONG).includes(LONG.slice(0, 8)), 'a body cut at a length limit leaves no 8-character prefix of a long key')
  ok(!redact(`...${LONG.slice(-9)}`, LONG).includes(LONG.slice(-8)), 'nor the tail of it')
  okf(() => forms('abcdefghij').join() === 'abcdefghij' && forms(undefined).length === 0 && forms('').length === 0, 'a key under 16 characters has no pieces (they would redact ordinary words), and no key has no forms')
  okf(() => readKey('  abc \n') === 'abc' && readKey(undefined) === undefined && readKey('') === undefined && readKey('  \n ') === undefined && readKey(7) === undefined, 'the secret is trimmed once; an absent, empty or blank one is undefined')
  okf(() => { const k = 'Kq"7\\zT/pL+9x=Rm2WvB4nYd8sHc6JfGa1'; const body = { a: JSON.stringify(k).slice(1, -1), [k]: [encodeURIComponent(k), { n: 3, ok: true, z: null }] }; const t = JSON.stringify(redactDeep(body, k)); return !forms(k).some((f) => t.includes(f)) && t.includes('"n":3') && t.includes('"ok":true') && t.includes('"z":null') }, 'redactDeep removes the key from values and from object keys at any depth and leaves numbers, booleans and null alone')
  okf(() => redactDeep([1, 'x', { y: [2] }], KEY).length === 3 && redactDeep([1, 'x', { y: [2] }], KEY)[2].y[0] === 2, 'redactDeep descends into arrays')
  // buildArtifact on a hostile vendor body: the key echoed in a value, in a key, JSON-escaped and URL-encoded, nested
  { const k = 'Kq"7\\zT/pL+9x=Rm2WvB4nYd8sHc6JfGa1'
    const hostile = { calls: [{ status: 401, errorText: `bad key ${k}`, shape: { kind: 'object', keys: [k, encodeURIComponent(k)] }, echo: JSON.stringify(k) }] }
    const a = buildArtifact(hostile, k)
    okf(() => a.leaked === false && !forms(k).some((f) => a.text.includes(f)), 'an artifact built from a hostile body carries no spelling of the key')
    okf(() => buildArtifact({ a: 1 }, undefined).leaked === false, 'no key, nothing to leak')
  // A key that holds the redaction marker is re-created by redacting a value that wraps it twice over (the value is redacted, then the whole text): the one way the finished text can still carry the key, so the one way to see the scan is wired in.
  okf(() => { const r = buildArtifact({ a: 'xxx[KEY]yyy' }, 'x[KEY]y'); return r.leaked === true && r.text.includes('x[KEY]y') }, 'a key the redaction re-creates is reported as leaked: the scan runs on the finished text')
  { const k = 'Kq"7\\zT/pL+9x=Rm2WvB4nYd8sHc6JfGa1'
    okf(() => leakedIn(`x${k}y`, k) && leakedIn(JSON.stringify(k).slice(1, -1), k) && leakedIn(encodeURIComponent(k), k) && leakedIn(k.slice(0, 8), k) && leakedIn(k.slice(-8), k), 'the scan finds the key in each spelling, and a prefix or a tail of it')
    okf(() => !leakedIn('nothing of the key here', k) && !leakedIn(k, undefined) && !leakedIn(k, ''), 'the scan finds nothing in clean text, and nothing when there is no key') }
    okf(() => buildArtifact({ a: KEY }, KEY).text.includes('[KEY]') && !buildArtifact({ a: KEY }, KEY).text.includes(KEY), 'the key is replaced by a marker, not dropped silently') }
  // shapeOf
  const rows = [
    { year: 2026, team: 'A', conference: 'X', rating: 10.5, ranking: 3, offense: { rating: 1, ranking: 2 }, defense: { havoc: { total: 0.1 }, rating: 2 } },
    { year: 2026, team: 'B', conference: null, rating: -4, ranking: 90, offense: { rating: 3 } },
    { year: 2026, team: 'A', conference: 'Y', rating: 0.5, ranking: null, offense: { rating: 5, extra: 1 } },
  ]
  const s = shapeOf(rows)
  okf(() => s.kind === 'array' && s.rows === 3 && s.distinctTeams === 2, 'row count and DISTINCT teams (a team listed twice is counted once)')
  okf(() => s.fields.rating.min === -4 && s.fields.rating.max === 10.5 && s.fields.ranking.min === 3 && s.fields.ranking.max === 90, 'numeric min and max per field, nulls excluded from both')
  okf(() => s.fields.conference.nulls === 1 && s.fields.conference.types.string === 2 && s.fields.conference.types.null === 1 && s.fields.ranking.nulls === 1, 'nulls and types are counted per field')
  okf(() => s.fields.offense.childKeys.join() === 'rating,ranking,extra' && s.fields.defense.childKeys.join() === 'havoc,rating', 'one level of child keys, each listed once, in first-seen order')
  okf(() => s.teamNameSample.join() === 'A,B,A' && s.fields.team.min === null, 'three team spellings, and a string field has no numeric range')
  okf(() => shapeOf([{ team: 'A' }, { team: 'B' }, { team: 'C' }, { team: 'D' }, { team: 'E' }]).teamNameSample.join() === 'A,B,C', 'only the first three spellings are sampled, however many rows there are')
  okf(() => JSON.stringify(shapeOf([{ team: { x: 1 } }, { team: 7 }, {}]).teamNameSample) === '[null,null,null]', 'a team that is not a string, or is absent, is sampled as null and never as the value it held')
  okf(() => JSON.stringify(shapeOf([{ team: 'ZZ-UNIQUE-ROW-VALUE', note: 'ZZ-OTHER-VALUE' }]).fields).includes('ZZ-') === false, 'a string value never reaches the shape (only its type)')
  okf(() => shapeOf({ a: 1, b: 2 }).kind === 'object' && shapeOf({ a: 1, b: 2 }).keys.join() === 'a,b' && shapeOf('x').kind === 'not-json' && shapeOf(null).kind === 'not-json', 'a non-array body is described by its keys, or as not-json')
  okf(() => Object.keys(shapeOf([null, 3, 'x', [1], { team: 'T' }]).fields).join() === 'team', 'a string, a number, an array and a null are rows read for NO field (a string row would otherwise contribute its character indexes)')
  okf(() => shapeOf([null, 3, 'x', [1], { team: 'T' }]).rows === 5 && shapeOf([null, 3, 'x', [1], { team: 'T' }]).fields.team.types.string === 1, 'a row that is not an object is counted as a row and read for nothing')
  okf(() => shapeOf([]).rows === 0 && shapeOf([]).distinctTeams === 0 && shapeOf([]).teamNameSample.length === 0, 'an empty array is zero rows, zero teams and no sample')
  // coverage
  const plan = cfbdPlan(2026)
  okf(() => plan.length === 7 && plan.every((p) => p.endsWith('year=2026')) && plan[0] === '/ratings/elo?year=2026' && plan[6] === '/teams/fbs?year=2026', 'the plan names seven reads for the season given, the team table last')
  okf(() => cfbdPlan(2025).every((p) => p.endsWith('year=2025')) && cfbdPlan(2025).join().includes('/ratings/sp?year=2025') && cfbdPlan(2025).join().includes('/wepa/team/season?year=2025') && cfbdPlan(2025).join().includes('/teams/fbs?year=2025'), 'the season is a parameter of every read, not a constant')
  okf(() => cfbdCoverage(plan.map((p) => ({ path: p, status: 200 })), plan) === 'CFBD reads made: 7 of 7 planned (answered 200: 7)', 'a whole run reads 7 of 7')
  okf(() => cfbdCoverage([{ status: 200 }, { status: 401 }], plan) === 'CFBD reads made: 2 of 7 planned (answered 200: 1)', 'a read that did not answer 200 is made but not answered')
  okf(() => cfbdCoverage(undefined, plan).startsWith('CFBD reads made: 0 of 7') && cfbdCoverage([null], plan).includes('answered 200: 0'), 'no calls, and a null call, count as none answered')
  // the join to ESPN
  okf(() => lastSaturdays(new Date('2026-12-04T15:00:00Z'), 3).join() === '2026-11-28,2026-11-21,2026-11-14', 'from a Friday, the last three Saturdays are the three before it, newest first')
  okf(() => lastSaturdays(new Date('2026-11-28T18:00:00Z'), 2).join() === '2026-11-28,2026-11-21', 'on a Saturday, that Saturday is the first')
  okf(() => lastSaturdays(new Date('2026-11-29T18:00:00Z'), 1).join() === '2026-11-28', 'on a Sunday, it is the day before')
  okf(() => lastSaturdays(new Date('2026-12-05T02:00:00Z'), 1).join() === '2026-11-28', 'Saturday 02:00 UTC is still Friday night in New York: the ET day decides, not the UTC one')
  okf(() => lastSaturdays(new Date('2026-12-04T15:00:00Z'), 0).length === 0, 'zero Saturdays is none')
  const ev = (id, a, b) => ({ id, competitions: [{ competitors: [{ team: a }, { team: b }] }] })
  okf(() => { const s2 = sidesOf([ev(5, { id: 87, displayName: 'Notre Dame Fighting Irish' }, { id: '61', displayName: 'Georgia Bulldogs' }), { id: 6 }, { id: 7, competitions: [] }, ev(8, null, { displayName: 'No Id' })]); return s2.length === 4 && s2[0].id === '87' && s2[0].eventId === '5' && s2[1].id === '61' && s2[2].id === null && s2[3].id === null && s2[3].displayName === 'No Id' }, 'a side carries its ESPN id as a string (a number is turned into one), the event id, and null when ESPN gave no team or no id; an event with no competitors adds nothing')
  okf(() => sidesOf(undefined).length === 0 && sidesOf('x').length === 0 && sidesOf([null]).length === 0, 'a board that is not an array has no sides')
  okf(() => { const d = distinctSides([{ id: '1', eventId: 'a' }, { id: '1', eventId: 'b' }, { id: null, displayName: 'X', eventId: 'a' }, { id: null, displayName: 'X', eventId: 'b' }]); return d.length === 3 }, 'a team on two boards is one team; two sides with no id are two (they cannot be told apart)')
  const SIDES = [{ id: '1', displayName: 'One' }, { id: '2', displayName: 'Two' }, { id: '3', displayName: 'Three' }, { id: '9', displayName: 'Nine' }, { id: null, displayName: 'NoId' }]
  okf(() => { const j = joinByKey(SIDES, [{ id: 1 }, { id: 2 }, { id: 2 }, { id: 3 }], (s) => s.id, (r) => r.id); return j.sides === 5 && j.matched === 2 && j.ambiguous === 1 && j.none === 2 && j.noneNames.join() === 'Nine,NoId' }, 'a side that finds one row is matched, two rows is ambiguous (never matched), no row or no id is none and named; a numeric row id matches the string side id')
  okf(() => joinByKey([{ id: '7', displayName: 'Dup' }, { id: '8', displayName: 'Dup' }], [], (s) => s.id, (r) => r.id).noneNames.join() === 'Dup', 'a name two unmatched sides share is listed once')
  okf(() => joinByKey([{ id: ' 3 ', displayName: 'T' }], [{ id: '3' }], (s) => s.id, (r) => r.id).matched === 1, 'a key is trimmed on both sides')
  okf(() => joinByKey([{ id: '3', displayName: 'T' }], [{ id: '' }, { id: null }, {}], (s) => s.id, (r) => r.id).none === 1, 'rows with an empty, null or absent key match nothing')
  okf(() => joinByKey(Array.from({ length: 20 }, (_, i) => ({ id: String(100 + i), displayName: 'N' + i })), [], (s) => s.id, (r) => r.id).noneNames.length === 12, 'at most twelve unmatched names are listed')
  okf(() => { const j = nameJoin([{ team: 'A' }, { team: 'B' }, { team: 'B' }, { team: 'Z' }, { team: 'D' }], [{ school: 'A' }, { school: 'B' }, { school: 'D' }, { school: 'D' }, { school: 'C' }]); return j.rows === 5 && j.matchedOnce === 3 && j.ambiguous === 1 && j.none === 1 && j.noneNames.join() === 'Z' && j.duplicateTeamNames === 1 && j.teams === 5 && j.teamsWithARow === 4 }, 'a rating row matching one school counts once (a team listed twice counts for each row), two schools is ambiguous, none is named; a repeated team name and a team with no row are counted')
  okf(() => { const j = nameJoin([{ team: 'a' }, {}, { team: null }], [{ school: 'A' }]); return j.matchedOnce === 0 && j.none === 3 && j.teamsWithARow === 0 }, 'names are compared exactly: a different case, an absent name and a null name match nothing')
  okf(() => nameJoin(Array.from({ length: 9 }, (_, i) => ({ team: 'X' + i })), []).noneNames.length === 5, 'at most five unmatched rating names are listed')
  const TEAMS = [{ id: 1, school: 'A' }, { id: 2, school: 'B' }, { id: 3, school: 'C' }, { id: 4, school: 'Q' }]
  okf(() => { const r = reach([{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '9' }, { id: null }], TEAMS, { elo: [{ team: 'A' }, { team: 'B' }, { team: 'C' }], sp: [{ team: 'A' }, { team: 'B' }], fpi: [{ team: 'A' }, { team: 'B' }, { team: 'B' }] }); return r.sides === 6 && r.withTeam === 4 && r.all === 1 && r.none === 1 && r.per.elo === 3 && r.per.sp === 2 && r.per.fpi === 1 }, 'reach counts the sides whose id finds a team, those whose school is in EVERY set exactly once, in NONE, and per set (a school listed twice in a set is not reached by it)')
  okf(() => reach([{ id: '1' }], [{ id: 1, school: 'A' }, { id: 1, school: 'B' }], { elo: [{ team: 'A' }] }).withTeam === 0, 'an id that two team rows hold finds no team')
  okf(() => reach([{ id: '1' }], [{ id: 1 }], { elo: [{ team: 'A' }] }).none === 1 && reach([{ id: '1' }], [{ id: 1 }], { elo: [{ team: 'A' }] }).withTeam === 1, 'a team row with no school is found but reaches no set')
  okf(() => kindOf(1) === 'integer' && kindOf(1.5) === 'number' && kindOf(NaN) === 'non-finite' && kindOf(Infinity) === 'non-finite' && kindOf(null) === 'null' && kindOf(undefined) === 'absent' && kindOf('') === 'empty-string' && kindOf('  ') === 'empty-string' && kindOf('7') === 'string' && kindOf({}) === 'object', 'a value is told apart as integer, number, non-finite, null, absent, empty-string, string or its typeof')
  okf(() => { const k = kindsOf([{ a: 1 }, { a: 1.5 }, { a: null }, {}, { a: '7' }, { a: 2 }], (r) => r.a); return k.integer === 2 && k.number === 1 && k.null === 1 && k.absent === 1 && k.string === 1 && Object.keys(k).length === 5 }, 'kinds are counted over every row')
  okf(() => kindsOf([null, { a: { b: 1 } }], (r) => r.a.b).absent === 1 && kindsOf([null, { a: { b: 1 } }], (r) => r.a.b).integer === 1, 'a pick that throws on a row reads as absent for it and does not stop the count')
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}

// ── the measurement ────────────────────────────────────────────────────────────────────
const KEY_RAW = process.env.CBBD_API_KEY
const KEY = readKey(KEY_RAW)
const season = Number(process.argv.slice(2).find((a) => /^\d{4}$/.test(a)) || 2026)
const out = { probedAt: new Date().toISOString(), season, cfbd: {} }
const line = (s = '') => console.log(redact(s, KEY))

async function cfbd(path) {
  const t0 = Date.now()
  try {
    const r = await fetch(CFBD + path, { headers: { Authorization: `Bearer ${KEY}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) })
    const text = await r.text()
    const headers = {}
    r.headers.forEach((v, k) => { if (/^(x-|ratelimit|retry-after|content-type|cache-control|age|cf-cache)/i.test(k)) headers[k] = redact(v, KEY) })
    let json = null; try { json = redactDeep(JSON.parse(text), KEY) } catch { /* not json */ }
    return { path, status: r.status, ms: Date.now() - t0, bytes: text.length, headers, shape: shapeOf(json), errorText: r.ok ? null : redact(text, KEY).slice(0, 300), json }
  } catch (e) { return { path, status: null, ms: Date.now() - t0, bytes: 0, headers: {}, shape: shapeOf(null), errorText: null, json: null, error: redact(e.message, KEY) } }
}

line(`CFBD (key present: ${KEY ? 'yes' : 'NO'}; season ${season})`)
out.cfbd.keyPresent = !!KEY
out.cfbd.keyHasSurroundingWhitespace = KEY ? KEY_RAW !== KEY : null
out.cfbd.calls = []
const plan = cfbdPlan(season)
const rowsByPath = {}   // the vendor's rows, in memory only: the artifact carries counts and kinds, never rows (Terms section 5)
if (!KEY) {
  line('NOT OBSERVABLE: CBBD_API_KEY is empty in this run, so the secret is missing or misnamed. Nothing about CFBD is concluded.')
} else {
  // /info is free on CBBD ("consumes no calls"); whether CFBD has it, and what it says, is itself a finding, so it is read and recorded, not assumed.
  const info0 = await cfbd('/info')
  out.cfbd.info = { status: info0.status, body: info0.json, errorText: info0.errorText, headers: info0.headers }
  line(`  /info -> ${info0.status}  ${info0.json ? JSON.stringify(info0.json) : info0.errorText || info0.error}`)
  let before = info0.json?.remainingCalls ?? null
  try {
    for (const p of plan) {
      const c = await cfbd(p)
      const after = await cfbd('/info')
      const remAfter = after.json?.remainingCalls ?? null
      const rec = { path: p, status: c.status, ms: c.ms, bytes: c.bytes, headers: c.headers, shape: c.shape, errorText: c.errorText, error: c.error, callsConsumed: before != null && remAfter != null ? before - remAfter : null }
      out.cfbd.calls.push(rec)
      rowsByPath[p] = Array.isArray(c.json) ? c.json : []
      line(`  ${p} -> ${c.status}  ${c.bytes} bytes  X-CallLimit-Remaining=${c.headers['x-calllimit-remaining'] ?? 'ABSENT'}  consumed=${rec.callsConsumed}  rows=${c.shape.rows ?? '-'}  ${c.errorText || c.error || ''}`)
      before = remAfter
    }
  } catch (e) { out.cfbd.error = redact(String(e && e.message), KEY); line(`  the loop stopped on an error AFTER spending calls (kept in the artifact): ${out.cfbd.error}`) }
}

// ESPN's own college football board for the Saturdays asked (DATES, comma separated YYYY-MM-DD; default the last three), in the FORM the relay reads (src/index.js, handleV2Games: scoreboard?dates=YYYYMMDD,
// no query: V2_LEAGUES.cfb has no espnQuery) and, for the event counts only, the FBS form (groups=80). No key goes to ESPN.
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard'
const DATES = (process.env.DATES === undefined ? [] : process.env.DATES.split(',')).map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))
const dates = DATES.length ? DATES : lastSaturdays(new Date(), 3)
async function espn(url) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); return r.ok ? await r.json() : { error: 'HTTP ' + r.status } } catch (e) { return { error: String(e && e.message).slice(0, 80) } }
}
out.espn = { dates: [], note: 'the relay-form board; fbsEvents is the same day with groups=80' }
let allSides = []
if (KEY) {
  for (const d of dates) {
    const ymd = d.replace(/-/g, '')
    const [relayForm, fbsForm] = [await espn(`${ESPN}?dates=${ymd}`), await espn(`${ESPN}?dates=${ymd}&groups=80`)]
    const sides = sidesOf(relayForm.events)
    allSides = allSides.concat(sides)
    out.espn.dates.push({ date: d, relayFormEvents: Array.isArray(relayForm.events) ? relayForm.events.length : null, fbsEvents: Array.isArray(fbsForm.events) ? fbsForm.events.length : null, sides: sides.length, error: relayForm.error || fbsForm.error || null })
    line(`  ESPN ${d}: relay-form board ${Array.isArray(relayForm.events) ? relayForm.events.length : 'NOT READ (' + relayForm.error + ')'} events, FBS board ${Array.isArray(fbsForm.events) ? fbsForm.events.length : 'NOT READ (' + fbsForm.error + ')'} events, ${sides.length} sides`)
  }
  const distinct = distinctSides(allSides)
  const R = (n) => rowsByPath[`/${n}?year=${season}`] || []
  const teamRows = R('teams/fbs'), wepa = R('wepa/team/season')
  out.join = {
    distinctTeamsOnBoards: distinct.length,
    teamsFbsId: joinByKey(distinct, teamRows, (s) => s.id, (t) => t.id),
    wepaTeamId: joinByKey(distinct, wepa, (s) => s.id, (t) => t.teamId),
    teamNameField: { school: teamRows.filter((t) => t && typeof t.school === 'string' && t.school.trim() !== '').length, rows: teamRows.length },
    ratings: Object.fromEntries(['ratings/elo', 'ratings/srs', 'ratings/sp', 'ratings/fpi', 'ratings/core', 'wepa/team/season'].map((n) => [n, nameJoin(R(n), teamRows)])),
    reach: reach(distinct, teamRows, { elo: R('ratings/elo'), sp: R('ratings/sp'), fpi: R('ratings/fpi') }),
    kinds: { elo: kindsOf(R('ratings/elo'), (r) => r.elo), spRating: kindsOf(R('ratings/sp'), (r) => r.rating), spRanking: kindsOf(R('ratings/sp'), (r) => r.ranking), fpi: kindsOf(R('ratings/fpi'), (r) => r.fpi), teamId: kindsOf(teamRows, (r) => r.id), school: kindsOf(teamRows, (r) => r.school) },
  }
  line('')
  line(`JOIN (${distinct.length} distinct teams over ${dates.length} Saturdays; ${teamRows.length} /teams/fbs rows)`)
  for (const [name, j] of [['ESPN id = /teams/fbs id', out.join.teamsFbsId], ['ESPN id = WEPA teamId', out.join.wepaTeamId]]) line(`  ${name.padEnd(26)} matched ${j.matched}  ambiguous ${j.ambiguous}  none ${j.none}  ${j.noneNames.length ? 'none: ' + j.noneNames.join(', ') : ''}`)
  line(`  /teams/fbs rows with a school name: ${out.join.teamNameField.school} of ${out.join.teamNameField.rows}`)
  for (const [name, j] of Object.entries(out.join.ratings)) line(`  ${name.padEnd(18)} rows ${j.rows}  one school ${j.matchedOnce}  ambiguous ${j.ambiguous}  none ${j.none}  repeated names ${j.duplicateTeamNames}  teams with a row ${j.teamsWithARow}/${j.teams}${j.noneNames.length ? '  e.g. ' + j.noneNames.join(', ') : ''}`)
  const rc = out.join.reach
  line(`  END TO END: ${rc.withTeam} of ${rc.sides} board teams reach a /teams/fbs row; in all of elo, sp, fpi: ${rc.all}; in none: ${rc.none}; per set: ${JSON.stringify(rc.per)}`)
  line(`  KINDS: ${JSON.stringify(out.join.kinds)}`)
}

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const file = `outbox/cfbd-source-probe-${stamp}.json`
const { text, leaked } = buildArtifact(out, KEY)
// The scan comes BEFORE the write: a file the scan refuses is never on disk, so nothing later (the workflow's commit step is `always()`) can publish it.
if (leaked) { console.error('FATAL: the key is in the artifact; it was NOT written'); process.exit(2) }
writeFileSync(file, text)
line(`\nwrote ${file} (${text.length} bytes)`)
// What this run measured, in the same breath as its verdict (Rule 91).
line(`COVERAGE: key present: ${!!KEY}; ${cfbdCoverage(out.cfbd.calls, plan)}; /info status ${out.cfbd.info ? out.cfbd.info.status : 'not read'}. ESPN join: ${out.espn.dates.length} Saturday boards (${out.espn.dates.map((d) => d.date).join(', ')}), ${out.join ? out.join.distinctTeamsOnBoards : 0} distinct teams. NOT measured: any season but ${season}, a Saturday other than those, the cost of a non-2xx answer, a second key.`)
if (!KEY) process.exit(1)
if (out.cfbd.calls.length === 0 || out.cfbd.calls.every((c) => c.status === null)) { line('NOT OBSERVABLE: no CFBD read reached the vendor.'); process.exit(1) }
