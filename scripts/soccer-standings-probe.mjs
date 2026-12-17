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
      if (slug === 'eng.1' || slug === 'uefa.champions') r.rawFirstTwoEntries = gs.find(g => g.entries.length)?.entries.slice(0, 2) ?? null
    }
  } catch (e) { r.fetchError = String(e?.message || e) }
  out.results[slug] = r
  console.log(`${slug.padEnd(22)} http=${r.http} bytes=${r.bytes} groups=${JSON.stringify((r.groups ?? []).map(g => g.entries))} ordered=${r.orderedByPoints} rank=${JSON.stringify(r.rankAmong ?? null)} notes=${(r.notesSeen ?? []).length}`)
}
const read = Object.values(out.results).filter(r => r.http === 200 && (r.groups ?? []).some(g => g.entries > 0)).length
console.log(`\nCoverage: ${SLUGS.length} competitions fetched, ${read} returned a table with entries, ${SLUGS.length - read} did not; one fetch each, bare URL, ${out.at}`)
out.coverage = { fetched: SLUGS.length, withEntries: read }
mkdirSync('outbox', { recursive: true })
writeFileSync(`outbox/soccer-standings-probe-${out.at.replace(/[:.]/g, '-')}.json`, JSON.stringify(out, null, 1))
