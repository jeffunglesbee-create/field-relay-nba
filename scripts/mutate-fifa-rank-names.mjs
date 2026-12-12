#!/usr/bin/env node
// Rule 90 for scripts/check-fifa-rank-names.mjs (docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md Task 6):
// each mutation breaks one thing the check exists to catch (an alias, the alias lookup, the route's use of the
// lookup module, the fixture, or the deploy step that runs the check) and the check must go red on a line naming
// fifa-rank-names. A check that has only ever passed has proven nothing.
// Each mutation asserts its anchor is unique and applied before reporting a result (NOT CAUGHT with nothing mutated is worse than no test).
// A crash or a timeout is BROKE, not CAUGHT. Mutates in place and restores; needs every mutated file's changes staged or committed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const CHECK = 'scripts/check-fifa-rank-names.mjs', ID = 'fifa-rank-names';
const MOD = 'src/fifa-rank-lookup.js', IDX = 'src/index.js', D = '.github/workflows/deploy.yml', FX = 'outbox/fifa-rankings-names-2026-12-12T12-45-01-151Z.json';
for (const f of [CHECK, MOD, IDX, D, FX]) if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) { console.log(`FAIL — ${f} has unstaged changes; restoring would lose them. Stage or commit first.`); process.exit(1); }
if (spawnSync('node', [CHECK], { stdio: 'ignore' }).status !== 0) { console.log(`FAIL — ${CHECK} is already red on clean source.`); process.exit(1); }
console.log(`baseline: ${CHECK} passes on clean source\n`);

const M = [
  // the alias map: each entry is the only thing standing between a team and a 404
  ['A1 the Iran alias is gone', MOD, "    'iran': 'ir iran',\n", '', 'Iran answers 404 again'],
  ['A2 the United States alias is gone', MOD, "    'united states': 'usa',\n", '', 'USA and United States answer 404 again'],
  ['A3 the DR Congo alias is gone', MOD, "    'dr congo': 'congo dr',\n", '', 'Congo DR answers 404 again'],
  ['A4 the Cape Verde alias is gone', MOD, "    'cape verde': 'cabo verde',\n", '', 'a name that worked before this change stops working'],
  ['A5 the South Korea alias is gone', MOD, "    'south korea': 'korea republic',\n", '', 'a name that worked before this change stops working'],
  ['A6 the Ivory Coast alias is gone', MOD, "    'ivory coast': \"côte d'ivoire\",\n", '', 'an alias the resolver never feeds still has to reach the table'],
  ['A7 an alias points at a name the table does not hold', MOD, "'united states': 'usa',", "'united states': 'united states of america',", 'a plausible spelling nobody read'],
  // the lookup
  ['L1 the lookup name is not lower-cased', MOD, "(FIFA_NAME_ALIASES[canonicalName.toLowerCase()] || canonicalName).toLowerCase()", "(FIFA_NAME_ALIASES[canonicalName.toLowerCase()] || canonicalName)", 'every mixed-case name misses'],
  ['L2 the alias key is not lower-cased', MOD, "FIFA_NAME_ALIASES[canonicalName.toLowerCase()]", "FIFA_NAME_ALIASES[canonicalName]", 'no alias is ever found for a capitalised name'],
  ['L3 en-GB is not preferred', MOD, "tn.Locale === 'en-GB'", "tn.Locale === 'xx-XX'", 'an entry whose first locale is not English is named in that language'],
  ['L4 there is no fallback to the first locale', MOD, "|| (entry.TeamName || [])[0]?.Description || ''", "|| ''", 'an entry with no en-GB description is unnamed'],
  // the route runs this code and holds no copy
  ['R1 the route stops calling the lookup', IDX, "const entry = findFifaRankEntry(table, canonicalName);", "const entry = table.find((t) => false);", 'the route answers from nothing this check tests'],
  ['R2 the route grows its own copy of the alias map', IDX, "const canonicalName = resolveTeamName(teamName);\n                const entry = findFifaRankEntry(table, canonicalName);", "const FIFA_NAME_ALIASES = {};\n                const canonicalName = resolveTeamName(teamName);\n                const entry = findFifaRankEntry(table, canonicalName);", 'a copy that drifts from the module'],
  ['R3 the route drops the import', IDX, "import { findFifaRankEntry, fifaTeamName } from './fifa-rank-lookup.js';\n", '', 'the route no longer runs the tested module'],
  ['R4 the route stops naming the team with the module', IDX, "const teamDesc = fifaTeamName(entry) || teamName;", "const teamDesc = teamName;", 'the answer carries the name asked for, not the table\'s'],
  // the fixture the check reads
  ['F1 the fixture holds another spelling for Iran', FX, '"name": "IR Iran"', '"name": "Iran"', 'the alias target no longer exists in the table'],
  // the gate
  ['W1 the deploy gate does not run the check', D, 'run: node scripts/check-fifa-rank-names.mjs', 'run: node scripts/check-no-bdl.mjs', 'a guard nobody runs catches nothing'],
  ['W2 the deploy gate does not run the mutation script', D, 'run: node scripts/mutate-fifa-rank-names.mjs', 'run: node scripts/check-no-bdl.mjs', 'a guard nobody runs catches nothing'],
];

let caught = 0, ran = 0;
for (const [name, file, anchor, replace, why] of M) {
  const src = fs.readFileSync(file, 'utf8');
  const hits = src.split(anchor).length - 1;
  if (hits !== 1) { console.log(`FAIL       ${name}\n            anchor matched ${hits} times in ${file}, expected 1 - NOTHING MUTATED.`); continue; }
  if (anchor === replace) { console.log(`FAIL       ${name}\n            replacement equals the anchor - NOTHING MUTATED.`); continue; }
  ran++;
  fs.writeFileSync(file, src.replace(anchor, () => replace));
  const run = spawnSync('node', [CHECK], { encoding: 'utf8', timeout: 60000 });
  fs.writeFileSync(file, src);
  const fails = String(run.stdout ?? '').split('\n').filter((l) => /^\s*FAIL\s/.test(l) && l.includes(ID));
  const red = run.status !== 0 && fails.length > 0;
  console.log(`${red ? 'CAUGHT    ' : run.status !== 0 ? 'BROKE     ' : 'NOT CAUGHT'} ${name}\n            (${why})${red ? `\n            <- ${fails[0].trim().slice(0, 140)}` : ''}`);
  if (red) caught++;
}
console.log(`\n${caught} of ${M.length} mutations caught (${ran} applied).`);
process.exit(caught === M.length ? 0 : 1);
