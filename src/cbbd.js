// src/cbbd.js -- the keyed, cached, rate-limited read of api.collegebasketballdata.com (CBBD), and the college-basketball board's values built from it. The relay serves no /cbbd/<path> route:
// it was deleted on 2026-12-12 on the owner's direct order, and a request to /cbbd/* now reaches the /nba/* catch-all at the end of the fetch handler: 403, `Path not allowed`,
// X-RELAY-Error: path-not-whitelisted. What stays is private: cbbdServe() is called in-process by cbbdFetch (below) and by src/cfbd.js, and answers the board's small, purpose-built values.
//
// WHY THERE IS NO ROUTE. The vendor's Terms of Use (effective 2026-08-12, https://collegebasketballdata.com/terms) say, in section 2, "You may not give third parties direct or programmatic access to your key or to
// stored raw API responses", and, in section 5, that you may not "operate a raw feed, public database mirror, proxy, substitute API, or substantially equivalent data service" or "give customers direct or
// programmatic access to stored raw API responses". The route returned the vendor's stored answers as sent: committed public on 2026-12-02 (985c226ea), gated to the admin bearer (FIELD_MCP_SECRET) the same day (b0b8db76f). Whether
// either form broke the Terms is for human review (Rule 45); the owner's reading, recorded as theirs in docs/CC-CMD-2026-12-02-cbb-client-step-2.md, is that section 4 allows private server-side caching and
// normalisation, and displaying "reasonable portions of factual API Data as part of a larger product", which is what the board does. The owner ordered the route removed on 2026-12-12; the cache, the limiter and
// the board's values were kept.
//
// The owner added the CBBD key as the GitHub secret CBBD_API_KEY on 2026-12-02 and asked for a /cbbd proxy that mirrors
// the relay's other vendor routes (a path prefix, a vendor base, a Bearer key from env); that proxy is the route deleted on 2026-12-12 (see the top of this file), and what follows describes the path the board still
// takes through the same code. It departs from the relay's other vendor routes in the places
// listed below, each because of something found the same day. The cloud sandbox reaches neither CBBD nor ESPN, so what was MEASURED is a
// runner's (outbox/cbb-source-probe-*.json); what an adversarial review found by running the real worker over stubs is said to be that,
// and what is INHERITED from an earlier session is said to be that.
//
//   1. THE CACHE IS KV, NOT caches.default. The other vendor routes go through relayFetch, which caches with caches.default; this Worker
//      has no custom domain and no [[routes]] (wrangler.toml), and the Cache API does not hit on *.workers.dev
//      (src/cache-helpers.js, header of relayFetchKV, "confirmed live 2026-07-08" on another route; wrangler.toml, the
//      KALI_CACHE comment). That premise is INHERITED: nothing on 2026-12-02 measured it, for those routes or /cbbd, and /cbbd does not depend on it
//      being true, because it uses KV. A fetch() carrying an Authorization header is not edge-cached either (same source). If the premise holds, their "cache" is a
//      no-op. CBBD allows 75,000 calls (below), so here
//      every request would have been a metered call. The body is kept in KV (binding KALI_CACHE, the one the Kali read
//      uses) and a hit says so: X-FIELD-Proxy: relay-cbbd-kv (a read from the vendor says relay-cbbd). That header is
//      the proof the cache works.
//
//   2. THE KV READ AND WRITE ARE THIS FILE'S, NOT relayFetchKV'S. relayFetchKV keeps only the vendor fetch() inside its
//      try/catch. Reproduced over stubs, 2026-12-02: a failed kv.put, a kv.get that rejects, or a body that fails mid-read
//      (a 20 s timeout that fires after the headers, 1.3 MB for /teams) is an uncaught exception, so the client gets the
//      platform's 500 with no CORS header, the answer the route just paid for is thrown away, and the next request buys
//      again (a stub with KV's one-write-per-second-per-key rule threw for the concurrent requests behind the first; the rule is documented, its effect here is a stub's, not measured). It also puts
//      err.message in the response. Here: a cache that cannot be READ is a 503 and the vendor is not asked (a KV outage
//      must not turn every request into a metered call); a cache that cannot be WRITTEN still serves the answer, marked
//      X-FIELD-Cache: put-failed; nothing a vendor or a thrown error says is ever put in a response.
//
//   3. THE PATHS AND PARAMETERS ARE AN ALLOW-LIST, AND THE PARAMETERS ARE FEW ON PURPOSE. The account is Tier 3 with
//      75,000 calls a month in ONE pool shared with CFBD (/info 2026-12-02: sharedPool true, products cfb+cbb, 0 used;
//      the vendor's docs, same day: a free key is 1,000). The route is public (CORS *), so a free-form query string is a
//      way for anyone to spend the owner's pool one distinct URL at a time. The only parameter accepted is `season`,
//      range-checked, so the number of DISTINCT upstream URLs is finite and small, and worstCaseMonthlyCalls() below is
//      the ceiling that implies, computed from this table and asserted by scripts/check-cbbd-proxy.mjs. `team=` and
//      `conference=` are refused: a client can filter the array it gets back (/ratings/adjusted is 365 rows, 68 KB).
//      WHAT THAT CEILING IS NOT: it holds for requests that do not overlap. Requests that arrive while a URL is cold each
//      call the vendor: sharing one pending fetch between requests is not something to build blind (the platform refuses a
//      request the use of I/O another request started, "Cannot perform I/O on behalf of a different request"; not exercised
//      here, there is no workerd in this sandbox), and KV has no compare-and-set. Measured on a stub, 2026-12-02:
//      20 concurrent cold requests made 20 vendor calls, and a review's run of 50 made 50 (scripts/check-cbbd-proxy.mjs Q3 pins the 20, so a change that
//      fixes it has to say so; Q3b pins what the limiter does to the same burst). A flood is bounded by the LIMITER, not by this table: since 2026-12-02 the CBBD_RATE
//      binding (wrangler.toml, added on the owner's delegation) is CONFIGURED at 5 vendor reads of one URL per 10 s per Cloudflare location, and cbbdServe fails closed without it.
//      MEASURED on the deployed Worker (2026-12-02, outbox/cbbd-limiter-verify-20261202T133051Z.json): 30 simultaneous cold reads of one URL from one runner, location SEA, reached the
//      vendor 23 times and were refused 7 times. So the binding refuses, with the documented shape, but it does NOT hold a concurrent burst to 5: the platform calls its counts approximate
//      and per location, and a storm spread over many locations is bounded per location, not in total. A partial mitigation, not a cap. A WAF rule does not reach a workers.dev hostname,
//      which is why the limit is in the Worker; sharing one pending fetch between requests (the real fix) needs a Durable Object, which is a wrangler.toml migration and the owner's to approve.
//      Failures are remembered too, for a time that depends on what they mean (refusalTtl): a client error about the URL (400, 404, 410, 422) for the route's own TTL, so it
//      is bounded like an answer; 401 and 403 (the key or the tier, which the owner can fix) for 5 minutes; 429 only when the vendor says the monthly quota is exhausted (its docs say pause) for 10 minutes, any other 429 for 60 s; a
//      5xx, a redirect, a non-JSON body, a vendor that does not answer and a body that fails mid-read for 60 s (KV's floor). So the table's ceiling holds for URLs the vendor
//      answers or refuses for good. It is NOT a ceiling for a URL that keeps failing for a short-lived reason (at most one call a minute for that URL), and whether the vendor
//      meters a non-2xx answer is UNMEASURED: all 17 vendor responses the probe saw were 200. One more hole, said plainly: a cache that cannot be WRITTEN re-buys on every
//      request until it can (the answer is served, X-FIELD-Cache: put-failed, and nothing can be remembered in the store that is failing).
//
//   4. A REDIRECT IS NOT FOLLOWED. The vendor read carries the Bearer key, and fetch() follows redirects unless told not to. The Fetch spec strips Authorization on a
//      cross-origin redirect, but this runtime's behavior is not exercised here (no workerd), and a JSON API has no reason to redirect: `redirect: 'manual'`, and a 3xx is a 502
//      'cbbd-redirect', remembered for 60 s like any refusal. Nothing the vendor's Location header says is read, followed or echoed.
//
//   5. NO LITERAL KEY FALLBACK. This returns 503, naming the secret, when
//      CBBD_API_KEY is missing or is not one printable-ASCII token.
//
// RELAY-IS-DUMB (Rule 47): nothing here computes. The vendor's own ratings and scoreboard are forwarded as sent, on a
// pull, never pushed. /games is not allow-listed (nothing asked for it; it carries the vendor's `excitement` index).
//
// THE VENDOR'S WORDS (read 2026-12-02, api.collegebasketballdata.com/authentication and /usage-and-access): "Authorization:
// Bearer <key>"; "Metered responses include the X-CallLimit-Remaining header"; 429 "Monthly call quota exceeded." means
// pause; 429 "Too many concurrent requests for this endpoint." means wait; /info "consumes no calls". The Terms of
// Use were read the same day (see the note at the top of this file); whether the earlier public form was within them is
// not decided here: flagged for human review (Rule 45).

export const CBBD_BASE = 'https://api.collegebasketballdata.com';

// Cloudflare KV refuses an expirationTtl under 60 seconds, so no route here may ask for less, and a remembered failure is kept for exactly the floor.
export const CBBD_KV_MIN_TTL = 60;
const CBBD_TIMEOUT_MS = 20000;
// How long a BOARD request waits for the vendor when the join map is not in KV and has to be built (src/cbbd.js "THE BOARD'S VALUES"). The ESPN board is never held up by the vendor: past this the board is
// answered WITHOUT the values (`cbbd.why` = 'building') and the build goes on in the background (ctx.waitUntil, up to CBBD_TIMEOUT_MS), so a later request finds the map in KV. 3 s is a CHOICE: the other external
// waits in handleV2Games are capped at 3 s and 4 s (their AbortSignal.timeouts). MEASURED 2026-12-02 (review, scripts in outbox): a vendor that never answers held the board 20,004 ms; a vendor answering in 2 s, 2,053 ms.
// The time a cold build normally takes (two reads in parallel, /teams about 495 KB and /ratings/adjusted about 68 KB) has NOT been measured through the relay. `env.CBBD_BOARD_WAIT_MS` (whole milliseconds, 1 to
// 20000) changes it without a deploy; anything else leaves this value.
export const CBBD_BOARD_WAIT_MS = 3000;
export const cbbdBoardWaitMs = (env) => { const n = Number(env && env.CBBD_BOARD_WAIT_MS); return Number.isInteger(n) && n >= 1 && n <= CBBD_TIMEOUT_MS ? n : CBBD_BOARD_WAIT_MS; };
const MISS = 'cbbd-miss:';   // KV key prefix of a remembered failure; its value is the vendor's 4xx or 5xx status, or one of MEMORY_WORDS
const MEMORY_WORDS = ['not-json', 'redirect', 'network', 'body'];
// Headers this route sets that a cross-origin browser client could not read unless they are exposed (the global CORS constant exposes four; the provenance stamp adds its own).
// X-CallLimit-Remaining is the VENDOR's number, forwarded as sent and only when it is plain digits: the shared pool is otherwise invisible in production (Workers Logs keeps one
// invocation in ten, [observability] in wrangler.toml, and a vendor 429 leaves only a 60 s or 600 s memory key). On a hit it is the value as of the data's written-at, which the same response carries.
const EXPOSE = 'X-FIELD-Cache, X-RELAY-Error, X-Cache-TTL, X-CallLimit-Remaining, Retry-After';
const digitsOrNull = (v) => (typeof v === 'string' && /^\d{1,9}$/.test(v) ? v : null);
// How long a refusal is remembered, by what it means. The floor is KV's 60 s; a client error about the URL itself is as stable as an answer, so it lasts the route's TTL.
// The vendor documents TWO 429s (collegebasketballdata.com, "Usage and access"): "Monthly call quota exceeded." (the shared balance is empty: pause) and "Too many concurrent requests for this
// endpoint." (the in-flight limit for this key: wait for the active requests to finish, then retry). Only the first earns the long memory, and only when the vendor SAYS it is the first.
// MEASURED 2026-12-02: the first version of this function treated a 429 whose text it could not place as the quota (the longer, "safer" pause). A third 429 arrived at 15:29Z for /scoreboard, its text
// neither documented kind, and was remembered for 600 s while the account had 74,978 of its 75,000 calls (/info at 15:34Z) and the vendor answered that same URL 200 directly at 15:34Z; the relay was
// still serving the remembered refusal at 15:36Z. So the default is the floor: a 429 the vendor did not call the quota is asked about again in a minute. What the vendor said is read to tell them apart
// and is never forwarded, stored or logged; the log carries only a label for it (quota or other).
const isQuota429 = (vendorSaid) => /monthly call quota exceeded/i.test(String(vendorSaid));
export function refusalTtl(status, routeTtl, vendorSaid = '') {
  if ([400, 404, 410, 422].includes(status)) return Math.max(routeTtl, CBBD_KV_MIN_TTL);
  if (status === 401 || status === 403) return 300;
  if (status === 429) return isQuota429(vendorSaid) ? 600 : CBBD_KV_MIN_TTL;
  return CBBD_KV_MIN_TTL;
}

// The vendor's season is the ENDING year ("season=2027 means 2026-27", docs/data-availability, 2026-12-02), and its
// earliest game data is 1949 (same page). The upper bound is next year: in August 2026 the 2026-27 season is already 2027.
// The upper bound moves with the clock: from 2027-01-01T00:00Z (also the vendor's own reset instant) 2028 is accepted, so the set of
// URLs, and the ceiling below, grow by one season each January.
const SEASON_FIRST = 1949;
const SEASON = {
  check: (v, now) => {
    if (!/^\d{4}$/.test(v)) return 'must be a four-digit year, the ending year of the season (2027 is 2026-27)';
    const n = Number(v), last = now.getUTCFullYear() + 1;
    return n < SEASON_FIRST || n > last ? `must be between ${SEASON_FIRST} and ${last}` : null;
  },
  count: (now) => now.getUTCFullYear() + 1 - SEASON_FIRST + 1,
};

// path -> { ttl, params, metered }. `params` is the declared order, which is also the canonical order of the upstream
// query, so ?a=1&b=2 and ?b=2&a=1 are one cache key and one call.
//   ttl: /teams and /conferences are reference data (a day). /ratings/adjusted is a daily snapshot (the vendor's
//     /ratings/history says its job runs at 10:00 UTC), so six hours is well inside its own cadence. /scoreboard is
//     live, so it is the shortest the KV floor allows.
//   metered: whether a call spends the pool. /teams, /conferences and /ratings/adjusted each consumed exactly 1 on each
//     of three probe runs (the free /info balance read before and after each call, 2026-12-02). /scoreboard consumed 0 on
//     all five of its reads (one in each of the first two runs, three in the third), and its response carried the same
//     X-CallLimit-Remaining as the call before it. That is five readings on one Tier 3 key, not a documented guarantee:
//     if it ever spends, worstCaseMonthlyCalls() goes to 44,640 for it alone, which scripts/check-cbbd-proxy.mjs would
//     show the moment `metered` is flipped. A route marked metered:false is left out of the worst case.
//   Only ONE season URL was ever read, and it was /ratings/adjusted?season=2027: the one /teams read had NO season parameter (so that the vendor accepts `season` on /teams, and what
//   it then costs, is unmeasured until cbb-live-verify.yml reads /cbbd/teams?season=<this year> and the 1949 edge of both). That every season from 1949 answers a 200 is not measured.
export const CBBD_ROUTES = {
  '/teams':            { ttl: 86400, params: { season: SEASON }, metered: true },
  '/conferences':      { ttl: 86400, params: {},                 metered: true },
  '/ratings/adjusted': { ttl: 21600, params: { season: SEASON }, metered: true },
  '/scoreboard':       { ttl: 60,    params: {},                 metered: false },
};

// The most upstream calls this route's TABLE allows in a month: every distinct URL it accepts, fetched once per ttl
// window, for the routes that spend the pool. A ceiling for requests that do not overlap (see the header, 3): overlapping cold
// requests each make their own call, a URL refused for a short-lived reason costs up to one call a minute (refusalTtl), and whether the vendor meters a refusal is
// unmeasured. Not an estimate of the relay's spend.
export function worstCaseMonthlyCalls(now = new Date(), days = 31) {
  const per = {};
  let total = 0;
  for (const [path, r] of Object.entries(CBBD_ROUTES)) {
    let urls = 1;
    for (const rule of Object.values(r.params)) urls *= rule.count(now) + 1;   // + 1: the parameter absent
    per[path] = urls * Math.ceil((days * 86400) / r.ttl);
    if (r.metered) total += per[path];
  }
  return { total, per };
}

// Validate a vendor read into the one upstream URL it may become, or say why not. Pure, so it is tested without a Worker.
// `subpath` is a path on the allow-list CBBD_ROUTES and starts with '/'. `params` is a URLSearchParams. Called by cbbdFetch only: the /cbbd route that called it from src/index.js was deleted on 2026-12-12.
export function cbbdUrl(subpath, params, now = new Date()) {
  if (!Object.hasOwn(CBBD_ROUTES, subpath)) {
    return { ok: false, status: 403, code: 'path-not-allowed', message: `not an allowed path; allowed: ${Object.keys(CBBD_ROUTES).join(', ')}` };
  }
  const route = CBBD_ROUTES[subpath];
  for (const name of new Set(params.keys())) {
    if (!Object.hasOwn(route.params, name)) {
      return { ok: false, status: 400, code: 'param-not-allowed', message: `${String(name).slice(0, 40)} is not accepted on ${subpath}; accepted: ${Object.keys(route.params).join(', ') || 'none'}` };
    }
  }
  const query = [];
  for (const [name, rule] of Object.entries(route.params)) {
    const vs = params.getAll(name);
    if (vs.length === 0) continue;
    if (vs.length > 1) return { ok: false, status: 400, code: 'param-repeated', message: `${name} may be given once` };
    const bad = rule.check(vs[0], now);
    if (bad) return { ok: false, status: 400, code: 'param-invalid', message: `${name} ${bad}` };
    query.push(`${name}=${vs[0]}`);
  }
  return { ok: true, path: subpath, ttl: route.ttl, url: `${CBBD_BASE}${subpath}${query.length ? `?${query.join('&')}` : ''}` };
}

// The secret as the Worker will send it: trimmed (a pasted secret often ends in a newline, and a control character in a
// header value throws), and one printable-ASCII token or nothing. 'set' | 'unset' | 'invalid'; the value only when set.
export function cbbdKey(env) {
  const raw = env && typeof env.CBBD_API_KEY === 'string' ? env.CBBD_API_KEY.trim() : '';
  if (raw === '') return { state: 'unset', key: null };
  return /^[\x21-\x7e]+$/.test(raw) ? { state: 'set', key: raw } : { state: 'invalid', key: null };
}

// Methods: cbbdServe is called in-process with a GET-shaped read and never sees a client's method. (While the route existed, the worker's own gate in src/index.js ("Method not allowed", 405) refused everything
// but GET before any route ran, and an in-route check was unreachable: the check that runs the real worker found it, scripts/check-cbbd-proxy.mjs R7, which still pins the gate for /cbbd paths.)
// `req` is what cbbdUrl() returned for this request.
export async function cbbdServe(req, env, cors0) {
  const exposed = cors0 && cors0['Access-Control-Expose-Headers'];
  const cors = { ...cors0, 'Access-Control-Expose-Headers': exposed ? `${exposed}, ${EXPOSE}` : EXPOSE };
  const text = (status, code, message, extra = {}) => new Response(JSON.stringify({ error: code, message }), {
    status, headers: { 'Content-Type': 'application/json', 'X-RELAY-Error': `cbbd-${code}`, ...cors, ...extra },
  });
  if (!req.ok) return text(req.status, req.code, req.message);
  const k = cbbdKey(env);
  if (k.state === 'unset') return text(503, 'key-missing', 'CBBD_API_KEY is not set on this Worker');
  if (k.state === 'invalid') return text(503, 'key-invalid', 'CBBD_API_KEY is not one printable-ASCII token');
  const kv = env.KALI_CACHE;
  // No uncached fallback: without the KV binding every request would be a metered call.
  if (!kv) return text(503, 'cache-missing', 'the KALI_CACHE KV binding is not available');
  // `at` is whatever the cache's metadata held (our own ISO stamp when it is ours, anything or nothing when it is not). The data's age is known only when it is a real date: an
  // unreadable stamp is UNKNOWN, never zero, and the header carries the parsed instant re-written as ISO, never the stored text. A hit says how much of its life is LEFT
  // (max-age and X-Cache-TTL), not the route's whole TTL: a /teams answer 23 h 59 m old must not be told to keep another 24 h by a browser or an edge. Unknown age is max-age 0.
  const ok = (body, proxy, at, rem, extra = {}) => {
    const t = typeof at === 'string' ? Date.parse(at) : NaN;
    const age = Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null;
    const left = proxy === 'relay-cbbd-kv' ? (age === null ? 0 : Math.max(0, req.ttl - age)) : req.ttl;
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'application/json', ...cors, 'Cache-Control': `public, max-age=${left}`, 'X-Cache-TTL': String(left), 'X-FIELD-Proxy': proxy,
                 ...(age === null ? {} : { 'X-FIELD-Data-Written-At': new Date(t).toISOString(), 'X-FIELD-Data-Age-Seconds': String(age) }),
                 ...(rem === null || rem === undefined ? {} : { 'X-CallLimit-Remaining': rem }), ...extra },
    });
  };
  // What the vendor said, as this route says it: a status and a fixed line, never the vendor's own body or a thrown error's message.
  const refused = (status, proxy, rem = null) => new Response(`cbbd returned ${status}`, { status, headers: { 'X-RELAY-Error': `cbbd-${status}`, 'X-FIELD-Proxy': proxy, ...(rem === null ? {} : { 'X-CallLimit-Remaining': rem }), ...cors } });
  const notJson = (proxy) => new Response('cbbd returned a non-JSON body', { status: 502, headers: { 'X-RELAY-Error': 'cbbd-not-json', 'X-FIELD-Proxy': proxy, ...cors } });
  const redirected = (proxy) => text(502, 'redirect', 'the vendor answered with a redirect, which is not followed', { 'X-FIELD-Proxy': proxy });
  const unreached = (proxy) => text(502, 'network', 'the vendor did not answer', { 'X-FIELD-Proxy': proxy });
  const unread = (proxy) => text(502, 'body', 'the vendor answer could not be read', { 'X-FIELD-Proxy': proxy });
  const remember = async (what, ttl = CBBD_KV_MIN_TTL) => {   // best effort: a failure to remember costs calls, it does not lose the answer
    try { await kv.put(MISS + req.url, String(what), { expirationTtl: ttl }); } catch (e) { console.error('[CBBD] could not remember a failure:', e && e.name); }
  };

  // 1. The cache. One that cannot be read is not a miss: asking the vendor then would spend the pool on every request of a KV outage.
  // The value's metadata says when it was written, so a hit says how old its DATA is (X-FIELD-Data-Written-At and -Age-Seconds, the stamp's own names):
  // KALI_CACHE is not a binding the provenance wrap covers, so without these a day-old /teams reads X-FIELD-Served-At: now.
  let hit, written, missed, remembered;
  try {
    const got = await kv.getWithMetadata(req.url);
    hit = got && got.value ? got.value : null;   // a miss is null, and an empty string is not an answer either
    written = got && got.metadata ? got.metadata.at : null;
    remembered = got && got.metadata ? digitsOrNull(got.metadata.rem) : null;
    if (hit === null) missed = await kv.get(MISS + req.url);
  } catch (e) {
    console.error('[CBBD] KV read failed:', e && e.name);
    return text(503, 'cache-unreadable', 'the cache could not be read, so the vendor was not asked');
  }
  if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, remembered);
  if (typeof missed === 'string') {
    if (missed === 'not-json') return notJson('relay-cbbd-kv');
    if (missed === 'redirect') return redirected('relay-cbbd-kv');
    if (missed === 'network') return unreached('relay-cbbd-kv');
    if (missed === 'body') return unread('relay-cbbd-kv');
    const s = /^\d{3}$/.test(missed) ? Number(missed) : NaN;   // anything else in the memory (a corrupted or older value) is no memory at all
    if (s >= 400 && s <= 599) return refused(s, 'relay-cbbd-kv');
  }

  // 2. The vendor, behind a rate limit. Only here: a hit, and a remembered failure, cost the pool nothing and never touch the limiter. The key is the vendor URL (no secret is in it),
  // so one URL cannot starve another, and overlapping cold requests for one URL are cut to the binding's limit instead of each calling the vendor (the hole header 3 describes).
  // The binding counts per Cloudflare location and is approximate by the platform's own account of it, so this bounds a storm; it does not make a hard cap. Fail CLOSED, as the cache does: a
  // limiter that is missing or cannot be read is a 503 and the vendor is not asked, because the point of it is to protect a pool nobody can refill.
  const lim = env.CBBD_RATE;
  if (!lim || typeof lim.limit !== 'function') return text(503, 'limiter-missing', 'the CBBD_RATE rate-limit binding is not available');
  let allowed;
  try { allowed = (await lim.limit({ key: req.url })).success === true; } catch (e) {
    console.error('[CBBD] rate limiter failed:', e && e.name);
    return text(503, 'limiter-unreadable', 'the rate limiter could not be read, so the vendor was not asked');
  }
  if (!allowed) {
    console.warn('[CBBD] rate limited');
    return text(429, 'rate-limited', 'too many reads of this URL from the vendor just now: retry in a few seconds', { 'Retry-After': '10', 'X-FIELD-Proxy': 'relay-cbbd' });
  }
  let up;
  try {
    up = await fetch(req.url, { headers: { Authorization: `Bearer ${k.key}`, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(CBBD_TIMEOUT_MS) });
  } catch (e) {
    console.error('[CBBD] vendor read failed:', e && e.name);
    await remember('network');
    return unreached('relay-cbbd');
  }
  // Said in the log with the STATUS and nothing else (never the vendor's body, a header value or an error's message): `wrangler tail` shows an exhausted pool or a refused key.
  if (up.status >= 300 && up.status < 400) { console.warn('[CBBD] vendor answered', up.status); await remember('redirect'); return redirected('relay-cbbd'); }
  if (!up.ok) {
    console.warn('[CBBD] vendor answered', up.status);
    let said = '';
    if (up.status === 429) { try { said = (await up.text()).slice(0, 300); } catch (_) { said = ''; } }   // read to classify the 429 (above), nothing more
    if (up.status === 429) console.warn('[CBBD] vendor 429 kind', isQuota429(said) ? 'quota' : 'other');   // a label for what it said, never what it said
    await remember(up.status, refusalTtl(up.status, req.ttl, said));
    return refused(up.status, 'relay-cbbd', digitsOrNull(up.headers.get('X-CallLimit-Remaining'))); }
  let body;
  try { body = await up.text(); } catch (e) {
    console.error('[CBBD] vendor body failed:', e && e.name);
    await remember('body');
    return unread('relay-cbbd');
  }
  // A 2xx is not a promise of JSON (a 204 has no body at all), and every hit above is served as application/json.
  try { JSON.parse(body); } catch (_) { await remember('not-json'); return notJson('relay-cbbd'); }

  // 3. Keep it. A cache that cannot be written still serves the answer that was just bought, and says so.
  const at = new Date().toISOString();
  const rem = digitsOrNull(up.headers.get('X-CallLimit-Remaining'));
  try { await kv.put(req.url, body, { expirationTtl: req.ttl, metadata: rem === null ? { at } : { at, rem } }); } catch (e) {
    console.error('[CBBD] KV write failed:', e && e.name);
    return ok(body, 'relay-cbbd', at, rem, { 'X-FIELD-Cache': 'put-failed' });
  }
  return ok(body, 'relay-cbbd', at, rem);
}

// ── THE BOARD'S VALUES (2026-12-02) ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// GET /v2/games?sport=cbb carries, on each side, the vendor's own values for that team: the conference its /teams row names; the netRating, the national rank (`rankings.net`, as netRank), the
// offensiveRating and the defensiveRating its /ratings/adjusted row holds (the flat keys, kept so no consumer changes); and, since 2026-12-12, `adjusted`: that whole /ratings/adjusted row as sent, less
// the identity the join used (`season`, `teamId`, `team`), so the offense and defense RANKS (`rankings.offense`, `rankings.defense`) ride too. The flat three are the owner's choice of 2026-12-02 ("a CBBD value on
// each college-basketball card", docs/CC-CMD-2026-12-02-cbb-client-step-2.md, option C); the two ratings are the owner's answer of 2026-12-03 ("Add offense and defense ratings",
// docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md, item 3); `adjusted` is the owner's order of 2026-12-12 ("every field in /ratings/adjusted and the CFBD ratings files. we want it all.",
// docs/CC-CMD-2026-12-12-vendor-ratings-all-fields.md). The vendor sends no tempo (measured again 2026-12-12: ten keys in a row, outbox/ratings-fields-probe-20261212T201037Z.json). It is the small,
// purpose-built answer the route's header (above) says Step 2 serves instead of /cbbd's stored responses: the vendor's Terms of Use section 4 allows "reasonable portions of factual API Data as part of a
// larger product" server-side, and whether these numbers per team are such a portion is for human review (Rule 45), not decided here; the owner's acceptance is on file (outbox/cbbd-terms-read-20261202.md,
// "The owner's decision on file", the CC-CMD above, and the 2026-12-12 CC-CMD's own Rule 45 section).
//
// FORWARDED AS SENT (RELAY-IS-DUMB, Rule 47). Nothing here adds, ranks, rounds, compares or thresholds: a neutral data vendor publishes these numbers, and they ride a pull, never a push. A side the
// vendor has no team for says so with null, a value that is not a finite number is null (never coerced: "7" is not 7), and a key two rows claim is refused instead of resolved, so nothing is guessed.
// A row that is forwarded whole (`adjusted`) goes through plainRow below, which copies it and refuses it (null for that team) rather than truncating or repairing it.
//
// THE JOIN is ESPN's team id (the side's `teamId`) = the vendor's /teams `sourceId`, then the team row's `id` = the ratings row's `teamId`. MEASURED on a runner 2026-12-02 (outbox/cbb-board-probe-latest.txt,
// 71 events, 142 sides, season 2027): 134 of the 142 sides matched, none twice, the other 8 matched none; all 365 ratings rows have a team row and all 365 team rows a rating.
//
// WHERE THE NUMBERS COME FROM: the same reads the /cbbd route makes, through the same keyed, KV-cached, rate-limited path (cbbdServe), for the CURRENT season only: /teams?season= (a day) and
// /ratings/adjusted?season= (six hours). Those two URLs are already in the table above, so the ceiling worstCaseMonthlyCalls() computes does not move, and a board for another season reads nothing (a
// public route that took any date would spend the shared pool one season at a time). The join is kept as a compact map in KV for an hour (BOARD_TTL), so a board request is one KV read, not two reads of
// 495 KB and 68 KB; the map adds at most that hour to the age of the ratings it was built from, and `at` says when those ratings were read from the vendor.
//
// A FAILURE IS NAMED, NOT HIDDEN, AND NEVER BREAKS THE BOARD. The board is ESPN's and is served whatever happens here; when no values could be attached the envelope says `cbbd: { ok: false, why }` and
// no side carries a `cbbd` key. Nothing a vendor or a thrown error says reaches a response or the log (only the error's name is logged).
//
// CONSUMER: field-tonight (the page that shows a card per game), in progress 2026-12-02. STAGED until it deploys (Rules 63, 74). Verify: cbb-live-verify.yml, check `v2-cbbd-values`.
export const CBBD_CREDIT = 'Data provided by CollegeBasketballData.com.';
const BOARD_KEY = 'cbbd-board:v3:';   // KV key prefix of the compact join map; the season follows. v2 (2026-12-03): the entries carry offensiveRating and defensiveRating. v3 (2026-12-12): they carry `adjusted`, the whole row; an older entry lacks it and is never read
const BOARD_TTL = 3600;
const isRow = (r) => r !== null && typeof r === 'object';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const idOf = (v) => (v === undefined || v === null ? null : String(v).trim());

// A vendor row forwarded AS SENT and BOUNDED (the owner, 2026-12-12: "every field in /ratings/adjusted and the CFBD ratings files. we want it all."). Returns a copy of the row without the keys in `omit`
// (the identity the join already used, top level only), or null when the row is REFUSED: whole, never truncated, never repaired. A row is refused when it holds a key that is not plain letters and digits
// (no `__proto__`, no `constructor.x`: the keys seen are camelCase), a value that is an array or anything but null, a boolean, a number, a string of at most 200 characters or an object, objects nested
// more than 6 deep (the row is level 1), or more than 200 leaf values. A number that is not finite is null (never coerced: "7" is not 7). MEASURED 2026-12-12 on a runner (outbox/ratings-fields-probe-20261212T201037Z.json,
// 9 of 9 reads answered 200): across the seven files the deepest path was 3 levels, the widest row 29 leaves, no array anywhere and no key outside letters and digits, so the limits are loose by an order of magnitude and
// exist for a vendor that changes. Used by this file and by src/cfbd.js.
export const PLAIN_LIMITS = { depth: 6, leaves: 200, string: 200 };
const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,63}$/;
const REFUSED = Symbol('refused');
export function plainRow(row, omit = []) {
  if (!isRow(row) || Array.isArray(row)) return null;
  let leaves = 0;
  const walk = (o, depth, top) => {
    if (depth > PLAIN_LIMITS.depth) return REFUSED;
    const out = {};
    for (const k of Object.keys(o)) {
      if (top && omit.includes(k)) continue;
      if (!PLAIN_KEY.test(k)) return REFUSED;
      const v = o[k];
      if (isRow(v)) {
        if (Array.isArray(v)) return REFUSED;
        const inner = walk(v, depth + 1, false);
        if (inner === REFUSED) return REFUSED;
        out[k] = inner;
        continue;
      }
      if (++leaves > PLAIN_LIMITS.leaves) return REFUSED;
      if (v === null) out[k] = null;
      else if (typeof v === 'number') out[k] = Number.isFinite(v) ? v : null;
      else if (typeof v === 'boolean') out[k] = v;
      else if (typeof v === 'string' && v.length <= PLAIN_LIMITS.string) out[k] = v;
      else return REFUSED;
    }
    return out;
  };
  const got = walk(row, 1, true);
  return got === REFUSED ? null : got;
}

// The season (the vendor's ending year) a YYYY-MM-DD day belongs to, or null when the text is not a day: July starts the next season, as the vendor's year does (2026-12-02 is season 2027).
export function cbbdSeasonOf(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day));
  if (m === null) return null;
  const month = Number(m[2]);
  return month >= 1 && month <= 12 ? Number(m[1]) + (month >= 7 ? 1 : 0) : null;
}

// The vendor's /teams rows and /ratings/adjusted rows for one season (arrays) -> { map, teams, ambiguous, refused }: map is ESPN team id -> { conference, netRating, netRank, offensiveRating, defensiveRating, adjusted },
// one entry per vendor team; `adjusted` is the team's whole /ratings/adjusted row (plainRow, less season, teamId and team) or null. A team row whose sourceId another row also holds is left out and counted
// (a side with that id then reads null); a ratings row whose teamId another row also holds counts as no rating; a ratings row plainRow refuses has null `adjusted` and is counted in `refused`.
export function cbbdBoardMap(teams, ratings) {
  const rated = new Map();
  for (const r of ratings) {
    if (!isRow(r)) continue;
    const k = idOf(r.teamId);
    if (k === null || k === '') continue;
    rated.set(k, rated.has(k) ? null : r);
  }
  const claimed = new Map();
  for (const t of teams) {
    if (!isRow(t)) continue;
    const k = idOf(t.sourceId);
    if (k === null || k === '') continue;
    claimed.set(k, claimed.has(k) ? null : t);
  }
  const map = Object.create(null);
  let ambiguous = 0, refused = 0;
  for (const [espnId, t] of claimed) {
    if (t === null) { ambiguous++; continue; }
    const rk = idOf(t.id);
    const r = rk !== null && rated.has(rk) ? rated.get(rk) : null;
    const adjusted = r !== null ? plainRow(r, ['season', 'teamId', 'team']) : null;
    if (r !== null && adjusted === null) refused++;
    map[espnId] = {
      conference: typeof t.conference === 'string' && t.conference.trim() !== '' ? t.conference : null,
      netRating: r !== null && isNum(r.netRating) ? r.netRating : null,
      netRank: r !== null && isRow(r.rankings) && isNum(r.rankings.net) ? r.rankings.net : null,
      offensiveRating: r !== null && isNum(r.offensiveRating) ? r.offensiveRating : null,
      defensiveRating: r !== null && isNum(r.defensiveRating) ? r.defensiveRating : null,
      adjusted,
    };
  }
  return { map, teams: claimed.size - ambiguous, ambiguous, refused };
}

// Put the map's values on the sides of the board's games, in place: side.cbbd is { conference, netRating, netRank, offensiveRating, defensiveRating, adjusted } for a side the map holds and null for one it does not (a team the
// vendor has no row for, a team two rows claim, or a side ESPN gave no team id). Only those six keys are ever copied; `adjusted` is a COPY of the map's row (null when the team has none), so changing a side changes nothing
// else. Returns how many sides there were and how many were joined.
export function cbbdAttach(games, map) {
  let sides = 0, joined = 0;
  for (const g of games) {
    for (const side of [g.home, g.away]) {
      if (!isRow(side)) continue;
      sides++;
      const k = idOf(side.teamId);
      if (k !== null && k !== '' && Object.hasOwn(map, k)) {
        const m = map[k];
        side.cbbd = { conference: m.conference, netRating: m.netRating, netRank: m.netRank, offensiveRating: m.offensiveRating, defensiveRating: m.defensiveRating, adjusted: isRow(m.adjusted) ? structuredClone(m.adjusted) : null };
        joined++;
      } else side.cbbd = null;
    }
  }
  return { sides, joined };
}

// One vendor read through the /cbbd path (keyed, KV-cached, rate-limited, fail closed), as data: { ok: true, rows, at } or { ok: false, why } with why = `<name>-<what the route said>` (key-missing,
// cache-unreadable, 429, not-json, ...). `at` is when the relay read the rows from the vendor (the route's own stamp), or null when it does not say.
async function cbbdRows(name, path, params, env, now) {
  const resp = await cbbdServe(cbbdUrl(path, params, now), env, {});
  if (resp.status !== 200) {
    const code = resp.headers.get('X-RELAY-Error');
    return { ok: false, why: `${name}-${typeof code === 'string' && code.startsWith('cbbd-') ? code.slice('cbbd-'.length) : resp.status}` };
  }
  let rows;
  try { rows = await resp.json(); } catch (_) { return { ok: false, why: `${name}-not-json` }; }
  if (!Array.isArray(rows)) return { ok: false, why: `${name}-not-an-array` };
  const at = resp.headers.get('X-FIELD-Data-Written-At');
  return { ok: true, rows, at: typeof at === 'string' ? at : null };
}

// The join map for one season: from KV when it is there, else built from the two cached reads and kept. { ok: true, map, at } or { ok: false, why }. A cache that cannot be READ is not a miss: building
// from the vendor would spend the pool on every request of a KV outage, so it is a named failure and the vendor is not asked (the rule cbbdServe holds for its own cache). A build that takes longer than the
// board may wait (cbbdBoardWaitMs) is { ok: false, why: 'building' } and goes on in the background when the caller passes the request's ctx; without a ctx the caller has nothing to keep it alive, and it is not awaited.
async function cbbdBuildBoardMap(env, season, now, kv, key) {
  const params = new URLSearchParams({ season: String(season) });
  const [teams, ratings] = await Promise.all([cbbdRows('teams', '/teams', params, env, now), cbbdRows('ratings', '/ratings/adjusted', params, env, now)]);
  if (!teams.ok) return teams;
  if (!ratings.ok) return ratings;
  const { map } = cbbdBoardMap(teams.rows, ratings.rows);
  if (Object.keys(map).length === 0) return { ok: false, why: 'no-teams-for-season' };
  try { await kv.put(key, JSON.stringify(map), { expirationTtl: BOARD_TTL, metadata: { at: ratings.at } }); } catch (e) {
    console.error('[CBBD] board map write failed:', e && e.name);   // the map was just built: serve it, and the next request builds it again from the cached reads
  }
  return { ok: true, map, at: ratings.at };
}

export async function cbbdBoardValues(env, season, now = new Date(), ctx = null) {
  const kv = env.KALI_CACHE;
  if (!kv) return { ok: false, why: 'cache-missing' };
  const key = BOARD_KEY + season;
  let got;
  try { got = await kv.getWithMetadata(key); } catch (e) {
    console.error('[CBBD] board map read failed:', e && e.name);
    return { ok: false, why: 'cache-unreadable' };
  }
  if (got && typeof got.value === 'string') {
    let kept = null;
    try { kept = JSON.parse(got.value); } catch (_) { kept = null; }   // a value that does not parse is no memory at all: it is rebuilt below
    if (isRow(kept) && !Array.isArray(kept)) return { ok: true, map: kept, at: got.metadata && typeof got.metadata.at === 'string' ? got.metadata.at : null };
  }
  const build = cbbdBuildBoardMap(env, season, now, kv, key);
  const LATE = Symbol('late');
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(LATE), cbbdBoardWaitMs(env)); });
  let first;
  try { first = await Promise.race([build, late]); } finally { clearTimeout(timer); }
  if (first !== LATE) return first;
  const keep = build.then(() => undefined, (e) => { console.error('[CBBD] board map build failed:', e && e.name); });   // never an unhandled rejection
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(keep);
  return { ok: false, why: 'building' };
}

// What /v2/games calls for a cbb board: attach the values to the games' sides in place and return the envelope's `cbbd` object. Never throws; says why when it attached nothing, and then no side has a
// `cbbd` key. `date` is the board's own day: only the CURRENT season's board gets values.
export async function cbbdBoard(games, date, env, now = new Date(), ctx = null) {
  const season = cbbdSeasonOf(date);
  if (season === null) return { ok: false, why: 'date-not-a-day' };
  if (season !== cbbdSeasonOf(now.toISOString().slice(0, 10))) return { ok: false, why: 'not-the-current-season', season };
  try {
    const v = await cbbdBoardValues(env, season, now, ctx);
    if (!v.ok) return { ok: false, why: v.why, season };
    const { sides, joined } = cbbdAttach(games, v.map);
    return { ok: true, season, at: v.at, source: new URL(CBBD_BASE).host, credit: CBBD_CREDIT, sides, joined };
  } catch (e) {
    console.error('[CBBD] board values failed:', e && e.name);
    return { ok: false, why: 'error', season };
  }
}
