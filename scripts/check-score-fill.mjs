// check-score-fill.mjs: the score filler's matching and its failures (owner, 2026-12-29: "fix it, and make it report failure when it
// can't"). Runs the real main() against a fake relay; no network. --mutate breaks the script one way at a time and requires a red row.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const SCRIPT = process.env.SCORE_FILL_SRC || resolve(HERE, 'score-fill.mjs');

const game = (id, home, away, hs, as, state = 'final') => ({ espnEventId: id, state, home: { name: home, score: hs }, away: { name: away, score: as } });
const row = (id, home, away, eid = null, date = '2099-08-04', sport = 'MLB') => ({ id, sport, date, home, away, espn_event_id: eid });

async function run({ rows, board, boardStatus = 200, boardBody, writeStatus = 200, dryRun = false }) {
  const { main } = await import(pathToFileURL(SCRIPT).href);
  const posts = [];
  const realFetch = globalThis.fetch, realLog = { log: console.log, warn: console.warn, error: console.error };
  const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.endsWith('/archive/score-missing')) return answer({ ok: true, games: rows, count: rows.length });
    if (u.includes('/v2/games?')) return answer(boardBody ?? { games: board }, boardStatus);
    if (u.endsWith('/archive/score-by-id')) { posts.push(JSON.parse(init.body)); return answer({ ok: writeStatus < 300 }, writeStatus); }
    throw new Error(`unexpected URL ${u}`);
  };
  console.log = console.warn = console.error = () => {};
  const before = process.exitCode;
  try {
    const out = await main({ dryRun });
    return { ...out, posts, exitCode: process.exitCode ?? 0 };
  } finally {
    process.exitCode = before;
    globalThis.fetch = realFetch;
    Object.assign(console, realLog);
  }
}

const ROWS = [
  ['S1', 'a row with an ESPN id is filled by the id, though its short team names match nothing', async () => {
    const r = await run({ rows: [row('a', 'Orioles', 'Angels', '401')], board: [game('401', 'Baltimore Orioles', 'Los Angeles Angels', 3, 1)] });
    assert.deepEqual(r.posts, [{ id: 'a', home_score: 3, away_score: 1, espn_event_id: null }]);
    assert.equal(r.exitCode, 0);
  }],
  ['S2', 'an ESPN id that is not on the board fails the job and takes no score from a game that only shares the names', async () => {
    const r = await run({ rows: [row('a', 'Reds', 'Mets', '401')], board: [game('999', 'Reds', 'Mets', 5, 4)] });
    assert.deepEqual(r.posts, []);
    assert.deepEqual(r.failed, ['a: espn id not on the board']);
    assert.equal(r.exitCode, 1);
  }],
  ['S3', 'a game that has not finished is left alone and passes', async () => {
    const r = await run({ rows: [row('a', 'Reds', 'Mets', '401')], board: [game('401', 'Reds', 'Mets', 0, 0, 'pre')] });
    assert.deepEqual(r.posts, []);
    assert.equal(r.unresolved[0].reason, 'on the board, not final (pre)');
    assert.equal(r.exitCode, 0);
  }],
  ['S4', 'a row with no ESPN id is filled by its exact names and gains the id', async () => {
    const r = await run({ rows: [row('a', 'New York Mets', 'Atlanta Braves')], board: [game('402', 'New York Mets', 'Atlanta Braves', 2, 6)] });
    assert.deepEqual(r.posts, [{ id: 'a', home_score: 2, away_score: 6, espn_event_id: '402' }]);
  }],
  ['S5', 'a row with no ESPN id and two games of the same names that day is not guessed', async () => {
    const r = await run({ rows: [row('a', 'Reds', 'Mets')], board: [game('1', 'Reds', 'Mets', 5, 4), game('2', 'Reds', 'Mets', 0, 9)] });
    assert.deepEqual(r.posts, []);
    assert.equal(r.exitCode, 0);
  }],
  ['S6', 'a scoreboard that cannot be read fails the job', async () => {
    const r = await run({ rows: [row('a', 'Reds', 'Mets', '401')], board: [], boardStatus: 500 });
    assert.deepEqual(r.failed, ['scoreboard not read: mlb 2099-08-04']);
    assert.equal(r.exitCode, 1);
  }],
  ['S7', 'an answer with no games list is a scoreboard not read, not an empty one', async () => {
    const r = await run({ rows: [row('a', 'Reds', 'Mets')], boardBody: { error: 'upstream' } });
    assert.deepEqual(r.failed, ['scoreboard not read: mlb 2099-08-04']);
  }],
  ['S8', 'a dry run writes nothing', async () => {
    const r = await run({ rows: [row('a', 'Orioles', 'Angels', '401')], board: [game('401', 'Baltimore Orioles', 'Los Angeles Angels', 3, 1)], dryRun: true });
    assert.deepEqual(r.posts, []);
    assert.equal(r.scoresFilled, 1);
  }],
  ['S9', 'a write the relay refuses fails the job', async () => {
    const r = await run({ rows: [row('a', 'Orioles', 'Angels', '401')], board: [game('401', 'Baltimore Orioles', 'Los Angeles Angels', 3, 1)], writeStatus: 401 });
    assert.equal(r.failed.length, 1);
    assert.match(r.failed[0], /write-error/);
    assert.equal(r.exitCode, 1);
  }],
];

const results = [];
for (const [id, desc, fn] of ROWS) {
  try { await fn(); results.push([true, id, desc]); } catch (e) { results.push([false, id, `${desc} :: ${String(e?.message ?? e).split('\n')[0].slice(0, 160)}`]); }
}
const failed = results.filter((r) => !r[0]);
if (process.env.SCORE_FILL_SRC) {
  for (const [, id] of failed) console.log(`RED ${id}`);
  process.exit(failed.length ? 1 : 0);
}
for (const [ok, id, desc] of results) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${id}  ${desc}`);
console.log(`check-score-fill: ${results.length - failed.length} of ${results.length} rows PASS`);
if (failed.length) process.exit(1);
if (!process.argv.includes('--mutate')) process.exit(0);

// Rule 90: each break's anchor is asserted unique, applied to a copy, and the named row must go red.
const MUTANTS = [
  ['the stored id is not used', 'if (row.espn_event_id) {', 'if (false) {', 'S1'],
  ['names are tried when the id is not found', "if (!match) return { reason: 'espn id not on the board', fails: true };", "if (!match) match = board.find(g => norm(g.home?.name) === norm(row.home) && norm(g.away?.name) === norm(row.away));\n        if (!match) return { reason: 'espn id not on the board', fails: true };", 'S2'],
  ['an id not found passes', "return { reason: 'espn id not on the board', fails: true };", "return { reason: 'espn id not on the board', fails: false };", 'S2'],
  ['an unfinished game is filled', "if (match.state !== 'final') return", "if (false) return", 'S3'],
  ['the first of two same-named games is taken', "if (named.length > 1) return { reason: 'no espn id and two games with these teams that day', fails: false };", '', 'S5'],
  ['an unread scoreboard passes', "const out = unreadBoards.map(b => `scoreboard not read: ${b}`);", 'const out = [];', 'S6'],
  ['no games list reads as no games', 'if (Array.isArray(data.games)) board = data.games;', 'if (true) board = data.games || [];', 'S7'],
  ['a dry run writes', 'if (dryRun) {', 'if (false) {', 'S8'],
  ['a refused write passes', "u.reason.startsWith('write-error') || u.fails", 'u.fails', 'S9'],
];
let caught = 0;
const source = readFileSync(SCRIPT, 'utf8');
for (const [name, find, replace, target] of MUTANTS) {
  const n = source.split(find).length - 1;
  if (n !== 1) { console.log(`  NOT APPLIED  ${name}: anchor occurs ${n} times`); continue; }
  const dir = mkdtempSync(join(tmpdir(), 'score-fill-'));
  try {
    const copy = join(dir, 'score-fill.mjs');
    writeFileSync(copy, source.replace(find, () => replace));
    const res = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, SCORE_FILL_SRC: copy }, encoding: 'utf8', timeout: 60000 });
    const red = [...String(res.stdout).matchAll(/^RED (S\d)/gm)].map((m) => m[1]);
    if (res.status === 1 && red.includes(target)) { caught++; console.log(`  CAUGHT  ${name}: red in ${red.join(', ')}`); }
    else console.log(`  NOT CAUGHT  ${name}: exit ${res.status}, red ${red.join(',') || 'none'} ${String(res.stderr).slice(0, 200)}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
console.log(`check-score-fill --mutate: ${caught} of ${MUTANTS.length} mutants caught`);
process.exit(caught === MUTANTS.length ? 0 : 1);
