/**
 * gio-bsd.js — the BSD fallback of the GIO for a soccer game: what BSD (sports.bzzoiro.com) says about the venue, in the GIO's field shapes, when ESPN did not say it.
 *
 * Source: two documents per game, `GET /api/v2/events/{bsd_event_id}/` (its `venue_id`, `event_date`, `id`) and `GET /api/v2/venues/{venue_id}/` (`name`, `city`). The field paths and values
 * were read from real bodies on 2026-12-15 (outbox/fixture-bsd-gio-20261215T221456Z.json: 8 soccer games asked by the id the archive stored, plus one not-started event). Only the
 * fields found there are read. BSD carries no venue state, no surface or roof flag, no market and no injury list that is the same fact as ESPN's (docs: the Phase 1 findings, 1.5), and
 * this module does not invent them. `unavailable_players` (lineups) is NOT read: whether it may stand for `injuriesCount` is an owner decision that has not been made.
 *
 * What BSD never does here:
 *   - choose the game. The id is the one the ARCHIVE stored (src/bsd-game-join.js wrote it, by home AND away in the same orientation, kickoff-gated); this route does not join on names.
 *     It re-checks the two things the detail body can say about it, cheaply: the id answered is the id asked, and the kickoff is within BSD_KICKOFF_REFUSE_MINUTES (the join's own
 *     constant) of the game's start. A body that fails either is not used and says why.
 *   - overwrite. A BSD value fills a field ESPN (or the slate, or the archive) left empty. The assembler ranks it last and records what BSD said when it differs.
 *   - run when ESPN answered. bsdVenueNeeded says whether any field BSD can fill is empty; when ESPN's summary has the venue's name and city there is no BSD call at all.
 *
 * Cost (Rule 78): at most two upstream calls per game per 300 s (the event, then the venue it names), both through the edge cache under the explicit keys the relay's other BSD readers use
 * (caches.default, fetchBsdEventsForDay), 4 s timeout each. BSD sends no rate-limit headers (outbox/bsd-request-budget-latest.json: NO-HEADER; the documented ceiling is 10 requests per
 * second per IP and 7,500 a day on the free tier), so the call count is the only guard there is. A venue's name does not change inside 300 s, and neither does the id of the event's venue,
 * so live and final games share one TTL; the data the GIO reads from BSD is not the data that moves during a match.
 */

import { BSD_KICKOFF_REFUSE_MINUTES } from './bsd-game-join.js';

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
async function getJson({ fetchFn, cache, url, headers, cost }) {
  const key = new Request(url);
  try {
    const hit = cache ? await cache.match(key) : null;
    if (hit) {
      cost.cacheHits++;
      return await hit.json();
    }
  } catch { /* a cache read that fails is a miss */ }
  try {
    cost.upstream++;
    const r = await fetchFn(url, { headers, signal: AbortSignal.timeout(BSD_TIMEOUT_MS) });
    if (!r.ok) return null;
    const body = await r.text();
    const json = JSON.parse(body);
    try {
      if (cache) await cache.put(key, new Response(body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${BSD_TTL_SECONDS}` } }));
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
