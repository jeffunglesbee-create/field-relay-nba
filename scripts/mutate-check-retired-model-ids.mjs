#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-retired-model-ids.mjs: each mutation breaks ONE thing in a copy and the copy's own --self-test must go red (exit 1 with a FAIL line). An anchor that is
 * missing or not unique applies nothing and fails the harness by name; a crash or timeout is a harness error, not a catch. Every mutation below is declared CAUGHT before the first run.
 * NOT COVERED (Rule 91): the node_modules/.git skip (no fixture has one), and the latin1 read (no fixture holds a byte above 0x7f).
 * The copies live outside scripts/ and run from the repository root: their self-test reads src/index.js and runs the copy itself (argv[1]) as the command.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync, readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/check-retired-model-ids.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-retired-ids-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const LIMIT_MS = 120000
// A hung self-test is reported before it is killed. Twice on 2026-12-27 (13:48 and 19:16 UTC, on the runner) the mutant 'a prefix match counts' ran into the 120 s limit and
// the harness printed only ERROR; 600 runs of the same mutant in a session container did not hang. So the next hang says what the process had written, what its threads and
// children were doing, and whether its event loop still answered. Linux only for the /proc lines; the verdicts are what they were.
const text = (p) => { try { return readFileSync(p, 'latin1').trim() } catch (_) { return '' } }
const list = (p) => { try { return readdirSync(p) } catch (_) { return [] } }
const stateOf = (stat) => stat.slice(stat.lastIndexOf(')') + 2).split(' ') // [state, ppid, ...]
const related = (pid, file) => list('/proc').filter((n) => /^\d+$/.test(n) && Number(n) !== pid && Number(n) !== process.pid)
  .map((n) => ({ pid: Number(n), stat: text(`/proc/${n}/stat`), cmd: text(`/proc/${n}/cmdline`).split('\0').join(' ').trim() }))
  .filter((c) => c.stat && (Number(stateOf(c.stat)[1]) === pid || c.cmd.includes(file)))
// Node writes a report on a signal only from its event loop, so a missing one says the main thread was busy or blocked.
const report = (folder) => {
  const name = list(folder).find((n) => n.endsWith('.json'))
  if (!name) return '    no report on signal: the main thread was busy or blocked'
  try {
    const r = JSON.parse(readFileSync(join(folder, name), 'utf8'))
    return `    report on signal: the event loop was free; active handles: ${(r.libuv ?? []).filter((h) => h.is_active).map((h) => h.type).join(', ') || 'none'}`
  } catch (e) { return `    the report on signal could not be read: ${e.message}` }
}
const run = (file) => new Promise((resolve) => {
  const folder = mkdtempSync(join(dir, 'report-'))
  const child = spawn(process.execPath, ['--report-on-signal', '--report-signal=SIGUSR2', `--report-directory=${folder}`, file, '--self-test'], { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = '', errText = '', exit = null, hung = false
  child.stdout.on('data', (d) => { out += d })
  child.stderr.on('data', (d) => { errText += d })
  const wrote = () => `    wrote ${out.length} bytes to stdout and ${errText.length} to stderr; a FAIL line: ${/^FAIL /m.test(errText) ? 'yes' : 'no'}\n    stderr starts: ${JSON.stringify(errText.slice(0, 300))}`
  const finish = (verdict) => { clearTimeout(timer); resolve(verdict) }
  const timer = setTimeout(async () => {
    hung = true
    console.log(`  HUNG  ${file.split('/').pop()} after ${LIMIT_MS} ms: ${exit ? `the process had exited (code ${exit.code}, signal ${exit.signal}) and a stream was still open` : 'the process had not exited'}`)
    console.log(wrote())
    for (const t of list(`/proc/${child.pid}/task`)) {
      const stat = text(`/proc/${child.pid}/task/${t}/stat`)
      if (stat) console.log(`    thread ${t} ${stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')'))} state ${stateOf(stat)[0]} waiting in ${text(`/proc/${child.pid}/task/${t}/wchan`) || '?'}`)
    }
    const others = related(child.pid, file)
    for (const c of others) console.log(`    process ${c.pid} state ${stateOf(c.stat)[0]} ${c.cmd.slice(0, 160)}`)
    if (!exit) { child.kill('SIGUSR2'); await new Promise((r) => setTimeout(r, 3000)); console.log(report(folder)) }
    for (const c of others) {
      try { process.kill(c.pid, 'SIGKILL') } catch (_) {} // catch-ok: the process exited between the listing and the kill
    }
    child.kill('SIGKILL'); child.stdout.destroy(); child.stderr.destroy()
    finish('error')
  }, LIMIT_MS)
  child.on('exit', (code, signal) => { exit = { code, signal } })
  child.on('close', (code, signal) => {
    if (hung) return
    if (code === 0) { finish('pass'); return }
    if (code === 1 && /^FAIL /m.test(errText)) { finish('red'); return }
    console.log(`  ERROR ${file.split('/').pop()}: exit code ${code}, signal ${signal}\n${wrote()}`)
    finish('error')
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
