// One-shot CI probe (workflow_dispatch only): what does ESPN's standings endpoint return for each soccer competition the
// relay's LEAGUES table walks? Written before any code that reads those standings (Rule 68, PROBE-FIRST-A), because the
// only shape on file is the Premier League's (the lab's epl-substrate-probe, 2026-10-03: children[0].standings.entries,
// stats by name, no rank among the keys that probe kept). The question per competition: is there a table at all (a
// league, a league phase, groups) or not (a straight knockout cup), where do the team ids sit, and does a rank or a
// zone note ride in the payload.
//
// URL: the one the relay's /espn-standings route builds, https://site.api.espn.com/apis/v2/sports/soccer/<slug>/standings,
// no query (the route the EPL identity check reads as 20 clubs). Coverage is printed at the end (Rule 91).
import { mkdirSync, writeFileSync } from 'node:fs'

const SLUGS = [
  'eng.1', 'usa.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1',
  'eng.2', 'eng.3', 'eng.4', 'eng.league_cup', 'eng.trophy', 'eng.fa',
  'uefa.champions', 'uefa.europa', 'uefa.europa.conf',
  'uefa.champions_qual', 'uefa.europa_qual', 'uefa.europa.conf_qual',
  'fifa.world',
]
const BASE = 'https://site.api.espn.com/apis/v2/sports/soccer'

const statsOf = (e) => Object.fromEntries((e?.stats ?? []).map(s => [s.name, s.value]))
const groups = (j) => {
  if (Array.isArray(j?.children) && j.children.length) return j.children.map(c => ({ name: c.name ?? c.abbreviation ?? null, entries: c?.standings?.entries ?? [], standingsName: c?.standings?.name ?? null }))
  if (j?.standings?.entries) return [{ name: j.name ?? null, entries: j.standings.entries, standingsName: j.standings.name ?? null }]
  return []
}

mkdirSync('outbox', { recursive: true })
const out = { at: new Date().toISOString(), base: BASE, results: {} }
for (const slug of SLUGS) {
  const url = `${BASE}/${slug}/standings`
  const r = { url }
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'FIELD/1.0', 'Accept': 'application/json' } })
    r.http = res.status
    const text = await res.text()
    r.bytes = text.length
    let j = null
    try { j = JSON.parse(text) } catch { r.parse = 'not json: ' + text.slice(0, 120) }
    // the body itself, byte for byte, for the shapes the parser must read: a league, a lower league, groups, a league phase, conferences
    if (j && ['eng.1', 'eng.4', 'eng.trophy', 'uefa.champions', 'usa.1'].includes(slug)) writeFileSync(`outbox/soccer-standings-raw-${slug}.json`, text)
    if (j) {
      r.topKeys = Object.keys(j)
      r.name = j.name ?? null
      r.seasonYear = j?.season?.year ?? j?.seasons?.[0]?.year ?? null
      r.error = j.error ?? null
      const gs = groups(j)
      r.groups = gs.map(g => ({ name: g.name, standingsName: g.standingsName, entries: g.entries.length }))
      const first = gs.find(g => g.entries.length)?.entries[0]
      if (first) {
        r.entryKeys = Object.keys(first)
        r.teamKeys = Object.keys(first.team ?? {})
        r.firstEntry = { team: { id: first.team?.id, uid: first.team?.uid, displayName: first.team?.displayName, shortDisplayName: first.team?.shortDisplayName, abbreviation: first.team?.abbreviation }, note: first.note ?? null, stats: statsOf(first) }
        r.statNames = [...new Set(gs.flatMap(g => g.entries.flatMap(e => (e.stats ?? []).map(s => s.name))))].sort()
        r.rankAmong = r.statNames.filter(n => /rank|position|seed/i.test(n))
        r.notesSeen = [...new Set(gs.flatMap(g => g.entries.map(e => e.note ? `${e.note.rank ?? ''}|${e.note.description ?? ''}|${e.note.color ?? ''}` : null)).filter(Boolean))]
        // is the entries order the table order? points then goal difference, descending, within each group
        r.orderedByPoints = gs.every(g => g.entries.every((e, i, a) => i === 0 || Number(statsOf(e).points ?? 0) <= Number(statsOf(a[i - 1]).points ?? 0)))
        r.gamesPlayedSpread = (() => { const v = gs.flatMap(g => g.entries.map(e => Number(statsOf(e).gamesPlayed))).filter(Number.isFinite); return v.length ? { min: Math.min(...v), max: Math.max(...v) } : null })()
        r.teamIdsPresent = gs.every(g => g.entries.every(e => e?.team?.id != null))
      }
      // every entry, compactly, so a later session can build fixtures and look a club up without a second fetch
      r.compact = gs.map(g => ({ group: g.name, entries: g.entries.map(e => { const st = statsOf(e); return { id: e.team?.id ?? null, name: e.team?.displayName ?? null, short: e.team?.shortDisplayName ?? null, abbr: e.team?.abbreviation ?? null, rank: st.rank ?? null, gp: st.gamesPlayed ?? null, w: st.wins ?? null, d: st.ties ?? null, l: st.losses ?? null, pts: st.points ?? null, gd: st.pointDifferential ?? null, ded: st.deductions ?? null, note: e.note ? { rank: e.note.rank ?? null, description: e.note.description ?? null } : null } }) }))
      if (slug === 'eng.1' || slug === 'uefa.champions') r.rawFirstTwoEntries = gs.find(g => g.entries.length)?.entries.slice(0, 2) ?? null
    }
  } catch (e) { r.fetchError = String(e?.message || e) }
  out.results[slug] = r
  console.log(`${slug.padEnd(22)} http=${r.http} bytes=${r.bytes} groups=${JSON.stringify((r.groups ?? []).map(g => g.entries))} ordered=${r.orderedByPoints} rank=${JSON.stringify(r.rankAmong ?? null)} notes=${(r.notesSeen ?? []).length}`)
}
// the scoreboard event the cron loop reads for the cup tie on today's slate: do its team ids match the standings entries' ids?
out.scoreboards = {}
for (const [slug, date] of [['eng.league_cup', '20261217'], ['eng.league_cup', '20261216']]) {
  const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${date}`
  const r = { url }
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'FIELD/1.0', 'Accept': 'application/json' } })
    r.http = res.status
    const j = await res.json()
    r.leagueKeys = Object.keys(j.leagues?.[0] ?? {})
    r.leagueSlug = j.leagues?.[0]?.slug ?? null
    r.events = (j.events ?? []).map(ev => { const c = ev.competitions?.[0]; return { id: ev.id, name: ev.name, date: ev.date, status: c?.status?.type?.description, notes: c?.notes ?? null, round: c?.round ?? null, competitors: (c?.competitors ?? []).map(t => ({ homeAway: t.homeAway, id: t.team?.id, uid: t.team?.uid, displayName: t.team?.displayName, short: t.team?.shortDisplayName, abbr: t.team?.abbreviation, recordKeys: (t.records ?? []).map(x => x.name ?? x.type), records: t.records ?? null })) } })
  } catch (e) { r.fetchError = String(e?.message || e) }
  out.scoreboards[`${slug}@${date}`] = r
  console.log(`scoreboard ${slug} ${date} http=${r.http} events=${(r.events ?? []).length}`)
}
// what the table-less competitions actually return
out.noTableBodies = {}
for (const slug of ['eng.league_cup', 'eng.fa', 'uefa.champions_qual']) {
  try { out.noTableBodies[slug] = (await (await fetch(`${BASE}/${slug}/standings`, { headers: { 'User-Agent': 'FIELD/1.0' } })).text()).slice(0, 600) } catch (e) { out.noTableBodies[slug] = String(e) }
}
const read = Object.values(out.results).filter(r => r.http === 200 && (r.groups ?? []).some(g => g.entries > 0)).length
console.log(`\nCoverage: ${SLUGS.length} competitions fetched, ${read} returned a table with entries, ${SLUGS.length - read} did not; one fetch each, bare URL, ${out.at}`)
out.coverage = { fetched: SLUGS.length, withEntries: read }
mkdirSync('outbox', { recursive: true })
writeFileSync(`outbox/soccer-standings-probe-${out.at.replace(/[:.]/g, '-')}.json`, JSON.stringify(out, null, 1))
