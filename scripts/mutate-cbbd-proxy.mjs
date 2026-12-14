#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-cbbd-proxy.mjs.
 *
 * Each mutation changes ONE thing in a copy of the source (src/ is copied whole into a directory of its own with one file mutated, and the check is aimed at
 * that copy through INDEX_MODULE; deploy.yml mutants are aimed through DEPLOY_YML) and the check must go red for every one. A mutant counts as CAUGHT only
 * when an assertion failed ("N of M passed." with N < M and a FAIL line): a crash, a syntax error or a timeout proves nothing about what the check asserts
 * and is reported as a harness error. A mutation whose anchor is missing or not unique applies NOTHING, so it fails the harness by name instead of passing
 * quietly (the 2026-09-05 harness printed NOT CAUGHT with no mutation applied, which is worse than no test).
 *
 * The mutants that matter most embody two wrong premises: espnQuery = 'limit=50' (the ask's own literal: MEASURED to return the featured subset) and the cache being
 * relayFetch (caches.default, which, INHERITED and not measured here, does not hit on workers.dev) instead of KV.
 */
import { readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const born = [];
process.on('exit', () => { for (const p of born) rmSync(p, { force: true, recursive: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

const read = (f) => readFileSync(f, 'utf8');
const readLatin1 = (f) => readFileSync(f, 'latin1');   // src/index.js holds bytes that are not valid UTF-8 on their own: read and written as latin1 so they round-trip exactly

const tree = (file, text, enc = 'utf8') => {
  const dir = join('src', `.mutant-tree-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(dir); born.push(dir);
  for (const f of readdirSync('src')) if (f.endsWith('.js')) copyFileSync(join('src', f), join(dir, f));
  if (file) writeFileSync(join(dir, file), text, enc);
  return resolve(dir, 'index.js');
};
const yml = (text) => {
  const p = join('src', `.mutant-deploy-${Math.random().toString(36).slice(2, 8)}.yml`);
  writeFileSync(p, text); born.push(p); return resolve(p);
};

// 'pass' | 'red' (an assertion failed) | 'error' (anything else)
let lastErr = '';
const run = (env) => {
  let out = '', code = 0;
  lastErr = '';
  try {
    out = execFileSync(process.execPath, ['scripts/check-cbbd-proxy.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000, env: { ...process.env, ...env } });
  } catch (e) { out = String(e.stdout === undefined ? '' : e.stdout); code = e.status === undefined || e.status === null ? 1 : e.status; lastErr = String(e.stderr || '').trim().split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 300); }
  const m = /^(\d+) of (\d+) passed\.$/m.exec(out);
  if (code === 0) return m && m[1] === m[2] ? 'pass' : 'error';
  return m && Number(m[1]) < Number(m[2]) && /^FAIL  /m.test(out) ? 'red' : 'error';
};

if (run({}) !== 'pass') { console.log('FAIL: the check is already red on clean source.'); process.exit(1); }
if (run({ INDEX_MODULE: tree(null, '') }) !== 'pass') { console.log('FAIL: an UNMUTATED copy at the mutant location is red, so no verdict below would mean anything.'); process.exit(1); }
console.log('baseline: the check passes on current source and on an unmutated copy at the mutant location\n');

const CBBD = 'cbbd.js', INDEX = 'index.js', ARCH = 'cbb-archive.js';
const ATTACH = "side.cbbd = { conference: m.conference, netRating: m.netRating, netRank: m.netRank, offensiveRating: m.offensiveRating, defensiveRating: m.defensiveRating, adjusted: isRow(m.adjusted) ? structuredClone(m.adjusted) : null };";
const M = [
  // ── src/cbbd.js ────────────────────────────────────────────────────────────────────────────────────────────────────
  [CBBD, 'no Authorization header', "{ Authorization: `Bearer ${k.key}`, Accept: 'application/json' }", "{ Accept: 'application/json' }"],
  [CBBD, 'Token instead of Bearer', "Authorization: `Bearer ${k.key}`", "Authorization: `Token ${k.key}`"],
  [CBBD, 'the cache is never read (every request is a metered call)', "hit = got && got.value ? got.value : null;", "hit = null;"],
  [CBBD, 'a cache hit says it came from the vendor', "if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, remembered);", "if (hit !== null) return ok(hit, 'relay-cbbd', written, remembered);"],
  [CBBD, 'the vendor timeout is dropped', ", signal: AbortSignal.timeout(CBBD_TIMEOUT_MS) });", " });"],
  [CBBD, 'a KV that cannot be read falls through to the vendor', "    return text(503, 'cache-unreadable', 'the cache could not be read, so the vendor was not asked');\n", "    hit = null; missed = null;\n"],
  [CBBD, 'a KV that cannot be read is a 500, not a 503', "return text(503, 'cache-unreadable',", "return text(500, 'cache-unreadable',"],
  [CBBD, 'a KV write failure loses the answer (it throws)', "    console.error('[CBBD] KV write failed:', e && e.name);\n    return ok(body, 'relay-cbbd', at, rem, { 'X-FIELD-Cache': 'put-failed' });", "    throw e;"],
  [CBBD, 'a KV write failure is not marked', "{ 'X-FIELD-Cache': 'put-failed' }", "{}"],
  [CBBD, 'a vendor refusal is not remembered', "try { await kv.put(MISS + req.url, String(what), { expirationTtl: ttl }); }", "try { }"],
  [CBBD, 'a remembered refusal is kept for an hour', "kv.put(MISS + req.url, String(what), { expirationTtl: ttl })", "kv.put(MISS + req.url, String(what), { expirationTtl: 3600 })"],
  [CBBD, 'a remembered refusal is kept for every URL at once', "kv.put(MISS + req.url, String(what)", "kv.put(MISS, String(what)"],
  [CBBD, 'a remembered refusal is never read back', "    const s = /^\\d{3}$/.test(missed) ? Number(missed) : NaN;   // anything else in the memory (a corrupted or older value) is no memory at all\n    if (s >= 400 && s <= 599) return refused(s, 'relay-cbbd-kv');", ""],
  [CBBD, 'a remembered non-JSON is never read back', "    if (missed === 'not-json') return notJson('relay-cbbd-kv');\n", ""],
  [CBBD, 'a non-JSON answer is not remembered', "await remember('not-json'); return notJson('relay-cbbd');", "return notJson('relay-cbbd');"],
  [CBBD, 'a non-JSON 200 is served as the answer', "try { JSON.parse(body); } catch (_) { await remember('not-json'); return notJson('relay-cbbd'); }", ""],
  [CBBD, 'the vendor body is passed on with a refusal', "return refused(up.status, 'relay-cbbd', digitsOrNull(up.headers.get('X-CallLimit-Remaining'))); }", "return new Response(await up.text(), { status: up.status, headers: cors }); }"],
  [CBBD, 'a network error message is echoed', "    return unreached('relay-cbbd');", "    return text(502, 'network', String(e && e.message));"],
  [CBBD, 'a body that fails mid-read is a platform 500 (it throws)', "    await remember('body');\n    return unread('relay-cbbd');", "    throw e;"],
  [CBBD, 'a body failure says nothing of what failed', "'the vendor answer could not be read'", "String(e && e.message)"],
  [CBBD, 'redirects are followed (the Bearer key rides on the vendor read)', ", redirect: 'manual', signal: AbortSignal.timeout(CBBD_TIMEOUT_MS) });", ", signal: AbortSignal.timeout(CBBD_TIMEOUT_MS) });"],
  [CBBD, 'a vendor redirect is passed on as the vendor status', "  if (up.status >= 300 && up.status < 400) { console.warn('[CBBD] vendor answered', up.status); await remember('redirect'); return redirected('relay-cbbd'); }\n", ""],
  [CBBD, 'a vendor redirect is not remembered', "console.warn('[CBBD] vendor answered', up.status); await remember('redirect'); return redirected('relay-cbbd'); }", "console.warn('[CBBD] vendor answered', up.status); return redirected('relay-cbbd'); }"],
  [CBBD, 'a remembered redirect is never read back', "    if (missed === 'redirect') return redirected('relay-cbbd-kv');\n", ""],
  [CBBD, 'the redirect answer says where it went', "'the vendor answered with a redirect, which is not followed'", "`the vendor answered with a redirect to ${up.headers.get('location')}`"],
  [CBBD, 'a hit does not say how old its data is', "if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, remembered);", "if (hit !== null) return ok(hit, 'relay-cbbd-kv', null, remembered);"],
  [CBBD, 'the data age is the response age (always zero)', "Math.max(0, Math.round((Date.now() - t) / 1000)) : null;", "0 : null;"],
  [CBBD, 'when the data was written is not kept', "{ expirationTtl: req.ttl, metadata: rem === null ? { at } : { at, rem } }", "{ expirationTtl: req.ttl }"],
  [CBBD, 'an unknown age reads as now (zero)', "const t = typeof at === 'string' ? Date.parse(at) : NaN;", "const t = typeof at === 'string' ? Date.parse(at) : Date.now();"],
  [CBBD, 'the vendor timeout is one millisecond', "const CBBD_TIMEOUT_MS = 20000;", "const CBBD_TIMEOUT_MS = 1;"],
  [CBBD, 'the vendor timeout is a day', "const CBBD_TIMEOUT_MS = 20000;", "const CBBD_TIMEOUT_MS = 86400000;"],
  [CBBD, 'the key charset is alphanumerics and a dash', "return /^[\\x21-\\x7e]+$/.test(raw) ?", "return /^[A-Za-z0-9-]+$/.test(raw) ?"],
  [CBBD, 'the key charset drops the tilde', "return /^[\\x21-\\x7e]+$/.test(raw) ?", "return /^[\\x21-\\x7d]+$/.test(raw) ?"],
  [CBBD, 'the key charset admits DEL', "return /^[\\x21-\\x7e]+$/.test(raw) ?", "return /^[\\x21-\\x7f]+$/.test(raw) ?"],
  [CBBD, 'the key charset admits a tab', "return /^[\\x21-\\x7e]+$/.test(raw) ?", "return /^[\\x09\\x21-\\x7e]+$/.test(raw) ?"],
  [CBBD, 'the answer after a cache expiry has no CORS', "'Content-Type': 'application/json', ...cors, 'Cache-Control'", "'Content-Type': 'application/json', 'Cache-Control'"],
  [CBBD, 'the answer after a cache expiry is not JSON', "'Content-Type': 'application/json', ...cors, 'Cache-Control'", "'Content-Type': 'text/plain', ...cors, 'Cache-Control'"],
  [CBBD, 'the key is written to the log', "console.error('[CBBD] KV read failed:', e && e.name);", "console.error('[CBBD] KV read failed:', k.key);"],
  [CBBD, 'the refusal line carries the vendor status text', "new Response(`cbbd returned ${status}`,", "new Response(`cbbd returned ${status} ${(env.CBBD_API_KEY || '').slice(0, 99)}`,"],
  [CBBD, 'wrong vendor host', "export const CBBD_BASE = 'https://api.collegebasketballdata.com';", "export const CBBD_BASE = 'https://api.collegebasketballdata.org';"],
  [CBBD, 'conferences TTL below the KV floor', "'/conferences':      { ttl: 86400,", "'/conferences':      { ttl: 30,"],
  [CBBD, 'scoreboard TTL below the KV floor', "'/scoreboard':       { ttl: 60,", "'/scoreboard':       { ttl: 30,"],
  [CBBD, 'ratings TTL one hour', "'/ratings/adjusted': { ttl: 21600,", "'/ratings/adjusted': { ttl: 3600,"],
  [CBBD, 'teams TTL one hour', "'/teams':            { ttl: 86400,", "'/teams':            { ttl: 3600,"],
  [CBBD, 'scoreboard flipped to metered', "'/scoreboard':       { ttl: 60,    params: {},                 metered: false }", "'/scoreboard':       { ttl: 60,    params: {},                 metered: true }"],
  [CBBD, 'a fifth path, /games, allow-listed', "'/scoreboard':       { ttl: 60,    params: {},                 metered: false },\n};", "'/scoreboard':       { ttl: 60,    params: {},                 metered: false },\n  '/games':            { ttl: 3600,  params: {},                 metered: true },\n};"],
  [CBBD, 'team= accepted on /ratings/adjusted', "'/ratings/adjusted': { ttl: 21600, params: { season: SEASON }, metered: true }", "'/ratings/adjusted': { ttl: 21600, params: { season: SEASON, team: { check: () => null, count: () => 400 } }, metered: true }"],
  [CBBD, 'a parameter accepted by prototype lookup', "if (!Object.hasOwn(route.params, name)) {", "if (!(name in route.params)) {"],
  [CBBD, 'unknown parameters not refused', "if (!Object.hasOwn(route.params, name)) {", "if (false) {"],
  [CBBD, 'a repeated parameter is allowed', "if (vs.length > 1) return", "if (vs.length > 99) return"],
  [CBBD, 'an absent-but-empty parameter is read as absent', "    if (vs.length === 0) continue;", "    if (vs.length === 0 || vs[0] === '') continue;"],
  [CBBD, 'season floor 1900', "const SEASON_FIRST = 1949;", "const SEASON_FIRST = 1900;"],
  [CBBD, 'season ceiling two years out', "const n = Number(v), last = now.getUTCFullYear() + 1;", "const n = Number(v), last = now.getUTCFullYear() + 2;"],
  [CBBD, 'season is any number', "if (!/^\\d{4}$/.test(v))", "if (!/^\\d+$/.test(v))"],
  [CBBD, 'season check never fails', "return n < SEASON_FIRST || n > last ?", "return false && n < SEASON_FIRST || n > last ?"],
  [CBBD, 'the parameter is forwarded unsorted and unvalidated (value taken from the raw query)', "query.push(`${name}=${vs[0]}`);", "query.push(`${name}=${vs[0]}${vs[0].length > 99 ? 'x' : ''}x`);"],
  [CBBD, 'the key is not trimmed', "env.CBBD_API_KEY.trim() : ''", "env.CBBD_API_KEY : ''"],
  [CBBD, 'the key shape is anything', "return /^[\\x21-\\x7e]+$/.test(raw) ?", "return /^.+$/s.test(raw) ?"],
  [CBBD, 'an empty key is invalid, not missing', "if (raw === '') return { state: 'unset', key: null };", "if (raw === '') return { state: 'invalid', key: null };"],
  [CBBD, 'a missing key is not a 503', "if (k.state === 'unset') return text(503, 'key-missing',", "if (k.state === 'unset') return text(500, 'key-missing',"],
  [CBBD, 'a missing key falls through to a request with no key', "if (k.state === 'unset') return text(503, 'key-missing', 'CBBD_API_KEY is not set on this Worker');", ""],
  [CBBD, 'the invalid key is echoed', "'CBBD_API_KEY is not one printable-ASCII token')", "`CBBD_API_KEY is not one printable-ASCII token: ${env.CBBD_API_KEY}`)"],
  [CBBD, 'no KV binding falls through to a crash', "if (!kv) return text(503, 'cache-missing', 'the KALI_CACHE KV binding is not available');", ""],
  [CBBD, 'CORS left off the refusals', "'X-RELAY-Error': `cbbd-${code}`, ...cors, ...extra },", "'X-RELAY-Error': `cbbd-${code}`, ...extra },"],
  [CBBD, 'the refusal is not JSON', "status, headers: { 'Content-Type': 'application/json', 'X-RELAY-Error'", "status, headers: { 'Content-Type': 'text/plain', 'X-RELAY-Error'"],
  [CBBD, 'the path allow-list is by prefix', "if (!Object.hasOwn(CBBD_ROUTES, subpath)) {", "if (!Object.keys(CBBD_ROUTES).some(p => subpath.startsWith(p))) {"],
  // ── round 2: refusal memory by what it means, what the cache and the memory key on, who wins, what a hit says of its age ──
  [CBBD, 'refusalTtl: a 404 is remembered for a minute, not the route TTL', "if ([400, 404, 410, 422].includes(status))", "if ([400, 410, 422].includes(status))"],
  [CBBD, 'refusalTtl: a 400 is remembered for a minute', "if ([400, 404, 410, 422].includes(status))", "if ([404, 410, 422].includes(status))"],
  [CBBD, 'refusalTtl: a 410 is remembered for a minute', "if ([400, 404, 410, 422].includes(status))", "if ([400, 404, 422].includes(status))"],
  [CBBD, 'refusalTtl: a 422 is remembered for a minute', "if ([400, 404, 410, 422].includes(status))", "if ([400, 404, 410].includes(status))"],
  [CBBD, 'refusalTtl: a 402 is remembered as a client error about the URL', "if ([400, 404, 410, 422].includes(status))", "if ([400, 402, 404, 410, 422].includes(status))"],
  [CBBD, 'refusalTtl: a 401 is remembered for a minute', "if (status === 401 || status === 403) return 300;", "if (status === 403) return 300;"],
  [CBBD, 'refusalTtl: a 403 is remembered for a minute', "if (status === 401 || status === 403) return 300;", "if (status === 401) return 300;"],
  [CBBD, 'refusalTtl: a 401 or 403 is remembered for ten minutes', "if (status === 401 || status === 403) return 300;", "if (status === 401 || status === 403) return 600;"],
  [CBBD, 'refusalTtl: a quota 429 is remembered for a minute', "isQuota429(vendorSaid) ? 600 : CBBD_KV_MIN_TTL;", "isQuota429(vendorSaid) ? CBBD_KV_MIN_TTL : CBBD_KV_MIN_TTL;"],
  [CBBD, 'refusalTtl: a quota 429 is remembered for an hour', "isQuota429(vendorSaid) ? 600 : CBBD_KV_MIN_TTL;", "isQuota429(vendorSaid) ? 3600 : CBBD_KV_MIN_TTL;"],
  // The vendor's two documented 429s (collegebasketballdata.com, "Usage and access"): the quota (a long pause) and the in-flight limit (wait for the active requests, then retry), and the third that was MEASURED on 2026-12-02,
  // whose text was neither: it must get the floor. The mutant that gives it the long pause back is the defect the check was written against.
  [CBBD, 'a 429 that is not the quota is remembered for ten minutes (the measured defect: the long pause outlived its cause)', "isQuota429(vendorSaid) ? 600 : CBBD_KV_MIN_TTL;", "isQuota429(vendorSaid) ? 600 : 600;"],
  [CBBD, 'every 429 is the long pause: the quota text is not told apart', "return isQuota429(vendorSaid) ? 600 : CBBD_KV_MIN_TTL;", "return 600;"],
  [CBBD, 'every 429 is the short pause: the quota is not told apart', "return isQuota429(vendorSaid) ? 600 : CBBD_KV_MIN_TTL;", "return CBBD_KV_MIN_TTL;"],
  [CBBD, 'the quota text match is case-sensitive', "/monthly call quota exceeded/i.test(String(vendorSaid))", "/monthly call quota exceeded/.test(String(vendorSaid))"],
  [CBBD, 'any text that says quota is the monthly quota', "/monthly call quota exceeded/i.test(String(vendorSaid))", "/quota/i.test(String(vendorSaid))"],
  [CBBD, 'the quota text is the concurrency text again (the first version\'s test)', "/monthly call quota exceeded/i.test(String(vendorSaid))", "!/too many concurrent requests/i.test(String(vendorSaid))"],
  [CBBD, 'the 429 kind label always says quota', "isQuota429(said) ? 'quota' : 'other'", "'quota'"],
  [CBBD, 'the 429 kind label always says other', "isQuota429(said) ? 'quota' : 'other'", "'other'"],
  [CBBD, 'the 429 kind label is the vendor\'s own words', "console.warn('[CBBD] vendor 429 kind', isQuota429(said) ? 'quota' : 'other');", "console.warn('[CBBD] vendor 429 kind', said);"],
  [CBBD, 'the 429 kind is not logged', "    if (up.status === 429) console.warn('[CBBD] vendor 429 kind', isQuota429(said) ? 'quota' : 'other');   // a label for what it said, never what it said\n", ""],
  [CBBD, 'every vendor refusal is labelled, not only the 429', "    if (up.status === 429) console.warn('[CBBD] vendor 429 kind', isQuota429(said) ? 'quota' : 'other');", "    console.warn('[CBBD] vendor 429 kind', isQuota429(said) ? 'quota' : 'other');"],
  [CBBD, 'the 429 body is never read', "if (up.status === 429) { try { said = (await up.text()).slice(0, 300); } catch (_) { said = ''; } }", "/* not read */"],
  [CBBD, 'the 429 body read is not guarded: a body that fails mid-read is a throw', "try { said = (await up.text()).slice(0, 300); } catch (_) { said = ''; }", "said = (await up.text()).slice(0, 300);"],
  [CBBD, 'refusalTtl: a 5xx is remembered for the route TTL', "  return CBBD_KV_MIN_TTL;\n}", "  return routeTtl;\n}"],
  [CBBD, 'the refusal is remembered without its own TTL', "await remember(up.status, refusalTtl(up.status, req.ttl, said));", "await remember(up.status);"],
  [CBBD, 'the refusal TTL is computed from the status 200', "await remember(up.status, refusalTtl(up.status, req.ttl, said));", "await remember(up.status, refusalTtl(200, req.ttl, said));"],
  [CBBD, 'a vendor that does not answer is not remembered', "    await remember('network');\n    return unreached('relay-cbbd');", "    return unreached('relay-cbbd');"],
  [CBBD, 'a body that fails mid-read is not remembered', "    await remember('body');\n    return unread('relay-cbbd');", "    return unread('relay-cbbd');"],
  [CBBD, 'a remembered network failure is never read back', "    if (missed === 'network') return unreached('relay-cbbd-kv');\n", ""],
  [CBBD, 'a remembered body failure is never read back', "    if (missed === 'body') return unread('relay-cbbd-kv');\n", ""],
  [CBBD, 'a remembered network failure is read back as a body failure', "    if (missed === 'network') return unreached('relay-cbbd-kv');", "    if (missed === 'network') return unread('relay-cbbd-kv');"],
  [CBBD, 'a 300 is not a redirect (it is passed on as a 300)', "if (up.status >= 300 && up.status < 400) {", "if (up.status > 300 && up.status < 400) {"],
  [CBBD, 'a 399 is not a redirect', "if (up.status >= 300 && up.status < 400) {", "if (up.status >= 300 && up.status < 399) {"],
  [CBBD, 'a 304 is read as a body', "if (up.status >= 300 && up.status < 400) {", "if (up.status >= 300 && up.status < 400 && up.status !== 304) {"],
  [CBBD, 'the memory accepts 399', "if (s >= 400 && s <= 599) return refused(s, 'relay-cbbd-kv');", "if (s >= 399 && s <= 599) return refused(s, 'relay-cbbd-kv');"],
  [CBBD, 'the memory does not accept 400', "if (s >= 400 && s <= 599) return refused(s, 'relay-cbbd-kv');", "if (s >= 401 && s <= 599) return refused(s, 'relay-cbbd-kv');"],
  [CBBD, 'the memory accepts 600', "if (s >= 400 && s <= 599) return refused(s, 'relay-cbbd-kv');", "if (s >= 400 && s <= 600) return refused(s, 'relay-cbbd-kv');"],
  [CBBD, 'the memory does not accept 599', "if (s >= 400 && s <= 599) return refused(s, 'relay-cbbd-kv');", "if (s >= 400 && s <= 598) return refused(s, 'relay-cbbd-kv');"],
  [CBBD, 'the memory value is read as any number (hex, exponent, spaces, floats)', "const s = /^\\d{3}$/.test(missed) ? Number(missed) : NaN;", "const s = Number(missed);"],
  [CBBD, 'the memory value is matched by its start only', "const s = /^\\d{3}$/.test(missed) ? Number(missed) : NaN;", "const s = /^\\d{3}/.test(missed) ? parseInt(missed) : NaN;"],
  [CBBD, 'the memory is written as a number, not a string', "kv.put(MISS + req.url, String(what)", "kv.put(MISS + req.url, what"],
  [CBBD, 'a refusal remembered for one URL refuses every URL of the path (memory key without the query, on write)', "kv.put(MISS + req.url, String(what)", "kv.put(MISS + req.url.split('?')[0], String(what)"],
  [CBBD, 'a refusal remembered for one URL refuses every URL of the path (memory key without the query, on read)', "if (hit === null) missed = await kv.get(MISS + req.url);", "if (hit === null) missed = await kv.get(MISS + req.url.split('?')[0]);"],
  [CBBD, 'the cache key has no query (read)', "const got = await kv.getWithMetadata(req.url);", "const got = await kv.getWithMetadata(req.url.split('?')[0]);"],
  [CBBD, 'the cache key has no query (write)', "await kv.put(req.url, body, {", "await kv.put(req.url.split('?')[0], body, {"],
  [CBBD, 'a remembered failure wins over a stored answer (the memory is read first, always)',
    ["    if (hit === null) missed = await kv.get(MISS + req.url);", "  if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, remembered);\n  if (typeof missed === 'string') {"],
    ["    missed = await kv.get(MISS + req.url);", "  if (typeof missed === 'string' && /^\\d{3}$/.test(missed) && Number(missed) >= 400) return refused(Number(missed), 'relay-cbbd-kv');\n  if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, remembered);\n  if (typeof missed === 'string') {"]],
  [CBBD, 'an empty stored value is served as the answer', "hit = got && got.value ? got.value : null;", "hit = got && got.value !== null ? got.value : null;"],
  [CBBD, 'a hit says the route\'s whole TTL, not what is left', "const left = proxy === 'relay-cbbd-kv' ? (age === null ? 0 : Math.max(0, req.ttl - age)) : req.ttl;", "const left = req.ttl;"],
  [CBBD, 'a hit of unknown age says a whole life', "(age === null ? 0 : Math.max(0, req.ttl - age))", "(age === null ? req.ttl : Math.max(0, req.ttl - age))"],
  [CBBD, 'the life left can go negative', "Math.max(0, req.ttl - age)", "(req.ttl - age)"],
  [CBBD, 'a stamp in the future gives a negative age', "Math.max(0, Math.round((Date.now() - t) / 1000))", "Math.round((Date.now() - t) / 1000)"],
  [CBBD, 'an unreadable stamp is an age of NaN', "const age = Number.isFinite(t) ?", "const age = true ?"],
  [CBBD, 'a stamp that is not a string is parsed anyway', "const t = typeof at === 'string' ? Date.parse(at) : NaN;", "const t = Date.parse(at);"],
  [CBBD, 'the written-at header echoes the stored stamp', "'X-FIELD-Data-Written-At': new Date(t).toISOString()", "'X-FIELD-Data-Written-At': String(at)"],
  [CBBD, 'X-Cache-TTL says the route TTL while max-age says what is left', "'X-Cache-TTL': String(left)", "'X-Cache-TTL': String(req.ttl)"],
  [CBBD, 'every answer is marked put-failed', "'X-FIELD-Proxy': proxy,\n                 ...(age === null", "'X-FIELD-Proxy': proxy, 'X-FIELD-Cache': 'put-failed',\n                 ...(age === null"],
  [CBBD, 'a hit is re-serialized', "if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, remembered);", "if (hit !== null) return ok(JSON.stringify(JSON.parse(hit)), 'relay-cbbd-kv', written, remembered);"],
  [CBBD, 'a hit is trimmed', "if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, remembered);", "if (hit !== null) return ok(hit.trim(), 'relay-cbbd-kv', written, remembered);"],
  [CBBD, 'the vendor body is trimmed on its way out', "  return ok(body, 'relay-cbbd', at, rem);\n}", "  return ok(body.trim(), 'relay-cbbd', at, rem);\n}"],
  [CBBD, 'the vendor body is trimmed on its way into the cache', "await kv.put(req.url, body, {", "await kv.put(req.url, body.trim(), {"],
  [CBBD, 'the vendor body is re-serialized on its way into the cache', "await kv.put(req.url, body, {", "await kv.put(req.url, JSON.stringify(JSON.parse(body)), {"],
  [CBBD, 'the key goes to the log through console.log', "console.error('[CBBD] KV write failed:', e && e.name);", "console.log('[CBBD] KV write failed:', k.key);"],
  [CBBD, 'the key goes to the log through console.info', "console.error('[CBBD] vendor read failed:', e && e.name);", "console.info('[CBBD] vendor read failed:', k.key);"],
  [CBBD, 'the thrown error goes to the log whole', "console.error('[CBBD] KV read failed:', e && e.name);", "console.error('[CBBD] KV read failed:', e);"],
  [CBBD, 'the KV put of an answer is not awaited', "try { await kv.put(req.url, body, {", "try { kv.put(req.url, body, {"],
  [CBBD, 'the KV put of a memory is not awaited', "try { await kv.put(MISS + req.url, String(what), { expirationTtl: ttl }); }", "try { kv.put(MISS + req.url, String(what), { expirationTtl: ttl }); }"],
  [CBBD, 'a refusal is remembered without waiting for the write', "await remember(up.status, refusalTtl(up.status, req.ttl, said));", "remember(up.status, refusalTtl(up.status, req.ttl, said));"],
  [CBBD, 'a redirect is remembered without waiting for the write', "up.status); await remember('redirect'); return redirected('relay-cbbd'); }", "up.status); remember('redirect'); return redirected('relay-cbbd'); }"],
  [CBBD, 'a non-JSON body is remembered without waiting for the write', "{ await remember('not-json'); return notJson('relay-cbbd'); }", "{ remember('not-json'); return notJson('relay-cbbd'); }"],
  [CBBD, 'a network failure is remembered without waiting for the write', "    await remember('network');", "    remember('network');"],
  [CBBD, 'a body failure is remembered without waiting for the write', "    await remember('body');", "    remember('body');"],
  // ── round 2, critic: the vendor's remaining-calls number, the exposed headers, the refusal log ──
  [CBBD, 'the remaining-calls value is forwarded without validation', "(typeof v === 'string' && /^\\d{1,9}$/.test(v) ? v : null)", "(typeof v === 'string' ? v : null)"],
  [CBBD, 'the remaining-calls value may have ten or more digits', "/^\\d{1,9}$/.test(v)", "/^\\d+$/.test(v)"],
  [CBBD, 'the remaining-calls value is matched by a digit run anywhere in it', "/^\\d{1,9}$/.test(v)", "/\\d{1,9}/.test(v)"],
  [CBBD, 'the remaining-calls value may be empty', "/^\\d{1,9}$/.test(v)", "/^\\d{0,9}$/.test(v)"],
  [CBBD, 'the remaining-calls value is not kept with the answer', "metadata: rem === null ? { at } : { at, rem } }", "metadata: { at } }"],
  [CBBD, 'a hit does not carry the remaining-calls value', "if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, remembered);", "if (hit !== null) return ok(hit, 'relay-cbbd-kv', written, null);"],
  [CBBD, 'a fresh answer does not carry the remaining-calls value', "  return ok(body, 'relay-cbbd', at, rem);\n}", "  return ok(body, 'relay-cbbd', at, null);\n}"],
  [CBBD, 'a put-failed answer does not carry the remaining-calls value', "return ok(body, 'relay-cbbd', at, rem, { 'X-FIELD-Cache': 'put-failed' });", "return ok(body, 'relay-cbbd', at, null, { 'X-FIELD-Cache': 'put-failed' });"],
  [CBBD, 'a refusal does not pass the remaining-calls value on', "return refused(up.status, 'relay-cbbd', digitsOrNull(up.headers.get('X-CallLimit-Remaining'))); }", "return refused(up.status, 'relay-cbbd'); }"],
  [CBBD, 'the remaining-calls value is read from another header', ["const rem = digitsOrNull(up.headers.get('X-CallLimit-Remaining'));", "refused(up.status, 'relay-cbbd', digitsOrNull(up.headers.get('X-CallLimit-Remaining')))"], ["const rem = digitsOrNull(up.headers.get('X-RateLimit-Remaining'));", "refused(up.status, 'relay-cbbd', digitsOrNull(up.headers.get('X-RateLimit-Remaining')))"]],
  [CBBD, 'X-FIELD-Cache is not exposed', "const EXPOSE = 'X-FIELD-Cache, X-RELAY-Error, X-Cache-TTL, X-CallLimit-Remaining, Retry-After';", "const EXPOSE = 'X-RELAY-Error, X-Cache-TTL, X-CallLimit-Remaining, Retry-After';"],
  [CBBD, 'X-RELAY-Error is not exposed', "const EXPOSE = 'X-FIELD-Cache, X-RELAY-Error, X-Cache-TTL, X-CallLimit-Remaining, Retry-After';", "const EXPOSE = 'X-FIELD-Cache, X-Cache-TTL, X-CallLimit-Remaining, Retry-After';"],
  [CBBD, 'X-Cache-TTL is not exposed', "const EXPOSE = 'X-FIELD-Cache, X-RELAY-Error, X-Cache-TTL, X-CallLimit-Remaining, Retry-After';", "const EXPOSE = 'X-FIELD-Cache, X-RELAY-Error, X-CallLimit-Remaining, Retry-After';"],
  [CBBD, 'X-CallLimit-Remaining is not exposed', "const EXPOSE = 'X-FIELD-Cache, X-RELAY-Error, X-Cache-TTL, X-CallLimit-Remaining, Retry-After';", "const EXPOSE = 'X-FIELD-Cache, X-RELAY-Error, X-Cache-TTL, Retry-After';"],
  [CBBD, 'the exposed list replaces the worker\'s own', "exposed ? `${exposed}, ${EXPOSE}` : EXPOSE", "EXPOSE"],
  [CBBD, 'the exposed list is not set at all', "const cors = { ...cors0, 'Access-Control-Expose-Headers': exposed ? `${exposed}, ${EXPOSE}` : EXPOSE };", "const cors = { ...cors0 };"],
  [CBBD, 'a vendor refusal is not logged', "    console.warn('[CBBD] vendor answered', up.status);\n    let said = '';", "    let said = '';"],
  [CBBD, 'a vendor redirect is not logged', "console.warn('[CBBD] vendor answered', up.status); await remember('redirect');", "await remember('redirect');"],
  [CBBD, 'a vendor refusal is logged with the key', "    console.warn('[CBBD] vendor answered', up.status);\n    let said = '';", "    console.warn('[CBBD] vendor answered', up.status, k.key);\n    let said = '';"],
  [CBBD, 'a vendor refusal is logged with its body', "    console.warn('[CBBD] vendor answered', up.status);\n    let said = '';", "    console.warn('[CBBD] vendor answered', up.status, await up.clone().text());\n    let said = '';"],
  [CBBD, 'a vendor 429 is logged with what the vendor said', "    let said = '';\n    if (up.status === 429) { try { said = (await up.text()).slice(0, 300); } catch (_) { said = ''; } }", "    let said = '';\n    if (up.status === 429) { try { said = (await up.text()).slice(0, 300); console.warn('[CBBD] said', said); } catch (_) { said = ''; } }"],
  // ── the rate limit on the vendor read ──
  [CBBD, 'the rate limiter is never consulted (a herd of cold requests each calls the vendor)', "  const lim = env.CBBD_RATE;\n  if (!lim || typeof lim.limit !== 'function') return text(503, 'limiter-missing', 'the CBBD_RATE rate-limit binding is not available');\n  let allowed;\n  try { allowed = (await lim.limit({ key: req.url })).success === true; } catch (e) {\n    console.error('[CBBD] rate limiter failed:', e && e.name);\n    return text(503, 'limiter-unreadable', 'the rate limiter could not be read, so the vendor was not asked');\n  }\n  if (!allowed) {\n    console.warn('[CBBD] rate limited');\n    return text(429, 'rate-limited', 'too many reads of this URL from the vendor just now: retry in a few seconds', { 'Retry-After': '10', 'X-FIELD-Proxy': 'relay-cbbd' });\n  }\n", ""],
  [CBBD, 'the limiter is consulted before the cache, so a hit spends it too', "  if (!kv) return text(503, 'cache-missing', 'the KALI_CACHE KV binding is not available');\n", "  if (!kv) return text(503, 'cache-missing', 'the KALI_CACHE KV binding is not available');\n  try { await env.CBBD_RATE.limit({ key: req.url }); } catch (_) { /* mutant */ }\n"],
  [CBBD, 'the limiter key is one constant for every URL', "await lim.limit({ key: req.url })", "await lim.limit({ key: 'cbbd' })"],
  [CBBD, 'the limiter is asked with no key', "await lim.limit({ key: req.url })", "await lim.limit({})"],
  [CBBD, 'a limiter that cannot be read lets the read through (fail open)', "    return text(503, 'limiter-unreadable', 'the rate limiter could not be read, so the vendor was not asked');\n", "    allowed = true;\n"],
  [CBBD, 'a missing limiter binding falls through', "if (!lim || typeof lim.limit !== 'function') return text(503, 'limiter-missing',", "if (false) return text(503, 'limiter-missing',"],
  [CBBD, 'any answer from the limiter counts as allowed', "(await lim.limit({ key: req.url })).success === true", "!!(await lim.limit({ key: req.url }))"],
  [CBBD, 'a refused read is a 503', "return text(429, 'rate-limited',", "return text(503, 'rate-limited',"],
  [CBBD, 'a refused read is remembered like a vendor refusal', "    console.warn('[CBBD] rate limited');\n", "    console.warn('[CBBD] rate limited'); await remember(429);\n"],
  [CBBD, 'a refused read has no Retry-After', "{ 'Retry-After': '10', 'X-FIELD-Proxy': 'relay-cbbd' }", "{ 'X-FIELD-Proxy': 'relay-cbbd' }"],
  [CBBD, 'Retry-After is not exposed to a browser', "X-CallLimit-Remaining, Retry-After';", "X-CallLimit-Remaining';"],
  [CBBD, 'the limiter\'s own words are echoed', "'the rate limiter could not be read, so the vendor was not asked');", "String(e && e.message));"],
  [CBBD, 'the key goes to the log on a refused read', "console.warn('[CBBD] rate limited');", "console.warn('[CBBD] rate limited', k.key);"],
  // ── src/index.js ───────────────────────────────────────────────────────────────────────────────────────────────────
  // The /cbbd route is GONE (owner order, 2026-12-12): each mutant puts it back, in a form it has had or could be given, and R26 (through the real worker) must go red. The first anchor restores the
  // two imports the route used; the second is where the block goes.
  [INDEX, 'the route is back, behind the admin bearer, exactly as it was until 2026-12-12', ["import { cbbdBoard } from './cbbd.js';", "        if (pathname.startsWith('/espn-gambit')) {"], ["import { cbbdUrl, cbbdServe, cbbdBoard } from './cbbd.js';", "        if (pathname.startsWith('/cbbd/')) {\n            if (!mcpBearerMatches(request.headers.get('Authorization'), env)) {\n                return new Response(JSON.stringify({ error: 'unauthorized', message: 'this route is not public' }),\n                    { status: 401, headers: { ...CORS, 'Content-Type': 'application/json', 'X-RELAY-Error': 'cbbd-unauthorized' } });\n            }\n            return cbbdServe(cbbdUrl(pathname.slice('/cbbd'.length), url.searchParams), env, CORS);\n        }\n        if (pathname.startsWith('/espn-gambit')) {"]],
  [INDEX, 'the route is back and PUBLIC (no bearer): the raw proxy the vendor\'s Terms of Use sections 2 and 5 do not allow', ["import { cbbdBoard } from './cbbd.js';", "        if (pathname.startsWith('/espn-gambit')) {"], ["import { cbbdUrl, cbbdServe, cbbdBoard } from './cbbd.js';", "        if (pathname.startsWith('/cbbd/')) {\n            return cbbdServe(cbbdUrl(pathname.slice('/cbbd'.length), url.searchParams), env, CORS);\n        }\n        if (pathname.startsWith('/espn-gambit')) {"]],
  [INDEX, 'a 401 stub stands where the route was (the route is refused, not removed: the catch-all never answers)', "        if (pathname.startsWith('/espn-gambit')) {", "        if (pathname.startsWith('/cbbd/')) {\n            return new Response(JSON.stringify({ error: 'unauthorized', message: 'this route is not public' }), { status: 401, headers: { ...CORS, 'Content-Type': 'application/json' } });\n        }\n        if (pathname.startsWith('/espn-gambit')) {"],
  // 2026-12-12: the football board has no route of its own either. R26d-f (through the real worker) go red when one appears, in any answering form.
  [INDEX, 'a /cfbd/ route answers 200 (a raw football proxy appears)', "        if (pathname.startsWith('/espn-gambit')) {", "        if (pathname.startsWith('/cfbd/')) {\n            return new Response(JSON.stringify([]), { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } });\n        }\n        if (pathname.startsWith('/espn-gambit')) {"],
  [INDEX, 'a /cfbd/ route answers 401 (refused, not removed: the catch-all never answers)', "        if (pathname.startsWith('/espn-gambit')) {", "        if (pathname.startsWith('/cfbd/')) {\n            return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { ...CORS, 'Content-Type': 'application/json' } });\n        }\n        if (pathname.startsWith('/espn-gambit')) {"],
  ['route-provenance.js', 'the /cbbd/ manifest entry is back (a route that does not exist is declared)', '  "/cfl/": { k: "upstream", s: "cflscoreboard.cfl.ca + echo.pims.cfl.ca + www.cfl.ca", p: 1 },\n', '  "/cbbd/": { k: "upstream", s: "api.collegebasketballdata.com", p: 1 },\n  "/cfl/": { k: "upstream", s: "cflscoreboard.cfl.ca + echo.pims.cfl.ca + www.cfl.ca", p: 1 },\n'],
  [INDEX, "the ask's own query: limit=50 alone (the featured subset)", "espnQuery: 'groups=50&limit=400' }", "espnQuery: 'limit=50' }"],
  [INDEX, 'no espnQuery (the bare, featured board)', ", espnQuery: 'groups=50&limit=400' }", " }"],
  [INDEX, 'groups=50 without a limit', "espnQuery: 'groups=50&limit=400' }", "espnQuery: 'groups=50' }"],
  [INDEX, 'the URL builder ignores espnQuery', "${espnDate}${cfg.espnQuery ? `&${cfg.espnQuery}` : ''}`;", "${espnDate}`;"],
  [INDEX, 'the Division I query on every sport', "${espnDate}${cfg.espnQuery ? `&${cfg.espnQuery}` : ''}`;", "${espnDate}&${cfg.espnQuery || 'groups=50&limit=400'}`;"],
  [INDEX, 'cbb on the football adapter', "espnLeague: 'mens-college-basketball', espnSport: 'basketball',", "espnLeague: 'mens-college-basketball', espnSport: 'football',"],
  [INDEX, 'wrong ESPN league slug', "espnLeague: 'mens-college-basketball', espnSport: 'basketball',", "espnLeague: 'womens-college-basketball', espnSport: 'basketball',"],
  [INDEX, 'cbb has four periods', "const regulation = isCbb ? 2 : 4;", "const regulation = 4;"],
  [INDEX, 'cbb labelled in quarters', "`${isCbb ? 'H' : 'Q'}${period}`", "`Q${period}`"],
  [INDEX, 'the quarter sports labelled in halves', "`${isCbb ? 'H' : 'Q'}${period}`", "`H${period}`"],
  [INDEX, 'the quarter sports get two regulation periods', "const regulation = isCbb ? 2 : 4;", "const regulation = 2;"],
  [INDEX, 'the first cbb overtime is numbered', "`OT${period - regulation > 1 ? period - regulation : ''}`", "`OT${period - regulation}`"],
  [INDEX, 'cbb is not recognised', "const isCbb = sportKey === 'cbb';", "const isCbb = sportKey === 'cbbx';"],
  [INDEX, 'AFL is put on the cbb branch (halves and curatedRank)', "const isCbb = sportKey === 'cbb';", "const isCbb = sportKey === 'cbb' || sportKey === 'afl';"],
  [INDEX, 'the home rank of an unranked side is omitted, not null', "...(isCbb ? { curatedRank: home.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: home.curatedRank?.current ?? undefined } : {}),"],
  [INDEX, 'the away rank of an unranked side is omitted, not null', "...(isCbb ? { curatedRank: away.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: away.curatedRank?.current ?? undefined } : {}),"],
  [INDEX, 'the home rank of an unranked side is 0', "...(isCbb ? { curatedRank: home.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: home.curatedRank?.current ?? 0 } : {}),"],
  [INDEX, 'the away rank of an unranked side is 0', "...(isCbb ? { curatedRank: away.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: away.curatedRank?.current ?? 0 } : {}),"],
  [INDEX, 'a side with no curatedRank object throws', "...(isCbb ? { curatedRank: home.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: home.curatedRank.current ?? null } : {}),"],
  [INDEX, 'the home abbreviation is blank', "abbr:  home.team?.abbreviation || '',\n            score: parseInt(home.score) || 0,", "abbr:  '',\n            score: parseInt(home.score) || 0,"],
  [INDEX, 'the away abbreviation is blank', "abbr:  away.team?.abbreviation || '',\n            score: parseInt(away.score) || 0,", "abbr:  '',\n            score: parseInt(away.score) || 0,"],
  [INDEX, 'the away name is the home name', "name:  away.team?.displayName  || '',\n            abbr:  away.team?.abbreviation || '',\n            score: parseInt(away.score) || 0,", "name:  home.team?.displayName  || '',\n            abbr:  away.team?.abbreviation || '',\n            score: parseInt(away.score) || 0,"],
  [INDEX, 'the venue is blank on the basketball boards', "        clock,\n        venue:       comp.venue?.fullName || '',\n        situation,\n        linescores: {", "        clock,\n        venue:       '',\n        situation,\n        linescores: {"],
  [INDEX, 'the live situation carries period 0', "quarter:    period,", "quarter:    0,"],
  [INDEX, 'the live situation clock is blank', "        quarter:    period,\n        clock,", "        quarter:    period,\n        clock: '',"],
  [INDEX, 'every basketball sport but nba and wnba is cbb', "const isCbb = sportKey === 'cbb';", "const isCbb = sportKey !== 'nba' && sportKey !== 'wnba';"],
  [INDEX, 'the AFL label is gone', "({ nba: 'NBA', afl: 'AFL', wnba: 'WNBA', cbb: 'NCAAM' })", "({ nba: 'NBA', wnba: 'WNBA', cbb: 'NCAAM' })"],
  [INDEX, 'a cbb request fetches the Odds API', "        const games = espnGames;\n", "        const games = espnGames;\n        if (sport === 'cbb' && env.ODDS_API_KEY) { await fetch('https://api.the-" + "odds-api.com/v4/sports/basketball_ncaab/odds'); }\n"],   // the host is built from two parts: this file is a mutant list, not a caller, and check-odds-calls-guarded.mjs counts any file that names the host
  [INDEX, 'a cbb request writes to D1', "        const games = espnGames;\n", "        const games = espnGames;\n        if (sport === 'cbb' && env.WC2026_DB) { env.WC2026_DB.prepare('INSERT INTO x VALUES (1)'); }\n"],
  [INDEX, 'a cbb request signals a Durable Object', "        const games = espnGames;\n", "        const games = espnGames;\n        if (sport === 'cbb' && env.GAME_DO) { env.GAME_DO.idFromName('x'); }\n"],
  [INDEX, 'the BSD live read is not gated off for cbb', "if (env.BSD_API_TOKEN && sport !== 'cbb') {", "if (env.BSD_API_TOKEN) {"],
  [INDEX, 'the BSD live read is off for every sport', "if (env.BSD_API_TOKEN && sport !== 'cbb') {", "if (env.BSD_API_TOKEN && false) {"],
  [INDEX, 'the BSD live read is on for cbb alone', "if (env.BSD_API_TOKEN && sport !== 'cbb') {", "if (env.BSD_API_TOKEN && sport === 'cbb') {"],
  [INDEX, 'cbb labelled WNBA (the adapter default)', "wnba: 'WNBA', cbb: 'NCAAM' })", "wnba: 'WNBA' })"],
  [INDEX, 'cbb labelled NCAAF', "cbb: 'NCAAM' })", "cbb: 'NCAAF' })"],
  [INDEX, 'the home rank is the away rank', "...(isCbb ? { curatedRank: home.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: away.curatedRank?.current ?? null } : {}),"],
  [INDEX, 'the away rank is the home rank', "...(isCbb ? { curatedRank: away.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: home.curatedRank?.current ?? null } : {}),"],
  [INDEX, 'the rank is the whole object, not the number', "...(isCbb ? { curatedRank: home.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: home.curatedRank ?? null } : {}),"],
  [INDEX, 'an unranked team is 0, not the 99 ESPN sends', "...(isCbb ? { curatedRank: home.curatedRank?.current ?? null } : {}),", "...(isCbb ? { curatedRank: (home.curatedRank?.current === 99 ? 0 : home.curatedRank?.current) ?? null } : {}),"],
  [INDEX, 'the rank on every basketball sport', "...(isCbb ? { curatedRank: home.curatedRank?.current ?? null } : {}),", "...({ curatedRank: home.curatedRank?.current ?? null }),"],
  // 2026-12-14: every finished game says `final` (docs/CC-CMD-2026-10-24-v2-final-word.md). The row that put `final` on a cbb final is inverted: it puts `post` back on one. 30 spaces are the adaptESPNBasketball alignment.
  [INDEX, 'a cbb final reads `post` again (the word it had until 2026-12-14)', "stt === 'STATUS_FINAL'" + ' '.repeat(30) + "? 'final'", "stt === 'STATUS_FINAL'" + ' '.repeat(30) + "? (sportKey === 'cbb' ? 'post' : 'final')"],
  // ── the board's values (2026-12-02): src/cbbd.js "THE BOARD'S VALUES" and the hook in handleV2Games ───────────────────────────────────────────
  [CBBD, 'board: July 1 does not start the next season', "(month >= 7 ? 1 : 0)", "(month >= 8 ? 1 : 0)"],
  [CBBD, 'board: a month 13 is a day', "month >= 1 && month <= 12 ?", "month >= 1 ?"],
  [CBBD, 'board: text before the day is a day', "/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(day))", "/(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(day))"],
  [CBBD, 'board: text after the day is a day', "/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(String(day))", "/^(\\d{4})-(\\d{2})-(\\d{2})/.exec(String(day))"],
  [CBBD, 'board: the last of two ratings rows for a team wins', "rated.set(k, rated.has(k) ? null : r);", "rated.set(k, r);"],
  [CBBD, 'board: the first of two ratings rows for a team wins', "rated.set(k, rated.has(k) ? null : r);", "rated.set(k, rated.has(k) ? rated.get(k) : r);"],
  [CBBD, 'board: the last of two team rows for an ESPN id wins', "claimed.set(k, claimed.has(k) ? null : t);", "claimed.set(k, t);"],
  [CBBD, 'board: an empty conference is a conference', "typeof t.conference === 'string' && t.conference.trim() !== '' ? t.conference : null", "typeof t.conference === 'string' ? t.conference : null"],
  [CBBD, 'board: a rating that is not a number is passed on', "r !== null && isNum(r.netRating) ? r.netRating : null", "r !== null && r.netRating !== undefined && r.netRating !== null ? r.netRating : null"],
  [CBBD, 'board: a rank that is not a number is passed on', "isRow(r.rankings) && isNum(r.rankings.net) ? r.rankings.net : null", "isRow(r.rankings) && r.rankings.net !== undefined && r.rankings.net !== null ? r.rankings.net : null"],
  [CBBD, 'board: Infinity and NaN are numbers', "const isNum = (v) => typeof v === 'number' && Number.isFinite(v);", "const isNum = (v) => typeof v === 'number';"],
  [CBBD, 'board: the rank is the offense rank', "isRow(r.rankings) && isNum(r.rankings.net) ? r.rankings.net : null", "isRow(r.rankings) && isNum(r.rankings.offense) ? r.rankings.offense : null"],
  [CBBD, 'board: teams are keyed by their own id, not the ESPN id', "const k = idOf(t.sourceId);", "const k = idOf(t.id);"],
  [CBBD, 'board: ratings are keyed by season', "const k = idOf(r.teamId);", "const k = idOf(r.season);"],
  [CBBD, 'board: a team is rated by its ESPN id', "const rk = idOf(t.id);", "const rk = idOf(t.sourceId);"],
  [CBBD, 'board: the map has a prototype', "const map = Object.create(null);", "const map = {};"],
  [CBBD, 'board: a team two rows claim is counted as joinable', "return { map, teams: claimed.size - ambiguous, ambiguous, refused };", "return { map, teams: claimed.size, ambiguous, refused };"],
  [CBBD, 'board: a side named constructor is a team', "k !== '' && Object.hasOwn(map, k)) {", "k !== '' && (k in map)) {"],
  [CBBD, 'board: an unjoined side has no cbbd key', "        joined++;\n      } else side.cbbd = null;", "        joined++;\n      }"],
  [CBBD, 'board: a joined side shares the map entry', ATTACH, "side.cbbd = m;"],
  [CBBD, 'board: a joined side carries a seventh key', "adjusted: isRow(m.adjusted) ? structuredClone(m.adjusted) : null };", "adjusted: isRow(m.adjusted) ? structuredClone(m.adjusted) : null, offense: 1 };"],
  // 2026-12-03, the owner's answer "Add offense and defense ratings": each new field must be protected the way the net rating is.
  [CBBD, 'board: a joined side loses the offensive rating', ", offensiveRating: m.offensiveRating, defensiveRating: m.defensiveRating, adjusted:", ", defensiveRating: m.defensiveRating, adjusted:"],
  [CBBD, 'board: a joined side loses the defensive rating', "offensiveRating: m.offensiveRating, defensiveRating: m.defensiveRating, adjusted:", "offensiveRating: m.offensiveRating, adjusted:"],
  [CBBD, 'board: the offensive and defensive ratings are swapped', "offensiveRating: m.offensiveRating, defensiveRating: m.defensiveRating, adjusted:", "offensiveRating: m.defensiveRating, defensiveRating: m.offensiveRating, adjusted:"],
  // 2026-12-12, the owner's order "every field in /ratings/adjusted ... we want it all": `adjusted` is the whole ratings row, copied and bounded.
  [CBBD, 'board: a joined side loses `adjusted`', ", adjusted: isRow(m.adjusted) ? structuredClone(m.adjusted) : null };", " };"],
  [CBBD, 'board: `adjusted` is the map\'s own object (changing a side changes the map)', "adjusted: isRow(m.adjusted) ? structuredClone(m.adjusted) : null };", "adjusted: m.adjusted };"],
  [CBBD, 'board: a map entry with no `adjusted` crashes or loses the key instead of null', "adjusted: isRow(m.adjusted) ? structuredClone(m.adjusted) : null };", "adjusted: structuredClone(m.adjusted) };"],
  [CBBD, 'board: `adjusted` is built from the flat values, not the row', "      adjusted,\n    };", "      adjusted: r !== null ? { netRating: r.netRating } : null,\n    };"],
  [CBBD, 'board: `adjusted` keeps the season, the team id and the name', "plainRow(r, ['season', 'teamId', 'team'])", "plainRow(r, [])"],
  [CBBD, 'board: `adjusted` drops only the season', "plainRow(r, ['season', 'teamId', 'team'])", "plainRow(r, ['season'])"],
  [CBBD, 'board: `adjusted` keeps the team id', "plainRow(r, ['season', 'teamId', 'team'])", "plainRow(r, ['season', 'team'])"],
  [CBBD, 'board: `adjusted` keeps the name', "plainRow(r, ['season', 'teamId', 'team'])", "plainRow(r, ['season', 'teamId'])"],
  [CBBD, 'board: `adjusted` is the team table\'s row', "const adjusted = r !== null ? plainRow(r, ['season', 'teamId', 'team']) : null;", "const adjusted = plainRow({ id: t.id, conference: t.conference }, []);"],
  [CBBD, 'board: a refused row is not counted', "    if (r !== null && adjusted === null) refused++;\n", ""],
  [CBBD, 'board: a team with no row is counted as refused', "if (r !== null && adjusted === null) refused++;", "if (adjusted === null) refused++;"],
  [CBBD, 'board: the map does not report what it refused', "return { map, teams: claimed.size - ambiguous, ambiguous, refused };", "return { map, teams: claimed.size - ambiguous, ambiguous };"],
  [CBBD, 'board: an offensive rating that is not a number is passed on', "r !== null && isNum(r.offensiveRating) ? r.offensiveRating : null", "r !== null && r.offensiveRating !== undefined && r.offensiveRating !== null ? r.offensiveRating : null"],
  [CBBD, 'board: a defensive rating that is not a number is passed on', "r !== null && isNum(r.defensiveRating) ? r.defensiveRating : null", "r !== null && r.defensiveRating !== undefined && r.defensiveRating !== null ? r.defensiveRating : null"],
  [CBBD, 'board: the offensive rating is the net rating', "r !== null && isNum(r.offensiveRating) ? r.offensiveRating : null", "r !== null && isNum(r.netRating) ? r.netRating : null"],
  [CBBD, 'board: the defensive rating is the defense RANK', "r !== null && isNum(r.defensiveRating) ? r.defensiveRating : null", "r !== null && isRow(r.rankings) && isNum(r.rankings.defense) ? r.rankings.defense : null"],
  [CBBD, 'board: a team with no ratings row reads 0 for the offensive rating', "r !== null && isNum(r.offensiveRating) ? r.offensiveRating : null", "r !== null && isNum(r.offensiveRating) ? r.offensiveRating : 0"],
  [CBBD, 'board: the map is kept under the old key (v2 maps lack `adjusted`)', "const BOARD_KEY = 'cbbd-board:v3:';", "const BOARD_KEY = 'cbbd-board:v2:';"],
  [CBBD, 'board: the route\'s code is not stripped from the reason', "code.slice('cbbd-'.length) : resp.status", "code : resp.status"],
  [CBBD, 'board: a vendor object is read as rows', "  if (!Array.isArray(rows)) return { ok: false, why: `${name}-not-an-array` };\n", ""],
  [CBBD, 'board: a body that is not JSON throws', "  try { rows = await resp.json(); } catch (_) { return { ok: false, why: `${name}-not-json` }; }", "  rows = await resp.json();"],
  [CBBD, 'board: when the ratings were read is lost', "const at = resp.headers.get('X-FIELD-Data-Written-At');", "const at = null;"],
  [CBBD, 'board: a missing cache binding throws', "  if (!kv) return { ok: false, why: 'cache-missing' };\n", ""],
  [CBBD, 'board: a cache that cannot be read falls through to the vendor', "    return { ok: false, why: 'cache-unreadable' };\n  }\n  if (got &&", "    got = null;\n  }\n  if (got &&"],
  [CBBD, 'board: the kept map is never read', "if (got && typeof got.value === 'string') {", "if (false) {"],
  [CBBD, 'board: the map is never kept', "try { await kv.put(key, JSON.stringify(map), { expirationTtl: BOARD_TTL, metadata: { at: ratings.at } }); } catch (e) {", "try { } catch (e) {"],
  [CBBD, 'board: the map is kept for a day', "const BOARD_TTL = 3600;", "const BOARD_TTL = 86400;"],
  [CBBD, 'board: the map is kept without when it was read', "{ expirationTtl: BOARD_TTL, metadata: { at: ratings.at } }", "{ expirationTtl: BOARD_TTL }"],
  [CBBD, 'board: every season shares one map', "const key = BOARD_KEY + season;", "const key = BOARD_KEY;"],
  [CBBD, 'board: a season with no teams is kept and served', "  if (Object.keys(map).length === 0) return { ok: false, why: 'no-teams-for-season' };\n", ""],
  [CBBD, 'board: a kept map that does not parse throws', "    try { kept = JSON.parse(got.value); } catch (_) { kept = null; }   // a value that does not parse is no memory at all: it is rebuilt below\n", "    kept = JSON.parse(got.value);\n"],
  [CBBD, 'board: a kept array is a map', "if (isRow(kept) && !Array.isArray(kept)) return", "if (isRow(kept)) return"],
  [CBBD, 'board: a refused ratings read is not a failure', "  if (!ratings.ok) return ratings;\n", ""],
  [CBBD, 'board: the vendor reads carry no season', "const params = new URLSearchParams({ season: String(season) });", "const params = new URLSearchParams();"],
  [CBBD, 'board: a map that cannot be written loses the values', "try { await kv.put(key, JSON.stringify(map), { expirationTtl: BOARD_TTL, metadata: { at: ratings.at } }); } catch (e) {\n    console.error('[CBBD] board map write failed:', e && e.name);   // the map was just built: serve it, and the next request builds it again from the cached reads\n  }", "await kv.put(key, JSON.stringify(map), { expirationTtl: BOARD_TTL, metadata: { at: ratings.at } });"],
  [CBBD, 'board: a failed map write logs what the error said', "console.error('[CBBD] board map write failed:', e && e.name);", "console.error('[CBBD] board map write failed:', e && e.message);"],
  [CBBD, 'board: a failed map read logs what the error said', "console.error('[CBBD] board map read failed:', e && e.name);", "console.error('[CBBD] board map read failed:', e && e.message);"],
  [CBBD, 'board: another season\'s board gets values', "  if (season !== cbbdSeasonOf(now.toISOString().slice(0, 10))) return { ok: false, why: 'not-the-current-season', season };\n", ""],
  [CBBD, 'board: a date that is not a day is read', "  if (season === null) return { ok: false, why: 'date-not-a-day' };\n", ""],
  [CBBD, 'board: the source is not the vendor', "source: new URL(CBBD_BASE).host", "source: 'site.api.espn.com'"],
  [CBBD, 'board: the credit line is not the vendor\'s', "credit: CBBD_CREDIT", "credit: 'Data from CBBD'"],
  [CBBD, 'board: the side and join counts are swapped', "credit: CBBD_CREDIT, sides, joined };", "credit: CBBD_CREDIT, sides: joined, joined: sides };"],
  [CBBD, 'board: a failure nothing names breaks the board', "    console.error('[CBBD] board values failed:', e && e.name);\n    return { ok: false, why: 'error', season };", "    throw e;"],
  [INDEX, 'board: a board with no games reads the vendor', "const _cbbd = sport === 'cbb' && games.length > 0 ? await cbbdBoard(games, date, env, undefined, ctx) : null;", "const _cbbd = sport === 'cbb' ? await cbbdBoard(games, date, env, undefined, ctx) : null;"],
  [INDEX, 'board: every sport gets the vendor block', "const _cbbd = sport === 'cbb' && games.length > 0 ? await cbbdBoard(games, date, env, undefined, ctx) : null;", "const _cbbd = games.length > 0 ? await cbbdBoard(games, date, env, undefined, ctx) : null;"],
  [INDEX, 'board: the vendor block is never attached', "const _cbbd = sport === 'cbb' && games.length > 0 ? await cbbdBoard(games, date, env, undefined, ctx) : null;", "const _cbbd = null;"],
  [INDEX, 'board: the envelope does not carry the vendor block', "                ...(_cbbd ? { cbbd: _cbbd } : {}),\n", ""],
  // ── the board never waits on the vendor beyond its bound (2026-12-02, review) ───────────────────────────────────────────────────────────────────────────────────────────�
  [CBBD, 'board latency: the wait is not bounded', "first = await Promise.race([build, late]);", "first = await build;"],
  [CBBD, 'board latency: past the bound the board says something else', "return { ok: false, why: 'building' };", "return { ok: false, why: 'error' };"],
  [CBBD, 'board latency: the build is abandoned past the bound', "  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(keep);\n", ""],
  [CBBD, 'board latency: a missing ctx throws', "if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(keep);", "if (typeof ctx.waitUntil === 'function') ctx.waitUntil(keep);"],
  [CBBD, 'board latency: cbbdBoard drops the ctx', "const v = await cbbdBoardValues(env, season, now, ctx);", "const v = await cbbdBoardValues(env, season, now);"],
  [INDEX, 'board latency: the handler does not pass its ctx', "await cbbdBoard(games, date, env, undefined, ctx)", "await cbbdBoard(games, date, env)"],
  [CBBD, 'board latency: the knob is ignored', "return Number.isInteger(n) && n >= 1 && n <= CBBD_TIMEOUT_MS ? n : CBBD_BOARD_WAIT_MS; };", "return CBBD_BOARD_WAIT_MS; };"],
  [CBBD, 'board latency: a fractional knob is accepted', "Number.isInteger(n) && n >= 1 && n <= CBBD_TIMEOUT_MS", "Number.isFinite(n) && n >= 1 && n <= CBBD_TIMEOUT_MS"],
  [CBBD, 'board latency: a zero knob is accepted', "Number.isInteger(n) && n >= 1 && n <= CBBD_TIMEOUT_MS", "Number.isInteger(n) && n >= 0 && n <= CBBD_TIMEOUT_MS"],
  [CBBD, 'board latency: a knob above the vendor timeout is accepted', "Number.isInteger(n) && n >= 1 && n <= CBBD_TIMEOUT_MS", "Number.isInteger(n) && n >= 1 && n <= CBBD_TIMEOUT_MS + 1"],
  [CBBD, 'board latency: the default wait is one millisecond', "n <= CBBD_TIMEOUT_MS ? n : CBBD_BOARD_WAIT_MS; };", "n <= CBBD_TIMEOUT_MS ? n : 1; };"],
  [CBBD, 'board latency: the default wait is the vendor timeout', "export const CBBD_BOARD_WAIT_MS = 3000;", "export const CBBD_BOARD_WAIT_MS = 20000;"],
  // ── the cbb archive: its own table, the planner, the seeder and the opt-in read (2026-12-02) ─────────────────────────────────────────────────────────────────────────�
  [ARCH, "archive: POSTPONED is not canceled", "status.name === 'STATUS_CANCELED' || status.name === 'STATUS_POSTPONED';", "status.name === 'STATUS_CANCELED';"],
  [ARCH, "archive: CANCELED is not canceled", "status.name === 'STATUS_CANCELED' || status.name === 'STATUS_POSTPONED';", "status.name === 'STATUS_POSTPONED';"],
  [ARCH, "archive: a game in progress with a score is final", "const final = !canceled && status.completed === true && homeScore !== null && awayScore !== null;", "const final = !canceled && homeScore !== null && awayScore !== null;"],
  [ARCH, "archive: a final with a score missing is final", "const final = !canceled && status.completed === true && homeScore !== null && awayScore !== null;", "const final = !canceled && status.completed === true;"],
  [ARCH, "archive: a canceled game can be final", "const final = !canceled && status.completed === true && homeScore !== null && awayScore !== null;", "const final = status.completed === true && homeScore !== null && awayScore !== null;"],
  [ARCH, "archive: a skeleton carries the home score", "home_score: final ? homeScore : null, away_score: final ? awayScore : null,", "home_score: homeScore, away_score: final ? awayScore : null,"],
  [ARCH, "archive: a skeleton carries the away score", "home_score: final ? homeScore : null, away_score: final ? awayScore : null,", "home_score: final ? homeScore : null, away_score: awayScore,"],
  [ARCH, "archive: a final has no home score", "home_score: final ? homeScore : null, away_score: final ? awayScore : null,", "home_score: null, away_score: final ? awayScore : null,"],
  [ARCH, "archive: the id has no e before the ESPN id", "id: `${CBB_LABEL}_${date}_e${eventId}`", "id: `${CBB_LABEL}_${date}_${eventId}`"],
  [ARCH, "archive: the league is not CBB", "sport: CBB_LABEL, league: CBB_LABEL, date,", "sport: CBB_LABEL, league: 'NCAAM', date,"],
  [ARCH, "archive: the sport is ESPN NCAAM", "sport: CBB_LABEL, league: CBB_LABEL, date,", "sport: 'NCAAM', league: CBB_LABEL, date,"],
  [ARCH, "archive: the display name is preferred to the short name", "const short = text(x.shortDisplayName); return short !== null ? short : text(x.displayName); };", "const short = text(x.displayName); return short !== null ? short : text(x.shortDisplayName); };"],
  [ARCH, "archive: there is no display-name fallback", "return short !== null ? short : text(x.displayName); };", "return short; };"],
  [ARCH, "archive: broadcasters are joined without a space", "names.join(', ')", "names.join(',')"],
  [ARCH, "archive: only the first broadcaster is kept", "names.join(', ')", "names[0]"],
  [ARCH, "archive: the season slug is never the phase", "phase: text(ev.season && ev.season.slug) !== null ? ev.season.slug : text(comp.notes && comp.notes[0] && comp.notes[0].headline),", "phase: text(comp.notes && comp.notes[0] && comp.notes[0].headline),"],
  [ARCH, "archive: an id that is not a bare number is an event", "!/^\\d+$/.test(eventId) || nameOf(home) === null", "nameOf(home) === null"],
  [ARCH, "archive: a game with a nameless home side is written", "|| nameOf(home) === null || nameOf(away) === null) return { skip: 'unusable' };", "|| nameOf(away) === null) return { skip: 'unusable' };"],
  [ARCH, "archive: a game with a nameless away side is written", "|| nameOf(home) === null || nameOf(away) === null) return { skip: 'unusable' };", "|| nameOf(home) === null) return { skip: 'unusable' };"],
  [ARCH, "archive: home and away are swapped", "const home = teams.find((t) => t && t.homeAway === 'home'), away = teams.find((t) => t && t.homeAway === 'away');", "const home = teams.find((t) => t && t.homeAway === 'away'), away = teams.find((t) => t && t.homeAway === 'home');"],
  [ARCH, "archive: a final with a missing score is not marked unscored", "unscoredFinal: !canceled && status.completed === true && !final,", "unscoredFinal: false,"],
  [ARCH, "archive: date is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];"],
  [ARCH, "archive: home is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['date', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];"],
  [ARCH, "archive: away is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['date', 'home', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];"],
  [ARCH, "archive: home_team_id is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['date', 'home', 'away', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];"],
  [ARCH, "archive: away_team_id is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];"],
  [ARCH, "archive: venue is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'streams', 'phase', 'start_time', 'note'];"],
  [ARCH, "archive: streams is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'phase', 'start_time', 'note'];"],
  [ARCH, "archive: phase is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'start_time', 'note'];"],
  [ARCH, "archive: start_time is not a reason to write", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'start_time', 'note'];", "const REFRESHED = ['date', 'home', 'away', 'home_team_id', 'away_team_id', 'venue', 'streams', 'phase', 'note'];"],
  [ARCH, "archive: a value ESPN omits erases the held one", "REFRESHED.filter((k) => row[k] !== null && row[k] !== undefined && row[k] !== held[k]);", "REFRESHED.filter((k) => row[k] !== held[k]);"],
  [ARCH, "archive: every held row counts as changed", "row[k] !== null && row[k] !== undefined && row[k] !== held[k]);", "row[k] !== null && row[k] !== undefined);"],
  [ARCH, "archive: a game with no held row is not written", "if (!h) { out.upserts.push(p.row); if (p.final) c.finalised++; else c.seeded++; continue; }", "if (!h) { if (p.final) c.finalised++; else c.seeded++; continue; }"],
  [ARCH, "archive: a new final is counted as a skeleton", "if (!h) { out.upserts.push(p.row); if (p.final) c.finalised++; else c.seeded++; continue; }", "if (!h) { out.upserts.push(p.row); c.seeded++; continue; }"],
  [ARCH, "archive: a scored row is rewritten", "if (h.home_score !== null && h.home_score !== undefined) { c.settled++; continue; }", "if (h.home_score !== null && h.home_score !== undefined) { c.settled++; }"],
  [ARCH, "archive: a row scored 0 is unscored", "if (h.home_score !== null && h.home_score !== undefined) { c.settled++; continue; }", "if (h.home_score) { c.settled++; continue; }"],
  [ARCH, "archive: a final held as a skeleton is not written", "if (p.final) { out.upserts.push(p.row); c.finalised++; if (moved) c.moved++; continue; }", "if (p.final) { c.finalised++; if (moved) c.moved++; continue; }"],
  [ARCH, "archive: a moved final is not counted as moved", "if (p.final) { out.upserts.push(p.row); c.finalised++; if (moved) c.moved++; continue; }", "if (p.final) { out.upserts.push(p.row); c.finalised++; continue; }"],
  [ARCH, "archive: a changed skeleton is not written", "out.upserts.push(p.row); c.updated++; if (moved) c.moved++;", "c.updated++; if (moved) c.moved++;"],
  [ARCH, "archive: a moved game is not counted as moved", "out.upserts.push(p.row); c.updated++; if (moved) c.moved++;", "out.upserts.push(p.row); c.updated++;"],
  [ARCH, "archive: a game that did not move is counted as moved", "const moved = h.date !== date;", "const moved = true;"],
  [ARCH, "archive: an unchanged skeleton is written every tick", "if (changedFields(h, p.row).length === 0) { c.settled++; continue; }", "if (false) { c.settled++; continue; }"],
  [ARCH, "archive: a canceled game with a scored row is deleted", "if (h && (h.home_score === null || h.home_score === undefined)) { out.deletes.push(p.eventId); c.removed++; } else c.skipped++;", "if (h) { out.deletes.push(p.eventId); c.removed++; } else c.skipped++;"],
  [ARCH, "archive: a canceled game is never deleted", "if (h && (h.home_score === null || h.home_score === undefined)) { out.deletes.push(p.eventId); c.removed++; } else c.skipped++;", "if (false) { out.deletes.push(p.eventId); c.removed++; } else c.skipped++;"],
  [ARCH, "archive: a game with an unusable event is not counted skipped", "if (p.skip) { c.skipped++; continue; }", "if (p.skip) { continue; }"],
  [ARCH, "archive: a duplicate event is handled twice", "if (seen.has(p.eventId)) { c.duplicates++; continue; }", "if (false) { c.duplicates++; continue; }"],
  [ARCH, "archive: the seen set is never filled", "    seen.add(p.eventId);\n", ""],
  [ARCH, "archive: a final with a score missing is written as a skeleton", "if (p.unscoredFinal) { c.skipped++; continue; }", ""],
  [ARCH, "archive: the delete has no score guard", "WHERE espn_event_id = ? AND home_score IS NULL`;", "WHERE espn_event_id = ?`;"],
  [ARCH, "archive: the held read chunk is 100", "const CHUNK = 90;", "const CHUNK = 100;"],
  [ARCH, "archive: the held read chunk is 45", "const CHUNK = 90;", "const CHUNK = 45;"],
  [ARCH, "archive: the write batch is 100", "i += 50) await db.batch(stmts.slice(i, i + 50));", "i += 100) await db.batch(stmts.slice(i, i + 100));"],
  [ARCH, "archive: the write batch is 25", "i += 50) await db.batch(stmts.slice(i, i + 50));", "i += 25) await db.batch(stmts.slice(i, i + 25));"],
  [ARCH, "archive: the held ids are not de-duplicated", "const ids = [...new Set(eventIds)];", "const ids = [...eventIds];"],
  [ARCH, "archive: a held id is kept as the database sends it", "for (const r of rs.results) held.set(String(r.espn_event_id), r);", "for (const r of rs.results) held.set(r.espn_event_id, r);"],
  [ARCH, "archive: a held answer with no results array is an empty archive", ".bind(...part).all();\n    if (!rs || !Array.isArray(rs.results)) throw new Error('D1 answered without a results array');", ".bind(...part).all();\n    if (!rs || !Array.isArray(rs.results)) rs = { results: [] };"],
  [ARCH, "archive: the deletes are written before the upserts", "const stmts = [...plan.upserts.map((r) => db.prepare(CBB_UPSERT_SQL).bind(...cbbUpsertBinds(r))), ...plan.deletes.map((id) => db.prepare(CBB_DELETE_SQL).bind(id))];", "const stmts = [...plan.deletes.map((id) => db.prepare(CBB_DELETE_SQL).bind(id)), ...plan.upserts.map((r) => db.prepare(CBB_UPSERT_SQL).bind(...cbbUpsertBinds(r)))];"],
  [ARCH, "archive: the binds put the away name first", "r.date, r.home, r.away, r.home_team_id", "r.date, r.away, r.home, r.home_team_id"],
  // 2026-12-03, the `note` column
  [ARCH, "archive: note is not a reason to write", "'phase', 'start_time', 'note'];", "'phase', 'start_time'];"],
  [ARCH, "archive: the held read does not ask for the note", "phase, start_time, note';", "phase, start_time';"],
  [ARCH, "archive: the upsert writes no note", "r.note ?? null, r.home_score];", "null, r.home_score];"],
  [ARCH, "archive: the row takes no note from ESPN", "note: headlineNote(comp),", "note: null,"],
  [ARCH, "archive: the upsert statement lacks the note column", "phase, start_time, note, finalized_at)", "phase, start_time, finalized_at)"],
  [ARCH, "archive: a note not sent erases the held one", "note          = COALESCE(excluded.note, note),", "note          = excluded.note,"],
  [ARCH, "archive: the finalized stamp is made from the away score", "r.note ?? null, r.home_score];", "r.note ?? null, r.away_score];"],
  [ARCH, "archive: the table is not keyed by the ESPN event id", "ON CONFLICT(espn_event_id) DO UPDATE SET", "ON CONFLICT(id) DO UPDATE SET"],
  [ARCH, "archive: a venue ESPN omits erases the held one", "venue         = COALESCE(excluded.venue, venue),", "venue         = excluded.venue,"],
  [ARCH, "archive: a tip time ESPN omits erases the held one", "start_time    = COALESCE(excluded.start_time, start_time),", "start_time    = excluded.start_time,"],
  [ARCH, "archive: a score not sent erases the held one", "home_score    = COALESCE(excluded.home_score, home_score),", "home_score    = excluded.home_score,"],
  [ARCH, "archive: the finalized stamp is overwritten", "finalized_at  = COALESCE(finalized_at, excluded.finalized_at)", "finalized_at  = excluded.finalized_at"],
  [ARCH, "archive: the id does not follow a moved game", "  id            = excluded.id,\n", ""],
  [ARCH, "archive: the date does not follow a moved game", "  date          = excluded.date,\n", ""],
  [ARCH, "archive: the table is made on every call", "  if (ready.has(db)) return;\n", ""],
  [ARCH, "archive: the table is never remembered as made", "  ready.add(db);\n", ""],
  [ARCH, "archive: the table has no date index", "  `CREATE INDEX IF NOT EXISTS idx_${CBB_TABLE}_date ON ${CBB_TABLE}(date)`,\n", ""],
  [ARCH, "archive: the day read is not in tip order", "ORDER BY start_time, espn_event_id", "ORDER BY espn_event_id"],
  [ARCH, "archive: a missing column is served as absent, not null", "[k, r[k] === undefined ? null : r[k]]", "[k, r[k]]"],
  [ARCH, "archive: the read does not make the table first", "  await ensureCbbTable(db);\n  const rs = await db.prepare(`SELECT * FROM ${CBB_TABLE} WHERE date = ?", "  const rs = await db.prepare(`SELECT * FROM ${CBB_TABLE} WHERE date = ?"],
  [ARCH, "archive: a day answer with no results array is an empty day", ".bind(date).all();\n  if (!rs || !Array.isArray(rs.results)) throw new Error('D1 answered without a results array');", ".bind(date).all();\n  if (!rs || !Array.isArray(rs.results)) return [];"],
  [ARCH, "archive: a served row has no phase key", "'bsd_event_id', 'home_team_id', 'away_team_id', 'phase'];", "'bsd_event_id', 'home_team_id', 'away_team_id'];"],
  [ARCH, "archive: a served row has its keys in another order", "export const CBB_ROW_KEYS = ['id', 'sport', 'league', 'date', 'home', 'away',", "export const CBB_ROW_KEYS = ['sport', 'id', 'league', 'date', 'home', 'away',"],
  [INDEX, "seeder: the budget is not checked before a day", "if (Date.now() > deadline) { out.deferredDays++; continue; }\n        let events;", "let events;"],
  [INDEX, "seeder: the budget is not checked after the ESPN read", "if (Date.now() > deadline) { out.deferredDays++; continue; }\n        let held;", "let held;"],
  [INDEX, "seeder: the budget is not checked before the write", "if (Date.now() > deadline) { out.deferredDays++; continue; }\n        try { await writeCbbPlan(env.ARCHIVE_DB, plan); }", "try { await writeCbbPlan(env.ARCHIVE_DB, plan); }"],
  [INDEX, "seeder: the table is not made first", "    try { await ensureCbbTable(env.ARCHIVE_DB); } catch (e) { out.errors++; console.error('[CBB-ARCHIVE] the table is not ready, nothing written:', e && e.message); return out; }\n", ""],
  [INDEX, "seeder: an id that is not a bare number is asked for", ".filter((id) => /^\\d+$/.test(id))", ".filter((id) => id !== '')"],
  [INDEX, "seeder: the seen set is not shared by the days", "const plan = planCbbDay(events, held, date, seen);", "const plan = planCbbDay(events, held, date);"],
  [INDEX, "seeder: a plan with only deletes is not written", "if (plan.upserts.length === 0 && plan.deletes.length === 0) { add(plan.counts); continue; }", "if (plan.upserts.length === 0 || plan.deletes.length === 0) { add(plan.counts); continue; }"],
  [INDEX, "seeder: a day is counted before it is written", "        try { await writeCbbPlan(env.ARCHIVE_DB, plan); }", "        add(plan.counts);\n        try { await writeCbbPlan(env.ARCHIVE_DB, plan); }"],
  [INDEX, "seeder: a day that was written is not counted", "        add(plan.counts);\n    }\n    return out;", "    }\n    return out;"],
  [INDEX, "seeder: the board is the default board, not the Division I one", "&${cfg.espnQuery}`;\n            const r = await fetch(u, { signal: AbortSignal.timeout(8000), cf: { cacheTtl: 15, cacheEverything: true, cacheKey: u } });\n            if (!r.ok) throw new Error(`ESPN answered ${r.status}`);\n            const j = await r.json();\n            if (!j || !Array.isArray(j.events)) throw new Error('ESPN answered without an events array');\n            events = j.events;\n        } catch (e) { out.errors++; console.error(`[CBB-ARCHIVE]", "`;\n            const r = await fetch(u, { signal: AbortSignal.timeout(8000), cf: { cacheTtl: 15, cacheEverything: true, cacheKey: u } });\n            if (!r.ok) throw new Error(`ESPN answered ${r.status}`);\n            const j = await r.json();\n            if (!j || !Array.isArray(j.events)) throw new Error('ESPN answered without an events array');\n            events = j.events;\n        } catch (e) { out.errors++; console.error(`[CBB-ARCHIVE]"],
  [INDEX, "seeder: a refused ESPN read is an empty day", "if (!r.ok) throw new Error(`ESPN answered ${r.status}`);\n            const j = await r.json();\n            if (!j || !Array.isArray(j.events)) throw new Error('ESPN answered without an events array');\n            events = j.events;\n        } catch (e) { out.errors++; console.error(`[CBB-ARCHIVE] ${date}:", "const j = await r.json();\n            if (!j || !Array.isArray(j.events)) throw new Error('ESPN answered without an events array');\n            events = j.events;\n        } catch (e) { out.errors++; console.error(`[CBB-ARCHIVE] ${date}:"],
  [INDEX, "seeder: an ESPN answer with no events array is an empty day", "if (!j || !Array.isArray(j.events)) throw new Error('ESPN answered without an events array');\n            events = j.events;\n        } catch (e) { out.errors++; console.error(`[CBB-ARCHIVE] ${date}: board not read, nothing written:`", "events = Array.isArray(j && j.events) ? j.events : [];\n        } catch (e) { out.errors++; console.error(`[CBB-ARCHIVE] ${date}: board not read, nothing written:`"],
  [INDEX, "context: cbb rows are served to every caller", "const includeCbb = includeRaw !== null && includeRaw.split(',').map((x) => x.trim().toLowerCase()).includes('cbb');", "const includeCbb = true;"],
  [INDEX, "context: cbb rows are never served", "const includeCbb = includeRaw !== null && includeRaw.split(',').map((x) => x.trim().toLowerCase()).includes('cbb');", "const includeCbb = false;"],
  [INDEX, "context: a request with no include list throws", "includeRaw !== null && includeRaw.split(','", "includeRaw.split(','"],
  [INDEX, "context: the include list is not trimmed", "includeRaw.split(',').map((x) => x.trim().toLowerCase()).includes('cbb');", "includeRaw.split(',').map((x) => x.toLowerCase()).includes('cbb');"],
  [INDEX, "context: the include list is case sensitive", "includeRaw.split(',').map((x) => x.trim().toLowerCase()).includes('cbb');", "includeRaw.split(',').map((x) => x.trim()).includes('cbb');"],
  [INDEX, "context: the include list is a prefix match", "includeRaw.split(',').map((x) => x.trim().toLowerCase()).includes('cbb');", "includeRaw.split(',').map((x) => x.trim().toLowerCase()).some((x) => x.startsWith('cbb'));"],
  [INDEX, "context: the include list is not split", "includeRaw.split(',').map((x) => x.trim().toLowerCase()).includes('cbb');", "[includeRaw].map((x) => x.trim().toLowerCase()).includes('cbb');"],
  [INDEX, "context: the cbb rows come first", "payload.games.regular = payload.games.regular.concat(cbbRows);", "payload.games.regular = cbbRows.concat(payload.games.regular);"],
  [INDEX, "context: the cbb rows are not added", "                if (cbbRows.length > 0) payload.games.regular = payload.games.regular.concat(cbbRows);\n", ""],
  [INDEX, "context: the other rows are replaced by the cbb rows", "payload.games.regular = payload.games.regular.concat(cbbRows);", "payload.games.regular = cbbRows;"],
  [INDEX, "context: a failed cbb read is named as another source", "_errors.push({ source: 'cbb', reason: String(e?.message || e) });", "_errors.push({ source: 'regular', reason: String(e?.message || e) });"],
  [INDEX, "context: a failed cbb read is not named", "catch (e) { _errors.push({ source: 'cbb', reason: String(e?.message || e) }); }", "catch (e) { /* silent */ }"],
  // ── teamId (2026-12-02) ──────────────────────────────────────────────────────────────────────────────────────
  [INDEX, 'the home teamId is omitted', "            ...(isCbb ? { teamId: home.team?.id ?? null } : {}),\n", ""],
  [INDEX, 'the away teamId is omitted', "            ...(isCbb ? { teamId: away.team?.id ?? null } : {}),\n", ""],
  [INDEX, 'the home teamId is the away side\'s', "isCbb ? { teamId: home.team?.id ?? null }", "isCbb ? { teamId: away.team?.id ?? null }"],
  [INDEX, 'the away teamId is the home side\'s', "isCbb ? { teamId: away.team?.id ?? null }", "isCbb ? { teamId: home.team?.id ?? null }"],
  [INDEX, 'a home side with no team id is 0, not null', "isCbb ? { teamId: home.team?.id ?? null }", "isCbb ? { teamId: home.team?.id ?? 0 }"],
  [INDEX, 'the home teamId is a number', "isCbb ? { teamId: home.team?.id ?? null }", "isCbb ? { teamId: Number(home.team?.id) ?? null }"],
  [INDEX, 'the teamId is on every basketball sport', "...(isCbb ? { teamId: home.team?.id ?? null } : {}),", "...({ teamId: home.team?.id ?? null }),"],
  // ── color and alternateColor (2026-12-06) ───────────────────────────────────────
  [INDEX, "the home color and alternateColor are omitted", "            ...(isCbb ? { color: validHex(home.team?.color), alternateColor: validHex(home.team?.alternateColor) } : {}),\n", ""],
  [INDEX, "the away color and alternateColor are omitted", "            ...(isCbb ? { color: validHex(away.team?.color), alternateColor: validHex(away.team?.alternateColor) } : {}),\n", ""],
  [INDEX, "the home colours are the away side's", "isCbb ? { color: validHex(home.team?.color), alternateColor: validHex(home.team?.alternateColor) }", "isCbb ? { color: validHex(away.team?.color), alternateColor: validHex(away.team?.alternateColor) }"],
  [INDEX, "the away colours are the home side's", "isCbb ? { color: validHex(away.team?.color), alternateColor: validHex(away.team?.alternateColor) }", "isCbb ? { color: validHex(home.team?.color), alternateColor: validHex(home.team?.alternateColor) }"],
  [INDEX, "the home color is the alternate colour and the alternate colour is the color", "{ color: validHex(home.team?.color), alternateColor: validHex(home.team?.alternateColor) }", "{ color: validHex(home.team?.alternateColor), alternateColor: validHex(home.team?.color) }"],
  [INDEX, "only the home color is forwarded, not its alternateColor", "{ color: validHex(home.team?.color), alternateColor: validHex(home.team?.alternateColor) }", "{ color: validHex(home.team?.color) }"],
  [INDEX, "a malformed hex is passed on as sent", "/.test(v)) ? v.toLowerCase() : null;", "/.test(v)) ? v.toLowerCase() : v;"],
  [INDEX, "a hex is not lower-cased", ".test(v)) ? v.toLowerCase() : null;", ".test(v)) ? v : null;"],
  [INDEX, "a leading # is accepted", "/^[0-9a-fA-F]{6}$/", "/^#?[0-9a-fA-F]{6}$/"],
  [INDEX, "a hex longer than six digits is accepted", "/^[0-9a-fA-F]{6}$/", "/^[0-9a-fA-F]{6,}$/"],
  [INDEX, "a hex of five digits is accepted", "/^[0-9a-fA-F]{6}$/", "/^[0-9a-fA-F]{5,6}$/"],
  [INDEX, "a letter past f is a hex digit", "/^[0-9a-fA-F]{6}$/", "/^[0-9a-zA-Z]{6}$/"],
  [INDEX, "a number is read as a string", "(typeof v === 'string' && /^[0-9a-fA-F]{6}$/.test(v))", "(/^[0-9a-fA-F]{6}$/.test(v))"],
  [INDEX, "an absent colour is undefined, not null", "? v.toLowerCase() : null;", "? v.toLowerCase() : undefined;"],
  [INDEX, "the colours are on every basketball sport", "...(isCbb ? { color: validHex(home.team?.color), alternateColor: validHex(home.team?.alternateColor) } : {}),", "...({ color: validHex(home.team?.color), alternateColor: validHex(home.team?.alternateColor) }),"],
  // ── .github/workflows/deploy.yml ───────────────────────────────────────────────────────────────────────────────────
  ['deploy.yml', 'CBBD_API_KEY missing from the secrets list', "            DATAIMPULSE_PASS\n            CBBD_API_KEY\n        env:", "            DATAIMPULSE_PASS\n        env:"],
  ['deploy.yml', 'CBBD_API_KEY has no env mapping', "          CBBD_API_KEY: ${{ secrets.CBBD_API_KEY }}\n", ""],
  ['deploy.yml', 'CBBD_API_KEY mapped from a secret of another name', "CBBD_API_KEY: ${{ secrets.CBBD_API_KEY }}", "CBBD_API_KEY: ${{ secrets.CBBD_KEY }}"],
  ['deploy.yml', 'CBBD_API_KEY listed twice', "            CBBD_API_KEY\n        env:", "            CBBD_API_KEY\n            CBBD_API_KEY\n        env:"],
  ['deploy.yml', 'the list is gone (the check would read nothing)', "          secrets: |\n            KALI_AFL_TOKEN", "          secrets_x: |\n            KALI_AFL_TOKEN"],
];

const files = { [CBBD]: ['src/cbbd.js', 'utf8'], [ARCH]: ['src/cbb-archive.js', 'utf8'], [INDEX]: ['src/index.js', 'latin1'], 'route-provenance.js': ['src/route-provenance.js', 'utf8'], 'deploy.yml': ['.github/workflows/deploy.yml', 'utf8'] };
const texts = Object.fromEntries(Object.entries(files).map(([k, [p, enc]]) => [k, enc === 'latin1' ? readLatin1(p) : read(p)]));

let caught = 0, survived = 0, errors = 0, notApplied = 0;
// MUTANT_SHARD=k/n runs every n-th mutation starting at k, so a laptop can run the table in parallel (each mutation costs a few seconds of the check's own timers). Unset, it runs them all, as CI does.
const SHARD_RAW = process.env.MUTANT_SHARD;
const SHARD = SHARD_RAW === undefined ? null : /^(\d+)\/(\d+)$/.exec(SHARD_RAW);
if (SHARD_RAW !== undefined && (!SHARD || Number(SHARD[2]) === 0)) { console.error(`MUTANT_SHARD must be k/n with n at least 1, got ${JSON.stringify(SHARD_RAW)}; not running every mutation in its place`); process.exit(2); }
const mine = SHARD ? M.filter((_, i) => i % Number(SHARD[2]) === Number(SHARD[1])) : M;
if (SHARD) console.log(`shard ${SHARD[1]} of ${SHARD[2]}: ${mine.length} of ${M.length} mutations\n`);
for (const [file, label, anchorOrList, toOrList] of mine) {
  // A mutation is ONE anchor and ONE replacement, or two parallel lists of them applied in order (a change that needs two places to be a different program, e.g. reading the
  // memory before the cache). Every anchor must be found exactly once in the text as the earlier ones left it.
  const pairs = Array.isArray(anchorOrList) ? anchorOrList.map((a, i) => [a, toOrList[i]]) : [[anchorOrList, toOrList]];
  const text = texts[file];
  let mutated = text, bad = null;
  for (const [anchor, to] of pairs) {
    const n = mutated.split(anchor).length - 1;
    if (n !== 1) { bad = `anchor found ${n} times in ${file}; a mutation that changes nothing proves nothing`; break; }
    const next = mutated.replace(anchor, () => to);
    if (next === mutated) { bad = 'replacement equals the anchor'; break; }
    mutated = next;
  }
  if (bad) { notApplied++; console.log(`NOT APPLIED  ${label}  (${bad})`); continue; }
  const env = file === 'deploy.yml' ? { DEPLOY_YML: yml(mutated) } : { INDEX_MODULE: tree(file, mutated, files[file][1]) };
  const v = run(env);
  if (v === 'red') { caught++; console.log(`CAUGHT       ${label}`); }
  else if (v === 'pass') { survived++; console.log(`NOT CAUGHT   ${label}`); }
  else { errors++; console.log(`HARNESS ERR  ${label}  (the check crashed or timed out: that is not a catch) ${lastErr}`); }
}
console.log(`\n${mine.length} mutations: ${caught} caught, ${survived} survived, ${errors} harness errors, ${notApplied} not applied`);
process.exit(survived === 0 && errors === 0 && notApplied === 0 ? 0 : 1);
