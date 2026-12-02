#!/usr/bin/env node
// Rule 90 harness for the archive-counting rule in scripts/check-seed-coverage.mjs.
//
// Each mutation breaks one clause of archivedCount or its parser, and the --self-test must go red on that clause's
// own FAIL line. An anchor that is not unique, a mutation that did not apply, or a crash with no FAIL line is a
// harness defect, reported as one and never counted as a catch.
import { readFileSync, writeFileSync, copyFileSync, unlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const SRC = 'scripts/check-seed-coverage.mjs'
const COVERAGE = 'scripts/seeded-coverage.mjs'   // the pure coverage comparison lives here; the gate's self-test imports it
const MANIFEST = 'src/seed-manifest.js'   // classify lives here; a mutation may name `file: MANIFEST`, and the gate's self-test (which imports it) must still go red
const MUTATIONS = [
  { name: 'S1  the individual flag is never parsed',
    anchor: "individual: /\\bindividual:\\s*true\\b/.test(m[4])", replace: 'individual: false',
    expect: 'the cron parser reads the individual flag' },
  { name: 'S2  archivedCount ignores the individual rule and counts by label',
    anchor: "  return games.filter(g => row.individual\n    ? g.sport === row.sport && g.league === row.label\n    : g.sport === row.label).length",
    replace: "  return games.filter(g => g.sport === row.label).length",
    expect: 'golf-aware rows (sport=golf, league=PGA Tour) count' },
  { name: 'S3  the category-error row also counts for an individual competition',
    anchor: "? g.sport === row.sport && g.league === row.label\n", replace: "? (g.sport === row.sport && g.league === row.label) || g.sport === row.label\n",
    expect: 'the category-error row (sport=PGA Tour) does NOT count' },
  { name: "S4  the individual rule drops the league, so another tour's rows count",
    anchor: "? g.sport === row.sport && g.league === row.label\n", replace: "? g.sport === row.sport\n",
    expect: "another tour's golf row does not count" },
  { name: 'S5  a team competition is counted by the ESPN sport name',
    anchor: "    : g.sport === row.label).length", replace: "    : g.sport === row.sport).length",
    expect: 'a team competition is still counted by its label' },
  { name: 'S6  the live half goes back to an inline rule',
    anchor: "archive: archivedCount(games, r)", replace: "archive: games.filter(g => g.sport === r.label).length",
    expect: 'the live half counts through archivedCount' },
  // ── the fourth declared state: SEEDED_ELSEWHERE (2026-12-02) ──
  { name: 'S7  classify has no seeded-elsewhere state (a seeder of its own reads as undeclared)', file: MANIFEST,
    anchor: "    if (elsewhere[key]) return 'seeded-elsewhere'\n", replace: '',
    expect: 'a competition seeded by a function of its own classifies as seeded-elsewhere' },
  { name: 'S8  seeded-elsewhere wins over the cron table', file: MANIFEST,
    anchor: "    if (seededSlugs.has(espnLeague)) return 'seeded'\n    if (elsewhere[key]) return 'seeded-elsewhere'",
    replace: "    if (elsewhere[key]) return 'seeded-elsewhere'\n    if (seededSlugs.has(espnLeague)) return 'seeded'",
    expect: 'the cron table still wins' },
  { name: 'S9  classify has no default manifest for the sixth argument', file: MANIFEST,
    anchor: 'undecided = UNDECIDED, elsewhere = SEEDED_ELSEWHERE) {', replace: 'undecided = UNDECIDED, elsewhere = {}) {',
    expect: 'with no map given the live manifest is used' },
  { name: 'S10 a function nothing awaits passes (a name is read as coverage)',
    anchor: "else if (!cycleText(src).includes(`await ${e.by}(env`))", replace: 'else if (false)',
    expect: 'a function nothing awaits is a problem' },
  { name: 'S11 a function that does not exist passes',
    anchor: "if (!e.by || !new RegExp(`export async function ${e.by}\\\\(`).test(src)) out.push(", replace: 'if (false) out.push(',
    expect: 'a function that does not exist is a problem' },
  { name: 'S12 a missing label passes',
    anchor: "if (typeof e.label !== 'string' || e.label.trim() === '')", replace: 'if (false)',
    expect: 'a missing label, reason or evidence is a problem each' },
  { name: 'S13 a missing reason passes',
    anchor: "if (typeof e.why !== 'string' || e.why.length < 20)", replace: 'if (false)',
    expect: 'a missing label, reason or evidence is a problem each' },
  { name: 'S14 a competition declared twice is not named',
    anchor: 'all.filter((k, i) => all.indexOf(k) !== i)', replace: 'all.filter((k, i) => false)',
    expect: 'a key declared in two states is named' },
  { name: 'S15 the query of a V2 entry is not read',
    anchor: "espnQuery: field(m[2], 'espnQuery') }", replace: 'espnQuery: null }',
    expect: 'v2Details reads the sport path and the query' },
  { name: 'S17 a seeded-elsewhere entry with no first day passes',
    anchor: "if (typeof e.since !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(e.since)) out.push(", replace: 'if (false) out.push(',
    expect: 'a seeded-elsewhere entry with no first day' },
  { name: 'S18 a day before the seeder began is expected to have rows',
    anchor: '  return date >= since\n', replace: '  return true\n',
    expect: 'is expected from its first day on and not before' },
  { name: 'S19 the first day itself is not expected (the bound is exclusive)',
    anchor: '  return date >= since\n', replace: '  return date > since\n',
    expect: 'is expected from its first day on and not before' },
  { name: 'S16 the live half accepts one archived row for a competition that played many',
    anchor: 'elsewhereRows.filter(r => r.cov !== null && coverageProblems(r.cov).length > 0)', replace: 'elsewhereRows.filter(r => r.cov !== null && r.cov.missing.length > 1000)',
    expect: 'the live half judges a seeded-elsewhere competition by EVERY game ESPN played' },
  // ── the table design (2026-12-02): the call is inside the cycle, and the archive is compared to ESPN BY EVENT ID ──
  { name: 'S20 cycleText is the whole source (a call anywhere counts)',
    anchor: "return m ? src.slice(i, i + 10 + m.index) : src.slice(i)", replace: 'return src',
    expect: 'a call OUTSIDE the journalism cycle' },
  { name: 'S21 cycleText runs to the end of the file (a call in the next function counts)',
    anchor: "return m ? src.slice(i, i + 10 + m.index) : src.slice(i)", replace: 'return src.slice(i)',
    expect: 'a call OUTSIDE the journalism cycle' },
  { name: 'S22 a table that is not a name passes',
    anchor: "if (e.table !== undefined && (typeof e.table !== 'string' || !/^[a-z][a-z0-9_]*$/.test(e.table)))", replace: 'if (false)',
    expect: 'a table that is not a name' },
  { name: 'S23 a context query a caller cannot add passes',
    anchor: "if (e.contextQuery !== undefined && (typeof e.contextQuery !== 'string' || !/^[a-z]+=[a-z]+(,[a-z]+)*$/i.test(e.contextQuery)))", replace: 'if (false)',
    expect: 'a table that is not a name' },
  { name: 'S24 a played game with no row is not missing', file: COVERAGE,
    anchor: "missing: [...played.keys()].filter(id => !rows.has(id)),", replace: 'missing: [],',
    expect: 'a played game with no row is missing' },
  { name: 'S25 a row for a game ESPN does not list is not a stray (a leftover offsets a missing game)', file: COVERAGE,
    anchor: "strays: [...rows.keys()].filter(id => !played.has(id)),", replace: 'strays: [],',
    expect: 'a canceled or postponed game is not expected' },
  { name: 'S26 an event held twice is not named', file: COVERAGE,
    anchor: "duplicates: [...rows.entries()].filter(([, v]) => v.n > 1).map(([id]) => id),", replace: 'duplicates: [],',
    expect: 'an event held twice is named' },
  { name: 'S27 a finished game with no score is not named', file: COVERAGE,
    anchor: "unscored: [...played.entries()].filter(([id, over]) => over && rows.has(id) && !rows.get(id).scored).map(([id]) => id),", replace: 'unscored: [],',
    expect: 'a finished game whose row has no score is unscored' },
  { name: 'S28 a postponed game is expected', file: COVERAGE,
    anchor: "new Set(['STATUS_CANCELED', 'STATUS_POSTPONED'])", replace: "new Set(['STATUS_CANCELED'])",
    expect: 'a canceled or postponed game is not expected' },
  { name: 'S29 every row counts as scored', file: COVERAGE,
    anchor: "scored: cur.scored || (r?.home_score !== null && r?.home_score !== undefined)", replace: 'scored: true',
    expect: 'a finished game whose row has no score is unscored' },
  { name: 'S30 a non-numeric id is an event', file: COVERAGE,
    anchor: "if (/^\\d+$/.test(id) && !NOT_PLAYED.has(st?.name)) played.set(id, st?.completed === true)", replace: 'if (!NOT_PLAYED.has(st?.name)) played.set(id, st?.completed === true)',
    expect: 'an id that is not an ESPN event id is no event on either side' },
  { name: 'S31 the missing-game line is dropped from the problems', file: COVERAGE,
    anchor: "if (cov.missing.length) out.push(", replace: 'if (false) out.push(',
    expect: 'every problem has its own named line' },
  { name: 'S32 the stray line is dropped from the problems', file: COVERAGE,
    anchor: "if (cov.strays.length) out.push(", replace: 'if (false) out.push(',
    expect: 'every problem has its own named line' },
  { name: 'S33 the duplicate line is dropped from the problems', file: COVERAGE,
    anchor: "if (cov.duplicates.length) out.push(", replace: 'if (false) out.push(',
    expect: 'every problem has its own named line' },
  { name: 'S34 the unscored line is dropped from the problems', file: COVERAGE,
    anchor: "if (cov.unscored.length) out.push(", replace: 'if (false) out.push(',
    expect: 'every problem has its own named line' },
  { name: 'S35 the live half does not ask for the context query of the competition',
    anchor: "`${RELAY}/context/date/${date}?${e.contextQuery}`", replace: '`${RELAY}/context/date/${date}`',
    expect: 'the live half reads the archive WITH the context query of the competition' },
]

let bad = 0
for (const m of MUTATIONS) {
  const FILE = m.file ?? SRC
  const before = readFileSync(FILE, 'utf8')
  const hits = before.split(m.anchor).length - 1
  if (hits !== 1) { bad++; console.error(`  ANCHOR  ${m.name}\n          anchor occurs ${hits} time(s), expected 1. NOTHING WAS MUTATED.`); continue }
  const after = before.replace(m.anchor, m.replace)
  if (after === before) { bad++; console.error(`  NO EFFECT  ${m.name}`); continue }
  copyFileSync(FILE, FILE + '.mutbak')
  writeFileSync(FILE, after)
  let out = '', code = 0
  try { out = execFileSync('node', [SRC, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }
  catch (e) { code = e.status ?? 1; out = `${e.stdout || ''}${e.stderr || ''}` }
  finally { copyFileSync(FILE + '.mutbak', FILE); unlinkSync(FILE + '.mutbak') }
  const red = out.split('\n').filter(l => l.startsWith('  FAIL  '))
  if (code === 0) { bad++; console.error(`  NOT CAUGHT  ${m.name}`) }
  else if (!red.length) { bad++; console.error(`  CRASH  ${m.name}\n          exit ${code} with no FAIL line (a harness or syntax error, not a catch).\n${out.slice(-400)}`) }
  else if (!red.some(l => l.includes(m.expect))) { bad++; console.error(`  WRONG REASON  ${m.name}\n          no FAIL line mentioned "${m.expect}".\n${red.join('\n')}`) }
  else console.log(`  caught  ${m.name}\n          by "${m.expect}" (${red.length} red)`)
}

execFileSync('node', ['--check', SRC]); execFileSync('node', ['--check', MANIFEST])
console.log(`\nran ${MUTATIONS.length} mutation(s) against ${SRC} --self-test (and ${MANIFEST}); each asserted its anchor unique and its effect present; the source is restored and parses`)
process.exit(bad ? 1 : 0)
