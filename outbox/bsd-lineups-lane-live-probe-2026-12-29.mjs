#!/usr/bin/env node
// Live proof for the lineups cron lane (docs/CC-CMD-2026-12-27-bsd-lineups-capture.md task 2), read from the relay's own listing route.
//   node outbox/bsd-lineups-lane-live-probe-2026-12-29.mjs DEPLOY_ISO
// The listing carries key, size and uploaded only (no customMetadata), so a lineups.json whose `uploaded` is after DEPLOY_ISO was written by the cron lane:
// the runner (bsd-lineups-backfill.yml) wrote its last batch before the deploy, and nothing else writes that key.
// Prints every denominator (Rule 91): keys listed, prefixes checked, matches missing a lineups.json, keys written since the deploy.
//   PASS needs: every page followed; every prefix holding incidents.json at or above 95% (done condition 1, read early: the 48-hour clock has not run);
//   and either at least one lineups.json uploaded since DEPLOY_ISO, or no match with incidents.json older than 2 hours is missing one (nothing for the lane to write).
const BASE = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const since = Date.parse(process.argv[2] || '');
if (!Number.isFinite(since)) { console.log('usage: node outbox/bsd-lineups-lane-live-probe-2026-12-29.mjs DEPLOY_ISO'); process.exit(2); }
const keys = [];
let cursor = null, pages = 0;
do {
  const r = await fetch(`${BASE}/bsd/r2/list?prefix=bsd/&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
  if (!r.ok) { console.log(`FAIL list page ${pages + 1}: HTTP ${r.status}`); process.exit(1); }
  const j = await r.json();
  keys.push(...j.keys); pages++; cursor = j.truncated ? j.cursor : null;
} while (cursor);
const m = /^bsd\/([a-z0-9]+)\/([^/]+)\/(incidents|lineups)\.json$/;
const by = {}, inc = new Map(), lin = new Map();
for (const o of keys) {
  const x = m.exec(o.key); if (!x) continue;
  const [, p, id, kind] = x;
  (by[p] ||= { incidents: 0, lineups: 0 })[kind]++;
  (kind === 'incidents' ? inc : lin).set(`${p}/${id}`, Date.parse(o.uploaded));
}
console.log(`listed ${keys.length} keys in ${pages} pages (every page followed to truncated=false)`);
let bad = 0;
for (const [p, c] of Object.entries(by).sort()) {
  if (!c.incidents) continue;
  const share = (100 * c.lineups) / c.incidents;
  if (share < 95) bad++;
  console.log(`  ${p.padEnd(12)} incidents ${String(c.incidents).padStart(4)}  lineups ${String(c.lineups).padStart(4)}  ${share.toFixed(1)}%`);
}
const prefixes = Object.values(by).filter((c) => c.incidents).length;
console.log(`checked ${prefixes} of ${Object.keys(by).length} prefixes holding incidents.json; ${bad} below 95%`);
const now = Date.now();
const missing = [...inc].filter(([k]) => !lin.has(k));
const missingOld = missing.filter(([, t]) => now - t > 2 * 3600 * 1000);
const written = [...lin].filter(([, t]) => t > since);
console.log(`matches with incidents.json and no lineups.json: ${missing.length} of ${inc.size} (${missingOld.length} older than 2 hours)`);
console.log(`lineups.json written after ${process.argv[2]}: ${written.length} of ${lin.size}${written.length ? `  e.g. ${written.slice(0, 5).map(([k, t]) => `${k}@${new Date(t).toISOString().slice(11, 19)}`).join(' ')}` : ''}`);
const ok = bad === 0 && (written.length >= 1 || missingOld.length === 0);
console.log(`RESULT ${ok ? 'PASS' : 'FAIL'}: coverage ${bad === 0 ? 'held' : 'REFUTED'} on ${prefixes} prefixes; written-since-deploy ${written.length}; missing-and-old ${missingOld.length}`);
process.exit(ok ? 0 : 1);
