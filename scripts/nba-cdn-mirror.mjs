#!/usr/bin/env node
// scripts/nba-cdn-mirror.mjs -- the runner mirror of cdn.nba.com's play-by-play for NBA games in play
// (outbox/ADR-007-cdn-nba-com-play-by-play-mirror-2027-01-01.md; workflow nba-cdn-mirror.yml).
//
// Why a runner: cdn.nba.com answers a GitHub runner that sends nba.com's Referer and Origin, and refuses the relay Worker for long
// stretches (docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, addendum of 2027-01-01). The relay serves what this writes
// (GET /nba/cdn/shots, src/index.js).
//
// What it stores, and the limit on it (ADR-007's scope): ONE R2 object per game IN PLAY, nba/live/shots/<gameId>.json in the bucket
// field-relay-data, overwritten in place. Every other key under that prefix is removed on every pass: a game that has ended, a game
// from an earlier day, anything else. Nothing is kept as an archive, and no other CDN file is read. The CDN's payload is never
// stored: the object is the compact shots shape (src/nba-cdn-shots.js).
//
// No fallback: a CDN read that is not 200 writes nothing over the object, which then shows its age in `mirroredAt`. The run ends as
// FAILED when the scoreboard, or every play-by-play, goes unread on REFUSALS_STOP passes in a row, when the scoreboard was never read,
// on any R2 answer that is not a success, and on a read-back that differs (another run's object for the same game is tried again, up to six writes).
//
// Cloudflare's REST API allows 1,200 requests per five minutes for the whole account, and a 429 blocks every call for five minutes,
// deploys included (developers.cloudflare.com/r2/platform/limits, read 2027-01-01). That allowance is shared with every other job on
// the same token. What keeps this run inside it, none of which depends on what Cloudflare reports:
//   - the pace: a pass makes one R2 request per game in play, and a pass is never shorter than one second per game mirrored, so a run
//     writes at most about 300 objects per five minutes (a quarter of the allowance) however many games are in play. Up to ten games
//     a pass is PASS_S (10 s); twelve games make it 12 s;
//   - R2_BUDGET, a count of this run's own requests, which the pace cannot reach in one run;
//   - a 429 ends the run at once.
// The run also reads the `Ratelimit` header Cloudflare puts on each answer (`"default";r=<remaining>;t=<seconds to the reset>`,
// developers.cloudflare.com/fundamentals/api/reference/limits) and makes no R2 request until the reset when it says fewer than
// R2_LEAVE are left. WHAT THAT COUNT COVERS IS NOT KNOWN: on 2027-01-02 (run 53224308444) it was on 165 of 165 answers and never below
// 1,194, over fifteen minutes in which this run made 165 requests and another job (scripts/backfill-bsd-past-season.mjs) was writing
// objects through the same token. So it did not fall by one per request over five minutes, and this check is not what protects the
// allowance. The summary prints the header's own text so the next reader can see what it says.
// The first write of each key is read back; the later ones are checked by their answer only.
//
// Env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, PASS_S (default 10), DURATION_S (default 905), DRY_RUN=1 (read and list, write nothing).
// Exit: 0 the run did what its summary says; 1 anything else, with the reason.
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { cdnShotsFrom, cdnShotsKey, cdnPassPlan, cdnKeepWatching, CDN_SHOTS_PREFIX } from '../src/nba-cdn-shots.js';

const NBA_H = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', Referer: 'https://www.nba.com/', Origin: 'https://www.nba.com' };
const CDN = 'https://cdn.nba.com/static/json/liveData';
const BUCKET = 'field-relay-data';
const REFUSALS_STOP = 6;
const R2_BUDGET = 1000; // this run's own requests (about 15 minutes): the pace below tops out near 925 (900 writes, a read-back per game, two lists)
const GAME_S = 1;       // a pass lasts at least this many seconds per game mirrored: at most one R2 write a second, 300 per five minutes
const READBACK_TRIES = 6; // a key whose read-back holds another run's object this many writes in a row fails the run: an overlap lasts seconds
const R2_LEAVE = 300;   // when Cloudflare says fewer than this many requests are left in its window, this run makes none until the reset
// The smallest `r` among the limits a Ratelimit header lists, with its `t`; null when the header is absent or unreadable.
export function ratelimitLeft(header) {
  let best = null;
  for (const m of String(header ?? '').matchAll(/;\s*r=(\d+)\s*;\s*t=(\d+)/g)) { const r = Number(m[1]), t = Number(m[2]); if (best === null || r < best.r) best = { r, t }; }
  return best;
}

const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
const tally = (o, k) => { o[k] = (o[k] || 0) + 1; };

// The whole run, with the outside world passed in, so scripts/check-nba-cdn-mirror.mjs can drive it against a made-up CDN and a made-up R2.
export async function runMirror({ fetch, sleep, now, env, log }) {
  const PASS_S = Number(env.PASS_S || 10), DURATION_S = Number(env.DURATION_S || 905), DRY = env.DRY_RUN === '1';
  const objectsUrl = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${BUCKET}/objects`;
  const auth = () => ({ Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` });
  let r2Requests = 0, holdUntil = 0;
  const quota = { seen: 0, lowest: null, lowestT: null, holds: 0, passesHeld: 0, lastText: null, policyText: null };
  async function r2(url, init = {}) {
    if (++r2Requests > R2_BUDGET) throw new Error(`R2 request budget of ${R2_BUDGET} for one run is spent`);
    const res = await fetch(url, { ...init, headers: { ...auth(), ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) });
    if (res.status === 429) throw new Error('Cloudflare answered 429: the account is over its API rate limit, so the run stops here');
    const left = ratelimitLeft(res.headers.get('Ratelimit'));
    if (left) {
      quota.seen++;
      if (quota.lowest === null || left.r < quota.lowest) { quota.lowest = left.r; quota.lowestT = left.t; }
      quota.lastText = res.headers.get('Ratelimit'); quota.policyText = res.headers.get('Ratelimit-Policy');
      if (left.r < R2_LEAVE && now() + left.t * 1000 > holdUntil) { holdUntil = now() + left.t * 1000; quota.holds++; log(`Cloudflare says ${left.r} requests are left for ${left.t} s: no R2 request until then`); }
    }
    return res;
  }
  async function listKeys() {
    const res = await r2(`${objectsUrl}?prefix=${encodeURIComponent(CDN_SHOTS_PREFIX)}&per_page=1000`);
    const text = await res.text();
    let j; try { j = JSON.parse(text); } catch { throw new Error(`R2 list: HTTP ${res.status}, not JSON (${text.length} bytes)`); }
    if (!res.ok || j.success !== true || !Array.isArray(j.result) || j.result.some(o => typeof o?.key !== 'string'))
      throw new Error(`R2 list: HTTP ${res.status}, success ${j.success}, top-level keys [${Object.keys(j)}], result ${Array.isArray(j.result) ? `array of ${j.result.length}, first entry keys [${Object.keys(j.result[0] || {})}]` : typeof j.result}`);
    if (j.result_info?.is_truncated) throw new Error(`R2 list: more than one page under ${CDN_SHOTS_PREFIX}, which this mirror never writes`);
    return j.result.map(o => o.key);
  }
  async function cdn(path) {
    const t = now();
    try {
      const res = await fetch(`${CDN}/${path}`, { headers: NBA_H, signal: AbortSignal.timeout(8000) });
      const text = await res.text();
      let json = null; if (res.status === 200) { try { json = JSON.parse(text); } catch { /* counted as unreadable below */ } }
      return { status: res.status, json, ms: now() - t };
    } catch (e) { return { status: `threw ${e.name}`, json: null, ms: now() - t }; }
  }

  if (!DRY) for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) if (!env[k]) throw new Error(`${k} is not set`);
  if (!(PASS_S >= 5 && PASS_S <= 60) || !(DURATION_S >= 10 && DURATION_S <= 930)) throw new Error(`PASS_S ${PASS_S} must be 5 to 60 and DURATION_S ${DURATION_S} 10 to 930`);
  const start = now(), end = start + DURATION_S * 1000;
  log(`=== NBA CDN mirror (${new Date(start).toISOString()}) pass=${PASS_S}s duration=${DURATION_S}s${DRY ? ' DRY RUN: nothing is written or removed' : ''} ===`);
  const canList = !!(env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID);
  const present = new Set(canList ? await listKeys() : []);
  log(canList ? `under ${CDN_SHOTS_PREFIX} at the start: ${present.size} object(s)` : 'no Cloudflare credentials: the prefix was not listed');

  const board = {}, pbp = {}, unreadable = { scoreboard: 0, playByPlay: 0 }, verified = new Set(), readbackTries = new Map();
  let passes = 0, writes = 0, removes = 0, boardMissesInARow = 0, playMissesInARow = 0, boardsRead = 0, passesWithGames = 0, lastShots = {}, stopped = 'the duration ended', longestPassMs = 0, otherWriter = 0, alreadyGone = 0;
  for (;;) {
    const passStart = now();
    let mirroredThisPass = 0;
    passes++;
    const sb = await cdn('scoreboard/todaysScoreboard_00.json');
    tally(board, sb.status);
    const games = sb.json?.scoreboard?.games;
    if (!Array.isArray(games)) {
      if (sb.status === 200) unreadable.scoreboard++;
      if (++boardMissesInARow >= REFUSALS_STOP) throw new Error(`the CDN scoreboard could not be read on ${boardMissesInARow} passes in a row (last answer: ${sb.status})`);
    } else {
      boardMissesInARow = 0; boardsRead++;
      const plan = cdnPassPlan(games, [...present]);
      if (plan.mirror.length) passesWithGames++;
      // Holding back: nothing is read from the CDN for a game and nothing is written or removed this pass. The scoreboard was still read.
      const held = !DRY && now() < holdUntil;
      if (held) quota.passesHeld++;
      const mirror = held ? [] : plan.mirror, remove = held ? [] : plan.remove;
      mirroredThisPass = mirror.length;
      let missedThisPass = 0;
      const reads = await Promise.all(mirror.map(g => cdn(`playbyplay/playbyplay_${g.gameId}.json`)));
      for (let i = 0; i < mirror.length; i++) {
        const g = mirror[i], r = reads[i], key = cdnShotsKey(g.gameId);
        tally(pbp, r.status);
        if (r.status !== 200) missedThisPass++;
        const obj = r.status === 200 ? cdnShotsFrom(r.json, g, now()) : null;
        if (!obj) { if (r.status === 200) unreadable.playByPlay++; continue; }
        lastShots[g.gameId] = `${g.awayTeam?.teamTricode}@${g.homeTeam?.teamTricode} ${obj.shots.length}`;
        if (DRY) continue;
        const body = JSON.stringify(obj);
        const put = await r2(`${objectsUrl}/${key}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
        const putText = await put.text();
        let ok = false; try { ok = put.ok && JSON.parse(putText).success === true; } catch { /* ok stays false */ }
        if (!ok) throw new Error(`R2 PUT ${key}: HTTP ${put.status}: ${putText.slice(0, 300)}`);
        writes++; present.add(key);
        if (!verified.has(key)) {
          const back = await r2(`${objectsUrl}/${key}`);
          const backText = await back.text();
          if (back.status === 200 && sha(backText) === sha(body)) verified.add(key);
          else {
            // Two runs overlap for some seconds at each tick (the workflow's header says why), and the other run writes the same key. A
            // read-back that holds ANOTHER run's object for this game is that, not a bad write: run 53232908669 failed here at 02:00:35 on
            // 2027-01-02 while run 53231368814 was making its last pass. It is told apart by what it is: this route's object, for this
            // game, with a different `mirroredAt`. The key then stays unverified and the next write of it is read back instead. Anything
            // else is a bad write, and so is a key that never reads back equal in READBACK_TRIES writes.
            let other = null; try { other = JSON.parse(backText); } catch { /* other stays null: not an object of this mirror */ }
            const anotherRuns = back.status === 200 && other !== null && typeof other === 'object' && other.source === obj.source && other.game === obj.game && typeof other.mirroredAt === 'string' && other.mirroredAt !== obj.mirroredAt;
            const tries = (readbackTries.get(key) || 0) + 1;
            readbackTries.set(key, tries);
            if (!anotherRuns || tries >= READBACK_TRIES) throw new Error(`R2 read-back ${key}: HTTP ${back.status}, sha256 ${sha(backText)} (wrote ${sha(body)})${anotherRuns ? `; it held another run's object on each of ${tries} read-backs` : ''}`);
            otherWriter++;
          }
        }
      }
      playMissesInARow = mirror.length && missedThisPass === mirror.length ? playMissesInARow + 1 : 0;
      if (playMissesInARow >= REFUSALS_STOP) throw new Error(`no play-by-play read answered 200 on ${playMissesInARow} passes in a row (by status so far: ${JSON.stringify(pbp)})`);
      for (const key of remove) {
        if (DRY) { log(`DRY RUN: would remove ${key}`); present.delete(key); continue; }
        const del = await r2(`${objectsUrl}/${key}`, { method: 'DELETE' });
        const delText = await del.text();
        // A 404 means the object is not there, which is the state wanted: the overlapping run removed it first. What Cloudflare answers
        // to a DELETE of a missing object had not been observed when this was written, so a success is handled the same way.
        if (del.status === 404) { alreadyGone++; present.delete(key); log(`${key} was already gone (its game is not in play)`); continue; }
        if (!del.ok) throw new Error(`R2 DELETE ${key}: HTTP ${del.status}: ${delText.slice(0, 300)}`);
        removes++; present.delete(key);
        log(`removed ${key} (its game is not in play)`);
      }
      if (!cdnKeepWatching(games, end)) { stopped = 'no game is in play and none is due before the run would end'; break; }
    }
    const passMs = Math.max(PASS_S, mirroredThisPass * GAME_S) * 1000;
    if (passMs > longestPassMs) longestPassMs = passMs;
    const wait = passMs - (now() - passStart);
    if (now() + Math.max(wait, 0) >= end) break;
    if (wait > 0) await sleep(wait);
  }

  const left = canList && !DRY ? await listKeys() : null;
  log(`stopped because ${stopped}; ${passes} passes over ${Math.round((now() - start) / 1000)} s, ${passesWithGames} with a game in play; longest pass ${longestPassMs / 1000} s (${PASS_S} s, or ${GAME_S} s per game mirrored when that is longer)`);
  log(`CDN scoreboard reads by status: ${JSON.stringify(board)}; 200 but unreadable: ${unreadable.scoreboard}`);
  log(`CDN play-by-play reads by status: ${JSON.stringify(pbp)}; 200 but unreadable: ${unreadable.playByPlay}`);
  log(`R2: ${writes} writes, ${verified.size} read back and equal (one read-back per key; the other ${writes - verified.size} writes were checked by their answer only); ${otherWriter} read-back(s) held another run's object for the same game and were tried again; ${removes} removed, ${alreadyGone} already gone; ${r2Requests} requests of a budget of ${R2_BUDGET}`);
  log(`Cloudflare's Ratelimit header: read on ${quota.seen} of ${r2Requests} answers; lowest remaining ${quota.lowest === null ? 'not seen' : `${quota.lowest} (with ${quota.lowestT} s to its reset)`}; the last header said ${quota.lastText === null ? 'nothing' : JSON.stringify(quota.lastText.slice(0, 120))}, its policy header ${quota.policyText === null ? 'nothing' : JSON.stringify(quota.policyText.slice(0, 120))}; held back ${quota.holds} time(s), ${quota.passesHeld} pass(es) without an R2 request (the line is ${R2_LEAVE})`);
  log(`field goal attempts at the last read, per game: ${JSON.stringify(Object.values(lastShots))}`);
  if (left) log(`under ${CDN_SHOTS_PREFIX} at the end: ${left.length} object(s) ${JSON.stringify(left.map(k => k.slice(CDN_SHOTS_PREFIX.length)))}`);
  if (!boardsRead) throw new Error(`the CDN scoreboard was not read once in ${passes} passes, so this run mirrored nothing and removed nothing`);
  if (unreadable.scoreboard || unreadable.playByPlay) throw new Error('a CDN file answered 200 and could not be read as the shape this mirror expects');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href)
  runMirror({ fetch: globalThis.fetch, sleep: ms => new Promise(r => setTimeout(r, ms)), now: () => Date.now(), env: process.env, log: m => console.log(m) })
    .catch(e => { console.log(`FAILED: ${e.message}`); process.exit(1); });
