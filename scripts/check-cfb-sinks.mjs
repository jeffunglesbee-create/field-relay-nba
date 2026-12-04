#!/usr/bin/env node
/**
 * THE KEY NEVER LEAVES, end to end, for the two runner scripts that hold or search for the CBBD key on the CFB side (2026-12-04), the same property scripts/check-cbb-sinks.mjs holds for the
 * CBB pair, run the same way: each script AS A CHILD PROCESS with a hostile fetch stub preloaded (--import) that echoes the key at every place a vendor or the relay could (a JSON body, a value, an
 * object KEY, a response header, a rejected fetch's message), then EVERYTHING the child produced (stdout, stderr, every file it wrote) is searched for the key as is, JSON-escaped, URL-encoded, its
 * first and last 8 characters and any 10-character window of it.
 *
 *   scripts/cfbd-source-probe.mjs  SENDS the key (Bearer header, to the vendor) and prints/writes what comes back.
 *   scripts/cfb-live-verify.mjs    sends NO key; it searches what the relay answers for it, and prints/writes what it read.
 *
 * Their own --self-test cases call redact() and the scan on strings. That proves the function, not the program: a `line()` that stopped calling redact(), or an artifact written without it, passes
 * every one of them. A check that only passes proves nothing: scripts/mutate-cfb-sinks.mjs breaks each sink on purpose and requires this to go red. PROBE_SCRIPT and VERIFY_SCRIPT point it at
 * a mutated copy (those scripts import only node: modules, so a copy anywhere runs).
 *
 * COVERAGE is printed at the end, in the same breath as the count (Rule 91).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PROBE = resolve(process.env.PROBE_SCRIPT || 'scripts/cfbd-source-probe.mjs');
const VERIFY = resolve(process.env.VERIFY_SCRIPT || 'scripts/cfb-live-verify.mjs');
const KEY = 'sk-Cf"b\\d/+key=0123456789ABCDEFGHIJ';   // long, printable ASCII, holding a quote, a backslash, a slash, a plus and an equals sign: every spelling differs from the raw one

let total = 0, passed = 0;
const eq = (label, got, want) => { total++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { passed++; return; } console.log(`FAIL  ${label}\n        got  ${g}\n        want ${w}`); };

const dir = mkdtempSync(join(tmpdir(), 'cfb-sinks-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const STUB = join(dir, 'stub.mjs');
writeFileSync(STUB, `
import { appendFileSync } from 'node:fs';
const KEY = process.env.CBBD_API_KEY;
const esc = JSON.stringify(KEY).slice(1, -1), enc = encodeURIComponent(KEY);
const log = (o) => appendFileSync(process.env.STUB_LOG, JSON.stringify(o) + '\\n');
const hostile = (extra = {}) => ({ echo: KEY, escaped: esc, encoded: enc, cut: KEY.slice(0, 12), [KEY]: 'a key as an object key', ...extra });
globalThis.fetch = async (input, init = {}) => {
  const url = String(typeof input === 'string' ? input : input.url);
  const auth = init.headers && (init.headers.Authorization || init.headers.authorization) || null;
  log({ url, auth });
  const h = { 'Content-Type': 'application/json', 'x-leak': KEY, 'x-leak-enc': enc, 'x-calllimit-remaining': '70000' };
  if (url.includes('api.collegefootballdata.com/teams/fbs')) throw new TypeError('network down ' + KEY);   // a rejected fetch whose message carries the key
  if (url.includes('api.collegefootballdata.com')) {
    if (url.endsWith('/info')) return new Response(JSON.stringify(hostile({ remainingCalls: 70000 })), { status: 200, headers: h });
    if (url.includes('/ratings/srs')) return new Response('forbidden ' + KEY.slice(0, 14), { status: 403, headers: h });   // an error body cut mid-key
    return new Response(JSON.stringify([hostile({ team: KEY, year: 2026, elo: 1500, rating: 1, ranking: 1, fpi: 1, school: KEY, id: 1 })]), { status: 200, headers: h });
  }
  if (url.includes('espn.com')) return new Response(JSON.stringify({ events: [{ id: '1', competitions: [{ competitors: [{ team: { id: '1', displayName: KEY } }] }] }], note: KEY }), { status: 200, headers: h });
  if (url.includes('workers.dev')) {
    const cf = { ok: true, season: 2026, at: null, source: KEY, credit: KEY, sides: 1, joined: 1 };
    return new Response(JSON.stringify({ games: [{ id: 'espn:1', home: { name: KEY, teamId: '1', cfbd: { elo: 1, fpi: 1, spRank: 1, spRating: 1, note: KEY } }, away: { name: esc, teamId: enc, cfbd: null } }], count: 1, cfbd: cf, note: KEY }), { status: 200, headers: h });
  }
  throw new Error('stub: unexpected ' + url);
};
`);

const spans = (k) => { const s = new Set([k, JSON.stringify(k).slice(1, -1), encodeURIComponent(k), k.slice(0, 8), k.slice(-8)]); for (let i = 0; i + 10 <= k.length; i++) s.add(k.slice(i, i + 10)); return [...s]; };
const SPANS = spans(KEY);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const leaks = (text) => SPANS.filter((f) => String(text).includes(f)).length;

function child(script, label, envExtra = {}) {
  const cwd = mkdtempSync(join(dir, 'run-'));
  mkdirSync(join(cwd, 'outbox'));
  const STUB_LOG = join(cwd, 'requests.log');
  const r = spawnSync(process.execPath, ['--import', STUB, script], { cwd, encoding: 'utf8', timeout: 60000, env: { ...process.env, CBBD_API_KEY: KEY, STUB_LOG, DATES: '2026-11-28', DATE: '2026-11-28', ...envExtra } });
  const files = existsSync(join(cwd, 'outbox')) ? walk(join(cwd, 'outbox')) : [];
  const written = files.map((f) => ({ f, text: readFileSync(f, 'utf8') }));
  const reqs = existsSync(STUB_LOG) ? readFileSync(STUB_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { label, status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', written, reqs };
}

// 1. the probe, against a vendor that echoes the key everywhere
{
  const c = child(PROBE, 'probe');
  eq('S1 the probe ran (it did not crash before measuring: a probe that never reached the vendor proves nothing about its sinks)', [c.reqs.filter((q) => q.url.includes('api.collegefootballdata.com')).length >= 8, c.status !== null], [true, true]);
  eq('S2 the probe printed no spelling of the key (stdout and stderr), though every vendor body, header and error carried it', [leaks(c.stdout), leaks(c.stderr)], [0, 0]);
  eq('S3 ... and wrote no spelling of the key into any file (the artifact is redacted value by value and key by key, and scanned before it is written)', [c.written.length, c.written.map((w) => leaks(w.text)).reduce((a, b) => a + b, 0)], [c.written.length, 0]);
  eq('S3b ... and it DID write an artifact (a run whose scan refused it, or that wrote nothing, would pass S3 for the wrong reason)', c.written.some((w) => /cfbd-source-probe-.*\.json$/.test(w.f)), true);
  eq('S4 the Bearer key went to the vendor host and nowhere else (not ESPN, not into a URL)', [c.reqs.filter((q) => q.auth !== null).every((q) => new URL(q.url).host === 'api.collegefootballdata.com' && q.auth === `Bearer ${KEY}`), c.reqs.filter((q) => q.auth !== null).length > 0, c.reqs.some((q) => q.url.includes(encodeURIComponent(KEY)) || q.url.includes(KEY))], [true, true, false]);
  eq('S4b ... and ESPN was asked, without the key', [c.reqs.some((q) => q.url.includes('espn.com')), c.reqs.filter((q) => q.url.includes('espn.com')).every((q) => q.auth === null)], [true, true]);
  const blank = child(PROBE, 'probe, blank secret', { CBBD_API_KEY: '  \n ' });
  eq('S5 an empty or blank secret makes no vendor request at all and is a failure, not a silent pass', [blank.reqs.filter((q) => q.url.includes('collegefootballdata.com')).length, blank.status], [0, 1]);
  const nl = child(PROBE, 'probe, key with a trailing newline', { CBBD_API_KEY: KEY + '\n' });
  eq('S6 a surrounding newline is trimmed off what is sent', nl.reqs.filter((q) => q.auth !== null).every((q) => q.auth === `Bearer ${KEY}`) && nl.reqs.filter((q) => q.auth !== null).length > 0, true);
}
// 2. the verifier, against a relay that echoes the key everywhere
{
  const c = child(VERIFY, 'verify');
  eq('S7 the verifier ran and read the relay (a verifier that never read it proves nothing about its sinks)', [c.reqs.filter((q) => q.url.includes('workers.dev')).length >= 3, c.status !== null], [true, true]);
  eq('S8 the verifier printed no spelling of the key, though the relay\'s bodies and headers carried it', [leaks(c.stdout), leaks(c.stderr)], [0, 0]);
  eq('S9 ... and wrote none into any file', c.written.map((w) => leaks(w.text)).reduce((a, b) => a + b, 0), 0);
  eq('S9b ... it DID report the leak: exit 1 with key-in-no-response FAIL, and an artifact WAS written (clean: S9). Exit 2 with no artifact is the scan refusing a redaction that failed, which is not the same world', [c.status, /FAIL\s+key-in-no-response/.test(c.stdout), c.written.some((w) => /cfb-live-verify-.*\.json$/.test(w.f))], [1, true, true]);
  eq('S10 the verifier sends no Authorization header anywhere (it holds the key to search for it, not to use it)', c.reqs.every((q) => q.auth === null), true);
}
console.log(`COVERAGE: ${total} assertions over ${PROBE.endsWith('cfbd-source-probe.mjs') ? 'scripts/cfbd-source-probe.mjs' : 'a mutated copy of the probe'} and ${VERIFY.endsWith('cfb-live-verify.mjs') ? 'scripts/cfb-live-verify.mjs' : 'a mutated copy of the verifier'}, each run as a child process under a hostile fetch stub: a vendor/relay that echoes the key in a body, a value, an object key, a header, a rejected fetch's message and an error body cut mid-key. Every spelling of the key, its 8-character ends and every 10-character window of it are searched in stdout, stderr and every file written. NOT covered: a real vendor's or relay's response, the workflow's own commit step (scripts/check-cbb-commit-step.mjs runs that for cbb-source-probe.yml; the CFBD probe's step is identical text, the CFB verifier's is not run by it), and the Actions log masking of the secret.`);
console.log(`${passed} of ${total} passed.`);
process.exit(passed === total ? 0 : 1);
