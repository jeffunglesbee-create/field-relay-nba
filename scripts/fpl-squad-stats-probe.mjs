#!/usr/bin/env node
/**
 * Pre-build probe, Rules 68, 72, 73, 91. The Cross-Sport Stats & Dossier Plan (field-tonight, 2026-12-03) lists, for EPL, "Squad xG, Squad Goals, Top Threat (xGI), Top Creator (xA) (FPL)",
 * "In-form player (FPL)" and "Injury/Suspension availability (FPL)" as wired. field-tonight's pushed main has no FPL decoder (probed 2026-12-03: no Fpl.fs), and the only dated statement
 * about the feed is a comment in its Forecast.fs, probed 2026-10-03: "/fpl/bootstrap-static: 20 teams; its own table is ZEROED". That is two months old (Rule 73: re-verify at 14 days).
 * So this reads the DEPLOYED relay's GET /fpl/bootstrap-static and answers, from the payload and by name:
 *
 *   1. does the relay serve it (status, bytes, cache headers)?
 *   2. which of the plan's fields exist on `elements`, in how many of them, and how many carry a finite non-zero value? (union over EVERY element, never element[0])
 *   3. is "squad xG" derivable: summing expected_goals per `team` id, how many of the 20 clubs get a positive total?
 *   4. who is the top threat (max expected_goal_involvements) and top creator (max expected_assists) per club, and is the maximum unique?
 *   5. availability: the `status` values present, how many players carry `news`, how many a chance_of_playing_next_round.
 *   6. freshness: which gameweek is current / next, how many are finished, the newest deadline.
 *   7. the club list (id, name, short_name), so the join to ESPN's table abbreviations can be judged against field-tonight's own captures.
 *
 * Read-only: ONE GET through the relay, which caches this path (Rule 78: no quota, no key). The relay passes FPL's body through; every number here is computed by this probe, not served by the relay.
 *
 *   node scripts/fpl-squad-stats-probe.mjs              self-test, then the live read, writes outbox/fpl-squad-stats-probe-<stamp>.json
 *   node scripts/fpl-squad-stats-probe.mjs --self-test  the analysis on built worlds, each deliberate breakage reported by name
 */
import { writeFileSync, mkdirSync } from 'node:fs'

export const PLAN_FIELDS = ['expected_goals', 'expected_assists', 'expected_goal_involvements', 'form', 'status', 'news', 'chance_of_playing_next_round', 'minutes', 'web_name', 'team']
export const TEAMS = 20

const num = (x) => (x === null || x === undefined || x === '' ? NaN : Number(x))
const fin = (x) => Number.isFinite(num(x))

/** Pure: the facts in a /bootstrap-static body. Throws nothing; absent things are counted as absent. */
export function analyze(b) {
  const teams = Array.isArray(b?.teams) ? b.teams : []
  const els = Array.isArray(b?.elements) ? b.elements : []
  const events = Array.isArray(b?.events) ? b.events : []

  const union = new Set(); for (const e of els) for (const k of Object.keys(e || {})) union.add(k)
  const fields = {}
  for (const f of PLAN_FIELDS) {
    let present = 0, finite = 0, nonzero = 0
    for (const e of els) { if (e && f in e) { present++; if (fin(e[f])) { finite++; if (num(e[f]) !== 0) nonzero++ } } }
    fields[f] = { present, finite, nonzero }
  }

  const byTeam = new Map(teams.map((t) => [t.id, { id: t.id, name: t.name, short_name: t.short_name, played: t.played, points: t.points, xg: 0, xgPlayers: 0, threat: null, creator: null, threatTies: 0, creatorTies: 0 }]))
  for (const e of els) {
    const t = byTeam.get(e?.team); if (!t) continue
    if (fin(e.expected_goals)) { t.xg += num(e.expected_goals); t.xgPlayers++ }
    const gi = num(e.expected_goal_involvements), a = num(e.expected_assists)
    if (Number.isFinite(gi)) { if (!t.threat || gi > t.threat.value) { t.threat = { name: e.web_name, value: gi }; t.threatTies = 0 } else if (gi === t.threat.value) t.threatTies++ }
    if (Number.isFinite(a)) { if (!t.creator || a > t.creator.value) { t.creator = { name: e.web_name, value: a }; t.creatorTies = 0 } else if (a === t.creator.value) t.creatorTies++ }
  }
  const clubs = [...byTeam.values()]
  const xgs = clubs.map((c) => c.xg)

  const statusCounts = {}; let withNews = 0, withChance = 0
  for (const e of els) { const s = e?.status === undefined ? '(absent)' : String(e.status); statusCounts[s] = (statusCounts[s] || 0) + 1; if (typeof e?.news === 'string' && e.news.trim() !== '') withNews++; if (e && e.chance_of_playing_next_round !== null && e.chance_of_playing_next_round !== undefined) withChance++ }

  const current = events.filter((e) => e.is_current), next = events.filter((e) => e.is_next)
  const deadlines = events.map((e) => e.deadline_time).filter((d) => typeof d === 'string').sort()
  return {
    teams: { count: teams.length, played_positive: teams.filter((t) => Number(t.played) > 0).length, points_positive: teams.filter((t) => Number(t.points) > 0).length },
    elements: { count: els.length, key_union_size: union.size },
    fields,
    squadXg: { clubs_with_positive_total: clubs.filter((c) => c.xg > 0).length, min: xgs.length ? Math.min(...xgs) : null, max: xgs.length ? Math.max(...xgs) : null },
    topThreat: { clubs_with_a_leader: clubs.filter((c) => c.threat && c.threat.value > 0).length, clubs_with_a_tie_at_the_top: clubs.filter((c) => c.threatTies > 0).length },
    topCreator: { clubs_with_a_leader: clubs.filter((c) => c.creator && c.creator.value > 0).length, clubs_with_a_tie_at_the_top: clubs.filter((c) => c.creatorTies > 0).length },
    availability: { status_counts: statusCounts, players_with_news: withNews, players_with_chance_of_playing_next_round: withChance },
    events: { count: events.length, current: current.map((e) => e.id), next: next.map((e) => e.id), finished: events.filter((e) => e.finished).length, newest_deadline: deadlines.length ? deadlines[deadlines.length - 1] : null },
    clubs: clubs.map((c) => ({ id: c.id, name: c.name, short_name: c.short_name, squad_xg: Math.round(c.xg * 100) / 100, players_with_xg: c.xgPlayers, top_threat: c.threat, top_creator: c.creator })),
  }
}

/** Pure: the premises, each a boolean with the number it rests on. */
export function verdicts(a, http) {
  const v = []
  const add = (id, ok, detail) => v.push({ id, ok: !!ok, detail })
  add('served-200-json', http.status === 200 && a.elements.count > 0, `status ${http.status}, ${http.bytes} bytes, ${a.elements.count} elements`)
  add('twenty-clubs', a.teams.count === TEAMS, `${a.teams.count} teams`)
  const xgFields = ['expected_goals', 'expected_assists', 'expected_goal_involvements']
  add('xg-fields-on-every-element', a.elements.count > 0 && xgFields.every((f) => a.fields[f].present === a.elements.count && a.fields[f].finite === a.elements.count),
    xgFields.map((f) => `${f} present ${a.fields[f].present}, finite ${a.fields[f].finite}, non-zero ${a.fields[f].nonzero}`).join('; '))
  add('squad-xg-derivable-for-every-club', a.squadXg.clubs_with_positive_total === TEAMS, `${a.squadXg.clubs_with_positive_total} of ${TEAMS} clubs sum to above 0 (min ${a.squadXg.min}, max ${a.squadXg.max})`)
  add('top-threat-and-creator-for-every-club', a.topThreat.clubs_with_a_leader === TEAMS && a.topCreator.clubs_with_a_leader === TEAMS,
    `threat leaders ${a.topThreat.clubs_with_a_leader}, creator leaders ${a.topCreator.clubs_with_a_leader}; ties at the top: threat ${a.topThreat.clubs_with_a_tie_at_the_top}, creator ${a.topCreator.clubs_with_a_tie_at_the_top}`)
  add('form-on-every-element', a.fields.form.finite === a.elements.count && a.elements.count > 0, `form finite ${a.fields.form.finite}, non-zero ${a.fields.form.nonzero}, of ${a.elements.count}`)
  add('availability-fields', a.fields.status.present === a.elements.count && a.fields.news.present === a.elements.count && a.elements.count > 0,
    `status present ${a.fields.status.present}, news present ${a.fields.news.present}; statuses ${JSON.stringify(a.availability.status_counts)}; with news ${a.availability.players_with_news}; with a chance_of_playing_next_round ${a.availability.players_with_chance_of_playing_next_round}`)
  add('a-gameweek-is-current-or-next', a.events.current.length + a.events.next.length > 0, `current ${JSON.stringify(a.events.current)}, next ${JSON.stringify(a.events.next)}, finished ${a.events.finished} of ${a.events.count}`)
  // The 2026-10-03 comment in field-tonight's Forecast.fs, recorded as a measurement and not as a verdict on the feed.
  add('teams-table-is-zeroed-as-field-tonight-recorded', a.teams.played_positive === 0 && a.teams.points_positive === 0, `teams with played > 0: ${a.teams.played_positive}, with points > 0: ${a.teams.points_positive} (true here means the 2026-10-03 note still holds)`)
  return v
}

// ---- self-test: a built world that must pass, then breakages that must each change the named verdict ----
function world() {
  const teams = Array.from({ length: TEAMS }, (_, i) => ({ id: i + 1, name: `Club ${i + 1}`, short_name: `C${String(i + 1).padStart(2, '0')}`, played: 0, points: 0 }))
  const elements = []
  teams.forEach((t) => { for (let k = 0; k < 3; k++) elements.push({ id: t.id * 10 + k, team: t.id, web_name: `P${t.id}-${k}`, expected_goals: String(1 + k), expected_assists: String(0.5 + k / 10), expected_goal_involvements: String(2 + k), form: '3.0', status: k === 2 ? 'd' : 'a', news: k === 2 ? 'Knock' : '', chance_of_playing_next_round: k === 2 ? 50 : null, minutes: 900, goals_scored: 1 }) })
  const events = [{ id: 1, finished: true, is_current: false, is_next: false, deadline_time: '2026-08-15T10:00:00Z' }, { id: 2, finished: false, is_current: true, is_next: false, deadline_time: '2026-08-22T10:00:00Z' }]
  return { teams, elements, events }
}
const clone = (x) => JSON.parse(JSON.stringify(x))
const HTTP = { status: 200, bytes: 123 }

export function selfTest() {
  const fails = []
  const want = (c, m) => { if (!c) fails.push(m) }
  const base = verdicts(analyze(world()), HTTP)
  const get = (vs, id) => vs.find((x) => x.id === id)
  want(base.length === 9, `the verdict list has ${base.length} entries, not 9`)
  want(base.filter((x) => x.id !== 'teams-table-is-zeroed-as-field-tonight-recorded').every((x) => x.ok), `the good world does not pass: ${JSON.stringify(base.filter((x) => !x.ok))}`)
  want(get(base, 'teams-table-is-zeroed-as-field-tonight-recorded').ok, 'the good world has zeroed teams and the zeroed verdict is false')

  const cases = [
    ['served-200-json', 'status 503', (w) => w, { status: 503, bytes: 0 }],
    ['served-200-json', 'no elements', (w) => { w.elements = []; return w }],
    ['twenty-clubs', 'a club missing', (w) => { w.teams.pop(); return w }],
    ['xg-fields-on-every-element', 'expected_goals absent on one element', (w) => { delete w.elements[7].expected_goals; return w }],
    ['xg-fields-on-every-element', 'expected_assists is not a number on one element', (w) => { w.elements[3].expected_assists = 'n/a'; return w }],
    ['xg-fields-on-every-element', 'expected_goal_involvements absent on every element', (w) => { for (const e of w.elements) delete e.expected_goal_involvements; return w }],
    ['squad-xg-derivable-for-every-club', 'one club has no xG at all', (w) => { for (const e of w.elements) if (e.team === 4) e.expected_goals = '0'; return w }],
    ['squad-xg-derivable-for-every-club', 'one club has no players', (w) => { w.elements = w.elements.filter((e) => e.team !== 9); return w }],
    ['top-threat-and-creator-for-every-club', 'one club has no involvement value above 0', (w) => { for (const e of w.elements) if (e.team === 5) e.expected_goal_involvements = '0'; return w }],
    ['top-threat-and-creator-for-every-club', 'one club has no assist value above 0', (w) => { for (const e of w.elements) if (e.team === 6) e.expected_assists = '0.00'; return w }],
    ['form-on-every-element', 'form missing on one element', (w) => { delete w.elements[2].form; return w }],
    ['form-on-every-element', 'form is not a number on one element', (w) => { w.elements[4].form = 'n/a'; return w }],
    ['a-gameweek-is-current-or-next', 'only a next gameweek is flagged (the season start): still true', (w) => { for (const e of w.events) e.is_current = false; w.events[1].is_next = true; return w }, HTTP, true],
    ['availability-fields', 'status missing on one element', (w) => { delete w.elements[2].status; return w }],
    ['availability-fields', 'news missing on one element', (w) => { delete w.elements[2].news; return w }],
    ['a-gameweek-is-current-or-next', 'no gameweek flagged', (w) => { for (const e of w.events) { e.is_current = false; e.is_next = false } return w }],
    ['teams-table-is-zeroed-as-field-tonight-recorded', 'a club has played games', (w) => { w.teams[0].played = 13; return w }, HTTP, false],
  ]
  for (const [id, what, mut, http, expectOk] of cases) {
    const w = mut(clone(world()))
    const vs = verdicts(analyze(w), http || HTTP)
    const got = get(vs, id).ok
    want(got === (expectOk === undefined ? false : expectOk), `breakage "${what}": ${id} reads ${got}`)
  }
  // the element[0] trap: a field present only on later elements is still counted
  const w2 = clone(world()); for (const e of w2.elements) delete e.form; w2.elements[10].form = '2.0'
  want(analyze(w2).fields.form.present === 1, 'the field union does not look past element[0]')
  // a tie at the top is reported, not hidden
  const w3 = clone(world()); w3.elements.filter((e) => e.team === 1).forEach((e) => { e.expected_goal_involvements = '5' })
  want(analyze(w3).topThreat.clubs_with_a_tie_at_the_top === 1, 'a tie for top threat is not reported')
  return { assertions: 3 + cases.length + 2, fails }
}

// ---- main ----
if (process.argv[2] === '--self-test') {
  const { assertions, fails } = selfTest()
  for (const f of fails) console.error(`FAIL ${f}`)
  console.log(`${assertions - fails.length} of ${assertions} passed.`)
  process.exit(fails.length ? 1 : 0)
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const st = selfTest()
  if (st.fails.length) { for (const f of st.fails) console.error(`FAIL ${f}`); console.error('the analysis is not trustworthy; no live read made'); process.exit(1) }
  console.log(`self-test: ${st.assertions} of ${st.assertions} passed`)
  const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev'
  const at = new Date().toISOString()
  const r = await fetch(`${RELAY}/fpl/bootstrap-static`, { signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36' } })
  const text = await r.text()
  let body = null; try { body = JSON.parse(text) } catch { /* judged as no elements */ }
  const http = { status: r.status, bytes: text.length }
  const hdr = Object.fromEntries([...r.headers].filter(([k]) => /^(x-source|x-relay-error|x-field-source|x-field-kind|content-type|cf-cache-status|age|cache-control)$/i.test(k)))
  const a = analyze(body)
  const v = verdicts(a, http)
  for (const x of v) console.log(`${x.ok ? 'TRUE ' : 'FALSE'}  ${x.id.padEnd(48)} ${x.detail}`)
  const coverage = `1 relay read (${http.bytes} bytes) of /fpl/bootstrap-static at ${at}; ${a.elements.count} elements and ${a.teams.count} clubs analysed in full (no sampling). NOT covered: /fpl/fixtures, /fpl/event/*/live, /fpl/element-summary, any other gameweek, the join of FPL clubs to ESPN table abbreviations (the club list is recorded so it can be judged against field-tonight's captures), and whether a value is right (the probe checks presence and arithmetic, not FPL's accuracy).`
  console.log(`COVERAGE: ${coverage}`)
  const stamp = at.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  mkdirSync('outbox', { recursive: true })
  const out = `outbox/fpl-squad-stats-probe-${stamp}.json`
  writeFileSync(out, JSON.stringify({ at, relay: RELAY, http, headers: hdr, verdicts: v, coverage, analysis: a }, null, 2) + '\n')
  console.log(`wrote ${out}`)
  process.exit(http.status === 200 ? 0 : 1)
}
