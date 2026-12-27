// gio-r2-prefix-by-label-probe-2026-12-27.mjs: for each competition label the archive stores in regular_season_games.sport, which R2 prefix
// (bsd/<prefix>/<bsd_event_id>/incidents.json) holds that label's matches, read from the deployed relay's bucket listing (GET /bsd/r2/list).
//
//   node outbox/gio-r2-prefix-by-label-probe-2026-12-27.mjs
//
// COVERAGE (Rule 91): 14 labels x the 6 newest finalized matches each with a bsd_event_id = 84 matches, ids read from D1 on 2026-12-27. The archive holds
// ~1,900 soccer rows with a BSD id; the other ~1,800 are not looked at.
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const labels = {
  'Bundesliga': '213792,213785,213790,213787,213788,213786', 'EFL Championship': '214239,214246,214238,214240,214241,214242', 'EFL Cup': '649768,649360,649359,649358,604441,604454',
  'EPL': '209696,209702,209695,209698,209699,209701', 'La Liga': '215680,215687,215681,215682,215685,215683', 'Ligue 1': '210557,210562,210559,210560,210554,210561',
  'MLS': '657222,656668,656671,656560,656635,656636', 'Serie A': '210210,210215,210216,210212,210209,210214', 'UEFA Champions League': '601082,601164,601043,601066,601134,601118',
  'UEFA Champions League Qualifying': '587709,587706,587710,587705,587707,587708', 'UEFA Europa Conference League': '601318,601324,601328,601361,601415,601334',
  'UEFA Europa Conference League Qualifying': '587904,587886,587894,587900,587891,587899', 'UEFA Europa League': '601284,601216,601183,601229,601235,601275',
  'UEFA Europa League Qualifying': '587853,587852,587854,587857,587856,587855',
}
const prefixes = ['epl', 'laliga', 'bundesliga', 'seriea', 'ligue1', 'mls', 'ucl', 'europa', 'eflchamp', 'wc26', 'conference', 'eflcup', 'uclqual', 'europaqual', 'conferencequal']
const have = {}
for (const p of prefixes) {
  let cursor = null, ids = new Set()
  do {
    const r = await fetch(`${R}/bsd/r2/list?prefix=bsd/${p}/&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); const d = await r.json()
    for (const o of d.keys || []) if (o.key.endsWith('/incidents.json')) ids.add(o.key.split('/')[2])
    cursor = d.truncated ? d.cursor : null
  } while (cursor)
  have[p] = ids
}
console.log(`checked ${Object.keys(labels).length} labels x 6 matches = ${Object.keys(labels).length * 6} matches against ${prefixes.length} prefixes (${Object.values(have).reduce((a, s) => a + s.size, 0)} incidents.json objects listed)`)
let ok = true
for (const [label, csv] of Object.entries(labels)) {
  const out = {}; let none = 0
  for (const id of csv.split(',')) { const hit = prefixes.filter((p) => have[p].has(id)); if (!hit.length) none++; else { const k = hit.join('+'); out[k] = (out[k] || 0) + 1 } }
  console.log(label.padEnd(42), JSON.stringify(out), `| in no prefix: ${none} of 6`)
}
