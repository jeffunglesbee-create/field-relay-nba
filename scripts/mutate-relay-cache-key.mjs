#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-relay-cache-key.mjs (docs/CC-CMD-2026-12-04-relayfetch-cache-key.md).
 *
 * A check that has only ever passed has proven nothing, so each mutant here breaks src/cache-helpers.js in ONE place, on a COPY (the source is never written), and the check must go red on
 * exactly the assertions the mechanism says it must.
 *
 *   - The anchor of every mutant is asserted to occur exactly once in the source and the result is asserted to differ from it. Either failing ABORTS the run (exit 2): a mutant that was not
 *     applied leaves the source clean, and a check that passes on a clean source would read as NOT CAUGHT, or worse as caught.
 *   - Each mutant DECLARES the assertion ids that must fail. They were derived from what the changed line does to each world in the check, and written before the first run. The failing set
 *     must EQUAL the declared one: a declared id that passed is an assertion that cannot see its target; an undeclared id that failed is a mechanism not understood. Either is exit 1, and
 *     the declaration is investigated, never edited to fit.
 *   - Every assertion in the check must be failed by at least one mutant, or it does not belong in the check.
 *   - The control (the unmodified source) must pass every assertion.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const SRC = 'src/cache-helpers.js';
const orig = fs.readFileSync(SRC, 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-cache-key-'));
const target = path.join(dir, 'cache-helpers.js');
const RF = 'relayFetch';
const RA = 'relayFetchAwaited';
const W5 = ['sep', 'relay-wins', 'raw-wins', 'put-noop', 'no-fill'];
const ids = (fn, worlds, kinds) => worlds.flatMap((w) => kinds.map((k) => `${fn}/${w}/${k}`));
const FORMATS = [`${RF}/format-q`, `${RF}/format-noq`, `${RA}/format-q`, `${RA}/format-noq`];

// Anchors: exact text of the source, each unique. The multi-line ones are made unique by a comment or a signature that occurs once.
const RF_SIG = 'export async function relayFetch(targetUrl, headers, ttl, source, ctx) {\n';
const RA_SIG = 'export async function relayFetchAwaited(targetUrl, headers, ttl, source, timeoutMs = 5000) {\n';
const REFUSE = '    if (carriesRelayKeyMark(targetUrl)) return reservedParamResponse(source);\n';
const KEY_LINES = '    const cache    = caches.default;\n    const cacheKey = relayCacheKey(targetUrl);';
const RF_KEY = RF_SIG + REFUSE + KEY_LINES;
const RA_KEY = RA_SIG + REFUSE + KEY_LINES;
const RF_MATCH = `${RF_KEY}\n    let   response = await cache.match(cacheKey);`;
const DETECT = 'return new URL(targetUrl).searchParams.has(RELAY_KEY_MARK);';
const REFUSAL = "{ status: 400, headers: { 'X-RELAY-Error': `${source}-reserved-param`, ...CORS } }";
const SEARCH = "    u.search = u.search === '' ? `?${RELAY_KEY_MARK}=1` : `${u.search}&${RELAY_KEY_MARK}=1`;";
const JOINER = '`${u.search}&${RELAY_KEY_MARK}=1`';
const RETURN_REQ = "    return new Request(u.toString(), { method: 'GET' });";
const FETCH_RF = 'upstream = await fetch(targetUrl, { headers, cf: { cacheTtl: ttl, cacheEverything: true } });';
const FETCH_RA = 'upstream = await fetch(targetUrl, { headers, cf: { cacheTtl: ttl, cacheEverything: true }, signal: AbortSignal.timeout(timeoutMs) });';
const PUT_RF = '    ctx.waitUntil(cache.put(cacheKey, response.clone()));\n';
const TAIL = "            'X-Cache-TTL':                String(ttl),\n            // Forward quota headers from upstream where present";
const STAMP = "            'X-FIELD-Proxy':              `relay-${source}`,\n";
const CORS_LINE = '            ...CORS,\n';
const CACHE_CONTROL = "            'Cache-Control':              `public, max-age=${ttl}`,\n";
const BODY_HEAD = "    response = new Response(upstream.body, {\n        status: 200,\n        headers: {\n            'Content-Type':               'application/json',\n";
const NONOK_RF = FETCH_RF + '\n    } catch (err) {\n        return new Response(`${source} network error: ${err.message}`, { status: 502, headers: { \'X-RELAY-Error\': `${source}-network`, ...CORS } });\n    }\n    if (!upstream.ok) {';
const NET_TAIL = '\n    } catch (err) {\n        return new Response(`${source} network error: ${err.message}`, { status: 502,';

const M1 = [...ids(RF, ['raw-wins', 'put-noop'], ['stamp', 'cors']), ...ids(RF, ['sep', 'relay-wins', 'no-fill'], ['disjoint']), `${RF}/format-q`, `${RF}/format-noq`];
const M2 = [...ids(RA, ['raw-wins', 'put-noop'], ['stamp', 'cors']), ...ids(RA, ['sep', 'relay-wins', 'no-fill'], ['disjoint']), `${RA}/format-q`, `${RA}/format-noq`];

const MUTANTS = [
    // The old behaviour, one function at a time and then the helper itself: the key is the bare vendor URL again.
    { id: 'M1', what: 'relayFetch keys by the bare URL again', anchor: RF_KEY, replace: RF_KEY.replace('relayCacheKey(targetUrl)', "new Request(targetUrl, { method: 'GET' })"), declared: M1 },
    { id: 'M2', what: 'relayFetchAwaited keys by the bare URL again', anchor: RA_KEY, replace: RA_KEY.replace('relayCacheKey(targetUrl)', "new Request(targetUrl, { method: 'GET' })"), declared: M2 },
    { id: 'M3', what: 'the helper never adds the marker', anchor: SEARCH, replace: '', declared: [...M1, ...M2] },
    // The key's shape.
    { id: 'M5', what: 'the marker joins a query with ? instead of &', anchor: JOINER, replace: '`${u.search}?${RELAY_KEY_MARK}=1`', declared: [`${RF}/format-q`, `${RA}/format-q`] },
    { id: 'M16a', what: 'the key drops the vendor URL\'s query', anchor: SEARCH, replace: '    u.search = `?${RELAY_KEY_MARK}=1`;', declared: [`${RF}/inject-query`, `${RF}/format-q`, `${RA}/format-q`] },
    { id: 'M16b', what: 'the key drops the vendor URL\'s path', anchor: RETURN_REQ, replace: "    return new Request(u.origin + u.search, { method: 'GET' });", declared: [`${RF}/inject-path`, ...FORMATS] },
    { id: 'M16c', what: 'the key drops the vendor URL\'s host', anchor: RETURN_REQ, replace: "    return new Request('https://relay.invalid' + u.pathname + u.search, { method: 'GET' });", declared: [`${RF}/inject-host`, ...FORMATS] },
    // The upstream call.
    { id: 'M6', what: 'relayFetch asks the vendor for the MARKED url', anchor: FETCH_RF, replace: FETCH_RF.replace('fetch(targetUrl,', 'fetch(cacheKey.url,'), declared: [...ids(RF, W5, ['upstream']), ...ids(RF, ['raw-wins', 'put-noop'], ['stamp', 'cors'])] },
    { id: 'M7', what: 'relayFetch drops the cf options from the upstream call', anchor: FETCH_RF, replace: 'upstream = await fetch(targetUrl, { headers });', declared: [...ids(RF, W5, ['upstream']), `${RF}/put-noop/quota`] },
    { id: 'M14', what: 'relayFetchAwaited drops its timeout signal', anchor: FETCH_RA, replace: FETCH_RF, declared: ids(RA, W5, ['upstream']) },
    // The cache's read and write.
    { id: 'M8', what: 'relayFetch never stores its answer', anchor: PUT_RF, replace: '', declared: [...ids(RF, ['sep', 'relay-wins', 'raw-wins', 'no-fill'], ['cached']), `${RF}/no-fill/quota`, `${RF}/inject-path`, `${RF}/inject-query`, `${RF}/inject-host`, `${RF}/format-q`, `${RF}/format-noq`] },
    { id: 'M9', what: 'relayFetch reads under the bare URL and stores under the marked one', anchor: RF_MATCH, replace: RF_MATCH.replace('cache.match(cacheKey)', "cache.match(new Request(targetUrl, { method: 'GET' }))"), declared: [`${RF}/sep/cached`, ...ids(RF, ['relay-wins', 'raw-wins', 'put-noop'], ['stamp', 'cors']), `${RF}/no-fill/cached`, `${RF}/no-fill/quota`] },
    // The answer the helper builds, and the answers it will not store.
    { id: 'M10', what: 'relayFetch\'s built answer loses X-FIELD-Proxy', anchor: STAMP + TAIL, replace: TAIL, declared: [...ids(RF, W5, ['stamp']), `${RF}/ttl-headers`] },
    { id: 'M11', what: 'relayFetch\'s built answer loses CORS', anchor: CORS_LINE + CACHE_CONTROL + STAMP + TAIL, replace: CACHE_CONTROL + STAMP + TAIL, declared: [...ids(RF, W5, ['cors']), `${RF}/ttl-headers`] },
    { id: 'M15', what: 'relayFetch\'s built answer carries another body', anchor: BODY_HEAD + CORS_LINE + CACHE_CONTROL + STAMP + TAIL, replace: BODY_HEAD.replace('upstream.body', "'{}'") + CORS_LINE + CACHE_CONTROL + STAMP + TAIL, declared: ids(RF, W5, ['body']) },
    { id: 'M12', what: 'relayFetch treats a vendor error as an answer', anchor: NONOK_RF, replace: NONOK_RF.replace('if (!upstream.ok) {', 'if (false) {'), declared: [`${RF}/err-429`] },
    { id: 'M13', what: 'relayFetch answers a network error with 500', anchor: FETCH_RF + NET_TAIL, replace: FETCH_RF + NET_TAIL.replace('status: 502,', 'status: 500,'), declared: [`${RF}/err-network`] },
    // The marker is a reserved query parameter (six routes forward the client's own query): a URL that carries it is refused before anything is read, fetched or stored. Added after the first run of
    // this harness, when a premise check found the marker forgeable by a client (docs/CC-CMD-2026-12-04-relayfetch-cache-key.md); the first run's file is kept beside the second.
    { id: 'M17', what: 'relayFetch no longer refuses a URL that carries the marker', anchor: RF_SIG + REFUSE, replace: RF_SIG, declared: [`${RF}/reserved`] },
    { id: 'M18', what: 'relayFetchAwaited no longer refuses a URL that carries the marker', anchor: RA_SIG + REFUSE, replace: RA_SIG, declared: [`${RA}/reserved`] },
    { id: 'M19', what: 'the refusal recognises the marker only as the last parameter', anchor: DETECT, replace: 'return targetUrl.endsWith(`&${RELAY_KEY_MARK}=1`);', declared: [`${RF}/reserved`, `${RA}/reserved`] },
    { id: 'M20', what: 'the refusal answers 200', anchor: REFUSAL, replace: REFUSAL.replace('status: 400', 'status: 200'), declared: [`${RF}/reserved`, `${RA}/reserved`] },
    { id: 'M21', what: 'the refusal answers without CORS', anchor: REFUSAL, replace: REFUSAL.replace(', ...CORS', ''), declared: [`${RF}/reserved`, `${RA}/reserved`] },
];
function abort(msg) { console.error(`ABORT: ${msg}`); process.exit(2); }
function runCheck(text) {
    fs.writeFileSync(target, text);
    const r = spawnSync(process.execPath, ['scripts/check-relay-cache-key.mjs', '--json'], { encoding: 'utf8', env: { ...process.env, CACHE_HELPERS_MODULE: target }, timeout: 120000 });
    const lines = String(r.stdout || '').trim().split('\n');
    let j = null;
    try { j = JSON.parse(lines[lines.length - 1]); } catch { /* reported below */ }
    return { status: r.status, j, stderr: String(r.stderr || '').slice(0, 300) };
}

const control = runCheck(orig);
if (!control.j) abort(`the control run printed no result (exit ${control.status}): ${control.stderr}`);
if (control.j.failed.length !== 0 || control.status !== 0) abort(`the control (unmodified source) fails ${control.j.failed.length} of ${control.j.total}: ${control.j.failed.slice(0, 5).join(', ')}`);
const ALL = new Set(control.j.ids);
console.log(`control: ${control.j.total} of ${control.j.total} PASS on the unmodified source`);

let mismatches = 0;
let matched = 0;
const killed = new Set();
for (const m of MUTANTS) {
    const n = orig.split(m.anchor).length - 1;
    if (n !== 1) abort(`${m.id}: the anchor occurs ${n} times, not once`);
    const mutated = orig.replace(m.anchor, () => m.replace);
    if (mutated === orig) abort(`${m.id}: the mutation was not applied (the result equals the source)`);
    for (const id of m.declared) if (!ALL.has(id)) abort(`${m.id}: declares an assertion the check does not have: ${id}`);
    const r = runCheck(mutated);
    if (!r.j) abort(`${m.id}: the check printed no result (exit ${r.status}): ${r.stderr}`);
    const actual = new Set(r.j.failed);
    const declared = new Set(m.declared);
    const missing = [...declared].filter((x) => !actual.has(x));
    const extra = [...actual].filter((x) => !declared.has(x));
    for (const x of actual) killed.add(x);
    if (missing.length || extra.length) {
        mismatches++;
        console.log(`MISMATCH ${m.id} (${m.what}): declared ${declared.size}, failed ${actual.size}`);
        if (missing.length) console.log(`   declared but PASSED: ${missing.join(', ')}`);
        if (extra.length) console.log(`   failed but NOT declared: ${extra.join(', ')}`);
    } else {
        matched++;
        console.log(`MATCH    ${m.id} (${m.what}): ${actual.size} assertion(s) failed, exactly the declared set`);
    }
}
const unkilled = [...ALL].filter((x) => !killed.has(x));
if (unkilled.length) { mismatches++; console.log(`UNKILLED: no mutant fails ${unkilled.length} assertion(s), so they do not belong in the check: ${unkilled.join(', ')}`); }
console.log(`coverage: ${MUTANTS.length} mutants applied (each anchor unique, each result different from the source); ${killed.size} of ${ALL.size} assertions are failed by at least one mutant`);
console.log(`mutate-relay-cache-key: ${matched} of ${MUTANTS.length} mutants matched their declared failing set exactly${unkilled.length ? '; unkilled assertions above' : ''}`);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(mismatches ? 1 : 0);
