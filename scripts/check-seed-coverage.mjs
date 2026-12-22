// A competition the relay can fetch must be seeded, excluded, or undecided —
// never simply absent. CC-CMD-2026-08-21-archive-seed-coverage, asks 1 and 2.
//
// WHY THIS EXISTS, and what it would have caught
//
// `/context/date` reads ONLY ARCHIVE_DB. The journalism cron's `LEAGUES` table is
// what writes to it. `V2_LEAGUES` is a separate, larger table saying what the
// relay can fetch on demand. A competition in the second and not the first is
// reachable and never persisted, and nothing says whether that is deliberate.
//
// Found by a human twice. Six UEFA club competitions sat in V2_LEAGUES with slugs
// and BSD ids — `/v2/games?sport=ucl` answered — while `/context/date/2026-08-19`
// listed 49 games with no Champions League among them.
//
// THE OFFLINE HALF (this file, blocking) reads both tables out of src/index.js
// and fails on any V2_LEAGUES key that is in none of the three declared states.
// It needs no network and costs no quota.
//
// THE LIVE HALF is `--live`, run from CI by seed-coverage.yml against a date that
// has ALREADY PASSED ITS SEEDING TICK. That constraint is the ask's own
// correction, and it is load-bearing: the original artifact said "on 2026-08-22
// the check flags EPL", which was a false positive that would have fired every
// day forever. EPL was seeded. What the author read as a gap on a FUTURE date is
// game-day seeding — MLB, indisputably seeded and playing, was present on 3/3
// past days and 0/2 future days, exactly like EPL. Only MLS pre-seeds ahead. A
// future-dated query returning only MLS is the system working.
//
// So: evaluate a PAST date, or measure nothing.
//
// PARSING SOURCE, AND WHY THAT IS THE LESSER EVIL. Both tables are literals
// inside src/index.js, which imports @cloudflare/puppeteer and cannot be imported
// here. Copying them into this file would create the third copy of a list whose
// second copy is already stale — see the LEAGUES_LOCAL assertion below. A parser
// that stops matching fails loudly on the row-count floor; a stale copy is
// silent, which is the defect class this whole ask is about.

import { readFileSync } from 'node:fs'
import { EXCLUDED, UNDECIDED, SEEDED_ELSEWHERE, classify } from '../src/seed-manifest.js'
import { elsewhereCoverage, coverageProblems } from './seeded-coverage.mjs'

const SRC = 'src/index.js'
const src = readFileSync(SRC, 'latin1').replace(/\x00/g, '')

let pass = 0, fail = 0
const check = (label, ok, detail = '') => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${ok || !detail ? '' : `\n        → ${detail}`}`)
  ok ? pass++ : fail++
}

// ── the two tables, read from source ────────────────────────────────────────
export function cronLeagues (src) {
  const i = src.indexOf('\nconst LEAGUES = [')   // module scope since 2026-12-21; a debug route keeps an indented table of the same name, which this must not read
  if (i < 0) return []
  const blk = src.slice(i, src.indexOf('\n];', i))
  return [...blk.matchAll(/\{sport:'([^']+)',\s*league:'([^']+)',\s*label:'([^']+)'([^}]*)\}/g)]
    .map(m => ({ sport: m[1], league: m[2], label: m[3], individual: /\bindividual:\s*true\b/.test(m[4]) }))
}

// What counts as "this competition reached the archive".
//
// A team competition is archived as sport=<label> by the catch-up path. An individual-competitor one (golf) is NOT:
// scripts/check-individual-sports-not-archived.mjs forbids the sport=<label> row, which was a category error (the top
// two players presented as two sides, names null), and the golf-aware path writes sport=<ESPN sport>, league=<label>
// instead. Counting sport=<label> for golf passed on the defective rows and failed once they stopped: seed-coverage.yml
// went red 2026-10-26 to 10-29 on 'PGA Tour — 1 fixture(s) on ESPN pga, 0 rows in /context/date' while D1 held golf
// rows for every day 10-22 to 10-27 and a sport='PGA Tour' row for 10-22 only.
// The category-error row must NOT count for an individual competition, or a regression of that fix would read as coverage.
export function archivedCount (games, row) {
  return games.filter(g => row.individual
    ? g.sport === row.sport && g.league === row.label
    : g.sport === row.label).length
}
export function integrityLeagues (src) {
  const i = src.indexOf('const LEAGUES_LOCAL = [')
  if (i < 0) return []
  const blk = src.slice(i, src.indexOf('\n            ];', i))
  return [...blk.matchAll(/league:\s*'([^']+)'/g)].map(m => m[1])
}
export function v2Leagues (src) {
  const i = src.indexOf('const V2_LEAGUES')
  if (i < 0) return []
  const blk = src.slice(i, src.indexOf('\n};', i))
  return [...blk.matchAll(/'([a-z0-9_.]+)':\s*\{[^}]*espnLeague:\s*'([^']+)'/g)]
    .map(m => ({ key: m[1], espnLeague: m[2] }))
}

// The fields of a V2_LEAGUES entry the live half needs to read a SEEDED-ELSEWHERE competition's board the way the relay does (the sport path, and the query that makes a board the whole day).
// Absent is null here, and the live half falls back to the handler's own default ('soccer') the way handleV2Games does, never to a guess.
export function v2Details (src) {
  const i = src.indexOf('const V2_LEAGUES')
  if (i < 0) return []
  const blk = src.slice(i, src.indexOf('\n};', i))
  const field = (b, name) => { const m = new RegExp(`${name}:\\s*'([^']*)'`).exec(b); return m ? m[1] : null }
  return [...blk.matchAll(/'([a-z0-9_.]+)':\s*\{([^}]*espnLeague:\s*'[^']+'[^}]*)\}/g)]
    .map(m => ({ key: m[1], espnLeague: field(m[2], 'espnLeague'), espnSport: field(m[2], 'espnSport'), espnQuery: field(m[2], 'espnQuery') }))
}

// The text of the journalism cycle: from its declaration to the next top-level function declaration. A call anywhere else (a helper nothing calls, a comment, a test route) is not the cycle calling it.
export function cycleText (src) {
  const i = src.indexOf('async function handleJournalismCycle(')
  if (i < 0) return ''
  const m = /\n(?:export )?(?:async )?function \w+\(/.exec(src.slice(i + 10))
  return m ? src.slice(i, i + 10 + m.index) : src.slice(i)
}

// A competition seeded by a function of its own (SEEDED_ELSEWHERE) is only as real as the call: the declaration names the function, so the function must exist in the source and the journalism
// cycle must call it, INSIDE the cycle (an earlier version accepted any `await name(env` substring in the file). A name that nothing calls would read as coverage while nothing archived the
// competition, which is the silent fourth state this whole file exists to remove. `table` and `contextQuery`, when present, must be what the live half can use: a table name, and a query string
// (`include=cbb`) that a caller adds to /context/date/<day> to be served rows that are not in the default response.
export function elsewhereProblems (src, elsewhere) {
  const out = []
  for (const [key, e] of Object.entries(elsewhere)) {
    if (!e.by || !new RegExp(`export async function ${e.by}\\(`).test(src)) out.push(`${key}: no exported function ${e.by} in the source`)
    else if (!cycleText(src).includes(`await ${e.by}(env`)) out.push(`${key}: ${e.by} exists but the journalism cycle does not await it with the environment (a call outside the cycle is not the cycle calling it)`)
    if (typeof e.label !== 'string' || e.label.trim() === '') out.push(`${key}: no archive label (the live half counts rows by it)`)
    if (typeof e.why !== 'string' || e.why.length < 20) out.push(`${key}: no stated reason for a seeder of its own`)
    if (typeof e.evidence !== 'string' || e.evidence.length < 20) out.push(`${key}: no evidence for it`)
    if (typeof e.since !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.since)) out.push(`${key}: no first day (since: YYYY-MM-DD): the live half cannot tell a gap from a day before the seeder began`)
    if (e.table !== undefined && (typeof e.table !== 'string' || !/^[a-z][a-z0-9_]*$/.test(e.table))) out.push(`${key}: the table is not a table name`)
    if (e.contextQuery !== undefined && (typeof e.contextQuery !== 'string' || !/^[a-z]+=[a-z]+(,[a-z]+)*$/i.test(e.contextQuery))) out.push(`${key}: the context query is not one a caller can add to /context/date/<day>`)
  }
  return out
}

// Is a day one a seeded-elsewhere competition is expected to have rows for? From its first day on, inclusive; a day before the seeder began is no gap. ISO days compare as text.
export function expectedOn (date, since) {
  return date >= since
}

// A competition in two declared states reads as whichever the classifier meets first, and the other declaration rots unread: say so by name. `seededKeys` are V2_LEAGUES keys whose ESPN slug the cron seeds.
export function declaredTwice (excluded, undecided, elsewhere, seededKeys) {
  const all = [...Object.keys(excluded), ...Object.keys(undecided), ...Object.keys(elsewhere), ...seededKeys]
  return [...new Set(all.filter((k, i) => all.indexOf(k) !== i))]
}

// ── self-test: the detector must be able to fail ────────────────────────────
if (process.argv.includes('--self-test')) {
  const FIX = `
const LEAGUES = [
    {sport:'baseball', league:'mlb', label:'MLB'},
    {sport:'golf',     league:'pga', label:'PGA Tour', individual:true},
];
const V2_LEAGUES = {
    'mlb':   { sport: 'baseball', espnLeague: 'mlb' },
    'pga':   { sport: 'golf',     espnLeague: 'pga' },
    'ghost': { sport: 'kabaddi',  espnLeague: 'kabaddi' },
};
            const LEAGUES_LOCAL = [
                { sport: 'baseball', league: 'mlb', label: 'MLB' },
            ];`
  const c = cronLeagues(FIX), v = v2Leagues(FIX), l = integrityLeagues(FIX)
  check('the cron parser reads a row that carries a fourth field (individual:true)',
    c.length === 2 && c[1].label === 'PGA Tour',
    'the golf row has a trailing flag; a regex anchored on the closing brace misses it')
  check('the cron parser reads the individual flag, and only where it is set',
    c[1].individual === true && c[0].individual === false,
    `golf=${c[1].individual} mlb=${c[0].individual}`)
  check('the V2 parser reads every entry', v.length === 3, `${v.length}`)
  check('the LEAGUES_LOCAL parser reads its rows', l.length === 1, `${l.length}`)
  const seeded = new Set(c.map(r => r.league))
  check('AN UNDECLARED COMPETITION IS DETECTED — this check can fail',
    classify('ghost', 'kabaddi', seeded) === 'undeclared',
    'a fetchable competition in no list must not classify as anything else')
  check('...and a seeded one is not flagged', classify('mlb', 'mlb', seeded) === 'seeded')
  // Fixture maps, not the live manifest. Asserting against real keys made this
  // test fail when `cfb` was correctly seeded -- it was measuring a coverage
  // decision, not the classifier.
  const EX = { fixture_excluded: { reason: 'x'.repeat(30) } }
  const UN = { fixture_undecided: { question: 'y'.repeat(30) } }
  check('...and an excluded one is not flagged',
    classify('fixture_excluded', 'nope', seeded, EX, UN) === 'excluded')
  check('...and an undecided one is not flagged',
    classify('fixture_undecided', 'nope', seeded, EX, UN) === 'undecided')
  check('seeded wins over a key that also appears in a manifest map',
    classify('fixture_excluded', 'mlb', seeded, EX, UN) === 'seeded',
    'a competition that got seeded after being excluded must read as seeded')
  check('a seeded-but-individual row still classifies as seeded, not excluded',
    classify('pga', 'pga', seeded) === 'seeded',
    'golf is archived through a golf-aware path; individual:true is not an exclusion')
  const ELSE = { fixture_else: { by: 'seedFixture', label: 'FIX', why: 'x'.repeat(30), evidence: 'y'.repeat(30), since: '2026-12-01' } }
  check('a competition seeded by a function of its own classifies as seeded-elsewhere, not as undeclared',
    classify('fixture_else', 'nope', seeded, EX, UN, ELSE) === 'seeded-elsewhere',
    'a seeder that is not a row of the cron table is a declared state')
  check('...and the cron table still wins: a competition that is also a LEAGUES row reads as seeded',
    classify('fixture_else', 'mlb', seeded, EX, UN, ELSE) === 'seeded')
  check('...and with no map given the live manifest is used, so cbb (declared there) is not undeclared',
    classify('cbb', 'mens-college-basketball', seeded) !== 'undeclared',
    'the default for the sixth argument is SEEDED_ELSEWHERE, the way the other two defaults are their manifests')
  const GOOD_SRC = 'export async function seedFixture(env, dates) {}\nasync function handleJournalismCycle(env, opts = {}) {\n  await seedFixture(env, days);\n}\nasync function other(env) {}\n'
  check('a seeded-elsewhere entry whose function exists and is awaited has no problem', elsewhereProblems(GOOD_SRC, ELSE).length === 0,
    elsewhereProblems(GOOD_SRC, ELSE).join('; '))
  check('...a function that does not exist is a problem', elsewhereProblems('await seedFixture(env, days);', ELSE).some(p => p.includes('no exported function')))
  check('...a function nothing awaits is a problem (a name is not coverage)', elsewhereProblems('export async function seedFixture(env, dates) {}', ELSE).some(p => p.includes('does not await it')),
    'exists but is never called')
  const OUTSIDE = 'export async function seedFixture(env, dates) {}\nasync function handleJournalismCycle(env, opts = {}) {\n  noop();\n}\nasync function other(env) {\n  await seedFixture(env, days);\n}\n'
  check('...a call OUTSIDE the journalism cycle (a helper nothing calls) is not the cycle calling it', elsewhereProblems(OUTSIDE, ELSE).some(p => p.includes('does not await it')), elsewhereProblems(OUTSIDE, ELSE).join('; '))
  check('...and with no journalism cycle in the source at all, the call is not found', elsewhereProblems('export async function seedFixture(env, dates) {}\nawait seedFixture(env, days);', ELSE).some(p => p.includes('does not await it')))
  check('cycleText runs from the cycle to the next top-level function and no further', cycleText(GOOD_SRC).includes('await seedFixture(env') && !cycleText(GOOD_SRC).includes('function other') && cycleText('async function handleJournalismCycle(env) { x }').includes('x'),
    JSON.stringify(cycleText(GOOD_SRC)))
  check('...a table that is not a name, and a context query a caller cannot add, are each a problem; an entry with neither is fine',
    elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, table: 'Not A Table' } }).length === 1 && elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, contextQuery: 'x y' } }).length === 1
      && elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, table: 'cbb_games', contextQuery: 'include=cbb' } }).length === 0 && elsewhereProblems(GOOD_SRC, ELSE).length === 0,
    JSON.stringify([elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, table: 'Not A Table' } }), elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, contextQuery: 'x y' } })]))
  // the coverage of a day, BY EVENT ID (a count is blind to a leftover offsetting a missing game)
  { const ev = (id, name = 'STATUS_FINAL', completed = true) => ({ id, competitions: [{ status: { type: { name, completed } } }] })
    const row = (id, score = 70) => ({ espn_event_id: id, home_score: score })
    const ok = elsewhereCoverage([ev('1'), ev('2', 'STATUS_SCHEDULED', false)], [row('1'), row('2', null)])
    check('a day whose rows are exactly the games ESPN played, each once, the finished one scored, has no problem', coverageProblems(ok).length === 0 && ok.expected === 2 && ok.held === 2, JSON.stringify(ok))
    check('a played game with no row is missing', JSON.stringify(elsewhereCoverage([ev('1'), ev('2')], [row('1')]).missing) === '["2"]')
    check('a canceled or postponed game is not expected, and its leftover row is a stray', (() => { const c = elsewhereCoverage([ev('1'), ev('2', 'STATUS_CANCELED', false), ev('3', 'STATUS_POSTPONED', false)], [row('1'), row('2', null), row('3', null)]); return c.expected === 1 && JSON.stringify(c.strays) === '["2","3"]' && c.missing.length === 0 })())
    check('a leftover row OFFSETS a missing game in a count and not here: three rows for three expected games, one of them a stray, is a missing game AND a stray', (() => { const c = elsewhereCoverage([ev('1'), ev('2'), ev('3')], [row('1'), row('2'), row('9', null)]); return c.held === 3 && c.expected === 3 && JSON.stringify(c.missing) === '["3"]' && JSON.stringify(c.strays) === '["9"]' })())
    check('an event held twice is named', JSON.stringify(elsewhereCoverage([ev('1')], [row('1'), row('1')]).duplicates) === '["1"]')
    check('a finished game whose row has no score is unscored, and a game still to be played with no score is not', (() => { const c = elsewhereCoverage([ev('1'), ev('2', 'STATUS_SCHEDULED', false)], [row('1', null), row('2', null)]); return JSON.stringify(c.unscored) === '["1"]' })())
    check('an id that is not an ESPN event id is no event on either side', (() => { const c = elsewhereCoverage([ev('x1'), ev('1')], [row('x1'), row('1')]); return c.expected === 1 && c.held === 2 && JSON.stringify(c.strays) === '["x1"]' })())
    check('a board or a row list that is not a list is an empty one, not a crash', (() => { const c = elsewhereCoverage(null, undefined); return c.expected === 0 && c.held === 0 })())
    check('every problem has its own named line', coverageProblems({ expected: 1, held: 1, missing: ['1'], strays: ['2'], duplicates: ['3'], unscored: ['4'] }).length === 4) }
  check('...a missing label, reason or evidence is a problem each',
    elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, label: '' } }).length === 1 && elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, why: 'short' } }).length === 1
      && elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, evidence: undefined } }).length === 1)
  check('a seeded-elsewhere entry with no first day, or one that is not a day, is a problem (the live half would call a day before the seeder began a gap)',
    elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, since: undefined } }).length === 1 && elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, since: 'yesterday' } }).length === 1,
    JSON.stringify(elsewhereProblems(GOOD_SRC, { a: { ...ELSE.fixture_else, since: 'yesterday' } })))
  check('a seeded-elsewhere competition is expected from its first day on and not before (inclusive)',
    ['2026-11-30', '2026-12-01', '2026-12-02'].map(d => expectedOn(d, '2026-12-01')).join() === 'false,true,true',
    ['2026-11-30', '2026-12-01', '2026-12-02'].map(d => expectedOn(d, '2026-12-01')).join())
  check('a key declared in two states is named, once, and a key in one state is not', JSON.stringify(declaredTwice({ a: 1, b: 1 }, { b: 1, c: 1 }, { d: 1 }, ['d', 'e'])) === '["b","d"]',
    JSON.stringify(declaredTwice({ a: 1, b: 1 }, { b: 1, c: 1 }, { d: 1 }, ['d', 'e'])))
  const det = v2Details("const V2_LEAGUES = {\n  'cbb': { sport: 'cbb', espnLeague: 'mens-college-basketball', espnSport: 'basketball', espnQuery: 'groups=50&limit=400' },\n  'epl': { sport: 'soccer', espnLeague: 'eng.1' },\n};")
  check('v2Details reads the sport path and the query where an entry has them and says null where it does not',
    det.length === 2 && det[0].espnSport === 'basketball' && det[0].espnQuery === 'groups=50&limit=400' && det[1].espnLeague === 'eng.1' && det[1].espnSport === null && det[1].espnQuery === null,
    JSON.stringify(det))
  check('the LEAGUES_LOCAL drift is visible on the fixture',
    c.filter(r => !l.includes(r.league)).length === 1)
  // archivedCount: golf is archived as sport=golf, league=PGA Tour.
  const golfRow = c[1], mlbRow = c[0]
  check('golf-aware rows (sport=golf, league=PGA Tour) count for an individual competition',
    archivedCount([{ sport: 'golf', league: 'PGA Tour' }, { sport: 'golf', league: 'PGA Tour' }], golfRow) === 2)
  check('the category-error row (sport=PGA Tour) does NOT count for an individual competition',
    archivedCount([{ sport: 'PGA Tour', league: 'PGA Tour' }], golfRow) === 0,
    'check-individual-sports-not-archived.mjs forbids that row; counting it hides a regression of that fix')
  check("another tour's golf row does not count for the PGA Tour",
    archivedCount([{ sport: 'golf', league: 'LPGA' }], golfRow) === 0)
  check('a team competition is still counted by its label',
    archivedCount([{ sport: 'MLB', league: 'MLB' }, { sport: 'MLB', league: 'MLB' }], mlbRow) === 2)
  check("...and not by the ESPN sport name, which no team row carries",
    archivedCount([{ sport: 'baseball', league: 'MLB' }], mlbRow) === 0)
  check('the live half counts through archivedCount, not a second inline rule',
    readFileSync(new URL(import.meta.url), 'utf8').includes(['archive:', 'archivedCount(games, r)'].join(' ')),
    'a source-text assertion: the live half needs the network and cannot run here. The needle is built from parts so ' +
    'that this line does not contain it, or the assertion could never fail')
  check('the live half judges a seeded-elsewhere competition by EVERY game ESPN played, by event id, not by a count',
    readFileSync(new URL(import.meta.url), 'utf8').includes(['elsewhereRows.filter(r => r.cov !== null', '&& coverageProblems(r.cov).length > 0)'].join(' ')),
    'a source-text assertion, as the one above: the live half needs the network. The needle is built from parts so that this line does not contain it')
  check('the live half reads the archive WITH the context query of the competition (a table of its own is not in the default response)',
    readFileSync(new URL(import.meta.url), 'utf8').includes(['/context/date/${date}', '?${e.contextQuery}'].join('')),
    'a source-text assertion, as the ones above; the needle is built from parts so that this line does not contain it')
  console.log(`\n${fail === 0 ? 'PASS' : 'FAIL'}  ${pass}/${pass + fail} self-test(s)\n`)
  process.exit(fail === 0 ? 0 : 1)
}

const cron = cronLeagues(src)
const v2 = v2Leagues(src)
const local = integrityLeagues(src)
const seededSlugs = new Set(cron.map(r => r.league))

// ── non-vacuity FIRST. A parser that matched nothing would agree with anything ─
// The floors are deliberately below the real counts, so ordinary growth does not
// trip them and a regex that stopped matching does.
check('the cron LEAGUES table parsed to real rows', cron.length >= 15, `${cron.length} row(s)`)
check('V2_LEAGUES parsed to real rows', v2.length >= 20, `${v2.length} entr(ies)`)
check('the two tables are not the same table', cron.length !== v2.length || cron.length === 0,
  `both parsed to ${cron.length} — one regex is probably matching the other's block`)

// ── ask 1: every fetchable competition is declared ───────────────────────────
const byState = { seeded: [], 'seeded-elsewhere': [], excluded: [], undecided: [], undeclared: [] }
for (const { key, espnLeague } of v2) byState[classify(key, espnLeague, seededSlugs)].push(`${key} (${espnLeague})`)

console.log(`\n  ${v2.length} fetchable competition(s): ${byState.seeded.length} seeded, ${byState['seeded-elsewhere'].length} seeded by a function of their own, ` +
            `${byState.excluded.length} excluded, ${byState.undecided.length} undecided\n`)
for (const k of byState['seeded-elsewhere']) console.log(`    SEEDED ELSEWHERE  ${k}`)
if (byState['seeded-elsewhere'].length) console.log('')
for (const k of byState.undecided) console.log(`    UNDECIDED  ${k}`)
if (byState.undecided.length) console.log('')

check('no competition is fetchable and declared nowhere',
  byState.undeclared.length === 0,
  `${byState.undeclared.length} in the silent state this ask exists to remove: ` +
  `${byState.undeclared.join(', ')}\n        → add it to the cron LEAGUES table, or to ` +
  `EXCLUDED/UNDECIDED in src/seed-manifest.js with a reason`)

// A manifest entry for a competition that is no longer fetchable is dead weight
// that reads as a live decision.
const v2Keys = new Set(v2.map(r => r.key))
const orphans = [...Object.keys(EXCLUDED), ...Object.keys(UNDECIDED), ...Object.keys(SEEDED_ELSEWHERE)].filter(k => !v2Keys.has(k))
check('no manifest entry names a competition the relay cannot fetch', orphans.length === 0,
  `${orphans.join(', ')} — removed from V2_LEAGUES but still declared`)

// The fourth declared state is a CLAIM about the source, so the claim is checked against it, and a key may be in one state only.
const elsewhereBad = elsewhereProblems(src, SEEDED_ELSEWHERE)
check('every competition seeded by a function of its own names a function the journalism cycle awaits, an archive label, a reason and evidence', elsewhereBad.length === 0, elsewhereBad.join('\n        → '))
const seededKeys = v2.filter(r => seededSlugs.has(r.espnLeague)).map(r => r.key)
const twice = declaredTwice(EXCLUDED, UNDECIDED, SEEDED_ELSEWHERE, seededKeys)
check('no competition is declared in two states at once (seeded by the cron table, excluded, undecided, seeded elsewhere)', twice.length === 0, `${twice.join(', ')} — one of the declarations is stale`)
check('the seeded-elsewhere map was read, not empty (a gate whose manifest import broke would pass over nothing)', Object.keys(SEEDED_ELSEWHERE).length >= 1, `${Object.keys(SEEDED_ELSEWHERE).length} entr(ies)`)

// An exclusion without a reason is a silence with extra steps.
const reasonless = Object.entries(EXCLUDED).filter(([, v]) => !v.reason || v.reason.length < 20).map(([k]) => k)
check('every exclusion states a reason', reasonless.length === 0, reasonless.join(', '))
const questionless = Object.entries(UNDECIDED).filter(([, v]) => !v.question || v.question.length < 20).map(([k]) => k)
check('every undecided entry states the question that decides it', questionless.length === 0, questionless.join(', '))

// ── the second copy, which is already stale ─────────────────────────────────
// /integrity/games carries LEAGUES_LOCAL, commented "Mirror handleJournalismCycle's
// LEAGUES list (kept inline so a future LEAGUES extraction in the cron doesn't
// ripple here)". It is not a mirror. Reported, not enforced — fixing it is
// CC-CMD-2026-08-27-integrity-leagues-drift, filed rather than carried forward.
const missingFromLocal = cron.filter(r => !local.includes(r.league))
if (local.length) {
  console.log(`  /integrity/games covers ${local.length} of ${cron.length} seeded competition(s).`)
  if (missingFromLocal.length) {
    console.log(`  Blind to ${missingFromLocal.length}: ${missingFromLocal.map(r => r.label).join(', ')}`)
    console.log('  Tracked by CC-CMD-2026-08-27-integrity-leagues-drift. Not failed here.\n')
  } else console.log('')
}
check('LEAGUES_LOCAL contains nothing the cron does not seed',
  local.every(l => seededSlugs.has(l)),
  `${local.filter(l => !seededSlugs.has(l)).join(', ')} — the integrity endpoint would ` +
  'report a permanent gap for a competition nothing ever seeds')

// ── ask 2, the live half ────────────────────────────────────────────────────
//
// For a date that has ALREADY PASSED ITS SEEDING TICK: every seeded competition
// with fixtures on ESPN must have rows in /context/date. A seeded competition
// with fixtures and zero rows is the gap.
//
// THE DATE MUST BE IN THE PAST, and that is this ask's own correction rather
// than a convenience. Its original artifact — "on 2026-08-22 the check flags
// EPL" — was a false positive that would have fired daily forever. Most
// competitions seed on the GAME DAY, not ahead; only MLS pre-seeds. MLB,
// indisputably seeded and playing, was present on 3/3 past days and 0/2 future
// days, exactly like the EPL the author read as missing.
//
// Default is 3 days back: past the tick, inside any sensible retention, and far
// enough that a same-day partial seed cannot read as a gap.
if (process.argv.includes('--live')) {
  const RELAY = process.env.RELAY_URL || 'https://field-relay-nba.jeffunglesbee.workers.dev'
  const ESPN = 'https://site.api.espn.com/apis/site/v2/sports'
  const argDate = process.argv[process.argv.indexOf('--live') + 1]
  const date = /^\d{4}-\d{2}-\d{2}$/.test(argDate || '')
    ? argDate
    : new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10)

  if (new Date(date) >= new Date(new Date().toISOString().slice(0, 10))) {
    console.log(`\n  FAIL  the live half needs a PAST date; got ${date}`)
    console.log('        a future or same-day date measures game-day seeding, not coverage')
    process.exit(1)
  }
  console.log(`\n  Live half, ${date} (${Math.round((Date.now() - new Date(date)) / 86400000)} day(s) ago)\n`)

  const ctxRes = await fetch(`${RELAY}/context/date/${date}`)
  check('the archive answers for that date', ctxRes.ok, `HTTP ${ctxRes.status}`)
  const ctx = ctxRes.ok ? await ctxRes.json() : {}

  // `games` is an OBJECT of two arrays, not an array. Run 33134550309 read it
  // as `Array.isArray(ctx.games) ? ctx.games : []`, got [], and reported six
  // competitions as gaps -- MLB, WNBA, La Liga, EFL Cup, EFL Trophy and UCL
  // Qualifying, all of which had rows. A check that misreads its input reports
  // a universal failure and looks like a discovery.
  //
  // The shape is read from two existing consumers rather than guessed a second
  // time: field-laboratory `scripts/brief-join-capture.mjs:84`
  // (`[...(j.games?.regular ?? []), ...(j.games?.postseason ?? [])]`) and
  // `scripts/drift-check.mjs:100` (`n(j?.games?.regular) + n(j?.games?.postseason)`).
  const games = [...(ctx.games?.regular ?? []), ...(ctx.games?.postseason ?? [])]

  // The shape assertion, so a payload change fails BY NAME instead of arriving
  // as every competition simultaneously going missing.
  check('the payload carries games.regular / games.postseason, not a bare array',
    ctx.games !== undefined && !Array.isArray(ctx.games) && typeof ctx.games === 'object',
    `games is ${Array.isArray(ctx.games) ? 'an array' : typeof ctx.games} — ` +
    'the shape changed, and every "gap" below is this check misreading it')

  const espnDate = date.replace(/-/g, '')
  const rows = []
  for (const r of cron) {
    const u = `${ESPN}/${r.sport}/${r.league}/scoreboard?dates=${espnDate}`
    let n = null
    try { const j = await (await fetch(u)).json(); n = (j.events || []).length } catch { /* n stays null */ }
    rows.push({ ...r, espn: n, archive: archivedCount(games, r) })
  }

  // A competition ESPN could not be asked about is NOT evidence of a gap.
  const unreachable = rows.filter(r => r.espn === null)
  const withFixtures = rows.filter(r => r.espn > 0)
  const gaps = withFixtures.filter(r => r.archive === 0)

  console.log('  competition            ESPN  archive')
  for (const r of rows.filter(r => r.espn !== 0))
    console.log(`  ${String(r.label).padEnd(22)} ${String(r.espn ?? '?').padStart(4)} ${String(r.archive).padStart(8)}${r.espn > 0 && r.archive === 0 ? '   GAP' : ''}`)

  // Non-vacuity, and it is the assertion this check most needs: a day on which
  // ESPN returned nothing anywhere would show zero gaps and prove nothing.
  console.log('')
  check('the date carried fixtures somewhere — otherwise a clean run is vacuous',
    withFixtures.length >= 3, `${withFixtures.length} competition(s) with fixtures`)
  check('the archive returned rows for that date', games.length > 0, `${games.length} game(s)`)
  check('every seeded competition with fixtures reached the archive', gaps.length === 0,
    gaps.map(g => `${g.label} — ${g.espn} fixture(s) on ESPN ${g.league}, 0 rows in /context/date`).join('\n        → '))
  if (unreachable.length)
    console.log(`\n  ${unreachable.length} competition(s) ESPN did not answer for; not counted either way:` +
                `\n    ${unreachable.map(r => r.label).join(', ')}`)

  // The competitions seeded by a function of their own: the board is read the way the RELAY reads it (the sport path and the query that makes it the whole day), and the archive's rows are read the way a
  // consumer reads them (for a table of its own, with the query that serves it: `?include=cbb`). The two are compared BY EVENT ID (elsewhereCoverage): every game ESPN played has a row, no row is held
  // for a game ESPN does not list as played, none is held twice, and every finished game is scored. A count is not enough: a canceled game's leftover row offsets a missing one.
  const details = v2Details(src)
  const elsewhereRows = []
  for (const [key, e] of Object.entries(SEEDED_ELSEWHERE)) {
    if (!expectedOn(date, e.since)) { elsewhereRows.push({ key, label: e.label, cov: null, before: e.since }); continue }
    const d = details.find(x => x.key === key)
    let cov = null, why = null
    if (!d) why = 'not in V2_LEAGUES'
    else {
      const u = `${ESPN}/${d.espnSport !== null ? d.espnSport : 'soccer'}/${d.espnLeague}/scoreboard?dates=${espnDate}${d.espnQuery ? '&' + d.espnQuery : ''}`
      let events = null, held = null
      try { const j = await (await fetch(u)).json(); if (Array.isArray(j.events)) events = j.events } catch { /* events stays null */ }
      try {
        const r = e.contextQuery ? await fetch(`${RELAY}/context/date/${date}?${e.contextQuery}`) : null
        const body = r === null ? ctx : r.ok ? await r.json() : null
        if (body && body.games && !Array.isArray(body.games)) held = [...(body.games.regular ?? []), ...(body.games.postseason ?? [])].filter(g => g.sport === e.label)
      } catch { /* held stays null */ }
      if (events === null) why = 'ESPN did not answer'
      else if (held === null) why = 'the archive did not answer'
      else cov = elsewhereCoverage(events, held)
    }
    elsewhereRows.push({ key, label: e.label, cov, why })
  }
  console.log('\n  seeded by a function of their own       ESPN played  archive rows  missing  strays  duplicate  unscored')
  for (const r of elsewhereRows)
    console.log(`  ${String(r.label).padEnd(38)} ${r.cov ? `${String(r.cov.expected).padStart(11)} ${String(r.cov.held).padStart(13)} ${String(r.cov.missing.length).padStart(8)} ${String(r.cov.strays.length).padStart(7)} ${String(r.cov.duplicates.length).padStart(10)} ${String(r.cov.unscored.length).padStart(9)}${coverageProblems(r.cov).length ? '   GAP' : ''}` : `  not counted: ${r.why ?? `before ${r.before}: the seeder had not begun`}`}`)
  const elsewhereUnreadable = elsewhereRows.filter(r => r.cov === null && r.why)
  const elsewhereGaps = elsewhereRows.filter(r => r.cov !== null && coverageProblems(r.cov).length > 0)
  check('every competition seeded by a function of its own holds exactly the games ESPN played that day, each once, every finished one scored', elsewhereGaps.length === 0,
    elsewhereGaps.map(g => `${g.label} — ${coverageProblems(g.cov).join('; ')}`).join('\n        → '))
  if (elsewhereUnreadable.length)
    console.log(`\n  ${elsewhereUnreadable.length} seeded-elsewhere competition(s) not counted either way: ${elsewhereUnreadable.map(r => `${r.label} (${r.why})`).join(', ')}`)
}

console.log(`\n${fail === 0 ? 'PASS' : 'FAIL'}  ${pass}/${pass + fail} checks passed`)
process.exit(fail === 0 ? 0 : 1)
