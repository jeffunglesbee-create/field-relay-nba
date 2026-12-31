#!/usr/bin/env node
/**
 * Does the retired-id HARNESS lose a child to the hang on a GitHub runner, as it is run, and does the V8 flag remove it there?
 *
 * WHY. The first dispatch of scripts/runner-hang-probe.mjs (Repo run 52866938944, 2026-12-31 00:02Z, outbox/cc-session-2026-12-29-child-verdict.md section 13) ran the mutant child 'a hit is never recorded'
 * (m3) ALONE, 900 times, on a runner: Node v24.24.0, --concurrent-sparkplug ON, 4 cores. It never hung (0 of 300 in each of three arms, upper bound 1.3 percent). In the 92 Repo guards and Deploy RELAY Worker
 * runs of 2026-12-28 to 12-30 the same child hung in 8 of 92 runs of scripts/mutate-check-retired-model-ids.mjs (Fisher p = 7.2e-6 against 0 of 300). So the child is not the whole of it. That 8 of 92 is a LOGGED
 * count over different VMs and over two ways of detecting a hang (a stall at the 120 s limit before cf25bde1, a child read by its verdict after the 10 s grace since), all 8 of them in the later 46 steps (from 2026-12-29
 * 11:08Z): it is not one stable per-run rate (outbox/runner-hang-patterns-2026-12-30.md). The artifact prints this VM's default arm beside both counts and claims neither. What differs is
 * the harness's own conditions (two baselines in parallel, nine other children, its runChild helper, one process tree) or the job and the VM it ran in. This probe runs the REAL harness, whole, and asks
 * the first half. Owner, 2026-12-31: "Yes", to "Should I add a dispatch that runs the real retired-id harness about 100 times on a runner, as it is and with `--no-concurrent-sparkplug`?".
 *
 * WHAT IT DOES.
 *   1. Prints the facts (the first probe's gather()): node, V8, the default of --concurrent-sparkplug, cores, kernel, image; and the sha256 of the files it measures.
 *   2. Runs two arms, ROUNDS times each, serially, in rotated order, so that both arms see the same load and each position equally often:
 *        default                   the harness as guards ran it until 2026-12-31: node scripts/mutate-check-retired-model-ids.mjs with ONE removal, the flag taken out of the argv of the child it starts (a copy, scripts/.runner-harness-probe-default-arm-<pid>.mjs, removed when the run ends)
 *        no-concurrent-sparkplug   node scripts/mutate-check-retired-model-ids.mjs as committed: the flag is first in the child's argv (owner, 2026-12-31: "Yes to no concurrent sparkplug"; before that commit this arm was the copy and the default arm the file)
 *      THE OWNER'S WORDING WAS `NODE_OPTIONS=--no-concurrent-sparkplug`, AND NODE REFUSES IT: `NODE_OPTIONS=--no-concurrent-sparkplug node -e 0` prints "--no-concurrent-sparkplug is not allowed in NODE_OPTIONS"
 *      and exits 9 on Node 24.24.0 and on 22.24.0 (probed 2026-12-31). The flag therefore goes where the first probe put it, on the child's own argv; the harness process and the two grandchildren the child starts run on
 *      default V8 flags in both arms. The arm is proved to differ only by the flag: the default copy is the committed harness with one anchor replaced (asserted unique and applied; a harness that lost its flag is an error by name), and a self-test row watches /proc for a child started
 *      with the flag in the flag arm and in no other.
 *   3. READS each run by what the harness printed, not by the exit alone. The harness reads a child that printed its verdict and did not end by that verdict after 10 s and says so: a line "NOTE: k of n self-test runs
 *      were read by their verdict and not by their exit (labels)", k child lines and k HUNG lines. A harness run is 'hung' when k >= 1 and the run is otherwise clean (exit 0, 10 of 10 mutations caught, 12 of 12 children
 *      counted, every line in a format this probe reads). A run that is not clean for any other reason is 'unexpected', is kept out of both 'ended' and 'hung', and counts against any claim (lost runs, as in the
 *      first probe). A harness that printed its last line and did not end is 'unexpected' too and is counted on its own (harnessExitHung): the harness ends with process.exit like its child does.
 *
 * PREMISES (Rule 100), each with the one command that would refute it:
 *   - 'NODE_OPTIONS can carry the flag': REFUTED, see above. Command: NODE_OPTIONS=--no-concurrent-sparkplug node -e 0; echo $?
 *   - 'the harness's own NOTE line says how many children were read by their verdict': two real local outputs on Node 24.24.0, one with k=0 and one with k=1 (a matching child line and HUNG line), are fixtures in the
 *     self-test. Refuted by: the fixture rows, and any run whose lines disagree (it is 'unexpected' by name). A HUNG line for a child that had EXITED and kept a stream open is not a child read by its verdict:
 *     it is 'unexpected' with its own reason and its account kept (the harness prints it with k not counting it; probed on a copy of the harness, review of 2026-12-31).
 *   - 'a run that is not clean may be read as no hang': it may not. Every reason a run is not clean is recorded on the run and the first three are kept in the artifact.
 *   - 'the arms are the same harness': one anchor, applied once; the self-test row puts the removed text back into the default copy and requires the committed harness back, byte for byte.
 *   - 'the rate on the runner is the rate here': NOT assumed. Locally (outbox/runner-harness-probe-local-node24-2026-12-31.json, this probe, Node 24.24.0, 4 cores) the labels of the children read by their verdict
 *     differ from the runner's 8 of 92, which were all 'a hit is never recorded'. The artifact counts labels and claims no label, and lists the rounds in which a hung run fell, so that a burst can be seen.
 *
 * NOT COVERED (Rule 91). ONE runner VM at ONE time; the ten mutants and two baselines of ONE harness, run as the harness runs them, but alone on the VM, 200 times in a row as children of a Node process (guards.yml
 * runs it once, as a child of bash, after the earlier steps of a job: their load, their leftovers, their memory); not the score harness's 165 children; not other VMs, images or hours; not a cause (the harness's own thread dump is kept for the first three hung runs, not a stack). The grandchildren
 * and the harness itself are on default V8 flags in both arms. The flag arm is compared with the default arm at alpha 0.01 and never with anything else. POWER: at 100 rounds a removal reaches p < 0.01 only if the
 * default arm has at least 8 hung runs (p = 0.0068 against 0 of 100; 7 give p = 0.0140); at a per-run rate of 8.7 percent that happens 65 percent of the time, at 15 percent 99 percent, at 4 percent 5 percent. At a lower count the
 * answer is UNDERPOWERED, and that the default arm hangs AT ALL is still an answer to the question this probe asks. At a rate of 17 percent (8 of 46, the logged rate since 2026-12-29 11:08Z) it happens 99.7 percent
 * of the time; a default arm with NO hung run in 100 has probability 1.1e-4 at 8.7 percent and 8e-9 at 17 percent, IF the rate were constant, which the logged record does not show it to be.
 * At 1000 rounds (the workflow's limit since 2026-12-31) the same threshold, 8 hung runs (p = 0.0077 against 0 of 1000), is reached with probability 0.78 at 1 percent per run and 0.999 at 2 percent (0.011 and 0.25 at 300 rounds), if the rate is constant, the runs are independent and the flag arm hangs none.
 * A process the harness leaves alive after it ends, and one a killed harness starts while it is being listed, are neither killed nor recorded: 51 real harness runs and 14 of 14 real limit kills left none (the review of 2026-12-31), and the
 * race is shown only on a double that starts a process every 3 ms. The default copy of an interrupted run stays in scripts/ (git-ignored) until the VM is gone.
 *
 *   node scripts/runner-harness-probe.mjs               the probe (a runner; deletes the old --out, writes it again; exit 0 every run of every round was clean, 3 an honest partial answer)
 *   node scripts/runner-harness-probe.mjs --rounds 100 --hang-ms 10000 --limit-ms 300000 --budget-s 1800 --out FILE
 *   node scripts/runner-harness-probe.mjs --self-test   the parser, the judge, the driver on test doubles, the statistics wiring, and the real harness once in each arm
 *   node scripts/runner-harness-probe.mjs --check FILE [--run-id ID]   re-derive an artifact's counts, analysis, interval, coverage line and reading from its own counts
 */
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { applyOnce, wilson, fisher, armOrder, snapshot, descendants, SPAWNED, headTail, summarise, validity, lost, classifyArms, exitCodeFor, rateText, gather, ALPHA } from './runner-hang-probe.mjs'

/** v1 (until 2026-12-31): the default arm was the harness untouched and the flag arm a copy with the flag inserted. v2: the committed harness carries the flag, so the default arm is a copy with it taken out. --check reads both. */
export const SCHEMA_V1 = 'field.runner-harness-probe.v1'
export const SCHEMA = 'field.runner-harness-probe.v2'
export const HARNESS = 'scripts/mutate-check-retired-model-ids.mjs'
export const FLAG = '--no-concurrent-sparkplug'
export const DEFAULT_COPY = `scripts/.runner-harness-probe-default-arm-${process.pid}.mjs`
/** The one place the flag goes: the argv of the child the harness starts (runChild(process.execPath, [...report flags, file, '--self-test'])). [without the flag, with it]: the committed harness has the second since 2026-12-31 (owner: "Yes to no concurrent sparkplug"), the default arm's copy is the committed harness with the second turned back into the first. */
export const ANCHOR_ARGV = ["runChild(process.execPath, ['--report-on-signal',", `runChild(process.execPath, ['${FLAG}', '--report-on-signal',`]
/** Two baselines run before the mutants. */
export const BASELINES = 2
/** What the harness's own logs hold (outbox/runner-hang-patterns-2026-12-30.md): the retired-id child hung in 8 of 92 runs, and all 8 fell in the later 46 (from 2026-12-29 11:08Z). Logged, not measured here. */
export const LOGGED = { all: { hung: 8, n: 92 }, later: { hung: 8, n: 46 } }
export const DEFAULTS = { rounds: 100, hangMs: 10000, limitMs: 300000, budgetS: 1800, out: 'outbox/runner-harness-probe-latest.json' }

// ------------------------------------------------------------------ what the harness prints (pure)

export const RE = {
  final: /^NOTE: (\d+) of (\d+) self-test runs were read by their verdict and not by their exit(?: \((.*)\))?\n/m,
  summary: /^(\d+) mutations: (\d+) caught, (\d+) not caught, not applied or errored$/m,
  child: /^ {2}NOTE {2}(.*?) \(([^()]*)\): the self-test printed its verdict \((ok|a FAIL line)\) and did not end; it was killed after (\d+) ms and read by that verdict$/,
  hung: /^ {2}HUNG {2}(.*?) \(([^()]*)\) after (\d+) ms, (its verdict printed|no verdict printed): (.*)$/,
}

/** Read the harness's stdout into counts and lines. Nothing is concluded here: a line this does not recognise is returned in `unparsed`, never skipped. */
export const parseHarness = (out) => {
  const lines = out.split('\n')
  const f = RE.final.exec(out), s = RE.summary.exec(out)
  const childLines = lines.filter((l) => l.startsWith('  NOTE  '))
  const hungLines = lines.filter((l) => l.startsWith('  HUNG  '))
  return {
    final: f ? { k: Number(f[1]), n: Number(f[2]), labels: f[3] === undefined ? [] : f[3].split('; ') } : null,
    summary: s ? { mutations: Number(s[1]), caught: Number(s[2]), bad: Number(s[3]) } : null,
    children: childLines.map((l) => RE.child.exec(l)).filter(Boolean).map((m) => ({ label: m[1], file: m[2], verdict: m[3], killedMs: Number(m[4]) })),
    hung: hungLines.map((l) => RE.hung.exec(l)).filter(Boolean).map((m) => ({ label: m[1], file: m[2], waitedMs: Number(m[3]), verdictPrinted: m[4] === 'its verdict printed', exitedOpen: m[5].startsWith('the process had exited') })),
    unparsed: [...childLines.filter((l) => !RE.child.test(l)), ...hungLines.filter((l) => !RE.hung.test(l))],
    errors: lines.filter((l) => l.startsWith('  ERROR ')).length,
    notCaught: lines.filter((l) => /^(NOT CAUGHT|NOT APPLIED|ERROR) /.test(l)).length,
    failed: lines.some((l) => l.startsWith('FAIL: ')),
  }
}

/**
 * Say what one harness run was. st = { code, signal, exitHung }. A run is CLEAN when nothing about it needs an explanation: the harness exited 0, every mutation was caught, the NOTE line counts every child
 * (mutations + 2 baselines), and its k, its child lines, its HUNG lines and its labels all agree. how: 'hung' (clean, k >= 1), 'ended' (clean, k = 0), 'unexpected' (anything else, with the reasons).
 */
export const judgeRun = (p, st) => {
  const why = []
  if (st.exitHung) why.push('the harness printed its NOTE line and did not end (or close its streams) within the hang time')
  else if (st.signal) why.push(`the harness was ended by ${st.signal}`)
  else if (st.code !== 0) why.push(`the harness exited with code ${st.code}`)
  if (!p.final) why.push('no "NOTE: k of n" line')
  if (!p.summary) why.push('no "N mutations" line')
  else {
    if (p.summary.caught !== p.summary.mutations || p.summary.bad !== 0) why.push(`${p.summary.caught} of ${p.summary.mutations} mutations caught, ${p.summary.bad} not caught, not applied or errored`)
    if (p.final && p.final.n !== p.summary.mutations + BASELINES) why.push(`the NOTE line counts ${p.final.n} self-test runs; ${p.summary.mutations} mutations and ${BASELINES} baselines are ${p.summary.mutations + BASELINES}`)
  }
  if (p.final) {
    if (p.children.length !== p.final.k) why.push(`${p.children.length} child NOTE lines for k=${p.final.k}`)
    if (p.hung.filter((h) => !h.exitedOpen).length !== p.final.k) why.push(`${p.hung.filter((h) => !h.exitedOpen).length} HUNG lines for k=${p.final.k}`)
    if (p.final.labels.join('; ') !== p.children.map((c) => c.label).join('; ')) why.push('the labels in the NOTE line are not the labels of the child NOTE lines, in order')
  }
  if (p.hung.some((h) => !h.verdictPrinted)) why.push('a HUNG line says no verdict was printed')
  if (p.hung.some((h) => h.exitedOpen)) why.push(`${p.hung.filter((h) => h.exitedOpen).length} HUNG line(s) for a child that had exited and kept a stream open: read by its exit, not by its verdict, so k does not count it`)
  if (p.unparsed.length) why.push(`${p.unparsed.length} NOTE or HUNG line(s) in a format this probe does not read`)
  if (p.errors) why.push(`${p.errors} ERROR line(s)`)
  if (p.notCaught) why.push(`${p.notCaught} mutation line(s) that are not CAUGHT`)
  if (p.failed) why.push('a "FAIL:" line (a baseline was not green)')
  const k = p.final ? p.final.k : null
  return { how: why.length ? 'unexpected' : k > 0 ? 'hung' : 'ended', reasons: why, n: p.final ? p.final.n : null, k, labels: p.children.map((c) => c.label), killedMs: p.children.map((c) => c.killedMs) }
}

/** From the first HUNG line to the last child NOTE line: what the harness wrote about the child it read by its verdict, thread dump included. Capped. */
export const hungText = (out) => {
  const l = out.split('\n')
  const a = l.findIndex((x) => x.startsWith('  HUNG  '))
  if (a < 0) return undefined
  let b = a
  l.forEach((x, i) => { if (x.startsWith('  NOTE  ')) b = i })
  return l.slice(a, b + 1).join('\n').slice(0, 3000)
}

// ------------------------------------------------------------------ one harness run

/**
 * Run the harness once and say how it ended. how is one of
 *   ended | hung | unexpected   judgeRun(): the process closed, or printed its NOTE line and did not end (unexpected, exitHung)
 *   stuck-before-verdict        no NOTE line limitMs after the start; killed with its descendants, its threads and descendants recorded
 *   error                       the process could not be started
 */
export const runHarness = (argv, { hangMs, limitMs, cwd = process.cwd(), cmd = process.execPath, env = process.env }) => new Promise((resolve) => {
  const t0 = Date.now()
  let child
  try { child = spawn(cmd, argv, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { resolve({ how: 'error', error: e.message }); return }
  if (child.pid) SPAWNED.add(child.pid)
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8')
  let stdout = '', stderr = '', noteAt = null, exitedAt = null, done = false, hangTimer = null
  const finish = (kind, st = {}) => {
    if (done) return
    done = true
    clearTimeout(hangTimer); clearTimeout(limitTimer)
    const live = kind === 'limit' || kind === 'hang'
    const threads = live ? snapshot(child.pid) : undefined
    const kids = live ? descendants(child.pid) : undefined
    if (live) {
      try { child.kill('SIGKILL') } catch (_) {} // catch-ok: the process exited between the decision and the kill
      for (const k of kids ?? []) { try { process.kill(k.pid, 'SIGKILL') } catch (_) {} } // catch-ok: the descendant ended between the listing and the kill
    }
    child.stdout.destroy(); child.stderr.destroy()
    const now = Date.now(), ms = now - t0
    if (kind === 'error') { resolve({ how: 'error', error: st.error, ms }); return }
    const parsed = parseHarness(stdout)
    const j = kind === 'limit'
      ? { how: 'stuck-before-verdict', reasons: [`no NOTE line ${limitMs} ms after the start`], n: null, k: null, labels: [], killedMs: [] }
      : judgeRun(parsed, { code: st.code, signal: st.signal, exitHung: kind === 'hang' })
    resolve({
      ...j, pid: child.pid, ms, code: st.code, signal: st.signal, exitHung: kind === 'hang',
      noteMs: noteAt === null ? null : noteAt - t0, exitAfterNoteMs: noteAt === null || kind !== 'close' ? null : Math.max(0, (exitedAt ?? now) - noteAt),
      stdoutBytes: stdout.length, stderrBytes: stderr.length, threads, descendants: kids,
      hungText: parsed.hung.length ? hungText(stdout) : undefined,
      stdoutHead: j.how === 'unexpected' || j.how === 'stuck-before-verdict' ? headTail(stdout) : undefined,
      stderrHead: j.how === 'unexpected' || j.how === 'stuck-before-verdict' ? headTail(stderr) : undefined,
    })
  }
  const limitTimer = setTimeout(() => finish('limit'), limitMs)
  const seen = () => {
    if (noteAt !== null || !RE.final.test(stdout)) return
    noteAt = Date.now()
    clearTimeout(limitTimer) // from here the hang timer decides: a NOTE line printed late must not be read as 'nothing printed'
    hangTimer = setTimeout(() => finish('hang'), hangMs)
  }
  child.stdout.on('data', (d) => { stdout += d; seen() })
  child.stderr.on('data', (d) => { stderr += d })
  child.on('error', (e) => finish('error', { error: e.message }))
  child.on('exit', () => { exitedAt = Date.now() })
  child.on('close', (code, signal) => { seen(); finish('close', { code, signal }) })
})

// ------------------------------------------------------------------ one arm (pure)

const q = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] : null)
const stat = (arr) => { const s = [...arr].sort((a, b) => a - b); return { n: s.length, p50: q(s, 0.5), p90: q(s, 0.9), max: s.length ? s[s.length - 1] : null } }

/**
 * Count the records of one arm with the first probe's summarise (every record exactly once: n = verdictRead + stuck + unexpected + errors, verdictRead = ended + hung, streamOpen is 0 here),
 * then add what only a harness run has: the children read by their verdict, by label, over the CLEAN runs only (a run that is not clean says nothing about its children).
 */
export const summariseHarness = (name, flags, records, extra = {}) => {
  const { exitAfterVerdictMs, hungThreads, unexpectedSamples, ...base } = summarise(name, flags, records)
  const clean = records.filter((r) => r.how === 'ended' || r.how === 'hung')
  const hungRuns = records.filter((r) => r.how === 'hung')
  const byLabel = {}
  for (const r of hungRuns) for (const l of r.labels) byLabel[l] = (byLabel[l] ?? 0) + 1
  const exitCodes = {}
  for (const r of records) { const key = r.signal ? `signal ${r.signal}` : r.code === undefined ? 'none' : `exit ${r.code}`; exitCodes[key] = (exitCodes[key] ?? 0) + 1 }
  return {
    ...base,
    children: { run: clean.reduce((s, r) => s + r.n, 0), perRun: clean.length ? clean[0].n : null, byVerdict: hungRuns.reduce((s, r) => s + r.k, 0), byLabel, killedAfterMs: stat(hungRuns.flatMap((r) => r.killedMs)) },
    durationMs: stat(records.map((r) => r.ms).filter(Number.isFinite)),
    exitCodes,
    // one string per run, in the order the arm ran them: "round position how k ms" (round = the run's place in the arm, position 0 = the arm ran first in its round)
    perRun: records.map((r, i) => `${i + 1} ${r.pos ?? 'none'} ${r.how} ${r.k ?? 'none'} ${r.ms ?? 'none'}`),
    harnessExitHung: records.filter((r) => r.exitHung).length,
    hungSamples: hungRuns.slice(0, 3).map((r) => ({ labels: r.labels, killedMs: r.killedMs, text: r.hungText })),
    unexpectedSamples: records.filter((r) => r.how === 'unexpected' || r.how === 'stuck-before-verdict' || r.how === 'error').slice(0, 3).map((r) => ({ how: r.how, code: r.code, signal: r.signal, reasons: r.reasons, error: r.error, hungText: r.hungText, stdoutHead: r.stdoutHead, stderrHead: r.stderrHead, threads: r.threads, descendants: r.descendants })),
    ...extra,
  }
}

// ------------------------------------------------------------------ the arms' files

export const armDefs = ({ real, copy }) => [
  { name: 'default', flags: [], argv: [copy] },
  { name: 'no-concurrent-sparkplug', flags: [FLAG], argv: [real], needs: 'concurrent-sparkplug' },
]

const sha = (t) => createHash('sha256').update(t).digest('hex')

/** The default arm's copy of the harness: the committed source with the flag taken out of the child's argv (ANCHOR_ARGV applied once, backwards). Throws when the committed harness does not have the flagged argv exactly once, so a harness that lost its flag is an error by name and never two arms without it. */
export const defaultCopyOf = (src) => {
  const copy = applyOnce(src, [ANCHOR_ARGV[1], ANCHOR_ARGV[0]], 'the harness child argv, flagged')
  if (copy === src) throw new Error('the default copy equals the harness: nothing was applied')
  return copy
}

/** Write the default arm's copy next to the harness (its imports are relative to scripts/) and return the arms, what to clean up, and what was measured. */
export const prepareArms = (harness = HARNESS, copyPath = DEFAULT_COPY) => {
  const src = readFileSync(harness, 'utf8')
  const copy = defaultCopyOf(src)
  writeFileSync(copyPath, copy)
  const read = (p) => (existsSync(p) ? sha(readFileSync(p, 'utf8')) : null)
  return {
    defs: armDefs({ real: harness, copy: copyPath }),
    cleanup: () => rmSync(copyPath, { force: true }),
    subject: { harness, defaultArmCopy: copyPath, removed: FLAG, anchor: ANCHOR_ARGV[1], sha256: { harness: sha(src), defaultArmCopy: sha(copy), checkScript: read('scripts/check-retired-model-ids.mjs'), childVerdict: read('scripts/child-verdict.mjs') } },
  }
}

// ------------------------------------------------------------------ the reading

export const coverageLine = (art) => {
  const ran = art.arms.filter((a) => a.status === 'RAN')
  const per = ran[0]?.children?.perRun
  return `COVERAGE: ${ran.length} of ${art.arms.length} arms ran, ${art.settings.roundsCompleted} of ${art.settings.roundsRequested} rounds each (${ran.reduce((s, a) => s + a.n, 0)} harness runs, ${ran.reduce((s, a) => s + a.verdictRead, 0)} of them clean, serial, order rotated every round) on ONE runner VM at ONE time; ` +
    `one run is the WHOLE real harness${per ? ` (${per} children: ${BASELINES} baselines in parallel, then the mutants one after the other)` : ''}; hung = a run that was otherwise clean and had at least one child read by its verdict (it printed its verdict and was alive ${art.settings.childGraceMs} ms later, the harness's own GRACE_MS); ` +
    `${art.schema === SCHEMA_V1 ? "the flag arm is a copy of the harness with the flag on its child's argv" : "the default arm is a copy of the harness with the flag taken out of its child's argv and the flag arm is the harness as committed (the flag first in its child's argv)"}, the harness itself and the grandchildren on default V8 flags in both arms; NOT covered: earlier steps of a job (their load and leftovers), the score harness's 165 children, other VMs, other hours, any cause.`
}

const labelsText = (a) => {
  const e = Object.entries(a.children?.byLabel ?? {}).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
  return e.length ? e.map(([l, c]) => `${l} ${c}`).join(', ') : 'none'
}

/** What each label of the first probe's classification says, in the words of its own rule (classifyArms): printed in the reading so that no label is read alone. */
const KEY = {
  REPRODUCED: 'the default arm had at least one clean harness run with a child read by its verdict',
  'NOT-REPRODUCED': 'the default arm had none, and every harness run in it was clean',
  INCONCLUSIVE: 'the harness runs that were not clean could change the answer, or the default arm had none and some runs were not clean',
  INVALID: 'under 90 percent of that arm\'s harness runs were clean',
  'NO-COMPARISON': 'neither arm had a hung run, or the default arm was INVALID: nothing to compare',
  CONTROL: '--concurrent-sparkplug is OFF by default here, so the flag changes nothing: two samples of one command',
  HIGHER: 'more hung runs than default, p below alpha',
  REMOVES: 'none where default had some, p below alpha',
  LOWERS: 'fewer than default, p below alpha',
  'NO-DETECTED-DIFFERENCE': 'p at or above alpha, and 0 hung runs in the arm would have reached alpha',
  UNDERPOWERED: 'p at or above alpha, and even 0 hung runs in the arm would not have reached alpha against the default arm\'s count',
}

/** Mechanical sentences about the arms: each states what was counted, none states a cause. */
export const readingLines = (art) => {
  const a = art.arms, an = art.analysis, lines = [], d = a[0]
  const f = art.facts.flags?.['concurrent-sparkplug']
  const lostText = (x) => (lost(x) > 0 ? `; ${lost(x)} of ${x.n} harness runs were not clean (stuck ${x.stuck}, unexpected ${x.unexpected}, error ${x.errors}, harness did not end ${x.harnessExitHung})` : '')
  lines.push(`default arm (${art.schema === SCHEMA_V1 ? 'the harness as it is' : "the harness with the flag taken out of its child's argv"}): ${d.status === 'RAN' ? `${d.hung} of ${d.verdictRead} clean harness runs had a child read by its verdict${lostText(d)}` : d.status} (${an.default})`)
  for (const x of a.slice(1)) {
    const p = an.fisherP[x.name], pa = an.fisherPAdversarial?.[x.name]
    lines.push(`${x.name}: ${x.status === 'RAN' ? `${x.hung} of ${x.verdictRead} clean harness runs had a child read by its verdict${lostText(x)}` : x.status} (${an.arms[x.name]}${p !== undefined ? `, Fisher p=${p.toExponential(2)} against default` : ''}${pa !== undefined ? `; p=${pa.toExponential(2)} with the runs that were not clean counted against the claim` : ''})`)
  }
  for (const x of a) if (x.status === 'RAN') lines.push(`${x.name}: children read by their verdict ${x.children.byVerdict} of ${x.children.run}, by label: ${labelsText(x)}`)
  lines.push(!f ? 'the default of --concurrent-sparkplug was not recorded'
    : !f.known ? "--concurrent-sparkplug is not listed by this node's V8"
    : f.default === 'off' ? '--concurrent-sparkplug is OFF by default on this node: the no-concurrent-sparkplug arm is the same command as default (a control, two samples of one command)'
    : '--concurrent-sparkplug is ON by default on this node')
  if (an.default === 'NOT-REPRODUCED') lines.push(`the default arm lost no child to a hang in ${d.verdictRead} clean harness runs on this VM: there is no hang in it for a flag to remove; the 95% upper bound on its per-run rate is ${(d.hungWilson95[1] * 100).toFixed(1)}%${a.slice(1).some((x) => x.status === 'RAN' && x.hung > 0) ? '; an arm that did have hung runs is compared with it above the other way round' : ''}`)
  if (an.default === 'INCONCLUSIVE') lines.push(`the default arm had no hung run, but ${lost(d)} of ${d.n} harness runs were not clean: nothing is concluded about hanging`)
  if (d.status === 'RAN' && d.verdictRead > 0) lines.push(`this VM's default arm, ${rateText(d)}, against the logged counts of the harness (other VMs, not one rate, see the header of scripts/runner-harness-probe.mjs): ${LOGGED.all.hung} of ${LOGGED.all.n} (Fisher p=${fisher(d.hung, d.verdictRead, LOGGED.all.hung, LOGGED.all.n).toExponential(2)}) and ${LOGGED.later.hung} of ${LOGGED.later.n} since 2026-12-29 11:08Z (Fisher p=${fisher(d.hung, d.verdictRead, LOGGED.later.hung, LOGGED.later.n).toExponential(2)}), two-sided`)
  for (const x of a) if (x.status === 'RAN' && x.hung > 0) { const r = (x.perRun ?? []).map((s) => s.split(' ')).filter((s) => s[2] === 'hung').map((s) => s[0]); lines.push(`${x.name}: hung in round${r.length === 1 ? '' : 's'} ${r.slice(0, 20).join(', ')}${r.length > 20 ? ` and ${r.length - 20} more` : ''} of ${x.n}`) }
  const used = [...new Set([an.default, ...Object.values(an.arms)])].filter((l) => KEY[l])
  lines.push(`key: alpha ${ALPHA}, Fisher exact two-sided; ${used.map((l) => `${l}: ${KEY[l]}`).join('; ')}`)
  if (art.settings.roundsCompleted < art.settings.roundsRequested) lines.push(`STOPPED EARLY: ${art.settings.roundsCompleted} of ${art.settings.roundsRequested} rounds ran (the ${art.settings.budgetS} s time budget); every arm has ${art.settings.roundsCompleted}`)
  return lines
}

// ------------------------------------------------------------------ the probe

const arg = (argv, k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1] }

export const probe = async (argv, deps = {}) => {
  const rounds = Number(arg(argv, '--rounds', DEFAULTS.rounds)), hangMs = Number(arg(argv, '--hang-ms', DEFAULTS.hangMs)), limitMs = Number(arg(argv, '--limit-ms', DEFAULTS.limitMs))
  const budgetMs = Number(arg(argv, '--budget-s', DEFAULTS.budgetS)) * 1000, out = arg(argv, '--out', DEFAULTS.out)
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error(`--rounds must be a whole number of at least 1 (got ${arg(argv, '--rounds', DEFAULTS.rounds)})`)
  if (!(budgetMs > 0)) throw new Error(`--budget-s must be a number of seconds above 0 (got ${arg(argv, '--budget-s', DEFAULTS.budgetS)}): with no budget a run is stopped only by the job's own timeout and leaves no artifact`)
  if (!(hangMs > 0) || !(limitMs > hangMs)) throw new Error(`--hang-ms must be above 0 and below --limit-ms (got ${hangMs} and ${limitMs}): a NOTE line printed late must have time to be read as a hang`)
  // the harness's own grace for a child that printed its verdict: read from the file the harness uses, so the coverage line states what the harness did and not what this probe waited
  const grace = /\bGRACE_MS = (\d+)\b/.exec(readFileSync('scripts/child-verdict.mjs', 'utf8'))
  if (!grace) throw new Error('GRACE_MS is not found in scripts/child-verdict.mjs')
  const childGraceMs = Number(grace[1])
  rmSync(out, { force: true }) // an artifact left by an earlier run is not this run's evidence: a run that fails leaves none
  const now = deps.now ?? Date.now
  const started = new Date().toISOString(), t0 = now()
  const facts = (deps.gather ?? gather)()
  console.log(`FACTS ${JSON.stringify(facts, null, 1)}`)
  const prepared = (deps.prepare ?? prepareArms)()
  try {
    const defs = prepared.defs
    const live = [], notRun = [], preflights = {}
    for (const d of defs) {
      if (d.needs && !facts.flags[d.needs].known) { notRun.push({ name: d.name, flags: d.flags, status: 'NOT-RUN', reason: `--${d.needs} is not listed by node --v8-options on this runner; the committed harness carries it on its children's argv, and Node refuses an option it does not know (exit 9, probed 2026-12-31 with a made-up flag), so that harness cannot start its children on this node`, n: 0, verdictRead: 0 }); continue }
      // The preflight asks that the arm is the harness as described: clean. A run in which a child is read by its verdict is the thing measured, so it passes; the run is kept out of the counts either way.
      const r = await runHarness(d.argv, { hangMs, limitMs })
      const pre = { how: r.how, ms: r.ms, k: r.k, labels: r.labels }
      if (r.how !== 'ended' && r.how !== 'hung') { notRun.push({ name: d.name, flags: d.flags, status: 'PREFLIGHT-FAILED', reason: `preflight run: ${r.how} (code ${r.code}): ${(r.reasons ?? [r.error]).join('; ')}`, preflight: pre, n: 0, verdictRead: 0 }); continue }
      console.log(`preflight ${d.name}: ${r.how === 'ended' ? 'clean, no child read by its verdict' : `clean, ${r.k} child(ren) read by their verdict (${r.labels.join('; ')})`}, ${r.ms} ms (not counted)`)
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
      for (const [pos, d] of order.entries()) records[d.name].push({ ...(await runHarness(d.argv, { hangMs, limitMs })), pos })
      completed++
      if ((round + 1) % 10 === 0) console.log(`round ${round + 1}: ${live.map((d) => `${d.name} hung ${records[d.name].filter((r) => r.how === 'hung').length}`).join(', ')}`)
    }
    const arms = defs.map((d) => notRun.find((x) => x.name === d.name) ?? summariseHarness(d.name, d.flags, records[d.name], { preflight: preflights[d.name] }))
    const art = {
      schema: SCHEMA, started, finished: new Date().toISOString(),
      settings: { roundsRequested: rounds, roundsCompleted: completed, firstPosition: first, hangMs, limitMs, budgetS: budgetMs / 1000, childGraceMs },
      subject: prepared.subject, facts, arms, analysis: classifyArms(arms, facts),
    }
    art.coverage = coverageLine(art)
    art.reading = readingLines(art)
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, JSON.stringify(art, null, 1) + '\n')
    console.log(`\n${'arm'.padEnd(26)}${'n'.padStart(5)}${'clean'.padStart(7)}${'ended'.padStart(7)}${'hung'.padStart(6)}${'other'.padStart(7)}${'children'.padStart(10)}  hung of clean runs (Wilson 95%)                  reading`)
    for (const a of arms) {
      console.log(`${a.name.padEnd(26)}${String(a.n).padStart(5)}${String(a.verdictRead).padStart(7)}${String(a.ended ?? 0).padStart(7)}${String(a.hung ?? 0).padStart(6)}${String((a.stuck ?? 0) + (a.unexpected ?? 0) + (a.errors ?? 0)).padStart(7)}${String(a.children?.byVerdict ?? 0).padStart(10)}  ${rateText(a).padEnd(46)}${a.status === 'RAN' ? (a === arms[0] ? art.analysis.default : art.analysis.arms[a.name]) : a.status}`)
    }
    for (const l of art.reading) console.log(`READING ${l}`)
    console.log(art.coverage)
    console.log(`wrote ${out}`)
    return exitCodeFor(arms, art.settings)
  } finally { prepared.cleanup() }
}

// ------------------------------------------------------------------ check an artifact against its own counts

export const checkArtifact = (path, runId) => {
  const art = JSON.parse(readFileSync(path, 'utf8'))
  const bad = []
  if (art.schema !== SCHEMA && art.schema !== SCHEMA_V1) bad.push(`schema is ${art.schema}`)
  // a v2 artifact says which flag was taken out of the default arm's copy, where, and what was hashed; a v1 artifact has the arms the other way round and is not asked
  if (art.schema === SCHEMA) {
    const s = art.subject ?? {}
    if (s.removed !== FLAG) bad.push(`subject.removed is ${s.removed}, not ${FLAG}`)
    if (s.anchor !== ANCHOR_ARGV[1]) bad.push('subject.anchor is not the flagged argv of the harness child')
    if (!/^[0-9a-f]{64}$/.test(s.sha256?.harness ?? '') || !/^[0-9a-f]{64}$/.test(s.sha256?.defaultArmCopy ?? '') || s.sha256.harness === s.sha256.defaultArmCopy) bad.push('subject.sha256 does not hold two different hashes, the harness and its default copy')
  }
  for (const a of art.arms) {
    if (a.status !== 'RAN') continue
    // the per-run record is the evidence; every count the analysis uses is compared with what the record gives
    const pr = (a.perRun ?? []).map((s) => s.split(' '))
    const of = (h) => pr.filter((x) => x[2] === h).length
    const derived = { n: pr.length, ended: of('ended'), hung: of('hung'), stuck: of('stuck-before-verdict'), unexpected: of('unexpected'), errors: of('error') }
    derived.verdictRead = derived.ended + derived.hung
    for (const [k, v] of Object.entries(derived)) if (a[k] !== v) bad.push(`${a.name}: the stored ${k} ${a[k]} is not the ${v} that its ${pr.length} per-run entries give`)
    if (a.streamOpen !== 0) bad.push(`${a.name}: streamOpen is ${a.streamOpen}; a harness run has none`)
    if (a.n !== art.settings.roundsCompleted) bad.push(`${a.name}: n ${a.n} != roundsCompleted ${art.settings.roundsCompleted}`)
    if (JSON.stringify(a.hungWilson95) !== JSON.stringify(wilson(a.hung, a.verdictRead))) bad.push(`${a.name}: the stored interval ${JSON.stringify(a.hungWilson95)} is not the Wilson interval of ${a.hung} of ${a.verdictRead}`)
    const c = a.children
    if (pr.filter((x) => x[2] === 'hung').reduce((s, x) => s + Number(x[3]), 0) !== c.byVerdict) bad.push(`${a.name}: the k of the hung per-run entries do not add up to byVerdict ${c.byVerdict}`)
    if (c.byVerdict !== Object.values(c.byLabel).reduce((s, x) => s + x, 0)) bad.push(`${a.name}: children byVerdict ${c.byVerdict} != the sum of byLabel`)
    if (c.byVerdict < a.hung) bad.push(`${a.name}: ${a.hung} hung runs have at least ${a.hung} children read by their verdict, not ${c.byVerdict}`)
    if (c.run !== a.verdictRead * c.perRun) bad.push(`${a.name}: children run ${c.run} != clean runs ${a.verdictRead} x ${c.perRun} per run`)
    if (c.byVerdict > a.hung * c.perRun) bad.push(`${a.name}: children byVerdict ${c.byVerdict} is more than ${a.hung} hung runs x ${c.perRun} children`)
    if (Object.values(a.exitCodes).reduce((s, x) => s + x, 0) !== a.n) bad.push(`${a.name}: exitCodes do not add up to n ${a.n}`)
    if (a.harnessExitHung > a.unexpected) bad.push(`${a.name}: harnessExitHung ${a.harnessExitHung} is more than unexpected ${a.unexpected}`)
    if (pr.some((x, i) => Number(x[0]) !== i + 1)) bad.push(`${a.name}: the per-run rounds are not 1 to ${pr.length} in order`)
    if (art.settings.firstPosition?.[a.name] !== pr.filter((x) => x[1] === '0').length) bad.push(`${a.name}: firstPosition ${art.settings.firstPosition?.[a.name]} is not the number of per-run entries that ran first (${pr.filter((x) => x[1] === '0').length})`)
  }
  const ranArms = art.arms.filter((a) => a.status === 'RAN')
  for (let i = 0; i < (ranArms[0]?.perRun?.length ?? 0); i++) if (ranArms.map((a) => a.perRun?.[i]?.split(' ')[1]).sort().join() !== ranArms.map((_, j) => j).join()) { bad.push(`round ${i + 1}: the arms' positions are not 0 to ${ranArms.length - 1} once each`); break }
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

const REAL_CLEAN = [
  "baseline: the self-test passes on the source and on an unmutated copy",
  "",
  "CAUGHT       workers/ is not scanned",
  "CAUGHT       src/ is not scanned",
  "CAUGHT       a different id is looked for",
  "CAUGHT       a hit is never recorded",
  "CAUGHT       a prefix match counts",
  "CAUGHT       the line number is zero-based",
  "CAUGHT       the path is not made relative",
  "CAUGHT       the command always exits 0",
  "CAUGHT       the command always exits 1",
  "CAUGHT       the command does not print the sites",
  "",
  "10 mutations: 10 caught, 0 not caught, not applied or errored",
  "NOTE: 0 of 12 self-test runs were read by their verdict and not by their exit",
].join('\n') + '\n'
const REAL_HUNG = [
  "baseline: the self-test passes on the source and on an unmutated copy",
  "",
  "CAUGHT       workers/ is not scanned",
  "CAUGHT       src/ is not scanned",
  "CAUGHT       a different id is looked for",
  "CAUGHT       a hit is never recorded",
  "  HUNG  a prefix match counts (m4.mjs) after 10146 ms, its verdict printed: the process had not exited",
  "    wrote 0 bytes to stdout and 4635 to stderr",
  "    stderr starts: \"FAIL a tree with a current id and the word retired in prose is clean: got [\\\"src/a.js:1  claude-sonnet-4-20250514 (retired 2026-06-15)\\\"] want []\\nFAIL the repository itself is clean: got [\\\"src/analytics-engine.js:29  claude-sonnet-4-20250514 (retired 2026-06-15)\\\",\\\"src/analytics-engine.js:392  claude-s\"",
  "    thread 27116 MainThread state S waiting in __futex_wait",
  "    thread 27121 V8Worker state S waiting in __futex_wait",
  "    thread 27122 SignalInspector state S waiting in __futex_wait",
  "    no report on signal: the main thread was busy or blocked",
  "  NOTE  a prefix match counts (m4.mjs): the self-test printed its verdict (a FAIL line) and did not end; it was killed after 13158 ms and read by that verdict",
  "CAUGHT       a prefix match counts",
  "CAUGHT       the line number is zero-based",
  "CAUGHT       the path is not made relative",
  "CAUGHT       the command always exits 0",
  "CAUGHT       the command always exits 1",
  "CAUGHT       the command does not print the sites",
  "",
  "10 mutations: 10 caught, 0 not caught, not applied or errored",
  "NOTE: 1 of 12 self-test runs were read by their verdict and not by their exit (a prefix match counts)",
  "::warning::mutate-check-retired-model-ids: 1 of 12 self-test runs printed their verdict and did not end; each was read by its verdict (scripts/child-verdict.mjs, owner 2026-12-29)",
].join('\n') + '\n'

const EXIT_OPEN = (() => {
  const noChild = REAL_HUNG.split('\n').filter((l) => !l.startsWith('  NOTE  ')).join('\n')
  const k0 = applyOnce(noChild, ['NOTE: 1 of 12 self-test runs were read by their verdict and not by their exit (a prefix match counts)', 'NOTE: 0 of 12 self-test runs were read by their verdict and not by their exit'], 'the NOTE line of the exit-open fixture')
  return applyOnce(k0, ['its verdict printed: the process had not exited', 'its verdict printed: the process had exited (code 0, signal null) and a stream was still open'], 'the HUNG line of the exit-open fixture')
})()

const FAKE = [
  "import { spawn } from 'node:child_process'",
  "import { writeFileSync, readFileSync } from 'node:fs'",
  `const clean = ${JSON.stringify(REAL_CLEAN)}, hung = ${JSON.stringify(REAL_HUNG)}, exitopen = ${JSON.stringify(EXIT_OPEN)}`,
  'const [mode, aux] = process.argv.slice(2)',
  'const out = (t) => process.stdout.write(t)',
  'const keep = () => setInterval(() => {}, 1000)',
  "const kid = () => { const c = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); writeFileSync(aux, String(c.pid)) }",
  "if (mode === 'clean') out(clean)",
  "else if (mode === 'hung1') out(hung)",
  "else if (mode === 'exitopen') out(exitopen)",
  "else if (mode === 'exithang') { kid(); out(clean); keep() }",
  "else if (mode === 'stuck') { kid(); out('baseline: the self-test passes on the source and on an unmutated copy\\n'); keep() }",
  "else if (mode === 'crash') { out('baseline: x\\n'); process.exit(7) }",
  "else if (mode === 'red') { out(clean); process.exitCode = 1 }",
  "else if (mode === 'sig') { out(clean); setTimeout(() => process.kill(process.pid, 'SIGTERM'), 50); keep() }",
  "else if (mode === 'chunk') { const i = hung.indexOf(' (a prefix match counts)\\n::warning'); out(hung.slice(0, i)); setTimeout(() => out(hung.slice(i)), 250) }",
  "else if (mode === 'late') { setTimeout(() => out(clean), 100); setTimeout(() => process.exit(0), 900) }",
  "else if (mode === 'slow') { out(clean); setTimeout(() => process.exit(0), 300) }",
  "else if (mode === 'delayed') { setTimeout(() => { out(clean); setTimeout(() => process.exit(0), 100) }, 500) }",
  "else if (mode === 'mixed') { let c = 0; try { c = Number(readFileSync(aux, 'utf8')) } catch (e) { c = 0 } c++; writeFileSync(aux, String(c)); out(c % 4 === 0 ? hung : clean) }",
].join('\n')

const FACTS_ON = { flags: { 'concurrent-sparkplug': { known: true, default: 'on' } }, node: { version: 'v0' }, runner: { runId: '4242' } }
const FACTS_OFF = { flags: { 'concurrent-sparkplug': { known: true, default: 'off' } }, node: { version: 'v0' }, runner: { runId: '4242' } }
const FACTS_NONE = { flags: { 'concurrent-sparkplug': { known: false, default: null } }, node: { version: 'v0' }, runner: { runId: '4242' } }

/** A record as runHarness gives it. */
const rec = (how, over = {}) => ({
  how, code: how === 'error' ? undefined : 0, ms: 1500, n: how === 'ended' || how === 'hung' ? 12 : null, k: how === 'hung' ? 1 : how === 'ended' ? 0 : null,
  labels: how === 'hung' ? ['a hit is never recorded'] : [], killedMs: how === 'hung' ? [13000] : [], reasons: [], exitHung: false, hungText: how === 'hung' ? '  HUNG  x' : undefined, ...over,
})
const recs = (ended, hung, other = 0) => [...Array(ended).fill(0).map(() => rec('ended')), ...Array(hung).fill(0).map(() => rec('hung')), ...Array(other).fill(0).map(() => rec('unexpected', { code: 1, reasons: ['x'] }))]
const arm = (name, flags, r) => summariseHarness(name, flags, r)

const rows = async (dir) => {
  let failed = 0, ran = 0
  const check = (n, c) => { ran++; console.log(`${c ? 'PASS' : 'FAIL'}  ${ran}. ${n}`); if (!c) failed++ }
  const near = (a, b, rel = 0.01) => Math.abs(a - b) <= rel * Math.abs(b)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const J = (text, st = { code: 0 }) => judgeRun(parseHarness(text), st)
  const has = (j, re) => j.how === 'unexpected' && j.reasons.some((x) => re.test(x))

  // the harness's own output, as it really is (two real runs of scripts/mutate-check-retired-model-ids.mjs on Node 24.24.0, 2026-12-31)
  const pc = parseHarness(REAL_CLEAN), ph = parseHarness(REAL_HUNG)
  check('a real clean run parses: NOTE 0 of 12, 10 of 10 mutations, no child line, no HUNG line, nothing unparsed', pc.final.k === 0 && pc.final.n === 12 && pc.final.labels.length === 0 && pc.summary.mutations === 10 && pc.summary.caught === 10 && pc.summary.bad === 0 && pc.children.length === 0 && pc.hung.length === 0 && pc.unparsed.length === 0 && pc.errors === 0 && pc.notCaught === 0 && !pc.failed)
  check('a real hung run parses: NOTE 1 of 12 with its label, the child line (m4.mjs, a FAIL line, killed after 13158 ms) and the HUNG line (after 10146 ms, its verdict printed)', ph.final.k === 1 && ph.final.n === 12 && ph.final.labels.join() === 'a prefix match counts' && ph.children.length === 1 && ph.children[0].label === 'a prefix match counts' && ph.children[0].file === 'm4.mjs' && ph.children[0].verdict === 'a FAIL line' && ph.children[0].killedMs === 13158 && ph.hung.length === 1 && ph.hung[0].waitedMs === 10146 && ph.hung[0].verdictPrinted === true && ph.unparsed.length === 0)
  const jc = J(REAL_CLEAN), jh = J(REAL_HUNG)
  check('a real clean run is "ended" with no reason, n 12, k 0', jc.how === 'ended' && jc.reasons.length === 0 && jc.n === 12 && jc.k === 0 && jc.labels.length === 0)
  check('a real hung run is "hung" with no reason, k 1, its label and the 13158 ms it was killed after', jh.how === 'hung' && jh.reasons.length === 0 && jh.k === 1 && jh.labels.join() === 'a prefix match counts' && jh.killedMs.join() === '13158')
  const ht = hungText(REAL_HUNG)
  check('hungText is the harness\'s own account of the hung child, from its HUNG line to its child NOTE line, thread dump included; a clean run has none; it is capped at 3000 characters', ht.startsWith('  HUNG  a prefix match counts') && ht.includes('thread ') && ht.trimEnd().split('\n').pop().startsWith('  NOTE  ') && hungText(REAL_CLEAN) === undefined && hungText(`  HUNG  a (b.mjs) after 1 ms, its verdict printed: x\n${'y'.repeat(5000)}\n  NOTE  a (b.mjs): z`).length <= 3000)
  check('a NOTE line without its newline is not read (the label may still be on its way): the clean text cut before its last newline, and the hung text cut inside the NOTE line, have no final', parseHarness(REAL_CLEAN.slice(0, -1)).final === null && parseHarness(REAL_HUNG.slice(0, REAL_HUNG.indexOf(' (a prefix match counts)\n::warning'))).final === null)
  check('several labels in one NOTE line are read in order', parseHarness('NOTE: 2 of 12 self-test runs were read by their verdict and not by their exit (a hit is never recorded; a prefix match counts)\n').final.labels.join('|') === 'a hit is never recorded|a prefix match counts')

  // every way a run can fail to be clean is named, and none is read as a hang or as no hang
  const V = (from, to, text = REAL_HUNG) => { if (text.split(from).length !== 2) throw new Error(`fixture anchor not unique: ${from}`); return text.replace(from, () => to) }
  check('k disagreeing with the child lines and the HUNG lines (2 against 1) is unexpected, by both names', (() => { const j = J(V('NOTE: 1 of 12', 'NOTE: 2 of 12')); return has(j, /1 child NOTE lines for k=2/) && has(j, /1 HUNG lines for k=2/) })())
  check('a NOTE line counting 11 runs when 10 mutations and 2 baselines were run is unexpected', has(J(V('NOTE: 1 of 12', 'NOTE: 1 of 11')), /counts 11 self-test runs; 10 mutations and 2 baselines are 12/))
  check('a label in the NOTE line that is not the child line\'s label is unexpected', has(J(V('exit (a prefix match counts)\n', 'exit (a prefix match is counted)\n')), /labels in the NOTE line/))
  check('no "N mutations" line is unexpected', has(J(V('10 mutations: 10 caught, 0 not caught, not applied or errored\n', '')), /no "N mutations" line/))
  check('9 of 10 mutations caught is unexpected and says so', has(J(V('10 mutations: 10 caught, 0 not caught', '10 mutations: 9 caught, 1 not caught')), /9 of 10 mutations caught, 1 not caught/))
  check('a HUNG line that says no verdict was printed is unexpected: that child is not one read by its verdict', has(J(V('its verdict printed: the process', 'no verdict printed: the process')), /no verdict was printed/))
  check('a child line in a wording this probe does not read is unexpected and counted as unparsed, never skipped', (() => { const j = J(V('and did not end; it was killed', 'and kept running; it was killed')); return has(j, /1 NOTE or HUNG line\(s\) in a format this probe does not read/) && has(j, /0 child NOTE lines for k=1/) })())
  check('an ERROR line is unexpected', has(J(V('CAUGHT       a hit is never recorded', '  ERROR a hit is never recorded (m3.mjs): exit code 9\nCAUGHT       a hit is never recorded')), /1 ERROR line/))
  check('a mutation line that is NOT CAUGHT is unexpected', has(J(V('CAUGHT       a hit is never recorded', 'NOT CAUGHT   a hit is never recorded')), /1 mutation line\(s\) that are not CAUGHT/))
  const eo = J(EXIT_OPEN), peo = parseHarness(EXIT_OPEN)
  check('a HUNG line for a child that had EXITED and kept a stream open (k=0, no child NOTE line) is read as exitedOpen and is unexpected by its own reason, not by a k mismatch; the live-child HUNG line of the real fixture is not exitedOpen', peo.hung.length === 1 && peo.hung[0].exitedOpen === true && ph.hung[0].exitedOpen === false && has(eo, /1 HUNG line\(s\) for a child that had exited and kept a stream open: read by its exit, not by its verdict, so k does not count it/) && !eo.reasons.some((x) => /HUNG lines for k=/.test(x)) && eo.reasons.length === 1 && eo.k === 0)
  check('a HUNG line in a wording this probe does not read is unexpected and counted as unparsed', (() => { const j = J(V('its verdict printed: the process', 'its verdict was printed: the process')); return has(j, /1 NOTE or HUNG line\(s\) in a format this probe does not read/) && has(j, /0 HUNG lines for k=1/) })())
  check('a mutation line that is NOT APPLIED, or one that is an ERROR, is unexpected, each by its own count', has(J(V('CAUGHT       a hit is never recorded', 'NOT APPLIED  a hit is never recorded')), /1 mutation line\(s\) that are not CAUGHT/) && has(J(V('CAUGHT       a hit is never recorded', 'ERROR        a hit is never recorded')), /1 mutation line\(s\) that are not CAUGHT/))
  check('a "FAIL:" line (a red baseline) is unexpected', has(J(`FAIL: the self-test is not green on clean source (source: red, copy: pass).\n${REAL_CLEAN}`), /FAIL:/))
  check('no NOTE line at all is unexpected, with k and n unknown (null, not 0)', (() => { const j = J(V('NOTE: 0 of 12 self-test runs were read by their verdict and not by their exit\n', '', REAL_CLEAN)); return has(j, /no "NOTE: k of n" line/) && j.k === null && j.n === null })())
  check('an exit code of 1 on an otherwise clean run is unexpected and says the code', has(J(REAL_CLEAN, { code: 1 }), /exited with code 1/) && J(REAL_CLEAN, { code: 1 }).how === 'unexpected')
  check('a signal is unexpected and names it; a harness that did not end is unexpected and does not also claim an exit code', has(J(REAL_CLEAN, { code: null, signal: 'SIGKILL' }), /ended by SIGKILL/) && (() => { const j = J(REAL_CLEAN, { code: null, signal: null, exitHung: true }); return has(j, /did not end/) && !j.reasons.some((x) => /exited with code/.test(x)) })())
  check('a child line in a run whose NOTE says k=0 is unexpected (the lines disagree), and a hung run with an unexpected exit keeps its k and labels for the record', has(J(REAL_CLEAN + '  NOTE  a (m.mjs): the self-test printed its verdict (ok) and did not end; it was killed after 1 ms and read by that verdict\n'), /1 child NOTE lines for k=0/) && J(REAL_HUNG, { code: 1 }).k === 1 && J(REAL_HUNG, { code: 1 }).labels.length === 1)

  // the statistics wiring: harness-shaped arms through the first probe's classification
  const dflt = (h, o = 0) => arm('default', [], recs(100 - h - o, h, o)), flag = (h, o = 0) => arm('no-concurrent-sparkplug', [FLAG], recs(100 - h - o, h, o))
  check('the power claim in this file\'s header: 8 hung runs of 100 against 0 of 100 is p < 0.01 (0.0068) and 7 is not (0.0140)', fisher(8, 100, 0, 100) < ALPHA && near(fisher(8, 100, 0, 100), 0.0067547, 0.001) && fisher(7, 100, 0, 100) >= ALPHA && near(fisher(7, 100, 0, 100), 0.0140178, 0.001))
  const c8 = classifyArms([dflt(8), flag(0)], FACTS_ON), c7 = classifyArms([dflt(7), flag(0)], FACTS_ON)
  check('8 hung of 100 against 0 of 100 REMOVES; 7 of 100 against 0 is UNDERPOWERED; p is stored for both', c8.default === 'REPRODUCED' && c8.arms['no-concurrent-sparkplug'] === 'REMOVES' && c7.arms['no-concurrent-sparkplug'] === 'UNDERPOWERED' && typeof c7.fisherP['no-concurrent-sparkplug'] === 'number')
  check('a default arm with no hung run is NOT-REPRODUCED and nothing is compared; with some harness runs not clean it is INCONCLUSIVE', classifyArms([dflt(0), flag(0)], FACTS_ON).default === 'NOT-REPRODUCED' && classifyArms([dflt(0, 10), flag(0)], FACTS_ON).default === 'INCONCLUSIVE')
  check('with --concurrent-sparkplug OFF by default the flag arm is a CONTROL, whatever the counts', classifyArms([dflt(25), flag(0)], FACTS_OFF).arms['no-concurrent-sparkplug'] === 'CONTROL')
  const lostArm = classifyArms([dflt(20), flag(0, 10)], FACTS_ON)
  check('a removal (20 against 0 of 90 clean runs, p=1e-6) that does not survive counting the 10 harness runs that were not clean as hangs (20 against 10 of 100, p=0.07) is INCONCLUSIVE', lostArm.arms['no-concurrent-sparkplug'] === 'INCONCLUSIVE' && fisher(20, 100, 0, 90) < ALPHA && near(lostArm.fisherPAdversarial['no-concurrent-sparkplug'], fisher(20, 100, 10, 100), 1e-9) && lostArm.fisherPAdversarial['no-concurrent-sparkplug'] >= ALPHA)

  // one arm, counted
  const mix = [...recs(3, 0), rec('hung'), rec('hung'), rec('hung', { k: 2, labels: ['a hit is never recorded', 'a prefix match counts'], killedMs: [13000, 14000] }), rec('unexpected', { code: 1, reasons: ['r1'], k: 1, labels: ['x'] }), rec('unexpected', { code: undefined, signal: null, exitHung: true, reasons: ['r2'], n: 12, k: 0 }), rec('stuck-before-verdict', { code: undefined, reasons: ['r3'] }), rec('error', { error: 'boom', ms: undefined })]
  const sm = summariseHarness('a', [], mix)
  check('an arm of 10 records: 3 ended, 3 hung, 2 unexpected, 1 stuck, 1 error; 6 clean; n adds up', sm.n === 10 && sm.ended === 3 && sm.hung === 3 && sm.unexpected === 2 && sm.stuck === 1 && sm.errors === 1 && sm.verdictRead === 6 && sm.streamOpen === 0 && sm.n === sm.verdictRead + sm.stuck + sm.unexpected + sm.errors && sm.hungWilson95.join() === wilson(3, 6).join())
  check('children are counted over the clean runs only: 6 x 12 = 72 children run, 4 read by their verdict (1 + 1 + 2), by label 3 and 1; the unexpected run that had k=1 adds nothing', sm.children.run === 72 && sm.children.perRun === 12 && sm.children.byVerdict === 4 && sm.children.byLabel['a hit is never recorded'] === 3 && sm.children.byLabel['a prefix match counts'] === 1 && !sm.children.byLabel.x)
  check('exit codes are counted as exit 0 / exit 1 / none, and the harness that did not end is counted on its own', sm.exitCodes['exit 0'] === 6 && sm.exitCodes['exit 1'] === 1 && sm.exitCodes.none === 3 && sm.harnessExitHung === 1 && Object.values(sm.exitCodes).reduce((s, x) => s + x, 0) === 10)
  check('a signal is its own exit-code key; the kill times are counted over hung runs (4 children), the durations over every record', summariseHarness('b', [], [rec('unexpected', { code: null, signal: 'SIGKILL', reasons: ['s'] })]).exitCodes['signal SIGKILL'] === 1 && sm.children.killedAfterMs.n === 4 && sm.children.killedAfterMs.max === 14000 && sm.durationMs.n === 9 && sm.durationMs.p50 === 1500)
  check('the first probe\'s per-child fields are gone, the samples are bounded (3 hung, 3 of the 4 not-clean) and carry the reasons', !('exitAfterVerdictMs' in sm) && !('hungThreads' in sm) && sm.hungSamples.length === 3 && sm.hungSamples[0].text === '  HUNG  x' && sm.unexpectedSamples.length === 3 && sm.unexpectedSamples[0].reasons[0] === 'r1' && sm.unexpectedSamples[2].reasons[0] === 'r3')
  check('the hung samples are bounded at 3 whatever the number of hung runs (5 hung runs give 3 samples)', summariseHarness('c', [], recs(0, 5)).hungSamples.length === 3 && summariseHarness('c', [], recs(0, 5)).hung === 5)
  const firstBad = summariseHarness('f', [], [rec('unexpected', { code: 1, reasons: ['x'], hungText: '  HUNG  y' }), rec('ended'), rec('hung', { pos: 1, ms: 14000, k: 2, labels: ['a', 'b'], killedMs: [1, 2] })])
  check('the children per run come from the first CLEAN record, not from the first record (an unexpected first run has no n); the account of an unexpected run is kept in its sample', firstBad.children.perRun === 12 && firstBad.unexpectedSamples[0].hungText === '  HUNG  y')
  check('the per-run record has one string per run, in order: "round position how k ms", with the round and position the probe gave and an index and "none" where it did not', firstBad.perRun.join('|') === '1 none unexpected none 1500|2 none ended 0 1500|3 1 hung 2 14000')
  check('an arm with no records has no per-run children count, and an arm with only unclean records reads no verdict', (() => { const e = summariseHarness('e', [], []), u = summariseHarness('u', [], recs(0, 0, 3)); return e.n === 0 && e.children.perRun === null && u.verdictRead === 0 && u.unexpected === 3 && rateText(u) === 'no verdict read' })())

  // the driver, on test doubles of the harness
  const fake = join(dir, 'fake-harness.mjs'); writeFileSync(fake, FAKE)
  const aux = (n) => join(dir, `aux-${n}`)
  const go = (mode, o = {}, auxName = mode) => runHarness([fake, mode, aux(auxName)], { hangMs: 300, limitMs: 3000, ...o })
  // dead = no such process, or a zombie that only waits to be reaped; SIGKILL is delivered a moment after kill() returns, so the state is polled
  const dead = async (pid) => {
    for (let i = 0; i < 40; i++) {
      let st = null
      try { const t = readFileSync(`/proc/${pid}/stat`, 'latin1'); st = t.slice(t.lastIndexOf(')') + 2, t.lastIndexOf(')') + 3) } catch (_) { return true } // catch-ok: no /proc entry means the process is gone
      if (st === 'Z' || st === 'X') return true
      await sleep(50)
    }
    return false
  }
  const pending = async (f) => {
    const live = new Set(), st = globalThis.setTimeout, ct = globalThis.clearTimeout
    globalThis.setTimeout = (fn, ms, ...x) => { const t = st((...y) => { live.delete(t); fn(...y) }, ms, ...x); live.add(t); return t }
    globalThis.clearTimeout = (t) => { live.delete(t); return ct(t) }
    try { await f() } finally { globalThis.setTimeout = st; globalThis.clearTimeout = ct }
    const n = live.size
    for (const t of live) ct(t)
    return n
  }
  const rClean = await go('clean'), rHung = await go('hung1'), rSlow = await go('slow', { hangMs: 3000 })
  check('a double that prints a clean run and ends is "ended": code 0, n 12, k 0, no threads, a note time and a small exit time', rClean.how === 'ended' && rClean.code === 0 && rClean.n === 12 && rClean.k === 0 && rClean.threads === undefined && rClean.noteMs > 0 && rClean.exitAfterNoteMs < 500 && rClean.hungText === undefined && rClean.stdoutHead === undefined)
  check('a double that prints the real hung run is "hung" with its label, its kill time and the harness\'s account of it', rHung.how === 'hung' && rHung.k === 1 && rHung.labels.join() === 'a prefix match counts' && rHung.killedMs.join() === '13158' && rHung.hungText.startsWith('  HUNG  '))
  check('the time from the NOTE line to the exit is measured: a double that ends 300 ms after printing it reads at least 250', rSlow.how === 'ended' && rSlow.exitAfterNoteMs >= 250 && rSlow.exitAfterNoteMs < 2500)
  const rDelayed = await go('delayed', { hangMs: 3000 })
  check('the times are measured from the right moment: a NOTE line printed 500 ms after the start by a run that ends 100 ms later has exitAfterNoteMs about 100 (under 300) and noteMs about 500, and a clean double\'s noteMs is a duration, not a clock', rDelayed.how === 'ended' && rDelayed.exitAfterNoteMs >= 80 && rDelayed.exitAfterNoteMs < 300 && rDelayed.noteMs >= 450 && rDelayed.noteMs < 1500 && rClean.noteMs < 3000)
  const rChunk = await go('chunk')
  check('a NOTE line that arrives in two pieces is read whole: the label is not lost to a line cut at the chunk boundary', rChunk.how === 'hung' && rChunk.labels.join() === 'a prefix match counts' && rChunk.noteMs >= 200)
  const rLate = await go('late', { limitMs: 500, hangMs: 5000 })
  check('a NOTE line printed before the limit by a run that ends after it is read as a run, not as stuck: the limit stops counting when the NOTE line is seen', rLate.how === 'ended' && rLate.ms > 500)
  const rExit = await go('exithang'), kidExit = Number(readFileSync(aux('exithang'), 'utf8'))
  check('a harness that printed its NOTE line and did not end is "unexpected" with exitHung set, after about the hang time (300 ms), with the reason, and it and its descendant are killed', rExit.how === 'unexpected' && rExit.exitHung === true && rExit.ms >= 300 && rExit.ms < 2500 && rExit.reasons.some((x) => /did not end/.test(x)) && rExit.code === undefined && await dead(rExit.pid) && await dead(kidExit) && Array.isArray(rExit.threads) && rExit.descendants.some((d) => d.pid === kidExit))
  const rEo = await go('exitopen')
  check('a double that prints the exit-open run is "unexpected" with the harness\'s own account of the child kept (its HUNG line), so the reason can be read in the artifact', rEo.how === 'unexpected' && rEo.k === 0 && rEo.hungText.startsWith('  HUNG  a prefix match counts') && /had exited \(code 0, signal null\) and a stream was still open/.test(rEo.hungText) && rEo.reasons.some((x) => /kept a stream open/.test(x)))
  const rStuck = await go('stuck', { limitMs: 800 }), kidStuck = Number(readFileSync(aux('stuck'), 'utf8'))
  check('a harness with no NOTE line at the limit is "stuck-before-verdict" after about the limit (800 ms), its threads and descendants recorded, its head kept, and it and its descendant killed', rStuck.how === 'stuck-before-verdict' && rStuck.ms >= 800 && rStuck.ms < 3000 && rStuck.reasons[0].includes('800 ms') && rStuck.stdoutHead.includes('baseline') && Array.isArray(rStuck.threads) && rStuck.descendants.some((d) => d.pid === kidStuck) && await dead(rStuck.pid) && await dead(kidStuck))
  const rCrash = await go('crash'), rRed = await go('red'), rSig = await go('sig')
  check('a harness that exits 7 with no NOTE line is unexpected, with both reasons, its output head kept, and k unknown', rCrash.how === 'unexpected' && rCrash.code === 7 && rCrash.k === null && rCrash.reasons.some((x) => /exited with code 7/.test(x)) && rCrash.reasons.some((x) => /no "NOTE/.test(x)) && rCrash.stdoutHead.includes('baseline: x'))
  check('a harness that prints a clean run and exits 1 is unexpected, not ended; one ended by SIGTERM names the signal', rRed.how === 'unexpected' && rRed.code === 1 && rRed.reasons.some((x) => /exited with code 1/.test(x)) && rSig.how === 'unexpected' && rSig.signal === 'SIGTERM' && rSig.reasons.some((x) => /ended by SIGTERM/.test(x)))
  const rErr = await runHarness(['x'], { hangMs: 300, limitMs: 3000, cmd: '/nonexistent/node-binary' }), rThrow = await runHarness([fake, 'clean'], { hangMs: 300, limitMs: 3000, cwd: 123 })
  check('a command that cannot be started is "error" with its message, not a run; so is one the spawn call refuses at once (a cwd that is not a string)', rErr.how === 'error' && typeof rErr.error === 'string' && rErr.error.length > 0 && rThrow.how === 'error' && /cwd/.test(rThrow.error))
  const pe = await pending(() => go('clean', { hangMs: 30000, limitMs: 60000 })), pn = await pending(() => go('crash', { hangMs: 30000, limitMs: 60000 })), ph2 = await pending(() => go('exithang', { hangMs: 300, limitMs: 60000 })), ps = await pending(() => go('stuck', { hangMs: 300, limitMs: 500 }))
  check('runHarness leaves no timer behind: a run that ended (its 30 s hang timer), one that ended with no NOTE line (its 60 s limit timer), one that did not end, one that was stuck', pe === 0 && pn === 0 && ph2 === 0 && ps === 0)

  // the probe, end to end on doubles
  const out = join(dir, 'probe.json')
  let cleaned = 0
  const prep = (modes = ['mixed', 'clean']) => () => ({
    defs: [{ name: 'default', flags: [], argv: [fake, modes[0], aux('p-d')] }, { name: 'no-concurrent-sparkplug', flags: [FLAG], argv: [fake, modes[1], aux('p-f')], needs: 'concurrent-sparkplug' }],
    cleanup: () => { cleaned++ }, subject: { harness: 'double', defaultArmCopy: 'double-copy', removed: FLAG, anchor: ANCHOR_ARGV[1], sha256: { harness: 'a'.repeat(64), defaultArmCopy: 'b'.repeat(64) } },
  })
  const quiet = async (f) => { const log = console.log; console.log = () => {}; try { return await f() } finally { console.log = log } }
  const args = (n, more = []) => ['--rounds', String(n), '--hang-ms', '300', '--limit-ms', '3000', '--out', out, ...more]
  const code1 = await quiet(() => probe(args(8), { gather: () => FACTS_ON, prepare: prep() }))
  const a1 = JSON.parse(readFileSync(out, 'utf8'))
  const [d1, f1] = a1.arms
  check('8 rounds on doubles: the default arm hung in 2 (every 4th run, the preflight not counted), the flag arm in none; 8 runs each; exit code 0', code1 === 0 && d1.n === 8 && d1.hung === 2 && d1.ended === 6 && f1.n === 8 && f1.hung === 0 && a1.settings.roundsCompleted === 8)
  check('the preflight run of each arm is recorded and kept out of the counts; both arms start first 4 times', d1.preflight.how === 'ended' && f1.preflight.how === 'ended' && a1.settings.firstPosition.default === 4 && a1.settings.firstPosition['no-concurrent-sparkplug'] === 4)
  check('the artifact says 2 of 8 against 0 of 8 is UNDERPOWERED, with p stored, the children counted (2 of 96) and labelled, and the cleanup ran', a1.analysis.default === 'REPRODUCED' && a1.analysis.arms['no-concurrent-sparkplug'] === 'UNDERPOWERED' && typeof a1.analysis.fisherP['no-concurrent-sparkplug'] === 'number' && d1.children.byVerdict === 2 && d1.children.run === 96 && d1.children.byLabel['a prefix match counts'] === 2 && cleaned === 1)
  check('the artifact stores what was measured: the settings as given (100 s budget not given: 1800; hang 300, limit 3000), the harness\'s own grace read from scripts/child-verdict.mjs (10000), the subject the arms came from, and one per-run string per run', a1.settings.budgetS === 1800 && a1.settings.hangMs === 300 && a1.settings.limitMs === 3000 && a1.settings.childGraceMs === 10000 && a1.subject.harness === 'double' && d1.perRun.length === 8 && d1.perRun[0] === `1 ${d1.perRun[0].split(' ')[1]} ${d1.perRun[0].split(' ')[2]} ${d1.perRun[0].split(' ')[3]} ${d1.perRun[0].split(' ')[4]}` && d1.perRun.every((s, i) => s.startsWith(`${i + 1} `)) && d1.perRun.filter((s) => s.split(' ')[2] === 'hung').length === 2)
  check('--check passes on the artifact the probe wrote, and with this run\'s id, and fails with another', (await quiet(() => checkArtifact(out))) === 0 && (await quiet(() => checkArtifact(out, '4242'))) === 0 && (await quiet(() => checkArtifact(out, '9999'))) === 1)
  // a forged artifact: the counts are changed, and (unless the row says otherwise) the coverage line and the reading are re-written from the forged counts, so that ONLY the check named in the row can see the forgery
  const mutateArt = async (f, forge = true) => { const a = JSON.parse(readFileSync(out, 'utf8')); f(a); if (forge) { a.coverage = coverageLine(a); a.reading = readingLines(a) } const p = join(dir, 'tampered.json'); writeFileSync(p, JSON.stringify(a)); return quiet(() => checkArtifact(p)) }
  check('--check fails on each stored count the per-run record gives, forged alone: n, ended, hung, stuck, unexpected, errors, verdictRead (each +1)', (await (async () => { const c = []; for (const k of ['n', 'ended', 'hung', 'stuck', 'unexpected', 'errors', 'verdictRead']) c.push(await mutateArt((a) => { a.arms[0][k]++ })); return c })()).every((c) => c === 1))
  check('--check fails when byLabel no longer adds up to byVerdict, when the children run count is changed, when the exit codes stop adding up, each forged alone', (await mutateArt((a) => { a.arms[0].children.byLabel['a prefix match counts']++ })) === 1 && (await mutateArt((a) => { a.arms[0].children.run++ })) === 1 && (await mutateArt((a) => { a.arms[0].exitCodes['exit 0']++ })) === 1)
  check('--check fails when the stored analysis is not what the counts give (REMOVES written over UNDERPOWERED) and when the stored interval is not the Wilson interval, each forged alone', (await mutateArt((a) => { a.analysis.arms['no-concurrent-sparkplug'] = 'REMOVES' })) === 1 && (await mutateArt((a) => { a.arms[0].hungWilson95 = [0, 1] })) === 1)
  check('--check fails when the coverage line or the reading is edited, and when the schema is another', (await mutateArt((a) => { a.coverage += ' ok' }, false)) === 1 && (await mutateArt((a) => { a.reading[0] += ' ok' }, false)) === 1 && (await mutateArt((a) => { a.schema = 'x' }, false)) === 1)
  check('--check fails when the subject of a v2 artifact is wrong, each forged alone: the flag removed, the anchor, the harness hash gone, the two hashes equal', (await mutateArt((a) => { a.subject.removed = '--other-flag' }, false)) === 1 && (await mutateArt((a) => { a.subject.anchor = 'x' }, false)) === 1 && (await mutateArt((a) => { delete a.subject.sha256.harness }, false)) === 1 && (await mutateArt((a) => { a.subject.sha256.defaultArmCopy = a.subject.sha256.harness }, false)) === 1 && (await mutateArt((a) => { a.subject = undefined }, false)) === 1)
  check('--check fails on each of these taken on its own: an open stream, n against the rounds completed (9 written over 8), a harness that did not end more often than runs were unexpected', (await mutateArt((a) => { a.arms[0].streamOpen = 1 })) === 1 && (await mutateArt((a) => { a.settings.roundsCompleted = 9 })) === 1 && (await mutateArt((a) => { a.arms[0].harnessExitHung = 5 })) === 1)
  check('--check fails when hung runs hold fewer children than runs (a hung entry with k 0: 1 child for 2 hung runs, the entries, byVerdict and byLabel agreeing), and when they hold more than a hung run can (a k of 30: 31 against 2 x 12)', (await mutateArt((a) => { const h = a.arms[0].perRun.map((s, i) => [s.split(' '), i]).filter(([x]) => x[2] === 'hung'); h[0][0][3] = '0'; a.arms[0].perRun[h[0][1]] = h[0][0].join(' '); a.arms[0].children.byVerdict = 1; a.arms[0].children.byLabel = { x: 1 } })) === 1 && (await mutateArt((a) => { const h = a.arms[0].perRun.map((s, i) => [s.split(' '), i]).filter(([x]) => x[2] === 'hung'); h[0][0][3] = '30'; a.arms[0].perRun[h[0][1]] = h[0][0].join(' '); a.arms[0].children.byVerdict = 31; a.arms[0].children.byLabel = { x: 31 } })) === 1)
  const entry = (a, arm, f) => { const i = a.arms[arm].perRun.findIndex(f); const x = a.arms[arm].perRun[i].split(' '); return { i, x, put: () => { a.arms[arm].perRun[i] = x.join(' ') } } }
  check('--check fails on each part of the per-run record taken on its own: an ended entry turned into unexpected (the counts), a k of 5 on a hung entry (the sum of k), the entries reversed (the rounds), a first position of 5 (firstPosition), both arms first in round 5 only (the positions of one round; the first positions agree with the entries)', (await mutateArt((a) => { const e = entry(a, 0, (s) => s.split(' ')[2] === 'ended'); e.x[2] = 'unexpected'; e.x[3] = 'none'; e.put() })) === 1 && (await mutateArt((a) => { const e = entry(a, 0, (s) => s.split(' ')[2] === 'hung'); e.x[3] = '5'; e.put() })) === 1 && (await mutateArt((a) => { for (const m of a.arms) m.perRun.reverse() })) === 1 && (await mutateArt((a) => { a.settings.firstPosition.default = 5 })) === 1 && (await mutateArt((a) => { for (const m of a.arms) { const x = m.perRun[4].split(' '); x[1] = '0'; m.perRun[4] = x.join(' '); a.settings.firstPosition[m.name] = m.perRun.filter((s) => s.split(' ')[1] === '0').length } })) === 1)
  // an honest artifact that has stuck, error and unexpected runs in it: every count and the analysis re-derived, so that only the check itself can fail
  const relabel = (a, arm, to) => {
    const x = a.arms[arm], i = x.perRun.findIndex((s) => s.split(' ')[2] === 'ended'), e = x.perRun[i].split(' ')
    e[2] = to; e[3] = 'none'; x.perRun[i] = e.join(' ')
    x.ended--; x.verdictRead--; x.children.run -= x.children.perRun; x.exitCodes['exit 0']--; x.exitCodes.none = (x.exitCodes.none ?? 0) + 1
    if (to === 'stuck-before-verdict') x.stuck++; else if (to === 'unexpected') x.unexpected++; else x.errors++
    x.hungWilson95 = wilson(x.hung, x.verdictRead); a.analysis = classifyArms(a.arms, a.facts)
  }
  check('--check passes an honest artifact that holds 2 stuck runs, 1 error run and 3 unexpected runs (every count and the analysis re-derived from them): the three kinds are told apart by their different counts', (await mutateArt((a) => { for (const to of ['stuck-before-verdict', 'stuck-before-verdict', 'error', 'unexpected', 'unexpected', 'unexpected']) relabel(a, 0, to) })) === 0 && (await mutateArt((a) => { relabel(a, 0, 'stuck-before-verdict'); a.arms[0].errors++ })) === 1)
  check('--check fails on an entry of a kind that is no count when it is the only thing wrong (both arms get one, the first positions agree): the length of the record is n', (await mutateArt((a) => { a.arms[0].perRun.push('9 0 bogus none 1'); a.arms[1].perRun.push('9 1 bogus none 1'); a.settings.firstPosition.default++ })) === 1)
  check('--check fails when the per-run record is gone, whatever the counts say', (await mutateArt((a) => { delete a.arms[0].perRun })) === 1)
  const stopAt = async (n) => { let t = 0; const c = await quiet(() => probe(args(10), { gather: () => FACTS_ON, prepare: prep(), now: () => (t += n) })); return { c, a: JSON.parse(readFileSync(out, 'utf8')) } }
  const bud = await stopAt(1000 * 700)
  check('a run the time budget stops (1800 s, 700 s per clock reading) is between rounds with every arm equal, says STOPPED EARLY, and exits 3', bud.c === 3 && bud.a.settings.roundsCompleted === 2 && bud.a.arms[0].n === bud.a.settings.roundsCompleted && bud.a.arms[1].n === bud.a.settings.roundsCompleted && bud.a.reading.some((l) => /STOPPED EARLY/.test(l)))
  const ph0 = await quiet(() => probe(args(2), { gather: () => FACTS_ON, prepare: prep(['hung1', 'clean']) })), aph = JSON.parse(readFileSync(out, 'utf8'))
  check('an arm whose preflight run is itself a clean run with a child read by its verdict is not failed: the arm runs (3 of 3 hung, the preflight kept out), and the run exits 0', ph0 === 0 && aph.arms[0].status === 'RAN' && aph.arms[0].preflight.how === 'hung' && aph.arms[0].n === 2 && aph.arms[0].hung === 2 && aph.arms[0].children.byVerdict === 2)
  const pf = await quiet(() => probe(args(4), { gather: () => FACTS_ON, prepare: prep(['mixed', 'crash']) })), apf = JSON.parse(readFileSync(out, 'utf8')), pfCheck = await quiet(() => checkArtifact(out))
  check('an arm whose preflight is not clean is PREFLIGHT-FAILED with its reasons, runs no round, and the run exits 3', pf === 3 && apf.arms[1].status === 'PREFLIGHT-FAILED' && /exited with code 7/.test(apf.arms[1].reason) && apf.arms[0].n === 4 && apf.analysis.arms['no-concurrent-sparkplug'] === 'INVALID')
  check('--check accepts the honest exit-3 artifact of a PREFLIGHT-FAILED arm (its count checks are for arms that ran), and re-derives its analysis, coverage and reading', pfCheck === 0)
  const nr = await quiet(() => probe(args(4), { gather: () => FACTS_NONE, prepare: prep() })), anr = JSON.parse(readFileSync(out, 'utf8')), nrCheck = await quiet(() => checkArtifact(out))
  check('--check accepts the honest exit-3 artifact of a NOT-RUN arm', nrCheck === 0)
  check('a V8 that does not list the flag makes the flag arm NOT-RUN, never a run without the flag, and the run exits 3', nr === 3 && anr.arms[1].status === 'NOT-RUN' && /not listed/.test(anr.arms[1].reason) && /the committed harness carries it on its children's argv/.test(anr.arms[1].reason) && /cannot start its children on this node/.test(anr.arms[1].reason) && anr.arms[1].n === 0)
  writeFileSync(out, 'stale')
  let threw = null, cleaned2 = cleaned
  try { await quiet(() => probe(args(4), { gather: () => ({ flags: {} }), prepare: prep() })) } catch (e) { threw = e }
  check('a run that fails leaves no artifact (an earlier file is deleted first), and the arms\' cleanup still runs', threw !== null && !existsSync(out) && cleaned === cleaned2 + 1)
  const bad = async (a) => { try { await quiet(() => probe(a, { gather: () => FACTS_ON, prepare: prep() })); return null } catch (e) { return e.message } }
  check('--rounds 0, --rounds abc, and a hang time not below the limit are refused by name before anything runs', /--rounds must be/.test(await bad(['--rounds', '0', '--out', out])) && /--rounds must be/.test(await bad(['--rounds', 'abc', '--out', out])) && /--hang-ms must be above 0 and below --limit-ms/.test(await bad(['--rounds', '1', '--hang-ms', '5000', '--limit-ms', '1000', '--out', out])) && /--hang-ms must be above 0 and below --limit-ms/.test(await bad(['--rounds', '1', '--hang-ms', '0', '--limit-ms', '1000', '--out', out])) && /--hang-ms must be above 0 and below --limit-ms/.test(await bad(['--rounds', '1', '--hang-ms', '-5', '--limit-ms', '1000', '--out', out])))
  check('--budget-s 3300s, --budget-s abc, --budget-s 0 and --budget-s -5 are refused by name before anything runs (a budget the probe cannot read is no budget: a stop only by the job timeout, and no artifact)', (await (async () => { const r = []; for (const v of ['3300s', 'abc', '0', '-5']) r.push(await bad(['--rounds', '1', '--budget-s', v, '--out', out])); return r })()).every((m) => /--budget-s must be a number of seconds above 0/.test(m ?? '')))
  check('the defaults are the ones this header states: 100 rounds, a 10 s hang time (the harness\'s GRACE_MS), a limit above it, and a local default budget of 1800 s (the workflow passes its own) that also leaves room inside the workflow\'s 75 minute job for a last round of two runs at their limit and hang time', DEFAULTS.rounds === 100 && DEFAULTS.hangMs === 10000 && DEFAULTS.limitMs > DEFAULTS.hangMs && DEFAULTS.budgetS === 1800 && DEFAULTS.budgetS + 2 * (DEFAULTS.limitMs + DEFAULTS.hangMs) / 1000 < 75 * 60 && /\bGRACE_MS = 10000\b/.test(readFileSync('scripts/child-verdict.mjs', 'utf8')))

  // the reading
  const mk = (facts, d, f) => { const arms = [d, f]; return { schema: SCHEMA, settings: { roundsRequested: 100, roundsCompleted: 100, hangMs: 10000, childGraceMs: 10000, budgetS: 1800 }, facts, arms, analysis: classifyArms(arms, facts) } }
  const arts = []
  for (const fx of [FACTS_ON, FACTS_OFF, FACTS_NONE, { flags: {} }]) for (const h of [0, 1, 8]) { const a = mk(fx, dflt(h), flag(0)); a.coverage = coverageLine(a); a.reading = readingLines(a); arts.push(a) }
  check('no reading, in any of 12 combinations of flag default and hang count, states a cause or a mechanism', arts.length === 12 && arts.every((a) => !a.reading.some((l) => /mechanism|because|caused|deadlock|is not what hangs/i.test(l))))
  check('the reading says k of N for each arm, the children and their labels, and the flag default as it is (ON, OFF as a control, not listed, not recorded)', /^default arm \(the harness with the flag taken out of its child's argv\): 8 of 100 clean harness runs had a child read by its verdict/.test(arts[2].reading[0]) && /^default arm \(the harness as it is\): 8 of 100/.test(readingLines({ ...arts[2], schema: SCHEMA_V1 })[0]) && arts[2].reading.some((l) => /^default: children read by their verdict 8 of 1200, by label: a hit is never recorded 8$/.test(l)) && arts[2].reading.some((l) => l === '--concurrent-sparkplug is ON by default on this node') && arts[5].reading.some((l) => /is OFF by default on this node: the no-concurrent-sparkplug arm is the same command as default/.test(l)) && arts[8].reading.some((l) => /not listed by this node/.test(l)) && arts[11].reading.some((l) => /was not recorded/.test(l)))
  check('a default arm with no hung run prints its upper bound and does not claim a comparison; one that has some does not print it', /lost no child to a hang in 100 clean harness runs on this VM: there is no hang in it for a flag to remove; the 95% upper bound on its per-run rate is 3\.7%/.test(arts[0].reading.join('\n')) && !arts[2].reading.some((l) => /upper bound/.test(l)))
  const ln = mk(FACTS_ON, dflt(5, 10), flag(0))
  check('harness runs that were not clean are counted by kind in the reading for the arm that had them', readingLines({ ...ln, coverage: '' }).some((l) => /10 of 100 harness runs were not clean \(stuck 0, unexpected 10, error 0, harness did not end 0\)/.test(l)))
  const r7 = readingLines(mk(FACTS_ON, dflt(7), flag(0))), r0 = readingLines(arts[0] ?? mk(FACTS_ON, dflt(0), flag(0)))
  check('the flag arm\'s line carries its label and its p: "(UNDERPOWERED, Fisher p=1.40e-2 against default)"; a removal that does not survive the runs that were not clean also carries the adversarial p', r7.some((l) => /^no-concurrent-sparkplug: 0 of 100 clean harness runs had a child read by its verdict \(UNDERPOWERED, Fisher p=1\.40e-2 against default\)$/.test(l)) && readingLines({ ...mk(FACTS_ON, dflt(20), flag(0, 10)), coverage: '' }).some((l) => /\(INCONCLUSIVE, Fisher p=1\.07e-6 against default; p=7\.\d\de-2 with the runs that were not clean counted against the claim\)$/.test(l)))
  check('an arm with no child read by its verdict says "by label: none"; a default arm with no hung run and 10 harness runs that were not clean says that nothing is concluded about hanging', r0.some((l) => /^default: children read by their verdict 0 of 1200, by label: none$/.test(l)) && readingLines(mk(FACTS_ON, dflt(0, 10), flag(0))).some((l) => /^the default arm had no hung run, but 10 of 100 harness runs were not clean: nothing is concluded about hanging$/.test(l)))
  const rLog = readingLines(mk(FACTS_ON, dflt(8), flag(0))).find((l) => /^this VM's default arm/.test(l))
  check('the default arm is printed beside the logged counts, 8 of 92 and 8 of 46 since 2026-12-29 11:08Z, with the two p values, two-sided and not one rate: 8 of 100 against 8 of 92 is p=1.00, against 8 of 46 p=0.15', /^this VM's default arm, 8 of 100 = 8\.0% \(4\.1 to 15\.0\), against the logged counts of the harness \(other VMs, not one rate, see the header of scripts\/runner-harness-probe\.mjs\): 8 of 92 \(Fisher p=\d\.\d\de[+-]\d+\) and 8 of 46 since 2026-12-29 11:08Z \(Fisher p=\d\.\d\de[+-]\d+\), two-sided$/.test(rLog ?? '') && near(fisher(8, 100, 8, 92), Number(/8 of 92 \(Fisher p=([\d.e+-]+)\)/.exec(rLog)[1]), 0.01) && near(fisher(8, 100, 8, 46), Number(/8 of 46 since 2026-12-29 11:08Z \(Fisher p=([\d.e+-]+)\)/.exec(rLog)[1]), 0.01))
  const hungRounds = readingLines(mk(FACTS_ON, summariseHarness('default', [], [rec('ended'), rec('hung'), rec('ended'), rec('hung')]), flag(0))).find((l) => /^default: hung in rounds?/.test(l))
  check('the rounds in which a hung run fell are listed, with how many runs the arm had: "default: hung in rounds 2, 4 of 4"', hungRounds === 'default: hung in rounds 2, 4 of 4' && !readingLines(mk(FACTS_ON, dflt(0), flag(0))).some((l) => /hung in round/.test(l)))
  check('the list of hung rounds is capped at 20 with the rest counted: 25 hung runs of 25 give "rounds 1, 2, ... 20 and 5 more of 25"', readingLines(mk(FACTS_ON, summariseHarness('default', [], recs(0, 25)), flag(0))).some((l) => l === `default: hung in rounds ${Array.from({ length: 20 }, (_, i) => i + 1).join(', ')} and 5 more of 25`))
  const keyOf = (art) => readingLines(art).find((l) => /^key: /.test(l))
  check('the key defines every label that appears in the analysis and no other, with alpha: REPRODUCED and UNDERPOWERED for 7 of 100 against 0; NOT-REPRODUCED and NO-COMPARISON for 0 against 0', /^key: alpha 0\.01, Fisher exact two-sided; REPRODUCED: [^;]+; UNDERPOWERED: [^;]+$/.test(keyOf(mk(FACTS_ON, dflt(7), flag(0))) ?? '') && /^key: alpha 0\.01, Fisher exact two-sided; NOT-REPRODUCED: [^;]+; NO-COMPARISON: [^;]+$/.test(keyOf(mk(FACTS_ON, dflt(0), flag(0))) ?? ''))
  check('a default arm with no hung run against a flag arm that did hang is said to be compared the other way round, and does not say that no comparison is possible', (() => { const x = readingLines(mk(FACTS_ON, dflt(0), flag(8))).join('\n'); return /there is no hang in it for a flag to remove/.test(x) && /an arm that did have hung runs is compared with it above the other way round/.test(x) && /HIGHER/.test(x) && !/no comparison is possible/.test(x) })() && !readingLines(mk(FACTS_ON, dflt(0), flag(0))).some((l) => /the other way round/.test(l)))
  const cov = coverageLine(arts[2])
  const early = mk(FACTS_ON, dflt(8), flag(0)); early.settings.roundsCompleted = 2; early.settings.roundsRequested = 10
  check('a run stopped early says so in the coverage line with its own numbers (2 of 10 rounds each) and in the reading', /2 of 10 rounds each/.test(coverageLine(early)) && readingLines(early).some((l) => /^STOPPED EARLY: 2 of 10 rounds ran \(the 1800 s time budget\); every arm has 2$/.test(l)))
  const two = mk(FACTS_ON, summariseHarness('default', [], [...recs(10, 0), rec('hung', { labels: ['b label'] }), rec('hung', { k: 3, labels: ['a label', 'b label', 'b label'] })]), flag(0))
  check('the labels in the reading are ordered by count, then by name: b label 3, a label 1', readingLines(two).some((l) => /by label: b label 3, a label 1$/.test(l)))
  check('the coverage line says the child\'s grace is the harness\'s own: with a probe wait of 3000 ms and a grace of 10000 ms it prints 10000', /was alive 10000 ms later, the harness's own GRACE_MS/.test(coverageLine({ ...mk(FACTS_ON, dflt(1), flag(0)), settings: { ...mk(FACTS_ON, dflt(1), flag(0)).settings, hangMs: 3000, childGraceMs: 10000 } })))
  check('the coverage line says what ran and what did not: 2 of 2 arms, 100 of 100 rounds, 200 runs, 12 children, the flag on the child only, and NOT covered', /^COVERAGE: 2 of 2 arms ran, 100 of 100 rounds each \(200 harness runs, 200 of them clean/.test(cov) && /\(12 children: 2 baselines in parallel/.test(cov) && /the default arm is a copy of the harness with the flag taken out of its child's argv and the flag arm is the harness as committed/.test(cov) && /the flag arm is a copy of the harness with the flag on its child's argv/.test(coverageLine({ ...arts[2], schema: SCHEMA_V1 })) && /NOT covered: earlier steps of a job/.test(cov) && /the score harness's 165 children/.test(cov))

  // the arms' files, on the real harness
  const real = readFileSync(HARNESS, 'utf8')
  const flagged = `'${FLAG}', `
  const copy = defaultCopyOf(real)
  check('the committed harness has the flagged argv exactly once and the unflagged argv nowhere', real.split(ANCHOR_ARGV[1]).length === 2 && !real.includes(ANCHOR_ARGV[0]) && real.split(flagged).length === 2)
  check('the default copy is the harness with one removal: put the removed text back and the committed harness comes back, byte for byte, and the copy has the unflagged argv once and the flag in no argv', copy !== real && copy.split(ANCHOR_ARGV[0]).length === 2 && !copy.includes(flagged) && copy.replace(ANCHOR_ARGV[0], () => ANCHOR_ARGV[1]) === real && real.length - copy.length === flagged.length)
  check('an anchor that is missing, or occurs twice, is an error by name and builds no copy: also a harness that has lost its flag (the copy of a copy)', (() => { let a = '', b = '', c = ''; try { defaultCopyOf('nothing') } catch (e) { a = e.message } try { defaultCopyOf(real + real) } catch (e) { b = e.message } try { defaultCopyOf(copy) } catch (e) { c = e.message } return /found 0 times/.test(a) && /found 2 times/.test(b) && /found 0 times/.test(c) })())
  const cp = join(dir, 'copy-test.mjs')
  const prepared = prepareArms(HARNESS, cp)
  check('prepareArms writes the copy, names the two arms (default on the copy, the flag on the committed file), hashes what was measured, and its cleanup removes the copy', existsSync(cp) && readFileSync(cp, 'utf8') === copy && prepared.defs.length === 2 && prepared.defs[0].name === 'default' && prepared.defs[0].argv[0] === cp && prepared.defs[0].flags.length === 0 && prepared.defs[1].name === 'no-concurrent-sparkplug' && prepared.defs[1].argv[0] === HARNESS && prepared.defs[1].flags[0] === FLAG && prepared.defs[1].needs === 'concurrent-sparkplug' && /^[0-9a-f]{64}$/.test(prepared.subject.sha256.harness) && prepared.subject.sha256.defaultArmCopy !== prepared.subject.sha256.harness && prepared.subject.sha256.harness === createHash('sha256').update(real).digest('hex') && prepared.subject.sha256.defaultArmCopy === createHash('sha256').update(copy).digest('hex') && prepared.subject.removed === FLAG && /^[0-9a-f]{64}$/.test(prepared.subject.sha256.checkScript) && (prepared.cleanup(), !existsSync(cp)))
  check('--check still reads a v1 artifact: the committed 1000-round artifact of run 52907576009 passes, with its own run id and with its v1 coverage text', await quiet(() => checkArtifact('outbox/runner-harness-probe-1000-run-52907576009-2026-12-31.json', '52907576009')) === 0)

  // the real harness, once in each arm, and which children carried the flag
  // which processes of THIS run (the descendants of the harness this call started) carried the flag and --self-test on their argv: the children, started by the harness from the argv it was given
  const watch = async (argv) => {
    let saw = false
    const before = new Set(SPAWNED)
    const t = setInterval(() => {
      const root = [...SPAWNED].find((p) => !before.has(p))
      if (root === undefined) return
      for (const k of descendants(root) ?? []) {
        let c
        try { c = readFileSync(`/proc/${k.pid}/cmdline`, 'latin1').split('\0') } catch (_) { continue } // catch-ok: the process ended while it was being read
        if (c.includes(FLAG) && c.includes('--self-test')) saw = true
      }
    }, 5)
    try { const r = await runHarness(argv, { hangMs: 10000, limitMs: 120000 }); return { r, saw } } finally { clearInterval(t) }
  }
  const prep2 = prepareArms(HARNESS, DEFAULT_COPY)
  try {
    const wd = await watch(prep2.defs[0].argv), wf = await watch(prep2.defs[1].argv)
    for (const [n, w] of [['default', wd], ['no-concurrent-sparkplug', wf]]) if (w.r.how === 'hung') console.log(`NOTE  the self-test's real harness run in the ${n} arm had ${w.r.k} child(ren) read by their verdict (${w.r.labels.join('; ')}): reported here, not in the artifact`)
    check('the default arm, the harness with the flag taken out: one clean run (ended, or hung with its children counted), 12 children, 10 of 10 caught, and no process in it carried the flag', (wd.r.how === 'ended' || wd.r.how === 'hung') && wd.r.n === 12 && wd.r.code === 0 && wd.saw === false)
    check('the flag arm, the harness as committed: one clean run, and a process started with the flag AND --self-test was seen: the flag reached the children', (wf.r.how === 'ended' || wf.r.how === 'hung') && wf.r.n === 12 && wf.r.code === 0 && wf.saw === true)
  } finally { prep2.cleanup() }
  check('after the run the default copy is gone from scripts/ and the committed harness is the file it was: it still has the flagged argv once', !existsSync(DEFAULT_COPY) && readFileSync(HARNESS, 'utf8') === real)

  // the workflow, as text: nothing here runs it (the dispatch does), but what the workflow says about when an artifact is committed, how many rounds it takes and what it runs first is read from the file,
  // so that a line removed or loosened is a red row (scripts/mutate-runner-harness-probe.mjs mutates a copy of the workflow and points RUNNER_HARNESS_PROBE_WORKFLOW at it)
  const wf = readFileSync(process.env.RUNNER_HARNESS_PROBE_WORKFLOW ?? '.github/workflows/runner-harness-probe.yml', 'utf8')
  const wsteps = wf.slice(wf.indexOf('\n    steps:')).split('\n      - ').slice(1)
  const wstep = (name) => wsteps.find((s) => s.startsWith(`name: ${name}\n`)) ?? ''
  const gated = "if: steps.check.outcome == 'success'"
  check('the workflow places and commits the artifact only when its own check passed: the Place and Commit steps carry "if: steps.check.outcome == \'success\'" and no other if, and the check step is the one with id check', wstep('Place the artifact').includes(`\n        ${gated}\n`) && wstep('Commit the artifact').includes(`\n        ${gated}\n`) && !/\n {8}if: always\(\)/.test(wstep('Place the artifact') + wstep('Commit the artifact')) && /\n {8}id: check\n/.test(wstep('The stored counts re-derive the stored analysis')) && !/\n {8}if:/.test(wstep('The stored counts re-derive the stored analysis') + wstep('Probe')))
  check('the workflow takes 3 to 1000 rounds, whole numbers of at most 4 digits, 100 by default (the default of this file), says so in the dispatch description, and refuses the rest before the probe runs', wf.includes("default: '100'") && DEFAULTS.rounds === 100 && wf.includes('case "$ROUNDS" in \'\'|*[!0-9]*) echo "rounds must be a whole number, got \'$ROUNDS\'"; exit 1;; esac') && wf.includes('if [ "${#ROUNDS}" -gt 4 ] || [ "$ROUNDS" -lt 3 ] || [ "$ROUNDS" -gt 1000 ]; then echo "rounds must be 3 to 1000, got $ROUNDS"; exit 1; fi') && wf.includes("description: 'Rounds per arm, 3 to 1000 ("))
  check('the workflow runs the self-test first, the probe into the runner\'s temp directory (not into outbox/), then the check with this run\'s id, and commits the file this probe writes by default', wsteps.findIndex((s) => s.startsWith('name: The probe can still fail')) < wsteps.findIndex((s) => s.startsWith('name: Probe')) && wstep('The probe can still fail').includes('run: node scripts/runner-harness-probe.mjs --self-test') && wstep('Probe').includes('--rounds "$ROUNDS" --out "$RUNNER_TEMP/runner-harness-probe.json"') && wstep('The stored counts re-derive the stored analysis').includes('--check "$RUNNER_TEMP/runner-harness-probe.json" --run-id "$GITHUB_RUN_ID"') && wstep('Commit the artifact').includes(`PROBE_PATHS='${DEFAULTS.out}'`) && wstep('Place the artifact').includes(`outbox/runner-harness-probe-latest.json`))
  check('the workflow gives the probe, on its node command line, a budget in whole seconds that covers 1000 rounds at the measured 2.52 s a round (run 52891542294: 252 s for 100) with a quarter to spare, that fits the job\'s timeout with a last round of two harness runs at their limit and hang time (620 s) and 300 s for the steps around the probe (16 s measured), and changes neither the harness\'s limit nor its hang time nor the step\'s own timeout', (() => { const cmd = (wstep('Probe').split('\n').find((l) => /node scripts\/runner-harness-probe\.mjs/.test(l)) ?? '').replace(/\s#.*$/, ''), b = /\s--budget-s (\d+)(?=\s|$)/.exec(cmd), m = /\n {4}timeout-minutes: (\d+)\n/.exec(wf); return !!b && !!m && Number(b[1]) >= 1000 * 2.52 * 1.25 && Number(b[1]) + 2 * (DEFAULTS.limitMs + DEFAULTS.hangMs) / 1000 + 300 <= Number(m[1]) * 60 && !/--limit-ms|--hang-ms/.test(cmd) && !/timeout-minutes/.test(wstep('Probe')) })())
  check('the workflow may write contents, is cut off after 75 minutes (the budget it gives the probe leaves room for that), and its Result step fails unless the probe exit code was 0 or 3', /\npermissions:\n {2}contents: write\n/.test(wf) && /\n {4}timeout-minutes: 75\n/.test(wf) && wstep('Result').includes('[ "$code" = "0" ] || [ "$code" = "3" ]'))

  console.log(`\n${failed === 0 ? 'OK' : 'FAILED'}: ${ran - failed} of ${ran} rows passed`)
  return failed === 0 ? 0 : 1
}

/** Run the rows in a fresh directory. A row that throws is a FAIL line (a crash is a defect found, never silence), and whatever a broken kill left alive is killed at the end, by pid. */
export const selfTest = async () => {
  const dir = mkdtempSync(join(tmpdir(), 'runner-harness-probe-selftest-'))
  try { return await rows(dir) } catch (e) { console.log(`FAIL  the self-test threw: ${String(e?.stack ?? e).split('\n').slice(0, 3).join(' | ')}`); return 1 } finally {
    for (const pid of SPAWNED) { for (const k of descendants(pid) ?? []) { try { process.kill(k.pid, 'SIGKILL') } catch (_) {} } try { process.kill(pid, 'SIGKILL') } catch (_) {} } // catch-ok: already gone
    rmSync(dir, { recursive: true, force: true })
    rmSync(DEFAULT_COPY, { force: true })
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
