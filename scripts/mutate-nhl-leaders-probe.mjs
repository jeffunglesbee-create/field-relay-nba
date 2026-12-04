#!/usr/bin/env node
/**
 * Rule 90 for scripts/nhl-leaders-probe.mjs: each mutation breaks ONE thing in a copy of the script and the copy's own --self-test must go red. CAUGHT = exit 1 with a FAIL line;
 * a crash, a timeout or any other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name.
 *
 * DECLARED BEFORE THE FIRST RUN: every mutation below must be CAUGHT. The self-test runs the real script as a child process against a stub vendor, so a mutation of the request,
 * the verdict, the coverage line, the exit code or the artifact is judged by what the script then DID, not by what a function returns.
 *
 * NOT COVERED, stated where the result is read (Rule 91): the 20-second request timeout (the stub never hangs, and a hang would cost 20 seconds per scenario), the artifact's
 * timestamp format, and the real vendor's answers (nothing here talks to api-web.nhle.com; the runner workflow does).
 *
 * No mutation may send the copy to the real vendor: one that dropped --base would make the self-test's children call api-web.nhle.com from CI on every push, so there is none.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync, readdirSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/nhl-leaders-probe.mjs'
const src = readFileSync(SRC, 'utf8')
// The harness must leave the repository as it found it. A mutant of the base check once let the self-test's bad-base child run for real and write an artifact into outbox/ (found by
// looking at git status after a run, 2026-12-04): the listing is taken here and compared at the end, so that cannot happen quietly again.
const outboxListing = () => readdirSync('outbox').sort().join('\n')
const outboxBefore = outboxListing()
const dir = mkdtempSync(join(tmpdir(), 'mutate-nhl-leaders-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const run = (file) => new Promise((resolve) => {
  execFile(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 180000 }, (err, stdout, stderr) => {
    if (err === null) { resolve('pass'); return }
    resolve(err.code === 1 && /^FAIL /m.test(String(stderr)) ? 'red' : 'error')
  })
})
const copy = join(dir, 'clean.mjs'); writeFileSync(copy, src)
const [onSource, onCopy] = await Promise.all([run(SRC), run(copy)])
if (onSource !== 'pass' || onCopy !== 'pass') { console.log(`FAIL: the self-test is not green on clean source (on the source: ${onSource}, on an unmutated copy: ${onCopy}).`); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy\n')

const M = [
  // the header set the relay sends
  ['the User-Agent differs from the relay\'s', "'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'", "'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'"],
  ['the Referer header is dropped', "  'Referer': 'https://www.nhl.com/',\n", ''],
  ['the Accept header changes', "'Accept': 'application/json',", "'Accept': 'text/html',"],
  ['the headers are not sent', "await fetch(url, { headers: NHL_HEADERS, signal: AbortSignal.timeout(20000) })", "await fetch(url, { signal: AbortSignal.timeout(20000) })"],
  ['the default base is not the vendor the relay proxies', "export const VENDOR = 'https://api-web.nhle.com'", "export const VENDOR = 'https://api.nhle.com'"],
  // the plan
  ['the skater query drops a category', "export const SKATER_CATEGORIES = ['points', 'goals', 'assists']", "export const SKATER_CATEGORIES = ['points', 'goals']"],
  ['the goalie query asks for shutouts too', "export const GOALIE_CATEGORIES = ['wins', 'goalsAgainstAverage', 'savePctg']", "export const GOALIE_CATEGORIES = ['wins', 'goalsAgainstAverage', 'savePctg', 'shutouts']"],
  ['the limit differs from the page\'s', "export const LIMIT = 10", "export const LIMIT = 5"],
  ['the plan loses the negative control', "  { id: 'S-NONE', role: 'negative-control', kind: 'skater', season: '20992100', gameType: '2' },\n", ''],
  ['the derived season is the page\'s season', "{ id: 'S-NEXT', role: 'derived-season', kind: 'skater', season: '20262027', gameType: '3' }", "{ id: 'S-NEXT', role: 'derived-season', kind: 'skater', season: '20252026', gameType: '3' }"],
  ['the positive control asks game type 3, so it differs from the negative control in more than the season', "{ id: 'S-REG', role: 'positive-control', kind: 'skater', season: '20252026', gameType: '2' }", "{ id: 'S-REG', role: 'positive-control', kind: 'skater', season: '20252026', gameType: '3' }"],
  ['the negative control is a season that exists', "season: '20992100', gameType: '2' }", "season: '20242025', gameType: '2' }"],
  ['the path joins season and game type with a dash', "`${spec.season}/${spec.gameType}`", "`${spec.season}-${spec.gameType}`"],
  ['every request asks the skater path', "`/v1/${spec.kind}-stats-leaders/${where}?categories=", "`/v1/skater-stats-leaders/${where}?categories="],
  ['`current` is not recognised', "spec.season === 'current' ? 'current'", "spec.season === 'none' ? 'current'"],
  // what the page's builder reads
  ['a row without a lastName is readable', "const lastOk = last !== null && typeof last === 'object' && typeof last.default === 'string' && last.default !== ''", "const lastOk = true"],
  ['an empty lastName.default is readable', "typeof last.default === 'string' && last.default !== ''", "typeof last.default === 'string'"],
  ['a string value is readable', "const valueOk = typeof p.value === 'number' && Number.isFinite(p.value)", "const valueOk = p.value !== undefined && p.value !== null"],
  ['a missing value is readable', "const valueOk = typeof p.value === 'number' && Number.isFinite(p.value)", "const valueOk = true"],
  ['a zero value is not readable', "typeof p.value === 'number' && Number.isFinite(p.value)", "typeof p.value === 'number' && p.value > 0"],
  ['a row without a teamAbbrev is readable', "const teamOk = typeof p.teamAbbrev === 'string' && p.teamAbbrev !== ''", "const teamOk = true"],
  ['a row without a firstName is not readable', "return lastOk && valueOk && teamOk", "return lastOk && valueOk && teamOk && typeof p.firstName === 'object'"],
  ['readableRow throws on a row that is not an object', "if (p === null || typeof p !== 'object') return false", "if (p === undefined) return false"],
  ['a sample does not say ABSENT', "const absent = (v) => (v === undefined ? 'ABSENT' : v)", "const absent = (v) => v"],
  ['a category is present when the vendor sent no such key', "if (!Object.prototype.hasOwnProperty.call(json, name)) return none", "if (false) return none"],
  ['a category that is not an array has a row', "{ present: true, isArray: false, rows: 0, readable: 0, first: null }", "{ present: true, isArray: false, rows: 1, readable: 0, first: null }"],
  ['every row counts as readable', "readable: v.filter(readableRow).length", "readable: v.length"],
  // one word per answer
  ['a 3xx is an answer with a body to read', "if (!(status >= 200 && status < 300)) return", "if (!(status >= 200 && status < 400)) return"],
  ['an http state loses its status', "return `http-${status}`", "return 'http'"],
  ['a body that is not JSON reads as empty', "if (!parsed.ok) return 'not-json'", "if (!parsed.ok) return 'empty'"],
  ['no asked category reads as empty', "if (!per.some((c) => c.present)) return 'no-categories'", "if (!per.some((c) => c.present)) return 'empty'"],
  ['rows the builder cannot read are rows', "return readable > 0 ? 'rows' : 'unreadable-rows'", "return 'rows'"],
  ['rows need every row readable', "return readable > 0 ? 'rows' : 'unreadable-rows'", "return readable === rows ? 'rows' : 'unreadable-rows'"],
  ['no response is http-null', "if (status === null) return 'no-answer'\n", ''],
  ['a refusal keeps no body excerpt', ": raw.text.slice(0, 200)", ": null"],
  ['an answer keeps its body as an excerpt', "state === 'no-categories' ? null :", "state === 'no-categories' ? raw.text.slice(0, 200) :"],
  ['interpret drops the headers, the relay error among them', "headers: raw.headers, error: null", "headers: {}, error: null"],
  ['a missing answer is status 0', "status: null, state: 'no-answer'", "status: 0, state: 'no-answer'"],
  // the verdict
  ['the coverage counts what was planned, not what was answered', "const answered = list.filter((r) => r !== null && r !== undefined && r.status !== null).length", "const answered = list.length"],
  ['a request with no answer counts as answered', "r !== undefined && r.status !== null).length", "r !== undefined).length"],
  ['the positive control fires on any answer', "const positive = control('S-REG', (s) => s === 'rows')", "const positive = control('S-REG', () => true)"],
  ['the positive control fires on empty arrays too', "const positive = control('S-REG', (s) => s === 'rows')", "const positive = control('S-REG', (s) => s === 'rows' || s === 'empty')"],
  ['the negative control fires only on a 404', "(s) => s !== 'rows' && s !== 'unreadable-rows')", "(s) => s === 'http-404')"],
  ['the negative control fires on anything', "(s) => s !== 'rows' && s !== 'unreadable-rows')", "() => true)"],
  ['the negative control fires on unreadable rows', "(s) => s !== 'rows' && s !== 'unreadable-rows')", "(s) => s !== 'rows')"],
  ['a control with no answer counts as fired', "if (r === undefined || r.status === null) return 'not-observable'", "if (r === undefined || r.status === null) return 'fired'"],
  ['a control that answered wrong exits 1', "negative === 'not-fired') exit = 2", "negative === 'not-fired') exit = 1"],
  ['short coverage exits 2', "negative === 'not-observable') exit = 1", "negative === 'not-observable') exit = 2"],
  ['short coverage outranks a control that answered wrong', "if (positive === 'not-fired' || negative === 'not-fired') exit = 2\n  else if (answered < PLANNED || positive === 'not-observable' || negative === 'not-observable') exit = 1", "if (answered < PLANNED || positive === 'not-observable' || negative === 'not-observable') exit = 1\n  else if (positive === 'not-fired' || negative === 'not-fired') exit = 2"],
  ['short coverage is not an exit', "else if (answered < PLANNED || positive === 'not-observable'", "else if (positive === 'not-observable'"],
  ['the plan is a different size than its count says', "export const PLANNED = PLAN.length", "export const PLANNED = 6"],
  ['the missing list names nothing', "const missing = PLAN.filter((p) => { const r = find(p.id); return r === undefined || r.status === null }).map((p) => p.id)", "const missing = []"],
  ['the relay error is not named in the reason', "const refusal = (r) => (r.headers['x-relay-error'] === undefined ? '' : ` (x-relay-error: ${r.headers['x-relay-error']})`)", "const refusal = () => ''"],
  // what is printed
  ['the coverage line prints the plan as the answered count', "`COVERAGE: ${v.answered} of ${v.planned}", "`COVERAGE: ${v.planned} of ${v.planned}"],
  ['the coverage denominator is a literal', "`COVERAGE: ${v.answered} of ${v.planned} requests answered; states", "`COVERAGE: ${v.answered} of 6 requests answered; states"],
  ['an exit 1 prints the OK line', "if (v.exit === 1) return", "if (false) return"],
  ['an exit 2 prints the OK line', "if (v.exit === 2) return", "if (false) return"],
  ['the records are not printed', "for (const l of formatRecord(r)) console.log(l)", ""],
  ['the body of a refusal is not printed', "if (r.bodyExcerpt !== null) lines.push(", "if (false) lines.push("],
  ['the row counts are not printed', "${c.present ? `${c.rows} rows, ${c.readable} readable` : 'ABSENT'}", "${c.present ? '' : 'ABSENT'}"],
  ['the relay-error header is not kept', "const KEEP_HEADER = /^(x-|ratelimit|retry-after|content-type|cache-control|age|cf-cache)/i", "const KEEP_HEADER = /^(ratelimit|retry-after|content-type|cache-control|age|cf-cache)/i"],
  // the arguments
  ['a trailing slash on --base is kept', "out.base = out.base.replace(/\\/+$/, '')", ""],
  ['any http base is allowed', "http:\\/\\/(127\\.0\\.0\\.1|localhost)(:\\d+)?", "http:\\/\\/[^\\s/?#]+"],
  ['a flag without a value is accepted', "if (v === undefined || v.startsWith('--')) { out.error", "if (false) { out.error"],
  ['an unknown argument is ignored', "{ out.error = `unknown argument ${a}`; break }", "{ continue }"],
  ['--out is read as --base', "if (a === '--base') out.base = v\n    else out.outDir = v", "out.base = v"],
  ['bad arguments exit 1 instead of 64', "process.exit(64)", "process.exit(1)"],
  // the wiring
  ['the process always exits 0', "process.exit(out.verdict.exit)", "process.exit(0)"],
  ['the artifact is not written', "writeFileSync(file, JSON.stringify(out, null, 2))", "void file"],
  ['the artifact holds a verdict that is not the one that decided the exit', "out.verdict = judge(out.records)", "out.verdict = { ...judge(out.records), exit: 0 }"],
  ['a network error ends the run instead of being recorded', "    const code = e !== null &&", "    throw e\n    const code = e !== null &&"],
]

const one = async ([label, a, b], i) => {
  const n = src.split(a).length - 1
  if (n !== 1) return { label, v: 'not-applied', n }
  if (a === b) return { label, v: 'not-applied', n: 'identical' }
  const f = join(dir, `m-${i}.mjs`); writeFileSync(f, src.replace(a, () => b))
  return { label, v: await run(f) }
}
const results = new Array(M.length)
let next = 0
await Promise.all(Array.from({ length: 4 }, async () => {
  for (;;) { const i = next++; if (i >= M.length) return; results[i] = await one(M[i], i) }
}))
let caught = 0, bad = 0
for (const r of results) {
  if (r.v === 'red') { caught++; console.log(`CAUGHT       ${r.label}`) }
  else if (r.v === 'not-applied') { bad++; console.log(`NOT APPLIED  ${r.label}  (anchor found ${r.n} times)`) }
  else { bad++; console.log(`${r.v === 'pass' ? 'NOT CAUGHT ' : 'HARNESS ERR '}  ${r.label}`) }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${bad} not caught, not applied or errored`)
const outboxAfter = outboxListing()
if (outboxAfter !== outboxBefore) { console.log('POLLUTED: outbox/ is not as the harness found it. A mutant wrote into the repository.'); process.exit(1) }
console.log('outbox/ is as the harness found it')
process.exit(bad === 0 ? 0 : 1)
