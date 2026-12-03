#!/usr/bin/env node
// Is the DEPLOYED /cbbd rate limiter live? Run on a runner (the sandbox reaches no workers.dev host), after the deploy that carries the CBBD_RATE binding, as a dispatch of
// .github/workflows/cbbd-limiter-verify.yml.
//
// WHY THIS EXISTS (Rule 61: end to end before done; Rule 87.3: a verification that has to happen after the deploy is a task in the session, not a carry-forward; Rule 89: it names the
// artifact that proves it). src/cbbd.js asks the CBBD_RATE binding before every vendor read and FAILS CLOSED: a binding that is missing or throws is a 503 on every cold read of /cbbd.
// scripts/check-cbbd-proxy.mjs proves the route's logic over a stub limiter. It cannot prove that Cloudflare accepted the binding (wrangler.toml carries it as an UNSAFE binding, the only
// form Wrangler 3.90 takes), that `env.CBBD_RATE.limit` exists in production, or that it ever refuses. This does, with one burst:
//   BURST parallel reads of ONE cold URL, /cbbd/scoreboard (TTL 60 s, the shortest the route has, and a path the vendor did not meter in five readings).
//   The route asks the limiter only on a cache miss with no remembered failure, so a burst against a WARM entry never reaches it. That is NOT OBSERVABLE: it is reported as such and
//   retried after the entry has expired, never counted as a pass.
// There are two passes, and they are not the same claim. `live` needs BOTH sides: at least one read that reached the vendor (the limit is not zero) and at least one refusal of the documented
// shape (the limit is not infinite), and no 503 that names the limiter. `unbound` needs the first side only: every read was served (a vendor read or a cache hit), none was refused, none was an
// error, none was a 503. It shows the binding is present and lets reads through, and it does NOT show the limit is finite. It exists because the platform promises no refusal in any one burst.
// Cloudflare's Workers Rate Limiting page (last updated Nov 12, 2026; read 2026-12-03) says the limits are approximate and apply separately in each location, and, under Accuracy, "if you configure
// 30 requests per 10 seconds, a burst of requests can result in more than 30 calls to `limit()` returning `success: true`" (30 is that page's example, not this binding's 5). The two runs of
// 2026-12-02 that reached the limiter split 7 of 30 refused (SEA) against 0 of 90 (ATL, DFW). The page names a Durable Object for a strict limit, and the owner declined that cap (2026-12-03, "No").
// An `unbound` run ends green WITH a warning annotation and says in its own output what it did not show (Rule 91). Neither pass measures how tight the bound is: this reads from one runner.
// How many reads reached the vendor is printed and recorded, not asserted.
//
// THE ROUTE IS THE ADMIN BEARER'S (2026-12-02: the vendor's Terms of Use, sections 2 and 5, so /cbbd is no longer public). Every read here sends FIELD_MCP_SECRET as a bearer; without it, or with a wrong
// one, the relay answers 401 and the run says so (state `unauthorized`) instead of calling the limiter unobservable. The secret is sent and never printed: the artifact is redacted of it.
//
//   node scripts/cbbd-limiter-verify.mjs --self-test
//   FIELD_MCP_SECRET=... [RELAY=https://...] node scripts/cbbd-limiter-verify.mjs

import { writeFileSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BURST = 30
export const PATH = '/cbbd/scoreboard'

// What one response is. Header names are lower-case (what fetch's Headers iterate as); a status is a number, or 'ERR ...' for a read that did not complete.
// A VENDOR 429 is `x-relay-error: cbbd-429` and is not the limiter's refusal (`cbbd-rate-limited`): counting it as one would pass a world whose limiter does nothing while the pool is empty.
export function classify(r) {
  const h = r && r.headers ? r.headers : {}
  const st = r ? r.status : undefined
  if (st === 200 && h['x-field-proxy'] === 'relay-cbbd') return 'vendor'
  if (st === 200 && h['x-field-proxy'] === 'relay-cbbd-kv') return 'kv'
  if (st === 429 && h['x-relay-error'] === 'cbbd-rate-limited') return 'limited'
  if (st === 503 && typeof h['x-relay-error'] === 'string' && /^cbbd-limiter-/.test(h['x-relay-error'])) return 'limiter-down'
  if (st === 401 && h['x-relay-error'] === 'cbbd-unauthorized') return 'unauthorized'
  return 'other'
}

// The refusal a CLIENT reads (CONTRACTS.md, "429 { error: 'rate-limited' }"): it says how long to wait, and a cross-origin page can read that.
export const wellFormed429 = (r) => {
  const h = r && r.headers ? r.headers : {}
  const expose = typeof h['access-control-expose-headers'] === 'string' ? h['access-control-expose-headers'] : ''
  return h['retry-after'] === '10'
    && h['access-control-allow-origin'] === '*'
    && /(^|,\s*)retry-after\s*(,|$)/i.test(expose)
}

const MEANING = {
  live: 'The binding is present, lets reads through and refuses with the documented shape.',
  unbound: 'Every read was served (a vendor read or a cache hit) and none was refused: the binding is present and lets reads through, and no refusal was observed, so this does NOT show the limit is finite. Cloudflare documents the counts as approximate and per location, so a burst can pass whole.',
  unauthorized: 'The relay refused the admin bearer (a 401): FIELD_MCP_SECRET is missing or wrong in this run, so nothing about the limiter was judged.',
  'limiter-down': 'A 503 named the limiter: the CBBD_RATE binding is missing or throws in production, and /cbbd fails closed on every cold read.',
  'not-observable': 'No read reached the limiter (every one was a cache hit or an error): the entry was warm, so nothing was judged.',
  'never-limited': 'Reads reached the vendor, none was refused by the limiter, and some were neither served nor refused (the vendor\'s own 429, an error, a timeout): the limit did not bind in this burst, and the burst was not clean.',
  'all-refused': 'Every read that reached the limiter was refused and none got through: nothing shows the limit is above zero in this burst.',
  'malformed-429': 'A refusal lacked the documented shape (Retry-After 10, Access-Control-Allow-Origin *, Retry-After in the exposed headers).',
}

export function judgeLimiter(responses) {
  const rs = Array.isArray(responses) ? responses : []
  const counts = { vendor: 0, kv: 0, limited: 0, 'limiter-down': 0, unauthorized: 0, other: 0 }
  const refusals = []
  for (const r of rs) { const c = classify(r); counts[c]++; if (c === 'limited') refusals.push(r) }
  const malformed = refusals.filter((r) => !wellFormed429(r)).length
  let state
  if (counts.unauthorized > 0) state = 'unauthorized'
  else if (counts['limiter-down'] > 0) state = 'limiter-down'
  else if (counts.vendor + counts.limited === 0) state = 'not-observable'
  else if (counts.limited === 0) state = counts.other > 0 ? 'never-limited' : 'unbound'
  else if (counts.vendor === 0) state = 'all-refused'
  else if (malformed > 0) state = 'malformed-429'
  else state = 'live'
  const detail = `${rs.length} reads: ${counts.vendor} reached the vendor, ${counts.kv} were cache hits, ${counts.limited} were refused by the limiter (${malformed} malformed), ${counts['limiter-down']} saw the limiter down, ${counts.unauthorized} were refused for the bearer, ${counts.other} other. ${MEANING[state]}`
  return { ok: state === 'live' || state === 'unbound', state, detail, counts, malformed }
}

// Some states say the BURST was not a fair test (a warm entry, a burst with an error or the vendor's own 429 in it, a limit that was already spent): another burst, after the entry has expired, is the remedy.
// The others are answers about the deployment, and a second burst would only repeat them. `unbound` is one of the others: on the one run that tried it (2026-12-02, ATL and DFW) three bursts in a row
// passed whole, 90 reads and no refusal, so the second and third cost 60 more vendor reads and two minutes and gave no new answer.
export const RETRYABLE = new Set(['not-observable', 'never-limited', 'all-refused'])
const CONCLUSIVE = new Set(['live', 'unbound', 'limiter-down', 'malformed-429', 'unauthorized'])
export function finalVerdict(judged) {
  const j = Array.isArray(judged) ? judged : []
  if (j.length === 0) return { ok: false, state: 'not-run', detail: 'no attempt was made', counts: null }
  return j.find((x) => x && CONCLUSIVE.has(x.state)) ?? j[j.length - 1]
}

// What is recorded of one attempt: counts, never bodies. `cf-ray` ends in the Cloudflare location that answered ('8a1b...-IAD'), and the limiter counts per location, so the locations
// this burst reached are part of what it measured.
export function summarizeAttempt(rs, j, n, ms) {
  const list = Array.isArray(rs) ? rs : []
  const statuses = {}
  for (const r of list) { const k = String(r ? r.status : undefined); statuses[k] = (statuses[k] ?? 0) + 1 }
  const ray = (r) => (r && r.headers && typeof r.headers['cf-ray'] === 'string' ? r.headers['cf-ray'] : '')
  const locations = [...new Set(list.map((r) => ray(r).split('-').pop()).filter((x) => x !== ''))].sort()
  const first = list.find((r) => classify(r) === 'limited')
  const keep = ['x-relay-error', 'retry-after', 'access-control-allow-origin', 'access-control-expose-headers', 'x-field-proxy']
  const sampleRefusal = first ? Object.fromEntries(keep.filter((k) => k in first.headers).map((k) => [k, first.headers[k]])) : null
  return { n, ms, state: j.state, ok: j.ok, detail: j.detail, counts: j.counts, malformed: j.malformed, statuses, locations, sampleRefusal }
}

// ── self-test: each rule is broken on purpose, and only the breakage fails ───────────────────────────────────────────────────────────────────────────────
if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  const R = (status, headers = {}) => ({ status, headers })
  const vendor = () => R(200, { 'x-field-proxy': 'relay-cbbd' })
  const kv = () => R(200, { 'x-field-proxy': 'relay-cbbd-kv' })
  const good = { 'x-relay-error': 'cbbd-rate-limited', 'retry-after': '10', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'X-A, X-B, Retry-After' }
  const refusal = (over = {}) => R(429, { ...good, ...over })
  const without = (k) => { const { [k]: _gone, ...rest } = good; return R(429, rest) }
  const down = (code) => R(503, { 'x-relay-error': `cbbd-${code}` })
  const unauth = () => R(401, { 'x-relay-error': 'cbbd-unauthorized' })
  const rep = (k, f) => Array.from({ length: k }, f)
  const world = (nv, nl, rest = []) => [...rep(nv, vendor), ...rep(nl, () => refusal()), ...rest]
  const st = (rs) => { try { return judgeLimiter(rs).state } catch (e) { return `THREW ${String(e && e.message).slice(0, 50)}` } }
  const okOf = (rs) => { try { return judgeLimiter(rs).ok } catch (_) { return 'THREW' } }
  const countsOf = (rs) => { try { return judgeLimiter(rs).counts } catch (_) { return null } }

  ok(st(world(5, 25)) === 'live' && okOf(world(5, 25)) === true, 'five reads through and twenty-five refused is live')
  ok(st(world(1, 29)) === 'live', 'one read through is enough for the limit to be above zero')
  ok(st(world(29, 1)) === 'live', 'one refusal is enough for the limit to be finite')
  ok(st(rep(30, kv)) === 'not-observable' && okOf(rep(30, kv)) === false, 'a burst of cache hits never reached the limiter: not observable, and not ok')
  ok(st([]) === 'not-observable' && st(undefined) === 'not-observable' && st(null) === 'not-observable', 'no responses, or none given, is not observable and not a throw')
  ok(st(world(5, 0, rep(25, kv))) === 'unbound' && okOf(world(5, 0, rep(25, kv))) === true, 'reads were served (vendor reads and cache hits) and nothing was refused: unbound, and ok')
  ok(st(rep(30, vendor)) === 'unbound' && okOf(rep(30, vendor)) === true, 'thirty reads all through and none refused (the shape of the ATL and DFW bursts of 2026-12-02) is unbound, and ok')
  ok(st([...rep(29, vendor), R('ERR boom')]) === 'never-limited' && okOf([...rep(29, vendor), R('ERR boom')]) === false, 'one read that was neither served nor refused among 29 vendor reads, and no refusal, is never-limited and not ok: unbound needs EVERY read served')
  ok(st([...rep(29, vendor), down('limiter-missing')]) === 'limiter-down' && st([...rep(29, vendor), unauth()]) === 'unauthorized', 'unbound is judged last: a down limiter or a refused bearer among reads that were otherwise all served is still that defect')
  ok(st(rep(30, () => refusal())) === 'all-refused' && okOf(rep(30, () => refusal())) === false, 'every read refused and none through: not ok')
  ok(st(rep(30, unauth)) === 'unauthorized' && okOf(rep(30, unauth)) === false, 'a burst the relay refused for want of the bearer is unauthorized (a missing or wrong FIELD_MCP_SECRET), and not ok: nothing about the limiter was judged')
  ok(st(world(5, 24, [unauth()])) === 'unauthorized' && st([...rep(29, vendor), unauth()]) === 'unauthorized', 'one 401 from the gate is enough: whatever else was read, it was not read as the admin')
  ok(st(world(5, 25, [R(401, {})])) === 'live' && classify(R(401, {})) === 'other', 'a 401 that is not the relay\'s own refusal (no cbbd-unauthorized code) is "other", not the gate')
  ok(st(world(5, 24, [down('limiter-missing')])) === 'limiter-down' && okOf(world(5, 24, [down('limiter-missing')])) === false, 'one 503 naming a missing limiter is down, however many others were fine')
  ok(st(world(5, 24, [down('limiter-unreadable')])) === 'limiter-down', 'one 503 naming an unreadable limiter is down')
  ok(st(world(5, 24, [down('cache-unreadable')])) === 'live' && countsOf(world(5, 24, [down('cache-unreadable')])).other === 1, 'a 503 for another reason is "other", not the limiter being down')
  { const vendor429 = () => R(429, { 'x-relay-error': 'cbbd-429' })
    ok(st([...rep(5, vendor), ...rep(25, vendor429)]) === 'never-limited', 'the VENDOR\'s 429 (cbbd-429) is not the limiter\'s refusal')
    ok(st([...rep(5, vendor), ...rep(25, () => R(429, {}))]) === 'never-limited', 'a 429 that names no reason is not the limiter\'s refusal either') }
  for (const [label, r] of [['no Retry-After', without('retry-after')], ['Retry-After 5', refusal({ 'retry-after': '5' })], ['Retry-After 10 s as text', refusal({ 'retry-after': '10 seconds' })],
    ['no CORS', without('access-control-allow-origin')], ['CORS for one origin', refusal({ 'access-control-allow-origin': 'https://x.test' })],
    ['Retry-After not exposed', refusal({ 'access-control-expose-headers': 'X-A, X-B' })], ['an exposed header that merely starts like it', refusal({ 'access-control-expose-headers': 'Retry-After-Not' })],
    ['no expose header at all', without('access-control-expose-headers')]]) {
    ok(st([...rep(5, vendor), ...rep(24, () => refusal()), r]) === 'malformed-429' && okOf([...rep(5, vendor), ...rep(24, () => refusal()), r]) === false, `one refusal with ${label} among 24 good ones makes the burst malformed`)
  }
  ok(st([...rep(5, vendor), ...rep(25, () => refusal({ 'access-control-expose-headers': 'x-a, retry-after' }))]) === 'live', 'header names are matched case-insensitively and in any position of the list')
  ok(st([...world(5, 24), null]) === 'live' && countsOf([...world(5, 24), null]).other === 1, 'a null entry is "other", not a throw')
  ok(st([...world(5, 24), undefined, R('ERR boom'), { status: 200 }]) === 'live' && countsOf([...world(5, 24), undefined, R('ERR boom'), { status: 200 }]).other === 3, 'an undefined entry, an ERR status and a response with no headers are all "other"')
  ok(wellFormed429(null) === false && wellFormed429(undefined) === false && wellFormed429({}) === false, 'wellFormed429 of nothing is false, not a throw')
  ok(judgeLimiter(world(5, 25)).detail.startsWith('30 reads: 5 reached the vendor, 0 were cache hits, 25 were refused by the limiter (0 malformed), 0 saw the limiter down, 0 were refused for the bearer, 0 other.'), 'the detail names every count, in this order')
  const j = (rs) => judgeLimiter(rs)
  const live = j(world(5, 25)), noBearer = j(rep(30, unauth)), none = j(rep(30, kv)), never = j([...rep(5, vendor), ...rep(25, () => R(429, { 'x-relay-error': 'cbbd-429' }))]), unb = j(world(5, 0, rep(25, kv))), refused = j(rep(30, () => refusal())), dead = j(world(5, 24, [down('limiter-missing')])), bent = j([...world(5, 24), without('retry-after')])
  ok(finalVerdict([none, live]).state === 'live', 'a warm first burst and a live second one is live: the retry is the remedy for a warm entry')
  ok(finalVerdict([never, live]).state === 'live', 'a burst with the vendor\'s own 429 in it and a live second one is live')
  ok(finalVerdict([refused, never, live]).state === 'live', 'every retryable state is retried past')
  ok(finalVerdict([none, unb]).state === 'unbound' && finalVerdict([none, unb]).ok === true && finalVerdict([never, unb]).state === 'unbound', 'a warm or unclean first burst and then a clean one that was never refused ends unbound, and ok')
  ok(finalVerdict([unb, never]).state === 'unbound' && finalVerdict([unb, live]).state === 'unbound' && finalVerdict([unb]).ok === true, 'unbound is conclusive: the loop stops at it, and this pins that a later burst, which the loop never makes, would not change it')
  ok(finalVerdict([noBearer, live]).state === 'unauthorized' && finalVerdict([noBearer]).ok === false, 'no bearer is conclusive: the next burst would be refused the same way, so it is not retried past')
  ok(finalVerdict([dead, live]).state === 'limiter-down' && finalVerdict([bent, live]).state === 'malformed-429', 'a conclusive answer about the deployment is the answer, whatever a later burst says')
  ok(finalVerdict([never, never, never]).state === 'never-limited' && finalVerdict([never, never, never]).ok === false, 'three bursts that never limited end as never-limited, not ok')
  ok(finalVerdict([none, none, none]).state === 'not-observable', 'three warm bursts end as not observable')
  ok(finalVerdict([live]).ok === true && finalVerdict([dead]).ok === false, 'ok follows the state')
  ok(finalVerdict([]).state === 'not-run' && finalVerdict([]).ok === false && finalVerdict(undefined).ok === false, 'no attempt at all is not run and not ok')
  ok(RETRYABLE.has('not-observable') && RETRYABLE.has('never-limited') && RETRYABLE.has('all-refused') && !RETRYABLE.has('live') && !RETRYABLE.has('unbound') && !RETRYABLE.has('limiter-down') && !RETRYABLE.has('malformed-429') && !RETRYABLE.has('unauthorized'), 'exactly the unfair-test states are retried')
  { const rayed = (ray) => (r) => ({ ...r, headers: { ...r.headers, 'cf-ray': ray } })
    const a = world(5, 25).map(rayed('8a1b2c3d4e5f6789-IAD'))
    const s = summarizeAttempt(a, judgeLimiter(a), 1, 123)
    ok(s.locations.join() === 'IAD' && s.statuses['200'] === 5 && s.statuses['429'] === 25 && s.n === 1 && s.ms === 123 && s.state === 'live', 'an attempt records the location, the status counts, its number and its duration')
    ok(s.sampleRefusal && s.sampleRefusal['retry-after'] === '10' && s.sampleRefusal['x-relay-error'] === 'cbbd-rate-limited' && !('cf-ray' in s.sampleRefusal), 'and one refusal\'s documented headers, and nothing else of it')
    const b = [...world(2, 3).map(rayed('x-AMS')), ...world(2, 3).map(rayed('y-IAD')), R('ERR x')]
    ok(summarizeAttempt(b, judgeLimiter(b), 2, 1).locations.join() === 'AMS,IAD', 'two locations are both listed, sorted, once each, and a response with no cf-ray adds none')
    ok(summarizeAttempt(world(5, 0), judgeLimiter(world(5, 0)), 1, 1).sampleRefusal === null && summarizeAttempt(undefined, judgeLimiter(undefined), 1, 1).locations.length === 0, 'no refusal is a null sample, and no responses a summary and not a throw') }
  // The RUNTIME, run for real: this same file as a child process against a stub relay on a local port, in a scratch directory, so the loop, the retry, the exit code and the artifact are
  // exercised before the first run against the deployed relay. The stub is the route's documented behavior, scaled to milliseconds (a 30 ms limiter window, a 40 ms cache, a 50 ms wait
  // between bursts). What it cannot show: the pre-warm's effect on real TLS timing, and anything about Cloudflare's own limiter. Those are what the deployed run is for.
  const SELF = fileURLToPath(import.meta.url)
  const BEARER = 'stub-admin-bearer-Zx9"yW/q+3m=0123'
  let anonHits = 0   // /cbbd requests that arrived WITHOUT the right bearer, whatever the world (the gate's own refusals): a run that holds the secret must send it on every one
  const stub = (world) => {
    // DETERMINISTIC ON PURPOSE. A first version of this stub used wall-clock windows (a 40 ms cache, a 30 ms limiter window), and one mutant ("the wait is skipped") was caught on a laptop and
    // SURVIVED on a runner, because the runner was slower than the window. An attempt is now the run of scoreboard reads between two rounds of pre-warm reads (/cbbd/games), which the script
    // sends before every burst, and the first five scoreboard reads of an attempt are the ones the limiter lets through. Nothing here depends on how fast anything runs.
    let attempt = 1, lastKind = 'none', served = 0
    const out = (res, status, headers) => { res.writeHead(status, headers); res.end('{}') }
    const vendorHeaders = { 'x-field-proxy': 'relay-cbbd' }
    const refusalHeaders = { 'content-type': 'application/json', 'x-relay-error': 'cbbd-rate-limited', 'retry-after': '10', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'X-FIELD-Cache, Retry-After', 'x-field-proxy': 'relay-cbbd' }
    return createServer((req, res) => {
      // The real route is the admin bearer's: every /cbbd path without the bearer is a 401 BEFORE the allow-list.
      if (req.url.startsWith('/cbbd/') && req.headers.authorization !== `Bearer ${BEARER}`) { anonHits++; return out(res, 401, { 'content-type': 'application/json', 'x-relay-error': 'cbbd-unauthorized' }) }
      if (req.url === '/cbbd/games') { if (lastKind === 'scoreboard') { attempt++; served = 0 } lastKind = 'games'; return out(res, 403, { 'x-relay-error': 'cbbd-path-not-allowed' }) }
      if (req.url !== '/cbbd/scoreboard') return out(res, 404, {})
      lastKind = 'scoreboard'
      const place = served++
      if (world === 'down') return out(res, 503, { 'x-relay-error': 'cbbd-limiter-missing' })
      if (world === 'warm-forever' || (world === 'warm-first' && attempt === 1)) return out(res, 200, { 'x-field-proxy': 'relay-cbbd-kv' })
      if (world === 'unbound' || place < 5) return void setTimeout(() => out(res, 200, vendorHeaders), 20)
      if (world === 'vendor-429') return out(res, 429, { 'x-relay-error': 'cbbd-429' })
      if (world === 'bent') { const { 'retry-after': _gone, ...rest } = refusalHeaders; return out(res, 429, rest) }
      if (world === 'echo') return out(res, 429, { ...refusalHeaders, 'x-field-proxy': `relay-cbbd echoed ${req.headers.authorization}` })   // a relay that hands the bearer back in a header the artifact keeps
      return out(res, 429, refusalHeaders)
    })
  }
  const run = (world) => new Promise((resolve) => {
    anonHits = 0
    const server = stub(world)
    server.listen(0, '127.0.0.1', () => {
      const dir = mkdtempSync(join(tmpdir(), 'cbbd-limiter-verify-'))
      mkdirSync(join(dir, 'outbox'))
      const childEnv = { ...process.env, RELAY: `http://127.0.0.1:${server.address().port}`, LIMITER_WAIT_MS: '50', FIELD_MCP_SECRET: BEARER }
      if (world === 'no-bearer') delete childEnv.FIELD_MCP_SECRET
      const child = spawn(process.execPath, [SELF], { cwd: dir, env: childEnv })
      let stdout = ''
      child.stdout.on('data', (d) => { stdout += d }); child.stderr.on('data', (d) => { stdout += d })
      child.on('close', (code) => {
        server.close()
        const files = readdirSync(join(dir, 'outbox')).filter((f) => /^cbbd-limiter-verify-.*\.json$/.test(f))
        const raw = files.length === 1 ? readFileSync(join(dir, 'outbox', files[0]), 'utf8') : ''
        const art = raw ? JSON.parse(raw) : null
        rmSync(dir, { recursive: true, force: true })
        resolve({ code, stdout, art, files: files.length, raw, anon: anonHits })
      })
    })
  })
  const seq = (r) => (r.art ? r.art.attempts.map((a) => a.state).join('>') : 'no artifact')
  { const g = await run('good')
    ok(g.code === 0 && g.files === 1 && seq(g) === 'live' && g.art.ok === true && g.art.attempts[0].counts.vendor === 5 && g.art.attempts[0].counts.limited === 25 && g.art.attempts[0].waitedMs === null && /PASS  limiter-live  live/.test(g.stdout), `a relay whose limiter refuses: exit 0, one artifact, one attempt, live (got exit ${g.code}, ${seq(g)})`)
    ok(/COVERAGE: 30 parallel reads of ONE url \(\/cbbd\/scoreboard\) from ONE runner, 1 attempt\(s\)/.test(g.stdout) && /reached the vendor in the deciding attempt/.test(g.stdout), 'and prints its coverage with the denominator, in the same output as the verdict')
    ok(!/::warning/.test(g.stdout) && !/did NOT show a refusal/.test(g.stdout) && /refuses at least once with the documented shape/.test(g.stdout), 'a live run carries no warning annotation, and its coverage claims the refusal it saw') }
  { const w = await run('warm-first')
    ok(w.code === 0 && seq(w) === 'not-observable>live' && w.art.ok === true && w.art.attempts[0].waitedMs === null && w.art.attempts[1].waitedMs >= 40, `a warm first burst is retried after a REAL wait (measured in the artifact, 40 ms or more of the 50 ms asked), and the second one is live (got exit ${w.code}, ${seq(w)}, waited ${w.art && w.art.attempts[1] ? w.art.attempts[1].waitedMs : 'n/a'})`) }
  { const u = await run('unbound')
    const lines = u.stdout.split('\n')
    const cov = lines.find((l) => l.startsWith('COVERAGE:')) ?? ''
    const warn = lines.find((l) => l.startsWith('::warning')) ?? ''
    ok(u.code === 0 && seq(u) === 'unbound' && u.art.ok === true && u.art.state === 'unbound' && u.art.attempts.length === 1 && u.art.attempts[0].counts.vendor === 30 && u.art.attempts[0].counts.limited === 0 && /PASS  limiter-present  unbound/.test(u.stdout) && !/limiter-live/.test(u.stdout), `a limiter that never refuses, with every read served, is green after ONE burst under its own label and never wears "limiter-live" (got exit ${u.code}, ${seq(u)}, ${u.art ? u.art.attempts.length : 'no'} attempt(s))`)
    ok(/^::warning title=cbbd-limiter-verify::no read was refused \(30 of 30 reads reached the vendor in the deciding attempt; locations /.test(warn) && /NOT observed/.test(warn), 'an unbound run annotates itself as a warning: how many reads reached the vendor, and that the refusal was not observed')
    ok(/^COVERAGE: 30 parallel reads of ONE url \(\/cbbd\/scoreboard\) from ONE runner, 1 attempt\(s\)/.test(cov) && /It did NOT show a refusal, so it does NOT show the limit is finite/.test(cov) && /\(30 of 30 reads reached the vendor in the deciding attempt/.test(cov) && !/refuses at least once/.test(cov), 'and its coverage line, in the same output as the verdict, says it did not show a refusal and keeps its denominator') }
  { const v = await run('vendor-429')
    ok(v.code === 1 && seq(v) === 'never-limited>never-limited>never-limited' && v.art.ok === false && v.art.attempts[1].waitedMs >= 40 && v.art.attempts[2].waitedMs >= 40 && /FAIL  limiter-live  never-limited/.test(v.stdout) && !/::warning/.test(v.stdout), `the vendor's own 429 is not the limiter refusing: red after three bursts, with a real wait between them, under the "limiter-live" label and with no warning annotation (got exit ${v.code}, ${seq(v)})`) }
  { const v = await run('warm-forever')
    ok(v.code === 1 && seq(v) === 'not-observable>not-observable>not-observable' && v.art.ok === false, `a cache that is always warm never reaches the limiter: red, not a pass (got exit ${v.code}, ${seq(v)})`) }
  { const v = await run('down')
    ok(v.code === 1 && seq(v) === 'limiter-down' && /FAIL  limiter-live  limiter-down/.test(v.stdout), `a missing binding is red after ONE burst: it is an answer, not a burst to repeat (got exit ${v.code}, ${seq(v)})`) }
  { const v = await run('bent')
    ok(v.code === 1 && seq(v) === 'malformed-429', `a refusal without Retry-After is red after one burst (got exit ${v.code}, ${seq(v)})`) }
  { const g = await run('good')
    ok(g.anon === 0, `every /cbbd request of a run that holds the secret carried the bearer, the pre-warm reads and the burst alike (the gate saw ${g.anon} without it)`) }
  { const v = await run('no-bearer')
    ok(v.code === 1 && seq(v) === 'unauthorized' && v.art.attempts.length === 1 && v.anon > 0 && /FAIL  limiter-live  unauthorized/.test(v.stdout), `a run with NO FIELD_MCP_SECRET sends no bearer, is refused 401 by the gate, and says so after ONE burst, not "not observable" three times (got exit ${v.code}, ${seq(v)}, ${v.anon} unauthenticated hits)`) }
  { const v = await run('echo')
    const leaked = (t) => t.includes(BEARER) || t.includes(JSON.stringify(BEARER).slice(1, -1)) || t.includes(encodeURIComponent(BEARER))
    ok(v.code === 0 && seq(v) === 'live' && !leaked(v.raw) && !leaked(v.stdout) && v.raw.includes('[ADMIN]'), `a relay that echoes the bearer back in a header the artifact keeps does not get it written: not raw, not JSON-escaped, not URL-encoded, and the redaction is visible (got exit ${v.code}, ${seq(v)}, leaked ${leaked(v.raw)})`) }
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}

// ── the measurement ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const RELAY = (process.env.RELAY || 'https://field-relay-nba.jeffunglesbee.workers.dev').replace(/\/$/, '')
const MAX_ATTEMPTS = 3
const ADMIN_RAW = process.env.FIELD_MCP_SECRET
const ADMIN = typeof ADMIN_RAW === 'string' && ADMIN_RAW.trim() !== '' ? ADMIN_RAW.trim() : undefined   // absent is not empty: with none, no Authorization header is sent and every read is a 401
const WAIT_MS = Number(process.env.LIMITER_WAIT_MS || 65_000)   // longer than the route's 60 s TTL, so the entry the previous burst wrote has expired (the self-test shortens it for its stub)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function one(path) {
  try {
    const r = await fetch(RELAY + path, { headers: ADMIN ? { Authorization: `Bearer ${ADMIN}` } : {}, signal: AbortSignal.timeout(30000) })
    const bytes = (await r.arrayBuffer()).byteLength
    return { status: r.status, headers: Object.fromEntries([...r.headers.entries()]), bytes }
  } catch (e) { return { status: `ERR ${String(e && e.message).slice(0, 80)}`, headers: {}, bytes: 0 } }
}

console.log(`relay ${RELAY}  path ${PATH}  burst ${BURST}  attempts up to ${MAX_ATTEMPTS}`)
const attempts = []
let waited = null   // how long the loop REALLY waited before this attempt (measured, so a skipped wait is visible to the self-test and in the artifact)
for (let n = 1; n <= MAX_ATTEMPTS; n++) {
  // Open the connections first with a read the route refuses before it touches the cache or the limiter (/cbbd/games is not on the allow-list: a 403, no vendor, no KV), so that the burst
  // that follows arrives together on warm sockets instead of strung out by thirty TLS handshakes, which is what lets the first vendor read finish before the sixth request has arrived.
  await Promise.all(Array.from({ length: BURST }, () => one('/cbbd/games')))
  const t0 = Date.now()
  const rs = await Promise.all(Array.from({ length: BURST }, () => one(PATH)))
  const j = judgeLimiter(rs)
  const s = summarizeAttempt(rs, j, n, Date.now() - t0)
  s.waitedMs = waited
  attempts.push(s)
  console.log(`  attempt ${n}  ${s.state.padEnd(15)} ${s.detail}`)
  console.log(`            statuses ${JSON.stringify(s.statuses)}  locations ${s.locations.join(',') || 'none seen'}`)
  if (!RETRYABLE.has(j.state) || n === MAX_ATTEMPTS) break
  console.log(`            ${j.state} is a burst that was not a fair test: waiting ${WAIT_MS / 1000} s for the entry to expire, then another.`)
  const w0 = Date.now()
  await sleep(WAIT_MS)
  waited = Date.now() - w0
}
const verdict = finalVerdict(attempts)
// `unbound` is a pass that does not claim a refusal was seen, so it carries its own label: a search for `limiter-live` finds only a run in which the limiter refused.
console.log(`${verdict.ok ? 'PASS' : 'FAIL'}  ${verdict.state === 'unbound' ? 'limiter-present' : 'limiter-live'}  ${verdict.state}`)
// What this run measured, in the same breath as its verdict (Rule 91).
const locs = [...new Set(attempts.flatMap((a) => a.locations))].sort()
const reached = verdict.counts ? verdict.counts.vendor : 'n/a'
const shown = verdict.state === 'unbound'
  ? `This shows the binding is present and lets reads through. It did NOT show a refusal, so it does NOT show the limit is finite, and it does NOT measure how tight the bound is (${reached} of ${BURST} reads reached the vendor in the deciding attempt; the platform's counts are approximate and per location) and says nothing of any location not listed.`
  : `This shows the binding is present, lets reads through and refuses at least once with the documented shape. It does NOT measure how tight the bound is (${reached} of ${BURST} reads reached the vendor in the deciding attempt; the platform's counts are approximate) and says nothing of any location not listed.`
console.log(`COVERAGE: ${BURST} parallel reads of ONE url (${PATH}) from ONE runner, ${attempts.length} attempt(s); Cloudflare locations seen: ${locs.join(',') || 'none'}. ${shown}`)
// The weaker green says so where a run's annotations are read (the Actions run summary), not only in the log.
if (verdict.state === 'unbound') console.log(`::warning title=cbbd-limiter-verify::no read was refused (${reached} of ${BURST} reads reached the vendor in the deciding attempt; locations ${locs.join(',') || 'none'}): the limiter's refusal was NOT observed, so its limit is not shown to be finite. Cloudflare documents the counts as approximate and per location.`)
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const file = `outbox/cbbd-limiter-verify-${stamp}.json`
// The bearer is sent and never written: whatever a relay echoed back (a header the artifact keeps) is redacted before the file is.
const artifact = JSON.stringify({ at: new Date().toISOString(), relay: RELAY, path: PATH, burst: BURST, ok: verdict.ok, state: verdict.state, attempts }, null, 2)
const adminForms = ADMIN ? [...new Set([ADMIN, JSON.stringify(ADMIN).slice(1, -1), encodeURIComponent(ADMIN)])].sort((a, b) => b.length - a.length) : []   // a quote or a backslash in it is written escaped
writeFileSync(file, adminForms.reduce((t, f) => t.split(f).join('[ADMIN]'), artifact))
console.log(`wrote ${file}`)
process.exit(verdict.ok ? 0 : 1)
