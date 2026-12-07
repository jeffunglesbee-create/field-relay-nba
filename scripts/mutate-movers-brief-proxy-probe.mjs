#!/usr/bin/env node
/**
 * Rule 90 for scripts/movers-brief-proxy-probe.mjs: each mutation breaks ONE thing in a copy and the copy's own --self-test must go red (exit 1 with a FAIL line). An anchor that is missing or
 * not unique applies nothing and fails the harness by name; a crash or timeout is a harness error, not a catch. Every mutation is declared CAUGHT before the first run.
 * NOT COVERED (Rule 91): main() (the network call, the printing, the exit on a missing secret): nothing here talks to the proxy; movers-brief-proxy-probe.yml does, on a runner.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/movers-brief-proxy-probe.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-movers-probe-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const run = (file) => new Promise((resolve) => {
  execFile(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 120000 }, (err, stdout, stderr) => {
    if (err === null) { resolve('pass'); return }
    resolve(err.code === 1 && /^FAIL /m.test(String(stderr)) ? 'red' : 'error')
  })
})
const clean = join(dir, 'clean.mjs'); writeFileSync(clean, src)
const [a, b] = await Promise.all([run(SRC), run(clean)])
if (a !== 'pass' || b !== 'pass') { console.log(`FAIL: the self-test is not green on clean source (source: ${a}, copy: ${b}).`); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy\n')

const M = [
  ['the default model is any Gemini', "export const DEFAULT_MODEL = /^gemini-3\\.1-flash-lite/", "export const DEFAULT_MODEL = /^gemini/"],
  ['the default model is anything that answered', "model && DEFAULT_MODEL.test(model) ? 'ANSWERED-BY-DEFAULT' : 'ANSWERED-OTHER-MODEL'", "'ANSWERED-BY-DEFAULT'"],
  ['the length floor is zero', "export const MIN_TEXT = 50 ", "export const MIN_TEXT = 0 "],
  ['the boundary is off by one (>= instead of >)', "if (text.length <= MIN_TEXT) return", "if (text.length < MIN_TEXT) return"],
  ['only a 500 is not answered', "if (status !== 200) return", "if (status >= 500) return"],
  ['any block counts as prose', "filter(c => c && c.type === 'text')", "filter(c => c)"],
  ['a fallback answer exits 0', "verdict === 'ANSWERED-OTHER-MODEL' ? 3 : 1", "verdict === 'ANSWERED-OTHER-MODEL' ? 0 : 1"],
  ['a short answer exits 0', "verdict === 'ANSWERED-BY-DEFAULT' ? 0 : verdict", "verdict === 'ANSWERED-BY-DEFAULT' || verdict === 'TOO-SHORT' ? 0 : verdict"],
  ['the probe builds its own body, not the call site\'s', "return { prompt, body: lib.moversBriefProxyBody(prompt) }", "return { prompt, body: { ...lib.moversBriefProxyBody(prompt), max_tokens: 1 } }"],
  ['the fixture is the same on every run', "generatedAt: stamp }", "generatedAt: 'fixed' }"],
  ['no team played today', "computeMovers(prev, curr, new Set(['Brazil', 'Argentina']))", "computeMovers(prev, curr, new Set())"],
]
let caught = 0, bad = 0
for (const [name, from, to] of M) {
  const n = src.split(from).length - 1
  if (n !== 1) { console.log(`NOT APPLIED  ${name}  (anchor found ${n} times)`); bad++; continue }
  const f = join(dir, `m${caught + bad}.mjs`); writeFileSync(f, src.replace(from, to))
  const r = await run(f)
  if (r === 'red') { console.log(`CAUGHT       ${name}`); caught++ } else { console.log(`${r === 'pass' ? 'NOT CAUGHT  ' : 'ERROR       '} ${name}`); bad++ }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${bad} not caught, not applied or errored`)
process.exit(bad === 0 ? 0 : 1)
