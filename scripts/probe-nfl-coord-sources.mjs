// Read-only probe: test candidate live NFL coordinate/chart endpoints from a GH runner.
// Writes JSON summary to outbox/nfl-coord-sources-probe-<timestamp>.json
import fs from 'node:fs';
import path from 'node:path';

const TIMEOUT_MS = 12000;
const ts = new Date().toISOString().replace(/[:.]/g, '-');
const outFile = path.join('outbox', `nfl-coord-sources-probe-${ts}.json`);

async function fetchJson(url, headers = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; field-probe/1.0)',
        'Accept': 'application/json',
        ...headers,
      },
      signal: ctl.signal,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return {
      url,
      status: res.status,
      ok: res.ok,
      contentType: res.headers.get('content-type') || null,
      bytes: text.length,
      json,
      sample: json ? null : text.slice(0, 220),
    };
  } catch (err) {
    return { url, status: null, ok: false, error: String(err?.message || err) };
  } finally {
    clearTimeout(t);
  }
}

function findCoordKeys(obj, prefix = '', out = new Set(), depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 5) return out;
  if (Array.isArray(obj)) {
    if (obj.length > 0) findCoordKeys(obj[0], prefix + '[0]', out, depth + 1);
    return out;
  }
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (/coord|loc|lat|lon|hash|pos|route|air|yac|sep|chart|field|track|angle|speed/i.test(k)) {
      out.add(p);
    }
    if (v && typeof v === 'object') findCoordKeys(v, p, out, depth + 1);
  }
  return out;
}

const results = { probedAt: new Date().toISOString(), probes: {} };

// 1. ESPN Live NFL Scoreboard -> find ATL/WAS or first live game
const sb = await fetchJson('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard');
let eventId = null;
let matchedGame = null;
if (sb.ok && Array.isArray(sb.json?.events)) {
  for (const ev of sb.json.events) {
    const short = ev.shortName || '';
    if (/ATL.*WAS|ATL.*WSH|WAS.*ATL|WSH.*ATL/i.test(short)) {
      eventId = ev.id;
      matchedGame = { id: ev.id, shortName: short, status: ev.status?.type?.shortDetail };
      break;
    }
  }
  if (!eventId && sb.json.events.length > 0) {
    const ev = sb.json.events[0];
    eventId = ev.id;
    matchedGame = { id: ev.id, shortName: ev.shortName, status: ev.status?.type?.shortDetail };
  }
}
results.probes.espn_scoreboard = {
  status: sb.status,
  ok: sb.ok,
  eventsCount: sb.json?.events?.length ?? 0,
  matchedGame,
};

// 2. ESPN Summary live play keys
if (eventId) {
  const sum = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${eventId}`);
  const prev = sum.json?.drives?.previous || [];
  const cur = sum.json?.drives?.current;
  const samplePlay = cur?.plays?.[cur.plays.length - 1] || prev?.[prev.length - 1]?.plays?.[0] || null;
  results.probes.espn_summary = {
    status: sum.status,
    ok: sum.ok,
    topKeys: sum.json ? Object.keys(sum.json) : [],
    driveCount: prev.length + (cur ? 1 : 0),
    samplePlayKeys: samplePlay ? Object.keys(samplePlay) : [],
    samplePlayStartKeys: samplePlay?.start ? Object.keys(samplePlay.start) : [],
    samplePlayEndKeys: samplePlay?.end ? Object.keys(samplePlay.end) : [],
    coordLikeKeys: samplePlay ? [...findCoordKeys(samplePlay)] : [],
    samplePlayText: samplePlay?.text?.slice(0, 140) || null,
  };

  // 3. ESPN Core API plays
  const core = await fetchJson(`https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${eventId}/competitions/${eventId}/plays?limit=15`);
  const item = core.json?.items?.[core.json.items.length - 1] || null;
  results.probes.espn_core_plays = {
    status: core.status,
    ok: core.ok,
    count: core.json?.count ?? null,
    itemKeys: item ? Object.keys(item) : [],
    startKeys: item?.start ? Object.keys(item.start) : [],
    endKeys: item?.end ? Object.keys(item.end) : [],
    coordLikeKeys: item ? [...findCoordKeys(item)] : [],
    pointAfter: item?.pointAfterAttempt || null,
    wallclock: item?.wallclock || null,
  };
}

// 4. Next Gen Stats microsite chart API (referenced by next-gen-scrapy 0.7.0, Dec 2026)
const ngsHeaders = { Referer: 'https://nextgenstats.nfl.com/', Origin: 'https://nextgenstats.nfl.com' };
for (const [key, url] of [
  ['ngs_chart_pass_2026', 'https://nextgenstats.nfl.com/api/content/microsite/chart?season=2026&seasonType=REG&type=pass&limit=5'],
  ['ngs_chart_pass_2025', 'https://nextgenstats.nfl.com/api/content/microsite/chart?season=2025&seasonType=REG&type=pass&limit=5'],
  ['ngs_chart_route_2026', 'https://nextgenstats.nfl.com/api/content/microsite/chart?season=2026&seasonType=REG&type=route&limit=5'],
  ['ngs_chart_carry_2026', 'https://nextgenstats.nfl.com/api/content/microsite/chart?season=2026&seasonType=REG&type=carry&limit=5'],
  ['ngs_statboard_passing_2026', 'https://nextgenstats.nfl.com/api/statboard/passing?season=2026&seasonType=REG'],
  ['ngs_prod_passing_2026', 'https://nextgenstats.nfl.com/api/prod/v1/stats/passing?season=2026&seasonType=REG'],
]) {
  const r = await fetchJson(url, ngsHeaders);
  const first = Array.isArray(r.json?.charts) ? r.json.charts[0]
    : Array.isArray(r.json?.items) ? r.json.items[0]
    : Array.isArray(r.json) ? r.json[0] : null;
  results.probes[key] = {
    status: r.status,
    ok: r.ok,
    bytes: r.bytes ?? null,
    error: r.error || null,
    topKeys: r.json && !Array.isArray(r.json) ? Object.keys(r.json).slice(0, 15) : (Array.isArray(r.json) ? ['<array:' + r.json.length + '>'] : []),
    sampleKeys: first && typeof first === 'object' ? Object.keys(first).slice(0, 20) : [],
    sampleItem: first && typeof first === 'object' ? {
      gameId: first.gameId, week: first.week, season: first.season, playerName: first.playerName,
      position: first.position, chartType: first.chartType, imageUrl: first.imageUrl || first.images?.extraLarge || first.image?.extraLarge || null,
    } : null,
    sampleText: r.sample || null,
  };
}

// 5. Public NFL.com / Yahoo / Fox checks (unauthenticated)
for (const [key, url] of [
  ['nfl_shield_current', 'https://api.nfl.com/football/v2/games/current'],
  ['nfl_v1_reroute', 'https://api.nfl.com/v1/reroute'],
  ['fox_bifrost_nfl_scores', 'https://api.foxsports.com/bifrost/v1/nfl/scoreboard'],
  ['cbs_napi_nfl_scores', 'https://sports.cbsimg.net/images/football/nfl/scoreboard.json'],
  ['yahoo_shangrila_nfl', 'https://graphite.sports.yahoo.com/v1/query/shangrila/leagueGameIds?league=nfl'],
]) {
  const r = await fetchJson(url);
  results.probes[key] = {
    status: r.status,
    ok: r.ok,
    bytes: r.bytes ?? null,
    error: r.error || null,
    topKeys: r.json && typeof r.json === 'object' ? Object.keys(r.json).slice(0, 12) : [],
    sampleText: r.sample || null,
  };
}

fs.mkdirSync('outbox', { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
console.log(`Wrote ${outFile}`);
console.log(JSON.stringify(results, null, 2));
