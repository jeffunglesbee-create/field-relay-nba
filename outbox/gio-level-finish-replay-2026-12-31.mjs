#!/usr/bin/env node
// Read-only. What this checkout's story classifier says about the finished games of the given dates, beside what the deployed relay serves
// for them. For each row of GET /context/date/<date> (every sport) with a finalized_at and an ESPN event id it asks GET /v2/gio/journalism
// (sport = the archive's own label, which is what field-tonight sends for a soccer match; date; event = the ESPN event id) and feeds the
// served score and beatNotebook (the classifier's own two inputs, served unchanged) to classifyStoryShape of src/gio-journalism.js.
//
// A level score decides the label from those two inputs alone: no winner means no upset and no rematch flip, a margin of 0 is no wire to
// wire, and the route passes no period scores. So for a level finish the local answer is the answer the deployed relay will give once this
// checkout is deployed, and a level finish the deployed relay serves today under any label but "Routine hold" or "Quiet crack" would refute
// that reading: the script fails on one. For a decided game the other inputs (drama, upset, flip) are not in the body; all this script
// says about those is that the classifier never gives them the level label.
//
// Usage: node outbox/gio-level-finish-replay-2026-12-31.mjs [--deployed] [--level-only] <YYYY-MM-DD> [<YYYY-MM-DD> ...]
//   --deployed    also require the SERVED label of every level finish to equal the local one (the read after a deploy). Exit 1 otherwise.
//   --level-only  ask only for rows whose stored final score is level (a wide run over many dates without asking for every game).
import { pathToFileURL, fileURLToPath } from 'node:url';
// GIO_JOURNALISM_MODULE names another copy of the module (a broken one, to watch this script fail: Rule 90).
const MOD = process.env.GIO_JOURNALISM_MODULE || fileURLToPath(new URL('../src/gio-journalism.js', import.meta.url));
const { classifyStoryShape } = await import(pathToFileURL(MOD).href);

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const args = process.argv.slice(2);
const deployed = args.includes('--deployed');
const levelOnly = args.includes('--level-only');
const dates = args.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
if (!dates.length) { console.error('give at least one date'); process.exit(2); }

const getJson = async (u) => {
  const res = await fetch(u, { signal: AbortSignal.timeout(40000) });
  return { status: res.status, body: await res.json().catch(() => null) };
};

const out = [];
let slateRows = 0, noEspn = 0, notFinal = 0, notLevel = 0;
for (const d of dates) {
  const ctx = await getJson(`${RELAY}/context/date/${d}`);
  if (ctx.status !== 200) { console.error(`slate ${d}: HTTP ${ctx.status}`); process.exit(1); }
  const g = ctx.body.games;
  const rows = Array.isArray(g) ? g : [...(g?.regular || []), ...(g?.postseason || [])];
  slateRows += rows.length;
  const queue = rows.filter((r) => {
    if (!r.finalized_at) { notFinal++; return false; }
    if (levelOnly && !(r.home_score !== null && r.home_score !== undefined && r.home_score === r.away_score)) { notLevel++; return false; }
    if (!r.espn_event_id) { noEspn++; return false; }
    return true;
  });
  const work = async () => {
    while (queue.length) {
      const r = queue.shift();
      const a = await getJson(`${RELAY}/v2/gio/journalism?sport=${encodeURIComponent(r.sport)}&date=${d}&event=${encodeURIComponent(r.espn_event_id)}`).catch((e) => ({ status: `fetch failed: ${e?.message || e}`, body: null }));
      out.push({ d, row: r, status: a.status, body: a.body });
    }
  };
  await Promise.all([work(), work(), work(), work()]);
}

const ok = out.filter((o) => o.status === 200 && o.body?.schema === 'field.gio.journalism.v1');
const rowsOf = ok.map((o) => {
  const b = o.body;
  const local = classifyStoryShape({ home_score: b.score.home, away_score: b.score.away }, { threads: b.beatNotebook || [] });
  const level = b.score.home !== null && b.score.home === b.score.away;
  return { d: o.d, sport: o.row.sport, match: `${b.home} v ${b.away}`, score: `${b.score.home}-${b.score.away}`, level, served: b.storyShape, local, broken: (b.beatNotebook || []).some((t) => t.verdict === 'broken') };
});
const tally = (rs, f) => JSON.stringify(rs.reduce((m, r) => ((m[f(r)] = (m[f(r)] || 0) + 1), m), {}));
const level = rowsOf.filter((r) => r.level);
const decided = rowsOf.filter((r) => !r.level);

console.log(`requested ${new Date().toISOString()}; dates ${dates.join(', ')}${process.env.GIO_JOURNALISM_MODULE ? '; MODULE OVERRIDDEN (a deliberately broken copy)' : ''}`);
console.log(`checked ${ok.length} of ${slateRows} rows on the slate, every sport (${notFinal} not final, ${levelOnly ? `${notLevel} final and not level (--level-only), ` : ''}${noEspn} ${levelOnly ? 'level ' : ''}with no ESPN id, ${out.length - ok.length} not answered 200)`);
console.log(`by sport: ${tally(rowsOf, (r) => r.sport)}`);
for (const o of out.filter((x) => !ok.includes(x))) console.log(`  NOT 200: ${o.d} ${o.row.sport} ${o.row.home} v ${o.row.away}: ${o.status} ${o.body?.error ?? ''}`);
console.log(`level finishes: ${level.length}; served now ${tally(level, (r) => r.served.label)}; this checkout ${tally(level, (r) => r.local.label)}`);
console.log(`decided games: ${decided.length}; served now ${tally(decided, (r) => r.served.label)}; given the level label by this checkout: ${decided.filter((r) => r.local.key === 'level_finish').length}`);
for (const r of level) console.log(`  ${r.d} ${r.sport.padEnd(17)} ${r.match} ${r.score}: served "${r.served.label}", this checkout "${r.local.label}"${r.broken ? ' (a thread is broken)' : ''}`);

const failures = [];
if (!ok.length) failures.push('no match was checked');
if (out.length !== ok.length) failures.push(`${out.length - ok.length} request(s) were not answered 200`);
for (const r of level) {
  const want = r.broken ? 'quiet_crack' : 'level_finish';
  if (r.local.key !== want) failures.push(`${r.match}: this checkout says ${r.local.key}, the rule says ${want}`);
  if (r.local.label === 'Routine hold') failures.push(`${r.match}: a level finish is still called a routine hold by this checkout`);
  if (deployed && r.served.key !== r.local.key) failures.push(`${r.match}: the deployed relay serves ${r.served.key}, this checkout says ${r.local.key}`);
  // The reading in the header: before the deploy a level finish is served as the default or as a quiet crack, and as nothing else.
  if (!['routine_hold', 'quiet_crack', 'level_finish'].includes(r.served.key)) failures.push(`${r.match}: a level finish is served as ${r.served.key}, which the header says cannot happen`);
  if (r.served.key === 'quiet_crack' && !r.broken) failures.push(`${r.match}: served as a quiet crack with no broken thread in the body`);
}
for (const r of decided) if (r.local.key === 'level_finish' || r.served.key === 'level_finish') failures.push(`${r.match} ${r.score}: a decided game carries the level label`);
console.log(failures.length ? `RESULT: FAIL\n  ${failures.join('\n  ')}` : `RESULT: PASS (${deployed ? 'the deployed relay serves this checkout\'s label for every level finish' : 'local classifier only; the deployed labels are printed, not required'})`);
process.exit(failures.length ? 1 : 0);
