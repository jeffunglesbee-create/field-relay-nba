#!/usr/bin/env node
// check-request-log-redaction.mjs: the request log the Worker writes for /mcp, /oauth/*, /.well-known/* and
// /debug/recent-requests keeps no secret header and no token query value.
//
//   node scripts/check-request-log-redaction.mjs            the cases
//   node scripts/check-request-log-redaction.mjs --mutate   Rule 90: each broken copy must turn the cases red
//
// WHY. That log is read back through a route, and debug-log-probe.yml commits what it reads. The cases run the whole
// Worker through worker.fetch with a stand-in KV and no network. INDEX_MODULE points at another copy of the Worker.

import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, join, dirname } from 'node:path';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const INDEX = process.env.INDEX_MODULE || join(ROOT, 'src/index.js');
const SENT = {
  authorization: 'Bearer not-a-real-value-a',
  'x-field-mcp-secret': 'not-a-real-value-b',
  'x-field-relay': 'not-a-real-value-c',
};

async function cases() {
  const worker = (await import(pathToFileURL(INDEX).href)).default;
  globalThis.fetch = async (u) => { throw new Error(`no network in this check: ${String(u?.url ?? u)}`); };
  console.log = () => {}; console.error = () => {}; console.warn = () => {};
  const written = [];
  const env = { MCP_OAUTH: { put: async (k, v) => { written.push([k, v]); }, get: async () => null, list: async () => ({ keys: [] }) } };
  const waits = [];
  const req = new Request('https://relay.test/.well-known/oauth-protected-resource?token=not-a-real-value-d&page=2', {
    headers: { ...SENT, 'x-kept': 'seen', cookie: 'a=b' },
  });
  await worker.fetch(req, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);

  const results = [];
  const row = (name, got, want) => results.push([JSON.stringify(got) === JSON.stringify(want), name, got]);
  const logs = written.filter(([k]) => k.startsWith('log:'));
  row('one log entry is written for a logged route', logs.length, 1);
  const entry = JSON.parse(logs[0]?.[1] ?? '{}');
  for (const h of Object.keys(SENT)) row(`the ${h} header is kept out of the log`, entry.headers?.[h], '[REDACTED]');
  row('the token query value is kept out of the log', entry.query?.token, '[REDACTED]');
  row('no sent value is anywhere in the entry', /not-a-real-value/.test(logs[0]?.[1] ?? ''), false);
  row('an ordinary header and query are still logged', [entry.headers?.['x-kept'], entry.query?.page], ['seen', '2']);
  return results;
}

const MUTANTS = [
  ['the relay header is not redacted', '|x-field-mcp-secret|x-field-relay)$/i', '|x-field-mcp-secret)$/i'],
  ['the MCP secret header is not redacted', '(authorization|x-field-mcp-secret|x-field-relay)', '(authorization|x-field-relay)'],
  ['the authorization header is not redacted', '(authorization|x-field-mcp-secret|x-field-relay)', '(x-field-mcp-secret|x-field-relay)'],
  ['the token query is not redacted', "/^token$/i.test(k) ? '[REDACTED]' : v", 'v'],
  ['the log is not written', "ctx.waitUntil(env.MCP_OAUTH.put(`log:${_logTs}-${_logNonce}`", "ctx.waitUntil(Promise.resolve(`log:${_logTs}-${_logNonce}`"],
];

if (process.argv.includes('--mutate')) {
  const source = readFileSync(join(ROOT, 'src/index.js'), 'utf8');
  let caught = 0;
  for (const [name, from, to] of MUTANTS) {
    const at = source.split(from).length - 1;
    if (at !== 1) { console.log(`ANCHOR ${name}: found ${at} times, expected 1`); process.exitCode = 1; continue; }
    const dir = mkdtempSync(join(tmpdir(), 'log-redaction-'));
    try {
      cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
      cpSync(join(ROOT, 'package.json'), join(dir, 'package.json'));
      symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
      writeFileSync(join(dir, 'src/index.js'), source.replace(from, () => to));
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], {
        env: { ...process.env, INDEX_MODULE: join(dir, 'src/index.js') }, encoding: 'utf8', timeout: 120000,
      });
      // A broken copy counts only when a case says FAIL: a copy that will not load proves nothing.
      const red = r.status === 1 && /^FAIL /m.test(r.stdout);
      if (red) caught++; else process.exitCode = 1;
      console.log(`${red ? 'CAUGHT ' : 'MISSED '} ${name}`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  console.log(`${caught} of ${MUTANTS.length} broken copies caught`);
} else {
  const out = process.stdout.write.bind(process.stdout);
  const results = await cases();
  for (const [ok, name, got] of results) out(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` (got ${JSON.stringify(got)})`}\n`);
  const failed = results.filter(([ok]) => !ok).length;
  out(`${results.length - failed} of ${results.length} cases passed\n`);
  process.exit(failed ? 1 : 0);
}
