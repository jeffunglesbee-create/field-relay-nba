#!/usr/bin/env node
// What can the relay know about WHEN an upstream answer was fetched, when Cloudflare serves it from its edge cache?
//
// /v2/gio reads ESPN's scoreboard with `cf: { cacheEverything, cacheTtl }`. To put a fetch time on its provenance groups, the relay needs a time that survives the cache:
// the response's `date` or `age`. Nothing in this repository has measured either, and it cannot be measured from outside the relay (relayFetch strips both headers).
// This deploys a throwaway Worker, reads it, and deletes it. It also answers whether a second identical read, in the same request and in a later one, is served from the cache.
//
// The Worker is deployed from a NEW EMPTY DIRECTORY with its own wrangler.toml: run from the repository root, wrangler would read the relay's own configuration (its crons,
// Durable Objects and bindings) and attach it to the probe.
//
//   node scripts/probe-fetch-time.mjs              (needs CLOUDFLARE_API_TOKEN; writes outbox/probe-fetch-time-<stamp>.json)
//   node scripts/probe-fetch-time.mjs --self-test
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAME = 'field-probe-fetch-time';
const WRANGLER = 'wrangler@3.109.0';
const WORKER = `export default {
  async fetch(request) {
    const u = new URL(request.url);
    const dates = u.searchParams.get('dates'); // absent reads as null, which the test below refuses
    const ttl = Number(u.searchParams.get('ttl'));
    const times = u.searchParams.get('times') === '2' ? 2 : 1;
    // fixed upstream, checked inputs: not an open proxy
    if (u.pathname !== '/probe' || !/^\\d{8}$/.test(dates) || ![15, 300].includes(ttl)) return new Response('not found', { status: 404 });
    const url = 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=' + dates;
    const reads = [];
    for (let i = 0; i < times; i++) {
      const at = new Date().toISOString();
      const r = await fetch(url, { cf: { cacheEverything: true, cacheTtl: ttl, cacheKey: url } });
      const bytes = (await r.arrayBuffer()).byteLength;
      reads.push({ at, status: r.status, date: r.headers.get('date'), age: r.headers.get('age'), cache: r.headers.get('cf-cache-status'), cacheControl: r.headers.get('cache-control'), bytes });
    }
    return Response.json({ colo: request.cf?.colo ?? null, ttl, reads });
  },
};
`;

/** Pure. What one later read says against the first: was it served from the cache, and is its `date` still the first read's (the upstream fetch time) or a new one? */
export function compare(first, later) {
  if (!first || !later || first.status !== 200 || later.status !== 200) return { readable: false, fromCache: null, dateKept: null, age: null };
  return {
    readable: true,
    fromCache: later.cache === null ? null : later.cache === 'HIT',
    dateKept: first.date === null || later.date === null ? null : first.date === later.date,
    age: later.age === null ? null : Number(later.age),
  };
}

function selfTest() {
  const bad = [];
  const eq = (n, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${n}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };
  const r = (over = {}) => ({ status: 200, date: 'D1', age: null, cache: 'MISS', ...over });
  eq('a cached read keeps the date', compare(r(), r({ cache: 'HIT', age: '20' })), { readable: true, fromCache: true, dateKept: true, age: 20 });
  eq('a new fetch has a new date', compare(r(), r({ date: 'D2' })), { readable: true, fromCache: false, dateKept: false, age: null });
  eq('headers not sent are unknown, not false', compare(r({ date: null }), r({ date: null, cache: null })), { readable: true, fromCache: null, dateKept: null, age: null });
  eq('a refusal is not a reading', compare(r(), r({ status: 403 })), { readable: false, fromCache: null, dateKept: null, age: null });
  eq('no second read is not a reading', compare(r(), undefined), { readable: false, fromCache: null, dateKept: null, age: null });
  const n = bad.length;
  eq('MUST-FAIL', compare(r(), r({ date: 'D2' })).dateKept, true);
  if (bad.length === n + 1) bad.pop(); else bad.push('the deliberately wrong expectation was accepted');
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  console.log('probe-fetch-time self-test: ok (the deliberately wrong expectation was refused)');
}

const sleep = ms => new Promise(done => setTimeout(done, ms));
const ymd = daysAgo => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10).replace(/-/g, '');

async function ask(base, query) {
  let last = null;
  // a new workers.dev route takes a few seconds to answer; until then the edge answers, not the Worker, so nothing upstream is asked
  for (let i = 0; i < 12; i++) {
    const r = await fetch(`${base}/probe?${query}`);
    if (r.ok) return r.json();
    last = r.status;
    await sleep(5000);
  }
  throw new Error(`the probe Worker did not answer (HTTP ${last})`);
}

async function main() {
  if (!process.env.CLOUDFLARE_API_TOKEN) { console.error('CLOUDFLARE_API_TOKEN is not set'); process.exit(1); }
  const dir = mkdtempSync(join(tmpdir(), 'probe-fetch-time-'));
  writeFileSync(join(dir, 'worker.mjs'), WORKER);
  writeFileSync(join(dir, 'wrangler.toml'), `name = "${NAME}"\nmain = "worker.mjs"\ncompatibility_date = "2026-06-22"\nworkers_dev = true\n`);
  const wrangler = args => execFileSync('npx', ['--yes', WRANGLER, ...args, '--config', 'wrangler.toml'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const out = { generated_at: new Date().toISOString(), upstream: 'ESPN soccer eng.1 scoreboard', series: {} };
  let deployed = false;
  try {
    // set before the call: a deploy that uploads and then fails still leaves a Worker to delete
    deployed = true;
    const printed = wrangler(['deploy']);
    console.log(printed);
    const base = printed.match(new RegExp(`https://${NAME}\\.[a-z0-9-]+\\.workers\\.dev`))?.[0];
    if (!base) throw new Error('wrangler printed no workers.dev URL');

    // ttl 300: a read, then the same read 20 s later from another request
    const a1 = await ask(base, `dates=${ymd(1)}&ttl=300`);
    await sleep(20000);
    const a2 = await ask(base, `dates=${ymd(1)}&ttl=300`);
    // two identical reads inside ONE request (the slate's read and then the GIO's)
    const b = await ask(base, `dates=${ymd(2)}&ttl=15&times=2`);
    // ttl 15: the same read again after its time is up
    await sleep(25000);
    const b2 = await ask(base, `dates=${ymd(2)}&ttl=15`);
    out.series = { ttl300First: a1, ttl300After20s: a2, ttl15TwiceInOneRequest: b, ttl15After25s: b2 };
    out.result = {
      laterRequest: compare(a1.reads[0], a2.reads[0]),
      sameRequest: compare(b.reads[0], b.reads[1]),
      afterExpiry: compare(b.reads[0], b2.reads[0]),
      colos: [a1.colo, a2.colo, b.colo, b2.colo],
    };
  } finally {
    if (deployed) {
      try { console.log(wrangler(['delete', '--force'])); }
      catch (e) { console.error(`the probe Worker ${NAME} was NOT deleted: ${e.message}`); process.exitCode = 1; }
    }
    rmSync(dir, { recursive: true, force: true });
  }
  mkdirSync('outbox', { recursive: true });
  const file = `outbox/probe-fetch-time-${out.generated_at.replace(/[-:]/g, '').slice(0, 15)}Z.json`;
  writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out.result, null, 2));
  console.log(`wrote ${file}`);
}

if (process.argv.includes('--self-test')) selfTest();
else await main();
