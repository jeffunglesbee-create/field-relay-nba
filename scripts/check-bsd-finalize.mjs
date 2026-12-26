#!/usr/bin/env node
// check-bsd-finalize.mjs: a stored match captured in play is replaced by the full-time copy, and nothing is lost.
//
//   node scripts/check-bsd-finalize.mjs            the cases, on an in-memory R2 and a stand-in for BSD
//   node scripts/check-bsd-finalize.mjs --mutate   Rule 90: each broken copy must turn the cases red
//
// SRC_DIR points at another copy of src/; --mutate uses it.

import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const SRC = process.env.SRC_DIR || resolve(fileURLToPath(new URL('.', import.meta.url)), '../src');

const HOUR = 3600000;
const NOW = Date.parse('2026-12-26T12:00:00Z');
const inPlay = { incidents: [{ type: 'period', text: 'Second half', minute: 90 }, { type: 'period', text: 'HT', minute: 45 }] };
const fullTime = { incidents: [{ type: 'period', text: 'FT', minute: 90 }, { type: 'period', text: 'HT', minute: 45 }] };
const stats = (n, positions = {}) => ({ shotmap: Array.from({ length: n }, (_, i) => ({ min: i })), average_positions: positions });

/** The four R2 calls the pass makes, with `uploaded` set by the clock the pass is given. */
function bucket(clock = NOW) {
  const held = new Map();
  const puts = [];
  const wrap = (key, o) => ({
    key, uploaded: o.uploaded, customMetadata: { ...o.customMetadata },
    text: async () => o.text,
    arrayBuffer: async () => new TextEncoder().encode(o.text).buffer,
  });
  return {
    held, puts,
    seed(key, body, hoursAgo = 3, customMetadata = {}) {
      held.set(key, { text: JSON.stringify(body), uploaded: new Date(NOW - hoursAgo * HOUR), customMetadata });
    },
    body: (key) => (held.has(key) ? JSON.parse(held.get(key).text) : null),
    meta: (key) => held.get(key)?.customMetadata,
    list: async ({ prefix, cursor }) => {
      const keys = [...held.keys()].filter((k) => k.startsWith(prefix)).sort();
      const from = Number(cursor || 0);
      const objects = keys.slice(from, from + 3).map((k) => wrap(k, held.get(k)));   // three a page, so paging is exercised
      return { objects, truncated: from + 3 < keys.length, cursor: String(from + 3) };
    },
    head: async (key) => (held.has(key) ? wrap(key, held.get(key)) : null),
    get: async (key) => (held.has(key) ? wrap(key, held.get(key)) : null),
    put: async (key, value, opts = {}) => {
      puts.push(key);
      const text = typeof value === 'string' ? value : new TextDecoder().decode(value);
      held.set(key, { text, uploaded: new Date(clock), customMetadata: opts.customMetadata || {} });
    },
  };
}

/** BSD: `events[id] = { incidents, stats, status }`. Records every URL asked for. */
function bsd(events) {
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(String(url));
    const m = /\/events\/(\d+)\/(incidents|stats)\/$/.exec(String(url));
    const ev = m && events[m[1]];
    if (ev?.status) return new Response('{}', { status: ev.status });
    if (!ev || !ev[m[2]]) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(ev[m[2]]), { status: 200 });
  };
  return { asked, fetchImpl };
}

async function cases() {
  const { finalizeBsdCaptures, isFullTime } = await import(pathToFileURL(join(SRC, 'bsd-finalize.js')).href);
  console.error = () => {}; console.warn = () => {};
  const log = console.log;
  const results = [];
  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const row = async (title, fn) => {
    try { await fn(); results.push([true, title]); }
    catch (e) { results.push([false, `${title}: ${e.message}`]); }
  };
  const match = (b, id, hoursAgo = 3, meta = {}, held = inPlay, shotsHeld = 2) => {
    b.seed(`bsd/epl/${id}/incidents.json`, held, hoursAgo, meta);
    b.seed(`bsd/epl/${id}/stats.json`, stats(shotsHeld), hoursAgo, meta);
  };
  const run = (b, p, more = {}) => finalizeBsdCaptures({ bucket: b, token: 't', fetchImpl: p.fetchImpl, now: NOW, ...more });
  const done = { incidents: fullTime, stats: stats(5, { home: [1], away: [2] }) };

  await row('the full-time marker is FT, not the half-time one', async () => {
    expect('marks', [isFullTime(fullTime), isFullTime(inPlay), isFullTime({}), isFullTime(null)], [true, false, false, false]);
  });
  await row('an in-play copy is replaced, marked final, and positions are stored', async () => {
    const b = bucket(); match(b, '1', 3, { home: 'Chelsea' }); const p = bsd({ 1: done });
    expect('finalized', (await run(b, p)).finalized, 1);
    expect('shots', b.body('bsd/epl/1/stats.json').shotmap.length, 5);
    expect('full', isFullTime(b.body('bsd/epl/1/incidents.json')), true);
    expect('meta', [b.meta('bsd/epl/1/incidents.json').final, b.meta('bsd/epl/1/incidents.json').home], ['true', 'Chelsea']);
    expect('positions', b.body('bsd/epl/1/average-positions.json'), { home: [1], away: [2] });
    expect('incidents written last', b.puts[b.puts.length - 1], 'bsd/epl/1/incidents.json');
  });
  await row('the first capture is kept beside it, once', async () => {
    const b = bucket(); match(b, '1');
    await run(b, bsd({ 1: done }));
    expect('kept shots', b.body('bsd/epl/1/stats.first.json').shotmap.length, 2);
    expect('kept incidents', b.body('bsd/epl/1/incidents.first.json'), inPlay);
    b.seed('bsd/epl/1/incidents.json', inPlay, 3); b.seed('bsd/epl/1/stats.json', stats(4), 3);
    await run(b, bsd({ 1: done }));
    expect('still the first', b.body('bsd/epl/1/stats.first.json').shotmap.length, 2);
  });
  await row('a copy that already says FT is still kept when the answer differs', async () => {
    const b = bucket(); match(b, '1', 3, {}, fullTime);
    await run(b, bsd({ 1: done }));
    expect('kept shots', b.body('bsd/epl/1/stats.first.json').shotmap.length, 2);
  });
  await row('an unchanged file gets no twin', async () => {
    const b = bucket(); match(b, '1', 3, {}, fullTime);
    await run(b, bsd({ 1: { incidents: fullTime, stats: stats(2) } }));
    expect('twins', [b.held.has('bsd/epl/1/stats.first.json'), b.held.has('bsd/epl/1/incidents.first.json')], [false, false]);
  });
  await row('a match captured minutes ago is left alone', async () => {
    const b = bucket(); match(b, '1', 0.5); const p = bsd({ 1: done });
    await run(b, p);
    expect('asked', p.asked, []);
  });
  await row('a final copy is not asked about again', async () => {
    const b = bucket(); match(b, '1'); const p = bsd({ 1: done });
    await run(b, p);
    const before = p.asked.length;
    await finalizeBsdCaptures({ bucket: b, token: 't', fetchImpl: p.fetchImpl, now: NOW + 24 * HOUR });
    expect('asked again', p.asked.length - before, 0);
  });
  await row('before full time nothing stored changes, and the ask is counted', async () => {
    const b = bucket(); match(b, '1');
    const answer = await run(b, bsd({ 1: { incidents: inPlay, stats: stats(9) } }));
    expect('answer', [answer.finalized, answer.notYet], [0, 1]);
    expect('shots', b.body('bsd/epl/1/stats.json').shotmap.length, 2);
    expect('meta', [b.meta('bsd/epl/1/incidents.json').tries, b.meta('bsd/epl/1/incidents.json').final], ['1', undefined]);
  });
  await row('a full-time answer with no shots does not replace a copy that has them', async () => {
    const b = bucket(); match(b, '1');
    const answer = await run(b, bsd({ 1: { incidents: fullTime, stats: stats(0) } }));
    expect('answer', [answer.finalized, answer.failed], [0, 1]);
    expect('shots', b.body('bsd/epl/1/stats.json').shotmap.length, 2);
    expect('final', b.meta('bsd/epl/1/incidents.json').final, undefined);
  });
  await row('a rate limit stops the pass', async () => {
    const b = bucket(); match(b, '1', 3); match(b, '2', 4); const p = bsd({ 1: { status: 429 }, 2: done });
    const answer = await run(b, p);
    expect('answer', [answer.stopped, answer.finalized, p.asked.length], [429, 0, 1]);
  });
  await row('newest never-asked first, perRun matches and no more', async () => {
    const b = bucket(); match(b, '1', 30); match(b, '2', 3); match(b, '3', 10); match(b, '4', 8, { tries: '1' });
    const p = bsd({ 1: done, 2: done, 3: done, 4: done });
    const answer = await run(b, p, { perRun: 2 });
    expect('order', p.asked.map((u) => /events\/(\d+)\//.exec(u)[1]), ['2', '2', '3', '3']);
    expect('pending', answer.pending, 4);
  });
  await row('a match asked eight times is left as it is', async () => {
    const b = bucket(); match(b, '1', 100, { tries: '8' }); const p = bsd({ 1: done });
    expect('pending', (await run(b, p)).pending, 0);
  });
  await row('one asked recently waits', async () => {
    const b = bucket(); match(b, '1', 2, { tries: '1' }); const p = bsd({ 1: done });
    expect('pending', (await run(b, p)).pending, 0);
  });
  await row('the Worker runs it on the half-hour cron and not on the five-minute one', async () => {
    const worker = (await import(pathToFileURL(join(SRC, 'index.js')).href)).default;
    const fire = async (cron) => {
      const b = bucket(Date.now());
      b.seed('bsd/epl/1/incidents.json', inPlay, 0); b.seed('bsd/epl/1/stats.json', stats(2), 0);
      for (const o of b.held.values()) o.uploaded = new Date(Date.now() - 3 * HOUR);
      const p = bsd({ 1: done });
      globalThis.fetch = p.fetchImpl;
      console.log = () => {};
      const waiting = [];
      await worker.scheduled({ cron, scheduledTime: Date.now() }, { FIELD_DATA: b, BSD_API_TOKEN: 't' }, { waitUntil: (w) => waiting.push(w) });
      await Promise.allSettled(waiting);
      console.log = log;
      return b.meta('bsd/epl/1/incidents.json').final || 'not final';
    };
    expect('half-hour', await fire('30 * * * *'), 'true');
    expect('five-minute', await fire('*/5 * * * *'), 'not final');
  });
  return results;
}

// Each break is one change; the anchor must be found exactly once or the mutation proves nothing.
const F = 'bsd-finalize.js';
const BREAKS = [
  ['the half-time marker counts as full time', F, "i.text === 'FT'", "(i.text === 'FT' || i.text === 'HT')"],
  ['a copy is taken up while the match may still be on', F, '(tries ? RETRY_MS : SETTLE_MS)', '(tries ? RETRY_MS : 0)'],
  ['a final copy is asked again', F, "meta.final === 'true' || ", ''],
  ['the first capture is not kept', F, 'if (changes(heldStatsText, stats)) await keepFirst', 'if (false) await keepFirst'],
  ['a twin is written for an unchanged file', F, "held !== null && held !== new TextDecoder().decode(answer.buf)", 'held !== null'],
  ['the kept capture is overwritten later', F, 'if (!(await bucket.head(kept))) ', ''],
  ['an empty answer replaces a full one', F, '(heldShots > 0 && shots(stats.body) === 0)', 'false'],
  ['a rate limit does not stop the pass', F, '[401, 402, 403, 429].includes(r.status)', '[401].includes(r.status)'],
  ['oldest first', F, '|| b.uploaded - a.uploaded', '|| a.uploaded - b.uploaded'],
  ['the cap on asks is gone', F, ' || tries >= MAX_TRIES', ''],
  ['only the first page of the store is read', F, 'cursor = page.truncated ? page.cursor : undefined;', 'cursor = undefined;'],
  ['the cron never calls it', 'index.js', 'ctx.waitUntil(finalizeBsdCaptures({', 'if (false) ctx.waitUntil(finalizeBsdCaptures({'],
];

function mutate() {
  const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
  let caught = 0;
  for (const [name, path, from, to] of BREAKS) {
    const dir = mkdtempSync(join(tmpdir(), 'bsd-final-'));
    try {
      cpSync(join(root, 'src'), join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const file = join(dir, 'src', path);
      const text = readFileSync(file, 'latin1');
      const count = text.split(from).length - 1;
      if (count !== 1) { console.log(`  NOT APPLIED ${name}: anchor found ${count} times`); continue; }
      writeFileSync(file, text.replace(from, () => to), 'latin1');
      const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, SRC_DIR: join(dir, 'src') }, encoding: 'utf8', timeout: 120000 });
      const red = run.status === 1 && /^\s*FAIL /m.test(run.stdout);
      console.log(`  ${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
      if (red) caught++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`check-bsd-finalize --mutate: ${caught} of ${BREAKS.length} breaks caught`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-bsd-finalize ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases (in-memory R2, stand-in BSD, no network)`);
process.exit(passed === results.length ? 0 : 1);
