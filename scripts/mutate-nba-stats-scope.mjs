#!/usr/bin/env node
// Rule 90 harness for scripts/check-nba-stats-scope.mjs.
//
// Each mutation breaks one clause of the real src/index.js (or adds a file the check reads), and the checks named in `red` must
// go red. The red sets were written here before the check was run in its present form (the check first guarded the presence of
// the declared paths too; it was changed so that removing a path, ADR-003's fast flip, stays green, and the sets below were
// re-declared for that before the next run). A control (the unmutated text: all 8 checks green) and the equivalents (changes
// that must stay green, among them each step of a removal) bracket them. An anchor that is not unique, a mutation that changed
// nothing and a check that could not run are harness defects, reported as one and never counted as a catch.
//
//   node scripts/mutate-nba-stats-scope.mjs
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { scan, readOthers } from './check-nba-stats-scope.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const INDEX = readFileSync(join(ROOT, 'src', 'index.js'), 'utf8');
const OTHERS = readOthers();

const ENTRY = "    '/leaguedashplayerstats',\n];";
const RETURN = "            return relayFetch(upstream, NBA_STATS_HEADERS, nbaStatsTtl(nbaStatsPath), 'nba-stats', ctx);";
const TTL_FN = "    return NBA_STATS_TTL_BY_PATH.get(path.split('?')[0]) ?? NBA_STATS_CACHE_TTL;";
const MAP = "new Map([['/leaguedashplayerstats', 21600]])";
const CLEAN = "    // query-string params (Season, SeasonType, StatCategory, etc.) pass through.\n    const cleanPath = path.split('?')[0];";
const MATCH = '    return NBA_STATS_ALLOWED_PATHS.includes(cleanPath);';
const TEAMSTATS = "    '/leaguedashteamstats',     // team DRTG/ORTG/pace full-season and playoff splits\n";

// ms: [anchor, replacement] pairs applied in order, each once, to src/index.js; add: a file appended to the others the check reads.
const MUTATIONS = [
  { id: 'A2',  name: 'the 5-man lineups path is added to the allow-list',                ms: [[ENTRY, "    '/leaguedashplayerstats',\n    '/leaguedashlineups',\n];"]], red: [1, 4] },
  { id: 'A3',  name: 'another path is added to the allow-list',                          ms: [[ENTRY, "    '/leaguedashplayerstats',\n    '/playerprofilev2',\n];"]],   red: [1] },
  { id: 'A4',  name: 'a path is listed twice',                                           ms: [["    '/leagueLeaders',\n    // ADR-003 Rule 45 extension approved June 10 2026:", "    '/leagueLeaders',\n    '/leagueLeaders',\n    // ADR-003 Rule 45 extension approved June 10 2026:"]], red: [1] },
  { id: 'A5',  name: 'the match becomes a prefix match',                                 ms: [[MATCH, '    return NBA_STATS_ALLOWED_PATHS.some(p => cleanPath.startsWith(p));']], red: [3] },
  { id: 'A6',  name: 'the match folds case',                                             ms: [[MATCH, '    return NBA_STATS_ALLOWED_PATHS.map(p => p.toLowerCase()).includes(cleanPath.toLowerCase());']], red: [3] },
  { id: 'A7',  name: 'the query string is no longer stripped before the match',          ms: [[CLEAN, "    // query-string params (Season, SeasonType, StatCategory, etc.) pass through.\n    const cleanPath = path;"]], red: [2] },
  { id: 'A9',  name: 'the new path keeps the default lifetime value',                    ms: [["['/leaguedashplayerstats', 21600]", "['/leaguedashplayerstats', 900]"]], red: [5] },
  { id: 'A10', name: 'the lifetime function ignores the table',                          ms: [[TTL_FN, '    return NBA_STATS_CACHE_TTL;']],                                red: [5] },
  { id: 'A11', name: 'the lifetime function does not strip the query string',            ms: [[TTL_FN, '    return NBA_STATS_TTL_BY_PATH.get(path) ?? NBA_STATS_CACHE_TTL;']], red: [5] },
  { id: 'A12', name: 'a second path gets a lifetime of its own',                         ms: [[MAP, "new Map([['/leaguedashplayerstats', 21600], ['/leagueLeaders', 86400]])"]], red: [5] },
  { id: 'A13', name: 'the route goes back to the constant lifetime',                     ms: [["nbaStatsTtl(nbaStatsPath), 'nba-stats', ctx)", "NBA_STATS_CACHE_TTL, 'nba-stats', ctx)"]], red: [6] },
  { id: 'A14', name: 'the route makes a second relayFetch call',                         ms: [[RETURN, `            relayFetch(upstream, NBA_STATS_HEADERS, 60, 'nba-stats', ctx);\n${RETURN}`]], red: [6] },
  { id: 'A15', name: 'the route writes to R2',                                           ms: [[RETURN, `            ctx.waitUntil(env.FIELD_DATA.put('nba/players.json', 'x'));\n${RETURN}`]], red: [7] },
  { id: 'A16', name: 'the route writes the Cache API itself',                            ms: [[RETURN, `            await caches.default.put(new Request(upstream), new Response('x'));\n${RETURN}`]], red: [7] },
  { id: 'A17', name: 'the route writes through a store object',                          ms: [[RETURN, `            store.put(upstream, 'x');\n${RETURN}`]],                    red: [7] },
  { id: 'A18', name: 'a second src file reads the endpoint',                             add: { path: 'src/nba-player-r2.js', text: "const u = 'https://stats.nba.com/stats/leaguedashplayerstats';\n" }, red: [8] },
  { id: 'A19', name: 'a script names the lineups endpoint',                              add: { path: 'scripts/lineups-harvest.mjs', text: "fetch('https://stats.nba.com/stats/leaguedashlineups');\n" },        red: [8] },
  { id: 'A20', name: 'src/index.js names the endpoint a third time, in code',            ms: [["const NBA_STATS_BASE      = 'https://stats.nba.com/stats';", "const NBA_STATS_BASE      = 'https://stats.nba.com/stats';\nconst NBA_PLAYERS_URL = NBA_STATS_BASE + '/leaguedashplayerstats';"]], red: [8] },
  { id: 'A21', name: 'the allow-list constant is renamed (the definitions cannot be found)', ms: [['const NBA_STATS_ALLOWED_PATHS = [', 'const NBA_STATS_ALLOWED_PATHS_X = [']], red: [1, 2, 3, 4, 5, 8] },
  { id: 'A22', name: 'the /nba-stats route is renamed (the route cannot be found)',      ms: [["if (pathname.startsWith('/nba-stats')) {", "if (pathname.startsWith('/nba-stats-x')) {"]], red: [6, 7] },
  { id: 'A24', name: 'the new path is mistyped on the list',                             ms: [[ENTRY, "    '/leaguedashplayerstat',\n];"]],                                red: [1] },
  { id: 'A25', name: 'the match allows every path',                                      ms: [[MATCH, '    return true;']],                                            red: [3, 4] },
  { id: 'A26', name: 'the match refuses every path',                                     ms: [[MATCH, '    return false;']],                                           red: [2] },
  { id: 'A27', name: 'the lifetime function returns six hours for every path',           ms: [[TTL_FN, '    return 21600;']],                                           red: [5] },
];

// Changes that must NOT turn the check red.
const EQUIVALENTS = [
  { id: 'E1', name: 'a whole-line comment in the route names a binding and a put',      ms: [[RETURN, `            // env.FIELD_DATA.put is what this route must never do\n${RETURN}`]] },
  { id: 'E2', name: 'a whole-line comment in src/index.js names the lineups path',      ms: [[ENTRY, "    '/leaguedashplayerstats',\n    // /leaguedashlineups is not here\n];"]] },
  { id: 'E3', name: 'a file under src/ that names neither player-level path',           add: { path: 'src/nba-other.js', text: "const u = 'https://stats.nba.com/stats/leagueLeaders';\n" } },
  { id: 'E4', name: 'the fast flip, step 1: the new path is taken off the allow-list',  ms: [[ENTRY, '];']] },
  { id: 'E5', name: 'the fast flip, step 2 alone: the lifetime table is emptied',       ms: [[MAP, 'new Map([])']] },
  { id: 'E6', name: 'the fast flip, both steps: off the list and off the table',        ms: [[ENTRY, '];'], [MAP, 'new Map([])']] },
  { id: 'E7', name: 'an older declared path is taken off the allow-list',               ms: [[TEAMSTATS, '']] },
];

let defects = 0, caught = 0, missed = 0, ran = 0;
const redIds = (r) => r.results.filter((x) => x.problems.length).map((x) => x.id);

function apply(spec) {
  let text = INDEX;
  for (const [anchor, repl] of spec.ms || []) {
    const n = text.split(anchor).length - 1;
    if (n !== 1) return { defect: `${spec.id}: the anchor occurs ${n} times, not once: ${JSON.stringify(anchor.slice(0, 70))}` };
    text = text.replace(anchor, () => repl);
  }
  if (spec.ms && text === INDEX) return { defect: `${spec.id}: the mutation changed nothing` };
  const others = spec.add ? [...OTHERS, spec.add] : OTHERS;
  return { r: scan({ index: text, others }) };
}

// The control: the unmutated text.
const control = scan({ index: INDEX, others: OTHERS });
const controlRed = redIds(control);
ran += 1;
if (controlRed.length || control.results.length !== 8) {
  console.log(`HARNESS DEFECT  control: ${control.results.length} checks, red: ${controlRed.join(',') || 'none'}; the unmutated text must be green on all 8`);
  for (const r of control.results) for (const p of r.problems) console.log(`        check ${r.id}: ${p}`);
  defects += 1;
} else {
  console.log(`CONTROL  the unmutated src/index.js: 8 of 8 checks green (${OTHERS.length} other files read)`);
}
if (OTHERS.length < 50) { console.log(`HARNESS DEFECT  only ${OTHERS.length} other files were read; the file walk is not reading the tree`); defects += 1; }

for (const spec of MUTATIONS) {
  ran += 1;
  const a = apply(spec);
  if (a.defect) { console.log(`HARNESS DEFECT  ${a.defect}`); defects += 1; continue; }
  const got = redIds(a.r);
  const need = spec.red.filter((id) => !got.includes(id));
  if (need.length) { console.log(`NOT CAUGHT  ${spec.id} ${spec.name}: red [${got.join(',') || 'none'}], declared [${spec.red.join(',')}], still green [${need.join(',')}]`); missed += 1; continue; }
  const extra = got.filter((id) => !spec.red.includes(id));
  console.log(`caught  ${spec.id} ${spec.name}: red [${got.join(',')}], declared [${spec.red.join(',')}]${extra.length ? `, also red [${extra.join(',')}]` : ''}`);
  caught += 1;
}

// The file walk reads a subdirectory (Rule 90: a check that reads nothing passes).
ran += 1;
{
  const tmp = mkdtempSync(join(tmpdir(), 'nba-scope-'));
  try {
    mkdirSync(join(tmp, 'scripts', 'deep', 'er'), { recursive: true });
    writeFileSync(join(tmp, 'scripts', 'deep', 'er', 'x.mjs'), "fetch('/stats/leaguedashplayerstats');\n");
    const walked = readOthers(tmp);
    const r = scan({ index: INDEX, others: walked });
    if (walked.length === 1 && redIds(r).includes(8)) { console.log(`caught  A23 a reader in a scripts/ subdirectory is read by the file walk: red [${redIds(r).join(',')}], declared [8]`); caught += 1; }
    else { console.log(`NOT CAUGHT  A23 the file walk: ${walked.length} files read, red [${redIds(r).join(',')}], declared [8]`); missed += 1; }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

let stayed = 0;
for (const spec of EQUIVALENTS) {
  ran += 1;
  const a = apply(spec);
  if (a.defect) { console.log(`HARNESS DEFECT  ${a.defect}`); defects += 1; continue; }
  const got = redIds(a.r);
  if (got.length) { console.log(`TOO RED  ${spec.id} ${spec.name}: red [${got.join(',')}]`); missed += 1; continue; }
  console.log(`green   ${spec.id} ${spec.name}`);
  stayed += 1;
}

console.log(`\n${caught} of ${MUTATIONS.length + 1} mutations caught, ${stayed} of ${EQUIVALENTS.length} equivalents green, ${missed} missed, ${defects} harness defects (${ran} runs)`);
process.exit(missed || defects ? 1 : 0);
