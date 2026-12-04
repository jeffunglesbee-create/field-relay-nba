#!/usr/bin/env node
/**
 * Rule 90 for scripts/cfbd-source-probe.mjs: each mutation breaks ONE thing in a copy of the script and its own --self-test must go red. CAUGHT = exit 1 with a FAIL line;
 * a crash or any other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name. The probe runs with the REAL
 * key and commits its output, so the redaction and scan mutants are the ones that matter: a key printed in any spelling, or a piece of it, is a credential in the repository.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/cfbd-source-probe.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-cfbd-probe-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const run = (file) => {
  try { execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return 'pass' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
const copy = join(dir, 'clean.mjs'); writeFileSync(copy, src)
if (run(SRC) !== 'pass' || run(copy) !== 'pass') { console.log('FAIL: the self-test is not green on clean source.'); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy\n')

const M = [
  ['redact is the identity', "export const redact = (text, key) => forms(key).reduce((t, f) => t.split(f).join('[KEY]'), String(text))", "export const redact = (text, key) => String(text)"],
  ['redact replaces only the first occurrence', ".reduce((t, f) => t.split(f).join('[KEY]'), String(text))", ".reduce((t, f) => t.replace(f, '[KEY]'), String(text))"],
  ['the JSON-escaped spelling is not a form', "const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])", "const f = new Set([key, encodeURIComponent(key)])"],
  ['the URL-encoded spelling is not a form', "const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])", "const f = new Set([key, JSON.stringify(key).slice(1, -1)])"],
  ['the 8-character prefix is not redacted', "f.add(key.slice(0, 8)); f.add(key.slice(-8))", "f.add(key.slice(-8))"],
  ['the 8-character tail is not redacted', "f.add(key.slice(0, 8)); f.add(key.slice(-8))", "f.add(key.slice(0, 8))"],
  ['a short key gets prefix pieces too', "if (key.length >= 16) {", "if (key.length >= 1) {"],
  ['the pieces go before the whole key', ".sort((a, b) => b.length - a.length)", ".sort((a, b) => a.length - b.length)"],
  ['an absent key has forms (a split on the empty string)', "if (!key) return []", "if (false) return []"],
  ['the secret is not trimmed', "typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined", "typeof raw === 'string' && raw.trim() !== '' ? raw : undefined"],
  ['a blank secret is a key', "typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined", "typeof raw === 'string' ? raw.trim() : undefined"],
  ['redactDeep leaves strings alone', "(typeof v === 'string' ? redact(v, key)", "(typeof v === 'string' ? v"],
  ['redactDeep leaves object keys alone', "[redact(k, key), redactDeep(x, key)]", "[k, redactDeep(x, key)]"],
  ['redactDeep does not descend into arrays', "Array.isArray(v) ? v.map((x) => redactDeep(x, key))", "Array.isArray(v) ? v"],
  ['redactDeep drops numbers', "  : v)\n// The secret as it is SENT", "  : undefined)\n// The secret as it is SENT"],
  ['the scan finds nothing', "export const leakedIn = (text, key) => forms(key).some((f) => String(text).includes(f))", "export const leakedIn = (text, key) => false"],
  ['the scan looks only for the whole key', "forms(key).some((f) => String(text).includes(f))", "[key].some((f) => String(text).includes(f))"],
  ['the artifact skips the deep redaction (and the text redaction cannot see a doubly-escaped spelling)', "const text = redact(JSON.stringify(redactDeep(out, key), null, 2), key)", "const text = JSON.stringify(out, null, 2)"],
  ['the artifact does not report a leak', "return { text, leaked: leakedIn(text, key) }", "return { text, leaked: false }"],
  ['an object key is not described', "return { kind: isObj ? 'object' : 'not-json', keys: isObj ? Object.keys(json) : [] }", "return { kind: isObj ? 'object' : 'not-json', keys: [] }"],
  ['a non-array body is always an object', "kind: isObj ? 'object' : 'not-json'", "kind: 'object'"],
  ['a row that is not an object is read for fields', "if (row === null || typeof row !== 'object' || Array.isArray(row)) continue", "if (row === null) continue"],
  ['nulls are not counted', "if (v === null) f.nulls++", ""],
  ['the minimum is the maximum', "f.min = f.min === null ? v : Math.min(f.min, v)", "f.min = f.min === null ? v : Math.max(f.min, v)"],
  ['the maximum is the minimum', "f.max = f.max === null ? v : Math.max(f.max, v)", "f.max = f.max === null ? v : Math.min(f.max, v)"],
  ['child keys repeat', "if (!f.childKeys.includes(c)) f.childKeys.push(c)", "f.childKeys.push(c)"],
  ['a string value becomes its own type name', "const t = typeOf(v)", "const t = typeof v === 'string' ? v : typeOf(v)"],
  ['distinct teams is the row count', "distinctTeams: new Set(teams).size", "distinctTeams: teams.length"],
  ['four team spellings are sampled', "teams.slice(0, 3)", "teams.slice(0, 4)"],
  ['a team that is not a string is sampled as it is', "(typeof t === 'string' ? t : null)", "t"],
  ['the plan hardcodes the season', "`/ratings/elo?year=${season}`", "`/ratings/elo?year=2026`"],
  ['the plan loses the WEPA read', ", `/wepa/team/season?year=${season}`]", "]"],
  ['the coverage denominator is a literal, not the plan', "of ${plan.length} planned", "of 3 planned"],
  ['the coverage counts every read as answered', "answered 200: ${c.filter((x) => x && x.status === 200).length}", "answered 200: ${c.length}"],
  ['the coverage throws on no calls', "const c = Array.isArray(calls) ? calls : []", "const c = calls"],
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
