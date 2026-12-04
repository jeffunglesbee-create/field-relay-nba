#!/usr/bin/env node
// What does the NHL vendor answer for the two leaders paths the page asks for? PROBE BEFORE BUILD (Rules 68, 87.1, 100).
//
// WHY THIS EXISTS. jubilant-bassoon's fetchNHLPlayoffLeaders asks THIS relay for /nhl/v1/skater-stats-leaders/20252026/3 and
// /nhl/v1/goalie-stats-leaders/20252026/3 on the page's first load, and the relay's /nhl route refuses both: 403 with
// `X-RELAY-Error: nhl-path-not-whitelisted` (0 of 7,890 relay commits ever named either path; measured on the deployed page,
// jubilant-bassoon docs/CC-CMD-2026-12-04-layer3-adjacent-client-defects.md, Section 7). The fix is two moves, the client deriving the
// season and the relay allowing the paths, and each rests on what the VENDOR answers. The cloud sandbox cannot read the vendor
// (api-web.nhle.com is refused at CONNECT there), so this runs on a runner (nhl-leaders-probe.yml) and PRINTS MEASUREMENTS. It decides
// nothing about what the page should do. It decides one thing only: whether its own two controls fired.
//
// THE PREMISES, each with the one reading that answers it (Rule 100):
//   P1  the vendor serves the two paths at all                          -> S-REG and G-PAGE: status, state
//   P2  the page's own query (categories, limit=10) returns the fields   -> per-category rows and READABLE rows, where readable is exactly
//       the page's builder reads                                            what buildNHLPlayoffLeadersByTeam needs: lastName.default, a numeric value, teamAbbrev
//   P3  20252026 game type 3 (what the page asks today) has rows         -> S-PAGE, G-PAGE
//   P4  20262027 game type 3 (the season a derived value gives today,    -> S-NEXT, G-NEXT: rows, empty arrays or an error. This is the one the
//       no playoffs yet) answers rows, empty arrays or an error             client's gate-or-not decision turns on
//   P5  `current` answers, and as what                                   -> S-CUR, G-CUR
//   P6  the vendor looks at the season at all                            -> S-REG (rows) against S-NONE (a season that does not exist): the two
//                                                                           requests differ in the season and nothing else
//   P7  the relay answers the way the vendor does                        -> run again with --base <relay>/nhl (after the allow-list change)
//
// THE TWO CONTROLS. S-REG is a finished regular season (20252026, game type 2): it must read as rows, or this instrument cannot read a known-good
// answer. S-NONE is a season that does not exist (20992100, game type 2): it must NOT read as rows, or the vendor ignores the season and every
// season-specific row above says nothing. A control that answered the wrong thing exits 2. A control that got no answer is not observable: exit 1.
//
// EXIT CODES. 0: all eight answered and both controls fired. 1: NOT OBSERVABLE (fewer than eight answered, or a control got no answer).
// 2: a control answered and did not fire (the instrument is not valid for this base). 64: bad arguments. Rule 91: the coverage is in the same
// line as the verdict, `COVERAGE: N of 8 requests answered`.
//
// THE HEADERS the relay sends to this vendor are sent here, copied from src/index.js (NHL_HEADERS). A copy drifts, so --self-test reads the relay's
// source and fails when the two differ. Nothing here is a secret: the vendor is keyless.
//
//   node scripts/nhl-leaders-probe.mjs --self-test
//   node scripts/nhl-leaders-probe.mjs [--base <url>] [--out <dir>]
//     --base  where the two paths are appended. Default: the vendor. The relay: https://field-relay-nba.jeffunglesbee.workers.dev/nhl
//     --out   where the artifact goes. Default: outbox

import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

export const VENDOR = 'https://api-web.nhle.com'

export const NHL_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Referer': 'https://www.nhl.com/',
  'Origin': 'https://www.nhl.com',
  'Accept': 'application/json',
}
const KEEP_HEADER = /^(x-|ratelimit|retry-after|content-type|cache-control|age|cf-cache)/i

// The page's own query, categories and limit (jubilant-bassoon src/legacy/field.js, fetchNHLPlayoffLeaders), verified equal to these by a command, not by reading.
export const SKATER_CATEGORIES = ['points', 'goals', 'assists']
export const GOALIE_CATEGORIES = ['wins', 'goalsAgainstAverage', 'savePctg']
export const LIMIT = 10

// The eight requests. ONE list, so the loop, the coverage line and the verdict cannot disagree about what was planned.
export const PLAN = [
  { id: 'S-PAGE', role: 'page-today', kind: 'skater', season: '20252026', gameType: '3' },
  { id: 'G-PAGE', role: 'page-today', kind: 'goalie', season: '20252026', gameType: '3' },
  { id: 'S-NEXT', role: 'derived-season', kind: 'skater', season: '20262027', gameType: '3' },
  { id: 'G-NEXT', role: 'derived-season', kind: 'goalie', season: '20262027', gameType: '3' },
  { id: 'S-CUR', role: 'current', kind: 'skater', season: 'current', gameType: '' },
  { id: 'G-CUR', role: 'current', kind: 'goalie', season: 'current', gameType: '' },
  { id: 'S-REG', role: 'positive-control', kind: 'skater', season: '20252026', gameType: '2' },
  { id: 'S-NONE', role: 'negative-control', kind: 'skater', season: '20992100', gameType: '2' },
]
export const PLANNED = PLAN.length

export const categoriesOf = (kind) => (kind === 'skater' ? SKATER_CATEGORIES : GOALIE_CATEGORIES)
export const requestPath = (spec) => {
  const where = spec.season === 'current' ? 'current' : `${spec.season}/${spec.gameType}`
  return `/v1/${spec.kind}-stats-leaders/${where}?categories=${categoriesOf(spec.kind).join(',')}&limit=${LIMIT}`
}

// What the page's builder reads from one leaders row: a non-empty lastName.default, a numeric value, a non-empty teamAbbrev. firstName is optional there.
export function readableRow(p) {
  if (p === null || typeof p !== 'object') return false
  const last = p.lastName
  const lastOk = last !== null && typeof last === 'object' && typeof last.default === 'string' && last.default !== ''
  const valueOk = typeof p.value === 'number' && Number.isFinite(p.value)
  const teamOk = typeof p.teamAbbrev === 'string' && p.teamAbbrev !== ''
  return lastOk && valueOk && teamOk
}

const absent = (v) => (v === undefined ? 'ABSENT' : v)
export function sampleRow(p) {
  if (p === null || typeof p !== 'object') return null
  const nameOf = (n) => (n !== null && typeof n === 'object' ? absent(n.default) : 'ABSENT')
  return { keys: Object.keys(p), firstName: nameOf(p.firstName), lastName: nameOf(p.lastName), teamAbbrev: absent(p.teamAbbrev), value: absent(p.value), valueType: typeof p.value }
}

export function summarizeCategory(json, name) {
  const none = { present: false, isArray: false, rows: 0, readable: 0, first: null }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) return none
  if (!Object.prototype.hasOwnProperty.call(json, name)) return none
  const v = json[name]
  if (!Array.isArray(v)) return { present: true, isArray: false, rows: 0, readable: 0, first: null }
  return { present: true, isArray: true, rows: v.length, readable: v.filter(readableRow).length, first: sampleRow(v[0]) }
}

export function parseBody(text) {
  try { return { ok: true, json: JSON.parse(text) } } catch (e) { return { ok: false, json: null } }
}

export function describeTop(parsed) {
  if (!parsed.ok) return { kind: 'not-json' }
  if (Array.isArray(parsed.json)) return { kind: 'array', length: parsed.json.length }
  if (parsed.json !== null && typeof parsed.json === 'object') return { kind: 'object', keys: Object.keys(parsed.json) }
  return { kind: 'scalar' }
}

// One word per request. The page needs `rows`; every other word is a different reason it would not get them.
export function stateOf(status, parsed, cats) {
  if (status === null) return 'no-answer'
  if (!(status >= 200 && status < 300)) return `http-${status}`
  if (!parsed.ok) return 'not-json'
  const per = cats.map((c) => summarizeCategory(parsed.json, c))
  if (!per.some((c) => c.present)) return 'no-categories'
  const rows = per.reduce((n, c) => n + c.rows, 0)
  if (rows === 0) return 'empty'
  const readable = per.reduce((n, c) => n + c.readable, 0)
  return readable > 0 ? 'rows' : 'unreadable-rows'
}

// `raw` is what the network gave back: { status, text, headers, ms } or { status: null, error, ms }. Interpreting it is separate from getting it, so the self-test can hand it canned answers.
export function interpret(spec, raw) {
  const path = requestPath(spec)
  const base = { id: spec.id, role: spec.role, kind: spec.kind, path, ms: raw.ms }
  if (raw.status === null) return { ...base, status: null, state: 'no-answer', bytes: 0, headers: {}, error: raw.error, top: { kind: 'none' }, categories: {}, bodyExcerpt: null }
  const parsed = parseBody(raw.text)
  const cats = categoriesOf(spec.kind)
  const state = stateOf(raw.status, parsed, cats)
  const categories = {}
  if (parsed.ok) for (const c of cats) categories[c] = summarizeCategory(parsed.json, c)
  const excerpt = state === 'rows' || state === 'empty' || state === 'unreadable-rows' || state === 'no-categories' ? null : raw.text.slice(0, 200)
  return { ...base, status: raw.status, state, bytes: raw.text.length, headers: raw.headers, error: null, top: describeTop(parsed), categories, bodyExcerpt: excerpt }
}

const hist = (xs) => xs.reduce((m, x) => ({ ...m, [x]: (m[x] === undefined ? 0 : m[x]) + 1 }), {})

// The verdict: coverage, and whether each control fired. A control that answered the wrong thing outranks short coverage, because it says the instrument is not valid for this base.
export function judge(records) {
  const list = Array.isArray(records) ? records : []
  const answered = list.filter((r) => r !== null && r !== undefined && r.status !== null).length
  const find = (id) => list.find((r) => r !== null && r !== undefined && r.id === id)
  const control = (id, fires) => {
    const r = find(id)
    if (r === undefined || r.status === null) return 'not-observable'
    return fires(r.state) ? 'fired' : 'not-fired'
  }
  const positive = control('S-REG', (s) => s === 'rows')
  const negative = control('S-NONE', (s) => s !== 'rows' && s !== 'unreadable-rows')
  const refusal = (r) => (r.headers['x-relay-error'] === undefined ? '' : ` (x-relay-error: ${r.headers['x-relay-error']})`)
  const reasons = []
  if (positive === 'not-fired') { const r = find('S-REG'); reasons.push(`positive control S-REG, a finished regular season, answered ${r.state}${refusal(r)} and not rows: against the vendor this instrument cannot read a known-good answer; against the relay it is the relay refusing the path`) }
  if (negative === 'not-fired') { const r = find('S-NONE'); reasons.push(`negative control S-NONE, a season that does not exist, answered ${r.state}${refusal(r)}: the vendor does not look at the season, so no season-specific reading above says anything`) }
  const missing = PLAN.filter((p) => { const r = find(p.id); return r === undefined || r.status === null }).map((p) => p.id)
  let exit = 0
  if (positive === 'not-fired' || negative === 'not-fired') exit = 2
  else if (answered < PLANNED || positive === 'not-observable' || negative === 'not-observable') exit = 1
  return { planned: PLANNED, made: list.length, answered, positive, negative, missing, exit, reasons, states: hist(list.map((r) => r.state)) }
}

export function coverageLine(v, base) {
  return `COVERAGE: ${v.answered} of ${v.planned} requests answered; states ${JSON.stringify(v.states)}; positive control S-REG ${v.positive}; negative control S-NONE ${v.negative}; base ${base}`
}
export function verdictLine(v) {
  if (v.exit === 2) return `INSTRUMENT INVALID: ${v.reasons.join('; ')}`
  if (v.exit === 1) return `NOT OBSERVABLE: ${v.answered} of ${v.planned} requests answered (no answer: ${v.missing.join(', ')}; S-REG ${v.positive}, S-NONE ${v.negative}); the readings above are partial`
  return 'VERDICT: both controls fired. This probe decides nothing about what the page should do; the rows above are the measurement.'
}

export function formatRecord(r) {
  const lines = [`  ${r.id.padEnd(7)} ${r.role.padEnd(17)} ${String(r.status).padEnd(5)} ${r.state.padEnd(16)} ${String(r.bytes).padStart(7)} bytes  GET ${r.path}`]
  for (const [name, c] of Object.entries(r.categories)) lines.push(`            ${name}: ${c.present ? `${c.rows} rows, ${c.readable} readable` : 'ABSENT'}${c.first === null ? '' : `  first ${JSON.stringify(c.first)}`}`)
  if (r.error !== null) lines.push(`            error: ${r.error}`)
  if (r.headers['x-relay-error'] !== undefined) lines.push(`            x-relay-error: ${r.headers['x-relay-error']}`)
  if (r.bodyExcerpt !== null) lines.push(`            body: ${r.bodyExcerpt.replace(/\s+/g, ' ')}`)
  return lines
}

const BASE_OK = /^(https:\/\/[^\s/?#]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)(\/[^\s?#]*)?$/
export function parseArgs(argv) {
  const out = { base: VENDOR, outDir: 'outbox', selfTest: false, error: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--self-test') { out.selfTest = true; continue }
    if (a !== '--base' && a !== '--out') { out.error = `unknown argument ${a}`; break }
    const v = argv[i + 1]
    if (v === undefined || v.startsWith('--')) { out.error = `${a} needs a value`; break }
    if (a === '--base') out.base = v
    else out.outDir = v
    i++
  }
  out.base = out.base.replace(/\/+$/, '')
  if (out.error === null && !BASE_OK.test(out.base)) out.error = `--base must be https://<host>[/path], or http://127.0.0.1 or localhost; got ${out.base}`
  return out
}

async function fetchRaw(url) {
  const t0 = Date.now()
  try {
    const r = await fetch(url, { headers: NHL_HEADERS, signal: AbortSignal.timeout(20000) })
    const text = await r.text()
    const headers = {}
    r.headers.forEach((v, k) => { if (KEEP_HEADER.test(k)) headers[k] = v })
    return { status: r.status, text, headers, ms: Date.now() - t0 }
  } catch (e) {
    const code = e !== null && typeof e === 'object' && e.cause !== null && typeof e.cause === 'object' && typeof e.cause.code === 'string' ? ` (${e.cause.code})` : ''
    return { status: null, text: '', headers: {}, ms: Date.now() - t0, error: `${String(e && e.message)}${code}` }
  }
}

// ── self-test ────────────────────────────────────────────────────────────────────────────────────────────────────────
// The scenarios are declared HERE, with what each must give, before any run: a stub vendor answers them and the real script is run against it as a child process, so the exit code,
// the coverage line and the artifact are the real ones. Nothing is written to the repository: the children get a temp --out.
const rowsOf = (n) => Array.from({ length: n }, (_, i) => ({ id: 8470000 + i, firstName: { default: 'Pat' }, lastName: { default: `Player${i}` }, teamAbbrev: 'TOR', value: 10 - i }))
const bodyOf = (kind, n) => (kind === 'skater'
  ? { points: rowsOf(n), goals: rowsOf(n), assists: rowsOf(n) }
  : { wins: rowsOf(n), goalsAgainstAverage: rowsOf(n), savePctg: rowsOf(n), shutouts: rowsOf(n) })
const answer = (kind, n) => ({ status: 200, body: JSON.stringify(bodyOf(kind, n)) })
const NOT_FOUND = { status: 404, body: '{"message":"not found"}' }
const DESTROY = { destroy: true }
const good = (id, spec) => {
  if (id === 'S-NONE') return NOT_FOUND
  if (id === 'S-NEXT' || id === 'G-NEXT') return answer(spec.kind, 0)
  return answer(spec.kind, 10)
}
const STATES_GOOD = { 'S-PAGE': 'rows', 'G-PAGE': 'rows', 'S-NEXT': 'empty', 'G-NEXT': 'empty', 'S-CUR': 'rows', 'G-CUR': 'rows', 'S-REG': 'rows', 'S-NONE': 'http-404' }
export const SCENARIOS = [
  { name: 'good', respond: good, expect: { exit: 0, answered: 8, states: STATES_GOOD, contains: ['  S-PAGE  page-today        200   rows', 'GET /v1/skater-stats-leaders/20252026/3?categories=points,goals,assists&limit=10', 'points: 10 rows, 10 readable', 'points: ABSENT', 'VERDICT: both controls fired'] } },
  { name: 'next-404', respond: (id, spec) => (id === 'S-NEXT' || id === 'G-NEXT' ? NOT_FOUND : good(id, spec)), expect: { exit: 0, answered: 8, states: { ...STATES_GOOD, 'S-NEXT': 'http-404', 'G-NEXT': 'http-404' } } },
  { name: 'neg-empty-200', respond: (id, spec) => (id === 'S-NONE' ? answer('skater', 0) : good(id, spec)), expect: { exit: 0, answered: 8, states: { ...STATES_GOOD, 'S-NONE': 'empty' } } },
  { name: 'season-ignored', respond: (id, spec) => answer(spec.kind, 10), expect: { exit: 2, answered: 8, states: { ...STATES_GOOD, 'S-NEXT': 'rows', 'G-NEXT': 'rows', 'S-NONE': 'rows' }, contains: ['INSTRUMENT INVALID', 'S-NONE'] } },
  { name: 'pos-404', respond: (id, spec) => (id === 'S-REG' ? NOT_FOUND : good(id, spec)), expect: { exit: 2, answered: 8, states: { ...STATES_GOOD, 'S-REG': 'http-404' }, contains: ['INSTRUMENT INVALID', 'S-REG'] } },
  { name: 'pos-unreadable', respond: (id, spec) => (id === 'S-REG' ? { status: 200, body: JSON.stringify({ points: [{ lastName: 'Player', value: '7' }], goals: [], assists: [] }) } : good(id, spec)), expect: { exit: 2, answered: 8, states: { ...STATES_GOOD, 'S-REG': 'unreadable-rows' } } },
  { name: 'pos-not-json', respond: (id, spec) => (id === 'S-REG' ? { status: 200, body: '<html>not json</html>' } : good(id, spec)), expect: { exit: 2, answered: 8, states: { ...STATES_GOOD, 'S-REG': 'not-json' } } },
  { name: 'partial', respond: (id, spec) => (id === 'S-NEXT' || id === 'G-CUR' ? DESTROY : good(id, spec)), expect: { exit: 1, answered: 6, states: { ...STATES_GOOD, 'S-NEXT': 'no-answer', 'G-CUR': 'no-answer' }, contains: ['NOT OBSERVABLE', 'S-NEXT', 'G-CUR'] } },
  { name: 'short-and-pos-404', respond: (id, spec) => (id === 'S-NEXT' ? DESTROY : id === 'S-REG' ? NOT_FOUND : good(id, spec)), expect: { exit: 2, answered: 7, states: { ...STATES_GOOD, 'S-NEXT': 'no-answer', 'S-REG': 'http-404' } } },
  { name: 'neg-destroyed', respond: (id, spec) => (id === 'S-NONE' ? DESTROY : good(id, spec)), expect: { exit: 1, answered: 7, states: { ...STATES_GOOD, 'S-NONE': 'no-answer' } } },
  { name: 'relay-403', respond: () => ({ status: 403, body: 'NHL path not allowed', headers: { 'X-RELAY-Error': 'nhl-path-not-whitelisted' } }), expect: { exit: 2, answered: 8, states: Object.fromEntries(PLAN.map((p) => [p.id, 'http-403'])), contains: ['\n            x-relay-error: nhl-path-not-whitelisted', '\n            body: NHL path not allowed', 'INSTRUMENT INVALID'] } },
]

function startStub() {
  const seen = []
  const server = createServer((req, res) => {
    const m = /^\/([a-z0-9-]+)\/v1\/(skater|goalie)-stats-leaders\/(?:(current)|(\d{8})\/(\d))\?/.exec(req.url)
    const sc = m === null ? undefined : SCENARIOS.find((s) => s.name === m[1])
    const spec = m === null ? undefined : PLAN.find((p) => p.kind === m[2] && (m[3] === 'current' ? p.season === 'current' : p.season === m[4] && p.gameType === m[5]))
    if (sc === undefined || spec === undefined) { res.writeHead(500); res.end(`stub does not know ${req.url}`); return }
    seen.push({ scenario: sc.name, id: spec.id, headers: req.headers })
    const a = sc.respond(spec.id, spec)
    if (a.destroy === true) { req.socket.destroy(); return }
    res.writeHead(a.status, { 'content-type': 'application/json', ...(a.headers === undefined ? {} : a.headers) })
    res.end(a.body)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, seen, base: `http://127.0.0.1:${server.address().port}` })))
}

function runChild(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [process.argv[1], ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = '', stderr = ''
    child.stdout.on('data', (d) => { stdout += d })
    child.stderr.on('data', (d) => { stderr += d })
    const timer = setTimeout(() => { child.kill(); resolve({ code: 'timeout', stdout, stderr }) }, 60000)
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }) })
  })
}

async function selfTest() {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const okf = (fn, label) => { let v; try { v = fn() } catch (e) { v = false; label += ` (it threw: ${e && e.message})` } ok(v, label) }
  const rec = (id, state, status = 200, headers = {}) => ({ id, state, status: state === 'no-answer' ? null : status, headers })
  const eightGood = () => [rec('S-PAGE', 'rows'), rec('G-PAGE', 'rows'), rec('S-NEXT', 'empty'), rec('G-NEXT', 'empty'), rec('S-CUR', 'rows'), rec('G-CUR', 'rows'), rec('S-REG', 'rows'), rec('S-NONE', 'http-404', 404)]
  const swap = (id, r) => eightGood().map((x) => (x.id === id ? r : x))

  // the relay's header set, read from the relay's source
  { let block = null
    try { block = /const NHL_HEADERS = \{([^}]*)\}/.exec(readFileSync('src/index.js', 'utf8')) } catch (e) { block = null }
    ok(block !== null, 'src/index.js is readable from the working directory and carries NHL_HEADERS (run from the repository root)')
    if (block !== null) {
      const fromSource = {}
      for (const line of block[1].split('\n')) { const m = /^\s*'([^']+)'\s*:\s*'([^']*)'\s*,?\s*$/.exec(line); if (m !== null) fromSource[m[1]] = m[2] }
      ok(JSON.stringify(Object.entries(fromSource).sort()) === JSON.stringify(Object.entries(NHL_HEADERS).sort()), 'the probe sends exactly the headers the relay sends to this vendor (NHL_HEADERS in src/index.js)')
    } }
  ok(VENDOR === 'https://api-web.nhle.com', 'the default base is the vendor the relay proxies, api-web.nhle.com')

  // the plan: eight requests, each exactly what its role says
  ok(PLAN.length === 8 && PLANNED === 8 && new Set(PLAN.map((p) => p.id)).size === 8, 'eight distinct requests are planned, and PLANNED is that count')
  const want = {
    'S-PAGE': '/v1/skater-stats-leaders/20252026/3?categories=points,goals,assists&limit=10',
    'G-PAGE': '/v1/goalie-stats-leaders/20252026/3?categories=wins,goalsAgainstAverage,savePctg&limit=10',
    'S-NEXT': '/v1/skater-stats-leaders/20262027/3?categories=points,goals,assists&limit=10',
    'G-NEXT': '/v1/goalie-stats-leaders/20262027/3?categories=wins,goalsAgainstAverage,savePctg&limit=10',
    'S-CUR': '/v1/skater-stats-leaders/current?categories=points,goals,assists&limit=10',
    'G-CUR': '/v1/goalie-stats-leaders/current?categories=wins,goalsAgainstAverage,savePctg&limit=10',
    'S-REG': '/v1/skater-stats-leaders/20252026/2?categories=points,goals,assists&limit=10',
    'S-NONE': '/v1/skater-stats-leaders/20992100/2?categories=points,goals,assists&limit=10',
  }
  for (const p of PLAN) okf(() => requestPath(p) === want[p.id], `${p.id} asks exactly ${want[p.id]}`)
  ok(PLAN.find((p) => p.id === 'S-PAGE').role === 'page-today' && PLAN.find((p) => p.id === 'S-REG').role === 'positive-control' && PLAN.find((p) => p.id === 'S-NONE').role === 'negative-control', 'the roles name the page request and the two controls')

  // a readable row is what the page's builder reads
  const row = (o) => ({ firstName: { default: 'A' }, lastName: { default: 'Lastname' }, teamAbbrev: 'TOR', value: 5, ...o })
  okf(() => readableRow(row({})) === true, 'a full row is readable')
  okf(() => readableRow(row({ firstName: undefined })) === true, 'a row without firstName is readable (the page does not need it)')
  okf(() => readableRow(row({ lastName: undefined })) === false && readableRow(row({ lastName: { default: '' } })) === false && readableRow(row({ lastName: 'Lastname' })) === false, 'a row without a lastName.default is not readable, however it is missing')
  okf(() => readableRow(row({ value: '5' })) === false && readableRow(row({ value: undefined })) === false && readableRow(row({ value: null })) === false, 'a row whose value is not a number is not readable')
  okf(() => readableRow(row({ value: 0 })) === true, 'a value of zero is a number, and readable')
  okf(() => readableRow(row({ teamAbbrev: undefined })) === false && readableRow(row({ teamAbbrev: '' })) === false, 'a row without a teamAbbrev is not readable')
  okf(() => readableRow(null) === false && readableRow('x') === false && readableRow(undefined) === false, 'a row that is not an object is not readable')
  okf(() => sampleRow(row({ firstName: undefined })).firstName === 'ABSENT' && sampleRow(row({})).valueType === 'number' && sampleRow(null) === null, 'a sample says ABSENT for a missing field, and null for no row')
  okf(() => { const s = sampleRow(row({ teamAbbrev: undefined, value: undefined, lastName: { other: 1 } })); return s.teamAbbrev === 'ABSENT' && s.value === 'ABSENT' && s.lastName === 'ABSENT' && s.valueType === 'undefined' }, 'a sample says ABSENT for a missing teamAbbrev, value and lastName.default, never undefined')

  // states: one word per answer
  const P = (o) => ({ ok: true, json: o })
  const SK = SKATER_CATEGORIES
  okf(() => stateOf(null, { ok: false }, SK) === 'no-answer', 'no response is no-answer')
  okf(() => stateOf(404, { ok: false }, SK) === 'http-404' && stateOf(403, P({}), SK) === 'http-403' && stateOf(500, { ok: false }, SK) === 'http-500', 'a non-2xx names its status, whatever the body was')
  okf(() => stateOf(204, { ok: false }, SK) === 'not-json' && stateOf(200, { ok: false }, SK) === 'not-json', 'a 2xx that is not JSON is not-json')
  okf(() => stateOf(301, P({}), SK) === 'http-301' && stateOf(199, P({}), SK) === 'http-199' && stateOf(399, { ok: false }, SK) === 'http-399', 'a 3xx is named by its status, not read as an answer')
  okf(() => stateOf(200, P([1, 2]), SK) === 'no-categories' && stateOf(200, P({ other: [row({})] }), SK) === 'no-categories' && stateOf(200, P(null), SK) === 'no-categories', 'JSON with none of the asked categories is no-categories, rows elsewhere in it or not')
  okf(() => stateOf(200, P({ points: [], goals: [], assists: [] }), SK) === 'empty' && stateOf(200, P({ points: [] }), SK) === 'empty', 'the asked categories present with no rows is empty')
  okf(() => stateOf(200, P({ points: 'x' }), SK) === 'empty', 'a category that is not an array has no rows')
  okf(() => stateOf(200, P({ points: [row({})] }), SK) === 'rows', 'one readable row in one category is rows')
  okf(() => stateOf(200, P({ points: [row({ value: 'x' })], goals: [row({ lastName: undefined })] }), SK) === 'unreadable-rows', 'rows that the builder cannot read are unreadable-rows, not rows')
  okf(() => stateOf(200, P({ points: [row({ value: 'x' })], assists: [row({})] }), SK) === 'rows', 'one readable row anywhere is rows')
  okf(() => stateOf(200, P({ wins: [row({})] }), SK) === 'no-categories', 'a goalie category does not satisfy a skater request')
  okf(() => stateOf(200, P({ wins: [row({})] }), GOALIE_CATEGORIES) === 'rows', 'and does satisfy a goalie one')
  okf(() => { const r = interpret(PLAN[0], { status: 404, text: '{"message":"no"}', headers: { 'x-relay-error': 'nhl-path-not-whitelisted' }, ms: 5 }); return r.state === 'http-404' && r.bodyExcerpt === '{"message":"no"}' && r.headers['x-relay-error'] === 'nhl-path-not-whitelisted' && r.path === want['S-PAGE'] }, 'interpret keeps the status, the body excerpt of a refusal and the relay-error header')
  okf(() => { const r = interpret(PLAN[0], { status: 200, text: JSON.stringify(bodyOf('skater', 3)), headers: {}, ms: 5 }); return r.state === 'rows' && r.bodyExcerpt === null && r.categories.points.rows === 3 && r.categories.points.readable === 3 && r.top.kind === 'object' && r.top.keys.length === 3 }, 'interpret counts rows and readable rows per category and keeps no body excerpt for an answer')
  okf(() => { const r = interpret(PLAN[0], { status: null, error: 'fetch failed', ms: 5 }); return r.state === 'no-answer' && r.status === null && r.error === 'fetch failed' && r.bytes === 0 }, 'interpret keeps a missing answer as status null, not zero')

  // the verdict
  okf(() => { const v = judge(eightGood()); return v.exit === 0 && v.answered === 8 && v.planned === 8 && v.positive === 'fired' && v.negative === 'fired' && v.missing.length === 0 }, 'eight answered with both controls fired is exit 0')
  okf(() => judge(swap('S-NEXT', rec('S-NEXT', 'http-404', 404))).exit === 0 && judge(swap('S-NEXT', rec('S-NEXT', 'empty'))).exit === 0, 'what the derived season answers does not change the verdict: the probe decides nothing about it')
  okf(() => { const v = judge(swap('S-NEXT', rec('S-NEXT', 'no-answer'))); return v.exit === 1 && v.answered === 7 && v.missing.join() === 'S-NEXT' }, 'one request with no answer is exit 1, 7 of 8, and names it')
  okf(() => { const v = judge(eightGood().slice(0, 6)); return v.exit === 1 && v.answered === 6 && v.made === 6 && v.positive === 'not-observable' && v.negative === 'not-observable' && v.missing.join() === 'S-REG,S-NONE' }, 'a run that stopped after six requests is 6 of 8, with both controls not observable, and the two it never made are named missing')
  okf(() => judge(swap('S-REG', rec('S-REG', 'no-answer'))).exit === 1 && judge(swap('S-NONE', rec('S-NONE', 'no-answer'))).exit === 1, 'a control with no answer is not observable (exit 1), not fired and not failed')
  okf(() => { const v = judge(swap('S-REG', rec('S-REG', 'http-404', 404))); return v.exit === 2 && v.positive === 'not-fired' && v.reasons.length === 1 && v.reasons[0].includes('S-REG') && v.reasons[0].includes('http-404') }, 'a positive control that answered 404 is exit 2 and says so')
  okf(() => judge(swap('S-REG', rec('S-REG', 'empty'))).exit === 2 && judge(swap('S-REG', rec('S-REG', 'unreadable-rows'))).exit === 2 && judge(swap('S-REG', rec('S-REG', 'not-json'))).exit === 2, 'a positive control must read as rows: empty, unreadable and not-json all fail it')
  okf(() => judge(swap('S-NONE', rec('S-NONE', 'rows'))).exit === 2 && judge(swap('S-NONE', rec('S-NONE', 'unreadable-rows'))).exit === 2, 'a negative control that answered rows, readable or not, is exit 2')
  okf(() => judge(swap('S-NONE', rec('S-NONE', 'empty'))).exit === 0 && judge(swap('S-NONE', rec('S-NONE', 'http-400', 400))).exit === 0 && judge(swap('S-NONE', rec('S-NONE', 'http-500', 500))).exit === 0 && judge(swap('S-NONE', rec('S-NONE', 'not-json'))).exit === 0, 'a negative control fires on anything that is not rows: empty, 400, 500, not-json')
  okf(() => judge(swap('S-NEXT', rec('S-NEXT', 'no-answer')).map((x) => (x.id === 'S-REG' ? rec('S-REG', 'http-404', 404) : x))).exit === 2, 'a control that answered wrong outranks short coverage')
  okf(() => { const v = judge(eightGood().map((x) => rec(x.id, 'http-403', 403, { 'x-relay-error': 'nhl-path-not-whitelisted' }))); return v.exit === 2 && v.answered === 8 && v.reasons[0].includes('x-relay-error: nhl-path-not-whitelisted') }, 'the relay refusing every path is exit 2 and names the relay error')
  okf(() => { const v = judge([]); return v.exit === 1 && v.answered === 0 && v.made === 0 && v.missing.length === 8 } , 'no records is 0 of 8, not a throw')
  okf(() => { const v = judge(undefined); return v.exit === 1 && v.answered === 0 }, 'undefined records is 0 of 8, not a throw')
  okf(() => coverageLine(judge(eightGood()), VENDOR).startsWith('COVERAGE: 8 of 8 requests answered; states {') && coverageLine(judge(eightGood().slice(0, 5)), VENDOR).startsWith('COVERAGE: 5 of 8 requests answered;'), 'the coverage line counts answered requests against the plan, and says so in the same line as the verdict')
  okf(() => verdictLine(judge(eightGood())).startsWith('VERDICT: both controls fired') && verdictLine(judge(eightGood().slice(0, 5))).startsWith('NOT OBSERVABLE: 5 of 8') && verdictLine(judge(swap('S-NONE', rec('S-NONE', 'rows')))).startsWith('INSTRUMENT INVALID'), 'each exit code has its own verdict line')

  // arguments
  okf(() => { const a = parseArgs([]); return a.error === null && a.base === VENDOR && a.outDir === 'outbox' && a.selfTest === false }, 'no arguments: the vendor, into outbox')
  okf(() => parseArgs(['--base', 'https://field-relay-nba.jeffunglesbee.workers.dev/nhl/']).base === 'https://field-relay-nba.jeffunglesbee.workers.dev/nhl', 'a trailing slash on --base is dropped, so the path is not joined with two')
  okf(() => parseArgs(['--base', 'http://127.0.0.1:8080/s']).error === null && parseArgs(['--base', 'http://localhost:1']).error === null, 'a local http base is allowed (the self-test stub)')
  okf(() => parseArgs(['--base', 'http://example.com']).error !== null && parseArgs(['--base', 'ftp://x']).error !== null && parseArgs(['--base', 'https://a b']).error !== null, 'any other http base, and any other scheme, is refused')
  okf(() => parseArgs(['--base']).error !== null && parseArgs(['--base', '--out', 'x']).error !== null && parseArgs(['--nope']).error !== null, 'a missing value and an unknown argument are refused')
  okf(() => parseArgs(['--out', 'x']).outDir === 'x' && parseArgs(['--self-test']).selfTest === true, '--out and --self-test are read')

  // the whole script, against a stub vendor
  const dir = mkdtempSync(join(tmpdir(), 'nhl-leaders-probe-'))
  const stub = await startStub()
  const results = await Promise.all(SCENARIOS.map(async (sc) => {
    const out = join(dir, sc.name)
    mkdirSync(out, { recursive: true })
    return { sc, out, ...(await runChild(['--base', `${stub.base}/${sc.name}`, '--out', out])) }
  }))
  stub.server.close()
  for (const r of results) {
    const e = r.sc.expect
    const tag = `end to end, scenario ${r.sc.name}`
    ok(r.code === e.exit, `${tag}: exits ${e.exit} (got ${r.code})`)
    const cov = /^COVERAGE: (\d+) of (\d+) requests answered/m.exec(r.stdout)
    ok(cov !== null && Number(cov[1]) === e.answered && Number(cov[2]) === 8, `${tag}: the coverage line says ${e.answered} of 8 (got ${cov === null ? 'no coverage line' : `${cov[1]} of ${cov[2]}`})`)
    ok(r.stderr === '', `${tag}: nothing on stderr (got ${JSON.stringify(r.stderr.slice(0, 200))})`)
    for (const s of e.contains === undefined ? [] : e.contains) ok(r.stdout.includes(s), `${tag}: the output says ${JSON.stringify(s)}`)
    const files = readdirSync(r.out).filter((f) => /^nhl-leaders-probe-.*\.json$/.test(f))
    ok(files.length === 1, `${tag}: exactly one artifact was written to --out (got ${files.length})`)
    if (files.length === 1) {
      let art = null
      try { art = JSON.parse(readFileSync(join(r.out, files[0]), 'utf8')) } catch (err) { art = null }
      ok(art !== null && Array.isArray(art.records) && art.records.length === 8 && art.verdict.exit === e.exit, `${tag}: the artifact holds eight records and the same exit code`)
      if (art !== null && Array.isArray(art.records)) for (const [id, state] of Object.entries(e.states)) ok(art.records.some((x) => x.id === id && x.state === state), `${tag}: ${id} is ${state} in the artifact`)
    }
  }
  { const sent = stub.seen.filter((s) => s.scenario === 'good')
    ok(sent.length === 8, `end to end, scenario good: the stub saw eight requests (saw ${sent.length})`)
    ok(sent.every((s) => s.headers['user-agent'] === NHL_HEADERS['User-Agent'] && s.headers['referer'] === NHL_HEADERS['Referer'] && s.headers['origin'] === NHL_HEADERS['Origin'] && s.headers['accept'] === NHL_HEADERS['Accept']), 'end to end, scenario good: every request carried the relay\'s four headers') }
  // 127.0.0.2 port 9 is loopback and closed: refused as a base, and if a broken check ever let it through the request would fail at once, reaching no real host. --out is a temp dir for the same reason.
  { const bad = await runChild(['--base', 'http://127.0.0.2:9', '--out', join(dir, 'bad-base')]); ok(bad.code === 64 && bad.stderr.includes('--base'), `a bad --base exits 64 and says why (exit ${bad.code})`) }
  rmSync(dir, { recursive: true, force: true })
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad === 0 ? 0 : 1)
}

// ── the measurement ──────────────────────────────────────────────────────────────────────────────────────────────────
async function measure(args) {
  const out = { probedAt: new Date().toISOString(), base: args.base, headersSent: Object.keys(NHL_HEADERS), planned: PLANNED, records: [], verdict: null }
  console.log(`NHL leaders probe: base ${args.base}`)
  console.log(`  headers sent: ${Object.keys(NHL_HEADERS).join(', ')} (the relay's own set)`)
  console.log('')
  for (const spec of PLAN) {
    const raw = await fetchRaw(args.base + requestPath(spec))
    const r = interpret(spec, raw)
    out.records.push(r)
    for (const l of formatRecord(r)) console.log(l)
  }
  out.verdict = judge(out.records)
  const stamp = out.probedAt.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  mkdirSync(args.outDir, { recursive: true })
  const file = join(args.outDir, `nhl-leaders-probe-${stamp}.json`)
  writeFileSync(file, JSON.stringify(out, null, 2))
  console.log(`\nwrote ${file}`)
  console.log(coverageLine(out.verdict, args.base))
  console.log(verdictLine(out.verdict))
  process.exit(out.verdict.exit)
}

const args = parseArgs(process.argv.slice(2))
if (args.error !== null) { console.error(`FATAL: ${args.error}`); process.exit(64) }
if (args.selfTest) await selfTest()
else await measure(args)
