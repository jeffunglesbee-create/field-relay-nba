#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-ancestor-guard-census.mjs: each mutation breaks ONE thing in a copy of the script and its own --self-test must go red. CAUGHT = exit 1 with a FAIL line;
 * a crash or any other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name.
 *
 * The self-test runs the real discovery, the real scenario (a bare origin, two clones, a real conflict) and the real command on synthetic workflows, so these reach the verdict, the
 * discovery, the reading of what a step stages, the conflict itself, the landed test, and the exit code.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/check-ancestor-guard-census.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-ancestor-census-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
// The mutated copy must sit where the script's relative paths resolve (scripts/probe-commit-retry.sh), so it is run from the repository root with the copy's path as the argument.
const run = (file) => {
  try { execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 240000 }); return 'pass' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
const copy = join(dir, 'clean.mjs'); writeFileSync(copy, src)
if (run(SRC) !== 'pass' || run(copy) !== 'pass') { console.log('FAIL: the self-test is not green on clean source.'); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy\n')

const M = [
  // the verdict
  ['a step that ends green with its artifact lost is judged OK', "if (row.exit === 0 && row.landed === false) return 'FALSE-GREEN'", "if (row.exit === 0 && row.landed === false) return 'OK-landed'"],
  ['a step that landed is judged FALSE-GREEN', "if (row.exit === 0 && row.landed === true) return 'OK-landed'", "if (row.exit === 0 && row.landed === true) return 'FALSE-GREEN'"],
  ['a step that lost and went red is judged FALSE-GREEN', "if (row.exit !== 0 && row.landed === false) return 'OK-red'", "if (row.exit !== 0 && row.landed === false) return 'FALSE-GREEN'"],
  ['a step with no fixed-name file is judged by running it anyway', "if (row.fixed === 0) return 'NOT-APPLICABLE'", "if (row.fixed === 99) return 'NOT-APPLICABLE'"],
  ['a workflow that does not parse is not judged-and-named', "if (row.error) return 'NOT-JUDGED'", "if (row.error) return 'NOT-APPLICABLE'"],
  // discovery
  ['the shared-script steps are not discovered', "or 'probe-commit-retry' in r", "or 'probe-commit-retry-x' in r"],
  ['the is-ancestor steps are not discovered', "('git push' in r and 'is-ancestor' in r)", "('git push' in r and 'is-ancestor-x' in r)"],
  ['a step needs no git push to be discovered, so a mention in a comment would count', "('git push' in r and 'is-ancestor' in r)", "('is-ancestor' in r)"],
  // what a step stages
  ['an echo that mentions git add counts as a stage', "if (!/^git add\\b/.test(line)) continue", "if (!/git add\\b/.test(line)) continue"],
  ['git add -A is read as a path list', "if (t.startsWith('-')) { if (t === '-A' || t === '--all' || t === '.') return null; continue }", "if (t.startsWith('-')) { continue }"],
  ['a variable path is read as a path', "if (t === '.' || t.includes('$')) return null", "if (t === '.') return null"],
  ['PROBE_PATHS is ignored', "if (step.env && typeof step.env.PROBE_PATHS === 'string') paths.push(...tokens(step.env.PROBE_PATHS))", "if (false) paths.push(...tokens(step.env.PROBE_PATHS))"],
  ['a continued git add line is read as its first line only', "const flat = String(step.run).replace(/\\\\\\n/g, ' ')", "const flat = String(step.run)"],
  ['a quoted path is split at its spaces', "if (ch === '\"' || ch === \"'\") { q = ch; continue }", "if (false) { q = ch; continue }"],
  ['a glob is not a glob', "export const isGlob = (p) => /[*?[]/.test(p)", "export const isGlob = (p) => false"],
  ['a directory stage is run as a file path', "export const isDir = (p) => p.endsWith('/') || !/\\.[A-Za-z0-9]+$/.test(p.split('/').pop())", "export const isDir = (p) => false"],
  // the scenario
  ['no one else changes the file first, so there is no conflict', "for (const f of fixed) put(A, f, 'other run\\n')", "for (const f of fixed) put(A, f, 'v0\\n')"],
  ['this run writes nothing of its own', "for (const f of fixed) { put(B, f, 'this run\\n'); mine.push(f) }", "for (const f of fixed) { put(B, f, 'v0\\n'); mine.push(f) }"],
  ['the artifact is judged landed without asking origin', "const landed = mine.every((p) => onOrigin(p) === 'this run')", "const landed = true"],
  ['the artifact is judged landed when ANY of its files is on origin', "const landed = mine.every((p) => onOrigin(p) === 'this run')", "const landed = mine.some((p) => onOrigin(p) !== null)"],
  ['the shared script is not put where the step expects it', "copyFileSync(resolve('scripts/probe-commit-retry.sh'), join(B, 'scripts/probe-commit-retry.sh'))", "void 0"],
  ['the step env is not exported', "const exports = Object.entries(step.env || {}).map(", "const exports = Object.entries({}).map("],
  // the command
  ['the command always exits 0', "process.exit(falseGreen.length === 0 && rows.length > 0 ? 0 : 1)", "process.exit(0)"],
  ['an empty table is a pass', "falseGreen.length === 0 && rows.length > 0 ? 0 : 1", "falseGreen.length === 0 ? 0 : 1"],
  ['the failure line does not name the workflows', "${falseGreen.map((r) => r.wf.replace(/\\.yml$/, '')).join(', ')}", "none"],
  ['the coverage line loses its denominator', "`COVERAGE: ${rows.length} commit step(s) found in", "`COVERAGE: commit step(s) found in"],
]
let caught = 0, bad = 0
for (const [label, a, b] of M) {
  const n = src.split(a).length - 1
  if (n !== 1) { bad++; console.log(`NOT APPLIED  ${label}  (anchor found ${n} times)`); continue }
  const f = join(dir, 'm.mjs'); writeFileSync(f, src.replace(a, () => b))
  const v = run(f)
  if (v === 'red') { caught++; console.log(`CAUGHT       ${label}`) } else { bad++; console.log(`${v === 'pass' ? 'NOT CAUGHT ' : 'HARNESS ERR '}  ${label}`) }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${bad} not caught, not applied or errored`)
process.exit(bad === 0 ? 0 : 1)
