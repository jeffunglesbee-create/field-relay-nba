#!/usr/bin/env node
// Proves scripts/hook-cc-cmd-status.sh blocks what it claims to, by RUNNING it the way Claude Code does (the tool call as JSON on stdin,
// CLAUDE_PROJECT_DIR set) in a throwaway git repository, and then proves the test can fail: each mutant below breaks the hook or the
// checker, and the scenario that depends on the broken part must change its answer (Rule 90: a check that has only ever passed has proven
// nothing; a mutation harness must assert its own anchor is unique and applied).
//
// WHY IT EXISTS: owner, 2026-12-07, "this really should be automated". Repo guards caught a CC-CMD status line outside the vocabulary
// only after commit 07569339 had landed on main, and the document was edited twice more on a red main. The hook runs the same check
// before the commit.
//
// Usage: node scripts/test-hook-cc-cmd-status.mjs
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CHECKER = readFileSync(join(ROOT, 'scripts/cc-cmd-status-check.mjs'), 'utf8')
const HOOK = readFileSync(join(ROOT, 'scripts/hook-cc-cmd-status.sh'), 'utf8')

const BAD = '**Status:** Task 1 DECIDED 2026-12-07: option (e) stands. Open: the route\'s retirement\n'
const GOOD = '**Status:** **DONE 2026-12-07** (owner: "DONE").\n'

/** A fresh repo holding one committed, well-formed CC-CMD, the checker and the hook (each optionally replaced by a mutant). */
function repo ({ checker = CHECKER, hook = HOOK, withChecker = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'hook-cc-cmd-'))
  const g = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't')
  mkdirSync(join(dir, 'scripts')); mkdirSync(join(dir, 'docs'))
  if (withChecker) writeFileSync(join(dir, 'scripts/cc-cmd-status-check.mjs'), checker)
  writeFileSync(join(dir, 'scripts/hook-cc-cmd-status.sh'), hook)
  writeFileSync(join(dir, 'docs/CC-CMD-ok.md'), '# ok\n\n' + GOOD)
  g('add', '-A'); g('commit', '-q', '-m', 'base')
  return { dir, g, write: (f, t) => writeFileSync(join(dir, f), t) }
}

/** Run the hook as Claude Code would for the Bash command `command`. */
const run = (r, command) => spawnSync('bash', [join(r.dir, 'scripts/hook-cc-cmd-status.sh')], {
  input: JSON.stringify({ tool_input: { command } }), encoding: 'utf8',
  env: { ...process.env, CLAUDE_PROJECT_DIR: r.dir }
})

const mutate = (text, from, to) => {
  const n = text.split(from).length - 1
  if (n !== 1) throw new Error(`mutation anchor is not unique (${n} matches): ${from}`)
  const out = text.replace(from, to)
  if (out === text) throw new Error(`mutation was not applied: ${from}`)
  return out
}

let failed = 0
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) { failed++; if (detail) console.log(`      → ${detail}`) } }
const cleanup = []
const mk = o => { const r = repo(o); cleanup.push(r.dir); return r }

// Scenario A, shared by the mutants: a bad status staged, a plain commit.
const badStaged = o => { const r = mk(o); r.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); r.g('add', 'docs/CC-CMD-ok.md'); return run(r, 'git commit -m x') }

// ── scenarios
let r = mk(); r.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); r.g('add', 'docs/CC-CMD-ok.md')
let o = run(r, 'git commit -m x')
check('A  a bad status staged is BLOCKED (exit 2) and the output names the document', o.status === 2 && /CC-CMD-ok\.md/.test(o.stderr), `exit ${o.status}: ${o.stderr.slice(0, 200)}`)
check('A  ...and the output states its coverage (Rule 91): "checked 1 CC-CMD(s)"', /checked 1 CC-CMD\(s\)/.test(o.stderr), o.stderr.slice(0, 200))

r = mk(); r.write('docs/CC-CMD-ok.md', '# ok\n\n**Status:** **DONE 2026-12-08** again\n'); r.g('add', 'docs/CC-CMD-ok.md')
o = run(r, 'git commit -m x')
check('B  a good status staged passes (exit 0)', o.status === 0, `exit ${o.status}: ${o.stderr.slice(0, 200)}`)

r = mk(); r.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); r.write('notes.txt', 'n'); r.g('add', 'notes.txt')
o = run(r, 'git commit -m x')
check('C  a bad status that is NOT staged does not block a commit that will not record it (exit 0, "checked 0")', o.status === 0 && /checked 0 CC-CMD\(s\)/.test(o.stderr), `exit ${o.status}: ${o.stderr.slice(0, 200)}`)

r = mk(); r.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD)
o = run(r, 'git commit -am x')
check('D  `git commit -am` reads the working tree: an unstaged bad status is BLOCKED (exit 2)', o.status === 2, `exit ${o.status}: ${o.stderr.slice(0, 200)}`)
o = run(r, 'git commit --all -m x')
check('D  ...and so is `git commit --all`', o.status === 2, `exit ${o.status}`)

r = mk(); r.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); r.g('add', 'docs/CC-CMD-ok.md')
o = run(r, 'git commit --no-verify -m x')
check('E  `--no-verify` passes through (the documented override, exit 0)', o.status === 0, `exit ${o.status}`)

r = mk({ withChecker: false }); r.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); r.g('add', 'docs/CC-CMD-ok.md')
o = run(r, 'git commit -m x')
check('F  a guard that cannot run BLOCKS (exit 2), it does not fail open', o.status === 2 && /missing/.test(o.stderr), `exit ${o.status}: ${o.stderr.slice(0, 200)}`)

r = mk(); r.write('docs/CC-CMD-new.md', '# a new one, no status\n'); r.g('add', 'docs/CC-CMD-new.md')
o = run(r, 'git commit -m x')
check('G  a NEW CC-CMD with no status is BLOCKED (exit 2)', o.status === 2, `exit ${o.status}: ${o.stderr.slice(0, 200)}`)

r = mk(); r.write('docs/CC-CMD-ok.md', '# ok\n\n**Status:** FILED\n\n## CLOSED 2026-12-07\n'); r.g('add', 'docs/CC-CMD-ok.md')
o = run(r, 'git commit -m x')
check('H  FILED above a ## CLOSED section is BLOCKED (exit 2)', o.status === 2, `exit ${o.status}`)

r = mk(); r.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); r.g('add', 'docs/CC-CMD-ok.md')
o = run(r, 'git status --short')
check('I  a Bash call that is not a commit is NOT checked, even with a bad status staged (exit 0, no output): the hook has no `if` filter, so the script must decide', o.status === 0 && o.stderr === '', `exit ${o.status}: ${o.stderr.slice(0, 200)}`)
o = run(r, 'echo see git commit docs')
check('I  ...a harmless command that mentions `git commit` after a space is ALSO matched (documented false positive: exit 2 while a bad status is staged)', o.status === 2, `exit ${o.status}`)
o = run(r, 'echo "git commit"')
check('I  ...and a quoted mention is not matched (the character before git is a quote): exit 0', o.status === 0, `exit ${o.status}`)
o = run(r, 'cd /x && git commit -m y')
check('I  `cd x && git commit` IS checked (exit 2)', o.status === 2, `exit ${o.status}`)

r = mk(); r.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); r.g('add', 'docs/CC-CMD-ok.md')
o = spawnSync('bash', [join(r.dir, 'scripts/hook-cc-cmd-status.sh')], { input: '{}', encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: r.dir } })
check('J  a tool call the hook cannot read (no command) is CHECKED, not waved through: bad status staged, exit 2', o.status === 2, `exit ${o.status}: ${o.stderr.slice(0, 200)}`)

// ── mutants: each must change the answer of the scenario that depends on the broken part
const mutants = [
  ['M1 checker: the vocabulary test is switched off', { checker: mutate(CHECKER, 'else if (!s.word) out.push(', 'else if (false) out.push(') }, badStaged],
  ['M2 hook: a failing checker no longer blocks', { hook: mutate(HOOK, 'node scripts/cc-cmd-status-check.mjs "$MODE" >&2 || exit 2', 'node scripts/cc-cmd-status-check.mjs "$MODE" >&2 || true') }, badStaged],
  ['M3 hook: `-a` is not recognised, so the index is read', { hook: mutate(HOOK, 'then MODE=--worktree; fi', 'then MODE=--staged; fi') }, o2 => {
    const x = mk(o2); x.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); return run(x, 'git commit -am x') }],
  ['M4 hook: the override is ignored, so --no-verify is blocked', { hook: mutate(HOOK, '*--no-verify*) exit 0 ;;', '*--no-verify-x*) exit 0 ;;') }, o2 => {
    const x = mk(o2); x.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); x.g('add', 'docs/CC-CMD-ok.md'); const res = run(x, 'git commit --no-verify -m x'); return { status: res.status === 0 ? 2 : 0 } }],
  ['M6 hook: the command filter is removed, so every Bash call is checked', { hook: mutate(HOOK, "|| exit 0; fi\n", "|| true; fi\n") }, o2 => {
    const x = mk(o2); x.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); x.g('add', 'docs/CC-CMD-ok.md'); const res = run(x, 'git status --short'); return { status: res.status === 0 ? 2 : 0 } }],
  ['M7 hook: an unreadable tool call is waved through (fail open)', { hook: mutate(HOOK, 'if [ -n "$CMD" ]; then printf', 'if true; then printf') }, o2 => {
    const x = mk(o2); x.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); x.g('add', 'docs/CC-CMD-ok.md'); return spawnSync('bash', [join(x.dir, 'scripts/hook-cc-cmd-status.sh')], { input: '{}', encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: x.dir } }) }],
  ['M5 hook: a missing checker fails open', { hook: mutate(HOOK, 'is missing; blocking." >&2; exit 2; fi', 'is missing; blocking." >&2; exit 0; fi'), withChecker: false }, o2 => {
    const x = mk(o2); x.write('docs/CC-CMD-ok.md', '# ok\n\n' + BAD); x.g('add', 'docs/CC-CMD-ok.md'); return run(x, 'git commit -m x') }]
]
for (const [name, opts, scenario] of mutants) {
  const res = scenario(opts)
  check(`${name}: the scenario that depends on it stops answering 2 (mutant CAUGHT)`, res.status !== 2, `still exit ${res.status}`)
}

for (const d of cleanup) rmSync(d, { recursive: true, force: true })
console.log(`\n${failed ? `FAILED: ${failed} check(s)` : 'all passed'}: 10 scenarios (15 checks) on the hook as Claude Code runs it, ${mutants.length} mutants`)
process.exit(failed ? 1 : 0)
