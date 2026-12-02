#!/usr/bin/env node
/**
 * Rule 90 for scripts/cbbd-limiter-verify.mjs: each mutation breaks ONE thing in a copy of the script and its own --self-test must go red. CAUGHT = exit 1 with a FAIL line; a crash or
 * any other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name.
 *
 * What the mutants reach: the judgement (what counts as a refusal, a vendor read, a down limiter, a well-formed 429; every state; the retry set; the final verdict) AND the runtime loop, because
 * the self-test runs the real script as a child process against a stub relay (the retry, the wait, the attempt cap, the exit code, the artifact).
 * What they do NOT reach, and the self-test cannot: the pre-warm read (its effect is real TLS timing, which a loopback stub does not have) and anything about Cloudflare's own limiter.
 * Those are what the deployed run is for.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/cbbd-limiter-verify.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-cbbd-limiter-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const run = (file) => {
  try { execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }); return 'pass' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
const copy = join(dir, 'clean.mjs'); writeFileSync(copy, src)
if (run(SRC) !== 'pass' || run(copy) !== 'pass') { console.log('FAIL: the self-test is not green on clean source.'); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy\n')

const M = [
  // classify
  ['a vendor 429 (cbbd-429) counts as the limiter\'s refusal', "h['x-relay-error'] === 'cbbd-rate-limited'", "(h['x-relay-error'] === 'cbbd-rate-limited' || h['x-relay-error'] === 'cbbd-429')"],
  ['any 429 counts as the limiter\'s refusal', "if (st === 429 && h['x-relay-error'] === 'cbbd-rate-limited') return 'limited'", "if (st === 429) return 'limited'"],
  ['a 503 naming the limiter is not recognised', "/^cbbd-limiter-/.test(h['x-relay-error'])", "false"],
  ['every cbbd 503 is the limiter being down', "/^cbbd-limiter-/", "/^cbbd-/"],
  ['a cache hit counts as a vendor read', "if (st === 200 && h['x-field-proxy'] === 'relay-cbbd-kv') return 'kv'", "if (st === 200 && h['x-field-proxy'] === 'relay-cbbd-kv') return 'vendor'"],
  ['a null response throws', "const st = r ? r.status : undefined", "const st = r.status"],
  // wellFormed429
  ['a refusal needs no Retry-After', "return h['retry-after'] === '10'", "return true"],
  ['a refusal may say any Retry-After number', "h['retry-after'] === '10'", "/^\\d+$/.test(h['retry-after'])"],
  ['a refusal needs no CORS', "&& h['access-control-allow-origin'] === '*'", "&& true"],
  ['a refusal may be CORS for one origin', "h['access-control-allow-origin'] === '*'", "h['access-control-allow-origin'] !== undefined"],
  ['Retry-After need not be exposed', "&& /(^|,\\s*)retry-after\\s*(,|$)/i.test(expose)", "&& true"],
  ['Retry-After is matched as a substring of the exposed list', "/(^|,\\s*)retry-after\\s*(,|$)/i", "/retry-after/i"],
  ['the exposed list is matched case-sensitively', "/(^|,\\s*)retry-after\\s*(,|$)/i", "/(^|,\\s*)Retry-After\\s*(,|$)/"],
  // judgeLimiter
  ['no responses throws', "const rs = Array.isArray(responses) ? responses : []", "const rs = responses"],
  ['a down limiter is not checked', "if (counts['limiter-down'] > 0) state = 'limiter-down'", "if (false) state = 'limiter-down'"],
  ['a burst that reached nothing is judged as never limited', "else if (counts.vendor + counts.limited === 0) state = 'not-observable'", "else if (false) state = 'not-observable'"],
  ['reads that were never refused pass', "else if (counts.limited === 0) state = 'never-limited'", "else if (false) state = 'never-limited'"],
  ['a burst where everything was refused passes', "else if (counts.vendor === 0) state = 'all-refused'", "else if (false) state = 'all-refused'"],
  ['a malformed refusal passes', "else if (malformed > 0) state = 'malformed-429'", "else if (false) state = 'malformed-429'"],
  ['malformed refusals are not counted', "const malformed = refusals.filter((r) => !wellFormed429(r)).length", "const malformed = 0"],
  ['ok is true for anything but a down limiter', "return { ok: state === 'live', state, detail, counts, malformed }", "return { ok: state !== 'limiter-down', state, detail, counts, malformed }"],
  // finalVerdict
  ['the last attempt is the verdict, whatever the earlier ones said', "return j.find((x) => x && CONCLUSIVE.has(x.state)) ?? j[j.length - 1]", "return j[j.length - 1]"],
  ['a never-limited burst is conclusive (no retry past it)', "const CONCLUSIVE = new Set(['live', 'limiter-down', 'malformed-429', 'unauthorized'])", "const CONCLUSIVE = new Set(['live', 'limiter-down', 'malformed-429', 'unauthorized', 'never-limited'])"],
  ['no attempt at all is ok', "return { ok: false, state: 'not-run'", "return { ok: true, state: 'not-run'"],
  ['a down limiter is retried', "export const RETRYABLE = new Set(['not-observable', 'never-limited', 'all-refused'])", "export const RETRYABLE = new Set(['not-observable', 'never-limited', 'all-refused', 'limiter-down'])"],
  ['a warm entry is not retried', "export const RETRYABLE = new Set(['not-observable', 'never-limited', 'all-refused'])", "export const RETRYABLE = new Set(['never-limited', 'all-refused'])"],
  // summarizeAttempt
  ['the location is the first segment of cf-ray, not the last', ".split('-').pop()).filter", ".split('-')[0]).filter"],
  ['the status counts do not accumulate', "statuses[k] = (statuses[k] ?? 0) + 1", "statuses[k] = 1"],
  ['the sample refusal keeps cf-ray', "const keep = ['x-relay-error', 'retry-after', 'access-control-allow-origin', 'access-control-expose-headers', 'x-field-proxy']", "const keep = ['x-relay-error', 'retry-after', 'access-control-allow-origin', 'access-control-expose-headers', 'x-field-proxy', 'cf-ray']"],
  ['the sample is of any response, not a refusal', "const first = list.find((r) => classify(r) === 'limited')", "const first = list.find((r) => r)"],
  // the admin bearer (2026-12-02: /cbbd is no longer public)
  ['a 401 from the gate is not recognised', "  if (st === 401 && h['x-relay-error'] === 'cbbd-unauthorized') return 'unauthorized'\n", "\n"],
  ['a refused bearer is retried past (not conclusive)', "const CONCLUSIVE = new Set(['live', 'limiter-down', 'malformed-429', 'unauthorized'])", "const CONCLUSIVE = new Set(['live', 'limiter-down', 'malformed-429'])"],
  ['a refused bearer is judged as the limiter being unobservable', "if (counts.unauthorized > 0) state = 'unauthorized'\n  else if", "if (false) state = 'unauthorized'\n  else if"],
  ['the bearer is never sent', "headers: ADMIN ? { Authorization: `Bearer ${ADMIN}` } : {}, ", "headers: {}, "],
  ['the artifact is written without redacting the bearer', "writeFileSync(file, adminForms.reduce((t, f) => t.split(f).join('[ADMIN]'), artifact))", "writeFileSync(file, artifact)"],
  ['only the raw spelling of the bearer is redacted (a header holding it is written JSON-escaped)', "[...new Set([ADMIN, JSON.stringify(ADMIN).slice(1, -1), encodeURIComponent(ADMIN)])]", "[ADMIN]"],
  // the runtime
  ['no retry after a burst that was not a fair test', "if (!RETRYABLE.has(j.state) || n === MAX_ATTEMPTS) break", "break"],
  ['a conclusive burst is retried anyway', "if (!RETRYABLE.has(j.state) || n === MAX_ATTEMPTS) break", "if (n === MAX_ATTEMPTS) break"],
  ['one attempt only', "const MAX_ATTEMPTS = 3", "const MAX_ATTEMPTS = 1"],
  ['five attempts', "const MAX_ATTEMPTS = 3", "const MAX_ATTEMPTS = 5"],
  ['the wait is skipped', "await sleep(WAIT_MS)", "await sleep(0)"],
  ['the run always exits 0', "process.exit(verdict.ok ? 0 : 1)", "process.exit(0)"],
  ['the run always exits 1', "process.exit(verdict.ok ? 0 : 1)", "process.exit(1)"],
  ['the verdict is the first attempt\'s', "const verdict = finalVerdict(attempts)", "const verdict = attempts[0]"],
  ['the verdict line says PASS whatever the verdict', "console.log(`${verdict.ok ? 'PASS' : 'FAIL'}  limiter-live  ${verdict.state}`)", "console.log(`PASS  limiter-live  ${verdict.state}`)"],
  ['the burst is smaller than the limit', "export const BURST = 30", "export const BURST = 3"],
  ['the burst is aimed at another path', "export const PATH = '/cbbd/scoreboard'", "export const PATH = '/cbbd/conferences'"],
  ['the coverage line loses its denominator', "console.log(`COVERAGE: ${BURST} parallel reads of ONE url", "console.log(`COVERAGE: parallel reads of ONE url"],
  ['the artifact is not written', "writeFileSync(file, adminForms.reduce(", "writeFileSync(join(tmpdir(), 'x'), adminForms.reduce("],
  ['the artifact says ok whatever the verdict', "ok: verdict.ok, state: verdict.state, attempts }", "ok: true, state: verdict.state, attempts }"],
]
let caught = 0, bad = 0
for (const [label, a, b] of M) {
  const n = src.split(a).length - 1
  if (n !== 1) { bad++; console.log(`NOT APPLIED  ${label}  (anchor found ${n} times)`); continue }
  const f = join(dir, 'm.mjs'); writeFileSync(f, src.replace(a, () => b))
  const v = run(f)
  if (v === 'red') { caught++; console.log(`CAUGHT       ${label}`) } else { bad++; console.log(`${v === 'pass' ? 'NOT CAUGHT ' : 'HARNESS ERR '}  ${label}`) }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${bad} not caught, not applied or errored`)
process.exit(bad === 0 ? 0 : 1)
