// Rule 90 for scripts/bsd-id-scan.mjs. Part 1: the script against a local stub of the relay's /bsd/r2/list and /bsd/r2/read (no network),
// asserting what it prints and when it goes red. Part 2: each mutant breaks one rule; the self-test or the stub run must go red for it.
// Every anchor must occur exactly once (a harness that mutates nothing proves nothing) and the baseline must be green first.
// Run: node scripts/bsd-id-scan-check/check.mjs   (a few seconds)
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const SRC = fs.readFileSync(path.join(here, '..', 'bsd-id-scan.mjs'), 'utf8');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'bsd-scan-'));

let MODE = 'ok'; let LOG = [];
const PAGES = [
  { keys: ['bsd/wc26/100/stats.json', 'bsd/wc26/100/notes.txt'], cursor: 'p2' },
  { keys: ['bsd/wc26/101/stats.json', 'bsd/wc26/102/stats.json'], cursor: 'p3' },
  { keys: ['bsd/wc26/103/stats.json'], cursor: null },
];
const BODIES = {
  'bsd/wc26/100/stats.json': { shotmap: [{ player_id: 5143, xg: 0.4, name: 'C. Macià' }] },
  'bsd/wc26/101/stats.json': { average_positions: { home: [{ player_id: '5154', name: 'A. Purić' }], away: [] } },
  'bsd/wc26/102/stats.json': { shotmap: [{ player_id: 9999 }, { player_id: 3734, name: 'B. A. Yılmaz' }] },
  'bsd/wc26/103/stats.json': { momentum: [{ minute: 5143 }], other: { id: 5154 } },
};
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); LOG.push(u.pathname);
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  if (u.pathname === '/bsd/r2/list') {
    if (MODE === 'loop') return send(200, { keys: [{ key: 'bsd/wc26/100/stats.json' }], truncated: true, cursor: 'again' });
    if (MODE === 'empty') return send(200, { keys: [], truncated: false, cursor: null });
    const c = u.searchParams.get('cursor');
    const page = c === 'p2' ? PAGES[1] : c === 'p3' ? PAGES[2] : PAGES[0];
    return send(200, { prefix: u.searchParams.get('prefix'), keys: page.keys.map(key => ({ key })), truncated: page.cursor !== null, cursor: page.cursor });
  }
  if (u.pathname === '/bsd/r2/read') {
    const k = u.searchParams.get('key');
    if (MODE === 'read500' && k.includes('/102/')) return send(500, 'boom');
    if (MODE === 'badjson' && k.includes('/101/')) return send(200, 'not json');
    if (k.endsWith('.txt')) return send(200, 'plain text, not json');
    return BODIES[k] ? send(200, BODIES[k]) : send(404, { error: 'not found' });
  }
  send(404, { error: 'no route in stub: ' + u.pathname });
});
const port = await new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));

function runScan(file, mode) {
  MODE = mode; LOG = [];
  return new Promise(resolve => {
    const p = spawn('node', [file], { env: { ...process.env, RELAY_URL: `http://127.0.0.1:${port}`, SCAN_DELAY_MS: '0' } });
    let out = ''; let err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    const t = setTimeout(() => p.kill('SIGKILL'), 60000);
    p.on('close', code => { clearTimeout(t); let json = null; const i = out.indexOf('{'); if (i >= 0) { try { json = JSON.parse(out.slice(i)); } catch (e) { json = null; } } resolve({ code, err, json, paths: [...LOG] }); });
  });
}
let bad = 0;
const ok = (label, cond, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + label + (cond ? '' : ' ' + (extra || ''))); if (!cond) bad++; };
async function integration(file) {
  const a = await runScan(file, 'ok'); const j = a.json || {};
  ok('ok: exit 0, 5 keys listed over 3 pages, 4 .json objects read of 4, the .txt key is not read',
    a.code === 0 && j.keysListed === 5 && j.objectsRead === '4 of 4' && j.requests === '7 (3 list, 4 read; 7 answered 200, 0 not ok, 0 unreadable)', JSON.stringify([a.code, j.keysListed, j.objectsRead, j.requests]));
  ok('ok: 3 objects carry a player_id, 4 distinct ids (5143, 5154, 9999, 3734), a minute of 5143 and an id of 5154 do not count',
    j.objectsWithAnyPlayerId === 3 && j.distinctPlayerIds === 4, JSON.stringify([j.objectsWithAnyPlayerId, j.distinctPlayerIds]));
  const c = Object.fromEntries((j.controls || []).map(x => [x.bsdPlayerId, x]));
  ok('ok: control 3734 is found once with its BSD name, the other six controls are reported with 0', (j.controls || []).length === 7 && c[3734] && c[3734].objectsHoldingIt === 1 && c[3734].bsdNames[0] === 'B. A. Yılmaz' && [3724, 2184, 3412, 4217, 3727, 3820].every(id => c[id] && c[id].objectsHoldingIt === 0), JSON.stringify(j.controls));
  const w = Object.fromEntries((j.wanted || []).map(x => [x.bsdPlayerId, x]));
  ok('ok: 5143 is found once, in event 100, with its BSD name and path', w[5143] && w[5143].objectsHoldingIt === 1 && w[5143].hits[0].eventDir === '100' && w[5143].hits[0].bsdName === 'C. Macià' && w[5143].hits[0].path === '$.shotmap[0].player_id', JSON.stringify(w[5143]));
  ok('ok: 5154 is found once, as a numeric string, in event 101, with its BSD name', w[5154] && w[5154].objectsHoldingIt === 1 && w[5154].hits[0].eventDir === '101' && w[5154].hits[0].bsdName === 'A. Purić', JSON.stringify(w[5154]));
  ok('ok: the coverage line prints its denominators and the searched key names', /read 4 of 4 \.json objects under bsd\/wc26\/ \(4 event directories, 5 keys listed\); player_id found in 3 of those objects \(4 distinct ids\); searched key names: player_id, playerId/.test(j.coverage || ''), j.coverage);
  ok('ok: only /bsd/r2/list and /bsd/r2/read were requested (no BSD or ESPN route)', a.paths.length === 7 && a.paths.every(p => p === '/bsd/r2/list' || p === '/bsd/r2/read'), JSON.stringify(a.paths));
  const l = await runScan(file, 'loop');
  ok('loop: a list that never ends goes red after 50 pages', l.code === 2 && /did not end in 50 pages/.test(l.err), `${l.code} ${l.err.slice(0, 160)}`);
  const f = await runScan(file, 'read500');
  ok('read500: a failed read goes red and is counted', f.code === 2 && f.json && /1 not ok/.test(f.json.requests) && f.json.objectsRead === '3 of 4', `${f.code} ${f.json && f.json.requests}`);
  const b = await runScan(file, 'badjson');
  ok('badjson: a body that is not JSON goes red and is counted', b.code === 2 && b.json && /1 unreadable/.test(b.json.requests), `${b.code} ${b.json && b.json.requests}`);
  const e = await runScan(file, 'empty');
  ok('empty: a prefix with no .json object goes red', e.code === 2 && /no \.json object under the prefix/.test(e.err), `${e.code} ${e.err.slice(0, 160)}`);
}

const once = (text, anchor, label) => { const n = text.split(anchor).length - 1; if (n !== 1) { console.error(`HARNESS ERROR: anchor for ${label} occurs ${n} times, not 1`); process.exit(3); } };
const patch = (text, anchor, repl, label) => { once(text, anchor, label); return text.replace(anchor, () => repl); };
const build = (name, anchor, repl) => { const dir = path.join(WORK, name); fs.mkdirSync(dir); const f = path.join(dir, 'bsd-id-scan.mjs'); fs.writeFileSync(f, anchor ? patch(SRC, anchor, repl, name) : SRC); return f; };
const selfTest = file => { const r = spawnSync('node', [file, '--self-test'], { encoding: 'utf8', timeout: 60000 }); return { status: r.status, fails: (r.stdout.match(/^FAIL .*/gm) || []).map(x => x.slice(0, 90)) }; };

const MUTANTS = [
  ['walk-skips-arrays', 'if (Array.isArray(node)) { node.forEach((v, i) => walk(v, visit, `${path}[${i}]`)); return; }', 'if (Array.isArray(node)) { return; }'],
  ['integer-check-widened', "if (typeof v === 'number' && Number.isInteger(v)) return v;", "if (typeof v === 'number') return v;"],
  ['numeric-string-not-coerced', "if (typeof v === 'string' && /^\\d+$/.test(v)) return Number(v);", 'if (false) return Number(v);'],
  ['id-key-widened', 'const ID_KEY = /^player_?id$/i;', 'const ID_KEY = /id$/i;'],
  ['wanted-id-changed', "const WANTED = [[5143, 'Carlos Macià']", "const WANTED = [[5144, 'Carlos Macià']"],
  ['pagination-stops-after-one-page', 'if (!p.truncated) break;', 'break;'],
  ['json-filter-removed', "const jsonKeys = keys.filter(k => k.endsWith('.json'));", 'const jsonKeys = keys;'],
  ['not-ok-no-longer-red', 'const red = tally.notOk > 0 || tally.parseFail > 0 ||', 'const red = tally.parseFail > 0 ||'],
  ['unreadable-not-counted', "try { json = JSON.parse(r.body); } catch (e) { tally.parseFail++; if", "try { json = JSON.parse(r.body); } catch (e) { if"],
  ['list-guard-widened', 'const MAX_LIST_PAGES = 50;', 'const MAX_LIST_PAGES = 400;'],
  ['controls-not-searched', 'const hits = Object.fromEntries([...WANTED.map(([id]) => id), ...CONTROLS].map(id => [id, []]));', 'const hits = Object.fromEntries([...WANTED.map(([id]) => id)].map(id => [id, []]));'],
  ['control-id-changed', 'const CONTROLS = [3734,', 'const CONTROLS = [3735,'],
  ['hits-not-recorded', 'if (hits[f.id]) hits[f.id].push(', 'if (false) hits[f.id].push('],
  ['denominator-dropped', 'objectsRead: `${objectsRead} of ${jsonKeys.length}`,', 'objectsRead: `${objectsRead}`,'],
  ['read-route-changed', '${RELAY}/bsd/r2/read?key=', '${RELAY}/bsd/events/shotmap?key='],
];

const baseFile = build('clean');
const bs = selfTest(baseFile);
console.log(`BASELINE clean: self-test status ${bs.status}`);
await integration(baseFile);
if (bs.status !== 0 || bad) { console.error('baseline is not green, stop'); server.close(); process.exit(4); }
let notCaught = 0;
for (const [name, anchor, repl] of MUTANTS) {
  const f = build(name, anchor, repl);
  const st = selfTest(f); let how;
  if (st.status !== 0) how = `self-test (${st.fails[0] || 'exit ' + st.status})`;
  else {
    const before = bad; await integration(f);
    if (bad > before) { how = `stub run (${bad - before} assertion(s) red)`; bad = before; } else { how = 'NOT CAUGHT'; notCaught++; }
  }
  console.log(`${how.startsWith('NOT') ? 'NOT CAUGHT' : 'CAUGHT    '}  ${name}  <- ${how}`);
}
console.log(`mutants: ${MUTANTS.length}, caught: ${MUTANTS.length - notCaught}, not caught: ${notCaught}`);
server.close();
process.exit(notCaught ? 1 : 0);
