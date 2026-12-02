#!/usr/bin/env node
// The ESPN core API mirror (src/espn-core-mirror.js; docs/CC-CMD-2026-10-14-espn-host-flip.md Task 3).
//
// Holds, against the source and against raw bodies a runner read (outbox/espn-core-fixtures/, written by
// scripts/espn-core-runner-probe.mjs on 2026-11-19, byte for byte):
//   * no read site in src/index.js fetches the core API any more (it answers 403 to the Worker);
//     the five read sites read the mirror instead
//   * the runner and the relay build the SAME key for the same resource, for all four kinds
//   * trimming keeps every value a reader uses: each stat's name, value and displayValue; each eventlog
//     item's refs and `played`; an athlete's position
//   * a missing mirror row is said ("not mirrored"), never an empty answer
//   * the runner is dispatched from the relay's */15 tick and has no GitHub schedule of its own
//   * a golf event that has not started and lists no competitors yet is "no field yet", not a failed read (the 2026-11-25 reds);
//     one that has started or finished and lists none still is
//   * a CANCELED or POSTPONED soccer fixture (ESPN files it under state 'post' with completed:false) is skipped and counted, never read for team statistics:
//     it has none, the core API answers 404 for it, and that made every run red from 2026-12-02 05:00Z (the five MLS fixtures)
//
//   node scripts/check-espn-core-mirror.mjs              run the check
//   node scripts/check-espn-core-mirror.mjs --self-test  each mutant must turn a check red (Rule 90)

import { readFileSync } from 'node:fs'
import * as M from '../src/espn-core-mirror.js'
import { soccerLeaguesFrom, golfFieldOf, soccerReadState } from './espn-core-mirror.mjs'

const fx = name => JSON.parse(readFileSync(`outbox/espn-core-fixtures/${name}.json`, 'utf8'))
const flat = b => [...(b?.splits?.categories || []).flatMap(c => c.stats || []), ...(b?.stats || [])]
  .map(s => `${s.name}|${s.value ?? null}|${s.displayValue ?? null}`)

// A template literal from a source file, evaluated with the given names: the URL each side really builds.
function template(src, anchor, vars) {
  const i = src.indexOf(anchor)
  if (i < 0 || src.indexOf(anchor, i + 1) >= 0) throw new Error(`template anchor missing or not unique: ${anchor}`)
  const tpl = src.slice(i + anchor.length).match(/^\s*`([^`]+)`/)
  if (!tpl) throw new Error(`no template literal after: ${anchor}`)
  return new Function(...Object.keys(vars), `return \`${tpl[1]}\``)(...Object.values(vars))
}

function run(D) {
  const results = []
  const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail })
  const { src, runner, wf } = D

  // 1. No core fetch left in the relay.
  const coreFetch = [...src.matchAll(/fetch\(\s*[^;]{0,240}?(sports\.core\.api\.espn\.com|\$\{compBase\}|\$\{CORE\})/g)].map(m => src.slice(0, m.index).split('\n').length)
  check('no read site in src/index.js fetches the core API (403 to the Worker)', coreFetch.length === 0, `fetch of a core URL at line(s) ${coreFetch.join(', ')}`)
  const hostLines = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => l.includes('sports.core.api.espn.com') && !/^\s*\/\//.test(l)).map(([n]) => n)
  check('no code line in src/index.js names the core host (the provenance stamp would claim a fetch)', hostLines.length === 0, `line(s) ${hostLines.join(', ')}`)
  const body = (start, end) => { const a = src.indexOf(start); const b = src.indexOf(end, a + 1); return a >= 0 && b > a ? src.slice(a, b) : '' }
  const sites = {
    'golf competitor stats': body('async function handleGolfCompetitorStats(', '\nasync function '),
    'golf eventlog': body('async function handleGolfEventlog(', '\nasync function '),
    'soccer xg': body("if (pathname === '/soccer/xg') {", "if (pathname === '/soccer/sub-impact') {"),
    'soccer sub-impact': body("if (pathname === '/soccer/sub-impact') {", '/soccer-fbref/'),
  }
  for (const [name, b] of Object.entries(sites)) {
    check(`${name} reads the mirror`, b.includes('readCoreMirror(env,'), 'no readCoreMirror call in its body')
    // Any fetch left in a read site goes to the site API (ESPN_API_BASE, which the Worker reaches),
    // never to a variable or host that could be the core API.
    const others = [...b.matchAll(/\bfetch\(\s*([^,)]{0,60})/g)].map(m => m[1].trim()).filter(a => !a.startsWith('`${ESPN_API_BASE}/'))
    check(`${name} fetches nothing but the site API`, others.length === 0, `other fetch target(s): ${others.join(' ; ')}`)
  }
  check('the xg answer says when each side was mirrored (`_mirror`)', sites['soccer xg'].includes('_mirror: {'), '`_mirror` is gone from the payload')
  check('the sub-impact answer counts positions it could not read', /positionsUnresolved,\s*\n\s*_source/.test(sites['soccer sub-impact']), '`positionsUnresolved` is not in the payload')
  check('/d1/execute allows the mirror table', /CORE_MIRROR_TABLE\];\s*\n\s*const tableName = sql\.match/.test(src), 'CORE_MIRROR_TABLE is not the last ALLOWED_TABLES entry')

  // 2. The runner and the relay key the same resource the same way.
  const v = { eventId: '401850980', athleteId: '11183', season: '2026', encodeURIComponent }
  const g = { id: '401850980' }, c = { id: '11183' }
  const pairs = [
    ['golf-competitor-stats',
      M.coreUrlOf(template(sites['golf competitor stats'], 'const path = ', { ...v })),
      template(runner, 'const statUrl = c => ', { CORE: 'https://sports.core.api.espn.com/v2/sports', ev: g, c })],
    ['golf-eventlog',
      M.coreUrlOf(template(sites['golf eventlog'], 'const path = ', { ...v })),
      template(runner, 'const logs = season ? comps.map(c => ', { CORE: 'https://sports.core.api.espn.com/v2/sports', season: '2026', c })],
    ['soccer-team-stats',
      M.coreUrlOf(template(sites['soccer xg'], "const compPath = ", { league: 'eng.1', eventId: '401879244' }) + '/competitors/331/statistics'),
      template(runner, 'const teamUrl = (g, c) => ', { CORE: 'https://sports.core.api.espn.com/v2/sports', g: { lg: 'eng.1', ev: { id: '401879244' } }, c: { id: '331' } })],
    ['soccer-athlete',
      M.coreUrlOf(template(sites['soccer sub-impact'], 'const m = await readCoreMirror(env,\n                    ', { league: 'eng.1', athleteId: '342029' })),
      template(runner, 'if (on) athleteUrls.push(', { CORE: 'https://sports.core.api.espn.com/v2/sports', g: { lg: 'eng.1' }, on: '342029' })],
  ]
  for (const [kind, relayUrl, runnerUrl] of pairs) {
    const rk = D.key(relayUrl), wk = D.key(runnerUrl)
    check(`${kind}: the relay and the runner build one key, of this kind`, rk === wk && D.kind(relayUrl) === kind && D.kind(runnerUrl) === kind,
      `relay ${relayUrl} -> ${rk} (${D.kind(relayUrl)}); runner ${runnerUrl} -> ${wk} (${D.kind(runnerUrl)})`)
  }

  const norm = D.key('http://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/athletes/342029/?lang=en&region=us')
  check('the key is https, without query string or trailing slash (ESPN $refs carry ?lang=en&region=us)',
    norm === 'https://sports.core.api.espn.com/v2/sports/soccer/leagues/eng.1/athletes/342029', norm)

  // 3. Trimming keeps what the readers use, on the raw bodies a runner read.
  const gs = fx('golf-competitor-stats').body, ts = D.trim('golf-competitor-stats', gs)
  check('golf stats: every stat kept with name, value and displayValue', JSON.stringify(flat(ts)) === JSON.stringify(flat(gs)) && flat(gs).length >= 20, `${flat(ts).length} of ${flat(gs).length}`)
  const picked = Object.fromEntries(flat(ts).map(s => s.split('|')).map(([n, val]) => [n, val]))
  check('golf stats: the Austin winner reads -17 to par, 299.2 yards, 75 greens', picked.scoreToPar === '-17' && picked.driveDistAvg === '299.2' && picked.gir === '75', JSON.stringify({ scoreToPar: picked.scoreToPar, driveDistAvg: picked.driveDistAvg, gir: picked.gir }))
  for (const side of ['home', 'away']) {
    const raw = fx(`soccer-team-stats-${side}`).body, t = D.trim('soccer-team-stats', raw)
    const xg = flat(t).find(s => s.startsWith('expectedGoals|'))
    check(`soccer ${side}: every stat kept, xG present, body at most a third of raw`,
      JSON.stringify(flat(t)) === JSON.stringify(flat(raw)) && xg && JSON.stringify(t).length * 3 < JSON.stringify(raw).length,
      `${flat(t).length} of ${flat(raw).length} stats, ${JSON.stringify(t).length} of ${JSON.stringify(raw).length} bytes, xG ${xg}`)
  }
  const el = fx('golf-eventlog').body, tel = D.trim('golf-eventlog', el)
  const refs = b => (b.events?.items || b.items || []).map(i => [i.event?.$ref, i.competition?.$ref, i.competitor?.$ref, i.statistics?.$ref, i.played ?? null].join('|'))
  check('golf eventlog: every item keeps its four refs and `played`', JSON.stringify(refs(tel)) === JSON.stringify(refs(el)) && refs(el).length > 0, `${refs(tel).length} of ${refs(el).length}`)
  const at = fx('soccer-athlete').body
  check('soccer athlete: the position abbreviation is kept', D.trim('soccer-athlete', at)?.position?.abbreviation === at.position?.abbreviation && !!at.position?.abbreviation, JSON.stringify(D.trim('soccer-athlete', at)))

  // 3b. The golf leaderboard's first event. The shape is what a runner measured on 2026-11-25 18:05Z (outbox/espn-golf-leaderboard-shape-*.json):
  // Hero World Challenge, status.type.state 'pre', competitions[0] with no competitors key.
  const gev = (state, extra = {}) => ({ id: '401850982', name: 'Hero World Challenge', status: state === undefined ? undefined : { type: { state, completed: state === 'post' } }, competitions: [{ id: '401850982', ...extra }] })
  const gfield = D.golfField
  check('golf: an event that has not started and lists no competitors is "no field yet"', gfield(gev('pre')).kind === 'no field yet', JSON.stringify(gfield(gev('pre'))))
  check('golf: an event under way that lists no competitors is a failed read', gfield(gev('in')).kind === 'failed', JSON.stringify(gfield(gev('in'))))
  check('golf: a finished event that lists no competitors is a failed read', gfield(gev('post')).kind === 'failed', JSON.stringify(gfield(gev('post'))))
  check('golf: an event with no status at all and no competitors is a failed read (an unknown state is not excused)', gfield(gev(undefined)).kind === 'failed', JSON.stringify(gfield(gev(undefined))))
  check('golf: an event with no competition at all and no status is a failed read', gfield({ id: '1', name: 'x' }).kind === 'failed', JSON.stringify(gfield({ id: '1', name: 'x' })))
  check('golf: competitors that are not an array (an object) are not a field', gfield(gev('pre', { competitors: {} })).kind === 'no field yet' && gfield(gev('in', { competitors: {} })).kind === 'failed', 'an object was read as a field')
  const withField = gfield(gev('in', { competitors: [{ id: '1' }, { id: '2' }] }))
  check('golf: a listed field is returned as it is, whatever the state', withField.kind === 'field' && withField.comps.length === 2 && gfield(gev('pre', { competitors: [{ id: '1' }] })).kind === 'field' && gfield(gev('post', { competitors: [{ id: '1' }] })).kind === 'field', JSON.stringify(withField))
  check('golf: an empty field array is a field of nobody, not a failure, in every state', ['pre', 'in', 'post'].every(st => gfield(gev(st, { competitors: [] })).kind === 'field'), 'an empty array was refused')
  const gpass = D.runner.slice(D.runner.indexOf('async function golfPass()'))
  check('golf: golfPass reads its field through golfFieldOf, and counts only a failed one', /golfFieldOf\(ev\)/.test(gpass) && /kind === 'failed'\) \{ count\('site golf leaderboard', 'failed'\)/.test(gpass) && /kind === 'no field yet'\) \{ console\.log/.test(gpass), 'golfPass does not branch on the three kinds')

  // 3c. Which soccer events the pass reads. The statuses are what ESPN really sent (outbox/fixture-cbb-espn-live-2026-12-01.json: STATUS_CANCELED state post completed false, STATUS_FINAL state post
  // completed true, STATUS_IN_PROGRESS and STATUS_HALFTIME state in, completed false); the soccer names are ESPN's own for the same machinery.
  const sev = (name, state, completed) => ({ id: '401933716', status: { type: { name, state, ...(completed === undefined ? {} : { completed }) } } })
  const rd = D.soccerRead
  check('soccer: a CANCELED fixture (state post, completed false) is skipped and counted, not read', JSON.stringify(rd(sev('STATUS_CANCELED', 'post', false))) === JSON.stringify({ state: null, skipped: 'canceled or postponed' }), JSON.stringify(rd(sev('STATUS_CANCELED', 'post', false))))
  check('soccer: a POSTPONED fixture is skipped the same way', rd(sev('STATUS_POSTPONED', 'post', false)).skipped === 'canceled or postponed' && rd(sev('STATUS_POSTPONED', 'post', false)).state === null, JSON.stringify(rd(sev('STATUS_POSTPONED', 'post', false))))
  check('soccer: a finished game (state post, completed true) is read as post, whatever the full-time word', ['STATUS_FULL_TIME', 'STATUS_FINAL', 'STATUS_FINAL_AET', 'STATUS_FINAL_PEN'].every(n => rd(sev(n, 'post', true)).state === 'post' && rd(sev(n, 'post', true)).skipped === null), 'a finished game was skipped or misread')
  check('soccer: a game under way is read as in, completed false notwithstanding', ['STATUS_IN_PROGRESS', 'STATUS_HALFTIME', 'STATUS_FIRST_HALF', 'STATUS_SECOND_HALF'].every(n => rd(sev(n, 'in', false)).state === 'in' && rd(sev(n, 'in', false)).skipped === null), 'a live game was skipped')
  check('soccer: a game not started (state pre) is neither read nor counted as skipped', rd(sev('STATUS_SCHEDULED', 'pre', false)).state === null && rd(sev('STATUS_SCHEDULED', 'pre', false)).skipped === null, JSON.stringify(rd(sev('STATUS_SCHEDULED', 'pre', false))))
  check('soccer: a post event that says nothing about `completed` is read as before (an unknown shape is not excused)', rd(sev('STATUS_FULL_TIME', 'post', undefined)).state === 'post' && rd(sev('STATUS_FULL_TIME', 'post', undefined)).skipped === null, JSON.stringify(rd(sev('STATUS_FULL_TIME', 'post', undefined))))
  check('soccer: the status is read from the competition when the event carries none', rd({ id: '1', competitions: [{ status: { type: { name: 'STATUS_CANCELED', state: 'post', completed: false } } }] }).skipped === 'canceled or postponed' && rd({ id: '1', competitions: [{ status: { type: { name: 'STATUS_FULL_TIME', state: 'post', completed: true } } }] }).state === 'post', 'the competition-level status was ignored')
  check('soccer: an event with no status at all is neither read nor skipped (and does not throw)', rd({ id: '1' }).state === null && rd({ id: '1' }).skipped === null && rd(undefined).state === null, JSON.stringify(rd({ id: '1' })))
  const spass = D.runner.slice(D.runner.indexOf('async function soccerPass('), D.runner.indexOf('// ── Golf'))
  check('soccer: soccerPass asks soccerReadState, skips and counts a skipped fixture, and prints the count', /soccerReadState\(ev\)/.test(spass) && /if \(r\.skipped\) \{ skipped\+\+; continue \}/.test(spass) && /\$\{skipped\} canceled or postponed fixture\(s\) skipped/.test(spass), 'soccerPass does not skip and count a canceled fixture')
  check('soccer: a skipped fixture is not counted as a failed read', !/skipped[^\n]{0,40}count\([^)]*'failed'\)/.test(spass), 'a skipped fixture is counted as failed')

  // 4. A missing row is said.
  return { results, check, pending: (async () => {
    const none = await D.read({ ARCHIVE_DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) } }, 'golf/leagues/pga/events/1/competitions/1/competitors/1/statistics/0')
    check('a missing mirror row reads as "not mirrored", with no body', none.body === null && none.error === 'not mirrored', JSON.stringify(none))
    const broken = await D.read({ ARCHIVE_DB: { prepare: () => { throw new Error('no such table') } } }, 'golf/leagues/pga/events/1/competitions/1/competitors/1/statistics/0')
    check('a failed mirror read says so', broken.body === null && /mirror read failed/.test(broken.error || ''), JSON.stringify(broken))

    // 5. The dispatch.
    const tick = body("if (_journalismShouldFire) {", '\n        }')
    check('the */15 tick dispatches the runner', tick.includes('dispatchEspnCoreMirror(env)'), 'no dispatch inside the */15 block')
    check('the dispatch posts to espn-core-mirror.yml', /async function dispatchEspnCoreMirror[\s\S]{0,700}actions\/workflows\/espn-core-mirror\.yml\/dispatches/.test(src), 'wrong or missing workflow')
    check('the workflow has no GitHub schedule (it fires hours late here)', !/^\s*schedule:/m.test(wf) && /workflow_dispatch:/.test(wf), 'a schedule: block is present')
    const lg = D.leagues(src)
    check('the runner mirrors the relay\'s soccer leagues (18 or more, MLS, EPL, UCL and the World Cup among them)',
      lg.length >= 18 && ['usa.1', 'eng.1', 'uefa.champions', 'fifa.world'].every(x => lg.includes(x)), `${lg.length}: ${lg.join(', ')}`)
  })() }
}

async function evaluate(D) { const r = run(D); await r.pending; return r.results }
const print = results => {
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.ok ? '' : `\n      → ${r.detail}`}`)
  const passed = results.filter(r => r.ok).length
  console.log(`\n${passed}/${results.length} checks passed`)
  return passed === results.length
}

const base = {
  src: readFileSync('src/index.js', 'utf8'), runner: readFileSync('scripts/espn-core-mirror.mjs', 'utf8'),
  wf: readFileSync('.github/workflows/espn-core-mirror.yml', 'utf8'),
  key: M.coreMirrorKey, kind: M.coreMirrorKind, trim: M.trimCoreBody, read: M.readCoreMirror, leagues: soccerLeaguesFrom, golfField: golfFieldOf, soccerRead: soccerReadState,
}
const swap = (field, a, b) => { if (base[field].split(a).length !== 2) throw new Error(`mutation anchor not unique in ${field}: ${a.slice(0, 60)}`); return { ...base, [field]: base[field].replace(a, b) } }

if (process.argv.includes('--self-test')) {
  const mutants = {
    'a core fetch put back in golf stats': swap('src', 'const mirror = await readCoreMirror(env, path);\n    if (!mirror.body) return { ok: false, error: mirror.error, eventId, athleteId };',
      'const mirror = await readCoreMirror(env, path); await fetch(path);\n    if (!mirror.body) return { ok: false, error: mirror.error, eventId, athleteId };'),
    'the core host written back into a read site': swap('src', '`soccer/leagues/${league}/athletes/${athleteId}`);', '`https://sports.core.api.espn.com/v2/sports/soccer/leagues/${league}/athletes/${athleteId}`);'),
    'the key keeps the query string': { ...base, key: u => String(u).replace(/^http:/, 'https:') },
    'trim drops displayValue': { ...base, trim: (k, b) => { const t = M.trimCoreBody(k, b); for (const c of t?.splits?.categories || []) for (const s of c.stats) delete s.displayValue; return t } },
    'trim keeps no eventlog played flag': { ...base, trim: (k, b) => { const t = M.trimCoreBody(k, b); for (const i of t?.events?.items || []) delete i.played; return t } },
    'a missing row reads as an empty body': { ...base, read: async (env, u) => { const r = await M.readCoreMirror(env, u); return r.error === 'not mirrored' ? { body: {}, fetchedAt: null, error: null } : r } },
    'the xg `_mirror` field removed': swap('src', '                _mirror: {\n', '                _mirrorGone: {\n'),
    'the dispatch removed from the */15 tick': swap('src', '            ctx.waitUntil(dispatchEspnCoreMirror(env).catch(e =>', '            ctx.waitUntil(Promise.resolve().catch(e =>'),
    'a GitHub schedule added': { ...base, wf: base.wf.replace('on:\n  workflow_dispatch:', "on:\n  schedule:\n    - cron: '*/10 * * * *'\n  workflow_dispatch:") },
    'the runner keys athletes by team': swap('runner', '`${CORE}/soccer/leagues/${g.lg}/athletes/${on}`', '`${CORE}/soccer/leagues/${g.lg}/teams/${on}`'),
    'golf: a missing field is a failed read in every state (the pre-fix rule)': { ...base, golfField: ev => { const c = ev?.competitions?.[0]?.competitors; return Array.isArray(c) ? { kind: 'field', comps: c } : { kind: 'failed' } } },
    'golf: a missing field is excused in every state': { ...base, golfField: ev => { const c = ev?.competitions?.[0]?.competitors; return Array.isArray(c) ? { kind: 'field', comps: c } : { kind: 'no field yet' } } },
    'golf: only an event under way is excused': { ...base, golfField: ev => { const c = ev?.competitions?.[0]?.competitors; return Array.isArray(c) ? { kind: 'field', comps: c } : ev?.status?.type?.state === 'in' ? { kind: 'no field yet' } : { kind: 'failed' } } },
    'golf: an unknown state is excused': { ...base, golfField: ev => { const c = ev?.competitions?.[0]?.competitors; return Array.isArray(c) ? { kind: 'field', comps: c } : ev?.status?.type?.state !== 'in' && ev?.status?.type?.state !== 'post' ? { kind: 'no field yet' } : { kind: 'failed' } } },
    'golf: an empty field array is refused': { ...base, golfField: ev => { const c = ev?.competitions?.[0]?.competitors; return Array.isArray(c) && c.length ? { kind: 'field', comps: c } : ev?.status?.type?.state === 'pre' ? { kind: 'no field yet' } : { kind: 'failed' } } },
    'golf: a field is turned into a wait when the event is pre': { ...base, golfField: ev => { const c = ev?.competitions?.[0]?.competitors; return ev?.status?.type?.state === 'pre' ? { kind: 'no field yet' } : Array.isArray(c) ? { kind: 'field', comps: c } : { kind: 'failed' } } },
    'golf: golfPass no longer asks golfFieldOf': swap('runner', '  const fld = golfFieldOf(ev)\n', '  const fld = { kind: \'failed\' }\n'),
    'golf: golfPass counts a wait as a failure': swap('runner', "if (fld.kind === 'no field yet') { console.log(", "if (fld.kind === 'no field yet') { count('site golf leaderboard', 'failed'); console.log("),
    'soccer: a canceled fixture is read like a finished game (the pre-fix rule)': { ...base, soccerRead: ev => { const s = ev?.status?.type?.state || ev?.competitions?.[0]?.status?.type?.state; return s === 'in' || s === 'post' ? { state: s, skipped: null } : { state: null, skipped: null } } },
    'soccer: every post event is skipped': { ...base, soccerRead: ev => { const r = soccerReadState(ev); return r.state === 'post' ? { state: null, skipped: 'canceled or postponed' } : r } },
    'soccer: a post event with no `completed` is skipped': { ...base, soccerRead: ev => { const t = ev?.status?.type?.state ? ev.status.type : ev?.competitions?.[0]?.status?.type; return t?.state === 'post' && t.completed !== true ? { state: null, skipped: 'canceled or postponed' } : soccerReadState(ev) } },
    'soccer: a live game with completed false is skipped': { ...base, soccerRead: ev => { const t = ev?.status?.type?.state ? ev.status.type : ev?.competitions?.[0]?.status?.type; return t?.completed === false ? { state: null, skipped: 'canceled or postponed' } : soccerReadState(ev) } },
    'soccer: a postponed fixture is read': { ...base, soccerRead: ev => { const t = ev?.status?.type; return t?.name === 'STATUS_POSTPONED' ? { state: 'post', skipped: null } : soccerReadState(ev) } },
    'soccer: a pre game is counted as skipped': { ...base, soccerRead: ev => { const r = soccerReadState(ev); return r.state === null && r.skipped === null && (ev?.status?.type?.state === 'pre') ? { state: null, skipped: 'canceled or postponed' } : r } },
    'soccer: the competition-level status is ignored': { ...base, soccerRead: ev => soccerReadState({ ...ev, competitions: undefined }) },
    'soccer: soccerPass no longer asks soccerReadState': swap('runner', '        const r = soccerReadState(ev)\n', "        const r = { state: ev?.status?.type?.state, skipped: null }\n"),
    'soccer: soccerPass skips without counting': swap('runner', 'if (r.skipped) { skipped++; continue }', 'if (r.skipped) { continue }'),
    'soccer: a skipped fixture is counted as a failed read': swap('runner', 'if (r.skipped) { skipped++; continue }', "if (r.skipped) { skipped++; count('site soccer scoreboard', 'failed'); continue }"),
    'the mirror table not allowed': swap('src', '                CORE_MIRROR_TABLE];', "                'espn_core_mirror_x'];"),
  }
  let survived = 0
  for (const [name, D] of Object.entries(mutants)) {
    let red
    try { red = (await evaluate(D)).filter(r => !r.ok).length } catch (e) { red = `threw: ${e.message.slice(0, 80)}` }
    const caught = typeof red === 'string' || red > 0
    console.log(`${caught ? 'CAUGHT' : 'SURVIVED'}  ${name} (${red}${typeof red === 'number' ? ' red' : ''})`)
    if (!caught) survived++
  }
  const clean = (await evaluate(base)).every(r => r.ok)
  console.log(`\nself-test: ${Object.keys(mutants).length - survived}/${Object.keys(mutants).length} mutants caught; clean run ${clean ? 'green' : 'RED'}`)
  process.exit(survived === 0 && clean ? 0 : 1)
}
process.exit(print(await evaluate(base)) ? 0 : 1)
