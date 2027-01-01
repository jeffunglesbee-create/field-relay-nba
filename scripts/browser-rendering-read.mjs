#!/usr/bin/env node
// What is actually driving Browser Rendering hours (and Durable Objects totals)
// on this Cloudflare account? Read-only: the Cloudflare GraphQL Analytics API,
// never a Worker route.
//
// WHY THIS EXISTS (2027-01-01). Invoice IN-97873023 (Nov 30–Dec 29, 2026) billed
// $53.14 subtotal: $23.04 Browser Rendering (266 hrs, 6 avg concurrent) and
// $24.80 Durable Objects ($12.50 duration, $7.00 writes, $4.40 reads, $0.90
// requests). Because stat-job-watcher shares this Cloudflare account and uses
// the same browser.disconnect() reuse pattern, code reading alone cannot tell
// which Worker or time pattern drives the Browser Rendering bill.
//
// WHAT IT READS (discovered by schema introspection — never guessed field names)
//   1. Every viewer.accounts field matching /browser|puppeteer/i:
//      prints its full dimensions / sum / avg / max / quantiles schema, then
//      queries the last DAYS UTC days by day and (if exposed) by hour and by
//      script/status/reason dimension.
//   2. Every viewer.accounts field matching /durableObjects/i:
//      prints its dimensions / sum / avg / max schema and queries totals
//      grouped by namespaceId / scriptName when available.
//
// Exit: 0 read (even if a dataset returns 0 rows), 1 auth/query failure.
//   node scripts/browser-rendering-read.mjs              (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, DAYS)
//   node scripts/browser-rendering-read.mjs --self-test

const GQL = 'https://api.cloudflare.com/client/v4/graphql'
const DAY_MS = 86400000

/** Unwrap NON_NULL/LIST wrappers to the named type. */
export function named (t) {
  let x = t
  while (x && !x.name && x.ofType) x = x.ofType
  return x ? x.name : null
}

/** Partition viewer.accounts fields into browser-related and DO-related datasets. */
export function pickDatasets (fieldNames) {
  const browser = fieldNames.filter(n => /browser|puppeteer/i.test(n)).sort()
  const durableObjects = fieldNames.filter(n => /durableObjects/i.test(n)).sort()
  return { browser, durableObjects }
}

/**
 * Pick the most informative dimensions from a dataset's dimensions type.
 * Returns { dateDim, hourDim, breakdownDims }.
 */
export function pickDims (dimNames) {
  const dateDim = dimNames.find(n => n === 'date') || null
  const hourDim = ['datetimeHour', 'datetime'].find(n => dimNames.includes(n)) || null
  const breakdownDims = dimNames.filter(n =>
    /script|worker|namespace|status|reason|type|event|outcome|action|class/i.test(n)
  )
  return { dateDim, hourDim, breakdownDims }
}

/** Pick numeric-looking metric fields from a sum/avg/max sub-object, bounded for query safety. */
export function pickMetrics (fields, limit = 12) {
  return fields
    .filter(f => ['Int', 'BigInt', 'Float', 'Uint64', 'Int64'].includes(named(f.type)))
    .map(f => f.name)
    .slice(0, limit)
}

/** Sum numeric values across rows grouped by a key function. */
export function sumBy (rows, keyFn, metricPaths) {
  const out = {}
  for (const r of rows) {
    const k = String(keyFn(r) ?? '(none)')
    if (!out[k]) out[k] = { count: 0, totals: {} }
    out[k].count++
    for (const [label, getter] of metricPaths) {
      const v = getter(r)
      if (typeof v === 'number' && Number.isFinite(v)) {
        out[k].totals[label] = (out[k].totals[label] || 0) + v
      }
    }
  }
  return out
}

function fmtNum (n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return String(n)
  if (Number.isInteger(n)) return n.toLocaleString('en-US')
  return n.toLocaleString('en-US', { maximumFractionDigits: 3 })
}

// ── live ────────────────────────────────────────────────────────────────────

async function gql (query, variables) {
  const r = await fetch(GQL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ query, variables })
  })
  const text = await r.text()
  let body
  try { body = JSON.parse(text) } catch (e) { throw new Error(`HTTP ${r.status}, not JSON: ${text.slice(0, 400)}`) }
  if (!r.ok || body.errors?.length) {
    throw new Error(`HTTP ${r.status}: ${JSON.stringify(body.errors || body).slice(0, 800)}`)
  }
  return body.data
}

const TYPE_Q = `query($n:String!){ __type(name:$n){ fields { name description type { kind name ofType { kind name ofType { kind name ofType { kind name } } } } } } }`
const typeCache = new Map()

async function fieldsOf (typeName) {
  if (!typeName) return []
  if (typeCache.has(typeName)) return typeCache.get(typeName)
  const d = await gql(TYPE_Q, { n: typeName })
  const fields = d.__type?.fields || []
  typeCache.set(typeName, fields)
  return fields
}

async function childType (typeName, field) {
  const f = (await fieldsOf(typeName)).find(x => x.name === field)
  return f ? named(f.type) : null
}

function buildFilter (dimNames, dateStart, dateEnd, tsStart, tsEnd) {
  if (dimNames.includes('date')) {
    return `date_geq: "${dateStart}", date_leq: "${dateEnd}"`
  }
  if (dimNames.includes('datetimeHour')) {
    return `datetimeHour_geq: "${tsStart}", datetimeHour_leq: "${tsEnd}"`
  }
  if (dimNames.includes('datetime')) {
    return `datetime_geq: "${tsStart}", datetime_leq: "${tsEnd}"`
  }
  return null
}

async function inspectDataset (account, dsName, dateStart, dateEnd, tsStart, tsEnd, opts = {}) {
  const dsType = await childType(opts.acctType, dsName)
  console.log(`\n## Dataset: ${dsName} (type: ${dsType})`)
  if (!dsType) { console.log('  (no type info)'); return }

  const topFields = await fieldsOf(dsType)
  const subType = name => named(topFields.find(f => f.name === name)?.type)

  const dimFields = await fieldsOf(subType('dimensions'))
  const sumFields = await fieldsOf(subType('sum'))
  const avgFields = await fieldsOf(subType('avg'))
  const maxFields = await fieldsOf(subType('max'))
  const countField = topFields.find(f => f.name === 'count') ? 'count' : null

  const dimNames = dimFields.map(f => f.name)
  const sumNames = pickMetrics(sumFields, 16)
  const avgNames = pickMetrics(avgFields, 8)
  const maxNames = pickMetrics(maxFields, 8)
  const { dateDim, hourDim, breakdownDims } = pickDims(dimNames)

  console.log(`  dimensions (${dimNames.length}): ${dimNames.join(', ') || '(none)'}`)
  console.log(`  sum (${sumNames.length}): ${sumNames.join(', ') || '(none)'}`)
  if (avgNames.length) console.log(`  avg (${avgNames.length}): ${avgNames.join(', ')}`)
  if (maxNames.length) console.log(`  max (${maxNames.length}): ${maxNames.join(', ')}`)
  if (countField) console.log(`  count: yes`)

  const filterExpr = buildFilter(dimNames, dateStart, dateEnd, tsStart, tsEnd)
  if (!filterExpr) {
    console.log('  SKIP: no date/datetime filter dimension found')
    return
  }

  const selections = []
  if (countField) selections.push('count')
  if (sumNames.length) selections.push(`sum { ${sumNames.join(' ')} }`)
  if (avgNames.length) selections.push(`avg { ${avgNames.join(' ')} }`)
  if (maxNames.length) selections.push(`max { ${maxNames.join(' ')} }`)
  if (!selections.length) {
    console.log('  SKIP: no numeric sum/avg/max/count fields found')
    return
  }

  const metricPaths = []
  if (countField) metricPaths.push(['count', r => r.count])
  for (const n of sumNames) metricPaths.push([`sum.${n}`, r => r.sum?.[n]])
  for (const n of maxNames) metricPaths.push([`max.${n}`, r => r.max?.[n]])

  // 1. Daily totals (and by breakdown dim if requested & present)
  const groupDims = []
  if (dateDim) groupDims.push(dateDim)
  for (const d of breakdownDims.slice(0, opts.maxBreakdownDims ?? 2)) {
    if (!groupDims.includes(d)) groupDims.push(d)
  }
  const qDims = groupDims.length ? `dimensions { ${groupDims.join(' ')} }` : ''
  const dailyQ = `query($acct: String!) {
    viewer { accounts(filter: { accountTag: $acct }) {
      ${dsName}(limit: 10000, filter: { ${filterExpr} }) {
        ${qDims}
        ${selections.join('\n        ')}
      }
    } }
  }`

  let rows
  try {
    const data = await gql(dailyQ, { acct: account })
    rows = data.viewer?.accounts?.[0]?.[dsName] || []
  } catch (e) {
    console.log(`  QUERY ERROR: ${e.message}`)
    return
  }

  console.log(`  rows returned: ${rows.length}`)
  if (!rows.length) return

  // Account totals across the window
  const grand = {}
  for (const [label, getter] of metricPaths) {
    if (label.startsWith('max.')) {
      const vals = rows.map(getter).filter(v => typeof v === 'number' && Number.isFinite(v))
      if (vals.length) grand[label] = Math.max(...vals)
    } else {
      grand[label] = rows.reduce((a, r) => a + (typeof getter(r) === 'number' ? getter(r) : 0), 0)
    }
  }
  console.log('  WINDOW TOTALS:')
  for (const [k, v] of Object.entries(grand)) {
    console.log(`    ${k}: ${fmtNum(v)}`)
  }
  if (avgNames.length) {
    console.log('  AVG (unweighted mean across returned rows):')
    for (const n of avgNames) {
      const vals = rows.map(r => r.avg?.[n]).filter(v => typeof v === 'number' && Number.isFinite(v))
      if (vals.length) {
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length
        console.log(`    avg.${n}: ${fmtNum(mean)} (min ${fmtNum(Math.min(...vals))}, max ${fmtNum(Math.max(...vals))})`)
      }
    }
  }

  // Breakdown by each non-time dimension
  for (const dim of breakdownDims.slice(0, opts.maxBreakdownDims ?? 2)) {
    const grouped = sumBy(rows, r => r.dimensions?.[dim], metricPaths.filter(([l]) => !l.startsWith('max.')))
    console.log(`  BY ${dim}:`)
    const entries = Object.entries(grouped).sort((a, b) => {
      const av = Object.values(a[1].totals)[0] || 0
      const bv = Object.values(b[1].totals)[0] || 0
      return bv - av
    })
    for (const [k, v] of entries.slice(0, 25)) {
      const parts = Object.entries(v.totals).map(([mk, mv]) => `${mk}=${fmtNum(mv)}`).join(', ')
      console.log(`    ${k}: ${parts}`)
    }
    if (entries.length > 25) console.log(`    ... (${entries.length - 25} more)`)
  }

  // Daily series (only for browser datasets or when <= 35 days)
  if (dateDim && opts.showDaily) {
    const byDay = sumBy(rows, r => r.dimensions?.[dateDim], metricPaths.filter(([l]) => !l.startsWith('max.')))
    console.log('  BY DAY:')
    for (const day of Object.keys(byDay).sort()) {
      const parts = Object.entries(byDay[day].totals).map(([mk, mv]) => `${mk}=${fmtNum(mv)}`).join(', ')
      console.log(`    ${day}: ${parts}`)
    }
  }

  // Hour-of-day pattern for browser datasets (checks if usage is 24/7 idle vs bursty)
  if (opts.showHourly && hourDim) {
    const hFilter = `datetimeHour_geq: "${tsStart}", datetimeHour_leq: "${tsEnd}"`
    const hDim = dimNames.includes('datetimeHour') ? 'datetimeHour' : hourDim
    const hFilterExpr = dimNames.includes('datetimeHour')
      ? hFilter
      : `${hDim}_geq: "${tsStart}", ${hDim}_leq: "${tsEnd}"`
    const hQ = `query($acct: String!) {
      viewer { accounts(filter: { accountTag: $acct }) {
        ${dsName}(limit: 10000, filter: { ${hFilterExpr} }) {
          dimensions { ${hDim} }
          ${selections.join('\n          ')}
        }
      } }
    }`
    try {
      const hData = await gql(hQ, { acct: account })
      const hRows = hData.viewer?.accounts?.[0]?.[dsName] || []
      if (hRows.length) {
        const byHour = sumBy(hRows, r => String(r.dimensions?.[hDim] || '').slice(11, 13), metricPaths.filter(([l]) => !l.startsWith('max.')))
        console.log('  BY UTC HOUR OF DAY (across window):')
        for (const h of Object.keys(byHour).sort()) {
          const parts = Object.entries(byHour[h].totals).map(([mk, mv]) => `${mk}=${fmtNum(mv)}`).join(', ')
          console.log(`    ${h}h: ${parts}`)
        }
      }
    } catch (e) {
      console.log(`  HOURLY QUERY ERROR: ${e.message}`)
    }
  }
}

async function live () {
  for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
    if (!process.env[k]) { console.log(`FAIL: ${k} is not set`); process.exit(1) }
  }
  const days = Math.min(Math.max(Number(process.env.DAYS || 30), 1), 30)
  const account = process.env.CLOUDFLARE_ACCOUNT_ID

  const now = Date.now()
  const endMs = now
  const startMs = now - days * DAY_MS
  const dateEnd = new Date(endMs).toISOString().slice(0, 10)
  const dateStart = new Date(startMs).toISOString().slice(0, 10)
  const tsEnd = new Date(endMs).toISOString()
  const tsStart = new Date(startMs).toISOString()

  console.log(`Window: ${dateStart} to ${dateEnd} (${days} days, ending now UTC)`)

  const root = (await gql('{ __schema { queryType { name } } }')).__schema.queryType.name
  const viewerType = await childType(root, 'viewer')
  const acctType = await childType(viewerType, 'accounts')
  const acctFields = (await fieldsOf(acctType)).map(f => f.name)
  const { browser, durableObjects } = pickDatasets(acctFields)

  console.log(`\nDiscovered Browser Rendering datasets (${browser.length}): ${browser.join(', ') || '(none)'}`)
  console.log(`Discovered Durable Objects datasets (${durableObjects.length}): ${durableObjects.join(', ') || '(none)'}`)

  if (!browser.length) {
    console.log('\nNOTE: No viewer.accounts fields matched /browser|puppeteer/i.')
  }

  for (const ds of browser) {
    await inspectDataset(account, ds, dateStart, dateEnd, tsStart, tsEnd, {
      acctType,
      showDaily: true,
      showHourly: true,
      maxBreakdownDims: 3
    })
  }

  for (const ds of durableObjects) {
    await inspectDataset(account, ds, dateStart, dateEnd, tsStart, tsEnd, {
      acctType,
      showDaily: false,
      showHourly: false,
      maxBreakdownDims: 2
    })
  }

  // Also check if REST endpoint lists currently active Browser Rendering sessions
  console.log('\n## Active Browser Rendering Sessions (REST)')
  try {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/browser-rendering/sessions`, {
      headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` }
    })
    const text = await r.text()
    console.log(`  HTTP ${r.status}: ${text.slice(0, 1000)}`)
  } catch (e) {
    console.log(`  ERROR: ${e.message}`)
  }
}

function selfTest () {
  const assert = (cond, msg) => { if (!cond) throw new Error(`self-test failed: ${msg}`) }
  assert(named({ kind: 'NON_NULL', ofType: { kind: 'LIST', ofType: { kind: 'OBJECT', name: 'Foo' } } }) === 'Foo', 'named unwrap')
  const ds = pickDatasets(['workersInvocationsAdaptive', 'browserIsolationAdaptiveGroups', 'durableObjectsPeriodicGroups', 'browserRenderingSessions'])
  assert(ds.browser.length === 2 && ds.browser.includes('browserRenderingSessions'), 'pickDatasets browser')
  assert(ds.durableObjects.length === 1, 'pickDatasets DO')
  const dims = pickDims(['date', 'datetimeHour', 'scriptName', 'closeReason', 'coloCode'])
  assert(dims.dateDim === 'date', 'dateDim')
  assert(dims.hourDim === 'datetimeHour', 'hourDim')
  assert(dims.breakdownDims.includes('scriptName') && dims.breakdownDims.includes('closeReason'), 'breakdownDims')
  const summed = sumBy(
    [{ d: 'a', sum: { x: 2 } }, { d: 'a', sum: { x: 3 } }, { d: 'b', sum: { x: 10 } }],
    r => r.d,
    [['sum.x', r => r.sum?.x]]
  )
  assert(summed.a.totals['sum.x'] === 5 && summed.b.totals['sum.x'] === 10, 'sumBy')
  console.log('self-test ok')
}

if (process.argv.includes('--self-test')) {
  selfTest()
} else {
  live().catch(e => {
    console.error(`FAIL: ${e.message}`)
    process.exit(1)
  })
}
