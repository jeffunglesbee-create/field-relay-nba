#!/usr/bin/env node
/**
 * v2-gio-live-verify.mjs — is GET /v2/gio live on the DEPLOYED relay?
 * docs/CC-CMD-2026-12-14-v2-gio-route.md, "Live verification" (Rule 89: the artifact for the deploy of 2026-12-15).
 *
 * The request carries NO query string, on purpose. With sport, date and event the route calls handleV2Games,
 * which for soccer charges the Odds API and for NBA/NHL enqueues briefs. Without them handleV2GioRoute answers
 * 400 before any fetch, so this request spends nothing and writes nothing. The URL is a constant: nothing a
 * dispatcher can type reaches it.
 *
 * A relay that does not have the route answers with the /nba/* catch-all (403 path-not-whitelisted) or a 404.
 * Neither is the 400 below, so a relay that has not been deployed reads red.
 *
 *   node scripts/v2-gio-live-verify.mjs              read the deployed relay, write outbox/v2-gio-live-verify-latest.json,
 *                                                    exit 0 only if every check holds
 *   node scripts/v2-gio-live-verify.mjs --self-test  run the same checks against a local server that plays the relay
 *                                                    before the deploy, after it, and five wrong answers
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ROUTE_PROVENANCE } from '../src/route-provenance.js';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const EXPECTED_ERROR = 'missing required params: sport, date, event';
// What the committed manifest says /v2/gio reads. The relay stamps the same entry onto every answer (src/provenance-stamp.js), so a live
// X-FIELD-Source that differs from it is a manifest that did not deploy, or a route the stamp does not reach.
const DECLARED = ROUTE_PROVENANCE['/v2/gio'];

export async function verify(base) {
  const url = `${base}/v2/gio`;
  const out = {
    checkedAt: new Date().toISOString(),
    url,
    status: null,
    contentType: null,
    cors: null,
    stamp: { route: null, kind: null, source: null, manifest: null },
    bodyText: null,
    body: null,
    parseError: null,
    error: null,
    checks: {},
    ok: false,
  };
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'application/json', 'User-Agent': 'field-v2-gio-live-verify/1' },
      signal: AbortSignal.timeout(15000),
    });
    out.status = res.status;
    out.contentType = res.headers.get('content-type');
    out.cors = res.headers.get('access-control-allow-origin');
    out.stamp = {
      route: res.headers.get('x-field-route'),
      kind: res.headers.get('x-field-kind'),
      source: res.headers.get('x-field-source'),
      manifest: res.headers.get('x-field-manifest'),
    };
    out.bodyText = (await res.text()).slice(0, 2000);
  } catch (e) {
    out.error = `${e.name}: ${e.message}`;
  }
  if (out.bodyText !== null) {
    try {
      out.body = JSON.parse(out.bodyText);
    } catch (e) {
      out.parseError = e.message;
    }
  }
  out.checks = {
    status_is_400: out.status === 400,
    content_type_is_json: typeof out.contentType === 'string' && /^application\/json\b/i.test(out.contentType),
    cors_is_open: out.cors === '*',
    body_says_not_ok: out.body !== null && out.body.ok === false,
    body_names_the_missing_params: out.body !== null && out.body.error === EXPECTED_ERROR,
    stamp_matches_manifest: out.stamp.route === '/v2/gio' && out.stamp.kind === DECLARED?.k && out.stamp.source === DECLARED?.s,
  };
  out.ok = Object.values(out.checks).every(Boolean);
  return out;
}

// A local server that stands in for the relay. Each case says what the relay answers and which check must catch it.
function send(res, answer) {
  const headers = { 'Content-Type': answer.type };
  if (answer.cors !== null) headers['Access-Control-Allow-Origin'] = answer.cors;
  if (answer.stamp) {
    headers['X-FIELD-Route'] = answer.stamp.route;
    headers['X-FIELD-Kind'] = answer.stamp.kind;
    headers['X-FIELD-Source'] = answer.stamp.source;
    headers['X-FIELD-Manifest'] = answer.stamp.manifest;
  }
  res.writeHead(answer.status, headers);
  res.end(answer.raw ? answer.body : JSON.stringify(answer.body));
}

function serve(answer) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      assert.equal(req.method, 'GET');
      if (answer.redirectTo) {
        if (req.url === '/v2/gio') {
          res.writeHead(302, { Location: answer.redirectTo });
          res.end();
          return;
        }
        assert.equal(req.url, answer.redirectTo, 'the verifier asked for a URL that is neither /v2/gio nor the redirect target');
        send(res, answer.then); // reached only if the verifier FOLLOWED the redirect
        return;
      }
      assert.equal(req.url, '/v2/gio', 'the verifier asked for something other than /v2/gio with no query string');
      send(res, answer);
    });
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }));
  });
}

async function selfTest() {
  assert.ok(DECLARED, 'src/route-provenance.js does not declare /v2/gio');
  const stamp = { route: '/v2/gio', kind: DECLARED.k, source: DECLARED.s, manifest: '2026-12-15T00:00:00.000Z' };
  const unmapped = { route: '/v2/gio', kind: 'unmapped', source: 'unmapped', manifest: stamp.manifest };
  const good = { status: 400, type: 'application/json', cors: '*', stamp, body: { ok: false, error: EXPECTED_ERROR } };
  // `fails` is the EXACT set of checks that must read false for that answer. The five single-check cases are what make
  // each check load-bearing: delete a check and the case that only it catches turns green.
  const cases = [
    { name: 'the relay after the deploy: 400 naming the three parameters', answer: good, fails: [] },
    { name: 'the relay before the deploy: the catch-all 403 path-not-whitelisted', answer: { ...good, status: 403, stamp: unmapped, body: { ok: false, error: 'path-not-whitelisted' } }, fails: ['status_is_400', 'body_names_the_missing_params', 'stamp_matches_manifest'] },
    { name: 'a plain-text 404', answer: { status: 404, type: 'text/plain', cors: '*', body: 'Not found', raw: true }, fails: ['status_is_400', 'content_type_is_json', 'body_says_not_ok', 'body_names_the_missing_params', 'stamp_matches_manifest'] },
    { name: 'a 200 that says ok:true', answer: { ...good, status: 200, body: { ok: true } }, fails: ['status_is_400', 'body_says_not_ok', 'body_names_the_missing_params'] },
    { name: 'a redirect to a page that would pass (a redirect is never followed)', answer: { redirectTo: '/somewhere-else', then: good }, fails: ['status_is_400', 'content_type_is_json', 'cors_is_open', 'body_says_not_ok', 'body_names_the_missing_params', 'stamp_matches_manifest'] },
    { name: 'single: a 200 carrying the 400 body', answer: { ...good, status: 200 }, fails: ['status_is_400'] },
    { name: 'single: a 400 served as text/html', answer: { ...good, type: 'text/html' }, fails: ['content_type_is_json'] },
    { name: 'single: a 400 without the CORS header', answer: { ...good, cors: null }, fails: ['cors_is_open'] },
    { name: 'single: a 400 whose body does not say ok:false', answer: { ...good, body: { error: EXPECTED_ERROR } }, fails: ['body_says_not_ok'] },
    { name: 'single: a 400 that names other parameters', answer: { ...good, body: { ok: false, error: 'missing required params: sport' } }, fails: ['body_names_the_missing_params'] },
    { name: 'single: a 400 stamped unmapped (the manifest did not deploy)', answer: { ...good, stamp: unmapped }, fails: ['stamp_matches_manifest'] },
    { name: 'single: a 400 with no stamp headers at all', answer: { ...good, stamp: null }, fails: ['stamp_matches_manifest'] },
    { name: 'single: a 400 stamped with another route', answer: { ...good, stamp: { ...stamp, route: '/v2/games' } }, fails: ['stamp_matches_manifest'] },
    { name: 'single: a 400 stamped with another kind', answer: { ...good, stamp: { ...stamp, kind: 'store' } }, fails: ['stamp_matches_manifest'] },
    { name: 'single: a 400 stamped with another route\'s sources', answer: { ...good, stamp: { ...stamp, source: 'site.api.espn.com' } }, fails: ['stamp_matches_manifest'] },
  ];
  for (const c of cases) {
    const relay = await serve(c.answer);
    const got = await verify(relay.base);
    relay.close();
    const failed = Object.entries(got.checks).filter(([, v]) => v !== true).map(([k]) => k).sort();
    assert.deepEqual(failed, [...c.fails].sort(), `${c.name}: failed checks ${JSON.stringify(failed)}, wanted ${JSON.stringify(c.fails)}`);
    assert.equal(got.ok, c.fails.length === 0, `${c.name}: ok was ${got.ok}`);
  }
  // an unreachable relay is a red with the reason recorded, not a pass and not a silent empty result
  const dead = await serve({ ...good });
  const deadBase = dead.base;
  dead.close();
  const gone = await verify(deadBase);
  assert.equal(gone.ok, false);
  assert.equal(typeof gone.error, 'string', 'a refused connection must be recorded in `error`');
  console.log(`v2-gio-live-verify self-test PASS (${cases.length} relay answers and 1 unreachable relay; each of the 6 checks has a case that only it catches)`);
}

async function main() {
  const out = await verify(RELAY);
  fs.mkdirSync('outbox', { recursive: true });
  const file = path.join('outbox', 'v2-gio-live-verify-latest.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  console.log(`GET ${out.url} -> status=${out.status} content-type=${out.contentType} cors=${out.cors}`);
  console.log(`stamp: route=${out.stamp.route} kind=${out.stamp.kind} manifest=${out.stamp.manifest} source=${out.stamp.source}`);
  console.log(`body: ${out.bodyText}`);
  console.log(`checks: ${JSON.stringify(out.checks)}${out.error ? ` error=${out.error}` : ''}`);
  console.log(`wrote ${file}; ${out.ok ? 'LIVE: the route answers as designed' : 'NOT LIVE: the route does not answer as designed'}`);
  process.exit(out.ok ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--self-test')) await selfTest();
  else await main();
}
