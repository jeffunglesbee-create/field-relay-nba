#!/usr/bin/env node
// Task 4 of docs/CC-CMD-2026-12-11-bsd-momentum-capture-dead-request.md, the half that cannot be read from a diff: after the
// deploy that stopped the club and World Cup captures asking BSD for /momentum/ (deploy run 48909937036, success at
// 2026-12-12T01:40:37Z), does a match the capture wrote AFTER that time still hold stats.json, incidents.json, and a
// stats.json that carries a non-empty `momentum` series?
//
// WHAT IT READS (a denominator is printed, Rule 91). For each of the eleven slugs the club capture maps, the relay's R2
// listing of bsd/<slug>/ (GET /bsd/r2/list, 1000 keys a page, followed by cursor); every match with a key whose `uploaded`
// is at or after --since; and, for each such match, stats.json through GET /bsd/r2/read. A match is OK when stats.json and
// incidents.json are listed and the stored stats.json holds `momentum` of at least 1 point.
//
// THE VERDICT IS ONE OF FOUR WORDS and "nothing captured yet" is never a pass:
//   PASS          at least one match was captured since --since and every one is OK
//   FAIL          a match was captured since --since and one of them is not OK
//   NOT-MEASURED  no match has a key uploaded since --since (nothing in a mapped league was in its window yet)
//   INCOMPLETE    a listing could not be read or paged to its end, so the denominator is unknown
// What R2 can and cannot show: the deploy removed a REQUEST, and a request BSD answered 404 never wrote an object, so the
// objects look the same before and after. This proves the stats capture still works after the change. It does not prove
// the request is gone: scripts/check-bsd-club-capture-leagues.mjs pins that, and nothing observable here does.
//
// Read-only: GETs only. Usage: node scripts/bsd-club-capture-read.mjs --since <ISO time> | --self-test | --mutate
import { writeFileSync, mkdirSync, readFileSync, mkdtempSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev'
// The eleven R2 directories BSD_LEAGUE_ID_TO_SLUG maps (scripts/check-bsd-club-capture-leagues.mjs pins that map).
export const SLUGS = ['epl', 'laliga', 'seriea', 'bundesliga', 'ligue1', 'ucl', 'europa', 'eflchamp', 'mls', 'eflcup', 'conference']
const PAGE_CAP = 30

/** Pure. One listing page, or the reason it cannot be used. A truncated page with no cursor cannot be continued. */
export const parseListPage = (status, text) => {
  if (status !== 200) return { error: `list answered ${status}` }
  let j
  try { j = JSON.parse(text) } catch { return { error: 'list is not JSON' } }
  if (!j || !Array.isArray(j.keys)) return { error: 'list has no keys array' }
  if (j.truncated === true && !j.cursor) return { error: 'list is truncated and gives no cursor' }
  return { keys: j.keys, cursor: j.truncated === true ? j.cursor : null }
}

/** Pure. Matches with a key uploaded at or after sinceMs, and how many keys could not be read as bsd/<slug>/<id>/<file>. */
export const matchesSince = (slug, keys, sinceMs) => {
  const by = new Map()
  let unreadable = 0
  for (const k of keys) {
    const p = String(k && k.key).split('/')
    const t = Date.parse(k && k.uploaded)
    if (p.length !== 4 || p[0] !== 'bsd' || p[1] !== slug || !Number.isFinite(t)) { unreadable++; continue }
    if (!by.has(p[2])) by.set(p[2], { slug, id: p[2], files: {}, newest: 0 })
    const m = by.get(p[2])
    m.files[p[3]] = { size: k.size, uploaded: k.uploaded }
    // lineups.json is written by the lineups runner and the finalize lane long after a match was captured (docs/CC-CMD-2026-12-27-bsd-lineups-capture.md), so its upload says nothing about capture
    if (p[3] !== 'lineups.json' && t > m.newest) m.newest = t
  }
  const matches = [...by.values()].filter(m => m.newest >= sinceMs)
  return { matches, unreadable }
}

/** Pure. One match against what the CC-CMD requires of it. */
export const judgeMatch = (m, stats) => {
  const hasStats = 'stats.json' in m.files
  const hasIncidents = 'incidents.json' in m.files
  const points = stats && typeof stats === 'object' && Array.isArray(stats.momentum) ? stats.momentum.length : null
  return {
    slug: m.slug, id: m.id,
    ok: hasStats && hasIncidents && points !== null && points >= 1,
    has_stats: hasStats, has_incidents: hasIncidents,
    momentum_json_present: 'momentum.json' in m.files,
    stats_momentum_points: points,
    newest_upload: new Date(m.newest).toISOString(),
  }
}

/** Pure. The one word. `incomplete` outranks everything: a denominator that is not known cannot be passed. */
export const overall = (judged, incomplete) => {
  if (incomplete) return 'INCOMPLETE'
  if (judged.length === 0) return 'NOT-MEASURED'
  return judged.every(j => j.ok) ? 'PASS' : 'FAIL'
}

const get = async (url) => {
  try {
    const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'FIELD/1.0' }, signal: AbortSignal.timeout(30000) })
    return { status: r.status, text: await r.text() }
  } catch (e) { return { status: 0, text: String(e && e.message || e) } }
}

const main = async () => {
  const i = process.argv.indexOf('--since')
  const sinceText = i >= 0 ? process.argv[i + 1] : undefined
  const sinceMs = Date.parse(sinceText)
  if (!Number.isFinite(sinceMs)) { console.error('FAIL: --since needs an ISO time, e.g. --since 2026-12-12T01:40:37Z'); process.exit(2) }

  const out = { generated_at: new Date().toISOString(), since: new Date(sinceMs).toISOString(), relay: RELAY, slugs: [], matches: [] }
  let incomplete = false, keysListed = 0, pages = 0, unreadable = 0
  const found = []
  for (const slug of SLUGS) {
    const row = { slug, pages: 0, keys: 0, error: null }
    let cursor = null, all = []
    do {
      const q = `prefix=${encodeURIComponent(`bsd/${slug}/`)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
      const r = await get(`${RELAY}/bsd/r2/list?${q}`)
      const page = parseListPage(r.status, r.text)
      if (page.error) { row.error = page.error; break }
      row.pages++; pages++
      all = all.concat(page.keys)
      cursor = page.cursor
      if (cursor && row.pages >= PAGE_CAP) { row.error = `paging stopped at ${PAGE_CAP} pages`; break }
    } while (cursor)
    if (row.error) incomplete = true
    row.keys = all.length; keysListed += all.length
    const m = matchesSince(slug, all, sinceMs)
    unreadable += m.unreadable
    row.matches_since = m.matches.length
    found.push(...m.matches)
    out.slugs.push(row)
  }

  for (const m of found) {
    const r = await get(`${RELAY}/bsd/r2/read?key=${encodeURIComponent(`bsd/${m.slug}/${m.id}/stats.json`)}`)
    let stats = null
    if (r.status === 200) { try { stats = JSON.parse(r.text) } catch { /* judged as no series */ } }
    out.matches.push({ ...judgeMatch(m, stats), stats_read_status: r.status })
  }
  out.verdict = overall(out.matches, incomplete)
  out.coverage = `listed ${keysListed} keys in ${pages} pages across ${out.slugs.filter(s => !s.error).length} of ${SLUGS.length} slugs; ${unreadable} keys unreadable as bsd/<slug>/<id>/<file>; ${found.length} matches with a key uploaded since ${out.since}; stats.json read for ${out.matches.filter(x => x.stats_read_status === 200).length} of ${found.length}`

  mkdirSync('outbox', { recursive: true })
  const stamp = out.generated_at.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  const body = JSON.stringify(out, null, 2) + '\n'
  writeFileSync(`outbox/bsd-club-capture-read-${stamp}.json`, body)
  writeFileSync('outbox/bsd-club-capture-read-latest.json', body)
  console.log(`VERDICT ${out.verdict}`)
  console.log(`coverage: ${out.coverage}`)
  for (const s of out.slugs) console.log(`  ${s.slug.padEnd(11)} pages ${s.pages} keys ${String(s.keys).padStart(5)} matches since ${s.matches_since ?? 0}${s.error ? `  ERROR ${s.error}` : ''}`)
  for (const m of out.matches) console.log(`  ${m.ok ? 'ok  ' : 'BAD '} ${m.slug}/${m.id} stats=${m.has_stats} incidents=${m.has_incidents} momentum_points=${m.stats_momentum_points} momentum.json=${m.momentum_json_present} newest=${m.newest_upload}`)
  process.exit(out.verdict === 'PASS' || out.verdict === 'NOT-MEASURED' ? 0 : 1)
}

const selfTest = () => {
  const bad = []
  const eq = (label, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${label}\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`) }
  const T0 = Date.parse('2026-12-12T01:40:37Z')
  const key = (k, up, size = 100) => ({ key: k, size, uploaded: up })
  const NEW = '2026-12-12T15:55:00.000Z', OLD = '2026-12-09T15:55:00.000Z'

  eq('a 200 page', parseListPage(200, JSON.stringify({ keys: [1], truncated: false, cursor: null })), { keys: [1], cursor: null })
  eq('a truncated page hands on its cursor', parseListPage(200, JSON.stringify({ keys: [1], truncated: true, cursor: 'c1' })), { keys: [1], cursor: 'c1' })
  eq('a truncated page with no cursor cannot continue', parseListPage(200, JSON.stringify({ keys: [1], truncated: true, cursor: null })), { error: 'list is truncated and gives no cursor' })
  eq('a 503 is an error', parseListPage(503, '{}'), { error: 'list answered 503' })
  eq('non-JSON is an error', parseListPage(200, '<html>'), { error: 'list is not JSON' })
  eq('no keys array is an error', parseListPage(200, '{"keys":"x"}'), { error: 'list has no keys array' })

  const keys = [
    key('bsd/epl/1/stats.json', OLD), key('bsd/epl/1/incidents.json', OLD),
    key('bsd/epl/2/stats.json', NEW), key('bsd/epl/2/incidents.json', NEW),
    key('bsd/epl/3/stats.json', NEW),                      // a match with stats and no incidents
    key('bsd/epl/4/incidents.json', OLD), key('bsd/epl/4/stats.json', NEW),   // one key old, one new: counts, newest wins
    key('bsd/laliga/9/stats.json', NEW),                   // another slug: not this one's
    key('bsd/epl/5', NEW), key('bsd/epl/6/stats.json', 'not a time'),         // unreadable shapes
  ]
  const r = matchesSince('epl', keys, T0)
  eq('only matches with a key at or after since, in this slug', r.matches.map(m => m.id), ['2', '3', '4'])
  eq('keys that cannot be read are counted, not dropped silently (laliga, the short key, the bad time)', r.unreadable, 3)
  eq('a key exactly at since counts', matchesSince('epl', [key('bsd/epl/7/stats.json', '2026-12-12T01:40:37.000Z')], T0).matches.map(m => m.id), ['7'])
  eq('a lineups.json uploaded since does not make an old match a capture since', matchesSince('epl', [key('bsd/epl/8/stats.json', OLD), key('bsd/epl/8/incidents.json', OLD), key('bsd/epl/8/lineups.json', NEW)], T0).matches.length, 0)
  eq('a lineups.json beside a match that WAS captured since does not hide it', matchesSince('epl', [key('bsd/epl/8/stats.json', NEW), key('bsd/epl/8/lineups.json', OLD)], T0).matches.map(m => m.id), ['8'])
  eq('a key one millisecond before since does not', matchesSince('epl', [key('bsd/epl/7/stats.json', '2026-12-12T01:40:36.999Z')], T0).matches.length, 0)

  const m2 = r.matches.find(m => m.id === '2'), m3 = r.matches.find(m => m.id === '3')
  eq('OK: stats, incidents and 92 points', judgeMatch(m2, { momentum: new Array(92).fill({ m: 1, v: 1 }) }).ok, true)
  eq('MUST FAIL: no momentum field', judgeMatch(m2, { shotmap: [] }).ok, false)
  eq('MUST FAIL: momentum is an empty series', judgeMatch(m2, { momentum: [] }).ok, false)
  eq('MUST FAIL: momentum is not a list', judgeMatch(m2, { momentum: 5 }).ok, false)
  eq('MUST FAIL: stats.json could not be read', judgeMatch(m2, null).ok, false)
  eq('MUST FAIL: incidents.json is missing', judgeMatch(m3, { momentum: [{ m: 1, v: 1 }] }).ok, false)
  eq('one point is enough', judgeMatch(m2, { momentum: [{ m: 1, v: 1 }] }).ok, true)
  eq('a momentum.json that appears is reported, not required', judgeMatch({ ...m2, files: { ...m2.files, 'momentum.json': {} } }, { momentum: [{ m: 1, v: 1 }] }).momentum_json_present, true)

  const ok = { ok: true }, no = { ok: false }
  eq('no matches is NOT-MEASURED, never PASS', overall([], false), 'NOT-MEASURED')
  eq('every match OK is PASS', overall([ok, ok], false), 'PASS')
  eq('one bad match is FAIL', overall([ok, no], false), 'FAIL')
  eq('an unknown denominator is INCOMPLETE even with no matches', overall([], true), 'INCOMPLETE')
  eq('an unknown denominator is INCOMPLETE even when every match read is OK', overall([ok], true), 'INCOMPLETE')

  if (bad.length) { console.error(`bsd-club-capture-read self-test: ${bad.length} failure(s)\n${bad.join('\n')}`); process.exit(1) }
  console.log('bsd-club-capture-read self-test: ok')
}

// Rule 90: each mutant is a broken copy of this file, and the copy's own --self-test must go red. An anchor that does not
// occur exactly once, or a mutant equal to the source, is a harness error, never a pass.
const mutate = () => {
  const here = fileURLToPath(import.meta.url)
  const whole = readFileSync(here, 'utf8')
  // The mutants' own strings contain their anchors, so anchors are counted and applied only in the code ABOVE this harness.
  const cut = whole.indexOf('// Rule 90: each mutant')
  const src = whole.slice(0, cut), tail = whole.slice(cut)
  const M = (name, anchor, replacement) => ({ name, anchor, replacement })
  const MUTANTS = [
    M('a match uploaded before since is counted', 'm.newest >= sinceMs', 'm.newest >= 0'),
    M('a lineups.json upload counts as a capture', "p[3] !== 'lineups.json' && ", ''),
    M('a match exactly at since is dropped', 'm.newest >= sinceMs', 'm.newest > sinceMs'),
    M('another slug is read as this one', "p[1] !== slug ||", ''),
    M('an unreadable key is not counted', '{ unreadable++; continue }', '{ continue }'),
    M('no matches reads as PASS', "judged.length === 0) return 'NOT-MEASURED'", "judged.length === 0) return 'PASS'"),
    M('an unknown denominator is passed', "if (incomplete) return 'INCOMPLETE'", ''),
    M('one bad match does not fail the run', 'judged.every(j => j.ok)', 'judged.some(j => j.ok)'),
    M('an empty series is accepted', 'points !== null && points >= 1', 'points !== null'),
    M('a missing series is accepted', 'points !== null && points >= 1', 'true'),
    M('missing incidents are accepted', 'hasStats && hasIncidents &&', 'hasStats &&'),
    M('a truncated page with no cursor is accepted', "if (j.truncated === true && !j.cursor) return { error: 'list is truncated and gives no cursor' }", ''),
    M('a failed listing is read as an empty one', "if (status !== 200) return { error: `list answered ${status}` }", ''),
  ]
  const dir = mkdtempSync(path.join(tmpdir(), 'mutate-club-read-'))
  const copy = path.join(dir, 'bsd-club-capture-read.mjs')
  let caught = 0
  const missed = []
  for (const mu of MUTANTS) {
    const count = src.split(mu.anchor).length - 1
    if (count !== 1) { console.error(`HARNESS ERROR: anchor for "${mu.name}" occurs ${count} times, not 1`); process.exit(2) }
    const mutated = src.replace(mu.anchor, () => mu.replacement)
    if (mutated === src) { console.error(`HARNESS ERROR: mutant "${mu.name}" did not change the text`); process.exit(2) }
    writeFileSync(copy, mutated + tail)
    const r = spawnSync(process.execPath, [copy, '--self-test'], { encoding: 'utf8', timeout: 60000 })
    if (r.status !== 0 && r.status !== null) { caught++; console.log(`CAUGHT      ${mu.name}   <- ${String(r.stderr).split('\n')[1] || '(no label)'}`) } else { missed.push(mu.name); console.log(`NOT CAUGHT  ${mu.name}`) }
  }
  const clean = spawnSync(process.execPath, [here, '--self-test'], { encoding: 'utf8', timeout: 60000 })
  console.log(`\n${caught} of ${MUTANTS.length} mutations caught; the unmodified file's self-test ${clean.status === 0 ? 'passes' : 'FAILS'}`)
  if (missed.length || clean.status !== 0) process.exit(1)
}

if (process.argv.includes('--self-test')) selfTest()
else if (process.argv.includes('--mutate')) mutate()
else main().catch(e => { console.error(String(e && e.stack || e)); process.exit(1) })
