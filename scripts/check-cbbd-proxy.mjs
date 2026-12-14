#!/usr/bin/env node
/**
 * The college-basketball wiring (2026-12-02): GET /cbbd/* (src/cbbd.js) and GET /v2/games?sport=cbb (V2_LEAGUES.cbb, adaptESPNBasketball).
 *
 * WHY. Two premises of the ask were wrong. One was refuted by measurement the same day (scripts/cbb-source-probe.mjs, run on a runner: the sandbox reaches neither
 * ESPN nor CBBD):
 *   - "mirror the relay's other vendor routes": they cache with caches.default, which (INHERITED from src/cache-helpers.js and a 2026-07-08 observation on another route; NOT measured
 *     for /cbbd) does not hit on this Worker (no custom domain), and the account is 75,000 calls a month shared with CFBD, so a mirror of their cache could make every
 *     request a metered call. /cbbd caches in KV and says so on a hit, and does not depend on that premise being true.
 *   - "?limit=50" on ESPN's board returns the same featured subset as no parameter (MEASURED: 11 of 66 events on 2026-12-01); groups=50 returns the Division I group's list.
 *
 * THIS RUNS THE ROUTES: the real src/index.js default export over a pinned clock (2026-12-02) and a fetch stub that serves ESPN's scoreboard and
 * CBBD, with a Map KV as KALI_CACHE. The ESPN events are REAL, unmodified, captured on a runner at 22:58 ET on 2026-12-01 while games were live
 * (outbox/fixture-cbb-espn-live-2026-12-01.json): a halftime game, an in-progress one, a ranked final, an overtime final and a canceled game.
 * What is not real is labelled SYNTHETIC below (a scheduled game, second and third overtimes), because no such event was on the board.
 * The CBBD bodies are small stand-ins of the real shapes (the probe artifact lists the real keys); nothing here reads a real key, and the key
 * used is a fake string.
 *
 * 2026-12-12 (OWNER ORDER): GET /cbbd/* IS GONE. It was the admin bearer's route from 2026-12-02; the owner chose to delete it ("Out of a, b, and leave, the choice is leave", then "Remove A as well", and
 * confirmed deleting the route when asked). What it served is still done, by the board and by CFBD, as cbbdUrl then cbbdServe. So the checks on that path (R1-R24, Q3) drive those two functions
 * directly (serveDirect, below), from a URL parsed the way the route parsed it, and the path strings (/cbbd/conferences, ...) are only names for the vendor reads. What is checked through the real
 * worker is that the route is not there (R26: 403 path-not-whitelisted, with the admin bearer as without it, nothing touched) and that the provenance manifest has no entry for it (R1e).
 *
 * INDEX_MODULE points the worker elsewhere; scripts/mutate-cbbd-proxy.mjs uses it (and copies src/ with one file changed).
 * DEPLOY_YML does the same for the one workflow file asserted on.
 */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { readFileSync } from 'node:fs';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

// An unhandled rejection or an uncaught exception from the code under test is a defect, and the check must say so by assertion (U1 below), not die of it: a mutant whose
// stream error escapes would otherwise end the run, which proves nothing about what the check asserts.
const unhandled = [];
process.on('unhandledRejection', (e) => { unhandled.push(String(e && e.message ? e.message : e).slice(0, 80)); });
process.on('uncaughtException', (e) => { unhandled.push(String(e && e.message ? e.message : e).slice(0, 80)); });

const RealDate = Date;
let CLOCK = RealDate.parse('2026-12-02T04:00:00Z');
class PinnedDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(CLOCK); }
  static now() { return CLOCK; }
}
globalThis.Date = PinnedDate;

const INDEX = resolve(process.env.INDEX_MODULE || 'src/index.js');
const mod = await import(pathToFileURL(INDEX).href);
const worker = mod.default;
const cbbd = await import(pathToFileURL(resolve(dirname(INDEX), 'cbbd.js')).href);
const arch = await import(pathToFileURL(resolve(dirname(INDEX), 'cbb-archive.js')).href);
const DEPLOY = resolve(process.env.DEPLOY_YML || '.github/workflows/deploy.yml');

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────────────────────────
const FX = JSON.parse(readFileSync(new URL('../outbox/fixture-cbb-espn-live-2026-12-01.json', import.meta.url), 'utf8'));
const E = FX.events;
const KEY = 'TEST-KEY-not-a-real-key-0123456789';
const ADMIN = 'ADMIN-BEARER-not-a-real-secret-7c1e';   // the relay's admin bearer (FIELD_MCP_SECRET): the only credential the route accepts since 2026-12-02
const authHeaders = { Authorization: `Bearer ${ADMIN}` };

// ── the stub ────────────────────────────────────────────────────────────────────────────────────────────────────────
let seen = [];
let espnEvents = [];
let upstream = { status: 200, body: null, reject: false, text: null, delayMs: 0, bodyError: false, rejectMessage: 'network down' };   // what CBBD answers
const logged = [];   // every console line the code under test writes: the key must not be in any of them
const say = console.log.bind(console);   // the check's OWN output; every console method the code under test might use is the recorder below (a key printed by console.log or console.info is a leak like any other)
for (const m of ['log', 'info', 'debug', 'warn', 'error', 'trace']) console[m] = (...a) => { logged.push(a.map(x => typeof x === 'string' ? x : x instanceof Error ? String(x.stack || x) : (() => { try { return JSON.stringify(x); } catch (_) { return String(x); } })()).join(' ')); };
const timeouts = [];
const realTimeout = AbortSignal.timeout.bind(AbortSignal);
AbortSignal.timeout = (ms) => { timeouts.push(ms); return realTimeout(ms); };
const SECRET_DETAIL = 'secret-vendor-detail-9f3';   // text a vendor body or a thrown error carries that must never reach a client
let stubHook = null;   // a test may answer some URLs itself (the cbb archive seed's ESPN reads, day by day); a hook that returns nothing leaves the URL to the stub below
globalThis.fetch = async (input, init = {}) => {
  const url = String(typeof input === 'string' ? input : input.url);
  seen.push({ url, init });
  if (stubHook) { const h = await stubHook(url, init); if (h !== undefined) return h; }
  if (/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/(basketball\/(mens-college-basketball|wnba|nba)|football\/nfl|australian-football\/afl)\/scoreboard\?dates=\d{8}/.test(url)) {
    return Response.json({ leagues: [{ abbreviation: 'NCAAM' }], events: espnEvents });
  }
  if (url === 'https://sports.bzzoiro.com/api/v2/events/live/') return Response.json({ events: [] });   // BSD's live list: no match for any game
  if (url.startsWith('https://api.collegebasketballdata.com/')) {
    if (upstream.delayMs) await new Promise(r => setTimeout(r, upstream.delayMs));
    if (upstream.reject) throw new TypeError(upstream.rejectMessage);
    if (upstream.bodyError) return new Response(new ReadableStream({ start(c) { c.error(new Error(`Network connection lost. ${SECRET_DETAIL}`)); } }), { status: upstream.bodyErrorStatus || 200 });
    const per = upstream.per && upstream.per[url];   // an answer for ONE URL (the rest get the default): the cache key and the memory key must not mix URLs up
    const status = per && 'status' in per ? per.status : upstream.status;
    const nullBody = [204, 205, 304].includes(status);   // a Response constructor refuses a body for these
    if (per && 'text' in per) return new Response(nullBody ? null : per.text, { status, headers: per.headers || {} });
    if (upstream.text !== null && !(per && 'body' in per)) return new Response(nullBody ? null : upstream.text, { status, headers: upstream.headers || {} });
    return new Response(nullBody ? null : JSON.stringify(per && 'body' in per ? per.body : upstream.body), { status, headers: { 'Content-Type': 'application/json', ...(upstream.remaining === null ? {} : { 'X-CallLimit-Remaining': upstream.remaining ?? '74990' }) } });
  }
  throw new Error('check: an unexpected fetch to ' + url);   // any Odds, BSD, queue or other call from a cbb request lands here and fails the check
};
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const kvLog = [];
// failGet / failPut: a KV that cannot be read or written (an outage; or the one-write-a-second-per-key limit, which rejects the second put of a burst).
const makeKv = ({ failGet = false, failPut = false } = {}) => {
  const m = new Map(), meta = new Map();
  const read = async k => { if (failGet) throw new Error(`KV GET failed ${SECRET_DETAIL}`); return m.has(k) ? m.get(k) : null; };
  return { m, meta, get: read,
           getWithMetadata: async k => ({ value: await read(k), metadata: meta.has(k) ? meta.get(k) : null }),
           // The write lands a few milliseconds LATE, as a network write does: one the code does not await has not landed when the response is returned, and `landed` (below) sees that.
           put: async (k, v, o) => { await new Promise(r => setTimeout(r, 3)); if (failPut) throw new Error(`KV PUT failed: 429 ${SECRET_DETAIL}`); kvLog.push({ k, v: String(v), o }); m.set(k, v); if (o && o.metadata) meta.set(k, o.metadata); } };
};
const ctx = () => { const waits = []; return { waitUntil: p => waits.push(p), passThroughOnException() {}, flush: () => Promise.allSettled(waits) }; };

// 2026-12-12: the vendor reads of the removed route, run as the board and CFBD run them. SERVE_CORS is what the route passed (the worker's CORS: allow-origin `*` and its expose list): cbbdServe puts the headers it is given on every answer it makes and adds its own
// expose list to the caller's. The board and CFBD pass none, and the pins on all of that stay with the function so that a mutant dropping them stays caught. `viaWorker: true` goes through the real worker instead (R7, R26).
const SERVE_CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-JQ-Score, X-JQ-Retries, X-JQ-Layers, X-FIELD-Proxy' };
function serveDirect(path, env) {
  const u = new URL(`http://relay.test${path}`);
  return cbbd.cbbdServe(cbbd.cbbdUrl(u.pathname.slice('/cbbd'.length), u.searchParams), env, SERVE_CORS);
}
// auth: the bearer sent (ADMIN by default; null sends no Authorization header at all); extra: more request headers. env gets FIELD_MCP_SECRET = ADMIN unless it already HAS that property (set it to undefined or '' to test an unset secret).
async function call(path, { env, method = 'GET', auth = ADMIN, extra = {}, viaWorker = false } = {}) {
  seen = []; timeouts.length = 0;
  const c = ctx();
  const e0 = env && !('FIELD_MCP_SECRET' in env) ? { ...env, FIELD_MCP_SECRET: ADMIN } : env;
  const hdrs = auth === null ? { ...extra } : { Authorization: `Bearer ${auth}`, ...extra };
  let r, landed = null, ms = null;
  const k0 = kvLog.length;
  try {
    const t0 = performance.now();
    r = path.startsWith('/cbbd/') && !viaWorker
      ? await serveDirect(path, e0)
      : await worker.fetch(new Request(`http://relay.test${path}`, { method, headers: hdrs }), e0, c);
    ms = performance.now() - t0;   // the time to the RESPONSE: the background work the code under test hands to waitUntil is flushed after this
    landed = kvLog.length - k0;   // KV writes that had LANDED by the time the response was handed back (an un-awaited write has not)
    await c.flush();
  } catch (e) {
    // A throw is a defect of the code under test, reported as one: it must fail an assertion, not end the run (a crashed check says nothing about what it asserts).
    return { status: `THREW ${e && e.message}`, text: '', body: null, headers: {}, upstreamCalls: seen.filter(s => s.url.startsWith('https://api.collegebasketballdata.com/')), urls: seen.map(s => s.url) };
  }
  const text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch (_) { /* not JSON */ }
  const headers = Object.fromEntries([...r.headers.entries()]);
  const upstreamCalls = seen.filter(s => s.url.startsWith('https://api.collegebasketballdata.com/'));
  return { status: r.status, text, body, headers, upstreamCalls, urls: seen.map(s => s.url), timeouts: [...timeouts], landed, ms };
}
// A rate limiter with the binding's shape: limit({ key }) -> { success }. It allows `allow` calls per key and then refuses (the stub has no clock, so a window never turns over unless reset() is
// called); `fail` makes it throw like a platform error that carries text. `calls` is every key it was asked about, in order.
const makeLimiter = ({ allow = Infinity, fail = false } = {}) => {
  const seenPerKey = new Map(), calls = [];
  return { calls, reset() { seenPerKey.clear(); },
           limit: async ({ key }) => { calls.push(key); if (fail) throw new Error(`limiter failed ${SECRET_DETAIL}`); const n = (seenPerKey.get(key) || 0) + 1; seenPerKey.set(key, n); return { success: n <= allow }; } };
};
const withKey = (kv, extra = {}) => ({ CBBD_API_KEY: KEY, KALI_CACHE: kv, CBBD_RATE: makeLimiter(), FIELD_MCP_SECRET: ADMIN, ...extra });
const authOf = (c) => c.upstreamCalls.map(s => s.init?.headers?.Authorization);

// ── assertions ──────────────────────────────────────────────────────────────────────────────────────────────────────
let total = 0, passed = 0;
// A run that ends before its last assertion (a promise a broken source never settles empties the event loop and Node exits) must be RED, not a silent exit 0: found when a mutant did
// exactly that and the check printed its FAIL lines and exited 0 with no summary.
let finished = false;
process.on('exit', () => {
  if (finished) return;
  say(`FAIL  the check ended before its last assertion (${total} ran): a promise never settled`);
  say(`${passed} of ${total + 1} passed.`);
  process.exitCode = 1;
});
const eq = (label, got, want) => {
  total++;
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { passed++; return; }
  say(`FAIL  ${label}\n        got  ${g}\n        want ${w}`);
};
const noKey = (label, ...things) => eq(label, things.some(t => String(typeof t === 'string' ? t : JSON.stringify(t)).includes(KEY)), false);

// ═════════════════════════ /cbbd ═════════════════════════════════════════════════════════════════════════════════════
const CONF = [{ id: 1, sourceId: 's', name: 'Atlantic Coast Conference', abbreviation: 'ACC', shortName: 'ACC' }];
upstream = { status: 200, body: CONF, reject: false, text: null };
{
  const kv = makeKv();
  const a = await call('/cbbd/conferences', { env: withKey(kv) });
  eq('R1 GET /cbbd/conferences is served: 200 and the vendor body as sent', [a.status, a.body], [200, CONF]);
  eq('R1b ... by exactly one upstream read of the vendor URL, with the Bearer key and Accept', [a.upstreamCalls.map(s => s.url), authOf(a), a.upstreamCalls.map(s => s.init?.headers?.Accept)],
     [['https://api.collegebasketballdata.com/conferences'], [`Bearer ${KEY}`], ['application/json']]);
  eq('R1c ... and says it came from the vendor, not the cache', a.headers['x-field-proxy'], 'relay-cbbd');
  eq('R1e ... and the provenance manifest (src/route-provenance.js) has NO entry for /cbbd/: the route is gone, and the generator found the entry only because the route block called cbbdUrl', /"\/cbbd\/"/.test(readFileSync(resolve(dirname(INDEX), 'route-provenance.js'), 'utf8')), false);
  eq('R1g ... and the vendor read does not follow redirects (the Bearer key rides on it)', a.upstreamCalls.map(s => s.init?.redirect), ['manual']);
  eq('R1d ... with a 20 s timeout on the vendor read (AbortSignal.timeout(20000)), so a hung vendor cannot hold the request open', [a.upstreamCalls.map(s => !!s.init?.signal), a.timeouts], [[true], [20000]]);
  eq('R1f ... and the FIRST answer (the one after every TTL expiry) carries CORS, JSON, the cache headers and the data\'s own age: written now, age 0', [a.headers['access-control-allow-origin'], a.headers['content-type'], a.headers['cache-control'], a.headers['x-cache-ttl'], a.headers['x-field-data-written-at'], a.headers['x-field-data-age-seconds']],
     ['*', 'application/json', 'public, max-age=86400', '86400', '2026-12-02T04:00:00.000Z', '0']);
  CLOCK += 3600 * 1000;   // an hour passes
  const b = await call('/cbbd/conferences', { env: withKey(kv) });
  eq('R2e a hit says how old its DATA is, not how old the response is: written at the first read, age 3600 an hour later (KALI_CACHE is not a binding the provenance wrap covers, so without these a day-old /teams reads X-FIELD-Served-At: now)',
     [b.headers['x-field-data-written-at'], b.headers['x-field-data-age-seconds']], ['2026-12-02T04:00:00.000Z', '3600']);
  kv.m.set('https://api.collegebasketballdata.com/conferences', JSON.stringify(CONF)); kv.meta.delete('https://api.collegebasketballdata.com/conferences');   // a value with no metadata
  const bare = await call('/cbbd/conferences', { env: withKey(kv) });
  eq('R2f ... and a value with no written-at is served WITHOUT an age, not with age 0 (unknown is not zero), and with max-age 0, not a full life', [bare.status, 'x-field-data-age-seconds' in bare.headers, 'x-field-data-written-at' in bare.headers, bare.headers['cache-control'], bare.headers['x-cache-ttl']], [200, false, false, 'public, max-age=0', '0']);
  CLOCK -= 3600 * 1000;
  eq('R2 the same request again is a cache hit: served from KV, and the vendor is not asked', [b.status, b.body, b.upstreamCalls.length, b.headers['x-field-proxy']], [200, CONF, 0, 'relay-cbbd-kv']);
  eq('R2b the body was stored in KV under the vendor URL, for the route\'s TTL (86400 s), with when it was written and the vendor\'s remaining-calls number as sent', kvLog.filter(l => l.k === 'https://api.collegebasketballdata.com/conferences').map(l => l.o), [{ expirationTtl: 86400, metadata: { at: '2026-12-02T04:00:00.000Z', rem: '74990' } }]);
  noKey('R2c the key is in no response header or body, hit or miss, and in no KV key or value', a.text, a.headers, b.text, b.headers, kvLog);
  eq('R2d the vendor\'s X-CallLimit-Remaining is not what makes the answer cacheable: a hit carries CORS and the proxy header', [b.headers['access-control-allow-origin'], b.headers['content-type']], ['*', 'application/json']);
}
for (const [path, vendor, ttl] of [
  ['/cbbd/teams', 'https://api.collegebasketballdata.com/teams', 86400],
  ['/cbbd/teams?season=2027', 'https://api.collegebasketballdata.com/teams?season=2027', 86400],
  ['/cbbd/ratings/adjusted', 'https://api.collegebasketballdata.com/ratings/adjusted', 21600],
  ['/cbbd/ratings/adjusted?season=2027', 'https://api.collegebasketballdata.com/ratings/adjusted?season=2027', 21600],
  ['/cbbd/scoreboard', 'https://api.collegebasketballdata.com/scoreboard', 60],
]) {
  kvLog.length = 0;
  const r = await call(path, { env: withKey(makeKv()) });
  eq(`R3 ${path} reads ${vendor.slice('https://api.collegebasketballdata.com'.length)} and keeps it for ${ttl} s`, [r.status, r.upstreamCalls.map(s => s.url), kvLog.map(l => l.o?.expirationTtl)], [200, [vendor], [ttl]]);
}
eq('R3b every route\'s TTL is at least Cloudflare KV\'s 60-second floor (a shorter expirationTtl makes kv.put throw and the route 500)',
   Object.entries(cbbd.CBBD_ROUTES).filter(([, r]) => !(r.ttl >= 60)).map(([p]) => p), []);
eq('R3c the allow-list is exactly the four paths asked for, no more', Object.keys(cbbd.CBBD_ROUTES).sort(), ['/conferences', '/ratings/adjusted', '/scoreboard', '/teams']);
// The unset key: 503, in JSON, naming the secret, and the vendor is never asked.
for (const [what, env, code] of [
  ['unset', { KALI_CACHE: makeKv() }, 'key-missing'],
  ['empty', { CBBD_API_KEY: '', KALI_CACHE: makeKv() }, 'key-missing'],
  ['only whitespace', { CBBD_API_KEY: ' \n ', KALI_CACHE: makeKv() }, 'key-missing'],
  ['a header break inside', { CBBD_API_KEY: 'abc\r\nX-Injected: 1', KALI_CACHE: makeKv() }, 'key-invalid'],
  ['a space inside', { CBBD_API_KEY: 'abc def', KALI_CACHE: makeKv() }, 'key-invalid'],
  ['non-ASCII', { CBBD_API_KEY: 'abcédef', KALI_CACHE: makeKv() }, 'key-invalid'],
]) {
  const r = await call('/cbbd/conferences', { env });
  eq(`R4 CBBD_API_KEY ${what} -> 503 ${code} as JSON naming the secret, X-RELAY-Error set, CORS set, and the vendor not asked`,
     [r.status, r.body?.error, /CBBD_API_KEY/.test(r.body?.message || ''), r.headers['x-relay-error'], r.headers['content-type'], r.headers['access-control-allow-origin'], r.upstreamCalls.length],
     [503, code, true, `cbbd-${code}`, 'application/json', '*', 0]);
  const raw = typeof env.CBBD_API_KEY === 'string' ? env.CBBD_API_KEY.trim() : '';
  if (raw) eq(`R4a ... and what was in the secret is not echoed back (${what}), raw or JSON-escaped`, [r.text, JSON.stringify(r.headers)].some(t => t.includes(raw) || t.includes(JSON.stringify(raw).slice(1, -1))), false);
}
{
  const r = await call('/cbbd/conferences', { env: withKey(makeKv(), { CBBD_API_KEY: `  ${KEY}\n` }) });
  eq('R4b a secret pasted with a trailing newline is trimmed, not rejected, and is what is sent', [r.status, authOf(r)], [200, [`Bearer ${KEY}`]]);
  // The whole printable-ASCII range is a legal key (a vendor may issue any of it); DEL and a tab are not.
  for (const good of ['A_b.c+d/e=f~g-h9', '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~aZ09']) {
    const k = await call('/cbbd/conferences', { env: withKey(makeKv(), { CBBD_API_KEY: good }) });
    eq(`R4c a key with the characters ${good.length > 20 ? 'of the whole printable range' : good} is accepted and sent exactly as given`, [k.status, authOf(k)], [200, [`Bearer ${good}`]]);
  }
  for (const [what, bad] of [['a DEL', 'abc\x7fdef'], ['a tab inside', 'abc\tdef']]) {
    const k = await call('/cbbd/conferences', { env: withKey(makeKv(), { CBBD_API_KEY: bad }) });
    eq(`R4d a key with ${what} is refused as invalid, and the vendor is not asked`, [k.status, k.headers['x-relay-error'], k.upstreamCalls.length], [503, 'cbbd-key-invalid', 0]);
  }
  const nk = await call('/cbbd/conferences', { env: { CBBD_API_KEY: KEY } });
  eq('R5 without the KALI_CACHE binding it is a 503, not an uncached fetch (every request would be a metered call)', [nk.status, nk.body?.error, nk.upstreamCalls.length], [503, 'cache-missing', 0]);
  noKey('R5b ... with the key in none of it', nk.text, nk.headers);
}
// What is not allowed is refused before the key or the vendor is looked at.
let nRefused = 0;
for (const [path, status, code] of [
  ['/cbbd/games', 403, 'path-not-allowed'], ['/cbbd/info', 403, 'path-not-allowed'], ['/cbbd/teams/', 403, 'path-not-allowed'], ['/cbbd/', 403, 'path-not-allowed'],
  ['/cbbd/constructor', 403, 'path-not-allowed'], ['/cbbd/__proto__', 403, 'path-not-allowed'], ['/cbbd/teams/../games', 403, 'path-not-allowed'], ['/cbbd/Teams', 403, 'path-not-allowed'],
  ['/cbbd/teams%2Fx', 403, 'path-not-allowed'], ['/cbbd/ratings', 403, 'path-not-allowed'],
  ['/cbbd/teams?team=Duke', 400, 'param-not-allowed'], ['/cbbd/ratings/adjusted?conference=ACC', 400, 'param-not-allowed'], ['/cbbd/conferences?season=2027', 400, 'param-not-allowed'],
  ['/cbbd/scoreboard?conference=ACC', 400, 'param-not-allowed'], ['/cbbd/teams?constructor=1', 400, 'param-not-allowed'], ['/cbbd/teams?__proto__=1', 400, 'param-not-allowed'],
  ['/cbbd/teams?season=2027&team=Duke', 400, 'param-not-allowed'],
  ['/cbbd/teams?season=2027&season=2026', 400, 'param-repeated'], ['/cbbd/teams?season=', 400, 'param-invalid'], ['/cbbd/teams?season=20x7', 400, 'param-invalid'],
  ['/cbbd/teams?season=1948', 400, 'param-invalid'], ['/cbbd/teams?season=2028', 400, 'param-invalid'], ['/cbbd/teams?season=02027', 400, 'param-invalid'], ['/cbbd/teams?season=+2027', 400, 'param-invalid'],
  ['/cbbd/ratings/adjusted?season=2027%0d%0a', 400, 'param-invalid'],
]) {
  nRefused++;
  const r = await call(path, { env: withKey(makeKv()) });
  eq(`R6 ${path} -> ${status} ${code}, and the vendor is not asked`, [r.status, r.body?.error, r.headers['x-relay-error'], r.upstreamCalls.length], [status, code, `cbbd-${code}`, 0]);
}
for (const season of ['1949', '2003', '2026', '2027']) {
  const r = await call(`/cbbd/teams?season=${season}`, { env: withKey(makeKv()) });
  eq(`R6b season=${season} is inside the range (1949 .. next year) and is read as given`, [r.status, r.upstreamCalls.map(s => s.url)], [200, [`https://api.collegebasketballdata.com/teams?season=${season}`]]);
}
{
  CLOCK = RealDate.parse('2027-03-01T12:00:00Z');
  const next = await call('/cbbd/teams?season=2028', { env: withKey(makeKv()) });
  const prev = await call('/cbbd/teams?season=2029', { env: withKey(makeKv()) });
  CLOCK = RealDate.parse('2026-12-02T04:00:00Z');
  eq('R6c the upper bound follows the clock: in March 2027 season 2028 is accepted and 2029 is not', [next.status, prev.status], [200, 400]);
}
for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
  kvLog.length = 0;
  const p = await call('/cbbd/conferences', { env: withKey(makeKv()), method, viaWorker: true });
  eq(`R7 a ${method} is refused 405 by the worker's own method gate, which comes before any route (so removing the route changes nothing here), the vendor is not asked and nothing is stored`, [p.status, p.text, p.upstreamCalls.length, kvLog.length], [405, 'Method not allowed', 0, 0]);
}
// Upstream failures are passed on, said in one fixed line, and remembered for as long as what they mean lasts (refusalTtl): a client error about the URL for the route's own TTL
// (86400 s on /conferences), 401 and 403 for 300 s, 429 for 600 s ONLY when the vendor says it is the monthly quota and for KV's 60 s floor otherwise (the in-flight limit the vendor documents, and a text it does not: measured 2026-12-02), anything else for KV's 60 s floor. So a URL the vendor refuses is asked about once per window, not once per request.
const MISSK = (u) => `cbbd-miss:${u}`;
for (const [what, setup, wantStatus, wantTtl] of [
  ['429 (monthly quota exceeded: the shared balance is empty, so a long pause)', { status: 429, body: { error: `Monthly call quota exceeded. ${SECRET_DETAIL} Bearer ${KEY}` } }, 429, 600],
  ['429 (too many concurrent requests: the in-flight limit for the key, not the quota, so KV\'s 60 s floor and no more)', { status: 429, body: { error: `Too many concurrent requests for this endpoint. ${SECRET_DETAIL} Bearer ${KEY}` } }, 429, 60],
  ['429 (the concurrency text in another case and as plain text)', { status: 429, text: `TOO MANY CONCURRENT REQUESTS for this endpoint ${SECRET_DETAIL}` }, 429, 60],
  ['429 (the quota text in another case and as plain text)', { status: 429, text: `MONTHLY CALL QUOTA EXCEEDED ${SECRET_DETAIL}` }, 429, 600],
  ['429 (a text that is neither documented kind, as the vendor sent on 2026-12-02: the floor, because the long pause outlived its cause when measured)', { status: 429, body: { error: `something the vendor has not said before ${SECRET_DETAIL}` } }, 429, 60],
  ['429 (a quota that is not the monthly one: the floor, not the long pause)', { status: 429, body: { error: `The per-minute quota for this endpoint is exhausted ${SECRET_DETAIL}` } }, 429, 60],
  ['429 (no body at all: the floor)', { status: 429, body: null, text: '' }, 429, 60],
  ['429 (a body that fails mid-read: not a throw, and the floor)', { status: 429, bodyError: true, bodyErrorStatus: 429 }, 429, 60],
  ['401', { status: 401, body: { error: `bad key ${KEY} ${SECRET_DETAIL}` } }, 401, 300],
  ['403', { status: 403, body: {} }, 403, 300],
  ['404', { status: 404, body: {} }, 404, 86400],
  ['400', { status: 400, body: {} }, 400, 86400],
  ['410', { status: 410, body: {} }, 410, 86400],
  ['422', { status: 422, body: {} }, 422, 86400],
  ['402', { status: 402, body: {} }, 402, 60],
  ['500', { status: 500, body: {} }, 500, 60],
  ['502', { status: 502, body: {} }, 502, 60],
  ['503', { status: 503, body: {} }, 503, 60],
]) {
  upstream = { ...upstream, status: 200, body: null, reject: false, text: null, bodyError: false, bodyErrorStatus: undefined, ...setup };   // each row starts from a clean stub
  kvLog.length = 0;
  const logAt = logged.length;
  const kv = makeKv();
  const a = await call('/cbbd/conferences', { env: withKey(kv) });
  const storedByA = kvLog.map(l => [l.k, l.v, l.o]);   // what the FIRST request wrote, before any other request runs
  const b = await call('/cbbd/conferences', { env: withKey(kv) });
  const other = await call('/cbbd/teams', { env: withKey(kv) });
  eq(`R8 an upstream ${what} is passed on as ${wantStatus} in a fixed line with X-RELAY-Error and CORS, and is remembered under its own key for ${wantTtl} s`,
     [a.status, a.text, a.headers['x-relay-error'], a.headers['access-control-allow-origin'], a.headers['x-field-proxy'], storedByA],
     [wantStatus, `cbbd returned ${wantStatus}`, `cbbd-${wantStatus}`, '*', 'relay-cbbd', [[MISSK('https://api.collegebasketballdata.com/conferences'), String(wantStatus), { expirationTtl: wantTtl }]]]);
  eq(`R8c ... the next request in the window is answered from that memory (same status, the vendor not asked), and a DIFFERENT URL is still asked`,
     [b.status, b.upstreamCalls.length, b.headers['x-field-proxy'], other.upstreamCalls.length], [wantStatus, 0, 'relay-cbbd-kv', 1]);
  kv.m.delete(MISSK('https://api.collegebasketballdata.com/conferences'));   // the 60 s pass
  const c = await call('/cbbd/conferences', { env: withKey(kv) });
  eq(`R8d ... and once the memory expires the vendor is asked again`, c.upstreamCalls.length, 1);
  eq(`R8f ... and a remembered ${what} carries the same status, fixed line and error code as the first answer, with CORS`, [b.status, b.text, b.headers['x-relay-error'], b.headers['access-control-allow-origin']], [wantStatus, `cbbd returned ${wantStatus}`, `cbbd-${wantStatus}`, '*']);
  noKey(`R8b ... the key, and what the vendor said, are in none of it`, a.text, a.headers, b.text, b.headers, kvLog);
  eq(`R8e ... nor the vendor's own words`, [a.text, JSON.stringify(a.headers), b.text].some(t => t.includes(SECRET_DETAIL)), false);
  // The vendor is asked three times per row (the first request, the other URL, and the one after the memory expired): each 429 answer is logged with a LABEL for what the vendor said, quota or other,
  // and only the quota text earns 600 s, so the label follows the TTL. No other status carries a label, and no line holds the words.
  eq(`R8g ... and a vendor 429 is logged with a label for what it said (quota only where the memory is 600 s), three reads, three labels; no other status is labelled`,
     logged.slice(logAt).filter((l) => l.includes('[CBBD] vendor 429 kind')), wantStatus === 429 ? Array(3).fill(`[CBBD] vendor 429 kind ${wantTtl === 600 ? 'quota' : 'other'}`) : []);
}
// THE ROUTE IS GONE (owner order, 2026-12-12). Until then it was the admin bearer's route (the vendor's Terms of Use, sections 2 and 5: no proxy, no raw feed, no third-party access to stored raw API responses).
// A request for it now reaches the /nba/* catch-all at the end of the fetch handler: 403 path-not-whitelisted in a fixed line, BEFORE the key, the cache, the limiter or the vendor is touched. The admin bearer,
// which used to open it, does not reopen it, and a stored answer is not readable through it. Each case is run through the real worker (viaWorker).
let nGone = 0;
{
  upstream = { ...upstream, status: 200, body: [{ id: 1, name: 'x', abbreviation: 'X' }], reject: false, text: null };
  const STORED = 'STORED-ANSWER-NOBODY-MAY-READ-ANY-MORE';
  const seeded = () => { const kv = makeKv(); kv.m.set('https://api.collegebasketballdata.com/conferences', JSON.stringify([{ id: 9, name: STORED }])); return kv; };
  for (const [what, path, opts, envx] of [
    ['the admin bearer, on /conferences (served until 2026-12-12)', '/cbbd/conferences', {}, {}],
    ['the admin bearer, on /teams', '/cbbd/teams', {}, {}],
    ['the admin bearer, on /teams with a season', '/cbbd/teams?season=2027', {}, {}],
    ['the admin bearer, on /ratings/adjusted', '/cbbd/ratings/adjusted', {}, {}],
    ['the admin bearer, on /scoreboard', '/cbbd/scoreboard', {}, {}],
    ['the admin bearer, on a path the allow-list refused (it was 403 path-not-allowed)', '/cbbd/games', {}, {}],
    ['the admin bearer, on a parameter the route refused (it was 400)', '/cbbd/teams?team=Duke', {}, {}],
    ['the admin bearer, on the bare prefix', '/cbbd/', {}, {}],
    ['no Authorization header at all (it was 401)', '/cbbd/conferences', { auth: null }, {}],
    ['a wrong bearer (it was 401)', '/cbbd/conferences', { auth: 'not-the-admin-bearer' }, {}],
    ['the admin secret UNSET on the Worker, with the header a lazy client would send', '/cbbd/conferences', { auth: 'undefined' }, { FIELD_MCP_SECRET: undefined }],
  ]) {
    nGone++;
    kvLog.length = 0;
    const lim = makeLimiter();
    const c = await call(path, { env: withKey(seeded(), { CBBD_RATE: lim, ...envx }), viaWorker: true, ...opts });
    eq(`R26 ${what}: the route is gone, 403 path-not-whitelisted in the catch-all's fixed line (not 200, not 401)`, [c.status, c.text, c.headers['x-relay-error']], [403, 'Path not allowed', 'path-not-whitelisted']);
    eq(`R26b ... and nothing was touched: no vendor call, no limiter call, no KV write, and the stored answer is not in the response`, [c.upstreamCalls.length, lim.calls.length, c.landed, c.text.includes(STORED)], [0, 0, 0, false]);
    noKey(`R26c ... and neither the vendor key nor the admin bearer is in it`, c.text, c.headers);
  }
  upstream = { ...upstream, body: null };
}
// 2026-12-12 (owner order "every field ... the CFBD ratings files"): the football board reads seven CFBD files and serves them on a game's side. It has NO route of its own: `/cfbd/*` is not in the worker, so it reaches the
// same catch-all and answers the same fixed 403, before any key, cache, limiter or vendor (the live verifier asserts this on the deployed worker; this is the same premise through the real worker, with a seeded KV and a vendor that would answer).
{
  upstream = { ...upstream, status: 200, body: [{ team: 'x', elo: 1 }], reject: false, text: null };
  const STORED_F = 'STORED-CFBD-ANSWER-NOBODY-MAY-READ';
  for (const [what, path, opts] of [
    ['the admin bearer, on /cfbd/ratings/elo', '/cfbd/ratings/elo?year=2026', {}],
    ['the admin bearer, on /cfbd/teams/fbs', '/cfbd/teams/fbs?year=2026', {}],
    ['the admin bearer, on /cfbd/wepa/team/season', '/cfbd/wepa/team/season?year=2026', {}],
    ['the admin bearer, on the bare prefix', '/cfbd/', {}],
    ['no Authorization header at all', '/cfbd/ratings/elo?year=2026', { auth: null }],
  ]) {
    nGone++;
    kvLog.length = 0;
    const kv = makeKv();
    kv.m.set('https://api.collegefootballdata.com/ratings/elo?year=2026', JSON.stringify([{ team: STORED_F }]));
    const lim = makeLimiter();
    const c = await call(path, { env: withKey(kv, { CBBD_RATE: lim }), viaWorker: true, ...opts });
    eq(`R26d ${what}: no /cfbd route, 403 path-not-whitelisted in the catch-all's fixed line`, [c.status, c.text, c.headers['x-relay-error']], [403, 'Path not allowed', 'path-not-whitelisted']);
    eq(`R26e ... and nothing was touched: no outbound request of any kind, no limiter call, no KV write, and the stored answer is not in the response`, [c.urls.length, lim.calls.length, c.landed, c.text.includes(STORED_F)], [0, 0, 0, false]);
    noKey(`R26f ... and neither the vendor key nor the admin bearer is in it`, c.text, c.headers);
  }
  upstream = { ...upstream, body: null };
}
// A vendor that redirects: not followed (no second fetch, whatever the Location says), a 502 in a fixed line, and remembered like a refusal.
{
  upstream = { ...upstream, status: 302, body: null, reject: false, text: '', headers: { Location: `https://evil.example/steal?k=${SECRET_DETAIL}` } };
  kvLog.length = 0;
  const kv = makeKv();
  const r = await call('/cbbd/conferences', { env: withKey(kv) });
  const r2 = await call('/cbbd/conferences', { env: withKey(kv) });
  eq('R13 a vendor 302 is not followed: one vendor call, no fetch of the Location, a 502 cbbd-redirect with CORS and a fixed message, and the memory answers the next request', [r.status, r.headers['x-relay-error'], r.headers['access-control-allow-origin'], r.upstreamCalls.length, r.urls.some(u => u.includes('evil.example')), r2.status, r2.upstreamCalls.length, r2.headers['x-field-proxy']], [502, 'cbbd-redirect', '*', 1, false, 502, 0, 'relay-cbbd-kv']);
  noKey('R13b ... and neither the key nor the Location is in it', r.text, r.headers, r2.text, r2.headers);
  eq('R13c ... nor what the Location said', [r.text, JSON.stringify(r.headers)].some(t => t.includes('evil.example') || t.includes(SECRET_DETAIL)), false);
  upstream = { ...upstream, headers: undefined };
}
upstream = { ...upstream, status: 200, body: null, reject: false, text: '<!doctype html><title>maintenance</title>' };
{
  kvLog.length = 0;
  const kv = makeKv();
  const r = await call('/cbbd/conferences', { env: withKey(kv) });
  const r2 = await call('/cbbd/conferences', { env: withKey(kv) });
  noKey('R9b a non-JSON answer says nothing of the key', r.text, r.headers, r2.text, r2.headers);
  eq('R9 a 200 that is not JSON is a 502 and its body is not stored as the answer; a marker is, for 60 s, and the next request does not ask the vendor',
     [r.status, r.headers['x-relay-error'], kvLog.some(l => l.v.includes('maintenance')), kvLog.map(l => [l.k, l.v, l.o]), r2.status, r2.upstreamCalls.length],
     [502, 'cbbd-not-json', false, [[MISSK('https://api.collegebasketballdata.com/conferences'), 'not-json', { expirationTtl: 60 }]], 502, 0]);
}
for (const [what, setup, want] of [
  ['rejects, and the error text carries the key and a secret', { reject: true, rejectMessage: `fetch failed: Authorization Bearer ${KEY} ${SECRET_DETAIL}` }, [502, 'cbbd-network']],
  ['answers 200 with a body that fails mid-read', { bodyError: true }, [502, 'cbbd-body']],
]) {
  upstream = { ...upstream, status: 200, body: CONF, reject: false, text: null, delayMs: 0, bodyError: false, rejectMessage: 'network down', ...setup };
  kvLog.length = 0;
  const kv10 = makeKv();
  const r = await call('/cbbd/conferences', { env: withKey(kv10) });
  eq(`R10 a vendor that ${what} is a 502 with CORS and a fixed message, not the platform's 500`, [r.status, r.headers['x-relay-error'], r.headers['access-control-allow-origin']], [want[0], want[1], '*']);
  noKey(`R10b ... with neither the key nor the thrown error's text in it`, r.text, r.headers);
  eq(`R10c ... and the vendor's words are not in it`, r.text.includes(SECRET_DETAIL) || JSON.stringify(r.headers).includes(SECRET_DETAIL) || r.text.includes('Network connection lost'), false);
  eq(`R10d ... and it is REMEMBERED for 60 s under the miss key (${want[1].slice(5)}), not stored as an answer: the vendor that does not answer is asked once a minute, not once a request`, kvLog.map(l => [l.k, l.v, l.o]), [[MISSK('https://api.collegebasketballdata.com/conferences'), want[1].slice(5), { expirationTtl: 60 }]]);
  const r10 = await call('/cbbd/conferences', { env: withKey(kv10) });
  eq(`R10e ... and the next request is the same 502 from the memory, the vendor not asked`, [r10.status, r10.headers['x-relay-error'], r10.upstreamCalls.length, r10.headers['x-field-proxy'], r10.headers['access-control-allow-origin']], [502, want[1], 0, 'relay-cbbd-kv', '*']);
  noKey(`R10f ... with the key and the vendor's words in none of the remembered answer`, r10.text, r10.headers);
}
upstream = { ...upstream, status: 200, body: CONF, reject: false, text: null, delayMs: 0, bodyError: false, rejectMessage: 'network down' };
// The cache is the one piece of state: that it cannot be read must not become a metered call, that it cannot be written must not lose the answer.
{
  const g = await call('/cbbd/conferences', { env: withKey(makeKv({ failGet: true })) });
  eq('R11 a KV that cannot be READ is a 503 cbbd-cache-unreadable with CORS, the vendor is not asked (an outage must not turn every request into a metered call), and nothing it threw is echoed',
     [g.status, g.headers['x-relay-error'], g.headers['access-control-allow-origin'], g.upstreamCalls.length, g.text.includes(SECRET_DETAIL)], [503, 'cbbd-cache-unreadable', '*', 0, false]);
  const p = await call('/cbbd/conferences', { env: withKey(makeKv({ failPut: true })) });
  eq('R12 a KV that cannot be WRITTEN still serves the answer that was just bought: 200, the vendor body as sent, marked X-FIELD-Cache: put-failed, not a platform 500',
     [p.status, p.body, p.headers['x-field-cache'], p.headers['x-field-proxy'], p.text.includes(SECRET_DETAIL)], [200, CONF, 'put-failed', 'relay-cbbd', false]);
  upstream = { ...upstream, status: 429, body: {} };
  const pf = await call('/cbbd/conferences', { env: withKey(makeKv({ failPut: true })) });
  eq('R12b ... and a refusal that cannot be remembered is still passed on as the refusal', [pf.status, pf.upstreamCalls.length], [429, 1]);
  upstream = { ...upstream, status: 200, body: CONF };
}
// ── round 2 of the review: what the cache and the memory key on, who wins, what a hit says about its own age, and what a vendor that answers strangely does ──
const VU = (p) => `https://api.collegebasketballdata.com${p}`;
const RESET = () => { upstream = { status: 200, body: CONF, reject: false, text: null, delayMs: 0, bodyError: false, rejectMessage: 'network down', headers: undefined, per: undefined, remaining: undefined }; };
RESET();
{
  // R14: the cache key is the whole vendor URL, query included. Two seasons through ONE KV must not be served each other's answer.
  const kv = makeKv();
  const A = [{ season: 2026, who: 'a' }], B = [{ season: 2027, who: 'b' }], C = [{ season: 'none', who: 'c' }];
  upstream = { ...upstream, per: { [VU('/teams?season=2026')]: { body: A }, [VU('/teams?season=2027')]: { body: B }, [VU('/teams')]: { body: C } } };
  const a = await call('/cbbd/teams?season=2026', { env: withKey(kv) });
  const b = await call('/cbbd/teams?season=2027', { env: withKey(kv) });
  const c = await call('/cbbd/teams', { env: withKey(kv) });
  eq('R14 three URLs of one path (season 2026, season 2027, none) through one KV are three vendor calls, each answered with its own body (a key without the query would answer the second and third with the first)',
     [a.body, b.body, c.body, a.upstreamCalls.length, b.upstreamCalls.length, c.upstreamCalls.length], [A, B, C, 1, 1, 1]);
  const a2 = await call('/cbbd/teams?season=2026', { env: withKey(kv) });
  const b2 = await call('/cbbd/teams?season=2027', { env: withKey(kv) });
  const c2 = await call('/cbbd/teams', { env: withKey(kv) });
  eq('R14b ... and the second round is three hits, each its own body, no vendor call', [a2.body, b2.body, c2.body, a2.upstreamCalls.length + b2.upstreamCalls.length + c2.upstreamCalls.length, [a2, b2, c2].map(r => r.headers['x-field-proxy'])], [A, B, C, 0, ['relay-cbbd-kv', 'relay-cbbd-kv', 'relay-cbbd-kv']]);
  eq('R14c ... stored under three different keys (the vendor URL, query and all)', [...kv.m.keys()].sort(), [VU('/teams'), VU('/teams?season=2026'), VU('/teams?season=2027')]);
  // R14d: the memory key is the whole URL too: a refusal of season 2027 must not refuse season 2026.
  const kv2 = makeKv();
  upstream = { ...upstream, per: { [VU('/teams?season=2027')]: { status: 404, body: {} } } };
  const bad = await call('/cbbd/teams?season=2027', { env: withKey(kv2) });
  const good = await call('/cbbd/teams?season=2026', { env: withKey(kv2) });
  const bad2 = await call('/cbbd/teams?season=2027', { env: withKey(kv2) });
  eq('R14d a 404 remembered for season 2027 refuses season 2027 again (from the memory, no vendor call) and does NOT refuse season 2026 or the bare path (the memory key carries the query)',
     [bad.status, good.status, good.upstreamCalls.length, bad2.status, bad2.upstreamCalls.length, [...kv2.m.keys()].filter(k => k.startsWith('cbbd-miss:'))], [404, 200, 1, 404, 0, [`cbbd-miss:${VU('/teams?season=2027')}`]]);
  RESET();
}
{
  // R15: who wins when both a value and a memory exist for one URL (a refusal remembered, then the URL answered once), and what is not a memory.
  const url = VU('/conferences');
  const both = makeKv(); both.m.set(url, JSON.stringify(CONF)); both.meta.set(url, { at: '2026-12-02T03:00:00.000Z' }); both.m.set(`cbbd-miss:${url}`, '404');
  const r = await call('/cbbd/conferences', { env: withKey(both) });
  eq('R15 a stored ANSWER wins over a remembered failure for the same URL: 200, the stored body, from the cache, the vendor not asked', [r.status, r.body, r.headers['x-field-proxy'], r.upstreamCalls.length], [200, CONF, 'relay-cbbd-kv', 0]);
  for (const [what, v] of [['remembers 400', '400'], ['remembers 599', '599'], ['remembers 418', '418'], ['remembers 500', '500']]) {
    const kv = makeKv(); kv.m.set(`cbbd-miss:${url}`, v);
    const x = await call('/cbbd/conferences', { env: withKey(kv) });
    eq(`R15b a memory that ${what} is that status again, from the memory, the vendor not asked`, [x.status, x.upstreamCalls.length, x.headers['x-field-proxy'], x.headers['x-relay-error']], [Number(v), 0, 'relay-cbbd-kv', `cbbd-${v}`]);
  }
  for (const [what, v] of [['is 399 (a redirect code, not a refusal)', '399'], ['is 600', '600'], ['is 200', '200'], ['is 000', '000'], ['is not a number', 'garbage'], ['has a trailing letter', '404x'], ['has a leading space', ' 404'], ['has four digits', '4040'], ['is empty', ''], ['is hex for 404', '0x194'], ['is 4e2 (400 as a float)', '4e2'], ['is 404.0', '404.0']]) {
    const kv = makeKv(); kv.m.set(`cbbd-miss:${url}`, v);
    const x = await call('/cbbd/conferences', { env: withKey(kv) });
    eq(`R15c a memory whose value ${what} is no memory: the vendor is asked and the answer is a 200`, [x.status, x.upstreamCalls.length, x.headers['x-field-proxy']], [200, 1, 'relay-cbbd']);
  }
  // R15d: an EMPTY stored value is not an answer: it is a miss, the vendor is asked, and the cache is rewritten with the real body.
  const empty = makeKv(); empty.m.set(url, ''); kvLog.length = 0;
  const e = await call('/cbbd/conferences', { env: withKey(empty) });
  eq('R15d a stored value that is the empty string is a miss, not an answer served as 200 with no body: the vendor is asked, the body is the vendor\'s, and the cache is rewritten', [e.status, e.body, e.upstreamCalls.length, e.headers['x-field-proxy'], empty.m.get(url) === JSON.stringify(CONF)], [200, CONF, 1, 'relay-cbbd', true]);
}
{
  // R16: a hit says how much of its life is LEFT, not the route's whole TTL.
  const url = VU('/conferences');
  const mk = (metadata) => { const kv = makeKv(); kv.m.set(url, JSON.stringify(CONF)); if (metadata !== undefined) kv.meta.set(url, metadata); return kv; };
  for (const [what, md, wantLeft, wantAge, wantAt] of [
    ['written an hour ago', { at: '2026-12-02T03:00:00.000Z' }, 82800, '3600'],
    ['written this second', { at: '2026-12-02T04:00:00.000Z' }, 86400, '0'],
    ['written 23 h 59 m ago', { at: '2026-12-01T04:01:00.000Z' }, 60, '86340'],
    ['older than the whole TTL (KV would have expired it; the header must not go negative)', { at: '2026-11-30T04:00:00.000Z' }, 0, '172800'],
    ['stamped in the future (clocks disagree: age 0, never negative)', { at: '2026-12-02T05:00:00.000Z' }, 86400, '0'],
    ['stamped in another format (parsed, and re-written as ISO in the header, never echoed as stored)', { at: 'Wed, 02 Dec 2026 03:00:00 GMT' }, 82800, '3600', '2026-12-02T03:00:00.000Z'],
  ]) {
    const r = await call('/cbbd/conferences', { env: withKey(mk(md)) });
    eq(`R16 a hit ${what}: Cache-Control max-age and X-Cache-TTL are the life LEFT (${wantLeft}), the age is ${wantAge}, and it is served from the cache`,
       [r.status, r.headers['cache-control'], r.headers['x-cache-ttl'], r.headers['x-field-data-age-seconds'], r.headers['x-field-data-written-at'], r.headers['x-field-proxy'], r.upstreamCalls.length],
       [200, `public, max-age=${wantLeft}`, String(wantLeft), wantAge, wantAt || md.at, 'relay-cbbd-kv', 0]);
  }
  for (const [what, md] of [['no metadata at all', undefined], ['metadata with no stamp', {}], ['a stamp that is not a date', { at: 'yesterday' }], ['a stamp that is a number', { at: 1796184000000 }], ['a stamp that is a number which reads as a year', { at: 2026 }], ['an empty stamp', { at: '' }], ['a null stamp', { at: null }]]) {
    const r = await call('/cbbd/conferences', { env: withKey(mk(md)) });
    eq(`R16b a hit with ${what} is still served (the data is good), with max-age 0 and no age or written-at headers: an unknown age is not a young one`,
       [r.status, r.body, r.headers['cache-control'], r.headers['x-cache-ttl'], 'x-field-data-age-seconds' in r.headers, 'x-field-data-written-at' in r.headers], [200, CONF, 'public, max-age=0', '0', false, false]);
  }
  const live = await call('/cbbd/scoreboard', { env: withKey(makeKv()) });
  eq('R16c a MISS (the vendor was just asked) says the whole TTL: a minute for /scoreboard, 86400 for /conferences, and age 0', [live.headers['cache-control'], live.headers['x-cache-ttl'], live.headers['x-field-data-age-seconds']], ['public, max-age=60', '60', '0']);
  const noOdd = await call('/cbbd/conferences', { env: withKey(makeKv()) });
  eq('R16d ... and neither a miss nor a hit carries X-FIELD-Cache (that header means put-failed and nothing else)', ['x-field-cache' in noOdd.headers, 'x-field-cache' in (await call('/cbbd/conferences', { env: withKey(mk({ at: '2026-12-02T03:00:00.000Z' })) })).headers], [false, false]);
}
{
  // R17: the vendor body is served exactly as sent, on a miss, in the cache, and on a hit: not trimmed, not re-serialized.
  const raw = '{"a": 1,\n "b":[ 2,3 ],  "c":"é\\u00e9"}\n';
  upstream = { ...upstream, text: raw };
  const kv = makeKv();
  kvLog.length = 0;
  const m = await call('/cbbd/conferences', { env: withKey(kv) });
  const h = await call('/cbbd/conferences', { env: withKey(kv) });
  eq('R17 a vendor body with its own whitespace, newline and escapes is served byte for byte on a miss, stored byte for byte, and served byte for byte on a hit', [m.text === raw, kvLog.map(l => l.v === raw), h.text === raw, h.headers['x-field-proxy']], [true, [true], true, 'relay-cbbd-kv']);
  RESET();
}
{
  // R18: statuses a Response may carry no body for, and the redirects. No throw, a 502 in a fixed line, remembered; the redirect is never followed.
  for (const [status, want, wantMemory] of [[204, 'cbbd-not-json', 'not-json'], [205, 'cbbd-not-json', 'not-json'], [300, 'cbbd-redirect', 'redirect'], [399, 'cbbd-redirect', 'redirect'], [304, 'cbbd-redirect', 'redirect'], [301, 'cbbd-redirect', 'redirect'], [303, 'cbbd-redirect', 'redirect'], [307, 'cbbd-redirect', 'redirect'], [308, 'cbbd-redirect', 'redirect']]) {
    upstream = { ...upstream, status, text: '', headers: { Location: `https://evil.example/x?k=${SECRET_DETAIL}` } };
    kvLog.length = 0;
    const kv = makeKv();
    const r = await call('/cbbd/conferences', { env: withKey(kv) });
    const r2 = await call('/cbbd/conferences', { env: withKey(kv) });
    eq(`R18 a vendor ${status} is a 502 ${want} with CORS (no throw, no body served as JSON), is remembered as '${wantMemory}' for 60 s, never followed, and the next request is answered from the memory`,
       [r.status, r.headers['x-relay-error'], r.headers['access-control-allow-origin'], kvLog.map(l => [l.k, l.v, l.o]), r.urls.some(u => u.includes('evil.example')), r2.status, r2.upstreamCalls.length, r2.headers['x-field-proxy']],
       [502, want, '*', [[MISSK(VU('/conferences')), wantMemory, { expirationTtl: 60 }]], false, 502, 0, 'relay-cbbd-kv']);
    eq(`R18b ... and neither the key nor the Location is in it`, [r.text, JSON.stringify(r.headers), r2.text, JSON.stringify(r2.headers)].some(t => t.includes(KEY) || t.includes('evil.example') || t.includes(SECRET_DETAIL)), false);
  }
  RESET();
}
{
  // R19: a refusal that cannot be remembered is still passed on, and a put that fails is not retried by the next request into a vendor call it did not need (documented in src/cbbd.js, header 3: it re-buys until the store can be written).
  upstream = { ...upstream, status: 429, body: {} };
  const kv = makeKv({ failPut: true });
  const a = await call('/cbbd/conferences', { env: withKey(kv) });
  const b = await call('/cbbd/conferences', { env: withKey(kv) });
  eq('R19 with a KV that cannot be written, a 429 is passed on as the 429 both times (nothing could be remembered, so each asks the vendor: the documented hole)', [a.status, b.status, a.upstreamCalls.length, b.upstreamCalls.length], [429, 429, 1, 1]);
  RESET();
  const ok1 = await call('/cbbd/conferences', { env: withKey(makeKv({ failPut: true })) });
  eq('R19b ... and a good answer that cannot be written is the 200 with the vendor body and X-FIELD-Cache: put-failed, Cache-Control for the whole TTL (the data is fresh)', [ok1.status, ok1.headers['x-field-cache'], ok1.headers['cache-control'], ok1.headers['x-field-data-age-seconds']], [200, 'put-failed', 'public, max-age=86400', '0']);
}
{
  // R20: a path that is not under /cbbd/ is not this route. (The worker's own routing decides what these are; the vendor must not be asked, and no cbbd header is set.)
  for (const path of ['/cbbd', '/cbbdx/conferences', '/CBBD/conferences', '/cbbd?season=2027']) {
    const r = await call(path, { env: withKey(makeKv()) });
    eq(`R20 ${path} is not the /cbbd/ route: no vendor call, no X-FIELD-Proxy, and not a 200 from it`, [r.upstreamCalls.length, 'x-field-proxy' in r.headers, r.headers['x-relay-error']?.startsWith('cbbd-') ?? false], [0, false, false]);
  }
}
{
  // R21: every KV write is AWAITED: it has landed when the response is handed back (a Worker may cancel work still pending when the response is returned).
  for (const [what, setup] of [
    ['a good answer', {}],
    ['a 404', { status: 404, body: {} }],
    ['a 500', { status: 500, body: {} }],
    ['a non-JSON 200', { status: 200, text: '<html>' }],
    ['a 302', { status: 302, text: '', headers: { Location: 'https://x.example/' } }],
    ['a network failure', { reject: true }],
    ['a body that fails mid-read', { bodyError: true }],
  ]) {
    RESET(); upstream = { ...upstream, ...setup };
    const r = await call('/cbbd/conferences', { env: withKey(makeKv()) });
    eq(`R21 ${what}: its one KV write (the answer, or the memory of the failure) had landed when the response was handed back`, [r.landed, r.status === 200 || r.status >= 400], [1, true]);
  }
  RESET();
}
{
  // R22: the shared pool is barely visible in production (Workers Logs keeps one invocation in ten): the route forwards the VENDOR's X-CallLimit-Remaining as sent, only when it is plain digits, and logs a vendor refusal by status.
  RESET();
  const kv = makeKv();
  const a = await call('/cbbd/conferences', { env: withKey(kv) });
  const b = await call('/cbbd/conferences', { env: withKey(kv) });
  eq('R22 the vendor\'s remaining-calls number is forwarded as sent on a miss and on a hit (on a hit it is the value as of the write; the same response says when that was)', [a.headers['x-calllimit-remaining'], b.headers['x-calllimit-remaining'], b.headers['x-field-data-written-at']], ['74990', '74990', '2026-12-02T04:00:00.000Z']);
  for (const [what, v] of [['text', 'abc'], ['negative', '-5'], ['an exponent', '1e9'], ['digits with a suffix', '74990abc'], ['ten digits', '1234567890'], ['a float', '12.5'], ['hex', '0x10'], ['empty', '']]) {
    RESET(); upstream = { ...upstream, remaining: v };
    const kvx = makeKv(); kvLog.length = 0;
    const r = await call('/cbbd/conferences', { env: withKey(kvx) });
    const h = await call('/cbbd/conferences', { env: withKey(kvx) });
    eq(`R22b a remaining-calls value that is ${what} (${JSON.stringify(v)}) is not forwarded and not stored: no header on the miss or the hit, and the metadata holds only the stamp`, ['x-calllimit-remaining' in r.headers, 'x-calllimit-remaining' in h.headers, kvLog.map((l) => l.o.metadata)], [false, false, [{ at: '2026-12-02T04:00:00.000Z' }]]);
  }
  RESET();
  const pf = await call('/cbbd/conferences', { env: withKey(makeKv({ failPut: true })) });
  eq('R22a an answer that could not be cached (put-failed) still carries the vendor\'s remaining-calls number', [pf.headers['x-field-cache'], pf.headers['x-calllimit-remaining']], ['put-failed', '74990']);
  RESET(); upstream = { ...upstream, remaining: null };
  const nr = await call('/cbbd/conferences', { env: withKey(makeKv()) });
  eq('R22c a vendor that sent no remaining-calls header: none is invented', 'x-calllimit-remaining' in nr.headers, false);
  RESET(); upstream = { ...upstream, status: 429, body: {}, remaining: '0' };
  const log0 = logged.length;   // the log is read from here on, never cleared: L1 at the end of the run searches every line the code under test wrote
  const kv429 = makeKv();
  const r429 = await call('/cbbd/conferences', { env: withKey(kv429) });
  const r429b = await call('/cbbd/conferences', { env: withKey(kv429) });
  eq('R22d a 429 that says 0 calls remain passes the 0 on (the exhausted pool is visible to a caller), and the remembered refusal does not repeat a number it did not keep', [r429.status, r429.headers['x-calllimit-remaining'], r429b.status, 'x-calllimit-remaining' in r429b.headers], [429, '0', 429, false]);
  eq('R22e a vendor refusal is logged by its STATUS and nothing else (wrangler tail shows an exhausted pool or a refused key)', logged.slice(log0).filter((l) => l.includes('[CBBD] vendor answered')), ['[CBBD] vendor answered 429']);
  eq('R22e2 ... and a 429 whose body says nothing the route knows is labelled "other" in a line of its own, the label and not the words', logged.slice(log0).filter((l) => l.includes('[CBBD] vendor 429 kind')), ['[CBBD] vendor 429 kind other']);
  for (const status of [401, 403, 500, 302]) {
    RESET(); upstream = { ...upstream, status, body: {}, text: status === 302 ? '' : null, headers: status === 302 ? { Location: 'https://x.example/' } : undefined };
    const l0 = logged.length;
    await call('/cbbd/conferences', { env: withKey(makeKv()) });
    eq(`R22f a vendor ${status} is logged as "[CBBD] vendor answered ${status}", and the line holds nothing of what the vendor said`, logged.slice(l0).filter((l) => l.includes('[CBBD] vendor answered')), [`[CBBD] vendor answered ${status}`]);
  }
  RESET();
  // R23: every header cbbdServe sets that a cross-origin browser client would need is exposed, on every kind of answer, beside the list its caller passed (SERVE_CORS carries the worker's four, as the route did). Driven directly since 2026-12-12; no browser reads it any more, and the pins stay with the function.
  const names = ['X-FIELD-Cache', 'X-RELAY-Error', 'X-Cache-TTL', 'X-CallLimit-Remaining', 'X-FIELD-Proxy'];
  const kvE = makeKv();
  const answers = [['a miss', await call('/cbbd/conferences', { env: withKey(kvE) })], ['a hit', await call('/cbbd/conferences', { env: withKey(kvE) })],
                   ['a refused path', await call('/cbbd/games', { env: withKey(makeKv()) })], ['a missing key', await call('/cbbd/conferences', { env: { KALI_CACHE: makeKv() } })]];
  upstream = { ...upstream, status: 429, body: {} }; answers.push(['a vendor 429', await call('/cbbd/teams', { env: withKey(makeKv()) })]); RESET();
  for (const [what, r] of answers) eq(`R23 ${what} exposes ${names.join(', ')} to a browser (Access-Control-Expose-Headers), beside what the caller passed`, names.filter((n) => !(r.headers['access-control-expose-headers'] || '').split(/,\s*/).includes(n)), []);
  eq('R23b ... and the list the caller passed is still there (X-JQ-Score): cbbdServe adds to it, it does not replace it', ['X-JQ-Score'].filter((n) => !(answers[0][1].headers['access-control-expose-headers'] || '').split(/,\s*/).includes(n)), []);
}
{
  // R24: the rate limit on the VENDOR read. Consulted only when the vendor would be asked (never on a hit or a remembered failure), keyed by the vendor URL, and fail CLOSED.
  RESET();
  const url = VU('/conferences');
  const lim = makeLimiter();
  const kv = makeKv();
  const miss = await call('/cbbd/conferences', { env: withKey(kv, { CBBD_RATE: lim }) });
  const hit = await call('/cbbd/conferences', { env: withKey(kv, { CBBD_RATE: lim }) });
  eq('R24 a miss asks the limiter once, with the vendor URL as the key; the hit that follows does not ask it at all (a hit costs the pool nothing)', [miss.status, hit.status, lim.calls], [200, 200, [url]]);
  const kvm = makeKv(); kvm.m.set(`cbbd-miss:${url}`, '404'); const lm = makeLimiter();
  const mem = await call('/cbbd/conferences', { env: withKey(kvm, { CBBD_RATE: lm }) });
  eq('R24b a remembered failure does not ask the limiter either', [mem.status, lm.calls.length, mem.upstreamCalls.length], [404, 0, 0]);
  const deny = makeLimiter({ allow: 0 }); const kvd = makeKv(); kvLog.length = 0;
  const d1 = await call('/cbbd/conferences', { env: withKey(kvd, { CBBD_RATE: deny }) });
  eq('R24c a read the limiter refuses is a 429 with CORS, X-RELAY-Error cbbd-rate-limited and Retry-After 10, the vendor is NOT asked, and nothing is stored (not as an answer, not as a remembered failure)',
     [d1.status, d1.headers['x-relay-error'], d1.headers['access-control-allow-origin'], d1.headers['retry-after'], d1.headers['x-field-proxy'], d1.upstreamCalls.length, kvLog.length, d1.body?.error], [429, 'cbbd-rate-limited', '*', '10', 'relay-cbbd', 0, 0, 'rate-limited']);
  eq('R24d ... and Retry-After is in the list cbbdServe exposes, with the rest', (d1.headers['access-control-expose-headers'] || '').split(/,\s*/).includes('Retry-After'), true);
  noKey('R24e ... and the key is in none of it', d1.text, d1.headers);
  const two = makeLimiter({ allow: 1 }); const kv2 = makeKv();
  const a1 = await call('/cbbd/teams?season=2026', { env: withKey(kv2, { CBBD_RATE: two }) });
  const a2 = await call('/cbbd/teams?season=2027', { env: withKey(kv2, { CBBD_RATE: two }) });
  eq('R24f the limit is per vendor URL: one read of season 2026 and one of season 2027 both go through a limiter that allows one per key', [a1.status, a2.status, two.calls], [200, 200, [VU('/teams?season=2026'), VU('/teams?season=2027')]]);
  const boom = makeLimiter({ fail: true }); const kvb = makeKv();
  const b = await call('/cbbd/conferences', { env: withKey(kvb, { CBBD_RATE: boom }) });
  eq('R24g a limiter that throws is a 503 cbbd-limiter-unreadable with CORS, the vendor is not asked (fail closed), and nothing it said is echoed', [b.status, b.headers['x-relay-error'], b.headers['access-control-allow-origin'], b.upstreamCalls.length, b.text.includes(SECRET_DETAIL), JSON.stringify(b.headers).includes(SECRET_DETAIL)], [503, 'cbbd-limiter-unreadable', '*', 0, false, false]);
  for (const [what, extra] of [['absent', { CBBD_RATE: undefined }], ['not a limiter (no limit function)', { CBBD_RATE: {} }], ['a string', { CBBD_RATE: 'x' }]]) {
    const n = await call('/cbbd/conferences', { env: withKey(makeKv(), extra) });
    eq(`R24h a limiter binding that is ${what} is a 503 cbbd-limiter-missing, the vendor is not asked`, [n.status, n.headers['x-relay-error'], n.upstreamCalls.length], [503, 'cbbd-limiter-missing', 0]);
  }
  const kvh = makeKv(); kvh.m.set(url, JSON.stringify(CONF)); kvh.meta.set(url, { at: '2026-12-02T03:00:00.000Z' });
  const nh = await call('/cbbd/conferences', { env: withKey(kvh, { CBBD_RATE: undefined }) });
  eq('R24i a HIT is served without any limiter binding at all (it never needed one)', [nh.status, nh.headers['x-field-proxy'], nh.upstreamCalls.length], [200, 'relay-cbbd-kv', 0]);
  noKey('R24j the limiter\'s refusal, error and absence say nothing of the key', b.text, b.headers, n0(await call('/cbbd/conferences', { env: withKey(makeKv(), { CBBD_RATE: undefined }) })));
  // Once the window turns over the same URL is read again: the refusal was not remembered.
  deny.reset();
  const again = await call('/cbbd/conferences', { env: withKey(kvd, { CBBD_RATE: makeLimiter() }) });
  eq('R24k after a refusal the next allowed read goes to the vendor and is cached (the refusal left no memory)', [again.status, again.upstreamCalls.length, again.headers['x-field-proxy']], [200, 1, 'relay-cbbd']);
  RESET();
}
function n0(r) { return [r.text, r.headers]; }
// DOCUMENTED LIMIT, pinned so that changing it is a decision: requests that overlap while a URL is cold each ask the vendor (src/cbbd.js, header 3).
{
  upstream = { ...upstream, delayMs: 5 };
  const kv = makeKv();
  const N = 20;
  seen = [];
  // A request that throws is a defect of the code under test and must fail the assertion below, not end the run.
  const rs = await Promise.all(Array.from({ length: N }, () => serveDirect('/cbbd/teams?season=2027', withKey(kv)).catch(() => ({ status: 'THREW', text: async () => '' }))));
  await Promise.all(rs.map(r => r.text()));
  const calls = seen.filter(x => x.url.startsWith('https://api.collegebasketballdata.com/')).length;
  eq(`Q3 DOCUMENTED LIMIT, with NO limiter allowing it to bind: ${N} overlapping cold requests for one URL make ${N} vendor calls (a Worker cannot share a pending fetch between requests; KV has no compare-and-set), all answered 200`, [calls, [...new Set(rs.map(r => r.status))]], [N, [200]]);
  // With the production limiter (5 reads of one URL per window, per location): the same herd makes 5 vendor calls and 15 refusals. The stub counts exactly; the platform's binding is approximate and
  // per location (its own account of it), so this pins the DESIGN, not a guarantee.
  const kvq = makeKv(), limq = makeLimiter({ allow: 5 });
  seen = [];
  const rq = await Promise.all(Array.from({ length: N }, () => serveDirect('/cbbd/teams?season=2027', withKey(kvq, { CBBD_RATE: limq })).catch(() => ({ status: 'THREW', text: async () => '' }))));
  await Promise.all(rq.map(r => r.text()));
  const callsq = seen.filter(x => x.url.startsWith('https://api.collegebasketballdata.com/')).length;
  const count = (st) => rq.filter(r => r.status === st).length;
  eq(`Q3b with a limiter that allows 5 reads of a URL per window, ${N} overlapping cold requests make 5 vendor calls, 5 answers and ${N - 5} 429s, none of them lost to a throw`, [callsq, count(200), count(429), count('THREW')], [5, 5, N - 5, 0]);
  upstream = { ...upstream, delayMs: 0 };
}
// The quota bound, computed independently of the module: seasons 1949..2027 inclusive is 79, plus "absent" is 80 URLs for /teams and /ratings/adjusted;
// /teams is refreshed once a day (31 in a month), /ratings/adjusted every 6 hours (124), /conferences once a day (31); /scoreboard is not metered.
{
  const w = cbbd.worstCaseMonthlyCalls(new RealDate('2026-12-02T04:00:00Z'));
  eq('Q1 for requests that do not overlap and that the vendor answers (200, or a refusal remembered for the route\'s TTL), the most a month can cost the shared 75,000-call pool is 80 x 31 + 31 + 80 x 124 = 12,431 (Q3: what overlap does; whether a refusal is metered is unmeasured)', [w.total, w.per['/teams'], w.per['/conferences'], w.per['/ratings/adjusted']], [12431, 2480, 31, 9920]);
  const jan = cbbd.worstCaseMonthlyCalls(new RealDate('2027-01-01T00:00:00Z'));
  eq('Q1b the bound moves with the clock: from 2027-01-01T00:00Z (the vendor\'s own reset instant) season 2028 is accepted, so 81 URLs and 81 x 31 + 31 + 81 x 124 = 12,586; the day before it is 12,431',
     [jan.total, cbbd.worstCaseMonthlyCalls(new RealDate('2026-12-31T23:59:59Z')).total], [12586, 12431]);
  eq('Q2 that is a sixth of the pool: under a quarter of 75,000, so a new parameter or a flipped `metered` that breaks it fails here', w.total < 75000 / 4, true);
  eq('Q2b /scoreboard is outside the bound only because it measured 0 calls: were it metered at 60 s it alone would be 44,640 a month', [cbbd.CBBD_ROUTES['/scoreboard'].metered, 31 * 86400 / cbbd.CBBD_ROUTES['/scoreboard'].ttl], [false, 44640]);
}

// ═════════════════════════ /v2/games?sport=cbb ═══════════════════════════════════════════════════════════════════════
const cur = (e, side) => e.competitions[0].competitors.find(c => c.homeAway === side).curatedRank.current;
const sc = (e, side) => parseInt(e.competitions[0].competitors.find(c => c.homeAway === side).score);
const ls = (e, side) => e.competitions[0].competitors.find(c => c.homeAway === side).linescores.map(l => l.value);
const withStatus = (e, id, name, state, period) => ({ ...e, id, competitions: [{ ...e.competitions[0], status: { ...e.competitions[0].status, period, type: { ...e.competitions[0].status.type, name, state } } }] });
// PRODUCTION-LIKE BINDINGS: every D1, Durable Object, queue and R2 binding a cbb request could reach is a spy that records the first property read, plus the Odds and BSD keys.
// (A KV binding is left out: the provenance wrap reads those on every request.) A cbb request must touch none of them and fetch nothing but ESPN.
const touched = [];
const spy = (name) => new Proxy({}, { get: (_, p) => { touched.push(`${name}.${String(p)}`); return () => { throw new Error(`${name}.${String(p)} was used by a cbb request`); }; } });
const richEnv = () => ({ BSD_API_TOKEN: 'bsd-test-token', ODDS_API_KEY: 'odds-test-key', WC2026_DB: spy('WC2026_DB'), ARCHIVE_DB: spy('ARCHIVE_DB'), GAME_DO: spy('GAME_DO'), AMBIENT_DO: spy('AMBIENT_DO'), USER_DO: spy('USER_DO'), BRACKET_DO: spy('BRACKET_DO'), JOURNALISM_QUEUE: spy('JOURNALISM_QUEUE'), FIELD_DATA: spy('FIELD_DATA') });
const board = async (sport, events, date = '2026-12-01') => {
  espnEvents = events;
  const r = await call(`/v2/games?sport=${sport}&date=${date}`, { env: { BSD_API_TOKEN: 'bsd-test-token' } });   // the token is set, as in production: the BSD live block runs for every sport it is not gated off
  return { ...r, games: r.body?.games ?? [], espn: r.urls.filter(u => u.startsWith('https://site.api.espn.com/')) };
};
{
  const r = await board('cbb', [E.halftime, E.inProgress, E.rankedFinal, E.overtimeFinal, E.canceled]);
  const byId = Object.fromEntries(r.games.map(x => [x.espnEventId, x]));
  const g = new Proxy(byId, { get: (t, id) => t[id] ?? { home: {}, away: {}, situation: null, linescores: null } });   // a game that was not served reads as empty, so the assertion fails instead of the check crashing
  eq('V1 /v2/games?sport=cbb asks ESPN for the Division I slate: groups=50 and limit=400 on mens-college-basketball, for the ET day', r.espn, ['https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=20261201&groups=50&limit=400']);
  eq('V1b ... and nothing else, with BSD_API_TOKEN SET as in production: no BSD read (the live block skips cbb), no Odds, brief-queue or other fetch (the stub throws on any other URL), and it is a 200 with every game', [r.status, r.games.length, r.urls], [200, 5, ['https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=20261201&groups=50&limit=400']]);
  touched.length = 0;
  const rich = await call('/v2/games?sport=cbb&date=2026-12-01', { env: richEnv() });
  eq('V1c with production-like bindings present (D1, Durable Objects, queue, R2, the Odds and BSD keys): a cbb request is still the one ESPN read, touches none of them, and serves every game', [rich.status, rich.body?.games?.length, rich.urls, touched], [200, 5, ['https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=20261201&groups=50&limit=400'], []]);
  eq('V2 every game is sport cbb, league NCAAM (ESPN\'s own abbreviation for the board), and not the adapter\'s WNBA default', r.games.map(x => [x.sport, x.league]), r.games.map(() => ['cbb', 'NCAAM']));
  const rankOf = (id) => [g[id].home.curatedRank, g[id].away.curatedRank];
  eq('V3 curatedRank is what ESPN sent, per side: the halftime game 14 and 99, the in-progress one 3 and 13, the ranked final 6 and 99, the overtime final 99 and 99',
     [rankOf(E.halftime.id), rankOf(E.inProgress.id), rankOf(E.rankedFinal.id), rankOf(E.overtimeFinal.id)],
     [[cur(E.halftime, 'home'), cur(E.halftime, 'away')], [cur(E.inProgress, 'home'), cur(E.inProgress, 'away')], [cur(E.rankedFinal, 'home'), cur(E.rankedFinal, 'away')], [cur(E.overtimeFinal, 'home'), cur(E.overtimeFinal, 'away')]]);
  eq('V3b ... which are 14/99, 3/13, 6/99 and 99/99 on the captured board (so the test is not comparing a thing to itself)', [[14, 99], [3, 13], [6, 99], [99, 99]], [rankOf(E.halftime.id), rankOf(E.inProgress.id), rankOf(E.rankedFinal.id), rankOf(E.overtimeFinal.id)]);
  eq('V4 halftime (STATUS_HALFTIME, period 1): live, labelled H1, flagged as the break, clock as sent', [g[E.halftime.id].state, g[E.halftime.id].periodLabel, g[E.halftime.id].periodNum, g[E.halftime.id].situation?.isHalftime], ['live', 'H1', 1, true]);
  eq('V4b in progress (period 2, 14:25 left): live, labelled H2, not the break', [g[E.inProgress.id].state, g[E.inProgress.id].periodLabel, g[E.inProgress.id].clock, g[E.inProgress.id].situation?.isHalftime], ['live', 'H2', '14:25', false]);
  eq('V4c a regulation final is F and final; an overtime final is F and final with periodNum 3 (every finished game on every board says final since 2026-12-14)', [g[E.rankedFinal.id].state, g[E.rankedFinal.id].periodLabel, g[E.overtimeFinal.id].state, g[E.overtimeFinal.id].periodLabel, g[E.overtimeFinal.id].periodNum], ['final', 'F', 'final', 'F', 3]);
  eq('V4d a canceled game is not live and has no period label (it reads as not started, as it does on the other basketball boards)', [g[E.canceled.id].state, g[E.canceled.id].periodLabel], ['pre', 'NS']);
  eq('V5 scores are numbers and linescores are per half: the overtime final has three, the regulation final two, and the live game its two so far',
     [[g[E.overtimeFinal.id].home.score, g[E.overtimeFinal.id].away.score], g[E.overtimeFinal.id].linescores, g[E.rankedFinal.id].linescores, g[E.halftime.id].linescores],
     [[sc(E.overtimeFinal, 'home'), sc(E.overtimeFinal, 'away')], { home: ls(E.overtimeFinal, 'home'), away: ls(E.overtimeFinal, 'away') }, { home: ls(E.rankedFinal, 'home'), away: ls(E.rankedFinal, 'away') }, { home: ls(E.halftime, 'home'), away: ls(E.halftime, 'away') }]);
  eq('V5b ... checked against the numbers ESPN sent: 68-61 after three periods (26, 32, 10 and 27, 31, 3)', [g[E.overtimeFinal.id].home.score, g[E.overtimeFinal.id].away.score, g[E.overtimeFinal.id].linescores], [68, 61, { home: [26, 32, 10], away: [27, 31, 3] }]);
  // teamId (2026-12-02): ESPN's team id as sent, on the side ESPN put it. The literal ids are the captured events' own (UCLA 26 and Oregon 2483, Florida 57 and Duke 150, Arizona 12 and LSU New Orleans 2443,
  // Georgia 61 and Boston College 103), so the assertion is not a comparison of the output with itself; V10b compares against the raw events, so a home/away swap fails there.
  const idsOf = (id) => [g[id].home.teamId, g[id].away.teamId];
  const rawIds = (e) => ['home', 'away'].map(side => e.competitions[0].competitors.find(c => c.homeAway === side).team.id);
  eq('V10 teamId is ESPN\'s team id, a string, per side: halftime 26 and 2483, in progress 57 and 150, ranked final 12 and 2443, overtime final 61 and 103',
     [E.halftime, E.inProgress, E.rankedFinal, E.overtimeFinal].map(e => idsOf(e.id)), [['26', '2483'], ['57', '150'], ['12', '2443'], ['61', '103']]);
  eq('V10b ... and each is what the raw event says for that side (read off the captured events, not off the adapter), all five games including the canceled one',
     [E.halftime, E.inProgress, E.canceled, E.rankedFinal, E.overtimeFinal].map(e => idsOf(e.id)), [E.halftime, E.inProgress, E.canceled, E.rankedFinal, E.overtimeFinal].map(rawIds));
  // color and alternateColor (2026-12-06, CONTRACTS.md "FieldGame home/away color and alternateColor"): ESPN's own brand hexes as sent on `team.color` / `team.alternateColor`, forwarded per side for cbb only as a
  // lower-cased 6-hex string without '#', or null. The literal values below are the captured events' own (read off outbox/fixture-cbb-espn-live-2026-12-01.json: 10 of the 10 competitors in the five events carried
  // both), so the assertion is not a comparison of the output with itself; V11b compares against the raw events, so a home/away swap fails there.
  const colsOf = (id) => [g[id].home.color, g[id].home.alternateColor, g[id].away.color, g[id].away.alternateColor];
  const rawCols = (e) => ['home', 'away'].flatMap(side => { const t = e.competitions[0].competitors.find(c => c.homeAway === side).team; return [t.color, t.alternateColor]; });
  eq('V11 color and alternateColor are ESPN\'s brand hexes as sent, per side: halftime UCLA 2774ae/f2a900 v Oregon 00934b/fff41b, in progress Florida 0021a5/fa4616 v Duke 00539b/ffffff, ranked final Arizona cc0033/003366 v LSU New Orleans 461d7c/fdd023, overtime final Georgia ba0c2f/2c2a29 v Boston College 8c2232/dbcca6',
     [E.halftime, E.inProgress, E.rankedFinal, E.overtimeFinal].map(e => colsOf(e.id)),
     [['2774ae', 'f2a900', '00934b', 'fff41b'], ['0021a5', 'fa4616', '00539b', 'ffffff'], ['cc0033', '003366', '461d7c', 'fdd023'], ['ba0c2f', '2c2a29', '8c2232', 'dbcca6']]);
  eq('V11b ... and each is what the raw event says for that side (read off the captured events, not off the adapter), all five games including the canceled one (Creighton 005ca9/6cadde v Oral Roberts 002462/dac792)',
     [E.halftime, E.inProgress, E.canceled, E.rankedFinal, E.overtimeFinal].map(e => colsOf(e.id)), [E.halftime, E.inProgress, E.canceled, E.rankedFinal, E.overtimeFinal].map(rawCols));
  // SYNTHETIC (every real competitor carried both, as 6 lower-case hex digits): what the adapter does with a value that is not a 6-digit hex. Upper case is a hex and is lower-cased; a leading '#', five or eight
  // digits, a non-hex letter, an empty string, a number and an absent key are each null, never passed on, and the key is present on both sides either way (a client reading `side.color` gets null).
  const weird = (id, homeTeam, awayTeam) => ({ ...E.inProgress, id, competitions: [{ ...E.inProgress.competitions[0], competitors: E.inProgress.competitions[0].competitors.map(t => t.homeAway === 'home' ? { ...t, team: { ...t.team, ...homeTeam } } : { ...t, team: { ...t.team, ...awayTeam } }) }] });
  const dropKey = (team, k) => { const { [k]: _gone, ...rest } = team; return rest; };
  const cw = await board('cbb', [weird('syn-col1', { color: '0021A5', alternateColor: '#fa4616' }, { color: 'fa4616ff', alternateColor: 'fa461' }), weird('syn-col2', { color: 'gggggg', alternateColor: 123456 }, { color: '', alternateColor: null }), { ...weird('syn-col3', {}, {}), competitions: [{ ...E.inProgress.competitions[0], competitors: E.inProgress.competitions[0].competitors.map(t => ({ ...t, team: dropKey(dropKey(t.team, 'color'), 'alternateColor') })) }] }]);
  eq('V11c SYNTHETIC (every real competitor carried both): upper case is lower-cased; a leading #, eight digits, five digits, a non-hex word, a number, an empty string, a null and an absent key are each null',
     [cw.status, cw.games.map(x => [x.home.color, x.home.alternateColor, x.away.color, x.away.alternateColor])],
     [200, [['0021a5', null, null, null], [null, null, null, null], [null, null, null, null]]]);
  eq('V11d ... and the key is present on both sides in every case (null, not an omitted key that passes for it)', cw.games.map(x => ['color', 'alternateColor'].map(k => [k in x.home, k in x.away])), [[[true, true], [true, true]], [[true, true], [true, true]], [[true, true], [true, true]]]);
}
// The other fields, against what ESPN sent (read off the raw events, not off the adapter).
{
  const r = await board('cbb', [E.inProgress, E.rankedFinal]);
  const by = Object.fromEntries(r.games.map(x => [x.espnEventId, x]));
  const raw = (e) => { const c = e.competitions[0], h = c.competitors.find(t => t.homeAway === 'home'), a = c.competitors.find(t => t.homeAway === 'away'); return { id: `espn:${e.id}`, start: e.date, home: [h.team.displayName, h.team.abbreviation], away: [a.team.displayName, a.team.abbreviation], venue: c.venue.fullName, round: e.week?.number ?? null }; };
  for (const [what, e] of [['in progress', E.inProgress], ['ranked final', E.rankedFinal]]) {
    const g = by[e.id], w = raw(e);
    eq(`V8 ${what}: id, start, both teams' name and abbreviation, venue and round are ESPN's, each on the side ESPN put it`,
       [g.id, g.start, [g.home.name, g.home.abbr], [g.away.name, g.away.abbr], g.venue, g.round], [w.id, w.start, w.home, w.away, w.venue, w.round]);
    eq(`V8b ${what}: the two sides are different teams (so a home read for the away side cannot pass), and the streams list is an array`, [g.home.name !== g.away.name, Array.isArray(g.streams)], [true, true]);
  }
  eq('V8c a live game\'s situation carries ESPN\'s period as `quarter` (a half here, the key keeps the basketball name), its clock, and no possession', [by[E.inProgress.id].situation.quarter, by[E.inProgress.id].situation.clock, by[E.inProgress.id].situation.possession], [2, '14:25', null]);
  // A side ESPN sent no rank for (the key absent, and an empty object): null, not 0, not 99, not a throw.
  const noRank = { ...E.inProgress, id: 'syn-norank', competitions: [{ ...E.inProgress.competitions[0], competitors: E.inProgress.competitions[0].competitors.map(t => t.homeAway === 'home' ? (({ curatedRank, ...rest }) => rest)(t) : { ...t, curatedRank: {} }) }] };
  const nr = await board('cbb', [noRank]);
  eq('V9 SYNTHETIC (every real competitor carried a rank): a side with no curatedRank key, and one with an empty curatedRank, are both null AND the key is present on both sides (so a client reading `side.curatedRank` gets null, and an omitted key does not pass for it)', [nr.status, nr.games.map(x => [x.home.curatedRank, x.away.curatedRank, 'curatedRank' in x.home, 'curatedRank' in x.away])], [200, [[null, null, true, true]]]);
  // A side ESPN sent no team id for: null with the key present, not undefined, not '' and not a throw (the join below treats null as "no vendor team", never as a key).
  const noId = { ...E.inProgress, id: 'syn-noid', competitions: [{ ...E.inProgress.competitions[0], competitors: E.inProgress.competitions[0].competitors.map(t => t.homeAway === 'home' ? { ...t, team: (({ id, ...rest }) => rest)(t.team) } : t) }] };
  const ni = await board('cbb', [noId]);
  eq('V10c SYNTHETIC (every real competitor carried a team id): a home side whose team has no id is null, the key present on both sides, and the other side keeps its id (150 is Duke)', [ni.status, ni.games.map(x => [x.home.teamId, x.away.teamId, 'teamId' in x.home, 'teamId' in x.away])], [200, [[null, '150', true, true]]]);
}
// SYNTHETIC (no such event was on the board): a live game in each overtime, and one not yet started.
{
  const live = (p) => withStatus(E.inProgress, `syn-ot${p}`, 'STATUS_IN_PROGRESS', 'in', p);
  const r = await board('cbb', [live(2), live(3), live(4), live(5), withStatus(E.inProgress, 'syn-pre', 'STATUS_SCHEDULED', 'pre', 0)]);
  eq('V6 SYNTHETIC: period 2 is H2, 3 is OT, 4 is OT2, 5 is OT3 (the first overtime unnumbered, as the quarter sports read theirs), and a game not started is NS and pre',
     r.games.map(x => [x.periodNum, x.periodLabel, x.state]), [[2, 'H2', 'live'], [3, 'OT', 'live'], [4, 'OT2', 'live'], [5, 'OT3', 'live'], [0, 'NS', 'pre']]);
}
// The other sports on the same adapter and the same handler are unchanged.
{
  const q = (p) => withStatus(E.inProgress, `q${p}`, 'STATUS_IN_PROGRESS', 'in', p);
  const w = await board('wnba', [q(1), q(3), q(4), q(5), q(6)]);
  eq('V7 WNBA is untouched: quarters Q1 Q3 Q4, then OT and OT2, league WNBA, and NO curatedRank key on either side', [w.games.map(x => x.periodLabel), w.games.map(x => x.league), w.games.some(x => 'curatedRank' in x.home || 'curatedRank' in x.away)], [['Q1', 'Q3', 'Q4', 'OT', 'OT2'], ['WNBA', 'WNBA', 'WNBA', 'WNBA', 'WNBA'], false]);
  eq('V7e ... and it still makes the BSD live read it has always made when the token is set (the gate is cbb only): ESPN, then BSD', w.urls, ['https://site.api.espn.com/apis/site/v2/sports/basketball/wnba/scoreboard?dates=20261201', 'https://sports.bzzoiro.com/api/v2/events/live/']);
  eq('V7b ... and its ESPN URL has no extra query: dates only', w.espn, ['https://site.api.espn.com/apis/site/v2/sports/basketball/wnba/scoreboard?dates=20261201']);
  const n = await board('nba', [q(3), q(5)]);
  eq('V7c NBA is untouched: Q3, OT, league NBA, no curatedRank key, dates only', [n.games.map(x => x.periodLabel), n.games.map(x => x.league), n.games.some(x => 'curatedRank' in x.home), n.espn], [['Q3', 'OT'], ['NBA', 'NBA'], false, ['https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261201']]);
  const af = await board('afl', [q(1), q(3), q(4), q(5)]);
  eq('V7f AFL, the third sport on the adapter, is untouched: Q1 Q3 Q4 then OT (not H labels), league AFL, NO curatedRank key, dates only', [af.games.map(x => x.periodLabel), af.games.map(x => x.league), af.games.some(x => 'curatedRank' in x.home || 'curatedRank' in x.away), af.espn],
     [['Q1', 'Q3', 'Q4', 'OT'], ['AFL', 'AFL', 'AFL', 'AFL'], false, ['https://site.api.espn.com/apis/site/v2/sports/australian-football/afl/scoreboard?dates=20261201']]);
  const f = await board('nfl', []);
  eq('V7d the football board\'s URL is unchanged: dates only, no groups or limit', f.espn, ['https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261201']);
  eq('V7h ... and none of the four other boards (WNBA, NBA, AFL, NFL) has a cbbd block in its envelope or on any side: the vendor values are cbb only', [w, n, af, f].map(b => [b.games.length, 'cbbd' in (b.body || {}), b.games.some(x => 'cbbd' in x.home || 'cbbd' in x.away)]), [[5, false, false], [2, false, false], [4, false, false], [0, false, false]]);
  eq('V7g the three other sports on the basketball adapter carry NO teamId key on either side (it is cbb only, like curatedRank): WNBA, NBA and AFL boards of five, two and four live games',
     [w, n, af].map(b => [b.games.length, b.games.some(x => 'teamId' in x.home || 'teamId' in x.away)]), [[5, false], [2, false], [4, false]]);
  eq('V7i the three other sports on the basketball adapter carry NO color or alternateColor key on either side (cbb only, like teamId and curatedRank): WNBA, NBA and AFL boards of five, two and four live games, whose captured team has both',
     [w, n, af].map(b => [b.games.length, b.games.some(x => 'color' in x.home || 'color' in x.away || 'alternateColor' in x.home || 'alternateColor' in x.away)]), [[5, false], [2, false], [4, false]]);
}

// ═════════════════════════ /v2/games?sport=cbb: the vendor's values on each side (2026-12-02) ═══════════════════════════════════════════
// The five captured events are REAL; the vendor rows are SYNTHETIC stand-ins with the real KEYS and KINDS (outbox/cbb-board-probe-latest.txt, 365 rows each, season 2027: teams.id integer, teams.sourceId string,
// teams.conference string, ratings.teamId integer, ratings.netRating a fractional or a whole number, ratings.rankings.net an integer; no key held by two rows; the two rows of a team name the same conference)
// and invented values. The ESPN ids are the captured events' own: UCLA 26, Oregon 2483, Florida 57, Duke 150, Arizona 12, LSU New Orleans 2443, Georgia 61, Boston College 103, Creighton 156, Oral Roberts 198.
const TEAMS_URL = 'https://api.collegebasketballdata.com/teams?season=2027';
const RATINGS_URL = 'https://api.collegebasketballdata.com/ratings/adjusted?season=2027';
const VT = (id, sourceId, conference) => ({ id, sourceId, school: `School${id}`, mascot: 'Mascots', abbreviation: `A${id}`, displayName: `School${id} Mascots`, shortDisplayName: `School${id}`, primaryColor: '#123456', secondaryColor: '#abcdef',
  currentVenueId: 1, currentVenue: 'Arena', currentCity: 'City', currentState: 'ST', conferenceId: 9, conference, logos: ['https://logo.example/x.png'] });
const VR = (teamId, conference, net, rank, off = 118.2, def = 96.4) => ({ season: 2027, teamId, team: `School${teamId}`, conference, offensiveRating: off, defensiveRating: def, netRating: net, rankings: { offense: 9, defense: 15, net: rank } });
const TEAMS = [VT(11, '26', 'Big Ten'), VT(12, '2483', 'Big Ten'), VT(13, '57', 'SEC'), VT(14, '150', 'ACC'), VT(15, '12', 'Big 12'), VT(16, '61', 'SEC'), VT(17, '103', 'ACC'), VT(18, '156', 'Big East'), VT(19, '156', 'Big East'), VT(20, '198', 'Summit')];
const RATINGS = [VR(11, 'Big Ten', 24.8, 7, 121.5, 96.7), VR(12, 'Big Ten', 19, 21, 115, 96), VR(13, 'SEC', 22.35, 12, 119.35, 97), VR(14, 'ACC', 26.1, 4, 127.4, 101.3), VR(15, 'Big 12', 20.4, 16, 118.9, 98.5), VR(16, 'SEC', 11.2, 58, 108.1, 96.9), VR(20, 'Summit', '7.5', '52', '110.5', '100.2')];
const setVendor = (teams, ratings, more = {}) => { upstream = { status: 200, body: [], reject: false, text: null, per: { [TEAMS_URL]: { body: teams }, [RATINGS_URL]: { body: ratings }, ...more } }; };
const boardWith = async (env, events, date = '2026-12-01') => {
  espnEvents = events;
  const r = await call(`/v2/games?sport=cbb&date=${date}`, { env });
  return { ...r, games: r.body?.games ?? [], vendor: r.upstreamCalls.map(s => s.url).sort() };
};
const sidesOf = (r) => r.games.flatMap(x => [x.home, x.away]);
const byId = (r) => sidesOf(r).map(x => [x.teamId, x.cbbd]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
const FIVE = [E.halftime, E.inProgress, E.canceled, E.rankedFinal, E.overtimeFinal];
// What `adjusted` must be for a ratings row: EVERY key the vendor sent but season, teamId and team (the identity the join used). Written out key by key, NOT by the code under test (src/cbbd.js plainRow), so
// the oracle is independent of it: the measured row has exactly these keys (outbox/ratings-fields-probe-20261212T201037Z.json: conference, defensiveRating, netRating, offensiveRating, rankings.{defense, net, offense}).
const ADJ = (r) => ({ conference: r.conference, offensiveRating: r.offensiveRating, defensiveRating: r.defensiveRating, netRating: r.netRating, rankings: { offense: r.rankings.offense, defense: r.rankings.defense, net: r.rankings.net } });
const WANT = [
  ['103', { conference: 'ACC', netRating: null, netRank: null, offensiveRating: null, defensiveRating: null, adjusted: null }],
  ['12', { conference: 'Big 12', netRating: 20.4, netRank: 16, offensiveRating: 118.9, defensiveRating: 98.5, adjusted: ADJ(RATINGS[4]) }],
  ['150', { conference: 'ACC', netRating: 26.1, netRank: 4, offensiveRating: 127.4, defensiveRating: 101.3, adjusted: ADJ(RATINGS[3]) }],
  ['156', null],
  ['198', { conference: 'Summit', netRating: null, netRank: null, offensiveRating: null, defensiveRating: null, adjusted: ADJ(RATINGS[6]) }],
  ['2443', null],
  ['2483', { conference: 'Big Ten', netRating: 19, netRank: 21, offensiveRating: 115, defensiveRating: 96, adjusted: ADJ(RATINGS[1]) }],
  ['26', { conference: 'Big Ten', netRating: 24.8, netRank: 7, offensiveRating: 121.5, defensiveRating: 96.7, adjusted: ADJ(RATINGS[0]) }],
  ['57', { conference: 'SEC', netRating: 22.35, netRank: 12, offensiveRating: 119.35, defensiveRating: 97, adjusted: ADJ(RATINGS[2]) }],
  ['61', { conference: 'SEC', netRating: 11.2, netRank: 58, offensiveRating: 108.1, defensiveRating: 96.9, adjusted: ADJ(RATINGS[5]) }],
];
const CREDIT = 'Data provided by CollegeBasketballData.com.';
{
  setVendor(TEAMS, RATINGS);
  const kv = makeKv(), lim = makeLimiter(), env = withKey(kv, { BSD_API_TOKEN: 'bsd-test-token' }); env.CBBD_RATE = lim;
  kvLog.length = 0;
  const cold = await boardWith(env, FIVE);
  eq('X1 a cbb board on a cold cache is 200 with all five games, and its envelope carries the vendor block: ok, season 2027, when the ratings were read (the pinned clock), the vendor host, the credit line, 10 sides and 8 of them joined',
     [cold.status, cold.games.length, cold.body.cbbd], [200, 5, { ok: true, season: 2027, at: '2026-12-02T04:00:00.000Z', source: 'api.collegebasketballdata.com', credit: CREDIT, sides: 10, joined: 8 }]);
  eq('X1b the credit line is exactly the vendor\'s wording, and the module exports the same text', [cbbd.CBBD_CREDIT, cold.body.cbbd.credit], [CREDIT, CREDIT]);
  eq('X2 every side carries what the vendor holds for ITS team, joined by ESPN id = sourceId: a string sourceId, an integer netRating kept as the integer it was sent, a team with no ratings row (Boston College) with a conference, four nulls and no `adjusted`, a "7.5" string rating and a "52" string rank (Oral Roberts): null in the flat keys (never coerced) and forwarded AS SENT, strings and all, inside `adjusted`; a team two rows claim (Creighton) and a team the vendor lacks (LSU New Orleans) null',
     byId(cold), WANT);
  eq('X2b ... and the value follows the SIDE it belongs to: in every game each side\'s cbbd is the entry for that side\'s own teamId', cold.games.every(x => [x.home, x.away].every(sd => JSON.stringify(sd.cbbd) === JSON.stringify(WANT.find(w => w[0] === sd.teamId)[1]))), true);
  eq('X2c ... and the key is PRESENT on every side of every game, null or an object: an absent key is not a null (a client reading side.cbbd must be able to tell "no vendor team" from "never attached" by the envelope, not by a missing key)', sidesOf(cold).every(sd => 'cbbd' in sd), true);
  eq('X3 only six keys are ever copied: every joined side has exactly adjusted, conference, defensiveRating, netRank, netRating and offensiveRating (`adjusted` ADDED 2026-12-12 on the owner\'s order "every field in /ratings/adjusted"; the two ratings 2026-12-03; until then this test pinned "never the offense and defense RANKS"), and nothing else the vendor sent (colours, logos, venue, mascot, the team table\'s other columns, a tempo, the identity the join used: the rating row\'s team name) is anywhere in the response',
     [sidesOf(cold).filter(sd => sd.cbbd).map(sd => Object.keys(sd.cbbd).sort().join()), ['primaryColor', 'logo.example', 'Mascots', 'currentVenue', 'School1', 'tempo', 'displayName', 'sourceId'].filter(w => cold.text.includes(w))],
     [Array(8).fill('adjusted,conference,defensiveRating,netRank,netRating,offensiveRating'), []]);
  eq('X3a ... and `adjusted` is the vendor\'s row as it stands, every key it has less season, teamId and team: conference, defensiveRating, netRating, offensiveRating and rankings with defense, net and offense (the offense and defense RANKS ride now), on every team that has a row',
     [[...new Set(sidesOf(cold).filter(sd => sd.cbbd && sd.cbbd.adjusted).map(sd => Object.keys(sd.cbbd.adjusted).sort().join()))], [...new Set(sidesOf(cold).filter(sd => sd.cbbd && sd.cbbd.adjusted).map(sd => Object.keys(sd.cbbd.adjusted.rankings).sort().join()))], sidesOf(cold).filter(sd => sd.cbbd && sd.cbbd.adjusted).length],
     [['conference,defensiveRating,netRating,offensiveRating,rankings'], ['defense,net,offense'], 7]);
  eq('X3b the two ratings follow THEIR OWN team and are sent as the numbers they are: UCLA 121.5 and 96.7, Duke 127.4 and 101.3, Georgia 108.1 and 96.9 (all distinct), and a string rating (Oral Roberts, "110.5" and "100.2") is null, not coerced, like the net rating beside it',
     [['26', '150', '61', '198'].map(id => byId(cold).find(x => x[0] === id)[1]).map(c => [c.offensiveRating, c.defensiveRating])], [[[121.5, 96.7], [127.4, 101.3], [108.1, 96.9], [null, null]]]);
  eq('X4 the cold build read the vendor exactly twice, /teams and /ratings/adjusted for season 2027 and nothing else, each with the Bearer key, and asked the rate limiter for exactly those two URLs',
     [cold.vendor, authOf(cold).sort(), lim.calls.slice().sort()], [[RATINGS_URL, TEAMS_URL], [`Bearer ${KEY}`, `Bearer ${KEY}`], [RATINGS_URL, TEAMS_URL]]);
  const stored = kvLog.filter(l => l.k === 'cbbd-board:v3:2027');
  eq('X5 the join was kept in KV once, for an hour, with when the ratings were read: under cbbd-board:v3:2027 (v3 since 2026-12-12: the entries gained `adjusted`), TTL 3600, metadata at', [stored.length, stored.map(l => l.o)], [1, [{ expirationTtl: 3600, metadata: { at: '2026-12-02T04:00:00.000Z' } }]]);
  eq('X5b ... and it holds ONLY the eight teams the vendor has exactly once, by ESPN id (Creighton\'s two rows are left out), each with just the six keys',
     [Object.keys(JSON.parse(stored[0].v)).sort(), Object.values(JSON.parse(stored[0].v)).every(e => Object.keys(e).sort().join() === 'adjusted,conference,defensiveRating,netRank,netRating,offensiveRating')], [['103', '12', '150', '198', '2483', '26', '57', '61'], true]);
  const n0 = lim.calls.length;
  const warm = await boardWith(env, FIVE);
  eq('X6 the next request is served from the kept map: the same envelope and the same values, no vendor read, and the rate limiter is not asked', [warm.body.cbbd, byId(warm), warm.vendor, lim.calls.length - n0], [cold.body.cbbd, WANT, [], 0]);
  kv.m.delete('cbbd-board:v3:2027'); kv.meta.delete('cbbd-board:v3:2027');
  const rebuilt = await boardWith(env, FIVE);
  eq('X6b when the map has expired it is rebuilt from the cached /teams and /ratings/adjusted reads, which still cost the vendor nothing', [rebuilt.body.cbbd.ok, byId(rebuilt), rebuilt.vendor], [true, WANT, []]);
  kv.m.set('cbbd-board:v3:2027', 'this is not json'); 
  const mended = await boardWith(env, FIVE);
  eq('X6c a kept map that does not parse is no memory at all: the board is rebuilt, still ok, and the key now holds a map that parses', [mended.body.cbbd.ok, byId(mended), (() => { try { return typeof JSON.parse(kv.m.get('cbbd-board:v3:2027')); } catch (_) { return 'unparsed'; } })()], [true, WANT, 'object']);
  kv.m.set('cbbd-board:v3:2027', '[]');
  const arr = await boardWith(env, FIVE);
  eq('X6d ... and so is one that parses to an array (a map is an object): rebuilt, not read as a map of nothing', [arr.body.cbbd.ok, arr.body.cbbd.joined], [true, 8]);
  noKey('X7 the CBBD key is in no board response, header or KV value', cold.text, cold.headers, warm.text, rebuilt.text, kvLog);
  eq('X7b ... nor is the admin bearer', JSON.stringify([cold.text, cold.headers, warm.text, rebuilt.text, kvLog]).includes(ADMIN), false);
}
// A board that could not be given its values is still the board: 200, every game, the envelope says why, and NO side carries a cbbd key.
{
  const attached = (r) => [r.status, r.games.length, r.body?.cbbd, sidesOf(r).some(sd => 'cbbd' in sd)];
  const miss = (why, extra = {}) => [200, 5, { ok: false, why, season: 2027, ...extra }, false];
  setVendor(TEAMS, RATINGS);
  const noKeyEnv = { KALI_CACHE: makeKv(), CBBD_RATE: makeLimiter(), FIELD_MCP_SECRET: ADMIN, BSD_API_TOKEN: 'bsd-test-token' };
  const a = await boardWith(noKeyEnv, FIVE);
  eq('X8 no CBBD_API_KEY: the board is served and the envelope says teams-key-missing, with no vendor read, no side with a cbbd key and nothing kept', [attached(a), a.vendor, [...noKeyEnv.KALI_CACHE.m.keys()].filter(k => k.startsWith('cbbd-board'))], [miss('teams-key-missing'), [], []]);
  const b = await boardWith({ CBBD_API_KEY: KEY, CBBD_RATE: makeLimiter(), FIELD_MCP_SECRET: ADMIN, BSD_API_TOKEN: 'bsd-test-token' }, FIVE);
  eq('X8b no KALI_CACHE binding: cache-missing, and the vendor is NOT asked (a board without a cache would otherwise spend the pool on every request)', [attached(b), b.vendor], [miss('cache-missing'), []]);
  const c = await boardWith(withKey(makeKv({ failGet: true }), { BSD_API_TOKEN: 'bsd-test-token' }), FIVE);
  eq('X8c a KV that cannot be read: cache-unreadable, the vendor is not asked, and nothing the failure said reaches the response', [attached(c), c.vendor, c.text.includes(SECRET_DETAIL)], [miss('cache-unreadable'), [], false]);
  const kvW = makeKv({ failPut: true });
  const d = await boardWith(withKey(kvW, { BSD_API_TOKEN: 'bsd-test-token' }), FIVE);
  eq('X8d a KV that cannot be WRITTEN still serves the values just built: ok, 8 of 10 joined (the join is not lost with the cache)', [d.status, d.body.cbbd.ok, d.body.cbbd.joined, byId(d)], [200, true, 8, WANT]);
  const kvBoom = { ...makeKv(), getWithMetadata: async () => ({ get value() { throw new Error(`boom ${SECRET_DETAIL}`); } }) };
  const boom = await boardWith(withKey(kvBoom, { BSD_API_TOKEN: 'bsd-test-token' }), FIVE);
  eq('X8e a failure no named case covers (a KV answer whose value throws when read) is still contained: the board is 200 with every game, the envelope says why: error, and what the failure said is not in the response', [attached(boom), boom.text.includes(SECRET_DETAIL)], [miss('error'), false]);
  setVendor(TEAMS, RATINGS, { [RATINGS_URL]: { status: 429, text: 'Monthly call quota exceeded.' } });
  const kv429 = makeKv();
  const e = await boardWith(withKey(kv429, { BSD_API_TOKEN: 'bsd-test-token' }), FIVE);
  eq('X9 the vendor refuses the ratings (429): ratings-429, nothing kept, no side with a cbbd key, and the vendor\'s words are nowhere in the response', [attached(e), [...kv429.m.keys()].filter(k => k.startsWith('cbbd-board')), e.text.includes('quota')], [miss('ratings-429'), [], false]);
  setVendor(TEAMS, RATINGS, { [TEAMS_URL]: { status: 401, text: 'nope' } });
  eq('X9b the vendor refuses the key on /teams (401): teams-401', attached(await boardWith(withKey(makeKv(), { BSD_API_TOKEN: 'bsd-test-token' }), FIVE)), miss('teams-401'));
  setVendor({ error: 'not a list' }, RATINGS);
  eq('X9c /teams answers an object, not an array: teams-not-an-array', attached(await boardWith(withKey(makeKv(), { BSD_API_TOKEN: 'bsd-test-token' }), FIVE)), miss('teams-not-an-array'));
  setVendor(TEAMS, [], {});
  { const r = await boardWith(withKey(makeKv(), { BSD_API_TOKEN: 'bsd-test-token' }), FIVE); eq('X9d /ratings/adjusted answers an empty list: the board is ok and 8 sides are still joined, each with its conference and four nulls (no rating is not a rating of zero)', [r.body.cbbd.ok, r.body.cbbd.joined, byId(r).filter(x => x[1]).every(x => x[1].netRating === null && x[1].netRank === null && x[1].offensiveRating === null && x[1].defensiveRating === null)], [true, 8, true]); }
  setVendor([], RATINGS);
  eq('X9e /teams answers an empty list (a season the vendor has no teams for): no-teams-for-season, and nothing kept', attached(await boardWith(withKey(makeKv(), { BSD_API_TOKEN: 'bsd-test-token' }), FIVE)), miss('no-teams-for-season'));
  setVendor(TEAMS, RATINGS);
  const kvBad = makeKv(); kvBad.m.set(TEAMS_URL, '<html>not json</html>'); kvBad.meta.set(TEAMS_URL, { at: '2026-12-02T03:00:00.000Z' });
  eq('X9f a cached /teams that is not JSON (a corrupted store): teams-not-json, named, not a platform error', attached(await boardWith(withKey(kvBad, { BSD_API_TOKEN: 'bsd-test-token' }), FIVE)), miss('teams-not-json'));
}
// What decides whether to read at all: the board's own day, the number of games, and the sport.
{
  setVendor(TEAMS, RATINGS);
  const env = () => withKey(makeKv(), { BSD_API_TOKEN: 'bsd-test-token' });
  const past = await boardWith(env(), FIVE, '2026-05-01');
  eq('X10 a board for another season (2026-05-01 is season 2026; the clock says 2027) gets no values and reads nothing from the vendor, so a client walking dates cannot spend the shared pool a season at a time', [past.status, past.body.cbbd, past.vendor, sidesOf(past).some(sd => 'cbbd' in sd)], [200, { ok: false, why: 'not-the-current-season', season: 2026 }, [], false]);
  const june = await boardWith(env(), FIVE, '2027-06-30');
  const july = await boardWith(env(), FIVE, '2027-07-01');
  eq('X10b the season turns over on July 1: 2027-06-30 is still season 2027 (values), 2027-07-01 is 2028 (none)', [june.body.cbbd.ok, july.body.cbbd.why, july.body.cbbd.season], [true, 'not-the-current-season', 2028]);
  const future = await boardWith(env(), FIVE, '2027-01-15');
  eq('X10c a day later in THIS season (2027-01-15) gets the values: season 2027, ok', [future.body.cbbd.ok, future.body.cbbd.season], [true, 2027]);
  eq('X10d the season of a day: 2026-12-02 and 2027-06-30 are 2027, 2027-07-01 is 2028, 2026-01-01 is 2026, and text that is not a day (garbage, a month 13 or 00, text before or after the day) is null',
     ['2026-12-02', '2027-06-30', '2027-07-01', '2026-01-01', 'garbage', '2026-13-01', '', null, 'x2026-12-02', '2026-12-02T12:00:00Z', '2026-00-10'].map(d => cbbd.cbbdSeasonOf(d)), [2027, 2027, 2028, 2026, null, null, null, null, null, null, null]);
  eq('X10e the day is checked before anything is read: a board whose date is not a day is not-a-day (no season, so no vendor read), and a real day with no cache binding says cache-missing with its season', [await cbbd.cbbdBoard([], 'garbage', {}), await cbbd.cbbdBoard([], '2026-12-02', {})], [{ ok: false, why: 'date-not-a-day' }, { ok: false, why: 'cache-missing', season: 2027 }]);
  const e0 = env();
  const none = await boardWith(e0, []);
  eq('X11 a board with no games reads nothing from the vendor and has no cbbd in its envelope', [none.status, none.games.length, 'cbbd' in none.body, none.vendor], [200, 0, false, []]);
}
// The ambiguity and kind rules of the join, on rows built to hit each one.
{
  const T = [VT(11, '26', 'Big Ten'), VT(13, '57', ''), VT(14, '150', 'ACC'), VT(16, 61, 'SEC'), VT(12, '2483', 'Big Ten')];
  const R = [VR(11, 'Big Ten', 24.8, 7), VR(11, 'Big Ten', 99, 1), VR(13, 'SEC', 22.35, 12), { ...VR(14, 'ACC', 26.1, 4), rankings: undefined }, VR(16, 'SEC', 11.2, 58), VR(12, 'Big Ten', null, 21)];
  setVendor(T, R);
  const r = await boardWith(withKey(makeKv(), { BSD_API_TOKEN: 'bsd-test-token' }), FIVE);
  const got = Object.fromEntries(byId(r));
  eq('X12 a team two ratings rows claim has NO rating (not the first, not the last): UCLA keeps its conference and has four nulls and no `adjusted`', got['26'], { conference: 'Big Ten', netRating: null, netRank: null, offensiveRating: null, defensiveRating: null, adjusted: null });
  eq('X12b an empty conference is null, not an empty string, and the numbers are still sent: Florida', got['57'], { conference: null, netRating: 22.35, netRank: 12, offensiveRating: 118.2, defensiveRating: 96.4, adjusted: ADJ(R[2]) });
  eq('X12c a ratings row with no rankings has a null rank and keeps its rating, and its `adjusted` has no rankings key either (as sent, nothing invented): Duke', got['150'], { conference: 'ACC', netRating: 26.1, netRank: null, offensiveRating: 118.2, defensiveRating: 96.4, adjusted: { conference: 'ACC', offensiveRating: 118.2, defensiveRating: 96.4, netRating: 26.1 } });
  eq('X12d a NUMERIC sourceId (61) joins the string id ESPN sends ("61"), and a null netRating is null, not 0: Georgia and Oregon', [got['61'], got['2483']], [{ conference: 'SEC', netRating: 11.2, netRank: 58, offensiveRating: 118.2, defensiveRating: 96.4, adjusted: ADJ(R[4]) }, { conference: 'Big Ten', netRating: null, netRank: 21, offensiveRating: 118.2, defensiveRating: 96.4, adjusted: ADJ(R[5]) }]);
}
// The pure functions, by themselves.
{
  const m = cbbd.cbbdBoardMap([VT(1, 'a', 'X'), VT(2, 'a', 'Y'), VT(3, 'b', 'Z'), null, 'junk', { id: 4 }, { id: 5, sourceId: '' }, { id: 6, sourceId: null }], [VR(3, 'Z', 1.5, 2), null, 7]);
  eq('X13 cbbdBoardMap: a sourceId two rows claim is left out and counted, rows that are not objects or hold no sourceId are skipped, and a prototype-looking key is an ordinary key', [Object.keys(m.map), m.teams, m.ambiguous, m.refused, m.map.b],
     [['b'], 1, 1, 0, { conference: 'Z', netRating: 1.5, netRank: 2, offensiveRating: 118.2, defensiveRating: 96.4, adjusted: ADJ(VR(3, 'Z', 1.5, 2)) }]);
  const nf = cbbd.cbbdBoardMap([VT(7, 'c', 'W')], [VR(7, 'W', Infinity, NaN, NaN, -Infinity)]).map.c;
  eq('X13c a rating or a rank that is not a finite number (Infinity, NaN: not reachable from JSON, so tested on the function) is null, not passed on, in the flat keys and inside `adjusted`', [nf.conference, nf.netRating === null, nf.netRank === null, nf.offensiveRating === null, nf.defensiveRating === null, nf.adjusted.netRating === null, nf.adjusted.offensiveRating === null, nf.adjusted.defensiveRating === null, nf.adjusted.rankings.net === null], ['W', true, true, true, true, true, true, true, true]);
  const bad = cbbd.cbbdBoardMap([VT(1, 'a', 'X'), VT(2, 'b', 'Y'), VT(3, 'c', 'Z')], [{ ...VR(1, 'X', 1, 1), rankings: { offense: [1, 2], defense: 3, net: 4 } }, VR(2, 'Y', 2, 2)]);
  eq('X13d a ratings row plainRow refuses (an array inside rankings) has NO `adjusted` and is counted in `refused`; its flat keys are still read, the other team\'s row stands, and a team with NO ratings row (Z, id 3) has a null `adjusted` and is NOT counted as refused', [bad.map.a.adjusted, bad.map.a.netRating, bad.map.a.netRank, bad.map.b.adjusted, bad.map.c.adjusted, bad.map.c.netRating, bad.refused, bad.teams], [null, 1, 4, ADJ(VR(2, 'Y', 2, 2)), null, null, 1, 3]);
  const p = cbbd.cbbdBoardMap([VT(1, '__proto__', 'X')], []);
  eq('X13b ... a vendor sourceId of "__proto__" is a key like any other and does not touch the prototype', [Object.keys(p.map), Object.getPrototypeOf(p.map), ({}).conference === undefined], [['__proto__'], null, true]);
  const g = [{ home: { teamId: 'b' }, away: { teamId: null } }, { home: { teamId: 'zzz' }, away: { teamId: 'b' } }, { home: null, away: {} }];
  const att = cbbd.cbbdAttach(g, m.map);
  eq('X14 cbbdAttach: counts sides and joins, a null teamId and an unknown one are null, a side that is not an object is skipped, and a joined side gets a COPY (changing it does not change the map)',
     [att, g[0].home.cbbd, g[0].away.cbbd, g[1].home.cbbd, g[1].away.cbbd, g[2].away.cbbd], [{ sides: 5, joined: 2 }, { conference: 'Z', netRating: 1.5, netRank: 2, offensiveRating: 118.2, defensiveRating: 96.4, adjusted: ADJ(VR(3, 'Z', 1.5, 2)) }, null, null, { conference: 'Z', netRating: 1.5, netRank: 2, offensiveRating: 118.2, defensiveRating: 96.4, adjusted: ADJ(VR(3, 'Z', 1.5, 2)) }, null]);
  const parsed = JSON.parse(JSON.stringify(m.map));
  const gp = [{ home: { teamId: 'constructor' }, away: { teamId: 'hasOwnProperty' } }, { home: { teamId: 'toString' }, away: { teamId: 'b' } }];
  eq('X14c a map read back from KV is a plain object, so a side whose teamId is a name every object has (constructor, hasOwnProperty, toString) is NOT a team: null, and the real team beside it is joined', [cbbd.cbbdAttach(gp, parsed), gp[0].home.cbbd, gp[0].away.cbbd, gp[1].home.cbbd, gp[1].away.cbbd.conference], [{ sides: 4, joined: 1 }, null, null, null, 'Z']);
  g[0].home.cbbd.conference = 'changed'; g[0].home.cbbd.adjusted.rankings.net = 99; g[0].home.cbbd.adjusted.conference = 'also changed';
  eq('X14b ... the map is unchanged after a side\'s copy is changed, the nested `adjusted` and the number two levels down included, and the same team on the other side of another game does not share the row', [m.map.b.conference, m.map.b.adjusted.conference, m.map.b.adjusted.rankings.net, g[1].away.cbbd.adjusted.rankings.net, g[1].away.cbbd.adjusted.conference], ['Z', 'Z', 2, 2, 'Z']);
  eq('X14d a map entry with no `adjusted` (a map of an older shape) gives null, not a crash and not a missing key', (() => { const x = [{ home: { teamId: 'q' }, away: {} }]; cbbd.cbbdAttach(x, { q: { conference: 'C', netRating: 1, netRank: 2, offensiveRating: 3, defensiveRating: 4 } }); return x[0].home.cbbd; })(), { conference: 'C', netRating: 1, netRank: 2, offensiveRating: 3, defensiveRating: 4, adjusted: null });
}

// A board never waits on the vendor beyond CBBD_BOARD_WAIT_MS (2026-12-02, adversarial review: a vendor that never answered held the ESPN board 20,004 ms, while CONTRACTS said the board is never held up by it). Past the bound the board is
// answered WITHOUT values (why 'building'), the build goes on in the background through ctx.waitUntil, and the next request finds the map. The vendor's delay is real milliseconds in the stub, so the bound is set small by
// the env knob (50 ms) and the vendor is made slow (500 ms): the numbers only have to be an order apart.
{
  const knob = (extra = {}) => withKey(makeKv(), { BSD_API_TOKEN: 'bsd-test-token', CBBD_BOARD_WAIT_MS: '50', ...extra });
  const slow = (ms) => { setVendor(TEAMS, RATINGS); upstream.delayMs = ms; };
  slow(500);
  const kv = makeKv(), env = knob({ KALI_CACHE: kv });
  const first = await boardWith(env, FIVE);
  eq('X15 a vendor slower than the bound: the board is still 200 with all five games, and the envelope says why it has no values: building', [first.status, first.games.length, first.body.cbbd], [200, 5, { ok: false, why: 'building', season: 2027 }]);
  eq('X15b ... it answered within the bound, not after the vendor (the response took less than 300 ms; the vendor needed 500)', first.ms < 300, true);
  eq('X15c ... and no side carries a cbbd key (nothing was attached, so nothing is a null)', sidesOf(first).some(sd => 'cbbd' in sd), false);
  eq('X15d ... the build was NOT abandoned: it finished in the background and kept the map (the key holds a map of eight teams)', (() => { try { return Object.keys(JSON.parse(kv.m.get('cbbd-board:v3:2027'))).length; } catch (_) { return 'no map'; } })(), 8);
  const second = await boardWith(env, FIVE);
  eq('X15e the next request is served from the kept map: ok, 8 of 10 joined, the same values, no vendor read, and no waiting', [second.body.cbbd.ok, second.body.cbbd.joined, byId(second), second.vendor, second.ms < 300], [true, 8, WANT, [], true]);
  // The vendor fails AFTER the bound: the board has already answered, and the failure is still remembered for a minute, so the next request does not ask the vendor again.
  setVendor(TEAMS, RATINGS); upstream.delayMs = 400; upstream.reject = true;
  const kvF = makeKv(), envF = knob({ KALI_CACHE: kvF });
  const f1 = await boardWith(envF, FIVE);
  eq('X15f a vendor that fails after the bound: the board answered building (within the bound), and the background build remembered the failure', [f1.body.cbbd.why, f1.ms < 300, [...kvF.m.keys()].filter(k => k.startsWith('cbbd-miss:')).length], ['building', true, 2]);
  upstream.delayMs = 0;
  const f2 = await boardWith(envF, FIVE);
  eq('X15g ... so the next request does not ask the vendor and names the failure: teams-network, no vendor read, no waiting', [f2.body.cbbd, f2.vendor, f2.ms < 300], [{ ok: false, why: 'teams-network', season: 2027 }, [], true]);
  // Without a ctx (nothing to keep the build alive) the answer is the same and nothing is left unhandled.
  slow(300);
  const noCtx = await cbbd.cbbdBoard([{ home: { teamId: '26' }, away: { teamId: '12' } }], '2026-12-01', knob());
  eq('X15h no ctx: the same answer, building, and no side was given a cbbd key', noCtx, { ok: false, why: 'building', season: 2027 });
  await new Promise(r => setTimeout(r, 450));   // the vendor stub reads its answer when it wakes: let the unawaited build finish before the next case changes it
  // The knob: only whole milliseconds from 1 to 20000 change the wait; anything else leaves the default.
  const w = (v) => cbbd.cbbdBoardWaitMs({ CBBD_BOARD_WAIT_MS: v });
  eq('X15i the default is 3000 ms, exported, with no knob, with no env at all, and with a knob that is empty, text, zero, negative, fractional, above the vendor timeout, or not a number', [cbbd.CBBD_BOARD_WAIT_MS, cbbd.cbbdBoardWaitMs({}), cbbd.cbbdBoardWaitMs(undefined), w(''), w('abc'), w('0'), w('-5'), w('1.5'), w('20001'), w('99999'), w(NaN)],
     [3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000]);
  eq('X15j ... and a whole number of milliseconds from 1 to 20000 is the wait, as a string (a wrangler var) or a number', [w('1'), w('50'), w('20000'), w(750), w(' 120 ')], [1, 50, 20000, 750, 120]);
}

// ═════════════════════════ the cbb archive (2026-12-02): seedCbbArchive over a table of its own, and /context/date?include=cbb ═════════════════════════
// WHY THIS EXISTS: the first version of this seeder wrote cbb rows into regular_season_games through /archive/game. An adversarial review measured what that did to every reader that takes a day of
// rows with no sport filter (a college blowout became the Phase 3 headline, Night Stars went from 1 game to 31, the morning recap was 16 of 16 college), and found a canceled game left in the archive,
// a rescheduled one held twice, and a tip time frozen at ESPN placeholder. Rows are now in cbb_games (src/cbb-archive.js), served only on /context/date?include=cbb, one row per ESPN event.
// The five captured events are REAL. The D1 here RECORDS the statements the seeder sends and answers the held-rows read from a list given by the test; the SQL itself is run on a real SQLite by
// scripts/check-cbb-archive-sql.mjs (Node 22, its own workflow): this check is the one the deploy gate runs on whatever Node the runner has, so it takes no engine.
const SEED_URL = (d) => `https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=${d.replace(/-/g, '')}&groups=50&limit=400`;
const norm = (sql) => String(sql).replace(/\s+/g, ' ').trim();
const UP = norm(arch.CBB_UPSERT_SQL), DEL = norm(arch.CBB_DELETE_SQL);
const HELD_SQL = (n) => `SELECT espn_event_id, id, date, home, away, home_team_id, away_team_id, home_score, venue, streams, phase, start_time, note FROM cbb_games WHERE espn_event_id IN (${Array(n).fill('?').join(', ')})`;
// held: rows the archive already has (any day), answered to the held-rows read by the event ids bound to it. cbb / main: the context route's reads by date.
const mkD1 = ({ held = [], cbb = {}, main = {}, failRead = false, malformed = false, failWrite = false, failDdl = false, failCbbRead = false, onWrite = null, onRead = null } = {}) => {
  const reads = [], batches = [];
  const answer = (q, binds) => {
    if (q.includes('FROM cbb_games WHERE espn_event_id IN')) { if (failRead) throw new Error('D1_ERROR: the held read failed'); if (malformed) return {}; return { results: held.filter(r => binds.includes(String(r.espn_event_id))) }; }
    if (q.includes('FROM cbb_games WHERE date = ?')) { if (failCbbRead) throw new Error('D1_ERROR: the cbb read failed'); return { results: cbb[binds[0]] ?? [] }; }
    if (q.includes('FROM regular_season_games WHERE date = ?')) return { results: main[binds[0]] ?? [] };
    return { results: [] };   // postseason_games, briefs, postseason_series
  };
  const stmt = (sql, binds = []) => ({ sql, binds, bind: (...a) => stmt(sql, a),
    all: async () => { const q = norm(sql); reads.push({ sql: q, binds }); if (onRead) onRead(); return answer(q, binds); },
    run: async () => ({ success: true }) });
  return { reads, batches, prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      const ddl = stmts.every(x => /^\s*CREATE /i.test(x.sql));
      if (ddl && failDdl) throw new Error('D1_ERROR: the ddl failed');
      if (!ddl && failWrite) throw new Error('D1_ERROR: the write failed');
      batches.push(stmts.map(x => ({ sql: norm(x.sql), binds: x.binds })));
      if (!ddl && onWrite) onWrite(batches.length);
      return stmts.map(() => ({ success: true }));
    } };
};
// dates: the days asked; boards: day -> events, or { status } for a refusal, or { raw } for a body; db: the recording D1; onEspn(day): called when ESPN is read for a day.
async function seed(dates, { boards = {}, db = mkD1(), env = null, onEspn = null } = {}) {
  const espnUrls = [];
  stubHook = async (url) => {
    const m = /^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/basketball\/mens-college-basketball\/scoreboard\?dates=(\d{4})(\d{2})(\d{2})&groups=50&limit=400$/.exec(url);
    if (!m) return undefined;
    espnUrls.push(url);
    const day = `${m[1]}-${m[2]}-${m[3]}`;
    if (onEspn) onEspn(day);
    const b = Object.hasOwn(boards, day) ? boards[day] : FIVE;
    if (b && b.raw !== undefined) return Response.json(b.raw);
    return b && b.status ? new Response(JSON.stringify({ events: [] }), { status: b.status }) : Response.json({ events: b });   // a refusal still carries a valid empty board: only the status says it failed
  };
  try {
    const out = await mod.seedCbbArchive(env ?? { ARCHIVE_DB: db }, dates);
    return { out, espnUrls, db, ddl: db.batches.filter(b => /^CREATE /.test(b[0].sql)), writes: db.batches.filter(b => !/^CREATE /.test(b[0].sql)), reads: db.reads };
  } finally { stubHook = null; }
}
const counts = (over, dates = 1) => ({ dates, games: 0, seeded: 0, finalised: 0, updated: 0, moved: 0, removed: 0, settled: 0, skipped: 0, duplicates: 0, deferredDays: 0, errors: 0, ...over });
// The statement's binds for each of the four games the five captured events make on 2026-12-01 (the canceled one makes none), literal: ESPN id, the id the table keys, label twice, date, SHORT names,
// ESPN team ids, scores, venue, broadcasters, the season slug, the start as sent, ESPN's competition note (the two Challenge games carry one; null where ESPN sends none), and the score again (the finalized_at stamp is made from it).
const B_UCLA = ['401921875', 'CBB_2026-12-01_e401921875', 'CBB', 'CBB', '2026-12-01', 'UCLA', 'Oregon', '26', '2483', null, null, 'Pauley Pavilion', 'FS1', 'regular-season', '2026-12-02T03:00Z', null, null];
const B_FLA = ['401906775', 'CBB_2026-12-01_e401906775', 'CBB', 'CBB', '2026-12-01', 'Florida', 'Duke', '57', '150', null, null, 'Tower Hill Arena', 'ESPN', 'regular-season', '2026-12-02T02:30Z', "SEC/ACC Men's Challenge", null];
const B_ARI = ['401909744', 'CBB_2026-12-01_e401909744', 'CBB', 'CBB', '2026-12-01', 'Arizona', 'LSU N Orleans', '12', '2443', 97, 63, 'McKale Center at ALKEME Arena', 'ESPN+', 'regular-season', '2026-12-02T02:00Z', null, 97];
const B_GEO = ['401906785', 'CBB_2026-12-01_e401906785', 'CBB', 'CBB', '2026-12-01', 'Georgia', 'Boston College', '61', '103', 68, 61, 'Stegeman Coliseum', 'ESPN2', 'regular-season', '2026-12-01T22:00Z', "SEC/ACC Men's Challenge", 68];
// The same four as D1 returns them from the held-rows read.
const H_UCLA = { espn_event_id: '401921875', id: 'CBB_2026-12-01_e401921875', date: '2026-12-01', home: 'UCLA', away: 'Oregon', home_team_id: '26', away_team_id: '2483', home_score: null, venue: 'Pauley Pavilion', streams: 'FS1', phase: 'regular-season', start_time: '2026-12-02T03:00Z', note: null };
const H_FLA = { espn_event_id: '401906775', id: 'CBB_2026-12-01_e401906775', date: '2026-12-01', home: 'Florida', away: 'Duke', home_team_id: '57', away_team_id: '150', home_score: null, venue: 'Tower Hill Arena', streams: 'ESPN', phase: 'regular-season', start_time: '2026-12-02T02:30Z', note: "SEC/ACC Men's Challenge" };
const H_ARI = { espn_event_id: '401909744', id: 'CBB_2026-12-01_e401909744', date: '2026-12-01', home: 'Arizona', away: 'LSU N Orleans', home_team_id: '12', away_team_id: '2443', home_score: 97, venue: 'McKale Center at ALKEME Arena', streams: 'ESPN+', phase: 'regular-season', start_time: '2026-12-02T02:00Z', note: null };
const H_GEO = { espn_event_id: '401906785', id: 'CBB_2026-12-01_e401906785', date: '2026-12-01', home: 'Georgia', away: 'Boston College', home_team_id: '61', away_team_id: '103', home_score: 68, venue: 'Stegeman Coliseum', streams: 'ESPN2', phase: 'regular-season', start_time: '2026-12-01T22:00Z', note: "SEC/ACC Men's Challenge" };
const ALL_SETTLED = [H_UCLA, H_FLA, H_ARI, H_GEO];
{
  const r = await seed(['2026-12-01']);
  eq('Y1 a day with nothing archived: the four games played are written (the canceled one is not), two in progress as skeletons and two finals, counted exactly',
     r.out, counts({ games: 4, seeded: 2, finalised: 2, skipped: 1 }));
  eq('Y1b the table is made first, by one batch of its two statements (the table, then its date index), and before anything is read', [r.ddl.length, r.ddl[0].map(x => x.sql.replace(/^(CREATE (?:TABLE|INDEX) IF NOT EXISTS \S+).*$/, '$1'))], [1, ['CREATE TABLE IF NOT EXISTS cbb_games', 'CREATE INDEX IF NOT EXISTS idx_cbb_games_date']]);
  eq('Y1c the board is the Division I board with the query the handler sends, read once; the archive is read ONCE for the day, for the five event ids of the board (the canceled game too, so a held row for it can be removed), from any day',
     [r.espnUrls, r.reads.map(x => [x.sql, x.binds])], [[SEED_URL('2026-12-01')], [[HELD_SQL(5), ['401921875', '401906775', '401909496', '401909744', '401906785']]]]);
  eq('Y1d one batch writes the four games, each with the archive upsert statement, in board order, binds literal: the skeletons have no score (and so no finalized stamp), the finals both scores and the stamp made from the first',
     [r.writes.length, r.writes[0].map(x => x.sql === UP), r.writes[0].map(x => x.binds)], [1, [true, true, true, true], [B_UCLA, B_FLA, B_ARI, B_GEO]]);
  eq('Y1e the label is CBB (the archive label, not ESPN NCAAM), the names are the SHORT names, the id is CBB_<date>_e<ESPN id>, and went_to_ot is not a column of this table (unknown is not stored, not guessed)',
     [r.writes[0].every(x => x.binds[2] === 'CBB' && x.binds[3] === 'CBB' && x.binds[1] === `CBB_2026-12-01_e${x.binds[0]}`), UP.includes('went_to_ot')], [true, false]);
  eq('Y1f the upsert statement, by fragments of its own text (not circular: the engine runs it in scripts/check-cbb-archive-sql.mjs): an INSERT into cbb_games keyed on the ESPN event id, the id and date following the event, a value not sent never erasing one held, the finalized stamp first-write-wins and made from the score',
     ['INSERT INTO cbb_games', 'ON CONFLICT(espn_event_id) DO UPDATE SET', 'id            = excluded.id', 'date          = excluded.date', 'venue         = COALESCE(excluded.venue, venue)', 'streams       = COALESCE(excluded.streams, streams)', 'start_time    = COALESCE(excluded.start_time, start_time)', 'note          = COALESCE(excluded.note, note)', 'phase, start_time, note, finalized_at)', `VALUES (${Array(16).fill('?').join(', ')}, CASE WHEN`, 'home_score    = COALESCE(excluded.home_score, home_score)', 'finalized_at  = COALESCE(finalized_at, excluded.finalized_at)', "CASE WHEN ? IS NOT NULL THEN datetime('now') ELSE NULL END"].map(f => norm(arch.CBB_UPSERT_SQL).includes(norm(f))),
     Array(13).fill(true));
}
{
  const settled = await seed(['2026-12-01'], { db: mkD1({ held: ALL_SETTLED }) });
  eq('Y2 a day already archived writes NOTHING: a skeleton equal to what ESPN says, and a scored row, are settled; the table is still made and the held rows read', [settled.out, settled.writes.length, settled.ddl.length, settled.reads.length], [counts({ games: 4, settled: 4, skipped: 1 }), 0, 1, 1]);
  const numeric = await seed(['2026-12-01'], { db: mkD1({ held: ALL_SETTLED.map(h => ({ ...h, espn_event_id: Number(h.espn_event_id) })) }) });
  eq('Y2b an event id the database returns as a NUMBER still matches the board id (a string): the day is settled, nothing is written', [numeric.out.settled, numeric.writes.length], [4, 0]);
  const shared = mkD1({ held: ALL_SETTLED });
  const first = await seed(['2026-12-01'], { db: shared });
  const n0 = shared.batches.length;
  await seed(['2026-12-01'], { db: shared });
  eq('Y2c the table is made once per database, not once per tick: a second seed on the same database sends no DDL (the batches it added: none are CREATE), and the database saw exactly one DDL batch in all', [first.ddl.length, shared.batches.slice(n0).filter(b => /^CREATE /.test(b[0].sql)).length, shared.batches.filter(b => /^CREATE /.test(b[0].sql)).length], [1, 0, 1]);
  const placeholder = await seed(['2026-12-01'], { db: mkD1({ held: [{ ...H_UCLA, start_time: '2026-12-02T05:00Z', venue: null, streams: null }, H_FLA, H_ARI, H_GEO] }) });
  eq('Y3 a skeleton whose tip time, venue and broadcaster ESPN has since resolved (it first saw a placeholder) is written again with the new values, and nothing else is written', [placeholder.out, placeholder.writes.map(b => b.map(x => x.binds))], [counts({ games: 4, updated: 1, settled: 3, skipped: 1 }), [[B_UCLA]]]);
  const each = {};
  for (const [field, was] of [['date', '2026-12-03'], ['home', 'Old Home'], ['away', 'Old Away'], ['home_team_id', '1'], ['away_team_id', '2'], ['venue', 'Old Arena'], ['streams', 'Old TV'], ['phase', 'postseason'], ['start_time', '2026-12-02T05:00Z']]) {
    const one = await seed(['2026-12-01'], { db: mkD1({ held: [{ ...H_UCLA, [field]: was }, H_FLA, H_ARI, H_GEO] }) });
    each[field] = [one.out.updated, one.writes.length && one.writes[0].length];
  }
  eq('Y3c each field a game can change is a reason to write on its own (the date, either name, either team id, the venue, the broadcaster, the season slug, the tip time): a row that differs in exactly one of them is written once',
     each, { date: [1, 1], home: [1, 1], away: [1, 1], home_team_id: [1, 1], away_team_id: [1, 1], venue: [1, 1], streams: [1, 1], phase: [1, 1], start_time: [1, 1] });
  // The note (2026-12-03). The fixture's own data: Florida-Duke and Georgia-Boston College carry "SEC/ACC Men's Challenge"; UCLA-Oregon and Arizona-LSU N Orleans carry no note.
  const lateNote = await seed(['2026-12-01'], { db: mkD1({ held: [H_UCLA, { ...H_FLA, note: null }, H_ARI, H_GEO] }) });
  const changedNote = await seed(['2026-12-01'], { db: mkD1({ held: [H_UCLA, { ...H_FLA, note: 'Old Note' }, H_ARI, H_GEO] }) });
  const noNote = await seed(['2026-12-01'], { db: mkD1({ held: [{ ...H_UCLA, note: 'A note ESPN no longer sends' }, H_FLA, H_ARI, H_GEO] }) });
  eq('Y3d a note ESPN sends that the row lacks (a row written before the column) or holds differently is a reason to write, once, with the note bound; a note ESPN does NOT send never erases the held one and is not a reason to write',
     [lateNote.out.updated, lateNote.writes.map(b => b.map(x => x.binds)), changedNote.out.updated, changedNote.writes.map(b => b.map(x => x.binds)), noNote.out.updated, noNote.writes.length],
     [1, [[B_FLA]], 1, [[B_FLA]], 0, 0]);
  const noVenue = { ...E.halftime, competitions: [{ ...E.halftime.competitions[0], venue: undefined, broadcasts: [], geoBroadcasts: [] }] };
  const omitted = await seed(['2026-12-01'], { boards: { '2026-12-01': [noVenue] }, db: mkD1({ held: [H_UCLA] }) });
  eq('Y3b a value ESPN OMITS never erases one the archive holds: ESPN sends no venue and no broadcaster, the row keeps both and nothing is written', [omitted.out, omitted.writes.length], [counts({ games: 1, settled: 1 }), 0]);
  const moved = await seed(['2026-12-01'], { db: mkD1({ held: [{ ...H_UCLA, id: 'CBB_2026-12-03_e401921875', date: '2026-12-03' }, H_FLA, H_ARI, H_GEO] }) });
  eq('Y4 a game ESPN has moved to another day MOVES its row (one write, the new date and id under the same ESPN id): no second row can exist for an event, because the table is keyed by it', [moved.out, moved.writes.map(b => b.map(x => x.binds))], [counts({ games: 4, updated: 1, moved: 1, settled: 3, skipped: 1 }), [[B_UCLA]]]);
  const movedFinal = await seed(['2026-12-01'], { db: mkD1({ held: [H_UCLA, H_FLA, H_ARI, { ...H_GEO, home_score: null, id: 'CBB_2026-11-30_e401906785', date: '2026-11-30' }] }) });
  eq('Y4b ... a held skeleton under another day whose game ESPN now lists FINAL here is written with its scores and counted as moved', [movedFinal.out, movedFinal.writes.map(b => b.map(x => x.binds))], [counts({ games: 4, finalised: 1, moved: 1, settled: 3, skipped: 1 }), [[B_GEO]]]);
}
{
  const gone = { espn_event_id: '401909496', id: 'CBB_2026-12-01_e401909496', date: '2026-12-01', home: 'X', away: 'Y', home_score: null };
  const del = await seed(['2026-12-01'], { db: mkD1({ held: [...ALL_SETTLED, gone] }) });
  eq('Y5 a game ESPN lists STATUS_CANCELED that the archive holds with no score is DELETED, by its ESPN id, with the statement that refuses a scored row', [del.out, del.writes.map(b => b.map(x => [x.sql === DEL, x.binds]))], [counts({ games: 4, settled: 4, removed: 1 }), [[[true, ['401909496']]]]]);
  eq('Y5b ... and the statement itself carries the guard (home_score IS NULL), so a delete decided from a stale read cannot remove a row a score has reached since', DEL, 'DELETE FROM cbb_games WHERE espn_event_id = ? AND home_score IS NULL');
  const kept = await seed(['2026-12-01'], { db: mkD1({ held: [...ALL_SETTLED, { ...gone, home_score: 0 }] }) });
  eq('Y5c a canceled game whose row HAS a score (0 is a score) is not deleted: counted skipped, nothing written', [kept.out, kept.writes.length], [counts({ games: 4, settled: 4, skipped: 1 }), 0]);
  const both = await seed(['2026-12-01'], { db: mkD1({ held: [{ ...H_UCLA, venue: null }, H_FLA, H_ARI, H_GEO, gone] }) });
  eq('Y5e a day with a change and a removal writes them in ONE batch, the upsert first and the delete after it', [both.writes.length, both.writes[0].map(x => (x.sql === UP ? 'upsert' : x.sql === DEL ? 'delete' : 'other'))], [1, ['upsert', 'delete']]);
  const absent = await seed(['2026-12-01'], { boards: { '2026-12-01': [E.inProgress, E.rankedFinal, E.overtimeFinal] }, db: mkD1({ held: [H_UCLA, H_FLA, H_ARI, H_GEO, { espn_event_id: '999', home_score: null }] }) });
  eq('Y5d an event ESPN does NOT list (a partial board) is never deleted: the held row for it is not even read, and nothing is written', [absent.out.removed, absent.writes.length, absent.reads[0].binds.includes('999')], [0, 0, false]);
}
{
  const fin = await seed(['2026-12-01'], { db: mkD1({ held: [H_UCLA, H_FLA, { ...H_ARI, home_score: null }, H_GEO] }) });
  eq('Y6 a final whose held row has NO score is written with its scores (one write; the skeletons and the scored row are settled)', [fin.out, fin.writes.map(b => b.map(x => x.binds))], [counts({ games: 4, finalised: 1, settled: 3, skipped: 1 }), [[B_ARI]]]);
  const zero = await seed(['2026-12-01'], { db: mkD1({ held: [H_UCLA, H_FLA, H_ARI, { ...H_GEO, home_score: 0 }] }) });
  eq('Y6b a row scored 0 is a scored row (0 is a score, not an absence): the overtime final is settled', [zero.out.settled, zero.out.finalised, zero.writes.length], [4, 0, 0]);
  const blank = { ...E.rankedFinal, competitions: [{ ...E.rankedFinal.competitions[0], competitors: E.rankedFinal.competitions[0].competitors.map(t => (t.homeAway === 'away' ? { ...t, score: '' } : t)) }] };
  const unscored = await seed(['2026-12-01'], { boards: { '2026-12-01': [blank] }, db: mkD1() });
  eq('Y6c a game ESPN calls over with a score missing is NOT written as final (a final always has both scores): counted skipped, nothing is written for it', [unscored.out, unscored.writes.length], [counts({ skipped: 1 }), 0]);
}
{
  const espn = await seed(['2026-12-01', '2026-12-02'], { boards: { '2026-12-01': { status: 500 } } });
  eq('Y7 a day whose ESPN read fails is skipped and counted (no archive read, no write for it) and the next day is still done', [espn.out.errors, espn.out.games, espn.reads.length, espn.writes.length], [1, 4, 1, 1]);
  const noEvents = await seed(['2026-12-01'], { boards: { '2026-12-01': { raw: { leagues: [] } } } });
  eq('Y7b a 200 from ESPN that carries no events array is a failure, not an empty day: counted, nothing read from the archive, nothing written', [noEvents.out.errors, noEvents.reads.length, noEvents.writes.length], [1, 0, 0]);
  const bad = await seed(['2026-12-01'], { db: mkD1({ failRead: true }) });
  eq('Y8 a day whose archive read FAILS is skipped whole: nothing is written (a write made blind is a guess), the failure is counted, and nothing throws', [bad.out.errors, bad.out.games, bad.writes.length], [1, 0, 0]);
  const mal = await seed(['2026-12-01'], { db: mkD1({ malformed: true }) });
  eq('Y8b a D1 answer with no results array is a failure too, not an empty archive (which would write every game)', [mal.out.errors, mal.writes.length], [1, 0]);
  const wf = await seed(['2026-12-01'], { db: mkD1({ failWrite: true }) });
  eq('Y9 a write that fails is counted and never raised, and what the day would have written is NOT counted as written (the next tick tries again)', [wf.out.errors, wf.out.games, wf.out.seeded, wf.out.finalised], [1, 0, 0, 0]);
  const none = await seed(['2026-12-01'], { env: {} });
  eq('Y10 with no ARCHIVE_DB binding at all it does not throw: it counts the failure and reads nothing from ESPN (there is nowhere to write)', [none.out, none.espnUrls.length], [counts({ errors: 1 }), 0]);
  const noDdl = await seed(['2026-12-01'], { db: mkD1({ failDdl: true }) });
  eq('Y10b a table that cannot be made: counted, nothing read, nothing written', [noDdl.out, noDdl.espnUrls.length, noDdl.writes.length], [counts({ errors: 1 }), 0, 0]);
}
{
  const r = await seed(['2026-11-30', '2026-12-01', '2026-12-02'], { boards: { '2026-11-30': [], '2026-12-01': [E.halftime], '2026-12-02': [E.halftime, E.inProgress] } });
  eq('Y11 three days are three ESPN reads in order and, for the days that have games, one archive read each; a day with no games reads and writes nothing', [r.espnUrls, r.reads.map(x => x.binds)], [['2026-11-30', '2026-12-01', '2026-12-02'].map(SEED_URL), [['401921875'], ['401921875', '401906775']]]);
  eq('Y11b an event ESPN lists on two days boards is handled ONCE, on the first (the day-two board has it as well: counted a duplicate, not written again, so two boards cannot move one row back and forth)',
     [r.out, r.writes.map(b => b.map(x => [x.binds[0], x.binds[4]]))], [counts({ games: 2, seeded: 2, duplicates: 1 }, 3), [[['401921875', '2026-12-01']], [['401906775', '2026-12-02']]]]);
}
{
  const t0 = CLOCK;
  const a = await seed(['2026-12-01', '2026-12-02', '2026-12-03'], { db: mkD1({ onWrite: () => { CLOCK += 26000; } }) });
  CLOCK = t0;
  eq('Y12 BOUNDED: after the time budget (25 s) it stops looking and says how many days it left: the first day took 26 s to write, so the other two days are deferred, and ESPN is not read for them', [a.out.deferredDays, a.out.seeded, a.espnUrls.length], [2, 2, 1]);
  const b = await seed(['2026-12-01'], { onEspn: () => { CLOCK += 26000; } });
  CLOCK = t0;
  eq('Y12b ... the clock is checked after the ESPN read too: a read that took the budget leaves the day deferred, with no archive read and no write', [b.out.deferredDays, b.reads.length, b.writes.length], [1, 0, 0]);
  const c = await seed(['2026-12-01'], { db: mkD1({ onRead: () => { CLOCK += 26000; } }) });
  CLOCK = t0;
  eq('Y12c ... and before the write: a held read that took the budget leaves the day deferred, nothing is written, and what it would have written is not counted', [c.out.deferredDays, c.out.seeded, c.writes.length], [1, 0, 0]);
}
{
  const comp0 = E.inProgress.competitions[0];
  const side = (t, over) => ({ ...t, team: { ...t.team, ...over } });
  const mk = (id, mutate) => ({ ...E.inProgress, id, competitions: [mutate(comp0)] });
  const events = [
    mk('abc123', (c) => c),                                                                                                                                                   // an id that is not a bare number
    { id: '777001' },                                                                                                                                                          // no competitions
    mk('777002', (c) => ({ ...c, competitors: c.competitors.map(t => (t.homeAway === 'home' ? side(t, { shortDisplayName: '', displayName: '' }) : t)) })),                   // a side with no name
    mk('777003', (c) => ({ ...c, competitors: [c.competitors[0]] })),                                                                                                           // one side only
    mk('777004', (c) => ({ ...c, status: { ...c.status, type: { ...c.status.type, name: 'STATUS_POSTPONED', state: 'pre', completed: false } } })),                            // postponed, nothing held
    mk('777005', (c) => ({ ...c, broadcasts: [{ market: 'national', names: ['ESPN', 'ESPN2'] }, { market: 'home', names: ['FS1'] }], competitors: c.competitors.map(t => (t.homeAway === 'home' ? side(t, { shortDisplayName: undefined }) : t)) })),
    mk('777006', (c) => ({ ...c, broadcasts: [] })),                                                                                                                           // no broadcast at all
  ];
  const r = await seed(['2026-12-01'], { boards: { '2026-12-01': events } });
  eq('Y13 SYNTHETIC: an id that is not a bare number, an event with no competitions, a side with no name, one side only and a POSTPONED game with nothing held are skipped and counted (5); a side with no short name falls back to its display name; broadcasters of two markets are joined; no broadcast is null',
     [r.out, r.writes[0].map(x => [x.binds[0], x.binds[5], x.binds[12]])], [counts({ games: 2, seeded: 2, skipped: 5 }), [['777005', 'Florida Gators', 'ESPN, ESPN2, FS1'], ['777006', 'Florida', null]]]);
  eq('Y13c the held-rows read asks only for ids that are bare numbers (the event with the id abc123 is not asked for)', r.reads[0].binds, ['777001', '777002', '777003', '777004', '777005', '777006']);
  const empty = await seed(['2026-12-01'], { boards: { '2026-12-01': [] } });
  eq('Y13b a day with no games reads nothing from the archive and writes nothing (there are no event ids to ask for)', [empty.out, empty.reads.length, empty.writes.length], [counts(), 0, 0]);
  const many = Array.from({ length: 100 }, (_, i) => mk(String(880000 + i), (c) => c));
  const big = await seed(['2026-12-01'], { boards: { '2026-12-01': many } });
  eq('Y14 a board of 100 games is read from the archive in statements of at most 90 bound ids (90 and 10) and written in batches of at most 50 (50 and 50): D1 binds at most 100 values to a statement',
     [big.reads.map(x => x.binds.length), big.writes.map(b => b.length), big.out.seeded], [[90, 10], [50, 50], 100]);
}
// The pure parts, by themselves.
{
  eq('P1 changedFields: a value ESPN sends that is not null and differs is a change; null never is (it never erases); an undefined held field is null; an equal one is not', [
    arch.changedFields({ date: 'a', venue: null, streams: 'X' }, { date: 'b', venue: null, streams: null, home: 'H' }),
    arch.changedFields({}, { venue: 'V' }),
    arch.changedFields({ venue: 'V', date: 'd' }, { venue: 'V', date: 'd' })], [['date', 'home'], ['venue'], []]);
  eq('P2 cbbRowFromEvent: an event with no numeric id or a nameless side is unusable; STATUS_CANCELED and STATUS_POSTPONED are canceled and are not final; a final has both scores',
     [arch.cbbRowFromEvent({ id: 'x' }, 'd').skip, arch.cbbRowFromEvent(E.canceled, '2026-12-01').canceled, arch.cbbRowFromEvent(E.canceled, '2026-12-01').final, arch.cbbRowFromEvent(E.rankedFinal, '2026-12-01').final, arch.cbbRowFromEvent(E.halftime, '2026-12-01').final],
     ['unusable', true, false, true, false]);
  { const overOnCanceled = { ...E.rankedFinal, competitions: [{ ...E.rankedFinal.competitions[0], status: { ...E.rankedFinal.competitions[0].status, type: { ...E.rankedFinal.competitions[0].status.type, name: 'STATUS_CANCELED', completed: true } } }] };
    const x = arch.cbbRowFromEvent(overOnCanceled, '2026-12-01');
    eq('P2b a game ESPN calls canceled is never final, even when the same status says completed with scores (it was not played)', [x.canceled, x.final, x.unscoredFinal, x.row.home_score], [true, false, false, null]); }
  eq('P3 planCbbDay: a list that is not a list is an empty day; a held row whose score is undefined (not null) is a row with no score', [
    arch.planCbbDay(null, new Map(), 'd').counts.games,
    arch.planCbbDay([E.rankedFinal], new Map([['401909744', { ...H_ARI, home_score: undefined }]]), '2026-12-01').counts.finalised], [0, 1]);
  { const db = mkD1({ held: [H_UCLA] });
    const held = await arch.readHeldCbb(db, ['401921875', '401921875', '5']);
    eq('P5 readHeldCbb asks for each id once, returns a Map by the id as TEXT, and an answer with no results array is an error', [db.reads.map(x => x.binds), [...held.keys()], await arch.readHeldCbb(mkD1({ malformed: true }), ['1']).then(() => 'answered', e => String(e.message))], [[['401921875', '5']], ['401921875'], 'D1 answered without a results array']); }
  const seen = new Set();
  const p1 = arch.planCbbDay([E.halftime], new Map(), '2026-12-01', seen), p2 = arch.planCbbDay([E.halftime], new Map(), '2026-12-02', seen);
  eq('P4 planCbbDay: the seen set is shared by the days of a tick (the second day counts the event a duplicate and plans nothing), and is not shared by default', [p1.counts.seeded, p2.counts.duplicates, p2.upserts.length, arch.planCbbDay([E.halftime], new Map(), 'd').counts.seeded], [1, 1, 0, 1]);
}
// /context/date: the DEFAULT response is what it was; the cbb rows are served only to a caller that asks, with the keys of any row in that response.
{
  const MAIN = { id: '2026-12-01-nba-aaa-bbb', sport: 'NBA', league: 'NBA', date: '2026-12-01', home: 'Aaa', away: 'Bbb', home_score: 100, away_score: 99 };
  const CBBROW = { id: 'CBB_2026-12-01_e401921875', sport: 'CBB', league: 'CBB', date: '2026-12-01', home: 'UCLA', away: 'Oregon', home_score: null, away_score: null, venue: 'Pauley Pavilion', streams: 'FS1', created_at: '2026-12-01 20:00:00', espn_event_id: '401921875', finalized_at: null, start_time: '2026-12-02T03:00Z', home_team_id: '26', away_team_id: '2483', phase: 'regular-season' };
  const get = (path, db) => call(path, { env: { ARCHIVE_DB: db } });
  const KEYS = ['id', 'sport', 'league', 'date', 'home', 'away', 'home_score', 'away_score', 'venue', 'streams', 'note', 'tags', 'crew', 'local_note', 'created_at', 'opening_odds', 'closing_odds', 'drama_peak', 'drama_arc', 'espn_event_id', 'went_to_ot', 'finalized_at', 'start_time', 'importance', 'inplay_odds', 'bsd_event_id', 'home_team_id', 'away_team_id', 'phase'];
  const withCbb = mkD1({ main: { '2026-12-01': [MAIN] }, cbb: { '2026-12-01': [CBBROW] } }), without = mkD1({ main: { '2026-12-01': [MAIN] } });
  const a = await get('/context/date/2026-12-01', withCbb), b = await get('/context/date/2026-12-01', without);
  eq('R1 the DEFAULT response carries no cbb row, reads nothing from the cbb table, makes no table, and has no new key', [a.status, a.body.games.regular.map(x => x.id), withCbb.reads.some(x => x.sql.includes('cbb_games')), withCbb.batches.length, Object.keys(a.body).sort(), '_errors' in a.body], [200, [MAIN.id], false, 0, ['briefs', 'date', 'games', 'ok', 'series', 'standings'], false]);
  eq('R2 ... and it is byte for byte the same whether or not the cbb table holds rows for the day', a.text === b.text, true);
  const c = await get('/context/date/2026-12-01?include=cbb', withCbb);
  eq('R3 ?include=cbb appends the day cbb rows after the others in games.regular, and nothing else in the response changes (postseason, briefs, series, standings and the main rows are as they were)',
     [c.status, c.body.games.regular.map(x => x.id), c.body.games.postseason, c.body.briefs, c.body.series, c.body.standings, c.body.games.regular[0]], [200, [MAIN.id, CBBROW.id], [], [], [], [], MAIN]);
  eq('R4 ... each cbb row has EXACTLY the keys a row of that response has, in that order (the ones this table does not store, null: the relay computes nothing for a college game), values as stored', [Object.keys(c.body.games.regular[1]), c.body.games.regular[1].sport, c.body.games.regular[1].espn_event_id, c.body.games.regular[1].start_time, ['note', 'tags', 'crew', 'local_note', 'opening_odds', 'closing_odds', 'drama_peak', 'drama_arc', 'went_to_ot', 'importance', 'inplay_odds', 'bsd_event_id'].every(k => c.body.games.regular[1][k] === null)], [KEYS, 'CBB', '401921875', '2026-12-02T03:00Z', true]);
  const cbbRead = withCbb.reads.filter(x => x.sql.includes('cbb_games'));
  eq('R5 ... the table is made before it is read (one batch of two statements), and the read is the day rows in tip order: SELECT * FROM cbb_games WHERE date = ? ORDER BY start_time, espn_event_id', [withCbb.batches.length, withCbb.batches[0].length, cbbRead.map(x => [x.sql, x.binds])], [1, 2, [['SELECT * FROM cbb_games WHERE date = ? ORDER BY start_time, espn_event_id', ['2026-12-01']]]]);
  const via = async (q) => { const db = mkD1({ main: { '2026-12-01': [MAIN] }, cbb: { '2026-12-01': [CBBROW] } }); const r = await get(`/context/date/2026-12-01${q}`, db); return r.body.games.regular.length; };
  eq('R6 the include list is comma-separated, trimmed and lower-cased: cbb, CBB, " cbb " and x,cbb include; cbbx, cbb2, an empty value, another name and no value do not', [await via('?include=cbb'), await via('?include=CBB'), await via('?include=%20cbb%20'), await via('?include=x,cbb'), await via('?include=cbbx'), await via('?include=cbb2'), await via('?include='), await via('?include=nba'), await via('')], [2, 2, 2, 2, 1, 1, 1, 1, 1]);
  const failing = mkD1({ main: { '2026-12-01': [MAIN] }, failCbbRead: true });
  const f = await get('/context/date/2026-12-01?include=cbb', failing);
  eq('R7 a cbb read that fails is named in _errors and costs nothing else: the response is ok, the main rows are there, no cbb row is', [f.status, f.body.ok, f.body.games.regular.map(x => x.id), f.body._errors], [200, true, [MAIN.id], [{ source: 'cbb', reason: 'D1_ERROR: the cbb read failed' }]]);
  const emptyAnswer = { ...mkD1({ main: { '2026-12-01': [MAIN] } }) };
  const origPrepare = emptyAnswer.prepare;
  emptyAnswer.prepare = (sql) => { const st = origPrepare(sql); return /FROM cbb_games WHERE date/.test(sql) ? { ...st, bind: () => ({ all: async () => ({}) }) } : st; };
  const em = await get('/context/date/2026-12-01?include=cbb', emptyAnswer);
  eq('R7b a D1 answer with no results array for the cbb read is a named failure, not an empty day', [em.body.ok, em.body.games.regular.map(x => x.id), em.body._errors.map(e => e.reason)], [true, [MAIN.id], ['D1 answered without a results array']]);
  const dbNoTable = mkD1({ main: { '2026-12-01': [MAIN] }, failDdl: true });
  const g = await get('/context/date/2026-12-01?include=cbb', dbNoTable);
  eq('R8 a table that cannot be made is the same: named in _errors, the main rows served', [g.body.ok, g.body.games.regular.map(x => x.id), g.body._errors.map(e => e.source)], [true, [MAIN.id], ['cbb']]);
  const bad = await get('/context/date/20261201?include=cbb', mkD1());
  eq('R9 a day that is not a day is 400 as before, and the cbb table is not touched', [bad.status, bad.body.ok], [400, false]);
  const sparse = mkD1({ main: {}, cbb: { '2026-12-01': [{ id: 'CBB_x', sport: 'CBB', espn_event_id: '1', date: '2026-12-01' }] } });
  const sp = await get('/context/date/2026-12-01?include=cbb', sparse);
  eq('R10 a stored row missing a column is served with that key null, never absent (a consumer reads the same keys on every row)', [Object.keys(sp.body.games.regular[0]).length, sp.body.games.regular[0].phase, sp.body.games.regular[0].home], [KEYS.length, null, null]);
  eq('R11 the key list is the response own: CBB_ROW_KEYS is exactly the 26 keys of a captured /context/date row (field-tonight test/fixtures/context-2026-10-10-subset.json, 2026-12-02) and the three columns /archive/game adds', arch.CBB_ROW_KEYS, KEYS);
  eq('R12 the cache header is the route own, with and without the opt-in', [a.headers['cache-control'], c.headers['cache-control']], ['public,max-age=300', 'public,max-age=300']);
}

// ═════════════════════════ the deploy wiring ═════════════════════════════════════════════════════════════════════════
{
  const yml = readFileSync(DEPLOY, 'utf8');
  const a = yml.indexOf('name: Deploy to Cloudflare Workers');
  const z = yml.indexOf('\n      - name:', a + 10);
  const step = yml.slice(a, z < 0 ? undefined : z);
  const secretsBlock = /secrets: \|\n((?: {12}[A-Z0-9_]+\n)+)/.exec(step);
  const names = secretsBlock ? secretsBlock[1].trim().split('\n').map(s => s.trim()) : [];
  eq('W1 the wrangler-action step\'s secrets list names CBBD_API_KEY exactly once', names.filter(n => n === 'CBBD_API_KEY').length, 1);
  eq('W2 ... and its env maps it from the GitHub secret of the same name, exactly once', (step.match(/^ {10}CBBD_API_KEY: \$\{\{ secrets\.CBBD_API_KEY \}\}$/gm) || []).length, 1);
  const envNames = [...step.matchAll(/^ {10}([A-Z0-9_]+): \$\{\{ secrets\./gm)].map(m => m[1]);
  eq('W3 every name in the secrets list has an env mapping (wrangler-action throws \'Value for secret X not found in environment\' before it uploads any secret, so the deploy command after it never runs: read from the action\'s source, 2026-12-02)', names.filter(n => !envNames.includes(n)), []);
  eq('W4 the list was read, not empty (the other secrets are still there)', names.length >= 12 && names.includes('BSD_API_TOKEN') && names.includes('DATAIMPULSE_PASS'), true);
}

await new Promise(r => setTimeout(r, 50));   // let a late rejection land
noKey('L1 the key is in no line the code under test logged, and none carries what a vendor or a thrown error said', logged);
eq('L1b ... nor the secret detail the stubs plant in vendor bodies and errors', logged.some(l => l.includes(SECRET_DETAIL)), false);
eq('U1 the code under test raised no unhandled rejection and no uncaught exception in the whole run', unhandled, []);
say(`COVERAGE: ${total} assertions over a pinned clock (2026-12-02) and a fetch stub: the vendor reads the board and CFBD make (cbbdUrl then cbbdServe, driven directly; /cbbd/{conferences,teams,ratings/adjusted,scoreboard} are their names here) and ${nRefused} refused or malformed ones; the REMOVED route through the real worker (${nGone} requests, each 403 path-not-whitelisted, none reaching the key, the cache, the limiter or the vendor) and the manifest without it;`
  + ` the cache (one KV, several URLs of one path: the key carries the query; a stored answer beats a remembered failure; a hit says the life LEFT, its data's age, and what an unreadable stamp means; the answer byte for byte), the refusal memory by status (400/404/410/422 for the route TTL, 401/403 300 s, 429 600 s only for the quota text and 60 s for every other, the rest 60 s)`
  + ` and by kind (non-JSON, redirect 300-399, network, body), 204/205/304 without a body, every KV write awaited, the vendor's remaining-calls number, the exposed headers, the rate limit on the vendor read (keyed by the vendor URL, never asked on a hit or a remembered failure, fail closed: a herd of 20 cold requests is cut to 5 vendor calls on a limiter that allows 5), the key states, and the quota bound;`
  + ` GET /v2/games?sport=cbb over five REAL ESPN events (outbox/fixture-cbb-espn-live-2026-12-01.json) plus SYNTHETIC overtimes, a scheduled game and a side with no rank, and wnba, nba, afl and nfl for what must not change; the deploy.yml wrangler step as text;`
  + ` the board bound (a vendor slower than 50 ms of the env knob: building within the bound, the build kept, the next request served from KV; the knob's every boundary); the cbb ARCHIVE (src/cbb-archive.js): seedCbbArchive over the five REAL events and a D1 that RECORDS the statements it is sent (the table made first; one held-rows read by event id from any day, chunked at 90; one batched write, chunked at 50, only of what changed; a moved game moves its row; a canceled one with no score is deleted on that word only; a scored row is never written; a value ESPN omits never erases; an event on two days is handled once; the clock is checked before every read and write), the planner and its helpers by themselves, and /context/date: the DEFAULT response byte for byte unchanged with the table never touched, and ?include=cbb appending rows with exactly the keys of a row in that response.`
  + ` NOT covered here: the SQL of the archive statements run by an ENGINE (the D1 here records statements and answers canned rows; scripts/check-cbb-archive-sql.mjs runs them on SQLite, Node 22, in its own workflow); the real rate-limit binding (per location, approximate by Cloudflare's own account; the stub counts exactly); a real CBBD or ESPN response; the vendor's behavior on a refusal (no refusal was ever recorded: all 17 vendor responses in the probe artifacts are 200, and whether a non-2xx is metered is unmeasured); a scheduled game or STATUS_END_PERIOD on real data (none was kept whole); the real KV binding's hit/miss, consistency and limits; workerd's I/O rules. The sandbox reaches neither vendor; .github/workflows/cbb-live-verify.yml (scripts/cbb-live-verify.mjs) reads the DEPLOYED relay and ESPN from a runner for the first and third. Overlapping cold requests are pinned by Q3 (20 requests, 20 vendor calls), not prevented.`);
finished = true;
say(`${passed} of ${total} passed.`);
globalThis.Date = RealDate;
process.exit(passed === total ? 0 : 1);
