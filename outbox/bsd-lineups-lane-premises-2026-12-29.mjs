#!/usr/bin/env node
// Rule 100 premises for the lineups cron lane (docs/CC-CMD-2026-12-27-bsd-lineups-capture.md task 2), each with the one command that tries to refute it.
// Reads the relay's own listing route (GET /bsd/r2/list, 1,000 keys a page, no customMetadata) and prints every denominator (Rule 91).
//   node outbox/bsd-lineups-lane-premises-2026-12-29.mjs [RUN_START_ISO RUN_END_ISO]
// P1  A PUT of lineups.json does not move another key's `uploaded`. Refutation: an incidents.json or stats.json `uploaded` that falls INSIDE the runner's write window
//     (run 52470950014 wrote 775 lineups between 07:14 and 07:28 UTC on 2026-12-29). The hourly finalize pass runs at :30, so a key written 07:30-07:31 is the finalize pass, not the runner.
// P2  After the runner, every prefix holds lineups.json for at least 95% of its incidents.json keys (the CC-CMD's done condition 1, read before the lane exists).
// P3  The listing is complete: every page's `truncated`/`cursor` is followed to the end, and the key count equals the sum of the pages.
const BASE = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const [from, to] = process.argv[2] && process.argv[3] ? [Date.parse(process.argv[2]), Date.parse(process.argv[3])] : [Date.parse('2026-12-29T07:13:00Z'), Date.parse('2026-12-29T07:29:59Z')];
const keys = [];
let cursor = null, pages = 0;
do {
  const u = `${BASE}/bsd/r2/list?prefix=bsd/&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
  const r = await fetch(u);
  if (!r.ok) { console.log(`FAIL list page ${pages + 1}: HTTP ${r.status}`); process.exit(1); }
  const j = await r.json();
  keys.push(...j.keys); pages++; cursor = j.truncated ? j.cursor : null;
} while (cursor);
const kind = (k) => (k.endsWith('/lineups.json') ? 'lineups' : k.endsWith('/incidents.json') ? 'incidents' : k.endsWith('/stats.json') ? 'stats' : 'other');
const by = {};
for (const o of keys) {
  const m = /^bsd\/([a-z0-9]+)\//.exec(o.key); const p = m ? m[1] : '?';
  (by[p] ||= { incidents: 0, lineups: 0, stats: 0, other: 0 })[kind(o.key)]++;
}
console.log(`P3 listed ${keys.length} keys in ${pages} pages (every page followed to truncated=false)`);
console.log('P2 per prefix (incidents.json, lineups.json held, share):');
let bad = 0;
for (const [p, c] of Object.entries(by).sort()) {
  if (!c.incidents) continue;
  const share = c.lineups / c.incidents;
  if (share < 0.95) bad++;
  console.log(`   ${p.padEnd(12)} ${String(c.incidents).padStart(5)} ${String(c.lineups).padStart(5)} ${(100 * share).toFixed(1)}%`);
}
console.log(`P2 checked ${Object.values(by).filter((c) => c.incidents).length} of ${Object.keys(by).length} prefixes holding incidents.json; ${bad} below 95%`);
const inWin = (o) => { const t = Date.parse(o.uploaded); return t >= from && t <= to; };
const lin = keys.filter((o) => kind(o.key) === 'lineups');
const written = lin.filter(inWin);
const moved = keys.filter((o) => kind(o.key) !== 'lineups' && inWin(o));
console.log(`P1 window ${new Date(from).toISOString()} .. ${new Date(to).toISOString()}: ${written.length} of ${lin.length} lineups.json keys written in it; non-lineups keys with an uploaded time in it: ${moved.length} of ${keys.length - lin.length}`);
for (const o of moved.slice(0, 5)) console.log(`   in window: ${o.key} ${o.uploaded}`);
console.log(`RESULT ${bad === 0 && moved.length === 0 && written.length > 0 ? 'PASS' : 'FAIL'}: P1 ${moved.length === 0 ? 'held' : 'REFUTED'}, P2 ${bad === 0 ? 'held' : 'REFUTED'}, P3 ${keys.length > 0 ? 'held' : 'REFUTED'}`);
