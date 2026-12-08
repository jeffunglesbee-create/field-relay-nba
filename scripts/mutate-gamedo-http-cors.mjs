#!/usr/bin/env node
// Rule 90 (MUTATE-FIRST-A) for scripts/check-gamedo-http-cors.mjs.
// docs/CC-CMD-2026-12-08-gamedo-http-routes-carry-no-cors.md, Task 2: "remove the wrapper from one
// route at a time and require the test red for exactly that route".
//
// Every mutation is applied to a COPY of src/index.js written beside it as src/.mut-gamedo-cors-<id>.js
// (so its relative imports and node_modules resolve), the check is run over that copy through
// GAMEDO_CORS_INDEX, and the copy is deleted. src/index.js itself is never written. The harness ABORTS
// unless every anchor occurs exactly once in the real source and the replacement changed the text.
//
// DECLARED BEFORE THE FIRST RUN, from the check's assertion ids and the fix's text:
//   Z0   control, the source as committed: nothing red.
//   For each route R in {signal/crunch, pin/game, unpin/game}:
//   M1R  the DO answer is returned bare, `withCors(` removed from that route only:
//        R/a/acao, R/a/methods, R/a/expose, R/b/acao  (the 200 and the 400 from the DO lose the header; the
//        relay's own 503 and 400 still carry it, so c and d stay green; a/expose goes red because the
//        provenance stamp then appends to nothing and X-JQ-Score is no longer exposed)
//   M2R  the 503 early return loses `headers: CORS`:  R/c/acao
//   M3R  the 400 early return loses `headers: CORS`:  R/d/acao
//   M7R  the DO request body is not forwarded (the route's `body,` line removed):  R/a/forward
//   And, on the helper:
//   M4   withCors keeps CORS but forces status 200:  b/status on all three routes
//   M5   withCors drops the DO's headers (starts from an empty Headers):  a/do-header on all three routes
//   M6   withCors drops the body:  a/body and b/body on all three routes
//   M8   the WebSocket route is wrapped too:  S/ws-route-unchanged
//   M9   withCors is a no-op (returns the response as it came):  the three routes' M1R sets together
//   E1   EQUIVALENT: the helper sets each header only when the DO did not (the stub's DO sets none):  nothing red
// Coverage is the last printed line (Rule 91).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const OUT = process.env.OUT || null;
const SRC_PATH = 'src/index.js';
const CHECK = 'scripts/check-gamedo-http-cors.mjs';
const SRC = fs.readFileSync(SRC_PATH, 'utf8');

const ROUTES = [
  { name: 'signal/crunch', doPath: '/signal/crunch' },
  { name: 'pin/game',      doPath: '/pin' },
  { name: 'unpin/game',    doPath: '/unpin' },
];
const ids = (route, ...cs) => cs.map((c) => `${route}/${c}`);

// The route's own text, anchored on the DO URL it forwards to (unique per route).
const wrapped = (doPath) => `return withCors(await stub.fetch('https://do.internal${doPath}', {\n                method:  'POST',\n                headers: { 'Content-Type': 'application/json' },\n                body,\n            }));`;
const bare    = (doPath) => `return stub.fetch('https://do.internal${doPath}', {\n                method:  'POST',\n                headers: { 'Content-Type': 'application/json' },\n                body,\n            });`;
const nobody  = (doPath) => `return withCors(await stub.fetch('https://do.internal${doPath}', {\n                method:  'POST',\n                headers: { 'Content-Type': 'application/json' },\n            }));`;
// The two early returns, anchored on the route's own opening lines.
const open503 = { 'signal/crunch': "if (pathname.startsWith('/signal/crunch/') && request.method === 'POST') {\n            if (!env.GAME_DO) return new Response('GAME_DO binding not configured', { status: 503, headers: CORS });",
                  'pin/game':      "if (pathname.startsWith('/pin/game/') && request.method === 'POST') {\n            if (!env.GAME_DO) return new Response('GAME_DO binding not configured', { status: 503, headers: CORS });",
                  'unpin/game':    "if (pathname.startsWith('/unpin/game/') && request.method === 'POST') {\n            if (!env.GAME_DO) return new Response('GAME_DO binding not configured', { status: 503, headers: CORS });" };
const open400 = { 'signal/crunch': "const parts = pathname.split('/').filter(Boolean); // ['signal','crunch',sport,gameId]\n            if (parts.length < 4) return new Response('Missing sport or gameId', { status: 400, headers: CORS });",
                  'pin/game':      "const parts = pathname.split('/').filter(Boolean); // ['pin','game',sport,gameId]\n            if (parts.length < 4) return new Response('Missing sport or gameId', { status: 400, headers: CORS });",
                  'unpin/game':    "if (!env.GAME_DO) return new Response('GAME_DO binding not configured', { status: 503, headers: CORS });\n            const parts = pathname.split('/').filter(Boolean);\n            if (parts.length < 4) return new Response('Missing sport or gameId', { status: 400, headers: CORS });" };

const HELPER = "function withCors(resp) {\n    const headers = new Headers(resp.headers);\n    for (const [k, v] of Object.entries(CORS)) headers.set(k, v);\n    return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers });\n}";
const WSBARE = "return stub.fetch(forward.toString(), { headers: request.headers });";

const MUT = [{ id: 'Z0', what: 'control: the source as committed', edits: [], expect: [] }];
for (const R of ROUTES) {
  MUT.push({ id: `M1:${R.name}`, what: `the DO answer returned bare on ${R.name}`, edits: [[wrapped(R.doPath), bare(R.doPath)]], expect: ids(R.name, 'a/acao', 'a/methods', 'a/expose', 'b/acao') });
  MUT.push({ id: `M2:${R.name}`, what: `the 503 early return loses CORS on ${R.name}`, edits: [[open503[R.name], open503[R.name].replace(', headers: CORS });', ' });')]], expect: ids(R.name, 'c/acao') });
  MUT.push({ id: `M3:${R.name}`, what: `the 400 early return loses CORS on ${R.name}`, edits: [[open400[R.name], open400[R.name].replace('{ status: 400, headers: CORS }', '{ status: 400 }')]], expect: ids(R.name, 'd/acao') });
  MUT.push({ id: `M7:${R.name}`, what: `the DO request body not forwarded on ${R.name}`, edits: [[wrapped(R.doPath), nobody(R.doPath)]], expect: ids(R.name, 'a/forward') });
}
const allRoutes = (...cs) => ROUTES.flatMap((R) => ids(R.name, ...cs));
MUT.push({ id: 'M4', what: 'withCors forces status 200', edits: [[HELPER, HELPER.replace('status: resp.status', 'status: 200')]], expect: allRoutes('b/status') });
MUT.push({ id: 'M5', what: "withCors drops the DO's headers", edits: [[HELPER, HELPER.replace('new Headers(resp.headers)', 'new Headers()')]], expect: allRoutes('a/do-header') });
MUT.push({ id: 'M6', what: 'withCors drops the body', edits: [[HELPER, HELPER.replace('new Response(resp.body,', 'new Response(null,')]], expect: allRoutes('a/body', 'b/body') });
MUT.push({ id: 'M8', what: 'the WebSocket route wrapped too', edits: [[WSBARE, "return withCors(await stub.fetch(forward.toString(), { headers: request.headers }));"]], expect: ['S/ws-route-unchanged'] });
MUT.push({ id: 'M9', what: 'withCors is a no-op', edits: [[HELPER, HELPER.replace(/\n    const headers[\s\S]*\n\}$/, '\n    return resp;\n}')]], expect: ROUTES.flatMap((R) => ids(R.name, 'a/acao', 'a/methods', 'a/expose', 'b/acao')) });
MUT.push({ id: 'E1', what: 'EQUIVALENT: CORS set only where the DO set none', edits: [[HELPER, HELPER.replace('headers.set(k, v);', 'if (!headers.has(k)) headers.set(k, v);')]], expect: [] });

const tmpFiles = [];
const cleanup = () => { for (const f of tmpFiles) { try { fs.unlinkSync(f); } catch (e) { if (e.code !== 'ENOENT') console.error(`cleanup of ${f} failed: ${e.message}`); } } };
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));

const rows = [];
let anchorsOk = 0, anchorsNeeded = 0;
for (const m of MUT) {
  let text = SRC;
  for (const [find, repl] of m.edits) {
    anchorsNeeded++;
    const n = SRC.split(find).length - 1;
    if (n !== 1) { console.error(`ABORT ${m.id}: anchor occurs ${n} times (must be exactly 1): ${JSON.stringify(find.slice(0, 100))}`); process.exit(3); }
    if (find === repl) { console.error(`ABORT ${m.id}: the replacement equals the anchor`); process.exit(3); }
    const next = text.replace(find, () => repl);
    if (next === text) { console.error(`ABORT ${m.id}: the replacement did not change the source`); process.exit(3); }
    text = next;
    anchorsOk++;
  }
  const file = path.join(path.dirname(SRC_PATH), `.mut-gamedo-cors-${m.id.replace(/[^A-Za-z0-9]/g, '_')}.js`);
  fs.writeFileSync(file, text);
  tmpFiles.push(file);
  const r = spawnSync(process.execPath, [CHECK], { env: { ...process.env, GAMEDO_CORS_INDEX: file }, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  const failedIds = [...out.matchAll(/^FAIL\s+(\S+)/gm)].map((x) => x[1]);
  const cov = out.match(/(\d+) assertions, (\d+) failed/);
  const exp = [...m.expect].sort(), got = [...failedIds].sort();
  const same = JSON.stringify(exp) === JSON.stringify(got);
  const consistent = !!cov && Number(cov[2]) === failedIds.length;
  rows.push({ id: m.id, what: m.what, expected: exp, got, assertions: cov ? Number(cov[1]) : null, failed: cov ? Number(cov[2]) : null, verdict: same && consistent ? 'AS-DECLARED' : 'MISMATCH', tail: same && consistent ? undefined : out.split('\n').slice(-6).join('\n') });
  fs.unlinkSync(file);
}

console.log('spec: scripts/check-gamedo-http-cors.mjs (the three GameDO HTTP routes answer with Access-Control-Allow-Origin)');
for (const r of rows) {
  console.log(`${r.id.padEnd(16)} ${r.verdict.padEnd(11)} failed=${String(r.failed).padStart(2)}  ${r.what}`);
  if (r.verdict !== 'AS-DECLARED') { console.log(`      declared: [${r.expected.join(', ')}]`); console.log(`      observed: [${r.got.join(', ')}]`); if (r.tail) console.log(r.tail); }
}
const bad = rows.filter((r) => r.verdict !== 'AS-DECLARED');
const equiv = rows.filter((r) => r.expected.length === 0 && r.id !== 'Z0').length;
console.log(`\ncoverage: ${rows.length} of ${MUT.length} runs (${MUT.length - 1 - equiv} mutants that must turn rows red, ${equiv} equivalent survivor declared, 1 control); anchors unique and applied: ${anchorsOk} of ${anchorsNeeded}; as declared ${rows.length - bad.length} of ${rows.length}; src/index.js untouched`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ spec: 'check-gamedo-http-cors', rows, anchorsOk, anchorsNeeded }, null, 2));
process.exit(bad.length ? 1 : 0);
