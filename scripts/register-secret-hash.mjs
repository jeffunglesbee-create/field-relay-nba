#!/usr/bin/env node
// File the SHA-256 of a live secret in docs/exposed-secrets.sha256 at ZERO occurrences, so its literal can never be committed.
//
// Written 2026-12-12 (docs/CC-CMD-2026-12-12-pat-regenerated-install.md, task 6). The owner regenerated the classic token "FIELD Deploy"
// and installed the new value as the Actions secret RELAY_GH_PAT. The old value's hash is already in the registry at zero. This files the
// NEW value's hash the same way, and only a runner can: the value exists nowhere else, GitHub shows it once, the owner never wrote it down.
//
// WHAT IT PRINTS, AND ONLY THIS: the SHA-256, the registry line it wrote or found, and the reason it refused. The value is read from the
// environment and hashed; it is never printed, and a label that contains it is refused before anything is written.
//
// THE GATE, enforced here and not in the workflow: a probe record (pat-identity-probe.mjs --json) must say that a fresh GET /user answered
// 200 with the verdict DIFFERENT-PROFILE (isLiveRecord). A dead value, the exposed profile still authenticating, an inconclusive probe, a
// missing or malformed record: nothing is written. An empty value is refused too: the hash of the empty string must never be registered.
//
// Exit codes: 0 the line was written, or the hash was already registered (nothing changed); 4 the gate is shut; 1 an error (unreadable
// record, missing registry, empty value, a bad label).
//
// Usage:  node scripts/register-secret-hash.mjs --env NAME --gate RECORD.json --registry FILE --label TEXT
//         node scripts/register-secret-hash.mjs --self-test

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isLiveRecord } from './pat-identity-probe.mjs';

export const sha256 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

// The registry's own line shape (scripts/check-exposed-secrets.mjs parseManifest): `<sha256>  <max>  <name>`; blanks and `#` lines ignored.
export function entriesOf(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (t.length === 0 || t.startsWith('#')) continue;
    const m = t.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
    if (m) out.push({ sha: m[1], max: Number(m[2]), name: m[3].trim() });
  }
  return out;
}

// decide(): the whole decision, with the record, the value and the registry text passed in so the self-test can drive it.
// Returns { code, message, newText } where newText is null unless the registry is to change.
export function decide({ secret, record, registryText, label }) {
  let live;
  try { live = isLiveRecord(record); } catch (e) { return { code: 1, message: `the gate record is not usable: ${e.message}`, newText: null }; }
  if (!live) return { code: 4, message: `the gate is shut: the probe record says ${record.verdict} with status ${record.status}, not a live DIFFERENT-PROFILE. Nothing was written.`, newText: null };
  if (typeof secret !== 'string' || secret.length === 0) return { code: 1, message: 'the secret is not set or is empty. Nothing was written (the hash of nothing is never registered).', newText: null };
  if (typeof label !== 'string' || label.trim().length === 0 || /[\r\n]/.test(label) || label.includes(secret)) return { code: 1, message: 'the label is empty, spans lines or contains the value. Nothing was written.', newText: null };
  const hash = sha256(secret);
  const existing = entriesOf(registryText).find((e) => e.sha === hash);
  if (existing !== undefined) return { code: 0, message: `already registered: sha256 ${hash} at max ${existing.max} as "${existing.name}". Nothing changed.`, newText: null };
  const glue = registryText.endsWith('\n') || registryText === '' ? '' : '\n';
  return { code: 0, message: `registered sha256 ${hash} at max 0 as "${label}"`, newText: `${registryText}${glue}${hash}  0  ${label}\n` };
}

// ---------------------------------------------------------------- self-test
function selfTest() {
  let fail = 0;
  const check = (name, ok, detail) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) { console.log(`      -> ${detail}`); fail++; } };
  // Built at run time so no token-shaped literal is committed.
  const canary = ['ghp', 'REGISTERCANARY'.repeat(3) + 'zz'].join('_');
  const want = crypto.createHash('sha256').update(canary, 'utf8').digest('hex');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'register-hash-'));
  const seed = '# header\n' + 'a'.repeat(64) + '  3  some other secret\n';
  const label = 'RELAY_GH_PAT (self-test label)';
  const everything = [];
  const cli = ({ env, record, registry = seed, labelText = label, makeRegistry = true }) => {
    const gate = path.join(dir, 'record.json');
    const reg = path.join(dir, 'registry.txt');
    if (typeof record === 'string') fs.writeFileSync(gate, record); else fs.writeFileSync(gate, JSON.stringify(record));
    fs.rmSync(reg, { force: true });
    if (makeRegistry) fs.writeFileSync(reg, registry);
    const childEnv = { PATH: process.env.PATH };
    if (env !== undefined) childEnv.CANARY_SECRET = env;
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--env', 'CANARY_SECRET', '--gate', gate, '--registry', reg, '--label', labelText], { encoding: 'utf8', env: childEnv });
    const out = `${r.stdout}${r.stderr}`;
    everything.push(out);
    return { status: r.status, out, after: fs.existsSync(reg) ? fs.readFileSync(reg, 'utf8') : null };
  };
  const live = { verdict: 'DIFFERENT-PROFILE', status: 200 };

  // R1 a live value is filed at zero, with the right hash, as exactly one new line
  let r = cli({ env: canary, record: live });
  check('R1a a live value exits 0', r.status === 0, `exit ${r.status}: ${r.out}`);
  check('R1b exactly one line was appended, the hash is SHA-256 of the value, the maximum is 0', r.after === `${seed}${want}  0  ${label}\n`, JSON.stringify(r.after));
  check('R1c the entry parses with the registry\'s own line shape', typeof r.after === 'string' && entriesOf(r.after).some((e) => e.sha === want && e.max === 0), 'not parsed');

  // R2 to R4 the gate: nothing is written for anything but a live DIFFERENT-PROFILE
  for (const [name, rec] of [['DEAD', { verdict: 'DEAD', status: 401 }], ['MATCHES-EXPOSED-PROFILE (the old value may still be live)', { verdict: 'MATCHES-EXPOSED-PROFILE', status: 200 }], ['INCONCLUSIVE', { verdict: 'INCONCLUSIVE', status: 503 }], ['DIFFERENT-PROFILE without a 200', { verdict: 'DIFFERENT-PROFILE', status: 403 }]]) {
    r = cli({ env: canary, record: rec });
    check(`R2 ${name}: exit 4, registry byte-identical`, r.status === 4 && r.after === seed, `exit ${r.status}, ${JSON.stringify(r.after)}`);
  }

  // R5 a record that is not a record is an error, not a no, and writes nothing
  for (const [name, rec] of [['text that is not JSON', '{not json'], ['an empty object', '{}'], ['a record with no status', JSON.stringify({ verdict: 'DIFFERENT-PROFILE' })]]) {
    r = cli({ env: canary, record: rec });
    check(`R5 ${name}: exit 1, registry byte-identical`, r.status === 1 && r.after === seed, `exit ${r.status}, ${JSON.stringify(r.after)}`);
  }

  // R6 an unset or empty value is refused (the hash of nothing is never registered)
  r = cli({ env: undefined, record: live });
  check('R6a an unset value: exit 1, registry byte-identical, refused by the value check', r.status === 1 && r.after === seed && /secret is not set or is empty/.test(r.out), `exit ${r.status}, ${r.out}`);
  r = cli({ env: '', record: live });
  // The label check also refuses an empty value (every string includes ''), so exit code and file alone cannot tell the two checks apart: the message does.
  check('R6b an empty value: exit 1, registry byte-identical, refused by the value check and not by the label check', r.status === 1 && r.after === seed && /secret is not set or is empty/.test(r.out), `exit ${r.status}, ${r.out}`);
  check('R6c the hash of the empty string is never in the registry', typeof r.after === 'string' && !r.after.includes(sha256('')), 'registered');

  // R7 filing the same value twice changes nothing the second time
  const once = `${seed}${want}  0  ${label}\n`;
  r = cli({ env: canary, record: live, registry: once });
  check('R7 an already-registered hash: exit 0, registry byte-identical, and it says so', r.status === 0 && r.after === once && /already registered/.test(r.out), `exit ${r.status}, ${r.out}`);

  // R8 a registry with no trailing newline keeps its last line intact
  const noNl = seed.replace(/\n$/, '');
  r = cli({ env: canary, record: live, registry: noNl });
  check('R8 no trailing newline: the old last line is intact and the new line is its own line', r.after === `${noNl}\n${want}  0  ${label}\n`, JSON.stringify(r.after));

  // R9 a label that carries the value or spans lines is refused
  r = cli({ env: canary, record: live, labelText: `leaked ${canary}` });
  check('R9a a label containing the value: exit 1, registry byte-identical', r.status === 1 && r.after === seed, `exit ${r.status}, ${JSON.stringify(r.after)}`);
  r = cli({ env: canary, record: live, labelText: 'two\nlines' });
  check('R9b a label spanning lines: exit 1, registry byte-identical', r.status === 1 && r.after === seed, `exit ${r.status}, ${JSON.stringify(r.after)}`);

  // R10 a missing registry is an error and is not created
  r = cli({ env: canary, record: live, makeRegistry: false });
  check('R10 no registry file: exit 1, the file is not created, and it says not found', r.status === 1 && r.after === null && /registry not found/.test(r.out), `exit ${r.status}, ${r.out}`);

  // R11 across every run above, nothing printed contains the value
  check('R11 the value appears in no output of any run', everything.every((o) => !o.includes(canary)), 'the value was printed');

  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\nself-test: ${fail === 0 ? 'ALL PASS' : `${fail} FAILED`}`);
  return fail === 0 ? 0 : 1;
}

// ---------------------------------------------------------------- main
function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--self-test')) return selfTest();
  const arg = (flag) => { const at = argv.indexOf(flag); return at === -1 ? undefined : argv[at + 1]; };
  const envName = arg('--env');
  const gatePath = arg('--gate');
  const registryPath = arg('--registry');
  const label = arg('--label');
  if (envName === undefined || gatePath === undefined || registryPath === undefined || label === undefined) {
    console.log('usage: register-secret-hash.mjs --env NAME --gate RECORD.json --registry FILE --label TEXT');
    return 1;
  }
  let record;
  try { record = JSON.parse(fs.readFileSync(gatePath, 'utf8')); } catch (e) { console.log(`register-secret-hash: cannot read the gate record ${gatePath}: ${e.message}`); return 1; }
  if (!fs.existsSync(registryPath)) { console.log(`register-secret-hash: registry not found: ${registryPath}. Nothing was written.`); return 1; }
  const registryText = fs.readFileSync(registryPath, 'utf8');
  const d = decide({ secret: process.env[envName], record, registryText, label });
  if (d.newText !== null) fs.writeFileSync(registryPath, d.newText);
  console.log(`register-secret-hash: ${d.message}`);
  console.log(`COVERAGE              hashed 1 value (${envName}) and checked 1 registry (${registryPath}). NOT checked: whether any other copy of the value exists; that is check-exposed-secrets.mjs and secret-history-scan.mjs, run after this.`);
  return d.code;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main());
