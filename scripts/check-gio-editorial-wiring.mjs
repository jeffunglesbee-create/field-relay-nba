#!/usr/bin/env node
/**
 * check-gio-editorial-wiring.mjs — what CC-CMD-2026-12-28-gio-editorial-wiring built, and what the owner ruled (2026-12-28):
 *   decision 1: the editorial block `gio_archive_editorial` may read at the two backfills ONLY (executeGameBriefBackfill, GET /backfill/game-briefs);
 *   decision 2: its priority stays last (35).
 * Before this, the block returned '' at all five assembleContext sites. This check holds the hand-over, the two refusals, the order, and the shooting rule.
 *
 *   W1  archiveGameFields hands over date, finalized_at and espn_event_id, and nothing else (not `id`: bracket_impact reads game.id as a World Cup trigger)
 *   W2  the object each backfill REALLY builds (its literal is read out of src/index.js and evaluated here), for a finalized row shaped as that backfill's
 *       SELECT returns it, comes back from assembleContext with the editorial packet in it
 *   W3  the same two objects for a row without finalized_at, or without espn_event_id, come back without it and the route looks the game up 0 times
 *   W4  no other source reads the three handed-over keys from the game object (dotted, bracket, destructured, aliased or spread), comments ignored
 *   W5  the block is registered once, last, for every sport: all registry priorities are numeric literals, parsed N of N, and it carries no `sports` filter
 *   W6  the call sites, comments ignored: the slate, the scoreboard probe and the GAME-COMPLETE whistle carry no final marker and no hand-over; the second
 *       backfill selects finalized_at from both tables UNDER AN ALIAS (so runQualityChain's `game.finalized_at` still reads nothing there: handing Dim 11 its
 *       fact is a scoring-era change, src/journalism-quality.js eras 7 and 8, and not this CC-CMD's); the probe's archive mode uses the same helper; every
 *       assembleContext( in the file is classified
 *   W7  the packet's own clauses print no shooting figure about THIS match: on a real capture whose facts DO carry shot counts, no packet line states one and
 *       the shot module's one-statement rule has nothing to see. NOT claimed: a stored recap quoted as a callback can carry a figure about an EARLIER match
 *       (6 of 2,219 live packets, 0.27%, measured 2026-12-28 by the review of this change); that path is not a second statement about this match's shooting.
 *
 * Usage:
 *   node scripts/check-gio-editorial-wiring.mjs
 *   node scripts/check-gio-editorial-wiring.mjs --mutate     every row broken on purpose, each break must turn the row it targets red (Rule 90)
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const HERE = fileURLToPath(import.meta.url);
const SRC_DIR = fileURLToPath(new URL('../src/', import.meta.url));
const CA_PATH = process.env.GIO_EDITORIAL_CA_MODULE || path.join(SRC_DIR, 'context-assembler.js');
const JOURN_PATH = process.env.GIO_EDITORIAL_JOURN_MODULE || path.join(SRC_DIR, 'gio-journalism.js');
const INDEX_PATH = process.env.GIO_EDITORIAL_INDEX_SRC || path.join(SRC_DIR, 'index.js');
const EXPECTED_ROWS = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7'];

const ca = await import(pathToFileURL(CA_PATH).href);
const journ = await import(pathToFileURL(JOURN_PATH).href);
const r2 = await import(pathToFileURL(path.join(SRC_DIR, 'gio-r2-depth.js')).href);
const { statesShooting } = await import(pathToFileURL(path.join(SRC_DIR, 'shot-figures.js')).href);
const { assembleContext, archiveGameFields } = ca;

// Comments are not code: a hand-over commented out must not count as one. Block comments only at a line start (a `/*` inside a string is not one),
// line comments only after whitespace (`https://` is not one).
const stripComments = (s) => s.replace(/(^|\n)[ \t]*\/\*[\s\S]*?\*\//g, '$1').replace(/(^|[ \t])\/\/.*$/gm, '$1');
const caCode = stripComments(readFileSync(CA_PATH, 'utf8'));
const indexCode = stripComments(readFileSync(INDEX_PATH, 'utf8'));

const rows = [];
const check = (id, desc, fn) => {
  try { fn(); rows.push({ id, desc, ok: true }); } catch (err) { rows.push({ id, desc, ok: false, error: err?.message || String(err) }); }
};
const checkAsync = async (id, desc, fn) => {
  try { await fn(); rows.push({ id, desc, ok: true }); } catch (err) { rows.push({ id, desc, ok: false, error: err?.message || String(err) }); }
};

// No network from a check: every source that fetches fails at once and answers '' (each source is its own try/catch in assembleContext).
const realFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error('offline: a check does not reach the network'); };

// A finalized archive row as regular_season_games serves it.
const FINAL_ROW = {
  id: 'nba_f', sport: 'nba', league: 'NBA', date: '2026-12-26', home: 'Boston Celtics', away: 'Brooklyn Nets', home_score: 115, away_score: 105,
  espn_event_id: '999', finalized_at: '2026-12-27 02:30:00', drama_peak: null, opening_odds: null, bsd_event_id: null,
};
// The row as each backfill's own query returns it: executeGameBriefBackfill is SELECT * (finalized_at under its own name); GET /backfill/game-briefs selects
// the column AS archive_finalized_at and has no finalized_at key.
const rowA = (over = {}) => ({ ...FINAL_ROW, ...over });
const rowB = (over = {}) => {
  const merged = { ...FINAL_ROW, ...over };
  const { finalized_at, ...rest } = merged;
  return { ...rest, archive_finalized_at: finalized_at, series_key: null, importance: null };
};
const fakeDb = (row, log) => ({
  prepare(sql) {
    // Other sources may read the archive too; only the route's own game lookup says the editorial block reached the database.
    if (sql.includes('WHERE (espn_event_id = ? OR id = ?)')) log.prepared++;
    return {
      bind() {
        return {
          async first() { return sql.includes('WHERE (espn_event_id = ? OR id = ?)') ? row : null; },
          async all() { return { results: [] }; },
        };
      },
    };
  },
});

// ── The two backfills' real call sites, read out of src/index.js ────────────────────────────────────────────────────────────────────────────────────
const CALL = /\bassembleContext\(env,\s*(\{|g,)/g;
const calls = [];
for (const m of indexCode.matchAll(CALL)) {
  const endMark = indexCode.indexOf('}, 600)', m.index);
  const objStart = m.index + 'assembleContext(env, '.length;
  const text = m[1] === '{' ? indexCode.slice(m.index, endMark + 7) : indexCode.slice(m.index, m.index + 40);
  const after = indexCode.slice(m.index, m.index + 1100);
  const name = m[1] === 'g,' ? 'probe-archive'
    : after.includes('[GAME-BRIEF-BACKFILL] sport context assembly failed') ? 'executeGameBriefBackfill'
    : after.includes('[BACKFILL-GAME-BRIEFS] sport context assembly failed') ? 'backfill/game-briefs'
    : text.includes('mlsHomeTeamId') ? 'slate-cycle'
    : text.includes('espnLeague: league,') ? 'probe-scoreboard'
    : text.includes('sourceId: gameId') ? 'game-complete'
    : 'UNCLASSIFIED';
  calls.push({ name, text, literal: m[1] === '{' ? indexCode.slice(objStart, endMark + 1) : null });
}
const callNamed = (n) => calls.find((c) => c.name === n);
// The literal, evaluated with the names the real code has in scope at that site.
const realGameObject = (name, game) => {
  const literal = callNamed(name)?.literal;
  assert.ok(literal, `${name}: call literal found in src/index.js`);
  const sport = game.sport, home = game.home, away = game.away, sportLabel = game.sport;
  // eslint-disable-next-line no-new-func
  return new Function('game', 'sport', 'home', 'away', 'sportLabel', 'archiveGameFields', `return (${literal});`)(game, sport, home, away, sportLabel, archiveGameFields);
};
const SITES = [['executeGameBriefBackfill', rowA], ['backfill/game-briefs', rowB]];

check('W1', 'archiveGameFields hands over exactly date, finalized_at and espn_event_id, and not id', () => {
  const got = archiveGameFields(FINAL_ROW);
  assert.deepEqual(got, { date: '2026-12-26', finalized_at: '2026-12-27 02:30:00', espn_event_id: '999' });
  assert.deepEqual(Object.keys(got).sort(), ['date', 'espn_event_id', 'finalized_at']);
  // The explicit form, for a row that carries the column under another name.
  assert.equal(archiveGameFields({ ...FINAL_ROW, finalized_at: undefined }, 'x').finalized_at, 'x');
});

await checkAsync('W2', 'each backfill\'s real game object, for a finalized row as its query returns it, gets the editorial packet from assembleContext', async () => {
  for (const [name, mk] of SITES) {
    const log = { prepared: 0 };
    const out = await assembleContext({ ARCHIVE_DB: fakeDb(FINAL_ROW, log) }, realGameObject(name, mk()), 600);
    assert.ok(out.includes('[GIO ARCHIVE EDITORIAL BRIEF'), `${name}: packet missing from ${JSON.stringify(out.slice(0, 100))}`);
    assert.ok(log.prepared >= 1, `${name}: the route looked the game up`);
  }
  // The control: the object the five sites built BEFORE this change (no hand-over) gets nothing and reads nothing.
  const none = { prepared: 0 };
  const before = await assembleContext({ ARCHIVE_DB: fakeDb(FINAL_ROW, none) },
    { sport: 'nba', home: FINAL_ROW.home, away: FINAL_ROW.away, homeAbbr: '', awayAbbr: '', sourceId: '999', league: 'NBA', espnLeague: null }, 600);
  assert.equal(before.includes('[GIO ARCHIVE EDITORIAL BRIEF'), false);
  assert.equal(none.prepared, 0, 'no hand-over, no game lookup');
});

await checkAsync('W3', 'the same two objects, for a row without finalized_at or without espn_event_id, get no packet and the route looks the game up 0 times', async () => {
  for (const [name, mk] of SITES) {
    for (const [label, over] of [
      ['no finalized_at', { finalized_at: null }],
      ['no espn_event_id (a postseason MLS row)', { espn_event_id: null }],
    ]) {
      const log = { prepared: 0 };
      const out = await assembleContext({ ARCHIVE_DB: fakeDb(FINAL_ROW, log) }, realGameObject(name, mk(over)), 600);
      assert.equal(out.includes('[GIO ARCHIVE EDITORIAL BRIEF'), false, `${name} ${label}`);
      assert.equal(log.prepared, 0, `${name} ${label}: the route looked the game up`);
    }
  }
});

check('W4', 'no source other than the editorial block reads date, finalized_at or espn_event_id from the game object, in any spelling', () => {
  const a = caCode.indexOf('async function buildGioArchiveEditorialContext');
  const b = caCode.indexOf('function archiveGameFields');
  assert.ok(a > 0 && b > 0, 'both anchors found');
  const withoutMine = caCode.slice(0, a) + caCode.slice(caCode.indexOf('\n}\n', a) + 3);
  const outside = withoutMine.slice(0, withoutMine.indexOf('function archiveGameFields')) + withoutMine.slice(withoutMine.indexOf('\n}\n', withoutMine.indexOf('function archiveGameFields')) + 3);
  const SPELLINGS = [
    /\bgame\??\.(date|gameDate|finalized_at|espn_event_id)\b/,   // dotted
    /\bgame\s*\??\.?\s*\[/,                                         // bracket
    /\.\.\.\s*game\b/,                                              // spread
    /\b(const|let|var)\s+\w+\s*=\s*game\s*[;,]|\b\w+\s*=\s*game\s*;/,       // aliased (passing it whole to a builder is how every source is called, and is not a read)
    /\}\s*=\s*game\b/,                                              // destructured
    /Object\.(keys|entries|assign|values)\(\s*game\b/,
    /JSON\.stringify\(\s*game\b/,
  ];
  for (const re of SPELLINGS) assert.equal(re.test(outside), false, `another source reads the game object in a way ${re} matches`);
});

check('W5', 'gio_archive_editorial is registered once, last, for every sport; every registry priority is a numeric literal', () => {
  const start = caCode.indexOf('const CONTEXT_SOURCES = [');
  const end = caCode.indexOf('\n];', start);
  assert.ok(start > 0 && end > start, 'registry found');
  const reg = caCode.slice(start, end);
  const tokens = [...reg.matchAll(/\bpriority:\s*([^,\n}]+)/g)].map((m) => m[1].trim());
  assert.ok(tokens.every((t) => /^\d+(\.\d+)?$/.test(t)), `a priority is not a numeric literal: ${tokens.filter((t) => !/^\d+(\.\d+)?$/.test(t))}`);
  const pairs = [...reg.matchAll(/\bid:\s*'([^']+)',\s*priority:\s*([0-9.]+)/g)].map((m) => [m[1], Number(m[2])]);
  assert.equal(pairs.length, tokens.length, `parsed ${pairs.length} id+priority pairs of ${tokens.length} priorities`);
  const mine = pairs.filter(([id]) => id === 'gio_archive_editorial');
  assert.equal(mine.length, 1, `the block is registered ${mine.length} times`);
  const others = pairs.filter(([id]) => id !== 'gio_archive_editorial');
  assert.ok(others.length >= 10, `only ${others.length} other sources parsed`);
  assert.ok(others.every(([, p]) => mine[0][1] > p), `not last: ${JSON.stringify(others.filter(([, p]) => p >= mine[0][1]))}`);
  const entry = reg.slice(reg.indexOf("id: 'gio_archive_editorial'"), reg.indexOf('}', reg.indexOf("id: 'gio_archive_editorial'")));
  assert.equal(/\bsports\s*:/.test(entry), false, 'the block carries a sports filter');
  console.log(`  W5 coverage: parsed ${pairs.length} of ${tokens.length} registry priorities; editorial ${mine[0][1]}, highest other ${Math.max(...others.map(([, p]) => p))}`);
});

check('W6', 'the call sites: only the two backfills hand over; the second selects finalized_at under an alias; the probe uses the helper; every call is classified', () => {
  const names = calls.map((c) => c.name).sort();
  assert.deepEqual(names, ['backfill/game-briefs', 'executeGameBriefBackfill', 'game-complete', 'probe-archive', 'probe-scoreboard', 'slate-cycle'], `call sites: ${names}`);
  const total = (indexCode.match(/\bassembleContext\(/g) || []).length;
  assert.equal(calls.length, total, `${calls.length} classified of ${total} assembleContext( calls`);
  for (const n of ['slate-cycle', 'probe-scoreboard', 'game-complete']) {
    const hit = callNamed(n).text.match(/\b(finalized_at|isFinal|archiveGameFields|espn_event_id|espnEventId|gameDate)\b|\bstate\s*:/);
    assert.equal(hit, null, `${n} carries ${hit && hit[0]} (owner: backfills only)`);
  }
  for (const n of ['executeGameBriefBackfill', 'backfill/game-briefs']) assert.ok(/\.\.\.archiveGameFields\(/.test(callNamed(n).text), `${n} spreads the helper at the top level`);
  const g = indexCode.slice(indexCode.indexOf("const g = {\n                  sport: row.sport || 'sport'"), indexCode.indexOf('const assembled = await assembleContext(env, g, 600)'));
  assert.ok(/\.\.\.archiveGameFields\(row\)/.test(g), 'the probe archive mode builds its game with archiveGameFields');
  const selects = [...indexCode.matchAll(/SELECT g\.id, g\.date, g\.sport[\s\S]*?FROM (regular_season_games|postseason_games) g/g)];
  assert.equal(selects.length, 2, `BACKFILL-GAME-BRIEFS selects: ${selects.length}`);
  for (const s of selects) {
    assert.ok(/g\.finalized_at AS archive_finalized_at/.test(s[0]), `${s[1]} select carries finalized_at AS archive_finalized_at`);
    assert.equal(/g\.finalized_at(?!\s+AS archive_finalized_at)/.test(s[0]), false, `${s[1]} select also carries a bare finalized_at (it would reach runQualityChain and move scores)`);
  }
  assert.equal((indexCode.match(/archiveGameFields\(/g) || []).length, 3, 'archiveGameFields( is called at exactly three places');
  console.log(`  W6 coverage: ${calls.length} of ${total} assembleContext calls classified`);
});

await checkAsync('W7', 'the packet\'s own clauses print no shooting figure about this match, on a capture whose facts carry shot counts', async () => {
  const PROCESS_CASES = JSON.parse(readFileSync(fileURLToPath(new URL('../outbox/fixture-bsd-process-cases-2026-12-27.json', import.meta.url)), 'utf8')).cases;
  const c = PROCESS_CASES.shots_only_loser_ahead_on_xg; // Lyon 1-2 Marseille, 27 shots to 6: the shot module says the count is worth stating
  const game = { id: c.d1_id, sport: 'Ligue 1', league: 'Ligue 1', date: c.date, home: c.home, away: c.away, home_score: c.home_score, away_score: c.away_score, finalized_at: `${c.date} 20:00:00`, espn_event_id: '1', bsd_event_id: '1' };
  const process = r2.analyzeSoccerProcessFromR2({ game, statsBody: c.stats, fetchedAt: '2026-12-27T06:00:00Z', copyFinal: true });
  assert.equal(process.status, 'found');
  const doc = journ.assembleGioJournalism({ game, peers: [], priorBriefs: [], r2Enrichment: { process, actorMemory: [] }, assembledAt: '2026-12-27T06:00:00Z' });
  // The precondition, so the row cannot pass for want of a count to find: the receipt facts DO state shot counts.
  const factTexts = (doc.brief?.clauses || []).flatMap((cl) => (cl.receipt?.facts || []).map((f) => String(f.statement)));
  assert.ok(factTexts.some((t) => /\b\d+ shots\b/.test(t)), `no fact states a shot count: ${JSON.stringify(factTexts)}`);
  const packet = journ.formatEditorialPromptPacket(doc);
  assert.ok(packet.includes('[GIO ARCHIVE EDITORIAL BRIEF'), 'a packet was formatted');
  assert.ok(packet.includes('took the points on the smaller share of the shots'), 'the process clause is in the packet');
  // A figure in any of the shapes src/shot-figures.js itself writes: "27 shots", "5 on target", "shots 27-6, on target 9-2", "shots on goal", xG.
  const FIGURE = /\b\d+\s+(shots?|on target)\b|\bshots?\s+\d+\s*[-–]\s*\d+|\bon target\s+\d|\bshots on goal\b|\bxG\b/i;
  assert.equal(FIGURE.test(packet), false, `a shooting figure reached the packet: ${packet}`);
  assert.equal(statesShooting(packet), false);
});

globalThis.fetch = realFetch;

assert.deepEqual(rows.map((r) => r.id), EXPECTED_ROWS, `rows run: ${rows.map((r) => r.id)} (expected ${EXPECTED_ROWS})`);
const failed = rows.filter((r) => !r.ok);
for (const r of failed) console.error(`FAIL ${r.id}: ${r.desc} — ${r.error}`);
if (failed.length) process.exit(1);

if (!process.argv.includes('--mutate')) {
  console.log(`check-gio-editorial-wiring: ${rows.length} of ${EXPECTED_ROWS.length} rows passed (${rows.map((r) => r.id).join(' ')})`);
  process.exit(0);
}

// ── Mutation checks (Rule 90): each is applied to a copy, its anchor must be unique, and the row it targets must go red ──
const A_SPREAD = '        ...archiveGameFields(game),            // feeds gio_archive_editorial: a row is final only by its own finalized_at\n';
const B_SPREAD_CALL = '...archiveGameFields(game, game.archive_finalized_at),';
const REG_ALIAS = 'g.venue, g.espn_event_id, g.finalized_at AS archive_finalized_at,\n                           NULL as series_key';
const POST_ALIAS = 'g.venue, g.espn_event_id, g.finalized_at AS archive_finalized_at,\n                           g.series_key';
const MUTATIONS = [
  // [name, file, anchor, replacement, the row that must be among those that go red]
  ['M1 the hand-over drops finalized_at', 'ca', 'finalized_at: finalizedAt, espn_event_id: row.espn_event_id };', 'espn_event_id: row.espn_event_id };', 'W1'],
  ['M2 the hand-over drops espn_event_id', 'ca', 'finalized_at: finalizedAt, espn_event_id: row.espn_event_id };', 'finalized_at: finalizedAt };', 'W1'],
  ['M3 the hand-over drops date', 'ca', 'return { date: row.date, finalized_at', 'return { finalized_at', 'W1'],
  ['M4 the hand-over also passes id (a World Cup trigger for bracket_impact)', 'ca', 'return { date: row.date,', 'return { id: row.id, date: row.date,', 'W1'],
  ['M5 the hand-over ignores the explicit finalizedAt (the second backfill\'s alias)', 'ca', 'finalized_at: finalizedAt, espn_event_id', 'finalized_at: row.finalized_at, espn_event_id', 'W2'],
  ['M6 the guard treats every game as final', 'ca', '|| Boolean(game.finalized_at);', '|| true;', 'W3'],
  ['M7 the editorial block moves ahead of the priority 7 and 8 sources', 'ca', "id: 'gio_archive_editorial',\n      priority: 35,", "id: 'gio_archive_editorial',\n      priority: 6,", 'W5'],
  ['M8 another source starts reading date from the game object', 'ca', 'const triggeredBy = game.triggeredBy || game.gameId || game.id;', 'const triggeredBy = game.triggeredBy || game.gameId || game.id || game.date;', 'W4'],
  ['M9 another source reads finalized_at through bracket access', 'ca', 'const triggeredBy = game.triggeredBy || game.gameId || game.id;', "const triggeredBy = game.triggeredBy || game.gameId || game.id || game['finalized_at'];", 'W4'],
  ['M10 another source copies the whole game object', 'ca', 'const triggeredBy = game.triggeredBy || game.gameId || game.id;', 'const triggeredBy = game.triggeredBy || game.gameId || game.id; const _copy = { ...game };', 'W4'],
  ['M11 the builder returns nothing', 'ca', 'return formatEditorialPromptPacket(doc);', "return '';", 'W2'],
  ['M12 the block gets a sports filter', 'ca', '      builder: buildGioArchiveEditorialContext,\n    },', "      builder: buildGioArchiveEditorialContext,\n      sports: ['mlb'],\n    },", 'W5'],
  ['M13 another source gets a computed priority above the block', 'ca', "{ id: 'team_form', priority: 9, budget: 200,", "{ id: 'team_form', priority: 9 + 40, budget: 200,", 'W5'],
  ['M14 the block is registered a second time', 'ca', '      builder: buildGioArchiveEditorialContext,\n    },\n];', "      builder: buildGioArchiveEditorialContext,\n    },\n    { id: 'gio_archive_editorial', priority: 1, budget: 240, builder: buildGioArchiveEditorialContext },\n];", 'W5'],
  ['M15 the packet prints each clause\'s receipt facts (and their shot counts)', 'journ', 'lines.push(`- [${c.role} | ${c.receipt.claimKind}] ${c.text}`);', 'lines.push(`- [${c.role} | ${c.receipt.claimKind}] ${c.text} (${c.receipt.facts.map((f) => f.statement).join("; ")})`);', 'W7'],
  ['M16 GAME-BRIEF-BACKFILL stops handing the fields over', 'index', A_SPREAD, '', 'W2'],
  ['M17 GAME-BRIEF-BACKFILL\'s hand-over is commented out', 'index', A_SPREAD, A_SPREAD.replace('...archiveGameFields', '// ...archiveGameFields'), 'W2'],
  ['M18 BACKFILL-GAME-BRIEFS stops handing the fields over', 'index', `                                ${B_SPREAD_CALL}  // feeds gio_archive_editorial (the column is selected below under its own name)\n`, '', 'W2'],
  ['M19 BACKFILL-GAME-BRIEFS nests the hand-over under a key', 'index', B_SPREAD_CALL, 'archive: archiveGameFields(game, game.archive_finalized_at),', 'W2'],
  ['M20 BACKFILL-GAME-BRIEFS hands over without the alias', 'index', B_SPREAD_CALL, '...archiveGameFields(game),', 'W2'],
  ['M21 the GAME-COMPLETE whistle is widened with a hand-over', 'index', 'sourceId: gameId,       // feeds match_events + espn_summary\n', 'sourceId: gameId,       // feeds match_events + espn_summary\n                                ...archiveGameFields({}),\n', 'W6'],
  ['M22 the GAME-COMPLETE whistle is widened with a final marker', 'index', 'sourceId: gameId,       // feeds match_events + espn_summary\n', 'sourceId: gameId,       // feeds match_events + espn_summary\n                                isFinal: true,\n', 'W6'],
  ['M23 the 15-minute slate is widened to hand the fields over', 'index', 'mlsHomeTeamId: m.mlsHomeTeamId || null,  // feeds buildSoccerSeasonFormContext', 'mlsHomeTeamId: m.mlsHomeTeamId || null, ...archiveGameFields(m),  // feeds buildSoccerSeasonFormContext', 'W6'],
  ['M24 BACKFILL-GAME-BRIEFS stops selecting the column from regular_season_games', 'index', REG_ALIAS, 'g.venue, g.espn_event_id,\n                           NULL as series_key', 'W6'],
  ['M25 BACKFILL-GAME-BRIEFS stops selecting the column from postseason_games', 'index', POST_ALIAS, 'g.venue, g.espn_event_id,\n                           g.series_key', 'W6'],
  ['M26 BACKFILL-GAME-BRIEFS selects the column without the alias (scores move)', 'index', REG_ALIAS, 'g.venue, g.espn_event_id, g.finalized_at,\n                           NULL as series_key', 'W6'],
  ['M27 the probe archive mode stops using the helper', 'index', '                  ...archiveGameFields(row),\n', '', 'W6'],
];

const FILES = { ca: [CA_PATH, 'GIO_EDITORIAL_CA_MODULE'], journ: [JOURN_PATH, 'GIO_EDITORIAL_JOURN_MODULE'], index: [INDEX_PATH, 'GIO_EDITORIAL_INDEX_SRC'] };
let caught = 0;
for (const [name, key, from, to, expectRow] of MUTATIONS) {
  const [file, envName] = FILES[key];
  const text = readFileSync(file, 'utf8');
  const occurrences = text.split(from).length - 1;
  assert.equal(occurrences, 1, `mutation anchor must appear once (found ${occurrences}): ${name}`);
  const tmp = path.join(path.dirname(file), `.gio-editorial-mutant-${key}-${Date.now()}${path.extname(file)}`);
  const mutated = text.replace(from, () => to);
  assert.notEqual(mutated, text, `mutation was not applied: ${name}`);
  writeFileSync(tmp, mutated, 'utf8');
  try {
    const res = spawnSync(process.execPath, [HERE], { env: { ...process.env, [envName]: tmp }, encoding: 'utf8' });
    if (res.status === 0) { console.error(`MUTANT SURVIVED: ${name}`); process.exitCode = 1; break; }
    // Red for the right reason: a mutant that broke the import or the syntax would turn every row red and prove nothing about the row it targets.
    const redRows = [...String(res.stderr).matchAll(/^FAIL (W\d+):/gm)].map((m) => m[1]);
    if (!redRows.includes(expectRow)) { console.error(`MUTANT CAUGHT FOR THE WRONG REASON: ${name} (expected ${expectRow}, red rows: ${redRows.join(',') || 'none'}; stderr: ${String(res.stderr).slice(0, 300)})`); process.exitCode = 1; break; }
    console.log(`  ${name}: red in ${redRows.join(', ')}`);
    caught++;
  } finally { unlinkSync(tmp); }
}
console.log(`check-gio-editorial-wiring --mutate: ${caught} of ${MUTATIONS.length} mutants caught`);
if (caught !== MUTATIONS.length) process.exit(1);
