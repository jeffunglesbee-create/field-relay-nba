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
export const cfbdPlan = (season) => [`/ratings/elo?year=${season}`, `/ratings/srs?year=${season}`, `/ratings/sp?year=${season}`, `/ratings/fpi?year=${season}`, `/ratings/core?year=${season}`, `/wepa/team/season?year=${season}`]
export const cfbdCoverage = (calls, plan) => {
  const c = Array.isArray(calls) ? calls : []
  return `CFBD reads made: ${c.length} of ${plan.length} planned (answered 200: ${c.filter((x) => x && x.status === 200).length})`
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
  okf(() => plan.length === 6 && plan.every((p) => p.endsWith('year=2026')) && plan[0] === '/ratings/elo?year=2026', 'the plan names six reads for the season given')
  okf(() => cfbdPlan(2025).every((p) => p.endsWith('year=2025')) && cfbdPlan(2025).join().includes('/ratings/sp?year=2025') && cfbdPlan(2025).join().includes('/wepa/team/season?year=2025'), 'the season is a parameter of every read, not a constant')
  okf(() => cfbdCoverage(plan.map((p) => ({ path: p, status: 200 })), plan) === 'CFBD reads made: 6 of 6 planned (answered 200: 6)', 'a whole run reads 6 of 6')
  okf(() => cfbdCoverage([{ status: 200 }, { status: 401 }], plan) === 'CFBD reads made: 2 of 6 planned (answered 200: 1)', 'a read that did not answer 200 is made but not answered')
  okf(() => cfbdCoverage(undefined, plan).startsWith('CFBD reads made: 0 of 6') && cfbdCoverage([null], plan).includes('answered 200: 0'), 'no calls, and a null call, count as none answered')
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
      line(`  ${p} -> ${c.status}  ${c.bytes} bytes  X-CallLimit-Remaining=${c.headers['x-calllimit-remaining'] ?? 'ABSENT'}  consumed=${rec.callsConsumed}  rows=${c.shape.rows ?? '-'}  ${c.errorText || c.error || ''}`)
      before = remAfter
    }
  } catch (e) { out.cfbd.error = redact(String(e && e.message), KEY); line(`  the loop stopped on an error AFTER spending calls (kept in the artifact): ${out.cfbd.error}`) }
}

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const file = `outbox/cfbd-source-probe-${stamp}.json`
const { text, leaked } = buildArtifact(out, KEY)
// The scan comes BEFORE the write: a file the scan refuses is never on disk, so nothing later (the workflow's commit step is `always()`) can publish it.
if (leaked) { console.error('FATAL: the key is in the artifact; it was NOT written'); process.exit(2) }
writeFileSync(file, text)
line(`\nwrote ${file} (${text.length} bytes)`)
// What this run measured, in the same breath as its verdict (Rule 91).
line(`COVERAGE: key present: ${!!KEY}; ${cfbdCoverage(out.cfbd.calls, plan)}; /info status ${out.cfbd.info ? out.cfbd.info.status : 'not read'}. NOT measured: any season but ${season}, the join to ESPN team names, a second key, the cost of a non-2xx answer.`)
if (!KEY) process.exit(1)
if (out.cfbd.calls.length === 0 || out.cfbd.calls.every((c) => c.status === null)) { line('NOT OBSERVABLE: no CFBD read reached the vendor.'); process.exit(1) }
