#!/usr/bin/env node
// Every team name the drama backfill sends to /fifa-rankings must find its entry in the rankings table, and the
// route must run the code this file tests.
//
// docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md Task 6. Measured 2026-12-12: 46 of the 50 names
// answered 200 and Congo DR, Iran, USA and United States answered 404, because the table spells them "Congo DR",
// "IR Iran" and "USA" and the route's alias map (then three entries) did not reach them. A game with such a team
// is scored without its rank bonus, silently: the backfill treats the 404 as "no rank".
//
// WHAT IT RUNS AGAINST
//   - NAMES: the 50 distinct home/away names of every FIFA World Cup 2026 row in ARCHIVE_DB (regular_season_games
//     and postseason_games), read 2026-12-12 with
//       SELECT home FROM ... WHERE sport LIKE 'FIFA World Cup%' UNION SELECT away ... (both tables)
//     They are the strings scripts/drama-backfill.mjs passes to getFifaRanking.
//   - TABLE: the fixture below, the 211 team names of FIELD_JOURNALISM key field:fifa-rankings:men read by
//     .github/workflows/probe-fifa-rankings-names.yml (run 48975768361). It is a dated copy of names, not of ranks
//     that matter here. If FIFA renames a team, re-run that workflow and update the fixture; this check cannot
//     see the live table.
//   - RESOLVER AND LOOKUP: the REAL src/identity-resolver.js (resolveTeamName) and src/fifa-rank-lookup.js,
//     the module the route imports. Not copies.
//
// COVERAGE is printed in the result (Rule 91): names checked, table entries, and what is NOT covered.
import { readFileSync } from 'node:fs'
import { resolveTeamName } from '../src/identity-resolver.js'
import { findFifaRankEntry, fifaTeamName, FIFA_NAME_ALIASES } from '../src/fifa-rank-lookup.js'

const ID = 'fifa-rank-names'
const FIXTURE = 'outbox/fifa-rankings-names-2026-12-12T12-45-01-151Z.json'
const NAMES = ['Algeria', 'Argentina', 'Australia', 'Austria', 'Belgium', 'Bosnia-Herz', 'Bosnia-Herzegovina', 'Brazil', 'Canada', 'Cape Verde', 'Colombia', 'Congo DR', 'Croatia', 'Curaçao', 'Czechia', 'Ecuador', 'Egypt', 'England', 'France', 'Germany', 'Ghana', 'Haiti', 'Iran', 'Iraq', 'Ivory Coast', 'Japan', 'Jordan', 'Mexico', 'Morocco', 'Netherlands', 'New Zealand', 'Norway', 'Panama', 'Paraguay', 'Portugal', 'Qatar', 'Saudi Arabia', 'Scotland', 'Senegal', 'South Africa', 'South Korea', 'Spain', 'Sweden', 'Switzerland', 'Tunisia', 'Türkiye', 'USA', 'United States', 'Uruguay', 'Uzbekistan']
// What the table holds for each name that needs an alias, read from the fixture's own text (not derived from the alias map).
const WANT = { 'Iran': 'IR Iran', 'USA': 'USA', 'United States': 'USA', 'Congo DR': 'Congo DR', 'Cape Verde': 'Cabo Verde', 'South Korea': 'Korea Republic', 'Ivory Coast': "Côte d'Ivoire" }

let fail = 0, n = 0
const check = (label, ok, detail = '') => { n++; if (!ok) fail++; console.log(`${ok ? '  ok   ' : '  FAIL '}${ID}: ${label}${ok || !detail ? '' : `\n         ${detail}`}`) }

const fx = JSON.parse(readFileSync(FIXTURE, 'utf8'))
const table = fx.teams.map((t) => ({ Rank: t.rank, IdCountry: t.code, TeamName: [{ Locale: 'en-GB', Description: t.name }] }))
check('the fixture is the whole table the probe read (211 entries, none without a name)', fx.tableSize === 211 && table.length === 211 && fx.entriesWithNoName === 0, `${table.length} entries, tableSize ${fx.tableSize}`)
check('the name list is 50 distinct names', NAMES.length === 50 && new Set(NAMES).size === 50, `${NAMES.length} names, ${new Set(NAMES).size} distinct`)

const misses = NAMES.filter((name) => !findFifaRankEntry(table, resolveTeamName(name)))
check(`every one of the ${NAMES.length} names the backfill sends finds its table entry`, misses.length === 0, `no entry for: ${misses.join(', ')}`)

for (const [name, want] of Object.entries(WANT)) {
  const e = findFifaRankEntry(table, resolveTeamName(name))
  check(`${name} resolves to the table's "${want}"`, !!e && fifaTeamName(e) === want, `got ${e ? JSON.stringify(fifaTeamName(e)) : 'no entry'}`)
}
// The alias map straight through the module (resolveTeamName bypassed), so an entry the resolver never feeds is still tested.
for (const [key, target] of Object.entries(FIFA_NAME_ALIASES)) {
  const e = findFifaRankEntry(table, key)
  check(`alias "${key}" reaches an entry the table holds ("${target}")`, !!e && fifaTeamName(e).toLowerCase() === target, `got ${e ? JSON.stringify(fifaTeamName(e)) : 'no entry'}`)
}
// The name an entry is compared by: en-GB first, the first locale when there is none (the fixture holds one locale per entry, so this is tested on built entries).
const L = (...locales) => ({ TeamName: locales.map(([Locale, Description]) => ({ Locale, Description })) })
check('an entry is named by its en-GB description even when another locale comes first', fifaTeamName(L(['fr-FR', 'Espagne'], ['en-GB', 'Spain'])) === 'Spain', '')
check('an entry with no en-GB description is named by its first locale', fifaTeamName(L(['fr-FR', 'Espagne'], ['de-DE', 'Spanien'])) === 'Espagne', '')
check('a name the table does not hold is not found (the check can fail)', !findFifaRankEntry(table, resolveTeamName('Atlantis')), '')
check('the alias map has the six entries this task settled, no more (a new alias is a new row in this check)', Object.keys(FIFA_NAME_ALIASES).length === 6, Object.keys(FIFA_NAME_ALIASES).join(', '))

// The route runs this code: it imports the module, calls it, and holds no copy of the map.
const idx = readFileSync('src/index.js', 'utf8')
check('the route imports the lookup module', /import \{ findFifaRankEntry, fifaTeamName \} from '\.\/fifa-rank-lookup\.js';/.test(idx), '')
check('the route finds its entry with findFifaRankEntry(table, canonicalName)', idx.includes('const entry = findFifaRankEntry(table, canonicalName);'), '')
check('the route names the team with fifaTeamName(entry)', idx.includes('const teamDesc = fifaTeamName(entry) || teamName;'), '')
check('src/index.js holds no copy of the alias map', !/const FIFA_NAME_ALIASES\b/.test(idx), '')

// The gate runs: deploy.yml runs this check and its mutation script before a Worker deploy.
const deploy = readFileSync('.github/workflows/deploy.yml', 'utf8')
check('deploy.yml runs this check', deploy.includes('run: node scripts/check-fifa-rank-names.mjs'), '')
check('deploy.yml runs this check\'s mutation script', deploy.includes('run: node scripts/mutate-fifa-rank-names.mjs'), '')

console.log(`\nCOVERAGE: ${NAMES.length} of ${NAMES.length} names the backfill sends, against ${table.length} of ${table.length} table names (fixture ${FIXTURE}); NOT covered: the live table (a rename after 2026-12-12), any name the backfill does not send, the route's HTTP answer (read on a runner after deploy)`)
console.log(fail ? `${ID}: ${fail} of ${n} FAILED` : `${ID}: ${n}/${n} passed`)
process.exit(fail ? 1 : 0)
