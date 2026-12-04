#!/usr/bin/env node
/**
 * Rule 90 for scripts/cfb-live-verify.mjs: each mutation breaks ONE thing in a copy of the script and its own --self-test must go red. CAUGHT = exit 1 with a FAIL line; a crash or any
 * other exit is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails the harness by name. The verifier decides whether a deploy is accepted, so
 * a judge that cannot fail is the defect this exists to find.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/cfb-live-verify.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-cfb-verify-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const run = (file) => {
  try { execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return 'pass' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
const copy = join(dir, 'clean.mjs'); writeFileSync(copy, src)
if (run(SRC) !== 'pass' || run(copy) !== 'pass') { console.log('FAIL: the self-test is not green on clean source.'); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy\n')

const M = [
  ['an empty board passes cfb-200', "v2?.status === 200 && games.length > 0, `status", "v2?.status === 200, `status"],
  ["a game served twice is not noticed", "new Set(ids).size === ids.length && ids.every", "ids.every"],
  ["a game ESPN lists but the relay lacks is not noticed", " && ctx.espnIds.every((i) => ids.includes(i)),", ","],
  ["a game the relay has and ESPN lacks is not noticed", "&& ids.every((i) => ctx.espnIds.includes(i))", ""],
  ["an unreadable ESPN board still compares", "Array.isArray(ctx.espnIds) && ctx.espnIds.length > 0 && new Set(ids)", "Array.isArray(ctx.espnIds) && new Set(ids)"],
  ['a numeric teamId passes', "(s.teamId === null || (typeof s.teamId === 'string' && /^\\d+$/.test(s.teamId))))\n", "(s.teamId === null || /^\\d+$/.test(s.teamId)))\n"],
  ['the digit floor is not applied', "&& digitIds / sides.length >= JOIN_FLOOR,", ","],
  ['the join floor is 50%', "const JOIN_FLOOR = 0.9", "const JOIN_FLOOR = 0.5"],
  ['the join floor is 99%', "const JOIN_FLOOR = 0.9", "const JOIN_FLOOR = 0.99"],
  ['a side with extra vendor fields passes', "Object.keys(s.cfbd).sort().join() === SIDE_KEYS && ", ""],
  ['a string value passes', "s.cfbd[k] === null || isNum(s.cfbd[k])", "true"],
  ['the credit is not checked', "cf.credit === CFBD_CREDIT", "true"],
  ['the source is not checked', "cf.source === 'api.collegefootballdata.com'", "true"],
  ['the envelope\'s side count is not checked', "cf.sides === sides.length && ", ""],
  ['the envelope\'s joined count is not checked', "cf.joined === withObj.length && ", ""],
  ['a side with no cfbd key passes', "withObj.length + withNull.length === sides.length", "true"],
  ['an envelope that is not ok passes', "!!cf && cf.ok === true && Number.isInteger(cf.season)", "!!cf && Number.isInteger(cf.season)"],
  ['a season that is text passes', "Number.isInteger(cf.season)", "true"],
  ['an age that is not a date passes', "(cf.at === null || Number.isFinite(Date.parse(cf.at)))", "true"],
  ['a board with no side holding all four numbers passes', "&& shapeOk && whole >= 1,", "&& shapeOk,"],
  ['a second read with other values passes', " && JSON.stringify(sidesOf(b).map((s) => s && s.cfbd)) === JSON.stringify(sides.map((s) => s && s.cfbd)),\n      `second", ",\n      `second"],
  ['a missing second read passes', "add('cfbd-second-read', !!b && b.status === 200", "add('cfbd-second-read', !b || b.status === 200"],
  ['an nfl board with a cfbd key passes', "!('cfbd' in (nfl.body || {})) && !sidesOf(nfl)", "!sidesOf(nfl)"],
  ['an nfl side with a teamId passes', "!sidesOf(nfl).some((s) => s && ('teamId' in s || 'cfbd' in s)), `nfl status", "true, `nfl status"],
  ['a key too short to search for is searched for anyway', "ctx.key.length >= 8 ? keyForms", "ctx.key.length >= 0 ? keyForms"],
  ['the key is not searched for in headers', " || forms.some((f) => Object.values(r.headers || {}).some((hv) => String(hv).includes(f)))", ""],
  ['the key is not searched for in bodies', "forms.some((f) => String(r.text).includes(f)) || forms.some", "forms.some"],
  ['a run with no key passes the leak check', "add('key-in-no-response', forms.length > 0 && hit.length === 0", "add('key-in-no-response', forms.length === 0 || hit.length === 0"],
  ['the URL-encoded spelling of the key is not searched', "const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])", "const f = new Set([key, JSON.stringify(key).slice(1, -1)])"],
  ['any named failure is building', "resp.body.cfbd.ok === false && resp.body.cfbd.why === 'building'", "resp.body.cfbd.ok === false"],
  ['a stray why on an ok board is building', "!!resp.body.cfbd && resp.body.cfbd.ok === false && resp.body.cfbd.why", "!!resp.body.cfbd && resp.body.cfbd.why"],
  ['the last Saturday is counted from the UTC day', "const [y, m, d] = etDay(now).split('-').map(Number)", "const [y, m, d] = now.toISOString().slice(0, 10).split('-').map(Number)"],
  ['a Saturday is a week back', "((new Date(t).getUTCDay() + 1) % 7)", "((new Date(t).getUTCDay()) % 7)"],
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
