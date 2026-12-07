#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-retired-model-ids.mjs: each mutation breaks ONE thing in a copy and the copy's own --self-test must go red (exit 1 with a FAIL line). An anchor that is
 * missing or not unique applies nothing and fails the harness by name; a crash or timeout is a harness error, not a catch. Every mutation below is declared CAUGHT before the first run.
 * NOT COVERED (Rule 91): the node_modules/.git skip (no fixture has one), and the latin1 read (no fixture holds a byte above 0x7f).
 * The copies live outside scripts/ and run from the repository root: their self-test reads src/index.js and runs the copy itself (argv[1]) as the command.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/check-retired-model-ids.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-retired-ids-'))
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
  ['workers/ is not scanned', "export const SCANNED = ['src', 'workers']", "export const SCANNED = ['src']"],
  ['src/ is not scanned', "export const SCANNED = ['src', 'workers']", "export const SCANNED = ['workers']"],
  ['a different id is looked for', "{ id: 'claude-sonnet-4-20250514', retired:", "{ id: 'claude-sonnet-4-20250515', retired:"],
  ['a hit is never recorded', "if (line.includes(r.id)) hits.push(", "if (false) hits.push("],
  ['a prefix match counts', "if (line.includes(r.id)) hits.push(", "if (line.includes(r.id.slice(0, 7))) hits.push("],
  ['the line number is zero-based', "${relative(root, f)}:${i + 1}  ${r.id}", "${relative(root, f)}:${i}  ${r.id}"],
  ['the path is not made relative', "${relative(root, f)}:${i + 1}", "${f}:${i + 1}"],
  ['the command always exits 0', "process.exit(hits.length ? 1 : 0)", "process.exit(0)"],
  ['the command always exits 1', "process.exit(hits.length ? 1 : 0)", "process.exit(1)"],
  ['the command does not print the sites', "for (const h of hits) console.log('  ' + h)", ""],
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
