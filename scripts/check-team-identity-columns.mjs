#!/usr/bin/env node
// Targeted check for ESPN home_team_id, away_team_id, and phase persistence on archived game rows
// (src/index.js: ensureTeamIdentityColumns, POST /archive/game, and the journalism cron writers).
// Runs the REAL POST /archive/game route against an in-memory node:sqlite ARCHIVE_DB whose tables
// start WITHOUT the three columns, proving ensureTeamIdentityColumns adds them and both INSERT and
// ON CONFLICT DO UPDATE (COALESCE) behave as contracted.
//
// Usage: node scripts/check-team-identity-columns.mjs [--source <index.js>] [--module <archive-finalize.js>]
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const argv = process.argv.slice(2);
const si = argv.indexOf('--source');
const SRC = path.resolve(si >= 0 ? argv[si + 1] : 'src/index.js');
// The yesterday sweep's collector and writer body are src/archive-finalize.js since 2026-12-21 (docs/CC-CMD-2026-12-21-finalize-single-source.md); `--module` lets the mutator hand this a broken copy.
const mi = argv.indexOf('--module');
const MODULE = path.resolve(mi >= 0 ? argv[mi + 1] : 'src/archive-finalize.js');
const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';

let n = 0, failed = 0;
const eq = (name, got, want) => {
  n++;
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a !== b) { failed++; console.log(`FAIL  ${name}\n      got  ${a}\n      want ${b}`); }
};

function makeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE regular_season_games (
      id TEXT PRIMARY KEY, sport TEXT, league TEXT, date TEXT, home TEXT, away TEXT,
      home_score INTEGER, away_score INTEGER, venue TEXT, streams TEXT, note TEXT, crew TEXT,
      espn_event_id TEXT, went_to_ot INTEGER, start_time TEXT, finalized_at TEXT,
      opening_odds TEXT, closing_odds TEXT, drama_peak REAL, drama_arc TEXT, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE postseason_games (
      id TEXT PRIMARY KEY, sport TEXT, series_key TEXT, round TEXT, game_number INTEGER, date TEXT,
      home TEXT, away TEXT, home_score INTEGER, away_score INTEGER, venue TEXT, streams TEXT,
      note TEXT, series_record TEXT, importance TEXT, league TEXT, crew TEXT,
      espn_event_id TEXT, went_to_ot INTEGER, start_time TEXT, finalized_at TEXT,
      opening_odds TEXT, closing_odds TEXT, drama_peak REAL, drama_arc TEXT, created_at TEXT DEFAULT (datetime('now'))
    );
  `);
  const wrap = (sql, params = []) => ({
    bind: (...args) => wrap(sql, args),
    run: async () => { db.prepare(sql).run(...params); return { success: true }; },
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params) }),
  });
  return { db, d1: { prepare: (sql) => wrap(sql) } };
}

async function silenced(fn) {
  const origWarn = console.warn, origLog = console.log, origErr = console.error;
  console.warn = () => {}; console.log = () => {}; console.error = () => {};
  try { return await fn(); }
  finally { console.warn = origWarn; console.log = origLog; console.error = origErr; }
}

const mod = await import(pathToFileURL(SRC).href);
const worker = mod.default;
const { db, d1 } = makeD1();
const env = { ARCHIVE_DB: d1, RELAY_SHARED_SECRET: 'stub' };
const post = async (body) => {
  const waits = [];
  const ctx = { waitUntil: (p) => waits.push(p), passThroughOnException() {} };
  const resp = await silenced(() => worker.fetch(new Request(`${RELAY}/archive/game`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': 'stub' }, body: JSON.stringify(body),
  }), env, ctx));
  await Promise.allSettled(waits);
  return { status: resp.status, json: await resp.json() };
};

// 1. Regular season INSERT with numeric home_team_id, string away_team_id, phase
const r1 = await post({
  sport: 'UEFA Champions League', league: 'UEFA Champions League', date: '2026-11-25',
  home: 'PSG', away: 'Real Madrid', home_score: 2, away_score: 1, source_id: '701001',
  home_team_id: 160, away_team_id: '86', phase: 'league-phase',
});
eq('regular INSERT succeeds after lazy ALTER TABLE', r1.status, 200);
const row1 = db.prepare('SELECT home_team_id, away_team_id, phase FROM regular_season_games WHERE espn_event_id = ?').get('701001');
eq('regular INSERT persists home_team_id (stringified), away_team_id, and phase', row1, { home_team_id: '160', away_team_id: '86', phase: 'league-phase' });

// 2. Regular season ON CONFLICT update omitting team ids/phase must preserve existing values
const r2 = await post({
  sport: 'UEFA Champions League', league: 'UEFA Champions League', date: '2026-11-25',
  home: 'Paris Saint-Germain', away: 'Real Madrid', home_score: 2, away_score: 1, source_id: '701001',
});
eq('regular conflict update succeeds', r2.status, 200);
const row2 = db.prepare('SELECT home_team_id, away_team_id, phase FROM regular_season_games WHERE espn_event_id = ?').get('701001');
eq('regular ON CONFLICT preserves home_team_id, away_team_id, phase via COALESCE', row2, { home_team_id: '160', away_team_id: '86', phase: 'league-phase' });

// 3. Regular season skeleton with blank/empty fields stores NULL, then backfill fills them in
const r3a = await post({
  sport: 'UEFA Europa League', league: 'UEFA Europa League', date: '2026-11-26',
  home: 'Roma', away: 'Porto', source_id: '701002',
  home_team_id: '', away_team_id: null, phase: '   ',
});
eq('regular blank/whitespace fields write 200', r3a.status, 200);
const row3a = db.prepare('SELECT home_team_id, away_team_id, phase FROM regular_season_games WHERE espn_event_id = ?').get('701002');
eq('blank/whitespace fields persist as NULL', row3a, { home_team_id: null, away_team_id: null, phase: null });

const r3b = await post({
  sport: 'UEFA Europa League', league: 'UEFA Europa League', date: '2026-11-26',
  home: 'Roma', away: 'Porto', home_score: 1, away_score: 0, source_id: '701002',
  home_team_id: '104', away_team_id: '437', phase: 'knockout-phase-playoffs',
});
eq('regular update filling NULL team ids/phase writes 200', r3b.status, 200);
const row3b = db.prepare('SELECT home_team_id, away_team_id, phase FROM regular_season_games WHERE espn_event_id = ?').get('701002');
eq('regular update fills previously NULL team ids and phase', row3b, { home_team_id: '104', away_team_id: '437', phase: 'knockout-phase-playoffs' });

// 4. Postseason INSERT and ON CONFLICT COALESCE
const p1 = await post({
  sport: 'UEFA Champions League', league: 'UEFA Champions League', series_key: 'UCL-2026-SF-1', round: 'semifinal',
  date: '2026-05-05', home: 'Arsenal', away: 'PSG', home_score: 1, away_score: 2, source_id: '701003',
  home_team_id: '359', away_team_id: '160', phase: 'semifinals',
});
eq('postseason INSERT succeeds after lazy ALTER TABLE', p1.status, 200);
const prow1 = db.prepare('SELECT home_team_id, away_team_id, phase FROM postseason_games WHERE series_key = ?').get('UCL-2026-SF-1');
eq('postseason INSERT persists home_team_id, away_team_id, phase', prow1, { home_team_id: '359', away_team_id: '160', phase: 'semifinals' });

const p2 = await post({
  sport: 'UEFA Champions League', league: 'UEFA Champions League', series_key: 'UCL-2026-SF-1', round: 'semifinal',
  date: '2026-05-05', home: 'Arsenal', away: 'Paris Saint-Germain', home_score: 1, away_score: 2, source_id: '701003',
});
eq('postseason conflict update succeeds', p2.status, 200);
const prow2 = db.prepare('SELECT home_team_id, away_team_id, phase FROM postseason_games WHERE series_key = ?').get('UCL-2026-SF-1');
eq('postseason ON CONFLICT preserves home_team_id, away_team_id, phase via COALESCE', prow2, { home_team_id: '359', away_team_id: '160', phase: 'semifinals' });

// 5. Source wiring checks: ensureTeamIdentityColumns uses console.warn (no bare empty catch) and all 3 cron writers forward the fields
const srcText = readFileSync(SRC, 'utf8');
const helperIdx = srcText.indexOf('async function ensureTeamIdentityColumns(');
const helperBody = helperIdx >= 0 ? srcText.slice(helperIdx, helperIdx + 700) : '';
eq('ensureTeamIdentityColumns logs via console.warn and has no empty catch',
  /console\.warn\(`\[TEAM-IDENTITY\]/.test(helperBody) && !/catch\s*\([^)]*\)\s*\{\s*\}/.test(helperBody), true);

const modText = readFileSync(MODULE, 'utf8');
const forward = /home_team_id: gm\.homeTeamId \|\| null,\s*\n\s*away_team_id: gm\.awayTeamId \|\| null,\s*\n\s*phase: gm\.phase \|\| null,/g;
eq('all three archive /archive/game writers forward home_team_id, away_team_id, phase: the catch-up and the seed in src/index.js, the yesterday sweep in src/archive-finalize.js',
  [(srcText.match(forward) || []).length, (modText.match(forward) || []).length], [2, 1]);

const extractCount = (srcText.match(/homeTeamId: home\?\.team\?\.id != null && String\(home\.team\.id\) !== '' \? String\(home\.team\.id\) : null,\s*\n\s*awayTeamId: away\?\.team\?\.id != null && String\(away\.team\.id\) !== '' \? String\(away\.team\.id\) : null,\s*\n\s*phase:/g) || []).length;
eq('both ESPN scoreboard collectors extract homeTeamId, awayTeamId, phase: gameMeta in src/index.js, the sweep (finalsOf) in src/archive-finalize.js',
  [extractCount, /const idOf = \(t\) => \(t && t\.team && t\.team\.id != null && String\(t\.team\.id\) !== '' \? String\(t\.team\.id\) : null\);/.test(modText), /homeTeamId: idOf\(home\),\s*\n\s*awayTeamId: idOf\(away\),\s*\n\s*phase:/.test(modText)], [1, true, true]);

console.log(failed === 0 ? `ok ${n} assertions` : `${failed} of ${n} assertions FAILED`);
process.exit(failed === 0 ? 0 : 1);
