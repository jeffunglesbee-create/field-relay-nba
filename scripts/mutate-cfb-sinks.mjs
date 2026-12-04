#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-cfb-sinks.mjs: each mutation breaks one SINK (a place the key could leave the process) in a copy of the probe or the verifier, and the check, aimed at the copy
 * through PROBE_SCRIPT / VERIFY_SCRIPT, must go red. The probe and the verifier layer their redaction (at parse time, at print time, at the artifact, then a scan before the write), so one layer
 * alone is absorbed by the next: a mutation here removes the layers that would absorb it, in the same copy (several anchors, applied in order, each found exactly once). CAUGHT only when an
 * assertion failed ("N of M passed." with N < M and a FAIL line); a crash or a timeout is a harness error, not a catch; an anchor that is missing or not unique applies nothing and fails by name.
 */
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const dir = mkdtempSync(join(tmpdir(), 'mutate-cfb-sinks-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const SRC = { probe: readFileSync('scripts/cfbd-source-probe.mjs', 'utf8'), verify: readFileSync('scripts/cfb-live-verify.mjs', 'utf8') };
const run = (env) => {
  let out = '', code = 0;
  try { out = execFileSync(process.execPath, ['scripts/check-cfb-sinks.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 240000, env: { ...process.env, ...env } }); }
  catch (e) { out = String(e.stdout === undefined ? '' : e.stdout); code = e.status === undefined || e.status === null ? 1 : e.status; }
  const m = /^(\d+) of (\d+) passed\.$/m.exec(out);
  if (code === 0) return m && m[1] === m[2] ? 'pass' : 'error';
  return m && Number(m[1]) < Number(m[2]) && /^FAIL  /m.test(out) ? 'red' : 'error';
};
if (run({}) !== 'pass') { console.log('FAIL: the check is already red on clean source.'); process.exit(1); }
console.log('baseline: the check passes on clean source\n');

// the probe's parse-time sinks, named once
const P_LINE = ["const line = (s = '') => console.log(redact(s, KEY))", "const line = (s = '') => console.log(s)"];
const P_HEAD = ["headers[k] = redact(v, KEY)", "headers[k] = v"];
const P_JSON = ["json = redactDeep(JSON.parse(text), KEY)", "json = JSON.parse(text)"];
const P_ERRT = ["errorText: r.ok ? null : redact(text, KEY).slice(0, 300)", "errorText: r.ok ? null : text.slice(0, 300)"];
const P_ERR = ["error: redact(e.message, KEY)", "error: e.message"];
const P_ART = ["const text = redact(JSON.stringify(redactDeep(out, key), null, 2), key)", "const text = JSON.stringify(out, null, 2)"];
const P_LEAK = ["return { text, leaked: leakedIn(text, key) }", "return { text, leaked: false }"];
const V_REDACT = ["const redact = (s) => keyForms(KEY).sort((a, b) => b.length - a.length).reduce((t, f) => t.split(f).join('[KEY]'), String(s))", "const redact = (s) => String(s)"];
const V_ART = ["const text = redact(JSON.stringify(redactDeep({ at:", "const text = (JSON.stringify(((o) => o)({ at:"];
const V_SCAN = ["if (KEY && keyForms(KEY).some((f) => text.includes(f))) { console.error(", "if (false) { console.error("];

const M = [
  ['probe', 'nothing is redacted at parse or print time (the stdout leaks)', [P_LINE, P_HEAD, P_JSON, P_ERRT, P_ERR]],
  ['probe', 'nothing is redacted anywhere and the scan is off (the artifact leaks)', [P_HEAD, P_JSON, P_ERRT, P_ERR, P_ART, P_LEAK]],
  ['probe', 'the scan is the only thing left: it must refuse the artifact (nothing written) and that is not the clean world', [P_HEAD, P_JSON, P_ERRT, P_ERR, P_ART]],
  ['probe', 'the key is sent to ESPN too', [["const r = await fetch(url, { signal: AbortSignal.timeout(45000) })", "const r = await fetch(url, { headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(45000) })"]]],
  ['probe', 'the key is put in the vendor URL', [["const r = await fetch(CFBD + path, {", "const r = await fetch(CFBD + path + (path.includes('?') ? '&' : '?') + 'api_key=' + KEY, {"]]],
  ['probe', 'a surrounding newline is sent with the key', [["typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined", "typeof raw === 'string' && raw.trim() !== '' ? raw : undefined"]]],
  ['probe', 'a rejected fetch\'s message is printed raw and not redacted anywhere', [P_LINE, P_ERR, P_ART, P_LEAK]],
  ['verify', 'nothing is redacted (stdout and artifact leak)', [V_REDACT, V_ART, V_SCAN]],
  ['verify', 'the printed detail is not redacted', [["${redact(c.detail)}", "${c.detail}"]]],
  ['verify', 'the artifact is written without redaction and the scan is off', [V_ART, V_SCAN]],
  ['verify', 'the artifact is written without redaction, the scan is the only thing left (nothing is written: not the clean world)', [V_ART]],
  ['verify', 'an Authorization header is sent', [["const r = await fetch(url, { signal: AbortSignal.timeout(30000) })", "const r = await fetch(url, { headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(30000) })"]]],
];

let caught = 0, bad = 0;
for (const [which, label, pairs] of M) {
  let text = SRC[which], err = null;
  for (const [a, b] of pairs) {
    const n = text.split(a).length - 1;
    if (n !== 1) { err = `anchor found ${n} times: ${a.slice(0, 60)}`; break; }
    text = text.replace(a, () => b);
  }
  if (err) { bad++; console.log(`NOT APPLIED  ${label}  (${err})`); continue; }
  const f = join(dir, `${which}-${caught + bad}.mjs`); writeFileSync(f, text);
  const v = run(which === 'probe' ? { PROBE_SCRIPT: f } : { VERIFY_SCRIPT: f });
  if (v === 'red') { caught++; console.log(`CAUGHT       [${which}] ${label}`); } else { bad++; console.log(`${v === 'pass' ? 'NOT CAUGHT ' : 'HARNESS ERR '}  [${which}] ${label}`); }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${bad} not caught, not applied or errored`);
process.exit(bad === 0 ? 0 : 1);
