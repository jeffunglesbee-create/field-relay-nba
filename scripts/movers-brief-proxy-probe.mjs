#!/usr/bin/env node
/**
 * Does field-claude-proxy answer the WC movers brief's request, with prose the call site would store, and which model answered?
 *
 * WHY. Owner, 2026-12-07: briefs use the default model (Gemini 3.1 Flash-Lite, through field-claude-proxy). The movers brief in src/index.js called api.anthropic.com with a model id
 * Anthropic retired on 2026-06-15 and has failed without a log line since; it now sends moversBriefProxyBody(prompt) to the proxy. That branch runs only when a World Cup projection moves a
 * team by more than 3 points of pFinal, so production cannot be made to exercise it on demand. This sends the SAME body (the function the call site imports, the real prompt builder, a
 * SYNTHETIC four-team fixture) to the proxy once and reads what came back.
 *
 * WHAT A RESULT MEANS, AND DOES NOT (Rule 91). One request. The projections are INVENTED (the fixture is four team names with round numbers), so the prose the model returns is not a brief
 * about any real tournament and is printed to be read, not published. The production call site was NOT executed: a stub-fetch run of it does not exist here. A reply from the default model
 * shows the proxy accepts this body and the default model can answer this prompt; it does not show the brief is good.
 *
 * Exit 0: answered by the default model with text longer than MIN_TEXT. 1: not answered (HTTP status other than 200) or too short. 2: no RELAY_SHARED_SECRET. 3: answered by a model
 * other than the default (a fallback answered, or the header was absent): named, and not a pass.
 *   node scripts/movers-brief-proxy-probe.mjs --self-test
 *   RELAY_SHARED_SECRET=... node scripts/movers-brief-proxy-probe.mjs
 */
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

export const PROXY = 'https://field-claude-proxy.jeffunglesbee.workers.dev'
export const MIN_TEXT = 50   // src/index.js stores the brief only when `text.length > 50`
export const DEFAULT_MODEL = /^gemini-3\.1-flash-lite/

const team = (name, group, pFinal, pChamp) => ({ name, fifaCode: name.slice(0, 3).toUpperCase(), group, pFinal, pChamp })

/** Four invented teams, two of which "played today", built through the REAL computeMovers so the shape is the one the call site passes. Unique per stamp (the proxy caches). */
export const fixtureFor = (stamp, computeMovers) => {
  const prev = { teams: [team('Brazil', 'C', 0.30, 0.15), team('Argentina', 'J', 0.28, 0.14), team('France', 'I', 0.25, 0.12), team('Spain', 'H', 0.24, 0.12)], generatedAt: 'before' }
  const curr = { teams: [team('Brazil', 'C', 0.36, 0.19), team('Argentina', 'J', 0.25, 0.12), team('France', 'I', 0.28, 0.14), team('Spain', 'H', 0.22, 0.10)], generatedAt: stamp }
  return { movers: computeMovers(prev, curr, new Set(['Brazil', 'Argentina'])), curr }
}

/** What the response means. `data` is the parsed body (or null). Pure. */
export const interpret = ({ status, model, data }) => {
  const text = ((data && data.content) || []).filter(c => c && c.type === 'text').map(c => c.text).join('').trim()
  if (status !== 200) return { verdict: 'NOT-ANSWERED', text: '', model: model || null, why: `HTTP ${status}` }
  if (text.length <= MIN_TEXT) return { verdict: 'TOO-SHORT', text, model: model || null, why: `${text.length} character(s), the call site needs more than ${MIN_TEXT}` }
  return { verdict: model && DEFAULT_MODEL.test(model) ? 'ANSWERED-BY-DEFAULT' : 'ANSWERED-OTHER-MODEL', text, model: model || null, why: '' }
}
export const exitCodeOf = (verdict) => verdict === 'ANSWERED-BY-DEFAULT' ? 0 : verdict === 'ANSWERED-OTHER-MODEL' ? 3 : 1

const loadSource = async () => import(pathToFileURL(resolve('src/wc-tournament-projections.js')).href)

/** The request body, built from the call site's own exports. */
export const bodyFor = (stamp, lib) => {
  const { movers, curr } = fixtureFor(stamp, lib.computeMovers)
  const prompt = lib.buildMoversBriefPrompt(movers, curr)
  return { prompt, body: lib.moversBriefProxyBody(prompt) }
}

const selfTest = async () => {
  const bad = []
  let cases = 0
  const eq = (n, got, want) => { cases++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${n}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`) }
  const prose = 'Brazil\'s chance of reaching the final rose from 30% to 36% after the win, which also lifted its championship odds.'
  const ok = (model, text = prose) => interpret({ status: 200, model, data: { content: [{ type: 'text', text }] } })
  eq('the default model answering long prose', ok('gemini-3.1-flash-lite').verdict, 'ANSWERED-BY-DEFAULT')
  eq('a dated variant of the default is still the default', ok('gemini-3.1-flash-lite-preview-09-2026').verdict, 'ANSWERED-BY-DEFAULT')
  eq('the fallback answering is named, not a pass', ok('claude-haiku-4-5-20251001').verdict, 'ANSWERED-OTHER-MODEL')
  eq('another Gemini is not the default', ok('gemini-3.5-flash').verdict, 'ANSWERED-OTHER-MODEL')
  eq('no model header is not the default', ok(null).verdict, 'ANSWERED-OTHER-MODEL')
  eq('exactly MIN_TEXT characters is too short (the call site stores only text.length > 50)', ok('gemini-3.1-flash-lite', 'x'.repeat(50)).verdict, 'TOO-SHORT')
  eq('one more is enough', ok('gemini-3.1-flash-lite', 'x'.repeat(51)).verdict, 'ANSWERED-BY-DEFAULT')
  eq('surrounding whitespace is not text', ok('gemini-3.1-flash-lite', ' '.repeat(80)).verdict, 'TOO-SHORT')
  eq('a non-text block is not prose', interpret({ status: 200, model: 'gemini-3.1-flash-lite', data: { content: [{ type: 'tool_use', text: prose }] } }).verdict, 'TOO-SHORT')
  eq('a 404 is not answered', interpret({ status: 404, model: null, data: { error: { message: 'model not found' } } }).verdict, 'NOT-ANSWERED')
  eq('a 200 with no body is too short, not a crash', interpret({ status: 200, model: 'gemini-3.1-flash-lite', data: null }).verdict, 'TOO-SHORT')
  eq('exit 0 only for the default model', ['ANSWERED-BY-DEFAULT', 'ANSWERED-OTHER-MODEL', 'TOO-SHORT', 'NOT-ANSWERED'].map(exitCodeOf), [0, 3, 1, 1])
  const lib = await loadSource()
  const a = bodyFor('2026-12-07T01:00:00Z', lib), b = bodyFor('2026-12-07T01:00:01Z', lib)
  eq('the body is the call site\'s own builder over the real prompt', JSON.stringify(a.body), JSON.stringify(lib.moversBriefProxyBody(a.prompt)))
  eq('the body names the id the proxy accepts and the length the call site sets', [a.body.model, a.body.max_tokens, a.body.messages.length, a.body.messages[0].role], ['claude-haiku-4-5-20251001', 350, 1, 'user'])
  eq('the real prompt carries the fixture\'s direct gainers', a.prompt.includes('DIRECT GAINERS (played today)') && a.prompt.includes('Brazil'), true)
  eq('two stamps are two prompts (the proxy caches identical bodies)', a.prompt !== b.prompt, true)
  eq('the stamp is in the prompt', a.prompt.includes('2026-12-07T01:00:00Z'), true)
  if (bad.length) { for (const m of bad) console.error('FAIL ' + m); process.exit(1) }
  console.log(`movers-brief-proxy-probe self-test: ok (${cases} cases: the verdicts, the boundary at ${MIN_TEXT}, the body the call site builds)`)
}

const main = async () => {
  const secret = process.env.RELAY_SHARED_SECRET
  if (!secret) { console.log('NO-SECRET: RELAY_SHARED_SECRET is not set; nothing was sent.'); process.exit(2) }
  const lib = await loadSource()
  const stamp = new Date().toISOString()
  const { prompt, body } = bodyFor(stamp, lib)
  const t0 = Date.now()
  const res = await fetch(PROXY, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret }, body: JSON.stringify(body) })
  const model = res.headers.get('X-FIELD-Model')
  const raw = await res.text()
  let data = null
  try { data = JSON.parse(raw) } catch (_) { /* a non-JSON body is read as no data */ }
  const r = interpret({ status: res.status, model, data })
  console.log(`request: POST ${PROXY} body model=${body.model} max_tokens=${body.max_tokens} prompt=${prompt.length} chars, stamp ${stamp}, ${Date.now() - t0} ms`)
  console.log(`answer: HTTP ${res.status}, X-FIELD-Model: ${model}, X-FIELD-Gemini-Error: ${res.headers.get('X-FIELD-Gemini-Error') || '(empty)'}`)
  if (r.why) console.log(`why: ${r.why}`)
  if (r.verdict === 'NOT-ANSWERED') console.log(`body (first 300): ${raw.slice(0, 300)}`)
  console.log(`text (${r.text.length} chars, ${r.text.split(/\s+/).filter(Boolean).length} words; the prompt asks for at most 120 words):\n${r.text}`)
  console.log(`COVERAGE: 1 request, a SYNTHETIC four-team fixture (invented probabilities), the call site's own body builder; the production call site was not executed.`)
  console.log(`VERDICT: ${r.verdict}`)
  process.exit(exitCodeOf(r.verdict))
}

if (process.argv.includes('--self-test')) await selfTest()
else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
