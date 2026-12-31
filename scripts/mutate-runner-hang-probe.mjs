#!/usr/bin/env node
/**
 * Rule 90 for scripts/runner-hang-probe.mjs: each mutation breaks ONE thing in a copy of the probe and the copy's own --self-test must go red, by a row that failed (a line starting FAIL). An anchor that is
 * missing or not unique applies nothing and is reported by name; a timeout, or a crash before any row ran, is an ERROR and never a catch (a self-test that did not run cannot have caught anything). A row that
 * throws is a FAIL line that says so, and counts: the mutation changed what the code does and the self-test saw it. The unmutated copy must pass first, and passes again at the end (a catch that came from a
 * flake is reported). Every mutation below is declared CAUGHT before the first run. The self-test's own exit code is checked implicitly: a CAUGHT needs exit 1 together with a FAIL line, so a self-test
 * that printed its failures and exited 0 would show as ERROR on every entry.
 *
 * NOT COVERED (Rule 91): the workflow that runs the probe (.github/workflows/runner-hang-probe.yml, checked by the workflow gates and by its first dispatch), the facts the probe reads from a runner (gather()),
 * and the printed table. The copies live outside scripts/ and run from the repository root: the probe reads scripts/check-retired-model-ids.mjs and scripts/mutate-check-retired-model-ids.mjs from there.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/runner-hang-probe.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-runner-hang-probe-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const LIMIT_MS = 240000

const run = (file) => {
  const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: LIMIT_MS, cwd: process.cwd() })
  const out = `${r.stdout || ''}${r.stderr || ''}`
  if (r.error || r.status === null) return { how: 'error', why: r.error ? r.error.message : `signal ${r.signal}`, out }
  const failedRows = out.split('\n').filter((l) => /^FAIL /.test(l))
  if (r.status === 0 && /^OK: \d+ of \d+ rows passed/m.test(out)) return { how: 'pass', out }
  if (r.status === 1 && failedRows.length > 0) return { how: 'red', rows: failedRows.length, first: failedRows[0].replace(/\s+/g, ' ').slice(0, 110), out }
  return { how: 'error', why: `exit ${r.status} with ${failedRows.length} failed rows`, out }
}

const M = [
  // the driver
  ['a hung child is read as stream-open', "hangTimer = setTimeout(() => finish(exitedAt === null ? 'hung' : 'stream-open'), hangMs)", "hangTimer = setTimeout(() => finish('stream-open'), hangMs)"],
  ['the hang timer fires at once', "finish(exitedAt === null ? 'hung' : 'stream-open'), hangMs)", "finish(exitedAt === null ? 'hung' : 'stream-open'), 0)"],
  ['an exit code other than 1 counts as ended', "if (verdictAt !== null && code === 1) finish('ended')", "if (verdictAt !== null) finish('ended')"],
  ['the FAIL lines are never recognised', "if (verdictAt !== null || !/^FAIL /m.test(stderr)) return", "if (verdictAt !== null || !/^NEVER /m.test(stderr)) return"],
  ['no thread snapshot is taken', "const threads = live ? snapshot(child.pid) : null", "const threads = null"],
  ['a hung or stuck child is not killed', "try { child.kill('SIGKILL') } catch (_) {} // catch-ok: the process exited between the decision and the kill", "void 0"],
  ['the descendants of a stuck child are not killed', "for (const k of kids ?? [])", "for (const k of [])"],
  ['the descendants are not recorded', "threads, descendants: kids,", "threads, descendants: null,"],
  ['the end of stderr is not kept', "${text.slice(-400)}`)", "`)"],
  ['the limit still counts after the verdict was seen', "clearTimeout(limitTimer) // from here the hang timer decides", "void 0 // from here the hang timer decides"],
  ['the arm order does not rotate', "arms[(k + round) % arms.length]", "arms[k]"],
  // statistics
  ['Fisher sums the wrong tail', "if (px <= pObs * (1 + 1e-7)) sum += px", "if (px >= pObs * (1 + 1e-7)) sum += px"],
  ['Wilson uses z of 1', "export const wilson = (k, n, z = 1.96) =>", "export const wilson = (k, n, z = 1) =>"],
  ['the interval is over the rounds, not the verdicts read', "hungWilson95: wilson(hung, verdictRead),", "hungWilson95: wilson(hung, n),"],
  ['alpha is 0.5', "export const ALPHA = 0.01", "export const ALPHA = 0.5"],
  ['an anchor that repeats is applied', "if (n !== 1) throw new Error(", "if (n < 1) throw new Error("],
  ['an arm with a tenth of its verdicts is DEGRADED, not INVALID', "return arm.verdictRead >= 0.9 * arm.n ? 'DEGRADED' : 'INVALID'", "return arm.verdictRead >= 0.1 * arm.n ? 'DEGRADED' : 'INVALID'"],
  ['a stream that stayed open is not counted among the verdicts read', "const verdictRead = ended + hung + streamOpen", "const verdictRead = ended + hung"],
  ['lost() counts nothing', "export const lost = (x) => x.n - x.verdictRead", "export const lost = (x) => 0"],
  // the classification
  ['a partial answer exits 0', "settings.roundsCompleted === settings.roundsRequested ? 0 : 3)", "settings.roundsCompleted === settings.roundsRequested ? 0 : 0)"],
  ['a run the time budget stopped early can exit 0', " && settings.roundsCompleted === settings.roundsRequested ? 0 : 3)", " ? 0 : 3)"],
  ['probe() hands the exit code a run that always completed', "return exitCodeFor(arms, art.settings)", "return exitCodeFor(arms, { roundsCompleted: 1, roundsRequested: 1 })"],
  ['two arms that never hung are compared', "if (dv === 'INVALID' || (d.hung === 0 && a.hung === 0)) {", "if (dv === 'INVALID') {"],
  ['an arm that hung more is never HIGHER', "if (higher) rel = p < ALPHA ? 'HIGHER' : 'NO-DETECTED-DIFFERENCE'", "if (false) rel = 'HIGHER'"],
  ['UNDERPOWERED is never given', "rel = fisher(d.hung, d.verdictRead, 0, a.verdictRead) >= ALPHA ? 'UNDERPOWERED' : 'NO-DETECTED-DIFFERENCE'", "rel = 'NO-DETECTED-DIFFERENCE'"],
  ['the test compares the rounds, not the verdicts read', "const p = fisher(d.hung, d.verdictRead, a.hung, a.verdictRead)", "const p = fisher(d.hung, d.n, a.hung, a.n)"],
  ['p is not stored for the arm that was compared', "out.fisherP[a.name] = p\n", "\n"],
  ['the flag arm is never a CONTROL', "if (flagOff && (a.flags ?? []).includes('--no-concurrent-sparkplug')) {", "if (false) {"],
  ['the flag arm is always a CONTROL', "const flagOff = facts?.flags?.['concurrent-sparkplug']?.default === 'off'", "const flagOff = true"],
  ['a default arm that lost runs is NOT-REPRODUCED', "lost(d) > 0 ? 'INCONCLUSIVE' : 'NOT-REPRODUCED'", "false ? 'INCONCLUSIVE' : 'NOT-REPRODUCED'"],
  ['a claim is never re-tested with the lost runs counted against it', "if ((rel === 'HIGHER' || rel === 'REMOVES' || rel === 'LOWERS') && lost(a) + lost(d) > 0) {", "if (false) {"],
  ['the lost runs are counted for the claim, not against it', "const hd = higher ? d.hung + lost(d) : d.hung, ha = higher ? a.hung : a.hung + lost(a)", "const hd = d.hung, ha = a.hung"],
  ['the direction is not re-checked with the lost runs counted', "if (!(pa < ALPHA && (higher ? ha / a.n > hd / d.n : ha / a.n < hd / d.n))) rel = 'INCONCLUSIVE'", "if (!(pa < ALPHA)) rel = 'INCONCLUSIVE'"],
  ['probe() classifies without the node\'s facts', "analysis: classifyArms(arms, facts),", "analysis: classifyArms(arms),"],
  // the preflight, the options, the artifact
  ['a hang in the preflight fails the arm', "if (r.how !== 'ended' && r.how !== 'hung') { notRun.push(", "if (r.how !== 'ended') { notRun.push("],
  ['a failed preflight is accepted', "if (r.how !== 'ended' && r.how !== 'hung') { notRun.push(", "if (false) { notRun.push("],
  ['the preflight is not recorded on the arm', "{ preflight: preflights[d.name] }", "{}"],
  ['a flag the V8 does not list is run anyway', "if (d.needs && !facts.flags[d.needs].known) {", "if (false) {"],
  ['the time budget is ignored', "if (now() - t0 > budgetMs) {", "if (false) {"],
  ['the injected clock is ignored', "const now = deps.now ?? Date.now", "const now = Date.now"],
  ['an artifact left by an earlier run is kept', "rmSync(out, { force: true }) // an artifact left", "void 0 // an artifact left"],
  ['--hang-ms at or above --limit-ms is accepted', "if (!(hangMs > 0) || !(limitMs > hangMs)) throw", "if (false) throw"],
  ['--rounds below 1 is accepted', "if (!Number.isInteger(rounds) || rounds < 1) throw", "if (false) throw"],
  ['--check does not re-derive the analysis', "if (JSON.stringify(again) !== JSON.stringify(art.analysis)) bad.push(", "if (false) bad.push("],
  ['--check does not add up the counts', "if (a.verdictRead !== a.ended + a.hung + a.streamOpen) bad.push(", "if (false) bad.push("],
  ['--check does not re-derive the coverage line', "if (art.coverage !== coverageLine(art)) bad.push(", "if (false) bad.push("],
  ['--check does not re-derive the reading', "if (JSON.stringify(art.reading) !== JSON.stringify(readingLines(art))) bad.push(", "if (false) bad.push("],
  ['--check does not re-derive the interval', "if (JSON.stringify(a.hungWilson95) !== JSON.stringify(wilson(a.hung, a.verdictRead))) bad.push(", "if (false) bad.push("],
  ['--check does not compare the run id', "if (runId !== undefined && art.facts?.runner?.runId !== runId) bad.push(", "if (false) bad.push("],
  ['the facts do not record NODE_OPTIONS', "glibc, nodeOptions: env('NODE_OPTIONS') },", "glibc },"],
  // the text
  ['the coverage line drops what is not covered', "NOT covered: the other 11 children", "covered: the other 11 children"],
  ['the coverage line drops the verdicts read', "${ran.reduce((s, a) => s + a.verdictRead, 0)} verdicts read, ", ""],
  ['the reading drops the early stop', "if (art.settings.roundsCompleted < art.settings.roundsRequested) lines.push(", "if (false) lines.push("],
  ['the reading drops the runs that never printed a verdict', "verdicts read${lostText(d)}", "verdicts read"],
  ['the reading says ON for a flag the V8 does not list', ": !f.known ? \"--concurrent-sparkplug is not listed by this node's V8\"", ": !f.known ? '--concurrent-sparkplug is ON by default on this node'"],
  ['the reading states a cause', "lines.push(!f ? 'the default of --concurrent-sparkplug was not recorded'", "lines.push(!f ? 'the default of --concurrent-sparkplug was not recorded because the mechanism'"],
  ['a rate over no verdict prints as a zero', "if (!(a.verdictRead > 0)) return 'no verdict read'", "if (false) return ''"],
  // ---- added after the mutation-sufficiency review: the arm wiring, the clocks, what an unexpected child leaves, the edges, the defaults and the entry points
  ['the default arm runs the exitCode file', "\n  { name: 'default', flags: [], argv: [...base, f3, '--self-test'] },", "\n  { name: 'default', flags: [], argv: [...base, f3x, '--self-test'] },"],
  ['the exitCode arm runs the plain mutant file', "argv: [...base, f3x, '--self-test'] },", "argv: [...base, f3, '--self-test'] },"],
  ['the flag arm drops the flag from its argv', "argv: ['--no-concurrent-sparkplug', ...base, f3, '--self-test'], needs:", "argv: [...base, f3, '--self-test'], needs:"],
  ['the flag arm passes a different flag', "argv: ['--no-concurrent-sparkplug', ...base, f3, '--self-test'], needs:", "argv: ['--no-sparkplug', ...base, f3, '--self-test'], needs:"],
  ['the flag arm is labelled without its flag', "{ name: 'no-concurrent-sparkplug', flags: ['--no-concurrent-sparkplug'], argv: ['--no-concurrent-sparkplug', ...base,", "{ name: 'no-concurrent-sparkplug', flags: [], argv: ['--no-concurrent-sparkplug', ...base,"],
  ['the arms are written from the exit variant only', "\n  writeFileSync(f3, m3); writeFileSync(f3x, m3x)\n", "\n  writeFileSync(f3, m3x); writeFileSync(f3x, m3x)\n"],
  ['the first-position counter counts the last place', "first[order[0].name]++", "first[order[order.length - 1].name]++"],
  ['the first-position counter counts the second place', "first[order[0].name]++", "first[order[1].name]++"],
  ['the rotation modulus is fixed at 3', "arms[(k + round) % arms.length]", "arms[(k + round) % 3]"],
  ['the probe orders the arms that failed their preflight too', "const order = armOrder(live, round)", "const order = armOrder(defs, round)"],
  ['the loop does not stop when no arm is live', "round < rounds && live.length;", "round < rounds;"],
  ['the main loop swaps the hang and limit times', "records[d.name].push(await runOne(d.argv, { hangMs, limitMs }))", "records[d.name].push(await runOne(d.argv, { hangMs: limitMs, limitMs: hangMs }))"],
  ['the exit time is measured from the start', "Math.max(0, (exitedAt ?? now) - verdictAt)", "Math.max(0, (exitedAt ?? now) - t0)"],
  ['the exit time is measured to the close', "Math.max(0, (exitedAt ?? now) - verdictAt)", "Math.max(0, now - verdictAt)"],
  ['the verdict time has its sign flipped', "verdictMs: verdictAt === null ? null : verdictAt - t0,", "verdictMs: verdictAt === null ? null : t0 - verdictAt,"],
  ['an unexpected child loses its signal', "finish('unexpected', { code, signal })", "finish('unexpected', { code })"],
  ['the samples lose the signal', "({ how: r.how, code: r.code, signal: r.signal, stderrHead: r.stderrHead,", "({ how: r.how, code: r.code, stderrHead: r.stderrHead,"],
  ['a stuck child loses its stderr', "how === 'unexpected' || how === 'stuck-before-verdict' ? headTail(stderr) : undefined", "how === 'unexpected' ? headTail(stderr) : undefined"],
  ['a long stderr is kept whole', "(text.length <= 600 ? text :", "(true ? text :"],
  ['the FAIL line regexp loses its line anchors flag', "/^FAIL /m.test(stderr)", "/^FAIL /.test(stderr)"],
  ['the FAIL line regexp loses its start anchor', "/^FAIL /m.test(stderr)", "/FAIL /m.test(stderr)"],
  ['the FAIL line regexp loses its space', "/^FAIL /m.test(stderr)", "/^FAIL/m.test(stderr)"],
  ['the limit timer is not cleared', "clearTimeout(hangTimer); clearTimeout(limitTimer)", "clearTimeout(hangTimer)"],
  ['the hang timer is not cleared', "clearTimeout(hangTimer); clearTimeout(limitTimer)", "clearTimeout(limitTimer)"],
  ['the thread snapshot is taken after the kill', "const threads = live ? snapshot(child.pid) : null", "const threads = live ? (() => { try { child.kill('SIGKILL') } catch (_) {} return snapshot(child.pid) })() : null"],
  ['the wait channel reads the thread name', "wchan: read('wchan') }", "wchan: read('comm') }"],
  ['a stream-open record adds a latency', "const lat = records.filter((r) => r.how === 'ended')", "const lat = records.filter((r) => r.how === 'ended' || r.how === 'stream-open')"],
  ['the quantile rounds up', "Math.floor(p * lat.length)", "Math.ceil(p * lat.length)"],
  ['the latency maximum is the minimum', "max: lat.length ? lat[lat.length - 1] : null", "max: lat.length ? lat[0] : null"],
  ['the latencies are sorted descending', ".sort((a, b) => a - b)", ".sort((a, b) => b - a)"],
  ['hungThreads keeps three records', ".slice(0, 5).map((r) => ({ verdictMs: r.verdictMs,", ".slice(0, 3).map((r) => ({ verdictMs: r.verdictMs,"],
  ['hungThreads lists the ended records', "hungThreads: records.filter((r) => r.how === 'hung')", "hungThreads: records.filter((r) => r.how === 'ended')"],
  ['the DEGRADED boundary is exclusive', "return arm.verdictRead >= 0.9 * arm.n ? 'DEGRADED' : 'INVALID'", "return arm.verdictRead > 0.9 * arm.n ? 'DEGRADED' : 'INVALID'"],
  ['an invalid default is not reported as such', "default: dv === 'INVALID' ? 'INVALID' : d.hung > 0", "default: false ? 'INVALID' : d.hung > 0"],
  ['REPRODUCED needs two hangs', "d.hung > 0 ? 'REPRODUCED'", "d.hung > 1 ? 'REPRODUCED'"],
  ['an arm with one hang REMOVES', "a.hung === 0 ? 'REMOVES' : 'LOWERS'", "a.hung <= 1 ? 'REMOVES' : 'LOWERS'"],
  ['an invalid default is compared anyway', "if (dv === 'INVALID' || (d.hung === 0 && a.hung === 0)) {", "if (d.hung === 0 && a.hung === 0) {"],
  ['alpha is 0.012', "export const ALPHA = 0.01", "export const ALPHA = 0.012"],
  ['the interval is over the ended count', "hungWilson95: wilson(hung, verdictRead),", "hungWilson95: wilson(ended, verdictRead),"],
  ['the default hang time is 1 s', "hangMs: 10000, limitMs: 60000, budgetS: 2000,", "hangMs: 1000, limitMs: 60000, budgetS: 2000,"],
  ['the default limit time is 6 s', "hangMs: 10000, limitMs: 60000, budgetS: 2000,", "hangMs: 10000, limitMs: 6000, budgetS: 2000,"],
  ['the default budget is 15 s', "hangMs: 10000, limitMs: 60000, budgetS: 2000,", "hangMs: 10000, limitMs: 60000, budgetS: 15,"],
  ['the default budget is past the job timeout', "hangMs: 10000, limitMs: 60000, budgetS: 2000,", "hangMs: 10000, limitMs: 60000, budgetS: 2600,"],
  ['the default rounds are 3', "export const DEFAULTS = { rounds: 300,", "export const DEFAULTS = { rounds: 3,"],
  ['the default artifact path is another file', "out: 'outbox/runner-hang-probe-latest.json' }", "out: 'outbox/runner-hang-probe.json' }"],
  ['the rounds requested are one more than asked', "settings: { roundsRequested: rounds,", "settings: { roundsRequested: rounds + 1,"],
  ['the probe exit code is dropped in main', "else probe(argv).then(done,", "else probe(argv).then(() => done(0),"],
  ['the check exit code is dropped in main', "done(checkArtifact(arg(argv, '--check'), arg(argv, '--run-id', undefined)))", "{ checkArtifact(arg(argv, '--check'), arg(argv, '--run-id', undefined)); done(0) }"],
  ['--check does not compare n with the rounds completed', "if (a.n !== art.settings.roundsCompleted) bad.push(", "if (false) bad.push("],
  ['--check does not add up n', "if (a.n !== a.verdictRead + a.stuck + a.unexpected + a.errors) bad.push(", "if (false) bad.push("],
  ['--check does not look at the schema', "if (art.schema !== SCHEMA) bad.push(", "if (false) bad.push("],
  ['--check checks the arms that did not run too', "    if (a.status !== 'RAN') continue\n", "\n"],
  ['the coverage counts every arm as having run', "${ran.length} of ${art.arms.length} arms ran", "${art.arms.length} of ${art.arms.length} arms ran"],
  ['the coverage takes the rounds from the request', "${art.settings.roundsCompleted} of ${art.settings.roundsRequested} rounds each", "${art.settings.roundsRequested} of ${art.settings.roundsRequested} rounds each"],
  ['the reading prints the lower bound as the upper', "the 95% upper bound on its rate is ${(d.hungWilson95[1] * 100)", "the 95% upper bound on its rate is ${(d.hungWilson95[0] * 100)"],
  ['the facts take the V8 version from node', "v8: process.versions.v8,", "v8: process.versions.node,"],
  ['the facts say one core', "cpusSeen: cpus().length,", "cpusSeen: 1,"],
  ['no descendant is ever found', "for (let grew = true; grew;) {\n    grew = false\n    for (const x of all) if (!mine.has(x.pid) && mine.has(x.ppid))", "for (let grew = false; grew;) {\n    grew = false\n    for (const x of all) if (!mine.has(x.pid) && mine.has(x.ppid))"],
  ['the closure stops after one pass', "for (let grew = true; grew;) {\n    grew = false\n    for (const x of all) if (!mine.has(x.pid) && mine.has(x.ppid))", "for (let grew = true, once = 0; grew && once++ < 1;) {\n    grew = false\n    for (const x of all) if (!mine.has(x.pid) && mine.has(x.ppid))"],
  // the arms' files
  ['the harness argv needle has no flag', "harness.includes(\"['--no-concurrent-sparkplug', '--report-on-signal'", "harness.includes(\"['--report-on-signal'"],
  ['the report flags are dropped', "export const REPORT_FLAGS = (folder) => ['--report-on-signal', '--report-signal=SIGUSR2', `--report-directory=${folder}`]", "export const REPORT_FLAGS = (folder) => []"],
  ['the exit variant does not return', "export const ANCHOR_EXIT = [\"process.exit(1) }\", \"process.exitCode = 1; return }\"]", "export const ANCHOR_EXIT = [\"process.exit(1) }\", \"process.exitCode = 1 }\"]"],
  ['the mutant is a different one', "export const ANCHOR_HIT = [\"if (line.includes(r.id)) hits.push(\", \"if (false) hits.push(\"]", "export const ANCHOR_HIT = [\"if (line.includes(r.id)) hits.push(\", \"if (true) hits.push(\"]"],
]

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null
const baseFile = join(dir, 'clean.mjs'); writeFileSync(baseFile, src)
const b = run(baseFile)
if (b.how !== 'pass') { console.log(`FAIL: the self-test is not green on an unmutated copy (${b.how}${b.why ? `: ${b.why}` : ''}).\n${b.out.split('\n').filter((l) => /^FAIL /.test(l)).join('\n')}`); process.exit(1) }
console.log('baseline: the self-test passes on an unmutated copy\n')

let caught = 0, bad = 0
let selected = 0
for (const [i, [name, from, to]] of M.entries()) {
  if (only && !name.includes(only)) continue
  selected++
  const n = src.split(from).length - 1
  if (n !== 1) { console.log(`NOT APPLIED  ${name}  (anchor found ${n} times)`); bad++; continue }
  if (from === to) { console.log(`NOT APPLIED  ${name}  (the replacement equals the anchor)`); bad++; continue }
  const f = join(dir, `m${i}.mjs`); writeFileSync(f, src.replace(from, () => to))
  const r = run(f)
  if (r.how === 'red') { console.log(`CAUGHT       ${name}  (${r.rows} row${r.rows === 1 ? '' : 's'} red; first: ${r.first})`); caught++ }
  else { console.log(`${r.how === 'pass' ? 'NOT CAUGHT  ' : 'ERROR       '} ${name}${r.why ? `  (${r.why})` : ''}`); bad++ }
}
const b2 = run(baseFile)
if (b2.how !== 'pass') { console.log(`FAIL: the unmutated copy is not green at the end (${b2.how}${b2.why ? `: ${b2.why}` : ''}): a catch above may be a flake.`); bad++ }
else console.log('\nbaseline again: the self-test passes on the unmutated copy after the last mutation')
if (only && selected === 0) { console.log(`NOT APPLIED  --only ${JSON.stringify(only)} matches no mutation`); bad++ }
console.log(`\n${only ? `${selected} of ${M.length} mutations (only those whose name has ${JSON.stringify(only)})` : `${M.length} mutations`}: ${caught} caught, ${bad} not caught, not applied or errored`)
process.exitCode = bad === 0 ? 0 : 1
