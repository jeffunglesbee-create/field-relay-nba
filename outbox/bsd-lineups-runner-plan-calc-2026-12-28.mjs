// bsd-lineups-runner-plan-calc-2026-12-28.mjs: the numbers behind "runner first, hourly finalize cron as the ongoing lane" for lineups.json.
//
//   node outbox/bsd-lineups-runner-plan-calc-2026-12-28.mjs
//
// Owner, 2026-12-28: "Ideally, the runner first and the hourly finalize cron as an ongoing item. Calculate that before building."
// docs/CC-CMD-2026-12-27-bsd-lineups-capture.md holds the design; this prints what it costs, from reads taken the moment it runs.
//
// MEASURED here, through the deployed relay (read only; BSD is asked N_LAT times, nothing is written):
//   1. the backlog: every key under bsd/ in R2 (GET /bsd/r2/list, every page), per prefix: incidents.json, lineups.json, everything else;
//   2. the arrival rate: finalized archive rows with a BSD id, per UTC day, 14 labels, last 14 whole days (GET /archive/sport/<label>);
//   3. the call latency: N_LAT timed GET /bsd/events/<id>/lineups, spaced SPACING_MS, ids spread over the prefixes;
//   4. whether BSD still serves the World Cup sheets (prefix wc26; the retention probe covered the 14 archive labels, not this prefix).
// MODELLED, and labelled so: runner time (latency x calls), daily BSD share, cron drain time. Constants below are named, not buried.
// NOT MEASURABLE from here, said in the output: the relay's total BSD calls a day (BSD sends no rate-limit header, outbox/bsd-request-budget-latest.json),
// the runner's own latency to BSD, the R2 REST PUT latency.
//
// COVERAGE (Rule 91): the listing is read to the last page; 14 archive labels; N_LAT latency calls; WC_SAMPLE wc26 sheets. Nothing else is asked.
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const N_LAT = 12, SPACING_MS = 150, WC_SAMPLE = 3
const DOC_DAILY = 7500                 // BSD free tier, documented (pricing page, 2026-10-29; "100 req/day" also appears there unattributed)
const DAY_CAP = 900                    // runner calls per UTC day: 12% of DOC_DAILY. An owner-adjustable parameter (--max-calls), not a measurement.
const POLL_CAP = 600                   // src/ambient-do.js BSD_POLL_DAILY_CAP, the owner's number
const FINALIZE_RUNS = 24, FINALIZE_PER_RUN = 10, FINALIZE_CALLS_PER_MATCH = 2   // src/bsd-finalize.js perRun, cron 30 * * * *, incidents + stats
const CRON_LINEUPS_PER_RUN = 10        // proposed cron lane, same as finalize perRun
const RUNNER_TIMEOUT_MIN = 60          // workflow timeout proposed
const LABELS = ['EPL', 'MLS', 'Bundesliga', 'La Liga', 'Serie A', 'Ligue 1', 'EFL Championship', 'EFL Cup', 'UEFA Champions League', 'UEFA Champions League Qualifying',
  'UEFA Europa League', 'UEFA Europa League Qualifying', 'UEFA Europa Conference League', 'UEFA Europa Conference League Qualifying']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN }
const pct = (a, b) => `${(100 * a / b).toFixed(1)}%`
const fails = []
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails.push(msg) }

// 1. the backlog
const keys = []; let cursor = null, pages = 0
do {
  const u = `${R}/bsd/r2/list?prefix=bsd/&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
  const d = await (await fetch(u)).json(); pages++
  keys.push(...d.keys); cursor = d.truncated ? d.cursor : null
} while (cursor)
const byPrefix = {}
for (const k of keys) {
  const [, prefix, id, ...rest] = k.key.split('/'); const f = rest.join('/')
  const p = (byPrefix[prefix] ||= { incidents: 0, lineups: 0, other: 0, ids: [] })
  if (f === 'incidents.json') { p.incidents++; p.ids.push(id) } else if (f === 'lineups.json') p.lineups++; else p.other++
}
const incidents = Object.values(byPrefix).reduce((n, p) => n + p.incidents, 0)
const lineups = Object.values(byPrefix).reduce((n, p) => n + p.lineups, 0)
const bytes = keys.reduce((n, k) => n + (k.size || 0), 0)
console.log(`\n1. BACKLOG  (${pages} list pages, last page truncated=false; ${keys.length} keys, ${(bytes / 1048576).toFixed(1)} MB held under bsd/ today)`)
for (const [p, v] of Object.entries(byPrefix).sort((a, b) => b[1].incidents - a[1].incidents)) console.log(`   ${p.padEnd(12)} incidents.json ${String(v.incidents).padStart(4)}   lineups.json ${String(v.lineups).padStart(3)}   other ${String(v.other).padStart(4)}`)
const N = incidents - lineups
console.log(`   TOTAL        incidents.json ${incidents}   lineups.json ${lineups}   -> matches with no lineups.json: ${N}`)

// 2. arrivals
const perDay = {}
const today = new Date().toISOString().slice(0, 10)
for (const label of LABELS) {
  const r = await fetch(`${R}/archive/sport/${encodeURIComponent(label)}`); if (!r.ok) continue
  const games = (await r.json()).games
  for (const g of games) if (g.finalized_at && g.bsd_event_id) { const d = String(g.date).slice(0, 10); perDay[d] = perDay[d] === undefined ? 1 : perDay[d] + 1 }
}
const last14 = Array.from({ length: 14 }, (_, i) => new Date(Date.parse(today) - (i + 1) * 86400000).toISOString().slice(0, 10))
const counts = last14.map((d) => perDay[d] || 0)
const mx = Math.max(...counts), md = med(counts), mean = counts.reduce((a, b) => a + b, 0) / 14
console.log(`\n2. ARRIVALS  (finalized archive rows with a BSD id, ${LABELS.length} labels, the 14 whole UTC days before ${today})`)
console.log(`   per day: ${counts.join(' ')}   median ${md}, mean ${mean.toFixed(1)}, max ${mx}`)

// 3. latency, and 4. the wc26 sheets
const pick = []
const prefs = Object.entries(byPrefix).filter(([p, v]) => p !== 'wc26' && v.ids.length)
for (let i = 0; i < N_LAT; i++) { const [, v] = prefs[i % prefs.length]; pick.push(v.ids[Math.floor((i * 7) % v.ids.length)]) }
const lat = []; let latOk = 0
for (const id of pick) {
  const t0 = performance.now(); const r = await fetch(`${R}/bsd/events/${id}/lineups`); const b = await r.json().catch(() => null); lat.push(performance.now() - t0)
  if (r.status === 200 && b?.lineup_status === 'confirmed') latOk++
  await sleep(SPACING_MS)
}
const L = med(lat)
console.log(`\n3. LATENCY  (${N_LAT} timed GET /bsd/events/<id>/lineups through the relay, ${SPACING_MS} ms apart; ${latOk} of ${N_LAT} answered confirmed)`)
console.log(`   ms: ${lat.map((x) => Math.round(x)).join(' ')}   median ${Math.round(L)}, max ${Math.round(Math.max(...lat))}`)
const wc = byPrefix.wc26?.ids ?? []
console.log(`\n4. WORLD CUP  (prefix wc26 holds ${wc.length} matches; ${Math.min(WC_SAMPLE, wc.length)} asked: first, middle, last id in the listing)`)
let wcServed = 0, wcAsked = 0
for (const id of wc.length ? [wc[0], wc[Math.floor(wc.length / 2)], wc[wc.length - 1]].slice(0, WC_SAMPLE) : []) {
  const r = await fetch(`${R}/bsd/events/${id}/lineups`); const b = await r.json().catch(() => null); wcAsked++
  const starters = b?.lineups ? ['home', 'away'].reduce((n, s) => n + (b.lineups[s]?.players?.length ?? 0), 0) : 0
  const served = r.status === 200 && b?.lineup_status === 'confirmed' && starters === 22; if (served) wcServed++
  console.log(`   wc26/${id}: HTTP ${r.status} ${b?.lineup_status ?? '-'} starters ${starters} updated_at ${String(b?.updated_at ?? '-').slice(0, 10)}${served ? '' : '  <- NOT SERVED AS CONFIRMED WITH 22 STARTERS'}`)
  await sleep(SPACING_MS)
}

// 5. the model
console.log(`\n5. THE RUNNER  (modelled; the runner's own latency to BSD and its R2 PUT time are NOT measured here, the run prints them)`)
const per = (L + SPACING_MS) / 1000
console.log(`   calls: ${N} (one per match, no retries; the first 401/402/403/429 stops the run and a rerun takes up the set difference)`)
console.log(`   time per call = latency ${Math.round(L)} ms + spacing ${SPACING_MS} ms = ${(per * 1000).toFixed(0)} ms; plus one R2 PUT each (unmeasured)`)
for (const [name, mult] of [['as measured', 1], ['3x slower (stress)', 3]]) console.log(`   ${name.padEnd(20)} ${N} calls = ${(N * per * mult / 60).toFixed(1)} min before the PUTs; ${DAY_CAP}-call chunk = ${(DAY_CAP * per * mult / 60).toFixed(1)} min`)
console.log(`   chunks at ${DAY_CAP} a UTC day: ${Math.ceil(N / DAY_CAP)} runs (${Array.from({ length: Math.ceil(N / DAY_CAP) }, (_, i) => Math.min(DAY_CAP, N - i * DAY_CAP)).join(' + ')} = ${N})`)
console.log(`   BSD burst: one call every ${(per * 1000).toFixed(0)} ms is ${(1 / per).toFixed(1)} a second against the documented 10 a second per IP`)
const finalizeMax = FINALIZE_RUNS * FINALIZE_PER_RUN * FINALIZE_CALLS_PER_MATCH
const known = POLL_CAP + finalizeMax + DAY_CAP
console.log(`\n6. WHAT IS KNOWN OF THE DAY'S BSD USE: A FLOOR, NOT A SHARE  (7500 a day is one of three vendor statements, resets 00:00 UTC; BSD sends no rate-limit header, so what the relay spends today cannot be read)`)
console.log(`   capped consumers whose cap is in the code: ambient poll ${POLL_CAP} (BSD_POLL_DAILY_CAP) + finalize at most ${finalizeMax} (${FINALIZE_RUNS} runs x ${FINALIZE_PER_RUN} matches x ${FINALIZE_CALLS_PER_MATCH} calls)`)
console.log(`   runner chunk ${DAY_CAP} -> ${known} calls for those three, which is ${pct(known, DOC_DAILY)} of 7500 AS A FLOOR. What the day really holds is more, by an amount nothing here reads: handleV2Games makes an uncached BSD fetch per request, the ambient poll calls /v2/games every 15-60 s per sport, the endgame capture runs every 5 min, and others have no ceiling in the code. Whether cf.cacheTtl collapses the Worker's own calls is unverified. So no share of the day is claimed and none is asserted; the run's guard is its first 401, 402, 403 or 429.`)
console.log(`   the whole backlog in ONE day would be ${N} + ${POLL_CAP} + ${finalizeMax} = ${N + POLL_CAP + finalizeMax} = ${pct(N + POLL_CAP + finalizeMax, DOC_DAILY)} of 7500 as a floor, which is why the run is chunked`)
console.log(`\n7. THE HOURLY FINALIZE CRON AS THE ONGOING LANE`)
const cap = CRON_LINEUPS_PER_RUN * 24
console.log(`   arrivals: median ${md} a day, max ${mx}; lane capacity ${CRON_LINEUPS_PER_RUN} a run x 24 = ${cap} a day = ${(cap / Math.max(mx, 1)).toFixed(1)}x the busiest day of the last 14`)
console.log(`   extra BSD calls from the lane: at most ${cap} a day (${pct(cap, DOC_DAILY)}), in practice about ${md} (one per arrival)`)
console.log(`   if the runner never ran, the lane alone would drain ${N} in ${(N / (cap - mx)).toFixed(1)} days (capacity less the busiest day's arrivals)`)
console.log(`   a cron invocation makes at most ${FINALIZE_PER_RUN * FINALIZE_CALLS_PER_MATCH + CRON_LINEUPS_PER_RUN} BSD fetches and about ${Math.ceil(keys.length / 1000)} list pages + two R2 reads/writes a match; Workers Paid allows 10,000 subrequests an invocation (docs, 2026-02-11 changelog)`)
console.log(`\n8. R2  (Cloudflare docs, fetched 2026-12-28: free 1,000,000 Class A, 10,000,000 Class B, 10 GB-month; this account's usage was NOT read)`)
const newBytes = N * 5.8 * 1024
console.log(`   writes: ${N} PUT + ${pages} list pages = ${N + pages} Class A = ${pct(N + pages, 1e6)} of one month's free Class A; storage +${(newBytes / 1048576).toFixed(1)} MB on ${(bytes / 1048576).toFixed(1)} MB held (${pct(newBytes, 10 * 1073741824)} of the free 10 GB)`)

console.log('')
ok(lineups === 0 || lineups < incidents, `the backlog is a set difference and not already drained (lineups.json ${lineups} of incidents.json ${incidents})`)
ok(latOk === N_LAT, `every timed call answered confirmed (${latOk} of ${N_LAT})`)
ok(wcAsked > 0 && wcServed === wcAsked, `every wc26 sheet asked is still served as confirmed with 22 starters (${wcServed} of ${wcAsked})`)
ok(1 / per < 10, `the call rate is under the per-IP ceiling (${(1 / per).toFixed(1)} a second < 10)`)
ok(DAY_CAP * per * 3 / 60 < RUNNER_TIMEOUT_MIN * 0.5, `a ${DAY_CAP}-call chunk at 3x the measured latency (${(DAY_CAP * per * 3 / 60).toFixed(1)} min) uses under half of a ${RUNNER_TIMEOUT_MIN}-minute timeout`)
ok(cap >= 4 * mx, `the cron lane's capacity (${cap} a day) is at least 4x the busiest day's arrivals (${mx})`)
console.log(`\nCOVERAGE: ${pages} list pages (every key under bsd/), ${LABELS.length} archive labels, ${N_LAT} latency calls, ${wcAsked} wc26 sheets. NOT measured: the relay's total daily BSD calls, the runner's latency to BSD, R2 PUT time, this account's R2 usage.`)
console.log(`RESULT: ${fails.length ? 'FAIL (' + fails.length + ')' : 'PASS'}`)
process.exit(fails.length ? 1 : 0)
