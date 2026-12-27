#!/usr/bin/env node
// What buildBSDHistoryContext reads from R2 and what it writes into the brief (CC-CMD-2026-12-12-context-assembler-shotmap-json-read.md, Task 2). The REAL function is cut
// out of src/context-assembler.js and run against a stub D1 (the prior World Cup rows) and a recording R2. Nothing is reimplemented here, so a change to the function is
// a change to what this reads.
//
// The section table runs the function for sport 'wc26' only (`bsd_history`, sports: ['wc26']), the rows come from wc_results, and every key it builds is under
// bsd/wc26/. Per prior match it reads exactly two keys, stats.json and incidents.json: BSD's /momentum/ answers 404 (momentum.json was never written; the read was removed
// 2026-12-11) and nothing in the code or the history writes shotmap.json (the read was removed under that CC-CMD). A restored read of either key goes red here, on the key
// list and, when the object exists, on the text of the brief.
//
//   node scripts/check-bsd-history-context.mjs [--source src/context-assembler.js] [--fail-fast]
// mutate-bsd-history-context.mjs aims --source at broken copies and requires this check to go red.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const FAIL_FAST = argv.includes('--fail-fast');
const flag = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : dflt; };
const SOURCE = path.resolve(flag('--source', 'src/context-assembler.js'));
const src = fs.readFileSync(SOURCE, 'utf8');

let n = 0, bad = 0;
const stable = (v) => JSON.stringify(v);
const eq = (label, got, want) => {
  n++;
  if (stable(got) !== stable(want)) { bad++; console.log(`FAIL  ${label}\n        got  ${stable(got)}\n        want ${stable(want)}`); if (FAIL_FAST) { console.log(`${bad} of ${n} FAILED`); process.exit(1); } }
};

// ---- cut the real function out of the assembler
function grab(startMarker, endMarker) {
  const i = src.indexOf(startMarker);
  if (i < 0) { console.log(`FAIL  marker not found in ${SOURCE}: ${startMarker}`); process.exit(1); }
  if (src.indexOf(startMarker, i + 1) >= 0) { console.log(`FAIL  marker found twice in ${SOURCE}: ${startMarker}`); process.exit(1); }
  const j = src.indexOf(endMarker, i);
  if (j < 0) { console.log(`FAIL  end marker not found after: ${startMarker}`); process.exit(1); }
  return src.slice(i, j + endMarker.length);
}
// the function's closing brace is the first line that starts with '}' after its head (every inner brace is indented)
const code = grab('async function buildBSDHistoryContext(env, game) {', '\n}\n');
// the two readers the function takes from src/shot-figures.js, the real ones
const { countShotmap, pastMatchShots } = await import(new URL('../src/shot-figures.js', import.meta.url).href);
const build = new Function('countShotmap', 'pastMatchShots', `${code}\nreturn buildBSDHistoryContext;`);
const run = build(countShotmap, pastMatchShots);

// ---- a stub environment: D1 answers with the scripted prior rows, R2 answers from a store and records every key asked for
function stub(rows, store) {
  const keys = [], sqls = [];
  const env = {
    WC2026_DB: { prepare(sql) { sqls.push(sql); return { bind: () => ({ all: async () => ({ results: rows }) }) }; } },
    FIELD_DATA: { async get(key) { keys.push(key); return key in store ? { json: async () => store[key] } : null; } },
  };
  return { env, keys, sqls };
}
const row = (id, home, away, hs, as, date) => ({ home, away, home_score: hs, away_score: as, match_date: date, bsd_event_id: id });
const game = { sport: 'wc26', home: { name: 'Brazil' }, away: { name: 'Germany' } };
const HEAD = '\n\n[BSD HISTORY]\nPrior WC match data:\n';
const K = (id) => [`bsd/wc26/${id}/stats.json`, `bsd/wc26/${id}/incidents.json`];

// match 7001: a full stats.json (3 shots, home 0.75 / away 0.25 xG, two on target; momentum peak -35 at 50; passes 300 v 100; 16 fouls, 8 clearances)
const full = {
  shotmap: [{ home: true, xg: 0.5, type: 'goal', xgot: 0.4 }, { home: false, xg: 0.25, type: 'miss', xgot: 0 }, { home: true, xg: 0.25, type: 'save', xgot: 0.3 }],
  momentum: [{ m: 10, v: 20 }, { m: 50, v: -35 }, { m: 70, v: 10 }],
  stats: { home: { passes: 300, fouls: 10, clearances: 5 }, away: { passes: 100, fouls: 6, clearances: 3 } },
};
// match 7002: a stats.json that has nothing to say (empty shotmap, no momentum, no passes)
const bare = { shotmap: [], stats: { home: { passes: 0 }, away: { passes: 0 } } };
// a shotmap.json object, which nothing writes: if the function still read it, the brief would carry its shots
const orphan = { shots: [{ xg: 0.6, on_target: true }, { xg: 0.2, on_target: false }] };

// ---- 1. a match with a full stats.json: the line is built from stats.json alone, and exactly two keys are read
{
  const s = stub([row(7001, 'Brazil', 'Germany', 2, 1, '2026-06-20')], { 'bsd/wc26/7001/stats.json': full });
  const out = await run(s.env, game);
  eq("a prior match with a full stats.json: xG by side, momentum peak, possession and fouls all come from stats.json, and 3 shots are no news", out,
    `${HEAD}  2026-06-20: Brazil vs Germany (2-1) | xG h0.75 a0.25 | peak -35 at 50' | poss 75-25 | 16 fouls, 8 clears`);
  eq('it reads stats.json and incidents.json and nothing else (no shotmap.json, no momentum.json)', s.keys, K(7001));
}
// ---- 1b. the side with the shots lost that match: the counts are given, home-away, own goals and shootout kicks left out
{
  const kick = (home, type, extra = {}) => ({ home, type, xg: 0.1, ...extra });
  const lopsided = { shotmap: [...Array.from({ length: 12 }, (_, i) => kick(true, i < 3 ? 'save' : 'miss')), kick(false, 'goal'), kick(false, 'miss'),
    kick(false, 'goal', { gtype: 'own' }), kick(false, 'goal', { sit: 'shootout' })] };
  const s = stub([row(7005, 'Brazil', 'Peru', 0, 1, '2026-06-19')], { 'bsd/wc26/7005/stats.json': lopsided });
  const out = await run(s.env, game);
  eq('a prior match whose shots disagreed with its score carries them', out, `${HEAD}  2026-06-19: Brazil vs Peru (0-1) | shots 12-2, on target 3-1, xG h1.20 a0.20`);
}
// ---- 2. a match whose stats.json has an empty shotmap: no shot summary, and NO read of shotmap.json (the removed club fallback)
{
  const s = stub([row(7002, 'Brazil', 'Spain', 1, 1, '2026-06-21')], { 'bsd/wc26/7002/stats.json': bare });
  const out = await run(s.env, game);
  eq('a prior match whose stats.json has an empty shotmap carries no shot summary', out, `${HEAD}  2026-06-21: Brazil vs Spain (1-1)`);
  eq('it reads stats.json and incidents.json and nothing else: an empty shotmap is not a reason to look for another file', s.keys, K(7002));
}
// ---- 3. a match with no stats.json at all
{
  const s = stub([row(7003, 'Brazil', 'Japan', 0, 0, '2026-06-22')], {});
  const out = await run(s.env, game);
  eq('a prior match with no stats.json is a score line and nothing more', out, `${HEAD}  2026-06-22: Brazil vs Japan (0-0)`);
  eq('it asks for stats.json and incidents.json only', s.keys, K(7003));
}
// ---- 4. an orphan shotmap.json exists in R2: the brief must not carry it (the read is gone, so an object there is never looked at)
{
  const s = stub([row(7004, 'Brazil', 'Chile', 3, 0, '2026-06-23')], { 'bsd/wc26/7004/stats.json': bare, 'bsd/wc26/7004/shotmap.json': orphan, 'bsd/wc26/7004/momentum.json': [{ minute: 5, value: 90 }] });
  const out = await run(s.env, game);
  eq('a shotmap.json or momentum.json object sitting in R2 is never read into the brief', out, `${HEAD}  2026-06-23: Brazil vs Chile (3-0)`);
  eq('and neither key is requested', s.keys, K(7004));
}
// ---- 5. several prior matches: the same two keys each, in row order
{
  const s = stub([row(7001, 'Brazil', 'Germany', 2, 1, '2026-06-20'), row(7002, 'Spain', 'Germany', 1, 1, '2026-06-21')], { 'bsd/wc26/7001/stats.json': full, 'bsd/wc26/7002/stats.json': bare });
  const out = await run(s.env, game);
  eq('two prior matches: one line each, and the team label follows the side that is in this fixture', out.split('\n').slice(4).map((l) => l.slice(0, 40)), ['  2026-06-20: Brazil vs Germany (2-1) | ', '  2026-06-21: Germany vs Spain (1-1)']);
  eq('four reads for two matches: stats and incidents for each, in order', s.keys, [...K(7001), ...K(7002)]);
}
// ---- 6. the function does not run for a sport it is not meant for, and does not run without its bindings
{
  const s = stub([row(7001, 'Brazil', 'Germany', 2, 1, '2026-06-20')], { 'bsd/wc26/7001/stats.json': full });
  eq("a club match ('epl') returns nothing, reads no R2 key and asks D1 nothing", [await run(s.env, { ...game, sport: 'epl' }), s.keys.length, s.sqls.length], ['', 0, 0]);
  eq('no prior rows: nothing, and no R2 key is read', await (async () => { const t = stub([], {}); return [await run(t.env, game), t.keys.length]; })(), ['', 0]);
  eq('no R2 binding: nothing, and D1 is not asked', await (async () => { const t = stub([row(7001, 'Brazil', 'Germany', 2, 1, '2026-06-20')], {}); return [await run({ WC2026_DB: t.env.WC2026_DB }, game), t.sqls.length]; })(), ['', 0]);
}
// ---- 7. the source text, for what the stub cannot reach: a read on a branch no scenario enters, and the section table's sports filter
eq('no template-literal key in the function ends in shotmap.json or momentum.json (the comments name the files by design; only a built key counts)', [...code.matchAll(/`[^`]*\/(shotmap|momentum)\.json`/g)].map((m) => m[0]), []);
eq("the section table runs this builder for the World Cup only (a club match cannot reach a function whose every key is under bsd/wc26/)",
  [...src.matchAll(/id: 'bsd_history'[^}]*?sports: \[([^\]]*)\]/g)].map((m) => m[1].replace(/\s/g, '')), ["'wc26'"]);

console.log(`\ncoverage: the real function run over 4 prior-match shapes (full stats, empty shotmap, no stats, orphan objects in R2), 2 prior matches at once, and 3 refusals; the section table's sports filter and the keys built in branches no scenario enters are read as text, not run`);
console.log(bad === 0 ? `ok ${n} assertions` : `${bad} of ${n} FAILED`);
process.exit(bad === 0 ? 0 : 1);
