#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-cbb-sinks.mjs (the key never leaves, end to end).
 *
 * Each mutation changes ONE thing in a copy of scripts/cbb-source-probe.mjs or scripts/cbb-live-verify.mjs, or two parallel lists of anchors for a change that needs two places,
 * and the check, aimed at the copy through PROBE_SCRIPT / VERIFY_SCRIPT, must go red. CAUGHT means an assertion failed ("N of M passed." with N < M and a FAIL line); a crash or
 * a timeout is a harness error, not a catch. A mutation whose anchor is missing or not unique applies NOTHING and fails the harness by name.
 *
 * LAYERS. The probe redacts the same text three times: when the vendor's JSON is parsed (value by value, before anything serializes it), in line() when it prints, and on the
 * serialized artifact. Removing ONE layer changes nothing observable, because the others still cover it: those mutants are listed as 'equivalent' and REQUIRED to pass, which is the
 * proof that the layer is redundant (a listed-equivalent mutant that is caught means the list is wrong; one that is not applied fails the harness). The claim that the layers
 * matter is carried by the COMBINED mutants, which remove several at once and must be caught.
 *
 * Every mutant is a way for the key to leave that the scripts' own --self-test cases (which call redact() and keyForms() on strings) cannot see: a sink that stops redacting,
 * a spelling that is dropped, an order that leaves the middle of the key behind, a key sent where it must not go, an absent key that is sent anyway.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const born = [];
process.on('exit', () => { for (const p of born) rmSync(p, { force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

const FILES = { probe: 'scripts/cbb-source-probe.mjs', verify: 'scripts/cbb-live-verify.mjs' };
const texts = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, readFileSync(f, 'utf8')]));
const copy = (which, text) => { const p = join('scripts', `.mutant-sinks-${which}-${Math.random().toString(36).slice(2, 8)}.mjs`); writeFileSync(p, text); born.push(p); return resolve(p); };

let lastErr = '';
const run = (env) => {
  let out = '', code = 0; lastErr = '';
  try { out = execFileSync(process.execPath, ['scripts/check-cbb-sinks.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 240000, env: { ...process.env, ...env } }); }
  catch (e) { out = String(e.stdout === undefined ? '' : e.stdout); code = e.status === undefined || e.status === null ? 1 : e.status; lastErr = String(e.stderr || '').trim().split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 300); }
  const m = /^(\d+) of (\d+) passed\.$/m.exec(out);
  if (code === 0) return m && m[1] === m[2] ? 'pass' : 'error';
  return m && Number(m[1]) < Number(m[2]) && /^FAIL  /m.test(out) ? 'red' : 'error';
};

if (run({}) !== 'pass') { console.log('FAIL: the check is already red on clean source.'); process.exit(1); }
if (run({ PROBE_SCRIPT: copy('probe', texts.probe), VERIFY_SCRIPT: copy('verify', texts.verify) }) !== 'pass') { console.log('FAIL: UNMUTATED copies at the mutant location are red, so no verdict below would mean anything.'); process.exit(1); }
console.log('baseline: the check passes on the current scripts and on unmutated copies at the mutant location\n');

const P = 'probe', V = 'verify';
// The three layers between a vendor's echo and the artifact: the value-by-value redaction when the JSON is parsed, the same for an error body and for headers, and the redaction of the final text.
const ARTIFACT_OFF = [
  ["json = redactDeep(JSON.parse(text), KEY)", "json = JSON.parse(text)"],
  ["errorText: r.ok ? null : redact(text, KEY).slice(0, 300)", "errorText: r.ok ? null : text.slice(0, 300)"],
  ["headers[k] = redact(v, KEY)", "headers[k] = v"],
  ["const text = redact(JSON.stringify(redactDeep(out, KEY), null, 2), KEY)", "const text = JSON.stringify(out, null, 2)"],
];
const FORMS_SET = "new Set([key, JSON.stringify(key).slice(1, -1), encodeURIComponent(key)])";
const M = [
  // ── the probe: it SENDS the key ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  [P, 'line() prints without redacting AND vendor JSON is not redacted when parsed', ["const line = (s = '') => console.log(redact(s, KEY))", "json = redactDeep(JSON.parse(text), KEY)"], ["const line = (s = '') => console.log(s)", "json = JSON.parse(text)"]],
  [P, 'the artifact is written without the final redaction AND vendor JSON is not redacted when parsed', ["const text = redact(JSON.stringify(redactDeep(out, KEY), null, 2), KEY)", "json = redactDeep(JSON.parse(text), KEY)"], ["const text = JSON.stringify(out, null, 2)", "json = JSON.parse(text)"]],
  [P, 'a vendor error body is kept whole AND line() and the artifact do not redact', ["errorText: r.ok ? null : redact(text, KEY).slice(0, 300)", "const line = (s = '') => console.log(redact(s, KEY))", "const text = redact(JSON.stringify(redactDeep(out, KEY), null, 2), KEY)"], ["errorText: r.ok ? null : text.slice(0, 300)", "const line = (s = '') => console.log(s)", "const text = JSON.stringify(out, null, 2)"]],
  [P, 'a vendor response header is kept whole AND line() and the artifact do not redact', ["headers[k] = redact(v, KEY)", "const line = (s = '') => console.log(redact(s, KEY))", "const text = redact(JSON.stringify(redactDeep(out, KEY), null, 2), KEY)"], ["headers[k] = v", "const line = (s = '') => console.log(s)", "const text = JSON.stringify(out, null, 2)"]],
  [P, 'line() prints without redacting', "const line = (s = '') => console.log(redact(s, KEY))", "const line = (s = '') => console.log(s)", 'equivalent'],
  [P, 'the artifact is written without the final redaction', "const text = redact(JSON.stringify(redactDeep(out, KEY), null, 2), KEY)", "const text = JSON.stringify(out, null, 2)", 'equivalent'],
  [P, 'the artifact carries the key AND the scan that should stop it exits 0 instead of 2', ARTIFACT_OFF.map((x) => x[0]).concat(["process.exit(2) }\nwriteFileSync(file, text)"]), ARTIFACT_OFF.map((x) => x[1]).concat(["process.exit(0) }\nwriteFileSync(file, text)"])],
  [P, 'the artifact carries the key (three layers off) and the scan stops it: nothing is written and the run exits 2', ARTIFACT_OFF.map((x) => x[0]), ARTIFACT_OFF.map((x) => x[1])],
  [P, 'the artifact carries the key and the scan comes AFTER the write (the file is left on disk)', ARTIFACT_OFF.map((x) => x[0]).concat(["if (KEY && forms(KEY).some((f) => text.includes(f))) { console.error('FATAL: the key is in the artifact; it was NOT written'); process.exit(2) }\nwriteFileSync(file, text)"]), ARTIFACT_OFF.map((x) => x[1]).concat(["writeFileSync(file, text)\nif (KEY && forms(KEY).some((f) => text.includes(f))) { console.error('FATAL: the key is in the artifact; it was NOT written'); process.exit(2) }"])],
  [P, 'the scan looks for no spelling at all', "if (KEY && forms(KEY).some((f) => text.includes(f))) {", "if (false) {", 'equivalent'],
  [P, 'a /scoreboard row that is null throws', "hist(c.json.map((g) => g?.status))", "hist(c.json.map((g) => g.status))"],
  [P, 'a throw in the metered loop is not caught (the measurements are lost)', ["hist(c.json.map((g) => g?.status))", "   } catch (e) { out.cbbd.error = redact(String(e && e.message), KEY);"], ["hist(c.json.map((g) => g.status))", "   } catch (e) { throw e; out.cbbd.error = redact(String(e && e.message), KEY);"]],
  [P, 'no groups=50 read answering is not a failure', "if (espnReads.groupsAnswered === 0) {", "if (false) {"],
  [P, 'the NOT OBSERVABLE line for ESPN is not printed', "line('NOT OBSERVABLE: no groups=50&limit=400 read answered, so nothing about the Division I board was measured.'); ", ""],
  [P, 'no COVERAGE line', "line(`COVERAGE: ESPN reads answered", "(() => {})(`COVERAGE: ESPN reads answered"],
  [P, 'a refused key (/info 401) is not a failure', "if (!info || info.status !== 200) {", "if (false) {"],
  [P, 'redact() is the identity', "export const redact = (text, key) => forms(key).reduce((t, f) => t.split(f).join('[KEY]'), String(text))", "export const redact = (text, key) => String(text)"],
  [P, 'forms: no JSON-escaped spelling', FORMS_SET, "new Set([key, encodeURIComponent(key)])"],
  [P, 'forms: no URL-encoded spelling', FORMS_SET, "new Set([key, JSON.stringify(key).slice(1, -1)])"],
  [P, 'forms: no first/last-8 pieces', "if (key.length >= 16) { f.add(key.slice(0, 8)); f.add(key.slice(-8)) }", ""],
  [P, 'forms: no first-8 piece', "f.add(key.slice(0, 8)); f.add(key.slice(-8))", "f.add(key.slice(-8))"],
  [P, 'forms: no last-8 piece', "f.add(key.slice(0, 8)); f.add(key.slice(-8))", "f.add(key.slice(0, 8))"],
  [P, 'forms: shortest first (the pieces go before the whole key and leave its middle)', ".sort((a, b) => b.length - a.length)", ".sort((a, b) => a.length - b.length)"],
  [P, 'vendor JSON is not redacted when it is parsed', "json = redactDeep(JSON.parse(text), KEY)", "json = JSON.parse(text)"],
  [P, 'redactDeep leaves object keys alone', "[redact(k, key), redactDeep(x, key)]", "[k, redactDeep(x, key)]"],
  [P, 'redactDeep does not descend into arrays', "Array.isArray(v) ? v.map((x) => redactDeep(x, key))", "Array.isArray(v) ? v"],
  [P, 'redactDeep does not descend into objects', ": v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [redact(k, key), redactDeep(x, key)]))", ": v && typeof v === 'object' ? v"],
  [P, 'redactDeep does not redact strings', "(typeof v === 'string' ? redact(v, key)", "(typeof v === 'string' ? v"],
  [P, 'a vendor error body is kept whole', "errorText: r.ok ? null : redact(text, KEY).slice(0, 300)", "errorText: r.ok ? null : text.slice(0, 300)", 'equivalent'],
  [P, 'a vendor response header is kept without redaction', "headers[k] = redact(v, KEY)", "headers[k] = v", 'equivalent'],
  [P, 'the secret is not trimmed before it is sent', "? raw.trim() : undefined)", "? raw : undefined)"],
  [P, 'an absent secret still goes to the vendor (Bearer undefined)', "if (!KEY) {", "if (false) {"],
  [P, 'the key rides in the vendor URL', "fetch(CBBD + path, {", "fetch(CBBD + path + (path.includes('?') ? '&' : '?') + 'k=' + KEY, {"],
  [P, 'the key is sent to ESPN too', "const r = await fetch(url, { signal: AbortSignal.timeout(20000) })", "const r = await fetch(url, { headers: { Authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(20000) })"],
  [P, 'an absent secret is a success (exit 0)', "if (!KEY) process.exit(1)", "if (!KEY) process.exit(0)"],
  // ── the verifier: it sends NO key, and searches what the relay answers for it ─────────────────────────────────────────────────────────────────────────────────
  [V, 'redact() is the identity', "const redact = (s) => [...keyForms(KEY), ...keyForms(ADMIN)].sort((a, b) => b.length - a.length).reduce((t, f) => t.split(f).join('[KEY]'), String(s))", "const redact = (s) => String(s)"],
  [V, 'redact() puts the pieces before the whole key', "const redact = (s) => [...keyForms(KEY), ...keyForms(ADMIN)].sort((a, b) => b.length - a.length)", "const redact = (s) => [...keyForms(KEY), ...keyForms(ADMIN)].sort((a, b) => a.length - b.length)"],
  [V, 'redact() forgets the admin bearer (the key only)', "const redact = (s) => [...keyForms(KEY), ...keyForms(ADMIN)]", "const redact = (s) => [...keyForms(KEY)]"],
  [V, 'redact() forgets the CBBD key (the admin bearer only)', "const redact = (s) => [...keyForms(KEY), ...keyForms(ADMIN)]", "const redact = (s) => [...keyForms(ADMIN)]"],
  [V, 'the artifact is not redacted at all', "writeFileSync(file, redact(JSON.stringify(redactDeep(", "writeFileSync(file, (JSON.stringify(("],
  [V, 'the artifact is redacted only after it is serialized', "writeFileSync(file, redact(JSON.stringify(redactDeep({ at:", "writeFileSync(file, redact(JSON.stringify(({ at:"],
  [V, 'the printed detail is not redacted', "${c.id.padEnd(26)} ${redact(c.detail)}", "${c.id.padEnd(26)} ${c.detail}"],
  [V, 'redactDeep does not descend into objects', "v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [redact(k), redactDeep(x)])) : v)", "v)"],
  [V, 'redactDeep does not redact strings', "(typeof v === 'string' ? redact(v) :", "(typeof v === 'string' ? v :"],
  [V, 'keyForms: no JSON-escaped spelling', FORMS_SET, "new Set([key, encodeURIComponent(key)])"],
  [V, 'keyForms: no URL-encoded spelling', FORMS_SET, "new Set([key, JSON.stringify(key).slice(1, -1)])"],
  [V, 'keyForms: no 12-character piece', "if (key.length >= 16) f.add(key.slice(0, 12))", ""],
  [V, 'the leak check passes when any spelling is absent', "secrets.every((x) => keyForms(x).every((f) => !everything.includes(f)))", "secrets.every((x) => keyForms(x).some((f) => !everything.includes(f)))"],
  [V, 'the leak check does not look for the admin bearer', "const secrets = [ctx.key, ctx.admin].filter(", "const secrets = [ctx.key].filter("],
  [V, 'the leak check does not look for the CBBD key', "const secrets = [ctx.key, ctx.admin].filter(", "const secrets = [ctx.admin].filter("],
  [V, 'the leak check looks at the first secret only', "secrets.every((x) => keyForms(x)", "[secrets[0]].every((x) => keyForms(x)"],
  [V, 'the leak search reads serialized headers (a header spelling is escaped a second time)', "Object.entries(r?.headers ?? {}).map(([k, v]) => `${k}: ${v}`).join('\\n')", "JSON.stringify(r?.headers ?? {})"],
  [V, 'the leak search skips the status text', " + '\\n' + String(r?.status) + '\\n' + ", " + '\\n' + "],
  [V, 'a run with no key passes the leak check', "!!ctx.key && ctx.key.length >= 8 && secrets.every(", "secrets.every("],
  // the admin bearer: it goes to the relay's /cbbd paths and nowhere else, and never in a URL
  [V, 'the verifier sends the CBBD key to the relay instead of the bearer', "headers: auth && ADMIN ? { Authorization: `Bearer ${ADMIN}` } : {}", "headers: { Authorization: `Bearer ${KEY}` }"],
  [V, 'the verifier puts the CBBD key in the relay URL', "await fetch(base + path, {", "await fetch(base + path + (path.includes('?') ? '&' : '?') + 'k=' + KEY, {"],
  [V, 'the verifier puts the admin bearer in the relay URL', "await fetch(base + path, {", "await fetch(base + path + (path.includes('?') ? '&' : '?') + 'b=' + encodeURIComponent(ADMIN), {"],
  [V, 'the bearer is sent to every host (ESPN too)', "{ auth = base === RELAY && path.startsWith('/cbbd/') } = {}", "{ auth = true } = {}"],
  [V, 'the bearer is sent on every relay path, not only /cbbd', "{ auth = base === RELAY && path.startsWith('/cbbd/') } = {}", "{ auth = base === RELAY } = {}"],
  [V, 'the one anonymous read carries the bearer', "R.anon = await get('/cbbd/conferences', RELAY, { auth: false })", "R.anon = await get('/cbbd/conferences', RELAY, { auth: true })"],
  [V, 'an absent bearer is sent anyway (Bearer undefined)', "headers: auth && ADMIN ? { Authorization: `Bearer ${ADMIN}` } : {}", "headers: auth ? { Authorization: `Bearer ${ADMIN}` } : {}"],
  [V, 'the bearer is never sent', "headers: auth && ADMIN ? { Authorization: `Bearer ${ADMIN}` } : {}", "headers: {}"],
  [V, 'the bearer is not trimmed before it is sent', "ADMIN_RAW.trim() !== '' ? ADMIN_RAW.trim() : undefined", "ADMIN_RAW.trim() !== '' ? ADMIN_RAW : undefined"],
  [V, 'a leak exits 0', "process.exit(verdict.ok ? 0 : 1)", "process.exit(0)"],
  [V, 'every run exits 1, a good one too', "process.exit(verdict.ok ? 0 : 1)", "process.exit(1)"],
  [V, 'the artifact says ok: true whatever the verdict', "ok: verdict.ok, checks: verdict.checks,", "ok: true, checks: verdict.checks,"],
  [V, 'a row that is not an object throws out of judge()', "rows[0] !== null && typeof rows[0] === 'object' && keys.every(", "keys.every("],
  [V, 'a null game throws out of judge()', "const offShape = (g) => !(g && typeof g === 'object' && g.sport === 'cbb'", "const offShape = (g) => !(g.sport === 'cbb'"],
  [V, 'a row that is not an object throws AND the main flow does not catch it', ["rows[0] !== null && typeof rows[0] === 'object' && keys.every(", "try { verdict = judge(R, ctx) } catch (e) {"], ["keys.every(", "verdict = judge(R, ctx); if (false) {"]],
  [V, 'the main flow does not catch a throwing judge', "try { verdict = judge(R, ctx) } catch (e) {", "verdict = judge(R, ctx); if (false) {", 'equivalent'],
  // ── the colours artifact (2026-12-07; field-tonight docs/CC-CMD-2026-12-02-cbb-team-colours.md Task 0): counts, and the names of the sides without both colours ──
  [V, 'colours artifact: sidesOnEspn counts the sides with both', "sidesOnEspn: cc.sides,", "sidesOnEspn: cc.both,"],
  [V, 'colours artifact: sidesWithBothColours counts every side', "sidesWithBothColours: cc.both,", "sidesWithBothColours: cc.sides,"],
  [V, 'colours artifact: the percentage is a tenth of itself', "Math.round((1000 * cc.both) / cc.sides) / 10 : null", "Math.round((1000 * cc.both) / cc.sides) / 100 : null"],
  [V, 'colours artifact: meetsBar is always true', "meetsBar: cc.sides > 0 && cc.both * 100 >= 95 * cc.sides,", "meetsBar: true,"],
  [V, 'colours artifact: meetsBar uses a bar of 40', "meetsBar: cc.sides > 0 && cc.both * 100 >= 95 * cc.sides,", "meetsBar: cc.sides > 0 && cc.both * 100 >= 40 * cc.sides,"],
  [V, 'colours artifact: the relay\'s wrong values are the off-shape count', "relaySidesNotEspnsValue: cc.mismatched,", "relaySidesNotEspnsValue: cc.offShape,"],
  [V, 'colours artifact: the off-shape count is the wrong-value count', "relaySidesOffShape: cc.offShape,", "relaySidesOffShape: cc.mismatched,"],
  [V, 'colours artifact: no sides are named', "sidesWithoutBothColours: cc.lacking }", "sidesWithoutBothColours: [] }"],
  [V, 'colours artifact: the file name carries no date', "const ccFile = `outbox/cbb-colours-probe-${DATE}-${stamp}.json`", "const ccFile = `outbox/cbb-colours-probe-${stamp}.json`"],
  [V, 'colours artifact: written without any redaction (a name that is the key stays)', "writeFileSync(ccFile, redact(JSON.stringify(redactDeep(", "writeFileSync(ccFile, (JSON.stringify(("],
  [V, 'colours artifact: the object is not redacted before it is serialized', "writeFileSync(ccFile, redact(JSON.stringify(redactDeep(", "writeFileSync(ccFile, redact(JSON.stringify((", 'equivalent'],
  [V, 'colours artifact: the serialized text is not redacted', "writeFileSync(ccFile, redact(JSON.stringify(redactDeep(", "writeFileSync(ccFile, (JSON.stringify(redactDeep(", 'equivalent'],

];

let caught = 0, survived = 0, errors = 0, notApplied = 0, equivalent = 0, wrongEquivalent = 0;
for (const [which, label, anchorOrList, toOrList, expect] of M) {
  const pairs = Array.isArray(anchorOrList) ? anchorOrList.map((a, i) => [a, toOrList[i]]) : [[anchorOrList, toOrList]];
  let mutated = texts[which], bad = null;
  for (const [anchor, to] of pairs) {
    const n = mutated.split(anchor).length - 1;
    if (n !== 1) { bad = `anchor found ${n} times in ${FILES[which]}; a mutation that changes nothing proves nothing`; break; }
    const next = mutated.replace(anchor, () => to);
    if (next === mutated) { bad = 'replacement equals the anchor'; break; }
    mutated = next;
  }
  if (bad) { notApplied++; console.log(`NOT APPLIED  [${which}] ${label}  (${bad})`); continue; }
  const env = which === P ? { PROBE_SCRIPT: copy('probe', mutated) } : { VERIFY_SCRIPT: copy('verify', mutated) };
  const v = run(env);
  if (expect === 'equivalent') {
    if (v === 'pass') { equivalent++; console.log(`EQUIVALENT   [${which}] ${label}  (a redundant layer: the others still cover it; the combined mutants above carry the claim that the layers matter)`); }
    else { wrongEquivalent++; console.log(`WRONGLY LISTED EQUIVALENT  [${which}] ${label}  (verdict ${v}: it is not equivalent, or it crashed; list it as a mutant)`); }
    continue;
  }
  if (v === 'red') { caught++; console.log(`CAUGHT       [${which}] ${label}`); }
  else if (v === 'pass') { survived++; console.log(`NOT CAUGHT   [${which}] ${label}`); }
  else { errors++; console.log(`HARNESS ERR  [${which}] ${label}  (the check crashed or timed out: that is not a catch) ${lastErr}`); }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${equivalent} proven equivalent (redundant layers), ${survived} survived, ${errors} harness errors, ${notApplied} not applied, ${wrongEquivalent} wrongly listed equivalent`);
process.exit(survived === 0 && errors === 0 && notApplied === 0 && wrongEquivalent === 0 ? 0 : 1);
