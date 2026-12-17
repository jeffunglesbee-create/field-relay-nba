// THE SOCCER TABLE LINE IS READ OFF REAL ESPN PAYLOADS, AND EVERY RULE IN IT HAS FAILED ON PURPOSE.
//
// src/soccer-table.js turns ESPN's standings payload into one line of table facts for a soccer brief. The payloads in
// scripts/fixtures/soccer-standings/ are byte-for-byte what ESPN returned to a GitHub runner on 2026-12-17
// (scripts/soccer-standings-probe.mjs, run 2026-12-17T17:09Z): a league (eng.1), a lower league (eng.4), sixteen groups
// (eng.trophy), a 36-club league phase (uefa.champions), and two conferences (usa.1). Nothing here is a hand-built payload
// for a shape the probe did not read; the zero-games and ambiguous-name cases are the two synthetic ones and say so.
//
// WHAT THE FIXTURES PIN (Rule 100, each a premise one command could refute):
//   - entries are NOT in table order inside a group (eng.trophy), so the position is the `rank` stat, never the index;
//   - the EFL Trophy table holds under-21 sides whose SHORT name is the senior club's ("Sunderland U21" is short
//     "Sunderland") and whose id differs, so a name match puts the wrong club on a brief and an id match cannot;
//   - a straight cup has no table (the plan is the domestic divisions), and a club in no table gets no line.
//
// `node scripts/check-soccer-table.mjs`              run the checks on the real module
// `node scripts/check-soccer-table.mjs --self-test`  mutate the module one rule at a time; every mutant must be caught (Rule 90)
// Coverage is printed at the end (Rule 91): which competitions' payloads the checks read and which they did not.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const MOD = 'src/soccer-table.js';
const FIX = 'scripts/fixtures/soccer-standings';
const fixture = (slug) => JSON.parse(readFileSync(`${FIX}/${slug}.json`, 'utf8'));

/** Run every check against a module; returns the list of failures (empty = pass). */
export async function runChecks(m) {
  const bad = [];
  const eq = (label, got, want) => { if (got !== want) bad.push(`${label}\n    got : ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`); };
  const ok = (label, cond) => { if (!cond) bad.push(label); };

  const eng1 = m.parseTable(fixture('eng.1'));
  const eng4 = m.parseTable(fixture('eng.4'));
  const trophy = m.parseTable(fixture('eng.trophy'));
  const ucl = m.parseTable(fixture('uefa.champions'));
  const mls = m.parseTable(fixture('usa.1'));

  // parse: shape
  eq('eng.1: one group of 20', `${eng1.length}/${eng1[0]?.entries.length}`, '1/20');
  eq('eng.trophy: 16 groups of 4', `${trophy.length}/${[...new Set(trophy.map((g) => g.entries.length))]}`, '16/4');
  eq('uefa.champions: one league phase of 36', `${ucl.length}/${ucl[0]?.entries.length}`, '1/36');
  eq('usa.1: two conferences', mls.map((g) => g.group).join(','), 'Eastern Conference,Western Conference');
  const arsenal = eng1[0].entries.find((e) => e.id === '359');
  eq('Arsenal row read by id', JSON.stringify(arsenal && [arsenal.rank, arsenal.gp, arsenal.pts, arsenal.gd, arsenal.note]), JSON.stringify([1, 15, 34, 13, 'Champions League']));
  // the premise that the index is not the rank: some trophy group is stored out of table order
  ok('eng.trophy has a group stored out of rank order (so the index must never be the rank)',
    trophy.some((g) => g.entries.some((e, i, a) => i > 0 && e.rank < a[i - 1].rank)));
  ok('every parsed entry has an id', [...eng1, ...eng4, ...trophy, ...ucl, ...mls].every((g) => g.entries.every((e) => e.id)));
  eq('a non-table payload parses to nothing', JSON.stringify(m.parseTable({ uid: 'x', id: '41', name: 'English Carabao Cup', seasons: [] })), '[]');

  const tables = { 'eng.1': eng1, 'eng.4': eng4, 'eng.trophy': trophy, 'uefa.champions': ucl, 'usa.1': mls };
  const get = async (s) => tables[s] ?? null;

  // the cup tie on the 2026-12-17 slate: two different divisions
  eq('EFL Cup tie: each side in its own division',
    await m.soccerTableFact('eng.league_cup', { id: '3891', name: 'Fleetwood Town' }, { id: '368', name: 'Everton' }, get),
    'Domestic league: Fleetwood Town 9th in League Two, 27 pts from 19 games, GD +3 | Everton 13th in the Premier League, 18 pts from 15 games, GD -4');
  // the same tie asked of the trophy table: Everton's row there is the under-21 side's, and must not be used
  eq('EFL Trophy: senior Everton (368) is not the Everton U21 row (18776)',
    await m.soccerTableFact('eng.trophy', { id: '3891', name: 'Fleetwood Town' }, { id: '368', name: 'Everton' }, get),
    'Table (EFL Trophy group stage): Fleetwood Town 1st in Northern Group G, 6 pts from 3 games, GD +3');
  eq('Sunderland (senior, 366) gets nothing from a trophy table that holds only Sunderland U21',
    await m.soccerTableFact('eng.trophy', { id: '366', name: 'Sunderland' }, { id: '9999999', name: 'Nobody FC' }, get), '');
  // by NAME the trap is real: the U21 row answers to "Sunderland"
  ok('by name, "Sunderland" matches the U21 row in the trophy table (the trap the id match avoids)',
    m.findEntry(trophy, { names: ['Sunderland'] })?.entry.id === '18785');

  // a league match: own table, zone note carried verbatim, no record triple
  const pal = await m.soccerTableFact('eng.1', { id: '384', name: 'Crystal Palace' }, { id: '366', name: 'Sunderland' }, get);
  eq('EPL: own table, relegation note verbatim',
    pal, 'Table (Premier League): Crystal Palace 20th, 11 pts from 15 games, GD -16 (Relegation) | Sunderland 17th, 13 pts from 15 games, GD -11');
  ok('no W-D-L triple anywhere in a table line (the 2026-08-22 "0-0-0 stalemate" lesson)', !/\d+\s*[-–]\s*\d+\s*[-–]\s*\d+/.test(pal));

  // a league phase: one club found, the other absent from the table, so a one-club line and no invented second
  eq('Champions League: one club found, no second invented',
    await m.soccerTableFact('uefa.champions', { id: '86', name: 'Real Madrid' }, { id: '1', name: 'Nobody FC' }, get),
    'Table (Champions League league phase): Real Madrid 1st, 18 pts from 6 games, GD +12 (Qualifies for round of 16)');

  // conferences: "4th" alone is ambiguous, so the group is named
  const chi = await m.soccerTableFact('usa.1', { id: '182', name: 'Chicago Fire FC' }, { id: '2', name: 'Nobody FC' }, get);
  ok('MLS: the conference is named', /Chicago Fire FC 4th in Eastern Conference, 55 pts from 34 games, GD \+10/.test(chi));

  // nothing true to say
  eq('FA Cup with no domestic table available', await m.soccerTableFact('eng.fa', { id: '1', name: 'A' }, { id: '2', name: 'B' }, async () => null), '');
  eq('a failed table read gives no line', await m.soccerTableFact('eng.1', { id: '359', name: 'Arsenal' }, { id: '2', name: 'B' }, async () => null), '');
  eq('a competition with no plan gives no line', await m.soccerTableFact('fifa.world', { id: '203', name: 'Mexico' }, { id: '2', name: 'B' }, get), '');
  eq('not a soccer slug', await m.soccerTableFact('nba', { id: '1', name: 'A' }, { id: '2', name: 'B' }, get), '');

  // synthetic, and labelled so: the two shapes the real payloads did not hold on 2026-12-17
  const synth = (rows) => [{ group: 'League', entries: rows.map((r) => ({ id: r.id, name: r.name, short: r.short ?? r.name, abbr: null, rank: r.rank, gp: r.gp, pts: r.pts, gd: r.gd ?? 0, note: null })) }];
  const opening = synth([{ id: '1', name: 'Alpha', rank: 0, gp: 0, pts: 0 }, { id: '2', name: 'Beta', rank: 1, gp: 1, pts: 3, gd: 2 }]);
  eq('before any match is played: unplaced, never "0th"; one game is "1 game"',
    await m.soccerTableFact('eng.1', { id: '1', name: 'Alpha' }, { id: '2', name: 'Beta' }, async () => opening),
    'Table (Premier League): Alpha unplaced, no matches played yet | Beta 1st, 3 pts from 1 game, GD +2');
  const twins = synth([{ id: '1', name: 'Twin FC', rank: 3, gp: 5, pts: 7 }, { id: '2', name: 'Twin FC', rank: 9, gp: 5, pts: 3 }]);
  eq('two entries answering to one name: ambiguous, so no line (by name)',
    await m.soccerTableFact('eng.1', { name: 'Twin FC' }, { name: 'Nobody' }, async () => twins), '');

  // a club listed in two domestic tables (a promoted side while ESPN's lower table is stale): it is named once, from the first
  const upper = synth([{ id: '1', name: 'Alpha', rank: 18, gp: 20, pts: 17 }]);
  const lower = synth([{ id: '1', name: 'Alpha', rank: 1, gp: 20, pts: 50 }, { id: '2', name: 'Beta', rank: 2, gp: 20, pts: 48 }]);
  eq('a club in two domestic tables is named once, from the first division searched',
    await m.soccerTableFact('eng.league_cup', { id: '1', name: 'Alpha' }, { id: '2', name: 'Beta' }, async (s) => ({ 'eng.1': upper, 'eng.2': lower })[s] ?? null),
    'Domestic league: Alpha 18th in the Premier League, 17 pts from 20 games, GD 0 | Beta 2nd in the Championship, 48 pts from 20 games, GD 0');

  // the reader: one fetch per slug per cycle, a throw is a null
  let calls = 0;
  const rd = m.tableReader(async (s) => { calls++; if (s === 'boom') throw new Error('x'); return fixture('eng.1'); });
  await rd('eng.1'); await rd('eng.1'); await rd('eng.1');
  eq('a slug is fetched once per cycle', calls, 1);
  eq('a throwing fetch is a null table, not a throw', await rd('boom'), null);
  const rd2 = m.tableReader(async () => ({ uid: 'x' }));
  eq('a payload with no table is a null table', await rd2('eng.league_cup'), null);

  // the plan: which slugs each competition reads
  eq('plan: EFL Cup reads the four English divisions', JSON.stringify(m.tablePlan('eng.league_cup')?.slugs), JSON.stringify(['eng.1', 'eng.2', 'eng.3', 'eng.4']));
  eq('plan: Champions League reads its own table', JSON.stringify(m.tablePlan('uefa.champions')?.slugs), JSON.stringify(['uefa.champions']));
  eq('plan: the World Cup is not here', m.tablePlan('fifa.world'), null);
  return bad;
}

const INDEX = 'src/index.js';
// Competitions the cron walks that deliberately have no table here, each with its reason (a new soccer competition added to
// LEAGUES without a plan or a line in this list fails the check, so it is decided rather than forgotten).
const NO_TABLE_PLAN = { 'fifa.world': 'its group tables and brief context come from WC2026_DB / buildWCTeamContextBlock (src/index.js), and the tournament is not on until 2030' };

/** What src/index.js must still do for the table line to reach a brief. Pure on the source text. */
export function wiringFindings(idx, m) {
  const out = [];
  const need = (label, re) => { if (!re.test(idx)) out.push(`index.js: ${label}`); };
  need('the per-game cron loop must read the table for soccer events', /if \(sport === 'soccer'\) \{\s*try \{[\s\S]*?soccerTableFact\(league, _club\(_th\), _club\(_ta\), _getSoccerTable\)/);
  need('the game line must carry the table fact', /const gameLine = _tableFact \? `\$\{_baseGameLine\} · \$\{_tableFact\}` : _baseGameLine;/);
  need('the hash must include the table before kickoff only', /_tableFact && comp\.status\?\.type\?\.state === 'pre' \? `:t\$\{computeGameHash\(_tableFact\)\}` : ''/);
  need('one reader per run, created before the slate loop so the slate and the per-game briefs share it', /const gameMeta = \[\];[^\n]*\n[\s\S]{0,400}?const _getSoccerTable = soccerTableReader\(\);\s*\n\s*try \{/);
  need('the slate line carries the table fact, in place, so gameLines and gameMeta stay parallel', /const _gi = gameLines\.push\(line\) - 1;[\s\S]*?gameLines\[_gi\] = `\$\{line\} · \$\{_slateTable\}`/);
  if ((idx.match(/gameLines\.push\(line\)/g) || []).length !== 1) out.push('index.js: the slate must push each line to gameLines exactly once, or gameLines and gameMeta (indexed together by the odds step) drift apart');
  if ((idx.match(/const _getSoccerTable = soccerTableReader\(\);/g) || []).length !== 1) out.push('index.js: exactly one _getSoccerTable reader must be created per run');
  need('the completion route must add the table to the recap context', /soccerTableFact\(_tslug, \{ name: home \}, \{ name: away \}, soccerTableReader\(\)\)/);
  need('the completion route must not repeat the FPL block\'s league table', /_tslug && !\/League table:\/\.test\(sportContext\)/);
  need('the reader must use the standings route\'s URL, headers, TTL and source tag', /relayFetchAwaited\(`\$\{ESPN_STANDINGS_PROXY_BASE\}\/soccer\/\$\{slug\}\/standings`, ESPN_SUMMARY_HEADERS, ESPN_STANDINGS_PROXY_TTL, 'espn-standings'/);
  // every soccer competition the cron walks has a plan or a stated reason not to
  const leagues = [...idx.matchAll(/\{sport:'soccer',\s*league:'([\w.]+)'/g)].map((x) => x[1]);
  if (leagues.length < 15) out.push(`index.js: expected the LEAGUES table to hold at least 15 soccer competitions, read ${leagues.length}; the pattern no longer matches it`);
  for (const l of leagues) if (!m.tablePlan(l) && !NO_TABLE_PLAN[l]) out.push(`index.js: LEAGUES carries soccer competition ${l}, which has no table plan and no entry in NO_TABLE_PLAN`);
  // the slug helper, run on its own source against the maps parsed from the same file
  const fn = /function soccerSlugForLabel\(sport\) \{[\s\S]*?\n\}/.exec(idx)?.[0];
  const v2 = Object.fromEntries([...idx.matchAll(/'(\w+)':\s*\{ sport: '(\w+)',\s*espnLeague: '([\w.]+)'/g)].map((x) => [x[1], { sport: x[2], espnLeague: x[3] }]));
  const labels = Object.fromEntries([...(/const SOCCER_LEAGUE_LABELS = \{([^{}]*)\}/.exec(idx)?.[1] ?? '').matchAll(/^\s*(\w+):\s*'([^']+)'/gm)].map((x) => [x[1], x[2]]));
  if (!fn) out.push('index.js: soccerSlugForLabel not found');
  else if (Object.keys(labels).length < 19) out.push(`index.js: read ${Object.keys(labels).length} SOCCER_LEAGUE_LABELS entries, expected 19`);
  else {
    const slugOf = new Function('V2_LEAGUES', 'SOCCER_LEAGUE_LABELS', `${fn}; return soccerSlugForLabel;`)(v2, labels);
    for (const [key, label] of Object.entries(labels)) {
      const want = v2[key]?.sport === 'soccer' ? v2[key].espnLeague : null;
      if (slugOf(key) !== want) out.push(`index.js: soccerSlugForLabel('${key}') = ${slugOf(key)}, expected ${want}`);
      if (slugOf(label) !== want) out.push(`index.js: soccerSlugForLabel('${label}') = ${slugOf(label)}, expected ${want}`);
      if (slugOf(label.toUpperCase()) !== want) out.push(`index.js: soccerSlugForLabel('${label.toUpperCase()}') (upper case) = ${slugOf(label.toUpperCase())}, expected ${want}`);
    }
    if (slugOf('nba') !== null || slugOf('') !== null || slugOf('MLB') !== null) out.push('index.js: soccerSlugForLabel must be null for a non-soccer sport');
  }
  return out;
}

// Every rule above has a mutation that removes it. Each anchor must occur exactly once and must change the source (Rule 90:
// a mutation that applied nothing and "passed" is worse than no test).
export const MUTANTS = [
  ['teams matched by name even when an id is given', "if (team.id != null && String(team.id) !== '') {", 'if (false) {'],
  ['ambiguous name still picks the first', 'if (hits.length !== 1) return null;', 'if (hits.length < 1) return null;'],
  ['teens ordinal dropped (13th becomes 13rd)', 'if (teens >= 11 && teens <= 13) return `${n}th`;', ''],
  ['zero games reads as a rank', "if (entry.gp === 0 || entry.rank <= 0) return 'unplaced, no matches played yet';", ''],
  ['goal difference loses its plus sign', "entry.gd > 0 ? '+' : ''", "''"],
  ['games plural never singular', "entry.gp === 1 ? '' : 's'", "'s'"],
  ['ESPN zone note dropped', 'const note = entry.note ? ` (${entry.note})` : \'\';', "const note = '';"],
  ['group never named in a grouped table', 'multiGroup && group ?', 'false ?'],
  ['EFL Cup has no domestic plan', "'eng.league_cup': ENGLISH,", ''],
  ['a throwing fetch propagates', 'catch (_) { return null; }', 'catch (e) { throw e; }'],
  ['reader does not memoise', 'if (!memo.has(slug)) {', 'if (true) {'],
  ['rank taken from the array index', 'rank: num(st.rank),', 'rank: null,'],
  ['one found club invents a second line', 'if (d) parts.push(`${c.name} ${d}`);\n    }\n    return parts.length ?', 'parts.push(`${c.name} ${d || "unplaced"}`);\n    }\n    return parts.length ?'],
  ['domestic lookup keeps searching after a hit', '      break;\n    }', '    }'],
];

export const INDEX_MUTANTS = [
  ['the game line drops the table fact', 'const gameLine = _tableFact ? `${_baseGameLine} · ${_tableFact}` : _baseGameLine;', 'const gameLine = _baseGameLine;'],
  ['the hash carries the table after kickoff too', "_tableFact && comp.status?.type?.state === 'pre' ?", '_tableFact ?'],
  ['the cron never reads the table', "if (sport === 'soccer') {\n              try {\n                const _tc", "if (false) {\n              try {\n                const _tc"],
  ['the recap path drops the FPL guard', "_tslug && !/League table:/.test(sportContext)", '_tslug'],
  ['the recap path never asks for the table', 'soccerTableFact(_tslug, { name: home }, { name: away }, soccerTableReader())', "Promise.resolve('')"],
  ['the reader is not created before the slate loop', 'const _getSoccerTable = soccerTableReader();\n  try {', 'const _getSoccerTableX = soccerTableReader();\n  try {'],
  ['the slate line drops the table fact', 'if (_slateTable) gameLines[_gi] = `${line} · ${_slateTable}`;', ''],
  ['the slate line is pushed, not placed (gameLines drifts from gameMeta)', 'const _gi = gameLines.push(line) - 1;', 'const _gi = gameLines.push(line) - 1; gameLines.push(line);'],
  ['the reader changes the standings TTL', "ESPN_STANDINGS_PROXY_TTL, 'espn-standings', 4000", "60, 'espn-standings', 4000"],
  ['the slug helper returns a non-soccer sport\'s league', "return V2_LEAGUES[key]?.sport === 'soccer' && slug ? slug : null;", 'return slug || null;'],
];

async function load(src, tag) {
  const dir = mkdtempSync(join(tmpdir(), 'soccer-table-'));
  const file = join(dir, `${tag}.mjs`);
  writeFileSync(file, src);
  return import(pathToFileURL(file).href);
}

if (process.argv[1] && process.argv[1].endsWith('check-soccer-table.mjs')) {
  const src = readFileSync(MOD, 'utf8');
  const real = await load(src, 'real');
  const idxSrc = readFileSync(INDEX, 'utf8');
  const fails = [...await runChecks(real), ...wiringFindings(idxSrc, real)];
  if (process.argv.includes('--self-test')) {
    let caught = 0;
    const notCaught = [];
    for (const [name, anchor, replacement] of MUTANTS) {
      const n = src.split(anchor).length - 1;
      if (n !== 1) { console.error(`MUTANT ANCHOR NOT UNIQUE (${n}): ${name}`); process.exit(2); }
      const mutated = src.replace(anchor, replacement);
      if (mutated === src) { console.error(`MUTANT APPLIED NOTHING: ${name}`); process.exit(2); }
      let failed;
      try { failed = (await runChecks(await load(mutated, `m${caught + notCaught.length}`))).length > 0; } catch (_) { failed = true; }
      if (failed) caught++; else notCaught.push(name);
    }
    for (const [name, anchor, replacement] of INDEX_MUTANTS) {
      const n = idxSrc.split(anchor).length - 1;
      if (n !== 1) { console.error(`INDEX MUTANT ANCHOR NOT UNIQUE (${n}): ${name}`); process.exit(2); }
      const mutated = idxSrc.replace(anchor, replacement);
      if (mutated === idxSrc) { console.error(`INDEX MUTANT APPLIED NOTHING: ${name}`); process.exit(2); }
      if (wiringFindings(mutated, real).length) caught++; else notCaught.push(name);
    }
    console.log(`self-test: ${caught}/${MUTANTS.length + INDEX_MUTANTS.length} mutants caught; the real module ${fails.length ? 'FAILS' : 'passes'} its own checks`);
    for (const n of notCaught) console.error(`NOT CAUGHT: ${n}`);
    if (fails.length || notCaught.length) process.exit(1);
  } else {
    if (fails.length) { for (const f of fails) console.error(`FAIL ${f}`); process.exit(1); }
    console.log('soccer table checks: PASS');
  }
  console.log('coverage: real payloads checked for 5 of the 19 competitions the probe read (eng.1, eng.4, eng.trophy, uefa.champions, usa.1). The probe read tables for 14 and found none for 5 (eng.league_cup, eng.fa, three uefa qualifiers; asserted here by the non-table payload case and the plan). eng.2, eng.3, esp.1, ita.1, ger.1, fra.1, uefa.europa, uefa.europa.conf were read by the probe with the same entry shape and have no fixture here.');
}
