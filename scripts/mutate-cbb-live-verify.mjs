#!/usr/bin/env node
/**
 * Rule 90 for scripts/cbb-live-verify.mjs: each mutation breaks ONE condition of judge() in a copy of the script, and the script's own --self-test (which holds a
 * good world and a list of deliberate breakages) must go red. CAUGHT = exit 1 with a FAIL line; a crash or any other exit is a harness error, not a catch; an anchor that
 * is missing or not unique applies nothing and fails the harness by name.
 *
 * NO MUTANT IS LISTED AS EQUIVALENT HERE. An earlier version of this comment said that dropping `!!ctx.key &&` is equivalent because `''.includes('')` is true. It is not: keyForms('')
 * is [], so `[].every(...)` is true and a run with NO key would PASS the leak check. The mutant is below ('leak: a run with no key passes'), it is killable, and
 * scripts/check-cbb-sinks.mjs S12 kills it end to end as well.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SRC = 'scripts/cbb-live-verify.mjs'
const src = readFileSync(SRC, 'utf8')
const dir = mkdtempSync(join(tmpdir(), 'mutate-cbb-live-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
writeFileSync(join(dir, 'ratings-fields-shape.mjs'), readFileSync('scripts/ratings-fields-shape.mjs', 'utf8'))   // the pinned key paths, imported by a relative path like the one above (its own mutants: scripts/mutate-ratings-fields-shape.mjs)
writeFileSync(join(dir, 'seeded-coverage.mjs'), readFileSync('scripts/seeded-coverage.mjs', 'utf8'))   // the verifier imports it by a relative path, so every copy needs it beside it
const run = (file) => {
  try { execFileSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return 'pass' }
  catch (e) { return e.status === 1 && /^FAIL /m.test(String(e.stderr)) ? 'red' : 'error' }
}
const copy = join(dir, 'clean.mjs'); writeFileSync(copy, src)
if (run(SRC) !== 'pass' || run(copy) !== 'pass') { console.log('FAIL: the self-test is not green on clean source.'); process.exit(1) }
console.log('baseline: the self-test passes on the source and on an unmutated copy\n')

const M = [
  ['shape: a finished game may still say the retired word (post)', "['pre', 'live', 'final'].includes(g.state)", "['pre', 'live', 'final', 'post'].includes(g.state)"],
  ['shape: a finished game may not say final', "['pre', 'live', 'final'].includes(g.state)", "['pre', 'live', 'post'].includes(g.state)"],
  ['adjusted may be missing from a side', "=== 'adjusted,conference,defensiveRating,netRank,netRating,offensiveRating'", "=== 'conference,defensiveRating,netRank,netRating,offensiveRating'"],
  ['adjusted may be an array', "adjusted: (x) => x === null || (typeof x === 'object' && !Array.isArray(x)), ", "adjusted: (x) => true, "],
  ['a row is not judged against its pinned key paths', "const v = rowVerdict(a, 'adjusted')", "const v = { ok: true, why: '' }"],
  ['a row lost with a flat number left passes', "if (a === null) { if (sd.cbbd.netRating !== null || sd.cbbd.netRank !== null || sd.cbbd.offensiveRating !== null || sd.cbbd.defensiveRating !== null) adjProblems.push(`${sd.teamId}: no adjusted row but a flat number`); continue }", "if (a === null) continue"],
  ['a flat netRating that differs from its twin passes', "sd.cbbd.netRating !== a.netRating || sd.cbbd.netRank", "sd.cbbd.netRank"],
  ['a flat netRank that differs from rankings.net passes', " || sd.cbbd.netRank !== a.rankings.net", ""],
  ['a flat offensiveRating that differs from its twin passes', " || sd.cbbd.offensiveRating !== a.offensiveRating", ""],
  ['a flat defensiveRating that differs from its twin passes', " || sd.cbbd.defensiveRating !== a.defensiveRating", ""],
  ['a board with no adjusted row passes', "!!games && games.length > 0 && adjRows >= 1 && adjProblems.length === 0", "!!games && games.length > 0 && adjProblems.length === 0"],
  ['problems do not fail the check', "adjRows >= 1 && adjProblems.length === 0,\n", "adjRows >= 1,\n"],
  ['archive: the status is ignored', "add('v2-archive-seeded', arch?.status === 200 && cov.expected > 0", "add('v2-archive-seeded', cov.expected > 0"],
  ['archive: an archive with nothing to compare passes', "arch?.status === 200 && cov.expected > 0 && problems.length === 0", "arch?.status === 200 && problems.length === 0"],
  ['archive: a gap, a stray, a duplicate or an unscored game passes', "cov.expected > 0 && problems.length === 0 && unnamed === 0", "cov.expected > 0 && unnamed === 0"],
  ['archive: a game with no name passes', "cov.expected > 0 && problems.length === 0 && unnamed === 0,", "cov.expected > 0 && problems.length === 0,"],
  ['archive: every row counts as CBB', "r && typeof r === 'object' && r.sport === 'CBB') : []\n  const cov", "r && typeof r === 'object') : []\n  const cov"],
  ['archive: a game with no home name passes', "typeof r.home === 'string' && r.home.trim() !== '' && typeof r.away === 'string'", "typeof r.away === 'string'"],
  ['archive: a game with no away name passes', "typeof r.away === 'string' && r.away.trim() !== '')).length", "true)).length"],
  ['archive: the comparison is with the default board, not the played one', "elsewhereCoverage(ctx.espnFullEvents, cbbRows)", "elsewhereCoverage(ctx.espnFullEvents, [])"],
  ['isolation: the status is ignored', "plain?.status === 200 && Array.isArray(plain?.body?.games?.regular) &&", "Array.isArray(plain?.body?.games?.regular) &&"],
  ['isolation: a body with no games.regular passes', "plain?.status === 200 && Array.isArray(plain?.body?.games?.regular) && !plainRows", "plain?.status === 200 && !plainRows"],
  ['isolation: the postseason rows are not looked at', "...(Array.isArray(plain?.body?.games?.postseason) ? plain.body.games.postseason : [])]", "]"],
  ['isolation: a CBB row in the default response passes', "!plainRows.some((r) => r && typeof r === 'object' && r.sport === 'CBB')", "true"],
  ['isolation: the label looked for is not the archive label', "!plainRows.some((r) => r && typeof r === 'object' && r.sport === 'CBB')", "!plainRows.some((r) => r && typeof r === 'object' && r.sport === 'cbb')"],
  ['building: nothing is building', "export const isBuilding = (resp) => !!resp &&", "export const isBuilding = (resp) => false && !!resp &&"],
  ['building: a null response throws', "(resp) => !!resp && !!resp.body &&", "(resp) => !!resp.body &&"],
  ['building: a null body throws', "!!resp && !!resp.body && !!resp.body.cbbd &&", "!!resp && !!resp.body.cbbd &&"],
  ['building: a board with no cbbd block throws', "!!resp.body && !!resp.body.cbbd && resp.body.cbbd.ok === false", "!!resp.body && resp.body.cbbd.ok === false"],
  ['building: a board with values and a stray why is building', "!!resp.body.cbbd && resp.body.cbbd.ok === false && resp.body.cbbd.why === 'building'", "!!resp.body.cbbd && resp.body.cbbd.why === 'building'"],
  ['building: any named failure is building', "resp.body.cbbd.ok === false && resp.body.cbbd.why === 'building'", "resp.body.cbbd.ok === false && resp.body.cbbd.why !== undefined"],
  // The /cbbd route is GONE (2026-12-12): each mutant weakens what the check demands of a read of it.
  ['gone: the read is not judged at all', "add(name, ran && r?.status === 403 && h(r, 'x-relay-error') === 'path-not-whitelisted' && r.text === 'Path not allowed',", "add(name, true,"],
  ['gone: the status is not checked (a 200 that carries the catch-all line passes)', "add(name, ran && r?.status === 403 && h(r, 'x-relay-error')", "add(name, ran && h(r, 'x-relay-error')"],
  ['gone: the relay error code is not checked (a 403 from the old allow-list passes)', "&& h(r, 'x-relay-error') === 'path-not-whitelisted' && r.text === 'Path not allowed',", "&& r.text === 'Path not allowed',"],
  ['gone: the catch-all line is not checked (a 403 with its header and a JSON body passes)', "&& r.text === 'Path not allowed',\n        ran ? `${who}", ",\n        ran ? `${who}"],
  ['gone: a run with no admin bearer passes the admin read', "const ran = name !== 'cbbd-route-gone-admin' || (typeof ctx.admin === 'string' && ctx.admin.length >= 8)", "const ran = true"],
  ['gone: a bearer too short to count passes the admin read', "typeof ctx.admin === 'string' && ctx.admin.length >= 8)\n    add(name", "typeof ctx.admin === 'string' && ctx.admin.length >= 1)\n    add(name"],
  ['gone: the anonymous read is not judged', "['cbbd-route-gone-admin', 'the admin bearer'], ['cbbd-route-gone-anonymous', 'no bearer']]", "['cbbd-route-gone-admin', 'the admin bearer']]"],
  ['gone: the admin read is not judged', "['cbbd-route-gone-admin', 'the admin bearer'], ['cbbd-route-gone-anonymous', 'no bearer']]", "['cbbd-route-gone-anonymous', 'no bearer']]"],
  ['leak: search is vacuous', "secrets.every((x) => keyForms(x).every((f) => !everything.includes(f)))", "true"],
  ['leak: only the plain spelling is searched', "keyForms(x).every((f) => !everything.includes(f))", "[x].every((f) => !everything.includes(f))"],
  ['leak: the admin bearer is not searched for', "const secrets = [ctx.key, ctx.admin].filter(", "const secrets = [ctx.key].filter("],
  ['leak: only the key is searched, whatever the run holds', "[ctx.key, ctx.admin].filter((x) => typeof x === 'string' && x.length >= 8)", "[ctx.key]"],
  ['leak: the JSON-escaped spelling is not a form', "const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])", "const f = new Set([key, encodeURIComponent(key)])"],
  ['leak: the URL-encoded spelling is not a form', "const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])", "const f = new Set([key, JSON.stringify(key).slice(1, -1)])"],
  ['leak: the prefix is not a form', "if (key.length >= 16) f.add(key.slice(0, 12))", ""],
  ['leak: a short key accepted', "!!ctx.key && ctx.key.length >= 8 &&", "!!ctx.key &&"],
  ['leak: headers not searched', "Object.entries(r?.headers ?? {}).map(([k, v]) => `${k}: ${v}`).join('\\n') + '\\n' + String(r?.status) + '\\n' + (r?.text ?? '')", "String(r?.status) + '\\n' + (r?.text ?? '')"],
  ['leak: headers searched as serialized JSON (a spelling is escaped a second time)', "Object.entries(r?.headers ?? {}).map(([k, v]) => `${k}: ${v}`).join('\\n') + '\\n' + String(r?.status)", "JSON.stringify(r?.headers ?? {}) + '\\n' + String(r?.status)"],
  ['leak: a rejected read\'s status text is not searched', "+ '\\n' + String(r?.status) + '\\n' + (r?.text ?? '')", "+ '\\n' + (r?.text ?? '')"],
  ['leak: a run with no key passes', "!!ctx.key && ctx.key.length >= 8 && secrets.every(", "secrets.every("],
  ['v2: count not compared', "&& v2.body.count === games.length && v2.body.date === ctx.date,", "&& v2.body.date === ctx.date,"],
  ['v2: date not compared', "&& v2.body.count === games.length && v2.body.date === ctx.date,", "&& v2.body.count === games.length,"],
  ['v2: sport not checked', "v2.body.sport === 'cbb' &&", "true &&"],
  ['slate: an empty ESPN day passes', "games.length > 0 && ctx.espnFull > 0, `relay", "games.length > 0, `relay"],
  ['ids: any non-empty board passes', "!!ids && want.length > 0 && ids.length === want.length && want.every((i) => ids.includes(i)),", "!!ids && ids.length > 0,"],
  ['ids: only the counts are compared (a different set of the same size passes)', "!!ids && want.length > 0 && ids.length === want.length && want.every((i) => ids.includes(i)),", "!!ids && want.length > 0 && ids.length === want.length,"],
  ['ids: the length is not compared (an extra game passes)', "ids.length === want.length && want.every((i) => ids.includes(i)),", "want.every((i) => ids.includes(i)),"],
  ['ids: membership is not compared (a different set of the same size passes)', "ids.length === want.length && want.every((i) => ids.includes(i)),", "ids.length === want.length,"],
  ['ids: an empty ESPN board passes', "!!ids && want.length > 0 && ids.length === want.length && want.every((i) => ids.includes(i)),", "!!ids && ids.length === want.length && want.every((i) => ids.includes(i)),"],
  ['discrimination: a day on which the default board equals the full one passes', "ctx.espnBare < ctx.espnFull, `ESPN default", "ctx.espnBare <= ctx.espnFull, `ESPN default"],
  ['discrimination: a default board that could not be read passes', "Number.isInteger(ctx.espnBare) && Number.isInteger(ctx.espnFull) && ctx.espnBare < ctx.espnFull, `ESPN default", "ctx.espnBare < ctx.espnFull || ctx.espnBare === null, `ESPN default"],
  ['discrimination: never fails', "Number.isInteger(ctx.espnBare) && Number.isInteger(ctx.espnFull) && ctx.espnBare < ctx.espnFull, `ESPN default", "true, `ESPN default"],
  ['shape: league ignored', "g.sport === 'cbb' && g.league === 'NCAAM' && rank(g.home)", "g.sport === 'cbb' && rank(g.home)"],
  ['shape: a null game throws instead of failing', "!(g && typeof g === 'object' && g.sport === 'cbb'", "!(g.sport === 'cbb'"],
  ['shape: away rank ignored', "rank(g.home) && rank(g.away) && /^(H1|H2|OT\\d?|F|NS)$/.test(g.periodLabel) && ['pre'", "rank(g.home) && /^(H1|H2|OT\\d?|F|NS)$/.test(g.periodLabel) && ['pre'"],
  ['shape: quarter labels allowed', "/^(H1|H2|OT\\d?|F|NS)$/.test(g.periodLabel) && ['pre'", "/^(H1|H2|Q\\d|OT\\d?|F|NS)$/.test(g.periodLabel) && ['pre'"],
  ['shape: any defined rank accepted', "(t.curatedRank === null || Number.isInteger(t.curatedRank))", "(t.curatedRank === null || typeof t.curatedRank !== 'undefined')"],
  ['shape: vacuous on an empty board', "add('v2-shape', !!games && games.length > 0 && games.every(", "add('v2-shape', !!games && games.every("],
  ['live: the filter never matches', "games.filter((g) => g && g.state === 'live') : []", "games.filter((g) => g && g.state === 'liveX') : []"],
  ['live: a live game with a quarter label passes', "live.every((g) => /^(H1|H2|OT\\d?)$/.test(g.periodLabel))", "live.every((g) => /^(H1|H2|Q\\d|OT\\d?)$/.test(g.periodLabel))"],
  ['verdict: always ok', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: true, checks }"],
  ['verdict: ok when any check ran', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: checks.length > 0, checks }"],
  ['verdict: ok ignores the leak check', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: checks.filter((c) => c.id !== 'key-in-no-response').every((c) => c.ok), checks }"],
  ['verdict: ok ignores the id comparison', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: checks.filter((c) => c.id !== 'v2-ids-match-espn').every((c) => c.ok), checks }"],
  ['verdict: ok ignores the discrimination check', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: checks.filter((c) => c.id !== 'v2-query-discriminates').every((c) => c.ok), checks }"],
  ['board stamp ignored', "typeof h(v2, 'x-field-source') === 'string' && h(v2, 'x-field-source') !== 'unmapped'", "true"],
  // ── the board's team ids and vendor values (2026-12-02) ──
  ['teamIds: any defined value passes', "typeof s.teamId === 'string' && s.teamId.trim() !== ''", "s.teamId !== undefined"],
  ['teamIds: an empty string passes', "typeof s.teamId === 'string' && s.teamId.trim() !== ''", "typeof s.teamId === 'string'"],
  ['teamIds: a blank string passes', "s.teamId.trim() !== ''", "s.teamId !== ''"],
  ['teamIds: a null game passes (sides are not counted against the games)', "sides.length === 2 * games.length && sides.every((s) => !noId(s))", "sides.every((s) => !noId(s))"],
  ['teamIds: vacuous on an empty board', "add('v2-team-ids', !!games && games.length > 0 && sides.length", "add('v2-team-ids', !!games && sides.length"],
  ['values: the envelope is not read', "!!cb && cb.ok === true &&", "true &&"],
  ['values: ok=false passes', "cb.ok === true &&", "cb.ok !== undefined &&"],
  ['values: any season passes', "Number.isInteger(cb.season) && ", ""],
  ['values: any source passes', "cb.source === 'api.collegebasketballdata.com' && ", ""],
  ['values: any credit line passes', "cb.credit === CBBD_CREDIT && ", ""],
  ['values: any when-read passes', "(cb.at === null || Number.isFinite(Date.parse(cb.at))) && ", ""],
  ['values: a null when-read fails', "(cb.at === null || Number.isFinite(Date.parse(cb.at)))", "Number.isFinite(Date.parse(cb.at))"],
  ['values: the sides count is not compared', "cb.sides === sides.length && ", ""],
  ['values: the joined count is not compared', "cb.joined === joined && ", ""],
  ['values: nothing joined passes', "whole >= 1 && ", ""],
  ['values: a side off shape passes', " && !sides.some(offValue),", ","],
  ['values: a seventh key passes', "Object.keys(s.cbbd).sort().join() === 'adjusted,conference,defensiveRating,netRank,netRating,offensiveRating' && ", ""],
  ['values: a missing key is a null', "'cbbd' in s && (s.cbbd === null ||", "(s.cbbd == null ||"],
  ['values: a string rating passes', "netRating: (x) => x === null || (typeof x === 'number' && Number.isFinite(x)),", "netRating: (x) => true,"],
  ['values: a string rank passes', "netRank: (x) => x === null || (typeof x === 'number' && Number.isFinite(x)),", "netRank: (x) => true,"],
  ['values: a string offensiveRating passes', "offensiveRating: (x) => x === null || (typeof x === 'number' && Number.isFinite(x)),", "offensiveRating: (x) => true,"],
  ['values: a string defensiveRating passes', "defensiveRating: (x) => x === null || (typeof x === 'number' && Number.isFinite(x)) }", "defensiveRating: (x) => true }"],
  ['values: an empty conference passes', "conference: (x) => x === null || (typeof x === 'string' && x.trim() !== ''),", "conference: (x) => x === null || typeof x === 'string',"],
  ['values: a side with a null rating counts as whole', "typeof s.cbbd.netRating === 'number' && typeof s.cbbd.netRank === 'number' && typeof s.cbbd.offensiveRating === 'number' && typeof s.cbbd.defensiveRating === 'number').length", "true).length"],
  ['values: a side with null offense and defense ratings counts as whole', " && typeof s.cbbd.offensiveRating === 'number' && typeof s.cbbd.defensiveRating === 'number').length", ").length"],
  ['values: joined counts every side', "const joined = sides.filter((s) => s && s.cbbd).length", "const joined = sides.length"],
  ['verdict: ok ignores the team ids', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: checks.filter((c) => c.id !== 'v2-team-ids').every((c) => c.ok), checks }"],
  ['verdict: ok ignores the values check', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: checks.filter((c) => c.id !== 'v2-cbbd-values').every((c) => c.ok), checks }"],
  // ── the team colours (2026-12-07; field-tonight docs/CC-CMD-2026-12-02-cbb-team-colours.md Tasks 0 and 1) ──
  ['colours: three hex digits count as a colour', "/^[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase()", "/^[0-9a-fA-F]{3,6}$/.test(v) ? v.toLowerCase()"],
  ['colours: eight hex digits count as a colour', "/^[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase()", "/^[0-9a-fA-F]{6,8}$/.test(v) ? v.toLowerCase()"],
  ['colours: a value with a # counts as a colour', "/^[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase()", "/^#?[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase()"],
  ['colours: ESPN\'s value is not lower-cased', "/^[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase()", "/^[0-9a-fA-F]{6}$/.test(v) ? v"],
  ['colours: a side counts as having both with the colour alone', "if (c !== null && a !== null) both++", "if (c !== null) both++"],
  ['colours: a side counts as having both with the alternate alone', "if (c !== null && a !== null) both++", "if (a !== null) both++"],
  ['colours: a side counts as having both with either', "if (c !== null && a !== null) both++", "if (c !== null || a !== null) both++"],
  ['colours: the names of sides without both are not kept', "else lacking.push(String(t.displayName ?? t.shortDisplayName ?? t.id ?? '?').slice(0, 60))", "else lacking.push('?')"],
  ['colours: only home sides are read', "for (const ha of ['home', 'away']) {\n      const t = Array.isArray(comps)", "for (const ha of ['home']) {\n      const t = Array.isArray(comps)"],
  ['colours: the relay game is joined on another id', "byId.get(`espn:${ev && ev.id}`)", "byId.get(`espn:${ev && ev.id}x`)"],
  ['colours: the relay\'s colour is not compared', "if (!s || s.color !== c || s.alternateColor !== a) mismatched++", "if (!s || s.alternateColor !== a) mismatched++"],
  ['colours: the relay\'s alternateColor is not compared', "if (!s || s.color !== c || s.alternateColor !== a) mismatched++", "if (!s || s.color !== c) mismatched++"],
  ['colours: a side the relay does not carry is not a mismatch', "if (!s || s.color !== c || s.alternateColor !== a) mismatched++", "if (s && (s.color !== c || s.alternateColor !== a)) mismatched++"],
  ['colours: an upper-case colour from the relay is on shape', "typeof x === 'string' && /^[0-9a-f]{6}$/.test(x)", "typeof x === 'string' && /^[0-9a-fA-F]{6}$/.test(x)"],
  ['colours: a colour of any text is on shape', "typeof x === 'string' && /^[0-9a-f]{6}$/.test(x)", "typeof x === 'string'"],
  ['colours: a side with no keys is on shape', "&& [s.color, s.alternateColor].every((x) => x === null ||", "&& [s.color, s.alternateColor].every((x) => x === undefined || x === null ||"],
  ['colours: a null side is on shape', "const shaped = !!s && [", "const shaped = !s || ["],
  ['colours: the bar is above 95%, not at it', "cc.both * 100 >= COLOUR_BAR * cc.sides", "cc.both * 100 > COLOUR_BAR * cc.sides"],
  ['colours: the bar is 90%', "export const COLOUR_BAR = 95", "export const COLOUR_BAR = 90"],
  ['colours: an empty board meets the bar', "export const meetsBar = (cc) => cc.sides > 0 && cc.both", "export const meetsBar = (cc) => cc.both"],
  ['colours: the detail always says the bar is met', "${meetsBar(cc) ? 'met' : 'NOT met:", "${true ? 'met' : 'NOT met:"],
  ['colours: the detail always says the bar is not met', "${meetsBar(cc) ? 'met' : 'NOT met:", "${false ? 'met' : 'NOT met:"],
  ['colours: a board where nobody carries a colour is a pass', "!!games && cc.both > 0 && cc.mismatched === 0,", "!!games && cc.mismatched === 0,"],
  ['colours: missing the bar fails the check again', "!!games && cc.both > 0 && cc.mismatched === 0,", "!!games && cc.both > 0 && cc.mismatched === 0 && meetsBar(cc),"],
  ['colours: sides that are not ESPN\'s value pass', "!!games && cc.both > 0 && cc.mismatched === 0,", "!!games && cc.both > 0,"],
  ['colours: the percentage is a tenth of itself', "const pct = cc.sides > 0 ? Math.round((1000 * cc.both) / cc.sides) / 10 : 0", "const pct = cc.sides > 0 ? Math.round((1000 * cc.both) / cc.sides) / 100 : 0"],
  ['colours: the detail names no sides', "without both: ${cc.lacking.slice(0, 12).join(', ') || 'none'}", "without both: none"],
  ['verdict: ok ignores the colours', "return { ok: checks.every((c) => c.ok), checks }", "return { ok: checks.filter((c) => c.id !== 'v2-colours').every((c) => c.ok), checks }"],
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
