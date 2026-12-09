#!/usr/bin/env node
// What the /nba-stats proxy may serve, and that it stores nothing, kept as a decision and not as a comment.
//
// ADR-003 (2026-06-01, Drive 1XUPoayJUTh2Ki_DYXgw8uOAYZoGtpDt2c7510vGq64w) accepted stats.nba.com for /leagueLeaders and
// set a scope limit: "no D1, no R2, no KV persistence of NBA data". A 2026-06-10 extension added four paths under the code
// comment "ADR-003 Rule 45 extension approved June 10 2026"; the 2026-11-26 precedents search found no record of how it was
// approved (outbox/precedents-source-clearance-2026-11-26.md). ADR-006 (2026-12-09, the owner's reply "NBA stats,
// accept the risk.", outbox/ADR-006-nba-stats-player-averages-2026-12-09.md) adds one more, /leaguedashplayerstats, served
// through relayFetch's time-limited cache and nowhere else. /leaguedashlineups stays out: nothing reads a 5-man lineup, and
// reading one needs its own join probe and its own decision.
//
// The comment above NBA_STATS_ALLOWED_PATHS in src/index.js says not to broaden it without a Rule 45 review. A comment is
// not a gate. This is one. It guards WIDENING and never blocks a removal: ADR-003's default response to a re-evaluation
// trigger is a fast flip to disabled, so taking a path off the list (and its entry off the lifetime table) deploys with
// this check still green, with nothing here to edit. Putting one on needs its decision record and an entry in DECLARED first.
// It fails when:
//   1. a path is on NBA_STATS_ALLOWED_PATHS that DECLARED below does not hold, or is listed twice;
//   2. a path on the list is refused, with a query string or without;
//   3. a spelling of a listed path that is not itself a listed path is allowed (a prefix match, a case fold, a trailing slash);
//   4. a path in NOT_ALLOWED, or a declared path that is not on the list, is allowed;
//   5. a path's cache lifetime is not the declared one, or a path has a lifetime of its own that is not declared (a lifetime
//      bounds the upstream requests, so it is part of the decision), or nbaStatsTtl does not return what the table holds;
//   6. the /nba-stats route does not hand relayFetch the per-path lifetime;
//   7. the /nba-stats route block reads a binding, a cache or a waitUntil of its own (a stored copy would be written there);
//   8. a player-level path is named in another file under src/, workers/, scripts/ or .github/, or in src/index.js anywhere
//      but the list and the lifetime table (a second reader is a second route, and a stored copy is a snapshot).
//
// Not checked (Rule 91): relayFetch itself (src/cache-helpers.js), which every proxy shares and which writes only to the Workers
// Cache API; and the readers of stats.nba.com that name another path (src/nba-clutch-r2.js writes team clutch rows to R2, and
// whether ADR-003's no-R2 limit was assessed against that is not recorded: outbox/precedents-source-clearance-2026-11-26.md).
//
//   node scripts/check-nba-stats-scope.mjs [--index <file>]
//   --index reads another copy of src/index.js (the text before a change, to see this go red on it).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const HERE = fileURLToPath(import.meta.url);
const ROOT = join(HERE, '..', '..');

const NO_RECORD = 'the extension of 2026-06-10, no record of its approval found by outbox/precedents-source-clearance-2026-11-26.md';
export const DECLARED = [
  { path: '/leagueLeaders',                label: 'ADR-003, 2026-06-01' },
  { path: '/leaguedashteamclutch',         label: NO_RECORD },
  { path: '/leaguedashteamstats',          label: NO_RECORD },
  { path: '/teamdashboardbygeneralsplits', label: NO_RECORD },
  { path: '/leaguedashplayerclutch',       label: NO_RECORD },
  { path: '/leaguedashplayerstats',        label: 'ADR-006, 2026-12-09, "NBA stats, accept the risk."' },
];
// A path whose cache lifetime is not NBA_STATS_CACHE_TTL.
export const TTL_DECLARED = [{ path: '/leaguedashplayerstats', seconds: 21600 }];
// Paths that are asked about and refused on purpose.
export const NOT_ALLOWED = ['/leaguedashlineups'];
// The player-level paths no other file may name.
const GUARDED = /leaguedashplayerstats|leaguedashlineups/i;

const PIECES = [
  ['NBA_STATS_CACHE_TTL',     /const NBA_STATS_CACHE_TTL\s*=\s*\d+;/],
  ['NBA_STATS_ALLOWED_PATHS', /const NBA_STATS_ALLOWED_PATHS = \[[\s\S]*?\n\];/],
  ['NBA_STATS_TTL_BY_PATH',   /const NBA_STATS_TTL_BY_PATH = [^\n]*;/],
  ['nbaStatsTtl',             /function nbaStatsTtl\(path\) \{[\s\S]*?\n\}/],
  ['nbaStatsAllowed',         /function nbaStatsAllowed\(path\) \{[\s\S]*?\n\}/],
];
const ROUTE = /if \(pathname\.startsWith\('\/nba-stats'\)\) \{[\s\S]*?\n {8}\}\n/;
const ROUTE_RETURN = "return relayFetch(upstream, NBA_STATS_HEADERS, nbaStatsTtl(nbaStatsPath), 'nba-stats', ctx);";
const ROUTE_FORBIDDEN = /\b(env|caches|waitUntil|FIELD_DATA|ARCHIVE_DB|WC2026_DB|PUSH_SUBS|FIELD_JOURNALISM|MCP_OAUTH)\b|\.put\(|\.prepare\(|\.batch\(/g;

const SKIP = new Set(['src/index.js', 'scripts/check-nba-stats-scope.mjs', 'scripts/mutate-nba-stats-scope.mjs']);
const TEXT_EXT = /\.(js|mjs|cjs|ts|yml|yaml|json|sh|py)$/;

export function readOthers(root = ROOT) {
  const out = [];
  const walk = (dir) => {
    let names = [];
    try { names = readdirSync(dir); } catch (e) { return; }
    for (const n of names) {
      if (n === 'node_modules' || n === '.git') continue;
      const p = join(dir, n);
      let st = null;
      try { st = statSync(p); } catch (e) { continue; }
      if (st.isDirectory()) { walk(p); continue; }
      if (!TEXT_EXT.test(n)) continue;
      const rel = relative(root, p).split(sep).join('/');
      if (!SKIP.has(rel)) out.push({ path: rel, text: readFileSync(p, 'utf8') });
    }
  };
  for (const d of ['src', 'workers', 'scripts', '.github']) walk(join(root, d));
  return out;
}

// The real definitions, run: reading them is a simulation of running them.
function evaluate(index) {
  const missing = [];
  let code = '';
  for (const [name, re] of PIECES) {
    const m = index.match(re);
    if (m) code += `${m[0]}\n`; else missing.push(name);
  }
  if (missing.length) return { problem: `cannot find in src/index.js: ${missing.join(', ')}` };
  const ctx = vm.createContext({});
  try { vm.runInContext(code, ctx, { timeout: 2000 }); } catch (e) {
    return { problem: `the extracted definitions do not run: ${e && e.message ? e.message : e}` };
  }
  return { call: (src) => vm.runInContext(src, ctx, { timeout: 2000 }) };
}

const q = (s) => JSON.stringify(s);
const spellings = (p) => [`${p}X`, p.slice(0, -1), p.toUpperCase(), p.toLowerCase(), `${p}/`, `/${p}`, `/x/..${p}`];

export function scan({ index, others }) {
  const results = [];
  const add = (id, name, problems) => results.push({ id, name, problems });
  const ev = evaluate(index);
  const want = DECLARED.map((d) => d.path);
  const probes = { allowed: 0, refused: 0, lifetimes: 0 };

  const needEval = (id, name, fn) => add(id, name, ev.problem ? [ev.problem] : fn(ev.call));
  const listOf = (call) => call('Array.from(NBA_STATS_ALLOWED_PATHS)');
  const tableOf = (call) => JSON.parse(call('JSON.stringify(Array.from(NBA_STATS_TTL_BY_PATH.entries()))'));

  needEval(1, 'the allow-list holds only declared paths, each once', (call) => {
    const list = listOf(call);
    const p = [];
    const extra = list.filter((x) => !want.includes(x));
    const twice = list.filter((x, i) => list.indexOf(x) !== i);
    if (extra.length) p.push(`allowed with no declaration: ${extra.join(', ')} (a new path needs its decision record, and an entry in DECLARED beside it)`);
    if (twice.length) p.push(`listed twice: ${[...new Set(twice)].join(', ')}`);
    return p;
  });

  needEval(2, 'every path on the allow-list is allowed, with a query string and without', (call) => {
    const refused = [];
    for (const path of listOf(call)) {
      for (const s of [path, `${path}?Season=2026-27&PerMode=PerGame`]) {
        probes.allowed += 1;
        if (call(`nbaStatsAllowed(${q(s)})`) !== true) refused.push(s);
      }
    }
    return refused.length ? [`refused: ${refused.join(', ')}`] : [];
  });

  needEval(3, 'a spelling of a listed path that is not itself listed is refused', (call) => {
    const list = listOf(call);
    const allowed = [];
    for (const path of list) {
      for (const s of spellings(path)) {
        if (list.includes(s) || want.includes(s)) continue;
        probes.refused += 1;
        if (call(`nbaStatsAllowed(${q(s)})`) !== false) allowed.push(s);
      }
    }
    return allowed.length ? [`allowed: ${allowed.join(', ')}`] : [];
  });

  needEval(4, `${NOT_ALLOWED.join(', ')} and every declared path that is not on the list are refused, with a query string and without`, (call) => {
    const list = listOf(call);
    const allowed = [];
    for (const path of [...NOT_ALLOWED, ...want.filter((x) => !list.includes(x))]) {
      for (const s of [path, `${path}?Season=2026-27`]) {
        probes.refused += 1;
        if (call(`nbaStatsAllowed(${q(s)})`) !== false) allowed.push(s);
      }
    }
    return allowed.length ? [`allowed: ${allowed.join(', ')} (ADR-006: no reader of a 5-man lineup exists; it needs its own join probe and decision)`] : [];
  });

  needEval(5, 'each path has the declared cache lifetime, and nbaStatsTtl returns what the table holds', (call) => {
    const p = [];
    const dflt = call('NBA_STATS_CACHE_TTL');
    const own = new Map(TTL_DECLARED.map((t) => [t.path, t.seconds]));
    const table = tableOf(call);
    const held = new Map(table);
    for (const [path, seconds] of table) {
      if (!own.has(path)) p.push(`${path} has a lifetime of its own (${seconds}) with no declaration`);
      else if (seconds !== own.get(path)) p.push(`${path}: the table holds ${seconds}, declared ${own.get(path)}`);
    }
    for (const path of new Set([...held.keys(), ...want, ...NOT_ALLOWED, '/nothing'])) {
      for (const s of [path, `${path}?Season=2026-27`]) {
        probes.lifetimes += 1;
        const got = call(`nbaStatsTtl(${q(s)})`);
        const need = held.has(path) ? held.get(path) : dflt;
        if (got !== need) p.push(`${s}: nbaStatsTtl returns ${got}, the table and the default say ${need}`);
      }
    }
    return p;
  });

  const route = (index.match(ROUTE) || [])[0];
  const routeCode = route ? route.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n') : '';

  add(6, 'the /nba-stats route hands relayFetch the per-path lifetime', !route
    ? ['the /nba-stats route block is not found in src/index.js']
    : [
      ...(routeCode.includes(ROUTE_RETURN) ? [] : [`the route does not contain: ${ROUTE_RETURN}`]),
      ...(((routeCode.match(/relayFetch\(/g) || []).length === 1) ? [] : [`the route calls relayFetch ${(routeCode.match(/relayFetch\(/g) || []).length} times, not once`]),
    ]);

  add(7, 'the /nba-stats route reads no binding and writes no cache of its own', !route
    ? ['the /nba-stats route block is not found in src/index.js']
    : (() => {
      const hit = [...new Set(routeCode.match(ROUTE_FORBIDDEN) || [])];
      return hit.length ? [`the route block contains: ${hit.join(', ')} (ADR-003 scope: no D1, no R2, no KV persistence of NBA data)`] : [];
    })());

  needEval(8, 'the player-level paths are named only where the list and the lifetime table hold them', (call) => {
    const list = listOf(call);
    const table = tableOf(call);
    const code = index.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    const p = [];
    for (const name of ['leaguedashplayerstats', 'leaguedashlineups']) {
      const held = list.filter((x) => x.toLowerCase() === `/${name}`).length + table.filter(([x]) => x.toLowerCase() === `/${name}`).length;
      const seen = (code.match(new RegExp(name, 'gi')) || []).length;
      if (seen !== held) p.push(`src/index.js names ${name} ${seen} times outside whole-line comments; the allow-list and the lifetime table hold it ${held} times (a second reader needs its own decision)`);
    }
    const named = others.filter((f) => GUARDED.test(f.text)).map((f) => f.path);
    if (named.length) p.push(`named in another file: ${named.join(', ')} (ADR-006 allows one proxied path and no stored copy)`);
    return p;
  });

  const coverage = `${want.length} declared paths, ${probes.allowed} allowed probes, ${probes.refused} refused spellings and paths, ${probes.lifetimes} lifetime reads, the /nba-stats route block (${route ? route.split('\n').length : 0} lines), ${others.length} other files under src/, workers/, scripts/ and .github/ read for the player-level paths`;
  return { results, coverage };
}

function main() {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--index');
  const indexPath = at >= 0 ? argv[at + 1] : join(ROOT, 'src', 'index.js');
  const { results, coverage } = scan({ index: readFileSync(indexPath, 'utf8'), others: readOthers() });
  let red = 0;
  for (const r of results) {
    if (!r.problems.length) { console.log(`PASS  ${r.id}. ${r.name}`); continue; }
    red += 1;
    console.log(`FAIL  ${r.id}. ${r.name}`);
    for (const p of r.problems) console.log(`        ${p}`);
  }
  console.log(`\nchecked ${coverage}`);
  console.log(red ? `${red} of ${results.length} checks red` : `${results.length} of ${results.length} checks passed`);
  process.exit(red ? 1 : 0);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();
