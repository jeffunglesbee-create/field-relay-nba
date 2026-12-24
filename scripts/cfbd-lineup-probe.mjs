#!/usr/bin/env node
// Does CollegeFootballData (CFBD) serve starting lineups? Reads the public API description and asks for one game's data with the relay's key.
// Prints SHAPES only (field names, types, counts), never the vendor's rows (CFBD Terms section 5), and never the key.
// Usage: CBBD_API_KEY=... node scripts/cfbd-lineup-probe.mjs   (GAME_ID, TEAM, YEAR, CFBD_ORIGIN optional; CFBD_ORIGIN is for the local self-test only)
const ORIGIN = process.env.CFBD_ORIGIN ?? 'https://api.collegefootballdata.com'
const KEY = typeof process.env.CBBD_API_KEY === 'string' ? process.env.CBBD_API_KEY.trim() : null
const GAME = process.env.GAME_ID ?? '401874413', TEAM = process.env.TEAM ?? 'Air Force', YEAR = process.env.YEAR ?? '2026'
const WORDS = /line.?up|starter|starting|depth|participa|formation|personnel|on.?field|snap/i
const scrub = text => { const clean = KEY && KEY.length >= 8 ? text.split(KEY).join('[key]') : text; if (KEY && KEY.length >= 8 && clean.includes(KEY.slice(0, 12))) throw new Error('refusing to print: key material in output'); return clean }
const say = line => console.log(scrub(line))
if (!KEY) { say('FAIL no key in CBBD_API_KEY: nothing was asked'); process.exit(1) }

async function get(path, auth) {
  try {
    const r = await fetch(new URL(path, ORIGIN), { headers: auth ? { authorization: `Bearer ${KEY}`, accept: 'application/json' } : { accept: 'application/json' }, signal: AbortSignal.timeout(20000) })
    const body = await r.text(); let json = null; try { json = JSON.parse(body) } catch { json = null }
    return { status: r.status, json, bytes: body.length }
  } catch (e) { return { status: `error ${e.name}`, json: null, bytes: 0 } }
}
// every key path in a value, with counts; values are never kept
function shape(v, at, out, depth) {
  if (depth > 6) return out
  if (Array.isArray(v)) { for (const x of v) shape(x, `${at}[]`, out, depth + 1); return out }
  if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) { const p = at ? `${at}.${k}` : k; out.set(p, (out.get(p) ?? 0) + 1); shape(x, p, out, depth + 1) } }
  return out
}

// 1. the public description (no key sent)
let spec = null
for (const p of ['/api-docs.json', '/swagger.json', '/openapi.json', '/api/docs/swagger.json']) {
  const r = await get(p, false); say(`DOC ${p} -> ${r.status} ${r.bytes} bytes${r.json?.paths ? ' (API description)' : ''}`)
  if (r.json?.paths) { spec = r.json; break }
}
if (spec) {
  const paths = Object.keys(spec.paths)
  say(`SPEC paths=${paths.length} ${paths.join(' ')}`)
  const schemas = spec.components?.schemas ?? spec.definitions ?? {}
  const hits = []
  for (const [name, s] of Object.entries(schemas)) { if (WORDS.test(name)) hits.push(name); for (const k of Object.keys(s.properties ?? {})) if (WORDS.test(k)) hits.push(`${name}.${k}`) }
  say(`SPEC schemas searched=${Object.keys(schemas).length}`)
  say(`SPEC lineup-like: paths=${JSON.stringify(paths.filter(p => WORDS.test(p)))} schema names and fields=${JSON.stringify(hits)}`)
}

// 2. this game, with the key: status, row count, field names, lineup-like fields
const q = o => new URLSearchParams(o).toString()
for (const path of [`/games?${q({ id: GAME })}`, `/roster?${q({ team: TEAM, year: YEAR })}`, `/games/players?${q({ id: GAME })}`, `/plays/stats?${q({ gameId: GAME })}`, `/live/plays?${q({ gameId: GAME })}`]) {
  const r = await get(path, true)
  const rows = Array.isArray(r.json) ? r.json.length : (r.json ? 1 : 0)
  const s = shape(r.json, '', new Map(), 0)
  say(`CALL ${path} -> ${r.status} json=${r.json !== null} rows=${rows} fields=${JSON.stringify([...s.keys()])}`)
  say(`CALL ${path} lineup-like fields=${JSON.stringify([...s.keys()].filter(k => WORDS.test(k.split('.').pop())))}`)
  if (path.startsWith('/roster') && Array.isArray(r.json)) say(`CALL ${path} players with a position=${r.json.filter(x => x.position).length}, with a jersey=${r.json.filter(x => x.jersey !== null && x.jersey !== undefined).length}`)
  if (path.startsWith('/plays/stats') && Array.isArray(r.json)) say(`CALL ${path} distinct athletes=${new Set(r.json.map(x => x.athleteId)).size}, stat types=${JSON.stringify([...new Set(r.json.map(x => x.statType))])}`)
}
for (const p of ['/passing/plays', '/rushing/plays']) say(`DETAIL ${p} parameters=${spec?.paths?.[p]?.get?.parameters ? spec.paths[p].get.parameters.map(x => x.name + (x.required ? '*' : '')).join(',') : 'not in the description'}`)
// 3. per-play detail: how many of this game's rows fill each field, and the value set of short label fields
for (const path of [`/passing/plays?${q({ year: YEAR, team: TEAM, seasonType: 'postseason' })}`, `/rushing/plays?${q({ gameId: GAME })}`]) {
  const r = await get(path, true)
  if (!Array.isArray(r.json)) { say(`DETAIL ${path} -> ${r.status} json=${r.json !== null} rows=not-a-list reply=${JSON.stringify(r.json).slice(0, 300)}`); continue }
  const fields = [...new Set(r.json.flatMap(x => Object.keys(x)))]
  say(`DETAIL ${path} -> ${r.status} rows=${r.json.length} filled=${fields.map(f => `${f}:${r.json.filter(x => x[f] !== null && x[f] !== undefined && x[f] !== '').length}`).join(' ')}`)
  for (const f of fields) { const v = [...new Set(r.json.map(x => x[f]).filter(x => typeof x === 'string' && x.length <= 16))]; if (v.length >= 1 && v.length <= 8 && /depth|direction|location|gap|side|type|formation|result/i.test(f)) say(`DETAIL ${path.split('?')[0]} ${f} values=${JSON.stringify(v)}`) }
}
// 4. AGG=path,path: season totals. Field paths with how many rows fill each; SCHEMAS=regex prints matching schema field names.
if (process.env.SCHEMAS) for (const [name, sc] of Object.entries(spec?.components?.schemas ?? {})) if (new RegExp(process.env.SCHEMAS).test(name)) say(`SCHEMA ${name}: ${Object.keys(sc.properties ?? sc.enum ?? {}).join(' ')}`)
for (const path of (process.env.AGG ? process.env.AGG.split(',') : [])) {
  const r = await get(path.trim(), true)
  const list = Array.isArray(r.json) ? r.json : (r.json ? [r.json] : [])
  const filled = new Map()
  const leaves = (v, at) => { if (Array.isArray(v)) { for (const x of v) leaves(x, `${at}[]`) } else if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) leaves(x, at ? `${at}.${k}` : k) } else if (v !== null && v !== undefined) filled.set(at, (filled.get(at) ?? 0) + 1) }
  for (const row of list) leaves(row, '')
  const names = [...filled].map(([k, n]) => n === list.length ? k : `${k}(${n})`)
  say(`AGG ${path} -> ${r.status} json=${r.json !== null} rows=${list.length} fields=${filled.size}`)
  for (let i = 0; i < names.length; i += 14) say(`AGG+ ${names.slice(i, i + 14).join(' ')}`)
  if (path.startsWith('/info') && r.json) say(`AGG /info values ${JSON.stringify(r.json)}`)
}
// 5. ZONES=1: how many plays each field zone holds across all teams (counts only)
if (process.env.ZONES) for (const [path, key, n] of [['/passing/teams/season', 'locations', 'attempts'], ['/rushing/teams/season', 'directions', 'carries']]) {
  const r = await get(`${path}?${q({ year: YEAR })}`, true)
  const rows = Array.isArray(r.json) ? r.json : []
  for (const side of ['offense', 'defense']) {
    const at = x => x[side] && x[side][key] ? x[side][key] : null
    const zones = [...new Set(rows.flatMap(x => at(x) ? Object.keys(at(x)) : []))]
    const values = z => rows.map(x => at(x) && at(x)[z] ? at(x)[z][n] : null).filter(Number.isFinite).sort((a, b) => a - b)
    const total = zones.reduce((t, z) => t + values(z).reduce((a, b) => a + b, 0), 0)
    for (const z of zones) { const v = values(z); say(`ZONE ${side} ${z}: teams=${v.length} ${n} min/median/max=${v[0]}/${v[Math.floor(v.length / 2)]}/${v.at(-1)} share=${(100 * v.reduce((a, b) => a + b, 0) / total).toFixed(1)}%`) }
  }
}
// 6. WEEKS=1: can the league's per-play files be pulled week by week, and do they add up to the season files (counts only)
if (process.env.WEEKS) for (const [kind, loc, key, n] of [['passing', 'passLocation', 'locations', 'attempts'], ['rushing', 'rushDirection', 'directions', 'carries']]) {
  const t = await get(`/${kind}/teams/season?${q({ year: YEAR })}`, true)
  const season = Array.isArray(t.json) ? t.json : []
  const teams = new Set(season.map(x => x.team))
  const total = season.reduce((s, x) => s + (x.offense && x.offense[key] ? Object.values(x.offense[key]).reduce((a, z) => a + Number(z[n]), 0) : 0), 0)
  let rows = 0, fbs = 0, located = 0; const games = new Set(), per = []
  for (const [st, weeks] of [['regular', 16], ['postseason', 1]]) for (let w = 1; w <= weeks; w++) {
    const r = await get(`/${kind}/plays?${q({ year: YEAR, week: w, seasonType: st })}`, true)
    if (!Array.isArray(r.json)) { per.push(`${st[0]}${w}:${r.status}`); continue }
    const own = r.json.filter(x => teams.has(x.offense) && !x.isSack && !x.isKneel)
    rows += r.json.length; fbs += own.length; located += own.filter(x => x[loc]).length; for (const x of r.json) games.add(x.gameId)
    per.push(`${st[0]}${w}:${r.json.length}`)
  }
  say(`WEEKS ${kind} rows=${rows} games=${games.size} by week ${per.join(' ')}`)
  say(`WEEKS ${kind} offense rows of the ${teams.size} season-file teams=${fbs} (with ${loc}=${located}) vs season file ${n}=${total}`)
}
say('DONE')
