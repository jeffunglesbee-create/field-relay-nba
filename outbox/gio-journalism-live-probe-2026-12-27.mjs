// outbox/gio-journalism-live-probe-2026-12-27.mjs
//
// Done-condition probe for GET /v2/gio/journalism on the DEPLOYED relay (deploy run 52061726981, 2026-12-27).
// Reads the real slate for one day, then asks the route for every final game that carries an espnEventId, and asserts the contract
// (CONTRACTS.md "GET /v2/gio/journalism") on each answer. It prints its own coverage (Rule 91): which games, how many of how many.
//
// Usage: node outbox/gio-journalism-live-probe-2026-12-27.mjs [sport] [date]      (default: nba 2026-12-26)
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const [sport = 'nba', date = '2026-12-26'] = process.argv.slice(2)
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/

// Every assertion, as a list of [claim, held?]. Returns the claims that did not hold.
export function broken(body, headers, espnEventId) {
  const c = []
  const ok = (claim, held) => { if (!held) c.push(claim) }
  ok('schema is field.gio.journalism.v1', body.schema === 'field.gio.journalism.v1')
  ok('espnEventId echoes the request', body.espnEventId === espnEventId)
  ok('cache-control is public, max-age=300', headers.get('cache-control') === 'public, max-age=300')
  ok('x-field-source names the archive', headers.get('x-field-source') === 'd1:ARCHIVE_DB')
  ok('brief.clauses is an array', Array.isArray(body.brief?.clauses))
  ok('numeralCount within numeralBudget', body.brief?.numeralCount <= body.brief?.numeralBudget && body.brief?.numeralBudget === 3)
  for (const k of body.brief?.clauses ?? []) {
    ok(`clause ${k.id}: claimKind is measured or inferred`, ['measured', 'inferred'].includes(k.receipt?.claimKind))
    ok(`clause ${k.id}: receipt asOf is ISO with a zone`, ISO_Z.test(k.receipt?.asOf ?? ''))
    ok(`clause ${k.id}: receipt names a method and a window`, !!k.receipt?.method?.name && !!k.receipt?.window)
    ok(`clause ${k.id}: receipt carries its limits`, Array.isArray(k.receipt?.limits) && k.receipt.limits.length > 0)
  }
  ok('provenance.assembledAt is ISO with a zone', ISO_Z.test(body.provenance?.assembledAt ?? ''))
  return c
}

const get = async path => { const r = await fetch(R + path); return { status: r.status, headers: r.headers, body: await r.json() } }

const slate = await get(`/v2/games?sport=${sport}&date=${date}`)
const games = (slate.body.games ?? slate.body)
const finals = games.filter(g => g.state === 'final')
const withId = finals.filter(g => g.espnEventId)
let fails = 0, clauses = 0
for (const g of withId) {
  const r = await get(`/v2/gio/journalism?sport=${sport}&date=${date}&event=${g.espnEventId}`)
  const c = r.status === 200 ? broken(r.body, r.headers, g.espnEventId) : [`status ${r.status}`]
  clauses += r.body.brief?.clauses?.length ?? 0
  fails += c.length
  console.log(`${c.length === 0 ? 'PASS' : 'FAIL'}  ${g.espnEventId}  ${g.away?.name ?? g.awayTeam} @ ${g.home?.name ?? g.homeTeam}  shape=${r.body.storyShape?.key}  clauses=${r.body.brief?.clauses?.length}  numerals=${r.body.brief?.numeralCount}/${r.body.brief?.numeralBudget}${c.length ? '  BROKEN: ' + c.join('; ') : ''}`)
}

// The check can fail: the same assertions on a body with one claim spoiled must report it (Rule 90).
const sample = await get(`/v2/gio/journalism?sport=${sport}&date=${date}&event=${withId[0]?.espnEventId}`)
if (sample.status === 200 && sample.body.brief.clauses.length) {
  const spoiled = structuredClone(sample.body); spoiled.brief.clauses[0].receipt.claimKind = 'guessed'; spoiled.brief.clauses[0].receipt.asOf = '2026-12-26 20:33:17'
  const caught = broken(spoiled, sample.headers, withId[0].espnEventId)
  console.log(`control: a spoiled claimKind and a zoneless asOf are reported: ${caught.length === 2 ? 'yes' : 'NO (' + caught.length + ')'}`)
  if (caught.length !== 2) fails++
}
const missing = await get(`/v2/gio/journalism?sport=${sport}&date=${date}`)
console.log(`${missing.status === 400 ? 'PASS' : 'FAIL'}  missing params answer 400 (got ${missing.status})`); if (missing.status !== 400) fails++
const unknown = await get(`/v2/gio/journalism?sport=${sport}&date=${date}&event=999999999`)
console.log(`${unknown.status === 404 ? 'PASS' : 'FAIL'}  an unknown event answers 404 (got ${unknown.status})`); if (unknown.status !== 404) fails++

console.log(`COVERAGE: ${sport} ${date}: slate ${games.length} games, ${finals.length} final, ${withId.length} final with an espnEventId asked (${clauses} clauses checked); every game outside that set was NOT asked.`)
console.log(fails === 0 ? 'RESULT: PASS' : `RESULT: FAIL (${fails})`)
process.exit(fails === 0 ? 0 : 1)
