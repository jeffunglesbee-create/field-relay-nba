#!/usr/bin/env node
// The shape of the vendor's ratings rows as the relay's boards carry them (2026-12-12, docs/CC-CMD-2026-12-12-vendor-ratings-all-fields.md, the owner's order "every field in
// /ratings/adjusted and the CFBD ratings files. we want it all."): `side.cbbd.adjusted` and `side.cfbd.ratings.{elo,srs,sp,fpi,core,wepa}`.
//
// WHY THIS IS A FILE OF ITS OWN: cbb-live-verify.mjs and cfb-live-verify.mjs both judge the DEPLOYED boards against the key paths a runner MEASURED on the vendor's real files
// (outbox/ratings-fields-probe-20261212T201037Z.json, run 49020591508, CFBD season 2026, CBBD season 2027; Rule 73: date, method, conditions). Two copies of seven path lists would drift;
// one module cannot. `node scripts/ratings-fields-shape.mjs --self-test` proves the pinned lists equal that artifact's census (minus the identity keys the relay removes), so a typo
// here is a red self-test, not a verifier that passes a wrong shape.
//
// EXPECTED holds every container AND leaf path of a row (a container is an object whose children are listed after it). A row on a board is judged to have EXACTLY that set: a key the vendor
// adds later, or one the relay drops, turns the verifier red by name, which is what a verifier is for. IDENTITY is what the relay removes from a row (the board already says the team and
// the season): a row that still carries one of those at the top level is wrong.
//
//   node scripts/ratings-fields-shape.mjs --self-test
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const ARTIFACT = 'outbox/ratings-fields-probe-20261212T201037Z.json'

export const IDENTITY = {
  adjusted: ['season', 'teamId', 'team'],
  elo: ['year', 'team', 'teamId'],
  srs: ['year', 'team', 'teamId'],
  sp: ['year', 'team', 'teamId'],
  fpi: ['year', 'team', 'teamId'],
  core: ['year', 'team', 'teamId'],
  wepa: ['year', 'team', 'teamId'],
}

export const EXPECTED = {
  adjusted: 'conference,defensiveRating,netRating,offensiveRating,rankings,rankings.defense,rankings.net,rankings.offense',
  elo: 'conference,elo',
  srs: 'conference,division,ranking,rating',
  sp: 'conference,defense,defense.explosiveness,defense.havoc,defense.havoc.db,defense.havoc.frontSeven,defense.havoc.total,defense.passing,defense.passingDowns,defense.ranking,defense.rating,defense.rushing,defense.standardDowns,defense.success,offense,offense.explosiveness,offense.pace,offense.passing,offense.passingDowns,offense.ranking,offense.rating,offense.runRate,offense.rushing,offense.standardDowns,offense.success,ranking,rating,secondOrderWins,sos,specialTeams,specialTeams.rating',
  fpi: 'conference,efficiencies,efficiencies.defense,efficiencies.offense,efficiencies.overall,efficiencies.specialTeams,fpi,resumeRanks,resumeRanks.averageWinProbability,resumeRanks.fpi,resumeRanks.gameControl,resumeRanks.remainingStrengthOfSchedule,resumeRanks.strengthOfRecord,resumeRanks.strengthOfSchedule',
  core: 'conference,defense,defensePlays,modelVersion,offense,offensePlays,overall,throughSeasonType,throughWeek',
  wepa: 'conference,epa,epa.passing,epa.rushing,epa.total,epaAllowed,epaAllowed.passing,epaAllowed.rushing,epaAllowed.total,explosiveness,explosivenessAllowed,rushing,rushing.highlightYards,rushing.lineYards,rushing.openFieldYards,rushing.secondLevelYards,rushingAllowed,rushingAllowed.highlightYards,rushingAllowed.lineYards,rushingAllowed.openFieldYards,rushingAllowed.secondLevelYards,successRate,successRate.passingDowns,successRate.standardDowns,successRate.total,successRateAllowed,successRateAllowed.passingDowns,successRateAllowed.standardDowns,successRateAllowed.total',
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/**
 * Pure. Every container and leaf path of a row, sorted, joined by commas; plus the kinds found. A leaf may be a finite number, a string or null; an array, a boolean or a non-finite number is
 * reported in `off` by its path (the relay forwards booleans, but no ratings row holds one: a boolean here is a change worth a red).
 */
export function walk(row) {
  const paths = []
  const off = []
  const rec = (v, p) => {
    for (const [k, x] of Object.entries(v)) {
      const q = p ? `${p}.${k}` : k
      paths.push(q)
      if (isObj(x)) rec(x, q)
      else if (!(x === null || typeof x === 'string' || (typeof x === 'number' && Number.isFinite(x)))) off.push(q)
    }
  }
  if (isObj(row)) rec(row, '')
  return { paths: paths.sort().join(','), off }
}

/**
 * Pure. The verdict on ONE row as a board carries it: { ok, why }. `file` is a key of EXPECTED. A row is an object with exactly the file's key paths, none of the identity keys, and only
 * finite numbers, strings and nulls at its leaves.
 */
export function rowVerdict(row, file) {
  if (!Object.prototype.hasOwnProperty.call(EXPECTED, file)) return { ok: false, why: `unknown file ${String(file)}` }
  if (!isObj(row)) return { ok: false, why: 'not an object' }
  const ident = IDENTITY[file].filter((k) => k in row)
  if (ident.length) return { ok: false, why: `identity key(s) still on the row: ${ident.join(',')}` }
  const w = walk(row)
  if (w.off.length) return { ok: false, why: `leaf of a kind a ratings row does not hold at: ${w.off.join(',')}` }
  if (w.paths !== EXPECTED[file]) {
    const have = new Set(w.paths.split(',').filter(Boolean)), want = new Set(EXPECTED[file].split(','))
    const missing = [...want].filter((p) => !have.has(p)), extra = [...have].filter((p) => !want.has(p))
    return { ok: false, why: `key paths differ: missing [${missing.join(',')}] extra [${extra.join(',')}]` }
  }
  return { ok: true, why: '' }
}

/**
 * Pure. A row with exactly the pinned key paths for `file`, every leaf `leaf(path)` (default 1.5; `conference` is 'X'). For tests: a board of such rows is what the verifiers must accept, and each
 * way of breaking one must turn them red.
 */
export function sampleRow(file, leaf = (p) => (p === 'conference' ? 'X' : 1.5)) {
  const paths = EXPECTED[file].split(',')
  const root = {}
  for (const p of paths) {
    const ks = p.split('.')
    let o = root
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]]
    o[ks[ks.length - 1]] = paths.some((q) => q.startsWith(p + '.')) ? {} : leaf(p)
  }
  return root
}

// ── self-test ──────────────────────────────────────────────────────────────────────────────────
// Only when THIS file is the one run. The verifiers import it while they are run with --self-test themselves, and a module-level exit here would end their process before their own self-test ran
// (found 2026-12-12: cfb-live-verify.mjs printed this file's count, 91 of 91, in place of its own).
if (process.argv.includes('--self-test') && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const art = JSON.parse(readFileSync(ARTIFACT, 'utf8'))   // relative to the working directory (the repo root), as the verifiers write their own artifacts; a copy of this file in a temp dir (its mutation harness) still finds it
  ok(art.cfbdSeason === 2026 && art.cbbdSeason === 2027, 'the artifact is the run the lists were measured on (CFBD 2026, CBBD 2027)')
  const files = Object.keys(EXPECTED)
  ok(files.join() === 'adjusted,elo,srs,sp,fpi,core,wepa' && Object.keys(IDENTITY).join() === files.join(), 'seven files, in the probe\'s order, each with an identity list')
  for (const f of files) {
    const census = art.files && art.files[f] && art.files[f].census
    ok(!!census && census.rows > 0, `the artifact has a census for ${f}`)
    const fromArtifact = Object.keys((census && census.paths) || {}).filter((p) => !IDENTITY[f].includes(p)).sort().join(',')
    ok(fromArtifact === EXPECTED[f], `${f}: the pinned key paths equal the artifact's census minus the identity keys`)
    ok('team' in ((census && census.paths) || {}) && IDENTITY[f].includes('team'), `${f}: the join key \`team\` is a path the census saw and is on the identity list (removing it removes something that was there; teamId is on the list for files that do not carry it, as src/cfbd.js RATING_IDENTITY does)`)
  }
  // a row built from the pinned list is accepted, and each way of breaking it is refused (Rule 90: the judge has to be able to fail)
  // A function under test that THROWS is a failed assertion with a name, not a crashed self-test (a crash and a FAIL both exit 1, but only a FAIL line says what broke).
  const build = (f) => { try { return sampleRow(f) } catch (e) { ok(false, `sampleRow(${f}) threw: ${e && e.message}`); return {} } }
  const V = (row, f) => { try { return rowVerdict(row, f) } catch (e) { return { ok: 'THREW', why: String(e && e.message) } } }
  for (const f of files) {
    ok(V(build(f), f).ok === true, `${f}: a row with exactly the pinned paths passes`)
    const leaves = EXPECTED[f].split(',').filter((p) => !EXPECTED[f].split(',').some((q) => q.startsWith(p + '.')))
    const at = (r, p) => { const ks = p.split('.'); let o = r; for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]]; return [o, ks[ks.length - 1]] }
    { const r = build(f); const [o, k] = at(r, leaves[leaves.length - 1]); delete o[k]; ok(V(r, f).ok === false, `${f}: a row missing its last leaf fails`) }
    { const r = build(f); r.extraKeyTheVendorAdded = 1; ok(V(r, f).ok === false, `${f}: a row with one more key fails`) }
    for (const k of IDENTITY[f]) { const r = build(f); r[k] = 1; const v = V(r, f); ok(v.ok === false && v.why.includes('identity') && v.why.includes(k), `${f}: a row that still carries ${k} fails, and says it is an identity key and which`) }
    { const r = build(f); const [o, k] = at(r, leaves[0]); o[k] = [1]; ok(V(r, f).ok === false, `${f}: an array at a leaf fails`) }
    { const r = build(f); const [o, k] = at(r, leaves[0]); o[k] = true; ok(V(r, f).ok === false, `${f}: a boolean at a leaf fails`) }
    { const r = build(f); const [o, k] = at(r, leaves[0]); o[k] = null; ok(V(r, f).ok === true, `${f}: a null leaf is allowed (the vendor sends them)`) }
    { const r = build(f); const [o, k] = at(r, leaves[0]); o[k] = 'text'; ok(V(r, f).ok === true, `${f}: a string leaf is allowed (forwarded as sent)`) }
    { const r = build(f); const [o, k] = at(r, leaves[0]); o[k] = Infinity; ok(V(r, f).ok === false, `${f}: a non-finite number at a leaf fails`) }
  }
  ok(V(null, 'elo').ok === false && V([], 'elo').ok === false && V('x', 'elo').ok === false && V(3, 'elo').ok === false, 'null, an array, a string and a number are not rows')
  ok(V({ conference: 'X', elo: 1 }, 'nope').ok === false && V({ conference: 'X', elo: 1 }, '__proto__').ok === false && V({ conference: 'X', elo: 1 }, 'toString').ok === false, 'an unknown file name is refused, a prototype name included')
  ok(V({ conference: 'X', elo: 1 }, 'elo').ok === true && V({ conference: 'X', elo: 1, year: 2026 }, 'elo').ok === false && V({ conference: 'X', elo: 1, team: 'T' }, 'elo').ok === false && V({ conference: 'X', elo: 1, teamId: 3 }, 'elo').ok === false, 'elo: the whole row is {conference, elo}; year, team and teamId are each refused')
  ok(V({ conference: 'X', defensiveRating: 1, netRating: 2, offensiveRating: 3, rankings: { net: 1, offense: 2, defense: 3 } }, 'adjusted').ok === true && V({ conference: 'X', defensiveRating: 1, netRating: 2, offensiveRating: 3, rankings: { net: 1, offense: 2 } }, 'adjusted').ok === false, 'adjusted: the five paths with rankings\' three children pass; two children fail')
  ok(sampleRow('elo', () => 7).elo === 7 && sampleRow('elo').conference === 'X' && sampleRow('elo').elo === 1.5 && sampleRow('sp', (p) => p).defense.havoc.db === 'defense.havoc.db' && sampleRow('adjusted').rankings.net === 1.5, 'sampleRow: the default leaf, the leaf function (given the full path) and the nesting')
  ok(walk({ a: { b: { c: 1 } }, d: null }).paths === 'a,a.b,a.b.c,d' && walk(null).paths === '' && walk([1]).paths === '', 'walk lists containers and leaves, sorted, and nothing for a non-object')
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}
