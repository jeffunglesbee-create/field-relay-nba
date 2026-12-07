#!/usr/bin/env node
// Does field-claude-proxy answer an image request for the model id the Courier will send? PROBE BEFORE EDIT (Rules 68, 87.1, 100).
//
// WHY THIS EXISTS. jubilant-bassoon's Layer 2 screenshot review goes jubilant layer2_review.js -> Courier /layer2 -> field-claude-proxy -> Anthropic. Run 47713752784 (job
// 146293227310, 2026-12-06) read 4 of 4 reviews as `Proxy 404: ... model: claude-sonnet-4-20250514 was not found. It was retired on 2026-06-15`. The id is in the Courier
// (workers/field-deploy/src/index.js), and the proxy forwards the body to Anthropic unchanged. The owner chose Haiku (2026-12-07). The replacement id has never been sent to
// this proxy with an image, and "the proxy accepts it" is a premise (docs/CC-CMD-2026-12-03-courier-layer2-hop-1042.md, Task 3). This reads it BEFORE the Courier is edited.
//
// THE REQUEST is the Courier's own: POST to the proxy with `Origin: https://field-deploy.jeffunglesbee.workers.dev` (the proxy's allow-list entry for the Courier), a base64 PNG
// image block and a text block, max_tokens 16 (a handful of tokens per call, Rule 78). The prompt text is unique per call so a cache hit cannot stand for an inference.
//
// THE PLAN, four requests:
//   M-NEW        candidate            the id the Courier would send, with an image
//   M-OLD-HAIKU  informational        claude-haiku-4-5-20251001 (the relay's own journalism id), with an image: printed, decides nothing
//   M-TEXT       positive-control     text only, no image. The proxy sends it down its default path and it must come back 200 with a reply: the instrument can read a success
//   M-RETIRED    negative-control     the retired id, with an image. It must come back 404 with Anthropic's own `not_found_error`. A 404 that is anything else (Cloudflare's
//                                     `error code: 1042`, a 403 `Origin not allowed`) does not fire the control: the instrument would be reading a refusal that is not the model's
//
// EXIT CODES. 0: both controls fired and the candidate answered with a reply. 1: NOT OBSERVABLE (a control got no answer at all). 2: a control answered and did not fire (the
// instrument is not valid for this proxy). 3: the controls fired and the candidate did NOT answer (the id is not usable; the state and body excerpt are printed). 64: bad arguments.
// Rule 91: the coverage is in the same output as the verdict, `COVERAGE: N of 4 requests answered`.

import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const PROXY = 'https://field-claude-proxy.jeffunglesbee.workers.dev'
export const ORIGIN = 'https://field-deploy.jeffunglesbee.workers.dev'
export const CANDIDATE = 'claude-haiku-5-5'
export const RETIRED = 'claude-sonnet-4-20250514'
export const MAX_TOKENS = 16
// A 1x1 RGBA PNG (chunks and CRCs checked 2026-12-07).
export const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
export const PLAN = [
  { id: 'M-NEW', role: 'candidate', model: CANDIDATE, image: true },
  { id: 'M-OLD-HAIKU', role: 'informational', model: 'claude-haiku-4-5-20251001', image: true },
  { id: 'M-TEXT', role: 'positive-control', model: CANDIDATE, image: false },
  { id: 'M-RETIRED', role: 'negative-control', model: RETIRED, image: true },
]

export const requestBody = (spec, stamp) => {
  const text = `probe ${spec.id} ${stamp}: reply with the single word OK`
  return {
    model: spec.model,
    max_tokens: MAX_TOKENS,
    system: 'You are a connectivity probe. Reply with the single word OK.',
    messages: [{
      role: 'user',
      content: spec.image
        ? [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }, { type: 'text', text }]
        : text,
    }],
  }
}

// One word per answer.
export const interpret = (status, text) => {
  if (status === null) return { state: 'no-answer', reply: null, excerpt: null }
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  const excerpt = String(text).slice(0, 200)
  if (status === 200) {
    const reply = json?.content?.find?.((b) => b?.type === 'text')?.text
    return typeof reply === 'string' && reply.trim() !== ''
      ? { state: 'answered', reply: reply.trim().slice(0, 60), excerpt: null }
      : { state: 'empty-reply', reply: null, excerpt }
  }
  if (status === 404 && json?.error?.type === 'not_found_error') return { state: 'model-not-found', reply: null, excerpt }
  return { state: `http-${status}`, reply: null, excerpt }
}

export const judge = (results) => {
  const by = Object.fromEntries(results.map((r) => [r.id, r]))
  const states = {}
  for (const r of results) states[r.state] = (states[r.state] ?? 0) + 1
  const answered = results.filter((r) => r.state !== 'no-answer').length
  const coverage = `COVERAGE: ${answered} of ${PLAN.length} requests answered; states ${JSON.stringify(states)}`
  if (by['M-TEXT']?.state === 'no-answer' || by['M-RETIRED']?.state === 'no-answer') {
    return { exit: 1, coverage, verdict: 'VERDICT: NOT OBSERVABLE: a control got no answer, so nothing below is a measurement.' }
  }
  const posFired = by['M-TEXT']?.state === 'answered'
  const negFired = by['M-RETIRED']?.state === 'model-not-found'
  if (!posFired || !negFired) {
    return { exit: 2, coverage, verdict: `VERDICT: a control did not fire (positive ${posFired ? 'fired' : by['M-TEXT']?.state}, negative ${negFired ? 'fired' : by['M-RETIRED']?.state}). This instrument is not valid for this proxy; the candidate row decides nothing.` }
  }
  if (by['M-NEW']?.state !== 'answered') {
    return { exit: 3, coverage, verdict: `VERDICT: both controls fired and the candidate ${CANDIDATE} did NOT answer an image request: ${by['M-NEW']?.state}. Do not edit the Courier to this id.` }
  }
  return { exit: 0, coverage, verdict: `VERDICT: both controls fired and ${CANDIDATE} answered an image request with a reply. This probe decides one thing, whether the id is usable through this proxy with an image.` }
}

const call = async (proxy, spec, stamp) => {
  try {
    const r = await fetch(proxy, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify(requestBody(spec, stamp)),
      signal: AbortSignal.timeout(30000),
    })
    return { ...spec, status: r.status, ...interpret(r.status, await r.text().catch(() => '')) }
  } catch (e) {
    return { ...spec, status: null, ...interpret(null, ''), error: String(e?.message ?? e).slice(0, 120) }
  }
}

export const measure = async (proxy) => {
  const stamp = new Date().toISOString()
  const results = []
  for (const spec of PLAN) results.push(await call(proxy, spec, stamp))
  return results
}

export const report = (results) => {
  const lines = results.map((r) => `  ${r.id.padEnd(12)} ${r.role.padEnd(17)} ${String(r.status).padEnd(5)} ${r.state.padEnd(16)} model ${r.model}${r.image ? ' +image' : ''}${r.reply ? `  reply "${r.reply}"` : ''}${r.excerpt ? `\n               body ${r.excerpt}` : ''}`)
  const j = judge(results)
  return { exit: j.exit, text: [...lines, '', j.coverage, j.verdict].join('\n') }
}

// ── self-test: the script as a child process against a stub proxy ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
const KNOWN = new Set([CANDIDATE, 'claude-haiku-4-5-20251001'])
const stubServer = (scenario) => createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)) }
    if (scenario === 'silent') { req.socket.destroy(); return }
    let b = null
    try { b = JSON.parse(raw) } catch { return send(400, { error: 'bad json' }) }
    if (req.method !== 'POST') return send(405, 'Method not allowed')
    // The literal, not the exported constant: a mutant of ORIGIN must not move the stub's expectation with it.
    if (req.headers.origin !== 'https://field-deploy.jeffunglesbee.workers.dev') return send(403, { error: 'Origin not allowed' })
    if (scenario === 'origin-refused') return send(403, { error: 'Origin not allowed' })
    if (!(b.max_tokens > 0 && b.max_tokens <= 32)) return send(400, { error: 'max_tokens out of range for a probe' })
    const content = b.messages?.[0]?.content
    const hasImage = Array.isArray(content) && content.some((c) => c.type === 'image' && c.source?.media_type === 'image/png' && c.source?.data === PNG)
    const isTextOnly = typeof content === 'string'
    if (!hasImage && !isTextOnly) return send(400, { error: 'image block missing or malformed' })
    if (isTextOnly) return send(200, { content: [{ type: 'text', text: 'OK' }] })
    if (b.model === RETIRED) {
      if (scenario === 'retired-answers') return send(200, { content: [{ type: 'text', text: 'OK' }] })
      if (scenario === 'retired-is-1042') return send(404, 'error code: 1042')
      return send(404, { type: 'error', error: { type: 'not_found_error', message: `model: ${RETIRED} was not found. It was retired on 2026-06-15.` } })
    }
    if (!KNOWN.has(b.model) || scenario === 'candidate-404') return send(404, { type: 'error', error: { type: 'not_found_error', message: `model: ${b.model} was not found.` } })
    if (scenario === 'candidate-empty') return send(200, { content: [] })
    if (scenario === 'candidate-blank') return send(200, { content: [{ type: 'text', text: '  ' }] })
    return send(200, { content: [{ type: 'text', text: 'OK' }] })
  })
})

const runChild = (port) => new Promise((resolve) => {
  execFile(process.execPath, [fileURLToPath(import.meta.url), '--proxy', `http://127.0.0.1:${port}`], { encoding: 'utf8', timeout: 120000 }, (err, stdout) => {
    resolve({ code: err === null ? 0 : (typeof err.code === 'number' ? err.code : -1), out: String(stdout) })
  })
})

const SCENARIOS = [
  ['good world', 'good', 0, [/VERDICT: both controls fired and claude-haiku-5-5 answered/, /COVERAGE: 4 of 4 requests answered/, /M-NEW\s+candidate\s+200\s+answered/]],
  ['the candidate id is refused', 'candidate-404', 3, [/did NOT answer an image request: model-not-found/, /COVERAGE: 4 of 4/]],
  ['the candidate answers with no reply', 'candidate-empty', 3, [/did NOT answer an image request: empty-reply/]],
  ['the candidate answers with a blank reply', 'candidate-blank', 3, [/did NOT answer an image request: empty-reply/]],
  ['the retired id answers: the negative control does not fire', 'retired-answers', 2, [/a control did not fire/, /negative answered|negative empty|negative http|negative model/]],
  ['the retired id meets Cloudflare 1042, not the model: the control does not fire', 'retired-is-1042', 2, [/negative http-404/]],
  ['the proxy refuses the origin: every answer is a 403', 'origin-refused', 2, [/positive http-403/]],
  ['nothing answers', 'silent', 1, [/NOT OBSERVABLE/, /COVERAGE: 0 of 4 requests answered/]],
]

const selfTest = async () => {
  let failed = 0
  for (const [name, scenario, wantExit, wantOut] of SCENARIOS) {
    const server = stubServer(scenario)
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const { code, out } = await runChild(server.address().port)
    server.close()
    const missing = wantOut.filter((re) => !re.test(out))
    if (code !== wantExit || missing.length) { failed++; console.error(`FAIL ${name}: exit ${code} (wanted ${wantExit}); output missing ${missing.map(String).join(' ')}`) }
    else console.log(`ok   ${name}: exit ${code}`)
  }
  if (failed) { console.error(`FAIL ${failed} of ${SCENARIOS.length} scenarios`); process.exit(1) }
  console.log(`self-test: ${SCENARIOS.length} of ${SCENARIOS.length} scenarios`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--self-test')) { await selfTest(); process.exit(0) }
  const i = args.indexOf('--proxy')
  if (args.length && i === -1) { console.error('usage: courier-layer2-model-probe.mjs [--proxy URL] | --self-test'); process.exit(64) }
  const proxy = i === -1 ? PROXY : args[i + 1]
  if (!proxy || !/^https?:\/\//.test(proxy)) { console.error('--proxy needs an http(s) URL'); process.exit(64) }
  const out = report(await measure(proxy))
  console.log(out.text)
  process.exit(out.exit)
}
