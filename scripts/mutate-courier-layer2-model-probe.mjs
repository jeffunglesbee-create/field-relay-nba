#!/usr/bin/env node
/**
 * Rule 90 for scripts/courier-layer2-model-probe.mjs: each mutation breaks ONE thing in a copy of the script and the copy's own --self-test must go red. CAUGHT = exit 1 with a FAIL
 * line; a crash, a timeout or any other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name.
 *
 * DECLARED BEFORE THE FIRST RUN: every mutation below must be CAUGHT. The self-test runs the real script as a child process against a stub proxy, so a mutation of the request, the
 * interpretation, the verdict, the coverage line or the exit code is judged by what the script then DID.
 *
 * NOT COVERED, stated where the result is read (Rule 91): the unique-per-call prompt text (the stub does not cache), the 30-second request timeout, the real proxy's and Anthropic's
 * answers (nothing here talks to either; courier-layer2-model-probe.yml does, on a runner). No mutation may send the copy to the real proxy: a copy that dropped --proxy would make
 * the self-test's children call it, so there is none.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync, readdirSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/courier-layer2-model-probe.mjs'
const src = readFileSync(SRC, 'utf8')
const outboxListing = () => readdirSync('outbox').sort().join('\n')
const outboxBefore = outboxListing()
const dir = mkdtempSync(join(tmpdir(), 'mutate-courier-probe-'))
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
  // the request
  ['the Origin header is dropped', "headers: { 'Content-Type': 'application/json', Origin: ORIGIN },", "headers: { 'Content-Type': 'application/json' },"],
  ['the Origin is another host', "export const ORIGIN = 'https://field-deploy.jeffunglesbee.workers.dev'", "export const ORIGIN = 'https://field-relay-nba.jeffunglesbee.workers.dev'"],
  ['an image request carries no image', "? [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }, { type: 'text', text }]", "? [{ type: 'text', text }]"],
  ['the image is not a PNG', "media_type: 'image/png', data: PNG }", "media_type: 'image/jpeg', data: PNG }"],
  ['the image data is empty', "media_type: 'image/png', data: PNG }", "media_type: 'image/png', data: '' }"],
  ['max_tokens is a real answer long', "export const MAX_TOKENS = 16", "export const MAX_TOKENS = 4096"],
  ['the request is a GET', "method: 'POST',", "method: 'GET',"],
  ['the body is not JSON', "body: JSON.stringify(requestBody(spec, stamp)),", "body: String(spec.id),"],
  // the plan
  ['the candidate id is another', "export const CANDIDATE = 'claude-haiku-5-5'", "export const CANDIDATE = 'claude-haiku-9-9'"],
  ['the negative control is the candidate', "export const RETIRED = 'claude-sonnet-4-20250514'", "export const RETIRED = 'claude-haiku-5-5'"],
  ['the plan loses the negative control', "  { id: 'M-RETIRED', role: 'negative-control', model: RETIRED, image: true },\n", ''],
  ['the plan loses the positive control', "  { id: 'M-TEXT', role: 'positive-control', model: CANDIDATE, image: false },\n", ''],
  ['the positive control sends an image', "{ id: 'M-TEXT', role: 'positive-control', model: CANDIDATE, image: false }", "{ id: 'M-TEXT', role: 'positive-control', model: CANDIDATE, image: true }"],
  // one word per answer
  ['an empty reply is an answer', "      : { state: 'empty-reply', reply: null, excerpt }", "      : { state: 'answered', reply: null, excerpt }"],
  ['any 404 is the model being not found', "if (status === 404 && json?.error?.type === 'not_found_error')", "if (status === 404)"],
  ['a refusal reads as a missing model', "return { state: `http-${status}`, reply: null, excerpt }", "return { state: 'model-not-found', reply: null, excerpt }"],
  ['a reply that is blank counts', "typeof reply === 'string' && reply.trim() !== ''", "typeof reply === 'string'"],
  // the verdict
  ['a control that did not fire still passes', "if (!posFired || !negFired) {", "if (false) {"],
  ['only the negative control is required', "const posFired = by['M-TEXT']?.state === 'answered'", "const posFired = true"],
  ['only the positive control is required', "const negFired = by['M-RETIRED']?.state === 'model-not-found'", "const negFired = true"],
  ['the candidate need not answer', "if (by['M-NEW']?.state !== 'answered') {", "if (false) {"],
  ['a silent control is a failed control, not an unobservable one', "if (by['M-TEXT']?.state === 'no-answer' || by['M-RETIRED']?.state === 'no-answer') {", "if (false) {"],
  ['the candidate verdict exit is 2', "return { exit: 3, coverage, verdict: `VERDICT: both controls fired and the candidate", "return { exit: 2, coverage, verdict: `VERDICT: both controls fired and the candidate"],
  ['the not-observable exit is 0', "return { exit: 1, coverage, verdict: 'VERDICT: NOT OBSERVABLE", "return { exit: 0, coverage, verdict: 'VERDICT: NOT OBSERVABLE"],
  ['the coverage counts a silent request as answered', "const answered = results.filter((r) => r.state !== 'no-answer').length", "const answered = results.length"],
  ['the coverage denominator is not the plan', "`COVERAGE: ${answered} of ${PLAN.length} requests answered", "`COVERAGE: ${answered} of ${answered} requests answered"],
  // the process
  ['the exit code is always 0', "process.exit(out.exit)", "process.exit(0)"],
  ['the result is not printed', "console.log(out.text)\n  process.exit(out.exit)", "process.exit(out.exit)"],
]

let caught = 0, survived = 0, errors = 0, notApplied = 0, i = 0
for (const [name, find, replace] of M) {
  i++
  if (find === replace) { console.log(`SKIPPED   ${name} (find equals replace: nothing to mutate)`); continue }
  const n = src.split(find).length - 1
  if (n !== 1) { notApplied++; console.log(`NOT APPLIED ${name}: the anchor occurs ${n} times, not once`); continue }
  const file = join(dir, `m${i}.mjs`)
  writeFileSync(file, src.replace(find, () => replace))
  const verdict = await run(file)
  if (verdict === 'red') { caught++; console.log(`CAUGHT     ${name}`) }
  else if (verdict === 'pass') { survived++; console.log(`SURVIVED   ${name}`) }
  else { errors++; console.log(`ERROR      ${name}`) }
}
const outboxAfter = outboxListing()
if (outboxAfter !== outboxBefore) { console.log('FAIL: outbox/ changed during the run'); process.exit(1) }
console.log(`\n${M.length} mutations: ${caught} caught, ${survived} survived, ${errors} harness errors, ${notApplied} not applied`)
process.exit(survived + errors + notApplied === 0 ? 0 : 1)
