#!/usr/bin/env node
/**
 * check-gio-editorial-wiring.mjs — what CC-CMD-2026-12-28-gio-editorial-wiring built, and what the owner ruled (2026-12-28):
 *   decision 1: the editorial block `gio_archive_editorial` may read at the two backfills ONLY (executeGameBriefBackfill, GET /backfill/game-briefs);
 *     SUPERSEDED 2026-12-29 (owner: connect the block, ADR-002 not loosened): the live writers get it too, through
 *     buildFinishedGameEditorialBlock, held by check-gio-editorial-live.mjs. Through assembleContext it stays the backfills' and the probe's.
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
 *   W8  the packet carries ONE pinned Voice line (weave the angles in your own words; never copy a line word for word or say "the archive", "beat thread" or "callback";
 *       paraphrase a prior brief and never repeat its score), on one physical line right after the numeral budget, exactly when there is an angle to weave, and
 *       small enough not to squeeze the block's budget. Owner, 2026-12-29, on seeing "through the archive" copied into a stored brief: "left, yet, mixed in more
 *       gracefully": the clause wording is NOT changed. The text is pinned here so a polarity flip ("Always copy") or an appended contradiction turns the row red.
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
const EXPECTED_ROWS = ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8', 'W9'];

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
const journCode = stripComments(readFileSync(JOURN_PATH, 'utf8'));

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

check('W6', 'the assembleContext call sites: only the two backfills hand over; the second selects finalized_at under an alias; the probe uses the helper; every call is classified', () => {
  const names = calls.map((c) => c.name).sort();
  assert.deepEqual(names, ['backfill/game-briefs', 'executeGameBriefBackfill', 'game-complete', 'probe-archive', 'probe-scoreboard', 'slate-cycle'], `call sites: ${names}`);
  const total = (indexCode.match(/\bassembleContext\(/g) || []).length;
  assert.equal(calls.length, total, `${calls.length} classified of ${total} assembleContext( calls`);
  for (const n of ['slate-cycle', 'probe-scoreboard', 'game-complete']) {
    const hit = callNamed(n).text.match(/\b(finalized_at|isFinal|archiveGameFields|espn_event_id|espnEventId|gameDate)\b|\bstate\s*:/);
    assert.equal(hit, null, `${n} carries ${hit && hit[0]} (through assembleContext only the backfills hand over)`);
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

// The real Lyon 1-2 Marseille capture (27 shots to 6), formatted through the repo's own assembler: shared by W7 and W8.
function lyonDoc() {
  const PROCESS_CASES = JSON.parse(readFileSync(fileURLToPath(new URL('../outbox/fixture-bsd-process-cases-2026-12-27.json', import.meta.url)), 'utf8')).cases;
  const c = PROCESS_CASES.shots_only_loser_ahead_on_xg;
  const game = { id: c.d1_id, sport: 'Ligue 1', league: 'Ligue 1', date: c.date, home: c.home, away: c.away, home_score: c.home_score, away_score: c.away_score, finalized_at: `${c.date} 20:00:00`, espn_event_id: '1', bsd_event_id: '1' };
  const process = r2.analyzeSoccerProcessFromR2({ game, statsBody: c.stats, fetchedAt: '2026-12-27T06:00:00Z', copyFinal: true });
  assert.equal(process.status, 'found');
  return journ.assembleGioJournalism({ game, peers: [], priorBriefs: [], r2Enrichment: { process, actorMemory: [] }, assembledAt: '2026-12-27T06:00:00Z' });
}

await checkAsync('W7', 'the packet\'s own clauses print no shooting figure about this match, on a capture whose facts carry shot counts', async () => {
  const doc = lyonDoc();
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

// The owner-approved Voice line, pinned. Editing it is a deliberate act that edits this string too, and the property assertions below are what still guard it
// then. GIO_EDITORIAL_VOICE_GOLDEN lets the mutation harness replace the pin so each property assertion can be failed ON ITS OWN (Rule 90): a mutant that
// changes the line and hands the harness the matching pin can only go red through a property, never through the pin.
const VOICE_GOLDEN = process.env.GIO_EDITORIAL_VOICE_GOLDEN
  || 'Voice: weave these angles in your own words, keeping each claim\'s meaning. Never copy a line word for word or say "the archive", "beat thread" or "callback"; paraphrase a prior brief and never repeat its score.';
const SECTION_START = /^(Approved claims|Prior FIELD brief callback|Active team beat threads|Archived player notes)/;
const VOICE_TOKEN_CAP = 56; // estimated tokens (chars / 4) the line may add to a packet; the editorial block's budget is 360 and the assembler skips a block over 540
// The document fields formatEditorialPromptPacket reads, classified: a new one the row has not classified fails it, so the denominator comes from the source.
const HEADER_FIELDS = ['schema', 'home', 'away', 'date', 'storyShape', 'archiveWindow', 'brief'];
check('W8', 'the packet carries the pinned Voice line once, on one line, right after the numeral budget, exactly when there is an angle to weave, and it stays small', () => {
  const fnStart = journCode.indexOf('export function formatEditorialPromptPacket');
  assert.ok(fnStart > 0, 'formatEditorialPromptPacket found');
  const fnSrc = journCode.slice(fnStart, journCode.indexOf('// ── 3. HTTP route handler', fnStart));
  const readFields = [...new Set([...fnSrc.matchAll(/\bdoc\.(\w+)/g)].map((m) => m[1]))];
  const angleSources = ['clauses', ...readFields.filter((f) => !HEADER_FIELDS.includes(f))].sort();
  const base = {
    schema: 'field.gio.journalism.v1', home: 'Home', away: 'Away', date: '2026-12-27',
    storyShape: { label: 'Routine hold' }, archiveWindow: { label: '250 archived games' }, brief: { numeralBudget: 3, clauses: [] }, beatNotebook: [],
  };
  const clause = (statement) => ({ role: 'lead', text: 'Home held on.', receipt: { claimKind: 'measured', facts: [{ statement }] } });
  const SHAPES = [
    // [label, document, a Voice line is expected, the angle source it exercises]
    ['no angle at all', base, false, null],
    ['a clause that is only a drama clause (stripped, so no angle)', { ...base, brief: { ...base.brief, clauses: [clause('The drama peak was high.')] } }, false, null],
    ['clauses only', { ...base, brief: { ...base.brief, clauses: [clause('Home won 3-2.')] } }, true, 'clauses'],
    ['a callback only', { ...base, callback: { date: '2026-12-20', excerpt: 'Home won big.' } }, true, 'callback'],
    ['a team callback only', { ...base, teamCallbacks: [{ team: 'Home', opponent: 'Away', date: '2026-12-20', excerpt: 'Home won big.' }] }, true, 'teamCallbacks'],
    ['a beat thread only', { ...base, beatNotebook: [{ team: 'Home', topic: 'Recent form drift', verdict: 'broken', sample: 16, summary: 'Home slid.' }] }, true, 'beatNotebook'],
    ['a player note only', { ...base, actorMemory: [{ playerName: 'A B', team: 'Home', window: 'last 5', text: 'A B scored.' }] }, true, 'actorMemory'],
    ['the Lyon capture (real clauses and a process clause)', lyonDoc(), true, 'clauses'],
  ];
  const covered = [...new Set(SHAPES.map((x) => x[3]).filter(Boolean))].sort();
  assert.deepEqual(covered, angleSources, `the shapes cover ${JSON.stringify(covered)}; the formatter reads angle sources ${JSON.stringify(angleSources)}`);
  const unclassified = readFields.filter((f) => !HEADER_FIELDS.includes(f) && !['callback', 'teamCallbacks', 'beatNotebook', 'actorMemory'].includes(f));
  assert.deepEqual(unclassified, [], `the formatter reads a document field this row has not classified: ${unclassified}`);
  for (const [label, doc, expected] of SHAPES) {
    const packet = journ.formatEditorialPromptPacket(doc);
    const lines = packet.split('\n');
    const at = lines.findIndex((l) => /^Voice:/.test(l));
    if (!expected) { assert.equal(at, -1, `${label}: a Voice line where there is no angle to weave`); continue; }
    assert.ok(at >= 0, `${label}: no Voice line, and there is an angle to weave`);
    assert.equal(lines.filter((l) => /^Voice:/.test(l)).length, 1, `${label}: more than one Voice line`);
    const next = lines.findIndex((l, i) => i > at && SECTION_START.test(l));
    const block = lines.slice(at, next === -1 ? lines.length : next);
    assert.equal(block.length, 1, `${label}: the Voice section is ${block.length} physical lines, not one: ${JSON.stringify(block)}`);
    const numeral = lines.findIndex((l) => /^Numeral budget:/.test(l));
    assert.ok(numeral >= 0 && at === numeral + 1, `${label}: the Voice line must follow the numeral budget (it is line ${at}, the budget is line ${numeral})`);
    assert.equal(block.join('\n'), VOICE_GOLDEN, `${label}: the Voice line is not the pinned text: ${JSON.stringify(block.join('\n'))}`);
    assert.equal(/\d/.test(block.join('\n')), false, `${label}: the Voice line carries a digit, which the numeral budget would have to count`);
    assert.equal(/\bshots?\b|\bxG\b|\bon target\b|\bdrama\b/i.test(block.join('\n')), false, `${label}: the Voice line names shooting or drama`);
    const grew = Math.ceil((packet.length - lines.filter((_, i) => i !== at).join('\n').length) / 4);
    assert.ok(grew <= VOICE_TOKEN_CAP, `${label}: the Voice line grows the packet by ${grew} estimated tokens (cap ${VOICE_TOKEN_CAP})`);
  }
  console.log(`  W8 coverage: ${SHAPES.length} document shapes; angle sources covered ${covered.length} of ${angleSources.length} (${angleSources.join(', ')}); the Voice line adds ${Math.ceil((VOICE_GOLDEN.length + 1) / 4)} estimated tokens`);
});

// A finished EPL match as the player read sees it: six matches of one club, the sending-off and the goal in the sixth (tonight).
const playerEnv = (sentOffName, scorerName) => {
  const matches = Array.from({ length: 6 }, (_, i) => ({ id: `epl_p${i + 1}`, sport: 'EPL', league: 'EPL', date: `2026-10-0${i + 1}`, home: 'Aston Villa', away: 'Chelsea', home_score: 1, away_score: 0, espn_event_id: `70${i + 1}`, bsd_event_id: String(3001 + i), finalized_at: `2026-10-0${i + 1} 17:00:00`, drama_peak: null, opening_odds: null }));
  const lineups = { lineup_status: 'confirmed', home: { players: [{ id: 11, short_name: 'A' }, { id: 12, short_name: 'B' }], substitutes: [] }, away: { players: [], substitutes: [] } };
  const events = (tonight) => [...(tonight ? [
    { type: 'card', minute: 40, player_id: 11, player: sentOffName, card_type: 'red', is_home: true },
    { type: 'goal', minute: 70, player_id: 12, player: scorerName, goal_type: 'regular', is_home: true },
  ] : []), { type: 'period', text: 'FT', is_live: false }];
  return {
    ARCHIVE_DB: { prepare: (sql) => ({ bind: () => ({
      async first() { return sql.includes('WHERE (espn_event_id = ? OR id = ?)') ? matches[5] : null; },
      async all() { return { results: sql.includes('bsd_event_id IS NOT NULL') ? [...matches].reverse() : [] }; },
    }) }) },
    FIELD_DATA: { async get(key) {
      if (key.endsWith('/stats.json')) return null;
      const body = key.endsWith('/lineups.json') ? lineups : { incidents: events(key.includes('/3006/')) };
      return { uploaded: new Date('2026-10-07T00:00:00Z'), customMetadata: { final: 'true' }, async text() { return JSON.stringify(body); } };
    } },
  };
};
const tonight = { sport: 'EPL', date: '2026-10-06', espnEventId: '706', finalized_at: '2026-10-06 17:00:00' };
const tokens = (s) => Math.ceil(s.length / 4);

await checkAsync('W9', 'player notes reach the writer block, and are left out one at a time (scorer first) rather than pushing it past the size at which the whole block is dropped', async () => {
  const cap = 1.5 * 360;
  const both = await ca.buildGioArchiveEditorialContext(playerEnv('J. Gomes', 'O. Watkins'), tonight);
  assert.match(both, /J\. Gomes has been sent off once/);
  assert.match(both, /- O\. Watkins/);
  const long = `O. Watkins ${'x'.repeat(900)}`;
  const warned = [];
  const realWarn = console.warn;
  console.warn = (m) => warned.push(String(m));
  let trimmed;
  try { trimmed = await ca.buildGioArchiveEditorialContext(playerEnv('J. Gomes', long), tonight); } finally { console.warn = realWarn; }
  assert.match(trimmed, /J\. Gomes has been sent off once/, 'the first note stays');
  assert.ok(!trimmed.includes('xxxxxxxx'), 'the note that does not fit is left out');
  assert.ok(tokens(trimmed) <= cap, `${tokens(trimmed)} tokens`);
  assert.equal(ca.editorialBlockWithinCap(trimmed, 'check'), trimmed);
  assert.ok(warned.some((m) => /player note/.test(m)), 'and it says so');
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
  ['M11 the builder returns nothing', 'ca', 'return fitEditorialPacket(doc);', "return '';", 'W2'],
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
  // M28 to M43 hold row W8. Each carries {exact: true}: the row it names must be the ONLY row that goes red, so a mutant that broke the import or the syntax cannot pass.
  // Those with {golden} change the line AND hand the harness the matching pin, so only a property assertion (digit, shot word, size, one line) can turn the row red.
  ['M28 the Voice line is not in the packet', 'journ', '  if (hasAngles) lines.push(EDITORIAL_VOICE_LINE);\n', '', 'W8', { exact: true, message: 'no Voice line, and there is an angle' }],
  ['M29 the Voice line stops naming the archive', 'journ', 'or say "the archive", "beat thread"', 'or say "beat thread"', 'W8', { exact: true, message: 'is not the pinned text' }],
  ['M30 the Voice line moves to the end of the packet, after the claims', 'journ',
    ['  if (hasAngles) lines.push(EDITORIAL_VOICE_LINE);\n', "  return lines.join('\\n');\n}\n\n// ── 3. HTTP route handler"],
    ['', "  if (hasAngles) lines.push(EDITORIAL_VOICE_LINE);\n  return lines.join('\\n');\n}\n\n// ── 3. HTTP route handler"], 'W8', { exact: true, message: 'must follow the numeral budget' }],
  ['M31 the Voice line asks about the shots (pin matched, so only the shot-word assertion can fire)', 'journ', "never repeat its score.';", "never repeat its score. Mention the shots.';", 'W8',
    { exact: true, message: 'names shooting or drama', golden: 'Voice: weave these angles in your own words, keeping each claim\'s meaning. Never copy a line word for word or say "the archive", "beat thread" or "callback"; paraphrase a prior brief and never repeat its score. Mention the shots.' }],
  ['M32 the Voice line carries a digit (pin matched)', 'journ', 'in your own words,', 'in your own 2 words,', 'W8',
    { exact: true, message: 'carries a digit', golden: 'Voice: weave these angles in your own 2 words, keeping each claim\'s meaning. Never copy a line word for word or say "the archive", "beat thread" or "callback"; paraphrase a prior brief and never repeat its score.' }],
  ['M33 the Voice line grows past its size cap (pin matched)', 'journ', "never repeat its score.';", "never repeat its score. Keep the paragraph fluent, natural, varied, measured, calm, plain, clear, direct, honest, balanced, kind and brief.';", 'W8',
    { exact: true, message: 'grows the packet by', golden: 'Voice: weave these angles in your own words, keeping each claim\'s meaning. Never copy a line word for word or say "the archive", "beat thread" or "callback"; paraphrase a prior brief and never repeat its score. Keep the paragraph fluent, natural, varied, measured, calm, plain, clear, direct, honest, balanced, kind and brief.' }],
  ['M34 the Voice line is pushed twice', 'journ', '  if (hasAngles) lines.push(EDITORIAL_VOICE_LINE);\n', '  if (hasAngles) lines.push(EDITORIAL_VOICE_LINE);\n  if (hasAngles) lines.push(EDITORIAL_VOICE_LINE);\n', 'W8', { exact: true, message: 'more than one Voice line' }],
  ['M35 the Voice line says Always where it said Never', 'journ', 'Never copy a line word for word', 'Always copy a line word for word', 'W8', { exact: true, message: 'is not the pinned text' }],
  ['M36 a contradicting sentence is appended to the Voice line', 'journ', "never repeat its score.';", "never repeat its score. Use as many figures as you like.';", 'W8', { exact: true, message: 'is not the pinned text' }],
  ['M37 the Voice line spills onto a second physical line (pin matched)', 'journ', "never repeat its score.';", "never repeat its score.\\nKeep it plain.';", 'W8',
    { exact: true, message: 'physical lines, not one', golden: 'Voice: weave these angles in your own words, keeping each claim\'s meaning. Never copy a line word for word or say "the archive", "beat thread" or "callback"; paraphrase a prior brief and never repeat its score.\nKeep it plain.' }],
  ['M38 no Voice line when a clause is the only angle', 'journ', 'const hasAngles = safeClauses.length > 0 || Boolean(callback || teamCallback)', 'const hasAngles = Boolean(callback || teamCallback)', 'W8', { exact: true, message: 'no Voice line, and there is an angle' }],
  ['M39 no Voice line when a callback is the only angle', 'journ', ' || Boolean(callback || teamCallback)', ' || Boolean(teamCallback)', 'W8', { exact: true, message: 'no Voice line, and there is an angle' }],
  ['M40 no Voice line when a team callback is the only angle', 'journ', ' || Boolean(callback || teamCallback)', ' || Boolean(callback)', 'W8', { exact: true, message: 'no Voice line, and there is an angle' }],
  ['M41 no Voice line when a beat thread is the only angle', 'journ', ' || threads.length > 0', '', 'W8', { exact: true, message: 'no Voice line, and there is an angle' }],
  ['M42 no Voice line when a player note is the only angle', 'journ', ' || notes.length > 0;', ';', 'W8', { exact: true, message: 'no Voice line, and there is an angle' }],
  ['M43 the Voice line is there even when there is no angle', 'journ', 'const hasAngles = safeClauses.length > 0', 'const hasAngles = true || safeClauses.length > 0', 'W8', { exact: true, message: 'a Voice line where there is no angle' }],
  ['M44 the block is sent without fitting the player notes', 'ca', 'return fitEditorialPacket(doc);', 'return formatEditorialPromptPacket(doc);', 'W9'],
  ['M45 the first note is left out instead of the last', 'ca', 'notes = notes.slice(0, -1);', 'notes = notes.slice(1);', 'W9'],
];

const FILES = { ca: [CA_PATH, 'GIO_EDITORIAL_CA_MODULE'], journ: [JOURN_PATH, 'GIO_EDITORIAL_JOURN_MODULE'], index: [INDEX_PATH, 'GIO_EDITORIAL_INDEX_SRC'] };
let caught = 0;
for (const [name, key, from, to, expectRow, opts = {}] of MUTATIONS) {
  const [file, envName] = FILES[key];
  const text = readFileSync(file, 'utf8');
  // One edit, or several applied in order: each anchor must appear exactly once in the text as it stands when that edit is applied.
  const edits = Array.isArray(from) ? from.map((f, i) => [f, to[i]]) : [[from, to]];
  let mutated = text;
  for (const [f, t] of edits) {
    const occurrences = mutated.split(f).length - 1;
    assert.equal(occurrences, 1, `mutation anchor must appear once (found ${occurrences}): ${name}`);
    const next = mutated.replace(f, () => t);
    assert.notEqual(next, mutated, `mutation was not applied: ${name}`);
    mutated = next;
  }
  const tmp = path.join(path.dirname(file), `.mutant-gio-editorial-${key}-${Date.now()}${path.extname(file)}`);
  writeFileSync(tmp, mutated, 'utf8');
  try {
    const env = { ...process.env, [envName]: tmp };
    if (opts.golden) env.GIO_EDITORIAL_VOICE_GOLDEN = opts.golden;
    const res = spawnSync(process.execPath, [HERE], { env, encoding: 'utf8' });
    if (res.status === 0) { console.error(`MUTANT SURVIVED: ${name}`); process.exitCode = 1; break; }
    // Red for the right reason: a mutant that broke the import or the syntax would turn every row red and prove nothing about the row it targets.
    const redRows = [...String(res.stderr).matchAll(/^FAIL (W\d+):/gm)].map((m) => m[1]);
    if (opts.exact && redRows.join(',') !== expectRow) { console.error(`MUTANT CAUGHT BY MORE THAN THE ROW IT TARGETS: ${name} (expected only ${expectRow}, red rows: ${redRows.join(',') || 'none'}; stderr: ${String(res.stderr).slice(0, 300)})`); process.exitCode = 1; break; }
    // Right row, right assertion: W8 holds several, and a mutant that trips a different one than it was written for has not proven that one can fail.
    if (opts.message && !String(res.stderr).includes(opts.message)) { console.error(`MUTANT RED IN THE RIGHT ROW BUT NOT BY ITS ASSERTION: ${name} (wanted "${opts.message}"; stderr: ${String(res.stderr).slice(0, 400)})`); process.exitCode = 1; break; }
    if (!redRows.includes(expectRow)) { console.error(`MUTANT CAUGHT FOR THE WRONG REASON: ${name} (expected ${expectRow}, red rows: ${redRows.join(',') || 'none'}; stderr: ${String(res.stderr).slice(0, 300)})`); process.exitCode = 1; break; }
    console.log(`  ${name}: red in ${redRows.join(', ')}`);
    caught++;
  } finally { unlinkSync(tmp); }
}
console.log(`check-gio-editorial-wiring --mutate: ${caught} of ${MUTATIONS.length} mutants caught`);
if (caught !== MUTATIONS.length) process.exit(1);
