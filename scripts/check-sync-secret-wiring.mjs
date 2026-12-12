#!/usr/bin/env node
// Does .github/workflows/sync-secret-to-worker.yml do what it says? Run its own steps, with the network stubbed, and read what they sent.
//
// Written 2026-12-12 (docs/CC-CMD-2026-12-12-pat-regenerated-install.md, task 4, option ii). The workflow gained a Worker (field-deploy, the
// Courier), a name map (RELAY_GH_PAT is written as GITHUB_PAT) and a second job that probes the Courier. Dispatching it writes a production
// Worker secret, and a dispatch is the only other way to find out it is wrong. This runs the real `run:` scripts of the real file under bash,
// with `curl` and `sleep` replaced by stubs on PATH, so every case can be read before the owner is asked for a go.
//
// WHAT IS REAL: the parsed YAML, each step's `run:` text and `env:` block, bash (as `bash -e`, the runner's default for a `run:` with no shell),
// jq, python3, and the resolver script. WHAT IS STUBBED: curl
// (it records its arguments as JSON and answers from a script) and sleep. WHAT IS MODELLED: the ${{ }} expressions, by an exact table below;
// an expression the table does not know is a loud failure, not an empty string, so a new expression cannot slip through unread.
//
// COVERAGE, printed with the result (Rule 91): the cases below are the denominator, nothing here reaches Cloudflare or GitHub, and this does
// not prove the Courier's token can WRITE Actions secrets: only a real Courier /secret sync does, and its log line is that artifact.
//
// Usage:  node scripts/check-sync-secret-wiring.mjs [--workflow FILE]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './lib/parse-workflow-yaml.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const argv = process.argv.slice(2);
const wfFlag = argv.indexOf('--workflow');
const WORKFLOW = wfFlag >= 0 ? path.resolve(argv[wfFlag + 1]) : path.join(root, '.github/workflows/sync-secret-to-worker.yml');

// A stand-in. Not token-shaped, not a real credential, and distinctive enough to be searched for in every byte a step printed.
const VALUE = 'stand-in-secret-value-0001';
const CF = 'stand-in-cloudflare-token-0002';

// ------------------------------------------------------------------ expressions
// ctx: { inputs:{secret_name,worker}, secrets:{...}, outputs:{binding?} }. Exact table; unknown -> throw.
const norm = (e) => e.replace(/\s+/g, ' ').trim();
const EXPR = {
  'secrets.CLOUDFLARE_API_TOKEN': (c) => c.secrets.CLOUDFLARE_API_TOKEN ?? '',
  'secrets[inputs.secret_name]': (c) => c.secrets[c.inputs.secret_name] ?? '',
  'inputs.secret_name': (c) => c.inputs.secret_name ?? '',
  "inputs.worker || 'field-relay-nba'": (c) => c.inputs.worker || 'field-relay-nba',
  'steps.target.outputs.binding': (c) => c.outputs.binding ?? '',
};
function evalExpr(text, ctx) {
  return String(text).replace(/\$\{\{([\s\S]*?)\}\}/g, (_, e) => {
    const f = EXPR[norm(e)];
    if (!f) throw new Error(`unknown expression \${{ ${norm(e)} }}: add it to the table in check-sync-secret-wiring.mjs, with a case that reads it`);
    return f(ctx);
  });
}

// ------------------------------------------------------------------ the stubbed network
// curl stub: appends {args} to $STUB_LOG and answers from $STUB_SCRIPT (JSON: {oidc, courier:[bodies...], http}).
const CURL_STUB = `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.STUB_LOG, JSON.stringify({ args }) + '\\n');
const script = JSON.parse(fs.readFileSync(process.env.STUB_SCRIPT, 'utf8'));
const url = args.find((a) => /^https?:\\/\\//.test(a)) || '';
const counterFile = process.env.STUB_LOG + '.courier';
if (url.includes('field-deploy.jeffunglesbee.workers.dev')) {
  const n = fs.existsSync(counterFile) ? Number(fs.readFileSync(counterFile, 'utf8')) : 0;
  fs.writeFileSync(counterFile, String(n + 1));
  const list = script.courier || [];
  process.stdout.write(list[Math.min(n, list.length - 1)] ?? '');
} else if (url.includes('api.cloudflare.com')) {
  const http = script.http ?? 200;
  if (args.includes('-w')) process.stdout.write('{"success":true}\\nHTTP:' + http);
  else process.stdout.write('{"success":true}');
} else {
  process.stdout.write(script.oidc ?? '');
}
`;

function makeStubDir(dir) {
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'curl'), CURL_STUB.replace('#!/usr/bin/env node', `#!${process.execPath}`), { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  return bin;
}

// runStep(): one step's `run:` under bash, with its env block evaluated. Returns { status, out, calls, courierCalls }.
function runStep(step, ctx, script, work) {
  const bin = path.join(work, 'bin');
  const log = path.join(work, `curl-${Math.random().toString(36).slice(2)}.log`);
  fs.writeFileSync(log, '');
  const scriptFile = path.join(work, 'script.json');
  fs.writeFileSync(scriptFile, JSON.stringify(script));
  const env = {
    PATH: `${bin}:${process.env.PATH}`, HOME: work, STUB_LOG: log, STUB_SCRIPT: scriptFile,
    GITHUB_OUTPUT: path.join(work, 'gh-output'), ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'stand-in-request-token',
    ACTIONS_ID_TOKEN_REQUEST_URL: 'https://token.example.invalid/oidc?api-version=2.0',
  };
  for (const [k, v] of Object.entries(step.env || {})) env[k] = evalExpr(v, ctx);
  const runText = evalExpr(step.run, ctx);
  const r = spawnSync('bash', ['-e', '-c', runText], { env, encoding: 'utf8', cwd: root, timeout: 60000 });
  const calls = fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).args);
  return { status: r.status, out: `${r.stdout}${r.stderr}`, calls, courierCalls: calls.filter((a) => a.some((x) => x.includes('field-deploy.jeffunglesbee.workers.dev'))) };
}

// resolve + sync under the runner's rule: a failed step stops the job.
function runSyncJob(doc, inputs, script, work) {
  const steps = doc.jobs.sync.steps;
  const resolveStep = steps.find((s) => s.id === 'target');
  const syncStep = steps.find((s) => typeof s.run === 'string' && s.run.includes('api.cloudflare.com'));
  if (!resolveStep || !syncStep) throw new Error('the sync job no longer has a step with id target and a step that calls api.cloudflare.com');
  const ctx = { inputs, secrets: { CLOUDFLARE_API_TOKEN: CF, [inputs.secret_name]: VALUE }, outputs: {} };
  if (inputs.omitSecret) delete ctx.secrets[inputs.secret_name];
  fs.rmSync(path.join(work, 'gh-output'), { force: true });
  const a = runStep(resolveStep, ctx, script, work);
  if (a.status !== 0) return { resolveStatus: a.status, syncRan: false, calls: a.calls, out: a.out, status: a.status };
  const outFile = path.join(work, 'gh-output');
  const text = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  for (const line of text.split('\n')) { const m = line.match(/^([A-Za-z_]+)=(.*)$/); if (m) ctx.outputs[m[1]] = m[2]; }
  const b = runStep(syncStep, ctx, script, work);
  return { resolveStatus: 0, syncRan: true, calls: b.calls, out: `${a.out}${b.out}`, status: b.status, binding: ctx.outputs.binding };
}

// ------------------------------------------------------------------ cases
let failed = 0;
let total = 0;
const rows = [];
function check(name, ok, detail) {
  total++;
  if (!ok) failed++;
  rows.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
}
const bodyOf = (call) => { const i = call.indexOf('-d'); return i >= 0 ? JSON.parse(call[call.indexOf('-d') + 1]) : null; };
const urlOf = (call) => call.find((a) => /^https?:\/\//.test(a));

const parsed = await parseYaml(fs.readFileSync(WORKFLOW, 'utf8'), WORKFLOW);
if (!parsed.ok) { console.log(`FAIL  the workflow does not parse: ${parsed.error}`); process.exit(1); }
const doc = parsed.doc;
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-wiring-'));
makeStubDir(work);
try {
  const ACCT = 'https://api.cloudflare.com/client/v4/accounts/b57e9af57ab46c52ca9215804e689c29/workers/scripts';

  // --- the sync job
  for (const [label, worker, secret, wantBinding] of [
    ['S1  relay + RELAY_SHARED_SECRET keeps its name', 'field-relay-nba', 'RELAY_SHARED_SECRET', 'RELAY_SHARED_SECRET'],
    ['S2  claude-proxy + RELAY_SHARED_SECRET keeps its name', 'field-claude-proxy', 'RELAY_SHARED_SECRET', 'RELAY_SHARED_SECRET'],
    ['S3  field-deploy + RELAY_GH_PAT is written as GITHUB_PAT', 'field-deploy', 'RELAY_GH_PAT', 'GITHUB_PAT'],
  ]) {
    const r = runSyncJob(doc, { secret_name: secret, worker }, {}, work);
    const put = r.calls.filter((c) => (urlOf(c) || '').startsWith(ACCT));
    const b = put[0] ? bodyOf(put[0]) : null;
    check(`${label}: exit 0, one PUT to /scripts/${worker}/secrets`, r.status === 0 && put.length === 1 && r.calls.length === 1 && urlOf(put[0]) === `${ACCT}/${worker}/secrets` && put[0].includes('PUT'), `status ${r.status}, calls ${JSON.stringify(r.calls.map(urlOf))}`);
    check(`${label}: body name ${wantBinding}, text is the value, type secret_text`, !!b && b.name === wantBinding && b.text === VALUE && b.type === 'secret_text', `body ${JSON.stringify(b)}`);
    check(`${label}: Authorization carries the Cloudflare token`, !!put[0] && put[0].includes(`Authorization: Bearer ${CF}`), '');
    check(`${label}: no byte of output contains the secret value or the Cloudflare token`, !r.out.includes(VALUE) && !r.out.includes(CF), 'a step printed a secret');
  }
  {
    const r = runSyncJob(doc, { secret_name: 'CLOUDFLARE_API_TOKEN', worker: 'field-deploy' }, {}, work);
    check('S4  field-deploy + CLOUDFLARE_API_TOKEN is refused before any call', r.resolveStatus !== 0 && !r.syncRan && r.calls.length === 0, `resolve ${r.resolveStatus}, sync ran ${r.syncRan}, calls ${r.calls.length}`);
  }
  {
    const r = runSyncJob(doc, { secret_name: 'RELAY_GH_PAT', worker: 'field-deploy', omitSecret: true }, {}, work);
    check('S5  a missing Actions secret fails the job with no Cloudflare call', r.status !== 0 && r.calls.length === 0, `status ${r.status}, calls ${r.calls.length}`);
  }
  {
    // The sync step on its own with no binding resolved: it must refuse rather than write a secret with an empty name.
    const steps = doc.jobs.sync.steps;
    const syncStep = steps.find((s) => typeof s.run === 'string' && s.run.includes('api.cloudflare.com'));
    const ctx = { inputs: { secret_name: 'RELAY_GH_PAT', worker: 'field-deploy' }, secrets: { CLOUDFLARE_API_TOKEN: CF, RELAY_GH_PAT: VALUE }, outputs: {} };
    const r = runStep(syncStep, ctx, {}, work);
    check('S6  no resolved binding -> the sync step refuses and calls nothing', r.status !== 0 && r.calls.length === 0, `status ${r.status}, calls ${r.calls.length}`);
  }

  // --- the structure that a stub cannot see
  const wfPerms = doc.permissions || {};
  check('S7  workflow-level permissions do not grant id-token', wfPerms['id-token'] === undefined, JSON.stringify(wfPerms));
  check('S8  the job that holds the Cloudflare token and the value does NOT get id-token: write', (doc.jobs.sync.permissions || {})['id-token'] === undefined, JSON.stringify(doc.jobs.sync.permissions));
  const vj = doc.jobs['verify-courier'];
  check('S9  verify-courier exists, needs sync, runs only for field-deploy', !!vj && [].concat(vj.needs || []).includes('sync') && String(vj.if || '').replace(/\$\{\{|\}\}/g, '').trim() === "inputs.worker == 'field-deploy'", JSON.stringify(vj && { needs: vj.needs, if: vj.if }));
  check('S10 verify-courier alone gets id-token: write', !!vj && (vj.permissions || {})['id-token'] === 'write', JSON.stringify(vj && vj.permissions));
  const opts = doc.on?.workflow_dispatch?.inputs?.worker?.options ?? doc[true]?.workflow_dispatch?.inputs?.worker?.options ?? [];
  check('S11 the worker choice offers exactly field-relay-nba, field-claude-proxy, field-deploy', JSON.stringify(opts) === JSON.stringify(['field-relay-nba', 'field-claude-proxy', 'field-deploy']), JSON.stringify(opts));
  const idx = (id) => doc.jobs.sync.steps.findIndex((s) => id(s));
  check('S12 the resolve step runs before the sync step', idx((s) => s.id === 'target') >= 0 && idx((s) => s.id === 'target') < idx((s) => typeof s.run === 'string' && s.run.includes('api.cloudflare.com')), '');

  // --- the verify job
  const vStep = vj && vj.steps.find((s) => typeof s.run === 'string' && s.run.includes('/delete'));
  if (!vStep) { check('V0  verify-courier has a step that calls /delete', false, 'no such step'); }
  else {
    const OIDC = JSON.stringify({ value: 'stand-in-oidc-jwt' });
    const ctx = { inputs: { secret_name: 'RELAY_GH_PAT', worker: 'field-deploy' }, secrets: {}, outputs: {} };
    const absent = '{"ok":true,"message":"outbox/.courier-liveness-x already absent in jeffunglesbee-create/field-relay-nba"}';
    const run = (script) => { fs.rmSync(path.join(work, 'x'), { force: true }); return runStep(vStep, ctx, script, work); };
    const fresh = (script) => { for (const f of fs.readdirSync(work)) if (f.endsWith('.courier')) fs.rmSync(path.join(work, f)); return run(script); };

    let r = fresh({ oidc: OIDC, courier: [absent] });
    const c = r.courierCalls[0];
    const b = c ? bodyOf(c) : null;
    check('V1  "ok":true + already absent -> exit 0 after one call', r.status === 0 && r.courierCalls.length === 1, `status ${r.status}, courier calls ${r.courierCalls.length}`);
    check('V1b the probe targets /delete of an outbox/.courier-liveness-<uuid> path in field-relay-nba, nothing else', !!b && urlOf(c) === 'https://field-deploy.jeffunglesbee.workers.dev/delete' && b.owner === 'jeffunglesbee-create' && b.repo === 'field-relay-nba' && /^outbox\/\.courier-liveness-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(b.file), `url ${c && urlOf(c)}, body ${JSON.stringify(b)}`);
    check('V1c the OIDC token is sent as the bearer and is masked in the log', !!c && c.includes('Authorization: Bearer stand-in-oidc-jwt') && r.out.includes('::add-mask::stand-in-oidc-jwt'), '');

    r = fresh({ oidc: OIDC, courier: ['{"ok":false,"error":"Public key 401: Bad credentials"}'] });
    check('V2  a dead PAT ("ok":false, 401) -> exit 1 after six calls', r.status !== 0 && r.courierCalls.length === 6, `status ${r.status}, courier calls ${r.courierCalls.length}`);

    r = fresh({ oidc: OIDC, courier: ['{"ok":true,"message":"Deleted outbox/x from jeffunglesbee-create/field-relay-nba"}'] });
    check('V3  the path existed and was deleted -> exit 1 on the FIRST call (no retry on a destructive answer)', r.status !== 0 && r.courierCalls.length === 1, `status ${r.status}, courier calls ${r.courierCalls.length}`);

    r = fresh({ oidc: OIDC, courier: ['{"ok":true,"message":"Pushed something"}'] });
    check('V4  ok:true without "already absent" is not enough -> exit 1', r.status !== 0, `status ${r.status}`);

    r = fresh({ oidc: OIDC, courier: ['{"ok":false,"error":"already absent"}'] });
    check('V5  "already absent" without ok:true is not enough -> exit 1', r.status !== 0, `status ${r.status}`);

    r = fresh({ oidc: OIDC, courier: ['{"ok":false,"error":"GET failed: x"}', absent] });
    check('V6  a transient failure then success -> exit 0 after two calls (the retry is real)', r.status === 0 && r.courierCalls.length === 2, `status ${r.status}, courier calls ${r.courierCalls.length}`);

    r = fresh({ oidc: '{"value":null}', courier: [absent] });
    check('V7  no OIDC token -> exit 1 and the Courier is never called', r.status !== 0 && r.courierCalls.length === 0, `status ${r.status}, courier calls ${r.courierCalls.length}`);
  }
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

console.log(rows.join('\n'));
console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'}  sync-secret-wiring: ${total - failed} of ${total} checks passed; network stubbed (curl, sleep), YAML parsed and each run: executed under bash; nothing reached Cloudflare or GitHub`);
process.exit(failed === 0 ? 0 : 1);
