#!/usr/bin/env node
/**
 * Rule 90 for scripts/ratings-fields-probe.mjs and scripts/check-ratings-fields-sinks.mjs: each mutation breaks ONE thing in a copy of the probe, and either its own --self-test (phase 1) or the sinks
 * check run against the copy (phase 2) must go red. CAUGHT = exit 1 with a FAIL line; a crash or any other exit is a harness error, not a catch; an anchor that is missing or not unique applies
 * nothing and fails the harness by name. The probe runs with the REAL key and commits its output, so the redaction and sink mutants are the ones that matter: a key printed in any spelling, or a
 * piece of it, is a credential in the repository.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/ratings-fields-probe.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-ratings-probe-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const selfTest = (file) => {
  try { execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return 'pass' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
const sinks = (file) => {
  try { execFileSync(process.execPath, ['scripts/check-ratings-fields-sinks.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PROBE_SCRIPT: file } }); return 'pass' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stdout)) ? 'red' : 'error' }
}
const copy = join(dir, 'clean.mjs'); writeFileSync(copy, src)
if (selfTest(SRC) !== 'pass' || selfTest(copy) !== 'pass') { console.log('FAIL: the self-test is not green on clean source.'); process.exit(1) }
if (sinks(SRC) !== 'pass' || sinks(copy) !== 'pass') { console.log('FAIL: the sinks check is not green on clean source and on an unmutated copy.'); process.exit(1) }
console.log('baseline: the self-test and the sinks check pass on the source and on an unmutated copy\n')

// the sinks, named once; a mutation may hold a GROUP of [anchor, replacement] pairs (as scripts/mutate-cfb-sinks.mjs does)
const LINE = ["const line = (s = '') => console.log(redact(s, KEY))", "const line = (s = '') => console.log(s)"]
const HEAD = ["headers[k] = redact(v, KEY)", "headers[k] = v"]
const JSON_ = ["json = redactDeep(JSON.parse(text), KEY)", "json = JSON.parse(text)"]
const ERRT = ["errorText: r.ok ? null : redact(text, KEY).slice(0, 300)", "errorText: r.ok ? null : text.slice(0, 300)"]
const ERR = ["error: redact(e.message, KEY)", "error: e.message"]
const ART = ["const text = redact(JSON.stringify(redactDeep(out, key), null, 2), key)", "const text = JSON.stringify(out, null, 2)"]
const LEAK = ["return { text, leaked: leakedIn(text, key) }", "return { text, leaked: false }"]
// [label, anchor, replacement, which check must go red]  (or [label, [[anchor, replacement], ...], null, which])
const M = [
  ['redact is the identity', "export const redact = (text, key) => forms(key).reduce((t, f) => t.split(f).join('[KEY]'), String(text))", "export const redact = (text, key) => String(text)", 'self'],
  ['redact replaces only the first occurrence', ".reduce((t, f) => t.split(f).join('[KEY]'), String(text))", ".reduce((t, f) => t.replace(f, '[KEY]'), String(text))", 'self'],
  ['the JSON-escaped spelling is not a form', "const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])", "const f = new Set([key, encodeURIComponent(key)])", 'self'],
  ['the URL-encoded spelling is not a form', "const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])", "const f = new Set([key, JSON.stringify(key).slice(1, -1)])", 'self'],
  ['the 8-character prefix is not redacted', "f.add(key.slice(0, 8)); f.add(key.slice(-8))", "f.add(key.slice(-8))", 'self'],
  ['the 8-character tail is not redacted', "f.add(key.slice(0, 8)); f.add(key.slice(-8))", "f.add(key.slice(0, 8))", 'self'],
  ['a short key gets prefix pieces too', "if (key.length >= 16) {", "if (key.length >= 1) {", 'self'],
  ['the pieces go before the whole key', ".sort((a, b) => b.length - a.length)", ".sort((a, b) => a.length - b.length)", 'self'],
  ['an absent key has forms (a split on the empty string)', "if (!key) return []", "if (false) return []", 'self'],
  ['the secret is not trimmed', "typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined", "typeof raw === 'string' && raw.trim() !== '' ? raw : undefined", 'self'],
  ['a blank secret is a key', "typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined", "typeof raw === 'string' ? raw.trim() : undefined", 'self'],
  ['redactDeep leaves strings alone', "(typeof v === 'string' ? redact(v, key)", "(typeof v === 'string' ? v", 'self'],
  ['redactDeep leaves object keys alone', "[redact(k, key), redactDeep(x, key)]", "[k, redactDeep(x, key)]", 'self'],
  ['redactDeep does not descend into arrays', "Array.isArray(v) ? v.map((x) => redactDeep(x, key))", "Array.isArray(v) ? v", 'self'],
  ['redactDeep drops numbers', "  : v)\nexport const readKey", "  : undefined)\nexport const readKey", 'self'],
  ['the scan finds nothing', "export const leakedIn = (text, key) => forms(key).some((f) => String(text).includes(f))", "export const leakedIn = (text, key) => false", 'self'],
  ['the scan looks only for the whole key', "forms(key).some((f) => String(text).includes(f))", "[key].some((f) => String(text).includes(f))", 'self'],
  ['the artifact skips the deep redaction', "const text = redact(JSON.stringify(redactDeep(out, key), null, 2), key)", "const text = JSON.stringify(out, null, 2)", 'self'],
  ['the artifact does not report a leak', "return { text, leaked: leakedIn(text, key) }", "return { text, leaked: false }", 'self'],
  ['CFBD season ignores July', "cfbd: month >= 7 ? y : y - 1", "cfbd: y", 'self'],
  ['CBBD season ignores July', "cbbd: month >= 7 ? y + 1 : y", "cbbd: y", 'self'],
  ['CFBD season starts in June', "cfbd: month >= 7 ? y : y - 1", "cfbd: month >= 6 ? y : y - 1", 'self'],
  ['a month 13 has a season', "if (month < 1 || month > 12) return null", "if (month < 1) return null", 'self'],
  ['the plan hardcodes the CFBD season', "path: `/ratings/elo?year=${cfbdSeason}`", "path: `/ratings/elo?year=2026`", 'self'],
  ['the plan hardcodes the CBBD season', "path: `/ratings/adjusted?season=${cbbdSeason}`", "path: `/ratings/adjusted?season=2027`", 'self'],
  ['the plan loses the WEPA read', "  { vendor: 'cfbd', name: 'wepa', path: `/wepa/team/season?year=${cfbdSeason}`, census: true },\n", "", 'self'],
  ['the plan loses the FBS team table', "  { vendor: 'cfbd', name: 'teamsFbs', path: `/teams/fbs?year=${cfbdSeason}`, census: false },\n", "", 'self'],
  ['the CBBD team table gets a census', "name: 'teams', path: `/teams?season=${cbbdSeason}`, census: false", "name: 'teams', path: `/teams?season=${cbbdSeason}`, census: true", 'self'],
  ['the coverage denominator is a literal', "of ${p.length} planned", "of 9 planned", 'self'],
  ['the coverage counts every read as answered', "answered 200: ${c.filter((x) => x && x.status === 200).length}", "answered 200: ${c.length}", 'self'],
  ['the coverage throws on no calls', "const c = Array.isArray(calls) ? calls : []", "const c = calls", 'self'],
  ['a vendor count in the coverage is a literal', "CBBD ${c.filter((x) => x && x.vendor === 'cbbd').length} of ${p.filter((x) => x.vendor === 'cbbd').length}", "CBBD ${c.filter((x) => x && x.vendor === 'cbbd').length} of 2", 'self'],
  ['a non-row is read as a row', "    if (!isRow(row)) continue\n    rowCount++", "    rowCount++", 'self'],
  ['the minimum is the maximum', "r.min = r.min === null ? v : Math.min(r.min, v)", "r.min = r.min === null ? v : Math.max(r.min, v)", 'self'],
  ['the maximum is the minimum', "r.max = r.max === null ? v : Math.max(r.max, v)", "r.max = r.max === null ? v : Math.min(r.max, v)", 'self'],
  ['a null is an object', "v === null ? 'null'", "v === null ? 'object'", 'self'],
  ['an array is an object', "Array.isArray(v) ? 'array' : typeof v", "typeof v", 'self'],
  ['children are not walked', "walk(x, `${p}.${k}`, depth + 1)", "void 0", 'self'],
  ['a child path is joined with a slash', "walk(x, `${p}.${k}`, depth + 1)", "walk(x, `${p}/${k}`, depth + 1)", 'self'],
  ['array elements are not walked', "for (const x of v) walk(x, `${p}[]`, depth + 1)", "void 0", 'self'],
  ['the object depth limit is not applied', "if (depth >= MAX_DEPTH) { truncated.add(p); return }\n        for (const [k, x] of Object.entries(v))", "if (false) { truncated.add(p); return }\n        for (const [k, x] of Object.entries(v))", 'self'],
  ['the array depth limit is not applied', "if (depth >= MAX_DEPTH) { truncated.add(p); return }\n        for (const x of v)", "if (false) { truncated.add(p); return }\n        for (const x of v)", 'self'],
  ['a cut path is not named', "if (depth >= MAX_DEPTH) { truncated.add(p); return }\n        for (const [k, x] of Object.entries(v))", "if (depth >= MAX_DEPTH) { return }\n        for (const [k, x] of Object.entries(v))", 'self'],
  ['a path counts every row, not the rows that hold it', "for (const p of seen) paths.get(p).rows++", "for (const p of paths.keys()) paths.get(p).rows++", 'self'],
  ['the most leaves is not tracked', "maxLeaves = Math.max(maxLeaves, leaves)", "", 'self'],
  ['a leaf counts twice', "} else leaves++", "} else leaves += 2", 'self'],
  ['the deepest level is not tracked', "maxDepth = Math.max(maxDepth, depth)", "", 'self'],
  ['paths are listed in reverse order', "sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))", "sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))", 'self'],
  ['the shortest array is the longest', "r.lenMin = r.lenMin === null ? v.length : Math.min(r.lenMin, v.length)", "r.lenMin = r.lenMin === null ? v.length : Math.max(r.lenMin, v.length)", 'self'],
  ['the longest array is the shortest', "r.lenMax = r.lenMax === null ? v.length : Math.max(r.lenMax, v.length)", "r.lenMax = r.lenMax === null ? v.length : Math.min(r.lenMax, v.length)", 'self'],
  ['a string value becomes its own type name', "r.types[t] = (r.types[t] || 0) + 1", "r.types[typeof v === 'string' ? v : t] = (r.types[typeof v === 'string' ? v : t] || 0) + 1", 'self'],
  ['row bytes keep the identity fields', ".filter(([k]) => !identity.includes(k))", ".filter(() => true)", 'self'],
  ['the mean is over one row too many', "/ sizes.length) : null }", "/ (sizes.length + 1)) : null }", 'self'],
  ['a team with many rows counts as exactly one', "if (c === 1) one++", "if (c >= 1) one++", 'self'],
  ['a team with many rows counts as none', "else { many++; manyNames.push(label(t)) }", "else { none++; manyNames.push(label(t)) }", 'self'],
  ['a key is not trimmed', "null : String(v).trim())", "null : String(v))", 'self'],
  ['an empty team key finds the rows with an empty key', "const c = k ? (count.get(k) || 0) : 0", "const c = count.get(k) || 0", 'self'],
  ['more than five unmatched names are listed', "noneNames: noneNames.slice(0, 5)", "noneNames: noneNames.slice(0, 50)", 'self'],
  ['a team two rows claim is compared anyway', "byKey.set(k, byKey.has(k) ? null : r) }", "byKey.set(k, r) }", 'self'],
  ['an unequal conference counts as equal', "if (t.conference === r.conference) equal++", "if (true) equal++", 'self'],
  ['the differing label shows one side twice', "vs ${String(r.conference)}", "vs ${String(t.conference)}", 'self'],
  ['more than five differing teams are listed', "differing: differing.slice(0, 5)", "differing: differing.slice(0, 50)", 'self'],
  // phase 2: the program, not the function
  // The sinks are layered (parse-time redaction, print-time redaction, artifact redaction, then the scan), so one layer removed alone is covered by the next and is an EQUIVALENT mutant: a check cannot
  // see it. The groups below remove every layer a path has, so the leak is real, and the last one leaves only the scan (the artifact must be refused: nothing written, exit not 1).
  ['nothing is redacted at parse or print time (stdout leaks)', [LINE, HEAD, JSON_, ERRT, ERR], null, 'sinks'],
  ['nothing is redacted anywhere and the scan is off (the artifact leaks)', [HEAD, JSON_, ERRT, ERR, ART, LEAK], null, 'sinks'],
  ['the scan is the only layer left: it must refuse the artifact (nothing written)', [HEAD, JSON_, ERRT, ERR, ART], null, 'sinks'],
  ["a rejected fetch's message is printed raw and not redacted anywhere", [LINE, ERR, ART, LEAK], null, 'sinks'],
  ['the key goes in the URL too', "fetch(base + p.path, {", "fetch(base + p.path + (p.path.includes('?') ? '&' : '?') + 'k=' + KEY, {", 'sinks'],
  ['an empty secret still reads', "if (!KEY) {\n  line('NOT OBSERVABLE", "if (false) {\n  line('NOT OBSERVABLE", 'sinks'],
  ['an incomplete run is green', "if (out.calls.some((c) => c.status !== 200)) {", "if (false) {", 'sinks'],
  ['the artifact has another name', "outbox/ratings-fields-probe-${stamp}.json", "outbox/probe-${stamp}.json", 'sinks'],
  ['the CBBD join reads the wrong key', "(t) => t.id, (r) => r.teamId, lab)\n  out.joins.cbbdConference", "(t) => t.id, (r) => r.id, lab)\n  out.joins.cbbdConference", 'sinks'],
  ['the CBBD season is read from the first argument', "cbbdSeason = Number(arg(1) || seasons.cbbd)", "cbbdSeason = Number(arg(0) || seasons.cbbd)", 'sinks'],
  ['the first file has no census', "for (const p of P.filter((x) => x.census)) {", "for (const p of P.filter((x) => x.census).slice(1)) {", 'sinks'],
  ['the WEPA join by team id reads the wrong field', "(t) => t.id, (r) => r.teamId, lab)\n  line('\\nJOINS", "(t) => t.id, (r) => r.id, lab)\n  line('\\nJOINS", 'sinks'],
]
let caught = 0, bad = 0
for (const [label, a, b, which] of M) {
  const pairs = Array.isArray(a) ? a : [[a, b]]
  let text = src, err = null
  for (const [x, y] of pairs) {
    const n = text.split(x).length - 1
    if (n !== 1) { err = `anchor found ${n} times: ${x.slice(0, 60)}`; break }
    text = text.replace(x, () => y)
  }
  if (err) { bad++; console.log(`NOT APPLIED  ${label}  (${err})`); continue }
  const f = join(dir, 'm.mjs'); writeFileSync(f, text)
  const v = (which === 'self' ? selfTest : sinks)(f)
  if (v === 'red') { caught++; console.log(`CAUGHT       ${label}  (${which})`) } else { bad++; console.log(`${v === 'pass' ? 'NOT CAUGHT ' : 'HARNESS ERR '}  ${label}  (${which})`) }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${bad} not caught, not applied or errored`)
process.exit(bad === 0 ? 0 : 1)
