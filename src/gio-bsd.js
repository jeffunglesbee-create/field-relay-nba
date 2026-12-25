/**
 * gio-bsd.js — what BSD (sports.bzzoiro.com) says about a soccer game, in the GIO's field shapes: the venue when ESPN did not say it, and who is unavailable.
 *
 * Source, the venue: two documents per game, `GET /api/v2/events/{bsd_event_id}/` (its `venue_id`, `event_date`, `id`) and `GET /api/v2/venues/{venue_id}/` (`name`, `city`). The field paths and
 * values were read from real bodies on 2026-12-15 (outbox/fixture-bsd-gio-20261215T221456Z.json: 8 soccer games asked by the id the archive stored, plus one not-started event). Only the
 * fields found there are read. BSD carries no venue state, no surface or roof flag and no market, and this module does not invent them.
 *
 * Source, who is unavailable (2026-12-16, owner: "We need injuries and suspensions per side. We need suspensionscount. I'll need the player names and free-text reasons"): one document per game,
 * `GET /api/v2/events/{bsd_event_id}/lineups/`, whose `unavailable_players.{home,away}[]` entries carry `id, name, short_name, status, reason` (128 entries of 52 events read 2026-12-16,
 * outbox/bsd-unavailable-values-20261216T172156Z.json: `status` exactly `injured` 124 and `suspended` 4, every entry the same five keys). `status` is counted by its exact word; `reason` is BSD's
 * own free text and is served as sent. `lineup_status` and `beta` come with the same document and are carried, never dropped and never defaulted (docs/CC-CMD-2026-10-10-bsd-predicted-lineups.md,
 * Rule 99: a missing status is neither predicted nor confirmed). It is the same document the relay's /bsd/events/:id/lineups route forwards, read here for the GIO's three fields only.
 *
 * What BSD never does here:
 *   - choose the game. The id is the one the ARCHIVE stored (src/bsd-game-join.js wrote it, by home AND away in the same orientation, kickoff-gated); this route does not join on names.
 *     It re-checks the two things the detail body can say about it, cheaply: the id answered is the id asked, and the kickoff is within BSD_KICKOFF_REFUSE_MINUTES (the join's own
 *     constant) of the game's start. A body that fails either is not used and says why.
 *   - overwrite. A BSD value fills a field ESPN (or the slate, or the archive) left empty. The assembler ranks it last and records what BSD said when it differs.
 *   - run when ESPN answered. bsdVenueNeeded says whether any field BSD can fill is empty; when ESPN's summary has the venue's name and city there is no BSD call at all.
 *
 * Cost (Rule 78): at most two upstream calls per game per 300 s for the venue (the event, then the venue it names) and one for the lineups per 120 s (predicted) or 3600 s (confirmed), the
 * horizons the lineups route uses; a lineup with no status, an unknown status or a body about another game is not stored. All through the edge cache under the explicit keys the relay's other BSD
 * readers use (caches.default, fetchBsdEventsForDay), 4 s timeout each. BSD sends no rate-limit headers (outbox/bsd-request-budget-latest.json: NO-HEADER; the documented ceiling is 10 requests per
 * second per IP and 7,500 a day on the free tier), so the call count is the only guard there is. A venue's name does not change inside 300 s, and neither does the id of the event's venue,
 * so live and final games share one TTL; the data the GIO reads from BSD is not the data that moves during a match.
 */

import { BSD_KICKOFF_REFUSE_MINUTES } from './bsd-game-join.js';
import { fetchedAtOf } from './game-facts.js';

export const BSD_BASE = 'https://sports.bzzoiro.com';
export const BSD_TTL_SECONDS = 300;
export const BSD_TIMEOUT_MS = 4000;

const text = v => (typeof v === 'string' && v.trim() ? v.trim() : null);
const present = v => v !== null && v !== undefined && v !== '';

/**
 * Whether BSD has anything to fill: a venue name or city that no other source supplied. Pure.
 * ESPN's summary is the preferred source for both; the slate and the archive row can supply the name but never the city.
 */
export function bsdVenueNeeded({ espnVenue = null, slateVenue = null, archiveVenue = null } = {}) {
  const haveName = present(espnVenue?.fullName) || present(slateVenue) || present(archiveVenue);
  const haveCity = present(espnVenue?.address?.city);
  return !(haveName && haveCity);
}

const minutesApart = (a, b) => {
  const x = Date.parse(a);
  const y = Date.parse(b);
  return Number.isNaN(x) || Number.isNaN(y) ? null : Math.abs(x - y) / 60000;
};

/**
 * Pure: BSD's event detail and venue bodies to the GIO's venue fields.
 * @returns {{ venue: {name: string|null, city: string|null}|null, reason: string|null, kickoff: 'ok'|'unjudged'|null }}
 *   reason is null when a venue was read, else one of: event_unavailable, event_mismatch, kickoff_mismatch, no_venue_id, venue_unavailable, venue_mismatch, venue_empty.
 */
export function extractBsdVenue({ detail = null, venue = null, bsdEventId, expectedStart = null } = {}) {
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(detail)) return { venue: null, reason: 'event_unavailable', kickoff: null };
  if (String(detail.id) !== String(bsdEventId)) return { venue: null, reason: 'event_mismatch', kickoff: null };
  const gap = expectedStart ? minutesApart(expectedStart, detail.event_date) : null;
  if (gap !== null && gap > BSD_KICKOFF_REFUSE_MINUTES) return { venue: null, reason: 'kickoff_mismatch', kickoff: null };
  const kickoff = gap === null ? 'unjudged' : 'ok';
  const venueId = detail.venue_id;
  if (venueId === null || venueId === undefined || venueId === '') return { venue: null, reason: 'no_venue_id', kickoff };
  if (!isObj(venue)) return { venue: null, reason: 'venue_unavailable', kickoff };
  if (String(venue.id) !== String(venueId)) return { venue: null, reason: 'venue_mismatch', kickoff };
  const name = text(venue.name);
  const city = text(venue.city);
  if (name === null && city === null) return { venue: null, reason: 'venue_empty', kickoff };
  return { venue: { name, city }, reason: null, kickoff };
}

// One document through the edge cache. A hit costs no upstream call. A failure of any kind is null, and nothing here throws: BSD never fails a GIO.
// `ttl` is the seconds the answer may be stored for (a number, or a function of the parsed body), 0 for not at all.
// `seen`, when given, receives the time BSD's answer left BSD (fetchedAtOf). The stored copy carries it in X-Fetched-At, because the Cache API's own headers on a hit were not measured.
async function getJson({ fetchFn, cache, url, headers, cost, ttl = BSD_TTL_SECONDS, seen = null }) {
  const key = new Request(url);
  try {
    const hit = cache ? await cache.match(key) : null;
    if (hit) {
      cost.cacheHits++;
      if (seen) seen.fetchedAt = hit.headers.get('X-Fetched-At');
      return await hit.json();
    }
  } catch { /* a cache read that fails is a miss */ }
  try {
    cost.upstream++;
    const r = await fetchFn(url, { headers, signal: AbortSignal.timeout(BSD_TIMEOUT_MS) });
    if (!r.ok) return null;
    const body = await r.text();
    const json = JSON.parse(body);
    const fetchedAt = fetchedAtOf(r);
    if (seen) seen.fetchedAt = fetchedAt;
    const seconds = typeof ttl === 'function' ? ttl(json) : ttl;
    try {
      if (cache && seconds > 0) await cache.put(key, new Response(body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${seconds}`, ...(fetchedAt ? { 'X-Fetched-At': fetchedAt } : {}) } }));
    } catch { /* a cache write that fails costs only the next call */ }
    return json;
  } catch {
    return null;
  }
}

/**
 * Two reads, the second named by the first, cached at the edge. Returns the extraction plus what it cost.
 * `cache` defaults to the Worker's edge cache and is injected by the checks.
 */
export async function fetchBsdVenue({ base = BSD_BASE, headers, bsdEventId, expectedStart = null, fetchFn = fetch, cache = globalThis.caches?.default ?? null }) {
  const cost = { cacheHits: 0, upstream: 0 };
  const id = String(bsdEventId);
  if (!/^\d+$/.test(id)) return { bsdEventId: id, ...extractBsdVenue({ detail: null, bsdEventId: id }), cost };
  const detail = await getJson({ fetchFn, cache, url: `${base}/api/v2/events/${id}/`, headers, cost });
  const venueId = detail && typeof detail === 'object' ? detail.venue_id : null;
  const venueIdOk = (typeof venueId === 'number' && Number.isInteger(venueId)) || (typeof venueId === 'string' && /^\d+$/.test(venueId));
  const venue = venueIdOk ? await getJson({ fetchFn, cache, url: `${base}/api/v2/venues/${venueId}/`, headers, cost }) : null;
  return { bsdEventId: id, ...extractBsdVenue({ detail, venue, bsdEventId: id, expectedStart }), cost };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The lineup's state, in the words of the relay's /bsd/events/:id/lineups route (X-Lineup-State). A missing `lineup_status` is `status-absent`, never predicted and never confirmed; a word that is
 * neither is `status-unrecognised:<word>`. Pure.
 */
export function bsdLineupState(status) {
  if (status === undefined || status === null || status === '') return 'status-absent';
  return status === 'predicted' || status === 'confirmed' ? status : `status-unrecognised:${status}`;
}

/** How long a lineups body may be stored, by state, in the lineups route's horizons: a confirmed sheet does not change again, a predicted one churns, anything else is not stored. Pure. */
export function bsdLineupsTtl(state) {
  return state === 'confirmed' ? 3600 : state === 'predicted' ? 120 : 0;
}

/**
 * Pure: BSD's lineups body to the GIO's three injury fields.
 * @returns {{ reason: string|null, lineupStatus: string|null, beta: boolean|null, injuriesCount: {away:number,home:number}|null, suspensionsCount: {away:number,home:number}|null,
 *   unavailablePlayers: {away: {name:string,status:string|null,reason:string|null}[], home: {name:string,status:string|null,reason:string|null}[]}|null, uncounted: number, dropped: number }}
 *   reason is null when a list was read, else one of: lineups_unavailable (no usable body), event_mismatch (the body is about another game), no_unavailable_players (the key is absent or not an
 *   object), no_entries (the lists hold no usable entry: BSD does not say whether that is "none" or "not reported", so the counts are null and not 0). `lineupStatus` and `beta` are carried
 *   whenever the body is about the asked game. Once one entry exists a side with none reads 0 and []. `uncounted` is the entries whose status is neither word (listed, counted in neither),
 *   `dropped` the entries with no name (not listed, not counted).
 */
export function extractBsdUnavailable({ body = null, bsdEventId } = {}) {
  const nothing = (reason, lineupStatus = null, beta = null, dropped = 0) => ({ reason, lineupStatus, beta, injuriesCount: null, suspensionsCount: null, unavailablePlayers: null, uncounted: 0, dropped });
  if (!isObj(body)) return nothing('lineups_unavailable');
  if (String(body.event_id) !== String(bsdEventId)) return nothing('event_mismatch');
  const lineupStatus = bsdLineupState(body.lineup_status);
  const beta = typeof body.beta === 'boolean' ? body.beta : null;
  if (!isObj(body.unavailable_players)) return nothing('no_unavailable_players', lineupStatus, beta);
  let dropped = 0;
  const side = (list) => {
    const out = [];
    for (const e of Array.isArray(list) ? list : []) {
      const name = isObj(e) ? (text(e.name) ?? text(e.short_name)) : null;
      if (name === null) { dropped++; continue; }
      out.push({ name, status: text(e.status), reason: text(e.reason) });
    }
    return out;
  };
  const away = side(body.unavailable_players.away);
  const home = side(body.unavailable_players.home);
  if (away.length + home.length === 0) return nothing('no_entries', lineupStatus, beta, dropped);
  const count = (list, word) => list.filter((p) => p.status === word).length;
  const injuriesCount = { away: count(away, 'injured'), home: count(home, 'injured') };
  const suspensionsCount = { away: count(away, 'suspended'), home: count(home, 'suspended') };
  const uncounted = away.length + home.length - injuriesCount.away - injuriesCount.home - suspensionsCount.away - suspensionsCount.home;
  return { reason: null, lineupStatus, beta, injuriesCount, suspensionsCount, unavailablePlayers: { away, home }, uncounted, dropped };
}

/**
 * The goals, cards and shootout score of one match from BSD's incidents document, in the shape ESPN's scoreboard facts have, for a match ESPN supplied none for. Pure. Read on 101 finished
 * matches (2026-12-25): a goal is {minute, added_time, player, is_home, goal_type regular|penalty|ownGoal}, `is_home` naming the side the goal counts for (4 of 4 own goals by the running
 * score); a card is card_type yellow|red|yellowRed, a second yellow being yellowRed, and `is_manager` marks a card shown to a manager. Shootout kicks are not listed as goals; the
 * shootout's score is the `period` entry whose text is PEN (4 of 4 shootouts). The list came newest first on 87 of the 101, so it is reversed before it is sorted by minute.
 */
export function extractBsdScoring({ body = null, bsdEventId, awayAbbr = null, homeAbbr = null } = {}) {
  if (!isObj(body) || String(body.event_id) !== String(bsdEventId) || !Array.isArray(body.incidents)) return { scoring: null, shootout: null };
  const whole = v => (Number.isInteger(v) && v >= 0 ? v : null);
  const side = i => (i.is_home === true ? { side: 'home', teamAbbr: homeAbbr } : i.is_home === false ? { side: 'away', teamAbbr: awayAbbr } : { side: null, teamAbbr: null });
  const clock = i => (whole(i.minute) === null ? null : `${i.minute}'${whole(i.added_time) ? `+${i.added_time}'` : ''}`);
  const minute = i => whole(i.minute) ?? Number.MAX_SAFE_INTEGER;
  const list = body.incidents.filter(isObj).reverse().sort((a, b) => minute(a) - minute(b) || (whole(a.added_time) ?? 0) - (whole(b.added_time) ?? 0));
  const goals = list.filter(i => i.type === 'goal')
    .map(i => ({ player: text(i.player), clock: clock(i), penalty: i.goal_type === 'penalty', ownGoal: i.goal_type === 'ownGoal', ...side(i) }));
  const cards = (...types) => list.filter(i => i.type === 'card' && i.is_manager !== true && types.includes(i.card_type))
    .map(i => ({ player: text(i.player), clock: clock(i), ...side(i) }));
  const pens = list.find(i => i.type === 'period' && i.text === 'PEN');
  const shootout = pens && whole(pens.away_score) !== null && whole(pens.home_score) !== null ? { away: pens.away_score, home: pens.home_score } : null;
  return { scoring: { goals, redCards: cards('red', 'yellowRed'), yellowCards: cards('yellow') }, shootout };
}

/** One read of the match's incidents, through the edge cache for 60 s while it is in play and BSD_TTL_SECONDS after. Never throws: a failure of any kind is no scoring. */
export async function fetchBsdIncidents({ base = BSD_BASE, headers, bsdEventId, live = false, awayAbbr = null, homeAbbr = null, fetchFn = fetch, cache = globalThis.caches?.default ?? null }) {
  const cost = { cacheHits: 0, upstream: 0 };
  const id = String(bsdEventId);
  if (!/^\d+$/.test(id)) return { bsdEventId: id, scoring: null, shootout: null, cost };
  const ttl = (json) => (isObj(json) && String(json.event_id) === id ? (live ? 60 : BSD_TTL_SECONDS) : 0);
  const seen = { fetchedAt: null };
  const body = await getJson({ fetchFn, cache, url: `${base}/api/v2/events/${id}/incidents/`, headers, cost, ttl, seen });
  return { bsdEventId: id, ...extractBsdScoring({ body, bsdEventId: id, awayAbbr, homeAbbr }), cost, fetchedAt: seen.fetchedAt };
}

/**
 * One read of the game's lineups document, through the edge cache for the lineup state's horizon. Returns the extraction plus what it cost. Never throws: a failure of any kind is
 * `lineups_unavailable`. `cache` defaults to the Worker's edge cache and is injected by the checks.
 */
export async function fetchBsdLineups({ base = BSD_BASE, headers, bsdEventId, fetchFn = fetch, cache = globalThis.caches?.default ?? null }) {
  const cost = { cacheHits: 0, upstream: 0 };
  const id = String(bsdEventId);
  if (!/^\d+$/.test(id)) return { bsdEventId: id, ...extractBsdUnavailable({ body: null, bsdEventId: id }), cost };
  const ttl = (json) => (isObj(json) && String(json.event_id) === id ? bsdLineupsTtl(bsdLineupState(json.lineup_status)) : 0);
  const body = await getJson({ fetchFn, cache, url: `${base}/api/v2/events/${id}/lineups/`, headers, cost, ttl });
  return { bsdEventId: id, ...extractBsdUnavailable({ body, bsdEventId: id }), cost };
}
