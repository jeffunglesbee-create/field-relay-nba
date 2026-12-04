#!/usr/bin/env node
/**
 * relayFetch's cache key (2026-12-04, docs/CC-CMD-2026-12-04-relayfetch-cache-key.md).
 *
 * WHY. Opened by jubilant-bassoon's Layer 3 CDP capture (layer-suites-probe run 47261068445, edge IAD): the page's GET /fd/matches was refused by the browser on all 9 of the 13
 * requests seen that got an outcome (the other 4 recorded none; corsError AllowOriginMismatch, failedParameter http://localhost, status 200 on the wire, cf-cache-status HIT).
 * Each answer carried the vendor's own headers and none of the relay's, and
 * src/cache-helpers.js relayFetch stored its answer under the bare vendor URL: the URL its own upstream fetch (cf:{cacheTtl,cacheEverything}) is filled under, in a cache Cloudflare
 * documents as "the same cache shared with fetch requests". Which mechanism puts the vendor's answer under that key at IAD and not at SJC or SEA is NOT PROVEN (see the comment above
 * relayCacheKey). The fix is a key nothing but the helper writes under, and this checks that it holds in every world the candidates describe.
 *
 * WHAT THIS RUNS. The REAL src/cache-helpers.js (relayFetch and relayFetchAwaited) over a MODEL of the platform: a stub caches.default, a stub fetch that plays the vendor, and five worlds that
 * differ in the two things nobody has measured here: whether the platform's fill of a fetch(cf) lands in the Cache API's keyspace, and whether the relay's put takes effect, is overwritten,
 * or does nothing. In every world every answer the helper returns must be the one it built (the stamp, CORS *, the vendor's bytes). The worlds are a model: what a pass shows is that the code
 * is right in each of them, not which of them is real. The look at the real thing is scripts/fd-cors-lifecycle-probe.mjs (the deployed relay) and the page probe (a real browser at the edge
 * that failed).
 *
 * MODELLED, NOT MEASURED: a platform fill is served to a later fetch of the same URL inside the TTL, so the vendor is not asked again (that is what cf:{cacheTtl,cacheEverything} is for).
 * The `quota` assertions are only as true as that sentence.
 *
 * relayFetchAwaited has no caller in this repository today (grep, 2026-12-04); only what the key change touches is asserted on it: stamp, CORS, the upstream call, the key, the refusal.
 *
 * THE MARKER IS A RESERVED QUERY PARAMETER. Six routes forward the client's own query to the vendor (`${BASE}${path}${url.search}`), so a client could send the marker itself and make
 * its own upstream URL equal another request's relay key. `reserved` asserts the helper refuses that, in four spellings, before it reads, fetches or stores anything.
 *
 * CACHE_HELPERS_MODULE points the check at another copy of the module; scripts/mutate-relay-cache-key.mjs uses it.
 * --json prints one last line {"total":N,"failed":[ids],"ids":[every id]} for that harness. --verbose prints the passes too.
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MODULE = resolve(process.env.CACHE_HELPERS_MODULE || 'src/cache-helpers.js');
const mod = await import(pathToFileURL(MODULE).href);
const VERBOSE = process.argv.includes('--verbose');
const JSON_OUT = process.argv.includes('--json');

const VENDOR = 'https://api.football-data.org/v4/matches?competitions=PL,BL1&dateFrom=2026-12-04&dateTo=2026-12-04';
const RAW_BODY = '{"count":0,"matches":[]}';
// What the vendor's own answer carries on the wire (read from the page probe, run 47261068445): its CORS pair names http://localhost, which is why the browser refuses it.
const RAW_HEADERS = { 'content-type': 'application/json;charset=UTF-8', 'access-control-allow-origin': 'http://localhost', 'access-control-allow-methods': 'GET' };
const TTL = 60;
const KEY = 'TEST-KEY-not-a-real-key-0123456789';
const MARK = '__field_relay_key=1';

const WORLDS = [
    { id: 'sep',        shared: false, put: true,  fill: 'before', auth: false },   // the keyspaces are separate: what the helper was written for
    { id: 'relay-wins', shared: true,  put: true,  fill: 'before', auth: false },   // one keyspace; the platform fills first and the relay's put overwrites the fill
    { id: 'raw-wins',   shared: true,  put: true,  fill: 'after',  auth: false },   // one keyspace; the relay's put lands and the platform's fill overwrites it
    { id: 'put-noop',   shared: true,  put: false, fill: 'before', auth: false },   // one keyspace; the relay's put does nothing (the 2026-07-08 finding in relayFetchKV's comment)
    { id: 'no-fill',    shared: false, put: true,  fill: 'none',   auth: true  },   // an Authorization-bearing fetch is BYPASSed: the platform fills nothing
];
const headersFor = (w) => (w.auth ? { Authorization: `Bearer ${KEY}`, Accept: 'application/json' } : { 'X-Auth-Token': KEY });
const stable = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v));
const same = (a, b) => stable(a) === stable(b);

function makeWorld(w, o = {}) {
    const store = new Map();                                // the Cache API's keyspace: url -> snapshot
    const platform = w.shared ? store : new Map();          // where a fetch(cf) fill lands and is served from
    const calls = [];                                       // every subrequest the helper made
    const pending = [];                                     // fills that land after the helper's put
    const waits = [];                                       // ctx.waitUntil promises
    let vendorCalls = 0;
    let rawSnapshot = null;
    const snap = async (res) => ({ status: res.status, headers: [...res.headers.entries()], body: await res.clone().text() });
    const thaw = (s) => new Response(s.body, { status: s.status, headers: s.headers });
    const cacheApi = {
        async match(req) { const s = store.get(req.url); return s ? thaw(s) : undefined; },
        async put(req, res) { if (!w.put) return; store.set(req.url, await snap(res)); },
    };
    const stubFetch = async (url, init = {}) => {
        const u = String(url);
        calls.push({ url: u, init });
        if (o.upstreamThrows) throw new Error('upstream unreachable');
        const hasAuth = !!init.headers && Object.keys(init.headers).some((k) => k.toLowerCase() === 'authorization');
        const fillable = !!(init.cf && init.cf.cacheEverything) && !hasAuth && w.fill !== 'none' && !o.upstreamStatus;
        if (fillable && platform.has(u)) return thaw(platform.get(u));      // a platform hit: the vendor is not asked
        vendorCalls++;
        const raw = new Response(RAW_BODY, { status: o.upstreamStatus || 200, headers: { ...RAW_HEADERS, ...(o.rawExtra || {}) } });
        if (fillable) {
            const s = await snap(raw);
            rawSnapshot = rawSnapshot || s;
            if (w.fill === 'before') platform.set(u, s); else pending.push([u, s]);
        }
        return raw;
    };
    const ctx = { waitUntil(p) { waits.push(p); } };
    const settle = async () => { await Promise.all(waits.splice(0)); for (const [k, s] of pending.splice(0)) platform.set(k, s); };
    return { store, calls, ctx, settle, cacheApi, stubFetch, get vendorCalls() { return vendorCalls; }, get rawSnapshot() { return rawSnapshot; } };
}

async function call(fn, wd, w, url) {
    globalThis.caches = { default: wd.cacheApi };
    globalThis.fetch = wd.stubFetch;
    const res = fn === 'relayFetch'
        ? await mod.relayFetch(url, headersFor(w), TTL, 'fd', wd.ctx)
        : await mod.relayFetchAwaited(url, headersFor(w), TTL, 'fd');
    const out = { status: res.status, headers: Object.fromEntries(res.headers.entries()), body: await res.text() };
    await wd.settle();
    return out;
}

const results = [];
function check(id, ok, detail) { results.push({ id, ok: !!ok, detail: ok ? '' : String(detail) }); }
const brief = (answers) => answers.map((a) => `${a.status}/${a.headers['x-field-proxy'] || 'unstamped'}/acao=${a.headers['access-control-allow-origin'] || '-'}`).join(' ');

const SEP = WORLDS[0];
const URLS = {
    a: 'https://api.football-data.org/v4/matches?competitions=PL',
    path: 'https://api.football-data.org/v4/standings?competitions=PL',
    query: 'https://api.football-data.org/v4/matches?competitions=PL&dateFrom=2026-12-04',
    host: 'https://example.test/v4/matches?competitions=PL',
};
// The four ways a client can put the marker into the query a route forwards (every one of these routes builds `${BASE}${path}${url.search}`): last, first, its name percent-encoded, and the name alone.
const RESERVED = {
    last:    'https://api.football-data.org/v4/matches?competitions=PL&__field_relay_key=1',
    first:   'https://api.football-data.org/v4/matches?__field_relay_key=1&competitions=PL',
    encoded: 'https://api.football-data.org/v4/matches?competitions=PL&%5F%5Ffield_relay_key=0',
    bare:    'https://api.football-data.org/v4/matches?__field_relay_key',
};

// Where each assertion is made. An assertion goes in only where a single change to the helper can make it fail (Rule 90: a check that cannot be made to fail does not go in), so some are
// made in some worlds only, and the reason is the world:
//   disjoint  sep, relay-wins, no-fill: the helper's own put is the last write under the bare URL there. In raw-wins the platform's fill is the last write whatever the helper does, and in put-noop
//             nothing the helper puts is stored.
//   quota     put-noop, no-fill: the vendor is asked once because the platform's fill carries it (put-noop) or the helper's own entry does (no-fill). Everywhere else both exist and one cannot fail it.
//   cached    the worlds where the put takes effect.
//   stamp, cors on relayFetchAwaited: raw-wins and put-noop, the worlds where the key decides what a hit returns. (relayFetch: every world.)
const WHERE = { disjoint: ['sep', 'relay-wins', 'no-fill'], quota: ['put-noop', 'no-fill'], cached: ['sep', 'relay-wins', 'raw-wins', 'no-fill'], awaitedAnswer: ['raw-wins', 'put-noop'] };

for (const fn of ['relayFetch', 'relayFetchAwaited']) {
    for (const w of WORLDS) {
        const wd = makeWorld(w);
        const answers = [];
        for (let i = 0; i < 3; i++) answers.push(await call(fn, wd, w, VENDOR));
        const id = (k) => `${fn}/${w.id}/${k}`;
        if (fn === 'relayFetch' || WHERE.awaitedAnswer.includes(w.id)) {
            check(id('stamp'), answers.every((a) => a.headers['x-field-proxy'] === 'relay-fd'), `an answer is not the one the helper built: ${brief(answers)}`);
            check(id('cors'), answers.every((a) => a.headers['access-control-allow-origin'] === '*'), `an answer carries a CORS origin other than *: ${brief(answers)}`);
        }
        check(id('upstream'),
            wd.calls.length >= 1 && wd.calls.every((c) => c.url === VENDOR
                && same(c.init.cf, { cacheTtl: TTL, cacheEverything: true })
                && same(c.init.headers, headersFor(w))
                && (fn === 'relayFetchAwaited' ? c.init.signal instanceof AbortSignal : c.init.signal === undefined)),
            `the upstream call was ${JSON.stringify(wd.calls.map((c) => ({ url: c.url, cf: c.init.cf, signal: !!c.init.signal })))}`);
        if (WHERE.disjoint.includes(w.id)) {
            const atVendor = wd.store.get(VENDOR);
            check(id('disjoint'), atVendor === undefined || same(atVendor, wd.rawSnapshot), `the helper stored its own answer under the bare vendor URL: ${JSON.stringify(atVendor && atVendor.headers)}`);
        }
        if (fn === 'relayFetch') {
            check(id('body'), answers.every((a) => a.body === RAW_BODY), `a body is not the vendor's: ${answers.map((a) => a.body).join(' | ')}`);
            if (WHERE.quota.includes(w.id)) check(id('quota'), wd.vendorCalls <= 1, `the vendor was asked ${wd.vendorCalls} times for 3 requests`);
            if (WHERE.cached.includes(w.id)) check(id('cached'), wd.calls.length === 1, `${wd.calls.length} subrequests for 3 requests: the helper's own entry did not serve the 2nd and 3rd`);
        }
    }

    // The key's format, for a URL with a query and one without. Exact on purpose: the two forms are the whole specification of relayCacheKey.
    for (const [kind, url, want] of [['format-q', 'https://x.test/p?a=1&b=2', `https://x.test/p?a=1&b=2&${MARK}`], ['format-noq', 'https://x.test/p', `https://x.test/p?${MARK}`]]) {
        const wd = makeWorld(SEP);
        await call(fn, wd, SEP, url);
        const keys = [...wd.store.keys()];
        check(`${fn}/${kind}`, same(keys, [want]), `the key stored was ${JSON.stringify(keys)}, wanted ${JSON.stringify([want])}`);
    }

    // A vendor URL that already carries the marker is refused, in each spelling a client could send, before anything is read, fetched or stored. One assertion per function over all four: a
    // detector that knows one spelling passes the others through.
    const bad = [];
    for (const [spelling, url] of Object.entries(RESERVED)) {
        const wd = makeWorld(SEP);
        const a = await call(fn, wd, SEP, url);
        const ok = a.status === 400 && a.headers['x-relay-error'] === 'fd-reserved-param' && a.headers['access-control-allow-origin'] === '*' && wd.calls.length === 0 && wd.store.size === 0;
        if (!ok) bad.push(`${spelling}: ${a.status}/${a.headers['x-relay-error'] || '-'}/acao=${a.headers['access-control-allow-origin'] || '-'}, ${wd.calls.length} subrequests, ${wd.store.size} entries stored`);
    }
    check(`${fn}/reserved`, bad.length === 0, `a URL carrying the marker was not refused: ${bad.join('; ')}`);
}

// The rest are asserted on relayFetch only: they are behaviour this change leaves alone, held so that it stays alone.
{
    const wd = makeWorld(SEP, { rawExtra: { 'x-requests-remaining': '12', 'x-requests-used': '3' } });
    const a = await call('relayFetch', wd, SEP, VENDOR);
    const h = a.headers;
    check('relayFetch/ttl-headers',
        h['cache-control'] === `public, max-age=${TTL}` && h['x-cache-ttl'] === String(TTL) && h['x-field-proxy'] === 'relay-fd' && h['content-type'] === 'application/json'
            && h['access-control-allow-methods'] === 'GET, POST, OPTIONS' && h['x-requests-remaining'] === '12' && h['x-requests-used'] === '3',
        `the built answer's headers were ${JSON.stringify(h)}`);
}
{
    const wd = makeWorld(SEP, { upstreamStatus: 429 });
    const a1 = await call('relayFetch', wd, SEP, VENDOR);
    const a2 = await call('relayFetch', wd, SEP, VENDOR);
    check('relayFetch/err-429',
        [a1, a2].every((a) => a.status === 429 && a.headers['x-relay-error'] === 'fd-429' && a.headers['access-control-allow-origin'] === '*') && wd.store.size === 0 && wd.calls.length === 2,
        `answers ${[a1, a2].map((a) => a.status + '/' + a.headers['x-relay-error']).join(' ')}, ${wd.store.size} entries stored, ${wd.calls.length} subrequests`);
}
{
    const wd = makeWorld(SEP, { upstreamThrows: true });
    const a = await call('relayFetch', wd, SEP, VENDOR);
    check('relayFetch/err-network', a.status === 502 && a.headers['x-relay-error'] === 'fd-network' && a.headers['access-control-allow-origin'] === '*' && wd.store.size === 0,
        `answer ${a.status}/${a.headers['x-relay-error']}, ${wd.store.size} entries stored`);
}
// Two URLs that differ in one part each must keep two entries: a key that drops the part would serve the second URL the first one's answer.
for (const [kind, other] of [['inject-path', URLS.path], ['inject-query', URLS.query], ['inject-host', URLS.host]]) {
    const wd = makeWorld(SEP);
    await call('relayFetch', wd, SEP, URLS.a);
    await call('relayFetch', wd, SEP, other);
    check(`relayFetch/${kind}`, wd.store.size === 2 && wd.vendorCalls === 2, `${wd.store.size} entries for 2 URLs that differ in one part; the vendor was asked ${wd.vendorCalls} times`);
}

const failed = results.filter((r) => !r.ok);
for (const r of results) if (!r.ok) console.log(`FAIL ${r.id}: ${r.detail}`); else if (VERBOSE) console.log(`PASS ${r.id}`);
console.log(`coverage: checked ${results.length} assertions, each made where a single change to the helper can fail it: up to 5 worlds x 3 calls on each of 2 functions, the key format on both, the refusal of a URL that carries the marker (4 spellings) on both, and on relayFetch the built answer, two error answers and three injectivity pairs; the platform is a MODEL, not the real cache`);
console.log(`${results.length - failed.length} of ${results.length} PASS`);
if (JSON_OUT) console.log(JSON.stringify({ total: results.length, failed: failed.map((r) => r.id), ids: results.map((r) => r.id) }));
process.exit(failed.length ? 1 : 0);
