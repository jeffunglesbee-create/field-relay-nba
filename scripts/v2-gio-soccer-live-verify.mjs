#!/usr/bin/env node
/**
 * v2-gio-soccer-live-verify.mjs — does the DEPLOYED relay build the GIO of a soccer game with its BSD identity, as designed?
 * docs/CC-CMD-2026-12-14-v2-gio-route.md §10 (Phase 3 of the source-resilience handoff, Rule 89: the artifact for "live-verified").
 *
 * What it reads, and how much (Rule 91: the coverage is printed beside the verdict, not left to the reader to infer):
 *   - GET /v2/games?sport=S&date=D for S in the five BSD-covered leagues (epl, laliga, seriea, bundesliga, ligue1) and D in the three ET days
 *     before today, newest first, until it holds three FINAL games that carry an ESPN event id (at most 8 slate reads).
 *   - GET /v2/gio?sport=S&date=D&event=<slate id> for those games (at most 3).
 *   - THE SWITCHED READ and its three refusals (above), when a stored-id game was read: 1 GIO read and 3 refused requests.
 *   - A CONTROL, read when a game is found: the first final game of eflone, efltwo, efltrophy or facup (V2_LEAGUES entries with a ball and no
 *     BSD league id) on the same three days (at most 6 slate reads, 1 GIO read). It must answer identity.bsd `not_applicable`.
 *   A day with no game in a league is not a failure: the run says how many it read, and the run check `stored_id_read_exists` is the one
 *   that requires the thing this phase built to have been seen at least once. The control is optional and its absence is printed.
 *
 * What the ordinary reads show: ESPN answers in production, so the BSD fallback is not exercised by them (it is asked only when ESPN, the slate
 * and the archive row leave the venue's name or city empty). They show the identity side of the phase on the deployed Worker: the id the archive
 * stored reaches `identity.providerIds.bsd`, the origin is named, the BSD source is absent when ESPN answered, and a league BSD does not cover
 * says so. If a game happens to be read whose ESPN summary lacked a venue name or city, the read still has to be consistent: BSD asked, and its
 * answer or its reason on the venue group.
 *
 * What the SWITCHED read shows (owner order 2026-12-16, "Yes, build the ESPN-off switch"; src/gio-v1.js `?_espn=off`): the same route with ESPN's
 * summary left out of one read, gated by the admin bearer (FIELD_MCP_SECRET, passed to this script in the environment and never printed or
 * written). For the first game whose ordinary read carried a stored BSD id it reads that game again with the switch on and requires: the
 * header `X-FIELD-Espn-Switch: off` and `Cache-Control: no-store`; ESPN's summary out of every group (sources.summary unavailable); BSD asked
 * and answered (sources.bsd ok) with the venue's city BSD's; the same game as the ordinary read; and every ordinary read check. Three refused
 * requests follow, each of which must answer as designed and never as a GIO: the switch with no bearer (401), with a wrong bearer (401), and
 * with the right bearer and a value other than `off` (400). At most 4 more requests, 2 of them BSD calls through the Worker's edge cache.
 *
 * Every URL is built from constants and from dates this script computes from the clock. Nothing a dispatcher can type reaches the relay.
 *
 *   node scripts/v2-gio-soccer-live-verify.mjs              read the deployed relay, write outbox/v2-gio-soccer-live-verify-latest.json,
 *                                                           exit 0 only if every check holds
 *   node scripts/v2-gio-soccer-live-verify.mjs --self-test  run the same checks against a local server that plays the relay, each check
 *                                                           having a wrong answer that only it catches
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
export const GROUPS = ['identity', 'venue', 'broadcast', 'linescores', 'leaders', 'market', 'injuries', 'series', 'brief'];
export const STATES = ['ok', 'unavailable', 'not_applicable', 'not_attempted'];
export const COVERED = ['epl', 'laliga', 'seriea', 'bundesliga', 'ligue1'];
export const CONTROL = ['eflone', 'efltwo', 'efltrophy', 'facup'];
export const BSD_ORIGINS = ['archive_stored', 'none', 'lookup_failed'];
export const BSD_REASONS = ['event_unavailable', 'event_mismatch', 'kickoff_mismatch', 'no_venue_id', 'venue_unavailable', 'venue_mismatch', 'venue_empty', 'unavailable'];
const DAYS_BACK = [1, 2, 3];
const MAX_GIO = 3;
const MAX_COVERED_SLATES = 8;
const MAX_CONTROL_SLATES = 6;

export const READ_CHECKS = [
  'status_is_200',
  'schema_is_gio_v1',
  'id_is_the_slate_id',
  'espn_id_matches_slate',
  'bsd_origin_named',
  'bsd_id_agrees_with_origin',
  'bsd_source_follows_need',
  'bsd_not_asked_when_espn_answered',
  'groups_complete',
  'absent_is_null_not_zero',
  'venue_has_a_named_source',
];
export const CONTROL_CHECKS = ['status_is_200', 'schema_is_gio_v1', 'id_is_the_slate_id', 'bsd_not_applicable'];
export const RUN_CHECKS = ['gio_was_read', 'stored_id_read_exists', 'every_control_read_ok'];
// The switched read: every ordinary read check, and the ones only a read with ESPN's summary left out can be asked.
export const SWITCH_ONLY_CHECKS = [
  'switch_header_says_off', 'not_stored', 'summary_left_out', 'no_group_from_espn_summary', 'bsd_asked_and_answered', 'city_is_bsds', 'same_game_as_the_ordinary_read',
];
export const SWITCH_CHECKS = [...READ_CHECKS, ...SWITCH_ONLY_CHECKS];
// A refused switch request: what the route must answer, and what it must never be.
export const REFUSAL_CHECKS = ['status_as_designed', 'is_an_error_not_a_gio', 'not_stored', 'no_switch_header'];
export const REFUSALS = [
  { kind: 'no bearer', want: 401, value: 'off', auth: null },
  { kind: 'a wrong bearer', want: 401, value: 'off', auth: 'Bearer not-the-admin-bearer-this-is-a-refusal-probe' },
  { kind: 'the right bearer and a value other than off', want: 400, value: 'on', auth: 'secret' },
];
export const SWITCH_RUN_CHECKS = [
  'switch_secret_present', 'switched_read_exists',
  ...SWITCH_CHECKS.map((k) => `switched_${k}`),
  ...REFUSAL_CHECKS.map((k) => `switch_refusals_${k}`),
];

// ET calendar date of an instant, and an ET date plus n days (calendar arithmetic on the date string: no DST edge).
export const etDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

async function getJson(url, extraHeaders = {}) {
  const out = { url, status: null, cacheControl: null, switchHeader: null, body: null, error: null };
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'application/json', 'User-Agent': 'field-v2-gio-soccer-live-verify/1', ...extraHeaders },
      signal: AbortSignal.timeout(30000),
    });
    out.status = res.status;
    out.cacheControl = res.headers.get('cache-control');
    out.switchHeader = res.headers.get('x-field-espn-switch');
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
const isCounts = (v) => isObj(v) && Number.isInteger(v.away) && v.away >= 0 && Number.isInteger(v.home) && v.home >= 0;

// The checks one GIO answer for a BSD-covered game must pass. `game` is the slate game it was asked for. Each is a boolean.
export function checkRead(game, res) {
  const g = res.body;
  const has = isObj(g);
  const groups = has && isObj(g.provenance?.groups) ? g.provenance.groups : null;
  const idn = has && isObj(g.identity) ? g.identity : null;
  const sources = has && isObj(g.provenance?.sources) ? g.provenance.sources : null;
  const stateOf = (k) => groups?.[k]?.state;
  const summaryOk = sources?.summary === 'ok';
  const bsdAsked = sources !== null && 'bsd' in sources;
  const c = Object.fromEntries(READ_CHECKS.map((k) => [k, false]));
  c.status_is_200 = res.status === 200;
  if (!has) return c;
  c.schema_is_gio_v1 = g.schema === 'field.gio.v1';
  c.id_is_the_slate_id = g.id === game.id;
  c.espn_id_matches_slate = g.espnEventId === game.espnEventId && idn?.espn === 'slate' && idn?.providerIds?.espn === game.espnEventId;
  c.bsd_origin_named = BSD_ORIGINS.includes(idn?.bsd);
  // A stored id is a numeric string and the id the GIO reports; any other origin reports no id. Not a number, not an empty string.
  c.bsd_id_agrees_with_origin = idn?.bsd === 'archive_stored'
    ? typeof idn?.providerIds?.bsd === 'string' && /^\d+$/.test(idn.providerIds.bsd)
    : idn?.providerIds?.bsd === null;
  // BSD is asked only for a game with a stored id. When it was asked, its source says ok or unavailable, and unavailable carries the reason on the venue group.
  c.bsd_source_follows_need = bsdAsked
    ? idn?.bsd === 'archive_stored' && (
      (sources.bsd === 'ok' && !('bsd' in (groups?.venue ?? {}))) ||
      (sources.bsd === 'unavailable' && BSD_REASONS.includes(groups?.venue?.bsd)))
    : groups !== null && !('bsd' in (groups.venue ?? {})) && groups.venue?.source !== 'bsd' && groups.venue?.citySource !== 'bsd';
  // ESPN's summary answered with the venue's name and its city: nothing was left for BSD, so BSD was not asked.
  c.bsd_not_asked_when_espn_answered = sources !== null && groups !== null && !(summaryOk && groups?.venue?.source === 'espn_summary' && groups?.venue?.citySource === 'espn_summary' && bsdAsked);
  c.groups_complete = groups !== null && GROUPS.every((k) => STATES.includes(groups[k]?.state));
  // Every number is a number a source sent: an absent one is null (or an empty list) here and not `ok` there, never 0 and never false.
  const ls = [g.competitors?.away?.linescores, g.competitors?.home?.linescores];
  c.absent_is_null_not_zero =
    (stateOf('injuries') === 'ok' ? isCounts(g.context?.injuriesCount) : g.context?.injuriesCount === null) &&
    (stateOf('market') === 'ok' ? isObj(g.market) : g.market === null) &&
    (stateOf('linescores') === 'ok' ? ls.some((x) => x !== null && x !== undefined) : ls.every((x) => x === null)) &&
    (stateOf('leaders') === 'ok' ? Array.isArray(g.leaders) && g.leaders.length > 0 : Array.isArray(g.leaders) && g.leaders.length === 0) &&
    (summaryOk ? true : g.venue?.indoor === null);
  const vn = g.venue?.name;
  const vsrc = groups?.venue?.source;
  c.venue_has_a_named_source = typeof vn === 'string' && vn.length > 0
    ? stateOf('venue') === 'ok' && ['espn_summary', 'slate', 'archive', 'bsd'].includes(vsrc) && (vsrc !== 'espn_summary' || summaryOk) && (vsrc !== 'bsd' || bsdAsked)
    : (vn === null || vn === undefined) && stateOf('venue') === 'unavailable';
  return c;
}

// A game of a league BSD does not cover: the same GIO, and it says BSD does not apply.
export function checkControl(game, res) {
  const g = res.body;
  const has = isObj(g);
  const c = Object.fromEntries(CONTROL_CHECKS.map((k) => [k, false]));
  c.status_is_200 = res.status === 200;
  if (!has) return c;
  c.schema_is_gio_v1 = g.schema === 'field.gio.v1';
  c.id_is_the_slate_id = g.id === game.id;
  c.bsd_not_applicable = g.identity?.bsd === 'not_applicable' && g.identity?.providerIds?.bsd === null &&
    isObj(g.provenance?.sources) && !('bsd' in g.provenance.sources) && isObj(g.provenance?.groups?.venue) && !('bsd' in g.provenance.groups.venue);
  return c;
}

// The switched read of a game: the ordinary checks (a read with ESPN down is a read like any other: BSD asked, the venue named, no zero for an absent value), and what only it can show.
// `ordinary` is the body of the ordinary read of the same game.
export function checkSwitch(game, ordinary, res) {
  const c = { ...checkRead(game, res), ...Object.fromEntries(SWITCH_ONLY_CHECKS.map((k) => [k, false])) };
  const g = res.body;
  if (!isObj(g)) return c;
  const groups = isObj(g.provenance?.groups) ? g.provenance.groups : null;
  const sources = isObj(g.provenance?.sources) ? g.provenance.sources : null;
  c.switch_header_says_off = res.switchHeader === 'off';
  c.not_stored = res.cacheControl === 'no-store';
  c.summary_left_out = sources?.summary === 'unavailable';
  c.no_group_from_espn_summary = groups !== null && Object.values(groups).every((x) => isObj(x) && x.source !== 'espn_summary' && x.citySource !== 'espn_summary');
  c.bsd_asked_and_answered = sources?.bsd === 'ok';
  c.city_is_bsds = typeof g.venue?.city === 'string' && g.venue.city.length > 0 && groups?.venue?.citySource === 'bsd';
  c.same_game_as_the_ordinary_read = isObj(ordinary) && g.id === ordinary.id && g.espnEventId === ordinary.espnEventId &&
    JSON.stringify(g.identity) === JSON.stringify(ordinary.identity) && JSON.stringify(g.competitors) === JSON.stringify(ordinary.competitors);
  return c;
}

// A refused switch request: the status it was designed to answer, an error and never a GIO, never stored, and no header saying a switch took.
export function checkRefusal(want, res) {
  const b = res.body;
  const c = Object.fromEntries(REFUSAL_CHECKS.map((k) => [k, false]));
  c.status_as_designed = res.status === want;
  c.is_an_error_not_a_gio = isObj(b) && b.ok === false && typeof b.error === 'string' && !('schema' in b) && !('identity' in b);
  c.not_stored = res.cacheControl === 'no-store';
  c.no_switch_header = res.switchHeader === null;
  return c;
}

// The admin bearer, from the environment, or '' (which the run reports as a red `switch_secret_present`, never as a skipped step).
export const switchSecretOf = (env) => (typeof env?.FIELD_MCP_SECRET === 'string' ? env.FIELD_MCP_SECRET : '');

const finals = (games) => games.filter((x) => isObj(x) && typeof x.id === 'string' && typeof x.espnEventId === 'string' && x.state === 'final');

// withSwitch: also read the switched read and its refusals (always, on a real run; the self-test turns it off for the cases that predate it). switchSecret: the admin bearer, from the
// environment; it is sent to the relay under `Authorization` and is never written to the artifact or the log.
export async function verify(base, { now = new Date(), withSwitch = true, switchSecret = '' } = {}) {
  const today = etDay(now);
  const dates = DAYS_BACK.map((n) => addDays(today, -n));
  const out = {
    checkedAt: now.toISOString(),
    relay: base,
    today,
    coverage: { coveredSlateReads: 0, controlSlateReads: 0, gioReads: 0, storedIdReads: 0, controlReads: 0, refusalReads: 0, text: null },
    slates: [],
    reads: [],
    controls: [],
    switch: null,
    checks: {},
    ok: false,
  };
  const readSlate = async (sport, date, role) => {
    const r = await getJson(`${base}/v2/games?sport=${sport}&date=${date}`);
    out.coverage[role === 'covered' ? 'coveredSlateReads' : 'controlSlateReads']++;
    const games = Array.isArray(r.body?.games) ? r.body.games : [];
    out.slates.push({ sport, date, role, status: r.status, count: games.length, error: r.error });
    return finals(games);
  };
  const candidates = [];
  scan: for (const date of dates) {
    for (const sport of COVERED) {
      if (candidates.length >= MAX_GIO || out.coverage.coveredSlateReads >= MAX_COVERED_SLATES) break scan;
      const games = await readSlate(sport, date, 'covered');
      if (games.length > 0) candidates.push({ sport, date, game: games[0] });
    }
  }
  const ordinaryBodies = [];
  for (const { sport, date, game } of candidates) {
    const r = await getJson(`${base}/v2/gio?sport=${sport}&date=${date}&event=${encodeURIComponent(game.id)}`);
    ordinaryBodies.push(r.body);
    out.coverage.gioReads++;
    const checks = checkRead(game, r);
    const stored = r.body?.identity?.bsd === 'archive_stored';
    if (stored) out.coverage.storedIdReads++;
    out.reads.push({
      sport, date, asked: game.id, status: r.status, cacheControl: r.cacheControl, error: r.error, storedId: stored,
      identity: r.body?.identity ?? null, sources: r.body?.provenance?.sources ?? null, venueGroup: r.body?.provenance?.groups?.venue ?? null,
      venue: r.body?.venue ?? null, checks, ok: READ_CHECKS.every((k) => checks[k] === true),
    });
  }
  if (candidates.length > 0) {
    control: for (const date of dates) {
      for (const sport of CONTROL) {
        if (out.coverage.controlSlateReads >= MAX_CONTROL_SLATES) break control;
        const games = await readSlate(sport, date, 'control');
        if (games.length === 0) continue;
        const game = games[0];
        const r = await getJson(`${base}/v2/gio?sport=${sport}&date=${date}&event=${encodeURIComponent(game.id)}`);
        out.coverage.gioReads++;
        out.coverage.controlReads++;
        const checks = checkControl(game, r);
        out.controls.push({
          sport, date, asked: game.id, status: r.status, error: r.error, identity: r.body?.identity ?? null, sources: r.body?.provenance?.sources ?? null,
          checks, ok: CONTROL_CHECKS.every((k) => checks[k] === true),
        });
        break control;
      }
    }
  }
  if (withSwitch) {
    const secretPresent = typeof switchSecret === 'string' && switchSecret.length > 0;
    const sw = { secretPresent, asked: null, read: null, refusals: [] };
    out.switch = sw;
    const pick = out.reads.findIndex((r) => r.storedId && r.ok);
    if (secretPresent && pick >= 0) {
      const { sport, date, game } = candidates[pick];
      const url = (value) => `${base}/v2/gio?sport=${sport}&date=${date}&event=${encodeURIComponent(game.id)}&_espn=${value}`;
      sw.asked = game.id;
      const r = await getJson(url('off'), { Authorization: `Bearer ${switchSecret}` });
      out.coverage.gioReads++;
      const checks = checkSwitch(game, ordinaryBodies[pick], r);
      sw.read = {
        sport, date, status: r.status, cacheControl: r.cacheControl, switchHeader: r.switchHeader, error: r.error,
        identity: r.body?.identity ?? null, sources: r.body?.provenance?.sources ?? null, venueGroup: r.body?.provenance?.groups?.venue ?? null, venue: r.body?.venue ?? null,
        checks, ok: SWITCH_CHECKS.every((k) => checks[k] === true),
      };
      for (const f of REFUSALS) {
        const rr = await getJson(url(f.value), f.auth === null ? {} : { Authorization: f.auth === 'secret' ? `Bearer ${switchSecret}` : f.auth });
        out.coverage.refusalReads++;
        const rc = checkRefusal(f.want, rr);
        sw.refusals.push({ kind: f.kind, want: f.want, status: rr.status, cacheControl: rr.cacheControl, switchHeader: rr.switchHeader, error: rr.error, body: rr.body, checks: rc, ok: REFUSAL_CHECKS.every((k) => rc[k] === true) });
      }
    }
  }
  out.checks = {
    gio_was_read: out.coverage.gioReads > 0,
    stored_id_read_exists: out.reads.some((r) => r.storedId && r.ok),
    every_control_read_ok: out.controls.every((r) => r.ok),
    ...Object.fromEntries(READ_CHECKS.map((k) => [`every_read_${k}`, out.reads.length > 0 && out.reads.every((r) => r.checks[k] === true)])),
    ...(out.switch ? {
      switch_secret_present: out.switch.secretPresent,
      switched_read_exists: out.switch.read !== null && out.switch.read.ok,
      ...Object.fromEntries(SWITCH_CHECKS.map((k) => [`switched_${k}`, out.switch.read !== null && out.switch.read.checks[k] === true])),
      ...Object.fromEntries(REFUSAL_CHECKS.map((k) => [`switch_refusals_${k}`, out.switch.refusals.length === REFUSALS.length && out.switch.refusals.every((x) => x.checks[k] === true)])),
    } : {}),
  };
  out.coverage.text = `read ${out.coverage.coveredSlateReads} covered slates and ${out.reads.length} GIOs of final games (${out.coverage.storedIdReads} with a stored BSD id), ` +
    `${out.coverage.controlSlateReads} control slates and ${out.coverage.controlReads} control GIOs${out.coverage.controlReads === 0 ? ' (NO control game on the three days: every_control_read_ok is vacuous)' : ''}` +
    (out.switch ? `; the switch: ${out.switch.read ? `1 switched read of ${out.switch.asked} and ${out.switch.refusals.length} refused requests` : `NO switched read (${out.switch.secretPresent ? 'no game with a stored BSD id was read' : 'no FIELD_MCP_SECRET in the environment'})`}` : '; the switch was not asked for');
  out.ok = Object.values(out.checks).every(Boolean);
  return out;
}

// What is written when the script itself throws: an artifact that says so, so a stale `latest` from an earlier run can never stand in for this run.
export const crashed = (e, now = new Date()) => ({ checkedAt: now.toISOString(), relay: RELAY, error: `${e.name}: ${e.message}`, slates: [], reads: [], controls: [], checks: {}, ok: false });

// ---------------------------------------------------------------------------------------------------------------------------------
// The self-test: a local server that plays the relay. A good answer for each shape the route gives, and wrong answers each of which
// exactly one check must catch (Rule 90). `fails` is the EXACT set of keys that must read false.
// ---------------------------------------------------------------------------------------------------------------------------------
const SELF_NOW = new Date('2026-12-15T15:00:00Z'); // ET day 2026-12-15; the days read are 2026-12-14, -13 and -12

const mkGame = (sport, n, state = 'final') => ({
  id: `espn:4018${n}`, espnEventId: `4018${n}`, sport, league: sport.toUpperCase(), state, start: '2026-12-14T15:00Z',
  home: { name: 'Home', abbr: 'HOM', score: 1 }, away: { name: 'Away', abbr: 'AWY', score: 0 }, venue: 'Emirates Stadium',
});

// The GIO the relay gives for a soccer game. mode: stored (ESPN answered, stored id, BSD not asked), fill (ESPN's summary down, stored id, BSD asked and gave the city),
// none (no stored id), espnDown (ESPN's summary down, stored id, BSD asked and gave nothing: its reason is on the venue group), control (a league BSD does not cover).
function gioFor(game, mode) {
  const down = mode === 'fill' || mode === 'espnDown';
  const sources = { slate: 'ok', context: 'ok', summary: down ? 'unavailable' : 'ok' };
  const venueGroup = down
    ? { state: 'ok', source: 'archive', citySource: mode === 'fill' ? 'bsd' : null }
    : { state: 'ok', source: 'espn_summary', citySource: 'espn_summary' };
  if (mode === 'fill') sources.bsd = 'ok';
  if (mode === 'espnDown') { sources.bsd = 'unavailable'; venueGroup.bsd = 'event_unavailable'; }
  const bsd = mode === 'control' ? 'not_applicable' : mode === 'none' ? 'none' : 'archive_stored';
  const groups = {
    identity: { state: 'ok', source: 'slate' },
    venue: venueGroup,
    broadcast: { state: 'ok', source: 'slate' },
    linescores: { state: 'unavailable', source: null },
    leaders: { state: 'unavailable', source: null },
    market: down ? { state: 'unavailable', source: null } : { state: 'ok', source: 'espn_summary' },
    injuries: { state: 'unavailable', source: null },
    series: { state: 'unavailable', source: null },
    brief: { state: 'unavailable', source: null },
  };
  return {
    schema: 'field.gio.v1', id: game.id, archiveId: `X_${game.espnEventId}`, espnEventId: game.espnEventId,
    identity: { espn: 'slate', bsd, providerIds: { espn: game.espnEventId, nhle: null, bsd: bsd === 'archive_stored' ? '209675' : null } },
    sport: game.sport, league: game.league, state: 'final', start: game.start,
    venue: { name: 'Emirates Stadium', city: venueGroup.citySource ? 'London' : null, state: null, indoor: down ? null : false },
    broadcast: { streams: [{ label: 'USA Net' }], hasOta: false },
    competitors: { away: { name: 'Away', abbr: 'AWY', score: 0, linescores: null }, home: { name: 'Home', abbr: 'HOM', score: 1, linescores: null } },
    market: down ? null : { provider: 'DraftKings', details: 'HOM -150', overUnder: 2.5, moneyline: { away: 400, home: -150 }, impliedWinProb: { away: 0.2, home: 0.5 } },
    leaders: [],
    context: { brief: null, briefType: null, injuriesCount: null, seasonSeriesSummary: null },
    provenance: { assembledAt: '2026-12-15T15:00:00.000Z', sources, groups },
  };
}

// A relay whose slate has `games[sport|date]` and whose GIO answer comes from `answer(game, sport, date)`.
const SELF_SECRET = 'self-test-admin-bearer-0123456789';
// switchMode: how the route answers `?_espn=...`. good: the designed answer. Every other mode is ONE wrong behaviour that exactly the checks named in its case must catch.
function serve({ games = {}, answer, status = 200, switchMode = 'good' }) {
  return new Promise((resolve) => {
    const asked = [];
    const auths = [];
    const server = http.createServer((req, res) => {
      assert.equal(req.method, 'GET');
      const u = new URL(req.url, 'http://x');
      asked.push(req.url);
      auths.push(req.headers.authorization ?? null);
      const sport = u.searchParams.get('sport');
      assert.ok([...COVERED, ...CONTROL].includes(sport), `the verifier asked for the sport ${sport}`);
      const date = u.searchParams.get('date');
      assert.match(date, /^\d{4}-\d{2}-\d{2}$/, 'the verifier sent a date that is not a computed ET date');
      const slate = games[`${sport}|${date}`] ?? [];
      if (u.pathname === '/v2/games') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ sport, date, games: slate, count: slate.length, source: 'espn-wc' }));
        return;
      }
      assert.equal(u.pathname, '/v2/gio', `the verifier asked for ${u.pathname}`);
      const game = slate.find((g) => g.id === u.searchParams.get('event'));
      assert.ok(game, 'the verifier asked for an event that is not on the slate it read');
      const sw = u.searchParams.get('_espn');
      if (sw !== null) {
        const refuse = (code, error) => {
          res.writeHead(switchMode === 'refusalStatus' && code === 401 ? 403 : code, { 'Content-Type': 'application/json', 'Cache-Control': switchMode === 'refusalCached' ? 'public, max-age=300' : 'no-store' });
          res.end(JSON.stringify({ ok: false, error }));
        };
        if (switchMode !== 'open' && req.headers.authorization !== `Bearer ${SELF_SECRET}`) return refuse(401, 'espn-off switch not authorized');
        if (sw !== 'off' && switchMode !== 'noValueCheck') return refuse(400, "_espn must be 'off' or absent");
        const body = (m) => gioFor(game, m);
        const hdr = (cc, on) => ({ 'Content-Type': 'application/json', 'Cache-Control': cc, ...(on ? { 'X-FIELD-Espn-Switch': 'off' } : {}) });
        const [b, h] = {
          ignored: [body('stored'), hdr('public, max-age=300', false)],
          cached: [body('fill'), hdr('public, max-age=300', true)],
          noheader: [body('fill'), hdr('no-store', false)],
          espnStill: [body('stored'), hdr('no-store', true)],
          bsdNotAsked: [body('espnDown'), hdr('no-store', true)],
          otherGame: [(() => { const x = body('fill'); x.competitors.home.score = 9; return x; })(), hdr('no-store', true)],
          otherIdentity: [(() => { const x = body('fill'); x.identity.providerIds.bsd = '999'; return x; })(), hdr('no-store', true)],
          espnCity: [(() => { const x = body('fill'); x.provenance.groups.venue.citySource = 'espn_summary'; return x; })(), hdr('no-store', true)],
          bsdNoCity: [(() => { const x = body('fill'); x.venue.city = null; return x; })(), hdr('no-store', true)],
        }[switchMode] ?? [body('fill'), hdr('no-store', true)];
        res.writeHead(200, h);
        res.end(JSON.stringify(b));
        return;
      }
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' });
      res.end(JSON.stringify(answer(game, sport, date)));
    });
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${server.address().port}`, close: () => server.close(), asked, auths }));
  });
}

async function selfTest() {
  let swCount = 0;
  const D1 = '2026-12-14';
  const D2 = '2026-12-13';
  const slates = (o = {}) => ({
    [`epl|${D1}`]: [mkGame('epl', 1)], [`laliga|${D1}`]: [mkGame('laliga', 2)], [`seriea|${D1}`]: [mkGame('seriea', 3)],
    [`eflone|${D1}`]: [mkGame('eflone', 4)], ...o,
  });
  const good = (g, sport) => gioFor(g, CONTROL.includes(sport) ? 'control' : 'stored');
  const edit = (fn, only = 'covered') => (g, sport, d) => {
    const x = structuredClone(good(g, sport, d));
    if ((only === 'covered') === !CONTROL.includes(sport)) fn(x, g);
    return x;
  };
  const ALL_READ = READ_CHECKS.map((k) => `every_read_${k}`);
  const one = (k) => ['stored_id_read_exists', `every_read_${k}`];
  const cases = [
    { name: 'the relay after the deploy: three covered finals with a stored id, one control game', relay: { games: slates(), answer: good }, fails: [] },
    { name: 'a mix: one stored, one with no stored id, one where BSD filled the city', relay: { games: slates(), answer: (g, s) => gioFor(g, s === 'epl' ? 'stored' : s === 'laliga' ? 'none' : s === 'seriea' ? 'fill' : 'control') }, fails: [] },
    { name: 'a game whose ESPN summary was down and BSD was asked and refused: its reason is on the venue group', relay: { games: slates(), answer: (g, s) => gioFor(g, s === 'epl' ? 'espnDown' : CONTROL.includes(s) ? 'control' : 'stored') }, fails: [] },
    { name: 'the relay before the deploy: /v2/gio is the 403 catch-all', relay: { games: slates(), status: 403, answer: () => ({ ok: false, error: 'path-not-whitelisted' }) }, fails: ['stored_id_read_exists', 'every_control_read_ok', ...ALL_READ] },
    { name: 'no archive row stores a BSD id for any game read: the thing this phase built was never seen', relay: { games: slates(), answer: (g, s) => gioFor(g, CONTROL.includes(s) ? 'control' : 'none') }, fails: ['stored_id_read_exists'] },
    { name: 'no final game in any covered league on the three days: nothing was read', relay: { games: {}, answer: good }, fails: ['gio_was_read', 'stored_id_read_exists', ...ALL_READ] },
    { name: 'single: a 200 body served under a 201', relay: { games: slates(), status: 201, answer: good }, fails: ['stored_id_read_exists', 'every_control_read_ok', 'every_read_status_is_200'] },
    { name: 'single: another schema', relay: { games: slates(), answer: edit((g) => { g.schema = 'field.gio.v2'; }) }, fails: one('schema_is_gio_v1') },
    { name: 'single: an id that is not the asked slate id', relay: { games: slates(), answer: edit((g) => { g.id = 'espn:1'; }) }, fails: one('id_is_the_slate_id') },
    { name: 'single: another ESPN event id', relay: { games: slates(), answer: edit((g) => { g.espnEventId = '999'; g.identity.providerIds.espn = '999'; }) }, fails: one('espn_id_matches_slate') },
    { name: 'single: a BSD origin the route does not have', relay: { games: slates(), answer: edit((g) => { g.identity.bsd = 'maybe'; g.identity.providerIds.bsd = null; }) }, fails: ['stored_id_read_exists', 'every_read_bsd_origin_named'] },
    { name: 'single: a stored origin with no id', relay: { games: slates(), answer: edit((g) => { g.identity.providerIds.bsd = null; }) }, fails: one('bsd_id_agrees_with_origin') },
    { name: 'single: a stored origin with the id as a number', relay: { games: slates(), answer: edit((g) => { g.identity.providerIds.bsd = 209675; }) }, fails: one('bsd_id_agrees_with_origin') },
    { name: 'single: an id with no stored origin', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'none'); x.identity.providerIds.bsd = '209675'; return x; })() : good(g, s)) }, fails: ['every_read_bsd_id_agrees_with_origin'] },
    { name: 'single: BSD asked for a game with no stored id', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'none'); x.provenance.sources.summary = 'unavailable'; x.provenance.sources.bsd = 'unavailable'; x.provenance.groups.venue.bsd = 'event_unavailable'; x.provenance.groups.venue.source = 'archive'; x.provenance.groups.venue.citySource = null; x.provenance.groups.market = { state: 'unavailable', source: null }; x.market = null; x.venue.indoor = null; x.venue.city = null; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: BSD unavailable with no reason on the venue group', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'espnDown'); delete x.provenance.groups.venue.bsd; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: a BSD venue source with no BSD source reported', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'fill'); delete x.provenance.sources.bsd; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: BSD asked though ESPN answered with the name and the city', relay: { games: slates(), answer: edit((g) => { g.provenance.sources.bsd = 'ok'; }) }, fails: one('bsd_not_asked_when_espn_answered') },
    { name: 'single: a provenance group is missing', relay: { games: slates(), answer: edit((g) => { delete g.provenance.groups.brief; }) }, fails: one('groups_complete') },
    { name: 'single: a group state outside the four', relay: { games: slates(), answer: edit((g) => { g.provenance.groups.series.state = 'missing'; }) }, fails: one('groups_complete') },
    { name: 'single: injuries counted 0 and 0 where the group is unavailable', relay: { games: slates(), answer: edit((g) => { g.context.injuriesCount = { away: 0, home: 0 }; }) }, fails: one('absent_is_null_not_zero') },
    { name: 'single: a market object where the group is unavailable', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'espnDown'); x.market = { provider: 'X' }; return x; })() : good(g, s)) }, fails: ['every_read_absent_is_null_not_zero'] },
    { name: 'single: indoor false where no summary was read', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'espnDown'); x.venue.indoor = false; return x; })() : good(g, s)) }, fails: ['every_read_absent_is_null_not_zero'] },
    { name: 'single: a leaders list where the group is unavailable', relay: { games: slates(), answer: edit((g) => { g.leaders = [{ name: 'X' }]; }) }, fails: one('absent_is_null_not_zero') },
    { name: 'single: a venue name with the venue group unavailable', relay: { games: slates(), answer: edit((g) => { g.provenance.groups.venue.state = 'unavailable'; }) }, fails: one('venue_has_a_named_source') },
    { name: 'single: a venue taken from ESPN with no ESPN summary', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'espnDown'); x.provenance.groups.venue.source = 'espn_summary'; return x; })() : good(g, s)) }, fails: ['every_read_venue_has_a_named_source'] },
    { name: 'single: a control game that says BSD applies', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? gioFor(g, 'stored') : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with a BSD source', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.provenance.sources.bsd = 'ok'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a stored origin with an id that is not numeric', relay: { games: slates(), answer: edit((g) => { g.identity.providerIds.bsd = 'abc'; }) }, fails: one('bsd_id_agrees_with_origin') },
    { name: 'single: BSD ok with a reason on the venue group', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'fill'); x.provenance.groups.venue.bsd = 'venue_empty'; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: a venue name from BSD with no BSD source reported', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'fill'); delete x.provenance.sources.bsd; x.provenance.groups.venue.source = 'bsd'; x.provenance.groups.venue.citySource = null; x.venue.city = null; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need', 'every_read_venue_has_a_named_source'] },
    { name: 'single: a BSD reason on the venue group with no BSD source reported', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'stored'); x.provenance.groups.venue.bsd = 'event_unavailable'; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'ESPN named the venue with no city and BSD gave the city (the shape of check row S8b): consistent', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'stored'); x.provenance.sources.bsd = 'ok'; x.provenance.groups.venue.citySource = 'bsd'; return x; })() : good(g, s)) }, fails: [] },
    { name: 'single: a venue group ok with no name', relay: { games: slates(), answer: edit((g) => { g.venue.name = null; }) }, fails: one('venue_has_a_named_source') },
    { name: 'single: a linescore of 0 where the group is unavailable', relay: { games: slates(), answer: edit((g) => { g.competitors.away.linescores = [0]; }) }, fails: one('absent_is_null_not_zero') },
    { name: 'single: a control game with a BSD reason on its venue group', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.provenance.groups.venue.bsd = 'venue_empty'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with a BSD id', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.identity.providerIds.bsd = '209675'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with another schema', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.schema = 'field.gio.v2'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with an id that is not the asked one', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.id = 'espn:1'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: injuries ok with a count for one team only', relay: { games: slates(), answer: edit((g) => { g.provenance.groups.injuries.state = 'ok'; g.context.injuriesCount = { away: 2 }; }) }, fails: one('absent_is_null_not_zero') },
    { name: 'injuries ok with a count for both teams (the shape the relay serves when a summary carries the list): consistent', relay: { games: slates(), answer: edit((g) => { g.provenance.groups.injuries = { state: 'ok', source: 'espn_summary' }; g.context.injuriesCount = { away: 2, home: 0 }; }) }, fails: [] },
    { name: 'no control game on the three days: the run is green and says the control check is vacuous', relay: { games: slates({ [`eflone|${D1}`]: [] }), answer: good }, fails: [] },
  ];
  for (const c of cases) {
    const relay = await serve(c.relay);
    const got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    const failed = Object.entries(got.checks).filter(([, v]) => v !== true).map(([k]) => k).sort();
    assert.deepEqual(failed, [...c.fails].sort(), `${c.name}: failed ${JSON.stringify(failed)}, wanted ${JSON.stringify([...c.fails].sort())}`);
    assert.equal(got.ok, c.fails.length === 0, `${c.name}: ok was ${got.ok}`);
  }
  // The read budget. Games in every covered league on every day: three GIOs and no more, eight slate reads at most; the control is one slate read when its first sport has a game.
  {
    const many = {};
    for (const d of [D1, D2, '2026-12-12']) for (const s of COVERED) many[`${s}|${d}`] = [mkGame(s, 10)];
    for (const d of [D1, D2, '2026-12-12']) for (const s of CONTROL) many[`${s}|${d}`] = [mkGame(s, 20)];
    const relay = await serve({ games: many, answer: good });
    const got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.equal(got.reads.length, MAX_GIO, 'three covered GIO reads and no more');
    assert.equal(got.coverage.coveredSlateReads, 3, 'it stops reading slates when it holds three games');
    assert.equal(got.coverage.controlSlateReads, 1);
    assert.equal(got.coverage.gioReads, 4);
    assert.equal(relay.asked.length, 3 + 3 + 1 + 1, 'every request is accounted for: 3 slates, 3 GIOs, 1 control slate, 1 control GIO');
    assert.match(got.coverage.text, /read 3 covered slates and 3 GIOs of final games \(3 with a stored BSD id\), 1 control slates and 1 control GIOs; the switch was not asked for$/);
    // Covered games but no control game anywhere: the control reads six slates and stops.
    const noControl = await serve({ games: { [`epl|${D1}`]: [mkGame('epl', 50)], [`laliga|${D1}`]: [mkGame('laliga', 51)], [`seriea|${D1}`]: [mkGame('seriea', 52)] }, answer: good });
    const gotNoControl = await verify(noControl.base, { now: SELF_NOW, withSwitch: false });
    noControl.close();
    assert.equal(gotNoControl.coverage.controlSlateReads, 6, 'the control reads six slates and stops');
    assert.equal(gotNoControl.coverage.controlReads, 0);
    // Games only late in the window: the slate budget stops the scan at eight.
    const few = { [`ligue1|${D2}`]: [mkGame('ligue1', 30)] };
    const relay2 = await serve({ games: few, answer: good });
    const got2 = await verify(relay2.base, { now: SELF_NOW, withSwitch: false });
    relay2.close();
    assert.equal(got2.coverage.coveredSlateReads, 8, 'the covered slate reads are capped at eight');
    assert.equal(got2.reads.length, 0, 'the eighth read ended the scan before it reached the ninth slate where this game was');
    // A game still in play or not started is not a candidate.
    const live = await serve({ games: { [`epl|${D1}`]: [mkGame('epl', 40, 'live'), mkGame('epl', 41, 'pre'), { ...mkGame('epl', 42), espnEventId: undefined }] }, answer: good });
    const got3 = await verify(live.base, { now: SELF_NOW, withSwitch: false });
    live.close();
    assert.equal(got3.reads.length, 0, 'only final games with an ESPN event id are read');
  }
  // The switched read and its refusals (withSwitch on, the default). The server plays the route: `?_espn=` answers per `switchMode`, and every wrong mode is caught by exactly the keys named.
  {
    const SW = (...ks) => ks.map((k) => `switched_${k}`);
    const RF = (...ks) => ks.map((k) => `switch_refusals_${k}`);
    const withSw = (switchMode, fails, name, answer = good, secret = SELF_SECRET) => ({ name, relay: { games: slates(), answer, switchMode }, fails, secret });
    const swCases = [
      withSw('good', [], 'the route after the deploy: the switch answers 200 with ESPN left out, BSD asked and answered, no-store and the header; the three refusals are refused'),
      withSw('ignored', ['switched_read_exists', ...SW('switch_header_says_off', 'not_stored', 'summary_left_out', 'no_group_from_espn_summary', 'bsd_asked_and_answered', 'city_is_bsds')], 'single: the switch is ignored (an ordinary object, no header, cacheable)'),
      withSw('cached', ['switched_read_exists', ...SW('not_stored')], 'single: a switched read that is cacheable'),
      withSw('noheader', ['switched_read_exists', ...SW('switch_header_says_off')], 'single: a switched read with no header saying the switch took'),
      withSw('espnStill', ['switched_read_exists', ...SW('summary_left_out', 'no_group_from_espn_summary', 'bsd_asked_and_answered', 'city_is_bsds')], 'single: ESPN\'s summary still in the object though the header says the switch took'),
      withSw('bsdNotAsked', ['switched_read_exists', ...SW('bsd_asked_and_answered', 'city_is_bsds')], 'single: ESPN left out and BSD asked but not answered (its reason on the venue group): the fallback was not read'),
      withSw('otherGame', ['switched_read_exists', ...SW('same_game_as_the_ordinary_read')], 'single: a switched read of a game that is not the one the ordinary read gave'),
      withSw('otherIdentity', ['switched_read_exists', ...SW('same_game_as_the_ordinary_read')], 'single: a switched read whose BSD id is not the one the ordinary read gave'),
      withSw('espnCity', ['switched_read_exists', ...SW('no_group_from_espn_summary', 'city_is_bsds')], 'single: the venue city credited to ESPN\'s summary in a read that left it out'),
      withSw('bsdNoCity', ['switched_read_exists', ...SW('city_is_bsds')], 'single: the venue group says the city is BSD\'s and the object has none'),
      withSw('open', RF('status_as_designed', 'is_an_error_not_a_gio', 'no_switch_header'), 'single: the gate lets any caller through (no bearer and a wrong one get the switched object)'),
      withSw('noValueCheck', RF('status_as_designed', 'is_an_error_not_a_gio', 'no_switch_header'), 'single: a value other than off is read as off'),
      withSw('refusalCached', RF('not_stored'), 'single: the refusals are cacheable'),
      withSw('refusalStatus', RF('status_as_designed'), 'single: an unauthorized switch answered 403 instead of 401'),
      { ...withSw('good', ['stored_id_read_exists', ...SWITCH_RUN_CHECKS.filter((k) => k !== 'switch_secret_present')], 'no game with a stored BSD id was read: there is nothing to switch, and every switch check says so', (g, s) => gioFor(g, CONTROL.includes(s) ? 'control' : 'none')) },
    ];
    swCount = swCases.length;
    for (const c of swCases) {
      const relay = await serve(c.relay);
      const got = await verify(relay.base, { now: SELF_NOW, switchSecret: c.secret });
      relay.close();
      const failed = Object.entries(got.checks).filter(([, v]) => v !== true).map(([k]) => k).sort();
      assert.deepEqual(failed, [...c.fails].sort(), `${c.name}: failed ${JSON.stringify(failed)}, wanted ${JSON.stringify([...c.fails].sort())}`);
      assert.equal(got.ok, c.fails.length === 0, `${c.name}: ok was ${got.ok}`);
      assert.ok(!JSON.stringify(got).includes(SELF_SECRET), `${c.name}: the bearer reached the artifact`);
    }
    assert.equal(switchSecretOf({ FIELD_MCP_SECRET: 'x' }), 'x');
    for (const e of [{}, { FIELD_MCP_SECRET: undefined }, { FIELD_MCP_SECRET: 7 }, null, undefined]) assert.equal(switchSecretOf(e), '', JSON.stringify(e));
    // The game that is switched is one whose ordinary read was whole: when the first game's ordinary read failed a check, the second is the one switched, and the failure stays on the run.
    {
      const relay = await serve({ games: slates(), answer: (g, s) => (s === 'epl' ? (() => { const x = good(g, s); x.schema = 'field.gio.v2'; return x; })() : good(g, s)) });
      const got = await verify(relay.base, { now: SELF_NOW, switchSecret: SELF_SECRET });
      relay.close();
      assert.deepEqual(Object.entries(got.checks).filter(([, v]) => v !== true).map(([k]) => k), ['every_read_schema_is_gio_v1']);
      assert.equal(got.switch.asked, 'espn:40182', `the switched game was ${got.switch.asked}`);
    }
    // No bearer in the environment: nothing is sent to the route with the switch, and every switch check says so.
    {
      const relay = await serve({ games: slates(), answer: good });
      const got = await verify(relay.base, { now: SELF_NOW, switchSecret: '' });
      relay.close();
      assert.deepEqual(Object.entries(got.checks).filter(([, v]) => v !== true).map(([k]) => k).sort(), [...SWITCH_RUN_CHECKS].sort());
      assert.ok(relay.asked.every((u) => !u.includes('_espn')), 'with no bearer the verifier sent no switch request');
      assert.match(got.coverage.text, /NO switched read \(no FIELD_MCP_SECRET in the environment\)/);
    }
    // What was sent, to the letter: the switched read with the bearer, then three refusals (no bearer, the wrong bearer, the right bearer with a value other than off), nothing else with the switch.
    {
      const relay = await serve({ games: slates(), answer: good });
      const got = await verify(relay.base, { now: SELF_NOW, switchSecret: SELF_SECRET });
      relay.close();
      const sent = relay.asked.map((u, i) => [u, relay.auths[i]]).filter(([u]) => u.includes('_espn'));
      assert.deepEqual(sent.map(([u]) => new URL(u, 'http://x').searchParams.get('_espn')), ['off', 'off', 'off', 'on']);
      assert.deepEqual(sent.map(([, a]) => a), [`Bearer ${SELF_SECRET}`, null, 'Bearer not-the-admin-bearer-this-is-a-refusal-probe', `Bearer ${SELF_SECRET}`]);
      assert.equal(new Set(sent.map(([u]) => new URL(u, 'http://x').searchParams.get('event'))).size, 1, 'every switch request asks for the one game');
      assert.equal(got.coverage.refusalReads, 3);
      assert.equal(got.coverage.gioReads, 3 + 1 + 1, 'three ordinary reads, one control, one switched read');
      assert.match(got.coverage.text, /the switch: 1 switched read of espn:\d+ and 3 refused requests$/);
      assert.equal(relay.asked.length, 3 + 3 + 1 + 1 + 1 + 3, 'every request accounted for: 3 slates, 3 GIOs, 1 control slate, 1 control GIO, 1 switched read, 3 refusals');
      // The default is the switch ON: a verify() with no options asks for it (so a run that forgot to is not a green one).
      const relay2 = await serve({ games: slates(), answer: good });
      const dflt = await verify(relay2.base, { now: SELF_NOW });
      relay2.close();
      assert.ok('switched_read_exists' in dflt.checks && dflt.checks.switch_secret_present === false, 'the switch section is on by default');
    }
  }
  // An unreachable relay is a red with the reason recorded.
  const dead = await serve({ games: slates(), answer: good });
  const deadBase = dead.base;
  dead.close();
  const gone = await verify(deadBase, { now: SELF_NOW, withSwitch: false });
  assert.equal(gone.ok, false);
  assert.equal(gone.checks.gio_was_read, false);
  assert.ok(gone.slates.length > 0 && gone.slates.every((s) => typeof s.error === 'string'), 'a refused connection must be recorded on each slate read');
  // A throw is an artifact that says so, and it is red.
  const boom = crashed(new RangeError('x'), SELF_NOW);
  assert.equal(boom.ok, false);
  assert.equal(boom.error, 'RangeError: x');
  assert.equal(boom.checkedAt, SELF_NOW.toISOString());
  // The date arithmetic: month and year ends, and the ET day of an instant after ET midnight but before UTC midnight.
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(etDay(new Date('2026-12-16T03:30:00Z')), '2026-12-15');
  console.log(`v2-gio-soccer-live-verify self-test PASS (${cases.length} relay answers, the read budget, 1 unreachable relay; each of the ${READ_CHECKS.length} read checks, the control check, and the three run checks has a case that turns it red, and the exact set of red checks is asserted for every case; the switch section adds ${swCount} cases, a run with no bearer, the requests it sent to the letter, and the bearer's absence from the artifact)`);
}

async function main() {
  let out;
  try {
    out = await verify(RELAY, { switchSecret: switchSecretOf(process.env) });
  } catch (e) {
    out = crashed(e);
  }
  fs.mkdirSync('outbox', { recursive: true });
  const file = path.join('outbox', 'v2-gio-soccer-live-verify-latest.json');
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  for (const s of out.slates) console.log(`slate ${s.role} ${s.sport} ${s.date}: status=${s.status} finals=${s.count}${s.error ? ` error=${s.error}` : ''}`);
  for (const r of out.reads) {
    console.log(`gio ${r.sport} ${r.date} ${r.asked}: status=${r.status} bsd=${r.identity?.bsd} providerIds.bsd=${r.identity?.providerIds?.bsd} sources=${JSON.stringify(r.sources)} venue=${r.venue?.name} ok=${r.ok}`);
    if (!r.ok) console.log(`  failed: ${READ_CHECKS.filter((k) => r.checks[k] !== true).join(', ')}${r.error ? ` error=${r.error}` : ''}`);
  }
  if (out.switch?.read) {
    const r = out.switch.read;
    console.log(`switched ${r.sport} ${r.date} ${out.switch.asked}: status=${r.status} header=${r.switchHeader} cache-control=${r.cacheControl} sources=${JSON.stringify(r.sources)} venue=${r.venue?.name}, ${r.venue?.city} (city from ${r.venueGroup?.citySource}) ok=${r.ok}`);
    if (!r.ok) console.log(`  failed: ${SWITCH_CHECKS.filter((k) => r.checks[k] !== true).join(', ')}${r.error ? ` error=${r.error}` : ''}`);
  }
  for (const r of out.switch?.refusals ?? []) console.log(`refused (${r.kind}): status=${r.status} want=${r.want} cache-control=${r.cacheControl} ok=${r.ok}`);
  for (const r of out.controls) console.log(`control ${r.sport} ${r.date} ${r.asked}: status=${r.status} bsd=${r.identity?.bsd} ok=${r.ok}`);
  console.log(`coverage: ${out.coverage?.text ?? 'none: the script threw before it read'}`);
  console.log(`checks: ${JSON.stringify(out.checks)}${out.error ? ` error=${out.error}` : ''}`);
  console.log(`wrote ${file}; ${out.ok ? 'LIVE: a soccer game carries its BSD identity as designed, and the BSD venue fallback was read with ESPN left out' : 'NOT LIVE: the read does not match the design'}`);
  process.exit(out.ok ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--self-test')) await selfTest();
  else await main();
}
