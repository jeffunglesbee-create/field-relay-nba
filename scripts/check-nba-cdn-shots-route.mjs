#!/usr/bin/env node
// scripts/check-nba-cdn-shots-route.mjs -- GET /nba/cdn/shots answered by the REAL worker (src/index.js default export) over a made-up
// R2 binding. What it holds that scripts/check-nba-cdn-shots.mjs (the pure shape) cannot: the route is reached before the /nba/* CDN
// passthrough at the end of the fetch handler (which would answer 403), it reads R2 under the mirror's prefix and calls NO upstream,
// its parameters are checked, a game the mirror does not hold answers 404 and not an empty chart, the route is in probe_relay_route's
// allow-list, and the */15 tick dispatches the mirror's workflow. The allow-list and dispatch checks READ the source: the tool needs an
// OAuth token this script does not have, and the tick runs the whole journalism cycle. After a deploy, the tool and a dispatched run
// are the proof of those two.
// The stored objects are built by the module from a synthetic play-by-play (no NBA.com payload is committed).
// src/index.js imports @cloudflare/puppeteer, which CI does not install, so a resolve hook stubs that one package.
// Usage: node scripts/check-nba-cdn-shots-route.mjs [--mutate]
import { register } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { cdnShotsFrom } from '../src/nba-cdn-shots.js';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const INDEX = path.resolve(HERE, '../src/index.js');
const NOW = Date.parse('2027-01-02T00:10:00Z');
const A = '0029900001', B = '0029900002';
const game = id => ({ gameId: id, gameStatus: 2, gameStatusText: 'Q2 5:00', period: 2, gameClock: 'PT05M00.00S', homeTeam: { teamId: 1, teamTricode: 'HHH', score: 50 }, awayTeam: { teamId: 2, teamTricode: 'AAA', score: 48 } });
const plays = n => ({ game: { actions: Array.from({ length: n }, (_, i) => ({ actionNumber: i + 1, clock: 'PT05M00.00S', period: 1 + (i % 4), teamId: 1 + (i % 2), actionType: i % 3 ? '2pt' : '3pt', subType: 'Jump Shot', personId: 100 + (i % 20), playerNameI: `P. ${i % 20}`, xLegacy: (i % 49) * 10 - 240, yLegacy: i % 300, isFieldGoal: 1, shotResult: i % 2 ? 'Made' : 'Missed' })) } });
const OBJECTS = { [`nba/live/shots/${A}.json`]: JSON.stringify(cdnShotsFrom(plays(120), game(A), NOW)), [`nba/live/shots/${B}.json`]: JSON.stringify(cdnShotsFrom(plays(600), game(B), NOW)), 'nba/other/x.json': '{"not":"a mirror object"}' };

async function checks(indexPath, source) {
  const rows = [];
  const check = (name, ok, covered) => rows.push({ name, ok: !!ok, covered });
  const upstream = [], r2 = [];
  const bucket = objects => ({
    list: async o => { r2.push(`list ${o?.prefix}`); return { objects: Object.keys(objects).filter(k => k.startsWith(o?.prefix ?? '')).map(key => ({ key })), truncated: false }; },
    get: async key => { r2.push(`get ${key}`); return key in objects ? { text: async () => objects[key], json: async () => JSON.parse(objects[key]) } : null; },
  });
  const realFetch = globalThis.fetch, realCaches = globalThis.caches;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  globalThis.fetch = async input => { upstream.push(String(input?.url ?? input)); return new Response('this route calls no upstream', { status: 599 }); };
  try {
    const worker = (await import(pathToFileURL(indexPath).href + '?t=' + Math.random())).default;
    const call = async (q, { method = 'GET', env = { FIELD_DATA: bucket(OBJECTS) } } = {}) => {
      upstream.length = 0; r2.length = 0; const waits = [];
      const r = await worker.fetch(new Request('http://relay.test/nba/cdn/shots' + q, { method }), env, { waitUntil: p => waits.push(p), passThroughOnException() {} });
      await Promise.allSettled(waits);
      const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* json stays null */ }
      return { status: r.status, h: r.headers, text, json, upstream: [...upstream], r2: [...r2] };
    };

    const list = await call('');
    check('with no game, the route lists the games the mirror holds, one line each, and no shots', list.status === 200 && list.json?.games?.length === 2 && list.json.games[0].game === A && list.json.games[0].shotsInFeed === 120 && list.json.games[1].shotsInFeed === 600 && list.json.games.every(g => g.shots === undefined && g.state === 'in' && g.mirroredAt === '2027-01-02T00:10:00.000Z') && list.h.get('X-RELAY-Error') === null, `1 request, ${list.json?.games?.length} games`);
    check('the list reads R2 under the mirror prefix only', list.r2.length === 3 && list.r2[0] === 'list nba/live/shots/' && !list.r2.some(c => c.includes('nba/other')), `${list.r2.length} R2 reads`);
    check('every reply names its source and NBA.com', list.json?.source === 'cdn.nba.com' && list.json?.attribution === 'NBA.com', '1 list reply');

    const one = await call(`?game=${A}`);
    check('with a game, the route answers its shots in the rows of /nba/live/shots, not the 403 of the /nba/* passthrough below it', one.status === 200 && one.json?.game === A && one.json.shots.length === 120 && one.json.shotsInFeed === 120 && one.json.from === 0 && one.json.more === false && one.json.fields.join() === 'seq,period,clock,home,x,y,made,points,type,shooter' && one.json.attribution === 'NBA.com' && one.json.mirroredAt === '2027-01-02T00:10:00.000Z' && typeof one.json.servedAt === 'string', `1 request, ${one.json?.shots?.length} shots`);
    check('it reads exactly one R2 object, the one of that game', one.r2.length === 1 && one.r2[0] === `get nba/live/shots/${A}.json`, `${one.r2.length} R2 read(s)`);
    check('no upstream is called, for the list or for a game', list.upstream.length === 0 && one.upstream.length === 0, '2 requests, 0 upstream calls');
    check('headers: JSON, not cached, its own proxy name, open CORS', one.h.get('Content-Type') === 'application/json' && one.h.get('Cache-Control') === 'no-store' && one.h.get('X-FIELD-Proxy') === 'relay-nba-cdn-shots' && one.h.get('Access-Control-Allow-Origin') === '*' && list.h.get('Cache-Control') === 'no-store', '4 headers on a game, 1 on the list');

    const long = await call(`?game=${B}`), rest = await call(`?game=${B}&from=${long.json?.shots?.length}`);
    check('a long game is cut under the 12,000 bytes probe_relay_route keeps, says more, and from reads on', long.status === 200 && long.text.length < 12000 && long.json.more === true && long.json.shots.length < 600 && rest.json.from === long.json.shots.length && rest.json.shots[0][0] === long.json.shots.length + 1, `${long.text.length} bytes, ${long.json?.shots?.length} of 600 rows on the first page`);

    const gone = await call('?game=0029900009');
    check('a game the mirror does not hold answers 404 with the reason, not an empty chart', gone.status === 404 && gone.json?.error === 'no mirror for this game' && gone.json.game === '0029900009' && gone.json.shots === undefined, `1 request, answered ${gone.status}`);

    const bad = [];
    for (const q of ['?game=', '?game=abc', '?game=29900001', '?game=00299000011', `?game=${A}x`, '?game=../../x', `?game=${A}&from=abc`, `?game=${A}&from=-1`, `?game=${A}&from=1.5`, `?game=${A}&from=12345`, `?game=${A}&from=`, '?from=3']) bad.push([q, await call(q)]);
    check('a game id that is not ten digits, a from that is not 0 to 9999, or a from with no game answers 400 as JSON and reads nothing', bad.every(([, r]) => r.status === 400 && typeof r.json?.error === 'string' && r.r2.length === 0), `${bad.filter(([, r]) => r.status === 400 && r.r2.length === 0).length} of ${bad.length} bad requests`);

    const empty = await call('', { env: { FIELD_DATA: bucket({}) } });
    check('with nothing mirrored the list is empty, and says so as a list', empty.status === 200 && Array.isArray(empty.json?.games) && empty.json.games.length === 0, '1 request');
    const unbound = await call('', { env: {} });
    check('without the R2 binding the route answers 503, not an empty list', unbound.status === 503 && unbound.json?.error === 'no binding', `1 request, answered ${unbound.status}`);
    const post = await call(`?game=${A}`, { method: 'POST' });
    check("a POST is answered 405 by the worker's method guard and reads nothing", post.status === 405 && post.r2.length === 0, `1 POST, answered ${post.status}`);

    const set = /const ALLOWED_EXACT = new Set\(\[([\s\S]*?)\]\);/.exec(source);
    const entries = set ? [...set[1].matchAll(/^\s*'([^']+)',/gm)].map(m => m[1]) : [];
    check("probe_relay_route's exact allow-list names the route (read from the source, once)", entries.filter(e => e === '/nba/cdn/shots').length === 1 && entries.includes('/nba/live/shots'), `${entries.length} entries read`);
    const tick = /if \(_journalismShouldFire\) \{([\s\S]*?)\n        \}/.exec(source)?.[1] ?? '';
    check('the */15 tick dispatches the mirror in its own waitUntil with its own catch (read from the source)', /ctx\.waitUntil\(dispatchNbaCdnMirror\(env\)\.catch\(/.test(tick) && tick.includes('handleJournalismCycle(env)'), '1 tick block read');
    check('the dispatch posts to nba-cdn-mirror.yml on main (read from the source)', /async function dispatchNbaCdnMirror\(env\) \{[\s\S]{0,400}actions\/workflows\/nba-cdn-mirror\.yml\/dispatches[\s\S]{0,400}body: JSON\.stringify\(\{ ref: 'main' \}\)/.test(source) && fs.existsSync(path.join(HERE, '../.github/workflows/nba-cdn-mirror.yml')), '1 function read, 1 workflow file present');
  } finally { globalThis.fetch = realFetch; globalThis.caches = realCaches; }
  return rows;
}

const MUTANTS = [
  ['the route is gone, so the /nba/* passthrough answers', "if (pathname === '/nba/cdn/shots' && request.method === 'GET') {", "if (pathname === '/nba/cdn/shots-off' && request.method === 'GET') {"],
  ['the list reads the whole bucket', 'env.FIELD_DATA.list({ prefix: CDN_SHOTS_PREFIX, limit: 100 })', 'env.FIELD_DATA.list({ limit: 100 })'],
  ['the list carries every shot', 'games: stored.filter(Boolean).map(cdnGameLine) });', 'games: stored.filter(Boolean) });'],
  ['the list drops the attribution', "answer({ source: CDN_SHOTS_SOURCE, attribution: 'NBA.com', servedAt:", 'answer({ source: CDN_SHOTS_SOURCE, servedAt:'],
  ['a game that is not mirrored is an empty chart', "if (!obj) return answer({ error: 'no mirror for this game', game, note: 'the mirror holds a game only while it is in play' }, 404);", "if (!obj) return answer({ game, shots: [] });"],
  ['the game id is not checked', "if (!CDN_GAME_ID.test(game)) return answer({ error: 'game must be a 10-digit NBA game id' }, 400);", ''],
  ['`from` is not checked', "if (!fromReadable) return answer({ error: 'from must be a whole number from 0 to 9999' }, 400);", ''],
  ['`from` never reaches the shape', "cdnShotsPage(await obj.json(), fromRaw === null ? 0 : Number(fromRaw), Date.now())", 'cdnShotsPage(await obj.json(), 0, Date.now())'],
  ['a from with no game is ignored', "if (fromRaw !== null) return answer({ error: 'from needs game' }, 400);", ''],
  ['the stored object is served unpaged', "return answer(cdnShotsPage(await obj.json(), fromRaw === null ? 0 : Number(fromRaw), Date.now()));", 'return answer(await obj.json());'],
  ['a missing binding is an empty list', "if (!env.FIELD_DATA) return answer({ error: 'no binding' }, 503);\n            const game = url.searchParams.get('game'), fromRaw", "if (!env.FIELD_DATA) return answer({ games: [] });\n            const game = url.searchParams.get('game'), fromRaw"],
  ['the reply is cached', "'Cache-Control': 'no-store', 'X-FIELD-Proxy': 'relay-nba-cdn-shots'", "'Cache-Control': 'public, max-age=300', 'X-FIELD-Proxy': 'relay-nba-cdn-shots'"],
  ['the proxy name is the ESPN route\'s', "'X-FIELD-Proxy': 'relay-nba-cdn-shots'", "'X-FIELD-Proxy': 'relay-nba-live-shots-2'"],
  ['the route asks the CDN itself', "const obj = await env.FIELD_DATA.get(cdnShotsKey(game));", "await fetch(`https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${game}.json`); const obj = await env.FIELD_DATA.get(cdnShotsKey(game));"],
  ['the allow-list entry is gone', "                        '/nba/cdn/shots',\n", ''],
  ['the dispatch removed from the */15 tick', '            ctx.waitUntil(dispatchNbaCdnMirror(env).catch(e =>', '            ctx.waitUntil(Promise.resolve().catch(e =>'],
  ['the dispatch starts the other mirror', 'actions/workflows/nba-cdn-mirror.yml/dispatches', 'actions/workflows/espn-core-mirror-2.yml/dispatches'],
];

const report = rows => { for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  [${r.covered}]`); const f = rows.filter(r => !r.ok).length; console.log(`${rows.length - f} of ${rows.length} checks passed (made-up R2 binding, synthetic stored objects)`); return f; };
const base = fs.readFileSync(INDEX, 'utf8');

if (!process.argv.includes('--mutate')) { process.exit(report(await checks(INDEX, base)) ? 1 : 0); }

const clean = await checks(INDEX, base);
if (clean.some(r => !r.ok)) { report(clean); console.error('the unmutated worker must pass first'); process.exit(2); }
let notCaught = 0;
for (const [name, from, to] of MUTANTS) {
  const n = base.split(from).length - 1;
  if (n !== 1) { console.error(`ERROR mutant "${name}": anchor found ${n} times, not once. Nothing was mutated.`); process.exit(2); }
  const mutated = base.replace(from, () => to);
  if (mutated === base) { console.error(`ERROR mutant "${name}" changed nothing`); process.exit(2); }
  // Beside src/index.js, so its relative imports resolve; removed in `finally`, because a stray file here is read by the source ratchets.
  const tmp = path.join(path.dirname(INDEX), `.mutant-nba-cdn-shots-route-${process.pid}-${Math.random().toString(36).slice(2)}.js`);
  let rows = [], failed, threw = null;
  try { fs.writeFileSync(tmp, mutated); rows = await checks(tmp, mutated); failed = rows.filter(r => !r.ok); }
  catch (e) { threw = e.message; failed = [{ name: 'a check threw' }]; }
  finally { fs.rmSync(tmp, { force: true }); }
  console.log(`${failed.length ? 'CAUGHT    ' : 'NOT CAUGHT'}  ${name}  (${threw ? 'a check threw: ' + threw.slice(0, 70) : failed.length + ' of ' + rows.length + ' checks red: ' + failed.map(f => rows.indexOf(f) + 1).join(',')})`);
  if (!failed.length) notCaught++;
}
console.log(`${MUTANTS.length - notCaught} of ${MUTANTS.length} mutants caught; every anchor unique and applied`);
process.exit(notCaught ? 1 : 0);
