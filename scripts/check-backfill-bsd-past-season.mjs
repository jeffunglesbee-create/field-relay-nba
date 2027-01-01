#!/usr/bin/env node
// check-backfill-bsd-past-season.mjs: the runner scripts/backfill-bsd-past-season.mjs, run as it runs on a runner, against three stand-in servers on this
// machine (the relay's listing, the provider, Cloudflare's object PUT). Nothing here reaches a real host: the runner refuses any base that is not 127.0.0.1.
//
//   node scripts/check-backfill-bsd-past-season.mjs            the cases
//   node scripts/check-backfill-bsd-past-season.mjs --mutate   Rule 90: each broken copy of the runner must turn the cases red
//
// RUNNER_PATH points at another copy of the runner; --mutate uses it. Every match below is invented.
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve, join, dirname } from 'node:path';
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RUNNER = process.env.RUNNER_PATH || join(ROOT, 'scripts/backfill-bsd-past-season.mjs');
const HOUR = 3600000;
const HOME = 100, AWAY = 200;
// The provider's league id and past-season id for each competition, as the runner must ask for them (pinned against the source by scripts/check-player-rows.mjs).
const LEAGUE = { epl: 1, mls: 18, ucl: 7, europa: 8, conference: 83, eflchamp: 12, eflcup: 40, laliga: 3, seriea: 4, bundesliga: 5, ligue1: 6 };
const SEASON = { epl: 337, mls: 159, ucl: 268, europa: 280, conference: 1607, eflchamp: 243, eflcup: 1093, laliga: 294, seriea: 358, bundesliga: 228, ligue1: 317 };
const FOUR = ['event', 'player-stats', 'stats', 'incidents'];
const RECORD_KEY = 'ledgers/bsd-past-season-fill.json';

// ── made-up answers ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const dayOf = (n) => new Date(Date.UTC(2025, 7, 1) + Number(n) * 24 * HOUR).toISOString();   // a date of a past season; a larger id is a later match
const eventOf = (id, o = {}) => ({ id: Number(id), league_id: LEAGUE[o.prefix ?? 'epl'], season_id: SEASON[o.prefix ?? 'epl'], home_team_id: HOME, away_team_id: AWAY, event_date: dayOf(id), status: o.eventStatus ?? 'finished', has_xg: true, home_score: 1, away_score: 0 });
const playersOf = (id) => ({ event_id: Number(id), count: 28, player_stats: [...Array(14).keys()].flatMap((i) => [{ player_id: 1 + i, team_id: HOME, minutes_played: 90 }, { player_id: 21 + i, team_id: AWAY, minutes_played: 90 }]) });
const statsOf = (id) => ({ event_id: Number(id), shotmap: [] });
const incidentsOf = () => ({ incidents: [{ type: 'goal', player_id: 1, is_home: true, minute: 10 }] });
/** The text as a provider sends it: indented, CRLF, one name outside ASCII. A runner that decoded it and encoded it again would not send these bytes on. */
const asSent = (obj) => JSON.stringify({ ...obj, note: 'Alavés' }, null, 1).replace(/\n/g, '\r\n');

// ── the three stand-ins; `world` is replaced for each case ─────────────────────────────────────────────────────────────────────────────────────────────────────
// A match: { id, prefix, status (in the season list), eventStatus (in its own event answer), stored: true | [file names], inStore, listSeason }.
let world;
function newWorld(matches, o = {}) {
  const store = new Map();
  const bsd = {};
  const lists = Object.fromEntries(Object.keys(LEAGUE).map((c) => [c, []]));
  const at = new Date(Date.now() - 30 * HOUR).toISOString();
  for (const m of matches) {
    const prefix = m.prefix ?? 'epl';
    if (m.inStore) store.set(`bsd/${prefix}/${m.id}/incidents.json`, { size: 10, uploaded: at });
    for (const name of m.stored === true ? FOUR : m.stored || []) store.set(`bsd-players/past/${prefix}/${m.id}/${name}.json`, { size: 10, uploaded: at });
    lists[prefix].push({ id: m.id, league_id: LEAGUE[prefix], season_id: m.listSeason ?? SEASON[prefix], status: m.status === undefined ? 'finished' : m.status, event_date: dayOf(m.id), home_team_id: HOME, away_team_id: AWAY });
    bsd[m.id] = {
      event: { raw: asSent(eventOf(m.id, { prefix, eventStatus: m.eventStatus })) }, 'player-stats': { raw: asSent(playersOf(m.id)) },
      stats: { raw: asSent(statsOf(m.id)) }, incidents: { raw: asSent(incidentsOf()) },
    };
  }
  world = { store, bsd, lists, bsdLog: [], cfLog: [], relayCalls: 0, page: 2, ...o };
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
    prefix: world.relayOtherPrefix && prefix === 'bsd-players/past/' ? 'bsd/wc26/' : prefix, limit: 4,
    keys: keys.slice(from, from + 4).map((k) => ({ key: k, ...world.store.get(k) })), truncated: from + 4 < keys.length, cursor: from + 4 < keys.length ? String(from + 4) : null,
  });
});
const isList = (url) => url.startsWith('/api/v2/events/?');
const bsdServer = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  world.bsdLog.push({ path: req.url.replace('/api/v2/events/', ''), list: isList(req.url), auth: req.headers.authorization, agent: req.headers['user-agent'], accept: req.headers.accept, at: performance.now() });
  if (world.onBsd && world.onBsd(world.bsdLog.filter((l) => !l.list).length, req.url) === 'hang') return;   // never answered: the case ends the runner
  if (isList(req.url)) {
    // a season list: pages of `world.page`, and a `next` link that names another host (the runner must follow its path, at the provider's base)
    const league = Number(u.searchParams.get('league_id')), season = Number(u.searchParams.get('season_id'));
    const prefix = Object.keys(LEAGUE).find((c) => LEAGUE[c] === league && SEASON[c] === season);
    const own = world.listAnswer ? world.listAnswer(prefix, u) : undefined;
    if (own !== undefined) return Number.isInteger(own.http) ? send(res, own.http, {}) : send(res, 200, own);
    if (!prefix) return send(res, 404, {});
    const rows = world.lists[prefix];
    const at = u.searchParams.get('offset');
    const offset = at === null ? 0 : Number(at);   // no offset is the first page, as at the provider; an offset is one this stand-in handed out in `next`
    const more = offset + world.page < rows.length;
    return send(res, 200, {
      count: world.listCount ? world.listCount(prefix, rows.length) : rows.length, previous: null, results: rows.slice(offset, offset + world.page),
      next: more ? `https://elsewhere.invalid/api/v2/events/?league_id=${league}&season_id=${season}&limit=${u.searchParams.get('limit')}&offset=${offset + world.page}` : null,
    });
  }
  const m = /^\/api\/v2\/events\/(\d+)\/(?:(player-stats|stats|incidents)\/)?$/.exec(req.url);
  const spec = m && world.bsd[m[1]] ? world.bsd[m[1]][m[2] ?? 'event'] : undefined;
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
  const box = () => { const d = mkdtempSync(join(tmpdir(), 'past-fill-out-')); dirs.push(d); return d; };
  const json = (dir, name) => (existsSync(join(dir, `bsd-past-season-backfill-${name}.json`)) ? JSON.parse(readFileSync(join(dir, `bsd-past-season-backfill-${name}.json`), 'utf8')) : null);
  const row = async (title, fn) => {
    try { await fn(); results.push([true, title]); }
    catch (e) { results.push([false, `${title}: ${e.message}`]); }
  };
  const paths = () => world.bsdLog.filter((l) => !l.list).map((l) => l.path);          // the requests about a match
  const listPaths = () => world.bsdLog.filter((l) => l.list).map((l) => l.path);        // the requests for a season list
  const asksOf = (...ids) => ids.flatMap((i) => [`${i}/`, `${i}/player-stats/`, `${i}/stats/`, `${i}/incidents/`]);
  const keysOf = (prefix, ...ids) => ids.flatMap((i) => FOUR.map((w) => `bsd-players/past/${prefix}/${i}/${w}.json`));
  const three = () => [{ id: 1 }, { id: 2 }, { id: 3 }];
  // three to ask, one stored whole, one the provider does not call finished, one the store holds, one folder a dead run left with three files, and two of another competition
  const mixed = () => [...three(), { id: 4, stored: true }, { id: 5, status: 'postponed' }, { id: 6, inStore: true }, { id: 7, stored: ['event', 'player-stats', 'stats'] }, { id: 9, prefix: 'mls' }, { id: 10, prefix: 'mls', status: 'cancelled' }];
  const firstList = (c) => `?league_id=${LEAGUE[c]}&season_id=${SEASON[c]}&limit=100`;

  await row('a plan asks the provider for the eleven season lists and about no match, writes nothing to the bucket, and counts every status by name', async () => {
    newWorld(mixed());
    const out = box();
    const r = await runner(bases, out, { DRY_RUN: 'true', CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });
    const plan = json(out, 'plan');
    expect('exit', r.code, 0);
    expect('asked and written', [paths().length, listPaths().length, world.cfLog.length], [0, 14, 0]);
    expect('plan', [plan.mode, plan.finished, plan.seasons, plan.lists.calls, plan.lists.events, plan.lists.pages.epl, plan.lists.pages.mls, plan.lists.pages.ligue1], ['plan', 'finished', SEASON, 14, 9, 4, 1, 1]);
    expect('counts', plan.counts, { listed: 9, finished: 7, stored: 1, inStore: 1, givenUp: 0, waiting: 0, todo: 5 });
    expect('epl', plan.byCompetition.epl, { listed: 7, byStatus: { finished: 6, postponed: 1 }, finished: 6, stored: 1, inStore: 1, givenUp: 0, waiting: 0, toAsk: 4 });
    expect('mls', plan.byCompetition.mls, { listed: 2, byStatus: { finished: 1, cancelled: 1 }, finished: 1, stored: 0, inStore: 0, givenUp: 0, waiting: 0, toAsk: 1 });
    expect('every competition is there', Object.keys(plan.byCompetition), Object.keys(LEAGUE));
    expect('the store\'s match is named, the folder with three files is counted', [plan.inStore, plan.partialFolders, plan.shadowedFolders], [[{ competition: 'epl', id: '6' }], 1, 0]);
    expect('line', plan.coverageLine, 'PLAN: 9 events in the eleven season lists (14 requests); 7 finished; 1 stored whole, 1 held by the store, 0 given up, 0 waiting; 5 to ask (at most 5 this run, 20 requests); no match was asked about and R2 was not written');
    expect('the statuses are printed', /^STATUSES \{"epl":\{"finished":6,"postponed":1\},"mls":\{"finished":1,"cancelled":1\},"ucl":\{\}/m.test(r.stdout), true);
    expect('no run files', [json(out, 'latest'), json(out, 'ledger')], [null, null]);
    newWorld(mixed());
    const noToken = await runner(bases, box(), { DRY_RUN: 'true', BSD_API_TOKEN: '' });
    expect('a plan without the provider\'s token asks nothing', [noToken.code, world.bsdLog.length, world.relayCalls], [1, 0, 0]);
  });
  await row('DRY_RUN must be said: unset or anything else is an error before a single request', async () => {
    for (const v of [undefined, '', 'yes', 'TRUE']) {
      newWorld(three());
      const r = await runner(bases, box(), { DRY_RUN: v });
      expect(`DRY_RUN=${v}`, [r.code === 0, world.relayCalls, world.bsdLog.length], [false, 0, 0]);
    }
  });
  await row('a base that is not this machine is refused, and so is a cap outside 4 to 20000', async () => {
    newWorld(three());
    const away = await runner(bases, box(), { DRY_RUN: 'true', BSD_BASE: 'https://example.invalid' });
    expect('another host', [away.code === 0, /may only point at/.test(away.stderr), world.relayCalls], [false, true, 0]);
    for (const v of ['3', '20001', '10.5', 'many']) {
      newWorld(three());
      const r = await runner(bases, box(), { MAX_CALLS: v });
      expect(`MAX_CALLS=${v}`, [r.code === 0, world.bsdLog.length], [false, 0]);
    }
  });
  await row('a run reads each season list page by page, asks four things a finished match, the competitions in turn, and stores the bytes the provider sent', async () => {
    const w = newWorld(mixed());
    const out = box();
    const r = await runner(bases, out);
    const latest = json(out, 'latest');
    expect('exit', r.code, 0);
    expect('the lists: each page by the path of the link before it, every competition once', listPaths(), [
      firstList('epl'), `${firstList('epl')}&offset=2`, `${firstList('epl')}&offset=4`, `${firstList('epl')}&offset=6`,
      ...['mls', 'ucl', 'europa', 'conference', 'eflchamp', 'eflcup', 'laliga', 'seriea', 'bundesliga', 'ligue1'].map(firstList),
    ]);
    expect('asked: not the stored one, not the postponed one, not the store\'s; the three-file folder again', paths(), asksOf(1, 9, 2, 3, 7));
    expect('headers', [...new Set(w.bsdLog.map((l) => `${l.auth}|${l.agent}|${l.accept}`))], ['Token bsd-tok|FIELD/1.0|application/json']);
    const files = w.cfLog.slice(0, 20), last = w.cfLog[20];
    expect('written', [files.map((l) => `${l.method} ${l.key}`).sort(), w.cfLog.length], [[...keysOf('epl', 1, 2, 3, 7), ...keysOf('mls', 9)].map((k) => `PUT ${k}`).sort(), 21]);
    expect('bytes', FOUR.map((what) => files.find((l) => l.key === `bsd-players/past/epl/1/${what}.json`).body), FOUR.map((what) => w.bsd[1][what].raw));
    expect('the write is signed and typed', [...new Set(w.cfLog.map((l) => `${l.auth}|${l.type}`))], ['Bearer cf-tok|application/json']);
    const after = { listed: 9, finished: 7, stored: 6, inStore: 1, givenUp: 0, waiting: 0, todo: 0 };
    expect('report', [latest.mode, latest.partial, latest.lists.calls, latest.calls, latest.asked, latest.written, latest.filesWritten, latest.refused, latest.stoppedBecause, latest.capReached, latest.remainingToAsk, latest.verified],
      ['run', false, 14, 20, 5, 5, 20, 0, null, false, 0, { checked: 20, missing: [], sizeDiffers: [], unverified: false }]);
    expect('after', latest.counts.after, after);
    expect('what the stored answers say', latest.facts, { epl: { written: 4, fullTimeMark: 0, scoreRead: 4, goalsUnrecorded: 0 }, mls: { written: 1, fullTimeMark: 0, scoreRead: 1, goalsUnrecorded: 0 } });
    const record = JSON.parse(last.body);
    expect('the fill\'s record is the last write, as the store stands after the run', [last.method, last.key, record.lane, record.finished, record.seasons, record.counts, record.competitions.epl, record.inStore, record.notStored, latest.record],
      ['PUT', RECORD_KEY, 'past-season-fill', 'finished', SEASON, after, { listed: 7, byStatus: { finished: 6, postponed: 1 }, finished: 6, stored: 5, inStore: 1, givenUp: 0, waiting: 0, toAsk: 0 }, [{ competition: 'epl', id: '6' }], [],
        { key: RECORD_KEY, bytes: Buffer.byteLength(last.body), verified: true }]);
    expect('the report and the record carry no player row', /minutes_played|player_id/.test(JSON.stringify(latest) + last.body), false);
    expect('ledger', json(out, 'ledger').tries, {});
    expect('line', /^RUN: 14 requests for the season lists, 20 for 5 of 5 matches to ask \(cap 100\); stored 5 matches \(20 files\); refused 0; no answer 0; verified 20 of 20 written keys; record stored; 0 left to ask$/m.test(r.stdout), true);
  });
  await row('requests are spaced, the season lists and the matches alike', async () => {
    const w = newWorld(three());
    await runner(bases, box(), { SPACING_MS: '60' });
    const gaps = w.bsdLog.slice(1).map((l, i) => l.at - w.bsdLog[i].at);
    expect('24 requests, every gap 50 ms or more', [w.bsdLog.length, gaps.filter((g) => g < 50).length], [24, 0]);
  });
  await row('a 401, 402, 403 or 429 ends the run: exit 1, nothing more is asked, what was stored before it is verified and the record is written', async () => {
    for (const code of [429, 401, 402, 403]) {
      const w = newWorld(three());
      w.bsd[2].stats = { http: code };
      const out = box();
      const r = await runner(bases, out);
      const latest = json(out, 'latest');
      expect(`${code}`, [r.code, paths(), latest.written, latest.ended, latest.stoppedBecause, latest.verified.checked, json(out, 'ledger').tries, latest.record.verified, latest.remainingToAsk],
        [1, [...asksOf(1), '2/', '2/player-stats/', '2/stats/'], 1, 'provider-stop', `BSD answered ${code}: the run ended there and asked nothing more`, 4, {}, true, 2]);
    }
  });
  await row('a season list that is refused, or silent three times in a row, ends the run before a match is asked; one silence is asked again', async () => {
    newWorld(three(), { listAnswer: (prefix) => (prefix === 'mls' ? { http: 429 } : undefined) });
    let out = box();
    let r = await runner(bases, out);
    let latest = json(out, 'latest');
    expect('429 on a list', [r.code, paths().length, world.cfLog.length, latest.ended, latest.stoppedBecause, latest.counts, latest.coverageLine.startsWith('NO PLAN: ')],
      [1, 0, 0, 'provider-stop', 'BSD answered 429 to the season list of mls: the run ended there and asked nothing more', null, true]);
    let n = 0;
    newWorld(three(), { listAnswer: (prefix) => (prefix === 'epl' && ++n <= 3 ? { http: 503 } : undefined) });
    out = box();
    r = await runner(bases, out);
    latest = json(out, 'latest');
    expect('three silences', [r.code, paths().length, world.cfLog.length, latest.ended, /^the season list of epl got no answer 3 times in a row/.test(latest.stoppedBecause), listPaths().length], [1, 0, 0, 'transient-streak', true, 3]);
    n = 0;
    newWorld(three(), { listAnswer: (prefix) => (prefix === 'epl' && ++n <= 1 ? { http: 503 } : undefined) });
    out = box();
    r = await runner(bases, out);
    latest = json(out, 'latest');
    expect('one silence', [r.code, latest.lists.calls, latest.written, latest.stoppedBecause], [0, 13, 3, null]);
  });
  await row('a season list must be whole and of the season asked: a short list, a row of another season, a link elsewhere or another shape ends the run', async () => {
    const refused = async (name, world0, why) => {
      const out = box();
      const r = await runner(bases, out);
      expect(name, [r.code, paths().length, world0.cfLog.length, why.test(r.stderr), json(out, 'latest').counts], [1, 0, 0, true, null]);
    };
    await refused('a short list', newWorld(three(), { listCount: (prefix, n) => (prefix === 'epl' ? n + 1 : n) }), /season list epl: 3 events gathered, the provider counts 4/);
    await refused('a row of this season', newWorld([{ id: 1 }, { id: 2, listSeason: 1058 }, { id: 3 }]), /season list epl: a row is not an event of league 1, season 337 \(id 2, league 1, season 1058\)/);
    const w = newWorld(three());
    w.listAnswer = (prefix) => (prefix === 'epl' ? { count: 3, previous: null, results: [w.lists.epl[0]], next: 'https://elsewhere.invalid/api/v2/leagues/?limit=100' } : undefined);
    await refused('a link that is not an events list', w, /season list epl: the next link is not an events list/);
    expect('and it was not followed', world.bsdLog.some((l) => /leagues/.test(l.path)), false);
    await refused('no count', newWorld(three(), { listAnswer: (prefix) => (prefix === 'epl' ? { results: [] } : undefined) }), /season list epl: the answer is not \{count, results\}/);
    await refused('a list with no such season', newWorld(three(), { listAnswer: (prefix) => (prefix === 'ucl' ? { http: 404 } : undefined) }), /season list ucl: HTTP 404/);
  });
  await row('a refusal is one try in the ledger and not a stop; the next run waits six hours for it, and three tries leave it alone', async () => {
    const w = newWorld([{ id: 1 }, { id: 2, eventStatus: 'postponed' }, { id: 3 }]);
    w.bsd[3]['player-stats'] = { raw: JSON.stringify({ event_id: 3, player_stats: [] }) };
    const out = box();
    const r = await runner(bases, out);
    const latest = json(out, 'latest'), ledger = json(out, 'ledger');
    expect('first run', [r.code, paths(), latest.written, latest.refused, latest.refusedByReason, latest.refusals, latest.remainingToAsk, latest.counts.after.waiting],
      [0, [...asksOf(1), '2/', '3/', '3/player-stats/'], 1, 2, { 'not_finished:postponed': 1, rows_empty: 1 }, [{ match: 'epl/2', reason: 'not_finished:postponed' }, { match: 'epl/3', reason: 'rows_empty' }], 0, 2]);
    expect('ledger', [ledger.maxTries, Object.fromEntries(Object.entries(ledger.tries).map(([k, e]) => [k, [e.reason, e.tries]]))], [3, { 'epl/2': ['not_finished:postponed', 1], 'epl/3': ['rows_empty', 1] }]);
    expect('the record names them', JSON.parse(w.cfLog[w.cfLog.length - 1].body).notStored.map((x) => [x.competition, x.id, x.state, x.reason, x.tries]), [['epl', '2', 'waiting', 'not_finished:postponed', 1], ['epl', '3', 'waiting', 'rows_empty', 1]]);
    w.bsdLog.length = 0;
    const again = await runner(bases, out);
    expect('second run, minutes later', [again.code, paths(), json(out, 'latest').counts.waiting, Object.values(json(out, 'ledger').tries).map((e) => e.tries)], [0, [], 2, [1, 1]]);
    const old = new Date(Date.now() - 7 * HOUR).toISOString();
    writeFileSync(join(out, 'bsd-past-season-backfill-ledger.json'), JSON.stringify({ tries: { 'epl/2': { reason: 'not_finished:postponed', tries: 3, first: old, last: old }, 'epl/3': { reason: 'rows_empty', tries: 2, first: old, last: old } } }));
    w.bsdLog.length = 0;
    const third = await runner(bases, out);
    expect('seven hours on', [third.code, paths(), json(out, 'latest').counts.givenUp, json(out, 'latest').givenUp, Object.values(json(out, 'ledger').tries).map((e) => e.tries)], [0, ['3/', '3/player-stats/'], 1, { 'not_finished:postponed': 1, rows_empty: 1 }, [3, 3]]);
  });
  await row('a ledger that does not read is an error before a single request, and the file is left as it was', async () => {
    for (const bad of ['{ cut', '{"tries":[]}', '{"tries":{"epl/1":{"reason":"x"}}}']) {
      newWorld(three());
      const out = box();
      writeFileSync(join(out, 'bsd-past-season-backfill-ledger.json'), bad);
      const r = await runner(bases, out);
      expect(`ledger ${bad}`, [r.code === 0, world.bsdLog.length, world.relayCalls, readFileSync(join(out, 'bsd-past-season-backfill-ledger.json'), 'utf8')], [false, 0, 0, bad]);
    }
  });
  await row('a write that fails ends the run with exit 1, and the match it left with three files is still to ask', async () => {
    const w = newWorld(three(), { cfFail: (k) => k === 'bsd-players/past/epl/2/stats.json' });
    const out = box();
    const r = await runner(bases, out);
    const latest = json(out, 'latest');
    expect('answer', [r.code, paths(), latest.written, /^error: R2 PUT bsd-players\/past\/epl\/2\/stats\.json: HTTP 500/.test(latest.stoppedBecause), latest.verified.checked, latest.verified.missing], [1, asksOf(1, 2), 1, true, 7, []]);
    expect('the half-written match is still to ask', [latest.remainingToAsk, latest.counts.after.stored], [2, 1]);
    expect('and no token is in the report or the output', /cf-tok|bsd-tok/.test(JSON.stringify(latest) + r.stdout + r.stderr), false);
    expect('writes tried: eight files and the record', w.cfLog.length, 9);
  });
  await row('every key written is looked for afterwards, and so is the record: a missing one or another size is exit 1', async () => {
    newWorld(three(), { cfLose: (k) => k === 'bsd-players/past/epl/3/event.json' });
    let out = box();
    let r = await runner(bases, out);
    expect('missing', [r.code, json(out, 'latest').verified, /VERIFY FAILED/.test(r.stderr), json(out, 'latest').remainingToAsk], [1, { checked: 12, missing: ['bsd-players/past/epl/3/event.json'], sizeDiffers: [], unverified: false }, true, 1]);
    newWorld(three(), { cfResize: (k) => k === 'bsd-players/past/epl/1/player-stats.json' });
    out = box();
    r = await runner(bases, out);
    expect('size', [r.code, json(out, 'latest').verified.sizeDiffers], [1, ['bsd-players/past/epl/1/player-stats.json']]);
    newWorld(three(), { relayFailFrom: 3 });                      // the two listings before the run are one page each; the listing after the run starts at the third call
    out = box();
    r = await runner(bases, out);
    expect('no second listing, so no record', [r.code, json(out, 'latest').verified.unverified, /verification listing failed/.test(json(out, 'latest').stoppedBecause), json(out, 'latest').record, world.cfLog.some((l) => l.key === RECORD_KEY)], [1, true, true, null, false]);
    newWorld(three(), { cfLose: (k) => k === RECORD_KEY });
    out = box();
    r = await runner(bases, out);
    expect('the record is not there', [r.code, json(out, 'latest').record.verified, /the fill's record was sent and is not in the listing/.test(json(out, 'latest').stoppedBecause), json(out, 'latest').verified.checked], [1, false, true, 12]);
    newWorld(three(), { cfResize: (k) => k === RECORD_KEY });
    out = box();
    r = await runner(bases, out);
    expect('the record is another size', [r.code, json(out, 'latest').record.verified], [1, false]);
  });
  await row('the cap on requests about matches holds, and a match is never started with fewer than four left', async () => {
    newWorld(three());
    let out = box();
    let r = await runner(bases, out, { MAX_CALLS: '7' });
    let latest = json(out, 'latest');
    expect('seven', [r.code, paths().length, latest.written, latest.capReached, latest.stoppedBecause, latest.remainingToAsk, latest.lists.calls], [0, 4, 1, true, null, 2, 12]);
    newWorld(three());
    out = box();
    r = await runner(bases, out, { MAX_CALLS: '8' });
    latest = json(out, 'latest');
    expect('eight', [r.code, paths().length, latest.written, latest.capReached, latest.remainingToAsk], [0, 8, 2, true, 1]);
  });
  await row('a run without its three secrets asks nothing', async () => {
    for (const k of ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
      newWorld(three());
      const r = await runner(bases, box(), { [k]: '' });
      expect(k, [r.code, world.bsdLog.length, world.cfLog.length], [1, 0, 0]);
    }
  });
  await row('fifty refused matches in a row end the run, and none of them is counted as a try', async () => {
    const many = Array.from({ length: 53 }, (_, i) => ({ id: i + 1, eventStatus: 'cancelled' }));
    delete many[0].eventStatus;
    newWorld(many, { page: 100 });
    const out = box();
    const r = await runner(bases, out, { MAX_CALLS: '2000' });
    const latest = json(out, 'latest');
    expect('answer', [r.code, paths().length, latest.written, latest.refused, latest.uncounted, latest.ended, /^50 matches in a row were refused/.test(latest.stoppedBecause), json(out, 'ledger').tries],
      [1, 54, 1, 50, 50, 'refused-streak', true, {}]);
  });
  await row('three requests about matches in a row with no answer end the run', async () => {
    const w = newWorld([...three(), { id: 4 }]);
    for (const i of [2, 3, 4]) w.bsd[i].event = { http: 503 };
    const out = box();
    const r = await runner(bases, out);
    const latest = json(out, 'latest');
    expect('answer', [r.code, paths(), latest.transient, latest.transientReasons, latest.ended, /^3 requests in a row got no answer/.test(latest.stoppedBecause), json(out, 'ledger').tries],
      [1, [...asksOf(1), '2/', '3/', '4/'], 3, { http_503: 3 }, 'transient-streak', true, {}]);
  });
  await row('a listing that answers for another prefix is an error, not an empty folder', async () => {
    newWorld(three(), { relayOtherPrefix: true });
    const r = await runner(bases, box());
    expect('answer', [r.code === 0, world.bsdLog.length, /relay list bsd-players\/past\//.test(r.stderr)], [false, 0, true]);
  });
  await row('every 25th request about a match writes the numbers so far, and a run that is ended says so', async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ id: i + 1 }));
    let out = box(), child = null;
    newWorld(many, { page: 100, onBsd: (n, url) => { if (!isList(url) && n === 26) { child.kill('SIGKILL'); return 'hang'; } return null; } });
    let r = await runner(bases, out, {}, (c) => { child = c; });
    let latest = json(out, 'latest');
    expect('killed outright after 25', [r.code, latest && [latest.partial, latest.calls, latest.filesWritten]], ['signal:SIGKILL', [true, 25, 24]]);
    out = box();
    newWorld(many, { page: 100, onBsd: (n, url) => { if (!isList(url) && n === 26) { child.kill('SIGTERM'); return 'hang'; } return null; } });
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
  ['a plan asks about matches and writes', 'if (dryRun) return;', ''],
  ['a plan needs the bucket\'s token', "for (const k of dryRun ? ['BSD_API_TOKEN'] : ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'])", "for (const k of ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'])"],
  ['a base may be any host', "if (!/^http:\\/\\/127\\.0\\.0\\.1:[0-9]+$/.test(v)) throw new Error(", 'if (false) throw new Error('],
  ['the cap may be anything', 'if (!Number.isInteger(v) || v < 4 || v > 20000) throw new Error(', 'if (!Number.isInteger(v) || v < 1 || v > 2000000) throw new Error('],
  ['the cap is not handed on', 'io, now, maxCalls, refusedStreak: REFUSED_STREAK });', 'io, now, refusedStreak: REFUSED_STREAK });'],
  ['a run of refusals never ends the run', 'maxCalls, refusedStreak: REFUSED_STREAK });', 'maxCalls, refusedStreak: Infinity });'],
  ['requests are not spaced', 'if (requests++ > 0) await sleep(SPACING_MS);', 'requests++;'],
  ['the numbers are not written every 25th request', 'if (report.calls % FLUSH_EVERY === 0) writeFiles(true);', ''],
  ['a run that is ended writes nothing', 'try { writeFiles(true); } catch { /* the exit code says it */ }', ''],
  ['the provider is asked with another scheme', 'headers: { Authorization: `Token ${process.env.BSD_API_TOKEN}`,', 'headers: { Authorization: `Bearer ${process.env.BSD_API_TOKEN}`,'],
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
  ['the report lists no refusal', 'refusals: done.refusals, facts: done.facts });', 'refusals: [], facts: done.facts });'],
  ['the report forgets what the stored answers say', 'refusals: done.refusals, facts: done.facts });', 'refusals: done.refusals, facts: {} });'],
  // the season lists
  ['the season list asks for every season', 'let next = `/api/v2/events/?league_id=${league}&season_id=${season}&limit=${LIST_LIMIT}`;', 'let next = `/api/v2/events/?league_id=${league}&limit=${LIST_LIMIT}`;'],
  ['the season list stops at its first page, and is taken as whole', 'if (rows.size !== count) throw new Error(`season list ${prefix}: ${rows.size} events gathered, the provider counts ${count}`);', 'next = null;'],
  ['a short season list is taken as whole', 'if (rows.size !== count) throw new Error(', 'if (false) throw new Error('],
  ['a row of another season is taken', 'if (!Number.isInteger(e?.id) || Number(e.league_id) !== league || Number(e.season_id) !== season) {', 'if (false) {'],
  ['the next link may lead anywhere', "if (link !== null && !link.startsWith('/api/v2/events/?')) throw new Error(", 'if (false) throw new Error('],
  ['a refused season list is an error, not the provider\'s stop', "if (kind === 'stop') throw stop(", 'if (false) throw stop('],
  ['a season list that does not answer is asked for ever', 'if (++silent >= TRANSIENT_STREAK) throw stop(', 'if (false) throw stop('],
  ['one silence on a season list ends the run', 'if (++silent >= TRANSIENT_STREAK) throw stop(', 'if (++silent >= 1) throw stop('],
  ['a season list in another shape is an empty season', "if (!d || !Array.isArray(d.results) || !Number.isInteger(d.count)) throw new Error(", "if (!d || !Array.isArray(d.results)) throw new Error("],
  ['a season list that answers 404 is an empty season', 'if (kind !== \'ok\') throw new Error(`season list ${prefix}: HTTP ${r.status}`);', "if (kind !== 'ok') { report.lists.pages[prefix] = 0; return []; }"],
  ['the list requests are not counted', 'report.lists.calls++;', ''],
  // the plan and the record
  ['a match the store holds is asked for', 'plan = pastTodo(events, before.matches, { now, ledger, inStore });', 'plan = pastTodo(events, before.matches, { now, ledger });'],
  ['a stored match is asked for again', 'plan = pastTodo(events, before.matches, { now, ledger, inStore });', 'plan = pastTodo(events, new Map(), { now, ledger, inStore });'],
  ['the tries of earlier runs are forgotten', 'plan = pastTodo(events, before.matches, { now, ledger, inStore });', 'plan = pastTodo(events, before.matches, { now, inStore });'],
  ['the plan file does not carry the statuses', 'byCompetition: plan.byCompetition, inStore: plan.inStore,', 'byCompetition: {}, inStore: plan.inStore,'],
  ['the statuses are not printed', "console.log(`STATUSES ${JSON.stringify(", "if (false) console.log(`STATUSES ${JSON.stringify("],
  ['the fill\'s record is not written', 'await putObject(PAST_FILL_KEY, record);', ''],
  ['the fill\'s record is not looked for', 'report.record.verified = seen.keys.some((k) => k.key === PAST_FILL_KEY && k.size === record.length);', 'report.record.verified = true;'],
  ['the record\'s size is not compared', 'k.key === PAST_FILL_KEY && k.size === record.length);', 'k.key === PAST_FILL_KEY);'],
  ['a record that did not verify is not a stop', "if (!report.record.verified) report.stoppedBecause = report.stoppedBecause || `the fill's record was sent and is not in the listing at the size sent (${PAST_FILL_KEY})`;", ''],
  ['the record is the plan before the run', 'const record = Buffer.from(JSON.stringify(fillRecord(left, new Date().toISOString())));', 'const record = Buffer.from(JSON.stringify(fillRecord(plan, new Date().toISOString())));'],
  ['the count after the run forgets this run\'s tries', 'const left = pastTodo(events, pastMatchesFrom(after.keys, storeMatches).matches, { now: Date.now(), ledger: ledgerOut, inStore });', 'const left = pastTodo(events, pastMatchesFrom(after.keys, storeMatches).matches, { now: Date.now(), ledger, inStore });'],
];

async function mutate() {
  // the runner, the one script it imports and all of src/: the control below fails if that is not everything it needs
  const NEEDS = ['scripts/backfill-bsd-past-season.mjs', 'scripts/bsd-lineups-backfill-lib.mjs'];
  const copy = () => {
    const dir = mkdtempSync(join(tmpdir(), 'past-fill-'));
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
  console.log(`check-backfill-bsd-past-season --mutate: ${caught} of ${BREAKS.length} breaks caught (${applied} applied; control: the unmodified copy passes)`);
  return caught === BREAKS.length ? 0 : 1;
}

if (process.argv.includes('--mutate')) process.exit(await mutate());

const results = await cases();
for (const [ok, text] of results) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${text}`);
const passed = results.filter((r) => r[0]).length;
console.log(`check-backfill-bsd-past-season ${passed === results.length ? 'PASS' : 'FAIL'}: ${passed} of ${results.length} cases (the runner as a child process against three stand-in servers on 127.0.0.1; no real host)`);
process.exit(passed === results.length ? 0 : 1);
