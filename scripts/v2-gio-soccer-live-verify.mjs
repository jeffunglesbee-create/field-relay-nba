#!/usr/bin/env node
/**
 * v2-gio-soccer-live-verify.mjs — does the DEPLOYED relay build the GIO of a soccer game with its BSD identity, as designed?
 * docs/CC-CMD-2026-12-14-v2-gio-route.md §10 (Phase 3 of the source-resilience handoff, Rule 89: the artifact for "live-verified").
 *
 * What it reads, and how much (Rule 91: the coverage is printed beside the verdict, not left to the reader to infer):
 *   - GET /v2/games?sport=S&date=D for S in the five BSD-covered leagues (epl, laliga, seriea, bundesliga, ligue1) and D in the three ET days
 *     before today, newest first, until it holds three FINAL games that carry an ESPN event id (at most 15 slate reads: every league on every one of the three days).
 *   - GET /v2/gio?sport=S&date=D&event=<slate id> for those games (at most 3).
 *   - THE SWITCHED READ and its three refusals (above), when a stored-id game was read: 1 GIO read and 3 refused requests.
 *   - A CONTROL, read when a game is found: the first final game of eflone, efltwo, efltrophy or facup (V2_LEAGUES entries with a ball and no
 *     BSD league id) on the same three days (at most 6 slate reads, 1 GIO read). It must answer identity.bsd `not_applicable`.
 *   WHO IS UNAVAILABLE (2026-12-16): the relay asks BSD's lineups for every game with a stored id, whatever ESPN answered, and serves `context.suspensionsCount`, `context.unavailablePlayers` and, for
 *   injuries, BSD's list as the group's source. Every read is checked for it (lineups_asked_for_a_stored_id, unavailable_fields_coherent: the counts are recounted from the named list, the list is
 *   the injuries group's source, the lineup state is carried), and the two BSD checks above know that BSD is now asked for lineups on a game whose venue was not asked. BSD lists nobody for most finals
 *   (9 of 23 finals had an entry on 2026-12-16), so when the games read serve no list, the other finals of the slates already read are read too (at most 6 more GIO reads), until one does;
 *   `named_list_read_exists` is the check that a list was seen at least once, and the coverage line prints how many reads carried one and how many were extra.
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
export const GROUPS = ['identity', 'venue', 'broadcast', 'linescores', 'leaders', 'market', 'injuries', 'series', 'brief', 'scoreboard', 'team', 'probables', 'status', 'situation', 'scoring'];
// The live facts (step 2b): the four top-level blocks and the three groups that speak for them.
export const LIVE_BLOCKS = ['status', 'situation', 'scoring', 'scoreboard'];
export const LIVE_GROUPS = ['status', 'situation', 'scoring'];
const SITUATION_WORDS = ['downDistanceText', 'down', 'distance', 'isRedZone', 'lastPlay', 'outs', 'balls', 'strikes', 'onFirst', 'onSecond', 'onThird'];
// The scoreboard facts (CONTRACTS.md, "The scoreboard facts", 2026-12-23, step 2a): the groups that say where they came from, and each side's four.
export const BOARD_GROUPS = ['scoreboard', 'team', 'probables'];
export const SIDE_FACTS = ['shortName', 'rank', 'records', 'probable', 'teamLeaders'];
// The side field of ESPN's summary (team statistics, 2026-12-24): present on an ordinary read, null with ESPN left out, so never part of "the same game".
export const SUMMARY_SIDE_FACTS = ['statistics'];
// Where goals and cards can come from: ESPN's scoreboard, or BSD's incidents where the scoreboard gave none.
const SCORING_SOURCES = ['espn_scoreboard', 'bsd'];
export const STATES = ['ok', 'empty', 'unavailable', 'not_applicable', 'not_attempted'];
export const COVERED = ['epl', 'laliga', 'seriea', 'bundesliga', 'ligue1'];
export const CONTROL = ['eflone', 'efltwo', 'efltrophy', 'facup'];
export const BSD_ORIGINS = ['archive_stored', 'none', 'lookup_failed'];
export const LINEUP_REASONS = ['lineups_unavailable', 'event_mismatch', 'no_unavailable_players', 'no_entries'];
export const LINEUP_STATUS = /^(predicted|confirmed|status-absent|status-unrecognised:.+)$/;
export const BSD_REASONS = ['event_unavailable', 'event_mismatch', 'kickoff_mismatch', 'no_venue_id', 'venue_unavailable', 'venue_mismatch', 'venue_empty', 'unavailable'];
const DAYS_BACK = [1, 2, 3];
const MAX_GIO = 3;
const MAX_CONTROL_SLATES = 6;
const MAX_LIST_SEARCH = 6;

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
  'lineups_asked_for_a_stored_id',
  'unavailable_fields_coherent',
  'scoreboard_facts_coherent',
  'live_facts_coherent',
  'fetch_times',
];
export const CONTROL_CHECKS = ['status_is_200', 'schema_is_gio_v1', 'id_is_the_slate_id', 'bsd_not_applicable', 'unavailable_absent'];
export const RUN_CHECKS = ['gio_was_read', 'stored_id_read_exists', 'named_list_read_exists', 'every_control_read_ok', 'scoreboard_read_exists'];
// The switched read: every ordinary read check, and the ones only a read with ESPN's summary left out can be asked.
export const SWITCH_ONLY_CHECKS = [
  'switch_header_says_off', 'not_stored', 'summary_left_out', 'no_group_from_espn_summary', 'bsd_asked_and_answered', 'city_is_bsds', 'same_game_as_the_ordinary_read',
  'no_scoreboard_fact_with_espn_off',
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
// The self-test's fetch time, ten seconds before its answers' assembledAt.
const FETCHED = '2026-12-15T14:59:50.000Z';
const isCounts = (v) => isObj(v) && Number.isInteger(v.away) && v.away >= 0 && Number.isInteger(v.home) && v.home >= 0;

// The three injury fields of one GIO as ONE fact (relay CONTRACTS.md, "Who is unavailable", 2026-12-16): per-side counts of injured and suspended players and the named list are the SAME list counted,
// so they are recounted here, and a list from BSD is the injuries group's source, with the lineup state it was read in. Null on both sides, or all of it.
const isTextOrNull = (v) => v === null || (typeof v === 'string' && v !== '');
// Absent is null, never "" or 0; an `ok` group names espn_scoreboard and has its value beside it; any other group names no source and has nothing beside it.
export function scoreboardCoherent(g) {
  const groups = g.provenance?.groups;
  const sides = [g.competitors?.away, g.competitors?.home];
  if (!isObj(groups) || !isObj(g.context) || !sides.every(isObj)) return false;
  if (!sides.every((s) => SIDE_FACTS.every((k) => k in s))) return false;
  if (!sides.every((s) => isTextOrNull(s.shortName))) return false;
  if (!sides.every((s) => s.rank === null || (Number.isInteger(s.rank) && s.rank >= 1 && s.rank <= 25))) return false;
  if (!['round', 'note'].every((k) => k in g.context && isTextOrNull(g.context[k]))) return false;
  const team = sides.some((s) => s.shortName !== null || s.rank !== null || s.records !== null);
  const probables = sides.some((s) => s.probable !== null);
  const beside = { scoreboard: team || probables || g.context.round !== null || g.context.note !== null, team, probables };
  return BOARD_GROUPS.every((k) => {
    const x = groups[k];
    if (!isObj(x)) return false;
    if (x.state !== 'ok') return x.source === null && !beside[k];
    // The `scoreboard` group is the read itself: ok with no round, no note and no team fact is a read of an event that carried none.
    return x.source === 'espn_scoreboard' && (k === 'scoreboard' || beside[k]);
  });
}

// The live facts: nothing beside a scoreboard that was not read; a block and its group agree (ok with a value from espn_scoreboard, `empty` for goals and cards that are three
// empty lists, any other word with null beside it); absent is null, never ""; a side's leaders are one to three whole entries or null. Goals, cards and a shootout's totals have a
// second source: BSD's incidents, where the scoreboard gave none, and then the scoring group says `bsd` and BSD's source says it answered.
export function liveCoherent(g) {
  const groups = g.provenance?.groups;
  const sides = [g.competitors?.away, g.competitors?.home];
  if (!isObj(groups) || !sides.every(isObj) || !LIVE_GROUPS.every((k) => isObj(groups[k]))) return false;
  const fromBsd = groups.scoring.source === 'bsd';
  if (fromBsd && g.provenance.sources?.bsd !== 'ok') return false;
  if (!sides.every((s) => s.shootoutScore === null || Number.isInteger(s.shootoutScore))) return false;
  if (groups.scoreboard?.state !== 'ok') {
    if (LIVE_BLOCKS.some((k) => g[k] !== null && !(k === 'scoring' && fromBsd)) || sides.some((s) => s.teamLeaders !== null)) return false;
    if (!fromBsd && sides.some((s) => s.shootoutScore !== null)) return false;
  }
  const st = g.status;
  if (st !== null && !(isObj(st) && isTextOrNull(st.detail) && isTextOrNull(st.clock) && (st.period === null || Number.isInteger(st.period)) && Object.values(st).some((v) => v !== null))) return false;
  const sit = g.situation;
  if (sit !== null && !(isObj(sit) && Object.keys(sit).every((k) => SITUATION_WORDS.includes(k)) && Object.values(sit).some((v) => v !== null) && Object.values(sit).every((v) => v !== ''))) return false;
  const sc = g.scoring;
  if (sc !== null && !(isObj(sc) && Array.isArray(sc.goals) && Array.isArray(sc.redCards) && Array.isArray(sc.yellowCards))) return false;
  const beside = (x, has, from = ['espn_scoreboard']) => (has ? x.state === 'ok' && from.includes(x.source) : x.state !== 'ok' && x.state !== 'empty' && x.source === null);
  if (!beside(groups.status, st !== null) || !beside(groups.situation, sit !== null)) return false;
  const none = sc !== null && sc.goals.length + sc.redCards.length + sc.yellowCards.length === 0;
  if (none ? !(groups.scoring.state === 'empty' && SCORING_SOURCES.includes(groups.scoring.source)) : !beside(groups.scoring, sc !== null, SCORING_SOURCES)) return false;
  const board = g.scoreboard;
  if (board !== null && !(isObj(board) && isTextOrNull(board.series) && isTextOrNull(board.broadcast) && (board.indoor === null || typeof board.indoor === 'boolean')
    && (board.odds === null || isObj(board.odds)) && Object.values(board).some((v) => v !== null))) return false;
  const text = (v) => typeof v === 'string' && v !== '';
  return sides.every((s) => s.teamLeaders === null || (Array.isArray(s.teamLeaders) && s.teamLeaders.length >= 1 && s.teamLeaders.length <= 3
    && s.teamLeaders.every((l) => isObj(l) && isTextOrNull(l.category) && text(l.player) && text(l.displayValue) && ['season', 'game', null].includes(l.window))));
}

// The competitors without the scoreboard's facts: what an ESPN-off read must still give as the ordinary read did. Its scoreboard is left out, so those five are null there and not here.
const slateSides = (g) => JSON.stringify([g.competitors?.away, g.competitors?.home].map((s) => Object.fromEntries(Object.entries(s ?? {}).filter(([k]) => !SIDE_FACTS.includes(k) && !SUMMARY_SIDE_FACTS.includes(k) && k !== 'shootoutScore'))));

// Fetch times (CONTRACTS.md, "Fetch times", 2026-12-25): each of these groups has a time exactly where it names a source: ISO, not after the read was assembled (a minute of clock
// difference allowed: BSD's time is BSD's own clock), and not older than ten minutes (the longest cache this route asks for on these two sources is five).
export const TIMED_GROUPS = [...BOARD_GROUPS, ...LIVE_GROUPS];
const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const FETCH_SKEW_MS = 60000;
const FETCH_HORIZON_MS = 600000;
export function fetchTimesCoherent(g) {
  const groups = g.provenance?.groups;
  const at = Date.parse(g.provenance?.assembledAt);
  if (!isObj(groups) || !Number.isFinite(at)) return false;
  return TIMED_GROUPS.every((k) => {
    const x = groups[k];
    if (!isObj(x)) return false;
    if (x.source === null) return x.fetchedAt === null;
    if (!ISO_TIME.test(x.fetchedAt)) return false;
    const age = at - Date.parse(x.fetchedAt);
    if (age < -FETCH_SKEW_MS) return false;
    return age <= FETCH_HORIZON_MS;
  });
}

export function unavailableCoherent(g) {
  const c = g?.context;
  const grp = g?.provenance?.groups?.injuries;
  if (!isObj(c) || !isObj(grp)) return false;
  const sus = c.suspensionsCount;
  const list = c.unavailablePlayers;
  if ((sus === null) !== (list === null)) return false;
  if ('lineupStatus' in grp && !(typeof grp.lineupStatus === 'string' && LINEUP_STATUS.test(grp.lineupStatus))) return false;
  if ('lineupStatus' in grp !== 'beta' in grp) return false;
  if ('beta' in grp && grp.beta !== null && typeof grp.beta !== 'boolean') return false;
  if ('bsd' in grp && !LINEUP_REASONS.includes(grp.bsd)) return false;
  for (const k of ['uncounted', 'dropped']) if (k in grp && !(Number.isInteger(grp[k]) && grp[k] > 0)) return false;
  if (list === null) return grp.source !== 'bsd' && !('uncounted' in grp);
  if (!isObj(list) || !Array.isArray(list.away) || !Array.isArray(list.home) || !isCounts(sus) || !isCounts(c.injuriesCount)) return false;
  let total = 0;
  for (const side of ['away', 'home']) {
    for (const e of list[side]) {
      if (!isObj(e) || typeof e.name !== 'string' || e.name.trim() === '') return false;
      if (e.status !== null && typeof e.status !== 'string') return false;
      if (e.reason !== null && !(typeof e.reason === 'string' && e.reason.trim() !== '')) return false;
    }
    total += list[side].length;
    if (list[side].filter((e) => e.status === 'injured').length !== c.injuriesCount[side]) return false;
    if (list[side].filter((e) => e.status === 'suspended').length !== sus[side]) return false;
  }
  if (total === 0) return false;
  const uncounted = total - c.injuriesCount.away - c.injuriesCount.home - sus.away - sus.home;
  return uncounted === (grp.uncounted ?? 0) && grp.source === 'bsd' && grp.state === 'ok' && typeof grp.lineupStatus === 'string' && !('bsd' in grp);
}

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
  // BSD is asked only for a game with a stored id, and for such a game it is asked for the game's lineups (who is unavailable) whatever ESPN answered: its source says ok or unavailable. It is ok when a
  // value of its was used: the venue's city or name, or the list. It is unavailable when nothing was used: the lineups' reason is on the injuries group, and the venue's, when the venue was asked, on the venue group.
  const venue = groups?.venue ?? {};
  const inj = groups?.injuries ?? {};
  const venueFromBsd = venue.source === 'bsd' || venue.citySource === 'bsd';
  const venueReasonOk = !('bsd' in venue) || (BSD_REASONS.includes(venue.bsd) && !venueFromBsd);
  // BSD's venue documents are asked when the venue's name or city is still empty after ESPN, the slate and the archive row: a venue that is complete was not asked, and one that is not complete says what BSD gave
  // (a value of its own on the venue group) or why it gave none (a reason).
  const venueComplete = typeof g.venue?.name === 'string' && g.venue.name !== '' && typeof g.venue?.city === 'string' && g.venue.city !== '';
  const venueAccounted = venueComplete || venueFromBsd || BSD_REASONS.includes(venue.bsd);
  // Its incidents are a third use: the scoring group says `bsd` when its goals and cards were served.
  const scoringFromBsd = groups?.scoring?.source === 'bsd';
  c.bsd_source_follows_need = bsdAsked
    ? idn?.bsd === 'archive_stored' && venueReasonOk && venueAccounted && (
      (sources.bsd === 'ok' && (inj.source === 'bsd' || venueFromBsd || scoringFromBsd)) ||
      (sources.bsd === 'unavailable' && LINEUP_REASONS.includes(inj.bsd) && !venueFromBsd && inj.source !== 'bsd' && !scoringFromBsd))
    : groups !== null && !('bsd' in venue) && !venueFromBsd && !('bsd' in inj) && inj.source !== 'bsd' && !scoringFromBsd;
  // ESPN's summary answered with the venue's name and its city: nothing was left for BSD's venue documents, so they were not asked (a reason or a recorded conflict of BSD's on the venue group would say they were).
  c.bsd_not_asked_when_espn_answered = sources !== null && groups !== null && !(summaryOk && venue.source === 'espn_summary' && venue.citySource === 'espn_summary' && ('bsd' in venue || (isObj(venue.conflict) && 'bsd' in venue.conflict)));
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
  c.lineups_asked_for_a_stored_id = groups !== null && (idn?.bsd === 'archive_stored'
    ? bsdAsked && (inj.source === 'bsd' || LINEUP_REASONS.includes(inj.bsd))
    : !('bsd' in inj) && inj.source !== 'bsd');
  c.unavailable_fields_coherent = unavailableCoherent(g);
  c.scoreboard_facts_coherent = scoreboardCoherent(g);
  c.live_facts_coherent = liveCoherent(g);
  c.fetch_times = fetchTimesCoherent(g);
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
  // BSD's lineups are not asked for a league BSD does not cover: the three fields are null and the injuries group names no BSD.
  const ig = g.provenance?.groups?.injuries;
  c.unavailable_absent = isObj(g.context) && g.context.suspensionsCount === null && g.context.unavailablePlayers === null && isObj(ig) && !('bsd' in ig) && ig.source !== 'bsd';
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
  c.no_group_from_espn_summary = groups !== null && Object.values(groups).every((x) => isObj(x) && x.source !== 'espn_summary' && x.citySource !== 'espn_summary')
    && [g.competitors?.away, g.competitors?.home].every((s) => isObj(s) && SUMMARY_SIDE_FACTS.every((k) => s[k] === null));
  c.bsd_asked_and_answered = sources?.bsd === 'ok';
  c.city_is_bsds = typeof g.venue?.city === 'string' && g.venue.city.length > 0 && groups?.venue?.citySource === 'bsd';
  c.same_game_as_the_ordinary_read = isObj(ordinary) && g.id === ordinary.id && g.espnEventId === ordinary.espnEventId &&
    JSON.stringify(g.identity) === JSON.stringify(ordinary.identity) && slateSides(g) === slateSides(ordinary);
  // With ESPN left out the scoreboard is not read: no fact of it, and no group that says it was.
  // Goals, cards and a shootout's totals may still be there, from BSD's incidents, and only when the scoring group says so.
  const scoredByBsd = groups?.scoring?.source === 'bsd';
  const byBsd = (k) => k === 'scoring' && scoredByBsd;
  c.no_scoreboard_fact_with_espn_off = groups !== null && isObj(g.context)
    && g.context.round === null && g.context.note === null
    && BOARD_GROUPS.every((k) => isObj(groups[k]) && groups[k].state !== 'ok')
    && LIVE_BLOCKS.every((k) => g[k] === null || byBsd(k)) && LIVE_GROUPS.every((k) => isObj(groups[k]) && (!['ok', 'empty'].includes(groups[k].state) || byBsd(k)))
    && [g.competitors?.away, g.competitors?.home].every((s) => isObj(s) && SIDE_FACTS.every((k) => s[k] === null) && (scoredByBsd || s.shootoutScore === null));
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
    coverage: { coveredSlateReads: 0, controlSlateReads: 0, gioReads: 0, storedIdReads: 0, listReads: 0, listSearchReads: 0, boardReads: 0, controlReads: 0, refusalReads: 0, text: null },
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
  const spares = [];
  scan: for (const date of dates) {
    for (const sport of COVERED) {
      if (candidates.length >= MAX_GIO) break scan;
      const games = await readSlate(sport, date, 'covered');
      if (games.length > 0) {
        candidates.push({ sport, date, game: games[0] });
        for (const g of games.slice(1)) spares.push({ sport, date, game: g });
      }
    }
  }
  const ordinaryBodies = [];
  const readGame = async ({ sport, date, game }) => {
    const r = await getJson(`${base}/v2/gio?sport=${sport}&date=${date}&event=${encodeURIComponent(game.id)}`);
    ordinaryBodies.push(r.body);
    out.coverage.gioReads++;
    const checks = checkRead(game, r);
    const stored = r.body?.identity?.bsd === 'archive_stored';
    const listServed = isObj(r.body?.context?.unavailablePlayers);
    if (stored) out.coverage.storedIdReads++;
    if (stored && listServed) out.coverage.listReads++;
    // Team facts were read from the scoreboard: both sides have the short name it gives.
    const boardServed = r.body?.provenance?.groups?.team?.state === 'ok' && [r.body?.competitors?.away, r.body?.competitors?.home].every((s) => typeof s?.shortName === 'string') && typeof r.body?.status?.detail === 'string';
    if (boardServed) out.coverage.boardReads++;
    const rec = {
      sport, date, asked: game.id, status: r.status, cacheControl: r.cacheControl, error: r.error, storedId: stored, listServed, boardServed,
      identity: r.body?.identity ?? null, sources: r.body?.provenance?.sources ?? null, venueGroup: r.body?.provenance?.groups?.venue ?? null,
      injuriesGroup: r.body?.provenance?.groups?.injuries ?? null, venue: r.body?.venue ?? null,
      checks, ok: READ_CHECKS.every((k) => checks[k] === true),
    };
    out.reads.push(rec);
    return rec;
  };
  for (const cand of candidates) await readGame(cand);
  // BSD lists nobody for most finished games (9 of 23 finals had an entry on 2026-12-16), so the three games above may serve no list. The shape of a list is only checked on one that was served: when
  // a stored-id read carried none, the other finals of the slates already read are read too, one at a time, until one does or MAX_LIST_SEARCH of them have been (Rule 91: the count is printed).
  if (out.reads.some((r) => r.storedId) && !out.reads.some((r) => r.listServed)) {
    for (const cand of spares) {
      if (out.coverage.listSearchReads >= MAX_LIST_SEARCH) break;
      candidates.push(cand);
      out.coverage.listSearchReads++;
      const rec = await readGame(cand);
      if (rec.listServed) break;
    }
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
        identity: r.body?.identity ?? null, sources: r.body?.provenance?.sources ?? null, venueGroup: r.body?.provenance?.groups?.venue ?? null, injuriesGroup: r.body?.provenance?.groups?.injuries ?? null, venue: r.body?.venue ?? null,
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
    named_list_read_exists: out.reads.some((r) => r.listServed && r.ok),
    every_control_read_ok: out.controls.every((r) => r.ok),
    scoreboard_read_exists: out.reads.some((r) => r.boardServed && r.ok),
    ...Object.fromEntries(READ_CHECKS.map((k) => [`every_read_${k}`, out.reads.length > 0 && out.reads.every((r) => r.checks[k] === true)])),
    ...(out.switch ? {
      switch_secret_present: out.switch.secretPresent,
      switched_read_exists: out.switch.read !== null && out.switch.read.ok,
      ...Object.fromEntries(SWITCH_CHECKS.map((k) => [`switched_${k}`, out.switch.read !== null && out.switch.read.checks[k] === true])),
      ...Object.fromEntries(REFUSAL_CHECKS.map((k) => [`switch_refusals_${k}`, out.switch.refusals.length === REFUSALS.length && out.switch.refusals.every((x) => x.checks[k] === true)])),
    } : {}),
  };
  out.coverage.text = `read ${out.coverage.coveredSlateReads} covered slates and ${out.reads.length} GIOs of final games (${out.coverage.storedIdReads} with a stored BSD id, ${out.coverage.listReads} of those with a named unavailable list${out.coverage.listSearchReads > 0 ? `; ${out.coverage.listSearchReads} of the reads were extra, looking for one` : ''}; ${out.coverage.boardReads} with team facts from the scoreboard), ` +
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

// The GIO the relay gives for a soccer game. mode: stored (ESPN answered, stored id, BSD's venue not asked, BSD's lineups asked and listing players), fill (ESPN's summary down, stored id, BSD asked and gave the
// city, its lineups listing nobody), none (no stored id: BSD not asked at all), espnDown (ESPN's summary down, stored id, BSD asked and gave nothing: its venue reason is on the venue group and its lineups' on the
// injuries group), control (a league BSD does not cover). `lineups` says what BSD's lineups gave: list (a named list, both counts), nothing (the reason on the injuries group, null counts), none (not asked).
// `board`: whether ESPN's scoreboard was read for this answer (it is left out with the switch on).
function gioFor(game, mode, lineups = mode === 'stored' ? 'list' : mode === 'none' || mode === 'control' ? 'none' : 'nothing', board = true) {
  const down = mode === 'fill' || mode === 'espnDown';
  const sources = { slate: 'ok', context: 'ok', summary: down ? 'unavailable' : 'ok' };
  const venueGroup = down
    ? { state: 'ok', source: 'archive', citySource: mode === 'fill' ? 'bsd' : null }
    : { state: 'ok', source: 'espn_summary', citySource: 'espn_summary' };
  if (mode === 'fill') sources.bsd = 'ok';
  if (mode === 'espnDown') { sources.bsd = 'unavailable'; venueGroup.bsd = 'event_unavailable'; }
  // BSD's lineups, asked for every game with a stored id: a list makes BSD's source ok and the injuries group's source; nothing leaves the source as the venue made it and says why on the group.
  let injuries = { state: 'unavailable', source: null };
  let context = { brief: null, briefType: null, injuriesCount: null, suspensionsCount: null, unavailablePlayers: null, seasonSeriesSummary: null };
  if (lineups === 'list') {
    sources.bsd = 'ok';
    injuries = { state: 'ok', source: 'bsd', lineupStatus: 'confirmed', beta: false };
    context = {
      ...context, injuriesCount: { away: 1, home: 1 }, suspensionsCount: { away: 0, home: 1 },
      unavailablePlayers: { away: [{ name: 'A One', status: 'injured', reason: 'Knee' }], home: [{ name: 'H One', status: 'injured', reason: null }, { name: 'H Two', status: 'suspended', reason: 'Red card' }] },
    };
  } else if (lineups === 'nothing') {
    if (!('bsd' in sources)) sources.bsd = 'unavailable';
    injuries = mode === 'espnDown' ? { state: 'unavailable', source: null, bsd: 'lineups_unavailable' } : { state: 'unavailable', source: null, bsd: 'no_entries', lineupStatus: 'predicted', beta: true };
  }
  const bsd = mode === 'control' ? 'not_applicable' : mode === 'none' ? 'none' : 'archive_stored';
  const groups = {
    identity: { state: 'ok', source: 'slate' },
    venue: venueGroup,
    broadcast: { state: 'ok', source: 'slate' },
    linescores: { state: 'unavailable', source: null },
    leaders: { state: 'unavailable', source: null },
    market: down ? { state: 'unavailable', source: null } : { state: 'ok', source: 'espn_summary' },
    injuries,
    series: { state: 'unavailable', source: null },
    brief: { state: 'unavailable', source: null },
    scoreboard: board ? { state: 'ok', source: 'espn_scoreboard' } : { state: 'unavailable', source: null },
    team: board ? { state: 'ok', source: 'espn_scoreboard' } : { state: 'unavailable', source: null },
    probables: { state: 'unavailable', source: null },
    status: board ? { state: 'ok', source: 'espn_scoreboard' } : { state: 'unavailable', source: null },
    situation: board ? { state: 'not_applicable', source: null } : { state: 'unavailable', source: null },
    scoring: board ? { state: 'ok', source: 'espn_scoreboard' } : { state: 'unavailable', source: null },
  };
  for (const k of [...BOARD_GROUPS, ...LIVE_GROUPS]) groups[k] = { ...groups[k], fetchedAt: groups[k].source === null ? null : FETCHED };
  const side = (name, abbr, score) => ({
    name, abbr, score, linescores: null,
    statistics: down ? null : [{ name: 'possessionPct', label: 'Possession', value: '55' }],
    shortName: board ? name : null, rank: null, records: board ? { total: '5-2-1', home: null, road: null, conference: null } : null, probable: null, shootoutScore: null,
    teamLeaders: board ? [{ category: 'Goals', player: `${name} Scorer`, displayValue: '4', window: 'season' }] : null,
  });
  return {
    schema: 'field.gio.v1', id: game.id, archiveId: `X_${game.espnEventId}`, espnEventId: game.espnEventId,
    identity: { espn: 'slate', bsd, providerIds: { espn: game.espnEventId, nhle: null, bsd: bsd === 'archive_stored' ? '209675' : null } },
    sport: game.sport, league: game.league, state: 'final', start: game.start,
    venue: { name: 'Emirates Stadium', city: venueGroup.citySource ? 'London' : null, state: null, indoor: down ? null : false },
    broadcast: { streams: [{ label: 'USA Net' }], hasOta: false },
    competitors: { away: side('Away', 'AWY', 0), home: side('Home', 'HOM', 1) },
    status: board ? { detail: 'Full Time', clock: "90'", period: 2 } : null,
    situation: null,
    scoring: board ? { goals: [{ player: 'H One', clock: "12'", penalty: false, ownGoal: false }], redCards: [], yellowCards: [] } : null,
    scoreboard: board ? { series: null, odds: null, indoor: null, broadcast: 'USA Net' } : null,
    market: down ? null : { provider: 'DraftKings', details: 'HOM -150', overUnder: 2.5, moneyline: { away: 400, home: -150 }, impliedWinProb: { away: 0.2, home: 0.5 } },
    leaders: [],
    context: { ...context, round: null, note: null },
    provenance: { assembledAt: '2026-12-15T15:00:00.000Z', sources, groups },
  };
}

// Goals and cards from BSD's incidents, as the relay serves them when the scoreboard gave none: the scoring group names bsd, and BSD answered.
const GOAL = { player: 'H One', clock: "12'", penalty: false, ownGoal: false };
function fromBsd(x, scoring = { goals: [GOAL], redCards: [], yellowCards: [] }) {
  const entries = scoring.goals.length + scoring.redCards.length + scoring.yellowCards.length;
  x.scoring = scoring;
  x.provenance.groups.scoring = { state: entries ? 'ok' : 'empty', source: 'bsd', fetchedAt: FETCHED };
  x.provenance.sources.bsd = 'ok';
}
// Takes the live facts (step 2b) off a fixture answer, as an unread scoreboard leaves them.
function noLive(x) {
  for (const k of LIVE_BLOCKS) x[k] = null;
  for (const side of [x.competitors.away, x.competitors.home]) side.teamLeaders = null;
  for (const k of LIVE_GROUPS) x.provenance.groups[k] = { state: 'unavailable', source: null, fetchedAt: null };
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
        const body = (m, board = false) => gioFor(game, m, undefined, board);
        const with_ = (fn) => { const x = body('fill'); fn(x); return x; };
        const hdr = (cc, on) => ({ 'Content-Type': 'application/json', 'Cache-Control': cc, ...(on ? { 'X-FIELD-Espn-Switch': 'off' } : {}) });
        const [b, h] = {
          ignored: [body('stored', true), hdr('public, max-age=300', false)],
          cached: [body('fill'), hdr('public, max-age=300', true)],
          noheader: [body('fill'), hdr('no-store', false)],
          espnStill: [body('stored', true), hdr('no-store', true)],
          boardStill: [body('fill', true), hdr('no-store', true)],
          boardGroupOk: [with_((x) => { x.provenance.groups.scoreboard = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED }; }), hdr('no-store', true)],
          boardRound: [with_((x) => { x.context.round = 'Round of 16'; }), hdr('no-store', true)],
          boardNote: [with_((x) => { x.context.note = 'Cup Final'; }), hdr('no-store', true)],
          statsStill: [with_((x) => { x.competitors.home.statistics = [{ name: 'possessionPct', label: 'Possession', value: '55' }]; }), hdr('no-store', true)],
          boardRank: [with_((x) => { x.competitors.away.rank = 3; }), hdr('no-store', true)],
          liveBlock: [with_((x) => { x.status = { detail: 'Full Time', clock: null, period: null }; }), hdr('no-store', true)],
          liveGroup: [with_((x) => { x.provenance.groups.status = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED }; }), hdr('no-store', true)],
          bsdNotAsked: [body('espnDown'), hdr('no-store', true)],
          bsdGoals: [with_((x) => fromBsd(x)), hdr('no-store', true)],
          bsdShootout: [with_((x) => { fromBsd(x); x.competitors.away.shootoutScore = 4; x.competitors.home.shootoutScore = 5; }), hdr('no-store', true)],
          shootoutStill: [with_((x) => { x.competitors.home.shootoutScore = 5; }), hdr('no-store', true)],
          bsdGoalsAndStatus: [with_((x) => { fromBsd(x); x.status = { detail: 'Full Time', clock: null, period: null }; }), hdr('no-store', true)],
          boardGoals: [with_((x) => { x.scoring = { goals: [GOAL], redCards: [], yellowCards: [] }; x.provenance.groups.scoring = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED }; }), hdr('no-store', true)],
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
  // The same, over a relay whose lineups listed nobody for any game (the reason on the injuries group, no counts): the base for the cases about what an absent value looks like.
  const editNothing = (fn) => (g, sport, d) => {
    const x = CONTROL.includes(sport) ? structuredClone(good(g, sport, d)) : gioFor(g, 'stored', 'nothing');
    if (!CONTROL.includes(sport)) fn(x, g);
    return x;
  };
  // ONE covered game (the laliga one) answered differently, the rest as the relay gives them: a defect in one game must be caught on that game while the run still sees a good one.
  const lone = (fn, mode = 'stored', lineups) => (g, sport, d) => {
    if (sport !== 'laliga') return good(g, sport, d);
    const x = gioFor(g, mode, lineups);
    fn(x, g);
    return x;
  };
  const ALL_READ = READ_CHECKS.map((k) => `every_read_${k}`);
  const one = (k) => ['stored_id_read_exists', 'named_list_read_exists', 'scoreboard_read_exists', `every_read_${k}`];
  const cases = [
    { name: 'the relay after the deploy: three covered finals with a stored id, one control game', relay: { games: slates(), answer: good }, fails: [] },
    { name: 'a mix: one stored, one with no stored id, one where BSD filled the city', relay: { games: slates(), answer: (g, s) => gioFor(g, s === 'epl' ? 'stored' : s === 'laliga' ? 'none' : s === 'seriea' ? 'fill' : 'control') }, fails: [] },
    { name: 'a game whose ESPN summary was down and BSD was asked and refused: its reason is on the venue group', relay: { games: slates(), answer: (g, s) => gioFor(g, s === 'epl' ? 'espnDown' : CONTROL.includes(s) ? 'control' : 'stored') }, fails: [] },
    { name: 'the relay before the deploy: /v2/gio is the 403 catch-all', relay: { games: slates(), status: 403, answer: () => ({ ok: false, error: 'path-not-whitelisted' }) }, fails: ['stored_id_read_exists', 'named_list_read_exists', 'scoreboard_read_exists', 'every_control_read_ok', ...ALL_READ] },
    { name: 'no archive row stores a BSD id for any game read: the thing this phase built was never seen', relay: { games: slates(), answer: (g, s) => gioFor(g, CONTROL.includes(s) ? 'control' : 'none') }, fails: ['stored_id_read_exists', 'named_list_read_exists'] },
    { name: 'no final game in any covered league on the three days: nothing was read', relay: { games: {}, answer: good }, fails: ['gio_was_read', 'stored_id_read_exists', 'named_list_read_exists', 'scoreboard_read_exists', ...ALL_READ] },
    { name: 'single: a 200 body served under a 201', relay: { games: slates(), status: 201, answer: good }, fails: ['stored_id_read_exists', 'named_list_read_exists', 'scoreboard_read_exists', 'every_control_read_ok', 'every_read_status_is_200'] },
    { name: 'single: another schema', relay: { games: slates(), answer: edit((g) => { g.schema = 'field.gio.v2'; }) }, fails: one('schema_is_gio_v1') },
    { name: 'single: an id that is not the asked slate id', relay: { games: slates(), answer: edit((g) => { g.id = 'espn:1'; }) }, fails: one('id_is_the_slate_id') },
    { name: 'single: another ESPN event id', relay: { games: slates(), answer: edit((g) => { g.espnEventId = '999'; g.identity.providerIds.espn = '999'; }) }, fails: one('espn_id_matches_slate') },
    { name: 'single: a BSD origin the route does not have (BSD was asked and a list served for a game that is not stored)', relay: { games: slates(), answer: edit((g) => { g.identity.bsd = 'maybe'; g.identity.providerIds.bsd = null; }) }, fails: ['stored_id_read_exists', 'named_list_read_exists', 'scoreboard_read_exists', 'every_read_bsd_origin_named', 'every_read_bsd_source_follows_need', 'every_read_lineups_asked_for_a_stored_id'] },
    { name: 'single: a stored origin with no id', relay: { games: slates(), answer: edit((g) => { g.identity.providerIds.bsd = null; }) }, fails: one('bsd_id_agrees_with_origin') },
    { name: 'single: a stored origin with the id as a number', relay: { games: slates(), answer: edit((g) => { g.identity.providerIds.bsd = 209675; }) }, fails: one('bsd_id_agrees_with_origin') },
    { name: 'single: an id with no stored origin', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'none'); x.identity.providerIds.bsd = '209675'; return x; })() : good(g, s)) }, fails: ['every_read_bsd_id_agrees_with_origin'] },
    { name: 'single: BSD asked for a game with no stored id', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'none'); x.provenance.sources.summary = 'unavailable'; x.provenance.sources.bsd = 'unavailable'; x.provenance.groups.venue.bsd = 'event_unavailable'; x.provenance.groups.venue.source = 'archive'; x.provenance.groups.venue.citySource = null; x.provenance.groups.market = { state: 'unavailable', source: null }; x.market = null; x.venue.indoor = null; x.venue.city = null; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: BSD unavailable with no reason on the venue group', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'espnDown'); delete x.provenance.groups.venue.bsd; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: a BSD venue source with no BSD source reported', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'fill'); delete x.provenance.sources.bsd; return x; })() : good(g, s)) }, fails: ['every_read_lineups_asked_for_a_stored_id', 'every_read_bsd_source_follows_need'] },
    { name: 'single: BSD\'s venue asked though ESPN answered with the name and the city (a reason of its on the venue group)', relay: { games: slates(), answer: edit((g) => { g.provenance.groups.venue.bsd = 'venue_empty'; }) }, fails: one('bsd_not_asked_when_espn_answered') },
    { name: 'single: a provenance group is missing', relay: { games: slates(), answer: edit((g) => { delete g.provenance.groups.brief; }) }, fails: one('groups_complete') },
    { name: 'single: a group state outside the four', relay: { games: slates(), answer: edit((g) => { g.provenance.groups.series.state = 'missing'; }) }, fails: one('groups_complete') },
    { name: 'single: injuries counted 0 and 0 where the group is unavailable', relay: { games: slates(), answer: editNothing((g) => { g.context.injuriesCount = { away: 0, home: 0 }; }) }, fails: one('absent_is_null_not_zero') },
    { name: 'single: a market object where the group is unavailable', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'espnDown'); x.market = { provider: 'X' }; return x; })() : good(g, s)) }, fails: ['every_read_absent_is_null_not_zero'] },
    { name: 'single: indoor false where no summary was read', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'espnDown'); x.venue.indoor = false; return x; })() : good(g, s)) }, fails: ['every_read_absent_is_null_not_zero'] },
    { name: 'single: a leaders list where the group is unavailable', relay: { games: slates(), answer: edit((g) => { g.leaders = [{ name: 'X' }]; }) }, fails: one('absent_is_null_not_zero') },
    { name: 'single: a venue name with the venue group unavailable', relay: { games: slates(), answer: edit((g) => { g.provenance.groups.venue.state = 'unavailable'; }) }, fails: one('venue_has_a_named_source') },
    { name: 'single: a venue taken from ESPN with no ESPN summary', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'espnDown'); x.provenance.groups.venue.source = 'espn_summary'; return x; })() : good(g, s)) }, fails: ['every_read_venue_has_a_named_source'] },
    { name: 'single: a control game that says BSD applies', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? gioFor(g, 'stored') : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with a BSD source', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.provenance.sources.bsd = 'ok'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a stored origin with an id that is not numeric', relay: { games: slates(), answer: edit((g) => { g.identity.providerIds.bsd = 'abc'; }) }, fails: one('bsd_id_agrees_with_origin') },
    { name: 'single: BSD ok with a reason on the venue group', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'fill'); x.provenance.groups.venue.bsd = 'venue_empty'; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: a venue name from BSD with no BSD source reported', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'fill'); delete x.provenance.sources.bsd; x.provenance.groups.venue.source = 'bsd'; x.provenance.groups.venue.citySource = null; x.venue.city = null; return x; })() : good(g, s)) }, fails: ['every_read_lineups_asked_for_a_stored_id', 'every_read_bsd_source_follows_need', 'every_read_venue_has_a_named_source'] },
    { name: 'single: a BSD reason on the venue group with no BSD source reported', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'stored'); x.provenance.groups.venue.bsd = 'event_unavailable'; delete x.provenance.sources.bsd; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need', 'every_read_bsd_not_asked_when_espn_answered', 'every_read_lineups_asked_for_a_stored_id'] },
    { name: 'ESPN named the venue with no city and BSD gave the city (the shape of check row S8b): consistent', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'stored'); x.provenance.sources.bsd = 'ok'; x.provenance.groups.venue.citySource = 'bsd'; return x; })() : good(g, s)) }, fails: [] },
    { name: 'single: a venue group ok with no name', relay: { games: slates(), answer: edit((g) => { g.venue.name = null; }) }, fails: [...one('venue_has_a_named_source'), 'every_read_bsd_source_follows_need'] },
    { name: 'single: a linescore of 0 where the group is unavailable', relay: { games: slates(), answer: edit((g) => { g.competitors.away.linescores = [0]; }) }, fails: one('absent_is_null_not_zero') },
    { name: 'single: a control game with a BSD reason on its venue group', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.provenance.groups.venue.bsd = 'venue_empty'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with a BSD id', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.identity.providerIds.bsd = '209675'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with another schema', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.schema = 'field.gio.v2'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with an id that is not the asked one', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.id = 'espn:1'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: injuries ok with a count for one team only', relay: { games: slates(), answer: edit((g) => { g.context.injuriesCount = { away: 2 }; }) }, fails: [...one('absent_is_null_not_zero'), 'every_read_unavailable_fields_coherent'] },
    { name: 'injuries ok with a count for both teams from ESPN\'s summary, BSD\'s lineups having listed nobody: consistent (the reason and the lineup state stay on the group, no names and no suspensions)', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'stored', 'nothing'); x.provenance.groups.injuries = { state: 'ok', source: 'espn_summary', bsd: 'no_entries', lineupStatus: 'status-absent', beta: null }; x.context.injuriesCount = { away: 2, home: 0 }; return x; })() : good(g, s)) }, fails: [] },
    { name: 'no control game on the three days: the run is green and says the control check is vacuous', relay: { games: slates({ [`eflone|${D1}`]: [] }), answer: good }, fails: [] },
    // WHO IS UNAVAILABLE (2026-12-16). The relay asks BSD's lineups for every game with a stored id, whatever ESPN answered; each case below changes the answer for ONE game (the laliga one) and names the checks that must catch it.
    { name: 'a stored game whose lineups listed nobody and ESPN answered the venue: BSD unavailable, its reason on the injuries group and nothing on the venue group (the normal answer for most finals)', relay: { games: slates(), answer: lone(() => {}, 'stored', 'nothing') }, fails: [] },
    { name: 'a stored game whose lineups did not answer at all and whose ESPN summary was down: BSD unavailable twice, the venue\'s reason and the lineups\' reason each on its own group', relay: { games: slates(), answer: lone(() => {}, 'espnDown') }, fails: [] },
    { name: 'a list with an entry whose status is neither word: listed, counted in neither, noted as uncounted', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers.away.push({ name: 'A Two', status: 'doubtful', reason: null }); x.provenance.groups.injuries.uncounted = 1; }) }, fails: [] },
    { name: 'a list that dropped entries for want of a name and carries the lineup state BSD did not document', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.dropped = 2; x.provenance.groups.injuries.lineupStatus = 'status-unrecognised:partial'; }) }, fails: [] },
    { name: 'single: a stored id with no sign that BSD\'s lineups were asked (no BSD source, no group trace)', relay: { games: slates(), answer: lone(() => {}, 'stored', 'none') }, fails: ['every_read_lineups_asked_for_a_stored_id'] },
    { name: 'single: a list with no suspension counts', relay: { games: slates(), answer: lone((x) => { x.context.suspensionsCount = null; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: suspension counts and no list', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers = null; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: an injury count that is not the list\'s injured', relay: { games: slates(), answer: lone((x) => { x.context.injuriesCount.home = 2; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a suspension count that is not the list\'s suspended', relay: { games: slates(), answer: lone((x) => { x.context.suspensionsCount.home = 0; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a listed player with no name', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers.away[0].name = null; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a reason that is an empty text (a blank reason is null)', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers.away[0].reason = ' '; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a list under a group that names ESPN as its source', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.source = 'espn_summary'; }) }, fails: ['every_read_unavailable_fields_coherent', 'every_read_bsd_source_follows_need', 'every_read_lineups_asked_for_a_stored_id'] },
    { name: 'single: a list with no lineup state on its group', relay: { games: slates(), answer: lone((x) => { delete x.provenance.groups.injuries.lineupStatus; delete x.provenance.groups.injuries.beta; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a lineup state outside the four words', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.lineupStatus = 'probable'; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a lineup state with no beta beside it', relay: { games: slates(), answer: lone((x) => { delete x.provenance.groups.injuries.beta; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a beta that is not a boolean', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.beta = 'false'; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: an entry with a status that is neither word and no uncounted noted', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers.away.push({ name: 'A Two', status: 'doubtful', reason: null }); }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: an uncounted noted as zero', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.uncounted = 0; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: the reason BSD gave nothing beside a served list', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.bsd = 'no_entries'; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a list with no entry on either side served as zeros', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers = { away: [], home: [] }; x.context.injuriesCount = { away: 0, home: 0 }; x.context.suspensionsCount = { away: 0, home: 0 }; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a BSD reason outside the four on the injuries group', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.bsd = 'timeout'; }, 'stored', 'nothing') }, fails: ['every_read_unavailable_fields_coherent', 'every_read_bsd_source_follows_need', 'every_read_lineups_asked_for_a_stored_id'] },
    { name: 'single: BSD ok on a stored game where it gave nothing (no list, no venue value)', relay: { games: slates(), answer: lone((x) => { x.provenance.sources.bsd = 'ok'; }, 'stored', 'nothing') }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: BSD unavailable on a stored game whose list was served', relay: { games: slates(), answer: lone((x) => { x.provenance.sources.bsd = 'unavailable'; }) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: a list served for a game with no stored BSD id', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? (() => { const x = gioFor(g, 'none'); const l = gioFor(g, 'stored'); x.provenance.sources.bsd = 'ok'; x.provenance.groups.injuries = l.provenance.groups.injuries; x.context = l.context; return x; })() : good(g, s)) }, fails: ['every_read_bsd_source_follows_need', 'every_read_lineups_asked_for_a_stored_id'] },
    { name: 'single: a stored game whose venue is incomplete and BSD unavailable with no reason for the venue', relay: { games: slates(), answer: lone((x) => { delete x.provenance.groups.venue.bsd; }, 'espnDown') }, fails: ['every_read_bsd_source_follows_need'] },
    // THE SCOREBOARD FACTS (step 2a, 2026-12-23): each case makes one clause of scoreboard_facts_coherent the only thing that can name the defect. A case that leaves the
    // scoreboard unread also takes the live facts away (noLive), so that live_facts_coherent does not name it too.
    ...[
      ['a short name that is an empty text', (x) => { x.competitors.away.shortName = ''; }],
      ['a short name that is missing (the key is absent)', (x) => { delete x.competitors.away.shortName; }],
      ['a rank of 0', (x) => { x.competitors.away.rank = 0; }],
      ['a rank past 25', (x) => { x.competitors.home.rank = 26; }],
      ['a rank that is a text', (x) => { x.competitors.home.rank = '3'; }],
      ['no records key', (x) => { delete x.competitors.away.records; }],
      ['a scoreboard group that is not ok and only a round beside it', (x) => { noLive(x); for (const c of [x.competitors.away, x.competitors.home]) Object.assign(c, { shortName: null, records: null }); x.provenance.groups.scoreboard = { state: 'unavailable', source: null, fetchedAt: null }; x.provenance.groups.team = { state: 'unavailable', source: null, fetchedAt: null }; x.context.round = 'Round of 16'; }],
      ['no round key', (x) => { delete x.context.round; }],
      ['a note that is an empty text', (x) => { x.context.note = ''; }],
      ['a team group ok with no team fact beside it', (x) => { for (const c of [x.competitors.away, x.competitors.home]) Object.assign(c, { shortName: null, records: null }); }],
      ['a probables group ok with no probable beside it', (x) => { x.provenance.groups.probables = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED }; }],
      ['a probable beside a probables group that is not ok', (x) => { x.competitors.home.probable = { player: 'P', wins: null, losses: null, era: null }; }],
      ['a team group that is not ok with team facts beside it', (x) => { x.provenance.groups.team = { state: 'unavailable', source: null, fetchedAt: null }; }],
      ['a scoreboard group that is not ok with a value beside it', (x) => { noLive(x); x.provenance.groups.scoreboard = { state: 'unavailable', source: null, fetchedAt: null }; }],
      ['a scoreboard group that is not ok and only a note beside it', (x) => { noLive(x); for (const c of [x.competitors.away, x.competitors.home]) Object.assign(c, { shortName: null, records: null }); x.provenance.groups.scoreboard = { state: 'unavailable', source: null, fetchedAt: null }; x.provenance.groups.team = { state: 'unavailable', source: null, fetchedAt: null }; x.context.note = 'Cup Final'; }],
      ['a group that names another source', (x) => { x.provenance.groups.scoreboard.source = 'espn_summary'; }],
      ['a group that is not ok and still names a source', (x) => { x.provenance.groups.probables = { state: 'unavailable', source: 'espn_scoreboard', fetchedAt: FETCHED }; }],
    ].map(([name, fn]) => ({ name: `single: ${name}`, relay: { games: slates(), answer: lone(fn) }, fails: ['every_read_scoreboard_facts_coherent'] })),
    // THE LIVE FACTS (step 2b, 2026-12-23): each case makes one clause of live_facts_coherent the only thing that can name the defect.
    ...[
      ['no status key', (x) => { delete x.status; x.provenance.groups.status = { state: 'unavailable', source: null, fetchedAt: null }; }],
      ['a live fact beside a scoreboard that was not read', (x) => { for (const c of [x.competitors.away, x.competitors.home]) Object.assign(c, { shortName: null, records: null }); x.provenance.groups.scoreboard = { state: 'unavailable', source: null, fetchedAt: null }; x.provenance.groups.team = { state: 'unavailable', source: null, fetchedAt: null }; }],
      ['a status group ok with no status', (x) => { x.status = null; }],
      ['a status with an empty word', (x) => { x.status.detail = ''; }],
      ['a period that is a text', (x) => { x.status.period = '2'; }],
      ['a status with nothing in it', (x) => { x.status = { detail: null, clock: null, period: null }; }],
      ['a situation with a key no sport has', (x) => { x.situation = { possession: 'HOM' }; x.provenance.groups.situation = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED }; }],
      ['a situation with nothing in it', (x) => { x.situation = { lastPlay: null }; x.provenance.groups.situation = { state: 'ok', source: 'espn_scoreboard', fetchedAt: FETCHED }; }],
      ['a situation beside a group that is not ok', (x) => { x.situation = { lastPlay: 'A play' }; }],
      ['goals that are not a list', (x) => { x.scoring.goals = { length: 1 }; }],
      ['no goal and no card read as ok', (x) => { x.scoring = { goals: [], redCards: [] }; }],
      ['a goal read as empty', (x) => { x.provenance.groups.scoring = { state: 'empty', source: 'espn_scoreboard', fetchedAt: FETCHED }; }],
      ['goals beside a group that is not ok', (x) => { x.provenance.groups.scoring = { state: 'unavailable', source: null, fetchedAt: null }; }],
      ['a scoreboard block with nothing in it', (x) => { x.scoreboard = { series: null, odds: null, indoor: null, broadcast: null }; }],
      ['a roof mark that is a text', (x) => { x.scoreboard.indoor = 'no'; }],
      ['a broadcast that is an empty text', (x) => { x.scoreboard.broadcast = ''; }],
      ['leaders that are an empty list', (x) => { x.competitors.home.teamLeaders = []; }],
      ['four leaders', (x) => { const l = x.competitors.home.teamLeaders[0]; x.competitors.home.teamLeaders = [l, l, l, l]; }],
      ['a leader with no name', (x) => { x.competitors.away.teamLeaders[0].player = null; }],
      ['a leader with a window nobody uses', (x) => { x.competitors.away.teamLeaders[0].window = 'career'; }],
    ].map(([name, fn]) => ({ name: `single: ${name}`, relay: { games: slates(), answer: lone(fn) }, fails: ['every_read_live_facts_coherent'] })),
    ...[
      ['goals and a shootout from BSD beside a scoreboard that was not read', 'stored', undefined, false, (x) => { fromBsd(x); x.competitors.away.shootoutScore = 4; x.competitors.home.shootoutScore = 5; }, []],
      ['BSD gave the goals and nothing else it was asked for', 'stored', 'nothing', false, (x) => fromBsd(x), []],
      ['BSD shows neither a goal nor a card: empty', 'stored', undefined, false, (x) => fromBsd(x, { goals: [], redCards: [], yellowCards: [] }), []],
      ['a yellow card and nothing else, read as ok', 'stored', undefined, true, (x) => { x.scoring = { goals: [], redCards: [], yellowCards: [{ player: 'P' }] }; }, []],
      ['single: a yellow card read as empty', 'stored', undefined, true, (x) => { x.scoring = { goals: [], redCards: [], yellowCards: [{ player: 'P' }] }; x.provenance.groups.scoring = { state: 'empty', source: 'espn_scoreboard', fetchedAt: FETCHED }; }, ['every_read_live_facts_coherent']],
      ['single: no list of yellow cards', 'stored', undefined, true, (x) => { delete x.scoring.yellowCards; }, ['every_read_live_facts_coherent']],
      ['single: no shootout key on a side', 'stored', undefined, true, (x) => { delete x.competitors.away.shootoutScore; }, ['every_read_live_facts_coherent']],
      ['single: a shootout total that is a text', 'stored', undefined, true, (x) => { x.competitors.home.shootoutScore = '5'; }, ['every_read_live_facts_coherent']],
      ['single: a shootout total beside a scoreboard that was not read', 'stored', undefined, false, (x) => { x.competitors.home.shootoutScore = 5; }, ['every_read_live_facts_coherent']],
      ['single: goals said to be BSD\'s while sources.bsd says it did not answer', 'stored', 'nothing', false, (x) => { fromBsd(x); x.provenance.sources.bsd = 'unavailable'; }, ['every_read_bsd_source_follows_need', 'every_read_live_facts_coherent']],
      ['single: goals said to be BSD\'s on a game BSD was not asked about', 'none', undefined, false, (x) => { fromBsd(x); delete x.provenance.sources.bsd; }, ['every_read_bsd_source_follows_need', 'every_read_live_facts_coherent']],
    ].map(([name, mode, lineups, board, fn, fails]) => ({ name, relay: { games: slates(), answer: (g, s) => { if (s !== 'laliga') return good(g, s); const x = gioFor(g, mode, lineups, board); fn(x); return x; } }, fails })),
    // Fetch times (2026-12-25): each case makes one clause of fetch_times the only thing that can name the defect.
    ...[
      ['a group naming a source with no time', (x) => { x.provenance.groups.scoreboard.fetchedAt = null; }],
      ['a group naming no source with a time', (x) => { x.provenance.groups.probables.fetchedAt = FETCHED; }],
      ['no fetchedAt key', (x) => { delete x.provenance.groups.scoring.fetchedAt; }],
      ['a time that is not ISO', (x) => { x.provenance.groups.status.fetchedAt = 'Tue, 15 Dec 2026 14:59:50 GMT'; }],
      ['a time well after the read was assembled', (x) => { x.provenance.groups.team.fetchedAt = '2026-12-15T15:05:00.000Z'; }],
      ['a time older than any cache this route asks for', (x) => { x.provenance.groups.team.fetchedAt = '2026-12-15T14:00:00.000Z'; }],
    ].map(([name, fn]) => ({ name: `single: ${name}`, relay: { games: slates(), answer: lone(fn) }, fails: ['every_read_fetch_times'] })),
    { name: 'single: a scoreboard group missing', relay: { games: slates(), answer: lone((x) => { noLive(x); delete x.provenance.groups.scoreboard; }) }, fails: ['every_read_groups_complete', 'every_read_scoreboard_facts_coherent', 'every_read_fetch_times'] },
    { name: 'one game whose scoreboard was asked and not read: three groups unavailable and every field null, which is coherent', relay: { games: slates(), answer: (g, s) => (s === 'laliga' ? gioFor(g, 'stored', undefined, false) : good(g, s)) }, fails: [] },
    { name: 'no game\'s scoreboard was read: every answer is coherent and the thing this step built was never seen', relay: { games: slates(), answer: (g, s) => gioFor(g, CONTROL.includes(s) ? 'control' : 'stored', undefined, false) }, fails: ['scoreboard_read_exists'] },
    { name: 'single: only one side has a short name in every read: the facts are coherent and no read counts as having them', relay: { games: slates(), answer: (g, s) => { const x = good(g, s); x.competitors.home.shortName = null; return x; } }, fails: ['scoreboard_read_exists'] },
    { name: 'single: every read has the team facts and none has status words: coherent, and no read counts as having the facts', relay: { games: slates(), answer: (g, s) => { const x = good(g, s); x.status = null; x.provenance.groups.status = { state: 'unavailable', source: null, fetchedAt: null }; return x; } }, fails: ['scoreboard_read_exists'] },
    // CLOSING THE SURVIVORS of the first mutation run (2026-12-16): each case below makes one clause of the checks above the only thing that can name the defect.
    { name: 'single: a BSD reason outside the eight on a venue the slate gave (a venue complete from another source)', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.venue.source = 'slate'; x.provenance.groups.venue.citySource = 'slate'; x.provenance.groups.venue.bsd = 'timeout'; }) }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: BSD unavailable beside a venue NAME taken from BSD', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.venue.source = 'bsd'; x.provenance.groups.venue.citySource = null; x.venue.city = null; }, 'stored', 'nothing') }, fails: ['every_read_bsd_source_follows_need'] },
    { name: 'single: BSD unavailable beside a list that names BSD (a lineups reason AND a list)', relay: { games: slates(), answer: lone((x) => { x.provenance.sources.bsd = 'unavailable'; x.provenance.groups.injuries.bsd = 'no_entries'; }) }, fails: ['every_read_bsd_source_follows_need', 'every_read_unavailable_fields_coherent'] },
    { name: 'single: a venue reason of BSD\'s on a game BSD was not asked about', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.venue.bsd = 'event_unavailable'; }, 'none') }, fails: ['every_read_bsd_source_follows_need', 'every_read_bsd_not_asked_when_espn_answered'] },
    { name: 'single: a venue name from BSD on a game BSD was not asked about', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.venue.source = 'bsd'; x.provenance.groups.venue.citySource = null; x.venue.city = null; }, 'none') }, fails: ['every_read_bsd_source_follows_need', 'every_read_venue_has_a_named_source'] },
    { name: 'single: a lineups reason on a game BSD was not asked about', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.bsd = 'no_entries'; }, 'none') }, fails: ['every_read_bsd_source_follows_need', 'every_read_lineups_asked_for_a_stored_id'] },
    { name: 'single: injuries from BSD on a game BSD was not asked about', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.source = 'bsd'; }, 'none') }, fails: ['every_read_bsd_source_follows_need', 'every_read_lineups_asked_for_a_stored_id', 'every_read_unavailable_fields_coherent'] },
    { name: 'ESPN named the venue, BSD gave the city and named the venue differently: the conflict of BSD\'s stands beside ESPN\'s name (BSD was asked, so it is consistent)', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.venue.citySource = 'bsd'; x.provenance.groups.venue.conflict = { espn_summary: 'Emirates Stadium', bsd: 'Other Ground' }; }) }, fails: [] },
    { name: 'single: BSD\'s venue conflict on a venue ESPN answered whole (name and city)', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.venue.conflict = { espn_summary: 'Emirates Stadium', bsd: 'Other Ground' }; }) }, fails: ['every_read_bsd_not_asked_when_espn_answered'] },
    { name: 'single: neither suspension counts nor a list on a relay from before this deploy (the keys are absent)', relay: { games: slates(), answer: lone((x) => { delete x.context.suspensionsCount; delete x.context.unavailablePlayers; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a list served with no suspension key at all', relay: { games: slates(), answer: lone((x) => { delete x.context.suspensionsCount; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: no context object at all', relay: { games: slates(), answer: lone((x) => { delete x.context; }) }, fails: ['every_read_unavailable_fields_coherent', 'every_read_absent_is_null_not_zero', 'every_read_scoreboard_facts_coherent'] },
    { name: 'single: the injuries group is missing', relay: { games: slates(), answer: lone((x) => { delete x.provenance.groups.injuries; }) }, fails: ['every_read_groups_complete', 'every_read_absent_is_null_not_zero', 'every_read_lineups_asked_for_a_stored_id', 'every_read_bsd_source_follows_need', 'every_read_unavailable_fields_coherent'] },
    { name: 'single: suspension counts served and no list (an ESPN-ranked game)', relay: { games: slates(), answer: lone((x) => { x.context.suspensionsCount = { away: 0, home: 0 }; }, 'stored', 'nothing') }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: no list and the injuries group names BSD as its source', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.source = 'bsd'; }, 'stored', 'nothing') }, fails: ['every_read_bsd_source_follows_need', 'every_read_unavailable_fields_coherent'] },
    { name: 'single: no list and an uncounted noted on the group', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.uncounted = 1; }, 'stored', 'nothing') }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a list that is a text', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers = 'none'; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a team\'s side of the list that is null', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers.away = null; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a list served with no injury counts', relay: { games: slates(), answer: lone((x) => { x.context.injuriesCount = null; }) }, fails: ['every_read_absent_is_null_not_zero', 'every_read_unavailable_fields_coherent'] },
    { name: 'single: a listed player whose name is blank', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers.away[0].name = ' '; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a status that is a number (counted in neither, noted as uncounted)', relay: { games: slates(), answer: lone((x) => { x.context.unavailablePlayers.away.push({ name: 'A Two', status: 5, reason: null }); x.provenance.groups.injuries.uncounted = 1; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: an injured player left out of the injury count and noted as uncounted instead', relay: { games: slates(), answer: lone((x) => { x.context.injuriesCount.home = 0; x.provenance.groups.injuries.uncounted = 1; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a suspended player left out of the suspension count and noted as uncounted instead', relay: { games: slates(), answer: lone((x) => { x.context.suspensionsCount.home = 0; x.provenance.groups.injuries.uncounted = 1; }) }, fails: ['every_read_unavailable_fields_coherent'] },
    { name: 'single: a list under an injuries group that is not ok', relay: { games: slates(), answer: lone((x) => { x.provenance.groups.injuries.state = 'unavailable'; }) }, fails: ['every_read_absent_is_null_not_zero', 'every_read_unavailable_fields_coherent'] },
    { name: 'single: a control game whose injuries group is missing', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); delete x.provenance.groups.injuries; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with suspension counts', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.context.suspensionsCount = { away: 0, home: 0 }; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game with a named list', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.context.unavailablePlayers = { away: [], home: [] }; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game whose injuries group names BSD', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.provenance.groups.injuries.bsd = 'no_entries'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
    { name: 'single: a control game whose injuries come from BSD', relay: { games: slates(), answer: (g, s) => (CONTROL.includes(s) ? (() => { const x = gioFor(g, 'control'); x.provenance.groups.injuries.source = 'bsd'; return x; })() : good(g, s)) }, fails: ['every_control_read_ok'] },
  ];
  for (const c of cases) {
    const relay = await serve(c.relay);
    const got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    const failed = Object.entries(got.checks).filter(([, v]) => v !== true).map(([k]) => k).sort();
    assert.deepEqual(failed, [...c.fails].sort(), `${c.name}: failed ${JSON.stringify(failed)}, wanted ${JSON.stringify([...c.fails].sort())}`);
    assert.equal(got.ok, c.fails.length === 0, `${c.name}: ok was ${got.ok}`);
  }
  // The read budget. Games in every covered league on every day: three GIOs and no more, one slate read per league and day at most; the control is one slate read when its first sport has a game.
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
    assert.match(got.coverage.text, /read 3 covered slates and 3 GIOs of final games \(3 with a stored BSD id, 3 of those with a named unavailable list; 3 with team facts from the scoreboard\), 1 control slates and 1 control GIOs; the switch was not asked for$/);
    // Covered games but no control game anywhere: the control reads six slates and stops.
    const noControl = await serve({ games: { [`epl|${D1}`]: [mkGame('epl', 50)], [`laliga|${D1}`]: [mkGame('laliga', 51)], [`seriea|${D1}`]: [mkGame('seriea', 52)] }, answer: good });
    const gotNoControl = await verify(noControl.base, { now: SELF_NOW, withSwitch: false });
    noControl.close();
    assert.equal(gotNoControl.coverage.controlSlateReads, 6, 'the control reads six slates and stops');
    assert.equal(gotNoControl.coverage.controlReads, 0);
    // Games only on the third day, in the last league: the fifteenth and last slate read. Every day of the window is reachable (2026-12-24: two empty days left the only games unread).
    const few = { [`ligue1|2026-12-12`]: [mkGame('ligue1', 30)] };
    const relay2 = await serve({ games: few, answer: good });
    const got2 = await verify(relay2.base, { now: SELF_NOW, withSwitch: false });
    relay2.close();
    assert.equal(got2.coverage.coveredSlateReads, 15, 'three days of five leagues are read when the games are at the end of the window');
    assert.equal(got2.reads.length, 1, 'the game of the third day is read');
    // A game still in play or not started is not a candidate.
    const live = await serve({ games: { [`epl|${D1}`]: [mkGame('epl', 40, 'live'), mkGame('epl', 41, 'pre'), { ...mkGame('epl', 42), espnEventId: undefined }] }, answer: good });
    const got3 = await verify(live.base, { now: SELF_NOW, withSwitch: false });
    live.close();
    assert.equal(got3.reads.length, 0, 'only final games with an ESPN event id are read');
  }
  // The search for a game that carries a list. BSD lists nobody for most finals, so when the games read serve none the verifier reads the other finals of the slates it already holds, one at a time,
  // and stops at the first that does or after MAX_LIST_SEARCH of them. Spares are on the epl slate: ids espn:401811 .. espn:4018NN.
  {
    const spareSlates = (n) => ({ ...slates(), [`epl|${D1}`]: [mkGame('epl', 1), ...Array.from({ length: n }, (_, i) => mkGame('epl', 11 + i))] });
    const nothing = (g, s) => (CONTROL.includes(s) ? gioFor(g, 'control') : gioFor(g, 'stored', 'nothing'));
    const red = (got) => Object.entries(got.checks).filter(([, v]) => v !== true).map(([k]) => k).sort();
    // 1. no game served a list and there are two spares: both are read, nothing is found, and the run says so (and does not say it was green)
    let relay = await serve({ games: spareSlates(2), answer: nothing });
    let got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.deepEqual(red(got), ['named_list_read_exists']);
    assert.equal(got.coverage.listSearchReads, 2); assert.equal(got.reads.length, 5); assert.equal(got.coverage.listReads, 0);
    assert.match(got.coverage.text, /\(5 with a stored BSD id, 0 of those with a named unavailable list; 2 of the reads were extra, looking for one; 5 with team facts from the scoreboard\)/);
    // 2. the first spare serves one: the search stops there, the run is green, and the list was checked on a read of its own
    relay = await serve({ games: spareSlates(3), answer: (g, s) => (g.id === 'espn:401811' ? gioFor(g, 'stored') : nothing(g, s)) });
    got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.deepEqual(red(got), []);
    assert.equal(got.coverage.listSearchReads, 1); assert.equal(got.reads.length, 4); assert.equal(got.coverage.listReads, 1);
    assert.equal(got.reads[3].asked, 'espn:401811'); assert.equal(got.reads[3].listServed, true);
    // 3. a list that is wrong on the spare game is still caught (the extra read is a read like any other)
    relay = await serve({ games: spareSlates(3), answer: (g, s) => (g.id === 'espn:401811' ? (() => { const x = gioFor(g, 'stored'); x.context.injuriesCount.home = 5; return x; })() : nothing(g, s)) });
    got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.deepEqual(red(got), ['every_read_unavailable_fields_coherent', 'named_list_read_exists', 'stored_id_read_exists'].sort().filter((k) => k !== 'stored_id_read_exists'));
    // 4. the search is bounded: eight spares and no list ever, six are read
    relay = await serve({ games: spareSlates(8), answer: nothing });
    got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.equal(got.coverage.listSearchReads, MAX_LIST_SEARCH); assert.equal(got.reads.length, 3 + MAX_LIST_SEARCH);
    // 5. nothing is searched when the games read are not stored-id games (no list can come of them), or when one already served a list
    relay = await serve({ games: spareSlates(4), answer: (g, s) => (CONTROL.includes(s) ? gioFor(g, 'control') : gioFor(g, 'none')) });
    got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.equal(got.coverage.listSearchReads, 0); assert.equal(got.reads.length, 3);
    relay = await serve({ games: spareSlates(4), answer: good });
    got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.equal(got.coverage.listSearchReads, 0); assert.equal(got.reads.length, 3);
    // 6. a search read can be the one that is switched: the three ordinary reads are stored-id reads that failed a check (another schema), the spare's was whole (the candidates and the bodies stay in step)
    relay = await serve({ games: spareSlates(3), answer: (g, s) => (g.id === 'espn:401811' ? gioFor(g, 'stored') : CONTROL.includes(s) ? gioFor(g, 'control') : (() => { const x = gioFor(g, 'stored', 'nothing'); x.schema = 'field.gio.v2'; return x; })()) });
    got = await verify(relay.base, { now: SELF_NOW, switchSecret: SELF_SECRET });
    relay.close();
    assert.equal(got.switch.asked, 'espn:401811', `the switched game was ${got.switch.asked}`);
    // 7. a group that NAMES BSD with no list in the body is not a list: the search goes on (the first game's group says BSD, nobody is listed, two spares are read)
    relay = await serve({ games: spareSlates(2), answer: (g, s) => { const x = nothing(g, s); if (g.id === 'espn:40181') x.provenance.groups.injuries.source = 'bsd'; return x; } });
    got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.equal(got.reads[0].asked, 'espn:40181'); assert.equal(got.reads[0].listServed, false);
    assert.equal(got.coverage.listSearchReads, 2); assert.equal(got.reads.length, 5); assert.equal(got.coverage.listReads, 0);
    // 8. a list on a game with no stored id is a list and is not a stored-id list read (it is not counted, and it does not end the search either)
    relay = await serve({ games: spareSlates(2), answer: (g, s) => { if (CONTROL.includes(s)) return gioFor(g, 'control'); const x = gioFor(g, 'none'); const l = gioFor(g, 'stored'); x.provenance.sources.bsd = 'ok'; x.provenance.groups.injuries = l.provenance.groups.injuries; x.context = l.context; return x; } });
    got = await verify(relay.base, { now: SELF_NOW, withSwitch: false });
    relay.close();
    assert.equal(got.coverage.storedIdReads, 0); assert.equal(got.coverage.listReads, 0); assert.equal(got.reads.every((r) => r.listServed), true);
  }
  // The switched read and its refusals (withSwitch on, the default). The server plays the route: `?_espn=` answers per `switchMode`, and every wrong mode is caught by exactly the keys named.
  {
    const SW = (...ks) => ks.map((k) => `switched_${k}`);
    const RF = (...ks) => ks.map((k) => `switch_refusals_${k}`);
    const withSw = (switchMode, fails, name, answer = good, secret = SELF_SECRET) => ({ name, relay: { games: slates(), answer, switchMode }, fails, secret });
    const swCases = [
      withSw('good', [], 'the route after the deploy: the switch answers 200 with ESPN left out, BSD asked and answered, no-store and the header; the three refusals are refused'),
      withSw('ignored', ['switched_read_exists', ...SW('switch_header_says_off', 'not_stored', 'summary_left_out', 'no_group_from_espn_summary', 'city_is_bsds', 'no_scoreboard_fact_with_espn_off')], 'single: the switch is ignored (an ordinary object, no header, cacheable)'),
      withSw('cached', ['switched_read_exists', ...SW('not_stored')], 'single: a switched read that is cacheable'),
      withSw('noheader', ['switched_read_exists', ...SW('switch_header_says_off')], 'single: a switched read with no header saying the switch took'),
      withSw('boardStill', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off')], 'single: the scoreboard is still read with the switch on'),
      withSw('boardGroupOk', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off')], 'single: a scoreboard group says ok with the switch on'),
      withSw('boardRound', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off', 'scoreboard_facts_coherent')], 'single: a round served with the switch on'),
      withSw('boardNote', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off', 'scoreboard_facts_coherent')], 'single: a note served with the switch on'),
      withSw('boardRank', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off', 'scoreboard_facts_coherent')], 'single: a rank served with the switch on'),
      withSw('liveBlock', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off', 'live_facts_coherent')], 'single: a status served with the switch on'),
      withSw('liveGroup', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off', 'live_facts_coherent')], 'single: a status group ok with the switch on'),
      withSw('espnStill', ['switched_read_exists', ...SW('summary_left_out', 'no_group_from_espn_summary', 'city_is_bsds', 'no_scoreboard_fact_with_espn_off')], 'single: ESPN\'s summary still in the object though the header says the switch took'),
      withSw('statsStill', ['switched_read_exists', ...SW('no_group_from_espn_summary')], 'single: a team figure of ESPN\'s summary served with the switch on'),
      withSw('bsdNotAsked', ['switched_read_exists', ...SW('bsd_asked_and_answered', 'city_is_bsds')], 'single: ESPN left out and BSD asked but not answered (its reason on the venue group): the fallback was not read'),
      withSw('bsdGoals', [], 'ESPN left out and the goals are BSD\'s, the scoring group naming it: the fallback for goals and cards'),
      withSw('bsdShootout', [], 'ESPN left out, a shootout\'s totals from BSD beside its goals: not a difference from the ordinary read'),
      withSw('shootoutStill', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off', 'live_facts_coherent')], 'single: a shootout total served with the switch on and no BSD goals'),
      withSw('bsdGoalsAndStatus', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off', 'live_facts_coherent')], 'single: a status served beside BSD\'s goals with the switch on'),
      withSw('boardGoals', ['switched_read_exists', ...SW('no_scoreboard_fact_with_espn_off', 'live_facts_coherent')], 'single: goals credited to the scoreboard with the switch on'),
      withSw('otherGame', ['switched_read_exists', ...SW('same_game_as_the_ordinary_read')], 'single: a switched read of a game that is not the one the ordinary read gave'),
      withSw('otherIdentity', ['switched_read_exists', ...SW('same_game_as_the_ordinary_read')], 'single: a switched read whose BSD id is not the one the ordinary read gave'),
      withSw('espnCity', ['switched_read_exists', ...SW('no_group_from_espn_summary', 'city_is_bsds', 'bsd_source_follows_need')], 'single: the venue city credited to ESPN\'s summary in a read that left it out'),
      withSw('bsdNoCity', ['switched_read_exists', ...SW('city_is_bsds')], 'single: the venue group says the city is BSD\'s and the object has none'),
      withSw('open', RF('status_as_designed', 'is_an_error_not_a_gio', 'no_switch_header'), 'single: the gate lets any caller through (no bearer and a wrong one get the switched object)'),
      withSw('noValueCheck', RF('status_as_designed', 'is_an_error_not_a_gio', 'no_switch_header'), 'single: a value other than off is read as off'),
      withSw('refusalCached', RF('not_stored'), 'single: the refusals are cacheable'),
      withSw('refusalStatus', RF('status_as_designed'), 'single: an unauthorized switch answered 403 instead of 401'),
      { ...withSw('good', ['stored_id_read_exists', 'named_list_read_exists', ...SWITCH_RUN_CHECKS.filter((k) => k !== 'switch_secret_present')], 'no game with a stored BSD id was read: there is nothing to switch, and every switch check says so', (g, s) => gioFor(g, CONTROL.includes(s) ? 'control' : 'none')) },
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
  console.log(`v2-gio-soccer-live-verify self-test PASS (${cases.length} relay answers, the read budget, 1 unreachable relay; each of the ${READ_CHECKS.length} read checks, the ${CONTROL_CHECKS.length} control checks, and the ${RUN_CHECKS.length} run checks has a case that turns it red, and the exact set of red checks is asserted for every case; the switch section adds ${swCount} cases, a run with no bearer, the requests it sent to the letter, and the bearer's absence from the artifact)`);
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
    console.log(`gio ${r.sport} ${r.date} ${r.asked}: status=${r.status} bsd=${r.identity?.bsd} providerIds.bsd=${r.identity?.providerIds?.bsd} sources=${JSON.stringify(r.sources)} venue=${r.venue?.name} injuries=${JSON.stringify(r.injuriesGroup)} list=${r.listServed} ok=${r.ok}`);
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
