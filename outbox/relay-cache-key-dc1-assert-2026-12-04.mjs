#!/usr/bin/env node
// DC1 of docs/CC-CMD-2026-12-04-relayfetch-cache-key.md, as a command: every cache HIT that a relay probe artifact recorded on one of the relay's own routes is the relay's own answer
// (it carries the stamp relayFetch puts on every answer it builds, and `access-control-allow-origin: *`).
//
//   node outbox/relay-cache-key-dc1-assert-2026-12-04.mjs outbox/fd-cors-lifecycle-probe-<stamp>.json
//   exit 0 = every check passed; 1 = a check failed; 64 = usage
//
// The checks (each can fail for exactly one reason):
//   P1 whole look   the artifact says it is complete AND its coverage line reads `checked N of N requests` with the same N twice: a look that missed a request cannot read as a pass
//   P2 saw a HIT    at least one request to the relay's own origin was answered from the cache: zero HITs with zero violations would be a vacuous pass
//   P3 relay's own  every such HIT carries `x-field-proxy` and `access-control-allow-origin: *`
// Requests to other origins (the probe also asks api.football-data.org directly) are not the relay's answers and are not counted as HITs here.
//
// WHAT A PASS DOES NOT SHOW (Rule 91). This is a regression check, not the proof of the fix: at the two edges where the platform's own fill never took the vendor key (SJC and SEA,
// runs 47266337249 and 47268889935) the UNFIXED relay passes it too. The proof is DC3, at the colo that failed (IAD). The last lines print the denominators and the colo(s) read from cf-ray.
import fs from 'node:fs';

const file = process.argv[2];
if (!file || process.argv.length !== 3) { console.error('usage: node outbox/relay-cache-key-dc1-assert-2026-12-04.mjs <outbox/fd-cors-lifecycle-probe-*.json>'); process.exit(64); }
let d;
try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`cannot read ${file}: ${e.message}`); process.exit(64); }
if (!Array.isArray(d.rows) || typeof d.relay !== 'string') { console.error(`${file}: not a relay probe artifact (needs rows[] and relay)`); process.exit(64); }

const own = d.rows.filter((r) => String(r.url).startsWith(d.relay));
const hits = own.filter((r) => r.headers && String(r.headers['cf-cache-status']).toUpperCase() === 'HIT');
const notOwn = hits.filter((r) => !r.headers['x-field-proxy'] || r.headers['access-control-allow-origin'] !== '*');
const cov = /checked (\d+) of (\d+) requests/.exec(String(d.coverage));
const colos = [...new Set(d.rows.map((r) => String((r.headers && r.headers['cf-ray']) || '').split('-').pop()).filter(Boolean))];

const checks = [
  ['P1', 'whole look', d.complete === true && cov !== null && cov[1] === cov[2], `complete=${d.complete}; ${d.coverage}`],
  ['P2', 'saw a HIT', hits.length > 0, `${hits.length} of ${own.length} relay requests were answered from the cache`],
  ['P3', "relay's own", notOwn.length === 0, `${notOwn.length} of ${hits.length} HIT(s) without the relay stamp or with access-control-allow-origin other than *`],
];
for (const [id, name, ok, detail] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}: ${detail}`);
console.log(`coverage: ${d.rows.length} rows (${own.length} to the relay's origin, ${d.rows.length - own.length} to others); ${hits.length} HIT(s); colo(s) read from cf-ray: ${colos.join(', ') || 'none'}`);
process.exit(checks.every((c) => c[2]) ? 0 : 1);
