#!/usr/bin/env node
/**
 * One-off, 2026-12-31: the frozen control of scripts/harness-hang-count.mjs (outbox/harness-hang-count-control-2026-12-31.json, schema v1) gains the score harness's two row fields
 * (`scoreHung`, `scoreWindow`) and becomes schema v2. Owner, 2026-12-31: "Yes, add the flag to the score harness".
 *
 * WHAT IT DOES: for each READ row of the control it re-reads that run's job log from the cache directory given (the logs the first read of the control fetched, one file per job) with the counter's
 * own parseLog, requires that every field the control already holds comes out of the log exactly as stored (k, n, labels, noVerdict, noVerdictLabels, otherHung, image), and adds `scoreHung` (HUNG lines
 * inside the score step's block of that log) and `scoreWindow: 'pre'` (the control predates the score flag commit). The other rows (before the NOTE line, left out) are copied as they are.
 * It also asserts the premise the score reading rests on (CC-CMD, the score harness's section, premise 2): in every read row every HUNG line outside the retired-id step is INSIDE the score block
 * (`scoreHung === otherHung`), so the lines the counter calls the score harness's are all of the lines there are. A row where they differ is a defect and nothing is written.
 * Then it rebuilds the artifact with buildArtifact (summary, reading, coverage) and checks it with checkArtifact. It refuses to write when any stored field disagrees with the log.
 *
 * Usage: node outbox/harness-hang-count-control-backfill-2026-12-31.mjs <cache dir> [--write]       (from the repository root; without --write it prints and writes nothing)
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { parseLog, buildArtifact, checkArtifact, SCHEMA } from '../scripts/harness-hang-count.mjs'

const FILE = 'outbox/harness-hang-count-control-2026-12-31.json'
const cache = process.argv[2]
if (!cache) { console.error('usage: node outbox/harness-hang-count-control-backfill-2026-12-31.mjs <cache dir> [--write]'); process.exit(64) }
const old = JSON.parse(readFileSync(FILE, 'utf8'))
if (old.schema !== 'field.harness-hang-count.v1') { console.error(`${FILE} is schema ${old.schema}, not v1: nothing to backfill`); process.exit(1) }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const bad = []
let withBlock = 0, hungRuns = 0, lines = 0, read = 0, allInBlock = 0
const rows = old.rows.map((r) => {
  if (r.status !== 'read') return r
  read++
  const f = join(cache, `job-${r.job}.log`)
  if (!existsSync(f)) { bad.push(`run ${r.run}: no cached log ${f}`); return r }
  const p = parseLog(readFileSync(f, 'utf8'))
  if (!p.ok) { bad.push(`run ${r.run}: the log is no longer read (${p.reason})`); return r }
  for (const k of ['k', 'n', 'labels', 'noVerdict', 'noVerdictLabels', 'otherHung', 'image']) if (!same(p[k], r[k])) bad.push(`run ${r.run}: ${k} is ${JSON.stringify(r[k])} in the control and ${JSON.stringify(p[k])} in the log`)
  if (!Number.isInteger(p.scoreHung)) { bad.push(`run ${r.run}: the score step block is not in the log exactly once`); return r }
  if (p.scoreHung !== p.otherHung) bad.push(`run ${r.run}: ${p.otherHung} HUNG lines outside the retired-id step, ${p.scoreHung} of them in the score block`); else allInBlock++
  withBlock++; if (p.scoreHung >= 1) hungRuns++; lines += p.scoreHung
  return { ...r, scoreHung: p.scoreHung, scoreWindow: 'pre' }
})
console.log(`control rows: ${old.rows.length}; read ${read}; score block found once in ${withBlock} of ${read} logs; ${hungRuns} of ${withBlock} runs hold a HUNG line there (${lines} lines); every HUNG line outside the retired-id step is inside the score block in ${allInBlock} of ${read} rows; defects: ${bad.length}`)
if (bad.length) { console.log(bad.join('\n')); process.exit(1) }
const art = buildArtifact(rows, { ...old.settings, scoreFlagSha: null })
const defects = checkArtifact(art)
console.log(`schema ${old.schema} -> ${art.schema}; checkArtifact: ${defects.length ? defects.join('; ') : 'nothing wrong'}`)
if (defects.length || art.schema !== SCHEMA) process.exit(1)
// every field the v1 control held is untouched: the rows differ by the two new fields only
const stripped = art.rows.map((r) => { const { scoreHung, scoreWindow, ...rest } = r; return rest })
console.log(`rows byte-identical to the v1 control apart from scoreHung and scoreWindow: ${same(stripped, old.rows)}; settings identical apart from scoreFlagSha: ${same(Object.fromEntries(Object.entries(art.settings).filter(([k]) => k !== 'scoreFlagSha')), old.settings)}`)
if (!same(stripped, old.rows)) process.exit(1)
if (process.argv.includes('--write')) { writeFileSync(FILE, JSON.stringify(art, null, 1) + '\n'); console.log(`wrote ${FILE}`) }
