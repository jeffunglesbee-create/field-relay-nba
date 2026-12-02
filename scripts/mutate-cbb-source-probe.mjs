#!/usr/bin/env node
/**
 * Rule 90 for scripts/cbb-source-probe.mjs: each mutation breaks ONE thing in a copy of the script and its own --self-test must go red. CAUGHT = exit 1 with a FAIL line;
 * a crash or any other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name. The probe runs with the REAL
 * CBBD key and commits its output, so the redaction mutants are the ones that matter: a key printed in any spelling, or a piece of it, is a credential in the repository.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/cbb-source-probe.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-cbb-probe-'))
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
  ['etDay uses UTC', "timeZone: 'America/New_York', year", "timeZone: 'UTC', year"],
  ['curatedRank counted as present when absent', "const ranked = comps.filter((c) => c && typeof c.curatedRank === 'object' && c.curatedRank !== null)", "const ranked = comps.filter((c) => c)"],
  ['99 counted as ranked', "c.curatedRank.current === 99 ? '99(unranked)' : c.curatedRank.current <= 25", "c.curatedRank.current === 98 ? '99(unranked)' : c.curatedRank.current <= 100"],
  ['period read from the wrong place', "comp0(e).status?.period ?? 'MISSING'", "comp0(e).status?.clock ?? 'MISSING'"],
  ['trimEvent drops the ABSENT marker', "curatedRank: t.curatedRank ?? 'ABSENT'", "curatedRank: t.curatedRank"],
  ['the state histogram reads the status name twice', "`${name(e)}|state=${comp0(e).status?.type?.state ?? 'MISSING'}`", "`${name(e)}|state=${name(e)}`"],
  ['overtime final = any final', "(st(e)?.period ?? 0) > 2)", "(st(e)?.period ?? 0) > -1)"],
  ['overtime final = period 2 or more', "(st(e)?.period ?? 0) > 2)", "(st(e)?.period ?? 0) > 1)"],
  ['ranked final ignores top-25', "st(e)?.type?.name === 'STATUS_FINAL' && top25(e)", "st(e)?.type?.name === 'STATUS_FINAL'"],
  ['halftime borrows in-progress', "st(e)?.type?.name === 'STATUS_HALFTIME'", "st(e)?.type?.name === 'STATUS_IN_PROGRESS'"],
  ['a missing class borrows the first event', "const find = (pred) => evs.find(pred) ?? null", "const find = (pred) => evs.find(pred) ?? evs[0] ?? null"],
  ['end of period reads canceled', "st(e)?.type?.name === 'STATUS_END_PERIOD'", "st(e)?.type?.name === 'STATUS_CANCELED'"],
  ['the day list subtracts 24-hour instants from now (duplicates and skips a day across DST)', "const t = etDay(now), noon = Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), 12)\n  return Array.from({ length: n }, (_, i) => etDay(new Date(noon - i * 86400000)))", "return Array.from({ length: n }, (_, i) => etDay(new Date(now.getTime() - i * 86400000)))"],
  ['the day list starts from UTC midnight of the ET date (a day early)', "+t.slice(6, 8), 12)", "+t.slice(6, 8), 0)"],
  ['the day list steps back two days at a time', "etDay(new Date(noon - i * 86400000))", "etDay(new Date(noon - i * 2 * 86400000))"],
  ['the day list starts from the UTC date, not the ET date', "const t = etDay(now), noon", "const t = now.toISOString().slice(0, 10).replaceAll('-', ''), noon"],
  ['the day list is oldest first', "return Array.from({ length: n }, (_, i) => etDay(new Date(noon - i * 86400000)))", "return Array.from({ length: n }, (_, i) => etDay(new Date(noon - (n - 1 - i) * 86400000)))"],
  ['redactDeep leaves strings alone', "export const redactDeep = (v, key) => (typeof v === 'string' ? redact(v, key)", "export const redactDeep = (v, key) => (typeof v === 'string' ? v"],
  ['redactDeep leaves object keys alone', "[redact(k, key), redactDeep(x, key)]", "[k, redactDeep(x, key)]"],
  ['redactDeep does not descend into arrays', "Array.isArray(v) ? v.map((x) => redactDeep(x, key))", "Array.isArray(v) ? v"],
  ['redactDeep drops numbers', "  : v)\n", "  : undefined)\n"],
  // The coverage line (2026-12-02): its numerator and denominator come from ONE plan, and each break below is one way they came apart.
  ['the coverage counts the reads without /scoreboard against a plan that includes it (the defect this replaced)', "CBBD reads made: ${c.length} of ${CBBD_PLAN.length} planned", "CBBD reads made: ${c.filter((x) => x && x.path !== '/scoreboard').length} of ${CBBD_PLAN.length} planned"],
  ['the coverage denominator is a literal, not the plan', "of ${CBBD_PLAN.length} planned", "of 3 planned"],
  ['the coverage counts every read as answered', "answered 200: ${c.filter((x) => x && x.status === 200).length}", "answered 200: ${c.length}"],
  ['the coverage throws on no calls', "const c = Array.isArray(calls) ? calls : []", "const c = calls"],
  ['the plan loses a /scoreboard read, so a whole run is a different size than the line says', "'/scoreboard', '/scoreboard', '/scoreboard']\nexport const cbbdCoverage", "'/scoreboard', '/scoreboard']\nexport const cbbdCoverage"],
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
