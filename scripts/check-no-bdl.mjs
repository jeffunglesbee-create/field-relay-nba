#!/usr/bin/env node
// NO-BDL-A: no process, item or feature in this repository uses BallDontLie (BDL).
//
// THE ORDER. Direct owner order, 2026-12-09, standing, all repositories: "Bdl api key has been invalid for around six months" and "don't use BDL for any
// process, item or feature". The use was removed from the client, the relay and the laboratory the same day (jubilant-bassoon docs/CC-CMD-2026-12-09-lineup-edge-quality-signal.md,
// sections 13 and 14). This check is what makes the removal stay: it fails when a token of the provider is tracked anywhere but in a historical record.
//
// ONE FILE, SELF-CONTAINED. The laboratory owns this file (LAB-FIRST-A); the client and the relay carry byte-identical copies, because a repository's
// own commit hook and CI step must be able to run it without the laboratory. It imports nothing from this repository. The laboratory's mutation harness
// (scripts/mutate-no-bdl.mjs) proves the laboratory's copy; `sha256sum scripts/check-no-bdl.mjs` is how a copy is shown to be the same file.
//
// WHAT IS A HIT. Five classes, tried in this order, the first that matches a line labels it:
//   host   the provider's name: balldontlie, ball-dont-lie, ball dont lie (any case)
//   route  the relay's route: /bdl followed by anything but a letter or digit
//   const  BDL_ followed by anything (BDL_API_KEY, BDL_BASE, BDL_MILESTONE_THRESHOLDS)
//   ident  bdl glued to a letter, digit, underscore or $ (_bdlSeasonAvgByTeam, fetchBDLSeasonAverages, bdlAllowed)
//   word   bdl standing alone (a comment, a JSON key, a banner: "BDL season averages")
// The labels exist so the harness can prove each class is needed: delete one and the plant for it turns another label or nothing.
//
// WHAT IT DOES NOT COUNT.
//   own names      the rule's name NO-BDL-A and the names of this guard and its harness (check-no-bdl, check:no-bdl, mutate-no-bdl) are removed from a line before it is read, so a document may cite the
//                  order by name and a hook, a workflow step or a package.json alias may run the guard. A name is removed whole: a longer name that holds one (precheck-no-bdl, check-no-bdl-old)
//                  is read, and so is any other token on the same line.
//   base64 runs    for const, ident and word only: a run of 40 or more base64 characters that has a lower-case letter, an upper-case letter and a digit and few slashes is
//                  removed first, because a three-letter token turns up in lockfile integrity strings and an embedded blob (measured 2026-12-09: package-lock.json twice in the
//                  client, once in the playground, one workflow line in the relay). host and route are read on the whole line: a /bdl route is never hidden by the run beside it.
//
// WHAT IS NOT SCANNED, and the check prints the reason for each in its own output:
//   docs/ and outbox/   historical records stay as recorded (the owner's order says so)
//   CLAUDE.md           it defines NO-BDL-A and has to name the provider to forbid it
//   HANDOFF.md          the running record of sessions, kept as recorded
//   this file and scripts/mutate-no-bdl.mjs   they spell the tokens they look for
// Only TRACKED files are read (git ls-files): an untracked or ignored file is not part of the repository. Binary files are counted and not read.
//
// OUTPUT NEVER CARRIES A KEY. A hit prints twenty characters either side of the token with every run of letters, digits and hyphens that is ten characters long, or four and
// holds a digit, replaced by <run>: a literal that sits beside a token, or a piece of one that the window cut, is not copied into a log, a commit or a session record. The key
// literal itself is the exposed-secrets registry's job (a sha256, never the text).
//
// GIT'S OWN VARIABLES. git takes its repository from its environment before its directory, and a commit hook hands its children the repository being committed (in a linked
// worktree an absolute GIT_DIR and GIT_INDEX_FILE). With no --root that repository is the one to read, so git is run with the variables it was given. A repository that is
// NAMED (--root DIR, a scratch repository of --self-test) is reached with every GIT_* variable removed: a git command run in another directory under a hook's variables reads
// and writes the hook's repository, not the one in the directory.
//
// EXIT: 0 no hits; 1 at least one hit; 2 VOID: it could not enumerate the repository, found nothing tracked, or its own accounting did not add up. A check that read
// nothing must not pass (Rule 91): the last lines say `checked N of N tracked files` and what was not covered.
//
//   node scripts/check-no-bdl.mjs                    (from the repository root, or --root DIR)
//   node scripts/check-no-bdl.mjs --self-test

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const NAME = 'scripts/check-no-bdl.mjs'
const HARNESS = 'scripts/mutate-no-bdl.mjs'

// Tried in order. `raw` classes read the whole line; the others read it with base64 runs removed.
export const CLASSES = [
  { id: 'host', raw: true, re: /ball[\s._-]*dont[\s._-]*lie/i },
  { id: 'route', raw: true, re: /\/bdl(?![A-Za-z0-9])/i },
  { id: 'const', raw: false, re: /BDL_[A-Za-z0-9_]*/ },
  { id: 'ident', raw: false, re: /[A-Za-z0-9_$]bdl|bdl[A-Za-z0-9_$]/i },
  { id: 'word', raw: false, re: /(?<![A-Za-z0-9_$])bdl(?![A-Za-z0-9_$])/i },
]

export const EXEMPT = [
  { id: 'docs/', test: (p) => p.startsWith('docs/'), reason: 'historical records stay as recorded (the owner order says so)' },
  { id: 'outbox/', test: (p) => p.startsWith('outbox/'), reason: 'historical records stay as recorded (the owner order says so)' },
  { id: 'CLAUDE.md', test: (p) => p === 'CLAUDE.md', reason: 'it defines NO-BDL-A and has to name the provider to forbid it' },
  { id: 'HANDOFF.md', test: (p) => p === 'HANDOFF.md', reason: 'the running record of sessions, kept as recorded' },
  { id: 'the guard and its harness', test: (p) => p === NAME || p === HARNESS, reason: 'they spell the tokens they look for' },
]

// Removed from a line before it is read: the rule's name, and the names of this guard and its harness (the two files and the laboratory's npm alias), so that a hook, a workflow step or a
// package.json alias can run them and a document can cite them. A name is removed whole: one that is part of a longer name is not, and the longer name is read.
const OWN_NAMES = /NO-BDL-A|(?<![A-Za-z0-9_$-])(?:check[-:]no-bdl|mutate-no-bdl)(?![A-Za-z0-9_$-])/g
const B64_RUN = /[A-Za-z0-9+/]{40,}={0,2}/g
const blank = (m) => ' '.repeat(m.length)

/** A run is base64 when it has all three kinds of character and the slashes are rare (a path has one slash in every few characters, base64 one in 64). */
const isBase64 = (run) => /[a-z]/.test(run) && /[A-Z]/.test(run) && /[0-9]/.test(run) && (run.split('/').length - 1) * 16 <= run.length

/** The text of a line as each kind of class reads it. Same length as the line, so an index found here is an index in the line. */
const views = (line) => {
  const noRule = line.replace(OWN_NAMES, blank)
  return { raw: noRule, stripped: noRule.replace(B64_RUN, (m) => (isBase64(m) ? blank(m) : m)) }
}

/** The text beside a token, with every run of letters, digits and hyphens that is long, or short and holds a digit, replaced: a key beside a token, or a piece of one cut by the window, is not copied. */
const around = (s) => s
  .replace(/[A-Za-z0-9-]+/g, (r) => (r.length >= 10 || (r.length >= 4 && /[0-9]/.test(r)) ? '<run>' : r))
  .replace(/\s+/g, ' ')
const snippet = (line, at, len) => `${around(line.slice(Math.max(0, at - 20), at))}${line.slice(at, at + Math.min(len, 32))}${around(line.slice(at + len, at + len + 20))}`.slice(0, 90)

/** The class of the first token in this line, or null. `at` and `len` place the token in the line. */
export function classify(line) {
  const v = views(line)
  for (const c of CLASSES) {
    const m = c.re.exec(c.raw ? v.raw : v.stripped)
    if (m) return { cls: c.id, at: m.index, len: m[0].length }
  }
  return null
}

/** Every hit in a text: { line, cls, snippet }. */
export function scanText(text) {
  const hits = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i]
    if (!/bdl|ball/i.test(l)) continue // a line with neither spelling cannot hold a hit; the cheap test keeps a 2 MB single-line page fast
    const h = classify(l)
    if (h) hits.push({ line: i + 1, cls: h.cls, snippet: snippet(l, h.at, h.len) })
  }
  return hits
}

const exemptOf = (p) => EXEMPT.find((e) => e.test(p)) || null

const looksBinary = (abs) => {
  const fd = fs.openSync(abs, 'r')
  try {
    const buf = Buffer.alloc(8000)
    const n = fs.readSync(fd, buf, 0, 8000, 0)
    return buf.subarray(0, n).includes(0)
  } finally { fs.closeSync(fd) }
}

/** The environment git is run with to reach a repository that is NAMED by its directory: every GIT_* variable is removed (GIT'S OWN VARIABLES, in the header). */
export const namedRepoEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !/^GIT_/.test(k)))

/** Read a repository: what is tracked, what was scanned, what was left out and why, and every hit. `void` is set when no verdict can be given. git is run with `env`: a named repository's by default, the caller's own for a run with no --root. */
export function scanRepo(root, env = namedRepoEnv()) {
  // `git ls-files` run in a subdirectory lists only that subdirectory: the root must BE the top of the repository, or the denominator below would be a part read as the whole.
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: root, encoding: 'utf8', env })
  if (top.error || top.status !== 0) return { void: `${root} is not inside a git repository (git rev-parse: ${top.error ? top.error.message : String(top.stderr || '').trim().slice(0, 100)})` }
  if (fs.realpathSync(top.stdout.trim()) !== fs.realpathSync(root)) return { void: `${root} is not the top of its repository (${top.stdout.trim()} is), so only part of it would be read` }
  const ls = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'buffer', maxBuffer: 1 << 28, env })
  if (ls.error || ls.status !== 0) {
    return { void: `git ls-files failed in ${root} (${ls.error ? ls.error.message : `exit ${ls.status}: ${String(ls.stderr || '').trim().slice(0, 120)}`})` }
  }
  const files = ls.stdout.toString('utf8').split('\0').filter(Boolean)
  if (files.length === 0) return { void: `nothing is tracked in ${root}, so nothing was checked` }
  const out = { tracked: files.length, scanned: 0, exempt: 0, binary: 0, unreadable: 0, exemptBy: {}, unreadableNames: [], hits: [] }
  for (const p of files) {
    const e = exemptOf(p)
    if (e) { out.exempt += 1; out.exemptBy[e.id] = (out.exemptBy[e.id] || 0) + 1; continue }
    const abs = path.join(root, p)
    try {
      if (looksBinary(abs)) { out.binary += 1; continue }
      const text = fs.readFileSync(abs, 'utf8')
      out.scanned += 1
      for (const h of scanText(text)) out.hits.push({ file: p, ...h })
    } catch {
      out.unreadable += 1
      out.unreadableNames.push(p)
    }
  }
  if (out.scanned + out.exempt + out.binary + out.unreadable !== out.tracked) {
    return { void: `accounting: ${out.scanned} scanned + ${out.exempt} exempt + ${out.binary} binary + ${out.unreadable} unreadable is not ${out.tracked} tracked` }
  }
  return out
}

/** The report, as lines, and the exit code it stands for. */
export function report(r) {
  const L = ['NO-BDL-A: no process, item or feature uses BallDontLie (owner order 2026-12-09)']
  for (const e of EXEMPT) L.push(`  not scanned: ${e.id} (${e.reason})`)
  if (r.void) {
    L.push(`VOID  ${r.void}`, 'verdict: VOID: no verdict was reached, and a check that read nothing does not pass')
    return { lines: L, code: 2 }
  }
  const byClass = {}
  for (const h of r.hits) byClass[h.cls] = (byClass[h.cls] || 0) + 1
  for (const h of r.hits.slice(0, 40)) L.push(`FAIL  ${h.file}:${h.line}  [${h.cls}]  ${h.snippet}`)
  if (r.hits.length > 40) L.push(`      ... and ${r.hits.length - 40} more`)
  const ex = Object.entries(r.exemptBy).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'
  L.push(
    `coverage: checked ${r.scanned + r.exempt + r.binary + r.unreadable} of ${r.tracked} tracked files: scanned ${r.scanned}, not scanned by name ${r.exempt} (${ex}), binary and not read ${r.binary}, unreadable ${r.unreadable}`,
    'not covered: files that are not tracked (untracked and ignored); the content of binary files; for const, ident and word, base64 runs of 40 or more characters; the text a build generates; the rule name NO-BDL-A and the names check-no-bdl, check:no-bdl and mutate-no-bdl, which are removed from a line before it is read (any other token on that line still counts)',
  )
  if (r.unreadable) L.push(`unreadable: ${r.unreadableNames.slice(0, 5).join(', ')}${r.unreadable > 5 ? ', ...' : ''}`)
  L.push(r.hits.length === 0
    ? 'verdict: PASS: 0 hits'
    : `verdict: FAIL: ${r.hits.length} hits in ${new Set(r.hits.map((h) => h.file)).size} files (${Object.entries(byClass).map(([k, n]) => `${k} ${n}`).join(', ')})`)
  return { lines: L, code: r.hits.length === 0 ? 0 : 1 }
}

const IS_MAIN = (() => {
  try { return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)) } catch { return false }
})()

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// --self-test: each case is a claim about the guard, named, with the tally line at the end (the harness requires it: a copy that exits 0 without running prints none).
// A fake key is spelled from pieces here; the real one is never written anywhere.
const FAKE_UUID = ['00000000', '1111', '2222', '3333', '444444444444'].join('-')
const B64 = (n, seed) => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let s = ''; for (let i = 0; i < n; i += 1) s += a[(i * 7 + seed * 13 + (i >> 3)) % a.length]; return s }
const BLOB = (() => { const b = B64(88, 3).replace(/\//g, 'x'); return `${b.slice(0, 40)}bdl${b.slice(43)}` })() // 88 characters, mixed, no slash, with a bdl inside
const BLOB_W = (() => { const b = B64(88, 3).replace(/\//g, 'x'); return `${b.slice(0, 40)}+bdl+${b.slice(45)}` })() // the same with a bdl standing alone between two plus signs
const PLAIN = (n, seed) => B64(n, seed).replace(/[+/]/g, 'x') // letters and digits only

const tmpRoots = []
process.on('exit', () => { for (const d of tmpRoots) fs.rmSync(d, { recursive: true, force: true }) })
/** A scratch repository is made with none of the caller's GIT_* variables and no git configuration from outside it (a global ignore file would change what it holds). */
const scratchEnv = () => ({ ...namedRepoEnv(), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' })
const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8', env: scratchEnv() })
/** A scratch repository holding these files (a Buffer or a string each); `untracked` ones are written and not added. */
const fixture = (files, untracked = {}) => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nobdl-')))
  tmpRoots.push(d)
  git(d, 'init', '-q')
  for (const [p, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true }); fs.writeFileSync(path.join(d, p), c) }
  git(d, 'add', '-A')
  for (const [p, c] of Object.entries(untracked)) { fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true }); fs.writeFileSync(path.join(d, p), c) }
  return d
}
const runOn = (root) => { const r = scanRepo(root); const rep = report(r); return { r, text: rep.lines.join('\n'), code: rep.code } }
/** Run `fn` with these variables set in this process, and put back what was there. */
const withEnv = (vars, fn) => {
  const was = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  Object.assign(process.env, vars)
  try { return fn() } finally { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v } }
}
/** A scratch repository's index and configuration, read with no variable of git's at all, so that the reading does not rest on what is under test. */
const stateOf = (d) => `${spawnSync('git', ['ls-files', '-s'], { cwd: d, encoding: 'utf8', env: { PATH: process.env.PATH } }).stdout}\n${fs.readFileSync(path.join(d, '.git', 'config'), 'utf8')}`
/** Run `fn` the way a commit hook in a linked worktree runs its children: GIT_DIR and GIT_INDEX_FILE name ANOTHER repository, here a decoy with one tracked file. `untouched()` says the decoy's index and configuration are what they were. */
const asHookOf = (fn) => {
  const decoy = fixture({ 'decoy.txt': 'kept\n' })
  const was = stateOf(decoy)
  return withEnv({ GIT_DIR: path.join(decoy, '.git'), GIT_INDEX_FILE: path.join(decoy, '.git', 'index') }, () => fn({ decoy, untouched: () => was.includes('decoy.txt') && stateOf(decoy) === was }))
}

const CASES = [
  ['N01', 'the provider host is class host', () => classify("const u = 'https://api.balldontlie.io/v1/players'")?.cls === 'host'],
  ['N02', 'host is read in every spelling: Ball-Dont-Lie, ball dont lie, BALLDONTLIE', () => ['Ball-Dont-Lie', 'ball dont lie', 'BALLDONTLIE'].every((s) => classify(`// ${s}`)?.cls === 'host')],
  ['N03', 'a /bdl route is class route, with a path, bare, quoted and with a query', () => ["'/bdl/nba/v1/players'", '"/bdl"', '/bdl?x=1', 'fetch(RELAY + `/bdl/x`)'].every((s) => classify(s)?.cls === 'route')],
  ['N04', 'BDL_ names are class const', () => ['env.BDL_API_KEY', 'const BDL_BASE = 1', 'BDL_MILESTONE_THRESHOLDS'].every((s) => classify(s)?.cls === 'const')],
  ['N05', 'bdl glued to a name is class ident', () => ['_bdlSeasonAvgByTeam', 'fetchBDLSeasonAverages()', 'bdlAllowed(p)', 'x.bdlCacheTtl'].every((s) => classify(s)?.cls === 'ident')],
  ['N06', 'a standalone BDL is class word', () => ['// BDL season averages', '{"bdl": 1}', 'RELAY OK + bdl + espn'].every((s) => classify(s)?.cls === 'word')],
  ['N07', 'near misses are clean: words and phrases that share letters with the tokens', () => ['bundled handled bold', 'ball, dont lie', 'ball dont tell a lie', 'const dl = 1; // bd l'].every((s) => classify(s) === null)],
  ['N08', 'the rule name NO-BDL-A is not a hit', () => classify('// NO-BDL-A: the feed was removed') === null],
  ['N09', 'NO-BDL-A does not hide another token on the same line', () => classify('// NO-BDL-A and BDL_API_KEY')?.cls === 'const' && classify('NO-BDL-A /bdl/x')?.cls === 'route'],
  ['N10', 'a bdl inside a base64 run is not a hit (a lockfile integrity string)', () => classify(`"integrity": "sha512-${BLOB}==",`) === null && BLOB.includes('bdl')],
  ['N11', 'a base64 run does not hide another token on its line', () => classify(`"integrity": "sha512-${BLOB}==", BDL_X`)?.cls === 'const'],
  ['N12', 'a /bdl route is a hit even inside a long mixed-case run', () => classify(`${B64(60, 5).replace(/\//g, 'x')}/bdl/${B64(60, 9).replace(/\//g, 'x')}`)?.cls === 'route'],
  ['N13', 'only base64 is removed: a long lower-case run and a long path are still read', () => classify(`${'a'.repeat(30)}bdl${'a'.repeat(30)}`)?.cls === 'ident' && classify(`${'AbC1/'.repeat(10)}xbdl${'/aB2'.repeat(3)}`)?.cls === 'ident' && classify('/api/v1/some/very/long/lower/case/path/that/goes/on/and/on/to/bdl/players')?.cls === 'route'],
  ['N14', 'a snippet never carries a key beside the token, whole or cut by the window', () => {
    const a = scanText(`const BDL_API_KEY = '${FAKE_UUID}'; const k = 'x'`)[0]?.snippet || ''
    const b = scanText(`const k = '${FAKE_UUID}'; // BDL`)[0]?.snippet || ''
    const c = scanText(`const a = cfg.BDL_API_KEY || '${FAKE_UUID.replace(/-/g, '')}'`)[0]?.snippet || ''
    const d = scanText("x = 'a1b2c3d4'; // BDL")[0]?.snippet || ''
    const e = scanText("x = 'qwertyuiopasdfghjkl'; // BDL")[0]?.snippet || ''
    return [a, b, c, d, e].every((s) => s.includes('BDL') && s.includes('<run>') && !/00000000|1111|2222|3333|4444|a1b2c3d4|qwertyuiop/.test(s))
  }],
  ['N15', 'scanText numbers the lines from 1', () => { const h = scanText('a\nb\n// BDL\nc'); return h.length === 1 && h[0].line === 3 }],
  ['N16', 'a clean repository passes and says what it checked', () => { const o = runOn(fixture({ 'src/a.js': 'const a = 1\n', 'README.md': 'hello\n' })); return o.code === 0 && /checked 2 of 2 tracked files: scanned 2,/.test(o.text) && /verdict: PASS: 0 hits/.test(o.text) }],
  ['N17', 'a tracked file with a token fails, naming file, line and class', () => { const o = runOn(fixture({ 'src/a.js': 'const a = 1\nconst k = env.BDL_API_KEY\n' })); return o.code === 1 && /FAIL {2}src\/a\.js:2 {2}\[const\]/.test(o.text) && /verdict: FAIL: 1 hits in 1 files \(const 1\)/.test(o.text) }],
  ['N18', 'a token under docs/ or outbox/ is not scanned', () => { const o = runOn(fixture({ 'src/a.js': 'x\n', 'docs/n.md': 'BDL_API_KEY\n', 'outbox/n.txt': 'balldontlie\n' })); return o.code === 0 && o.r.exempt === 2 && o.r.exemptBy['docs/'] === 1 && o.r.exemptBy['outbox/'] === 1 }],
  ['N19', 'CLAUDE.md and HANDOFF.md are not scanned, README.md and CONTRACTS.md are', () => { const o = runOn(fixture({ 'CLAUDE.md': 'BDL\n', 'HANDOFF.md': 'BDL\n', 'README.md': 'BDL\n', 'CONTRACTS.md': 'the /bdl route\n' })); return o.code === 1 && o.r.exempt === 2 && o.r.hits.map((h) => h.file).sort().join() === 'CONTRACTS.md,README.md' }],
  ['N20', 'the guard and its harness are not scanned; the same text under another name is', () => { const o = runOn(fixture({ [NAME]: 'BDL_API_KEY\n', [HARNESS]: 'balldontlie\n', 'scripts/other.mjs': 'BDL_API_KEY\n' })); return o.code === 1 && o.r.exempt === 2 && o.r.hits.length === 1 && o.r.hits[0].file === 'scripts/other.mjs' }],
  ['N21', 'an untracked file is not read, and the coverage line says so', () => { const o = runOn(fixture({ 'src/a.js': 'x\n' }, { 'src/new.js': 'BDL_API_KEY\n' })); return o.code === 0 && o.r.tracked === 1 && /not covered: files that are not tracked/.test(o.text) }],
  ['N22', 'a binary file is counted and not read', () => { const o = runOn(fixture({ 'a.png': Buffer.concat([Buffer.from('BDL_API_KEY'), Buffer.from([0, 1, 2])]), 'b.js': 'x\n' })); return o.code === 0 && o.r.binary === 1 && o.r.scanned === 1 }],
  ['N23', 'a directory that is not a repository is VOID, exit 2', () => { const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nobdl-'))); tmpRoots.push(d); const o = runOn(d); return o.code === 2 && /verdict: VOID/.test(o.text) && /is not inside a git repository/.test(o.text) }],
  ['N24', 'a repository with nothing tracked is VOID, not a pass', () => { const o = runOn(fixture({})); return o.code === 2 && /nothing is tracked/.test(o.text) }],
  ['N25', 'the coverage adds up: scanned + not scanned + binary + unreadable = tracked', () => { const o = runOn(fixture({ 'a.js': 'x\n', 'docs/b.md': 'y\n', 'c.png': Buffer.from([0, 0]), 'd.js': 'z\n' })); return o.code === 0 && o.r.scanned + o.r.exempt + o.r.binary + o.r.unreadable === o.r.tracked && o.r.tracked === 4 }],
  ['N26', 'a file that cannot be read is counted as unreadable and named, not skipped silently', () => { const d = fixture({ 'a.js': 'x\n', 'b.js': 'y\n' }); fs.rmSync(path.join(d, 'b.js')); const o = runOn(d); return o.code === 0 && o.r.unreadable === 1 && /unreadable: b\.js/.test(o.text) }],
  ['N27', 'a hit in a file with CRLF line ends and one 300 KB line is found, and found fast', () => { const big = `${'x'.repeat(300000)} BDL_API_KEY ${'y'.repeat(100)}`; const t0 = Date.now(); const h = scanText(`a\r\n${big}\r\nb\r\n`); return h.length === 1 && h[0].line === 2 && Date.now() - t0 < 2000 }],
  ['N28', 'a text with ball and bd in it but no token has no hits (the pre-filter passes the line, the classes refuse it)', () => scanText('const ball = 1\nconst b = "bundle"\n// the ball bounced, bd l\n').length === 0],
  ['N29', 'the report prints every not-scanned entry with its reason', () => { const o = runOn(fixture({ 'a.js': 'x\n' })); return EXEMPT.every((e) => o.text.includes(`not scanned: ${e.id} (${e.reason})`)) }],
  ['N30', 'more than 40 hits print 40 and a count of the rest', () => { const o = runOn(fixture({ 'a.js': Array.from({ length: 45 }, () => 'BDL_X').join('\n') })); return o.code === 1 && (o.text.match(/^FAIL {2}/gm) || []).length === 40 && /\.\.\. and 5 more/.test(o.text) }],
  ['N31', 'a subdirectory of a repository is VOID: git would list only that part', () => { const d = fixture({ 'sub/a.js': 'BDL_API_KEY\n', 'b.js': 'x\n' }); const o = runOn(path.join(d, 'sub')); return o.code === 2 && /not the top of its repository/.test(o.text) }],
  ['N32', 'the provider host is a hit inside a long mixed run: host is read on the whole line', () => classify(`${PLAIN(50, 5)}balldontlie${PLAIN(50, 9)}`)?.cls === 'host'],
  ['N33', 'docs/ and outbox/ are prefixes of the path: src/docs/, xdocs/, src/outbox/ and moutbox/ are scanned', () => { const o = runOn(fixture({ 'src/docs/a.js': 'BDL_API_KEY\n', 'xdocs/b.js': 'BDL_API_KEY\n', 'src/outbox/c.js': 'BDL_API_KEY\n', 'moutbox/d.js': 'BDL_API_KEY\n' })); return o.code === 1 && o.r.exempt === 0 && o.r.hits.length === 4 }],
  ['N34', 'the provider host is found in a file of a repository, labelled host', () => { const o = runOn(fixture({ 'src/h.js': "const u = 'https://api.balldontlie.io/v1'\n" })); return o.code === 1 && /FAIL {2}src\/h\.js:1 {2}\[host\]/.test(o.text) }],
  ['N35', 'the coverage line counts what was not scanned by name, with the name', () => { const o = runOn(fixture({ 'a.js': 'x\n', 'docs/x.md': 'y\n' })); return o.code === 0 && /checked 2 of 2 tracked files: scanned 1, not scanned by name 1 \(docs\/ 1\), binary and not read 0, unreadable 0/.test(o.text) }],
  ['N36', 'a bdl standing alone inside a base64 run is not a hit', () => BLOB_W.includes('+bdl+') && classify(`"integrity": "sha512-${BLOB_W}=="`) === null],
  ['N37', 'a 30-character identifier with a digit is not mistaken for base64: the removal starts at 40', () => classify('const x = getBDLSeasonAveragesForPlayers2(ids)')?.cls === 'ident'],
  ['N38', 'run as a command: --root DIR exits 1 on a token and prints it, exits 0 on a clean repository', () => {
    const me = fileURLToPath(import.meta.url)
    const bad = spawnSync(process.execPath, [me, '--root', fixture({ 'src/a.js': 'const k = env.BDL_API_KEY\n' })], { encoding: 'utf8' })
    const ok = spawnSync(process.execPath, [me, '--root', fixture({ 'src/a.js': 'const k = 1\n' })], { encoding: 'utf8' })
    return bad.status === 1 && /FAIL {2}src\/a\.js:1 {2}\[const\]/.test(bad.stdout) && ok.status === 0 && /verdict: PASS: 0 hits/.test(ok.stdout)
  }],
  ['N39', 'the names of the guard and its harness are not hits: a path, an npm alias, a hook line, a workflow step', () => ['node scripts/check-no-bdl.mjs --self-test', 'scripts/mutate-no-bdl.mjs', '"check:no-bdl": "node scripts/check-no-bdl.mjs"', 'run: npm run check:no-bdl'].every((s) => classify(s) === null)],
  ['N40', 'a name does not hide another token on its line', () => classify('node scripts/check-no-bdl.mjs BDL_X')?.cls === 'const' && classify('npm run check:no-bdl /bdl/x')?.cls === 'route' && classify('scripts/mutate-no-bdl.mjs bdlAllowed')?.cls === 'ident'],
  ['N41', 'a name is removed whole: a longer name that holds one is a hit', () => ['scripts/precheck-no-bdl.mjs', 'scripts/check-no-bdl-old.mjs', 'x_check:no-bdl', 'scripts/recheck-no-bdl.mjs', 'scripts/mutate-no-bdl2.mjs'].every((s) => classify(s) !== null)],
  ['N42', 'the report says what it removes from a line: the rule name and the names of the guard and its harness', () => { const o = runOn(fixture({ 'a.js': 'x\n' })); return o.code === 0 && o.text.includes('the rule name NO-BDL-A and the names check-no-bdl, check:no-bdl and mutate-no-bdl, which are removed from a line before it is read') }],
  ['N43', 'a scratch repository of this self-test is its own: run the way a commit hook in a linked worktree runs it, with GIT_DIR and GIT_INDEX_FILE naming another repository, its file is tracked and read there and the other repository is left as it was', () => asHookOf(({ untouched }) => { const o = runOn(fixture({ 'a.js': 'x\n' })); return o.code === 0 && o.r.tracked === 1 && o.r.scanned === 1 && untouched() })],
  ['N44', 'run as a command from a repository whose GIT_DIR and GIT_INDEX_FILE are in the environment, --root DIR reads DIR and leaves that repository as it was', () => {
    const root = fixture({ 'a.js': 'x\n', 'b.js': 'y\n' })
    return asHookOf(({ decoy, untouched }) => {
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--root', root], { cwd: decoy, encoding: 'utf8' })
      return r.status === 0 && /checked 2 of 2 tracked files: scanned 2,/.test(r.stdout) && untouched()
    })
  }],
  ['N45', 'with no --root the repository is the one the command runs in and git keeps the variables it was given: the index a commit hook names is the one read', () => {
    const root = fixture({ 'a.js': 'x\n', 'b.js': 'y\n' })
    const pending = path.join(root, '.git', 'pending-index') // what `git commit -a` hands its hook after a.js was deleted: an index without it
    fs.rmSync(path.join(root, 'a.js'))
    spawnSync('git', ['add', 'b.js'], { cwd: root, encoding: 'utf8', env: { ...scratchEnv(), GIT_INDEX_FILE: pending } })
    const me = fileURLToPath(import.meta.url)
    const hook = spawnSync(process.execPath, [me], { cwd: root, encoding: 'utf8', env: { ...namedRepoEnv(), GIT_INDEX_FILE: pending } })
    const plain = spawnSync(process.execPath, [me], { cwd: root, encoding: 'utf8', env: namedRepoEnv() })
    return hook.status === 0 && / of 1 tracked files: /.test(hook.stdout) && / of 2 tracked files: /.test(plain.stdout)
  }],
  ['N46', 'a scratch repository takes no git configuration from outside it: under a home directory whose configuration ignores every file, its file is still tracked', () => {
    const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nobdl-'))); tmpRoots.push(home)
    fs.writeFileSync(path.join(home, 'ignore-all'), '*\n')
    fs.writeFileSync(path.join(home, '.gitconfig'), `[core]\n\texcludesFile = ${path.join(home, 'ignore-all')}\n`)
    return withEnv({ HOME: home, XDG_CONFIG_HOME: path.join(home, 'none') }, () => { const o = runOn(fixture({ 'a.js': 'x\n' })); return o.code === 0 && o.r.tracked === 1 })
  }],
]

if (IS_MAIN && process.argv.includes('--self-test')) {
  let failed = 0
  for (const [id, what, fn] of CASES) {
    let ok = false
    try { ok = fn() === true } catch (e) { ok = false; console.log(`      threw: ${e && e.message}`) }
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} ${what}`)
    if (!ok) failed += 1
  }
  console.log(`self-test: ${CASES.length - failed}/${CASES.length}`)
  process.exit(failed ? 1 : 0)
}

if (IS_MAIN) {
  const i = process.argv.indexOf('--root')
  const root = i >= 0 && process.argv[i + 1] ? path.resolve(process.argv[i + 1]) : process.cwd()
  // With no --root the repository is the caller's own, and in a commit hook the variables git was given say which index is being committed: git is run with them. A named root is reached by its directory alone.
  const rep = report(scanRepo(root, i >= 0 && process.argv[i + 1] ? namedRepoEnv() : process.env))
  console.log(rep.lines.join('\n'))
  process.exit(rep.code)
}
