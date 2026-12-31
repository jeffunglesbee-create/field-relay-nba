#!/usr/bin/env node
/**
 * Does the retired-id harness's hanging child hang on a GitHub runner, and what removes the hang?
 *
 * WHY. 36 'HUNG' lines in 92 Repo guards and Deploy RELAY Worker runs (2026-12-28 to 12-30) were analysed on 2026-12-30 (outbox/cc-session-2026-12-29-child-verdict.md section 12). Locally the
 * retired-id child 'a hit is never recorded' (m3) prints its FAIL lines and does not end on Node 24.24.0 (46 of 3,200 runs) and did not hang on Node 22.24.0 (0 of about 2,300); a debugger shows the main
 * thread in process.exit(1) joining a V8 worker that is inside a concurrent Sparkplug compile; the hang is gone with --no-concurrent-sparkplug and with process.exitCode in place of process.exit(1).
 * Nothing is known about the RUNNER: no log prints its Node, V8, core count or kernel, and neither guards.yml nor deploy.yml pins Node. This probe asks the runner, in one run. Owner, 2026-12-30:
 * "Yes", to "Should I add one dispatch-only workflow that prints the runner's Node, V8, core count and kernel, then runs m3 300 times in each of three arms (default, --no-concurrent-sparkplug, process.exitCode)?".
 *
 * WHAT IT DOES.
 *   1. Prints the facts: which node is on PATH, its version and V8, the default of --concurrent-sparkplug, cores, cgroup limit, kernel, glibc, image.
 *   2. Builds the child of scripts/mutate-check-retired-model-ids.mjs ('a hit is never recorded': a copy of scripts/check-retired-model-ids.mjs outside scripts/, run from the repository root with
 *      --self-test and the harness's own --report-on-signal flags; the harness's child carries the V8 flag since 2026-12-31, and this probe's default arm is that child without it), plus one variant that ends with process.exitCode = 1 instead of process.exit(1).
 *   3. Runs three arms, ROUNDS times each, serially, in rotated order, so that every arm sees the same load and every position equally often (a baseline that drifts between batches, 2 to 10 percent
 *      measured locally on 2026-12-30, makes only same-round comparisons valid):
 *        default                   the child as the harness ran it until 2026-12-31: the report flags, no V8 flag
 *        no-concurrent-sparkplug   the same, with the V8 flag that removes the local hang: the child as the harness runs it since 2026-12-31
 *        exitCode                  the same file with process.exitCode = 1; return in place of process.exit(1)
 *   4. HUNG means what the harness means (scripts/child-verdict.mjs): the FAIL lines were printed and the process is still alive 10 s later. A child that printed nothing and does not end, one that
 *      ended with another code, a flag the V8 refuses (exit 9) and a spawn error are counted on their own lines and are never read as 'did not hang'.
 *
 * PREMISES (Rule 100), each with the one command that would refute it:
 *   - 'the arms differ only in what they claim to differ in': the two variants are the source with one anchor each, asserted unique and applied (build()), and each arm's preflight run must end with
 *     exit 1 and a FAIL line. Refuted by: node scripts/runner-hang-probe.mjs --self-test (the anchor rows and the real-arm rows).
 *   - 'a V8 that does not know the flag is not read as a removal': the flag is looked up in node --v8-options before the arm is built and a refused flag is a PREFLIGHT-FAILED arm. Refuted by the self-test rows that inject an unknown flag and a refused one into probe().
 *   - 'a zero is not a gap': every arm prints k of N where N is the number of runs whose verdict was read, and an arm with fewer is DEGRADED or INVALID. A DEGRADED arm never reads NOT-REPRODUCED, and a
 *     removal that would not survive counting its lost runs against it reads INCONCLUSIVE.
 *   - 'a preflight is not a filter on the thing measured': the preflight asks only that the arm printed its FAIL lines, so a child that hangs there is the same measurement as one that hangs later (it is
 *     recorded on the arm and kept out of the counts, whatever it did). Refuted by the self-test row in which the default arm hangs in its preflight.
 *
 * NOT COVERED (Rule 91). ONE runner VM at ONE time; ONE of the twelve children of the retired-id harness, run ALONE (the real harness runs it fourth, after two parallel baselines and three mutants; locally
 * no difference was detected, 5 of 40 inside against 20 of 260 outside, p=0.35, which does not exclude a difference of three times); not the score harness's 165 children; not concurrency; not the other VMs
 * the 92 logged jobs ran on; not other hours; not a cause (the probe records thread names and states of a hung child, not stacks); the two spawnSync grandchildren of the child run on default V8 flags in
 * every arm. The two arms are each tested against the default at alpha 0.01 without adjustment, and never against each other. A runner that shows NO hang in the default arm says only that this child
 * did not hang on this VM in this many runs.
 *
 *   node scripts/runner-hang-probe.mjs                  the probe (a runner; writes outbox/runner-hang-probe-latest.json after deleting the old one; exit 0 every arm read every verdict of every round
 *                                                       asked for, 3 an honest partial answer: a degraded, invalid or missing arm, or a run the time budget stopped early)
 *   node scripts/runner-hang-probe.mjs --rounds 300 --hang-ms 10000 --limit-ms 60000 --budget-s 2000 --out FILE
 *   node scripts/runner-hang-probe.mjs --self-test      the classifier, the statistics and the driver on test doubles, and the real arms once each
 *   node scripts/runner-hang-probe.mjs --check FILE [--run-id ID]   re-derive an artifact's counts, analysis, interval, coverage line and reading from its own counts (and, with --run-id, that this run wrote it)
 */
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir, cpus, availableParallelism, platform, arch, release, loadavg, totalmem } from 'node:os'
import { pathToFileURL, fileURLToPath } from 'node:url'

export const SRC = 'scripts/check-retired-model-ids.mjs'
export const SCHEMA = 'field.runner-hang-probe.v1'
// The mutant 'a hit is never recorded' of scripts/mutate-check-retired-model-ids.mjs, and the one change that gives the exitCode arm.
export const ANCHOR_HIT = ["if (line.includes(r.id)) hits.push(", "if (false) hits.push("]
export const ANCHOR_EXIT = ["process.exit(1) }", "process.exitCode = 1; return }"]
export const REPORT_FLAGS = (folder) => ['--report-on-signal', '--report-signal=SIGUSR2', `--report-directory=${folder}`]
export const ALPHA = 0.01

// ------------------------------------------------------------------ the arms' files

/** Replace `from` by `to` in `text`, once. The anchor must occur exactly once: a missing or repeated one applies nothing, or the wrong thing, and is an error by name (Rule 90). */
export const applyOnce = (text, [from, to], label) => {
  const n = text.split(from).length - 1
  if (n !== 1) throw new Error(`anchor for ${label} found ${n} times in the source (want exactly 1): ${JSON.stringify(from)}`)
  return text.replace(from, () => to)
}

/** The two child files, from the source of the check. `m3` is the mutant, `m3x` the same with the exitCode ending. Throws when an anchor is not unique or the result equals its input. */
export const build = (src) => {
  const m3 = applyOnce(src, ANCHOR_HIT, 'the hit-recording line')
  const m3x = applyOnce(m3, ANCHOR_EXIT, 'the self-test exit')
  if (m3 === src || m3x === m3) throw new Error('a variant equals its input: nothing was applied')
  return { m3, m3x }
}

// ------------------------------------------------------------------ statistics (pure)

/** Wilson score interval for k of n, z = 1.96. */
export const wilson = (k, n, z = 1.96) => {
  if (!(n > 0)) return [null, null]
  const p = k / n, d = 1 + (z * z) / n
  const c = (p + (z * z) / (2 * n)) / d
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d
  return [Math.max(0, c - h), Math.min(1, c + h)]
}

const lfact = (() => { const t = [0]; return (n) => { for (let i = t.length; i <= n; i++) t.push(t[i - 1] + Math.log(i)); return t[n] } })()
const lchoose = (n, k) => lfact(n) - lfact(k) - lfact(n - k)

/** Two-sided Fisher exact test for a of n1 against b of n2: the sum of the probabilities of every table no more likely than the observed one. */
export const fisher = (a, n1, b, n2) => {
  const K = a + b, N = n1 + n2
  const p = (x) => Math.exp(lchoose(n1, x) + lchoose(n2, K - x) - lchoose(N, K))
  const pObs = p(a)
  let sum = 0
  for (let x = Math.max(0, K - n2); x <= Math.min(n1, K); x++) { const px = p(x); if (px <= pObs * (1 + 1e-7)) sum += px }
  return Math.min(1, sum)
}

/** The arm order for a round: a rotation, so that over a multiple of arms.length rounds every arm runs first, second and third equally often. */
export const armOrder = (arms, round) => arms.map((_, k) => arms[(k + round) % arms.length])

// ------------------------------------------------------------------ one run

/** The threads of a live process, from /proc: name, state and wait channel. Linux only; a thread that cannot be read says so. */
export const snapshot = (pid) => {
  let tids
  try { tids = readdirSync(`/proc/${pid}/task`) } catch (e) { return { error: e.message } }
  return tids.map((t) => {
    const read = (f) => { try { return readFileSync(`/proc/${pid}/task/${t}/${f}`, 'latin1').trim() } catch (e) { return `unreadable: ${e.code}` } }
    const stat = read('stat')
    return { tid: Number(t), comm: read('comm'), state: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0], wchan: read('wchan') }
  })
}

/** The descendants of `root` in a process table [{pid, ppid, state, comm}], at every depth, whatever order the table is in. */
export const closure = (all, root) => {
  const mine = new Set([root]), out = []
  for (let grew = true; grew;) {
    grew = false
    for (const x of all) if (!mine.has(x.pid) && mine.has(x.ppid)) { mine.add(x.pid); out.push({ pid: x.pid, comm: x.comm, state: x.state }); grew = true }
  }
  return out
}

/** The live descendants of a process, from the parent ids in /proc/<pid>/stat: [{pid, comm, state}], or null when /proc cannot be read (they are then unknown, not none). */
export const descendants = (root) => {
  let names
  try { names = readdirSync('/proc') } catch (_) { return null } // catch-ok: /proc is unreadable here, so the descendants are unknown; the record says null, not an empty list
  const all = []
  for (const n of names) {
    if (!/^\d+$/.test(n)) continue
    let stat
    try { stat = readFileSync(`/proc/${n}/stat`, 'latin1') } catch (_) { continue } // catch-ok: the process ended while the table was being read
    const open = stat.indexOf('('), close = stat.lastIndexOf(')'), rest = stat.slice(close + 2).split(' ')
    all.push({ pid: Number(n), ppid: Number(rest[1]), state: rest[0], comm: stat.slice(open + 1, close) })
  }
  return closure(all, root)
}

/** A stderr to keep in a record: all of it up to 600 characters, else the first 200 and the last 400 (a fatal message comes after the FAIL lines, at the end). */
export const headTail = (text) => (text.length <= 600 ? text : `${text.slice(0, 200)} [...${text.length - 600} characters...] ${text.slice(-400)}`)

/**
 * Run one child and say how it ended. how is one of
 *   ended               the FAIL lines were printed and the process ended with code 1 (exitAfterVerdictMs says how soon)
 *   hung                the FAIL lines were printed and the process had not exited hangMs later; its threads are recorded and it is killed
 *   stream-open         the FAIL lines were printed, the process exited, and a stream stayed open for hangMs (a descendant holds it)
 *   stuck-before-verdict  nothing red was printed and the process had not ended limitMs after the start; killed
 *   unexpected          the process ended with another code or without FAIL lines (a refused flag is exit 9); its stderr head is kept
 *   error               the process could not be started
 */
/** Every pid runOne has started: the self-test reaps them all at the end, so a regression in the kill is a red row and not a process that never ends. */
export const SPAWNED = new Set()

export const runOne = (argv, { hangMs, limitMs, cwd = process.cwd(), cmd = process.execPath }) => new Promise((resolve) => {
  const t0 = Date.now()
  let child
  try { child = spawn(cmd, argv, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { resolve({ how: 'error', error: e.message }); return }
  if (child.pid) SPAWNED.add(child.pid)
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8')
  let stdout = '', stderr = '', verdictAt = null, exitedAt = null, done = false, hangTimer = null
  const finish = (how, extra = {}) => {
    if (done) return
    done = true
    clearTimeout(hangTimer); clearTimeout(limitTimer)
    const live = how === 'hung' || how === 'stuck-before-verdict'
    const threads = live ? snapshot(child.pid) : null
    const kids = live || how === 'stream-open' ? descendants(child.pid) : null
    if (live || how === 'stream-open') {
      try { child.kill('SIGKILL') } catch (_) {} // catch-ok: the process exited between the decision and the kill
      for (const k of kids ?? []) { try { process.kill(k.pid, 'SIGKILL') } catch (_) {} } // catch-ok: the descendant ended between the listing and the kill
    }
    child.stdout.destroy(); child.stderr.destroy()
    const now = Date.now()
    resolve({
      how, pid: child.pid, ms: now - t0, verdictMs: verdictAt === null ? null : verdictAt - t0,
      exitAfterVerdictMs: how === 'ended' ? Math.max(0, (exitedAt ?? now) - verdictAt) : null,
      stdoutBytes: stdout.length, stderrBytes: stderr.length, threads, descendants: kids,
      stderrHead: how === 'unexpected' || how === 'stuck-before-verdict' ? headTail(stderr) : undefined, ...extra,
    })
  }
  const limitTimer = setTimeout(() => finish('stuck-before-verdict'), limitMs)
  const seen = () => {
    if (verdictAt !== null || !/^FAIL /m.test(stderr)) return
    verdictAt = Date.now()
    clearTimeout(limitTimer) // from here the hang timer decides: a verdict printed late must not be read as 'nothing printed'
    hangTimer = setTimeout(() => finish(exitedAt === null ? 'hung' : 'stream-open'), hangMs)
  }
  child.stdout.on('data', (d) => { stdout += d })
  child.stderr.on('data', (d) => { stderr += d; seen() })
  child.on('error', (e) => finish('error', { error: e.message }))
  child.on('exit', () => { exitedAt = Date.now() })
  child.on('close', (code, signal) => {
    seen()
    if (verdictAt !== null && code === 1) finish('ended')
    else finish('unexpected', { code, signal })
  })
})

// ------------------------------------------------------------------ one arm, and the analysis (pure)

/** Count the records of one arm. Every record is counted exactly once, so the lines add up: verdictRead = ended + hung + streamOpen, and n = verdictRead + stuck + unexpected + errors. */
export const summarise = (name, flags, records, extra = {}) => {
  const c = (how) => records.filter((r) => r.how === how).length
  const n = records.length
  const ended = c('ended'), hung = c('hung'), streamOpen = c('stream-open')
  const lat = records.filter((r) => r.how === 'ended').map((r) => r.exitAfterVerdictMs).sort((a, b) => a - b)
  const q = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(p * lat.length))] : null)
  const verdictRead = ended + hung + streamOpen
  return {
    name, flags, status: 'RAN', n, verdictRead, ended, hung, streamOpen,
    stuck: c('stuck-before-verdict'), unexpected: c('unexpected'), errors: c('error'),
    hungWilson95: wilson(hung, verdictRead),
    exitAfterVerdictMs: { n: lat.length, p50: q(0.5), p90: q(0.9), p99: q(0.99), max: lat.length ? lat[lat.length - 1] : null },
    hungThreads: records.filter((r) => r.how === 'hung').slice(0, 5).map((r) => ({ verdictMs: r.verdictMs, stderrBytes: r.stderrBytes, threads: r.threads, descendants: r.descendants })),
    unexpectedSamples: records.filter((r) => r.how === 'unexpected' || r.how === 'stuck-before-verdict' || r.how === 'error').slice(0, 3).map((r) => ({ how: r.how, code: r.code, signal: r.signal, stderrHead: r.stderrHead, error: r.error, threads: r.threads, descendants: r.descendants })),
    ...extra,
  }
}

/** OK when every round's verdict was read; DEGRADED when at least 90 percent were; INVALID below that, and for an arm that did not run. */
export const validity = (arm) => {
  if (arm.status !== 'RAN' || !(arm.n > 0)) return 'INVALID'
  if (arm.verdictRead === arm.n) return 'OK'
  return arm.verdictRead >= 0.9 * arm.n ? 'DEGRADED' : 'INVALID'
}

/** Runs of an arm that never printed a verdict (stuck, unexpected or error): they are in n and not in verdictRead. */
export const lost = (x) => x.n - x.verdictRead

/**
 * The reading of the arms, as counts and a relation, never as a cause. arms[0] is the default arm. facts is the artifact's facts (only the default of --concurrent-sparkplug is read).
 *   default:  REPRODUCED (hung at least once), NOT-REPRODUCED (none in verdictRead runs, and every run read), INCONCLUSIVE (none hung, but some runs never printed a verdict), INVALID
 *   others:   the relation of the arm's hang rate to the default's, tested two-sided (Fisher exact) on the verdicts read, with p stored for every arm that was compared:
 *             HIGHER (the arm hung more, p < ALPHA), REMOVES (none hung and p < ALPHA), LOWERS (fewer hung, p < ALPHA), NO-DETECTED-DIFFERENCE, UNDERPOWERED (the arm hung no more than the default and
 *             p >= ALPHA, and the default's hang count is too small to reach ALPHA even against an arm that never hangs: at 300 verdicts each, 7 hangs give p=0.0151 and 8 give p=0.0075),
 *             CONTROL (--concurrent-sparkplug is OFF by default on this node, so the flag arm is the same command as default and its p measures the noise between two samples of one command),
 *             NO-COMPARISON (neither arm hung, or the default arm is invalid), INCONCLUSIVE (HIGHER, REMOVES or LOWERS that p >= ALPHA once the runs that never printed a verdict are counted against
 *             the claim: fisherPAdversarial), INVALID (this arm did not run or read too few verdicts)
 */
export const classifyArms = (arms, facts) => {
  const [d, ...rest] = arms
  const dv = validity(d)
  const flagOff = facts?.flags?.['concurrent-sparkplug']?.default === 'off'
  const out = { default: dv === 'INVALID' ? 'INVALID' : d.hung > 0 ? 'REPRODUCED' : lost(d) > 0 ? 'INCONCLUSIVE' : 'NOT-REPRODUCED', arms: {}, fisherP: {}, fisherPAdversarial: {} }
  for (const a of rest) {
    if (validity(a) === 'INVALID') { out.arms[a.name] = 'INVALID'; continue }
    if (dv === 'INVALID' || (d.hung === 0 && a.hung === 0)) { out.arms[a.name] = 'NO-COMPARISON'; continue }
    const p = fisher(d.hung, d.verdictRead, a.hung, a.verdictRead)
    out.fisherP[a.name] = p
    if (flagOff && (a.flags ?? []).includes('--no-concurrent-sparkplug')) { out.arms[a.name] = 'CONTROL'; continue }
    const higher = a.hung / a.verdictRead > d.hung / d.verdictRead
    let rel
    if (higher) rel = p < ALPHA ? 'HIGHER' : 'NO-DETECTED-DIFFERENCE'
    else if (p < ALPHA) rel = a.hung === 0 ? 'REMOVES' : 'LOWERS'
    else rel = fisher(d.hung, d.verdictRead, 0, a.verdictRead) >= ALPHA ? 'UNDERPOWERED' : 'NO-DETECTED-DIFFERENCE'
    if ((rel === 'HIGHER' || rel === 'REMOVES' || rel === 'LOWERS') && lost(a) + lost(d) > 0) {
      // the same test with every run that never printed a verdict counted against the claim
      const hd = higher ? d.hung + lost(d) : d.hung, ha = higher ? a.hung : a.hung + lost(a)
      const pa = fisher(hd, d.n, ha, a.n)
      out.fisherPAdversarial[a.name] = pa
      if (!(pa < ALPHA && (higher ? ha / a.n > hd / d.n : ha / a.n < hd / d.n))) rel = 'INCONCLUSIVE'
    }
    out.arms[a.name] = rel
  }
  return out
}

/** 0 when every arm read every verdict of every round that was asked for; 3 for an honest partial answer (a degraded, invalid or missing arm, or a run the time budget stopped early). */
export const exitCodeFor = (arms, settings) => (arms.length >= 2 && arms.every((a) => validity(a) === 'OK') && settings.roundsCompleted === settings.roundsRequested ? 0 : 3)

/** One arm's rate as k of N, never a bare percentage: an arm that read no verdict says so (a zero over nothing is not a zero). */
export const rateText = (a) => {
  if (a.status !== 'RAN') return a.status
  if (!(a.verdictRead > 0)) return 'no verdict read'
  const [lo, hi] = a.hungWilson95
  return `${a.hung} of ${a.verdictRead} = ${((a.hung / a.verdictRead) * 100).toFixed(1)}% (${(lo * 100).toFixed(1)} to ${(hi * 100).toFixed(1)})`
}

export const coverageLine = (art) => {
  const ran = art.arms.filter((a) => a.status === 'RAN')
  return `COVERAGE: ${ran.length} of ${art.arms.length} arms ran, ${art.settings.roundsCompleted} of ${art.settings.roundsRequested} rounds each (${ran.reduce((s, a) => s + a.n, 0)} runs, ${ran.reduce((s, a) => s + a.verdictRead, 0)} verdicts read, serial, order rotated every round) on ONE runner VM at ONE time; ` +
    `the child is ONE of the 12 retired-id harness children (a hit is never recorded), run alone, its two spawnSync grandchildren on default V8 flags in every arm; hung = FAIL lines printed and no exit ${art.settings.hangMs} ms later; ` +
    `NOT covered: the other 11 children, the score harness's 165, concurrency, other VMs, other hours, any cause.`
}

/** Mechanical sentences about the combinations seen: each states what was counted, none states a cause. */
export const readingLines = (art) => {
  const a = art.arms, an = art.analysis, lines = [], d = a[0]
  const f = art.facts.flags?.['concurrent-sparkplug']
  const lostText = (x) => (lost(x) > 0 ? `; ${lost(x)} of ${x.n} runs never printed a verdict (stuck ${x.stuck}, unexpected ${x.unexpected}, error ${x.errors})` : '')
  lines.push(`default arm: ${d.status === 'RAN' ? `hung ${d.hung} of ${d.verdictRead} verdicts read${lostText(d)}` : d.status} (${an.default})`)
  for (const x of a.slice(1)) {
    const p = an.fisherP[x.name], pa = an.fisherPAdversarial?.[x.name]
    lines.push(`${x.name}: ${x.status === 'RAN' ? `hung ${x.hung} of ${x.verdictRead}${lostText(x)}` : x.status} (${an.arms[x.name]}${p !== undefined ? `, Fisher p=${p.toExponential(2)} against default` : ''}${pa !== undefined ? `; p=${pa.toExponential(2)} with the runs that never printed a verdict counted against the claim` : ''})`)
  }
  lines.push(!f ? 'the default of --concurrent-sparkplug was not recorded'
    : !f.known ? "--concurrent-sparkplug is not listed by this node's V8"
    : f.default === 'off' ? '--concurrent-sparkplug is OFF by default on this node: the no-concurrent-sparkplug arm is the same command as default (a control, two samples of one command)'
    : '--concurrent-sparkplug is ON by default on this node')
  if (an.default === 'NOT-REPRODUCED') lines.push(`the default arm did not hang in ${d.verdictRead} runs on this VM: no comparison is possible; the 95% upper bound on its rate is ${(d.hungWilson95[1] * 100).toFixed(1)}%`)
  if (an.default === 'INCONCLUSIVE') lines.push(`the default arm printed no hang, but ${lost(d)} of ${d.n} runs never printed a verdict: nothing is concluded about hanging`)
  if (art.settings.roundsCompleted < art.settings.roundsRequested) lines.push(`STOPPED EARLY: ${art.settings.roundsCompleted} of ${art.settings.roundsRequested} rounds ran (the ${art.settings.budgetS} s time budget); every arm has ${art.settings.roundsCompleted}`)
  return lines
}

// ------------------------------------------------------------------ facts

/** The default of a boolean V8 flag from `node --v8-options` text: known:false when the flag is not listed. */
export const parseFlag = (text, flag) => {
  const re = new RegExp(`^\\s*--${flag.replace(/[-]/g, '\\-')} \\([^\\n]*\\n\\s*type: bool\\s+default: --(no-)?${flag.replace(/[-]/g, '\\-')}\\b`, 'm')
  const m = re.exec(text)
  return m ? { known: true, default: m[1] ? 'off' : 'on' } : { known: false, default: null }
}

const sh = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 10000 }); return r.error ? `error: ${r.error.message}` : (r.stdout || r.stderr || '').trim() }
const file = (p) => { try { return readFileSync(p, 'utf8').trim() } catch (e) { return `unreadable: ${e.code}` } }

export const gather = () => {
  const v8 = spawnSync(process.execPath, ['--v8-options'], { encoding: 'utf8', timeout: 20000, maxBuffer: 64 * 1024 * 1024 }).stdout || ''
  const flags = {}
  for (const f of ['concurrent-sparkplug', 'sparkplug', 'jitless']) flags[f] = parseFlag(v8, f)
  let glibc = null
  try { glibc = process.report.getReport().header.glibcVersionRuntime ?? null } catch (e) { glibc = `error: ${e.message}` }
  const env = (k) => process.env[k] ?? null
  return {
    node: { version: process.version, v8: process.versions.v8, execPath: process.execPath, onPath: sh('sh', ['-c', 'command -v node']), glibc, nodeOptions: env('NODE_OPTIONS') },
    flags,
    cpu: { cpusSeen: cpus().length, availableParallelism: availableParallelism(), nproc: sh('nproc', []), model: cpus()[0]?.model ?? null, cgroupCpuMax: file('/sys/fs/cgroup/cpu.max'), pressure: file('/proc/pressure/cpu') },
    os: { platform: platform(), arch: arch(), release: release(), uname: sh('uname', ['-a']), osRelease: (file('/etc/os-release').match(/^PRETTY_NAME="?([^"\n]*)/m) || [])[1] ?? null, totalMemMB: Math.round(totalmem() / 1048576), loadavg: loadavg() },
    runner: { imageOS: env('ImageOS'), imageVersion: env('ImageVersion'), runnerName: env('RUNNER_NAME'), runnerOS: env('RUNNER_OS'), runnerArch: env('RUNNER_ARCH'), sha: env('GITHUB_SHA'), runId: env('GITHUB_RUN_ID') },
  }
}

// ------------------------------------------------------------------ the probe

const arg = (argv, k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1] }

/** The defaults of the options. hangMs is the harness's own GRACE_MS (scripts/child-verdict.mjs); rounds is the workflow's input default; budgetS must sit well inside the workflow's job timeout. The self-test ties each to its source. */
export const DEFAULTS = { rounds: 300, hangMs: 10000, limitMs: 60000, budgetS: 2000, out: 'outbox/runner-hang-probe-latest.json' }

/** Write the two child files into `dir`: m3 (the mutant) and m3x (the mutant with the exitCode ending), built from `src`. */
export const writeArms = (dir, src) => {
  const { m3, m3x } = build(src)
  const f3 = join(dir, 'm3.mjs'), f3x = join(dir, 'm3x.mjs')
  writeFileSync(f3, m3); writeFileSync(f3x, m3x)
  return { f3, f3x }
}

/** The three arms, in order: the default command; the same with the one V8 flag; the same with the exitCode ending. Nothing else differs between them. */
export const armDefs = ({ f3, f3x, base }) => [
  { name: 'default', flags: [], argv: [...base, f3, '--self-test'] },
  { name: 'no-concurrent-sparkplug', flags: ['--no-concurrent-sparkplug'], argv: ['--no-concurrent-sparkplug', ...base, f3, '--self-test'], needs: 'concurrent-sparkplug' },
  { name: 'exitCode', flags: [], argv: [...base, f3x, '--self-test'] },
]

export const probe = async (argv, deps = {}) => {
  const rounds = Number(arg(argv, '--rounds', DEFAULTS.rounds)), hangMs = Number(arg(argv, '--hang-ms', DEFAULTS.hangMs)), limitMs = Number(arg(argv, '--limit-ms', DEFAULTS.limitMs))
  const budgetMs = Number(arg(argv, '--budget-s', DEFAULTS.budgetS)) * 1000, out = arg(argv, '--out', DEFAULTS.out)
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error(`--rounds must be a whole number of at least 1 (got ${arg(argv, '--rounds', DEFAULTS.rounds)})`)
  if (!(hangMs > 0) || !(limitMs > hangMs)) throw new Error(`--hang-ms must be above 0 and below --limit-ms (got ${hangMs} and ${limitMs}): a verdict printed late must have time to be read as a hang`)
  rmSync(out, { force: true }) // an artifact left by an earlier run is not this run's evidence: a run that fails leaves none
  const now = deps.now ?? Date.now
  const started = new Date().toISOString(), t0 = now()
  const facts = (deps.gather ?? gather)()
  console.log(`FACTS ${JSON.stringify(facts, null, 1)}`)
  const src = readFileSync(SRC, 'utf8')
  const dir = mkdtempSync(join(tmpdir(), 'runner-hang-probe-'))
  const reports = join(dir, 'reports'); mkdirSync(reports)
  const { f3, f3x } = writeArms(dir, src)
  const base = REPORT_FLAGS(reports)
  const defs = (deps.defs ?? armDefs)({ f3, f3x, base })
  const live = [], notRun = [], preflights = {}
  for (const d of defs) {
    if (d.needs && !facts.flags[d.needs].known) { notRun.push({ name: d.name, flags: d.flags, status: 'NOT-RUN', reason: `--${d.needs} is not listed by node --v8-options on this runner`, n: 0, verdictRead: 0 }); continue }
    // The preflight asks that the arm printed its FAIL lines. A child that then hangs is the thing being measured, so it passes; the run is kept out of the counts whatever it did.
    const r = await runOne(d.argv, { hangMs, limitMs })
    const pre = { how: r.how, verdictMs: r.verdictMs, exitAfterVerdictMs: r.exitAfterVerdictMs, stderrBytes: r.stderrBytes }
    if (r.how !== 'ended' && r.how !== 'hung') { notRun.push({ name: d.name, flags: d.flags, status: 'PREFLIGHT-FAILED', reason: `preflight run: ${r.how} (code ${r.code}), stderr ${JSON.stringify(r.stderrHead ?? '')}`, preflight: pre, n: 0, verdictRead: 0 }); continue }
    console.log(`preflight ${d.name}: ${r.how === 'ended' ? `ended with its FAIL lines ${r.exitAfterVerdictMs} ms after printing them` : 'printed its FAIL lines and did not end'} (not counted)`)
    preflights[d.name] = pre
    live.push(d)
  }
  const records = Object.fromEntries(live.map((d) => [d.name, []]))
  let completed = 0
  const first = Object.fromEntries(live.map((d) => [d.name, 0]))
  for (let round = 0; round < rounds && live.length; round++) {
    if (now() - t0 > budgetMs) { console.log(`BUDGET ${budgetMs / 1000} s used after ${completed} of ${rounds} rounds: stopping between rounds, every arm has ${completed}`); break }
    const order = armOrder(live, round)
    first[order[0].name]++
    for (const d of order) records[d.name].push(await runOne(d.argv, { hangMs, limitMs }))
    completed++
    if ((round + 1) % 25 === 0) console.log(`round ${round + 1}: ${live.map((d) => `${d.name} hung ${records[d.name].filter((r) => r.how === 'hung').length}`).join(', ')}`)
  }
  const arms = defs.map((d) => notRun.find((x) => x.name === d.name) ?? summarise(d.name, d.flags, records[d.name], { preflight: preflights[d.name] }))
  const art = {
    schema: SCHEMA, started, finished: new Date().toISOString(),
    settings: { roundsRequested: rounds, roundsCompleted: completed, firstPosition: first, hangMs, limitMs, budgetS: budgetMs / 1000, source: SRC, anchors: { hit: ANCHOR_HIT, exit: ANCHOR_EXIT }, reportFlags: 'the harness flags, one shared report directory' },
    facts, arms, analysis: classifyArms(arms, facts),
  }
  art.coverage = coverageLine(art)
  art.reading = readingLines(art)
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify(art, null, 1) + '\n')
  rmSync(dir, { recursive: true, force: true })
  console.log(`\n${'arm'.padEnd(26)}${'n'.padStart(5)}${'verdict'.padStart(9)}${'ended'.padStart(7)}${'hung'.padStart(6)}${'stream'.padStart(8)}${'other'.padStart(7)}  hung of verdicts read (Wilson 95%)                  reading`)
  for (const a of arms) {
    console.log(`${a.name.padEnd(26)}${String(a.n).padStart(5)}${String(a.verdictRead).padStart(9)}${String(a.ended ?? 0).padStart(7)}${String(a.hung ?? 0).padStart(6)}${String(a.streamOpen ?? 0).padStart(8)}${String((a.stuck ?? 0) + (a.unexpected ?? 0) + (a.errors ?? 0)).padStart(7)}  ${rateText(a).padEnd(40)}${a === arms[0] ? art.analysis.default : art.analysis.arms[a.name]}`)
  }
  for (const l of art.reading) console.log(`READING ${l}`)
  console.log(art.coverage)
  console.log(`wrote ${out}`)
  return exitCodeFor(arms, art.settings)
}

// ------------------------------------------------------------------ check an artifact against its own counts

export const checkArtifact = (path, runId) => {
  const art = JSON.parse(readFileSync(path, 'utf8'))
  const bad = []
  if (art.schema !== SCHEMA) bad.push(`schema is ${art.schema}`)
  for (const a of art.arms) {
    if (a.status !== 'RAN') continue
    if (a.verdictRead !== a.ended + a.hung + a.streamOpen) bad.push(`${a.name}: verdictRead ${a.verdictRead} != ended ${a.ended} + hung ${a.hung} + streamOpen ${a.streamOpen}`)
    if (a.n !== a.verdictRead + a.stuck + a.unexpected + a.errors) bad.push(`${a.name}: n ${a.n} != verdictRead + stuck + unexpected + errors`)
    if (a.n !== art.settings.roundsCompleted) bad.push(`${a.name}: n ${a.n} != roundsCompleted ${art.settings.roundsCompleted}`)
    if (JSON.stringify(a.hungWilson95) !== JSON.stringify(wilson(a.hung, a.verdictRead))) bad.push(`${a.name}: the stored interval ${JSON.stringify(a.hungWilson95)} is not the Wilson interval of ${a.hung} of ${a.verdictRead}`)
  }
  const again = classifyArms(art.arms, art.facts)
  if (JSON.stringify(again) !== JSON.stringify(art.analysis)) bad.push(`stored analysis ${JSON.stringify(art.analysis)} != re-derived ${JSON.stringify(again)}`)
  if (art.coverage !== coverageLine(art)) bad.push('the stored coverage line is not the line its own counts give')
  if (JSON.stringify(art.reading) !== JSON.stringify(readingLines(art))) bad.push('the stored reading is not the text its own counts give')
  if (runId !== undefined && art.facts?.runner?.runId !== runId) bad.push(`this artifact was written by run ${art.facts?.runner?.runId ?? 'none'}, not run ${runId}`)
  console.log(coverageLine(art))
  for (const b of bad) console.log(`FAIL ${b}`)
  console.log(bad.length ? `${path}: ${bad.length} defect(s)` : `${path}: counts add up and the analysis re-derives (${art.arms.filter((a) => a.status === 'RAN').length} arms)`)
  return bad.length ? 1 : 0
}

// ------------------------------------------------------------------ self-test

const V8_ON = '  --concurrent-sparkplug (compile Sparkplug code in a background thread)\n        type: bool  default: --concurrent-sparkplug\n  --concurrent-sparkplug-max-threads (max number of threads)\n        type: uint  default: --concurrent-sparkplug-max-threads=1\n  --sparkplug (enable Sparkplug baseline compiler)\n        type: bool  default: --sparkplug\n'
const V8_OFF = V8_ON.replace('default: --concurrent-sparkplug\n', 'default: --no-concurrent-sparkplug\n')

const mkArm = (name, over = {}) => ({ name, flags: [], status: 'RAN', n: 300, verdictRead: 300, ended: 300, hung: 0, streamOpen: 0, stuck: 0, unexpected: 0, errors: 0, hungWilson95: wilson(0, 300), ...over })

const rows = async (dir) => {
  let failed = 0, ran = 0
  const check = (n, c) => { ran++; console.log(`${c ? 'PASS' : 'FAIL'}  ${ran}. ${n}`); if (!c) failed++ }
  const near = (a, b, rel = 0.01) => Math.abs(a - b) <= rel * Math.abs(b)

  // statistics, against values computed independently with exact fractions (python, math.comb)
  check('Fisher: 0 of 300 against 11 of 300 is 8.896e-4', near(fisher(0, 300, 11, 300), 8.89567e-4))
  check('Fisher: 0 of 300 against 20 of 300 is 1.375e-6', near(fisher(0, 300, 20, 300), 1.37486e-6))
  check('Fisher: 0 of 300 against 6 of 300 is 0.03047, and the order of the arms does not matter', near(fisher(0, 300, 6, 300), 0.0304714) && near(fisher(6, 300, 0, 300), 0.0304714))
  check('Fisher: equal arms give 1, and 3 of 300 against none is 0.2487 (not significant)', near(fisher(5, 300, 5, 300), 1, 1e-9) && near(fisher(3, 300, 0, 300), 0.248748))
  check('Wilson: 0 of 300 is [0, 0.01264] and 11 of 300 is [0.0206, 0.0645]', (() => { const a = wilson(0, 300), b = wilson(11, 300); return a[0] === 0 && near(a[1], 0.012643) && near(b[0], 0.020595) && near(b[1], 0.064454) })())
  const o = armOrder(['A', 'B', 'C'], 0).join() + '|' + armOrder(['A', 'B', 'C'], 1).join() + '|' + armOrder(['A', 'B', 'C'], 2).join() + '|' + armOrder(['A', 'B', 'C'], 3).join()
  check('the arm order rotates: ABC, BCA, CAB, then ABC again', o === 'A,B,C|B,C,A|C,A,B|A,B,C')
  check('over 300 rounds every arm is first 100 times and last 100 times', (() => { const f = {}, l = {}; for (let r = 0; r < 300; r++) { const x = armOrder(['A', 'B', 'C'], r); f[x[0]] = (f[x[0]] || 0) + 1; l[x[2]] = (l[x[2]] || 0) + 1 } return ['A', 'B', 'C'].every((k) => f[k] === 100 && l[k] === 100) })())

  // the flag text
  check('the flag default is read from --v8-options text: on, off, and not listed', parseFlag(V8_ON, 'concurrent-sparkplug').default === 'on' && parseFlag(V8_OFF, 'concurrent-sparkplug').default === 'off' && parseFlag('  --other (x)\n        type: bool  default: --other\n', 'concurrent-sparkplug').known === false)
  check('...and the longer flag --concurrent-sparkplug-max-threads is not read as the flag', parseFlag('  --concurrent-sparkplug-max-threads (x)\n        type: uint  default: --concurrent-sparkplug-max-threads=1\n', 'concurrent-sparkplug').known === false)

  // the classification
  const D = (hung, over = {}) => mkArm('default', { hung, ended: 300 - hung, hungWilson95: wilson(hung, 300), ...over })
  const X = (name, hung, over = {}) => mkArm(name, { hung, ended: 300 - hung, hungWilson95: wilson(hung, 300), ...over })
  const factsOn = { flags: { 'concurrent-sparkplug': { known: true, default: 'on' } }, runner: { runId: '4242' } }
  const c1 = classifyArms([D(25), X('flag', 0), X('exit', 0)])
  check('25 of 300 against 0 and 0: REPRODUCED, both REMOVE', c1.default === 'REPRODUCED' && c1.arms.flag === 'REMOVES' && c1.arms.exit === 'REMOVES' && c1.fisherP.flag < ALPHA)
  const c2 = classifyArms([D(25), X('flag', 24), X('exit', 3)])
  check('25 against 24: NO-DETECTED-DIFFERENCE; 25 against 3: LOWERS, not REMOVES', c2.arms.flag === 'NO-DETECTED-DIFFERENCE' && c2.arms.exit === 'LOWERS')
  check('25 against 60: HIGHER', classifyArms([D(25), X('flag', 60)]).arms.flag === 'HIGHER')
  const c3 = classifyArms([D(0), X('flag', 0)])
  check('a default arm that never hung is NOT-REPRODUCED and nothing is compared', c3.default === 'NOT-REPRODUCED' && c3.arms.flag === 'NO-COMPARISON')
  check('a default arm that hung 7 times cannot reach p<0.01 even against none (p=0.0151): UNDERPOWERED; 8 times can (p=0.0075): REMOVES', classifyArms([D(7), X('flag', 0)]).arms.flag === 'UNDERPOWERED' && classifyArms([D(8), X('flag', 0)]).arms.flag === 'REMOVES')
  const cH = classifyArms([D(7), X('flag', 30)])
  check('an arm that hung MORE than a default that hung 7 times is HIGHER with its p stored (1.2e-4), not UNDERPOWERED', cH.arms.flag === 'HIGHER' && near(cH.fisherP.flag, fisher(7, 300, 30, 300), 1e-9))
  const c0 = classifyArms([D(0), X('flag', 20)])
  check('an arm that hangs where the default never did is HIGHER with its p (1.4e-6), not NO-COMPARISON; one hang against none is NO-DETECTED-DIFFERENCE; none against none is NO-COMPARISON', c0.arms.flag === 'HIGHER' && near(c0.fisherP.flag, 1.37486e-6) && classifyArms([D(0), X('flag', 1)]).arms.flag === 'NO-DETECTED-DIFFERENCE' && classifyArms([D(0), X('flag', 0)]).arms.flag === 'NO-COMPARISON')
  check('p is stored for every arm that was compared, UNDERPOWERED and NO-DETECTED-DIFFERENCE included', (() => { const c = classifyArms([D(7), X('a', 0), X('b', 7)]); return c.arms.a === 'UNDERPOWERED' && typeof c.fisherP.a === 'number' && typeof c.fisherP.b === 'number' })())
  const dd = classifyArms([D(0, { verdictRead: 270, ended: 270, stuck: 30 }), X('flag', 0)])
  check('a default arm that did not hang but lost 30 of 300 runs is INCONCLUSIVE, never NOT-REPRODUCED', dd.default === 'INCONCLUSIVE')
  const da = classifyArms([D(20), X('flag', 0, { verdictRead: 270, ended: 270, stuck: 30 })])
  check('a removal that does not survive counting the 30 runs that never printed a verdict as hangs is INCONCLUSIVE, with the p that does (0.18)', da.arms.flag === 'INCONCLUSIVE' && near(da.fisherPAdversarial.flag, fisher(20, 300, 30, 300), 1e-9) && da.fisherPAdversarial.flag >= ALPHA)
  const db = classifyArms([D(40), X('flag', 0, { verdictRead: 295, ended: 295, stuck: 5 })])
  check('...and one that survives it stays REMOVES, with the adversarial p stored (40 against 5 of 300)', db.arms.flag === 'REMOVES' && db.fisherPAdversarial.flag < ALPHA && near(db.fisherPAdversarial.flag, fisher(40, 300, 5, 300), 1e-9))
  const dh = classifyArms([D(10, { verdictRead: 280, ended: 270, stuck: 20 }), X('flag', 35)])
  check('a HIGHER that does not survive counting the default arm\'s 20 lost runs as hangs is INCONCLUSIVE (35 against 30 of 300)', dh.arms.flag === 'INCONCLUSIVE' && fisher(10, 280, 35, 300) < ALPHA && near(dh.fisherPAdversarial.flag, fisher(30, 300, 35, 300), 1e-9))
  const dflip = classifyArms([D(10), X('flag', 0, { verdictRead: 270, ended: 270, stuck: 30 })])
  check('a REMOVES that flips direction when the 30 lost runs of the arm are counted as hangs (10 against 30 of 300, p=0.0012) is INCONCLUSIVE even though that p is below alpha', dflip.arms.flag === 'INCONCLUSIVE' && dflip.fisherPAdversarial.flag < ALPHA && fisher(10, 300, 0, 270) < ALPHA)
  const flagOffFacts = { flags: { 'concurrent-sparkplug': { known: true, default: 'off' } } }
  const cc = classifyArms([D(25), X('flag', 0, { flags: ['--no-concurrent-sparkplug'] }), X('exit', 0)], flagOffFacts)
  check('with --concurrent-sparkplug OFF by default the flag arm is a CONTROL (the same command as default) with its p stored, the exitCode arm is still compared, and with it ON the flag arm REMOVES', cc.arms.flag === 'CONTROL' && typeof cc.fisherP.flag === 'number' && cc.arms.exit === 'REMOVES' && classifyArms([D(25), X('flag', 0, { flags: ['--no-concurrent-sparkplug'] })], factsOn).arms.flag === 'REMOVES')
  check('the reading says how many runs never printed a verdict, by kind, for the arm that lost them', readingLines({ schema: SCHEMA, settings: { roundsRequested: 300, roundsCompleted: 300, hangMs: 10000, budgetS: 2000 }, facts: { flags: {} }, arms: [D(20), X('flag', 0, { verdictRead: 270, ended: 270, stuck: 30 })], analysis: da }).some((l) => /^flag: hung 0 of 270; 30 of 300 runs never printed a verdict \(stuck 30, unexpected 0, error 0\) \(INCONCLUSIVE, Fisher p=/.test(l)))
  check('a rate is printed as k of N, and an arm that read no verdict prints "no verdict read", not 0.0%', rateText(D(5)).startsWith('5 of 300 = 1.7%') && rateText(mkArm('z', { n: 4, verdictRead: 0, ended: 0, unexpected: 4, hungWilson95: wilson(0, 0) })) === 'no verdict read' && rateText({ name: 'x', status: 'NOT-RUN' }) === 'NOT-RUN')
  check('an arm that did not run is INVALID, never "no hang"', classifyArms([D(25), { name: 'flag', status: 'NOT-RUN', n: 0, verdictRead: 0 }]).arms.flag === 'INVALID')
  check('an arm that read only 200 of 300 verdicts is INVALID, 280 is DEGRADED, 300 is OK', validity(mkArm('a', { verdictRead: 200 })) === 'INVALID' && validity(mkArm('a', { verdictRead: 280 })) === 'DEGRADED' && validity(mkArm('a')) === 'OK')
  const full = { roundsCompleted: 300, roundsRequested: 300 }
  check('the exit code is 0 only when every arm read every verdict', exitCodeFor([D(25), X('f', 0)], full) === 0 && exitCodeFor([D(25), X('f', 0, { verdictRead: 280 })], full) === 3 && exitCodeFor([D(25)], full) === 3)
  check('...and only when every round that was asked for ran: a run the time budget stopped early is 3, with every arm complete', exitCodeFor([D(25, { n: 120, verdictRead: 120 }), X('f', 0, { n: 120, verdictRead: 120 })], { roundsCompleted: 120, roundsRequested: 300 }) === 3 && exitCodeFor([D(25, { n: 120, verdictRead: 120 }), X('f', 0, { n: 120, verdictRead: 120 })], { roundsCompleted: 120, roundsRequested: 120 }) === 0)
  check('the denominator of a rate is the verdicts read, not the rounds', (() => { const s = summarise('a', [], [{ how: 'hung' }, { how: 'ended', exitAfterVerdictMs: 5 }, { how: 'unexpected' }, { how: 'stuck-before-verdict' }]); return s.n === 4 && s.verdictRead === 2 && s.hung === 1 && s.unexpected === 1 && s.stuck === 1 && s.errors === 0 && JSON.stringify(s.hungWilson95) === JSON.stringify(wilson(1, 2)) })())
  check('the test compares the verdicts read, not the rounds: 28 of 280 against 0 of 300 uses 280', (() => { const c = classifyArms([D(28, { verdictRead: 280, ended: 252 }), X('flag', 0)]); return near(c.fisherP.flag, fisher(28, 280, 0, 300), 1e-9) && !near(c.fisherP.flag, fisher(28, 300, 0, 300), 1e-3) })())

  // the reading, in every combination of flag default and default-arm hang count
  const scen = []
  for (const ff of [undefined, { known: false, default: null }, { known: true, default: 'on' }, { known: true, default: 'off' }]) {
    for (const dh0 of [0, 1, 25]) {
      const fx = { flags: ff ? { 'concurrent-sparkplug': ff } : {}, runner: {} }
      const ar = [D(dh0), X('no-concurrent-sparkplug', 0, { flags: ['--no-concurrent-sparkplug'] }), X('exitCode', 0)]
      const base = { schema: SCHEMA, settings: { roundsRequested: 300, roundsCompleted: 300, hangMs: 10000, budgetS: 2000 }, facts: fx, arms: ar }
      scen.push(readingLines({ ...base, analysis: classifyArms(ar, fx) }).join('\n'))
    }
  }
  check('no reading, in any of 12 combinations of flag default and hang count, states a cause, a mechanism or "the local reproduction"', scen.length === 12 && scen.every((t) => !/mechanism|is not what hangs|condition of the local|because|caused/i.test(t)))
  check('the reading states the flag default as it is: not recorded, not listed, ON, or OFF with the flag arm a control once the default arm hung (and says ON only when it is)', scen.slice(0, 3).every((t) => /was not recorded/.test(t)) && scen.slice(3, 6).every((t) => /not listed by this node/.test(t) && !/ON by default/.test(t)) && scen.slice(6, 9).every((t) => /is ON by default on this node/.test(t)) && scen.slice(9, 12).every((t) => /OFF by default on this node/.test(t) && /same command as default/.test(t)) && scen.slice(10, 12).every((t) => /CONTROL/.test(t)) && !/CONTROL/.test(scen[9]))
  check('a default arm that did not hang prints its upper bound, and one that hung does not claim a comparison it cannot make', /did not hang in 300 runs/.test(scen[6]) && /95% upper bound/.test(scen[6]) && !/did not hang in/.test(scen[8]))

  // the arms' files, on the real source
  const src = readFileSync(SRC, 'utf8')
  check(`the two anchors occur exactly once in ${SRC}`, src.split(ANCHOR_HIT[0]).length === 2 && src.split(ANCHOR_EXIT[0]).length === 2)
  const { m3, m3x } = build(src)
  check('m3 carries the one change and m3x carries that and the exit change', m3.includes(ANCHOR_HIT[1]) && !m3.includes(ANCHOR_HIT[0]) && m3x.includes(ANCHOR_EXIT[1]) && !m3x.includes(ANCHOR_EXIT[0]) && m3x.replace(ANCHOR_EXIT[1], ANCHOR_EXIT[0]) === m3)
  check('an anchor that is missing, or repeated, is an error by name (no variant is built from it)', (() => {
    let a = false, b = false
    try { build(src.replace(ANCHOR_HIT[0], 'x')) } catch (e) { a = /found 0 times/.test(e.message) }
    try { build(src + '\n' + ANCHOR_EXIT[0]) } catch (e) { b = /found 2 times/.test(e.message) }
    return a && b
  })())

  // the driver, on doubles that are made to behave in each way
  const w = (n, body) => { const p = join(dir, n); writeFileSync(p, body); return p }
  const end = w('end.js', "console.error('FAIL x'); process.exit(1)")
  const hang = w('hang.js', "console.error('FAIL x'); setInterval(() => {}, 1000)")
  const silent = w('silent.js', 'setInterval(() => {}, 1000)')
  const ok = w('ok.js', "console.log('ok')")
  const code2 = w('code2.js', "console.error('FAIL x'); process.exit(2)")
  const late = w('late.js', "require('child_process').spawn('sleep', ['3'], { stdio: ['ignore', 'inherit', 'inherit'] }); console.error('FAIL x'); process.exit(1)")
  // dead = no such process, or a zombie that only waits to be reaped; SIGKILL is delivered a moment after kill() returns, so the state is polled
  const dead = async (pid) => {
    for (let i = 0; i < 40; i++) {
      let st = null
      try { const t = readFileSync(`/proc/${pid}/stat`, 'latin1'); st = t.slice(t.lastIndexOf(')') + 2, t.lastIndexOf(')') + 3) } catch (_) { return true } // catch-ok: no /proc entry means the process is gone
      if (st === 'Z' || st === 'X') return true
      await new Promise((r) => setTimeout(r, 50))
    }
    return false
  }
  const reap = (pid) => { try { process.kill(pid, 'SIGKILL') } catch (_) { return false } return true }
  const opts = { hangMs: 400, limitMs: 1500 }
  const rEnd = await runOne([end], opts), rHang = await runOne([hang], opts), rSilent = await runOne([silent], opts), rOk = await runOne([ok], opts)
  const rCode2 = await runOne([code2], opts)
  const rBad = await runOne(['--no-such-v8-flag', end], opts), rLate = await runOne([late], opts), rNone = await runOne([], { ...opts, cmd: join(dir, 'does-not-exist') })
  check('a child that prints FAIL and exits 1 is ended, with the time it took', rEnd.how === 'ended' && rEnd.exitAfterVerdictMs >= 0 && rEnd.exitAfterVerdictMs < 400)
  check('a child that prints FAIL and does not exit is HUNG, killed, with its threads recorded', rHang.how === 'hung' && Array.isArray(rHang.threads) && rHang.threads.length >= 1 && rHang.threads.every((t) => typeof t.comm === 'string' && /^[A-Z]$/.test(t.state)))
  check('...and it was killed: its pid is gone', rHang.how === 'hung' && (await dead(rHang.pid) || (reap(rHang.pid), false)))
  check('a child that prints nothing and does not exit is stuck-before-verdict, never hung, and is killed', rSilent.how === 'stuck-before-verdict' && rSilent.verdictMs === null && (await dead(rSilent.pid) || (reap(rSilent.pid), false)))
  check('a child that exits 0 with "ok" is unexpected: a green verdict is not a red child', rOk.how === 'unexpected' && rOk.code === 0)
  check('a child that prints FAIL and exits with another code (2) is unexpected, not ended', rCode2.how === 'unexpected' && rCode2.code === 2 && rCode2.verdictMs !== null)
  check('a V8 flag the node refuses (exit 9) is unexpected, with its message kept, not "did not hang"', rBad.how === 'unexpected' && rBad.code === 9 && /bad option/.test(rBad.stderrHead ?? ''))
  check('a process that exited while a descendant held its stream open is stream-open, not hung and not ended', rLate.how === 'stream-open')
  check('a command that cannot be started is error', rNone.how === 'error' && typeof rNone.error === 'string')
  const grand = w('grand.js', "require('child_process').spawnSync(process.execPath, ['-e', \"require('child_process').spawnSync(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })\"], { stdio: 'ignore' })")
  const rGrand = await runOne([grand], opts)
  const kidsDead = rGrand.descendants ? (await Promise.all(rGrand.descendants.map((k) => dead(k.pid)))).every(Boolean) : false
  check('a child stuck inside a grandchild of a grandchild is stuck-before-verdict; both levels are listed with their names and states, and are killed with it', rGrand.how === 'stuck-before-verdict' && Array.isArray(rGrand.descendants) && rGrand.descendants.length >= 2 && rGrand.descendants.every((k) => typeof k.comm === 'string' && /^[A-Z]$/.test(k.state)) && kidsDead)
  check('...and the arm\'s record keeps the grandchild and the threads, and a hung child lists its (no) descendants', (() => { const u = summarise('t', [], [rGrand]).unexpectedSamples[0]; return u.descendants.length >= 1 && Array.isArray(u.threads) && Array.isArray(rHang.descendants) })())
  const crash = w('crash.js', "for (let i = 0; i < 12; i++) console.error('FAIL ' + 'x'.repeat(60)); console.error('FATAL ERROR: Check failed: something in V8 at exit'); process.exit(134)")
  const rCrash = await runOne([crash], opts)
  check('an unexpected child keeps the end of its stderr as well as the start: the fatal message that comes after the FAIL lines is in the record', rCrash.how === 'unexpected' && rCrash.code === 134 && /FATAL ERROR/.test(rCrash.stderrHead) && rCrash.stderrHead.length < 700 && headTail('a'.repeat(1000)).length < 700 && headTail('short') === 'short')
  const lateV = w('latev.js', "setTimeout(() => console.error('FAIL x'), 300); setInterval(() => {}, 1000)")
  const rLateV = await runOne([lateV], { hangMs: 900, limitMs: 800 })
  check('a verdict printed before the limit by a child that is still alive after it is HUNG, not stuck-before-verdict: the limit stops counting when the verdict is seen', rLateV.how === 'hung' && rLateV.verdictMs !== null && rLateV.verdictMs < 800)
  check('the doubles add up in an arm: 8 records, every one counted once', (() => { const s = summarise('t', [], [rEnd, rHang, rSilent, rOk, rBad, rLate, rNone, rEnd]); return s.n === 8 && s.ended === 2 && s.hung === 1 && s.streamOpen === 1 && s.stuck === 1 && s.unexpected === 2 && s.errors === 1 && s.n === s.verdictRead + s.stuck + s.unexpected + s.errors })())

  // the real arms, once each: a variant must be red and must end, or the probe would count something else
  const real = []
  const reports = join(dir, 'reports'); mkdirSync(reports)
  const f3 = join(dir, 'm3.mjs'), f3x = join(dir, 'm3x.mjs'); writeFileSync(f3, m3); writeFileSync(f3x, m3x)
  const hangMs = 15000, limitMs = 60000
  for (const [n, a] of [['default', [...REPORT_FLAGS(reports), f3, '--self-test']], ['exitCode', [...REPORT_FLAGS(reports), f3x, '--self-test']]]) real.push([n, await runOne(a, { hangMs, limitMs })])
  check('the real default arm prints its FAIL lines (582 bytes, nothing on stdout) and ends with code 1 (or hangs, which is what the probe counts)', ['ended', 'hung'].includes(real[0][1].how) && real[0][1].stderrBytes === 582 && real[0][1].stdoutBytes === 0)
  check('the real exitCode arm prints the same 582 bytes of FAIL lines, nothing on stdout (it did not run on to the "ok" line), and ends with code 1 (or hangs, which is what the probe counts)', ['ended', 'hung'].includes(real[1][1].how) && real[1][1].stderrBytes === 582 && real[1][1].stdoutBytes === 0)
  const harness = readFileSync('scripts/mutate-check-retired-model-ids.mjs', 'utf8')
  check('the mutant is the harness\'s own: its list holds the same anchor and replacement under the name "a hit is never recorded"', harness.includes(`['a hit is never recorded', ${JSON.stringify(ANCHOR_HIT[0])}, ${JSON.stringify(ANCHOR_HIT[1])}]`))
  check('the flag arm\'s argv is the harness\'s own since 2026-12-31: the flag, then the same three report flags in the same order, then the file and --self-test; the default arm\'s is that without the flag', harness.includes("['--no-concurrent-sparkplug', '--report-on-signal', '--report-signal=SIGUSR2', `--report-directory=${folder}`, file, '--self-test']") && REPORT_FLAGS('F').join(' ') === '--report-on-signal --report-signal=SIGUSR2 --report-directory=F')

  // the artifact
  // probe() itself: the control flow around the driver, on the real arms with three rounds
  const quiet = async (f) => { const logged = console.log; console.log = () => {}; try { return await f() } finally { console.log = logged } }
  const o1 = join(dir, 'p1.json'), o2 = join(dir, 'p2.json'), o3 = join(dir, 'p3.json'), o4 = join(dir, 'p4.json')
  const pa = ['--rounds', '3', '--hang-ms', '3000', '--limit-ms', '30000']
  const c1x = await quiet(() => probe([...pa, '--out', o1]))
  const a1 = JSON.parse(readFileSync(o1, 'utf8'))
  check('probe(): three arms, three rounds, 9 runs, each arm first once, exit 0, and the artifact is its own proof', c1x === 0 && a1.arms.length === 3 && a1.arms.every((a) => a.status === 'RAN' && a.n === 3 && a.verdictRead === 3) && Object.values(a1.settings.firstPosition).every((v) => v === 1) && a1.settings.roundsCompleted === 3 && (await quiet(() => checkArtifact(o1))) === 0)
  const noFlag = () => { const f = gather(); f.flags['concurrent-sparkplug'] = { known: false, default: null }; return f }
  const c2x = await quiet(() => probe([...pa, '--out', o2], { gather: noFlag }))
  const a2 = JSON.parse(readFileSync(o2, 'utf8'))
  check('probe(): a V8 that does not list the flag leaves that arm NOT-RUN (INVALID in the analysis, exit 3), and the other two arms still run', c2x === 3 && a2.arms[1].status === 'NOT-RUN' && /not listed/.test(a2.arms[1].reason) && a2.arms[0].status === 'RAN' && a2.arms[2].status === 'RAN' && a2.analysis.arms['no-concurrent-sparkplug'] === 'INVALID')
  const refused = ({ f3, base }) => [{ name: 'default', flags: [], argv: [...base, f3, '--self-test'] }, { name: 'refused', flags: ['--no-such-v8-flag'], argv: ['--no-such-v8-flag', ...base, f3, '--self-test'] }]
  const c3x = await quiet(() => probe([...pa, '--out', o3], { defs: refused }))
  const a3 = JSON.parse(readFileSync(o3, 'utf8'))
  check('probe(): a flag the node refuses fails its preflight, with the exit code and message kept, and is not read as "did not hang" (exit 3)', c3x === 3 && a3.arms[1].status === 'PREFLIGHT-FAILED' && /code 9/.test(a3.arms[1].reason) && /bad option/.test(a3.arms[1].reason) && a3.arms[1].hung === undefined && a3.arms[0].n === 3)
  const c4x = await quiet(() => probe([...pa, '--budget-s', '-1', '--out', o4]))
  const a4 = JSON.parse(readFileSync(o4, 'utf8'))
  check('probe(): a spent time budget stops between rounds and says so (0 of 3 rounds, every arm 0, exit 3)', c4x === 3 && a4.settings.roundsCompleted === 0 && a4.arms.every((a) => a.n === 0))

  const o5 = join(dir, 'p5.json'), o6 = join(dir, 'p6.json'), o7 = join(dir, 'p7.json'), o8 = join(dir, 'p8.json')
  const hangFirst = () => [{ name: 'default', flags: [], argv: [hang] }, { name: 'no-concurrent-sparkplug', flags: ['--no-concurrent-sparkplug'], argv: [end] }]
  const flagOffNode = () => { const f = gather(); f.flags['concurrent-sparkplug'] = { known: true, default: 'off' }; return f }
  const c5x = await quiet(() => probe(['--rounds', '2', '--hang-ms', '300', '--limit-ms', '3000', '--out', o5], { defs: hangFirst, gather: flagOffNode }))
  const a5 = JSON.parse(readFileSync(o5, 'utf8'))
  check('probe(): a default arm that hangs in its preflight is still measured: RAN, 2 of 2 hung (the preflight not counted, and recorded), REPRODUCED, exit 0', c5x === 0 && a5.arms[0].status === 'RAN' && a5.arms[0].n === 2 && a5.arms[0].hung === 2 && a5.arms[0].preflight.how === 'hung' && a5.arms[1].preflight.how === 'ended' && a5.analysis.default === 'REPRODUCED')
  check('probe(): the artifact is classified with its own facts (the flag arm is a CONTROL when the node has the flag OFF by default), and --check re-derives it', a5.analysis.arms['no-concurrent-sparkplug'] === 'CONTROL' && (await quiet(() => checkArtifact(o5))) === 0)
  const silentFirst = () => [{ name: 'default', flags: [], argv: [end] }, { name: 'silent', flags: [], argv: [silent] }]
  const c6x = await quiet(() => probe(['--rounds', '2', '--hang-ms', '300', '--limit-ms', '800', '--out', o6], { defs: silentFirst }))
  const a6 = JSON.parse(readFileSync(o6, 'utf8'))
  check('probe(): an arm that prints nothing in its preflight fails it (stuck-before-verdict), so silence is not read as "no hang" (exit 3)', c6x === 3 && a6.arms[1].status === 'PREFLIGHT-FAILED' && /stuck-before-verdict/.test(a6.arms[1].reason))
  let tick = 0
  const endDefs = () => [{ name: 'default', flags: [], argv: [end] }, { name: 'control', flags: [], argv: [end] }]
  const c7x = await quiet(() => probe(['--rounds', '5', '--hang-ms', '300', '--limit-ms', '3000', '--budget-s', '2', '--out', o7], { defs: endDefs, now: () => (tick += 1000) }))
  const a7 = JSON.parse(readFileSync(o7, 'utf8'))
  check('probe(): a run the time budget stops early (2 of 5 rounds, every arm complete) exits 3 and says STOPPED EARLY', c7x === 3 && a7.settings.roundsCompleted === 2 && a7.arms.every((a) => a.status === 'RAN' && a.n === 2 && validity(a) === 'OK') && a7.reading.some((l) => /STOPPED EARLY: 2 of 5/.test(l)))
  const bad1 = await probe(['--hang-ms', '5000', '--limit-ms', '1000', '--rounds', '1', '--out', o8]).then(() => 'no error', (e) => e.message)
  const bad2 = await probe(['--rounds', '0', '--out', o8]).then(() => 'no error', (e) => e.message)
  check('probe(): --hang-ms at or above --limit-ms, and --rounds below 1, are refused by name before anything runs', /--hang-ms must be above 0 and below --limit-ms/.test(bad1) && /--rounds must be a whole number/.test(bad2) && !existsSync(o8))
  const stale = join(dir, 'stale.json'); writeFileSync(stale, '{"stale":true}')
  const threw = await quiet(() => probe([...pa, '--out', stale], { gather: () => { throw new Error('no facts') } })).then(() => false, () => true)
  check('probe(): an artifact left by an earlier run is deleted before anything can fail, so a run that crashes leaves none', threw && !existsSync(stale))
  check('the facts record NODE_OPTIONS (null when unset)', 'nodeOptions' in gather().node)

  const arms = [D(25), X('flag', 0), X('exit', 0)]
  const art = { schema: SCHEMA, settings: { roundsRequested: 300, roundsCompleted: 300, hangMs: 10000, budgetS: 2000 }, facts: factsOn, arms, analysis: classifyArms(arms, factsOn) }
  art.coverage = coverageLine(art); art.reading = readingLines(art)
  check('the coverage line names the denominators (runs and verdicts read), the grandchildren, and what is not covered', /3 of 3 arms ran, 300 of 300 rounds each \(900 runs, 900 verdicts read/.test(art.coverage) && /grandchildren on default V8 flags/.test(art.coverage) && /NOT covered/.test(art.coverage))
  check('the reading says what was counted: default hung 25 of 300, and the flag default on this node', art.reading[0] === 'default arm: hung 25 of 300 verdicts read (REPRODUCED)' && art.reading.some((l) => /is ON by default on this node/.test(l)))
  const tmp = join(dir, 'art.json'); writeFileSync(tmp, JSON.stringify(art))
  const logged = console.log; console.log = () => {}
  const okCode = checkArtifact(tmp)
  writeFileSync(tmp, JSON.stringify({ ...art, arms: [{ ...arms[0], hung: 26 }, ...arms.slice(1)] }))
  const badCode = checkArtifact(tmp)
  writeFileSync(tmp, JSON.stringify({ ...art, arms: [{ ...arms[0], ended: arms[0].ended - 1 }, ...arms.slice(1)] }))
  const sumCode = checkArtifact(tmp)
  writeFileSync(tmp, JSON.stringify({ ...art, analysis: { ...art.analysis, default: 'NOT-REPRODUCED' } }))
  const analysisCode = checkArtifact(tmp)
  writeFileSync(tmp, JSON.stringify({ ...art, coverage: art.coverage + ' (edited)' }))
  const coverageCode = checkArtifact(tmp)
  writeFileSync(tmp, JSON.stringify({ ...art, reading: ['hand-edited: both variants proven to remove the hang'] }))
  const readingCode = checkArtifact(tmp)
  writeFileSync(tmp, JSON.stringify({ ...art, arms: [{ ...arms[0], hungWilson95: [0.5, 0.9] }, ...arms.slice(1)] }))
  const wilsonCode = checkArtifact(tmp)
  writeFileSync(tmp, JSON.stringify(art))
  const runOkCode = checkArtifact(tmp, '4242'), runBadCode = checkArtifact(tmp, '1')
  console.log = logged
  check('--check passes an artifact whose counts add up, and fails one whose hung count was changed after the analysis', okCode === 0 && badCode === 1)
  check('--check fails a count that no longer adds up (ended changed, the analysis untouched)', sumCode === 1)
  check('--check fails an analysis that its own counts do not give (the counts untouched)', analysisCode === 1)
  check('--check fails a coverage line that its own counts do not give', coverageCode === 1)
  check('--check fails a reading that its own counts do not give, and an interval that is not the Wilson interval of its counts', readingCode === 1 && wilsonCode === 1)
  check('--check with --run-id passes the run that wrote the artifact and fails any other run', runOkCode === 0 && runBadCode === 1)

  // ---- rows added after the mutation-sufficiency review: each is tied to a mutant that the earlier rows left green
  const tryit = async (f) => { try { return await f() } catch (e) { return `threw: ${e.message}` } }
  const qs = (f) => { const lg = console.log; console.log = () => {}; try { return f() } finally { console.log = lg } }
  const dfs = (names, extra = {}) => () => names.map((n) => ({ name: n, flags: [], argv: [end], ...(extra[n] || {}) }))

  // the arms are what they claim to be (the premise of the whole probe)
  const A = armDefs({ f3: 'F3', f3x: 'F3X', base: ['B'] })
  check('armDefs: default, no-concurrent-sparkplug, exitCode in that order; default runs F3 with no flag; the flag arm adds only the flag; exitCode runs F3X with no flag', A.map((d) => d.name).join() === 'default,no-concurrent-sparkplug,exitCode' && A[0].argv.join(' ') === 'B F3 --self-test' && A[0].flags.length === 0 && A[1].argv.join(' ') === '--no-concurrent-sparkplug B F3 --self-test' && A[1].flags.join() === '--no-concurrent-sparkplug' && A[1].needs === 'concurrent-sparkplug' && A[2].argv.join(' ') === 'B F3X --self-test' && A[2].flags.length === 0)
  const wa = join(dir, 'arms'); mkdirSync(wa)
  const wr = writeArms(wa, src)
  check('writeArms: the default arm file holds m3, the exitCode arm file holds m3x, and they differ', readFileSync(wr.f3, 'utf8') === m3 && readFileSync(wr.f3x, 'utf8') === m3x && m3 !== m3x)
  check('probe(): the artifact names the arms in order with their flags, and the rounds requested', a1.arms.map((a) => a.name).join() === 'default,no-concurrent-sparkplug,exitCode' && a1.arms.map((a) => a.flags.join(' ')).join('|') === '|--no-concurrent-sparkplug|' && a1.settings.roundsRequested === 3)

  // rotation and first position: 4 rounds of 3 arms is not a multiple, so first and second place differ
  const oR = join(dir, 'pR.json')
  await tryit(() => quiet(() => probe(['--rounds', '4', '--hang-ms', '1000', '--limit-ms', '5000', '--out', oR], { defs: dfs(['A', 'B', 'C']) })))
  const aR = JSON.parse(readFileSync(oR, 'utf8'))
  check('probe(): over 4 rounds the first-position counts are A 2, B 1, C 1 and every arm ran 4 times', JSON.stringify(aR.settings.firstPosition) === '{"A":2,"B":1,"C":1}' && aR.arms.every((a) => a.n === 4))
  check('probe(): an arm that failed its preflight is not in the rotation', Object.keys(a3.settings.firstPosition).join() === 'default')

  // every arm dead: an artifact, exit 3, no throw
  const oD = join(dir, 'pD.json')
  const cD = await tryit(() => quiet(() => probe([...pa, '--out', oD], { defs: dfs(['only'], { only: { argv: ['--no-such-v8-flag', end] } }) })))
  const aD = cD === 3 ? JSON.parse(readFileSync(oD, 'utf8')) : null
  check('probe(): every arm failing its preflight writes an artifact (0 rounds, default INVALID) and exits 3, it does not throw', cD === 3 && aD.settings.roundsCompleted === 0 && aD.analysis.default === 'INVALID' && aD.arms[0].status === 'PREFLIGHT-FAILED')

  // hangMs and limitMs reach the rounds: a child that ends once (the preflight) and then prints FAIL and does not exit
  const cnt = join(dir, 'flip.count')
  const flip = w('flip.js', `const fs=require('fs');let n=0;try{n=+fs.readFileSync(${JSON.stringify(cnt)},'utf8')}catch(e){};fs.writeFileSync(${JSON.stringify(cnt)},String(n+1));console.error('FAIL x');if(n===0)process.exit(1);setInterval(()=>{},1000)`)
  const oF = join(dir, 'pF.json'), tF = Date.now()
  await tryit(() => quiet(() => probe(['--rounds', '2', '--hang-ms', '400', '--limit-ms', '5000', '--out', oF], { defs: dfs(['default'], { default: { argv: [flip] } }) })))
  const aF = JSON.parse(readFileSync(oF, 'utf8'))
  check('probe(): children that print FAIL and do not exit are HUNG after hangMs (not stuck after limitMs), killed, with threads: 2 of 2, in under 4 s', aF.arms[0].hung === 2 && aF.arms[0].stuck === 0 && aF.analysis.default === 'REPRODUCED' && aF.arms[0].hungThreads.length === 2 && Date.now() - tF < 4000)

  // the clocks of runOne
  const slow = w('slow.js', "setTimeout(() => console.error('FAIL x'), 250); setTimeout(() => process.exit(1), 400)")
  const late2 = w('late2.js', "require('child_process').spawn('sleep', ['1'], { stdio: ['ignore', 'inherit', 'inherit'] }); console.error('FAIL x'); process.exit(1)")
  const rSlow = await runOne([slow], { hangMs: 2000, limitMs: 5000 }), rLate2 = await runOne([late2], { hangMs: 3000, limitMs: 5000 })
  check('exitAfterVerdictMs runs from the FAIL line to the exit (about 150 ms here), verdictMs from the start to the FAIL line (250 ms or more)', rSlow.how === 'ended' && rSlow.exitAfterVerdictMs >= 50 && rSlow.exitAfterVerdictMs < 300 && rSlow.verdictMs >= 250)
  check('...and a descendant that holds the stream open for 1 s after the exit does not lengthen it: ended, exit within 300 ms, ms 900 or more', rLate2.how === 'ended' && rLate2.exitAfterVerdictMs < 300 && rLate2.ms >= 900)

  // what an unexpected child leaves behind
  const kill = w('kill.js', "console.error('FAIL x'); process.kill(process.pid, 'SIGKILL')")
  const long = w('long.js', "console.error('A'.repeat(150) + 'B'.repeat(150)); process.exit(3)")
  const mute = w('mute.js', "console.error('warning: x'); setInterval(() => {}, 1000)")
  const rKill = await runOne([kill], opts), rLong = await runOne([long], opts), rMute = await runOne([mute], { hangMs: 400, limitMs: 700 })
  check('a child killed by a signal after its FAIL lines is unexpected with code null and signal SIGKILL', rKill.how === 'unexpected' && rKill.code === null && rKill.signal === 'SIGKILL')
  check('stderrHead is all of a short stderr (301 characters here, kept whole), and the code (3) is kept', rLong.how === 'unexpected' && rLong.code === 3 && rLong.stderrBytes === 301 && rLong.stderrHead === 'A'.repeat(150) + 'B'.repeat(150) + '\n')
  check('a child that printed no FAIL line and did not end keeps what it printed: stuck-before-verdict, stderrHead "warning: x"', rMute.how === 'stuck-before-verdict' && rMute.stderrHead === 'warning: x\n')
  check('summarise keeps how, code, signal and stderr head of the first 3 unexpected, stuck and error records', (() => { const s = summarise('t', [], [rCode2, rKill, rMute, rBad]); return s.unexpectedSamples.length === 3 && s.unexpectedSamples[0].code === 2 && s.unexpectedSamples[1].signal === 'SIGKILL' && s.unexpectedSamples[2].how === 'stuck-before-verdict' && s.unexpectedSamples[2].stderrHead === 'warning: x\n' })())
  const later = w('later.js', "console.error('warning: x'); console.error('FAIL x'); process.exit(1)")
  const near2 = w('near.js', "console.error('xFAIL x'); console.error('FAILED: y'); process.exit(1)")
  const rLater = await runOne([later], opts), rNear = await runOne([near2], opts)
  check('a FAIL line after other stderr lines counts; "xFAIL x" and "FAILED: y" are not FAIL lines', rLater.how === 'ended' && rNear.how === 'unexpected' && rNear.code === 1 && rNear.verdictMs === null)
  // every timer runOne sets while f runs, still pending when f is done (the global timers are wrapped for the duration, so timers of other rows cannot offset the count)
  const pending = async (f) => {
    const live = new Set(), st = globalThis.setTimeout, ct = globalThis.clearTimeout
    globalThis.setTimeout = (fn, ms, ...x) => { const t = st((...y) => { live.delete(t); fn(...y) }, ms, ...x); live.add(t); return t }
    globalThis.clearTimeout = (t) => { live.delete(t); return ct(t) }
    try { await f() } finally { globalThis.setTimeout = st; globalThis.clearTimeout = ct }
    const n = live.size
    for (const t of live) ct(t)
    return n
  }
  const pEnded = await pending(() => runOne([end], { hangMs: 30000, limitMs: 60000 }))
  const pNoVerdict = await pending(() => runOne([ok], { hangMs: 30000, limitMs: 60000 }))
  const pHung = await pending(() => runOne([hang], { hangMs: 300, limitMs: 60000 }))
  check('runOne leaves no timer behind: a child that ended (its 30 s hang timer), one that ended with no verdict (its 60 s limit timer), one that hung', pEnded === 0 && pNoVerdict === 0 && pHung === 0)
  check('the thread snapshot is taken before the kill: a thread is asleep (S), none is Z, and wchan is not comm', rHang.threads.some((t) => t.state === 'S') && rHang.threads.every((t) => t.state !== 'Z' && t.wchan !== t.comm))

  // summarise
  check('summarise: latency quantiles are read from the sorted ended records only (n 7, p50 40, p90 70, p99 70, max 70; a stream-open record adds none)', (() => { const s = summarise('t', [], [...[70, 10, 40, 20, 60, 30, 50].map((ms) => ({ how: 'ended', exitAfterVerdictMs: ms })), { how: 'stream-open', exitAfterVerdictMs: null }]); return JSON.stringify(s.exitAfterVerdictMs) === '{"n":7,"p50":40,"p90":70,"p99":70,"max":70}' })())
  check('summarise: hungThreads keeps the threads and the verdict time of at most the first 5 hung records', (() => { const s = summarise('t', [], Array.from({ length: 7 }, () => rHang)); return s.hung === 7 && s.hungThreads.length === 5 && s.hungThreads.every((h) => (h.threads?.length ?? 0) >= 1 && typeof h.verdictMs === 'number' && h.stderrBytes === rHang.stderrBytes) })())
  check('summarise: the interval is over the hung count (1 of 4), not the ended count', JSON.stringify(summarise('t', [], [{ how: 'hung' }, { how: 'ended', exitAfterVerdictMs: 1 }, { how: 'ended', exitAfterVerdictMs: 2 }, { how: 'ended', exitAfterVerdictMs: 3 }]).hungWilson95) === JSON.stringify(wilson(1, 4)))

  // classification edges
  check('validity: 270 of 300 is DEGRADED (the 90 percent boundary), 269 of 300 is INVALID', validity(mkArm('a', { verdictRead: 270 })) === 'DEGRADED' && validity(mkArm('a', { verdictRead: 269 })) === 'INVALID')
  check('a default arm that did not run is INVALID and nothing is compared (never NOT-REPRODUCED)', (() => { const c = classifyArms([{ name: 'default', status: 'PREFLIGHT-FAILED', n: 0, verdictRead: 0 }, X('flag', 0)]); return c.default === 'INVALID' && c.arms.flag === 'NO-COMPARISON' })())
  check('one hang in the default arm is REPRODUCED (and UNDERPOWERED against none); an arm with 1 hang LOWERS, it does not REMOVE', (() => { const c = classifyArms([D(1), X('flag', 0)]), c2 = classifyArms([D(25), X('flag', 1)]); return c.default === 'REPRODUCED' && c.arms.flag === 'UNDERPOWERED' && c2.arms.flag === 'LOWERS' })())
  check('ALPHA is 0.01: 16 against 4 (p=0.0105) is NO-DETECTED-DIFFERENCE, 18 against 5 (p=0.0092) is LOWERS', classifyArms([D(16), X('flag', 4)]).arms.flag === 'NO-DETECTED-DIFFERENCE' && classifyArms([D(18), X('flag', 5)]).arms.flag === 'LOWERS')
  check('Wilson to 4 digits: 0 of 300 is [0, 0.012643], 11 of 300 is [0.020595, 0.064454] (z = 1.96 exactly)', (() => { const a = wilson(0, 300), b = wilson(11, 300); return a[0] === 0 && near(a[1], 0.012643, 1e-4) && near(b[0], 0.020595, 1e-4) && near(b[1], 0.064454, 1e-4) })())

  // the printed reading and coverage
  const part = [X('a', 0, { n: 250, verdictRead: 250, ended: 250 }), X('b', 0, { n: 250, verdictRead: 250, ended: 250 }), { name: 'c', status: 'NOT-RUN', n: 0, verdictRead: 0 }]
  const cl = coverageLine({ arms: part, settings: { roundsRequested: 300, roundsCompleted: 250, hangMs: 10000, limitMs: 60000 } })
  check('the coverage line: 2 of 3 arms ran, 250 of 300 rounds each (500 runs), no exit 10000 ms later', /^COVERAGE: 2 of 3 arms ran, 250 of 300 rounds each \(500 runs/.test(cl) && /no exit 10000 ms later/.test(cl))
  const none = [D(0), X('flag', 0)]
  const rl = readingLines({ arms: none, analysis: classifyArms(none), facts: { flags: { 'concurrent-sparkplug': { known: true, default: 'on' } } }, settings: { roundsRequested: 300, roundsCompleted: 300 } })
  check('the reading of a default arm that never hung gives the 95 percent UPPER bound (1.3%) and no sentence saying that it hung', rl.some((l) => /upper bound on its rate is 1\.3%/.test(l)) && !rl.some((l) => /the default arm hung/.test(l)))

  check('closure: a table listed child-last (30 under 20 under 10 under 1) still gives all three descendants of 1, and none of a process outside the tree', (() => { const t = [{ pid: 30, ppid: 20, state: 'S', comm: 'c' }, { pid: 20, ppid: 10, state: 'S', comm: 'b' }, { pid: 10, ppid: 1, state: 'S', comm: 'a' }, { pid: 99, ppid: 98, state: 'S', comm: 'z' }]; return closure(t, 1).map((k) => k.pid).sort((x, y) => x - y).join() === '10,20,30' })())
  const dl = [D(0, { verdictRead: 270, ended: 270, stuck: 30 }), X('flag', 0)]
  check('the reading says how many runs never printed a verdict for the DEFAULT arm too (30 of 300, stuck 30)', readingLines({ schema: SCHEMA, settings: { roundsRequested: 300, roundsCompleted: 300, hangMs: 10000, budgetS: 2000 }, facts: { flags: {} }, arms: dl, analysis: classifyArms(dl) }).some((l) => /^default arm: hung 0 of 270 verdicts read; 30 of 300 runs never printed a verdict \(stuck 30, unexpected 0, error 0\) \(INCONCLUSIVE\)/.test(l)))

  // --check: the checks that no earlier row reached, and the partial artifacts
  const chk = (o) => qs(() => { writeFileSync(tmp, JSON.stringify(o)); return checkArtifact(tmp) })
  const withRounds = { ...art, settings: { ...art.settings, roundsCompleted: 299 } }; withRounds.coverage = coverageLine(withRounds); withRounds.reading = readingLines(withRounds)
  check('--check fails n != roundsCompleted (coverage and reading re-derived, so only that check sees it)', chk(withRounds) === 1)
  const forged = { ...art, analysis: { ...art.analysis, default: 'NOT-REPRODUCED' } }; forged.coverage = coverageLine(forged); forged.reading = readingLines(forged)
  check('...even when the coverage and the reading were rewritten to agree with the forged analysis: only the analysis re-derive sees it', chk(forged) === 1)
  check('--check fails n != verdictRead + stuck + unexpected + errors (stuck raised by one, verdictRead untouched)', chk({ ...art, arms: [{ ...arms[0], stuck: 1 }, ...arms.slice(1)] }) === 1)
  check('--check fails a schema that is not this probe\'s', chk({ ...art, schema: 'x' }) === 1)
  check('--check passes the honest partial artifacts of this run (a NOT-RUN arm, a PREFLIGHT-FAILED arm)', qs(() => checkArtifact(o2)) === 0 && qs(() => checkArtifact(o3)) === 0)

  // facts: the instrument's own readings of the machine
  const g = gather(), cg = '/sys/fs/cgroup/cpu.max'
  check('gather(): node version, V8 version and core counts are the process\'s own, and the cgroup file is read', g.node.version === process.version && g.node.v8 === process.versions.v8 && g.cpu.cpusSeen === cpus().length && g.cpu.availableParallelism === availableParallelism() && (!existsSync(cg) || g.cpu.cgroupCpuMax === readFileSync(cg, 'utf8').trim()))

  // the entry point: what a workflow step reads is the exit code
  const me = fileURLToPath(import.meta.url), goodf = join(dir, 'good.json'), badf = join(dir, 'bad.json')
  writeFileSync(goodf, JSON.stringify(art)); writeFileSync(badf, JSON.stringify({ ...art, arms: [{ ...arms[0], hung: 26 }, ...arms.slice(1)] }))
  const sc = (...a) => spawnSync(process.execPath, [me, ...a], { encoding: 'utf8', timeout: 60000 })
  check('main: --check exits 0 on an artifact that re-derives and 1 on one that does not; the probe exits 3 when the budget is spent before round 1', sc('--check', goodf).status === 0 && sc('--check', badf).status === 1 && sc('--rounds', '2', '--hang-ms', '1000', '--limit-ms', '5000', '--budget-s', '-1', '--out', join(dir, 'cli.json')).status === 3)
  const grace = Number(/export const GRACE_MS = (\d+)/.exec(readFileSync('scripts/child-verdict.mjs', 'utf8'))?.[1])
  const wfl = readFileSync('.github/workflows/runner-hang-probe.yml', 'utf8'), jobMin = Number(/timeout-minutes: (\d+)/.exec(wfl)?.[1])
  check('defaults: --hang-ms is the harness\'s GRACE_MS, --rounds 300 (as the workflow\'s input), --limit-ms 60000, --budget-s 2000 (inside three quarters of the job\'s timeout), --out the file the workflow places', DEFAULTS.hangMs === grace && DEFAULTS.rounds === 300 && wfl.includes("default: '300'") && DEFAULTS.limitMs === 60000 && DEFAULTS.budgetS === 2000 && DEFAULTS.budgetS <= 0.75 * jobMin * 60 && wfl.includes(DEFAULTS.out))

  console.log(`\n${failed === 0 ? 'OK' : 'FAILED'}: ${ran - failed} of ${ran} rows passed`)
  return failed === 0 ? 0 : 1
}

/** Run the rows in a fresh directory. A row that throws is a FAIL line (a crash is a defect found, never silence), and whatever a broken kill left alive is killed at the end, by pid. */
export const selfTest = async () => {
  const dir = mkdtempSync(join(tmpdir(), 'runner-hang-probe-selftest-'))
  try { return await rows(dir) } catch (e) { console.log(`FAIL  the self-test threw: ${String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')}`); return 1 } finally {
    for (const pid of SPAWNED) { for (const k of descendants(pid) ?? []) { try { process.kill(k.pid, 'SIGKILL') } catch (_) {} } try { process.kill(pid, 'SIGKILL') } catch (_) {} } // catch-ok: already gone
    rmSync(dir, { recursive: true, force: true })
  }
}

// ------------------------------------------------------------------ main

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2)
  const done = (code) => { process.exitCode = code }
  if (argv.includes('--self-test')) selfTest().then(done, (e) => { console.error(e); done(1) })
  else if (argv.includes('--check')) done(checkArtifact(arg(argv, '--check'), arg(argv, '--run-id', undefined)))
  else probe(argv).then(done, (e) => { console.error(e); done(1) })
}
