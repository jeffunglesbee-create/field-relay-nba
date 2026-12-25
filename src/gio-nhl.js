/**
 * gio-nhl.js — the NHL-native adapter of the GIO: what api-web.nhle.com says about a game, in the GIO's field shapes, with no ESPN id and no ESPN summary.
 *
 * Source: two documents per game, `GET /v1/gamecenter/{id}/landing` and `GET /v1/gamecenter/{id}/right-rail`. The field paths and their values were read from real
 * bodies on 2026-12-15 (outbox/fixture-nhl-gio-native-20261215T181654Z.json: five finals including an overtime and a shootout final, and one not-started game). One game IN PLAY was
 * captured on 2026-12-17 (outbox/fixture-nhl-gio-native-20261217T014827Z.json: NYR at PHI, LIVE, period 2): in play the landing carries `summary.threeStars` as the empty list and the
 * right-rail `linescore.byPeriod` holds the periods played so far, the one in progress included; the rows IP0-IP7 of scripts/check-gio-v1.mjs read that capture. No game in CRIT has been
 * captured, and what a CRIT, an overtime or a shootout game in play holds is UNVERIFIED. Every extractor below returns null for a key it does not find rather than a default. Only the fields found there are read.
 * The NHL documents carry no market, no injuries, no venue state and no indoor flag, and this module does not invent them.
 *
 * What is read, and from where:
 *   venue.name / venue.city     landing `venue.default`, `venueLocation.default` (a city; no state)
 *   broadcast.streams           landing `tvBroadcasts[]`, the entries whose `countryCode` is US (the list also carries CA entries)
 *   leaders                     landing `summary.threeStars[]`: named for a FINAL game, the empty list in play, absent in the not-started body
 *   competitors.*.linescores    right-rail `linescore.byPeriod[]`, one number per period (the shootout period carries the winner's deciding goal, as the NHL publishes it)
 *   context.seasonSeriesSummary right-rail `seasonSeriesWins.{awayTeamWins,homeTeamWins}`, worded like ESPN's own series text ("SJ leads series 2-0", "Series tied 1-1")
 *
 * A number is only ever a number the NHL sent. A key that is absent is null in the output; there is no `?? 0` in this file.
 */

export const NHL_NATIVE_TERRITORY = 'US';

const MARKET_LABEL = { N: 'National', H: 'Home', A: 'Away' };
const STAR_LABEL = { 1: 'first star', 2: 'second star', 3: 'third star' };

const finite = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = v => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function nhlNativeUrls(base, nhleGameId) {
  const id = encodeURIComponent(String(nhleGameId));
  return { landing: `${base}/v1/gamecenter/${id}/landing`, rightRail: `${base}/v1/gamecenter/${id}/right-rail` };
}

function extractVenue(landing) {
  const name = text(landing?.venue?.default);
  const city = text(landing?.venueLocation?.default);
  return name || city ? { name, city } : null;
}

// null: the document did not carry the list. []: it carried it and no US entry was in it.
function extractStreams(landing) {
  if (!Array.isArray(landing?.tvBroadcasts)) return null;
  return landing.tvBroadcasts
    .filter(b => b?.countryCode === NHL_NATIVE_TERRITORY && text(b.network))
    .map(b => ({ label: text(b.network), market: MARKET_LABEL[b.market] ?? null, type: null }));
}

function starLine(s) {
  if (s?.position === 'G') {
    const sv = finite(s.savePctg);
    const gaa = finite(s.goalsAgainstAverage);
    const parts = [sv !== null ? `${sv.toFixed(3)} SV%` : null, gaa !== null ? `${gaa.toFixed(2)} GAA` : null].filter(Boolean);
    return parts.length ? parts.join(', ') : null;
  }
  const goals = finite(s?.goals);
  const assists = finite(s?.assists);
  const parts = [goals !== null ? `${goals} G` : null, assists !== null ? `${assists} A` : null].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

// null: no `threeStars` list (a game that has not finished). Otherwise the stars the NHL named, in its order.
function extractStars(landing) {
  const stars = landing?.summary?.threeStars;
  if (!Array.isArray(stars)) return null;
  const out = [];
  for (const s of stars) {
    const player = text(s?.name?.default);
    if (!player) continue;
    // A star's category is already the words a reader sees, so it is its own label.
    const category = STAR_LABEL[s.star] ?? (finite(s.star) !== null ? `star ${s.star}` : 'star');
    out.push({ category, label: category, player, teamAbbr: text(s.teamAbbrev), displayValue: starLine(s) });
  }
  return out.slice(0, 6);
}

function extractLinescores(rightRail) {
  const by = rightRail?.linescore?.byPeriod;
  if (!Array.isArray(by) || by.length === 0) return null;
  const away = by.map(p => finite(p?.away));
  const home = by.map(p => finite(p?.home));
  return away.every(v => v === null) && home.every(v => v === null) ? null : { away, home };
}

// ESPN words a season series "SJ leads series 2-0" / "Series tied 1-1" (probed 2026-12-15 on three games whose counts equal the NHL's seasonSeriesWins). The abbreviations are
// the slate's (NHLE's), so one team reads SJS here and SJ there. A series with no game played says nothing: null, not "tied 0-0".
function extractSeries(rightRail, awayAbbr, homeAbbr) {
  const away = finite(rightRail?.seasonSeriesWins?.awayTeamWins);
  const home = finite(rightRail?.seasonSeriesWins?.homeTeamWins);
  if (away === null || home === null || away + home === 0 || !awayAbbr || !homeAbbr) return null;
  if (away === home) return `Series tied ${away}-${home}`;
  return away > home ? `${awayAbbr} leads series ${away}-${home}` : `${homeAbbr} leads series ${home}-${away}`;
}

/** Pure: the two documents (either may be null) to the GIO's fields. `landingOk` / `rightRailOk` say which document answered. */
export function extractNhlNative({ landing = null, rightRail = null, awayAbbr = null, homeAbbr = null } = {}) {
  return {
    attempted: true,
    landingOk: landing !== null,
    rightRailOk: rightRail !== null,
    venue: extractVenue(landing),
    streams: extractStreams(landing),
    leaders: extractStars(landing),
    linescores: extractLinescores(rightRail),
    seasonSeriesSummary: extractSeries(rightRail, awayAbbr, homeAbbr),
  };
}

async function getJson(fetchFn, url, headers, ttl) {
  try {
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(8000) : undefined;
    const r = await fetchFn(url, { headers, signal, cf: { cacheEverything: true, cacheTtl: ttl } });
    if (!r.ok) return null;
    const body = await r.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

/**
 * Two reads, in parallel, cached at the edge like the landing fetch handleV2Games already makes for finals (same URL, same headers, cacheEverything; 300 s, 30 s for a live game).
 * A document that fails, times out or is not JSON is null, and its fields are null; the other document is still used.
 */
export async function fetchNhlNative({ base, headers, nhleGameId, live = false, awayAbbr = null, homeAbbr = null, fetchFn = fetch }) {
  const urls = nhlNativeUrls(base, nhleGameId);
  const ttl = live ? 30 : 300;
  const [landing, rightRail] = await Promise.all([getJson(fetchFn, urls.landing, headers, ttl), getJson(fetchFn, urls.rightRail, headers, ttl)]);
  return extractNhlNative({ landing, rightRail, awayAbbr, homeAbbr });
}
