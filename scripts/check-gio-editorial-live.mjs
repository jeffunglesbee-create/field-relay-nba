#!/usr/bin/env node
/**
 * check-gio-editorial-live.mjs — the editorial block `gio_archive_editorial` reaches the three live recap writers, for finished games
 * only (owner, 2026-12-29: connect it, ADR-002 not loosened; this replaces the 2026-12-28 "backfills only").
 *
 *   L1  buildFinishedGameEditorialBlock: a finished row gets the packet, with no drama figure in it; no finished mark, another day,
 *       another event, a failed read or a hung read gets '' (and without a finished row the archive route is not asked)
 *   L2  POST /journalism/game-complete (the final whistle): the queued prompt carries the packet, and does not for an unfinished row
 *   L3  the 15-minute cycle, run for real against a stand-in scoreboard: the same
 *   L4  the NHL final writer, run for real through /v2/games: the same, found by the archive twin's ESPN id, and none without a twin
 *   L5  GameDO asks for the recap only after its /archive/game write has answered, and still asks when that write is refused or throws
 *   L6  no drama figure or watch wording reaches a writer by any line of the block, a quoted older brief included
 *   L9  the archive read hands the row's `went_to_ot` to the story label: a market upset past regulation is served and written as a late
 *       heist, and the same row at 0 or NULL is not, whatever its drama peak (open decision B1)
 *
 * The backfills and the shooting rule are check-gio-editorial-wiring.mjs.
 *   node scripts/check-gio-editorial-live.mjs [--mutate]
 */
import { fileURLToPath, pathToFileURL } from 'node:url';
import { register } from 'node:module';
import { resolve, join, dirname } from 'node:path';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const SRC = process.env.LIVE_EDITORIAL_SRC || join(ROOT, 'src');
const SECRET = 'check-secret-not-real';
const PACKET = '[GIO ARCHIVE EDITORIAL BRIEF';
const DAY = '2099-12-13';

const SCHEMA = [
  `CREATE TABLE regular_season_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, league TEXT, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, venue TEXT, streams TEXT, note TEXT, local_note TEXT, tags TEXT, crew TEXT, created_at TEXT DEFAULT (datetime('now')), opening_odds TEXT, closing_odds TEXT, drama_peak REAL, drama_arc TEXT, espn_event_id TEXT, bsd_event_id TEXT, finalized_at TEXT, start_time TEXT, went_to_ot INTEGER, home_team_id TEXT, away_team_id TEXT, phase TEXT)`,
  `CREATE TABLE postseason_games (id TEXT PRIMARY KEY, sport TEXT NOT NULL, league TEXT, series_key TEXT, round TEXT, game_number INTEGER, date TEXT, home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, venue TEXT, espn_event_id TEXT, finalized_at TEXT, start_time TEXT, opening_odds TEXT, closing_odds TEXT, drama_peak REAL, drama_arc TEXT, went_to_ot INTEGER, importance TEXT, series_record TEXT, note TEXT, streams TEXT, crew TEXT)`,
  `CREATE TABLE briefs (id TEXT PRIMARY KEY, date TEXT, brief_type TEXT, sport TEXT, game_id TEXT, brief_text TEXT, model TEXT, quality_score REAL, word_count INTEGER, context_hash TEXT, source TEXT, scoring_version INTEGER, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT, finality TEXT, served_at TEXT)`,
];

const ROWS = [
  // id, sport, league, date, home, away, hs, as, espn_event_id, start_time
  ['NBA_f', 'NBA', 'NBA', DAY, 'New York Knicks', 'San Antonio Spurs', 101, 99, '401000001', `${DAY}T18:00Z`],
  ['NHL_f', 'NHL', 'NHL', DAY, 'Rangers', 'Bruins', 3, 2, '401999999', '2099-12-14T00:00Z'],
];

async function cases() {
  const { DatabaseSync } = await import('node:sqlite');
  const load = (p) => import(pathToFileURL(join(SRC, p)).href);
  const worker = (await load('index.js')).default;
  const ca = await load('context-assembler.js');
  const { GameDO } = await load('game-do.js');
  const realFetch = globalThis.fetch, RealDate = Date;
  globalThis.fetch = async () => { throw new Error('no network in this check'); };
  const real = { log: console.log, error: console.error, warn: console.warn };
  console.log = console.error = console.warn = () => {};

  const fresh = ({ finished = true, rows = ROWS, lookups = { n: 0 } } = {}) => {
    const db = new DatabaseSync(':memory:');
    for (const s of SCHEMA) db.exec(s);
    for (const [id, sport, league, date, home, away, hs, as, eid, start] of rows) {
      db.prepare('INSERT INTO regular_season_games (id, sport, league, date, home, away, home_score, away_score, espn_event_id, start_time, finalized_at, drama_peak) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(id, sport, league, date, home, away, hs, as, eid, start, finished ? `${date} 23:00:00` : null, 88.5);
    }
    const stmt = (sql, args) => ({
      bind: (...a) => stmt(sql, a),
      first: async () => db.prepare(sql).get(...args) ?? null,
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => ({ success: true, meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    });
    const prepare = (sql) => { if (sql.includes('WHERE (espn_event_id = ? OR id = ?)')) lookups.n++; return stmt(sql, []); };
    const sent = [], kv = new Map();
    const env = {
      ARCHIVE_DB: { prepare, batch: async (s) => Promise.all(s.map((x) => x.run())) },
      RELAY_SHARED_SECRET: SECRET,
      JOURNALISM_QUEUE: { send: async (m) => sent.push(m), sendBatch: async (ms) => sent.push(...ms.map((m) => m.body)) },
      FIELD_JOURNALISM: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } },
    };
    return { db, env, sent, lookups };
  };

  const results = [];
  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const row = async (id, desc, fn) => {
    try { await fn(); results.push([true, id, desc]); } catch (e) { results.push([false, id, `${desc} :: ${String(e?.message ?? e).slice(0, 220)}`]); }
  };
  const atNow = async (iso, fn) => {
    const NOW = RealDate.parse(iso);
    globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
    try { return await fn(); } finally { globalThis.Date = RealDate; }
  };
  const settle = async (promises) => { for (let i = 0; i < promises.length; i++) await promises[i]; };

  await row('L1', 'a finished row gets the packet with no drama figure; anything else gets nothing', async () => {
    const ok = fresh();
    const packet = await ca.buildFinishedGameEditorialBlock(ok.env, '401000001', DAY);
    expect('finished', packet.includes(PACKET), true);
    expect('drama', /drama|88/i.test(packet), false);
    for (const [label, world, args] of [
      ['unfinished', fresh({ finished: false }), ['401000001', DAY]],
      ['another day', fresh(), ['401000001', '2099-12-14']],
      ['another event', fresh(), ['401000002', DAY]],
      ['no day', fresh(), ['401000001', null]],
      ['no event', fresh(), ['', DAY]],
    ]) {
      expect(label, await ca.buildFinishedGameEditorialBlock(world.env, ...args), '');
      expect(`${label}: route lookups`, world.lookups.n, 0);
    }
    const broken = { ARCHIVE_DB: { prepare: () => { throw new Error('D1 down'); } } };
    expect('a failed read', await ca.buildFinishedGameEditorialBlock(broken, '401000001', DAY), '');
    const hung = { ARCHIVE_DB: { prepare: () => ({ bind: () => ({ first: () => new Promise(() => {}) }) }) } };
    const waited = await Promise.race([ca.buildFinishedGameEditorialBlock(hung, '401000001', DAY, 30), new Promise((r) => setTimeout(() => r('still waiting'), 2000))]);
    expect('a hung read', waited, '');
  });

  await row('L2', 'the final-whistle prompt carries the packet for a finished row only', async () => {
    for (const finished of [true, false]) {
      const w = fresh({ finished });
      const body = { sport: 'nba', gameId: '401000001', home: 'New York Knicks', away: 'San Antonio Spurs', homeScore: 101, awayScore: 99, date: DAY };
      const r = await worker.fetch(new Request('https://relay.test/journalism/game-complete', { method: 'POST', headers: { 'X-FIELD-Relay': SECRET }, body: JSON.stringify(body) }), w.env, { waitUntil() {} });
      expect('status', r.status, 202);
      expect('queued', w.sent.map((m) => m.promptSite), ['game-complete']);
      expect(`finished=${finished}: packet`, w.sent[0].prompt.includes(PACKET), finished);
    }
  });

  await row('L3', 'the 15-minute cycle puts the packet in the finished game\'s prompt only', async () => {
    const team = (id, name, short, abbr) => ({ id, displayName: name, shortDisplayName: short, abbreviation: abbr });
    const board = { events: [{ id: '401000001', date: `${DAY}T18:00Z`, season: { type: 2 }, competitions: [{ date: `${DAY}T18:00Z`,
      competitors: [
        { homeAway: 'home', score: '101', team: team('18', 'New York Knicks', 'Knicks', 'NY'), records: [{ summary: '20-5' }] },
        { homeAway: 'away', score: '99', team: team('24', 'San Antonio Spurs', 'Spurs', 'SA'), records: [{ summary: '18-7' }] },
      ],
      status: { type: { state: 'post', completed: true, description: 'Final' } }, broadcasts: [], notes: [] }] }] };
    for (const finished of [true, false]) {
      const w = fresh({ finished });
      // The cycle writes its slate paragraph before it queues any game, so the writing service answers too.
      globalThis.fetch = async (url) => {
        const u = String(url?.url ?? url);
        if (u.includes('/basketball/nba/scoreboard')) return new Response(JSON.stringify(board));
        if (u.includes('field-claude-proxy')) return new Response(JSON.stringify({ content: [{ type: 'text', text: 'The New York Knicks edged the San Antonio Spurs 101-99 on Sunday at home, a result that leaves both clubs near the top of their conference tables this month.' }] }));
        return new Response('', { status: 404 });
      };
      await atNow(`${DAY}T23:30:00Z`, () => worker.fetch(new Request('https://relay.test/journalism/run?force=true', { method: 'POST' }), w.env, { waitUntil() {} }));
      const mine = w.sent.filter((m) => m.promptSite === 'cron-game' && m.eventId === '401000001');
      expect(`finished=${finished}: queued`, mine.length, 1);
      expect(`finished=${finished}: packet`, mine[0].prompt.includes(PACKET), finished);
    }
  });

  await row('L4', 'the NHL final writer finds the row by the twin\'s ESPN id; no twin or no finished mark, no packet', async () => {
    const side = (place, name, abbrev, score) => ({ name: { default: `${place} ${name}` }, commonName: { default: name }, abbrev, score });
    const board = { gamesByDate: [{ date: DAY, games: [{ id: 2099020001, gameState: 'FINAL', startTimeUTC: '2099-12-14T00:00:00Z',
      homeTeam: side('New York', 'Rangers', 'NYR', 3), awayTeam: side('Boston', 'Bruins', 'BOS', 2), periodDescriptor: { number: 3, periodType: 'REG' } }] }] };
    for (const [label, world, want] of [
      ['finished', fresh(), true],
      ['unfinished', fresh({ finished: false }), false],
      ['no twin', fresh({ rows: [ROWS[0]] }), false],
    ]) {
      globalThis.fetch = async (url) => (/api-web\.nhle\.com\/v1\/scoreboard/.test(String(url?.url ?? url))
        ? new Response(JSON.stringify(board)) : new Response('', { status: 404 }));
      const waits = [];
      await atNow('2099-12-14T03:00:00Z', async () => {
        await worker.fetch(new Request(`https://relay.test/v2/games?sport=nhl&date=${DAY}`), world.env, { waitUntil: (p) => waits.push(p) });
        await settle(waits);
      });
      const mine = world.sent.filter((m) => m.promptSite === 'nhl-final');
      expect(`${label}: queued`, mine.length, 1);
      expect(`${label}: packet`, mine[0].prompt.includes(PACKET), want);
    }
  });

  await row('L6', 'no drama figure or watch wording reaches a writer by any line of the block', async () => {
    const { formatEditorialPromptPacket } = await load('gio-journalism.js');
    const doc = (words) => ({
      schema: 'field.gio.journalism.v1', home: 'Home', away: 'Away', date: DAY, storyShape: { label: 'x' }, archiveWindow: { label: 'y' },
      brief: { numeralBudget: 3, clauses: [{ role: 'lead', text: `CLAUSE ${words}`, receipt: { claimKind: 'measured', facts: [] } }] },
      callback: { date: DAY, excerpt: `MEETING ${words}` },
      beatNotebook: [{ team: 't', topic: 'p', verdict: 'v', sample: 5, summary: `THREAD ${words}` }],
      actorMemory: [{ playerName: 'n', team: 't', window: 'w', text: `PLAYER ${words}` }],
    });
    const teamDoc = (words) => ({ ...doc(words), callback: null, teamCallbacks: [{ team: 't', opponent: 'o', date: DAY, excerpt: `TEAMGAME ${words}` }] });
    const said = (packet) => ['CLAUSE', 'MEETING', 'THREAD', 'PLAYER', 'TEAMGAME', 'Voice:', 'Approved claims', 'beat threads', 'player notes'].filter((k) => packet.includes(k));
    // The control first: clean words come through every line, or the refusals below prove nothing.
    expect('clean', said(formatEditorialPromptPacket(doc('the Spurs ran away late'))), ['CLAUSE', 'MEETING', 'THREAD', 'PLAYER', 'Voice:', 'Approved claims', 'beat threads', 'player notes']);
    expect('clean team game', said(formatEditorialPromptPacket(teamDoc('the Spurs ran away late'))).includes('TEAMGAME'), true);
    for (const words of ['with drama at 89/100', 'reached a drama peak of 88', 'peaked at 51 drama units', 'was a 91/100 night', 'had a watch value of 91', 'was a must-watch night', 'was a can\u2019t-miss night']) {
      expect(`${words}: lines`, said(formatEditorialPromptPacket(doc(words))), []);
      expect(`${words}: team game`, said(formatEditorialPromptPacket(teamDoc(words))), []);
    }
    // Through the real archive route: an older meeting with a stored brief.
    const meeting = ['NBA_m', 'NBA', 'NBA', '2099-12-01', 'San Antonio Spurs', 'New York Knicks', 120, 90, '401000100', '2099-12-01T18:00Z'];
    const quoted = async (text) => {
      const w = fresh({ rows: [...ROWS, meeting] });
      w.db.prepare("INSERT INTO briefs (id, date, brief_type, sport, game_id, brief_text, source, created_at) VALUES ('b', '2099-12-01', 'game_recap', 'NBA', '401000100', ?, 'cron', '2099-12-02 01:00:00')").run(text);
      const packet = await ca.buildFinishedGameEditorialBlock(w.env, '401000001', DAY);
      expect('packet', packet.includes(PACKET), true);
      return packet.includes(text.slice(0, -1));
    };
    expect('a stored brief is quoted', await quoted('The Spurs ran away from the Knicks late.'), true);
    expect('one that says a drama figure is not', await quoted('The Spurs ran away from the Knicks with drama at 89/100.'), false);
  });

  await row('L5', 'GameDO asks for the recap after the archive write has answered, whatever it answered', async () => {
    for (const [label, answer] of [['accepted', () => new Response('{"ok":true}')], ['refused', () => new Response('no', { status: 401 })], ['thrown', () => { throw new Error('reset'); }]]) {
      const log = [];
      globalThis.fetch = async (url) => {
        const path = new URL(String(url?.url ?? url)).pathname;
        if (path === '/archive/game') {
          log.push('archive asked');
          await new Promise((r) => setTimeout(r, 40));
          log.push('archive answered');
          return answer();
        }
        if (path === '/journalism/game-complete') log.push('recap asked');
        return new Response('{}');
      };
      const store = new Map();
      const ctx = { storage: { get: async (k) => store.get(k), put: async (k, v) => { if (typeof k === 'string') store.set(k, v); }, setAlarm: async () => {} },
        getWebSockets: () => [], blockConcurrencyWhile: (fn) => fn() };
      const game = new GameDO(ctx, { RELAY_SHARED_SECRET: SECRET });
      game.gameId = '401000001'; game.sport = 'nba'; game.lastFacts = { state: 'live' };
      game._fetchFacts = async () => ({ gameId: '401000001', sport: 'nba', state: 'final', homeScore: 101, awayScore: 99, homeName: 'New York Knicks', awayName: 'San Antonio Spurs', period: 4 });
      await game._poll();
      await new Promise((r) => setTimeout(r, 120));
      expect(label, log, ['archive asked', 'archive answered', 'recap asked']);
    }
  });

  await row('L7', 'the figure check demands nothing from the block, and still demands the game\'s own figures around it', async () => {
    const { extractStatsFromContext } = await load('journalism-quality.js');
    const meeting = ['NBA_m', 'NBA', 'NBA', '2099-12-01', 'San Antonio Spurs', 'New York Knicks', 120, 90, '401000100', '2099-12-01T18:00Z'];
    const w = fresh({ rows: [...ROWS, meeting] });
    w.db.prepare("INSERT INTO briefs (id, date, brief_type, sport, game_id, brief_text, source, created_at) VALUES ('b', '2099-12-01', 'game_recap', 'NBA', '401000100', ?, 'cron', '2099-12-02 01:00:00')")
      .run('The Spurs beat the Knicks 120-90 behind 41 points.');
    const block = await ca.buildFinishedGameEditorialBlock(w.env, '401000001', DAY);
    // The control first: the block really does carry figures of the kinds the check reads, or the row below proves nothing.
    expect('the block alone carries figures', extractStatsFromContext(block.split('[END GIO ARCHIVE EDITORIAL BRIEF]').join('')).length > 0, true);
    expect('the block alone', extractStatsFromContext(block), []);
    expect('data around it', extractStatsFromContext(`Leaders: Brunson 28 points\n${block}\nSeason series 3-2`).sort(), ['28 points', '3-2']);
  });

  await row('L8', 'a finished game\'s block of more than 360 and up to 540 estimated tokens is kept; a larger one is left out and says so', async () => {
    // The block's size is driven here by the home team's name, which its header prints.
    const sized = async (atLeast, atMost) => {
      for (let n = 100; n <= 6000; n += 40) {
        const w = fresh({ rows: [['NBA_f', 'NBA', 'NBA', DAY, 'N'.repeat(n), 'San Antonio Spurs', 101, 99, '401000001', `${DAY}T18:00Z`]] });
        const raw = await ca.buildGioArchiveEditorialContext(w.env, { sport: 'NBA', date: DAY, finalized_at: `${DAY} 23:00:00`, espn_event_id: '401000001' });
        const tokens = Math.ceil(raw.length / 4);
        if (tokens >= atLeast && tokens <= atMost) return { w, raw, tokens };
      }
      throw new Error(`no name length gives a block of ${atLeast} to ${atMost} tokens`);
    };
    const warned = [];
    const quiet = console.warn;
    console.warn = (m) => warned.push(String(m));
    try {
      const middle = await sized(370, 540);
      expect('middle block', await ca.buildFinishedGameEditorialBlock(middle.w.env, '401000001', DAY), middle.raw);
      expect('nothing said', warned.length, 0);
      const large = await sized(541, 4000);
      expect('large block', await ca.buildFinishedGameEditorialBlock(large.w.env, '401000001', DAY), '');
      expect('said', warned.filter((m) => m.includes('editorial block left out')).length, 1);
    } finally { console.warn = quiet; }
  });

  await row('L9', 'a market upset is served and written as a late heist only when the stored row says the game went past regulation', async () => {
    // The Knicks (home, +240) beat the Spurs (-290): a market upset. Every row here carries a drama peak of 88.5, which the old rule read as
    // "late" whatever the row said about regulation.
    const odds = JSON.stringify({ moneyline: { home: 240, away: -290 } });
    for (const [ot, want] of [[1, 'late_heist'], [0, 'routine_hold'], [null, 'routine_hold']]) {
      const w = fresh();
      w.db.prepare('UPDATE regular_season_games SET went_to_ot = ?, opening_odds = ? WHERE id = ?').run(ot, odds, 'NBA_f');
      const r = await worker.fetch(new Request(`https://relay.test/v2/gio/journalism?sport=nba&date=${DAY}&event=401000001`), w.env, { waitUntil() {} });
      expect(`status (went_to_ot ${ot})`, r.status, 200);
      const served = await r.json();
      expect(`upset (went_to_ot ${ot})`, served.analyses.delivery.upset, true);
      expect(`label (went_to_ot ${ot})`, served.storyShape.key, want);
      const packet = await ca.buildFinishedGameEditorialBlock(w.env, '401000001', DAY);
      expect(`packet (went_to_ot ${ot})`, packet.includes('Story shape: Late heist'), want === 'late_heist');
    }
  });

  Object.assign(console, real);
  globalThis.fetch = realFetch;
  return results;
}

// ── Rule 90: every break is applied to a copy of src/, its anchor asserted unique, and the named row must go red ──
const MUTANTS = [
  ['the 15-minute writer leaves the block out', 'index.js', '              _cronEditorialBlock,\n', '', 'L3'],
  ['the NHL writer leaves the block out', 'index.js', '                                editorial,\n', '', 'L4'],
  ['the NHL writer looks up the NHL\'s own game id', 'index.js', 'buildFinishedGameEditorialBlock(env, g.espnEventId, fieldDayOfInstant(g.start))', 'buildFinishedGameEditorialBlock(env, g.nhleGameId, fieldDayOfInstant(g.start))', 'L4'],
  ['the final whistle leaves the block out', 'index.js', "sportContext: [sportContext, editorial].filter(Boolean).join('\\n') });", 'sportContext });', 'L2'],
  ['the helper reads a row without the finished mark', 'context-assembler.js', " AND date = ? AND finalized_at IS NOT NULL LIMIT 1'", " AND date = ? LIMIT 1'", 'L1',
    ['context-assembler.js', "            if (!row?.finalized_at) return '';\n            const block", '            if (!row) return \'\';\n            row.finalized_at = row.finalized_at || \'unmarked\';\n            const block']],
  ['the helper ignores the day', 'context-assembler.js', 'WHERE espn_event_id = ? AND date = ? AND finalized_at IS NOT NULL', 'WHERE espn_event_id = ? AND ? IS NOT NULL AND finalized_at IS NOT NULL', 'L1'],
  ['the helper waits for a hung read', 'context-assembler.js', "return await Promise.race([build(), new Promise(r => { timer = setTimeout(() => r(''), waitMs); })]);", 'return await build();', 'L1'],
  ['the helper lets a failed read out', 'context-assembler.js', "console.error('[context-assembler] editorial block for a finished game failed (non-fatal):', err?.message || err);\n        return '';", 'throw err;', 'L1'],
  ['a quoted line is not read for figures', 'gio-journalism.js', 'const safeWords = (t) => !UNSAFE_FOR_WRITER.test(String(t ?? \'\'));', 'const safeWords = () => true;', 'L6'],
  ['a claim\'s words are not read', 'gio-journalism.js', '!isDramaClause(c) && safeWords(c.text)', '!isDramaClause(c)', 'L6'],
  ['the meeting callback is not read', 'gio-journalism.js', 'doc.callback && safeWords(doc.callback.excerpt) ? doc.callback : null', 'doc.callback', 'L6'],
  ['the team callback is not read', 'gio-journalism.js', '.find((t) => safeWords(t.excerpt))', '.find(Boolean)', 'L6'],
  ['the beat threads are not read', 'gio-journalism.js', '.filter((t) => safeWords(t.summary))', '.filter(Boolean)', 'L6'],
  ['the player notes are not read', 'gio-journalism.js', '.filter((a) => safeWords(a.text))', '.filter(Boolean)', 'L6'],
  ['the figure check reads the block', 'journalism-quality.js', 'const matches = data.match(p) || [];', 'const matches = prompt.match(p) || [];', 'L7'],
  ['the block has no closing line', 'gio-journalism.js', "lines.push('[END GIO ARCHIVE EDITORIAL BRIEF]');", '', 'L7'],
  ['the figure check drops everything after the block opens', 'journalism-quality.js', '[\\s\\S]*?\\[END GIO ARCHIVE EDITORIAL BRIEF\\]/g', '[\\s\\S]*/g', 'L7'],
  ['the block budget is back to 240', 'context-assembler.js', '      budget: 360,\n      builder: buildGioArchiveEditorialContext,', '      budget: 240,\n      builder: buildGioArchiveEditorialContext,', 'L8'],
  ['the finished-game writer has no cap', 'context-assembler.js', "return editorialBlockWithinCap(block, 'finished game');", 'return block;', 'L8'],
  ['a block left out says nothing', 'context-assembler.js', 'console.warn(`[context-assembler] editorial block left out: ${tokens} estimated tokens, over', 'void (`[context-assembler] editorial block left out: ${tokens} estimated tokens, over', 'L8'],
  ['GameDO stops waiting for the archive write', 'game-do.js', "await fetch(relayBase + '/archive/game', {", "fetch(relayBase + '/archive/game', {", 'L5'],
  ['the archive read leaves the overtime flag out', 'gio-journalism.js', 'bsd_event_id, finalized_at, went_to_ot\n', 'bsd_event_id, finalized_at\n', 'L9'],
  ['the label reads the drama peak instead of the flag', 'gio-journalism.js', "if (marketUpset && pastRegulation) key = 'late_heist';", "if (marketUpset && (finite(game.drama_peak ?? game.dramaPeak) ?? 0) >= 65) key = 'late_heist';", 'L9'],
];

const results = await cases();
const failed = results.filter((r) => !r[0]);
if (process.env.LIVE_EDITORIAL_CHILD) {
  for (const [, id] of failed) console.log(`RED ${id}`);
  process.exit(failed.length ? 1 : 0);
}
for (const [ok, id, desc] of results) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${id}  ${desc}`);
console.log(`check-gio-editorial-live: ${results.length - failed.length} of ${results.length} rows PASS`);
if (failed.length) process.exit(1);
if (!process.argv.includes('--mutate')) process.exit(0);

let caught = 0;
for (const [name, file, find, replace, target, extra] of MUTANTS) {
  const dir = mkdtempSync(join(tmpdir(), 'live-editorial-'));
  try {
    cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
    cpSync(join(ROOT, 'package.json'), join(dir, 'package.json'));
    try { symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
    for (const [f, from, to] of [[file, find, replace], ...(extra ? [extra] : [])]) {
      const p = join(dir, 'src', f);
      const text = readFileSync(p, 'utf8');
      const n = text.split(from).length - 1;
      if (n !== 1) throw new Error(`anchor occurs ${n} times in ${f}: ${from.slice(0, 70)}`);
      writeFileSync(p, text.replace(from, () => to));
    }
    const res = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, LIVE_EDITORIAL_SRC: join(dir, 'src'), LIVE_EDITORIAL_CHILD: '1' }, encoding: 'utf8', timeout: 120000 });
    const red = [...String(res.stdout).matchAll(/^RED (L\d)/gm)].map((m) => m[1]);
    if (res.status === 1 && red.includes(target)) { caught++; console.log(`  CAUGHT  ${name}: red in ${red.join(', ')}`); }
    else console.log(`  NOT CAUGHT  ${name}: exit ${res.status}, red ${red.join(',') || 'none'} ${String(res.stderr).slice(0, 200)}`);
  } catch (e) {
    console.log(`  NOT APPLIED  ${name}: ${e.message}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
console.log(`check-gio-editorial-live --mutate: ${caught} of ${MUTANTS.length} mutants caught`);
process.exit(caught === MUTANTS.length ? 0 : 1);
