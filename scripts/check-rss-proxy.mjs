#!/usr/bin/env node
// check-rss-proxy.mjs: GET /rss-proxy answers, and fetches only the four league sites.
//
//   node scripts/check-rss-proxy.mjs            the cases, run through the whole Worker (offline: the upstream is a stub)
//   node scripts/check-rss-proxy.mjs --mutate   Rule 90: each broken copy of the route must turn the cases red
//
// WHY. From 64b5351b6 (2026-05-30) until 2026-12-23 every request to /rss-proxy threw: the route passed a `corsHeaders`
// that nothing declared, so the Worker answered Cloudflare error 1101 with no CORS header. No check called the route.
// The client asks it only for a game with no note of its own, so most runs never reached it.
//
// INDEX_MODULE points at another copy of the Worker; --mutate uses it on a temporary copy of src/.

import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const INDEX = process.env.INDEX_MODULE || resolve(fileURLToPath(new URL('.', import.meta.url)), '../src/index.js');

async function cases() {
  const worker = (await import(pathToFileURL(INDEX).href)).default;
  const FEED = '<rss><channel><item><title>stub</title></item></channel></rss>';
  let asked = [];
  let upstream = () => new Response(FEED, { status: 200, headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
  globalThis.fetch = async (u) => { asked.push(String(u?.url ?? u)); return upstream(); };

  const ask = async (feed) => {
    asked = [];
    const q = feed === undefined ? '' : `?url=${encodeURIComponent(feed)}`;
    const r = await worker.fetch(new Request(`https://relay.test/rss-proxy${q}`), {}, { waitUntil() {} });
    return { status: r.status, cors: r.headers.get('Access-Control-Allow-Origin'), type: r.headers.get('Content-Type'), body: await r.text(), asked: [...asked] };
  };
  const expect = (got, want) => {
    for (const [k, v] of Object.entries(want)) {
      if (JSON.stringify(got[k]) !== JSON.stringify(v)) throw new Error(`${k} is ${JSON.stringify(got[k])}, expected ${JSON.stringify(v)}`);
    }
  };

  const rows = [];
  const row = async (name, fn) => {
    try { await fn(); rows.push([true, name]); } catch (e) { rows.push([false, `${name} :: ${String(e?.message ?? e).slice(0, 120)}`]); }
  };

  const NFL = 'https://www.nfl.com/feeds/rss/news.rss';
  await row('a league feed is served: 200, the upstream body and type, CORS, one upstream request for exactly that URL', async () => {
    expect(await ask(NFL), { status: 200, cors: '*', type: 'application/rss+xml; charset=utf-8', body: FEED, asked: [NFL] });
  });
  await row('each of the four sites is allowed, bare and with a subdomain', async () => {
    for (const d of ['nba.com', 'nhl.com', 'mlb.com', 'nfl.com']) {
      for (const h of [d, `www.${d}`]) expect(await ask(`https://${h}/feed.xml`), { status: 200, asked: [`https://${h}/feed.xml`] });
    }
  });
  await row('an upstream refusal keeps its status and still carries CORS', async () => {
    upstream = () => new Response('gone', { status: 404 });
    expect(await ask(NFL), { status: 404, cors: '*', body: 'gone' });
    upstream = () => new Response(FEED, { status: 200 });
  });
  await row('an upstream that throws answers 502 with CORS', async () => {
    upstream = () => { throw new Error('network'); };
    expect(await ask(NFL), { status: 502, cors: '*' });
    upstream = () => new Response(FEED, { status: 200 });
  });
  await row('no url: 400 with CORS, nothing fetched', async () => {
    expect(await ask(undefined), { status: 400, cors: '*', asked: [] });
  });
  await row('a url that does not parse: 400 with CORS, nothing fetched', async () => {
    expect(await ask('not a url'), { status: 400, cors: '*', asked: [] });
  });
  await row('another site: 403 with CORS, nothing fetched', async () => {
    expect(await ask('https://example.com/feed.xml'), { status: 403, cors: '*', asked: [] });
  });
  await row('a lookalike that only ends in an allowed name: 403, nothing fetched', async () => {
    for (const h of ['notnfl.com', 'evilmlb.com', 'xnba.com', 'fakenhl.com']) expect(await ask(`https://${h}/feed.xml`), { status: 403, asked: [] });
  });
  return rows;
}

// Each break is one change to the route; the anchor must be found exactly once or the mutation proves nothing.
const BREAKS = [
  ['the undeclared name comes back', "return new Response('Missing url param', {status:400, headers:CORS});", "return new Response('Missing url param', {status:400, headers:corsHeaders});"],
  ['any name ending in an allowed site passes', "urlHost === d || urlHost.endsWith('.' + d)", 'urlHost.endsWith(d)'],
  ['an unparsable url throws again', "try { urlHost = new URL(feedUrl).hostname; } catch { return new Response('Bad url param', {status:400, headers:CORS}); }", 'urlHost = new URL(feedUrl).hostname;'],
  ['the served feed loses CORS', "headers: {...CORS, 'Content-Type': r.headers.get('Content-Type') || 'application/rss+xml'},", "headers: {'Content-Type': r.headers.get('Content-Type') || 'application/rss+xml'},"],
];

function mutate() {
  const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
  let caught = 0;
  for (const [name, from, to] of BREAKS) {
    const dir = mkdtempSync(join(tmpdir(), 'rss-proxy-'));
    try {
      cpSync(join(root, 'src'), join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const file = join(dir, 'src/index.js');
      const text = readFileSync(file, 'latin1');
      const count = text.split(from).length - 1;
      if (count !== 1) { console.log(`  NOT APPLIED ${name}: anchor found ${count} times`); continue; }
      writeFileSync(file, text.replace(from, () => to), 'latin1');
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, INDEX_MODULE: file }, encoding: 'utf8', timeout: 120000 });
      const red = run.status === 1 && /^\s*FAIL /m.test(run.stdout);
      console.log(`  ${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
      if (red) caught++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`check-rss-proxy --mutate: ${caught} of ${BREAKS.length} breaks caught`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(mutate());

const rows = await cases();
for (const [ok, text] of rows) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = rows.filter((r) => r[0]).length;
console.log(`check-rss-proxy ${passed === rows.length ? 'PASS' : 'FAIL'}: ${passed} of ${rows.length} cases on the /rss-proxy route (stubbed upstream; no league site is contacted)`);
process.exit(passed === rows.length ? 0 : 1);
