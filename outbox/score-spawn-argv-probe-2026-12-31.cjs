#!/usr/bin/env node
/**
 * Evidence, 2026-12-31 (owner: "Yes, add the flag to the score harness"), that `--no-concurrent-sparkplug` is on EVERY child that scripts/check-score-claims.mjs --mutate starts, with the denominator.
 *
 * It replaces a first attempt that sampled `ps | grep no-concurrent-sparkplug` once a second: that sampler could only ever list a process that carried the flag, so it could not show one that did not,
 * and it did not say how many children it saw (review wf_573aa909-f1c, finding F2 of the pin reviewer and F10 of the honesty reviewer).
 *
 * TWO MODES, one file.
 *   record:    node --require ./outbox/score-spawn-argv-probe-2026-12-31.cjs scripts/check-score-claims.mjs --mutate        with SCORE_SPAWN_LOG=<file> in the environment.
 *              The preload wraps spawn, spawnSync, execFile, execFileSync, fork, exec and execSync of node:child_process BEFORE the harness (an ES module) imports them, and appends one JSON line per call
 *              (the function, the file, the argument list) to the log. It is loaded by this process only (not by NODE_OPTIONS, which the flag would be refused in: exit 9), so the children it starts log nothing.
 *   summarise: node outbox/score-spawn-argv-probe-2026-12-31.cjs --summarise <log> <expected children>
 *              prints how many calls were logged, how many started check-score-claims.mjs, how many of those had `--no-concurrent-sparkplug` as the argument BEFORE the script path (the only place the
 *              flag does anything), how many had it AFTER or not at all, and the distinct argument shapes. Exit 1 when the children are not all flagged first, or are not the expected number
 *              (a harness that started fewer children than it has mutants, or none, cannot pass).
 *
 * NOT COVERED (Rule 91): a child started some other way than the seven functions above (a worker thread, a native addon); the hang itself (this shows the flag is on the argv, not what it does in the child);
 * the runner (this ran here, on Node 22.24.0 and 24.24.0; the runner's Node is the one the retired-id children already run the flag on, 24.24.0).
 */
'use strict'
const fs = require('node:fs')

if (process.argv.includes('--summarise')) {
  const i = process.argv.indexOf('--summarise')
  const log = process.argv[i + 1], expected = Number(process.argv[i + 2])
  if (!log || !Number.isInteger(expected) || expected < 1) { console.error('usage: node outbox/score-spawn-argv-probe-2026-12-31.cjs --summarise <log> <expected children>'); process.exit(64) }
  const calls = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  const isScript = (a) => typeof a === 'string' && /(^|\/)check-score-claims\.mjs$/.test(a)
  const children = calls.filter((c) => (c.args || []).some(isScript))
  const first = children.filter((c) => { const k = c.args.findIndex(isScript); return k > 0 && c.args.slice(0, k).includes('--no-concurrent-sparkplug') })
  const after = children.filter((c) => { const k = c.args.findIndex(isScript); return c.args.slice(k + 1).includes('--no-concurrent-sparkplug') })
  const shapes = new Map()
  for (const c of children) { const s = JSON.stringify([c.name, ...c.args.map((a) => (isScript(a) ? '<check-score-claims.mjs>' : a))]); shapes.set(s, (shapes.get(s) || 0) + 1) }
  console.log(`calls to child_process logged: ${calls.length}; of them, starting scripts/check-score-claims.mjs: ${children.length} (expected ${expected})`)
  console.log(`with --no-concurrent-sparkplug BEFORE the script path: ${first.length} of ${children.length}; AFTER the script path (an argument of the script, it does nothing): ${after.length}; without it: ${children.length - first.length - after.length}`)
  for (const [s, n] of shapes) console.log(`  x${n}  ${s}`)
  const ok = children.length === expected && first.length === children.length
  console.log(ok ? `RESULT: ${first.length} of ${children.length} children carry the flag first` : `RESULT: NOT every child carries the flag first (${first.length} of ${children.length}; expected ${expected} children)`)
  process.exit(ok ? 0 : 1)
}

const out = process.env.SCORE_SPAWN_LOG
if (out) {
  const cp = require('node:child_process')
  const log = (name, file, args) => { try { fs.appendFileSync(out, JSON.stringify({ name, file: String(file), args: Array.isArray(args) ? args.map(String) : [] }) + '\n') } catch (e) { /* a log that cannot be written must not stop the harness: the summary then counts fewer children than expected and fails */ } }
  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync', 'fork']) {
    const orig = cp[name]
    cp[name] = function (file, args, ...rest) { log(name, file, Array.isArray(args) ? args : []); return orig.apply(this, arguments) }
  }
  for (const name of ['exec', 'execSync']) {
    const orig = cp[name]
    cp[name] = function (command, ...rest) { log(name, command, String(command).split(/\s+/)); return orig.apply(this, arguments) }
  }
}
