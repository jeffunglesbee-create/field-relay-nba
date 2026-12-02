// The pure comparison of what the archive holds for a competition on a day against what ESPN played, shared by the gate's live half (scripts/check-seed-coverage.mjs) and the deployed-relay verifier
// (scripts/cbb-live-verify.mjs), so the two can never disagree about what a gap is. Its self-test is the gate's own (--self-test); its mutants are in scripts/mutate-seed-coverage.mjs.

// What the archive holds for a seeded-elsewhere competition on a day, against what ESPN played, BY EVENT ID (a count cannot see a canceled game's leftover row offsetting a missing one: found by the
// 2026-12-02 review of the first seeder). Pure. `events` is ESPN's board for the day (raw); `held` the archive's rows for the label ({ espn_event_id, home_score }). A game that was not played
// (STATUS_CANCELED, STATUS_POSTPONED) is not expected, and a row held for one is a stray, as is a row for an event ESPN does not list that day; a game ESPN says is over must have a scored row.
export function elsewhereCoverage (events, held) {
  const NOT_PLAYED = new Set(['STATUS_CANCELED', 'STATUS_POSTPONED'])
  const played = new Map()
  for (const ev of Array.isArray(events) ? events : []) {
    const id = String(ev?.id ?? '')
    const st = ev?.competitions?.[0]?.status?.type
    if (/^\d+$/.test(id) && !NOT_PLAYED.has(st?.name)) played.set(id, st?.completed === true)
  }
  const rows = new Map()
  for (const r of Array.isArray(held) ? held : []) {
    const id = String(r?.espn_event_id ?? '')
    const cur = rows.get(id) ?? { n: 0, scored: false }
    rows.set(id, { n: cur.n + 1, scored: cur.scored || (r?.home_score !== null && r?.home_score !== undefined) })
  }
  return {
    expected: played.size, held: rows.size,
    missing: [...played.keys()].filter(id => !rows.has(id)),
    strays: [...rows.keys()].filter(id => !played.has(id)),
    duplicates: [...rows.entries()].filter(([, v]) => v.n > 1).map(([id]) => id),
    unscored: [...played.entries()].filter(([id, over]) => over && rows.has(id) && !rows.get(id).scored).map(([id]) => id),
  }
}
// The named problems of a coverage, empty when the archive is exactly ESPN's played games with every finished one scored.
export function coverageProblems (cov) {
  const out = []
  if (cov.missing.length) out.push(`${cov.missing.length} played game(s) with no row: ${cov.missing.slice(0, 5).join(', ')}`)
  if (cov.strays.length) out.push(`${cov.strays.length} row(s) for a game ESPN does not list as played that day: ${cov.strays.slice(0, 5).join(', ')}`)
  if (cov.duplicates.length) out.push(`${cov.duplicates.length} event(s) held more than once: ${cov.duplicates.slice(0, 5).join(', ')}`)
  if (cov.unscored.length) out.push(`${cov.unscored.length} finished game(s) whose row has no score: ${cov.unscored.slice(0, 5).join(', ')}`)
  return out
}
