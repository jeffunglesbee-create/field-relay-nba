// src/cache-helpers.js
// Shared response-caching helper via the Workers Cache API (caches.default).
// Extracted from src/index.js (CC-CMD-2026-07-08-afl-kali-relayfetch-fix) —
// a separate concern from budget-helpers.js's KV-based quota counting, per
// this codebase's one-file-one-concern convention.
//
// Uses caches.default directly rather than fetch()'s cf:{} shorthand
// because the cache key (relayCacheKey(targetUrl), below) never
// includes request headers, including Authorization. Cloudflare does not
// cache responses to requests carrying an Authorization header by default
// when using fetch()'s cf:{} shorthand, and cacheEverything does not
// override this — confirmed live (CC-CMD-2026-07-08-afl-kali-cache-audit)
// via CF-Cache-Status: BYPASS on every request to an authenticated Kali
// endpoint despite cf:{cacheTtl,cacheEverything} being present. relayFetch
// sidesteps this by keying the cache on the target URL alone (plus the fixed
// marker described below); the Authorization header is only ever sent on the
// single upstream fetch that happens on a genuine cache miss, never touching
// the cache key itself.

// Kept in sync with index.js's own CORS constant by convention (same
// pattern already used in wp-resolver.js for its own header constants) —
// not imported, to avoid a circular dependency risk as this module grows.
const CORS = {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Expose-Headers': 'X-JQ-Score, X-JQ-Retries, X-JQ-Layers, X-FIELD-Proxy',
};

// WHAT THE ANSWER IS STORED UNDER (2026-12-04, docs/CC-CMD-2026-12-04-relayfetch-cache-key.md).
// relayFetch and relayFetchAwaited store the answer THEY BUILT under relayCacheKey(targetUrl): the target URL plus a
// fixed marker query parameter, never the bare target URL. The upstream fetch still asks `targetUrl` exactly, with
// cf:{cacheTtl, cacheEverything}, and Cloudflare documents caches.default as "the same cache shared with `fetch`
// requests" (developers.cloudflare.com/workers/reference/how-the-cache-works, read 2026-12-04), so an entry under the
// bare target URL can be the vendor's own answer, with the vendor's headers, in place of the one built below.
// OBSERVED, NOT EXPLAINED. jubilant-bassoon layer-suites-probe run 47261068445 (2026-12-04, the deployed page in a real
// browser): 13 GET /fd/matches requests were seen across the run's two page probes, 9 got an outcome and all 9 were
// refused by the browser (net::ERR_FAILED, corsError AllowOriginMismatch, failedParameter http://localhost; status 200 on
// the wire, cf-cache-status HIT, colo IAD in every cf-ray, age 4, 9, 14, 19, 24 and 41 in the dom probe and 47, 58 and 5 in
// the attribution probe); the other 4 recorded no outcome. Each answer carried `access-control-allow-origin: http://localhost`
// and `access-control-allow-methods: GET`, which no line of src/*.js sets (grep -a, 2026-12-04), and neither X-FIELD-Proxy
// nor X-Cache-TTL, which this file sets on every answer it builds. The only line below that returns an answer this file did
// not build is `return response` after cache.match, and an answer the upstream fetch left there would be the vendor's own.
// The same run's three plain GETs from Node read an answer with an ACAO of http://localhost, a cf-cache-status HIT and no
// X-FIELD-Proxy. The deployed relay probe (scripts/fd-cors-lifecycle-probe.mjs, runs 47266337249 from SJC and 47268889935
// from SEA) saw 22 of 22 hits built by this file. Which mechanism puts the vendor's answer under that key at IAD and not at
// SJC or SEA is NOT PROVEN. The two candidates: the platform's fill landing after this file's put, and this file's put having no effect
// while match still sees the platform's fill (the July 2026 finding in relayFetchKV's comment below, and the R2 Cache API
// page's "will have no impact" for *.workers.dev). A key that nothing but this file writes under cannot return the
// vendor's answer whichever one it is, and the marker never goes upstream.
const RELAY_KEY_MARK = '__field_relay_key';
function relayCacheKey(targetUrl) {
    const u = new URL(targetUrl);
    u.search = u.search === '' ? `?${RELAY_KEY_MARK}=1` : `${u.search}&${RELAY_KEY_MARK}=1`;
    return new Request(u.toString(), { method: 'GET' });
}

// RESERVED INPUT. /fd, /nhl, /atp, /bdl, /espn-gambit and /espn-summary build the vendor URL as `${BASE}${path}${url.search}` (src/index.js, read 2026-12-04), so a
// client chooses part of the query the vendor is asked. A client that sent `...&__field_relay_key=1` would make the platform's fill for ITS request land under a URL
// that is the relay key of the request without the marker: the aliasing relayCacheKey removes, back on demand, for one TTL on one key. A vendor URL that already
// carries the marker (in any spelling URLSearchParams decodes to its name) is refused before anything is read, fetched or stored.
function carriesRelayKeyMark(targetUrl) {
    return new URL(targetUrl).searchParams.has(RELAY_KEY_MARK);
}
function reservedParamResponse(source) {
    return new Response(`${source}: the query parameter ${RELAY_KEY_MARK} is reserved`, { status: 400, headers: { 'X-RELAY-Error': `${source}-reserved-param`, ...CORS } });
}

export async function relayFetch(targetUrl, headers, ttl, source, ctx) {
    if (carriesRelayKeyMark(targetUrl)) return reservedParamResponse(source);
    const cache    = caches.default;
    const cacheKey = relayCacheKey(targetUrl);
    let   response = await cache.match(cacheKey);
    if (response) return response;
    let upstream;
    try {
        upstream = await fetch(targetUrl, { headers, cf: { cacheTtl: ttl, cacheEverything: true } });
    } catch (err) {
        return new Response(`${source} network error: ${err.message}`, { status: 502, headers: { 'X-RELAY-Error': `${source}-network`, ...CORS } });
    }
    if (!upstream.ok) {
        return new Response(`${source} returned ${upstream.status}`, { status: upstream.status, headers: { 'X-RELAY-Error': `${source}-${upstream.status}`, ...CORS } });
    }
    response = new Response(upstream.body, {
        status: 200,
        headers: {
            'Content-Type':               'application/json',
            ...CORS,
            'Cache-Control':              `public, max-age=${ttl}`,
            'X-FIELD-Proxy':              `relay-${source}`,
            'X-Cache-TTL':                String(ttl),
            // Forward quota headers from upstream where present
            ...(upstream.headers.get('x-requests-remaining') !== null
                ? {'X-Requests-Remaining': upstream.headers.get('x-requests-remaining')}
                : {}),
            ...(upstream.headers.get('x-requests-used') !== null
                ? {'X-Requests-Used': upstream.headers.get('x-requests-used')}
                : {}),
        }
    });
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
}

// relayFetchAwaited: same caching strategy as relayFetch (caches.default,
// URL-only cache key -- sidesteps the Authorization-header cache
// restriction the same way), for callers with no ExecutionContext to hand
// it. Confirmed live (CC-CMD-2026-07-08-afl-kali-relayfetch-fix probe):
// UserDO's constructor is (state, env) only -- no ctx, no ctx.waitUntil
// equivalent, and no existing precedent anywhere in this codebase for
// Cache API usage from inside a Durable Object. A directly-awaited
// cache.put() is correct here, not a shortcut: a DO's fetch() handler
// doesn't return until its whole async chain completes anyway (unlike the
// stateless Worker, where waitUntil exists specifically to extend
// execution past an already-sent response) -- there is no early return
// this would need to survive past.
// timeoutMs is optional (default 5000ms, matching every other fetch call in
// wp-resolver.js, this function's only caller today) -- relayFetch itself
// takes no timeout param and is left untouched (none of its 24 existing
// Worker-side callers pass one either, and none did before this CC-CMD),
// but relayFetchAwaited's one caller (resolveWinProbability's AFL branch)
// already had a 5s AbortSignal.timeout on this exact call before this
// refactor; dropping it here would be a real regression, not a cleanup.
export async function relayFetchAwaited(targetUrl, headers, ttl, source, timeoutMs = 5000) {
    if (carriesRelayKeyMark(targetUrl)) return reservedParamResponse(source);
    const cache    = caches.default;
    const cacheKey = relayCacheKey(targetUrl);
    let   response = await cache.match(cacheKey);
    if (response) return response;
    let upstream;
    try {
        upstream = await fetch(targetUrl, { headers, cf: { cacheTtl: ttl, cacheEverything: true }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
        return new Response(`${source} network error: ${err.message}`, { status: 502, headers: { 'X-RELAY-Error': `${source}-network`, ...CORS } });
    }
    if (!upstream.ok) {
        return new Response(`${source} returned ${upstream.status}`, { status: upstream.status, headers: { 'X-RELAY-Error': `${source}-${upstream.status}`, ...CORS } });
    }
    response = new Response(upstream.body, {
        status: 200,
        headers: {
            'Content-Type':               'application/json',
            ...CORS,
            'Cache-Control':              `public, max-age=${ttl}`,
            'X-FIELD-Proxy':              `relay-${source}`,
            'X-Cache-TTL':                String(ttl),
            ...(upstream.headers.get('x-requests-remaining') !== null
                ? {'X-Requests-Remaining': upstream.headers.get('x-requests-remaining')}
                : {}),
            ...(upstream.headers.get('x-requests-used') !== null
                ? {'X-Requests-Used': upstream.headers.get('x-requests-used')}
                : {}),
        }
    });
    await cache.put(cacheKey, response.clone());
    return response;
}

// True when the text parses as JSON. relayFetchKV serves every body as application/json, so it stores only these.
function isJsonBody(text) {
    try { JSON.parse(text); return true; } catch { return false; }
}

// relayFetchKV: KV-backed alternative to relayFetch/relayFetchAwaited, for
// Workers with no custom domain. The Cache API (caches.default) is
// documented by Cloudflare as functional only on Workers attached to a
// custom domain -- confirmed live via wrangler tail
// (CC-CMD-2026-07-08-afl-kali-relayfetch-fix follow-up): cache.put()
// resolved without error on every request, but cache.match() never hit the
// same key seconds later, because field-relay-nba has no [[routes]] or
// custom domain in wrangler.toml, only the *.workers.dev subdomain. KV
// namespaces are not zone-scoped -- they work identically regardless of
// which domain the Worker is invoked through, sidestepping the restriction
// entirely.
//
// Takes a KV namespace binding directly (not env), matching this
// codebase's one-namespace-per-concern convention -- field-kali-cache
// (binding KALI_CACHE) is dedicated to this, distinct from
// FIELD_JOURNALISM's prose-only contract (ADR-002 Rule A).
//
// No ExecutionContext needed at all (unlike relayFetch's ctx.waitUntil) --
// kv.put() works identically from the stateless Worker and from inside a
// Durable Object (UserDO), so this one function covers both this
// module's two Kali call sites without a ctx-vs-no-ctx split.
//
// timeoutMs defaults to null (no timeout) to match relayFetch's original,
// timeout-free behavior for buildAFLJournalismContext's call. Callers that
// need a timeout (resolveWinProbability's AFL branch, which had a 5s
// AbortSignal.timeout via relayFetchAwaited before this) pass it explicitly.
export async function relayFetchKV(targetUrl, headers, ttl, source, kv, timeoutMs = null) {
    const cacheKey = targetUrl;
    const notJsonKey = `not-json:${targetUrl}`;
    const cached   = await kv.get(cacheKey);
    if (cached !== null) {
        return new Response(cached, {
            status: 200,
            headers: { 'Content-Type': 'application/json', ...CORS, 'X-FIELD-Proxy': `relay-${source}-kv` }
        });
    }
    // A host that answered 200 with something that is not JSON is not asked again for `ttl` seconds: the
    // refusal below stores a marker (not the body) under notJsonKey. Without it every request made one more
    // Bearer-carrying call to a host that is not going to answer; before the guard the stored page did this by
    // accident, for exactly `ttl`. The marker expires with the same ttl, so a host that comes back is asked again.
    if (await kv.get(notJsonKey) !== null) {
        return new Response(`${source} returned a non-JSON body`, { status: 502, headers: { 'X-RELAY-Error': `${source}-not-json`, ...CORS } });
    }
    let upstream;
    try {
        upstream = await fetch(targetUrl, {
            headers,
            ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
        });
    } catch (err) {
        return new Response(`${source} network error: ${err.message}`, { status: 502, headers: { 'X-RELAY-Error': `${source}-network`, ...CORS } });
    }
    if (!upstream.ok) {
        return new Response(`${source} returned ${upstream.status}`, { status: upstream.status, headers: { 'X-RELAY-Error': `${source}-${upstream.status}`, ...CORS } });
    }
    const bodyText = await upstream.text();
    // A 2xx is not a promise of JSON, and every hit above is served as application/json.
    // Kali's author shut the API down on 2026-09-23; its host now answers these URLs with
    // a 5818-byte HTML holding page, HTTP 200 (runner probe 2026-11-22). Storing that would
    // replay it as JSON for `ttl` seconds. The body is not stored, a marker is (see notJsonKey),
    // and the caller sees a non-ok answer: the same outcome as its caught parse failure today,
    // and the same one upstream call per ttl the stored page gave by accident.
    // docs/CC-CMD-2026-11-22-kali-shut-down.md.
    if (!isJsonBody(bodyText)) {
        console.warn(`[relayFetchKV] ${source} answered ${upstream.status} with a body that is not JSON (${bodyText.length} chars); not stored, marked for ${ttl}s`);
        await kv.put(notJsonKey, '1', { expirationTtl: ttl });
        return new Response(`${source} returned a non-JSON body`, { status: 502, headers: { 'X-RELAY-Error': `${source}-not-json`, ...CORS } });
    }
    await kv.put(cacheKey, bodyText, { expirationTtl: ttl });
    return new Response(bodyText, {
        status: 200,
        headers: {
            'Content-Type':               'application/json',
            ...CORS,
            'Cache-Control':              `public, max-age=${ttl}`,
            'X-FIELD-Proxy':              `relay-${source}`,
            'X-Cache-TTL':                String(ttl),
            ...(upstream.headers.get('x-requests-remaining') !== null
                ? {'X-Requests-Remaining': upstream.headers.get('x-requests-remaining')}
                : {}),
            ...(upstream.headers.get('x-requests-used') !== null
                ? {'X-Requests-Used': upstream.headers.get('x-requests-used')}
                : {}),
        }
    });
}
