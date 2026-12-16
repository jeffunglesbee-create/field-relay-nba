#!/usr/bin/env node
/**
 * mutate-bsd-unavailable-values-probe.mjs: the self-test of scripts/bsd-unavailable-values-probe.mjs has to be able to fail (Rule 90).
 *
 * Each mutation breaks one thing the probe asserts, in a copy of the script, and runs that copy's `--self-test`. The mutation counts as CAUGHT only if the
 * self-test exits non-zero. Every anchor must occur exactly once in the source and the mutation must change it: a mutation that did not apply would report the
 * clean script's pass as a miss, and this script stops on it instead (Rule 90's corollary).
 *
 *   node scripts/mutate-bsd-unavailable-values-probe.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'bsd-unavailable-values-probe.mjs');
const source = fs.readFileSync(SRC, 'utf8');

// [name, anchor, replacement]
const mutations = [
  // days and states
  ['dayList: the last day is left out', 'for (let d = -back; d <= fwd; d++)', 'for (let d = -back; d < fwd; d++)'],
  ['dayList: the days back are left out', 'for (let d = -back; d <= fwd; d++)', 'for (let d = 0; d <= fwd; d++)'],
  ['stateOf: notstarted is called finished', "s === 'notstarted' ? 'pre-match'", "s === 'notstarted' ? 'finished'"],
  ['stateOf: any other status is mapped to one word', "`other:${s || 'no-status'}`", "'other'"],
  // the sample
  ['pickSample: an id listed twice is counted twice', 'if (id == null || seen.has(id)) continue', 'if (id == null) continue'],
  ['pickSample: only the first league is read', 'const queues = [...byLeague.values()]', 'const queues = [...byLeague.values()].slice(0, 1)'],
  ['pickSample: the finished quota is the pre-match one', 'roundRobinByLeague(groups.finished, fin)', 'roundRobinByLeague(groups.finished, pre)'],
  ['pickSample: the available count is the sampled one', "available: { 'pre-match': groups['pre-match'].length, finished: groups.finished.length, other: groups.other.length },", "available: { 'pre-match': Math.min(pre, groups['pre-match'].length), finished: Math.min(fin, groups.finished.length), other: Math.min(other, groups.other.length) },"],
  // the tally
  ['label: an absent key is called null', "if (!Object.prototype.hasOwnProperty.call(obj, key)) return '<absent>'", "if (!Object.prototype.hasOwnProperty.call(obj, key)) return '<null>'"],
  ['label: null is called empty', "if (v === null) return '<null>'", "if (v === null) return '<empty>'"],
  ['label: a non-string is tallied as itself', 'if (typeof v !== \'string\') return `<${typeof v}>`', "if (typeof v !== 'string') return String(v)"],
  ['label: an empty string is tallied as itself', "  if (v.trim() === '') return '<empty>'\n", ''],
  ['label: a long value is not cut', 'return v.length > maxLen ? `${v.slice(0, maxLen)}...` : v', 'return v'],
  ['tally: the status is counted from the reason', 'bump(status, s)', 'bump(status, why)'],
  ['tally: the reason is counted from the status', 'bump(reason, why)', 'bump(reason, s)'],
  ['tally: the pair is the status alone', 'bump(pairs, `${s} | ${why}`)', 'bump(pairs, s)'],
  ['tally: entries are not counted', '        n++\n        const s = label', '        const s = label'],
  ['tally: a side that is not a list is tallied as empty', 'if (!Array.isArray(list)) { malformed++; continue }', 'if (!Array.isArray(list)) { continue }'],
  ['tally: a missing container is not counted', 'else { noContainer++; continue }', 'else { continue }'],
  ['tally: an array-shaped container is ignored', "if (Array.isArray(up)) lists = [['(array)', up]]", "if (false) lists = [['(array)', up]]"],
  ['tally: the by-state entry count is dropped', '    entries += n\n    bs.entries += n\n', '    entries += n\n'],
  ['tally: events with entries are not counted by state', 'if (n) { withEntries++; bs.events_with_entries++ }', 'if (n) { withEntries++ }'],
  ['topOf: the commonest value is listed last', 'b[1] - a[1] ||', 'a[1] - b[1] ||'],
  ['topOf: the values not listed are not counted', 'rest.reduce((a, [, c]) => a + c, 0)', '0'],
  ['note: no entry is reported as a tally', '    note: entries === 0\n', '    note: entries === -1\n'],
  // the run
  ['live: a plan over the budget is made', 'if (planned > budget) throw', 'if (planned > budget + 1000) throw'],
  ['live: the lineups are read from the detail path', '`/api/v2/events/${s.id}/lineups/`', '`/api/v2/events/${s.id}/`'],
  ['live: the negative control asks for a real event', "'/api/v2/events/999999999/lineups/'", "'/api/v2/events/101/lineups/'"],
  ['live: the negative control is not checked', 'if (neg.status === 200)', 'if (false)'],
  ['live: the positive control is not checked', "if (!perEvent.some((e) => e.status === 200 && e.aboutThisEvent))", 'if (false)'],
  ['live: any answer is about the event asked', 'String(r.body.event_id) === String(s.id)', 'true'],
  ['live: an answer about another event is not reported', 'if (aboutOther > 0)', 'if (false)'],
  ['live: an empty sample is not a failure', 'if (sample.length === 0)', 'if (false)'],
  ['live: a requirement of players is not enforced', 'if (requirePlayers && values.entries_total === 0)', 'if (false)'],
  ['live: a list that does not answer is not reported', 'else failures.push(`the events list for', 'else void (`the events list for'],
  ['live: a player name is written to the artifact', 'rateHeaders: client.rate,', 'rateHeaders: client.rate, leaked: reads,'],
  ['live: the old reason rate is run over nothing', 'reason_rate_all_states: reasonRate(reads.map((r) => r.body)),', 'reason_rate_all_states: reasonRate([]),'],
  ['coverage: the calls are printed without the budget', 'calls made ${client.calls} of the budget ${budget}', 'calls made ${client.calls}'],
  ['coverage: the pre-match denominator is dropped', " of ${available['pre-match']},", ','],
  ['coverage: the answered denominator is dropped', 'lineups answered 200 for ${reads.length} of ${sample.length};', 'lineups answered 200 for ${reads.length};'],
  ['exitCode: a failed run exits 0', 'export const exitCode = (o) => (o.failures.length ? 1 : 0)', 'export const exitCode = (o) => 0'],
  ['intArg: any number is accepted', 'if (!Number.isInteger(n) || n < 0 || n > 100) throw new Error', 'if (false) throw new Error'],
];

const withRealImports = (text) => {
  let out = text;
  for (const f of ['bsd-gio-fields-probe.mjs', 'bsd-lineups-probe.mjs']) {
    const from = `from './${f}'`;
    if (out.split(from).length - 1 !== 1) { console.error(`IMPORT NOT FOUND ONCE: ${from}`); process.exit(2); }
    out = out.replace(from, () => `from '${pathToFileURL(path.join(here, f)).href}'`);
  }
  return out;
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-bsd-unavail-'));
let caught = 0;
const missed = [];
try {
  for (const [name, anchor, replacement] of mutations) {
    const hits = source.split(anchor).length - 1;
    if (hits !== 1) {
      console.error(`ANCHOR NOT UNIQUE (${hits} matches): ${name}`);
      process.exit(2);
    }
    const mutated = source.replace(anchor, () => replacement);
    if (mutated === source) {
      console.error(`MUTATION DID NOT APPLY: ${name}`);
      process.exit(2);
    }
    // The copy lives in a temp directory, not beside the real scripts; its two relative imports are pointed at the real files by absolute URL.
    const file = path.join(dir, 'm.mjs');
    fs.writeFileSync(file, withRealImports(mutated));
    const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 120000 });
    const isCaught = r.status !== 0;
    if (isCaught) caught++;
    else missed.push(name);
    console.log(`${isCaught ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log(`${caught} of ${mutations.length} mutations caught`);
if (missed.length) {
  console.error(`NOT CAUGHT: ${missed.join('; ')}`);
  process.exit(1);
}
