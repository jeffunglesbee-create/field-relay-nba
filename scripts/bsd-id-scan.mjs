#!/usr/bin/env node
// Task 5 of docs/CC-CMD-2026-07-02-goalscorer-xg.md (addendum 2026-12-05): are BSD player ids 5143 (table variant
// "Carlos Macià") and 5154 ("Aleksa Puric") in any captured BSD event, and what name does BSD give them?
//
// Source: the relay's own R2 capture of BSD events, `/bsd/r2/list` and `/bsd/r2/read` (src/index.js, the two routes just before
// "Unknown BSD route"). Both read R2 only: no BSD upstream request, no ESPN request, no credit spent (read in the source, 2026-12-05).
// The default prefix is `bsd/wc26/`, the capture the relay writes for the World Cup (`bsd/wc26/<event id>/stats.json`).
//
// What is searched: every JSON object under the prefix, walked at any depth, for a key named player_id or playerId whose value
// equals the wanted id (number or numeric string). The walk reports how many objects carried ANY player_id and how many distinct
// ids it saw, so "0 hits" prints beside proof that the walker finds ids at all (Rule 91). A key spelled otherwise is not searched,
// and the output says so.
//
// A request that does not answer 200, a body that is not JSON, a list that never ends, or a prefix with no .json object turns the
// run red (exit 2). No fallback and no second source.
//
// Usage: node scripts/bsd-id-scan.mjs --self-test                         (offline)
//        RELAY_URL=... SCAN_PREFIX=bsd/wc26/ node scripts/bsd-id-scan.mjs  (reads the relay, prints JSON)

import { pathToFileURL } from 'node:url';

const RELAY = process.env.RELAY_URL || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const PREFIX = process.env.SCAN_PREFIX || 'bsd/wc26/';
const WANTED = [[5143, 'Carlos Macià'], [5154, 'Aleksa Puric']]; // [BSD player id, the variant src/identity-resolver.js holds for it]
// Positive controls: the other seven ids src/identity-resolver.js holds (Yilmaz, Cakir, Yildiz, Aydin, Elmali, Bardakci, Pulisic). If the
// scan finds THESE in the capture and not the two above, the two are absent from events that carry the others; if it finds none of them,
// the capture says little about the two. Reported beside the result, never merged into it.
const CONTROLS = [3734, 3724, 2184, 3412, 4217, 3727, 3820];
const MAX_LIST_PAGES = 50;
const MAX_READS = 1500;
const DELAY_MS = Number(process.env.SCAN_DELAY_MS ?? 100);

// ── pure functions ───────────────────────────────────────────────────────
export function walk(node, visit, path = '$') {
  if (Array.isArray(node)) { node.forEach((v, i) => walk(v, visit, `${path}[${i}]`)); return; }
  if (node && typeof node === 'object') {
    visit(node, path);
    for (const k of Object.keys(node)) walk(node[k], visit, `${path}.${k}`);
  }
}
const ID_KEY = /^player_?id$/i;
function asId(v) {
  if (typeof v === 'number' && Number.isInteger(v)) return v;
  if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
  return null;
}
function nameOf(o) {
  for (const k of ['name', 'player_name', 'player']) if (typeof o[k] === 'string' && o[k]) return o[k];
  return null;
}
// Every {id, name, path} where an object has a player_id / playerId key holding an integer or a numeric string.
export function findPlayerIds(json) {
  const out = [];
  walk(json, (o, path) => {
    for (const k of Object.keys(o)) {
      if (!ID_KEY.test(k)) continue;
      const id = asId(o[k]);
      if (id !== null) out.push({ id, name: nameOf(o), path: `${path}.${k}` });
    }
  });
  return out;
}
export function eventDirOf(key, prefix) {
  const rest = key.startsWith(prefix) ? key.slice(prefix.length) : key;
  const i = rest.indexOf('/');
  return i > 0 ? rest.slice(0, i) : '';
}
export function parseList(body) {
  const j = JSON.parse(body);
  if (!j || !Array.isArray(j.keys) || typeof j.truncated !== 'boolean') throw new Error('list body has no keys[] and truncated');
  return { keys: j.keys.map(k => k && k.key).filter(k => typeof k === 'string'), truncated: j.truncated, cursor: j.cursor || null };
}

// ── reads ────────────────────────────────────────────────────────────────
const tally = { listRequests: 0, readRequests: 0, ok200: 0, notOk: 0, parseFail: 0, samples: [] };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, kind) {
  kind === 'list' ? tally.listRequests++ : tally.readRequests++;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'field-relay-bsd-id-scan/1.0', Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    const body = await r.text();
    if (r.status === 200) tally.ok200++; else { tally.notOk++; if (tally.samples.length < 5) tally.samples.push(`${kind} ${url.slice(0, 120)}: HTTP ${r.status}`); }
    return { status: r.status, body };
  } catch (e) {
    tally.notOk++; if (tally.samples.length < 5) tally.samples.push(`${kind} ${url.slice(0, 120)}: ${e && e.message ? e.message : e}`);
    return { status: 0, body: '' };
  }
}

async function main() {
  const keys = [];
  let cursor = null; let pages = 0; let loopRed = false;
  for (;;) {
    if (pages >= MAX_LIST_PAGES) { loopRed = true; break; }
    pages++;
    const u = `${RELAY}/bsd/r2/list?prefix=${encodeURIComponent(PREFIX)}&limit=1000${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`;
    const r = await get(u, 'list');
    if (r.status !== 200) break;
    let p;
    try { p = parseList(r.body); } catch (e) { tally.parseFail++; tally.samples.push('list body: ' + e.message); break; }
    keys.push(...p.keys);
    if (!p.truncated) break;
    cursor = p.cursor;
    if (!cursor) { tally.parseFail++; tally.samples.push('list truncated with no cursor'); break; }
  }
  const jsonKeys = keys.filter(k => k.endsWith('.json'));
  const byName = {};
  for (const k of keys) { const n = k.slice(k.lastIndexOf('/') + 1); byName[n] = (byName[n] || 0) + 1; }
  const dirs = new Set(keys.map(k => eventDirOf(k, PREFIX)).filter(Boolean));
  const toRead = jsonKeys.slice(0, MAX_READS);
  const seenIds = new Set(); let objectsWithIds = 0; let objectsRead = 0;
  const hits = Object.fromEntries([...WANTED.map(([id]) => id), ...CONTROLS].map(id => [id, []]));
  for (const key of toRead) {
    await sleep(DELAY_MS);
    const r = await get(`${RELAY}/bsd/r2/read?key=${encodeURIComponent(key)}`, 'read');
    if (r.status !== 200) continue;
    let json;
    try { json = JSON.parse(r.body); } catch (e) { tally.parseFail++; if (tally.samples.length < 5) tally.samples.push(`read ${key}: not JSON`); continue; }
    objectsRead++;
    const found = findPlayerIds(json);
    if (found.length) objectsWithIds++;
    for (const f of found) {
      seenIds.add(f.id);
      if (hits[f.id]) hits[f.id].push({ key, eventDir: eventDirOf(key, PREFIX), path: f.path, bsdName: f.name });
    }
  }
  const capped = jsonKeys.length > toRead.length;
  const red = tally.notOk > 0 || tally.parseFail > 0 || loopRed || capped || jsonKeys.length === 0;
  const out = {
    prefix: PREFIX,
    requests: `${tally.listRequests + tally.readRequests} (${tally.listRequests} list, ${tally.readRequests} read; ${tally.ok200} answered 200, ${tally.notOk} not ok, ${tally.parseFail} unreadable)`,
    keysListed: keys.length, objectNames: byName, eventDirectories: dirs.size,
    objectsRead: `${objectsRead} of ${jsonKeys.length}`, objectsWithAnyPlayerId: objectsWithIds, distinctPlayerIds: seenIds.size,
    wanted: WANTED.map(([id, variant]) => ({ bsdPlayerId: id, tableVariant: variant, objectsHoldingIt: hits[id].length, hits: hits[id].slice(0, 10) })),
    controls: CONTROLS.map(id => ({ bsdPlayerId: id, objectsHoldingIt: hits[id].length, bsdNames: [...new Set(hits[id].map(h => h.bsdName).filter(Boolean))].slice(0, 3) })),
    coverage: `read ${objectsRead} of ${jsonKeys.length} .json objects under ${PREFIX} (${dirs.size} event directories, ${keys.length} keys listed); ` +
      `player_id found in ${objectsWithIds} of those objects (${seenIds.size} distinct ids); searched key names: player_id, playerId; ` +
      `no BSD or ESPN request is made, the relay serves these from R2`,
    samples: tally.samples,
  };
  console.log('### SCAN');
  console.log(JSON.stringify(out, null, 1));
  if (red) {
    console.error(`RED: ${tally.notOk} request(s) not ok, ${tally.parseFail} unreadable${loopRed ? ', the list did not end in ' + MAX_LIST_PAGES + ' pages' : ''}${capped ? ', read cap reached' : ''}${jsonKeys.length === 0 ? ', no .json object under the prefix' : ''}`);
    process.exit(2);
  }
}

// ── self-test (offline) ──────────────────────────────────────────────────
function selfTest() {
  let bad = 0;
  const eq = (label, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : ` want ${JSON.stringify(want)} got ${JSON.stringify(got)}`)); if (!ok) bad++; };
  const ids = j => findPlayerIds(j).map(f => f.id);
  eq('finds an id inside an array inside an object', ids({ shotmap: [{ player_id: 5143, xg: 0.4 }] }), [5143]);
  eq('finds ids in both arrays of average_positions', ids({ average_positions: { home: [{ player_id: 1 }], away: [{ player_id: 2 }] } }), [1, 2]);
  eq('a numeric string counts as the id', ids({ a: [{ player_id: '5154' }] }), [5154]);
  eq('playerId is read too', ids({ a: { playerId: 7 } }), [7]);
  eq('a key not named player_id is not read', ids({ id: 5143, minute: 5143, player: { id: 5143 } }), []);
  eq('a non-integer value is not an id', ids({ player_id: 'x', b: { player_id: 1.5 }, c: { player_id: null } }), []);
  eq('51430 is not 5143 (the id is compared whole)', ids({ player_id: 51430 }).includes(5143), false);
  eq('the sibling name is taken from the same object', findPlayerIds({ x: [{ player_id: 9, name: 'C. Macià' }] })[0].name, 'C. Macià');
  eq('no name beside the id gives null', findPlayerIds({ player_id: 9 })[0].name, null);
  eq('the path names where it was found', findPlayerIds({ shotmap: [{ player_id: 3 }] })[0].path, '$.shotmap[0].player_id');
  eq('null, a number and a string are walked without throwing', [findPlayerIds(null), findPlayerIds(4), findPlayerIds('x')], [[], [], []]);
  eq('eventDirOf takes the segment after the prefix', eventDirOf('bsd/wc26/8346/stats.json', 'bsd/wc26/'), '8346');
  eq('eventDirOf of a key directly under the prefix is empty', eventDirOf('bsd/wc26/index.json', 'bsd/wc26/'), '');
  eq('parseList reads keys and the cursor', parseList('{"keys":[{"key":"a"},{"key":"b"}],"truncated":true,"cursor":"c"}'), { keys: ['a', 'b'], truncated: true, cursor: 'c' });
  let threw = false; try { parseList('{"keys":"no"}'); } catch (e) { threw = true; }
  eq('parseList refuses a body without keys[] and truncated', threw, true);
  eq('the wanted ids are the two src/identity-resolver.js holds', WANTED.map(w => w[0]), [5143, 5154]);
  eq('seven distinct controls, none of them a wanted id', [new Set(CONTROLS).size, CONTROLS.some(c => WANTED.some(w => w[0] === c))], [7, false]);
  console.log(bad ? `self-test FAILED (${bad})` : 'self-test passed');
  process.exit(bad ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest();
  else main().catch(e => { console.error('RED: ' + (e && e.stack ? e.stack : e)); process.exit(2); });
}
