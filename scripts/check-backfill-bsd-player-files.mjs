#!/usr/bin/env node
// check-backfill-bsd-player-files.mjs: the runner scripts/backfill-bsd-player-files.mjs, run as it runs on a runner, against three stand-in servers on this
// machine (the relay's listing, BSD, Cloudflare's object PUT). Nothing here reaches a real host: the runner refuses any base that is not 127.0.0.1.
//
//   node scripts/check-backfill-bsd-player-files.mjs            the cases
//   node scripts/check-backfill-bsd-player-files.mjs --mutate   Rule 90: each broken copy of the runner must turn the cases red
//
// RUNNER_PATH points at another copy of the runner; --mutate uses it. Every match below is invented.
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve, join, dirname } from 'node:path';
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RUNNER = process.env.RUNNER_PATH || join(ROOT, 'scripts/backfill-bsd-player-files.mjs');
const HOUR = 3600000;
const HOME = 100, AWAY = 200;

// ── made-up answers ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const eventOf = (id, o = {}) => ({ id: Number(id), league_id: o.league ?? 1, season_id: 1058, home_team_id: HOME, away_team_id: AWAY, event_date: new Date(Date.now() - 30 * HOUR).toISOString(), status: o.status ?? 'finished', has_xg: true });
const playersOf = (id) => ({ event_id: Number(id), count: 28, player_stats: [...Array(14).keys()].flatMap((i) => [{ player_id: 1 + i, team_id: HOME, minutes_played: 90 }, { player_id: 21 + i, team_id: AWAY, minutes_played: 90 }]) });
/** The text as a provider sends it: indented, CRLF, one name outside ASCII. A runner that decoded it and encoded it again would not send these bytes on. */
const asSent = (obj) => JSON.stringify({ ...obj, note: 'Alavés' }, null, 1).replace(/\n/g, '\r\n');

// ── the three stand-ins; `world` is replaced for each case ─────────────────────────────────────────────────────────────────────────────────────────────────────
let world;
function newWorld(matches, o = {}) {
  const store = new Map();
  const bsd = {};
  for (const m of matches) {
    const prefix = m.prefix ?? 'epl', at = new Date(Date.now() - (m.hoursAgo ?? 30) * HOUR).toISOString();
    store.set(`bsd/${prefix}/${m.id}/incidents.json`, { size: 10, uploaded: at });
    store.set(`bsd/${prefix}/${m.id}/stats.json`, { size: 10, uploaded: at });
    if (m.filed) for (const name of ['event', 'player-stats']) store.set(`bsd-players/${prefix}/${m.id}/${name}.json`, { size: 10, uploaded: at });
    bsd[m.id] = { event: m.event ?? { raw: asSent(eventOf(m.id, m)) }, playerStats: m.playerStats ?? { raw: asSent(playersOf(m.id)) } };
  }
  world = { store, bsd, bsdLog: [], cfLog: [], relayCalls: 0, ...o };
  return world;
}
const send = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
const relay = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const n = ++world.relayCalls;
  if (u.pathname !== '/bsd/r2/list') return send(res, 404, {});
  if (world.relayFailFrom && n >= world.relayFailFrom) return send(res, 500, {});
  const prefix = u.searchParams.get('prefix');
  const keys = [...world.store.keys()].filter((k) => k.startsWith(prefix)).sort();
  const cursor = u.searchParams.get('cursor');
  const from = cursor === null ? 0 : Number(cursor);   // no cursor is the first page; a cursor is the offset this stand-in handed out
  send(res, 200, {
    prefix: world.relayOtherPrefix && prefix === 'bsd-players/' ? 'bsd/wc26/' : prefix, limit: 4,
    keys: keys.slice(from, from + 4).map((k) => ({ key: k, ...world.store.get(k) })), truncated: from + 4 < keys.length, cursor: from + 4 < keys.length ? String(from + 4) : null,
  });
});
const bsdServer = http.createServer((req, res) => {
  const m = /^\/api\/v2\/events\/(\d+)\/(?:(player-stats)\/)?$/.exec(req.url);
  world.bsdLog.push({ path: req.url.replace('/api/v2/events/', ''), auth: req.headers.authorization, agent: req.headers['user-agent'], accept: req.headers.accept, at: performance.now() });
  if (world.onBsd && world.onBsd(world.bsdLog.length) === 'hang') return;             // never answered: the case ends the runner
  const spec = m && world.bsd[m[1]] ? world.bsd[m[1]][m[2] ? 'playerStats' : 'event'] : undefined;
  if (spec === undefined) return send(res, 404, {});
  if (Number.isInteger(spec.http)) return send(res, spec.http, {});
  send(res, 200, spec.raw);
});
const cf = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const m = /^\/client\/v4\/accounts\/acct-1\/r2\/buckets\/field-relay-data\/objects\/(.+)$/.exec(req.url);
    world.cfLog.push({ method: req.method, key: m ? m[1] : null, auth: req.headers.authorization, type: req.headers['content-type'], body: body.toString('utf8') });
    if (!m || req.method !== 'PUT') return send(res, 404, { success: false });
    if (world.cfFail && world.cfFail(m[1])) return send(res, 500, { success: false, errors: [{ message: 'no' }] });
    if (!(world.cfLose && world.cfLose(m[1]))) world.store.set(m[1], { size: body.length + (world.cfResize && world.cfResize(m[1]) ? 1 : 0), uploaded: new Date().toISOString() });
    send(res, 200, { success: true });
  });
});
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));

/** Run the runner once. `env` is added to the stand-ins' addresses; `onChild` is handed the child so a case can end it. */
async function runner(bases, outbox, env = {}, onChild = null) {
  const child = spawn(process.execPath, [RUNNER], {
    env: { PATH: process.env.PATH, RELAY_BASE: bases.relay, BSD_BASE: bases.bsd, CF_BASE: bases.cf, OUTBOX_DIR: outbox, SPACING_MS: '0', BSD_TIMEOUT_MS: '4000',
      BSD_API_TOKEN: 'bsd-tok', CLOUDFLARE_API_TOKEN: 'cf-tok', CLOUDFLARE_ACCOUNT_ID: 'acct-1', DRY_RUN: 'false', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '', stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  if (onChild) onChild(child);
  const code = await new Promise((r) => child.on('close', (c, sig) => r(c === null ? `signal:${sig}` : c)));
  return { code, stdout, stderr };
}

async function cases() {
  const bases = { relay: await listen(relay), bsd: await listen(bsdServer), cf: await listen(cf) };
  const results = [];
  const expect = (name, got, want) => {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`);
  };
  const dirs = [];
  const box = () => { const d = mkdtempSync(join(tmpdir(), 'player-fill-out-')); dirs.push(d); return d; };
  const json = (dir, name) => (existsSync(join(dir, `bsd-player-files-backfill-${name}.json`)) ? JSON.parse(readFileSync(join(dir, `bsd-player-files-backfill-${name}.json`), 'utf8')) : null);
  const row = async (title, fn) => {
    try { await fn(); results.push([true, title]); }
    catch (e) { results.push([false, `${title}: ${e.message}`]); }
  };
  const paths = () => world.bsdLog.map((l) => l.path);
  const three = () => [{ id: 1, hoursAgo: 50 }, { id: 2, hoursAgo: 40 }, { id: 3, hoursAgo: 30 }];

  await row('a plan asks BSD nothing and writes nothing to the bucket', async () => {
    newWorld([...three(), { id: 4, filed: true }, { id: 5, prefix: 'wc26' }, { id: 6, hoursAgo: 0.5 }]);
    const out = box();
    const r = await runner(bases, out, { DRY_RUN: 'true', BSD_API_TOKEN: '', CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });
    const plan = json(out, 'plan');
    expect('exit', r.code, 0);
    expect('asked and written', [world.bsdLog.length, world.cfLog.length], [0, 0]);
    expect('plan', [plan.mode, plan.counts, plan.outside, plan.byCompetition.epl, plan.byCompetition.mls], ['plan', { matches: 5, filed: 1, givenUp: 0, notFinal: 0, tooFresh: 1, todo: 3 }, 1, { stored: 5, filed: 1, toAsk: 3 }, { stored: 0, filed: 0, toAsk: 0 }]);
    expect('line', plan.coverageLine, 'PLAN: 5 matches read from 4 listing page(s); 1 have both files; 3 to ask (at most 3 this run, 6 requests); BSD was asked 0 times');
    expect('no run files', [json(out, 'latest'), json(out, 'ledger')], [null, null]);
  });
  await row('DRY_RUN must be said: unset or anything else is an error before a single request', async () => {
    for (const v of [undefined, '', 'yes', 'TRUE']) {
      newWorld(three());
      const r = await runner(bases, box(), { DRY_RUN: v });
      expect(`DRY_RUN=${v}`, [r.code === 0, world.relayCalls, world.bsdLog.length], [false, 0, 0]);
    }
  });
  await row('a base that is not this machine is refused, and so is a cap outside 2 to 2000', async () => {
    newWorld(three());
    const away = await runner(bases, box(), { DRY_RUN: 'true', BSD_BASE: 'https://example.invalid' });
    expect('another host', [away.code === 0, /may only point at/.test(away.stderr), world.relayCalls], [false, true, 0]);
    for (const v of ['1', '2001', '10.5', 'many']) {
      newWorld(three());
      const r = await runner(bases, box(), { MAX_CALLS: v });
      expect(`MAX_CALLS=${v}`, [r.code === 0, world.bsdLog.length], [false, 0]);
    }
  });
  await row('a run asks the event then the player rows, oldest first, and stores the bytes BSD sent; it waits for no full-time mark', async () => {
    const w = newWorld([...three(), { id: 4, filed: true }, { id: 5, prefix: 'wc26' }]);
    const out = box();
    const r = await runner(bases, out);
    const latest = json(out, 'latest');
    expect('exit', r.code, 0);
    expect('asked', paths(), ['1/', '1/player-stats/', '2/', '2/player-stats/', '3/', '3/player-stats/']);
    expect('headers', [...new Set(w.bsdLog.map((l) => `${l.auth}|${l.agent}|${l.accept}`))], ['Token bsd-tok|FIELD/1.0|application/json']);
    expect('written', w.cfLog.map((l) => `${l.method} ${l.key}`), [1, 2, 3].flatMap((i) => [`PUT bsd-players/epl/${i}/event.json`, `PUT bsd-players/epl/${i}/player-stats.json`]));
    expect('bytes', [w.cfLog[0].body, w.cfLog[1].body], [asSent(eventOf(1)), asSent(playersOf(1))].map((t, i) => (i === 0 ? t.replace(/"event_date": "[^"]+"/, w.cfLog[0].body.match(/"event_date": "[^"]+"/)[0]) : t)));
    expect('the write is signed and typed', [...new Set(w.cfLog.map((l) => `${l.auth}|${l.type}`))], ['Bearer cf-tok|application/json']);
    expect('report', [latest.mode, latest.partial, latest.calls, latest.asked, latest.written, latest.filesWritten, latest.refused, latest.stoppedBecause, latest.capReached, latest.remainingToAsk, latest.verified],
      ['run', false, 6, 3, 3, 6, 0, null, false, 0, { checked: 6, missing: [], sizeDiffers: [], unverified: false }]);
    expect('after', latest.counts.after, { matches: 4, filed: 4, givenUp: 0, notFinal: 0, tooFresh: 0, todo: 0 });
    expect('the report carries no player row', /minutes_played|player_id/.test(JSON.stringify(latest)), false);
    expect('ledger', json(out, 'ledger').tries, {});
    expect('line', /^RUN: 6 requests for 3 of 3 matches to ask \(cap 100 requests\); stored 3 matches \(6 files\); refused 0; no answer 0; verified 6 of 6 written keys; 0 left to ask$/m.test(r.stdout), true);
  });
  await row('requests are spaced', async () => {
    const w = newWorld(three());
    await runner(bases, box(), { SPACING_MS: '60' });
    const gaps = w.bsdLog.slice(1).map((l, i) => l.at - w.bsdLog[i].at);
    expect('six requests, every gap 50 ms or more', [w.bsdLog.length, gaps.filter((g) => g < 50).length], [6, 0]);
  });
  await row('a 401, 402, 403 or 429 ends the run: exit 1, nothing more is asked, what was stored before it is verified', async () => {
    for (const code of [429, 401, 402, 403]) {
      const w = newWorld(three());
      w.bsd[2].event = { http: code };
      const out = box();
      const r = await runner(bases, out);
      const latest = json(out, 'latest');
      expect(`${code}`, [r.code, paths(), latest.written, latest.ended, latest.stoppedBecause, latest.verified.checked, json(out, 'ledger').tries],
        [1, ['1/', '1/player-stats/', '2/'], 1, 'provider-stop', `BSD answered ${code}: the run ended there and asked nothing more`, 2, {}]);
    }
  });
  await row('a refusal is one try in the ledger and not a stop; the next run waits six hours for it, and three tries leave it alone', async () => {
    const w = newWorld(three());
    w.bsd[2].event = { raw: JSON.stringify(eventOf(2, { status: 'postponed' })) };
    w.bsd[3].playerStats = { raw: JSON.stringify({ event_id: 3, player_stats: [] }) };
    const out = box();
    const r = await runner(bases, out);
    const latest = json(out, 'latest'), ledger = json(out, 'ledger');
    expect('first run', [r.code, paths(), latest.written, latest.refused, latest.refusedByReason, latest.refusals, latest.remainingToAsk],
      [0, ['1/', '1/player-stats/', '2/', '3/', '3/player-stats/'], 1, 2, { 'not_finished:postponed': 1, rows_empty: 1 }, [{ match: 'epl/2', reason: 'not_finished:postponed' }, { match: 'epl/3', reason: 'rows_empty' }], 2]);
    expect('ledger', [ledger.maxTries, Object.fromEntries(Object.entries(ledger.tries).map(([k, e]) => [k, [e.reason, e.tries]]))], [3, { 'epl/2': ['not_finished:postponed', 1], 'epl/3': ['rows_empty', 1] }]);
    w.bsdLog.length = 0;
    const again = await runner(bases, out);
    expect('second run, minutes later', [again.code, paths(), json(out, 'latest').waiting, Object.values(json(out, 'ledger').tries).map((e) => e.tries)], [0, [], 2, [1, 1]]);
    const old = new Date(Date.now() - 7 * HOUR).toISOString();
    writeFileSync(join(out, 'bsd-player-files-backfill-ledger.json'), JSON.stringify({ tries: { 'epl/2': { reason: 'not_finished:postponed', tries: 3, first: old, last: old }, 'epl/3': { reason: 'rows_empty', tries: 2, first: old, last: old } } }));
    const third = await runner(bases, out);
    expect('seven hours on', [third.code, paths(), json(out, 'latest').counts.givenUp, json(out, 'latest').givenUp, Object.values(json(out, 'ledger').tries).map((e) => e.tries)], [0, ['3/', '3/player-stats/'], 1, { 'not_finished:postponed': 1, rows_empty: 1 }, [3, 3]]);
  });
  await row('a ledger that does not read is an error before a single request, and the file is left as it was', async () => {
    for (const bad of ['{ cut', '{"tries":[]}', '{"tries":{"epl/1":{"reason":"x"}}}']) {
      newWorld(three());
      const out = box();
      writeFileSync(join(out, 'bsd-player-files-backfill-ledger.json'), bad);
      const r = await runner(bases, out);
      expect(`ledger ${bad}`, [r.code === 0, world.bsdLog.length, readFileSync(join(out, 'bsd-player-files-backfill-ledger.json'), 'utf8')], [false, 0, bad]);
    }
  });
  await row('a write that fails ends the run with exit 1', async () => {
    const w = newWorld(three(), { cfFail: (k) => k === 'bsd-players/epl/2/player-stats.json' });
    const out = box();
    const r = await runner(bases, out);
    const latest = json(out, 'latest');
    expect('answer', [r.code, paths(), latest.written, /^error: R2 PUT bsd-players\/epl\/2\/player-stats\.json: HTTP 500/.test(latest.stoppedBecause), latest.verified.checked], [1, ['1/', '1/player-stats/', '2/', '2/player-stats/'], 1, true, 3]);
    expect('the half-written match is still to ask', latest.remainingToAsk, 2);
    expect('and no token is in the report or the output', /cf-tok|bsd-tok/.test(JSON.stringify(latest) + r.stdout + r.stderr), false);
    expect('writes tried', w.cfLog.length, 4);
  });
  await row('every key written is looked for afterwards: a missing one or another size is exit 1', async () => {
    newWorld(three(), { cfLose: (k) => k === 'bsd-players/epl/3/event.json' });
    let out = box();
    let r = await runner(bases, out);
    expect('missing', [r.code, json(out, 'latest').verified, /VERIFY FAILED/.test(r.stderr)], [1, { checked: 6, missing: ['bsd-players/epl/3/event.json'], sizeDiffers: [], unverified: false }, true]);
    newWorld(three(), { cfResize: (k) => k === 'bsd-players/epl/1/player-stats.json' });
    out = box();
    r = await runner(bases, out);
    expect('size', [r.code, json(out, 'latest').verified.sizeDiffers], [1, ['bsd-players/epl/1/player-stats.json']]);
    newWorld(three(), { relayFailFrom: 4 });                      // the two listings before the run are three pages; the listing after the run is the fourth call
    out = box();
    r = await runner(bases, out);
    expect('no second listing', [r.code, json(out, 'latest').verified.unverified, /verification listing failed/.test(json(out, 'latest').stoppedBecause)], [1, true, true]);
  });
  await row('the cap on requests holds, and a match is never started with one request left', async () => {
    newWorld(three());
    const out = box();
    const r = await runner(bases, out, { MAX_CALLS: '5' });
    const latest = json(out, 'latest');
    expect('answer', [r.code, world.bsdLog.length, latest.written, latest.capReached, latest.stoppedBecause, latest.remainingToAsk], [0, 4, 2, true, null, 1]);
  });
  await row('a run without its three secrets asks nothing', async () => {
    for (const k of ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
      newWorld(three());
      const r = await runner(bases, box(), { [k]: '' });
      expect(k, [r.code, world.bsdLog.length, world.cfLog.length], [1, 0, 0]);
    }
  });
  await row('fifty refused matches in a row end the run, and none of them is counted as a try', async () => {
    const many = Array.from({ length: 53 }, (_, i) => ({ id: i + 1, hoursAgo: 100 - i, status: 'cancelled' }));
    many[0].status = 'finished';
    newWorld(many);
    const out = box();
    const r = await runner(bases, out, { MAX_CALLS: '2000' });
    const latest = json(out, 'latest');
    expect('answer', [r.code, world.bsdLog.length, latest.written, latest.refused, latest.uncounted, latest.ended, /^50 matches in a row were refused/.test(latest.stoppedBecause), json(out, 'ledger').tries],
      [1, 52, 1, 50, 50, 'refused-streak', true, {}]);
  });
  await row('three requests in a row with no answer end the run', async () => {
    const w = newWorld([...three(), { id: 4, hoursAgo: 20 }]);
    for (const i of [2, 3, 4]) w.bsd[i].event = { http: 503 };
    const out = box();
    const r = await runner(bases, out);
    const latest = json(out, 'latest');
    expect('answer', [r.code, paths(), latest.transient, latest.transientReasons, latest.ended, /^3 requests in a row got no answer/.test(latest.stoppedBecause), json(out, 'ledger').tries],
      [1, ['1/', '1/player-stats/', '2/', '3/', '4/'], 3, { http_503: 3 }, 'transient-streak', true, {}]);
  });
  await row('a listing that answers for another prefix is an error, not an empty folder', async () => {
    newWorld(three(), { relayOtherPrefix: true });
    const r = await runner(bases, box());
    expect('answer', [r.code === 0, world.bsdLog.length, /relay list bsd-players\//.test(r.stderr)], [false, 0, true]);
  });
  await row('every 25th request writes the numbers so far, and a run that is ended says so', async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, hoursAgo: 100 - i }));
    let out = box(), child = null;
    newWorld(many, { onBsd: (n) => { if (n === 26) { child.kill('SIGKILL'); return 'hang'; } return null; } });
    let r = await runner(bases, out, {}, (c) => { child = c; });
    let latest = json(out, 'latest');
    expect('killed outright after 25', [r.code, latest && [latest.partial, latest.calls, latest.filesWritten]], ['signal:SIGKILL', [true, 25, 24]]);
    out = box();
    newWorld(many, { onBsd: (n) => { if (n === 26) { child.kill('SIGTERM'); return 'hang'; } return null; } });
    r = await runner(bases, out, {}, (c) => { child = c; });
    latest = json(out, 'latest');
    expect('asked to stop', [r.code, latest.partial, latest.calls, latest.stoppedBecause], [1, true, 26, 'killed by SIGTERM']);
  });

  for (const s of [relay, bsdServer, cf]) { s.closeAllConnections(); s.close(); }
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  return results;
}

// Each break is one change to the runner; the anchor must be found exactly once or the mutation proves nothing.
const BREAKS = [
  ['any DRY_RUN but true is a run', "if (process.env.DRY_RUN !== 'true' && process.env.DRY_RUN !== 'false') throw new Error(", "if (false) throw new Error("],
  ['a plan asks BSD and writes', 'if (!dryRun) { try { await run(); }', 'if (true) { try { await run(); }'],
  ['a base may be any host', "if (!/^http:\\/\\/127\\.0\\.0\\.1:[0-9]+$/.test(v)) throw new Error(", 'if (false) throw new Error('],
  ['the cap may be anything', 'if (!Number.isInteger(v) || v < 2 || v > 2000) throw new Error(', 'if (!Number.isInteger(v) || v < 1 || v > 200000) throw new Error('],
  ['the cap is not handed on', 'perRun: Infinity, maxCalls, needFinal: false,', 'perRun: Infinity, needFinal: false,'],
  ['the runner waits for a full-time mark it cannot see', 'maxCalls, needFinal: false, refusedStreak', 'maxCalls, needFinal: true, refusedStreak'],
  ['a run of refusals never ends the run', 'refusedStreak: REFUSED_STREAK });', 'refusedStreak: Infinity });'],
  ['requests are not spaced', 'if (requests > 0) await sleep(SPACING_MS);', ''],
  ['the numbers are not written every 25th request', 'if (requests % FLUSH_EVERY === 0) writeFiles(true);', ''],
  ['a run that is ended writes nothing', 'try { writeFiles(true); } catch { /* the exit code says it */ }', ''],
  ['BSD is asked with another scheme', 'headers: { Authorization: `Token ${process.env.BSD_API_TOKEN}`,', 'headers: { Authorization: `Bearer ${process.env.BSD_API_TOKEN}`,'],
  ['the write is not signed', "headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json' }, body: buf,", "headers: { 'Content-Type': 'application/json' }, body: buf,"],
  ['the write goes to another bucket', "const BUCKET = 'field-relay-data';", "const BUCKET = 'field-relay-data-2';"],
  ['the stored text is decoded and encoded again', "'Content-Type': 'application/json' }, body: buf, signal", "'Content-Type': 'application/json' }, body: JSON.stringify(JSON.parse(buf.toString('utf8'))), signal"],
  ['a failed write is not noticed', 'if (!res.ok) throw new Error(`R2 PUT ${key}: HTTP ${res.status}: ${text.slice(0, 300)}`);', ''],
  ['a failed write is not a stop', 'if (done.error) report.stoppedBecause = `error: ${done.error}`;\n  else if', 'if (false) report.stoppedBecause = `error: ${done.error}`;\n  else if'],
  ['a rate limit is not a stop', "else if (done.ended === 'provider-stop') report.stoppedBecause = `BSD answered ${done.stopped}: the run ended there and asked nothing more`;", "else if (false) report.stoppedBecause = '';"],
  ['a streak is not a stop', 'else if (done.ended && WHY[done.ended]) report.stoppedBecause = WHY[done.ended];', ''],
  ['a stop is exit 0', 'if (report.stoppedBecause) { console.error(`STOPPED: ${report.stoppedBecause}`); process.exit(1); }', ''],
  ['the written keys are not looked for', 'report.verified = { ...verifyWritten(written, after.keys), unverified: false };', 'report.verified = { checked: written.length, missing: [], sizeDiffers: [], unverified: false };'],
  ['a key that did not verify is exit 0', 'if (bad) { console.error(', 'if (false) { console.error('],
  ['a failed second listing is not a stop', 'report.stoppedBecause = report.stoppedBecause || `verification listing failed:', 'report.note = `verification listing failed:'],
  ['a ledger that is not JSON is replaced', 'catch (e) { throw new Error(`${ledgerPath} exists and is not JSON (${e.message}); not replacing it with an empty ledger`); }', 'catch (e) { return {}; }'],
  ['a ledger with no tries is replaced', "if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error(", "if (!t || typeof t !== 'object' || Array.isArray(t)) return {}; if (false) throw new Error("],
  ['a ledger entry with no count is taken', "if (!e || !Number.isInteger(e.tries) || typeof e.reason !== 'string') throw new Error(", 'if (false) throw new Error('],
  ['the tries are not kept', 'writeLedger: async (next) => { ledgerOut = next; },', 'writeLedger: async () => {},'],
  ['the ledger file is not written', 'if (!dryRun && !partial) {', 'if (false) {'],
  ['a run starts without its secrets', "if (!process.env[k]) throw new Error(`${k} is not set`);", ''],
  ['a listing for another prefix is read as this one', 'if (!Array.isArray(d.keys) || d.prefix !== prefix) throw new Error(', 'if (!Array.isArray(d.keys)) throw new Error('],
  ['only the first page of a listing is read', 'cursor = d.truncated ? d.cursor : null;', 'cursor = null;'],
  ['the report lists no refusal', 'refusals: done.refusals });', 'refusals: [] });'],
];

async function mutate() {
  // the runner, the one script it imports and all of src/: the control below fails if that is not everything it needs
  const NEEDS = ['scripts/backfill-bsd-player-files.mjs', 'scripts/bsd-lineups-backfill-lib.mjs'];
  const copy = () => {
    const dir = mkdtempSync(join(tmpdir(), 'player-fill-'));
    cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
    for (const f of NEEDS) { mkdirSync(dirname(join(dir, f)), { recursive: true }); cpSync(join(ROOT, f), join(dir, f)); }
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    try { symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules')); } catch { /* no node_modules here: the runner imports no package */ }
    return dir;
  };
  const red = (dir) => {
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, RUNNER_PATH: join(dir, NEEDS[0]) }, encoding: 'utf8', timeout: 240000 });
    return { red: run.status === 1 && /^\s*FAIL /m.test(run.stdout), pass: run.status === 0 };
  };
  const control = copy();
  const clean = red(control);
  rmSync(control, { recursive: true, force: true });
  if (!clean.pass) { console.log('CONTROL the unmodified copy of the runner does not pass: the copy is incomplete or the cases are red'); return 2; }
  let caught = 0, applied = 0;
  for (const [name, from, to] of BREAKS) {
    const dir = copy();
    try {
      const file = join(dir, NEEDS[0]);
      const text = readFileSync(file, 'utf8');
      const n = text.split(from).length - 1;
      if (n !== 1) { console.log(`  NOT APPLIED ${name}: anchor found ${n} times`); continue; }
      writeFileSync(file, text.replace(from, () => to));
      applied++;
      const r = red(dir);
      console.log(`  ${r.red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
      if (r.red) caught++;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  console.log(`check-backfill-bsd-player-files --mutate: ${caught} of ${BREAKS.length} breaks caught (${applied} applied; control: the unmodified copy passes)`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(await mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-backfill-bsd-player-files ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases (the runner as a child process against three stand-in servers on 127.0.0.1; no real host)`);
process.exit(passed === results.length ? 0 : 1);
