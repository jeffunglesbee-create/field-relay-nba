// Done condition 3 of docs/CC-CMD-2026-12-27-bsd-lineups-capture.md, read once the player reader (task 3) is deployed.
//
//   node outbox/gio-player-reader-live-probe-2026-12-31.mjs
//
// Read-only: GET requests to the relay's own routes, nothing else.
//   A. GET /v2/gio/player?sport=EPL&team=Chelsea&playerId=<id> for each of Chelsea's 11 starters in
//      outbox/fixture-bsd-epl-209696-2026-12-27.json. The condition is one starter answering status "found" with
//      counts.appearances >= 5. It is asserted on the starter named in ASSERT_ID; every starter's answer is printed.
//   B. GET /v2/gio/journalism?sport=EPL&date=2026-12-12&event=EPL_2026-12-12_e401878742: actorMemory is a non-empty list.
//   C. How long route B takes from here, TIMED_RUNS requests one after another, beside GET /health for the network path.
//      The Worker assembles the answer on every request (no cache read in src/gio-journalism.js), and a recap writer waits
//      at most 8 seconds for this block (src/context-assembler.js, buildFinishedGameEditorialBlock, waitMs = 8000).
//   D. Beyond the work order's wording: answer B run HERE through the relay's own formatter (src/gio-journalism.js,
//      formatEditorialPromptPacket) and cap (src/context-assembler.js, editorialBlockWithinCap), the two functions a recap
//      writer's block goes through. It says whether each note's sentence is in the block and whether the block is under the
//      cap. The block's fitter drops notes only while the block is over that same cap, so a block under it keeps them all.
//
// COVERAGE (Rule 91): 11 of 11 starters of one club in one competition, and one journalism event. Nothing here reads another
// club or another competition. D is this checkout's source run on the deployed answer: no writer's real prompt was read, and
// a writer's own answer is built with forWriter (no app row is read), so its callback line can differ from the public one;
// the notes come from the same match records either way. The times are wall-clock from the machine that runs this, so they
// include its network path; they are an upper bound on the Worker's own time, not a measurement of it.
import { readFileSync } from 'node:fs'

const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const ASSERT_ID = 395 // C. Palmer: one of the four players whose counts were recounted from the raw files on 2026-12-30
const EVENT = 'EPL_2026-12-12_e401878742'
const TIMED_RUNS = 5
const WRITER_WAIT_MS = 8000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const secs = (ms) => (ms / 1000).toFixed(2)

async function get(path) {
  const t0 = performance.now()
  let status = 0, body = null, text = ''
  try {
    const res = await fetch(R + path, { headers: { 'User-Agent': 'FIELD-probe/1.0' } })
    status = res.status
    text = await res.text()
    try { body = JSON.parse(text) } catch { body = null }
  } catch (err) {
    text = `request failed: ${err?.cause?.code || err?.message || err}`
  }
  return { status, body, text, ms: performance.now() - t0 }
}

const fixture = JSON.parse(readFileSync(new URL('./fixture-bsd-epl-209696-2026-12-27.json', import.meta.url), 'utf8'))
const sides = fixture.lineups.lineups
const sideKey = ['home', 'away'].find((s) => /chelsea/i.test(String(sides[s]?.team_name)))
if (!sideKey) { console.log('RESULT FAIL: the fixture names no side called Chelsea'); process.exit(1) }
const starters = sides[sideKey].players
const failures = []

console.log(`requested ${new Date().toISOString()}`)
console.log(`A. GET /v2/gio/player?sport=EPL&team=Chelsea&playerId=<id>: the ${starters.length} starters of the ${sideKey} side ("${sides[sideKey].team_name}") in outbox/fixture-bsd-epl-209696-2026-12-27.json`)
let foundFive = 0, answered = 0, asserted = null
for (const p of starters) {
  const r = await get(`/v2/gio/player?sport=EPL&team=Chelsea&playerId=${encodeURIComponent(p.id)}`)
  await sleep(150)
  const b = r.body
  const c = b?.counts
  if (b && typeof b.status === 'string') answered++
  const ok = r.status === 200 && b?.status === 'found' && Number.isFinite(c?.appearances) && c.appearances >= 5
  if (ok) foundFive++
  if (p.id === ASSERT_ID) asserted = { ok, r }
  const detail = c
    ? `matchesRead ${c.matchesRead}, appearances ${c.appearances}, starts ${c.starts}, subApps ${c.subApps}, goals ${c.goals}, bookings ${c.bookings}, dismissals ${c.dismissals}; window ${b.window?.from} to ${b.window?.to}`
    : (b ? JSON.stringify(b).slice(0, 160) : r.text.slice(0, 160).replace(/\s+/g, ' '))
  console.log(`   ${String(p.id).padStart(5)} ${String(p.short_name).padEnd(15)} HTTP ${r.status} ${String(b?.status ?? '-').padEnd(12)} ${detail} (${secs(r.ms)} s)`)
}
console.log(`   starters that answered with a status: ${answered} of ${starters.length}; "found" with appearances >= 5: ${foundFive} of ${starters.length}`)
if (!asserted) failures.push(`starter ${ASSERT_ID} is not on the fixture's sheet`)
else if (!asserted.ok) failures.push(`starter ${ASSERT_ID}: HTTP ${asserted.r.status}, status ${JSON.stringify(asserted.r.body?.status ?? null)}, appearances ${JSON.stringify(asserted.r.body?.counts?.appearances ?? null)} (wanted 200, "found", >= 5)`)
else console.log(`   asserted starter ${ASSERT_ID}: status "found", schema ${asserted.r.body.schema}, appearances ${asserted.r.body.counts.appearances} >= 5`)
if (asserted?.ok && asserted.r.body?.brief?.text) console.log(`   its sentence: ${asserted.r.body.brief.text}`)

console.log(`B. GET /v2/gio/journalism?sport=EPL&date=2026-12-12&event=${EVENT}`)
const jPath = `/v2/gio/journalism?sport=EPL&date=2026-12-12&event=${EVENT}`
const j = await get(jPath)
const notes = j.body?.actorMemory
const hasNotes = j.status === 200 && Array.isArray(notes) && notes.length > 0
if (!hasNotes) {
  failures.push(`journalism: HTTP ${j.status}, actorMemory ${Array.isArray(notes) ? `a list of ${notes.length}` : JSON.stringify(notes ?? null)} (wanted 200 and a non-empty list)`)
  console.log(`   HTTP ${j.status}; actorMemory: ${Array.isArray(notes) ? `a list of ${notes.length}` : JSON.stringify(notes ?? null)}`)
} else {
  console.log(`   HTTP 200; game ${j.body.home ?? '?'} v ${j.body.away ?? '?'} (${j.body.gameId ?? '?'}); actorMemory: ${notes.length} note(s); provenance ${JSON.stringify(j.body.provenance?.sources ?? null)}`)
  for (const n of notes) console.log(`   - ${n.playerName} (${n.team}; ${n.trigger}; ${n.window}): ${n.text}`)
}

console.log(`C. time from this machine, ${TIMED_RUNS} requests of route B one after another, then ${TIMED_RUNS} of GET /health`)
const times = [j.ms], health = []
for (let i = 1; i < TIMED_RUNS; i++) { await sleep(300); times.push((await get(jPath)).ms) }
for (let i = 0; i < TIMED_RUNS; i++) { await sleep(300); health.push((await get('/health')).ms) }
const sorted = (a) => [...a].sort((x, y) => x - y)
const mid = (a) => sorted(a)[Math.floor(a.length / 2)]
console.log(`   route B: ${times.map(secs).join(', ')} s (in order; lowest ${secs(Math.min(...times))}, middle ${secs(mid(times))}, highest ${secs(Math.max(...times))})`)
console.log(`   /health: ${health.map(secs).join(', ')} s (middle ${secs(mid(health))})`)
console.log(`   a recap writer waits at most ${WRITER_WAIT_MS / 1000} s for this block; highest seen here ${secs(Math.max(...times))} s`)
if (Math.max(...times) >= WRITER_WAIT_MS) failures.push(`route B took ${secs(Math.max(...times))} s, at or over the writer's ${WRITER_WAIT_MS / 1000} s wait`)

console.log('D. answer B through this checkout\'s formatEditorialPromptPacket and editorialBlockWithinCap (what a recap writer\'s block goes through)')
let inBlock = 0
if (!hasNotes) {
  console.log('   not run: answer B carries no note to look for')
} else {
  const { formatEditorialPromptPacket } = await import(new URL('../src/gio-journalism.js', import.meta.url).href)
  const { editorialBlockWithinCap } = await import(new URL('../src/context-assembler.js', import.meta.url).href)
  const block = formatEditorialPromptPacket(j.body)
  const underCap = editorialBlockWithinCap(block, 'probe') === block
  const lines = block.split('\n')
  const at = lines.indexOf('Archived player notes:')
  console.log(`   block: ${lines.length} lines, ${block.length} characters; under the cap: ${underCap ? 'yes' : 'NO'}; heading "Archived player notes:" ${at < 0 ? 'ABSENT' : `on line ${at + 1}`}`)
  for (const n of notes) {
    const there = block.includes(n.text)
    if (there) inBlock++
    console.log(`   ${there ? 'in the block ' : 'NOT in block'}: ${n.playerName}`)
  }
  if (at >= 0) for (const l of lines.slice(at + 1, at + 1 + notes.length)) console.log(`   | ${l}`)
  if (!underCap) failures.push('D: the block built from answer B is over the cap, so the fitter would drop notes (how many is not computed here)')
  if (inBlock !== notes.length) failures.push(`D: ${inBlock} of ${notes.length} notes are in the block the formatter builds`)
}

console.log(`checked ${starters.length} of ${starters.length} starters of one club and 1 journalism event`)
if (failures.length) { console.log('RESULT FAIL:\n  ' + failures.join('\n  ')); process.exit(1) }
console.log(`RESULT PASS: starter ${ASSERT_ID} is found with ${asserted.r.body.counts.appearances} appearances; ${notes.length} player note(s) on ${EVENT}, ${inBlock} of ${notes.length} in the writer's block under its cap; route B at most ${secs(Math.max(...times))} s`)
