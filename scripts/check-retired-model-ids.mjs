#!/usr/bin/env node
/**
 * No file under src/ or workers/ names a model id that an upstream has retired.
 *
 * WHY. A retired id fails at the first call and, on the paths that checked only `.ok`, fails silently: the Courier's Layer 2 answered `Proxy 404 ... model: claude-sonnet-4-20250514 was not
 * found. It was retired on 2026-06-15` for four of four reviews (jubilant run 47713752784, job 146293227310), and the movers brief in src/index.js sent the same id to api.anthropic.com with
 * `if (briefRes.ok)` and no else, so it has failed without a log line since the retirement. Nothing in the repo noticed for six months. This is the guard that would have caught both.
 *
 * WHAT IT KNOWS, AND WHAT IT DOES NOT. RETIRED holds only ids that something MEASURED as retired (the evidence is on each row). It does not know which ids will retire next, and it cannot
 * tell a retired id in code from one in a comment that explains the retirement: a comment may say "a retired id" but not name it, which is the cost of not parsing JavaScript. Add a row when
 * a probe (scripts/courier-layer2-model-probe.mjs is the instrument) reports model-not-found for an id this repo uses.
 *
 *   node scripts/check-retired-model-ids.mjs              scans ./src and ./workers; exit 1 and the sites on any hit
 *   node scripts/check-retired-model-ids.mjs --self-test  the scan over fixture trees, including one that restores the retired string
 */
import { readdirSync, readFileSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'

export const RETIRED = [
  { id: 'claude-sonnet-4-20250514', retired: '2026-06-15', evidence: 'proxy 404 "was not found. It was retired on 2026-06-15", jubilant run 47713752784 job 146293227310' },
]
export const SCANNED = ['src', 'workers']

const walk = (dir, out = []) => {
  let names
  try { names = readdirSync(dir) } catch (_) { return out }
  for (const n of names) {
    if (n === 'node_modules' || n === '.git') continue
    const p = join(dir, n)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

/** Every `file:line  id` where a scanned file names a retired id. `root` is the directory holding src/ and workers/. Pure over the files it reads. */
export const scan = (root) => {
  const hits = []
  for (const d of SCANNED) {
    for (const f of walk(join(root, d))) {
      let text
      try { text = readFileSync(f, 'latin1') } catch (_) { continue }
      text.split('\n').forEach((line, i) => {
        for (const r of RETIRED) if (line.includes(r.id)) hits.push(`${relative(root, f)}:${i + 1}  ${r.id} (retired ${r.retired})`)
      })
    }
  }
  return hits
}

const selfTest = () => {
  const bad = []
  const dir = mkdtempSync(join(tmpdir(), 'retired-ids-'))
  const tree = (name, files) => {
    const root = join(dir, name)
    for (const [rel, body] of Object.entries(files)) { mkdirSync(join(root, rel, '..'), { recursive: true }); writeFileSync(join(root, rel), body) }
    return root
  }
  const eq = (n, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${n}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  // A literal, NOT RETIRED[0].id: derived from the list, a mistyped id in the list would make every fixture agree with it (the mutant 'a different id is looked for' survived exactly that).
  const id = 'claude-sonnet-4-20250514'
  eq('a tree with a current id and the word retired in prose is clean', scan(tree('clean', { 'src/a.js': "model: 'claude-haiku-4-5-20251001' // an id Anthropic retired", 'workers/w/index.js': 'x' })), [])
  eq('the retired id in src/ is named with its file and line', scan(tree('src-hit', { 'src/a.js': `x\nmodel: '${id}'\n` })), [`src/a.js:2  ${id} (retired 2026-06-15)`])
  eq('the retired id in workers/ is named', scan(tree('w-hit', { 'workers/field-deploy/src/index.js': `model: '${id}'` })), [`workers/field-deploy/src/index.js:1  ${id} (retired 2026-06-15)`])
  eq('the retired id outside src/ and workers/ is not this check\'s business', scan(tree('out', { 'docs/a.md': id, 'src/a.js': 'x' })), [])
  eq('two sites are two hits', scan(tree('two', { 'src/a.js': id, 'src/b.js': id })).length, 2)
  eq('a missing src/ is an empty scan, not a crash', scan(join(dir, 'does-not-exist')), [])
  // THE RESTORE CASE the CC-CMD asks for: the real tree is clean, and the same tree with the string put back is red.
  const real = scan('.')
  eq('the repository itself is clean', real, [])
  const restored = tree('restored', { 'src/index.js': readFileSync('src/index.js', 'latin1').replace("model: 'claude-haiku-4-5-20251001'", `model: '${id}'`) })
  eq('a copy of src/index.js with the retired string restored goes red (non-vacuous: the replacement applied)', scan(restored).length >= 1, true)
  // THE EXIT CODE, because the gate reads nothing else: the same script, run as a command inside each tree.
  const cli = (root) => spawnSync(process.execPath, [process.argv[1]], { cwd: root, encoding: 'utf8' })
  const red = cli(restored), green = cli(tree('cli-clean', { 'src/a.js': 'x' }))
  eq('the command exits 1 on the tree with the string restored', red.status, 1)
  eq('...and names the site on stdout', /src\/index\.js:\d+/.test(red.stdout), true)
  eq('the command exits 0 on a clean tree', green.status, 0)
  rmSync(dir, { recursive: true, force: true })
  if (bad.length) { for (const b of bad) console.error('FAIL ' + b); process.exit(1) }
  console.log('check-retired-model-ids self-test: ok (the scan names the retired id in src/ and workers/ and stays quiet elsewhere)')
}

if (process.argv.includes('--self-test')) selfTest()
else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const hits = scan('.')
  console.log(`scanned ${SCANNED.join(' and ')} for ${RETIRED.length} retired id(s): ${hits.length} hit(s)`)
  for (const h of hits) console.log('  ' + h)
  process.exit(hits.length ? 1 : 0)
}
