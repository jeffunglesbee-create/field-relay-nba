#!/usr/bin/env node
/**
 * v2-gio-nhl-live-verify.mjs — does the DEPLOYED relay build a useful GIO for an NHL game that has no ESPN event id?
 * docs/CC-CMD-2026-12-14-v2-gio-route.md §9 (Phase 2 of the source-resilience handoff, Rule 89: the artifact for "live-verified").
 *
 * What it reads, and how much (Rule 91: the coverage is printed beside the verdict, not left to the reader to infer):
 *   - GET /v2/games?sport=nhl&date=D for up to three FUTURE dates (today+2, +3, +4, stopping at the first with games) and for TODAY (ET).
 *     At most 4 slate reads.
 *   - GET /v2/gio?sport=nhl&date=D&event=<slate id> for the games it picks: on the future date the first game, then the next (at most 3)
 *     until one comes back with NO ESPN twin; on today's date the first game. At most 4 GIO reads.
 *   A game on a future date has no archive row, so the identity lookup answers `none` and the relay never asks ESPN's summary for it.
 *   That is ESPN being absent for the reason it is absent in production: there is no ESPN id. It is not a simulated outage, and the
 *   artifact does not call it one. The read of today's game is recorded beside it, whatever its identity outcome is.
 *
 * Every URL is built from a constant and from dates this script computes from the clock. Nothing a dispatcher can type reaches the relay.
 *
 *   node scripts/v2-gio-nhl-live-verify.mjs              read the deployed relay, write outbox/v2-gio-nhl-live-verify-latest.json,
 *                                                        exit 0 only if every check holds
 *   node scripts/v2-gio-nhl-live-verify.mjs --self-test  run the same checks against a local server that plays the relay, each check
 *                                                        having a wrong answer that only it catches
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
export const GROUPS = ['identity', 'venue', 'broadcast', 'linescores', 'leaders', 'market', 'injuries', 'series', 'brief'];
export const STATES = ['ok', 'unavailable', 'not_applicable', 'not_attempted'];
// identity.espn: how the ESPN event id was obtained (src/gio-v1.js: slate | archive_twin) or why it was not.
export const ID_OBTAINED = ['slate', 'archive_twin'];
export const ID_NOT_OBTAINED = ['none', 'ambiguous', 'start_mismatch', 'lookup_failed', 'not_attempted'];
const FUTURE_OFFSETS = [2, 3, 4];
const MAX_FUTURE_GIO_READS = 3;

export const READ_CHECKS = [
  'status_is_200',
  'schema_is_gio_v1',
  'id_is_the_slate_id',
  'nhle_id_matches',
  'identity_outcome_is_named',
  'espn_id_agrees_with_identity',
  'groups_complete',
  'native_source_reported',
  'summary_claim_follows_identity',
  'scoreboard_claim_follows_identity',
  'absent_is_null_not_zero',
  'venue_has_a_named_source',
];
export const RUN_CHECKS = ['gio_was_read', 'native_only_read_exists'];

// ET calendar date of an instant, and an ET date plus n days (calendar arithmetic on the date string: no DST edge).
export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

async function getJson(url) {
  const out = { url, status: null, cacheControl: null, body: null, error: null };
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'application/json', 'User-Agent': 'field-v2-gio-nhl-live-verify/1' },
      signal: AbortSignal.timeout(30000),
    });
    out.status = res.status;
    out.cacheControl = res.headers.get('cache-control');
    const text = await res.text();
    try {
      out.body = JSON.parse(text);
    } catch (e) {
      out.error = `not JSON: ${e.message}; first bytes: ${text.slice(0, 120)}`;
    }
  } catch (e) {
    out.error = `${e.name}: ${e.message}`;
  }
  return out;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// context.injuriesCount is { away, home } (CONTRACTS.md, src/gio-v1.js extractInjuriesCount: a count per team, 0 for a team with no entry once the list exists), or null.
const isCounts = (v) => isObj(v) && Number.isInteger(v.away) && v.away >= 0 && Number.isInteger(v.home) && v.home >= 0;

// The checks one GIO answer must pass. `game` is the slate game it was asked for. Each is a boolean; a missing body makes every one false.
export function checkRead(game, res) {
  const g = res.body;
  const has = isObj(g);
  const groups = has && isObj(g.provenance?.groups) ? g.provenance.groups : null;
  const idn = has && isObj(g.identity) ? g.identity : null;
  const espn = idn?.espn;
  const obtained = ID_OBTAINED.includes(espn);
  const summaryOk = has && g.provenance?.sources?.summary === 'ok';
  // The roof flag (2026-12-17, owner: temporary rinks are built for outdoor games, so a rink is no roof): hockey `venue.indoor` comes from ESPN's scoreboard, reported as sources.scoreboard.
  const scoreboard = has ? g.provenance?.sources?.scoreboard : undefined;
  const stateOf = (k) => groups?.[k]?.state;
  const c = Object.fromEntries(READ_CHECKS.map((k) => [k, false]));
  c.status_is_200 = res.status === 200;
  if (!has) return c;
  c.schema_is_gio_v1 = g.schema === 'field.gio.v1';
  c.id_is_the_slate_id = g.id === game.id;
  c.nhle_id_matches = game.nhleGameId != null && idn?.providerIds?.nhle === String(game.nhleGameId);
  c.identity_outcome_is_named = [...ID_OBTAINED, ...ID_NOT_OBTAINED].includes(espn);
  // An id that was obtained is a string, it is the provider id the GIO reports, and the identity group says ok. One that was not obtained is null in both places
  // and the group says why. Nothing in between: not a number, not an empty string, not an id with a failed group.
  c.espn_id_agrees_with_identity = obtained
    ? typeof g.espnEventId === 'string' && /^\d+$/.test(g.espnEventId) && idn?.providerIds?.espn === g.espnEventId && stateOf('identity') === 'ok'
    : g.espnEventId === null && idn?.providerIds?.espn === null && ['unavailable', 'not_attempted'].includes(stateOf('identity'));
  c.groups_complete = groups !== null && GROUPS.every((k) => STATES.includes(groups[k]?.state));
  c.native_source_reported = ['ok', 'unavailable'].includes(g.provenance?.sources?.nhl);
  // ESPN's summary is asked only with an ESPN id. Without one the summary is `unavailable` and the two groups only it can fill are `not_attempted`: no id, no ask.
  c.summary_claim_follows_identity = obtained
    ? ['ok', 'unavailable'].includes(g.provenance?.sources?.summary)
    : g.provenance?.sources?.summary === 'unavailable' && stateOf('market') === 'not_attempted' && stateOf('injuries') === 'not_attempted';
  // The scoreboard is asked only with an ESPN id, as the summary is: with one it is `ok` or `unavailable`, without one there is no `scoreboard` key at all (not asked is not unavailable).
  // A body with no `sources` at all (a 403 catch-all) must not pass for "no scoreboard key": the not-obtained branch needs the sources object to be there.
  c.scoreboard_claim_follows_identity = obtained ? ['ok', 'unavailable'].includes(scoreboard) : isObj(g.provenance?.sources) && scoreboard === undefined;
  // Every number is a number a source sent: an absent one is null (or an empty list) here and not `ok` there, never 0 and never false.
  const ls = [g.competitors?.away?.linescores, g.competitors?.home?.linescores];
  c.absent_is_null_not_zero =
    (stateOf('injuries') === 'ok' ? isCounts(g.context?.injuriesCount) : g.context?.injuriesCount === null) &&
    (stateOf('market') === 'ok' ? isObj(g.market) : g.market === null) &&
    (stateOf('linescores') === 'ok' ? ls.some((x) => x !== null && x !== undefined) : ls.every((x) => x === null)) &&
    (stateOf('leaders') === 'ok' ? Array.isArray(g.leaders) && g.leaders.length > 0 : Array.isArray(g.leaders) && g.leaders.length === 0) &&
    (stateOf('series') === 'ok' ? typeof g.context?.seasonSeriesSummary === 'string' && g.context.seasonSeriesSummary.length > 0 : g.context?.seasonSeriesSummary === null) &&
    (game.state === 'pre' ? g.competitors?.away?.score === null && g.competitors?.home?.score === null && stateOf('linescores') === 'not_applicable' : true) &&
    (scoreboard === 'ok' ? typeof g.venue?.indoor === 'boolean' : g.venue?.indoor === null);
  const vn = g.venue?.name;
  const vsrc = groups?.venue?.source;
  c.venue_has_a_named_source = typeof vn === 'string' && vn.length > 0
    ? stateOf('venue') === 'ok' && ['espn_summary', 'slate', 'nhl_native', 'archive'].includes(vsrc) && (vsrc !== 'espn_summary' || summaryOk)
    : (vn === null || vn === undefined) && stateOf('venue') === 'unavailable';
  return c;
}

export const isNativeOnly = (g) => isObj(g) && isObj(g.identity) && ID_NOT_OBTAINED.includes(g.identity.espn);

export async function verify(base, { now = new Date() } = {}) {
  const today = etDay(now);
  const out = {
    checkedAt: now.toISOString(),
    relay: base,
    today,
    coverage: { slateReads: 0, gioReads: 0, slateGamesSeen: 0, gioGamesRead: 0, nativeOnlyReads: 0, text: null },
    slates: [],
    reads: [],
    checks: {},
    ok: false,
  };
  const readSlate = async (date, role) => {
    const r = await getJson(`${base}/v2/games?sport=nhl&date=${date}`);
    out.coverage.slateReads++;
    const games = Array.isArray(r.body?.games) ? r.body.games : [];
    out.coverage.slateGamesSeen += games.length;
    out.slates.push({ date, role, status: r.status, count: games.length, error: r.error });
    return games.filter((x) => isObj(x) && typeof x.id === 'string' && x.nhleGameId != null);
  };
  const readGio = async (date, role, game) => {
    const r = await getJson(`${base}/v2/gio?sport=nhl&date=${date}&event=${encodeURIComponent(game.id)}`);
    out.coverage.gioReads++;
    out.coverage.gioGamesRead++;
    const checks = checkRead(game, r);
    const nativeOnly = isNativeOnly(r.body);
    if (nativeOnly) out.coverage.nativeOnlyReads++;
    const read = {
      date, role, asked: game.id, slateState: game.state, status: r.status, cacheControl: r.cacheControl, error: r.error,
      nativeOnly, identity: r.body?.identity ?? null, groups: r.body?.provenance?.groups ?? null, sources: r.body?.provenance?.sources ?? null,
      checks, ok: READ_CHECKS.every((k) => checks[k] === true), body: r.body,
    };
    out.reads.push(read);
    return read;
  };
  // Future dates: the first with games, then GIO reads until one has no ESPN twin. getJson records a network failure on the read and never throws,
  // and checkRead only reads optional chains, so nothing in this block throws on what a relay sends; a relay that is down reads as no games and no GIO.
  for (const n of FUTURE_OFFSETS) {
    const date = addDays(today, n);
    const games = await readSlate(date, 'future');
    if (games.length === 0) continue;
    for (const game of games.slice(0, MAX_FUTURE_GIO_READS)) {
      const read = await readGio(date, 'future', game);
      if (read.nativeOnly) break;
    }
    break;
  }
  const todays = await readSlate(today, 'today');
  if (todays.length > 0) await readGio(today, 'today', todays[0]);
  out.checks = {
    gio_was_read: out.coverage.gioReads > 0,
    native_only_read_exists: out.reads.some((r) => r.nativeOnly && r.ok),
    ...Object.fromEntries(READ_CHECKS.map((k) => [`every_read_${k}`, out.reads.length > 0 && out.reads.every((r) => r.checks[k] === true)])),
  };
  out.coverage.text = `read ${out.coverage.slateReads} slates (${out.coverage.slateGamesSeen} games on them) and ${out.coverage.gioReads} GIOs, ` +
    `${out.coverage.nativeOnlyReads} of them with no ESPN id`;
  out.ok = Object.values(out.checks).every(Boolean);
  return out;
}

// What is written when the script itself throws: an artifact that says so, so a stale `latest` from an earlier run can never stand in for this run.
export const crashed = (e, now = new Date()) => ({ checkedAt: now.toISOString(), relay: RELAY, error: `${e.name}: ${e.message}`, slates: [], reads: [], checks: {}, ok: false });

// ---------------------------------------------------------------------------------------------------------------------------------
// The self-test: a local server that plays the relay. A good native-only answer, a good twin answer, and wrong answers each of which
// exactly one check must catch (Rule 90). `fails` is the EXACT set of keys that must read false.
// ---------------------------------------------------------------------------------------------------------------------------------
const SELF_NOW = new Date('2026-12-15T15:00:00Z'); // ET day 2026-12-15; future dates 2026-12-17..19

function slateGame(i, state = 'pre') {
  return {
    id: `nhl:20260205${50 + i}`, nhleGameId: 2026020550 + i, sport: 'nhl', league: 'NHL', state, start: '2026-12-18T00:00:00Z',
    home: { name: 'Boston Bruins', abbr: 'BOS', score: null }, away: { name: 'St. Louis Blues', abbr: 'STL', score: null }, venue: 'TD Garden',
  };
}

// The answer the relay gives: `twin` true gives the archive-twin answer (ESPN id, summary ok), false the native-only one.
function gioFor(game, twin) {
  const pre = game.state === 'pre';
  const groups = {
    identity: twin ? { state: 'ok', source: 'archive_twin' } : { state: 'unavailable', source: null, reason: 'none' },
    venue: { state: 'ok', source: 'slate', citySource: 'nhl_native' },
    broadcast: { state: 'ok', source: 'nhl_native', territory: 'US' },
    linescores: { state: pre ? 'not_applicable' : 'unavailable', source: null },
    leaders: { state: twin ? 'ok' : 'unavailable', source: twin ? 'espn_summary' : null },
    market: twin ? { state: 'ok', source: 'espn_summary' } : { state: 'not_attempted', source: null },
    injuries: twin ? { state: 'ok', source: 'espn_summary' } : { state: 'not_attempted', source: null },
    series: { state: 'unavailable', source: null },
    brief: { state: 'unavailable', source: null },
  };
  return {
    schema: 'field.gio.v1', id: game.id, archiveId: twin ? 'NHL_2026-12-15_e401892926' : null, espnEventId: twin ? '401892926' : null,
    identity: { espn: twin ? 'archive_twin' : 'none', providerIds: { espn: twin ? '401892926' : null, nhle: String(game.nhleGameId) } },
    sport: 'nhl', league: 'NHL', state: game.state, start: game.start,
    venue: { name: 'TD Garden', city: 'Boston', state: null, indoor: twin ? true : null },
    broadcast: { streams: [{ label: 'ESPN+' }], hasOta: false },
    competitors: { away: { name: 'St. Louis Blues', abbr: 'STL', score: null, linescores: null }, home: { name: 'Boston Bruins', abbr: 'BOS', score: null, linescores: null } },
    market: twin ? { provider: 'DraftKings', details: 'BOS -150', overUnder: 6, moneyline: { away: 130, home: -150 }, impliedWinProb: { away: 0.4, home: 0.6 } } : null,
    leaders: twin ? [{ team: 'BOS', name: 'D. Pastrnak' }] : [],
    context: { brief: null, briefType: null, injuriesCount: twin ? { away: 2, home: 4 } : null, seasonSeriesSummary: null },
    provenance: { assembledAt: '2026-12-15T15:00:00.000Z', sources: { slate: 'ok', context: 'not_archived', summary: twin ? 'ok' : 'unavailable', nhl: 'ok', ...(twin ? { scoreboard: 'ok' } : {}) }, groups },
  };
}

// A relay whose slate has `perDate` games on the dates in `dates` (empty elsewhere) and whose GIO answer comes from `answer(game, askedDate)`.
function serve({ dates, perDate = 3, state = 'pre', answer, status = 200 }) {
  return new Promise((resolve) => {
    const asked = [];
    const server = http.createServer((req, res) => {
      assert.equal(req.method, 'GET');
      const u = new URL(req.url, 'http://x');
      asked.push(req.url);
      assert.equal(u.searchParams.get('sport'), 'nhl', 'the verifier asked for another sport');
      const date = u.searchParams.get('date');
      assert.match(date, /^\d{4}-\d{2}-\d{2}$/, 'the verifier sent a date that is not a computed ET date');
      if (u.pathname === '/v2/games') {
        const games = dates.includes(date) ? Array.from({ length: perDate }, (_, i) => slateGame(i, state)) : [];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ sport: 'nhl', date, games, count: games.length, source: 'nhle' }));
        return;
      }
      assert.equal(u.pathname, '/v2/gio', `the verifier asked for ${u.pathname}`);
      const game = Array.from({ length: perDate }, (_, i) => slateGame(i, state)).find((g) => g.id === u.searchParams.get('event'));
      assert.ok(game, 'the verifier asked for an event that is not on the slate it read');
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' });
      res.end(JSON.stringify(answer(game, date)));
    });
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${server.address().port}`, close: () => server.close(), asked }));
  });
}

async function selfTest() {
  const FUT = '2026-12-17';
  const TODAY = '2026-12-15';
  const native = (game) => gioFor(game, false);
  const twin = (game) => gioFor(game, true);
  const edit = (base, fn) => (game, date) => {
    const g = structuredClone(base(game, date));
    fn(g, game);
    return g;
  };
  const ALL_READ = READ_CHECKS.map((k) => `every_read_${k}`);
  const only = (k) => [`every_read_${k}`];
  // fails: the exact set of verdict keys that must read false
  const cases = [
    { name: 'the relay after the deploy: a native-only future game and a twin today game', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : twin(g)) }, fails: [] },
    { name: 'a future game that comes back WITH a twin, then one without: the read continues to the native-only one', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT && g.nhleGameId === 2026020552 ? native(g) : twin(g)) }, fails: [] },
    { name: 'the relay before the deploy: /v2/gio is the 403 catch-all', relay: { dates: [FUT, TODAY], status: 403, answer: () => ({ ok: false, error: 'path-not-whitelisted' }) }, fails: ['native_only_read_exists', ...ALL_READ] },
    { name: 'a GIO for every game that has an ESPN twin: native-only is never shown', relay: { dates: [FUT, TODAY], answer: (g) => twin(g) }, fails: ['native_only_read_exists'] },
    { name: 'no game on any of the four dates: nothing was read', relay: { dates: [], answer: native }, fails: ['gio_was_read', 'native_only_read_exists', ...ALL_READ] },
    { name: 'single: a 200 body served under a 201', relay: { dates: [FUT], status: 201, answer: native }, fails: ['native_only_read_exists', ...only('status_is_200')] },
    { name: 'single: another schema', relay: { dates: [FUT], answer: edit(native, (g) => { g.schema = 'field.gio.v2'; }) }, fails: ['native_only_read_exists', ...only('schema_is_gio_v1')] },
    { name: 'single: an id that is not the asked slate id', relay: { dates: [FUT], answer: edit(native, (g) => { g.id = 'nhl:1'; }) }, fails: ['native_only_read_exists', ...only('id_is_the_slate_id')] },
    { name: 'single: a provider id for another NHL game', relay: { dates: [FUT], answer: edit(native, (g) => { g.identity.providerIds.nhle = '2026020999'; }) }, fails: ['native_only_read_exists', ...only('nhle_id_matches')] },
    { name: 'single: an identity outcome the route does not have', relay: { dates: [FUT], answer: edit(native, (g) => { g.identity.espn = 'maybe'; }) }, fails: ['native_only_read_exists', ...only('identity_outcome_is_named')] },
    { name: 'single: an ESPN id with the outcome `none`', relay: { dates: [FUT], answer: edit(native, (g) => { g.espnEventId = '401999999'; g.identity.providerIds.espn = '401999999'; }) }, fails: ['native_only_read_exists', ...only('espn_id_agrees_with_identity')] },
    { name: 'single: an ESPN id as a number', relay: { dates: [FUT], answer: edit(twin, (g) => { g.espnEventId = 401892926; g.identity.providerIds.espn = 401892926; }) }, fails: ['native_only_read_exists', ...only('espn_id_agrees_with_identity')] },
    { name: 'single: a provenance group is missing', relay: { dates: [FUT], answer: edit(native, (g) => { delete g.provenance.groups.broadcast; }) }, fails: ['native_only_read_exists', ...only('groups_complete')] },
    { name: 'single: a group state outside the four', relay: { dates: [FUT], answer: edit(native, (g) => { g.provenance.groups.brief.state = 'missing'; }) }, fails: ['native_only_read_exists', ...only('groups_complete')] },
    { name: 'single: the NHL source is not reported', relay: { dates: [FUT], answer: edit(native, (g) => { delete g.provenance.sources.nhl; }) }, fails: ['native_only_read_exists', ...only('native_source_reported')] },
    { name: 'single: summary `ok` without an ESPN id', relay: { dates: [FUT], answer: edit(native, (g) => { g.provenance.sources.summary = 'ok'; g.venue.indoor = null; }) }, fails: ['native_only_read_exists', ...only('summary_claim_follows_identity')] },
    { name: 'single: market `unavailable` where no summary was asked (it should be not_attempted)', relay: { dates: [FUT], answer: edit(native, (g) => { g.provenance.groups.market.state = 'unavailable'; }) }, fails: ['native_only_read_exists', ...only('summary_claim_follows_identity')] },
    { name: 'single: injuries count 0 where the group is not ok', relay: { dates: [FUT], answer: edit(native, (g) => { g.context.injuriesCount = 0; }) }, fails: ['native_only_read_exists', ...only('absent_is_null_not_zero')] },
    { name: 'single: injuries ok with one bare number (the shape this verifier first assumed, and the relay does not serve)', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : edit(twin, (x) => { x.context.injuriesCount = 6; })(g, d)) }, fails: only('absent_is_null_not_zero') },
    { name: 'single: injuries ok with a count for one team only', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : edit(twin, (x) => { x.context.injuriesCount = { away: 2 }; })(g, d)) }, fails: only('absent_is_null_not_zero') },
    { name: 'single: injuries ok with a negative home count', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : edit(twin, (x) => { x.context.injuriesCount = { away: 2, home: -1 }; })(g, d)) }, fails: only('absent_is_null_not_zero') },
    { name: 'single: injuries ok with a negative away count', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : edit(twin, (x) => { x.context.injuriesCount = { away: -1, home: 4 }; })(g, d)) }, fails: only('absent_is_null_not_zero') },
    { name: 'single: a 0-0 score on a game that has not started', relay: { dates: [FUT], answer: edit(native, (g) => { g.competitors.away.score = 0; g.competitors.home.score = 0; }) }, fails: ['native_only_read_exists', ...only('absent_is_null_not_zero')] },
    { name: 'single: scoreboard `ok` without an ESPN id', relay: { dates: [FUT], answer: edit(native, (g) => { g.provenance.sources.scoreboard = 'ok'; g.venue.indoor = false; }) }, fails: ['native_only_read_exists', ...only('scoreboard_claim_follows_identity')] },
    { name: 'single: the scoreboard not reported for a game with an ESPN id', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : edit(twin, (x) => { delete x.provenance.sources.scoreboard; x.venue.indoor = null; })(g, d)) }, fails: only('scoreboard_claim_follows_identity') },
    { name: 'single: a scoreboard state outside ok and unavailable', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : edit(twin, (x) => { x.provenance.sources.scoreboard = 'maybe'; x.venue.indoor = null; })(g, d)) }, fails: only('scoreboard_claim_follows_identity') },
    { name: 'single: scoreboard ok with indoor null (the flag was not served)', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : edit(twin, (x) => { x.venue.indoor = null; })(g, d)) }, fails: only('absent_is_null_not_zero') },
    { name: 'single: scoreboard unavailable with a boolean indoor (a surface guess)', relay: { dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : edit(twin, (x) => { x.provenance.sources.scoreboard = 'unavailable'; })(g, d)) }, fails: only('absent_is_null_not_zero') },
    { name: 'single: indoor false where no scoreboard was read', relay: { dates: [FUT], answer: edit(native, (g) => { g.venue.indoor = false; }) }, fails: ['native_only_read_exists', ...only('absent_is_null_not_zero')] },
    { name: 'single: a leaders list with the group not ok', relay: { dates: [FUT], answer: edit(native, (g) => { g.leaders = [{ name: 'X' }]; }) }, fails: ['native_only_read_exists', ...only('absent_is_null_not_zero')] },
    { name: 'single: a venue name with the venue group unavailable', relay: { dates: [FUT], answer: edit(native, (g) => { g.provenance.groups.venue.state = 'unavailable'; }) }, fails: ['native_only_read_exists', ...only('venue_has_a_named_source')] },
    { name: 'single: a venue taken from ESPN with no ESPN summary', relay: { dates: [FUT], answer: edit(native, (g) => { g.provenance.groups.venue.source = 'espn_summary'; }) }, fails: ['native_only_read_exists', ...only('venue_has_a_named_source')] },
    { name: 'single: a venue group ok with no name', relay: { dates: [FUT], answer: edit(native, (g) => { g.venue.name = null; }) }, fails: ['native_only_read_exists', ...only('venue_has_a_named_source')] },
  ];
  for (const c of cases) {
    const relay = await serve(c.relay);
    const got = await verify(relay.base, { now: SELF_NOW });
    relay.close();
    const failed = Object.entries(got.checks).filter(([, v]) => v !== true).map(([k]) => k).sort();
    assert.deepEqual(failed, [...c.fails].sort(), `${c.name}: failed ${JSON.stringify(failed)}, wanted ${JSON.stringify([...c.fails].sort())}`);
    assert.equal(got.ok, c.fails.length === 0, `${c.name}: ok was ${got.ok}`);
  }
  // The read budget. A relay with games on every date is read at most 4 slates and 4 GIOs, and a native-only first game stops the future reads.
  {
    const relay5 = await serve({ dates: [FUT, TODAY], perDate: 5, answer: (g) => twin(g) });
    const got5 = await verify(relay5.base, { now: SELF_NOW });
    relay5.close();
    assert.equal(got5.coverage.gioReads, MAX_FUTURE_GIO_READS + 1, 'five twin games on the future date are read three times, plus today once');

    const relay = await serve({ dates: [FUT, TODAY, '2026-12-18', '2026-12-19'], answer: (g) => twin(g) });
    const got = await verify(relay.base, { now: SELF_NOW });
    relay.close();
    assert.equal(got.coverage.slateReads, 2, 'future (first date with games) + today');
    assert.equal(got.coverage.gioReads, 4, 'three future twins + today');
    assert.equal(relay.asked.length, 6);
    const relay2 = await serve({ dates: [FUT, TODAY], answer: (g, d) => (d === FUT ? native(g) : twin(g)) });
    const got2 = await verify(relay2.base, { now: SELF_NOW });
    relay2.close();
    assert.equal(got2.coverage.gioReads, 2, 'a native-only first future game stops the future reads: 1 future + 1 today');
    assert.match(got2.coverage.text, /read 2 slates \(6 games on them\) and 2 GIOs, 1 of them with no ESPN id/);
  }
  // An unreachable relay is a red with the reason recorded.
  const dead = await serve({ dates: [FUT], answer: native });
  const deadBase = dead.base;
  dead.close();
  const gone = await verify(deadBase, { now: SELF_NOW });
  assert.equal(gone.ok, false);
  assert.equal(gone.checks.gio_was_read, false);
  assert.ok(gone.slates.every((s) => typeof s.error === 'string'), 'a refused connection must be recorded on each slate read');
  // A throw is an artifact that says so, and it is red.
  const boom = crashed(new RangeError('x'), SELF_NOW);
  assert.equal(boom.ok, false);
  assert.equal(boom.error, 'RangeError: x');
  assert.equal(boom.checkedAt, SELF_NOW.toISOString());
  // The date arithmetic: month and year ends, and the ET day of an instant after ET midnight but before UTC midnight.
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-02-27', 2), '2026-03-01');
  assert.equal(etDay(new Date('2026-12-16T03:30:00Z')), '2026-12-15');
  console.log(`v2-gio-nhl-live-verify self-test PASS (${cases.length} relay answers, the read budget, 1 unreachable relay; each of the ${READ_CHECKS.length} read checks and both run checks has a case that only it catches)`);
}

async function main() {
  let out;
  try {
    out = await verify(RELAY);
  } catch (e) {
    out = crashed(e);
  }
  fs.mkdirSync('outbox', { recursive: true });
  const file = path.join('outbox', 'v2-gio-nhl-live-verify-latest.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  for (const s of out.slates) console.log(`slate ${s.role} ${s.date}: status=${s.status} games=${s.count}${s.error ? ` error=${s.error}` : ''}`);
  for (const r of out.reads) {
    console.log(`gio ${r.role} ${r.date} ${r.asked} (${r.slateState}): status=${r.status} identity=${r.identity?.espn} nativeOnly=${r.nativeOnly} espnEventId=${r.body?.espnEventId} ok=${r.ok}`);
    if (!r.ok) console.log(`  failed: ${READ_CHECKS.filter((k) => r.checks[k] !== true).join(', ')}${r.error ? ` error=${r.error}` : ''}`);
  }
  console.log(`coverage: ${out.coverage?.text ?? 'none: the script threw before it read'}`);
  console.log(`checks: ${JSON.stringify(out.checks)}${out.error ? ` error=${out.error}` : ''}`);
  console.log(`wrote ${file}; ${out.ok ? 'LIVE: an NHL game with no ESPN id gets a GIO as designed' : 'NOT LIVE: the read does not match the design'}`);
  process.exit(out.ok ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--self-test')) await selfTest();
  else await main();
}
