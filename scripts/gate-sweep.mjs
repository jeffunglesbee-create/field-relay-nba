#!/usr/bin/env node
// gate-sweep: run the gates a push would run, here, and say honestly which ones cannot run here.
//
// WHY (2026-12-23). A session sweeping deploy.yml's gates in a cloud sandbox gets red for steps that can never pass there: the
// ones that need a secret the sandbox does not hold (RELAY_SHARED_SECRET, CLOUDFLARE_API_TOKEN ...), the deploy itself, and every
// step that reads the deployed Worker (everything after the deploy step, and the whole `verify` job, which `needs: deploy`). The
// session then explains each red away by hand, which is the habit Rule 77 exists to stop, and a hand-written extractor that splits
// a chained command ("a && b") or a multi-line `run:` block misses the second half (seen twice: 2026-12-22, here and in the
// field-laboratory session whose screenshot the owner sent). This tool reads the workflow, not a list kept by hand:
//
//   local        runs here, exactly as the runner runs it (the whole `run:` block under bash -e, chains and all)
//   runner-only  cannot run here, with the REASON: secret (named), deploys, post-deploy, after-job, expression, condition, shell,
//                working-directory. Never reported as pass or fail; its result is read from the deploy run (--runner) or said absent.
//   action       a `uses:` step before the deploy (checkout, setup-node): nothing to run
//
// Every number it prints has its denominator (Rule 91). A parse it does not understand is an error, never a guess.
//
// Usage:
//   node scripts/gate-sweep.mjs --list [--workflow deploy.yml] [--runner]   classify only; no execution (--runner adds the deploy run's results)
//   node scripts/gate-sweep.mjs --run  [--workflow deploy.yml] [--worktree] [--only RE] [--skip RE] [--timeout SEC (default 2400)] [--allow-dirty] [--no-runner]
//       --worktree sweeps a clean checkout of HEAD in a temporary git worktree and removes it: nothing a step (or a killed mutation harness) leaves behind reaches your tree
//   node scripts/gate-sweep.mjs --self-test                               the parser, the classifier and the executor, on fixtures and on the real workflows
//   node scripts/gate-sweep.mjs --mutate                                  breaks this file eighteen ways; each must turn --self-test red (Rule 90)
// Exit: 0 every local step passed; 1 a local step failed; 2 harness error (parse, dirty tree, files left behind); 3 inconclusive (a timeout).
// --run is SERIAL on purpose: mutation scripts edit src/ in place, and two at once corrupt each other (seen 2026-12-22: 17 false reds).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SELF = fileURLToPath(import.meta.url)

// ───────────────────────────── a strict reader for the subset of YAML that workflows use ─────────────────────────────
export class WorkflowParseError extends Error {}
const fail = (file, n, msg) => { throw new WorkflowParseError(`${file}:${n + 1}: ${msg}`) }
const indentOf = l => l.length - l.trimStart().length
const skippable = l => /^\s*(#.*)?$/.test(l)

function scalar(raw, file, n) {
  const v = raw.trim()
  if (v === '') return ''
  if (/^[&*!]/.test(v)) fail(file, n, `anchors, aliases and tags are not supported: ${v.slice(0, 30)}`)
  if (v[0] === '{') fail(file, n, `flow mappings are not supported: ${v.slice(0, 30)}`)
  if (v[0] === '"') {
    let out = '', i = 1
    for (; i < v.length; i++) {
      const c = v[i]
      if (c === '\\') { const d = v[++i], m = { n: '\n', t: '\t', '"': '"', '\\': '\\', '/': '/' }[d]; if (m === undefined) fail(file, n, `escape \\${d} is not supported`); out += m; continue }
      if (c === '"') break
      out += c
    }
    if (i >= v.length) fail(file, n, 'a double-quoted scalar that does not end on its line')
    const rest = v.slice(i + 1).trim(); if (rest && rest[0] !== '#') fail(file, n, 'text after a quoted scalar')
    return out
  }
  if (v[0] === "'") {
    let out = '', i = 1
    for (; i < v.length; i++) { if (v[i] === "'") { if (v[i + 1] === "'") { out += "'"; i++; continue } break } out += v[i] }
    if (i >= v.length) fail(file, n, 'a single-quoted scalar that does not end on its line')
    const rest = v.slice(i + 1).trim(); if (rest && rest[0] !== '#') fail(file, n, 'text after a quoted scalar')
    return out
  }
  return v.replace(/\s+#.*$/, '').trim()
}

function flowList(raw, file, n) {
  const v = raw.replace(/\s+#.*$/, '').trim()
  if (!v.endsWith(']')) fail(file, n, 'a flow list that does not end on its line')
  const inner = v.slice(1, -1).trim()
  return inner === '' ? [] : inner.split(',').map(x => scalar(x, file, n))
}

// the extent of the block under a key at `keyIndent` on line i: lines more indented than the key, blanks and comments inside it included
function blockEnd(lines, i, end, keyIndent) {
  let last = i
  for (let j = i + 1; j < end; j++) {
    if (skippable(lines[j])) continue
    if (indentOf(lines[j]) > keyIndent) last = j; else break
  }
  return last + 1
}

function parseList(lines, start, end, file) {
  const items = []
  let i = start, itemIndent = null
  while (i < end) {
    if (skippable(lines[i])) { i++; continue }
    const ind = indentOf(lines[i]), m = /^(\s*)-([ \t]+)(.*)$/.exec(lines[i]) || /^(\s*)-()$/.exec(lines[i])
    if (!m) fail(file, i, `expected a list item, found: ${lines[i].trim().slice(0, 40)}`)
    if (itemIndent === null) itemIndent = ind
    if (ind !== itemIndent) fail(file, i, `list item at indent ${ind}, the list is at ${itemIndent}`)
    let j = i + 1
    while (j < end && (skippable(lines[j]) || indentOf(lines[j]) > itemIndent)) j++
    while (j > i + 1 && skippable(lines[j - 1])) j--
    const body = m[3] === undefined ? '' : m[3]
    if (/^[A-Za-z0-9_.-]+:(\s|$)/.test(body)) {
      const keyIndent = itemIndent + 1 + m[2].length, sub = lines.slice(i, j)
      sub[0] = ' '.repeat(keyIndent) + body
      items.push(parseMap(sub, 0, sub.length, keyIndent, file, i))
    } else items.push(scalar(body, file, i))
    i = j
  }
  return items
}

// a map: values are a string, an array, or a nested Map. `at` is the line number the slice starts at, for error messages.
function parseMap(lines, start, end, keyIndent, file, at = 0) {
  const out = new Map(), where = new Map()
  const F = (n, msg) => fail(file, at + n, msg)
  let i = start
  while (i < end) {
    const l = lines[i]
    if (skippable(l)) { i++; continue }
    if (indentOf(l) !== keyIndent) F(i, `expected a key at indent ${keyIndent}, found indent ${indentOf(l)}: ${l.trim().slice(0, 40)}`)
    const m = /^\s*([A-Za-z0-9_.-]+):(?:[ \t]+(.*))?$/.exec(l)
    if (!m) F(i, `not a "key: value" line: ${l.trim().slice(0, 50)}`)
    const key = m[1], rest = (m[2] ?? '').trimEnd()
    if (out.has(key)) F(i, `duplicate key ${key}`)
    where.set(key, at + i)
    const bs = /^([|>])([+-]?)(\d?)\s*(#.*)?$/.exec(rest)
    if (bs) {
      if (bs[1] === '>') F(i, 'folded block scalars (>) are not supported')
      if (bs[3]) F(i, 'block scalar indentation indicators are not supported')
      let j = i + 1
      while (j < end && (lines[j].trim() === '' || indentOf(lines[j]) > keyIndent)) j++
      const blk = lines.slice(i + 1, j), first = blk.find(x => x.trim() !== ''), bi = first === undefined ? 0 : indentOf(first)
      let text = blk.map(x => (x.trim() === '' ? '' : x.slice(bi))).join('\n')
      text = bs[2] === '+' ? text : text.replace(/\n+$/, '') + (bs[2] === '-' || text.trim() === '' ? '' : '\n')
      out.set(key, text); i = j; continue
    }
    if (rest === '' || rest[0] === '#') {
      const j = blockEnd(lines, i, end, keyIndent)
      let k = i + 1; while (k < j && skippable(lines[k])) k++
      if (k >= j) { out.set(key, ''); i = j; continue }
      const childIndent = indentOf(lines[k])
      out.set(key, /^\s*-(\s|$)/.test(lines[k]) ? parseList(lines, k, j, file) : parseMap(lines, k, j, childIndent, file, at))
      i = j; continue
    }
    if (rest[0] === '[') { out.set(key, flowList(rest, file, at + i)); i++; continue }
    out.set(key, scalar(rest, file, at + i)); i++
  }
  out.where = where
  return out
}

const STEP_KEYS = new Set(['name', 'id', 'if', 'uses', 'run', 'with', 'env', 'continue-on-error', 'shell', 'working-directory', 'timeout-minutes'])
const JOB_KEYS = new Set(['name', 'runs-on', 'needs', 'if', 'env', 'permissions', 'timeout-minutes', 'concurrency', 'outputs', 'steps', 'continue-on-error'])
const asObj = (m, what, file) => {
  if (m === undefined || m === '') return {}
  if (!(m instanceof Map)) throw new WorkflowParseError(`${file}: ${what} must be a map`)
  const o = {}
  for (const [k, v] of m) { if (typeof v !== 'string') throw new WorkflowParseError(`${file}: ${what}.${k} must be a scalar`); o[k] = v }
  return o
}

export function parseWorkflow(text, file = 'workflow.yml') {
  const lines = text.replace(/\r/g, '').split('\n')
  const top = parseMap(lines, 0, lines.length, 0, file)
  for (const k of top.keys()) if (!['name', 'on', 'permissions', 'env', 'jobs', 'concurrency', 'run-name'].includes(k)) throw new WorkflowParseError(`${file}: top-level key ${k} is not supported`)
  const jobsMap = top.get('jobs')
  if (!(jobsMap instanceof Map)) throw new WorkflowParseError(`${file}: no jobs`)
  const wfEnv = asObj(top.get('env'), 'env', file), jobs = []
  for (const [id, jm] of jobsMap) {
    if (!(jm instanceof Map)) throw new WorkflowParseError(`${file}: job ${id} is not a map`)
    for (const k of jm.keys()) if (!JOB_KEYS.has(k)) throw new WorkflowParseError(`${file}: job ${id}: key ${k} is not supported (a job that calls a reusable workflow, a matrix or a container is not classified by guess)`)
    const stepsRaw = jm.get('steps'); if (!Array.isArray(stepsRaw)) throw new WorkflowParseError(`${file}: job ${id}: no steps`)
    const needsRaw = jm.get('needs'), needs = needsRaw === undefined ? [] : Array.isArray(needsRaw) ? needsRaw : [needsRaw]
    const steps = stepsRaw.map((sm, index) => {
      if (!(sm instanceof Map)) throw new WorkflowParseError(`${file}: job ${id}: step ${index} is not a map`)
      for (const k of sm.keys()) if (!STEP_KEYS.has(k)) throw new WorkflowParseError(`${file}: job ${id}: step ${index}: key ${k} is not supported`)
      const get = k => (typeof sm.get(k) === 'string' ? sm.get(k) : undefined)
      if (get('run') === undefined && get('uses') === undefined) throw new WorkflowParseError(`${file}: job ${id}: step ${index} has neither run nor uses`)
      return { index, name: get('name'), id: get('id'), ifCond: get('if'), uses: get('uses'), run: get('run'), shell: get('shell'), workingDirectory: get('working-directory'),
        continueOnError: get('continue-on-error'), env: asObj(sm.get('env'), `step ${index} env`, file), with: asObj(sm.get('with'), `step ${index} with`, file), line: sm.where.get('run') ?? sm.where.get('uses') }
    })
    jobs.push({ id, name: typeof jm.get('name') === 'string' ? jm.get('name') : id, needs, ifCond: typeof jm.get('if') === 'string' ? jm.get('if') : undefined, env: asObj(jm.get('env'), `job ${id} env`, file), steps })
  }
  return { file, name: typeof top.get('name') === 'string' ? top.get('name') : undefined, env: wfEnv, jobs, on: top.get('on') }
}

// a second, unrelated way to count steps: lines that start a step item at the usual indent. The parser must agree with it.
export function countStepStartsIndependently(text) {
  return text.replace(/\r/g, '').split('\n').filter(l => /^ {6}- (name|uses|run|id|if|env|with|shell|working-directory|continue-on-error|timeout-minutes):/.test(l)).length
}

// ───────────────────────────── the classifier ─────────────────────────────
const DEPLOY_RUN = /\bwrangler(@\S*)?\s+(deploy|publish)\b/
const DEPLOY_USES = /wrangler-action/
const ALWAYS = new Set([undefined, 'always()', 'success()', '!cancelled()'])
const exprs = s => (typeof s === 'string' ? s.match(/\$\{\{[\s\S]*?\}\}/g) || [] : [])
// the name GitHub gives a step in the jobs API: its own name, else "Run " + what it runs (measured 2026-12-23 on run 51412434805: "Run actions/checkout@v4")
export const displayName = step => step.name ?? (step.uses ? `Run ${step.uses}` : `Run ${step.run.split('\n')[0]}`)
const allText = step => [step.run, step.ifCond, ...Object.values(step.env), ...Object.values(step.with)].filter(x => typeof x === 'string')

export function classifyWorkflow(wf) {
  const rows = []
  for (const job of wf.jobs) {
    const deployIdx = job.steps.findIndex(s => (s.uses && DEPLOY_USES.test(s.uses)) || (s.run && DEPLOY_RUN.test(s.run)))
    for (const step of job.steps) {
      const texts = allText(step).concat(Object.values(job.env), Object.values(wf.env))
      const secrets = [...new Set(texts.flatMap(t => exprs(t)).flatMap(e => (/\bsecrets\b/.test(e) ? [...e.matchAll(/secrets\.([A-Za-z0-9_]+)/g)].map(m => m[1]).concat(/secrets\[|toJSON\(secrets/.test(e) ? ['*'] : []) : [])))]
      const otherExpr = [...new Set(texts.flatMap(t => exprs(t)).filter(e => !/\bsecrets\b/.test(e)))]
      let kind, reason, detail = ''
      if (step.index === deployIdx) { kind = 'runner-only'; reason = 'deploys'; detail = 'the deploy step: it writes production' }
      else if (job.needs.length > 0) { kind = 'runner-only'; reason = 'after-job'; detail = `job ${job.id} runs after ${job.needs.join(', ')}; its text is not read for what it touches (several steps embed base64 scripts)` }
      else if (job.ifCond !== undefined) { kind = 'runner-only'; reason = 'job-condition'; detail = job.ifCond }
      else if (deployIdx !== -1 && step.index > deployIdx) { kind = 'runner-only'; reason = 'post-deploy'; detail = 'runs after the deploy step; its text is not read for what it touches (several steps embed base64 scripts)' }
      else if (step.uses) { kind = 'action'; reason = 'action'; detail = step.uses }
      else if (secrets.length) { kind = 'runner-only'; reason = 'secret'; detail = secrets.join(', ') }
      else if (otherExpr.length) { kind = 'runner-only'; reason = 'expression'; detail = otherExpr.slice(0, 2).join(' ') }
      else if (![undefined, 'bash', 'sh'].includes(step.shell)) { kind = 'runner-only'; reason = 'shell'; detail = step.shell }
      else if (step.workingDirectory !== undefined) { kind = 'runner-only'; reason = 'working-directory'; detail = step.workingDirectory }
      else if (!ALWAYS.has(step.ifCond)) { kind = 'runner-only'; reason = 'condition'; detail = step.ifCond }
      else { kind = 'local'; reason = 'local' }
      rows.push({ job: job.id, index: step.index, name: step.name ?? (step.run ?? step.uses).split('\n')[0].slice(0, 70), kind, reason, detail, secrets, step, advisory: step.continueOnError === 'true' })
    }
  }
  return rows
}

export function summarise(rows) {
  const c = { total: rows.length, local: 0, action: 0, runnerOnly: 0, reasons: {} }
  for (const r of rows) { if (r.kind === 'local') c.local++; else if (r.kind === 'action') c.action++; else { c.runnerOnly++; c.reasons[r.reason] = (c.reasons[r.reason] || 0) + 1 } }
  return c
}

// ───────────────────────────── the executor ─────────────────────────────
function git(cwd, ...args) { return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }) }
export const treeSnapshot = cwd => new Set(git(cwd, 'status', '--porcelain', '--ignored', '--untracked-files=all').split('\n').filter(Boolean))

function shellArgs(step) {
  if (step.shell === 'bash') return ['bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step.run]]
  if (step.shell === 'sh') return ['sh', ['-e', '-c', step.run]]
  return ['bash', ['-e', '-c', step.run]]
}

export function runStep(step, { cwd, timeoutSec, env }) {
  return new Promise(resolve => {
    const t0 = Date.now(), [cmd, args] = shellArgs(step)
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env, ...step.env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', timedOut = false
    const take = d => { out += d; if (out.length > 400000) out = out.slice(-200000) }
    child.stdout.on('data', take); child.stderr.on('data', take)
    const killGroup = sig => { try { process.kill(-child.pid, sig) } catch (e) { if (e.code !== 'ESRCH') throw e } }
    let killTimer = null
    const timer = setTimeout(() => { timedOut = true; killGroup('SIGTERM'); killTimer = setTimeout(() => killGroup('SIGKILL'), 3000) }, timeoutSec * 1000)
    child.on('close', (code, signal) => { clearTimeout(timer); clearTimeout(killTimer); resolve({ code, signal, timedOut, ms: Date.now() - t0, tail: out.trim().split('\n').slice(-8).join('\n') }) })
  })
}

// a step that leaves a whole tree behind (a killed mutation harness left 406 trees, 32,886 entries) is reported as "N entries under <path>", not as a list
export function whereLeft(left) {
  const by = new Map()
  for (const l of left) { const p = l.replace(/^\S+\s+/, '').replace(/\/$/, ''), k = p.split('/').slice(0, 2).join('/'); by.set(k, (by.get(k) || 0) + 1) }
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => (n > 1 ? `${n} entries under ${k}` : k)).join('; ') + (by.size > 4 ? `; and ${by.size - 4} more place(s)` : '') + ` (${left.length} entries in all)`
}

// executes the local rows serially. Returns {results, stoppedBecause}. A step that leaves new files behind stops the sweep: the mutation scripts that
// follow refuse a dirty tree, and every red after that point would be the harness's.
export async function runLocal(rows, { cwd, timeoutSec = 2400, only = null, skip = null, log = () => {}, allowDirty = false, env = {}, baseline = new Set() }) {
  const results = []
  const dirty0 = treeSnapshot(cwd)
  if (dirty0.size && !allowDirty) {
    const entries = [...dirty0].filter(l => !l.startsWith('!!') && !baseline.has(l))
    if (entries.length) return { results, stoppedBecause: `the working tree is not clean (${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}: ${entries.slice(0, 4).join('; ')}). Mutation scripts refuse a dirty tree, so every one of them would read red. Commit or stash, or pass --allow-dirty.` }
  }
  const head0 = git(cwd, 'rev-parse', 'HEAD').trim()
  for (const r of rows) {
    if (r.kind !== 'local') continue
    const label = `${r.job}#${r.index} ${r.name}`
    if (only && !only.test(label)) { results.push({ row: r, status: 'not-selected' }); continue }
    if (skip && skip.test(label)) { results.push({ row: r, status: 'not-selected' }); continue }
    const before = treeSnapshot(cwd)
    const res = await runStep(r.step, { cwd, timeoutSec, env })
    const after = treeSnapshot(cwd), left = [...after].filter(l => !before.has(l))
    let status = res.timedOut ? 'timeout' : res.code === 0 ? 'pass' : r.advisory ? 'advisory-fail' : 'fail'
    results.push({ row: r, status, ms: res.ms, tail: res.tail, code: res.code, left })
    log(r, results.at(-1))
    if (left.length) return { results, stoppedBecause: `step ${label} left new files behind: ${whereLeft(left)}. Stopped: later results would not be trustworthy. A killed step (a timeout) can leave a mutation harness's copies; they are yours to remove, the tool never deletes.` }
    if (git(cwd, 'rev-parse', 'HEAD').trim() !== head0) return { results, stoppedBecause: `step ${label} moved HEAD` }
  }
  return { results, stoppedBecause: null }
}

// how much history the checkout has. A gate that reads history (merge-base, git log since a sha) is red in a shallow clone and green in a full one: on 2026-12-24 this tool
// reported check-handoff-current red in a 333-commit sandbox clone (of 9,663), and the same gate passed in a fresh full clone and on the runner. Said at the top and beside every red.
export function checkoutDepth(cwd) {
  return { shallow: git(cwd, 'rev-parse', '--is-shallow-repository').trim() === 'true', commits: Number(git(cwd, 'rev-list', '--count', 'HEAD').trim()) }
}
export const depthNote = d => (d.shallow ? `SHALLOW checkout, ${d.commits} commits of history: a gate that reads history can be red here and green on a full clone; check a red there before calling it a defect` : `full history, ${d.commits} commits`)

// a pristine checkout of HEAD to sweep in: nothing a step leaves behind, or a killed mutation harness leaves, reaches the working tree, and the working tree stays free to edit
export function makeWorktree(cwd) {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-sweep-wt-')), dir = path.join(parent, path.basename(cwd)), baseline = new Set()  // named as the working tree is: scripts/absence-collapse-ratchet.sh refuses a checkout not called field-relay-nba (seen in the first --worktree run)
  git(cwd, 'worktree', 'add', '--detach', '-q', dir, 'HEAD')
  const nm = path.join(cwd, 'node_modules')
  if (fs.existsSync(nm)) { fs.symlinkSync(nm, path.join(dir, 'node_modules')); baseline.add('?? node_modules') }
  return { dir, parent, baseline }
}
export function dropWorktree(cwd, wt) { try { git(cwd, 'worktree', 'remove', '--force', wt.dir) } finally { fs.rmSync(wt.parent, { recursive: true, force: true }); git(cwd, 'worktree', 'prune') } }

// runs the local rows, in `cwd` or in a clean worktree of HEAD that is removed afterwards
export async function sweepIn(cwd, rows, { worktree = false, note = () => {}, ...opts }) {
  let runCwd = cwd, wt = null
  if (worktree) {
    const uncommitted = git(cwd, 'status', '--porcelain').split('\n').filter(Boolean)
    wt = makeWorktree(cwd); runCwd = wt.dir
    note(`SWEEPING a clean worktree of HEAD ${git(cwd, 'rev-parse', '--short', 'HEAD').trim()}; ${uncommitted.length} uncommitted change(s) in ${cwd} are NOT in it${uncommitted.length ? ` (${uncommitted.slice(0, 3).join('; ')})` : ''}`)
  }
  try { return await runLocal(rows, { ...opts, cwd: runCwd, baseline: wt ? wt.baseline : undefined }) } finally { if (wt) dropWorktree(cwd, wt) }
}

// ───────────────────────────── what the runner said ─────────────────────────────
function ghApi(route) {
  const r = spawnSync('gh', ['api', route], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.error) throw new Error(`gh is not available: ${r.error.message}`)
  if (r.status !== 0) throw new Error(`gh api ${route}: ${(r.stderr || r.stdout).trim().slice(0, 160)}`)
  return JSON.parse(r.stdout)
}
const repoSlug = cwd => { const u = git(cwd, 'remote', 'get-url', 'origin').trim(); const m = /github\.com[:/]([^/]+\/[^/.]+)(\.git)?$/.exec(u); if (!m) throw new Error(`cannot read owner/repo from ${u.replace(/\/\/[^@]*@/, '//')}`); return m[1] }
const pushPaths = wf => { const push = wf.on instanceof Map ? wf.on.get('push') : null; const p = push instanceof Map ? push.get('paths') : null; return Array.isArray(p) ? p : null }

// the deploy run for HEAD, or the latest one when no deployable path changed since it. Returns {note, byKey} where byKey maps "job|name|occurrence" to a conclusion.
export function resolveRunnerStatus(wf, rows, cwd, workflowFile, api = ghApi) {
  const slug = repoSlug(cwd), head = git(cwd, 'rev-parse', 'HEAD').trim()
  const runs = api(`repos/${slug}/actions/workflows/${workflowFile}/runs?per_page=30&branch=main`).workflow_runs
  let run = runs.find(x => x.head_sha === head), note
  if (run) note = `the run for HEAD ${head.slice(0, 8)}`
  else {
    // the newest run that is BEHIND HEAD: a run at a commit this checkout lacks, or that is ahead of it, says nothing about HEAD
    const behind = x => { try { git(cwd, 'merge-base', '--is-ancestor', x.head_sha, head); return true } catch { return false } }
    const paths = pushPaths(wf), latest = runs.find(x => (x.status === 'completed' || x.status === 'in_progress') && behind(x))
    if (!paths || !latest) return { note: `no ${workflowFile} run for HEAD ${head.slice(0, 8)}, and none of the ${runs.length} latest runs is at a commit behind it (the newest is at ${(runs[0]?.head_sha || 'none').slice(0, 8)}${runs[0] && !behind(runs[0]) ? ', which is not behind HEAD: pull or push first' : ''})`, byKey: null }
    let changed
    try { changed = git(cwd, 'diff', '--name-only', latest.head_sha, head, '--', ...paths.map(p => p.replace(/\/\*\*$/, '/'))).split('\n').filter(Boolean) } catch (e) { return { note: `run ${latest.id} is at ${latest.head_sha.slice(0, 8)}, which this checkout does not have (git: ${String(e.message).split('\n')[0].slice(0, 80)})`, byKey: null } }
    if (changed.length) return { note: `no run for HEAD ${head.slice(0, 8)}: ${changed.length} deployable file(s) changed since the latest run ${latest.id} at ${latest.head_sha.slice(0, 8)} (${changed.slice(0, 3).join(', ')})`, byKey: null }
    run = latest; note = `run ${run.id} at ${run.head_sha.slice(0, 8)} (${run.status}); nothing under ${paths.join(', ')} changed between it and HEAD ${head.slice(0, 8)}`
  }
  const jobs = api(`repos/${slug}/actions/runs/${run.id}/jobs?per_page=100`).jobs, byKey = new Map()
  for (const j of jobs) { const seen = {}; for (const s of j.steps || []) { seen[s.name] = (seen[s.name] || 0) + 1; byKey.set(`${j.name}|${s.name}|${seen[s.name]}`, s.conclusion ?? s.status) } }
  const occ = {}
  for (const r of rows) { const k = `${r.job}|${displayName(r.step)}`; occ[k] = (occ[k] || 0) + 1; r.occurrence = occ[k] }
  return { note, byKey, runId: run.id }
}

export function runnerStatusOf(row, status) {
  if (!status || !status.byKey) return 'unknown'
  return status.byKey.get(`${row.job}|${displayName(row.step)}|${row.occurrence}`) ?? 'unmatched'
}

// ───────────────────────────── the command line ─────────────────────────────
const repoRoot = () => git(process.cwd(), 'rev-parse', '--show-toplevel').trim()

function printList(rows, wf, status, out) {
  const sum = summarise(rows), jobsLine = wf.jobs.map(j => `${j.id} ${j.steps.length}`).join(', ')
  out(`${wf.file}: ${sum.total} steps (jobs: ${jobsLine}); independent count of step starts: ${countStepStartsIndependently(fs.readFileSync(wf.path, 'utf8'))}`)
  out(`  local ${sum.local} | runner-only ${sum.runnerOnly} (${Object.entries(sum.reasons).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}) | action ${sum.action}`)
  for (const r of rows.filter(x => x.kind === 'runner-only')) {
    const st = status ? `  [runner: ${runnerStatusOf(r, status)}${r.advisory ? ', continue-on-error: success proves nothing' : ''}]` : ''
    out(`  RUNNER-ONLY ${r.reason.padEnd(12)} ${r.job}#${r.index} ${r.name.slice(0, 72)}  (${String(r.detail).replace(/\s+/g, ' ').slice(0, 70)})${r.reason !== 'secret' && r.secrets.length ? `  [also reads secrets: ${r.secrets.join(', ')}]` : ''}${st}`)
  }
}

// a local failure beside what the runner said about the same step in the same run: red in both is a real failure; red here and green there is a difference between the two
// environments, which is the thing to look at (the runner's green is not proof: see continue-on-error and shallow checkouts)
export function failureLines(results, status, depth = null) {
  return results.filter(x => x.status === 'fail' || x.status === 'advisory-fail').map(x => {
    const r = x.row, there = !status ? 'not asked (--runner)' : !status.byKey ? 'no run applies' : `${runnerStatusOf(r, status)}${r.advisory ? ', continue-on-error' : ''} in run ${status.runId}`
    return `  LOCAL RED ${r.job}#${r.index} ${r.name.slice(0, 70)}  [runner: ${there}]${depth && depth.shallow ? `  [SHALLOW checkout: ${depth.commits} commits]` : ''}`
  })
}

function runnerSummary(rows, status, out) {
  const ro = rows.filter(r => r.kind === 'runner-only')
  if (!status) { out(`RUNNER-ONLY ${ro.length} step(s): not run here, and the runner's result was not asked for (--runner)`); return null }
  if (!status.byKey) { out(`RUNNER-ONLY ${ro.length} step(s): not run here. ${status.note}`); return null }
  const tally = {}
  for (const r of ro) { const s = runnerStatusOf(r, status); tally[s] = (tally[s] || 0) + 1 }
  out(`RUNNER-ONLY ${ro.length} step(s) not run here; ${status.note}: ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ')} (of ${ro.length})`)
  const bad = ro.filter(r => !['success', 'skipped'].includes(runnerStatusOf(r, status)))
  for (const r of bad.slice(0, 12)) out(`    ${runnerStatusOf(r, status).padEnd(10)} ${r.job}#${r.index} ${r.name.slice(0, 80)}`)
  if (bad.length > 12) out(`    ... and ${bad.length - 12} more`)
  const adv = ro.filter(r => r.advisory).length
  if (adv) out(`    ${adv} of those are continue-on-error: GitHub reports them success over a failure, so their success proves nothing`)
  return tally
}

async function main(argv) {
  const has = f => argv.includes(f), val = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d }
  if (has('--self-test')) return selfTest()
  if (has('--mutate')) return mutate()
  const cwd = repoRoot(), wfFile = val('--workflow', 'deploy.yml'), wfPath = path.join(cwd, '.github/workflows', wfFile)
  let wf
  try { wf = parseWorkflow(fs.readFileSync(wfPath, 'utf8'), wfFile); wf.path = wfPath } catch (e) { console.error(`HARNESS ERROR: ${e.message}`); return 2 }
  const rows = classifyWorkflow(wf)
  const wantRun = has('--run'), wantRunner = has('--runner') || (wantRun && !has('--no-runner'))
  let status = null
  if (wantRunner) { try { status = resolveRunnerStatus(wf, rows, cwd, wfFile) } catch (e) { status = { note: `the runner's result could not be read: ${e.message}`, byKey: null } } }
  const depth = checkoutDepth(cwd)
  console.log(`CHECKOUT ${depthNote(depth)}`)
  printList(rows, wf, status, console.log)
  if (!wantRun) { runnerSummary(rows, status, console.log); return 0 }
  const only = val('--only', null), skip = val('--skip', null)
  const { results, stoppedBecause } = await sweepIn(cwd, rows, { worktree: has('--worktree'), timeoutSec: Number(val('--timeout', 2400)), only: only && new RegExp(only), skip: skip && new RegExp(skip), allowDirty: has('--allow-dirty'),
    log: (r, x) => console.log(`  ${x.status.toUpperCase().padEnd(13)} [${(x.ms / 1000).toFixed(1)}s] ${r.job}#${r.index} ${r.name.slice(0, 80)}${x.status === 'pass' ? '' : '\n' + String(x.tail).split('\n').map(l => '      | ' + l).join('\n')}`), note: console.log })
  if (stoppedBecause) console.log(`STOPPED: ${stoppedBecause}`)
  const n = s => results.filter(x => x.status === s).length, ran = results.filter(x => x.status !== 'not-selected').length, local = rows.filter(r => r.kind === 'local').length
  console.log(`LOCAL ran ${ran} of ${local}: passed ${n('pass')}, FAILED ${n('fail')}, advisory-failed ${n('advisory-fail')} (continue-on-error), timed out ${n('timeout')}, not selected ${n('not-selected')}, not reached ${local - results.length}`)
  runnerSummary(rows, status, console.log)
  for (const l of failureLines(results, status, depth)) console.log(l)
  const verdict = stoppedBecause ? 2 : n('fail') ? 1 : n('timeout') || ran < local - n('not-selected') ? 3 : 0
  console.log(`VERDICT ${['PASS (every local step passed; runner-only steps are not part of this verdict)', 'FAIL', 'HARNESS ERROR', 'INCONCLUSIVE'][verdict]}`)
  return verdict
}

// ───────────────────────────── self-test ─────────────────────────────
const FIXTURE = `name: Fixture
on:
  push:
    branches: [main]
    paths:
      - 'src/**'
      - 'wrangler.toml'
  workflow_dispatch:
permissions:
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      # a comment between steps, and a name with a colon and a quote in it
      - name: "gate one: the chained one"
        if: always()
        run: |
          # a shell comment inside the block
          node scripts/a.mjs

          node scripts/b.mjs && node scripts/c.mjs
      - name: gate two reads a secret
        if: always()
        env:
          RELAY_SHARED_SECRET: \${{ secrets.RELAY_SHARED_SECRET }}
        run: node scripts/d.mjs --live
      - name: gate three reads the run id
        run: echo \${{ github.run_id }}
      - name: gate four is conditional
        if: github.event_name == 'push'
        run: node scripts/e.mjs
      - name: gate five uses a shell this tool does not run
        shell: python
        run: print(1)
      - name: gate six is a plain local gate
        run: node scripts/f.mjs   # trailing comment
      - id: wrangler_deploy
        name: Deploy
        continue-on-error: true
        uses: cloudflare/wrangler-action@v3
        with:
          apiToken: \${{ secrets.CLOUDFLARE_API_TOKEN }}
      - name: health after the deploy
        run: curl -s https://example.workers.dev/health
      - name: probe after the deploy
        run: |
          curl -s https://example.workers.dev/a
          curl -s https://example.workers.dev/b
  verify:
    needs: deploy
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: live gate
        run: node scripts/check-live.mjs --live
`
const FIXTURE_EXPECT = [
  ['deploy', 0, 'action'], ['deploy', 1, 'local'], ['deploy', 2, 'runner-only:secret:RELAY_SHARED_SECRET'], ['deploy', 3, 'runner-only:expression'],
  ['deploy', 4, 'runner-only:condition'], ['deploy', 5, 'runner-only:shell'], ['deploy', 6, 'local'], ['deploy', 7, 'runner-only:deploys'],
  ['deploy', 8, 'runner-only:post-deploy'], ['deploy', 9, 'runner-only:post-deploy'], ['verify', 0, 'runner-only:after-job'], ['verify', 1, 'runner-only:after-job'],
]
// the nine runner-only steps of FIXTURE in order (secret, expression, condition, shell, deploys, post-deploy x2, verify x2; the unnamed checkout step is found by the name the runner gives it), against the fake job list in the self-test
const EXPECT_RUNNER = 'success,unmatched,unmatched,unmatched,success,failure,unmatched,success,in_progress'
const REFUSED = [
  ['an anchor', 'jobs:\n  a:\n    runs-on: x\n    steps:\n      - name: &n x\n        run: y\n'],
  ['a folded scalar', 'jobs:\n  a:\n    runs-on: x\n    steps:\n      - name: x\n        run: >\n          a\n          b\n'],
  ['an unknown step key', 'jobs:\n  a:\n    runs-on: x\n    steps:\n      - name: x\n        run: y\n        matrix: z\n'],
  ['a matrix job', 'jobs:\n  a:\n    runs-on: x\n    strategy:\n      matrix:\n        a: [1]\n    steps:\n      - run: y\n'],
  ['a reusable-workflow job', 'jobs:\n  a:\n    uses: ./.github/workflows/x.yml\n'],
  ['a step with neither run nor uses', 'jobs:\n  a:\n    runs-on: x\n    steps:\n      - name: x\n'],
]

async function selfTest() {
  const rows = [], check = (name, ok, covered) => { rows.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  [${covered}]`) }
  // 1. the parser on a fixture
  const wf = parseWorkflow(FIXTURE, 'fixture.yml')
  const deploy = wf.jobs[0], g1 = deploy.steps[1]
  check('the parser reads the fixture: 2 jobs, 10 + 2 steps, the quoted name with its colon, the block with its comment and blank line, the trailing comment dropped',
    wf.jobs.length === 2 && deploy.steps.length === 10 && wf.jobs[1].steps.length === 2 && g1.name === 'gate one: the chained one' &&
    g1.run === '# a shell comment inside the block\nnode scripts/a.mjs\n\nnode scripts/b.mjs && node scripts/c.mjs\n' && deploy.steps[6].run === 'node scripts/f.mjs' && wf.jobs[1].needs[0] === 'deploy',
    `${wf.jobs.length} jobs, ${deploy.steps.length + wf.jobs[1].steps.length} steps`)
  check('a step start is counted the same way by an independent regex', countStepStartsIndependently(FIXTURE) === deploy.steps.length + wf.jobs[1].steps.length, `${countStepStartsIndependently(FIXTURE)} of ${deploy.steps.length + wf.jobs[1].steps.length}`)
  // 2. the classifier on the fixture
  const cls = classifyWorkflow(wf), got = cls.map(r => [r.job, r.index, r.kind === 'runner-only' ? `runner-only:${r.reason}${r.reason === 'secret' ? ':' + r.detail : ''}` : r.kind])
  const wrong = FIXTURE_EXPECT.filter((e, i) => got[i]?.join('|') !== e.join('|'))
  check('every step of the fixture lands in the class the workflow says: local, action, and each runner-only reason', cls.length === FIXTURE_EXPECT.length && wrong.length === 0, `${cls.length} steps, ${wrong.length} misclassified${wrong.length ? ': ' + JSON.stringify(wrong[0]) + ' got ' + JSON.stringify(got[FIXTURE_EXPECT.indexOf(wrong[0])]) : ''}`)
  check('the deploy step is found once, and its continue-on-error is carried', cls.filter(r => r.reason === 'deploys').length === 1 && cls.find(r => r.reason === 'deploys').advisory === true, '1 of 12')
  // 3. the parser refuses what it does not understand
  const refusal = REFUSED.map(([what, text]) => { try { parseWorkflow(text, 'x.yml'); return `${what}: ACCEPTED` } catch (e) { return e instanceof WorkflowParseError ? null : `${what}: ${e.message}` } }).filter(Boolean)
  check('the parser refuses anchors, folded scalars, unknown step keys, matrix jobs, reusable-workflow jobs and a step with nothing to run, with its own error', refusal.length === 0, `${REFUSED.length} refusals, ${refusal.length} wrong${refusal.length ? ': ' + refusal[0] : ''}`)
  // 4. the real workflows
  const root = repoRoot()
  for (const f of ['deploy.yml', 'guards.yml']) {
    const text = fs.readFileSync(path.join(root, '.github/workflows', f), 'utf8'), real = parseWorkflow(text, f), r = classifyWorkflow(real), sum = summarise(r)
    const n = real.jobs.reduce((a, j) => a + j.steps.length, 0)
    check(`${f}: the parser finds the step count an independent regex finds, and every step is classified`, n === countStepStartsIndependently(text) && sum.local + sum.action + sum.runnerOnly === n && n > 0, `${n} steps by the parser, ${countStepStartsIndependently(text)} by regex, ${sum.local} local + ${sum.action} action + ${sum.runnerOnly} runner-only`)
    if (f === 'deploy.yml') {
      const live = r.filter(x => /check-(queue-partition|sport-canonicaliser)\.mjs --live/.test(x.step.run || ''))
      const mine = r.filter(x => /check-nfl-live-plays\.mjs/.test(x.step.run || ''))
      const deployRows = r.filter(x => x.reason === 'deploys')
      check('deploy.yml: the two live-table gates are runner-only (they read D1 with the secret), the compact-plays gate is local, and there is exactly one deploy step',
        live.length === 2 && live.every(x => x.kind === 'runner-only') && mine.length >= 1 && mine.every(x => x.kind === 'local') && deployRows.length === 1,
        `${live.length} live gates (${live.map(x => x.reason).join(', ')}), ${mine.length} compact-plays step(s), ${deployRows.length} deploy step`)
      const bootstrap = r.filter(x => /Bootstrap KV namespace/.test(x.name || ''))
      check('deploy.yml: the KV bootstrap steps carry CLOUDFLARE secrets and are runner-only', bootstrap.length >= 3 && bootstrap.every(x => x.reason === 'secret' && /CLOUDFLARE_API_TOKEN/.test(x.detail)), `${bootstrap.length} steps`)
    }
  }
  // 5. the executor, on a throwaway repository, with real processes
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-sweep-'))
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmp }); fs.writeFileSync(path.join(tmp, '.gitignore'), '.mutant-*\n')
    execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', 'add', '-A'], { cwd: tmp }); execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', 'x'], { cwd: tmp })
    const mk = (name, run, extra = {}) => ({ job: 'j', index: 0, name, kind: 'local', reason: 'local', detail: '', advisory: !!extra.advisory, step: { name, run, env: {}, with: {}, ...extra.step } })
    const exec = async (rowsIn, opts = {}) => runLocal(rowsIn, { cwd: tmp, timeoutSec: 20, ...opts })
    const st = r => r.results.map(x => x.status).join(',')
    let r = await exec([mk('ok', 'echo hi'), mk('fails', 'exit 3')])
    check('a passing step passes and a failing step fails, each with its own status', st(r) === 'pass,fail' && r.results[1].code === 3, st(r))
    r = await exec([mk('chain', 'true && false'), mk('second line', 'true\nfalse\necho unreachable'), mk('first command of a chain only would pass', 'echo one && exit 7')])
    check('the whole run block runs under bash -e: a failing second half of a chain, or second line of a block, fails the step (the chained-step gap)', st(r) === 'fail,fail,fail' && !/unreachable/.test(r.results[1].tail), st(r))
    r = await exec([mk('adv', 'exit 1', { advisory: true })])
    check('a continue-on-error step that fails is advisory, not a failure', st(r) === 'advisory-fail', st(r))
    r = await exec([mk('slow', 'sleep 37 & sleep 37; echo done')], { timeoutSec: 1 })
    const alive = spawnSync('pgrep', ['-f', 'sleep 37'], { encoding: 'utf8' }).stdout.trim()
    // the children hold the output pipes, so a kill that spares them makes the step take their 37 s to finish: the time is part of the check
    check('a step past its timeout is a timeout (not a failure), its whole process group is killed, and it ends within 8 s of a 1 s limit', st(r) === 'timeout' && alive === '' && r.results[0].ms < 8000, `${st(r)} after ${r.results[0]?.ms} ms; sleep processes left: ${alive || 'none'}`)
    if (alive) spawnSync('pkill', ['-f', 'sleep 37'])
    r = await exec([mk('leaves a stray', 'touch .mutant-stray.mjs'), mk('never reached', 'echo x')])
    check('a step that leaves a file behind, even a gitignored one, stops the sweep and names the file', r.stoppedBecause && /\.mutant-stray\.mjs/.test(r.stoppedBecause) && st(r) === 'pass' && r.results.length === 1, `${r.stoppedBecause ? r.stoppedBecause.slice(0, 80) : 'did not stop'}`)
    fs.unlinkSync(path.join(tmp, '.mutant-stray.mjs'))
    fs.writeFileSync(path.join(tmp, 'dirty.txt'), 'x')
    r = await exec([mk('would run', 'echo x')])
    check('a tree that is not clean is refused up front, before any step runs', r.stoppedBecause && /not clean/.test(r.stoppedBecause) && r.results.length === 0, r.stoppedBecause ? r.stoppedBecause.slice(0, 70) : 'ran')
    fs.unlinkSync(path.join(tmp, 'dirty.txt'))
    r = await exec([mk('a', 'echo a'), mk('b', 'echo b')], { only: /^j#0 b$/ })
    check('--only selects by label and the rest are counted as not selected', st(r) === 'not-selected,pass', st(r))
    const shallowClone = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-sweep-')), dFull = checkoutDepth(tmp)
    try {
      execFileSync('git', ['clone', '-q', '--depth', '1', `file://${tmp}`, path.join(shallowClone, 'c')], { stdio: 'ignore' })
      const dShallow = checkoutDepth(path.join(shallowClone, 'c'))
      check('a shallow clone is told apart from a full one, and the note says so beside a red', dShallow.shallow === true && dShallow.commits === 1 && dFull.shallow === false &&
        /SHALLOW checkout, 1 commits/.test(depthNote(dShallow)) && /full history/.test(depthNote(dFull)) &&
        /\[SHALLOW checkout: 1 commits\]/.test(failureLines([{ status: 'fail', row: mk('x', 'false') }], null, dShallow)[0]) && !/SHALLOW/.test(failureLines([{ status: 'fail', row: mk('x', 'false') }], null, dFull)[0]),
        `shallow ${dShallow.shallow}/${dShallow.commits}, full ${dFull.shallow}/${dFull.commits}`)
    } finally { fs.rmSync(shallowClone, { recursive: true, force: true }) }
    const lw = whereLeft([...Array(30).keys()].map(i => `!! src/.mutant-tree-ab/f${i}.js`).concat(['?? x.txt']))
    check('leftovers are reported by where they are: the count under each place, and the total', /30 entries under src\/\.mutant-tree-ab/.test(lw) && /x\.txt/.test(lw) && /31 entries in all/.test(lw), lw)
    // the worktree: a step that leaves a tree behind leaves it in the worktree, which is removed; the working tree is untouched
    const t3 = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-sweep-')), gi = (...a) => execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', ...a], { cwd: t3 })
    try {
      gi('init', '-q'); fs.writeFileSync(path.join(t3, '.gitignore'), 'node_modules/\n.mutant-*\n'); fs.writeFileSync(path.join(t3, 'kept.txt'), 'committed'); gi('add', '-A'); gi('commit', '-qm', 'x')
      fs.writeFileSync(path.join(t3, 'uncommitted.txt'), 'not in HEAD'); fs.mkdirSync(path.join(t3, 'node_modules')); fs.writeFileSync(path.join(t3, 'node_modules/dep.js'), '1')
      const seen = []
      const probe = mk('reads the tree it runs in', 'ls kept.txt node_modules/dep.js && test ! -e uncommitted.txt && touch .mutant-tree-x && echo "$PWD" > /dev/null')
      const w = await sweepIn(t3, [probe, mk('never reached', 'echo x')], { worktree: true, timeoutSec: 20, note: m => seen.push(m) })
      const firstStatus = w.results[0]?.status, stopMsg = typeof w.stoppedBecause === 'string' ? w.stoppedBecause : ''
      const named = await sweepIn(t3, [mk('its own directory name', `test "$(basename "$PWD")" = ${path.basename(t3)}`)], { worktree: true, timeoutSec: 20 })
      const listed = execFileSync('git', ['worktree', 'list'], { cwd: t3, encoding: 'utf8' }).trim().split('\n').length
      check('--worktree: the step sees HEAD (committed file yes, uncommitted file no, node_modules linked), what it leaves behind stops the sweep, the working tree is untouched, and the worktree is gone',
        firstStatus === 'pass' && /\.mutant-tree-x/.test(stopMsg) && !fs.existsSync(path.join(t3, '.mutant-tree-x')) && listed === 1 && /1 uncommitted change\(s\)/.test(seen[0] || ''),
        `${firstStatus}; stopped on ${(stopMsg || 'nothing').slice(0, 50)}; worktrees listed ${listed}; ${seen[0] ? seen[0].slice(0, 60) : 'no note'}`)
      check('--worktree: the worktree directory carries the working tree\'s own name (a gate refuses a checkout that is not called field-relay-nba)', st(named) === 'pass', `${st(named)}`)
      const w2 = await sweepIn(t3, [mk('clean step', 'true')], { worktree: true, timeoutSec: 20 })
      check('--worktree: a step that leaves nothing passes, and the node_modules link is not mistaken for a dirty tree', st(w2) === 'pass' && w2.stoppedBecause === null, `${st(w2)}; ${w2.stoppedBecause || 'not stopped'}`)
    } finally { fs.rmSync(t3, { recursive: true, force: true }) }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
  // 6. the runner's answer, from a fake API shaped like GitHub's
  {
    const wf2 = parseWorkflow(FIXTURE, 'fixture.yml'), rows2 = classifyWorkflow(wf2), tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-sweep-'))
    try {
      execFileSync('git', ['init', '-q'], { cwd: tmp2 }); execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/o/r.git'], { cwd: tmp2 })
      fs.mkdirSync(path.join(tmp2, 'src')); fs.writeFileSync(path.join(tmp2, 'src/a.js'), '1')
      const c = m => { execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', 'add', '-A'], { cwd: tmp2 }); execFileSync('git', ['-c', 'user.email=a@b', '-c', 'user.name=t', 'commit', '-qm', m], { cwd: tmp2 }) }
      c('one'); const sha1 = git(tmp2, 'rev-parse', 'HEAD').trim(); fs.writeFileSync(path.join(tmp2, 'README.md'), 'docs'); c('docs only'); const head = git(tmp2, 'rev-parse', 'HEAD').trim()
      const jobs = { jobs: [{ name: 'deploy', steps: [{ name: 'gate two reads a secret', conclusion: 'success' }, { name: 'Deploy', conclusion: 'success' }, { name: 'health after the deploy', conclusion: 'failure' }] }, { name: 'verify', steps: [{ name: 'Run actions/checkout@v4', conclusion: 'success' }, { name: 'live gate', conclusion: null, status: 'in_progress' }] }] }
      const api = runs => route => (route.includes('/runs?') ? { workflow_runs: runs } : jobs)
      const a = resolveRunnerStatus(wf2, rows2, tmp2, 'deploy.yml', api([{ id: 7, head_sha: sha1, status: 'completed' }]))
      const s = rows2.filter(x => x.kind === 'runner-only').map(x => runnerStatusOf(x, a))
      check('with no run for HEAD but nothing deployable changed since the latest run, that run applies; each runner-only step gets its own conclusion by name; an unnamed or absent step is "unmatched"',
        /nothing under src\/\*\*, wrangler.toml changed/.test(a.note) && s.join(',') === EXPECT_RUNNER, `${a.note.slice(0, 60)}...; ${s.join(',')}`)
      const runs2 = [{ id: 11, head_sha: 'a'.repeat(40), status: 'completed' }, { id: 7, head_sha: sha1, status: 'completed' }]
      const e = resolveRunnerStatus(wf2, rows2, tmp2, 'deploy.yml', (route) => (route.includes('/runs?') ? { workflow_runs: runs2 } : jobs))
      check('a newer run at a commit that is not behind HEAD is skipped; the newest run that is behind HEAD is the one used', e.runId === 7 && !/\b11\b/.test(e.note), e.note.slice(0, 70))
      const f = resolveRunnerStatus(wf2, rows2, tmp2, 'deploy.yml', (route) => (route.includes('/runs?') ? { workflow_runs: [runs2[0]] } : jobs))
      check('when no run is behind HEAD, none is claimed, and the note says the newest run is not behind it', f.byKey === null && /not behind HEAD/.test(f.note), f.note.slice(0, 120))
      fs.writeFileSync(path.join(tmp2, 'src/a.js'), '2'); c('src changed')
      const b = resolveRunnerStatus(wf2, rows2, tmp2, 'deploy.yml', api([{ id: 7, head_sha: sha1, status: 'completed' }]))
      check('when a deployable file changed since the latest run, no run is claimed to apply', b.byKey === null && /no run for HEAD/.test(b.note) && /src\/a\.js/.test(b.note) && runnerStatusOf(rows2[2], b) === 'unknown', b.note.slice(0, 90))
      const d = resolveRunnerStatus(wf2, rows2, tmp2, 'deploy.yml', api([{ id: 9, head_sha: git(tmp2, 'rev-parse', 'HEAD').trim(), status: 'completed' }]))
      const fl = failureLines([{ status: 'fail', row: rows2[2] }, { status: 'pass', row: rows2[0] }], a)
      check('a local failure is printed beside what the runner said about the same step; a pass is not printed', fl.length === 1 && /gate two reads a secret.*\[runner: success in run 7\]/.test(fl[0]) && /not asked/.test(failureLines([{ status: 'fail', row: rows2[2] }], null)[0]), fl.join(' | ').slice(0, 120))
      check('a run for HEAD itself is used', /the run for HEAD/.test(d.note) && d.runId === 9, d.note)
    } finally { fs.rmSync(tmp2, { recursive: true, force: true }) }
  }
  const failed = rows.filter(r => !r.ok).length
  console.log(`${rows.length - failed} of ${rows.length} checks passed`)
  return failed ? 1 : 0
}

// ───────────────────────────── mutation: this file, broken eighteen ways ─────────────────────────────
const MUTANTS = [
  ['secrets are not noticed', "else if (secrets.length) {", "else if (false) {"],
  ['the first step after the deploy reads as local', "step.index > deployIdx)", "step.index > deployIdx + 1)"],
  ['a job that needs another is not post-deploy', "else if (job.needs.length > 0) {", "else if (job.needs.length > 99) {"],
  ['workflow expressions are not noticed', "else if (otherExpr.length) {", "else if (false) {"],
  ['a conditional step reads as local', "else if (!ALWAYS.has(step.ifCond)) {", "else if (false) {"],
  ['only the first line of a run block runs (the chained-step gap)', "return ['bash', ['-e', '-c', step.run]]", "return ['bash', ['-e', '-c', step.run.split('\\n')[0]]]"],
  ['a failing line does not stop the block', "return ['bash', ['-e', '-c', step.run]]", "return ['bash', ['-c', step.run]]"],
  ['ignored files are not looked for after a step', "'status', '--porcelain', '--ignored', '--untracked-files=all'", "'status', '--porcelain', '--untracked-files=all'"],
  ['a timeout kills the shell and not its children', "process.kill(-child.pid, sig)", "process.kill(child.pid, sig)"],
  ['an unnamed action step is looked up under the wrong name', "`Run ${step.uses}`", "`${step.uses}`"],
  ['the sweep runs in the working tree instead of the worktree', "runCwd = wt.dir", "runCwd = cwd"],
  ['the worktree directory is called something else', "path.join(parent, path.basename(cwd))", "path.join(parent, 'tree')"],
  ['the worktree is left behind', "if (wt) dropWorktree(cwd, wt)", "if (false) dropWorktree(cwd, wt)"],
  ['a run ahead of HEAD is taken as the run for HEAD', "const behind = x => { try { git(cwd, 'merge-base', '--is-ancestor', x.head_sha, head); return true } catch { return false } }", "const behind = x => true"],
  ['a local failure is printed without the answer of the runner', "`${runnerStatusOf(r, status)}${r.advisory ? ', continue-on-error' : ''} in run ${status.runId}`", "'unknown'"],
  ['a shallow checkout is reported as full history', "=== 'true', commits:", "!== 'true', commits:"],
  ['a dirty tree is accepted', "if (dirty0.size && !allowDirty) {", "if (false) {"],
  ['an older run is claimed to apply after a deployable file changed', "if (changed.length) return { note:", "if (false) return { note:"],
]
async function mutate() {
  const full = fs.readFileSync(SELF, 'utf8'), results = []
  // the anchors are looked for ABOVE the table that holds them: the table quotes every anchor, so counting over the whole file would never find one once
  const src = full.slice(0, full.indexOf('const MUTANTS = ['))
  for (const [name, from, to] of MUTANTS) {
    const n = src.split(from).length - 1
    if (n !== 1) { console.log(`ERROR  ${name}: the anchor occurs ${n} times above the table, not once; nothing was mutated`); return 2 }
    if (from === to) { console.log(`ERROR  ${name}: the mutation does not change the text`); return 2 }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-sweep-mut-')), file = path.join(dir, 'gate-sweep.mjs')
    fs.writeFileSync(file, full.replace(from, () => to))
    try {
      if (spawnSync('node', ['--check', file]).status !== 0) { console.log(`ERROR  ${name}: the mutant does not parse`); return 2 }
      const r = spawnSync('node', [file, '--self-test'], { encoding: 'utf8', cwd: process.cwd(), timeout: 240000 })
      const red = (r.stdout.match(/^FAIL /gm) || []).length
      // a catch is a check that turned red (exit 1 with a FAIL line); a self-test that crashed (any other non-zero exit) proved nothing
      const caught = r.status === 1 && red > 0
      results.push({ name, caught })
      console.log(`${caught ? 'CAUGHT    ' : r.status === 0 ? 'NOT CAUGHT' : 'CRASHED   '}  ${name}  (${red} check(s) red, exit ${r.status}${caught || r.status === 0 ? '' : '; a crash is not a catch'})`)
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  }
  const missed = results.filter(r => !r.caught).length
  console.log(`${results.length - missed} of ${results.length} mutants caught`)
  return missed ? 1 : 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF) {
  main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(e instanceof WorkflowParseError ? `HARNESS ERROR: ${e.message}` : e); process.exit(2) })
}
