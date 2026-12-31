#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-retired-model-ids.mjs: each mutation breaks ONE thing in a copy and the copy's own --self-test must go red (exit 1 with a FAIL line). An anchor that is
 * missing or not unique applies nothing and fails the harness by name; a crash, or a timeout with NO verdict printed, is a harness error, not a catch. A self-test that has printed its
 * verdict and does not end is read by that verdict, with a NOTE (scripts/child-verdict.mjs; owner, 2026-12-29: "Yes" to "Should a hung check child count by the verdict it printed?").
 * Every mutation below is declared CAUGHT before the first run.
 * NOT COVERED (Rule 91): the node_modules/.git skip (no fixture has one), and the latin1 read (no fixture holds a byte above 0x7f). A baseline run that prints "ok" and does not end is read as a
 * pass, with a NOTE: a broken baseline prints FAIL lines, which are read as red, so it cannot hide behind a hang. The reading of a hung child is proved on test doubles by
 * scripts/check-child-verdict.mjs (K8) and outbox/child-verdict-doubles-2026-12-30.out. One real hang of this harness's child has been read since, on the runner (Repo guards run 52615245413,
 * 2026-12-29 21:31Z, outbox/cc-session-2026-12-29-child-verdict.md section 10b): it printed its FAIL lines, did not end, and was read by them.
 * The copies live outside scripts/ and run from the repository root: their self-test reads src/index.js and runs the copy itself (argv[1]) as the command.
 * EVERY CHILD RUNS WITH --no-concurrent-sparkplug, first in its argv (owner, 2026-12-31: "Yes to no concurrent sparkplug", to "Should I put --no-concurrent-sparkplug on the real harness's children in guards.yml and count hangs?").
 * The hang this file reads (a child that printed its verdict and does not end, always the mutant 'a hit is never recorded' so far) was, locally, a V8 worker inside a concurrent Sparkplug compile (gdb, 4 of 4;
 * that the runner's is the same is not established); Node 24.24.0 has the flag on and Node 22.24.0 off (scripts/runner-hang-probe.mjs, scripts/runner-harness-probe.mjs, outbox/cc-session-2026-12-29-child-verdict.md sections 12, 13, 15, 17). On the runner: 6 of 1,000 default-arm
 * runs hung and 0 of 1,000 with the flag (Fisher p = 0.031, not the 0.01 that was set, so the probe did not show it); in the guards and deploy runs themselves 5 of 53 unflagged runs hung (outbox/harness-hang-count-control-2026-12-31.json, read by scripts/harness-hang-count.mjs).
 * NODE_OPTIONS refuses the flag (exit 9), so the argv is the only place. The grandchildren the self-test starts run on default V8 flags. docs/CC-CMD-2026-12-31-retired-harness-child-flag.md holds the test that
 * decides whether it worked: scripts/harness-hang-count.mjs counts the NOTE line of every guards and deploy run after this change against the runs before it.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { runChild, retiredIdsVerdict, dumpProcess, procList } from './child-verdict.mjs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/check-retired-model-ids.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-retired-ids-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const LIMIT_MS = 120000
// A hung self-test is reported before it is killed, whether or not it had printed its verdict. Twice on 2026-12-27 (13:48 and 19:16 UTC, on the runner) the mutant 'a prefix match counts'
// ran into the 120 s limit and the harness printed only ERROR; 600 runs of the same mutant in a session container did not hang. So the next hang says what the process had written,
// what its threads and children were doing, and whether its event loop still answered. Linux only for the /proc lines.
// Node writes a report on a signal only from its event loop, so a missing one says the main thread was busy or blocked.
const report = (folder) => {
  const name = procList(folder).find((n) => n.endsWith('.json'))
  if (!name) return '    no report on signal: the main thread was busy or blocked'
  try {
    const r = JSON.parse(readFileSync(join(folder, name), 'utf8'))
    return `    report on signal: the event loop was free; active handles: ${(r.libuv ?? []).filter((h) => h.is_active).map((h) => h.type).join(', ') || 'none'}`
  } catch (e) { return `    the report on signal could not be read: ${e.message}` }
}
const diagnose = (folder, file, label) => async ({ child, stdout, stderr, exited, afterVerdict, waitedMs }) => {
  console.log(`  HUNG  ${label} (${file.split('/').pop()}) after ${waitedMs} ms, ${afterVerdict ? 'its verdict printed' : 'no verdict printed'}: ${exited ? `the process had exited (code ${child.exitCode}, signal ${child.signalCode}) and a stream was still open` : 'the process had not exited'}`)
  console.log(`    wrote ${stdout.length} bytes to stdout and ${stderr.length} to stderr\n    stderr starts: ${JSON.stringify(stderr.slice(0, 300))}`)
  const { lines, others } = dumpProcess(child)
  for (const l of lines) console.log(l)
  if (!exited) { child.kill('SIGUSR2'); await new Promise((r) => setTimeout(r, 3000)); console.log(report(folder)) }
  for (const c of others) {
    try { process.kill(c.pid, 'SIGKILL') } catch (_) {} // catch-ok: the process exited between the listing and the kill
  }
}
// A self-test that has printed its verdict and does not end is read by that verdict, with a NOTE. One that printed no verdict stays a HUNG error, never a catch; an 'ok' that does not
// end is NOT CAUGHT, as it would have been; a process that exited is read by its real exit status, whatever it printed.
let ran = 0
const byVerdict = []
const run = async (file, label) => {
  const folder = mkdtempSync(join(dir, 'report-'))
  const name = file.split('/').pop()
  ran++
  const r = await runChild(process.execPath, ['--no-concurrent-sparkplug', '--report-on-signal', '--report-signal=SIGUSR2', `--report-directory=${folder}`, file, '--self-test'], { timeoutMs: LIMIT_MS, verdictOf: retiredIdsVerdict, onTimeout: diagnose(folder, file, label) })
  const wrote = () => `    wrote ${r.stdout.length} bytes to stdout and ${r.stderr.length} to stderr; a FAIL line: ${/^FAIL /m.test(r.stderr) ? 'yes' : 'no'}\n    stderr starts: ${JSON.stringify(r.stderr.slice(0, 300))}`
  if (r.how === 'exit') {
    if (r.status === 0) return 'pass'
    if (r.status === 1 && /^FAIL /m.test(r.stderr)) return 'red'
    console.log(`  ERROR ${label} (${name}): exit code ${r.status}, signal ${r.signal}\n${wrote()}`)
    return 'error'
  }
  if (r.how === 'verdict') {
    byVerdict.push(label)
    console.log(`  NOTE  ${label} (${name}): the self-test printed its verdict (${r.status === 0 ? 'ok' : 'a FAIL line'}) and did not end; it was killed after ${r.ms} ms and read by that verdict`)
    return r.status === 0 ? 'pass' : 'red'
  }
  if (r.how === 'error') console.log(`  ERROR ${label} (${name}): could not be started or read: ${r.error && r.error.message}`)
  return 'error'
}
// How many runs were read by their verdict, always printed (Rule 91), and as a workflow annotation when there were any.
const note = () => {
  console.log(`NOTE: ${byVerdict.length} of ${ran} self-test runs were read by their verdict and not by their exit${byVerdict.length ? ` (${byVerdict.join('; ')})` : ''}`)
  if (byVerdict.length) console.log(`::warning::mutate-check-retired-model-ids: ${byVerdict.length} of ${ran} self-test runs printed their verdict and did not end; each was read by its verdict (scripts/child-verdict.mjs, owner 2026-12-29)`)
}
const clean = join(dir, 'clean.mjs'); writeFileSync(clean, src)
const [a, b] = await Promise.all([run(SRC, 'baseline: the source'), run(clean, 'baseline: an unmutated copy')])
if (a !== 'pass' || b !== 'pass') { console.log(`FAIL: the self-test is not green on clean source (source: ${a}, copy: ${b}).`); note(); process.exit(1) }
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
  const r = await run(f, name)
  if (r === 'red') { console.log(`CAUGHT       ${name}`); caught++ } else { console.log(`${r === 'pass' ? 'NOT CAUGHT  ' : 'ERROR       '} ${name}`); bad++ }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${bad} not caught, not applied or errored`)
note()
process.exit(bad === 0 ? 0 : 1)
