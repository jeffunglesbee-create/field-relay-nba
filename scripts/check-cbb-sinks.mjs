#!/usr/bin/env node
/**
 * THE KEY NEVER LEAVES, end to end, for the two runner scripts that hold or search for the CBBD key (2026-12-02).
 *
 *   scripts/cbb-source-probe.mjs   SENDS the key (Bearer header, to the vendor) and prints/writes what comes back.
 *   scripts/cbb-live-verify.mjs    sends NO CBBD key; it only searches what the relay answers for it, and prints/writes what it read. Since 2026-12-02 it also SENDS the relay's admin bearer
 *                                  (FIELD_MCP_SECRET) on its /cbbd reads, and sends none on one read on purpose: that second secret must reach the relay host and nowhere else, and never come out.
 *
 * Their own --self-test cases call redact() and keyForms() on strings. That proves the function, not the program: a `line()` that stopped calling
 * redact(), or an artifact written without it, passes every one of those cases (a review of this change found exactly that gap). So this runs each script
 * AS A CHILD PROCESS, with a hostile fetch stub preloaded (--import) that echoes the key at every place a vendor or a relay could: a JSON body, an error
 * body cut mid-key, a response header, a rejected fetch's message, and a status field. Then it searches EVERYTHING the child produced for the key:
 * stdout, stderr and every file it wrote, for the key as is, JSON-escaped, URL-encoded, its first and last 8 characters, and any 10-character window of it.
 *
 * It also reads the request log the stub kept: the probe's Bearer key goes to the vendor host and nowhere else (not to ESPN, not into a URL), the verifier
 * sends the admin bearer to the relay's /cbbd paths only (no Authorization anywhere else, one anonymous read), a surrounding newline is trimmed off what is sent, and an absent, empty or blank secret makes no vendor request at all.
 *
 * A check that only passes proves nothing: scripts/mutate-cbb-sinks.mjs breaks each sink on purpose and requires this to go red.
 * PROBE_SCRIPT and VERIFY_SCRIPT point it at a mutated copy (those scripts import only node: modules, so a copy anywhere runs).
 *
 * COVERAGE is printed at the end, in the same breath as the count (Rule 91).
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PROBE = resolve(process.env.PROBE_SCRIPT || 'scripts/cbb-source-probe.mjs');
const VERIFY = resolve(process.env.VERIFY_SCRIPT || 'scripts/cbb-live-verify.mjs');
// A fake, long, printable-ASCII key holding a quote, a backslash, a slash, a plus and an equals sign: every spelling differs from the raw one.
const KEY = 'Kq"7\\zT/pL+9x=Rm2WvB4nYd8sHc6JfGa1';
const ENC = encodeURIComponent(KEY), JSN = JSON.stringify(KEY).slice(1, -1);
// The relay's admin bearer, as fake and as awkward as the key: a quote, a backslash, a slash, a plus and an equals sign.
const ADMIN = 'Zx"9\\yW/qL+3m=Vt8NbH2cKd5RpGa7Fe';
const A_ENC = encodeURIComponent(ADMIN), A_JSN = JSON.stringify(ADMIN).slice(1, -1);

const work = mkdtempSync(join(tmpdir(), 'cbb-sinks-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
let total = 0, passed = 0, finished = false;
process.on('exit', () => { if (!finished) { console.log(`FAIL  the check ended before its last assertion (${total} ran)`); console.log(`${passed} of ${total + 1} passed.`); process.exitCode = 1; } });
const eq = (label, got, want) => { total++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { passed++; return; } console.log(`FAIL  ${label}\n        got  ${g}\n        want ${w}`); };

// ── the hostile stub, preloaded into the child ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
const STUB = `
import { appendFileSync } from 'node:fs';
const KEY = process.env.STUB_KEY, LOG = process.env.STUB_LOG;
const enc = encodeURIComponent(KEY), js = JSON.stringify(KEY).slice(1, -1);
const event = { id: '1', date: '2026-12-01T23:00Z', competitions: [{ status: { type: { name: 'STATUS_FINAL', state: 'post' }, period: 2 }, competitors: [
  { homeAway: 'home', curatedRank: { current: 99 }, linescores: [{ value: 1 }, { value: 2 }], team: { displayName: 'A', abbreviation: 'A', color: '1a2b3c', alternateColor: 'FFFFFF' }, score: '3' },
  { homeAway: 'away', curatedRank: { current: 99 }, linescores: [{ value: 1 }, { value: 2 }], team: { displayName: 'B', abbreviation: 'B', color: '4D5E6F', alternateColor: 'ffeedd' }, score: '3' }] }] };
globalThis.fetch = async (input, init = {}) => {
  const url = String(typeof input === 'string' ? input : input.url);
  const h = init.headers || {};
  appendFileSync(LOG, JSON.stringify({ url, auth: h.Authorization ?? h.authorization ?? null }) + '\\n');
  const u = new URL(url);
  if (u.host === 'site.api.espn.com') {
    const full = u.search.includes('groups=50');
    if (full && process.env.STUB_ESPN === 'down') throw new TypeError('fetch failed');
    const mode = process.env.STUB_LEAK;
    // the verifier's good world: the Division I board holds three events, the default board one, so the day can tell a relay that kept the query from one that dropped it
    const evs0 = mode === 'good' || mode === 'short' || mode === 'nullrows' || mode === 'nocolour' || mode === 'badcolour' ? (full ? [{ ...event, id: '1' }, { ...event, id: '2' }, { ...event, id: '3' }] : [{ ...event, id: '1' }]) : [event];
    // nocolour: ESPN's AWAY team has neither colour, and its name IS the fake key (so the artifact's list of names has to be redacted to be clean).
    const evs = mode === 'nocolour' ? evs0.map((e) => { const c = JSON.parse(JSON.stringify(e)); const t = c.competitions[0].competitors[1].team; delete t.color; delete t.alternateColor; t.displayName = KEY; return c }) : evs0;
    return Response.json({ leagues: [{ abbreviation: 'NCAAM' }], events: evs });
  }
  const p = u.pathname + u.search;
  if (u.host === 'api.collegebasketballdata.com') {
    if (p === '/info' && process.env.STUB_INFO === '401') return new Response('no', { status: 401 });
    if (p === '/info') return Response.json({ remainingCalls: 100, monthlyLimit: 1000, tierName: 'Tier 3', echo: KEY, echoJson: js, echoUrl: enc, head8: KEY.slice(0, 8), tail8: KEY.slice(-8), list: [js, 1], nested: { [js]: 1, deep: { s: js } } }, { headers: { 'x-echo': 'Bearer ' + KEY, 'x-calllimit-remaining': '99' } });
    if (p === '/teams') return new Response('x'.repeat(285) + KEY.slice(0, 11), { status: 401 });
    if (p === '/conferences') throw new TypeError('fetch failed (Authorization: Bearer ' + KEY + ') ' + enc);
    if (p.startsWith('/ratings/adjusted')) return Response.json([{ team: 'x', echoed: KEY }], { headers: { 'x-ratelimit-note': enc, 'x-calllimit-remaining': KEY.slice(-8) } });
    if (p === '/scoreboard' && process.env.STUB_SCOREBOARD === 'null') return Response.json([null, 5]);
    if (p === '/scoreboard') return Response.json([{ status: KEY, period: 2, homeTeam: { lineScores: [] }, awayTeam: { lineScores: [] } }]);
  }
  if (u.host === 'relay.test') {
    const auth = h.Authorization ?? h.authorization ?? null;
    const admin = auth === 'Bearer ' + process.env.STUB_ADMIN;
    // STUB_LEAK=raw|json|enc|head: exactly ONE spelling of the key, in exactly one place (a response header), and nothing else leaks. Otherwise:
    // a relay that LEAKS, each spelling in a different place, so that a check which stops at the first spelling it finds is seen.
    const mode = process.env.STUB_LEAK || 'all';
    if (mode === 'good' || mode === 'short' || mode === 'nullrows' || mode === 'nocolour' || mode === 'badcolour') {   // a CLEAN relay: nothing leaks, every check has what it needs; 'short' has five conferences, the one thing wrong
      const rows = (n, mk) => Array.from({ length: n }, (_, i) => mk(i));
      globalThis.__n = globalThis.__n || {};
      const first = (globalThis.__n[p] = (globalThis.__n[p] || 0) + 1) === 1;
      const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
      // The real route is the admin bearer's: every /cbbd path without the bearer is a 401 BEFORE the allow-list (an anonymous caller is told nothing else).
      if (p.startsWith('/cbbd/') && !admin) return json({ error: 'unauthorized', message: 'this route is not public' }, 401, { 'x-relay-error': 'cbbd-unauthorized' });
      if (mode === 'nullrows' && p === '/cbbd/conferences') return json([null], 200, { 'x-field-source': 'api.collegebasketballdata.com', 'x-field-kind': 'upstream' });
      if (mode === 'nullrows' && p.startsWith('/v2/games')) return json({ sport: 'cbb', date: '2026-12-01', count: 1, games: [null] }, 200, { 'x-field-source': 'site.api.espn.com' });
      if (p === '/cbbd/conferences') return json(rows(mode === 'short' ? 5 : 34, (i) => ({ id: i, name: 'n', abbreviation: 'a' })), 200, { 'x-field-source': 'api.collegebasketballdata.com', 'x-field-kind': 'upstream', 'x-field-proxy': first ? 'relay-cbbd' : 'relay-cbbd-kv' });
      if (p === '/cbbd/games') return json({ error: 'path-not-allowed' }, 403, { 'x-relay-error': 'cbbd-path-not-allowed' });
      if (p === '/cbbd/teams?team=Duke') return json({ error: 'param-not-allowed' }, 400, { 'x-relay-error': 'cbbd-param-not-allowed' });
      if (p === '/cbbd/teams?season=1948') return json({ error: 'param-invalid' }, 400, { 'x-relay-error': 'cbbd-param-invalid' });
      if (p.endsWith('season=1949')) return json([]);
      if (p.startsWith('/cbbd/ratings/adjusted')) return json(rows(365, () => ({ team: 't', offensiveRating: 1, defensiveRating: 1, netRating: 0 })));
      if (p.startsWith('/cbbd/teams')) return json(rows(400, (i) => ({ id: i, school: 's', conference: 'c' })));
      if (p === '/cbbd/scoreboard') return json([]);
      // The board as the relay now serves it: every side has ESPN's team id, and the envelope carries the vendor's values block (5 of the 6 sides joined) with the credit line. Strings and concatenation only: this text sits inside a template literal.
      // The archive's answers for the day (2026-12-02): with the include query, one CBB row for each of the three events ESPN's full board lists (ids 1 to 3), as seedCbbArchive writes them; without it, another sport's rows only (the table is isolated). Strings and concatenation only.
      if (p.startsWith('/context/date/') && p.endsWith('?include=cbb')) return json({ ok: true, date: p.slice('/context/date/'.length, -'?include=cbb'.length), games: { regular: rows(3, (i) => ({ sport: 'CBB', espn_event_id: String(i + 1), home: 'Home', away: 'Away' })), postseason: [] } });
      if (p.startsWith('/context/date/')) return json({ ok: true, date: p.slice('/context/date/'.length), games: { regular: rows(2, (i) => ({ sport: 'NBA', espn_event_id: String(100 + i), home: 'Home', away: 'Away' })), postseason: [] } });
      if (p.startsWith('/v2/games')) {
        const games = rows(3, (i) => ({ id: 'espn:' + (i + 1), sport: 'cbb', league: 'NCAAM', state: 'post', periodLabel: 'F',
          home: { teamId: String(10 * (i + 1)), color: mode === 'badcolour' && i === 0 ? 'FF0000' : '1a2b3c', alternateColor: 'ffffff', curatedRank: null, cbbd: { conference: 'SEC', netRating: 12.5, netRank: 20, offensiveRating: 118.2, defensiveRating: 96.4 } },
          away: { teamId: String(10 * (i + 1) + 1), color: mode === 'nocolour' ? null : mode === 'badcolour' && i === 1 ? '00ff00' : '4d5e6f', alternateColor: mode === 'nocolour' ? null : 'ffeedd', curatedRank: 99, cbbd: i === 2 ? null : { conference: 'ACC', netRating: 9, netRank: 41, offensiveRating: 112.5, defensiveRating: 99.1 } } }));
        return json({ sport: 'cbb', date: '2026-12-01', count: 3, games, cbbd: { ok: true, season: 2027, at: '2026-12-02T10:01:00.000Z', source: 'api.collegebasketballdata.com', credit: 'Data provided by CollegeBasketballData.com.', sides: 6, joined: 5 } }, 200, { 'x-field-source': 'site.api.espn.com' });
      }
      return new Response('nope', { status: 404 });
    }
    const ADM = process.env.STUB_ADMIN;   // araw|ajson|aenc: exactly ONE spelling of the ADMIN bearer, in one response header, and nothing else leaks
    const one = { raw: KEY, json: js, enc, head: KEY.slice(0, 12), araw: ADM, ajson: JSON.stringify(ADM).slice(1, -1), aenc: encodeURIComponent(ADM) }[mode];
    if (mode === 'status') {   // the key only in a rejected read's message (the status text the artifact prints), nowhere in any response
      if (p.startsWith('/cbbd/teams?season=1949')) throw new Error('boom ' + KEY);
      if (p === '/cbbd/conferences') return new Response(JSON.stringify([{ id: 1, name: 'x', abbreviation: 'X' }]), { status: 200, headers: { 'x-field-source': 'api.collegebasketballdata.com', 'x-field-kind': 'upstream' } });
      return new Response('nope', { status: 404 });
    }
    if (one !== undefined) {
      if (p === '/cbbd/conferences') return new Response(JSON.stringify([{ id: 1, name: 'x', abbreviation: 'X' }]), { status: 200, headers: { 'x-field-source': 'api.collegebasketballdata.com', 'x-field-kind': 'upstream', 'x-leak': one } });
      return new Response('nope', { status: 404 });
    }
    if (p === '/cbbd/conferences') return new Response(JSON.stringify([{ id: 1, name: 'x', abbreviation: 'X' }]), { status: 200, headers: { 'x-relay-echo-bearer': auth ?? '', 'x-relay-echo-bearer-enc': encodeURIComponent(auth ?? ''), 'x-field-source': 'api.collegebasketballdata.com', 'x-field-kind': 'upstream', 'x-field-route': '/cbbd/conferences?k=' + KEY, 'x-field-leak': js } });
    if (p === '/cbbd/games') return new Response('no', { status: 403, headers: { 'x-relay-error': enc } });
    if (p.startsWith('/cbbd/ratings/adjusted')) return new Response('[{"team":"' + enc + '"}]', { status: 200 });
    if (p.startsWith('/cbbd/teams?season=1949')) throw new Error('boom ' + KEY);
    if (p.startsWith('/cbbd/teams?season=')) return new Response('[{"id":1,"school":"s","conference":"c","note":"' + js + '"}]', { status: 200 });
    if (p.startsWith('/v2/games')) return Response.json({ sport: 'cbb', count: 0, games: [] }, { headers: { 'x-field-source': 'site.api.espn.com' } });
    return new Response('nope ' + KEY.slice(0, 12), { status: 404 });
  }
  throw new Error('stub: unexpected host ' + u.host);
};
`;
writeFileSync(join(work, 'stub.mjs'), STUB);

function run(script, args, env, tag) {
  const cwd = mkdtempSync(join(work, `${tag}-`));
  mkdirSync(join(cwd, 'outbox'));
  const log = join(cwd, 'requests.log');
  writeFileSync(log, '');
  const base = { PATH: process.env.PATH, HOME: process.env.HOME, STUB_KEY: KEY, STUB_ADMIN: ADMIN, STUB_LOG: log };
  const r = spawnSync(process.execPath, ['--import', join(work, 'stub.mjs'), script, ...args], { cwd, env: { ...base, ...env }, encoding: 'utf8', timeout: 60000 });
  const files = readdirSync(join(cwd, 'outbox')).map((f) => ({ name: f, text: readFileSync(join(cwd, 'outbox', f), 'utf8') }));
  const reqs = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { code: r.status, out: r.stdout || '', err: r.stderr || '', files, reqs };
}
// Every spelling the code promises to remove, plus every 10-character window of the raw key (a wrong redaction order leaves the middle behind).
const windows = []; for (let i = 0; i + 10 <= KEY.length; i++) windows.push(KEY.slice(i, i + 10));
const awindows = []; for (let i = 0; i + 10 <= ADMIN.length; i++) awindows.push(ADMIN.slice(i, i + 10));
const SPELLINGS = [KEY, JSN, ENC, KEY.slice(0, 8), KEY.slice(-8), ...windows, ADMIN, A_JSN, A_ENC, ADMIN.slice(0, 8), ADMIN.slice(-8), ...awindows];
const leaks = (r) => [['stdout', r.out], ['stderr', r.err], ...r.files.map((f) => [f.name, f.text])].flatMap(([where, t]) => SPELLINGS.filter((s) => t.includes(s)).map((s) => `${where}: ${JSON.stringify(s).slice(0, 14)}`));
// The verifier writes TWO artifacts since 2026-12-07 (the verdict, and the colours CC-CMD's Task 0 counts), so a run's artifact is found by NAME, never by position.
const vfile = (r) => r.files.find((f) => /^cbb-live-verify-.*\.json$/.test(f.name));
const kinds = (r) => r.files.map((f) => f.name.replace(/-\d.*$/, '')).sort();
const hosts = (r) => [...new Set(r.reqs.map((q) => new URL(q.url).host))].sort();

// ═════════════════════════ the probe ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const r = run(PROBE, ['20261201'], { CBBD_API_KEY: KEY }, 'probe');
  eq('S1 the probe against a vendor that echoes the key everywhere ran to the end and exited 0 (a crash would hide a sink)', [r.code, r.files.length], [0, 1]);
  eq('S2 ... and NOTHING it printed or wrote holds the key: stdout, stderr and the artifact, as is, JSON-escaped, URL-encoded, first 8, last 8, or any 10-character window', leaks(r), []);
  eq('S3 ... and the redaction visibly happened in both sinks (the echo reached them): [KEY] is in stdout and in the artifact', [r.out.includes('[KEY]'), r.files[0] && r.files[0].text.includes('[KEY]')], [true, true]);
  const vendor = r.reqs.filter((q) => new URL(q.url).host === 'api.collegebasketballdata.com');
  eq('S4 the key goes to the vendor host as a Bearer header and nowhere else: every vendor request carries exactly `Bearer <key>`, no ESPN request carries any Authorization, no URL holds a key spelling',
     [vendor.length > 0 && vendor.every((q) => q.auth === `Bearer ${KEY}`), r.reqs.filter((q) => new URL(q.url).host !== 'api.collegebasketballdata.com').every((q) => q.auth === null), r.reqs.some((q) => SPELLINGS.some((s) => q.url.includes(s)))], [true, true, false]);
  eq('S5 ... and the only hosts it reads are ESPN and the vendor', hosts(r), ['api.collegebasketballdata.com', 'site.api.espn.com']);
  eq('S5b ... in the order the cost measurement needs: the free /info first, then one path, then /info again', vendor.slice(0, 3).map((q) => new URL(q.url).pathname), ['/info', '/teams', '/info']);
  const ws = run(PROBE, ['20261201'], { CBBD_API_KEY: `  ${KEY}\n` }, 'probe-ws');
  eq('S6 a secret pasted with whitespace around it is trimmed ONCE and what is sent is the trimmed key, and none of it leaks either', [ws.reqs.filter((q) => new URL(q.url).host === 'api.collegebasketballdata.com').every((q) => q.auth === `Bearer ${KEY}`), leaks(ws), ws.files[0] && ws.files[0].text.includes('"keyHasSurroundingWhitespace": true')], [true, [], true]);
  // The probe's failure paths keep their evidence and do not end green.
  const nr = run(PROBE, ['20261201'], { CBBD_API_KEY: KEY, STUB_SCOREBOARD: 'null' }, 'probe-null-rows');
  eq('S7b a vendor /scoreboard that returns rows which are not objects ([null, 5]) after the metered calls were spent does not lose the measurement: exit 0, the artifact is written, and it holds all four paths', [nr.code, nr.files.length, nr.files[0] && JSON.parse(nr.files[0].text).cbbd.calls.length], [0, 1, 6]);
  const ed = run(PROBE, ['20261201'], { CBBD_API_KEY: KEY, STUB_ESPN: 'down' }, 'probe-espn-down');
  eq('S7c no groups=50&limit=400 read answers: the run says NOT OBSERVABLE and says how many reads answered (a COVERAGE line), and exits 1, not 0', [ed.code, ed.out.includes('NOT OBSERVABLE: no groups=50&limit=400 read answered'), /COVERAGE: ESPN reads answered \d+ of \d+ \(groups=50&limit=400: 0 of 1\)/.test(ed.out)], [1, true, true]);
  const i4 = run(PROBE, ['20261201'], { CBBD_API_KEY: KEY, STUB_INFO: '401' }, 'probe-info-401');
  eq('S7d the vendor refuses the key (/info 401): NOT OBSERVABLE, the tier was not measured, exit 1, and no metered call was made', [i4.code, i4.out.includes('NOT OBSERVABLE: CBBD /info did not answer 200'), i4.reqs.filter((q) => new URL(q.url).host === 'api.collegebasketballdata.com').map((q) => new URL(q.url).pathname)], [1, true, ['/info']]);
  for (const [what, v] of [['unset', undefined], ['empty', ''], ['blank', '  \n ']]) {
    const n = run(PROBE, ['20261201'], v === undefined ? {} : { CBBD_API_KEY: v }, `probe-${what}`);
    eq(`S7 a secret that is ${what}: no vendor request is made at all (never \`Bearer undefined\` or \`Bearer \`), it says NOT OBSERVABLE, writes keyPresent false, and exits 1, not 0`,
       [n.reqs.filter((q) => new URL(q.url).host === 'api.collegebasketballdata.com').length, n.out.includes('NOT OBSERVABLE: CBBD_API_KEY is empty'), n.files[0] && n.files[0].text.includes('"keyPresent": false'), n.code], [0, true, true, 1]);
  }
}

// ═════════════════════════ the verifier ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
{
  const env = { CBBD_API_KEY: KEY, FIELD_MCP_SECRET: ADMIN, RELAY: 'http://relay.test', DATE: '2026-12-01' };
  const r = run(VERIFY, [], env, 'verify');
  const art = vfile(r) ? vfile(r).text : '';
  eq('S8 the verifier against a relay that LEAKS the key (a header, a URL-encoded body, a JSON-escaped body, a rejected read) writes its artifact', [kinds(r), art.length > 0], [['cbb-colours-probe', 'cbb-live-verify'], true]);
  eq('S9 ... and the leak is a FAILURE of key-in-no-response, named in stdout, and the exit is 1 (a leak that exits 0 is not found)', [/^ {2}FAIL {2}key-in-no-response/m.test(r.out), r.code], [true, 1]);
  eq('S10 ... and what it printed and wrote does not carry the key it found: nothing in stdout, stderr or the artifact, as is, JSON-escaped, URL-encoded, first 8, last 8, or any 10-character window', leaks(r), []);
  eq('S10b ... and the redaction visibly happened where the key reached a sink: [KEY] is in stdout (the rejected read\'s status text) and in the artifact', [r.out.includes('[KEY]'), art.includes('[KEY]')], [true, true]);
  // S11: where the two secrets go. The CBBD key is never sent by the verifier (it only searches for it). The admin bearer is sent on /cbbd paths to the relay and NOWHERE else: not to ESPN, not in a URL, and not on the
  // one anonymous read, which has to be seen to carry nothing. Every request is in the stub's log, with the Authorization header it carried.
  const bearer = 'Bearer ' + ADMIN;
  const authed = r.reqs.filter((q) => q.auth !== null);
  eq('S11 the verifier sends the admin bearer to the relay\'s /cbbd paths and nowhere else: every request that carries an Authorization header is to the relay, on a /cbbd path, with exactly that bearer; the one anonymous /cbbd/conferences read carries none; no URL holds a spelling of either secret; it reads only the relay and ESPN',
     [authed.some((q) => !(new URL(q.url).host === 'relay.test' && new URL(q.url).pathname.startsWith('/cbbd/') && q.auth === bearer)), authed.length > 0, r.reqs.filter((q) => new URL(q.url).pathname === '/cbbd/conferences' && q.auth === null).length, r.reqs.some((q) => SPELLINGS.some((sp) => q.url.includes(sp))), hosts(r)],
     [false, true, 1, false, ['relay.test', 'site.api.espn.com']]);
  // The verdict, end to end: a good world is green and a broken one red, in the exit code and in the artifact's ok flag.
  const gd = run(VERIFY, [], { ...env, STUB_LEAK: 'good' }, 'verify-good');
  const gdArt = vfile(gd) ? JSON.parse(vfile(gd).text) : null;
  eq('S14 a CLEAN relay and a day that can tell the query matters: every check passes, the exit is 0, and the artifact says ok: true (the line that decides the run\'s colour has to be seen both ways)', [gd.code, /^23 of 23 passed\.$/m.test(gd.out), gdArt && gdArt.ok, gdArt && gdArt.checks.every((c) => c.ok), leaks(gd)], [0, true, true, true, []]);
  const gdCol = gd.files.find((f) => /^cbb-colours-probe-.*\.json$/.test(f.name));
  const gdColArt = gdCol ? JSON.parse(gdCol.text) : null;
  eq('S14b ... and the colours artifact (Task 0) is written beside it, named for the date, holding counts: 6 sides on ESPN, 6 with both colours, 100%, meetsBar true, none of the relay\'s sides off ESPN\'s value, none off shape, and no side names (none lacks a colour)',
     [!!gdCol && gdCol.name.includes('2026-12-01'), gdColArt && [gdColArt.sidesOnEspn, gdColArt.sidesWithBothColours, gdColArt.percentWithBoth, gdColArt.meetsBar, gdColArt.relaySidesNotEspnsValue, gdColArt.relaySidesOffShape, gdColArt.sidesWithoutBothColours.length]], [true, [6, 6, 100, true, 0, 0, 0]]);
  // The colours artifact where it has something to say: ESPN's away side has no colour and its NAME is the fake key (the list of names is the one place ESPN's text reaches the artifact), and a relay that is wrong about two sides.
  const colourArt = (r) => { const f = r.files.find((x) => /^cbb-colours-probe-.*\.json$/.test(x.name)); return f ? JSON.parse(f.text) : null };
  const failed = (r) => { const a = vfile(r) ? JSON.parse(vfile(r).text) : null; return a ? a.checks.filter((c) => !c.ok).map((c) => c.id) : null };
  const nc = run(VERIFY, [], { ...env, STUB_LEAK: 'nocolour' }, 'verify-nocolour'), nca = colourArt(nc);
  eq('S14c ESPN\'s away side has neither colour (3 of 6 sides, 50%) and the relay is right about every side: NO check fails and the exit is 0 (a fact about ESPN\'s data is reported, not judged), the artifact counts 6 / 3 / 50 / meetsBar false / 0 not ESPN\'s value / 0 off shape and NAMES the three sides, and the name that is the key is redacted in the artifact, in stdout and everywhere else',
     [nc.code, failed(nc), nca && [nca.sidesOnEspn, nca.sidesWithBothColours, nca.percentWithBoth, nca.meetsBar, nca.relaySidesNotEspnsValue, nca.relaySidesOffShape, nca.sidesWithoutBothColours], leaks(nc), /without both: \[KEY\], \[KEY\], \[KEY\]/.test(nc.out), /bar of 95% is NOT met/.test(nc.out)],
     [0, [], [6, 3, 50, false, 0, 0, ['[KEY]', '[KEY]', '[KEY]']], [], true, true]);
  const bc = run(VERIFY, [], { ...env, STUB_LEAK: 'badcolour' }, 'verify-badcolour'), bca = colourArt(bc);
  eq('S14d a relay that passes ESPN\'s upper case on for one side and a wrong colour for another: only v2-colours fails, the exit is 1, and the artifact counts 6 sides, 6 with both (the bar is met), 2 not ESPN\'s value and 1 off shape',
     [bc.code, failed(bc), bca && [bca.sidesOnEspn, bca.sidesWithBothColours, bca.percentWithBoth, bca.meetsBar, bca.relaySidesNotEspnsValue, bca.relaySidesOffShape, bca.sidesWithoutBothColours.length]], [1, ['v2-colours'], [6, 6, 100, true, 2, 1, 0]]);
  const sh = run(VERIFY, [], { ...env, STUB_LEAK: 'short' }, 'verify-short');
  const shArt = vfile(sh) ? JSON.parse(vfile(sh).text) : null;
  eq('S15 the same relay with five conferences instead of 34 and nothing else wrong: exactly conf-200-array fails, the exit is 1, and the artifact says ok: false', [sh.code, shArt && shArt.ok, shArt && shArt.checks.filter((c) => !c.ok).map((c) => c.id).sort()], [1, false, ['conf-200-array']]);
  const nu = run(VERIFY, [], { ...env, STUB_LEAK: 'nullrows' }, 'verify-nullrows');
  const nuArt = vfile(nu) ? JSON.parse(vfile(nu).text) : null;
  eq('S15b a relay that answers [null] for the conferences and games:[null] for the board does not crash the verifier: a verdict is written (ok: false, conf-200-array and v2-shape among the failures), the exit is 1, and there is no stack trace', [nu.code, nuArt && nuArt.ok, nuArt && ['conf-200-array', 'v2-shape'].every((id) => nuArt.checks.some((c) => c.id === id && !c.ok)), /TypeError|at .*:\d+:\d+/.test(nu.err)], [1, false, true, false]);
  const cr = run(VERIFY, [], { ...env, STUB_LEAK: 'good', STUB_ESPN: 'down' }, 'verify-espn-down');
  eq('S16 ESPN\'s full board unreachable: the verifier does not call that a pass (the id comparison, the query discrimination, the slate, the colours and the archive comparison all fail: with no board there is nothing to compare any of them with; the isolation check does not need the board and passes), exit 1', [cr.code, (vfile(cr) ? JSON.parse(vfile(cr).text).checks.filter((c) => !c.ok).map((c) => c.id).sort() : null)], [1, ['v2-archive-seeded', 'v2-colours', 'v2-ids-match-espn', 'v2-query-discriminates', 'v2-slate-has-games']]);
  for (const [what, spelling] of [['as is', 'raw'], ['JSON-escaped', 'json'], ['URL-encoded', 'enc'], ['cut to its first 12 characters', 'head'], ['inside a rejected read\'s message (the status text), in no response at all', 'status']]) {
    const one = run(VERIFY, [], { ...env, STUB_LEAK: spelling }, `verify-${spelling}`);
    eq(`S13 a relay that leaks the key ONLY ${what}, in one place and nowhere else, is found: key-in-no-response FAILS and the exit is 1 (each spelling, and the status text, is searched on its own, not only when another leak is also there)`,
       [/^ {2}FAIL {2}key-in-no-response/m.test(one.out), one.code, leaks({ out: one.out, err: one.err, files: one.files }).filter((x) => !x.includes(': "' + KEY.slice(0, 8))).length], [true, 1, 0]);
  }
  // S13b: the admin bearer is a secret the run HOLDS, so a relay that echoes it back is a leak the search must find, one spelling at a time, and what the verifier printed and wrote must not carry it.
  for (const [what, spelling] of [['as is', 'araw'], ['JSON-escaped', 'ajson'], ['URL-encoded', 'aenc']]) {
    const one = run(VERIFY, [], { ...env, STUB_LEAK: spelling }, `verify-${spelling}`);
    eq(`S13b a relay that echoes the ADMIN bearer ONLY ${what}, in one header and nowhere else, is found: key-in-no-response FAILS, the exit is 1, and nothing the verifier printed or wrote holds a spelling of either secret`,
       [/^ {2}FAIL {2}key-in-no-response/m.test(one.out), one.code, leaks({ out: one.out, err: one.err, files: one.files })], [true, 1, []]);
  }
  // S18: a bearer pasted with whitespace around it (a secret saved with a trailing newline) is trimmed ONCE, and what is sent is the trimmed bearer: the good world is green with it.
  { const pad = run(VERIFY, [], { ...env, FIELD_MCP_SECRET: `  ${ADMIN}\n`, STUB_LEAK: 'good' }, 'verify-padded-admin');
    const padArt = vfile(pad) ? JSON.parse(vfile(pad).text) : null;
    eq('S18 an admin bearer pasted with whitespace around it is trimmed before it is sent: every request that carries an Authorization header carries exactly `Bearer <bearer>`, and the good world is green (exit 0, ok: true)',
       [pad.reqs.filter((q) => q.auth !== null).every((q) => q.auth === 'Bearer ' + ADMIN), pad.reqs.some((q) => q.auth !== null), pad.code, padArt && padArt.ok], [true, true, 0, true]); }
  // S17: a run without the admin bearer cannot read /cbbd, and says so in the checks that read it (401s), instead of passing: the gate is real, and a missing secret is not silent.
  { const na = run(VERIFY, [], { CBBD_API_KEY: KEY, RELAY: 'http://relay.test', DATE: '2026-12-01', STUB_LEAK: 'good' }, 'verify-no-admin');
    const naArt = vfile(na) ? JSON.parse(vfile(na).text) : null;
    eq('S17 with NO admin bearer in the run (FIELD_MCP_SECRET unset) against a clean relay: the /cbbd reads are 401s, conf-200-array fails, the anonymous-refusal check still passes, the exit is 1, and no request carried an Authorization header',
       [na.code, naArt && naArt.checks.filter((c) => !c.ok).map((c) => c.id).includes('conf-200-array'), naArt && naArt.checks.find((c) => c.id === 'cbbd-refuses-anonymous').ok, na.reqs.some((q) => q.auth !== null)], [1, true, true, false]); }
  for (const [what, v] of [['unset', undefined], ['empty', ''], ['blank', '  \n ']]) {
    // Against a CLEAN relay: the leaking one echoes the admin bearer, and then the check fails for that reason and the absent key is never what fails it (found by scripts/mutate-cbb-sinks.mjs:
    // "a run with no key passes the leak check" survived S12 while the stub leaked). Here the leak check is the ONLY thing that can fail, so it is the only failure.
    const e = { FIELD_MCP_SECRET: ADMIN, RELAY: 'http://relay.test', DATE: '2026-12-01', STUB_LEAK: 'good' }; if (v !== undefined) e.CBBD_API_KEY = v;
    const n = run(VERIFY, [], e, `verify-${what}`);
    eq(`S12 a secret that is ${what}, against a clean relay: the leak check is NOT RUN and FAILS (a check that did not run is not a pass), it is the ONLY failing check, and the exit is 1`, [/^ {2}FAIL {2}key-in-no-response +NOT RUN/m.test(n.out), (n.out.match(/^ {2}FAIL /gm) || []).length, n.code], [true, 1, 1]);
  }
}

finished = true;
console.log(`COVERAGE: ${total} assertions over TWO scripts run as child processes against a hostile fetch stub: the probe (key present, key with surrounding whitespace, key unset/empty/blank) and the verifier (a leaking relay, key unset/empty/blank). The stub echoes ONE fake key at the places a vendor or relay could (JSON body, error body cut mid-key, header values, a rejected fetch's message, a status field). NOT covered: a real vendor or relay response, a key with a non-ASCII character (the proxy refuses one before it can be sent), and any sink a future edit adds that this stub does not feed.`);
console.log(`${passed} of ${total} passed.`);
process.exit(passed === total ? 0 : 1);
