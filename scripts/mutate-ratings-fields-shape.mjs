#!/usr/bin/env node
/**
 * Rule 90 for scripts/ratings-fields-shape.mjs: each mutation breaks ONE thing in a copy of the module, and either its own --self-test must go red (exit 1 with a FAIL line) or the IMPORT PROBE must
 * fail. The import probe exists because the module is imported by two verifiers that are themselves run with --self-test: a module-level self-test that is not guarded by "this file is the one run"
 * ends their process first and prints ITS count in place of theirs (found 2026-12-12: cfb-live-verify.mjs reported 91 of 91, the module's count, and its own 141 assertions never ran). A crash or any
 * other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/ratings-fields-shape.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-shape-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const probe = join(dir, 'probe.mjs')
writeFileSync(probe, "import './m.mjs'\nconsole.log('AFTER-IMPORT')\n")
// 'pass' needs the summary line `self-test: N of N passed`: a self-test that never ran exits 0 and prints nothing, and that must not read as green ('silent' counts as a catch below).
const selfTest = (file) => {
  try {
    const out = execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return /^self-test: (\d+) of \1 passed$/m.test(out) ? 'pass' : 'silent'
  } catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
// The probe imports m.mjs (the module under test) with --self-test in its argv, as a verifier's own self-test run does; it must reach the line after the import.
const importProbe = () => {
  try { return /AFTER-IMPORT/.test(execFileSync(process.execPath, [probe, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })) ? 'pass' : 'red' }
  catch (_) { return 'red' }
}
const m = join(dir, 'm.mjs')
writeFileSync(m, src)
if (selfTest(SRC) !== 'pass' || selfTest(m) !== 'pass' || importProbe() !== 'pass') { console.log('FAIL: the self-test or the import probe is not green on clean source.'); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy, and the import probe reaches the line after the import\n')

const M = [
  // the pinned lists
  ['elo loses a key path', "elo: 'conference,elo',", "elo: 'conference',"],
  ['elo gains a key path', "elo: 'conference,elo',", "elo: 'conference,elo,tempo',"],
  ['srs loses division', "srs: 'conference,division,ranking,rating',", "srs: 'conference,ranking,rating',"],
  ['adjusted loses a child of rankings', "rankings.defense,rankings.net,rankings.offense'", "rankings.net,rankings.offense'"],
  ['adjusted loses rankings', "adjusted: 'conference,defensiveRating,netRating,offensiveRating,rankings,rankings.defense", "adjusted: 'conference,defensiveRating,netRating,offensiveRating,rankings.defense"],
  ['sp loses its deepest key', "defense.havoc.db,defense.havoc.frontSeven", "defense.havoc.frontSeven"],
  ['sp renames a key', "offense.pace,", "offense.tempo,"],
  ['fpi loses a resumeRanks child', ",resumeRanks.strengthOfSchedule',", "',"],
  ['core loses throughWeek', ",throughSeasonType,throughWeek',", ",throughSeasonType',"],
  ['wepa loses a rushingAllowed child', ",rushingAllowed.secondLevelYards,", ","],
  ['wepa gains a key', "wepa: 'conference,epa,", "wepa: 'conference,tempo,epa,"],
  // the identity lists
  ['adjusted keeps its season', "adjusted: ['season', 'teamId', 'team'],", "adjusted: ['teamId', 'team'],"],
  ['elo keeps its year', "elo: ['year', 'team', 'teamId'],", "elo: ['team', 'teamId'],"],
  ['wepa keeps its team id', "wepa: ['year', 'team', 'teamId'],", "wepa: ['year', 'team'],"],
  ['sp keeps its team name', "sp: ['year', 'team', 'teamId'],", "sp: ['year', 'teamId'],"],
  // the artifact the lists are measured on
  ['the artifact is another file', "export const ARTIFACT = 'outbox/ratings-fields-probe-20261212T201037Z.json'", "export const ARTIFACT = 'outbox/ratings-fields-probe-20261212T201331Z.json'"],
  // walk
  ['walk does not sort', "return { paths: paths.sort().join(','), off }", "return { paths: paths.join(','), off }"],
  ['walk does not descend', "if (isObj(x)) rec(x, q)\n      else if", "if (false) rec(x, q)\n      else if"],
  ['walk lets an array leaf through', "!(x === null || typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x)))", "!(x === null || typeof x === 'string' || typeof x === 'number' || Array.isArray(x))"],
  ['walk lets a boolean leaf through', "!(x === null || typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x)))", "!(x === null || typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)))"],
  ['walk lets a non-finite number through', "(typeof x === 'number' && Number.isFinite(x))", "typeof x === 'number'"],
  ['walk drops a string leaf', "x === null || typeof x === 'string' || (typeof x", "x === null || (typeof x"],
  ['walk drops a null leaf', "!(x === null || typeof x === 'string'", "!(typeof x === 'string'"],
  ['a row that is an array is walked', "const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)", "const isObj = (v) => v !== null && typeof v === 'object'"],
  // rowVerdict
  ['an unknown file name is let through (by `in`, a prototype name is a file)', "if (!Object.prototype.hasOwnProperty.call(EXPECTED, file)) return", "if (!(file in EXPECTED)) return"],
  ['an unknown file name is let through', "if (!Object.prototype.hasOwnProperty.call(EXPECTED, file)) return { ok: false, why: `unknown file ${String(file)}` }", ""],
  ['a row that is not an object is let through', "if (!isObj(row)) return { ok: false, why: 'not an object' }", ""],
  ['an identity key left on a row is let through', "if (ident.length) return", "if (false) return"],
  ['only the first identity key is looked for', "IDENTITY[file].filter((k) => k in row)", "IDENTITY[file].slice(0, 1).filter((k) => k in row)"],
  ['a leaf of a kind a row does not hold is let through', "if (w.off.length) return", "if (false) return"],
  ['the key paths are not compared', "if (w.paths !== EXPECTED[file]) {", "if (false) {"],
  ['the key paths are compared with the wrong file', "if (w.paths !== EXPECTED[file]) {", "if (w.paths !== EXPECTED.elo) {"],
  ['a verdict is never ok', "return { ok: true, why: '' }\n}", "return { ok: false, why: 'x' }\n}"],
  // sampleRow (the builder the verifiers' good worlds rest on)
  ['sampleRow does not nest', "o[ks[ks.length - 1]] = paths.some((q) => q.startsWith(p + '.')) ? {} : leaf(p)", "o[ks[ks.length - 1]] = leaf(p)"],
  ['sampleRow ignores the leaf function', "o[ks[ks.length - 1]] = paths.some((q) => q.startsWith(p + '.')) ? {} : leaf(p)", "o[ks[ks.length - 1]] = paths.some((q) => q.startsWith(p + '.')) ? {} : 1.5"],
  // the guard on the module's own self-test
  ['the self-test runs on import', " && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {", ") {"],
  ['the self-test never runs', " && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {", " && false) {"],
]
let caught = 0, bad = 0
for (const [label, a, b] of M) {
  const n = src.split(a).length - 1
  if (n !== 1) { bad++; console.log(`NOT APPLIED  ${label}  (anchor found ${n} times)`); continue }
  writeFileSync(m, src.replace(a, () => b))
  const v = selfTest(m)
  const p = importProbe()
  if (v === 'red' || v === 'silent' || p === 'red') { caught++; console.log(`CAUGHT       ${label}${v === 'red' ? '' : v === 'silent' ? '  (the self-test printed no summary)' : '  (by the import probe)'}`) }
  else { bad++; console.log(`${v === 'pass' ? 'NOT CAUGHT ' : 'HARNESS ERR '}  ${label}`) }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${bad} not caught, not applied or errored`)
process.exit(bad === 0 ? 0 : 1)
