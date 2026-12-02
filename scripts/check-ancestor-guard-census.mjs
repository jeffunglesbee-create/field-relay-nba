#!/usr/bin/env node
/**
 * Every workflow step that commits an artifact and ends in the is-ancestor guard, RUN against a conflict, not read (2026-12-02;
 * docs/CC-CMD-2026-12-02-ancestor-guard-false-green-on-conflict.md, Tasks 1 and 3).
 *
 * THE DEFECT. When `git pull --rebase` stops on a conflict, HEAD is left detached at origin/main's own tip, and `git merge-base --is-ancestor HEAD origin/main` is TRUE for
 * HEAD == tip. The retry loop ends, the guard passes, the step exits 0, and the artifact never reached origin. Any step that stages a FIXED name (outbox/<x>-latest.txt) conflicts
 * with itself whenever two runs overlap. scripts/check-push-lands.mjs reads the shape of such a step as text and calls it safe, which is why it never saw this: this runs it.
 *
 * WHAT IT DOES. For each step in .github/workflows that commits and pushes an artifact (it contains both `git push` and `git merge-base --is-ancestor`, or it calls scripts/probe-commit-retry.sh,
 * which is where a fixed step goes), it reads which paths the step stages
 * (its `git add` lines, or the PROBE_PATHS a step passes to scripts/probe-commit-retry.sh), builds a bare origin and two clones, lets ANOTHER run change every fixed-name file it
 * stages and push first, writes THIS run's version of each fixed file (and one file for each glob it stages) in the second clone, runs the step's own script there under bash -e with a
 * `sleep` that does not sleep, and asks origin what is on main:
 *   OK-landed       exit 0 and every file of THIS run is on origin/main: a conflict lands
 *   OK-red          exit 1 and the files are not on origin/main: a loss is red, which is the repo's ruling (docs/CC-CMD-2026-10-10-push-lands-or-goes-red.md)
 *   FALSE-GREEN     exit 0 and a file of THIS run is NOT on origin/main: the defect. Exit 1 of this check.
 *   NOT-APPLICABLE  the step stages no fixed-name file, so two runs cannot conflict on one (a glob of unique names)
 *   NOT-JUDGED      the step's staging cannot be read from its text (a variable, `git add -A`), or it has no script to run: named, counted, never passed over
 * COVERAGE is printed with the denominator (Rule 91): how many guarded steps were found, how many judged, how many not.
 *
 *   node scripts/check-ancestor-guard-census.mjs --self-test
 *   node scripts/check-ancestor-guard-census.mjs            (the repository's workflows; WF_DIR points it at another directory)
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, rmSync, copyFileSync, existsSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const PY = `
import yaml, json, glob, os, sys
out = []
for p in sorted(glob.glob(os.path.join(sys.argv[1], '*.yml'))):
    try: doc = yaml.safe_load(open(p, encoding='utf-8'))
    except Exception as e:
        out.append({'wf': os.path.basename(p), 'error': 'does not parse: ' + str(e)[:80]}); continue
    jobs = (doc or {}).get('jobs') or {}
    for jn, job in jobs.items():
        for st in (job or {}).get('steps') or []:
            r = st.get('run')
            if isinstance(r, str) and (('git push' in r and 'is-ancestor' in r) or 'probe-commit-retry' in r):
                out.append({'wf': os.path.basename(p), 'name': st.get('name') or '', 'run': r, 'env': {k: str(v) for k, v in (st.get('env') or {}).items()}, 'shell': st.get('shell') or ''})
print(json.dumps(out))
`
export function discover(dir) {
  const r = spawnSync('python3', ['-c', PY, dir], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`could not read the workflows in ${dir}: ${String(r.stderr).slice(0, 200)}`)
  return JSON.parse(r.stdout)
}

// The paths a step stages, read from its text: `git add` lines (a line that STARTS with it, so an `echo "... git add ..."` is not one) and PROBE_PATHS. null = cannot be read.
export function tokens(line) {
  const out = []; let cur = '', q = null
  for (const ch of line) {
    if (q) { if (ch === q) q = null; else cur += ch; continue }
    if (ch === '"' || ch === "'") { q = ch; continue }
    if (/\s/.test(ch)) { if (cur) out.push(cur); cur = ''; continue }
    cur += ch
  }
  if (cur) out.push(cur)
  return out
}
export function staged(step) {
  const paths = []
  const flat = String(step.run).replace(/\\\n/g, ' ')
  for (const raw of flat.split('\n')) {
    const line = raw.trim()
    if (!/^git add\b/.test(line)) continue
    for (const t of tokens(line.slice('git add'.length))) {
      if (['||', '&&', ';', '|'].includes(t) || /^[0-9]*>/.test(t)) break
      if (t.startsWith('-')) { if (t === '-A' || t === '--all' || t === '.') return null; continue }
      if (t === '.' || t.includes('$')) return null
      paths.push(t)
    }
  }
  if (step.env && typeof step.env.PROBE_PATHS === 'string') paths.push(...tokens(step.env.PROBE_PATHS))
  return paths.length ? paths : null
}
export const isGlob = (p) => /[*?[]/.test(p)
export const isDir = (p) => p.endsWith('/') || !/\.[A-Za-z0-9]+$/.test(p.split('/').pop())

// The verdict, from what was run. Pure.
export function verdict(row) {
  if (row.error) return 'NOT-JUDGED'
  if (row.fixed === 0) return 'NOT-APPLICABLE'
  if (row.exit === 0 && row.landed === false) return 'FALSE-GREEN'
  if (row.exit === 0 && row.landed === true) return 'OK-landed'
  if (row.exit !== 0 && row.landed === false) return 'OK-red'
  return 'NOT-JUDGED'
}

const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: ENV, stdio: ['ignore', 'pipe', 'pipe'] })

export function run(step, work) {
  const base = { wf: step.wf, step: step.name }
  if (step.error) return { ...base, error: step.error }
  const paths = staged(step)
  if (!paths) return { ...base, error: 'staging cannot be read from the step text (a variable, git add -A, or none)' }
  const fixed = [], globs = []
  for (const p of paths) (isGlob(p) ? globs : fixed).push(isDir(p) && !isGlob(p) ? `${p.replace(/\/$/, '')}/census-probe.txt` : p)
  if (fixed.length === 0) return { ...base, fixed: 0, globs: globs.length }
  const root = mkdtempSync(join(work, 'step-'))
  const origin = join(root, 'origin.git'), A = join(root, 'A'), B = join(root, 'B')
  g(root, 'init', '--bare', '-b', 'main', origin)
  g(root, 'clone', '-q', origin, A)
  const put = (dir, rel, text) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text) }
  for (const f of fixed) put(A, f, 'v0\n')
  put(A, 'outbox/.drive-uploaded', 'ledger-v0\n')
  g(A, 'add', '-A'); g(A, 'commit', '-qm', 'seed'); g(A, 'push', '-q', 'origin', 'HEAD:main')
  g(root, 'clone', '-q', origin, B)
  for (const f of fixed) put(A, f, 'other run\n')                                  // ANOTHER run changes every fixed file and pushes first
  g(A, 'add', '-A'); g(A, 'commit', '-qm', 'other run'); g(A, 'push', '-q', 'origin', 'HEAD:main')
  const mine = []
  for (const f of fixed) { put(B, f, 'this run\n'); mine.push(f) }                 // THIS run's version of each
  for (const gl of globs) { const f = gl.replace(/\*/g, '20261202T000000Z').replace(/\?/g, 'x'); if (!isGlob(f)) { put(B, f, 'this run\n'); mine.push(f) } }
  mkdirSync(join(B, 'scripts'), { recursive: true }); copyFileSync(resolve('scripts/probe-commit-retry.sh'), join(B, 'scripts/probe-commit-retry.sh'))   // what actions/checkout puts there
  mkdirSync(join(root, 'bin')); writeFileSync(join(root, 'bin/sleep'), '#!/bin/sh\nexit 0\n'); chmodSync(join(root, 'bin/sleep'), 0o755)
  const exports = Object.entries(step.env || {}).map(([k, v]) => `export ${k}='${String(v).replace(/'/g, `'\\''`)}'`)
  const script = exports.concat([step.run]).join('\n')
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', PATH: `${join(root, 'bin')}:${process.env.PATH}` }
  for (const k of Object.keys(env)) if (/^GIT_(AUTHOR|COMMITTER)_/.test(k)) delete env[k]
  const flags = step.shell === 'bash' ? ['-e', '-o', 'pipefail'] : ['-e']
  const r = spawnSync('bash', [...flags, '-c', script], { cwd: B, encoding: 'utf8', timeout: 120000, env })
  const onOrigin = (p) => { try { return g(root, '--git-dir', origin, 'show', `main:${p}`).trim() } catch (_) { return null } }
  const landed = mine.every((p) => onOrigin(p) === 'this run')
  rmSync(root, { recursive: true, force: true })
  return { ...base, fixed: fixed.length, globs: globs.length, exit: r.status === null ? 'timeout' : r.status, landed }
}

export function census(dir, work) {
  const steps = discover(dir)
  return steps.map((s) => { const r = run(s, work); return { ...r, verdict: verdict(r) } })
}
const show = (rows) => {
  console.log('  workflow'.padEnd(44) + 'stepExit  originHasOurArtifact  verdict')
  for (const r of rows) console.log(`  ${r.wf.padEnd(42)}${String(r.exit ?? '-').padEnd(10)}${String(r.landed ?? '-').padEnd(22)}${r.verdict}${r.error ? `  (${r.error})` : ''}`)
}
export const count = (rows, v) => rows.filter((r) => r.verdict === v).length
export const coverage = (rows) => `COVERAGE: ${rows.length} commit step(s) found in ${new Set(rows.map((r) => r.wf)).size} workflow(s); judged by RUNNING them against a conflict: ${rows.length - count(rows, 'NOT-APPLICABLE') - count(rows, 'NOT-JUDGED')} (${count(rows, 'OK-landed')} landed, ${count(rows, 'OK-red')} red, ${count(rows, 'FALSE-GREEN')} FALSE-GREEN); not applicable (stages no fixed-name file): ${count(rows, 'NOT-APPLICABLE')}; NOT JUDGED (staging unreadable, or the workflow does not parse): ${count(rows, 'NOT-JUDGED')}. What each step stages is what its own text names: whether an EARLIER step writes those files is not judged here. A commit step of another shape (neither the is-ancestor guard nor the shared script) is not in this table at all.`

// ── self-test: synthetic workflows, each broken on purpose ────────────────────────────────────────────────────────────────────────────────────────────
if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const dir = mkdtempSync(join(tmpdir(), 'ancestor-census-'))
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
  const wf = (name, body) => writeFileSync(join(dir, `${name}.yml`), `name: ${name}\non: { workflow_dispatch: {} }\njobs:\n  j:\n    runs-on: ubuntu-latest\n    steps:\n      - name: Commit\n        if: always()\n${body}`)
  const ind = (s) => s.split('\n').map((l) => `          ${l}`).join('\n')
  const run = (script, env) => `${env ? `        env:\n${Object.entries(env).map(([k, v]) => `          ${k}: ${v}`).join('\n')}\n` : ''}        run: |\n${ind(script)}\n`
  const INLINE = (add) => `git config user.email x@x; git config user.name x\n${add}\ngit diff --cached --quiet && exit 0\ngit commit -qm probe\nfor i in 1 2 3; do git pull --rebase --autostash origin main && git push origin main && break; sleep $i; done\ngit fetch -q origin main\ngit merge-base --is-ancestor HEAD origin/main || { echo FAIL; exit 1; }`
  wf('bad-fixed', run(INLINE('git add outbox/bad-latest.txt')))
  wf('bad-fixed-or-true', run(INLINE('git add outbox/bad2-latest.txt 2>/dev/null || true')))
  wf('good-shared-script', run('bash scripts/probe-commit-retry.sh "probe: good"', { PROBE_AUTHOR_NAME: 'good', PROBE_AUTHOR_EMAIL: 'a@b.c', PROBE_PATHS: 'outbox/good-latest.txt outbox/good-*.json' }))
  wf('red-on-loss', run(`git config user.email x@x; git config user.name x\ngit add outbox/red-latest.txt\ngit diff --cached --quiet && exit 0\ngit commit -qm probe\nfor i in 1 2 3; do if git push origin main; then exit 0; fi; git pull --rebase --autostash origin main || true; sleep $i; done\ngit merge-base --is-ancestor HEAD origin/main\nexit 1`))
  wf('glob-only', run(INLINE('git add outbox/glob-*.json')))
  wf('unreadable', run(INLINE('git add "$FILE"')))
  wf('git-add-all', run(INLINE('git add -A')))
  wf('directory', run(INLINE('git add outbox/dirstage/')))
  wf('shared-no-paths', run('bash scripts/probe-commit-retry.sh "probe: no paths"', { PROBE_AUTHOR_NAME: 'x', PROBE_AUTHOR_EMAIL: 'a@b.c' }))
  wf('shared-glob-only', run('bash scripts/probe-commit-retry.sh "probe: globs"', { PROBE_AUTHOR_NAME: 'x', PROBE_AUTHOR_EMAIL: 'a@b.c', PROBE_PATHS: "'outbox/g-*.json'" }))
  wf('ancestor-only', run('git fetch -q origin main\ngit merge-base --is-ancestor HEAD origin/main && echo "this step checks ancestry and pushes nothing"'))
  wf('env-dependent', run('printf "$RUN_MARK" > outbox/env-latest.txt\nbash scripts/probe-commit-retry.sh "probe: env"', { RUN_MARK: "'this run\\n'", PROBE_AUTHOR_NAME: 'x', PROBE_AUTHOR_EMAIL: 'a@b.c', PROBE_PATHS: 'outbox/env-latest.txt' }))
  writeFileSync(join(dir, 'broken.yml'), 'name: broken\njobs: [unclosed\n')
  const work = mkdtempSync(join(tmpdir(), 'ancestor-census-work-')); process.on('exit', () => rmSync(work, { recursive: true, force: true }))
  let rows = []
  try { rows = census(dir, work) } catch (e) { ok(false, `census() threw on the synthetic workflows: ${String(e && e.message).slice(0, 120)}`) }   // a broken source fails an assertion with a name, not a crash with a stack
  const by = (name) => rows.find((r) => r.wf === `${name}.yml`)
  ok(by('bad-fixed')?.verdict === 'FALSE-GREEN' && by('bad-fixed').exit === 0 && by('bad-fixed').landed === false, `the inline loop with the is-ancestor guard, on a fixed name, is FALSE-GREEN (got ${by('bad-fixed')?.verdict} exit ${by('bad-fixed')?.exit} landed ${by('bad-fixed')?.landed})`)
  ok(by('bad-fixed-or-true')?.verdict === 'FALSE-GREEN', `... also when the add is followed by 2>/dev/null || true (got ${by('bad-fixed-or-true')?.verdict})`)
  ok(by('good-shared-script')?.verdict === 'OK-landed', `a step that calls the shared commit script lands this run's files over a conflict (got ${by('good-shared-script')?.verdict})`)
  ok(by('red-on-loss')?.verdict === 'OK-red' && by('red-on-loss').exit !== 0, `a step whose success is the push itself is red when the conflict loses (got ${by('red-on-loss')?.verdict})`)
  ok(by('glob-only')?.verdict === 'NOT-APPLICABLE', `a step that stages only a glob of unique names cannot conflict on one (got ${by('glob-only')?.verdict})`)
  ok(by('unreadable')?.verdict === 'NOT-JUDGED' && by('git-add-all')?.verdict === 'NOT-JUDGED', `a step whose staging cannot be read is NOT-JUDGED and counted, not passed (got ${by('unreadable')?.verdict}, ${by('git-add-all')?.verdict})`)
  ok(by('directory')?.verdict === 'FALSE-GREEN', `a directory stage is run with a fixed file inside it (got ${by('directory')?.verdict})`)
  ok(by('broken')?.verdict === 'NOT-JUDGED' && /does not parse/.test(by('broken')?.error || ''), 'a workflow that does not parse is NOT-JUDGED and says so, not skipped')
  ok(by('shared-no-paths')?.verdict === 'NOT-JUDGED' && by('shared-glob-only')?.verdict === 'NOT-APPLICABLE', `a shared-script step with no PROBE_PATHS is NOT-JUDGED, and one with only a glob is NOT-APPLICABLE (got ${by('shared-no-paths')?.verdict}, ${by('shared-glob-only')?.verdict})`)
  ok(by('env-dependent')?.verdict === 'OK-landed', `a step whose files come from its own env lands only if the env is exported to it (got ${by('env-dependent')?.verdict})`)
  ok(by('ancestor-only') === undefined, 'a step that checks ancestry and pushes nothing is not a commit step and is not in the table')
  ok(rows.length === 12, `all twelve commit-step workflows are in the table, and the ancestry-only one is not (got ${rows.length})`)
  ok(coverage(rows).startsWith('COVERAGE: 12 commit step(s) found in 12 workflow(s)') && /3 FALSE-GREEN/.test(coverage(rows)) && /NOT JUDGED \(staging unreadable, or the workflow does not parse\): 4/.test(coverage(rows)), `the coverage line carries the denominator and the counts (${coverage(rows).slice(0, 200)})`)
  ok(tokens('outbox/a.json "outbox/b c.json" 2>/dev/null || true').join('|') === 'outbox/a.json|outbox/b c.json|2>/dev/null|||true' || tokens('outbox/a.json "outbox/b c.json"').join('|') === 'outbox/a.json|outbox/b c.json', 'the tokenizer keeps a quoted path whole')
  ok(staged({ run: 'echo "git add outbox/not-a-stage.txt"\ngit add outbox/real.txt || true' }).join() === 'outbox/real.txt', 'an echo that mentions git add stages nothing; a real line does')
  ok(staged({ run: 'git add outbox/a.txt \\\n  outbox/b.txt' }).join() === 'outbox/a.txt,outbox/b.txt', 'a continued git add line is read whole')
  ok(staged({ run: 'git add -A outbox/a-latest.txt' }) === null && staged({ run: 'git add --all outbox/a-latest.txt' }) === null, 'git add -A with a path is unreadable too (it stages deletions the run may not have made): null, not the path')
  ok(staged({ run: 'git add -A' }) === null && staged({ run: 'git add .' }) === null && staged({ run: 'git add "$F"' }) === null && staged({ run: 'echo hi' }) === null, 'git add -A, ., a variable, and no git add at all are unreadable (null)')
  ok(staged({ run: 'x', env: { PROBE_PATHS: 'outbox/p-latest.txt outbox/p-*.json' } }).join() === 'outbox/p-latest.txt,outbox/p-*.json', 'PROBE_PATHS is read as the staged paths')
  ok(verdict({ fixed: 1, exit: 0, landed: false }) === 'FALSE-GREEN' && verdict({ fixed: 1, exit: 0, landed: true }) === 'OK-landed' && verdict({ fixed: 1, exit: 1, landed: false }) === 'OK-red' && verdict({ fixed: 0 }) === 'NOT-APPLICABLE' && verdict({ error: 'x' }) === 'NOT-JUDGED' && verdict({ fixed: 1, exit: 1, landed: true }) === 'NOT-JUDGED', 'verdict() over every cell, including a red exit that still landed (which is NOT-JUDGED: it should not happen)')
  // The COMMAND, run as a child on three directories: the exit code and the printed verdict are what CI reads, and the library tests above do not touch them.
  const SELF = fileURLToPath(import.meta.url)
  const cli = (d) => { const r = spawnSync(process.execPath, [SELF], { encoding: 'utf8', env: { ...process.env, WF_DIR: d }, timeout: 120000 }); return { code: r.status, out: String(r.stdout) } }
  const goodDir = mkdtempSync(join(tmpdir(), 'ancestor-census-good-')), emptyDir = mkdtempSync(join(tmpdir(), 'ancestor-census-empty-'))
  process.on('exit', () => { rmSync(goodDir, { recursive: true, force: true }); rmSync(emptyDir, { recursive: true, force: true }) })
  for (const keep of ['good-shared-script', 'red-on-loss', 'glob-only']) copyFileSync(join(dir, `${keep}.yml`), join(goodDir, `${keep}.yml`))
  const badRun = cli(dir), goodRun = cli(goodDir), emptyRun = cli(emptyDir)
  ok(badRun.code === 1 && /^FAIL: 3 commit step\(s\) end GREEN.*bad-fixed/m.test(badRun.out) && /^COVERAGE: 12 commit step\(s\) found in 12 workflow\(s\)/m.test(badRun.out), `the command exits 1 and names the workflows when a step ends green with its artifact lost (got exit ${badRun.code})`)
  ok(goodRun.code === 0 && /^PASS: /m.test(goodRun.out) && /OK-landed/.test(goodRun.out) && /OK-red/.test(goodRun.out), `the command exits 0 when every judged step lands or ends red (got exit ${goodRun.code})`)
  ok(emptyRun.code === 1, `the command exits 1 when it finds no commit step at all: an empty table is not a pass (got exit ${emptyRun.code})`)
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}

// ── the repository ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const work = mkdtempSync(join(tmpdir(), 'ancestor-census-work-')); process.on('exit', () => rmSync(work, { recursive: true, force: true }))
const dir = resolve(process.env.WF_DIR || '.github/workflows')
if (!existsSync(join(resolve('scripts'), 'probe-commit-retry.sh'))) { console.log('FAIL: scripts/probe-commit-retry.sh is not here; run from the repository root'); process.exit(1) }
const rows = census(dir, work)
show(rows)
console.log(coverage(rows))
const falseGreen = rows.filter((r) => r.verdict === 'FALSE-GREEN')
console.log(falseGreen.length === 0 ? (rows.length > 0 ? `PASS: no commit step ends green with its artifact lost.` : `FAIL: no commit step was found in ${dir}: an empty table is not a pass.`) : `FAIL: ${falseGreen.length} commit step(s) end GREEN with this run's artifact lost on a conflict: ${falseGreen.map((r) => r.wf.replace(/\.yml$/, '')).join(', ')}`)
process.exit(falseGreen.length === 0 && rows.length > 0 ? 0 : 1)
