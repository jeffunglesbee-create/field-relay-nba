#!/usr/bin/env node
// Is the DEPLOYED college-basketball wiring what the commits say it is? Run on a runner (the sandbox reaches neither the relay's workers.dev host nor ESPN),
// after the deploy, as a dispatch of .github/workflows/cbb-live-verify.yml.
//
// WHY THIS EXISTS (Rule 87.3: a verification that has to happen after the deploy is a task in the session, not a carry-forward; Rule 89: a verification names
// the artifact that proves it). The ask's own checks (2026-12-02) were: /cbbd/teams (or /ratings/adjusted) answers 200 with X-FIELD-Source stamped, and /v2/games?sport=cbb
// returns normalized games with curatedRank and H1/H2 labels. The /cbbd route was DELETED on the owner's order (2026-12-12), so the first of those became its opposite and the cache, source
// and refusal checks that read it went with it. This reads the board, and the things the in-process check (scripts/check-cbbd-proxy.mjs) cannot:
//   - the ROUTE IS GONE (2026-12-12): /cbbd/conferences answers 403 path-not-whitelisted, in the catch-all's fixed line, to the admin bearer and to a caller with no bearer, and neither is given data
//   - the SLATE: the relay's cbb board for a day holds exactly the events of ESPN's own groups=50&limit=400 board read in the same run (the premise that the
//     default board is a featured subset, and that espnQuery fixes it, proven end to end, not only on a stub)
//   - the KEY: the real CBBD_API_KEY, which this run holds as a secret, appears in no response header or body
//   - the BOARD'S VALUES (2026-12-02): every side of the board carries ESPN's team id (the join key), and the envelope's `cbbd` says ok with the vendor's credit line and counts that match the sides, each side
//     being null (no vendor team) or exactly { conference, defensiveRating, netRank, netRating, offensiveRating } of the right kinds (the two ratings added 2026-12-03), with at least one side holding all five (a check that read nothing is not a pass)
//   - ALL FIELDS (2026-12-12, the owner's order "every field in /ratings/adjusted and the CFBD ratings files. we want it all."): every side that carries a vendor value also carries `adjusted`, the vendor's whole
//     /ratings/adjusted row for the team: EXACTLY the key paths a runner measured on the vendor's real file (scripts/ratings-fields-shape.mjs, pinned from outbox/ratings-fields-probe-20261212T201037Z.json), no
//     identity key left on it, and the flat numbers equal their twins inside it (netRating, netRank = rankings.net, offensiveRating, defensiveRating); it prints `checked N of M sides`, and at least one side holds a row
//   - the COLOURS (2026-12-07): every side's `color` and `alternateColor` is ESPN's own value lower-cased, or null where ESPN has none or a malformed one; at least one side carries both (a check that read nothing is not a pass); the share of ESPN's sides that carry both is REPORTED against the colours CC-CMD's 95% bar, not judged
//   - the ARCHIVE (2026-12-02, seedCbbArchive): the rows are in a table of their own and are served only on /context/date/<day>?include=cbb. That response holds the CBB rows of exactly the games ESPN's
//     full board lists as played, each once, every finished one scored (compared BY EVENT ID, the gate's own comparison: scripts/seeded-coverage.mjs), and the DEFAULT response holds none (the isolation
//     the table exists for: an adversarial review measured what cbb rows in regular_season_games did to every reader that takes a day's rows with no sport filter)
// Checks are pure over a map of responses (judge), so they are exercised without a network by --self-test, which also breaks each response on purpose.
//
//   node scripts/cbb-live-verify.mjs --self-test
//   CBBD_API_KEY=... [RELAY=https://...] [DATE=YYYY-MM-DD] node scripts/cbb-live-verify.mjs

import { writeFileSync } from 'node:fs'

// The line the vendor's Terms of Use ask to be shown with its data, as the relay sends it in the board's envelope. Pinned here, not read from the relay's source: this judges the DEPLOYED answer.
const CBBD_CREDIT = 'Data provided by CollegeBasketballData.com.'

import { elsewhereCoverage, coverageProblems } from './seeded-coverage.mjs'
import { rowVerdict, sampleRow, walk } from './ratings-fields-shape.mjs'

// Every spelling of the key that could appear in a response: as is, JSON-escaped, URL-encoded, and the first 12 characters of a long one (a truncated echo).
export const keyForms = (key) => {
  if (!key) return []
  const f = new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])
  if (key.length >= 16) f.add(key.slice(0, 12))
  return [...f].filter((x) => x.length > 0)
}
// A board whose join map was not in KV answers `cbbd.why: 'building'` ONCE (src/cbbd.js CBBD_BOARD_WAIT_MS: the board never waits on the vendor beyond a bound, the build goes on in the background, the next read finds the
// map). That is a state the board is allowed to be in, not a verdict about the values, so the measurement waits and asks again, once. Pure, so the self-test breaks it.
export const isBuilding = (resp) => !!resp && !!resp.body && !!resp.body.cbbd && resp.body.cbbd.ok === false && resp.body.cbbd.why === 'building'

// R: name -> { status, headers (lower-case names), text, body (parsed JSON or null) }
// ctx: { key, date: 'YYYY-MM-DD' the board was asked for, espnFull: number | null, espnBare: number | null, espnFullIds: ['espn:<id>', ...], espnFullEvents: ESPN's full board, the raw events }
// TEAM COLOURS (2026-12-07, field-tonight docs/CC-CMD-2026-12-02-cbb-team-colours.md Tasks 0 and 1; the relay forwards `color` and `alternateColor` per cbb side since 2303ed6).
// Over ESPN's own groups=50&limit=400 board and the relay's board for the same day: how many sides carry BOTH colours as six hex digits on ESPN's side (the CC-CMD's 95% bar: below it the
// recommendation "ESPN's own colours" needs another source), and for every side whether the relay's value is exactly ESPN's, lower-cased, or null where ESPN has none or a malformed one.
// Names are the only ESPN data kept, and only for sides without both (the CC-CMD says so). A side the relay does not carry at all counts as mismatched and off shape.
// `offShape` (a value that is not null or six lower-case hex digits, or a side missing) is a SUBSET of `mismatched`: ESPN's value goes through hexOf, which yields exactly null or six lower-case hex digits, so a relay value
// equal to it is on shape by construction. The check therefore needs only `mismatched`; offShape is kept to say WHY in the detail and the artifact (a shape fault, not a wrong value), and is tested on its own below.
// The CC-CMD's Task 0 bar: at least 95% of ESPN's sides carry both colours. It is a fact about ESPN's data, not about the relay, so it is REPORTED (the detail, the artifact) and not judged: the first run
// on a real day (2026-12-06, run 47727289634) read 70 of 82 sides, 85.4%, with the relay right about every one of them, and a verifier that went red for that would be red on every ordinary day.
export const COLOUR_BAR = 95
export const meetsBar = (cc) => cc.sides > 0 && cc.both * 100 >= COLOUR_BAR * cc.sides
export const hexOf = (v) => (typeof v === 'string' && /^[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : null)
export function colourCoverage(events, games) {
  const byId = new Map((Array.isArray(games) ? games : []).filter((g) => g && typeof g === 'object').map((g) => [g.id, g]))
  let sides = 0, both = 0, mismatched = 0, offShape = 0
  const lacking = []
  for (const ev of Array.isArray(events) ? events : []) {
    const g = byId.get(`espn:${ev && ev.id}`)
    const comps = ev && ev.competitions && ev.competitions[0] && ev.competitions[0].competitors
    for (const ha of ['home', 'away']) {
      const t = Array.isArray(comps) ? (comps.find((c) => c && c.homeAway === ha) || {}).team : undefined
      if (!t || typeof t !== 'object') continue
      sides++
      const c = hexOf(t.color), a = hexOf(t.alternateColor)
      if (c !== null && a !== null) both++; else lacking.push(String(t.displayName ?? t.shortDisplayName ?? t.id ?? '?').slice(0, 60))
      const s = g ? g[ha] : undefined
      const shaped = !!s && [s.color, s.alternateColor].every((x) => x === null || (typeof x === 'string' && /^[0-9a-f]{6}$/.test(x)))
      if (!shaped) offShape++
      if (!s || s.color !== c || s.alternateColor !== a) mismatched++
    }
  }
  return { sides, both, mismatched, offShape, lacking }
}

export function judge(R, ctx) {
  const checks = []
  const add = (id, ok, detail) => checks.push({ id, ok: !!ok, detail: String(detail) })
  const h = (r, k) => (r && r.headers ? r.headers[k] : undefined)
  // The /cbbd route is GONE (owner order, 2026-12-12; it was the admin bearer's route from 2026-12-02). A read of it is the catch-all's 403 in a fixed line, and carries no data, with the admin
  // bearer as without one: the bearer must not reopen it. Both reads are judged, because a route that is back for the bearer alone would pass the anonymous one.
  for (const [name, who] of [['cbbd-route-gone-admin', 'the admin bearer'], ['cbbd-route-gone-anonymous', 'no bearer']]) {
    const r = R[name]
    // The admin read proves the route stays gone for the bearer that used to open it. In a run that holds no bearer it carried none, so it proved nothing about that, and a check that did not run is a
    // failure, not a pass (as the leak check below).
    const ran = name !== 'cbbd-route-gone-admin' || (typeof ctx.admin === 'string' && ctx.admin.length >= 8)
    add(name, ran && r?.status === 403 && h(r, 'x-relay-error') === 'path-not-whitelisted' && r.text === 'Path not allowed',
        ran ? `${who}: status ${r?.status}, x-relay-error=${h(r, 'x-relay-error')}, body ${r && r.text === 'Path not allowed' ? 'is the catch-all line' : Array.isArray(r?.body) ? 'is DATA' : 'is something else'}`
            : 'NOT RUN: no admin bearer (FIELD_MCP_SECRET) in this run, so the read of the route carried none')
  }
  // The leak check needs the key. Without it the check did not run, and a check that did not run is a failure, not a pass.
  // Headers are searched as `name: value` lines, not as JSON: serializing a header value that holds the JSON-escaped key (or a piece with a quote or a backslash in it) escapes it a second
  // time, and no spelling would match it (found by scripts/check-cbb-sinks.mjs S13: two of the four spellings went undetected). The status is searched too: a rejected read's message is
  // `ERR <message>`, and the artifact prints it.
  const everything = Object.values(R).map((r) => Object.entries(r?.headers ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n') + '\n' + String(r?.status) + '\n' + (r?.text ?? '')).join('\n')
  // Two secrets are in this run's hands: the CBBD key (which the relay holds and must never echo) and the admin bearer (which this run sends and must never see come back, or print).
  const secrets = [ctx.key, ctx.admin].filter((x) => typeof x === 'string' && x.length >= 8)
  add('key-in-no-response', !!ctx.key && ctx.key.length >= 8 && secrets.every((x) => keyForms(x).every((f) => !everything.includes(f))), ctx.key ? `searched ${Object.keys(R).length} responses for ${secrets.reduce((n, x) => n + keyForms(x).length, 0)} spelling(s) of ${secrets.length} secret(s) (the key${ctx.admin ? ' and the admin bearer' : ''})` : 'NOT RUN: CBBD_API_KEY is empty in this run')

  const v2 = R.v2
  const games = Array.isArray(v2?.body?.games) ? v2.body.games : null
  add('v2-200', v2?.status === 200 && !!games && v2.body.sport === 'cbb' && v2.body.count === games.length && v2.body.date === ctx.date, `status ${v2?.status}, games ${games ? games.length : 'n/a'}, date ${v2?.body?.date} (asked for ${ctx.date})`)
  add('v2-slate-has-games', !!games && games.length > 0 && ctx.espnFull > 0, `relay ${games ? games.length : 'n/a'}, espn groups=50 ${ctx.espnFull}`)
  // The relay's board holds exactly the events of ESPN's groups=50&limit=400 board, by ID (a count alone passes a different set of the same size: another day, another group). That query is the
  // SAME one the relay sends, so this shows the relay forwards every event ESPN lists, not that ESPN's group is complete.
  const ids = games ? games.map((g) => (g && typeof g === 'object' ? g.id : undefined)) : null
  const want = Array.isArray(ctx.espnFullIds) ? ctx.espnFullIds : []
  const missing = ids ? want.filter((i) => !ids.includes(i)).length : null, extra = ids ? ids.filter((i) => !want.includes(i)).length : null
  add('v2-ids-match-espn', !!ids && want.length > 0 && ids.length === want.length && want.every((i) => ids.includes(i)), ids ? `relay ${ids.length} games, ESPN groups=50&limit=400 ${want.length} events: ${missing} ESPN event(s) missing from the relay, ${extra} relay game(s) not on ESPN's board` : 'n/a')
  // A day on which ESPN's DEFAULT board is as large as the full one cannot show that the query matters: a relay that dropped groups=50&limit=400 would pass. That is "not proven", and not proven is a failure.
  add('v2-query-discriminates', Number.isInteger(ctx.espnBare) && Number.isInteger(ctx.espnFull) && ctx.espnBare < ctx.espnFull, `ESPN default board ${ctx.espnBare} vs groups=50&limit=400 ${ctx.espnFull}${Number.isInteger(ctx.espnBare) && Number.isInteger(ctx.espnFull) && ctx.espnBare < ctx.espnFull ? ': a relay that dropped the query would be caught today' : ': NOT PROVEN, this day cannot tell a relay that kept the query from one that dropped it; dispatch on a day with a bigger slate'}`)
  const rank = (t) => !!t && typeof t === 'object' && 'curatedRank' in t && (t.curatedRank === null || Number.isInteger(t.curatedRank))
  const offShape = (g) => !(g && typeof g === 'object' && g.sport === 'cbb' && g.league === 'NCAAM' && rank(g.home) && rank(g.away) && /^(H1|H2|OT\d?|F|NS)$/.test(g.periodLabel) && ['pre', 'live', 'final'].includes(g.state))
  add('v2-shape', !!games && games.length > 0 && games.every((g) => !offShape(g)),
      games ? `${games.filter(offShape).length} game(s) off shape` : 'n/a')
  // Team ids (2026-12-02): ESPN's id on EVERY side, a non-empty string (it is the key the vendor's /teams rows carry as sourceId). A number or an empty string is not one. Sides are counted against the games, so a null game fails.
  const sides = games ? games.flatMap((g) => (g && typeof g === 'object' ? [g.home, g.away] : [])) : []
  const noId = (s) => !(s && typeof s === 'object' && typeof s.teamId === 'string' && s.teamId.trim() !== '')
  add('v2-team-ids', !!games && games.length > 0 && sides.length === 2 * games.length && sides.every((s) => !noId(s)),
      games ? `${sides.filter(noId).length} of ${sides.length} side(s) have no team id string (a number or an empty string counts as none)` : 'n/a')
  const cc = colourCoverage(ctx.espnFullEvents, games)
  const pct = cc.sides > 0 ? Math.round((1000 * cc.both) / cc.sides) / 10 : 0
  add('v2-colours', !!games && cc.both > 0 && cc.mismatched === 0,
      games ? `${cc.sides} side(s) on ESPN's board, ${cc.both} carry both colours as six hex digits (${pct}%; the CC-CMD's bar of ${COLOUR_BAR}% is ${meetsBar(cc) ? 'met' : 'NOT met: a fact about the ESPN data, recorded in the artifact and not a failure of the relay'}); ${cc.mismatched} side(s) where the relay's value is not ESPN's own, lower-cased, or null; ${cc.offShape} off shape; without both: ${cc.lacking.slice(0, 12).join(', ') || 'none'}${cc.lacking.length > 12 ? ` and ${cc.lacking.length - 12} more` : ''}` : 'n/a')
  // The vendor's values (2026-12-02, src/cbbd.js "THE BOARD'S VALUES"): the envelope says ok with the vendor's credit line, its counts match the sides, and every side is null (no vendor team) or EXACTLY
  // { conference, defensiveRating, netRank, netRating, offensiveRating } of the right kinds. NON-VACUOUS: at least one side must hold a conference and all four numbers, or the check read nothing and says so by failing.
  const cb = v2?.body?.cbbd
  const kind = { conference: (x) => x === null || (typeof x === 'string' && x.trim() !== ''), netRating: (x) => x === null || (typeof x === 'number' && Number.isFinite(x)), netRank: (x) => x === null || (typeof x === 'number' && Number.isFinite(x)), adjusted: (x) => x === null || (typeof x === 'object' && !Array.isArray(x)), offensiveRating: (x) => x === null || (typeof x === 'number' && Number.isFinite(x)), defensiveRating: (x) => x === null || (typeof x === 'number' && Number.isFinite(x)) }
  const offValue = (s) => !(s && typeof s === 'object' && 'cbbd' in s && (s.cbbd === null || (typeof s.cbbd === 'object' && Object.keys(s.cbbd).sort().join() === 'adjusted,conference,defensiveRating,netRank,netRating,offensiveRating' && Object.entries(kind).every(([k, f]) => f(s.cbbd[k])))))
  const joined = sides.filter((s) => s && s.cbbd).length
  const whole = sides.filter((s) => s && s.cbbd && typeof s.cbbd.conference === 'string' && typeof s.cbbd.netRating === 'number' && typeof s.cbbd.netRank === 'number' && typeof s.cbbd.offensiveRating === 'number' && typeof s.cbbd.defensiveRating === 'number').length
  add('v2-cbbd-values', !!games && games.length > 0 && !!cb && cb.ok === true && Number.isInteger(cb.season) && cb.source === 'api.collegebasketballdata.com' && cb.credit === CBBD_CREDIT && (cb.at === null || Number.isFinite(Date.parse(cb.at))) && cb.sides === sides.length && cb.joined === joined && whole >= 1 && !sides.some(offValue),
      games ? `envelope ok=${cb?.ok}${cb?.ok === false ? ` why=${cb.why}` : ''} season=${cb?.season} at=${cb?.at}; sides ${cb?.sides} (the board has ${sides.length}), joined ${cb?.joined} (${joined} sides carry a value, ${whole} of them with a conference and all four numbers); ${sides.filter(offValue).length} side(s) off shape; credit ${cb?.credit === CBBD_CREDIT ? 'exact' : 'NOT the vendor\'s wording'}` : 'n/a')
  // ALL FIELDS. A side with a vendor value either has NO `adjusted` row and then no flat number either (the team has no rating row, or two rows claim it), or has the row, judged against the pinned key paths,
  // with the flat numbers equal to their twins in it. At least one side must hold a row, or the check read nothing.
  const adjProblems = []
  let adjRows = 0
  for (const sd of sides) {
    if (!sd || !sd.cbbd || typeof sd.cbbd !== 'object') continue
    const a = sd.cbbd.adjusted
    if (a === null) { if (sd.cbbd.netRating !== null || sd.cbbd.netRank !== null || sd.cbbd.offensiveRating !== null || sd.cbbd.defensiveRating !== null) adjProblems.push(`${sd.teamId}: no adjusted row but a flat number`); continue }
    const v = rowVerdict(a, 'adjusted')
    if (!v.ok) { adjProblems.push(`${sd.teamId}: ${v.why}`); continue }
    adjRows++
    if (sd.cbbd.netRating !== a.netRating || sd.cbbd.netRank !== a.rankings.net || sd.cbbd.offensiveRating !== a.offensiveRating || sd.cbbd.defensiveRating !== a.defensiveRating) adjProblems.push(`${sd.teamId}: a flat number differs from its twin in adjusted`)
  }
  add('v2-cbbd-all-fields', !!games && games.length > 0 && adjRows >= 1 && adjProblems.length === 0,
      `checked ${joined} of ${sides.length} sides (the ones carrying a vendor value); ${adjRows} hold an adjusted row; ${adjProblems.length} problem(s)${adjProblems.length ? ': ' + adjProblems.slice(0, 3).join(' | ') : ''}`)
  // The archive (2026-12-02, seedCbbArchive). The CBB rows come only when asked (?include=cbb) and are compared with ESPN's full board BY EVENT ID: every game played has exactly one row, no row is held for a
  // game ESPN does not list as played (a canceled or postponed one), every finished game is scored. NON-VACUOUS: no played game known is a failure, not a pass.
  const arch = R.archive
  const regular = Array.isArray(arch?.body?.games?.regular) ? arch.body.games.regular : null
  const cbbRows = regular ? regular.filter((r) => r && typeof r === 'object' && r.sport === 'CBB') : []
  const cov = elsewhereCoverage(ctx.espnFullEvents, cbbRows)
  const problems = coverageProblems(cov)
  const unnamed = cbbRows.filter((r) => !(typeof r.home === 'string' && r.home.trim() !== '' && typeof r.away === 'string' && r.away.trim() !== '')).length
  add('v2-archive-seeded', arch?.status === 200 && cov.expected > 0 && problems.length === 0 && unnamed === 0,
      `status ${arch?.status}, ${cbbRows.length} CBB row(s) in /context/date/${ctx.date}?include=cbb for ${cov.expected} game(s) ESPN played: ${problems.join('; ') || 'no game missing, no stray row, none held twice, every finished game scored'}; ${unnamed} row(s) without two named sides`)
  // The isolation the table exists for: the DEFAULT response (what every other consumer reads) holds no CBB row.
  const plain = R['archive-default']
  const plainRows = [...(Array.isArray(plain?.body?.games?.regular) ? plain.body.games.regular : []), ...(Array.isArray(plain?.body?.games?.postseason) ? plain.body.games.postseason : [])]
  add('archive-default-isolated', plain?.status === 200 && Array.isArray(plain?.body?.games?.regular) && !plainRows.some((r) => r && typeof r === 'object' && r.sport === 'CBB'),
      `status ${plain?.status}, ${plainRows.length} row(s) in the default /context/date/${ctx.date}, ${plainRows.filter((r) => r && r.sport === 'CBB').length} of them CBB`)
  const live = games ? games.filter((g) => g && g.state === 'live') : []
  add('v2-live-labels', !!games && live.every((g) => /^(H1|H2|OT\d?)$/.test(g.periodLabel)),
      games ? `${live.length} live: ${[...new Set(live.map((g) => g.periodLabel))].join(',') || 'none (VACUOUS: no game was live, so no live label was judged)'}` : 'n/a')
  add('v2-source-stamped', !!v2 && typeof h(v2, 'x-field-source') === 'string' && h(v2, 'x-field-source') !== 'unmapped', `x-field-source=${h(v2, 'x-field-source')}`)
  return { ok: checks.every((c) => c.ok), checks }
}

// ── self-test: a good world passes every check; each breakage fails the check it should, and only on purpose ──────────────────────────────────────────────────
if (process.argv.includes('--self-test')) {
  const KEY = 'FAKE-KEY-0123456789'
  const rows = (n, mk) => Array.from({ length: n }, (_, i) => mk(i))
  const adjOf = (k) => sampleRow('adjusted', (p) => ({ conference: 'Big Ten', netRating: k % 2 ? 12.5 : 9, 'rankings.net': 1 + k, offensiveRating: 110 + k, defensiveRating: 95 + k })[p] ?? 7)
  const cbbdOf = (k) => (k % 7 === 3 ? null : { conference: 'Big Ten', netRating: k % 2 ? 12.5 : 9, netRank: 1 + k, offensiveRating: 110 + k, defensiveRating: 95 + k, adjusted: adjOf(k) })   // a side in seven has no vendor team; the rest have a fractional or a whole rating
  // ESPN's own colours for team k as the event carries them (some upper case, two teams with none), and what the relay must make of them: lower-cased, or null.
  const espnHex = (k) => (k % 33 === 0 ? {} : { color: k % 5 === 0 ? 'AA00BB' : '005ca9', alternateColor: k % 4 === 0 ? 'FFFFFF' : 'f2a900' })
  const relayHex = (k) => { const e = espnHex(k); return { color: e.color ? e.color.toLowerCase() : null, alternateColor: e.alternateColor ? e.alternateColor.toLowerCase() : null } }
  const game = (i, over = {}) => ({ id: `espn:${i}`, sport: 'cbb', league: 'NCAAM', state: i % 3 === 0 ? 'live' : 'final', periodLabel: i % 3 === 0 ? 'H2' : 'F', home: { teamId: String(2 * i), curatedRank: i === 0 ? 14 : 99, cbbd: cbbdOf(2 * i), ...relayHex(2 * i) }, away: { teamId: String(2 * i + 1), curatedRank: null, cbbd: cbbdOf(2 * i + 1), ...relayHex(2 * i + 1) }, ...over })
  const resp = (status, body, headers = {}) => ({ status, headers, body, text: typeof body === 'string' ? body : JSON.stringify(body) })
  const good = () => ({
    'cbbd-route-gone-admin': resp(403, 'Path not allowed', { 'x-relay-error': 'path-not-whitelisted' }),
    'cbbd-route-gone-anonymous': resp(403, 'Path not allowed', { 'x-relay-error': 'path-not-whitelisted' }),
    archive: resp(200, { ok: true, date: '2026-12-01', games: { regular: rows(66, (i) => ({ sport: 'CBB', espn_event_id: String(i), home: 'Home', away: 'Away', home_score: 70, away_score: 60 })), postseason: [] } }),
    'archive-default': resp(200, { ok: true, date: '2026-12-01', games: { regular: rows(3, (i) => ({ sport: 'NBA', espn_event_id: String(5000 + i), home: 'Home', away: 'Away' })), postseason: [] } }),
    v2: (() => { const games = rows(66, (i) => game(i)); const sd = games.flatMap((g) => [g.home, g.away]); return resp(200, { sport: 'cbb', date: '2026-12-01', count: 66, games, cbbd: { ok: true, season: 2027, at: '2026-12-02T10:01:00.000Z', source: 'api.collegebasketballdata.com', credit: 'Data provided by CollegeBasketballData.com.', sides: sd.length, joined: sd.filter((x) => x.cbbd).length } }, { 'x-field-source': 'site.api.espn.com' }) })(),
  })
  const ADMIN = 'FAKE-ADMIN-BEARER-9876543210'
  const finalEvent = (i) => ({ id: String(i), competitions: [{ status: { type: { name: 'STATUS_FINAL', completed: true } }, competitors: [{ homeAway: 'home', team: { id: String(2 * i), displayName: `Home ${i}`, ...espnHex(2 * i) } }, { homeAway: 'away', team: { id: String(2 * i + 1), displayName: `Away ${i}`, ...espnHex(2 * i + 1) } }] }] })
  const ctx = () => ({ key: KEY, admin: ADMIN, date: '2026-12-01', espnFull: 66, espnBare: 11, espnFullIds: rows(66, (i) => `espn:${i}`), espnFullEvents: rows(66, finalEvent) })
  let n = 0, bad = 0
  const ok = (cond, label) => { n++; if (!cond) { bad++; console.error('FAIL', label) } }
  // judge() is called through this and `at` so that a judge that THROWS (a mutant that makes it crash, or a relay answer it did not expect) is a failed assertion with a name, not a crashed self-test.
  const failing = (R, c = ctx()) => { try { return judge(R, c).checks.filter((x) => !x.ok).map((x) => x.id) } catch (e) { return ['THREW ' + String(e && e.message).slice(0, 60)] } }
  const IDS = ['cbbd-route-gone-admin', 'cbbd-route-gone-anonymous', 'key-in-no-response',
    'v2-200', 'v2-slate-has-games', 'v2-ids-match-espn', 'v2-query-discriminates', 'v2-shape', 'v2-team-ids', 'v2-colours', 'v2-cbbd-values', 'v2-cbbd-all-fields', 'v2-archive-seeded', 'archive-default-isolated', 'v2-live-labels', 'v2-source-stamped']
  ok(judge(good(), ctx()).ok === true, 'a good world passes every check')
  ok(judge(good(), ctx()).checks.map((c) => c.id).join() === IDS.join(), 'the checks are exactly these fifteen, in this order (adding or dropping one is an edit to this list)')
  const cases = [
    ['the board says it is nba', (R) => { R.v2.body.sport = 'nba' }, ['v2-200']],
    ['an away side has no curatedRank', (R) => { delete R.v2.body.games[4].away.curatedRank }, ['v2-shape']],
    ['the relay serves a different set of the same size (66 games, none of them ESPN\'s: another day or another group)', (R) => { R.v2.body.games = R.v2.body.games.map((g, i) => ({ ...g, id: `espn:x${i}` })) }, ['v2-ids-match-espn']],
    ['the relay board is one game short of ESPN\'s', (R) => { R.v2.body.games = R.v2.body.games.slice(1); R.v2.body.count = 65 }, ['v2-ids-match-espn']],
    ['the relay board has one game ESPN does not', (R) => { R.v2.body.games = [...R.v2.body.games.slice(1), { ...R.v2.body.games[0], id: 'espn:extra' }] }, ['v2-ids-match-espn']],
    ['the relay board is for another date than the one asked', (R) => { R.v2.body.date = '1999-01-01' }, ['v2-200']],
    ['a game on the board is null (judge must fail, not throw)', (R) => { R.v2.body.games[3] = null }, ['v2-shape', 'v2-ids-match-espn', 'v2-team-ids', 'v2-cbbd-values']],
    ['the relay serves one game twice and lacks another (same length, no game of ESPN\'s extra)', (R) => { R.v2.body.games[1] = { ...R.v2.body.games[0] } }, ['v2-ids-match-espn']],
    ['a live game is labelled with a quarter (Q3): a half sport has none', (R) => { R.v2.body.games[0].periodLabel = 'Q3' }, ['v2-live-labels']],
    ['the board is empty', (R) => { R.v2.body.games = []; R.v2.body.count = 0 }, ['v2-shape', 'v2-slate-has-games', 'v2-ids-match-espn', 'v2-team-ids', 'v2-cbbd-values']],
    ['the route answers 200 with data for the admin bearer (it is back behind the bearer)', (R) => { R['cbbd-route-gone-admin'] = resp(200, rows(34, (i) => ({ id: i, name: 'n', abbreviation: 'a' })), { 'x-field-proxy': 'relay-cbbd' }) }, ['cbbd-route-gone-admin']],
    ['the route answers the admin bearer 401 (it is refused, not removed: the catch-all never answered)', (R) => { R['cbbd-route-gone-admin'] = resp(401, { error: 'unauthorized', message: 'this route is not public' }, { 'x-relay-error': 'cbbd-unauthorized' }) }, ['cbbd-route-gone-admin']],
    ['the route answers an anonymous caller 200 with data (it is public again)', (R) => { R['cbbd-route-gone-anonymous'] = resp(200, rows(34, (i) => ({ id: i, name: 'n', abbreviation: 'a' })), { 'x-field-proxy': 'relay-cbbd-kv' }) }, ['cbbd-route-gone-anonymous']],
    ['the route answers an anonymous caller 401 (the old refusal: the route still exists)', (R) => { R['cbbd-route-gone-anonymous'] = resp(401, { error: 'unauthorized' }, { 'x-relay-error': 'cbbd-unauthorized' }) }, ['cbbd-route-gone-anonymous']],
    ['a 403 from the old allow-list (the route is back and refused the path)', (R) => { R['cbbd-route-gone-admin'] = resp(403, { error: 'path-not-allowed' }, { 'x-relay-error': 'cbbd-path-not-allowed' }) }, ['cbbd-route-gone-admin']],
    ['a 403 with the right header and a body that is data, not the catch-all line', (R) => { R['cbbd-route-gone-anonymous'] = resp(403, rows(3, (i) => ({ id: i })), { 'x-relay-error': 'path-not-whitelisted' }) }, ['cbbd-route-gone-anonymous']],
    ['a 403 that is not the catch-all (another relay error code)', (R) => { R['cbbd-route-gone-admin'] = resp(403, 'Path not allowed', { 'x-relay-error': 'forbidden' }) }, ['cbbd-route-gone-admin']],
    ['a 200 that carries the catch-all line and header (the status, not the text, says whether it was refused)', (R) => { R['cbbd-route-gone-admin'] = resp(200, 'Path not allowed', { 'x-relay-error': 'path-not-whitelisted' }) }, ['cbbd-route-gone-admin']],
    ['a 403 with the catch-all header and a JSON body that is not the fixed line', (R) => { R['cbbd-route-gone-anonymous'] = resp(403, { error: 'unauthorized' }, { 'x-relay-error': 'path-not-whitelisted' }) }, ['cbbd-route-gone-anonymous']],
    ['the read of the route never answered (ERR): not a pass', (R) => { R['cbbd-route-gone-anonymous'] = { status: 'ERR timeout', headers: {}, text: '', body: null } }, ['cbbd-route-gone-anonymous']],
    ['the board route is unmapped', (R) => { R.v2.headers = { 'x-field-source': 'unmapped' } }, ['v2-source-stamped']],
    ['the admin bearer comes back in a header', (R) => { R['cbbd-route-gone-admin'].headers = { ...R['cbbd-route-gone-admin'].headers, 'x-debug': `Bearer ${ADMIN}` } }, ['key-in-no-response']],
    ['the admin bearer comes back in a body', (R) => { R.v2.text = `{"games":[], "note":"${ADMIN}"}` }, ['key-in-no-response']],
    ['the admin bearer comes back URL-encoded in a header', (R) => { R['cbbd-route-gone-admin'].headers = { ...R['cbbd-route-gone-admin'].headers, location: `/x?b=${encodeURIComponent(ADMIN + '/+=')}` } }, ['key-in-no-response'], undefined, `${ADMIN}/+=`],
    ['the key is in a header', (R) => { R['cbbd-route-gone-admin'].headers = { ...R['cbbd-route-gone-admin'].headers, 'x-debug': `Bearer ${KEY}` } }, ['key-in-no-response']],
    ['the key is in a body', (R) => { R.v2.text = `{"games":[], "note":"${KEY}"}` }, ['key-in-no-response']],
    ['the key is in a body JSON-escaped (a key holding a quote)', (R) => { R.v2.text = `{"note":${JSON.stringify('FAKE"KEY-abc123XYZ-0123')}}` }, ['key-in-no-response'], 'FAKE"KEY-abc123XYZ-0123'],
    ['the key is in a header URL-encoded', (R) => { R['cbbd-route-gone-admin'].headers = { ...R['cbbd-route-gone-admin'].headers, location: `/x?k=${encodeURIComponent('FAKE+KEY/abc123=XYZ-0123')}` } }, ['key-in-no-response'], 'FAKE+KEY/abc123=XYZ-0123'],
    ['the key is in a header JSON-escaped (a key holding a quote): serialized headers would escape it a second time', (R) => { R['cbbd-route-gone-admin'].headers = { ...R['cbbd-route-gone-admin'].headers, 'x-debug': JSON.stringify('FAKE"KEY-abc123XYZ-0123').slice(1, -1) } }, ['key-in-no-response'], 'FAKE"KEY-abc123XYZ-0123'],
    ['the first 12 characters of a key holding a quote are in a header', (R) => { R['cbbd-route-gone-admin'].headers = { ...R['cbbd-route-gone-admin'].headers, 'x-debug': 'FAKE"KEY-abc' } }, ['key-in-no-response'], 'FAKE"KEY-abc123XYZ-0123'],
    ['the key is in the status text of a rejected read (ERR <message>), which the artifact prints', (R) => { R['cbbd-route-gone-admin'].status = `ERR boom ${KEY}` }, ['key-in-no-response', 'cbbd-route-gone-admin']],
    ['the first 12 characters of the key are in a body (a truncated echo)', (R) => { R.v2.text = `{"note":"${KEY.slice(0, 12)}"}` }, ['key-in-no-response']],
    ['the relay board holds the default (featured) slate', (R) => { R.v2.body.games = R.v2.body.games.slice(0, 11); R.v2.body.count = 11; R.v2.text = JSON.stringify(R.v2.body) }, ['v2-ids-match-espn']],
    ['count disagrees with games', (R) => { R.v2.body.count = 3 }, ['v2-200']],
    ['a game is labelled WNBA', (R) => { R.v2.body.games[5].league = 'WNBA' }, ['v2-shape']],
    ['a game has no curatedRank', (R) => { delete R.v2.body.games[2].home.curatedRank }, ['v2-shape']],
    ['a curatedRank is an object', (R) => { R.v2.body.games[2].home.curatedRank = { current: 5 } }, ['v2-shape']],
    ['a quarter label on a cbb game', (R) => { R.v2.body.games[3].periodLabel = 'Q3'; R.v2.body.games[3].state = 'final' }, ['v2-shape']],
    // 2026-12-14: the relay says 'final' for a finished game on every board (docs/CC-CMD-2026-10-24-v2-final-word.md). A finished college game that says 'post' is the old word coming back.
    ['a finished cbb game carries the retired word (post): the relay says final', (R) => { R.v2.body.games[4].state = 'post' }, ['v2-shape']],
    ['a live game labelled F', (R) => { R.v2.body.games[0].periodLabel = 'F' }, ['v2-live-labels']],
    ['a side has no teamId', (R) => { delete R.v2.body.games[7].home.teamId }, ['v2-team-ids']],
    ['a teamId is a number (ESPN\'s is a string)', (R) => { R.v2.body.games[7].away.teamId = 156 }, ['v2-team-ids']],
    ['a teamId is an empty string', (R) => { R.v2.body.games[7].home.teamId = '' }, ['v2-team-ids']],
    ['a teamId is blank', (R) => { R.v2.body.games[7].home.teamId = '  ' }, ['v2-team-ids']],
    // ── the colours (2026-12-07): games[7].home is team 14 (ESPN: 005ca9 / f2a900), games[5].home is team 10 (ESPN AA00BB / f2a900, so the relay's are lower-cased), games[0].home is team 0 (ESPN has none; so are teams 33, 66 and 99) ──
    ['a relay colour is not ESPN\'s value', (R) => { R.v2.body.games[7].home.color = '112233' }, ['v2-colours']],
    ['a relay alternateColor is not ESPN\'s value', (R) => { R.v2.body.games[7].home.alternateColor = '112233' }, ['v2-colours']],
    ['a relay colour is not lower-cased (ESPN sent AA00BB)', (R) => { R.v2.body.games[5].home.color = 'AA00BB' }, ['v2-colours']],
    ['a relay side lacks the color key', (R) => { delete R.v2.body.games[7].home.color }, ['v2-colours']],
    ['a relay side lacks the alternateColor key', (R) => { delete R.v2.body.games[7].home.alternateColor }, ['v2-colours']],
    ['color and alternateColor are swapped on a side', (R) => { const s = R.v2.body.games[9].away; [s.color, s.alternateColor] = [s.alternateColor, s.color] }, ['v2-colours']],
    ['the home and away colours are swapped between the sides', (R) => { const g = R.v2.body.games[10]; [g.home.color, g.away.color] = [g.away.color, g.home.color] }, ['v2-colours']],
    ['a relay colour has three digits', (R) => { R.v2.body.games[7].away.color = 'fff' }, ['v2-colours']],
    ['a relay colour keeps the leading #', (R) => { R.v2.body.games[7].home.color = '#005ca9' }, ['v2-colours']],
    ['a relay colour is a number', (R) => { R.v2.body.games[7].home.color = 5876137 }, ['v2-colours']],
    ['the relay carries a colour where ESPN has none', (R) => { R.v2.body.games[0].home.color = '005ca9' }, ['v2-colours']],
    ['the relay carries null where ESPN has a colour', (R) => { R.v2.body.games[7].home.color = null }, ['v2-colours']],
    ['the relay lost a whole game ESPN lists', (R) => { R.v2.body.games.splice(7, 1); R.v2.body.count -= 1 }, ['v2-colours']],
    ['the envelope has no cbbd block', (R) => { delete R.v2.body.cbbd }, ['v2-cbbd-values']],
    ['the envelope says the values could not be attached (a named failure is not a pass)', (R) => { R.v2.body.cbbd = { ok: false, why: 'ratings-429', season: 2027 } }, ['v2-cbbd-values']],
    ['the envelope says ok: false but carries every other field (only the flag says it failed)', (R) => { R.v2.body.cbbd.ok = false }, ['v2-cbbd-values']],
    ['the credit line is not the vendor\'s wording', (R) => { R.v2.body.cbbd.credit = 'Data from CBBD' }, ['v2-cbbd-values']],
    ['the credit line is missing', (R) => { delete R.v2.body.cbbd.credit }, ['v2-cbbd-values']],
    ['the source is another host', (R) => { R.v2.body.cbbd.source = 'site.api.espn.com' }, ['v2-cbbd-values']],
    ['the season is a string', (R) => { R.v2.body.cbbd.season = '2027' }, ['v2-cbbd-values']],
    ['when the ratings were read is not a date', (R) => { R.v2.body.cbbd.at = 'yesterday' }, ['v2-cbbd-values']],
    ['when the ratings were read is missing', (R) => { delete R.v2.body.cbbd.at }, ['v2-cbbd-values']],
    ['the envelope counts one side too many', (R) => { R.v2.body.cbbd.sides += 1 }, ['v2-cbbd-values']],
    ['the envelope counts one joined side too many', (R) => { R.v2.body.cbbd.joined += 1 }, ['v2-cbbd-values']],
    ['the envelope counts one joined side too few', (R) => { R.v2.body.cbbd.joined -= 1 }, ['v2-cbbd-values']],
    ['no side is joined (every cbbd null, the envelope says 0): nothing was read, and that is not a pass', (R) => { for (const g of R.v2.body.games) { g.home.cbbd = null; g.away.cbbd = null } R.v2.body.cbbd.joined = 0 }, ['v2-cbbd-values']],
    ['every joined side has a null rating (nothing carries all three)', (R) => { for (const g of R.v2.body.games) for (const sd of [g.home, g.away]) if (sd.cbbd) sd.cbbd.netRating = null }, ['v2-cbbd-values']],
    ['a side has no cbbd key (a missing key is not a null: games[5].home is a side the good world gives null, so the joined count does not move and only the key itself can fail it)', (R) => { delete R.v2.body.games[5].home.cbbd }, ['v2-cbbd-values']],
    ['a side\'s cbbd is an array', (R) => { R.v2.body.games[9].home.cbbd = [] }, ['v2-cbbd-values']],
    ['a side\'s cbbd has a fourth key (the vendor\'s offense rank leaked)', (R) => { R.v2.body.games[0].home.cbbd.offense = 9 }, ['v2-cbbd-values']],
    ['a side\'s cbbd lacks a key', (R) => { delete R.v2.body.games[0].home.cbbd.netRank }, ['v2-cbbd-values']],
    ['a netRating is a string', (R) => { R.v2.body.games[0].home.cbbd.netRating = '12.5' }, ['v2-cbbd-values']],
    ['a netRank is a string', (R) => { R.v2.body.games[0].home.cbbd.netRank = '40' }, ['v2-cbbd-values']],
    ['an offensiveRating is a string', (R) => { R.v2.body.games[0].home.cbbd.offensiveRating = '118.2' }, ['v2-cbbd-values']],
    ['a defensiveRating is a string', (R) => { R.v2.body.games[0].home.cbbd.defensiveRating = '96.4' }, ['v2-cbbd-values']],
    ['a side\'s cbbd lacks the defensiveRating key', (R) => { delete R.v2.body.games[0].home.cbbd.defensiveRating }, ['v2-cbbd-values']],
    ['a side\'s cbbd carries the offense RANK as a sixth key', (R) => { R.v2.body.games[0].home.cbbd.offenseRank = 9 }, ['v2-cbbd-values']],
    ['every joined side has null ratings (nothing carries all five)', (R) => { for (const g of R.v2.body.games) for (const sd of [g.home, g.away]) if (sd.cbbd) { sd.cbbd.offensiveRating = null; sd.cbbd.defensiveRating = null } }, ['v2-cbbd-values']],
    ['a conference is an empty string', (R) => { R.v2.body.games[0].home.cbbd.conference = '' }, ['v2-cbbd-values']],
    ['a side\'s cbbd lacks the adjusted key', (R) => { delete R.v2.body.games[0].home.cbbd.adjusted }, ['v2-cbbd-values']],
    ['adjusted is an array', (R) => { R.v2.body.games[0].home.cbbd.adjusted = [] }, ['v2-cbbd-values']],
    ['adjusted is null but a flat number is not (the row was lost)', (R) => { R.v2.body.games[0].home.cbbd.adjusted = null }, ['v2-cbbd-all-fields']],
    ['adjusted lacks a top key', (R) => { delete R.v2.body.games[0].home.cbbd.adjusted.defensiveRating }, ['v2-cbbd-all-fields']],
    ['adjusted lacks a child of rankings', (R) => { delete R.v2.body.games[0].home.cbbd.adjusted.rankings.defense }, ['v2-cbbd-all-fields']],
    ['adjusted lacks rankings altogether', (R) => { delete R.v2.body.games[0].home.cbbd.adjusted.rankings }, ['v2-cbbd-all-fields']],
    ['adjusted has a key the vendor never sent (tempo)', (R) => { R.v2.body.games[0].home.cbbd.adjusted.tempo = 68.2 }, ['v2-cbbd-all-fields']],
    ['adjusted still carries the season', (R) => { R.v2.body.games[0].home.cbbd.adjusted.season = 2027 }, ['v2-cbbd-all-fields']],
    ['adjusted still carries the team id', (R) => { R.v2.body.games[0].home.cbbd.adjusted.teamId = 150 }, ['v2-cbbd-all-fields']],
    ['adjusted still carries the team name', (R) => { R.v2.body.games[0].home.cbbd.adjusted.team = 'Duke' }, ['v2-cbbd-all-fields']],
    ['a leaf of adjusted is an array', (R) => { R.v2.body.games[0].home.cbbd.adjusted.rankings.offense = [1] }, ['v2-cbbd-all-fields']],
    ['a leaf of adjusted is a boolean', (R) => { R.v2.body.games[0].home.cbbd.adjusted.conference = true }, ['v2-cbbd-all-fields']],
    ['rankings is a number', (R) => { R.v2.body.games[0].home.cbbd.adjusted.rankings = 3 }, ['v2-cbbd-all-fields']],
    ['the flat netRating differs from its twin', (R) => { R.v2.body.games[0].home.cbbd.adjusted.netRating = 99 }, ['v2-cbbd-all-fields']],
    ['the flat netRank differs from rankings.net', (R) => { R.v2.body.games[0].home.cbbd.adjusted.rankings.net = 999 }, ['v2-cbbd-all-fields']],
    ['the flat offensiveRating differs from its twin', (R) => { R.v2.body.games[0].home.cbbd.adjusted.offensiveRating = 1 }, ['v2-cbbd-all-fields']],
    ['the flat defensiveRating differs from its twin', (R) => { R.v2.body.games[0].home.cbbd.adjusted.defensiveRating = 1 }, ['v2-cbbd-all-fields']],
    ['no side holds an adjusted row (a check that read nothing is not a pass)', (R) => { for (const g of R.v2.body.games) for (const sd of [g.home, g.away]) if (sd.cbbd) { for (const k of ['netRating', 'netRank', 'offensiveRating', 'defensiveRating']) sd.cbbd[k] = null; sd.cbbd.adjusted = null } }, ['v2-cbbd-all-fields', 'v2-cbbd-values']],
    ['the archive answers 500 with an otherwise good body', (R) => { R.archive.status = 500 }, ['v2-archive-seeded']],
    ['the archive has no CBB rows (every row is another sport)', (R) => { for (const r of R.archive.body.games.regular) r.sport = 'NBA' }, ['v2-archive-seeded']],
    ['the archive lacks one game ESPN played', (R) => { R.archive.body.games.regular = R.archive.body.games.regular.slice(1) }, ['v2-archive-seeded']],
    ['the archive holds a row for a game ESPN does not list as played', (R) => { R.archive.body.games.regular.push({ sport: 'CBB', espn_event_id: '9999', home: 'Home', away: 'Away', home_score: null }) }, ['v2-archive-seeded']],
    ['one row carries ESPN label NCAAM, not the archive CBB: that game has no row (and the row is nobody)', (R) => { R.archive.body.games.regular[5].sport = 'NCAAM' }, ['v2-archive-seeded']],
    ['one archived game has no home name', (R) => { R.archive.body.games.regular[5].home = '' }, ['v2-archive-seeded']],
    ['one archived game has no away name', (R) => { delete R.archive.body.games.regular[5].away }, ['v2-archive-seeded']],
    ['one game is archived twice', (R) => { R.archive.body.games.regular.push({ ...R.archive.body.games.regular[5] }) }, ['v2-archive-seeded']],
    ['one game is archived twice AND another is missing: 66 rows for 66 games, one of them not there (a count would pass)', (R) => { R.archive.body.games.regular = [...R.archive.body.games.regular.slice(1), { ...R.archive.body.games.regular[5] }] }, ['v2-archive-seeded']],
    ['a stray row offsets a missing game: 66 rows for 66 games, one for a game ESPN never listed (a count would pass)', (R) => { R.archive.body.games.regular = [...R.archive.body.games.regular.slice(1), { sport: 'CBB', espn_event_id: '9999', home: 'Home', away: 'Away', home_score: 70 }] }, ['v2-archive-seeded']],
    ['a finished game has a row with no score', (R) => { R.archive.body.games.regular[5].home_score = null }, ['v2-archive-seeded']],
    ['the archive body has no games.regular', (R) => { R.archive.body = { ok: true, games: {} } }, ['v2-archive-seeded']],
    ['the archive body is not an object', (R) => { R.archive.body = null }, ['v2-archive-seeded']],
    ['the DEFAULT /context/date holds a CBB row (the table is not isolated)', (R) => { R['archive-default'].body.games.regular.push({ sport: 'CBB', espn_event_id: '1', home: 'H', away: 'A' }) }, ['archive-default-isolated']],
    ['the DEFAULT /context/date holds a CBB row in postseason', (R) => { R['archive-default'].body.games.postseason.push({ sport: 'CBB', espn_event_id: '1' }) }, ['archive-default-isolated']],
    ['the DEFAULT /context/date answers 500', (R) => { R['archive-default'].status = 500 }, ['archive-default-isolated']],
    ['the DEFAULT /context/date has no games.regular', (R) => { R['archive-default'].body = { ok: true, games: {} } }, ['archive-default-isolated']],
    ['the DEFAULT /context/date body is not an object', (R) => { R['archive-default'].body = null }, ['archive-default-isolated']],
  ]
  for (const [label, mutate, want, key, admin] of cases) {
    const R = good(); mutate(R)
    const c0 = () => ({ ...ctx(), ...(key ? { key } : {}), ...(admin ? { admin } : {}) })
    const got = failing(R, c0())
    ok(want.every((id) => got.includes(id)) && got.length >= 1, `breaking "${label}" fails ${want.join('+')} (got ${got.join(',') || 'nothing'})`)
    let verdictOk; try { verdictOk = judge(R, c0()).ok } catch (_) { verdictOk = 'THREW' }
    ok(verdictOk === false, `... and the VERDICT is not ok (the flag the exit code is made of), and judge() did not throw: "${label}" (got ${verdictOk})`)
  }
  // The boundaries of every floor, both sides: a verifier whose floors are one off passes or fails the wrong world.
  { const at = (mutate) => { const R = good(); mutate(R); return failing(R) }
    ok(at((R) => { R.v2.body.games = R.v2.body.games.slice(0, 65); R.v2.body.count = 65 }).includes('v2-ids-match-espn') && at((R) => { R.v2.body.games.push({ ...R.v2.body.games[0], id: 'espn:67' }); R.v2.body.count = 67 }).includes('v2-ids-match-espn'), 'the relay board one game short, and one game over, both fail')
    ok(failing(good(), { ...ctx(), espnBare: 66 }).join() === 'v2-query-discriminates' && judge(good(), { ...ctx(), espnBare: 66 }).ok === false, 'a day on which ESPN\'s default board is as large as the full one cannot show the query matters: that check FAILS (not proven is not a pass), and only that one')
    ok(failing(good(), { ...ctx(), espnBare: null }).join() === 'v2-query-discriminates' && judge(good(), { ...ctx(), espnBare: null }).ok === false, 'and so does a default board that could not be read')
    { const R = good(); R.v2.body.games = []; R.v2.body.count = 0
      ok(failing(R, { ...ctx(), espnFull: 0, espnBare: 0, espnFullIds: [] }).includes('v2-ids-match-espn') && failing(R, { ...ctx(), espnFull: 0, espnBare: 0, espnFullIds: [] }).includes('v2-slate-has-games'), 'an empty relay board against an empty ESPN board is not a match: a day with nothing on it cannot be judged') }
    ok(judge(good(), ctx()).checks.find((c) => c.id === 'v2-live-labels').detail.includes('live') , 'v2-live-labels reports how many games were live') }
  const broken = (mutate) => { const R = good(); mutate(R); return failing(R) }
  ok(broken((R) => { R.v2.body.cbbd.at = null }).length === 0, 'when the ratings were read may be null (the relay says so when it does not know): that passes, it is not a date and not a failure')
  ok(broken((R) => { Object.assign(R.v2.body.games[0].home.cbbd, { netRating: null, netRank: null, conference: null, offensiveRating: null, defensiveRating: null, adjusted: null }) }).length === 0, 'a joined side whose conference and ratings are null (and has no adjusted row: the team has no rating row) passes (a vendor team with nothing to show is still a team), as long as another side holds all five')
  ok(failing(good(), { ...ctx(), key: 'abc' }).join() === 'key-in-no-response', 'a "key" too short to be searched for is not accepted as a leak check')
  ok(failing(good(), { ...ctx(), admin: undefined }).join() === 'cbbd-route-gone-admin' && failing(good(), { ...ctx(), admin: 'abc' }).join() === 'cbbd-route-gone-admin', 'no admin bearer in this run (or one too short to search for): the admin read of the route NOT RUN fails, as a check that did not run, and nothing else does')
  ok(failing(good(), { ...ctx(), key: '' }).join() === 'key-in-no-response', 'with no key in the run the leak check FAILS as not run, it does not pass')
  ok(failing(good(), { ...ctx(), espnFull: 0, espnBare: 0, espnFullIds: [] }).includes('v2-slate-has-games') && failing(good(), { ...ctx(), espnFull: 0, espnBare: 0, espnFullIds: [] }).includes('v2-ids-match-espn'), 'a day with no ESPN games cannot be judged: the checks fail rather than pass on emptiness')
  { const bd = (cbbd) => ({ status: 200, headers: {}, text: '', body: { sport: 'cbb', games: [], cbbd } })
    const safe = (f) => { try { return f() } catch (_) { return 'THREW' } }   // a guard removed from isBuilding must fail an assertion, not crash the self-test (a crash is a harness error, not a catch)
    ok(safe(() => isBuilding(bd({ ok: false, why: 'building', season: 2027 }))) === true, 'a board that says it is building is building')
    ok(safe(() => isBuilding(bd({ ok: true, season: 2027 }))) === false, 'a board with values is not building')
    ok(safe(() => isBuilding(bd({ ok: false, why: 'ratings-429', season: 2027 }))) === false, 'a board with another named failure is not building')
    ok(safe(() => isBuilding(bd({ ok: true, why: 'building' }))) === false, 'a board with ok true and a stray why is not building (only a named failure that says building is)')
    ok(safe(() => isBuilding(null)) === false && safe(() => isBuilding({})) === false && safe(() => isBuilding({ body: null })) === false && safe(() => isBuilding(bd(undefined))) === false, 'no response, no body or no cbbd block is not building') }
  { const R = good(); R.archive.body.games.regular = []
    ok(failing(R, { ...ctx(), espnFullEvents: [] }).join() === 'v2-colours,v2-archive-seeded', 'no played game known AND an empty archive: two empty lists agree, and that is nothing compared: it FAILS (and only the archive check and the colours check do: no side to count colours on is no coverage either)') }
  ok(failing(good(), { ...ctx(), espnFullEvents: [] }).join() === 'v2-colours,v2-archive-seeded', 'no played game known (ESPN full board could not be read, or every game was canceled): nothing to compare the archive or the colours with, and that FAILS those two checks and no other')
  ok(failing(good(), { ...ctx(), espnFullEvents: undefined }).join() === 'v2-colours,v2-archive-seeded', '... and so does a context with no such list at all')
  { const R = good(); R.archive.body.games.regular = R.archive.body.games.regular.slice(1)
    const events = ctx().espnFullEvents.map((e, i) => (i === 0 ? { ...e, competitions: [{ status: { type: { name: 'STATUS_CANCELED', completed: false } } }] } : e))
    ok(failing(R, { ...ctx(), espnFullEvents: events }).length === 0, 'a game ESPN lists but did not play (canceled) is not expected in the archive: 65 rows for the 65 games played is the good world') }
  { const events = ctx().espnFullEvents.map((e, i) => (i === 0 ? { ...e, competitions: [{ status: { type: { name: 'STATUS_SCHEDULED', completed: false } } }] } : e))
    const R = good(); R.archive.body.games.regular[0].home_score = null
    ok(failing(R, { ...ctx(), espnFullEvents: events }).length === 0, 'a game still to be played has a row with no score: that is the good world (only a finished game must be scored)') }
  ok(broken((R) => { for (const r of R.archive.body.games.regular) r.espn_event_id = Number(r.espn_event_id) }).length === 0, 'an espn_event_id the database returns as a NUMBER is the same id (D1 returns either): the good world with every id a number passes')
  // The id comparison ALONE, with every ESPN event still joined to a relay game (so the colours cannot fail with it): a board with one game more than ESPN's. Without this, the colours check also fails every
  // case above that loses an ESPN game, and "the verdict ignores the id comparison" would be masked by it (found by scripts/mutate-cbb-live-verify.mjs on 2026-12-07).
  { const R = good(); const x = { ...R.v2.body.games[0], id: 'espn:extra' }; R.v2.body.games.push(x); R.v2.body.count = 67; R.v2.body.cbbd.sides += 2; R.v2.body.cbbd.joined += [x.home, x.away].filter((q) => q && q.cbbd).length; R.v2.text = JSON.stringify(R.v2.body)
    ok(failing(R).join() === 'v2-ids-match-espn' && judge(R, ctx()).ok === false, `a relay board with one game ESPN does not list, every ESPN game still on it: the id comparison fails alone and the verdict is not ok (got ${failing(R).join()})`) }
  // ── the colours' non-vacuity, boundary and honesty (2026-12-07) ──
  { const d = judge(good(), ctx()).checks.find((c) => c.id === 'v2-colours').detail
    ok(/132 side\(s\) on ESPN's board, 128 carry both colours as six hex digits \(97%/.test(d), `the good world's colours detail counts 132 sides and 128 with both (got ${d.slice(0, 120)})`)
    ok(/without both: Home 0, Away 16, Home 33, Away 49$/.test(d), 'the detail names exactly the four sides ESPN has no colour for, and no other (names only)') }
  // N sides with no colour, on ESPN's side and so on the relay's (null where ESPN has none): the relay is RIGHT about every one, so the check PASSES whatever the coverage, and the detail says whether the bar is met. 132 sides: 6 lacking is 95.45%, 7 is 94.70%.
  { const lacking = (n, only = 'both') => {
      const R = good(), c = ctx(); let have = 0
      for (let k = 0; k < 132; k++) if (!espnHex(k).color) have++
      for (let k = 0; k < 132 && have < n; k++) {
        if (!espnHex(k).color) continue
        const ev = c.espnFullEvents[k >> 1], side = ev.competitions[0].competitors[k & 1].team, g = R.v2.body.games[k >> 1][k & 1 ? 'away' : 'home']
        if (only === 'both') { delete side.color; delete side.alternateColor; g.color = null; g.alternateColor = null } else { delete side.alternateColor; g.alternateColor = null }
        have++
      }
      return { failed: failing(R, c), bar: /bar of 95% is (met|NOT met)/.exec(judge(R, c).checks.find((x) => x.id === 'v2-colours').detail)?.[1] } }
    ok(lacking(6).failed.length === 0 && lacking(6).bar === 'met', 'colours: 6 of 132 sides without them (95.45%) passes and the detail says the 95% bar is met')
    ok(lacking(7).failed.length === 0 && lacking(7).bar === 'NOT met', 'colours: 7 of 132 sides without them (94.70%) is below the bar: the check still PASSES (the relay is right about every side) and the detail says the bar is NOT met')
    ok(lacking(30).failed.length === 0 && lacking(30).bar === 'NOT met', 'colours: 30 of 132 sides without them: the check passes, the bar is NOT met')
    ok(lacking(7, 'alt').failed.length === 0 && lacking(7, 'alt').bar === 'NOT met', 'colours: a side with a colour but no alternateColor is NOT a side with both (7 of them is below the bar), and the relay is right about each') }
  // The bar's EXACT edge: 20 sides, 19 with both is 95.0% and meets it, 18 is 90.0% and does not (132 sides never lands on 95.0%, so the lacking() cases above cannot tell >= from >). Reported in the detail, never a failure. Events 1 to 10 hold sides 2 to 21: none of them is a side the good world leaves without colours.
  { const edge = (n) => { const R = good(), c = ctx(); c.espnFullEvents = c.espnFullEvents.slice(1, 11)
      for (let k = 0; k < n; k++) { const ev = c.espnFullEvents[k], g = R.v2.body.games[k + 1]; delete ev.competitions[0].competitors[0].team.color; delete ev.competitions[0].competitors[0].team.alternateColor; g.home.color = null; g.home.alternateColor = null }
      return { failed: failing(R, c).includes('v2-colours'), bar: /bar of 95% is (met|NOT met)/.exec(judge(R, c).checks.find((x) => x.id === 'v2-colours').detail)?.[1] } }
    ok(edge(0).bar === 'met' && edge(0).failed === false, 'colours: 20 sides, all with both: the bar is met (the edge cases below mean something)')
    ok(edge(1).bar === 'met' && edge(1).failed === false, 'colours: 20 sides, 19 with both is exactly 95.0%: the bar is "at least 95", so it is met')
    ok(edge(2).bar === 'NOT met' && edge(2).failed === false, 'colours: 20 sides, 18 with both is 90.0%: the bar is NOT met, and the check still passes (the relay is right about every side)') }
  // Nothing to compare: ESPN gives no side a colour and the relay none either. Every value agrees, and nothing was read, so it is not a pass.
  { const R = good(), c = ctx(); for (const ev of c.espnFullEvents) for (const cp of ev.competitions[0].competitors) { delete cp.team.color; delete cp.team.alternateColor }
    for (const g of R.v2.body.games) { g.home.color = g.home.alternateColor = g.away.color = g.away.alternateColor = null }
    ok(failing(R, c).includes('v2-colours'), 'colours: no side on ESPN\'s board carries a colour and the relay carries none: every value agrees, nothing was read, and that is not a pass') }
  ok(meetsBar({ sides: 0, both: 0 }) === false && meetsBar({ sides: 20, both: 19 }) === true && meetsBar({ sides: 20, both: 18 }) === false, 'colours: meetsBar(): an empty board does not meet the bar, 19 of 20 does, 18 of 20 does not')
  // colourCoverage() itself, on one event and one game, so that every counter it returns is seen to move for its own reason (the verdict above is decided by `mismatched` and the bar alone).
  { const ev = (h, a) => [{ id: '9', competitions: [{ competitors: [{ homeAway: 'home', team: { displayName: 'H', ...h } }, { homeAway: 'away', team: { displayName: 'A', ...a } }] }] }]
    const gm = (h, a) => [{ id: 'espn:9', home: h, away: a }]
    const E = { color: 'AA00BB', alternateColor: 'FFFFFF' }, Ea = { color: '112233', alternateColor: '445566' }, R1 = { color: 'aa00bb', alternateColor: 'ffffff' }, R2 = { color: '112233', alternateColor: '445566' }
    const cov = (e, g) => JSON.stringify(colourCoverage(e, g)), want = (o) => JSON.stringify({ sides: 2, both: 2, mismatched: 0, offShape: 0, lacking: [], ...o })
    ok(cov(ev(E, Ea), gm(R1, R2)) === want({}), 'colourCoverage: both sides with both colours and the relay lower-casing them: nothing mismatched, nothing off shape, nobody lacking')
    ok(cov(ev(E, Ea), []) === want({ mismatched: 2, offShape: 2 }), 'colourCoverage: a relay with no game for the event: both sides mismatched and off shape')
    ok(cov(ev(E, Ea), gm({ color: 'AA00BB', alternateColor: 'ffffff' }, R2)) === want({ mismatched: 1, offShape: 1 }), 'colourCoverage: the relay passes ESPN\'s upper case on: one side mismatched and off shape')
    ok(cov(ev({}, Ea), gm({ color: 'zzzzzz', alternateColor: null }, R2)) === want({ both: 1, mismatched: 1, offShape: 1, lacking: ['H'] }), 'colourCoverage: ESPN has none and the relay makes up "zzzzzz": mismatched and off shape, and the side is named')
    ok(cov(ev(E, Ea), gm({ color: null, alternateColor: null }, R2)) === want({ mismatched: 1 }), 'colourCoverage: the relay says null where ESPN has both: a wrong value, but a null is on shape')
    ok(cov(ev(E, Ea), gm({ teamId: '1' }, R2)) === want({ mismatched: 1, offShape: 1 }), 'colourCoverage: a relay side with no colour keys at all: mismatched and off shape')
    ok(cov(ev({ alternateColor: 'ffffff' }, Ea), gm({ color: null, alternateColor: 'ffffff' }, R2)) === want({ both: 1, lacking: ['H'] }), 'colourCoverage: an alternateColor with no colour is not a side with both: it is named, and the relay is right about it')
    ok(cov(ev(E, Ea), gm(R1, null)) === want({ mismatched: 1, offShape: 1 }), 'colourCoverage: a relay side that is null does not throw: mismatched and off shape')
    ok(cov(ev(E, Ea), gm(R1, 'x')) === want({ mismatched: 1, offShape: 1 }), 'colourCoverage: a relay side that is a string: mismatched and off shape') }
  // ESPN sends something that is not six hex digits: the relay must say null, and a relay that does is right.
  { const c = ctx(); const t = (k) => c.espnFullEvents[k >> 1].competitions[0].competitors[k & 1].team
    const R = good(); Object.assign(t(14), { color: '#005ca9', alternateColor: '05ca9' }); R.v2.body.games[7].home.color = null; R.v2.body.games[7].home.alternateColor = null
    ok(failing(R, c).length === 0, 'colours: ESPN\'s "#005ca9" and a five-digit value are not colours and the relay says null for them: the good world')
    const R2 = good(); Object.assign(t(14), { color: '005ca9ff', alternateColor: 'gggggg' }); R2.v2.body.games[7].home.color = null; R2.v2.body.games[7].home.alternateColor = null
    ok(failing(R2, c).length === 0, 'colours: ESPN\'s eight-digit and non-hex values are not colours and the relay says null for them: the good world')
    const R3 = good(); Object.assign(t(14), { color: '#005ca9' })
    ok(failing(R3, c).includes('v2-colours'), 'colours: ESPN sent "#005ca9" and the relay passed 005ca9 on: that is not what ESPN said') }
  console.log(`self-test: ${n - bad} of ${n} passed`)
  process.exit(bad ? 1 : 0)
}

// ── the measurement ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const RELAY = (process.env.RELAY || 'https://field-relay-nba.jeffunglesbee.workers.dev').replace(/\/$/, '')
// string | undefined: an absent secret is not an empty one, and judge() fails the leak check as NOT RUN for either (the absence-collapse ratchet, Rule 99).
const KEY_RAW = process.env.CBBD_API_KEY
const KEY = typeof KEY_RAW === 'string' && KEY_RAW.trim() !== '' ? KEY_RAW.trim() : undefined
// The relay's admin bearer (FIELD_MCP_SECRET). /cbbd was the admin bearer's route from 2026-12-02 until it was deleted (2026-12-12), so the /cbbd read below sends it (the route must stay gone for the
// bearer that used to open it), the other read sends none on purpose, and the leak search below looks for it as well as for the CBBD key. Without it the first read is sent bare, and the check still judges it.
const ADMIN_RAW = process.env.FIELD_MCP_SECRET
const ADMIN = typeof ADMIN_RAW === 'string' && ADMIN_RAW.trim() !== '' ? ADMIN_RAW.trim() : undefined
const etDate = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const DATE = process.env.DATE && /^\d{4}-\d{2}-\d{2}$/.test(process.env.DATE) ? process.env.DATE : etDate(new Date())
const now = new Date()
const SEASON = now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear()   // the vendor's season is the ENDING year; July on is next year's

async function get(path, base = RELAY, { auth = base === RELAY && path.startsWith('/cbbd/') } = {}) {
  try {
    const r = await fetch(base + path, { headers: auth && ADMIN ? { Authorization: `Bearer ${ADMIN}` } : {}, signal: AbortSignal.timeout(30000) })
    const text = await r.text()
    let body = null; try { body = JSON.parse(text) } catch { /* not JSON */ }
    return { status: r.status, headers: Object.fromEntries([...r.headers.entries()]), text, body }
  } catch (e) { return { status: `ERR ${e.message}`, headers: {}, text: '', body: null } }
}

const R = {}
R['cbbd-route-gone-admin'] = await get('/cbbd/conferences')                        // the admin bearer rides on every /cbbd read (get()): the route must still answer it 403
R['cbbd-route-gone-anonymous'] = await get('/cbbd/conferences', RELAY, { auth: false })   // and NO bearer, on purpose
R.v2 = await get(`/v2/games?sport=cbb&date=${DATE}`)
if (isBuilding(R.v2)) { await new Promise((r) => setTimeout(r, 10000)); R.v2 = await get(`/v2/games?sport=cbb&date=${DATE}`) }   // see isBuilding: asked ONCE more, so a board still building is judged as it is
R.archive = await get(`/context/date/${DATE}?include=cbb`)   // the archive's answer for the day with the cbb rows asked for: they are in a table of their own (seedCbbArchive writes it each journalism tick)
R['archive-default'] = await get(`/context/date/${DATE}`)           // and WITHOUT: what every other consumer reads, which must hold none of them

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard'
const d8 = DATE.replace(/-/g, '')
const full = await get(`?dates=${d8}&groups=50&limit=400`, ESPN)
const bare = await get(`?dates=${d8}`, ESPN)
const ctx = { key: KEY, admin: ADMIN, date: DATE, espnFull: Array.isArray(full.body?.events) ? full.body.events.length : null, espnBare: Array.isArray(bare.body?.events) ? bare.body.events.length : null,
  espnFullIds: Array.isArray(full.body?.events) ? full.body.events.map((e) => `espn:${e && e.id}`) : [],
  espnFullEvents: Array.isArray(full.body?.events) ? full.body.events : [] }

// A relay that answers something judge() did not expect must be a FAILING check with a name, not a crash with no verdict and no artifact (a crash and a FAIL both exit 1).
let verdict
try { verdict = judge(R, ctx) } catch (e) { verdict = { ok: false, checks: [{ id: 'judge-crashed', ok: false, detail: `judge() threw: ${String(e && e.message).slice(0, 200)}` }] } }
const redact = (s) => [...keyForms(KEY), ...keyForms(ADMIN)].sort((a, b) => b.length - a.length).reduce((t, f) => t.split(f).join('[KEY]'), String(s))
console.log(`relay ${RELAY}  date ${DATE}  season ${SEASON}`)
for (const c of verdict.checks) console.log(`  ${c.ok ? 'PASS' : 'FAIL'}  ${c.id.padEnd(26)} ${redact(c.detail)}`)
console.log(`COVERAGE: ${verdict.checks.length} checks over ${Object.keys(R).length} relay responses and two ESPN reads (the full board is judged by event id; the default board only to show the day can tell a relay that kept the query from one that dropped it), one date (${DATE}). NOT covered: a live OT game (none is guaranteed on the day), v2-live-labels is VACUOUS when nothing is live, STATUS_END_PERIOD, the 20 s vendor timeout, a cold KV edge, and whether ESPN's Division I group is itself complete.`)
console.log(`${verdict.checks.filter((c) => c.ok).length} of ${verdict.checks.length} passed.`)
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const file = `outbox/cbb-live-verify-${stamp}.json`
// redact() on SERIALIZED text misses a spelling that JSON.stringify escapes a second time (a header value holding the JSON-escaped key is written with its backslashes doubled), so the
// artifact object is redacted value by value, and key by key, BEFORE it is serialized, and the text once more after. scripts/check-cbb-sinks.mjs runs this file against a hostile stub.
const redactDeep = (v) => (typeof v === 'string' ? redact(v) : Array.isArray(v) ? v.map(redactDeep) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [redact(k), redactDeep(x)])) : v)
const summarize = (r) => ({ status: r.status, headers: Object.fromEntries(Object.entries(r.headers).filter(([k]) => /^(x-field-|x-relay-|x-cache|content-type|cf-cache|age)/.test(k))), bytes: r.text.length })
writeFileSync(file, redact(JSON.stringify(redactDeep({ at: new Date().toISOString(), relay: RELAY, date: DATE, season: SEASON, ctx: { espnFull: ctx.espnFull, espnBare: ctx.espnBare, keyPresent: !!KEY }, ok: verdict.ok, checks: verdict.checks, responses: Object.fromEntries(Object.entries(R).map(([k, v]) => [k, summarize(v)])) }), null, 2)))
console.log(`wrote ${file}`)
// The colours CC-CMD's Task 0 artifact (field-tonight docs/CC-CMD-2026-12-02-cbb-team-colours.md): the counts over ESPN's own board, and the NAMES of the sides without both colours. Nothing else of ESPN's.
{ const cc = colourCoverage(ctx.espnFullEvents, Array.isArray(R.v2?.body?.games) ? R.v2.body.games : null)
  const ccFile = `outbox/cbb-colours-probe-${DATE}-${stamp}.json`
  writeFileSync(ccFile, redact(JSON.stringify(redactDeep({ at: new Date().toISOString(), date: DATE, board: 'ESPN mens-college-basketball scoreboard, groups=50&limit=400', sidesOnEspn: cc.sides, sidesWithBothColours: cc.both,
    percentWithBoth: cc.sides > 0 ? Math.round((1000 * cc.both) / cc.sides) / 10 : null, bar: COLOUR_BAR, meetsBar: meetsBar(cc), relaySidesNotEspnsValue: cc.mismatched, relaySidesOffShape: cc.offShape, sidesWithoutBothColours: cc.lacking }), null, 2)) + '\n')
  console.log(`wrote ${ccFile} (${cc.both} of ${cc.sides} sides carry both colours)`) }
process.exit(verdict.ok ? 0 : 1)
