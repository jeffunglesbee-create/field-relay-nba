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

/** BSD's lineups route: `events[id]` is { raw } (a 200 with that text), { status } (an answer with that status) or 'throw' (a network error). */
function bsdLineups(events) {
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(String(url));
    const m = /\/events\/(\d+)\/lineups\/$/.exec(String(url));
    const ev = m && events[m[1]];
    if (ev === 'throw') throw new Error('network');
    if (!ev) return new Response('{}', { status: 404 });
    if (ev.status) return new Response('{}', { status: ev.status });
    return new Response(ev.raw, { status: 200 });
  };
  return { asked, fetchImpl };
}
// a real confirmed sheet (EPL 209696, 2026-12-27) and a real predicted one (outbox/fixture-bsd-lineups-captures-2026-10-11.json)
const REAL = JSON.parse(readFileSync(new URL('../outbox/fixture-bsd-epl-209696-2026-12-27.json', import.meta.url), 'utf8')).lineups;
const PREDICTED = JSON.parse(readFileSync(new URL('../outbox/fixture-bsd-lineups-captures-2026-10-11.json', import.meta.url), 'utf8')).predicted;
const sheet = (id, patch = {}) => ({ ...REAL, event_id: Number(id), ...patch });
/** BSD's text as it arrives: indented, CRLF, one non-ASCII name. A store that re-serialises it would not hold these bytes. */
const asText = (obj) => `${JSON.stringify(obj, null, 1).replace(/\n/g, '\r\n')}\r\nAlavés`.replace(/\r\nAlavés$/, '\r\n');
const withName = (obj) => ({ ...obj, lineups: { ...obj.lineups, home: { ...obj.lineups.home, team_name: 'Alavés' } } });

async function cases() {
  const { finalizeBsdCaptures, isFullTime, captureLineups, LANE_LEDGER_KEY } = await import(pathToFileURL(join(SRC, 'bsd-finalize.js')).href);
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
  await row('one run of the half-hour cron stores the full-time copy of 100 matches, newest first, and leaves the next one', async () => {
    const worker = (await import(pathToFileURL(join(SRC, 'index.js')).href)).default;
    const b = bucket(Date.now());
    const events = {};
    for (let id = 1; id <= 101; id++) {
      b.seed(`bsd/epl/${id}/incidents.json`, inPlay, 0); b.seed(`bsd/epl/${id}/stats.json`, stats(2), 0);
      events[id] = done;
    }
    // every match was last written over three hours ago; match 1 is the newest and match 101 the oldest
    for (const [key, o] of b.held) o.uploaded = new Date(Date.now() - 3 * HOUR - Number(key.split('/')[2]) * 1000);
    const p = bsd(events);
    globalThis.fetch = p.fetchImpl;
    console.log = () => {};
    const waiting = [];
    await worker.scheduled({ cron: '30 * * * *', scheduledTime: Date.now() }, { FIELD_DATA: b, BSD_API_TOKEN: 't' }, { waitUntil: (w) => waiting.push(w) });
    await Promise.allSettled(waiting);
    console.log = log;
    const left = [];
    for (let id = 1; id <= 101; id++) if (b.meta(`bsd/epl/${id}/incidents.json`).final !== 'true') left.push(id);
    expect('matches left as they were', left, [101]);
  });

  // ── the lineups lane ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const final = (b, id, hoursAgo = 3, prefix = 'epl') => b.seed(`bsd/${prefix}/${id}/incidents.json`, fullTime, hoursAgo, { final: 'true' });
  const lane = (b, p, more = {}) => captureLineups({ bucket: b, token: 't', fetchImpl: p.fetchImpl, now: NOW, ...more });
  const idsAsked = (p) => p.asked.map((u) => /events\/(\d+)\//.exec(u)[1]);
  const ledgerOf = (b) => b.body(LANE_LEDGER_KEY);

  await row('a run takes no new match after ten minutes, and says so', async () => {
    const b = bucket(); const events = {};
    for (let id = 1; id <= 30; id++) { match(b, String(id), 3); events[id] = done; }
    const p = bsd(events);
    let t = 0;   // a clock that moves one minute each time the pass reads it: once at the start, then once before each match
    const answer = await run(b, p, { clock: () => (t += 60000) });
    expect('answer', [answer.stopped, answer.finalized, answer.pending, p.asked.length], ['time', 9, 30, 18]);
    const left = []; for (let id = 1; id <= 30; id++) if (b.meta(`bsd/epl/${id}/incidents.json`).final !== 'true') left.push(id);
    expect('matches left for the next run', left.length, 21);
  });
  await row('the time spent listing the store is part of the ten minutes', async () => {
    const b = bucket(); match(b, '1', 3); match(b, '2', 4);
    const p = bsd({ 1: done, 2: done });
    let t = 0;   // this clock moves only while the store is being listed: eleven minutes for the listing
    const list = b.list; let first = true;
    b.list = async (a) => { if (first) { t += 11 * 60000; first = false; } return list(a); };
    const answer = await run(b, p, { clock: () => t });
    expect('answer', [answer.stopped, answer.finalized, answer.pending, p.asked.length], ['time', 0, 2, 0]);
  });
  await row('the lane stores BSD\'s sheet byte for byte, with the capture facts beside it, and touches nothing else', async () => {
    const b = bucket(); final(b, '1'); const text = asText(withName(sheet('1'))); const p = bsdLineups({ 1: { raw: text } });
    const answer = await lane(b, p);
    expect('answer', [answer.asked, answer.written, answer.refused, answer.error], [1, 1, 0, null]);
    expect('bytes', b.held.get('bsd/epl/1/lineups.json').text, text);
    expect('meta', b.meta('bsd/epl/1/lineups.json'), { type: 'lineups', captured: new Date(NOW).toISOString(), lineup_status: 'confirmed', bsd_updated_at: '2026-12-27T15:55:12Z', source: 'finalize' });
    expect('writes', b.puts, ['bsd/epl/1/lineups.json']);
    expect('asked', p.asked, ['https://sports.bzzoiro.com/api/v2/events/1/lineups/']);
  });
  await row('the lane\'s tries are kept outside bsd/, so no match\'s keys change when one is recorded', async () => {
    expect('key', LANE_LEDGER_KEY.startsWith('bsd/'), false);
  });
  await row('a match not yet final, one that has its lineup, and one inside its settle hour are not asked', async () => {
    const b = bucket(); match(b, '1', 3); final(b, '2'); b.seed('bsd/epl/2/lineups.json', sheet('2'), 3); final(b, '3', 0.5); const p = bsdLineups({ 1: { raw: asText(sheet('1')) }, 2: { raw: asText(sheet('2')) }, 3: { raw: asText(sheet('3')) } });
    const answer = await lane(b, p);
    expect('asked', p.asked, []);
    expect('partition', [answer.finalMatches, answer.haveLineups, answer.tooFresh, answer.todo], [2, 1, 1, 0]);
  });
  await row('oldest first, and perRun matches and no more', async () => {
    const b = bucket(); final(b, '1', 30); final(b, '2', 3); final(b, '3', 10); final(b, '4', 50);
    const p = bsdLineups({ 1: { raw: asText(sheet('1')) }, 2: { raw: asText(sheet('2')) }, 3: { raw: asText(sheet('3')) }, 4: { raw: asText(sheet('4')) } });
    const answer = await lane(b, p, { perRun: 2 });
    expect('order', idsAsked(p), ['4', '1']);
    expect('answer', [answer.todo, answer.asked, answer.written], [4, 2, 2]);
  });
  await row('a predicted sheet is refused and counted, and nothing is stored', async () => {
    const b = bucket(); final(b, '1'); const p = bsdLineups({ 1: { raw: JSON.stringify({ ...PREDICTED, event_id: 1 }) } });
    const answer = await lane(b, p);
    expect('answer', [answer.written, answer.refused], [0, 1]);
    expect('stored', b.held.has('bsd/epl/1/lineups.json'), false);
    expect('ledger', [ledgerOf(b)['epl/1'].tries, ledgerOf(b)['epl/1'].reason.startsWith('not_confirmed')], [1, true]);
    expect('incidents untouched', b.puts.includes('bsd/epl/1/incidents.json'), false);
  });
  await row('a sheet about another event, and one with a thin side, are refused', async () => {
    const thin = sheet('2'); thin.lineups = { ...thin.lineups, home: { ...thin.lineups.home, players: thin.lineups.home.players.slice(0, 10) } };
    const b = bucket(); final(b, '1'); final(b, '2'); const p = bsdLineups({ 1: { raw: JSON.stringify(sheet('999')) }, 2: { raw: JSON.stringify(thin) } });
    await lane(b, p);
    expect('reasons', [ledgerOf(b)['epl/1'].reason, ledgerOf(b)['epl/2'].reason], ['event_mismatch', 'thin:home:10']);
    expect('stored', [b.held.has('bsd/epl/1/lineups.json'), b.held.has('bsd/epl/2/lineups.json')], [false, false]);
  });
  await row('a 404 is a refusal with its status as the reason', async () => {
    const b = bucket(); final(b, '1'); await lane(b, bsdLineups({ 1: { status: 404 } }));
    expect('entry', [ledgerOf(b)['epl/1'].tries, ledgerOf(b)['epl/1'].reason], [1, 'http_404']);
  });
  await row('a match refused six hours ago waits, and is asked again after', async () => {
    const b = bucket(); final(b, '1', 100); const p = bsdLineups({ 1: { raw: JSON.stringify(PREDICTED) } });
    await lane(b, p);
    const soon = await lane(b, p, { now: NOW + 5 * HOUR });
    expect('waiting', [soon.waiting, soon.asked, p.asked.length], [1, 0, 1]);
    const later = await lane(b, p, { now: NOW + 7 * HOUR });
    expect('asked again', [later.asked, p.asked.length, ledgerOf(b)['epl/1'].tries], [1, 2, 2]);
  });
  await row('three refusals and the match is left alone', async () => {
    const b = bucket(); final(b, '1', 100); const p = bsdLineups({ 1: { raw: JSON.stringify(PREDICTED) } });
    for (const h of [0, 7, 14]) await lane(b, p, { now: NOW + h * HOUR });
    expect('tries', ledgerOf(b)['epl/1'].tries, 3);
    const after = await lane(b, p, { now: NOW + 30 * HOUR });
    expect('left alone', [after.givenUp, after.asked, p.asked.length], [1, 0, 3]);
  });
  await row('an accepted sheet clears the match\'s earlier refusals', async () => {
    const b = bucket(); final(b, '1', 100); const events = { 1: { raw: JSON.stringify(PREDICTED) } }; const p = bsdLineups(events);
    await lane(b, p);
    events[1] = { raw: asText(sheet('1')) };
    const answer = await lane(b, p, { now: NOW + 7 * HOUR });
    expect('answer', [answer.written, answer.refused], [1, 0]);
    expect('ledger', ledgerOf(b)['epl/1'], undefined);
  });
  await row('a 401, 402, 403 or 429 ends the pass after one ask, and nothing is recorded', async () => {
    for (const status of [401, 402, 403, 429]) {
      const b = bucket(); final(b, '1', 30); final(b, '2', 3); const p = bsdLineups({ 1: { status }, 2: { raw: asText(sheet('2')) } });
      const answer = await lane(b, p);
      expect(`${status}`, [answer.stopped, answer.asked, answer.written, b.held.has(LANE_LEDGER_KEY)], [status, 1, 0, false]);
    }
  });
  await row('a server error is not a try: the match is held back six hours and keeps its count', async () => {
    const b = bucket(); final(b, '1', 100); const events = { 1: { status: 502 } }; const p = bsdLineups(events);
    const answer = await lane(b, p);
    expect('answer', [answer.transient, answer.refused], [1, 0]);
    expect('entry', [ledgerOf(b)['epl/1'].tries, ledgerOf(b)['epl/1'].reason], [0, 'transient']);
    const soon = await lane(b, p, { now: NOW + 3 * HOUR });
    expect('held back', [soon.waiting, soon.asked], [1, 0]);
  });
  await row('a thrown request is BSD not answering, not a refusal', async () => {
    const b = bucket(); final(b, '1'); const answer = await lane(b, bsdLineups({ 1: 'throw' }));
    expect('answer', [answer.transient, answer.refused, answer.error], [1, 0, null]);
  });
  await row('three unanswered asks in a row end the pass and record nothing about them', async () => {
    const b = bucket(); for (const id of ['1', '2', '3', '4', '5']) final(b, id, 30 - Number(id));
    const p = bsdLineups({ 1: { status: 503 }, 2: { status: 503 }, 3: { status: 503 }, 4: { raw: asText(sheet('4')) }, 5: { raw: asText(sheet('5')) } });
    const answer = await lane(b, p);
    expect('answer', [answer.asked, answer.transient, answer.written, b.held.has(LANE_LEDGER_KEY)], [3, 3, 0, false]);
  });
  await row('an answer in between ends the streak: the unanswered ones before it are held back', async () => {
    const b = bucket(); for (const id of ['1', '2', '3', '4']) final(b, id, 30 - Number(id));
    const p = bsdLineups({ 1: { status: 503 }, 2: { status: 503 }, 3: { raw: asText(sheet('3')) }, 4: { status: 503 } });
    const answer = await lane(b, p);
    expect('answer', [answer.asked, answer.written, answer.transient], [4, 1, 3]);
    expect('held back', Object.keys(ledgerOf(b)).sort(), ['epl/1', 'epl/2', 'epl/4']);
  });
  await row('a ledger that does not parse stops the pass and is left as it was', async () => {
    const b = bucket(); final(b, '1'); b.held.set(LANE_LEDGER_KEY, { text: '{not json', uploaded: new Date(NOW), customMetadata: {} });
    const p = bsdLineups({ 1: { raw: asText(sheet('1')) } });
    const answer = await lane(b, p);
    expect('answer', [answer.ledger, answer.asked, b.puts.length, b.held.get(LANE_LEDGER_KEY).text, answer.error], ['corrupt', 0, 0, '{not json', null]);
  });
  await row('the store is read to its last page (three keys a page here)', async () => {
    const b = bucket(); for (let i = 1; i <= 7; i++) final(b, String(i), 3 + i); b.seed('bsd/epl/9/lineups.json', sheet('9'), 3);
    const p = bsdLineups(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => [i, { raw: asText(sheet(String(i))) }])));
    const answer = await lane(b, p, { perRun: 20 });
    expect('answer', [answer.finalMatches, answer.todo, answer.written, answer.haveLineups], [7, 7, 7, 0]);
  });
  await row('a failed write is named in the answer and the pass does not throw', async () => {
    const b = bucket(); final(b, '1'); const real = b.put; b.put = async (k, ...r) => { if (k.endsWith('/lineups.json')) throw new Error('R2 down'); return real(k, ...r); };
    const answer = await lane(b, bsdLineups({ 1: { raw: asText(sheet('1')) } }));
    expect('answer', [answer.written, answer.error], [0, 'R2 down']);
  });
  await row('the Worker runs the lane on the half-hour cron and not on the five-minute one', async () => {
    const worker = (await import(pathToFileURL(join(SRC, 'index.js')).href)).default;
    const fire = async (cron) => {
      const b = bucket(Date.now()); final(b, '1', 0);
      for (const o of b.held.values()) o.uploaded = new Date(Date.now() - 3 * HOUR);
      const p = bsdLineups({ 1: { raw: asText(sheet('1')) } });
      globalThis.fetch = p.fetchImpl;
      console.log = () => {};
      const waiting = [];
      await worker.scheduled({ cron, scheduledTime: Date.now() }, { FIELD_DATA: b, BSD_API_TOKEN: 't' }, { waitUntil: (w) => waiting.push(w) });
      await Promise.allSettled(waiting);
      console.log = log;
      return b.held.has('bsd/epl/1/lineups.json');
    };
    expect('half-hour', await fire('30 * * * *'), true);
    expect('five-minute', await fire('*/5 * * * *'), false);
  });
  return results;
}

// Each break is one change; the anchor must be found exactly once or the mutation proves nothing.
const F = 'bsd-finalize.js';
const L = 'bsd-lineups.js';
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
  ['only the first page of the store is read', F, 'cursor = page.truncated ? page.cursor : undefined;\n    } while (cursor);\n    // never asked first', 'cursor = undefined;\n    } while (cursor);\n    // never asked first'],
  ['the cron never calls it', 'index.js', 'ctx.waitUntil(finalizeBsdCaptures({', 'if (false) ctx.waitUntil(finalizeBsdCaptures({'],
  ['the pass goes back to 10 matches a run', F, 'const PER_RUN = 100;', 'const PER_RUN = 10;'],
  ['the pass has no limit on matches a run', F, 'pending.slice(0, perRun)', 'pending'],
  ['the cron asks for fewer matches than the pass takes', 'index.js', 'finalizeBsdCaptures({ bucket: env.FIELD_DATA, token: env.BSD_API_TOKEN })', 'finalizeBsdCaptures({ bucket: env.FIELD_DATA, token: env.BSD_API_TOKEN, perRun: 10 })'],
  ['a run has no time limit', F, "if (clock() - started >= RUN_MS) { done.stopped = 'time'; break; }", ''],
  ['a run may take new matches for twenty minutes, past the fifteen a cron run lasts', F, 'const RUN_MS = 10 * 60 * 1000;', 'const RUN_MS = 20 * 60 * 1000;'],
  ['the ten minutes start after the store has been listed', F, 'const started = clock();\n    const pending = await pendingMatches(bucket, now);', 'const pending = await pendingMatches(bucket, now);\n    const started = clock();'],
  // the lineups lane (the rules it shares with the runner are broken one by one by scripts/mutate-backfill-bsd-lineups.mjs; these break the lane's own wiring and the shared rules as the Worker uses them)
  ['the cron never calls the lane', 'index.js', 'ctx.waitUntil(captureLineups({', 'if (false) ctx.waitUntil(captureLineups({'],
  ['the lane stores a predicted sheet', L, "body.lineup_status !== 'confirmed'", 'false'],
  ['the lane stores a sheet about another event', L, 'if (String(body.event_id) !== String(id)) return', 'if (false) return'],
  ['the lane stores a thin side', L, 'players.length < MIN_STARTERS', 'false'],
  ['the lane asks a match that has its lineup', L, 'if (held.has(lineupsKey(k.prefix, k.id))) { counts.haveLineups++; continue; }', ''],
  ['the lane asks a match inside its settle hour', L, 'now - at < settleMs', 'false'],
  ['the lane asks newest first', L, 'a.uploaded - b.uploaded || (a.key', 'b.uploaded - a.uploaded || (a.key'],
  ['the lane never gives a match up', L, 'if (e && e.tries >= maxTries) { counts.refused++; continue; }', ''],
  ['the lane asks a match that is not final', F, "(o.customMetadata || {}).final === 'true'", 'true'],
  ['the lane has no cap on asks', F, 'eligible.slice(0, perRun)', 'eligible'],
  ['the lane has no retry gate', F, 'return !e || !(now - Date.parse(e.last) < LANE_RETRY_MS);', 'return true;'],
  ['a refusal is not counted', F, 'next[key] = addTry(next[key], verdict.reason, at);', ''],
  ['a server error is counted as a try', F, "tries: prev && Number.isInteger(prev.tries) ? prev.tries : 0, first:", "tries: (prev && Number.isInteger(prev.tries) ? prev.tries : 0) + 1, first:"],
  ['a run of unanswered asks does not end the pass', F, 'if (streak >= LANE_TRANSIENT_STREAK) break;', ''],
  ['a run of unanswered asks is recorded', F, 'streak >= LANE_TRANSIENT_STREAK ? heldBack.slice(0, heldBack.length - streak) : heldBack', 'heldBack'],
  ['a rate limit does not end the lane', F, "if (kind === 'stop') { done.stopped = r.status; break; }", ''],
  ['a thrown request is read as a refusal', F, "const kind = r ? classifyStatus(r.status) : 'transient';", "const kind = r ? classifyStatus(r.status) : 'terminal';"],
  ['a 4xx is named by something else', F, 'reason: `http_${r.status}`', "reason: 'refused'"],
  ['the stored sheet is BSD\'s text read and written again', F, 'await bucket.put(lineupsKey(m.prefix, m.id), buf,', 'await bucket.put(lineupsKey(m.prefix, m.id), JSON.stringify(verdict.sheet),'],
  ['the capture facts are dropped', F, "type: 'lineups', captured: at,", "type: 'lineups',"],
  ['an accepted sheet leaves its refusals behind', F, 'if (key in next) { delete next[key]; changed = true; }', ''],
  ['a corrupt ledger is replaced', F, "if (held === null) { done.ledger = 'corrupt'; return done; }", "if (held === null) { done.ledger = 'corrupt'; }"],
  ['the lane keeps its tries inside bsd/', F, "'ledgers/bsd-lineups-lane.json'", "'bsd/lineups-lane.json'"],
  ['only the first page of the store is read by the lane', F, 'cursor = page.truncated ? page.cursor : undefined;\n    } while (cursor);\n    return listing;', 'cursor = undefined;\n    } while (cursor);\n    return listing;'],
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
