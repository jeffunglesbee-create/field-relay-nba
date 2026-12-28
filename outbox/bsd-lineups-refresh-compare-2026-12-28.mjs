// bsd-lineups-refresh-compare-2026-12-28.mjs: does a BSD lineups document held in this repo still match what BSD serves for the same match today?
//
//   node outbox/bsd-lineups-refresh-compare-2026-12-28.mjs
//
// The three documents in the repo that BSD served on an earlier day: EPL 209696 (outbox/fixture-bsd-epl-209696-2026-12-27.json, held 2026-12-27), and two events in
// outbox/fixture-bsd-lineups-captures-2026-10-11.json (5327, confirmed when held; 220230, predicted when held). Each is asked again through the relay
// (GET /bsd/events/<id>/lineups) and compared, starters and bench by player id and the whole document apart from `updated_at`.
// COVERAGE (Rule 91): 3 pairs. It says nothing about how often a confirmed sheet changes; two confirmed pairs that did not change is not a rate.
import { readFileSync } from 'node:fs'
const R = 'https://field-relay-nba.jeffunglesbee.workers.dev'
const load = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'))
const cap = load('./fixture-bsd-lineups-captures-2026-10-11.json')
const items = [{ id: 209696, held: load('./fixture-bsd-epl-209696-2026-12-27.json').lineups }, ...[5327, 220230].map((id) => ({ id, held: [cap.confirmed, cap.predicted].find((b) => String(b?.event_id) === String(id)) }))]
const ids = (b, side, list) => (b.lineups?.[side]?.[list] ?? []).map((p) => p.id).filter((x) => x != null).sort()
const strip = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.updated_at; return JSON.stringify(c) }
let pairs = 0
for (const { id, held } of items) {
  if (!held) { console.log(`${id}: held document not found in the repo`); continue }
  const now = await (await fetch(`${R}/bsd/events/${id}/lineups`)).json(); pairs++
  const xi = ['home', 'away'].map((s) => ids(now, s, 'players').filter((x) => ids(held, s, 'players').includes(x)).length).join('+')
  console.log(`${id}: held ${held.lineup_status} ${held.updated_at} | now ${now.lineup_status} ${now.updated_at} | starters in common (home+away, of 11+11) ${xi} | bench identical ${['home', 'away'].every((s) => ids(held, s, 'substitutes').join() === ids(now, s, 'substitutes').join())} | whole document identical apart from updated_at ${strip(held) === strip(now)}`)
  await new Promise((r) => setTimeout(r, 150))
}
console.log(`COVERAGE: ${pairs} of 3 pairs read; every other match was NOT compared.`)
