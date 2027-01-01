#!/usr/bin/env node
// check-player-rows.mjs: the stored player rows (player plan step 3). A finished match's two provider answers are kept byte for byte, its rows hold the
// step 2 measures and nothing else, an unknown value is NULL and never 0, and the season and position figures are the sums of those rows.
//
//   node scripts/check-player-rows.mjs            the cases: an in-memory R2, a D1 shim over node:sqlite, a stand-in for the provider, made-up matches
//   node scripts/check-player-rows.mjs --mutate   Rule 90: each broken copy of src/ must turn the cases red
//
// SRC_DIR points at another copy of src/; --mutate uses it. No real player's numbers are in this file: every match below is invented.

import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const SRC = process.env.SRC_DIR || join(ROOT, 'src');
const HOUR = 3600000;
const NOW = Date.parse('2027-01-02T12:00:00Z');
const AT = new Date(NOW).toISOString();
const sha12 = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

// ── a made-up match ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Home team 100: players 1 to 11 start, 12 to 14 are on the bench. Away team 200: 21 to 31 start, 32 to 34 are on the bench.
// Player 9 scores from two shots (one on target), player 29 has one shot saved, player 3 is booked, player 22 is sent off for a second yellow, player 2 assists.
// Player 11 plays 60 minutes and player 12 the other 30; the rest of the bench plays 0 and is not on the position list.
const HOME = 100, AWAY = 200;
const ids = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const HOME_XI = ids(1, 11), HOME_BENCH = ids(12, 3), AWAY_XI = ids(21, 11), AWAY_BENCH = ids(32, 3);
const POS = { 1: 'G', 2: 'D', 3: 'D', 4: 'D', 5: 'D', 6: 'M', 7: 'M', 8: 'M', 9: 'F', 10: 'F', 11: 'F', 12: 'F', 21: 'G', 22: 'D', 23: 'D', 24: 'D', 25: 'D', 26: 'M', 27: 'M', 28: 'M', 29: 'F', 30: 'F', 31: 'F' };
const minutesOf = (p) => (p === 11 ? 60 : p === 12 ? 30 : p === 13 || p === 14 || p >= 32 ? 0 : 90);

function made(id, o = {}) {
  const base = o.base ?? NOW;
  const event = {
    id: Number(id), league_id: o.league ?? 1, season_id: o.season ?? 1058, home_team_id: HOME, away_team_id: AWAY,
    event_date: new Date(base - (o.kickoffHoursAgo ?? 30) * HOUR).toISOString(), status: 'finished', has_xg: o.hasXg ?? true,
  };
  // `rating` stands for the fields of the provider's row the table does not hold: it is kept in the stored file and never reaches a row
  const row = (p, team) => ({
    player_id: p, team_id: team, minutes_played: minutesOf(p), goal_assist: p === 2 ? 1 : 0, total_pass: 10 + p, total_tackle: POS[p] === 'D' ? 1 : 0,
    interception: p === 3 ? 2 : 0, duel_won: p === 9 ? 4 : 0, duel_lost: p === 9 ? 1 : 0, rating: 7.1,
  });
  const playerStats = { event_id: Number(id), count: 28, player_stats: [...[...HOME_XI, ...HOME_BENCH].map((p) => row(p, HOME)), ...[...AWAY_XI, ...AWAY_BENCH].map((p) => row(p, AWAY))] };
  const listed = (side) => side.filter((p) => POS[p]).map((p) => ({ player_id: p, pos: POS[p] }));
  const stats = {
    shotmap: [{ player_id: 9, home: true, type: 'goal', xg: 0.375 }, { player_id: 9, home: true, type: 'miss', xg: 0.125 }, { player_id: 29, home: false, type: 'save', xg: 0.25 }],
    average_positions: { home: listed([...HOME_XI, ...HOME_BENCH]), away: listed([...AWAY_XI, ...AWAY_BENCH]) },
  };
  const side = (team, xi, bench) => ({ team_id: team, players: xi.map((p) => ({ id: p })), substitutes: bench.map((p) => ({ id: p })) });
  const lineups = { event_id: Number(id), lineup_status: 'confirmed', lineups: { home: side(HOME, HOME_XI, HOME_BENCH), away: side(AWAY, AWAY_XI, AWAY_BENCH) } };
  const incidents = { event_id: Number(id), incidents: [
    { type: 'goal', player_id: 9, is_home: true, minute: 12 }, { type: 'card', card_type: 'yellow', player_id: 3, is_home: true, minute: 30 },
    { type: 'card', card_type: 'yellowred', player_id: 22, is_home: false, minute: 70 }, { type: 'period', text: 'FT', minute: 90 },
  ] };
  const m = { id: String(id), event, playerStats, stats, lineups, incidents };
  if (o.patch) o.patch(m);
  return m;
}

// ── an in-memory R2: etags, paging three keys at a time, custom metadata only when the listing asks for it ─────────────────────────────────────────────────────
function bucket(clock = NOW) {
  const held = new Map();
  const puts = [];
  let failPut = null;
  const etagOf = (text) => createHash('md5').update(text).digest('hex');
  const wrap = (key, o, withMeta = true) => ({
    key, uploaded: o.uploaded, etag: etagOf(o.text), ...(withMeta ? { customMetadata: { ...o.customMetadata } } : {}),
    text: async () => o.text,
    arrayBuffer: async () => new TextEncoder().encode(o.text).buffer,
  });
  return {
    held, puts,
    failPutOn(fn) { failPut = fn; },
    seed(key, body, hoursAgo = 30, customMetadata = {}) {
      held.set(key, { text: typeof body === 'string' ? body : JSON.stringify(body), uploaded: new Date(clock - hoursAgo * HOUR), customMetadata });
    },
    text: (key) => (held.has(key) ? held.get(key).text : null),
    json: (key) => (held.has(key) ? JSON.parse(held.get(key).text) : null),
    meta: (key) => held.get(key)?.customMetadata,
    etag: (key) => (held.has(key) ? etagOf(held.get(key).text) : null),
    list: async ({ prefix, cursor, include } = {}) => {
      const keys = [...held.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = Number(cursor || 0);
      const withMeta = Array.isArray(include) && include.includes('customMetadata');
      const objects = keys.slice(from, from + 3).map((k) => wrap(k, held.get(k), withMeta));
      return { objects, truncated: from + 3 < keys.length, cursor: String(from + 3) };
    },
    get: async (key) => { if (typeof key !== 'string') throw new TypeError('the key is not a string'); return held.has(key) ? wrap(key, held.get(key)) : null; },
    put: async (key, value, opts = {}) => {
      if (failPut && failPut(key)) throw new Error('R2 down');
      puts.push(key);
      const text = typeof value === 'string' ? value : new TextDecoder().decode(value);
      held.set(key, { text, uploaded: new Date(clock), customMetadata: opts.customMetadata || {}, httpMetadata: opts.httpMetadata });
      return wrap(key, held.get(key));
    },
  };
}

/** Put a made-up match in the store as the capture, the finishing pass and the lineups lane leave it; `filed` adds the two player files. */
function seed(b, m, { prefix = 'epl', final = true, hoursAgo = 30, lineups = true, filed = false, tries = 0 } = {}) {
  const meta = final ? { captured: AT, final: 'true' } : tries ? { tries: String(tries) } : {};
  b.seed(`bsd/${prefix}/${m.id}/incidents.json`, m.incidents, hoursAgo, meta);
  b.seed(`bsd/${prefix}/${m.id}/stats.json`, m.stats, hoursAgo, meta);
  if (lineups) b.seed(`bsd/${prefix}/${m.id}/lineups.json`, m.lineups, hoursAgo, { type: 'lineups' });
  if (filed) {
    b.seed(`bsd-players/${prefix}/${m.id}/event.json`, m.event, 2, { type: 'event' });
    b.seed(`bsd-players/${prefix}/${m.id}/player-stats.json`, m.playerStats, 2, { type: 'player-stats' });
  }
}

// ── D1 over node:sqlite: prepare/bind/run/all/first, and batch as one transaction ──────────────────────────────────────────────────────────────────────────────
function d1() {
  const db = new DatabaseSync(':memory:');
  const log = { batches: 0, calls: 0 };
  let fail = null;
  const exec = (sql, args, how) => {
    if (fail && fail(sql, args)) throw new Error('D1 down');
    const st = db.prepare(sql);
    if (how === 'run') { const r = st.run(...args); return { success: true, meta: { changes: Number(r.changes) } }; }
    if (how === 'all') return { results: st.all(...args).map((r) => ({ ...r })) };
    const r = st.get(...args);
    return r ? { ...r } : null;
  };
  const wrap = (sql, args = []) => ({
    sql, args,
    bind: (...a) => wrap(sql, a),
    run: async () => { log.calls++; return exec(sql, args, 'run'); },
    all: async () => { log.calls++; return exec(sql, args, 'all'); },
    first: async () => { log.calls++; return exec(sql, args, 'first'); },
  });
  return {
    db, log,
    failOn(fn) { fail = fn; },
    prepare: (sql) => wrap(sql),
    batch: async (stmts) => {
      log.calls++; log.batches++;
      db.exec('BEGIN');
      try { const out = stmts.map((s) => exec(s.sql, s.args, 'run')); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    get: (sql, ...args) => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    all: (sql, ...args) => db.prepare(sql).all(...args).map((r) => ({ ...r })),
  };
}

// ── the provider: events[id] = { event, playerStats }; each is a body, { raw } (that text, 200), { http } (that status) or 'throw' (a network error) ───────────
function bsd(events) {
  const asked = [];
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    asked.push({ url: u, headers: init.headers || {} });
    const m = /^https:\/\/sports\.bzzoiro\.com\/api\/v2\/events\/(\d+)\/(?:(player-stats)\/)?$/.exec(u);
    const spec = m && events[m[1]] ? events[m[1]][m[2] ? 'playerStats' : 'event'] : undefined;
    if (spec === 'throw') throw new Error('network');
    if (spec === undefined) return new Response('{}', { status: 404 });
    if (spec && Number.isInteger(spec.http)) return new Response('{}', { status: spec.http });
    if (spec && typeof spec.raw === 'string') return new Response(spec.raw, { status: 200 });
    return new Response(JSON.stringify(spec), { status: 200 });
  };
  return { asked, fetchImpl, paths: () => asked.map((a) => a.url.replace('https://sports.bzzoiro.com/api/v2/events/', '')) };
}
const answers = (...ms) => Object.fromEntries(ms.map((m) => [m.id, { event: m.event, playerStats: m.playerStats }]));
/** The provider's text as it arrives: indented, CRLF, one name outside ASCII. A store that read it and wrote it again would not hold these bytes. */
const asSent = (obj) => JSON.stringify({ ...obj, note: 'Alavés' }, null, 1).replace(/\n/g, '\r\n');

async function cases() {
  const R = await import(pathToFileURL(join(SRC, 'player-rows.js')).href);
  const L = await import(pathToFileURL(join(SRC, 'bsd-player-lane.js')).href);
  const D = await import(pathToFileURL(join(SRC, 'player-measures.js')).href);
  console.error = () => {}; console.warn = () => {};
  const log = console.log;
  const results = [];
  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const row = async (title, fn) => {
    try { await fn(); results.push([true, title]); }
    catch (e) { results.push([false, `${title}: ${e.message}`]); }
  };
  const listingOf = async (b) => {
    const store = [], players = [];
    for (const [prefix, into, meta] of [['bsd/', store, true], ['bsd-players/', players, false]]) {
      let cursor;
      do {
        const page = await b.list({ prefix, cursor, include: meta ? ['customMetadata'] : undefined });
        for (const o of page.objects) into.push({ key: o.key, uploaded: o.uploaded, etag: o.etag, final: (o.customMetadata || {}).final === 'true', tries: Number((o.customMetadata || {}).tries || 0) });
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
    }
    return R.matchesFrom(store, players);
  };
  const io = (b, p) => L.workerIo({ bucket: b, token: 'tok', fetchImpl: p.fetchImpl });
  const files = async (b, p, more = {}) => L.capturePlayerFiles({ matches: (await listingOf(b)).matches, io: io(b, p), now: NOW, ...more });
  const rows = async (b, db, more = {}) => (await L.writePlayerRows({ matches: (await listingOf(b)).matches, bucket: b, db, now: NOW, ...more })).done;
  const lane = (b, db, p, more = {}) => L.playerLane({ bucket: b, db, token: 'tok', fetchImpl: p.fetchImpl, now: NOW, ...more });
  const playerRow = (db, event, player, competition = 'epl') => db.get('SELECT * FROM bsd_player_match WHERE event_id = ? AND player_id = ? AND competition = ?', event, player, competition);
  const count = (db, table, where = '1 = 1', ...args) => db.get(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`, ...args).n;

  // ── the pins: what this file's subject rests on, each read from its source ──────────────────────────────────────────────────────────────────────────────────
  await row('the definition under src/ is the laboratory\'s file byte for byte, and the mark on every row is its hash', async () => {
    const lab = readFileSync(join(ROOT, 'scripts/player-measures.mjs'));
    const worker = readFileSync(join(SRC, 'player-measures.js'));
    expect('same bytes', Buffer.compare(lab, worker), 0);
    expect('mark', R.DEFINITION_MARK, sha12(lab));
    expect('rows mark', R.ROWS_MARK, `${sha12(lab)}/r${R.ROW_REVISION}`);
  });
  await row('the columns are the definition\'s fifteen values, in its order, and the twelve amounts are the rest', async () => {
    expect('names', Object.keys(R.VALUE_COLS), [...D.VALUE_NAMES]);
    expect('amounts', [...R.COUNT_COLS], Object.values(R.VALUE_COLS).filter((c) => !['minutes', 'start', 'position'].includes(c)));
    const db = new DatabaseSync(':memory:');
    for (const ddl of R.TABLES) db.exec(ddl);
    const names = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
    expect('match columns', names('bsd_player_match'), ['event_id', 'player_id', 'competition', 'season_id', 'event_date', 'team_id', 'side', ...Object.values(R.VALUE_COLS), 'unknown', 'definition', 'written_at']);
    expect('season columns', names('bsd_player_season').length, 12 + 4 * 12 + 2);
    expect('no column for the provider\'s own rating', [...names('bsd_player_match'), ...names('bsd_player_season')].filter((c) => /rating/i.test(c)), []);
  });
  await row('the eleven competitions and last season\'s ids are the ones step 1 read', async () => {
    const record = JSON.parse(readFileSync(join(ROOT, 'outbox/bsd-player-numbers-20261231T224927Z.json'), 'utf8')).perLeague;
    expect('league ids', { ...R.COMPETITIONS }, Object.fromEntries(Object.entries(record).map(([slug, v]) => [slug, v.id])));
    expect('last season', [...R.LAST_SEASON_IDS], Object.keys(R.COMPETITIONS).map((slug) => record[slug].previous.season_id));
    expect('this season is never on the list', Object.keys(R.COMPETITIONS).filter((slug) => R.LAST_SEASON_IDS.includes(record[slug].current.season_id)), []);
  });
  await row('the finishing pass still gives a match up at the number this file reports, and the shot rules are the ones revision 1 was written for', async () => {
    expect('tries', Number(/const MAX_TRIES = (\d+);/.exec(readFileSync(join(SRC, 'bsd-finalize.js'), 'utf8'))[1]), R.FINALIZE_MAX_TRIES);
    const shot = readFileSync(join(SRC, 'shot-figures.js'), 'utf8').split('\n').filter((l) => /^export const (countsAsShot|isOnTarget) = /.test(l));
    // a change to either line changes what a stored shot count means: raise ROW_REVISION in src/player-rows.js and add the new hash here
    expect('shot rules', { [R.ROW_REVISION]: sha12(shot.join('\n')) }, { 1: '93f75b00fbf1' });
  });

  // ── which matches ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  await row('a match is a folder with incidents.json in one of the eleven competitions; another competition is counted and left', async () => {
    const b = bucket();
    seed(b, made(1), { filed: true });
    seed(b, made(2), { final: false, tries: 8, lineups: false });
    seed(b, made(3), { prefix: 'wc26' });
    b.seed('bsd/epl/4/stats.json', {}, 30);                              // no incidents.json: not a match
    b.seed('bsd-players/epl/9/event.json', {}, 2);                       // files of a match the store does not hold
    b.seed('bsd/epl/1/incidents.first.json', {}, 30);                    // the first capture the finishing pass keeps: not a file of these rows
    const { matches, outside, orphans } = await listingOf(b);
    expect('keys', [...matches.keys()], ['epl/1', 'epl/2']);
    expect('outside and orphans', [outside, orphans], [1, 1]);
    const one = matches.get('epl/1'), two = matches.get('epl/2');
    expect('files of 1', Object.keys(one.files).sort(), ['event', 'incidents', 'lineups', 'playerStats', 'stats']);
    expect('etag', one.files.event, b.etag('bsd-players/epl/1/event.json'));
    expect('final, tries, filed', [one.final, one.finalizeTries, R.isFiled(one), two.final, two.finalizeTries, R.isFiled(two)], [true, 0, true, false, 8, false]);
    expect('uploaded', one.uploaded, NOW - 30 * HOUR);
  });
  await row('the matches to ask: not filed, final, settled, not given up, oldest first; every match is counted once', async () => {
    const b = bucket();
    seed(b, made(1), { filed: true });
    seed(b, made(2), { hoursAgo: 5 });
    seed(b, made(3), { hoursAgo: 9 });
    seed(b, made(4), { final: false });
    seed(b, made(5), { hoursAgo: 0.5 });
    seed(b, made(6));
    const { matches } = await listingOf(b);
    const ledger = { 'epl/6': { reason: 'rows_empty', tries: 3, first: AT, last: AT } };
    const worker = R.filesTodo(matches, { now: NOW, ledger });
    expect('order', worker.todo.map((m) => m.id), ['3', '2']);
    expect('counts', worker.counts, { matches: 6, filed: 1, givenUp: 1, notFinal: 1, tooFresh: 1, todo: 2 });
    const runner = R.filesTodo(matches, { now: NOW, ledger: {}, needFinal: false });
    expect('the runner cannot see the mark, so it asks; two of the same age go by key', runner.todo.map((m) => m.id), ['4', '6', '3', '2']);
    expect('runner counts', runner.counts, { matches: 6, filed: 1, givenUp: 0, notFinal: 0, tooFresh: 1, todo: 4 });
  });
  await row('an event answer is kept only when it is the asked event, in the folder\'s competition, finished, settled, with two teams and a season', async () => {
    const ok = made(7).event;
    const verdict = (patch, id = '7', prefix = 'epl') => { const v = R.acceptEvent(patch === null ? null : { ...ok, ...patch }, id, prefix, NOW); return v.ok ? 'ok' : v.reason; };
    expect('verdicts', [
      verdict({}), verdict(null), verdict({ id: 8 }), verdict({}, '7', 'mls'), verdict({ league_id: undefined }), verdict({ status: 'postponed' }), verdict({ status: undefined }),
      verdict({ event_date: 'soon' }), verdict({ event_date: new Date(NOW - 0.5 * HOUR).toISOString() }), verdict({ away_team_id: HOME }), verdict({ home_team_id: null }),
      verdict({ season_id: null }), verdict({ season_id: '1058' }),
    ], ['ok', 'not_json_object', 'event_mismatch', 'league_mismatch:1', 'league_mismatch:league-absent', 'not_finished:postponed', 'not_finished:status-absent',
      'kickoff_absent', 'not_settled', 'teams_absent', 'teams_absent', 'season_absent', 'ok']);
  });
  await row('a player answer is kept only when it is about the asked event and has eleven rows for each of the event\'s two teams', async () => {
    const m = made(7);
    const verdict = (patch) => { const v = R.acceptPlayerStats(patch === null ? [] : { ...m.playerStats, ...patch }, '7', m.event); return v.ok ? [v.rows, v.home, v.away] : v.reason; };
    const rowsOf = (keep) => m.playerStats.player_stats.filter(keep);
    expect('verdicts', [
      verdict({}), verdict(null), verdict({ event_id: 8 }), verdict({ player_stats: undefined }), verdict({ player_stats: [] }), verdict({ player_stats: [1] }),
      verdict({ player_stats: rowsOf((r) => r.player_id !== 34) }), verdict({ player_stats: rowsOf((r) => r.team_id === HOME || r.player_id <= 30) }),
      verdict({ player_stats: m.playerStats.player_stats.map((r) => (r.team_id === HOME ? { ...r, team_id: 999 } : r)) }),
    ], [[28, 14, 14], 'not_json_object', 'event_mismatch', 'rows_absent', 'rows_empty', 'rows_malformed', [27, 14, 13], 'thin:away:10', 'thin:home:0']);
  });

  // ── what a row holds ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const read = (m, more = {}) => R.rowsOfMatch({ prefix: 'epl', id: m.id, final: true, event: m.event, playerStats: m.playerStats, stats: m.stats, lineups: m.lineups, incidents: m.incidents, ...more }, AT);
  await row('one row a player, the fifteen values and nothing of the provider\'s row beyond them', async () => {
    const m = made(7);
    const r = read(m);
    expect('ok and rows', [r.ok, r.rows.length], [true, 28]);
    expect('match', r.match, { event_id: 7, competition: 'epl', season_id: 1058, event_date: m.event.event_date, home_team_id: HOME, away_team_id: AWAY });
    expect('player 9', r.rows.find((x) => x.player_id === 9), {
      event_id: 7, player_id: 9, competition: 'epl', season_id: 1058, event_date: m.event.event_date, team_id: HOME, side: 'home',
      minutes: 90, start: 1, position: 'F', shot: 2, on_target: 1, xg: 0.5, goal: 1, assist: 0, pass: 19, tackle: 0, interception: 0, duel_won: 4, duel_lost: 1, yellow: 0, red: 0,
      unknown: null, definition: R.ROWS_MARK, written_at: AT,
    });
    const of = (p) => r.rows.find((x) => x.player_id === p);
    expect('booked, sent off, assisted', [of(3).yellow, of(3).red, of(22).yellow, of(22).red, of(2).assist, of(29).shot, of(29).on_target, of(29).xg], [1, 0, 0, 1, 1, 1, 1, 0.25]);
    expect('a substitute who did not play', [of(13).start, of(13).minutes, of(13).position, of(13).unknown], [0, 0, null, JSON.stringify({ position: 'the position list does not carry their id' })]);
    expect('notes', r.notes, { rows: 28, rowsWithoutId: 0, idsWithTwoRows: 0, safeguarded: [], unclaimed: { goals: 0, cards: 0, shots: 0 } });
  });
  await row('what is not recorded is NULL with its reason, never 0', async () => {
    const noXg = read(made(7, { hasXg: false }));
    expect('no expected goals', [noXg.rows[8].xg, JSON.parse(noXg.rows[8].unknown).xg, noXg.rows[8].shot], [null, 'the provider says the match has no expected goals', 2]);
    const noSheet = read(made(7), { lineups: null });
    expect('no team sheet', [noSheet.rows[8].start, JSON.parse(noSheet.rows[8].unknown).start], [null, 'the team sheet was not read']);
    const silent = read(made(7, { patch: (m) => { for (const r of m.playerStats.player_stats) delete r.total_tackle; } }));
    expect('a missing key', [silent.rows[1].tackle, JSON.parse(silent.rows[1].unknown).tackle], [null, 'their row does not record it']);
    const zeros = read(made(7, { patch: (m) => { for (const r of m.playerStats.player_stats) r.interception = 0; } }));
    expect('0 for every player', [zeros.rows[2].interception, zeros.notes.safeguarded], [null, ['interception']]);
  });
  await row('last season\'s start is unknown by the owner\'s ruling, whatever the sheet says; this season\'s is read', async () => {
    const last = read(made(7, { season: 337 }));
    expect('last season', [last.rows.filter((x) => x.start !== null).length, JSON.parse(last.rows[0].unknown).start], [0, D.WHY.startRuling]);
    expect('this season', read(made(7, { season: 1058 })).rows.filter((x) => x.start === null).length, 0);
    expect('the ids are not in time order: 1606 is this season', read(made(7, { season: 1606, league: 83 }), { prefix: 'conference' }).rows.filter((x) => x.start === null).length, 0);
  });
  await row('a match is read only when the finishing pass marked it and the provider calls it finished', async () => {
    const m = made(7);
    expect('no mark', [read(m, { final: false }).ok, read(m, { final: false }).reason, read(m, { final: 'true' }).ok], [false, 'the match is not finished', false]);
    const open = read(made(7, { patch: (x) => { x.event.status = 'inprogress'; } }));
    expect('not finished', [open.ok, open.reason, open.match.season_id], [false, 'the stored event is not one to read: not_finished:inprogress', null]);
    const other = read(m, { prefix: 'mls' });
    expect('another competition\'s folder', [other.ok, other.reason], [false, 'the stored event is not one to read: league_mismatch:1']);
    const noIds = read(made(7, { patch: (x) => { for (const r of x.playerStats.player_stats) delete r.player_id; } }));
    expect('no ids', [noIds.ok, noIds.reason], [false, 'no player row carries an id']);
  });
  await row('the inputs mark names the five files, and a match is written again when a file or the definition changes', async () => {
    expect('mark', R.inputsMark({ event: 'a', stats: 'c', incidents: 'e', playerStats: 'b' }), 'event=a playerStats=b stats=c lineups=- incidents=e');
    const b = bucket();
    seed(b, made(1), { filed: true }); seed(b, made(2), { filed: true }); seed(b, made(3), { filed: true }); seed(b, made(4), { filed: true, final: false }); seed(b, made(5));
    const { matches } = await listingOf(b);
    const current = (id) => ({ definition: R.ROWS_MARK, inputs: R.inputsMark(matches.get(`epl/${id}`).files) });
    const status = new Map([['epl/1', current(1)], ['epl/2', { ...current(2), inputs: 'event=x' }], ['epl/3', { ...current(3), definition: 'older/r1' }]]);
    const plan = R.rowsTodo(matches, status);
    expect('todo', plan.todo.map((m) => m.id), ['2', '3']);
    expect('counts', plan.counts, { matches: 5, notFinal: 1, notFiled: 1, current: 1, todo: 2 });
  });

  // ── the files pass ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  await row('both answers are asked with the provider\'s three headers and stored as the bytes it sent', async () => {
    const b = bucket(), m = made(1);
    seed(b, m);
    const p = bsd({ 1: { event: { raw: asSent(m.event) }, playerStats: { raw: asSent(m.playerStats) } } });
    const done = await files(b, p);
    expect('asked', p.paths(), ['1/', '1/player-stats/']);
    expect('headers', p.asked.map((a) => [a.headers.Authorization, a.headers['User-Agent'], a.headers.Accept]), [['Token tok', 'FIELD/1.0', 'application/json'], ['Token tok', 'FIELD/1.0', 'application/json']]);
    expect('bytes', [b.text('bsd-players/epl/1/event.json'), b.text('bsd-players/epl/1/player-stats.json')], [asSent(m.event), asSent(m.playerStats)]);
    expect('the provider\'s whole row is in the file', b.json('bsd-players/epl/1/player-stats.json').player_stats[0].rating, 7.1);
    expect('metadata', b.meta('bsd-players/epl/1/player-stats.json'), { type: 'player-stats', captured: AT, source: 'player-lane' });
    expect('answer', [done.asked, done.calls, done.written, done.refused, done.stopped, done.ended, done.error], [1, 2, 1, 0, null, null, null]);
    expect('nothing under bsd/ was written', b.puts.filter((k) => k.startsWith('bsd/')), []);
    expect('no ledger for a clean pass', b.held.has(R.LEDGER_KEY), false);
  });
  await row('a match with no full-time mark is not asked by the hourly pass', async () => {
    const b = bucket(), m = made(1);
    seed(b, m, { final: false });
    const p = bsd(answers(m));
    const done = await files(b, p);
    expect('worker', [p.asked.length, done.notFinal, done.todo], [0, 1, 0]);
    const runner = await files(b, p, { needFinal: false });
    expect('runner', [runner.written, b.held.has('bsd-players/epl/1/event.json')], [1, true]);
  });
  await row('an event the provider does not call finished is one try, and its player rows are not asked for', async () => {
    const b = bucket(), m = made(1, { patch: (x) => { x.event.status = 'postponed'; } });
    seed(b, m);
    const p = bsd(answers(m));
    const done = await files(b, p);
    expect('asked', p.paths(), ['1/']);
    expect('answer', [done.refused, done.written, done.refusals], [1, 0, [{ match: 'epl/1', reason: 'not_finished:postponed' }]]);
    expect('ledger', b.json(R.LEDGER_KEY), { 'epl/1': { reason: 'not_finished:postponed', tries: 1, first: AT, last: AT } });
    expect('nothing stored', [...b.held.keys()].filter((k) => k.startsWith('bsd-players/')), []);
  });
  await row('a thin player answer is a try and stores neither file; a 404 is named for the answer it was', async () => {
    const b = bucket(), thin = made(1, { patch: (x) => { x.playerStats.player_stats = x.playerStats.player_stats.filter((r) => r.team_id === HOME || r.player_id <= 30); } }), gone = made(2);
    seed(b, thin, { hoursAgo: 40 }); seed(b, gone);
    const p = bsd({ ...answers(thin), 2: { event: gone.event, playerStats: { http: 404 } } });
    const done = await files(b, p);
    expect('refusals', done.refusals, [{ match: 'epl/1', reason: 'thin:away:10' }, { match: 'epl/2', reason: 'player-stats_http_404' }]);
    expect('nothing stored', [...b.held.keys()].filter((k) => k.startsWith('bsd-players/')), []);
    expect('tries', Object.values(b.json(R.LEDGER_KEY)).map((e) => e.tries), [1, 1]);
  });
  await row('a 429 ends the pass at once, records no try, and asks nothing more', async () => {
    const b = bucket(), one = made(1), two = made(2), three = made(3);
    seed(b, one, { hoursAgo: 50 }); seed(b, two, { hoursAgo: 40 }); seed(b, three);
    const p = bsd({ ...answers(one, three), 2: { event: two.event, playerStats: { http: 429 } } });
    const done = await files(b, p);
    expect('asked', p.paths(), ['1/', '1/player-stats/', '2/', '2/player-stats/']);
    expect('answer', [done.written, done.stopped, done.ended, done.refused], [1, 429, 'provider-stop', 0]);
    expect('no ledger', b.held.has(R.LEDGER_KEY), false);
    for (const code of [401, 402, 403]) {
      const q = bsd({ 1: { event: { http: code } } }), c = bucket();
      seed(c, one); seed(c, two);
      expect(`a ${code} too`, [(await files(c, q)).stopped, q.asked.length], [code, 1]);
    }
  });
  await row('an answer that is not an answer is not a try: the match waits six hours; three in a row end the pass and record nothing', async () => {
    const b = bucket(), ms = [1, 2, 3, 4, 5].map((i) => made(i));
    ms.forEach((m, i) => seed(b, m, { hoursAgo: 60 - i }));
    const p = bsd({ ...answers(ms[1]), 1: { event: { http: 500 } }, 3: { event: 'throw' }, 4: { event: ms[3].event, playerStats: { http: 503 } }, 5: { event: { http: 502 } } });
    const done = await files(b, p);
    expect('asked', p.paths(), ['1/', '2/', '2/player-stats/', '3/', '4/', '4/player-stats/', '5/']);
    expect('answer', [done.transient, done.written, done.refused, done.ended], [4, 1, 0, null]);
    // 3 failed, 4 answered its event (the streak starts again) and failed its player rows, 5 failed: two in a row at the end, so all four are held back
    expect('held back, no try counted', b.json(R.LEDGER_KEY), Object.fromEntries(['1', '3', '4', '5'].map((i) => [`epl/${i}`, { reason: 'transient', tries: 0, first: AT, last: AT }])));
    const c = bucket();
    ms.forEach((m, i) => seed(c, m, { hoursAgo: 60 - i }));
    const q = bsd({ ...answers(ms[0]), 2: { event: { http: 500 } }, 3: { event: 'throw' }, 4: { event: { http: 504 } } });
    const ended = await files(c, q);
    expect('three in a row', [q.paths(), ended.ended, ended.written, c.held.has(R.LEDGER_KEY)], [['1/', '1/player-stats/', '2/', '3/', '4/'], 'transient-streak', 1, false]);
  });
  await row('a refused match is asked again after six hours, and never after three refusals', async () => {
    const b = bucket(), m = made(1), n = made(2), o = made(3);
    seed(b, m, { hoursAgo: 50 }); seed(b, n, { hoursAgo: 40 }); seed(b, o);
    const ago = (h) => new Date(NOW - h * HOUR).toISOString();
    b.seed(R.LEDGER_KEY, { 'epl/1': { reason: 'rows_empty', tries: 1, first: ago(1), last: ago(1) }, 'epl/2': { reason: 'rows_empty', tries: 2, first: ago(20), last: ago(7) }, 'epl/3': { reason: 'rows_empty', tries: 3, first: ago(40), last: ago(20) } });
    const p = bsd(answers(m, n, o));
    const done = await files(b, p);
    expect('asked', p.paths(), ['2/', '2/player-stats/']);
    expect('answer', [done.waiting, done.givenUp, done.written], [1, 1, 1]);
    expect('the accepted match leaves the ledger', Object.keys(b.json(R.LEDGER_KEY)), ['epl/1', 'epl/3']);
  });
  await row('a pass asks ten matches and no more; the runner\'s caps hold', async () => {
    const b = bucket(), ms = Array.from({ length: 12 }, (_, i) => made(i + 1));
    ms.forEach((m, i) => seed(b, m, { hoursAgo: 60 - i }));
    const p = bsd(answers(...ms));
    const done = await files(b, p);
    expect('ten', [done.asked, done.written, done.todo, p.asked.length], [10, 10, 12, 20]);
    const c = bucket();
    ms.forEach((m, i) => seed(c, m, { hoursAgo: 60 - i }));
    const q = bsd(answers(...ms));
    const capped = await files(c, q, { perRun: 100, maxCalls: 7 });
    expect('a match is never started without two calls left', [capped.calls, capped.written, capped.ended, q.asked.length], [6, 3, 'call-cap', 6]);
    const d = bucket();
    ms.forEach((m, i) => seed(d, m, { hoursAgo: 60 - i }));
    const r = bsd(Object.fromEntries(ms.map((m) => [m.id, { event: { ...m.event, status: 'cancelled' } }])));
    const ago = new Date(NOW - 30 * HOUR).toISOString();
    d.seed(R.LEDGER_KEY, { 'epl/2': { reason: 'rows_empty', tries: 1, first: ago, last: ago } });
    const streak = await files(d, r, { perRun: 100, refusedStreak: 4 });
    expect('refusals in a row end a run', [streak.refused, streak.uncounted, streak.ended, r.asked.length], [4, 4, 'refused-streak', 4]);
    expect('and none of them is a try: the ledger is as it was', d.json(R.LEDGER_KEY), { 'epl/2': { reason: 'rows_empty', tries: 1, first: ago, last: ago } });
    const e = bucket();
    ms.forEach((m, i) => seed(e, m, { hoursAgo: 60 - i }));
    const mixed = await files(e, bsd({ ...answers(ms[2]), ...Object.fromEntries([0, 1, 3, 4, 5].map((i) => [ms[i].id, { event: { ...ms[i].event, status: 'cancelled' } }])) }), { perRun: 6, refusedStreak: 3 });
    expect('an accepted match between them starts the count again', [mixed.refused, mixed.written, mixed.uncounted, mixed.ended, Object.keys(e.json(R.LEDGER_KEY))], [5, 1, 3, 'refused-streak', ['epl/1', 'epl/2']]);
  });
  await row('a ledger that does not read is never replaced, and the pass asks nothing', async () => {
    for (const bad of ['{ not json', '[]', 'null']) {
      const b = bucket(), m = made(1);
      seed(b, m);
      b.seed(R.LEDGER_KEY, bad);
      const p = bsd(answers(m));
      const done = await files(b, p);
      expect(`ledger ${bad}`, [done.ledger, done.error, p.asked.length, b.text(R.LEDGER_KEY)], ['corrupt', null, 0, bad]);
    }
  });
  await row('a failed write is an error of this pass alone: the match is taken up again whole', async () => {
    const b = bucket(), m = made(1);
    seed(b, m);
    b.failPutOn((k) => k.endsWith('/player-stats.json'));
    const p = bsd(answers(m));
    const done = await files(b, p);
    expect('answer', [done.error, done.written], ['R2 down', 0]);
    expect('not filed', R.isFiled((await listingOf(b)).matches.get('epl/1')), false);
    b.failPutOn(null);
    expect('next pass', [(await files(b, p)).written, R.isFiled((await listingOf(b)).matches.get('epl/1'))], [1, true]);
  });

  // ── the rows pass ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  await row('a finished, filed match gets its rows and one status row, in one batch, with no request to the provider', async () => {
    const b = bucket(), db = d1(), m = made(1);
    seed(b, m, { filed: true });
    const done = await rows(b, db);
    expect('answer', [done.todo, done.written, done.refused, done.failed, done.playerRows, done.seasons, done.error], [1, 1, 0, 0, 28, 1, null]);
    expect('player 9', playerRow(db, 1, 9), {
      event_id: 1, player_id: 9, competition: 'epl', season_id: 1058, event_date: m.event.event_date, team_id: HOME, side: 'home',
      minutes: 90, start: 1, position: 'F', shot: 2, on_target: 1, xg: 0.5, goal: 1, assist: 0, pass: 19, tackle: 0, interception: 0, duel_won: 4, duel_lost: 1, yellow: 0, red: 0,
      unknown: null, definition: R.ROWS_MARK, written_at: AT,
    });
    expect('unknown is NULL in the table', db.get('SELECT position, unknown FROM bsd_player_match WHERE event_id = 1 AND player_id = 13'), { position: null, unknown: JSON.stringify({ position: 'the position list does not carry their id' }) });
    const files5 = (await listingOf(b)).matches.get('epl/1').files;
    expect('status', db.get('SELECT * FROM bsd_player_match_status'), {
      competition: 'epl', event_id: 1, season_id: 1058, event_date: m.event.event_date, home_team_id: HOME, away_team_id: AWAY, outcome: 'rows', reason: null, player_rows: 28,
      notes: JSON.stringify({ rows: 28, rowsWithoutId: 0, idsWithTwoRows: 0, safeguarded: [], unclaimed: { goals: 0, cards: 0, shots: 0 } }), inputs: R.inputsMark(files5), definition: R.ROWS_MARK, written_at: AT,
    });
    expect('one batch for the match', db.log.batches, 1 + 2);            // the match, then the season's sums and its position figures
    expect('the store is only read', b.puts, []);
  });
  await row('a second pass writes nothing; a file that changes or another definition writes the match again', async () => {
    const b = bucket(), db = d1(), m = made(1);
    seed(b, m, { filed: true, lineups: false });
    await rows(b, db);
    expect('no sheet yet', playerRow(db, 1, 9).start, null);
    const again = await rows(b, db);
    expect('second pass', [again.current, again.todo, again.written, again.seasons], [1, 0, 0, 0]);
    b.seed('bsd/epl/1/lineups.json', m.lineups, 1, { type: 'lineups' });
    const later = await L.writePlayerRows({ matches: (await listingOf(b)).matches, bucket: b, db, now: NOW + HOUR });
    expect('the sheet arrived', [later.done.written, later.done.seasons, playerRow(db, 1, 9).start, playerRow(db, 1, 9).written_at], [1, 1, 1, new Date(NOW + HOUR).toISOString()]);
    expect('still one row a player', count(db, 'bsd_player_match'), 28);
    db.db.exec("UPDATE bsd_player_match_status SET definition = 'older/r1'");
    expect('another definition', (await rows(b, db)).written, 1);
    expect('its mark', db.get('SELECT definition FROM bsd_player_match_status').definition, R.ROWS_MARK);
  });
  await row('a match the definition will not read leaves a reason and no rows, and loses rows it had', async () => {
    const b = bucket(), db = d1(), m = made(1);
    seed(b, m, { filed: true });
    await rows(b, db);
    expect('rows', count(db, 'bsd_player_match'), 28);
    b.seed('bsd-players/epl/1/event.json', { ...m.event, status: 'postponed' }, 1);
    const done = await rows(b, db);
    expect('answer', [done.written, done.refused, done.seasons], [0, 1, 1]);
    expect('no rows', count(db, 'bsd_player_match'), 0);
    expect('status', db.get('SELECT outcome, reason, player_rows, season_id FROM bsd_player_match_status'), { outcome: 'refused', reason: 'the stored event is not one to read: not_finished:postponed', player_rows: 0, season_id: null });
    expect('the season it left is worked out again', count(db, 'bsd_player_season'), 0);
    expect('and it is not asked again while nothing changes', (await rows(b, db)).todo, 0);
  });
  await row('a stored file that is gone or does not decode refuses the match by name', async () => {
    const b = bucket(), db = d1();
    for (const [id, key, text] of [[1, 'bsd-players/epl/1/player-stats.json', '{ cut'], [2, 'bsd/epl/2/lineups.json', 'x'], [3, 'bsd/epl/3/stats.json', null]]) {
      seed(b, made(id), { filed: true });
      if (text === null) b.held.delete(key); else b.seed(key, text, 1);
    }
    const done = await rows(b, db);
    expect('answer', [done.refused, done.written], [3, 0]);
    expect('reasons', db.all('SELECT event_id, reason FROM bsd_player_match_status ORDER BY event_id').map((r) => r.reason),
      ['the stored player rows did not decode', 'the stored team sheet did not decode', 'the stored match statistics file is gone']);
  });
  await row('one competition\'s folder cannot remove another\'s rows for the same event id', async () => {
    const b = bucket(), db = d1(), m = made(5);
    seed(b, m, { filed: true });
    await rows(b, db);
    seed(b, m, { prefix: 'mls', filed: true });                          // the same event under another competition's folder
    const done = await rows(b, db);
    expect('refused', [done.refused, db.get("SELECT reason FROM bsd_player_match_status WHERE competition = 'mls'").reason], [1, 'the stored event is not one to read: league_mismatch:1']);
    expect('the first competition keeps its rows', count(db, 'bsd_player_match', "competition = 'epl' AND event_id = 5"), 28);
  });
  await row('a match whose batch fails has no rows at all, is tried by the next pass, and does not stop the others', async () => {
    const b = bucket(), db = d1();
    seed(b, made(1), { filed: true, hoursAgo: 50 }); seed(b, made(2), { filed: true, hoursAgo: 40 }); seed(b, made(3), { filed: true });
    db.failOn((sql, args) => sql.startsWith('INSERT INTO bsd_player_match ') && args[0] === 2 && args[1] === 30);
    const done = await rows(b, db);
    expect('answer', [done.written, done.failed, done.error], [2, 1, null]);
    expect('all or nothing', [count(db, 'bsd_player_match', 'event_id = 2'), count(db, 'bsd_player_match_status', 'event_id = 2'), count(db, 'bsd_player_match')], [0, 0, 56]);
    db.failOn(null);
    expect('next pass', [(await rows(b, db)).written, count(db, 'bsd_player_match')], [1, 84]);
  });
  await row('a match whose mark is gone by the time its stored copy is read is not read', async () => {
    const b = bucket(), db = d1(), m = made(1);
    seed(b, m, { filed: true });
    const { matches } = await listingOf(b);
    b.seed('bsd/epl/1/incidents.json', m.incidents, 30, {});             // a later capture wrote the same text again, without the mark
    const { done } = await L.writePlayerRows({ matches, bucket: b, db, now: NOW });
    expect('answer', [done.written, done.refused, db.get('SELECT reason FROM bsd_player_match_status').reason, count(db, 'bsd_player_match')], [0, 1, 'the match is not finished', 0]);
  });
  await row('a pass writes no more matches than its cap, oldest first', async () => {
    const b = bucket(), db = d1();
    [1, 2, 3, 4].forEach((i) => seed(b, made(i), { filed: true, hoursAgo: 60 - i }));
    const done = await rows(b, db, { perRun: 3 });
    expect('answer', [done.todo, done.written], [4, 3]);
    expect('which', db.all('SELECT event_id FROM bsd_player_match_status ORDER BY event_id').map((r) => r.event_id), [1, 2, 3]);
  });

  // ── the season and position figures ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  // Five matches of one season. The fifth has no expected goals. Player 8 is listed M in two, F in two and not at all in the fifth; player 28 is never listed.
  const season = () => [1, 2, 3, 4, 5].map((i) => made(i, {
    kickoffHoursAgo: 30 + i, hasXg: i !== 5,
    patch: (m) => {
      const lists = m.stats.average_positions;
      lists.away = lists.away.filter((p) => p.player_id !== 28);
      if (i === 5) lists.home = lists.home.filter((p) => p.player_id !== 8);
      else if (i >= 3) lists.home.find((p) => p.player_id === 8).pos = 'F';
    },
  }));
  await row('a season row is the sum of a player\'s match rows, and a rate\'s amount and minutes come from the same matches', async () => {
    const b = bucket(), db = d1(), ms = season();
    ms.forEach((m) => seed(b, m, { filed: true }));
    const done = await rows(b, db);
    expect('answer', [done.written, done.playerRows, done.seasons], [5, 140, 1]);
    const nine = db.get("SELECT * FROM bsd_player_season WHERE competition = 'epl' AND season_id = 1058 AND player_id = 9");
    const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
    expect('player 9', pick(nine, ['matches', 'minutes', 'minutes_matches', 'starts', 'start_matches', 'minutes_g', 'minutes_d', 'minutes_m', 'minutes_f']), { matches: 5, minutes: 450, minutes_matches: 5, starts: 5, start_matches: 5, minutes_g: 0, minutes_d: 0, minutes_m: 0, minutes_f: 450 });
    expect('shots', pick(nine, ['shot_sum', 'shot_matches', 'shot_p90_sum', 'shot_p90_minutes', 'on_target_sum', 'goal_sum', 'pass_sum', 'duel_won_sum', 'duel_lost_sum', 'yellow_sum', 'red_sum']),
      { shot_sum: 10, shot_matches: 5, shot_p90_sum: 10, shot_p90_minutes: 450, on_target_sum: 5, goal_sum: 5, pass_sum: 95, duel_won_sum: 20, duel_lost_sum: 5, yellow_sum: 0, red_sum: 0 });
    expect('expected goals are known in four of the five', pick(nine, ['xg_sum', 'xg_matches', 'xg_p90_sum', 'xg_p90_minutes']), { xg_sum: 2, xg_matches: 4, xg_p90_sum: 2, xg_p90_minutes: 360 });
    expect('last match and when', [nine.last_event_date, nine.computed_at], [ms[0].event.event_date, AT]);
    expect('a man who moved', pick(db.get('SELECT * FROM bsd_player_season WHERE player_id = 8'), ['minutes', 'minutes_m', 'minutes_f']), { minutes: 450, minutes_m: 180, minutes_f: 180 });
    expect('one row a player', count(db, 'bsd_player_season'), 28);
  });
  await row('a measure never recorded for a player sums to NULL over 0 matches, not to 0', async () => {
    const b = bucket(), db = d1();
    [1, 2].forEach((i) => seed(b, made(i, { hasXg: false, patch: (m) => { for (const r of m.playerStats.player_stats) delete r.total_pass; } }), { filed: true }));
    await rows(b, db);
    expect('sums', db.get('SELECT xg_sum, xg_matches, xg_p90_sum, xg_p90_minutes, pass_sum, pass_matches, shot_sum, minutes FROM bsd_player_season WHERE player_id = 9'),
      { xg_sum: null, xg_matches: 0, xg_p90_sum: null, xg_p90_minutes: 0, pass_sum: null, pass_matches: 0, shot_sum: 4, minutes: 180 });
    const c = bucket(), dc = d1();
    seed(c, made(1, { season: 337 }), { filed: true });
    await rows(c, dc);
    expect('last season', dc.get('SELECT starts, start_matches, matches FROM bsd_player_season WHERE season_id = 337 AND player_id = 9'), { starts: null, start_matches: 0, matches: 1 });
  });
  await row('the position figures: same position, 450 minutes or more, each measure on its own, and everyone left out is counted', async () => {
    const b = bucket(), db = d1();
    season().forEach((m) => seed(b, m, { filed: true }));
    await rows(b, db);
    const pos = db.all("SELECT * FROM bsd_position_season WHERE competition = 'epl' AND season_id = 1058 ORDER BY position");
    expect('four rows', pos.map((r) => [r.position, r.players]), [['D', 8], ['F', 5], ['G', 2], ['M', 4]]);
    const league = { players: 28, grouped: 19, belowMinutes: 7, tiedPosition: 1, noPosition: 1, minMinutes: 450 };
    expect('who was left out', pos.map((r) => JSON.parse(r.league)), [league, league, league, league]);
    const f = JSON.parse(pos[1].figures), d = JSON.parse(pos[0].figures);
    expect('forwards: shots per 90', f.shot, [0, 0, 0, 1, 2]);
    expect('forwards: goals per 90', f.goal, [0, 0, 0, 0, 1]);
    expect('forwards: nobody has 450 minutes with expected goals recorded', f.xg, []);
    expect('defenders', [d.tackle, d.red, d.interception], [[1, 1, 1, 1, 1, 1, 1, 1], [0, 0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0, 2]]);
    expect('every measure has a list', Object.keys(f), [...R.COUNT_COLS]);
    expect('computed', pos.map((r) => r.computed_at), [AT, AT, AT, AT]);
  });
  await row('the figures are worked out again only for a season a match was written into, and a pass that died before them is caught up', async () => {
    const b = bucket(), db = d1();
    seed(b, made(1), { filed: true }); seed(b, made(2, { league: 18, season: 158 }), { prefix: 'mls', filed: true });
    expect('two seasons', (await rows(b, db)).seasons, 2);
    expect('none', (await rows(b, db)).seasons, 0);
    seed(b, made(3), { filed: true });
    const later = await L.writePlayerRows({ matches: (await listingOf(b)).matches, bucket: b, db, now: NOW + HOUR });
    expect('one', [later.done.written, later.done.seasons], [1, 1]);
    expect('which', db.all('SELECT competition, MIN(computed_at) AS at FROM bsd_position_season GROUP BY competition ORDER BY competition').map((r) => [r.competition, r.at]), [['epl', new Date(NOW + HOUR).toISOString()], ['mls', AT]]);
    // a pass that wrote a match and died before the figures: the rows are newer than the figures
    db.db.exec("UPDATE bsd_position_season SET computed_at = '2026-12-01T00:00:00.000Z' WHERE competition = 'mls'");
    const caught = await L.writePlayerRows({ matches: (await listingOf(b)).matches, bucket: b, db, now: NOW + 2 * HOUR });
    expect('caught up', [caught.done.written, caught.done.seasons], [0, 1]);
  });
  await row('positionFigures alone: a tie names no position, and a measure needs its own 450 minutes', async () => {
    const base = Object.fromEntries(R.COUNT_COLS.flatMap((c) => [[`${c}_p90_sum`, 0], [`${c}_p90_minutes`, 900]]));
    const player = (id, o) => ({ player_id: id, minutes: 900, minutes_g: 0, minutes_d: 0, minutes_m: 0, minutes_f: 0, ...base, ...o });
    const out = R.positionFigures([
      player(1, { minutes_f: 900, goal_p90_sum: 10 }), player(2, { minutes_f: 500, minutes_m: 400, goal_p90_sum: 5, goal_p90_minutes: 449 }), player(3, { minutes_f: 450, minutes_m: 450 }),
      player(4, { minutes: 449, minutes_f: 449 }), player(5, {}), player(6, { minutes_f: 900, goal_p90_sum: null }), player(7, { minutes: null }),
    ]);
    const f = out.find((x) => x.position === 'F');
    expect('group', [f.players, f.figures.goal, f.figures.shot], [3, [1], [0, 0, 0]]);
    expect('league', f.league, { players: 7, grouped: 3, belowMinutes: 2, tiedPosition: 1, noPosition: 1, minMinutes: 450 });
    expect('the other three positions are there, empty', out.map((x) => [x.position, x.players]), [['G', 0], ['D', 0], ['M', 0], ['F', 3]]);
    expect('another threshold can be asked', R.positionFigures([player(4, { minutes: 449, minutes_f: 449 })], 400)[3].players, 1);
  });

  // ── the lane, its record and the route ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  await row('the lane files a newly finished match and writes its rows in the same pass, and leaves a record of where every match stands', async () => {
    const b = bucket(), db = d1();
    const filed = made(1), fresh = made(2), open = made(3), lost = made(4), refused = made(5, { patch: (x) => { x.event.status = 'postponed'; } }), unread = made(6), wc = made(7);
    seed(b, filed, { filed: true, hoursAgo: 50 }); seed(b, fresh, { hoursAgo: 40 }); seed(b, open, { final: false }); seed(b, lost, { final: false, tries: 8 });
    seed(b, refused, { hoursAgo: 45 }); seed(b, unread, { filed: true, hoursAgo: 48 }); seed(b, wc, { prefix: 'wc26' });
    b.seed('bsd-players/epl/6/event.json', { ...unread.event, league_id: 18 }, 2);
    const p = bsd(answers(fresh, refused));
    const out = await lane(b, db, p);
    expect('files', [out.files.asked, out.files.written, out.files.refused], [2, 1, 1]);
    expect('rows', [out.rows.written, out.rows.refused, out.rows.playerRows, out.rows.seasons], [2, 1, 56, 1]);
    expect('outside', [out.outside, out.orphans, out.error, out.definition, out.at], [1, 0, null, R.ROWS_MARK, AT]);
    expect('epl', out.competitions.epl, { stored: 6, final: 4, filed: 3, rows: 2, stale: 0, refused: 1, waitingRows: 0, givenUp: 0, waitingFiles: 1, noFullTime: 1, waitingFullTime: 1 });
    expect('the other ten are there', Object.keys(out.competitions), Object.keys(R.COMPETITIONS));
    const record = b.json(R.RUN_KEY);
    expect('without rows', record.withoutRows.map((w) => [w.id, w.state, w.reason]), [
      ['3', 'waiting-full-time', null], ['4', 'no-full-time', 'the finishing pass asked 8 times and got no full-time copy'],
      ['5', 'waiting-files', 'not_finished:postponed'], ['6', 'refused', 'the stored event is not one to read: league_mismatch:18'],
    ]);
    expect('the count in the log line is the list\'s length', [out.withoutRows, record.withoutRows.length, record.competitions.epl.rows], [4, 4, 2]);
    expect('no player number is in the record', /minutes|"shot"|xg/.test(JSON.stringify(record)), false);
  });
  await row('the lane\'s states: given up, waiting for rows, and rows made from other files', async () => {
    const b = bucket(), db = d1();
    [1, 2, 3].forEach((i) => seed(b, made(i), { filed: i !== 1 }));
    b.seed(R.LEDGER_KEY, { 'epl/1': { reason: 'rows_empty', tries: 3, first: AT, last: AT } });
    const out = await lane(b, db, bsd({}), { rowsPerRun: 1 });
    expect('epl', [out.competitions.epl.givenUp, out.competitions.epl.waitingRows, out.competitions.epl.rows], [1, 1, 1]);
    expect('list', b.json(R.RUN_KEY).withoutRows.map((w) => [w.id, w.state, w.reason]), [['1', 'given-up', 'rows_empty'], ['3', 'waiting-rows', null]]);
    b.seed('bsd/epl/2/stats.json', { ...made(2).stats, shotmap: [] }, 1, { final: 'true' });
    const next = await lane(b, db, bsd({}), { rowsPerRun: 0 });
    expect('stale', [next.competitions.epl.rows, next.competitions.epl.stale], [1, 1]);
  });
  await row('one pass failing does not reach the other, and a lane with no database still files and says so', async () => {
    const b = bucket(), db = d1(), filed = made(1), fresh = made(2);
    seed(b, filed, { filed: true }); seed(b, fresh);
    b.failPutOn((k) => k.startsWith('bsd-players/'));
    const out = await lane(b, db, bsd(answers(fresh)));
    expect('files failed, rows written', [out.files.error, out.rows.written, out.error], ['R2 down', 1, null]);
    const c = bucket(), dc = d1();
    seed(c, filed, { filed: true }); seed(c, fresh);
    dc.failOn((sql) => sql.startsWith('SELECT competition, event_id'));
    const other = await lane(c, dc, bsd(answers(fresh)));
    expect('rows failed, files stored', [other.rows.error, other.files.written, c.held.has('bsd-players/epl/2/event.json')], ['D1 down', 1, true]);
    const e = bucket();
    seed(e, fresh);
    const none = await lane(e, undefined, bsd(answers(fresh)));
    expect('no database', [none.files.written, none.rows.error, e.held.has(R.RUN_KEY)], [1, 'ARCHIVE_DB is not bound', true]);
    const f = bucket();
    f.list = async () => { throw new Error('R2 list down'); };
    const down = await lane(f, d1(), bsd({}));
    expect('a listing that fails is recorded', [down.error, f.json(R.RUN_KEY).error], ['R2 list down', 'R2 list down']);
  });
  await row('the status answer: what the table holds, by competition, and the lane\'s record; no binding is a 503', async () => {
    const b = bucket(), db = d1();
    seed(b, made(1), { filed: true }); seed(b, made(2, { league: 18, season: 158 }), { prefix: 'mls', filed: true }); seed(b, made(3, { patch: (x) => { x.event.status = 'postponed'; } }), { filed: true });
    await lane(b, db, bsd({}));
    const env = { ARCHIVE_DB: db, FIELD_DATA: b };
    const got = await L.readPlayerRowsStatus(env);
    expect('status', got.status, 200);
    expect('table', got.body.table, {
      matches: 3, withRows: 2, refused: 1, playerRows: 56, otherDefinition: 0,
      competitions: {
        epl: { withRows: [1], refused: 1, playerRows: 28, seasons: [1058], bySeason: { 1058: { withRows: 1, refused: 0, playerRows: 28 }, unknown: { withRows: 0, refused: 1, playerRows: 0 } } },
        mls: { withRows: [2], refused: 0, playerRows: 28, seasons: [158], bySeason: { 158: { withRows: 1, refused: 0, playerRows: 28 } } },
      },
      refusedMatches: [{ competition: 'epl', id: '3', reason: 'the stored event is not one to read: not_finished:postponed' }],
    });
    expect('coverage line', got.body.coverage, `3 matches in the status table: 2 with rows (56 player rows), 1 refused; lane record of ${AT}`);
    expect('the lane record', [got.body.lane.at, got.body.lane.withoutRows.length, got.body.definition, got.body.ok], [AT, 1, R.ROWS_MARK, true]);
    expect('no database', (await L.readPlayerRowsStatus({ FIELD_DATA: b })).status, 503);
    expect('no store', (await L.readPlayerRowsStatus({ ARCHIVE_DB: db })).body, { ok: false, error: 'FIELD_DATA not bound' });
    const empty = await L.readPlayerRowsStatus({ ARCHIVE_DB: d1(), FIELD_DATA: bucket() });
    expect('before the first pass', [empty.status, empty.body.table.matches, empty.body.lane, empty.body.coverage], [200, 0, null, '0 matches in the status table: 0 with rows (0 player rows), 0 refused; lane record absent']);
    db.failOn(() => true);
    let threw = null;
    try { await L.readPlayerRowsStatus({ ARCHIVE_DB: db, FIELD_DATA: b }); } catch (e) { threw = e.message; }
    expect('a failed read is thrown to the route', threw, 'D1 down');
  });
  await row('the Worker answers GET /quality/player-rows, turns a failed read into a 503, and runs the lane on the half-hour cron only', async () => {
    const worker = (await import(pathToFileURL(join(SRC, 'index.js')).href)).default;
    const realFetch = globalThis.fetch;
    const ctx = () => { const waiting = []; return { waiting, waitUntil: (w) => waiting.push(w), passThroughOnException() {} }; };
    try {
      const fire = async (cron) => {
        const clock = Date.now();
        const b = bucket(clock), db = d1(), m = made(1, { base: clock });
        seed(b, m);
        globalThis.fetch = bsd(answers(m)).fetchImpl;
        console.log = () => {};
        const c = ctx();
        await worker.scheduled({ cron, scheduledTime: clock }, { FIELD_DATA: b, BSD_API_TOKEN: 't', ARCHIVE_DB: db }, c);
        await Promise.allSettled(c.waiting);
        console.log = log;
        return { b, db };
      };
      const half = await fire('30 * * * *');
      expect('half-hour', [half.b.held.has(R.RUN_KEY), half.b.held.has('bsd-players/epl/1/player-stats.json'), count(half.db, 'bsd_player_match')], [true, true, 28]);
      const five = await fire('*/5 * * * *');
      expect('five-minute', [five.b.held.has(R.RUN_KEY), five.b.held.has('bsd-players/epl/1/player-stats.json')], [false, false]);
      globalThis.fetch = async () => new Response('{}', { status: 404 });
      console.log = () => {};
      const ask = async (env) => {
        const c = ctx();
        const r = await worker.fetch(new Request('https://relay.test/quality/player-rows'), env, c);
        await Promise.allSettled(c.waiting);
        return [r.status, await r.json()];
      };
      const [status, body] = await ask({ ARCHIVE_DB: half.db, FIELD_DATA: half.b });
      const broken = d1();
      broken.failOn(() => true);
      const [failed, why] = await ask({ ARCHIVE_DB: broken, FIELD_DATA: half.b });
      const [unbound] = await ask({ FIELD_DATA: half.b });
      console.log = log;
      expect('route', [status, body.ok, body.table.withRows, body.table.competitions.epl.withRows], [200, true, 1, [1]]);
      expect('a failed read', [failed, why], [503, { ok: false, error: 'query_failed', detail: 'player-rows: D1 down' }]);
      expect('no binding', unbound, 503);
    } finally {
      globalThis.fetch = realFetch;
      console.log = log;
    }
  });

  // ── a past season (player plan step 4, src/player-past.js) ────────────────────────────────────────────────────────────────────────────────
  // A made-up match of last season: the event carries last season's id and a score (1-0, the goal the match events name); no finishing pass has marked it.
  const P = await import(pathToFileURL(join(SRC, 'player-past.js')).href);
  const enc = (t) => new TextEncoder().encode(t);
  const madePast = (id, o = {}) => made(id, { season: o.season ?? 337, league: o.league, kickoffHoursAgo: 24 * 200, patch: (x) => { x.event.home_score = 1; x.event.away_score = 0; if (o.patch) o.patch(x); } });
  const PAST_FILE = { event: 'event', 'player-stats': 'playerStats', stats: 'stats', incidents: 'incidents' };
  const seedPast = (b, m, { prefix = 'epl', hoursAgo = 3, parts = Object.keys(PAST_FILE) } = {}) => { for (const what of parts) b.seed(`bsd-players/past/${prefix}/${m.id}/${what}.json`, m[PAST_FILE[what]], hoursAgo); };
  const playerKeys = async (b) => {
    const keys = [];
    let cursor;
    do {
      const page = await b.list({ prefix: 'bsd-players/', cursor });
      for (const o of page.objects) keys.push({ key: o.key, etag: o.etag, uploaded: o.uploaded });
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return keys;
  };
  // the fill's four hands: answers[id][what] is a body, { raw } (that text, 200), { http } (that status), 'throw' (a network error) or absent (404)
  const pastIo = (answersById, o = {}) => {
    const asked = [], puts = [], ledgerWrites = [];
    return {
      asked, puts, ledgerWrites,
      fetch: async (id, what) => {
        asked.push(`${id}/${what}`);
        const spec = (answersById[id] || {})[what];
        if (spec === 'throw') throw new Error('network');
        if (spec === undefined) return { status: 404, buf: enc('{}') };
        if (Number.isInteger(spec.http)) return { status: spec.http, buf: enc('{}') };
        return { status: 200, buf: enc(typeof spec.raw === 'string' ? spec.raw : JSON.stringify(spec)) };
      },
      put: async (key, buf) => { if (o.failPut && o.failPut(key)) throw new Error('R2 down'); if (o.slowPut) await new Promise((r) => setTimeout(r, 5)); puts.push([key, new TextDecoder().decode(buf)]); },
      readLedger: async () => (o.ledger === undefined ? {} : o.ledger),
      writeLedger: async (next) => { ledgerWrites.push(next); },
    };
  };
  const pastAnswers = (m, patch = {}) => ({ event: m.event, 'player-stats': m.playerStats, stats: m.stats, incidents: m.incidents, ...patch });
  const todoOf = (...ms) => ms.map((m) => ({ key: `epl/${m.id}`, prefix: 'epl', id: m.id }));
  const wholeOf = (...ms) => Object.fromEntries(ms.map((m) => [m.id, pastAnswers(m)]));
  const folderOf = (put) => put[0].split('/')[3];

  await row('last season: the ids are the ruling\'s, one status counts as finished, four things are asked, and the records sit outside the store', async () => {
    expect('the competitions', Object.keys(P.PAST_SEASON), Object.keys(R.COMPETITIONS));
    expect('the season ids are the ones whose start the owner ruled on', Object.values(P.PAST_SEASON), [...R.LAST_SEASON_IDS]);
    expect('finished', P.FINISHED, 'finished');
    expect('the four things', P.PAST_PARTS.map((p) => p.what), ['event', 'player-stats', 'stats', 'incidents']);
    expect('the keys a past match is read from, in the order of the five inputs', P.pastInputKeys('epl', '7'),
      ['bsd-players/past/epl/7/event.json', 'bsd-players/past/epl/7/player-stats.json', 'bsd-players/past/epl/7/stats.json', null, 'bsd-players/past/epl/7/incidents.json']);
    expect('the two records are outside both prefixes', [P.PAST_RUN_KEY, P.PAST_FILL_KEY].map((k) => k.startsWith('ledgers/')), [true, true]);
    expect('the rows pass: its count and its time', [R.ROWS_PER_RUN, R.ROWS_RUN_MS], [1000, 480000]);
  });
  await row('a past match is a folder of four files under bsd-players/past/; a partial folder, another competition\'s and one the store holds are counted and never read', async () => {
    const b = bucket();
    seed(b, made(1), { filed: true }); seed(b, made(2), { filed: true });
    const before = await listingOf(b);
    seedPast(b, madePast(501), { hoursAgo: 5 }); b.seed('bsd-players/past/epl/501/stats.json', madePast(501).stats, 3);
    seedPast(b, madePast(502), { parts: ['event', 'player-stats', 'stats'] });
    seedPast(b, madePast(503), { prefix: 'wc26' });
    seedPast(b, madePast(1));
    b.seed('bsd-players/past/epl/504/lineups.json', {}, 3);
    const after = await listingOf(b);
    expect('this season\'s reading does not see them', [[...after.matches.keys()], after.outside, after.orphans, JSON.stringify([...after.matches.values()])], [[...before.matches.keys()], before.outside, before.orphans, JSON.stringify([...before.matches.values()])]);
    const past = P.pastMatchesFrom(await playerKeys(b), after.matches);
    expect('past matches', [[...past.matches.keys()], past.partial.map((m) => m.key), past.outside, past.shadowed], [['epl/501'], ['epl/502'], 1, 1]);
    const m = past.matches.get('epl/501');
    expect('shaped as a match', [m.past, m.final, m.prefix, m.id, Object.keys(m.files).sort(), m.files.stats, new Date(m.uploaded).toISOString()],
      [true, true, 'epl', '501', ['event', 'incidents', 'playerStats', 'stats'], b.etag('bsd-players/past/epl/501/stats.json'), new Date(NOW - 3 * HOUR).toISOString()]);
    expect('with no store at all, the folder of match 1 is a past match', [...P.pastMatchesFrom(await playerKeys(b)).matches.keys()], ['epl/1', 'epl/501']);
  });
  await row('the fill\'s plan asks only the events the provider calls finished, oldest first in each competition and the competitions in turn; every listed event is counted once', async () => {
    const day = (d) => `2026-05-${String(d).padStart(2, '0')}T14:00:00Z`;
    const hoursAgo = (h) => new Date(NOW - h * HOUR).toISOString();
    const listed = [
      { prefix: 'epl', id: 1, status: 'finished', date: day(9) }, { prefix: 'epl', id: 2, status: 'finished', date: day(2) }, { prefix: 'epl', id: 3, status: 'postponed', date: day(3) },
      { prefix: 'epl', id: 4, status: 'cancelled', date: day(4) }, { prefix: 'epl', id: 5, status: 'finished', date: day(5) }, { prefix: 'epl', id: 6, status: 'finished', date: day(6) },
      { prefix: 'epl', id: 7, status: 'finished', date: day(7) }, { prefix: 'epl', id: 8, status: 'finished', date: day(1) }, { prefix: 'mls', id: 9, status: 'finished', date: day(2) },
      { prefix: 'epl', id: 1, status: 'finished', date: day(9) }, { prefix: 'wc26', id: 10, status: 'finished', date: day(1) }, { prefix: 'epl', id: 11, status: null, date: day(1) },
    ];
    const have = new Map([['epl/5', {}]]);
    const ledger = {
      'epl/6': { reason: 'stats_http_404', tries: 3, first: hoursAgo(30), last: hoursAgo(1) }, 'epl/7': { reason: 'rows_empty', tries: 1, first: hoursAgo(1), last: hoursAgo(1) },
      'epl/8': { reason: 'transient', tries: 0, first: hoursAgo(7), last: hoursAgo(7) }, 'epl/99': { reason: 'rows_empty', tries: 3, first: hoursAgo(9), last: hoursAgo(9) },
    };
    const plan = P.pastTodo(listed, have, { now: NOW, ledger });
    expect('to ask: the oldest of each competition, then the next oldest', plan.todo.map((m) => [m.key, m.prefix, m.id]), [['epl/8', 'epl', '8'], ['mls/9', 'mls', '9'], ['epl/2', 'epl', '2'], ['epl/1', 'epl', '1']]);
    expect('epl', plan.byCompetition.epl, { listed: 9, byStatus: { finished: 6, postponed: 1, cancelled: 1, 'status-absent': 1 }, finished: 6, stored: 1, inStore: 0, givenUp: 1, waiting: 1, toAsk: 3 });
    expect('mls and the total', [plan.byCompetition.mls, plan.counts], [{ listed: 1, byStatus: { finished: 1 }, finished: 1, stored: 0, inStore: 0, givenUp: 0, waiting: 0, toAsk: 1 }, { listed: 10, finished: 7, stored: 1, inStore: 0, givenUp: 1, waiting: 1, todo: 4 }]);
    const held = P.pastTodo(listed, have, { now: NOW, ledger, inStore: new Set(['epl/2', 'epl/5', 'epl/3']) });
    expect('a finished match the store holds is the hourly passes\' own: not asked, not counted as stored, and named', [held.todo.map((m) => m.key), held.counts, held.inStore, held.byCompetition.epl.inStore, plan.inStore],
      [['epl/8', 'mls/9', 'epl/1'], { listed: 10, finished: 7, stored: 0, inStore: 2, givenUp: 1, waiting: 1, todo: 3 }, [{ competition: 'epl', id: '2' }, { competition: 'epl', id: '5' }], 2, []]);
    expect('every competition is there', Object.keys(plan.byCompetition), Object.keys(R.COMPETITIONS));
    expect('each competition\'s finished matches are in one place each', [plan, held].flatMap((p) => Object.values(p.byCompetition)).filter((c) => c.finished !== c.stored + c.inStore + c.givenUp + c.waiting + c.toAsk).length, 0);
    expect('the finished matches not stored that were asked before, by name', plan.notStored, [
      { competition: 'epl', id: '6', state: 'given-up', reason: 'stats_http_404', tries: 3, last: hoursAgo(1) },
      { competition: 'epl', id: '7', state: 'waiting', reason: 'rows_empty', tries: 1, last: hoursAgo(1) },
      { competition: 'epl', id: '8', state: 'to-ask', reason: 'transient', tries: 0, last: hoursAgo(7) },
    ]);
    const record = P.fillRecord(plan, AT);
    expect('the record a run leaves', [record.lane, record.at, record.finished, record.seasons, record.counts, record.competitions.epl.finished, record.notStored.length, P.fillRecord(held, AT).inStore.length], ['past-season-fill', AT, 'finished', { ...P.PAST_SEASON }, plan.counts, 6, 3, 2]);
  });
  await row('a past event is kept only when it is of the competition\'s past season; the statistics and the match events only when they are what they should be', async () => {
    const ev = (o) => madePast(7, o).event;
    expect('last season\'s', P.acceptPastEvent(ev(), '7', 'epl', NOW), { ok: true });
    expect('this season\'s', P.acceptPastEvent(ev({ season: 1058 }), '7', 'epl', NOW), { ok: false, reason: 'season_mismatch:1058' });
    expect('another competition\'s past season', P.acceptPastEvent(ev({ season: 159 }), '7', 'epl', NOW), { ok: false, reason: 'season_mismatch:159' });
    expect('mls', [P.acceptPastEvent(ev({ season: 159, league: 18 }), '7', 'mls', NOW), P.acceptPastEvent(ev({ season: 159, league: 18 }), '7', 'epl', NOW)], [{ ok: true }, { ok: false, reason: 'league_mismatch:18' }]);
    expect('not finished', P.acceptPastEvent({ ...ev(), status: 'postponed' }, '7', 'epl', NOW), { ok: false, reason: 'not_finished:postponed' });
    expect('statistics', [{}, [], null, 'x'].map((v) => P.acceptPastStats(v).ok), [true, false, false, false]);
    expect('match events', [{ incidents: [] }, {}, { incidents: 'none' }, null].map((v) => P.acceptPastIncidents(v)), [{ ok: true }, { ok: false, reason: 'incidents_absent' }, { ok: false, reason: 'incidents_absent' }, { ok: false, reason: 'not_json_object' }]);
  });
  await row('the fill asks four things a match, in order, and stores the four answers as the bytes the provider sent', async () => {
    const a = madePast(501), c = madePast(502, { patch: (x) => { x.incidents.incidents = x.incidents.incidents.filter((i) => i.type !== 'period'); } });
    const sent = { event: asSent(a.event), 'player-stats': asSent(a.playerStats), stats: asSent(a.stats), incidents: asSent(a.incidents) };
    const hands = pastIo({ 501: Object.fromEntries(Object.entries(sent).map(([k, raw]) => [k, { raw }])), 502: pastAnswers(c) });
    const done = await P.capturePastFiles({ todo: todoOf(a, c), io: hands, now: NOW });
    expect('asked', hands.asked, ['501/event', '501/player-stats', '501/stats', '501/incidents', '502/event', '502/player-stats', '502/stats', '502/incidents']);
    expect('stored', hands.puts.map((p) => p[0]).sort(), [501, 502].flatMap((id) => ['event', 'incidents', 'player-stats', 'stats'].map((w) => `bsd-players/past/epl/${id}/${w}.json`)));
    expect('the bytes', Object.fromEntries(hands.puts.filter((p) => folderOf(p) === '501').map((p) => [p[0].split('/').pop().replace('.json', ''), p[1]])), sent);
    expect('counts', [done.written, done.calls, done.asked, done.refused, done.ended, done.error, done.facts], [2, 8, 2, 0, null, null, { epl: { written: 2, fullTimeMark: 1, scoreRead: 2, goalsUnrecorded: 0 } }]);
    expect('nothing to record', hands.ledgerWrites, []);
  });
  await row('a refused answer is one try and stores nothing of the match, whichever of the four it is; a 404 is named for the answer it was', async () => {
    const ms = [501, 502, 503, 504, 505].map((id) => madePast(id));
    const hands = pastIo({
      501: pastAnswers(ms[0], { stats: { http: 404 } }), 502: pastAnswers(ms[1], { incidents: {} }), 503: pastAnswers(ms[2], { event: { ...ms[2].event, season_id: 1058 } }),
      504: pastAnswers(ms[3], { 'player-stats': { event_id: 504, player_stats: [] } }), 505: pastAnswers(ms[4]),
    });
    const done = await P.capturePastFiles({ todo: todoOf(...ms), io: hands, now: NOW });
    expect('asked', hands.asked, ['501/event', '501/player-stats', '501/stats', '502/event', '502/player-stats', '502/stats', '502/incidents', '503/event', '504/event', '504/player-stats', '505/event', '505/player-stats', '505/stats', '505/incidents']);
    expect('refusals', done.refusals, [{ match: 'epl/501', reason: 'stats_http_404' }, { match: 'epl/502', reason: 'incidents_absent' }, { match: 'epl/503', reason: 'season_mismatch:1058' }, { match: 'epl/504', reason: 'rows_empty' }]);
    expect('only the whole match is stored', [done.written, done.refused, done.error, [...new Set(hands.puts.map(folderOf))]], [1, 4, null, ['505']]);
    expect('one try each', hands.ledgerWrites.map((l) => Object.fromEntries(Object.entries(l).map(([k, e]) => [k, [e.reason, e.tries, e.last]]))), [{ 'epl/501': ['stats_http_404', 1, AT], 'epl/502': ['incidents_absent', 1, AT], 'epl/503': ['season_mismatch:1058', 1, AT], 'epl/504': ['rows_empty', 1, AT] }]);
  });
  await row('a 401, 402, 403 or 429 ends the fill at once, on whichever of the four asks; nothing of that match is stored and no try is recorded', async () => {
    for (const code of [401, 402, 403, 429]) {
      for (const what of ['event', 'player-stats', 'stats', 'incidents']) {
        const ms = [501, 502, 503].map((id) => madePast(id));
        const hands = pastIo({ 501: pastAnswers(ms[0]), 502: pastAnswers(ms[1], { [what]: { http: code } }), 503: pastAnswers(ms[2]) });
        const done = await P.capturePastFiles({ todo: todoOf(...ms), io: hands, now: NOW });
        expect(`${code} on ${what}`, [done.ended, done.stopped, done.written, done.refused, hands.asked[hands.asked.length - 1], hands.asked.some((x) => x.startsWith('503/')), [...new Set(hands.puts.map(folderOf))], hands.ledgerWrites],
          ['provider-stop', code, 1, 0, `502/${what}`, false, ['501'], []]);
      }
    }
  });
  await row('an ask with no answer is not a try: the match waits six hours; three in a row end the fill and record nothing about them', async () => {
    const ms = [501, 502, 503, 504].map((id) => madePast(id));
    const one = pastIo({ 501: pastAnswers(ms[0], { incidents: 'throw' }), 502: pastAnswers(ms[1]) });
    const a = await P.capturePastFiles({ todo: todoOf(ms[0], ms[1]), io: one, now: NOW });
    expect('one', [a.transient, a.written, a.refused, a.ended, one.puts.filter((p) => folderOf(p) === '501').length, one.ledgerWrites], [1, 1, 0, null, 0, [{ 'epl/501': { reason: 'transient', tries: 0, first: AT, last: AT } }]]);
    const again = (hours) => P.pastTodo([{ prefix: 'epl', id: 501, status: 'finished', date: '' }], new Map(), { now: NOW + hours * HOUR, ledger: one.ledgerWrites[0] }).counts;
    expect('and it is not asked again for six hours', [again(5).waiting, again(5).todo, again(7).waiting, again(7).todo], [1, 0, 0, 1]);
    const three = pastIo({ 501: pastAnswers(ms[0], { event: { http: 500 } }), 502: pastAnswers(ms[1], { event: { http: 503 } }), 503: pastAnswers(ms[2], { event: 'throw' }), 504: pastAnswers(ms[3]) });
    const c = await P.capturePastFiles({ todo: todoOf(...ms), io: three, now: NOW });
    expect('three in a row', [c.ended, c.transient, c.written, c.refused, three.asked, three.ledgerWrites], ['transient-streak', 3, 0, 0, ['501/event', '502/event', '503/event'], []]);
  });
  await row('a match is never started with fewer than four requests left, and a run of refusals with none accepted between them ends the fill uncounted', async () => {
    const ms = [501, 502, 503].map((id) => madePast(id));
    const seven = pastIo(wholeOf(...ms)), eight = pastIo(wholeOf(...ms));
    const a = await P.capturePastFiles({ todo: todoOf(...ms), io: seven, now: NOW, maxCalls: 7 });
    const c = await P.capturePastFiles({ todo: todoOf(...ms), io: eight, now: NOW, maxCalls: 8 });
    expect('seven requests', [a.asked, a.calls, a.written, a.ended, seven.asked.length], [1, 4, 1, 'call-cap', 4]);
    expect('eight requests', [c.asked, c.calls, c.written, c.ended, eight.asked.length], [2, 8, 2, 'call-cap', 8]);
    const bad = pastIo({ 501: pastAnswers(ms[0], { stats: { http: 404 } }), 502: pastAnswers(ms[1], { stats: { http: 404 } }), 503: pastAnswers(ms[2]) }, { ledger: { 'epl/501': { reason: 'rows_empty', tries: 1, first: 'x', last: 'x' } } });
    const d = await P.capturePastFiles({ todo: todoOf(...ms), io: bad, now: NOW, refusedStreak: 2 });
    expect('two refusals in a row', [d.ended, d.refused, d.uncounted, bad.asked.some((x) => x.startsWith('503/')), bad.ledgerWrites], ['refused-streak', 2, 2, false, []]);
    const apart = pastIo({ 501: pastAnswers(ms[0], { stats: { http: 404 } }), 502: pastAnswers(ms[1]), 503: pastAnswers(ms[2], { stats: { http: 404 } }) });
    const e = await P.capturePastFiles({ todo: todoOf(...ms), io: apart, now: NOW, refusedStreak: 2 });
    expect('an accepted match between them starts the count again', [e.ended, e.refused, e.written, Object.keys(apart.ledgerWrites[0])], [null, 2, 1, ['epl/501', 'epl/503']]);
  });
  await row('a fill ledger that does not read is never replaced and nothing is asked; a failed write is an error of that run alone', async () => {
    const ms = [501, 502].map((id) => madePast(id));
    const corrupt = pastIo(wholeOf(...ms), { ledger: null });
    const a = await P.capturePastFiles({ todo: todoOf(...ms), io: corrupt, now: NOW });
    expect('corrupt', [a.ledger, a.asked, corrupt.asked.length, corrupt.puts.length, corrupt.ledgerWrites.length], ['corrupt', 0, 0, 0, 0]);
    const down = pastIo(wholeOf(...ms), { failPut: (k) => k === 'bsd-players/past/epl/502/stats.json', slowPut: true });
    const c = await P.capturePastFiles({ todo: todoOf(...ms), io: down, now: NOW });
    expect('a failed write, and no other write is still in flight when the fill answers', [c.error, c.written, down.puts.filter((p) => folderOf(p) === '501').length, down.puts.filter((p) => folderOf(p) === '502').length], ['R2 down', 1, 4, 3]);
  });
  await row('a past match\'s rows: the fifteen values from its four files, start unknown by the ruling, and no full-time mark asked of it', async () => {
    const m = madePast(501, { patch: (x) => { x.incidents.incidents = x.incidents.incidents.filter((i) => i.type !== 'period'); } });
    const readPast = (x, over = {}) => P.rowsOfPastMatch({ prefix: 'epl', id: x.id, event: x.event, playerStats: x.playerStats, stats: x.stats, incidents: x.incidents, ...over }, AT);
    const r = readPast(m);
    expect('rows', [r.ok, r.rows.length, r.match.season_id, r.rows.filter((x) => x.start !== null).length, JSON.parse(r.rows[0].unknown).start], [true, 28, 337, 0, D.WHY.startRuling]);
    const of = (p) => r.rows.find((x) => x.player_id === p);
    expect('the same values as a match of this season', [of(9).goal, of(9).shot, of(9).on_target, of(9).xg, of(9).minutes, of(3).yellow, of(22).red, of(2).assist, of(9).position], [1, 2, 1, 0.5, 90, 1, 1, 1, 'F']);
    expect('the same files without the past reading are not a finished match', R.rowsOfMatch({ prefix: 'epl', id: m.id, final: false, event: m.event, playerStats: m.playerStats, stats: m.stats, lineups: null, incidents: m.incidents }, AT).reason, 'the match is not finished');
    const ofThisSeason = readPast(madePast(501, { season: 1058 }));
    expect('an event of this season', [ofThisSeason.ok, ofThisSeason.reason, ofThisSeason.match.season_id], [false, 'the stored event is of season 1058, and this folder holds season 337', null]);
    const noEvent = readPast(m, { event: [] });
    expect('an event that is no object', [noEvent.ok, noEvent.reason], [false, 'the stored event is of season unknown, and this folder holds season 337']);
    const silent = readPast(madePast(501, { patch: (x) => { x.event.home_score = 2; x.event.away_score = 1; x.incidents.incidents = x.incidents.incidents.filter((i) => i.type !== 'goal'); } }));
    expect('a score with goals and match events that name none', [silent.ok, silent.reason, silent.match.season_id], [false, 'the match events name no goal and the score has 3', 337]);
    const own = readPast(madePast(501, { patch: (x) => { x.incidents.incidents = [{ type: 'Goal', goal_type: 'ownGoal', player_id: 23, is_home: true, minute: 5 }]; } }));
    expect('an own goal is a goal the events name, and nobody\'s', [own.ok, own.rows.filter((x) => x.goal !== 0).length], [true, 0]);
    const goalless = readPast(madePast(501, { patch: (x) => { x.event.home_score = 0; x.event.away_score = 0; x.incidents.incidents = []; } }));
    expect('a goalless match is read', [goalless.ok, goalless.rows.filter((x) => x.goal !== 0).length], [true, 0]);
    const noScore = readPast(madePast(501, { patch: (x) => { delete x.event.home_score; x.event.away_score = '1'; x.incidents.incidents = []; } }));
    expect('a score that is not two numbers decides nothing', [noScore.ok, P.goalsNamed(madePast(501).event, madePast(501).incidents), P.goalsNamed({ home_score: '1', away_score: 0 }, null)], [true, { inScore: 1, inEvents: 1 }, { inScore: null, inEvents: null }]);
    const open = readPast(madePast(501, { patch: (x) => { x.event.status = 'postponed'; } }));
    expect('an event that is not finished', [open.ok, open.reason], [false, 'the stored event is not one to read: not_finished:postponed']);
  });
  await row('the hourly pass writes a past match\'s rows from its four files, asks the provider nothing about it, and leaves this season\'s counts as they were', async () => {
    const fill = (b) => { seed(b, made(1), { filed: true }); seed(b, made(2), { filed: true, final: false }); };
    const plain = bucket(), b = bucket(), db = d1();
    fill(plain); fill(b);
    seedPast(b, madePast(501)); seedPast(b, madePast(502), { parts: ['event', 'player-stats', 'stats'] }); seedPast(b, madePast(503, { season: 1058 })); seedPast(b, madePast(1));
    const p = bsd({});
    const alone = await lane(plain, d1(), bsd({}));
    const out = await lane(b, db, p);
    const half = (o) => JSON.stringify([o.files, o.rows, o.competitions, o.withoutRows, o.outside, o.orphans, o.error]);
    expect('this season\'s half is the one a store with no past files gets', [half(out), JSON.stringify(b.json(R.RUN_KEY))], [half(alone), JSON.stringify(plain.json(R.RUN_KEY))]);
    expect('the provider was asked nothing', p.paths(), []);
    expect('the past half', out.past, { matches: 2, partial: 1, written: 1, withoutRows: 2, error: null });
    expect('the rows', [count(db, 'bsd_player_match', 'event_id = 501 AND season_id = 337'), count(db, 'bsd_player_match', 'event_id = 502'), count(db, 'bsd_player_match', 'event_id = 503'), count(db, 'bsd_player_match', 'event_id = 1 AND season_id = 1058'), count(db, 'bsd_player_match', 'event_id = 1')], [28, 0, 0, 28, 28]);
    expect('start is unknown and the goal is read', [playerRow(db, 501, 9).start, playerRow(db, 501, 9).goal, playerRow(db, 1, 9).start], [null, 1, 1]);
    expect('the status rows', db.all('SELECT event_id, season_id, outcome, reason, player_rows FROM bsd_player_match_status WHERE event_id > 500 ORDER BY event_id'), [
      { event_id: 501, season_id: 337, outcome: 'rows', reason: null, player_rows: 28 },
      { event_id: 503, season_id: null, outcome: 'refused', reason: 'the stored event is of season 1058, and this folder holds season 337', player_rows: 0 },
    ]);
    expect('the season sums have last season', [count(db, 'bsd_player_season', 'season_id = 337') > 0, count(db, 'bsd_player_season', 'season_id = 1058') > 0], [true, true]);
    const record = b.json(P.PAST_RUN_KEY);
    expect('the record', [record.lane, record.at, record.definition, record.matches, record.partial, record.outside, record.shadowed, record.error, record.rows.written, record.rows.refused, record.rows.failed], ['players-past', AT, R.ROWS_MARK, 2, 1, 0, 1, null, 1, 1, 0]);
    expect('epl', record.competitions.epl, { stored: 3, rows: 1, stale: 0, refused: 1, waitingRows: 0, waitingFiles: 1 });
    expect('the ones without rows, each with its reason', record.withoutRows, [
      { competition: 'epl', id: '502', state: 'waiting-files', reason: 'the fill stored 3 of its four files', stored: new Date(NOW - 3 * HOUR).toISOString() },
      { competition: 'epl', id: '503', state: 'refused', reason: 'the stored event is of season 1058, and this folder holds season 337', stored: new Date(NOW - 3 * HOUR).toISOString() },
    ]);
    expect('no player number is in the record', /minutes|"shot"|xg/.test(JSON.stringify(record)), false);
  });
  await row('a second pass writes nothing for a past match and a changed file writes it again; this season\'s matches come first, and the past ones get what is left of the count and of the time', async () => {
    const b = bucket(), db = d1(), p = bsd({});
    for (const id of [1, 2, 3]) seed(b, made(id), { filed: true });
    seedPast(b, madePast(501), { hoursAgo: 9 }); seedPast(b, madePast(502), { hoursAgo: 8 });
    const first = await lane(b, db, p, { rowsPerRun: 4 });
    expect('four a pass: three of this season, then the older past match', [first.rows.written, first.past.written, count(db, 'bsd_player_match', 'event_id = 501'), count(db, 'bsd_player_match', 'event_id = 502'), b.json(P.PAST_RUN_KEY).withoutRows.map((w) => [w.id, w.state])], [3, 1, 28, 0, [['502', 'waiting-rows']]]);
    const second = await lane(b, db, p, { rowsPerRun: 4 });
    const third = await lane(b, db, p, { rowsPerRun: 4 });
    expect('then the other, then nothing', [second.rows.written, second.past.written, third.past.written, b.json(P.PAST_RUN_KEY).rows.current, b.json(P.PAST_RUN_KEY).withoutRows], [0, 1, 0, 2, []]);
    b.seed('bsd-players/past/epl/501/stats.json', { ...madePast(501).stats, shotmap: [] }, 1);
    const fourth = await lane(b, db, p);
    expect('a file that changed', [fourth.past.written, playerRow(db, 501, 9).shot], [1, null]);
    const tick = (step) => { let n = 0; return () => NOW + step * ++n; };
    const fresh = () => { const bb = bucket(), dd = d1(); for (const id of [1, 2, 3]) seed(bb, made(id), { filed: true }); seedPast(bb, madePast(501)); seedPast(bb, madePast(502)); return [bb, dd]; };
    const [b1, db1] = fresh();
    const inTime = await lane(b1, db1, p, { rowsRunMs: 1000, clock: tick(100) });
    expect('in time', [inTime.rows.written, inTime.rows.stopped, inTime.past.written, b1.json(P.PAST_RUN_KEY).rows.stopped], [3, null, 2, null]);
    const [b2, db2] = fresh();
    const late = await lane(b2, db2, p, { rowsRunMs: 1000, clock: tick(400) });
    expect('the time is up after this season\'s matches: no past match is taken', [late.rows.written, late.rows.stopped, late.past.written, b2.json(P.PAST_RUN_KEY).withoutRows.map((w) => w.state)], [3, null, 0, ['waiting-rows', 'waiting-rows']]);
    const [b3, db3] = fresh();
    const cut = await lane(b3, db3, p, { rowsRunMs: 1000, clock: tick(600) });
    expect('the time is up inside this season\'s matches: the pass takes no new match', [cut.rows.written, cut.rows.stopped, cut.past.written, count(db3, 'bsd_player_match_status')], [2, 'time', 0, 2]);
  });
  await row('the past half failing does not reach this season\'s rows or its record, and says so; without this season\'s listing no past match is read', async () => {
    const make = () => { const bb = bucket(); seed(bb, made(1), { filed: true }); seedPast(bb, madePast(501)); return bb; };
    const b = make(), db = d1();
    b.failPutOn((k) => k === P.PAST_RUN_KEY);
    const out = await lane(b, db, bsd({}));
    expect('the past record cannot be written', [out.error, out.rows.written, out.past.written, out.past.error, b.json(R.RUN_KEY).rows.written, b.json(P.PAST_RUN_KEY)], [null, 1, 1, 'past record: R2 down', 1, null]);
    const b2 = make(), db2 = d1();
    db2.failOn((sql, args) => args.includes(501));
    const out2 = await lane(b2, db2, bsd({}));
    expect('a past match whose batch fails', [out2.error, out2.rows.written, out2.past.written, out2.past.error, b2.json(P.PAST_RUN_KEY).rows.failed, count(db2, 'bsd_player_match', 'event_id = 1')], [null, 1, 0, null, 1, 28]);
    const b3 = make();
    const noStore = { ...b3, list: async (o) => { if (o.prefix === 'bsd/') throw new Error('R2 list down'); return b3.list(o); } };
    const out3 = await lane(noStore, d1(), bsd({}));
    const why = 'the listing of this season did not complete, so the past matches were not read';
    expect('this season\'s listing failed', [typeof out3.error, out3.past.written, out3.past.error, b3.json(P.PAST_RUN_KEY).error], ['string', null, why, why]);
    const out4 = await L.playerLane({ bucket: make(), token: 'tok', fetchImpl: bsd({}).fetchImpl, now: NOW });
    expect('no database', out4.past.error, 'ARCHIVE_DB is not bound');
  });
  await row('the status answer tells the two seasons apart and carries the past record and the fill\'s record as they are stored', async () => {
    const b = bucket(), db = d1();
    seed(b, made(1), { filed: true }); seedPast(b, madePast(501)); seedPast(b, madePast(503, { season: 1058 }));
    const env = { ARCHIVE_DB: db, FIELD_DATA: b };
    const early = await L.readPlayerRowsStatus(env);
    expect('before the first pass', [early.body.past, early.body.fill], [null, null]);
    await lane(b, db, bsd({}));
    const got = await L.readPlayerRowsStatus(env);
    expect('by season', got.body.table.competitions.epl.bySeason, { 337: { withRows: 1, refused: 0, playerRows: 28 }, 1058: { withRows: 1, refused: 0, playerRows: 28 }, unknown: { withRows: 0, refused: 1, playerRows: 0 } });
    expect('the past record', [got.body.past.lane, got.body.past.at, got.body.past.matches, got.body.past.withoutRows.length, got.body.fill], ['players-past', AT, 2, 1, null]);
    const record = P.fillRecord(P.pastTodo([{ prefix: 'epl', id: 501, status: 'finished', date: '' }, { prefix: 'epl', id: 777, status: 'finished', date: '' }], new Map([['epl/501', {}]]), { now: NOW }), AT);
    b.seed(P.PAST_FILL_KEY, record);
    expect('the fill\'s record', (await L.readPlayerRowsStatus(env)).body.fill, JSON.parse(JSON.stringify(record)));
    b.seed(P.PAST_FILL_KEY, '{ cut'); b.seed(P.PAST_RUN_KEY, '{ cut');
    const broken = await L.readPlayerRowsStatus(env);
    expect('records that do not decode say so', [broken.status, broken.body.past, broken.body.fill], [200, { error: 'the past record did not decode' }, { error: 'the fill record did not decode' }]);
  });
  return results;
}

// Each break is one change; the anchor must be found exactly once or the mutation proves nothing.
const R_ = 'player-rows.js';
const L_ = 'bsd-player-lane.js';
const P_ = 'player-past.js';
const BREAKS = [
  // the pins
  ['the definition mark is another file\'s', R_, "export const DEFINITION_MARK = '48a4eb3a23d4';", "export const DEFINITION_MARK = '48a4eb3a23d5';"],
  ['the Worker\'s copy of the definition drifts', 'player-measures.js', "const KNOWN_CARDS = ['yellow', 'red', 'yellowred']", "const KNOWN_CARDS = ['yellow', 'red']"],
  ['a season of this year is treated as last season', R_, 'export const LAST_SEASON_IDS = Object.freeze([337, 159, 268, 280, 1607,', 'export const LAST_SEASON_IDS = Object.freeze([337, 159, 268, 280, 1606,'],
  ['a competition has another league\'s id', R_, 'conference: 83,', 'conference: 38,'],
  ['the finishing pass\'s cap is misreported', R_, 'export const FINALIZE_MAX_TRIES = 8;', 'export const FINALIZE_MAX_TRIES = 7;'],
  ['a value column is misnamed', R_, "onTarget: 'on_target', xg: 'xg',", "onTarget: 'on_target', xg: 'x_g',"],
  // which matches
  ['a competition outside the eleven is taken in', R_, "if (!Object.hasOwn(COMPETITIONS, prefix)) { if (name === 'incidents') outside++; continue; }", ''],
  ['a folder with no incidents.json is a match', R_, "for (const [key, m] of matches) if (!Object.hasOwn(m.files, 'incidents')) matches.delete(key);", ''],
  ['the full-time mark is not read', R_, 'm.final = o.final === true;', 'm.final = true;'],
  ['one file is enough to be filed', R_, "Object.hasOwn(m.files, 'event') && Object.hasOwn(m.files, 'playerStats')", "Object.hasOwn(m.files, 'event') || Object.hasOwn(m.files, 'playerStats')"],
  ['a filed match is asked again', R_, 'if (isFiled(m)) { counts.filed++; continue; }', ''],
  ['a match is never given up', R_, 'if (e && e.tries >= maxTries) { counts.givenUp++; continue; }', ''],
  ['the hourly pass asks a match with no full-time mark', R_, 'if (needFinal && !m.final) { counts.notFinal++; continue; }', ''],
  ['a match is asked inside its settle hour', R_, 'now - m.uploaded < settleMs', 'false'],
  ['newest first', R_, 'const oldestFirst = (a, b) => a.uploaded - b.uploaded', 'const oldestFirst = (a, b) => b.uploaded - a.uploaded'],
  // what is accepted
  ['an answer about another event is kept', R_, "if (String(body.id) !== String(id)) return { ok: false, reason: 'event_mismatch' };", ''],
  ['an event of another competition is kept', R_, 'if (idNumber(body.league_id) !== COMPETITIONS[prefix]) return', 'if (false) return'],
  ['an unfinished event is kept', R_, "if (body.status !== 'finished') return", 'if (false) return'],
  ['an event inside its settle hour is kept', R_, "if (kickoff > now - SETTLE_MS) return { ok: false, reason: 'not_settled' };", ''],
  ['an event with one team is kept', R_, 'if (home === null || away === null || home === away) return { ok: false, reason: \'teams_absent\' };', ''],
  ['an event with no season is kept', R_, "if (!Number.isInteger(idNumber(body.season_id))) return { ok: false, reason: 'season_absent' };", ''],
  ['player rows about another event are kept', R_, "if (String(body.event_id) !== String(id)) return { ok: false, reason: 'event_mismatch' };", ''],
  ['an empty player answer is kept', R_, "if (rows.length === 0) return { ok: false, reason: 'rows_empty' };", ''],
  ['a thin side is kept', R_, 'if (n < MIN_STARTERS) return', 'if (false) return'],
  // what a row holds
  ['an unknown value is stored as 0', R_, 'if (cell.unknown !== null) { row[col] = null; unknown[col] = cell.unknown; }', 'if (cell.unknown !== null) { row[col] = 0; unknown[col] = cell.unknown; }'],
  ['the reason for an unknown is dropped', R_, 'row.unknown = Object.keys(unknown).length > 0 ? JSON.stringify(unknown) : null;', 'row.unknown = null;'],
  ['last season\'s start is read from the sheet', R_, 'startUnknownByRuling: LAST_SEASON_IDS.includes(match.season_id),', 'startUnknownByRuling: false,'],
  ['a match with no full-time mark is read', R_, 'final: final === true,', 'final: true,'],
  ['a stored event that is not finished is read', R_, "if (!accepted.ok) return { ok: false, reason: `the stored event is not one to read: ${accepted.reason}`, match };", ''],
  ['the shot rules are not the relay\'s', R_, '}, { countsAsShot, isOnTarget });', '}, { countsAsShot, isOnTarget: () => true });'],
  ['rows carry no definition mark', R_, 'row.definition = ROWS_MARK;', "row.definition = '';"],
  ['a changed file does not write the match again', R_, 's.definition === ROWS_MARK && s.inputs === inputsMark(m.files)', 's.definition === ROWS_MARK'],
  ['another definition does not write the match again', R_, 'Boolean(s) && s.definition === ROWS_MARK && ', 'Boolean(s) && '],
  ['rows are written for a match with no full-time mark', R_, 'if (!m.final) { counts.notFinal++; continue; }', ''],
  // the tables and the sums
  ['a refused match keeps the rows it had', R_, "const out = [{ sql: 'DELETE FROM bsd_player_match WHERE event_id = ? AND competition = ?', params: [m.event_id, m.competition] }];", 'const out = [];'],
  ['the delete reaches another competition', R_, "'DELETE FROM bsd_player_match WHERE event_id = ? AND competition = ?', params: [m.event_id, m.competition]", "'DELETE FROM bsd_player_match WHERE event_id = ?', params: [m.event_id]"],
  ['a refused match is recorded as rows', R_, "read.ok ? 'rows' : 'refused', read.ok ? null : read.reason,", "'rows', read.ok ? null : read.reason,"],
  ['an unknown measure sums to 0', R_, 'COUNT_COLS.flatMap((c) => [`SUM(${c})`,', 'COUNT_COLS.flatMap((c) => [`COALESCE(SUM(${c}), 0)`,'],
  ['a rate\'s minutes come from every match', R_, '`COALESCE(SUM(CASE WHEN ${c} IS NOT NULL THEN minutes END), 0)`', '`COALESCE(SUM(minutes), 0)`'],
  ['the season\'s old sums are kept', R_, "{ sql: 'DELETE FROM bsd_player_season WHERE competition = ? AND season_id = ?', params: [competition, seasonId] },", ''],
  ['minutes by position are all minutes', R_, "`COALESCE(SUM(CASE WHEN position = '${p}' THEN minutes END), 0)`", '`COALESCE(SUM(minutes), 0)`'],
  ['a player under 450 minutes is compared', R_, 'if (!(Number(r.minutes) >= minMinutes)) { league.belowMinutes++; continue; }', ''],
  ['a tie is given a position', R_, 'if (at.length > 1) { league.tiedPosition++; continue; }', ''],
  ['a measure is compared without its own minutes', R_, '.filter((r) => Number(r[`${c}_p90_minutes`]) >= minMinutes && ', '.filter((r) => '],
  ['the rate is not per 90 minutes', R_, 'Number(r[`${c}_p90_minutes`])) * 90))', 'Number(r[`${c}_p90_minutes`])) * 1))'],
  ['the lists are not in order', R_, '      .sort((a, b) => a - b)])),', '])),'],
  ['a season is never stale', R_, 'r.computed === null || r.computed === undefined || r.computed < r.last_written', 'false'],
  // the files pass
  ['the retry gate is gone', L_, 'return !e || !(now - Date.parse(e.last) < retryMs);', 'return true;'],
  ['the pass has no cap on matches', L_, 'for (const m of eligible.slice(0, perRun)) {', 'for (const m of eligible) {'],
  ['a match is started with one call left', L_, 'if (done.calls + 2 > maxCalls)', 'if (done.calls + 1 > maxCalls)'],
  ['a rate limit does not end the pass', L_, "if (a.kind === 'stop') { done.stopped = a.status; done.ended = 'provider-stop'; outcome = 'stop'; break; }", ''],
  ['a thrown request is read as a refusal', L_, "const kind = r ? classifyStatus(r.status) : 'transient';", "const kind = r ? classifyStatus(r.status) : 'terminal';"],
  ['a refusal is not counted', L_, 'next[m.key] = addTry(next[m.key], verdict.reason, at);', ''],
  ['the player rows are asked after a refused event', L_, "          outcome = 'refused';\n          break;", "          outcome = 'refused';"],
  ['a server error is counted as a try', L_, "tries: prev && Number.isInteger(prev.tries) ? prev.tries : 0, first:", "tries: (prev && Number.isInteger(prev.tries) ? prev.tries : 0) + 1, first:"],
  ['a run of unanswered asks does not end the pass', L_, "if (streak >= TRANSIENT_STREAK) { done.ended = 'transient-streak'; break; }", ''],
  ['a run of unanswered asks is recorded', L_, 'streak >= TRANSIENT_STREAK ? heldBack.slice(0, heldBack.length - streak) : heldBack', 'heldBack'],
  ['a run of refusals does not end a run', L_, 'if (refusedBefore.length < refusedStreak) continue;', 'continue;'],
  ['a run of refusals that ends a run is counted as tries', L_, 'for (const [key, before] of refusedBefore) { if (before === undefined) delete next[key]; else next[key] = before; }', ''],
  ['an accepted match does not start the count of refusals again', L_, '      refusedBefore.length = 0;', ''],
  ['an accepted match leaves its refusals behind', L_, '      delete next[m.key];', ''],
  ['an unchanged ledger is written again', L_, 'if (JSON.stringify(next) !== JSON.stringify(held)) await io.writeLedger(next);', 'await io.writeLedger(next);'],
  ['a corrupt ledger is replaced', L_, "if (held === null) { done.ledger = 'corrupt'; return done; }", "if (held === null) { done.ledger = 'corrupt'; }"],
  ['the stored file is the provider\'s text read and written again', L_, 'await io.put(playerStatsKey(m.prefix, m.id), answers[1].buf,', 'await io.put(playerStatsKey(m.prefix, m.id), JSON.stringify(answers[1].body),'],
  ['the player rows are judged against no event', L_, ': acceptPlayerStats(a.body, m.id, answers[0].body);', ': { ok: true };'],
  ['the files are written under bsd/', R_, "export const PLAYER_PREFIX = 'bsd-players/';", "export const PLAYER_PREFIX = 'bsd/';"],
  ['the capture facts are dropped', L_, "customMetadata: { type, captured: at, source: 'player-lane' }", 'customMetadata: { type }'],
  ['the token is not sent', L_, 'headers: { Authorization: `Token ${token}`,', 'headers: {'],
  ['the listing does not ask for the marks', L_, "const page = await bucket.list({ prefix: 'bsd/', cursor, include: ['customMetadata'] });", "const page = await bucket.list({ prefix: 'bsd/', cursor });"],
  ['only the first page of the store is read', L_, "cursor = page.truncated ? page.cursor : undefined;\n  } while (cursor);\n  return listing;\n}\n\nasync function listPlayerFiles", "cursor = undefined;\n  } while (cursor);\n  return listing;\n}\n\nasync function listPlayerFiles"],
  ['only the first page of the player files is read', L_, "cursor = page.truncated ? page.cursor : undefined;\n  } while (cursor);\n  return listing;\n}\n\nconst _ready", "cursor = undefined;\n  } while (cursor);\n  return listing;\n}\n\nconst _ready"],
  // the rows pass
  ['the rows pass has no cap', L_, 'for (const m of todo.slice(0, perRun)) {\n      try {\n        const names', 'for (const m of todo) {\n      try {\n        const names'],
  ['a stored file that does not decode is read as absent', L_, 'const broken = names.find((n) => (by[n] ? by[n].body === undefined : n !== \'lineups\'));', 'const broken = names.find((n) => !by[n] && n !== \'lineups\');'],
  ['the mark on the stored copy is not read', L_, "final: (held.customMetadata || {}).final === 'true' };", 'final: true };'],
  ['one failing match stops the pass', L_, "        done.failed++;\n        console.error('[BSD-PLAYERS] rows', m.key, e.message);", "        done.failed++;\n        throw e;"],
  ['the season a match left is not worked out again', L_, 'if (before) touch(m.prefix, before.season_id);', ''],
  ['a pass that died before the figures is not caught up', L_, 'for (const s of staleSeasons((await db.prepare(STALE_SEASONS_SQL).all()).results)) touch(s.competition, s.seasonId);', ''],
  ['the position figures are not written', L_, 'await db.batch(positionStatements(competition, seasonId, positionFigures(rows), at).map(bound(db)));', ''],
  // the lane, its record, the route and the cron
  ['the rows pass does not run after a failed files pass', L_, "    done.error = e.message;\n    console.error('[BSD-PLAYERS] files', e.message);", "    done.error = e.message;\n    throw e;"],
  ['the run record is not written', L_, 'await bucket.put(RUN_KEY, JSON.stringify({ ...out, withoutRows }), { httpMetadata: json });', ''],
  ['the record lists no match without rows', L_, '    withoutRows = report.withoutRows;', ''],
  ['a match with eight finishing tries is still waiting', R_, "if (m.finalizeTries >= FINALIZE_MAX_TRIES) put(m, 'no-full-time',", "if (false) put(m, 'no-full-time',"],
  ['a given-up match is reported as waiting', R_, "else if (e && e.tries >= MAX_TRIES) put(m, 'given-up', 'givenUp', e.reason);", ''],
  ['a refused match is reported as waiting for rows', R_, "} else if (s && s.outcome === 'refused' && isCurrent(s, m)) put(m, 'refused', 'refused', s.reason);", '}'],
  ['the status answer counts a refused match as rows', L_, "    if (r.outcome === 'rows') {\n      table.withRows++;", "    if (r.outcome) {\n      table.withRows++;"],
  ['the status answer works without the database', L_, "if (!env.ARCHIVE_DB) return { status: 503, body: { ok: false, error: 'ARCHIVE_DB not bound' } };", ''],
  ['the route swallows a failed read', 'index.js', "lane = { status: 503, body: { ok: false, error: 'query_failed', detail: `player-rows: ${e.message}` } };", "lane = { status: 200, body: { ok: true } };"],
  ['the route is not there', 'index.js', "if (pathname === '/quality/player-rows' && request.method === 'GET') {", "if (pathname === '/quality/player-rows-off' && request.method === 'GET') {"],
  ['the cron never calls the lane', 'index.js', 'ctx.waitUntil(playerLane({', 'if (false) ctx.waitUntil(playerLane({'],
  ['the lane is given no database', 'index.js', 'playerLane({ bucket: env.FIELD_DATA, db: env.ARCHIVE_DB, token: env.BSD_API_TOKEN })', 'playerLane({ bucket: env.FIELD_DATA, token: env.BSD_API_TOKEN })'],
  // a past season (src/player-past.js, and the lane's past half)
  ['a past season id is another season', P_, 'epl: 337, mls: 159,', 'epl: 338, mls: 159,'],
  ['another status counts as finished', P_, "export const FINISHED = 'finished';", "export const FINISHED = 'postponed';"],
  ['a folder with three files is read as a past match', P_, 'if (PAST_PARTS.every((p) => Object.hasOwn(m.files, p.name))) matches.set(key, m);', 'if (true) matches.set(key, m);'],
  ['a folder the store holds is read as a past match', P_, 'if (storeMatches.has(key)) { shadowed++; continue; }', 'if (false) { shadowed++; continue; }'],
  ['another competition\'s past folder is read', P_, "if (!Object.hasOwn(COMPETITIONS, prefix)) { if (what === 'event') outside++; continue; }", "if (false) { if (what === 'event') outside++; continue; }"],
  ['a past folder\'s time is its first write', P_, 'if (Number.isFinite(written) && !(m.uploaded >= written)) m.uploaded = written;', 'if (Number.isFinite(written) && !(m.uploaded <= written)) m.uploaded = written;'],
  ['an event that is not finished is asked', P_, 'if (status !== FINISHED) continue;', 'if (false) continue;'],
  ['a stored past match is asked again', P_, 'if (have.has(key)) { counts.stored++; c.stored++; continue; }', 'if (false) { counts.stored++; c.stored++; continue; }'],
  ['a past match is given up one try late', P_, "held && held.tries >= maxTries ? 'given-up'", "held && held.tries > maxTries ? 'given-up'"],
  ['a past match that must wait is asked at once', P_, "held && now - Date.parse(held.last) < retryMs ? 'waiting'", "held && false ? 'waiting'"],
  ['the fill asks newest first', P_, 'for (const list of Object.values(ask)) list.sort(byDateThenKey);', 'for (const list of Object.values(ask)) list.sort((a, b) => byDateThenKey(b, a));'],
  ['the fill takes one competition whole before the next', P_, 'for (let i = 0; todo.length < counts.todo; i++) for (const list of Object.values(ask)) if (i < list.length) todo.push(list[i]);', 'todo.push(...Object.values(ask).flat());'],
  ['a match the store holds is asked for', P_, 'if (inStore.has(key)) { counts.inStore++;', 'if (false) { counts.inStore++;'],
  ['the matches the store holds are not named', P_, 'heldByStore.push({ competition: e.prefix, id: String(e.id) }); continue; }', 'continue; }'],
  ['an event of this season is stored as a past match', P_, "if (season !== PAST_SEASON[prefix]) return { ok: false, reason: `season_mismatch:${season}` };", ''],
  ['match events without a list are stored', P_, "if (!Array.isArray(body.incidents)) return { ok: false, reason: 'incidents_absent' };", ''],
  ['a past match is started with too few requests left', P_, 'if (done.calls + PAST_PARTS.length > maxCalls)', 'if (done.calls + 1 > maxCalls)'],
  ['a 429 is a try of the fill, not its end', P_, "if (a.kind === 'stop') { done.stopped = a.status; done.ended = 'provider-stop'; outcome = 'stop'; break; }", ''],
  ['no answer is a refusal in the fill', P_, "if (a.kind === 'transient') { done.transient++; streak++; heldBack.push(m.key); outcome = 'transient'; break; }", ''],
  ['a run of no answers never ends the fill', P_, "if (outcome === 'transient') { if (streak >= TRANSIENT_STREAK) { done.ended = 'transient-streak'; break; } continue; }", "if (outcome === 'transient') { continue; }"],
  ['a refused past match is stored anyway', P_, "outcome = 'refused';\n        break;", "outcome = 'ok';\n        break;"],
  ['the fill\'s run of refusals keeps its tries', P_, 'for (const [key, before] of refusedBefore) { if (before === undefined) delete next[key]; else next[key] = before; }', ''],
  ['the fill stores the answer decoded and encoded again', P_, 'io.put(pastKey(m.prefix, m.id, p.what), answers[p.name].buf)', 'io.put(pastKey(m.prefix, m.id, p.what), new TextEncoder().encode(JSON.stringify(answers[p.name].body)))'],
  ['a failed write leaves the other writes in flight', P_, 'const puts = await Promise.allSettled(PAST_PARTS.map(', 'const puts = await Promise.all(PAST_PARTS.map('],
  ['a failed write is not noticed by the fill', P_, 'if (failed) throw failed.reason;', ''],
  ['a past match held back is a counted try', P_, 'tries: prev && Number.isInteger(prev.tries) ? prev.tries : 0, first:', 'tries: prev && Number.isInteger(prev.tries) ? prev.tries : 1, first:'],
  ['the fill replaces a ledger that does not read', P_, "if (held === null) { done.ledger = 'corrupt'; return done; }", "if (held === null) { done.ledger = 'corrupt'; }"],
  ['a past folder of this season is read', P_, 'if (season !== PAST_SEASON[prefix]) return { ok: false, reason: `the stored event is of season', 'if (false) return { ok: false, reason: `the stored event is of season'],
  ['goals the match events do not name are stored as 0', P_, 'if (goalsUnrecorded(named)) return', 'if (false) return'],
  ['a goalless past match is refused', P_, 'named.inScore > 0 && named.inEvents === 0', 'named.inScore >= 0 && named.inEvents === 0'],
  ['a goal event is read by its exact spelling only', P_, "list.filter((i) => norm(i?.type) === 'goal').length", "list.filter((i) => i?.type === 'goal').length"],
  ['a past match waits for the full-time mark', P_, 'return rowsOfMatch({ prefix, id, final: true, event, playerStats, stats, lineups: null, incidents }, at);', 'return rowsOfMatch({ prefix, id, final: false, event, playerStats, stats, lineups: null, incidents }, at);'],
  ['a refused past match is reported as waiting for rows', P_, "    else if (s && s.outcome === 'refused' && isCurrent(s, m)) put(m, 'refused', 'refused', s.reason);\n", ''],
  ['a partial past folder is not listed', P_, 'for (const m of partial) {', 'for (const m of []) {'],
  ['the past half is never given a match', L_, 'perRun: Math.max(0, rowsPerRun - used), deadline, clock });', 'perRun: 0, deadline, clock });'],
  ['the past half takes a full count of its own', L_, 'perRun: Math.max(0, rowsPerRun - used), deadline, clock });', 'perRun: rowsPerRun, deadline, clock });'],
  ['a past match is read from the store\'s keys', L_, 'const keys = m.past ? pastInputKeys(m.prefix, m.id)', 'const keys = false ? pastInputKeys(m.prefix, m.id)'],
  ['the team sheet a past match does not have is asked of the store', L_, 'keys.map((k) => (k === null ? null : readStored(bucket, k)))', 'keys.map((k) => readStored(bucket, k))'],
  ['a past match is judged as one of this season', L_, ': (m.past ? rowsOfPastMatch : rowsOfMatch)({', ': (false ? rowsOfPastMatch : rowsOfMatch)({'],
  ['the rows pass never stops on time', L_, "if (--left > 0 && clock() >= deadline) { done.stopped = 'time'; break; }", ''],
  ['a past pass starts after the time is up', L_, 'perRun: clock() >= deadline ? 0 : perRun, deadline, clock });', 'perRun, deadline, clock });'],
  ['the past record is not written', L_, 'await bucket.put(PAST_RUN_KEY, JSON.stringify({ ...past, withoutRows: list }), { httpMetadata: json });', ''],
  ['past matches are read without this season\'s listing', L_, 'if (!playerListing || !storeMatches) throw new Error(', 'if (false) throw new Error('],
  ['the past half\'s failure is thrown into the lane', L_, "    past.error = e.message;\n    console.error('[BSD-PLAYERS] past', e.message);", '    throw e;'],
  ['the status answer forgets the season', L_, "const seasonKey = r.season_id === null || r.season_id === undefined ? 'unknown' : String(r.season_id);", "const seasonKey = 'unknown';"],
  ['the status answer does not serve the fill\'s record', L_, '      past,\n      fill,\n    },', '      past,\n    },'],
  ['the player listing loses each file\'s time', L_, 'listing.push({ key: o.key, etag: o.etag, uploaded: o.uploaded });', 'listing.push({ key: o.key, etag: o.etag });'],
  ['the rows pass has no time limit to speak of', R_, 'export const ROWS_RUN_MS = 8 * 60 * 1000;', 'export const ROWS_RUN_MS = 80 * 60 * 1000;'],
  ['the rows pass\'s count is another number', R_, 'export const ROWS_PER_RUN = 1000;', 'export const ROWS_PER_RUN = 100000;'],
];

function mutate() {
  let caught = 0, applied = 0;
  for (const [name, path, from, to] of BREAKS) {
    const dir = mkdtempSync(join(tmpdir(), 'player-rows-'));
    try {
      cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const file = join(dir, 'src', path);
      const text = readFileSync(file, 'latin1');
      const n = text.split(from).length - 1;
      if (n !== 1) { console.log(`  NOT APPLIED ${name}: anchor found ${n} times`); continue; }
      writeFileSync(file, text.replace(from, () => to), 'latin1');
      applied++;
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, SRC_DIR: join(dir, 'src') }, encoding: 'utf8', timeout: 180000 });
      const red = run.status === 1 && /^\s*FAIL /m.test(run.stdout);
      console.log(`  ${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
      if (red) caught++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`check-player-rows --mutate: ${caught} of ${BREAKS.length} breaks caught (${applied} applied)`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-player-rows ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases (in-memory R2, node:sqlite for D1, a stand-in provider, made-up matches, no network)`);
process.exit(passed === results.length ? 0 : 1);
