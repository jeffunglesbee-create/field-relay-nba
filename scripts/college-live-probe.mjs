#!/usr/bin/env node
// What ESPN and CollegeFootballData (CFBD) answer for named LIVE college football games, and how fresh each is.
// CFBD rows are never printed: field names, counts and the newest play's age only. The key is never printed.
// Usage: CBBD_API_KEY=... node scripts/college-live-probe.mjs   (PAIRS="Stanford:Oregon State,Liberty:New Mexico"; CFBD_ORIGIN is for the self-test)
const KEY = typeof process.env.CBBD_API_KEY === 'string' ? process.env.CBBD_API_KEY.trim() : null
const scrub = t => { const clean = KEY && KEY.length >= 8 ? t.split(KEY).join('[key]') : t; if (KEY && KEY.length >= 8 && clean.includes(KEY.slice(0, 12))) throw new Error('refusing to print: key material'); return clean }
const say = l => console.log(scrub(l))
const PAIRS = (process.env.PAIRS ? process.env.PAIRS : 'Stanford:Oregon State,Liberty:New Mexico').split(',').map(p => p.split(':').map(x => x.trim()))
const CFBD = process.env.CFBD_ORIGIN ? process.env.CFBD_ORIGIN : 'https://api.collegefootballdata.com'
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football'
const age = t => { const ms = Date.parse(t); return Number.isFinite(ms) ? `${Math.round((Date.now() - ms) / 1000)}s ago` : 'no timestamp' }
const sides = texts => { const rush = texts.filter(t => /\brush\b/i.test(t)); const pass = texts.filter(t => /\bpass\b/i.test(t)); const side = l => l.filter(t => /\b(left|right|middle)\b/i.test(t)).length; return `runs with a side ${side(rush)}/${rush.length}, passes with a side ${side(pass)}/${pass.length}, passes with short or deep ${pass.filter(t => /\b(short|deep)\b/i.test(t)).length}/${pass.length}` }
async function get(url, auth) {
  try { const r = await fetch(url, { headers: auth ? { authorization: `Bearer ${KEY}`, accept: 'application/json' } : { accept: 'application/json' }, signal: AbortSignal.timeout(20000) }); const body = await r.text(); let json = null; try { json = JSON.parse(body) } catch { json = null }; return { status: r.status, json } }
  catch (e) { return { status: `error ${e.name}`, json: null } }
}
const filled = list => { const m = new Map(); const walk = (v, at) => { if (Array.isArray(v)) { if (v.length) m.set(at, (m.has(at) ? m.get(at) : 0) + 1) } else if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, at ? `${at}.${k}` : k) } else if (v !== null && v !== undefined && v !== '') m.set(at, (m.has(at) ? m.get(at) : 0) + 1) }; for (const x of list) walk(x, ''); return [...m].map(([k, n]) => n === list.length ? k : `${k}(${n})`).join(' ') }

say(`RUN ${new Date().toISOString()}`)
const board = await get(`${ESPN}/scoreboard?groups=80&limit=500`)
const events = board.json && Array.isArray(board.json.events) ? board.json.events : null
say(`BOARD ${board.status} events=${events ? events.length : 'none read'}`)
const found = events ? events.filter(ev => PAIRS.some(p => p.every(t => ev.competitions[0].competitors.some(c => c.team.location === t)))) : []
say(`FOUND ${found.length} of ${PAIRS.length}: ${found.map(e => `${e.id} ${e.shortName}`).join(' | ')}`)
if (events && found.length < PAIRS.length) say(`BOARD-LIST ${events.map(e => `${e.shortName} ${e.date} ${e.status?.type?.state}`).join(' | ')}`)

for (const ev of found) {
  const c = ev.competitions[0]
  say(`GAME ${ev.shortName} | ${c.status.type.detail} | state=${c.status.type.state} | ${c.competitors.map(x => `${x.team.abbreviation} ${x.score}`).join(' - ')}`)
  const s = await get(`${ESPN}/summary?event=${ev.id}`)
  if (s.json) {
    const drives = s.json.drives ? [...(s.json.drives.previous ? s.json.drives.previous : []), ...(s.json.drives.current ? [s.json.drives.current] : [])] : []
    const plays = [...new Map(drives.flatMap(d => Array.isArray(d.plays) ? d.plays : []).map(p => [p.id, p])).values()]
    say(`ESPN ${s.status} plays=${plays.length} fields: ${filled(plays)}`)
    say(`ESPN text: ${sides(plays.map(p => String(p.text)))}`)
    for (const p of plays.slice(-3)) say(`ESPN last: Q${p.period?.number} ${p.clock?.displayValue} (${age(p.wallclock)}) ${p.text}`)
    for (const t of (s.json.boxscore && Array.isArray(s.json.boxscore.players) ? s.json.boxscore.players : [])) {
      const athletes = t.statistics.flatMap(x => Array.isArray(x.athletes) ? x.athletes : [])
      say(`ESPN box ${t.team.abbreviation}: stat rows=${athletes.length} with a starter flag=${athletes.filter(a => a.starter !== undefined).length}`)
    }
  } else say(`ESPN summary ${s.status}: not read`)

  if (!KEY) { say('CFBD skipped: no key'); continue }
  const year = ev.season.year
  const g = await get(`${CFBD}/games?id=${ev.id}`, true)
  say(`CFBD /games ${g.status} rows=${Array.isArray(g.json) ? `${g.json.length} completed=${g.json[0]?.completed} homePoints=${g.json[0]?.homePoints} awayPoints=${g.json[0]?.awayPoints}` : 'not read'}`)
  const live = await get(`${CFBD}/live/plays?gameId=${ev.id}`, true)
  const lp = live.json && Array.isArray(live.json.drives) ? live.json.drives.flatMap(d => Array.isArray(d.plays) ? d.plays : []) : null
  if (lp) {
    const newest = [...lp].sort((a, b) => Date.parse(a.wallClock) - Date.parse(b.wallClock)).at(-1)
    say(`CFBD /live/plays ${live.status} status=${live.json.status} period=${live.json.period} clock=${live.json.clock} drives=${live.json.drives.length} plays=${lp.length} newest=Q${newest?.period} ${newest?.clock} (${age(newest?.wallClock)})`)
    say(`CFBD live text: ${sides(lp.map(p => String(p.playText)))}`)
  } else say(`CFBD /live/plays ${live.status} not read: ${JSON.stringify(live.json).slice(0, 200)}`)
  const row = Array.isArray(g.json) ? g.json[0] : null
  for (const [label, team] of row ? [['home', row.homeTeam], ['away', row.awayTeam]] : []) {
    const d = await get(`${CFBD}/passing/plays?year=${year}&seasonType=postseason&team=${encodeURIComponent(team)}`, true)
    say(`CFBD /passing/plays ${label} ${d.status} season rows=${Array.isArray(d.json) ? `${d.json.length}, this game=${d.json.filter(x => String(x.gameId) === String(ev.id)).length}` : 'not read'}`)
  }
  for (const path of [`/rushing/plays?gameId=${ev.id}`, `/plays/stats?gameId=${ev.id}`]) {
    const d = await get(`${CFBD}${path}`, true)
    const list = Array.isArray(d.json) ? d.json : null
    say(`CFBD ${path.split('?')[0]} ${d.status} rows=${list ? list.length : `not read: ${JSON.stringify(d.json).slice(0, 200)}`}${list && list.length ? ` fields: ${filled(list)}` : ''}`)
  }
}
say('DONE')
