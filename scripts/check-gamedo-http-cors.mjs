#!/usr/bin/env node
// docs/CC-CMD-2026-12-08-gamedo-http-routes-carry-no-cors.md, Task 2.
//
// The three relay routes that forward to the GameDO over HTTP (POST /signal/crunch/:sport/:gameId,
// /pin/game/:sport/:gameId, /unpin/game/:sport/:gameId) answered with the Durable Object's Response
// as the DO built it, and GameDO sets no CORS header, so a browser on another origin could not read
// the answer. jubilant-bassoon's Layer 3 (F02, F03) printed it as "No 'Access-Control-Allow-Origin'
// header" on runs 48140263652, 48140408611 and 48141767465.
//
// This runs the REAL worker (`worker.fetch`, the one exit every response passes through, so the
// provenance stamp is in the path too) over a stub GAME_DO whose stub returns a bare Response, the
// way the DO does. It imports src/index.js; it does not copy the route's code (a hand-copied route
// in a test drifts from production and proves nothing).
//
// Coverage (Rule 91), printed on the last line: 3 of 3 GameDO HTTP routes, 5 cases each, and one
// source assertion about the WebSocket route. Not covered: a real GameDO (its dedup and fan-out are
// untouched by this change and not run here), and a browser: Task 3 reads the deployed answer from a
// runner.
//
// GAMEDO_CORS_INDEX=<path> points the check at another copy of index.js; the mutation harness
// (scripts/mutate-gamedo-http-cors.mjs) uses it to run this over a broken COPY.

import fs from 'node:fs';
import path from 'node:path';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

// src/index.js imports @cloudflare/puppeteer through browser-do.js, and this repo's CI does not install it, so one resolve hook stubs that
// one package (the same hook scripts/check-cbbd-proxy.mjs and its siblings use). Without it the import dies on the runner with
// ERR_MODULE_NOT_FOUND although it passes in a checkout that happens to have node_modules (run 48146419245, step 78).
register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const target = path.resolve(process.env.GAMEDO_CORS_INDEX || 'src/index.js');
const { default: worker } = await import(pathToFileURL(target).href);
const targetSrc = fs.readFileSync(target, 'utf8');

const ROUTES = [
  { name: 'signal/crunch', prefix: '/signal/crunch', doPath: '/signal/crunch' },
  { name: 'pin/game',      prefix: '/pin/game',      doPath: '/pin' },
  { name: 'unpin/game',    prefix: '/unpin/game',    doPath: '/unpin' },
];

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${ok ? '' : `  -- ${detail}`}`); };

// A GAME_DO whose stub answers with `answer()` (a bare Response, as the DO's own does) and records calls.
const makeEnv = (answer) => {
  const calls = [];
  const env = { GAME_DO: {
    idFromName: (name) => ({ name }),
    get: (id) => ({ fetch: async (url, init) => { calls.push({ id: id.name, url: String(url), method: init && init.method, body: init && init.body }); return answer(); } }),
  } };
  return { env, calls };
};
const post = (p, body = '{"period":4}') => new Request(`https://relay.test${p}`, { method: 'POST', body, headers: { Origin: 'https://jubilant-bassoon.example', 'Content-Type': 'application/json' } });
const ctx = { waitUntil() {}, passThroughOnException() {} };
// An absent header reads as the word `(absent)`, never as an empty value, so a missing header cannot pass for a present-but-empty one.
const hdr = (r, name) => { const v = r.headers.get(name); return v === null ? '(absent)' : v; };
const exposes = (r, name) => hdr(r, 'access-control-expose-headers').split(',').map((x) => x.trim().toLowerCase()).includes(name.toLowerCase());

for (const R of ROUTES) {
  const P = `${R.prefix}/soccer/401915372`;

  // a. The DO answers 200 with a header of its own: the wrapper adds CORS and loses nothing.
  {
    const { env, calls } = makeEnv(() => new Response('{"ok":true,"n":1}', { status: 200, headers: { 'Content-Type': 'application/json', 'X-DO-Marker': 'kept' } }));
    const r = await worker.fetch(post(P), env, ctx);
    const text = await r.text();
    check(`${R.name}/a/status`, r.status === 200, `status ${r.status}`);
    check(`${R.name}/a/body`, text === '{"ok":true,"n":1}', `body ${JSON.stringify(text)}`);
    check(`${R.name}/a/do-header`, r.headers.get('x-do-marker') === 'kept', `x-do-marker ${r.headers.get('x-do-marker')}`);
    check(`${R.name}/a/acao`, r.headers.get('access-control-allow-origin') === '*', `access-control-allow-origin ${r.headers.get('access-control-allow-origin')}`);
    check(`${R.name}/a/methods`, /POST/.test(hdr(r, 'access-control-allow-methods')), `access-control-allow-methods ${r.headers.get('access-control-allow-methods')}`);
    check(`${R.name}/a/expose`, exposes(r, 'X-JQ-Score') && exposes(r, 'X-FIELD-Route'), `access-control-expose-headers ${r.headers.get('access-control-expose-headers')}`);
    const c = calls[0] || {};
    check(`${R.name}/a/forward`, calls.length === 1 && c.id === 'soccer:401915372' && c.url === `https://do.internal${R.doPath}` && c.method === 'POST' && c.body === '{"period":4}',
      `calls ${JSON.stringify(calls)}`);
  }

  // b. The DO answers 400 (what it does for a body with no period): status and body pass through, CORS is on it.
  {
    const { env } = makeEnv(() => new Response('Missing period', { status: 400 }));
    const r = await worker.fetch(post(P, '{}'), env, ctx);
    const text = await r.text();
    check(`${R.name}/b/status`, r.status === 400, `status ${r.status}`);
    check(`${R.name}/b/body`, text === 'Missing period', `body ${JSON.stringify(text)}`);
    check(`${R.name}/b/acao`, r.headers.get('access-control-allow-origin') === '*', `access-control-allow-origin ${r.headers.get('access-control-allow-origin')}`);
  }

  // c. No GAME_DO binding: the relay's own 503 is readable too.
  {
    const r = await worker.fetch(post(P), {}, ctx);
    check(`${R.name}/c/status`, r.status === 503, `status ${r.status}`);
    check(`${R.name}/c/acao`, r.headers.get('access-control-allow-origin') === '*', `access-control-allow-origin ${r.headers.get('access-control-allow-origin')}`);
  }

  // d. A path with no gameId: the relay's own 400 is readable too.
  {
    const { env } = makeEnv(() => new Response('unreachable', { status: 200 }));
    const r = await worker.fetch(post(`${R.prefix}/soccer`), env, ctx);
    check(`${R.name}/d/status`, r.status === 400, `status ${r.status}`);
    check(`${R.name}/d/acao`, r.headers.get('access-control-allow-origin') === '*', `access-control-allow-origin ${r.headers.get('access-control-allow-origin')}`);
  }

  // e. The preflight, the control: it already carried the header before this change and must keep doing so.
  {
    const r = await worker.fetch(new Request(`https://relay.test${P}`, { method: 'OPTIONS', headers: { Origin: 'https://jubilant-bassoon.example', 'Access-Control-Request-Method': 'POST' } }), {}, ctx);
    check(`${R.name}/e/preflight`, r.status === 204 && r.headers.get('access-control-allow-origin') === '*', `status ${r.status} acao ${r.headers.get('access-control-allow-origin')}`);
  }
}

// Source assertion (labelled as one, Rule 91): the WebSocket route returns the DO's response unmodified.
// A 101 cannot be built here, so this reads the text: the one return in that route is still the bare call.
{
  const bare = "return stub.fetch(forward.toString(), { headers: request.headers });";
  const n = targetSrc.split(bare).length - 1;
  check('S/ws-route-unchanged', n === 1, `the bare WebSocket return occurs ${n} times, expected 1`);
}

const failed = results.filter((r) => !r.ok);
console.log(`\ncoverage: ${ROUTES.length} of 3 GameDO HTTP routes (${ROUTES.map((r) => r.name).join(', ')}), 5 cases each, 1 source assertion; ${results.length} assertions, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
