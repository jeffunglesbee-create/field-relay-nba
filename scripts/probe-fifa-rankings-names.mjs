#!/usr/bin/env node
// READ-ONLY. Lists the team names the FIFA rankings table holds in FIELD_JOURNALISM KV.
//
// WHY: docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md Task 6. GET /fifa-rankings/<team> answers
// 404 for Iran, USA, United States and Congo DR (measured 2026-12-12, 46 of 50 names answered 200), and the
// route cannot be asked for the table's own spelling of a name, because it passes every name through
// resolveTeamName first. The table is the only source of the spelling, so it is read here, once, by the same
// key the route reads (FIFA_RANKINGS_KV_KEY in src/index.js, extracted below, not copied).
//
// It reads ONE value and writes nothing to KV. It makes no vendor request (the Parse.bot key is not used and
// the route is not called), so the daily cap that blocked 2026-12-11 is not touched. It never prints the token.
//
//   node scripts/probe-fifa-rankings-names.mjs --self-test   (no network)
//   node scripts/probe-fifa-rankings-names.mjs                (CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

/// The name the route compares: the en-GB description, else the first locale's, else ''. The route's own rule
/// (src/index.js, the /fifa-rankings/ handler), restated here only to LIST names; the lookup itself is not
/// re-implemented in this file.
export function teamNameOf(entry) {
  const names = Array.isArray(entry?.TeamName) ? entry.TeamName : []
  return names.find((n) => n?.Locale === 'en-GB')?.Description || names[0]?.Description || ''
}

export function listTeams(table) {
  if (!Array.isArray(table)) throw new Error('the table is not an array')
  return table.map((e) => ({ name: teamNameOf(e), rank: e?.Rank ?? null, code: e?.IdCountry ?? null }))
}

if (process.argv.includes('--self-test')) {
  let n = 0, bad = 0
  const eq = (label, got, want) => { n++; const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`) }
  const T = (rank, code, ...locales) => ({ Rank: rank, IdCountry: code, TeamName: locales.map(([Locale, Description]) => ({ Locale, Description })) })
  eq('en-GB wins over an earlier locale', teamNameOf(T(1, 'ESP', ['fr-FR', 'Espagne'], ['en-GB', 'Spain'])), 'Spain')
  eq('the first locale is used when there is no en-GB', teamNameOf(T(1, 'ESP', ['fr-FR', 'Espagne'])), 'Espagne')
  eq('an entry with no names lists as empty, not as another team', teamNameOf({ Rank: 9 }), '')
  eq('the list keeps rank and code beside the name', listTeams([T(2, 'IRN', ['en-GB', 'IR Iran'])]), [{ name: 'IR Iran', rank: 2, code: 'IRN' }])
  let why = ''; try { listTeams({}) } catch (e) { why = e.message }
  eq('a table that is not an array is refused with its own reason, not read as empty', why, 'the table is not an array')
  console.log(bad ? `\n${bad} FAILED` : `\nself-test: ${n}/${n}`)
  process.exit(bad ? 1 : 0)
}

const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID
if (!token || !account) { console.error('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID must both be set'); process.exit(2) }
const idx = readFileSync('src/index.js', 'utf8')
const keyMatch = idx.match(/const FIFA_RANKINGS_KV_KEY = '([^']+)'/)
if (!keyMatch) { console.error('FIFA_RANKINGS_KV_KEY not found in src/index.js'); process.exit(2) }
const wr = readFileSync('wrangler.toml', 'utf8')
const nsMatch = wr.match(/binding\s*=\s*"FIELD_JOURNALISM"\s*\nid\s*=\s*"([0-9a-f]{32})"/)
if (!nsMatch) { console.error('FIELD_JOURNALISM namespace id not found in wrangler.toml'); process.exit(2) }
const url = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${nsMatch[1]}/values/${encodeURIComponent(keyMatch[1])}`
const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) })
if (!r.ok) { console.error(`read refused: HTTP ${r.status}`); process.exit(1) }
const table = JSON.parse(await r.text())
const teams = listTeams(table)
const empty = teams.filter((t) => !t.name).length
const at = new Date().toISOString()
const out = { at, key: keyMatch[1], tableSize: teams.length, entriesWithNoName: empty, teams }
out.coverage = `${teams.length} of ${teams.length} entries of key ${keyMatch[1]} listed (${empty} with no name); one KV value read, no vendor request`
for (const t of teams) console.log(`${String(t.rank).padStart(4)}  ${String(t.code ?? '').padEnd(4)}  ${t.name}`)
console.log(`COVERAGE: ${out.coverage}`)
mkdirSync('outbox', { recursive: true })
writeFileSync(`outbox/fifa-rankings-names-${at.replace(/[:.]/g, '-')}.json`, JSON.stringify(out, null, 2))
