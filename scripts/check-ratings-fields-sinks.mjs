#!/usr/bin/env node
/**
 * THE KEY NEVER LEAVES, end to end, for scripts/ratings-fields-probe.mjs (2026-12-12): the probe AS A CHILD PROCESS with a hostile fetch stub preloaded (--import) that echoes the key at every place
 * a vendor could (a JSON body, a value, an object KEY, a response header, a rejected fetch's message, an error body cut mid-key), then EVERYTHING the child produced (stdout, stderr, every file it wrote)
 * is searched for the key as is, JSON-escaped, URL-encoded, its first and last 8 characters and any 10-character window of it. The same property scripts/check-cfb-sinks.mjs holds for the CFBD probe.
 *
 * The probe's own --self-test calls redact() and the scan on strings. That proves the function, not the program: a `line()` that stopped calling redact(), or an artifact written without it, passes
 * every one of them. A check that only passes proves nothing: scripts/mutate-ratings-fields-probe.mjs breaks each sink on purpose and requires this to go red. PROBE_SCRIPT points it at a mutated copy
 * (the probe imports only node: modules, so a copy anywhere runs).
 *
 * A second, CLEAN stub (no echo) shows the happy path does what it says: nine reads, a census per file, the joins, the artifact, and a coverage line whose numerator and denominator are the plan's (Rule 91).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PROBE = resolve(process.env.PROBE_SCRIPT || 'scripts/ratings-fields-probe.mjs');
const KEY = 'sk-Cf"b\\d/+key=0123456789ABCDEFGHIJ';   // long, printable ASCII, holding a quote, a backslash, a slash, a plus and an equals sign: every spelling differs from the raw one

let total = 0, passed = 0;
const eq = (label, got, want) => { total++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { passed++; return; } console.log(`FAIL  ${label}\n        got  ${g}\n        want ${w}`); };

const dir = mkdtempSync(join(tmpdir(), 'ratings-sinks-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const STUB = join(dir, 'stub.mjs');
writeFileSync(STUB, `
import { appendFileSync } from 'node:fs';
const KEY = process.env.CBBD_API_KEY;
const MODE = process.env.STUB_MODE;   // 'hostile' echoes the key everywhere; 'clean' does not
const esc = JSON.stringify(KEY).slice(1, -1), enc = encodeURIComponent(KEY);
const log = (o) => appendFileSync(process.env.STUB_LOG, JSON.stringify(o) + '\\n');
const hostile = (extra = {}) => (MODE === 'hostile' ? { echo: KEY, escaped: esc, encoded: enc, cut: KEY.slice(0, 12), [KEY]: 'a key as an object key', ...extra } : extra);
globalThis.fetch = async (input, init = {}) => {
  const url = String(typeof input === 'string' ? input : input.url);
  const auth = init.headers && (init.headers.Authorization || init.headers.authorization) || null;
  log({ url, auth });
  const h = { 'Content-Type': 'application/json', 'x-calllimit-remaining': '70000', ...(MODE === 'hostile' ? { 'x-leak': KEY, 'x-leak-enc': enc } : {}) };
  const rows = (arr) => new Response(JSON.stringify(arr), { status: 200, headers: h });
  const bad = MODE === 'hostile';
  if (url.includes('api.collegefootballdata.com/teams/fbs')) { if (bad) throw new TypeError('network down ' + KEY); return rows([hostile({ id: 7, school: 'S', conference: 'X' }), hostile({ id: 8, school: 'T', conference: 'X' })]); }
  if (url.includes('api.collegefootballdata.com/ratings/srs')) { if (bad) return new Response('forbidden ' + KEY.slice(0, 14), { status: 403, headers: h }); return rows([hostile({ year: 2026, team: 'S', conference: 'X', division: null, ranking: 1, rating: 2.5 })]); }
  if (url.includes('api.collegefootballdata.com/wepa')) return rows([hostile({ year: 2026, teamId: 7, team: bad ? KEY : 'S', conference: 'X', epa: { total: 1, passing: 2, rushing: 3 } })]);
  if (url.includes('api.collegefootballdata.com')) return rows([hostile({ year: 2026, team: bad ? KEY : 'S', conference: 'X', elo: 1500, rating: 1, ranking: 1, fpi: 1, offense: { rating: 1 }, defense: { havoc: { total: 0.1 } } })]);
  if (url.includes('api.collegebasketballdata.com/teams')) return rows([hostile({ id: 1, sourceId: '9', school: bad ? KEY : 'S', conference: 'X' })]);
  if (url.includes('api.collegebasketballdata.com')) return rows([hostile({ season: 2027, teamId: 1, team: bad ? KEY : 'S', conference: 'X', offensiveRating: 1, defensiveRating: 2, netRating: 3, rankings: { offense: 1, defense: 2, net: 3 } })]);
  throw new Error('stub: unexpected ' + url);
};
`);

const spans = (k) => { const s = new Set([k, JSON.stringify(k).slice(1, -1), encodeURIComponent(k), k.slice(0, 8), k.slice(-8)]); for (let i = 0; i + 10 <= k.length; i++) s.add(k.slice(i, i + 10)); return [...s]; };
const SPANS = spans(KEY);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const leaks = (text) => SPANS.filter((f) => String(text).includes(f)).length;

function child(label, envExtra = {}) {
  const cwd = mkdtempSync(join(dir, 'run-'));
  mkdirSync(join(cwd, 'outbox'));
  const STUB_LOG = join(cwd, 'requests.log');
  const r = spawnSync(process.execPath, ['--import', STUB, PROBE, '2026', '2027'], { cwd, encoding: 'utf8', timeout: 60000, env: { ...process.env, CBBD_API_KEY: KEY, STUB_LOG, STUB_MODE: 'hostile', ...envExtra } });
  const files = existsSync(join(cwd, 'outbox')) ? walk(join(cwd, 'outbox')) : [];
  const written = files.map((f) => ({ f, text: readFileSync(f, 'utf8') }));
  const reqs = existsSync(STUB_LOG) ? readFileSync(STUB_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { label, status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', written, reqs };
}
const vendorHost = (q) => new URL(q.url).host;

// 1. against a vendor that echoes the key everywhere
{
  const c = child('hostile');
  eq('S1 the probe ran and asked every one of the nine reads (a probe that never reached the vendor proves nothing about its sinks)', [c.reqs.length, c.status !== null], [9, true]);
  eq('S2 the probe printed no spelling of the key (stdout and stderr), though every vendor body, header and error carried it', [leaks(c.stdout), leaks(c.stderr)], [0, 0]);
  eq('S3 ... and wrote no spelling of the key into any file (redacted value by value and key by key, and scanned before it is written)', [c.written.length, c.written.map((w) => leaks(w.text)).reduce((a, b) => a + b, 0)], [1, 0]);
  eq('S3b ... and it DID write an artifact named for the probe (a run whose scan refused it, or that wrote nothing, would pass S3 for the wrong reason)', c.written.some((w) => /ratings-fields-probe-.*\.json$/.test(w.f)), true);
  eq('S4 the Bearer key went to the two vendor hosts and nowhere else, as the header and never in a URL', [c.reqs.every((q) => q.auth === `Bearer ${KEY}` && ['api.collegefootballdata.com', 'api.collegebasketballdata.com'].includes(vendorHost(q))), c.reqs.some((q) => q.url.includes(encodeURIComponent(KEY)) || q.url.includes(KEY))], [true, false]);
  eq('S4b ... a read the vendor refused (403) and one that threw (network down) do not stop the others, and the run ends INCOMPLETE (exit 1), not green', [c.stdout.includes('INCOMPLETE'), c.status], [true, 1]);
  const blank = child('blank secret', { CBBD_API_KEY: '  \n ' });
  eq('S5 an empty or blank secret makes no vendor request at all and is a failure, not a silent pass', [blank.reqs.length, blank.status], [0, 1]);
  const nl = child('key with a trailing newline', { CBBD_API_KEY: KEY + '\n' });
  eq('S6 a surrounding newline is trimmed off what is sent', nl.reqs.length > 0 && nl.reqs.every((q) => q.auth === `Bearer ${KEY}`), true);
}
// 2. against a clean vendor: the happy path
{
  const c = child('clean', { STUB_MODE: 'clean' });
  const art = c.written.find((w) => /ratings-fields-probe-.*\.json$/.test(w.f));
  const j = art ? JSON.parse(art.text) : null;
  eq('S7 a clean run exits 0 after nine reads, with the seasons it was given', [c.status, c.reqs.length, j && [j.cfbdSeason, j.cbbdSeason]], [0, 9, [2026, 2027]]);
  eq('S8 ... its coverage line names the reads made against the plan, per vendor, and what was not measured', /COVERAGE: key present: true; reads made: 9 of 9 planned \(answered 200: 9; CBBD 2 of 2, CFBD 7 of 7\); census of 7 of 7 files\. NOT measured:/.test(c.stdout), true);
  eq('S9 ... the artifact holds a census for the seven files and no census for the two team tables', [j && Object.keys(j.files).join(), j && j.files.adjusted.census.paths['rankings.net'] !== undefined, j && j.files.sp.census.paths['defense.havoc.total'] !== undefined], ['adjusted,elo,srs,sp,fpi,core,wepa', true, true]);
  eq('S10 ... and the joins: CBBD by team id and CFBD by school, each with exactly one row for the team the stub holds', [j && j.joins.cbbdAdjustedById.exactlyOne, j && j.joins.cfbd_srs_bySchool.exactlyOne, j && j.joins.cfbd_wepa_byTeamId.exactlyOne], [1, 1, 1]);
  eq('S11 ... the artifact carries no row value: the stub\'s school name never appears as a value', art ? !/"S"/.test(art.text) : null, true);
}
console.log(`COVERAGE: ${total} assertions over ${PROBE.endsWith('scripts/ratings-fields-probe.mjs') ? 'scripts/ratings-fields-probe.mjs' : 'a mutated copy of the probe'}, run as a child process under a hostile and a clean fetch stub: a vendor that echoes the key in a body, a value, an object key, a header, a rejected fetch's message and an error body cut mid-key. Every spelling of the key, its 8-character ends and every 10-character window of it are searched in stdout, stderr and every file written. NOT covered: a real vendor's response, the workflow's own commit step, and the Actions log masking of the secret.`);
console.log(`${passed} of ${total} passed.`);
process.exit(passed === total ? 0 : 1);
